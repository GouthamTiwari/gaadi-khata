"use client";

import { useId, useState, type FormEvent, type KeyboardEvent } from "react";

interface TypeInsteadProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with trimmed, non-empty text. Same path as a spoken transcript. */
  onSubmit: (text: string) => void;
  disabled?: boolean;
}

const EXAMPLE = "Nagpur cross kiya, 120 litre diesel bhara 11,400 diya UPI se";

/**
 * Typing fallback: for browsers without voice, a blocked mic, noisy places, and judges.
 * Voice stays the main path; this is a small link that opens a box.
 */
export default function TypeInstead({ open, onOpenChange, onSubmit, disabled = false }: TypeInsteadProps) {
  const [text, setText] = useState("");
  const fieldId = useId();
  const panelId = useId();

  const send = () => {
    const value = text.trim();
    if (!value || disabled) return;
    onSubmit(value);
    setText("");
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    send();
  };

  // Enter sends, Shift+Enter adds a line. Ignore Enter while an Indic keyboard is composing.
  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  };

  return (
    <div className="flex flex-col items-stretch gap-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => onOpenChange(!open)}
        className="mx-auto min-h-12 rounded-lg px-4 text-base font-semibold text-blue-800 underline underline-offset-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
      >
        {open ? "Hide typing / लिखना बंद करें" : "Type instead / लिखकर भेजें"}
      </button>

      {open && (
        <form
          id={panelId}
          onSubmit={handleSubmit}
          className="flex flex-col gap-2 rounded-2xl border-2 border-neutral-300 bg-neutral-50 p-3"
        >
          <label htmlFor={fieldId} className="text-sm font-semibold text-neutral-900">
            Type what you spent / खर्चा लिखिए
          </label>
          <textarea
            id={fieldId}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={handleKeyDown}
            rows={3}
            placeholder={EXAMPLE}
            autoComplete="off"
            className="w-full resize-y rounded-lg border-2 border-neutral-500 bg-white p-3 text-lg text-neutral-900 placeholder:text-neutral-500 focus:border-neutral-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
          />
          <button
            type="submit"
            disabled={disabled || !text.trim()}
            className="min-h-12 rounded-xl bg-neutral-900 px-4 text-lg font-semibold text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 active:bg-neutral-700 disabled:bg-neutral-400"
          >
            Send / भेजें
          </button>
        </form>
      )}
    </div>
  );
}
