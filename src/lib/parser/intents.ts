// Utterances that are not a new spend: yes / no to a read-back, a correction
// of the last entry, a cancel request, or "no expense today". These are
// checked before entry building, because "nahi, 11,000 tha" also contains an
// amount but must not become a new entry.
import type { BillPart, Category, Lang, ParsedEntry, ParseResult, PaymentMode } from "@/lib/types";
import { nameProbe, type Analysis } from "./analysis";
import { cancelLexicon, editLexicon, insteadAfterLexicon, noneLexicon, notBeforeLexicon, SETS, sorryLexicon, unitAt, whenLexicon, type Hit } from "./keywords";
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
  // "theek karo", "correct karo" ask for a change; they are made of yes words but are not a yes.
  if (editLexicon.findAll(a.tokens).length) return null;
  // A trailing "na" is a tag ("theek hai na"), not a "no".
  const keys = words.map((t, i) => (i > 0 && t.key === "na" ? "ji" : t.key));
  const only = (set: Set<string>) => keys.every((k) => set.has(k) || SETS.polite.has(k));
  const some = (set: Set<string>) => keys.some((k) => set.has(k) && !SETS.polite.has(k));
  if (only(SETS.yes) && some(SETS.yes)) return emptyResult("confirm_yes");
  // "Ji." on its own is a yes.
  if (keys.every((k) => k === "ji")) return emptyResult("confirm_yes");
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

export interface Valued<V> {
  value: V;
  start: number;
  end: number;
}

type Correction = NonNullable<ParseResult["correction"]>;

function correction(a: Analysis): ParseResult | null {
  const fix = billFix(a) ?? swappedValue(a) ?? negatedOrPastValue(a) ?? editedValue(a);
  return fix ? { ...emptyResult("correction"), correction: fix } : null;
}

export function categoriesOf(a: Analysis): Array<Valued<Category>> {
  return a.categories.filter((c) => !c.weak);
}

export function quantitiesOf(a: Analysis): Array<Valued<number>> {
  // "80 litre nahi": the "no" comes after the unit.
  return a.quantities.map((q) => ({ value: q.value, start: q.span.start, end: unitAt(a.tokens, q.span.end)?.end ?? q.span.end }));
}

export function amountsOf(a: Analysis): Array<Valued<number>> {
  return a.amounts.filter((m) => m.strong).map((m) => ({ value: m.value, start: m.span.start, end: m.span.end }));
}

function isNegation(t: Token | undefined): boolean {
  return !!t && t.kind === "word" && SETS.no.has(t.key);
}

function nextContentAt(tokens: Token[], i: number): Token | undefined {
  for (let j = i; j < tokens.length; j++) if (tokens[j].kind !== "sep") return tokens[j];
  return undefined;
}

/** Is this value the wrong one? "500 nahi", "500 ki jagah", "not 500", "was not a 500". */
export function isRejected(a: Analysis, v: Valued<string | number>): boolean {
  const next = nextContentAt(a.tokens, v.end);
  if (next && insteadAfterLexicon.matchAt(a.tokens, next.i)) return true;
  // "not 500": right before the value, or with only small words between.
  for (let i = v.start - 1; i >= 0 && i >= v.start - 3; i--) {
    for (const start of [i, i - 1]) {
      const not = start >= 0 ? notBeforeLexicon.matchAt(a.tokens, start) : null;
      if (not && not.end === i + 1) return true;
    }
    if (a.tokens[i].kind !== "word" || !SETS.stop.has(a.tokens[i].key)) break;
  }
  // "200, not 500": that "not" is about the next value, so only the Indian order counts here.
  return isNegation(next) && !notBeforeLexicon.matchAt(a.tokens, next!.i);
}

interface Swap {
  field: keyof ParsedEntry;
  wrong: string | number;
  right: string | number;
}

/**
 * "diesel nahi toll tha", "cash nahi UPI", "11000 nahi 12000", "it was not 500 it
 * was 200": two values of one field, one of them rejected. The other is the fix.
 */
function findSwap(a: Analysis): Swap | null {
  const fields: Array<[keyof ParsedEntry, Array<Valued<string | number>>]> = [
    ["category", categoriesOf(a)],
    ["payment_mode", a.payments as Array<Hit<PaymentMode>>],
    ["amount_inr", amountsOf(a)],
    ["quantity", quantitiesOf(a)],
  ];
  for (const [field, values] of fields) {
    const wrong = new Set(values.filter((v) => isRejected(a, v)).map((v) => v.value));
    const right = new Set(values.map((v) => v.value).filter((v) => !wrong.has(v)));
    if (wrong.size === 1 && right.size === 1) return { field, wrong: [...wrong][0], right: [...right][0] };
  }
  return saidBut(a);
}

/**
 * "maine 500 bola lekin 200 tha", "I said 500 but it was 200". Only the driver's own
 * slip: "hamali 1000 bola lekin 800 diya" is a price that was bargained down.
 */
function saidBut(a: Analysis): Swap | null {
  const amounts = amountsOf(a);
  const but = a.tokens.find((t) => t.kind === "word" && SETS.but.has(t.key));
  const has = (set: Set<string>, from = 0) => a.tokens.some((t) => t.i >= from && t.kind === "word" && set.has(t.key));
  if (amounts.length !== 2 || !but || !has(SETS.said) || !has(SETS.me) || has(SETS.gave, but.i)) return null;
  const [first, second] = amounts;
  return first.end <= but.i && second.start > but.i ? { field: "amount_inr", wrong: first.value, right: second.value } : null;
}

function swappedValue(a: Analysis): Correction | null {
  const swap = findSwap(a);
  return swap && { field: swap.field, value: swap.right };
}

/**
 * Which saved entry a correction is about, from the words around the new value:
 * "diesel 800 nahi 100 tha" means a diesel entry of ₹800.
 */
export function correctionTarget(a: Analysis): { category?: Category; amount_inr?: number } {
  const swap = findSwap(a);
  const target: { category?: Category; amount_inr?: number } = {};
  if (swap?.field === "category") target.category = swap.wrong as Category;
  // "no, it was toll": toll is what it should become, not what it was.
  else if (swap || correction(a)?.correction?.field !== "category") {
    const named = new Set(categoriesOf(a).map((c) => c.value));
    if (named.size === 1) target.category = [...named][0];
  }
  if (swap?.field === "amount_inr") target.amount_inr = swap.wrong as number;
  return target;
}

/**
 * "change it to 200", "sorry, 200", "isko UPI karo", "200 kar do": words that only make
 * sense about the last entry, with exactly one new value. With a kind of spend AND an
 * amount it is a new spend: "battery badal do 5500", "sorry, diesel 500". And "kar do"
 * counts only around a bare value, never "Raju ko 500 do" or "500 likh do".
 */
function editedValue(a: Analysis): Correction | null {
  const amounts = new Set(amountsOf(a).map((m) => m.value));
  const categories = new Set(categoriesOf(a).map((c) => c.value));
  if (amounts.size > 0 && categories.size > 0) return null;
  const order = editLexicon.findAll(a.tokens).length > 0 || sorryLexicon.findAll(a.tokens).length > 0;
  if (!order && !isBareSet(a)) return null;
  if (amounts.size === 1) return { field: "amount_inr", value: [...amounts][0] };
  if (amounts.size > 1) return null;
  if (a.quantities.length === 1) return { field: "quantity", value: a.quantities[0].value };
  if (a.payments.length === 1) return { field: "payment_mode", value: a.payments[0].value };
  // "brake theek karo" is a repair, not "change it to repair".
  const [category] = categories;
  return order && categories.size === 1 && category !== "repair" ? { field: "category", value: category } : null;
}

/** "200 kar do", "isko UPI karo": nothing but a value and the words that set it. */
function isBareSet(a: Analysis): boolean {
  const values = [...amountsOf(a), ...quantitiesOf(a), ...(a.payments as Array<Valued<string>>)];
  const rest = content(a).filter((t) => !values.some((v) => t.i >= v.start && t.i < v.end) && !SETS.currency.has(t.key));
  const keys = rest.map((t) => t.key);
  const sets = keys.some((k) => ["karo", "kardo", "kijiye", "chey", "cheyi"].includes(k)) || (keys.includes("kar") && keys.includes("do"));
  return values.length > 0 && sets && keys.every((k) => SETS.setTo.has(k));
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
  // "mechanic wala UPI tha": the spend says which entry, the payment is what changes.
  if (categories.length === 1 && a.payments.length === 1) return { field: "payment_mode", value: a.payments[0].value };
  if (categories.length === 1) return { field: "category", value: categories[0].value };
  if (a.payments.length === 1) return { field: "payment_mode", value: a.payments[0].value };
  if (a.quantities.length === 1) return { field: "quantity", value: a.quantities[0].value };
  if (leadNo) return placeFix(a);
  return null;
}

/**
 * A bill said again with its shares: "nahi nahi, 2000 tha, 750 cash aur 1250 UPI", "sorry,
 * 1000 cash 500 credit". It must point back (a leading "no", "sorry", "change it"; or, with
 * no kind of spend named, a "tha" / "was"), and have two or more amounts each with its own
 * payment. A total said beside them should be their sum; with a kind of spend and no pointer
 * it is a fresh spend, which the entry builder handles.
 */
function billFix(a: Analysis): Correction | null {
  const words = content(a).filter((t) => !SETS.fillers.has(t.key));
  if (!words.length) return null;
  const order = isNegation(words[0]) || editLexicon.findAll(a.tokens).length > 0 || sorryLexicon.findAll(a.tokens).length > 0;
  const past = words.some((t) => SETS.past.has(t.key));
  // Two spends named ("nahi, diesel 500 cash aur toll 200 UPI", "khana 200 cash, chai 50 UPI")
  // are two spends, not one bill.
  if (categoriesOf(a).length > 1) return null;
  if (!order && !(past && !categoriesOf(a).length)) return null;
  const paired = paidShares(a);
  if (!paired || paired.parts.length < 2) return null;
  if (paired.loose.length > 1) return null;
  // A total that the shares do not add up to is kept, so the driver can be told (bills.partsMismatch).
  const total = paired.loose[0] ?? paired.parts.reduce((sum, p) => sum + p.amount_inr, 0);
  return { field: "amount_inr", value: total, parts: paired.parts };
}

/**
 * Each payment word with its amount: the nearest one before it ("750 cash"), else the one
 * right after it ("cash 750"). `loose` are the amounts with no payment of their own.
 */
export function paidShares(a: Analysis): { parts: BillPart[]; loose: number[] } | null {
  const amounts = amountsOf(a);
  const payments = [...a.payments].sort((x, y) => x.start - y.start);
  if (amounts.length < 2 || payments.length < 2) return null;
  const used = new Set<number>();
  const parts: Array<BillPart & { at: number }> = [];
  payments.forEach((p, k) => {
    const prevPay = k > 0 ? payments[k - 1].end : -1;
    const nextPay = k + 1 < payments.length ? payments[k + 1].start : Infinity;
    const before = amounts.map((m, i) => ({ m, i })).filter(({ m, i }) => !used.has(i) && m.end <= p.start && m.start >= prevPay);
    const after = amounts.map((m, i) => ({ m, i })).filter(({ m, i }) => !used.has(i) && m.start >= p.end && m.end <= nextPay);
    const pick = before.length ? before[before.length - 1] : after[0];
    if (!pick) return;
    used.add(pick.i);
    parts.push({ amount_inr: pick.m.value, payment_mode: p.value, at: pick.m.start });
  });
  if (parts.length !== payments.length) return null;
  parts.sort((x, y) => x.at - y.at);
  return {
    parts: parts.map(({ amount_inr, payment_mode }) => ({ amount_inr, payment_mode })),
    loose: amounts.filter((_, i) => !used.has(i)).map((m) => m.value),
  };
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
