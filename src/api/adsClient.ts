import type {
  AdEventRecord,
  AdFormat,
  AdSize,
  AdUnit,
  Campaign,
  ModerationLog,
  NetworkOverviewResponse,
  PayoutRequest,
  PricingModel,
  PublisherSite,
  SafetyTier,
} from '../shared/adsTypes';

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function withScope(path: string, scope?: 'all' | 'mine'): string {
  return scope === 'mine' ? `${path}?scope=mine` : path;
}

export const adsApi = {
  getOverview: () => apiJson<NetworkOverviewResponse>('/api/v1/overview'),

  getCampaigns: (scope?: 'all' | 'mine') =>
    apiJson<{ campaigns: Campaign[] }>(withScope('/api/v1/campaigns', scope)),

  createCampaign: (payload: {
    name: string;
    advertiserName: string;
    pricingModel: PricingModel;
    format: AdFormat;
    size: AdSize;
    safetyTier: SafetyTier;
    bidIdr: number;
    dailyBudgetIdr: number;
    totalBudgetIdr: number;
    targetProperties: string[];
    creative: {
      headline: string;
      description: string;
      ctaLabel: string;
      sponsorName: string;
      destinationUrl: string;
      accentHex: string;
      keywords: string[];
    };
  }) => apiJson<{ campaign: Campaign }>('/api/v1/campaigns', { method: 'POST', body: JSON.stringify(payload) }),

  updateCampaign: (id: string, payload: { status?: 'active' | 'paused'; dailyBudgetIdr?: number }) =>
    apiJson<{ campaign: Campaign }>(`/api/v1/campaigns/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getSites: (scope?: 'all' | 'mine') =>
    apiJson<{ sites: PublisherSite[] }>(withScope('/api/v1/sites', scope)),

  createSite: (payload: {
    domain: string;
    publisherName: string;
    category: string;
    safetyTier: SafetyTier;
    verificationMethod: 'ads_txt' | 'meta_tag';
    ecosystemRepo?: string;
  }) => apiJson<{ site: PublisherSite }>('/api/v1/sites', { method: 'POST', body: JSON.stringify(payload) }),

  verifySite: (id: string, proofText?: string) =>
    apiJson<{ verified: boolean; site: PublisherSite }>(`/api/v1/sites/${encodeURIComponent(id)}/verify`, {
      method: 'POST',
      body: JSON.stringify({ proofText: proofText || '' }),
    }),

  getUnits: (scope?: 'all' | 'mine') =>
    apiJson<{ units: AdUnit[] }>(withScope('/api/v1/units', scope)),

  createUnit: (payload: {
    siteId: string;
    name: string;
    format: AdFormat;
    size: AdSize;
    allowHouseBackfill: boolean;
  }) => apiJson<{ unit: AdUnit }>('/api/v1/units', { method: 'POST', body: JSON.stringify(payload) }),

  getPayouts: (scope?: 'all' | 'mine') =>
    apiJson<{ payouts: PayoutRequest[]; minPayoutIdr: number }>(withScope('/api/v1/payouts', scope)),

  createPayout: (payload: {
    publisherId: string;
    amountIdr: number;
    destinationChannel: PayoutRequest['destinationChannel'];
    destinationAccount: string;
  }) => apiJson<{ payout: PayoutRequest }>('/api/v1/payouts', { method: 'POST', body: JSON.stringify(payload) }),

  recordEvent: (trackingToken: string, eventType: 'impression' | 'click') =>
    apiJson<{ accepted: boolean; blocked: boolean; reason?: string; event?: AdEventRecord }>('/api/v1/event', {
      method: 'POST',
      body: JSON.stringify({ trackingToken, eventType }),
    }),

  getModeratorAuthStatus: (token: string | null) =>
    apiJson<{
      authenticated: boolean;
      needsFirstRunSetup: boolean;
      envConfigured: boolean;
      moderatorLabel: string | null;
    }>('/api/v1/moderator/auth-status', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }),

  claimModeratorPasscode: (passcode: string) =>
    apiJson<{ authenticated: boolean; token: string; expiresAt: string; label: string }>('/api/v1/moderator/claim', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  loginModerator: (passcode: string) =>
    apiJson<{ authenticated: boolean; token: string; expiresAt: string; label: string }>('/api/v1/moderator/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  logoutModerator: (token: string) =>
    apiJson<{ authenticated: boolean }>('/api/v1/moderator/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }),

  getModerationQueue: (token: string) =>
    apiJson<{
      pendingCampaigns: Campaign[];
      allCampaigns: Campaign[];
      pendingSites: PublisherSite[];
      allSites: PublisherSite[];
      logs: ModerationLog[];
      events: AdEventRecord[];
    }>('/api/v1/moderation/queue', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  moderateCampaign: (
    token: string,
    id: string,
    payload: { action: 'approve' | 'reject' | 'pause'; reason?: string; safetyTier?: SafetyTier },
  ) =>
    apiJson<{ campaign: Campaign; log: ModerationLog }>(`/api/v1/moderation/campaigns/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    }),

  moderateSite: (
    token: string,
    id: string,
    payload: { action: 'verify' | 'suspend'; reason?: string; safetyTier?: SafetyTier },
  ) =>
    apiJson<{ site: PublisherSite; log: ModerationLog }>(`/api/v1/moderation/sites/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    }),
};
