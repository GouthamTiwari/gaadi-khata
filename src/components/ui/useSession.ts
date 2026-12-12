"use client";

// Loads GET /api/me for a signed-in screen and enforces who may see it:
// signed out → "/", the other role → its own screen. The account's language is
// adopted when this device has not picked one (see LangProvider.adoptLang).

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang } from "@/lib/i18n/LangProvider";
import { api, type MeResponse } from "./api";
import { sessionRedirect } from "./nav-logic";

/** GET /api/me in full (V2_CONTRACT §3): a driver also gets his truck and its open trip. */
export interface MeFull extends MeResponse {
  truck: { id: number; plate: string; name?: string | null; mileageKmpl: number } | null;
  trip: {
    id: number;
    fromCity: string;
    toCity: string;
    distanceKm: number;
    advanceInr: number;
    status: "open" | "closed";
    balanceInr: number | null;
  } | null;
}

export type SessionStatus = "loading" | "ready" | "error";

export function useSession(want: "owner" | "driver") {
  const router = useRouter();
  const { adoptLang, adoptVoiceLang } = useLang();
  const [me, setMe] = useState<MeFull | null>(null);
  const [status, setStatus] = useState<SessionStatus>("loading");
  const leaving = useRef(false);

  const reload = useCallback(async () => {
    const res = await api<MeFull>("/api/me");
    const go = sessionRedirect(res.status, res.data?.user?.role, want);
    if (go) {
      if (!leaving.current) {
        leaving.current = true;
        router.replace(go);
      }
      return;
    }
    if (res.ok && res.data) {
      adoptLang(res.data.user.lang);
      adoptVoiceLang(res.data.user.voiceLang);
      setMe(res.data);
      setStatus("ready");
    } else {
      setStatus((s) => (s === "ready" ? s : "error"));
    }
  }, [adoptLang, adoptVoiceLang, router, want]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load of the session
    void reload();
  }, [reload]);

  /** Any guarded call that answers 401/403 means the session ended: go to the welcome page. */
  const signedOut = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    router.replace("/");
  }, [router]);

  return { me, status, reload, signedOut };
}
