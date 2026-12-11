import { resolveSigningSecret } from '../../lib/edgeCrypto';
import {
  OIDC_STATE_COOKIE,
  OIDC_TX_COOKIE,
  VZ_DEFAULT_CLIENT_ID,
  VZ_DEFAULT_SCOPE,
  createOidcAuthorizationRequest,
  normalizeIssuer,
  serializeCookie,
} from '../../lib/vzOidc';
import type { PagesFunction } from '../../types';

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  const reqUrl = new URL(request.url);
  const issuer = normalizeIssuer(env.VZ_ACCOUNTS_ISSUER);
  const clientId = (env.VZ_OIDC_CLIENT_ID || VZ_DEFAULT_CLIENT_ID).trim();
  const scope = (env.VZ_OIDC_SCOPE || VZ_DEFAULT_SCOPE).trim();
  const redirectUri = (env.VZ_OIDC_REDIRECT_URI || `${reqUrl.origin}/auth/callback`).trim();
  const signingSecret = resolveSigningSecret(env.VZ_ADS_SIGNING_SECRET);

  const tx = await createOidcAuthorizationRequest({
    issuer,
    clientId,
    redirectUri,
    scope,
    signingSecret,
  });

  // Also store single-use PKCE transaction in KV when available
  if (env.ADS_KV) {
    await env.ADS_KV.put(
      `oidc_pkce:${tx.state}`,
      JSON.stringify({
        nonceHash: tx.nonceHash,
        oidcNonce: tx.oidcNonce,
        codeVerifier: tx.codeVerifier,
        redirectUri,
      }),
      { expirationTtl: 600 },
    );
  }

  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  headers.append(
    'Set-Cookie',
    serializeCookie(OIDC_STATE_COOKIE, tx.browserNonce, {
      path: '/auth/callback',
      maxAge: 600,
      httpOnly: true,
      secure: true,
      sameSite: 'None',
    }),
  );
  headers.append(
    'Set-Cookie',
    serializeCookie(OIDC_TX_COOKIE, tx.signedTxToken, {
      path: '/auth/callback',
      maxAge: 600,
      httpOnly: true,
      secure: true,
      sameSite: 'None',
    }),
  );

  return new Response(
    JSON.stringify({
      url: tx.authorizeUrl,
      issuer,
      clientId,
      redirectUri,
    }),
    { status: 200, headers },
  );
};
