// Keyword tables (Hindi, Telugu, English, common STT misspellings and a few
// native-script spellings) and the matcher that finds them in a token list.
// Every entry goes through the same tokenizer + phoneticKey as the transcript,
// so "dijal", "डीज़ल" and "Diesel" all meet on one key.
import type { Category, PaymentMode } from "@/lib/types";
import { isNumberWord, CURRENCY_WORDS } from "./numbers";
import { tokenize, type Token } from "./tokens";

type Table<V extends string> = Partial<Record<V, readonly string[]>>;

/** Strong category words: one of these is enough to name the category. */
export const CATEGORY_WORDS: Table<Category> = {
  diesel: ["diesel", "disel", "dijal", "dizel", "deezal", "dijel", "deisel", "diseal", "diesal", "dijil",
    "deejil", "dsl", "hsd", "fuel", "petrol", "डीज़ल", "डीजल", "डिजल", "డీజిల్"],
  toll: ["toll", "tole", "toll plaza", "toll gate", "tollgate", "tollplaza", "toll tax", "टोल", "టోల్"],
  driver_advance: ["advance", "advans", "adwans", "advanse", "edvans", "edvance", "adavance", "peshgi",
    "kharchi", "bhatta", "batta", "एडवांस", "అడ్వాన్స్"],
  loading_unloading: ["loading", "unloading", "load", "unload", "lodding", "hamali", "hammali", "palledari",
    "palladari", "coolie", "kuli", "mazdoori", "majdoori", "mazduri", "labour", "labor", "chadhai", "chadai",
    "utrai", "utarai", "utarwai", "लोडिंग", "अनलोडिंग", "हमाली", "హమాలీ"],
  repair: ["repair", "repairing", "puncture", "panchar", "pancher", "puncher", "panchur", "tyre", "tire", "tayar",
    "mistri", "mistry", "mechanic", "mekanik", "mechanik", "clutch", "brake", "battery", "radiator", "engine",
    "gearbox", "gear", "spring", "bearing", "welding", "service", "servicing", "oil change", "garage",
    "workshop", "spare", "spare parts", "parts", "denting", "silencer", "पंचर", "मिस्त्री", "रिपेयर", "रिपेयरिंग", "टायर", "मैकेनिक",
    "बैटरी", "టైర్", "రిపేర్", "మెకానిక్"],
  food: ["khana", "khaana", "khane", "chai", "chay", "chaay", "tea", "coffee", "kaafi", "nashta", "naashta",
    "breakfast", "lunch", "dinner", "food", "bhojan", "bhojanam", "bhojanalu", "tiffin", "tifin", "meals", "meal",
    "thali", "roti", "chai pani", "annam", "biryani", "dosa", "idli", "paratha", "samosa", "खाना", "चाय",
    "नाश्ता", "భోజనం", "టిఫిన్", "టీ", "चाय पानी"],
  police_rto: ["police", "polis", "pulis", "poolis", "challan", "chalan", "chalaan", "rto", "r t o", "checkpost",
    "check post", "jurmana", "mamool", "mamul", "havaldar", "constable", "permit", "traffic police",
    "पुलिस", "चालान", "आरटीओ", "పోలీస్", "ఆర్టీఓ"],
  parking: ["parking", "parkin", "paarking", "पार्किंग", "పార్కింగ్"],
  freight_received: ["freight", "fright", "frieght", "bhada", "bhaada", "kiraya", "kiraaya", "baadugu",
    "भाड़ा", "किराया", "फ्रेट", "ఫ్రైట్"],
  other: ["kanta", "dharam kanta", "dharamkanta", "weighbridge", "weigh bridge", "tirpal", "tarpaulin",
    "rassi", "rope"],
};

/** Weak hints: used only when no strong word is present (amber confidence). */
export const CATEGORY_HINTS: Table<Category> = {
  food: ["dhaba", "hotel"],
  diesel: ["pump", "petrol pump", "bunk", "petrol bunk", "पंप"],
  police_rto: ["naka"],
};

export const PAYMENT_WORDS: Table<PaymentMode> = {
  cash: ["cash", "kash", "kesh", "kaish", "nakad", "nakd", "nagad", "naqad", "nagadu", "hand cash", "कैश", "नकद", "క్యాష్"],
  upi: ["upi", "u p i", "gpay", "g pay", "google pay", "googlepay", "phonepe", "phone pe", "phone pay", "phonepay",
    "fone pe", "paytm", "pay tm", "bhim", "online", "scan", "qr", "gugal pe", "fon pe", "petiem", "onlain",
    // Native-script app names (Chrome hi-IN / te-IN output); they transliterate to "gugal", "fon", "petiem".
    "यूपीआई", "फोनपे", "फ़ोन पे", "फोन पे", "गूगल पे", "पेटीएम", "ऑनलाइन", "भीम",
    "ఫోన్ పే", "ఫోన్‌పే", "గూగుల్ పే", "పేటీఎం", "ఆన్‌లైన్", "యూపీఐ"],
  card: ["card", "kard", "debit card", "credit card", "atm card", "swipe", "कार्ड"],
  fastag: ["fastag", "fast tag", "fasttag", "fas tag", "फास्टैग", "ఫాస్టాగ్"],
  bank_transfer: ["bank", "account", "neft", "rtgs", "imps", "bank transfer", "transfer", "cheque", "khate",
    "बैंक", "खाते"],
  credit: ["credit", "udhaar", "udhar", "udhari", "udhaari", "baad mein dena", "baad me dena", "baad mein denge",
    "baad mein dunga", "baad mein doonga", "pay later", "appu", "उधार"],
};

/** Units we record with a quantity (the schema keeps unit as free text). */
export const UNIT_WORDS: Record<string, readonly string[]> = {
  litre: ["litre", "litres", "liter", "liters", "ltr", "ltrs", "lit", "leter", "leetar", "litar", "leetarlu", "लीटर", "లీటర్"],
  tyre: ["tyre", "tyres", "tire", "tires", "tayar", "टायर", "టైర్"],
  plate: ["plate", "plates", "प्लेट"],
};

/** Numbers followed by these are not money ("5 baje", "500 km", "2 din"). */
const NON_MONEY_UNITS = ["km", "kms", "kilometer", "kilometre", "kilometers", "kilometres", "baje", "bje", "din",
  "dino", "day", "days", "ghanta", "ghante", "hour", "hours", "hrs", "minute", "minutes", "min", "mins", "saal",
  "year", "years", "tarikh", "ton", "tons", "tonne", "quintal", "kg", "kilo", "kilos", "baar", "log", "aadmi",
  "number", "nambar", "percent", "गंटे", "बजे"];

/** Adjectives allowed between a count and its unit ("2 naye tyre"). */
const UNIT_ADJECTIVES = ["naye", "naya", "nayi", "new", "purane", "purana", "purani", "old", "extra", "kotta"];

/** Out-of-trip money: sending home, family. */
export const PERSONAL_WORDS = ["ghar", "gharwale", "ghar wale", "family", "parivar", "biwi", "wife", "patni",
  "bachche", "bacche", "bachon", "beti", "beta", "maa", "mummy", "papa", "personal", "illu", "intiki", "intlo",
  "kutumbam", "घर", "ఇంటికి"];

/** Verbs of sending money home; with a personal word they mean "not a trip spend". */
export const SEND_WORDS = ["bheja", "bheje", "bheji", "bhej", "bhejo", "sent", "send", "pampanu", "pampinchanu", "भेजे", "भेजा"];

/** Splits one utterance into spend-sized pieces. */
export const SEPARATOR_WORDS = ["aur", "and", "phir", "fir", "then", "plus", "mariyu", "inka", "tatha", "और"];
/** Links two alternative amounts ("12000 ya 12500"). */
export const ALTERNATIVE_WORDS = ["ya", "or", "athva", "leda", "या"];
/** Makes a payment mode apply to every entry ("dono cash"). */
export const SHARE_WORDS = ["dono", "donon", "both", "sab", "sabhi", "saare", "sare", "all", "दोनों"];

export const YES_WORDS = ["haan", "han", "ha", "haa", "haanji", "hanji", "ok", "okay", "okey", "okk", "theek",
  "thik", "thek", "sahi", "bilkul", "yes", "yeah", "yep", "yup", "correct", "right", "done", "confirm", "avunu",
  "avnu", "aunu", "sari", "sare", "save", "oke", "yas", "yess", "ya", "perfect", "sure", "absolutely", "chalega", "hao", "hau", "ho", "ohk", "हाँ", "ओके", "यस", "हो", "ఓకే", "ఎస్", "हां", "ठीक", "అవును", "సరే", "సరి"];
export const NO_WORDS = ["nahi", "nahin", "nai", "nhi", "nhin", "na", "naa", "no", "nope", "galat", "wrong", "kaadu", "kadu",
  "vaddu", "mat", "nako", "नहीं", "गलत", "కాదు", "వద్దు"];
/** "not 500": English puts the "no" before the wrong value, the Indian languages after it. */
export const NOT_BEFORE = ["not", "wasnt", "isnt", "instead of", "rather than"];
/** "500 ki jagah 200": the value before these words is the wrong one. */
export const INSTEAD_AFTER = ["ki jagah", "ke jagah", "ki jagha", "ke badle", "badulu", "की जगह", "के बदले", "బదులు"];
/** Orders to change what was saved. "change" alone is a repair ("clutch plate change"), so it needs an "it". */
export const EDIT_WORDS = ["change it", "change that", "change this", "change to", "change the amount", "correction", "make it", "correct it", "correct karo", "badlo", "badal do", "sudharo",
  "sudhar do", "theek karo", "thik karo", "marchu", "marchandi", "बदलो", "बदल दो", "सुधारो", "सुधार दो", "ठीक करो", "మార్చు", "మార్చండి"];
/** Words of regret: a correction when only the new value follows ("sorry, 200"), not with a whole new spend. */
export const SORRY_WORDS = ["sorry", "mistake", "galti", "actually", "porapatu", "गलती", "सॉरी", "పొరపాటు"];
/** "maine 500 bola lekin 200 tha": the driver's own words, not a price someone else asked for. */
export const I_WORDS = ["maine", "mene", "mainne", "i", "nenu", "मैंने", "నేను"];
/** "hamali 1000 bola lekin 800 diya": money that changed hands, so a spend and not a slip. */
export const GAVE_WORDS = ["diya", "diye", "di", "de", "dediya", "gave", "paid", "liya", "took", "ichanu", "ichchanu", "दिया", "दिए", "ఇచ్చాను"];
/** The only words that may stand beside a bare new value: "isko 200 karo", "amount 200 kar do". */
export const SET_WORDS = ["isko", "ise", "isme", "usko", "amount", "kar", "karo", "kardo", "do", "kijiye", "please", "chey", "cheyi", "cheyyi", "इसको", "इसे", "దీన్ని"];
/** "I said 500 but it was 200": the second value is the right one. */
export const SAID_WORDS = ["said", "told", "bola", "boli", "kaha", "likha", "cheppanu", "बोला", "कहा", "చెప్పాను"];
export const BUT_WORDS = ["but", "lekin", "magar", "kani", "लेकिन", "मगर", "కానీ"];
/** Words that can sit beside yes/no without changing it ("haan ji", "galat hai"). */
export const POLITE_WORDS = ["ji", "hai", "bhai", "sir", "sahab", "boss", "yaar", "please", "karo", "kar", "do",
  "bilkul", "ekdum", "andi", "garu", "it", "its", "that", "s", "is", "है", "जी"];
export const FILLER_WORDS = ["hmm", "hm", "umm", "um", "uh", "ah", "aa", "aaa", "err", "arre", "are", "oh", "ohh",
  "acha", "accha", "achha"];

export const CANCEL_WORDS = ["cancel", "cancil", "kancel", "cansel", "kainsil", "radd", "hatao", "hata do",
  "hata", "mitao", "mita do", "delete", "remove", "teeseyyi", "teesey", "कैंसिल", "रद्द", "हटाओ", "క్యాన్సిల్"];
/** When a cancel refers to. Values match ParseResult.target.when. */
export const WHEN_WORDS: Record<string, readonly string[]> = {
  yesterday: ["kal", "kall", "yesterday", "ninna", "कल", "నిన్న"],
  today: ["aaj", "aj", "today", "ivala", "eeroju", "ee roju", "आज", "ఈరోజు"],
  day_before_yesterday: ["parso", "parson", "monna", "परसों"],
  last: ["abhi", "abhi wala", "last", "pichla", "pichhla", "pichli", "pichhli", "pehle wala", "previous",
    "akhri", "aakhri", "latest", "abhi abhi", "पिछला"],
};

export const EXPENSE_NOUNS = ["kharcha", "kharch", "kharche", "kharchu", "kharchaa", "expense", "expenses",
  "spend", "spent", "spending", "खर्चा", "खर्च", "ఖర్చు"];
/** Negations that turn an expense noun into "no expense today". */
export const NONE_WORDS = ["nahi", "nahin", "no", "nothing", "ledu", "zero", "nil", "koi nahi", "नहीं", "లేదు"];
/** Past-tense markers in corrections: "11,000 tha". */
export const PAST_WORDS = ["tha", "thi", "the", "was", "hota", "undi", "ayindi", "था", "थी"];

/** Fuel brands: "Indian Oil pump" is who was paid, not where. */
export const FUEL_BRANDS = ["indian oil", "iocl", "ioc", "hp", "hindustan petroleum", "bharat petroleum", "bpcl",
  "reliance", "jio bp", "nayara", "essar", "shell"];
export const PUMP_WORDS = ["pump", "petrol pump", "bunk", "petrol bunk"];

/** People paid "X ko" whose role is the counterparty ("mechanic ko"). */
export const ROLE_WORDS = ["mechanic", "mistri", "mistry", "munshi", "helper", "khalasi", "cleaner", "seth", "sethji",
  "malik", "owner", "coolie", "kuli", "hamal", "dhabawala", "pumpwala", "dukandar", "dukaandar", "ustad",
  "chacha", "bhaiya", "mama"];
/** Words after "X wale" that name a person ("Raipur wale seth"). */
export const PERSON_NOUNS = [...ROLE_WORDS, "bhai", "uncle", "aadmi", "sahab", "saab", "babu", "ji", "log", "party"];
/** Never a counterparty: the driver himself, pronouns, generic "party". */
export const NOT_COUNTERPARTY = ["driver", "mujhe", "usko", "unko", "isko", "inko", "sabko", "aapko", "humko",
  "tumko", "use", "unhe", "party", "khud"];
/** Business suffixes: "Sharma Dhaba", "Balaji Motors". */
export const BUSINESS_WORDS = ["dhaba", "hotel", "garage", "motors", "workshop", "tyres", "traders", "transport",
  "store", "stores", "agency"];
/** Time words that can precede "wala" without naming anyone ("kal wala advance"). */
export const TIME_WORDS = ["kal", "aaj", "parso", "abhi", "pichla", "pehle", "upar", "niche", "ninna", "last"];

/** Place markers strong enough to trust a lowercase word before them. */
export const STRONG_PLACE_AFTER = ["cross", "kros", "ke paas", "ke pass", "ke pas", "ke aage", "ke baad",
  "ke bahar", "ke najdik", "ke nazdeek", "daggara", "crossing", "क्रॉस", "के पास"];
/** Weak place markers: only a capitalised word before them is a place. */
export const WEAK_PLACE_AFTER = ["se", "pe", "par", "lo", "mein", "me", "main"];
/** English markers before a place ("at Vijayawada"). */
export const PLACE_BEFORE = ["at", "near", "in"];

/** Generic nouns that look like places but are not ("dhaba pe", "checkpost pe"). */
export const GENERIC_NOUNS = ["dhaba", "pump", "godown", "hotel", "checkpost", "plaza", "party", "seth", "bank",
  "account", "driver", "balance", "truck", "gaadi", "gadi", "lorry", "shop", "dukaan", "charge", "amount", "bill",
  "receipt", "total", "paisa", "paise", "payment", "office", "company", "kaam",
  "malik", "owner", "rasta", "raste"];

/** Everyday Hindi / English / Telugu words: never places, names or fuzzy matches. */
export const STOPWORDS = ["ka", "ki", "ke", "ko", "se", "me", "mein", "main", "pe", "par", "ne", "hai", "hain",
  "tha", "thi", "the", "ho", "hua", "hui", "hue", "gaya", "gayi", "gaye", "kiya", "kiye", "kar", "karo",
  "karna", "karke", "kara", "karwaya", "karvaya", "karaya", "karwana", "diya", "diye", "di", "de", "dena",
  "dene", "dedo", "liya", "liye", "li", "le", "lena", "lo", "laga", "lage", "lagi", "lagaya", "mila", "mile",
  "mili", "aaya", "aya", "aayi", "aaye", "bhara", "bhari", "bhare", "bharwaya", "bharvaya", "dala", "dale",
  "dali", "dalwaya", "kata", "kaata", "kati", "kaati", "kate", "katwaya", "bheja", "bheje", "bheji", "bhej",
  "raha", "rahi", "rahe", "wala", "wale", "wali", "abhi", "aaj", "kal", "parso", "phir", "bhi", "to", "toh",
  "sab", "kuch", "koi", "nahi", "nahin", "haan", "ji", "bhai", "yaar", "sir", "theek", "thik", "accha", "acha",
  "bas", "jo", "jab", "tab", "yahan", "wahan", "idhar", "kitna", "kitne", "maine", "mene", "humne", "mujhe",
  "mera", "meri", "mere", "apna", "apne", "uska", "uske", "usne", "ye", "yeh", "wo", "woh", "is", "us", "kya",
  "kaise", "yaad", "pata", "sirf", "chal", "chala", "chali", "change", "charge", "receive", "paas", "aage",
  "baad", "pehle", "lekin", "matlab", "hoga", "hogi", "the", "a", "an", "for", "at", "to", "from", "by", "via",
  "with", "of", "on", "in", "was", "were", "are", "be", "been", "paid", "pay", "spent", "gave", "give", "got",
  "get", "received", "it", "this", "that", "my", "i", "we", "today", "near", "then", "also", "some", "naye",
  "naya", "nayi", "new", "old", "ku", "ni", "tho", "nundi", "nunchi", "kattanu", "katta", "kattesanu",
  "kottinchanu", "kottinchaa", "kottanu", "ichanu", "ichchanu", "icchanu", "ichaanu", "ichina", "ichindi",
  "ivvali", "vachindi", "vacchindi", "teesukunnanu", "chesanu", "chesina", "cheyyi", "cheyandi", "undi", "emi",
  "em", "nenu", "memu", "garu", "gaaru", "kuda", "kooda", "entha", "dabbulu", "ivala", "ninna", "gaadi",
  "kharcha", "hota"];

// ---------------------------------------------------------------------------
// Matcher
// ---------------------------------------------------------------------------

export interface Hit<V> {
  value: V;
  /** Token range [start, end). */
  start: number;
  end: number;
  /** Matched by edit distance, not exactly. */
  fuzzy: boolean;
}

function keysOf(phrase: string): string[] {
  return tokenize(phrase).filter((t) => t.kind === "word").map((t) => t.key);
}

/** Phrase table keyed by phonetic keys; matches longest phrase first. */
export class Lexicon<V> {
  private readonly phrases = new Map<string, V>();
  private readonly singles: Array<{ key: string; value: V }> = [];
  private maxLen = 1;

  constructor(entries: Array<[V, readonly string[]]>, private readonly fuzzy = false) {
    for (const [value, words] of entries) {
      for (const w of words) {
        const keys = keysOf(w);
        if (!keys.length || this.phrases.has(keys.join(" "))) continue;
        this.phrases.set(keys.join(" "), value);
        this.maxLen = Math.max(this.maxLen, keys.length);
        if (keys.length === 1) this.singles.push({ key: keys[0], value });
      }
    }
  }

  static fromTable<V extends string>(table: Table<V>, fuzzy = false): Lexicon<V> {
    return new Lexicon<V>(Object.entries(table) as Array<[V, readonly string[]]>, fuzzy);
  }

  static fromList(words: readonly string[]): Lexicon<true> {
    return new Lexicon<true>([[true, words]]);
  }

  /** Longest exact phrase at token i, then (optionally) a fuzzy single word. */
  matchAt(tokens: Token[], i: number): Hit<V> | null {
    for (let len = Math.min(this.maxLen, tokens.length - i); len >= 1; len--) {
      const slice = tokens.slice(i, i + len);
      if (slice.some((t) => t.kind !== "word")) continue;
      const value = this.phrases.get(slice.map((t) => t.key).join(" "));
      if (value !== undefined) return { value, start: i, end: i + len, fuzzy: false };
    }
    return this.fuzzy ? this.fuzzyAt(tokens[i]) : null;
  }

  /** Every match, scanning left to right without overlaps. */
  findAll(tokens: Token[]): Array<Hit<V>> {
    const hits: Array<Hit<V>> = [];
    for (let i = 0; i < tokens.length; ) {
      const hit = this.matchAt(tokens, i);
      if (hit) {
        hits.push(hit);
        i = hit.end;
      } else i++;
    }
    return hits;
  }

  /**
   * One-edit typos of long words ("deisel", "punture"). Restricted to
   * lowercase, unknown words of 5+ letters with the same first letter, so
   * names and everyday words are never bent into a category.
   */
  private fuzzyAt(t: Token): Hit<V> | null {
    if (t.kind !== "word" || t.cap || t.key.length < 5 || isKnownWord(t)) return null;
    const matches = this.singles.filter((s) => s.key.length >= 5 && s.key[0] === t.key[0] && editDistance(s.key, t.key) <= 1);
    const values = new Set(matches.map((m) => m.value));
    if (values.size !== 1) return null;
    return { value: matches[0].value, start: t.i, end: t.i + 1, fuzzy: true };
  }
}

/** Damerau-Levenshtein distance (adjacent swaps count as one edit). */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// Compiled lexicons -----------------------------------------------------------

export const categoryLexicon = Lexicon.fromTable(CATEGORY_WORDS, true);
export const categoryHintLexicon = Lexicon.fromTable(CATEGORY_HINTS);
export const paymentLexicon = Lexicon.fromTable(PAYMENT_WORDS);
export const unitLexicon = Lexicon.fromTable(UNIT_WORDS);
export const whenLexicon = Lexicon.fromTable(WHEN_WORDS);
export const brandLexicon = Lexicon.fromList(FUEL_BRANDS);
export const pumpLexicon = Lexicon.fromList(PUMP_WORDS);
export const strongPlaceLexicon = Lexicon.fromList(STRONG_PLACE_AFTER);
export const cancelLexicon = Lexicon.fromList(CANCEL_WORDS);
export const noneLexicon = Lexicon.fromList(NONE_WORDS);
export const notBeforeLexicon = Lexicon.fromList(NOT_BEFORE);
export const insteadAfterLexicon = Lexicon.fromList(INSTEAD_AFTER);
export const editLexicon = Lexicon.fromList(EDIT_WORDS);
export const sorryLexicon = Lexicon.fromList(SORRY_WORDS);
export const personalLexicon = Lexicon.fromList(PERSONAL_WORDS);

/** Single-word sets keyed by phonetic key. */
function keySet(words: readonly string[]): Set<string> {
  return new Set(words.flatMap(keysOf));
}

export const SETS = {
  nonMoney: keySet(NON_MONEY_UNITS),
  unitAdjectives: keySet(UNIT_ADJECTIVES),
  separators: keySet(SEPARATOR_WORDS),
  alternatives: keySet(ALTERNATIVE_WORDS),
  share: keySet(SHARE_WORDS),
  yes: keySet(YES_WORDS),
  no: keySet(NO_WORDS),
  polite: keySet(POLITE_WORDS),
  fillers: keySet(FILLER_WORDS),
  expense: keySet(EXPENSE_NOUNS),
  past: keySet(PAST_WORDS),
  said: keySet(SAID_WORDS),
  but: keySet(BUT_WORDS),
  me: keySet(I_WORDS),
  gave: keySet(GAVE_WORDS),
  setTo: keySet(SET_WORDS),
  currency: keySet(CURRENCY_WORDS),
  roles: keySet(ROLE_WORDS),
  personNouns: keySet(PERSON_NOUNS),
  notCounterparty: keySet(NOT_COUNTERPARTY),
  business: keySet(BUSINESS_WORDS),
  time: keySet(TIME_WORDS),
  weakPlaceAfter: keySet(WEAK_PLACE_AFTER),
  placeBefore: keySet(PLACE_BEFORE),
  generic: keySet(GENERIC_NOUNS),
  stop: keySet(STOPWORDS),
  send: keySet(SEND_WORDS),
  wale: keySet(["wale", "wala", "wali", "vaale"]),
  ko: keySet(["ko"]),
  teluguTo: keySet(["ki", "ku"]),
  honorifics: keySet(["ji", "sahab", "saab", "seth", "bhai", "bhaiya", "garu", "gaaru"]),
  englishTo: keySet(["to"]),
};

/** Any word the parser already understands (never a place, name or typo). */
export function isKnownWord(t: Token): boolean {
  const k = t.key;
  return SETS.stop.has(k) || SETS.generic.has(k) || SETS.yes.has(k) || SETS.no.has(k) || SETS.fillers.has(k) ||
    SETS.polite.has(k) || SETS.separators.has(k) || SETS.alternatives.has(k) || SETS.share.has(k) ||
    SETS.expense.has(k) || SETS.past.has(k) || SETS.currency.has(k) || SETS.nonMoney.has(k) ||
    SETS.unitAdjectives.has(k) || SETS.time.has(k) || isNumberWord(t) || phraseHasKey(k);
}

const LEXICAL_KEYS = new Set<string>(
  [CATEGORY_WORDS, CATEGORY_HINTS, PAYMENT_WORDS, UNIT_WORDS, WHEN_WORDS]
    .flatMap((table) => Object.values(table).flat() as string[])
    .concat(PERSONAL_WORDS, CANCEL_WORDS, NONE_WORDS, FUEL_BRANDS, PUMP_WORDS, STRONG_PLACE_AFTER, ROLE_WORDS)
    .flatMap(keysOf),
);

function phraseHasKey(k: string): boolean {
  return LEXICAL_KEYS.has(k);
}

/** Unit word at token i ("litre"), allowing one adjective first ("naye tyre"). */
export function unitAt(tokens: Token[], i: number): { unit: string; end: number } | null {
  const direct = unitLexicon.matchAt(tokens, i);
  if (direct) return { unit: direct.value, end: direct.end };
  if (tokens[i]?.kind === "word" && SETS.unitAdjectives.has(tokens[i].key)) {
    const after = unitLexicon.matchAt(tokens, i + 1);
    if (after) return { unit: after.value, end: after.end };
  }
  return null;
}

export function isNonMoneyUnitAt(tokens: Token[], i: number): boolean {
  const t = tokens[i];
  return !!t && t.kind === "word" && SETS.nonMoney.has(t.key);
}
