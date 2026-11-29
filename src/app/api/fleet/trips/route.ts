import { requireUser } from "@/lib/auth/guard";
import { jsonError, readJsonObject } from "@/lib/auth/http";
import { cleanId, cleanInt, cleanName } from "@/lib/auth/validate";
import { tripJson } from "@/lib/auth/views";
import { errorResponse } from "@/lib/owner-data";
import { startTrip } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Same typo guard as settle's freight cap (₹99,99,999). */
const MAX_ADVANCE_INR = 9_999_999;
const MAX_DISTANCE_KM = 10_000;

/**
 * POST /api/fleet/trips (owner) { truckId, fromCity, toCity, distanceKm, advanceInr }
 * → 201 { trip }. Whole numbers only (km, rupees; advance may be 0).
 * 400 invalid, 404 truck not in this fleet, 409 trip_open (settle the open trip first).
 */
export async function POST(request: Request): Promise<Response> {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const body = await readJsonObject(request);
  if (!body) return jsonError(400, "invalid_body", "Send JSON: { truckId, fromCity, toCity, distanceKm, advanceInr }");
  const truckId = cleanId(body.truckId);
  const fromCity = cleanName(body.fromCity);
  const toCity = cleanName(body.toCity);
  const distanceKm = cleanInt(body.distanceKm, 1, MAX_DISTANCE_KM);
  const advanceInr = cleanInt(body.advanceInr, 0, MAX_ADVANCE_INR);
  if (!truckId) return jsonError(400, "invalid", "truckId must be a positive whole number");
  if (!fromCity || !toCity) return jsonError(400, "invalid", "fromCity and toCity: 1-40 characters");
  if (distanceKm === null) return jsonError(400, "invalid", `distanceKm: whole km from 1 to ${MAX_DISTANCE_KM}`);
  if (advanceInr === null) return jsonError(400, "invalid", `advanceInr: whole rupees from 0 to ${MAX_ADVANCE_INR}`);
  try {
    const trip = startTrip(me.value.fleet.id, { truckId, fromCity, toCity, distanceKm, advanceInr });
    return Response.json({ trip: tripJson(trip) }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
