// Trip settlement: pure maths (settle.ts), closing through repo, and POST /api/settle.
// DB tests use a temp DATA_DIR and closeDb() so ./data is never touched.

import { signedIn } from "./support/session";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as postSettle } from "@/app/api/settle/route";
import { closeDb } from "@/lib/db";
import { computeTripMoney } from "@/lib/money";
import { closeTrip, getTripTotals, insertConfirmedEntries, listTrucks, RepoError } from "@/lib/repo";
import { computeSettlement, dueFor, MAX_FREIGHT_INR, parseFreightInput, type Settlement } from "@/lib/settle";
import type { Category, ParsedEntry } from "@/lib/types";

const line = (category: Category, amount_inr: number) => ({ category, amount_inr });

describe("computeSettlement", () => {
  it("TASKS.md case: advance 10,000, spends 11,400, freight 45,000", () => {
    const money = computeTripMoney(10000, [line("diesel", 11400)]);
    const s = computeSettlement(money, 45000);
    expect(s).toEqual<Settlement>({
      advanceInr: 10000,
      advanceTopUpsInr: 0,
      totalAdvanceInr: 10000,
      spendsInr: 11400,
      driverPaidInr: 11400,
      ownerPaidInr: 0,
      creditInr: 0,
      freightEntriesInr: 0,
      freightAtCloseInr: 45000,
      freightReceivedInr: 45000,
      cashWithDriverInr: -1400, // 10,000 − 11,400
      bhattaInr: 0,
      bachatInr: 0,
      driverPayInr: 0,
      due: { direction: "owner_to_driver", amountInr: 1400 },
      tripEarningInr: 33600, // 45,000 − 11,400
    });
  });

  it("task 22 example: only what the driver paid leaves his cash; credit stays the owner's", () => {
    const money = computeTripMoney(10000, [
      { category: "diesel", amount_inr: 4500, payment_mode: "cash" },
      { category: "toll", amount_inr: 850, payment_mode: "fastag" },
      { category: "food", amount_inr: 220, payment_mode: "upi" },
      { category: "repair", amount_inr: 6000, payment_mode: "credit" }, // new tyre on udhaar
    ]);
    const s = computeSettlement(money, 0);
    expect(s.spendsInr).toBe(11570); // total spent counts every spend
    expect(s.driverPaidInr).toBe(4720);
    expect(s.ownerPaidInr).toBe(850);
    expect(s.creditInr).toBe(6000);
    expect(s.cashWithDriverInr).toBe(5280); // 10,000 − (4,500 + 220)
    expect(s.due).toEqual({ direction: "driver_to_owner", amountInr: 5280 });
    expect(s.tripEarningInr).toBe(-11570);
  });

  it("negative cash with driver → the owner pays him the difference", () => {
    const money = computeTripMoney(10000, [
      { category: "diesel", amount_inr: 35900, payment_mode: "cash" },
      { category: "toll", amount_inr: 2000, payment_mode: "fastag" },
    ]);
    const s = computeSettlement(money, 0);
    expect(s.cashWithDriverInr).toBe(-25900);
    expect(s.due).toEqual({ direction: "owner_to_driver", amountInr: 25900 });
    expect(s.spendsInr).toBe(37900);
  });

  it("driver_advance top-ups raise the advance; the driver returns the cash left", () => {
    const money = computeTripMoney(10000, [line("driver_advance", 5000), line("toll", 850), line("food", 300)]);
    const s = computeSettlement(money, 0);
    expect(s.totalAdvanceInr).toBe(15000);
    expect(s.spendsInr).toBe(1150);
    expect(s.cashWithDriverInr).toBe(13850);
    expect(s.due).toEqual({ direction: "driver_to_owner", amountInr: 13850 });
    expect(s.tripEarningInr).toBe(-1150);
  });

  it("freight entries and freight at close add up; freight never changes what is due", () => {
    const money = computeTripMoney(10000, [line("freight_received", 20000), line("diesel", 10000)]);
    const s = computeSettlement(money, 25000);
    expect(s.freightReceivedInr).toBe(45000);
    expect(s.cashWithDriverInr).toBe(0);
    expect(s.due).toEqual({ direction: "none", amountInr: 0 });
    expect(s.tripEarningInr).toBe(35000);
  });

  it("does not count freight at close twice on a closed trip", () => {
    // Closed trip: freight 45,000 is already stored in the totals.
    const money = computeTripMoney(10000, [line("diesel", 11400)], 45000);
    expect(computeSettlement(money).freightReceivedInr).toBe(45000);
    // A preview value replaces the stored one; it is not added on top.
    expect(computeSettlement(money, 40000).freightReceivedInr).toBe(40000);
  });

  it("refuses a fractional or negative freight", () => {
    const money = computeTripMoney(10000, []);
    expect(() => computeSettlement(money, 100.5)).toThrow(RangeError);
    expect(() => computeSettlement(money, -1)).toThrow(RangeError);
  });

  it("dueFor", () => {
    expect(dueFor(1)).toEqual({ direction: "driver_to_owner", amountInr: 1 });
    expect(dueFor(-1)).toEqual({ direction: "owner_to_driver", amountInr: 1 });
    expect(dueFor(0)).toEqual({ direction: "none", amountInr: 0 });
  });
});

describe("parseFreightInput", () => {
  it("accepts plain amounts with Indian commas, spaces and ₹", () => {
    expect(parseFreightInput("45000")).toBe(45000);
    expect(parseFreightInput("1,50,000")).toBe(150000);
    expect(parseFreightInput(" ₹ 45,000 ")).toBe(45000);
    expect(parseFreightInput("")).toBe(0);
    expect(parseFreightInput(String(MAX_FREIGHT_INR))).toBe(MAX_FREIGHT_INR);
  });

  it("refuses decimals, minus signs, words and huge numbers", () => {
    for (const bad of ["450.5", "-100", "45k", "pachaas hazaar", "1e5", String(MAX_FREIGHT_INR + 1)]) {
      expect(parseFreightInput(bad)).toBeNull();
    }
  });
});

// ---------------------------------------------------------------------------
// Closing a trip through the DB and the route
// ---------------------------------------------------------------------------

let dir: string;
let previousDataDir: string | undefined;

beforeEach(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-settle-"));
  process.env.DATA_DIR = dir;
  closeDb();
});

afterEach(() => {
  closeDb();
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  rmSync(dir, { recursive: true, force: true });
});

function spend(category: Category, amount_inr: number): ParsedEntry {
  return { category, amount_inr, quantity: null, unit: null, place: null, vehicle: null, payment_mode: "cash", counterparty: null };
}

/** Seed trip for TS08 UA 4521 (advance ₹10,000). */
function seedTripId(): number {
  return listTrucks().find((t) => t.truck.plate === "TS08 UA 4521")!.trip!.id;
}

async function settle(body: unknown) {
  const res = await postSettle(
    signedIn("ramesh", "http://localhost/api/settle", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return { status: res.status, body: (await res.json()) as { settlement?: Settlement; error?: string } };
}

describe("closing a trip (repo)", () => {
  it("TASKS.md case end to end, then a second close and an insert both fail", () => {
    const tripId = seedTripId();
    insertConfirmedEntries(tripId, [spend("diesel", 11400)], "diesel 11400", null);
    const totals = closeTrip(tripId, 45000);
    const s = computeSettlement(totals);
    expect(s.cashWithDriverInr).toBe(-1400);
    expect(s.due).toEqual({ direction: "owner_to_driver", amountInr: 1400 });
    expect(s.freightReceivedInr).toBe(45000);
    expect(s.tripEarningInr).toBe(33600);

    expect(() => closeTrip(tripId, 0)).toThrow(expect.objectContaining({ code: "already_closed" }));
    expect(() => insertConfirmedEntries(tripId, [spend("toll", 850)], "toll 850", null)).toThrow(RepoError);
    expect(() => insertConfirmedEntries(tripId, [spend("toll", 850)], "toll 850", null)).toThrow(
      expect.objectContaining({ code: "trip_closed" }),
    );
    // Nothing changed after the refused writes.
    expect(getTripTotals(tripId)!.spendsInr).toBe(11400);
  });
});

describe("POST /api/settle", () => {
  it("closes the trip and returns the settlement; a second settle is 409", async () => {
    const tripId = seedTripId();
    insertConfirmedEntries(tripId, [spend("diesel", 11400), spend("freight_received", 5000)], "diesel, bhada", null);

    const first = await settle({ tripId, freightInr: 40000 });
    expect(first.status).toBe(200);
    expect(first.body.settlement).toMatchObject({
      totalAdvanceInr: 10000,
      spendsInr: 11400,
      freightEntriesInr: 5000,
      freightAtCloseInr: 40000,
      freightReceivedInr: 45000,
      cashWithDriverInr: -1400,
      due: { direction: "owner_to_driver", amountInr: 1400 },
    });
    expect(getTripTotals(tripId)!.status).toBe("closed");

    const second = await settle({ tripId, freightInr: 40000 });
    expect(second.status).toBe(409);
    expect(second.body.error).toBe("already_closed");
    // The first close's freight is kept.
    expect(getTripTotals(tripId)!.freightAtCloseInr).toBe(40000);
  });

  it("accepts 0 freight", async () => {
    const res = await settle({ tripId: seedTripId(), freightInr: 0 });
    expect(res.status).toBe(200);
    expect(res.body.settlement?.due).toEqual({ direction: "driver_to_owner", amountInr: 10000 });
  });

  it("unknown trip → 404", async () => {
    const res = await settle({ tripId: 999, freightInr: 0 });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });

  it("bad bodies → 400 and the trip stays open", async () => {
    const tripId = seedTripId();
    const bad: unknown[] = [
      "not json",
      "[]",
      { freightInr: 100 },
      { tripId: "1", freightInr: 100 },
      { tripId },
      { tripId, freightInr: "45000" },
      { tripId, freightInr: 100.5 },
      { tripId, freightInr: -5 },
      { tripId: 0, freightInr: 0 },
      { tripId: 1.5, freightInr: 0 },
    ];
    for (const body of bad) {
      const res = await settle(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error).toBe("invalid");
    }
    expect(getTripTotals(tripId)!.status).toBe("open");
  });
});
