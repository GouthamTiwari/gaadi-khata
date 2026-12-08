"use client";

// Owner "Map": where the trucks on trips are, for drivers who share their
// location, with the same facts as a list (the map is never the only way).

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { EmptyState, Icon, Meter, Skeleton, timeAgo, TruckTitle } from "@/components/ui";
import { mapsUrl } from "@/lib/geo";
import { useLang } from "@/lib/i18n/LangProvider";
import { langInfo } from "@/lib/langs";
import type { OwnerTruck } from "@/lib/owner-data";
import type { LiveTruck } from "@/lib/owner-feed";
import type { MapTruck } from "./FleetMap";
import OwnerFrame from "./OwnerFrame";
import { useOwner, type Feed } from "./OwnerContext";
import { whereText } from "./where";

// Leaflet needs a browser and is only for this section, so it loads on its own.
const FleetMap = dynamic(() => import("./FleetMap"), { ssr: false, loading: () => <Skeleton className="size-full rounded-none" /> });

export default function MapView() {
  const { t } = useLang();
  return (
    <OwnerFrame title={t("tab.map")} subtitle={t("map.note")}>
      {(feed) => <MapAndList feed={feed} />}
    </OwnerFrame>
  );
}

function MapAndList({ feed }: { feed: Feed }) {
  const { t } = useLang();
  const [selected, setSelected] = useState<number | null>(null);
  const rows = feed.live.flatMap((live) => {
    const truck = feed.trucks.find((tr) => tr.truck.id === live.truckId);
    return truck ? [{ live, truck }] : [];
  });
  // Trucks that are on the map come first.
  rows.sort((a, b) => Number(b.live.last !== null) - Number(a.live.last !== null));
  const { trucks, live } = feed;
  const onMap = useMemo(
    () =>
      live.flatMap((l): MapTruck[] => {
        const tr = trucks.find((x) => x.truck.id === l.truckId)?.truck;
        return l.last && tr ? [{ id: l.truckId, label: tr.name ?? tr.plate, lat: l.last.lat, lng: l.last.lng, trail: l.trail }] : [];
      }),
    [live, trucks],
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
      <div className="h-[46dvh] min-h-72 overflow-hidden rounded-[20px] border border-gk-text/[0.08] lg:h-[calc(100dvh-10rem)]">
        {onMap.length > 0 ? (
          <FleetMap trucks={onMap} selected={selected} onSelect={setSelected} label={t("tab.map")} />
        ) : (
          <div className="flex size-full items-center justify-center bg-gk-surface">
            <EmptyState icon="pin" title={t("map.empty")} hint={t("map.emptyHint")} />
          </div>
        )}
      </div>
      <ul className="flex flex-col gap-3">
        {rows.map(({ live: l, truck }) => (
          <LiveRow
            key={l.truckId}
            live={l}
            truck={truck}
            selected={selected === l.truckId}
            onSelect={() => setSelected(selected === l.truckId ? null : l.truckId)}
          />
        ))}
      </ul>
    </div>
  );
}

function LiveRow({ live, truck, selected, onSelect }: { live: LiveTruck; truck: OwnerTruck; selected: boolean; onSelect: () => void }) {
  const { t, lang } = useLang();
  const { feed } = useOwner();
  const { trip } = truck;
  const { last } = live;
  return (
    <li className={`rounded-[20px] border bg-gk-surface transition-colors ${selected ? "border-gk-in" : "border-gk-text/[0.08]"}`}>
      <button type="button" disabled={!last} aria-pressed={selected} onClick={onSelect} className="flex w-full flex-col gap-2 p-4 text-start">
        <span className="flex w-full items-start justify-between gap-3">
          <TruckTitle name={truck.truck.name} plate={truck.truck.plate} />
          {last && feed && (
            <span className="shrink-0 text-caption text-gk-subtle">{timeAgo(last.at, feed.serverTime, langInfo(lang).bcp47)}</span>
          )}
        </span>
        <span className="text-callout text-gk-subtle">
          {truck.driver?.name}
          {trip && (
            <>
              {" · "}
              <bdi>{trip.from_city}</bdi> → <bdi>{trip.to_city}</bdi>
            </>
          )}
        </span>
        <span className="flex items-center gap-1.5 text-callout text-gk-text">
          <Icon name="pin" size={16} className={last ? "text-gk-sky" : "text-gk-muted"} />
          {whereText(live, t)}
        </span>
        {live.progress !== null && (
          <span className="flex w-full flex-col gap-1.5">
            <Meter value={live.progress} tone="muted" />
            <span className="text-caption tabular-nums text-gk-subtle">
              {t("map.progress", { percent: Math.round(live.progress * 100) })}
            </span>
          </span>
        )}
      </button>
      {last && (
        <a
          href={mapsUrl(last)}
          target="_blank"
          rel="noreferrer"
          className="mx-4 flex min-h-12 items-center gap-2 border-t border-gk-text/[0.06] text-callout text-gk-sky hover:underline"
        >
          <Icon name="map" size={18} />
          {t("map.open")}
        </a>
      )}
    </li>
  );
}
