import { requireUser } from "@/lib/auth/guard";
import { driverJson, publicFleet, truckJson } from "@/lib/auth/views";
import { errorResponse } from "@/lib/owner-data";
import { listFleetDrivers, listFleetTruckRows } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/fleet (owner) → { fleet: { id, name, joinCode },
 *   drivers: [{ id, name, username, lang, status, truckId }] (active first, removed kept),
 *   trucks: [{ id, plate, mileageKmpl, driverId, openTrip }] }.
 */
export function GET(request: Request): Response {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  try {
    const { fleet } = me.value;
    return Response.json({
      fleet: publicFleet(fleet, true),
      drivers: listFleetDrivers(fleet.id).map(driverJson),
      trucks: listFleetTruckRows(fleet.id).map((t) => truckJson(t)),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
