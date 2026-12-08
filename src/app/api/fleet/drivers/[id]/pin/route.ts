import { requireUser } from "@/lib/auth/guard";
import { jsonError, readJsonObject } from "@/lib/auth/http";
import { recordGoodPin } from "@/lib/auth/lockout";
import { cleanId, cleanPin } from "@/lib/auth/validate";
import { errorResponse } from "@/lib/owner-data";
import { resetDriverPin } from "@/lib/repo-live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/fleet/drivers/<id>/pin (owner) { pin } → { ok: true }. Gives a driver
 * who forgot his PIN a new one and signs his old phones out. 400 junk, 404 not
 * in this fleet, 409 driver_removed.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const driverId = cleanId((await params).id);
  const pin = cleanPin((await readJsonObject(request))?.pin);
  if (!driverId || !pin) return jsonError(400, "invalid", "Send JSON: { pin } with exactly 4 digits");
  try {
    recordGoodPin(resetDriverPin(me.value.fleet.id, driverId, pin).username); // also lifts a wrong-PIN lock
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
