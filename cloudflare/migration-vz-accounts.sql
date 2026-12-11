-- Migration: Dual-Identity Akun VZ (accounts.vz.gay) Columns for Existing vz_ads_db (D1)
-- Run once on existing production D1 databases:
--   npx wrangler d1 execute vz_ads_db --remote --file=./cloudflare/migration-vz-accounts.sql

ALTER TABLE publisher_sites ADD COLUMN owner_sub TEXT DEFAULT NULL;
ALTER TABLE publisher_sites ADD COLUMN legacy_auth0_sub TEXT DEFAULT NULL;
ALTER TABLE publisher_sites ADD COLUMN owner_email TEXT DEFAULT NULL;
ALTER TABLE publisher_sites ADD COLUMN owner_vz_mail TEXT DEFAULT NULL;

ALTER TABLE ad_units ADD COLUMN owner_sub TEXT DEFAULT NULL;
ALTER TABLE ad_units ADD COLUMN legacy_auth0_sub TEXT DEFAULT NULL;
ALTER TABLE ad_units ADD COLUMN owner_email TEXT DEFAULT NULL;
ALTER TABLE ad_units ADD COLUMN owner_vz_mail TEXT DEFAULT NULL;

ALTER TABLE campaigns ADD COLUMN owner_sub TEXT DEFAULT NULL;
ALTER TABLE campaigns ADD COLUMN legacy_auth0_sub TEXT DEFAULT NULL;
ALTER TABLE campaigns ADD COLUMN owner_email TEXT DEFAULT NULL;
ALTER TABLE campaigns ADD COLUMN owner_vz_mail TEXT DEFAULT NULL;

ALTER TABLE payouts ADD COLUMN owner_sub TEXT DEFAULT NULL;
ALTER TABLE payouts ADD COLUMN legacy_auth0_sub TEXT DEFAULT NULL;
ALTER TABLE payouts ADD COLUMN owner_email TEXT DEFAULT NULL;
ALTER TABLE payouts ADD COLUMN owner_vz_mail TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_sites_owner_sub ON publisher_sites(owner_sub);
CREATE INDEX IF NOT EXISTS idx_sites_legacy_sub ON publisher_sites(legacy_auth0_sub);
CREATE INDEX IF NOT EXISTS idx_sites_owner_email ON publisher_sites(owner_email);
CREATE INDEX IF NOT EXISTS idx_sites_owner_vz_mail ON publisher_sites(owner_vz_mail);

CREATE INDEX IF NOT EXISTS idx_units_owner_sub ON ad_units(owner_sub);
CREATE INDEX IF NOT EXISTS idx_units_legacy_sub ON ad_units(legacy_auth0_sub);

CREATE INDEX IF NOT EXISTS idx_campaigns_owner_sub ON campaigns(owner_sub);
CREATE INDEX IF NOT EXISTS idx_campaigns_legacy_sub ON campaigns(legacy_auth0_sub);
CREATE INDEX IF NOT EXISTS idx_campaigns_owner_email ON campaigns(owner_email);
CREATE INDEX IF NOT EXISTS idx_campaigns_owner_vz_mail ON campaigns(owner_vz_mail);

CREATE INDEX IF NOT EXISTS idx_payouts_owner_sub ON payouts(owner_sub);
CREATE INDEX IF NOT EXISTS idx_payouts_legacy_sub ON payouts(legacy_auth0_sub);
CREATE INDEX IF NOT EXISTS idx_payouts_owner_email ON payouts(owner_email);
CREATE INDEX IF NOT EXISTS idx_payouts_owner_vz_mail ON payouts(owner_vz_mail);
