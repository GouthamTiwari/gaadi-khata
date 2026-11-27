// Soft fields: vehicle plate, place and counterparty. These are heuristics
// (the seed judges them softly), so each returns a confidence the UI can
// show amber when it is a guess.
import { toLatin } from "./script";
import {
  brandLexicon, pumpLexicon, strongPlaceLexicon, SETS,
} from "./keywords";
import type { Token } from "./tokens";

export interface Found {
  text: string;
  confidence: number;
  /** Token indices used, so place and counterparty never claim the same words. */
  used: number[];
}

/** Decides if token i could be part of a name (not a known word, number or keyword). */
export type NameProbe = (i: number) => boolean;

// ---------------------------------------------------------------------------
// Vehicle
// ---------------------------------------------------------------------------

const STATE_CODES = new Set(["AN", "AP", "AR", "AS", "BR", "CG", "CH", "DD", "DL", "DN", "GA", "GJ", "HP", "HR",
  "JH", "JK", "KA", "KL", "LA", "LD", "MH", "ML", "MN", "MP", "MZ", "NL", "OD", "OR", "PB", "PY", "RJ", "SK",
  "TG", "TN", "TR", "TS", "UK", "UP", "WB"]);
/** State, RTO number, series, 4 digits; spaces or dashes optional: TS08 UA 4521, AP 39 TB 7788. */
const PLATE_RE = /\b([a-z]{2})[\s-]?(\d{1,2})[\s-]?([a-z]{1,3})[\s-]?(\d{4})\b/gi;
/** "truck 4521", "gaadi number 7788": drivers often say only the last four digits. */
const SHORT_PLATE_RE = /\b(truck|gaadi|gadi|lorry|vehicle|bandi)\s+(?:no\.?\s*|number\s+|nambar\s+)?(\d{4})\b/i;

export interface VehicleMatch {
  plate: string | null;
  confidence: number;
  /** Transcript with the plate blanked out, so its digits are not read as money. */
  rest: string;
}

export function findVehicle(transcript: string): VehicleMatch {
  const text = toLatin(transcript);
  for (const m of text.matchAll(PLATE_RE)) {
    if (!STATE_CODES.has(m[1].toUpperCase())) continue;
    const plate = m[0].toUpperCase().replace(/-/g, " ").replace(/\s+/g, " ");
    return { plate, confidence: 0.95, rest: blank(text, m.index ?? 0, m[0].length) };
  }
  const short = text.match(SHORT_PLATE_RE);
  if (short && short.index !== undefined) {
    const digitsAt = short.index + short[0].lastIndexOf(short[2]);
    return { plate: short[2], confidence: 0.8, rest: blank(text, digitsAt, short[2].length) };
  }
  return { plate: null, confidence: 0, rest: text };
}

function blank(text: string, at: number, length: number): string {
  return text.slice(0, at) + " ".repeat(length) + text.slice(at + length);
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** Extends a capitalised name leftwards from i ("Hyderabad Outer Ring" ← "Road"). */
function leftRun(tokens: Token[], i: number, from: number, isName: NameProbe): number {
  let start = i;
  while (start - 1 >= from && i - start < 3 && tokens[start - 1].cap && tokens[i].cap && isName(start - 1)) start--;
  return start;
}

function rightRun(tokens: Token[], i: number, to: number, isName: NameProbe): number {
  let end = i + 1;
  while (end < to && end - i < 4 && tokens[end].cap && isName(end)) end++;
  return end;
}

function range(a: number, b: number): number[] {
  return Array.from({ length: b - a }, (_, k) => a + k);
}

/** Joins tokens; all-lowercase names (typed, or from native script) get title case. */
function textOf(tokens: Token[], a: number, b: number): string {
  const words = tokens.slice(a, b).map((t) => t.raw);
  const lower = words.every((w) => w === w.toLowerCase());
  return lower ? words.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ") : words.join(" ");
}

function found(tokens: Token[], a: number, b: number, confidence: number, keepCase = false): Found {
  const text = keepCase ? tokens.slice(a, b).map((t) => t.raw).join(" ") : textOf(tokens, a, b);
  return { text, confidence, used: range(a, b) };
}

/** Start of the utterance or of a sentence: capitals there prove nothing. */
function isSentenceStart(tokens: Token[], i: number): boolean {
  for (let j = i - 1; j >= 0; j--) {
    if (tokens[j].kind !== "sep") return false;
    if (/[.!?|]/.test(tokens[j].raw)) return true;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Counterparty
// ---------------------------------------------------------------------------

type Finder = (tokens: Token[], from: number, to: number, isName: NameProbe) => Found | null;

/** Who was paid (or who paid). Tried in order; the first pattern that fits wins. */
export function findCounterparty(tokens: Token[], from: number, to: number, isName: NameProbe): Found | null {
  const finders: Finder[] = [fuelBrand, waleName, koRecipient, honorificName, englishTo, businessName];
  for (const f of finders) {
    const hit = f(tokens, from, to, isName);
    if (hit) return hit;
  }
  return null;
}

/** "Indian Oil pump", "HP petrol pump". */
const fuelBrand: Finder = (tokens, from, to) => {
  for (let i = from; i < to; i++) {
    const brand = brandLexicon.matchAt(tokens, i);
    if (!brand) continue;
    const pump = pumpLexicon.matchAt(tokens, brand.end);
    const end = pump && pump.end <= to ? pump.end : brand.end;
    return found(tokens, i, end, 0.8, true);
  }
  return null;
};

/** "Raipur wale seth", "dhaba wale". Time words ("kal wala advance") are not people. */
const waleName: Finder = (tokens, from, to, isName) => {
  for (let i = from + 1; i < to; i++) {
    if (!SETS.wale.has(tokens[i].key)) continue;
    const prev = tokens[i - 1];
    if (prev.kind !== "word" || SETS.time.has(prev.key) || SETS.stop.has(prev.key)) continue;
    const start = prev.cap && isName(i - 1) ? leftRun(tokens, i - 1, from, isName) : i - 1;
    const next = tokens[i + 1];
    const end = next && i + 1 < to && next.kind === "word" && SETS.personNouns.has(next.key) ? i + 2 : i + 1;
    return found(tokens, start, end, 0.75, true);
  }
  return null;
};

/** "mechanic ko", "Ramesh ko" (Hindi), "Ramesh ki/ku" (Telugu). Never the driver himself. */
const koRecipient: Finder = (tokens, from, to, isName) => {
  for (let i = from + 1; i < to; i++) {
    const marker = tokens[i].key;
    const telugu = SETS.teluguTo.has(marker);
    if (!SETS.ko.has(marker) && !telugu) continue;
    const prev = tokens[i - 1];
    if (prev.kind !== "word" || SETS.notCounterparty.has(prev.key)) continue;
    if (!telugu && SETS.roles.has(prev.key)) return found(tokens, i - 1, i, 0.75, true);
    if (!isName(i - 1) || (telugu && !prev.cap)) continue;
    const start = leftRun(tokens, i - 1, from, isName);
    return found(tokens, start, i, prev.cap ? 0.7 : 0.6);
  }
  return null;
};

/** "Sharma ji", "Reddy garu". */
const honorificName: Finder = (tokens, from, to, isName) => {
  for (let i = from + 1; i < to; i++) {
    if (!SETS.honorifics.has(tokens[i].key) || !tokens[i - 1].cap || !isName(i - 1)) continue;
    return found(tokens, leftRun(tokens, i - 1, from, isName), i + 1, 0.7, true);
  }
  return null;
};

/** English "paid 500 to Ramesh". */
const englishTo: Finder = (tokens, from, to, isName) => {
  for (let i = from; i < to - 1; i++) {
    if (!SETS.englishTo.has(tokens[i].key) || !tokens[i + 1].cap || !isName(i + 1)) continue;
    return found(tokens, i + 1, rightRun(tokens, i + 1, to, isName), 0.7);
  }
  return null;
};

/** "Sharma Dhaba", "Balaji Motors". */
const businessName: Finder = (tokens, from, to, isName) => {
  for (let i = from + 1; i < to; i++) {
    if (!SETS.business.has(tokens[i].key) || !tokens[i - 1].cap || !isName(i - 1)) continue;
    return found(tokens, leftRun(tokens, i - 1, from, isName), i + 1, 0.65, true);
  }
  return null;
};

// ---------------------------------------------------------------------------
// Place
// ---------------------------------------------------------------------------

/** Where the spend happened. Markers first; a bare capitalised word is a weaker guess. */
export function findPlace(tokens: Token[], from: number, to: number, isName: NameProbe): Found | null {
  const finders: Finder[] = [beforeStrongMarker, beforeWeakMarker, afterPreposition, capitalisedWord];
  for (const f of finders) {
    const hit = f(tokens, from, to, isName);
    if (hit) return hit;
  }
  return null;
}

/** "Nagpur cross kiya", "Adilabad ke paas", "nirmal daggara" (lowercase is fine here). */
const beforeStrongMarker: Finder = (tokens, from, to, isName) => {
  for (let i = from + 1; i < to; i++) {
    if (!strongPlaceLexicon.matchAt(tokens, i) || !isName(i - 1)) continue;
    return found(tokens, leftRun(tokens, i - 1, from, isName), i, 0.85);
  }
  return null;
};

/** "Kamareddy mein", "Nizamabad lo": only trusted when the word is capitalised. */
const beforeWeakMarker: Finder = (tokens, from, to, isName) => {
  for (let i = from + 1; i < to; i++) {
    if (!SETS.weakPlaceAfter.has(tokens[i].key) || !tokens[i - 1].cap || !isName(i - 1)) continue;
    return found(tokens, leftRun(tokens, i - 1, from, isName), i, 0.8);
  }
  return null;
};

/** English "at Vijayawada godown", "near Nirmal". */
const afterPreposition: Finder = (tokens, from, to, isName) => {
  for (let i = from; i < to - 1; i++) {
    if (!SETS.placeBefore.has(tokens[i].key) || !tokens[i + 1].cap || !isName(i + 1)) continue;
    return found(tokens, i + 1, rightRun(tokens, i + 1, to, isName), 0.8);
  }
  return null;
};

/** "toll Nirmal", "11.4k diesel Kamareddy". Not the first word (sentence case). */
const capitalisedWord: Finder = (tokens, from, to, isName) => {
  for (let i = from; i < to; i++) {
    if (!tokens[i].cap || !isName(i) || isSentenceStart(tokens, i)) continue;
    return found(tokens, i, rightRun(tokens, i, to, isName), 0.6);
  }
  return null;
};
