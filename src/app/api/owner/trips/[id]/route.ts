import { requireUser } from "@/lib/auth/guard";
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
  if (!id) return Response.json({ error: "invalid", message: "trip id must be a positive whole number" }, { status: 400 });
  try {
    return Response.json(tripSheet(me.value.fleet, id));
  } catch (err) {
    return errorResponse(err);
  }
}
