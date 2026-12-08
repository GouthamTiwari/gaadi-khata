// "Aaj ka hisaab": the owner's evening summary, in any of the ten app
// languages, written in that language's own script (docs/V2_CONTRACT.md §2).
// Pure and deterministic (no I/O, no clock, no DB imports), so tests can pin
// the exact wording and the file is safe in client code.
//
// Every summary comes in two forms built from the same sentences:
// - display: amounts as Indian-format digits ("₹18,300"), full plate, for the screen.
// - speech:  amounts as the voice should say them (words in Hindi/Telugu,
//            "18,300 টাকা" elsewhere) and the truck's short number spelled digit
//            by digit ("चार पाँच दो एक"), never "four thousand five hundred…".
// The spoken form is kept to about 90 words (half a minute or so), see MAX_SPEECH_WORDS.
// Sentence templates live in voice/summary-phrases.ts.

import { APP_LANGS, type AppLang } from "@/lib/langs";
import { categoryEffect, formatInr } from "@/lib/money";
import { CATEGORIES, type Category, type EntryStatus } from "@/lib/types";
import { lexicon } from "@/lib/voice/lexicon";
import { spokenAmount, spokenCount } from "@/lib/voice/numbers";
import { speakCode } from "@/lib/voice/plate";
import { ASK_PHRASES } from "@/lib/voice/ask-phrases";
import { SUMMARY_PHRASES, type SummaryPhrases } from "@/lib/voice/summary-phrases";

/** Any app language (Task 19 widened this from "hi" | "te"). */
export type SummaryLang = AppLang;
export const SUMMARY_LANGS: readonly SummaryLang[] = APP_LANGS.map((l) => l.code);

/** Spoken text stops adding trucks once it would go past this many words. */
export const MAX_SPEECH_WORDS = 90;

export interface SummaryTruck {
  id: number;
  plate: string;
  /** What people call it; said and shown instead of the number when there is one. */
  name?: string | null;
}

/** The fields of a ledger row the summary needs (LedgerEntry satisfies this). */
export interface SummaryEntry {
  id: number;
  truck_id: number;
  category: Category;
  amount_inr: number;
  status: EntryStatus;
}

export interface SummaryInput {
  trucks: readonly SummaryTruck[];
  /** Today's entries (any status; only confirmed spends are counted). */
  entries: readonly SummaryEntry[];
  /** Ids of entries that have at least one flag (from flags.ts). */
  flaggedEntryIds: Iterable<number>;
}

export interface TruckDay {
  truckId: number;
  plate: string;
  name: string | null;
  spendInr: number;
  /** Biggest spend category today (ties go to the earlier category in schema order). */
  topCategory: { category: Category; amountInr: number } | null;
  /** Today's confirmed entries on this truck that carry a flag. */
  flagCount: number;
}

export interface Summary {
  lang: SummaryLang;
  display: string;
  speech: string;
  /** Words in `speech`. */
  wordCount: number;
  trucks: TruckDay[];
}

// ---------------------------------------------------------------------------
// Numbers per truck
// ---------------------------------------------------------------------------

/** Per-truck totals for the day: confirmed spends only (no advances, no freight). */
export function truckDays(input: SummaryInput): TruckDay[] {
  const flagged = new Set(input.flaggedEntryIds);
  return input.trucks.map((truck) => {
    const byCategory = new Map<Category, number>();
    let spendInr = 0;
    let flagCount = 0;
    for (const e of input.entries) {
      if (e.truck_id !== truck.id || e.status !== "confirmed") continue;
      if (flagged.has(e.id)) flagCount += 1;
      if (categoryEffect(e.category) !== "spend") continue;
      spendInr += e.amount_inr;
      byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount_inr);
    }
    let topCategory: TruckDay["topCategory"] = null;
    for (const category of CATEGORIES) {
      const amountInr = byCategory.get(category);
      if (amountInr !== undefined && (topCategory === null || amountInr > topCategory.amountInr)) {
        topCategory = { category, amountInr };
      }
    }
    return { truckId: truck.id, plate: truck.plate, name: truck.name ?? null, spendInr, topCategory, flagCount };
  });
}

/** "TS08 UA 4521" → "4521" (what people say); the full plate if it has no trailing digits. */
export function shortPlate(plate: string): string {
  return /(\d+)\s*$/.exec(plate)?.[1] ?? plate;
}

// ---------------------------------------------------------------------------
// Wording
// ---------------------------------------------------------------------------

/** One way of writing things: digits for the screen, spoken forms for the voice. */
interface Form {
  lang: SummaryLang;
  say: SummaryPhrases;
  /** A total with its currency ("₹18,300" / "अठारह हज़ार तीन सौ रुपये"). */
  money: (n: number) => string;
  /** The truck's name; without one the full plate on screen, or its short number digit by digit when spoken. */
  plate: (t: TruckDay) => string;
  /** A small count ("1" on screen, "एक" / "ఒక" / "একটা" spoken). */
  count: (n: number) => string;
  category: (c: Category) => string;
}

function makeForm(lang: SummaryLang, spoken: boolean): Form {
  const lex = lexicon(lang);
  return {
    lang,
    say: SUMMARY_PHRASES[lang] ?? SUMMARY_PHRASES.hi,
    money: spoken ? (n) => spokenAmount(n, lang) : formatInr,
    plate: (t) => t.name ?? (spoken ? speakCode(shortPlate(t.plate), lang) : t.plate),
    count: spoken ? (n) => spokenCount(n, lang) : (n) => String(n),
    category: (c) => lex.categories[c],
  };
}

/** "4521 और 7788" / "4521, 7788 మరియు 9900"; languages without an "and" word use commas only. */
function joinList(items: string[], f: Form): string {
  const lex = lexicon(f.lang);
  if (items.length <= 1) return items.join("");
  if (!lex.and) return items.join(lex.comma);
  return `${items.slice(0, -1).join(lex.comma)} ${lex.and} ${items[items.length - 1]}`;
}

/** Sentences for one truck that spent money (or has a flag) today. */
function truckSentences(t: TruckDay, f: Form): string[] {
  const out = [t.spendInr > 0 ? f.say.spent(f.plate(t), f.money(t.spendInr)) : f.say.none(f.plate(t), false)];
  // A whole sentence ("the biggest part is diesel, with…"): a bare "Diesel 11,400." sounds cut off.
  if (t.topCategory) {
    const { category, amountInr } = t.topCategory;
    out.push(ASK_PHRASES[f.lang].most.replace("{name}", f.category(category)).replace("{amount}", f.money(amountInr)));
  }
  if (t.flagCount > 0) out.push(f.say.flags(f.count(t.flagCount), t.flagCount));
  return out;
}

/** One sentence for every truck with nothing to report today. */
function idleSentence(idle: TruckDay[], f: Form): string {
  return f.say.none(joinList(idle.map(f.plate), f), idle.length > 1);
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

/**
 * Lays out the summary once, with the same decisions for both forms:
 * intro → busy trucks (most spend first) → idle trucks in one sentence →
 * total (when 2+ trucks spent) → "no flags" line when nothing is flagged.
 * Busy trucks are added while the SPOKEN text stays within MAX_SPEECH_WORDS;
 * the rest are covered by "the other N trucks are on the screen".
 */
function layout(days: TruckDay[], display: Form, speech: Form): { display: string; speech: string } {
  const d: string[] = [display.say.intro];
  const s: string[] = [speech.say.intro];
  if (days.length === 0) {
    d.push(display.say.noTrucks);
    s.push(speech.say.noTrucks);
    return { display: d.join(" "), speech: s.join(" ") };
  }

  const busy = days
    .filter((t) => t.spendInr > 0 || t.flagCount > 0)
    .sort((a, b) => b.spendInr - a.spendInr || a.truckId - b.truckId);
  const idle = days.filter((t) => !busy.includes(t));
  const totalFlags = days.reduce((n, t) => n + t.flagCount, 0);
  const spenders = busy.filter((t) => t.spendInr > 0);
  const total = spenders.reduce((n, t) => n + t.spendInr, 0);

  // The closing sentences are always said, so reserve room for them first.
  const tail = (f: Form, left: number) => [
    ...(left > 0 ? [f.say.rest(f.count(left), left)] : idle.length > 0 ? [idleSentence(idle, f)] : []),
    ...(spenders.length >= 2 ? [f.say.total(f.money(total))] : []),
    ...(totalFlags === 0 ? [f.say.noFlags] : []),
  ];

  let shown = 0;
  for (const t of busy) {
    const left = busy.length - shown - 1;
    const next = [...s, ...truckSentences(t, speech), ...tail(speech, left)];
    // Always say at least the first truck, even if it alone is long.
    if (shown > 0 && countWords(next.join(" ")) > MAX_SPEECH_WORDS) break;
    d.push(...truckSentences(t, display));
    s.push(...truckSentences(t, speech));
    shown += 1;
  }
  const left = busy.length - shown;
  d.push(...tail(display, left));
  s.push(...tail(speech, left));
  return { display: d.join(" "), speech: s.join(" ") };
}

/** Builds the evening summary in one language. */
export function buildSummary(input: SummaryInput, lang: SummaryLang): Summary {
  const days = truckDays(input);
  const { display, speech } = layout(days, makeForm(lang, false), makeForm(lang, true));
  return { lang, display, speech, wordCount: countWords(speech), trucks: days };
}

/** Just the spoken summary text, for callers that only need the voice (Task 18/11). */
export function summarySpeech(input: SummaryInput, lang: SummaryLang): string {
  return buildSummary(input, lang).speech;
}

/** An app language code (any case) → that language; missing or empty → "hi"; junk → null (route answers 400). */
export function parseSummaryLang(value: string | null): SummaryLang | null {
  if (value === null || value.trim() === "") return "hi";
  const v = value.trim().toLowerCase();
  return SUMMARY_LANGS.includes(v as SummaryLang) ? (v as SummaryLang) : null;
}
