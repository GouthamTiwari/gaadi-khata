// Per-user limits on the routes that cost money or a lot of work (speech in and
// out, the AI cross-check, owner questions). A real driver or owner never comes
// close; a script stuck in a loop, or someone with a stolen cookie, is stopped
// before the paid services run up a bill. In memory: one Node process serves the app.

import { jsonError } from "./http";

export interface Limit {
  /** Requests allowed in each window. */
  max: number;
  windowMs: number;
}

export const LIMITS = {
  stt: { max: 40, windowMs: 60_000 },
  tts: { max: 90, windowMs: 60_000 },
  understand: { max: 60, windowMs: 60_000 },
  ask: { max: 40, windowMs: 60_000 },
} as const satisfies Record<string, Limit>;

const windows = new Map<string, { start: number; count: number }>();
/** Above this many tracked keys, finished windows are dropped. */
const MAX_KEYS = 20_000;

/** Counts one request; returns how long to wait (ms) when over the limit, else 0. */
export function overLimit(key: string, limit: Limit, now: number = Date.now()): number {
  if (windows.size >= MAX_KEYS) {
    for (const [k, w] of windows) if (now - w.start >= limit.windowMs) windows.delete(k);
  }
  const w = windows.get(key);
  if (!w || now - w.start >= limit.windowMs) {
    windows.set(key, { start: now, count: 1 });
    return 0;
  }
  w.count += 1;
  return w.count > limit.max ? limit.windowMs - (now - w.start) : 0;
}

/** A 429 answer for a route, or null when the request may go on. */
export function limitResponse(route: keyof typeof LIMITS, userId: number, now: number = Date.now()): Response | null {
  const waitMs = overLimit(`${route}:${userId}`, LIMITS[route], now);
  if (waitMs === 0) return null;
  const seconds = Math.max(1, Math.ceil(waitMs / 1000));
  return jsonError(429, "slow_down", `Too many requests. Try again in ${seconds} seconds`, { "Retry-After": String(seconds) });
}

/** Tests only. */
export function resetLimits(): void {
  windows.clear();
}
