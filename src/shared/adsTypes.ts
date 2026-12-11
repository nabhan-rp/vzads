export type Language = 'id' | 'en';
export type CurrencyCode = 'IDR' | 'USD';

export type SafetyTier = 'safe_edu' | 'general' | 'adult_21';

export type AdFormat =
  | 'display_banner'
  | 'native_feed'
  | 'sponsored_search'
  | 'utility_ribbon';

export type AdSize = '728x90' | '300x250' | '320x100' | '160x600' | 'fluid';

export type PricingModel = 'cpc' | 'cpm' | 'house_sponsor';

export type CampaignStatus =
  | 'pending_review'
  | 'active'
  | 'paused'
  | 'rejected'
  | 'budget_exhausted';

export type SiteVerificationStatus = 'pending' | 'verified' | 'suspended';

export type VerificationMethod = 'ads_txt' | 'meta_tag';

export interface AdCreative {
  headline: string;
  description: string;
  ctaLabel: string;
  sponsorName: string;
  destinationUrl: string;
  displayUrl: string;
  accentHex: string;
  keywords: string[];
}

export interface Campaign {
  id: string;
  advertiserId: string;
  advertiserName: string;
  ownerSub?: string;
  legacyAuth0Sub?: string;
  ownerEmail?: string;
  ownerVzMail?: string;
  name: string;
  pricingModel: PricingModel;
  format: AdFormat;
  size: AdSize;
  safetyTier: SafetyTier;
  bidIdr: number; // IDR per click (CPC), per 1000 impressions (CPM), or 0 for house_sponsor
  dailyBudgetIdr: number;
  totalBudgetIdr: number;
  spentIdr: number;
  impressions: number;
  clicks: number;
  targetProperties: string[]; // e.g., ['all'] or ['search.vz.gay', 'go-blog.vz.gay']
  status: CampaignStatus;
  rejectionReason?: string;
  creative: AdCreative;
  createdAt: string;
  updatedAt: string;
}

export interface PublisherSite {
  id: string;
  publisherId: string; // pub-vz-xxxx
  publisherName: string;
  ownerSub?: string;
  legacyAuth0Sub?: string;
  ownerEmail?: string;
  ownerVzMail?: string;
  domain: string;
  ecosystemRepo?: string;
  category: string;
  safetyTier: SafetyTier;
  status: SiteVerificationStatus;
  verificationMethod: VerificationMethod;
  verificationToken: string;
  adsTxtLine: string;
  impressions: number;
  clicks: number;
  earningsIdr: number;
  fillRatePct: number;
  createdAt: string;
  verifiedAt?: string;
}

export interface AdUnit {
  id: string; // unit-vz-...
  siteId: string;
  siteDomain: string;
  publisherId: string;
  ownerSub?: string;
  legacyAuth0Sub?: string;
  ownerEmail?: string;
  ownerVzMail?: string;
  name: string;
  format: AdFormat;
  size: AdSize;
  allowHouseBackfill: boolean;
  status: 'active' | 'paused';
  impressions: number;
  clicks: number;
  earningsIdr: number;
  createdAt: string;
}

export interface AdEventRecord {
  id: string;
  eventType: 'impression' | 'click' | 'blocked_invalid';
  campaignId: string;
  campaignName: string;
  siteId: string;
  siteDomain: string;
  unitId: string;
  format: AdFormat;
  costIdr: number;
  publisherRevenueIdr: number;
  platformFeeIdr: number;
  reason?: string;
  createdAt: string;
}

export interface ModerationLog {
  id: string;
  targetType: 'campaign' | 'site';
  targetId: string;
  targetLabel: string;
  action: 'approved' | 'rejected' | 'suspended' | 'verified';
  reason: string;
  moderatorLabel: string;
  createdAt: string;
}

export interface PayoutRequest {
  id: string;
  publisherId: string;
  publisherName: string;
  ownerSub?: string;
  legacyAuth0Sub?: string;
  ownerEmail?: string;
  ownerVzMail?: string;
  amountIdr: number;
  destinationChannel: 'vz_pay' | 'bank_transfer_idr' | 'wise_usd';
  destinationAccount: string;
  status: 'pending' | 'processing' | 'paid';
  referenceCode: string;
  createdAt: string;
}

export interface DailyMetricPoint {
  date: string; // YYYY-MM-DD
  label: string;
  impressions: number;
  clicks: number;
  spendIdr: number;
  publisherEarningsIdr: number;
  blockedInvalid: number;
}

export interface ServedAdPayload {
  requestId: string;
  trackingToken: string;
  expiresAt: string;
  servedAt: string;
  isHouseBackfill: boolean;
  campaignId: string;
  siteId: string;
  siteDomain: string;
  unitId: string;
  format: AdFormat;
  size: AdSize;
  pricingModel: PricingModel;
  safetyTier: SafetyTier;
  creative: AdCreative;
  disclosure: {
    id: string;
    en: string;
  };
  eventEndpoint: string;
  reportUrl: string;
}

export interface NetworkOverviewResponse {
  exchangeRateIdrPerUsd: number;
  publisherShareRatio: number;
  totals: {
    impressions: number;
    clicks: number;
    ctrPct: number;
    spendIdr: number;
    publisherEarningsIdr: number;
    platformRevenueIdr: number;
    activeCampaigns: number;
    pendingCampaigns: number;
    verifiedSites: number;
    pendingSites: number;
    activeUnits: number;
    blockedInvalidEvents: number;
  };
  dailySeries: DailyMetricPoint[];
  recentEvents: AdEventRecord[];
}

export const IDR_PER_USD = 16200;
export const PUBLISHER_SHARE_RATIO = 0.75;
export const PLATFORM_FEE_RATIO = 0.25;
export const MIN_PAYOUT_IDR = 100000;

/**
 * Strict server-enforced content safety tier matching:
 * - safe_edu sites ONLY accept safe_edu campaigns.
 * - general sites accept safe_edu and general campaigns (NEVER adult_21).
 * - adult_21 sites accept adult_21 and general campaigns.
 */
export function isSafetyTierAllowed(siteTier: SafetyTier, campaignTier: SafetyTier): boolean {
  if (siteTier === 'safe_edu') {
    return campaignTier === 'safe_edu';
  }
  if (siteTier === 'general') {
    return campaignTier === 'safe_edu' || campaignTier === 'general';
  }
  // adult_21
  return campaignTier === 'adult_21' || campaignTier === 'general';
}

export function isValidHttpUrl(input: string): boolean {
  try {
    const parsed = new URL(input.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValidDomainName(input: string): boolean {
  const cleaned = input.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!cleaned || cleaned.length > 253) return false;
  if (cleaned === 'localhost' || cleaned.startsWith('127.') || cleaned.startsWith('10.') || cleaned.startsWith('192.168.')) {
    return false;
  }
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(cleaned);
}
