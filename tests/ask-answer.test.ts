// Answers to the owner's questions: every number must match the ledger, only his
// own fleet is read, and nothing is written.

import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as askRoute } from "@/app/api/owner/ask/route";
import { askLedger, type Answer, type AskResult } from "@/lib/ask/answer";
import { closeDb, getDb } from "@/lib/db";
import { APP_LANGS, type AppLang } from "@/lib/langs";
import { fleetReport } from "@/lib/owner-feed";
import { addTruck, closeTrip, createOwnerAccount, getFleet, insertConfirmedEntries } from "@/lib/repo";
import { ensureSampleHistory } from "@/lib/sample-fleet";
import type { ParsedEntry } from "@/lib/types";
import { signedIn } from "./support/session";

let dir: string;
let previousDataDir: string | undefined;
beforeEach(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-ask-"));
  process.env.DATA_DIR = dir;
  closeDb();
});
afterEach(() => {
  closeDb();
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  rmSync(dir, { recursive: true, force: true });
});

function spend(category: ParsedEntry["category"], amount_inr: number, over: Partial<ParsedEntry> = {}): ParsedEntry {
  return { category, amount_inr, quantity: null, unit: null, place: null, vehicle: null, payment_mode: "cash", counterparty: null, ...over };
}
const ask = (text: string, lang: AppLang = "en") => askLedger(getFleet(1)!, { text }, lang);
function answer(text: string, lang: AppLang = "en"): Answer {
  const r = ask(text, lang);
  if (r.status !== "answer") throw new Error(`${text}: ${r.status}`);
  return r;
}

describe("sums over the ledger", () => {
  beforeEach(() => {
    // Trip 1 = Lakshmi / Raju, trip 2 = Bahubali / Suresh, ₹10,000 advance each.
    insertConfirmedEntries(1, [spend("diesel", 9200, { quantity: 100, unit: "litre", payment_mode: "upi" }), spend("food", 300)], "x", null);
    insertConfirmedEntries(2, [spend("diesel", 4000, { quantity: 45, unit: "litre", payment_mode: "fastag" }), spend("toll", 800)], "y", null);
  });

  it("spends by category, truck, driver and payment", () => {
    expect(answer("how much diesel did Lakshmi use today")).toMatchObject({
      about: "Lakshmi · Today",
      label: "Diesel",
      headline: "₹9,200",
      note: "100 litre",
      rows: [],
      speech: "The spend on diesel for Lakshmi today is 9,200 rupees. That is 100 litres.",
    });
    const all = answer("total spend today");
    expect(all.about).toBe("All trucks · Today");
    expect(all.headline).toBe("₹14,300");
    expect(all.rows).toEqual([
      { label: "Lakshmi", value: "₹9,500" },
      { label: "Bahubali", value: "₹4,800" },
    ]);
    expect(answer("what did Suresh spend this week")).toMatchObject({
      headline: "₹4,800",
      rows: [
        { label: "Diesel", value: "₹4,000" },
        { label: "Toll", value: "₹800" },
      ],
    });
    expect(answer("how much by UPI today")).toMatchObject({ label: "Spends · UPI", headline: "₹9,200" });
    expect(answer("how much toll yesterday")).toMatchObject({ headline: "₹0", note: "No spends for this." });
  });

  it("leaves out cancelled entries, advances and freight", () => {
    getDb().prepare("UPDATE entries SET status = 'cancelled' WHERE category = 'toll'").run();
    insertConfirmedEntries(2, [spend("driver_advance", 5000), spend("freight_received", 20000)], "z", null);
    expect(answer("total spend today").headline).toBe("₹13,500");
    expect(answer("freight this month").headline).toBe("₹20,000");
  });

  it("cash with one driver, with all, and what the owner owes", () => {
    expect(answer("how much cash does Raju have left")).toMatchObject({ label: "Cash with driver", headline: "₹500", about: "Raju" });
    // Suresh: the diesel was on FASTag, so only the toll came out of his cash.
    expect(answer("cash with drivers").headline).toBe("₹9,700");
    insertConfirmedEntries(1, [spend("repair", 2000)], "z", null);
    expect(answer("Raju ke paas kitna cash hai")).toMatchObject({ label: "You owe Raju", headline: "₹1,500" });
    expect(answer("cash with drivers")).toMatchObject({
      headline: "₹9,200",
      rows: [
        { label: "Suresh", value: "₹9,200" },
        { label: "You owe Raju", value: "₹1,500" },
      ],
    });
  });

  it("earning counts freight typed at settlement, and says loss in words", () => {
    closeTrip(1, 25000);
    expect(answer("profit this month")).toMatchObject({ label: "Earning", headline: "₹10,700" });
    expect(answer("Bahubali ki kamai")).toMatchObject({ label: "Loss", headline: "₹4,800" });
    const r = fleetReport(1, 7);
    expect(r.earningInr).toBe(10700);
  });

  it("says amounts in words in Hindi and Telugu", () => {
    expect(answer("लक्ष्मी में आज कितना डीज़ल लगा", "hi").speech).toContain("नौ हज़ार दो सौ रुपये");
    expect(answer("ఈరోజు లక్ష్మికి ఎంత డీజిల్", "te").speech).toContain("రూపాయలు");
  });
});

describe("over the sample fleet", () => {
  beforeEach(() => void ensureSampleHistory());

  it("answers every topic in all ten languages with no gaps", () => {
    for (const topic of ["spend", "freight", "earning", "cash", "mileage", "check", "where", "papers"]) {
      for (const { code } of APP_LANGS) {
        const question = { topic, category: null, payment: null, period: "last_month", truckId: null, driverId: null };
        const r = askLedger(getFleet(1)!, { question }, code) as Answer;
        expect(r.status).toBe("answer");
        for (const text of [r.label, r.headline, r.speech]) {
          expect(text).not.toBe("");
          expect(text).not.toMatch(/[{}]|undefined|NaN|null/);
        }
        // Whole sentences: they end like one, and have no "label: value".
        expect(r.speech).toMatch(/[.।۔]$/);
        expect(r.speech).not.toMatch(/: |  /);
        expect(r.rows.length).toBeLessThanOrEqual(4);
      }
    }
  });

  it("agrees with the report on mileage and shows the thirstiest truck first", () => {
    const truck = fleetReport(1, 90).trucks.find((x) => x.name === "Bahubali")!;
    expect(answer("Bahubali mileage").headline).toBe(`${truck.kmpl} km per litre`);
    expect(answer("mileage").headline).toContain("Bahubali");
  });

  it("knows where a truck is, or that the driver does not share it", () => {
    expect(answer("where is Toofan").headline).toMatch(/Near|km from/);
    expect(answer("where is Lakshmi").headline).toBe("Location is off");
  });

  it("knows when a paper runs out", () => {
    expect(answer("Lakshmi insurance").headline).toBe("Insurance expires in 12 days");
    const all = answer("insurance");
    expect(all.headline).toBe("Lakshmi: Insurance expires in 12 days");
    expect(all.rows.every((r) => r.value.startsWith("Insurance"))).toBe(true);
  });
});

describe("POST /api/owner/ask", () => {
  const post = (user: string, body: unknown) =>
    askRoute(signedIn(user, "http://localhost/api/owner/ask", { method: "POST", body: JSON.stringify(body) }));

  it("is for owners only, and wants a question of sensible length", async () => {
    expect((await post("raju", { text: "cash", lang: "en" })).status).toBe(403);
    expect((await askRoute(new Request("http://localhost/api/owner/ask", { method: "POST", body: "{}" }))).status).toBe(401);
    expect((await post("ramesh", { lang: "en" })).status).toBe(400);
    expect((await post("ramesh", { text: "x".repeat(301), lang: "en" })).status).toBe(413);
    expect(((await (await post("ramesh", { text: "sing a song", lang: "en" })).json()) as AskResult).status).toBe("unknown");
  });

  it("reads only the asker's own fleet and writes nothing", async () => {
    insertConfirmedEntries(1, [spend("diesel", 9200)], "x", null);
    const { fleet } = createOwnerAccount({ name: "Kiran", username: "kiran", pin: "9999", lang: "en", fleetName: "Kiran Roadways" });
    addTruck(fleet.id, "KA05 ZZ 0001", 40);
    const before = getDb().prepare("SELECT total_changes() AS n").get();
    const other = (await (await post("kiran", { text: "total diesel today", lang: "en" })).json()) as Answer;
    expect(other.headline).toBe("₹0");
    const stolen = { topic: "spend", category: null, payment: null, period: "today", truckId: 1, driverId: null };
    expect(((await (await post("kiran", { question: stolen, lang: "en" })).json()) as AskResult).status).toBe("unknown");
    expect(getDb().prepare("SELECT total_changes() AS n").get()).toEqual(before);
  });
});
