"use client";

// Shared state of the owner's tabs (Today, Ledger, Fleet): the session, one
// 5-second poll of the owner APIs (paused while the tab is hidden), and the
// ledger's truck filter. Lives in src/app/owner/layout.tsx, so switching tabs
// keeps the data and the poll running.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSession, type MeFull } from "@/components/ui";
import type { OwnerOverview } from "@/lib/overview";
import type { OwnerEntry, OwnerTruck } from "@/lib/owner-data";

/** How often the owner screen asks the server for new entries. */
export const POLL_MS = 5000;

/** GET /api/fleet (V2_CONTRACT §3). */
export interface FleetData {
  fleet: { id: number; name: string; joinCode: string };
  drivers: { id: number; name: string; username: string; lang: string; status: "active" | "removed"; truckId: number | null }[];
  trucks: {
    id: number;
    plate: string;
    name: string | null;
    mileageKmpl: number;
    driverId: number | null;
    openTrip: { id: number; fromCity: string; toCity: string; distanceKm: number; advanceInr: number } | null;
  }[];
}

export interface Feed {
  trucks: OwnerTruck[];
  entries: OwnerEntry[];
  fleet: FleetData;
  /** Fleet-wide spend today, this week and by category (GET /api/owner/overview). */
  overview: OwnerOverview;
  /** Server clock at the last successful refresh (used for "today"). */
  serverTime: number;
}

interface OwnerState {
  me: MeFull | null;
  feed: Feed | null;
  /** The last refresh failed (the screen keeps showing the last data). */
  failed: boolean;
  refresh: () => Promise<void>;
  truckFilter: number | null;
  setTruckFilter: (id: number | null) => void;
}

const OwnerContext = createContext<OwnerState | null>(null);

class SignedOut extends Error {}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { cache: "no-store", signal });
  if (res.status === 401 || res.status === 403) throw new SignedOut(url);
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return (await res.json()) as T;
}

export function OwnerProvider({ children }: { children: ReactNode }) {
  const { me, status, signedOut } = useSession("owner");
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const [truckFilter, setTruckFilter] = useState<number | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    const ctrl = new AbortController();
    inFlight.current = ctrl;
    try {
      const [t, e, f, o] = await Promise.all([
        getJson<{ trucks: OwnerTruck[]; serverTime: number }>("/api/trucks", ctrl.signal),
        getJson<{ entries: OwnerEntry[]; serverTime: number }>("/api/entries/list", ctrl.signal),
        getJson<FleetData>("/api/fleet", ctrl.signal),
        getJson<OwnerOverview>("/api/owner/overview", ctrl.signal),
      ]);
      setFeed({ trucks: t.trucks, entries: e.entries, fleet: f, overview: o, serverTime: e.serverTime });
      setFailed(false);
    } catch (err) {
      if (err instanceof SignedOut) signedOut();
      // Aborted because the tab was hidden or the screen closed: not an error to show.
      else if (!ctrl.signal.aborted) setFailed(true);
    } finally {
      if (inFlight.current === ctrl) inFlight.current = null;
    }
  }, [signedOut]);

  // Poll every 5 s while the tab is visible; refresh at once when it comes back.
  const ready = status === "ready";
  useEffect(() => {
    if (!ready) return;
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
  }, [ready, refresh]);

  /** After an action: drop a running poll and read again, so the change shows at once. */
  const refreshNow = useCallback(async () => {
    inFlight.current?.abort();
    inFlight.current = null;
    await refresh();
  }, [refresh]);

  const value = useMemo<OwnerState>(
    () => ({ me, feed, failed, refresh: refreshNow, truckFilter, setTruckFilter }),
    [me, feed, failed, refreshNow, truckFilter],
  );
  return <OwnerContext.Provider value={value}>{children}</OwnerContext.Provider>;
}

export function useOwner(): OwnerState {
  const ctx = useContext(OwnerContext);
  if (!ctx) throw new Error("useOwner outside OwnerProvider");
  return ctx;
}
