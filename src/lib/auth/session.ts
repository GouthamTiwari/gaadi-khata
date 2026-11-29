// Signed session cookie. Server-only.
//
// The cookie holds `v1.<payload>.<signature>`: payload = base64url JSON
// { u: userId, iat, exp } (epoch ms), signature = HMAC-SHA256 over "v1.<payload>".
// Nothing secret is inside; the signature only proves we issued it. Every
// request still loads the user from the database, so removing a driver
// stops his existing cookie at once (requireUser answers 403 "removed").
//
// The signing secret is 32 random bytes written to ${DATA_DIR}/session.secret
// on first use (mode 600), so the app needs no key in .env and sessions
// survive restarts because the file lives in the Docker volume.

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { dataDir } from "@/lib/db";

export const SESSION_COOKIE = "gk_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SECRET_FILE = "session.secret";

const SECRET_BYTES = 32;
const secrets = new Map<string, Buffer>();

function secretPath(): string {
  return path.resolve(dataDir(), SECRET_FILE);
}

function parseSecret(text: string): Buffer | null {
  const hex = text.trim();
  return /^[0-9a-f]{64,}$/i.test(hex) ? Buffer.from(hex, "hex") : null;
}

/**
 * The HMAC key for the current DATA_DIR: read from the file, or created once.
 * `wx` makes creation atomic, so two processes starting together end up with
 * the same secret (the loser reads the winner's file).
 */
export function sessionSecret(): Buffer {
  const file = secretPath();
  const cached = secrets.get(file);
  if (cached) return cached;

  let secret: Buffer | null = null;
  try {
    secret = parseSecret(readFileSync(file, "utf8"));
    if (!secret) {
      // Empty or damaged file: replace it. Old cookies stop working, which is safe.
      console.warn("[auth] session.secret was unreadable; writing a new one");
      secret = writeSecret(file, "w");
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    try {
      secret = writeSecret(file, "wx");
    } catch (writeErr) {
      if ((writeErr as NodeJS.ErrnoException).code !== "EEXIST") throw writeErr;
      secret = parseSecret(readFileSync(file, "utf8"));
      if (!secret) throw new Error("session.secret exists but is not valid");
    }
  }
  secrets.set(file, secret);
  return secret;
}

function writeSecret(file: string, flag: "w" | "wx"): Buffer {
  mkdirSync(path.dirname(file), { recursive: true });
  const secret = randomBytes(SECRET_BYTES);
  writeFileSync(file, `${secret.toString("hex")}\n`, { mode: 0o600, flag });
  try {
    chmodSync(file, 0o600); // the mode above is masked by umask on some systems
  } catch {
    // Windows has no Unix modes; nothing more to do.
  }
  return secret;
}

/** Tests only: forget cached secrets (e.g. to prove the file is re-read). */
export function forgetSessionSecrets(): void {
  secrets.clear();
}

function sign(body: string): string {
  return createHmac("sha256", sessionSecret()).update(body).digest("base64url");
}

export interface SessionClaims {
  userId: number;
  issuedAt: number;
  expiresAt: number;
}

export function createSessionToken(userId: number, now: number = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ u: userId, iat: now, exp: now + SESSION_TTL_MS })).toString("base64url");
  const body = `v1.${payload}`;
  return `${body}.${sign(body)}`;
}

/** The claims of a valid, unexpired token we signed; null for anything else. */
export function readSessionToken(token: string | null | undefined, now: number = Date.now()): SessionClaims | null {
  if (typeof token !== "string" || token.length > 512) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const body = `${parts[0]}.${parts[1]}`;
  const given = Buffer.from(parts[2], "base64url");
  const expected = Buffer.from(sign(body), "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as Record<string, unknown>;
    const { u, iat, exp } = claims;
    if (!Number.isSafeInteger(u) || (u as number) <= 0) return null;
    if (typeof iat !== "number" || typeof exp !== "number") return null;
    if (exp <= now || iat > now + 60_000) return null; // expired, or issued in the future
    return { userId: u as number, issuedAt: iat, expiresAt: exp };
  } catch {
    return null;
  }
}

// Cookie header helpers ---------------------------------------------------------

/** True when the browser reached us over HTTPS (directly or through a proxy). */
export function isHttps(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwarded) return forwarded === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

function cookieFlags(request: Request): string {
  // Secure only over HTTPS, otherwise http://localhost (Docker, judges) would drop the cookie.
  return `Path=/; HttpOnly; SameSite=Lax${isHttps(request) ? "; Secure" : ""}`;
}

/** Set-Cookie value that signs this user in for 30 days. */
export function sessionCookie(request: Request, userId: number, now: number = Date.now()): string {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  return `${SESSION_COOKIE}=${createSessionToken(userId, now)}; ${cookieFlags(request)}; Max-Age=${maxAge}`;
}

/** Set-Cookie value that removes the session cookie. */
export function clearedSessionCookie(request: Request): string {
  return `${SESSION_COOKIE}=; ${cookieFlags(request)}; Max-Age=0`;
}

/** One cookie's value from the request's Cookie header, or null. */
export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}
