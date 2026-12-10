// Keeps the driver's own voice clip so it can be stored with the entry
// (PROJECT_CONTEXT §3 step 7). Speech recognition matters more than the clip
// (TECH_NOTES §7), so every failure here ends in "no clip" (null) and the flow
// carries on. Nothing touches `window` at import time, so this file is SSR-safe,
// and the browser APIs are passed in as a small `RecorderEnv` so tests can fake them.

/** A clip smaller than this is treated as silent or broken (TECH_NOTES §7). */
export const MIN_CLIP_BYTES = 1024;

/** How long to wait for MediaRecorder's `stop` event before giving up on the clip. */
const STOP_TIMEOUT_MS = 1500;

/** Chunk size while recording; small slices mean a crash still leaves most of the clip. */
export const TIMESLICE_MS = 250;

/** Preferred formats, best first. Chrome/Edge/Firefox take webm/opus; Safari takes mp4. */
export const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
] as const;

// Minimal shapes of the browser objects we use. Real MediaStream / MediaRecorder fit them.
export interface TrackLike {
  stop(): void;
}
export interface StreamLike {
  getTracks(): TrackLike[];
}
export interface RecorderLike {
  readonly state: string;
  readonly mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: (() => void) | null;
  start(timesliceMs?: number): void;
  stop(): void;
}
export interface RecorderCtorLike {
  new (stream: StreamLike, options?: { mimeType?: string }): RecorderLike;
  isTypeSupported?(type: string): boolean;
}
export interface RecorderEnv {
  getUserMedia?: (constraints: { audio: boolean }) => Promise<StreamLike>;
  MediaRecorder?: RecorderCtorLike;
}

/** A running recording. `stop()` resolves to the clip, or null if it is missing or tiny. */
export interface ClipRecorder {
  readonly mimeType: string;
  stop(): Promise<Blob | null>;
  /** Throw the recording away and release the mic. */
  cancel(): void;
}

/**
 * - `recording`: mic open, clip being kept.
 * - `not-allowed` / `no-mic`: the mic itself is unusable, so voice input cannot work either.
 * - `unavailable`: no clip on this browser (no MediaRecorder, odd error); recognition may still work.
 */
export type RecorderStart =
  | { status: "recording"; recorder: ClipRecorder; stream: StreamLike }
  | { status: "not-allowed" | "no-mic" | "unavailable" };

/** Reads the real browser APIs lazily. Returns an empty env on the server. */
export function browserRecorderEnv(): RecorderEnv {
  if (typeof navigator === "undefined") return {};
  const devices = navigator.mediaDevices;
  return {
    getUserMedia: devices?.getUserMedia
      ? (constraints) => devices.getUserMedia(constraints)
      : undefined,
    MediaRecorder:
      typeof MediaRecorder === "undefined"
        ? undefined
        : (MediaRecorder as unknown as RecorderCtorLike),
  };
}

/** First supported format, or "" to let the browser pick its default. */
export function pickMimeType(isTypeSupported: (type: string) => boolean): string {
  for (const type of MIME_CANDIDATES) {
    try {
      if (isTypeSupported(type)) return type;
    } catch {
      // Some browsers throw on unknown types; just try the next one.
    }
  }
  return "";
}

/** The clip is kept only if it exists and is at least MIN_CLIP_BYTES. */
export function acceptClip(blob: Blob | null | undefined): Blob | null {
  return blob && blob.size >= MIN_CLIP_BYTES ? blob : null;
}

/** Turns a getUserMedia error into what the driver needs to hear. */
export function micFailureFromError(error: unknown): "not-allowed" | "no-mic" | "unavailable" {
  const name = (error as { name?: unknown } | null)?.name;
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "not-allowed";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "no-mic";
    default:
      // e.g. NotReadableError (mic busy in another app): let recognition try anyway.
      return "unavailable";
  }
}

function releaseStream(stream: StreamLike): void {
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Already stopped.
    }
  }
}

/** Opens the mic and starts keeping a clip. Never throws. */
export async function startRecorder(env: RecorderEnv = browserRecorderEnv(), onChunk?: (bytes: number) => void): Promise<RecorderStart> {
  if (!env.getUserMedia) return { status: "unavailable" };

  let stream: StreamLike;
  try {
    stream = await env.getUserMedia({ audio: true });
  } catch (error) {
    return { status: micFailureFromError(error) };
  }

  const Recorder = env.MediaRecorder;
  if (!Recorder) {
    releaseStream(stream);
    return { status: "unavailable" };
  }

  try {
    const mimeType = pickMimeType((type) => Recorder.isTypeSupported?.(type) ?? false);
    const recorder = mimeType ? new Recorder(stream, { mimeType }) : new Recorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
      onChunk?.(event.data?.size ?? 0);
    };
    recorder.start(TIMESLICE_MS);
    return { status: "recording", recorder: wrapRecorder(recorder, stream, chunks, mimeType), stream };
  } catch {
    releaseStream(stream);
    return { status: "unavailable" };
  }
}

function wrapRecorder(
  recorder: RecorderLike,
  stream: StreamLike,
  chunks: Blob[],
  requestedType: string,
): ClipRecorder {
  let result: Promise<Blob | null> | null = null;

  return {
    mimeType: recorder.mimeType || requestedType,

    stop() {
      // Calling stop twice returns the same clip.
      if (result) return result;
      result = new Promise<Blob | null>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          releaseStream(stream);
          const type = recorder.mimeType || requestedType || "audio/webm";
          resolve(acceptClip(chunks.length ? new Blob(chunks, { type }) : null));
        };
        // If the browser never fires `stop`, do not hang the flow; use what we have.
        const timer = setTimeout(finish, STOP_TIMEOUT_MS);
        recorder.onstop = finish;
        recorder.onerror = finish;
        try {
          if (recorder.state === "inactive") finish();
          else recorder.stop();
        } catch {
          finish();
        }
      });
      return result;
    },

    cancel() {
      chunks.length = 0;
      result = Promise.resolve(null);
      recorder.onstop = null;
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        // Nothing to stop.
      }
      releaseStream(stream);
    },
  };
}
