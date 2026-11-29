"use client";

import { Icon, StatusPill } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import { formatInr } from "@/lib/money";
import type { OwnerTruck } from "@/lib/owner-data";

interface TruckCardProps {
  truck: OwnerTruck;
  /** Tap: open this truck's ledger. */
  onOpen: (truckId: number) => void;
}

/** One truck on Today: plate, driver, today's spend, trip balance, diesel against the limit, flags. */
export default function TruckCard({ truck, onOpen }: TruckCardProps) {
  const { t } = useLang();
  const { trip } = truck;
  const balance = truck.balanceInr;
  const allowed = truck.dieselAllowedLitres;
  const dieselShare = allowed ? Math.min(1, truck.dieselLitres / allowed) : 0;
  const dieselOver = allowed !== null && truck.dieselLitres > allowed;
  const open = trip?.status === "open";

  return (
    <button
      type="button"
      onClick={() => onOpen(truck.truck.id)}
      className="flex w-full min-w-0 flex-col gap-4 rounded-gk-card bg-gk-surface p-4 text-start shadow-gk-soft transition-transform duration-150 ease-gk-spring active:scale-[0.985]"
    >
      <span className="flex w-full flex-wrap items-start gap-3">
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-[13px] bg-gk-raised text-gk-text">
          <Icon name="truck" size={24} />
        </span>
        <span className="flex-1">
          <span className="block whitespace-nowrap text-title2 font-semibold text-gk-text">
            <bdi>{truck.truck.plate}</bdi>
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-callout text-gk-subtle">
            <span>{truck.driver?.name ?? t("fleet.noDriver")}</span>
            {trip && (
              <>
                <span aria-hidden>·</span>
                <bdi>{trip.from_city}</bdi>
                <Icon name="arrow" size={14} />
                <bdi>{trip.to_city}</bdi>
              </>
            )}
          </span>
        </span>
        {truck.flagCount > 0 ? (
          <StatusPill tone="flag">{t("flag.count", { count: truck.flagCount })}</StatusPill>
        ) : (
          <StatusPill tone="saved">{t("flag.none")}</StatusPill>
        )}
      </span>

      <span className="grid w-full grid-cols-2 gap-3">
        <Stat label={t("owner.spentToday")} value={formatInr(truck.todaySpendInr)} />
        <Stat
          label={t("owner.tripBalance")}
          value={balance === null ? "—" : formatInr(balance)}
          tone={balance !== null && balance < 0 ? "text-gk-red" : undefined}
        />
      </span>

      {open && allowed !== null && (
        <span className="flex w-full flex-col gap-1.5">
          <span className="flex items-center justify-between text-caption text-gk-subtle">
            <span className="inline-flex items-center gap-1.5">
              <Icon name="fuel" size={15} />
              {t("cat.diesel")}
            </span>
            <span className={`tabular-nums ${dieselOver ? "text-gk-red" : ""}`} dir="ltr">
              {Math.round(truck.dieselLitres)} / {allowed} L
            </span>
          </span>
          <span aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-gk-raised">
            <span
              className={`block h-full rounded-full ${dieselOver ? "bg-gk-red" : "bg-gk-text"}`}
              style={{ width: `${Math.max(4, dieselShare * 100)}%` }}
            />
          </span>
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

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <span className="min-w-0 rounded-[16px] bg-gk-raised/50 px-3 py-2.5">
      <span className="block text-caption text-gk-subtle">{label}</span>
      <span className={`block text-title2 font-semibold tabular-nums ${tone ?? "text-gk-text"}`}>{value}</span>
    </span>
  );
}
