// Small building blocks shared by the driver and owner dashboards: section
// labels, bordered panels, meters, a truck's name-over-plate title, category
// bars and "time ago". Plain markup, no chart library.

import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

/** Heading of a block ("Spent today"). */
export function SectionLabel({ children, trailing, id }: { children: ReactNode; trailing?: ReactNode; id?: string }) {
  return (
    <div className="flex min-h-6 items-center justify-between gap-2">
      <h2 id={id} className="text-callout font-semibold text-gk-text">
        {children}
      </h2>
      {trailing}
    </div>
  );
}

/** A flat card with a hairline border (rgba of --gk-text at ~8 %), no heavy shadow. */
export function Panel({
  children,
  className = "",
  as: Tag = "section",
  ...rest
}: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "li" | "article";
  "aria-labelledby"?: string;
  "aria-label"?: string;
}) {
  return (
    <Tag className={`rounded-[20px] border border-gk-text/[0.08] bg-gk-surface p-4 ${className}`.trim()} {...rest}>
      {children}
    </Tag>
  );
}

/** A grey block that stands in for content while it loads. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`block rounded-[18px] bg-gk-surface motion-safe:animate-gk-shimmer ${className}`.trim()} />;
}

/** One headline number: label, value and an optional line under it. */
export function Stat({ label, value, note, tone }: { label: string; value: string; note?: ReactNode; tone?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-[18px] border border-gk-text/[0.08] bg-gk-surface px-4 py-3.5">
      <span className="truncate text-callout text-gk-subtle">{label}</span>
      <span className={`truncate text-title2 font-semibold leading-tight tracking-tight tabular-nums lg:text-title ${tone ?? "text-gk-text"}`}>
        {value}
      </span>
      {note && <span className="flex items-center gap-1 text-caption text-gk-subtle">{note}</span>}
    </div>
  );
}

export type MeterTone = "default" | "warn" | "over" | "muted";

const METER_FILL: Record<MeterTone, string> = {
  default: "bg-gk-text",
  warn: "bg-gk-yellow",
  over: "bg-gk-red",
  muted: "bg-gk-subtle",
};

/** A thin progress bar; `value` is a 0…1 share. Decorative: the numbers beside it carry the meaning. */
export function Meter({
  value,
  tone = "default",
  className = "",
}: {
  value: number;
  tone?: MeterTone;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <span aria-hidden className={`block h-1.5 w-full overflow-hidden rounded-full bg-gk-raised ${className}`.trim()}>
      <span
        className={`block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${METER_FILL[tone]}`}
        style={{ width: `${pct > 0 ? Math.max(3, pct) : 0}%` }}
      />
    </span>
  );
}

/** A truck as people say it: the name as the title, the plate as a small mono caption (plate alone if no name). */
export function TruckTitle({
  name,
  plate,
  size = "md",
}: {
  name: string | null | undefined;
  plate: string;
  size?: "sm" | "md" | "lg";
}) {
  const title =
    size === "lg" ? "text-title font-semibold" : size === "md" ? "text-body font-semibold" : "text-callout font-medium";
  const caption = size === "lg" ? "text-callout" : "text-caption";
  if (!name) {
    return (
      <span className={`block whitespace-nowrap font-mono tracking-tight ${title}`}>
        <bdi className="gk-plate">{plate}</bdi>
      </span>
    );
  }
  return (
    <span className="block min-w-0">
      <span className={`block truncate ${title}`}>
        <bdi>{name}</bdi>
      </span>
      <span className={`block whitespace-nowrap font-mono text-gk-subtle ${caption}`} dir="ltr">
        <span className="gk-plate">{plate}</span>
      </span>
    </span>
  );
}

/** "Lakshmi · TS08 UA 4521" for sheet titles and accessible names. */
export function truckText(name: string | null | undefined, plate: string): string {
  return name ? `${name} · ${plate}` : plate;
}

export interface BarRow {
  key: string;
  icon: IconName;
  label: string;
  value: string;
  /** 0…1 against the biggest row. */
  share: number;
}

/** Compact horizontal bars with an icon, label and amount (spend by category). */
export function BarList({ rows, label }: { rows: BarRow[]; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center gap-3">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-gk-raised text-gk-text">
            <Icon name={r.icon} size={18} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="flex items-baseline justify-between gap-2">
              <span className="truncate text-callout text-gk-text">{r.label}</span>
              <span className="shrink-0 text-callout font-semibold tabular-nums">{r.value}</span>
            </span>
            <Meter value={r.share} tone="muted" />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "5 min ago" in the reader's language (Intl), from server time so phone clocks don't matter. */
export function timeAgo(thenMs: number, nowMs: number, bcp47: string): string {
  const sec = Math.round((thenMs - nowMs) / 1000);
  const rtf = new Intl.RelativeTimeFormat(bcp47, {
    numeric: "auto",
    style: "short",
  });
  const abs = Math.abs(sec);
  if (abs < 60) return rtf.format(0, "minute");
  if (abs < 3600) return rtf.format(Math.round(sec / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(sec / 3600), "hour");
  return rtf.format(Math.round(sec / 86_400), "day");
}

/** Clock time in India ("2:45 pm"), for entry rows. */
export function clockTime(ms: number, bcp47: string): string {
  return new Intl.DateTimeFormat(bcp47, {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
  }).format(ms);
}
