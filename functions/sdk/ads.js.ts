import { buildAdsSdkScript } from '../../src/shared/adsSdkScript';
import type { PagesFunction } from '../types';

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  const url = new URL(request.url);
  const origin = env.APP_DOMAIN ? `https://${env.APP_DOMAIN}` : url.origin;
  const script = buildAdsSdkScript(origin);

  return new Response(script, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    },
  });
};
