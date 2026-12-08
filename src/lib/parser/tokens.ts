// Tokeniser shared by every parser stage. Speech-to-text output is messy
// (mixed case, stray punctuation, Indian digit grouping, native script), so it
// is normalised once here. Each token keeps its original spelling for place
// and name output, plus a phonetic key used for every dictionary lookup.
import { toLatin } from "./script";

export type TokenKind = "word" | "num" | "sep";

export interface Token {
  /** Position in the token list. */
  i: number;
  /** Spelling as it appeared (after script transliteration). */
  raw: string;
  /** Phonetic key: spelling variants of one word share a key. */
  key: string;
  kind: TokenKind;
  /** Starts with a capital letter in the transcript (names, places). */
  cap: boolean;
  /** kind "num": numeric value with any k / lakh suffix applied. */
  value?: number;
  /** ₹ or rs glued to the digits. */
  currency?: boolean;
  /** Unit glued to the digits, e.g. "120l" → "litre". */
  unit?: string;
  /** A k / lakh / cr suffix was glued to the digits ("18k"). */
  scaled?: boolean;
}

/**
 * Collapses common romanisation differences so "gyarah", "gyaarah" and
 * "gyara" (or "hazaar" / "hajar", "phone" / "fone") meet on one key.
 */
export function phoneticKey(word: string): string {
  let w = word.toLowerCase().replace(/[^a-z]/g, "");
  w = w.replace(/ph/g, "f").replace(/z/g, "j").replace(/w/g, "v").replace(/q/g, "k").replace(/ck/g, "k");
  w = w.replace(/ee/g, "i").replace(/oo/g, "u");
  w = w.replace(/([bcdgjkpst]h)\1/g, "$1"); // "pachchis" → "pachis"
  w = w.replace(/(.)\1+/g, "$1"); // "aa" → "a", "tt" → "t"
  if (w.length > 3) w = w.replace(/([aeiou])h$/, "$1"); // "gyarah" → "gyara"
  return w;
}

const TOKEN_RE = /₹\s*\d+(?:,\d+)*(?:\.\d+)?[a-z]*|\d+(?:,\d+)*(?:\.\d+)?[a-z]*|[a-z]+|[,;.!?|]/gi;

/** Groupings people actually write: 11,400 · 1,50,000 · 1,200,000. */
const INDIAN_GROUPING = /^\d{1,2}(,\d{2})*,\d{3}$/;
const WESTERN_GROUPING = /^\d{1,3}(,\d{3})+$/;

const LITRE_SUFFIXES = new Set(["l", "lt", "ltr", "ltrs", "lit", "litre", "litres", "liter", "liters"]);
const CURRENCY_SUFFIXES = new Set(["rs", "inr", "rupees", "rupaye"]);
const SCALE_SUFFIXES: Record<string, number> = { k: 1000, lakh: 100000, lac: 100000, cr: 10000000 };

/** Cleans symbols speech engines and typists add, before tokenising. */
function preclean(text: string): string {
  return toLatin(text)
    .replace(/\/-/g, " ") // "500/-"
    .replace(/\b(was|is)n['’]?t\b/gi, "$1nt") // "it wasn't 500"
    .replace(/&/g, " and ")
    .replace(/\+/g, " aur ")
    .replace(/\brs\.\s*/gi, "rs ")
    .replace(/[–—-]/g, " ");
}

export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  const push = (t: Omit<Token, "i">) => tokens.push({ ...t, i: tokens.length });
  for (const match of preclean(text).matchAll(TOKEN_RE)) {
    const piece = match[0];
    if (/^[₹\d]/.test(piece)) pushNumber(piece, push);
    else if (/^[a-z]/i.test(piece)) push(wordToken(piece));
    else push({ raw: piece, key: piece, kind: "sep", cap: false });
  }
  return tokens;
}

export function wordToken(raw: string): Omit<Token, "i"> {
  return { raw, key: phoneticKey(raw), kind: "word", cap: /^[A-Z]/.test(raw) };
}

function pushNumber(piece: string, push: (t: Omit<Token, "i">) => void): void {
  const currency = piece.startsWith("₹");
  const body = piece.replace(/^₹\s*/, "");
  const parts = body.match(/^(\d+(?:,\d+)*(?:\.\d+)?)([a-z]*)$/i);
  const digits = parts ? parts[1] : body;
  const suffixRaw = parts ? parts[2] : "";
  const suffix = suffixRaw.toLowerCase();
  const groups = splitGrouping(digits);
  groups.forEach((g, idx) => {
    if (idx > 0) push({ raw: ",", key: ",", kind: "sep", cap: false });
    const isLast = idx === groups.length - 1;
    const known = isLast && isKnownSuffix(suffix) ? suffix : "";
    push(numberToken(g, currency, known));
  });
  if (suffix && !isKnownSuffix(suffix)) push(wordToken(suffixRaw));
}

/** "1500,1200" is two numbers; "1,50,000" is one. */
function splitGrouping(digits: string): string[] {
  if (!digits.includes(",")) return [digits];
  const intPart = digits.split(".")[0];
  if (INDIAN_GROUPING.test(intPart) || WESTERN_GROUPING.test(intPart)) return [digits.replace(/,/g, "")];
  return digits.split(",");
}

function isKnownSuffix(s: string): boolean {
  return LITRE_SUFFIXES.has(s) || CURRENCY_SUFFIXES.has(s) || s in SCALE_SUFFIXES;
}

function numberToken(digits: string, currency: boolean, suffix: string): Omit<Token, "i"> {
  let value = Number(digits);
  const token: Omit<Token, "i"> = { raw: digits + suffix, key: digits, kind: "num", cap: false, currency };
  if (suffix && SCALE_SUFFIXES[suffix]) {
    value = Math.round(value * SCALE_SUFFIXES[suffix] * 100) / 100;
    token.scaled = true;
  } else if (LITRE_SUFFIXES.has(suffix)) {
    token.unit = "litre";
  } else if (CURRENCY_SUFFIXES.has(suffix)) {
    token.currency = true;
  }
  token.value = value;
  return token;
}
