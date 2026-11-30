// Pure maths for the driver and owner dashboards: day buckets, category
// breakdowns, progress shares and bar-chart scaling. No database and no DOM,
// so the server routes, the client components and the tests share one rule.

import { categoryEffect } from "@/lib/money";
import type { Category, EntryStatus } from "@/lib/types";

const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+5:30, no daylight saving
export const DAY_MS = 24 * 60 * 60 * 1000;

/** Epoch ms of the most recent midnight in India (IST) at or before `nowMs`. */
export function istDayStart(nowMs: number = Date.now()): number {
  return Math.floor((nowMs + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS;
}

/** The fields of a ledger row the dashboards read. */
export interface SpendLine {
  category: Category;
  amount_inr: number;
  created_at: number;
  status?: EntryStatus;
}

/** Only confirmed spends count (not advances, not freight, not cancelled rows). */
function isSpend(e: SpendLine): boolean {
  return (e.status ?? "confirmed") === "confirmed" && categoryEffect(e.category) === "spend";
}

export interface DayTotal {
  /** IST midnight of that day (epoch ms). */
  dayStart: number;
  spendInr: number;
}

/** Spend per IST day for the last `days` days, oldest first, today last (empty days are 0). */
export function spendByDay(entries: readonly SpendLine[], nowMs: number, days = 7): DayTotal[] {
  const today = istDayStart(nowMs);
  const out: DayTotal[] = [];
  for (let i = days - 1; i >= 0; i--) out.push({ dayStart: today - i * DAY_MS, spendInr: 0 });
  const first = out[0].dayStart;
  for (const e of entries) {
    if (!isSpend(e) || e.created_at < first || e.created_at >= today + DAY_MS) continue;
    const index = Math.floor((istDayStart(e.created_at) - first) / DAY_MS);
    out[index].spendInr += e.amount_inr;
  }
  return out;
}

export interface CategoryTotal {
  category: Category;
  amountInr: number;
  count: number;
}

/** Spend per category, biggest first (ties in category order of first appearance). */
export function spendByCategory(entries: readonly SpendLine[], sinceMs = -Infinity): CategoryTotal[] {
  const totals = new Map<Category, CategoryTotal>();
  for (const e of entries) {
    if (!isSpend(e) || e.created_at < sinceMs) continue;
    const row = totals.get(e.category) ?? {
      category: e.category,
      amountInr: 0,
      count: 0,
    };
    row.amountInr += e.amount_inr;
    row.count += 1;
    totals.set(e.category, row);
  }
  return [...totals.values()].sort((a, b) => b.amountInr - a.amountInr);
}

/** Sum of confirmed spends at or after `sinceMs`. */
export function spendTotal(entries: readonly SpendLine[], sinceMs = -Infinity): number {
  return entries.reduce((n, e) => (isSpend(e) && e.created_at >= sinceMs ? n + e.amount_inr : n), 0);
}

/** part ÷ whole clamped to 0…1 (0 when whole is 0 or less). */
export function share(part: number, whole: number): number {
  if (!(whole > 0) || !(part > 0)) return 0;
  return Math.min(1, part / whole);
}

export type DieselTone = "ok" | "warn" | "over";

/** Diesel bar colour: amber above 90 % of the allowed litres, red when over. */
export function dieselTone(usedLitres: number, allowedLitres: number | null): DieselTone {
  if (!allowedLitres || allowedLitres <= 0) return "ok";
  if (usedLitres > allowedLitres) return "over";
  return usedLitres > allowedLitres * 0.9 ? "warn" : "ok";
}

/** Which day of the trip it is: 1 on the day it opened (IST days), never less than 1. */
export function tripDay(openedAtMs: number, nowMs: number): number {
  return Math.max(1, Math.round((istDayStart(nowMs) - istDayStart(openedAtMs)) / DAY_MS) + 1);
}

/**
 * A round top for a bar chart's scale (1, 2 or 5 × 10ⁿ), at least the largest
 * value, so bars use most of the height and the top line reads cleanly.
 */
export function niceMax(values: readonly number[]): number {
  const max = Math.max(0, ...values);
  if (max === 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 2.5, 5, 10]) if (step * pow >= max) return step * pow;
  return 10 * pow;
}

/** Bar heights in px for `values` on a chart `height` px tall; a non-zero value is at least `minPx`. */
export function barHeights(values: readonly number[], height: number, minPx = 2): number[] {
  const top = niceMax(values);
  return values.map((v) => (v > 0 ? Math.max(minPx, Math.round((v / top) * height)) : 0));
}
