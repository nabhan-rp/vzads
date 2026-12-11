import { useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  CreditCard,
  LogIn,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Sun,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { ADS_COPY } from '../data/adsI18n';
import type { AdsRoute, AdsView } from '../hooks/useAdsRouter';
import type { ThemePreference } from '../hooks/useTheme';
import type { CurrencyCode, Language } from '../shared/adsTypes';
import type { VzAccountUser } from '../shared/vzIdentity';

interface AdsTopBarProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  theme: ThemePreference;
  onChangeTheme: (theme: ThemePreference) => void;
  currency: CurrencyCode;
  onChangeCurrency: (currency: CurrencyCode) => void;
  route: AdsRoute;
  onNavigate: (to: string) => void;
  authUser: VzAccountUser | null;
  authLoading: boolean;
  authBusy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function AdsTopBar({
  lang,
  onChangeLang,
  theme,
  onChangeTheme,
  currency,
  onChangeCurrency,
  route,
  onNavigate,
  authUser,
  authLoading,
  authBusy,
  onSignIn,
  onSignOut,
}: AdsTopBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const t = ADS_COPY[lang];

  useEffect(() => {
    setDrawerOpen(false);
    setMenuOpen(false);
  }, [route.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: globalThis.MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [drawerOpen]);

  const handleNav = (e: MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setDrawerOpen(false);
    onNavigate(path);
  };

  const navItems: { view: AdsView; path: string; label: string }[] = [
    { view: 'overview', path: '/', label: t.nav.overview },
    { view: 'advertiser', path: '/advertiser', label: t.nav.advertiser },
    { view: 'publisher', path: '/publisher', label: t.nav.publisher },
    { view: 'moderator', path: '/moderator', label: t.nav.moderator },
    { view: 'sdk', path: '/sdk', label: t.nav.sdk },
  ];

  const userDisplayName =
    authUser?.name ||
    (authUser?.preferredUsername ? `@${authUser.preferredUsername}` : null) ||
    authUser?.vzMail ||
    authUser?.primaryEmail ||
    'Akun VZ';

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-[#232732] bg-[#FAFAFA]/95 dark:bg-[#0B0D11]/95 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="/"
            onClick={(e) => handleNav(e, '/')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm"
          >
            ads.vz.gay
          </a>

          {/* Zone 2: 5 Concise Single-Line Navigation Links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            {navItems.map((item) => {
              const isActive = route.view === item.view;
              return (
                <a
                  key={item.path}
                  href={item.path}
                  onClick={(e) => handleNav(e, item.path)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`whitespace-nowrap shrink-0 transition-colors duration-150 underline-offset-8 ${
                    isActive
                      ? 'text-blue-600 dark:text-blue-400 font-semibold underline'
                      : 'hover:text-slate-900 dark:hover:text-white hover:underline'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Account Action + Mobile Drawer Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            {authUser ? (
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-900 dark:text-white bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#191E28] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <User className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="max-w-[140px] truncate">{userDisplayName}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-64 rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] shadow-lg py-2 z-50"
                  >
                    <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#232732]">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {userDisplayName}
                      </div>
                      {(authUser.vzMail || authUser.primaryEmail) && (
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {authUser.vzMail || authUser.primaryEmail}
                        </div>
                      )}
                    </div>

                    <div className="py-1">
                      <a
                        role="menuitem"
                        href="https://myaccount.vz.gay"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center justify-between gap-2 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#191E28]"
                      >
                        <span className="inline-flex items-center gap-2">
                          <CreditCard className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>{t.auth.billingMenu}</span>
                        </span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
                      </a>
                      <a
                        role="menuitem"
                        href="https://pay.vz.gay"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center justify-between gap-2 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#191E28]"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Wallet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>{t.auth.walletLink}</span>
                        </span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
                      </a>
                    </div>

                    <div className="pt-1 border-t border-slate-200 dark:border-[#232732]">
                      <button
                        type="button"
                        role="menuitem"
                        disabled={authBusy}
                        onClick={() => {
                          setMenuOpen(false);
                          onSignOut();
                        }}
                        className="w-full flex items-center gap-2 px-4 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-slate-50 dark:hover:bg-[#191E28] cursor-pointer disabled:opacity-50"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{t.auth.signOut}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                disabled={authLoading || authBusy}
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0B0D11]"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{authBusy ? t.auth.signingIn : t.auth.signIn}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setDrawerOpen((prev) => !prev)}
              aria-expanded={drawerOpen}
              aria-label={drawerOpen ? 'Close menu' : 'Open menu'}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
            >
              {drawerOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 md:hidden flex justify-end bg-black/55 backdrop-blur-xs"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="w-full max-w-[320px] h-full overflow-y-auto bg-white dark:bg-[#101319] border-l border-slate-200 dark:border-[#232732] p-5 flex flex-col justify-between gap-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-[#232732]">
                <span className="font-display text-lg font-bold text-slate-900 dark:text-white">ads.vz.gay</span>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close navigation"
                  className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="space-y-1">
                {navItems.map((item) => {
                  const isActive = route.view === item.view;
                  return (
                    <a
                      key={item.path}
                      href={item.path}
                      onClick={(e) => handleNav(e, item.path)}
                      className={`block px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 font-semibold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#181C26]'
                      }`}
                    >
                      {item.label}
                    </a>
                  );
                })}
              </nav>

              <div className="pt-4 border-t border-slate-200 dark:border-[#232732] space-y-2">
                <a
                  href="https://myaccount.vz.gay"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#171B24]"
                >
                  <span className="inline-flex items-center gap-2">
                    <CreditCard className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{t.auth.billingMenu}</span>
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
                <a
                  href="https://pay.vz.gay"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#171B24]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Wallet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{t.auth.walletLink}</span>
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-[#232732] space-y-4">
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    {t.controls.currencyLabel}
                  </div>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171B24]">
                    {(['IDR', 'USD'] as const).map((cur) => (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => onChangeCurrency(cur)}
                        className={`py-2 text-xs font-mono font-semibold rounded-md cursor-pointer ${
                          currency === cur
                            ? 'bg-white dark:bg-[#232938] text-slate-900 dark:text-white'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {cur}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    {t.controls.languageLabel}
                  </div>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171B24]">
                    {(['id', 'en'] as const).map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => onChangeLang(code)}
                        className={`py-2 text-xs font-semibold rounded-md cursor-pointer ${
                          lang === code
                            ? 'bg-white dark:bg-[#232938] text-slate-900 dark:text-white'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {code === 'id' ? 'Indonesia' : 'English'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171B24]">
                  {(
                    [
                      { id: 'system', icon: Monitor, label: t.controls.themeSystem },
                      { id: 'light', icon: Sun, label: t.controls.themeLight },
                      { id: 'dark', icon: Moon, label: t.controls.themeDark },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onChangeTheme(item.id)}
                        className={`inline-flex items-center justify-center gap-1 py-2 text-xs font-medium rounded-md cursor-pointer ${
                          theme === item.id
                            ? 'bg-white dark:bg-[#232938] text-slate-900 dark:text-white'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <a
              href="https://vz.gay"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 w-full py-2.5 px-4 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <span>{t.nav.backToPortal}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}
    </>
  );
}

