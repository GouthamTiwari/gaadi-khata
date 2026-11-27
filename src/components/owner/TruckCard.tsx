"use client";

import type { ReactNode } from "react";
import { formatMileage } from "@/lib/flags";
import { formatInr } from "@/lib/money";
import type { OwnerTruck } from "@/lib/owner-data";

interface TruckCardProps {
  truck: OwnerTruck;
  /** True when the ledger below shows only this truck. */
  selected: boolean;
  onToggleSelect: (truckId: number) => void;
  /** Extra controls under the numbers (Task 10 puts the settle-trip panel here). */
  footer?: ReactNode;
}

/** One truck: today's spend, trip balance, diesel against the limit and a red flag badge. */
export default function TruckCard({ truck, selected, onToggleSelect, footer }: TruckCardProps) {
  const { trip } = truck;
  const plate = truck.truck.plate;
  const balance = truck.balanceInr;
  const dieselOver = truck.dieselAllowedLitres !== null && truck.dieselLitres > truck.dieselAllowedLitres;

  return (
    <article
      aria-labelledby={`truck-${truck.truck.id}-title`}
      className={`flex min-w-0 flex-col gap-3 rounded-2xl border-2 p-4 ${
        selected ? "border-blue-800 bg-blue-50" : "border-neutral-900 bg-white"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={`truck-${truck.truck.id}-title`} className="break-words text-xl font-bold leading-tight">
            {plate}
          </h2>
          <p className="break-words text-base text-neutral-800">
            {truck.driver?.name ?? "No driver / ड्राइवर नहीं"}
            {trip && (
              <>
                {" · "}
                {trip.from_city} → {trip.to_city} · {trip.distance_km} km
              </>
            )}
          </p>
        </div>
        <FlagBadge count={truck.flagCount} />
      </div>

      <dl className="grid grid-cols-2 gap-3">
        <div className="min-w-0 rounded-xl bg-neutral-100 p-3">
          <dt className="text-sm text-neutral-700">Today&apos;s spend / आज का खर्चा</dt>
          <dd className="text-2xl font-bold">{formatInr(truck.todaySpendInr)}</dd>
        </div>
        <div className="min-w-0 rounded-xl bg-neutral-100 p-3">
          <dt className="text-sm text-neutral-700">Trip balance / ट्रिप बाकी</dt>
          <dd className={`text-2xl font-bold ${balance !== null && balance < 0 ? "text-red-700" : ""}`}>
            {balance === null ? "—" : formatInr(balance)}
          </dd>
        </div>
        {trip && truck.dieselAllowedLitres !== null && (
          <div className="col-span-2 flex flex-wrap items-baseline justify-between gap-x-3 rounded-xl bg-neutral-100 p-3">
            <dt className="text-sm text-neutral-700">Diesel this trip / इस ट्रिप का डीज़ल</dt>
            <dd className={`text-lg font-semibold ${dieselOver ? "text-red-700" : ""}`}>
              {formatLitres(truck.dieselLitres)} / {truck.dieselAllowedLitres} L
              <span className="ml-2 text-sm font-normal text-neutral-700">
                limit / सीमा ({trip.distance_km} km ÷ {formatMileage(truck.truck.mileage_kmpl_x10)} km/l)
              </span>
            </dd>
          </div>
        )}
      </dl>

      {trip?.status === "closed" && (
        <p className="rounded-xl bg-neutral-200 p-2 text-base font-semibold text-neutral-900">
          Trip closed / ट्रिप बंद (read-only / सिर्फ़ देखने के लिए)
        </p>
      )}

      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onToggleSelect(truck.truck.id)}
        className="min-h-12 rounded-xl border-2 border-neutral-900 px-4 text-base font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 active:bg-neutral-200"
      >
        {selected ? "Show all trucks / सभी ट्रक दिखाएँ" : "Show only this truck / सिर्फ़ यह ट्रक"}
      </button>

      {footer}
    </article>
  );
}

function FlagBadge({ count }: { count: number }) {
  if (count === 0) {
    return (
      <span className="inline-flex min-h-8 items-center rounded-full bg-green-800 px-3 text-sm font-semibold text-white">
        No flags / सब ठीक
      </span>
    );
  }
  return (
    <span
      className="inline-flex min-h-8 items-center rounded-full bg-red-700 px-3 text-base font-bold text-white"
      aria-label={`${count} flagged ${count === 1 ? "entry" : "entries"} / ${count} जाँच`}
    >
      ⚑ {count} {count === 1 ? "flag" : "flags"} / {count} जाँच
    </span>
  );
}

function formatLitres(litres: number): string {
  return Number.isInteger(litres) ? String(litres) : (Math.round(litres * 10) / 10).toString();
}
