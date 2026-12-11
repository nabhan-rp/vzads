import { useCallback, useEffect, useState } from 'react';
import { adsApi } from './api/adsClient';
import { AdsFooter } from './components/AdsFooter';
import { AdsTopBar } from './components/AdsTopBar';
import { AdvertiserConsole } from './components/AdvertiserConsole';
import { ModeratorConsole } from './components/ModeratorConsole';
import { OverviewView } from './components/OverviewView';
import { PublisherConsole } from './components/PublisherConsole';
import { SdkHubView } from './components/SdkHubView';
import { WorkspaceToolbar } from './components/WorkspaceToolbar';
import { ADS_COPY } from './data/adsI18n';
import { useAdsRouter } from './hooks/useAdsRouter';
import { useCurrency } from './hooks/useCurrency';
import { useLanguage } from './hooks/useLanguage';
import { useTheme } from './hooks/useTheme';
import { useVzAuth } from './hooks/useVzAuth';
import type {
  AdUnit,
  Campaign,
  NetworkOverviewResponse,
  PayoutRequest,
  PublisherSite,
} from './shared/adsTypes';

export default function App() {
  const { theme, setTheme } = useTheme();
  const { lang, setLang } = useLanguage();
  const { currency, setCurrency } = useCurrency();
  const { route, navigate } = useAdsRouter();

  const [overview, setOverview] = useState<NetworkOverviewResponse | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [sites, setSites] = useState<PublisherSite[]>([]);
  const [units, setUnits] = useState<AdUnit[]>([]);
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [dataScope, setDataScope] = useState<'all' | 'mine'>('all');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Moderator Bearer token strictly kept in React memory (never persisted to localStorage)
  const [moderatorToken, setModeratorToken] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  const auth = useVzAuth({
    popupBlockedMessage: ADS_COPY[lang].auth.popupBlocked,
    onAuthChange: (isAuthed) => {
      if (!isAuthed) {
        setDataScope('all');
        showToast(lang === 'id' ? 'Anda telah keluar dari Akun VZ.' : 'Signed out of your VZ Account.');
      } else {
        showToast(lang === 'id' ? 'Berhasil masuk dengan Akun VZ.' : 'Signed in with your VZ Account.');
      }
    },
  });

  useEffect(() => {
    if (!auth.error) return;
    showToast(auth.error);
    auth.clearError();
  }, [auth, showToast]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const effectiveScope = auth.authenticated ? dataScope : 'all';

  const refreshAllData = useCallback(async () => {
    try {
      const [ov, cmp, st, un, pay] = await Promise.all([
        adsApi.getOverview(),
        adsApi.getCampaigns(effectiveScope),
        adsApi.getSites(effectiveScope),
        adsApi.getUnits(effectiveScope),
        adsApi.getPayouts(effectiveScope),
      ]);
      setOverview(ov);
      setCampaigns(cmp.campaigns);
      setSites(st.sites);
      setUnits(un.units);
      setPayouts(pay.payouts);
    } catch {
      // Keep previous state on transient failure
    } finally {
      setLoading(false);
    }
  }, [effectiveScope]);

  useEffect(() => {
    refreshAllData();
  }, [refreshAllData, auth.authenticated]);

  useEffect(() => {
    const t = ADS_COPY[lang];
    const titles: Record<typeof route.view, string> = {
      overview: 'VZ Ads (ads.vz.gay) — Jaringan Periklanan & Monetisasi Ekosistem VZ',
      advertiser: `${t.advertiser.title} — ads.vz.gay`,
      publisher: `${t.publisher.title} — ads.vz.gay`,
      moderator: `${t.moderator.title} — ads.vz.gay`,
      sdk: `${t.sdk.title} — ads.vz.gay`,
    };
    document.title = titles[route.view];
  }, [route.view, lang]);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-slate-900 dark:bg-[#0B0D11] dark:text-slate-100">
      <AdsTopBar
        lang={lang}
        onChangeLang={setLang}
        theme={theme}
        onChangeTheme={setTheme}
        currency={currency}
        onChangeCurrency={setCurrency}
        route={route}
        onNavigate={navigate}
        authUser={auth.user}
        authLoading={auth.loading}
        authBusy={auth.busy}
        onSignIn={auth.signIn}
        onSignOut={auth.signOut}
      />

      <WorkspaceToolbar
        view={route.view}
        lang={lang}
        onChangeLang={setLang}
        currency={currency}
        onChangeCurrency={setCurrency}
        theme={theme}
        onChangeTheme={setTheme}
        authenticated={auth.authenticated}
        dataScope={effectiveScope}
        onChangeDataScope={setDataScope}
      />

      <main className="flex-1">
        {route.view === 'overview' && (
          <OverviewView
            lang={lang}
            currency={currency}
            overview={overview}
            sites={sites}
            loading={loading}
            onNavigate={navigate}
            onRefreshData={refreshAllData}
          />
        )}

        {route.view === 'advertiser' && (
          <AdvertiserConsole
            lang={lang}
            currency={currency}
            campaigns={campaigns}
            sites={sites}
            authUser={auth.user}
            onRefresh={refreshAllData}
            onNotify={showToast}
          />
        )}

        {route.view === 'publisher' && (
          <PublisherConsole
            lang={lang}
            currency={currency}
            sites={sites}
            units={units}
            payouts={payouts}
            authUser={auth.user}
            onRefresh={refreshAllData}
            onNotify={showToast}
          />
        )}

        {route.view === 'moderator' && (
          <ModeratorConsole
            lang={lang}
            currency={currency}
            moderatorToken={moderatorToken}
            onSetModeratorToken={setModeratorToken}
            onRefreshGlobal={refreshAllData}
            onNotify={showToast}
          />
        )}

        {route.view === 'sdk' && <SdkHubView lang={lang} sites={sites} />}
      </main>

      <AdsFooter lang={lang} />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border border-slate-200 dark:border-[#2A3142] bg-slate-900 dark:bg-[#191E2A] text-white px-4 py-3 text-xs sm:text-sm font-medium shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
