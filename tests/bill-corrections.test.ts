// A bill paid more than one way can be corrected and cancelled as ONE thing, by voice,
// in the read-back, and from the list: "1500 diesel, 750 cash 750 UPI" saved, then
// "nhi nhi it was 2000 and 750 cash and 1250 UPI" replaces both parts with the new ones.
// Bills can have three parts (cash, UPI, credit).
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PATCH as patchEntry } from "@/app/api/entries/[id]/route";
import { POST as postEntries } from "@/app/api/entries/route";
import { editedBill, fieldsOf } from "@/components/driver/EditEntry";
import { fixBill, mergeBills, partsMismatch } from "@/lib/bills";
import { closeDb, getDb } from "@/lib/db";
import {
  CORRECTION_WINDOW_MS,
  INITIAL_STATE,
  step,
  type Ask,
  type DialogueContext,
  type DialogueState,
  type Effect,
  type SavedEntry,
  type Step,
} from "@/lib/dialogue";
import { parse } from "@/lib/parser";
import { buildReadback } from "@/lib/readback";
import { getEntry, insertConfirmedEntries, listEntries } from "@/lib/repo";
import type { ParsedEntry, PaymentMode } from "@/lib/types";
import { signedIn } from "./support/session";

const NOW = 1_800_000_000_000;
const e = (amount: number, pay: PaymentMode, category: ParsedEntry["category"] = "diesel"): ParsedEntry => ({
  category, amount_inr: amount, quantity: null, unit: null, place: null, vehicle: null, payment_mode: pay, counterparty: null,
});
const row = (id: number, amount: number, pay: PaymentMode, over: Partial<SavedEntry> = {}): SavedEntry => ({
  ...e(amount, pay), id, trip_id: 1, status: "confirmed", created_at: NOW - 30_000, transcript: "diesel 1500 750 cash 750 upi", bill_id: null, ...over,
});
/** The saved bill: diesel ₹1,500 as ₹750 cash + ₹750 UPI (rows 20 and 21). */
const BILL = [row(20, 750, "cash", { bill_id: 20 }), row(21, 750, "upi", { bill_id: 20 })];
const ways = (list: readonly ParsedEntry[] | undefined) => list?.map((x) => [x.amount_inr, x.payment_mode]);

const ctx: DialogueContext = { lang: "hi", speakLang: "hi", tripOpen: true, tripId: 1, now: NOW };
const say = (state: DialogueState, text: string, c: DialogueContext = ctx) =>
  step(state, { type: "utterance", text, result: parse(text, "hi"), audio: null }, c);
const asked = (s: Step): Ask | null => (s.state.phase === "asking" ? s.state.ask : null);
const saveOf = (s: Step) => s.effects.find((x): x is Extract<Effect, { type: "save" }> => x.type === "save");
const cancelOf = (s: Step) => s.effects.find((x): x is Extract<Effect, { type: "cancel_entry" }> => x.type === "cancel_entry");
/** A correction said with nothing pending: the app looks up the trip's rows, then asks. */
function correct(text: string, rows: SavedEntry[], now = NOW, c: DialogueContext = { ...ctx, recent: [] }): Step {
  const s = say(INITIAL_STATE, text, c);
  expect(s.state.phase).toBe("looking");
  return step(s.state, { type: "lookup_done", rows, now }, c);
}

describe("the parser hears a bill said again as a correction", () => {
  it.each([
    ["nhi nhi it was 2000 and 750 cash and 1250 UPI", 2000, [[750, "cash"], [1250, "upi"]]],
    ["nahi nahi 2000 tha, 750 cash aur 1250 UPI", 2000, [[750, "cash"], [1250, "upi"]]],
    ["नहीं 2000 था 750 कैश 1250 यूपीआई", 2000, [[750, "cash"], [1250, "upi"]]],
    ["kaadu 2000, 750 cash 1250 upi", 2000, [[750, "cash"], [1250, "upi"]]],
    ["nahi, 750 cash 750 upi", 1500, [[750, "cash"], [750, "upi"]]],
    ["sorry 1000 cash 500 credit", 1500, [[1000, "cash"], [500, "credit"]]],
    ["no it was 500 cash 500 upi 500 credit", 1500, [[500, "cash"], [500, "upi"], [500, "credit"]]],
    ["cash 750 upi 1250 tha", 2000, [[750, "cash"], [1250, "upi"]]],
    ["750 cash 1250 upi tha", 2000, [[750, "cash"], [1250, "upi"]]],
    ["nahi diesel 2000 tha 750 cash 1250 upi", 2000, [[750, "cash"], [1250, "upi"]]],
  ] as const)("%s", (text, total, parts) => {
    const r = parse(text, "hi");
    expect(r.intent).toBe("correction");
    expect(r.correction?.value).toBe(total);
    expect(r.correction?.parts?.map((p) => [p.amount_inr, p.payment_mode])).toEqual(parts);
    expect(partsMismatch(r.correction!)).toBe(false);
  });

  it("keeps a total the shares do not add up to, so the driver can be told", () => {
    const r = parse("nahi 2000 tha 750 cash 1000 upi", "hi");
    expect(r.intent).toBe("correction");
    expect(partsMismatch(r.correction!)).toBe(true);
  });

  it.each(["diesel 2000 750 cash 1250 upi", "diesel 1500 tha 750 cash 750 upi", "diesel 1500 500 cash 500 upi 500 credit"])(
    "%s is a fresh spend (a kind of spend and no 'no'/'sorry')",
    (text) => {
      const r = parse(text, "hi");
      expect(r.intent).toBe("expense");
      expect(r.bills?.every((b) => b === 1)).toBe(true);
    },
  );

  it.each(["nahi, diesel 500 cash aur toll 200 upi", "sorry, khana 200 cash, chai 50 upi"])("%s names two spends: not one bill", (text) => {
    const r = parse(text, "hi");
    expect(r.correction?.parts).toBeUndefined();
    expect(r.entries.map((x) => x.category)).toHaveLength(2);
  });

  it("one amount after 'nahi' is still the plain amount correction", () => {
    expect(parse("nahi 2000 tha", "hi").correction).toEqual({ field: "amount_inr", value: 2000 });
  });

  it("three ways said as a fresh spend make one bill of three parts", () => {
    const r = parse("diesel 1500, 500 cash, 500 upi and 500 udhaar", "hi");
    expect(ways(r.entries)).toEqual([[500, "cash"], [500, "upi"], [500, "credit"]]);
    expect(r.bills).toEqual([1, 1, 1]);
    expect(buildReadback(r.entries, "en", r.bills)).toBe("Diesel, 1,500 rupees, 500 rupees cash, 500 rupees UPI, 500 rupees credit. Is that right?");
  });
});

describe("fixBill", () => {
  const bill = [e(750, "cash"), e(750, "upi")];
  it("shares said again become the parts; litres and who was paid stay on the first", () => {
    const first = { ...e(750, "cash"), quantity: 16, unit: "litre", counterparty: "HP pump", place: "Nagpur" };
    const out = fixBill([first, e(750, "upi")], { field: "amount_inr", value: 2000, parts: [{ amount_inr: 750, payment_mode: "cash" }, { amount_inr: 1250, payment_mode: "upi" }] })!;
    expect(ways(out)).toEqual([[750, "cash"], [1250, "upi"]]);
    expect(out[0]).toMatchObject({ quantity: 16, counterparty: "HP pump", place: "Nagpur" });
    expect(out[1]).toMatchObject({ quantity: null, counterparty: null, place: "Nagpur", category: "diesel" });
  });
  it("a new total: the last part takes the difference", () => {
    expect(ways(fixBill(bill, { field: "amount_inr", value: 2000 })!)).toEqual([[750, "cash"], [1250, "upi"]]);
  });
  it("a new total too small for that: one entry, payment open", () => {
    expect(ways(fixBill(bill, { field: "amount_inr", value: 700 })!)).toEqual([[700, "unknown"]]);
  });
  it("a new amount with a payment one part has changes that part", () => {
    expect(ways(fixBill(bill, { field: "amount_inr", value: 1000 }, "cash")!)).toEqual([[1000, "cash"], [750, "upi"]]);
  });
  it("one payment for all: one entry of the total", () => {
    expect(ways(fixBill(bill, { field: "payment_mode", value: "upi" })!)).toEqual([[1500, "upi"]]);
  });
  it("a kind of spend and a place go on every part", () => {
    expect(fixBill(bill, { field: "category", value: "toll" })!.map((p) => p.category)).toEqual(["toll", "toll"]);
    expect(fixBill(bill, { field: "place", value: "Nirmal" })!.map((p) => p.place)).toEqual(["Nirmal", "Nirmal"]);
  });
  it("refuses shares that don't add up, junk amounts, and a lone entry with nothing to split", () => {
    expect(fixBill(bill, { field: "amount_inr", value: 2000, parts: [{ amount_inr: 750, payment_mode: "cash" }, { amount_inr: 1000, payment_mode: "upi" }] })).toBeNull();
    expect(fixBill(bill, { field: "amount_inr", value: -5 })).toBeNull();
    expect(fixBill([e(1500, "cash")], { field: "amount_inr", value: 2000 })).toBeNull();
  });
});

describe("correcting a saved bill by voice", () => {
  it("the user's case: 'nhi nhi it was 2000 and 750 cash and 1250 UPI' replaces both parts", () => {
    const s = correct("nhi nhi it was 2000 and 750 cash and 1250 UPI", BILL);
    const a = asked(s);
    expect(a?.kind).toBe("edit_saved");
    if (a?.kind !== "edit_saved") return;
    expect(a.bill?.old.map((r) => r.id)).toEqual([20, 21]);
    expect(ways(a.bill?.fixed)).toEqual([[750, "cash"], [1250, "upi"]]);
    expect(a.fixed.amount_inr).toBe(2000);
    const yes = step(s.state, { type: "tap_yes" }, ctx);
    const save = saveOf(yes);
    expect(ways(save?.entries)).toEqual([[750, "cash"], [1250, "upi"]]);
    expect(save?.bills).toEqual([1, 1]);
    expect(save?.replaces).toBe(20);
    expect(save?.replaceBill).toBe(true);
  });

  it("works after the app was closed and opened again (a few minutes later)", () => {
    const later = NOW + 5 * 60 * 1000;
    expect(5 * 60 * 1000).toBeLessThan(CORRECTION_WINDOW_MS);
    const a = asked(correct("nahi nahi 2000 tha, 750 cash aur 1250 UPI", BILL, later, { ...ctx, now: later, recent: [] }));
    expect(a?.kind).toBe("edit_saved");
  });

  it("too long after, it points to the list instead", () => {
    const later = NOW + CORRECTION_WINDOW_MS + 60_000;
    const s = correct("nahi nahi 2000 tha, 750 cash aur 1250 UPI", BILL, later);
    expect(s.state.phase).toBe("idle");
    expect(s.state.phase === "idle" && s.state.message?.key).toBe("tooOld");
  });

  it("the read-back names both bills in full", () => {
    const s = correct("nhi nhi it was 2000 and 750 cash and 1250 UPI", BILL);
    const text = s.state.phase === "asking" ? s.state.prompt.text : "";
    expect(text).toMatch(/Pichhli entry/);
    expect(text.match(/कैश|cash/gi)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it("'no' keeps the bill as it was", () => {
    const s = correct("nhi nhi it was 2000 and 750 cash and 1250 UPI", BILL);
    const no = step(s.state, { type: "tap_no" }, ctx);
    expect(no.state.phase).toBe("idle");
    expect(saveOf(no)).toBeUndefined();
  });

  it("a single saved entry said again as shares becomes a bill", () => {
    const single = [row(30, 1500, "cash")];
    const s = correct("nahi, 750 cash 750 upi", single);
    const a = asked(s);
    expect(a?.kind === "edit_saved" && ways(a.bill?.fixed)).toEqual([[750, "cash"], [750, "upi"]]);
    const save = saveOf(step(s.state, { type: "tap_yes" }, ctx));
    expect(save?.bills).toEqual([1, 1]);
    expect(save?.replaces).toBe(30);
    expect(save?.replaceBill).toBeUndefined(); // only one old row to cancel
  });

  it("a bill said again as three ways", () => {
    const a = asked(correct("no it was 500 cash 500 upi 500 credit", BILL));
    expect(a?.kind === "edit_saved" && ways(a.bill?.fixed)).toEqual([[500, "cash"], [500, "upi"], [500, "credit"]]);
  });

  it("'nahi 2000 tha' on a bill: the new total, the last part takes the difference", () => {
    const a = asked(correct("nahi 2000 tha", BILL));
    expect(a?.kind === "edit_saved" && ways(a.bill?.fixed)).toEqual([[750, "cash"], [1250, "upi"]]);
  });

  it("a total the shares don't add up to: told, nothing asked", () => {
    const s = say(INITIAL_STATE, "nahi 2000 tha 750 cash 1000 upi", { ...ctx, recent: BILL });
    expect(s.state.phase).toBe("idle");
    expect(s.state.phase === "idle" && s.state.message?.key).toBe("billMismatch");
  });

  it("asked to change, a further 'nahi 2500 tha' changes the proposal, not the old bill", () => {
    let s = correct("nhi nhi it was 2000 and 750 cash and 1250 UPI", BILL);
    s = say(s.state, "nahi 2500 tha");
    const a = asked(s);
    expect(a?.kind === "edit_saved" && ways(a.bill?.fixed)).toEqual([[750, "cash"], [1750, "upi"]]);
    expect(a?.kind === "edit_saved" && a.bill?.old.map((r) => r.id)).toEqual([20, 21]);
  });

  it("names the right bill when two are saved", () => {
    const toll = [row(40, 100, "cash", { category: "toll", bill_id: 40, created_at: NOW - 10_000 }), row(41, 100, "upi", { category: "toll", bill_id: 40, created_at: NOW - 10_000 })];
    const a = asked(correct("nahi diesel 2000 tha 750 cash 1250 upi", [...BILL, ...toll]));
    expect(a?.kind === "edit_saved" && a.bill?.old.map((r) => r.id)).toEqual([20, 21]);
  });

  it("right after saving, 'UPI tha' makes the whole bill UPI", () => {
    const s = say(INITIAL_STATE, "UPI tha", { ...ctx, recent: BILL });
    const a = asked(s);
    expect(a?.kind === "edit_saved" && ways(a.bill?.fixed)).toEqual([[1500, "upi"]]);
    expect(saveOf(step(s.state, { type: "tap_yes" }, ctx))?.replaceBill).toBe(true);
  });
});

describe("cancelling a saved bill", () => {
  it("a bare 'nahi' right after saving asks about the whole bill and cancels every part", () => {
    const s = say(INITIAL_STATE, "nahi", { ...ctx, recent: BILL });
    const a = asked(s);
    expect(a?.kind === "cancel" && a.parts?.map((r) => r.id)).toEqual([20, 21]);
    expect(a?.kind === "cancel" && a.entry.amount_inr).toBe(1500);
    expect(cancelOf(step(s.state, { type: "tap_yes" }, ctx))).toEqual({ type: "cancel_entry", entryId: 20, wholeBill: true });
  });

  it("'1500 wala diesel cancel karo' finds the bill by its total", () => {
    const s = say(INITIAL_STATE, "1500 wala diesel cancel karo");
    expect(s.state.phase).toBe("looking");
    const a = asked(step(s.state, { type: "lookup_done", rows: BILL, now: NOW }, ctx));
    expect(a?.kind === "cancel" && a.parts?.length).toBe(2);
  });

  it("a lone entry is cancelled on its own, as before", () => {
    const s = say(INITIAL_STATE, "nahi", { ...ctx, recent: [row(30, 1500, "cash")] });
    expect(cancelOf(step(s.state, { type: "tap_yes" }, ctx))).toEqual({ type: "cancel_entry", entryId: 30 });
  });
});

describe("correcting a bill in the read-back (not saved yet)", () => {
  const review = (text: string) => {
    const s = say(INITIAL_STATE, text);
    expect(s.state.phase).toBe("review");
    return s;
  };
  const draftOf = (s: Step) => (s.state.phase === "review" ? s.state.draft : null);

  it("'nahi 2000 tha, 750 cash 1250 UPI' replaces the parts", () => {
    const d = draftOf(say(review("diesel 1500 750 cash 750 upi").state, "nahi nahi 2000 tha, 750 cash aur 1250 UPI"));
    expect(ways(d?.entries)).toEqual([[750, "cash"], [1250, "upi"]]);
    expect(d?.bills).toEqual([1, 1]);
  });

  it("'nahi 2000 tha' changes the total, not one part to 2000", () => {
    const d = draftOf(say(review("diesel 1500 750 cash 750 upi").state, "nahi 2000 tha"));
    expect(ways(d?.entries)).toEqual([[750, "cash"], [1250, "upi"]]);
    expect(d?.bills).toEqual([1, 1]);
  });

  it("a lone entry said again as shares becomes a bill", () => {
    const d = draftOf(say(review("diesel 1500").state, "nahi, 750 cash 750 upi"));
    expect(ways(d?.entries)).toEqual([[750, "cash"], [750, "upi"]]);
    expect(d?.bills).toEqual([1, 1]);
  });

  it("the same bill said again replaces it instead of adding two more parts", () => {
    const d = draftOf(say(review("diesel 1500 750 cash 750 upi").state, "diesel 2000 1000 cash 1000 upi"));
    expect(ways(d?.entries)).toEqual([[1000, "cash"], [1000, "upi"]]);
    expect(d?.bills).toEqual([1, 1]);
  });

  it("one more spend keeps the bill together", () => {
    const d = draftOf(say(review("diesel 1500 750 cash 750 upi").state, "aur toll 200 cash"));
    expect(ways(d?.entries)).toEqual([[750, "cash"], [750, "upi"], [200, "cash"]]);
    expect(d?.bills).toEqual([1, 1, null]);
  });

  it("'UPI tha' on a bill makes it one UPI entry of the total", () => {
    const d = draftOf(say(review("diesel 1500 750 cash 750 upi").state, "nahi sab UPI tha"));
    expect(ways(d?.entries)).toEqual([[1500, "upi"]]);
    expect(d?.bills).toBeUndefined();
  });

  it("the corrected bill is saved as one bill", () => {
    let s = say(review("diesel 1500 750 cash 750 upi").state, "nhi nhi it was 2000 and 750 cash and 1250 UPI");
    s = step(s.state, { type: "tap_yes" }, ctx);
    s = step(s.state, { type: "duplicates_checked", indexes: [] }, ctx);
    expect(saveOf(s)?.bills).toEqual([1, 1]);
    expect(saveOf(s)?.replaces).toBeNull();
  });
});

describe("the list's edit sheet for a bill", () => {
  it("one amount per part; the kind of spend and place on every part", () => {
    const f = { ...fieldsOf(BILL[0]), place: "Nagpur" };
    expect(ways(editedBill(BILL, f, ["750", "1250"]) as ParsedEntry[])).toEqual([[750, "cash"], [1250, "upi"]]);
    expect((editedBill(BILL, f, ["750", "1250"]) as ParsedEntry[]).every((p) => p.place === "Nagpur")).toBe(true);
    expect(editedBill(BILL, fieldsOf(BILL[0]), ["750", "750"])).toBe("same");
    expect(editedBill(BILL, fieldsOf(BILL[0]), ["750", "abc"])).toBeNull();
    expect(editedBill(BILL, fieldsOf(BILL[0]), ["750", "0"])).toBeNull();
  });

  it("the edit from the list asks about the whole bill and replaces it", () => {
    const [first] = mergeBills(BILL);
    const { parts, ...entry } = first;
    const fixed = [e(750, "cash"), e(1250, "upi")];
    const s = step(INITIAL_STATE, { type: "edit", entry, fixed: { ...fixed[0], amount_inr: 2000, payment_mode: "unknown" }, text: "x", bill: { old: parts!, fixed } }, ctx);
    const save = saveOf(step(s.state, { type: "tap_yes" }, ctx));
    expect(ways(save?.entries)).toEqual([[750, "cash"], [1250, "upi"]]);
    expect(save?.replaceBill).toBe(true);
  });

  it("remove from the list cancels the whole bill", () => {
    const [first] = mergeBills(BILL);
    const { parts, ...entry } = first;
    const s = step(INITIAL_STATE, { type: "remove", entry, parts }, ctx);
    expect(cancelOf(step(s.state, { type: "tap_yes" }, ctx))).toEqual({ type: "cancel_entry", entryId: 20, wholeBill: true });
  });
});

describe("the server replaces and cancels a whole bill", () => {
  let dir: string;
  let previous: string | undefined;
  beforeEach(() => {
    previous = process.env.DATA_DIR;
    dir = mkdtempSync(path.join(os.tmpdir(), "gk-billfix-"));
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

  const saveBill = () => insertConfirmedEntries(1, [e(750, "cash"), e(750, "upi")], "diesel 1500 750 cash 750 upi", null, undefined, null, null, null, { bills: [1, 1] });
  const status = (id: number) => getEntry(id)?.status;

  function post(entries: ParsedEntry[], fields: Record<string, string>) {
    const f = new FormData();
    f.append("entries", JSON.stringify(entries));
    f.append("transcript", "sudhar");
    f.append("truckId", "1");
    f.append("tripId", "1");
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    return postEntries(signedIn("raju", "http://localhost/api/entries", { method: "POST", body: f }));
  }
  const patch = (id: number, body: unknown) =>
    patchEntry(signedIn("raju", `http://localhost/api/entries/${id}`, { method: "PATCH", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }), {
      params: Promise.resolve({ id: String(id) }),
    });

  it("replaces_bill=1 cancels every old part and saves the new bill, kept at the old time", async () => {
    const [a, b] = saveBill();
    const res = await post([e(750, "cash"), e(1250, "upi")], { replaces: String(a.id), replaces_bill: "1", bills: "[1,1]" });
    expect(res.status).toBe(201);
    expect([status(a.id), status(b.id)]).toEqual(["cancelled", "cancelled"]);
    const fresh = listEntries({ tripId: 1 }).filter((r) => r.transcript === "sudhar").sort((x, y) => x.id - y.id);
    expect(ways(fresh)).toEqual([[750, "cash"], [1250, "upi"]]);
    expect(fresh.every((r) => r.bill_id === fresh[0].id && r.status === "confirmed" && r.created_at === a.created_at)).toBe(true);
  });

  it("without replaces_bill only the named part is cancelled (the old behaviour)", async () => {
    const [a, b] = saveBill();
    expect((await post([e(800, "cash")], { replaces: String(a.id) })).status).toBe(201);
    expect([status(a.id), status(b.id)]).toEqual(["cancelled", "confirmed"]);
  });

  it("a second replace of the same bill is refused, so nothing counts twice", async () => {
    const [a, b] = saveBill();
    expect((await post([e(2000, "upi")], { replaces: String(a.id), replaces_bill: "1" })).status).toBe(201);
    expect((await post([e(2000, "upi")], { replaces: String(b.id), replaces_bill: "1" })).status).toBe(409);
  });

  it("PATCH with wholeBill cancels every part; without it, one", async () => {
    const [a, b] = saveBill();
    expect((await patch(b.id, { status: "cancelled", wholeBill: true })).status).toBe(200);
    expect([status(a.id), status(b.id)]).toEqual(["cancelled", "cancelled"]);
    const [c, d] = saveBill();
    expect((await patch(c.id, { status: "cancelled" })).status).toBe(200);
    expect([status(c.id), status(d.id)]).toEqual(["cancelled", "confirmed"]);
  });

  it.each([{ status: "cancelled", wholeBill: "yes" }, { status: "cancelled", wholeBill: true, amount_inr: 1 }, { wholeBill: true }])(
    "PATCH refuses %j",
    async (body) => {
      const [a] = saveBill();
      expect((await patch(a.id, body)).status).toBe(400);
      expect(status(a.id)).toBe("confirmed");
    },
  );

  it("a three-way bill is saved as one bill of three parts", async () => {
    const res = await post([e(500, "cash"), e(500, "upi"), e(500, "credit")], { bills: "[1,1,1]" });
    expect(res.status).toBe(201);
    const fresh = listEntries({ tripId: 1 }).filter((r) => r.transcript === "sudhar");
    expect(mergeBills(fresh)).toHaveLength(1);
    expect(mergeBills(fresh)[0].amount_inr).toBe(1500);
  });
});
