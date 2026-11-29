// Per-username lockout after too many wrong PINs. Kept in memory: one Node
// process serves the app, and a restart clearing the counters is acceptable
// (it still caps guessing at 5 tries per minute per username).

export const MAX_WRONG_PINS = 5;
export const LOCK_MS = 60_000;
/** Above this many tracked usernames, entries that are not locked are dropped. */
const MAX_TRACKED = 5000;

interface Attempts {
  wrong: number;
  lockedUntil: number;
}

const attempts = new Map<string, Attempts>();

/** Milliseconds left on this username's lock, or 0 when it is not locked. */
export function lockRemainingMs(username: string, now: number = Date.now()): number {
  const a = attempts.get(username);
  if (!a || a.lockedUntil === 0) return 0;
  if (a.lockedUntil > now) return a.lockedUntil - now;
  attempts.delete(username); // lock is over: start counting again from zero
  return 0;
}

/**
 * Counts one wrong PIN. The fifth wrong PIN locks the username for 60 s and
 * returns the time left so the route can answer 429 straight away.
 */
export function recordWrongPin(username: string, now: number = Date.now()): { lockedMs: number } {
  if (attempts.size >= MAX_TRACKED) prune(now);
  const a = attempts.get(username) ?? { wrong: 0, lockedUntil: 0 };
  a.wrong += 1;
  if (a.wrong >= MAX_WRONG_PINS) a.lockedUntil = now + LOCK_MS;
  attempts.set(username, a);
  return { lockedMs: a.lockedUntil > now ? a.lockedUntil - now : 0 };
}

/** A correct PIN clears the count. */
export function recordGoodPin(username: string): void {
  attempts.delete(username);
}

/** Tests only: forget every counter. */
export function resetLockouts(): void {
  attempts.clear();
}

function prune(now: number): void {
  for (const [name, a] of attempts) {
    if (a.lockedUntil <= now) attempts.delete(name);
  }
}
