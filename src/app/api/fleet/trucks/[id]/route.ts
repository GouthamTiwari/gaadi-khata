import { requireUser } from "@/lib/auth/guard";
import { jsonError, readJsonObject } from "@/lib/auth/http";
import { cleanId } from "@/lib/auth/validate";
import { truckJson } from "@/lib/auth/views";
import { errorResponse } from "@/lib/owner-data";
import { getDb } from "@/lib/db";
import { assignTruck, getTruck, renameTruck, setTruckFixedCost } from "@/lib/repo";
import { setTruckDocs } from "@/lib/repo-live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * PATCH /api/fleet/trucks/<id> (owner) { driverId?: number | null, name?: string | null } → { truck }.
 * driverId assigns the truck to an active driver of the fleet (moving him off
 * any other truck), or unassigns it with null. name sets the friendly name
 * (trimmed, 1–24 characters; null or "" clears it). Either or both may be sent.
 * docs sets paper expiry dates: { insurance?, fitness?, permit?, puc?: "YYYY-MM-DD" | null }.
 * fixedMonthlyInr: EMI, insurance, permit and the like per month, whole rupees (0 clears it).
 * 400 invalid, 404 truck or driver not in this fleet, 409 driver_removed.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const truckId = cleanId((await params).id);
  if (!truckId) return jsonError(400, "invalid", "truck id must be a positive whole number");
  const body = await readJsonObject(request);
  const hasDriver = Boolean(body && "driverId" in body);
  const hasName = Boolean(body && "name" in body);
  const hasDocs = Boolean(body && "docs" in body);
  const hasFixed = Boolean(body && "fixedMonthlyInr" in body);
  if (!body || (!hasDriver && !hasName && !hasDocs && !hasFixed)) {
    return jsonError(400, "invalid_body", "Send JSON: { driverId?: number | null, name?: string | null, docs?: object, fixedMonthlyInr?: number }");
  }
  const driverId = body.driverId === null ? null : cleanId(body.driverId);
  if (hasDriver && body.driverId !== null && driverId === null) {
    return jsonError(400, "invalid", "driverId must be a positive whole number or null");
  }
  try {
    const fleetId = me.value.fleet.id;
    // One transaction, so a bad name never leaves a half-applied change.
    const truck = getDb().transaction(() => {
      let row = hasName ? renameTruck(fleetId, truckId, body.name) : null;
      if (hasDriver) row = assignTruck(fleetId, truckId, driverId);
      if (hasDocs) setTruckDocs(fleetId, truckId, body.docs);
      if (hasFixed) row = setTruckFixedCost(fleetId, truckId, body.fixedMonthlyInr);
      return row ?? getTruck(truckId)!;
    })();
    return Response.json({ truck: truckJson(truck) });
  } catch (err) {
    return errorResponse(err);
  }
}
