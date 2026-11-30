"use client";

import { Icon, Meter, StatusPill, TruckTitle } from "@/components/ui";
import { dieselTone, share, tripDay } from "@/lib/dashboard";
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
  const allowed = truck.dieselAllowedLitres;
  const tone = dieselTone(truck.dieselLitres, allowed);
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

      {open && allowed !== null && allowed > 0 && (
        <span className="flex w-full flex-col gap-1.5">
          <span className="flex items-center justify-between gap-2 text-caption text-gk-subtle">
            <span className="inline-flex items-center gap-1.5">
              <Icon name="fuel" size={14} />
              {t("cat.diesel")}
              {tone !== "ok" && (
                <span className={tone === "over" ? "text-gk-red" : "text-gk-yellow"}>
                  · {t(tone === "over" ? "dash.overLimit" : "dash.nearLimit")}
                </span>
              )}
            </span>
            <span className="tabular-nums">
              {t("dash.dieselOf", {
                used: Math.round(truck.dieselLitres),
                allowed,
              })}
            </span>
          </span>
          <Meter
            value={share(truck.dieselLitres, allowed)}
            tone={tone === "over" ? "over" : tone === "warn" ? "warn" : "default"}
          />
        </span>
      )}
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
