// Words the app speaks, per language, in each language's own script
// (docs/V2_CONTRACT.md §2). Text-to-speech voices pronounce native script
// correctly and romanised text badly, so nothing here is romanised except
// English and the Latin letters a Tamil voice spells best (see `letters`).
//
// Pure data, no imports beyond types: safe on the client, the server and in tests.
import type { AppLang } from "@/lib/langs";
import type { Category, PaymentMode } from "@/lib/types";

export type SpokenPayment = Exclude<PaymentMode, "unknown">;

export interface Lexicon {
  /** Word said after an amount ("रुपये", "రూపాయలు", "টাকা"). */
  rupees: string;
  /** English only: singular for exactly 1. */
  rupeeOne?: string;
  categories: Record<Category, string>;
  payments: Record<SpokenPayment, string>;
  /** 0–9 as words, for vehicle numbers and codes read digit by digit. */
  digits: readonly string[];
  /** A–Z letter names. null = keep Latin capitals (the voice spells them itself). */
  letters: readonly string[] | null;
  /** "one" as said before a noun ("एक", "ఒక", "ஒரு"). */
  one: string;
  /** Word for litres after a quantity. */
  litres: string;
  /** Clause separator (Urdu uses the Arabic comma). */
  comma: string;
  /** Separator between several entries in one read-back. */
  semicolon: string;
  /** Sentence end (Hindi and Bengali use the danda, Urdu the Urdu full stop). */
  stop: string;
  /** "and" between the last two items of a list; null = commas only. */
  and: string | null;
  /** "Is that right?" closing every read-back. */
  confirm: string;
}

// Latin capitals A–Z, used as the index into `letters`.
export const LATIN_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

const hi: Lexicon = {
  rupees: "रुपये",
  categories: {
    diesel: "डीज़ल", toll: "टोल", driver_advance: "एडवांस", loading_unloading: "लोडिंग", repair: "रिपेयर",
    food: "खाना", police_rto: "पुलिस", parking: "पार्किंग", freight_received: "भाड़ा", other: "दूसरा खर्चा",
  },
  payments: { cash: "कैश", upi: "यूपीआई", card: "कार्ड", fastag: "फ़ास्टैग", bank_transfer: "बैंक ट्रांसफ़र", credit: "उधार" },
  digits: ["शून्य", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ"],
  letters: [
    "ए", "बी", "सी", "डी", "ई", "एफ़", "जी", "एच", "आई", "जे", "के", "एल", "एम",
    "एन", "ओ", "पी", "क्यू", "आर", "एस", "टी", "यू", "वी", "डब्ल्यू", "एक्स", "वाई", "ज़ेड",
  ],
  one: "एक",
  litres: "लीटर",
  comma: ", ",
  semicolon: "; ",
  stop: "।",
  and: "और",
  confirm: "ठीक है?",
};

const mr: Lexicon = {
  rupees: "रुपये",
  categories: {
    diesel: "डिझेल", toll: "टोल", driver_advance: "ॲडव्हान्स", loading_unloading: "हमाली", repair: "दुरुस्ती",
    food: "जेवण", police_rto: "पोलीस", parking: "पार्किंग", freight_received: "भाडे", other: "इतर खर्च",
  },
  payments: { cash: "रोख", upi: "यूपीआय", card: "कार्ड", fastag: "फास्टॅग", bank_transfer: "बँक ट्रान्सफर", credit: "उधार" },
  digits: ["शून्य", "एक", "दोन", "तीन", "चार", "पाच", "सहा", "सात", "आठ", "नऊ"],
  letters: [
    "ए", "बी", "सी", "डी", "ई", "एफ", "जी", "एच", "आय", "जे", "के", "एल", "एम",
    "एन", "ओ", "पी", "क्यू", "आर", "एस", "टी", "यू", "व्ही", "डब्ल्यू", "एक्स", "वाय", "झेड",
  ],
  one: "एक",
  litres: "लिटर",
  comma: ", ",
  semicolon: "; ",
  stop: ".",
  and: "आणि",
  confirm: "बरोबर आहे का?",
};

const bn: Lexicon = {
  // Bengali speakers in India call the rupee "taka".
  rupees: "টাকা",
  categories: {
    diesel: "ডিজেল", toll: "টোল", driver_advance: "অ্যাডভান্স", loading_unloading: "লোডিং", repair: "মেরামত",
    food: "খাবার", police_rto: "পুলিশ", parking: "পার্কিং", freight_received: "ভাড়া", other: "অন্য খরচ",
  },
  payments: { cash: "নগদ", upi: "ইউপিআই", card: "কার্ড", fastag: "ফাস্ট্যাগ", bank_transfer: "ব্যাংক ট্রান্সফার", credit: "ধার" },
  digits: ["শূন্য", "এক", "দুই", "তিন", "চার", "পাঁচ", "ছয়", "সাত", "আট", "নয়"],
  letters: [
    "এ", "বি", "সি", "ডি", "ই", "এফ", "জি", "এইচ", "আই", "জে", "কে", "এল", "এম",
    "এন", "ও", "পি", "কিউ", "আর", "এস", "টি", "ইউ", "ভি", "ডাবলিউ", "এক্স", "ওয়াই", "জেড",
  ],
  one: "একটা",
  litres: "লিটার",
  comma: ", ",
  semicolon: "; ",
  stop: "।",
  and: "আর",
  confirm: "ঠিক আছে?",
};

const te: Lexicon = {
  rupees: "రూపాయలు",
  categories: {
    diesel: "డీజిల్", toll: "టోల్", driver_advance: "అడ్వాన్స్", loading_unloading: "హమాలీ", repair: "రిపేర్",
    food: "భోజనం", police_rto: "పోలీస్", parking: "పార్కింగ్", freight_received: "కిరాయి", other: "ఇతర ఖర్చు",
  },
  payments: { cash: "క్యాష్", upi: "యూపీఐ", card: "కార్డ్", fastag: "ఫాస్టాగ్", bank_transfer: "బ్యాంక్ ట్రాన్స్ఫర్", credit: "అప్పు" },
  digits: ["సున్నా", "ఒకటి", "రెండు", "మూడు", "నాలుగు", "ఐదు", "ఆరు", "ఏడు", "ఎనిమిది", "తొమ్మిది"],
  letters: [
    "ఏ", "బీ", "సీ", "డీ", "ఈ", "ఎఫ్", "జీ", "హెచ్", "ఐ", "జే", "కే", "ఎల్", "ఎం",
    "ఎన్", "ఓ", "పీ", "క్యూ", "ఆర్", "ఎస్", "టీ", "యూ", "వీ", "డబ్ల్యూ", "ఎక్స్", "వై", "జెడ్",
  ],
  one: "ఒక",
  litres: "లీటర్లు",
  comma: ", ",
  semicolon: "; ",
  stop: ".",
  and: "మరియు",
  confirm: "సరేనా?",
};

const ta: Lexicon = {
  rupees: "ரூபாய்",
  categories: {
    diesel: "டீசல்", toll: "டோல்", driver_advance: "அட்வான்ஸ்", loading_unloading: "லோடிங்", repair: "ரிப்பேர்",
    food: "சாப்பாடு", police_rto: "போலீஸ்", parking: "பார்க்கிங்", freight_received: "வாடகை", other: "மற்ற செலவு",
  },
  payments: { cash: "ரொக்கம்", upi: "யுபிஐ", card: "கார்டு", fastag: "ஃபாஸ்டேக்", bank_transfer: "வங்கி பரிமாற்றம்", credit: "கடன்" },
  digits: ["பூஜ்ஜியம்", "ஒன்று", "இரண்டு", "மூன்று", "நான்கு", "ஐந்து", "ஆறு", "ஏழு", "எட்டு", "ஒன்பது"],
  // Tamil script writes B/P and D/T the same way ("பீ", "டீ"), so a plate like
  // AP39 TB would be ambiguous. Latin capitals are spelled correctly by Tamil voices.
  letters: null,
  one: "ஒரு",
  litres: "லிட்டர்",
  comma: ", ",
  semicolon: "; ",
  stop: ".",
  and: "மற்றும்",
  confirm: "சரியா?",
};

const gu: Lexicon = {
  rupees: "રૂપિયા",
  categories: {
    diesel: "ડીઝલ", toll: "ટોલ", driver_advance: "એડવાન્સ", loading_unloading: "લોડિંગ", repair: "રિપેર",
    food: "જમવાનું", police_rto: "પોલીસ", parking: "પાર્કિંગ", freight_received: "ભાડું", other: "બીજો ખર્ચ",
  },
  payments: { cash: "રોકડા", upi: "યુપીઆઈ", card: "કાર્ડ", fastag: "ફાસ્ટેગ", bank_transfer: "બેંક ટ્રાન્સફર", credit: "ઉધાર" },
  digits: ["શૂન્ય", "એક", "બે", "ત્રણ", "ચાર", "પાંચ", "છ", "સાત", "આઠ", "નવ"],
  letters: [
    "એ", "બી", "સી", "ડી", "ઈ", "એફ", "જી", "એચ", "આઈ", "જે", "કે", "એલ", "એમ",
    "એન", "ઓ", "પી", "ક્યૂ", "આર", "એસ", "ટી", "યુ", "વી", "ડબલ્યુ", "એક્સ", "વાય", "ઝેડ",
  ],
  one: "એક",
  litres: "લિટર",
  comma: ", ",
  semicolon: "; ",
  stop: ".",
  and: "અને",
  confirm: "બરાબર છે?",
};

const ur: Lexicon = {
  rupees: "روپے",
  categories: {
    diesel: "ڈیزل", toll: "ٹول", driver_advance: "ایڈوانس", loading_unloading: "لوڈنگ", repair: "مرمت",
    food: "کھانا", police_rto: "پولیس", parking: "پارکنگ", freight_received: "کرایہ", other: "دوسرا خرچ",
  },
  payments: { cash: "نقد", upi: "یو پی آئی", card: "کارڈ", fastag: "فاسٹ ٹیگ", bank_transfer: "بینک ٹرانسفر", credit: "ادھار" },
  digits: ["صفر", "ایک", "دو", "تین", "چار", "پانچ", "چھ", "سات", "آٹھ", "نو"],
  letters: [
    "اے", "بی", "سی", "ڈی", "ای", "ایف", "جی", "ایچ", "آئی", "جے", "کے", "ایل", "ایم",
    "این", "او", "پی", "کیو", "آر", "ایس", "ٹی", "یو", "وی", "ڈبلیو", "ایکس", "وائی", "زیڈ",
  ],
  one: "ایک",
  litres: "لیٹر",
  comma: "، ",
  semicolon: "؛ ",
  stop: "۔",
  and: "اور",
  confirm: "ٹھیک ہے؟",
};

const kn: Lexicon = {
  rupees: "ರೂಪಾಯಿ",
  categories: {
    diesel: "ಡೀಸೆಲ್", toll: "ಟೋಲ್", driver_advance: "ಅಡ್ವಾನ್ಸ್", loading_unloading: "ಲೋಡಿಂಗ್", repair: "ರಿಪೇರಿ",
    food: "ಊಟ", police_rto: "ಪೊಲೀಸ್", parking: "ಪಾರ್ಕಿಂಗ್", freight_received: "ಬಾಡಿಗೆ", other: "ಇತರ ಖರ್ಚು",
  },
  payments: { cash: "ನಗದು", upi: "ಯುಪಿಐ", card: "ಕಾರ್ಡ್", fastag: "ಫಾಸ್ಟ್ಯಾಗ್", bank_transfer: "ಬ್ಯಾಂಕ್ ವರ್ಗಾವಣೆ", credit: "ಸಾಲ" },
  digits: ["ಸೊನ್ನೆ", "ಒಂದು", "ಎರಡು", "ಮೂರು", "ನಾಲ್ಕು", "ಐದು", "ಆರು", "ಏಳು", "ಎಂಟು", "ಒಂಬತ್ತು"],
  letters: [
    "ಏ", "ಬೀ", "ಸೀ", "ಡೀ", "ಈ", "ಎಫ್", "ಜೀ", "ಎಚ್", "ಐ", "ಜೇ", "ಕೇ", "ಎಲ್", "ಎಮ್",
    "ಎನ್", "ಓ", "ಪೀ", "ಕ್ಯೂ", "ಆರ್", "ಎಸ್", "ಟೀ", "ಯೂ", "ವೀ", "ಡಬ್ಲ್ಯೂ", "ಎಕ್ಸ್", "ವೈ", "ಜೆಡ್",
  ],
  one: "ಒಂದು",
  litres: "ಲೀಟರ್",
  comma: ", ",
  semicolon: "; ",
  stop: ".",
  and: "ಮತ್ತು",
  confirm: "ಸರಿ ಇದೆಯಾ?",
};

const ml: Lexicon = {
  rupees: "രൂപ",
  categories: {
    diesel: "ഡീസൽ", toll: "ടോൾ", driver_advance: "അഡ്വാൻസ്", loading_unloading: "ലോഡിംഗ്", repair: "റിപ്പയർ",
    food: "ഭക്ഷണം", police_rto: "പോലീസ്", parking: "പാർക്കിംഗ്", freight_received: "വാടക", other: "മറ്റു ചെലവ്",
  },
  payments: { cash: "ക്യാഷ്", upi: "യുപിഐ", card: "കാർഡ്", fastag: "ഫാസ്റ്റ്ടാഗ്", bank_transfer: "ബാങ്ക് ട്രാൻസ്ഫർ", credit: "കടം" },
  digits: ["പൂജ്യം", "ഒന്ന്", "രണ്ട്", "മൂന്ന്", "നാല്", "അഞ്ച്", "ആറ്", "ഏഴ്", "എട്ട്", "ഒമ്പത്"],
  letters: [
    "ഏ", "ബീ", "സീ", "ഡീ", "ഈ", "എഫ്", "ജീ", "എച്ച്", "ഐ", "ജേ", "കേ", "എൽ", "എം",
    "എൻ", "ഓ", "പീ", "ക്യൂ", "ആർ", "എസ്", "ടീ", "യൂ", "വീ", "ഡബ്ല്യൂ", "എക്സ്", "വൈ", "ഇസഡ്",
  ],
  one: "ഒരു",
  litres: "ലിറ്റർ",
  comma: ", ",
  semicolon: "; ",
  stop: ".",
  // Malayalam joins lists with a suffix (-um), so a plain comma list reads better.
  and: null,
  confirm: "ശരിയാണോ?",
};

const en: Lexicon = {
  rupees: "rupees",
  rupeeOne: "rupee",
  categories: {
    diesel: "Diesel", toll: "Toll", driver_advance: "Advance", loading_unloading: "Loading", repair: "Repair",
    food: "Food", police_rto: "Police", parking: "Parking", freight_received: "Freight", other: "Other expense",
  },
  payments: { cash: "cash", upi: "UPI", card: "card", fastag: "FASTag", bank_transfer: "bank transfer", credit: "credit" },
  digits: ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"],
  letters: null,
  one: "one",
  litres: "litres",
  comma: ", ",
  semicolon: "; ",
  stop: ".",
  and: "and",
  confirm: "Is that right?",
};

export const LEXICON: Record<AppLang, Lexicon> = { hi, mr, bn, te, ta, gu, ur, kn, ml, en };

/** The lexicon for a language; unknown values get Hindi (the app's default language). */
export function lexicon(lang: AppLang): Lexicon {
  return LEXICON[lang] ?? LEXICON.hi;
}

/**
 * Demo and seed place names in every script, so "Nagpur" is not read with an
 * English accent. Keys are lower-case Latin. Any other place is spoken as the
 * driver said it (the recogniser usually returns it in the driver's script).
 */
export const PLACE_NAMES: Record<string, Partial<Record<AppLang, string>>> = {
  nagpur: { hi: "नागपुर", mr: "नागपूर", bn: "নাগপুর", te: "నాగపూర్", ta: "நாக்பூர்", gu: "નાગપુર", ur: "ناگپور", kn: "ನಾಗಪುರ", ml: "നാഗ്പൂർ" },
  hyderabad: { hi: "हैदराबाद", mr: "हैदराबाद", bn: "হায়দরাবাদ", te: "హైదరాబాద్", ta: "ஹைதராபாத்", gu: "હૈદરાબાદ", ur: "حیدرآباد", kn: "ಹೈದರಾಬಾದ್", ml: "ഹൈദരാബാദ്" },
  nizamabad: { hi: "निज़ामाबाद", mr: "निजामाबाद", bn: "নিজামাবাদ", te: "నిజామాబాద్", ta: "நிஜாமாபாத்", gu: "નિઝામાબાદ", ur: "نظام آباد", kn: "ನಿಜಾಮಾಬಾದ್", ml: "നിസാമാബാദ്" },
  vijayawada: { hi: "विजयवाड़ा", mr: "विजयवाडा", bn: "বিজয়ওয়াড়া", te: "విజయవాడ", ta: "விஜயவாடா", gu: "વિજયવાડા", ur: "وجے واڑہ", kn: "ವಿಜಯವಾಡ", ml: "വിജയവാഡ" },
  adilabad: { hi: "आदिलाबाद", mr: "आदिलाबाद", bn: "আদিলাবাদ", te: "ఆదిలాబాద్", ta: "அடிலாபாத்", gu: "આદિલાબાદ", ur: "عادل آباد", kn: "ಆದಿಲಾಬಾದ್", ml: "ആദിലാബാദ്" },
  nirmal: { hi: "निर्मल", mr: "निर्मल", bn: "নির্মল", te: "నిర్మల్", ta: "நிர்மல்", gu: "નિર્મલ", ur: "نرمل", kn: "ನಿರ್ಮಲ್", ml: "നിർമൽ" },
};

/** A place name in the language's script when we know it, else as given (trimmed). */
export function placeName(place: string, lang: AppLang): string {
  const trimmed = place.trim();
  return PLACE_NAMES[trimmed.toLowerCase()]?.[lang] ?? trimmed;
}
