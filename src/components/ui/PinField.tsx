"use client";

// 4-digit PIN entry that looks like four boxes but is one real input, so
// paste, autofill, password managers and screen readers all just work.
// Digits are always laid out left-to-right, even on the Urdu screen.

import { useId, useState } from "react";
import { activeBox, sanitizePin } from "./pin-logic";
import { FieldError } from "./TextField";

export interface PinFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string | null;
  length?: number;
  /** "new-password" on sign-up forms so the browser offers to save it. */
  autoComplete?: "current-password" | "new-password";
  autoFocus?: boolean;
  name?: string;
  id?: string;
}

export function PinField({
  label,
  value,
  onChange,
  hint,
  error,
  length = 4,
  autoComplete = "current-password",
  autoFocus,
  name,
  id,
}: PinFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [focused, setFocused] = useState(false);
  const describedBy = [error ? `${inputId}-error` : null, hint ? `${inputId}-hint` : null].filter(Boolean).join(" ");
  const current = activeBox(value, length);

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={inputId} className="px-1 text-callout font-medium text-gk-subtle">
        {label}
      </label>
      <div dir="ltr" className="relative grid w-full max-w-72 grid-cols-4 gap-3 self-center">
        {Array.from({ length }, (_, i) => {
          const ring = error ? "ring-gk-red/70" : focused && i === current ? "ring-gk-subtle" : "ring-transparent";
          return (
            <div
              key={i}
              aria-hidden
              className={`flex h-16 items-center justify-center rounded-[16px] bg-gk-raised ring-2 transition-shadow duration-150 ${ring}`}
            >
              {i < value.length && <span className="size-3.5 rounded-full bg-gk-text" />}
            </div>
          );
        })}
        <input
          id={inputId}
          name={name}
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={length * 2}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          onChange={(e) => onChange(sanitizePin(e.target.value, length))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          // Invisible but on top of the boxes, so a tap anywhere focuses it.
          className="absolute inset-0 h-full w-full cursor-text opacity-0"
        />
      </div>
      {error && <FieldError id={`${inputId}-error`}>{error}</FieldError>}
      {hint && (
        <p id={`${inputId}-hint`} className="px-1 text-caption text-gk-subtle">
          {hint}
        </p>
      )}
    </div>
  );
}
