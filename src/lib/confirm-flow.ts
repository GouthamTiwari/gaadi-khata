// Pure decisions for the read-back → haan/nahi step. Kept out of the React
// screen so the rules that guard "never save without a yes" are unit-tested.
import { parse } from "@/lib/parser";
import type { Lang } from "@/lib/types";

export type ReplyDecision = "yes" | "no" | "other";

/**
 * What a whole reply means. Only the parser's confirm intents count, judged on
 * the FULL reply: "sari kaadu", "theek nahi hai", "haan nahi nahi" are not a
 * yes even though their first word is.
 */
export function decideReply(text: string, lang: Lang): ReplyDecision {
  const { intent } = parse(text, lang);
  return intent === "confirm_yes" ? "yes" : intent === "confirm_no" ? "no" : "other";
}

/** The text a confirm reply is judged on: everything heard, settled words plus the current guess. */
export function replyText(heard: { finalText: string; interimText: string }): string {
  return [heard.finalText, heard.interimText]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" ");
}

/**
 * While listening for haan/nahi: may we stop early? Only when the SETTLED text
 * is a clear yes/no and nothing more is still being guessed. An interim "sari"
 * (which may become "sari kaadu") never stops listening. The screen then waits
 * a short settle time and re-checks, so a word said right after still counts.
 */
export function canStopEarly(heard: { finalText: string; interimText: string }, lang: Lang): boolean {
  if (heard.interimText.trim() !== "") return false;
  if (heard.finalText.trim() === "") return false;
  return decideReply(heard.finalText, lang) !== "other";
}

/**
 * The reply to act on when listening ends. The recogniser's final transcript can
 * miss trailing interim words (a stop mid-sentence), so the longest text heard
 * is used: "sari" + interim "kaadu" is judged as "sari kaadu" (not a yes).
 */
export function finalReplyText(transcript: string, lastHeard: string): string {
  const t = transcript.trim();
  const h = lastHeard.trim();
  return h.length > t.length ? h : t;
}

/**
 * ✓ (or a spoken yes) saves only the review that is on screen now. A tap or a
 * late yes that belongs to an older review (replaced by a newer utterance) is
 * dropped, and nothing is saved twice while a save is running.
 */
export function canSaveReview(current: { id: number; step: string } | null, reviewId: number): boolean {
  return current !== null && current.id === reviewId && current.step !== "saving";
}
