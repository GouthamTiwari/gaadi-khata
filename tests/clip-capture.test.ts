// Android with ElevenLabs on: one recording, no browser recogniser, and a tap
// screen when voice fails twice.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pressKey, tappedEntry } from "@/components/driver/TapEntry";
import { validateExtraction } from "@/lib/ai/validate";
import { INITIAL_STATE, step, type DialogueContext } from "@/lib/dialogue";
import { ANSWER, MAX_RECORD_MS, NO_SPEECH_MS, SILENCE_MS, SpeechEnd, type MeterFactory } from "@/lib/speech/level";
import type { RecorderCtorLike, RecorderEnv, RecorderLike } from "@/lib/speech/recorder";
import { shouldRecordOnly, startClipCapture, type VoiceCaptureResult, type VoiceEnv } from "@/lib/speech/stt";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/142.0 Mobile Safari/537.36";
const LAPTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0 Safari/537.36";

describe("when to record only", () => {
  it("is a phone with a server that transcribes, nothing else", () => {
    expect(shouldRecordOnly(ANDROID, true)).toBe(true);
    expect(shouldRecordOnly("Mozilla/5.0 (iPhone; CPU iPhone OS 20_0 like Mac OS X) Safari/604.1", true)).toBe(true);
    expect(shouldRecordOnly(ANDROID, false)).toBe(false);
    expect(shouldRecordOnly(LAPTOP, true)).toBe(false);
  });
});

describe("SpeechEnd", () => {
  /** Feeds ten readings a second and returns when it said stop (ms), or null. */
  function run(levels: [level: number, ms: number][]): number | null {
    const s = new SpeechEnd();
    let at = 0;
    for (const [level, ms] of levels) {
      for (const end = at + ms; at < end; at += 100) if (s.push(level, at) === "stop") return at;
    }
    return null;
  }

  it("stops a moment after the speaker does, not in a short pause", () => {
    expect(run([[0.004, 500], [0.1, 2000], [0.004, 1000], [0.1, 1000]])).toBeNull();
    const stopped = run([[0.004, 500], [0.1, 2000], [0.004, 5000]])!;
    expect(stopped).toBeGreaterThanOrEqual(2400 + SILENCE_MS);
    expect(stopped).toBeLessThan(2700 + SILENCE_MS);
  });

  it("treats a steady engine as background", () => {
    expect(run([[0.05, 1000], [0.25, 2000], [0.05, 4000]])).toBeLessThan(3100 + SILENCE_MS);
  });

  it("does not wait for a TV in the background", () => {
    const stopped = run([[0, 400], [0.25, 800], [0.02, 300], [0.03, 8000]])!;
    expect(stopped).toBeLessThan(1400 + SILENCE_MS);
  });

  it("keeps listening after a horn or a slammed door in the middle of a sentence", () => {
    // Speech ends at 5100 ms: a single loud reading at 2000 ms must not make the rest of it look quiet.
    const stopped = run([[0.005, 1000], [0.06, 1000], [0.6, 100], [0.06, 3000], [0.005, 5000]])!;
    expect(stopped).toBeGreaterThanOrEqual(5000 + SILENCE_MS);
    expect(stopped).toBeLessThan(5300 + SILENCE_MS);
  });

  it("waits less after a one-word answer", () => {
    const s = new SpeechEnd(ANSWER.silenceMs, ANSWER.noSpeechMs);
    s.push(0.3, 0);
    expect(s.push(0, 600)).toBe("go");
    expect(s.push(0, 700)).toBe("stop");
  });

  it("gives up when nobody speaks", () => {
    expect(run([[0.003, 20_000]])).toBe(NO_SPEECH_MS);
  });

  it("never cuts off a voice that hardly stands out from a loud engine", () => {
    expect(run([[0.1, 1000], [0.15, 12_000], [0.1, 5000]])).toBeNull();
  });

  it("calls a clip silent only when the meter really worked", () => {
    const quiet = new SpeechEnd();
    quiet.push(0.004, 0);
    expect(quiet.silent).toBe(true);
    const dead = new SpeechEnd();
    dead.push(0, 0);
    expect(dead.silent).toBe(false);
    expect(new SpeechEnd().silent).toBe(false);
  });
});

describe("startClipCapture", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const trackStop = vi.fn();
  function env(over: Partial<VoiceEnv> = {}, bytes = 4096): VoiceEnv {
    class FakeRecorder implements RecorderLike {
      static isTypeSupported = () => true;
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: RecorderLike["ondataavailable"] = null;
      onstop: RecorderLike["onstop"] = null;
      onerror: RecorderLike["onerror"] = null;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob([new Uint8Array(bytes)]) });
        this.onstop?.();
      }
    }
    const recorder: RecorderEnv = {
      getUserMedia: async () => ({ getTracks: () => [{ stop: trackStop }] }),
      MediaRecorder: FakeRecorder as unknown as RecorderCtorLike,
    };
    const SpeechRecognition = class {
      constructor() {
        throw new Error("the browser's recogniser must stay off");
      }
    } as never;
    return { SpeechRecognition, isSecureContext: true, userAgent: ANDROID, recorder, ...over };
  }
  function start(e: VoiceEnv) {
    trackStop.mockClear();
    const done: VoiceCaptureResult[] = [];
    const onListening = vi.fn();
    return { done, onListening, handle: startClipCapture({ onDone: (r) => void done.push(r), onListening }, e) };
  }
  const flush = () => vi.advanceTimersByTimeAsync(0);

  it("tap to stop: a clip, no text, the mic released", async () => {
    const c = start(env());
    await flush();
    expect(c.onListening).toHaveBeenCalledOnce();
    c.handle.stop();
    c.handle.stop();
    await flush();
    expect(c.done).toHaveLength(1);
    expect(c.done[0]).toMatchObject({ outcome: "ok", transcript: "" });
    expect(c.done[0].audio?.size).toBe(4096);
    expect(trackStop).toHaveBeenCalled();
  });

  it("ends by itself at the time limit", async () => {
    const c = start(env());
    await vi.advanceTimersByTimeAsync(MAX_RECORD_MS);
    expect(c.done[0].outcome).toBe("ok");
  });

  it("ends when the speaker goes quiet; a silent clip is not sent on", async () => {
    let push: ((level: number, at: number) => void) | undefined;
    const meterStop = vi.fn();
    const meter: MeterFactory = (_stream, onLevel) => {
      push = onLevel;
      return { stop: meterStop };
    };
    const c = start(env({ meter }));
    await flush();
    for (let at = 0; at <= NO_SPEECH_MS; at += 100) push!(0.003, at);
    await flush();
    expect(c.done).toEqual([{ outcome: "empty", transcript: "", confidence: null, audio: null }]);
    expect(meterStop).toHaveBeenCalledOnce();
  });

  it("notices the end from the recorded pieces when the meter reads nothing", async () => {
    let piece: ((bytes: number) => void) | undefined;
    class Pieces {
      static isTypeSupported = () => true;
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: RecorderLike["ondataavailable"] = null;
      onstop: RecorderLike["onstop"] = null;
      onerror: RecorderLike["onerror"] = null;
      start() {
        this.state = "recording";
        piece = (bytes) => this.ondataavailable?.({ data: new Blob([new Uint8Array(bytes)]) });
      }
      stop() {
        this.state = "inactive";
        this.onstop?.();
      }
    }
    const recorder: RecorderEnv = { getUserMedia: async () => ({ getTracks: () => [] }), MediaRecorder: Pieces as unknown as RecorderCtorLike };
    const deadMeter: MeterFactory = (_stream, onLevel) => {
      onLevel(0, 0);
      return { stop() {} };
    };
    const begin = async () => {
      const done: VoiceCaptureResult[] = [];
      startClipCapture({ onDone: (r) => void done.push(r), answer: true }, env({ recorder, meter: deadMeter }));
      await flush();
      return done;
    };
    // The sizes a Samsung S26 Ultra really produced for "haan".
    const said = await begin();
    for (const bytes of [204, 86, 86, 1676, 4846, 2311, 86, 86]) piece!(bytes);
    await flush();
    expect(said).toHaveLength(0);
    piece!(86);
    await flush();
    expect(said[0].outcome).toBe("ok");
    // And for nobody speaking: not sent anywhere.
    const nobody = await begin();
    for (let i = 0; i < 22; i++) piece!(i === 0 ? 1200 : 86);
    await flush();
    expect(nobody[0]).toMatchObject({ outcome: "empty", audio: null });
  });

  it("a pause while the button is held is only a pause", async () => {
    let push: ((level: number, at: number) => void) | undefined;
    let held = true;
    const done: VoiceCaptureResult[] = [];
    const meter: MeterFactory = (_stream, onLevel) => {
      push = onLevel;
      return { stop() {} };
    };
    startClipCapture({ onDone: (r) => void done.push(r), isHeld: () => held }, env({ meter }));
    await flush();
    push!(0.004, 0);
    push!(0.2, 100);
    push!(0.004, 5000);
    await flush();
    expect(done).toHaveLength(0);
    held = false;
    push!(0.004, 5100);
    await flush();
    expect(done[0].outcome).toBe("ok");
  });

  it("leaving while the clip is being finished still throws it away", async () => {
    const c = start(env());
    await flush();
    c.handle.stop();
    c.handle.abort();
    await flush();
    expect(c.done).toEqual([{ outcome: "aborted", transcript: "", confidence: null, audio: null }]);
  });

  it("let go before the mic opened, or the page left: no clip", async () => {
    const early = start(env());
    early.handle.stop();
    await flush();
    expect(early.done).toEqual([{ outcome: "aborted", transcript: "", confidence: null, audio: null, beforeStart: true }]);
    const left = start(env());
    await flush();
    left.handle.abort();
    await flush();
    expect(left.done[0]).toMatchObject({ outcome: "aborted", audio: null });
    expect(trackStop).toHaveBeenCalled();
  });

  it("says why when the mic cannot be used", async () => {
    const blocked = start(env({ recorder: { getUserMedia: () => Promise.reject(Object.assign(new Error(), { name: "NotAllowedError" })) } }));
    const insecure = start(env({ isSecureContext: false }));
    const none = start(env({ recorder: {} }));
    await flush();
    expect([blocked, insecure, none].map((c) => c.done[0].outcome)).toEqual(["not-allowed", "insecure", "error"]);
  });
});

describe("tap entry", () => {
  it("builds an amount key by key", () => {
    const type = (...keys: Parameters<typeof pressKey>[1][]) => keys.reduce((d, k) => pressKey(d, k), "");
    expect(type("1", "1", "4", "00")).toBe("11400");
    expect(type("0", "00", "5")).toBe("5");
    expect(type("8", "5", "0", "back", "back", "back", "back")).toBe("");
    expect(type("9", "9", "9", "9", "9", "9", "9", "9")).toBe("9999999");
    expect(type("9", "9", "9", "9", "9", "9", "00")).toBe("999999");
  });

  it("still goes through the read-back: nothing is saved before a yes", () => {
    const entry = tappedEntry("toll", "850", "fastag");
    expect(validateExtraction({ entries: [entry], needs_clarification: false, clarification_reason: null }).ok).toBe(true);
    const ctx: DialogueContext = { lang: "hi", speakLang: "hi", tripOpen: true, tripId: 1 };
    const result = {
      intent: "expense" as const,
      entries: [entry],
      confidence: [{ category: 1, amount_inr: 1, payment_mode: 1 }],
      needs_clarification: false,
      clarification_reason: null,
    };
    const { state, effects } = step(INITIAL_STATE, { type: "utterance", text: "Toll ₹850", result, audio: null }, ctx);
    expect(state.phase).toBe("review");
    expect(effects.some((e) => e.type === "save")).toBe(false);
  });
});
