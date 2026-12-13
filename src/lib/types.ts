// Shared contract for the whole app. Field names and enum values mirror
// seed/schema.json so parser output, AI output and the DB all speak one shape.
// Later tasks treat this file as read-only unless agreed with the orchestrator.

/** Every category value allowed by seed/schema.json, in schema order. */
export const CATEGORIES = [
  "diesel",
  "toll",
  "driver_advance",
  "loading_unloading",
  "repair",
  "food",
  "police_rto",
  "parking",
  "freight_received",
  "other",
] as const;

export type Category = (typeof CATEGORIES)[number];

/** Every payment mode allowed by seed/schema.json, in schema order. */
export const PAYMENT_MODES = [
  "cash",
  "upi",
  "card",
  "fastag",
  "bank_transfer",
  "credit",
  "unknown",
] as const;

export type PaymentMode = (typeof PAYMENT_MODES)[number];

/** Truck papers whose expiry the owner can track. */
export const DOC_KINDS = ["insurance", "fitness", "permit", "puc"] as const;

export type DocKind = (typeof DOC_KINDS)[number];

/** One spend (or receipt) pulled out of a transcript. */
export interface ParsedEntry {
  category: Category;
  /** Whole rupees. The schema allows any number > 0; the app only stores integers. */
  amount_inr: number;
  quantity: number | null;
  unit: string | null;
  place: string | null;
  vehicle: string | null;
  payment_mode: PaymentMode;
  counterparty: string | null;
}

/** Confidence 0..1 per field of one entry; a missing field means "not scored". */
export type FieldConfidence = Partial<Record<keyof ParsedEntry, number>>;

export type Intent =
  | "expense"
  | "clarify"
  | "correction"
  | "cancel"
  | "confirm_yes"
  | "confirm_no"
  | "no_expense"
  | "empty"
  | "unrecognised";

export type QuestionType =
  | "missing_amount"
  | "two_amounts"
  | "personal_or_trip"
  | "missing_category";

/** What the parser (or the AI path) returns for one utterance. */
/** One share of a bill paid more than one way. */
export interface BillPart {
  amount_inr: number;
  payment_mode: PaymentMode;
}

export interface ParseResult {
  intent: Intent;
  entries: ParsedEntry[];
  /** Same length and order as `entries`. */
  confidence: FieldConfidence[];
  /**
   * Same length and order as `entries` when present: entries with the same number are
   * the parts of ONE bill paid two ways ("diesel 1500, 500 cash, 1000 UPI"); null = on its own.
   * The parts stay separate rows (each payer counts right); screens show them as one.
   */
  bills?: (number | null)[];
  needs_clarification: boolean;
  clarification_reason: string | null;
  question_type?: QuestionType;
  /** Amount choices to offer as chips, e.g. [12000, 12500]. */
  options?: number[];
  /**
   * For intent "correction": which field to change and to what. `parts` is a bill said
   * again with how each share was paid ("nahi, 2000 tha: 750 cash, 1250 UPI"); then the
   * field is amount_inr and the value is their total.
   */
  correction?: { field: keyof ParsedEntry; value: string | number; parts?: BillPart[] };
  /** For intent "cancel": which earlier entry the driver means. */
  target?: { category?: Category; amount_inr?: number; when?: string };
  /** Spoken question to ask back when clarification is needed. */
  question?: string;
}

export type EntryStatus = "confirmed" | "cancelled";

export type Lang = "hi" | "te" | "en";
