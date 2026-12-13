// What the app asks and says during the driver's dialogue, in each language's
// own script, written the way a person would say it (not word-for-word
// translations of the Hindi). `questionSpeech(kind, lang, vars)` is the one
// entry point; Task 18's screens and the dialogue call it.
//
// Lines a native speaker should double-check are listed in
// docs/changelogs/19-voice.md ("Phrasing to check").
import type { AppLang } from "@/lib/langs";
import type { Category, ParsedEntry } from "@/lib/types";
import { lexicon, placeName } from "./lexicon";
import { indianDigits, spokenAmount, spokenCount, spokenNumber } from "./numbers";
import { billTotal, billUnits, type Bills } from "@/lib/bills";
import { speakPlate } from "./plate";

export type QuestionKind =
  | "missing_amount"
  | "two_amounts"
  | "missing_category"
  | "personal_or_trip"
  | "duplicate"
  | "cancel_confirm"
  | "uncertain_field"
  | "yes_or_no"
  | "no_expense"
  | "silence"
  | "noise"
  | "saved"
  | "discarded";

export const QUESTION_KINDS: readonly QuestionKind[] = [
  "missing_amount", "two_amounts", "missing_category", "personal_or_trip", "duplicate", "cancel_confirm",
  "uncertain_field", "yes_or_no", "no_expense", "silence", "noise", "saved", "discarded",
];

/** Which earlier entry a cancel means (matches the parser's `target.when`). */
export type When = "yesterday" | "today" | "day_before_yesterday" | "last";

/** Fields the dialogue may be unsure about (keys of ParsedEntry). */
export type CheckField = "amount_inr" | "category" | "payment_mode" | "place" | "quantity" | "vehicle";

export interface QuestionVars {
  /** missing_amount / cancel_confirm: the category being asked about. */
  category?: Category;
  /** missing_category / cancel_confirm: the amount already heard. */
  amount?: number;
  /** two_amounts: the two amounts to choose between. */
  amounts?: readonly [number, number] | readonly number[];
  /** cancel_confirm: which day's entry ("kal wala"). Unknown strings are ignored. */
  when?: When | string;
  /** uncertain_field: which field. */
  field?: CheckField;
  /** uncertain_field: the entry holding the value to check. */
  entry?: Partial<ParsedEntry>;
}

interface CancelParts {
  when?: string;
  amount?: number;
  category?: string;
}

/** Templates for one language. Amount strings arrive already spoken (words or digits). */
interface Phrases {
  askAmount(category?: string): string;
  askFreight: string;
  whichAmount(a: string, b: string): string;
  /** `amount` already includes the rupee word. */
  askCategory(amount?: string): string;
  personal: string;
  duplicate: string;
  when: Record<When, string>;
  cancel(p: CancelParts, lang: AppLang): string;
  fieldLabel: Record<CheckField, string>;
  /** "<label> <value>, is that right?" */
  check(label: string, value: string): string;
  /** "Please say the <label> again." */
  again(label: string): string;
  /** "Two entries" before a list of several spends (a colon follows). */
  entries(count: string): string;
  yesOrNo: string;
  /** The payment was not said. */
  howPaid: string;
  noExpense: string;
  silence: string;
  noise: string;
  saved: string;
  discarded: string;
}

const join = (...parts: Array<string | undefined | false>) => parts.filter(Boolean).join(" ");

const PHRASES: Record<AppLang, Phrases> = {
  hi: {
    askAmount: (c) => (c ? `${c} के कितने पैसे दिए?` : "कितने पैसे दिए?"),
    askFreight: "कितना भाड़ा मिला?",
    whichAmount: (a, b) => `${a} या ${b}?`,
    askCategory: (a) => (a ? `${a} किस चीज़ के लिए दिए?` : "ये पैसे किस चीज़ के लिए दिए?"),
    personal: "यह ट्रिप का खर्चा है या पर्सनल?",
    duplicate: "यह पहले वाला ही है, या नया खर्चा?",
    when: { yesterday: "कल वाला", today: "आज वाला", day_before_yesterday: "परसों वाला", last: "पिछला" },
    cancel: (p, l) =>
      p.when || p.amount || p.category
        ? `${join(p.when, p.amount ? `${spokenNumber(p.amount, l)} का` : "", p.category)} कैंसल करें?`
        : "वह एंट्री कैंसल करें?",
    fieldLabel: { amount_inr: "रकम", category: "खर्चा", payment_mode: "पेमेंट", place: "जगह", quantity: "मात्रा", vehicle: "गाड़ी नंबर" },
    check: (label, value) => `${label} ${value}, ठीक है?`,
    again: (label) => `${label} फिर से बताइए।`,
    entries: (c) => `${c} एंट्री`,
    yesOrNo: "हाँ या नहीं बोलिए।",
    howPaid: "पैसे कैसे दिए, कैश या यूपीआई?",
    noExpense: "ठीक है, कोई एंट्री नहीं।",
    silence: "कुछ सुनाई नहीं दिया, फिर से बोलिए।",
    noise: "आवाज़ साफ़ नहीं आई, फिर से बोलिए।",
    saved: "सेव हो गया।",
    discarded: "ठीक है, सेव नहीं किया। फिर से बोलिए।",
  },
  mr: {
    askAmount: (c) => (c ? `${c} साठी किती पैसे दिले?` : "किती पैसे दिले?"),
    askFreight: "किती भाडे मिळाले?",
    whichAmount: (a, b) => `${a} की ${b}?`,
    askCategory: (a) => (a ? `${a} कशासाठी दिले?` : "हे पैसे कशासाठी दिले?"),
    personal: "हा ट्रिपचा खर्च आहे की वैयक्तिक?",
    duplicate: "हा आधीचाच खर्च आहे की नवीन?",
    when: { yesterday: "कालची", today: "आजची", day_before_yesterday: "परवाची", last: "मागची" },
    cancel: (p) =>
      `${join(p.when ?? (p.amount || p.category ? undefined : "ती"), p.amount ? `${indianDigits(p.amount)} रुपयांची` : "", p.category)} नोंद रद्द करायची का?`,
    fieldLabel: { amount_inr: "रक्कम", category: "खर्च", payment_mode: "पेमेंट", place: "ठिकाण", quantity: "प्रमाण", vehicle: "गाडी नंबर" },
    check: (label, value) => `${label} ${value}, बरोबर आहे का?`,
    again: (label) => `${label} पुन्हा सांगा.`,
    entries: (c) => `${c} नोंदी`,
    yesOrNo: "हो किंवा नाही सांगा.",
    howPaid: "पैसे कसे दिले, रोख की यूपीआय?",
    noExpense: "ठीक आहे, कोणतीही नोंद नाही.",
    silence: "काही ऐकू आले नाही, पुन्हा बोला.",
    noise: "आवाज स्पष्ट आला नाही, पुन्हा बोला.",
    saved: "सेव्ह झाले.",
    discarded: "ठीक आहे, सेव्ह केले नाही. पुन्हा बोला.",
  },
  bn: {
    askAmount: (c) => (c ? `${c} বাবদ কত টাকা দিলেন?` : "কত টাকা দিলেন?"),
    askFreight: "ভাড়া কত পেলেন?",
    whichAmount: (a, b) => `${a} না ${b}?`,
    askCategory: (a) => (a ? `${a} কীসের জন্য দিলেন?` : "টাকাটা কীসের জন্য দিলেন?"),
    personal: "এটা ট্রিপের খরচ, না ব্যক্তিগত?",
    duplicate: "এটা কি আগেরটাই, না নতুন খরচ?",
    when: { yesterday: "গতকালের", today: "আজকের", day_before_yesterday: "পরশুর", last: "আগের" },
    cancel: (p) =>
      p.when || p.amount || p.category
        ? `${join(p.when, p.amount ? `${indianDigits(p.amount)} টাকার` : "", p.category)} এন্ট্রিটা বাতিল করব?`
        : "ওই এন্ট্রিটা বাতিল করব?",
    fieldLabel: { amount_inr: "টাকার অঙ্ক", category: "খরচ", payment_mode: "পেমেন্ট", place: "জায়গা", quantity: "পরিমাণ", vehicle: "গাড়ির নম্বর" },
    check: (label, value) => `${label} ${value}, ঠিক আছে?`,
    again: (label) => `${label} আবার বলুন।`,
    entries: (c) => `${c} এন্ট্রি`,
    yesOrNo: "হ্যাঁ বা না বলুন।",
    howPaid: "টাকা কীভাবে দিলেন, নগদ না ইউপিআই?",
    noExpense: "ঠিক আছে, কোনো এন্ট্রি নেই।",
    silence: "কিছু শোনা যায়নি, আবার বলুন।",
    noise: "আওয়াজ পরিষ্কার আসেনি, আবার বলুন।",
    saved: "সেভ হয়ে গেছে।",
    discarded: "ঠিক আছে, সেভ করিনি। আবার বলুন।",
  },
  te: {
    askAmount: (c) => (c ? `${c} కోసం ఎంత ఇచ్చారు?` : "ఎంత ఇచ్చారు?"),
    askFreight: "కిరాయి ఎంత వచ్చింది?",
    whichAmount: (a, b) => `${a} ఆ, లేక ${b} ఆ?`,
    askCategory: (a) => (a ? `${a} దేనికి ఇచ్చారు?` : "ఈ డబ్బులు దేనికి ఇచ్చారు?"),
    personal: "ఇది ట్రిప్ ఖర్చా, లేక పర్సనల్ ఖర్చా?",
    duplicate: "ఇది ముందు చెప్పిందేనా, లేక కొత్త ఖర్చా?",
    when: { yesterday: "నిన్నటి", today: "ఈరోజు", day_before_yesterday: "మొన్నటి", last: "ముందటి" },
    cancel: (p) =>
      p.when || p.amount || p.category
        ? `${join(p.when, p.amount ? `${spokenAmountJoined(p.amount)}` : "", p.category)} ఎంట్రీ క్యాన్సిల్ చేయాలా?`
        : "ఆ ఎంట్రీ క్యాన్సిల్ చేయాలా?",
    fieldLabel: { amount_inr: "మొత్తం", category: "ఖర్చు", payment_mode: "పేమెంట్", place: "ఊరు", quantity: "పరిమాణం", vehicle: "బండి నంబర్" },
    check: (label, value) => `${label} ${value}, సరేనా?`,
    again: (label) => `${label} మళ్ళీ చెప్పండి.`,
    entries: (c) => `${c} ఎంట్రీలు`,
    yesOrNo: "అవును లేదా కాదు చెప్పండి.",
    howPaid: "డబ్బు ఎలా ఇచ్చారు, క్యాష్ ఆ, యూపీఐ ఆ?",
    noExpense: "సరే, ఎంట్రీ ఏమీ లేదు.",
    silence: "ఏమీ వినిపించలేదు, మళ్ళీ చెప్పండి.",
    noise: "సరిగ్గా వినిపించలేదు, మళ్ళీ చెప్పండి.",
    saved: "సేవ్ అయ్యింది.",
    discarded: "సరే, సేవ్ చేయలేదు. మళ్ళీ చెప్పండి.",
  },
  ta: {
    // "<category> செலவு எவ்வளவு?" avoids Tamil case endings on loan words like டீசல்.
    askAmount: (c) => (c ? `${c} செலவு எவ்வளவு?` : "எவ்வளவு பணம் கொடுத்தீர்கள்?"),
    askFreight: "வாடகை எவ்வளவு வந்தது?",
    whichAmount: (a, b) => `${a} ரூபாயா, ${b} ரூபாயா?`,
    askCategory: (a) => (a ? `${a} எதற்காக?` : "இந்தப் பணம் எதற்காக?"),
    personal: "இது பயணச் செலவா, சொந்தச் செலவா?",
    duplicate: "இது முன்பு சொன்னதுதானா, புதிய செலவா?",
    when: { yesterday: "நேற்றைய", today: "இன்றைய", day_before_yesterday: "முந்தாநாள்", last: "முந்தைய" },
    cancel: (p) =>
      `${join(p.when ?? (p.amount || p.category ? undefined : "அந்த"), p.amount ? `${indianDigits(p.amount)} ரூபாய்` : "", p.category)} பதிவை ரத்து செய்யவா?`,
    fieldLabel: { amount_inr: "தொகை", category: "செலவு", payment_mode: "பணம் செலுத்திய முறை", place: "இடம்", quantity: "அளவு", vehicle: "வண்டி எண்" },
    check: (label, value) => `${label} ${value}, சரியா?`,
    again: (label) => `${label} மீண்டும் சொல்லுங்கள்.`,
    entries: (c) => `${c} பதிவுகள்`,
    yesOrNo: "ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள்.",
    howPaid: "பணம் எப்படிக் கொடுத்தீர்கள், ரொக்கமா, யுபிஐயா?",
    noExpense: "சரி, எந்தப் பதிவும் இல்லை.",
    silence: "எதுவும் கேட்கவில்லை, மீண்டும் சொல்லுங்கள்.",
    noise: "குரல் தெளிவாக இல்லை, மீண்டும் சொல்லுங்கள்.",
    saved: "சேமிக்கப்பட்டது.",
    discarded: "சரி, சேமிக்கவில்லை. மீண்டும் சொல்லுங்கள்.",
  },
  gu: {
    askAmount: (c) => (c ? `${c} માટે કેટલા પૈસા આપ્યા?` : "કેટલા પૈસા આપ્યા?"),
    askFreight: "કેટલું ભાડું મળ્યું?",
    whichAmount: (a, b) => `${a} કે ${b}?`,
    askCategory: (a) => (a ? `${a} શેના માટે આપ્યા?` : "આ પૈસા શેના માટે આપ્યા?"),
    personal: "આ ટ્રિપનો ખર્ચ છે કે અંગત?",
    duplicate: "આ પહેલાંવાળો જ છે કે નવો ખર્ચ?",
    when: { yesterday: "ગઈકાલની", today: "આજની", day_before_yesterday: "પરમદિવસની", last: "છેલ્લી" },
    cancel: (p) =>
      `${join(p.when ?? (p.amount || p.category ? undefined : "એ"), p.amount ? `${indianDigits(p.amount)} રૂપિયાની` : "", p.category)} એન્ટ્રી રદ કરું?`,
    fieldLabel: { amount_inr: "રકમ", category: "ખર્ચ", payment_mode: "પેમેન્ટ", place: "જગ્યા", quantity: "જથ્થો", vehicle: "ગાડી નંબર" },
    check: (label, value) => `${label} ${value}, બરાબર છે?`,
    again: (label) => `${label} ફરીથી કહો.`,
    entries: (c) => `${c} એન્ટ્રી`,
    yesOrNo: "હા કે ના બોલો.",
    howPaid: "પૈસા કેવી રીતે આપ્યા, રોકડા કે યુપીઆઈ?",
    noExpense: "બરાબર, કોઈ એન્ટ્રી નથી.",
    silence: "કંઈ સંભળાયું નહીં, ફરીથી બોલો.",
    noise: "અવાજ સ્પષ્ટ ન આવ્યો, ફરીથી બોલો.",
    saved: "સેવ થઈ ગયું.",
    discarded: "બરાબર, સેવ નથી કર્યું. ફરીથી બોલો.",
  },
  ur: {
    askAmount: (c) => (c ? `${c} کے کتنے پیسے دیے؟` : "کتنے پیسے دیے؟"),
    askFreight: "کتنا کرایہ ملا؟",
    whichAmount: (a, b) => `${a} یا ${b}؟`,
    askCategory: (a) => (a ? `${a} کس چیز کے لیے دیے؟` : "یہ پیسے کس چیز کے لیے دیے؟"),
    personal: "یہ ٹرپ کا خرچ ہے یا ذاتی؟",
    duplicate: "یہ پہلے والا ہی ہے، یا نیا خرچ؟",
    when: { yesterday: "کل والا", today: "آج والا", day_before_yesterday: "پرسوں والا", last: "پچھلا" },
    cancel: (p) =>
      p.when || p.amount || p.category
        ? `${join(p.when, p.amount ? `${indianDigits(p.amount)} روپے کا` : "", p.category)} منسوخ کر دیں؟`
        : "وہ اندراج منسوخ کر دیں؟",
    fieldLabel: { amount_inr: "رقم", category: "خرچ", payment_mode: "ادائیگی", place: "جگہ", quantity: "مقدار", vehicle: "گاڑی نمبر" },
    check: (label, value) => `${label} ${value}، ٹھیک ہے؟`,
    again: (label) => `${label} دوبارہ بتائیے۔`,
    entries: (c) => `${c} اندراج`,
    yesOrNo: "ہاں یا نہیں بولیے۔",
    howPaid: "پیسے کیسے دیے، نقد یا یو پی آئی؟",
    noExpense: "ٹھیک ہے، کوئی اندراج نہیں۔",
    silence: "کچھ سنائی نہیں دیا، پھر سے بولیے۔",
    noise: "آواز صاف نہیں آئی، پھر سے بولیے۔",
    saved: "محفوظ ہو گیا۔",
    discarded: "ٹھیک ہے، محفوظ نہیں کیا۔ پھر سے بولیے۔",
  },
  kn: {
    askAmount: (c) => (c ? `${c} ಖರ್ಚು ಎಷ್ಟು?` : "ಎಷ್ಟು ಹಣ ಕೊಟ್ಟಿರಿ?"),
    askFreight: "ಬಾಡಿಗೆ ಎಷ್ಟು ಬಂತು?",
    whichAmount: (a, b) => `${a} ಅಥವಾ ${b}?`,
    askCategory: (a) => (a ? `${a} ಯಾವುದಕ್ಕೆ ಕೊಟ್ಟಿರಿ?` : "ಈ ಹಣ ಯಾವುದಕ್ಕೆ ಕೊಟ್ಟಿರಿ?"),
    personal: "ಇದು ಟ್ರಿಪ್ ಖರ್ಚಾ, ಅಥವಾ ಸ್ವಂತ ಖರ್ಚಾ?",
    duplicate: "ಇದು ಹಿಂದಿನ ಎಂಟ್ರಿಯೇ, ಅಥವಾ ಹೊಸ ಖರ್ಚಾ?",
    when: { yesterday: "ನಿನ್ನೆಯ", today: "ಇವತ್ತಿನ", day_before_yesterday: "ಮೊನ್ನೆಯ", last: "ಹಿಂದಿನ" },
    cancel: (p) =>
      `${join(p.when ?? (p.amount || p.category ? undefined : "ಆ"), p.amount ? `${indianDigits(p.amount)} ರೂಪಾಯಿಯ` : "", p.category)} ಎಂಟ್ರಿ ರದ್ದು ಮಾಡಲಾ?`,
    fieldLabel: { amount_inr: "ಮೊತ್ತ", category: "ಖರ್ಚು", payment_mode: "ಪೇಮೆಂಟ್", place: "ಸ್ಥಳ", quantity: "ಪ್ರಮಾಣ", vehicle: "ಗಾಡಿ ನಂಬರ್" },
    check: (label, value) => `${label} ${value}, ಸರಿ ಇದೆಯಾ?`,
    again: (label) => `${label} ಮತ್ತೆ ಹೇಳಿ.`,
    entries: (c) => `${c} ಎಂಟ್ರಿಗಳು`,
    yesOrNo: "ಹೌದು ಅಥವಾ ಇಲ್ಲ ಅಂತ ಹೇಳಿ.",
    howPaid: "ಹಣ ಹೇಗೆ ಕೊಟ್ಟಿರಿ, ನಗದಾ ಅಥವಾ ಯುಪಿಐ?",
    noExpense: "ಸರಿ, ಯಾವುದೇ ಎಂಟ್ರಿ ಇಲ್ಲ.",
    silence: "ಏನೂ ಕೇಳಿಸಲಿಲ್ಲ, ಮತ್ತೆ ಹೇಳಿ.",
    noise: "ಧ್ವನಿ ಸ್ಪಷ್ಟವಾಗಿ ಬರಲಿಲ್ಲ, ಮತ್ತೆ ಹೇಳಿ.",
    saved: "ಸೇವ್ ಆಯಿತು.",
    discarded: "ಸರಿ, ಸೇವ್ ಮಾಡಲಿಲ್ಲ. ಮತ್ತೆ ಹೇಳಿ.",
  },
  ml: {
    askAmount: (c) => (c ? `${c} ചെലവ് എത്ര?` : "എത്ര രൂപ കൊടുത്തു?"),
    askFreight: "വാടക എത്ര കിട്ടി?",
    whichAmount: (a, b) => `${a} ആണോ, ${b} ആണോ?`,
    askCategory: (a) => (a ? `${a} എന്തിനാണ് കൊടുത്തത്?` : "ഈ പണം എന്തിനാണ് കൊടുത്തത്?"),
    personal: "ഇത് ട്രിപ്പ് ചെലവാണോ, സ്വന്തം ചെലവാണോ?",
    duplicate: "ഇത് മുമ്പ് പറഞ്ഞതു തന്നെയാണോ, അതോ പുതിയ ചെലവാണോ?",
    when: { yesterday: "ഇന്നലത്തെ", today: "ഇന്നത്തെ", day_before_yesterday: "മിനിഞ്ഞാന്നത്തെ", last: "കഴിഞ്ഞ" },
    cancel: (p) =>
      `${join(p.when ?? (p.amount || p.category ? undefined : "ആ"), p.amount ? `${indianDigits(p.amount)} രൂപയുടെ` : "", p.category)} എൻട്രി റദ്ദാക്കട്ടെ?`,
    fieldLabel: { amount_inr: "തുക", category: "ചെലവ്", payment_mode: "പേയ്മെന്റ്", place: "സ്ഥലം", quantity: "അളവ്", vehicle: "വണ്ടി നമ്പർ" },
    check: (label, value) => `${label} ${value}, ശരിയാണോ?`,
    again: (label) => `${label} വീണ്ടും പറയൂ.`,
    entries: (c) => `${c} എൻട്രികൾ`,
    yesOrNo: "അതെ അല്ലെങ്കിൽ ഇല്ല എന്ന് പറയൂ.",
    howPaid: "പണം എങ്ങനെ കൊടുത്തു, ക്യാഷ് ആണോ യുപിഐ ആണോ?",
    noExpense: "ശരി, എൻട്രി ഒന്നുമില്ല.",
    silence: "ഒന്നും കേട്ടില്ല, വീണ്ടും പറയൂ.",
    noise: "ശബ്ദം വ്യക്തമായില്ല, വീണ്ടും പറയൂ.",
    saved: "സേവ് ചെയ്തു.",
    discarded: "ശരി, സേവ് ചെയ്തില്ല. വീണ്ടും പറയൂ.",
  },
  en: {
    askAmount: (c) => (c ? `How much did you pay for ${c.toLowerCase()}?` : "How much did you pay?"),
    askFreight: "How much freight did you get?",
    whichAmount: (a, b) => `${a} or ${b}?`,
    askCategory: (a) => (a ? `What were the ${a} for?` : "What was the money for?"),
    personal: "Is this a trip expense or personal?",
    duplicate: "Is this the same as the last one, or a new expense?",
    when: { yesterday: "yesterday's", today: "today's", day_before_yesterday: "the day before yesterday's", last: "the last" },
    cancel: (p) =>
      `Cancel ${join(p.when ?? "that", p.amount ? `${indianDigits(p.amount)} rupee` : "", p.category?.toLowerCase())} entry?`,
    fieldLabel: { amount_inr: "Amount", category: "Expense", payment_mode: "Payment", place: "Place", quantity: "Quantity", vehicle: "Vehicle number" },
    check: (label, value) => `${label} ${value}, is that right?`,
    again: (label) => `Please say the ${label.toLowerCase()} again.`,
    entries: (c) => `${capitalise(c)} entries`,
    yesOrNo: "Please say yes or no.",
    howPaid: "How did you pay, cash or UPI?",
    noExpense: "Okay, no entry.",
    silence: "I didn't hear anything. Please speak again.",
    noise: "The voice wasn't clear. Please speak again.",
    saved: "Saved.",
    discarded: "Okay, not saved. Please speak again.",
  },
};

/** Telugu amount before a noun: "రెండు వేల రూపాయల" (joining form of రూపాయలు). */
function spokenAmountJoined(n: number): string {
  return spokenAmount(n, "te").replace(/రూపాయలు$/, "రూపాయల");
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const isWhen = (w: unknown): w is When =>
  w === "yesterday" || w === "today" || w === "day_before_yesterday" || w === "last";

/** The value of one field, as it should be said ("ग्यारह हज़ार चार सौ रुपये", "यूपीआई", "120 लीटर"). */
export function fieldValueSpeech(field: CheckField, entry: Partial<ParsedEntry>, lang: AppLang): string | null {
  const lex = lexicon(lang);
  switch (field) {
    case "amount_inr":
      return typeof entry.amount_inr === "number" && entry.amount_inr > 0 ? spokenAmount(entry.amount_inr, lang) : null;
    case "category":
      return entry.category ? lex.categories[entry.category] : null;
    case "payment_mode":
      return entry.payment_mode && entry.payment_mode !== "unknown" ? lex.payments[entry.payment_mode] : null;
    case "place":
      return entry.place?.trim() ? placeName(entry.place, lang) : null;
    case "quantity": {
      if (typeof entry.quantity !== "number" || entry.quantity <= 0) return null;
      const litres = !entry.unit || /^l/i.test(entry.unit);
      return litres ? `${indianDigits(entry.quantity)} ${lex.litres}` : indianDigits(entry.quantity);
    }
    case "vehicle":
      return entry.vehicle?.trim() ? speakPlate(entry.vehicle, lang) : null;
    default:
      return null;
  }
}

/**
 * Everything the dialogue says that is not a read-back, in `lang`'s own script.
 * Missing vars fall back to the short generic form of the same question
 * ("कितने पैसे दिए?"), so this never returns an empty string.
 */
export function questionSpeech(kind: QuestionKind, lang: AppLang, vars: QuestionVars = {}): string {
  const p = PHRASES[lang] ?? PHRASES.hi;
  const lex = lexicon(lang);
  const category = vars.category ? lex.categories[vars.category] : undefined;
  switch (kind) {
    case "missing_amount":
      return vars.category === "freight_received" ? p.askFreight : p.askAmount(category);
    case "two_amounts": {
      const [a, b] = vars.amounts ?? [];
      if (!a || !b) return p.askAmount(category);
      return capitaliseIfLatin(p.whichAmount(spokenNumber(a, lang), spokenNumber(b, lang)));
    }
    case "missing_category":
      return p.askCategory(vars.amount ? spokenAmount(vars.amount, lang) : undefined);
    case "personal_or_trip":
      return p.personal;
    case "duplicate":
      return p.duplicate;
    case "cancel_confirm":
      return p.cancel({ when: isWhen(vars.when) ? p.when[vars.when] : undefined, amount: vars.amount, category }, lang);
    case "uncertain_field": {
      const field = vars.field ?? "amount_inr";
      const label = p.fieldLabel[field];
      const value = vars.entry ? fieldValueSpeech(field, vars.entry, lang) : null;
      return value ? p.check(label, value) : p.again(label);
    }
    case "yes_or_no":
      return p.yesOrNo;
    case "no_expense":
      return p.noExpense;
    case "silence":
      return p.silence;
    case "noise":
      return p.noise;
    case "saved":
      return p.saved;
    case "discarded":
      return p.discarded;
    default:
      return p.yesOrNo;
  }
}

/** "2,000 or 2,500?" stays as is; only a sentence starting with a Latin letter is capitalised. */
function capitaliseIfLatin(s: string): string {
  return /^[a-z]/.test(s) ? capitalise(s) : s;
}

// ---------------------------------------------------------------------------
// Read-back
// ---------------------------------------------------------------------------

/** One entry: "डीज़ल, ग्यारह हज़ार चार सौ रुपये, यूपीआई, नागपुर". Unknown payment is left out (the card says "Not said"). */
/** One bill paid two ways: the category and total, then each part with how it was paid. */
function billSpeech(parts: readonly ParsedEntry[], lang: AppLang): string {
  const lex = lexicon(lang);
  const total = billTotal(parts);
  const pieces = [lex.categories[total.category], spokenAmount(total.amount_inr, lang)];
  for (const part of parts) {
    const how = part.payment_mode !== "unknown" ? lex.payments[part.payment_mode] : "";
    pieces.push([spokenAmount(part.amount_inr, lang), how].filter(Boolean).join(" "));
  }
  const place = total.place?.trim();
  if (place) pieces.push(placeName(place, lang));
  return pieces.join(lex.comma);
}

/** One entry, or the parts of one bill said as one: "डीज़ल, दो हज़ार रुपये, साढ़े सात सौ कैश, …". */
export function unitSpeech(parts: readonly ParsedEntry[], lang: AppLang): string {
  return parts.length === 1 ? entrySpeech(parts[0], lang) : billSpeech(parts, lang);
}

export function entrySpeech(entry: ParsedEntry, lang: AppLang): string {
  const lex = lexicon(lang);
  const parts = [lex.categories[entry.category], spokenAmount(entry.amount_inr, lang)];
  if (entry.payment_mode !== "unknown" && lex.payments[entry.payment_mode]) parts.push(lex.payments[entry.payment_mode]);
  const place = entry.place?.trim();
  if (place) parts.push(placeName(place, lang));
  return parts.join(lex.comma);
}

/**
 * The read-back before saving, ending with "Is that right?" in `lang`.
 * One entry:   "डीज़ल, ग्यारह हज़ार चार सौ रुपये, यूपीआई, नागपुर। ठीक है?"
 * Several:     "दो एंट्री: खाना, साठ रुपये; खाना, दो सौ बीस रुपये। ठीक है?"
 * No entries:  "" (nothing to confirm).
 */
export function readbackSpeech(entries: readonly ParsedEntry[], lang: AppLang, bills?: Bills): string {
  return entriesThen(entries, lang, lexicon(lang).confirm, bills);
}

/** The entries, then "how did you pay?" instead of "is that right?". */
export function howPaidSpeech(entries: readonly ParsedEntry[], lang: AppLang): string {
  return entriesThen(entries, lang, (PHRASES[lang] ?? PHRASES.hi).howPaid);
}

function entriesThen(entries: readonly ParsedEntry[], lang: AppLang, question: string, bills?: Bills): string {
  if (!entries.length) return "";
  const lex = lexicon(lang);
  const p = PHRASES[lang] ?? PHRASES.hi;
  // A bill paid two ways is read as one: "Diesel, 1,500 rupees, 500 rupees cash, 1,000 rupees UPI".
  const phrases = billUnits(entries, bills).map((parts) => (parts.length === 1 ? entrySpeech(parts[0], lang) : billSpeech(parts, lang)));
  const body =
    phrases.length === 1
      ? phrases[0]
      : `${p.entries(spokenCount(phrases.length, lang))}: ${phrases.join(lex.semicolon)}`;
  return `${body}${lex.stop} ${question}`;
}

/** The second (last) ask after an unclear reply: "हाँ या नहीं बोलिए। <read-back>". */
export function reaskSpeech(entries: readonly ParsedEntry[], lang: AppLang, bills?: Bills): string {
  const text = readbackSpeech(entries, lang, bills);
  return text ? `${questionSpeech("yes_or_no", lang)} ${text}` : "";
}
