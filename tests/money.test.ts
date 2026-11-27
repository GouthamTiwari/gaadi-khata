import { describe, expect, it } from "vitest";
import {
  assertRupees,
  assertRupeesOrZero,
  balance,
  categoryEffect,
  computeTripMoney,
  formatInr,
  isRupees,
  sumRupees,
} from "@/lib/money";
import { CATEGORIES } from "@/lib/types";

describe("formatInr", () => {
  it("uses Indian grouping with the rupee sign", () => {
    expect(formatInr(150000)).toBe("₹1,50,000");
    expect(formatInr(11400)).toBe("₹11,400");
    expect(formatInr(850)).toBe("₹850");
    expect(formatInr(0)).toBe("₹0");
    expect(formatInr(12500000)).toBe("₹1,25,00,000");
  });

  it("shows negative balances with a minus sign", () => {
    expect(formatInr(-1400)).toBe("-₹1,400");
  });

  it("refuses fractions and non-numbers", () => {
    expect(() => formatInr(11400.5)).toThrow(RangeError);
    expect(() => formatInr(Number.NaN)).toThrow(RangeError);
    expect(() => formatInr(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("assertRupees", () => {
  it("accepts whole positive rupees", () => {
    expect(() => assertRupees(1)).not.toThrow();
    expect(() => assertRupees(11400)).not.toThrow();
    expect(isRupees(150000)).toBe(true);
  });

  it.each([0, -5, 11.4, 0.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1, "11400", null, undefined])(
    "rejects %s",
    (bad) => {
      expect(() => assertRupees(bad)).toThrow(RangeError);
      expect(isRupees(bad)).toBe(false);
    },
  );

  it("assertRupeesOrZero allows 0 but not fractions or negatives", () => {
    expect(() => assertRupeesOrZero(0)).not.toThrow();
    expect(() => assertRupeesOrZero(45000)).not.toThrow();
    expect(() => assertRupeesOrZero(-1)).toThrow(RangeError);
    expect(() => assertRupeesOrZero(1.5)).toThrow(RangeError);
  });

  it("sumRupees refuses a fractional amount", () => {
    expect(sumRupees([100, 250])).toBe(350);
    expect(() => sumRupees([100, 0.5])).toThrow(RangeError);
  });
});

describe("balance", () => {
  it("is advance minus spends and can go negative", () => {
    expect(balance(10000, 11400)).toBe(-1400);
    expect(balance(10000, [850, 120, 3000])).toBe(6030);
    expect(balance(10000, [])).toBe(10000);
  });

  it("rejects non-integer inputs", () => {
    expect(() => balance(10000.5, 100)).toThrow(RangeError);
    expect(() => balance(10000, [99.9])).toThrow(RangeError);
  });
});

describe("categoryEffect", () => {
  it("driver_advance tops up, freight_received is income, everything else is a spend", () => {
    expect(categoryEffect("driver_advance")).toBe("advance");
    expect(categoryEffect("freight_received")).toBe("income");
    const spends = CATEGORIES.filter((c) => categoryEffect(c) === "spend");
    expect(spends).toEqual([
      "diesel",
      "toll",
      "loading_unloading",
      "repair",
      "food",
      "police_rto",
      "parking",
      "other",
    ]);
  });
});

describe("computeTripMoney", () => {
  it("adds advances, subtracts spends and keeps freight out of the balance", () => {
    const m = computeTripMoney(
      10000,
      [
        { category: "diesel", amount_inr: 11400 },
        { category: "toll", amount_inr: 850 },
        { category: "driver_advance", amount_inr: 2000 },
        { category: "freight_received", amount_inr: 45000 },
      ],
      5000,
    );
    expect(m).toEqual({
      advanceInr: 10000,
      advanceTopUpsInr: 2000,
      totalAdvanceInr: 12000,
      spendsInr: 12250,
      spendsByCategory: { diesel: 11400, toll: 850 },
      freightEntriesInr: 45000,
      freightAtCloseInr: 5000,
      freightReceivedInr: 50000,
      balanceInr: -250,
    });
  });
});
