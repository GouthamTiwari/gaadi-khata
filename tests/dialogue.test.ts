// The driver dialogue (src/lib/dialogue.ts), driven with REAL parser output for
// seed transcripts. One named test per PROJECT_CONTEXT §4 row handled in Task 08
// (the row text is the test name), plus the "never save without a yes" invariant.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  INITIAL_STATE,
  firstUncertainField,
  findCancelMatch,
  istMidnight,
  personalOrTrip,
  run,
  step,
  type DialogueContext,
  type DialogueEvent,
  type DialogueState,
  type Effect,
  type SavedEntry,
} from "@/lib/dialogue";
import { parse } from "@/lib/parser";
import type { Lang, ParsedEntry, ParseResult } from "@/lib/types";

// ---- helpers ----------------------------------------------------------------

const SEED = new Map<string, string>(
  readFileSync(path.join(__dirname, "..", "seed", "parser_cases.jsonl"), "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as { id: string; transcript: string })
    .map((c) => [c.id, c.transcript]),
);
const seed = (id: string) => {
  const t = SEED.get(id);
  if (t === undefined) throw new Error(`no seed case ${id}`);
  return t;
};

const HI: DialogueContext = { lang: "hi", speakLang: "hi", tripOpen: true, tripId: 1 };
const TE: DialogueContext = { lang: "te", speakLang: "te", tripOpen: true, tripId: 1 };

/** A spoken/typed utterance with the parser's real result. */
function say(text: string, lang: Lang = "hi"): DialogueEvent {
  return { type: "utterance", text, result: parse(text, lang), audio: null };
}

const saves = (effects: Effect[]) => effects.filter((e): e is Extract<Effect, { type: "save" }> => e.type === "save");
const said = (effects: Effect[]) => effects.filter((e): e is Extract<Effect, { type: "say" }> => e.type === "say").map((e) => e.text);
const prompt = (s: DialogueState) => (s.phase === "asking" || s.phase === "review" ? s.prompt.text : null);

function drafted(s: DialogueState): ParsedEntry[] {
  if (s.phase === "review" || s.phase === "checking" || s.phase === "saving") return s.draft.entries;
  if (s.phase === "asking" && "draft" in s.ask) return s.ask.draft.entries;
  return [];
}

/** Haan to the read-back, then "no duplicate" from the server: returns the save effect. */
function confirmAndSave(state: DialogueState, ctx: DialogueContext = HI) {
  const yes = step(state, say("haan", ctx.lang), ctx);
  expect(yes.state.phase).toBe("checking");
  expect(yes.effects).toEqual([{ type: "check_duplicates", entries: drafted(state) }]);
  const checked = step(yes.state, { type: "duplicates_checked", indexes: [] }, ctx);
  expect(checked.state.phase).toBe("saving");
  return { state: checked.state, save: saves(checked.effects) };
}

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 29, 9, 0, 0); // 29 Nov 2026, 14:30 IST

function row(over: Partial<SavedEntry> & Pick<SavedEntry, "id" | "category" | "amount_inr">): SavedEntry {
  return {
    quantity: null,
    unit: null,
    place: null,
    vehicle: null,
    payment_mode: "unknown",
    counterparty: null,
    trip_id: 1,
    status: "confirmed",
    created_at: NOW - 60_000,
    transcript: "seed",
    ...over,
  };
}

// ---- §4 rows ------------------------------------------------------------------

describe("PROJECT_CONTEXT §4 rows", () => {
  it("Silence / nothing recognised", () => {
    // pc054: empty transcript → the fixed reply, spoken, nothing saved.
    const first = step(INITIAL_STATE, say(seed("pc054")), HI);
    expect(first.state).toEqual({ phase: "idle", message: { text: "Kuch sunai nahi diya, phir se boliye" } });
    expect(said(first.effects)).toEqual(["Kuch sunai nahi diya, phir se boliye"]);
    expect(saves(first.effects)).toEqual([]);

    // Silence while ASKING: re-ask once, then back to idle with Type instead (never stuck).
    const asked = step(INITIAL_STATE, say(seed("pc009")), HI);
    expect(asked.state.phase).toBe("asking");
    const again = step(asked.state, { type: "silence" }, HI);
    expect(again.state.phase).toBe("asking");
    expect(said(again.effects)).toEqual(["Diesel ke kitne paise diye?"]);
    expect(again.effects[0]).toMatchObject({ type: "say", listen: true });
    const gaveUp = step(again.state, { type: "silence" }, HI);
    expect(gaveUp.state.phase).toBe("idle");
    expect(gaveUp.effects).toContainEqual({ type: "offer_typing" });
    expect(saves(gaveUp.effects)).toEqual([]);

    // Silence during the read-back: asked once more aloud, then ✓ / ✗ wait. Never saved.
    const review = step(INITIAL_STATE, say(seed("pc001")), HI).state;
    const second = step(review, { type: "silence" }, HI);
    expect(second.state).toMatchObject({ phase: "review", asked: 2 });
    expect(second.effects).toEqual([expect.objectContaining({ type: "say", listen: true })]);
    expect(step(second.state, { type: "silence" }, HI)).toEqual({ state: second.state, effects: [] });
  });

  it("Noisy input, low STT confidence, or gibberish transcript", () => {
    const r = step(INITIAL_STATE, say(seed("pc055")), HI); // "hmm aaa ha"
    expect(r.state).toEqual({ phase: "idle", message: { text: "Awaaz saaf nahi aayi, phir se boliye" } });
    expect(r.effects).toContainEqual({ type: "offer_typing" });
    expect(saves(r.effects)).toEqual([]);

    // Gibberish as an ANSWER counts as unclear: re-asked once, then idle.
    const asked = step(INITIAL_STATE, say(seed("pc009")), HI).state;
    const once = step(asked, say(seed("pc055")), HI);
    expect(once.state).toMatchObject({ phase: "asking", asked: 2, unclear: "hmm aaa ha" });
    expect(step(once.state, say("asdf qwer"), HI).state.phase).toBe("idle");
  });

  it("Amount missing (diesel bhara)", () => {
    // pc009 → no entry, asks "Kitne paise diye?"; the next utterance fills only the amount.
    const asked = step(INITIAL_STATE, say(seed("pc009")), HI);
    expect(asked.state).toMatchObject({ phase: "asking", ask: { kind: "amount", pending: { category: "diesel", amount_inr: null } } });
    expect(prompt(asked.state)).toBe("Diesel ke kitne paise diye?");
    expect(saves(asked.effects)).toEqual([]);

    const filled = step(asked.state, say("11400"), HI);
    expect(filled.state.phase).toBe("review");
    expect(drafted(filled.state)).toEqual([
      { category: "diesel", amount_inr: 11400, quantity: null, unit: null, place: null, vehicle: null, payment_mode: "unknown", counterparty: null },
    ]);
    expect(prompt(filled.state)).toBe("डीज़ल, ग्यारह हज़ार चार सौ रुपये। ठीक है?");

    const { save } = confirmAndSave(filled.state);
    expect(save).toHaveLength(1);
    expect(save[0].entries.map((e) => [e.category, e.amount_inr])).toEqual([["diesel", 11400]]);
    expect(save[0].transcript).toBe("diesel bhara");

    // "500" (no category) asks what it was for, with category chips; the answer fills the category.
    const cat = step(INITIAL_STATE, say("500"), HI);
    expect(cat.state).toMatchObject({ phase: "asking", ask: { kind: "category" } });
    expect(prompt(cat.state)).toBe("Paanch sau rupaye kis cheez ke liye?");
    const toll = step(cat.state, say("toll"), HI);
    expect(drafted(toll.state).map((e) => [e.category, e.amount_inr])).toEqual([["toll", 500]]);
  });

  it("Two possible amounts (12000 ya 12500 yaad nahi)", () => {
    const asked = step(INITIAL_STATE, say(seed("pc021")), HI);
    expect(asked.state.phase).toBe("asking");
    if (asked.state.phase !== "asking") return;
    expect(asked.state.prompt.text).toBe("Baarah hazaar ya saadhe baarah hazaar?");
    expect(asked.state.chips).toEqual([
      { id: "amount:12000", label: "₹12,000" },
      { id: "amount:12500", label: "₹12,500" },
    ]);

    // Tap a chip → that amount, never a guess.
    const tapped = step(asked.state, { type: "chip", id: "amount:12500" }, HI);
    expect(drafted(tapped.state).map((e) => [e.category, e.amount_inr])).toEqual([["diesel", 12500]]);
    // Or say it.
    const spoken = step(asked.state, say("saadhe baarah hazaar"), HI);
    expect(drafted(spoken.state).map((e) => e.amount_inr)).toEqual([12500]);
    // A third amount is not one of the two: asked again.
    expect(step(asked.state, say("13000"), HI).state).toMatchObject({ phase: "asking", asked: 2 });

    // AI-mismatch shape (06): the unsure entry is left out, the other entries stay.
    const chai = parse("chai 60", "hi");
    const mismatch: ParseResult = {
      ...parse(seed("pc021"), "hi"),
      entries: chai.entries,
      confidence: chai.confidence,
      options: [11400, 14000],
      target: { category: "diesel" },
    };
    const both = step(INITIAL_STATE, { type: "utterance", text: "chai 60, diesel 11400", result: mismatch }, HI);
    const picked = step(both.state, { type: "chip", id: "amount:11400" }, HI);
    expect(drafted(picked.state).map((e) => [e.category, e.amount_inr])).toEqual([
      ["food", 60],
      ["diesel", 11400],
    ]);
    expect(prompt(picked.state)).toBe("दो एंट्री: खाना, साठ रुपये; डीज़ल, ग्यारह हज़ार चार सौ रुपये। ठीक है?");
  });

  it("One uncertain field (confidence < 0.7)", () => {
    // FASTag-only toll: category and place are amber; only ONE field is asked about (category first).
    const text = "fastag se 850 kata, Kamareddy toll pe";
    expect(firstUncertainField(parse(text, "hi"))).toEqual({ index: 0, field: "category" });
    const asked = step(INITIAL_STATE, say(text), HI);
    expect(asked.state).toMatchObject({ phase: "asking", ask: { kind: "field", field: "category" } });
    expect(prompt(asked.state)).toBe("Ye Toll tha na?");

    // "haan" accepts → straight to the read-back (the place is not asked about too).
    const ok = step(asked.state, say("haan"), HI);
    expect(ok.state.phase).toBe("review");
    expect(prompt(ok.state)).toBe("टोल, साढ़े आठ सौ रुपये, फ़ास्टैग, Kamareddy। ठीक है?");

    // A spoken fix replaces only that field.
    const fixed = step(asked.state, say("nahi, parking tha"), HI);
    expect(drafted(fixed.state).map((e) => [e.category, e.amount_inr, e.payment_mode])).toEqual([["parking", 850, "fastag"]]);
    // "nahi" alone asks the open question for that field.
    const open = step(asked.state, say("nahi"), HI);
    expect(open.state).toMatchObject({ phase: "asking", ask: { kind: "category", pending: { amount_inr: 850 } } });
  });

  it("Several spends in one sentence", () => {
    const r = step(INITIAL_STATE, say("chai pani 60, khana 220"), HI);
    expect(r.state.phase).toBe("review");
    expect(said(r.effects)).toEqual(["दो एंट्री: खाना, साठ रुपये; खाना, दो सौ बीस रुपये। ठीक है?"]);
    const { save } = confirmAndSave(r.state);
    expect(save).toHaveLength(1); // one confirm, one save of both
    expect(save[0].entries.map((e) => e.amount_inr)).toEqual([60, 220]);
  });

  it("Correction (nahi, 11,000 tha)", () => {
    // pc052 after pc001 while the card is under review: edits the unconfirmed entry, re-reads it.
    const review = step(INITIAL_STATE, say(seed("pc001")), HI).state;
    const fixed = step(review, say(seed("pc052")), HI);
    expect(fixed.state.phase).toBe("review");
    expect(drafted(fixed.state)[0]).toMatchObject({ category: "diesel", amount_inr: 11000, quantity: 120, place: "Nagpur", payment_mode: "upi" });
    expect(said(fixed.effects)).toEqual(["डीज़ल, ग्यारह हज़ार रुपये, यूपीआई, नागपुर। ठीक है?"]);
    expect(saves(fixed.effects)).toEqual([]);
    // "diesel nahi toll tha" changes the category.
    const toll = step(fixed.state, say(seed("pc053")), HI);
    expect(drafted(toll.state)[0]).toMatchObject({ category: "toll", amount_inr: 11000 });
    expect(confirmAndSave(toll.state).save[0].entries[0]).toMatchObject({ category: "toll", amount_inr: 11000 });

    // Nothing under review: the most recent CONFIRMED entry of this trip is changed by
    // saving a corrected copy and cancelling the old row, only after a spoken yes.
    const looking = step(INITIAL_STATE, say(seed("pc052")), HI);
    expect(looking.effects).toEqual([{ type: "lookup_entries" }]);
    const rows = [
      row({ id: 7, category: "diesel", amount_inr: 11400, quantity: 120, unit: "litre", place: "Nagpur", payment_mode: "upi", created_at: NOW - 30_000, transcript: seed("pc001") }),
      row({ id: 6, category: "toll", amount_inr: 850, created_at: NOW - 90_000 }),
      row({ id: 8, category: "food", amount_inr: 50, status: "cancelled", created_at: NOW - 10_000 }),
    ];
    const asked = step(looking.state, { type: "lookup_done", rows, now: NOW }, HI);
    expect(prompt(asked.state)).toBe(
      "Pichhli entry: डीज़ल, ग्यारह हज़ार चार सौ रुपये, यूपीआई, नागपुर. Isko डीज़ल, ग्यारह हज़ार रुपये, यूपीआई, नागपुर karein?",
    );
    expect(saves(asked.effects)).toEqual([]);
    const yes = step(asked.state, say("haan"), HI);
    expect(saves(yes.effects)).toEqual([
      expect.objectContaining({ replaces: 7, entries: [expect.objectContaining({ category: "diesel", amount_inr: 11000, quantity: 120 })] }),
    ]);
    // "nahi" keeps the ledger as it is.
    const no = step(asked.state, say("nahi"), HI);
    expect(no.state.phase).toBe("idle");
    expect(no.effects.some((e) => e.type === "save" || e.type === "cancel_entry")).toBe(false);
    // No saved entry → says so.
    expect(step(looking.state, { type: "lookup_done", rows: [], now: NOW }, HI).state).toMatchObject({
      phase: "idle",
      message: { text: "Badalne ke liye koi entry nahi mili." },
    });
  });

  it("Cancel (kal wala advance cancel karo)", () => {
    // pc020 → confirm question → yes → PATCH cancelled (never a delete).
    const looking = step(INITIAL_STATE, say(seed("pc020")), HI);
    expect(looking.state).toMatchObject({ phase: "looking", purpose: "cancel", target: { category: "driver_advance", amount_inr: 2000, when: "yesterday" } });
    const yesterday = istMidnight(NOW) - 3 * 60 * 60 * 1000;
    const rows = [
      row({ id: 3, category: "driver_advance", amount_inr: 2000, created_at: NOW - 5 * 60_000 }), // today: not "kal"
      row({ id: 2, category: "driver_advance", amount_inr: 2000, created_at: yesterday }),
      row({ id: 1, category: "driver_advance", amount_inr: 2000, created_at: yesterday - DAY }),
    ];
    const asked = step(looking.state, { type: "lookup_done", rows, now: NOW }, HI);
    expect(asked.state).toMatchObject({ phase: "asking", ask: { kind: "cancel", entry: { id: 2 } } });
    expect(prompt(asked.state)).toBe("Kal wala do hazaar ka Advance cancel karein?");
    expect(asked.effects.some((e) => e.type === "cancel_entry")).toBe(false);

    const yes = step(asked.state, say("haan"), HI);
    expect(yes.effects).toEqual([{ type: "cancel_entry", entryId: 2 }]);
    const done = step(yes.state, { type: "cancel_done" }, HI);
    expect(done.state).toMatchObject({ phase: "saved", kind: "cancelled", message: { text: "Cancel ho gaya." } });

    // "nahi" → nothing cancelled.
    const no = step(asked.state, { type: "tap_no" }, HI);
    expect(no.effects.some((e) => e.type === "cancel_entry")).toBe(false);
    // Nothing matching → says so.
    const none = step(looking.state, { type: "lookup_done", rows: rows.slice(0, 1), now: NOW }, HI);
    expect(none.state).toMatchObject({ phase: "idle", message: { text: "Aisi koi entry nahi mili." } });
    // Already-cancelled rows and other trips never match.
    expect(findCancelMatch([row({ id: 9, category: "toll", amount_inr: 850, status: "cancelled" })], { category: "toll" }, NOW, 1)).toBeNull();
    expect(findCancelMatch([row({ id: 9, category: "toll", amount_inr: 850, trip_id: 2 })], { category: "toll" }, NOW, 1)).toBeNull();
  });

  it("Possible duplicate (same category + amount within 2 minutes)", () => {
    const review = step(INITIAL_STATE, say("toll 850 fastag se kata"), HI).state;
    const yes = step(review, say("haan"), HI);
    expect(yes.effects).toEqual([{ type: "check_duplicates", entries: drafted(review) }]);
    const dup = step(yes.state, { type: "duplicates_checked", indexes: [0] }, HI);
    expect(dup.state).toMatchObject({ phase: "asking", ask: { kind: "duplicate" } });
    expect(prompt(dup.state)).toBe("टोल, साढ़े आठ सौ रुपये, फ़ास्टैग abhi save hua tha. Ye pehle wala hi hai?");
    expect(saves(dup.effects)).toEqual([]);

    // "haan" (it is the same one) → not saved again.
    const same = step(dup.state, say("haan"), HI);
    expect(same.state).toMatchObject({ phase: "idle", message: { text: "Theek hai, dobara save nahi kiya." } });
    expect(saves(same.effects)).toEqual([]);
    // "nahi" (a new toll) → saved.
    const fresh = step(dup.state, say("nahi"), HI);
    expect(saves(fresh.effects)).toHaveLength(1);
    expect(saves(fresh.effects)[0].entries[0]).toMatchObject({ category: "toll", amount_inr: 850 });

    // Two spends, one a repeat: "haan" saves only the new one.
    const two = step(INITIAL_STATE, say("toll 850 aur parking 100"), HI).state;
    const twoDup = run(two, [say("haan"), { type: "duplicates_checked", indexes: [0] }, say("haan")], HI);
    expect(saves(twoDup.all)[0].entries.map((e) => e.category)).toEqual(["parking"]);
  });

  it("Personal / out of scope (ghar pe 3000 bheje)", () => {
    const asked = step(INITIAL_STATE, say(seed("pc030")), HI);
    expect(asked.state).toMatchObject({ phase: "asking", ask: { kind: "personal", pending: { amount_inr: 3000 } } });
    expect(prompt(asked.state)).toBe("Ye trip ka kharcha hai ya personal?");
    if (asked.state.phase === "asking") expect(asked.state.chips.map((c) => c.id)).toEqual(["trip", "personal"]);

    // Personal → not saved, and the app says so.
    for (const answer of [say("personal hai"), { type: "chip", id: "personal" } as DialogueEvent]) {
      const r = step(asked.state, answer, HI);
      expect(r.state).toMatchObject({ phase: "idle", message: { text: "Theek hai, ye personal hai. Trip ke hisaab mein save nahi kiya." } });
      expect(saves(r.effects)).toEqual([]);
    }
    // Trip → asks the category (chips include Other), then the read-back confirms before saving.
    const trip = step(asked.state, say("trip ka kharcha"), HI);
    expect(trip.state).toMatchObject({ phase: "asking", ask: { kind: "category" } });
    if (trip.state.phase === "asking") expect(trip.state.chips.map((c) => c.id)).toContain("category:other");
    const other = step(trip.state, { type: "chip", id: "category:other" }, HI);
    expect(other.state.phase).toBe("review");
    expect(prompt(other.state)).toBe("दूसरा खर्चा, तीन हज़ार रुपये। ठीक है?");
    expect(saves(other.effects)).toEqual([]);
    expect(confirmAndSave(other.state).save[0].entries[0]).toMatchObject({ category: "other", amount_inr: 3000 });
    // "haan" is not an answer to "trip or personal?": asked again.
    expect(step(asked.state, say("haan"), HI).state).toMatchObject({ phase: "asking", asked: 2 });
  });

  it("No expense at all (aaj kuch kharcha nahi hua)", () => {
    const r = step(INITIAL_STATE, say(seed("pc029")), HI);
    expect(r.state).toEqual({ phase: "idle", message: { text: "Theek hai, koi entry nahi" } });
    expect(r.effects).toEqual([{ type: "say", text: "Theek hai, koi entry nahi", listen: false }]);
  });

  it("No microphone permission / unsupported browser", () => {
    // The machine never needs the mic: the whole flow works by typing and tapping.
    const r = run(INITIAL_STATE, [say(seed("pc001")), { type: "tap_yes" }, { type: "duplicates_checked", indexes: [] }], HI);
    expect(saves(r.all)).toHaveLength(1);
    const typedAnswer = run(INITIAL_STATE, [say(seed("pc009")), say("11400"), { type: "tap_yes" }, { type: "duplicates_checked", indexes: [] }], HI);
    expect(saves(typedAnswer.all)[0].entries[0]).toMatchObject({ category: "diesel", amount_inr: 11400 });
  });

  it("Mixed languages and accents", () => {
    // Telugu chip: questions in Telugu, Telugu yes-words confirm.
    const asked = step(INITIAL_STATE, say("diesel bhara", "te"), TE);
    expect(prompt(asked.state)).toBe("Diesel ki entha ichcharu?");
    const filled = step(asked.state, say("padakondu vela naalugu vandalu", "te"), TE);
    expect(drafted(filled.state)[0]).toMatchObject({ category: "diesel", amount_inr: 11400 });
    expect(confirmAndSave(filled.state, TE).save).toHaveLength(1);
    // Hindi spoken because there is no Telugu voice: the Telugu line is still shown.
    const fallback = step(INITIAL_STATE, say("diesel bhara", "te"), { ...TE, speakLang: "hi" });
    expect(fallback.state).toMatchObject({ prompt: { text: "Diesel ke kitne paise diye?", teluguText: "Diesel ki entha ichcharu?" } });
  });
});

// ---- other rules ----------------------------------------------------------------

describe("dialogue details", () => {
  it("a closed trip never reaches the read-back or a save", () => {
    const closed = { ...HI, tripOpen: false };
    const r = step(INITIAL_STATE, say(seed("pc001")), closed);
    expect(r.state).toMatchObject({ phase: "idle", message: { text: "Trip band hai, ab entry save nahi ho sakti." } });
  });

  it("a failed save goes back to the read-back and needs a new yes", () => {
    const { state } = confirmAndSave(step(INITIAL_STATE, say(seed("pc001")), HI).state);
    const failed = step(state, { type: "save_failed", message: "No network" }, HI);
    expect(failed.state).toMatchObject({ phase: "review", error: "No network" });
    expect(failed.effects).toEqual([]);
  });

  it("personalOrTrip reads simple answers", () => {
    expect(personalOrTrip("personal")).toBe("personal");
    expect(personalOrTrip("ghar ka hai")).toBe("personal");
    expect(personalOrTrip("trip ka")).toBe("trip");
    expect(personalOrTrip("gaadi ka kharcha")).toBe("trip");
    expect(personalOrTrip("haan")).toBeNull();
  });

  it("'nahi' to a question drops the pending entry, nothing saved", () => {
    for (const id of ["pc009", "pc021", "pc030"]) {
      const asked = step(INITIAL_STATE, say(seed(id)), HI).state;
      const r = step(asked, { type: "tap_no" }, HI);
      expect(r.state.phase, id).toBe("idle");
      expect(saves(r.effects)).toEqual([]);
    }
  });

  it("every asking state leaves on two silences (never stuck)", () => {
    const starts: DialogueEvent[][] = [
      [say(seed("pc009"))],
      [say("500")],
      [say(seed("pc021"))],
      [say(seed("pc030"))],
      [say("fastag se 850 kata, Kamareddy toll pe")],
      [say("toll 850"), say("haan"), { type: "duplicates_checked", indexes: [0] }],
      [say(seed("pc020")), { type: "lookup_done", rows: [row({ id: 2, category: "driver_advance", amount_inr: 2000, created_at: istMidnight(NOW) - 1000 })], now: NOW }],
      [say(seed("pc052")), { type: "lookup_done", rows: [row({ id: 7, category: "diesel", amount_inr: 11400 })], now: NOW }],
    ];
    for (const events of starts) {
      const asked = run(INITIAL_STATE, events, HI).state;
      expect(asked.phase).toBe("asking");
      const out = run(asked, [{ type: "silence" }, { type: "silence" }], HI);
      expect(out.state.phase).toBe("idle");
      expect(out.all.some((e) => e.type === "save" || e.type === "cancel_entry")).toBe(false);
    }
  });
});

// ---- invariant ------------------------------------------------------------------

describe("invariant: no save without a yes", () => {
  const YES_TEXTS = ["haan", "theek hai", "sari", "avunu"];
  const UTTERANCES = [
    ...YES_TEXTS, "nahi", "kaadu", "cancel",
    seed("pc001"), seed("pc009"), seed("pc020"), seed("pc021"), seed("pc029"), seed("pc030"), seed("pc052"), seed("pc053"),
    seed("pc054"), seed("pc055"), "11400", "12500", "500", "toll", "personal", "trip ka kharcha", "chai pani 60, khana 220",
    "fastag se 850 kata, Kamareddy toll pe", "toll 850 aur diesel bhara", "nahi, parking tha", "aaj wala 850 toll cancel karo",
  ].map((t) => say(t));
  const ROWS = [
    row({ id: 1, category: "toll", amount_inr: 850 }),
    row({ id: 2, category: "driver_advance", amount_inr: 2000, created_at: istMidnight(NOW) - 1000 }),
    row({ id: 3, category: "diesel", amount_inr: 11400 }),
  ];
  const OTHER: DialogueEvent[] = [
    { type: "tap_yes" }, { type: "tap_no" }, { type: "silence" }, { type: "reset" },
    { type: "chip", id: "yes" }, { type: "chip", id: "no" }, { type: "chip", id: "amount:12000" }, { type: "chip", id: "amount:12500" },
    { type: "chip", id: "category:other" }, { type: "chip", id: "category:toll" }, { type: "chip", id: "trip" }, { type: "chip", id: "personal" },
    { type: "duplicates_checked", indexes: [] }, { type: "duplicates_checked", indexes: [0] },
    { type: "lookup_done", rows: ROWS, now: NOW }, { type: "lookup_done", rows: [], now: NOW }, { type: "lookup_failed" },
    { type: "save_done", count: 1 }, { type: "save_failed", message: "x" }, { type: "cancel_done" }, { type: "cancel_failed", message: "x" },
  ];
  const POOL = [...UTTERANCES, ...OTHER];

  const isYes = (e: DialogueEvent) =>
    e.type === "tap_yes" || (e.type === "chip" && e.id === "yes") || (e.type === "utterance" && e.result.intent === "confirm_yes");

  it("random walks: every save / cancel effect follows a yes to exactly what it writes", () => {
    let seedNo = 12345;
    const rand = () => ((seedNo = (seedNo * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    let saveCount = 0;
    let cancelCount = 0;
    for (let walk = 0; walk < 3000; walk++) {
      let state: DialogueState = INITIAL_STATE;
      // Entries the driver said yes to in the read-back (reset whenever a new read-back starts).
      let confirmed: ParsedEntry[] | null = null;
      for (let i = 0; i < 25; i++) {
        const event = POOL[Math.floor(rand() * POOL.length)];
        const prev = state;
        const next = step(prev, event, HI);
        if (prev.phase === "review" && isYes(event)) confirmed = prev.draft.entries;
        for (const e of next.effects) {
          if (e.type === "save") {
            saveCount++;
            expect(isYes(event) || prev.phase === "checking" || (prev.phase === "asking" && prev.ask.kind === "duplicate")).toBe(true);
            if (e.replaces !== null) {
              // A correction of a saved row: only after yes to "Isko … karein?".
              expect(prev.phase === "asking" && prev.ask.kind === "edit_saved" && isYes(event)).toBe(true);
            } else {
              expect(confirmed).not.toBeNull();
              for (const entry of e.entries) expect(confirmed).toContain(entry);
            }
          }
          if (e.type === "cancel_entry") {
            cancelCount++;
            expect(prev.phase === "asking" && prev.ask.kind === "cancel" && isYes(event)).toBe(true);
          }
        }
        // A new read-back, a question about new entries, or idle: the old yes no longer counts.
        const keepsYes = next.state.phase === "checking" || next.state.phase === "saving" || (next.state.phase === "asking" && next.state.ask.kind === "duplicate");
        if (!keepsYes) confirmed = null;
        state = next.state;
      }
    }
    // The walks really reached the save and cancel paths.
    expect(saveCount).toBeGreaterThan(50);
    expect(cancelCount).toBeGreaterThan(5);
  });
});
