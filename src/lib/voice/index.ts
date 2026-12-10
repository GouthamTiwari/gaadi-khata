// Spoken text in the ten app languages: the stable API other tasks call
// (Task 18 screens, Task 11 demo, the dialogue). Pure and client-safe.
// The ElevenLabs server code is in ./elevenlabs.ts and is NOT exported here,
// so client bundles never pull in node:fs or node:crypto.
//
//   readbackSpeech(entries, lang)       "डीज़ल, ग्यारह हज़ार चार सौ रुपये, यूपीआई, नागपुर। ठीक है?"
//   questionSpeech(kind, lang, vars)    "डीज़ल के कितने पैसे दिए?"
//   summarySpeech(input, lang)          "आज का हिसाब। ट्रक चार पाँच दो एक ने आज …"
//   speakPlate(plate, lang)             "टी एस, शून्य आठ, यू ए, चार पाँच दो एक"
export { LEXICON, lexicon, placeName, type Lexicon, type SpokenPayment } from "./lexicon";
export { hindiWords, indianDigits, spokenAmount, spokenCount, spokenNumber, teluguWords, WORD_AMOUNT_LANGS } from "./numbers";
export { codeGroups, speakCode, speakPlate } from "./plate";
export {
  QUESTION_KINDS,
  entrySpeech,
  fieldValueSpeech,
  questionSpeech,
  reaskSpeech,
  howPaidSpeech,
  readbackSpeech,
  type CheckField,
  type QuestionKind,
  type QuestionVars,
  type When,
} from "./phrases";
export { SUMMARY_PHRASES, type SummaryPhrases } from "./summary-phrases";
export { MAX_TTS_CHARS, chunkSpeech } from "./chunks";
export { buildSummary, summarySpeech } from "@/lib/summary";
