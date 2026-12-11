import type { VzAccountUser } from '../../src/shared/vzIdentity';
import { resolveSigningSecret } from '../lib/edgeCrypto';
import {
  OIDC_STATE_COOKIE,
  OIDC_TX_COOKIE,
  VZ_DEFAULT_CLIENT_ID,
  VZ_SESSION_COOKIE,
  exchangeOidcAuthorizationCode,
  fetchVzUserinfo,
  normalizeIssuer,
  parseCookies,
  renderOAuthCallbackHtml,
  serializeCookie,
  signVzUserSessionCookieValue,
  verifyOidcCallbackTransaction,
  verifyVzAccountJwt,
} from '../lib/vzOidc';
import type { PagesFunction } from '../types';

function clearOidcCookies(headers: Headers): void {
  headers.append(
    'Set-Cookie',
    serializeCookie(OIDC_STATE_COOKIE, '', {
      path: '/auth/callback',
      maxAge: 0,
      httpOnly: true,
      secure: true,
      sameSite: 'None',
    }),
  );
  headers.append(
    'Set-Cookie',
    serializeCookie(OIDC_TX_COOKIE, '', {
      path: '/auth/callback',
      maxAge: 0,
      httpOnly: true,
      secure: true,
      sameSite: 'None',
    }),
  );
}

export const onRequestGet: PagesFunction = async ({ request, env, params }) => {
  const rawSegments = params.path;
  const segments = Array.isArray(rawSegments)
    ? rawSegments.filter(Boolean)
    : typeof rawSegments === 'string'
      ? rawSegments.split('/').filter(Boolean)
      : [];

  // Handle both /auth/callback and /auth/callback/
  if (segments.length !== 1 || segments[0] !== 'callback') {
    return new Response('Not Found', { status: 404 });
  }

  const reqUrl = new URL(request.url);
  const error = reqUrl.searchParams.get('error') || undefined;
  const code = reqUrl.searchParams.get('code') || undefined;
  const state = reqUrl.searchParams.get('state') || undefined;

  const cookies = parseCookies(request.headers.get('Cookie'));
  const signingSecret = resolveSigningSecret(env.VZ_ADS_SIGNING_SECRET);

  const htmlHeaders = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  clearOidcCookies(htmlHeaders);

  if (error || !code || !state) {
    return new Response(renderOAuthCallbackHtml(false, error || 'Parameter OIDC tidak lengkap.'), {
      status: 400,
      headers: htmlHeaders,
    });
  }

  const tx = await verifyOidcCallbackTransaction({
    incomingState: state,
    browserNonceCookie: cookies[OIDC_STATE_COOKIE],
    signedTxCookie: cookies[OIDC_TX_COOKIE],
    signingSecret,
  });

  if (!tx) {
    return new Response(renderOAuthCallbackHtml(false, 'State OIDC tidak valid atau kedaluwarsa.'), {
      status: 400,
      headers: htmlHeaders,
    });
  }

  // Enforce single-use replay protection in KV when available
  if (env.ADS_KV) {
    const kvKey = `oidc_pkce:${state}`;
    const kvRaw = await env.ADS_KV.get(kvKey, 'text');
    if (!kvRaw) {
      return new Response(renderOAuthCallbackHtml(false, 'Sesi otorisasi sudah digunakan atau kedaluwarsa.'), {
        status: 400,
        headers: htmlHeaders,
      });
    }
    await env.ADS_KV.put(kvKey, '', { expirationTtl: 60 });
  }

  const issuer = normalizeIssuer(env.VZ_ACCOUNTS_ISSUER);
  const clientId = (env.VZ_OIDC_CLIENT_ID || VZ_DEFAULT_CLIENT_ID).trim();

  try {
    const tokenData = await exchangeOidcAuthorizationCode({
      issuer,
      clientId,
      clientSecret: env.VZ_OIDC_CLIENT_SECRET,
      code,
      codeVerifier: tx.codeVerifier,
      redirectUri: tx.redirectUri,
      vzAccountsBinding: env.VZACCOUNTS,
    });

    // Verify JWT cryptographically via JWKS / VZACCOUNTS Service Binding
    const verifiedIdToken = tokenData.id_token
      ? await verifyVzAccountJwt(tokenData.id_token, {
          issuer,
          expectedAud: clientId,
          expectedNonce: tx.oidcNonce,
          vzAccountsBinding: env.VZACCOUNTS,
        })
      : null;

    const verifiedAccessToken = await verifyVzAccountJwt(tokenData.access_token, {
      issuer,
      expectedAud: clientId,
      vzAccountsBinding: env.VZACCOUNTS,
    });

    const primaryClaims = verifiedIdToken || verifiedAccessToken;
    if (!primaryClaims) {
      return new Response(renderOAuthCallbackHtml(false, 'Verifikasi tanda tangan token Akun VZ gagal.'), {
        status: 401,
        headers: htmlHeaders,
      });
    }

    const userinfo = await fetchVzUserinfo({
      issuer,
      accessToken: tokenData.access_token,
      vzAccountsBinding: env.VZACCOUNTS,
    });

    const user: VzAccountUser = {
      vzSub: primaryClaims.sub,
      legacyAuth0Sub: primaryClaims.legacy_auth0_sub || userinfo?.legacy_auth0_sub || null,
      primaryEmail: primaryClaims.email || userinfo?.email || null,
      vzMail: primaryClaims.vz_mail || userinfo?.vz_mail || null,
      preferredUsername: primaryClaims.preferred_username || userinfo?.preferred_username || null,
      name: primaryClaims.name || userinfo?.name || null,
      vzMailActivated: Boolean(primaryClaims.vz_mail_activated ?? userinfo?.vz_mail_activated),
    };

    const sessionToken = await signVzUserSessionCookieValue(user, signingSecret);
    htmlHeaders.append(
      'Set-Cookie',
      serializeCookie(VZ_SESSION_COOKIE, sessionToken, {
        path: '/',
        maxAge: 7 * 24 * 60 * 60,
        httpOnly: true,
        secure: true,
        sameSite: 'None',
      }),
    );

    return new Response(renderOAuthCallbackHtml(true), {
      status: 200,
      headers: htmlHeaders,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Pertukaran token Akun VZ gagal.';
    return new Response(renderOAuthCallbackHtml(false, msg), {
      status: 500,
      headers: htmlHeaders,
    });
  }
};
