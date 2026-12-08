// Task 21: dashboard maths (pure) and the two overview endpoints, the truck
// name column and PATCH /api/fleet/trucks/:id { name }.
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as demoPost } from "@/app/api/auth/demo/route";
import { GET as driverOverviewGet } from "@/app/api/driver/overview/route";
import { GET as fleetGet } from "@/app/api/fleet/route";
import { PATCH as truckPatch } from "@/app/api/fleet/trucks/[id]/route";
import { GET as meGet } from "@/app/api/me/route";
import { GET as ownerOverviewGet } from "@/app/api/owner/overview/route";
import { resetLockouts } from "@/lib/auth/lockout";
import {
  barHeights,
  DAY_MS,
  dieselTone,
  istDayStart,
  niceMax,
  share,
  spendByCategory,
  spendByDay,
  spendTotal,
  tripDay,
  type SpendLine,
} from "@/lib/dashboard";
import { closeDb, defaultDbPath, getDb, SCHEMA_SQL } from "@/lib/db";
import { cancelEntry, getTruck, insertConfirmedEntries, listEntries, openTripOf, type Truck } from "@/lib/repo";
import type { Category, ParsedEntry } from "@/lib/types";

// Pure helpers ---------------------------------------------------------------------

const NOW = Date.parse("2026-11-30T09:00:00Z"); // 2:30 pm IST, Monday
const TODAY = istDayStart(NOW);
const line = (
  category: Category,
  amount_inr: number,
  created_at: number,
  status: "confirmed" | "cancelled" = "confirmed",
): SpendLine => ({
  category,
  amount_inr,
  created_at,
  status,
});

describe("dashboard maths", () => {
  const rows = [
    line("diesel", 11400, TODAY + 1000),
    line("toll", 850, TODAY + 2000),
    line("food", 220, TODAY + 3000),
    line("food", 100, TODAY + 4000, "cancelled"), // cancelled: never counted
    line("driver_advance", 2000, TODAY + 5000), // advance: not a spend
    line("freight_received", 30000, TODAY + 6000), // income: not a spend
    line("diesel", 12000, TODAY - DAY_MS + 10), // yesterday
    line("repair", 5000, TODAY - 6 * DAY_MS), // first day of the week window
    line("repair", 999, TODAY - 7 * DAY_MS), // just outside it
  ];

  it("buckets spends into the last 7 IST days, oldest first, today last", () => {
    const week = spendByDay(rows, NOW, 7);
    expect(week).toHaveLength(7);
    expect(week[0]).toEqual({ dayStart: TODAY - 6 * DAY_MS, spendInr: 5000 });
    expect(week[5]).toEqual({ dayStart: TODAY - DAY_MS, spendInr: 12000 });
    expect(week[6]).toEqual({ dayStart: TODAY, spendInr: 11400 + 850 + 220 });
    expect(week.slice(1, 5).every((d) => d.spendInr === 0)).toBe(true);
  });

  it("totals and breaks down today's spends by category, biggest first", () => {
    expect(spendTotal(rows, TODAY)).toBe(12470);
    expect(spendByCategory(rows, TODAY)).toEqual([
      { category: "diesel", amountInr: 11400, count: 1 },
      { category: "toll", amountInr: 850, count: 1 },
      { category: "food", amountInr: 220, count: 1 },
    ]);
  });

  it("share clamps to 0…1 and survives a zero whole", () => {
    expect(share(5, 10)).toBe(0.5);
    expect(share(15, 10)).toBe(1);
    expect(share(5, 0)).toBe(0);
    expect(share(-1, 10)).toBe(0);
  });

  it("diesel tone: ok up to 90 %, amber above, red when over", () => {
    expect(dieselTone(120, 142)).toBe("ok");
    expect(dieselTone(130, 142)).toBe("warn");
    expect(dieselTone(150, 142)).toBe("over");
    expect(dieselTone(50, null)).toBe("ok");
  });

  it("trip day counts IST days from the day the trip opened", () => {
    expect(tripDay(TODAY + 60_000, NOW)).toBe(1);
    expect(tripDay(TODAY - DAY_MS + 60_000, NOW)).toBe(2);
    expect(tripDay(NOW + DAY_MS, NOW)).toBe(1); // never below 1
  });

  it("chart scale rounds up to 1/2/2.5/5 × 10ⁿ and bars fit the height", () => {
    expect(niceMax([0, 0])).toBe(1);
    expect(niceMax([12470, 12000, 5000])).toBe(20000);
    expect(niceMax([850])).toBe(1000);
    expect(niceMax([2300])).toBe(2500);
    expect(barHeights([0, 5000, 20000, 1], 100, 3)).toEqual([0, 25, 100, 3]);
  });
});

// Endpoints ------------------------------------------------------------------------

let dir: string;
let previousDataDir: string | undefined;

beforeEach(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-dash-"));
  process.env.DATA_DIR = dir;
  closeDb();
  resetLockouts();
});

afterEach(() => {
  closeDb();
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  rmSync(dir, { recursive: true, force: true });
});

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function req(url: string, init: { method?: string; body?: unknown; cookie?: string } = {}): Request {
  const headers = new Headers();
  if (init.cookie) headers.set("cookie", init.cookie);
  let body: string | undefined;
  if (init.body !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(init.body);
  }
  return new Request(`http://localhost${url}`, { method: init.method ?? (body ? "POST" : "GET"), headers, body });
}

async function demo(as: "owner" | "raju" | "suresh"): Promise<string> {
  const res = await demoPost(req("/api/auth/demo", { body: { as } }));
  expect(res.status).toBe(200);
  return (res.headers.get("set-cookie") ?? "").split(";")[0];
}

async function json(res: Response | Promise<Response>): Promise<{ status: number; body: Json }> {
  const r = await res;
  return { status: r.status, body: (await r.json()) as Json };
}

const spend = (category: Category, amount_inr: number, quantity: number | null = null): ParsedEntry => ({
  category,
  amount_inr,
  quantity,
  unit: quantity === null ? null : "litre",
  place: null,
  vehicle: null,
  payment_mode: "cash",
  counterparty: null,
});

const patchTruck = (cookie: string, id: number, body: unknown) =>
  json(
    truckPatch(req(`/api/fleet/trucks/${id}`, { method: "PATCH", body, cookie }), {
      params: Promise.resolve({ id: String(id) }),
    }),
  );

describe("truck names", () => {
  it("seed trucks are named and every truck view returns the name", async () => {
    const owner = await demo("owner");
    const fleet = await json(fleetGet(req("/api/fleet", { cookie: owner })));
    expect(fleet.body.trucks.map((t: Json) => [t.plate, t.name])).toEqual([
      ["TS08 UA 4521", "Lakshmi"],
      ["AP39 TB 7788", "Bahubali"],
    ]);
    const me = await json(meGet(req("/api/me", { cookie: await demo("raju") })));
    expect(me.body.truck).toMatchObject({ plate: "TS08 UA 4521", name: "Lakshmi" });
    const trip = openTripOf(1)!;
    insertConfirmedEntries(trip.id, [spend("toll", 850)], "toll 850", null);
    expect(listEntries({ truckId: 1 })[0]).toMatchObject({ truck_plate: "TS08 UA 4521", truck_name: "Lakshmi" });
  });

  it("PATCH { name } renames (trimmed), clears with null or '', rejects junk; owner only", async () => {
    const owner = await demo("owner");
    expect((await patchTruck(owner, 1, { name: "  Ganga   Maa " })).body.truck).toMatchObject({
      id: 1,
      name: "Ganga Maa",
    });
    expect((getTruck(1) as Truck).name).toBe("Ganga Maa");
    expect((await patchTruck(owner, 1, { name: "" })).body.truck.name).toBeNull();
    expect((await patchTruck(owner, 1, { name: null })).body.truck.name).toBeNull();
    expect((await patchTruck(owner, 1, { name: "x".repeat(25) })).status).toBe(400);
    expect((await patchTruck(owner, 1, { name: 42 })).status).toBe(400);
    expect((await patchTruck(owner, 1, {})).status).toBe(400);
    expect((await patchTruck(await demo("raju"), 1, { name: "Mine" })).status).toBe(403);
    expect((await patchTruck(owner, 99, { name: "Ghost" })).status).toBe(404);
  });

  it("name and driverId in one PATCH; a bad name changes nothing", async () => {
    const owner = await demo("owner");
    const suresh = getTruck(2)!.driver_id;
    const ok = await patchTruck(owner, 1, { name: "Lakshmi 2", driverId: null });
    expect(ok.body.truck).toMatchObject({ name: "Lakshmi 2", driverId: null });
    const bad = await patchTruck(owner, 2, { name: "y".repeat(30), driverId: null });
    expect(bad.status).toBe(400);
    expect(getTruck(2)).toMatchObject({ name: "Bahubali", driver_id: suresh });
  });

  it("migration adds the column to an old volume and names the seed plates once", () => {
    const old = new Database(defaultDbPath());
    old.exec(SCHEMA_SQL);
    old.prepare("INSERT INTO owners (name) VALUES ('Ramesh Transport')").run();
    old
      .prepare(
        "INSERT INTO trucks (owner_id, plate, mileage_kmpl_x10) VALUES (1, 'TS08 UA 4521', 35), (1, 'KA01 ZZ 0001', 30)",
      )
      .run();
    old.close();
    const db = getDb();
    expect(db.prepare("SELECT plate, name FROM trucks ORDER BY id").all()).toEqual([
      { plate: "TS08 UA 4521", name: "Lakshmi" },
      { plate: "KA01 ZZ 0001", name: null },
    ]);
    // A later rename is kept across restarts (the backfill runs only when the column is new).
    db.prepare("UPDATE trucks SET name = NULL WHERE id = 1").run();
    closeDb();
    expect(getDb().prepare("SELECT name FROM trucks WHERE id = 1").get()).toEqual({ name: null });
  });
});

describe("GET /api/driver/overview", () => {
  it("shows the driver's own trip: cash, today by category, diesel vs allowed, his entries", async () => {
    const raju = await demo("raju");
    const trip = openTripOf(1)!;
    insertConfirmedEntries(trip.id, [spend("diesel", 11400, 120)], "diesel", null);
    // Toll on the owner's FASTag: counts in today's spend, not in the driver's cash bar.
    insertConfirmedEntries(trip.id, [{ ...spend("toll", 850), payment_mode: "fastag" }, spend("food", 220)], "toll food", null);
    const wrong = insertConfirmedEntries(trip.id, [spend("repair", 900)], "repair", null);
    cancelEntry(wrong[0].id);
    insertConfirmedEntries(openTripOf(2)!.id, [spend("diesel", 12000, 130)], "suresh diesel", null);

    const { status, body } = await json(driverOverviewGet(req("/api/driver/overview", { cookie: raju })));
    expect(status).toBe(200);
    expect(body.truck).toEqual({ id: 1, plate: "TS08 UA 4521", name: "Lakshmi" });
    expect(body.trip).toMatchObject({ fromCity: "Hyderabad", toCity: "Nagpur", distanceKm: 500, day: 1 });
    expect(body.totals).toEqual({ advanceInr: 10000, spentInr: 11620, leftInr: -1620, ownerPaidInr: 850, creditInr: 0 });
    expect(body.today.spentInr).toBe(12470);
    expect(body.today.byCategory.map((c: Json) => c.category)).toEqual(["diesel", "toll", "food"]);
    expect(body.diesel).toEqual({ used: 120, allowed: 142 }); // 500 km ÷ 3.5 km/l
    expect(body.recent).toHaveLength(3); // the cancelled repair is left out, Suresh's diesel too
    expect(body.recent[0]).toMatchObject({ category: "food", amount_inr: 220, payment_mode: "cash", trip_id: trip.id, audioUrl: null });
  });

  it("is driver-only, and empty parts when the driver has no truck", async () => {
    expect((await json(driverOverviewGet(req("/api/driver/overview", { cookie: await demo("owner") })))).status).toBe(
      403,
    );
    expect((await json(driverOverviewGet(req("/api/driver/overview")))).status).toBe(401);
    const raju = await demo("raju");
    await patchTruck(await demo("owner"), 1, { driverId: null });
    const { body } = await json(driverOverviewGet(req("/api/driver/overview", { cookie: raju })));
    expect(body).toMatchObject({ truck: null, trip: null, totals: null, diesel: null, recent: [] });
  });
});

describe("GET /api/owner/overview", () => {
  it("fleet spend today and this week, 7 day buckets, today by category; owner only", async () => {
    const owner = await demo("owner");
    insertConfirmedEntries(openTripOf(1)!.id, [spend("diesel", 11400, 120), spend("toll", 850)], "raju", null);
    insertConfirmedEntries(openTripOf(2)!.id, [spend("diesel", 12000, 130)], "suresh", null);
    const { status, body } = await json(ownerOverviewGet(req("/api/owner/overview", { cookie: owner })));
    expect(status).toBe(200);
    expect(body.todayInr).toBe(24250);
    expect(body.weekInr).toBe(24250);
    expect(body.week).toHaveLength(7);
    expect(body.week[6].spendInr).toBe(24250);
    expect(body.todayByCategory).toEqual([
      { category: "diesel", amountInr: 23400, count: 2 },
      { category: "toll", amountInr: 850, count: 1 },
    ]);
    expect((await json(ownerOverviewGet(req("/api/owner/overview", { cookie: await demo("raju") })))).status).toBe(403);
  });
});
