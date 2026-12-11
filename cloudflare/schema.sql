-- Cloudflare D1 Schema for VZ Ads (ads.vz.gay / nabhan-rp/vzads)
-- Database name: vz_ads_db

CREATE TABLE IF NOT EXISTS publisher_sites (
  id TEXT PRIMARY KEY,
  publisher_id TEXT NOT NULL,
  publisher_name TEXT NOT NULL,
  owner_sub TEXT DEFAULT NULL,
  legacy_auth0_sub TEXT DEFAULT NULL,
  owner_email TEXT DEFAULT NULL COLLATE NOCASE,
  owner_vz_mail TEXT DEFAULT NULL COLLATE NOCASE,
  domain TEXT NOT NULL UNIQUE,
  ecosystem_repo TEXT DEFAULT NULL,
  category TEXT NOT NULL DEFAULT 'Web & Blog',
  safety_tier TEXT NOT NULL CHECK (safety_tier IN ('safe_edu', 'general', 'adult_21')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'verified', 'suspended')) DEFAULT 'pending',
  verification_method TEXT NOT NULL CHECK (verification_method IN ('ads_txt', 'meta_tag')) DEFAULT 'ads_txt',
  verification_token TEXT NOT NULL,
  ads_txt_line TEXT NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  earnings_idr REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  verified_at TEXT DEFAULT NULL
);

CREATE TABLE IF NOT EXISTS ad_units (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES publisher_sites(id) ON DELETE CASCADE,
  site_domain TEXT NOT NULL,
  publisher_id TEXT NOT NULL,
  owner_sub TEXT DEFAULT NULL,
  legacy_auth0_sub TEXT DEFAULT NULL,
  owner_email TEXT DEFAULT NULL COLLATE NOCASE,
  owner_vz_mail TEXT DEFAULT NULL COLLATE NOCASE,
  name TEXT NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('display_banner', 'native_feed', 'sponsored_search', 'utility_ribbon')),
  size TEXT NOT NULL CHECK (size IN ('728x90', '300x250', '320x100', '160x600', 'fluid')),
  allow_house_backfill INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK (status IN ('active', 'paused')) DEFAULT 'active',
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  earnings_idr REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  advertiser_id TEXT NOT NULL,
  advertiser_name TEXT NOT NULL,
  owner_sub TEXT DEFAULT NULL,
  legacy_auth0_sub TEXT DEFAULT NULL,
  owner_email TEXT DEFAULT NULL COLLATE NOCASE,
  owner_vz_mail TEXT DEFAULT NULL COLLATE NOCASE,
  name TEXT NOT NULL,
  pricing_model TEXT NOT NULL CHECK (pricing_model IN ('cpc', 'cpm', 'house_sponsor')),
  format TEXT NOT NULL CHECK (format IN ('display_banner', 'native_feed', 'sponsored_search', 'utility_ribbon')),
  size TEXT NOT NULL CHECK (size IN ('728x90', '300x250', '320x100', '160x600', 'fluid')),
  safety_tier TEXT NOT NULL CHECK (safety_tier IN ('safe_edu', 'general', 'adult_21')),
  bid_idr INTEGER NOT NULL DEFAULT 0,
  daily_budget_idr INTEGER NOT NULL DEFAULT 0,
  total_budget_idr INTEGER NOT NULL DEFAULT 0,
  spent_idr REAL NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  target_properties TEXT NOT NULL DEFAULT '["all"]',
  status TEXT NOT NULL CHECK (status IN ('pending_review', 'active', 'paused', 'rejected', 'budget_exhausted')) DEFAULT 'pending_review',
  rejection_reason TEXT DEFAULT NULL,
  creative_headline TEXT NOT NULL,
  creative_description TEXT NOT NULL,
  creative_cta TEXT NOT NULL,
  creative_sponsor TEXT NOT NULL,
  creative_destination_url TEXT NOT NULL,
  creative_display_url TEXT NOT NULL,
  creative_accent_hex TEXT NOT NULL DEFAULT '#2563EB',
  creative_keywords TEXT NOT NULL DEFAULT '[]',
  r2_asset_key TEXT DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ad_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL CHECK (event_type IN ('impression', 'click', 'blocked_invalid')),
  campaign_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  format TEXT NOT NULL,
  cost_idr REAL NOT NULL DEFAULT 0,
  publisher_revenue_idr REAL NOT NULL DEFAULT 0,
  platform_fee_idr REAL NOT NULL DEFAULT 0,
  reason TEXT DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS moderation_logs (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('campaign', 'site')),
  target_id TEXT NOT NULL,
  target_label TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('approved', 'rejected', 'suspended', 'verified')),
  reason TEXT NOT NULL,
  moderator_label TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payouts (
  id TEXT PRIMARY KEY,
  publisher_id TEXT NOT NULL,
  publisher_name TEXT NOT NULL,
  owner_sub TEXT DEFAULT NULL,
  legacy_auth0_sub TEXT DEFAULT NULL,
  owner_email TEXT DEFAULT NULL COLLATE NOCASE,
  owner_vz_mail TEXT DEFAULT NULL COLLATE NOCASE,
  amount_idr INTEGER NOT NULL,
  destination_channel TEXT NOT NULL CHECK (destination_channel IN ('vz_pay', 'bank_transfer_idr', 'wise_usd')),
  destination_account TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'paid')) DEFAULT 'pending',
  reference_code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS moderator_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sites_domain ON publisher_sites(domain);
CREATE INDEX IF NOT EXISTS idx_sites_owner_sub ON publisher_sites(owner_sub);
CREATE INDEX IF NOT EXISTS idx_sites_legacy_sub ON publisher_sites(legacy_auth0_sub);
CREATE INDEX IF NOT EXISTS idx_sites_owner_email ON publisher_sites(owner_email);
CREATE INDEX IF NOT EXISTS idx_sites_owner_vz_mail ON publisher_sites(owner_vz_mail);

CREATE INDEX IF NOT EXISTS idx_units_site ON ad_units(site_id);
CREATE INDEX IF NOT EXISTS idx_units_owner_sub ON ad_units(owner_sub);
CREATE INDEX IF NOT EXISTS idx_units_legacy_sub ON ad_units(legacy_auth0_sub);

CREATE INDEX IF NOT EXISTS idx_campaigns_active ON campaigns(status, safety_tier, format);
CREATE INDEX IF NOT EXISTS idx_campaigns_owner_sub ON campaigns(owner_sub);
CREATE INDEX IF NOT EXISTS idx_campaigns_legacy_sub ON campaigns(legacy_auth0_sub);
CREATE INDEX IF NOT EXISTS idx_campaigns_owner_email ON campaigns(owner_email);
CREATE INDEX IF NOT EXISTS idx_campaigns_owner_vz_mail ON campaigns(owner_vz_mail);

CREATE INDEX IF NOT EXISTS idx_events_created ON ad_events(created_at);

CREATE INDEX IF NOT EXISTS idx_payouts_publisher ON payouts(publisher_id);
CREATE INDEX IF NOT EXISTS idx_payouts_owner_sub ON payouts(owner_sub);
CREATE INDEX IF NOT EXISTS idx_payouts_legacy_sub ON payouts(legacy_auth0_sub);
CREATE INDEX IF NOT EXISTS idx_payouts_owner_email ON payouts(owner_email);
CREATE INDEX IF NOT EXISTS idx_payouts_owner_vz_mail ON payouts(owner_vz_mail);

-- Initial VZ Ecosystem Publisher Properties
INSERT OR IGNORE INTO publisher_sites (
  id, publisher_id, publisher_name, domain, ecosystem_repo, category, safety_tier, status, verification_method, verification_token, ads_txt_line, impressions, clicks, earnings_idr, verified_at
) VALUES
  ('site-vz-portal', 'pub-vz-core01', 'VZ Core Portal', 'vz.gay', 'nabhan-rp/vz.gay', 'Ecosystem Portal', 'general', 'verified', 'ads_txt', 'vz-ads-verify-core01-9f8a2b', 'ads.vz.gay, pub-vz-core01, DIRECT, f08c47fec0942fa0', 184200, 3890, 4185000, CURRENT_TIMESTAMP),
  ('site-vz-search', 'pub-vz-search', 'VZ Search Engine', 'search.vz.gay', 'nabhan-rp/vzsearch', 'Web Search', 'general', 'verified', 'ads_txt', 'vz-ads-verify-search-7c12d4', 'ads.vz.gay, pub-vz-search, DIRECT, f08c47fec0942fa0', 264800, 7940, 8920000, CURRENT_TIMESTAMP),
  ('site-vz-goblog', 'pub-vz-goblog', 'Go-Blog Publishing Network', 'go-blog.vz.gay', 'nabhan-rp/goblog', 'Blogs & Articles', 'general', 'verified', 'ads_txt', 'vz-ads-verify-goblog-4a7e19', 'ads.vz.gay, pub-vz-goblog, DIRECT, f08c47fec0942fa0', 142500, 2680, 2945000, CURRENT_TIMESTAMP),
  ('site-vz-files', 'pub-vz-files1', 'VZ Files Transfer', 'files.vz.gay', 'nabhan-rp/vzfiles', 'File Transfer Utility', 'general', 'verified', 'ads_txt', 'vz-ads-verify-files1-3e91c0', 'ads.vz.gay, pub-vz-files1, DIRECT, f08c47fec0942fa0', 98400, 1420, 1710000, CURRENT_TIMESTAMP),
  ('site-vz-links', 'pub-vz-links1', 'VZ Links Bio & Shortener', 'links.vz.gay', 'nabhan-rp/vzlinks', 'Link-in-Bio', 'general', 'verified', 'meta_tag', 'vz-ads-verify-links1-8b2f51', 'ads.vz.gay, pub-vz-links1, DIRECT, f08c47fec0942fa0', 76300, 1590, 1525000, CURRENT_TIMESTAMP),
  ('site-marimenulis', 'pub-vz-edu001', 'Mari Menulis Indonesia', 'marimenulis.web.id', 'nabhan-rp/marimenulis', 'Education & Literacy', 'safe_edu', 'verified', 'ads_txt', 'vz-ads-verify-edu001-6d4a90', 'ads.vz.gay, pub-vz-edu001, DIRECT, f08c47fec0942fa0', 58900, 1120, 1245000, CURRENT_TIMESTAMP),
  ('site-vz-desk', 'pub-vz-desk01', 'VZ Desk Public Viewer', 'desk.vz.gay', 'nabhan-rp/vzdesk', 'Productivity & UGC', 'safe_edu', 'verified', 'ads_txt', 'vz-ads-verify-desk01-2c8e73', 'ads.vz.gay, pub-vz-desk01, DIRECT, f08c47fec0942fa0', 67100, 940, 1090000, CURRENT_TIMESTAMP),
  ('site-vz-21zone', 'pub-vz-21zone', 'VZ 21+ Isolated Zone', '21zone.vz.gay', 'nabhan-rp/21zone', 'Age-Gated 21+ Directory', 'adult_21', 'verified', 'ads_txt', 'vz-ads-verify-21zone-9a0b44', 'ads.vz.gay, pub-vz-21zone, DIRECT, f08c47fec0942fa0', 31200, 820, 980000, CURRENT_TIMESTAMP);

-- Initial VZ Ad Units
INSERT OR IGNORE INTO ad_units (
  id, site_id, site_domain, publisher_id, name, format, size, allow_house_backfill, status, impressions, clicks, earnings_idr
) VALUES
  ('unit-vz-search-top', 'site-vz-search', 'search.vz.gay', 'pub-vz-search', 'Search Results Top Sponsored Slot', 'sponsored_search', 'fluid', 1, 'active', 264800, 7940, 8920000),
  ('unit-vz-portal-banner', 'site-vz-portal', 'vz.gay', 'pub-vz-core01', 'Portal Directory Leaderboard', 'display_banner', '728x90', 1, 'active', 184200, 3890, 4185000),
  ('unit-vz-blog-native', 'site-vz-goblog', 'go-blog.vz.gay', 'pub-vz-goblog', 'Go-Blog In-Article Native Card', 'native_feed', 'fluid', 1, 'active', 142500, 2680, 2945000),
  ('unit-vz-files-rect', 'site-vz-files', 'files.vz.gay', 'pub-vz-files1', 'Transfer Download Medium Rectangle', 'display_banner', '300x250', 1, 'active', 98400, 1420, 1710000),
  ('unit-vz-links-ribbon', 'site-vz-links', 'links.vz.gay', 'pub-vz-links1', 'Link-in-Bio Footer Compact Ribbon', 'utility_ribbon', '320x100', 1, 'active', 76300, 1590, 1525000),
  ('unit-vz-edu-native', 'site-marimenulis', 'marimenulis.web.id', 'pub-vz-edu001', 'Mari Menulis Literacy Feed Native', 'native_feed', 'fluid', 1, 'active', 58900, 1120, 1245000),
  ('unit-vz-desk-ribbon', 'site-vz-desk', 'desk.vz.gay', 'pub-vz-desk01', 'VZ Desk Public Viewer Utility Strip', 'utility_ribbon', 'fluid', 1, 'active', 67100, 940, 1090000),
  ('unit-vz-21-banner', 'site-vz-21zone', '21zone.vz.gay', 'pub-vz-21zone', '21Zone Age-Gated Isolated Banner', 'display_banner', '728x90', 0, 'active', 31200, 820, 980000);

-- Initial Seed Campaigns
INSERT OR IGNORE INTO campaigns (
  id, advertiser_id, advertiser_name, name, pricing_model, format, size, safety_tier,
  bid_idr, daily_budget_idr, total_budget_idr, spent_idr, impressions, clicks, target_properties, status,
  creative_headline, creative_description, creative_cta, creative_sponsor, creative_destination_url, creative_display_url, creative_accent_hex, creative_keywords
) VALUES
  ('cmp-jajanserver-vps', 'adv-jajanserver', 'JajanServer Cloud', 'JajanServer NVMe Cloud & Edge Hosting', 'cpc', 'display_banner', '728x90', 'general', 1450, 650000, 15000000, 8940000, 248000, 6165, '["all"]', 'active', 'Cloud VPS NVMe Indonesia & Singapura Mulai Rp 49rb/bln', 'Deploy aplikasi web, Cloudflare tunnel, dan toko online dengan uptime 99.95% bersama sponsor infrastruktur ekosistem VZ.', 'Lihat Paket Server', 'JajanServer', 'https://jajanserver.com', 'jajanserver.com/cloud-nvme', '#2563EB', '["server","vps","hosting","cloud","domain"]'),
  ('cmp-omnipost-search', 'adv-codeplace', 'VZ Codeplace Partners', 'OmniPost AI — Otomasi Penerbitan Multi-Kanal', 'cpc', 'sponsored_search', 'fluid', 'general', 1800, 800000, 18000000, 10260000, 196400, 5700, '["search.vz.gay","vz.gay","go-blog.vz.gay"]', 'active', 'OmniPost AI — Jadwalkan Konten Blog & Sosial Media Otomatis', 'Satu ruang kerja untuk riset topik, penulisan terstruktur, dan penerbitan serentak ke Go-Blog serta kanal sosial bisnis Anda.', 'Coba OmniPost AI', 'OmniPost AI', 'https://omnipostai.code.vz.gay', 'omnipostai.code.vz.gay', '#0F766E', '["ai","konten","blog","otomasi","seo"]'),
  ('cmp-wiyatax-lms', 'adv-wiyatax', 'Wiyatax EduTech', 'WiyataxLMS White-Label Sekolah & Kampus', 'cpm', 'native_feed', 'fluid', 'safe_edu', 22000, 400000, 9500000, 4720000, 214500, 3420, '["marimenulis.web.id","desk.vz.gay","go-blog.vz.gay","all"]', 'active', 'Portal Akademik, PPDB Online & Rapor Digital untuk Sekolah Modern', 'WiyataxLMS siap pakai untuk sekolah dan lembaga kursus dengan pilihan Self-Hosted maupun SaaS Cloud yang aman untuk siswa.', 'Buka Demo LMS', 'WiyataxLMS', 'https://wiyataxlms.code.vz.gay', 'wiyataxlms.code.vz.gay', '#1D4ED8', '["sekolah","lms","ppdb","edukasi","menulis"]'),
  ('cmp-vz-desk-house', 'adv-vz-house', 'VZ Ecosystem House Ads', 'VZ Desk — 17 Aplikasi Produktivitas Gratis Tanpa Install', 'house_sponsor', 'utility_ribbon', 'fluid', 'safe_edu', 0, 0, 0, 0, 94200, 1840, '["all"]', 'active', 'VZ Desk: Docs, Sheets, Presentations, Craft 3D & Flowcharts di Browser', 'Buka dokumen dan ekspor DOCX, XLSX, PPTX, PDF dengan akun SSO vz.gay tanpa biaya langganan bulanan.', 'Buka desk.vz.gay', 'VZ Ecosystem', 'https://desk.vz.gay', 'desk.vz.gay', '#2563EB', '["docs","sheets","office","pdf","desk"]'),
  ('cmp-21zone-exclusive', 'adv-21partner', 'Midnight Lounge Verified 21+', '21+ Verified Adult Community Showcase', 'cpm', 'display_banner', '728x90', 'adult_21', 28000, 300000, 5000000, 1306000, 46600, 910, '["21zone.vz.gay"]', 'active', 'Direktori Kreator & Komunitas Terverifikasi 21+ (Khusus Zona Dewasa)', 'Hanya ditayangkan pada properti berverifikasi usia 21+ dengan isolasi penuh dari seluruh layanan umum & edukasi VZ.', 'Masuk 21Zone', '21Zone Verified', 'https://21zone.vz.gay', '21zone.vz.gay', '#9333EA', '["21zone","adult"]');
