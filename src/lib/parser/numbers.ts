// Spoken and written numbers → integers.
// Drivers mix digits ("11,400", "11.4k"), Hindi words ("gyarah hazaar chaar
// sau"), fractions ("saadhe baarah hazaar"), Telugu ("aidu vandalu") and
// English ("two thousand five hundred") in one breath, so all of them feed one
// small grammar: [fraction] count multiplier ... count.
import type { Lang } from "@/lib/types";
import { phoneticKey, tokenize, type Token } from "./tokens";

// ---------------------------------------------------------------------------
// Tables. The first spelling of each entry is the one we speak back.
// ---------------------------------------------------------------------------

/** Hindi 1–99, every number, with common romanised spellings. */
export const HINDI_NUMBERS: Record<number, readonly string[]> = {
  1: ["ek", "ekk"], 2: ["do"], 3: ["teen", "tin"], 4: ["chaar", "char", "chhar"],
  5: ["paanch", "panch", "paach"], 6: ["chhah", "chhe", "chah", "chheh"], 7: ["saat", "sat"],
  8: ["aath", "ath"], 9: ["nau"], 10: ["das", "dus"],
  11: ["gyarah", "gyara", "gyaarah", "igyarah"], 12: ["baarah", "barah", "bara", "baara"],
  13: ["terah", "tera"], 14: ["chaudah", "chauda", "chodah", "choudah"],
  15: ["pandrah", "pandra", "pundrah", "pendrah"], 16: ["solah", "sola"],
  17: ["satrah", "satra", "sattrah"], 18: ["atharah", "athara", "attharah", "athrah"],
  19: ["unnees", "unnis", "unees", "unis"], 20: ["bees", "bis"],
  21: ["ikkees", "ikkis", "ikees"], 22: ["baees", "bais", "baais"], 23: ["teis", "teyis", "taees"],
  24: ["chaubees", "chaubis", "chobis"], 25: ["pachchees", "pachees", "pachis", "pacchis"],
  26: ["chhabbees", "chhabbis", "chabbis"], 27: ["sattaees", "sattais", "satais"],
  28: ["atthaees", "atthais", "athais"], 29: ["untees", "untis", "unatees"],
  30: ["tees", "tis"], 31: ["ikattees", "iktis", "ikatis", "ekatis"], 32: ["battees", "battis", "batis"],
  33: ["taintees", "tentis", "tetis", "taintis"], 34: ["chauntees", "chautis", "chontis", "chautees"],
  35: ["paintees", "paintis", "pentis"], 36: ["chhattees", "chhattis", "chattis"],
  37: ["saintees", "saintis", "sentis"], 38: ["adtees", "artees", "adtis", "artis"],
  39: ["untaalees", "untalis", "untalees"], 40: ["chaalees", "chalis", "chaalis"],
  41: ["iktaalees", "iktalis"], 42: ["bayaalees", "bayalis", "byalis"],
  43: ["taintaalees", "taintalis", "tentalis"], 44: ["chavaalees", "chauvalis", "chawalis"],
  45: ["paintaalees", "paintalis", "pentalis"], 46: ["chhiyaalees", "chhiyalis", "chiyalis"],
  47: ["saintaalees", "saintalis", "sentalis"], 48: ["adtaalees", "artalis", "adtalis"],
  49: ["unchaas", "unchas"], 50: ["pachaas", "pachas"], 51: ["ikyaavan", "ikyavan", "ikkyavan"],
  52: ["baavan", "bavan"], 53: ["tirpan", "tirepan"], 54: ["chauvan", "chauvaan", "chovan"],
  55: ["pachpan"], 56: ["chhappan", "chappan"], 57: ["sattaavan", "sattavan"],
  58: ["atthaavan", "atthavan", "athavan"], 59: ["unsath", "unsaath"], 60: ["saath", "sath"],
  61: ["iksath", "eksath"], 62: ["baasath", "basath"], 63: ["tirsath", "tresath"],
  64: ["chausath"], 65: ["painsath", "pensath"], 66: ["chhiyaasath", "chhiyasath"],
  67: ["sadsath", "sarsath"], 68: ["adsath", "arsath"], 69: ["unhattar"], 70: ["sattar"],
  71: ["ikhattar"], 72: ["bahattar"], 73: ["tihattar"], 74: ["chauhattar"],
  75: ["pachhattar", "pachattar"], 76: ["chhihattar", "chihattar"], 77: ["satattar", "sathattar"],
  78: ["athattar"], 79: ["unaasi", "unasi"], 80: ["assi", "asi"], 81: ["ikyaasi", "ikyasi"],
  82: ["bayaasi", "bayasi"], 83: ["tiraasi", "tirasi"], 84: ["chauraasi", "chaurasi"],
  85: ["pachaasi", "pachasi"], 86: ["chhiyaasi", "chhiyasi"], 87: ["sattaasi", "sattasi"],
  88: ["atthaasi", "atthasi"], 89: ["navaasi", "navasi", "nawasi"], 90: ["nabbe", "nabbey"],
  91: ["ikyaanve", "ikyanve"], 92: ["baanve", "banve"], 93: ["tiraanve", "tiranve"],
  94: ["chauraanve", "chauranve"], 95: ["pachaanve", "pachanve"], 96: ["chhiyaanve", "chhiyanve"],
  97: ["sattaanve", "sattanve"], 98: ["atthaanve", "atthanve"], 99: ["ninyaanve", "ninyanve", "ninnyanve"],
};

/** Telugu 1–19 and the tens; 21–99 are spoken as tens + unit ("iravai aidu"). */
export const TELUGU_NUMBERS: Record<number, readonly string[]> = {
  1: ["okati", "oka", "okka"], 2: ["rendu"], 3: ["moodu", "mudu"], 4: ["naalugu", "nalugu", "naalgu"],
  5: ["aidu", "ayidu", "aydu"], 6: ["aaru"], 7: ["edu", "yedu", "eedu"], 8: ["enimidi", "yenimidi", "enmidi"],
  9: ["tommidi", "thommidi"], 10: ["padi"], 11: ["padakondu"], 12: ["pannendu"],
  13: ["padamoodu", "padamudu"], 14: ["padnaalugu", "padnalugu"], 15: ["padihenu"],
  16: ["padahaaru", "padaharu"], 17: ["padihedu"], 18: ["paddenimidi"], 19: ["pandommidi"],
  20: ["iravai", "iruvai"], 30: ["muppai", "muppay"], 40: ["nalabhai", "nalabai"],
  50: ["yabhai", "yabai", "ebhai"], 60: ["aravai"], 70: ["debbai"], 80: ["enabhai", "enabai"],
  90: ["tombhai", "tombai", "thombhai", "tonbhai"],
};

export const ENGLISH_NUMBERS: Record<number, readonly string[]> = {
  1: ["one"], 2: ["two"], 3: ["three"], 4: ["four"], 5: ["five"], 6: ["six"], 7: ["seven"],
  8: ["eight"], 9: ["nine"], 10: ["ten"], 11: ["eleven"], 12: ["twelve"], 13: ["thirteen"],
  14: ["fourteen"], 15: ["fifteen"], 16: ["sixteen"], 17: ["seventeen"], 18: ["eighteen"],
  19: ["nineteen"], 20: ["twenty"], 30: ["thirty"], 40: ["forty", "fourty"], 50: ["fifty"],
  60: ["sixty"], 70: ["seventy"], 80: ["eighty"], 90: ["ninety"],
};

const MULTIPLIERS: Record<number, readonly string[]> = {
  100: ["sau", "hundred", "hundreds", "vanda", "vandalu", "vandala", "nooru", "सौ"],
  1000: ["hazaar", "hazar", "hajar", "hajaar", "hazzar", "thousand", "thousands", "veyyi", "veyi", "velu", "vela", "हज़ार"],
  100000: ["lakh", "lakhs", "laakh", "lac", "lacs", "laksha", "lakshalu", "lakshala", "लाख"],
  10000000: ["crore", "crores", "karod", "karor", "koti", "kotlu", "kotla"],
};

/** Words that only act as multipliers right after a count or digits. */
const MULTIPLIERS_NEEDING_COUNT: Record<number, readonly string[]> = {
  100: ["so"], // "char so" (STT spelling of sau); plain "so" is English
  1000: ["k"], // "11.4 k"
};

/** saadhe = +½, sava = +¼, paune = −¼ applied to the next count; dedh/dhai stand alone. */
const FRACTIONS: Array<{ words: readonly string[]; add?: number; abs?: number }> = [
  { words: ["saadhe", "sadhe", "saade", "sade", "saarhe", "sarhe", "साढ़े"], add: 0.5 },
  { words: ["sava", "savaa", "sawa", "सवा"], add: 0.25 },
  { words: ["paune", "pone", "paone", "pauney", "पौने"], add: -0.25 },
  { words: ["dedh", "derh", "ded", "dedd", "डेढ़"], abs: 1.5 },
  { words: ["dhai", "dhaai", "dhaee", "adhai", "arhai", "dhayi", "ढाई"], abs: 2.5 },
];

/**
 * Count words that are also everyday words ("do" = do/give, "ek" = a,
 * "saath" = with, "tera" = your). They only count as numbers next to a
 * multiplier, unit, currency word or another number.
 */
const AMBIGUOUS = ["ek", "do", "tera", "sath", "bara", "oka", "padi", "one", "sat"];
/** "ke saath" / "ki saath" / "ka saath" = with. */
const POSTPOSITION_KEYS = new Set(["ke", "ki", "ka"]);

/** Currency words that mark a nearby number as money. */
export const CURRENCY_WORDS = [
  "rupaye", "rupaya", "rupay", "rupees", "rupee", "rs", "rupiya", "rupaiya", "rupayalu",
  "rupe", "inr", "रुपये", "रुपए", "रुपया", "రూపాయలు",
];

// ---------------------------------------------------------------------------
// Lookup built from the tables (keys are phonetic, see tokens.ts).
// ---------------------------------------------------------------------------

type NumberWord =
  | { kind: "count"; value: number; ambiguous: boolean }
  | { kind: "mult"; value: number; needsCount: boolean }
  | { kind: "frac"; add?: number; abs?: number };

const NUMBER_WORDS = new Map<string, NumberWord>();
/** Keys that two tables tried to claim with different meanings (a test keeps this empty). */
export const NUMBER_KEY_CLASHES: string[] = [];

function keyOf(word: string): string {
  return tokenize(word).map((t) => t.key).join(" ");
}

function addWord(word: string, meaning: NumberWord): void {
  const key = keyOf(word);
  const existing = NUMBER_WORDS.get(key);
  if (existing && JSON.stringify(existing) !== JSON.stringify(meaning)) {
    NUMBER_KEY_CLASHES.push(`${word} (${key})`);
    return;
  }
  NUMBER_WORDS.set(key, meaning);
}

const ambiguousKeys = new Set(AMBIGUOUS.map(phoneticKey));
for (const table of [HINDI_NUMBERS, TELUGU_NUMBERS, ENGLISH_NUMBERS]) {
  for (const [value, words] of Object.entries(table)) {
    for (const w of words) addWord(w, { kind: "count", value: Number(value), ambiguous: ambiguousKeys.has(keyOf(w)) });
  }
}
for (const [value, words] of Object.entries(MULTIPLIERS)) {
  for (const w of words) addWord(w, { kind: "mult", value: Number(value), needsCount: false });
}
for (const [value, words] of Object.entries(MULTIPLIERS_NEEDING_COUNT)) {
  for (const w of words) addWord(w, { kind: "mult", value: Number(value), needsCount: true });
}
for (const f of FRACTIONS) {
  for (const w of f.words) addWord(w, f.abs !== undefined ? { kind: "frac", abs: f.abs } : { kind: "frac", add: f.add });
}
const CURRENCY_KEYS = new Set(CURRENCY_WORDS.map(keyOf));

/** True when the token is any number word (count, multiplier or fraction). */
export function isNumberWord(t: Token | undefined): boolean {
  return !!t && t.kind === "word" && NUMBER_WORDS.has(t.key);
}

export function isCurrencyWord(t: Token | undefined): boolean {
  return !!t && t.kind === "word" && CURRENCY_KEYS.has(t.key);
}

// ---------------------------------------------------------------------------
// Grammar: read number phrases out of a token list.
// ---------------------------------------------------------------------------

export interface NumberSpan {
  /** Token range [start, end). */
  start: number;
  end: number;
  value: number;
  /** Largest multiplier used (1 = none); lets "12 ya 13 hazaar" scale the 12. */
  scale: number;
  /** Built from words rather than digits (slightly less certain). */
  words: boolean;
  fraction: boolean;
  /** Next to ₹ / rs / rupaye. */
  currency: boolean;
}

/** Tells the reader where a unit starts, so "12 hazaar 100 litre" stays two numbers. */
export type UnitProbe = (tokenIndex: number) => boolean;

export function findNumberSpans(tokens: Token[], isUnitAt: UnitProbe = () => false): NumberSpan[] {
  const spans: NumberSpan[] = [];
  for (let i = 0; i < tokens.length; ) {
    const span = readSpan(tokens, i, isUnitAt);
    if (span) {
      spans.push(span);
      i = span.end;
    } else i++;
  }
  return spans;
}

interface ReadState {
  total: number;
  cur: number | null;
  pendingFrac: number | null;
  lastMult: number;
  lastWasMult: boolean;
  curIsTens: boolean;
  scale: number;
  words: boolean;
  fraction: boolean;
  end: number;
}

function readSpan(tokens: Token[], start: number, isUnitAt: UnitProbe): NumberSpan | null {
  const s: ReadState = {
    total: 0, cur: null, pendingFrac: null, lastMult: Infinity, lastWasMult: false,
    curIsTens: false, scale: 1, words: false, fraction: false, end: start,
  };
  for (let j = start; j < tokens.length; j++) {
    const t = tokens[j];
    const step = t.kind === "num" ? stepDigits(s, t, j, isUnitAt) : stepWord(s, tokens, j, isUnitAt);
    if (!step) break;
  }
  if (s.end === start) return null;
  const value = Math.round((s.total + (s.cur ?? 0)) * 100) / 100;
  if (value <= 0) return null;
  const currency = tokens.slice(start, s.end).some((t) => t.currency) ||
    isCurrencyWord(tokens[s.end]) || isCurrencyWord(tokens[start - 1]);
  return { start, end: s.end, value, scale: s.scale, words: s.words, fraction: s.fraction, currency };
}

function stepDigits(s: ReadState, t: Token, j: number, isUnitAt: UnitProbe): boolean {
  if (s.cur !== null) return false; // "1500 1200" are two numbers
  let v = t.value ?? 0;
  if (s.total > 0 && (v >= s.lastMult || t.unit || isUnitAt(j + 1))) return false;
  if (s.pendingFrac !== null) {
    v += s.pendingFrac;
    s.pendingFrac = null;
    s.fraction = true;
  }
  s.cur = v;
  if (t.scaled) s.scale = Math.max(s.scale, 1000);
  s.lastWasMult = !!t.scaled;
  s.curIsTens = false;
  s.end = j + 1;
  return !t.unit; // "120l" ends the phrase
}

function stepWord(s: ReadState, tokens: Token[], j: number, isUnitAt: UnitProbe): boolean {
  const t = tokens[j];
  if (t.kind !== "word") return false;
  const w = NUMBER_WORDS.get(t.key);
  if (!w) return t.key === "and" && s.lastWasMult && isNumberWord(tokens[j + 1]); // "hundred and five"
  if (w.kind === "frac") return stepFraction(s, w, j);
  if (w.kind === "mult") return stepMultiplier(s, w, tokens, j);
  return stepCount(s, w, tokens, j, isUnitAt);
}

function stepFraction(s: ReadState, w: { add?: number; abs?: number }, j: number): boolean {
  if (s.cur !== null || s.pendingFrac !== null) return false;
  s.words = true;
  if (w.abs !== undefined) {
    s.cur = w.abs;
    s.fraction = true;
    s.lastWasMult = false;
    s.end = j + 1;
  } else s.pendingFrac = w.add ?? 0; // waits for its count
  return true;
}

function stepCount(
  s: ReadState, w: { value: number; ambiguous: boolean }, tokens: Token[], j: number, isUnitAt: UnitProbe,
): boolean {
  if (w.ambiguous && s.pendingFrac === null && !ambiguousIsNumber(tokens, j, isUnitAt)) return false;
  let v = w.value;
  if (s.pendingFrac !== null) {
    v += s.pendingFrac;
    s.pendingFrac = null;
    s.fraction = true;
  }
  if (s.cur === null) {
    if (s.total > 0 && (v >= s.lastMult || isUnitAt(j + 1))) return false;
    s.cur = v;
  } else if (canAppend(s, v)) {
    s.cur += v;
  } else return false;
  s.curIsTens = v >= 20 && v < 100 && v % 10 === 0;
  s.lastWasMult = false;
  s.words = true;
  s.end = j + 1;
  return true;
}

/** "ek sau bees" (100 + 20) and "twenty five" / "iravai aidu" (20 + 5) add up. */
function canAppend(s: ReadState, v: number): boolean {
  if (s.cur === null) return false;
  if (s.lastWasMult && s.cur % 100 === 0 && v < 100) return true;
  return s.curIsTens && s.cur % 10 === 0 && v < 10;
}

function stepMultiplier(s: ReadState, w: { value: number; needsCount: boolean }, tokens: Token[], j: number): boolean {
  if (w.needsCount && s.cur === null) return false;
  if (tokens[j].key === "k" && tokens[j - 1]?.kind !== "num") return false;
  const base = s.cur ?? (s.pendingFrac !== null ? 1 + s.pendingFrac : 1);
  if (s.cur === null && s.pendingFrac !== null) s.fraction = true;
  s.pendingFrac = null;
  if (w.value === 100) {
    if (s.cur !== null && s.cur >= 100) return false;
    s.cur = base * 100;
  } else {
    if (s.total > 0 && w.value >= s.lastMult) return false; // "hazaar lakh" is not one number
    s.total += base * w.value;
    s.cur = null;
  }
  s.lastMult = w.value;
  s.scale = Math.max(s.scale, w.value);
  s.lastWasMult = true;
  s.curIsTens = false;
  s.words = s.words || tokens[j].key !== "k";
  s.end = j + 1;
  return true;
}

/**
 * Cues are a currency word, a unit or another number word ("do sau"). Digits
 * are not a cue: a count word never joins following digits, so "bara 500"
 * is "big 500". "ke saath" is always "with", even before a number word.
 */
function ambiguousIsNumber(tokens: Token[], j: number, isUnitAt: UnitProbe): boolean {
  const next = tokens[j + 1];
  if (!next) return false;
  if (tokens[j].key === "sath" && POSTPOSITION_KEYS.has(tokens[j - 1]?.key ?? "")) return false;
  if (isCurrencyWord(next) || isUnitAt(j + 1)) return true;
  const w = next.kind === "word" ? NUMBER_WORDS.get(next.key) : undefined;
  return !!w && w.kind !== "frac";
}

// ---------------------------------------------------------------------------
// Convenience for callers and tests.
// ---------------------------------------------------------------------------

/** First number phrase in free text, or null ("gyarah hazaar chaar sau" → 11400). */
export function parseNumber(text: string): number | null {
  const spans = findNumberSpans(tokenize(text));
  return spans.length ? spans[0].value : null;
}

/** Every number phrase in free text, in order. */
export function parseNumbers(text: string): number[] {
  return findNumberSpans(tokenize(text)).map((s) => s.value);
}

// ---------------------------------------------------------------------------
// Integers → spoken words (read-back and questions).
// ---------------------------------------------------------------------------

const first = (table: Record<number, readonly string[]>, n: number) => table[n][0];

/** 12500 → "saadhe baarah hazaar", 11400 → "gyarah hazaar chaar sau". */
export function amountToHindiWords(n: number): string {
  n = Math.round(n);
  if (n <= 0) return "shunya";
  return halfForm(n) ?? hindiParts(n);
}

/** Exact halves sound natural as dedh / dhai / saadhe: 1500, 2500, 12500, 350. */
function halfForm(n: number): string | null {
  const scales: Array<[number, string, number]> = [[100000, "lakh", 10000000], [1000, "hazaar", 100000], [100, "sau", 1000]];
  for (const [unit, word, limit] of scales) {
    const half = unit / 2;
    if (n >= unit + half && n < limit && n % unit === half) {
      const whole = (n - half) / unit;
      if (whole === 1) return `dedh ${word}`;
      if (whole === 2) return `dhai ${word}`;
      if (whole < 100) return `saadhe ${first(HINDI_NUMBERS, whole)} ${word}`;
    }
  }
  return null;
}

function hindiParts(n: number): string {
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  if (crore) parts.push(`${amountToHindiWords(crore)} crore`);
  if (lakh) parts.push(`${first(HINDI_NUMBERS, lakh)} lakh`);
  if (thousand) parts.push(`${first(HINDI_NUMBERS, thousand)} hazaar`);
  if (hundred) parts.push(`${first(HINDI_NUMBERS, hundred)} sau`);
  if (rest) parts.push(first(HINDI_NUMBERS, rest));
  return parts.join(" ");
}

function teluguBelow100(n: number): string {
  if (n < 20 || n % 10 === 0) return first(TELUGU_NUMBERS, n);
  return `${first(TELUGU_NUMBERS, n - (n % 10))} ${first(TELUGU_NUMBERS, n % 10)}`;
}

/** 12500 → "pannendu vela aidu vandalu", 1000 → "veyyi". */
export function amountToTeluguWords(n: number): string {
  n = Math.round(n);
  if (n <= 0) return "sunna";
  const groups: Array<[number, string, string, string]> = [
    // [size, one, many (final), many (followed by more)]
    [10000000, "oka koti", "kotlu", "kotla"],
    [100000, "oka laksha", "lakshalu", "lakshala"],
    [1000, "veyyi", "velu", "vela"],
    [100, "vanda", "vandalu", "vandala"],
  ];
  const parts: string[] = [];
  let rest = n;
  for (const [size, one, many, manyJoined] of groups) {
    const count = Math.floor(rest / size);
    rest %= size;
    if (!count) continue;
    const countWords = count < 100 ? teluguBelow100(count) : amountToTeluguWords(count);
    parts.push(count === 1 ? one : `${countWords} ${rest ? manyJoined : many}`);
  }
  if (rest) parts.push(teluguBelow100(rest));
  return parts.join(" ");
}

/** Spoken amount in the driver's language (English drivers hear Hindi, as the app speaks Hindi). */
export function amountToWords(n: number, lang: Lang = "hi"): string {
  return lang === "te" ? amountToTeluguWords(n) : amountToHindiWords(n);
}
