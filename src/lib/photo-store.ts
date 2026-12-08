// Server-only: bill and delivery-slip photos on disk, next to the voice clips
// (audio-store.ts). The phone shrinks a photo to a JPEG first (photo.ts), so a
// JPEG is all that is accepted. Photos stay on this server; nothing reads them.
import { randomUUID } from "node:crypto";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { dataDir } from "@/lib/db";

/** A shrunk photo is about 300 KB. */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

/** The only paths we write, and so the only ones we read: "photos/<uuid>.jpg". */
const PHOTO_PATH = /^photos\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$/;

export function isPhotoPath(p: unknown): p is string {
  return typeof p === "string" && PHOTO_PATH.test(p);
}

export type PhotoCheck =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; status: 400 | 413 | 415; error: string; message: string };

/** Reads an uploaded photo and checks its size and that it really is a JPEG, whatever its name says. */
export async function readPhoto(file: FormDataEntryValue): Promise<PhotoCheck> {
  if (typeof file === "string" || file.size === 0) return { ok: false, status: 400, error: "photo_empty", message: "photo must be a file" };
  if (file.size > MAX_PHOTO_BYTES) {
    return { ok: false, status: 413, error: "photo_too_large", message: `photo is over ${MAX_PHOTO_BYTES} bytes` };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return jpeg ? { ok: true, bytes } : { ok: false, status: 415, error: "photo_type", message: "photo must be a JPEG" };
}

/** Writes a photo and returns its relative path. */
export function savePhoto(bytes: Uint8Array): string {
  const relPath = `photos/${randomUUID()}.jpg`;
  const abs = path.resolve(dataDir(), relPath);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, bytes, { flag: "wx" });
  return relPath;
}

export function removePhoto(relPath: string): void {
  if (!isPhotoPath(relPath)) return;
  try {
    unlinkSync(path.resolve(dataDir(), relPath));
  } catch {
    // Already gone.
  }
}

/** The photo as an answer to the browser, or 404 (no photo, or its file is missing). */
export async function photoResponse(relPath: string | null | undefined): Promise<Response> {
  try {
    if (!isPhotoPath(relPath)) throw new Error("no photo");
    const bytes = await readFile(path.resolve(dataDir(), relPath));
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return Response.json({ error: "not_found", message: "no photo" }, { status: 404 });
  }
}
