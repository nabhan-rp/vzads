import { buildUserIdentityCandidates, hasIdentityCandidates } from '../../../src/shared/vzIdentity';
import { constantTimeEqual } from '../../lib/edgeCrypto';
import { EdgeAdsRepository } from '../../lib/edgeStore';
import type { PagesFunction } from '../../types';

/**
 * Internal Strictly Read-Only Endpoint for Service Binding from vzdashboard (myaccount.vz.gay).
 * Route: GET /internal/v1/user-summary
 */
export const onRequestGet: PagesFunction = async ({ request, env }) => {
  const expectedSecret = (env.INTERNAL_RPC_SECRET || '').trim();
  const providedSecret = (request.headers.get('X-VZ-Internal-Secret') || '').trim();

  if (!expectedSecret || !providedSecret || !constantTimeEqual(providedSecret, expectedSecret)) {
    return new Response(JSON.stringify({ ok: false, error: 'UNAUTHORIZED' }), {
      status: 401,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const vzSub = (request.headers.get('X-VZ-User-Sub') || '').trim();
  const legacyAuth0Sub = (request.headers.get('X-VZ-Legacy-Sub') || '').trim();
  const primaryEmail = (request.headers.get('X-VZ-User-Email') || '').trim();
  const vzMail = (
    request.headers.get('X-VZ-Mail') ||
    request.headers.get('X-VZ-User-VzMail') ||
    ''
  ).trim();

  const candidates = buildUserIdentityCandidates({
    vzSub,
    legacyAuth0Sub,
    primaryEmail,
    vzMail,
  });

  if (!hasIdentityCandidates(candidates)) {
    return new Response(JSON.stringify({ ok: false, error: 'MISSING_USER_IDENTITY' }), {
      status: 400,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  try {
    const repo = new EdgeAdsRepository(env);
    const summary = await repo.getReadOnlyUserSummary(candidates);
    return new Response(JSON.stringify(summary), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('Internal user-summary read error:', err);
    return new Response(JSON.stringify({ ok: false, error: 'INTERNAL_READ_ERROR' }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
};
