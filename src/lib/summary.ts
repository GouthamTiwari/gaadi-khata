// "Aaj ka hisaab": the owner's evening summary, in romanised Hindi or Telugu.
// Pure and deterministic (no I/O, no clock, no DB imports), so tests can pin
// the exact wording and the file is safe in client code.
//
// Every summary comes in two forms built from the same sentences:
// - display: amounts as Indian-format digits ("₹18,300"), full plate, for the screen.
// - speech:  amounts in words ("atharah hazaar teen sau rupaye") and the short
//            truck number ("Truck 4521"), so a Hindi/Telugu voice reads it naturally.
// The spoken form is kept to about 60 words (20–30 s), see MAX_SPEECH_WORDS.

import { categoryEffect, formatInr } from "@/lib/money";
import { amountToWords } from "@/lib/parser/numbers";
import { categoryLabel } from "@/lib/parser/questions";
import { CATEGORIES, type Category, type EntryStatus } from "@/lib/types";

export type SummaryLang = "hi" | "te";
export const SUMMARY_LANGS: readonly SummaryLang[] = ["hi", "te"];

/** Spoken text stops adding trucks once it would go past this many words. */
export const MAX_SPEECH_WORDS = 60;

export interface SummaryTruck {
  id: number;
  plate: string;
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
    return { truckId: truck.id, plate: truck.plate, spendInr, topCategory, flagCount };
  });
}

/** "TS08 UA 4521" → "4521" (what people say); the full plate if it has no trailing digits. */
export function shortPlate(plate: string): string {
  return /(\d+)\s*$/.exec(plate)?.[1] ?? plate;
}

// ---------------------------------------------------------------------------
// Wording
// ---------------------------------------------------------------------------

/** One way of writing things: digits for the screen, words for the voice. */
interface Form {
  lang: SummaryLang;
  /** A total with its currency ("₹18,300" / "atharah hazaar teen sau rupaye"). */
  money: (n: number) => string;
  /** A category amount, kept short ("₹11,400" / "gyarah hazaar chaar sau"). */
  amount: (n: number) => string;
  /** Full plate on screen, short number when spoken. */
  plate: (t: TruckDay) => string;
  /** A small count as a word ("Ek", "Oka"). */
  count: (n: number) => string;
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function countWord(n: number, lang: SummaryLang): string {
  if (n === 1) return lang === "te" ? "Oka" : "Ek";
  return capitalise(amountToWords(n, lang));
}

function makeForm(lang: SummaryLang, spoken: boolean): Form {
  const rupees = lang === "te" ? "rupayalu" : "rupaye";
  return {
    lang,
    money: spoken ? (n) => `${amountToWords(n, lang)} ${rupees}` : formatInr,
    amount: spoken ? (n) => amountToWords(n, lang) : formatInr,
    plate: spoken ? (t) => shortPlate(t.plate) : (t) => t.plate,
    count: spoken ? (n) => countWord(n, lang) : (n) => String(n),
  };
}

/** "4521 aur 7788" / "4521, 7788 mariyu 9900". */
function joinList(items: string[], lang: SummaryLang): string {
  const and = lang === "te" ? "mariyu" : "aur";
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${and} ${items[items.length - 1]}`;
}

const intro = (f: Form) => (f.lang === "te" ? "Ivalti lekka." : "Aaj ka hisaab.");

/** Sentences for one truck that spent money (or has a flag) today. */
function truckSentences(t: TruckDay, f: Form): string[] {
  const out: string[] = [];
  if (f.lang === "te") {
    out.push(
      t.spendInr > 0
        ? `Truck ${f.plate(t)} ivala ${f.money(t.spendInr)} kharchu chesindi.`
        : `Truck ${f.plate(t)} ki ivala kharchu ledu.`,
    );
  } else {
    out.push(
      t.spendInr > 0
        ? `Truck ${f.plate(t)} ne aaj ${f.money(t.spendInr)} kharch kiye.`
        : `Truck ${f.plate(t)} ka aaj koi kharcha nahi.`,
    );
  }
  if (t.topCategory) out.push(`${categoryLabel(t.topCategory.category, f.lang)} ${f.amount(t.topCategory.amountInr)}.`);
  if (t.flagCount > 0) out.push(flagSentence(t.flagCount, f));
  return out;
}

function flagSentence(n: number, f: Form): string {
  if (f.lang === "te") return `${f.count(n)} ${n === 1 ? "entry" : "entries"} check cheyyali.`;
  return `${f.count(n)} entry check karni ${n === 1 ? "hai" : "hain"}.`;
}

/** One sentence for every truck with nothing to report today. */
function idleSentence(idle: TruckDay[], f: Form): string {
  const names = joinList(idle.map(f.plate), f.lang);
  if (f.lang === "te") return `Truck ${names} ki ivala kharchu ledu.`;
  return `Truck ${names} ka aaj koi kharcha nahi.`;
}

function totalSentence(total: number, f: Form): string {
  return f.lang === "te" ? `Motham kharchu ${f.money(total)}.` : `Kul kharcha ${f.money(total)}.`;
}

function noFlagsSentence(f: Form): string {
  return f.lang === "te" ? "Check cheyyalsina entry ledu." : "Koi entry check nahi karni.";
}

function restSentence(n: number, f: Form): string {
  if (f.lang === "te") return `Migata ${f.count(n)} truck screen lo chudandi.`;
  return `Baaki ${f.count(n)} truck screen par dekhiye.`;
}

function noTrucksSentence(f: Form): string {
  return f.lang === "te" ? "Truck emi levu." : "Koi truck nahi hai.";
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
 * the rest are covered by "Baaki N truck screen par dekhiye".
 */
function layout(days: TruckDay[], display: Form, speech: Form): { display: string; speech: string } {
  const d: string[] = [intro(display)];
  const s: string[] = [intro(speech)];
  if (days.length === 0) {
    d.push(noTrucksSentence(display));
    s.push(noTrucksSentence(speech));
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
    ...(left > 0 ? [restSentence(left, f)] : idle.length > 0 ? [idleSentence(idle, f)] : []),
    ...(spenders.length >= 2 ? [totalSentence(total, f)] : []),
    ...(totalFlags === 0 ? [noFlagsSentence(f)] : []),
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

/** "hi"/"te" (any case) → that language; missing or empty → "hi"; junk → null (route answers 400). */
export function parseSummaryLang(value: string | null): SummaryLang | null {
  if (value === null || value.trim() === "") return "hi";
  const v = value.trim().toLowerCase();
  return SUMMARY_LANGS.includes(v as SummaryLang) ? (v as SummaryLang) : null;
}
