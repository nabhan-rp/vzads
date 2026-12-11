import { ArrowUpRight, Monitor, Moon, Sun } from 'lucide-react';
import { ADS_COPY } from '../data/adsI18n';
import type { AdsView } from '../hooks/useAdsRouter';
import type { ThemePreference } from '../hooks/useTheme';
import type { CurrencyCode, Language } from '../shared/adsTypes';

interface WorkspaceToolbarProps {
  view: AdsView;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  currency: CurrencyCode;
  onChangeCurrency: (currency: CurrencyCode) => void;
  theme: ThemePreference;
  onChangeTheme: (theme: ThemePreference) => void;
  authenticated?: boolean;
  dataScope?: 'all' | 'mine';
  onChangeDataScope?: (scope: 'all' | 'mine') => void;
}

export function WorkspaceToolbar({
  view,
  lang,
  onChangeLang,
  currency,
  onChangeCurrency,
  theme,
  onChangeTheme,
  authenticated = false,
  dataScope = 'all',
  onChangeDataScope,
}: WorkspaceToolbarProps) {
  const t = ADS_COPY[lang];
  const sectionLabel =
    view === 'overview'
      ? t.nav.overview
      : view === 'advertiser'
        ? t.nav.advertiser
        : view === 'publisher'
          ? t.nav.publisher
          : view === 'moderator'
            ? t.nav.moderator
            : t.nav.sdk;
  const showScopeToggle = authenticated && onChangeDataScope && (view === 'advertiser' || view === 'publisher');

  return (
    <div className="border-b border-slate-200/80 dark:border-[#232732] bg-white dark:bg-[#101319]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Contextual Breadcrumb */}
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <a
            href="https://vz.gay"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <span>vz.gay</span>
            <ArrowUpRight className="w-3 h-3" />
          </a>
          <span aria-hidden="true">/</span>
          <span className="font-medium text-slate-700 dark:text-slate-200">VZ Ads</span>
          <span aria-hidden="true">/</span>
          <span className="text-slate-900 dark:text-white font-semibold">{sectionLabel}</span>
        </div>

        {/* Utility Preference Controls (Workspace Level, NOT in TopBar) */}
        <div className="hidden sm:flex items-center gap-3">
          {showScopeToggle && (
            <div
              role="group"
              aria-label="Data Scope"
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#171B24] border border-slate-200/70 dark:border-[#232732]"
            >
              {(
                [
                  { id: 'all', label: t.auth.scopeAll },
                  { id: 'mine', label: t.auth.scopeMine },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeDataScope(opt.id)}
                  aria-pressed={dataScope === opt.id}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    dataScope === opt.id
                      ? 'bg-white dark:bg-[#232938] text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {/* Currency Switcher */}
          <div
            role="group"
            aria-label={t.controls.currencyLabel}
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#171B24] border border-slate-200/70 dark:border-[#232732]"
          >
            {(['IDR', 'USD'] as const).map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => onChangeCurrency(cur)}
                aria-pressed={currency === cur}
                className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  currency === cur
                    ? 'bg-white dark:bg-[#232938] text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cur}
              </button>
            ))}
          </div>

          {/* Language Switcher */}
          <div
            role="group"
            aria-label={t.controls.languageLabel}
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#171B24] border border-slate-200/70 dark:border-[#232732]"
          >
            {(['id', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeLang(code)}
                aria-pressed={lang === code}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  lang === code
                    ? 'bg-white dark:bg-[#232938] text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {code.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Theme Switcher */}
          <div
            role="group"
            aria-label="Theme"
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#171B24] border border-slate-200/70 dark:border-[#232732]"
          >
            {(
              [
                { id: 'system', icon: Monitor, title: t.controls.themeSystem },
                { id: 'light', icon: Sun, title: t.controls.themeLight },
                { id: 'dark', icon: Moon, title: t.controls.themeDark },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTheme(opt.id)}
                  aria-pressed={theme === opt.id}
                  title={opt.title}
                  className={`inline-flex items-center justify-center w-7 h-7 rounded-md transition-colors cursor-pointer ${
                    theme === opt.id
                      ? 'bg-white dark:bg-[#232938] text-slate-900 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
