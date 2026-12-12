// The public sample fleet's history: about 13 weeks of closed trips, two trucks
// on the road today, paper dates and a route on the map, so reports and charts
// have something to show. Every name, number and amount is made up. Only the
// seeded sample fleet (join code DEMO42) is ever touched.
//
// Raju and Suresh keep their clean open trips with the full advance: they are
// the two drivers a visitor signs in as to speak a first spend.

import { getDb, demoPinHash, insertUser, setSampleMoney, type DB } from "@/lib/db";
import { DAY_MS, istDayStart } from "@/lib/dashboard";
import { cityByName } from "@/lib/geo";
import { payerOf } from "@/lib/money";
import { getUserByUsername, recordTripPay } from "@/lib/repo";
import { SEED, type SeedAccount } from "@/lib/seed-data";
import type { Category, DocKind, PaymentMode } from "@/lib/types";

const HOUR = 60 * 60 * 1000;
const HISTORY_DAYS = 92;

/** Two more trucks with drivers nobody signs in as from the welcome screen. */
const EXTRA: { plate: string; name: string; mileageX10: number; driver: SeedAccount }[] = [
  { plate: "MH31 CQ 9087", name: "Toofan", mileageX10: 40, driver: { name: "Imran", username: "imran_demo", pin: "3333", lang: "hi" } },
  { plate: "KA01 AF 3345", name: "Rani", mileageX10: 38, driver: { name: "Selvam", username: "selvam_demo", pin: "4444", lang: "ta" } },
];

interface Plan {
  plate: string;
  /** What the truck really does, km per litre (Bahubali drinks more than his book figure). */
  realKmpl: number;
  routes: [from: string, to: string, km: number][];
  docs: Partial<Record<DocKind, number>>;
}

const PLANS: Plan[] = [
  {
    plate: "TS08 UA 4521",
    realKmpl: 3.6,
    routes: [["Hyderabad", "Nagpur", 500], ["Nagpur", "Hyderabad", 500], ["Hyderabad", "Vijayawada", 275], ["Vijayawada", "Hyderabad", 275], ["Hyderabad", "Bengaluru", 570], ["Bengaluru", "Hyderabad", 570]],
    docs: { insurance: 12, fitness: 210, permit: 340, puc: 95 },
  },
  {
    plate: "AP39 TB 7788",
    realKmpl: 2.5,
    routes: [["Nizamabad", "Vijayawada", 420], ["Vijayawada", "Nizamabad", 420], ["Nizamabad", "Nagpur", 330], ["Nagpur", "Nizamabad", 330]],
    docs: { insurance: 160, fitness: 48, permit: 280, puc: 130 },
  },
  {
    plate: "MH31 CQ 9087",
    realKmpl: 4.0,
    routes: [["Nagpur", "Pune", 715], ["Pune", "Nagpur", 715], ["Nagpur", "Raipur", 290], ["Raipur", "Nagpur", 290]],
    docs: { insurance: 240, fitness: 120, permit: 75, puc: -3 },
  },
  {
    plate: "KA01 AF 3345",
    realKmpl: 3.9,
    routes: [["Bengaluru", "Chennai", 350], ["Chennai", "Bengaluru", 350], ["Bengaluru", "Coimbatore", 365], ["Coimbatore", "Bengaluru", 365], ["Bengaluru", "Hyderabad", 570], ["Hyderabad", "Bengaluru", 570]],
    docs: { insurance: 300, fitness: 190, permit: 22, puc: 60 },
  },
];

/** Small seeded random generator: the same history every time. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Line {
  at: number;
  category: Category;
  amount: number;
  mode: PaymentMode;
  litres?: number;
  place?: string;
  said: string;
}

const DIESEL_INR = 92;

/** The spends of one trip, spread over its days. */
function tripLines(start: number, days: number, km: number, plan: Plan, from: string, to: string, rnd: () => number): Line[] {
  const lines: Line[] = [];
  const between = (lo: number, hi: number, round = 10) => Math.round((lo + rnd() * (hi - lo)) / round) * round;
  const at = (share: number) => Math.round(start + share * days * DAY_MS);

  const loading = between(1200, 2400, 50);
  lines.push({ at: at(0.02), category: "loading_unloading", amount: loading, mode: "cash", place: from, said: `${from} loading ${loading} cash` });

  const litres = Math.round((km / plan.realKmpl) * (0.97 + rnd() * 0.06));
  const fills = litres > 150 ? 2 : 1;
  for (let i = 0; i < fills; i++) {
    const l = i === 0 ? Math.ceil(litres / fills) : litres - Math.ceil(litres / fills);
    const amount = l * DIESEL_INR;
    const mode: PaymentMode = rnd() < 0.55 ? "card" : "upi";
    const place = i === 0 ? from : undefined;
    lines.push({ at: at(0.06 + i * 0.5), category: "diesel", amount, mode, litres: l, place, said: `${l} litre diesel ${amount} ${mode === "card" ? "card" : "UPI"}` });
  }

  const tolls = Math.max(2, Math.round(km / 95));
  for (let i = 0; i < tolls; i++) {
    const amount = between(290, 620, 5);
    lines.push({ at: at((i + 0.6) / (tolls + 0.6)), category: "toll", amount, mode: "fastag", said: `toll ${amount} FASTag` });
  }
  for (let d = 0; d < days; d++) {
    const amount = between(260, 460);
    lines.push({ at: start + d * DAY_MS + 13 * HOUR * 0.5, category: "food", amount, mode: "cash", said: `khana ${amount}` });
  }
  if (rnd() < 0.4) {
    const amount = between(100, 250, 50);
    lines.push({ at: at(0.45), category: "parking", amount, mode: "cash", said: `parking ${amount}` });
  }
  if (rnd() < 0.3) {
    const amount = between(200, 600, 100);
    lines.push({ at: at(0.35), category: "police_rto", amount, mode: "cash", said: `RTO ${amount} cash` });
  }
  if (rnd() < 0.22) {
    const amount = between(900, 6500, 50);
    lines.push({ at: at(0.7), category: "repair", amount, mode: "upi", said: `puncture aur repair ${amount} UPI` });
  }
  return lines;
}

/** Adds the sample history; the sample rules go first, so the history trips are settled with them. */
function addHistory(db: DB, fleetId: number, now: number): void {
  setSampleMoney(db, fleetId);
  const addTrip = db.prepare(
    `INSERT INTO trips (truck_id, from_city, to_city, distance_km, advance_inr, freight_inr, status, opened_at, closed_at, driver_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const addEntry = db.prepare(
    `INSERT INTO entries (trip_id, truck_id, driver_user_id, category, amount_inr, quantity, unit, place, vehicle,
       payment_mode, counterparty, transcript, status, audio_path, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, 'confirmed', NULL, ?)`,
  );
  const save = (tripId: number, truckId: number, driverId: number, l: Line) =>
    addEntry.run(tripId, truckId, driverId, l.category, l.amount, l.litres ?? null, l.litres ? "litre" : null, l.place ?? null, l.mode, l.said, l.at);

  const today = istDayStart(now);
  PLANS.forEach((plan, index) => {
    const truck = db.prepare("SELECT id, driver_id FROM trucks WHERE plate = ? AND fleet_id = ?").get(plan.plate, fleetId) as
      | { id: number; driver_id: number | null }
      | undefined;
    if (!truck?.driver_id) return;
    const driverId = truck.driver_id;
    const rnd = random(4521 + index * 97);

    // Closed trips, one after another, up to two days ago.
    let start = today - HISTORY_DAYS * DAY_MS + index * DAY_MS + 8 * HOUR;
    for (let n = 0; ; n++) {
      const [from, to, km] = plan.routes[n % plan.routes.length];
      const days = Math.max(1, Math.round(km / 260));
      const end = start + days * DAY_MS;
      if (end > today - 2 * DAY_MS) break;
      const lines = tripLines(start, days, km, plan, from, to, rnd);
      // Now and then a big repair: that trip loses money, as it does in real life.
      if (n % 11 === 7) {
        lines.push({ at: start + 0.6 * days * DAY_MS, category: "repair", amount: 14500 + index * 1200, mode: "bank_transfer", said: "clutch plate repair, owner paid by bank" });
      }
      const ownCash = lines.filter((l) => payerOf(l.mode) === "driver").reduce((sum, l) => sum + l.amount, 0);
      const advance = Math.ceil(ownCash / 1000) * 1000 + 1000;
      const freight = Math.round((km * (52 + rnd() * 14) + 2500) / 100) * 100;
      const tripId = Number(addTrip.run(truck.id, from, to, km, advance, freight, "closed", start, end + 2 * HOUR, driverId).lastInsertRowid);
      for (const l of lines) save(tripId, truck.id, driverId, l);
      // Settled the way the owner settles: pay from the rules, and the driver said he got it.
      recordTripPay(tripId, end + 2 * HOUR, db);
      db.prepare("UPDATE trips SET driver_ack = 'got', driver_ack_at = ? WHERE id = ?").run(end + 5 * HOUR, tripId);
      start = end + (rnd() < 0.3 ? 2 : 1) * DAY_MS;
    }

    const addDoc = db.prepare("INSERT OR REPLACE INTO truck_docs (truck_id, kind, expires_on) VALUES (?, ?, ?)");
    for (const [kind, inDays] of Object.entries(plan.docs)) {
      const day = new Date(today + inDays * DAY_MS + 12 * HOUR).toISOString().slice(0, 10);
      addDoc.run(truck.id, kind, day);
    }

    // The two extra trucks are on the road right now, with a route on the map.
    if (index < 2) return;
    const [from, to, km] = plan.routes[0];
    const hours = index === 2 ? 22 : 7;
    const opened = now - hours * HOUR;
    const tripId = Number(addTrip.run(truck.id, from, to, km, 15000, 0, "open", opened, null, driverId).lastInsertRowid);
    const span = now - 12 * 60_000 - opened;
    for (const l of tripLines(opened, 1, km, plan, from, to, rnd)) {
      const share = (l.at - opened) / DAY_MS;
      // Only what has happened by now; the rest of the trip is still ahead.
      if (share < 0.62) save(tripId, truck.id, driverId, { ...l, at: Math.round(opened + (share / 0.62) * span) });
    }
    addRoute(db, { tripId, truckId: truck.id, driverId }, from, to, index === 2 ? 0.64 : 0.55, opened, now);
  });
}

/** Sample positions from the start of a trip to `done` of the way, the last one minutes ago. */
function addRoute(
  db: DB,
  ids: { tripId: number; truckId: number; driverId: number },
  from: string,
  to: string,
  done: number,
  opened: number,
  now: number,
): void {
  const a = cityByName(from);
  const b = cityByName(to);
  if (!a || !b) return;
  const add = db.prepare(
    `INSERT INTO locations (user_id, truck_id, trip_id, lat, lng, accuracy_m, speed_kmph, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const POINTS = 40;
  const last = now - 4 * 60_000;
  for (let i = 0; i <= POINTS; i++) {
    const share = (i / POINTS) * done;
    // A gentle bend, so the line does not look ruler-drawn.
    const bend = Math.sin(share * Math.PI * 2) * 0.18 + Math.sin(i * 1.3) * 0.015;
    add.run(
      ids.driverId,
      ids.truckId,
      ids.tripId,
      a.lat + (b.lat - a.lat) * share + bend,
      a.lng + (b.lng - a.lng) * share - bend * 0.5,
      20,
      i === 0 ? 0 : 42 + ((i * 7) % 17),
      Math.round(opened + (i / POINTS) * (last - opened)),
    );
  }
}

function sampleFleetId(db: DB): number | null {
  const row = db.prepare("SELECT id FROM fleets WHERE join_code = ?").get(SEED.fleet.joinCode) as { id: number } | undefined;
  return row?.id ?? null;
}

function addExtraTrucks(db: DB, fleetId: number, now: number): void {
  const ownerRow = (db.prepare("SELECT legacy_owner_id AS id FROM fleets WHERE id = ?").get(fleetId) as { id: number }).id;
  for (const x of EXTRA) {
    const driverId =
      getUserByUsername(x.driver.username, db)?.id ??
      insertUser(db, { role: "driver", ...x.driver, fleetId, pin: demoPinHash(x.driver) }, now);
    db.prepare("UPDATE users SET share_location = 1, status = 'active', removed_at = NULL WHERE id = ?").run(driverId);
    db.prepare(
      "INSERT INTO trucks (owner_id, plate, mileage_kmpl_x10, fleet_id, driver_id, name) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(ownerRow, x.plate, x.mileageX10, fleetId, driverId, x.name);
  }
}

/**
 * Adds the history to the sample fleet once. Runs when the server starts
 * (src/instrumentation.ts), also on a database from before this existed. It
 * only adds rows; whatever visitors recorded stays. Returns true if it added.
 */
export function ensureSampleHistory(now: number = Date.now(), db: DB = getDb()): boolean {
  return db.transaction(() => {
    const fleetId = sampleFleetId(db);
    if (fleetId === null) return false;
    // The extra trucks mark "already done"; a username or plate in use elsewhere also means hands off.
    const taken = EXTRA.some(
      (x) => db.prepare("SELECT 1 FROM trucks WHERE plate = ?").get(x.plate) || getUserByUsername(x.driver.username, db),
    );
    if (taken) return false;
    addExtraTrucks(db, fleetId, now);
    addHistory(db, fleetId, now);
    return true;
  })();
}

/**
 * Puts the sample fleet back to fresh sample data ending today: its trucks,
 * trips, entries, papers and positions are replaced, people who joined it are
 * removed, and the sample accounts get their PINs back. The sample users keep
 * their ids, so whoever is looking at it stays signed in. No other fleet is
 * touched. Returns the files (voice clips, photos) that belonged to the removed rows.
 */
export function resetSampleFleet(now: number = Date.now(), db: DB = getDb()): { audioPaths: string[]; photoPaths: string[] } {
  return db.transaction(() => {
    const fleetId = sampleFleetId(db);
    if (fleetId === null) return { audioPaths: [], photoPaths: [] };
    const inFleet = "(SELECT id FROM trucks WHERE fleet_id = ?)";
    const audioPaths = (
      db
        .prepare(`SELECT DISTINCT audio_path FROM entries WHERE audio_path IS NOT NULL AND truck_id IN ${inFleet}`)
        .all(fleetId) as { audio_path: string }[]
    ).map((r) => r.audio_path);
    const inTrips = `(SELECT id FROM trips WHERE truck_id IN ${inFleet})`;
    const photoPaths = (
      db
        .prepare(
          `SELECT photo_path AS p FROM entries WHERE photo_path IS NOT NULL AND truck_id IN ${inFleet}
           UNION SELECT path FROM trip_photos WHERE trip_id IN ${inTrips}`,
        )
        .all(fleetId, fleetId) as { p: string }[]
    ).map((r) => r.p);
    db.prepare(`DELETE FROM trip_photos WHERE trip_id IN ${inTrips}`).run(fleetId);
    // The entries go, so the save keys that point at them go too.
    db.prepare("DELETE FROM save_keys WHERE user_id IN (SELECT id FROM users WHERE fleet_id = ?)").run(fleetId);
    for (const table of ["locations", "truck_docs", "entries", "trips"]) {
      db.prepare(`DELETE FROM ${table} WHERE truck_id IN ${inFleet}`).run(fleetId);
    }
    db.prepare(`UPDATE drivers SET truck_id = NULL WHERE truck_id IN ${inFleet}`).run(fleetId);
    db.prepare("DELETE FROM trucks WHERE fleet_id = ?").run(fleetId);

    const accounts = [...SEED.trucks.map((t) => t.driver), ...EXTRA.map((x) => x.driver)];
    db.prepare(
      `UPDATE users SET status = 'removed', removed_at = ?, share_location = 0
       WHERE fleet_id = ? AND role = 'driver' AND status = 'active' AND username NOT IN (${accounts.map(() => "?").join(",")})`,
    ).run(now, fleetId, ...accounts.map((a) => a.username));

    const ownerRow = (db.prepare("SELECT legacy_owner_id AS id FROM fleets WHERE id = ?").get(fleetId) as { id: number }).id;
    for (const t of SEED.trucks) {
      const pin = demoPinHash(t.driver);
      const driverId =
        getUserByUsername(t.driver.username, db)?.id ?? insertUser(db, { role: "driver", ...t.driver, fleetId, pin }, now);
      db.prepare(
        "UPDATE users SET status = 'active', removed_at = NULL, share_location = 0, pin_hash = ?, pin_salt = ? WHERE id = ?",
      ).run(pin.pin_hash, pin.pin_salt, driverId);
      const truckId = db
        .prepare("INSERT INTO trucks (owner_id, plate, mileage_kmpl_x10, fleet_id, driver_id, name) VALUES (?, ?, ?, ?, ?, ?)")
        .run(ownerRow, t.plate, t.mileage_kmpl_x10, fleetId, driverId, t.name ?? null).lastInsertRowid;
      db.prepare(
        `INSERT INTO trips (truck_id, from_city, to_city, distance_km, advance_inr, opened_at, driver_id) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(truckId, t.trip.from_city, t.trip.to_city, t.trip.distance_km, t.trip.advance_inr, now, driverId);
    }
    addExtraTrucks(db, fleetId, now);
    addHistory(db, fleetId, now);
    return { audioPaths, photoPaths };
  })();
}
