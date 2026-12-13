// One diesel bill paid two ways ("1500 diesel, 500 cash and 1000 UPI") is ONE card,
// one read-back sentence and one ledger row, while the parts stay separate rows so
// each payer counts right (cash from the driver's pocket, FASTag or card from the owner).
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as postEntries } from "@/app/api/entries/route";
import { NO_SPLIT, splitTotal, tappedEntry, tappedSplit } from "@/components/driver/TapEntry";
import { billTotal, billUnits, keepBills, mergeBills, validBills } from "@/lib/bills";
import { closeDb, getDb } from "@/lib/db";
import { INITIAL_STATE, step, type DialogueContext, type DialogueState, type Effect } from "@/lib/dialogue";
import { parse } from "@/lib/parser";
import { buildReadback } from "@/lib/readback";
import { getDriverView, listEntries } from "@/lib/repo";
import type { ParsedEntry } from "@/lib/types";
import { signedIn } from "./support/session";

const SAID = "1500 diesel 500 cash and 1000 UPI";

describe("the parser tags the parts of one bill", () => {
  it.each([
    SAID,
    "diesel 1500, 500 cash aur 1000 UPI",
    "diesel 500 cash 500 UPI",
    "40 liters diesel, 2,000 paid in cash, 2,000 paid via UPI.",
  ])("%s → both parts share a bill number", (text) => {
    const r = parse(text, "hi");
    expect(r.entries).toHaveLength(2);
    expect(r.bills).toEqual([1, 1]);
  });

  it.each(["diesel 1000 cash, toll 500 UPI", "chai 60, khana 220", "diesel 1500 cash"])("%s → no bill (separate spends)", (text) => {
    expect(parse(text, "hi").bills).toBeUndefined();
  });

  it("a bill among other spends is tagged on its parts only", () => {
    const r = parse("diesel 500 cash 500 UPI aur toll 200", "hi");
    expect(r.bills).toEqual([1, 1, null]);
  });
});

describe("bill helpers", () => {
  const e = (amount: number, pay: ParsedEntry["payment_mode"]): ParsedEntry => ({
    category: "diesel", amount_inr: amount, quantity: null, unit: null, place: null, vehicle: null, payment_mode: pay, counterparty: null,
  });

  it("validBills drops tags that no longer line up, and lone tags", () => {
    expect(validBills([1, 2], [1, 1])).toEqual([1, 1]);
    expect(validBills([1, 2, 3], [1, 1])).toBeUndefined(); // lengths differ
    expect(validBills([1, 2], [1, null])).toBeUndefined(); // a bill of one is no bill
    expect(validBills([1, 2, 3], [1, 2, 1])).toEqual([1, null, 1]);
  });

  it("keepBills follows the entries that stay", () => {
    expect(keepBills([1, 1, null], (i) => i !== 2)).toEqual([1, 1]);
    expect(keepBills(undefined, () => true)).toBeUndefined();
  });

  it("billUnits groups parts in the order first said; billTotal adds them up", () => {
    const parts = [e(500, "cash"), e(1000, "upi")];
    expect(billUnits([...parts, e(200, "cash")], [1, 1, null])).toEqual([parts, [e(200, "cash")]]);
    expect(billTotal(parts)).toMatchObject({ category: "diesel", amount_inr: 1500, payment_mode: "unknown" });
  });

  it("mergeBills makes one list row per bill, keeps cancelled parts apart, totals the amount", () => {
    const rows = [
      { id: 11, bill_id: 10, amount_inr: 1000, status: "confirmed", flags: [] as string[] },
      { id: 10, bill_id: 10, amount_inr: 500, status: "confirmed", flags: ["x"] },
      { id: 9, bill_id: null, amount_inr: 200, status: "confirmed", flags: [] as string[] },
      { id: 8, bill_id: 7, amount_inr: 300, status: "confirmed", flags: [] as string[] },
      { id: 7, bill_id: 7, amount_inr: 300, status: "cancelled", flags: [] as string[] },
    ];
    const merged = mergeBills(rows);
    expect(merged.map((r) => [r.id, r.amount_inr, r.parts?.length ?? 1])).toEqual([[10, 1500, 2], [9, 200, 1], [8, 300, 1], [7, 300, 1]]);
    expect(merged[0].flags).toEqual(["x"]);
  });
});

describe("one sentence read back", () => {
  it("names the total, then each part with how it was paid", () => {
    const r = parse(SAID, "hi");
    expect(buildReadback(r.entries, "en", r.bills)).toBe("Diesel, 1,500 rupees, 500 rupees cash, 1,000 rupees UPI. Is that right?");
    expect(buildReadback(r.entries, "en")).toMatch(/^Two entries/); // without the tags, as before
  });
  it("works in Hindi script too", () => {
    const r = parse(SAID, "hi");
    const hi = buildReadback(r.entries, "hi", r.bills);
    expect(hi).toContain("डीज़ल");
    expect(hi).toContain("डेढ़ हज़ार"); // 1,500 the way drivers say it
    expect(hi).not.toMatch(/दो एंट्री/);
  });
});

describe("the dialogue keeps the bill through to the save", () => {
  const ctx: DialogueContext = { lang: "hi", speakLang: "hi", tripOpen: true, tripId: 1 };
  const say = (state: DialogueState, text: string) => step(state, { type: "utterance", text, result: parse(text, "hi"), audio: null }, ctx);

  it("the save effect carries the bill tags", () => {
    let s = say(INITIAL_STATE, SAID);
    expect(s.state.phase).toBe("review");
    s = step(s.state, { type: "tap_yes" }, ctx);
    const checking = s.effects.find((e) => e.type === "check_duplicates");
    expect(checking).toBeTruthy();
    s = step(s.state, { type: "duplicates_checked", indexes: [] }, ctx);
    const save = s.effects.find((e): e is Extract<Effect, { type: "save" }> => e.type === "save");
    expect(save?.entries.map((e) => [e.amount_inr, e.payment_mode])).toEqual([[500, "cash"], [1000, "upi"]]);
    expect(save?.bills).toEqual([1, 1]);
  });

  it("dropping a part as a duplicate leaves no lone bill tag", () => {
    let s = say(INITIAL_STATE, SAID);
    s = step(s.state, { type: "tap_yes" }, ctx);
    s = step(s.state, { type: "duplicates_checked", indexes: [0] }, ctx);
    s = step(s.state, { type: "tap_yes" }, ctx); // "same one, don't save" for the repeat
    const save = s.effects.find((e): e is Extract<Effect, { type: "save" }> => e.type === "save");
    if (save) {
      expect(save.entries).toHaveLength(1);
      expect(save.bills).toBeUndefined();
    }
  });
});

describe("the tap screen's cash / UPI / credit cards", () => {
  const ways = (parts: ParsedEntry[] | null) => parts?.map((e) => [e.amount_inr, e.payment_mode]);
  it("two cards with an amount → two parts", () => {
    expect(ways(tappedSplit("diesel", { ...NO_SPLIT, cash: "500", upi: "1000" }))).toEqual([[500, "cash"], [1000, "upi"]]);
  });
  it("all three cards → three parts, always in the order cash, UPI, credit", () => {
    const shares = { credit: "300", upi: "200", cash: "1000" };
    expect(ways(tappedSplit("diesel", shares))).toEqual([[1000, "cash"], [200, "upi"], [300, "credit"]]);
    expect(splitTotal(shares)).toBe(1500);
  });
  it("cash and credit, no UPI", () => {
    expect(ways(tappedSplit("repair", { ...NO_SPLIT, cash: "800", credit: "1200" }))).toEqual([[800, "cash"], [1200, "credit"]]);
  });
  it.each([
    [{ ...NO_SPLIT }],
    [{ ...NO_SPLIT, cash: "1500" }],
    [{ ...NO_SPLIT, upi: "0", cash: "500" }],
    [{ cash: "", upi: "", credit: "900" }],
  ])("refuses fewer than two amounts: %j", (shares) => {
    expect(tappedSplit("diesel", shares)).toBeNull();
  });
});

describe("saving a bill", () => {
  let dir: string;
  let previous: string | undefined;
  beforeEach(() => {
    previous = process.env.DATA_DIR;
    dir = mkdtempSync(path.join(os.tmpdir(), "gk-bills-"));
    process.env.DATA_DIR = dir;
    closeDb();
    getDb();
  });
  afterEach(() => {
    closeDb();
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
    rmSync(dir, { recursive: true, force: true });
  });

  function save(entries: ParsedEntry[], bills?: unknown, payments?: never) {
    void payments;
    const f = new FormData();
    f.append("entries", JSON.stringify(entries));
    f.append("transcript", SAID);
    f.append("truckId", "1");
    f.append("tripId", "1");
    if (bills !== undefined) f.append("bills", typeof bills === "string" ? bills : JSON.stringify(bills));
    return postEntries(signedIn("raju", "http://localhost/api/entries", { method: "POST", body: f }));
  }
  const mine = () => listEntries({ tripId: 1 }).filter((e) => e.transcript === SAID);

  it("stores the parts as rows sharing the first part's id, and the driver's cash drops by both", async () => {
    const before = getDriverView(1)!.balanceInr!;
    const r = parse(SAID, "hi");
    expect((await save(r.entries, r.bills)).status).toBe(201);
    const rows = mine().sort((a, b) => a.id - b.id);
    expect(rows.map((e) => [e.amount_inr, e.payment_mode])).toEqual([[500, "cash"], [1000, "upi"]]);
    expect(rows.every((e) => e.bill_id === rows[0].id)).toBe(true);
    expect(getDriverView(1)!.balanceInr).toBe(before - 1500);
  });

  it("an owner-paid part (FASTag) doesn't come out of the driver's cash", async () => {
    const before = getDriverView(1)!.balanceInr!;
    const parts = [tappedEntry("toll", "300", "cash"), tappedEntry("toll", "500", "fastag")];
    expect((await save(parts, [1, 1])).status).toBe(201);
    expect(getDriverView(1)!.balanceInr).toBe(before - 300);
  });

  it.each([["not json"], [[1]], [[1, 1, 1]], [["a", "b"]], [[0, 0]], [[1, 200]]])("a bad bills field %j is ignored: saved, no bill", async (bills) => {
    const r = parse(SAID, "hi");
    expect((await save(r.entries, bills)).status).toBe(201);
    expect(mine().every((e) => e.bill_id === null)).toBe(true);
  });
});
