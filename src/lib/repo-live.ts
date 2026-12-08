// Queries for driver location, truck papers, PIN reset and the rows reports are
// built from. Same rules as repo.ts: the connection is the last argument,
// writers throw RepoError, money is whole rupees. Server-only.

import { hashPin } from "@/lib/auth/pin";
import { getDb, type DB } from "@/lib/db";
import { assignedTruck, getTruck, getUser, openTripOf, RepoError, type LedgerEntry, type Trip, type User } from "@/lib/repo";
import { DOC_KINDS, type DocKind } from "@/lib/types";

// ---------------------------------------------------------------------------
// Driver location
// ---------------------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
/** Location points are dropped after this long; ledger rows are never dropped. */
export const LOCATION_KEEP_DAYS = 30;
/** Points closer together than this are skipped (the phone sends about one a minute). */
export const LOCATION_MIN_GAP_MS = 20_000;

export interface LocationRow {
  id: number;
  user_id: number;
  truck_id: number;
  trip_id: number;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  speed_kmph: number | null;
  recorded_at: number;
}

export interface NewLocation {
  lat: number;
  lng: number;
  accuracyM: number | null;
  speedKmph: number | null;
}

/** The driver's own choice. Turning it off also removes the points already stored for him. */
export function setShareLocation(userId: number, on: boolean, db: DB = getDb()): User {
  return db.transaction(() => {
    db.prepare("UPDATE users SET share_location = ? WHERE id = ?").run(on ? 1 : 0, userId);
    if (!on) db.prepare("DELETE FROM locations WHERE user_id = ?").run(userId);
    const user = getUser(userId, db);
    if (!user) throw new RepoError("not_found", `user ${userId} not found`);
    return user;
  })();
}

/**
 * Stores one position for a driver who shares his location and whose truck is
 * on an open trip. Returns false (nothing stored) when sharing is off, there
 * is no open trip, or the last point is only seconds old.
 */
export function addLocation(userId: number, p: NewLocation, now: number = Date.now(), db: DB = getDb()): boolean {
  return db.transaction(() => {
    if (getUser(userId, db)?.share_location !== 1) return false;
    const truck = assignedTruck(userId, db);
    const trip = truck ? openTripOf(truck.id, db) : null;
    if (!truck || !trip) return false;
    const last = tripTrail(trip.id, userId, 1, db)[0];
    if (last && now - last.recorded_at < LOCATION_MIN_GAP_MS) return false;
    db.prepare(
      `INSERT INTO locations (user_id, truck_id, trip_id, lat, lng, accuracy_m, speed_kmph, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(userId, truck.id, trip.id, p.lat, p.lng, p.accuracyM, p.speedKmph, now);
    db.prepare("DELETE FROM locations WHERE recorded_at < ?").run(now - LOCATION_KEEP_DAYS * DAY);
    return true;
  })();
}

/** The newest `limit` points of a trip by one driver, oldest first. */
export function tripTrail(tripId: number, userId: number, limit = 200, db: DB = getDb()): LocationRow[] {
  const rows = db
    .prepare("SELECT * FROM locations WHERE trip_id = ? AND user_id = ? ORDER BY recorded_at DESC, id DESC LIMIT ?")
    .all(tripId, userId, limit) as LocationRow[];
  return rows.reverse();
}

// ---------------------------------------------------------------------------
// Truck papers
// ---------------------------------------------------------------------------

export interface TruckDoc {
  truck_id: number;
  kind: DocKind;
  expires_on: string;
}

/** 'YYYY-MM-DD' that is a real calendar date, else null. */
export function cleanDate(raw: unknown): string | null {
  if (typeof raw !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(raw)) return null;
  const d = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === raw ? raw : null;
}

export function listFleetDocs(fleetId: number, db: DB = getDb()): TruckDoc[] {
  return db
    .prepare(
      `SELECT d.* FROM truck_docs d JOIN trucks t ON t.id = d.truck_id
       WHERE t.fleet_id = ? ORDER BY d.expires_on, d.truck_id, d.kind`,
    )
    .all(fleetId) as TruckDoc[];
}

/** Sets (or clears, with null) expiry dates on one truck of this fleet. All or nothing. */
export function setTruckDocs(fleetId: number, truckId: number, raw: unknown, db: DB = getDb()): void {
  const truck = getTruck(truckId, db);
  if (!truck || truck.fleet_id !== fleetId) throw new RepoError("not_found", `truck ${truckId} not found`);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new RepoError("invalid", "docs must be an object");
  const changes = Object.entries(raw).map(([kind, value]) => {
    if (!DOC_KINDS.includes(kind as DocKind)) throw new RepoError("invalid", `unknown paper: ${kind}`);
    const clear = value === null || value === "";
    const date = clear ? null : cleanDate(value);
    if (!clear && date === null) throw new RepoError("invalid", `${kind}: use YYYY-MM-DD`);
    return { kind: kind as DocKind, date };
  });
  db.transaction(() => {
    for (const { kind, date } of changes) {
      if (date === null) db.prepare("DELETE FROM truck_docs WHERE truck_id = ? AND kind = ?").run(truckId, kind);
      else
        db.prepare(
          `INSERT INTO truck_docs (truck_id, kind, expires_on) VALUES (?, ?, ?)
           ON CONFLICT (truck_id, kind) DO UPDATE SET expires_on = excluded.expires_on`,
        ).run(truckId, kind, date);
    }
  })();
}

// ---------------------------------------------------------------------------
// Photos of the delivery slip
// ---------------------------------------------------------------------------

export const MAX_TRIP_PHOTOS = 6;

export interface TripPhoto {
  id: number;
  trip_id: number;
  user_id: number;
  path: string;
  created_at: number;
}

export function getTripPhoto(id: number, db: DB = getDb()): TripPhoto | null {
  return (db.prepare("SELECT * FROM trip_photos WHERE id = ?").get(id) as TripPhoto | undefined) ?? null;
}

export function tripPhotos(tripId: number, db: DB = getDb()): TripPhoto[] {
  return db.prepare("SELECT * FROM trip_photos WHERE trip_id = ? ORDER BY id").all(tripId) as TripPhoto[];
}

/**
 * Adds a photo to the driver's open trip and returns how many it has now. The trip is
 * named, so a slip sent just after the owner closed it cannot land on the next one.
 */
export function addTripPhoto(userId: number, tripId: number, path: string, now: number = Date.now(), db: DB = getDb()): number {
  return db.transaction(() => {
    const truck = assignedTruck(userId, db);
    const trip = truck ? openTripOf(truck.id, db) : null;
    if (trip?.id !== tripId) throw new RepoError("trip_closed", `trip ${tripId} is not open`);
    const count = tripPhotos(trip.id, db).length;
    if (count >= MAX_TRIP_PHOTOS) throw new RepoError("photos_full", `a trip has at most ${MAX_TRIP_PHOTOS} photos`);
    db.prepare("INSERT INTO trip_photos (trip_id, user_id, path, created_at) VALUES (?, ?, ?, ?)").run(trip.id, userId, path, now);
    return count + 1;
  })();
}

// ---------------------------------------------------------------------------
// PIN reset (the owner, for a driver of his fleet)
// ---------------------------------------------------------------------------

/** New PIN for an active driver; every phone signed in with the old one is signed out. */
export function resetDriverPin(fleetId: number, driverId: number, pin: string, db: DB = getDb()): User {
  const { pin_hash, pin_salt } = hashPin(pin); // slow on purpose, so before the transaction
  return db.transaction(() => {
    const user = getUser(driverId, db);
    if (!user || user.fleet_id !== fleetId || user.role !== "driver") {
      throw new RepoError("not_found", `driver ${driverId} not found`);
    }
    if (user.status !== "active") throw new RepoError("driver_removed", `driver ${driverId} was removed`);
    db.prepare("UPDATE users SET pin_hash = ?, pin_salt = ?, sessions_from = ? WHERE id = ?").run(
      pin_hash,
      pin_salt,
      Date.now(),
      driverId,
    );
    return getUser(driverId, db) as User;
  })();
}

// ---------------------------------------------------------------------------
// Rows for reports (no row limit: totals must be complete)
// ---------------------------------------------------------------------------

const LEDGER_SELECT = `
  SELECT e.*, t.plate AS truck_plate, t.name AS truck_name, COALESCE(u.name, d.name) AS driver_name
  FROM entries e
  JOIN trucks t ON t.id = e.truck_id
  JOIN trips tr ON tr.id = e.trip_id
  LEFT JOIN users u ON u.id = e.driver_user_id
  LEFT JOIN drivers d ON d.id = e.driver_id`;

/** Every confirmed entry of the fleet recorded in [from, to), oldest first. */
export function reportEntries(fleetId: number, from: number, to: number, db: DB = getDb()): LedgerEntry[] {
  return db
    .prepare(
      `${LEDGER_SELECT}
       WHERE t.fleet_id = ? AND e.status = 'confirmed' AND e.created_at >= ? AND e.created_at < ?
       ORDER BY e.created_at, e.id`,
    )
    .all(fleetId, from, to) as LedgerEntry[];
}

/** Confirmed entries of every trip closed in [from, to): whole trips, also their days before `from`. */
export function closedTripEntries(fleetId: number, from: number, to: number, db: DB = getDb()): LedgerEntry[] {
  return db
    .prepare(
      `${LEDGER_SELECT}
       WHERE t.fleet_id = ? AND e.status = 'confirmed'
         AND tr.status = 'closed' AND tr.closed_at >= ? AND tr.closed_at < ?
       ORDER BY e.created_at, e.id`,
    )
    .all(fleetId, from, to) as LedgerEntry[];
}

export interface ReportTrip extends Trip {
  truck_plate: string;
  truck_name: string | null;
  driver_name: string | null;
}

const TRIP_SELECT = `
  SELECT tr.*, t.plate AS truck_plate, t.name AS truck_name, u.name AS driver_name
  FROM trips tr JOIN trucks t ON t.id = tr.truck_id LEFT JOIN users u ON u.id = tr.driver_id`;

/** Trips of the fleet closed in [from, to), newest first. */
export function closedTrips(fleetId: number, from: number, to: number, db: DB = getDb()): ReportTrip[] {
  return db
    .prepare(
      `${TRIP_SELECT}
       WHERE t.fleet_id = ? AND tr.status = 'closed' AND tr.closed_at >= ? AND tr.closed_at < ?
       ORDER BY tr.closed_at DESC, tr.id DESC`,
    )
    .all(fleetId, from, to) as ReportTrip[];
}

/** One trip of this fleet, or null (also for another fleet's trip). */
export function fleetTrip(fleetId: number, tripId: number, db: DB = getDb()): ReportTrip | null {
  return (
    (db.prepare(`${TRIP_SELECT} WHERE t.fleet_id = ? AND tr.id = ?`).get(fleetId, tripId) as ReportTrip | undefined) ?? null
  );
}
