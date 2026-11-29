"use client";

// The read-back + confirm step under the entry cards: shows exactly what the app
// is saying, whether it is speaking or listening for "haan / nahi", and two big
// buttons. Nothing is saved until ✓ (or a spoken yes) reaches DriverScreen.
import { NO_TTS_NOTE, TELUGU_FALLBACK_NOTE } from "@/lib/speech/tts";

export type ConfirmStep = "speaking" | "listening" | "waiting" | "saving" | "error";

interface ConfirmBarProps {
  /** The read-back sentence being spoken (in the language actually spoken). */
  text: string;
  /** The Telugu read-back, shown under a Hindi fallback so the driver still sees his language. */
  teluguText?: string | null;
  step: ConfirmStep;
  teluguFallback: boolean;
  ttsMissing: boolean;
  /** The last reply that was not a clear yes or no. */
  unclearReply?: string | null;
  /** Shown when saving failed (cards stay, buttons retry). */
  error?: string | null;
  onYes: () => void;
  onNo: () => void;
}

const STEP_TEXT: Record<ConfirmStep, string> = {
  speaking: "Reading back… / पढ़कर सुना रहे हैं…",
  listening: "Listening for haan / nahi… / हाँ या नहीं सुन रहे हैं…",
  waiting: "Tap ✓ or ✗, or press the mic and say haan / nahi / ✓ या ✗ दबाइए",
  saving: "Saving… / सेव हो रहा है…",
  error: "Not saved / सेव नहीं हुआ",
};

export default function ConfirmBar({
  text,
  teluguText,
  step,
  teluguFallback,
  ttsMissing,
  unclearReply,
  error,
  onYes,
  onNo,
}: ConfirmBarProps) {
  const saving = step === "saving";
  return (
    <section
      aria-label="Confirm / पक्का कीजिए"
      className="flex flex-col gap-3 rounded-2xl border-2 border-green-800 bg-green-50 p-4"
    >
      <div>
        <p className="text-sm font-semibold text-neutral-800">App says / ऐप कह रहा है</p>
        <p className="break-words text-xl font-bold text-neutral-900" data-testid="readback-text">
          {text}
        </p>
        {teluguText && teluguText !== text && (
          <p className="mt-1 break-words text-base text-neutral-900">
            <span className="font-semibold">Telugu / తెలుగు:</span> {teluguText}
          </p>
        )}
      </div>

      {teluguFallback && (
        <p className="rounded-lg bg-amber-100 px-2 py-1 text-sm text-neutral-900 ring-2 ring-amber-600">
          {TELUGU_FALLBACK_NOTE.en} / {TELUGU_FALLBACK_NOTE.hi} / {TELUGU_FALLBACK_NOTE.te}
        </p>
      )}
      {ttsMissing && (
        <p className="rounded-lg bg-neutral-200 px-2 py-1 text-sm text-neutral-900">
          {NO_TTS_NOTE.en} / {NO_TTS_NOTE.hi}
        </p>
      )}

      <p role="status" className="flex items-center gap-2 text-base font-semibold text-neutral-900">
        {step === "listening" && (
          <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full bg-red-700 motion-safe:animate-pulse" />
        )}
        {STEP_TEXT[step]}
      </p>

      {unclearReply && (
        <p className="break-words text-sm text-neutral-800">
          Not a clear haan / nahi / साफ़ हाँ या नहीं नहीं सुना: “{unclearReply}”
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 px-2 py-1 text-base text-neutral-900">
          {error}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onYes}
          disabled={saving}
          className="flex min-h-16 flex-col items-center justify-center rounded-2xl bg-green-800 px-3 py-2 text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 active:bg-green-900 disabled:opacity-60"
        >
          <span className="text-2xl font-bold">✓ Haan</span>
          <span className="text-sm">Yes, save / हाँ, सेव करें</span>
        </button>
        <button
          type="button"
          onClick={onNo}
          disabled={saving}
          className="flex min-h-16 flex-col items-center justify-center rounded-2xl border-2 border-red-800 bg-white px-3 py-2 text-red-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 active:bg-red-50 disabled:opacity-60"
        >
          <span className="text-2xl font-bold">✗ Nahi</span>
          <span className="text-sm">No, discard / नहीं, हटाएँ</span>
        </button>
      </div>
    </section>
  );
}
