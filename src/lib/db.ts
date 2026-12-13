// SQLite connection, schema and first-start seed. Server-only: never import
// this from a 'use client' file (better-sqlite3 is a native Node module).
// All queries live in repo.ts; this file only opens and prepares the database.

import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { randomBytes } from "node:crypto";
import { hashPin, type PinHash } from "@/lib/auth/pin";
import { generateJoinCode } from "@/lib/auth/validate";
import { CATEGORIES, DOC_KINDS, PAYMENT_MODES } from "@/lib/types";
import { SAMPLE_MONEY, SEED, type SeedAccount, type SeedData } from "@/lib/seed-data";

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

// ---------------------------------------------------------------------------
// v2 (accounts + fleet, docs/V2_CONTRACT.md §3): added in place, never by
// rebuilding a table, so an existing Docker volume keeps every row.
// ---------------------------------------------------------------------------

/**
 * New tables. Notes:
 * - fleets <-> users point at each other: a fleet is created first with
 *   owner_user_id NULL, then its owner, then owner_user_id is filled in.
 * - fleets.legacy_owner_id: v1's trucks.owner_id is NOT NULL and points at
 *   `owners`, so every fleet keeps one owners row for its trucks to use.
 * - users.lang has no CHECK list: Task 17 may add languages to langs.ts and
 *   an old CHECK baked into the file could not change. Code validates it.
 * - Users are never deleted: a removed driver gets status 'removed'.
 */
export const ACCOUNTS_SQL = `
CREATE TABLE IF NOT EXISTS fleets (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  join_code       TEXT NOT NULL UNIQUE,
  owner_user_id   INTEGER REFERENCES users(id),
  legacy_owner_id INTEGER NOT NULL REFERENCES owners(id),
  created_at      INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS users (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  role       TEXT NOT NULL CHECK (role IN ('owner','driver')),
  name       TEXT NOT NULL,
  username   TEXT NOT NULL UNIQUE,
  pin_hash   TEXT NOT NULL,
  pin_salt   TEXT NOT NULL,
  lang       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')),
  fleet_id   INTEGER NOT NULL REFERENCES fleets(id),
  created_at INTEGER NOT NULL,
  removed_at INTEGER
) STRICT;

CREATE INDEX IF NOT EXISTS users_fleet ON users (fleet_id, role);
`;

/**
 * Location and truck papers. Notes:
 * - locations: where a driver was while sharing was on, on an open trip only.
 *   Not ledger data: points older than LOCATION_KEEP_DAYS are removed
 *   (repo-live.ts). lat/lng are REAL because they are measurements, not money.
 * - truck_docs: one expiry date per paper per truck, as an India date 'YYYY-MM-DD'.
 */
export const LIVE_SQL = `
CREATE TABLE IF NOT EXISTS locations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  truck_id    INTEGER NOT NULL REFERENCES trucks(id),
  trip_id     INTEGER NOT NULL REFERENCES trips(id),
  lat         REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng         REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
  accuracy_m  INTEGER,
  speed_kmph  INTEGER,
  recorded_at INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS locations_trip_time ON locations (trip_id, recorded_at);
CREATE INDEX IF NOT EXISTS locations_time ON locations (recorded_at);

CREATE TABLE IF NOT EXISTS truck_docs (
  truck_id   INTEGER NOT NULL REFERENCES trucks(id),
  kind       TEXT NOT NULL CHECK (kind IN (${sqlList(DOC_KINDS)})),
  expires_on TEXT NOT NULL CHECK (expires_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  PRIMARY KEY (truck_id, kind)
) STRICT;

-- Photos of the signed delivery slip. The file is in DATA_DIR; rows are only added.
CREATE TABLE IF NOT EXISTS trip_photos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_id    INTEGER NOT NULL REFERENCES trips(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  path       TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS trip_photos_trip ON trip_photos (trip_id);

-- Wrong-PIN counts per username ("u:raju") and per network address ("ip:…"), see auth/lockout.ts.
CREATE TABLE IF NOT EXISTS login_guard (
  key          TEXT PRIMARY KEY,
  wrong        INTEGER NOT NULL CHECK (wrong >= 0),
  locked_until INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
) STRICT;

-- One row per confirmed save that came with a key from the phone. The same key
-- again (a retry after a lost answer, or the phone's offline queue sending it
-- later) gets these entries back instead of a second copy. No foreign key: a
-- reset of the sample fleet may remove the entries, and an old key stays harmless.
CREATE TABLE IF NOT EXISTS save_keys (
  user_id    INTEGER NOT NULL,
  key        TEXT NOT NULL,
  entry_ids  TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
) STRICT;
`;

/**
 * Columns added to v1 tables (ALTER TABLE ADD COLUMN only when PRAGMA
 * table_info says the column is missing). New REFERENCES columns default to
 * NULL, which SQLite requires for ADD COLUMN with foreign keys on.
 * - trucks.fleet_id / trucks.driver_id: the fleet, and the driver assigned now.
 * - trips.driver_id: the driver who was assigned when the trip started.
 * - entries.driver_user_id: who recorded the entry. v1's entries.driver_id
 *   still points at the old `drivers` table, so it stays for old rows only.
 * - trucks.name: an optional friendly name ("Lakshmi") the owner gives a truck.
 * - users.share_location: the driver's own choice (0 until he turns it on).
 * - users.sessions_from: cookies issued before this time no longer work (PIN reset).
 * - entries.lat / lng: where the spend was recorded, if the driver shares it.
 * - entries.photo_path: a photo of the bill, relative to DATA_DIR like audio_path.
 * - fleets.bhatta_per_day_inr / bachat_share_pct / diesel_check / diesel_margin_pct: the
 *   owner's trip money rules (pay.ts). Diesel is checked with a 10% margin unless he changes it.
 * - trucks.fixed_monthly_inr: EMI, insurance, permit and the like per month (for the bhaada check).
 * - trips.pay_days / bhatta_per_day_inr / bhatta_inr / bachat_share_pct / bachat_litres_x10 /
 *   bachat_inr: the driver's pay and the rules it used, fixed once when the trip is settled
 *   (pay_days stays NULL on trips settled before this existed).
 * - trips.driver_ack / driver_ack_at: the driver's answer after settlement: 'got' or 'not'.
 */
const ADDED_COLUMNS: ReadonlyArray<{ table: string; column: string; ddl: string }> = [
  { table: "trucks", column: "fleet_id", ddl: "INTEGER REFERENCES fleets(id)" },
  { table: "trucks", column: "driver_id", ddl: "INTEGER REFERENCES users(id)" },
  { table: "trips", column: "driver_id", ddl: "INTEGER REFERENCES users(id)" },
  { table: "entries", column: "driver_user_id", ddl: "INTEGER REFERENCES users(id)" },
  { table: "trucks", column: "name", ddl: "TEXT" },
  { table: "users", column: "share_location", ddl: "INTEGER NOT NULL DEFAULT 0" },
  { table: "users", column: "sessions_from", ddl: "INTEGER NOT NULL DEFAULT 0" },
  // The language the app listens and speaks in, when it differs from the screen's; NULL = the same.
  { table: "users", column: "voice_lang", ddl: "TEXT" },
  { table: "entries", column: "lat", ddl: "REAL" },
  { table: "entries", column: "lng", ddl: "REAL" },
  { table: "entries", column: "photo_path", ddl: "TEXT" },
  // One bill paid two ways: every part carries the id of the bill's first part; NULL = on its own.
  { table: "entries", column: "bill_id", ddl: "INTEGER" },
  { table: "fleets", column: "bhatta_per_day_inr", ddl: "INTEGER NOT NULL DEFAULT 0 CHECK (bhatta_per_day_inr >= 0)" },
  { table: "fleets", column: "bachat_share_pct", ddl: "INTEGER NOT NULL DEFAULT 0 CHECK (bachat_share_pct BETWEEN 0 AND 100)" },
  { table: "fleets", column: "diesel_check", ddl: "INTEGER NOT NULL DEFAULT 1 CHECK (diesel_check IN (0, 1))" },
  { table: "fleets", column: "diesel_margin_pct", ddl: "INTEGER NOT NULL DEFAULT 10 CHECK (diesel_margin_pct BETWEEN 0 AND 100)" },
  { table: "trucks", column: "fixed_monthly_inr", ddl: "INTEGER NOT NULL DEFAULT 0 CHECK (fixed_monthly_inr >= 0)" },
  { table: "trips", column: "pay_days", ddl: "INTEGER" },
  { table: "trips", column: "bhatta_per_day_inr", ddl: "INTEGER NOT NULL DEFAULT 0 CHECK (bhatta_per_day_inr >= 0)" },
  { table: "trips", column: "bhatta_inr", ddl: "INTEGER NOT NULL DEFAULT 0 CHECK (bhatta_inr >= 0)" },
  { table: "trips", column: "bachat_share_pct", ddl: "INTEGER NOT NULL DEFAULT 0 CHECK (bachat_share_pct BETWEEN 0 AND 100)" },
  { table: "trips", column: "bachat_inr", ddl: "INTEGER NOT NULL DEFAULT 0 CHECK (bachat_inr >= 0)" },
  { table: "trips", column: "bachat_litres_x10", ddl: "INTEGER NOT NULL DEFAULT 0 CHECK (bachat_litres_x10 >= 0)" },
  { table: "trips", column: "driver_ack", ddl: "TEXT CHECK (driver_ack IN ('got', 'not'))" },
  { table: "trips", column: "driver_ack_at", ddl: "INTEGER" },
];

/** Indexes on the added columns (created after the columns exist). */
const ADDED_INDEXES_SQL = `
CREATE INDEX IF NOT EXISTS trucks_fleet ON trucks (fleet_id);
-- One truck per driver: assigning a second truck moves him (repo.assignTruck).
CREATE UNIQUE INDEX IF NOT EXISTS trucks_one_per_driver ON trucks (driver_id) WHERE driver_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS entries_driver_user ON entries (driver_user_id);
`;

function hasColumn(db: DB, table: string, column: string): boolean {
  const cols = db.pragma(`table_info(${table})`) as { name: string }[];
  return cols.some((c) => c.name === column);
}

/** Brings any v1 or v2 database to the current schema. Safe to run on every start. */
export function migrate(db: DB): void {
  db.exec(SCHEMA_SQL);
  db.exec(ACCOUNTS_SQL);
  db.exec(LIVE_SQL);
  const namesAdded = !hasColumn(db, "trucks", "name");
  const moneyAdded = !hasColumn(db, "fleets", "bhatta_per_day_inr");
  for (const { table, column, ddl } of ADDED_COLUMNS) {
    if (!hasColumn(db, table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  }
  // A volume from before truck names: the demo trucks get their seed names once.
  if (namesAdded) nameSeedTrucks(db);
  // A volume from before the money rules: the sample fleet gets its sample rules once, here.
  if (moneyAdded) {
    const sample = db.prepare("SELECT id FROM fleets WHERE join_code = ?").get(SEED.fleet.joinCode) as { id: number } | undefined;
    if (sample) setSampleMoney(db, sample.id);
  }
  db.exec(ADDED_INDEXES_SQL);
  adoptLegacyData(db);
}

/** The sample fleet's trip money rules and truck costs (seed-data.ts SAMPLE_MONEY). */
export function setSampleMoney(db: DB, fleetId: number): void {
  db.prepare("UPDATE fleets SET bhatta_per_day_inr = ?, bachat_share_pct = ?, diesel_check = 1, diesel_margin_pct = ? WHERE id = ?").run(
    SAMPLE_MONEY.bhattaPerDayInr,
    SAMPLE_MONEY.bachatSharePct,
    SAMPLE_MONEY.dieselMarginPct,
    fleetId,
  );
  const trucks = db.prepare("SELECT id, plate FROM trucks WHERE fleet_id = ?").all(fleetId) as { id: number; plate: string }[];
  for (const t of trucks) {
    db.prepare("UPDATE trucks SET fixed_monthly_inr = ? WHERE id = ?").run(SAMPLE_MONEY.fixedByPlate[t.plate] ?? SAMPLE_MONEY.fixedOtherInr, t.id);
  }
}

/** Gives the seed plates their seed names where no name is set yet. */
function nameSeedTrucks(db: DB): void {
  const setName = db.prepare("UPDATE trucks SET name = ? WHERE plate = ? AND name IS NULL");
  for (const t of SEED.trucks) if (t.name) setName.run(t.name, t.plate);
}

// Demo PIN hashes are worked out once per process: scrypt is deliberately slow
// and tests reseed hundreds of times. Each demo user still has its own salt.
const demoHashes = new Map<string, PinHash>();
export function demoPinHash(account: SeedAccount): PinHash {
  let h = demoHashes.get(account.username);
  if (!h) {
    h = hashPin(account.pin);
    demoHashes.set(account.username, h);
  }
  return h;
}

function count(db: DB, sql: string, ...args: unknown[]): number {
  return (db.prepare(sql).get(...args) as { n: number }).n;
}

/** A join code not used by any fleet yet. */
export function uniqueJoinCode(db: DB): string {
  for (;;) {
    const code = generateJoinCode();
    if (count(db, "SELECT COUNT(*) AS n FROM fleets WHERE join_code = ?", code) === 0) return code;
  }
}

export interface NewUserRow {
  role: "owner" | "driver";
  name: string;
  username: string;
  lang: string;
  fleetId: number;
  pin: PinHash;
}

/** Inserts one user and returns its id (repo.ts uses it for sign-ups too). */
export function insertUser(db: DB, u: NewUserRow, now: number = Date.now()): number {
  return Number(
    db
      .prepare(
        `INSERT INTO users (role, name, username, pin_hash, pin_salt, lang, status, fleet_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      )
      .run(u.role, u.name, u.username, u.pin.pin_hash, u.pin.pin_salt, u.lang, u.fleetId, now).lastInsertRowid,
  );
}

/**
 * Inserts a fleet with its v1 owners row (for trucks.owner_id) and returns
 * the fleet id. owner_user_id is filled in by the caller once the owner exists.
 */
export function insertFleet(db: DB, name: string, joinCode: string, now: number = Date.now()): number {
  const ownerRowId = db.prepare("INSERT INTO owners (name) VALUES (?)").run(name).lastInsertRowid;
  return Number(
    db
      .prepare("INSERT INTO fleets (name, join_code, legacy_owner_id, created_at) VALUES (?, ?, ?, ?)")
      .run(name, joinCode, ownerRowId, now).lastInsertRowid,
  );
}

/** Inserts the demo fleet: owner ramesh, drivers raju and suresh, two trucks, one open trip each. */
export function insertSeed(db: DB, seed: SeedData = SEED, now = Date.now()): void {
  const addTruck = db.prepare(
    "INSERT INTO trucks (owner_id, plate, mileage_kmpl_x10, fleet_id, driver_id, name) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const addTrip = db.prepare(
    `INSERT INTO trips (truck_id, from_city, to_city, distance_km, advance_inr, opened_at, driver_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  db.transaction(() => {
    const fleetId = insertFleet(db, seed.fleet.name, seed.fleet.joinCode, now);
    const ownerRowId = (db.prepare("SELECT legacy_owner_id AS id FROM fleets WHERE id = ?").get(fleetId) as { id: number }).id;
    const o = seed.fleet.owner;
    const ownerUserId = insertUser(db, { role: "owner", ...o, fleetId, pin: demoPinHash(o) }, now);
    db.prepare("UPDATE fleets SET owner_user_id = ? WHERE id = ?").run(ownerUserId, fleetId);

    for (const t of seed.trucks) {
      const d = t.driver;
      const driverId = insertUser(db, { role: "driver", ...d, fleetId, pin: demoPinHash(d) }, now);
      const truckId = addTruck.run(ownerRowId, t.plate, t.mileage_kmpl_x10, fleetId, driverId, t.name ?? null).lastInsertRowid;
      addTrip.run(truckId, t.trip.from_city, t.trip.to_city, t.trip.distance_km, t.trip.advance_inr, now, driverId);
    }
  })();
}

/** Seeds only on the very first start (nothing in the database yet), so restarts keep data. */
export function seedIfEmpty(db: DB): boolean {
  if (count(db, "SELECT COUNT(*) AS n FROM owners") > 0) return false;
  insertSeed(db);
  return true;
}

/**
 * A database from before accounts (v1: owners, trucks, drivers, but no
 * fleets) gets fleets and users for its rows, once, in one transaction.
 * Every v1 volume only ever held the demo seed, so seed names get the demo
 * usernames, PINs and join code; anything else gets `owner<id>` /
 * `driver<id>` with a random PIN nobody knows (it cannot sign in, but its
 * trucks, trips and ledger stay intact).
 */
function adoptLegacyData(db: DB): void {
  if (count(db, "SELECT COUNT(*) AS n FROM fleets") > 0) return;
  if (count(db, "SELECT COUNT(*) AS n FROM owners") === 0) return;
  const now = Date.now();
  const seedDrivers = new Map<string, SeedAccount>(SEED.trucks.map((t) => [t.driver.name.toLowerCase(), t.driver]));
  const usernameFree = (u: string) => count(db, "SELECT COUNT(*) AS n FROM users WHERE username = ?", u) === 0;
  const randomPin = () => hashPin(randomBytes(8).toString("hex"));
  const addFleet = db.prepare(
    "INSERT INTO fleets (name, join_code, legacy_owner_id, created_at) VALUES (?, ?, ?, ?)",
  );

  db.transaction(() => {
    const owners = db.prepare("SELECT id, name FROM owners ORDER BY id").all() as { id: number; name: string }[];
    let firstFleet = 0;
    for (const o of owners) {
      const isDemo = o.name === SEED.owner.name && firstFleet === 0;
      const fleetId = Number(
        addFleet.run(o.name, isDemo ? SEED.fleet.joinCode : uniqueJoinCode(db), o.id, now).lastInsertRowid,
      );
      firstFleet ||= fleetId;
      const demo = isDemo && usernameFree(SEED.fleet.owner.username) ? SEED.fleet.owner : null;
      const ownerUserId = insertUser(
        db,
        demo
          ? { role: "owner", ...demo, fleetId, pin: demoPinHash(demo) }
          : { role: "owner", name: o.name, username: `owner${o.id}`, lang: "en", fleetId, pin: randomPin() },
        now,
      );
      db.prepare("UPDATE fleets SET owner_user_id = ? WHERE id = ?").run(ownerUserId, fleetId);
      db.prepare("UPDATE trucks SET fleet_id = ? WHERE owner_id = ?").run(fleetId, o.id);
    }

    const drivers = db
      .prepare(
        `SELECT d.id, d.name, d.lang, d.truck_id, t.fleet_id
         FROM drivers d LEFT JOIN trucks t ON t.id = d.truck_id ORDER BY d.id`,
      )
      .all() as { id: number; name: string; lang: string; truck_id: number | null; fleet_id: number | null }[];
    for (const d of drivers) {
      const fleetId = d.fleet_id ?? firstFleet;
      const seedAcc = seedDrivers.get(d.name.toLowerCase());
      const demo = seedAcc && usernameFree(seedAcc.username) ? seedAcc : null;
      const userId = insertUser(
        db,
        demo
          ? { role: "driver", name: d.name, username: demo.username, lang: d.lang, fleetId, pin: demoPinHash(demo) }
          : { role: "driver", name: d.name, username: `driver${d.id}`, lang: d.lang, fleetId, pin: randomPin() },
        now,
      );
      if (d.truck_id !== null) {
        // The first driver listed for a truck keeps it (one driver per truck).
        db.prepare("UPDATE trucks SET driver_id = ? WHERE id = ? AND driver_id IS NULL").run(userId, d.truck_id);
      }
      db.prepare("UPDATE entries SET driver_user_id = ? WHERE driver_id = ? AND driver_user_id IS NULL").run(userId, d.id);
    }
    db.exec(
      `UPDATE trips SET driver_id = (SELECT driver_id FROM trucks WHERE trucks.id = trips.truck_id)
       WHERE driver_id IS NULL`,
    );
  })();
}

/**
 * Opens (or creates) a database, brings the schema up to date and seeds it if empty.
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
  migrate(db);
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

/** The shared connection if one is open, without opening (or creating) a database. */
export function openedDb(): DB | null {
  return globalForDb.__gaadiKhataDb ?? null;
}

/** Closes and forgets the shared connection (tests use this to switch DATA_DIR). */
export function closeDb(): void {
  globalForDb.__gaadiKhataDb?.close();
  globalForDb.__gaadiKhataDb = undefined;
}
