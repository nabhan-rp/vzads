import { useState } from 'react';
import { Check, Copy, Play, ShieldCheck } from 'lucide-react';
import { ADS_COPY } from '../data/adsI18n';
import type { AdFormat, AdSize, Language, PublisherSite, SafetyTier } from '../shared/adsTypes';

interface SdkHubViewProps {
  lang: Language;
  sites: PublisherSite[];
}

interface EcosystemTargetBlueprint {
  domain: string;
  repo: string;
  unitId: string;
  publisherId: string;
  format: AdFormat;
  size: AdSize;
  safetyTier: SafetyTier;
  placementNote: { id: string; en: string };
}

const BLUEPRINTS: EcosystemTargetBlueprint[] = [
  {
    domain: 'vz.gay',
    repo: 'github.com/nabhan-rp/vz.gay',
    unitId: 'unit-vz-portal-banner',
    publisherId: 'pub-vz-core01',
    format: 'display_banner',
    size: '728x90',
    safetyTier: 'general',
    placementNote: {
      id: 'Pasang di bawah bilah pencarian beranda atau di antara kelompok direktori layanan.',
      en: 'Place below the home search bar or between service directory sections.',
    },
  },
  {
    domain: 'search.vz.gay',
    repo: 'github.com/nabhan-rp/vzsearch',
    unitId: 'unit-vz-search-top',
    publisherId: 'pub-vz-search',
    format: 'sponsored_search',
    size: 'fluid',
    safetyTier: 'general',
    placementNote: {
      id: 'Teruskan parameter query pencarian pengguna (q) agar hasil sponsor kontekstual selalu relevan.',
      en: 'Pass the user search query (q) so sponsored results stay contextually relevant.',
    },
  },
  {
    domain: 'go-blog.vz.gay',
    repo: 'github.com/nabhan-rp/goblog',
    unitId: 'unit-vz-blog-native',
    publisherId: 'pub-vz-goblog',
    format: 'native_feed',
    size: 'fluid',
    safetyTier: 'general',
    placementNote: {
      id: 'Sisipkan di tengah paragraf artikel dan akhir tulisan pada seluruh subdomain *.kaca.blog.',
      en: 'Insert mid-article and post-footer across go-blog.vz.gay and *.kaca.blog writer subdomains.',
    },
  },
  {
    domain: 'files.vz.gay',
    repo: 'github.com/nabhan-rp/vzfiles',
    unitId: 'unit-vz-files-rect',
    publisherId: 'pub-vz-files1',
    format: 'display_banner',
    size: '300x250',
    safetyTier: 'general',
    placementNote: {
      id: 'Tampilkan di sisi panel progres unggah atau halaman tunggu tautan unduhan sementara.',
      en: 'Display beside upload progress cards or temporary download wait pages.',
    },
  },
  {
    domain: 'links.vz.gay',
    repo: 'github.com/nabhan-rp/vzlinks',
    unitId: 'unit-vz-links-ribbon',
    publisherId: 'pub-vz-links1',
    format: 'utility_ribbon',
    size: '320x100',
    safetyTier: 'general',
    placementNote: {
      id: 'Pita kompak di bawah profil link-in-bio agar tidak mengganggu tombol tautan utama pengguna.',
      en: 'Compact footer ribbon on link-in-bio pages keeping primary creator links unobstructed.',
    },
  },
  {
    domain: 'desk.vz.gay',
    repo: 'github.com/nabhan-rp/vzdesk',
    unitId: 'unit-vz-desk-ribbon',
    publisherId: 'pub-vz-desk01',
    format: 'utility_ribbon',
    size: 'fluid',
    safetyTier: 'safe_edu',
    placementNote: {
      id: 'Khusus mode tampilan publik view.vz.gay & pub.vz.gay dengan filter ketat Safe Education.',
      en: 'Strictly for public view.vz.gay & pub.vz.gay viewers with Safe Education enforcement.',
    },
  },
  {
    domain: 'marimenulis.web.id',
    repo: 'github.com/nabhan-rp/marimenulis',
    unitId: 'unit-vz-edu-native',
    publisherId: 'pub-vz-edu001',
    format: 'native_feed',
    size: 'fluid',
    safetyTier: 'safe_edu',
    placementNote: {
      id: 'Kunci kategori safe_edu agar halaman literasi siswa & guru hanya memuat iklan edukatif.',
      en: 'Locked to safe_edu so student and teacher literacy pages only serve educational creatives.',
    },
  },
  {
    domain: '21zone.vz.gay',
    repo: 'github.com/nabhan-rp/21zone',
    unitId: 'unit-vz-21-banner',
    publisherId: 'pub-vz-21zone',
    format: 'display_banner',
    size: '728x90',
    safetyTier: 'adult_21',
    placementNote: {
      id: 'Hanya dimuat setelah verifikasi SSO + tanggal lahir 21+ lulus; iklan terisolasi penuh.',
      en: 'Mounted only after SSO + 21+ DOB gate succeeds; inventory strictly isolated.',
    },
  },
];

export function SdkHubView({ lang, sites }: SdkHubViewProps) {
  const t = ADS_COPY[lang];
  const [selectedDomain, setSelectedDomain] = useState(BLUEPRINTS[0].domain);
  const [codeTab, setCodeTab] = useState<'html' | 'react' | 'api' | 'adstxt'>('html');
  const [copied, setCopied] = useState(false);
  const [liveResponse, setLiveResponse] = useState<string | null>(null);
  const [testingApi, setTestingApi] = useState(false);

  const bp = BLUEPRINTS.find((b) => b.domain === selectedDomain) || BLUEPRINTS[0];
  const matchedSite = sites.find((s) => s.domain === bp.domain);
  const previewOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://ads.vz.gay';

  const htmlSnippet = `<!-- VZ Ads Universal Embed (${bp.domain}) -->
<div
  data-vz-ad-unit="${bp.unitId}"
  data-vz-site="${bp.domain}"
  data-vz-format="${bp.format}"
  data-vz-size="${bp.size}"${bp.format === 'sponsored_search' ? '\n  data-vz-query="cloud server"' : ''}
  data-vz-theme="auto"
  data-vz-lang="${lang}"
></div>
<script async src="https://ads.vz.gay/sdk/ads.js"></script>`;

  const reactSnippet = `import { VzAdSlot } from './sdk/VzAdSlot';

export function EcosystemAdPlacement() {
  return (
    <VzAdSlot
      apiBase="https://ads.vz.gay"
      unitId="${bp.unitId}"
      siteDomain="${bp.domain}"
      format="${bp.format}"
      size="${bp.size}"${bp.format === 'sponsored_search' ? '\n      query={searchQuery}' : ''}
      lang="${lang}"
    />
  );
}`;

  const apiSnippet = `// 1. Fetch eligible ad from Cloudflare edge auction
const res = await fetch(
  'https://ads.vz.gay/api/v1/serve?unitId=${bp.unitId}&siteDomain=${bp.domain}&format=${bp.format}&size=${bp.size}'
);
const { served, ad } = await res.json();

// 2. Record HMAC-signed impression or click event
if (served && ad) {
  await fetch('https://ads.vz.gay/api/v1/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      trackingToken: ad.trackingToken,
      eventType: 'impression', // or 'click'
    }),
  });
}`;

  const adsTxtSnippet = `# Place at https://${bp.domain}/ads.txt
ads.vz.gay, ${matchedSite?.publisherId || bp.publisherId}, DIRECT, f08c47fec0942fa0

<!-- Alternative <head> meta verification tag -->
<meta name="vz-ads-site-verification" content="${matchedSite?.verificationToken || 'vz-ads-verify-token'}" />`;

  const activeSnippet =
    codeTab === 'html'
      ? htmlSnippet
      : codeTab === 'react'
        ? reactSnippet
        : codeTab === 'api'
          ? apiSnippet
          : adsTxtSnippet;

  const handleCopy = () => {
    navigator.clipboard.writeText(activeSnippet).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleTestLiveServe = async () => {
    setTestingApi(true);
    try {
      const res = await fetch(
        `/api/v1/serve?unitId=${encodeURIComponent(bp.unitId)}&siteDomain=${encodeURIComponent(bp.domain)}&format=${encodeURIComponent(bp.format)}&size=${encodeURIComponent(bp.size)}`,
      );
      const data = await res.json();
      setLiveResponse(JSON.stringify(data, null, 2));
    } catch (err) {
      setLiveResponse(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setTestingApi(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-7 space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">{t.sdk.title}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 max-w-3xl">{t.sdk.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Sidebar: Ecosystem Repo Selector */}
        <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-4 space-y-2 self-start">
          <div className="px-2 pb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t.sdk.selectServiceLabel}
          </div>
          {BLUEPRINTS.map((item) => {
            const selected = item.domain === bp.domain;
            return (
              <button
                key={item.domain}
                type="button"
                onClick={() => {
                  setSelectedDomain(item.domain);
                  setLiveResponse(null);
                }}
                className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors cursor-pointer ${
                  selected
                    ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                    : 'hover:bg-slate-50 dark:hover:bg-[#171B24] text-slate-800 dark:text-slate-200'
                }`}
              >
                <div className="font-mono text-xs sm:text-sm font-semibold">{item.domain}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.formats[item.format]} · {t.safety[item.safetyTier].short}
                </div>
              </button>
            );
          })}
        </aside>

        {/* Right Workspace: Code Snippets & Live API Inspector */}
        <div className="lg:col-span-8 space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-[#232732]">
              <div>
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white">{bp.domain}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {bp.repo} · {bp.unitId} · {t.safety[bp.safetyTier].label}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer self-start sm:self-auto whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? t.sdk.copiedSnippet : t.sdk.copySnippet}</span>
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">{bp.placementNote[lang]}</p>

            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171B24]">
              {(
                [
                  { id: 'html', label: t.sdk.tabHtml },
                  { id: 'react', label: t.sdk.tabReact },
                  { id: 'api', label: t.sdk.tabApi },
                  { id: 'adstxt', label: t.sdk.tabAdsTxt },
                ] as const
              ).map((tabItem) => (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setCodeTab(tabItem.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    codeTab === tabItem.id
                      ? 'bg-white dark:bg-[#232938] text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tabItem.label}
                </button>
              ))}
            </div>

            <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed overflow-x-auto">
              {activeSnippet}
            </pre>

            {/* Active Endpoints & Live Inspector */}
            <div className="pt-3 border-t border-slate-200 dark:border-[#232732] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {t.sdk.liveEndpointTitle}: {previewOrigin}/sdk/ads.js
                </div>
                <button
                  type="button"
                  disabled={testingApi}
                  onClick={handleTestLiveServe}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#171B24] text-slate-800 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Uji Respons JSON /api/v1/serve' : 'Test Live /api/v1/serve JSON'}</span>
                </button>
              </div>

              {liveResponse && (
                <pre className="p-3.5 rounded-lg bg-slate-100 dark:bg-[#0B0D11] font-mono text-[11px] overflow-x-auto max-h-72 text-slate-800 dark:text-slate-200">
                  {liveResponse}
                </pre>
              )}
            </div>
          </div>

          {/* Content Safety Matrix */}
          <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5 space-y-3">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="font-display text-base font-semibold">{t.sdk.safetyMatrixTitle}</h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.sdk.safetyMatrixDesc}</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#232732] text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-4">{lang === 'id' ? 'Tier Properti Penerbit' : 'Publisher Property Tier'}</th>
                    <th className="py-2 px-3">Safe Education</th>
                    <th className="py-2 px-3">General Web</th>
                    <th className="py-2 px-3">Restricted 21+</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-[#232732]">
                  <tr>
                    <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-white">
                      safe_edu (marimenulis, desk, wiyataxlms)
                    </td>
                    <td className="py-2.5 px-3 text-emerald-700 dark:text-emerald-400 font-medium">Allowed</td>
                    <td className="py-2.5 px-3 text-red-600 dark:text-red-400">Blocked</td>
                    <td className="py-2.5 px-3 text-red-600 dark:text-red-400">Blocked</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-white">
                      general (vz.gay, search, go-blog, files, links)
                    </td>
                    <td className="py-2.5 px-3 text-emerald-700 dark:text-emerald-400 font-medium">Allowed</td>
                    <td className="py-2.5 px-3 text-emerald-700 dark:text-emerald-400 font-medium">Allowed</td>
                    <td className="py-2.5 px-3 text-red-600 dark:text-red-400">Blocked</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-white">
                      adult_21 (21zone.vz.gay)
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">Excluded</td>
                    <td className="py-2.5 px-3 text-emerald-700 dark:text-emerald-400 font-medium">Allowed</td>
                    <td className="py-2.5 px-3 text-emerald-700 dark:text-emerald-400 font-medium">Allowed</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
