import { requireUser } from "@/lib/auth/guard";
import { jsonError } from "@/lib/auth/http";
import { cleanId } from "@/lib/auth/validate";
import { driverJson } from "@/lib/auth/views";
import { errorResponse } from "@/lib/owner-data";
import { removeDriver } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/fleet/drivers/<id>/remove (owner) → { driver } with status "removed".
 * One tap: the driver can no longer sign in (403 removed), his cookie stops
 * working, his truck is unassigned. His user row and ledger rows stay.
 * 400 junk id, 404 not a driver of this fleet. Removing twice → 200, unchanged.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const driverId = cleanId((await params).id);
  if (!driverId) return jsonError(400, "invalid", "driver id must be a positive whole number");
  try {
    return Response.json({ driver: driverJson(removeDriver(me.value.fleet.id, driverId)) });
  } catch (err) {
    return errorResponse(err);
  }
}
