import type {
  AdFormat,
  CampaignStatus,
  Language,
  PricingModel,
  SafetyTier,
  SiteVerificationStatus,
} from '../shared/adsTypes';

export const ADS_COPY: Record<
  Language,
  {
    nav: {
      overview: string;
      advertiser: string;
      publisher: string;
      moderator: string;
      sdk: string;
      primaryCta: string;
      backToPortal: string;
    };
    controls: {
      themeSystem: string;
      themeLight: string;
      themeDark: string;
      currencyLabel: string;
      languageLabel: string;
    };
    auth: {
      signIn: string;
      signingIn: string;
      signOut: string;
      billingMenu: string;
      walletLink: string;
      accountDashboard: string;
      scopeAll: string;
      scopeMine: string;
      billingCardTitle: string;
      billingCardDescAdvertiser: string;
      billingCardDescPublisher: string;
      manageBillingBtn: string;
      openVzPayBtn: string;
      popupBlocked: string;
    };
    formats: Record<AdFormat, string>;
    pricing: Record<PricingModel, string>;
    safety: Record<SafetyTier, { label: string; short: string; desc: string }>;
    campaignStatus: Record<CampaignStatus, string>;
    siteStatus: Record<SiteVerificationStatus, string>;
    overview: {
      kicker: string;
      headline: string;
      subheadline: string;
      ctaAdvertiser: string;
      ctaPublisher: string;
      ctaSdk: string;
      kpiImpressions: string;
      kpiClicks: string;
      kpiPubEarnings: string;
      kpiVerifiedSites: string;
      chartTitle: string;
      chartSubtitle: string;
      sandboxTitle: string;
      sandboxSubtitle: string;
      sandboxSiteLabel: string;
      sandboxFormatLabel: string;
      sandboxQueryLabel: string;
      sandboxQueryPlaceholder: string;
      sandboxRefreshBtn: string;
      sandboxTestClickBtn: string;
      sandboxSafetyVerified: string;
      sandboxBlockedNote: string;
      ecosystemTitle: string;
      ecosystemSubtitle: string;
      revShareNote: string;
    };
    advertiser: {
      title: string;
      subtitle: string;
      newCampaignBtn: string;
      exportCsvBtn: string;
      searchPlaceholder: string;
      allStatuses: string;
      colCampaign: string;
      colModel: string;
      colSafety: string;
      colBudget: string;
      colPerf: string;
      colStatus: string;
      colAction: string;
      pauseBtn: string;
      resumeBtn: string;
      modalTitle: string;
      modalSubtitle: string;
      submitBtn: string;
      cancelBtn: string;
      emptyTitle: string;
      emptyDesc: string;
    };
    publisher: {
      title: string;
      subtitle: string;
      tabSites: string;
      tabUnits: string;
      tabPayouts: string;
      addSiteBtn: string;
      newUnitBtn: string;
      requestPayoutBtn: string;
      verifyBtn: string;
      embedBtn: string;
      availableBalance: string;
      totalEarned: string;
      activeUnits: string;
      avgFillRate: string;
      revShareLabel: string;
      payBridgeNote: string;
      adsTxtValidatorTitle: string;
      adsTxtValidatorPlaceholder: string;
      copyCode: string;
      copied: string;
    };
    moderator: {
      title: string;
      subtitle: string;
      gateSetupTitle: string;
      gateSetupDesc: string;
      gateLoginTitle: string;
      gateLoginDesc: string;
      passcodePlaceholder: string;
      setupSubmitBtn: string;
      loginSubmitBtn: string;
      logoutBtn: string;
      tabCampaignQueue: string;
      tabSiteQueue: string;
      tabEventLog: string;
      tabAuditLog: string;
      approveBtn: string;
      rejectBtn: string;
      verifySiteBtn: string;
      suspendSiteBtn: string;
      rejectReasonPlaceholder: string;
      escalateAbuseBtn: string;
      emptyQueue: string;
    };
    sdk: {
      title: string;
      subtitle: string;
      selectServiceLabel: string;
      tabHtml: string;
      tabReact: string;
      tabApi: string;
      tabAdsTxt: string;
      liveEndpointTitle: string;
      copySnippet: string;
      copiedSnippet: string;
      safetyMatrixTitle: string;
      safetyMatrixDesc: string;
    };
    footer: {
      rights: string;
      umbrellaNote: string;
      portalLink: string;
      accountLink: string;
      metricsLink: string;
      payLink: string;
      supportLink: string;
      abuseLink: string;
    };
  }
> = {
  id: {
    nav: {
      overview: 'Ringkasan',
      advertiser: 'Pengiklan',
      publisher: 'Penerbit',
      moderator: 'Moderator',
      sdk: 'SDK & Integrasi',
      primaryCta: 'Buka Konsol',
      backToPortal: 'Portal vz.gay',
    },
    controls: {
      themeSystem: 'Sistem',
      themeLight: 'Terang',
      themeDark: 'Gelap',
      currencyLabel: 'Mata Uang',
      languageLabel: 'Bahasa',
    },
    auth: {
      signIn: 'Masuk Akun VZ',
      signingIn: 'Menghubungkan...',
      signOut: 'Keluar',
      billingMenu: 'Profil Penagihan & VZ Pay',
      walletLink: 'Dompet VZ Pay (pay.vz.gay)',
      accountDashboard: 'Dasbor Akun VZ (myaccount.vz.gay)',
      scopeAll: 'Semua Ekosistem',
      scopeMine: 'Data Saya',
      billingCardTitle: 'Profil Penagihan & Pembayaran VZ Pay',
      billingCardDescAdvertiser:
        'Kelola metode pembayaran kampanye, riwayat faktur, dan saldo VZ Pay Anda di pusat Akun VZ.',
      billingCardDescPublisher:
        'Atur profil penerima pencairan, rekening tujuan, dan pantau mutasi VZ Pay langsung di pusat Akun VZ.',
      manageBillingBtn: 'Kelola di myaccount.vz.gay',
      openVzPayBtn: 'Buka pay.vz.gay',
      popupBlocked: 'Jendela masuk diblokir browser. Izinkan pop-up untuk masuk dengan Akun VZ.',
    },
    formats: {
      display_banner: 'Banner Display',
      native_feed: 'Kartu Native Feed',
      sponsored_search: 'Hasil Pencarian Sponsor',
      utility_ribbon: 'Pita Utilitas Ringkas',
    },
    pricing: {
      cpc: 'CPC (Per Klik)',
      cpm: 'CPM (Per 1.000 Tayang)',
      house_sponsor: 'House / Sponsor Ekosistem',
    },
    safety: {
      safe_edu: {
        label: 'Safe Education',
        short: 'Edukasi Aman',
        desc: 'Aman untuk situs pelajar, sekolah, literasi, dan ruang kerja VZ Desk.',
      },
      general: {
        label: 'General Web',
        short: 'Umum',
        desc: 'Cocok untuk portal umum, pencarian web, blog, dan utilitas harian.',
      },
      adult_21: {
        label: 'Restricted 21+',
        short: 'Khusus 21+',
        desc: 'Terisolasi mutlak hanya untuk properti terverifikasi usia 21+ (21zone.vz.gay).',
      },
    },
    campaignStatus: {
      pending_review: 'Menunggu Tinjauan',
      active: 'Aktif',
      paused: 'Dijeda',
      rejected: 'Ditolak',
      budget_exhausted: 'Anggaran Habis',
    },
    siteStatus: {
      pending: 'Menunggu Verifikasi',
      verified: 'Terverifikasi',
      suspended: 'Ditangguhkan',
    },
    overview: {
      kicker: 'Jaringan Periklanan & Monetisasi Ekosistem vz.gay',
      headline: 'Monetisasi properti web dan jalankan kampanye iklan kontekstual di seluruh ekosistem VZ.',
      subheadline:
        'Satu jaringan iklan ringan berbasis edge VZ untuk pengiklan, penerbit situs, dan moderator keamanan konten — lengkap dengan skrip ads.js, React SDK, verifikasi ads.txt, dan bagi hasil 75% untuk penerbit.',
      ctaAdvertiser: 'Kelola Kampanye Pengiklan',
      ctaPublisher: 'Monetisasi Situs Penerbit',
      ctaSdk: 'Lihat SDK & Integrasi',
      kpiImpressions: 'Total Tayangan',
      kpiClicks: 'Total Klik Terverifikasi',
      kpiPubEarnings: 'Pendapatan Penerbit (75%)',
      kpiVerifiedSites: 'Properti Terverifikasi',
      chartTitle: 'Performa Jaringan 7 Hari Terakhir',
      chartSubtitle: 'Tayangan, klik terverifikasi, dan bagi hasil penerbit secara real-time',
      sandboxTitle: 'Sandbox Lelang & Pratinjau Iklan Langsung',
      sandboxSubtitle:
        'Uji permintaan nyata ke /api/v1/serve, verifikasi isolasi kategori keamanan konten (termasuk 21+), dan rekam impresi/klik bertanda tangan HMAC secara langsung.',
      sandboxSiteLabel: 'Properti Penerbit Target',
      sandboxFormatLabel: 'Format Unit Iklan',
      sandboxQueryLabel: 'Kata Kunci Konteks / Pencarian',
      sandboxQueryPlaceholder: 'Contoh: server, sekolah, ai, kopi...',
      sandboxRefreshBtn: 'Jalankan Lelang Baru',
      sandboxTestClickBtn: 'Simulasikan Klik Terverifikasi',
      sandboxSafetyVerified: 'Filter keamanan konten aktif di server',
      sandboxBlockedNote: 'Klik berulang terlalu cepat (<3 dtk) otomatis ditahan pelindung anti-fraud.',
      ecosystemTitle: 'Terintegrasi dengan Properti Ekosistem VZ',
      ecosystemSubtitle: 'Inventori aktif dan pola penempatan standar across repositori nabhan-rp/*',
      revShareNote: 'Bagi hasil transparan: 75% Penerbit · 25% Operasional Jaringan · 0% Biaya House Backfill',
    },
    advertiser: {
      title: 'Konsol Pengiklan',
      subtitle: 'Buat kampanye CPC, CPM, atau House Sponsor dan pantau pembelanjaan lintas layanan VZ.',
      newCampaignBtn: 'Buat Kampanye',
      exportCsvBtn: 'Ekspor CSV',
      searchPlaceholder: 'Cari nama kampanye, pengiklan, atau domain...',
      allStatuses: 'Semua Status',
      colCampaign: 'Kampanye & Kreatif',
      colModel: 'Model & Format',
      colSafety: 'Keamanan',
      colBudget: 'Belanja / Anggaran',
      colPerf: 'Tayangan · Klik · CTR',
      colStatus: 'Status',
      colAction: 'Aksi',
      pauseBtn: 'Jeda',
      resumeBtn: 'Aktifkan',
      modalTitle: 'Buat Kampanye Iklan Baru',
      modalSubtitle: 'Kampanye baru masuk antrean tinjauan Moderator Jaringan sebelum tayang di lelang.',
      submitBtn: 'Kirim ke Tinjauan',
      cancelBtn: 'Batal',
      emptyTitle: 'Belum ada kampanye yang cocok',
      emptyDesc: 'Ubah filter pencarian atau buat kampanye pertama Anda untuk mulai beriklan di ekosistem VZ.',
    },
    publisher: {
      title: 'Konsol Penerbit (AdSense VZ)',
      subtitle: 'Daftarkan domain, verifikasi ads.txt, buat slot unit iklan, dan cairkan pendapatan ke VZ Pay.',
      tabSites: 'Situs & Verifikasi ads.txt',
      tabUnits: 'Unit Iklan & Embed',
      tabPayouts: 'Pendapatan & Pencairan',
      addSiteBtn: 'Daftarkan Situs',
      newUnitBtn: 'Buat Unit Iklan',
      requestPayoutBtn: 'Ajukan Pencairan',
      verifyBtn: 'Verifikasi Domain',
      embedBtn: 'Kode Embed',
      availableBalance: 'Saldo Siap Cair',
      totalEarned: 'Total Pendapatan Kotor (75%)',
      activeUnits: 'Unit Iklan Aktif',
      avgFillRate: 'Rata-rata Fill Rate',
      revShareLabel: 'Skema Bagi Hasil: 75% Penerbit',
      payBridgeNote: 'Pencairan terhubung dengan pay.vz.gay, transfer bank IDR, atau Wise USD (min. Rp 100.000).',
      adsTxtValidatorTitle: 'Tempel isi ads.txt atau tag <meta> Anda untuk pemeriksaan cepat (opsional)',
      adsTxtValidatorPlaceholder: 'ads.vz.gay, pub-vz-xxxx, DIRECT, f08c47fec0942fa0',
      copyCode: 'Salin Kode',
      copied: 'Tersalin',
    },
    moderator: {
      title: 'Konsol Moderator Jaringan',
      subtitle: 'Tinjau materi kampanye, verifikasi properti penerbit, dan pantau filter anti-fraud serta keamanan konten.',
      gateSetupTitle: 'Pengaturan Awal Akses Moderator',
      gateSetupDesc:
        'Belum ada kunci moderator di environment server. Tetapkan kata sandi moderator sementara (min. 8 karakter) untuk mengaktifkan sesi moderasi pada preview ini.',
      gateLoginTitle: 'Verifikasi Akses Moderator Jaringan',
      gateLoginDesc: 'Masukkan kata sandi moderator untuk meninjau kampanye, situs, dan log anti-fraud.',
      passcodePlaceholder: 'Masukkan kata sandi moderator (min. 8 karakter)',
      setupSubmitBtn: 'Tetapkan & Masuk Moderator',
      loginSubmitBtn: 'Buka Konsol Moderator',
      logoutBtn: 'Kunci Sesi',
      tabCampaignQueue: 'Antrean Kampanye',
      tabSiteQueue: 'Properti Penerbit',
      tabEventLog: 'Log Trafik & Anti-Fraud',
      tabAuditLog: 'Riwayat Keputusan',
      approveBtn: 'Setujui',
      rejectBtn: 'Tolak',
      verifySiteBtn: 'Verifikasi',
      suspendSiteBtn: 'Tangguhkan',
      rejectReasonPlaceholder: 'Tulis alasan kebijakan penolakan (min. 4 karakter)...',
      escalateAbuseBtn: 'Eskalasi ke support.vz.gay',
      emptyQueue: 'Tidak ada item yang menunggu tinjauan saat ini.',
    },
    sdk: {
      title: 'SDK Ekosistem & Panduan Integrasi',
      subtitle:
        'Salin kode embed siap pakai untuk seluruh layanan ekosistem vz.gay (repositori github.com/nabhan-rp/*) atau situs eksternal Anda.',
      selectServiceLabel: 'Pilih Target Layanan Ekosistem VZ',
      tabHtml: 'Universal ads.js (HTML)',
      tabReact: 'React SDK (<VzAdSlot />)',
      tabApi: 'REST JSON Delivery API',
      tabAdsTxt: 'File ads.txt & Meta',
      liveEndpointTitle: 'Endpoint Aktif Saat Ini',
      copySnippet: 'Salin Cuplikan',
      copiedSnippet: 'Berhasil Disalin',
      safetyMatrixTitle: 'Matriks Isolasi Keamanan Konten (Server-Enforced)',
      safetyMatrixDesc:
        'Keputusan kelayakan iklan selalu ditegakkan di server (/api/v1/serve), sehingga iklan 21+ tidak akan pernah muncul pada properti umum atau edukasi.',
    },
    footer: {
      rights: 'PT Galeri Langkah Bahagia Yuwana (galbay)',
      umbrellaNote: 'VZ Ads adalah layanan jaringan periklanan & monetisasi resmi di bawah ekosistem vz.gay.',
      portalLink: 'vz.gay',
      accountLink: 'myaccount.vz.gay',
      metricsLink: 'metrics.vz.gay',
      payLink: 'pay.vz.gay',
      supportLink: 'support.vz.gay',
      abuseLink: 'Lapor Pelanggaran Iklan',
    },
  },
  en: {
    nav: {
      overview: 'Overview',
      advertiser: 'Advertisers',
      publisher: 'Publishers',
      moderator: 'Moderator',
      sdk: 'SDK & Docs',
      primaryCta: 'Open Console',
      backToPortal: 'vz.gay Portal',
    },
    controls: {
      themeSystem: 'System',
      themeLight: 'Light',
      themeDark: 'Dark',
      currencyLabel: 'Currency',
      languageLabel: 'Language',
    },
    auth: {
      signIn: 'Sign in with VZ Account',
      signingIn: 'Connecting...',
      signOut: 'Sign out',
      billingMenu: 'Billing & VZ Pay Profile',
      walletLink: 'VZ Pay Wallet (pay.vz.gay)',
      accountDashboard: 'VZ Account Dashboard (myaccount.vz.gay)',
      scopeAll: 'All Ecosystem',
      scopeMine: 'My Data',
      billingCardTitle: 'VZ Pay Billing & Settlement Profile',
      billingCardDescAdvertiser:
        'Manage campaign payment methods, billing invoices, and your VZ Pay balance from your VZ Account.',
      billingCardDescPublisher:
        'Configure payout beneficiaries, bank/wallet destinations, and track VZ Pay settlements in your VZ Account.',
      manageBillingBtn: 'Manage at myaccount.vz.gay',
      openVzPayBtn: 'Open pay.vz.gay',
      popupBlocked: 'Sign-in popup was blocked by your browser. Allow popups to sign in with your VZ Account.',
    },
    formats: {
      display_banner: 'Display Banner',
      native_feed: 'Native Feed Card',
      sponsored_search: 'Sponsored Search',
      utility_ribbon: 'Compact Utility Ribbon',
    },
    pricing: {
      cpc: 'CPC (Cost Per Click)',
      cpm: 'CPM (Per 1,000 Impr.)',
      house_sponsor: 'House / Ecosystem Sponsor',
    },
    safety: {
      safe_edu: {
        label: 'Safe Education',
        short: 'Safe Edu',
        desc: 'Cleared for student portals, schools, literacy sites, and VZ Desk.',
      },
      general: {
        label: 'General Web',
        short: 'General',
        desc: 'Standard safe inventory for portals, search, blogs, and utilities.',
      },
      adult_21: {
        label: 'Restricted 21+',
        short: '21+ Only',
        desc: 'Strictly isolated to verified 21+ properties (21zone.vz.gay) only.',
      },
    },
    campaignStatus: {
      pending_review: 'Pending Review',
      active: 'Active',
      paused: 'Paused',
      rejected: 'Rejected',
      budget_exhausted: 'Budget Exhausted',
    },
    siteStatus: {
      pending: 'Pending Verification',
      verified: 'Verified',
      suspended: 'Suspended',
    },
    overview: {
      kicker: 'vz.gay Ecosystem Advertising & Publisher Monetization Network',
      headline: 'Monetize web properties and run contextual ad campaigns across the VZ ecosystem.',
      subheadline:
        'A lightweight VZ edge ad network built for advertisers, publishers, and safety moderators — complete with ads.js, React SDK, ads.txt verification, and 75% publisher revenue share.',
      ctaAdvertiser: 'Manage Campaigns',
      ctaPublisher: 'Monetize Your Site',
      ctaSdk: 'Explore SDK & Docs',
      kpiImpressions: 'Total Impressions',
      kpiClicks: 'Verified Clicks',
      kpiPubEarnings: 'Publisher Earnings (75%)',
      kpiVerifiedSites: 'Verified Properties',
      chartTitle: '7-Day Network Performance',
      chartSubtitle: 'Live impressions, verified clicks, and publisher revenue share',
      sandboxTitle: 'Live Ad Auction & Rendering Sandbox',
      sandboxSubtitle:
        'Test live requests against /api/v1/serve, inspect server-side safety tier isolation (including 21+), and record HMAC-signed impression and click events in real time.',
      sandboxSiteLabel: 'Target Publisher Property',
      sandboxFormatLabel: 'Ad Unit Format',
      sandboxQueryLabel: 'Context / Search Keywords',
      sandboxQueryPlaceholder: 'Try: server, school, ai, coffee...',
      sandboxRefreshBtn: 'Run New Auction',
      sandboxTestClickBtn: 'Simulate Verified Click',
      sandboxSafetyVerified: 'Server-side content safety gate active',
      sandboxBlockedNote: 'Repeated clicks under 3 seconds are automatically blocked by anti-fraud.',
      ecosystemTitle: 'Integrated Across VZ Ecosystem Properties',
      ecosystemSubtitle: 'Active inventory and standard ad placements across nabhan-rp/* repositories',
      revShareNote: 'Transparent split: 75% Publisher · 25% Network Operations · 0% Fee House Backfill',
    },
    advertiser: {
      title: 'Advertiser Console',
      subtitle: 'Launch CPC, CPM, or House Sponsor campaigns and track spend across VZ services.',
      newCampaignBtn: 'Create Campaign',
      exportCsvBtn: 'Export CSV',
      searchPlaceholder: 'Search campaign name, advertiser, or domain...',
      allStatuses: 'All Statuses',
      colCampaign: 'Campaign & Creative',
      colModel: 'Model & Format',
      colSafety: 'Safety',
      colBudget: 'Spend / Budget',
      colPerf: 'Impr. · Clicks · CTR',
      colStatus: 'Status',
      colAction: 'Action',
      pauseBtn: 'Pause',
      resumeBtn: 'Resume',
      modalTitle: 'Create New Ad Campaign',
      modalSubtitle: 'New campaigns enter the Network Moderator review queue before serving.',
      submitBtn: 'Submit for Review',
      cancelBtn: 'Cancel',
      emptyTitle: 'No matching campaigns found',
      emptyDesc: 'Adjust your filters or launch your first campaign across the VZ network.',
    },
    publisher: {
      title: 'Publisher Console (VZ AdSense)',
      subtitle: 'Register domains, verify ads.txt, create ad slots, and withdraw revenue via VZ Pay.',
      tabSites: 'Sites & ads.txt Verification',
      tabUnits: 'Ad Units & Embeds',
      tabPayouts: 'Earnings & Payouts',
      addSiteBtn: 'Register Site',
      newUnitBtn: 'Create Ad Unit',
      requestPayoutBtn: 'Request Payout',
      verifyBtn: 'Verify Domain',
      embedBtn: 'Embed Code',
      availableBalance: 'Available Balance',
      totalEarned: 'Total Publisher Share (75%)',
      activeUnits: 'Active Ad Units',
      avgFillRate: 'Average Fill Rate',
      revShareLabel: 'Revenue Share: 75% Publisher',
      payBridgeNote: 'Payouts route via pay.vz.gay, IDR bank transfer, or Wise USD (min. Rp 100,000).',
      adsTxtValidatorTitle: 'Paste your ads.txt or <meta> snippet for instant syntax validation (optional)',
      adsTxtValidatorPlaceholder: 'ads.vz.gay, pub-vz-xxxx, DIRECT, f08c47fec0942fa0',
      copyCode: 'Copy Code',
      copied: 'Copied',
    },
    moderator: {
      title: 'Network Moderator Console',
      subtitle: 'Approve ad creatives, verify publisher domains, and audit anti-fraud & content safety isolation.',
      gateSetupTitle: 'First-Run Moderator Setup',
      gateSetupDesc:
        'No server moderator passcode is configured yet. Set a temporary moderator passcode (min. 8 characters) to unlock moderation actions in this preview.',
      gateLoginTitle: 'Moderator Access Verification',
      gateLoginDesc: 'Enter the moderator passcode to review campaigns, sites, and anti-fraud logs.',
      passcodePlaceholder: 'Enter moderator passcode (min. 8 characters)',
      setupSubmitBtn: 'Claim & Enter Console',
      loginSubmitBtn: 'Unlock Moderator Console',
      logoutBtn: 'Lock Session',
      tabCampaignQueue: 'Campaign Queue',
      tabSiteQueue: 'Publisher Sites',
      tabEventLog: 'Traffic & Anti-Fraud',
      tabAuditLog: 'Audit Log',
      approveBtn: 'Approve',
      rejectBtn: 'Reject',
      verifySiteBtn: 'Verify',
      suspendSiteBtn: 'Suspend',
      rejectReasonPlaceholder: 'Enter policy rejection reason (min. 4 characters)...',
      escalateAbuseBtn: 'Escalate to support.vz.gay',
      emptyQueue: 'No pending items waiting for review right now.',
    },
    sdk: {
      title: 'Ecosystem SDK & Integration Hub',
      subtitle:
        'Copy production-ready embed snippets tailored for every vz.gay repository (github.com/nabhan-rp/*) or external publisher domain.',
      selectServiceLabel: 'Choose VZ Ecosystem Target Service',
      tabHtml: 'Universal ads.js (HTML)',
      tabReact: 'React SDK (<VzAdSlot />)',
      tabApi: 'REST JSON Delivery API',
      tabAdsTxt: 'ads.txt & Meta Tag',
      liveEndpointTitle: 'Active Preview Endpoints',
      copySnippet: 'Copy Snippet',
      copiedSnippet: 'Copied',
      safetyMatrixTitle: 'Content Safety Isolation Matrix (Server-Enforced)',
      safetyMatrixDesc:
        'Ad eligibility is always enforced server-side in /api/v1/serve so 21+ creatives can never serve on general or educational domains.',
    },
    footer: {
      rights: 'PT Galeri Langkah Bahagia Yuwana (galbay)',
      umbrellaNote: 'VZ Ads is the official advertising and publisher monetization network of the vz.gay ecosystem.',
      portalLink: 'vz.gay',
      accountLink: 'myaccount.vz.gay',
      metricsLink: 'metrics.vz.gay',
      payLink: 'pay.vz.gay',
      supportLink: 'support.vz.gay',
      abuseLink: 'Report Ad Abuse',
    },
  },
};
