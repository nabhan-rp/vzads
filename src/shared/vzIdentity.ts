/**
 * Shared Akun VZ Dual-Identity & Strictly Read-Only SQL Helpers
 * Compatible with both Cloudflare Workers/Pages Functions and Node.js Express.
 */

export interface OwnerIdentityFields {
  ownerSub?: string;
  legacyAuth0Sub?: string;
  ownerEmail?: string;
  ownerVzMail?: string;
}

export interface VzAccountUser {
  vzSub: string;
  legacyAuth0Sub?: string | null;
  primaryEmail?: string | null;
  vzMail?: string | null;
  preferredUsername?: string | null;
  name?: string | null;
  vzMailActivated?: boolean;
}

export interface UserIdentityCandidates {
  subs: string[];
  emails: string[];
}

export interface InternalUserSummaryHighlight {
  label: string;
  labelId: string;
  labelEn: string;
  value: string;
}

export interface InternalUserSummaryResponse {
  ok: true;
  serviceId: 'vzads';
  status: 'active';
  hasActivity: boolean;
  headline: string;
  summaryId: string;
  summaryEn: string;
  itemCount: number;
  lastActivityAt: string | null;
  highlights: InternalUserSummaryHighlight[];
}

export function buildUserIdentityCandidates(params: {
  vzSub?: string | null;
  legacyAuth0Sub?: string | null;
  primaryEmail?: string | null;
  vzMail?: string | null;
}): UserIdentityCandidates {
  const subs = Array.from(
    new Set(
      [params.vzSub, params.legacyAuth0Sub]
        .map((v) => String(v ?? '').trim())
        .filter(Boolean),
    ),
  );
  const emails = Array.from(
    new Set(
      [params.primaryEmail, params.vzMail]
        .map((v) => String(v ?? '').trim().toLowerCase())
        .filter(Boolean),
    ),
  );
  return { subs, emails };
}

export function hasIdentityCandidates(candidates: UserIdentityCandidates): boolean {
  return candidates.subs.length > 0 || candidates.emails.length > 0;
}

/**
 * Checks whether a record matches any dual-identity candidate
 * (`vzSub`, `legacyAuth0Sub`, `primaryEmail`, `vzMail`).
 */
export function matchesDualIdentity(
  record: OwnerIdentityFields & { publisherId?: string; advertiserId?: string },
  candidates: UserIdentityCandidates,
): boolean {
  if (!hasIdentityCandidates(candidates)) return false;

  const subSet = new Set(candidates.subs);
  const emailSet = new Set(candidates.emails);

  if (record.ownerSub && subSet.has(record.ownerSub.trim())) return true;
  if (record.legacyAuth0Sub && subSet.has(record.legacyAuth0Sub.trim())) return true;
  if (record.publisherId && subSet.has(record.publisherId.trim())) return true;
  if (record.advertiserId && subSet.has(record.advertiserId.trim())) return true;

  if (record.ownerEmail && emailSet.has(record.ownerEmail.trim().toLowerCase())) return true;
  if (record.ownerVzMail && emailSet.has(record.ownerVzMail.trim().toLowerCase())) return true;

  return false;
}

/**
 * Builds a strictly parameterized SQL WHERE fragment for dual-identity ownership lookup.
 * Only static allowlisted column names are emitted; all user identifiers are bound via `?`.
 */
export function buildDualIdentityWhereClause(
  candidates: UserIdentityCandidates,
  legacyIdColumn?: 'publisher_id' | 'advertiser_id',
): { clause: string; bindings: string[] } {
  const conditions: string[] = [];
  const bindings: string[] = [];

  if (candidates.subs.length > 0) {
    const subPlaceholders = candidates.subs.map(() => '?').join(', ');
    conditions.push(`owner_sub IN (${subPlaceholders})`);
    bindings.push(...candidates.subs);

    conditions.push(`legacy_auth0_sub IN (${subPlaceholders})`);
    bindings.push(...candidates.subs);

    if (legacyIdColumn) {
      conditions.push(`${legacyIdColumn} IN (${subPlaceholders})`);
      bindings.push(...candidates.subs);
    }
  }

  if (candidates.emails.length > 0) {
    const emailPlaceholders = candidates.emails.map(() => '?').join(', ');
    conditions.push(`LOWER(owner_email) IN (${emailPlaceholders})`);
    bindings.push(...candidates.emails);

    conditions.push(`LOWER(owner_vz_mail) IN (${emailPlaceholders})`);
    bindings.push(...candidates.emails);
  }

  if (conditions.length === 0) {
    return { clause: '1 = 0', bindings: [] };
  }

  return {
    clause: `(${conditions.join(' OR ')})`,
    bindings,
  };
}

/**
 * Strictly enforces that cross-service summary SQL is a single parameterized READ-ONLY SELECT
 * with a WHERE clause scoped to the user's identity bindings.
 */
export function assertReadOnlyUserSelectSql(sql: string, bindings: unknown[]): void {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  if (!/^SELECT\b/i.test(normalized)) {
    throw new Error('Only SELECT statements are permitted for read-only user summary queries.');
  }
  if (normalized.includes(';')) {
    throw new Error('Multi-statement SQL is prohibited.');
  }
  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|PRAGMA|VACUUM|REINDEX)\b/i.test(normalized)) {
    throw new Error('Mutating or administrative SQL keywords are prohibited.');
  }
  if (!/\bWHERE\b/i.test(normalized) || !normalized.includes('?') || bindings.length === 0) {
    throw new Error('Read-only user summary SQL must contain a parameterized WHERE clause.');
  }
}

export function pickLatestIsoTimestamp(values: Array<string | null | undefined>): string | null {
  let latestMs = -1;
  let latestIso: string | null = null;
  for (const raw of values) {
    if (!raw) continue;
    const ms = Date.parse(raw);
    if (Number.isFinite(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = new Date(ms).toISOString();
    }
  }
  return latestIso;
}

export function formatUserSummaryPayload(stats: {
  siteCount: number;
  activeCampaignCount: number;
  payoutCount: number;
  lastActivityAt: string | null;
}): InternalUserSummaryResponse {
  const siteCount = Math.max(0, Math.floor(stats.siteCount));
  const activeCampaignCount = Math.max(0, Math.floor(stats.activeCampaignCount));
  const payoutCount = Math.max(0, Math.floor(stats.payoutCount));
  const itemCount = siteCount + activeCampaignCount;
  const hasActivity = itemCount > 0 || payoutCount > 0;

  const headline = `${siteCount} situs penerbit & ${activeCampaignCount} kampanye aktif`;
  const summaryEn = `${siteCount} publisher ${siteCount === 1 ? 'site' : 'sites'} & ${activeCampaignCount} active ${activeCampaignCount === 1 ? 'campaign' : 'campaigns'}`;

  return {
    ok: true,
    serviceId: 'vzads',
    status: 'active',
    hasActivity,
    headline,
    summaryId: headline,
    summaryEn,
    itemCount,
    lastActivityAt: stats.lastActivityAt,
    highlights: [
      {
        label: 'Situs penerbit',
        labelId: 'Situs penerbit',
        labelEn: 'Publisher sites',
        value: String(siteCount),
      },
      {
        label: 'Kampanye iklan',
        labelId: 'Kampanye iklan',
        labelEn: 'Ad campaigns',
        value: String(activeCampaignCount),
      },
      {
        label: 'Riwayat pencairan',
        labelId: 'Riwayat pencairan',
        labelEn: 'Payout history',
        value: String(payoutCount),
      },
    ],
  };
}
