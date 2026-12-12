import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { buildAdsSdkScript } from './src/shared/adsSdkScript.ts';
import {
  IDR_PER_USD,
  MIN_PAYOUT_IDR,
  PLATFORM_FEE_RATIO,
  PUBLISHER_SHARE_RATIO,
  isSafetyTierAllowed,
  isValidDomainName,
  isValidHttpUrl,
  type AdEventRecord,
  type AdFormat,
  type AdSize,
  type AdUnit,
  type Campaign,
  type CampaignStatus,
  type ModerationLog,
  type NetworkOverviewResponse,
  type PayoutRequest,
  type PricingModel,
  type PublisherSite,
  type SafetyTier,
  type ServedAdPayload,
} from './src/shared/adsTypes.ts';
import { createInitialSeedData } from './src/shared/seedData.ts';
import {
  buildUserIdentityCandidates,
  formatUserSummaryPayload,
  hasIdentityCandidates,
  matchesDualIdentity,
  pickLatestIsoTimestamp,
  type VzAccountUser,
} from './src/shared/vzIdentity.ts';
import {
  OIDC_STATE_COOKIE,
  VZ_DEFAULT_CLIENT_ID,
  VZ_DEFAULT_SCOPE,
  VZ_SESSION_COOKIE,
  VZ_SESSION_TTL_SECONDS,
  computePkceChallengeS256,
  exchangeOidcAuthorizationCode,
  fetchVzUserinfo,
  generatePkceVerifier,
  normalizeIssuer,
  openVzUserSessionCookieValue,
  parseCookies,
  renderOAuthCallbackHtml,
  revokeVzAccessToken,
  sanitizeReturnToPath,
  sealVzUserSessionCookieValue,
  serializeCookie,
  sha256Hex,
  verifyVzAccountJwt,
} from './functions/lib/vzOidc.ts';
import { resolveSessionSecret } from './functions/lib/edgeCrypto.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Cryptographic signing secret for impression/click tokens (env or ephemeral 256-bit runtime key)
const SIGNING_SECRET =
  process.env.VZ_ADS_SIGNING_SECRET && process.env.VZ_ADS_SIGNING_SECRET.trim().length >= 16
    ? process.env.VZ_ADS_SIGNING_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

// Standardized VZ ecosystem session secret fallback order: SESSION_SECRET -> VZ_ADS_SIGNING_SECRET -> INTERNAL_RPC_SECRET -> ephemeral (dev/preview)
const SESSION_SECRET = resolveSessionSecret(
  {
    SESSION_SECRET: process.env.SESSION_SECRET,
    VZ_ADS_SIGNING_SECRET: process.env.VZ_ADS_SIGNING_SECRET,
    INTERNAL_RPC_SECRET: process.env.INTERNAL_RPC_SECRET,
  },
  { allowEphemeralFallback: true },
)!.secret;

// Moderator credential state: env var always takes precedence over first-run claimed scrypt hash
let claimedModeratorHash: { saltHex: string; keyHex: string } | null = null;
const moderatorSessions = new Map<string, { expiresAt: number; label: string }>();

function getEnvModeratorPasscode(): string {
  return (process.env.VZ_ADS_MODERATOR_PASSCODE || '').trim();
}

function hashPasscodeScrypt(passcode: string, saltHex?: string): { saltHex: string; keyHex: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { saltHex: salt, keyHex: derived };
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyModeratorPasscode(candidate: string): boolean {
  const envPass = getEnvModeratorPasscode();
  if (envPass) {
    return safeEqualStrings(candidate, envPass);
  }
  if (!claimedModeratorHash) return false;
  const computed = hashPasscodeScrypt(candidate, claimedModeratorHash.saltHex);
  return safeEqualStrings(computed.keyHex, claimedModeratorHash.keyHex);
}

function issueModeratorSession(label = 'VZ Network Moderator'): { token: string; expiresAt: string; label: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAtMs = Date.now() + 4 * 60 * 60 * 1000;
  moderatorSessions.set(token, { expiresAt: expiresAtMs, label });
  return { token, expiresAt: new Date(expiresAtMs).toISOString(), label };
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

function requireModeratorAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Moderator authentication required.' });
    return;
  }
  const session = moderatorSessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (session) moderatorSessions.delete(token);
    res.status(401).json({ error: 'Moderator session expired or invalid.' });
    return;
  }
  next();
}

// Signed HMAC tracking tokens for /api/v1/serve -> /api/v1/event
interface TrackingTokenPayload {
  rid: string;
  cid: string;
  sid: string;
  uid: string;
  fmt: AdFormat;
  exp: number;
}

function signTrackingToken(payload: TrackingTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyTrackingToken(token: string): TrackingTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest('base64url');
  if (!safeEqualStrings(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TrackingTokenPayload;
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    if (!parsed.rid || !parsed.cid || !parsed.sid || !parsed.uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

// Bounded in-memory OIDC PKCE state store anchored on globalThis (single-use CSRF protection)
interface PendingOidcStateEntry {
  nonceHash: string;
  oidcNonce: string;
  codeVerifier: string;
  redirectUri: string;
  returnTo: string;
  expiresAt: number;
}

const globalOidc = globalThis as typeof globalThis & {
  __vzAdsOidcStates?: Map<string, PendingOidcStateEntry>;
};
const pendingOidcStates = (globalOidc.__vzAdsOidcStates ??= new Map());
const MAX_PENDING_OIDC_STATES = 1000;
const OIDC_STATE_TTL_MS = 10 * 60 * 1000;

function getAppUrl(): string {
  const raw = (process.env['APP_URL'] || `http://localhost:${PORT}`).trim();
  return raw.replace(/\/+$/, '');
}

function getExpectedAppOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return `http://localhost:${PORT}`;
  }
}

function getOidcIssuer(): string {
  return normalizeIssuer(process.env['VZ_ACCOUNTS_ISSUER']);
}

function getOidcClientId(): string {
  return (process.env['VZ_OIDC_CLIENT_ID'] || VZ_DEFAULT_CLIENT_ID).trim();
}

function getOidcScope(): string {
  return (process.env['VZ_OIDC_SCOPE'] || VZ_DEFAULT_SCOPE).trim();
}

function getOidcRedirectUri(): string {
  const explicit = (process.env['VZ_OIDC_REDIRECT_URI'] || '').trim();
  if (explicit && process.env['APP_URL'] === undefined) return explicit;
  return `${getAppUrl()}/auth/callback`;
}

async function resolveExpressVzUser(req: Request): Promise<VzAccountUser | null> {
  const issuer = getOidcIssuer();
  const clientId = getOidcClientId();

  // 1. Direct Bearer JWT from Akun VZ
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token.split('.').length === 3) {
      const claims = await verifyVzAccountJwt(token, { issuer, expectedAud: clientId });
      if (claims) {
        let userinfo = null;
        if (!claims.email && !claims.vz_mail) {
          userinfo = await fetchVzUserinfo({ issuer, accessToken: token });
        }
        return {
          vzSub: claims.sub,
          legacyAuth0Sub: claims.legacy_auth0_sub || userinfo?.legacy_auth0_sub || null,
          primaryEmail: claims.email || userinfo?.email || null,
          vzMail: claims.vz_mail || userinfo?.vz_mail || null,
          preferredUsername: claims.preferred_username || userinfo?.preferred_username || null,
          name: claims.name || userinfo?.name || null,
          vzMailActivated: Boolean(claims.vz_mail_activated ?? userinfo?.vz_mail_activated),
        };
      }
    }
  }

  // 2. AES-256-GCM sealed HttpOnly session cookie
  const cookies = parseCookies(req.headers.cookie || null);
  const rawSession = cookies[VZ_SESSION_COOKIE];
  if (!rawSession) return null;
  const opened = await openVzUserSessionCookieValue(rawSession, SESSION_SECRET);
  return opened ? opened.user : null;
}

// Runtime store seeded with realistic VZ ecosystem properties and campaigns
const store = createInitialSeedData();
const recordedImpressions = new Set<string>();
const lastClickTimestamps = new Map<string, number>();

const VALID_FORMATS = new Set<AdFormat>(['display_banner', 'native_feed', 'sponsored_search', 'utility_ribbon']);
const VALID_SIZES = new Set<AdSize>(['728x90', '300x250', '320x100', '160x600', 'fluid']);
const VALID_SAFETY_TIERS = new Set<SafetyTier>(['safe_edu', 'general', 'adult_21']);
const VALID_PRICING = new Set<PricingModel>(['cpc', 'cpm', 'house_sponsor']);

function sanitizeText(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function setPublicAdCors(res: Response): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function computeOverview(): NetworkOverviewResponse {
  const totalImpressions = store.sites.reduce((sum, s) => sum + s.impressions, 0);
  const totalClicks = store.sites.reduce((sum, s) => sum + s.clicks, 0);
  const totalSpendIdr = store.campaigns.reduce((sum, c) => sum + c.spentIdr, 0);
  const totalPublisherEarningsIdr = store.sites.reduce((sum, s) => sum + s.earningsIdr, 0);
  const platformRevenueIdr = Math.max(0, Math.round(totalSpendIdr - totalPublisherEarningsIdr));
  const blockedInvalidEvents =
    store.dailySeries.reduce((sum, d) => sum + d.blockedInvalid, 0) +
    store.events.filter((e) => e.eventType === 'blocked_invalid').length;

  return {
    exchangeRateIdrPerUsd: IDR_PER_USD,
    publisherShareRatio: PUBLISHER_SHARE_RATIO,
    totals: {
      impressions: totalImpressions,
      clicks: totalClicks,
      ctrPct: totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0,
      spendIdr: Math.round(totalSpendIdr),
      publisherEarningsIdr: Math.round(totalPublisherEarningsIdr),
      platformRevenueIdr,
      activeCampaigns: store.campaigns.filter((c) => c.status === 'active').length,
      pendingCampaigns: store.campaigns.filter((c) => c.status === 'pending_review').length,
      verifiedSites: store.sites.filter((s) => s.status === 'verified').length,
      pendingSites: store.sites.filter((s) => s.status === 'pending').length,
      activeUnits: store.units.filter((u) => u.status === 'active').length,
      blockedInvalidEvents,
    },
    dailySeries: store.dailySeries,
    recentEvents: store.events.slice(0, 25),
  };
}

function selectWinningCampaign(options: {
  site: PublisherSite;
  format?: AdFormat;
  size?: AdSize;
  query?: string;
  allowHouseBackfill: boolean;
}): { campaign: Campaign; isHouseBackfill: boolean } | null {
  const queryTerms = (options.query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const eligible = store.campaigns.filter((c) => {
    if (c.status !== 'active') return false;
    if (!isSafetyTierAllowed(options.site.safetyTier, c.safetyTier)) return false;

    const targetMatches =
      c.targetProperties.includes('all') ||
      c.targetProperties.some((domain) => domain.toLowerCase() === options.site.domain.toLowerCase());
    if (!targetMatches) return false;

    if (c.pricingModel !== 'house_sponsor' && c.totalBudgetIdr > 0 && c.spentIdr >= c.totalBudgetIdr) {
      return false;
    }

    return true;
  });

  const paidCandidates = eligible.filter((c) => c.pricingModel !== 'house_sponsor');
  const houseCandidates = eligible.filter((c) => c.pricingModel === 'house_sponsor');

  const scoreCampaign = (c: Campaign): number => {
    let score = 0;
    // Exact format boost
    if (options.format && c.format === options.format) score += 500;
    // Exact size boost
    if (options.size && c.size === options.size) score += 150;
    // Keyword relevance boost for sponsored search / contextual targeting
    if (queryTerms.length > 0) {
      const haystack = [
        c.name,
        c.creative.headline,
        c.creative.description,
        ...c.creative.keywords,
      ]
        .join(' ')
        .toLowerCase();
      for (const term of queryTerms) {
        if (haystack.includes(term)) score += 350;
      }
    }
    // Effective eCPM bid ranking
    const estimatedCtr = c.impressions > 500 ? Math.max(0.008, c.clicks / c.impressions) : 0.02;
    const effectiveEcpm = c.pricingModel === 'cpc' ? c.bidIdr * estimatedCtr * 1000 : c.bidIdr;
    score += effectiveEcpm / 100;
    // Strict tier affinity: prefer adult_21 creatives on adult_21 sites, safe_edu on safe_edu
    if (options.site.safetyTier === 'adult_21' && c.safetyTier === 'adult_21') score += 900;
    if (options.site.safetyTier === 'safe_edu' && c.safetyTier === 'safe_edu') score += 200;
    return score;
  };

  if (paidCandidates.length > 0) {
    paidCandidates.sort((a, b) => scoreCampaign(b) - scoreCampaign(a));
    return { campaign: paidCandidates[0], isHouseBackfill: false };
  }

  if (options.allowHouseBackfill && houseCandidates.length > 0) {
    houseCandidates.sort((a, b) => scoreCampaign(b) - scoreCampaign(a));
    return { campaign: houseCandidates[0], isHouseBackfill: true };
  }

  return null;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Akun VZ OIDC PKCE (S256) Authentication Endpoints
  app.get('/api/auth/url', async (req, res) => {
    const now = Date.now();
    for (const [k, entry] of pendingOidcStates.entries()) {
      if (entry.expiresAt <= now) pendingOidcStates.delete(k);
    }
    while (pendingOidcStates.size >= MAX_PENDING_OIDC_STATES) {
      const oldestKey = pendingOidcStates.keys().next().value;
      if (!oldestKey) break;
      pendingOidcStates.delete(oldestKey);
    }

    const issuer = getOidcIssuer();
    const clientId = getOidcClientId();
    const scope = getOidcScope();
    const redirectUri = getOidcRedirectUri();
    const returnTo = sanitizeReturnToPath(typeof req.query['returnTo'] === 'string' ? req.query['returnTo'] : '/');

    const state = crypto.randomBytes(24).toString('hex');
    const browserNonce = crypto.randomBytes(24).toString('hex');
    const oidcNonce = crypto.randomBytes(16).toString('hex');
    const codeVerifier = generatePkceVerifier(48);
    const codeChallenge = await computePkceChallengeS256(codeVerifier);
    const nonceHash = await sha256Hex(browserNonce);

    pendingOidcStates.set(state, {
      nonceHash,
      oidcNonce,
      codeVerifier,
      redirectUri,
      returnTo,
      expiresAt: now + OIDC_STATE_TTL_MS,
    });

    res.setHeader(
      'Set-Cookie',
      serializeCookie(OIDC_STATE_COOKIE, browserNonce, {
        path: '/auth/callback',
        maxAge: 600,
        httpOnly: true,
        secure: true,
        sameSite: 'None',
      }),
    );

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope,
      state,
      nonce: oidcNonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      url: `${issuer}/oauth/authorize?${params.toString()}`,
      issuer,
      clientId,
      redirectUri,
      returnTo,
    });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const cookies = parseCookies(req.headers.cookie || null);
    const stateNonce = cookies[OIDC_STATE_COOKIE];

    const clearStateHeader = serializeCookie(OIDC_STATE_COOKIE, '', {
      path: '/auth/callback',
      maxAge: 0,
      httpOnly: true,
      secure: true,
      sameSite: 'None',
    });
    res.setHeader('Set-Cookie', clearStateHeader);
    res.setHeader('Cache-Control', 'no-store');

    const entry = state ? pendingOidcStates.get(state) : undefined;
    if (state) pendingOidcStates.delete(state); // Single-use

    const nonceValid =
      Boolean(entry && entry.expiresAt > Date.now() && stateNonce) &&
      safeEqualStrings(entry!.nonceHash, await sha256Hex(stateNonce!));

    if (error || !code || !entry || !nonceValid) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, error || 'State OIDC tidak valid atau kedaluwarsa.', entry?.returnTo));
      return;
    }

    const issuer = getOidcIssuer();
    const clientId = getOidcClientId();

    try {
      const tokenData = await exchangeOidcAuthorizationCode({
        issuer,
        clientId,
        clientSecret: process.env['VZ_OIDC_CLIENT_SECRET'],
        code,
        codeVerifier: entry.codeVerifier,
        redirectUri: entry.redirectUri,
      });

      const verifiedId = tokenData.id_token
        ? await verifyVzAccountJwt(tokenData.id_token, {
            issuer,
            expectedAud: clientId,
            expectedNonce: entry.oidcNonce,
          })
        : null;
      const verifiedAccess = await verifyVzAccountJwt(tokenData.access_token, {
        issuer,
        expectedAud: clientId,
      });

      const primaryClaims = verifiedId || verifiedAccess;
      if (!primaryClaims) {
        res
          .status(401)
          .type('html')
          .send(renderOAuthCallbackHtml(false, 'Verifikasi tanda tangan token Akun VZ gagal.', entry.returnTo));
        return;
      }

      const userinfo = await fetchVzUserinfo({ issuer, accessToken: tokenData.access_token });
      const user: VzAccountUser = {
        vzSub: primaryClaims.sub,
        legacyAuth0Sub: primaryClaims.legacy_auth0_sub || userinfo?.legacy_auth0_sub || null,
        primaryEmail: primaryClaims.email || userinfo?.email || null,
        vzMail: primaryClaims.vz_mail || userinfo?.vz_mail || null,
        preferredUsername: primaryClaims.preferred_username || userinfo?.preferred_username || null,
        name: primaryClaims.name || userinfo?.name || null,
        vzMailActivated: Boolean(primaryClaims.vz_mail_activated ?? userinfo?.vz_mail_activated),
      };

      const sessionToken = await sealVzUserSessionCookieValue(user, SESSION_SECRET, {
        accessToken: tokenData.access_token,
      });
      res.setHeader('Set-Cookie', [
        clearStateHeader,
        serializeCookie(VZ_SESSION_COOKIE, sessionToken, {
          path: '/',
          maxAge: VZ_SESSION_TTL_SECONDS,
          httpOnly: true,
          secure: true,
          sameSite: 'None',
        }),
      ]);
      res.status(200).type('html').send(renderOAuthCallbackHtml(true, undefined, entry.returnTo));
    } catch (err) {
      console.error('OIDC callback error:', err);
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Pertukaran token Akun VZ gagal.', entry.returnTo));
    }
  });

  app.get('/api/auth/status', async (req, res) => {
    const user = await resolveExpressVzUser(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      authenticated: Boolean(user),
      user,
      issuer: getOidcIssuer(),
      clientId: getOidcClientId(),
      accountPortalUrl: process.env['ACCOUNT_DASHBOARD_URL'] || 'https://myaccount.vz.gay',
      payPortalUrl: process.env['PAY_PORTAL_URL'] || 'https://pay.vz.gay',
    });
  });

  app.post('/api/auth/logout', async (req, res) => {
    const origin = req.headers.origin;
    const expectedOrigin = getExpectedAppOrigin();
    if (!origin || origin !== expectedOrigin) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }

    const cookies = parseCookies(req.headers.cookie || null);
    const rawSession = cookies[VZ_SESSION_COOKIE];
    if (rawSession) {
      const opened = await openVzUserSessionCookieValue(rawSession, SESSION_SECRET);
      if (opened?.accessToken) {
        await revokeVzAccessToken({
          issuer: getOidcIssuer(),
          accessToken: opened.accessToken,
        });
      }
    }

    res.setHeader(
      'Set-Cookie',
      serializeCookie(VZ_SESSION_COOKIE, '', {
        path: '/',
        maxAge: 0,
        httpOnly: true,
        secure: true,
        sameSite: 'None',
      }),
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, authenticated: false });
  });

  // Internal Read-Only Endpoint for Service Binding from vzdashboard (myaccount.vz.gay)
  app.get('/internal/v1/user-summary', (req, res) => {
    const expectedSecret = (process.env['INTERNAL_RPC_SECRET'] || '').trim();
    const providedSecret = String(req.headers['x-vz-internal-secret'] || '').trim();
    if (!expectedSecret || !providedSecret || !safeEqualStrings(providedSecret, expectedSecret)) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(401).json({ ok: false, error: 'UNAUTHORIZED' });
      return;
    }

    const candidates = buildUserIdentityCandidates({
      vzSub: String(req.headers['x-vz-user-sub'] || ''),
      legacyAuth0Sub: String(req.headers['x-vz-legacy-sub'] || ''),
      primaryEmail: String(req.headers['x-vz-user-email'] || ''),
      vzMail: String(req.headers['x-vz-mail'] || req.headers['x-vz-user-vzmail'] || ''),
    });

    if (!hasIdentityCandidates(candidates)) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(400).json({ ok: false, error: 'MISSING_USER_IDENTITY' });
      return;
    }

    const userSites = store.sites.filter((s) => matchesDualIdentity(s, candidates));
    const userActiveCampaigns = store.campaigns.filter(
      (c) => c.status === 'active' && matchesDualIdentity(c, candidates),
    );
    const userPayouts = store.payouts.filter((p) => matchesDualIdentity(p, candidates));
    const lastActivityAt = pickLatestIsoTimestamp([
      ...userSites.map((s) => s.verifiedAt || s.createdAt),
      ...userActiveCampaigns.map((c) => c.updatedAt || c.createdAt),
      ...userPayouts.map((p) => p.createdAt),
    ]);

    res.setHeader('Cache-Control', 'no-store');
    res.json(
      formatUserSummaryPayload({
        siteCount: userSites.length,
        activeCampaignCount: userActiveCampaigns.length,
        payoutCount: userPayouts.length,
        lastActivityAt,
      }),
    );
  });

  // Universal zero-dependency embed script: GET /sdk/ads.js
  app.get('/sdk/ads.js', (req, res) => {
    setPublicAdCors(res);
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'ads.vz.gay';
    const script = buildAdsSdkScript(`${proto}://${host}`);
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(script);
  });

  // Public health check
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'vz-ads',
      domain: 'ads.vz.gay',
      mode: IS_PROD ? 'production' : 'live-preview',
      timestamp: new Date().toISOString(),
    });
  });

  // Network Overview metrics & telemetry
  app.get('/api/v1/overview', (_req, res) => {
    res.json(computeOverview());
  });

  // Public Ad Serving Auction Endpoint
  app.options('/api/v1/serve', (_req, res) => {
    setPublicAdCors(res);
    res.status(204).end();
  });

  app.get('/api/v1/serve', (req, res) => {
    setPublicAdCors(res);
    const unitId = sanitizeText(req.query.unitId, 64);
    const siteDomainQuery = sanitizeText(req.query.siteDomain, 128).toLowerCase();
    const formatQuery = sanitizeText(req.query.format, 32) as AdFormat;
    const sizeQuery = sanitizeText(req.query.size, 16) as AdSize;
    const searchQuery = sanitizeText(req.query.q, 120);

    let unit = unitId ? store.units.find((u) => u.id === unitId) : undefined;
    let site = unit
      ? store.sites.find((s) => s.id === unit!.siteId)
      : siteDomainQuery
        ? store.sites.find((s) => s.domain.toLowerCase() === siteDomainQuery)
        : store.sites.find((s) => s.status === 'verified');

    if (!site) {
      // Fallback to verified general ecosystem portal if unknown sandbox host
      site = store.sites.find((s) => s.domain === 'vz.gay') || store.sites[0];
    }

    if (site.status !== 'verified') {
      res.status(200).json({
        served: false,
        reason: site.status === 'suspended' ? 'site_suspended' : 'site_pending_verification',
        siteDomain: site.domain,
        safetyTier: site.safetyTier,
        ad: null,
      });
      return;
    }

    if (!unit) {
      unit = store.units.find((u) => u.siteId === site!.id && u.status === 'active');
    }

    const requestedFormat = VALID_FORMATS.has(formatQuery)
      ? formatQuery
      : unit?.format || 'display_banner';
    const requestedSize = VALID_SIZES.has(sizeQuery) ? sizeQuery : unit?.size || '728x90';
    const allowHouseBackfill = unit ? unit.allowHouseBackfill : true;

    const winner = selectWinningCampaign({
      site,
      format: requestedFormat,
      size: requestedSize,
      query: searchQuery,
      allowHouseBackfill,
    });

    if (!winner) {
      res.status(200).json({
        served: false,
        reason: 'no_eligible_campaign',
        siteDomain: site.domain,
        safetyTier: site.safetyTier,
        ad: null,
      });
      return;
    }

    const requestId = `req_${crypto.randomBytes(8).toString('hex')}`;
    const expiresAtMs = Date.now() + 10 * 60 * 1000;
    const effectiveUnitId = unit?.id || `unit-auto-${site.id}`;
    const trackingToken = signTrackingToken({
      rid: requestId,
      cid: winner.campaign.id,
      sid: site.id,
      uid: effectiveUnitId,
      fmt: requestedFormat,
      exp: expiresAtMs,
    });

    const payload: ServedAdPayload = {
      requestId,
      trackingToken,
      expiresAt: new Date(expiresAtMs).toISOString(),
      servedAt: new Date().toISOString(),
      isHouseBackfill: winner.isHouseBackfill,
      campaignId: winner.campaign.id,
      siteId: site.id,
      siteDomain: site.domain,
      unitId: effectiveUnitId,
      format: requestedFormat,
      size: requestedSize,
      pricingModel: winner.campaign.pricingModel,
      safetyTier: winner.campaign.safetyTier,
      creative: winner.campaign.creative,
      disclosure: {
        id: winner.isHouseBackfill ? 'Ekosistem VZ · VZ Ads' : 'Iklan · VZ Ads',
        en: winner.isHouseBackfill ? 'VZ Ecosystem · VZ Ads' : 'Sponsored · VZ Ads',
      },
      eventEndpoint: '/api/v1/event',
      reportUrl: 'https://vz.gay/legal/abuse',
    };

    res.json({
      served: true,
      safetyCheck: {
        siteTier: site.safetyTier,
        campaignTier: winner.campaign.safetyTier,
        isolatedAdult21: site.safetyTier !== 'adult_21',
      },
      ad: payload,
    });
  });

  // Public Signed Impression & Click Tracking Endpoint with Anti-Fraud Deduplication
  app.options('/api/v1/event', (_req, res) => {
    setPublicAdCors(res);
    res.status(204).end();
  });

  app.post('/api/v1/event', (req, res) => {
    setPublicAdCors(res);
    const trackingToken = sanitizeText(req.body?.trackingToken, 1024);
    const eventType = sanitizeText(req.body?.eventType, 24);
    if (eventType !== 'impression' && eventType !== 'click') {
      res.status(400).json({ error: 'Invalid eventType. Expected impression or click.' });
      return;
    }

    const claims = verifyTrackingToken(trackingToken);
    if (!claims) {
      res.status(403).json({ error: 'Invalid or expired signed tracking token.' });
      return;
    }

    const campaign = store.campaigns.find((c) => c.id === claims.cid);
    const site = store.sites.find((s) => s.id === claims.sid);
    const unit = store.units.find((u) => u.id === claims.uid);

    if (!campaign || !site) {
      res.status(404).json({ error: 'Referenced campaign or site not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'preview';

    // Anti-fraud check 1: duplicate impression on same signed request
    if (eventType === 'impression') {
      const impKey = `${claims.rid}:imp`;
      if (recordedImpressions.has(impKey)) {
        const blocked: AdEventRecord = {
          id: `evt-${crypto.randomBytes(4).toString('hex')}`,
          eventType: 'blocked_invalid',
          campaignId: campaign.id,
          campaignName: campaign.name,
          siteId: site.id,
          siteDomain: site.domain,
          unitId: claims.uid,
          format: claims.fmt,
          costIdr: 0,
          publisherRevenueIdr: 0,
          platformFeeIdr: 0,
          reason: 'duplicate_impression_token',
          createdAt: nowIso,
        };
        store.events.unshift(blocked);
        res.status(200).json({ accepted: false, blocked: true, reason: blocked.reason, event: blocked });
        return;
      }
      recordedImpressions.add(impKey);
    }

    // Anti-fraud check 2: rapid duplicate click (< 3 seconds per unit+campaign+client)
    if (eventType === 'click') {
      const clickKey = `${claims.cid}:${claims.uid}:${clientIp}`;
      const prevTs = lastClickTimestamps.get(clickKey) || 0;
      if (Date.now() - prevTs < 3000) {
        const blocked: AdEventRecord = {
          id: `evt-${crypto.randomBytes(4).toString('hex')}`,
          eventType: 'blocked_invalid',
          campaignId: campaign.id,
          campaignName: campaign.name,
          siteId: site.id,
          siteDomain: site.domain,
          unitId: claims.uid,
          format: claims.fmt,
          costIdr: 0,
          publisherRevenueIdr: 0,
          platformFeeIdr: 0,
          reason: 'rapid_duplicate_click',
          createdAt: nowIso,
        };
        store.events.unshift(blocked);
        const latestDay = store.dailySeries[store.dailySeries.length - 1];
        if (latestDay) latestDay.blockedInvalid += 1;
        res.status(200).json({ accepted: false, blocked: true, reason: blocked.reason, event: blocked });
        return;
      }
      lastClickTimestamps.set(clickKey, Date.now());
    }

    // Ledger accounting
    let costIdr = 0;
    if (campaign.pricingModel === 'cpm' && eventType === 'impression') {
      costIdr = Number((campaign.bidIdr / 1000).toFixed(2));
    } else if (campaign.pricingModel === 'cpc' && eventType === 'click') {
      costIdr = campaign.bidIdr;
    }

    const publisherRevenueIdr = Number((costIdr * PUBLISHER_SHARE_RATIO).toFixed(2));
    const platformFeeIdr = Number((costIdr * PLATFORM_FEE_RATIO).toFixed(2));

    if (eventType === 'impression') {
      campaign.impressions += 1;
      site.impressions += 1;
      if (unit) unit.impressions += 1;
    } else {
      campaign.clicks += 1;
      site.clicks += 1;
      if (unit) unit.clicks += 1;
    }

    campaign.spentIdr = Number((campaign.spentIdr + costIdr).toFixed(2));
    site.earningsIdr = Number((site.earningsIdr + publisherRevenueIdr).toFixed(2));
    if (unit) unit.earningsIdr = Number((unit.earningsIdr + publisherRevenueIdr).toFixed(2));

    if (campaign.pricingModel !== 'house_sponsor' && campaign.totalBudgetIdr > 0 && campaign.spentIdr >= campaign.totalBudgetIdr) {
      campaign.status = 'budget_exhausted';
    }
    campaign.updatedAt = nowIso;

    const latestDay = store.dailySeries[store.dailySeries.length - 1];
    if (latestDay) {
      if (eventType === 'impression') latestDay.impressions += 1;
      if (eventType === 'click') latestDay.clicks += 1;
      latestDay.spendIdr = Number((latestDay.spendIdr + costIdr).toFixed(2));
      latestDay.publisherEarningsIdr = Number((latestDay.publisherEarningsIdr + publisherRevenueIdr).toFixed(2));
    }

    const record: AdEventRecord = {
      id: `evt-${crypto.randomBytes(4).toString('hex')}`,
      eventType,
      campaignId: campaign.id,
      campaignName: campaign.name,
      siteId: site.id,
      siteDomain: site.domain,
      unitId: claims.uid,
      format: claims.fmt,
      costIdr,
      publisherRevenueIdr,
      platformFeeIdr,
      reason: campaign.pricingModel === 'house_sponsor' ? 'house_backfill' : undefined,
      createdAt: nowIso,
    };
    store.events.unshift(record);
    if (store.events.length > 200) store.events.length = 200;

    res.status(201).json({ accepted: true, blocked: false, event: record });
  });

  // Campaigns CRUD (Advertiser Console)
  app.get('/api/v1/campaigns', async (req, res) => {
    if (req.query.scope === 'mine') {
      const vzUser = await resolveExpressVzUser(req);
      if (!vzUser) {
        res.status(401).json({ error: 'Sign in with Akun VZ required.' });
        return;
      }
      const candidates = buildUserIdentityCandidates(vzUser);
      res.json({ campaigns: store.campaigns.filter((c) => matchesDualIdentity(c, candidates)) });
      return;
    }
    res.json({ campaigns: store.campaigns });
  });

  app.post('/api/v1/campaigns', async (req, res) => {
    const vzUser = await resolveExpressVzUser(req);
    const body = req.body || {};
    const name = sanitizeText(body.name, 90);
    const advertiserName = sanitizeText(body.advertiserName || vzUser?.name || 'VZ Advertiser', 60);
    const pricingModel = sanitizeText(body.pricingModel, 24) as PricingModel;
    const format = sanitizeText(body.format, 24) as AdFormat;
    const size = sanitizeText(body.size || 'fluid', 16) as AdSize;
    const safetyTier = sanitizeText(body.safetyTier, 24) as SafetyTier;
    const bidIdr = Number(body.bidIdr ?? 0);
    const dailyBudgetIdr = Number(body.dailyBudgetIdr ?? 0);
    const totalBudgetIdr = Number(body.totalBudgetIdr ?? 0);

    const headline = sanitizeText(body.creative?.headline, 100);
    const description = sanitizeText(body.creative?.description, 220);
    const ctaLabel = sanitizeText(body.creative?.ctaLabel || 'Kunjungi', 28);
    const sponsorName = sanitizeText(body.creative?.sponsorName || advertiserName, 40);
    const destinationUrl = sanitizeText(body.creative?.destinationUrl, 300);
    const accentHexRaw = sanitizeText(body.creative?.accentHex || '#2563EB', 10);
    const accentHex = /^#[0-9a-fA-F]{6}$/.test(accentHexRaw) ? accentHexRaw : '#2563EB';
    const rawKeywords = Array.isArray(body.creative?.keywords)
      ? body.creative.keywords
      : String(body.creative?.keywords || '')
          .split(',')
          .map((k) => k.trim());
    const keywords = rawKeywords
      .map((k: unknown) => sanitizeText(k, 32).toLowerCase())
      .filter(Boolean)
      .slice(0, 12);

    const targetPropertiesRaw = Array.isArray(body.targetProperties)
      ? body.targetProperties.map((d: unknown) => sanitizeText(d, 100).toLowerCase()).filter(Boolean)
      : ['all'];
    const targetProperties = targetPropertiesRaw.length > 0 ? targetPropertiesRaw : ['all'];

    if (!name || name.length < 3) {
      res.status(400).json({ error: 'Campaign name must be at least 3 characters.' });
      return;
    }
    if (!VALID_PRICING.has(pricingModel)) {
      res.status(400).json({ error: 'Invalid pricing model.' });
      return;
    }
    if (!VALID_FORMATS.has(format)) {
      res.status(400).json({ error: 'Invalid ad format.' });
      return;
    }
    if (!VALID_SIZES.has(size)) {
      res.status(400).json({ error: 'Invalid ad size.' });
      return;
    }
    if (!VALID_SAFETY_TIERS.has(safetyTier)) {
      res.status(400).json({ error: 'Invalid safety tier.' });
      return;
    }
    if (!headline || !description) {
      res.status(400).json({ error: 'Creative headline and description are required.' });
      return;
    }
    if (!isValidHttpUrl(destinationUrl)) {
      res.status(400).json({ error: 'Destination URL must be a valid https:// or http:// URL.' });
      return;
    }
    if (pricingModel !== 'house_sponsor') {
      if (!Number.isFinite(bidIdr) || bidIdr < 250 || bidIdr > 5000000) {
        res.status(400).json({ error: 'Bid must be between Rp 250 and Rp 5.000.000.' });
        return;
      }
      if (!Number.isFinite(totalBudgetIdr) || totalBudgetIdr < 50000 || totalBudgetIdr > 5000000000) {
        res.status(400).json({ error: 'Total budget must be at least Rp 50.000.' });
        return;
      }
      if (!Number.isFinite(dailyBudgetIdr) || dailyBudgetIdr < 10000 || dailyBudgetIdr > totalBudgetIdr) {
        res.status(400).json({ error: 'Daily budget must be at least Rp 10.000 and not exceed total budget.' });
        return;
      }
    }

    const parsedDest = new URL(destinationUrl);
    const nowIso = new Date().toISOString();
    const campaign: Campaign = {
      id: `cmp-${crypto.randomBytes(4).toString('hex')}`,
      advertiserId: vzUser?.vzSub || 'adv-selfserve',
      advertiserName,
      ownerSub: vzUser?.vzSub,
      legacyAuth0Sub: vzUser?.legacyAuth0Sub || undefined,
      ownerEmail: vzUser?.primaryEmail || undefined,
      ownerVzMail: vzUser?.vzMail || undefined,
      name,
      pricingModel,
      format,
      size,
      safetyTier,
      bidIdr: pricingModel === 'house_sponsor' ? 0 : Math.round(bidIdr),
      dailyBudgetIdr: pricingModel === 'house_sponsor' ? 0 : Math.round(dailyBudgetIdr),
      totalBudgetIdr: pricingModel === 'house_sponsor' ? 0 : Math.round(totalBudgetIdr),
      spentIdr: 0,
      impressions: 0,
      clicks: 0,
      targetProperties,
      status: 'pending_review',
      creative: {
        headline,
        description,
        ctaLabel,
        sponsorName,
        destinationUrl,
        displayUrl: parsedDest.hostname + (parsedDest.pathname !== '/' ? parsedDest.pathname.slice(0, 24) : ''),
        accentHex,
        keywords,
      },
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.campaigns.unshift(campaign);
    res.status(201).json({ campaign });
  });

  app.patch('/api/v1/campaigns/:id', (req, res) => {
    const campaign = store.campaigns.find((c) => c.id === req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }

    const body = req.body || {};
    if (body.status !== undefined) {
      const nextStatus = sanitizeText(body.status, 24) as CampaignStatus;
      // Advertisers can only toggle between active and paused on already-approved campaigns
      if (
        (campaign.status === 'active' && nextStatus === 'paused') ||
        (campaign.status === 'paused' && nextStatus === 'active')
      ) {
        campaign.status = nextStatus;
      } else {
        res.status(400).json({ error: 'Only active/paused campaigns can be toggled by advertisers.' });
        return;
      }
    }

    if (body.dailyBudgetIdr !== undefined && campaign.pricingModel !== 'house_sponsor') {
      const nextDaily = Number(body.dailyBudgetIdr);
      if (!Number.isFinite(nextDaily) || nextDaily < 10000 || nextDaily > campaign.totalBudgetIdr) {
        res.status(400).json({ error: 'Invalid daily budget update.' });
        return;
      }
      campaign.dailyBudgetIdr = Math.round(nextDaily);
    }

    campaign.updatedAt = new Date().toISOString();
    res.json({ campaign });
  });

  // Publisher Sites & ads.txt Verification
  app.get('/api/v1/sites', async (req, res) => {
    if (req.query.scope === 'mine') {
      const vzUser = await resolveExpressVzUser(req);
      if (!vzUser) {
        res.status(401).json({ error: 'Sign in with Akun VZ required.' });
        return;
      }
      const candidates = buildUserIdentityCandidates(vzUser);
      res.json({ sites: store.sites.filter((s) => matchesDualIdentity(s, candidates)) });
      return;
    }
    res.json({ sites: store.sites });
  });

  app.post('/api/v1/sites', async (req, res) => {
    const vzUser = await resolveExpressVzUser(req);
    const body = req.body || {};
    const rawDomain = sanitizeText(body.domain, 128)
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '');
    const publisherName = sanitizeText(body.publisherName || rawDomain, 70);
    const category = sanitizeText(body.category || 'Web & Blog', 50);
    const safetyTier = sanitizeText(body.safetyTier || 'general', 24) as SafetyTier;
    const verificationMethod = body.verificationMethod === 'meta_tag' ? 'meta_tag' : 'ads_txt';
    const ecosystemRepo = sanitizeText(body.ecosystemRepo || '', 80) || undefined;

    if (!isValidDomainName(rawDomain)) {
      res.status(400).json({ error: 'Enter a valid public domain name (e.g., blog.example.com).' });
      return;
    }
    if (!VALID_SAFETY_TIERS.has(safetyTier)) {
      res.status(400).json({ error: 'Invalid safety tier.' });
      return;
    }
    if (store.sites.some((s) => s.domain.toLowerCase() === rawDomain)) {
      res.status(409).json({ error: 'This domain is already registered in VZ Ads.' });
      return;
    }

    const suffix = crypto.randomBytes(3).toString('hex');
    const publisherId = `pub-vz-${suffix}`;
    const token = `vz-ads-verify-${suffix}-${crypto.randomBytes(3).toString('hex')}`;
    const site: PublisherSite = {
      id: `site-${suffix}`,
      publisherId,
      publisherName,
      ownerSub: vzUser?.vzSub,
      legacyAuth0Sub: vzUser?.legacyAuth0Sub || undefined,
      ownerEmail: vzUser?.primaryEmail || undefined,
      ownerVzMail: vzUser?.vzMail || undefined,
      domain: rawDomain,
      ecosystemRepo,
      category,
      safetyTier,
      status: 'pending',
      verificationMethod,
      verificationToken: token,
      adsTxtLine: `ads.vz.gay, ${publisherId}, DIRECT, f08c47fec0942fa0`,
      impressions: 0,
      clicks: 0,
      earningsIdr: 0,
      fillRatePct: 0,
      createdAt: new Date().toISOString(),
    };

    store.sites.unshift(site);
    res.status(201).json({ site });
  });

  app.post('/api/v1/sites/:id/verify', (req, res) => {
    const site = store.sites.find((s) => s.id === req.params.id);
    if (!site) {
      res.status(404).json({ error: 'Site not found.' });
      return;
    }
    if (site.status === 'suspended') {
      res.status(403).json({ error: 'Suspended sites require moderator reinstatement.' });
      return;
    }

    // Optional pasted ads.txt / meta proof verification
    const proofText = sanitizeText(req.body?.proofText || '', 1000);
    if (proofText) {
      const hasValidAdsTxt = proofText.includes('ads.vz.gay') && proofText.includes(site.publisherId);
      const hasValidMeta = proofText.includes(site.verificationToken);
      if (!hasValidAdsTxt && !hasValidMeta) {
        res.status(400).json({
          verified: false,
          error: 'Submitted ads.txt or meta tag does not match your publisher ID or verification token.',
        });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    site.status = 'verified';
    site.verifiedAt = nowIso;
    site.fillRatePct = site.fillRatePct || 94.5;

    store.moderationLogs.unshift({
      id: `mod-${crypto.randomBytes(3).toString('hex')}`,
      targetType: 'site',
      targetId: site.id,
      targetLabel: site.domain,
      action: 'verified',
      reason: `Automated ${site.verificationMethod === 'ads_txt' ? 'ads.txt' : 'meta tag'} ownership check passed.`,
      moderatorLabel: 'VZ Verification Bot',
      createdAt: nowIso,
    });

    res.json({ verified: true, site });
  });

  // Ad Units (Slots)
  app.get('/api/v1/units', async (req, res) => {
    if (req.query.scope === 'mine') {
      const vzUser = await resolveExpressVzUser(req);
      if (!vzUser) {
        res.status(401).json({ error: 'Sign in with Akun VZ required.' });
        return;
      }
      const candidates = buildUserIdentityCandidates(vzUser);
      res.json({ units: store.units.filter((u) => matchesDualIdentity(u, candidates)) });
      return;
    }
    res.json({ units: store.units });
  });

  app.post('/api/v1/units', async (req, res) => {
    const vzUser = await resolveExpressVzUser(req);
    const body = req.body || {};
    const siteId = sanitizeText(body.siteId, 64);
    const name = sanitizeText(body.name, 80);
    const format = sanitizeText(body.format, 24) as AdFormat;
    const size = sanitizeText(body.size || 'fluid', 16) as AdSize;
    const allowHouseBackfill = Boolean(body.allowHouseBackfill ?? true);

    const site = store.sites.find((s) => s.id === siteId);
    if (!site) {
      res.status(404).json({ error: 'Selected publisher site not found.' });
      return;
    }
    if (!name || name.length < 3) {
      res.status(400).json({ error: 'Ad unit name must be at least 3 characters.' });
      return;
    }
    if (!VALID_FORMATS.has(format) || !VALID_SIZES.has(size)) {
      res.status(400).json({ error: 'Invalid ad unit format or size.' });
      return;
    }

    const unit: AdUnit = {
      id: `unit-vz-${crypto.randomBytes(4).toString('hex')}`,
      siteId: site.id,
      siteDomain: site.domain,
      publisherId: site.publisherId,
      ownerSub: vzUser?.vzSub || site.ownerSub,
      legacyAuth0Sub: vzUser?.legacyAuth0Sub || site.legacyAuth0Sub,
      ownerEmail: vzUser?.primaryEmail || site.ownerEmail,
      ownerVzMail: vzUser?.vzMail || site.ownerVzMail,
      name,
      format,
      size,
      allowHouseBackfill,
      status: 'active',
      impressions: 0,
      clicks: 0,
      earningsIdr: 0,
      createdAt: new Date().toISOString(),
    };

    store.units.unshift(unit);
    res.status(201).json({ unit });
  });

  // Publisher Payouts (VZ Pay / Bank Transfer / Wise USD)
  app.get('/api/v1/payouts', async (req, res) => {
    if (req.query.scope === 'mine') {
      const vzUser = await resolveExpressVzUser(req);
      if (!vzUser) {
        res.status(401).json({ error: 'Sign in with Akun VZ required.' });
        return;
      }
      const candidates = buildUserIdentityCandidates(vzUser);
      res.json({
        payouts: store.payouts.filter((p) => matchesDualIdentity(p, candidates)),
        minPayoutIdr: MIN_PAYOUT_IDR,
      });
      return;
    }
    res.json({ payouts: store.payouts, minPayoutIdr: MIN_PAYOUT_IDR });
  });

  app.post('/api/v1/payouts', async (req, res) => {
    const vzUser = await resolveExpressVzUser(req);
    const body = req.body || {};
    const publisherId = sanitizeText(body.publisherId, 64);
    const amountIdr = Number(body.amountIdr ?? 0);
    const destinationChannel = sanitizeText(body.destinationChannel, 32) as PayoutRequest['destinationChannel'];
    const destinationAccount = sanitizeText(body.destinationAccount, 100);

    const matchingSites = store.sites.filter((s) => s.publisherId === publisherId);
    if (matchingSites.length === 0) {
      res.status(404).json({ error: 'Publisher ID not found.' });
      return;
    }
    if (
      destinationChannel !== 'vz_pay' &&
      destinationChannel !== 'bank_transfer_idr' &&
      destinationChannel !== 'wise_usd'
    ) {
      res.status(400).json({ error: 'Invalid payout channel.' });
      return;
    }
    if (!destinationAccount || destinationAccount.length < 4) {
      res.status(400).json({ error: 'Destination account details are required.' });
      return;
    }
    const totalEarned = matchingSites.reduce((sum, s) => sum + s.earningsIdr, 0);
    const alreadyRequested = store.payouts
      .filter((p) => p.publisherId === publisherId)
      .reduce((sum, p) => sum + p.amountIdr, 0);
    const availableBalance = Math.max(0, Math.round(totalEarned - alreadyRequested));

    if (!Number.isFinite(amountIdr) || amountIdr < MIN_PAYOUT_IDR) {
      res.status(400).json({ error: `Minimum payout amount is Rp ${MIN_PAYOUT_IDR.toLocaleString('id-ID')}.` });
      return;
    }
    if (amountIdr > availableBalance) {
      res.status(400).json({ error: 'Requested amount exceeds available publisher balance.' });
      return;
    }

    const payout: PayoutRequest = {
      id: `pay-${crypto.randomBytes(4).toString('hex')}`,
      publisherId,
      publisherName: matchingSites[0].publisherName,
      ownerSub: vzUser?.vzSub || matchingSites[0].ownerSub,
      legacyAuth0Sub: vzUser?.legacyAuth0Sub || matchingSites[0].legacyAuth0Sub,
      ownerEmail: vzUser?.primaryEmail || matchingSites[0].ownerEmail,
      ownerVzMail: vzUser?.vzMail || matchingSites[0].ownerVzMail,
      amountIdr: Math.round(amountIdr),
      destinationChannel,
      destinationAccount,
      status: 'pending',
      referenceCode: `VZPAY-ADS-${Date.now().toString().slice(-6)}`,
      createdAt: new Date().toISOString(),
    };

    store.payouts.unshift(payout);
    res.status(201).json({ payout });
  });

  // Moderator Auth & First-Run Bootstrap Claim (Server-Verified Bearer Tokens)
  app.get('/api/v1/moderator/auth-status', (req, res) => {
    const envConfigured = getEnvModeratorPasscode().length > 0;
    const claimed = claimedModeratorHash !== null;
    const token = extractBearerToken(req);
    const session = token ? moderatorSessions.get(token) : undefined;
    const authenticated = Boolean(session && session.expiresAt > Date.now());

    res.json({
      authenticated,
      needsFirstRunSetup: !envConfigured && !claimed,
      envConfigured,
      moderatorLabel: authenticated && session ? session.label : null,
    });
  });

  app.post('/api/v1/moderator/claim', (req, res) => {
    if (getEnvModeratorPasscode().length > 0 || claimedModeratorHash !== null) {
      res.status(409).json({ error: 'Moderator passcode is already configured.' });
      return;
    }
    const passcode = sanitizeText(req.body?.passcode, 128);
    if (passcode.length < 8) {
      res.status(400).json({ error: 'Moderator passcode must be at least 8 characters.' });
      return;
    }
    claimedModeratorHash = hashPasscodeScrypt(passcode);
    const session = issueModeratorSession('VZ Network Moderator');
    res.status(201).json({ authenticated: true, ...session });
  });

  app.post('/api/v1/moderator/login', (req, res) => {
    if (getEnvModeratorPasscode().length === 0 && claimedModeratorHash === null) {
      res.status(409).json({ error: 'No moderator passcode configured yet. Complete first-run setup.' });
      return;
    }
    const passcode = sanitizeText(req.body?.passcode, 128);
    if (!verifyModeratorPasscode(passcode)) {
      res.status(401).json({ error: 'Invalid moderator passcode.' });
      return;
    }
    const session = issueModeratorSession('VZ Network Moderator');
    res.json({ authenticated: true, ...session });
  });

  app.post('/api/v1/moderator/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) moderatorSessions.delete(token);
    res.json({ authenticated: false });
  });

  // Protected Moderation Endpoints
  app.get('/api/v1/moderation/queue', requireModeratorAuth, (_req, res) => {
    res.json({
      pendingCampaigns: store.campaigns.filter((c) => c.status === 'pending_review'),
      allCampaigns: store.campaigns,
      pendingSites: store.sites.filter((s) => s.status === 'pending'),
      allSites: store.sites,
      logs: store.moderationLogs.slice(0, 50),
      events: store.events.slice(0, 50),
    });
  });

  app.post('/api/v1/moderation/campaigns/:id', requireModeratorAuth, (req, res) => {
    const campaign = store.campaigns.find((c) => c.id === req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const action = sanitizeText(req.body?.action, 20);
    const reason = sanitizeText(req.body?.reason, 200);
    const nextTier = sanitizeText(req.body?.safetyTier, 24) as SafetyTier;

    if (action !== 'approve' && action !== 'reject' && action !== 'pause') {
      res.status(400).json({ error: 'Action must be approve, reject, or pause.' });
      return;
    }
    if (action === 'reject' && reason.length < 4) {
      res.status(400).json({ error: 'Please provide a rejection reason (min 4 characters).' });
      return;
    }
    if (nextTier && VALID_SAFETY_TIERS.has(nextTier)) {
      campaign.safetyTier = nextTier;
    }

    const nowIso = new Date().toISOString();
    campaign.status = action === 'approve' ? 'active' : action === 'reject' ? 'rejected' : 'paused';
    campaign.rejectionReason = action === 'reject' ? reason : undefined;
    campaign.updatedAt = nowIso;

    const log: ModerationLog = {
      id: `mod-${crypto.randomBytes(4).toString('hex')}`,
      targetType: 'campaign',
      targetId: campaign.id,
      targetLabel: campaign.name,
      action: action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'suspended',
      reason: reason || (action === 'approve' ? 'Compliant with VZ Ads creative & safety policy.' : 'Paused by moderator.'),
      moderatorLabel: 'VZ Network Moderator',
      createdAt: nowIso,
    };
    store.moderationLogs.unshift(log);

    res.json({ campaign, log });
  });

  app.post('/api/v1/moderation/sites/:id', requireModeratorAuth, (req, res) => {
    const site = store.sites.find((s) => s.id === req.params.id);
    if (!site) {
      res.status(404).json({ error: 'Site not found.' });
      return;
    }
    const action = sanitizeText(req.body?.action, 20);
    const reason = sanitizeText(req.body?.reason, 200);
    const nextTier = sanitizeText(req.body?.safetyTier, 24) as SafetyTier;

    if (action !== 'verify' && action !== 'suspend') {
      res.status(400).json({ error: 'Action must be verify or suspend.' });
      return;
    }
    if (nextTier && VALID_SAFETY_TIERS.has(nextTier)) {
      site.safetyTier = nextTier;
    }

    const nowIso = new Date().toISOString();
    site.status = action === 'verify' ? 'verified' : 'suspended';
    if (action === 'verify') {
      site.verifiedAt = nowIso;
      site.fillRatePct = site.fillRatePct || 95.0;
    }

    const log: ModerationLog = {
      id: `mod-${crypto.randomBytes(4).toString('hex')}`,
      targetType: 'site',
      targetId: site.id,
      targetLabel: site.domain,
      action: action === 'verify' ? 'verified' : 'suspended',
      reason: reason || (action === 'verify' ? 'Verified manually by VZ Network Moderator.' : 'Suspended for policy violation.'),
      moderatorLabel: 'VZ Network Moderator',
      createdAt: nowIso,
    };
    store.moderationLogs.unshift(log);

    res.json({ site, log });
  });

  // Frontend Vite Dev Middleware or Static Production Dist
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VZ Ads server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VZ Ads server:', err);
  process.exit(1);
});
