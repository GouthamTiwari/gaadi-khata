// Odd speech never breaks the app. Thousands of random sentences (a fixed seed, so a
// failure is repeatable) mixing Hindi, Telugu, English, other scripts, emoji, huge
// numbers and junk go through every reader. Nothing may throw, and money that comes
// out is always whole rupees.

import { describe, expect, it } from "vitest";
import { readQuestion } from "@/lib/ask/question";
import { bhaadaCost, readBhaada } from "@/lib/bhaada";
import { INITIAL_STATE, step, type DialogueContext, type DialogueEvent, type DialogueState } from "@/lib/dialogue";
import { formatInr } from "@/lib/money";
import { parse } from "@/lib/parser";
import { bachatFor, dieselUse } from "@/lib/pay";
import { parseFreightInput } from "@/lib/settle";
import { CATEGORIES, PAYMENT_MODES, type Lang } from "@/lib/types";

/** Small seeded random numbers (mulberry32). */
function random(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = [
  "diesel", "disel", "डीज़ल", "డీజిల్", "toll", "टोल", "khana", "खाना", "bhojanam", "mechanic", "मैकेनिक", "repair", "puncture",
  "advance", "loading", "hamali", "police", "RTO", "parking", "bhaada", "भाड़ा", "కిరాయి", "freight", "load", "km", "किलोमीटर",
  "litre", "लीटर", "లీటర్లు", "cash", "कैश", "upi", "phonepe", "googlepay", "paytm", "fastag", "card", "udhaar", "credit",
  "haan", "हाँ", "nahi", "नहीं", "avunu", "kaadu", "ok", "yes", "no", "cancel", "कैंसिल", "tha", "nahi nahi", "woh", "ek aur",
  "saadhe", "dedh", "dhai", "hazaar", "हज़ार", "sau", "सौ", "lakh", "veyyi", "vandha", "return", "khaali", "din", "%",
  "Lakshmi", "Bahubali", "Raju", "4521", "MH12", "Nagpur", "नागपुर", "Hyderabad", "aaj", "kal", "is mahine", "kitna", "kahan",
  "😀", "🚚", "₹", "?", "!", "...", ",", "-", "—", "\n", "\t", "  ", "<script>", "'; DROP TABLE trips;--", "\u0000", "‮",
  "سلام", "வணக்கம்", "ಹಲೋ", "নমস্কার", "હેલો", "ഹലോ",
];

function sentence(rnd: () => number): string {
  const n = 1 + Math.floor(rnd() * 12);
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = rnd();
    if (r < 0.3) {
      const digits = [String(Math.floor(rnd() * 100)), String(Math.floor(rnd() * 100000)), "32,000", "1,50,000", "0", "-500", "1.5", "99999999999999999999", "1e9", "0.001", "११४००", "١٢٣"];
      parts.push(digits[Math.floor(rnd() * digits.length)]);
    } else parts.push(WORDS[Math.floor(rnd() * WORDS.length)]);
  }
  return parts.join(rnd() < 0.8 ? " " : "");
}

const SENTENCES = (() => {
  const rnd = random(20261213);
  return Array.from({ length: 3000 }, () => sentence(rnd));
})();
const LANGS: Lang[] = ["hi", "te", "en"];
const isRupees = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

describe("the spend parser", () => {
  it("never throws, and every entry it finds is a real category, a way of paying and whole rupees", () => {
    for (const [i, text] of SENTENCES.entries()) {
      const lang = LANGS[i % 3];
      const r = parse(text, lang);
      for (const e of r.entries) {
        expect(CATEGORIES, text).toContain(e.category);
        expect(PAYMENT_MODES, text).toContain(e.payment_mode);
        expect(isRupees(e.amount_inr), `${text} → ${e.amount_inr}`).toBe(true);
        if (e.quantity !== null) expect(Number.isFinite(e.quantity) && e.quantity > 0, text).toBe(true);
      }
      expect(r.entries.length, text).toBe(r.confidence.length);
    }
  });

  it("handles empty, very long and control-character text", () => {
    for (const text of ["", " ", "\n\n", "\u0000\u0001", "a".repeat(5000), "₹".repeat(1000), "1".repeat(400)]) {
      expect(() => parse(text, "hi"), JSON.stringify(text.slice(0, 20))).not.toThrow();
    }
  });
});

describe("the owner's question readers", () => {
  const names = {
    trucks: [{ id: 1, name: "Lakshmi", plate: "TS08 UA 4521" }, { id: 2, name: "Bahubali", plate: "AP39 TB 7788" }],
    drivers: [{ id: 2, name: "Raju" }, { id: 3, name: "Suresh" }],
  };

  it("readQuestion and readBhaada never throw, and a bhaada reading is always in range", () => {
    for (const text of SENTENCES) {
      expect(() => readQuestion(text, names), text).not.toThrow();
      const b = readBhaada(text, names.trucks);
      if (b?.kind === "bhaada") {
        expect(Number.isSafeInteger(b.input.km) && b.input.km >= 1 && b.input.km <= 5000, text).toBe(true);
        if (b.input.freightInr !== null) expect(isRupees(b.input.freightInr), text).toBe(true);
        if (b.input.days !== null) expect(b.input.days >= 1 && b.input.days <= 30, text).toBe(true);
        expect(b.input.commissionPct >= 0 && b.input.commissionPct <= 30, text).toBe(true);
      }
    }
  });
});

describe("the conversation", () => {
  const ctx: DialogueContext = { lang: "hi", speakLang: "hi", tripOpen: true, tripId: 1, askPayment: true, recent: [], now: 1_800_000_000_000 };

  it("survives 400 random conversations of 30 steps without throwing", () => {
    const rnd = random(4521);
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
    for (let run = 0; run < 400; run++) {
      let state: DialogueState = INITIAL_STATE;
      for (let n = 0; n < 30; n++) {
        const text = pick(SENTENCES);
        const events: DialogueEvent[] = [
          { type: "utterance", text, result: parse(text, "hi"), audio: null },
          { type: "silence" },
          { type: "tap_yes" },
          { type: "tap_no" },
          { type: "chip", id: pick(["cash", "upi", "card", "credit", "fastag", "0", "1", "2", "trip", "personal", "same", "new", "junk"]) },
          { type: "duplicates_checked", indexes: rnd() < 0.5 ? [] : [0] },
          { type: "lookup_done", rows: [], now: ctx.now! },
          { type: "lookup_failed" },
          { type: "save_done", count: 1 },
          { type: "save_failed", message: "offline" },
          { type: "reset" },
        ];
        const event = pick(events);
        const r = step(state, event, ctx);
        expect(r.state, JSON.stringify(event).slice(0, 120)).toBeTruthy();
        for (const e of r.effects) {
          if (e.type === "save") for (const x of e.entries) expect(isRupees(x.amount_inr)).toBe(true);
        }
        state = r.state;
      }
    }
  });
});

describe("money helpers", () => {
  it("parseFreightInput takes only whole rupees, and formatInr always prints a number", () => {
    const rnd = random(7788);
    for (const text of [...SENTENCES.slice(0, 500), "45,000", "1,50,000", "₹ 9000", "", "-1", "1.5", "1e5", "99999999", "abc"]) {
      const v = parseFreightInput(text);
      if (v !== null) expect(Number.isSafeInteger(v) && v >= 0, text).toBe(true);
    }
    for (let i = 0; i < 500; i++) {
      const n = Math.floor(rnd() * 1e10) - 5e9;
      expect(formatInr(n), String(n)).not.toMatch(/NaN|undefined|e\+/);
    }
  });

  it("the bhaada sums always add up, in whole rupees, for any sane input", () => {
    const rnd = random(1313);
    for (let i = 0; i < 2000; i++) {
      const freight = rnd() < 0.2 ? null : 1 + Math.floor(rnd() * 500000);
      const c = bhaadaCost(
        { km: 1 + Math.floor(rnd() * 5000), freightInr: freight, returnEmpty: rnd() < 0.5, days: rnd() < 0.5 ? null : 1 + Math.floor(rnd() * 30), commissionPct: Math.floor(rnd() * 31), truckId: null },
        {
          kmplX10: 20 + Math.floor(rnd() * 100), fixedMonthlyInr: Math.floor(rnd() * 200000), dieselPerLitreInr: 60 + Math.floor(rnd() * 70), dieselAssumed: false,
          tollPerKm: rnd() < 0.3 ? null : rnd() * 8, repairPerKm: rnd() < 0.3 ? null : rnd() * 6, otherPerKm: rnd() < 0.3 ? null : rnd() * 6, bhattaPerDayInr: Math.floor(rnd() * 1500),
        },
      );
      for (const k of ["dieselInr", "tollInr", "repairInr", "otherInr", "bhattaInr", "fixedInr", "brokerInr", "totalInr", "breakEvenInr", "goodPriceInr"] as const) {
        expect(Number.isSafeInteger(c[k]) && c[k] >= 0, `${k}=${c[k]}`).toBe(true);
      }
      expect(c.totalInr).toBe(c.dieselInr + c.tollInr + c.repairInr + c.otherInr + c.bhattaInr + c.fixedInr + c.brokerInr);
      expect(c.goodPriceInr).toBeGreaterThanOrEqual(c.breakEvenInr);
      if (freight !== null) expect(c.profitInr).toBe(freight - c.totalInr);
    }
  });

  it("the diesel reward is always whole rupees and never more than the cap allows", () => {
    const rnd = random(2222);
    for (let i = 0; i < 2000; i++) {
      const fills = Array.from({ length: Math.floor(rnd() * 6) }, () => ({
        amountInr: 1 + Math.floor(rnd() * 20000),
        litres: rnd() < 0.3 ? null : Math.round(rnd() * 3000) / 10,
      }));
      const b = bachatFor({ distanceKm: 1 + Math.floor(rnd() * 2000), mileageKmplX10: 20 + Math.floor(rnd() * 80), fills, sharePct: [0, 25, 50][i % 3] });
      expect(() => dieselUse(fills)).not.toThrow();
      if (b) {
        expect(Number.isSafeInteger(b.inamInr) && b.inamInr >= 0).toBe(true);
        expect(b.savedLitres).toBeLessThanOrEqual(b.expectedLitres * 0.2 + 0.05);
        expect(b.pricePerLitreInr).toBeGreaterThanOrEqual(60);
        expect(b.pricePerLitreInr).toBeLessThanOrEqual(130);
      }
    }
  });
});
