// Read-back: the one sentence the app speaks (and shows) before saving, so the
// driver can hear exactly what is about to go into the ledger and say haan/nahi.
// Pure functions only (no browser, no DB), so it runs in tests and on the client.
//
// What is said must match the cards: category, amount (in words), payment mode
// (left out when the driver did not say one, as the card shows "Not said") and
// place. Number words and category words come from the parser, so what the app
// says is the same vocabulary the parser understands.
import { amountToWords, categoryLabel } from "@/lib/parser";
import type { Lang, ParsedEntry, PaymentMode } from "@/lib/types";

/** Spoken languages. English drivers hear the Hindi/Hinglish read-back (the app speaks Hindi). */
export type ReadbackLang = "hi" | "te";

export function readbackLang(lang: Lang): ReadbackLang {
  return lang === "te" ? "te" : "hi";
}

/** The closing question. "Sare" is the parser's own Telugu yes-word, so the prompt echoes the expected answer. */
export const CONFIRM_QUESTION: Record<ReadbackLang, string> = {
  hi: "Theek hai?",
  te: "Sare na?",
};

/** Asked once more when the reply was not a clear yes or no. */
export const REASK_PREFIX: Record<ReadbackLang, string> = {
  hi: "Haan ya nahi boliye.",
  te: "Avunu leka kaadu cheppandi.",
};

/** Said after a successful save, and after a discard. */
export const SAVED_LINE: Record<ReadbackLang, string> = {
  hi: "Save ho gaya.",
  te: "Save ayyindi.",
};
export const DISCARDED_LINE: Record<ReadbackLang, string> = {
  hi: "Theek hai, save nahi kiya. Phir se boliye.",
  te: "Sare, save cheyyaledu. Malli cheppandi.",
};

/** Spoken payment words. `unknown` is never spoken (the card says "Not said"). */
const PAYMENT_WORDS: Record<ReadbackLang, Record<Exclude<PaymentMode, "unknown">, string>> = {
  hi: { cash: "cash", upi: "UPI", card: "card", fastag: "FASTag", bank_transfer: "bank transfer", credit: "udhaar" },
  te: { cash: "cash", upi: "UPI", card: "card", fastag: "FASTag", bank_transfer: "bank transfer", credit: "appu" },
};

const RUPEE_WORD: Record<ReadbackLang, string> = { hi: "rupaye", te: "rupayalu" };

/** "N entries" before a list of several spends. */
function countIntro(count: number, lang: ReadbackLang): string {
  return lang === "te" ? `${capitalise(amountToWords(count, "te"))} entries:` : `${capitalise(amountToWords(count, "hi"))} entry:`;
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Spoken payment word for a mode, or null when it should not be spoken. */
export function paymentWord(mode: PaymentMode, lang: Lang): string | null {
  if (mode === "unknown") return null;
  return PAYMENT_WORDS[readbackLang(lang)][mode] ?? null;
}

/** "gyarah hazaar chaar sau rupaye" / "padakondu vela nalugu vandalu rupayalu". */
export function amountPhrase(amountInr: number, lang: Lang): string {
  const l = readbackLang(lang);
  return `${amountToWords(amountInr, l)} ${RUPEE_WORD[l]}`;
}

/** One entry: "Diesel, gyarah hazaar chaar sau rupaye, UPI, Nagpur". */
export function entryPhrase(entry: ParsedEntry, lang: Lang): string {
  const l = readbackLang(lang);
  const parts = [categoryLabel(entry.category, l), amountPhrase(entry.amount_inr, l)];
  const pay = paymentWord(entry.payment_mode, l);
  if (pay) parts.push(pay);
  const place = entry.place?.trim();
  if (place) parts.push(place);
  return parts.join(", ");
}

/**
 * The whole read-back for one utterance, ending with the confirm question.
 * One entry:  "Diesel, gyarah hazaar chaar sau rupaye, UPI, Nagpur. Theek hai?"
 * Two or more: "Do entry: Khana, saath rupaye; Khana, do sau bees rupaye. Theek hai?"
 * No entries: "" (nothing to confirm).
 */
export function buildReadback(entries: readonly ParsedEntry[], lang: Lang): string {
  if (!entries.length) return "";
  const l = readbackLang(lang);
  const phrases = entries.map((e) => entryPhrase(e, l));
  const body = phrases.length === 1 ? phrases[0] : `${countIntro(phrases.length, l)} ${phrases.join("; ")}`;
  return `${body}. ${CONFIRM_QUESTION[l]}`;
}

/** The second (and last) ask after an unclear reply: "Haan ya nahi boliye. <read-back>". */
export function buildReask(entries: readonly ParsedEntry[], lang: Lang): string {
  const text = buildReadback(entries, lang);
  return text ? `${REASK_PREFIX[readbackLang(lang)]} ${text}` : "";
}
