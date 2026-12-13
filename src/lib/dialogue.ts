// The driver dialogue as a pure state machine (PROJECT_CONTEXT §4).
//
//   step(state, event, ctx) → { state, effects }
//
// No React, no fetch, no timers: the screen (DriverScreen.tsx) runs the
// effects (speak, POST, PATCH, look up entries) and feeds the results back in
// as events. That keeps every "what does the app say / save next" rule in one
// place that tests can drive with real parser output.
//
// States:  idle → review → asking(amount | category | choice | field | personal
//          | duplicate | cancel | edit_saved) → checking / saving / looking /
//          cancelling → saved
// ("listening" is the screen's mic state; the machine only says "listen after
// you speak this" on a `say` effect.)
//
// Safety rules kept here, and tested in tests/dialogue.test.ts:
// - A `save` effect is only ever emitted after a yes (spoken "haan" or ✓) to
//   the read-back of exactly those entries. Every edit sends the entries back
//   to review, so a changed entry is always read back again.
// - A `cancel_entry` effect only after a yes to "… cancel karein?".
// - A saved ledger row is never edited in place: a correction of a confirmed
//   entry saves a corrected copy and cancels the old row (after a yes).
// - No asking state can get stuck: an unclear answer or silence re-asks once,
//   then the dialogue returns to idle (nothing saved) and offers typing.
import {
  amountToWords,
  askAmount,
  askCancel,
  askCategory,
  askPersonal,
  askWhichAmount,
  categoryLabel,
  correctionOf,
  detailsOf,
  reply,
  type Details,
} from "@/lib/parser";
import { buildReadback, buildReask, DISCARDED_LINE, entryPhrase, paymentWord, readbackLang, unitPhrase, type ReadbackLang } from "@/lib/readback";
import { billTotal, billUnits, fixBill, keepBills, mergeBills, partsMismatch, tagUnits, validBills } from "@/lib/bills";
import { categoryEffect } from "@/lib/money";
import type { Category, FieldConfidence, Lang, ParsedEntry, ParseResult, PaymentMode } from "@/lib/types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Entries under discussion that are not saved yet. */
export interface Draft {
  /** Complete entries (category + amount known). */
  entries: ParsedEntry[];
  /** Same length and order as `entries`. */
  confidence: FieldConfidence[];
  /** What the driver first said (stored with the saved rows). */
  transcript: string;
  /** The first utterance's clip, if one was kept. Opaque to the machine. */
  audio: Blob | null;
  /** The one "is this field right?" question was already asked (or not needed). */
  fieldChecked: boolean;
  /** "Cash or UPI?" was already asked; once is enough. */
  paymentAsked?: boolean;
  /** Bill numbers beside `entries` (one bill paid two ways); see lib/bills.ts. Dropped if they stop lining up. */
  bills?: (number | null)[];
}

/** The entry still missing a piece (amount, category, or which of two amounts). */
export interface Pending {
  category: Category | null;
  amount_inr: number | null;
}

/** A confirmed ledger row as /api/entries/list returns it (only the fields the dialogue reads). */
export interface SavedEntry extends ParsedEntry {
  id: number;
  trip_id: number;
  status: "confirmed" | "cancelled";
  created_at: number;
  transcript: string;
  /** Set on the parts of one bill paid more than one way (the id of its first part). */
  bill_id?: number | null;
}

/** A saved entry, or a saved bill as one (its total, with its parts). */
type SavedUnit = SavedEntry & { parts?: SavedEntry[] };

/** Fields the low-confidence check may ask about, most important first. */
export const CHECK_FIELDS = ["amount_inr", "category", "payment_mode", "place", "quantity"] as const;
export type CheckField = (typeof CHECK_FIELDS)[number];

export type Ask =
  | { kind: "amount"; draft: Draft; pending: Pending }
  | { kind: "category"; draft: Draft; pending: Pending }
  | { kind: "choice"; draft: Draft; pending: Pending; options: number[] }
  | { kind: "field"; draft: Draft; index: number; field: CheckField }
  | { kind: "personal"; draft: Draft; pending: Pending }
  /** `draft` was already confirmed in review; `indexes` are the entries that look saved already. */
  | { kind: "duplicate"; draft: Draft; indexes: number[] }
  /** `parts`: the entry is a bill and every part is cancelled with it. */
  | { kind: "cancel"; entry: SavedEntry; when?: string; parts?: SavedEntry[] }
  /** How it was paid was not said: "repair, 1,800. Cash or UPI?" */
  | { kind: "payment"; draft: Draft }
  /**
   * `audio` is the driver saying the correction; it is kept with the corrected copy. `orNew` is
   * the same sentence as a spend of its own, for when the answer is "no, that was another one".
   */
  | {
      kind: "edit_saved";
      entry: SavedEntry;
      fixed: ParsedEntry;
      transcript: string;
      audio: Blob | null;
      orNew?: Draft;
      /**
       * A bill on either side: the saved parts (`entry` is the first) and what they become.
       * `fixed` is then the new total. All old parts are cancelled when it is saved.
       */
      bill?: { old: SavedEntry[]; fixed: ParsedEntry[] };
    };

/** A tappable answer under a question (ChoiceChips). `id` comes back in a `chip` event. */
export interface Chip {
  id: string;
  label: string;
}

/** What the app shows and speaks for the current state. */
export interface Prompt {
  text: string;
  /** Telugu version when the spoken line is Hindi (no Telugu voice on this device). */
  teluguText?: string;
  /** Which fixed line this is, so the screen can say it in the driver's own script (src/lib/voice/lines.ts). */
  key?: DialogueLineKey;
}

export type CancelTarget = NonNullable<ParseResult["target"]>;
export type Correction = NonNullable<ParseResult["correction"]>;

export type DialogueState =
  | { phase: "idle"; message: Prompt | null }
  | { phase: "saved"; message: Prompt; count: number; kind: "saved" | "cancelled" }
  | { phase: "review"; draft: Draft; prompt: Prompt; asked: number; error: string | null; unclear: string | null }
  | { phase: "asking"; ask: Ask; prompt: Prompt; chips: Chip[]; asked: number; unclear: string | null }
  /** Yes given; waiting for the duplicate check. */
  | { phase: "checking"; draft: Draft }
  | { phase: "saving"; draft: Draft; replaces: number | null }
  /** Waiting for the truck's recent entries (to find what to cancel or correct). */
  | { phase: "looking"; purpose: "cancel"; target: CancelTarget }
  | { phase: "looking"; purpose: "correction"; correction: Correction; text: string; audio: Blob | null }
  | { phase: "cancelling"; entry: SavedEntry };

export type DialogueEvent =
  /** A finished utterance (spoken or typed) and what the parser / understand API made of it. */
  | { type: "utterance"; text: string; result: ParseResult; audio?: Blob | null }
  /** Nothing was heard while the app waited for an answer. */
  | { type: "silence" }
  | { type: "tap_yes" }
  | { type: "tap_no" }
  | { type: "chip"; id: string }
  /** The driver opened a saved entry from the list and changed it, or wants it cancelled. */
  /** From the list. `bill`: the entry is a bill (its parts) or becomes one. */
  | { type: "edit"; entry: SavedEntry; fixed: ParsedEntry; text: string; bill?: { old: SavedEntry[]; fixed: ParsedEntry[] } }
  /** From the list. `parts`: the entry is a bill and every part goes. */
  | { type: "remove"; entry: SavedEntry; parts?: SavedEntry[] }
  /** Result of a `check_duplicates` effect: indexes of draft entries that match a recent save. */
  | { type: "duplicates_checked"; indexes: number[] }
  /** Result of a `lookup_entries` effect: the truck's recent rows, newest first. */
  | { type: "lookup_done"; rows: SavedEntry[]; now: number }
  | { type: "lookup_failed" }
  | { type: "save_done"; count: number }
  | { type: "save_failed"; message: string }
  | { type: "cancel_done" }
  | { type: "cancel_failed"; message: string }
  /** Truck changed or the screen was reset: drop everything unsaved. */
  | { type: "reset" };

export type Effect =
  /** Speak `text` (it is also on screen). With `listen`, open the mic for the answer afterwards. */
  | { type: "say"; text: string; listen: boolean }
  | { type: "check_duplicates"; entries: ParsedEntry[] }
  | { type: "lookup_entries" }
  /** POST /api/entries. With `replaces`, the server cancels that row in the same step. */
  | {
      type: "save";
      entries: ParsedEntry[];
      transcript: string;
      audio: Blob | null;
      replaces: number | null;
      bills?: (number | null)[];
      /** `replaces` is one part of a bill: every part of it is cancelled. */
      replaceBill?: boolean;
    }
  /** With `wholeBill`, every part of the bill the entry belongs to is cancelled. */
  | { type: "cancel_entry"; entryId: number; wholeBill?: boolean }
  | { type: "offer_typing" }
  | { type: "chime" };

export interface DialogueContext {
  /** The driver's language (for understanding his answers). */
  lang: Lang;
  /** The language the app actually speaks (Hindi when there is no Telugu voice). */
  speakLang: ReadbackLang;
  /** False when the current trip is closed: nothing can be saved or cancelled. */
  tripOpen: boolean;
  /** The open trip, so cancel / correction only look at this trip's rows. */
  tripId: number | null;
  /** Ask how it was paid when that was not said. */
  askPayment?: boolean;
  /** The trip's saved entries and the server's clock, for "woh 1800 UPI tha" right after saving. */
  recent?: readonly SavedEntry[];
  now?: number;
}

export interface Step {
  state: DialogueState;
  effects: Effect[];
}

export const INITIAL_STATE: DialogueState = { phase: "idle", message: null };

/** Confidence below this is amber and gets one question (same threshold as EntryCard). */
export const LOW_CONFIDENCE = 0.7;
/** Confidence given to a value the driver just said in answer to a question. */
const ANSWERED = 0.95;
/** Duplicate window from PROJECT_CONTEXT §4. */
export const DUPLICATE_WINDOW_MS = 2 * 60 * 1000;
/**
 * A spoken "nahi, 100 tha" changes only an entry saved in the last two minutes (and a little
 * time to say it). Later it is too easy to change the wrong one; those are opened from the list.
 */
export const VOICE_EDIT_WINDOW_MS = 2 * 60 * 1000 + 20_000;
/**
 * A correction that says what changes ("nahi, 2000 tha, 750 cash 1250 UPI") may reach a little
 * further back: the app may have been closed and opened again in between. It is read back first.
 */
export const CORRECTION_WINDOW_MS = 10 * 60 * 1000;

// ---------------------------------------------------------------------------
// Fixed lines (romanised Hindi / Telugu, like the parser's questions)
// ---------------------------------------------------------------------------

type L = ReadbackLang;
const LINES = {
  nothingToConfirm: { hi: "Abhi confirm karne ke liye kuch nahi hai", te: "Ippudu confirm cheyyadaniki emi ledu" },
  giveUp: {
    hi: "Theek hai, abhi kuch save nahi kiya. Phir se boliye ya likh kar bhejiye.",
    te: "Sare, emi save cheyyaledu. Malli cheppandi leka type cheyyandi.",
  },
  dropped: { hi: "Theek hai, save nahi kiya.", te: "Sare, save cheyyaledu." },
  tripClosed: { hi: "Trip band hai, ab entry save nahi ho sakti.", te: "Trip close ayyindi, entry save avvadu." },
  personal: {
    hi: "Theek hai, ye personal hai. Trip ke hisaab mein save nahi kiya.",
    te: "Sare, idi personal. Trip lekkalo save cheyyaledu.",
  },
  personalReask: { hi: "Trip boliye ya personal boliye.", te: "Trip aa, personal aa cheppandi." },
  dupSkipped: { hi: "Theek hai, dobara save nahi kiya.", te: "Sare, malli save cheyyaledu." },
  notFound: { hi: "Aisi koi entry nahi mili.", te: "Alanti entry dorakaledu." },
  tooOld: {
    hi: "Ye entry purani hai. Badalne ke liye list mein us par tap kijiye.",
    te: "Aa entry paatadi. Marchadaniki list lo daanni tap cheyyandi.",
  },
  nothingToFix: { hi: "Badalne ke liye koi entry nahi mili.", te: "Marchadaniki entry emi ledu." },
  billMismatch: {
    hi: "Hisse jodkar total nahi banta. Poora bill phir se boliye.",
    te: "Bhagalu kalipithe total raadu. Bill motham malli cheppandi.",
  },
  lookupFailed: { hi: "Abhi entry dekh nahi paaye, phir se boliye.", te: "Ippudu entries chudalekapoyam, malli cheppandi." },
  cancelKept: { hi: "Theek hai, cancel nahi kiya.", te: "Sare, cancel cheyyaledu." },
  cancelled: { hi: "Cancel ho gaya.", te: "Cancel ayyindi." },
  unchanged: { hi: "Theek hai, kuch nahi badla.", te: "Sare, emi marchaledu." },
  saved: { hi: "Save ho gaya.", te: "Save ayyindi." },
} satisfies Record<string, Record<L, string>>;

/** Names of the fixed lines below; src/lib/voice/lines.ts has each one in all ten languages. */
export type DialogueLineKey = keyof typeof LINES;

function line(key: DialogueLineKey, ctx: DialogueContext): Prompt {
  return { ...bilingual(ctx, (l) => LINES[key][l]), key };
}

/** Builds a prompt in the spoken language, plus Telugu text when Telugu is wanted but Hindi is spoken. */
function bilingual(ctx: DialogueContext, make: (l: L) => string): Prompt {
  const text = make(ctx.speakLang);
  const wantsTe = readbackLang(ctx.lang) === "te";
  return wantsTe && ctx.speakLang !== "te" ? { text, teluguText: make("te") } : { text };
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------------------
// Small pure helpers (exported for tests and the screen)
// ---------------------------------------------------------------------------

/** A complete entry built from a pending one; unknown details stay empty. */
function entryFrom(p: { category: Category; amount_inr: number }): ParsedEntry {
  return {
    category: p.category,
    amount_inr: p.amount_inr,
    quantity: null,
    unit: null,
    place: null,
    vehicle: null,
    payment_mode: "unknown",
    counterparty: null,
  };
}

/** The amount an answer gives: "11400", "11400 diya", "nahi, 11,000 tha", "diesel 11400". */
export function amountFromAnswer(result: ParseResult): number | null {
  if (result.intent === "correction" && result.correction?.field === "amount_inr") {
    return typeof result.correction.value === "number" ? result.correction.value : null;
  }
  if (result.intent === "clarify" && result.question_type !== "two_amounts" && result.target?.amount_inr) {
    return result.target.amount_inr;
  }
  if (result.intent === "expense" && result.entries.length === 1) return result.entries[0].amount_inr;
  return null;
}

/** The category an answer gives: "toll", "toll tha", "diesel nahi toll tha", "parking 100". */
export function categoryFromAnswer(result: ParseResult): Category | null {
  if (result.intent === "correction" && result.correction?.field === "category") {
    return result.correction.value as Category;
  }
  if (result.intent === "clarify" && result.question_type === "missing_amount" && result.target?.category) {
    return result.target.category;
  }
  if (result.intent === "expense" && result.entries.length === 1) return result.entries[0].category;
  return null;
}

/** "Don't know" in answer to "cash or UPI?". */
const NOT_SURE = /\b(pata nahi|pata nhi|yaad nahi|yaad nhi|malum nahi|maloom nahi|don'?t know|dont know|not sure|skip|chhodo|chodo|rehne do|teliyadu|gurthu ledu)\b|पता नहीं|याद नहीं|मालूम नहीं|छोड़ो|रहने दो|తెలియదు|గుర్తు లేదు/i;
const PERSONAL_WORDS = /\b(personal|persnal|parsonal|ghar|ghar ka|ghar ke|family|apna|apne|khud|niji|intiki|illu|sontham|sonta)\b|निजी|घर|పర్సనల్|ఇంటి/i;
const TRIP_WORDS = /\b(trip|trp|gaadi|gadi|truck|business|dhandha|safar|kharcha|kharch|kharchu|bandi|lorry)\b|ट्रिप|गाड़ी|ట్రిప్|బండి/i;

/** "personal" / "trip" in answer to "Ye trip ka kharcha hai ya personal?"; null when unclear. */
export function personalOrTrip(text: string): "personal" | "trip" | null {
  const personal = PERSONAL_WORDS.test(text);
  const trip = TRIP_WORDS.test(text);
  if (personal === trip) return null; // neither, or both ("trip nahi personal" is rare; ask again)
  return personal ? "personal" : "trip";
}

/** The first field under LOW_CONFIDENCE across the entries, in CHECK_FIELDS order. */
export function firstUncertainField(draft: Pick<Draft, "entries" | "confidence">): { index: number; field: CheckField } | null {
  for (const field of CHECK_FIELDS) {
    for (let index = 0; index < draft.entries.length; index++) {
      const c = draft.confidence[index]?.[field];
      if (typeof c === "number" && c < LOW_CONFIDENCE) return { index, field };
    }
  }
  return null;
}

/** Applies a correction to one entry. Returns null when the value does not fit the field. */
export function applyCorrection(entry: ParsedEntry, fix: Correction): ParsedEntry | null {
  const v = fix.value;
  switch (fix.field) {
    case "amount_inr":
      return typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? { ...entry, amount_inr: v } : null;
    case "quantity":
      return typeof v === "number" && v > 0 ? { ...entry, quantity: v, unit: entry.unit ?? (entry.category === "diesel" ? "litre" : null) } : null;
    case "category":
      return typeof v === "string" ? { ...entry, category: v as Category } : null;
    case "payment_mode":
      return typeof v === "string" ? { ...entry, payment_mode: v as PaymentMode } : null;
    case "place":
      return typeof v === "string" && v.trim() ? { ...entry, place: v.trim() } : null;
    default:
      return null;
  }
}

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Epoch ms of the IST midnight at or before `nowMs` (same rule as repo.istDayStart, kept client-safe). */
export function istMidnight(nowMs: number): number {
  return Math.floor((nowMs + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS;
}

/** Does `createdAt` fall on the day `when` names ("kal", "aaj", "parson"; "last" = any day)? */
function onDay(createdAt: number, when: string | undefined, nowMs: number): boolean {
  const today = istMidnight(nowMs);
  switch (when) {
    case "today":
      return createdAt >= today;
    case "yesterday":
      return createdAt >= today - DAY_MS && createdAt < today;
    case "day_before_yesterday":
      return createdAt >= today - 2 * DAY_MS && createdAt < today - DAY_MS;
    default:
      return true;
  }
}

/**
 * The confirmed row a cancel request means: same category and amount (when
 * said) on the day said, on this trip; the newest such row. Null if none.
 */
export function findCancelMatch(
  rows: readonly SavedEntry[],
  target: CancelTarget,
  nowMs: number,
  tripId: number | null,
): SavedUnit | null {
  const matches = savedUnits(rows).filter(
    (r) =>
      r.status === "confirmed" &&
      (tripId === null || r.trip_id === tripId) &&
      (!target.category || r.category === target.category) &&
      (!target.amount_inr || r.amount_inr === target.amount_inr) &&
      onDay(r.created_at, target.when, nowMs),
  );
  return newest(matches);
}

/**
 * The entry a spoken correction is about: saved in the last two minutes on this trip, and the
 * one that was named ("diesel 800 nahi 100 tha"), else the newest. "old" = there are entries,
 * but none that recent, or none of the kind that was named; null = none at all.
 */
export function findCorrected(
  rows: readonly SavedEntry[],
  said: { category?: Category; amount_inr?: number },
  nowMs: number,
  tripId: number | null,
  windowMs: number = VOICE_EDIT_WINDOW_MS,
): SavedUnit | "old" | null {
  const confirmed = savedUnits(rows).filter((r) => tripId === null || r.trip_id === tripId);
  const recent = confirmed.filter((r) => nowMs - r.created_at <= windowMs);
  if (!recent.length) return confirmed.length ? "old" : null;
  const byAmount = (r: SavedEntry) => said.amount_inr === undefined || r.amount_inr === said.amount_inr;
  const byCategory = (r: SavedEntry) => said.category === undefined || r.category === said.category;
  return (
    newest(recent.filter((r) => byAmount(r) && byCategory(r))) ??
    (said.amount_inr !== undefined ? newest(recent.filter(byAmount)) : null) ??
    (said.category !== undefined ? (newest(recent.filter(byCategory)) ?? "old") : newest(recent))
  );
}

/** The confirmed rows, with the parts of each bill as one row of its total (and `parts`). */
function savedUnits(rows: readonly SavedEntry[]): SavedUnit[] {
  return mergeBills(rows.filter((r) => r.status === "confirmed"));
}

/** A unit's own row (the bill's first part) and its parts. */
function splitUnit(unit: SavedUnit): { entry: SavedEntry; parts: SavedEntry[] } {
  const { parts, ...entry } = unit;
  return { entry, parts: parts && parts.length > 1 ? parts : [entry] };
}

/** "… cancel karein?" for an entry or a whole bill. */
function askCancelUnit(unit: SavedUnit, ctx: DialogueContext, when?: string): Step {
  const { entry, parts } = splitUnit(unit);
  return ask(parts.length > 1 ? { kind: "cancel", entry, when, parts } : { kind: "cancel", entry, when }, ctx);
}

/**
 * "Change it to this?" for a saved entry or bill and a correction of it. `also` is the rest
 * of what was said ("nahi 1800 tha, UPI se"); it goes along for a lone entry.
 */
function editUnit(
  unit: SavedUnit,
  fix: Correction,
  text: string,
  audio: Blob | null,
  ctx: DialogueContext,
  orNew?: Draft,
): Step {
  const { entry, parts } = splitUnit(unit);
  const transcript = correctedTranscript(entry, text);
  const also = detailsOf(text);
  if (parts.length === 1 && !fix.parts?.length) {
    const changed = applyCorrection(entryOfRow(entry), fix);
    if (!changed) return toIdle(ctx, line("nothingToFix", ctx));
    const fixed = withDetails(changed, fix.field === "payment_mode" ? { ...also, payment: undefined } : also);
    if (sameEntry(fixed, entryOfRow(entry))) return toIdle(ctx, line("unchanged", ctx)); // already so
    return ask({ kind: "edit_saved", entry, fixed, transcript, audio, orNew }, ctx);
  }
  const before = parts.map(entryOfRow);
  const fixed = fixBill(before, fix, also.payment);
  if (!fixed) return toIdle(ctx, line("nothingToFix", ctx));
  if (fixed.length === before.length && fixed.every((e, i) => sameEntry(e, before[i]))) return toIdle(ctx, line("unchanged", ctx));
  return ask({ kind: "edit_saved", entry, fixed: billTotal(fixed), transcript, audio, orNew, bill: { old: parts, fixed } }, ctx);
}

/** Each entry's index, grouped by bill (a lone entry is a group of one). */
function draftUnits(draft: Draft): number[][] {
  return billUnits(
    draft.entries.map((_, i) => i),
    draft.bills,
  );
}

/** The draft with the bill (or entry) at `index` replaced by `fixed`, its bill numbers kept in step. */
function replaceUnit(draft: Draft, index: number, fixed: ParsedEntry[]): Pick<Draft, "entries" | "confidence" | "bills"> {
  const units = draftUnits(draft);
  const out = units.map((u) =>
    u.includes(index)
      ? fixed.map((e) => ({ entry: e, conf: {} as FieldConfidence }))
      : u.map((i) => ({ entry: draft.entries[i], conf: draft.confidence[i] ?? {} })),
  );
  return {
    entries: out.flat().map((x) => x.entry),
    confidence: out.flat().map((x) => x.conf),
    bills: tagUnits(out),
  };
}

/** The parts of the bill the entry at `index` is in (just that entry when it is on its own). */
function unitAt(draft: Draft, index: number): number[] {
  return draftUnits(draft).find((u) => u.includes(index)) ?? [index];
}

/** Which of several entries in a read-back a correction means; the last one when it does not say. */
function draftIndex(entries: readonly ParsedEntry[], said: { category?: Category; amount_inr?: number }): number {
  const { category, amount_inr } = said;
  const last = (test: (e: ParsedEntry) => boolean) => entries.map(test).lastIndexOf(true);
  const found = [
    category !== undefined && amount_inr !== undefined ? last((e) => e.category === category && e.amount_inr === amount_inr) : -1,
    amount_inr !== undefined ? last((e) => e.amount_inr === amount_inr) : -1,
    category !== undefined ? last((e) => e.category === category) : -1,
  ].find((i) => i >= 0);
  return found ?? entries.length - 1;
}

/** The transcript kept with a corrected copy: what was said first, then the correction. */
function correctedTranscript(entry: SavedEntry, text: string): string {
  return `${entry.transcript} | sudhar: ${text}`.slice(0, 2000);
}

function newestUnit(rows: SavedUnit[]): SavedUnit | null {
  return rows.reduce<SavedUnit | null>(
    (best, r) => (!best || r.created_at > best.created_at || (r.created_at === best.created_at && r.id > best.id) ? r : best),
    null,
  );
}

function newest(rows: SavedEntry[]): SavedEntry | null {
  return rows.reduce<SavedEntry | null>(
    (best, r) => (!best || r.created_at > best.created_at || (r.created_at === best.created_at && r.id > best.id) ? r : best),
    null,
  );
}

/** Just the ParsedEntry fields of a ledger row. */
export function entryOfRow(row: SavedEntry): ParsedEntry {
  const { category, amount_inr, quantity, unit, place, vehicle, payment_mode, counterparty } = row;
  return { category, amount_inr, quantity, unit, place, vehicle, payment_mode, counterparty };
}

// ---------------------------------------------------------------------------
// Questions and chips
// ---------------------------------------------------------------------------

const CATEGORY_CHIPS: Array<{ category: Category; label: string }> = [
  { category: "diesel", label: "⛽ Diesel / डीज़ल" },
  { category: "toll", label: "🛣️ Toll / टोल" },
  { category: "food", label: "🍛 Food / खाना" },
  { category: "repair", label: "🔧 Repair / मरम्मत" },
  { category: "loading_unloading", label: "📦 Loading / लदाई" },
  { category: "police_rto", label: "👮 Police / पुलिस" },
  { category: "parking", label: "🅿️ Parking / पार्किंग" },
  { category: "other", label: "🧾 Other / अन्य" },
];

const YES_NO_CHIPS: Record<"duplicate" | "cancel" | "edit_saved" | "field", [string, string]> = {
  duplicate: ["✓ Haan, wahi hai / Same one, don't save", "✗ Nahi, naya hai / New one, save it"],
  cancel: ["✓ Haan, cancel karo / Yes, cancel it", "✗ Nahi / No, keep it"],
  edit_saved: ["✓ Haan, badlo / Yes, change it", "✗ Nahi / No, keep it"],
  field: ["✓ Haan, sahi hai / Yes, right", "✗ Nahi / No"],
};

export function chipsFor(ask: Ask): Chip[] {
  switch (ask.kind) {
    case "choice":
      return ask.options.map((o) => ({ id: `amount:${o}`, label: `₹${formatIndian(o)}` }));
    case "category":
      return CATEGORY_CHIPS.map((c) => ({ id: `category:${c.category}`, label: c.label }));
    case "personal":
      return [
        { id: "trip", label: "🚚 Trip ka kharcha / Trip spend / ट्रिप का खर्चा" },
        { id: "personal", label: "🏠 Personal / निजी" },
      ];
    case "duplicate":
    case "cancel":
    case "edit_saved":
    case "field": {
      const [yes, no] = YES_NO_CHIPS[ask.kind];
      return [
        { id: "yes", label: yes },
        { id: "no", label: no },
      ];
    }
    case "payment": {
      const toll = ask.draft.entries.some((e) => e.category === "toll");
      return (toll ? ["fastag", "cash", "upi", "credit"] : ["cash", "upi", "card", "credit"]).map((p) => ({ id: `payment:${p}`, label: p }));
    }
    case "amount":
      return []; // any number: the mic or the typing box
  }
}

/** 12500 → "12,500" (Indian grouping). Small copy of money.formatInr without the ₹, kept dependency-free. */
function formatIndian(n: number): string {
  const s = String(Math.trunc(n));
  if (s.length <= 3) return s;
  const last3 = s.slice(-3);
  return `${s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}`;
}

function fieldQuestion(entry: ParsedEntry, field: CheckField, l: L): string {
  switch (field) {
    case "amount_inr": {
      const words = capitalise(amountToWords(entry.amount_inr, l));
      return l === "te" ? `${words} rupayalu aa?` : `${words} rupaye the na?`;
    }
    case "category":
      return l === "te" ? `Idi ${categoryLabel(entry.category, l)} aa?` : `Ye ${categoryLabel(entry.category, l)} tha na?`;
    case "payment_mode": {
      const word = paymentWord(entry.payment_mode, l) ?? "";
      return l === "te" ? `${word} tho ichcharu aa?` : `${word} se diya na?`;
    }
    case "place":
      return l === "te" ? `Place ${entry.place ?? ""} aa?` : `Jagah ${entry.place ?? ""} thi na?`;
    case "quantity":
      return l === "te" ? `${entry.quantity ?? ""} ${entry.unit ?? ""} aa?` : `${entry.quantity ?? ""} ${entry.unit ?? ""} tha na?`;
  }
}

function questionText(ask: Ask, l: L, asked: number): string {
  switch (ask.kind) {
    case "amount":
      return askAmount(l, ask.pending.category ?? undefined);
    case "category":
      return askCategory(l, ask.pending.amount_inr ?? undefined);
    case "choice":
      return askWhichAmount(l, ask.options[0], ask.options[1]);
    case "personal":
      return asked > 1 ? `${LINES.personalReask[l]} ${askPersonal(l)}` : askPersonal(l);
    case "field":
      return fieldQuestion(ask.draft.entries[ask.index], ask.field, l);
    case "duplicate": {
      const what = ask.indexes.map((i) => entryPhrase(ask.draft.entries[i], l)).join("; ");
      return l === "te"
        ? `${what} ippude save ayyindi. Idi mundu entry ne aa?`
        : `${what} abhi save hua tha. Ye pehle wala hi hai?`;
    }
    case "cancel":
      return askCancel(l, { category: ask.entry.category, amount_inr: ask.entry.amount_inr, when: ask.when });
    case "payment":
      return `${ask.draft.entries.map((e) => entryPhrase(e, l)).join("; ")}. ${l === "te" ? "Cash aa, UPI aa?" : "Cash diya ya UPI?"}`;
    case "edit_saved": {
      const before = ask.bill ? unitPhrase(ask.bill.old.map(entryOfRow), l) : entryPhrase(entryOfRow(ask.entry), l);
      const after = ask.bill ? unitPhrase(ask.bill.fixed, l) : entryPhrase(ask.fixed, l);
      return l === "te"
        ? `Mundu entry: ${before}. Daanni ${after} ga marchala?`
        : `Pichhli entry: ${before}. Isko ${after} karein?`;
    }
  }
}

// ---------------------------------------------------------------------------
// Transitions into states
// ---------------------------------------------------------------------------

function toIdle(ctx: DialogueContext, message: Prompt | null, extra: Effect[] = []): Step {
  const effects: Effect[] = message ? [{ type: "say", text: message.text, listen: false }, ...extra] : extra;
  return { state: { phase: "idle", message }, effects };
}

function ask(a: Ask, ctx: DialogueContext, asked = 1, unclear: string | null = null): Step {
  const prompt = bilingual(ctx, (l) => questionText(a, l, asked));
  return {
    state: { phase: "asking", ask: a, prompt, chips: chipsFor(a), asked, unclear },
    effects: [{ type: "say", text: prompt.text, listen: true }],
  };
}

/** Read-back of the draft (after the one field check, if a field is amber). */
function toReview(draft: Draft, ctx: DialogueContext): Step {
  if (!ctx.tripOpen) return toIdle(ctx, line("tripClosed", ctx));
  if (!draft.entries.length) return toIdle(ctx, line("dropped", ctx));
  if (!draft.fieldChecked) {
    const low = firstUncertainField(draft);
    if (low) return ask({ kind: "field", draft: { ...draft, fieldChecked: true }, ...low }, ctx);
  }
  if (ctx.askPayment && !draft.paymentAsked && draft.entries.some(paymentMissing)) {
    return ask({ kind: "payment", draft: { ...draft, fieldChecked: true, paymentAsked: true } }, ctx);
  }
  const prompt = bilingual(ctx, (l) => buildReadback(draft.entries, l, draft.bills));
  return {
    state: { phase: "review", draft: { ...draft, fieldChecked: true }, prompt, asked: 1, error: null, unclear: null },
    effects: [{ type: "say", text: prompt.text, listen: true }],
  };
}

const paymentMissing = (e: ParsedEntry) => e.payment_mode === "unknown" && categoryEffect(e.category) === "spend";

/** The entry with what was just said filled in. Only what was said changes. */
function withDetails(entry: ParsedEntry, d: Details): ParsedEntry {
  return {
    ...entry,
    ...(d.payment ? { payment_mode: d.payment } : {}),
    ...(d.litres && entry.category === "diesel" ? { quantity: d.litres, unit: "litre" } : {}),
    ...(d.place ? { place: d.place } : {}),
  };
}

const sameEntry = (a: ParsedEntry, b: ParsedEntry) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Something said about the entry that was just saved: "woh mechanic ka 1800 phonepe kiya",
 * "UPI tha", "80 litre". Null when it is not about one of them, or adds nothing.
 */
function aboutSaved(event: Extract<DialogueEvent, { type: "utterance" }>, ctx: DialogueContext): Step | null {
  const now = ctx.now ?? 0;
  const rows = savedUnits(ctx.recent ?? []).filter(
    (r) => (ctx.tripId === null || r.trip_id === ctx.tripId) && now - r.created_at <= VOICE_EDIT_WINDOW_MS,
  );
  if (!rows.length) return null;
  // Right after saving, a bare "nahi" or "cancel" can only be about that entry (or bill).
  if (event.result.intent === "confirm_no") return askCancelUnit(newestUnit(rows)!, ctx);
  // A bill said again ("nahi, 2000 tha: 750 cash, 1250 UPI") goes the correction way.
  if (event.result.correction?.parts?.length) return null;
  // "1800 upi wala cancel karo" names the entry to cancel; it is not a new detail for it.
  if (event.result.intent === "cancel") return null;

  const d = detailsOf(event.text);
  if (d.another || (!d.payment && !d.litres && !d.place)) return null;
  const named = d.amount !== undefined || d.category !== undefined;
  if (!named && !d.only) return null;
  const unit = newestUnit(rows.filter((r) => (d.amount === undefined || r.amount_inr === d.amount) && (d.category === undefined || r.category === d.category)));
  if (!unit) return null;
  if (unit.parts && unit.parts.length > 1) {
    // About a bill: "UPI tha" makes it all UPI; a place goes on every part. Not a whole new spend.
    if (event.result.intent === "expense") return null;
    const fix: Correction | null = d.payment
      ? { field: "payment_mode", value: d.payment }
      : d.place
        ? { field: "place", value: d.place }
        : d.litres
          ? { field: "quantity", value: d.litres }
          : null;
    return fix ? editUnit(unit, fix, event.text, event.audio ?? null, ctx) : null;
  }
  const { entry } = splitUnit(unit);
  // A whole spend again ("toll 100 cash") is about the saved one only if it points back ("woh",
  // "tha") or fills in the payment that was missing. It may still be a second one, so "no" means that.
  const whole = event.result.intent === "expense" && event.result.entries.length === 1;
  if (event.result.intent === "expense" && !whole) return null;
  if (whole && !d.refers && !(d.payment && entry.payment_mode === "unknown")) return null;
  const before = entryOfRow(entry);
  const fixed = withDetails(before, d);
  if (sameEntry(fixed, before)) return null;
  const orNew: Draft | undefined = whole
    ? { entries: event.result.entries, confidence: event.result.confidence, bills: event.result.bills, transcript: event.text, audio: event.audio ?? null, fieldChecked: false }
    : undefined;
  return ask({ kind: "edit_saved", entry, fixed, transcript: correctedTranscript(entry, event.text), audio: event.audio ?? null, orNew }, ctx);
}

/**
 * Anything said while a read-back waits for its yes that is not a yes or a no: a detail ("UPI
 * se", "haan, cash"), the same spend said again with another amount, a bare new amount, or one
 * more spend. Returns the new draft, or null when the words mean none of these.
 */
function revise(draft: Draft, event: Extract<DialogueEvent, { type: "utterance" }>): Draft | null {
  const { result, text } = event;
  const d = detailsOf(text);
  // `bills`: null = no bill any more; left out = the tags stay as they are.
  const done = (entries: ParsedEntry[], confidence = draft.confidence, bills: Draft["bills"] | null = draft.bills): Draft | null =>
    entries.length === draft.entries.length && entries.every((e, i) => sameEntry(e, draft.entries[i]))
      ? null
      : { ...draft, entries, confidence, bills: bills ?? undefined, fieldChecked: true, transcript: `${draft.transcript} | ${text}`.slice(0, 2000) };
  const change = (index: number, entry: ParsedEntry | null) => (entry ? done(draft.entries.map((e, i) => (i === index ? entry : e))) : null);
  /** The bill (or entry) at `index` becomes `fixed`. */
  const changeUnit = (index: number, fixed: ParsedEntry[] | null) => {
    if (!fixed) return null;
    const next = replaceUnit(draft, index, fixed);
    return done(next.entries, next.confidence, next.bills ?? null);
  };
  /** A correction of the entry at `index`: of its whole bill when it is part of one. */
  const fixAt = (index: number, fix: Correction, payment?: PaymentMode) => {
    const unit = unitAt(draft, index);
    return unit.length > 1 || fix.parts?.length ? changeUnit(index, fixBill(unit.map((i) => draft.entries[i]), fix, payment)) : undefined;
  };
  const said = { category: d.category, amount_inr: d.amount };

  if (result.intent === "correction" && result.correction?.parts?.length) {
    return fixAt(draftIndex(draft.entries, correctionOf(text)), result.correction) ?? null;
  }
  if (result.intent === "correction" && result.correction) {
    const index = draftIndex(draft.entries, correctionOf(text));
    const billFixed = fixAt(index, result.correction, d.payment);
    if (billFixed !== undefined) return billFixed;
    const fixed = applyCorrection(draft.entries[index], result.correction);
    // "nahi 1800 tha, UPI se": both at once.
    return change(index, fixed && withDetails(fixed, result.correction.field === "payment_mode" ? { ...d, payment: undefined } : d));
  }
  if (result.intent === "expense" && result.entries.length === 1) {
    const [again] = result.entries;
    const index = d.another ? -1 : draft.entries.findIndex((e) => e.category === again.category);
    if (index >= 0 && unitAt(draft, index).length > 1) {
      // The same spend again as one payment: it replaces the bill.
      return changeUnit(index, [{ ...withDetails(billTotal(unitAt(draft, index).map((i) => draft.entries[i])), d), amount_inr: again.amount_inr }]);
    }
    if (index >= 0) return change(index, { ...withDetails(draft.entries[index], d), amount_inr: again.amount_inr });
  }
  // The same spend again as a bill paid more than one way: it replaces that spend.
  const newUnits = billUnits(result.entries, result.bills);
  if (result.intent === "expense" && newUnits.length === 1 && newUnits[0].length > 1 && !d.another) {
    const index = draft.entries.findIndex((e) => e.category === newUnits[0][0].category);
    if (index >= 0) return changeUnit(index, newUnits[0]);
  }
  // Another spend: it joins the ones already read back.
  if (result.intent === "expense" && result.entries.length) {
    const units = [...billUnits(draft.entries, draft.bills), ...newUnits];
    return done([...draft.entries, ...result.entries], [...draft.confidence, ...result.confidence.map((c) => ({ ...c }))], tagUnits(units) ?? null);
  }
  if (d.payment || d.litres || d.place) {
    if (!d.only && d.amount === undefined && d.category === undefined) return null;
    const named = d.category !== undefined || d.amount !== undefined;
    // "dono cash": a payment without a name is for every entry that has none yet.
    if (!named && d.payment && draft.entries.some(paymentMissing)) return done(draft.entries.map((e) => (paymentMissing(e) ? withDetails(e, d) : e)));
    const index = draftIndex(draft.entries, said);
    // "phonepe se 1800" about the only entry: the amount is new as well.
    const amount = d.amount !== undefined && d.category === undefined && draft.entries.length === 1 ? { amount_inr: d.amount } : {};
    return change(index, { ...withDetails(draft.entries[index], d), ...amount });
  }
  // "1800": only a new amount.
  if (result.intent === "clarify" && result.question_type === "missing_category" && result.target?.amount_inr && !result.entries.length) {
    const index = draft.entries.length - 1;
    const billFixed = fixAt(index, { field: "amount_inr", value: result.target.amount_inr });
    if (billFixed !== undefined) return billFixed;
    return change(index, { ...draft.entries[index], amount_inr: result.target.amount_inr });
  }
  return null;
}

/** Completes the pending entry when both pieces are known, else asks for the missing one. */
function fillPending(draft: Draft, pending: Pending, ctx: DialogueContext): Step {
  if (pending.amount_inr === null) return ask({ kind: "amount", draft, pending }, ctx);
  if (pending.category === null) return ask({ kind: "category", draft, pending }, ctx);
  const entry = entryFrom({ category: pending.category, amount_inr: pending.amount_inr });
  return toReview(
    {
      ...draft,
      entries: [...draft.entries, entry],
      confidence: [...draft.confidence, { category: ANSWERED, amount_inr: ANSWERED }],
    },
    ctx,
  );
}

/** An unclear answer (or silence) while asking: re-ask once, then give up to idle. */
function unclearWhileAsking(state: Extract<DialogueState, { phase: "asking" }>, ctx: DialogueContext, heard: string | null): Step {
  if (state.asked >= 2) return toIdle(ctx, line("giveUp", ctx), [{ type: "offer_typing" }]);
  return ask(state.ask, ctx, state.asked + 1, heard);
}

// ---------------------------------------------------------------------------
// The machine
// ---------------------------------------------------------------------------

type Answer = "yes" | "no" | null;

function answerOf(event: DialogueEvent): Answer {
  if (event.type === "tap_yes" || (event.type === "chip" && event.id === "yes")) return "yes";
  if (event.type === "tap_no" || (event.type === "chip" && event.id === "no")) return "no";
  if (event.type === "utterance") {
    if (event.result.intent === "confirm_yes") return "yes";
    if (event.result.intent === "confirm_no") return "no";
  }
  return null;
}

export function step(state: DialogueState, event: DialogueEvent, ctx: DialogueContext): Step {
  if (event.type === "reset") return { state: INITIAL_STATE, effects: [] };
  switch (state.phase) {
    case "idle":
    case "saved":
      if (event.type === "utterance") return fromIdle(event, ctx);
      if (event.type === "edit" || event.type === "remove") return fromList(event, ctx);
      return { state, effects: [] };
    case "review":
      return inReview(state, event, ctx);
    case "asking":
      return inAsking(state, event, ctx);
    case "checking":
      return inChecking(state, event, ctx);
    case "saving":
      return inSaving(state, event, ctx);
    case "looking":
      return inLooking(state, event, ctx);
    case "cancelling":
      return inCancelling(state, event, ctx);
  }
}

/** Runs several events in order (tests, demo scripts). */
export function run(state: DialogueState, events: DialogueEvent[], ctx: DialogueContext): Step & { all: Effect[] } {
  let cur: Step = { state, effects: [] };
  const all: Effect[] = [];
  for (const e of events) {
    cur = step(cur.state, e, ctx);
    all.push(...cur.effects);
  }
  return { ...cur, all };
}

/** A saved entry opened from the list: the same "change it?" / "cancel it?" question as by voice. */
function fromList(event: Extract<DialogueEvent, { type: "edit" | "remove" }>, ctx: DialogueContext): Step {
  if (!ctx.tripOpen) return toIdle(ctx, line("tripClosed", ctx));
  if (event.type === "remove") {
    return askCancelUnit(event.parts && event.parts.length > 1 ? { ...event.entry, parts: event.parts } : event.entry, ctx);
  }
  const { entry, fixed, text, bill } = event;
  const transcript = correctedTranscript(entry, text);
  if (bill && (bill.old.length > 1 || bill.fixed.length > 1)) {
    return ask({ kind: "edit_saved", entry, fixed: billTotal(bill.fixed), transcript, audio: null, bill }, ctx);
  }
  return ask({ kind: "edit_saved", entry, fixed: bill?.fixed[0] ?? fixed, transcript, audio: null }, ctx);
}

/** A new utterance with nothing pending. */
function fromIdle(event: Extract<DialogueEvent, { type: "utterance" }>, ctx: DialogueContext): Step {
  const { result, text } = event;
  const about = aboutSaved(event, ctx);
  if (about) return about;
  const draft: Draft = {
    entries: result.entries,
    confidence: result.confidence,
    bills: result.bills,
    transcript: text,
    audio: event.audio ?? null,
    fieldChecked: false,
  };
  switch (result.intent) {
    case "expense":
      return result.entries.length ? toReview(draft, ctx) : toIdle(ctx, bilingual(ctx, (l) => reply("unrecognised", l)), [{ type: "offer_typing" }]);
    case "clarify":
      return fromClarify(result, draft, ctx);
    case "correction":
      if (!result.correction) break;
      if (partsMismatch(result.correction)) return toIdle(ctx, line("billMismatch", ctx));
      return { state: { phase: "looking", purpose: "correction", correction: result.correction, text, audio: event.audio ?? null }, effects: [{ type: "lookup_entries" }] };
    case "cancel":
      return { state: { phase: "looking", purpose: "cancel", target: result.target ?? {} }, effects: [{ type: "lookup_entries" }] };
    case "no_expense":
      return toIdle(ctx, bilingual(ctx, (l) => reply("no_expense", l)));
    case "empty":
      return toIdle(ctx, bilingual(ctx, (l) => reply("empty", l)));
    case "confirm_yes":
    case "confirm_no":
      return toIdle(ctx, line("nothingToConfirm", ctx));
    case "unrecognised":
      break;
  }
  return toIdle(ctx, bilingual(ctx, (l) => reply("unrecognised", l)), [{ type: "offer_typing" }]);
}

function fromClarify(result: ParseResult, draft: Draft, ctx: DialogueContext): Step {
  const pending: Pending = { category: result.target?.category ?? null, amount_inr: result.target?.amount_inr ?? null };
  switch (result.question_type) {
    case "two_amounts":
      if (result.options && result.options.length >= 2) {
        return ask({ kind: "choice", draft, pending: { ...pending, amount_inr: null }, options: result.options.slice(0, 2) }, ctx);
      }
      return ask({ kind: "amount", draft, pending: { ...pending, amount_inr: null } }, ctx);
    case "personal_or_trip":
      return ask({ kind: "personal", draft, pending: { category: null, amount_inr: pending.amount_inr } }, ctx);
    case "missing_category":
      return ask({ kind: "category", draft, pending: { ...pending, category: null } }, ctx);
    case "missing_amount":
    default:
      return ask({ kind: "amount", draft, pending: { ...pending, amount_inr: null } }, ctx);
  }
}

function inReview(state: Extract<DialogueState, { phase: "review" }>, event: DialogueEvent, ctx: DialogueContext): Step {
  const answer = answerOf(event);
  if (answer === "yes") {
    if (!ctx.tripOpen) return toIdle(ctx, line("tripClosed", ctx));
    // The yes is for exactly these entries; next the duplicate check, then the save.
    return { state: { phase: "checking", draft: state.draft }, effects: [{ type: "check_duplicates", entries: state.draft.entries }] };
  }
  if (answer === "no") return toIdle(ctx, bilingual(ctx, (l) => DISCARDED_LINE[l]));
  if (event.type === "silence") {
    // Nothing heard: ask once more out loud, then the ✓ / ✗ buttons wait.
    if (state.asked >= 2) return { state, effects: [] };
    const prompt = bilingual(ctx, (l) => buildReask(state.draft.entries, l, state.draft.bills));
    return { state: { ...state, prompt, asked: 2, error: null }, effects: [{ type: "say", text: prompt.text, listen: true }] };
  }
  if (event.type !== "utterance") return { state, effects: [] };

  // "nahi, 11,000 tha", "UPI se", "aur toll 200": change what is waiting, and read it back again.
  const revised = revise(state.draft, event);
  if (revised) return toReview(revised, ctx);
  // Anything else is "not confirmed": ask once more, then wait for the buttons.
  if (state.asked < 2) {
    const prompt = bilingual(ctx, (l) => buildReask(state.draft.entries, l, state.draft.bills));
    return {
      state: { ...state, prompt, asked: 2, unclear: event.text, error: null },
      effects: [{ type: "say", text: prompt.text, listen: true }],
    };
  }
  return { state: { ...state, unclear: event.text }, effects: [] };
}

function inAsking(state: Extract<DialogueState, { phase: "asking" }>, event: DialogueEvent, ctx: DialogueContext): Step {
  const a = state.ask;
  if (event.type === "silence") {
    return a.kind === "payment" && state.asked >= 2 ? toReview(a.draft, ctx) : unclearWhileAsking(state, ctx, null);
  }
  const answer = answerOf(event);
  const result = event.type === "utterance" ? event.result : null;
  const heard = event.type === "utterance" ? event.text : null;
  const chip = event.type === "chip" ? event.id : null;

  switch (a.kind) {
    case "amount": {
      if (answer === "no") return toIdle(ctx, line("dropped", ctx));
      const amount = result ? amountFromAnswer(result) : null;
      // Only the amount is taken; the category stays what was said first.
      if (amount) return fillPending(a.draft, { ...a.pending, amount_inr: amount }, ctx);
      break;
    }
    case "category": {
      if (answer === "no") return toIdle(ctx, line("dropped", ctx));
      const category = chip?.startsWith("category:") ? (chip.slice(9) as Category) : result ? categoryFromAnswer(result) : null;
      if (category) return fillPending(a.draft, { ...a.pending, category }, ctx);
      break;
    }
    case "choice": {
      if (answer === "no") return toIdle(ctx, line("dropped", ctx));
      const picked = chip?.startsWith("amount:") ? Number(chip.slice(7)) : result ? amountFromAnswer(result) : null;
      // Never guess: only one of the two offered amounts counts.
      if (picked && a.options.includes(picked)) return fillPending(a.draft, { ...a.pending, amount_inr: picked }, ctx);
      break;
    }
    case "personal": {
      const said = chip === "personal" || chip === "trip" ? chip : heard ? personalOrTrip(heard) : null;
      if (said === "personal") return toIdle(ctx, line("personal", ctx));
      if (said === "trip") {
        // A trip spend: ask what it was for (chips include "Other"), then the read-back confirms.
        return fillPending(a.draft, a.pending, ctx);
      }
      if (answer === "no") return toIdle(ctx, line("dropped", ctx));
      break;
    }
    case "field":
      return answerField(state, a, answer, result, heard, ctx);
    case "duplicate": {
      if (answer === "yes") {
        // It IS the earlier one: save only the entries that are not repeats.
        const rest = a.draft.entries.filter((_, i) => !a.indexes.includes(i));
        if (!rest.length) return toIdle(ctx, line("dupSkipped", ctx));
        const keep = (i: number) => !a.indexes.includes(i);
        const draft = { ...a.draft, entries: rest, confidence: a.draft.confidence.filter((_, i) => keep(i)), bills: keepBills(a.draft.bills, keep) };
        return toSaving(draft, null);
      }
      if (answer === "no") return toSaving(a.draft, null); // a new spend; the read-back was already confirmed
      break;
    }
    case "cancel": {
      if (answer === "yes") {
        if (!ctx.tripOpen) return toIdle(ctx, line("tripClosed", ctx));
        const wholeBill = (a.parts?.length ?? 0) > 1;
        return {
          state: { phase: "cancelling", entry: a.entry },
          effects: [wholeBill ? { type: "cancel_entry", entryId: a.entry.id, wholeBill } : { type: "cancel_entry", entryId: a.entry.id }],
        };
      }
      if (answer === "no") return toIdle(ctx, line("cancelKept", ctx));
      break;
    }
    case "payment": {
      const payment = chip?.startsWith("payment:") ? (chip.slice(8) as PaymentMode) : undefined;
      if (payment) return toReview({ ...a.draft, entries: a.draft.entries.map((e) => (paymentMissing(e) ? { ...e, payment_mode: payment } : e)) }, ctx);
      const revised = event.type === "utterance" ? revise(a.draft, event) : null;
      // Something else was changed ("nahi, 1800 tha"): the payment is still open.
      if (revised) return toReview({ ...revised, paymentAsked: false }, ctx);
      // A yes, a no, "yaad nahi", or nothing twice: it is saved as not said.
      if (answer || state.asked >= 2 || (heard && NOT_SURE.test(heard))) return toReview(a.draft, ctx);
      break;
    }
    case "edit_saved": {
      if (answer === "yes") {
        if (!ctx.tripOpen) return toIdle(ctx, line("tripClosed", ctx));
        const entries = a.bill ? a.bill.fixed : [a.fixed];
        const draft: Draft = {
          entries,
          confidence: entries.map(() => ({})),
          bills: entries.length > 1 ? entries.map(() => 1) : undefined,
          transcript: a.transcript,
          audio: a.audio,
          fieldChecked: true,
        };
        return toSaving(draft, a.entry.id, (a.bill?.old.length ?? 0) > 1);
      }
      if (answer === "no") return a.orNew ? toReview(a.orNew, ctx) : toIdle(ctx, line("unchanged", ctx));
      // "nahi, 12000 tha" again: fix the proposal and ask again.
      const fix = result?.intent === "correction" ? result.correction : undefined;
      const said = heard ? detailsOf(heard) : null;
      if (fix && partsMismatch(fix)) return ask(a, ctx);
      // A bill on either side, or one said now: the change is to the whole bill.
      if (fix && (a.bill || fix.parts?.length)) {
        const fixedParts = fixBill(a.bill?.fixed ?? [a.fixed], fix, said?.payment);
        if (fixedParts) {
          const old = a.bill?.old ?? [a.entry];
          const bill = fixedParts.length > 1 || old.length > 1 ? { old, fixed: fixedParts } : undefined;
          return ask({ ...a, fixed: bill ? billTotal(fixedParts) : fixedParts[0], bill }, ctx);
        }
      }
      const changed = fix && !a.bill ? applyCorrection(a.fixed, fix) : null;
      // "nahi, cash" / "aur Nagpur mein": one more detail for the same entry.
      const fixed = changed ?? (said?.only && !a.bill ? withDetails(a.fixed, said) : null);
      if (fixed && !sameEntry(fixed, a.fixed)) return ask({ ...a, fixed }, ctx);
      break;
    }
  }
  return unclearWhileAsking(state, ctx, heard);
}

/** Answer to "Ye Toll tha na?": yes keeps it, a value replaces it, no asks the open question. */
function answerField(
  state: Extract<DialogueState, { phase: "asking" }>,
  a: Extract<Ask, { kind: "field" }>,
  answer: Answer,
  result: ParseResult | null,
  heard: string | null,
  ctx: DialogueContext,
): Step {
  const { draft, index, field } = a;
  const setConf = (entry: ParsedEntry): Draft => ({
    ...draft,
    entries: draft.entries.map((e, i) => (i === index ? entry : e)),
    confidence: draft.confidence.map((c, i) => (i === index ? { ...c, [field]: ANSWERED } : c)),
  });
  const entry = draft.entries[index];
  if (answer === "yes") return toReview(setConf(entry), ctx);

  const fix = result?.intent === "correction" ? result.correction : undefined;
  if (fix && fix.field === field) {
    const edited = applyCorrection(entry, fix);
    if (edited) return toReview(setConf(edited), ctx);
  }
  if (result && field === "amount_inr") {
    const amount = amountFromAnswer(result);
    if (amount) return toReview(setConf({ ...entry, amount_inr: amount }), ctx);
  }
  if (result && field === "category") {
    const category = categoryFromAnswer(result);
    if (category) return toReview(setConf({ ...entry, category }), ctx);
  }
  if (answer === "no") {
    const keep = (i: number) => i !== index;
    const others = { ...draft, entries: draft.entries.filter((_, i) => keep(i)), confidence: draft.confidence.filter((_, i) => keep(i)), bills: keepBills(draft.bills, keep) };
    // Amount or category wrong: ask the open question for it ("Kitne paise diye?").
    if (field === "amount_inr") return fillPending(others, { category: entry.category, amount_inr: null }, ctx);
    if (field === "category") return fillPending(others, { category: null, amount_inr: entry.amount_inr }, ctx);
    // A detail wrong: leave it out rather than guess.
    const cleared: ParsedEntry =
      field === "payment_mode" ? { ...entry, payment_mode: "unknown" } : field === "place" ? { ...entry, place: null } : { ...entry, quantity: null, unit: null };
    return toReview(setConf(cleared), ctx);
  }
  return unclearWhileAsking(state, ctx, heard);
}

function toSaving(draft: Draft, replaces: number | null, replaceBill = false): Step {
  const save: Extract<Effect, { type: "save" }> = {
    type: "save",
    entries: draft.entries,
    transcript: draft.transcript,
    audio: draft.audio,
    replaces,
    bills: validBills(draft.entries, draft.bills),
  };
  return { state: { phase: "saving", draft, replaces }, effects: [replaceBill ? { ...save, replaceBill } : save] };
}

function inChecking(state: Extract<DialogueState, { phase: "checking" }>, event: DialogueEvent, ctx: DialogueContext): Step {
  if (event.type !== "duplicates_checked") return { state, effects: [] };
  const indexes = event.indexes.filter((i) => i >= 0 && i < state.draft.entries.length);
  if (!indexes.length) return toSaving(state.draft, null);
  return ask({ kind: "duplicate", draft: state.draft, indexes }, ctx);
}

function inSaving(state: Extract<DialogueState, { phase: "saving" }>, event: DialogueEvent, ctx: DialogueContext): Step {
  if (event.type === "save_done") {
    return { state: { phase: "saved", message: line("saved", ctx), count: event.count, kind: "saved" }, effects: [{ type: "chime" }] };
  }
  if (event.type === "save_failed") {
    if (state.replaces !== null) return toIdle(ctx, { text: event.message });
    // Back to the read-back with the error; a new ✓ / haan is needed to retry.
    const prompt = bilingual(ctx, (l) => buildReadback(state.draft.entries, l, state.draft.bills));
    return { state: { phase: "review", draft: state.draft, prompt, asked: 2, error: event.message, unclear: null }, effects: [] };
  }
  return { state, effects: [] };
}

function inLooking(state: Extract<DialogueState, { phase: "looking" }>, event: DialogueEvent, ctx: DialogueContext): Step {
  if (event.type === "lookup_failed") return toIdle(ctx, line("lookupFailed", ctx), [{ type: "offer_typing" }]);
  if (event.type !== "lookup_done") return { state, effects: [] };
  if (state.purpose === "cancel") {
    const match = findCancelMatch(event.rows, state.target, event.now, ctx.tripId);
    return match ? askCancelUnit(match, ctx, state.target.when) : toIdle(ctx, line("notFound", ctx));
  }
  const fix = state.correction;
  // Shares said again name what changes in full, so they may reach a little further back.
  const window = fix.parts?.length ? CORRECTION_WINDOW_MS : VOICE_EDIT_WINDOW_MS;
  const unit = findCorrected(event.rows, correctionOf(state.text), event.now, ctx.tripId, window);
  if (unit === "old") return toIdle(ctx, line("tooOld", ctx));
  if (!unit) return toIdle(ctx, line("nothingToFix", ctx));
  return editUnit(unit, fix, state.text, state.audio, ctx);
}

function inCancelling(state: Extract<DialogueState, { phase: "cancelling" }>, event: DialogueEvent, ctx: DialogueContext): Step {
  if (event.type === "cancel_done") {
    return { state: { phase: "saved", message: line("cancelled", ctx), count: 0, kind: "cancelled" }, effects: [{ type: "say", text: line("cancelled", ctx).text, listen: false }] };
  }
  if (event.type === "cancel_failed") return toIdle(ctx, { text: event.message });
  return { state, effects: [] };
}

/** True while the machine waits for the driver (the mic should answer, not start a new spend). */
export function isWaitingForDriver(state: DialogueState): boolean {
  return state.phase === "review" || state.phase === "asking";
}

/** True while an effect is in flight (mic and buttons wait). */
export function isBusy(state: DialogueState): boolean {
  return state.phase === "checking" || state.phase === "saving" || state.phase === "looking" || state.phase === "cancelling";
}
