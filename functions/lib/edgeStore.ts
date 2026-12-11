import {
  IDR_PER_USD,
  PUBLISHER_SHARE_RATIO,
  type AdEventRecord,
  type AdFormat,
  type AdSize,
  type AdUnit,
  type Campaign,
  type CampaignStatus,
  type DailyMetricPoint,
  type ModerationLog,
  type NetworkOverviewResponse,
  type PayoutRequest,
  type PricingModel,
  type PublisherSite,
  type SafetyTier,
  type SiteVerificationStatus,
  type VerificationMethod,
} from '../../src/shared/adsTypes';
import { createInitialSeedData, type AdsStoreSnapshot } from '../../src/shared/seedData';
import {
  assertReadOnlyUserSelectSql,
  buildDualIdentityWhereClause,
  formatUserSummaryPayload,
  hasIdentityCandidates,
  matchesDualIdentity,
  pickLatestIsoTimestamp,
  type InternalUserSummaryResponse,
  type UserIdentityCandidates,
} from '../../src/shared/vzIdentity';
import type { CloudflareEnv, D1Database } from '../types';

export interface ClaimedModeratorRecord {
  saltHex: string;
  keyHex: string;
}

// Isolate-level fallback state initialized lazily on first request (Workers global scope safe)
let fallbackStoreCache: AdsStoreSnapshot | null = null;
const fallbackImpressions = new Set<string>();
const fallbackClickTimes = new Map<string, number>();
let fallbackModeratorHash: ClaimedModeratorRecord | null = null;

function getFallbackStore(): AdsStoreSnapshot {
  if (!fallbackStoreCache) {
    fallbackStoreCache = createInitialSeedData();
  }
  return fallbackStoreCache;
}

function safeJsonArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((v) => String(v));
  try {
    const parsed = JSON.parse(String(raw || '[]'));
    return Array.isArray(parsed) ? parsed.map((v) => String(v)) : [];
  } catch {
    return [];
  }
}

function mapSiteRow(row: Record<string, unknown>): PublisherSite {
  return {
    id: String(row.id),
    publisherId: String(row.publisher_id),
    publisherName: String(row.publisher_name),
    ownerSub: row.owner_sub ? String(row.owner_sub) : undefined,
    legacyAuth0Sub: row.legacy_auth0_sub ? String(row.legacy_auth0_sub) : undefined,
    ownerEmail: row.owner_email ? String(row.owner_email) : undefined,
    ownerVzMail: row.owner_vz_mail ? String(row.owner_vz_mail) : undefined,
    domain: String(row.domain),
    ecosystemRepo: row.ecosystem_repo ? String(row.ecosystem_repo) : undefined,
    category: String(row.category || 'Web & Blog'),
    safetyTier: String(row.safety_tier) as SafetyTier,
    status: String(row.status) as SiteVerificationStatus,
    verificationMethod: String(row.verification_method || 'ads_txt') as VerificationMethod,
    verificationToken: String(row.verification_token),
    adsTxtLine: String(row.ads_txt_line),
    impressions: Number(row.impressions || 0),
    clicks: Number(row.clicks || 0),
    earningsIdr: Number(row.earnings_idr || 0),
    fillRatePct: String(row.status) === 'verified' ? 95.8 : 0,
    createdAt: String(row.created_at),
    verifiedAt: row.verified_at ? String(row.verified_at) : undefined,
  };
}

function mapUnitRow(row: Record<string, unknown>): AdUnit {
  return {
    id: String(row.id),
    siteId: String(row.site_id),
    siteDomain: String(row.site_domain),
    publisherId: String(row.publisher_id),
    ownerSub: row.owner_sub ? String(row.owner_sub) : undefined,
    legacyAuth0Sub: row.legacy_auth0_sub ? String(row.legacy_auth0_sub) : undefined,
    ownerEmail: row.owner_email ? String(row.owner_email) : undefined,
    ownerVzMail: row.owner_vz_mail ? String(row.owner_vz_mail) : undefined,
    name: String(row.name),
    format: String(row.format) as AdFormat,
    size: String(row.size) as AdSize,
    allowHouseBackfill: Number(row.allow_house_backfill ?? 1) === 1,
    status: String(row.status || 'active') as 'active' | 'paused',
    impressions: Number(row.impressions || 0),
    clicks: Number(row.clicks || 0),
    earningsIdr: Number(row.earnings_idr || 0),
    createdAt: String(row.created_at),
  };
}

function mapCampaignRow(row: Record<string, unknown>): Campaign {
  return {
    id: String(row.id),
    advertiserId: String(row.advertiser_id),
    advertiserName: String(row.advertiser_name),
    ownerSub: row.owner_sub ? String(row.owner_sub) : undefined,
    legacyAuth0Sub: row.legacy_auth0_sub ? String(row.legacy_auth0_sub) : undefined,
    ownerEmail: row.owner_email ? String(row.owner_email) : undefined,
    ownerVzMail: row.owner_vz_mail ? String(row.owner_vz_mail) : undefined,
    name: String(row.name),
    pricingModel: String(row.pricing_model) as PricingModel,
    format: String(row.format) as AdFormat,
    size: String(row.size) as AdSize,
    safetyTier: String(row.safety_tier) as SafetyTier,
    bidIdr: Number(row.bid_idr || 0),
    dailyBudgetIdr: Number(row.daily_budget_idr || 0),
    totalBudgetIdr: Number(row.total_budget_idr || 0),
    spentIdr: Number(row.spent_idr || 0),
    impressions: Number(row.impressions || 0),
    clicks: Number(row.clicks || 0),
    targetProperties: safeJsonArray(row.target_properties),
    status: String(row.status) as CampaignStatus,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : undefined,
    creative: {
      headline: String(row.creative_headline),
      description: String(row.creative_description),
      ctaLabel: String(row.creative_cta),
      sponsorName: String(row.creative_sponsor),
      destinationUrl: String(row.creative_destination_url),
      displayUrl: String(row.creative_display_url),
      accentHex: String(row.creative_accent_hex || '#2563EB'),
      keywords: safeJsonArray(row.creative_keywords),
    },
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at || row.created_at),
  };
}

function mapEventRow(row: Record<string, unknown>): AdEventRecord {
  return {
    id: String(row.id),
    eventType: String(row.event_type) as AdEventRecord['eventType'],
    campaignId: String(row.campaign_id),
    campaignName: String(row.campaign_name || row.campaign_id),
    siteId: String(row.site_id),
    siteDomain: String(row.site_domain || row.site_id),
    unitId: String(row.unit_id),
    format: String(row.format) as AdFormat,
    costIdr: Number(row.cost_idr || 0),
    publisherRevenueIdr: Number(row.publisher_revenue_idr || 0),
    platformFeeIdr: Number(row.platform_fee_idr || 0),
    reason: row.reason ? String(row.reason) : undefined,
    createdAt: String(row.created_at),
  };
}

function mapLogRow(row: Record<string, unknown>): ModerationLog {
  return {
    id: String(row.id),
    targetType: String(row.target_type) as 'campaign' | 'site',
    targetId: String(row.target_id),
    targetLabel: String(row.target_label),
    action: String(row.action) as ModerationLog['action'],
    reason: String(row.reason),
    moderatorLabel: String(row.moderator_label),
    createdAt: String(row.created_at),
  };
}

function mapPayoutRow(row: Record<string, unknown>): PayoutRequest {
  return {
    id: String(row.id),
    publisherId: String(row.publisher_id),
    publisherName: String(row.publisher_name),
    ownerSub: row.owner_sub ? String(row.owner_sub) : undefined,
    legacyAuth0Sub: row.legacy_auth0_sub ? String(row.legacy_auth0_sub) : undefined,
    ownerEmail: row.owner_email ? String(row.owner_email) : undefined,
    ownerVzMail: row.owner_vz_mail ? String(row.owner_vz_mail) : undefined,
    amountIdr: Number(row.amount_idr || 0),
    destinationChannel: String(row.destination_channel) as PayoutRequest['destinationChannel'],
    destinationAccount: String(row.destination_account),
    status: String(row.status) as PayoutRequest['status'],
    referenceCode: String(row.reference_code),
    createdAt: String(row.created_at),
  };
}

export class EdgeAdsRepository {
  private db?: D1Database;
  private env: CloudflareEnv;

  constructor(env: CloudflareEnv) {
    this.env = env;
    this.db = env.ADS_DB;
  }

  get storageMode(): 'cloudflare-d1' | 'seed-fallback' {
    return this.db ? 'cloudflare-d1' : 'seed-fallback';
  }

  async listSites(): Promise<PublisherSite[]> {
    if (!this.db) return getFallbackStore().sites;
    const { results } = await this.db
      .prepare(`SELECT * FROM publisher_sites ORDER BY created_at DESC`)
      .all<Record<string, unknown>>();
    return results.map(mapSiteRow);
  }

  async getSiteById(id: string): Promise<PublisherSite | null> {
    if (!this.db) return getFallbackStore().sites.find((s) => s.id === id) || null;
    const row = await this.db
      .prepare(`SELECT * FROM publisher_sites WHERE id = ? LIMIT 1`)
      .bind(id)
      .first<Record<string, unknown>>();
    return row ? mapSiteRow(row) : null;
  }

  async getSiteByDomain(domain: string): Promise<PublisherSite | null> {
    const clean = domain.toLowerCase();
    if (!this.db) return getFallbackStore().sites.find((s) => s.domain.toLowerCase() === clean) || null;
    const row = await this.db
      .prepare(`SELECT * FROM publisher_sites WHERE LOWER(domain) = ? LIMIT 1`)
      .bind(clean)
      .first<Record<string, unknown>>();
    return row ? mapSiteRow(row) : null;
  }

  async insertSite(site: PublisherSite): Promise<void> {
    if (!this.db) {
      getFallbackStore().sites.unshift(site);
      return;
    }
    await this.db
      .prepare(
        `INSERT INTO publisher_sites (
          id, publisher_id, publisher_name, owner_sub, legacy_auth0_sub, owner_email, owner_vz_mail,
          domain, ecosystem_repo, category, safety_tier, status, verification_method, verification_token,
          ads_txt_line, impressions, clicks, earnings_idr, created_at, verified_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        site.id,
        site.publisherId,
        site.publisherName,
        site.ownerSub || null,
        site.legacyAuth0Sub || null,
        site.ownerEmail || null,
        site.ownerVzMail || null,
        site.domain,
        site.ecosystemRepo || null,
        site.category,
        site.safetyTier,
        site.status,
        site.verificationMethod,
        site.verificationToken,
        site.adsTxtLine,
        site.impressions,
        site.clicks,
        site.earningsIdr,
        site.createdAt,
        site.verifiedAt || null,
      )
      .run();
  }

  async listSitesForIdentity(candidates: UserIdentityCandidates): Promise<PublisherSite[]> {
    if (!hasIdentityCandidates(candidates)) return [];
    if (!this.db) {
      return getFallbackStore().sites.filter((s) => matchesDualIdentity(s, candidates));
    }
    const where = buildDualIdentityWhereClause(candidates, 'publisher_id');
    const sql = `SELECT * FROM publisher_sites WHERE ${where.clause} ORDER BY created_at DESC`;
    assertReadOnlyUserSelectSql(sql, where.bindings);
    const { results } = await this.db
      .prepare(sql)
      .bind(...where.bindings)
      .all<Record<string, unknown>>();
    return results.map(mapSiteRow);
  }

  async updateSiteStatus(
    id: string,
    status: SiteVerificationStatus,
    safetyTier?: SafetyTier,
    verifiedAt?: string,
  ): Promise<PublisherSite | null> {
    if (!this.db) {
      const site = getFallbackStore().sites.find((s) => s.id === id);
      if (!site) return null;
      site.status = status;
      if (safetyTier) site.safetyTier = safetyTier;
      if (verifiedAt) {
        site.verifiedAt = verifiedAt;
        site.fillRatePct = site.fillRatePct || 95.0;
      }
      return site;
    }
    const current = await this.getSiteById(id);
    if (!current) return null;
    const nextTier = safetyTier || current.safetyTier;
    const nextVerified = verifiedAt || current.verifiedAt || null;
    await this.db
      .prepare(`UPDATE publisher_sites SET status = ?, safety_tier = ?, verified_at = ? WHERE id = ?`)
      .bind(status, nextTier, nextVerified, id)
      .run();
    return this.getSiteById(id);
  }

  async listUnits(): Promise<AdUnit[]> {
    if (!this.db) return getFallbackStore().units;
    const { results } = await this.db
      .prepare(`SELECT * FROM ad_units ORDER BY created_at DESC`)
      .all<Record<string, unknown>>();
    return results.map(mapUnitRow);
  }

  async getUnitById(id: string): Promise<AdUnit | null> {
    if (!this.db) return getFallbackStore().units.find((u) => u.id === id) || null;
    const row = await this.db
      .prepare(`SELECT * FROM ad_units WHERE id = ? LIMIT 1`)
      .bind(id)
      .first<Record<string, unknown>>();
    return row ? mapUnitRow(row) : null;
  }

  async insertUnit(unit: AdUnit): Promise<void> {
    if (!this.db) {
      getFallbackStore().units.unshift(unit);
      return;
    }
    await this.db
      .prepare(
        `INSERT INTO ad_units (
          id, site_id, site_domain, publisher_id, owner_sub, legacy_auth0_sub, owner_email, owner_vz_mail,
          name, format, size, allow_house_backfill, status, impressions, clicks, earnings_idr, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        unit.id,
        unit.siteId,
        unit.siteDomain,
        unit.publisherId,
        unit.ownerSub || null,
        unit.legacyAuth0Sub || null,
        unit.ownerEmail || null,
        unit.ownerVzMail || null,
        unit.name,
        unit.format,
        unit.size,
        unit.allowHouseBackfill ? 1 : 0,
        unit.status,
        unit.impressions,
        unit.clicks,
        unit.earningsIdr,
        unit.createdAt,
      )
      .run();
  }

  async listUnitsForIdentity(candidates: UserIdentityCandidates): Promise<AdUnit[]> {
    if (!hasIdentityCandidates(candidates)) return [];
    if (!this.db) {
      return getFallbackStore().units.filter((u) => matchesDualIdentity(u, candidates));
    }
    const where = buildDualIdentityWhereClause(candidates, 'publisher_id');
    const sql = `SELECT * FROM ad_units WHERE ${where.clause} ORDER BY created_at DESC`;
    assertReadOnlyUserSelectSql(sql, where.bindings);
    const { results } = await this.db
      .prepare(sql)
      .bind(...where.bindings)
      .all<Record<string, unknown>>();
    return results.map(mapUnitRow);
  }

  async listCampaigns(): Promise<Campaign[]> {
    if (!this.db) return getFallbackStore().campaigns;
    const { results } = await this.db
      .prepare(`SELECT * FROM campaigns ORDER BY created_at DESC`)
      .all<Record<string, unknown>>();
    return results.map(mapCampaignRow);
  }

  async listCampaignsForIdentity(candidates: UserIdentityCandidates): Promise<Campaign[]> {
    if (!hasIdentityCandidates(candidates)) return [];
    if (!this.db) {
      return getFallbackStore().campaigns.filter((c) => matchesDualIdentity(c, candidates));
    }
    const where = buildDualIdentityWhereClause(candidates, 'advertiser_id');
    const sql = `SELECT * FROM campaigns WHERE ${where.clause} ORDER BY created_at DESC`;
    assertReadOnlyUserSelectSql(sql, where.bindings);
    const { results } = await this.db
      .prepare(sql)
      .bind(...where.bindings)
      .all<Record<string, unknown>>();
    return results.map(mapCampaignRow);
  }

  async getCampaignById(id: string): Promise<Campaign | null> {
    if (!this.db) return getFallbackStore().campaigns.find((c) => c.id === id) || null;
    const row = await this.db
      .prepare(`SELECT * FROM campaigns WHERE id = ? LIMIT 1`)
      .bind(id)
      .first<Record<string, unknown>>();
    return row ? mapCampaignRow(row) : null;
  }

  async insertCampaign(c: Campaign): Promise<void> {
    if (!this.db) {
      getFallbackStore().campaigns.unshift(c);
      return;
    }
    await this.db
      .prepare(
        `INSERT INTO campaigns (
          id, advertiser_id, advertiser_name, owner_sub, legacy_auth0_sub, owner_email, owner_vz_mail,
          name, pricing_model, format, size, safety_tier, bid_idr, daily_budget_idr, total_budget_idr,
          spent_idr, impressions, clicks, target_properties, status, rejection_reason,
          creative_headline, creative_description, creative_cta, creative_sponsor,
          creative_destination_url, creative_display_url, creative_accent_hex, creative_keywords,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        c.id,
        c.advertiserId,
        c.advertiserName,
        c.ownerSub || null,
        c.legacyAuth0Sub || null,
        c.ownerEmail || null,
        c.ownerVzMail || null,
        c.name,
        c.pricingModel,
        c.format,
        c.size,
        c.safetyTier,
        c.bidIdr,
        c.dailyBudgetIdr,
        c.totalBudgetIdr,
        c.spentIdr,
        c.impressions,
        c.clicks,
        JSON.stringify(c.targetProperties),
        c.status,
        c.rejectionReason || null,
        c.creative.headline,
        c.creative.description,
        c.creative.ctaLabel,
        c.creative.sponsorName,
        c.creative.destinationUrl,
        c.creative.displayUrl,
        c.creative.accentHex,
        JSON.stringify(c.creative.keywords),
        c.createdAt,
        c.updatedAt,
      )
      .run();
  }

  async updateCampaign(
    id: string,
    patch: {
      status?: CampaignStatus;
      dailyBudgetIdr?: number;
      safetyTier?: SafetyTier;
      rejectionReason?: string | null;
      updatedAt: string;
    },
  ): Promise<Campaign | null> {
    if (!this.db) {
      const c = getFallbackStore().campaigns.find((item) => item.id === id);
      if (!c) return null;
      if (patch.status !== undefined) c.status = patch.status;
      if (patch.dailyBudgetIdr !== undefined) c.dailyBudgetIdr = patch.dailyBudgetIdr;
      if (patch.safetyTier !== undefined) c.safetyTier = patch.safetyTier;
      if (patch.rejectionReason !== undefined) c.rejectionReason = patch.rejectionReason || undefined;
      c.updatedAt = patch.updatedAt;
      return c;
    }
    const existing = await this.getCampaignById(id);
    if (!existing) return null;
    await this.db
      .prepare(
        `UPDATE campaigns
         SET status = ?, daily_budget_idr = ?, safety_tier = ?, rejection_reason = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        patch.status ?? existing.status,
        patch.dailyBudgetIdr ?? existing.dailyBudgetIdr,
        patch.safetyTier ?? existing.safetyTier,
        patch.rejectionReason !== undefined ? patch.rejectionReason : existing.rejectionReason || null,
        patch.updatedAt,
        id,
      )
      .run();
    return this.getCampaignById(id);
  }

  async checkAndMarkDuplicateEvent(
    eventType: 'impression' | 'click',
    requestId: string,
    campaignId: string,
    unitId: string,
    clientKey: string,
  ): Promise<string | null> {
    if (eventType === 'impression') {
      const key = `imp:${requestId}`;
      if (this.env.ADS_KV) {
        const exists = await this.env.ADS_KV.get(key, 'text');
        if (exists) return 'duplicate_impression_token';
        await this.env.ADS_KV.put(key, '1', { expirationTtl: 600 });
        return null;
      }
      if (fallbackImpressions.has(key)) return 'duplicate_impression_token';
      if (fallbackImpressions.size > 5000) fallbackImpressions.clear();
      fallbackImpressions.add(key);
      return null;
    }

    const clickKey = `clk:${campaignId}:${unitId}:${clientKey}`;
    if (this.env.ADS_KV) {
      const prev = await this.env.ADS_KV.get(clickKey, 'text');
      if (prev && Date.now() - Number(prev) < 3000) return 'rapid_duplicate_click';
      await this.env.ADS_KV.put(clickKey, String(Date.now()), { expirationTtl: 60 });
      return null;
    }
    const prevTs = fallbackClickTimes.get(clickKey) || 0;
    if (Date.now() - prevTs < 3000) return 'rapid_duplicate_click';
    if (fallbackClickTimes.size > 5000) fallbackClickTimes.clear();
    fallbackClickTimes.set(clickKey, Date.now());
    return null;
  }

  async recordAdEvent(
    record: AdEventRecord,
    applyCounters: boolean,
    exhaustedBudget: boolean,
  ): Promise<void> {
    if (!this.db) {
      const store = getFallbackStore();
      store.events.unshift(record);
      if (store.events.length > 200) store.events.length = 200;
      const latestDay = store.dailySeries[store.dailySeries.length - 1];
      if (!applyCounters) {
        if (latestDay && record.eventType === 'blocked_invalid') latestDay.blockedInvalid += 1;
        return;
      }
      const campaign = store.campaigns.find((c) => c.id === record.campaignId);
      const site = store.sites.find((s) => s.id === record.siteId);
      const unit = store.units.find((u) => u.id === record.unitId);
      if (campaign) {
        if (record.eventType === 'impression') campaign.impressions += 1;
        if (record.eventType === 'click') campaign.clicks += 1;
        campaign.spentIdr = Number((campaign.spentIdr + record.costIdr).toFixed(2));
        if (exhaustedBudget) campaign.status = 'budget_exhausted';
        campaign.updatedAt = record.createdAt;
      }
      if (site) {
        if (record.eventType === 'impression') site.impressions += 1;
        if (record.eventType === 'click') site.clicks += 1;
        site.earningsIdr = Number((site.earningsIdr + record.publisherRevenueIdr).toFixed(2));
      }
      if (unit) {
        if (record.eventType === 'impression') unit.impressions += 1;
        if (record.eventType === 'click') unit.clicks += 1;
        unit.earningsIdr = Number((unit.earningsIdr + record.publisherRevenueIdr).toFixed(2));
      }
      if (latestDay) {
        if (record.eventType === 'impression') latestDay.impressions += 1;
        if (record.eventType === 'click') latestDay.clicks += 1;
        latestDay.spendIdr = Number((latestDay.spendIdr + record.costIdr).toFixed(2));
        latestDay.publisherEarningsIdr = Number(
          (latestDay.publisherEarningsIdr + record.publisherRevenueIdr).toFixed(2),
        );
      }
      return;
    }

    await this.db
      .prepare(
        `INSERT INTO ad_events (
          id, event_type, campaign_id, site_id, unit_id, format,
          cost_idr, publisher_revenue_idr, platform_fee_idr, reason, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        record.id,
        record.eventType,
        record.campaignId,
        record.siteId,
        record.unitId,
        record.format,
        record.costIdr,
        record.publisherRevenueIdr,
        record.platformFeeIdr,
        record.reason || null,
        record.createdAt,
      )
      .run();

    if (!applyCounters) return;

    const impInc = record.eventType === 'impression' ? 1 : 0;
    const clkInc = record.eventType === 'click' ? 1 : 0;

    await this.db
      .prepare(
        `UPDATE campaigns
         SET impressions = impressions + ?, clicks = clicks + ?, spent_idr = spent_idr + ?,
             status = CASE WHEN ? = 1 THEN 'budget_exhausted' ELSE status END,
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(impInc, clkInc, record.costIdr, exhaustedBudget ? 1 : 0, record.createdAt, record.campaignId)
      .run();

    await this.db
      .prepare(
        `UPDATE publisher_sites
         SET impressions = impressions + ?, clicks = clicks + ?, earnings_idr = earnings_idr + ?
         WHERE id = ?`,
      )
      .bind(impInc, clkInc, record.publisherRevenueIdr, record.siteId)
      .run();

    await this.db
      .prepare(
        `UPDATE ad_units
         SET impressions = impressions + ?, clicks = clicks + ?, earnings_idr = earnings_idr + ?
         WHERE id = ?`,
      )
      .bind(impInc, clkInc, record.publisherRevenueIdr, record.unitId)
      .run();
  }

  async listRecentEvents(limit = 50): Promise<AdEventRecord[]> {
    if (!this.db) return getFallbackStore().events.slice(0, limit);
    const { results } = await this.db
      .prepare(
        `SELECT e.*, c.name AS campaign_name, s.domain AS site_domain
         FROM ad_events e
         LEFT JOIN campaigns c ON c.id = e.campaign_id
         LEFT JOIN publisher_sites s ON s.id = e.site_id
         ORDER BY e.created_at DESC
         LIMIT ?`,
      )
      .bind(limit)
      .all<Record<string, unknown>>();
    return results.map(mapEventRow);
  }

  async listModerationLogs(limit = 50): Promise<ModerationLog[]> {
    if (!this.db) return getFallbackStore().moderationLogs.slice(0, limit);
    const { results } = await this.db
      .prepare(`SELECT * FROM moderation_logs ORDER BY created_at DESC LIMIT ?`)
      .bind(limit)
      .all<Record<string, unknown>>();
    return results.map(mapLogRow);
  }

  async insertModerationLog(log: ModerationLog): Promise<void> {
    if (!this.db) {
      getFallbackStore().moderationLogs.unshift(log);
      return;
    }
    await this.db
      .prepare(
        `INSERT INTO moderation_logs (id, target_type, target_id, target_label, action, reason, moderator_label, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        log.id,
        log.targetType,
        log.targetId,
        log.targetLabel,
        log.action,
        log.reason,
        log.moderatorLabel,
        log.createdAt,
      )
      .run();
  }

  async listPayouts(): Promise<PayoutRequest[]> {
    if (!this.db) return getFallbackStore().payouts;
    const { results } = await this.db
      .prepare(`SELECT * FROM payouts ORDER BY created_at DESC`)
      .all<Record<string, unknown>>();
    return results.map(mapPayoutRow);
  }

  async listPayoutsForIdentity(candidates: UserIdentityCandidates): Promise<PayoutRequest[]> {
    if (!hasIdentityCandidates(candidates)) return [];
    if (!this.db) {
      return getFallbackStore().payouts.filter((p) => matchesDualIdentity(p, candidates));
    }
    const where = buildDualIdentityWhereClause(candidates, 'publisher_id');
    const sql = `SELECT * FROM payouts WHERE ${where.clause} ORDER BY created_at DESC`;
    assertReadOnlyUserSelectSql(sql, where.bindings);
    const { results } = await this.db
      .prepare(sql)
      .bind(...where.bindings)
      .all<Record<string, unknown>>();
    return results.map(mapPayoutRow);
  }

  async insertPayout(payout: PayoutRequest): Promise<void> {
    if (!this.db) {
      getFallbackStore().payouts.unshift(payout);
      return;
    }
    await this.db
      .prepare(
        `INSERT INTO payouts (
          id, publisher_id, publisher_name, owner_sub, legacy_auth0_sub, owner_email, owner_vz_mail,
          amount_idr, destination_channel, destination_account, status, reference_code, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        payout.id,
        payout.publisherId,
        payout.publisherName,
        payout.ownerSub || null,
        payout.legacyAuth0Sub || null,
        payout.ownerEmail || null,
        payout.ownerVzMail || null,
        payout.amountIdr,
        payout.destinationChannel,
        payout.destinationAccount,
        payout.status,
        payout.referenceCode,
        payout.createdAt,
      )
      .run();
  }

  /**
   * STRICTLY READ-ONLY cross-service summary for myaccount.vz.gay (vzdashboard).
   * Issues only parameterized SELECT queries scoped to the user's dual-identity candidates.
   */
  async getReadOnlyUserSummary(candidates: UserIdentityCandidates): Promise<InternalUserSummaryResponse> {
    if (!hasIdentityCandidates(candidates)) {
      return formatUserSummaryPayload({
        siteCount: 0,
        activeCampaignCount: 0,
        payoutCount: 0,
        lastActivityAt: null,
      });
    }

    if (!this.db) {
      const store = getFallbackStore();
      const userSites = store.sites.filter((s) => matchesDualIdentity(s, candidates));
      const userActiveCampaigns = store.campaigns.filter(
        (c) => c.status === 'active' && matchesDualIdentity(c, candidates),
      );
      const userPayouts = store.payouts.filter((p) => matchesDualIdentity(p, candidates));
      const lastActivityAt = pickLatestIsoTimestamp([
        ...userSites.map((s) => s.verifiedAt || s.createdAt),
        ...userActiveCampaigns.map((c) => c.updatedAt || c.createdAt),
        ...userPayouts.map((p) => p.createdAt),
      ]);
      return formatUserSummaryPayload({
        siteCount: userSites.length,
        activeCampaignCount: userActiveCampaigns.length,
        payoutCount: userPayouts.length,
        lastActivityAt,
      });
    }

    const siteWhere = buildDualIdentityWhereClause(candidates, 'publisher_id');
    const siteSql = `SELECT COUNT(*) AS cnt, MAX(COALESCE(verified_at, created_at)) AS last_at FROM publisher_sites WHERE ${siteWhere.clause}`;
    assertReadOnlyUserSelectSql(siteSql, siteWhere.bindings);

    const campaignWhere = buildDualIdentityWhereClause(candidates, 'advertiser_id');
    const campaignSql = `SELECT COUNT(*) AS cnt, MAX(COALESCE(updated_at, created_at)) AS last_at FROM campaigns WHERE status = 'active' AND ${campaignWhere.clause}`;
    assertReadOnlyUserSelectSql(campaignSql, campaignWhere.bindings);

    const payoutWhere = buildDualIdentityWhereClause(candidates, 'publisher_id');
    const payoutSql = `SELECT COUNT(*) AS cnt, MAX(created_at) AS last_at FROM payouts WHERE ${payoutWhere.clause}`;
    assertReadOnlyUserSelectSql(payoutSql, payoutWhere.bindings);

    const [siteRow, campaignRow, payoutRow] = await Promise.all([
      this.db
        .prepare(siteSql)
        .bind(...siteWhere.bindings)
        .first<{ cnt: number; last_at: string | null }>(),
      this.db
        .prepare(campaignSql)
        .bind(...campaignWhere.bindings)
        .first<{ cnt: number; last_at: string | null }>(),
      this.db
        .prepare(payoutSql)
        .bind(...payoutWhere.bindings)
        .first<{ cnt: number; last_at: string | null }>(),
    ]);

    const lastActivityAt = pickLatestIsoTimestamp([
      siteRow?.last_at,
      campaignRow?.last_at,
      payoutRow?.last_at,
    ]);

    return formatUserSummaryPayload({
      siteCount: Number(siteRow?.cnt || 0),
      activeCampaignCount: Number(campaignRow?.cnt || 0),
      payoutCount: Number(payoutRow?.cnt || 0),
      lastActivityAt,
    });
  }

  async getClaimedModeratorHash(): Promise<ClaimedModeratorRecord | null> {
    if (!this.db) {
      if (this.env.ADS_KV) {
        const stored = (await this.env.ADS_KV.get('moderator:passcode_hash', 'json')) as ClaimedModeratorRecord | null;
        if (stored?.saltHex && stored?.keyHex) return stored;
      }
      return fallbackModeratorHash;
    }
    try {
      const row = await this.db
        .prepare(`SELECT value FROM moderator_settings WHERE key = 'passcode_hash' LIMIT 1`)
        .first<{ value: string }>();
      if (!row?.value) return null;
      const parsed = JSON.parse(row.value) as ClaimedModeratorRecord;
      return parsed.saltHex && parsed.keyHex ? parsed : null;
    } catch {
      return fallbackModeratorHash;
    }
  }

  async saveClaimedModeratorHash(record: ClaimedModeratorRecord): Promise<void> {
    fallbackModeratorHash = record;
    if (this.env.ADS_KV) {
      await this.env.ADS_KV.put('moderator:passcode_hash', JSON.stringify(record));
    }
    if (this.db) {
      try {
        await this.db
          .prepare(`INSERT OR REPLACE INTO moderator_settings (key, value, updated_at) VALUES ('passcode_hash', ?, ?)`)
          .bind(JSON.stringify(record), new Date().toISOString())
          .run();
      } catch {
        // Table may not exist yet if user hasn't re-run latest schema.sql; KV/isolate fallback remains active
      }
    }
  }

  async computeOverview(): Promise<NetworkOverviewResponse> {
    const [sites, units, campaigns, recentEvents] = await Promise.all([
      this.listSites(),
      this.listUnits(),
      this.listCampaigns(),
      this.listRecentEvents(25),
    ]);

    const totalImpressions = sites.reduce((sum, s) => sum + s.impressions, 0);
    const totalClicks = sites.reduce((sum, s) => sum + s.clicks, 0);
    const totalSpendIdr = campaigns.reduce((sum, c) => sum + c.spentIdr, 0);
    const totalPublisherEarningsIdr = sites.reduce((sum, s) => sum + s.earningsIdr, 0);
    const platformRevenueIdr = Math.max(0, Math.round(totalSpendIdr - totalPublisherEarningsIdr));

    const dailySeries: DailyMetricPoint[] = getFallbackStore().dailySeries.map((pt) => ({ ...pt }));
    const blockedInvalidEvents =
      dailySeries.reduce((sum, d) => sum + d.blockedInvalid, 0) +
      recentEvents.filter((e) => e.eventType === 'blocked_invalid').length;

    return {
      exchangeRateIdrPerUsd: IDR_PER_USD,
      publisherShareRatio: PUBLISHER_SHARE_RATIO,
      totals: {
        impressions: totalImpressions,
        clicks: totalClicks,
        ctrPct: totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0,
        spendIdr: Math.round(totalSpendIdr),
        publisherEarningsIdr: Math.round(totalPublisherEarningsIdr),
        platformRevenueIdr,
        activeCampaigns: campaigns.filter((c) => c.status === 'active').length,
        pendingCampaigns: campaigns.filter((c) => c.status === 'pending_review').length,
        verifiedSites: sites.filter((s) => s.status === 'verified').length,
        pendingSites: sites.filter((s) => s.status === 'pending').length,
        activeUnits: units.filter((u) => u.status === 'active').length,
        blockedInvalidEvents,
      },
      dailySeries,
      recentEvents,
    };
  }
}
