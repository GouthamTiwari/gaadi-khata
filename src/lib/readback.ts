// Read-back: the one sentence the app speaks (and shows) before saving, so the
// driver can hear exactly what is about to go into the ledger and say yes/no.
// Pure functions only (no browser, no DB), so it runs in tests and on the client.
//
// Since Task 19 (v2) the read-back is written in the driver's own script for
// all ten app languages ("डीज़ल, ग्यारह हज़ार चार सौ रुपये, यूपीआई, नागपुर।
// ठीक है?"), because voices read native script correctly and romanised text
// badly. The wording lives in src/lib/voice/; this file keeps the names the
// driver screen already imports (Task 07) so it keeps working unchanged.
//
// What is said must match the cards: category, amount, payment mode (left out
// when the driver did not say one, as the card shows "Not said") and place.
import { APP_LANGS, isAppLang, type AppLang } from "@/lib/langs";
import type { Lang, ParsedEntry, PaymentMode } from "@/lib/types";
import { lexicon } from "@/lib/voice/lexicon";
import { spokenAmount } from "@/lib/voice/numbers";
import { entrySpeech, questionSpeech, reaskSpeech, readbackSpeech } from "@/lib/voice/phrases";

/**
 * The two languages the Task 08 dialogue still builds its own lines in. Kept
 * narrow so dialogue.ts type-checks unchanged; the read-back itself now speaks
 * every app language (see `buildReadback`).
 */
export type ReadbackLang = "hi" | "te";

/** Legacy dialogue language: Telugu stays Telugu, everything else Hindi (as before v2). */
export function readbackLang(lang: Lang | AppLang): ReadbackLang {
  return lang === "te" ? "te" : "hi";
}

/** Any language code → an app language for the spoken text; unknown → Hindi. */
function voiceLang(lang: Lang | AppLang): AppLang {
  return isAppLang(lang) ? lang : "hi";
}

const byLang = (pick: (lang: AppLang) => string) =>
  Object.fromEntries(APP_LANGS.map(({ code }) => [code, pick(code)])) as Record<AppLang, string>;

/** The closing question ("ठीक है?", "సరేనా?"). */
export const CONFIRM_QUESTION: Record<AppLang, string> = byLang((l) => lexicon(l).confirm);

/** Asked once more when the reply was not a clear yes or no. */
export const REASK_PREFIX: Record<AppLang, string> = byLang((l) => questionSpeech("yes_or_no", l));

/** Said after a successful save, and after a discard. */
export const SAVED_LINE: Record<AppLang, string> = byLang((l) => questionSpeech("saved", l));
export const DISCARDED_LINE: Record<AppLang, string> = byLang((l) => questionSpeech("discarded", l));

/** Spoken payment word for a mode, or null when it should not be spoken. */
export function paymentWord(mode: PaymentMode, lang: Lang | AppLang): string | null {
  if (mode === "unknown") return null;
  return lexicon(voiceLang(lang)).payments[mode] ?? null;
}

/** "ग्यारह हज़ार चार सौ रुपये" / "పదకొండు వేల నాలుగు వందల రూపాయలు" / "11,400 টাকা". */
export function amountPhrase(amountInr: number, lang: Lang | AppLang): string {
  return spokenAmount(amountInr, voiceLang(lang));
}

/** One entry: "डीज़ल, ग्यारह हज़ार चार सौ रुपये, यूपीआई, नागपुर". */
export function entryPhrase(entry: ParsedEntry, lang: Lang | AppLang): string {
  return entrySpeech(entry, voiceLang(lang));
}

/**
 * The whole read-back for one utterance, ending with the confirm question.
 * One entry:  "डीज़ल, ग्यारह हज़ार चार सौ रुपये, यूपीआई, नागपुर। ठीक है?"
 * Two or more: "दो एंट्री: खाना, साठ रुपये; खाना, दो सौ बीस रुपये। ठीक है?"
 * No entries: "" (nothing to confirm).
 */
export function buildReadback(entries: readonly ParsedEntry[], lang: Lang | AppLang): string {
  return readbackSpeech(entries, voiceLang(lang));
}

/** The second (and last) ask after an unclear reply: "हाँ या नहीं बोलिए। <read-back>". */
export function buildReask(entries: readonly ParsedEntry[], lang: Lang | AppLang): string {
  return reaskSpeech(entries, voiceLang(lang));
}

export { readbackSpeech };
