// Checks AI output against the same JSON schema the parser is tested with
// (seed/schema.json), plus the app's own rule that money is whole rupees.
// Anything that fails here is thrown away and the parser result is used.
import Ajv2020 from "ajv/dist/2020";
import schema from "../../../seed/schema.json";
import { isRupees } from "@/lib/money";
import type { ParsedEntry } from "@/lib/types";

/** The exact shape seed/schema.json describes. */
export interface ExtractionResult {
  entries: ParsedEntry[];
  needs_clarification: boolean;
  clarification_reason: string | null;
}

// allowUnionTypes: the schema uses ["string", "null"] style types on purpose.
const ajv = new Ajv2020({ allErrors: true, allowUnionTypes: true });
const checkSchema = ajv.compile<ExtractionResult>(schema);

export type Validation = { ok: true; value: ExtractionResult } | { ok: false; error: string };

export function validateExtraction(value: unknown): Validation {
  if (!checkSchema(value)) {
    const first = checkSchema.errors?.[0];
    return { ok: false, error: first ? `${first.instancePath || "/"} ${first.message ?? "is invalid"}` : "invalid" };
  }
  const bad = value.entries.findIndex((e) => !isRupees(e.amount_inr));
  if (bad >= 0) return { ok: false, error: `/entries/${bad}/amount_inr must be whole rupees` };
  return { ok: true, value };
}

const TOP_FIELDS = ["entries", "needs_clarification", "clarification_reason"] as const;
const ENTRY_FIELDS = ["category", "amount_inr", "quantity", "unit", "place", "vehicle", "payment_mode", "counterparty"] as const;

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Copies only the keys `fields` names that are present (a missing key stays missing). */
function pick(source: Record<string, unknown>, fields: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) if (Object.hasOwn(source, f)) out[f] = source[f];
  return out;
}

/**
 * Keeps only the keys seed/schema.json defines, at the top level and in each entry.
 * A model often adds harmless extras (e.g. "confidence"); dropping them avoids a
 * needless fallback. Nothing is filled in or converted, so a missing or wrong-typed
 * schema field still fails validateExtraction. Non-objects pass through unchanged.
 */
export function pickSchemaFields(value: unknown): unknown {
  if (!isPlainObject(value)) return value;
  const top = pick(value, TOP_FIELDS);
  if (Array.isArray(top.entries)) {
    top.entries = top.entries.map((e) => (isPlainObject(e) ? pick(e, ENTRY_FIELDS) : e));
  }
  return top;
}

/**
 * Pulls the JSON object out of a model reply. Models sometimes wrap it in
 * ```json fences or add a sentence; we take the outermost {...}.
 * Returns undefined when there is no parsable object.
 */
export function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

export { schema as extractionSchema };
