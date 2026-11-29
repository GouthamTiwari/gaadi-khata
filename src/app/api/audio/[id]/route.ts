import { readFile } from "node:fs/promises";
import { contentTypeForPath, resolveClipPath } from "@/lib/audio-store";
import { getEntry } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function notFound(): Response {
  return Response.json({ error: "not_found", message: "no clip for this entry" }, { status: 404 });
}

/**
 * GET /api/audio/<entryId>: plays the driver's original clip for a ledger row
 * (the owner screen's ▶). 404 when the entry has no clip, the file is missing,
 * or the stored path is not inside ${DATA_DIR}/audio. Only the entry id comes
 * from the URL; the file path always comes from the database and is re-checked.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id) || Number(id) <= 0) return notFound();
  try {
    const entry = getEntry(Number(id));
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
