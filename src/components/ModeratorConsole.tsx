import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, CheckCircle2, Lock, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { adsApi } from '../api/adsClient';
import { ADS_COPY } from '../data/adsI18n';
import type {
  AdEventRecord,
  Campaign,
  CurrencyCode,
  Language,
  ModerationLog,
  PublisherSite,
  SafetyTier,
} from '../shared/adsTypes';
import { formatMoney, formatTimestamp } from '../utils/format';

interface ModeratorConsoleProps {
  lang: Language;
  currency: CurrencyCode;
  moderatorToken: string | null;
  onSetModeratorToken: (token: string | null) => void;
  onRefreshGlobal: () => void;
  onNotify: (message: string) => void;
}

export function ModeratorConsole({
  lang,
  currency,
  moderatorToken,
  onSetModeratorToken,
  onRefreshGlobal,
  onNotify,
}: ModeratorConsoleProps) {
  const t = ADS_COPY[lang];
  const [authLoading, setAuthLoading] = useState(true);
  const [needsFirstRunSetup, setNeedsFirstRunSetup] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);

  const [tab, setTab] = useState<'campaigns' | 'sites' | 'events' | 'logs'>('campaigns');
  const [pendingCampaigns, setPendingCampaigns] = useState<Campaign[]>([]);
  const [allCampaigns, setAllCampaigns] = useState<Campaign[]>([]);
  const [allSites, setAllSites] = useState<PublisherSite[]>([]);
  const [events, setEvents] = useState<AdEventRecord[]>([]);
  const [logs, setLogs] = useState<ModerationLog[]>([]);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [tierOverrides, setTierOverrides] = useState<Record<string, SafetyTier>>({});
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const loadQueue = useCallback(
    async (token: string) => {
      try {
        const data = await adsApi.getModerationQueue(token);
        setPendingCampaigns(data.pendingCampaigns);
        setAllCampaigns(data.allCampaigns);
        setAllSites(data.allSites);
        setEvents(data.events);
        setLogs(data.logs);
      } catch {
        onSetModeratorToken(null);
      }
    },
    [onSetModeratorToken],
  );

  useEffect(() => {
    let active = true;
    setAuthLoading(true);
    adsApi
      .getModeratorAuthStatus(moderatorToken)
      .then(async (status) => {
        if (!active) return;
        setNeedsFirstRunSetup(status.needsFirstRunSetup);
        if (status.authenticated && moderatorToken) {
          await loadQueue(moderatorToken);
        } else if (moderatorToken) {
          onSetModeratorToken(null);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [moderatorToken, loadQueue, onSetModeratorToken]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmittingAuth(true);
    try {
      const res = needsFirstRunSetup
        ? await adsApi.claimModeratorPasscode(passcode)
        : await adsApi.loginModerator(passcode);
      setPasscode('');
      onSetModeratorToken(res.token);
      setNeedsFirstRunSetup(false);
      await loadQueue(res.token);
      onNotify(lang === 'id' ? 'Sesi moderator aktif.' : 'Moderator session unlocked.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    if (moderatorToken) {
      await adsApi.logoutModerator(moderatorToken).catch(() => {});
    }
    onSetModeratorToken(null);
    onNotify(lang === 'id' ? 'Sesi moderator dikunci.' : 'Moderator session locked.');
  };

  const handleModerateCampaign = async (id: string, action: 'approve' | 'reject' | 'pause') => {
    if (!moderatorToken) return;
    setActionBusyId(id);
    try {
      await adsApi.moderateCampaign(moderatorToken, id, {
        action,
        reason: rejectReasons[id] || undefined,
        safetyTier: tierOverrides[id],
      });
      await loadQueue(moderatorToken);
      onRefreshGlobal();
      onNotify(
        lang === 'id'
          ? `Status kampanye diperbarui (${action}).`
          : `Campaign moderation recorded (${action}).`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Moderation failed');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleModerateSite = async (id: string, action: 'verify' | 'suspend') => {
    if (!moderatorToken) return;
    setActionBusyId(id);
    try {
      await adsApi.moderateSite(moderatorToken, id, {
        action,
        safetyTier: tierOverrides[id],
      });
      await loadQueue(moderatorToken);
      onRefreshGlobal();
      onNotify(
        lang === 'id'
          ? `Status situs penerbit diperbarui (${action}).`
          : `Publisher site status updated (${action}).`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Site moderation failed');
    } finally {
      setActionBusyId(null);
    }
  };

  if (authLoading) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-12">
        <div className="max-w-md mx-auto h-56 rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] animate-pulse" />
      </div>
    );
  }

  if (!moderatorToken) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-12">
        <form
          onSubmit={handleAuthSubmit}
          className="max-w-md mx-auto rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5 text-slate-900 dark:text-white">
            <Lock className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h1 className="font-display text-lg font-bold">
              {needsFirstRunSetup ? t.moderator.gateSetupTitle : t.moderator.gateLoginTitle}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {needsFirstRunSetup ? t.moderator.gateSetupDesc : t.moderator.gateLoginDesc}
          </p>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {lang === 'id' ? 'Kata Sandi Moderator' : 'Moderator Passcode'}
            </span>
            <input
              type="password"
              required
              minLength={8}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={t.moderator.passcodePlaceholder}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>

          {authError && <p className="text-xs text-red-600 dark:text-red-400 font-medium">{authError}</p>}

          <button
            type="submit"
            disabled={submittingAuth}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            {needsFirstRunSetup ? t.moderator.setupSubmitBtn : t.moderator.loginSubmitBtn}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-7 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.moderator.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.moderator.subtitle}</p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <a
            href="https://vz.gay/legal/abuse"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#191E28] rounded-lg whitespace-nowrap"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>{t.moderator.escalateAbuseBtn}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#191E28] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{t.moderator.logoutBtn}</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171B24]">
        {(
          [
            { id: 'campaigns', label: `${t.moderator.tabCampaignQueue} (${pendingCampaigns.length})` },
            { id: 'sites', label: `${t.moderator.tabSiteQueue} (${allSites.length})` },
            { id: 'events', label: `${t.moderator.tabEventLog} (${events.length})` },
            { id: 'logs', label: `${t.moderator.tabAuditLog} (${logs.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md cursor-pointer whitespace-nowrap ${
              tab === item.id
                ? 'bg-white dark:bg-[#232938] text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Campaign Queue & All Campaigns */}
      {tab === 'campaigns' && (
        <div className="space-y-4">
          {pendingCampaigns.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {t.moderator.emptyQueue}
            </div>
          ) : (
            pendingCampaigns.map((c) => (
              <div
                key={c.id}
                className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {c.advertiserName} · {t.pricing[c.pricingModel]} · {t.formats[c.format]} ({c.size})
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      {c.creative.headline}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300">{c.creative.description}</p>
                    <div className="text-xs font-mono text-blue-600 dark:text-blue-400">
                      {c.creative.destinationUrl}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                    <select
                      value={tierOverrides[c.id] || c.safetyTier}
                      onChange={(e) =>
                        setTierOverrides((prev) => ({ ...prev, [c.id]: e.target.value as SafetyTier }))
                      }
                      aria-label="Safety tier override"
                      className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                    >
                      <option value="safe_edu">{t.safety.safe_edu.label}</option>
                      <option value="general">{t.safety.general.label}</option>
                      <option value="adult_21">{t.safety.adult_21.label}</option>
                    </select>
                    <button
                      type="button"
                      disabled={actionBusyId === c.id}
                      onClick={() => handleModerateCampaign(c.id, 'approve')}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t.moderator.approveBtn}</span>
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200/70 dark:border-[#232732] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input
                    type="text"
                    value={rejectReasons[c.id] || ''}
                    onChange={(e) => setRejectReasons((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    placeholder={t.moderator.rejectReasonPlaceholder}
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={actionBusyId === c.id}
                    onClick={() => handleModerateCampaign(c.id, 'reject')}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/50 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>{t.moderator.rejectBtn}</span>
                  </button>
                </div>
              </div>
            ))
          )}

          {/* Active & Reviewed Inventory Table */}
          <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#232732] text-sm font-semibold text-slate-900 dark:text-white">
              {lang === 'id' ? 'Seluruh Inventori Kampanye' : 'All Network Campaigns'}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#232732] text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#101319]">
                    <th className="py-2.5 px-5">Campaign</th>
                    <th className="py-2.5 px-4">Safety Tier</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-[#232732]">
                  {allCampaigns.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 px-5 font-medium text-slate-900 dark:text-white">
                        {c.name} <span className="text-slate-400">· {c.advertiserName}</span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                        {t.safety[c.safetyTier].label}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-700 dark:text-slate-200">
                        {t.campaignStatus[c.status]}
                      </td>
                      <td className="py-2.5 px-5 text-right space-x-2 whitespace-nowrap">
                        {c.status !== 'active' && (
                          <button
                            type="button"
                            onClick={() => handleModerateCampaign(c.id, 'approve')}
                            className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                          >
                            {t.moderator.approveBtn}
                          </button>
                        )}
                        {c.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => handleModerateCampaign(c.id, 'pause')}
                            className="text-amber-700 dark:text-amber-400 font-semibold hover:underline cursor-pointer"
                          >
                            {t.advertiser.pauseBtn}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Publisher Sites Control */}
      {tab === 'sites' && (
        <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#101319]">
                  <th className="py-3 px-5">Domain</th>
                  <th className="py-3 px-4">Safety Tier</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#232732]">
                {allSites.map((site) => (
                  <tr key={site.id}>
                    <td className="py-3 px-5">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white">{site.domain}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{site.publisherName}</div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={tierOverrides[site.id] || site.safetyTier}
                        onChange={(e) =>
                          setTierOverrides((prev) => ({ ...prev, [site.id]: e.target.value as SafetyTier }))
                        }
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                      >
                        <option value="safe_edu">{t.safety.safe_edu.label}</option>
                        <option value="general">{t.safety.general.label}</option>
                        <option value="adult_21">{t.safety.adult_21.label}</option>
                      </select>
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
                    <td className="py-3 px-5 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={actionBusyId === site.id}
                        onClick={() => handleModerateSite(site.id, 'verify')}
                        className="px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        {t.moderator.verifySiteBtn}
                      </button>
                      {site.status !== 'suspended' && (
                        <button
                          type="button"
                          disabled={actionBusyId === site.id}
                          onClick={() => handleModerateSite(site.id, 'suspend')}
                          className="px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                        >
                          {t.moderator.suspendSiteBtn}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Live Traffic & Anti-Fraud Events */}
      {tab === 'events' && (
        <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#232732] text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#101319]">
                  <th className="py-3 px-5">Time</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Property · Unit</th>
                  <th className="py-3 px-4">Campaign</th>
                  <th className="py-3 px-5 text-right">Ledger</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#232732]">
                {events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 px-5 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatTimestamp(ev.createdAt, lang)}
                    </td>
                    <td className="py-2.5 px-4 font-medium whitespace-nowrap">
                      <span
                        className={
                          ev.eventType === 'blocked_invalid'
                            ? 'text-red-600 dark:text-red-400'
                            : ev.eventType === 'click'
                              ? 'text-blue-600 dark:text-blue-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        {ev.eventType}
                        {ev.reason ? ` (${ev.reason})` : ''}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700 dark:text-slate-300">
                      {ev.siteDomain} · {ev.unitId}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200">{ev.campaignName}</td>
                    <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                      {formatMoney(ev.costIdr, currency, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Audit Log */}
      {tab === 'logs' && (
        <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] divide-y divide-slate-200/70 dark:divide-[#232732]">
          {logs.map((entry) => (
            <div key={entry.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>
                    [{entry.action.toUpperCase()}] {entry.targetLabel}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300">{entry.reason}</p>
              </div>
              <div className="font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {entry.moderatorLabel} · {formatTimestamp(entry.createdAt, lang)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
