import { useCallback, useEffect, useState } from 'react';

export type AdsView = 'overview' | 'advertiser' | 'publisher' | 'moderator' | 'sdk';

export interface AdsRoute {
  pathname: string;
  view: AdsView;
}

export function parseAdsPath(pathname: string): AdsRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/advertiser' || normalized.startsWith('/advertiser/')) {
    return { pathname: '/advertiser', view: 'advertiser' };
  }
  if (normalized === '/publisher' || normalized.startsWith('/publisher/')) {
    return { pathname: '/publisher', view: 'publisher' };
  }
  if (normalized === '/moderator' || normalized.startsWith('/moderator/')) {
    return { pathname: '/moderator', view: 'moderator' };
  }
  if (normalized === '/sdk' || normalized.startsWith('/sdk/')) {
    return { pathname: '/sdk', view: 'sdk' };
  }
  return { pathname: '/', view: 'overview' };
}

export function useAdsRouter() {
  const [route, setRoute] = useState<AdsRoute>(() => parseAdsPath(window.location.pathname));

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseAdsPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: string) => {
    const parsed = parseAdsPath(to);
    if (parsed.pathname !== window.location.pathname) {
      window.history.pushState(null, '', parsed.pathname);
    }
    setRoute(parsed);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  return { route, navigate };
}
