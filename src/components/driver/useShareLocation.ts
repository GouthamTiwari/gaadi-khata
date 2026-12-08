"use client";

// The driver's "Share my location" switch. Off until he turns it on. While it is
// on and this page is open on a trip, the phone's position goes to the owner
// about once a minute. A web page cannot follow the phone in the background.

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/components/ui/api";
import { distanceKm, type LatLng } from "@/lib/geo";

/** Send at least this often while positions keep coming. */
const SEND_EVERY_MS = 60_000;
/** Send sooner after moving this far, but never more often than the server keeps points. */
const MOVED_KM = 0.5;
const SEND_MIN_MS = 25_000;
/** A position older than this is not put on an entry. */
const FRESH_MS = 5 * 60_000;

export type LocationProblem = "blocked" | "failed";

/** Is it time to send this position? Pure (tested). */
export function shouldSend(last: { at: number; p: LatLng } | null, now: number, p: LatLng): boolean {
  if (!last) return true;
  const waited = now - last.at;
  return waited >= SEND_EVERY_MS || (waited >= SEND_MIN_MS && distanceKm(last.p, p) >= MOVED_KM);
}

function problemOf(err: GeolocationPositionError): LocationProblem {
  return err.code === err.PERMISSION_DENIED ? "blocked" : "failed";
}

const OPTIONS: PositionOptions = { enableHighAccuracy: true, timeout: 20_000, maximumAge: 15_000 };

export function useShareLocation(initial: boolean | undefined, onTrip: boolean) {
  // null = no choice made on this screen yet: follow the account.
  const [choice, setChoice] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<LocationProblem | null>(null);
  const sharing = choice ?? initial ?? false;
  const latest = useRef<{ at: number; p: LatLng } | null>(null);
  const sent = useRef<{ at: number; p: LatLng } | null>(null);

  useEffect(() => {
    if (!sharing || !onTrip || typeof navigator === "undefined" || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setProblem(null);
        const { latitude: lat, longitude: lng, accuracy, speed } = pos.coords;
        const now = Date.now();
        const p = { lat, lng };
        latest.current = { at: now, p };
        if (!shouldSend(sent.current, now, p)) return;
        sent.current = { at: now, p };
        void api("/api/driver/location", "POST", {
          lat,
          lng,
          accuracyM: accuracy,
          speedKmph: speed === null ? null : speed * 3.6,
        });
      },
      (err) => setProblem(problemOf(err)),
      OPTIONS,
    );
    return () => {
      navigator.geolocation.clearWatch(id);
      latest.current = null;
      sent.current = null;
    };
  }, [sharing, onTrip]);

  /** Turning it on asks the phone first, so "on" always means the phone agreed. */
  const setSharing = useCallback(async (on: boolean) => {
    setBusy(true);
    setProblem(null);
    if (on) {
      const refused = await new Promise<LocationProblem | null>((resolve) => {
        if (!navigator.geolocation) resolve("failed");
        else
          navigator.geolocation.getCurrentPosition(
            () => resolve(null),
            (err) => resolve(problemOf(err)),
            OPTIONS,
          );
      });
      if (refused) {
        setProblem(refused);
        setBusy(false);
        return;
      }
    }
    const res = await api<{ share: boolean }>("/api/driver/location", "PATCH", { share: on });
    if (res.ok && res.data) setChoice(res.data.share);
    else setProblem("failed");
    setBusy(false);
  }, []);

  /** Where he is right now, for the entry being saved; null when off or not known. */
  const current = useCallback((): LatLng | null => {
    const l = latest.current;
    return l && Date.now() - l.at < FRESH_MS ? l.p : null;
  }, []);

  return { sharing, busy, problem, setSharing, current };
}
