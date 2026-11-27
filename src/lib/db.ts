// SQLite connection, schema and first-start seed. Server-only: never import
// this from a 'use client' file (better-sqlite3 is a native Node module).
// All queries live in repo.ts; this file only opens and prepares the database.

import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { CATEGORIES, PAYMENT_MODES } from "@/lib/types";
import { SEED, type SeedData } from "@/lib/seed-data";

export type DB = Database.Database;

const DB_FILE = "gaadi-khata.sqlite";

/** Builds `'a','b','c'` for a CHECK (... IN (...)) list from our own constants. */
function sqlList(values: readonly string[]): string {
  return values.map((v) => `'${v.replace(/'/g, "''")}'`).join(",");
}

/**
 * Schema. Notes:
 * - STRICT tables make SQLite refuse a value of the wrong type, so a float
 *   amount like 11400.5 is rejected by the database itself, not just by our code.
 * - Every money column (`*_inr`) is INTEGER rupees. The only REAL column is
 *   `entries.quantity` (litres can be fractional; it is not money).
 * - Timestamps are INTEGER milliseconds since the Unix epoch (UTC).
 * - Entry rows are never deleted by the app: cancel sets `status = 'cancelled'`.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS owners (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS trucks (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id         INTEGER NOT NULL REFERENCES owners(id),
  plate            TEXT NOT NULL UNIQUE,
  mileage_kmpl_x10 INTEGER NOT NULL CHECK (mileage_kmpl_x10 > 0)
) STRICT;

CREATE TABLE IF NOT EXISTS drivers (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  name     TEXT NOT NULL,
  lang     TEXT NOT NULL CHECK (lang IN ('hi','te','en')),
  truck_id INTEGER REFERENCES trucks(id)
) STRICT;

CREATE TABLE IF NOT EXISTS trips (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  truck_id    INTEGER NOT NULL REFERENCES trucks(id),
  from_city   TEXT NOT NULL,
  to_city     TEXT NOT NULL,
  distance_km INTEGER NOT NULL CHECK (distance_km > 0),
  advance_inr INTEGER NOT NULL CHECK (advance_inr >= 0),
  freight_inr INTEGER NOT NULL DEFAULT 0 CHECK (freight_inr >= 0),
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  opened_at   INTEGER NOT NULL,
  closed_at   INTEGER
) STRICT;

CREATE TABLE IF NOT EXISTS entries (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_id      INTEGER NOT NULL REFERENCES trips(id),
  truck_id     INTEGER NOT NULL REFERENCES trucks(id),
  driver_id    INTEGER REFERENCES drivers(id),
  category     TEXT NOT NULL CHECK (category IN (${sqlList(CATEGORIES)})),
  amount_inr   INTEGER NOT NULL CHECK (amount_inr > 0),
  quantity     REAL,
  unit         TEXT,
  place        TEXT,
  vehicle      TEXT,
  payment_mode TEXT NOT NULL CHECK (payment_mode IN (${sqlList(PAYMENT_MODES)})),
  counterparty TEXT,
  transcript   TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','cancelled')),
  audio_path   TEXT,
  created_at   INTEGER NOT NULL,
  cancelled_at INTEGER
) STRICT;

CREATE INDEX IF NOT EXISTS entries_truck_time ON entries (truck_id, created_at);
CREATE INDEX IF NOT EXISTS entries_trip ON entries (trip_id);
CREATE INDEX IF NOT EXISTS trips_truck ON trips (truck_id, status);
`;

/** Folder for the SQLite file and audio clips. Empty DATA_DIR counts as unset. */
export function dataDir(): string {
  const fromEnv = process.env.DATA_DIR;
  return fromEnv && fromEnv.trim() !== "" ? fromEnv : "./data";
}

export function defaultDbPath(): string {
  return path.join(dataDir(), DB_FILE);
}

/** Inserts the demo owner, trucks, drivers and one open trip per truck. */
export function insertSeed(db: DB, seed: SeedData = SEED, now = Date.now()): void {
  const addOwner = db.prepare("INSERT INTO owners (name) VALUES (?)");
  const addTruck = db.prepare(
    "INSERT INTO trucks (owner_id, plate, mileage_kmpl_x10) VALUES (?, ?, ?)",
  );
  const addDriver = db.prepare("INSERT INTO drivers (name, lang, truck_id) VALUES (?, ?, ?)");
  const addTrip = db.prepare(
    `INSERT INTO trips (truck_id, from_city, to_city, distance_km, advance_inr, opened_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );

  db.transaction(() => {
    const ownerId = addOwner.run(seed.owner.name).lastInsertRowid;
    for (const t of seed.trucks) {
      const truckId = addTruck.run(ownerId, t.plate, t.mileage_kmpl_x10).lastInsertRowid;
      addDriver.run(t.driver.name, t.driver.lang, truckId);
      addTrip.run(
        truckId,
        t.trip.from_city,
        t.trip.to_city,
        t.trip.distance_km,
        t.trip.advance_inr,
        now,
      );
    }
  })();
}

/** Seeds only on the very first start (no owner yet), so restarts keep data. */
export function seedIfEmpty(db: DB): boolean {
  const row = db.prepare("SELECT COUNT(*) AS n FROM owners").get() as { n: number };
  if (row.n > 0) return false;
  insertSeed(db);
  return true;
}

/**
 * Opens (or creates) a database, applies the schema and seeds it if empty.
 * Tests call this with ':memory:' or a temp file; the app uses getDb().
 */
export function openDb(filePath: string): DB {
  if (filePath !== ":memory:" && !filePath.startsWith("file:")) {
    mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
  }
  const db = new Database(filePath);
  db.pragma("journal_mode = WAL"); // in-memory DBs report "memory"; harmless
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.exec(SCHEMA_SQL);
  seedIfEmpty(db);
  return db;
}

// Next.js dev re-runs modules on every hot reload. Keeping the connection on
// globalThis means one connection per process instead of one per reload.
const globalForDb = globalThis as typeof globalThis & { __gaadiKhataDb?: DB };

/** The app's single shared connection at ${DATA_DIR || './data'}/gaadi-khata.sqlite. */
export function getDb(): DB {
  if (!globalForDb.__gaadiKhataDb) {
    globalForDb.__gaadiKhataDb = openDb(defaultDbPath());
  }
  return globalForDb.__gaadiKhataDb;
}

/** Closes and forgets the shared connection (tests use this to switch DATA_DIR). */
export function closeDb(): void {
  globalForDb.__gaadiKhataDb?.close();
  globalForDb.__gaadiKhataDb = undefined;
}
