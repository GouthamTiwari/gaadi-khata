// Saved / check / flag badge: always an icon plus words, never colour alone.

import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export type StatusTone = "saved" | "check" | "flag" | "neutral";

const TONE: Record<StatusTone, { icon: IconName; className: string }> = {
  saved: { icon: "check", className: "bg-gk-green/15 text-gk-green" },
  check: { icon: "warning", className: "bg-gk-yellow/15 text-gk-yellow" },
  flag: { icon: "flag", className: "bg-gk-red/15 text-gk-red" },
  neutral: { icon: "xmark", className: "bg-gk-raised text-gk-subtle" },
};

export function StatusPill({ tone, children, className = "" }: { tone: StatusTone; children: ReactNode; className?: string }) {
  const { icon, className: look } = TONE[tone];
  return (
    <span className={`inline-flex min-h-7 items-center gap-1 rounded-full px-2.5 text-caption font-semibold ${look} ${className}`.trim()}>
      <Icon name={icon} size={15} strokeWidth={2.2} />
      <span>{children}</span>
    </span>
  );
}
