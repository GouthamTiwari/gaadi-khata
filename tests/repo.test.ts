import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb, openDb, SCHEMA_SQL, type DB } from "@/lib/db";
import {
  cancelEntry,
  closeTrip,
  findRecentDuplicate,
  getDriverView,
  getEntry,
  getTripTotals,
  insertConfirmedEntries,
  isSafeAudioPath,
  istDayStart,
  listEntries,
  listTrucks,
  RepoError,
  resetDemoData,
  type Trip,
} from "@/lib/repo";
import type { ParsedEntry } from "@/lib/types";

// Every test gets a fresh in-memory database (never ./data).
let db: DB;
beforeEach(() => {
  db = openDb(":memory:");
});
afterEach(() => {
  vi.useRealTimers();
  db.close();
});

function entry(partial: Partial<ParsedEntry> & Pick<ParsedEntry, "category" | "amount_inr">): ParsedEntry {
  return {
    quantity: null,
    unit: null,
    place: null,
    vehicle: null,
    payment_mode: "cash",
    counterparty: null,
    ...partial,
  };
}

const DIESEL_11400 = entry({
  category: "diesel",
  amount_inr: 11400,
  quantity: 120,
  unit: "litre",
  place: "Nagpur",
  payment_mode: "upi",
});
const PC001 = "Nagpur cross kiya, 120 litre diesel bhara, 11,400 diya UPI se.";

function tripOf(truckId: number): Trip {
  const view = getDriverView(truckId, db);
  if (!view?.trip) throw new Error(`no trip for truck ${truckId}`);
  return view.trip;
}

function count(table: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
}

function expectRepoError(fn: () => unknown, code: RepoError["code"]): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(RepoError);
    expect((err as RepoError).code).toBe(code);
    return;
  }
  throw new Error(`expected RepoError ${code}, nothing was thrown`);
}

describe("seed", () => {
  it("loads 2 trucks, 2 drivers and 2 open trips with a 10,000 advance", () => {
    const trucks = listTrucks(db);
    expect(trucks).toHaveLength(2);
    // v2: drivers are users with role driver (the v1 drivers table stays empty).
    expect(count("users")).toBe(3);
    expect(db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'driver'").get()).toEqual({ n: 2 });
    expect(count("owners")).toBe(1);

    const [a, b] = trucks;
    expect(a.truck.plate).toBe("TS08 UA 4521");
    expect(a.truck.mileage_kmpl_x10).toBe(35);
    expect(a.driver).toMatchObject({ name: "Raju", lang: "te" });
    expect(a.trip).toMatchObject({ from_city: "Hyderabad", to_city: "Nagpur", distance_km: 500 });

    expect(b.truck.plate).toBe("AP39 TB 7788");
    expect(b.truck.mileage_kmpl_x10).toBe(30);
    expect(b.driver).toMatchObject({ name: "Suresh", lang: "hi" });
    expect(b.trip).toMatchObject({ from_city: "Nizamabad", to_city: "Vijayawada", distance_km: 420 });

    for (const t of trucks) {
      expect(t.trip).toMatchObject({ status: "open", advance_inr: 10000, freight_inr: 0 });
      expect(t.balanceInr).toBe(10000);
      expect(t.todaySpendInr).toBe(0);
    }
  });

  it("seeds only once: reopening a file database keeps its data", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gk-seed-"));
    const file = path.join(dir, "nested", "gaadi-khata.sqlite");
    try {
      const first = openDb(file);
      insertConfirmedEntries(1, [DIESEL_11400], PC001, null, first);
      first.close();

      const second = openDb(file);
      expect(listTrucks(second)).toHaveLength(2);
      expect(listEntries({}, second)).toHaveLength(1);
      expect(second.pragma("journal_mode", { simple: true })).toBe("wal");
      second.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("schema", () => {
  it("has no REAL column for money: every *_inr column is INTEGER", () => {
    const moneyLines = SCHEMA_SQL.split("\n").filter((l) => /\b\w+_inr\b/.test(l));
    expect(moneyLines.length).toBeGreaterThanOrEqual(3);
    for (const line of moneyLines) {
      expect(line).toMatch(/_inr\s+INTEGER\b/);
      expect(line).not.toMatch(/\bREAL\b/i);
    }

    const tables = ["owners", "trucks", "drivers", "trips", "entries"];
    const realColumns: string[] = [];
    for (const table of tables) {
      const cols = db.pragma(`table_info(${table})`) as { name: string; type: string }[];
      for (const c of cols) {
        if (c.name.endsWith("_inr")) expect(c.type).toBe("INTEGER");
        if (c.type === "REAL") realColumns.push(`${table}.${c.name}`);
      }
    }
    // Litres and map positions can be fractional; they are the only REAL columns and they are not money.
    expect(realColumns).toEqual(["entries.quantity", "entries.lat", "entries.lng"]);
  });

  it("the database itself refuses a fractional amount (STRICT table)", () => {
    expect(() =>
      db
        .prepare(
          `INSERT INTO entries (trip_id, truck_id, category, amount_inr, payment_mode, transcript, created_at)
           VALUES (1, 1, 'diesel', 11400.5, 'cash', 'x', 0)`,
        )
        .run(),
    ).toThrow();
  });
});

describe("insertConfirmedEntries + balance", () => {
  it("balance after an 11,400 diesel against a 10,000 advance is -1,400", () => {
    const trip = tripOf(1);
    const saved = insertConfirmedEntries(trip.id, [DIESEL_11400], PC001, null, db);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      category: "diesel",
      amount_inr: 11400,
      quantity: 120,
      unit: "litre",
      place: "Nagpur",
      payment_mode: "upi",
      status: "confirmed",
      truck_id: 1,
      transcript: PC001,
      audio_path: null,
    });
    expect(saved[0].driver_user_id).toBe(getDriverView(1, db)?.driver?.id);
    expect(getDriverView(1, db)?.balanceInr).toBe(-1400);
    // The other truck is untouched.
    expect(getDriverView(2, db)?.balanceInr).toBe(10000);
  });

  it("saves several entries from one utterance with one audio clip", () => {
    const trip = tripOf(2);
    const saved = insertConfirmedEntries(
      trip.id,
      [entry({ category: "toll", amount_inr: 850, payment_mode: "fastag" }), entry({ category: "food", amount_inr: 120 })],
      "toll 850 fastag, chai nashta 120",
      "audio/clip-1.webm",
      db,
    );
    expect(saved.map((e) => e.audio_path)).toEqual(["audio/clip-1.webm", "audio/clip-1.webm"]);
    // FASTag toll is owner-paid: it counts in spends but not in the driver's cash (task 22).
    expect(getTripTotals(trip.id, db)).toMatchObject({
      spendsInr: 970,
      driverPaidInr: 120,
      ownerPaidInr: 850,
      cashWithDriverInr: 9880,
      balanceInr: 9880,
      confirmedCount: 2,
    });
  });

  it("freight_received never reduces the balance; driver_advance raises it", () => {
    const trip = tripOf(1);
    insertConfirmedEntries(trip.id, [DIESEL_11400], PC001, null, db);
    insertConfirmedEntries(
      trip.id,
      [entry({ category: "freight_received", amount_inr: 45000, payment_mode: "bank_transfer" })],
      "Freight mila 45,000 party se, bank mein aaya",
      null,
      db,
    );
    expect(getDriverView(1, db)?.balanceInr).toBe(-1400);

    insertConfirmedEntries(trip.id, [entry({ category: "driver_advance", amount_inr: 2000 })], "Driver ko 2000 advance diya cash", null, db);
    const totals = getTripTotals(trip.id, db);
    expect(totals).toMatchObject({
      advanceInr: 10000,
      advanceTopUpsInr: 2000,
      totalAdvanceInr: 12000,
      spendsInr: 11400,
      freightEntriesInr: 45000,
      freightReceivedInr: 45000,
      balanceInr: 600,
    });
    expect(totals?.spendsByCategory).toEqual({ diesel: 11400 });
  });

  it("rejects a non-integer amount and writes nothing (all or nothing)", () => {
    const trip = tripOf(1);
    expectRepoError(
      () =>
        insertConfirmedEntries(
          trip.id,
          [DIESEL_11400, entry({ category: "toll", amount_inr: 850.5 })],
          "x",
          null,
          db,
        ),
      "invalid",
    );
    expect(count("entries")).toBe(0);
  });

  it.each([
    ["zero amount", [entry({ category: "toll", amount_inr: 0 })]],
    ["negative amount", [entry({ category: "toll", amount_inr: -10 })]],
    ["amount as text", [{ ...DIESEL_11400, amount_inr: "11400" as unknown as number }]],
    ["unknown category", [{ ...DIESEL_11400, category: "petrol" as ParsedEntry["category"] }]],
    ["unknown payment mode", [{ ...DIESEL_11400, payment_mode: "cheque" as ParsedEntry["payment_mode"] }]],
    ["negative quantity", [{ ...DIESEL_11400, quantity: -1 }]],
    ["no entries", []],
  ])("rejects %s", (_name, entries) => {
    expectRepoError(() => insertConfirmedEntries(tripOf(1).id, entries as ParsedEntry[], "x", null, db), "invalid");
    expect(count("entries")).toBe(0);
  });

  it("rejects unsafe audio paths", () => {
    for (const bad of ["../secret.webm", "/etc/passwd", "C:\\x.webm", "audio/../../x", "a b.webm", ""]) {
      expect(isSafeAudioPath(bad)).toBe(false);
      expectRepoError(() => insertConfirmedEntries(tripOf(1).id, [DIESEL_11400], "x", bad, db), "invalid");
    }
    expect(isSafeAudioPath("audio/12.webm")).toBe(true);
    expect(count("entries")).toBe(0);
  });

  it("unknown trip → not_found", () => {
    expectRepoError(() => insertConfirmedEntries(999, [DIESEL_11400], "x", null, db), "not_found");
  });
});

describe("cancelEntry", () => {
  it("keeps the row with status cancelled and it no longer counts in the balance", () => {
    const trip = tripOf(1);
    const [saved] = insertConfirmedEntries(trip.id, [DIESEL_11400], PC001, null, db);
    expect(getDriverView(1, db)?.balanceInr).toBe(-1400);

    const cancelled = cancelEntry(saved.id, db);
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.cancelled_at).toEqual(expect.any(Number));

    const row = getEntry(saved.id, db);
    expect(row).not.toBeNull();
    expect(row?.status).toBe("cancelled");
    expect(row?.amount_inr).toBe(11400);
    expect(count("entries")).toBe(1);

    expect(getDriverView(1, db)?.balanceInr).toBe(10000);
    expect(getTripTotals(trip.id, db)).toMatchObject({ confirmedCount: 0, cancelledCount: 1 });
  });

  it("cancelling twice is a no-op; unknown id → not_found", () => {
    const [saved] = insertConfirmedEntries(tripOf(1).id, [DIESEL_11400], PC001, null, db);
    const first = cancelEntry(saved.id, db);
    expect(cancelEntry(saved.id, db)).toEqual(first);
    expectRepoError(() => cancelEntry(424242, db), "not_found");
  });
});

describe("closeTrip", () => {
  it("records freight, closes the trip and makes it read-only", () => {
    const trip = tripOf(1);
    const [saved] = insertConfirmedEntries(trip.id, [DIESEL_11400], PC001, null, db);

    const totals = closeTrip(trip.id, 45000, db);
    expect(totals).toMatchObject({
      status: "closed",
      advanceInr: 10000,
      spendsInr: 11400,
      freightAtCloseInr: 45000,
      freightReceivedInr: 45000,
      balanceInr: -1400,
    });
    const view = getDriverView(1, db);
    expect(view?.trip).toMatchObject({ id: trip.id, status: "closed", freight_inr: 45000 });
    expect(view?.trip?.closed_at).toEqual(expect.any(Number));

    // Insert into a closed trip throws, and so does cancelling on it.
    expectRepoError(() => insertConfirmedEntries(trip.id, [DIESEL_11400], PC001, null, db), "trip_closed");
    expectRepoError(() => cancelEntry(saved.id, db), "trip_closed");
    expect(count("entries")).toBe(1);
  });

  it("closing twice throws already_closed", () => {
    const trip = tripOf(2);
    closeTrip(trip.id, 0, db);
    expectRepoError(() => closeTrip(trip.id, 1000, db), "already_closed");
  });

  it("rejects non-integer or negative freight, and unknown trips", () => {
    const trip = tripOf(2);
    expectRepoError(() => closeTrip(trip.id, 4500.5, db), "invalid");
    expectRepoError(() => closeTrip(trip.id, -1, db), "invalid");
    expectRepoError(() => closeTrip(999, 0, db), "not_found");
    expect(tripOf(2).status).toBe("open");
  });
});

describe("findRecentDuplicate", () => {
  it("finds the same category + amount on the same truck within the window only", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T10:00:00Z"));
    const [first] = insertConfirmedEntries(tripOf(1).id, [DIESEL_11400], PC001, null, db);

    vi.setSystemTime(new Date("2026-11-28T10:01:30Z")); // 90 s later
    expect(findRecentDuplicate(1, "diesel", 11400, 2 * 60_000, db)?.id).toBe(first.id);
    expect(findRecentDuplicate(1, "diesel", 11000, 2 * 60_000, db)).toBeNull();
    expect(findRecentDuplicate(1, "toll", 11400, 2 * 60_000, db)).toBeNull();
    expect(findRecentDuplicate(2, "diesel", 11400, 2 * 60_000, db)).toBeNull();

    vi.setSystemTime(new Date("2026-11-28T10:02:01Z")); // 121 s later
    expect(findRecentDuplicate(1, "diesel", 11400, 2 * 60_000, db)).toBeNull();
  });

  it("ignores cancelled entries", () => {
    const [first] = insertConfirmedEntries(tripOf(1).id, [DIESEL_11400], PC001, null, db);
    cancelEntry(first.id, db);
    expect(findRecentDuplicate(1, "diesel", 11400, 2 * 60_000, db)).toBeNull();
  });
});

describe("listEntries + listTrucks", () => {
  it("filters by truck and since, newest first, with plate and driver name", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T04:00:00Z"));
    insertConfirmedEntries(tripOf(1).id, [DIESEL_11400], PC001, null, db);
    vi.setSystemTime(new Date("2026-11-28T05:00:00Z"));
    insertConfirmedEntries(tripOf(2).id, [entry({ category: "toll", amount_inr: 850 })], "toll 850", null, db);
    vi.setSystemTime(new Date("2026-11-28T06:00:00Z"));
    const [late] = insertConfirmedEntries(tripOf(1).id, [entry({ category: "food", amount_inr: 200 })], "khana 200", null, db);

    const all = listEntries({}, db);
    expect(all.map((e) => e.amount_inr)).toEqual([200, 850, 11400]);

    const truck1 = listEntries({ truckId: 1 }, db);
    expect(truck1.map((e) => e.amount_inr)).toEqual([200, 11400]);
    expect(truck1[0]).toMatchObject({ truck_plate: "TS08 UA 4521", driver_name: "Raju" });

    const since = listEntries({ since: Date.parse("2026-11-28T05:00:00Z") }, db);
    expect(since.map((e) => e.amount_inr)).toEqual([200, 850]);

    cancelEntry(late.id, db);
    expect(listEntries({ truckId: 1, status: "confirmed" }, db).map((e) => e.amount_inr)).toEqual([11400]);
    expect(listEntries({ truckId: 1 }, db)).toHaveLength(2); // cancelled rows stay in the ledger
  });

  it("today's spend counts only confirmed spends since midnight IST", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:00 IST on 27 Nov: yesterday for the run below.
    vi.setSystemTime(new Date("2026-11-27T17:30:00Z"));
    insertConfirmedEntries(tripOf(1).id, [entry({ category: "toll", amount_inr: 500 })], "toll 500", null, db);
    // 09:00 IST on 28 Nov.
    vi.setSystemTime(new Date("2026-11-28T03:30:00Z"));
    insertConfirmedEntries(
      tripOf(1).id,
      [
        DIESEL_11400,
        entry({ category: "freight_received", amount_inr: 45000 }),
        entry({ category: "driver_advance", amount_inr: 2000 }),
      ],
      "mixed",
      null,
      db,
    );
    const [card] = listTrucks(db);
    expect(card.todaySpendInr).toBe(11400);
    expect(card.balanceInr).toBe(10000 + 2000 - 500 - 11400);
  });

  it("istDayStart returns midnight in India", () => {
    expect(istDayStart(Date.parse("2026-11-28T03:30:00Z"))).toBe(Date.parse("2026-11-27T18:30:00Z"));
    expect(istDayStart(Date.parse("2026-11-27T18:29:59Z"))).toBe(Date.parse("2026-11-26T18:30:00Z"));
  });

  it("getDriverView returns null for an unknown truck", () => {
    expect(getDriverView(99, db)).toBeNull();
    expect(getTripTotals(99, db)).toBeNull();
  });
});

describe("resetDemoData", () => {
  it("wipes entries, reopens fresh seed trips and reports audio paths to remove", () => {
    const trip = tripOf(1);
    insertConfirmedEntries(trip.id, [DIESEL_11400], PC001, "audio/a.webm", db);
    insertConfirmedEntries(trip.id, [entry({ category: "toll", amount_inr: 850 })], "toll", null, db);
    closeTrip(trip.id, 45000, db);

    const { audioPaths } = resetDemoData(db);
    expect(audioPaths).toEqual(["audio/a.webm"]);
    expect(count("entries")).toBe(0);
    expect(count("owners")).toBe(1);
    const trucks = listTrucks(db);
    expect(trucks.map((t) => t.truck.id)).toEqual([1, 2]);
    expect(trucks.map((t) => t.trip?.id)).toEqual([1, 2]);
    for (const t of trucks) {
      expect(t.trip).toMatchObject({ status: "open", advance_inr: 10000 });
      expect(t.balanceInr).toBe(10000);
    }
  });
});

describe("getDb singleton", () => {
  it("opens one shared connection under DATA_DIR and reuses it", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gk-data-"));
    const before = process.env.DATA_DIR;
    process.env.DATA_DIR = dir;
    try {
      closeDb();
      const a = getDb();
      const b = getDb();
      expect(a).toBe(b);
      expect(a.name).toBe(path.join(dir, "gaadi-khata.sqlite"));
      expect(listTrucks()).toHaveLength(2); // default argument uses the shared connection
    } finally {
      closeDb();
      if (before === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = before;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
