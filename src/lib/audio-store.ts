// Server-only: where driver voice clips live on disk and how they are checked.
// Clips stay on this server (the Docker volume); they are never sent anywhere.
//
// Layout: ${DATA_DIR}/audio/<clipId>.<ext>. The DB stores the RELATIVE path
// ("audio/<clipId>.webm"), so moving DATA_DIR keeps working and nothing outside
// the audio folder can ever be referenced (repo.isSafeAudioPath + checks below).
// Never import from 'use client' files.
import { randomUUID } from "node:crypto";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { dataDir } from "@/lib/db";
import { isSafeAudioPath } from "@/lib/repo";

/** Biggest clip we accept. A 30 s opus voice note is ~100-250 KB, so 2 MB is generous. */
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;

/** Sub-folder of DATA_DIR that holds clips. */
export const AUDIO_DIR = "audio";

/** Accepted clip types (MediaRecorder output in Chrome/Edge/Firefox/Safari) → file extension. */
const EXT_BY_TYPE: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
};

/** File extension → Content-Type when streaming back. */
const TYPE_BY_EXT: Record<string, string> = {
  webm: "audio/webm",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  mp3: "audio/mpeg",
  wav: "audio/wav",
};

/** "audio/webm;codecs=opus" → "audio/webm" (lower case, no parameters). */
export function baseMimeType(type: string): string {
  return type.split(";")[0].trim().toLowerCase();
}

/** Extension for an uploaded clip type, or null when the type is not an accepted audio type. */
export function extensionForType(type: string): string | null {
  return EXT_BY_TYPE[baseMimeType(type)] ?? null;
}

/** Content-Type for a stored clip path, by extension. */
export function contentTypeForPath(relPath: string): string | null {
  const ext = path.posix.extname(relPath).slice(1).toLowerCase();
  return TYPE_BY_EXT[ext] ?? null;
}

export type ClipCheck =
  | { ok: true; ext: string }
  | { ok: false; status: 413 | 415 | 400; error: string; message: string };

/** Checks an uploaded clip before anything is written. */
export function checkClip(clip: { size: number; type: string }): ClipCheck {
  if (clip.size <= 0) return { ok: false, status: 400, error: "audio_empty", message: "audio clip is empty" };
  if (clip.size > MAX_AUDIO_BYTES) {
    return { ok: false, status: 413, error: "audio_too_large", message: `audio clip is over ${MAX_AUDIO_BYTES} bytes` };
  }
  const ext = extensionForType(clip.type);
  if (!ext) return { ok: false, status: 415, error: "audio_type", message: "audio must be an audio/* clip (webm, ogg, mp4, mp3, wav)" };
  return { ok: true, ext };
}

/** Absolute audio folder for the current DATA_DIR. */
export function audioRoot(): string {
  return path.resolve(dataDir(), AUDIO_DIR);
}

/**
 * Turns a stored relative path into an absolute file path, or null if it is not
 * a safe path inside ${DATA_DIR}/audio. Belt and braces: the string check from
 * repo.ts, the "audio/" prefix, and a resolved-path containment check.
 */
export function resolveClipPath(relPath: string | null | undefined): string | null {
  if (typeof relPath !== "string" || !isSafeAudioPath(relPath)) return null;
  if (!relPath.startsWith(`${AUDIO_DIR}/`)) return null;
  const root = audioRoot();
  const abs = path.resolve(dataDir(), relPath);
  if (!abs.startsWith(root + path.sep)) return null;
  return abs;
}

/** Writes a clip and returns its relative path ("audio/<uuid>.<ext>"). */
export function saveClip(bytes: Uint8Array, ext: string): string {
  const relPath = `${AUDIO_DIR}/${randomUUID()}.${ext}`;
  const abs = resolveClipPath(relPath);
  if (!abs) throw new Error("clip path is not safe");
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, bytes, { flag: "wx" });
  return relPath;
}

/** Removes a clip written for a save that then failed (so no orphan files are left). */
export function removeClip(relPath: string): void {
  const abs = resolveClipPath(relPath);
  if (!abs) return;
  try {
    unlinkSync(abs);
  } catch {
    // Already gone.
  }
}
