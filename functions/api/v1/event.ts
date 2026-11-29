import { PLATFORM_FEE_RATIO, PUBLISHER_SHARE_RATIO } from '../../../src/shared/adsTypes';
import type { PagesFunction } from '../../types';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8',
};

async function verifyEdgeToken(token: string, secret: string): Promise<Record<string, unknown> | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const expectedBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded));
  const expected = btoa(String.fromCharCode(...new Uint8Array(expectedBuf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  if (sig !== expected) return null;
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const parsed = JSON.parse(atob(normalized)) as Record<string, unknown>;
  if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
  return parsed;
}

export const onRequestOptions: PagesFunction = async () => {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
};

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), { status: 400, headers: CORS_HEADERS });
  }

  const eventType = String(body.eventType || '');
  const trackingToken = String(body.trackingToken || '');
  if (eventType !== 'impression' && eventType !== 'click') {
    return new Response(JSON.stringify({ error: 'Invalid eventType' }), { status: 400, headers: CORS_HEADERS });
  }

  const secret = env.VZ_ADS_SIGNING_SECRET?.trim();
  if (!secret) {
    return new Response(JSON.stringify({ error: 'Ad signing secret not configured on edge environment' }), {
      status: 503,
      headers: CORS_HEADERS,
    });
  }
  const claims = await verifyEdgeToken(trackingToken, secret);
  if (!claims) {
    return new Response(JSON.stringify({ error: 'Invalid or expired trackingToken' }), {
      status: 403,
      headers: CORS_HEADERS,
    });
  }

  const dedupKey = `dedup:${String(claims.rid)}:${eventType}`;
  if (env.ADS_KV) {
    const seen = await env.ADS_KV.get(dedupKey, 'text');
    if (seen) {
      return new Response(JSON.stringify({ accepted: false, blocked: true, reason: 'duplicate_token' }), {
        status: 200,
        headers: CORS_HEADERS,
      });
    }
    await env.ADS_KV.put(dedupKey, '1', { expirationTtl: 600 });
  }

  if (env.ADS_DB) {
    const campaign = await env.ADS_DB.prepare(
      `SELECT id, pricing_model, bid_idr FROM campaigns WHERE id = ? LIMIT 1`,
    )
      .bind(String(claims.cid))
      .first<{ id: string; pricing_model: string; bid_idr: number }>();

    if (campaign) {
      let costIdr = 0;
      if (campaign.pricing_model === 'cpm' && eventType === 'impression') {
        costIdr = Number((campaign.bid_idr / 1000).toFixed(2));
      } else if (campaign.pricing_model === 'cpc' && eventType === 'click') {
        costIdr = campaign.bid_idr;
      }
      const pubRev = Number((costIdr * PUBLISHER_SHARE_RATIO).toFixed(2));
      const fee = Number((costIdr * PLATFORM_FEE_RATIO).toFixed(2));

      await env.ADS_DB.prepare(
        `INSERT INTO ad_events (id, event_type, campaign_id, site_id, unit_id, format, cost_idr, publisher_revenue_idr, platform_fee_idr)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          `evt-${crypto.randomUUID().slice(0, 8)}`,
          eventType,
          String(claims.cid),
          String(claims.sid),
          String(claims.uid),
          String(claims.fmt || 'display_banner'),
          costIdr,
          pubRev,
          fee,
        )
        .run();
    }
  }

  return new Response(JSON.stringify({ accepted: true, blocked: false }), {
    status: 201,
    headers: CORS_HEADERS,
  });
};
