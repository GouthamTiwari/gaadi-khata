"use client";

// Owner "Reports": freight, spends and earning for 7, 30 or 90 days against the
// period before, what stands out, per truck, per driver and every closed trip.

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { BarList, Button, buttonClasses, EmptyState, Icon, Panel, SectionLabel, SegmentedControl, Stat, type IconName } from "@/components/ui";
import { CATEGORY_ICON, categoryKey } from "@/components/driver/labels";
import { api } from "@/components/ui/api";
import { share } from "@/lib/dashboard";
import { ltr, type Translate } from "@/lib/i18n/core";
import { useLang } from "@/lib/i18n/LangProvider";
import { langInfo } from "@/lib/langs";
import { formatInr } from "@/lib/money";
import { REPORT_DAYS, type Insight, type Report, type TripLine } from "@/lib/reports";
import ColumnChart from "./ColumnChart";
import OwnerFrame, { LoadingBlocks } from "./OwnerFrame";

/** Trips shown before "Show all". */
const TRIP_ROWS = 8;

type DaysKey = "7" | "30" | "90";

export default function ReportsView() {
  const { t } = useLang();
  const [days, setDays] = useState<DaysKey>("30");
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ report: Report | null; failed: boolean }>({ report: null, failed: false });

  useEffect(() => {
    let live = true;
    void api<Report>(`/api/owner/report?days=${days}`).then((res) => {
      if (live) setLoaded((old) => (res.ok && res.data ? { report: res.data, failed: false } : { ...old, failed: true }));
    });
    return () => {
      live = false;
    };
  }, [days, attempt]);

  const { report, failed } = loaded;
  return (
    <OwnerFrame
      title={t("tab.reports")}
      controls={
        <SegmentedControl<DaysKey>
          label={t("report.period")}
          value={days}
          onChange={setDays}
          segments={REPORT_DAYS.map((d) => ({ value: String(d) as DaysKey, label: <span className="whitespace-nowrap">{t("report.days", { days: d })}</span> }))}
        />
      }
    >
      {() =>
        report ? (
          <div
            aria-busy={String(report.days) !== days}
            className={`flex flex-col gap-5 transition-opacity duration-200 ${String(report.days) !== days ? "opacity-60" : ""}`}
          >
            <ReportBody report={report} />
          </div>
        ) : failed ? (
          <EmptyState
            icon="warning"
            title={t("err.loadFailed")}
            action={
              <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
                {t("common.retry")}
              </Button>
            }
          />
        ) : (
          <LoadingBlocks label={t("common.loading")} />
        )
      }
    </OwnerFrame>
  );
}

function signedInr(n: number): string {
  return n < 0 ? `−${formatInr(-n)}` : formatInr(n);
}

function ReportBody({ report: r }: { report: Report }) {
  const { t, lang } = useLang();
  const bcp47 = langInfo(lang).bcp47;
  const day = new Intl.DateTimeFormat(bcp47, { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
  const before = (n: number) => t("report.before", { amount: signedInr(n), days: r.days });
  // A date under every column for a week, one a week for a month, every fourth week for 90 days.
  const every = r.buckets.length > 14 ? 7 : r.buckets.length > 7 ? 4 : 1;

  return (
    <>
      <section aria-label={t("tab.reports")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("settle.freight")} value={formatInr(r.freightInr)} note={before(r.previous.freightInr)} />
        <Stat label={t("dash.spent")} value={formatInr(r.spendInr)} note={before(r.previous.spendInr)} />
        <Stat
          label={t("report.earning")}
          value={signedInr(r.earningInr)}
          note={r.driverPayInr > 0 ? `${t("report.afterPay", { amount: formatInr(r.driverPayInr) })} · ${before(r.previous.earningInr)}` : before(r.previous.earningInr)}
          tone={r.earningInr < 0 ? "text-gk-red" : undefined}
        />
        <Stat
          label={t("report.costPerKm")}
          value={r.costPerKmInr === null ? "—" : formatInr(r.costPerKmInr)}
          note={`${t("report.tripCount", { count: r.tripCount })} · ${t("dash.km", { km: r.km.toLocaleString("en-IN") })}`}
        />
      </section>

      {/*
        Two columns that each stack their own cards, so a tall card on one side never
        leaves a hole on the other. On a phone the columns dissolve and order-* keeps the reading order.
      */}
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2 max-lg:contents">
          <Panel aria-labelledby="rep-flow" className="flex min-w-0 flex-col gap-3 max-lg:order-1">
            <SectionLabel id="rep-flow">{t("report.inOut")}</SectionLabel>
            <ColumnChart
              caption={t("report.inOut")}
              series={[
                { label: t("settle.freight"), fill: "bg-gk-in" },
                { label: t("dash.spent"), fill: "bg-gk-out" },
              ]}
              columns={r.buckets.map((b, i) => ({
                key: b.from,
                tick: (r.buckets.length - 1 - i) % every === 0 ? day.format(b.from) : "",
                name: b.to - b.from > 86_400_000 ? `${day.format(b.from)} – ${day.format(b.to - 1)}` : day.format(b.from),
                values: [b.freightInr, b.spendInr],
              }))}
            />
          </Panel>
          <Panel aria-labelledby="rep-trucks" className="min-w-0 max-lg:order-3">
            <SectionLabel id="rep-trucks">{t("report.byTruck")}</SectionLabel>
            <Rows>
              {r.trucks.map((tr) => (
                <Line
                  key={tr.truckId}
                  title={<bdi>{tr.name ?? tr.plate}</bdi>}
                  facts={[
                    t("report.tripCount", { count: tr.trips }),
                    t("dash.km", { km: tr.km.toLocaleString("en-IN") }),
                    tr.kmpl !== null ? t("report.kmpl", { kmpl: tr.kmpl }) : null,
                    tr.costPerKmInr !== null ? `${t("report.costPerKm")} ${ltr(formatInr(tr.costPerKmInr))}` : null,
                  ]}
                  amountInr={tr.freightInr - tr.spendInr}
                />
              ))}
            </Rows>
          </Panel>
          <div className="min-w-0 max-lg:order-5">
            <Trips trips={r.trips} day={day} />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-5 max-lg:contents">
          <Panel aria-labelledby="rep-insights" className="flex flex-col gap-3 max-lg:order-2">
            <SectionLabel id="rep-insights">{t("report.standsOut")}</SectionLabel>
            {r.insights.length === 0 ? (
              <p className="text-callout text-gk-subtle">{t("report.nothing")}</p>
            ) : (
              <ul className="flex flex-col gap-3.5">
                {r.insights.map((i) => (
                  <li key={i.kind} className="flex items-start gap-3 text-callout">
                    <Icon name={INSIGHT_LOOK[i.kind].icon} size={20} className={`mt-0.5 ${INSIGHT_LOOK[i.kind].tone}`} />
                    <span>{insightText(i, t)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel aria-labelledby="rep-cats" className="flex flex-col gap-3 max-lg:order-4">
            <SectionLabel id="rep-cats">{t("dash.byCategory")}</SectionLabel>
            <BarList
              label={t("dash.byCategory")}
              rows={r.categories.map((c) => ({
                key: c.category,
                icon: CATEGORY_ICON[c.category] ?? "receipt",
                label: t(categoryKey(c.category)),
                value: formatInr(c.amountInr),
                share: share(c.amountInr, r.categories[0].amountInr),
              }))}
            />
          </Panel>
          <Panel aria-labelledby="rep-drivers" className="max-lg:order-6">
            <SectionLabel id="rep-drivers">{t("report.byDriver")}</SectionLabel>
            <Rows>
              {r.drivers.map((d) => (
                <li key={d.driverId} className="border-b border-gk-text/[0.06] py-3 last:border-b-0 last:pb-0">
                  <p className="text-callout font-semibold">{d.name}</p>
                  <p className="text-caption text-gk-subtle">
                    {[
                      t("report.tripCount", { count: d.trips }),
                      t("dash.km", { km: d.km.toLocaleString("en-IN") }),
                      t("report.entryCount", { count: d.entries }),
                    ].join(" · ")}
                  </p>
                </li>
              ))}
            </Rows>
          </Panel>
          <div className="flex flex-col gap-2 max-lg:order-7">
          <Download kind="ledger" days={r.days} label={t("report.ledgerFile")} />
          <Download kind="trips" days={r.days} label={t("report.tripsFile")} />
          </div>
        </div>
      </div>
    </>
  );
}

function Rows({ children }: { children: ReactNode }) {
  return <ul className="mt-1">{children}</ul>;
}

/** Name and facts on the left, what it earned on the right. */
function Line({ title, facts, amountInr }: { title: ReactNode; facts: (string | null)[]; amountInr: number }) {
  return (
    <li className="flex items-center justify-between gap-4 border-b border-gk-text/[0.06] py-3 last:border-b-0 last:pb-0">
      <span className="min-w-0">
        <span className="block truncate text-callout font-semibold">{title}</span>
        <span className="block text-caption text-gk-subtle">{facts.filter(Boolean).join(" · ")}</span>
      </span>
      <Earning amountInr={amountInr} />
    </li>
  );
}

function Earning({ amountInr }: { amountInr: number }) {
  return (
    <span className={`shrink-0 text-body font-semibold tabular-nums ${amountInr < 0 ? "text-gk-red" : "text-gk-text"}`}>
      {signedInr(amountInr)}
    </span>
  );
}

function Trips({ trips, day }: { trips: TripLine[]; day: Intl.DateTimeFormat }) {
  const { t } = useLang();
  const [all, setAll] = useState(false);
  const shown = all ? trips : trips.slice(0, TRIP_ROWS);
  return (
    <Panel aria-labelledby="rep-trips" className="min-w-0">
      <SectionLabel id="rep-trips">{t("report.trips")}</SectionLabel>
      {trips.length === 0 && <p className="pt-2 text-callout text-gk-subtle">{t("report.noTrips")}</p>}
      <Rows>
        {shown.map((tr) => (
          <li key={tr.id} className="border-b border-gk-text/[0.06] last:border-b-0">
            <Link
              href={`/owner/reports/trip/${tr.id}`}
              className="-mx-2 flex min-h-14 items-center justify-between gap-4 rounded-[12px] px-2 py-2.5 transition-colors hover:bg-gk-raised/50"
            >
              <span className="min-w-0">
                <span className="block truncate text-callout font-semibold">
                  <bdi>{tr.fromCity}</bdi> → <bdi>{tr.toCity}</bdi>
                </span>
                <span className="block truncate text-caption text-gk-subtle">
                  {[day.format(tr.closedAt ?? tr.openedAt), tr.truckName ?? tr.plate, tr.driverName, t("dash.km", { km: tr.distanceKm })]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <Earning amountInr={tr.earningInr} />
                <Icon name="chevron" size={16} className="text-gk-muted" />
              </span>
            </Link>
          </li>
        ))}
      </Rows>
      {!all && trips.length > TRIP_ROWS && (
        <Button variant="plain" size="md" fullWidth onClick={() => setAll(true)} className="mt-2 text-gk-sky">
          {t("report.all")} ({trips.length})
        </Button>
      )}
    </Panel>
  );
}

function Download({ kind, days, label }: { kind: "ledger" | "trips"; days: number; label: string }) {
  return (
    <a href={`/api/owner/report/export?days=${days}&kind=${kind}`} download className={buttonClasses({ variant: "secondary", size: "md", fullWidth: true })}>
      <Icon name="download" size={20} />
      {label}
    </a>
  );
}

const INSIGHT_LOOK: Record<Insight["kind"], { icon: IconName; tone: string }> = {
  loss_trips: { icon: "warning", tone: "text-gk-red" },
  low_mileage: { icon: "fuel", tone: "text-gk-yellow" },
  costly_truck: { icon: "truck", tone: "text-gk-yellow" },
  spend_up: { icon: "trend-up", tone: "text-gk-yellow" },
  spend_down: { icon: "trend-down", tone: "text-gk-green" },
  top_category: { icon: "chart", tone: "text-gk-sky" },
};

/** One insight as a sentence in the owner's language. */
export function insightText(i: Insight, t: Translate): string {
  switch (i.kind) {
    case "loss_trips":
      return t("insight.loss", { count: i.count });
    case "low_mileage":
      return t("insight.mileage", { truck: i.truck, kmpl: i.kmpl, rated: i.ratedKmpl });
    case "costly_truck":
      return t("insight.costly", { truck: i.truck, cost: formatInr(i.costPerKmInr), fleet: formatInr(i.fleetPerKmInr) });
    case "spend_up":
      return t("insight.up", { percent: i.percent });
    case "spend_down":
      return t("insight.down", { percent: i.percent });
    case "top_category":
      return t("insight.top", { category: t(categoryKey(i.category)), percent: i.percent });
  }
}
