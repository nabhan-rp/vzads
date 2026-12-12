export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success: boolean }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface KVNamespace {
  get(key: string, type?: 'text' | 'json'): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface R2ObjectBody {
  body: ReadableStream;
  httpEtag: string;
  writeHttpMetadata(headers: Headers): void;
}

export interface R2Bucket {
  get(key: string): Promise<R2ObjectBody | null>;
  put(key: string, value: ArrayBuffer | ReadableStream | string): Promise<void>;
}

export interface CfFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface CloudflareEnv {
  ADS_DB?: D1Database;
  ADS_KV?: KVNamespace;
  ADS_CREATIVES?: R2Bucket;
  VZACCOUNTS?: CfFetcher;
  SESSION_SECRET?: string;
  VZ_ADS_SIGNING_SECRET?: string;
  VZ_ADS_MODERATOR_PASSCODE?: string;
  INTERNAL_RPC_SECRET?: string;
  VZ_ACCOUNTS_ISSUER?: string;
  VZ_OIDC_CLIENT_ID?: string;
  VZ_OIDC_CLIENT_SECRET?: string;
  VZ_OIDC_REDIRECT_URI?: string;
  VZ_OIDC_SCOPE?: string;
  APP_DOMAIN?: string;
  ACCOUNT_DASHBOARD_URL?: string;
  METRICS_DASHBOARD_URL?: string;
  PAY_PORTAL_URL?: string;
}

export interface PagesContext {
  request: Request;
  env: CloudflareEnv;
  params: Record<string, string | string[]>;
  next: () => Promise<Response>;
}

export type PagesFunction = (context: PagesContext) => Promise<Response>;
