import { requireUser } from "@/lib/auth/guard";
import { checkClip, MAX_AUDIO_BYTES, removeClip, saveClip } from "@/lib/audio-store";
import { validateExtraction } from "@/lib/ai/validate";
import { jsonError } from "@/lib/auth/http";
import { isLatLng } from "@/lib/geo";
import { formatInr } from "@/lib/money";
import { MAX_TRANSCRIPT_CHARS } from "@/lib/outbox";
import { errorResponse, withUrls } from "@/lib/owner-data";
import { MAX_PHOTO_BYTES, readPhoto, removePhoto, savePhoto } from "@/lib/photo-store";
import { assignedTruck, entriesForSaveKey, type Entry, getDriverView, getTrip, insertConfirmedEntries, RepoError } from "@/lib/repo";

// SQLite and the file system are Node-only.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

/** The phone's one-time key for a save: letters, digits and dashes (a UUID fits). */
const SAVE_KEY = /^[A-Za-z0-9-]{8,64}$/;

/** Bill numbers beside the entries (one bill paid two ways). Anything odd is ignored: it must never block a save. */
function billsField(form: FormData, count: number): (number | null)[] | null {
  const raw = form.get("bills");
  if (typeof raw !== "string" || raw.length > 400) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== count) return null;
    return parsed.every((b) => b === null || (Number.isSafeInteger(b) && b > 0 && b <= 99)) ? (parsed as (number | null)[]) : null;
  } catch {
    return null;
  }
}

/** The confirm time the phone sent (ms), or null. Checked again in repo.entryTime. */
function confirmedAt(form: FormData): number | null {
  const raw = form.get("confirmedAt");
  return typeof raw === "string" && /^\d{1,15}$/.test(raw.trim()) ? Number(raw.trim()) : null;
}

/**
 * The answer to a save: the rows, whether a clip is kept, and the driver's new
 * balance (only while the truck is still his, as a repeat may come much later).
 */
function savedResponse(saved: Entry[], truckId: number, userId: number, replayed: boolean): Response {
  const view = assignedTruck(userId)?.id === truckId ? getDriverView(truckId) : null;
  const balanceInr = view?.balanceInr ?? null;
  return Response.json(
    {
      entries: saved.map(withUrls),
      audioSaved: saved.some((e) => e.audio_path !== null),
      balanceInr,
      balanceText: balanceInr === null ? null : formatInr(balanceInr),
      replayed,
    },
    { status: 201 },
  );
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
 *   replaces    optional id of the entry this one corrects; it is cancelled in the same step
 *   replaces_bill  "1" when `replaces` is one part of a bill and the whole bill is replaced
 *   lat, lng    optional position; kept only if the driver shares his location
 *   saveKey     optional one-time key from the phone (8-64 letters, digits, dashes).
 *               The same key again returns the first save's rows (201, replayed: true)
 *               and writes nothing: a retry or the offline queue never saves twice.
 *               Checked before the trip, so a save made just before the owner
 *               closed the trip is still answered as saved.
 *   confirmedAt optional ms time the driver said yes (offline saves); see repo.entryTime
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
    return jsonError(413, "too_large", `request is over ${MAX_BODY_BYTES} bytes`);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError(400, "invalid_body", "send multipart/form-data with entries, transcript, truckId and tripId");
  }

  const truckId = idField(form, "truckId");
  const tripId = idField(form, "tripId");
  if (!truckId || !tripId) return jsonError(400, "invalid", "truckId and tripId must be positive whole numbers");

  const rawKey = form.get("saveKey");
  if (rawKey !== null && (typeof rawKey !== "string" || !SAVE_KEY.test(rawKey))) {
    return jsonError(400, "invalid", "saveKey must be 8 to 64 letters, digits or dashes");
  }
  const saveKey = rawKey === null ? null : { userId: me.value.user.id, key: rawKey };
  if (saveKey) {
    try {
      const earlier = entriesForSaveKey(saveKey.userId, saveKey.key);
      if (earlier) return savedResponse(earlier, truckId, saveKey.userId, true);
    } catch (err) {
      return errorResponse(err);
    }
  }

  const transcript = form.get("transcript");
  if (typeof transcript !== "string" || transcript.length > MAX_TRANSCRIPT_CHARS) {
    return jsonError(400, "invalid", `transcript must be text of at most ${MAX_TRANSCRIPT_CHARS} characters`);
  }

  const rawEntries = form.get("entries");
  if (typeof rawEntries !== "string") return jsonError(400, "no_entries", "entries (a JSON array) is required");
  let entries: unknown;
  try {
    entries = JSON.parse(rawEntries);
  } catch {
    return jsonError(400, "invalid", "entries must be valid JSON");
  }
  if (!Array.isArray(entries) || entries.length === 0) {
    return jsonError(400, "no_entries", "at least one entry is required");
  }
  if (entries.length > MAX_ENTRIES) return jsonError(400, "invalid", `at most ${MAX_ENTRIES} entries per save`);
  // Same schema the parser and the AI path are held to, plus whole rupees.
  const checked = validateExtraction({ entries, needs_clarification: false, clarification_reason: null });
  if (!checked.ok) return jsonError(400, "invalid", `entries do not match the schema: ${checked.error}`);

  const audio = form.get("audio");
  if (audio !== null && typeof audio === "string") return jsonError(400, "invalid", "audio must be a file");
  let clipExt: string | null = null;
  if (audio) {
    const clip = checkClip(audio);
    if (!clip.ok) return jsonError(clip.status, clip.error, clip.message);
    clipExt = clip.ext;
  }
  const photoFile = form.get("photo");
  const photo = photoFile === null ? null : await readPhoto(photoFile);
  if (photo && !photo.ok) return jsonError(photo.status, photo.error, photo.message);

  try {
    // Read the clip first: from here to the insert nothing awaits, so the
    // truck assignment checked below cannot change before the rows are written.
    const clipBytes = audio && clipExt ? new Uint8Array(await audio.arrayBuffer()) : null;

    const mine = assignedTruck(me.value.user.id);
    if (!mine) return jsonError(409, "no_truck", "No truck is assigned to you. Ask your owner");
    if (mine.id !== truckId) return jsonError(403, "not_your_truck", "You can only record for your own truck");
    const trip = getTrip(tripId);
    if (!trip) return jsonError(404, "not_found", `trip ${tripId} not found`);
    if (trip.truck_id !== truckId) return jsonError(400, "invalid", "trip does not belong to this truck");
    if (trip.status !== "open") return jsonError(409, "trip_closed", "this trip is closed; no new entries");

    let audioPath: string | null = null;
    if (clipBytes && clipExt) audioPath = saveClip(clipBytes, clipExt);
    const newPhoto = photo ? savePhoto(photo.bytes) : null;
    let saved;
    try {
      saved = insertConfirmedEntries(
        tripId,
        checked.value.entries,
        transcript,
        audioPath,
        undefined,
        me.value.user.share_location === 1 ? position(form) : null,
        newPhoto,
        form.has("replaces") ? (idField(form, "replaces") ?? 0) : null,
        {
          saveKey,
          confirmedAt: confirmedAt(form),
          bills: billsField(form, checked.value.entries.length),
          replaceBill: form.get("replaces_bill") === "1",
        },
      );
    } catch (err) {
      if (audioPath) removeClip(audioPath);
      if (newPhoto) removePhoto(newPhoto);
      // Another copy of this save got in first: answer with its rows.
      if (saveKey && err instanceof RepoError && err.code === "already_saved") {
        return savedResponse(entriesForSaveKey(saveKey.userId, saveKey.key) ?? [], truckId, saveKey.userId, true);
      }
      throw err;
    }
    return savedResponse(saved, truckId, me.value.user.id, false);
  } catch (err) {
    return errorResponse(err);
  }
}
