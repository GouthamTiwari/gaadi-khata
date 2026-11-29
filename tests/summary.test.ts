// "Aaj ka hisaab" text: pure builder (summary.ts) and GET /api/summary.
// Route tests use a temp DATA_DIR and closeDb() so ./data is never touched.

import { signedIn } from "./support/session";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as getSummary } from "@/app/api/summary/route";
import { closeDb, getDb } from "@/lib/db";
import { insertConfirmedEntries, listTrucks } from "@/lib/repo";
import {
  buildSummary,
  countWords,
  MAX_SPEECH_WORDS,
  parseSummaryLang,
  shortPlate,
  truckDays,
  type Summary,
  type SummaryEntry,
  type SummaryInput,
} from "@/lib/summary";
import type { ParsedEntry } from "@/lib/types";

const TRUCKS = [
  { id: 1, plate: "TS08 UA 4521" },
  { id: 2, plate: "AP39 TB 7788" },
];

let nextId = 1;
function entry(over: Partial<SummaryEntry> & Pick<SummaryEntry, "truck_id" | "category" | "amount_inr">): SummaryEntry {
  return { id: nextId++, status: "confirmed", ...over };
}

/** The "seed + 2 entries" case from TASKS.md: diesel 11,400 + toll 6,900 on 4521, one flagged. */
function seedPlusTwo(): SummaryInput {
  const diesel = entry({ truck_id: 1, category: "diesel", amount_inr: 11400 });
  const toll = entry({ truck_id: 1, category: "toll", amount_inr: 6900 });
  return { trucks: TRUCKS, entries: [diesel, toll], flaggedEntryIds: [diesel.id] };
}

describe("buildSummary (Hindi)", () => {
  it("names the truck, the total in Indian format and the flag count", () => {
    const s = buildSummary(seedPlusTwo(), "hi");
    expect(s.display).toBe(
      "Aaj ka hisaab. Truck TS08 UA 4521 ne aaj ₹18,300 kharch kiye. Diesel ₹11,400. " +
        "1 entry check karni hai. Truck AP39 TB 7788 ka aaj koi kharcha nahi.",
    );
    expect(s.display).toContain("4521");
    expect(s.display).toContain("₹18,300");
  });

  it("speaks amounts in words and the short truck number", () => {
    const s = buildSummary(seedPlusTwo(), "hi");
    expect(s.speech).toBe(
      "Aaj ka hisaab. Truck 4521 ne aaj atharah hazaar teen sau rupaye kharch kiye. " +
        "Diesel gyarah hazaar chaar sau. Ek entry check karni hai. Truck 7788 ka aaj koi kharcha nahi.",
    );
    expect(s.speech).not.toMatch(/₹|\d{1,3},\d/);
    expect(s.wordCount).toBe(countWords(s.speech));
    expect(s.wordCount).toBeLessThanOrEqual(MAX_SPEECH_WORDS);
  });

  it("adds a total when two trucks spent, and plural flags", () => {
    const a = entry({ truck_id: 1, category: "diesel", amount_inr: 11400 });
    const b = entry({ truck_id: 2, category: "toll", amount_inr: 850 });
    const c = entry({ truck_id: 2, category: "toll", amount_inr: 850 });
    const s = buildSummary({ trucks: TRUCKS, entries: [b, c, a], flaggedEntryIds: [b.id, c.id] }, "hi");
    // Most spend first, then the total.
    expect(s.display).toBe(
      "Aaj ka hisaab. Truck TS08 UA 4521 ne aaj ₹11,400 kharch kiye. Diesel ₹11,400. " +
        "Truck AP39 TB 7788 ne aaj ₹1,700 kharch kiye. Toll ₹1,700. 2 entry check karni hain. Kul kharcha ₹13,100.",
    );
    expect(s.speech).toContain("Do entry check karni hain.");
    expect(s.speech).toContain("Kul kharcha terah hazaar ek sau rupaye.");
  });

  it("says all is well when nothing is flagged", () => {
    const s = buildSummary({ ...seedPlusTwo(), flaggedEntryIds: [] }, "hi");
    expect(s.display.endsWith("Koi entry check nahi karni.")).toBe(true);
  });

  it("handles a day with no spends", () => {
    const s = buildSummary({ trucks: TRUCKS, entries: [], flaggedEntryIds: [] }, "hi");
    expect(s.display).toBe(
      "Aaj ka hisaab. Truck TS08 UA 4521 aur AP39 TB 7788 ka aaj koi kharcha nahi. Koi entry check nahi karni.",
    );
    expect(s.speech).toBe("Aaj ka hisaab. Truck 4521 aur 7788 ka aaj koi kharcha nahi. Koi entry check nahi karni.");
  });

  it("handles no trucks at all", () => {
    expect(buildSummary({ trucks: [], entries: [], flaggedEntryIds: [] }, "hi").display).toBe(
      "Aaj ka hisaab. Koi truck nahi hai.",
    );
  });
});

describe("buildSummary (Telugu)", () => {
  it("is non-empty, different from Hindi, and uses Telugu number words", () => {
    const hi = buildSummary(seedPlusTwo(), "hi");
    const te = buildSummary(seedPlusTwo(), "te");
    expect(te.display.length).toBeGreaterThan(0);
    expect(te.display).not.toBe(hi.display);
    expect(te.speech).not.toBe(hi.speech);
    expect(te.display).toBe(
      "Ivalti lekka. Truck TS08 UA 4521 ivala ₹18,300 kharchu chesindi. Diesel ₹11,400. " +
        "1 entry check cheyyali. Truck AP39 TB 7788 ki ivala kharchu ledu.",
    );
    expect(te.speech).toBe(
      "Ivalti lekka. Truck 4521 ivala paddenimidi vela moodu vandalu rupayalu kharchu chesindi. " +
        "Diesel padakondu vela naalugu vandalu. Oka entry check cheyyali. Truck 7788 ki ivala kharchu ledu.",
    );
    expect(te.wordCount).toBeLessThanOrEqual(MAX_SPEECH_WORDS);
  });
});

describe("truckDays", () => {
  it("counts only confirmed spends; advances, freight and cancelled rows are left out", () => {
    const entries = [
      entry({ truck_id: 1, category: "diesel", amount_inr: 5000 }),
      entry({ truck_id: 1, category: "food", amount_inr: 300 }),
      entry({ truck_id: 1, category: "driver_advance", amount_inr: 2000 }),
      entry({ truck_id: 1, category: "freight_received", amount_inr: 45000 }),
      entry({ truck_id: 1, category: "repair", amount_inr: 25000, status: "cancelled" }),
    ];
    const cancelledId = entries[4].id;
    const [day] = truckDays({ trucks: [TRUCKS[0]], entries, flaggedEntryIds: [cancelledId] });
    expect(day.spendInr).toBe(5300);
    expect(day.topCategory).toEqual({ category: "diesel", amountInr: 5000 });
    expect(day.flagCount).toBe(0); // a cancelled row never counts as a flag
  });

  it("breaks a top-category tie by schema order", () => {
    const entries = [
      entry({ truck_id: 1, category: "toll", amount_inr: 500 }),
      entry({ truck_id: 1, category: "diesel", amount_inr: 500 }),
    ];
    expect(truckDays({ trucks: [TRUCKS[0]], entries, flaggedEntryIds: [] })[0].topCategory?.category).toBe("diesel");
  });
});

describe("word budget", () => {
  it("stays within 60 spoken words with many busy trucks and points to the screen for the rest", () => {
    const trucks = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, plate: `TS0${i} AB 10${i}${i}` }));
    const entries = trucks.flatMap((t, i) => [
      entry({ truck_id: t.id, category: "diesel", amount_inr: 12345 + i * 1000 }),
      entry({ truck_id: t.id, category: "toll", amount_inr: 777 }),
    ]);
    for (const lang of ["hi", "te"] as const) {
      const s: Summary = buildSummary({ trucks, entries, flaggedEntryIds: [entries[0].id] }, lang);
      expect(s.wordCount).toBeLessThanOrEqual(MAX_SPEECH_WORDS);
      expect(s.speech).toMatch(lang === "hi" ? /Baaki \S+ truck screen par dekhiye\./ : /Migata \S+ truck screen lo chudandi\./);
      // The screen text drops the same trucks, so both forms say the same thing.
      expect(s.display).toMatch(lang === "hi" ? /Baaki \d+ truck screen par dekhiye\./ : /Migata \d+ truck screen lo chudandi\./);
    }
  });
});

describe("helpers", () => {
  it("shortPlate keeps the trailing number", () => {
    expect(shortPlate("TS08 UA 4521")).toBe("4521");
    expect(shortPlate("DEMO")).toBe("DEMO");
  });

  it("parseSummaryLang", () => {
    expect(parseSummaryLang(null)).toBe("hi");
    expect(parseSummaryLang("")).toBe("hi");
    expect(parseSummaryLang("TE")).toBe("te");
    expect(parseSummaryLang("en")).toBeNull();
    expect(parseSummaryLang("xx")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// GET /api/summary
// ---------------------------------------------------------------------------

let dir: string;
let previousDataDir: string | undefined;

function spend(over: Pick<ParsedEntry, "category" | "amount_inr"> & Partial<ParsedEntry>): ParsedEntry {
  return { quantity: null, unit: null, place: null, vehicle: null, payment_mode: "cash", counterparty: null, ...over };
}

async function summaryJson(query = "") {
  const res = getSummary(signedIn("ramesh", `http://localhost/api/summary${query}`));
  return {
    status: res.status,
    body: (await res.json()) as Summary & { error?: string; since: number; speechHindi?: string },
  };
}

describe("GET /api/summary", () => {
  beforeEach(() => {
    previousDataDir = process.env.DATA_DIR;
    dir = mkdtempSync(path.join(os.tmpdir(), "gk-summary-"));
    process.env.DATA_DIR = dir;
    closeDb();
  });

  afterEach(() => {
    closeDb();
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
    rmSync(dir, { recursive: true, force: true });
  });

  it("seed + 2 entries: Hindi text has the truck, the Indian-format total and the flag count", async () => {
    const t4521 = listTrucks().find((t) => t.truck.plate === "TS08 UA 4521")!;
    // 200 L on a 500 km trip at 3.5 km/l is over the 142 L limit, so it is flagged.
    insertConfirmedEntries(
      t4521.trip!.id,
      [
        spend({ category: "diesel", amount_inr: 18000, quantity: 200, unit: "litre" }),
        spend({ category: "toll", amount_inr: 300 }),
      ],
      "diesel 18000 200 litre, toll 300",
      null,
    );
    const { status, body } = await summaryJson("?lang=hi");
    expect(status).toBe(200);
    expect(body.lang).toBe("hi");
    expect(body.display).toContain("TS08 UA 4521");
    expect(body.display).toContain("₹18,300");
    expect(body.display).toContain("1 entry check karni hai");
    expect(body.speech).toContain("Ek entry check karni hai");
    expect(body.wordCount).toBeLessThanOrEqual(MAX_SPEECH_WORDS);

    const te = await summaryJson("?lang=te");
    expect(te.status).toBe(200);
    expect(te.body.display.length).toBeGreaterThan(0);
    expect(te.body.display).not.toBe(body.display);
    // Telugu carries the Hindi speech for tts.ts's no-Telugu-voice fallback; Hindi does not.
    expect(te.body.speechHindi).toBe(body.speech);
    expect(body.speechHindi).toBeUndefined();
  });

  it("leaves out entries from before midnight IST", async () => {
    const t = listTrucks()[0];
    const [old] = insertConfirmedEntries(t.trip!.id, [spend({ category: "food", amount_inr: 500 })], "khana 500", null);
    const { body: first } = await summaryJson();
    expect(first.trucks[0].spendInr).toBe(500);
    getDb().prepare("UPDATE entries SET created_at = ? WHERE id = ?").run(first.since - 1, old.id);
    const { body } = await summaryJson();
    expect(body.trucks.every((d) => d.spendInr === 0)).toBe(true);
  });

  it("defaults to Hindi and refuses an unknown lang", async () => {
    expect((await summaryJson()).body.lang).toBe("hi");
    const bad = await summaryJson("?lang=fr");
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe("invalid");
  });
});
