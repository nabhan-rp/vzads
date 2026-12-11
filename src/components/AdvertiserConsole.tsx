import { useMemo, useState, type FormEvent } from 'react';
import { ArrowUpRight, CreditCard, Download, Pause, Play, Plus, Search, X } from 'lucide-react';
import { adsApi } from '../api/adsClient';
import { ADS_COPY } from '../data/adsI18n';
import type {
  AdFormat,
  AdSize,
  Campaign,
  CampaignStatus,
  CurrencyCode,
  Language,
  PricingModel,
  PublisherSite,
  SafetyTier,
} from '../shared/adsTypes';
import type { VzAccountUser } from '../shared/vzIdentity';
import { downloadCsv, formatCtr, formatMoney, formatNumber } from '../utils/format';

interface AdvertiserConsoleProps {
  lang: Language;
  currency: CurrencyCode;
  campaigns: Campaign[];
  sites: PublisherSite[];
  authUser?: VzAccountUser | null;
  onRefresh: () => void;
  onNotify: (message: string) => void;
}

export function AdvertiserConsole({
  lang,
  currency,
  campaigns,
  sites,
  authUser,
  onRefresh,
  onNotify,
}: AdvertiserConsoleProps) {
  const t = ADS_COPY[lang];
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CampaignStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Create campaign form state
  const [name, setName] = useState('');
  const [advertiserName, setAdvertiserName] = useState('');
  const [pricingModel, setPricingModel] = useState<PricingModel>('cpc');
  const [format, setFormat] = useState<AdFormat>('display_banner');
  const [size, setSize] = useState<AdSize>('728x90');
  const [safetyTier, setSafetyTier] = useState<SafetyTier>('general');
  const [bidIdr, setBidIdr] = useState('1200');
  const [dailyBudgetIdr, setDailyBudgetIdr] = useState('250000');
  const [totalBudgetIdr, setTotalBudgetIdr] = useState('3000000');
  const [targetProperty, setTargetProperty] = useState('all');
  const [headline, setHeadline] = useState('');
  const [description, setDescription] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Pelajari Selengkapnya');
  const [destinationUrl, setDestinationUrl] = useState('https://');
  const [accentHex, setAccentHex] = useState('#2563EB');
  const [keywords, setKeywords] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.advertiserName.toLowerCase().includes(q) ||
        c.creative.headline.toLowerCase().includes(q) ||
        c.creative.displayUrl.toLowerCase().includes(q)
      );
    });
  }, [campaigns, search, statusFilter]);

  const totalSpend = useMemo(() => campaigns.reduce((sum, c) => sum + c.spentIdr, 0), [campaigns]);
  const totalImpressions = useMemo(() => campaigns.reduce((sum, c) => sum + c.impressions, 0), [campaigns]);
  const totalClicks = useMemo(() => campaigns.reduce((sum, c) => sum + c.clicks, 0), [campaigns]);

  const handleToggleStatus = async (campaign: Campaign) => {
    const nextStatus = campaign.status === 'active' ? 'paused' : 'active';
    setBusyId(campaign.id);
    try {
      await adsApi.updateCampaign(campaign.id, { status: nextStatus });
      onRefresh();
      onNotify(
        lang === 'id'
          ? `Kampanye "${campaign.name}" sekarang ${t.campaignStatus[nextStatus]}.`
          : `Campaign "${campaign.name}" is now ${t.campaignStatus[nextStatus]}.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update campaign');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `vz-ads-campaigns-${new Date().toISOString().slice(0, 10)}.csv`,
      ['ID', 'Campaign', 'Advertiser', 'Model', 'Format', 'Safety Tier', 'Status', 'Impressions', 'Clicks', 'CTR', 'Spend (IDR)', 'Budget (IDR)'],
      filtered.map((c) => [
        c.id,
        c.name,
        c.advertiserName,
        c.pricingModel,
        c.format,
        c.safetyTier,
        c.status,
        c.impressions,
        c.clicks,
        formatCtr(c.impressions, c.clicks),
        Math.round(c.spentIdr),
        c.totalBudgetIdr,
      ]),
    );
    onNotify(lang === 'id' ? 'Laporan kampanye CSV berhasil diunduh.' : 'Campaign CSV report downloaded.');
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await adsApi.createCampaign({
        name,
        advertiserName: advertiserName || 'VZ Advertiser',
        pricingModel,
        format,
        size,
        safetyTier,
        bidIdr: pricingModel === 'house_sponsor' ? 0 : Number(bidIdr),
        dailyBudgetIdr: pricingModel === 'house_sponsor' ? 0 : Number(dailyBudgetIdr),
        totalBudgetIdr: pricingModel === 'house_sponsor' ? 0 : Number(totalBudgetIdr),
        targetProperties: [targetProperty],
        creative: {
          headline,
          description,
          ctaLabel,
          sponsorName: advertiserName || name,
          destinationUrl,
          accentHex,
          keywords: keywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
        },
      });
      setModalOpen(false);
      setName('');
      setHeadline('');
      setDescription('');
      setDestinationUrl('https://');
      setKeywords('');
      onRefresh();
      onNotify(
        lang === 'id'
          ? 'Kampanye dikirim ke antrean Moderator Jaringan untuk ditinjau.'
          : 'Campaign submitted to the Network Moderator review queue.',
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create campaign');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-7 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.advertiser.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.advertiser.subtitle}</p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#191E28] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{t.advertiser.exportCsvBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              if (!advertiserName && authUser?.name) {
                setAdvertiserName(authUser.name);
              }
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t.advertiser.newCampaignBtn}</span>
          </button>
        </div>
      </div>

      {/* Workspace Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {lang === 'id' ? 'Total Belanja Kampanye' : 'Total Campaign Spend'}
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatMoney(totalSpend, currency, lang)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {lang === 'id' ? 'Tayangan · Klik' : 'Impressions · Clicks'}
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatNumber(totalImpressions, lang)} · {formatNumber(totalClicks, lang)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {lang === 'id' ? 'Rata-rata CTR · Aktif' : 'Avg CTR · Active'}
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatCtr(totalImpressions, totalClicks)} ·{' '}
            {campaigns.filter((c) => c.status === 'active').length}
          </div>
        </div>
      </div>

      {/* Centralized Billing Profile & VZ Pay Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <CreditCard className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.auth.billingCardTitle}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.auth.billingCardDescAdvertiser}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="https://myaccount.vz.gay"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 rounded-lg transition-colors whitespace-nowrap"
          >
            <span>{t.auth.manageBillingBtn}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
          <a
            href="https://pay.vz.gay"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#191E28] rounded-lg transition-colors whitespace-nowrap"
          >
            <span>{t.auth.openVzPayBtn}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Filter & Table Container */}
      <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-[#232732] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.advertiser.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171B24]">
            {(['all', 'active', 'pending_review', 'paused', 'rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white dark:bg-[#232938] text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {st === 'all' ? t.advertiser.allStatuses : t.campaignStatus[st]}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.advertiser.emptyTitle}
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {t.advertiser.emptyDesc}
            </p>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.advertiser.newCampaignBtn}</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#101319]">
                  <th className="py-3 px-5">{t.advertiser.colCampaign}</th>
                  <th className="py-3 px-4">{t.advertiser.colModel}</th>
                  <th className="py-3 px-4">{t.advertiser.colSafety}</th>
                  <th className="py-3 px-4 text-right">{t.advertiser.colBudget}</th>
                  <th className="py-3 px-4 text-right">{t.advertiser.colPerf}</th>
                  <th className="py-3 px-4">{t.advertiser.colStatus}</th>
                  <th className="py-3 px-5 text-right">{t.advertiser.colAction}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#232732]">
                {filtered.map((c) => {
                  const canToggle = c.status === 'active' || c.status === 'paused';
                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-[#171B24] transition-colors"
                    >
                      <td className="py-3.5 px-5 max-w-xs">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">{c.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {c.advertiserName} · <span className="font-mono">{c.creative.displayUrl}</span>
                        </div>
                        {c.rejectionReason && (
                          <div className="mt-1 text-xs text-red-600 dark:text-red-400">
                            {c.rejectionReason}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <div className="font-medium">{t.pricing[c.pricingModel]}</div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {t.formats[c.format]} · {c.size}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {t.safety[c.safetyTier].short}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {c.pricingModel === 'house_sponsor' ? (
                          <span className="text-slate-500 dark:text-slate-400">0% Backfill</span>
                        ) : (
                          <>
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {formatMoney(c.spentIdr, currency, lang)}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400">
                              / {formatMoney(c.totalBudgetIdr, currency, lang)} · Bid{' '}
                              {formatMoney(c.bidIdr, currency, lang)}
                            </div>
                          </>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200">
                        <div>
                          {formatNumber(c.impressions, lang)} · {formatNumber(c.clicks, lang)}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          CTR {formatCtr(c.impressions, c.clicks)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            c.status === 'active'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : c.status === 'pending_review'
                                ? 'text-amber-700 dark:text-amber-400'
                                : c.status === 'rejected'
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {t.campaignStatus[c.status]}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {canToggle ? (
                          <button
                            type="button"
                            disabled={busyId === c.id}
                            onClick={() => handleToggleStatus(c)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#232732] hover:bg-slate-100 dark:hover:bg-[#202634] text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
                          >
                            {c.status === 'active' ? (
                              <>
                                <Pause className="w-3.5 h-3.5" />
                                <span>{t.advertiser.pauseBtn}</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5" />
                                <span>{t.advertiser.resumeBtn}</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Campaign Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-[#232732]">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {t.advertiser.modalTitle}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t.advertiser.modalSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'id' ? 'Nama Kampanye' : 'Campaign Name'} *
                  </span>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Promo Cloud Hosting Q4"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'id' ? 'Nama Pengiklan / Brand' : 'Advertiser / Brand'} *
                  </span>
                  <input
                    required
                    value={advertiserName}
                    onChange={(e) => setAdvertiserName(e.target.value)}
                    placeholder="PT Contoh Nusantara"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'id' ? 'Model Penagihan' : 'Pricing Model'}
                  </span>
                  <select
                    value={pricingModel}
                    onChange={(e) => setPricingModel(e.target.value as PricingModel)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                  >
                    <option value="cpc">{t.pricing.cpc}</option>
                    <option value="cpm">{t.pricing.cpm}</option>
                    <option value="house_sponsor">{t.pricing.house_sponsor}</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'id' ? 'Format Kreatif' : 'Creative Format'}
                  </span>
                  <select
                    value={format}
                    onChange={(e) => {
                      const next = e.target.value as AdFormat;
                      setFormat(next);
                      setSize(next === 'display_banner' ? '728x90' : 'fluid');
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                  >
                    <option value="display_banner">{t.formats.display_banner}</option>
                    <option value="native_feed">{t.formats.native_feed}</option>
                    <option value="sponsored_search">{t.formats.sponsored_search}</option>
                    <option value="utility_ribbon">{t.formats.utility_ribbon}</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'id' ? 'Kategori Keamanan' : 'Safety Tier'}
                  </span>
                  <select
                    value={safetyTier}
                    onChange={(e) => setSafetyTier(e.target.value as SafetyTier)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                  >
                    <option value="safe_edu">{t.safety.safe_edu.label}</option>
                    <option value="general">{t.safety.general.label}</option>
                    <option value="adult_21">{t.safety.adult_21.label}</option>
                  </select>
                </label>
              </div>

              {pricingModel !== 'house_sponsor' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {pricingModel === 'cpc'
                        ? 'Bid CPC (IDR)'
                        : 'Bid CPM / 1.000 Impr. (IDR)'}
                    </span>
                    <input
                      type="number"
                      min={250}
                      required
                      value={bidIdr}
                      onChange={(e) => setBidIdr(e.target.value)}
                      className="w-full px-3 py-2 font-mono text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {lang === 'id' ? 'Anggaran Harian (IDR)' : 'Daily Budget (IDR)'}
                    </span>
                    <input
                      type="number"
                      min={10000}
                      required
                      value={dailyBudgetIdr}
                      onChange={(e) => setDailyBudgetIdr(e.target.value)}
                      className="w-full px-3 py-2 font-mono text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {lang === 'id' ? 'Total Anggaran (IDR)' : 'Total Budget (IDR)'}
                    </span>
                    <input
                      type="number"
                      min={50000}
                      required
                      value={totalBudgetIdr}
                      onChange={(e) => setTotalBudgetIdr(e.target.value)}
                      className="w-full px-3 py-2 font-mono text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                    />
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'id' ? 'Target Properti Ekosistem' : 'Target Property'}
                  </span>
                  <select
                    value={targetProperty}
                    onChange={(e) => setTargetProperty(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                  >
                    <option value="all">
                      {lang === 'id' ? 'Seluruh Properti Cocok (Otomatis)' : 'All Eligible Properties (Auto)'}
                    </option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.domain}>
                        {s.domain} ({t.safety[s.safetyTier].short})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'id' ? 'URL Tujuan (https://)' : 'Destination URL (https://)'} *
                  </span>
                  <input
                    type="url"
                    required
                    value={destinationUrl}
                    onChange={(e) => setDestinationUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full px-3 py-2 font-mono text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Judul Iklan (Headline)' : 'Ad Headline'} *
                </span>
                <input
                  required
                  maxLength={100}
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="Diskon 30% Paket Cloud NVMe untuk Pengembang Indonesia"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Deskripsi Singkat Kreatif' : 'Creative Description'} *
                </span>
                <textarea
                  required
                  rows={2}
                  maxLength={220}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Jelaskan manfaat utama produk Anda dalam 1–2 kalimat yang jelas."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'id' ? 'Teks Tombol CTA' : 'CTA Button Label'}
                  </span>
                  <input
                    maxLength={28}
                    value={ctaLabel}
                    onChange={(e) => setCtaLabel(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'id' ? 'Kata Kunci (pisahkan koma)' : 'Keywords (comma-separated)'}
                  </span>
                  <input
                    value={keywords}
                    onChange={(e) => setKeywords(e.target.value)}
                    placeholder="cloud, hosting, blog"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'id' ? 'Warna Aksen Tombol' : 'CTA Accent Color'}
                  </span>
                  <input
                    type="color"
                    value={accentHex}
                    onChange={(e) => setAccentHex(e.target.value)}
                    className="w-full h-10 p-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] cursor-pointer"
                  />
                </label>
              </div>

              {formError && (
                <div className="text-xs text-red-600 dark:text-red-400 font-medium">{formError}</div>
              )}

              <div className="pt-3 border-t border-slate-200 dark:border-[#232732] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  {t.advertiser.cancelBtn}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submitting ? '...' : t.advertiser.submitBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
