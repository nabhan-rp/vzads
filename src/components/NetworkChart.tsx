import { useState } from 'react';
import type { CurrencyCode, DailyMetricPoint, Language } from '../shared/adsTypes';
import { formatCtr, formatMoney, formatNumber } from '../utils/format';

interface NetworkChartProps {
  series: DailyMetricPoint[];
  currency: CurrencyCode;
  lang: Language;
}

export function NetworkChart({ series, currency, lang }: NetworkChartProps) {
  const [metric, setMetric] = useState<'impressions' | 'earnings' | 'clicks'>('impressions');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!series.length) {
    return null;
  }

  const values = series.map((d) =>
    metric === 'impressions' ? d.impressions : metric === 'clicks' ? d.clicks : d.publisherEarningsIdr,
  );
  const maxVal = Math.max(...values, 1);
  const activePoint = hoveredIdx !== null ? series[hoveredIdx] : series[series.length - 1];

  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-[#232732]">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Performa Jaringan 7 Hari Terakhir' : '7-Day Network Performance'}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {activePoint.label} · {formatNumber(activePoint.impressions, lang)}{' '}
            {lang === 'id' ? 'tayangan' : 'impressions'} · {formatNumber(activePoint.clicks, lang)}{' '}
            {lang === 'id' ? 'klik' : 'clicks'} ({formatCtr(activePoint.impressions, activePoint.clicks)}) ·{' '}
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
              {formatMoney(activePoint.publisherEarningsIdr, currency, lang)}
            </span>
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#171B24] self-start sm:self-auto">
          {(
            [
              { id: 'impressions', label: lang === 'id' ? 'Tayangan' : 'Impressions' },
              { id: 'clicks', label: lang === 'id' ? 'Klik' : 'Clicks' },
              { id: 'earnings', label: lang === 'id' ? 'Pendapatan' : 'Earnings' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMetric(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                metric === tab.id
                  ? 'bg-white dark:bg-[#232938] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-7 gap-2 sm:gap-4 items-end h-44 pt-4">
        {series.map((point, idx) => {
          const val = values[idx];
          const heightPct = Math.max(10, Math.round((val / maxVal) * 100));
          const isHighlighted = hoveredIdx === idx || (hoveredIdx === null && idx === series.length - 1);

          return (
            <button
              key={point.date}
              type="button"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(idx)}
              className="group flex flex-col items-center justify-end h-full gap-2 focus-visible:outline-none cursor-pointer"
            >
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 truncate max-w-full">
                {metric === 'earnings'
                  ? formatMoney(val, currency, lang)
                  : formatNumber(val, lang)}
              </span>
              <div className="w-full max-w-[44px] flex-1 flex items-end">
                <div
                  style={{ height: `${heightPct}%` }}
                  className={`w-full rounded-t-md transition-colors duration-150 ${
                    isHighlighted
                      ? 'bg-blue-600 dark:bg-blue-500'
                      : 'bg-slate-200 dark:bg-[#232A38] group-hover:bg-blue-500/70'
                  }`}
                />
              </div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {point.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
