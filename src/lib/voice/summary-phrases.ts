// Sentences of the owner's evening summary ("Aaj ka hisaab"), per language,
// in each language's own script. summary.ts decides WHAT to say (which trucks,
// totals, flags); this file only says HOW, so both stay small.
//
// Every template receives strings that are already formatted for the form
// being built: for the screen ("₹18,300", "TS08 UA 4521", "1") or for the voice
// ("अठारह हज़ार तीन सौ रुपये", "चार पाँच दो एक", "एक").
import type { AppLang } from "@/lib/langs";

export interface SummaryPhrases {
  intro: string;
  /** Truck `t` spent `m` today. */
  spent(t: string, m: string): string;
  /** Truck(s) `t` spent nothing today; `many` when `t` is a list. */
  none(t: string, many: boolean): string;
  /** Top category line: "<category> <amount>." */
  top(c: string, a: string): string;
  /** `c` entries to check (`n` decides singular or plural). */
  flags(c: string, n: number): string;
  total(m: string): string;
  noFlags: string;
  /** The other `c` trucks are on the screen. */
  rest(c: string, n: number): string;
  noTrucks: string;
}

export const SUMMARY_PHRASES: Record<AppLang, SummaryPhrases> = {
  hi: {
    intro: "आज का हिसाब।",
    spent: (t, m) => `ट्रक ${t} ने आज ${m} खर्च किए।`,
    none: (t) => `ट्रक ${t} का आज कोई खर्चा नहीं।`,
    top: (c, a) => `${c} ${a}।`,
    flags: (c, n) => `${c} एंट्री चेक करनी ${n === 1 ? "है" : "हैं"}।`,
    total: (m) => `कुल खर्चा ${m}।`,
    noFlags: "कोई एंट्री चेक नहीं करनी।",
    rest: (c) => `बाकी ${c} ट्रक स्क्रीन पर देखिए।`,
    noTrucks: "कोई ट्रक नहीं है।",
  },
  mr: {
    intro: "आजचा हिशोब.",
    spent: (t, m) => `ट्रक ${t} ने आज ${m} खर्च केले.`,
    none: (t, many) => `ट्रक ${t} ${many ? "यांचा" : "चा"} आज काही खर्च नाही.`,
    top: (c, a) => `${c} ${a}.`,
    flags: (c, n) => (n === 1 ? `${c} नोंद तपासायची आहे.` : `${c} नोंदी तपासायच्या आहेत.`),
    total: (m) => `एकूण खर्च ${m}.`,
    noFlags: "तपासायची कोणतीही नोंद नाही.",
    rest: (c) => `बाकीचे ${c} ट्रक स्क्रीनवर पाहा.`,
    noTrucks: "एकही ट्रक नाही.",
  },
  bn: {
    intro: "আজকের হিসাব।",
    spent: (t, m) => `ট্রাক ${t} আজ ${m} খরচ করেছে।`,
    none: (t) => `ট্রাক ${t} এর আজ কোনো খরচ নেই।`,
    top: (c, a) => `${c} ${a}।`,
    flags: (c) => `${c} এন্ট্রি দেখে নিতে হবে।`,
    total: (m) => `মোট খরচ ${m}।`,
    noFlags: "দেখে নেওয়ার মতো কোনো এন্ট্রি নেই।",
    rest: (c) => `বাকি ${c} ট্রাক স্ক্রিনে দেখুন।`,
    noTrucks: "কোনো ট্রাক নেই।",
  },
  te: {
    intro: "ఈరోజు లెక్క.",
    spent: (t, m) => `ట్రక్ ${t} ఈరోజు ${m} ఖర్చు చేసింది.`,
    none: (t) => `ట్రక్ ${t} కి ఈరోజు ఖర్చు లేదు.`,
    top: (c, a) => `${c} ${a}.`,
    flags: (c, n) => (n === 1 ? `${c} ఎంట్రీ చెక్ చేయాలి.` : `${c} ఎంట్రీలు చెక్ చేయాలి.`),
    total: (m) => `మొత్తం ఖర్చు ${m}.`,
    noFlags: "చెక్ చేయాల్సిన ఎంట్రీ ఏదీ లేదు.",
    rest: (c) => `మిగతా ${c} ట్రక్కులు స్క్రీన్ మీద చూడండి.`,
    noTrucks: "ట్రక్కులు ఏవీ లేవు.",
  },
  ta: {
    // "லாரி" (lorry) is the everyday Tamil word for a truck. "<truck>: ..." avoids case endings on digits.
    intro: "இன்றைய கணக்கு.",
    spent: (t, m) => `லாரி ${t} இன்று ${m} செலவு செய்தது.`,
    none: (t) => `லாரி ${t}: இன்று செலவு இல்லை.`,
    top: (c, a) => `${c} ${a}.`,
    flags: (c, n) => (n === 1 ? `${c} பதிவைச் சரிபார்க்க வேண்டும்.` : `${c} பதிவுகளைச் சரிபார்க்க வேண்டும்.`),
    total: (m) => `மொத்தச் செலவு ${m}.`,
    noFlags: "சரிபார்க்க வேண்டிய பதிவு எதுவும் இல்லை.",
    rest: (c) => `மீதி ${c} லாரிகளைத் திரையில் பாருங்கள்.`,
    noTrucks: "லாரிகள் எதுவும் இல்லை.",
  },
  gu: {
    intro: "આજનો હિસાબ.",
    spent: (t, m) => `ટ્રક ${t} એ આજે ${m} ખર્ચ્યા.`,
    none: (t) => `ટ્રક ${t} નો આજે કોઈ ખર્ચ નથી.`,
    top: (c, a) => `${c} ${a}.`,
    flags: (c) => `${c} એન્ટ્રી તપાસવાની છે.`,
    total: (m) => `કુલ ખર્ચ ${m}.`,
    noFlags: "તપાસવાની કોઈ એન્ટ્રી નથી.",
    rest: (c) => `બાકીના ${c} ટ્રક સ્ક્રીન પર જુઓ.`,
    noTrucks: "કોઈ ટ્રક નથી.",
  },
  ur: {
    intro: "آج کا حساب۔",
    spent: (t, m) => `ٹرک ${t} نے آج ${m} خرچ کیے۔`,
    none: (t) => `ٹرک ${t} کا آج کوئی خرچ نہیں۔`,
    top: (c, a) => `${c} ${a}۔`,
    flags: (c, n) => (n === 1 ? `${c} اندراج چیک کرنا ہے۔` : `${c} اندراج چیک کرنے ہیں۔`),
    total: (m) => `کل خرچ ${m}۔`,
    noFlags: "کوئی اندراج چیک نہیں کرنا۔",
    rest: (c) => `باقی ${c} ٹرک اسکرین پر دیکھیے۔`,
    noTrucks: "کوئی ٹرک نہیں ہے۔",
  },
  kn: {
    intro: "ಇವತ್ತಿನ ಲೆಕ್ಕ.",
    spent: (t, m) => `ಲಾರಿ ${t} ಇವತ್ತು ${m} ಖರ್ಚು ಮಾಡಿದೆ.`,
    none: (t) => `ಲಾರಿ ${t}: ಇವತ್ತು ಖರ್ಚು ಇಲ್ಲ.`,
    top: (c, a) => `${c} ${a}.`,
    flags: (c, n) => (n === 1 ? `${c} ಎಂಟ್ರಿ ಪರಿಶೀಲಿಸಬೇಕು.` : `${c} ಎಂಟ್ರಿಗಳನ್ನು ಪರಿಶೀಲಿಸಬೇಕು.`),
    total: (m) => `ಒಟ್ಟು ಖರ್ಚು ${m}.`,
    noFlags: "ಪರಿಶೀಲಿಸಬೇಕಾದ ಎಂಟ್ರಿ ಯಾವುದೂ ಇಲ್ಲ.",
    rest: (c) => `ಉಳಿದ ${c} ಲಾರಿಗಳನ್ನು ಪರದೆಯಲ್ಲಿ ನೋಡಿ.`,
    noTrucks: "ಯಾವುದೇ ಲಾರಿ ಇಲ್ಲ.",
  },
  ml: {
    intro: "ഇന്നത്തെ കണക്ക്.",
    spent: (t, m) => `ലോറി ${t} ഇന്ന് ${m} ചെലവാക്കി.`,
    none: (t) => `ലോറി ${t}: ഇന്ന് ചെലവില്ല.`,
    top: (c, a) => `${c} ${a}.`,
    flags: (c, n) => (n === 1 ? `${c} എൻട്രി പരിശോധിക്കണം.` : `${c} എൻട്രികൾ പരിശോധിക്കണം.`),
    total: (m) => `ആകെ ചെലവ് ${m}.`,
    noFlags: "പരിശോധിക്കേണ്ട എൻട്രി ഒന്നുമില്ല.",
    rest: (c) => `ബാക്കി ${c} ലോറികൾ സ്ക്രീനിൽ നോക്കൂ.`,
    noTrucks: "ലോറികൾ ഒന്നുമില്ല.",
  },
  en: {
    intro: "Today's summary.",
    spent: (t, m) => `Truck ${t} spent ${m} today.`,
    none: (t, many) => `${many ? "Trucks" : "Truck"} ${t} had no spend today.`,
    top: (c, a) => `${c} ${a}.`,
    flags: (c, n) => `${capitalise(c)} ${n === 1 ? "entry" : "entries"} to check.`,
    total: (m) => `Total spend ${m}.`,
    noFlags: "No entries to check.",
    rest: (c, n) => `See the other ${c} ${n === 1 ? "truck" : "trucks"} on screen.`,
    noTrucks: "No trucks yet.",
  },
};

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
