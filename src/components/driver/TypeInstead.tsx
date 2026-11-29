"use client";

// Typing fallback: browsers without voice, a blocked mic, noisy places, judges.
// Voice stays the main path; this is a plain button that opens a sheet.

import { useId, useState, type FormEvent, type KeyboardEvent } from "react";
import { Button, Sheet } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";

interface TypeInsteadProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with trimmed, non-empty text. Same path as a spoken transcript. */
  onSubmit: (text: string) => void;
  disabled?: boolean;
  /** Show the opener button (the sheet can also be opened from elsewhere). */
  showButton?: boolean;
  /** Make the opener the main action (voice does not work here). */
  prominent?: boolean;
}

export default function TypeInstead({
  open,
  onOpenChange,
  onSubmit,
  disabled = false,
  showButton = true,
  prominent = false,
}: TypeInsteadProps) {
  const { t } = useLang();
  const [text, setText] = useState("");
  const fieldId = useId();

  const send = () => {
    const value = text.trim();
    if (!value || disabled) return;
    onSubmit(value);
    setText("");
    onOpenChange(false);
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
    <>
      {showButton && (
        <Button
          variant={prominent ? "primary" : "plain"}
          size="md"
          icon="keyboard"
          aria-haspopup="dialog"
          onClick={() => onOpenChange(true)}
          className={prominent ? "" : "text-gk-subtle"}
        >
          {t("type.instead")}
        </Button>
      )}
      <Sheet open={open} onClose={() => onOpenChange(false)} title={t("type.instead")} closeLabel={t("common.close")}>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <label htmlFor={fieldId} className="sr-only">
            {t("type.placeholder")}
          </label>
          <textarea
            id={fieldId}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={handleKeyDown}
            rows={3}
            placeholder={t("type.placeholder")}
            autoComplete="off"
            className="w-full resize-none rounded-[18px] bg-gk-raised p-4 text-title2 text-gk-text outline-none ring-2 ring-transparent placeholder:text-gk-subtle/70 focus:ring-gk-subtle"
          />
          <Button type="submit" icon="arrow" fullWidth disabled={disabled || !text.trim()}>
            {t("common.send")}
          </Button>
        </form>
      </Sheet>
    </>
  );
}
