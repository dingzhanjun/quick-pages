/**
 * Signing shared by apps/web (Node) and apps/worker (Cloudflare). Uses only WebCrypto so it runs
 * in both. Every signature is bound to a `purpose` label, so a token minted for one use (say, a
 * preview link) can never be replayed as another (say, a password cookie).
 */

/** What Workers KV stores per published slug. Written by apps/web, read by apps/worker. */
export interface PageEntry {
  pageId: string;
  /** The approved deploy being served. */
  deployId: string;
  /** Epoch milliseconds; null for "until deleted". */
  expiresAt: number | null;
  /** Set when the owner protects the page with a password. */
  password: { hash: string; version: number } | null;
}

/** Signed into the preview cookie: lets one browser see a pending deploy at the real address. */
export interface PreviewGrant {
  slug: string;
  pageId: string;
  deployId: string;
}

/** Signed into the cookie set after a visitor enters a page's password. */
export interface PasswordGrant {
  slug: string;
  /** PageEntry.password.version at unlock time; changing the password invalidates old grants. */
  version: number;
}

type Purpose = "preview" | "password-grant";

const encoder = new TextEncoder();
const keyCache = new Map<string, Promise<CryptoKey>>();

function key(secret: string): Promise<CryptoKey> {
  let cached = keyCache.get(secret);
  if (!cached) {
    cached = crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    keyCache.set(secret, cached);
  }
  return cached;
}

async function hmac(secret: string, message: string): Promise<string> {
  const signature = await crypto.subtle.sign("HMAC", await key(secret), encoder.encode(message));
  return toBase64Url(new Uint8Array(signature));
}

/**
 * Hash of a page password. A fast keyed hash (HMAC with a server-side secret) rather than a slow
 * password KDF: Workers on the free plan get ~10 ms of CPU per request. Without the secret a
 * leaked hash can't be brute-forced; online guessing is rate-limited at the Cloudflare edge.
 */
export function hashPagePassword(
  secret: string,
  pageId: string,
  password: string,
): Promise<string> {
  return hmac(secret, `page-password|${pageId}|${password}`);
}

export async function verifyPagePassword(
  secret: string,
  pageId: string,
  password: string,
  hash: string,
): Promise<boolean> {
  return constantTimeEqual(await hashPagePassword(secret, pageId, password), hash);
}

export function signPreviewGrant(
  secret: string,
  grant: PreviewGrant,
  expiresAt: number,
): Promise<string> {
  return sign(secret, "preview", grant, expiresAt);
}

export function verifyPreviewGrant(
  secret: string,
  token: string,
  now = Date.now(),
): Promise<PreviewGrant | null> {
  return verify<PreviewGrant>(secret, "preview", token, now);
}

export function signPasswordGrant(
  secret: string,
  grant: PasswordGrant,
  expiresAt: number,
): Promise<string> {
  return sign(secret, "password-grant", grant, expiresAt);
}

export function verifyPasswordGrant(
  secret: string,
  token: string,
  now = Date.now(),
): Promise<PasswordGrant | null> {
  return verify<PasswordGrant>(secret, "password-grant", token, now);
}

/** Token format: base64url(JSON payload incl. `exp`) + "." + base64url(HMAC(purpose|payload)). */
async function sign(
  secret: string,
  purpose: Purpose,
  payload: object,
  expiresAt: number,
): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify({ ...payload, exp: expiresAt })));
  return `${body}.${await hmac(secret, `${purpose}|${body}`)}`;
}

async function verify<T>(
  secret: string,
  purpose: Purpose,
  token: string,
  now: number,
): Promise<T | null> {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  if (!constantTimeEqual(await hmac(secret, `${purpose}|${body}`), signature)) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as T & {
      exp?: unknown;
    };
    if (typeof payload.exp !== "number" || payload.exp <= now) return null;
    delete payload.exp;
    return payload;
  } catch {
    return null;
  }
}

export function constantTimeEqual(a: string, b: string): boolean {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
