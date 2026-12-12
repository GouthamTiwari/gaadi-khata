// Devanagari / Telugu script → Latin letters.
// Chrome's hi-IN and te-IN recognisers often return native script ("डीज़ल",
// "టోల్"), while every dictionary in this parser is romanised. Converting the
// script first lets one set of tables serve both. The output only has to be
// consistent (it is matched through phoneticKey), not a perfect romanisation.

interface ScriptTable {
  consonants: Record<string, string>;
  independentVowels: Record<string, string>;
  vowelSigns: Record<string, string>;
  digits: string; // the ten digit characters, 0..9
  virama: string;
  /** Hindi drops the inherent "a" in many places ("nagpur", not "nagapura"). */
  schwaDeletion: boolean;
}

const DEVANAGARI: ScriptTable = {
  consonants: {
    क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n",
    ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n", त: "t", थ: "th", द: "d", ध: "dh", न: "n",
    प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", ळ: "l", व: "v",
    श: "sh", ष: "sh", स: "s", ह: "h",
  },
  independentVowels: {
    अ: "a", आ: "a", इ: "i", ई: "i", उ: "u", ऊ: "u", ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o",
    औ: "au", ऑ: "o", ऍ: "e",
  },
  vowelSigns: {
    "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "ृ": "ri", "े": "e", "ै": "ai",
    "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e", "ॆ": "e", "ॊ": "o",
  },
  digits: "०१२३४५६७८९",
  virama: "्",
  schwaDeletion: true,
};

const TELUGU: ScriptTable = {
  consonants: {
    క: "k", ఖ: "kh", గ: "g", ఘ: "gh", ఙ: "n", చ: "ch", ఛ: "chh", జ: "j", ఝ: "jh", ఞ: "n",
    ట: "t", ఠ: "th", డ: "d", ఢ: "dh", ణ: "n", త: "t", థ: "th", ద: "d", ధ: "dh", న: "n",
    ప: "p", ఫ: "ph", బ: "b", భ: "bh", మ: "m", య: "y", ర: "r", ఱ: "r", ల: "l", ళ: "l",
    వ: "v", శ: "sh", ష: "sh", స: "s", హ: "h",
  },
  independentVowels: {
    అ: "a", ఆ: "a", ఇ: "i", ఈ: "i", ఉ: "u", ఊ: "u", ఋ: "ru", ఎ: "e", ఏ: "e", ఐ: "ai",
    ఒ: "o", ఓ: "o", ఔ: "au",
  },
  vowelSigns: {
    "ా": "a", "ి": "i", "ీ": "i", "ు": "u", "ూ": "u", "ృ": "ru", "ె": "e", "ే": "e",
    "ై": "ai", "ొ": "o", "ో": "o", "ౌ": "au",
  },
  digits: "౦౧౨౩౪౫౬౭౮౯",
  virama: "్",
  schwaDeletion: false,
};

/**
 * Nukta letters (decomposed by NFD into base + U+093C): ज़ → z, फ़ → f.
 * ड़ / ढ़ stay "d" / "dh" as people romanise them ("bhaada", "saadhe"); "r"
 * would turn भाड़ा (freight) into "bhara" (filled).
 */
const NUKTA = "़";
const NUKTA_CONSONANTS: Record<string, string> = {
  ज: "z", फ: "f", ड: "d", ढ: "dh", क: "k", ख: "kh", ग: "g", य: "y",
};

const NASALS = new Set(["ं", "ँ", "ం", "ఁ"]); // anusvara, chandrabindu
const VISARGA = new Set(["ः", "ః"]);
const DANDA = /[।॥]/g;

/** One written syllable: a consonant (or none) plus its vowel. */
interface Unit {
  base: string; // the script character, kept so a following nukta can modify it
  consonant: string;
  /** null = inherent "a" not yet decided; "" = no vowel (virama or deleted). */
  vowel: string | null;
  tail: string; // nasal / visarga sound written after the vowel
}

const SCRIPT_CHAR = /[ऀ-ॿఀ-౿]/;

/** True when the text contains any Devanagari or Telugu character. */
function hasIndicScript(text: string): boolean {
  return SCRIPT_CHAR.test(text);
}

/** Converts Devanagari and Telugu runs to Latin; other text passes through. */
export function toLatin(text: string): string {
  if (!hasIndicScript(text)) return text;
  // Zero-width joiners sit inside Telugu words ("ఆన్‌లైన్"); they carry no sound.
  // NFD splits Telugu ై into ె + its length mark (U+0C56); join them back or
  // every "-ai" ending (యాభై = yabhai, fifty) would read as "-e".
  const decomposed = text.normalize("NFD").replace(/\u0C46\u0C56/g, "\u0C48")
    .replace(/[\u200C\u200D]/g, "").replace(DANDA, ".");
  return decomposed.replace(/[ऀ-ॿ]+/g, (w) => convertWord(w, DEVANAGARI))
    .replace(/[ఀ-౿]+/g, (w) => convertWord(w, TELUGU));
}

function convertWord(word: string, table: ScriptTable): string {
  const digitIndex = (ch: string) => table.digits.indexOf(ch);
  if ([...word].every((ch) => digitIndex(ch) >= 0)) {
    return [...word].map((ch) => String(digitIndex(ch))).join("");
  }
  const units = toUnits(word, table);
  if (table.schwaDeletion) deleteSchwas(units);
  return units.map(renderUnit).join("");
}

function toUnits(word: string, table: ScriptTable): Unit[] {
  const units: Unit[] = [];
  const last = () => units[units.length - 1];
  for (const ch of word) {
    if (table.consonants[ch]) {
      units.push({ base: ch, consonant: table.consonants[ch], vowel: null, tail: "" });
    } else if (ch === NUKTA && last() && NUKTA_CONSONANTS[last().base]) {
      last().consonant = NUKTA_CONSONANTS[last().base];
    } else if (table.vowelSigns[ch] !== undefined && last()) {
      last().vowel = table.vowelSigns[ch];
    } else if (ch === table.virama && last()) {
      last().vowel = "";
    } else if (table.independentVowels[ch] !== undefined) {
      units.push({ base: ch, consonant: "", vowel: table.independentVowels[ch], tail: "" });
    } else if (NASALS.has(ch) && last()) {
      last().tail += "n";
    } else if (VISARGA.has(ch) && last()) {
      last().tail += "h";
    } else if (table.digits.includes(ch)) {
      units.push({ base: ch, consonant: String(table.digits.indexOf(ch)), vowel: "", tail: "" });
    }
  }
  return units;
}

/**
 * Hindi schwa deletion, simplified: drop the final inherent "a", then scan
 * right to left and drop an inherent "a" that sits between a vowel and a
 * consonant that is itself followed by a vowel ("naagapura" → "nagpur").
 */
function deleteSchwas(units: Unit[]): void {
  const last = units[units.length - 1];
  if (units.length > 1 && last.consonant !== "" && last.vowel === null && !last.tail) last.vowel = "";
  for (let i = units.length - 2; i >= 1; i--) {
    const unit = units[i];
    if (unit.vowel !== null || unit.consonant === "" || unit.tail) continue;
    const prevHasVowel = units[i - 1].vowel !== "";
    const next = units[i + 1];
    const nextHasVowel = next.consonant !== "" && next.vowel !== "";
    if (prevHasVowel && nextHasVowel) unit.vowel = "";
  }
}

function renderUnit(u: Unit): string {
  const vowel = u.vowel === null ? "a" : u.vowel;
  return u.consonant + vowel + u.tail;
}
