-- Cloudflare D1 Schema for VZ Ads (ads.vz.gay)
-- Database name: vz_ads_db

CREATE TABLE IF NOT EXISTS publisher_sites (
  id TEXT PRIMARY KEY,
  publisher_id TEXT NOT NULL,
  publisher_name TEXT NOT NULL,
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
  amount_idr INTEGER NOT NULL,
  destination_channel TEXT NOT NULL CHECK (destination_channel IN ('vz_pay', 'bank_transfer_idr', 'wise_usd')),
  destination_account TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'paid')) DEFAULT 'pending',
  reference_code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sites_domain ON publisher_sites(domain);
CREATE INDEX IF NOT EXISTS idx_units_site ON ad_units(site_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_active ON campaigns(status, safety_tier, format);
CREATE INDEX IF NOT EXISTS idx_events_created ON ad_events(created_at);
CREATE INDEX IF NOT EXISTS idx_payouts_publisher ON payouts(publisher_id);

-- Initial VZ Ecosystem Core Seed
INSERT OR IGNORE INTO publisher_sites (
  id, publisher_id, publisher_name, domain, ecosystem_repo, category, safety_tier, status, verification_method, verification_token, ads_txt_line, verified_at
) VALUES
  ('site-vz-portal', 'pub-vz-core01', 'VZ Core Portal', 'vz.gay', 'nabhan-rp/vz.gay', 'Ecosystem Portal', 'general', 'verified', 'ads_txt', 'vz-ads-verify-core01', 'ads.vz.gay, pub-vz-core01, DIRECT, f08c47fec0942fa0', CURRENT_TIMESTAMP),
  ('site-vz-search', 'pub-vz-search', 'VZ Search Engine', 'search.vz.gay', 'nabhan-rp/vzsearch', 'Web Search', 'general', 'verified', 'ads_txt', 'vz-ads-verify-search', 'ads.vz.gay, pub-vz-search, DIRECT, f08c47fec0942fa0', CURRENT_TIMESTAMP),
  ('site-vz-goblog', 'pub-vz-goblog', 'Go-Blog Publishing', 'go-blog.vz.gay', 'nabhan-rp/goblog', 'Blogs & Articles', 'general', 'verified', 'ads_txt', 'vz-ads-verify-goblog', 'ads.vz.gay, pub-vz-goblog, DIRECT, f08c47fec0942fa0', CURRENT_TIMESTAMP),
  ('site-marimenulis', 'pub-vz-edu001', 'Mari Menulis', 'marimenulis.web.id', 'nabhan-rp/marimenulis', 'Education & Literacy', 'safe_edu', 'verified', 'ads_txt', 'vz-ads-verify-edu001', 'ads.vz.gay, pub-vz-edu001, DIRECT, f08c47fec0942fa0', CURRENT_TIMESTAMP);
