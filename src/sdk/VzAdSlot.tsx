import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ShieldCheck } from 'lucide-react';
import { isValidHttpUrl, type AdFormat, type AdSize, type Language, type ServedAdPayload } from '../shared/adsTypes';

export interface VzAdSlotProps {
  apiBase?: string;
  unitId?: string;
  siteDomain: string;
  format: AdFormat;
  size?: AdSize;
  query?: string;
  lang?: Language;
  refreshKey?: number;
  onServed?: (ad: ServedAdPayload | null, meta?: { reason?: string }) => void;
  onEventRecorded?: (result: { eventType: 'impression' | 'click'; accepted: boolean; blocked: boolean; reason?: string }) => void;
}

/**
 * Production-ready VZ Ads React SDK Component (<VzAdSlot />).
 * Renders structured creative fields with safe React bindings (no raw HTML injection)
 * and sends HMAC-signed impression and click telemetry to /api/v1/event.
 */
export function VzAdSlot({
  apiBase = '',
  unitId,
  siteDomain,
  format,
  size = 'fluid',
  query = '',
  lang = 'id',
  refreshKey = 0,
  onServed,
  onEventRecorded,
}: VzAdSlotProps) {
  const [ad, setAd] = useState<ServedAdPayload | null>(null);
  const [statusReason, setStatusReason] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reportedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setStatusReason(null);

    const params = new URLSearchParams();
    if (unitId) params.set('unitId', unitId);
    params.set('siteDomain', siteDomain);
    params.set('format', format);
    if (size) params.set('size', size);
    if (query.trim()) params.set('q', query.trim());

    fetch(`${apiBase}/api/v1/serve?${params.toString()}`, {
      method: 'GET',
      credentials: 'omit',
    })
      .then((res) => res.json())
      .then((data: { served?: boolean; reason?: string; ad?: ServedAdPayload | null }) => {
        if (cancelled) return;
        const servedAd = data.served && data.ad ? data.ad : null;
        setAd(servedAd);
        setStatusReason(servedAd ? null : data.reason || 'no_eligible_campaign');
        setLoading(false);
        onServed?.(servedAd, { reason: data.reason });
      })
      .catch(() => {
        if (cancelled) return;
        setAd(null);
        setStatusReason('network_error');
        setLoading(false);
        onServed?.(null, { reason: 'network_error' });
      });

    return () => {
      cancelled = true;
    };
  }, [apiBase, unitId, siteDomain, format, size, query, refreshKey]);

  // Fire verified impression once per served token
  useEffect(() => {
    if (!ad || reportedTokenRef.current === ad.trackingToken) return;
    reportedTokenRef.current = ad.trackingToken;

    fetch(`${apiBase}${ad.eventEndpoint || '/api/v1/event'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackingToken: ad.trackingToken, eventType: 'impression' }),
    })
      .then((r) => r.json())
      .then((data: { accepted?: boolean; blocked?: boolean; reason?: string }) => {
        onEventRecorded?.({
          eventType: 'impression',
          accepted: Boolean(data.accepted),
          blocked: Boolean(data.blocked),
          reason: data.reason,
        });
      })
      .catch(() => {});
  }, [ad, apiBase]);

  const handleCreativeClick = () => {
    if (!ad) return;
    fetch(`${apiBase}${ad.eventEndpoint || '/api/v1/event'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackingToken: ad.trackingToken, eventType: 'click' }),
    })
      .then((r) => r.json())
      .then((data: { accepted?: boolean; blocked?: boolean; reason?: string }) => {
        onEventRecorded?.({
          eventType: 'click',
          accepted: Boolean(data.accepted),
          blocked: Boolean(data.blocked),
          reason: data.reason,
        });
      })
      .catch(() => {});
  };

  if (loading) {
    return (
      <div className="w-full rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-4 animate-pulse">
        <div className="h-3 w-36 rounded bg-slate-200 dark:bg-[#232732]" />
        <div className="mt-3 h-4 w-3/4 rounded bg-slate-200 dark:bg-[#232732]" />
        <div className="mt-2 h-3 w-full rounded bg-slate-100 dark:bg-[#1A1F29]" />
      </div>
    );
  }

  if (!ad) {
    return (
      <div className="w-full rounded-xl border border-dashed border-slate-300 dark:border-[#2A303E] bg-slate-50 dark:bg-[#101319] p-4 text-xs text-slate-500 dark:text-slate-400">
        <div className="font-medium text-slate-700 dark:text-slate-200">
          {lang === 'id' ? 'Tidak ada iklan yang ditayangkan pada slot ini' : 'No ad served for this slot'}
        </div>
        <p className="mt-1">
          {statusReason === 'site_pending_verification'
            ? lang === 'id'
              ? `Properti ${siteDomain} masih menunggu verifikasi ads.txt/meta sebelum dapat menerima tayangan.`
              : `Property ${siteDomain} is still pending ads.txt/meta verification before serving ads.`
            : statusReason === 'site_suspended'
              ? lang === 'id'
                ? `Properti ${siteDomain} sedang ditangguhkan oleh moderator.`
                : `Property ${siteDomain} is currently suspended by a moderator.`
              : lang === 'id'
                ? 'Belum ada kampanye aktif yang lolos kriteria keamanan konten dan format properti ini.'
                : 'No active campaign matched this property safety tier and format.'}
        </p>
      </div>
    );
  }

  const safeHref = isValidHttpUrl(ad.creative.destinationUrl) ? ad.creative.destinationUrl : 'https://vz.gay';
  const safeAccent = /^#[0-9a-fA-F]{6}$/.test(ad.creative.accentHex) ? ad.creative.accentHex : '#2563EB';
  const disclosureText = ad.disclosure[lang] || ad.disclosure.en;

  if (format === 'utility_ribbon') {
    return (
      <aside
        aria-label={disclosureText}
        className="w-full rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-600 dark:text-slate-300">{disclosureText}</span>
            <span aria-hidden="true">·</span>
            <span>{ad.creative.sponsorName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{ad.creative.displayUrl}</span>
          </div>
          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white truncate">
            {ad.creative.headline}
          </p>
        </div>
        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={handleCreativeClick}
          style={{ backgroundColor: safeAccent }}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
        >
          <span>{ad.creative.ctaLabel}</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </a>
      </aside>
    );
  }

  if (format === 'sponsored_search') {
    return (
      <aside
        aria-label={disclosureText}
        className="w-full rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-4 space-y-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700 dark:text-slate-200">{disclosureText}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[11px]">{ad.creative.displayUrl}</span>
          </div>
          <a
            href={ad.reportUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="text-[11px] hover:underline"
          >
            ads.vz.gay
          </a>
        </div>
        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={handleCreativeClick}
          className="block font-display text-base font-semibold text-blue-600 dark:text-blue-400 hover:underline"
        >
          {ad.creative.headline}
        </a>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {ad.creative.description}
        </p>
      </aside>
    );
  }

  if (format === 'display_banner' && size === '728x90') {
    return (
      <aside
        aria-label={disclosureText}
        className="w-full rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-300">{disclosureText}</span>
            <span aria-hidden="true">·</span>
            <span>{ad.creative.sponsorName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{size}</span>
          </div>
          <h4 className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug">
            {ad.creative.headline}
          </h4>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2">
            {ad.creative.description}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer sponsored"
            onClick={handleCreativeClick}
            style={{ backgroundColor: safeAccent }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold text-white whitespace-nowrap transition-opacity hover:opacity-90"
          >
            <span>{ad.creative.ctaLabel}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </aside>
    );
  }

  // Native Feed Card & 300x250 Display Rectangle
  return (
    <aside
      aria-label={disclosureText}
      className="w-full rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-slate-400" />
          <span className="truncate">
            {disclosureText} · {ad.creative.sponsorName}
          </span>
        </div>
        <a
          href={ad.reportUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="text-[11px] hover:underline whitespace-nowrap shrink-0"
        >
          ads.vz.gay
        </a>
      </div>

      <div className="space-y-1.5">
        <h4 className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug">
          {ad.creative.headline}
        </h4>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {ad.creative.description}
        </p>
      </div>

      <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
          {ad.creative.displayUrl}
        </span>
        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={handleCreativeClick}
          style={{ backgroundColor: safeAccent }}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white whitespace-nowrap transition-opacity hover:opacity-90"
        >
          <span>{ad.creative.ctaLabel}</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </a>
      </div>
    </aside>
  );
}
