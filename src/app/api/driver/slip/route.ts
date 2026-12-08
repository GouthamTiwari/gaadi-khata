import { requireUser } from "@/lib/auth/guard";
import { jsonError } from "@/lib/auth/http";
import { cleanId } from "@/lib/auth/validate";
import { errorResponse } from "@/lib/owner-data";
import { MAX_PHOTO_BYTES, readPhoto, removePhoto, savePhoto } from "@/lib/photo-store";
import { addTripPhoto } from "@/lib/repo-live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/driver/slip (driver, multipart: photo, tripId) → 201 { count }. Adds a
 * photo of the signed delivery slip to that trip. 409 when it is not his open trip
 * (any more), or has enough photos. Like the ledger, a photo is only ever added.
 */
export async function POST(request: Request): Promise<Response> {
  const me = requireUser(request, "driver");
  if (!me.ok) return me.response;
  if (Number(request.headers.get("content-length") ?? 0) > MAX_PHOTO_BYTES + 64 * 1024) {
    return jsonError(413, "photo_too_large", "Photo is too large");
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("photo");
  const tripId = cleanId(form?.get("tripId"));
  if (!file || !tripId) return jsonError(400, "invalid", "Send multipart form data: photo, tripId");
  const photo = await readPhoto(file);
  if (!photo.ok) return jsonError(photo.status, photo.error, photo.message);

  const path = savePhoto(photo.bytes);
  try {
    return Response.json({ count: addTripPhoto(me.value.user.id, tripId, path) }, { status: 201 });
  } catch (err) {
    removePhoto(path);
    return errorResponse(err);
  }
}
