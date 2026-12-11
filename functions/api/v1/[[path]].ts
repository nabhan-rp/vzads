import {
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
  type PayoutRequest,
  type PricingModel,
  type PublisherSite,
  type SafetyTier,
  type ServedAdPayload,
} from '../../../src/shared/adsTypes';
import { buildUserIdentityCandidates } from '../../../src/shared/vzIdentity';
import {
  constantTimeEqual,
  hashPasscodePbkdf2,
  randomHex,
  resolveSigningSecret,
  signHmacToken,
  verifyHmacToken,
  verifyPasscodePbkdf2,
} from '../../lib/edgeCrypto';
import { EdgeAdsRepository } from '../../lib/edgeStore';
import { resolveVzUserFromRequest } from '../../lib/vzOidc';
import type { CloudflareEnv, PagesFunction } from '../../types';

const VALID_FORMATS = new Set<AdFormat>(['display_banner', 'native_feed', 'sponsored_search', 'utility_ribbon']);
const VALID_SIZES = new Set<AdSize>(['728x90', '300x250', '320x100', '160x600', 'fluid']);
const VALID_SAFETY_TIERS = new Set<SafetyTier>(['safe_edu', 'general', 'adult_21']);
const VALID_PRICING = new Set<PricingModel>(['cpc', 'cpm', 'house_sponsor']);

const PUBLIC_CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function sanitizeText(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

async function parseJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const raw = await request.json();
    return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function extractBearer(request: Request): string | null {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

interface ModeratorSessionClaims extends Record<string, unknown> {
  role: 'moderator';
  label: string;
  exp: number;
}

interface TrackingTokenClaims extends Record<string, unknown> {
  rid: string;
  cid: string;
  sid: string;
  uid: string;
  fmt: AdFormat;
  exp: number;
}

async function verifyModeratorRequest(request: Request, env: CloudflareEnv): Promise<ModeratorSessionClaims | null> {
  const token = extractBearer(request);
  if (!token) return null;
  const secret = resolveSigningSecret(env.VZ_ADS_SIGNING_SECRET);
  const claims = await verifyHmacToken<ModeratorSessionClaims>(token, secret);
  if (!claims || claims.role !== 'moderator') return null;
  return claims;
}

function selectWinningCampaign(
  campaigns: Campaign[],
  options: {
    site: PublisherSite;
    format?: AdFormat;
    size?: AdSize;
    query?: string;
    allowHouseBackfill: boolean;
  },
): { campaign: Campaign; isHouseBackfill: boolean } | null {
  const queryTerms = (options.query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const eligible = campaigns.filter((c) => {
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

  const paid = eligible.filter((c) => c.pricingModel !== 'house_sponsor');
  const house = eligible.filter((c) => c.pricingModel === 'house_sponsor');

  const score = (c: Campaign): number => {
    let val = 0;
    if (options.format && c.format === options.format) val += 500;
    if (options.size && c.size === options.size) val += 150;
    if (queryTerms.length > 0) {
      const text = [c.name, c.creative.headline, c.creative.description, ...c.creative.keywords]
        .join(' ')
        .toLowerCase();
      for (const term of queryTerms) {
        if (text.includes(term)) val += 350;
      }
    }
    const estCtr = c.impressions > 500 ? Math.max(0.008, c.clicks / c.impressions) : 0.02;
    const ecpm = c.pricingModel === 'cpc' ? c.bidIdr * estCtr * 1000 : c.bidIdr;
    val += ecpm / 100;
    if (options.site.safetyTier === 'adult_21' && c.safetyTier === 'adult_21') val += 900;
    if (options.site.safetyTier === 'safe_edu' && c.safetyTier === 'safe_edu') val += 200;
    return val;
  };

  if (paid.length > 0) {
    paid.sort((a, b) => score(b) - score(a));
    return { campaign: paid[0], isHouseBackfill: false };
  }
  if (options.allowHouseBackfill && house.length > 0) {
    house.sort((a, b) => score(b) - score(a));
    return { campaign: house[0], isHouseBackfill: true };
  }
  return null;
}

export const onRequest: PagesFunction = async ({ request, env, params }) => {
  const method = request.method.toUpperCase();
  const rawSegments = params.path;
  const segments = Array.isArray(rawSegments)
    ? rawSegments.filter(Boolean)
    : typeof rawSegments === 'string'
      ? rawSegments.split('/').filter(Boolean)
      : [];
  const routeKey = segments.join('/');
  const repo = new EdgeAdsRepository(env);
  const secret = resolveSigningSecret(env.VZ_ADS_SIGNING_SECRET);

  // Public CORS preflight strictly for /serve and /event
  if (method === 'OPTIONS' && (routeKey === 'serve' || routeKey === 'event')) {
    return new Response(null, { status: 204, headers: PUBLIC_CORS });
  }

  // GET /api/v1/health
  if (method === 'GET' && routeKey === 'health') {
    return jsonResponse({
      ok: true,
      service: 'vz-ads',
      domain: env.APP_DOMAIN || 'ads.vz.gay',
      runtime: 'cloudflare-pages-functions',
      storageMode: repo.storageMode,
      timestamp: new Date().toISOString(),
    });
  }

  // GET /api/v1/overview
  if (method === 'GET' && routeKey === 'overview') {
    const overview = await repo.computeOverview();
    return jsonResponse(overview);
  }

  // GET /api/v1/serve
  if (method === 'GET' && routeKey === 'serve') {
    const url = new URL(request.url);
    const unitId = sanitizeText(url.searchParams.get('unitId'), 64);
    const siteDomainQuery = sanitizeText(url.searchParams.get('siteDomain'), 128).toLowerCase();
    const formatQuery = sanitizeText(url.searchParams.get('format'), 32) as AdFormat;
    const sizeQuery = sanitizeText(url.searchParams.get('size'), 16) as AdSize;
    const searchQuery = sanitizeText(url.searchParams.get('q'), 120);

    const [sites, units, campaigns] = await Promise.all([
      repo.listSites(),
      repo.listUnits(),
      repo.listCampaigns(),
    ]);

    let unit = unitId ? units.find((u) => u.id === unitId) : undefined;
    let site = unit
      ? sites.find((s) => s.id === unit!.siteId)
      : siteDomainQuery
        ? sites.find((s) => s.domain.toLowerCase() === siteDomainQuery)
        : sites.find((s) => s.status === 'verified');

    if (!site) {
      site = sites.find((s) => s.domain === 'vz.gay') || sites[0];
    }

    if (!site || site.status !== 'verified') {
      return jsonResponse(
        {
          served: false,
          reason: site?.status === 'suspended' ? 'site_suspended' : 'site_pending_verification',
          siteDomain: site?.domain || siteDomainQuery,
          safetyTier: site?.safetyTier || 'general',
          ad: null,
        },
        200,
        PUBLIC_CORS,
      );
    }

    if (!unit) {
      unit = units.find((u) => u.siteId === site!.id && u.status === 'active');
    }

    const requestedFormat = VALID_FORMATS.has(formatQuery)
      ? formatQuery
      : unit?.format || 'display_banner';
    const requestedSize = VALID_SIZES.has(sizeQuery) ? sizeQuery : unit?.size || '728x90';
    const allowHouseBackfill = unit ? unit.allowHouseBackfill : true;

    const winner = selectWinningCampaign(campaigns, {
      site,
      format: requestedFormat,
      size: requestedSize,
      query: searchQuery,
      allowHouseBackfill,
    });

    if (!winner) {
      return jsonResponse(
        {
          served: false,
          reason: 'no_eligible_campaign',
          siteDomain: site.domain,
          safetyTier: site.safetyTier,
          ad: null,
        },
        200,
        PUBLIC_CORS,
      );
    }

    const requestId = `req_${randomHex(8)}`;
    const expiresAtMs = Date.now() + 10 * 60 * 1000;
    const effectiveUnitId = unit?.id || `unit-auto-${site.id}`;
    const trackingToken = await signHmacToken(
      {
        rid: requestId,
        cid: winner.campaign.id,
        sid: site.id,
        uid: effectiveUnitId,
        fmt: requestedFormat,
        exp: expiresAtMs,
      },
      secret,
    );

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

    return jsonResponse(
      {
        served: true,
        safetyCheck: {
          siteTier: site.safetyTier,
          campaignTier: winner.campaign.safetyTier,
          isolatedAdult21: site.safetyTier !== 'adult_21',
        },
        ad: payload,
      },
      200,
      PUBLIC_CORS,
    );
  }

  // POST /api/v1/event
  if (method === 'POST' && routeKey === 'event') {
    const body = await parseJsonBody(request);
    const trackingToken = sanitizeText(body.trackingToken, 1024);
    const eventType = sanitizeText(body.eventType, 24);
    if (eventType !== 'impression' && eventType !== 'click') {
      return jsonResponse({ error: 'Invalid eventType. Expected impression or click.' }, 400, PUBLIC_CORS);
    }

    const claims = await verifyHmacToken<TrackingTokenClaims>(trackingToken, secret);
    if (!claims || !claims.rid || !claims.cid || !claims.sid || !claims.uid) {
      return jsonResponse({ error: 'Invalid or expired signed tracking token.' }, 403, PUBLIC_CORS);
    }

    const [campaign, site] = await Promise.all([
      repo.getCampaignById(claims.cid),
      repo.getSiteById(claims.sid),
    ]);
    if (!campaign || !site) {
      return jsonResponse({ error: 'Referenced campaign or site not found.' }, 404, PUBLIC_CORS);
    }

    const nowIso = new Date().toISOString();
    const clientIp =
      request.headers.get('CF-Connecting-IP') ||
      request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
      'edge';

    const dupReason = await repo.checkAndMarkDuplicateEvent(
      eventType,
      claims.rid,
      campaign.id,
      claims.uid,
      clientIp,
    );

    if (dupReason) {
      const blocked: AdEventRecord = {
        id: `evt-${randomHex(4)}`,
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
        reason: dupReason,
        createdAt: nowIso,
      };
      await repo.recordAdEvent(blocked, false, false);
      return jsonResponse({ accepted: false, blocked: true, reason: dupReason, event: blocked }, 200, PUBLIC_CORS);
    }

    let costIdr = 0;
    if (campaign.pricingModel === 'cpm' && eventType === 'impression') {
      costIdr = Number((campaign.bidIdr / 1000).toFixed(2));
    } else if (campaign.pricingModel === 'cpc' && eventType === 'click') {
      costIdr = campaign.bidIdr;
    }

    const publisherRevenueIdr = Number((costIdr * PUBLISHER_SHARE_RATIO).toFixed(2));
    const platformFeeIdr = Number((costIdr * PLATFORM_FEE_RATIO).toFixed(2));
    const exhaustedBudget =
      campaign.pricingModel !== 'house_sponsor' &&
      campaign.totalBudgetIdr > 0 &&
      campaign.spentIdr + costIdr >= campaign.totalBudgetIdr;

    const record: AdEventRecord = {
      id: `evt-${randomHex(4)}`,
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

    await repo.recordAdEvent(record, true, exhaustedBudget);
    return jsonResponse({ accepted: true, blocked: false, event: record }, 201, PUBLIC_CORS);
  }

  // GET /api/v1/campaigns
  if (method === 'GET' && routeKey === 'campaigns') {
    const scope = new URL(request.url).searchParams.get('scope');
    if (scope === 'mine') {
      const vzUser = await resolveVzUserFromRequest(request, env);
      if (!vzUser) return jsonResponse({ error: 'Sign in with Akun VZ required.' }, 401);
      const campaigns = await repo.listCampaignsForIdentity(buildUserIdentityCandidates(vzUser));
      return jsonResponse({ campaigns });
    }
    const campaigns = await repo.listCampaigns();
    return jsonResponse({ campaigns });
  }

  // POST /api/v1/campaigns
  if (method === 'POST' && routeKey === 'campaigns') {
    const vzUser = await resolveVzUserFromRequest(request, env);
    const body = await parseJsonBody(request);
    const creativeBody = (body.creative && typeof body.creative === 'object'
      ? body.creative
      : {}) as Record<string, unknown>;

    const name = sanitizeText(body.name, 90);
    const advertiserName = sanitizeText(body.advertiserName || 'VZ Advertiser', 60);
    const pricingModel = sanitizeText(body.pricingModel, 24) as PricingModel;
    const format = sanitizeText(body.format, 24) as AdFormat;
    const size = sanitizeText(body.size || 'fluid', 16) as AdSize;
    const safetyTier = sanitizeText(body.safetyTier, 24) as SafetyTier;
    const bidIdr = Number(body.bidIdr ?? 0);
    const dailyBudgetIdr = Number(body.dailyBudgetIdr ?? 0);
    const totalBudgetIdr = Number(body.totalBudgetIdr ?? 0);

    const headline = sanitizeText(creativeBody.headline, 100);
    const description = sanitizeText(creativeBody.description, 220);
    const ctaLabel = sanitizeText(creativeBody.ctaLabel || 'Kunjungi', 28);
    const sponsorName = sanitizeText(creativeBody.sponsorName || advertiserName, 40);
    const destinationUrl = sanitizeText(creativeBody.destinationUrl, 300);
    const accentRaw = sanitizeText(creativeBody.accentHex || '#2563EB', 10);
    const accentHex = /^#[0-9a-fA-F]{6}$/.test(accentRaw) ? accentRaw : '#2563EB';
    const rawKeywords = Array.isArray(creativeBody.keywords)
      ? creativeBody.keywords
      : String(creativeBody.keywords || '')
          .split(',')
          .map((k) => k.trim());
    const keywords = rawKeywords
      .map((k) => sanitizeText(k, 32).toLowerCase())
      .filter(Boolean)
      .slice(0, 12);

    const targetRaw = Array.isArray(body.targetProperties)
      ? body.targetProperties.map((d) => sanitizeText(d, 100).toLowerCase()).filter(Boolean)
      : ['all'];
    const targetProperties = targetRaw.length > 0 ? targetRaw : ['all'];

    if (!name || name.length < 3) return jsonResponse({ error: 'Campaign name must be at least 3 characters.' }, 400);
    if (!VALID_PRICING.has(pricingModel)) return jsonResponse({ error: 'Invalid pricing model.' }, 400);
    if (!VALID_FORMATS.has(format)) return jsonResponse({ error: 'Invalid ad format.' }, 400);
    if (!VALID_SIZES.has(size)) return jsonResponse({ error: 'Invalid ad size.' }, 400);
    if (!VALID_SAFETY_TIERS.has(safetyTier)) return jsonResponse({ error: 'Invalid safety tier.' }, 400);
    if (!headline || !description) return jsonResponse({ error: 'Creative headline and description are required.' }, 400);
    if (!isValidHttpUrl(destinationUrl)) {
      return jsonResponse({ error: 'Destination URL must be a valid https:// or http:// URL.' }, 400);
    }
    if (pricingModel !== 'house_sponsor') {
      if (!Number.isFinite(bidIdr) || bidIdr < 250 || bidIdr > 5000000) {
        return jsonResponse({ error: 'Bid must be between Rp 250 and Rp 5.000.000.' }, 400);
      }
      if (!Number.isFinite(totalBudgetIdr) || totalBudgetIdr < 50000 || totalBudgetIdr > 5000000000) {
        return jsonResponse({ error: 'Total budget must be at least Rp 50.000.' }, 400);
      }
      if (!Number.isFinite(dailyBudgetIdr) || dailyBudgetIdr < 10000 || dailyBudgetIdr > totalBudgetIdr) {
        return jsonResponse({ error: 'Daily budget must be at least Rp 10.000 and not exceed total budget.' }, 400);
      }
    }

    const parsedUrl = new URL(destinationUrl);
    const nowIso = new Date().toISOString();
    const campaign: Campaign = {
      id: `cmp-${randomHex(4)}`,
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
        displayUrl: parsedUrl.hostname + (parsedUrl.pathname !== '/' ? parsedUrl.pathname.slice(0, 24) : ''),
        accentHex,
        keywords,
      },
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await repo.insertCampaign(campaign);
    return jsonResponse({ campaign }, 201);
  }

  // PATCH /api/v1/campaigns/:id
  if (method === 'PATCH' && segments.length === 2 && segments[0] === 'campaigns') {
    const campaign = await repo.getCampaignById(segments[1]);
    if (!campaign) return jsonResponse({ error: 'Campaign not found.' }, 404);
    const body = await parseJsonBody(request);
    let nextStatus = campaign.status;
    let nextDaily = campaign.dailyBudgetIdr;

    if (body.status !== undefined) {
      const requested = sanitizeText(body.status, 24) as CampaignStatus;
      if (
        (campaign.status === 'active' && requested === 'paused') ||
        (campaign.status === 'paused' && requested === 'active')
      ) {
        nextStatus = requested;
      } else {
        return jsonResponse({ error: 'Only active/paused campaigns can be toggled by advertisers.' }, 400);
      }
    }

    if (body.dailyBudgetIdr !== undefined && campaign.pricingModel !== 'house_sponsor') {
      const parsedDaily = Number(body.dailyBudgetIdr);
      if (!Number.isFinite(parsedDaily) || parsedDaily < 10000 || parsedDaily > campaign.totalBudgetIdr) {
        return jsonResponse({ error: 'Invalid daily budget update.' }, 400);
      }
      nextDaily = Math.round(parsedDaily);
    }

    const updated = await repo.updateCampaign(campaign.id, {
      status: nextStatus,
      dailyBudgetIdr: nextDaily,
      updatedAt: new Date().toISOString(),
    });
    return jsonResponse({ campaign: updated });
  }

  // GET /api/v1/sites
  if (method === 'GET' && routeKey === 'sites') {
    const scope = new URL(request.url).searchParams.get('scope');
    if (scope === 'mine') {
      const vzUser = await resolveVzUserFromRequest(request, env);
      if (!vzUser) return jsonResponse({ error: 'Sign in with Akun VZ required.' }, 401);
      const sites = await repo.listSitesForIdentity(buildUserIdentityCandidates(vzUser));
      return jsonResponse({ sites });
    }
    const sites = await repo.listSites();
    return jsonResponse({ sites });
  }

  // POST /api/v1/sites
  if (method === 'POST' && routeKey === 'sites') {
    const vzUser = await resolveVzUserFromRequest(request, env);
    const body = await parseJsonBody(request);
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
      return jsonResponse({ error: 'Enter a valid public domain name (e.g., blog.example.com).' }, 400);
    }
    if (!VALID_SAFETY_TIERS.has(safetyTier)) return jsonResponse({ error: 'Invalid safety tier.' }, 400);

    const existing = await repo.getSiteByDomain(rawDomain);
    if (existing) return jsonResponse({ error: 'This domain is already registered in VZ Ads.' }, 409);

    const suffix = randomHex(3);
    const publisherId = `pub-vz-${suffix}`;
    const token = `vz-ads-verify-${suffix}-${randomHex(3)}`;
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

    await repo.insertSite(site);
    return jsonResponse({ site }, 201);
  }

  // POST /api/v1/sites/:id/verify
  if (method === 'POST' && segments.length === 3 && segments[0] === 'sites' && segments[2] === 'verify') {
    const site = await repo.getSiteById(segments[1]);
    if (!site) return jsonResponse({ error: 'Site not found.' }, 404);
    if (site.status === 'suspended') {
      return jsonResponse({ error: 'Suspended sites require moderator reinstatement.' }, 403);
    }

    const body = await parseJsonBody(request);
    const proofText = sanitizeText(body.proofText || '', 1000);
    if (proofText) {
      const hasValidAdsTxt = proofText.includes('ads.vz.gay') && proofText.includes(site.publisherId);
      const hasValidMeta = proofText.includes(site.verificationToken);
      if (!hasValidAdsTxt && !hasValidMeta) {
        return jsonResponse(
          {
            verified: false,
            error: 'Submitted ads.txt or meta tag does not match your publisher ID or verification token.',
          },
          400,
        );
      }
    }

    const nowIso = new Date().toISOString();
    const updated = await repo.updateSiteStatus(site.id, 'verified', undefined, nowIso);
    await repo.insertModerationLog({
      id: `mod-${randomHex(3)}`,
      targetType: 'site',
      targetId: site.id,
      targetLabel: site.domain,
      action: 'verified',
      reason: `Automated ${site.verificationMethod === 'ads_txt' ? 'ads.txt' : 'meta tag'} ownership check passed.`,
      moderatorLabel: 'VZ Verification Bot',
      createdAt: nowIso,
    });
    return jsonResponse({ verified: true, site: updated });
  }

  // GET /api/v1/units
  if (method === 'GET' && routeKey === 'units') {
    const scope = new URL(request.url).searchParams.get('scope');
    if (scope === 'mine') {
      const vzUser = await resolveVzUserFromRequest(request, env);
      if (!vzUser) return jsonResponse({ error: 'Sign in with Akun VZ required.' }, 401);
      const units = await repo.listUnitsForIdentity(buildUserIdentityCandidates(vzUser));
      return jsonResponse({ units });
    }
    const units = await repo.listUnits();
    return jsonResponse({ units });
  }

  // POST /api/v1/units
  if (method === 'POST' && routeKey === 'units') {
    const vzUser = await resolveVzUserFromRequest(request, env);
    const body = await parseJsonBody(request);
    const siteId = sanitizeText(body.siteId, 64);
    const name = sanitizeText(body.name, 80);
    const format = sanitizeText(body.format, 24) as AdFormat;
    const size = sanitizeText(body.size || 'fluid', 16) as AdSize;
    const allowHouseBackfill = Boolean(body.allowHouseBackfill ?? true);

    const site = await repo.getSiteById(siteId);
    if (!site) return jsonResponse({ error: 'Selected publisher site not found.' }, 404);
    if (!name || name.length < 3) return jsonResponse({ error: 'Ad unit name must be at least 3 characters.' }, 400);
    if (!VALID_FORMATS.has(format) || !VALID_SIZES.has(size)) {
      return jsonResponse({ error: 'Invalid ad unit format or size.' }, 400);
    }

    const unit: AdUnit = {
      id: `unit-vz-${randomHex(4)}`,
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
    await repo.insertUnit(unit);
    return jsonResponse({ unit }, 201);
  }

  // GET /api/v1/payouts
  if (method === 'GET' && routeKey === 'payouts') {
    const scope = new URL(request.url).searchParams.get('scope');
    if (scope === 'mine') {
      const vzUser = await resolveVzUserFromRequest(request, env);
      if (!vzUser) return jsonResponse({ error: 'Sign in with Akun VZ required.' }, 401);
      const payouts = await repo.listPayoutsForIdentity(buildUserIdentityCandidates(vzUser));
      return jsonResponse({ payouts, minPayoutIdr: MIN_PAYOUT_IDR });
    }
    const payouts = await repo.listPayouts();
    return jsonResponse({ payouts, minPayoutIdr: MIN_PAYOUT_IDR });
  }

  // POST /api/v1/payouts
  if (method === 'POST' && routeKey === 'payouts') {
    const vzUser = await resolveVzUserFromRequest(request, env);
    const body = await parseJsonBody(request);
    const publisherId = sanitizeText(body.publisherId, 64);
    const amountIdr = Number(body.amountIdr ?? 0);
    const destinationChannel = sanitizeText(body.destinationChannel, 32) as PayoutRequest['destinationChannel'];
    const destinationAccount = sanitizeText(body.destinationAccount, 100);

    const [sites, payouts] = await Promise.all([repo.listSites(), repo.listPayouts()]);
    const matchingSites = sites.filter((s) => s.publisherId === publisherId);
    if (matchingSites.length === 0) return jsonResponse({ error: 'Publisher ID not found.' }, 404);
    if (
      destinationChannel !== 'vz_pay' &&
      destinationChannel !== 'bank_transfer_idr' &&
      destinationChannel !== 'wise_usd'
    ) {
      return jsonResponse({ error: 'Invalid payout channel.' }, 400);
    }
    if (!destinationAccount || destinationAccount.length < 4) {
      return jsonResponse({ error: 'Destination account details are required.' }, 400);
    }

    const totalEarned = matchingSites.reduce((sum, s) => sum + s.earningsIdr, 0);
    const alreadyRequested = payouts
      .filter((p) => p.publisherId === publisherId)
      .reduce((sum, p) => sum + p.amountIdr, 0);
    const available = Math.max(0, Math.round(totalEarned - alreadyRequested));

    if (!Number.isFinite(amountIdr) || amountIdr < MIN_PAYOUT_IDR) {
      return jsonResponse({ error: `Minimum payout amount is Rp ${MIN_PAYOUT_IDR.toLocaleString('id-ID')}.` }, 400);
    }
    if (amountIdr > available) {
      return jsonResponse({ error: 'Requested amount exceeds available publisher balance.' }, 400);
    }

    const payout: PayoutRequest = {
      id: `pay-${randomHex(4)}`,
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
    await repo.insertPayout(payout);
    return jsonResponse({ payout }, 201);
  }

  // Moderator Authentication Routes (Stateless Signed HMAC Bearer Tokens)
  const envPasscode = (env.VZ_ADS_MODERATOR_PASSCODE || '').trim();

  // GET /api/v1/moderator/auth-status
  if (method === 'GET' && routeKey === 'moderator/auth-status') {
    const claimed = await repo.getClaimedModeratorHash();
    const session = await verifyModeratorRequest(request, env);
    return jsonResponse({
      authenticated: Boolean(session),
      needsFirstRunSetup: !envPasscode && !claimed,
      envConfigured: envPasscode.length > 0,
      moderatorLabel: session ? session.label : null,
    });
  }

  // POST /api/v1/moderator/claim
  if (method === 'POST' && routeKey === 'moderator/claim') {
    const claimed = await repo.getClaimedModeratorHash();
    if (envPasscode.length > 0 || claimed !== null) {
      return jsonResponse({ error: 'Moderator passcode is already configured.' }, 409);
    }
    const body = await parseJsonBody(request);
    const passcode = sanitizeText(body.passcode, 128);
    if (passcode.length < 8) {
      return jsonResponse({ error: 'Moderator passcode must be at least 8 characters.' }, 400);
    }
    const hashed = await hashPasscodePbkdf2(passcode);
    await repo.saveClaimedModeratorHash(hashed);

    const expiresAtMs = Date.now() + 4 * 60 * 60 * 1000;
    const token = await signHmacToken(
      { role: 'moderator', label: 'VZ Network Moderator', exp: expiresAtMs },
      secret,
    );
    return jsonResponse(
      {
        authenticated: true,
        token,
        expiresAt: new Date(expiresAtMs).toISOString(),
        label: 'VZ Network Moderator',
      },
      201,
    );
  }

  // POST /api/v1/moderator/login
  if (method === 'POST' && routeKey === 'moderator/login') {
    const claimed = await repo.getClaimedModeratorHash();
    if (envPasscode.length === 0 && !claimed) {
      return jsonResponse({ error: 'No moderator passcode configured yet. Complete first-run setup.' }, 409);
    }
    const body = await parseJsonBody(request);
    const passcode = sanitizeText(body.passcode, 128);

    let valid = false;
    if (envPasscode.length > 0) {
      valid = constantTimeEqual(passcode, envPasscode);
    } else if (claimed) {
      valid = await verifyPasscodePbkdf2(passcode, claimed.saltHex, claimed.keyHex);
    }

    if (!valid) return jsonResponse({ error: 'Invalid moderator passcode.' }, 401);

    const expiresAtMs = Date.now() + 4 * 60 * 60 * 1000;
    const token = await signHmacToken(
      { role: 'moderator', label: 'VZ Network Moderator', exp: expiresAtMs },
      secret,
    );
    return jsonResponse({
      authenticated: true,
      token,
      expiresAt: new Date(expiresAtMs).toISOString(),
      label: 'VZ Network Moderator',
    });
  }

  // POST /api/v1/moderator/logout
  if (method === 'POST' && routeKey === 'moderator/logout') {
    return jsonResponse({ authenticated: false });
  }

  // Protected Moderation Endpoints (Require Verified Bearer Token)
  if (segments[0] === 'moderation') {
    const session = await verifyModeratorRequest(request, env);
    if (!session) {
      return jsonResponse({ error: 'Moderator authentication required.' }, 401);
    }

    // GET /api/v1/moderation/queue
    if (method === 'GET' && routeKey === 'moderation/queue') {
      const [allCampaigns, allSites, logs, events] = await Promise.all([
        repo.listCampaigns(),
        repo.listSites(),
        repo.listModerationLogs(50),
        repo.listRecentEvents(50),
      ]);
      return jsonResponse({
        pendingCampaigns: allCampaigns.filter((c) => c.status === 'pending_review'),
        allCampaigns,
        pendingSites: allSites.filter((s) => s.status === 'pending'),
        allSites,
        logs,
        events,
      });
    }

    // POST /api/v1/moderation/campaigns/:id
    if (method === 'POST' && segments.length === 3 && segments[1] === 'campaigns') {
      const campaign = await repo.getCampaignById(segments[2]);
      if (!campaign) return jsonResponse({ error: 'Campaign not found.' }, 404);

      const body = await parseJsonBody(request);
      const action = sanitizeText(body.action, 20);
      const reason = sanitizeText(body.reason, 200);
      const nextTier = sanitizeText(body.safetyTier, 24) as SafetyTier;

      if (action !== 'approve' && action !== 'reject' && action !== 'pause') {
        return jsonResponse({ error: 'Action must be approve, reject, or pause.' }, 400);
      }
      if (action === 'reject' && reason.length < 4) {
        return jsonResponse({ error: 'Please provide a rejection reason (min 4 characters).' }, 400);
      }

      const nowIso = new Date().toISOString();
      const updated = await repo.updateCampaign(campaign.id, {
        status: action === 'approve' ? 'active' : action === 'reject' ? 'rejected' : 'paused',
        safetyTier: nextTier && VALID_SAFETY_TIERS.has(nextTier) ? nextTier : campaign.safetyTier,
        rejectionReason: action === 'reject' ? reason : null,
        updatedAt: nowIso,
      });

      const log: ModerationLog = {
        id: `mod-${randomHex(4)}`,
        targetType: 'campaign',
        targetId: campaign.id,
        targetLabel: campaign.name,
        action: action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'suspended',
        reason: reason || (action === 'approve' ? 'Compliant with VZ Ads creative & safety policy.' : 'Paused by moderator.'),
        moderatorLabel: session.label,
        createdAt: nowIso,
      };
      await repo.insertModerationLog(log);
      return jsonResponse({ campaign: updated, log });
    }

    // POST /api/v1/moderation/sites/:id
    if (method === 'POST' && segments.length === 3 && segments[1] === 'sites') {
      const site = await repo.getSiteById(segments[2]);
      if (!site) return jsonResponse({ error: 'Site not found.' }, 404);

      const body = await parseJsonBody(request);
      const action = sanitizeText(body.action, 20);
      const reason = sanitizeText(body.reason, 200);
      const nextTier = sanitizeText(body.safetyTier, 24) as SafetyTier;

      if (action !== 'verify' && action !== 'suspend') {
        return jsonResponse({ error: 'Action must be verify or suspend.' }, 400);
      }

      const nowIso = new Date().toISOString();
      const updated = await repo.updateSiteStatus(
        site.id,
        action === 'verify' ? 'verified' : 'suspended',
        nextTier && VALID_SAFETY_TIERS.has(nextTier) ? nextTier : site.safetyTier,
        action === 'verify' ? nowIso : undefined,
      );

      const log: ModerationLog = {
        id: `mod-${randomHex(4)}`,
        targetType: 'site',
        targetId: site.id,
        targetLabel: site.domain,
        action: action === 'verify' ? 'verified' : 'suspended',
        reason: reason || (action === 'verify' ? 'Verified manually by VZ Network Moderator.' : 'Suspended for policy violation.'),
        moderatorLabel: session.label,
        createdAt: nowIso,
      };
      await repo.insertModerationLog(log);
      return jsonResponse({ site: updated, log });
    }
  }

  return jsonResponse({ error: 'Endpoint not found.' }, 404);
};
