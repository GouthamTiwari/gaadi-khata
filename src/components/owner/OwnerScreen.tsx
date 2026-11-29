"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import LedgerTable from "@/components/owner/LedgerTable";
import SettlePanel from "@/components/owner/SettlePanel";
import SummaryButton from "@/components/owner/SummaryButton";
import TruckCard from "@/components/owner/TruckCard";
import type { OwnerEntry, OwnerTruck } from "@/lib/owner-data";

/** How often the owner screen asks the server for new entries. */
export const POLL_MS = 5000;

interface Feed {
  trucks: OwnerTruck[];
  entries: OwnerEntry[];
  /** Server clock at the last successful refresh (used for "today" and "updated at"). */
  serverTime: number;
}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { cache: "no-store", signal });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return (await res.json()) as T;
}

const clockFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});

/**
 * Polls both owner APIs every 5 s while the tab is visible. When the tab is
 * hidden polling stops; when it comes back it refreshes at once and restarts.
 * A tick is skipped if the previous request is still running.
 */
function useOwnerFeed() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    const ctrl = new AbortController();
    inFlight.current = ctrl;
    try {
      const [t, e] = await Promise.all([
        getJson<{ trucks: OwnerTruck[]; serverTime: number }>("/api/trucks", ctrl.signal),
        getJson<{ entries: OwnerEntry[]; serverTime: number }>("/api/entries/list", ctrl.signal),
      ]);
      setFeed({ trucks: t.trucks, entries: e.entries, serverTime: e.serverTime });
      setFailed(false);
    } catch {
      // Aborted because the tab was hidden or the screen closed: not an error to show.
      if (!ctrl.signal.aborted) setFailed(true);
    } finally {
      if (inFlight.current === ctrl) inFlight.current = null;
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer !== null) return;
      void refresh();
      timer = setInterval(() => void refresh(), POLL_MS);
    };
    const stop = () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
      inFlight.current?.abort();
      inFlight.current = null;
    };
    const onVisibility = () => (document.hidden ? stop() : start());

    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
    };
  }, [refresh]);

  return { feed, failed, refresh };
}

export default function OwnerScreen() {
  const { feed, failed, refresh } = useOwnerFeed();
  const [truckFilter, setTruckFilter] = useState<number | null>(null);

  const toggleTruck = useCallback((id: number) => setTruckFilter((cur) => (cur === id ? null : id)), []);
  const shownEntries = feed ? feed.entries.filter((e) => truckFilter === null || e.truck_id === truckFilter) : [];
  const filterPlate = feed?.trucks.find((t) => t.truck.id === truckFilter)?.truck.plate;
  const totalFlags = feed ? feed.trucks.reduce((n, t) => n + t.flagCount, 0) : 0;

  return (
    <main className="mx-auto flex min-h-dvh w-full min-w-0 max-w-6xl flex-col gap-5 px-4 pb-10 pt-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight">Owner / मालिक · Gaadi Khata</h1>
          <p className="text-base text-neutral-800">Trucks, ledger and flags / ट्रक, हिसाब और जाँच</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Task 11 slot: <DemoButton /> ("Play demo" / "Reset demo data") goes here. */}
          <Link
            href="/"
            className="inline-flex min-h-12 items-center rounded-lg px-3 text-base font-semibold text-blue-800 underline underline-offset-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
          >
            Home / होम
          </Link>
        </div>
      </header>

      {/* Full width under the header: the summary text needs room at 360 px. */}
      <SummaryButton />

      <RefreshStatus feed={feed} failed={failed} onRetry={() => void refresh()} />

      {feed && (
        <>
          <section aria-label="Trucks / ट्रक" className="flex flex-col gap-3">
            {totalFlags > 0 && (
              <p role="status" className="rounded-2xl border-2 border-red-700 bg-red-50 p-3 text-base font-semibold text-red-900">
                ⚑ {totalFlags} {totalFlags === 1 ? "entry needs" : "entries need"} a check / {totalFlags} एंट्री जाँचनी है
              </p>
            )}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {feed.trucks.map((t) => (
                <TruckCard
                  key={t.truck.id}
                  truck={t}
                  selected={truckFilter === t.truck.id}
                  onToggleSelect={toggleTruck}
                  footer={<SettlePanel truck={t} onSettled={() => void refresh()} />}
                />
              ))}
            </div>
          </section>

          <section aria-labelledby="ledger-title" className="flex min-w-0 flex-col gap-3">
            <h2 id="ledger-title" className="text-xl font-bold">
              Ledger / हिसाब{filterPlate ? ` · ${filterPlate}` : ""}
            </h2>
            {shownEntries.length === 0 ? (
              <p className="rounded-2xl bg-neutral-100 p-4 text-base text-neutral-800">
                No entries yet. Spends the driver confirms show up here within 5 seconds. / अभी कोई एंट्री
                नहीं। ड्राइवर जो खर्चा पक्का करेगा, वो 5 सेकंड में यहाँ दिखेगा।
              </p>
            ) : (
              <LedgerTable entries={shownEntries} nowMs={feed.serverTime} />
            )}
          </section>
        </>
      )}
    </main>
  );
}

function RefreshStatus({ feed, failed, onRetry }: { feed: Feed | null; failed: boolean; onRetry: () => void }) {
  if (failed) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-red-700 bg-red-50 p-3">
        <p className="text-base text-red-900">
          {feed
            ? "Could not refresh; showing the last data. / रिफ्रेश नहीं हुआ, पिछला डेटा दिख रहा है।"
            : "Could not load the ledger. / हिसाब लोड नहीं हुआ।"}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="min-h-12 rounded-xl bg-neutral-900 px-4 text-base font-semibold text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
        >
          Try again / फिर से
        </button>
      </div>
    );
  }
  if (!feed) {
    return (
      <p role="status" className="rounded-2xl bg-neutral-100 p-4 text-base">
        Loading… / लोड हो रहा है…
      </p>
    );
  }
  return (
    <p className="text-sm text-neutral-700">
      Updates every 5 s / हर 5 सेकंड में अपडेट · Last / आख़िरी: {clockFmt.format(feed.serverTime)}
    </p>
  );
}
