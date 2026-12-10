// Stops PIN guessing. A PIN has only 10,000 values, so the slow hash alone cannot
// protect it: wrong PINs are counted and lock sign-in for longer each time.
//
//   per username: every 5th wrong PIN locks it for 1 min, then 15 min, 1 h, 24 h
//   per address:  every 20th wrong PIN from one network address locks that address
//                 for 15 min, then 1 h, then 24 h (someone trying "1234" on every name)
//
// Kept in SQLite (table login_guard), so a restart does not reset it. A count with
// no wrong PIN for a day starts again from zero. The owner resetting a driver's PIN
// lifts that driver's lock. Guessing one 4-digit PIN this way takes years, not hours.

import { getDb, openedDb, type DB } from "@/lib/db";

export interface GuardPolicy {
  /** Wrong tries before each lock. */
  every: number;
  /** Lock lengths, one per round; the last one repeats. */
  locks: readonly number[];
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const USER_POLICY: GuardPolicy = { every: 5, locks: [MINUTE, 15 * MINUTE, HOUR, 24 * HOUR] };
export const ADDRESS_POLICY: GuardPolicy = { every: 20, locks: [15 * MINUTE, HOUR, 24 * HOUR] };
/** A count with no wrong try for this long is forgotten. */
const FORGET_MS = 24 * HOUR;

/** Kept for the tests and texts that name the first lock. */
export const MAX_WRONG_PINS = USER_POLICY.every;
export const LOCK_MS = USER_POLICY.locks[0];

interface Row {
  wrong: number;
  locked_until: number;
  updated_at: number;
}

const userKey = (username: string) => `u:${username}`;
const addressKey = (address: string) => `ip:${address}`;

function read(key: string, now: number, db: DB): Row {
  const row = db.prepare("SELECT wrong, locked_until, updated_at FROM login_guard WHERE key = ?").get(key) as Row | undefined;
  // Quiet for a day after the last wrong try AND after the last lock ended: start again.
  if (!row || (row.locked_until <= now && now - Math.max(row.updated_at, row.locked_until) > FORGET_MS)) return { wrong: 0, locked_until: 0, updated_at: now };
  return row;
}

function remaining(key: string, now: number, db: DB): number {
  const row = read(key, now, db);
  return row.locked_until > now ? row.locked_until - now : 0;
}

function countWrong(key: string, policy: GuardPolicy, now: number, db: DB): number {
  const row = read(key, now, db);
  const wrong = row.wrong + 1;
  const round = wrong % policy.every === 0 ? wrong / policy.every : 0;
  const lockedUntil = round > 0 ? now + policy.locks[Math.min(round, policy.locks.length) - 1] : row.locked_until;
  db.prepare(
    `INSERT INTO login_guard (key, wrong, locked_until, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET wrong = excluded.wrong, locked_until = excluded.locked_until, updated_at = excluded.updated_at`,
  ).run(key, wrong, lockedUntil, now);
  return lockedUntil > now ? lockedUntil - now : 0;
}

/** Milliseconds before this username (and this address, if given) may try again; 0 = now. */
export function lockRemainingMs(username: string, now: number = Date.now(), db: DB = getDb(), address: string | null = null): number {
  return Math.max(remaining(userKey(username), now, db), address ? remaining(addressKey(address), now, db) : 0);
}

/** Counts one wrong PIN for the username (and the address); returns the lock it caused, if any. */
export function recordWrongPin(username: string, now: number = Date.now(), db: DB = getDb(), address: string | null = null): { lockedMs: number } {
  const user = countWrong(userKey(username), USER_POLICY, now, db);
  const from = address ? countWrong(addressKey(address), ADDRESS_POLICY, now, db) : 0;
  return { lockedMs: Math.max(user, from) };
}

/** A right PIN, or the owner setting a new one, clears the username's count (not the address's). */
export function recordGoodPin(username: string, db: DB = getDb()): void {
  db.prepare("DELETE FROM login_guard WHERE key = ?").run(userKey(username));
}

/** Tests only: forget every count. Never opens a database (a test may be about to build an old one). */
export function resetLockouts(db: DB | null = openedDb()): void {
  db?.prepare("DELETE FROM login_guard").run();
}

/**
 * The caller's network address, for the per-address count. Behind Railway's proxy
 * the last X-Forwarded-For entry is the one the proxy added; anything before it can
 * be made up by the caller. Without a proxy the header may be made up entirely, and
 * then only the per-username count protects, which is enough on its own.
 */
export function clientAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const last = forwarded?.split(",").map((s) => s.trim()).filter(Boolean).at(-1);
  return (last ?? request.headers.get("x-real-ip") ?? "local").slice(0, 64);
}
