"use client";

// Last 7 days of fleet spend, today last.

import { useEffect, useState } from "react";
import type { DayTotal } from "@/lib/dashboard";
import { useLang } from "@/lib/i18n/LangProvider";
import { langInfo } from "@/lib/langs";
import ColumnChart from "./ColumnChart";

/** tall: a taller chart for the laptop's two-column Today page. */
export default function WeekChart({ days, tall = false }: { days: DayTotal[]; tall?: boolean }) {
  const { t, lang } = useLang();
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const bcp47 = langInfo(lang).bcp47;
  const tick = new Intl.DateTimeFormat(bcp47, { timeZone: "Asia/Kolkata", weekday: "short" });
  const name = new Intl.DateTimeFormat(bcp47, { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });
  return (
    <ColumnChart
      caption={t("dash.last7")}
      height={tall && wide ? 232 : 132}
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
