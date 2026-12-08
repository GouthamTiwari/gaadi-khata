// One pass over the transcript that finds every "mention": number phrases
// (money vs quantity), category / payment / personal keywords, and which
// tokens are already explained by a dictionary. Intents and entry building
// both read this, so the transcript is only interpreted once.
import type { Category, PaymentMode } from "@/lib/types";
import { findVehicle } from "./extract";
import { swapNativeWords } from "./native";
import {
  cancelLexicon, categoryHintLexicon, categoryLexicon, isKnownWord, isNonMoneyUnitAt, paymentLexicon,
  personalLexicon, strongPlaceLexicon, unitAt, unitLexicon, whenLexicon, brandLexicon, pumpLexicon,
  type Hit,
} from "./keywords";
import { findNumberSpans, type NumberSpan } from "./numbers";
import { tokenize, type Token } from "./tokens";

export interface AmountMention {
  span: NumberSpan;
  value: number;
  /** Clearly money: >= 10, has a multiplier, a fraction word or a currency word. */
  strong: boolean;
  confidence: number;
}

export interface QuantityMention {
  span: NumberSpan;
  value: number;
  unit: string;
}

export interface CategoryHit extends Hit<Category> {
  /** From a hint word ("dhaba", "pump"), not a category word. */
  weak: boolean;
}

export interface Analysis {
  tokens: Token[];
  spans: NumberSpan[];
  amounts: AmountMention[];
  quantities: QuantityMention[];
  categories: CategoryHit[];
  payments: Array<Hit<PaymentMode>>;
  personal: Array<Hit<true>>;
  vehicle: { text: string; confidence: number } | null;
  /** Token indices a dictionary already explains: never part of a name or place. */
  lexical: Set<number>;
}

/** Largest believable single amount (₹10 crore); bigger digit runs are phone numbers etc. */
const MAX_AMOUNT = 100_000_000;

export function analyse(transcript: string): Analysis {
  const vehicle = findVehicle(swapNativeWords(transcript));
  const tokens = tokenize(vehicle.rest);
  const isUnitAt = (i: number) => unitAt(tokens, i) !== null || isNonMoneyUnitAt(tokens, i);
  const spans = findNumberSpans(tokens, isUnitAt);
  const { amounts, quantities } = classifySpans(tokens, spans);
  const outsideNumbers = <T extends { start: number }>(hits: T[]) => hits.filter((h) => !insideSpan(spans, h.start));

  const categories: CategoryHit[] = [
    ...outsideNumbers(categoryLexicon.findAll(tokens)).map((h) => ({ ...h, weak: false })),
    ...outsideNumbers(categoryHintLexicon.findAll(tokens)).map((h) => ({ ...h, weak: true })),
  ].sort((a, b) => a.start - b.start);
  const payments = outsideNumbers(paymentLexicon.findAll(tokens));
  const personal = outsideNumbers(personalLexicon.findAll(tokens));

  const lexical = lexicalIndices(tokens, spans, [
    ...categories, ...payments, ...personal, ...unitLexicon.findAll(tokens), ...whenLexicon.findAll(tokens),
    ...cancelLexicon.findAll(tokens), ...brandLexicon.findAll(tokens), ...pumpLexicon.findAll(tokens),
    ...strongPlaceLexicon.findAll(tokens),
  ]);
  return {
    tokens, spans, amounts, quantities, categories, payments, personal, lexical,
    vehicle: vehicle.plate ? { text: vehicle.plate, confidence: vehicle.confidence } : null,
  };
}

function insideSpan(spans: NumberSpan[], i: number): boolean {
  return spans.some((s) => i >= s.start && i < s.end);
}

/** A number before a unit is a quantity; before "km" / "baje" it is neither. */
function classifySpans(tokens: Token[], spans: NumberSpan[]) {
  const amounts: AmountMention[] = [];
  const quantities: QuantityMention[] = [];
  for (const span of spans) {
    const glued = tokens[span.end - 1].unit;
    const unit = glued ?? unitAt(tokens, span.end)?.unit;
    if (unit) {
      quantities.push({ span, value: span.value, unit });
      continue;
    }
    if (isNonMoneyUnitAt(tokens, span.end)) continue;
    if (!Number.isInteger(span.value) || span.value < 1 || span.value > MAX_AMOUNT) continue;
    const strong = span.value >= 10 || span.scale > 1 || span.currency || span.fraction;
    amounts.push({ span, value: span.value, strong, confidence: amountConfidence(span, strong) });
  }
  return { amounts, quantities };
}

function amountConfidence(span: NumberSpan, strong: boolean): number {
  if (!strong) return 0.6;
  if (span.fraction) return 0.85;
  return span.words ? 0.9 : 0.95;
}

function lexicalIndices(tokens: Token[], spans: NumberSpan[], hits: Array<{ start: number; end: number }>): Set<number> {
  const set = new Set<number>();
  for (const s of spans) for (let i = s.start; i < s.end; i++) set.add(i);
  for (const h of hits) for (let i = h.start; i < h.end; i++) set.add(i);
  tokens.forEach((t, i) => {
    if (t.kind !== "word" || isKnownWord(t)) set.add(i);
  });
  return set;
}

/** Could token i be part of a person's or place's name? */
export function nameProbe(a: Analysis, blocked: ReadonlySet<number> = new Set()) {
  return (i: number) => {
    const t = a.tokens[i];
    return !!t && t.kind === "word" && t.raw.length >= 3 && !a.lexical.has(i) && !blocked.has(i);
  };
}
