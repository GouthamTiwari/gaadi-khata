import { requireUser } from "@/lib/auth/guard";
import { checkClip, MAX_AUDIO_BYTES, removeClip, saveClip } from "@/lib/audio-store";
import { validateExtraction } from "@/lib/ai/validate";
import { isLatLng } from "@/lib/geo";
import { formatInr } from "@/lib/money";
import { errorResponse, withUrls } from "@/lib/owner-data";
import { MAX_PHOTO_BYTES, readPhoto, removePhoto, savePhoto } from "@/lib/photo-store";
import { assignedTruck, getDriverView, getEntry, getTrip, insertConfirmedEntries } from "@/lib/repo";

// SQLite and the file system are Node-only.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Same cap as /api/understand. */
const MAX_TRANSCRIPT_CHARS = 2000;
/** One utterance never holds more than a handful of spends. */
const MAX_ENTRIES = 20;
/** Room for the text fields on top of the biggest clip and photo. */
const MAX_BODY_BYTES = MAX_AUDIO_BYTES + MAX_PHOTO_BYTES + 64 * 1024;

/** The position sent with a save, if it is a real one. A bad one is ignored: it must never block a save. */
function position(form: FormData): { lat: number; lng: number } | null {
  const [lat, lng] = ["lat", "lng"].map((k) => {
    const v = form.get(k);
    return typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  });
  return isLatLng(lat, lng) ? { lat, lng } : null;
}

function bad(status: number, error: string, message: string): Response {
  return Response.json({ error, message }, { status });
}

function idField(form: FormData, name: string): number | null {
  const raw = form.get(name);
  if (typeof raw !== "string" || !/^\d{1,9}$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return n > 0 ? n : null;
}

/**
 * POST /api/entries (multipart/form-data), called only after the driver said
 * "haan" or tapped ✓. Fields:
 *   entries     JSON array of ParsedEntry (seed/schema.json entry shape)
 *   transcript  what the driver said or typed
 *   truckId, tripId
 *   audio       optional voice clip (audio/*, at most 2 MB)
 *   photo       optional photo of the bill (JPEG, at most 2 MB)
 *   keepPhotoOf optional id of the entry this one corrects: its bill photo is kept
 *   lat, lng    optional position; kept only if the driver shares his location
 * Everything is checked BEFORE anything is written: every entry against the
 * schema + whole rupees, the trip belongs to the truck and is open (409 if
 * closed), and the size and type of the clip and photo. Then the files are written and
 * all entries are inserted in one transaction; if the insert fails the files are removed.
 * Returns 201 with the saved rows and the driver's new balance.
 *
 * Session (Task 16): only a signed-in driver, and only for the truck the
 * owner assigned to him: another truckId → 403 not_your_truck, even if it
 * exists; no truck at all → 409 no_truck. Signed out → 401, owner → 403.
 */
export async function POST(request: Request): Promise<Response> {
  const me = requireUser(request, "driver");
  if (!me.ok) return me.response;

  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
    return bad(413, "too_large", `request is over ${MAX_BODY_BYTES} bytes`);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return bad(400, "invalid_body", "send multipart/form-data with entries, transcript, truckId and tripId");
  }

  const truckId = idField(form, "truckId");
  const tripId = idField(form, "tripId");
  if (!truckId || !tripId) return bad(400, "invalid", "truckId and tripId must be positive whole numbers");

  const transcript = form.get("transcript");
  if (typeof transcript !== "string" || transcript.length > MAX_TRANSCRIPT_CHARS) {
    return bad(400, "invalid", `transcript must be text of at most ${MAX_TRANSCRIPT_CHARS} characters`);
  }

  const rawEntries = form.get("entries");
  if (typeof rawEntries !== "string") return bad(400, "no_entries", "entries (a JSON array) is required");
  let entries: unknown;
  try {
    entries = JSON.parse(rawEntries);
  } catch {
    return bad(400, "invalid", "entries must be valid JSON");
  }
  if (!Array.isArray(entries) || entries.length === 0) {
    return bad(400, "no_entries", "at least one entry is required");
  }
  if (entries.length > MAX_ENTRIES) return bad(400, "invalid", `at most ${MAX_ENTRIES} entries per save`);
  // Same schema the parser and the AI path are held to, plus whole rupees.
  const checked = validateExtraction({ entries, needs_clarification: false, clarification_reason: null });
  if (!checked.ok) return bad(400, "invalid", `entries do not match the schema: ${checked.error}`);

  const audio = form.get("audio");
  if (audio !== null && typeof audio === "string") return bad(400, "invalid", "audio must be a file");
  let clipExt: string | null = null;
  if (audio) {
    const clip = checkClip(audio);
    if (!clip.ok) return bad(clip.status, clip.error, clip.message);
    clipExt = clip.ext;
  }
  const photoFile = form.get("photo");
  const photo = photoFile === null ? null : await readPhoto(photoFile);
  if (photo && !photo.ok) return bad(photo.status, photo.error, photo.message);

  try {
    // Read the clip first: from here to the insert nothing awaits, so the
    // truck assignment checked below cannot change before the rows are written.
    const clipBytes = audio && clipExt ? new Uint8Array(await audio.arrayBuffer()) : null;

    const mine = assignedTruck(me.value.user.id);
    if (!mine) return bad(409, "no_truck", "No truck is assigned to you. Ask your owner");
    if (mine.id !== truckId) return bad(403, "not_your_truck", "You can only record for your own truck");
    const trip = getTrip(tripId);
    if (!trip) return bad(404, "not_found", `trip ${tripId} not found`);
    if (trip.truck_id !== truckId) return bad(400, "invalid", "trip does not belong to this truck");
    if (trip.status !== "open") return bad(409, "trip_closed", "this trip is closed; no new entries");

    let audioPath: string | null = null;
    if (clipBytes && clipExt) audioPath = saveClip(clipBytes, clipExt);
    const newPhoto = photo ? savePhoto(photo.bytes) : null;
    const corrected = getEntry(idField(form, "keepPhotoOf") ?? 0);
    const keptPhoto = corrected?.trip_id === tripId ? corrected.photo_path : null;
    let saved;
    try {
      saved = insertConfirmedEntries(
        tripId,
        checked.value.entries,
        transcript,
        audioPath,
        undefined,
        me.value.user.share_location === 1 ? position(form) : null,
        newPhoto ?? keptPhoto,
      );
    } catch (err) {
      if (audioPath) removeClip(audioPath);
      if (newPhoto) removePhoto(newPhoto);
      throw err;
    }

    const view = getDriverView(truckId);
    const balanceInr = view?.balanceInr ?? null;
    return Response.json(
      {
        entries: saved.map(withUrls),
        audioSaved: audioPath !== null,
        balanceInr,
        balanceText: balanceInr === null ? null : formatInr(balanceInr),
      },
      { status: 201 },
    );
  } catch (err) {
    return errorResponse(err);
  }
}
