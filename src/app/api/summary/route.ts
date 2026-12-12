import { requireUser } from "@/lib/auth/guard";
import { jsonError } from "@/lib/auth/http";
import { errorResponse, ownerEntries } from "@/lib/owner-data";
import { istDayStart, listFleetTrucks } from "@/lib/repo";
import { buildSummary, parseSummaryLang } from "@/lib/summary";

// SQLite is a native Node module, so this route must not run on the Edge runtime.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * "Aaj ka hisaab": GET /api/summary?lang=hi|te (default hi).
 * Covers confirmed entries since midnight IST today. Flags come from
 * owner-data, which checks each entry against its whole trip (so a repeat
 * toll is still caught when the first one was yesterday).
 * → { lang, display, speech, wordCount, trucks, speechHindi (te only), since, serverTime }
 * Owner only, and only his own fleet's trucks and entries.
 */
export function GET(request: Request) {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const fleetId = me.value.fleet.id;
  const lang = parseSummaryLang(new URL(request.url).searchParams.get("lang"));
  if (lang === null) {
    return jsonError(400, "invalid", "lang must be hi or te");
  }
  try {
    const now = Date.now();
    const since = istDayStart(now);
    const entries = ownerEntries({ fleetId, since, limit: 2000 });
    const input = {
      trucks: listFleetTrucks(fleetId).map((t) => ({ id: t.truck.id, plate: t.truck.plate, name: t.truck.name })),
      entries,
      flaggedEntryIds: entries.filter((e) => e.status === "confirmed" && e.flags.length > 0).map((e) => e.id),
    };
    const summary = buildSummary(input, lang);
    // Telugu also carries the Hindi speech: tts.ts reads it when the device has no Telugu voice.
    const speechHindi = lang === "te" ? buildSummary(input, "hi").speech : undefined;
    return Response.json({ ...summary, speechHindi, since, serverTime: now });
  } catch (err) {
    return errorResponse(err);
  }
}
