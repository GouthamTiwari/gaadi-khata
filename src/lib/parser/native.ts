// Everyday words of the seven languages the parser has no own tables for. Each
// is swapped for the Hindi or English word the parser knows before anything else
// happens, so "டீசல் 800 இல்லை 100" reads like "diesel 800 nahi 100". Numbers in
// words are not covered: speech engines write digits in these languages.

import type { AppLang } from "@/lib/langs";
import type { Category, PaymentMode } from "@/lib/types";
import { LEXICON } from "@/lib/voice/lexicon";

const CATEGORY: Partial<Record<Category, string>> = {
  diesel: "diesel",
  toll: "toll",
  driver_advance: "advance",
  loading_unloading: "loading",
  repair: "repair",
  food: "khana",
  police_rto: "police",
  parking: "parking",
  freight_received: "bhada",
};
const PAYMENT: Partial<Record<PaymentMode, string>> = { cash: "cash", upi: "upi", card: "card", fastag: "fastag", bank_transfer: "bank", credit: "udhaar" };

type Extra = Record<"yes" | "no" | "was" | "litre" | "rupees" | "cancel" | "and", readonly string[]>;
const CORE: Record<keyof Extra, string> = { yes: "haan", no: "nahi", was: "tha", litre: "litre", rupees: "rupaye", cancel: "cancel", and: "aur" };

const EXTRA: Partial<Record<AppLang, Extra>> = {
  bn: { yes: ["হ্যাঁ", "হ্যা", "হাঁ", "ঠিক আছে", "ঠিক"], no: ["না", "নয়", "নয়", "ভুল"], was: ["ছিল"], litre: ["লিটার"], rupees: ["টাকা"], cancel: ["বাতিল", "ক্যান্সেল"], and: ["আর", "এবং"] },
  mr: { yes: ["होय", "बरोबर"], no: ["नाही", "नको", "चूक"], was: ["होते", "होता", "होती"], litre: ["लिटर"], rupees: ["रुपये"], cancel: ["रद्द"], and: ["आणि"] },
  ta: { yes: ["ஆமாம்", "ஆமா", "ஆம்", "சரி"], no: ["இல்லை", "இல்ல", "அல்ல", "வேண்டாம்", "தப்பு"], was: ["இருந்தது"], litre: ["லிட்டர்"], rupees: ["ரூபாய்", "ரூபா"], cancel: ["ரத்து", "கேன்சல்"], and: ["மற்றும்"] },
  gu: { yes: ["હા", "બરાબર", "ઠીક"], no: ["નહીં", "નહિ", "ખોટું"], was: ["હતા", "હતું", "હતો"], litre: ["લિટર", "લીટર"], rupees: ["રૂપિયા"], cancel: ["રદ", "કેન્સલ"], and: ["અને"] },
  ur: { yes: ["ہاں", "ٹھیک", "صحیح"], no: ["نہیں", "غلط"], was: ["تھا", "تھے", "تھی"], litre: ["لیٹر"], rupees: ["روپے", "روپیہ"], cancel: ["کینسل", "منسوخ"], and: ["اور"] },
  kn: { yes: ["ಹೌದು", "ಸರಿ"], no: ["ಅಲ್ಲ", "ಇಲ್ಲ", "ಬೇಡ", "ತಪ್ಪು"], was: ["ಇತ್ತು"], litre: ["ಲೀಟರ್"], rupees: ["ರೂಪಾಯಿ"], cancel: ["ರದ್ದು", "ಕ್ಯಾನ್ಸಲ್"], and: ["ಮತ್ತು"] },
  ml: { yes: ["അതെ", "ശരി"], no: ["അല്ല", "ഇല്ല", "വേണ്ട", "തെറ്റ്"], was: ["ആയിരുന്നു"], litre: ["ലിറ്റർ"], rupees: ["രൂപ"], cancel: ["റദ്ദാക്കൂ", "ക്യാൻസൽ"], and: ["ഒപ്പം"] },
};

const SWAPS: [native: string, core: string][] = Object.entries(EXTRA)
  .flatMap(([lang, extra]) => {
    const lex = LEXICON[lang as AppLang];
    return [
      ...Object.entries(extra).flatMap(([k, words]) => words.map((w): [string, string] => [w, CORE[k as keyof Extra]])),
      ...Object.entries(CATEGORY).map(([c, core]): [string, string] => [lex.categories[c as Category], core]),
      ...Object.entries(PAYMENT).map(([p, core]): [string, string] => [lex.payments[p as keyof typeof lex.payments], core]),
    ];
  })
  .map(([native, core]): [string, string] => [native.normalize("NFC"), core]);
const CORE_OF = new Map(SWAPS);

// Whole words only, longest first ("ঠিক আছে" before "ঠিক").
const LETTER = "\\p{L}\\p{M}";
const NATIVE = new RegExp(
  `(?<![${LETTER}])(?:${[...CORE_OF.keys()].sort((a, b) => b.length - a.length).join("|")})(?![${LETTER}])`,
  "gu",
);
const SCRIPTS = /[ऀ-ॿঀ-৿઀-૿஀-௿ಀ-೿ഀ-ൿ؀-ۿ]/;

/** Digits of these scripts → 0-9. The Indic blocks are laid out alike. */
const digit = (ch: string): string => {
  const c = ch.codePointAt(0)!;
  return String(c >= 0x900 ? (c & 0x7f) - 0x66 : c & 0xf);
};

export function swapNativeWords(text: string): string {
  if (!SCRIPTS.test(text)) return text;
  return text
    .normalize("NFC")
    .replace(/[০-৯૦-૯௦-௯೦-೯൦-൯٠-٩۰-۹]/g, digit)
    .replace(NATIVE, (w) => CORE_OF.get(w) ?? w)
    // Gujarati "ના" is "no" at the start of a reply, and "of" anywhere else.
    .replace(/^\s*ના(?=[\s,.]|$)/u, "nahi")
    .replace(/[،؛]/g, ",")
    .replace(/[۔؟]/g, ".");
}
