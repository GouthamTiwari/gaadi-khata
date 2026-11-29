// Numbers as the voice should say them (docs/V2_CONTRACT.md §2).
//
// Decision (Task 19): Hindi and Telugu amounts are written as native-script
// WORDS ("ग्यारह हज़ार चार सौ", "పదకొండు వేల నాలుగు వందల"). Words sound the
// same on every engine: browser voices and ElevenLabs alike, with no reliance
// on each engine's number normalisation, and they keep the natural "साढ़े
// बारह हज़ार" forms the app already used. The other eight languages get
// Indian-grouped digits ("11,400") followed by the rupee word, and the voice
// reads the number in its own language.
//
// Vehicle numbers and codes are never read as amounts: see plate.ts.
import type { AppLang } from "@/lib/langs";
import { lexicon } from "./lexicon";

const inGrouping = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** 150000 → "1,50,000" (Indian grouping, no currency sign). */
export function indianDigits(n: number): string {
  return inGrouping.format(Math.round(n));
}

// ---------------------------------------------------------------------------
// Hindi (Devanagari)
// ---------------------------------------------------------------------------

/** Hindi 1–99: every number has its own word, so this is a full table. */
export const HINDI_WORDS: readonly string[] = [
  "शून्य", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ",
  "दस", "ग्यारह", "बारह", "तेरह", "चौदह", "पंद्रह", "सोलह", "सत्रह", "अठारह", "उन्नीस",
  "बीस", "इक्कीस", "बाईस", "तेईस", "चौबीस", "पच्चीस", "छब्बीस", "सत्ताईस", "अट्ठाईस", "उनतीस",
  "तीस", "इकतीस", "बत्तीस", "तैंतीस", "चौंतीस", "पैंतीस", "छत्तीस", "सैंतीस", "अड़तीस", "उनतालीस",
  "चालीस", "इकतालीस", "बयालीस", "तैंतालीस", "चवालीस", "पैंतालीस", "छियालीस", "सैंतालीस", "अड़तालीस", "उनचास",
  "पचास", "इक्यावन", "बावन", "तिरपन", "चौवन", "पचपन", "छप्पन", "सत्तावन", "अट्ठावन", "उनसठ",
  "साठ", "इकसठ", "बासठ", "तिरसठ", "चौंसठ", "पैंसठ", "छियासठ", "सड़सठ", "अड़सठ", "उनहत्तर",
  "सत्तर", "इकहत्तर", "बहत्तर", "तिहत्तर", "चौहत्तर", "पचहत्तर", "छिहत्तर", "सतहत्तर", "अठहत्तर", "उन्यासी",
  "अस्सी", "इक्यासी", "बयासी", "तिरासी", "चौरासी", "पचासी", "छियासी", "सत्तासी", "अट्ठासी", "नवासी",
  "नब्बे", "इक्यानवे", "बानवे", "तिरानवे", "चौरानवे", "पचानवे", "छियानवे", "सत्तानवे", "अट्ठानवे", "निन्यानवे",
];

/** 11400 → "ग्यारह हज़ार चार सौ", 12500 → "साढ़े बारह हज़ार", 1500 → "डेढ़ हज़ार". */
export function hindiWords(n: number): string {
  n = Math.round(n);
  if (n <= 0) return HINDI_WORDS[0];
  return hindiHalf(n) ?? hindiParts(n);
}

/** Exact halves sound natural as डेढ़ / ढाई / साढ़े (same rule as the parser's romanised words). */
function hindiHalf(n: number): string | null {
  const scales: Array<[number, string, number]> = [[100000, "लाख", 10000000], [1000, "हज़ार", 100000], [100, "सौ", 1000]];
  for (const [unit, word, limit] of scales) {
    const half = unit / 2;
    if (n >= unit + half && n < limit && n % unit === half) {
      const whole = (n - half) / unit;
      if (whole === 1) return `डेढ़ ${word}`;
      if (whole === 2) return `ढाई ${word}`;
      if (whole < 100) return `साढ़े ${HINDI_WORDS[whole]} ${word}`;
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
  if (crore) parts.push(`${hindiWords(crore)} करोड़`);
  if (lakh) parts.push(`${HINDI_WORDS[lakh]} लाख`);
  if (thousand) parts.push(`${HINDI_WORDS[thousand]} हज़ार`);
  if (hundred) parts.push(`${HINDI_WORDS[hundred]} सौ`);
  if (rest) parts.push(HINDI_WORDS[rest]);
  return parts.join(" ");
}

// ---------------------------------------------------------------------------
// Telugu (Telugu script)
// ---------------------------------------------------------------------------

const TELUGU_UNITS: readonly string[] = [
  "సున్నా", "ఒకటి", "రెండు", "మూడు", "నాలుగు", "ఐదు", "ఆరు", "ఏడు", "ఎనిమిది", "తొమ్మిది",
  "పది", "పదకొండు", "పన్నెండు", "పదమూడు", "పద్నాలుగు", "పదిహేను", "పదహారు", "పదిహేడు", "పద్దెనిమిది", "పందొమ్మిది",
];
const TELUGU_TENS: Record<number, string> = {
  20: "ఇరవై", 30: "ముప్పై", 40: "నలభై", 50: "యాభై", 60: "అరవై", 70: "డెబ్బై", 80: "ఎనభై", 90: "తొంభై",
};

function teluguBelow100(n: number): string {
  if (n < 20) return TELUGU_UNITS[n];
  const tens = n - (n % 10);
  return n % 10 ? `${TELUGU_TENS[tens]} ${TELUGU_UNITS[n % 10]}` : TELUGU_TENS[tens];
}

/**
 * 11400 → "పదకొండు వేల నాలుగు వందలు"; with `beforeNoun` the last group takes
 * the joining form used before "రూపాయలు": "పదకొండు వేల నాలుగు వందల రూపాయలు".
 */
export function teluguWords(n: number, beforeNoun = false): string {
  n = Math.round(n);
  if (n <= 0) return TELUGU_UNITS[0];
  // [size, exactly one, many (last word), many (followed by more or a noun)]
  const groups: Array<[number, string, string, string]> = [
    [10000000, "ఒక కోటి", "కోట్లు", "కోట్ల"],
    [100000, "ఒక లక్ష", "లక్షలు", "లక్షల"],
    [1000, "వెయ్యి", "వేలు", "వేల"],
    [100, "వంద", "వందలు", "వందల"],
  ];
  const parts: string[] = [];
  let rest = n;
  for (const [size, one, many, joined] of groups) {
    const count = Math.floor(rest / size);
    rest %= size;
    if (!count) continue;
    const countWords = count < 100 ? teluguBelow100(count) : teluguWords(count);
    parts.push(count === 1 ? one : `${countWords} ${rest || beforeNoun ? joined : many}`);
  }
  if (rest) parts.push(teluguBelow100(rest));
  return parts.join(" ");
}

// ---------------------------------------------------------------------------
// Per language
// ---------------------------------------------------------------------------

/** Languages whose amounts are spoken as words rather than digits. */
export const WORD_AMOUNT_LANGS: readonly AppLang[] = ["hi", "te"];

/** A number on its own ("बारह हज़ार", "12,000"), e.g. for "A or B?". */
export function spokenNumber(n: number, lang: AppLang): string {
  if (lang === "hi") return hindiWords(n);
  if (lang === "te") return teluguWords(n);
  return indianDigits(n);
}

/** An amount with the rupee word: "ग्यारह हज़ार चार सौ रुपये", "11,400 টাকা", "1 rupee". */
export function spokenAmount(n: number, lang: AppLang): string {
  const lex = lexicon(lang);
  const word = Math.round(n) === 1 && lex.rupeeOne ? lex.rupeeOne : lex.rupees;
  if (lang === "te") return `${teluguWords(n, true)} ${word}`;
  return `${spokenNumber(n, lang)} ${word}`;
}

const BENGALI_COUNTS = ["", "একটা", "দুটো", "তিনটে", "চারটে", "পাঁচটা", "ছটা", "সাতটা", "আটটা", "নটা", "দশটা"];

/**
 * A small count before a noun ("दो", "రెండు", "দুটো", "2"). One is always the
 * language's own word, so "1 entry" is never read as a bare digit.
 */
export function spokenCount(n: number, lang: AppLang): string {
  if (n === 1) return lexicon(lang).one;
  if (lang === "hi") return hindiWords(n);
  if (lang === "te") return teluguWords(n);
  if (lang === "bn" && n > 0 && n < BENGALI_COUNTS.length) return BENGALI_COUNTS[n];
  if (lang === "en" && n > 0 && n < 10) return lexicon("en").digits[n];
  return indianDigits(n);
}
