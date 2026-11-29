"use client";

// Owner "Today" tab: the fleet's spend today, the spoken summary, one card per truck.

import { useRouter } from "next/navigation";
import { EmptyState, StatusPill } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import { langInfo } from "@/lib/langs";
import { formatInr } from "@/lib/money";
import OwnerFrame from "./OwnerFrame";
import { useOwner } from "./OwnerContext";
import SummaryButton from "./SummaryButton";
import TruckCard from "./TruckCard";

export { POLL_MS } from "./OwnerContext";

export default function TodayView() {
  const { t, lang } = useLang();
  const router = useRouter();
  const { me, feed, setTruckFilter } = useOwner();
  // The server's clock (India time) once the first poll answers.
  const date = feed
    ? new Intl.DateTimeFormat(langInfo(lang).bcp47, { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" }).format(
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
        const spentToday = f.trucks.reduce((n, tr) => n + tr.todaySpendInr, 0);
        const flags = f.trucks.reduce((n, tr) => n + tr.flagCount, 0);
        return (
          <>
            <section aria-label={t("owner.spentToday")} className="flex flex-col gap-1">
              <p className="text-callout text-gk-subtle">{t("owner.spentToday")}</p>
              <p className="text-[clamp(2.5rem,13vw,3.5rem)] font-semibold leading-none tracking-tight tabular-nums">
                {formatInr(spentToday)}
              </p>
              {flags > 0 && (
                <StatusPill tone="flag" className="mt-2 self-start">
                  {t("flag.count", { count: flags })}
                </StatusPill>
              )}
            </section>

            <SummaryButton />

            {f.trucks.length === 0 ? (
              <EmptyState icon="truck" title={t("fleet.noTrucks")} hint={t("fleet.noTrucksHint")} />
            ) : (
              <ul className="flex flex-col gap-3" aria-label={t("fleet.trucks")}>
                {f.trucks.map((tr) => (
                  <li key={tr.truck.id}>
                    <TruckCard truck={tr} onOpen={openTruck} />
                  </li>
                ))}
              </ul>
            )}
          </>
        );
      }}
    </OwnerFrame>
  );
}
