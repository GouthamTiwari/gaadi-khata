// The ElevenLabs switch on this phone (Settings, sample fleet): off means the app
// acts exactly as if no key were set, so the free browser fallback can be shown.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetTtsProvider, ttsProviderOnce } from "@/lib/speech/natural";
import { effectiveVoiceConfig, setVoiceServiceOff, VOICE_SERVICE_KEY, voiceServiceOff } from "@/lib/speech/voice-service";

/** A tiny localStorage for Node. */
function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

const elevenConfig = { ttsProvider: "elevenlabs", sttProvider: "elevenlabs", aiEnabled: false };
const fetchConfig = (async () => Response.json(elevenConfig)) as unknown as typeof fetch;

beforeEach(() => {
  (globalThis as { localStorage?: Storage }).localStorage = fakeStorage();
  resetTtsProvider();
});
afterEach(() => {
  delete (globalThis as { localStorage?: Storage }).localStorage;
  resetTtsProvider();
});

describe("the ElevenLabs switch on this phone", () => {
  it("is on unless switched off", () => {
    expect(voiceServiceOff()).toBe(false);
    expect(effectiveVoiceConfig(elevenConfig)).toEqual(elevenConfig);
  });

  it("switched off, nothing is ElevenLabs: listening and the voice both fall back to the browser", async () => {
    setVoiceServiceOff(true);
    expect(localStorage.getItem(VOICE_SERVICE_KEY)).toBe("browser");
    expect(effectiveVoiceConfig(elevenConfig)).toEqual({ ...elevenConfig, ttsProvider: "browser", sttProvider: "browser" });
    expect(await ttsProviderOnce(fetchConfig)).toBe("browser");
  });

  it("switched back on, ElevenLabs is used again (after the cached answer is forgotten)", async () => {
    setVoiceServiceOff(true);
    setVoiceServiceOff(false);
    expect(localStorage.getItem(VOICE_SERVICE_KEY)).toBeNull();
    resetTtsProvider();
    expect(await ttsProviderOnce(fetchConfig)).toBe("elevenlabs");
  });

  it("never invents ElevenLabs when the server has no key", () => {
    expect(effectiveVoiceConfig({ ttsProvider: "browser", sttProvider: "browser" })).toEqual({ ttsProvider: "browser", sttProvider: "browser" });
    expect(effectiveVoiceConfig(null)).toBeNull();
  });

  it("without storage (server render, blocked storage) it reads as on and does not throw", () => {
    delete (globalThis as { localStorage?: Storage }).localStorage;
    expect(voiceServiceOff()).toBe(false);
    expect(() => setVoiceServiceOff(true)).not.toThrow();
  });
});
