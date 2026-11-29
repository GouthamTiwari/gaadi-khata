import { errorResponse } from "@/lib/owner-data";
import { cancelEntry } from "@/lib/repo";

// SQLite is a native Node module.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function bad(status: number, error: string, message: string): Response {
  return Response.json({ error, message }, { status });
}

/**
 * PATCH /api/entries/<id>  body: { "status": "cancelled" }
 * The ONLY change allowed to a saved entry: mark it cancelled. The row stays in
 * the ledger (audit trail); nothing is ever deleted. Called only after the
 * driver said "haan" to "… cancel karein?" (src/lib/dialogue.ts).
 *   400  junk id, body not JSON, or anything other than exactly { status: "cancelled" }
 *   404  unknown entry
 *   409  the entry's trip is closed (read-only)
 * Cancelling an already-cancelled entry returns 200 with the row unchanged.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id: rawId } = await params;
  if (!/^\d{1,9}$/.test(rawId) || Number(rawId) <= 0) return bad(400, "invalid", "entry id must be a positive whole number");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return bad(400, "invalid_body", 'send JSON: { "status": "cancelled" }');
  }
  const keys = body && typeof body === "object" && !Array.isArray(body) ? Object.keys(body) : null;
  if (!keys || keys.length !== 1 || (body as { status?: unknown }).status !== "cancelled") {
    return bad(400, "invalid", 'only { "status": "cancelled" } is allowed');
  }

  try {
    const { audio_path, ...entry } = cancelEntry(Number(rawId));
    return Response.json({ entry: { ...entry, has_audio: audio_path !== null } });
  } catch (err) {
    return errorResponse(err);
  }
}
