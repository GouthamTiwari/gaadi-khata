// Built-in rule parser: transcript → ParseResult, with no network and no keys.
// This is what runs when no AI key is set, and what the AI path is checked
// against. Pure functions only; no I/O.
import type { Lang, ParseResult } from "@/lib/types";
import { analyse } from "./analysis";
import { buildEntries, type Pending } from "./entries";
import { correctionTarget, detectIntent, emptyResult } from "./intents";
import { askAmount, askCategory, askPersonal, askWhichAmount } from "./questions";

/** Most urgent question first: personal money must never land in the trip ledger. */
const PRIORITY: Pending["type"][] = ["personal_or_trip", "two_amounts", "missing_amount", "missing_category"];

export function parse(transcript: string, lang: Lang = "hi"): ParseResult {
  // Callers pass request bodies straight through; never throw on null or a number.
  const text = typeof transcript === "string" ? transcript : transcript == null ? "" : String(transcript);
  if (!/[\p{L}\p{N}]/u.test(text)) return emptyResult("empty");
  const a = analyse(text);
  const special = detectIntent(a, lang);
  if (special) return special;

  const built = buildEntries(a);
  const ask = [...built.pending].sort((x, y) => PRIORITY.indexOf(x.type) - PRIORITY.indexOf(y.type))[0];
  if (ask) return clarify(ask, built.entries, built.confidence, lang);
  if (!built.entries.length) return emptyResult("unrecognised");
  const bills = built.bills.some((b) => b !== null) ? { bills: built.bills } : {};
  return { ...emptyResult("expense"), entries: built.entries, confidence: built.confidence, ...bills };
}

/** The saved entry a correction talks about ("diesel 800 nahi 100 tha" → diesel, ₹800); empty when it does not say. */
export function correctionOf(text: string): ReturnType<typeof correctionTarget> {
  return correctionTarget(analyse(text));
}

/** Entries that are already complete are kept; the question is about the missing piece. */
function clarify(p: Pending, entries: ParseResult["entries"], confidence: ParseResult["confidence"], lang: Lang): ParseResult {
  const result: ParseResult = {
    ...emptyResult("clarify"), entries, confidence, needs_clarification: true,
    clarification_reason: reasonText(p), question_type: p.type, question: questionText(p, lang),
  };
  if (p.type === "two_amounts" && p.options) result.options = p.options;
  // `target` says which entry the question is about, so the next answer can fill it in.
  if (p.category || p.amount) {
    result.target = {};
    if (p.category) result.target.category = p.category;
    if (p.amount) result.target.amount_inr = p.amount;
  }
  return result;
}

function questionText(p: Pending, lang: Lang): string {
  switch (p.type) {
    case "missing_amount": return askAmount(lang, p.category);
    case "two_amounts": return askWhichAmount(lang, p.options?.[0] ?? 0, p.options?.[1] ?? 0);
    case "personal_or_trip": return askPersonal(lang);
    case "missing_category": return askCategory(lang, p.amount);
  }
}

function reasonText(p: Pending): string {
  switch (p.type) {
    case "missing_amount": return p.category ? `No amount for ${p.category}` : "No amount said";
    case "two_amounts": return `Two possible amounts: ${p.options?.join(" or ")}`;
    case "personal_or_trip": return "Sounds like personal money, not a trip spend";
    case "missing_category": return `No category for ${p.amount ?? "the amount"}`;
  }
}

export { detailsOf, type Details } from "./details";
export { amountToHindiWords, amountToTeluguWords, amountToWords, parseNumber, parseNumbers } from "./numbers";
export { askAmount, askCancel, askCategory, askPersonal, askWhichAmount, categoryLabel, reply } from "./questions";
