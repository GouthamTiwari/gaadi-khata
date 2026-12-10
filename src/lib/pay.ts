// The driver's pay for a trip, and the owner's rules for it. Pure: no I/O, no
// clock, so the owner's screen, the driver's screen and the server all get the
// same numbers. See docs/changelogs/27-trip-money.md and docs/WHY.md.
//
//   bhatta     = days on the trip × the owner's daily bhatta
//   bachat     = diesel litres saved below what the trip should need, at most
//                BACHAT_CAP_SHARE of it, × the trip's own price per litre
//                × the owner's share for the driver
//   pay        = bhatta + bachat inam, settled with the cash the driver holds

import { allowedDieselLitres } from "@/lib/flags";

/** What the owner decides for the whole fleet (Fleet tab → Trip money rules). */
export interface MoneyRules {
  /** Paid for every day of a trip, the first and the last day included. 0 = not tracked here. */
  bhattaPerDayInr: number;
  /** Share of the value of saved diesel that goes to the driver, in %. 0 = off. */
  bachatSharePct: number;
  /** The owner chooses whether the app looks at diesel at all. */
  dieselCheck: boolean;
  /** Diesel above what the trip should need, in %, before a trip is marked to check. */
  dieselMarginPct: number;
}

export const DEFAULT_RULES: MoneyRules = { bhattaPerDayInr: 0, bachatSharePct: 0, dieselCheck: true, dieselMarginPct: 10 };
export const BACHAT_SHARES = [0, 25, 50] as const;
export const DIESEL_MARGINS = [0, 10, 20] as const;
export const MAX_BHATTA_PER_DAY_INR = 5000;
/**
 * At most this share of the expected diesel counts as saved. Careful driving saves
 * some; much more than this is likelier a fill that was never said, and paying a
 * reward for that would make leaving fills out worth it.
 */
export const BACHAT_CAP_SHARE = 0.2;
/** Rewards are paid in tens of rupees. */
const ROUND_TO = 10;
/**
 * A diesel price per litre outside this is a misheard amount or litres, not a real
 * price: such a fill does not set the price, and is counted like a fill said without litres.
 */
export const PLAUSIBLE_DIESEL_INR = { min: 60, max: 130 } as const;

/** One diesel fill: its amount, and its litres if they were said. */
export interface DieselFill {
  amountInr: number;
  litres: number | null;
}

export interface DieselUse {
  /** Litres said, plus fills without (believable) litres counted at the trip's own price. */
  usedLitres: number;
  /** The trip's own average price per litre; null when no fill had believable litres. */
  pricePerLitreInr: number | null;
  /** Fills whose litres were worked out from their amount. */
  estimatedFills: number;
}

const believable = (f: DieselFill) =>
  f.litres !== null && f.litres > 0 && f.amountInr / f.litres >= PLAUSIBLE_DIESEL_INR.min && f.amountInr / f.litres <= PLAUSIBLE_DIESEL_INR.max;

/**
 * How much diesel a trip used. A fill said without litres still used diesel: it is
 * counted at the trip's own price, so leaving litres out never looks like saving.
 */
export function dieselUse(fills: readonly DieselFill[]): DieselUse {
  const known = fills.filter(believable);
  const litres = known.reduce((a, f) => a + f.litres!, 0);
  const inr = known.reduce((a, f) => a + f.amountInr, 0);
  const pricePerLitreInr = litres > 0 ? Math.round(inr / litres) : null;
  const others = fills.filter((f) => !believable(f));
  const guessed = pricePerLitreInr ? others.reduce((a, f) => a + f.amountInr / pricePerLitreInr, 0) : 0;
  return { usedLitres: Math.round((litres + guessed) * 10) / 10, pricePerLitreInr, estimatedFills: others.length };
}

export interface Bachat {
  /** Litres the trip should need: distance ÷ the truck's mileage. */
  expectedLitres: number;
  usedLitres: number;
  /** Counted as saved (0 when the trip used as much or more). */
  savedLitres: number;
  /** More was saved than BACHAT_CAP_SHARE allows: worth a look at the fills. */
  capped: boolean;
  /** Fills said without believable litres, counted at the trip's price: worth a look too. */
  estimatedFills: number;
  /** What this trip paid per litre on average. */
  pricePerLitreInr: number;
  sharePct: number;
  inamInr: number;
}

const tenth = (n: number) => Math.round(n * 10) / 10;

/** The diesel-savings reward of a trip; null when it is off or no fill had believable litres. */
export function bachatFor(input: { distanceKm: number; mileageKmplX10: number; fills: readonly DieselFill[]; sharePct: number }): Bachat | null {
  const { distanceKm, mileageKmplX10, sharePct } = input;
  const use = dieselUse(input.fills);
  if (sharePct <= 0 || use.pricePerLitreInr === null || use.usedLitres <= 0) return null;
  const pricePerLitreInr = use.pricePerLitreInr;
  const expectedLitres = allowedDieselLitres(distanceKm, mileageKmplX10);
  const usedLitres = tenth(use.usedLitres);
  const raw = Math.max(0, expectedLitres - usedLitres);
  const cap = Math.floor(expectedLitres * BACHAT_CAP_SHARE * 10) / 10;
  const savedLitres = tenth(Math.min(raw, cap));
  const inamInr = Math.round((savedLitres * pricePerLitreInr * sharePct) / 100 / ROUND_TO) * ROUND_TO;
  return { expectedLitres, usedLitres, savedLitres, capped: raw > cap, estimatedFills: use.estimatedFills, pricePerLitreInr, sharePct, inamInr };
}

/** What one saved litre earns the driver now: shown during the trip so the reward is concrete. */
export function rewardPerLitreInr(pricePerLitreInr: number | null, sharePct: number): number | null {
  if (pricePerLitreInr === null || sharePct <= 0) return null;
  return Math.round((pricePerLitreInr * sharePct) / 100);
}

export type PayAck = "got" | "not";

export interface TripPay {
  /** Days on the trip so far (open) or in all (closed), counting the first day as 1. */
  days: number;
  bhattaPerDayInr: number;
  bhattaInr: number;
  /**
   * The reward. Closed: what was paid. Open: what settling now would pay, so the
   * owner's preview matches the close (the driver's card shows only the rate per litre).
   */
  bachat: Bachat | null;
  /** bhatta + reward. */
  payInr: number;
  /** During a trip: what each saved litre will earn the driver; null when the reward is off or no price yet. */
  rewardPerLitreInr: number | null;
  /** Closed and worked out: these numbers no longer change. */
  final: boolean;
  /** The driver's answer after settlement: he got the money, or not. */
  ack: PayAck | null;
  ackAt: number | null;
}

export function noPay(final: boolean): TripPay {
  return { days: 0, bhattaPerDayInr: 0, bhattaInr: 0, bachat: null, payInr: 0, rewardPerLitreInr: null, final, ack: null, ackAt: null };
}

/** Whole rupees from a form or JSON, within limits; null when it is not one. */
export function cleanRupees(raw: unknown, max: number): number | null {
  const n = typeof raw === "string" && /^\s*[\d,]+\s*$/.test(raw) ? Number(raw.replace(/[\s,]/g, "")) : raw;
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= max ? n : null;
}

/** The owner's rules from a request body, checked one by one; null when any part is wrong. */
export function cleanRules(raw: unknown, current: MoneyRules): MoneyRules | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const next = { ...current };
  if ("bhattaPerDayInr" in r) {
    const v = cleanRupees(r.bhattaPerDayInr, MAX_BHATTA_PER_DAY_INR);
    if (v === null) return null;
    next.bhattaPerDayInr = v;
  }
  if ("bachatSharePct" in r) {
    if (!BACHAT_SHARES.includes(r.bachatSharePct as (typeof BACHAT_SHARES)[number])) return null;
    next.bachatSharePct = r.bachatSharePct as number;
  }
  if ("dieselCheck" in r) {
    if (typeof r.dieselCheck !== "boolean") return null;
    next.dieselCheck = r.dieselCheck;
  }
  if ("dieselMarginPct" in r) {
    if (!DIESEL_MARGINS.includes(r.dieselMarginPct as (typeof DIESEL_MARGINS)[number])) return null;
    next.dieselMarginPct = r.dieselMarginPct as number;
  }
  return next;
}
