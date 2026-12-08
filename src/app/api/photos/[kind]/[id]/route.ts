import { requireUser } from "@/lib/auth/guard";
import { cleanId } from "@/lib/auth/validate";
import { photoResponse } from "@/lib/photo-store";
import { getEntry, getTrip, getTruck } from "@/lib/repo";
import { getTripPhoto } from "@/lib/repo-live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/photos/bill/<entryId> and /api/photos/slip/<photoId> → the JPEG.
 * For the owner of the fleet, or the driver who took it. Anyone else gets the
 * same 404 as "no photo". The file path comes from the database, never the URL.
 */
export async function GET(request: Request, { params }: { params: Promise<{ kind: string; id: string }> }): Promise<Response> {
  const me = requireUser(request);
  if (!me.ok) return me.response;
  const { kind, id: rawId } = await params;
  const id = cleanId(rawId);
  if (!id || (kind !== "bill" && kind !== "slip")) return photoResponse(null);

  const bill = kind === "bill" ? getEntry(id) : null;
  const slip = kind === "slip" ? getTripPhoto(id) : null;
  const truckId = bill?.truck_id ?? (slip ? getTrip(slip.trip_id)?.truck_id : undefined);
  const takenBy = bill?.driver_user_id ?? slip?.user_id;
  const { user, fleet } = me.value;
  const allowed =
    truckId !== undefined && (user.role === "owner" ? getTruck(truckId)?.fleet_id === fleet.id : takenBy === user.id);
  return photoResponse(allowed ? (bill?.photo_path ?? slip?.path) : null);
}
