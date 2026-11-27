import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020";
import { describe, expect, it } from "vitest";
import { parse } from "@/lib/parser";
import { CATEGORY_WORDS, PAYMENT_WORDS, SETS } from "@/lib/parser/keywords";
import { tokenize } from "@/lib/parser/tokens";
import type { Lang, ParsedEntry, ParseResult } from "@/lib/types";

// ---------------------------------------------------------------------------
// Seed cases, judged as seed/README.md says.
// ---------------------------------------------------------------------------

interface SeedCase {
  id: string;
  transcript: string;
  language: string;
  intent: ParseResult["intent"];
  entries: ParsedEntry[];
  question_type?: ParseResult["question_type"];
  options?: number[];
  correction?: ParseResult["correction"];
  target?: ParseResult["target"];
}

const seedCases: SeedCase[] = readFileSync(new URL("../seed/parser_cases.jsonl", import.meta.url), "utf8")
  .split(/\r?\n/)
  .filter((line) => line.trim())
  .map((line) => JSON.parse(line));

const schema = JSON.parse(readFileSync(new URL("../seed/schema.json", import.meta.url), "utf8"));
const validateResult = new Ajv2020({ allErrors: true }).compile(schema);

/** The schema shape (no confidence / intent), so Ajv's additionalProperties holds. */
function schemaView(r: ParseResult) {
  return { entries: r.entries, needs_clarification: r.needs_clarification, clarification_reason: r.clarification_reason };
}

const BLOCKING: Array<keyof ParsedEntry> = ["category", "amount_inr", "quantity", "unit", "payment_mode"];
const SOFT: Array<keyof ParsedEntry> = ["place", "vehicle", "counterparty"];

function langOf(c: SeedCase): Lang {
  return c.language.startsWith("te") ? "te" : c.language === "en" ? "en" : "hi";
}

describe("seed/parser_cases.jsonl (blocking fields)", () => {
  it("has all 58 cases", () => {
    expect(seedCases).toHaveLength(58);
  });

  for (const c of seedCases) {
    it(`${c.id}: ${JSON.stringify(c.transcript)}`, () => {
      const r = parse(c.transcript, langOf(c));
      expect(r.intent).toBe(c.intent);
      expect(r.entries).toHaveLength(c.entries.length);
      c.entries.forEach((want, k) => {
        for (const field of BLOCKING) expect(r.entries[k][field], `${field} of entry ${k}`).toEqual(want[field]);
      });
      if (c.question_type) expect(r.question_type).toBe(c.question_type);
      if (c.options) expect(r.options).toEqual(c.options);
      if (c.correction) expect(r.correction).toEqual(c.correction);
      if (c.target) expect(r.target).toEqual(c.target);
      if (r.intent === "clarify") {
        expect(r.needs_clarification).toBe(true);
        expect(r.question?.trim()).toBeTruthy();
      }
      expect(validateResult(schemaView(r)), JSON.stringify(validateResult.errors)).toBe(true);
    });
  }
});

describe("seed/parser_cases.jsonl (soft fields)", () => {
  it("place, vehicle and counterparty match in at least 80% of fields", () => {
    let total = 0;
    let matched = 0;
    const misses: string[] = [];
    for (const c of seedCases) {
      const r = parse(c.transcript, langOf(c));
      c.entries.forEach((want, k) => {
        for (const field of SOFT) {
          total++;
          const got = r.entries[k]?.[field] ?? null;
          const same = String(got ?? "").toLowerCase() === String(want[field] ?? "").toLowerCase();
          if (same) matched++;
          else misses.push(`${c.id}.${field}: want ${want[field]} got ${got}`);
        }
      });
    }
    const rate = matched / total;
    console.log(`Soft-field match rate: ${(rate * 100).toFixed(1)}% (${matched}/${total})${misses.length ? `; misses: ${misses.join("; ")}` : ""}`);
    expect(rate).toBeGreaterThanOrEqual(0.8);
  });
});

// ---------------------------------------------------------------------------
// Beyond the seed: new wording, spellings, scripts and edge cases.
// ---------------------------------------------------------------------------

type Want = Partial<ParsedEntry>;

function expectEntries(r: ParseResult, wants: Want[]): void {
  expect(r.entries, JSON.stringify(r)).toHaveLength(wants.length);
  wants.forEach((want, k) => expect(r.entries[k]).toMatchObject(want));
}

describe("expenses beyond the seed", () => {
  const cases: Array<[string, Want[]]> = [
    ["dijal 5000 ka bhara Nizamabad mein", [{ category: "diesel", amount_inr: 5000, place: "Nizamabad" }]],
    ["pachas litre dizel 4800 nakad", [{ category: "diesel", amount_inr: 4800, quantity: 50, unit: "litre", payment_mode: "cash" }]],
    ["gyara hazaar ka diesel", [{ category: "diesel", amount_inr: 11000 }]],
    ["barah hazaar paanch sau diesel phonepe se", [{ category: "diesel", amount_inr: 12500, payment_mode: "upi" }]],
    ["toll 1,250 fast tag", [{ category: "toll", amount_inr: 1250, payment_mode: "fastag" }]],
    ["do lakh pachaas hazaar freight mila", [{ category: "freight_received", amount_inr: 250000 }]],
    ["Paid 1.5k for parking", [{ category: "parking", amount_inr: 1500 }]],
    ["chai 40 aur nashta 120, dono cash", [
      { category: "food", amount_inr: 40, payment_mode: "cash" }, { category: "food", amount_inr: 120, payment_mode: "cash" }]],
    ["Loading 1500, unloading 1200, cash", [
      { category: "loading_unloading", amount_inr: 1500, payment_mode: "cash" },
      { category: "loading_unloading", amount_inr: 1200, payment_mode: "cash" }]],
    ["diesel 11400 UPI, toll 850 fastag, khana 200 cash", [
      { category: "diesel", payment_mode: "upi" }, { category: "toll", payment_mode: "fastag" }, { category: "food", payment_mode: "cash" }]],
    ["chai 20 khana 150", [{ category: "food", amount_inr: 20 }, { category: "food", amount_inr: 150 }]],
    ["toll ki aidu vandala yabhai kattanu", [{ category: "toll", amount_inr: 550 }]],
    ["rendu velu diesel ki ichanu", [{ category: "diesel", amount_inr: 2000 }]],
    ["panchar 300 mistry ko diya", [{ category: "repair", amount_inr: 300, counterparty: "mistry" }]],
    ["advance 3000 diya Suresh ko gpay", [{ category: "driver_advance", amount_inr: 3000, payment_mode: "upi", counterparty: "Suresh" }]],
    ["Sharma ji se 45000 bhada mila", [{ category: "freight_received", amount_inr: 45000, counterparty: "Sharma ji" }]],
    ["Paid 500 to Ramesh for loading", [{ category: "loading_unloading", amount_inr: 500, counterparty: "Ramesh" }]],
    ["MH 12 AB 1234 ka challan 1500 diya", [{ category: "police_rto", amount_inr: 1500, vehicle: "MH 12 AB 1234" }]],
    ["Truck 7788 diesel 6000 card se", [{ category: "diesel", amount_inr: 6000, payment_mode: "card", vehicle: "7788" }]],
    ["unloading kiya Vijayawada godown pe 1800 udhaar", [
      { category: "loading_unloading", amount_inr: 1800, payment_mode: "credit", place: "Vijayawada" }]],
    ["Kamareddy cross kiya, toll 300 cash", [{ category: "toll", amount_inr: 300, payment_mode: "cash", place: "Kamareddy" }]],
    ["diesel bhara 11,400 ka, 120 litre, Adilabad cross karke", [
      { category: "diesel", amount_inr: 11400, quantity: 120, unit: "litre", place: "Adilabad" }]],
    ["paune do sau ka chai pani", [{ category: "food", amount_inr: 175 }]],
    ["sau rupaye parking", [{ category: "parking", amount_inr: 100 }]],
    ["one thousand two hundred fifty toll", [{ category: "toll", amount_inr: 1250 }]],
    ["2 plate khana 180", [{ category: "food", amount_inr: 180, quantity: 2, unit: "plate" }]],
    ["aaj 5 baje toll 450", [{ category: "toll", amount_inr: 450 }]],
    ["ek chai 20", [{ category: "food", amount_inr: 20 }]],
    ["kharchi 500 diya", [{ category: "driver_advance", amount_inr: 500 }]],
    ["weighbridge 100 dharam kanta", [{ category: "other", amount_inr: 100 }]],
    ["डीज़ल 11,400 यूपीआई से", [{ category: "diesel", amount_inr: 11400, payment_mode: "upi" }]],
    ["ग्यारह हज़ार चार सौ का डीज़ल नागपुर के पास", [{ category: "diesel", amount_inr: 11400, place: "Nagpur" }]],
    ["टोल 850 फास्टैग से कटा", [{ category: "toll", amount_inr: 850, payment_mode: "fastag" }]],
    ["టోల్ కి ఐదు వందలు కట్టాను", [{ category: "toll", amount_inr: 500 }]],
    // Round 2: "ke saath" is "with", and count words never join following digits.
    ["seth ke saath do hazaar advance", [{ category: "driver_advance", amount_inr: 2000 }]],
    ["helper ke saath paanch sau khana", [{ category: "food", amount_inr: 500 }]],
    ["mechanic ke saath 500 repair", [{ category: "repair", amount_inr: 500 }]],
    ["khalasi ke saath 400 ka khana khaya", [{ category: "food", amount_inr: 400 }]],
    ["bara 500 ka toll", [{ category: "toll", amount_inr: 500 }]],
    ["tera 200 ka chai", [{ category: "food", amount_inr: 200 }]],
    ["padi 500 toll", [{ category: "toll", amount_inr: 500 }]],
    ["saath hazaar ka diesel", [{ category: "diesel", amount_inr: 60000 }]],
    ["saath rupaye chai", [{ category: "food", amount_inr: 60 }]],
    // Round 2: native-script UPI app names and loanwords (Chrome hi-IN / te-IN output).
    ["डीज़ल 5000 फ़ोन पे से", [{ category: "diesel", amount_inr: 5000, payment_mode: "upi" }]],
    ["डीज़ल 5000 गूगल पे से", [{ category: "diesel", payment_mode: "upi" }]],
    ["डीज़ल 5000 पेटीएम", [{ category: "diesel", payment_mode: "upi" }]],
    ["डीज़ल 5000 ऑनलाइन", [{ category: "diesel", payment_mode: "upi" }]],
    ["డీజిల్ 9000 ఫోన్ పే", [{ category: "diesel", amount_inr: 9000, payment_mode: "upi" }]],
    ["డీజిల్ 9000 గూగుల్ పే", [{ category: "diesel", payment_mode: "upi" }]],
    ["మెకానిక్ కి 700 ఆన్‌లైన్", [{ category: "repair", amount_inr: 700, payment_mode: "upi" }]],
    ["मैकेनिक को 800 दिए", [{ category: "repair", amount_inr: 800 }]],
    ["बैटरी रिपेयरिंग 1200", [{ category: "repair", amount_inr: 1200 }]],
    ["आरटीओ 500", [{ category: "police_rto", amount_inr: 500 }]],
    ["फ्रेट 45000 मिला", [{ category: "freight_received", amount_inr: 45000 }]],
    ["టీ 30", [{ category: "food", amount_inr: 30 }]],
    ["టైర్ పంచర్ 300", [{ category: "repair", amount_inr: 300 }]],
  ];
  for (const [text, wants] of cases) {
    it(text, () => {
      const r = parse(text);
      expect(r.intent).toBe("expense");
      expectEntries(r, wants);
      expect(validateResult(schemaView(r))).toBe(true);
    });
  }
});

describe("clarify beyond the seed", () => {
  it("scales the first of two amounts: '12 ya 13 hazaar'", () => {
    const r = parse("12 ya 13 hazaar ka diesel");
    expect(r).toMatchObject({ intent: "clarify", question_type: "two_amounts", options: [12000, 13000] });
    expect(r.question).toBe("Baarah hazaar ya terah hazaar?");
  });

  it("keeps the complete entry and asks for the missing amount", () => {
    const r = parse("diesel 9500 aur toll");
    expect(r).toMatchObject({ intent: "clarify", question_type: "missing_amount", target: { category: "toll" } });
    expectEntries(r, [{ category: "diesel", amount_inr: 9500 }]);
    expect(r.question).toBe("Toll ke kitne paise diye?");
  });

  it("litres are not money: 'diesel 500 litre' asks for the amount", () => {
    expect(parse("diesel 500 litre")).toMatchObject({ intent: "clarify", question_type: "missing_amount" });
  });

  it("never guesses between two bare numbers", () => {
    expect(parse("diesel 120 11400")).toMatchObject({ intent: "clarify", question_type: "two_amounts", options: [120, 11400] });
  });

  it("asks what a bare amount was for", () => {
    const r = parse("500 rupaye diye");
    expect(r).toMatchObject({ intent: "clarify", question_type: "missing_category", target: { amount_inr: 500 } });
    expect(r.question).toBe("Paanch sau rupaye kis cheez ke liye?");
  });

  it("asks personal or trip for money sent home, even before the amount", () => {
    expect(parse("ghar ke liye 2000 bheja")).toMatchObject({ intent: "clarify", question_type: "personal_or_trip" });
    expect(parse("ghar pe paise bheje")).toMatchObject({ intent: "clarify", question_type: "personal_or_trip" });
  });

  it("asks in Telugu when the driver's language is Telugu", () => {
    expect(parse("diesel bhara", "te").question).toBe("Diesel ki entha ichcharu?");
    expect(parse("diesel 12000 ya 12500 yaad nahi", "te").question).toBe("Pannendu velu aa, leka pannendu vela aidu vandalu aa?");
    expect(parse("Ghar pe 3000 bheje", "te").question).toBe("Idi trip kharchu aa, leka personal aa?");
  });

  it("every seed clarify has a spoken question in Hindi and in Telugu", () => {
    for (const c of seedCases.filter((s) => s.intent === "clarify")) {
      const hi = parse(c.transcript, "hi").question;
      const te = parse(c.transcript, "te").question;
      expect(hi?.trim(), c.id).toBeTruthy();
      expect(te?.trim(), c.id).toBeTruthy();
      expect(te, c.id).not.toBe(hi);
    }
  });
});

describe("dialogue intents beyond the seed", () => {
  const cases: Array<[string, Partial<ParseResult>]> = [
    ["haan ji theek hai", { intent: "confirm_yes" }],
    ["theek hai na", { intent: "confirm_yes" }],
    ["ok ok", { intent: "confirm_yes" }],
    ["అవును", { intent: "confirm_yes" }],
    ["हाँ", { intent: "confirm_yes" }],
    ["nahi nahi", { intent: "confirm_no" }],
    ["नहीं", { intent: "confirm_no" }],
    ["cancel", { intent: "confirm_no" }],
    ["nahi, 9,800 tha", { intent: "correction", correction: { field: "amount_inr", value: 9800 } }],
    ["haan, 11000 tha", { intent: "correction", correction: { field: "amount_inr", value: 11000 } }],
    ["kaadu, padakondu velu", { intent: "correction", correction: { field: "amount_inr", value: 11000 } }],
    ["cash nahi UPI tha", { intent: "correction", correction: { field: "payment_mode", value: "upi" } }],
    ["nahi, toll tha", { intent: "correction", correction: { field: "category", value: "toll" } }],
    ["nahi, 100 litre tha", { intent: "correction", correction: { field: "quantity", value: 100 } }],
    ["nahi, Nirmal tha", { intent: "correction", correction: { field: "place", value: "Nirmal" } }],
    ["parso wala toll cancel karo", { intent: "cancel", target: { category: "toll", when: "day_before_yesterday" } }],
    ["galti se diesel 500 likh diya, cancel karo", { intent: "cancel", target: { category: "diesel", amount_inr: 500 } }],
    ["నిన్న అడ్వాన్స్ క్యాన్సిల్ చేయండి", { intent: "cancel", target: { category: "driver_advance", when: "yesterday" } }],
    ["aaj koi kharcha nahi", { intent: "no_expense" }],
    ["ivala kharchu ledu", { intent: "no_expense" }],
    ["nothing spent today", { intent: "no_expense" }],
    ["mobile mein game khela", { intent: "unrecognised" }],
    ["Nagpur se Hyderabad ja raha hu", { intent: "unrecognised" }],
    ["...", { intent: "empty" }],
  ];
  for (const [text, want] of cases) {
    it(text, () => {
      const r = parse(text);
      expect(r).toMatchObject(want);
      expect(r.entries).toEqual([]);
    });
  }

  it("never throws on non-string input", () => {
    for (const bad of [undefined, null, 42, {}, ["diesel 500"]] as unknown[]) {
      expect(() => parse(bad as string)).not.toThrow();
    }
    expect(parse(null as unknown as string).intent).toBe("empty");
    expect(parse(500 as unknown as string)).toMatchObject({ intent: "clarify", question_type: "missing_category" });
  });

  it("cancel asks for confirmation before anything is marked cancelled", () => {
    expect(parse("kal wala 2000 advance cancel karo").question).toBe("Kal wala do hazaar ka Advance cancel karein?");
  });
});

describe("confidence", () => {
  it("is one object per entry, every value between 0 and 1", () => {
    for (const text of [...seedCases.map((c) => c.transcript), "chai 40 aur nashta 120, dono cash"]) {
      const r = parse(text);
      expect(r.confidence).toHaveLength(r.entries.length);
      for (const conf of r.confidence) {
        for (const v of Object.values(conf)) {
          expect(v).toBeGreaterThan(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("marks guesses amber (< 0.7): typo, FASTag-only toll, bare capitalised place", () => {
    const typo = parse("punture 350");
    expect(typo.entries[0].category).toBe("repair");
    expect(typo.confidence[0].category).toBeLessThan(0.7);
    const fastag = parse("fastag 1000");
    expect(fastag.entries[0].category).toBe("toll");
    expect(fastag.confidence[0].category).toBeLessThan(0.7);
    expect(parse("11.4k diesel Kamareddy").confidence[0].place).toBeLessThan(0.7);
  });

  it("is high for clear words and digits", () => {
    const r = parse("Nagpur cross kiya, 120 litre diesel bhara 11,400 diya UPI se");
    expect(r.confidence[0].category).toBeGreaterThanOrEqual(0.9);
    expect(r.confidence[0].amount_inr).toBeGreaterThanOrEqual(0.9);
    expect(r.confidence[0].payment_mode).toBeGreaterThanOrEqual(0.9);
  });
});

describe("keyword tables", () => {
  it("no category or payment word is also an everyday stopword", () => {
    const words = [...Object.values(CATEGORY_WORDS), ...Object.values(PAYMENT_WORDS)].flat();
    const clashes = words.filter((w) => {
      const keys = tokenize(w).map((t) => t.key);
      return keys.length === 1 && SETS.stop.has(keys[0]);
    });
    expect(clashes).toEqual([]);
  });
});
