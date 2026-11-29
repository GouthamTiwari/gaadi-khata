import { requireUser } from "@/lib/auth/guard";
import { errorResponse, ownerTrucks } from "@/lib/owner-data";
import { assignedTruck } from "@/lib/repo";

// SQLite is a native Node module, so this route must not run on the Edge runtime.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Owner screen truck cards: today's spend, trip balance, flag count per truck.
 * Session: an owner gets his fleet's trucks. A driver gets only his own
 * assigned truck (or none), so the current driver screen's truck picker
 * keeps working until Task 18 switches it to /api/me.
 */
export function GET(request: Request) {
  const me = requireUser(request);
  if (!me.ok) return me.response;
  try {
    const { user, fleet } = me.value;
    let trucks;
    if (user.role === "owner") {
      trucks = ownerTrucks({ fleetId: fleet.id });
    } else {
      const mine = assignedTruck(user.id);
      trucks = mine ? ownerTrucks({ fleetId: fleet.id, truckId: mine.id }) : [];
    }
    return Response.json({ trucks, serverTime: Date.now() });
  } catch (err) {
    return errorResponse(err);
  }
}
