export const SESSION_COOKIE = "session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 180;

const encoder = new TextEncoder();

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares two strings in time independent of where they differ. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256(value: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

async function sign(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(data)));
}

/** Hashes both sides first so the comparison leaks neither content nor length. */
export async function passwordMatches(input: string, expected: string): Promise<boolean> {
  if (!expected) return false;
  return constantTimeEqual(await sha256(input), await sha256(expected));
}

/** Token format: `<expiry epoch seconds>.<hex HMAC of expiry>`. */
export async function createSessionToken(secret: string, now: number): Promise<string> {
  const expiry = String(now + SESSION_TTL_SECONDS);
  return `${expiry}.${await sign(secret, expiry)}`;
}

export async function isValidSessionToken(token: string, secret: string, now: number): Promise<boolean> {
  const [expiry, signature, extra] = token.split(".");
  if (!expiry || !signature || extra !== undefined || !secret) return false;
  const expirySeconds = Number(expiry);
  if (!Number.isInteger(expirySeconds) || expirySeconds <= now) return false;
  return constantTimeEqual(signature, await sign(secret, expiry));
}

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

export async function isAuthenticated(request: Request, secret: string, now: number): Promise<boolean> {
  const token = readCookie(request.headers.get("Cookie"), SESSION_COOKIE);
  return token !== null && isValidSessionToken(token, secret, now);
}
