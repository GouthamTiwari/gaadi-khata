"use client";

// Shared state of the owner's sections: the session, one 5-second poll of
// GET /api/owner/feed (paused while the tab is hidden; a 304 when nothing
// changed) and the ledger's truck filter. Lives in src/app/owner/layout.tsx,
// so switching sections keeps the data and the poll running.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSession, type MeFull } from "@/components/ui";
import type { OwnerFeed } from "@/lib/owner-feed";

/** How often the owner screen asks the server for new entries. */
export const POLL_MS = 5000;

export type FleetData = OwnerFeed["fleet"];

export interface Feed extends OwnerFeed {
  /** Server clock at the last refresh (used for "today" and "5 min ago"). */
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

/** The feed, or null when nothing changed since `etag`. */
async function getFeed(etag: string | null, signal: AbortSignal) {
  const res = await fetch("/api/owner/feed", {
    cache: "no-store",
    signal,
    headers: etag ? { "If-None-Match": etag } : undefined,
  });
  if (res.status === 401 || res.status === 403) throw new SignedOut();
  if (!res.ok && res.status !== 304) throw new Error(`feed: HTTP ${res.status}`);
  return {
    data: res.status === 304 ? null : ((await res.json()) as OwnerFeed),
    etag: res.headers.get("etag"),
    serverTime: Number(res.headers.get("x-server-time")) || Date.now(),
  };
}

export function OwnerProvider({ children }: { children: ReactNode }) {
  const { me, status, signedOut } = useSession("owner");
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const [truckFilter, setTruckFilter] = useState<number | null>(null);
  const inFlight = useRef<AbortController | null>(null);
  const etag = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    const ctrl = new AbortController();
    inFlight.current = ctrl;
    try {
      const { data, etag: next, serverTime } = await getFeed(etag.current, ctrl.signal);
      etag.current = next;
      setFeed((old) => (data ? { ...data, serverTime } : old && { ...old, serverTime }));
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
