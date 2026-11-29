"use client";

// iOS segmented control as an ARIA radio group: one tab stop, arrow keys move
// the choice (mirrored in right-to-left pages), Home/End jump to the ends.

import { useRef, type KeyboardEvent, type ReactNode } from "react";

export interface Segment<T extends string> {
  value: T;
  label: ReactNode;
}

export interface SegmentedControlProps<T extends string> {
  segments: readonly Segment<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the group, in the user's language. */
  label: string;
  className?: string;
}

export function SegmentedControl<T extends string>({ segments, value, onChange, label, className = "" }: SegmentedControlProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = Math.max(
    0,
    segments.findIndex((s) => s.value === value),
  );

  function move(to: number) {
    const n = segments.length;
    const i = ((to % n) + n) % n;
    onChange(segments[i].value);
    refs.current[i]?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step !== undefined) {
      e.preventDefault();
      move(current + step);
    } else if (e.key === "Home") {
      e.preventDefault();
      move(0);
    } else if (e.key === "End") {
      e.preventDefault();
      move(segments.length - 1);
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`flex gap-1 rounded-[16px] bg-gk-surface p-1 ${className}`.trim()}
    >
      {segments.map((s, i) => {
        const checked = i === current;
        return (
          <button
            key={s.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(s.value)}
            className={`min-h-12 min-w-0 flex-1 rounded-[12px] px-3 text-callout font-semibold transition-colors duration-200 ease-gk-spring ${
              checked ? "bg-gk-raised text-gk-text shadow-gk-soft" : "text-gk-subtle hover:text-gk-text"
            }`}
          >
            {s.label}
          </button>
        );
      })}
    </div>
  );
}
