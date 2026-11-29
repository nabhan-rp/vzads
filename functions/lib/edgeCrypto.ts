/**
 * Pure Web Crypto API helpers for Cloudflare Pages Functions (zero Node.js dependencies).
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

export function resolveSigningSecret(envSecret?: string): string {
  const trimmed = (envSecret || '').trim();
  if (trimmed.length >= 16) return trimmed;
  if (!ephemeralIsolateSecret) {
    ephemeralIsolateSecret = randomHex(32);
  }
  return ephemeralIsolateSecret;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToString(encoded: string): string {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (encoded.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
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
