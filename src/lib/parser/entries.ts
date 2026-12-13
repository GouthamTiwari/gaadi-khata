// Turns mentions into entries. The utterance is cut into segments at "aur",
// "and" and commas; each segment is an entry, a bare amount, a bare category
// or only modifiers (payment, place, quantity). Neighbouring pieces are then
// joined: "diesel 80 litres, 7,600 cash" is one entry, "chai 60, khana 220"
// is two, "dono cash" pays for both.
import type { Category, FieldConfidence, ParsedEntry, PaymentMode, QuestionType } from "@/lib/types";
import { nameProbe, type AmountMention, type Analysis, type QuantityMention } from "./analysis";
import { findCounterparty, findPlace, type Found } from "./extract";
import { SETS } from "./keywords";
import { isCurrencyWord } from "./numbers";

/** Something we must ask before an entry can be saved. */
export interface Pending {
  type: QuestionType;
  category?: Category;
  amount?: number;
  options?: number[];
}

export interface Built {
  entries: ParsedEntry[];
  confidence: FieldConfidence[];
  /** One number per bill paid two ways, null for an entry on its own (see ParseResult.bills). */
  bills: (number | null)[];
  pending: Pending[];
}

interface CategoryPick {
  value: Category;
  pos: number;
  confidence: number;
}

interface Segment {
  index: number;
  from: number;
  to: number;
  amounts: AmountMention[];
  /** Two amounts joined by "ya" / "or". */
  options: number[] | null;
  categories: CategoryPick[];
  payment: { value: PaymentMode; confidence: number } | null;
  /** Every payment word in the segment, in order ("500 cash 500 UPI" has two). */
  payments: Array<{ value: PaymentMode; start: number }>;
  quantity: QuantityMention | null;
  place: Found | null;
  counterparty: Found | null;
  personal: boolean;
  /** "bheja", "sent": with a personal word, worth asking even before an amount. */
  sending: boolean;
  shareAll: boolean;
}

interface Draft {
  seg: number;
  pos: number;
  entry: ParsedEntry;
  conf: FieldConfidence;
  /** A part of one spend paid two ways: the entry (or total) it belongs to. */
  splitOf?: Draft;
  /** A total said in the same breath as its parts ("diesel 1000 500 cash 500 UPI"); asked about if the parts don't add up. */
  tentative?: { options: number[]; category: Category };
}

type Kind = "entry" | "amount" | "category" | "modifier" | "handled";

/** Which category a unit belongs with, when a segment holds several entries. */
const UNIT_CATEGORY: Record<string, Category> = { litre: "diesel", tyre: "repair", plate: "food" };

export function buildEntries(a: Analysis): Built {
  const segments = splitSegments(a).map((range, index) => describeSegment(a, range, index));
  const drafts: Draft[] = [];
  const pending: Pending[] = [];
  const kinds = segments.map((s) => classifyAndBuild(s, drafts, pending));
  mergeAmountsWithCategories(segments, kinds, drafts, pending);
  resolveSplitTotals(drafts, pending);
  absorbBareCategories(segments, kinds, drafts, pending);
  attachModifiers(segments, kinds, drafts, pending);
  applySharedPayment(segments, drafts);
  if (a.vehicle) {
    for (const d of drafts) {
      d.entry.vehicle = a.vehicle.text;
      d.conf.vehicle = a.vehicle.confidence;
    }
  }
  drafts.sort((x, y) => x.seg - y.seg || x.pos - y.pos);
  return { entries: drafts.map((d) => d.entry), confidence: drafts.map((d) => d.conf), bills: billNumbers(drafts), pending };
}

// ---------------------------------------------------------------------------
// Segments
// ---------------------------------------------------------------------------

/** Token ranges between separators ("aur", "and", commas), ignoring ones inside numbers. */
function splitSegments(a: Analysis): Array<[number, number]> {
  const inNumber = (i: number) => a.spans.some((s) => i > s.start && i < s.end);
  const ranges: Array<[number, number]> = [];
  let start = 0;
  a.tokens.forEach((t, i) => {
    const isSep = t.kind === "sep" || (t.kind === "word" && SETS.separators.has(t.key));
    if (!isSep || inNumber(i)) return;
    if (i > start) ranges.push([start, i]);
    start = i + 1;
  });
  if (start < a.tokens.length) ranges.push([start, a.tokens.length]);
  return ranges;
}

function describeSegment(a: Analysis, [from, to]: [number, number], index: number): Segment {
  const within = (i: number) => i >= from && i < to;
  const all = a.amounts.filter((m) => within(m.span.start));
  const strong = all.filter((m) => m.strong);
  const amounts = strong.length ? strong : all;
  const payHit = a.payments.find((p) => within(p.start));
  const counterparty = findCounterparty(a.tokens, from, to, nameProbe(a));
  const place = findPlace(a.tokens, from, to, nameProbe(a, new Set(counterparty?.used ?? [])));
  const payment = payHit ? { value: payHit.value, confidence: 0.95 } : null;
  const payments = a.payments.filter((p) => within(p.start)).map((p) => ({ value: p.value, start: p.start }));
  let categories = pickCategories(a, within);
  if (!categories.length && payment?.value === "fastag") {
    categories = [{ value: "toll", pos: payHit!.start, confidence: 0.6 }]; // FASTag only pays tolls
  }
  return {
    index, from, to, amounts, options: alternatives(a, amounts), categories, payment, payments,
    quantity: a.quantities.find((q) => within(q.span.start)) ?? null,
    place, counterparty,
    personal: a.personal.some((p) => within(p.start)),
    sending: a.tokens.slice(from, to).some((t) => t.kind === "word" && SETS.send.has(t.key)),
    shareAll: a.tokens.slice(from, to).some((t) => t.kind === "word" && SETS.share.has(t.key)),
  };
}

/**
 * Strong category words win over hints. Repeats of one category merge
 * ("tyre puncture") unless an amount sits between them ("chai 20 khana 150").
 */
function pickCategories(a: Analysis, within: (i: number) => boolean): CategoryPick[] {
  const hits = a.categories.filter((h) => within(h.start));
  const strong = hits.filter((h) => !h.weak);
  const chosen = strong.length ? strong : hits;
  const amountBetween = (x: number, y: number) => a.amounts.some((m) => m.span.start > x && m.span.start < y);
  const picks: CategoryPick[] = [];
  for (const h of chosen) {
    const same = picks.find((p) => p.value === h.value);
    if (same && !amountBetween(same.pos, h.start)) continue;
    picks.push({ value: h.value, pos: h.start, confidence: h.weak || h.fuzzy ? 0.6 : 0.95 });
  }
  return picks;
}

/** "12000 ya 12500" → [12000, 12500]; "12 ya 13 hazaar" → [12000, 13000]. */
function alternatives(a: Analysis, amounts: AmountMention[]): number[] | null {
  for (let k = 0; k + 1 < amounts.length; k++) {
    const [x, y] = [amounts[k], amounts[k + 1]];
    const between = a.tokens.slice(x.span.end, y.span.start).filter((t) => t.kind !== "sep" && !isCurrencyWord(t));
    if (between.length !== 1 || !SETS.alternatives.has(between[0].key)) continue;
    const first = x.span.scale === 1 && y.span.scale > 1 && x.value < 1000 ? x.value * y.span.scale : x.value;
    return [first, y.value];
  }
  return null;
}

// ---------------------------------------------------------------------------
// Building
// ---------------------------------------------------------------------------

function classifyAndBuild(s: Segment, drafts: Draft[], pending: Pending[]): Kind {
  if (s.options) {
    pending.push({ type: "two_amounts", options: s.options, category: s.categories[0]?.value });
    return "handled";
  }
  if (s.personal && !s.categories.length && (s.amounts.length || s.sending)) {
    pending.push({ type: "personal_or_trip", amount: s.amounts[0]?.value });
    return "handled";
  }
  if (s.amounts.length && s.categories.length) {
    pairWithin(s, [s], s.categories, s.amounts, drafts, pending);
    return "entry";
  }
  if (s.amounts.length) return "amount";
  if (s.categories.length) return "category";
  return "modifier";
}

/**
 * Pairs amounts with categories. Equal counts zip in order ("chai 20 khana
 * 150"); one amount with several categories takes the nearest (amber); one
 * category with several plain amounts is ambiguous, so we ask.
 */
function pairWithin(
  home: Segment, sources: Segment[], cats: CategoryPick[], amounts: AmountMention[], drafts: Draft[], pending: Pending[],
  splitOf?: Draft,
): void {
  if (cats.length === 1 && amounts.length > 1) {
    if (splitByPayment(home, sources, cats[0], amounts, drafts, splitOf)) return;
    pending.push({ type: "two_amounts", options: amounts.slice(0, 2).map((m) => m.value), category: cats[0].value });
    return;
  }
  if (amounts.length === 1 && cats.length > 1) {
    const nearest = [...cats].sort((x, y) => distance(x, amounts[0]) - distance(y, amounts[0]))[0];
    drafts.push(makeDraft(home, sources, { ...nearest, confidence: 0.6 }, amounts[0]));
    return;
  }
  const n = Math.min(cats.length, amounts.length);
  for (let k = 0; k < n; k++) drafts.push(makeDraft(home, sources, cats[k], amounts[k]));
  for (const c of cats.slice(n)) pending.push({ type: "missing_amount", category: c.value });
  for (const m of amounts.slice(n)) pending.push({ type: "missing_category", amount: m.value });
}

/**
 * One category, several amounts, each followed by its own payment word:
 * "diesel 500 cash 500 UPI" is one spend paid two ways, so one entry per part.
 * If only the FIRST amount has no payment ("diesel 1000 500 cash 500 UPI"), it
 * is the total: kept as a tentative entry that resolveSplitTotals drops when the
 * parts add up to it, or turns back into a question when they don't.
 * Returns false when the amounts don't line up with payments (then we ask).
 */
function splitByPayment(
  home: Segment, sources: Segment[], cat: CategoryPick, amounts: AmountMention[], drafts: Draft[], splitOf?: Draft,
): boolean {
  if (!home.payments.length) return false;
  const payFor = amounts.map((m, i) => {
    const end = amounts[i + 1]?.span.start ?? Infinity;
    const hits = home.payments.filter((p) => p.start > m.span.start && p.start < end);
    return hits.length === 1 ? hits[0] : hits.length === 0 ? null : undefined;
  });
  if (payFor.some((p) => p === undefined)) return false;
  const withPay = payFor.filter((p) => p !== null).length;
  const firstIsTotal = payFor[0] === null && withPay === amounts.length - 1 && amounts.length >= 2;
  if (withPay !== amounts.length && !(firstIsTotal && amounts.length >= 3) && !(firstIsTotal && splitOf === undefined)) return false;
  let root = splitOf;
  amounts.forEach((m, i) => {
    const d = makeDraft(home, sources, cat, m);
    const pay = payFor[i];
    if (pay) setPayment(d, pay.value, 0.95);
    else {
      d.entry.payment_mode = "unknown";
      delete d.conf.payment_mode;
    }
    if (i === 0 && firstIsTotal) {
      d.tentative = { options: amounts.slice(0, 2).map((x) => x.value), category: cat.value };
      root = d;
    } else if (root) d.splitOf = root;
    else root = d; // "diesel 500 cash 500 UPI": the first part heads the bill
    drafts.push(d);
  });
  return true;
}

function distance(c: CategoryPick, m: AmountMention): number {
  return Math.abs(c.pos - m.span.start);
}

function makeDraft(home: Segment, sources: Segment[], cat: CategoryPick, amount: AmountMention): Draft {
  const pick = <T>(f: (s: Segment) => T | null) => sources.map(f).find((v) => v !== null) ?? null;
  const entry: ParsedEntry = {
    category: cat.value, amount_inr: amount.value, quantity: null, unit: null, place: null, vehicle: null,
    payment_mode: "unknown", counterparty: null,
  };
  const conf: FieldConfidence = { category: cat.confidence, amount_inr: amount.confidence };
  const payment = pick((s) => s.payment);
  if (payment) setPayment({ entry, conf }, payment.value, payment.confidence);
  const quantity = pick((s) => s.quantity);
  if (quantity && fitsUnit(quantity, cat.value, home)) setQuantity({ entry, conf }, quantity);
  setFound({ entry, conf }, "place", pick((s) => s.place));
  setFound({ entry, conf }, "counterparty", pick((s) => s.counterparty));
  return { seg: home.index, pos: amount.span.start, entry, conf };
}

/** With several entries in one segment, litres go to diesel, tyres to repair. */
function fitsUnit(q: QuantityMention, category: Category, home: Segment): boolean {
  if (home.categories.length <= 1) return true;
  const owner = UNIT_CATEGORY[q.unit];
  const ownerPresent = home.categories.some((c) => c.value === owner);
  return ownerPresent ? owner === category : category === home.categories[0].value;
}

type Target = Pick<Draft, "entry" | "conf">;

function setPayment(d: Target, value: PaymentMode, confidence: number): void {
  d.entry.payment_mode = value;
  d.conf.payment_mode = confidence;
}

function setQuantity(d: Target, q: QuantityMention): void {
  d.entry.quantity = q.value;
  d.entry.unit = q.unit;
  d.conf.quantity = 0.9;
  d.conf.unit = 0.9;
}

function setFound(d: Target, field: "place" | "counterparty", f: Found | null): void {
  if (!f || d.entry[field] !== null) return;
  d.entry[field] = f.text;
  d.conf[field] = f.confidence;
}

// ---------------------------------------------------------------------------
// Joining neighbouring segments
// ---------------------------------------------------------------------------

/** Nearest segment index before (then after) s whose kind passes, skipping modifier-only ones. */
function neighbour(kinds: Kind[], s: number, wanted: (k: number) => boolean): number | null {
  for (const step of [-1, 1]) {
    for (let k = s + step; k >= 0 && k < kinds.length; k += step) {
      if (wanted(k)) return k;
      if (kinds[k] !== "modifier") break;
    }
  }
  return null;
}

/** "diesel 80 litres, 7,600 cash": a bare amount takes the bare category beside it. */
function mergeAmountsWithCategories(segments: Segment[], kinds: Kind[], drafts: Draft[], pending: Pending[]): void {
  segments.forEach((s, idx) => {
    if (kinds[idx] !== "amount") return;
    const c = neighbour(kinds, idx, (k) => kinds[k] === "category");
    // "40 litre diesel, 2,000 cash, 2,000 UPI": one spend paid two ways. A bare amount that
    // names its own payment takes the category of the entry just before it (amber, so the
    // read-back is checked) instead of asking "what was it for?".
    const paidSplit = c === null && !s.personal && s.payment ? nearestDraft(drafts, idx, (d) => d.seg < idx) : null;
    if (paidSplit) {
      const inherited: CategoryPick = { value: paidSplit.entry.category, pos: s.amounts[0].span.start, confidence: 0.75 };
      const root = paidSplit.splitOf ?? paidSplit;
      const before = drafts.length;
      pairWithin(s, [s], [inherited], s.amounts, drafts, pending, root);
      for (const d of drafts.slice(before)) d.splitOf ??= root;
      kinds[idx] = "entry";
      return;
    }
    if (c === null) {
      if (s.personal) pending.push({ type: "personal_or_trip", amount: s.amounts[0].value });
      else pending.push({ type: "missing_category", amount: s.amounts[0].value });
      kinds[idx] = "handled";
      return;
    }
    const cats = segments[c].categories.map((p) => ({ ...p, confidence: Math.min(p.confidence, 0.85) }));
    pairWithin(s, [s, segments[c]], cats, s.amounts, drafts, pending);
    kinds[idx] = "entry";
    kinds[c] = "handled";
  });
}

/**
 * Parts of one spend paid two ways share a number: the entry they split from (if it is
 * still there) and every part. Two or more pieces make a bill; anything else is null.
 */
function billNumbers(drafts: Draft[]): (number | null)[] {
  const rootOf = (d: Draft) => d.splitOf ?? d;
  const size = new Map<Draft, number>();
  for (const d of drafts) size.set(rootOf(d), (size.get(rootOf(d)) ?? 0) + 1);
  const numbers = new Map<Draft, number>();
  return drafts.map((d) => {
    const root = rootOf(d);
    if ((size.get(root) ?? 0) < 2) return null;
    if (!numbers.has(root)) numbers.set(root, numbers.size + 1);
    return numbers.get(root)!;
  });
}

/**
 * "diesel 1000, 500 cash and 500 UPI": the 1000 is the total of the two parts,
 * not a third spend. A total with no payment of its own, followed by two or more
 * parts that each say how they were paid and add up to it exactly, is dropped;
 * its litres, place and payee go to the first part. Parts that don't add up are
 * left as they are, except for a total said in the same breath (tentative), which
 * becomes a "which amount?" question as before.
 */
function resolveSplitTotals(drafts: Draft[], pending: Pending[]): void {
  for (const total of [...drafts]) {
    const parts = drafts.filter((d) => d.splitOf === total);
    const addsUp =
      total.entry.payment_mode === "unknown" &&
      parts.length >= 2 &&
      parts.every((p) => p.entry.category === total.entry.category && p.entry.payment_mode !== "unknown") &&
      parts.reduce((sum, p) => sum + p.entry.amount_inr, 0) === total.entry.amount_inr;
    if (addsUp) {
      const first = parts.sort((x, y) => x.seg - y.seg || x.pos - y.pos)[0];
      if (total.entry.quantity !== null && first.entry.quantity === null) {
        first.entry.quantity = total.entry.quantity;
        first.entry.unit = total.entry.unit;
        first.conf.quantity = total.conf.quantity;
        first.conf.unit = total.conf.unit;
      }
      for (const f of ["place", "counterparty"] as const) {
        if (total.entry[f] !== null && first.entry[f] === null) {
          first.entry[f] = total.entry[f];
          first.conf[f] = total.conf[f];
        }
      }
      for (const p of parts) p.conf.category = Math.min(p.conf.category ?? 0.75, 0.75); // read back for a check
      drafts.splice(drafts.indexOf(total), 1);
      continue;
    }
    if (total.tentative) {
      for (const d of [total, ...parts]) drafts.splice(drafts.indexOf(d), 1);
      pending.push({ type: "two_amounts", options: total.tentative.options, category: total.tentative.category });
    }
  }
}

/** "puncture aur tyre repair": a repeated category joins its entry; a new one lacks an amount. */
function absorbBareCategories(segments: Segment[], kinds: Kind[], drafts: Draft[], pending: Pending[]): void {
  segments.forEach((s, idx) => {
    if (kinds[idx] !== "category") return;
    kinds[idx] = "handled";
    const values = s.categories.map((c) => c.value);
    const owner = nearestDraft(drafts, idx, (d) => values.includes(d.entry.category) && isAdjacent(kinds, d.seg, idx));
    if (owner) {
      fillFrom(owner, s);
      return;
    }
    for (const v of values) pending.push({ type: "missing_amount", category: v });
  });
}

function isAdjacent(kinds: Kind[], a: number, b: number): boolean {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  for (let k = lo + 1; k < hi; k++) if (kinds[k] !== "modifier") return false;
  return true;
}

/** Payment, place, quantity or counterparty said in a piece of their own. */
function attachModifiers(segments: Segment[], kinds: Kind[], drafts: Draft[], pending: Pending[]): void {
  segments.forEach((s, idx) => {
    if (kinds[idx] !== "modifier") return;
    if (!drafts.length) {
      if (s.payment && !pending.length) pending.push({ type: "missing_amount" });
      return;
    }
    const trailing = !drafts.some((d) => d.seg > idx);
    if (s.payment && (trailing || s.shareAll)) {
      for (const d of drafts) {
        if (s.shareAll || d.entry.payment_mode === "unknown") setPayment(d, s.payment.value, 0.85);
      }
    }
    const owner = nearestDraft(drafts, idx, () => true);
    if (owner) fillFrom(owner, s);
  });
}

/** "dono cash" inside an entry's own segment still pays for every entry. */
function applySharedPayment(segments: Segment[], drafts: Draft[]): void {
  const shared = segments.find((s) => s.shareAll && s.payment);
  if (!shared?.payment) return;
  for (const d of drafts) setPayment(d, shared.payment.value, Math.min(d.conf.payment_mode ?? 0.9, 0.9));
}

function nearestDraft(drafts: Draft[], idx: number, ok: (d: Draft) => boolean): Draft | null {
  const before = drafts.filter((d) => d.seg < idx && ok(d)).sort((x, y) => y.seg - x.seg)[0];
  const after = drafts.filter((d) => d.seg > idx && ok(d)).sort((x, y) => x.seg - y.seg)[0];
  return before ?? after ?? null;
}

/** Fills only empty fields: what a segment said about itself always wins. */
function fillFrom(d: Draft, s: Segment): void {
  if (s.payment && d.entry.payment_mode === "unknown") setPayment(d, s.payment.value, s.payment.confidence);
  if (s.quantity && d.entry.quantity === null) setQuantity(d, s.quantity);
  setFound(d, "place", s.place);
  setFound(d, "counterparty", s.counterparty);
}
