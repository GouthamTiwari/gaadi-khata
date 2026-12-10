// API tests for the owner screen routes. Each test gets its own temp DATA_DIR
// (never ./data) and a fresh shared connection: closeDb() drops the old one so
// getDb() reopens under the new folder (see docs/changelogs/03-domain-db.md).

import { signedIn } from "./support/session";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as getEntries } from "@/app/api/entries/list/route";
import { GET as getTrucks } from "@/app/api/trucks/route";
import { closeDb, getDb } from "@/lib/db";
import type { OwnerEntry, OwnerTruck } from "@/lib/owner-data";
import { cancelEntry, insertConfirmedEntries, listTrucks } from "@/lib/repo";
import type { ParsedEntry } from "@/lib/types";

let dir: string;
let previousDataDir: string | undefined;

beforeEach(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-owner-api-"));
  process.env.DATA_DIR = dir;
  closeDb();
});

afterEach(() => {
  closeDb();
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  rmSync(dir, { recursive: true, force: true });
});

function spend(over: Partial<ParsedEntry> & Pick<ParsedEntry, "category" | "amount_inr">): ParsedEntry {
  return {
    quantity: null,
    unit: null,
    place: null,
    vehicle: null,
    payment_mode: "cash",
    counterparty: null,
    ...over,
  };
}

/** Seed ids after a fresh start: truck/trip 1 = TS08 UA 4521, truck/trip 2 = AP39 TB 7788. */
function seedIds() {
  const trucks = listTrucks();
  const t4521 = trucks.find((t) => t.truck.plate === "TS08 UA 4521")!;
  const t7788 = trucks.find((t) => t.truck.plate === "AP39 TB 7788")!;
  return { t4521, t7788 };
}

/** Moves an entry's timestamp (tests need tolls a few minutes apart). */
function setCreatedAt(entryId: number, ms: number) {
  getDb().prepare("UPDATE entries SET created_at = ? WHERE id = ?").run(ms, entryId);
}

async function trucksJson() {
  const res = getTrucks(signedIn("ramesh", "http://localhost/api/trucks"));
  expect(res.status).toBe(200);
  return (await res.json()) as { trucks: OwnerTruck[]; serverTime: number };
}

async function entriesJson(query = "") {
  const res = getEntries(signedIn("ramesh", `http://localhost/api/entries/list${query}`));
  return { status: res.status, body: (await res.json()) as { entries: OwnerEntry[]; error?: string } };
}

describe("GET /api/trucks", () => {
  it("returns both seed trucks with balances, no flags and the diesel limit", async () => {
    const { trucks } = await trucksJson();
    expect(trucks.map((t) => t.truck.plate)).toEqual(["TS08 UA 4521", "AP39 TB 7788"]);
    for (const t of trucks) {
      expect(t.balanceInr).toBe(10000);
      expect(t.todaySpendInr).toBe(0);
      expect(t.flagCount).toBe(0);
      expect(t.dieselLitres).toBe(0);
    }
    expect(trucks[0].dieselAllowedLitres).toBe(142);
    expect(trucks[1].dieselAllowedLitres).toBe(140);
  });

  it("counts flagged entries per truck and updates spend and balance", async () => {
    const { t4521, t7788 } = seedIds();
    insertConfirmedEntries(
      t4521.trip!.id,
      [spend({ category: "diesel", amount_inr: 19000, quantity: 200, unit: "litre", payment_mode: "upi" })],
      "200 litre diesel 19000 UPI",
      null,
    );
    insertConfirmedEntries(t7788.trip!.id, [spend({ category: "food", amount_inr: 300 })], "khana 300", null);

    const { trucks } = await trucksJson();
    const a = trucks.find((t) => t.truck.id === t4521.truck.id)!;
    const b = trucks.find((t) => t.truck.id === t7788.truck.id)!;
    expect(a.flagCount).toBe(1);
    expect(a.dieselLitres).toBe(200);
    expect(a.todaySpendInr).toBe(19000);
    expect(a.balanceInr).toBe(-9000);
    expect(b.flagCount).toBe(0);
    expect(b.balanceInr).toBe(9700);
  });
});

describe("GET /api/entries/list", () => {
  it("returns an empty ledger for fresh seed data", async () => {
    const { status, body } = await entriesJson();
    expect(status).toBe(200);
    expect(body.entries).toEqual([]);
  });

  it("lists newest first with plate, driver, flag reasons and no audio URL for seed-style rows", async () => {
    const { t4521 } = seedIds();
    const [diesel] = insertConfirmedEntries(
      t4521.trip!.id,
      [spend({ category: "diesel", amount_inr: 19000, quantity: 200, unit: "litre" })],
      "200 litre diesel",
      null,
    );
    const [food] = insertConfirmedEntries(t4521.trip!.id, [spend({ category: "food", amount_inr: 150 })], "chai", null);
    setCreatedAt(food.id, diesel.created_at + 1000);

    const { body } = await entriesJson();
    expect(body.entries.map((e) => e.id)).toEqual([food.id, diesel.id]);
    const row = body.entries[1];
    expect(row).toMatchObject({ truck_plate: "TS08 UA 4521", driver_name: "Raju", audio_url: null });
    expect(row).not.toHaveProperty("audio_path");
    expect(row.flags).toEqual([
      {
        rule: "diesel_over_mileage",
        en: "Diesel 200 L; this trip should need about 142 L (500 km at 3.5 km/l). Check the tyres, air filter and load first.",
        hi: expect.stringContaining("142 लीटर"),
      },
    ]);
    expect(body.entries[0].flags).toEqual([]);
  });

  it("gives /api/audio/<id> when the entry has a clip", async () => {
    const { t7788 } = seedIds();
    const [e] = insertConfirmedEntries(
      t7788.trip!.id,
      [spend({ category: "toll", amount_inr: 850, payment_mode: "fastag" })],
      "toll 850",
      "audio/clip-1.webm",
    );
    const { body } = await entriesJson();
    expect(body.entries[0].audio_url).toBe(`/api/audio/${e.id}`);
  });

  it("keeps cancelled rows with status cancelled, and they never carry flags", async () => {
    const { t4521 } = seedIds();
    const [big] = insertConfirmedEntries(
      t4521.trip!.id,
      [spend({ category: "repair", amount_inr: 25000 })],
      "repair 25000",
      null,
    );
    cancelEntry(big.id);
    const { body } = await entriesJson();
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0]).toMatchObject({ id: big.id, status: "cancelled", flags: [] });
    expect((await trucksJson()).trucks[0].flagCount).toBe(0);
  });

  it("flags a repeated toll 5 min later, even when `since` hides the first one", async () => {
    const { t7788 } = seedIds();
    const trip = t7788.trip!.id;
    const [first] = insertConfirmedEntries(trip, [spend({ category: "toll", amount_inr: 850 })], "toll 850", null);
    const [second] = insertConfirmedEntries(trip, [spend({ category: "toll", amount_inr: 850 })], "toll 850", null);
    const t0 = first.created_at - 10 * 60_000;
    setCreatedAt(first.id, t0);
    setCreatedAt(second.id, t0 + 5 * 60_000);

    const { body } = await entriesJson(`?since=${t0 + 60_000}`);
    expect(body.entries.map((e) => e.id)).toEqual([second.id]);
    expect(body.entries[0].flags.map((f) => f.rule)).toEqual(["toll_repeat"]);
  });

  it("filters by truckId", async () => {
    const { t4521, t7788 } = seedIds();
    insertConfirmedEntries(t4521.trip!.id, [spend({ category: "food", amount_inr: 100 })], "chai", null);
    insertConfirmedEntries(t7788.trip!.id, [spend({ category: "parking", amount_inr: 50 })], "parking", null);
    const { body } = await entriesJson(`?truckId=${t7788.truck.id}`);
    expect(body.entries.map((e) => e.truck_plate)).toEqual(["AP39 TB 7788"]);
  });

  it("rejects bad query values with 400 and an unknown truck with 404", async () => {
    for (const q of ["?truckId=abc", "?truckId=0", "?truckId=1.5", "?since=-5", "?since=yesterday", "?limit=0"]) {
      const { status, body } = await entriesJson(q);
      expect(status, q).toBe(400);
      expect(body.error).toBe("invalid");
    }
    const { status, body } = await entriesJson("?truckId=999");
    expect(status).toBe(404);
    expect(body.error).toBe("not_found");
  });

  it("treats empty query values as not given", async () => {
    const { status } = await entriesJson("?truckId=&since=");
    expect(status).toBe(200);
  });
});
