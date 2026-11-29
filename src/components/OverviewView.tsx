import { useState } from 'react';
import { ArrowRight, Code2, MousePointerClick, RefreshCw, ShieldCheck } from 'lucide-react';
import { adsApi } from '../api/adsClient';
import { ADS_COPY } from '../data/adsI18n';
import { VzAdSlot } from '../sdk/VzAdSlot';
import type {
  AdFormat,
  AdSize,
  CurrencyCode,
  Language,
  NetworkOverviewResponse,
  PublisherSite,
  ServedAdPayload,
} from '../shared/adsTypes';
import { formatCtr, formatMoney, formatNumber } from '../utils/format';
import { NetworkChart } from './NetworkChart';

interface OverviewViewProps {
  lang: Language;
  currency: CurrencyCode;
  overview: NetworkOverviewResponse | null;
  sites: PublisherSite[];
  loading: boolean;
  onNavigate: (to: string) => void;
  onRefreshData: () => void;
}

export function OverviewView({
  lang,
  currency,
  overview,
  sites,
  loading,
  onNavigate,
  onRefreshData,
}: OverviewViewProps) {
  const t = ADS_COPY[lang];
  const [sandboxDomain, setSandboxDomain] = useState('search.vz.gay');
  const [sandboxFormat, setSandboxFormat] = useState<AdFormat>('sponsored_search');
  const [sandboxSize, setSandboxSize] = useState<AdSize>('728x90');
  const [sandboxQuery, setSandboxQuery] = useState('server ai');
  const [refreshKey, setRefreshKey] = useState(0);
  const [lastServedAd, setLastServedAd] = useState<ServedAdPayload | null>(null);
  const [sandboxFeedback, setSandboxFeedback] = useState<string | null>(null);
  const [simulatingClick, setSimulatingClick] = useState(false);

  const selectedSite = sites.find((s) => s.domain === sandboxDomain) || sites[0];

  const handleSimulateClick = async () => {
    if (!lastServedAd) return;
    setSimulatingClick(true);
    try {
      const res = await adsApi.recordEvent(lastServedAd.trackingToken, 'click');
      if (res.blocked) {
        setSandboxFeedback(
          lang === 'id'
            ? `Anti-fraud menahan klik berulang (${res.reason || 'rate_limit'}). Coba lagi setelah 3 detik.`
            : `Anti-fraud blocked rapid duplicate click (${res.reason || 'rate_limit'}). Wait 3 seconds.`,
        );
      } else {
        setSandboxFeedback(
          lang === 'id'
            ? `Klik terverifikasi direkam ke buku besar (${formatMoney(res.event?.costIdr || 0, currency, lang)} · 75% penerbit).`
            : `Verified click recorded to ledger (${formatMoney(res.event?.costIdr || 0, currency, lang)} · 75% publisher share).`,
        );
      }
      onRefreshData();
    } catch (err) {
      setSandboxFeedback(err instanceof Error ? err.message : 'Error recording click');
    } finally {
      setSimulatingClick(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
      {/* Hero Banner */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <p className="text-xs sm:text-sm font-medium text-blue-600 dark:text-blue-400">
              {t.overview.kicker}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12] text-balance">
              {t.overview.headline}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              {t.overview.subheadline}
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/advertiser')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>{t.overview.ctaAdvertiser}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/publisher')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-900 dark:text-white bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-slate-300 dark:hover:border-[#323949] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>{t.overview.ctaPublisher}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/sdk')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Code2 className="w-4 h-4" />
                <span>{t.overview.ctaSdk}</span>
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.overview.revShareNote}</p>
          </div>
        </div>

        {/* Right Side: Live Ad Auction Sandbox */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.overview.sandboxTitle}
              </h2>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                GET /api/v1/serve
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.overview.sandboxSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.overview.sandboxSiteLabel}
              </span>
              <select
                value={sandboxDomain}
                onChange={(e) => {
                  setSandboxDomain(e.target.value);
                  setSandboxFeedback(null);
                }}
                className="w-full px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {sites.map((site) => (
                  <option key={site.id} value={site.domain}>
                    {site.domain} ({t.safety[site.safetyTier].short})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.overview.sandboxFormatLabel}
              </span>
              <select
                value={sandboxFormat}
                onChange={(e) => {
                  const next = e.target.value as AdFormat;
                  setSandboxFormat(next);
                  setSandboxSize(next === 'display_banner' ? '728x90' : 'fluid');
                  setSandboxFeedback(null);
                }}
                className="w-full px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="sponsored_search">{t.formats.sponsored_search}</option>
                <option value="display_banner">{t.formats.display_banner}</option>
                <option value="native_feed">{t.formats.native_feed}</option>
                <option value="utility_ribbon">{t.formats.utility_ribbon}</option>
              </select>
            </label>
          </div>

          <div className="flex items-end gap-2">
            <label className="flex-1 block space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.overview.sandboxQueryLabel}
              </span>
              <input
                type="text"
                value={sandboxQuery}
                onChange={(e) => setSandboxQuery(e.target.value)}
                placeholder={t.overview.sandboxQueryPlaceholder}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                setRefreshKey((k) => k + 1);
                setSandboxFeedback(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#171B24] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#202634] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t.overview.sandboxRefreshBtn}</span>
            </button>
          </div>

          {/* Live Rendered Ad Container */}
          <div className="pt-1">
            <VzAdSlot
              siteDomain={sandboxDomain}
              format={sandboxFormat}
              size={sandboxSize}
              query={sandboxQuery}
              lang={lang}
              refreshKey={refreshKey}
              onServed={(ad) => setLastServedAd(ad)}
              onEventRecorded={() => onRefreshData()}
            />
          </div>

          <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                {selectedSite
                  ? `${t.safety[selectedSite.safetyTier].label} · ${t.overview.sandboxSafetyVerified}`
                  : t.overview.sandboxSafetyVerified}
              </span>
            </div>

            {lastServedAd && (
              <button
                type="button"
                disabled={simulatingClick}
                onClick={handleSimulateClick}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <MousePointerClick className="w-3.5 h-3.5" />
                <span>{t.overview.sandboxTestClickBtn}</span>
              </button>
            )}
          </div>

          {sandboxFeedback && (
            <p className="text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-200/70 dark:border-[#232732]">
              {sandboxFeedback}
            </p>
          )}
        </div>
      </section>

      {/* Full-Width 4-Column KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {loading || !overview ? (
          [0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-24 rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5 animate-pulse"
            />
          ))
        ) : (
          <>
            <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.overview.kpiImpressions}
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {formatNumber(overview.totals.impressions, lang)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {overview.totals.activeUnits} {lang === 'id' ? 'unit aktif' : 'active units'} ·{' '}
                {overview.totals.activeCampaigns} {lang === 'id' ? 'kampanye' : 'campaigns'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.overview.kpiClicks}
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {formatNumber(overview.totals.clicks, lang)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                CTR {overview.totals.ctrPct.toFixed(2)}% · {overview.totals.blockedInvalidEvents}{' '}
                {lang === 'id' ? 'ditahan anti-fraud' : 'blocked invalid'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.overview.kpiPubEarnings}
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {formatMoney(overview.totals.publisherEarningsIdr, currency, lang)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {lang === 'id' ? 'Total belanja' : 'Total spend'}:{' '}
                {formatMoney(overview.totals.spendIdr, currency, lang)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.overview.kpiVerifiedSites}
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {overview.totals.verifiedSites} / {sites.length}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {overview.totals.pendingSites} {lang === 'id' ? 'menunggu verifikasi' : 'pending'} ·{' '}
                {overview.totals.pendingCampaigns} {lang === 'id' ? 'kampanye ditinjau' : 'pending review'}
              </div>
            </div>
          </>
        )}
      </section>

      {/* 7-Day Telemetry Chart */}
      {overview && <NetworkChart series={overview.dailySeries} currency={currency} lang={lang} />}

      {/* Ecosystem Inventory Table */}
      <section className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.overview.ecosystemTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.overview.ecosystemSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/sdk')}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            {t.overview.ctaSdk} →
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#101319]">
                <th className="py-3 px-5">{lang === 'id' ? 'Properti & Repo' : 'Property & Repo'}</th>
                <th className="py-3 px-4">{lang === 'id' ? 'Kategori Keamanan' : 'Safety Tier'}</th>
                <th className="py-3 px-4">{lang === 'id' ? 'Status' : 'Status'}</th>
                <th className="py-3 px-4 text-right">{lang === 'id' ? 'Tayangan' : 'Impressions'}</th>
                <th className="py-3 px-4 text-right">CTR</th>
                <th className="py-3 px-5 text-right">{lang === 'id' ? 'Pendapatan (75%)' : 'Earnings (75%)'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-[#232732]">
              {sites.map((site) => (
                <tr
                  key={site.id}
                  className="hover:bg-slate-50/80 dark:hover:bg-[#171B24] transition-colors"
                >
                  <td className="py-3 px-5">
                    <div className="font-mono text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                      {site.domain}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {site.category}
                      {site.ecosystemRepo ? ` · ${site.ecosystemRepo}` : ''}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                    {t.safety[site.safetyTier].label}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium">
                    <span
                      className={
                        site.status === 'verified'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : site.status === 'pending'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-red-700 dark:text-red-400'
                      }
                    >
                      {t.siteStatus[site.status]}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {formatNumber(site.impressions, lang)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {formatCtr(site.impressions, site.clicks)}
                  </td>
                  <td className="py-3 px-5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {formatMoney(site.earningsIdr, currency, lang)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
