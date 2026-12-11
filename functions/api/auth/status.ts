import { VZ_DEFAULT_CLIENT_ID, normalizeIssuer, resolveVzUserFromRequest } from '../../lib/vzOidc';
import type { PagesFunction } from '../../types';

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  const user = await resolveVzUserFromRequest(request, env);
  const issuer = normalizeIssuer(env.VZ_ACCOUNTS_ISSUER);
  const clientId = (env.VZ_OIDC_CLIENT_ID || VZ_DEFAULT_CLIENT_ID).trim();

  return new Response(
    JSON.stringify({
      authenticated: Boolean(user),
      user,
      issuer,
      clientId,
      accountPortalUrl: env.ACCOUNT_DASHBOARD_URL || 'https://myaccount.vz.gay',
      payPortalUrl: env.PAY_PORTAL_URL || 'https://pay.vz.gay',
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  );
};
