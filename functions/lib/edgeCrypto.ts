/**
 * Pure Web Crypto API helpers for Cloudflare Pages Functions (zero Node.js dependencies).
 * Includes AES-256-GCM authenticated cookie sealing, HMAC-SHA256 signing, PBKDF2 hashing,
 * and standardized VZ ecosystem secret resolution with fail-closed production guards.
 */

export function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

let ephemeralIsolateSecret: string | null = null;

function getEphemeralSecret(): string {
  if (!ephemeralIsolateSecret) {
    ephemeralIsolateSecret = randomHex(32);
  }
  return ephemeralIsolateSecret;
}

export function resolveSigningSecret(envSecret?: string): string {
  const trimmed = (envSecret || '').trim();
  if (trimmed.length >= 16) return trimmed;
  return getEphemeralSecret();
}

export function isLocalOrPreviewHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '[::1]' ||
    h.endsWith('.run.app') ||
    h.endsWith('.ai.studio') ||
    h.endsWith('.pages.dev')
  );
}

export interface SessionSecretEnvLike {
  SESSION_SECRET?: string;
  VZ_ADS_SIGNING_SECRET?: string;
  INTERNAL_RPC_SECRET?: string;
}

/**
 * Standardized VZ ecosystem secret fallback order:
 *   1. SESSION_SECRET (dedicated isolated session encryption key — optional)
 *   2. VZ_ADS_SIGNING_SECRET (service signing key — optional)
 *   3. INTERNAL_RPC_SECRET (standard ecosystem internal RPC secret)
 *
 * Fail-closed in production: returns `null` on non-local production hosts (e.g. ads.vz.gay)
 * when none of the secrets are configured so login/session never silently breaks across isolates.
 */
export function resolveSessionSecret(
  env: SessionSecretEnvLike,
  options?: { hostname?: string; allowEphemeralFallback?: boolean },
): { secret: string; source: 'SESSION_SECRET' | 'VZ_ADS_SIGNING_SECRET' | 'INTERNAL_RPC_SECRET' | 'ephemeral' } | null {
  const candidates: Array<{
    source: 'SESSION_SECRET' | 'VZ_ADS_SIGNING_SECRET' | 'INTERNAL_RPC_SECRET';
    value?: string;
  }> = [
    { source: 'SESSION_SECRET', value: env.SESSION_SECRET },
    { source: 'VZ_ADS_SIGNING_SECRET', value: env.VZ_ADS_SIGNING_SECRET },
    { source: 'INTERNAL_RPC_SECRET', value: env.INTERNAL_RPC_SECRET },
  ];

  for (const item of candidates) {
    const trimmed = (item.value || '').trim();
    if (trimmed.length >= 16) {
      return { secret: trimmed, source: item.source };
    }
  }

  const allowEphemeral =
    options?.allowEphemeralFallback ??
    (options?.hostname ? isLocalOrPreviewHostname(options.hostname) : false);

  if (allowEphemeral) {
    return { secret: getEphemeralSecret(), source: 'ephemeral' };
  }

  return null;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(encoded: string): Uint8Array {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (encoded.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function base64UrlToString(encoded: string): string {
  return new TextDecoder().decode(base64UrlToBytes(encoded));
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function deriveAesGcmKey(secret: string, usages: KeyUsage[]): Promise<CryptoKey> {
  const keyHash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`vzads-aes256gcm-v1:${secret}`));
  return crypto.subtle.importKey('raw', keyHash, { name: 'AES-GCM', length: 256 }, false, usages);
}

/**
 * Encrypts & authenticates a JSON payload with AES-256-GCM (96-bit random IV).
 * Output format: `v1.<iv_base64url>.<ciphertext_tag_base64url>`
 */
export async function sealAesGcmPayload(payload: Record<string, unknown>, secret: string): Promise<string> {
  const key = await deriveAesGcmKey(secret, ['encrypt']);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertextBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, plaintext);
  return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ciphertextBuf))}`;
}

/**
 * Decrypts & verifies an AES-256-GCM sealed payload and enforces `exp > Date.now()`.
 * Returns `null` on any tampering, wrong key, malformed token, or expiry.
 */
export async function openAesGcmPayload<T extends Record<string, unknown>>(
  token: string,
  secret: string,
): Promise<T | null> {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1' || !parts[1] || !parts[2]) return null;
  try {
    const iv = base64UrlToBytes(parts[1]);
    if (iv.byteLength !== 12) return null;
    const ciphertext = base64UrlToBytes(parts[2]);
    if (ciphertext.byteLength < 17) return null;
    const key = await deriveAesGcmKey(secret, ['decrypt']);
    const plaintextBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
    const parsed = JSON.parse(new TextDecoder().decode(plaintextBuf)) as T & { exp?: unknown };
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function signHmacToken(payload: Record<string, unknown>, secret: string): Promise<string> {
  const encoded = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded));
  const sig = bytesToBase64Url(new Uint8Array(sigBuf));
  return `${encoded}.${sig}`;
}

export async function verifyHmacToken<T extends Record<string, unknown>>(
  token: string,
  secret: string,
): Promise<T | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const expectedBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded));
  const expectedSig = bytesToBase64Url(new Uint8Array(expectedBuf));
  if (!constantTimeEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(base64UrlToString(encoded)) as T & { exp?: unknown };
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function hashPasscodePbkdf2(
  passcode: string,
  existingSaltHex?: string,
): Promise<{ saltHex: string; keyHex: string }> {
  const saltHex = existingSaltHex || randomHex(16);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passcode),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: new TextEncoder().encode(saltHex),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  const derivedBytes = new Uint8Array(derivedBits);
  let keyHex = '';
  for (let i = 0; i < derivedBytes.length; i += 1) {
    keyHex += derivedBytes[i].toString(16).padStart(2, '0');
  }
  return { saltHex, keyHex };
}

export async function verifyPasscodePbkdf2(
  passcode: string,
  saltHex: string,
  expectedKeyHex: string,
): Promise<boolean> {
  const computed = await hashPasscodePbkdf2(passcode, saltHex);
  return constantTimeEqual(computed.keyHex, expectedKeyHex);
}
