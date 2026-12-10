import { requireUser } from "@/lib/auth/guard";
import { jsonError, readJsonObject } from "@/lib/auth/http";
import { cleanId } from "@/lib/auth/validate";
import { errorResponse } from "@/lib/owner-data";
import { setDriverAck } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/driver/ack (driver) { tripId, got: boolean } → { ack }.
 * After a trip is settled the driver says whether he got his money; the owner
 * sees the answer on the settled trip. Only for a settled trip he drove (404 otherwise).
 * He can change "not yet" to "got it" later.
 */
export async function POST(request: Request): Promise<Response> {
  const me = requireUser(request, "driver");
  if (!me.ok) return me.response;
  const body = await readJsonObject(request);
  const tripId = cleanId(body?.tripId);
  if (!tripId || typeof body?.got !== "boolean") return jsonError(400, "invalid", "Send JSON: { tripId, got: true | false }");
  try {
    const trip = setDriverAck(me.value.user.id, tripId, body.got ? "got" : "not");
    return Response.json({ ack: trip.driver_ack });
  } catch (err) {
    return errorResponse(err);
  }
}
