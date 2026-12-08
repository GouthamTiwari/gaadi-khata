// Pure helpers for the Fleet tab's forms (tested in tests/ui-screens.test.ts).
// The server checks everything again; these only give a quick, friendly answer.

import type { MsgKey } from "@/lib/i18n/core";

/** "3.5" / "3,5" → 3.5; outside 0.5–30 km per litre (the server's range) → null. */
export function parseMileage(text: string): number | null {
  const s = text.trim().replace(",", ".");
  if (!/^\d{1,2}(\.\d)?$/.test(s)) return null;
  const n = Number(s);
  return n >= 0.5 && n <= 30 ? n : null;
}

/** Whole numbers only ("1,200" and "1 200" accepted); outside [min, max] → null. */
export function parseWhole(text: string, min: number, max: number): number | null {
  const s = text.trim().replace(/[,\s]/g, "");
  if (!/^\d{1,9}$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}

/** A plate as people type it → upper case, single spaces. */
export function cleanPlate(text: string): string {
  return text.toUpperCase().replace(/\s+/g, " ").trim();
}

/** Fleet API error → message key (status 0 = never reached the server). */
export function fleetErrorKey(status: number, code: unknown): MsgKey {
  if (status === 0) return "err.network";
  if (code === "plate_taken") return "err.plateTaken";
  if (code === "trip_open") return "trip.alreadyOpen";
  if (code === "driver_removed") return "err.accountRemoved";
  return "err.server";
}
