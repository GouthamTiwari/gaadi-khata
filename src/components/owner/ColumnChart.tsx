"use client";

// Columns over time, one or two series on one scale. Plain HTML, so labels stay
// the same size on a phone and a laptop. Hover, tap or focus a column for its
// exact numbers; screen readers get every number as a table.

import { useState } from "react";
import { barHeights, niceMax } from "@/lib/dashboard";
import { formatInr } from "@/lib/money";

export interface ChartSeries {
  label: string;
  /** Background class of the marks, e.g. "bg-gk-in". */
  fill: string;
}

export interface ChartColumn {
  key: number;
  /** Short text under the column; "" to leave it out when there are many. */
  tick: string;
  /** Full name in the tooltip and the table, e.g. "Mon, 7 Dec". */
  name: string;
  /** One value per series, whole rupees. */
  values: number[];
}

interface ColumnChartProps {
  columns: ChartColumn[];
  series: ChartSeries[];
  caption: string;
  height?: number;
}

/** ₹12k / ₹1.2L for the scale. */
export function shortInr(n: number): string {
  if (n >= 100_000) return `₹${+(n / 100_000).toFixed(1)}L`;
  if (n >= 1000) return `₹${+(n / 1000).toFixed(1)}k`;
  return `₹${n}`;
}

export default function ColumnChart({ columns, series, caption, height = 168 }: ColumnChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const all = columns.flatMap((c) => c.values);
  const top = niceMax(all);
  const empty = all.every((v) => v <= 0);
  const heights = barHeights(all, height, 3);
  const shown = active === null ? null : columns[active];
  const many = columns.length > 14;

  return (
    // Time runs left to right in every language, Urdu included.
    <figure dir="ltr" className="relative m-0 flex flex-col gap-3">
      {series.length > 1 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-gk-subtle">
          {series.map((s) => (
            <li key={s.label} className="inline-flex items-center gap-1.5">
              <span aria-hidden className={`size-2.5 rounded-[3px] ${s.fill}`} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div aria-hidden className="flex gap-2">
        <div className="flex w-10 shrink-0 flex-col justify-between text-end text-[0.6875rem] tabular-nums leading-none text-gk-subtle" style={{ height }}>
          {/* Nothing spent yet: only the 0 line (a ₹1 / ₹0.5 scale would be invented). Money is whole rupees, so the middle is rounded. */}
          <span>{empty ? "" : shortInr(top)}</span>
          <span>{empty ? "" : shortInr(Math.round(top / 2))}</span>
          <span>0</span>
        </div>
        <div className="relative min-w-0 flex-1" onPointerLeave={() => setActive(null)}>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col justify-between" style={{ height }}>
            {[0, 1, 2].map((i) => (
              <span key={i} className="block h-px bg-gk-text/[0.07]" />
            ))}
          </div>
          <div className="relative flex">
            {columns.map((c, i) => (
              <div
                key={c.key}
                onPointerEnter={() => setActive(i)}
                onPointerDown={() => setActive(i)}
                className={`flex min-w-0 flex-1 flex-col items-center rounded-[8px] transition-colors duration-100 ${active === i ? "bg-gk-text/[0.05]" : ""}`}
              >
                <div className={`flex w-full items-end justify-center ${many ? "gap-px px-px" : "gap-0.5 px-1"}`} style={{ height }}>
                  {c.values.map((v, k) => (
                    <span
                      key={series[k].label}
                      className={`block w-full max-w-5 rounded-t-[4px] transition-[height] duration-300 ease-gk-spring ${v > 0 ? series[k].fill : ""}`}
                      style={{ height: heights[i * series.length + k] }}
                    />
                  ))}
                </div>
                <span className="mt-2 h-4 whitespace-nowrap text-[0.6875rem] leading-none text-gk-subtle">{c.tick}</span>
              </div>
            ))}
          </div>
          {shown && active !== null && (
            <div
              className="pointer-events-none absolute top-0 z-10 w-max rounded-[12px] border border-gk-muted/60 bg-gk-ink/95 px-3 py-2 text-caption shadow-gk-soft"
              // Left half: the box sits right of the column; right half: left of it. Never off the edge.
              style={
                active < columns.length / 2
                  ? { left: `${((active + 1) / columns.length) * 100}%` }
                  : { right: `${(1 - active / columns.length) * 100}%` }
              }
            >
              <p className="text-gk-subtle">{shown.name}</p>
              {series.map((s, k) => (
                <p key={s.label} className="flex items-center gap-2 font-semibold tabular-nums text-gk-text">
                  <span className={`size-2 rounded-[2px] ${s.fill}`} />
                  {formatInr(shown.values[k])}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
      {/* The wrapper is what gets clipped: a table itself ignores a 1 px width and would widen the page. */}
      <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <td />
            {series.map((s) => (
              <th key={s.label} scope="col">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {columns.map((c) => (
            <tr key={c.key}>
              <th scope="row">{c.name}</th>
              {c.values.map((v, k) => (
                <td key={series[k].label}>{formatInr(v)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}
