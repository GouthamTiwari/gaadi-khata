import { requireUser } from "@/lib/auth/guard";
import { jsonError, readJsonObject } from "@/lib/auth/http";
import { cleanId } from "@/lib/auth/validate";
import { truckJson } from "@/lib/auth/views";
import { errorResponse } from "@/lib/owner-data";
import { assignTruck } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * PATCH /api/fleet/trucks/<id> (owner) { driverId: number | null } → { truck }.
 * Assigns the truck to an active driver of the fleet (moving him off any
 * other truck), or unassigns it with null.
 * 400 invalid, 404 truck or driver not in this fleet, 409 driver_removed.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const truckId = cleanId((await params).id);
  if (!truckId) return jsonError(400, "invalid", "truck id must be a positive whole number");
  const body = await readJsonObject(request);
  if (!body || !("driverId" in body)) return jsonError(400, "invalid_body", "Send JSON: { driverId: number | null }");
  const driverId = body.driverId === null ? null : cleanId(body.driverId);
  if (body.driverId !== null && driverId === null) return jsonError(400, "invalid", "driverId must be a positive whole number or null");
  try {
    return Response.json({ truck: truckJson(assignTruck(me.value.fleet.id, truckId, driverId)) });
  } catch (err) {
    return errorResponse(err);
  }
}
