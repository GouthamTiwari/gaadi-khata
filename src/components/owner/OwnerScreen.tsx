"use client";

// Owner "Today" tab: KPIs, the spoken summary, 7-day spend, today by category,
// one card per truck and the latest entries across the fleet.

import { useRouter } from "next/navigation";
import { BarList, EmptyState, Icon, Panel, SectionLabel, timeAgo } from "@/components/ui";
import { CATEGORY_ICON, categoryKey } from "@/components/driver/labels";
import { share } from "@/lib/dashboard";
import { useLang } from "@/lib/i18n/LangProvider";
import { langInfo } from "@/lib/langs";
import { formatInr } from "@/lib/money";
import OwnerFrame from "./OwnerFrame";
import { useOwner } from "./OwnerContext";
import SummaryButton from "./SummaryButton";
import TruckCard from "./TruckCard";
import WeekChart from "./WeekChart";

export { POLL_MS } from "./OwnerContext";

/** How many entries the activity feed shows. */
const FEED_ROWS = 8;

export default function TodayView() {
  const { t, lang } = useLang();
  const router = useRouter();
  const { me, feed, setTruckFilter } = useOwner();
  const bcp47 = langInfo(lang).bcp47;
  // The server's clock (India time) once the first poll answers.
  const date = feed
    ? new Intl.DateTimeFormat(bcp47, {
        timeZone: "Asia/Kolkata",
        weekday: "long",
        day: "numeric",
        month: "long",
      }).format(feed.serverTime)
    : null;

  function openTruck(id: number) {
    setTruckFilter(id);
    router.push("/owner/ledger");
  }

  return (
    <OwnerFrame title={t("tab.today")} subtitle={[me?.fleet.name, date].filter(Boolean).join(" · ")}>
      {(f) => {
        const { overview } = f;
        const flags = f.trucks.reduce((n, tr) => n + tr.flagCount, 0);
        const openTrips = f.trucks.filter((tr) => tr.trip?.status === "open").length;
        const topCategory = overview.todayByCategory[0]?.amountInr ?? 0;
        const recent = f.entries.filter((e) => e.status === "confirmed").slice(0, FEED_ROWS);
        return (
          <>
            <section aria-label={t("owner.spentToday")} className="grid grid-cols-2 gap-3">
              <Kpi label={t("owner.spentToday")} value={formatInr(overview.todayInr)} />
              <Kpi label={t("dash.thisWeek")} value={formatInr(overview.weekInr)} />
              <Kpi label={t("dash.openTrips")} value={`${openTrips} / ${f.trucks.length}`} />
              <Kpi
                label={t("dash.toCheck")}
                value={String(flags)}
                tone={flags > 0 ? "text-gk-red" : undefined}
                icon={flags > 0 ? "flag" : "check"}
              />
            </section>

            <SummaryButton />

            <Panel aria-labelledby="owner-week" className="flex flex-col gap-3">
              <SectionLabel id="owner-week">{t("dash.last7")}</SectionLabel>
              <WeekChart days={overview.week} />
            </Panel>

            <Panel aria-labelledby="owner-cats" className="flex flex-col gap-3">
              <SectionLabel id="owner-cats">{t("dash.byCategory")}</SectionLabel>
              {overview.todayByCategory.length === 0 ? (
                <p className="text-callout text-gk-subtle">{t("dash.nothingToday")}</p>
              ) : (
                <BarList
                  label={t("dash.byCategory")}
                  rows={overview.todayByCategory.map((c) => ({
                    key: c.category,
                    icon: CATEGORY_ICON[c.category] ?? "receipt",
                    label: t(categoryKey(c.category)),
                    value: formatInr(c.amountInr),
                    share: share(c.amountInr, topCategory),
                  }))}
                />
              )}
            </Panel>

            <section aria-labelledby="owner-trucks" className="flex flex-col gap-3">
              <SectionLabel id="owner-trucks">{t("fleet.trucks")}</SectionLabel>
              {f.trucks.length === 0 ? (
                <EmptyState icon="truck" title={t("fleet.noTrucks")} hint={t("fleet.noTrucksHint")} />
              ) : (
                <ul className="flex flex-col gap-3">
                  {f.trucks.map((tr) => (
                    <li key={tr.truck.id}>
                      <TruckCard truck={tr} nowMs={f.serverTime} onOpen={openTruck} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <Panel aria-labelledby="owner-activity" className="flex flex-col gap-1">
              <SectionLabel id="owner-activity">{t("dash.activity")}</SectionLabel>
              {recent.length === 0 ? (
                <p className="pt-1 text-callout text-gk-subtle">{t("dash.noEntries")}</p>
              ) : (
                <ul>
                  {recent.map((e) => (
                    <li
                      key={e.id}
                      className="flex min-h-14 items-center gap-3 border-b border-gk-text/[0.06] py-2 last:border-b-0"
                    >
                      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-gk-raised text-gk-text">
                        <Icon name={CATEGORY_ICON[e.category] ?? "receipt"} size={19} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body">{t(categoryKey(e.category))}</span>
                        <span className="block truncate text-caption text-gk-subtle">
                          {e.driver_name ?? "—"} · <bdi>{e.truck_name ?? e.truck_plate}</bdi>
                        </span>
                      </span>
                      <span className="shrink-0 text-end">
                        <span className="block text-body font-semibold tabular-nums">{formatInr(e.amount_inr)}</span>
                        <span className="block text-caption text-gk-subtle">
                          {timeAgo(e.created_at, f.serverTime, bcp47)}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </>
        );
      }}
    </OwnerFrame>
  );
}

function Kpi({ label, value, tone, icon }: { label: string; value: string; tone?: string; icon?: "flag" | "check" }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-[18px] border border-gk-text/[0.08] bg-gk-surface px-4 py-3">
      <span className="truncate text-caption font-semibold uppercase tracking-[0.06em] text-gk-subtle">{label}</span>
      <span
        className={`inline-flex items-center gap-1.5 truncate font-semibold leading-tight tracking-tight tabular-nums text-title2 ${tone ?? "text-gk-text"}`}
      >
        {icon && <Icon name={icon} size={20} strokeWidth={2.2} />}
        {value}
      </span>
    </div>
  );
}
