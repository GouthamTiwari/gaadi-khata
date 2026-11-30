"use client";

import { Icon, StatusPill, TruckTitle } from "@/components/ui";
import { tripDay } from "@/lib/dashboard";
import { useLang } from "@/lib/i18n/LangProvider";
import { cashStanding, formatInr } from "@/lib/money";
import type { OwnerTruck } from "@/lib/owner-data";
import { cashLabel } from "./cash-label";

interface TruckCardProps {
  truck: OwnerTruck;
  /** Server clock, so "day N" of the trip does not depend on the phone's clock. */
  nowMs: number;
  /** Tap: open this truck's ledger. */
  onOpen: (truckId: number) => void;
}

/** One truck on Today: name over plate, driver, route and trip day, cash, today's spend, diesel, flags. */
export default function TruckCard({ truck, nowMs, onOpen }: TruckCardProps) {
  const { t } = useLang();
  const { trip } = truck;
  const balance = truck.balanceInr;
  const open = trip?.status === "open";

  return (
    <button
      type="button"
      onClick={() => onOpen(truck.truck.id)}
      className="flex w-full min-w-0 flex-col gap-3 rounded-[20px] border border-gk-text/[0.08] bg-gk-surface p-4 text-start transition-transform duration-150 ease-gk-spring active:scale-[0.985] motion-reduce:transition-none"
    >
      <span className="flex w-full items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-gk-raised text-gk-text">
          <Icon name="truck" size={22} />
        </span>
        <span className="min-w-0 flex-1">
          <TruckTitle name={truck.truck.name} plate={truck.truck.plate} />
        </span>
        {truck.flagCount > 0 ? (
          <StatusPill tone="flag" className="shrink-0">
            {t("flag.count", { count: truck.flagCount })}
          </StatusPill>
        ) : (
          <StatusPill tone="saved" className="shrink-0">
            {t("flag.none")}
          </StatusPill>
        )}
      </span>

      <span className="flex w-full flex-col gap-0.5 text-callout">
        <span className="inline-flex items-center gap-1.5 text-gk-text">
          <Icon name="person" size={15} className="text-gk-subtle" />
          {truck.driver?.name ?? t("fleet.noDriver")}
        </span>
        {trip && (
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-gk-subtle">
            <bdi>{trip.from_city}</bdi>
            <Icon name="arrow" size={13} />
            <bdi>{trip.to_city}</bdi>
            {open && (
              <span className="tabular-nums">
                · {t("dash.day", { day: tripDay(trip.opened_at, nowMs) })} · {t("dash.km", { km: trip.distance_km })}
              </span>
            )}
          </span>
        )}
      </span>

      <span className="grid w-full grid-cols-2 gap-3 border-t border-gk-text/[0.06] pt-3">
        <Figure label={t("owner.spentToday")} value={formatInr(truck.todaySpendInr)} />
        <Figure
          label={cashLabel(balance, truck.driver?.name ?? null, t)}
          value={balance === null ? "—" : formatInr(cashStanding(balance).amountInr)}
          tone={balance !== null && balance < 0 ? "text-gk-yellow" : undefined}
        />
      </span>

      {trip?.status === "closed" && (
        <span className="inline-flex items-center gap-1.5 text-caption text-gk-subtle">
          <Icon name="lock" size={14} />
          {t("settle.closed")}
        </span>
      )}
    </button>
  );
}

function Figure({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <span className="min-w-0">
      <span className="block truncate text-caption text-gk-subtle">{label}</span>
      <span className={`block text-title2 font-semibold tabular-nums ${tone ?? "text-gk-text"}`}>{value}</span>
    </span>
  );
}
