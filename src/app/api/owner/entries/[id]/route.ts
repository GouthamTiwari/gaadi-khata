import { requireUser } from "@/lib/auth/guard";
import { jsonError } from "@/lib/auth/http";
import { cleanId } from "@/lib/auth/validate";
import { errorResponse, ownerEntries } from "@/lib/owner-data";
import { getEntry, getTruck } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/owner/entries/<id> (owner) → { entry }: one entry of his fleet with
 * everything the detail card shows (driver, truck, place, what was said, links to
 * the voice note and bill photo, and why it was flagged). Another fleet's entry,
 * or one that does not exist, is 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const id = cleanId((await params).id);
  if (!id) return jsonError(400, "invalid", "entry id must be a positive whole number");
  try {
    const row = getEntry(id);
    const truck = row ? getTruck(row.truck_id) : null;
    if (!row || !truck || truck.fleet_id !== me.value.fleet.id) return jsonError(404, "not_found", `entry ${id} not found`);
    // The whole trip, so the flags (which need the trip's other fills) are right.
    const entry = ownerEntries({ fleetId: me.value.fleet.id, tripId: row.trip_id, limit: 2000 }).find((e) => e.id === id);
    if (!entry) return jsonError(404, "not_found", `entry ${id} not found`);
    return Response.json({ entry });
  } catch (err) {
    return errorResponse(err);
  }
}
