import { describe, expect, it } from "vitest";
import {
  allowedDieselLitres,
  computeFlags,
  dieselLitres,
  dieselLitresByTrip,
  flaggedEntryCountByTruck,
  flagsByEntry,
  formatMileage,
  type FlagEntry,
  type FlagTrip,
} from "@/lib/flags";
import type { Category } from "@/lib/types";

// Seed trucks (PROJECT_CONTEXT §3): 4521 = 500 km at 3.5 km/l, 7788 = 420 km at 3.0 km/l.
const TRIP_4521: FlagTrip = { id: 1, distance_km: 500, mileage_kmpl_x10: 35 };
const TRIP_7788: FlagTrip = { id: 2, distance_km: 420, mileage_kmpl_x10: 30 };
const TRIPS = [TRIP_4521, TRIP_7788];

const T0 = Date.UTC(2026, 10, 28, 4, 30); // 28 Nov 2026, 10:00 IST
const MIN = 60_000;

let nextId = 1;
function entry(over: Partial<FlagEntry> & { category: Category; amount_inr: number }): FlagEntry {
  return {
    id: nextId++,
    trip_id: 1,
    truck_id: 1,
    quantity: null,
    unit: null,
    status: "confirmed",
    created_at: T0,
    ...over,
  };
}

const diesel = (litres: number, over: Partial<FlagEntry> = {}) =>
  entry({ category: "diesel", amount_inr: litres * 95, quantity: litres, unit: "litre", ...over });

describe("allowed diesel litres (rounded down)", () => {
  it("500 km at 3.5 km/l → 142 L (142.86 rounded down)", () => {
    expect(allowedDieselLitres(500, 35)).toBe(142);
  });
  it("420 km at 3.0 km/l → exactly 140 L", () => {
    expect(allowedDieselLitres(420, 30)).toBe(140);
  });
  it("bad inputs allow nothing instead of dividing by zero", () => {
    expect(allowedDieselLitres(500, 0)).toBe(0);
    expect(allowedDieselLitres(0, 35)).toBe(0);
  });
  it("mileage text", () => {
    expect(formatMileage(35)).toBe("3.5");
    expect(formatMileage(30)).toBe("3");
  });
});

describe("diesel over mileage", () => {
  it("truck 4521: 200 L is flagged and the reason names both numbers", () => {
    const e = diesel(200);
    const flags = computeFlags([e], TRIPS);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ entryId: e.id, truckId: 1, tripId: 1, rule: "diesel_over_mileage" });
    expect(flags[0].en).toBe("Diesel 200 L; this trip should need about 142 L (500 km at 3.5 km/l). Check the tyres, air filter and load first.");
    expect(flags[0].hi).toContain("200 लीटर");
    expect(flags[0].hi).toContain("142 लीटर");
  });

  it("truck 4521: 140 L is not flagged", () => {
    expect(computeFlags([diesel(140)], TRIPS)).toEqual([]);
  });

  it("boundary: 142 L is fine, 143 L is flagged", () => {
    expect(computeFlags([diesel(142)], TRIPS)).toEqual([]);
    expect(computeFlags([diesel(143)], TRIPS)).toHaveLength(1);
  });

  it("adds fills on the same trip: 120 + 30 = 150 L flags the second fill only", () => {
    const first = diesel(120, { created_at: T0 });
    const second = diesel(30, { created_at: T0 + 60 * MIN });
    const flags = computeFlags([second, first], TRIPS); // input order does not matter
    expect(flags.map((f) => f.entryId)).toEqual([second.id]);
    expect(flags[0].en).toBe(
      "Diesel 150 L on this trip (this fill 30 L); it should need about 142 L (500 km at 3.5 km/l). Check the tyres, air filter and load first.",
    );
  });

  it("cancelled fills do not count towards the total and are never flagged", () => {
    const cancelled = diesel(200, { status: "cancelled" });
    const ok = diesel(100, { created_at: T0 + MIN });
    expect(computeFlags([cancelled, ok], TRIPS)).toEqual([]);
  });

  it("uses each truck's own mileage: 7788 allows 140 L, so 141 L is flagged there", () => {
    const e = diesel(141, { trip_id: 2, truck_id: 2 });
    const [f] = computeFlags([e], TRIPS);
    expect(f.en).toBe("Diesel 141 L; this trip should need about 140 L (420 km at 3 km/l). Check the tyres, air filter and load first.");
  });

  it("a diesel entry without litres, or in another unit, is not judged", () => {
    expect(computeFlags([entry({ category: "diesel", amount_inr: 15000 })], TRIPS)).toEqual([]);
    expect(dieselLitres({ category: "diesel", quantity: 500, unit: "can" })).toBeNull();
    expect(dieselLitres({ category: "diesel", quantity: 120, unit: null })).toBe(120);
    expect(dieselLitres({ category: "diesel", quantity: 120, unit: "Ltr" })).toBe(120);
  });

  it("a trip it knows nothing about is skipped, not guessed", () => {
    expect(computeFlags([diesel(150, { trip_id: 99 })], TRIPS)).toEqual([]);
  });
});

describe("same toll twice within 10 minutes", () => {
  const toll = (at: number, over: Partial<FlagEntry> = {}) =>
    entry({ category: "toll", amount_inr: 850, created_at: at, ...over });

  it("two ₹850 tolls 5 min apart → the later one is flagged", () => {
    const a = toll(T0);
    const b = toll(T0 + 5 * MIN);
    const flags = computeFlags([a, b], TRIPS);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ entryId: b.id, rule: "toll_repeat" });
    expect(flags[0].en).toBe("Toll ₹850 entered twice within 10 min (5 min apart)");
    expect(flags[0].hi).toContain("₹850");
  });

  it("two ₹850 tolls 20 s apart → English says 'under 1 min', Hindi has no English words", () => {
    const flags = computeFlags([toll(T0), toll(T0 + 20_000)], TRIPS);
    expect(flags).toHaveLength(1);
    expect(flags[0].en).toBe("Toll ₹850 entered twice within 10 min (under 1 min apart)");
    expect(flags[0].hi).toBe("टोल ₹850 10 मिनट के अंदर दो बार (1 मिनट से कम के फ़र्क़ पर)");
    // Only the ₹ amount may contain non-Devanagari text; no Latin letters at all.
    expect(flags[0].hi.replace("₹850", "")).not.toMatch(/[A-Za-z]/);
  });

  it("15 min apart → not flagged", () => {
    expect(computeFlags([toll(T0), toll(T0 + 15 * MIN)], TRIPS)).toEqual([]);
  });

  it("exactly 10 min apart still counts as within 10 min", () => {
    expect(computeFlags([toll(T0), toll(T0 + 10 * MIN)], TRIPS)).toHaveLength(1);
    expect(computeFlags([toll(T0), toll(T0 + 10 * MIN + 1)], TRIPS)).toEqual([]);
  });

  it("different amount or different truck → not flagged", () => {
    expect(computeFlags([toll(T0), toll(T0 + MIN, { amount_inr: 900 })], TRIPS)).toEqual([]);
    expect(computeFlags([toll(T0), toll(T0 + MIN, { truck_id: 2, trip_id: 2 })], TRIPS)).toEqual([]);
  });

  it("a cancelled first toll does not make the second one a repeat", () => {
    expect(computeFlags([toll(T0, { status: "cancelled" }), toll(T0 + MIN)], TRIPS)).toEqual([]);
  });

  it("three in a row → second and third are flagged, the first is not", () => {
    const a = toll(T0);
    const b = toll(T0 + 2 * MIN);
    const c = toll(T0 + 4 * MIN);
    expect(computeFlags([a, b, c], TRIPS).map((f) => f.entryId)).toEqual([b.id, c.id]);
  });
});

describe("single spend above ₹20,000", () => {
  it("₹20,000 → not flagged", () => {
    expect(computeFlags([entry({ category: "repair", amount_inr: 20000 })], TRIPS)).toEqual([]);
  });

  it("₹20,001 → flagged with the amount and the limit in the reason", () => {
    const e = entry({ category: "repair", amount_inr: 20001 });
    const flags = computeFlags([e], TRIPS);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ entryId: e.id, rule: "big_spend" });
    expect(flags[0].en).toBe("Single spend ₹20,001 is above ₹20,000");
    expect(flags[0].hi).toContain("₹20,001");
  });

  it("freight received and extra advance are not spends, so they are not flagged", () => {
    const flags = computeFlags(
      [
        entry({ category: "freight_received", amount_inr: 45000 }),
        entry({ category: "driver_advance", amount_inr: 25000 }),
      ],
      TRIPS,
    );
    expect(flags).toEqual([]);
  });
});

describe("grouping helpers", () => {
  it("an entry can carry two reasons, but counts once on the truck badge", () => {
    // 300 L for ₹28,500: over the litre limit AND above ₹20,000.
    const big = diesel(300);
    const toll1 = entry({ category: "toll", amount_inr: 500, created_at: T0 + MIN });
    const toll2 = entry({ category: "toll", amount_inr: 500, created_at: T0 + 3 * MIN });
    const flags = computeFlags([big, toll1, toll2], TRIPS);

    expect(flags.map((f) => [f.entryId, f.rule])).toEqual([
      [big.id, "diesel_over_mileage"],
      [big.id, "big_spend"],
      [toll2.id, "toll_repeat"],
    ]);
    expect(flagsByEntry(flags).get(big.id)).toHaveLength(2);
    expect(flaggedEntryCountByTruck(flags).get(1)).toBe(2);
  });

  it("diesel litres per trip ignore cancelled rows", () => {
    const totals = dieselLitresByTrip([
      diesel(100),
      diesel(20.5),
      diesel(50, { status: "cancelled" }),
      diesel(60, { trip_id: 2, truck_id: 2 }),
    ]);
    expect(totals.get(1)).toBe(120.5);
    expect(totals.get(2)).toBe(60);
  });

  it("is deterministic: same input, same output", () => {
    const input = [diesel(200), entry({ category: "food", amount_inr: 25000 })];
    expect(computeFlags(input, TRIPS)).toEqual(computeFlags([...input].reverse(), TRIPS));
  });
});
