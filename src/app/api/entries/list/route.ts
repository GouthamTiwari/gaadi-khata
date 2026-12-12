import { requireUser } from "@/lib/auth/guard";
import { jsonError } from "@/lib/auth/http";
import { errorResponse, intParam, ownerEntries } from "@/lib/owner-data";
import { assignedTruck, openTripOf } from "@/lib/repo";

// SQLite is a native Node module, so this route must not run on the Edge runtime.
export const runtime = "nodejs";

/**
 * Owner ledger: GET /api/entries/list?truckId=&since=&limit=
 * - truckId: optional truck id (404 if it does not exist or is not in the owner's fleet)
 * - since:   optional epoch milliseconds; only rows created at or after it
 * - limit:   optional max rows (newest first; repo caps it at 2000, default 500)
 * Cancelled rows are included with status "cancelled"; every row carries its flag reasons.
 *
 * Session: an owner sees only his fleet. A driver (the driver screen's
 * "cancel kal wala…" lookup) sees only his assigned truck's OPEN trip; any
 * other truckId → 403 not_your_truck; no truck or no open trip → no rows.
 */
export function GET(request: Request) {
  const me = requireUser(request);
  if (!me.ok) return me.response;
  try {
    const params = new URL(request.url).searchParams;
    const truckId = intParam(params, "truckId", { min: 1 });
    const since = intParam(params, "since", { min: 0 });
    const limit = intParam(params, "limit", { min: 1 });
    const { user, fleet } = me.value;

    if (user.role === "driver") {
      const truck = assignedTruck(user.id);
      if (truckId !== undefined && truckId !== truck?.id) {
        return jsonError(403, "not_your_truck", "This truck is not assigned to you");
      }
      const trip = truck ? openTripOf(truck.id) : null;
      const entries = truck && trip ? ownerEntries({ fleetId: fleet.id, truckId: truck.id, tripId: trip.id, since, limit }) : [];
      return Response.json({ entries, serverTime: Date.now() });
    }

    const entries = ownerEntries({ fleetId: fleet.id, truckId, since, limit });
    return Response.json({ entries, serverTime: Date.now() });
  } catch (err) {
    return errorResponse(err);
  }
}
