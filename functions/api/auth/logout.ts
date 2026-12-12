import { resolveSessionSecret } from '../../lib/edgeCrypto';
import {
  VZ_SESSION_COOKIE,
  isAllowedOriginHeader,
  normalizeIssuer,
  openVzUserSessionCookieValue,
  parseCookies,
  revokeVzAccessToken,
  serializeCookie,
} from '../../lib/vzOidc';
import type { PagesFunction } from '../../types';

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  const reqUrl = new URL(request.url);
  const allowedOrigins = [reqUrl.origin];
  if (env.APP_DOMAIN) {
    allowedOrigins.push(`https://${env.APP_DOMAIN}`);
  }

  if (!isAllowedOriginHeader(request.headers.get('Origin'), allowedOrigins)) {
    return new Response(JSON.stringify({ error: 'Forbidden origin' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  // Best-effort upstream revocation at accounts.vz.gay/oauth/revoke
  const cookies = parseCookies(request.headers.get('Cookie'));
  const rawSession = cookies[VZ_SESSION_COOKIE];
  if (rawSession) {
    const resolvedSecret = resolveSessionSecret(env, { hostname: reqUrl.hostname });
    if (resolvedSecret) {
      const opened = await openVzUserSessionCookieValue(rawSession, resolvedSecret.secret);
      if (opened?.accessToken) {
        await revokeVzAccessToken({
          issuer: normalizeIssuer(env.VZ_ACCOUNTS_ISSUER),
          accessToken: opened.accessToken,
          vzAccountsBinding: env.VZACCOUNTS,
        });
      }
    }
  }

  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  headers.append(
    'Set-Cookie',
    serializeCookie(VZ_SESSION_COOKIE, '', {
      path: '/',
      maxAge: 0,
      httpOnly: true,
      secure: true,
      sameSite: 'None',
    }),
  );

  return new Response(JSON.stringify({ ok: true, authenticated: false }), {
    status: 200,
    headers,
  });
};
