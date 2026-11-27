// Every database query in the app lives here, so API routes stay thin.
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
import { getDb, insertSeed, type DB } from "@/lib/db";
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
  owner_id: number;
  plate: string;
  /** km per litre × 10 (35 = 3.5 km/l), kept integer to avoid float rounding. */
  mileage_kmpl_x10: number;
}

export interface Driver {
  id: number;
  name: string;
  lang: Lang;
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
}

/** One ledger row. Same field names as ParsedEntry plus bookkeeping columns. */
export interface Entry extends ParsedEntry {
  id: number;
  trip_id: number;
  truck_id: number;
  driver_id: number | null;
  transcript: string;
  status: EntryStatus;
  /** Clip path relative to DATA_DIR (e.g. "audio/12.webm"), or null if no clip. */
  audio_path: string | null;
  /** Milliseconds since epoch (UTC). */
  created_at: number;
  cancelled_at: number | null;
}

/** Entry plus the names the owner's ledger table shows. */
export interface LedgerEntry extends Entry {
  truck_plate: string;
  driver_name: string | null;
}

export interface TripTotals extends TripMoney {
  tripId: number;
  status: TripStatus;
  confirmedCount: number;
  cancelledCount: number;
}

export interface DriverView {
  truck: Truck;
  driver: Driver | null;
  /** The open trip, or the most recent closed one if none is open. */
  trip: Trip | null;
  totals: TripTotals | null;
  /** Shortcut for totals.balanceInr (null when the truck has no trip). */
  balanceInr: number | null;
}

export interface TruckSummary extends DriverView {
  /** Confirmed spends for this truck since midnight IST today (any trip). */
  todaySpendInr: number;
}

export type RepoErrorCode = "not_found" | "invalid" | "trip_closed" | "already_closed";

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

const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+5:30, no daylight saving
const DAY_MS = 24 * 60 * 60 * 1000;

/** Epoch ms of the most recent midnight in India (IST) at or before `nowMs`. */
export function istDayStart(nowMs: number = Date.now()): number {
  return Math.floor((nowMs + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS;
}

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

function driverForTruck(truckId: number, db: DB): Driver | null {
  return (
    (db.prepare("SELECT * FROM drivers WHERE truck_id = ? ORDER BY id LIMIT 1").get(truckId) as
      | Driver
      | undefined) ?? null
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

/** Money totals for a trip from its confirmed entries; null if the trip does not exist. */
export function getTripTotals(tripId: number, db: DB = getDb()): TripTotals | null {
  const trip = getTrip(tripId, db);
  if (!trip) return null;
  const rows = db
    .prepare("SELECT category, amount_inr, status FROM entries WHERE trip_id = ?")
    .all(tripId) as { category: Category; amount_inr: number; status: EntryStatus }[];
  const confirmed = rows.filter((r) => r.status === "confirmed");
  return {
    ...computeTripMoney(trip.advance_inr, confirmed, trip.freight_inr),
    tripId: trip.id,
    status: trip.status,
    confirmedCount: confirmed.length,
    cancelledCount: rows.length - confirmed.length,
  };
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

/** One card per truck for the owner screen, in id order. */
export function listTrucks(db: DB = getDb()): TruckSummary[] {
  const ids = db.prepare("SELECT id FROM trucks ORDER BY id").all() as { id: number }[];
  const todayStart = istDayStart();
  return ids.map(({ id }) => ({
    ...(getDriverView(id, db) as DriverView),
    todaySpendInr: spendSince(id, todayStart, db),
  }));
}

export interface ListEntriesFilter {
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
    SELECT e.*, t.plate AS truck_plate, d.name AS driver_name
    FROM entries e
    JOIN trucks t ON t.id = e.truck_id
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
 */
export function insertConfirmedEntries(
  tripId: number,
  entries: readonly ParsedEntry[],
  transcript: string,
  audioPath: string | null,
  db: DB = getDb(),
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
    `INSERT INTO entries (trip_id, truck_id, driver_id, category, amount_inr, quantity, unit,
       place, vehicle, payment_mode, counterparty, transcript, status, audio_path, created_at)
     VALUES (@trip_id, @truck_id, @driver_id, @category, @amount_inr, @quantity, @unit,
       @place, @vehicle, @payment_mode, @counterparty, @transcript, 'confirmed', @audio_path, @created_at)`,
  );

  return db.transaction(() => {
    const trip = getTrip(tripId, db);
    if (!trip) throw new RepoError("not_found", `trip ${tripId} not found`);
    if (trip.status !== "open") throw new RepoError("trip_closed", `trip ${tripId} is closed`);
    const driver = driverForTruck(trip.truck_id, db);
    const createdAt = Date.now();
    const ids = clean.map(
      (e) =>
        insert.run({
          ...e,
          trip_id: trip.id,
          truck_id: trip.truck_id,
          driver_id: driver?.id ?? null,
          transcript: transcript.trim(),
          audio_path: audioPath,
          created_at: createdAt,
        }).lastInsertRowid as number,
    );
    return ids.map((id) => getEntry(id, db) as Entry);
  })();
}

/**
 * Marks an entry cancelled (the row stays for the audit trail). Cancelling an
 * already-cancelled entry is a no-op. Entries on a closed trip cannot change.
 */
export function cancelEntry(entryId: number, db: DB = getDb()): Entry {
  requireId(entryId, "entryId");
  return db.transaction(() => {
    const entry = getEntry(entryId, db);
    if (!entry) throw new RepoError("not_found", `entry ${entryId} not found`);
    const trip = getTrip(entry.trip_id, db);
    if (trip?.status !== "open") throw new RepoError("trip_closed", `trip ${entry.trip_id} is closed`);
    if (entry.status === "cancelled") return entry;
    db.prepare("UPDATE entries SET status = 'cancelled', cancelled_at = ? WHERE id = ?").run(
      Date.now(),
      entryId,
    );
    return getEntry(entryId, db) as Entry;
  })();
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
    db.prepare(
      "UPDATE trips SET status = 'closed', closed_at = ?, freight_inr = ? WHERE id = ? AND status = 'open'",
    ).run(Date.now(), freightInr, tripId);
    return getTripTotals(tripId, db) as TripTotals;
  })();
}

/**
 * DEMO ONLY: wipes every table and re-inserts the seed (fresh ids from 1).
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
    db.exec(`
      DELETE FROM entries;
      DELETE FROM trips;
      DELETE FROM drivers;
      DELETE FROM trucks;
      DELETE FROM owners;
      DELETE FROM sqlite_sequence;
    `);
    insertSeed(db);
    return { audioPaths };
  })();
}
