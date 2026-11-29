import { IDR_PER_USD, type CurrencyCode, type Language } from '../shared/adsTypes';

export function formatMoney(amountIdr: number, currency: CurrencyCode, lang: Language): string {
  const safeVal = Number.isFinite(amountIdr) ? amountIdr : 0;
  if (currency === 'USD') {
    const usd = safeVal / IDR_PER_USD;
    return new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: usd < 10 ? 2 : 0,
      maximumFractionDigits: usd < 10 ? 2 : 2,
    }).format(usd);
  }
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(safeVal));
}

export function formatNumber(val: number, lang: Language): string {
  const safe = Number.isFinite(val) ? val : 0;
  return new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-US').format(Math.round(safe));
}

export function formatCtr(impressions: number, clicks: number): string {
  if (!impressions || impressions <= 0) return '0.00%';
  return `${((clicks / impressions) * 100).toFixed(2)}%`;
}

export function formatEcpm(impressions: number, earningsOrSpendIdr: number, currency: CurrencyCode, lang: Language): string {
  if (!impressions || impressions <= 0) return formatMoney(0, currency, lang);
  const ecpmIdr = (earningsOrSpendIdr / impressions) * 1000;
  return formatMoney(ecpmIdr, currency, lang);
}

export function formatTimestamp(iso: string, lang: Language): string {
  try {
    const date = new Date(iso);
    return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return iso;
  }
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (cell: string | number): string => {
    const text = String(cell ?? '');
    if (text.includes(',') || text.includes('"') || text.includes('\n')) {
      return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
  };
  const csvContent = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
