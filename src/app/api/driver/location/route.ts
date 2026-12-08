import { requireUser } from "@/lib/auth/guard";
import { jsonError, readJsonObject } from "@/lib/auth/http";
import { isLatLng } from "@/lib/geo";
import { errorResponse } from "@/lib/owner-data";
import { addLocation, setShareLocation } from "@/lib/repo-live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const whole = (v: unknown, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(max, Math.round(v)) : null;

/**
 * POST /api/driver/location (driver) { lat, lng, accuracyM?, speedKmph? } → { stored }.
 * stored is false, and nothing is kept, when he has not turned sharing on, has
 * no open trip, or sent a point seconds ago.
 */
export async function POST(request: Request): Promise<Response> {
  const me = requireUser(request, "driver");
  if (!me.ok) return me.response;
  const body = await readJsonObject(request);
  if (!body || !isLatLng(body.lat, body.lng)) return jsonError(400, "invalid", "lat and lng must be a real position");
  try {
    const stored = addLocation(me.value.user.id, {
      lat: body.lat as number,
      lng: body.lng as number,
      accuracyM: whole(body.accuracyM, 100_000),
      speedKmph: whole(body.speedKmph, 200),
    });
    return Response.json({ stored });
  } catch (err) {
    return errorResponse(err);
  }
}

/** PATCH /api/driver/location (driver) { share: boolean } → { share }. Off also deletes his stored points. */
export async function PATCH(request: Request): Promise<Response> {
  const me = requireUser(request, "driver");
  if (!me.ok) return me.response;
  const body = await readJsonObject(request);
  if (typeof body?.share !== "boolean") return jsonError(400, "invalid", "share must be true or false");
  try {
    return Response.json({ share: setShareLocation(me.value.user.id, body.share).share_location === 1 });
  } catch (err) {
    return errorResponse(err);
  }
}
