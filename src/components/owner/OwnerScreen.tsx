"use client";

// Owner "Today": headline numbers, what needs a look, 7-day spend, one card per
// truck, today by category and the latest entries across the fleet.

import { mergeBills } from "@/lib/bills";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarList, EmptyState, Icon, Panel, SectionLabel, Stat, timeAgo, type IconName } from "@/components/ui";
import { CATEGORY_ICON, categoryKey } from "@/components/driver/labels";
import { share } from "@/lib/dashboard";
import { useLang } from "@/lib/i18n/LangProvider";
import { langInfo } from "@/lib/langs";
import { formatInr } from "@/lib/money";
import AskPanel from "./AskPanel";
import OwnerFrame from "./OwnerFrame";
import { useOwner, type Feed } from "./OwnerContext";
import SummaryButton from "./SummaryButton";
import TruckCard from "./TruckCard";
import WeekChart from "./WeekChart";
import { docAlertText } from "./where";

/** How many entries the activity feed shows. */
const FEED_ROWS = 6;

export default function TodayView() {
  const { t, lang } = useLang();
  const router = useRouter();
  const { me, feed, setTruckFilter } = useOwner();
  const bcp47 = langInfo(lang).bcp47;
  // The server's clock (India time) once the first refresh answers.
  const date = feed
    ? new Intl.DateTimeFormat(bcp47, { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" }).format(
        feed.serverTime,
      )
    : null;

  function openTruck(id: number) {
    setTruckFilter(id);
    router.push("/owner/ledger");
  }

  return (
    <OwnerFrame title={t("tab.today")} subtitle={[me?.fleet.name, date].filter(Boolean).join(" · ")}>
      {(f) => {
        const { overview } = f;
        const openTrips = f.trucks.filter((tr) => tr.trip?.status === "open").length;
        const cashOut = f.trucks.reduce((n, tr) => (tr.trip?.status === "open" ? n + Math.max(0, tr.balanceInr ?? 0) : n), 0);
        return (
          <>
            <section aria-label={t("tab.today")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label={t("owner.spentToday")} value={formatInr(overview.todayInr)} />
              <Stat label={t("dash.last7")} value={formatInr(overview.weekInr)} />
              <Stat label={t("owner.cashWithDriver")} value={formatInr(cashOut)} />
              <Stat label={t("dash.openTrips")} value={`${openTrips} / ${f.trucks.length}`} />
            </section>

            <AskPanel />

            {/*
              One grid, so nothing leaves a hole. Laptop: attention and the week on the left,
              the day on the right at the same height, every truck full width below.
              Phone: attention, then the trucks (what an owner looks for first), then the rest.
              The page is in phone order (what Tab and screen readers follow); the laptop places it by grid.
            */}
            <div className="grid gap-5 lg:grid-cols-3">
              <div className="flex min-w-0 flex-col gap-5 lg:col-span-2 lg:col-start-1 lg:row-start-1">
                <Attention feed={f} onOpen={openTruck} />
                {/* Takes whatever height the right column leaves, so the two columns end together. */}
                <Panel aria-labelledby="owner-week" className="flex min-w-0 flex-1 flex-col gap-3">
                  <SectionLabel id="owner-week">{t("dash.last7")}</SectionLabel>
                  <div className="flex flex-1 flex-col justify-end">
                    <WeekChart days={overview.week} tall />
                  </div>
                </Panel>
              </div>
              <section aria-labelledby="owner-trucks" className="flex min-w-0 flex-col gap-3 lg:col-span-3 lg:row-start-2">
                <SectionLabel id="owner-trucks">{t("fleet.trucks")}</SectionLabel>
                {f.trucks.length === 0 ? (
                  <EmptyState icon="truck" title={t("fleet.noTrucks")} hint={t("fleet.noTrucksHint")} />
                ) : (
                  <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
                    {f.trucks.map((tr) => (
                      <li key={tr.truck.id} className="min-w-0">
                        <TruckCard
                          truck={tr}
                          live={f.live.find((l) => l.truckId === tr.truck.id)}
                          nowMs={f.serverTime}
                          onOpen={openTruck}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <div className="flex min-w-0 flex-col gap-5 lg:col-start-3 lg:row-start-1">
                <SummaryButton />
                <TodayByCategory feed={f} />
                <Activity feed={f} bcp47={bcp47} />
              </div>
            </div>
          </>
        );
      }}
    </OwnerFrame>
  );
}

/** Flagged entries and papers about to expire, in one short list. */
function Attention({ feed, onOpen }: { feed: Feed; onOpen: (truckId: number) => void }) {
  const { t } = useLang();
  const nameOf = (id: number) => {
    const tr = feed.trucks.find((x) => x.truck.id === id)?.truck;
    return tr ? (tr.name ?? tr.plate) : "";
  };
  const flagged = feed.trucks.filter((tr) => tr.flagCount > 0);
  const empty = flagged.length === 0 && feed.docAlerts.length === 0;
  return (
    <Panel aria-labelledby="owner-attention" className="flex flex-col gap-1">
      <SectionLabel id="owner-attention">{t("attention.title")}</SectionLabel>
      {empty ? (
        <p className="flex items-center gap-2 py-1 text-callout text-gk-subtle">
          <Icon name="check" size={18} className="text-gk-green" />
          {t("attention.none")}
        </p>
      ) : (
        <ul>
          {flagged.map((tr) => (
            <AttentionRow
              key={`f${tr.truck.id}`}
              icon="flag"
              tone="text-gk-red"
              title={nameOf(tr.truck.id)}
              text={t("attention.flags", { count: tr.flagCount })}
              onClick={() => onOpen(tr.truck.id)}
            />
          ))}
          {feed.docAlerts.map((d) => (
            <AttentionRow
              key={`d${d.truckId}${d.kind}`}
              icon="paper"
              tone={d.daysLeft < 0 ? "text-gk-red" : "text-gk-yellow"}
              title={nameOf(d.truckId)}
              text={docAlertText(d, t)}
              href="/owner/fleet"
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

interface AttentionRowProps {
  icon: IconName;
  tone: string;
  title: string;
  text: string;
  href?: string;
  onClick?: () => void;
}

function AttentionRow({ icon, tone, title, text, href, onClick }: AttentionRowProps) {
  const look =
    "-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-3 rounded-[12px] px-2 py-2 text-start transition-colors hover:bg-gk-raised/50";
  const body = (
    <>
      <Icon name={icon} size={20} className={tone} />
      <span className="min-w-0 flex-1 text-callout">
        <bdi className="font-semibold text-gk-text">{title}</bdi> <span className="text-gk-subtle">{text}</span>
      </span>
      <Icon name="chevron" size={16} className="text-gk-muted" />
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} className={look}>
          {body}
        </Link>
      ) : (
        <button type="button" onClick={onClick} className={look}>
          {body}
        </button>
      )}
    </li>
  );
}

function TodayByCategory({ feed }: { feed: Feed }) {
  const { t } = useLang();
  const rows = feed.overview.todayByCategory;
  return (
    <Panel aria-labelledby="owner-cats" className="flex flex-col gap-3">
      <SectionLabel id="owner-cats">{t("owner.spentToday")}</SectionLabel>
      {rows.length === 0 ? (
        <p className="text-callout text-gk-subtle">{t("dash.nothingToday")}</p>
      ) : (
        <BarList
          label={t("dash.byCategory")}
          rows={rows.map((c) => ({
            key: c.category,
            icon: CATEGORY_ICON[c.category] ?? "receipt",
            label: t(categoryKey(c.category)),
            value: formatInr(c.amountInr),
            share: share(c.amountInr, rows[0].amountInr),
          }))}
        />
      )}
    </Panel>
  );
}

function Activity({ feed, bcp47 }: { feed: Feed; bcp47: string }) {
  const { t } = useLang();
  // A bill paid two ways is one line (lib/bills.ts).
  const recent = mergeBills(feed.entries.filter((e) => e.status === "confirmed")).slice(0, FEED_ROWS);
  return (
    <Panel aria-labelledby="owner-activity" className="flex flex-col gap-1">
      <SectionLabel
        id="owner-activity"
        trailing={
          <Link href="/owner/ledger" className="-my-3 inline-flex min-h-12 items-center text-callout text-gk-sky hover:underline">
            {t("report.all")}
          </Link>
        }
      >
        {t("dash.activity")}
      </SectionLabel>
      {recent.length === 0 ? (
        <p className="pt-1 text-callout text-gk-subtle">{t("dash.noEntries")}</p>
      ) : (
        <ul>
          {recent.map((e) => (
            <li key={e.id} className="flex min-h-14 items-center gap-3 border-b border-gk-text/[0.06] py-2 last:border-b-0">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-gk-raised text-gk-text">
                <Icon name={CATEGORY_ICON[e.category] ?? "receipt"} size={19} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-callout font-medium">{t(categoryKey(e.category))}</span>
                <span className="block truncate text-caption text-gk-subtle">
                  {e.driver_name ?? "—"} · <bdi>{e.truck_name ?? e.truck_plate}</bdi>
                </span>
              </span>
              <span className="shrink-0 text-end">
                <span className="block text-callout font-semibold tabular-nums">{formatInr(e.amount_inr)}</span>
                <span className="block text-caption text-gk-subtle">{timeAgo(e.created_at, feed.serverTime, bcp47)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
