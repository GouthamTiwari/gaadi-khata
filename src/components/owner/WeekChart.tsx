"use client";

// Last 7 days of fleet spend as a small hand-drawn SVG bar chart. Today is the
// bright bar; the top line shows the scale. The whole chart has a text
// alternative listing every day, so screen readers get the same numbers.

import { barHeights, niceMax, type DayTotal } from "@/lib/dashboard";
import { useLang } from "@/lib/i18n/LangProvider";
import { langInfo } from "@/lib/langs";
import { formatInr } from "@/lib/money";

const W = 320;
const H = 150;
const PLOT_TOP = 22;
const PLOT_H = 96;
const BASE_Y = PLOT_TOP + PLOT_H;

/** ₹12k / ₹1.2L style short labels for the scale line. */
function shortInr(n: number): string {
  if (n >= 100_000) return `₹${+(n / 100_000).toFixed(1)}L`;
  if (n >= 1000) return `₹${+(n / 1000).toFixed(1)}k`;
  return `₹${n}`;
}

export default function WeekChart({ days }: { days: DayTotal[] }) {
  const { t, lang } = useLang();
  const bcp47 = langInfo(lang).bcp47;
  const dayName = new Intl.DateTimeFormat(bcp47, {
    timeZone: "Asia/Kolkata",
    weekday: "short",
  });
  const values = days.map((d) => d.spendInr);
  const heights = barHeights(values, PLOT_H, 3);
  const top = niceMax(values);
  const slot = W / days.length;
  const barW = Math.min(28, slot * 0.56);
  const alt = t("dash.chartAlt", {
    list: days.map((d) => `${dayName.format(d.dayStart)} ${formatInr(d.spendInr)}`).join(", "),
  });

  return (
    // Days run left to right in every language, Urdu included.
    <div dir="ltr">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={alt} className="block h-auto w-full">
        {/* scale: top line with its value, and the baseline */}
        <line
          x1={0}
          x2={W}
          y1={PLOT_TOP}
          y2={PLOT_TOP}
          className="stroke-gk-muted/50"
          strokeDasharray="3 4"
          strokeWidth={1}
        />
        <text x={0} y={PLOT_TOP - 6} textAnchor="start" className="fill-gk-subtle text-[11px] tabular-nums">
          {shortInr(top)}
        </text>
        <line x1={0} x2={W} y1={BASE_Y} y2={BASE_Y} className="stroke-gk-muted" strokeWidth={1} />
        {days.map((d, i) => {
          const isToday = i === days.length - 1;
          const x = i * slot + (slot - barW) / 2;
          const h = heights[i];
          return (
            <g key={d.dayStart}>
              {h > 0 && (
                <rect
                  x={x}
                  y={BASE_Y - h}
                  width={barW}
                  height={h}
                  rx={Math.min(6, barW / 3)}
                  className={isToday ? "fill-gk-text" : "fill-gk-subtle/45"}
                />
              )}
              {isToday && d.spendInr > 0 && (
                <text
                  x={x + barW / 2}
                  y={BASE_Y - h - 6}
                  textAnchor="middle"
                  className="fill-gk-text text-[11px] font-semibold tabular-nums"
                >
                  {shortInr(d.spendInr)}
                </text>
              )}
              <text
                x={i * slot + slot / 2}
                y={BASE_Y + 20}
                textAnchor="middle"
                className={`text-[11px] ${isToday ? "fill-gk-text font-semibold" : "fill-gk-subtle"}`}
              >
                {dayName.format(d.dayStart)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
