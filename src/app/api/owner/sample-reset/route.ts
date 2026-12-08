import { removeClip } from "@/lib/audio-store";
import { requireUser } from "@/lib/auth/guard";
import { jsonError } from "@/lib/auth/http";
import { errorResponse } from "@/lib/owner-data";
import { removePhoto } from "@/lib/photo-store";
import { resetSampleFleet } from "@/lib/sample-fleet";
import { SEED } from "@/lib/seed-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/owner/sample-reset (the sample fleet's owner only) → { ok: true }.
 * Puts the public sample fleet back to fresh sample data ending today. Every
 * other fleet is untouched; any other owner gets 403.
 */
export function POST(request: Request): Response {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  if (me.value.fleet.join_code !== SEED.fleet.joinCode) {
    return jsonError(403, "not_sample", "Only the sample fleet can be reset");
  }
  try {
    const { audioPaths, photoPaths } = resetSampleFleet();
    audioPaths.forEach(removeClip);
    photoPaths.forEach(removePhoto);
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
