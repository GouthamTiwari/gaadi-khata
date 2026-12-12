"use client";

// A labelled on/off row. The whole row is the tap target.

import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export interface SwitchRowProps {
  icon?: IconName;
  label: string;
  hint?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}

export function SwitchRow({ icon, label, hint, checked, disabled, onChange }: SwitchRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-14 w-full items-center gap-3 text-start disabled:opacity-60"
    >
      {icon && <Icon name={icon} size={22} className={checked ? "text-gk-sky" : "text-gk-subtle"} />}
      <span className="min-w-0 flex-1">
        <span className="block text-body font-medium text-gk-text">{label}</span>
        {hint && <span className="mt-0.5 block text-caption text-gk-subtle">{hint}</span>}
      </span>
      <span
        aria-hidden
        className={`flex h-8 w-[3.25rem] shrink-0 items-center rounded-full p-1 transition-colors duration-200 ${checked ? "bg-gk-in" : "bg-gk-muted"}`}
      >
        <span
          className={`gk-knob size-6 rounded-full bg-white shadow transition-transform duration-200 ease-gk-spring ${checked ? "translate-x-5 rtl:-translate-x-5" : ""}`}
        />
      </span>
    </button>
  );
}
