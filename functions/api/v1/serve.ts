import { isSafetyTierAllowed, type AdFormat, type AdSize, type SafetyTier } from '../../../src/shared/adsTypes';
import { createInitialSeedData } from '../../../src/shared/seedData';
import type { PagesFunction } from '../../types';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8',
};

async function signEdgeToken(payload: Record<string, unknown>, secret: string): Promise<string> {
  const encoded = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded));
  const sigBase64 = btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${encoded}.${sigBase64}`;
}

export const onRequestOptions: PagesFunction = async () => {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
};

const EPHEMERAL_FALLBACK_SECRET = crypto.randomUUID() + crypto.randomUUID();

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  const url = new URL(request.url);
  const unitId = (url.searchParams.get('unitId') || '').trim().slice(0, 64);
  const siteDomain = (url.searchParams.get('siteDomain') || 'vz.gay').trim().toLowerCase().slice(0, 128);
  const format = (url.searchParams.get('format') || 'display_banner') as AdFormat;
  const size = (url.searchParams.get('size') || '728x90') as AdSize;
  const secret = env.VZ_ADS_SIGNING_SECRET?.trim() || EPHEMERAL_FALLBACK_SECRET;

  // Production D1 path (parameterized queries)
  if (env.ADS_DB) {
    const siteRow = await env.ADS_DB.prepare(
      `SELECT id, domain, safety_tier, status FROM publisher_sites WHERE domain = ? LIMIT 1`,
    )
      .bind(siteDomain)
      .first<{ id: string; domain: string; safety_tier: SafetyTier; status: string }>();

    if (!siteRow || siteRow.status !== 'verified') {
      return new Response(
        JSON.stringify({ served: false, reason: 'site_unverified', siteDomain, ad: null }),
        { status: 200, headers: CORS_HEADERS },
      );
    }

    const { results } = await env.ADS_DB.prepare(
      `SELECT id, pricing_model, format, size, safety_tier, bid_idr, total_budget_idr, spent_idr,
              creative_headline, creative_description, creative_cta, creative_sponsor,
              creative_destination_url, creative_display_url, creative_accent_hex, creative_keywords
       FROM campaigns
       WHERE status = 'active'
       ORDER BY bid_idr DESC
       LIMIT 30`,
    ).all<Record<string, unknown>>();

    const eligible = results.filter((row) =>
      isSafetyTierAllowed(siteRow.safety_tier, String(row.safety_tier) as SafetyTier),
    );
    const winner = eligible.find((r) => r.pricing_model !== 'house_sponsor') || eligible[0];
    if (!winner) {
      return new Response(
        JSON.stringify({ served: false, reason: 'no_eligible_campaign', siteDomain, ad: null }),
        { status: 200, headers: CORS_HEADERS },
      );
    }

    const requestId = `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const expiresAtMs = Date.now() + 10 * 60 * 1000;
    const trackingToken = await signEdgeToken(
      { rid: requestId, cid: winner.id, sid: siteRow.id, uid: unitId || 'unit-edge', fmt: format, exp: expiresAtMs },
      secret,
    );

    const isHouse = winner.pricing_model === 'house_sponsor';
    return new Response(
      JSON.stringify({
        served: true,
        ad: {
          requestId,
          trackingToken,
          expiresAt: new Date(expiresAtMs).toISOString(),
          servedAt: new Date().toISOString(),
          isHouseBackfill: isHouse,
          campaignId: winner.id,
          siteId: siteRow.id,
          siteDomain: siteRow.domain,
          unitId: unitId || 'unit-edge',
          format,
          size,
          pricingModel: winner.pricing_model,
          safetyTier: winner.safety_tier,
          creative: {
            headline: winner.creative_headline,
            description: winner.creative_description,
            ctaLabel: winner.creative_cta,
            sponsorName: winner.creative_sponsor,
            destinationUrl: winner.creative_destination_url,
            displayUrl: winner.creative_display_url,
            accentHex: winner.creative_accent_hex,
            keywords: JSON.parse(String(winner.creative_keywords || '[]')),
          },
          disclosure: {
            id: isHouse ? 'Ekosistem VZ · VZ Ads' : 'Iklan · VZ Ads',
            en: isHouse ? 'VZ Ecosystem · VZ Ads' : 'Sponsored · VZ Ads',
          },
          eventEndpoint: '/api/v1/event',
          reportUrl: 'https://vz.gay/legal/abuse',
        },
      }),
      { status: 200, headers: CORS_HEADERS },
    );
  }

  // Fallback static seed auction when D1 binding is not yet attached on Cloudflare Pages preview
  const seed = createInitialSeedData();
  const site = seed.sites.find((s) => s.domain === siteDomain && s.status === 'verified') || seed.sites[0];
  const winner =
    seed.campaigns.find(
      (c) => c.status === 'active' && isSafetyTierAllowed(site.safetyTier, c.safetyTier) && c.format === format,
    ) || seed.campaigns.find((c) => c.status === 'active' && isSafetyTierAllowed(site.safetyTier, c.safetyTier));

  if (!winner) {
    return new Response(JSON.stringify({ served: false, ad: null }), { status: 200, headers: CORS_HEADERS });
  }

  const requestId = `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const expiresAtMs = Date.now() + 10 * 60 * 1000;
  const trackingToken = await signEdgeToken(
    { rid: requestId, cid: winner.id, sid: site.id, uid: unitId || 'unit-edge', fmt: format, exp: expiresAtMs },
    secret,
  );

  return new Response(
    JSON.stringify({
      served: true,
      ad: {
        requestId,
        trackingToken,
        expiresAt: new Date(expiresAtMs).toISOString(),
        servedAt: new Date().toISOString(),
        isHouseBackfill: winner.pricingModel === 'house_sponsor',
        campaignId: winner.id,
        siteId: site.id,
        siteDomain: site.domain,
        unitId: unitId || 'unit-edge',
        format,
        size,
        pricingModel: winner.pricingModel,
        safetyTier: winner.safetyTier,
        creative: winner.creative,
        disclosure: {
          id: winner.pricingModel === 'house_sponsor' ? 'Ekosistem VZ · VZ Ads' : 'Iklan · VZ Ads',
          en: winner.pricingModel === 'house_sponsor' ? 'VZ Ecosystem · VZ Ads' : 'Sponsored · VZ Ads',
        },
        eventEndpoint: '/api/v1/event',
        reportUrl: 'https://vz.gay/legal/abuse',
      },
    }),
    { status: 200, headers: CORS_HEADERS },
  );
};
