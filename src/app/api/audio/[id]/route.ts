import { readFile } from "node:fs/promises";
import { contentTypeForPath, resolveClipPath } from "@/lib/audio-store";
import { requireUser } from "@/lib/auth/guard";
import { jsonError } from "@/lib/auth/http";
import { getEntry, getTruck } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function notFound(): Response {
  return jsonError(404, "not_found", "no clip for this entry");
}

/**
 * GET /api/audio/<entryId>: plays the driver's original clip for a ledger row
 * (the owner screen's ▶). 404 when the entry has no clip, the file is missing,
 * or the stored path is not inside ${DATA_DIR}/audio. Only the entry id comes
 * from the URL; the file path always comes from the database and is re-checked.
 * Who may play it: the owner of the entry's fleet, or the driver who recorded
 * it. Anyone else gets the same 404 as "no clip" (401 when signed out).
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = requireUser(request);
  if (!me.ok) return me.response;
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id) || Number(id) <= 0) return notFound();
  try {
    const found = getEntry(Number(id));
    const { user, fleet } = me.value;
    const allowed =
      found !== null &&
      (user.role === "owner" ? getTruck(found.truck_id)?.fleet_id === fleet.id : found.driver_user_id === user.id);
    const entry = allowed ? found : null;
    const abs = resolveClipPath(entry?.audio_path);
    const type = entry?.audio_path ? contentTypeForPath(entry.audio_path) : null;
    if (!abs || !type) return notFound();
    // Clips are capped at 2 MB on upload, so reading the whole file is fine.
    const bytes = await readFile(abs);
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": type,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    // Missing file (e.g. demo reset removed it) or unreadable: same as no clip.
    return notFound();
  }
}
