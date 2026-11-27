// Utterances that are not a new spend: yes / no to a read-back, a correction
// of the last entry, a cancel request, or "no expense today". These are
// checked before entry building, because "nahi, 11,000 tha" also contains an
// amount but must not become a new entry.
import type { Category, Lang, ParsedEntry, ParseResult, PaymentMode } from "@/lib/types";
import { nameProbe, type Analysis } from "./analysis";
import { cancelLexicon, noneLexicon, SETS, whenLexicon, type Hit } from "./keywords";
import { askCancel } from "./questions";
import type { Token } from "./tokens";

export function emptyResult(intent: ParseResult["intent"]): ParseResult {
  return { intent, entries: [], confidence: [], needs_clarification: false, clarification_reason: null };
}

/** Returns a result for a non-expense intent, or null to continue with entries. */
export function detectIntent(a: Analysis, lang: Lang): ParseResult | null {
  return confirmation(a) ?? cancellation(a, lang) ?? correction(a) ?? noExpense(a);
}

function content(a: Analysis): Token[] {
  return a.tokens.filter((t) => t.kind !== "sep");
}

// --- yes / no ------------------------------------------------------------

/**
 * Only short replies made entirely of yes (or no) words plus politeness
 * ("ha theek hai", "galat hai"). "hmm aaa ha" has fillers, so it is noise.
 */
function confirmation(a: Analysis): ParseResult | null {
  const words = content(a);
  if (!words.length || words.some((t) => t.kind === "num")) return null;
  // A trailing "na" is a tag ("theek hai na"), not a "no".
  const keys = words.map((t, i) => (i > 0 && t.key === "na" ? "ji" : t.key));
  const only = (set: Set<string>) => keys.every((k) => set.has(k) || SETS.polite.has(k));
  const some = (set: Set<string>) => keys.some((k) => set.has(k) && !SETS.polite.has(k));
  if (only(SETS.yes) && some(SETS.yes)) return emptyResult("confirm_yes");
  if (only(SETS.no) && some(SETS.no)) return emptyResult("confirm_no");
  return null;
}

// --- cancel --------------------------------------------------------------

/** "kal wala 2000 advance cancel karo" → target { category, amount, when }. */
function cancellation(a: Analysis, lang: Lang): ParseResult | null {
  if (!cancelLexicon.findAll(a.tokens).length) return null;
  const category = a.categories.find((c) => !c.weak)?.value;
  const amount = a.amounts.find((m) => m.strong)?.value;
  const when = whenLexicon.findAll(a.tokens)[0]?.value;
  // Bare "cancel" during a read-back just means "don't save this".
  if (!category && !amount && !when) return emptyResult("confirm_no");
  const target: NonNullable<ParseResult["target"]> = {};
  if (category) target.category = category;
  if (amount) target.amount_inr = amount;
  if (when) target.when = when;
  return { ...emptyResult("cancel"), target, question: askCancel(lang, target) };
}

// --- correction ----------------------------------------------------------

interface Valued<V> {
  value: V;
  start: number;
  end: number;
}

type Correction = NonNullable<ParseResult["correction"]>;

function correction(a: Analysis): ParseResult | null {
  const fix = swappedValue(a) ?? negatedOrPastValue(a);
  return fix ? { ...emptyResult("correction"), correction: fix } : null;
}

function categoriesOf(a: Analysis): Array<Valued<Category>> {
  return a.categories.filter((c) => !c.weak);
}

function amountsOf(a: Analysis): Array<Valued<number>> {
  return a.amounts.filter((m) => m.strong).map((m) => ({ value: m.value, start: m.span.start, end: m.span.end }));
}

function isNegation(t: Token | undefined): boolean {
  return !!t && t.kind === "word" && SETS.no.has(t.key);
}

function nextContentAt(tokens: Token[], i: number): Token | undefined {
  for (let j = i; j < tokens.length; j++) if (tokens[j].kind !== "sep") return tokens[j];
  return undefined;
}

/**
 * "diesel nahi toll tha", "cash nahi UPI", "11000 nahi 12000": two values of
 * one field, one followed by a negation. The other one is the fix.
 */
function swappedValue(a: Analysis): Correction | null {
  const fields: Array<[keyof ParsedEntry, Array<Valued<string | number>>]> = [
    ["category", categoriesOf(a)],
    ["payment_mode", a.payments as Array<Hit<PaymentMode>>],
    ["amount_inr", amountsOf(a)],
  ];
  for (const [field, values] of fields) {
    if (values.length < 2) continue;
    const negated = values.filter((v) => isNegation(nextContentAt(a.tokens, v.end)));
    const kept = values.filter((v) => !negated.includes(v));
    if (negated.length && kept.length === 1) return { field, value: kept[0].value };
  }
  return null;
}

/**
 * "nahi, 11,000 tha", "kaadu, padakondu velu", "toll tha": a leading "no"
 * or a closing "tha" around exactly one value. Two amounts after "nahi"
 * are a fresh report, not a correction.
 */
function negatedOrPastValue(a: Analysis): Correction | null {
  const words = content(a).filter((t) => !SETS.fillers.has(t.key));
  if (!words.length) return null;
  const leadNo = isNegation(words[0]);
  const endsPast = SETS.past.has(words[words.length - 1].key);
  if (!leadNo && !endsPast) return null;
  const amounts = amountsOf(a);
  const categories = categoriesOf(a);
  if (amounts.length > 1) return null;
  if (amounts.length === 1 && (leadNo || !categories.length)) return { field: "amount_inr", value: amounts[0].value };
  if (amounts.length) return null;
  if (categories.length === 1) return { field: "category", value: categories[0].value };
  if (a.payments.length === 1) return { field: "payment_mode", value: a.payments[0].value };
  if (a.quantities.length === 1) return { field: "quantity", value: a.quantities[0].value };
  if (leadNo) return placeFix(a);
  return null;
}

/** "nahi, Nirmal tha": a capitalised name after "no" is a place fix. */
function placeFix(a: Analysis): Correction | null {
  const isName = nameProbe(a);
  const name = a.tokens.find((t, i) => t.cap && isName(i));
  return name ? { field: "place", value: name.raw } : null;
}

// --- no expense ----------------------------------------------------------

/** "aaj kuch kharcha nahi hua", "ivala kharchu ledu", "no expense today". */
function noExpense(a: Analysis): ParseResult | null {
  if (a.amounts.length) return null;
  const hasNoun = a.tokens.some((t) => t.kind === "word" && SETS.expense.has(t.key));
  const hasNone = noneLexicon.findAll(a.tokens).length > 0;
  return hasNoun && hasNone ? emptyResult("no_expense") : null;
}
