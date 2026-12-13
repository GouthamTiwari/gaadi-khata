// A switch on this phone for the optional ElevenLabs voice service. Off means
// the app behaves exactly as if no key were set: the browser's own recogniser
// listens and its own voice speaks. It lets a mentor on the sample accounts see
// the free fallback working (Settings, shown for the sample fleet only).
// Client-only at call time; safe to import on the server.

export const VOICE_SERVICE_KEY = "gk.voiceService";

/** True when this phone was set to use only the browser's voice and ears. */
export function voiceServiceOff(): boolean {
  try {
    return globalThis.localStorage?.getItem(VOICE_SERVICE_KEY) === "browser";
  } catch {
    return false;
  }
}

export function setVoiceServiceOff(off: boolean): void {
  try {
    if (off) globalThis.localStorage?.setItem(VOICE_SERVICE_KEY, "browser");
    else globalThis.localStorage?.removeItem(VOICE_SERVICE_KEY);
  } catch {
    // Storage blocked: the switch cannot be kept; the app keeps using the server's setting.
  }
}

/** /api/config as this phone should use it: with the switch off, nothing is "elevenlabs". */
export function effectiveVoiceConfig<T extends { ttsProvider?: unknown; sttProvider?: unknown }>(config: T | null): T | null {
  if (!config || !voiceServiceOff()) return config;
  return { ...config, ttsProvider: "browser", sttProvider: "browser" };
}
