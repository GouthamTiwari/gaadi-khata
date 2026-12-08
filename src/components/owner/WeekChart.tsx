"use client";

// Last 7 days of fleet spend, today last.

import type { DayTotal } from "@/lib/dashboard";
import { useLang } from "@/lib/i18n/LangProvider";
import { langInfo } from "@/lib/langs";
import ColumnChart from "./ColumnChart";

export default function WeekChart({ days }: { days: DayTotal[] }) {
  const { t, lang } = useLang();
  const bcp47 = langInfo(lang).bcp47;
  const tick = new Intl.DateTimeFormat(bcp47, { timeZone: "Asia/Kolkata", weekday: "short" });
  const name = new Intl.DateTimeFormat(bcp47, { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });
  return (
    <ColumnChart
      caption={t("dash.last7")}
      height={132}
      series={[{ label: t("dash.spent"), fill: "bg-gk-out" }]}
      columns={days.map((d) => ({
        key: d.dayStart,
        tick: tick.format(d.dayStart),
        name: name.format(d.dayStart),
        values: [d.spendInr],
      }))}
    />
  );
}
