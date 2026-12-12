import { requireUser } from "@/lib/auth/guard";
import { jsonError } from "@/lib/auth/http";
import { errorResponse } from "@/lib/owner-data";
import { closeTrip, getTrip, getTruck } from "@/lib/repo";
import { computeSettlement } from "@/lib/settle";

// SQLite is a native Node module, so this route must not run on the Edge runtime.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function badRequest(message: string) {
  return jsonError(400, "invalid", message);
}

/**
 * Settle a trip: POST { tripId, freightInr } (whole rupees, 0 allowed).
 * Closes the trip (read-only from then on) and returns its final numbers.
 * Errors: bad body or amount → 400, unknown trip → 404, already closed → 409.
 * → { totals, settlement }
 * Owner only; a trip on another fleet's truck is "not found" (404).
 */
export async function POST(request: Request) {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return badRequest("Body must be JSON: { tripId, freightInr }");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return badRequest("Body must be a JSON object: { tripId, freightInr }");
  }
  const { tripId, freightInr } = body as { tripId?: unknown; freightInr?: unknown };
  if (typeof tripId !== "number") return badRequest("tripId must be a number");
  if (typeof freightInr !== "number") return badRequest("freightInr must be a number (0 if none)");
  try {
    const trip = Number.isSafeInteger(tripId) && tripId > 0 ? getTrip(tripId) : null;
    if (trip && getTruck(trip.truck_id)?.fleet_id !== me.value.fleet.id) {
      return jsonError(404, "not_found", `trip ${tripId} not found`);
    }
    // closeTrip checks the id and the amount (whole rupees) and throws RepoError otherwise.
    const totals = closeTrip(tripId, freightInr);
    return Response.json({ totals, settlement: computeSettlement(totals) });
  } catch (err) {
    return errorResponse(err);
  }
}
