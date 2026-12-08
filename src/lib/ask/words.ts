// The words an owner uses when asking about the ledger, in the ten app
// languages, and a matcher that finds them in a question. Everything is compared
// by sound: each script is first written in Latin letters, so "खर्चा", "kharcha"
// and "kharchaa" meet on one key (the same idea as the driver's parser).

import { categoryLexicon, editDistance, paymentLexicon, EXPENSE_NOUNS } from "@/lib/parser/keywords";
import { CITIES } from "@/lib/geo";
import { isNumberWord } from "@/lib/parser/numbers";
import { tokenize, type Token } from "@/lib/parser/tokens";
import { CATEGORIES, type Category, type DocKind, type PaymentMode } from "@/lib/types";
import { LEXICON } from "@/lib/voice/lexicon";

export type Concept =
  | "today"
  | "yesterday"
  | "week"
  | "month"
  | "last"
  | "cash"
  | "left"
  | "have"
  | "earning"
  | "mileage"
  | "check"
  | "where"
  | "spend"
  | "paid"
  | "received"
  | "papers"
  /** A time we have no answer for: "this year", "parso", "in November", "on this trip". */
  | "otherTime"
  /** Things the ledger does not know, or that turn a question around ("except diesel"). */
  | "cannot";

const WORDS: Record<Concept, readonly string[]> = {
  today: ["today", "todays", "aaj", "aajka", "eeroju", "ee roju", "ivala", "nedu", "आज", "आजचा", "आजचे", "आजची", "ఈరోజు", "ఈ రోజు", "ఇవాళ", "আজ", "আজকে", "আজকের",
    "இன்று", "இன்னைக்கு", "આજે", "આજનો", "آج", "ಇಂದು", "ಇವತ್ತು", "ഇന്ന്"],
  yesterday: ["yesterday", "yesterdays", "kal", "ninna", "कल", "काल", "నిన్న", "গতকাল", "গতকালের", "நேற்று", "ગઈકાલે", "કાલે", "کل", "ನಿನ್ನೆ", "ഇന്നലെ"],
  week: ["week", "weeks", "weekly", "hafta", "hafte", "saptah", "vaaram", "seven days", "7 days", "saat din", "हफ्ता", "हफ्ते", "हफ़्ते", "सप्ताह", "आठवडा",
    "आठवड्यात", "आठवड्याचा", "వారం", "వారంలో", "সপ্তাহ", "সপ্তাহে", "வாரம்", "வாரத்தில்", "અઠવાડિયું", "અઠવાડિયે", "અઠવાડિયામાં", "ہفتہ", "ہفتے",
    "ವಾರ", "ವಾರದಲ್ಲಿ", "ആഴ്ച", "ആഴ്ചയിൽ"],
  month: ["month", "months", "monthly", "mahina", "mahine", "nela", "nelalo", "महीना", "महीने", "महिना", "महिन्यात", "महिन्याचा", "నెల", "నెలలో", "মাস", "মাসে",
    "মাসের", "மாதம்", "மாதத்தில்", "மாசம்", "મહિનો", "મહિને", "મહિનામાં", "مہینہ", "مہینے", "ತಿಂಗಳು", "ತಿಂಗಳಲ್ಲಿ", "മാസം", "മാസത്തിൽ"],
  // Only counts right before "week" or "month".
  last: ["last", "previous", "pichla", "pichle", "pichhle", "pichli", "gata", "poyina", "पिछला", "पिछले", "मागील", "मागच्या", "गेल्या", "గత", "పోయిన", "গত",
    "கடந்த", "போன", "ગયા", "છેલ્લા", "پچھلا", "پچھلے", "گزشتہ", "ಕಳೆದ", "ಹೋದ", "കഴിഞ്ഞ"],
  cash: ["cash", "kash", "kaish", "nakad", "nagad", "कैश", "नकद", "रोख", "క్యాష్", "నగదు", "নগদ", "ক্যাশ", "ரொக்கம்", "கேஷ்", "રોકડા", "રોકડ", "કેશ", "نقد", "کیش",
    "ನಗದು", "ಕ್ಯಾಶ್", "ക്യാഷ്"],
  // Weaker than "left": "how much does Raju have", but not "how much have we paid".
  have: ["have"],
  left: ["left", "remaining", "balance", "in hand", "is with", "owe", "owes", "owed", "dena hai", "dena", "denge", "lena hai", "lena", "wapas", "ivvali", "bacha", "bache", "bachi", "baki", "baaki", "ke paas", "ke pass", "paas", "daggara", "migilindi", "advance",
    "देना", "देने", "लेना", "वापस", "ఇవ్వాలి", "बचा", "बचे", "बाकी", "बाक़ी", "के पास", "शिल्लक", "जवळ", "एडवांस", "ॲडव्हान्स", "దగ్గర", "మిగిలింది", "మిగిలిన", "అడ్వాన్స్", "কাছে", "বাকি", "অ্যাডভান্স",
    "மீதி", "கையில்", "அட்வான்ஸ்", "પાસે", "બાકી", "એડવાન્સ", "پاس", "باقی", "بچا", "بچے", "ایڈوانس", "ಬಳಿ", "ಉಳಿದ", "ಬಾಕಿ", "ಅಡ್ವಾನ್ಸ್", "കയ്യിൽ", "ബാക്കി",
    "അഡ്വാൻസ്"],
  earning: ["make", "made", "earning", "earnings", "earned", "earn", "profit", "profits", "income", "loss", "kamai", "kamaai", "kamaya", "kamayi", "munafa", "fayda", "faayda",
    "nuksan", "nuksaan", "ghata", "labham", "laabham", "nashtam", "sampadana", "कमाई", "कमाया", "मुनाफा", "मुनाफ़ा", "फायदा", "नुकसान", "घाटा", "नफा", "तोटा",
    "లాభం", "నష్టం", "సంపాదన", "লাভ", "লোকসান", "আয়", "லாபம்", "நஷ்டம்", "வருமானம்", "નફો", "નુકસાન", "કમાણી", "کمائی", "کمایا", "منافع", "نقصان",
    "ಲಾಭ", "ನಷ್ಟ", "ಗಳಿಕೆ", "ലാഭം", "നഷ്ടം", "വരുമാനം"],
  mileage: ["mileage", "milage", "maileage", "average", "avrage", "kmpl", "per litre", "per liter", "माइलेज", "एवरेज", "मायलेज", "मैलेज", "మైలేజ్", "మైలేజీ",
    "মাইলেজ", "மைலேஜ்", "માઇલેજ", "એવરેજ", "مائلیج", "ایوریج", "ಮೈಲೇಜ್", "മൈലേജ്"],
  check: ["check", "flag", "flags", "flagged", "problem", "problems", "wrong", "suspicious", "doubt", "attention", "gadbad", "gadbadi", "shak", "chori", "tappu",
    "samasya", "चेक", "गड़बड़", "गड़बड़ी", "गडबड", "समस्या", "शक", "चोरी", "तपासा", "तपासायची", "చెక్", "తప్పు", "సమస్య", "চেক", "সমস্যা", "গোলমাল", "செக்",
    "சந்தேகம்", "பிரச்சனை", "ચેક", "ગરબડ", "ગડબડ", "چیک", "گڑبڑ", "مسئلہ", "ಚೆಕ್", "ಸಮಸ್ಯೆ", "ചെക്ക്", "പ്രശ്നം"],
  where: ["where", "location", "reached", "kahan", "kaha", "kidhar", "ekkada", "pahuncha", "pahunchi", "कहाँ", "कहां", "किधर", "पहुँचा", "पहुंची", "कुठे", "ఎక్కడ",
    "কোথায়", "எங்கே", "எங்க", "ક્યાં", "کہاں", "کدھر", "ಎಲ್ಲಿ", "ಎಲ್ಲಿದೆ", "എവിടെ"],
  spend: [...EXPENSE_NOUNS, "cost", "costs", "खर्चे", "খরচ", "செலவு", "ખર્ચ", "ખર્ચો", "خرچ", "خرچہ", "کل خرچ", "ಖರ್ಚು", "ವೆಚ್ಚ", "ചെലവ്", "ചിലവ്"],
  paid: ["total", "paid", "pay", "use", "used", "hisaab", "hisab", "account", "laga", "lage", "lagi", "diya", "diye", "udaya", "bhara", "ayyindi", "lekka",
    "हिसाब", "हिशोब", "कुल", "लगा", "लगे", "लगी", "दिया", "दिए", "एकूण", "लागले", "లెక్క", "మొత్తం", "అయ్యింది", "হিসাব", "মোট", "লাগল", "கணக்கு", "மொத்தம்", "ஆனது", "હિસાબ", "કુલ",
    "حساب", "لگا", "ಲೆಕ್ಕ", "ಒಟ್ಟು", "കണക്ക്", "ആകെ"],
  received: ["received", "receive", "mila", "mile", "aaya", "aaye", "vachindi", "मिला", "मिले", "आया", "మిలింది", "వచ్చింది", "মিলল", "পেলাম", "வந்தது", "મળ્યું", "મળ્યા", "ملا", "ملے",
    "ಬಂತು", "ಬಂದಿದೆ", "കിട്ടി"],
  otherTime: ["year", "years", "yearly", "saal", "varsh", "quarter", "parso", "parson", "monna", "day before yesterday", "tomorrow", "next", "ever", "since", "so far", "ab tak", "abhi tak", "aaj tak", "till today", "until today", "आज तक",
    "trip", "trips", "chakkar", "phera", "january", "february", "march", "april", "june", "july", "august", "september", "october", "november", "december", "janvari", "farvari",
    "julai", "agast", "sitambar", "aktubar", "navambar", "disambar", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "somvar", "mangalvar", "budhvar",
    "guruvar", "shukravar", "shanivar", "ravivar", "itvar", "साल", "वर्ष", "वर्षी", "परसों", "परवा", "अब तक", "अभी तक", "ट्रिप", "चक्कर", "फेरा", "जनवरी", "फरवरी", "मार्च", "अप्रैल", "जून", "जुलाई",
    "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार", "रविवार", "సంవత్సరం", "ఏడాది", "మొన్న", "ట్రిప్", "ట్రిప్‌లో", "జనవరి", "ఫిబ్రవరి",
    "మార్చి", "ఏప్రిల్", "జూన్", "జూలై", "ఆగస్టు", "సెప్టెంబర్", "అక్టోబర్", "నవంబర్", "డిసెంబర్", "বছর", "বছরে", "পরশু", "ট্রিপ", "ট্রিপে", "வருடம்", "ஆண்டு", "முன்தினம்", "ட்ரிப்", "વર્ષ", "વર્ષે",
    "પરમદિવસે", "ટ્રિપ", "سال", "پرسوں", "ٹرپ", "ವರ್ಷ", "ಮೊನ್ನೆ", "ಟ್ರಿಪ್", "വർഷം", "മിനിഞ്ഞാന്ന്", "ട്രിപ്പ്"],
  cannot: ["except", "excluding", "without", "other than", "apart from", "instead", "compare", "compared", "chhod", "chhodkar", "chodke", "chhodke", "chhod ke", "alawa", "alava", "bina", "tappa",
    "kakunda", "phone", "number", "address", "salary", "customer", "customers", "client", "party", "weather", "छोड़", "छोड़कर", "छोड़के", "अलावा", "बिना", "सोडून", "वगळता", "शिवाय", "फ़ोन", "फोन", "नंबर", "पार्टी",
    "तनख्वाह", "తప్ప", "కాకుండా", "మినహా", "ఫోన్", "నంబర్", "ছাড়া", "ফোন", "தவிர", "போன்", "સિવાય", "વગર", "ફોન", "علاوہ", "چھوڑ", "بغیر", "فون", "ಬಿಟ್ಟು", "ಹೊರತುಪಡಿಸಿ", "ಫೋನ್", "ഒഴികെ", "ഫോൺ"],
  papers: ["papers", "paper", "documents", "kagaz", "kaagaz", "कागज़", "कागज", "कागदपत्रे", "కాగితాలు", "কাগজ", "ஆவணங்கள்", "કાગળ", "کاغذ", "کاغذات", "ಕಾಗದಪತ್ರ", "രേഖകൾ"],
};
const DOC_WORDS: Record<DocKind, readonly string[]> = {
  insurance: ["insurance", "insurence", "bima", "beema", "बीमा", "इंश्योरेंस", "इन्शुरन्स", "विमा", "ఇన్సూరెన్స్", "బీమా", "বীমা", "ইন্স্যুরেন্স", "இன்சூரன்ஸ்", "காப்பீடு", "વીમો",
    "ઇન્સ્યોરન્સ", "بیمہ", "انشورنس", "ವಿಮೆ", "ಇನ್ಶೂರೆನ್ಸ್", "ഇൻഷുറൻസ്"],
  fitness: ["fitness", "फिटनेस", "फ़िटनेस", "ఫిట్‌నెస్", "ফিটনেস", "ஃபிட்னஸ்", "ફિટનેસ", "فٹنس", "ಫಿಟ್ನೆಸ್", "ಫಿಟ್‌ನೆಸ್", "ഫിറ്റ്നസ്"],
  permit: ["permit", "परमिट", "పర్మిట్", "পারমিট", "பர்மிட்", "પરમિટ", "پرمٹ", "ಪರ್ಮಿಟ್", "പെർമിറ്റ്"],
  puc: ["puc", "p u c", "pollution", "प्रदूषण", "पीयूसी", "పీయూసీ", "পিইউসি", "பியூசி", "પીયુસી", "پی یو سی", "ಪಿಯುಸಿ", "പിയുസി"],
};


// ---------------------------------------------------------------------------
// Every script → something the parser's tokeniser can read
// ---------------------------------------------------------------------------

/** Arabic-script letters of Urdu by sound. Short vowels are not written, so none appear. */
const URDU: Record<string, string> = {
  "ا": "a", "آ": "a", "ب": "b", "پ": "p", "ت": "t", "ٹ": "t", "ث": "s", "ج": "j", "چ": "ch", "ح": "h", "خ": "kh", "د": "d", "ڈ": "d", "ذ": "z",
  "ر": "r", "ڑ": "d", "ز": "z", "ژ": "z", "س": "s", "ش": "sh", "ص": "s", "ض": "z", "ط": "t", "ظ": "z", "ع": "a", "غ": "g", "ف": "f", "ق": "k",
  "ک": "k", "ك": "k", "گ": "g", "ل": "l", "م": "m", "ن": "n", "ں": "n", "و": "o", "ؤ": "o", "ہ": "h", "ه": "h", "ھ": "h", "ۂ": "h", "ۃ": "h",
  "ی": "i", "ي": "i", "ئ": "i", "ے": "e", "ۓ": "e", "،": ",", "۔": ".", "؟": "?",
};
/** Malayalam letters for a consonant with no vowel; their own block has no twin in Devanagari. */
const CHILLU: Record<string, string> = { "ൺ": "ണ്", "ൻ": "ന്", "ർ": "ര്", "ൽ": "ല്", "ൾ": "ള്", "ൿ": "ക്" };

/**
 * The Indic blocks of Unicode are laid out alike, so a Bengali, Gujarati, Tamil,
 * Kannada or Malayalam letter has its Devanagari twin at a fixed distance, and
 * the parser already writes Devanagari (and Telugu) in Latin letters.
 */
export function readable(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[ൺൻർൽൾൿ]/g, (ch) => CHILLU[ch])
    .replace(/ৎ/g, "ত্")
    .replace(/[ঀ-௿ಀ-ൿ]/g, (ch) => String.fromCharCode(0x0900 + (ch.charCodeAt(0) & 0x7f)))
    .normalize("NFC")
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) & 0xf))
    .replace(/[؀-ۿ]/g, (ch) => URDU[ch] ?? "");
}

/**
 * Which script a word was written in. Sounds are compared across scripts only
 * where people really mix them: Hindi and Telugu in Latin letters. Without this,
 * Malayalam "ഇന്ന്" (today) would also be the English word "in".
 */
const scriptOf = (word: string): string => {
  const ch = /\p{L}/u.exec(word)?.[0] ?? "";
  const block = ch.codePointAt(0)! >> 7;
  if (ch === "" || block < 5) return "latin";
  return block === 0x900 >> 7 ? "deva" : block === 0xc00 >> 7 ? "telu" : `other${block}`;
};
const MIXED: ReadonlySet<string> = new Set(["latin", "deva", "telu"]);
const comparable = (phrase: string, word: string) =>
  phrase === word || (phrase === "latin" && MIXED.has(word)) || (word === "latin" && MIXED.has(phrase));

export interface Word extends Token {
  script: string;
}

export function questionTokens(text: string): Word[] {
  const words: Word[] = [];
  for (const part of text.split(/\s+/)) {
    for (const t of tokenize(readable(part))) words.push({ ...t, i: words.length, script: scriptOf(part) });
  }
  return words;
}

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

/** Phrases (as key lists) → what they mean, longest first. */
interface Phrase<V> {
  value: V;
  keys: string[];
  script: string;
}
function table<V>(rows: Iterable<[V, readonly string[]]>): Phrase<V>[] {
  const out: Phrase<V>[] = [];
  for (const [value, words] of rows) {
    for (const w of words) out.push({ value, keys: questionTokens(w).map((t) => t.key), script: scriptOf(w) });
  }
  return out.filter((r) => r.keys.length > 0 && r.keys.join("").length > 1).sort((a, b) => b.keys.length - a.keys.length);
}

const CONCEPTS = table(Object.entries(WORDS) as [Concept, readonly string[]][]);
const DOCS = table(Object.entries(DOC_WORDS) as [DocKind, readonly string[]][]);
/** Category and payment names in every language, next to the parser's own (Hindi, Telugu, English) lists. */
const CATEGORY_NAMES = table(CATEGORIES.map((c): [Category, string[]] => [c, Object.values(LEXICON).map((l) => l.categories[c])]));
const PAYMENT_NAMES = table(
  (["upi", "card", "fastag", "bank_transfer", "credit"] as const).map((p): [PaymentMode, string[]] => [
    p,
    Object.values(LEXICON).map((l) => l.payments[p]),
  ]),
);

/** Word endings ("-ில்", "-కి", "-ന്റെ") stick to the noun in the southern languages. */
const MAX_ENDING = 5;
const MIN_STEM = 5;

function findIn<V>(rows: Phrase<V>[], tokens: Word[], i: number): { value: V; length: number } | null {
  const { key, script } = tokens[i];
  for (const r of rows) {
    if (comparable(r.script, script) && r.keys.every((k, j) => tokens[i + j]?.key === k)) return { value: r.value, length: r.keys.length };
  }
  if (script === "latin") return null;
  const stem = rows.find(
    (r) => r.script === script && r.keys.length === 1 && r.keys[0].length >= MIN_STEM && key.startsWith(r.keys[0]) && key.length - r.keys[0].length <= MAX_ENDING,
  );
  return stem ? { value: stem.value, length: 1 } : null;
}

/** Polite and everyday words that sound like something else: "bata do" (tell me) is not "batta" (allowance). */
const IGNORED = new Set(
  ["bata", "batao", "batana", "bataiye", "bataye", "batado", "bolo", "boliye", "sunao", "dikhao", "cheppu", "cheppandi", "show", "give", "please", "do", "the", "of", "and"]
    .flatMap((w) => questionTokens(w).map((t) => t.key)),
);

export interface QuestionWords {
  tokens: Word[];
  /** Concepts with the position of their first word. */
  concepts: Map<Concept, number>;
  /** Every category named; a question can only be about one. */
  categories: Category[];
  payments: PaymentMode[];
  doc: DocKind | null;
  /** Words with a known meaning: never read as a name unless they are exactly one. */
  used: Set<number>;
}

export function readWords(text: string): QuestionWords {
  const tokens = questionTokens(text);
  const concepts = new Map<Concept, number>();
  const used = new Set<number>();
  const categories = new Set<Category>();
  const payments = new Set<PaymentMode>();
  let doc: DocKind | null = null;
  for (let i = 0; i < tokens.length; ) {
    const token = tokens[i];
    if (token.kind === "sep" || IGNORED.has(token.key)) {
      if (token.kind === "word") used.add(i);
      i += 1;
      continue;
    }
    const paper = findIn(DOCS, tokens, i);
    const concept = paper ? { value: "papers" as const, length: paper.length } : findIn(CONCEPTS, tokens, i);
    // The parser's own lists hold Hindi, Telugu and English. Its guesses at typos are left out:
    // a driver confirms what was understood, but nobody confirms a question.
    const mixed = MIXED.has(token.script);
    const spoken = mixed ? categoryLexicon.matchAt(tokens, i) : null;
    const category =
      spoken && !spoken.fuzzy
        ? { value: spoken.value, length: spoken.end - spoken.start }
        : // "तेल" (oil) is diesel to a trucker, but only in Hindi letters: it sounds like English "tell".
          token.script === "deva" && token.key === "tel"
          ? { value: "diesel" as const, length: 1 }
          : findIn(CATEGORY_NAMES, tokens, i);
    const paid = mixed ? paymentLexicon.matchAt(tokens, i) : null;
    const payment = paid && !paid.fuzzy ? { value: paid.value, length: paid.end - paid.start } : findIn(PAYMENT_NAMES, tokens, i);
    // "check post" is the police, "check" alone is not: the longer phrase wins.
    const length = Math.max(concept?.length ?? 0, category?.length ?? 0, payment?.length ?? 0);
    if (length === 0) {
      i += 1;
      continue;
    }
    if (concept?.length === length) {
      if (!concepts.has(concept.value)) concepts.set(concept.value, i);
      doc ??= paper?.value ?? null;
    } else if (category?.length === length) categories.add(category.value);
    else if (payment) payments.add(payment.value);
    for (let j = 0; j < length; j++) used.add(i + j);
    i += length;
  }
  return { tokens, concepts, categories: [...categories], payments: [...payments], doc, used };
}

// ---------------------------------------------------------------------------
// Names (trucks and drivers)
// ---------------------------------------------------------------------------

/**
 * A name without its vowels and with look-alike sounds folded together, because
 * scripts and speech engines disagree on those: Lakshmi, Laxmi, லட்சுமி.
 */
const fold = (key: string) =>
  key.replace(/x/g, "ks").replace(/[cs]h/g, "s").replace(/h/g, "").replace(/g/g, "k").replace(/d/g, "t").replace(/[bf]/g, "p");
export const skeleton = (key: string): string => fold(key).replace(/[aeiouy]/g, "");

/** Endings people write onto a name in Latin letters: "Rajuki", "Lakshmilo", not "Ranipet". */
const LATIN_ENDING = /^(ki|ku|ko|ka|ke|ne|ni|lo|la|s|ji|garu|bai|cha|chi|che)$/;

/**
 * How well a spoken word fits one word of a name: 4 = the same, 2–3 = the same name
 * written differently, 1 = only close ("Laxman" and "Lakshmi"), 0 = not at all.
 */
export function nameScore(word: Pick<Word, "key" | "script">, name: string): number {
  const spoken = word.key;
  if (name.length < 3 || spoken.length < 3) return 0;
  if (spoken === name) return 4;
  if (name.length >= 4 && spoken.startsWith(name)) {
    const ending = spoken.slice(name.length);
    if (word.script === "latin" ? LATIN_ENDING.test(ending) : ending.length <= MAX_ENDING) return 3;
  }
  if (fold(spoken)[0] !== fold(name)[0]) return 0;
  const [a, b] = [skeleton(spoken), skeleton(name)];
  if (b.length >= 3 && a === b) return 2;
  const close = (name.length >= 5 && editDistance(spoken, name) <= 1) || (b.length >= 4 && Math.min(editDistance(a.slice(0, b.length + 1), b), editDistance(a.slice(0, b.length), b)) <= 1);
  if (!close) return 0;
  // Tamil, Urdu and others cannot write every sound, so close is as good as it gets there.
  return MIXED.has(word.script) ? 1 : 2;
}

export const nameKeys = (name: string): string[] => questionTokens(name).filter((t) => t.kind === "word").map((t) => t.key);

// ---------------------------------------------------------------------------
// Names and places we do not have
// ---------------------------------------------------------------------------

/** Everyday words that stand where a name could: "gaadi ka", "for my trucks". */
const GENERIC = new Set(
  [
    "gaadi", "gadi", "gaadiyon", "gaadiyan", "truck", "trucks", "lorry", "lorries", "vehicle", "vehicles", "bandi", "bandla", "fleet", "company", "driver", "drivers", "driveron", "log",
    "logon", "sab", "sabhi", "sabka", "saare", "saari", "sari", "sara", "poora", "poore", "puri", "hum", "ham", "humne", "hamne", "hamare", "hamari", "hamara", "mere", "meri", "mera",
    "apna", "apne", "apni", "is", "us", "in", "un", "kis", "kiska", "kiske", "kiski", "kaun", "kaunsi", "kaunsa", "konsi", "jis", "din", "dino", "cheez", "kaam", "paisa", "paise", "paison",
    "rupaye", "rupees", "rs", "money", "litre", "liter", "litres", "oil", "ek", "har", "dono", "hai", "hain", "hua", "hui", "hue", "ho", "kar", "karta", "karti", "karte", "kiya", "kitna", "kitne",
    "kitni", "zyada", "jyada", "sabse", "kam", "abhi", "ab", "kya", "wala", "wale", "wali", "time", "bhai", "ji", "anni", "mana", "naa", "na", "entha", "enni", "inka", "ippudu",
    "we", "i", "you", "they", "he", "she", "it", "us", "me", "them", "my", "our", "your", "all", "each", "every", "this", "that", "these", "those", "any", "anyone", "everyone", "much", "many",
    "how", "what", "which", "who", "when", "now", "today", "most", "more", "spend", "have", "has", "had", "get", "got", "go", "gone", "be", "is", "are", "was", "were", "there", "so", "far",
    "khata", "tell", "till", "amount", "day", "days", "entry", "entries", "current", "right",
    "गाड़ी", "गाड़ियों", "ट्रक", "ड्राइवर", "ड्राइवरों", "सब", "सभी", "सारे", "सारी", "पूरा", "पूरे", "हमने", "हमारे", "हमारी", "हमारा", "मेरे", "मेरी", "मेरा", "अपने", "अपनी", "इस", "उस", "इन", "किस", "कौन", "कौनसी",
    "दिन", "चीज़", "चीज", "पैसा", "पैसे", "रुपये", "कितना", "कितने", "कितनी", "ज़्यादा", "ज्यादा", "सबसे", "अभी", "लीटर", "करता", "करते", "कंपनी",
  ].flatMap((w) => questionTokens(w).map((t) => t.key)),
);
/** Spends cannot be asked by place. Gaya is left out: "kitna diesel gaya" is how people ask. */
const CITY_KEYS = new Set(CITIES.filter((c) => c.name !== "Gaya").map((c) => nameKeys(c.name)).filter((k) => k.length === 1).map((k) => k[0]));
/** Hindi and Telugu put these after a name, English puts these before one. */
const AFTER_NAME = new Set(["ka", "ke", "ki", "ko", "ne", "dagara", "ku"]);
const BEFORE_NAME = new Set(["did", "does", "has", "for", "with", "by", "from"]);
const TIME_UNITS = new Set(
  ["day", "days", "din", "dino", "week", "weeks", "hafte", "hafta", "month", "months", "mahine", "mahina", "roju", "rojulu", "nela", "nelalu", "varalu", "दिन", "दिनों", "हफ्ते", "हफ़्ते", "महीने", "रोज", "రోజులు", "నెలలు", "వారాలు"]
    .flatMap((w) => questionTokens(w).map((t) => t.key)),
);

/** The 10 in "last 10 days" and the 1 in "1 December". */
export function isTimeNumber(tokens: readonly Word[], i: number): boolean {
  const next = tokens[i + 1];
  return next !== undefined && (TIME_UNITS.has(next.key) || findIn(CONCEPTS, [...tokens], i + 1)?.value === "otherTime");
}

/** "last 10 days", "pichle do mahine": a length of time we have no answer for. */
export function oddPeriod({ tokens, concepts, used }: QuestionWords): boolean {
  return tokens.some((t, i) => {
    const number = t.kind === "num" || (MIXED.has(t.script) && isNumberWord(t));
    const next = tokens[i + 1];
    if (!number || !next || !TIME_UNITS.has(next.key)) return false;
    // "7 days" and "saat din" are the week itself.
    return !(concepts.get("week") === i && used.has(i));
  });
}

export function namesPlace({ tokens, used }: QuestionWords, isName: (i: number) => boolean): boolean {
  return tokens.some((t, i) => !used.has(i) && !isName(i) && CITY_KEYS.has(t.key));
}

/** A word that stands where a name would, and is neither one we know nor an everyday word. */
export function hasStranger({ tokens, used }: QuestionWords, isName: (i: number) => boolean): boolean {
  return tokens.some((t, i) => {
    if (t.kind !== "word" || used.has(i) || isName(i) || !MIXED.has(t.script) || t.key.length < 2) return false;
    if (GENERIC.has(t.key) || isNumberWord(t)) return false;
    const before = tokens[i - 1];
    const after = tokens[i + 1];
    const spokenLikeName =
      (after?.kind === "word" && AFTER_NAME.has(after.key)) || (before?.script === "latin" && BEFORE_NAME.has(before.key));
    return spokenLikeName || (t.script === "latin" && t.cap && i > 0);
  });
}
