import { useMemo, useState, type FormEvent } from 'react';
import { ArrowUpRight, Check, CheckCircle2, Code2, Copy, CreditCard, Download, Plus, X } from 'lucide-react';
import { adsApi } from '../api/adsClient';
import { ADS_COPY } from '../data/adsI18n';
import {
  MIN_PAYOUT_IDR,
  type AdFormat,
  type AdSize,
  type AdUnit,
  type CurrencyCode,
  type Language,
  type PayoutRequest,
  type PublisherSite,
  type SafetyTier,
} from '../shared/adsTypes';
import type { VzAccountUser } from '../shared/vzIdentity';
import { downloadCsv, formatCtr, formatEcpm, formatMoney, formatNumber, formatTimestamp } from '../utils/format';

interface PublisherConsoleProps {
  lang: Language;
  currency: CurrencyCode;
  sites: PublisherSite[];
  units: AdUnit[];
  payouts: PayoutRequest[];
  authUser?: VzAccountUser | null;
  onRefresh: () => void;
  onNotify: (message: string) => void;
}

export function PublisherConsole({
  lang,
  currency,
  sites,
  units,
  payouts,
  authUser: _authUser,
  onRefresh,
  onNotify,
}: PublisherConsoleProps) {
  const t = ADS_COPY[lang];
  const [tab, setTab] = useState<'sites' | 'units' | 'payouts'>('sites');
  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [verifySiteTarget, setVerifySiteTarget] = useState<PublisherSite | null>(null);
  const [embedUnitTarget, setEmbedUnitTarget] = useState<AdUnit | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Add site form
  const [domain, setDomain] = useState('');
  const [publisherName, setPublisherName] = useState('');
  const [category, setCategory] = useState('Blogs & Articles');
  const [siteTier, setSiteTier] = useState<SafetyTier>('general');
  const [verificationMethod, setVerificationMethod] = useState<'ads_txt' | 'meta_tag'>('ads_txt');
  const [proofText, setProofText] = useState('');

  // Add unit form
  const [unitSiteId, setUnitSiteId] = useState(sites[0]?.id || '');
  const [unitName, setUnitName] = useState('');
  const [unitFormat, setUnitFormat] = useState<AdFormat>('native_feed');
  const [unitSize, setUnitSize] = useState<AdSize>('fluid');
  const [allowBackfill, setAllowBackfill] = useState(true);

  // Payout form
  const [payoutPubId, setPayoutPubId] = useState(sites[0]?.publisherId || 'pub-vz-search');
  const [payoutAmount, setPayoutAmount] = useState('250000');
  const [payoutChannel, setPayoutChannel] = useState<PayoutRequest['destinationChannel']>('vz_pay');
  const [payoutAccount, setPayoutAccount] = useState('pay.vz.gay/pub-vz-search');

  const totalEarnedIdr = useMemo(() => sites.reduce((sum, s) => sum + s.earningsIdr, 0), [sites]);
  const totalPaidOutIdr = useMemo(() => payouts.reduce((sum, p) => sum + p.amountIdr, 0), [payouts]);
  const availableBalanceIdr = Math.max(0, Math.round(totalEarnedIdr - totalPaidOutIdr));
  const avgFillRate = useMemo(() => {
    const verified = sites.filter((s) => s.status === 'verified' && s.fillRatePct > 0);
    if (!verified.length) return 0;
    return verified.reduce((sum, s) => sum + s.fillRatePct, 0) / verified.length;
  }, [sites]);

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(key);
    setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
  };

  const handleAddSite = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      await adsApi.createSite({
        domain,
        publisherName: publisherName || domain,
        category,
        safetyTier: siteTier,
        verificationMethod,
      });
      setSiteModalOpen(false);
      setDomain('');
      setPublisherName('');
      onRefresh();
      onNotify(
        lang === 'id'
          ? 'Situs ditambahkan. Pasang baris ads.txt lalu jalankan Verifikasi Domain.'
          : 'Site registered. Add your ads.txt line and run Domain Verification.',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to register site');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySite = async (e: FormEvent) => {
    e.preventDefault();
    if (!verifySiteTarget) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await adsApi.verifySite(verifySiteTarget.id, proofText);
      setVerifySiteTarget(null);
      setProofText('');
      onRefresh();
      onNotify(
        lang === 'id'
          ? `Domain ${verifySiteTarget.domain} terverifikasi dan siap menayangkan iklan.`
          : `Domain ${verifySiteTarget.domain} is verified and eligible to serve ads.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateUnit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const targetSite = unitSiteId || sites[0]?.id;
      const res = await adsApi.createUnit({
        siteId: targetSite,
        name: unitName,
        format: unitFormat,
        size: unitSize,
        allowHouseBackfill: allowBackfill,
      });
      setUnitModalOpen(false);
      setUnitName('');
      setEmbedUnitTarget(res.unit);
      onRefresh();
      onNotify(lang === 'id' ? 'Unit iklan baru berhasil dibuat.' : 'New ad unit created.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create unit');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestPayout = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      await adsApi.createPayout({
        publisherId: payoutPubId,
        amountIdr: Number(payoutAmount),
        destinationChannel: payoutChannel,
        destinationAccount: payoutAccount,
      });
      onRefresh();
      onNotify(
        lang === 'id'
          ? 'Permintaan pencairan dana diteruskan ke VZ Pay.'
          : 'Payout request submitted to VZ Pay queue.',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Payout request failed');
    } finally {
      setBusy(false);
    }
  };

  const handleExportPayouts = () => {
    downloadCsv(
      `vz-ads-payouts-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Reference', 'Publisher ID', 'Publisher', 'Channel', 'Account', 'Amount (IDR)', 'Status', 'Created'],
      payouts.map((p) => [
        p.referenceCode,
        p.publisherId,
        p.publisherName,
        p.destinationChannel,
        p.destinationAccount,
        p.amountIdr,
        p.status,
        p.createdAt,
      ]),
    );
    onNotify(lang === 'id' ? 'Mutasi pencairan CSV berhasil diunduh.' : 'Payout ledger CSV downloaded.');
  };

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://ads.vz.gay';

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-7 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.publisher.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.publisher.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href="https://myaccount.vz.gay"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#191E28] rounded-lg whitespace-nowrap"
          >
            <CreditCard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{t.auth.billingMenu}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setUnitSiteId(sites[0]?.id || '');
              setUnitModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#191E28] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Code2 className="w-4 h-4" />
            <span>{t.publisher.newUnitBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setSiteModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t.publisher.addSiteBtn}</span>
          </button>
        </div>
      </div>

      {/* 4-Column Publisher KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.publisher.availableBalance}
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatMoney(availableBalanceIdr, currency, lang)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t.publisher.revShareLabel}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.publisher.totalEarned}
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatMoney(totalEarnedIdr, currency, lang)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.publisher.activeUnits}
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {units.filter((u) => u.status === 'active').length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.publisher.avgFillRate}
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {avgFillRate.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Segmented Section Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171B24]">
        {(
          [
            { id: 'sites', label: `${t.publisher.tabSites} (${sites.length})` },
            { id: 'units', label: `${t.publisher.tabUnits} (${units.length})` },
            { id: 'payouts', label: `${t.publisher.tabPayouts} (${payouts.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === item.id
                ? 'bg-white dark:bg-[#232938] text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Sites & ads.txt Verification */}
      {tab === 'sites' && (
        <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#101319]">
                  <th className="py-3 px-5">Domain &amp; Publisher ID</th>
                  <th className="py-3 px-4">ads.txt Line</th>
                  <th className="py-3 px-4">{lang === 'id' ? 'Keamanan' : 'Safety Tier'}</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">eCPM</th>
                  <th className="py-3 px-5 text-right">{lang === 'id' ? 'Aksi' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#232732]">
                {sites.map((site) => (
                  <tr key={site.id} className="hover:bg-slate-50/80 dark:hover:bg-[#171B24]">
                    <td className="py-3.5 px-5">
                      <div className="font-mono text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                        {site.domain}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {site.publisherId} · {site.category}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <code className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate max-w-[260px]">
                          {site.adsTxtLine}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText(site.id, site.adsTxtLine)}
                          aria-label="Copy ads.txt line"
                          className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          {copiedId === site.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {t.safety[site.safetyTier].short}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium whitespace-nowrap">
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
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200">
                      {formatEcpm(site.impressions, site.earningsIdr, currency, lang)}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      {site.status === 'pending' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMsg(null);
                            setProofText(site.adsTxtLine);
                            setVerifySiteTarget(site);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t.publisher.verifyBtn}</span>
                        </button>
                      ) : (
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatMoney(site.earningsIdr, currency, lang)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Ad Units & Embed Snippets */}
      {tab === 'units' && (
        <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#101319]">
                  <th className="py-3 px-5">{lang === 'id' ? 'Nama Unit & Slot ID' : 'Unit Name & Slot ID'}</th>
                  <th className="py-3 px-4">{lang === 'id' ? 'Situs' : 'Site'}</th>
                  <th className="py-3 px-4">{lang === 'id' ? 'Format & Ukuran' : 'Format & Size'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'id' ? 'Tayangan · CTR' : 'Impr. · CTR'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'id' ? 'Pendapatan' : 'Earnings'}</th>
                  <th className="py-3 px-5 text-right">{lang === 'id' ? 'Integrasi' : 'Integration'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#232732]">
                {units.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/80 dark:hover:bg-[#171B24]">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-slate-900 dark:text-white">{u.name}</div>
                      <div className="font-mono text-xs text-slate-500 dark:text-slate-400">{u.id}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">
                      {u.siteDomain}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300">
                      {t.formats[u.format]} · <span className="font-mono">{u.size}</span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-800 dark:text-slate-200">
                      {formatNumber(u.impressions, lang)} · {formatCtr(u.impressions, u.clicks)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatMoney(u.earningsIdr, currency, lang)}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => setEmbedUnitTarget(u)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#232732] hover:bg-slate-100 dark:hover:bg-[#202634] text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        <span>{t.publisher.embedBtn}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Payouts & VZ Pay Bridge */}
      {tab === 'payouts' && (
        <div className="space-y-5">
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
                  {t.auth.billingCardDescPublisher}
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

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleRequestPayout}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5 space-y-4 self-start"
          >
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.publisher.requestPayoutBtn}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t.publisher.payBridgeNote}</p>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Publisher</span>
              <select
                value={payoutPubId}
                onChange={(e) => {
                  setPayoutPubId(e.target.value);
                  setPayoutAccount(`pay.vz.gay/${e.target.value}`);
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
              >
                {sites
                  .filter((s) => s.status === 'verified')
                  .map((s) => (
                    <option key={s.id} value={s.publisherId}>
                      {s.publisherName} ({s.publisherId})
                    </option>
                  ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {lang === 'id' ? 'Nominal Pencairan (IDR)' : 'Payout Amount (IDR)'}
              </span>
              <input
                type="number"
                min={MIN_PAYOUT_IDR}
                required
                value={payoutAmount}
                onChange={(e) => setPayoutAmount(e.target.value)}
                className="w-full px-3 py-2 font-mono text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {lang === 'id' ? 'Kanal Pencairan' : 'Payout Channel'}
              </span>
              <select
                value={payoutChannel}
                onChange={(e) => setPayoutChannel(e.target.value as PayoutRequest['destinationChannel'])}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
              >
                <option value="vz_pay">VZ Pay (pay.vz.gay · Instant)</option>
                <option value="bank_transfer_idr">Transfer Bank Lokal (IDR)</option>
                <option value="wise_usd">Wise International (USD)</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {lang === 'id' ? 'Akun / Rekening Tujuan' : 'Destination Account'}
              </span>
              <input
                required
                value={payoutAccount}
                onChange={(e) => setPayoutAccount(e.target.value)}
                className="w-full px-3 py-2 font-mono text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
              />
            </label>

            {errorMsg && <p className="text-xs text-red-600 dark:text-red-400 font-medium">{errorMsg}</p>}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-3">
                <a
                  href="https://myaccount.vz.gay"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <span>myaccount.vz.gay</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
                <a
                  href="https://pay.vz.gay"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
                >
                  <span>pay.vz.gay</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {t.publisher.requestPayoutBtn}
              </button>
            </div>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {lang === 'id' ? 'Riwayat Mutasi Pencairan' : 'Payout Ledger History'}
              </h2>
              <button
                type="button"
                onClick={handleExportPayouts}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#101319]">
                    <th className="py-3 px-5">Reference</th>
                    <th className="py-3 px-4">Publisher</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-[#232732]">
                  {payouts.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-5">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                          {p.referenceCode}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {formatTimestamp(p.createdAt, lang)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800 dark:text-slate-200 font-medium">{p.publisherName}</div>
                        <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {p.destinationAccount}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatMoney(p.amountIdr, currency, lang)}
                      </td>
                      <td className="py-3 px-5 text-xs font-medium">
                        <span
                          className={
                            p.status === 'paid'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {p.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* Register Site Modal */}
      {siteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          onClick={() => setSiteModalOpen(false)}
        >
          <form
            onSubmit={handleAddSite}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-[#232732]">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {t.publisher.addSiteBtn}
              </h2>
              <button
                type="button"
                onClick={() => setSiteModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Domain *</span>
              <input
                required
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="catatan.kaca.blog"
                className="w-full px-3 py-2 font-mono text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {lang === 'id' ? 'Nama Properti / Penerbit' : 'Property / Publisher Name'}
              </span>
              <input
                value={publisherName}
                onChange={(e) => setPublisherName(e.target.value)}
                placeholder="Blog Teknologi Nusantara"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Kategori Keamanan' : 'Safety Tier'}
                </span>
                <select
                  value={siteTier}
                  onChange={(e) => setSiteTier(e.target.value as SafetyTier)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                >
                  <option value="safe_edu">{t.safety.safe_edu.label}</option>
                  <option value="general">{t.safety.general.label}</option>
                  <option value="adult_21">{t.safety.adult_21.label}</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Metode Verifikasi' : 'Verification Method'}
                </span>
                <select
                  value={verificationMethod}
                  onChange={(e) => setVerificationMethod(e.target.value as 'ads_txt' | 'meta_tag')}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                >
                  <option value="ads_txt">File /ads.txt</option>
                  <option value="meta_tag">HTML &lt;meta&gt; Tag</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {lang === 'id' ? 'Kategori Konten' : 'Content Category'}
              </span>
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
              />
            </label>

            {errorMsg && <p className="text-xs text-red-600 dark:text-red-400 font-medium">{errorMsg}</p>}

            <div className="pt-3 border-t border-slate-200 dark:border-[#232732] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSiteModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {t.advertiser.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
              >
                {t.publisher.addSiteBtn}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Verify Domain Modal */}
      {verifySiteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          onClick={() => setVerifySiteTarget(null)}
        >
          <form
            onSubmit={handleVerifySite}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-[#232732]">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {t.publisher.verifyBtn}: <span className="font-mono">{verifySiteTarget.domain}</span>
              </h2>
              <button
                type="button"
                onClick={() => setVerifySiteTarget(null)}
                className="p-1.5 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <p>1. /ads.txt:</p>
              <pre className="p-3 rounded-lg bg-slate-100 dark:bg-[#0B0D11] font-mono text-[11px] overflow-x-auto">
                {verifySiteTarget.adsTxtLine}
              </pre>
              <p>2. HTML &lt;meta&gt;:</p>
              <pre className="p-3 rounded-lg bg-slate-100 dark:bg-[#0B0D11] font-mono text-[11px] overflow-x-auto">
                {`<meta name="vz-ads-site-verification" content="${verifySiteTarget.verificationToken}" />`}
              </pre>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.publisher.adsTxtValidatorTitle}
              </span>
              <textarea
                rows={2}
                value={proofText}
                onChange={(e) => setProofText(e.target.value)}
                placeholder={t.publisher.adsTxtValidatorPlaceholder}
                className="w-full px-3 py-2 font-mono text-xs rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
              />
            </label>

            {errorMsg && <p className="text-xs text-red-600 dark:text-red-400 font-medium">{errorMsg}</p>}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifySiteTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {t.advertiser.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
              >
                {t.publisher.verifyBtn}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Ad Unit Modal */}
      {unitModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          onClick={() => setUnitModalOpen(false)}
        >
          <form
            onSubmit={handleCreateUnit}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-[#232732]">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {t.publisher.newUnitBtn}
              </h2>
              <button
                type="button"
                onClick={() => setUnitModalOpen(false)}
                className="p-1.5 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {lang === 'id' ? 'Properti Situs' : 'Publisher Site'}
              </span>
              <select
                value={unitSiteId}
                onChange={(e) => setUnitSiteId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.domain} ({t.siteStatus[s.status]})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {lang === 'id' ? 'Nama Slot Unit Iklan' : 'Ad Unit Name'} *
              </span>
              <input
                required
                value={unitName}
                onChange={(e) => setUnitName(e.target.value)}
                placeholder="Article Footer Native Card"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
              />
            </label>

            <div className="grid grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Format</span>
                <select
                  value={unitFormat}
                  onChange={(e) => {
                    const next = e.target.value as AdFormat;
                    setUnitFormat(next);
                    setUnitSize(next === 'display_banner' ? '728x90' : 'fluid');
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
                  {lang === 'id' ? 'Ukuran' : 'Size'}
                </span>
                <select
                  value={unitSize}
                  onChange={(e) => setUnitSize(e.target.value as AdSize)}
                  className="w-full px-3 py-2 font-mono text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                >
                  <option value="fluid">fluid (Responsive)</option>
                  <option value="728x90">728x90</option>
                  <option value="300x250">300x250</option>
                  <option value="320x100">320x100</option>
                  <option value="160x600">160x600</option>
                </select>
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={allowBackfill}
                onChange={(e) => setAllowBackfill(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>
                {lang === 'id'
                  ? 'Aktifkan House Ads ekosistem VZ sebagai backfill otomatis (0% biaya)'
                  : 'Enable VZ Ecosystem House Ads automatic backfill (0% fee)'}
              </span>
            </label>

            {errorMsg && <p className="text-xs text-red-600 dark:text-red-400 font-medium">{errorMsg}</p>}

            <div className="pt-3 border-t border-slate-200 dark:border-[#232732] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnitModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {t.advertiser.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
              >
                {t.publisher.newUnitBtn}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Embed Code Modal */}
      {embedUnitTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          onClick={() => setEmbedUnitTarget(null)}
        >
          <div
            className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-[#232732]">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {embedUnitTarget.name}
                </h2>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  {embedUnitTarget.id} · {embedUnitTarget.siteDomain} · {embedUnitTarget.format} ({embedUnitTarget.size})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmbedUnitTarget(null)}
                className="p-1.5 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const htmlSnippet = `<div\n  data-vz-ad-unit="${embedUnitTarget.id}"\n  data-vz-site="${embedUnitTarget.siteDomain}"\n  data-vz-format="${embedUnitTarget.format}"\n  data-vz-size="${embedUnitTarget.size}"\n  data-vz-theme="auto"\n></div>\n<script async src="${currentOrigin}/sdk/ads.js"></script>`;
              const reactSnippet = `<VzAdSlot\n  apiBase="https://ads.vz.gay"\n  unitId="${embedUnitTarget.id}"\n  siteDomain="${embedUnitTarget.siteDomain}"\n  format="${embedUnitTarget.format}"\n  size="${embedUnitTarget.size}"\n/>`;
              return (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                      <span>HTML Universal Script (ads.js)</span>
                      <button
                        type="button"
                        onClick={() => copyText('embed-html', htmlSnippet)}
                        className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 cursor-pointer"
                      >
                        {copiedId === 'embed-html' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === 'embed-html' ? t.publisher.copied : t.publisher.copyCode}</span>
                      </button>
                    </div>
                    <pre className="p-3.5 rounded-lg bg-slate-100 dark:bg-[#0B0D11] font-mono text-xs overflow-x-auto text-slate-800 dark:text-slate-200">
                      {htmlSnippet}
                    </pre>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                      <span>React SDK (&lt;VzAdSlot /&gt;)</span>
                      <button
                        type="button"
                        onClick={() => copyText('embed-react', reactSnippet)}
                        className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 cursor-pointer"
                      >
                        {copiedId === 'embed-react' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === 'embed-react' ? t.publisher.copied : t.publisher.copyCode}</span>
                      </button>
                    </div>
                    <pre className="p-3.5 rounded-lg bg-slate-100 dark:bg-[#0B0D11] font-mono text-xs overflow-x-auto text-slate-800 dark:text-slate-200">
                      {reactSnippet}
                    </pre>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
