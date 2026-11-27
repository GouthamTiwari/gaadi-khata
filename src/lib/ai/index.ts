// understand(text, lang): the one entry point behind POST /api/understand.
//
// 1. The rule parser ALWAYS runs. With no AI key it is the whole answer, and no
//    network call is made.
// 2. AI (Bedrock) is a second opinion, used only when the parser says `expense`.
//    Dialogue intents (yes / no / correction / cancel / no expense / silence)
//    and the parser's own questions always come from the parser.
// 3. AI output is validated against seed/schema.json, then cross-checked with
//    the parser: if the amounts disagree the driver is asked (two_amounts);
//    any AI failure falls back to the parser result with a short note.
import { parse } from "@/lib/parser";
import { askWhichAmount } from "@/lib/parser/questions";
import type { FieldConfidence, Lang, ParsedEntry, ParseResult } from "@/lib/types";
import { AiError, converseText, readBedrockConfig, type BedrockConfig } from "./bedrock";
import { extractionSchema, extractJson, pickSchemaFields, validateExtraction, type ExtractionResult } from "./validate";

export type UnderstandSource = "parser" | "ai";

export interface UnderstandResult extends ParseResult {
  /** Who produced the answer. "ai" = AI reply validated and cross-checked by the parser. */
  source: UnderstandSource;
  /** Present only when AI was tried and failed or was overruled; safe to show on screen. */
  aiNote?: string;
}

/** Confidence given to a value that only the AI heard: below 0.7, so the card shows it amber. */
export const AI_ONLY_CONFIDENCE = 0.6;

/** True when the server has a usable AI configuration (no secrets exposed). */
export function aiEnabled(): boolean {
  return readBedrockConfig() !== null;
}

export async function understand(text: string, lang: Lang = "hi"): Promise<UnderstandResult> {
  const parsed = parse(text, lang);
  const config = readBedrockConfig();
  // Only an `expense` goes to the AI: there the parser has heard every amount, so each
  // AI amount can be cross-checked. Noise ("unrecognised") must stay "Awaaz saaf nahi
  // aayi" (PROJECT_CONTEXT §4), and the parser's questions and dialogue intents are final.
  if (!config || parsed.intent !== "expense") return { ...parsed, source: "parser" };

  const ai = await askAi(config, text, lang);
  if (!ai.ok) return fallback(parsed, ai.note);
  return crossCheck(parsed, ai.value, lang);
}

function fallback(parsed: ParseResult, note: string): UnderstandResult {
  // One line, no transcript, no token: enough to see in `docker compose logs` why AI was skipped.
  console.warn(`[ai] using built-in parser: ${note}`);
  return { ...parsed, source: "parser", aiNote: `${note}; using built-in parser` };
}

// ---- AI call ----------------------------------------------------------------

const LANG_NAMES: Record<Lang, string> = { hi: "Hindi / Hinglish", te: "Telugu", en: "English" };

const SYSTEM_PROMPT = [
  "You turn an Indian truck driver's voice note (Hindi, Telugu, English or a mix, romanised or native script) into ledger entries.",
  "Reply with ONE JSON object and nothing else: no prose, no markdown, no code fences.",
  "The object must validate against this JSON Schema (no extra keys anywhere):",
  JSON.stringify(extractionSchema),
  "Rules:",
  "- One entry per separate spend or receipt. No spend mentioned → \"entries\": [].",
  "- amount_inr is a whole number of rupees (\"11,400\" → 11400, \"saadhe baarah hazaar\" → 12500, \"11.4k\" → 11400). Never guess an amount that was not said.",
  "- quantity/unit only for things like litres or tyres (\"120 litre\" → 120, \"litre\"). Kilometres, times and dates are not quantities.",
  "- payment_mode is \"unknown\" when the driver did not say how he paid. Use null for any other field that was not said.",
  "- driver_advance = cash given to the driver; freight_received = freight (bhada/kiraya) paid to the truck.",
  "- Set needs_clarification true with a short clarification_reason if the amount is unclear or there are two possible amounts.",
].join("\n");

type AiReply = { ok: true; value: ExtractionResult } | { ok: false; note: string };

async function askAi(config: BedrockConfig, text: string, lang: Lang): Promise<AiReply> {
  let reply: string;
  try {
    reply = await converseText(config, SYSTEM_PROMPT, `Language chip: ${LANG_NAMES[lang]}\nVoice note: ${text}`);
  } catch (err) {
    return { ok: false, note: err instanceof AiError ? err.message : "AI call failed" };
  }
  const json = extractJson(reply);
  if (json === undefined) return { ok: false, note: "AI reply was not valid JSON" };
  // Extra keys (e.g. a "confidence" the model adds) are dropped first; every schema field
  // is then validated in full.
  const checked = validateExtraction(pickSchemaFields(json));
  if (!checked.ok) return { ok: false, note: `AI reply did not match the schema (${checked.error})` };
  return { ok: true, value: checked.value };
}

// ---- cross-check --------------------------------------------------------------

/**
 * The parser is the validator (only called for a parser `expense`):
 * - different number of entries → parser wins;
 * - an amount differs → never guess, ask which one (two_amounts);
 * - amounts agree → parser values kept; AI fills gaps (amber) and marks
 *   disagreements on other fields amber.
 */
function crossCheck(parsed: ParseResult, reply: ExtractionResult, lang: Lang): UnderstandResult {
  // AI needs_clarification is ignored on purpose: the parser decides when to ask.
  const ai = { entries: reply.entries.map(cleanEntry) };
  if (ai.entries.length !== parsed.entries.length) {
    return fallback(parsed, `AI found ${ai.entries.length} entries, parser found ${parsed.entries.length}`);
  }

  const partner = pairEntries(parsed.entries, ai.entries);
  const mismatch = parsed.entries.findIndex((e, i) => e.amount_inr !== ai.entries[partner[i]].amount_inr);
  if (mismatch >= 0) {
    return askWhichOne(parsed, mismatch, ai.entries[partner[mismatch]].amount_inr, lang);
  }

  const merged = parsed.entries.map((e, i) => mergeEntry(e, parsed.confidence[i] ?? {}, ai.entries[partner[i]]));
  return {
    ...parsed,
    entries: merged.map((m) => m.entry),
    confidence: merged.map((m) => m.confidence),
    source: "ai",
  };
}

/**
 * For each parser entry, the index of its AI partner: same amount and category
 * first, then same amount, then the next unused one in order.
 */
function pairEntries(parsed: ParsedEntry[], ai: ParsedEntry[]): number[] {
  const used = new Set<number>();
  const take = (test: (a: ParsedEntry) => boolean): number => {
    const j = ai.findIndex((a, k) => !used.has(k) && test(a));
    if (j >= 0) used.add(j);
    return j;
  };
  const partner = parsed.map((p) => take((a) => a.amount_inr === p.amount_inr && a.category === p.category));
  parsed.forEach((p, i) => {
    if (partner[i] < 0) partner[i] = take((a) => a.amount_inr === p.amount_inr);
  });
  // Counts are equal, so every leftover parser entry gets a leftover AI entry.
  partner.forEach((j, i) => {
    if (j < 0) partner[i] = take(() => true);
  });
  return partner;
}

/** Same shape as the parser's own two_amounts question: the unsure entry waits, the rest stay. */
function askWhichOne(parsed: ParseResult, index: number, aiAmount: number, lang: Lang): UnderstandResult {
  const entry = parsed.entries[index];
  const [low, high] = [entry.amount_inr, aiAmount].sort((a, b) => a - b);
  return {
    ...parsed,
    intent: "clarify",
    entries: parsed.entries.filter((_, i) => i !== index),
    confidence: parsed.confidence.filter((_, i) => i !== index),
    needs_clarification: true,
    clarification_reason: `Parser heard ${entry.amount_inr}, AI heard ${aiAmount} for ${entry.category}`,
    question_type: "two_amounts",
    options: [low, high],
    question: askWhichAmount(lang, low, high),
    target: { category: entry.category },
    source: "ai",
  };
}

const SOFT_FIELDS = ["quantity", "unit", "place", "vehicle", "counterparty"] as const;

function isBlank(field: keyof ParsedEntry, value: unknown): boolean {
  return value === null || (field === "payment_mode" && value === "unknown");
}

function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === "string" && typeof b === "string") return a.trim().toLowerCase() === b.trim().toLowerCase();
  return a === b;
}

function mergeEntry(p: ParsedEntry, conf: FieldConfidence, ai: ParsedEntry) {
  const entry: ParsedEntry = { ...p };
  const confidence: FieldConfidence = { ...conf };
  const amber = (field: keyof ParsedEntry) => {
    confidence[field] = Math.min(confidence[field] ?? 1, AI_ONLY_CONFIDENCE);
  };

  for (const field of ["category", "payment_mode", ...SOFT_FIELDS] as const) {
    const mine = p[field];
    const theirs = ai[field];
    if (isBlank(field, theirs) || sameValue(mine, theirs)) continue;
    if (isBlank(field, mine)) {
      // Only the AI heard this value: use it, but amber so the driver checks it.
      (entry as unknown as Record<string, unknown>)[field] = theirs;
      confidence[field] = AI_ONLY_CONFIDENCE;
    } else {
      // Both heard something different: keep the tested parser value, flag it.
      amber(field);
    }
  }
  return { entry, confidence };
}

/** Trims strings and turns empty strings into null, so cards never show blank rows. */
function cleanEntry(e: ParsedEntry): ParsedEntry {
  const tidy = (v: string | null) => (v && v.trim() ? v.trim() : null);
  return { ...e, unit: tidy(e.unit), place: tidy(e.place), vehicle: tidy(e.vehicle), counterparty: tidy(e.counterparty) };
}
