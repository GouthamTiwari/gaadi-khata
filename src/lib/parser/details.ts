// What a sentence says ABOUT an entry that is already known: "woh mechanic ka 1800
// phonepe kiya", "UPI tha", "80 litre", "haan, cash". The dialogue uses it to fill or
// change the entry on screen or the one just saved, instead of starting a new one.

import type { Category, PaymentMode } from "@/lib/types";
import { analyse, nameProbe, type Analysis } from "./analysis";
import { findPlace } from "./extract";
import { amountsOf, categoriesOf, isRejected, quantitiesOf } from "./intents";
import { Lexicon, SETS } from "./keywords";

export interface Details {
  amount?: number;
  category?: Category;
  payment?: PaymentMode;
  litres?: number;
  place?: string;
  /** Points at something already said: "woh", "that", "wala", "… tha". */
  refers: boolean;
  /** "ek aur mechanic 1800": another one, not the one before. */
  another: boolean;
  /**
   * Only details and small words, no spend of its own: "UPI se kiya". False for a sentence
   * with other content, such as "cash khatam ho gaya" (the cash is finished).
   */
  only: boolean;
}

const REFERS = Lexicon.fromList([
  "woh", "wo", "vo", "wahi", "uska", "uski", "uske", "usko", "iska", "iske", "isko", "wala", "wali", "wale", "pichla", "pichhla", "that", "that was", "it was", "the last", "previous",
  "tha", "thi", "was", "adi", "aa", "daani", "वो", "वह", "उसका", "उसको", "इसका", "वाला", "था", "थी", "అది", "ఆ", "దాని",
]);
const ANOTHER = Lexicon.fromList(["ek aur", "aur ek", "one more", "another", "dusra", "dusri", "doosra", "naya", "nayi", "new", "phir se", "again", "inkoti", "एक और", "और एक", "दूसरा", "नया", "फिर से", "ఇంకోటి"]);
/** Small words that may surround a detail without adding anything. */
const SMALL = Lexicon.fromList([
  "se", "ke", "ka", "ki", "ko", "ne", "hai", "hain", "he", "kiya", "kiye", "kia", "diya", "diye", "de", "di", "dia", "kar", "karke", "hua", "ho", "gaya", "maine", "mene", "humne", "payment", "paisa", "paise",
  "bhugtan", "through", "by", "via", "using", "with", "paid", "pay", "i", "it", "is", "in", "on", "so", "okay so", "and", "then", "done", "did", "from", "mode", "method", "the", "a", "my", "we", "lo", "tho",
  "ichanu", "ichchanu", "kattanu", "chesanu", "dwara", "ante", "mein", "me", "par", "pe", "wahan", "bhi", "to", "toh", "aur", "bas", "sab", "dono", "sabhi", "both", "all", "entry",
  "से", "के", "का", "की", "को", "ने", "है", "किया", "दिया", "हुआ", "मैंने", "पेमेंट", "पैसे", "में", "दोनों", "सब", "తో", "లో", "ద్వారా", "ఇచ్చాను", "చేశాను",
]);

/** Every word is a value, a pointer ("woh"), a yes / no or a small word. */
function onlyDetails(a: Analysis, spans: { start: number; end: number }[]): boolean {
  const known = new Set<number>();
  const mark = (s: { start: number; end: number }) => {
    for (let i = s.start; i < s.end; i++) known.add(i);
  };
  spans.forEach(mark);
  REFERS.findAll(a.tokens).forEach(mark);
  SMALL.findAll(a.tokens).forEach(mark);
  return a.tokens.every(
    (t) => known.has(t.i) || t.kind === "sep" || SETS.yes.has(t.key) || SETS.no.has(t.key) || SETS.fillers.has(t.key) || SETS.currency.has(t.key) || ["ji", "bhai", "sir", "please"].includes(t.key),
  );
}

/** One value out of the ones that are not the rejected half of "cash nahi UPI". Undefined for none or several. */
function single<V extends string | number>(a: Analysis, values: { value: V; start: number; end: number }[]): V | undefined {
  const kept = new Set(values.filter((v) => !isRejected(a, v)).map((v) => v.value));
  return kept.size === 1 ? [...kept][0] : undefined;
}

export function detailsOf(text: string): Details {
  const a = analyse(text);
  const amounts = amountsOf(a);
  const categories = categoriesOf(a);
  const payments = a.payments;
  const quantities = quantitiesOf(a).filter((_, i) => a.quantities[i].unit === "litre");
  const place = findPlace(a.tokens, 0, a.tokens.length, nameProbe(a));
  const placeSpan = place ? place.used.map((i) => ({ start: i, end: i + 1 })) : [];
  return {
    amount: single(a, amounts),
    category: single(a, categories),
    payment: single(a, payments),
    litres: single(a, quantities),
    place: place?.text,
    refers: REFERS.findAll(a.tokens).length > 0,
    another: ANOTHER.findAll(a.tokens).length > 0,
    only: amounts.length === 0 && onlyDetails(a, [...categories, ...payments, ...quantities, ...placeSpan]),
  };
}
