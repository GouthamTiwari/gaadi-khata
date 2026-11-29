"use client";

// Labelled text input. The label sits above (never a placeholder-only field),
// the hint and error below are tied to the input with aria-describedby.

import { useId, type InputHTMLAttributes } from "react";
import { Icon } from "./Icon";

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label: string;
  hint?: string;
  /** Error text; also sets aria-invalid and a red outline. */
  error?: string | null;
}

export function TextField({ label, hint, error, id, className = "", ...rest }: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className={`flex flex-col gap-2 ${className}`.trim()}>
      <label htmlFor={inputId} className="px-1 text-callout font-medium text-gk-subtle">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={[
          "min-h-14 w-full rounded-[16px] bg-gk-raised px-4 text-body text-gk-text placeholder:text-gk-subtle/70",
          "outline-none ring-2 ring-transparent transition-shadow duration-150 focus:ring-gk-subtle",
          error ? "ring-gk-red/70 focus:ring-gk-red" : "",
        ].join(" ")}
        {...rest}
      />
      {error && <FieldError id={errorId}>{error}</FieldError>}
      {hint && (
        <p id={hintId} className="px-1 text-caption text-gk-subtle">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Red error line with an icon, so the error is not shown by colour alone. */
export function FieldError({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} className="flex items-start gap-1.5 px-1 text-callout text-gk-red">
      <Icon name="warning" size={18} className="mt-0.5" />
      <span>{children}</span>
    </p>
  );
}
