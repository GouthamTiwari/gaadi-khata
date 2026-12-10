// Finishing an entry by talking: how it was paid, details said a moment later, and
// everything a driver may say while the app waits for his yes.

import { describe, expect, it } from "vitest";
import { spokenLine } from "@/components/driver/speech";
import { INITIAL_STATE, step, VOICE_EDIT_WINDOW_MS, type DialogueContext, type DialogueState, type SavedEntry } from "@/lib/dialogue";
import { APP_LANGS } from "@/lib/langs";
import { parse } from "@/lib/parser";
import type { ParsedEntry } from "@/lib/types";

const NOW = 1_800_000_000_000;
const saved = (over: Partial<SavedEntry> = {}): SavedEntry => ({
  id: 7, trip_id: 1, status: "confirmed", created_at: NOW - 30_000, transcript: "mechanic 1800", category: "repair", amount_inr: 1800,
  quantity: null, unit: null, place: null, vehicle: null, payment_mode: "unknown", counterparty: null, ...over,
});
const ctx = (recent: SavedEntry[] = []): DialogueContext => ({ lang: "hi", speakLang: "hi", tripOpen: true, tripId: 1, askPayment: true, recent, now: NOW });
const say = (text: string) => ({ type: "utterance" as const, text, result: parse(text, "hi"), audio: null });
const short = (e: ParsedEntry) => [e.category, e.amount_inr, e.payment_mode].join(" ");
const hear = (state: DialogueState, text: string, c = ctx()) => step(state, say(text), c);
const draftOf = (s: DialogueState) => (s.phase === "review" ? s.draft : s.phase === "asking" && "draft" in s.ask ? s.ask.draft : null)?.entries.map(short);

describe("right after saving", () => {
  it.each([
    "okay so that 1800 mechanic was upi", "woh mechanic ka 1800 phonepay kiya", "woh mechanic ka 1800 googlepay kiya", "woh 1800 paytm kiya tha", "UPI", "upi tha", "phonepe se kiya",
    "mechanic wala UPI tha", "it was paid by google pay", "mechanic 1800 upi", "वो मैकेनिक का अठारह सौ फ़ोन पे से किया था।", "మెకానిక్ ది ఫోన్ పే తో ఇచ్చాను",
  ])("fills in the payment, after a yes: %s", (text) => {
    const asked = hear(INITIAL_STATE, text, ctx([saved()]));
    expect(asked.state).toMatchObject({ phase: "asking", ask: { kind: "edit_saved", entry: { id: 7 }, fixed: { category: "repair", amount_inr: 1800, payment_mode: "upi" } } });
    expect(asked.effects.some((e) => e.type === "save")).toBe(false);
    expect(hear(asked.state, "haan", ctx([saved()])).effects[0]).toMatchObject({ type: "save", replaces: 7 });
  });

  it("also takes a place, litres, or a bare cancel", () => {
    const diesel = saved({ category: "diesel", payment_mode: "cash" });
    expect(hear(INITIAL_STATE, "80 litre", ctx([diesel])).state).toMatchObject({ ask: { kind: "edit_saved", fixed: { quantity: 80, unit: "litre" } } });
    expect(hear(INITIAL_STATE, "Nagpur mein", ctx([diesel])).state).toMatchObject({ ask: { kind: "edit_saved", fixed: { place: "Nagpur" } } });
    expect(hear(INITIAL_STATE, "cancel", ctx([diesel])).state).toMatchObject({ ask: { kind: "cancel", entry: { id: 7 } } });
  });

  it("is a spend of its own when it names another one", () => {
    const c = ctx([saved({ payment_mode: "cash" })]);
    for (const [text, entry] of [["toll 100 cash", "toll 100 cash"], ["mechanic ko 500 cash diya", "repair 500 cash"], ["ek aur mechanic 1800 upi", "repair 1800 upi"], ["mechanic 1800 upi", "repair 1800 upi"]]) {
      expect(draftOf(hear(INITIAL_STATE, text, c).state), text).toEqual([entry]);
    }
  });

  it("when the answer is no, the same words become a new spend instead of being lost", () => {
    const c = ctx([saved()]);
    const asked = hear(INITIAL_STATE, "mechanic 1800 cash", c);
    expect(draftOf(hear(asked.state, "nahi", c).state)).toEqual(["repair 1800 cash"]);
  });

  it.each(["1800 upi wala cancel karo", "phonepe wala 1800 cancel karo", "mechanic 1800 upi cancel"])("asks to cancel, not to change, when it says cancel: %s", (text) => {
    const asked = hear(INITIAL_STATE, text, ctx([saved()]));
    expect(asked.state.phase).toBe("looking");
    expect(asked.effects).toEqual([{ type: "lookup_entries" }]);
    expect(asked.effects.some((e) => e.type === "save")).toBe(false);
  });

  it("leaves entries older than two minutes alone", () => {
    const old = saved({ created_at: NOW - VOICE_EDIT_WINDOW_MS - 1 });
    expect(hear(INITIAL_STATE, "upi tha", ctx([old])).state.phase).not.toBe("asking");
  });
});

describe("when the payment was not said", () => {
  const asked = hear(INITIAL_STATE, "mechanic ko 2000 diya").state;
  it("asks for it, in every language", () => {
    expect(asked).toMatchObject({ phase: "asking", ask: { kind: "payment" }, chips: [{ id: "payment:cash" }, { id: "payment:upi" }, { id: "payment:card" }, { id: "payment:credit" }] });
    const lines = APP_LANGS.map(({ code }) => spokenLine(asked, code));
    expect(new Set(lines).size).toBe(10);
    for (const l of lines) expect(l).toMatch(/[?؟]$/);
  });
  it.each([["UPI", "upi"], ["cash diya", "cash"], ["google pay kiya", "upi"], ["udhaar", "credit"]])("%s", (answer, mode) => {
    expect(hear(asked, answer).state.phase).toBe("review"); // read back in full before the yes
    expect(draftOf(hear(asked, answer).state)).toEqual([`repair 2000 ${mode}`]);
  });
  it("goes on without it when he does not know, and never gives up on the entry", () => {
    for (const a of ["haan", "nahi", "pata nahi", "yaad nahi"]) expect(hear(asked, a).state.phase, a).toBe("review");
    const again = step(asked, { type: "silence" }, ctx());
    expect(again.state.phase).toBe("asking");
    expect(step(again.state, { type: "silence" }, ctx()).state.phase).toBe("review");
  });
  it("takes a correction first and then still asks", () => {
    expect(hear(asked, "nahi 1800 tha").state).toMatchObject({ phase: "asking", ask: { kind: "payment", draft: { entries: [{ amount_inr: 1800 }] } } });
    expect(draftOf(hear(asked, "phonepe se 1800").state)).toEqual(["repair 1800 upi"]);
  });
  it("is one question for several spends, and none for freight", () => {
    const two = hear(INITIAL_STATE, "toll 100 aur khana 200").state;
    expect(draftOf(hear(two, "dono cash").state)).toEqual(["toll 100 cash", "food 200 cash"]);
    expect(hear(INITIAL_STATE, "bhada 40000 mila").state.phase).toBe("review");
  });
});

describe("while the read-back waits", () => {
  const review = hear(INITIAL_STATE, "diesel 800 cash").state;
  it.each([
    "haan", "हाँ।", "हां", "Haan.", "haan save karo", "haan bhai theek hai", "yes", "Yes.", "yes save it", "yes that's right", "ओके", "यस", "okay", "Okay.", "ok", "sahi hai", "save kar do", "ji haan", "जी", "perfect",
    "sure", "done", "haan sahi hai save kar do", "అవును", "సరే", "ఓకే", "हो", "ஆமாம்", "হ্যাঁ", "હા", "ہاں", "ಹೌದು", "അതെ",
  ])("yes: %s", (text) => expect(hear(review, text).state.phase).toBe("checking"));

  it.each(["nahi", "नहीं।", "no", "galat hai", "kaadu", "కాదు", "नाही", "இல்லை", "না", "ના", "نہیں", "ಇಲ್ಲ", "അല്ല"])("no: %s", (text) => expect(hear(review, text).state.phase).toBe("idle"));

  it.each([
    ["upi se", ["diesel 800 upi"]], ["haan upi se", ["diesel 800 upi"]], ["nahi upi tha", ["diesel 800 upi"]], ["900", ["diesel 900 cash"]], ["diesel 900", ["diesel 900 cash"]],
    ["nahi 900 tha upi se", ["diesel 900 upi"]], ["aur toll 200 cash", ["diesel 800 cash", "toll 200 cash"]],
  ])("a change is read back again, never saved: %s", (text, entries) => {
    const next = hear(review, text);
    expect(next.state.phase).toBe("review");
    expect(draftOf(next.state)).toEqual(entries);
    expect(next.effects.map((e) => e.type)).toEqual(["say"]);
  });

  it.each(["kya", "ek minute ruko", "gaana chala do", "It's unbelievable. But 199"])("anything else is not a yes: %s", (text) => {
    expect(hear(review, text).state.phase).not.toBe("checking");
  });
});
