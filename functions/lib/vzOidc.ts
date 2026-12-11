/**
 * Pure Web Standard / Web Crypto OIDC PKCE (S256) & JWKS Verifier for Akun VZ (accounts.vz.gay).
 * Supports both Cloudflare Workers Service Binding (`VZACCOUNTS`) and public HTTPS JWKS/OIDC endpoints.
 * Zero Node.js built-in imports so it runs identically in Cloudflare Pages Functions and Node.js 20+.
 */

import type { VzAccountUser } from '../../src/shared/vzIdentity';
import type { CfFetcher, CloudflareEnv } from '../types';
import { constantTimeEqual, randomHex, resolveSigningSecret, signHmacToken, verifyHmacToken } from './edgeCrypto';

export const VZ_DEFAULT_ISSUER = 'https://accounts.vz.gay';
export const VZ_DEFAULT_CLIENT_ID = 'vzads';
export const VZ_DEFAULT_SCOPE = 'openid profile email';

export const OIDC_STATE_COOKIE = 'oauth_state_nonce';
export const OIDC_TX_COOKIE = 'vzads_oidc_tx';
export const VZ_SESSION_COOKIE = 'vzads_session';

const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;
const OIDC_TX_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface JwkKey extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

interface JwksCacheEntry {
  keys: JwkKey[];
  fetchedAt: number;
}

const jwksCache = new Map<string, JwksCacheEntry>();

export interface VerifiedVzJwtClaims {
  iss: string;
  sub: string;
  aud?: string | string[];
  exp: number;
  iat?: number;
  nonce?: string;
  scope?: string;
  preferred_username?: string;
  name?: string;
  email?: string;
  email_verified?: boolean;
  vz_mail?: string;
  vz_mail_activated?: boolean;
  legacy_auth0_sub?: string;
}

export interface SignedVzSessionClaims extends Record<string, unknown> {
  typ: 'vz_user_session';
  sub: string;
  legacySub?: string | null;
  email?: string | null;
  vzMail?: string | null;
  username?: string | null;
  name?: string | null;
  vzMailActivated?: boolean;
  exp: number;
}

interface SignedOidcTxClaims extends Record<string, unknown> {
  typ: 'oidc_tx';
  state: string;
  nonceHash: string;
  oidcNonce: string;
  codeVerifier: string;
  redirectUri: string;
  exp: number;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(encoded: string): Uint8Array {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (encoded.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function base64UrlToUtf8(encoded: string): string {
  return new TextDecoder().decode(base64UrlToBytes(encoded));
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const bytes = new Uint8Array(digest);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function generatePkceVerifier(byteLength = 48): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export async function computePkceChallengeS256(codeVerifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
  return bytesToBase64Url(new Uint8Array(digest));
}

export function normalizeIssuer(raw?: string): string {
  return (raw || VZ_DEFAULT_ISSUER).trim().replace(/\/+$/, '');
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function serializeCookie(
  name: string,
  value: string,
  options: { path?: string; maxAge?: number; httpOnly?: boolean; secure?: boolean; sameSite?: 'None' | 'Lax' },
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path || '/'}`);
  if (typeof options.maxAge === 'number') parts.push(`Max-Age=${options.maxAge}`);
  if (options.httpOnly !== false) parts.push('HttpOnly');
  if (options.secure !== false) parts.push('Secure');
  parts.push(`SameSite=${options.sameSite || 'None'}`);
  return parts.join('; ');
}

export function isAllowedOriginHeader(originHeader: string | null, allowedOrigins: string[]): boolean {
  if (!originHeader) return false;
  const clean = originHeader.trim().replace(/\/+$/, '');
  return allowedOrigins.some((allowed) => allowed.trim().replace(/\/+$/, '') === clean);
}

async function fetchJwksKeys(options: {
  issuer: string;
  vzAccountsBinding?: CfFetcher;
  forceRefresh?: boolean;
}): Promise<JwkKey[]> {
  const cacheKey = options.vzAccountsBinding ? `binding:${options.issuer}` : options.issuer;
  const cached = jwksCache.get(cacheKey);
  if (!options.forceRefresh && cached && Date.now() - cached.fetchedAt < JWKS_CACHE_TTL_MS) {
    return cached.keys;
  }

  const endpoint = options.vzAccountsBinding
    ? 'https://vzaccounts.internal/.well-known/jwks.json'
    : `${options.issuer}/.well-known/jwks.json`;
  const fetcher = options.vzAccountsBinding
    ? options.vzAccountsBinding.fetch.bind(options.vzAccountsBinding)
    : fetch;

  const resp = await fetcher(endpoint, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!resp.ok) {
    throw new Error(`JWKS fetch failed (${resp.status})`);
  }
  const data = (await resp.json()) as { keys?: JwkKey[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  jwksCache.set(cacheKey, { keys, fetchedAt: Date.now() });
  return keys;
}

async function verifyJwtWithJwk(
  jwk: JwkKey,
  alg: 'ES256' | 'RS256',
  signingInput: string,
  sigBytes: Uint8Array,
): Promise<boolean> {
  const importAlg =
    alg === 'ES256'
      ? ({ name: 'ECDSA', namedCurve: 'P-256' } as EcKeyImportParams)
      : ({ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as RsaHashedImportParams);

  const verifyAlg =
    alg === 'ES256'
      ? ({ name: 'ECDSA', hash: 'SHA-256' } as EcdsaParams)
      : ({ name: 'RSASSA-PKCS1-v1_5' } as AlgorithmIdentifier);

  const publicKey = await crypto.subtle.importKey('jwk', jwk, importAlg, false, ['verify']);
  return crypto.subtle.verify(
    verifyAlg,
    publicKey,
    sigBytes as BufferSource,
    new TextEncoder().encode(signingInput) as BufferSource,
  );
}

/**
 * Cryptographically verifies an Akun VZ JWT (id_token or access_token) against
 * `https://accounts.vz.gay/.well-known/jwks.json` or Service Binding `VZACCOUNTS`.
 */
export async function verifyVzAccountJwt(
  token: string,
  options: {
    issuer?: string;
    expectedAud?: string;
    expectedNonce?: string;
    vzAccountsBinding?: CfFetcher;
  },
): Promise<VerifiedVzJwtClaims | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  let header: { alg?: string; kid?: string; typ?: string };
  let payload: VerifiedVzJwtClaims;
  try {
    header = JSON.parse(base64UrlToUtf8(headerB64)) as { alg?: string; kid?: string; typ?: string };
    payload = JSON.parse(base64UrlToUtf8(payloadB64)) as VerifiedVzJwtClaims;
  } catch {
    return null;
  }

  if (header.alg !== 'ES256' && header.alg !== 'RS256') {
    return null;
  }

  const expectedIssuer = normalizeIssuer(options.issuer);
  if (!payload.iss || normalizeIssuer(payload.iss) !== expectedIssuer) {
    return null;
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    return null;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp + 30 < nowSec) {
    return null;
  }
  if (options.expectedAud) {
    const audMatch = Array.isArray(payload.aud)
      ? payload.aud.includes(options.expectedAud)
      : payload.aud === options.expectedAud;
    if (!audMatch) return null;
  }
  if (options.expectedNonce && payload.nonce !== options.expectedNonce) {
    return null;
  }

  let keys: JwkKey[];
  try {
    keys = await fetchJwksKeys({
      issuer: expectedIssuer,
      vzAccountsBinding: options.vzAccountsBinding,
    });
  } catch {
    return null;
  }

  let candidates = header.kid ? keys.filter((k) => k.kid === header.kid) : keys;
  if (candidates.length === 0 && header.kid) {
    try {
      keys = await fetchJwksKeys({
        issuer: expectedIssuer,
        vzAccountsBinding: options.vzAccountsBinding,
        forceRefresh: true,
      });
      candidates = keys.filter((k) => k.kid === header.kid);
    } catch {
      return null;
    }
  }
  if (candidates.length === 0) candidates = keys;

  const signingInput = `${headerB64}.${payloadB64}`;
  const sigBytes = base64UrlToBytes(sigB64);

  for (const jwk of candidates) {
    try {
      const ok = await verifyJwtWithJwk(jwk, header.alg, signingInput, sigBytes);
      if (ok) return payload;
    } catch {
      // Try next key in JWKS
    }
  }
  return null;
}

export async function createOidcAuthorizationRequest(options: {
  issuer: string;
  clientId: string;
  redirectUri: string;
  scope: string;
  signingSecret: string;
}): Promise<{
  authorizeUrl: string;
  state: string;
  browserNonce: string;
  signedTxToken: string;
  codeVerifier: string;
  oidcNonce: string;
  nonceHash: string;
}> {
  const state = randomHex(24);
  const browserNonce = randomHex(24);
  const oidcNonce = randomHex(16);
  const codeVerifier = generatePkceVerifier(48);
  const codeChallenge = await computePkceChallengeS256(codeVerifier);
  const nonceHash = await sha256Hex(browserNonce);

  const signedTxToken = await signHmacToken(
    {
      typ: 'oidc_tx',
      state,
      nonceHash,
      oidcNonce,
      codeVerifier,
      redirectUri: options.redirectUri,
      exp: Date.now() + OIDC_TX_TTL_MS,
    } satisfies SignedOidcTxClaims,
    options.signingSecret,
  );

  const params = new URLSearchParams({
    client_id: options.clientId,
    redirect_uri: options.redirectUri,
    response_type: 'code',
    scope: options.scope,
    state,
    nonce: oidcNonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  return {
    authorizeUrl: `${normalizeIssuer(options.issuer)}/oauth/authorize?${params.toString()}`,
    state,
    browserNonce,
    signedTxToken,
    codeVerifier,
    oidcNonce,
    nonceHash,
  };
}

export async function verifyOidcCallbackTransaction(options: {
  incomingState: string | undefined;
  browserNonceCookie: string | undefined;
  signedTxCookie: string | undefined;
  signingSecret: string;
}): Promise<{ codeVerifier: string; redirectUri: string; oidcNonce: string } | null> {
  if (!options.incomingState || !options.browserNonceCookie || !options.signedTxCookie) {
    return null;
  }
  const tx = await verifyHmacToken<SignedOidcTxClaims>(options.signedTxCookie, options.signingSecret);
  if (!tx || tx.typ !== 'oidc_tx') return null;
  if (!constantTimeEqual(tx.state, options.incomingState)) return null;

  const actualNonceHash = await sha256Hex(options.browserNonceCookie);
  if (!constantTimeEqual(tx.nonceHash, actualNonceHash)) return null;

  return {
    codeVerifier: tx.codeVerifier,
    redirectUri: tx.redirectUri,
    oidcNonce: tx.oidcNonce,
  };
}

export async function exchangeOidcAuthorizationCode(options: {
  issuer: string;
  clientId: string;
  clientSecret?: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  vzAccountsBinding?: CfFetcher;
}): Promise<{ access_token: string; id_token?: string; scope?: string; expires_in?: number }> {
  const endpoint = options.vzAccountsBinding
    ? 'https://vzaccounts.internal/oauth/token'
    : `${normalizeIssuer(options.issuer)}/oauth/token`;
  const fetcher = options.vzAccountsBinding
    ? options.vzAccountsBinding.fetch.bind(options.vzAccountsBinding)
    : fetch;

  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: options.clientId,
    code: options.code,
    redirect_uri: options.redirectUri,
    code_verifier: options.codeVerifier,
  });
  if (options.clientSecret) {
    form.set('client_secret', options.clientSecret);
  }

  const resp = await fetcher(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    id_token?: string;
    scope?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Token exchange failed (${resp.status})`);
  }
  return {
    access_token: data.access_token,
    id_token: data.id_token,
    scope: data.scope,
    expires_in: data.expires_in,
  };
}

export async function fetchVzUserinfo(options: {
  issuer: string;
  accessToken: string;
  vzAccountsBinding?: CfFetcher;
}): Promise<Partial<VerifiedVzJwtClaims> | null> {
  const endpoint = options.vzAccountsBinding
    ? 'https://vzaccounts.internal/oauth/userinfo'
    : `${normalizeIssuer(options.issuer)}/oauth/userinfo`;
  const fetcher = options.vzAccountsBinding
    ? options.vzAccountsBinding.fetch.bind(options.vzAccountsBinding)
    : fetch;

  try {
    const resp = await fetcher(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${options.accessToken}`,
      },
    });
    if (!resp.ok) return null;
    return (await resp.json()) as Partial<VerifiedVzJwtClaims>;
  } catch {
    return null;
  }
}

export async function signVzUserSessionCookieValue(
  user: VzAccountUser,
  signingSecret: string,
): Promise<string> {
  return signHmacToken(
    {
      typ: 'vz_user_session',
      sub: user.vzSub,
      legacySub: user.legacyAuth0Sub || null,
      email: user.primaryEmail || null,
      vzMail: user.vzMail || null,
      username: user.preferredUsername || null,
      name: user.name || null,
      vzMailActivated: Boolean(user.vzMailActivated),
      exp: Date.now() + SESSION_TTL_MS,
    } satisfies SignedVzSessionClaims,
    signingSecret,
  );
}

/**
 * Resolves the signed-in Akun VZ user from either:
 * 1. `Authorization: Bearer <OIDC JWT>` verified via JWKS / `VZACCOUNTS` binding
 * 2. Signed `vzads_session` HttpOnly cookie created by `/auth/callback`
 */
export async function resolveVzUserFromRequest(
  request: Request,
  env: Pick<
    CloudflareEnv,
    'VZ_ACCOUNTS_ISSUER' | 'VZ_OIDC_CLIENT_ID' | 'VZ_ADS_SIGNING_SECRET' | 'VZACCOUNTS'
  >,
): Promise<VzAccountUser | null> {
  const issuer = normalizeIssuer(env.VZ_ACCOUNTS_ISSUER);
  const clientId = (env.VZ_OIDC_CLIENT_ID || VZ_DEFAULT_CLIENT_ID).trim();

  // 1. Bearer JWT validation (for direct API / Worker calls)
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    // Standard OIDC JWTs have 3 dot-separated segments (moderator HMAC tokens have 2)
    if (token.split('.').length === 3) {
      const claims = await verifyVzAccountJwt(token, {
        issuer,
        expectedAud: clientId,
        vzAccountsBinding: env.VZACCOUNTS,
      });
      if (claims) {
        let userinfo: Partial<VerifiedVzJwtClaims> | null = null;
        if (!claims.email && !claims.vz_mail) {
          userinfo = await fetchVzUserinfo({
            issuer,
            accessToken: token,
            vzAccountsBinding: env.VZACCOUNTS,
          });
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

  // 2. Signed HttpOnly session cookie
  const cookies = parseCookies(request.headers.get('Cookie'));
  const sessionCookie = cookies[VZ_SESSION_COOKIE];
  if (!sessionCookie) return null;

  const secret = resolveSigningSecret(env.VZ_ADS_SIGNING_SECRET);
  const session = await verifyHmacToken<SignedVzSessionClaims>(sessionCookie, secret);
  if (!session || session.typ !== 'vz_user_session' || !session.sub) return null;

  return {
    vzSub: String(session.sub),
    legacyAuth0Sub: session.legacySub ? String(session.legacySub) : null,
    primaryEmail: session.email ? String(session.email) : null,
    vzMail: session.vzMail ? String(session.vzMail) : null,
    preferredUsername: session.username ? String(session.username) : null,
    name: session.name ? String(session.name) : null,
    vzMailActivated: Boolean(session.vzMailActivated),
  };
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Masuk dengan Akun VZ berhasil. Jendela ini akan tertutup otomatis.'
    : 'Autentikasi Akun VZ belum berhasil. Anda dapat menutup jendela ini dan mencoba lagi.';

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Akun VZ — ads.vz.gay</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; padding: 32px; color: #0f172a; background: #fafafa; }
    </style>
  </head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
