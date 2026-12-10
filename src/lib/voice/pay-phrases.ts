// How the app reads the driver his own pay: whole sentences in his language.
// Amounts arrive as they are spoken ("एक हज़ार पाँच सौ रुपये").

import type { AppLang } from "@/lib/langs";
import { spokenAmount, spokenNumber } from "./numbers";

export interface PayPhrases {
  soFar: string;
  reward: string;
  get: string;
  give: string;
  even: string;
  settledGet: string;
  settledGive: string;
  settledEven: string;
  inam: string;
}

export const PAY_PHRASES: Record<AppLang, PayPhrases> = {
  en: {
    soFar: "Your bhatta for {days} days so far is {amount}.",
    reward: "Every litre of diesel you save gives you {amount}.",
    get: "If the trip were settled now, you would get {amount}.",
    give: "If the trip were settled now, you would return {amount}.",
    even: "If the trip were settled now, nothing would be due.",
    settledGet: "Your trip is settled. You get {amount}.",
    settledGive: "Your trip is settled. You return {amount}.",
    settledEven: "Your trip is settled. Nothing is due.",
    inam: "Well done! You saved {litres} litres of diesel. Your reward is {amount}.",
  },
  hi: {
    soFar: "अभी तक {days} दिन का भत्ता {amount} हुआ है।",
    reward: "हर लीटर डीज़ल बचाने पर आपको {amount} मिलेंगे।",
    get: "अगर अभी हिसाब हो, तो आपको {amount} मिलेंगे।",
    give: "अगर अभी हिसाब हो, तो आप {amount} लौटाएँगे।",
    even: "अगर अभी हिसाब हो, तो कुछ लेना-देना नहीं।",
    settledGet: "आपकी ट्रिप का हिसाब हो गया। आपको {amount} मिलेंगे।",
    settledGive: "आपकी ट्रिप का हिसाब हो गया। आप {amount} लौटाएँगे।",
    settledEven: "आपकी ट्रिप का हिसाब हो गया। कुछ लेना-देना नहीं।",
    inam: "शाबाश! आपने {litres} लीटर डीज़ल बचाया। आपका इनाम {amount} है।",
  },
  mr: {
    soFar: "आतापर्यंत {days} दिवसांचा भत्ता {amount} झाला आहे.",
    reward: "प्रत्येक लिटर डिझेल वाचवल्यावर तुम्हाला {amount} मिळतील.",
    get: "आत्ता हिशोब केला तर तुम्हाला {amount} मिळतील.",
    give: "आत्ता हिशोब केला तर तुम्ही {amount} परत द्याल.",
    even: "आत्ता हिशोब केला तर काही देणे-घेणे नाही.",
    settledGet: "तुमच्या ट्रिपचा हिशोब झाला. तुम्हाला {amount} मिळतील.",
    settledGive: "तुमच्या ट्रिपचा हिशोब झाला. तुम्ही {amount} परत द्याल.",
    settledEven: "तुमच्या ट्रिपचा हिशोब झाला. काही देणे-घेणे नाही.",
    inam: "शाब्बास! तुम्ही {litres} लिटर डिझेल वाचवले. तुमचे बक्षीस {amount} आहे.",
  },
  bn: {
    soFar: "এখন পর্যন্ত {days} দিনের ভাতা {amount}।",
    reward: "প্রতি লিটার ডিজেল বাঁচালে আপনি {amount} পাবেন।",
    get: "এখন হিসাব হলে আপনি {amount} পাবেন।",
    give: "এখন হিসাব হলে আপনি {amount} ফেরত দেবেন।",
    even: "এখন হিসাব হলে কোনো লেনদেন নেই।",
    settledGet: "আপনার ট্রিপের হিসাব হয়ে গেছে। আপনি {amount} পাবেন।",
    settledGive: "আপনার ট্রিপের হিসাব হয়ে গেছে। আপনি {amount} ফেরত দেবেন।",
    settledEven: "আপনার ট্রিপের হিসাব হয়ে গেছে। কোনো লেনদেন নেই।",
    inam: "শাবাশ! আপনি {litres} লিটার ডিজেল বাঁচিয়েছেন। আপনার পুরস্কার {amount}।",
  },
  te: {
    soFar: "ఇప్పటివరకు {days} రోజుల బత్తా {amount}.",
    reward: "ప్రతి లీటర్ డీజిల్ ఆదా చేస్తే మీకు {amount} వస్తుంది.",
    get: "ఇప్పుడు లెక్క చేస్తే మీకు {amount} వస్తుంది.",
    give: "ఇప్పుడు లెక్క చేస్తే మీరు {amount} తిరిగి ఇవ్వాలి.",
    even: "ఇప్పుడు లెక్క చేస్తే ఇచ్చిపుచ్చుకోవడం లేదు.",
    settledGet: "మీ ట్రిప్ లెక్క అయిపోయింది. మీకు {amount} వస్తుంది.",
    settledGive: "మీ ట్రిప్ లెక్క అయిపోయింది. మీరు {amount} తిరిగి ఇవ్వాలి.",
    settledEven: "మీ ట్రిప్ లెక్క అయిపోయింది. ఇచ్చిపుచ్చుకోవడం లేదు.",
    inam: "శభాష్! మీరు {litres} లీటర్ల డీజిల్ ఆదా చేశారు. మీ బహుమతి {amount}.",
  },
  ta: {
    soFar: "இதுவரை {days} நாள் பேட்டா {amount}.",
    reward: "சேமிக்கும் ஒவ்வொரு லிட்டர் டீசலுக்கும் உங்களுக்கு {amount} கிடைக்கும்.",
    get: "இப்போது கணக்கு முடித்தால் உங்களுக்கு {amount} கிடைக்கும்.",
    give: "இப்போது கணக்கு முடித்தால் நீங்கள் {amount} திருப்பித் தர வேண்டும்.",
    even: "இப்போது கணக்கு முடித்தால் கொடுக்கல் வாங்கல் இல்லை.",
    settledGet: "உங்கள் பயணக் கணக்கு முடிந்தது. உங்களுக்கு {amount} கிடைக்கும்.",
    settledGive: "உங்கள் பயணக் கணக்கு முடிந்தது. நீங்கள் {amount} திருப்பித் தர வேண்டும்.",
    settledEven: "உங்கள் பயணக் கணக்கு முடிந்தது. கொடுக்கல் வாங்கல் இல்லை.",
    inam: "சபாஷ்! நீங்கள் {litres} லிட்டர் டீசல் சேமித்தீர்கள். உங்கள் பரிசு {amount}.",
  },
  gu: {
    soFar: "અત્યાર સુધી {days} દિવસનું ભથ્થું {amount} થયું છે.",
    reward: "દરેક લિટર ડીઝલ બચાવવા પર તમને {amount} મળશે.",
    get: "હમણાં હિસાબ થાય તો તમને {amount} મળશે.",
    give: "હમણાં હિસાબ થાય તો તમે {amount} પાછા આપશો.",
    even: "હમણાં હિસાબ થાય તો કંઈ લેવડ-દેવડ નથી.",
    settledGet: "તમારી ટ્રિપનો હિસાબ થઈ ગયો. તમને {amount} મળશે.",
    settledGive: "તમારી ટ્રિપનો હિસાબ થઈ ગયો. તમે {amount} પાછા આપશો.",
    settledEven: "તમારી ટ્રિપનો હિસાબ થઈ ગયો. કંઈ લેવડ-દેવડ નથી.",
    inam: "શાબાશ! તમે {litres} લિટર ડીઝલ બચાવ્યું. તમારું ઇનામ {amount} છે.",
  },
  ur: {
    soFar: "ابھی تک {days} دن کا بھتہ {amount} ہوا ہے۔",
    reward: "ہر لیٹر ڈیزل بچانے پر آپ کو {amount} ملیں گے۔",
    get: "اگر ابھی حساب ہو، تو آپ کو {amount} ملیں گے۔",
    give: "اگر ابھی حساب ہو، تو آپ {amount} لوٹائیں گے۔",
    even: "اگر ابھی حساب ہو، تو کوئی لین دین نہیں۔",
    settledGet: "آپ کی ٹرپ کا حساب ہو گیا۔ آپ کو {amount} ملیں گے۔",
    settledGive: "آپ کی ٹرپ کا حساب ہو گیا۔ آپ {amount} لوٹائیں گے۔",
    settledEven: "آپ کی ٹرپ کا حساب ہو گیا۔ کوئی لین دین نہیں۔",
    inam: "شاباش! آپ نے {litres} لیٹر ڈیزل بچایا۔ آپ کا انعام {amount} ہے۔",
  },
  kn: {
    soFar: "ಇಲ್ಲಿಯವರೆಗೆ {days} ದಿನದ ಭತ್ಯೆ {amount}.",
    reward: "ಉಳಿಸುವ ಪ್ರತಿ ಲೀಟರ್ ಡೀಸೆಲ್‌ಗೆ ನಿಮಗೆ {amount} ಸಿಗುತ್ತದೆ.",
    get: "ಈಗ ಲೆಕ್ಕ ಮಾಡಿದರೆ ನಿಮಗೆ {amount} ಸಿಗುತ್ತದೆ.",
    give: "ಈಗ ಲೆಕ್ಕ ಮಾಡಿದರೆ ನೀವು {amount} ಹಿಂದಿರುಗಿಸಬೇಕು.",
    even: "ಈಗ ಲೆಕ್ಕ ಮಾಡಿದರೆ ಕೊಡು-ಕೊಳ್ಳು ಇಲ್ಲ.",
    settledGet: "ನಿಮ್ಮ ಟ್ರಿಪ್ ಲೆಕ್ಕ ಮುಗಿಯಿತು. ನಿಮಗೆ {amount} ಸಿಗುತ್ತದೆ.",
    settledGive: "ನಿಮ್ಮ ಟ್ರಿಪ್ ಲೆಕ್ಕ ಮುಗಿಯಿತು. ನೀವು {amount} ಹಿಂದಿರುಗಿಸಬೇಕು.",
    settledEven: "ನಿಮ್ಮ ಟ್ರಿಪ್ ಲೆಕ್ಕ ಮುಗಿಯಿತು. ಕೊಡು-ಕೊಳ್ಳು ಇಲ್ಲ.",
    inam: "ಶಭಾಷ್! ನೀವು {litres} ಲೀಟರ್ ಡೀಸೆಲ್ ಉಳಿಸಿದಿರಿ. ನಿಮ್ಮ ಬಹುಮಾನ {amount}.",
  },
  ml: {
    soFar: "ഇതുവരെ {days} ദിവസത്തെ ബത്ത {amount}.",
    reward: "ലാഭിക്കുന്ന ഓരോ ലിറ്റർ ഡീസലിനും നിങ്ങൾക്ക് {amount} കിട്ടും.",
    get: "ഇപ്പോൾ കണക്ക് തീർത്താൽ നിങ്ങൾക്ക് {amount} കിട്ടും.",
    give: "ഇപ്പോൾ കണക്ക് തീർത്താൽ നിങ്ങൾ {amount} തിരികെ നൽകണം.",
    even: "ഇപ്പോൾ കണക്ക് തീർത്താൽ കൊടുക്കൽ വാങ്ങൽ ഇല്ല.",
    settledGet: "നിങ്ങളുടെ ട്രിപ്പ് കണക്ക് തീർന്നു. നിങ്ങൾക്ക് {amount} കിട്ടും.",
    settledGive: "നിങ്ങളുടെ ട്രിപ്പ് കണക്ക് തീർന്നു. നിങ്ങൾ {amount} തിരികെ നൽകണം.",
    settledEven: "നിങ്ങളുടെ ട്രിപ്പ് കണക്ക് തീർന്നു. കൊടുക്കൽ വാങ്ങൽ ഇല്ല.",
    inam: "ശഭാഷ്! നിങ്ങൾ {litres} ലിറ്റർ ഡീസൽ ലാഭിച്ചു. നിങ്ങളുടെ സമ്മാനം {amount}.",
  },
};

type Vars = { amount?: number; days?: number; litres?: number };

/** One sentence with its numbers said the way people say them. */
export function paySentence(lang: AppLang, key: keyof PayPhrases, vars: Vars): string {
  return PAY_PHRASES[lang][key].replace(/\{(\w+)\}/g, (_, k: string) => {
    if (k === "amount") return spokenAmount(vars.amount ?? 0, lang);
    if (k === "litres") return spokenNumber(Math.round(vars.litres ?? 0), lang);
    if (k === "days") return spokenNumber(vars.days ?? 0, lang);
    return "";
  });
}
