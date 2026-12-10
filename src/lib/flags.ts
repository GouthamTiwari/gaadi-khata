// Leak-catching rules for the owner screen. Pure and deterministic: no I/O,
// no clock, no DB imports, so the same input always gives the same flags and
// the file is safe to import from client components and tests.
//
// Rules (PROJECT_CONTEXT §3):
//   1. diesel_over_mileage: total confirmed diesel litres on a trip go above
//      the litres the trip should need (distance ÷ truck mileage) plus the
//      owner's margin. The owner can switch this rule off (Fleet → Trip money
//      rules); the reason says to check the truck first, and drivers never see it.
//   2. toll_repeat: the same toll amount twice within 10 minutes on the same truck.
//   3. big_spend: one spend above ₹20,000.
//
// Only CONFIRMED entries are checked or counted; a cancelled row is never flagged.

import { categoryEffect, formatInr } from "@/lib/money";
import type { Category, EntryStatus } from "@/lib/types";

export type FlagRule = "diesel_over_mileage" | "toll_repeat" | "big_spend";

/** One reason an entry needs a second look, in English and Hindi. */
export interface Flag {
  entryId: number;
  truckId: number;
  tripId: number;
  rule: FlagRule;
  en: string;
  hi: string;
}

/** The fields of a ledger row the rules need (LedgerEntry satisfies this). */
export interface FlagEntry {
  id: number;
  trip_id: number;
  truck_id: number;
  category: Category;
  amount_inr: number;
  quantity: number | null;
  unit: string | null;
  status: EntryStatus;
  /** Epoch milliseconds. */
  created_at: number;
}

/** What the diesel rule needs to know about each trip. */
export interface FlagTrip {
  id: number;
  distance_km: number;
  /** Truck mileage in km per litre × 10 (35 = 3.5 km/l), as stored in the DB. */
  mileage_kmpl_x10: number;
  /** The owner switched the diesel rule off for his fleet. Missing = on. */
  diesel_check?: boolean;
  /** Extra litres allowed before a trip is marked, in % of what it should need. Missing = 0. */
  diesel_margin_pct?: number;
}

/** Litres a trip may use before it is marked: what it should need plus the owner's margin. */
export function dieselLimitLitres(allowed: number, marginPct = 0): number {
  return Math.floor(allowed * (1 + Math.max(0, marginPct) / 100));
}

/** A spend strictly above this is flagged; exactly ₹20,000 is fine. */
export const BIG_SPEND_LIMIT_INR = 20_000;

/** Two equal tolls this close together (or closer) look like a double entry. */
export const TOLL_REPEAT_WINDOW_MS = 10 * 60 * 1000;

/**
 * Litres a trip should need, rounded DOWN to whole litres.
 * 500 km at 3.5 km/l = 142.86 → 142 L. Integer maths on the ×10 mileage, so
 * there is no float rounding: floor(500 × 10 / 35) = floor(142.857…) = 142.
 * Rounding down is the stricter choice for the owner: anything above 142 L is
 * flagged, and the number on screen is exactly the number the rule compares.
 */
export function allowedDieselLitres(distanceKm: number, mileageKmplX10: number): number {
  if (!(distanceKm > 0) || !(mileageKmplX10 > 0)) return 0;
  return Math.floor((distanceKm * 10) / mileageKmplX10);
}

/** "3.5" from 35, "3" from 30: how mileage is shown in reason text. */
export function formatMileage(mileageKmplX10: number): string {
  return Number.isInteger(mileageKmplX10 / 10)
    ? String(mileageKmplX10 / 10)
    : (mileageKmplX10 / 10).toFixed(1);
}

/** Litres as short text: 200 → "200", 120.5 → "120.5". */
function formatLitres(litres: number): string {
  return Number.isInteger(litres) ? String(litres) : String(Math.round(litres * 10) / 10);
}

/**
 * Diesel quantity in litres, or null when it is not a litre amount.
 * A diesel quantity with no unit is taken as litres (that is how drivers say it).
 */
export function dieselLitres(entry: Pick<FlagEntry, "category" | "quantity" | "unit">): number | null {
  if (entry.category !== "diesel") return null;
  if (typeof entry.quantity !== "number" || !Number.isFinite(entry.quantity) || entry.quantity <= 0) {
    return null;
  }
  const unit = entry.unit?.trim().toLowerCase() ?? "";
  if (unit !== "" && !/^(l|ltr|ltrs|lit|litre|litres|liter|liters|लीटर)$/.test(unit)) return null;
  return entry.quantity;
}

/** The gap between two tolls as text, worded separately for each language. */
function gapText(ms: number): { en: string; hi: string } {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return { en: "under 1 min apart", hi: "1 मिनट से कम के फ़र्क़ पर" };
  return { en: `${minutes} min apart`, hi: `${minutes} मिनट के फ़र्क़ पर` };
}

/** Confirmed entries in time order (ties broken by id, so the result is stable). */
function confirmedInOrder(entries: readonly FlagEntry[]): FlagEntry[] {
  return entries
    .filter((e) => e.status === "confirmed")
    .sort((a, b) => a.created_at - b.created_at || a.id - b.id);
}

/**
 * Rule 1. Walks each trip's diesel fills in time order with a running total.
 * The fill that takes the total above the allowed litres is flagged, and so
 * is every later fill on that trip (each one adds to the overspend).
 */
function dieselFlags(entries: readonly FlagEntry[], trips: ReadonlyMap<number, FlagTrip>): Flag[] {
  const flags: Flag[] = [];
  const totals = new Map<number, number>();
  for (const e of entries) {
    const litres = dieselLitres(e);
    if (litres === null) continue;
    const trip = trips.get(e.trip_id);
    if (!trip) continue; // unknown trip: no distance to compare with
    if (trip.diesel_check === false) continue; // the owner switched the rule off
    const total = (totals.get(e.trip_id) ?? 0) + litres;
    totals.set(e.trip_id, total);
    const allowed = allowedDieselLitres(trip.distance_km, trip.mileage_kmpl_x10);
    if (total <= dieselLimitLitres(allowed, trip.diesel_margin_pct)) continue;

    // Worded as a question about the truck, not an accusation: a soft tyre, a
    // dirty air filter or a heavy load burn diesel too.
    const km = trip.distance_km;
    const kmpl = formatMileage(trip.mileage_kmpl_x10);
    const alone = total === litres;
    const en =
      (alone
        ? `Diesel ${formatLitres(litres)} L; this trip should need about ${allowed} L (${km} km at ${kmpl} km/l).`
        : `Diesel ${formatLitres(total)} L on this trip (this fill ${formatLitres(litres)} L); it should need about ${allowed} L (${km} km at ${kmpl} km/l).`) +
      " Check the tyres, air filter and load first.";
    const hi =
      (alone
        ? `डीज़ल ${formatLitres(litres)} लीटर; ${km} km पर ${kmpl} km/l से लगभग ${allowed} लीटर लगना चाहिए।`
        : `इस ट्रिप में डीज़ल ${formatLitres(total)} लीटर (यह भराई ${formatLitres(litres)} लीटर); ${km} km पर ${kmpl} km/l से लगभग ${allowed} लीटर लगना चाहिए।`) +
      " पहले टायर, एयर फ़िल्टर और लोड देख लें।";
    flags.push({ entryId: e.id, truckId: e.truck_id, tripId: e.trip_id, rule: "diesel_over_mileage", en, hi });
  }
  return flags;
}

/**
 * Rule 2. For each toll, looks back for an earlier toll with the same amount
 * on the same truck at most 10 minutes before. Only the LATER entry is flagged
 * (it is the likely double entry); its reason names the gap.
 */
function tollFlags(entries: readonly FlagEntry[]): Flag[] {
  const flags: Flag[] = [];
  const tolls = entries.filter((e) => e.category === "toll");
  for (let i = 0; i < tolls.length; i++) {
    const later = tolls[i];
    for (let j = i - 1; j >= 0; j--) {
      const earlier = tolls[j];
      const gap = later.created_at - earlier.created_at;
      if (gap > TOLL_REPEAT_WINDOW_MS) break; // sorted by time: nothing older can match
      if (earlier.truck_id !== later.truck_id || earlier.amount_inr !== later.amount_inr) continue;
      const amount = formatInr(later.amount_inr);
      const apart = gapText(gap);
      flags.push({
        entryId: later.id,
        truckId: later.truck_id,
        tripId: later.trip_id,
        rule: "toll_repeat",
        en: `Toll ${amount} entered twice within 10 min (${apart.en})`,
        hi: `टोल ${amount} 10 मिनट के अंदर दो बार (${apart.hi})`,
      });
      break; // one reason per entry is enough
    }
  }
  return flags;
}

/**
 * Rule 3. Only real spends count: freight received (income) and extra
 * advance to the driver are expected to be large and are not "spends".
 */
function bigSpendFlags(entries: readonly FlagEntry[]): Flag[] {
  return entries
    .filter((e) => categoryEffect(e.category) === "spend" && e.amount_inr > BIG_SPEND_LIMIT_INR)
    .map((e) => ({
      entryId: e.id,
      truckId: e.truck_id,
      tripId: e.trip_id,
      rule: "big_spend" as const,
      en: `Single spend ${formatInr(e.amount_inr)} is above ${formatInr(BIG_SPEND_LIMIT_INR)}`,
      hi: `एक ही खर्चा ${formatInr(e.amount_inr)}, ${formatInr(BIG_SPEND_LIMIT_INR)} से ज़्यादा`,
    }));
}

/**
 * Every flag for the given entries. Pass ALL confirmed entries of the trips
 * you care about (not a time-filtered slice), because the diesel rule needs
 * the trip's earlier fills. Order: by entry time, then rule order above.
 */
export function computeFlags(entries: readonly FlagEntry[], trips: readonly FlagTrip[]): Flag[] {
  const ordered = confirmedInOrder(entries);
  const tripMap = new Map(trips.map((t) => [t.id, t]));
  const all = [...dieselFlags(ordered, tripMap), ...tollFlags(ordered), ...bigSpendFlags(ordered)];
  const position = new Map(ordered.map((e, i) => [e.id, i]));
  const ruleOrder: Record<FlagRule, number> = { diesel_over_mileage: 0, toll_repeat: 1, big_spend: 2 };
  return all.sort(
    (a, b) =>
      (position.get(a.entryId) ?? 0) - (position.get(b.entryId) ?? 0) || ruleOrder[a.rule] - ruleOrder[b.rule],
  );
}

/** Flags grouped by entry id (an entry can have more than one reason). */
export function flagsByEntry(flags: readonly Flag[]): Map<number, Flag[]> {
  const map = new Map<number, Flag[]>();
  for (const f of flags) {
    const list = map.get(f.entryId);
    if (list) list.push(f);
    else map.set(f.entryId, [f]);
  }
  return map;
}

/** Number of FLAGGED ENTRIES (not reasons) per truck: the red badge count. */
export function flaggedEntryCountByTruck(flags: readonly Flag[]): Map<number, number> {
  const seen = new Set<number>();
  const counts = new Map<number, number>();
  for (const f of flags) {
    if (seen.has(f.entryId)) continue;
    seen.add(f.entryId);
    counts.set(f.truckId, (counts.get(f.truckId) ?? 0) + 1);
  }
  return counts;
}

/** Confirmed diesel litres per trip (shown on the truck card next to the limit). */
export function dieselLitresByTrip(entries: readonly FlagEntry[]): Map<number, number> {
  const totals = new Map<number, number>();
  for (const e of entries) {
    if (e.status !== "confirmed") continue;
    const litres = dieselLitres(e);
    if (litres === null) continue;
    totals.set(e.trip_id, (totals.get(e.trip_id) ?? 0) + litres);
  }
  return totals;
}
