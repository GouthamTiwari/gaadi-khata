// Changing a saved entry: by voice within two minutes, from the list later. Never
// without a yes, and never by rewriting a row.

import { describe, expect, it } from "vitest";
import { editedEntry, fieldsOf } from "@/components/driver/EditEntry";
import { spokenLine } from "@/components/driver/speech";
import { findCorrected, INITIAL_STATE, run, step, VOICE_EDIT_WINDOW_MS, type DialogueContext, type SavedEntry } from "@/lib/dialogue";
import { APP_LANGS } from "@/lib/langs";
import { correctionOf, parse } from "@/lib/parser";

const NOW = 1_800_000_000_000;
const ctx: DialogueContext = { lang: "hi", speakLang: "hi", tripOpen: true, tripId: 1 };
let nextId = 1;
function row(over: Partial<SavedEntry> = {}): SavedEntry {
  return {
    id: nextId++, trip_id: 1, status: "confirmed", created_at: NOW - 30_000, transcript: "diesel 800", category: "diesel", amount_inr: 800,
    quantity: 10, unit: "litre", place: "Nagpur", vehicle: null, payment_mode: "cash", counterparty: null, ...over,
  };
}
const say = (text: string, audio: Blob | null = null) => ({ type: "utterance" as const, text, result: parse(text, "hi"), audio });

describe("what counts as a correction", () => {
  it.each([
    ["nhi nhi disel 800 nhi 100 tha", "amount_inr", 100],
    ["nahi nahi diesel 800 nahi 100 tha", "amount_inr", 100],
    ["it was not 500 it was 200", "amount_inr", 200],
    ["it wasn't 500, it was 200", "amount_inr", 200],
    ["no no it was 200 not 500", "amount_inr", 200],
    ["not 500, 200", "amount_inr", 200],
    ["200 instead of 500", "amount_inr", 200],
    ["500 ki jagah 200", "amount_inr", 200],
    ["maine 500 bola lekin 200 tha", "amount_inr", 200],
    ["I said 500 but it was 200", "amount_inr", 200],
    ["change it to 200", "amount_inr", 200],
    ["sorry 200", "amount_inr", 200],
    ["isko 200 karo", "amount_inr", 200],
    ["200 kar do", "amount_inr", 200],
    ["galti ho gayi, 100 tha", "amount_inr", 100],
    ["it was toll not diesel", "category", "toll"],
    ["it was not diesel it was toll", "category", "toll"],
    ["no it was cash not UPI", "payment_mode", "cash"],
    ["nahi 80 litre nahi 60 litre tha", "quantity", 60],
    ["नहीं नहीं डीज़ल 800 नहीं 100 था", "amount_inr", 100],
    ["800 కాదు 100", "amount_inr", 100],
    ["ডিজেল ৮০০ নয় ১০০ টাকা ছিল", "amount_inr", 100],
    ["டீசல் 800 இல்லை 100", "amount_inr", 100],
    ["ડીઝલ 800 નહીં 100 હતા", "amount_inr", 100],
    ["ڈیزل 800 نہیں 100 تھا", "amount_inr", 100],
    ["ಡೀಸೆಲ್ 800 ಅಲ್ಲ 100", "amount_inr", 100],
    ["ഡീസൽ 800 അല്ല 100", "amount_inr", 100],
    ["800 नाही 100 होते", "amount_inr", 100],
  ])("%s", (text, field, value) => {
    expect(parse(text, "hi")).toMatchObject({ intent: "correction", correction: { field, value } });
  });

  it.each([
    "hamali 1000 bola lekin 800 diya", "mechanic 800 bola lekin 500 diya", "police said 1000 but gave 500", "engine oil badlo 1200", "battery badal do 5500", "brake theek karo 800",
    "change this tyre 2000", "Raju ko 500 do", "500 likh do", "9200 add karo", "300 entry karo", "brake theek karo", "500 do", "ડીઝલ ના 500 અને ટોલ 200", "theek karo", "correct karo",
  ])("not a correction, and not a yes: %s", (text) => {
    expect(["correction", "confirm_yes"]).not.toContain(parse(text, "hi").intent);
  });

  it.each(["isko 500 advance diya", "clutch plate change karwaya 6500", "oil change 500 cash", "tyre badal 2000", "sorry diesel 500 cash", "khana 200 aur chai 50 tha", "diesel 900 karo"])(
    "still a new spend: %s",
    (text) => expect(parse(text, "hi").intent).toBe("expense"),
  );

  it("knows which entry is meant", () => {
    expect(correctionOf("diesel 800 nahi 100 tha")).toEqual({ category: "diesel", amount_inr: 800 });
    expect(correctionOf("diesel nahi toll tha")).toEqual({ category: "diesel" });
    expect(correctionOf("nahi 200")).toEqual({});
    expect(correctionOf("no it was toll")).toEqual({}); // what it should become, not what it was
  });
});

describe("yes, no and a spend in the other seven languages", () => {
  it.each([["হ্যাঁ", "না"], ["होय", "नाही"], ["ஆமாம்", "இல்லை"], ["હા", "ના"], ["ہاں", "نہیں"], ["ಹೌದು", "ಇಲ್ಲ"], ["അതെ", "അല്ല"]])("%s / %s", (yes, no) => {
    expect(parse(yes, "hi").intent).toBe("confirm_yes");
    expect(parse(no, "hi").intent).toBe("confirm_no");
  });
  it.each(["ডিজেল ১১৪০০ টাকা ইউপিআই", "டீசல் 11400 ரூபாய் யுபிஐ", "ડીઝલ 11400 રૂપિયા યુપીઆઈ", "ڈیزل 11400 روپے یو پی آئی", "ಡೀಸೆಲ್ 11400 ರೂಪಾಯಿ ಯುಪಿಐ", "ഡീസൽ 11400 രൂപ യുപിഐ", "डिझेल 11400 रुपये यूपीआय"])(
    "%s",
    (text) => expect(parse(text, "hi")).toMatchObject({ intent: "expense", entries: [{ category: "diesel", amount_inr: 11400, payment_mode: "upi" }] }),
  );
});

describe("by voice, within two minutes", () => {
  it("shows old and new, says the new one, and changes it only after a yes", () => {
    const entry = row();
    const clip = new Blob(["x"]);
    const asked = run(INITIAL_STATE, [say("nhi nhi disel 800 nhi 100 tha", clip), { type: "lookup_done", rows: [entry], now: NOW }], ctx);
    expect(asked.state).toMatchObject({ phase: "asking", ask: { kind: "edit_saved", entry: { id: entry.id }, fixed: { amount_inr: 100, category: "diesel", place: "Nagpur" } } });
    expect(asked.all.some((e) => e.type === "save")).toBe(false);
    for (const { code } of APP_LANGS) expect(spokenLine(asked.state, code)).toMatch(/100|सौ|వంద/);
    const yes = step(asked.state, say("haan"), ctx);
    expect(yes.effects).toEqual([
      { type: "save", entries: [expect.objectContaining({ amount_inr: 100 })], transcript: "diesel 800 | sudhar: nhi nhi disel 800 nhi 100 tha", audio: clip, replaces: entry.id },
    ]);
    expect(step(asked.state, say("nahi"), ctx).effects.some((e) => e.type === "save")).toBe(false);
  });

  it("picks the entry that was named, else the newest", () => {
    const diesel = row({ created_at: NOW - 90_000 });
    const toll = row({ category: "toll", amount_inr: 500, created_at: NOW - 20_000 });
    const find = (said: Parameters<typeof findCorrected>[1]) => findCorrected([toll, diesel], said, NOW, 1);
    expect(find({ category: "diesel", amount_inr: 800 })).toBe(diesel);
    expect(find({ category: "diesel" })).toBe(diesel);
    expect(find({ amount_inr: 800 })).toBe(diesel);
    expect(find({})).toBe(toll);
    expect(find({ amount_inr: 999 })).toBe(toll); // misheard: the cards show what would change
  });

  it("does not change another kind of entry, or ask about no change at all", () => {
    const toll = row({ category: "toll", amount_inr: 300, quantity: null, unit: null });
    const oldDiesel = row({ created_at: NOW - 600_000 });
    expect(findCorrected([toll, oldDiesel], { category: "diesel", amount_inr: 800 }, NOW, 1)).toBe("old");
    const same = run(INITIAL_STATE, [say("nahi 300"), { type: "lookup_done", rows: [toll], now: NOW }], ctx);
    expect(same.state).toMatchObject({ phase: "idle", message: { key: "unchanged" } });
  });

  it("in a read-back of two spends, changes the one that was named", () => {
    const both = step(INITIAL_STATE, say("diesel 500 cash aur toll 200 cash"), ctx);
    const fixed = step(both.state, say("diesel 500 nahi 600"), ctx);
    expect(fixed.state).toMatchObject({ phase: "review", draft: { entries: [{ category: "diesel", amount_inr: 600 }, { category: "toll", amount_inr: 200 }] } });
  });

  it("adds the unit when only litres are corrected", () => {
    const entry = row({ quantity: null, unit: null });
    const { state } = run(INITIAL_STATE, [say("nahi 60 litre tha"), { type: "lookup_done", rows: [entry], now: NOW }], ctx);
    expect(state).toMatchObject({ ask: { fixed: { quantity: 60, unit: "litre" } } });
  });

  it("leaves older entries alone and says where to change them", () => {
    const old = row({ created_at: NOW - VOICE_EDIT_WINDOW_MS - 1 });
    const { state } = run(INITIAL_STATE, [say("nahi 200"), { type: "lookup_done", rows: [old], now: NOW }], ctx);
    expect(state).toMatchObject({ phase: "idle", message: { key: "tooOld" } });
    for (const { code } of APP_LANGS) expect(spokenLine(state, code)).toBeTruthy();
    expect(findCorrected([row({ status: "cancelled" }), row({ trip_id: 2 })], {}, NOW, 1)).toBeNull();
  });
});

describe("from the list, any time while the trip runs", () => {
  it("asks first, then saves a corrected copy", () => {
    const entry = row({ created_at: NOW - 5 * 3600_000 });
    const fixed = editedEntry(entry, { ...fieldsOf(entry), amount: "1,200" });
    if (fixed === null || fixed === "same") throw new Error("no change");
    const asked = step(INITIAL_STATE, { type: "edit", entry, fixed, text: "Diesel ₹1,200" }, ctx);
    expect(asked.state).toMatchObject({ phase: "asking", ask: { kind: "edit_saved" } });
    expect(step(asked.state, { type: "chip", id: "yes" }, ctx).effects[0]).toMatchObject({ type: "save", replaces: entry.id, audio: null });
    expect(step(INITIAL_STATE, { type: "remove", entry }, ctx).state).toMatchObject({ phase: "asking", ask: { kind: "cancel" } });
    expect(step(INITIAL_STATE, { type: "remove", entry }, { ...ctx, tripOpen: false }).state.phase).toBe("idle");
  });

  it("keeps what was not changed, and takes only real numbers", () => {
    const entry = row();
    const f = fieldsOf(entry);
    expect(editedEntry(entry, f)).toBe("same");
    expect(editedEntry(entry, { ...f, litres: "12.5" })).toMatchObject({ quantity: 12.5, unit: "litre", amount_inr: 800, place: "Nagpur" });
    expect(editedEntry(entry, { ...f, category: "toll" })).toMatchObject({ category: "toll", quantity: null, unit: null });
    expect(editedEntry(entry, { ...f, place: " " })).toMatchObject({ place: null });
    for (const amount of ["", "0", "-5", "12.5", "abc", "99999999"]) expect(editedEntry(entry, { ...f, amount })).toBeNull();
    expect(editedEntry(entry, { ...f, litres: "many" })).toBeNull();
    const exact = row({ quantity: 52.375 });
    expect(editedEntry(exact, { ...fieldsOf(exact), amount: "900" })).toMatchObject({ quantity: 52.375, amount_inr: 900 });
    const tyres = row({ category: "repair", quantity: 2, unit: "tyre" });
    expect(editedEntry(tyres, { ...fieldsOf(tyres), amount: "900" })).toMatchObject({ quantity: 2, unit: "tyre" });
  });
});
