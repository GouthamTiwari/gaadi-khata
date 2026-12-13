// What the driver screen SAYS (and shows as the app's line), in the driver's
// own language and script, from Task 19's phrase books. dialogue.ts still
// builds romanised Hindi / Telugu lines; for every state we can name we use
// readbackSpeech / questionSpeech instead, and keep the dialogue's line only
// for the rare ones it alone knows (tested in tests/ui-screens.test.ts).

import type { DialogueEvent, DialogueState } from "@/lib/dialogue";
import type { AppLang } from "@/lib/langs";
import { howPaidSpeech, questionSpeech, readbackSpeech, reaskSpeech } from "@/lib/voice";
import { fixedLineSpeech } from "@/lib/voice/lines";

/** A hint about how the dialogue got to an idle line (the state alone cannot tell). */
export type IdleReason = "discarded" | "no_expense" | "noise" | "silence" | null;

/**
 * Why the dialogue went idle, from the state before and the event:
 * a "no" in review is a discard; an utterance the parser read as "no expense" says so.
 */
export function idleReason(before: DialogueState, event: DialogueEvent): IdleReason {
  if (event.type === "utterance" && event.result.intent === "no_expense") return "no_expense";
  if (event.type === "utterance" && event.result.intent === "unrecognised") return "noise";
  if (event.type === "utterance" && event.result.intent === "empty") return "silence";
  if (before.phase !== "review") return null;
  if (event.type === "tap_no") return "discarded";
  if (event.type === "utterance" && event.result.intent === "confirm_no") return "discarded";
  return null;
}

/** The app's line for `state` in `lang`, or null to keep the dialogue's own text. */
export function spokenLine(state: DialogueState, lang: AppLang, reason: IdleReason = null): string | null {
  switch (state.phase) {
    case "review":
      return (state.unclear || state.asked > 1 ? reaskSpeech(state.draft.entries, lang, state.draft.bills) : readbackSpeech(state.draft.entries, lang, state.draft.bills)) || null;
    case "asking": {
      const { ask } = state;
      switch (ask.kind) {
        case "amount":
          return questionSpeech("missing_amount", lang, { category: ask.pending.category ?? undefined });
        case "choice":
          return questionSpeech("two_amounts", lang, { amounts: ask.options, category: ask.pending.category ?? undefined });
        case "category":
          return questionSpeech("missing_category", lang, { amount: ask.pending.amount_inr ?? undefined });
        case "payment":
          return howPaidSpeech(ask.draft.entries, lang);
        case "personal":
          return questionSpeech("personal_or_trip", lang);
        case "duplicate":
          return questionSpeech("duplicate", lang);
        case "cancel":
          return questionSpeech("cancel_confirm", lang, {
            when: ask.when,
            amount: ask.entry.amount_inr,
            category: ask.entry.category,
          });
        case "field":
          return questionSpeech("uncertain_field", lang, { field: ask.field, entry: ask.draft.entries[ask.index] });
        case "edit_saved":
          // The old and new entries are shown as cards; what it will be is said in full.
          return ask.bill ? readbackSpeech(ask.bill.fixed, lang, ask.bill.fixed.map(() => 1)) : readbackSpeech([ask.fixed], lang);
      }
      return null;
    }
    case "checking":
    case "saving":
      // Shown under the cards while saving (nothing is spoken here).
      return readbackSpeech(state.draft.entries, lang, state.draft.bills) || null;
    case "saved":
      if (state.kind === "saved") return questionSpeech("saved", lang);
      return state.message.key ? fixedLineSpeech(state.message.key, lang) : null;
    case "idle":
      if (!state.message) return null;
      if (reason) return questionSpeech(reason, lang);
      // A fixed line ("Okay, not saved", "No such entry found"...): say it in the driver's own script.
      return state.message.key ? fixedLineSpeech(state.message.key, lang) : null;
    default:
      return null;
  }
}
