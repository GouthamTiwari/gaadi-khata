import { requireUser } from "@/lib/auth/guard";
import { jsonError } from "@/lib/auth/http";
import { cleanId } from "@/lib/auth/validate";
import { errorResponse } from "@/lib/owner-data";
import { tripSheet } from "@/lib/owner-feed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/owner/trips/<id> (owner) → the trip sheet: route, every entry, settlement. 404 outside his fleet. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const id = cleanId((await params).id);
  if (!id) return jsonError(400, "invalid", "trip id must be a positive whole number");
  try {
    return Response.json(tripSheet(me.value.fleet, id));
  } catch (err) {
    return errorResponse(err);
  }
}
