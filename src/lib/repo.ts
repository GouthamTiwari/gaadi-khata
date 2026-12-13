// Every ledger, account and fleet query lives here, so API routes stay thin.
// (Location, truck papers, PIN reset and report queries: repo-live.ts.)
//
// Conventions:
// - Each function takes the connection as its LAST argument, defaulting to the
//   shared app connection (getDb()). Tests pass their own in-memory database.
// - Readers return `null` when the thing does not exist; writers throw a
//   RepoError whose `code` a route can map to an HTTP status.
// - Money is whole rupees. Entry rows are never deleted (cancel = status change).
//   The only delete in the app is resetDemoData(), which is for the demo only.
// - Balance rules (see categoryEffect in money.ts):
//     balance = trip advance + driver_advance entries − spend entries
//   freight_received entries never change the balance; they are trip income.

import path from "node:path";
import { hashPin, type PinHash } from "@/lib/auth/pin";
import { plateKey } from "@/lib/auth/validate";
import { istDayStart, tripDay } from "@/lib/dashboard";
import { dieselLitres } from "@/lib/flags";
import { bachatFor, cleanRupees, DEFAULT_RULES, dieselUse, noPay, rewardPerLitreInr, type DieselFill, type MoneyRules, type PayAck, type TripPay } from "@/lib/pay";
import { getDb, insertFleet, insertSeed, insertUser, uniqueJoinCode, type DB } from "@/lib/db";
import { validBills } from "@/lib/bills";
import { isAppLang, type AppLang } from "@/lib/langs";
import {
  assertRupees,
  assertRupeesOrZero,
  categoryEffect,
  computeTripMoney,
  type TripMoney,
} from "@/lib/money";
import {
  CATEGORIES,
  PAYMENT_MODES,
  type Category,
  type EntryStatus,
  type Lang,
  type ParsedEntry,
  type PaymentMode,
} from "@/lib/types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type TripStatus = "open" | "closed";

export interface Truck {
  id: number;
  /** v1 owners row (kept because the column is NOT NULL); use fleet_id instead. */
  owner_id: number;
  plate: string;
  /** Friendly name the owner gave the truck ("Lakshmi"), or null: then the plate is the title. */
  name: string | null;
  /** km per litre × 10 (35 = 3.5 km/l), kept integer to avoid float rounding. */
  mileage_kmpl_x10: number;
  fleet_id: number | null;
  /** The driver (users.id) assigned to this truck now, or null. */
  driver_id: number | null;
  /** EMI, insurance, permit and the like per month, for the bhaada check (0 = not set). */
  fixed_monthly_inr: number;
}

/** The driver assigned to a truck, as the driver header and owner cards show him. */
export interface Driver {
  /** users.id */
  id: number;
  name: string;
  lang: AppLang | Lang;
  truck_id: number | null;
}

export type Role = "owner" | "driver";
export type UserStatus = "active" | "removed";

/** A users row. pin_hash / pin_salt never leave the server (see auth/views.ts). */
export interface User extends PinHash {
  id: number;
  role: Role;
  name: string;
  username: string;
  lang: AppLang;
  status: UserStatus;
  fleet_id: number;
  created_at: number;
  removed_at: number | null;
  /** 1 when the driver chose to share his location on trips. */
  share_location: number;
  /** Cookies issued before this time are refused (set by a PIN reset). */
  sessions_from: number;
  /** The language the app listens and speaks in; null = the same as `lang`. */
  voice_lang: AppLang | null;
}

export interface Fleet {
  id: number;
  name: string;
  join_code: string;
  owner_user_id: number | null;
  legacy_owner_id: number;
  created_at: number;
  bhatta_per_day_inr: number;
  bachat_share_pct: number;
  diesel_check: number;
  diesel_margin_pct: number;
}

/** A driver row for the owner's Fleet tab. */
export interface FleetDriver {
  id: number;
  name: string;
  username: string;
  lang: AppLang;
  status: UserStatus;
  truck_id: number | null;
}

export interface Trip {
  id: number;
  truck_id: number;
  from_city: string;
  to_city: string;
  distance_km: number;
  advance_inr: number;
  /** Freight the owner records when closing the trip (0 while open). */
  freight_inr: number;
  status: TripStatus;
  opened_at: number;
  closed_at: number | null;
  /** Driver (users.id) assigned when the trip started; null if none was. */
  driver_id: number | null;
  /** Days paid at settlement; null while open, and on trips settled before pay existed. */
  pay_days: number | null;
  bhatta_per_day_inr: number;
  bhatta_inr: number;
  bachat_share_pct: number;
  bachat_litres_x10: number;
  bachat_inr: number;
  driver_ack: PayAck | null;
  driver_ack_at: number | null;
}

/** One ledger row. Same field names as ParsedEntry plus bookkeeping columns. */
export interface Entry extends ParsedEntry {
  id: number;
  trip_id: number;
  truck_id: number;
  /** v1 only: points at the old `drivers` table. New rows leave it null. */
  driver_id: number | null;
  /** Who recorded the entry (users.id). */
  driver_user_id: number | null;
  transcript: string;
  status: EntryStatus;
  /** Clip path relative to DATA_DIR (e.g. "audio/12.webm"), or null if no clip. */
  audio_path: string | null;
  /** Milliseconds since epoch (UTC). */
  created_at: number;
  cancelled_at: number | null;
  /** Where the entry was recorded; null unless the driver shares his location. */
  lat: number | null;
  lng: number | null;
  /** Photo of the bill relative to DATA_DIR ("photos/<uuid>.jpg"), or null. */
  photo_path: string | null;
  /** Parts of one bill paid two ways share the id of its first part; null = an entry on its own. */
  bill_id: number | null;
}

/** Entry plus the names the owner's ledger table shows. */
export interface LedgerEntry extends Entry {
  truck_plate: string;
  truck_name: string | null;
  driver_name: string | null;
}

export interface TripTotals extends TripMoney {
  tripId: number;
  status: TripStatus;
  confirmedCount: number;
  cancelledCount: number;
  /** The driver's bhatta and diesel reward: live while open, fixed once settled. */
  pay: TripPay;
}

export interface DriverView {
  truck: Truck;
  driver: Driver | null;
  /** The open trip, or the most recent closed one if none is open. */
  trip: Trip | null;
  totals: TripTotals | null;
  /** Shortcut for totals.cashWithDriverInr (null when the truck has no trip). */
  balanceInr: number | null;
}

export interface TruckSummary extends DriverView {
  /** Confirmed spends for this truck since midnight IST today (any trip). */
  todaySpendInr: number;
}

export type RepoErrorCode =
  | "not_found"
  | "invalid"
  | "trip_closed"
  | "already_closed"
  | "username_taken"
  | "plate_taken"
  | "trip_open"
  | "driver_removed"
  | "photos_full"
  | "already_changed"
  | "already_saved";

/** Thrown by write functions. Suggested HTTP mapping: not_found 404, invalid 400, others 409. */
export class RepoError extends Error {
  constructor(
    readonly code: RepoErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RepoError";
  }
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

// One IST-midnight rule for the server and the dashboards (src/lib/dashboard.ts).
export { istDayStart };

const SPEND_CATEGORIES = CATEGORIES.filter((c) => categoryEffect(c) === "spend");
const SPEND_IN_SQL = SPEND_CATEGORIES.map(() => "?").join(",");

/**
 * Audio paths are later joined to DATA_DIR and streamed back, so only plain
 * relative paths inside DATA_DIR are allowed (no "..", no drive letters).
 */
export function isSafeAudioPath(p: string): boolean {
  if (p.length === 0 || p.length > 200) return false;
  if (!/^[A-Za-z0-9_\-./]+$/.test(p)) return false;
  if (path.posix.isAbsolute(p) || path.win32.isAbsolute(p)) return false;
  return !p.split("/").some((seg) => seg === ".." || seg === "");
}

function cleanText(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw new RepoError("invalid", `${field} must be text or null`);
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** Checks one entry from the client/parser and returns a clean copy. */
function validateEntry(raw: ParsedEntry, index: number): ParsedEntry {
  const at = `entries[${index}]`;
  if (!raw || typeof raw !== "object") throw new RepoError("invalid", `${at} must be an object`);
  if (!CATEGORIES.includes(raw.category as Category)) {
    throw new RepoError("invalid", `${at}.category is not a known category`);
  }
  if (!PAYMENT_MODES.includes(raw.payment_mode as PaymentMode)) {
    throw new RepoError("invalid", `${at}.payment_mode is not a known payment mode`);
  }
  try {
    assertRupees(raw.amount_inr, `${at}.amount_inr`);
  } catch (err) {
    throw new RepoError("invalid", (err as Error).message);
  }
  const quantity = raw.quantity ?? null;
  if (quantity !== null && !(typeof quantity === "number" && Number.isFinite(quantity) && quantity > 0)) {
    throw new RepoError("invalid", `${at}.quantity must be a positive number or null`);
  }
  return {
    category: raw.category,
    amount_inr: raw.amount_inr,
    quantity,
    unit: cleanText(raw.unit, `${at}.unit`),
    place: cleanText(raw.place, `${at}.place`),
    vehicle: cleanText(raw.vehicle, `${at}.vehicle`),
    payment_mode: raw.payment_mode,
    counterparty: cleanText(raw.counterparty, `${at}.counterparty`),
  };
}

function requireId(id: number, label: string): void {
  if (!Number.isSafeInteger(id) || id <= 0) throw new RepoError("invalid", `${label} must be a positive integer`);
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export function getTruck(truckId: number, db: DB = getDb()): Truck | null {
  return (db.prepare("SELECT * FROM trucks WHERE id = ?").get(truckId) as Truck | undefined) ?? null;
}

export function getTrip(tripId: number, db: DB = getDb()): Trip | null {
  return (db.prepare("SELECT * FROM trips WHERE id = ?").get(tripId) as Trip | undefined) ?? null;
}

export function getEntry(entryId: number, db: DB = getDb()): Entry | null {
  return (db.prepare("SELECT * FROM entries WHERE id = ?").get(entryId) as Entry | undefined) ?? null;
}

/** The driver assigned to the truck now (trucks.driver_id → users), or null. */
function driverForTruck(truckId: number, db: DB): Driver | null {
  return (
    (db
      .prepare(
        `SELECT u.id, u.name, u.lang, t.id AS truck_id
         FROM trucks t JOIN users u ON u.id = t.driver_id WHERE t.id = ?`,
      )
      .get(truckId) as Driver | undefined) ?? null
  );
}

/** Open trip first; otherwise the latest trip, so a just-settled trip still shows. */
function currentTrip(truckId: number, db: DB): Trip | null {
  return (
    (db
      .prepare(
        `SELECT * FROM trips WHERE truck_id = ?
         ORDER BY (status = 'open') DESC, id DESC LIMIT 1`,
      )
      .get(truckId) as Trip | undefined) ?? null
  );
}

type MoneyRow = { category: Category; amount_inr: number; payment_mode: PaymentMode; status: EntryStatus; quantity: number | null; unit: string | null };

/** Money totals for a trip from its confirmed entries; null if the trip does not exist. */
export function getTripTotals(tripId: number, db: DB = getDb(), now: number = Date.now()): TripTotals | null {
  const trip = getTrip(tripId, db);
  if (!trip) return null;
  const rows = db
    .prepare("SELECT category, amount_inr, payment_mode, status, quantity, unit FROM entries WHERE trip_id = ?")
    .all(tripId) as MoneyRow[];
  const confirmed = rows.filter((r) => r.status === "confirmed");
  return {
    ...computeTripMoney(trip.advance_inr, confirmed, trip.freight_inr),
    tripId: trip.id,
    status: trip.status,
    confirmedCount: confirmed.length,
    cancelledCount: rows.length - confirmed.length,
    pay: tripPay(trip, confirmed, now, db),
  };
}

/** The owner's trip money rules. */
export function rulesOf(fleet: Fleet): MoneyRules {
  return {
    bhattaPerDayInr: fleet.bhatta_per_day_inr ?? DEFAULT_RULES.bhattaPerDayInr,
    bachatSharePct: fleet.bachat_share_pct ?? DEFAULT_RULES.bachatSharePct,
    dieselCheck: (fleet.diesel_check ?? 1) === 1,
    dieselMarginPct: fleet.diesel_margin_pct ?? DEFAULT_RULES.dieselMarginPct,
  };
}

/** The rules for a truck's fleet; the defaults for a truck with no fleet (old v1 rows). */
export function rulesForTruck(truck: Truck, db: DB = getDb()): MoneyRules {
  const fleet = truck.fleet_id ? getFleet(truck.fleet_id, db) : null;
  return fleet ? rulesOf(fleet) : DEFAULT_RULES;
}

/** Saves the owner's rules (already checked by pay.cleanRules). */
export function setFleetRules(fleetId: number, rules: MoneyRules, db: DB = getDb()): MoneyRules {
  db.prepare(
    "UPDATE fleets SET bhatta_per_day_inr = ?, bachat_share_pct = ?, diesel_check = ?, diesel_margin_pct = ? WHERE id = ?",
  ).run(rules.bhattaPerDayInr, rules.bachatSharePct, rules.dieselCheck ? 1 : 0, rules.dieselMarginPct, fleetId);
  return rulesOf(getFleet(fleetId, db)!);
}

/** Largest fixed monthly cost the form accepts: a typo guard, not a business rule. */
export const MAX_FIXED_MONTHLY_INR = 9_99_999;

/** EMI, insurance, permit and the like per month for one truck of the fleet. */
export function setTruckFixedCost(fleetId: number, truckId: number, raw: unknown, db: DB = getDb()): Truck {
  const truck = fleetTruck(fleetId, truckId, db);
  const amount = cleanRupees(raw, MAX_FIXED_MONTHLY_INR);
  if (amount === null) throw new RepoError("invalid", "fixedMonthlyInr must be whole rupees");
  db.prepare("UPDATE trucks SET fixed_monthly_inr = ? WHERE id = ?").run(amount, truck.id);
  return getTruck(truck.id, db)!;
}

/** Every diesel fill on a trip, with its litres when they were said. */
function fillsOf(rows: readonly MoneyRow[]): DieselFill[] {
  return rows.filter((r) => r.category === "diesel").map((r) => ({ amountInr: r.amount_inr, litres: dieselLitres(r) }));
}

/** The driver's pay: fixed from the stored columns once settled, worked out live while open. */
function tripPay(trip: Trip, confirmed: readonly MoneyRow[], now: number, db: DB): TripPay {
  const ack = { ack: trip.driver_ack ?? null, ackAt: trip.driver_ack_at ?? null };
  const truck = getTruck(trip.truck_id, db);
  const fills = fillsOf(confirmed);
  const price = dieselUse(fills).pricePerLitreInr;
  if (trip.status === "closed") {
    if (trip.pay_days === null || trip.pay_days === undefined) return { ...noPay(true), ...ack };
    const share = trip.bachat_share_pct;
    const worked = truck && share > 0 ? bachatFor({ distanceKm: trip.distance_km, mileageKmplX10: truck.mileage_kmpl_x10, fills, sharePct: share }) : null;
    // The stored figures are what was paid; the rest only explains them. A reward that was
    // paid stays, even if the explaining figures cannot be worked out again (older rules).
    const stored = { savedLitres: trip.bachat_litres_x10 / 10, inamInr: trip.bachat_inr };
    const bachat = worked
      ? { ...worked, ...stored }
      : trip.bachat_inr > 0
        ? { expectedLitres: 0, usedLitres: 0, capped: false, estimatedFills: 0, pricePerLitreInr: 0, sharePct: share, ...stored }
        : null;
    return {
      days: trip.pay_days,
      bhattaPerDayInr: trip.bhatta_per_day_inr,
      bhattaInr: trip.bhatta_inr,
      bachat,
      payInr: trip.bhatta_inr + trip.bachat_inr,
      rewardPerLitreInr: null,
      final: true,
      ...ack,
    };
  }
  const rules = truck ? rulesForTruck(truck, db) : DEFAULT_RULES;
  const days = tripDay(trip.opened_at, now);
  const bhattaInr = days * rules.bhattaPerDayInr;
  // What settling now would pay: the same sum closeTrip makes, so the owner's preview is the result.
  const bachat = truck ? bachatFor({ distanceKm: trip.distance_km, mileageKmplX10: truck.mileage_kmpl_x10, fills, sharePct: rules.bachatSharePct }) : null;
  return {
    days,
    bhattaPerDayInr: rules.bhattaPerDayInr,
    bhattaInr,
    bachat,
    payInr: bhattaInr + (bachat?.inamInr ?? 0),
    rewardPerLitreInr: rewardPerLitreInr(price, rules.bachatSharePct),
    final: false,
    ...ack,
  };
}

/** The pay a trip gets when it is settled at `at`, from the fleet's rules at that moment. */
function payAtClose(trip: Trip, at: number, db: DB) {
  const truck = getTruck(trip.truck_id, db);
  const rules = truck ? rulesForTruck(truck, db) : DEFAULT_RULES;
  const rows = (db.prepare("SELECT category, amount_inr, payment_mode, status, quantity, unit FROM entries WHERE trip_id = ?").all(trip.id) as MoneyRow[]).filter(
    (r) => r.status === "confirmed",
  );
  const days = tripDay(trip.opened_at, at);
  const bachat = truck ? bachatFor({ distanceKm: trip.distance_km, mileageKmplX10: truck.mileage_kmpl_x10, fills: fillsOf(rows), sharePct: rules.bachatSharePct }) : null;
  return {
    days,
    perDay: rules.bhattaPerDayInr,
    bhatta: days * rules.bhattaPerDayInr,
    share: bachat ? rules.bachatSharePct : 0,
    litresX10: bachat ? Math.round(bachat.savedLitres * 10) : 0,
    inam: bachat?.inamInr ?? 0,
  };
}

/** Fixes a settled trip's pay from the fleet's rules at `at` (closeTrip, and the sample history). */
export function recordTripPay(tripId: number, at: number, db: DB = getDb()): void {
  const trip = getTrip(tripId, db);
  if (!trip) throw new RepoError("not_found", `trip ${tripId} not found`);
  const pay = payAtClose(trip, at, db);
  db.prepare(
    `UPDATE trips SET pay_days = ?, bhatta_per_day_inr = ?, bhatta_inr = ?, bachat_share_pct = ?, bachat_litres_x10 = ?, bachat_inr = ?
     WHERE id = ?`,
  ).run(pay.days, pay.perDay, pay.bhatta, pay.share, pay.litresX10, pay.inam, tripId);
}

/** The driver's answer about a settled trip of his own truck: he got the money, or not. */
export function setDriverAck(userId: number, tripId: number, ack: PayAck, now: number = Date.now(), db: DB = getDb()): Trip {
  requireId(tripId, "tripId");
  const trip = getTrip(tripId, db);
  if (!trip || trip.driver_id !== userId) throw new RepoError("not_found", `trip ${tripId} not found`);
  if (trip.status !== "closed") throw new RepoError("invalid", "only a settled trip can be confirmed");
  db.prepare("UPDATE trips SET driver_ack = ?, driver_ack_at = ? WHERE id = ?").run(ack, now, tripId);
  return getTrip(tripId, db)!;
}

/** The truck's most recently settled trip, if it was settled within `withinMs`. */
export function lastSettledTrip(truckId: number, now: number, withinMs: number, db: DB = getDb()): Trip | null {
  const trip = db
    .prepare("SELECT * FROM trips WHERE truck_id = ? AND status = 'closed' ORDER BY closed_at DESC, id DESC LIMIT 1")
    .get(truckId) as Trip | undefined;
  return trip && trip.closed_at !== null && now - trip.closed_at <= withinMs ? trip : null;
}

/** Everything the driver screen header needs; null if the truck does not exist. */
export function getDriverView(truckId: number, db: DB = getDb()): DriverView | null {
  const truck = getTruck(truckId, db);
  if (!truck) return null;
  const trip = currentTrip(truckId, db);
  const totals = trip ? getTripTotals(trip.id, db) : null;
  return {
    truck,
    driver: driverForTruck(truckId, db),
    trip,
    totals,
    balanceInr: totals ? totals.balanceInr : null,
  };
}

/** Confirmed spends (not advances, not freight) for a truck since `sinceMs`. */
export function spendSince(truckId: number, sinceMs: number, db: DB = getDb()): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(amount_inr), 0) AS total FROM entries
       WHERE truck_id = ? AND status = 'confirmed' AND created_at >= ?
         AND category IN (${SPEND_IN_SQL})`,
    )
    .get(truckId, sinceMs, ...SPEND_CATEGORIES) as { total: number };
  return row.total;
}

function summaries(ids: readonly number[], db: DB): TruckSummary[] {
  const todayStart = istDayStart();
  return ids.map((id) => ({
    ...(getDriverView(id, db) as DriverView),
    todaySpendInr: spendSince(id, todayStart, db),
  }));
}

/** One card per truck (every fleet), in id order. Routes use listFleetTrucks. */
export function listTrucks(db: DB = getDb()): TruckSummary[] {
  const ids = db.prepare("SELECT id FROM trucks ORDER BY id").all() as { id: number }[];
  return summaries(ids.map((r) => r.id), db);
}

/** One card per truck of one fleet, in id order. */
export function listFleetTrucks(fleetId: number, db: DB = getDb()): TruckSummary[] {
  const ids = db.prepare("SELECT id FROM trucks WHERE fleet_id = ? ORDER BY id").all(fleetId) as { id: number }[];
  return summaries(ids.map((r) => r.id), db);
}

export interface ListEntriesFilter {
  /** Only entries on this fleet's trucks. */
  fleetId?: number;
  truckId?: number;
  tripId?: number;
  /** Only entries created at or after this time (epoch ms). */
  since?: number;
  status?: EntryStatus;
  /** Max rows, newest first. Default 500, capped at 2000. */
  limit?: number;
}

/** Ledger rows, newest first, with truck plate and driver name joined in. */
export function listEntries(filter: ListEntriesFilter = {}, db: DB = getDb()): LedgerEntry[] {
  const where: string[] = [];
  const args: (number | string)[] = [];
  if (filter.fleetId !== undefined) {
    where.push("t.fleet_id = ?");
    args.push(filter.fleetId);
  }
  if (filter.truckId !== undefined) {
    where.push("e.truck_id = ?");
    args.push(filter.truckId);
  }
  if (filter.tripId !== undefined) {
    where.push("e.trip_id = ?");
    args.push(filter.tripId);
  }
  if (filter.since !== undefined) {
    if (!Number.isFinite(filter.since)) throw new RepoError("invalid", "since must be epoch milliseconds");
    where.push("e.created_at >= ?");
    args.push(filter.since);
  }
  if (filter.status !== undefined) {
    where.push("e.status = ?");
    args.push(filter.status);
  }
  const limit = Math.min(Math.max(Math.trunc(filter.limit ?? 500), 1), 2000);
  const sql = `
    SELECT e.*, t.plate AS truck_plate, t.name AS truck_name, COALESCE(u.name, d.name) AS driver_name
    FROM entries e
    JOIN trucks t ON t.id = e.truck_id
    LEFT JOIN users u ON u.id = e.driver_user_id
    LEFT JOIN drivers d ON d.id = e.driver_id
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY e.created_at DESC, e.id DESC
    LIMIT ${limit}`;
  return db.prepare(sql).all(...args) as LedgerEntry[];
}

/**
 * Most recent CONFIRMED entry on this truck with the same category and amount
 * created within the last `withinMs` (e.g. 2 * 60_000), or null.
 * Used to ask "Ye pehle wala hi hai?" before saving a possible duplicate.
 */
export function findRecentDuplicate(
  truckId: number,
  category: Category,
  amountInr: number,
  withinMs: number,
  db: DB = getDb(),
): Entry | null {
  const since = Date.now() - Math.max(0, withinMs);
  return (
    (db
      .prepare(
        `SELECT * FROM entries
         WHERE truck_id = ? AND category = ? AND amount_inr = ?
           AND status = 'confirmed' AND created_at >= ?
         ORDER BY created_at DESC, id DESC LIMIT 1`,
      )
      .get(truckId, category, amountInr, since) as Entry | undefined) ?? null
  );
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/**
 * Saves entries the driver has ALREADY confirmed (by voice or ✓). All or
 * nothing: if any entry is invalid or the trip is closed, nothing is written.
 * `audioPath` is relative to DATA_DIR (e.g. "audio/<clip>.webm") or null.
 *
 * With `replaces` this is a correction: the old row is marked cancelled in the same
 * step, and the corrected copy keeps its time and place (yesterday's diesel stays
 * yesterday's) and its voice note and bill photo, unless new ones came with it. A row
 * that was already changed or cancelled is refused, so nothing is counted twice.
 */
/** How a save is told apart from a repeat of itself, and when the driver confirmed it. */
export interface SaveOptions {
  /** The phone's one-time key for this save, with the signed-in driver it belongs to. */
  saveKey?: { userId: number; key: string } | null;
  /** When the driver said yes (ms), for a save the phone kept while offline. */
  confirmedAt?: number | null;
  /** Bill numbers beside `entries` (lib/bills.ts): parts with the same number become one bill. */
  bills?: readonly (number | null)[] | null;
  /** With `replaces`: the old row was one part of a bill, and the whole bill is being replaced. */
  replaceBill?: boolean;
}

/** A save kept on the phone is dated when the driver confirmed it, at most this far back. */
export const MAX_OFFLINE_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The time to store for a new entry: the phone's confirm time when it is believable
 * (not in the future, not before the trip began, not older than MAX_OFFLINE_AGE_MS),
 * else now. A phone with a wrong clock can never move an entry outside its trip.
 */
export function entryTime(confirmedAt: number | null | undefined, tripOpenedAt: number, now: number = Date.now()): number {
  if (typeof confirmedAt !== "number" || !Number.isSafeInteger(confirmedAt)) return now;
  if (confirmedAt > now || now - confirmedAt > MAX_OFFLINE_AGE_MS) return now;
  return Math.max(confirmedAt, tripOpenedAt);
}

/** The entries an earlier save with this key made, or null when the key is new. */
export function entriesForSaveKey(userId: number, key: string, db: DB = getDb()): Entry[] | null {
  const row = db.prepare("SELECT entry_ids FROM save_keys WHERE user_id = ? AND key = ?").get(userId, key) as
    | { entry_ids: string }
    | undefined;
  if (!row) return null;
  const ids = JSON.parse(row.entry_ids) as number[];
  return ids.map((id) => getEntry(id, db)).filter((e): e is Entry => e !== null);
}

export function insertConfirmedEntries(
  tripId: number,
  entries: readonly ParsedEntry[],
  transcript: string,
  audioPath: string | null,
  db: DB = getDb(),
  location: { lat: number; lng: number } | null = null,
  photoPath: string | null = null,
  replaces: number | null = null,
  options: SaveOptions = {},
): Entry[] {
  requireId(tripId, "tripId");
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new RepoError("invalid", "at least one entry is required");
  }
  if (typeof transcript !== "string") throw new RepoError("invalid", "transcript must be text");
  if (audioPath !== null && (typeof audioPath !== "string" || !isSafeAudioPath(audioPath))) {
    throw new RepoError("invalid", "audioPath must be a relative path inside DATA_DIR");
  }
  const clean = entries.map(validateEntry);

  const insert = db.prepare(
    `INSERT INTO entries (trip_id, truck_id, driver_user_id, category, amount_inr, quantity, unit,
       place, vehicle, payment_mode, counterparty, transcript, status, audio_path, created_at, lat, lng, photo_path)
     VALUES (@trip_id, @truck_id, @driver_user_id, @category, @amount_inr, @quantity, @unit,
       @place, @vehicle, @payment_mode, @counterparty, @transcript, 'confirmed', @audio_path, @created_at, @lat, @lng, @photo_path)`,
  );

  const saveKey = options.saveKey ?? null;
  return db.transaction(() => {
    // Checked inside the transaction too: two copies of one save sent at once
    // (the live try and the offline queue) cannot both get in.
    if (saveKey && entriesForSaveKey(saveKey.userId, saveKey.key, db) !== null) {
      throw new RepoError("already_saved", "this save was already made");
    }
    const trip = getTrip(tripId, db);
    if (!trip) throw new RepoError("not_found", `trip ${tripId} not found`);
    if (trip.status !== "open") throw new RepoError("trip_closed", `trip ${tripId} is closed`);
    // The recorder is the truck's assigned driver: the route only lets that
    // driver post here. A trip started with no driver remembers this one.
    const driver = driverForTruck(trip.truck_id, db);
    if (driver && trip.driver_id === null) {
      db.prepare("UPDATE trips SET driver_id = ? WHERE id = ?").run(driver.id, trip.id);
    }
    const old = replaces === null ? null : getEntry(replaces, db);
    if (replaces !== null && (old?.trip_id !== trip.id || old.status !== "confirmed")) {
      throw new RepoError("already_changed", `entry ${replaces} was already changed`);
    }
    if (old) {
      const cancel = db.prepare("UPDATE entries SET status = 'cancelled', cancelled_at = ? WHERE id = ?");
      const at = Date.now();
      for (const id of options.replaceBill ? billPartIds(old, db) : [old.id]) cancel.run(at, id);
    }
    const createdAt = old?.created_at ?? entryTime(options.confirmedAt, trip.opened_at);
    const at = old ?? location;
    const ids = clean.map(
      (e) =>
        insert.run({
          ...e,
          trip_id: trip.id,
          truck_id: trip.truck_id,
          driver_user_id: driver?.id ?? null,
          transcript: transcript.trim(),
          audio_path: audioPath ?? old?.audio_path ?? null,
          created_at: createdAt,
          lat: at?.lat ?? null,
          lng: at?.lng ?? null,
          photo_path: photoPath ?? old?.photo_path ?? null,
        }).lastInsertRowid as number,
    );
    // Parts of one bill paid two ways: each gets the id of the bill's first part.
    const bills = validBills(ids, options.bills ?? undefined);
    if (bills) {
      const firstOf = new Map<number, number>();
      const setBill = db.prepare("UPDATE entries SET bill_id = ? WHERE id = ?");
      ids.forEach((id, i) => {
        const b = bills[i];
        if (b === null) return;
        if (!firstOf.has(b)) firstOf.set(b, id);
        setBill.run(firstOf.get(b)!, id);
      });
    }
    if (saveKey) {
      db.prepare("INSERT INTO save_keys (user_id, key, entry_ids, created_at) VALUES (?, ?, ?, ?)").run(
        saveKey.userId,
        saveKey.key,
        JSON.stringify(ids),
        Date.now(),
      );
    }
    return ids.map((id) => getEntry(id, db) as Entry);
  })();
}

/**
 * Marks an entry cancelled (the row stays for the audit trail). Cancelling an
 * already-cancelled entry is a no-op. Entries on a closed trip cannot change.
 */
export function cancelEntry(entryId: number, db: DB = getDb(), options: { wholeBill?: boolean } = {}): Entry {
  requireId(entryId, "entryId");
  return db.transaction(() => {
    const entry = getEntry(entryId, db);
    if (!entry) throw new RepoError("not_found", `entry ${entryId} not found`);
    const trip = getTrip(entry.trip_id, db);
    if (trip?.status !== "open") throw new RepoError("trip_closed", `trip ${entry.trip_id} is closed`);
    if (entry.status === "cancelled") return entry;
    const cancel = db.prepare("UPDATE entries SET status = 'cancelled', cancelled_at = ? WHERE id = ?");
    const at = Date.now();
    for (const id of options.wholeBill ? billPartIds(entry, db) : [entryId]) cancel.run(at, id);
    return getEntry(entryId, db) as Entry;
  })();
}

/** The confirmed rows of the bill `entry` is part of (on its trip), or just its own id. */
function billPartIds(entry: Entry, db: DB): number[] {
  if (entry.bill_id === null || entry.bill_id === undefined) return [entry.id];
  const rows = db
    .prepare("SELECT id FROM entries WHERE trip_id = ? AND bill_id = ? AND status = 'confirmed'")
    .all(entry.trip_id, entry.bill_id) as Array<{ id: number }>;
  const ids = rows.map((r) => r.id);
  return ids.includes(entry.id) ? ids : [entry.id, ...ids];
}

/**
 * Settles a trip: records the freight received at settlement (whole rupees,
 * 0 allowed; added to any freight_received entries) and makes the trip
 * read-only. Closing twice throws `already_closed`.
 */
export function closeTrip(tripId: number, freightInr: number, db: DB = getDb()): TripTotals {
  requireId(tripId, "tripId");
  try {
    assertRupeesOrZero(freightInr, "freightInr");
  } catch (err) {
    throw new RepoError("invalid", (err as Error).message);
  }
  return db.transaction(() => {
    const trip = getTrip(tripId, db);
    if (!trip) throw new RepoError("not_found", `trip ${tripId} not found`);
    if (trip.status === "closed") throw new RepoError("already_closed", `trip ${tripId} is already closed`);
    const at = Date.now();
    db.prepare("UPDATE trips SET status = 'closed', closed_at = ?, freight_inr = ? WHERE id = ? AND status = 'open'").run(at, freightInr, tripId);
    recordTripPay(tripId, at, db);
    return getTripTotals(tripId, db, at) as TripTotals;
  })();
}

/**
 * DEMO ONLY: wipes every table (accounts and fleets too) and re-inserts the
 * seed (fresh ids from 1).
 * This is the one place rows are deleted, used by the "Reset demo data"
 * button. Returns the audio paths that were referenced so the caller can
 * remove the clip files from DATA_DIR.
 */
export function resetDemoData(db: DB = getDb()): { audioPaths: string[] } {
  return db.transaction(() => {
    const audioPaths = (
      db.prepare("SELECT DISTINCT audio_path FROM entries WHERE audio_path IS NOT NULL").all() as {
        audio_path: string;
      }[]
    ).map((r) => r.audio_path);
    // Order matters: foreign keys are on, and fleets <-> users point at each other.
    db.exec(`
      DELETE FROM trip_photos;
      DELETE FROM locations;
      DELETE FROM truck_docs;
      DELETE FROM entries;
      DELETE FROM trips;
      DELETE FROM drivers;
      DELETE FROM trucks;
      UPDATE fleets SET owner_user_id = NULL;
      DELETE FROM users;
      DELETE FROM fleets;
      DELETE FROM owners;
      DELETE FROM sqlite_sequence;
    `);
    insertSeed(db);
    return { audioPaths };
  })();
}

// ---------------------------------------------------------------------------
// Accounts and fleet (docs/V2_CONTRACT.md §3)
// Users are never deleted: removing a driver sets status = 'removed' and
// unassigns his truck; his ledger rows keep pointing at him.
// ---------------------------------------------------------------------------

export function getUser(userId: number, db: DB = getDb()): User | null {
  return (db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as User | undefined) ?? null;
}

/** `username` must already be cleaned (lower case). */
export function getUserByUsername(username: string, db: DB = getDb()): User | null {
  return (db.prepare("SELECT * FROM users WHERE username = ?").get(username) as User | undefined) ?? null;
}

export function getFleet(fleetId: number, db: DB = getDb()): Fleet | null {
  return (db.prepare("SELECT * FROM fleets WHERE id = ?").get(fleetId) as Fleet | undefined) ?? null;
}

export function getFleetByJoinCode(joinCode: string, db: DB = getDb()): Fleet | null {
  return (db.prepare("SELECT * FROM fleets WHERE join_code = ?").get(joinCode) as Fleet | undefined) ?? null;
}

/** Inputs are already cleaned by auth/validate.ts (the routes do that). */
export interface NewAccount {
  name: string;
  username: string;
  pin: string;
  lang: AppLang;
}

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string })?.code === "SQLITE_CONSTRAINT_UNIQUE";
}

function assertUsernameFree(username: string, db: DB): void {
  if (getUserByUsername(username, db)) throw new RepoError("username_taken", `username ${username} is taken`);
}

/** Owner sign-up: creates the fleet (with a fresh join code) and its owner in one transaction. */
export function createOwnerAccount(
  account: NewAccount & { fleetName: string },
  db: DB = getDb(),
): { user: User; fleet: Fleet } {
  const pin = hashPin(account.pin); // slow on purpose, so done before the transaction
  try {
    return db.transaction(() => {
      assertUsernameFree(account.username, db);
      const now = Date.now();
      const fleetId = insertFleet(db, account.fleetName, uniqueJoinCode(db), now);
      const userId = insertUser(db, { role: "owner", ...account, fleetId, pin }, now);
      db.prepare("UPDATE fleets SET owner_user_id = ? WHERE id = ?").run(userId, fleetId);
      return { user: getUser(userId, db) as User, fleet: getFleet(fleetId, db) as Fleet };
    })();
  } catch (err) {
    if (isUniqueViolation(err)) throw new RepoError("username_taken", `username ${account.username} is taken`);
    throw err;
  }
}

/** Driver sign-up with a join code. Unknown code → not_found. */
export function createDriverAccount(
  account: NewAccount & { joinCode: string },
  db: DB = getDb(),
): { user: User; fleet: Fleet } {
  const pin = hashPin(account.pin);
  try {
    return db.transaction(() => {
      const fleet = getFleetByJoinCode(account.joinCode, db);
      if (!fleet) throw new RepoError("not_found", "no fleet has this join code");
      assertUsernameFree(account.username, db);
      const userId = insertUser(db, { role: "driver", ...account, fleetId: fleet.id, pin });
      return { user: getUser(userId, db) as User, fleet };
    })();
  } catch (err) {
    if (isUniqueViolation(err)) throw new RepoError("username_taken", `username ${account.username} is taken`);
    throw err;
  }
}

export function setUserLang(userId: number, lang: AppLang, db: DB = getDb()): User {
  db.prepare("UPDATE users SET lang = ? WHERE id = ?").run(lang, userId);
  const user = getUser(userId, db);
  if (!user) throw new RepoError("not_found", `user ${userId} not found`);
  return user;
}

/** Sets the language the app listens and speaks in for this user; null = the same as the screen's. */
export function setUserVoiceLang(userId: number, voiceLang: AppLang | null, db: DB = getDb()): User {
  if (voiceLang !== null && !isAppLang(voiceLang)) throw new RepoError("invalid", "voiceLang: one of the 10 app languages");
  db.prepare("UPDATE users SET voice_lang = ? WHERE id = ?").run(voiceLang, userId);
  const user = getUser(userId, db);
  if (!user) throw new RepoError("not_found", `user ${userId} not found`);
  return user;
}

/** The truck assigned to this driver, or null. */
export function assignedTruck(userId: number, db: DB = getDb()): Truck | null {
  return (db.prepare("SELECT * FROM trucks WHERE driver_id = ?").get(userId) as Truck | undefined) ?? null;
}

/** The truck's open trip, or null (a truck has at most one). */
export function openTripOf(truckId: number, db: DB = getDb()): Trip | null {
  return (
    (db
      .prepare("SELECT * FROM trips WHERE truck_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1")
      .get(truckId) as Trip | undefined) ?? null
  );
}

/** Drivers of a fleet, active first, then removed (kept so old ledger names make sense). */
export function listFleetDrivers(fleetId: number, db: DB = getDb()): FleetDriver[] {
  return db
    .prepare(
      `SELECT u.id, u.name, u.username, u.lang, u.status, t.id AS truck_id
       FROM users u LEFT JOIN trucks t ON t.driver_id = u.id
       WHERE u.fleet_id = ? AND u.role = 'driver'
       ORDER BY (u.status = 'removed'), u.id`,
    )
    .all(fleetId) as FleetDriver[];
}

/** The fleet's truck rows, in id order (the card view with totals is listFleetTrucks). */
export function listFleetTruckRows(fleetId: number, db: DB = getDb()): Truck[] {
  return db.prepare("SELECT * FROM trucks WHERE fleet_id = ? ORDER BY id").all(fleetId) as Truck[];
}

/** A truck of this fleet, or not_found (also for another fleet's truck, so ids are not revealed). */
function fleetTruck(fleetId: number, truckId: number, db: DB): Truck {
  requireId(truckId, "truckId");
  const truck = getTruck(truckId, db);
  if (!truck || truck.fleet_id !== fleetId) throw new RepoError("not_found", `truck ${truckId} not found`);
  return truck;
}

/** A driver of this fleet, or not_found. */
function fleetDriverUser(fleetId: number, driverId: number, db: DB): User {
  requireId(driverId, "driverId");
  const user = getUser(driverId, db);
  if (!user || user.fleet_id !== fleetId || user.role !== "driver") {
    throw new RepoError("not_found", `driver ${driverId} not found`);
  }
  return user;
}

/** Adds a truck to the fleet. The plate must be new (spaces ignored, so "TS08UA4521" = "TS08 UA 4521"). */
export function addTruck(
  fleetId: number,
  plate: string,
  mileageKmplX10: number,
  db: DB = getDb(),
  rawName: unknown = null,
): Truck {
  const name = cleanTruckName(rawName);
  if (!Number.isSafeInteger(mileageKmplX10) || mileageKmplX10 <= 0) {
    throw new RepoError("invalid", "mileage must be a positive number");
  }
  try {
    return db.transaction(() => {
      const fleet = getFleet(fleetId, db);
      if (!fleet) throw new RepoError("not_found", `fleet ${fleetId} not found`);
      const same = db.prepare("SELECT id FROM trucks WHERE REPLACE(plate, ' ', '') = ?").get(plateKey(plate));
      if (same) throw new RepoError("plate_taken", `truck ${plate} already exists`);
      const id = db
        .prepare("INSERT INTO trucks (owner_id, plate, mileage_kmpl_x10, fleet_id, name) VALUES (?, ?, ?, ?, ?)")
        .run(fleet.legacy_owner_id, plate, mileageKmplX10, fleetId, name).lastInsertRowid as number;
      return getTruck(id, db) as Truck;
    })();
  } catch (err) {
    if (isUniqueViolation(err)) throw new RepoError("plate_taken", `truck ${plate} already exists`);
    throw err;
  }
}

/**
 * Assigns a truck to an active driver of the same fleet, or unassigns it
 * (driverId null). One driver per truck and one truck per driver: a driver
 * who already had another truck is moved off it. An open trip stays with
 * the truck; the new driver records on it from now on.
 */
export function assignTruck(fleetId: number, truckId: number, driverId: number | null, db: DB = getDb()): Truck {
  return db.transaction(() => {
    fleetTruck(fleetId, truckId, db);
    if (driverId === null) {
      db.prepare("UPDATE trucks SET driver_id = NULL WHERE id = ?").run(truckId);
    } else {
      const driver = fleetDriverUser(fleetId, driverId, db);
      if (driver.status !== "active") throw new RepoError("driver_removed", `driver ${driverId} was removed`);
      db.prepare("UPDATE trucks SET driver_id = NULL WHERE driver_id = ? AND id <> ?").run(driverId, truckId);
      db.prepare("UPDATE trucks SET driver_id = ? WHERE id = ?").run(driverId, truckId);
    }
    return getTruck(truckId, db) as Truck;
  })();
}

/** Longest truck name the cards can show without wrapping badly. */
export const TRUCK_NAME_MAX = 24;

/** A truck name trimmed with inner spaces collapsed; null for an empty name; throws when too long. */
export function cleanTruckName(raw: unknown): string | null {
  if (raw === null) return null;
  if (typeof raw !== "string") throw new RepoError("invalid", "name must be text or null");
  const name = raw.trim().replace(/\s+/g, " ");
  if (name === "") return null;
  if ([...name].length > TRUCK_NAME_MAX) throw new RepoError("invalid", `name: at most ${TRUCK_NAME_MAX} characters`);
  return name;
}

/** Sets or clears (null) a truck's friendly name. The plate never changes. */
export function renameTruck(fleetId: number, truckId: number, name: unknown, db: DB = getDb()): Truck {
  const clean = cleanTruckName(name);
  fleetTruck(fleetId, truckId, db);
  db.prepare("UPDATE trucks SET name = ? WHERE id = ?").run(clean, truckId);
  return getTruck(truckId, db) as Truck;
}

/**
 * One-tap remove: the driver can no longer sign in and his truck is
 * unassigned. The users row and every ledger row stay. Removing twice is a no-op.
 */
export function removeDriver(fleetId: number, driverId: number, db: DB = getDb()): FleetDriver {
  return db.transaction(() => {
    const driver = fleetDriverUser(fleetId, driverId, db);
    if (driver.status === "active") {
      db.prepare("UPDATE users SET status = 'removed', removed_at = ? WHERE id = ?").run(Date.now(), driverId);
      db.prepare("UPDATE trucks SET driver_id = NULL WHERE driver_id = ?").run(driverId);
    }
    return listFleetDrivers(fleetId, db).find((d) => d.id === driverId) as FleetDriver;
  })();
}

/** Inputs are cleaned by the route; repo re-checks the numbers. */
export interface NewTrip {
  truckId: number;
  fromCity: string;
  toCity: string;
  distanceKm: number;
  advanceInr: number;
}

/** Starts a trip on a fleet truck. A truck with an open trip → trip_open (settle it first). */
export function startTrip(fleetId: number, input: NewTrip, db: DB = getDb()): Trip {
  if (!Number.isSafeInteger(input.distanceKm) || input.distanceKm <= 0) {
    throw new RepoError("invalid", "distanceKm must be a whole number above 0");
  }
  try {
    assertRupeesOrZero(input.advanceInr, "advanceInr");
  } catch (err) {
    throw new RepoError("invalid", (err as Error).message);
  }
  return db.transaction(() => {
    const truck = fleetTruck(fleetId, input.truckId, db);
    if (openTripOf(truck.id, db)) throw new RepoError("trip_open", `truck ${truck.plate} already has an open trip`);
    const id = db
      .prepare(
        `INSERT INTO trips (truck_id, from_city, to_city, distance_km, advance_inr, opened_at, driver_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(truck.id, input.fromCity, input.toCity, input.distanceKm, input.advanceInr, Date.now(), truck.driver_id)
      .lastInsertRowid as number;
    return getTrip(id, db) as Trip;
  })();
}
