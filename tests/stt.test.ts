import { describe, expect, it, vi } from "vitest";
import {
  HOLD_THRESHOLD_MS,
  VOICE_NOTICES,
  classifyResult,
  collectTranscript,
  decideOutcome,
  detectVoiceSupport,
  fromSpeechLang,
  getSpeechRecognitionCtor,
  liveText,
  mapRecognitionError,
  pressOutcome,
  shouldRecordAudio,
  shouldUseContinuous,
  startVoiceCapture,
  toSpeechLang,
  type RecognitionLike,
  type RecognitionResultListLike,
  type VoiceCaptureResult,
  type VoiceEnv,
} from "@/lib/speech/stt";
import {
  MIN_CLIP_BYTES,
  acceptClip,
  micFailureFromError,
  pickMimeType,
  startRecorder,
  type RecorderCtorLike,
  type RecorderEnv,
  type RecorderLike,
  type StreamLike,
} from "@/lib/speech/recorder";

// ---------------------------------------------------------------------------
// Fakes for the browser APIs (tests run in Node, no window).
// ---------------------------------------------------------------------------

type Segment = { text: string; confidence?: number; final?: boolean };

type ResultEntry = RecognitionResultListLike[number];

/** One browser result: a list of alternatives plus `isFinal`. */
function result(s: Segment): ResultEntry {
  return Object.assign([{ transcript: s.text, confidence: s.confidence ?? 0 }], { isFinal: s.final ?? true });
}

/** Builds the browser's cumulative result list from plain segments. */
function results(segments: Segment[]): ResultEntry[] {
  return segments.map(result);
}

class FakeRecognition implements RecognitionLike {
  static last: FakeRecognition | null = null;
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
  onstart: RecognitionLike["onstart"] = null;
  onresult: RecognitionLike["onresult"] = null;
  onerror: RecognitionLike["onerror"] = null;
  onend: RecognitionLike["onend"] = null;
  started = false;
  constructor() {
    FakeRecognition.last = this;
  }
  start() {
    this.started = true;
    this.onstart?.();
  }
  // Like Chrome: stop/abort end the session with an `end` event.
  stop() {
    this.onend?.();
  }
  abort() {
    this.onerror?.({ error: "aborted" });
    this.onend?.();
  }
  say(segments: Segment[]) {
    this.onresult?.({ results: results(segments) });
  }
  fail(code: string) {
    this.onerror?.({ error: code });
    this.onend?.();
  }
}

function fakeStream() {
  const track = { stop: vi.fn() };
  const stream: StreamLike = { getTracks: () => [track] };
  return { stream, track };
}

/** A MediaRecorder that yields one chunk of `clipBytes` when stopped. */
function fakeRecorderCtor(clipBytes: number, supported: string[] = ["audio/webm;codecs=opus"]) {
  class FakeMediaRecorder implements RecorderLike {
    static isTypeSupported = (type: string) => supported.includes(type);
    state = "inactive";
    mimeType: string;
    ondataavailable: RecorderLike["ondataavailable"] = null;
    onstop: RecorderLike["onstop"] = null;
    onerror: RecorderLike["onerror"] = null;
    constructor(_stream: StreamLike, options?: { mimeType?: string }) {
      this.mimeType = options?.mimeType ?? "";
    }
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob([new Uint8Array(clipBytes)]) });
      this.onstop?.();
    }
  }
  return FakeMediaRecorder as unknown as RecorderCtorLike;
}

function recorderEnv(clipBytes = 4096): RecorderEnv & { track: { stop: ReturnType<typeof vi.fn> } } {
  const { stream, track } = fakeStream();
  return {
    getUserMedia: async () => stream,
    MediaRecorder: fakeRecorderCtor(clipBytes),
    track,
  };
}

const DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0 Safari/537.36";
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/142.0 Mobile Safari/537.36";

function voiceEnv(overrides: Partial<VoiceEnv> = {}): VoiceEnv {
  return {
    SpeechRecognition: FakeRecognition,
    isSecureContext: true,
    userAgent: DESKTOP_UA,
    recorder: recorderEnv(),
    ...overrides,
  };
}

/** Lets pending promises (mic open, clip stop) settle. */
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

/** Runs one session and returns the single result it delivers. */
function capture(env: VoiceEnv, lang: "hi" | "te" | "en" = "hi") {
  const done: VoiceCaptureResult[] = [];
  const interim: string[] = [];
  const handle = startVoiceCapture(
    { lang, onDone: (r) => done.push(r), onInterim: (t) => interim.push(t) },
    env,
  );
  return { handle, done, interim };
}

// ---------------------------------------------------------------------------
// Language-code mapping
// ---------------------------------------------------------------------------

describe("language-code mapping", () => {
  it("maps app languages to recogniser tags", () => {
    expect(toSpeechLang("hi")).toBe("hi-IN");
    expect(toSpeechLang("te")).toBe("te-IN");
    expect(toSpeechLang("en")).toBe("en-IN");
    // Task 19: all ten app languages.
    const tags = ["hi", "bn", "mr", "te", "ta", "gu", "ur", "kn", "ml", "en"].map((l) => toSpeechLang(l as never));
    expect(tags).toEqual(["hi-IN", "bn-IN", "mr-IN", "te-IN", "ta-IN", "gu-IN", "ur-IN", "kn-IN", "ml-IN", "en-IN"]);
  });

  it("falls back to hi-IN for an unknown value", () => {
    expect(toSpeechLang("xx" as never)).toBe("hi-IN");
  });

  it("maps recogniser and voice tags back to app languages", () => {
    expect(fromSpeechLang("hi-IN")).toBe("hi");
    expect(fromSpeechLang("te-in")).toBe("te");
    expect(fromSpeechLang("en_IN")).toBe("en");
    expect(fromSpeechLang("TE")).toBe("te");
    expect(fromSpeechLang("ta-IN")).toBe("ta");
    expect(fromSpeechLang("ur_in")).toBe("ur");
    expect(fromSpeechLang("fr-FR")).toBeNull();
    expect(fromSpeechLang("")).toBeNull();
  });

  it("sets recognition.lang from the chosen language", async () => {
    capture(voiceEnv(), "te");
    await flush();
    expect(FakeRecognition.last?.lang).toBe("te-IN");
  });
});

// ---------------------------------------------------------------------------
// classifyResult
// ---------------------------------------------------------------------------

describe("classifyResult", () => {
  it("empty string or only spaces → empty", () => {
    expect(classifyResult({ transcript: "" })).toBe("empty");
    expect(classifyResult({ transcript: "   \n " })).toBe("empty");
  });

  it("fewer than 2 letters/digits → noisy", () => {
    expect(classifyResult({ transcript: "a", confidence: 0.9 })).toBe("noisy");
    expect(classifyResult({ transcript: "...", confidence: 0.9 })).toBe("noisy");
    expect(classifyResult({ transcript: " ? ! " })).toBe("noisy");
  });

  it("confidence below 0.5 → noisy", () => {
    expect(classifyResult({ transcript: "diesel 11400 UPI", confidence: 0.49 })).toBe("noisy");
    expect(classifyResult({ transcript: "diesel 11400 UPI", confidence: 0.1 })).toBe("noisy");
  });

  it("clear text with good confidence → ok", () => {
    expect(
      classifyResult({ transcript: "Nagpur cross kiya, 120 litre diesel bhara", confidence: 0.92 }),
    ).toBe("ok");
    expect(classifyResult({ transcript: "toll 850", confidence: 0.5 })).toBe("ok");
  });

  it("missing, zero or NaN confidence counts as not reported (judged on text only)", () => {
    expect(classifyResult({ transcript: "toll 850 fastag" })).toBe("ok");
    expect(classifyResult({ transcript: "toll 850 fastag", confidence: null })).toBe("ok");
    expect(classifyResult({ transcript: "toll 850 fastag", confidence: 0 })).toBe("ok");
    expect(classifyResult({ transcript: "toll 850 fastag", confidence: Number.NaN })).toBe("ok");
  });

  it("a bare amount is ok (answers 'Kitne paise diye?')", () => {
    expect(classifyResult({ transcript: "11400", confidence: 0.8 })).toBe("ok");
    expect(classifyResult({ transcript: "11,400" })).toBe("ok");
  });

  it("short Hindi and Telugu replies are ok, not noise", () => {
    expect(classifyResult({ transcript: "हाँ", confidence: 0.8 })).toBe("ok");
    expect(classifyResult({ transcript: "ok", confidence: 0.8 })).toBe("ok");
    expect(classifyResult({ transcript: "సరే", confidence: 0.8 })).toBe("ok");
    expect(classifyResult({ transcript: "डीज़ल ग्यारह हज़ार चार सौ" })).toBe("ok");
  });
});

// ---------------------------------------------------------------------------
// Results, errors, outcomes
// ---------------------------------------------------------------------------

describe("collectTranscript", () => {
  it("joins final parts, keeps the interim guess apart, averages confidence", () => {
    const heard = collectTranscript(
      results([
        { text: "Nagpur cross kiya", confidence: 0.9 },
        { text: " diesel bhara ", confidence: 0.7 },
        { text: "11,400 diya", final: false },
      ]),
    );
    expect(heard.finalText).toBe("Nagpur cross kiya diesel bhara");
    expect(heard.interimText).toBe("11,400 diya");
    expect(heard.confidence).toBeCloseTo(0.8);
    expect(liveText(heard)).toBe("Nagpur cross kiya diesel bhara 11,400 diya");
  });

  it("ignores unreported (0) confidence and empty alternatives", () => {
    const heard = collectTranscript([
      ...results([{ text: "toll 850", confidence: 0 }, { text: "  " }]),
      Object.assign([], { isFinal: true }),
    ]);
    expect(heard.finalText).toBe("toll 850");
    expect(heard.confidence).toBeNull();
  });
});

describe("mapRecognitionError", () => {
  it("maps the Web Speech error codes", () => {
    expect(mapRecognitionError("no-speech")).toBe("no-speech");
    expect(mapRecognitionError("not-allowed")).toBe("not-allowed");
    expect(mapRecognitionError("service-not-allowed")).toBe("not-allowed");
    expect(mapRecognitionError("network")).toBe("network");
    expect(mapRecognitionError("aborted")).toBe("aborted");
    expect(mapRecognitionError("audio-capture")).toBe("no-mic");
    expect(mapRecognitionError("language-not-supported")).toBe("language");
    expect(mapRecognitionError("bad-grammar")).toBe("other");
  });
});

describe("decideOutcome", () => {
  it("no-speech with nothing heard → empty (silence message)", () => {
    expect(decideOutcome({ error: "no-speech", transcript: "", confidence: null })).toBe("empty");
  });

  it("permission, mic, network and language errors win over any text", () => {
    for (const error of ["not-allowed", "no-mic", "network", "language", "aborted"] as const) {
      expect(decideOutcome({ error, transcript: "diesel 500", confidence: 0.9 })).toBe(error);
    }
  });

  it("an unknown error with no text → error; with text → judged on the text", () => {
    expect(decideOutcome({ error: "other", transcript: "", confidence: null })).toBe("error");
    expect(decideOutcome({ error: "other", transcript: "toll 850", confidence: 0.9 })).toBe("ok");
  });

  it("no error → classifyResult", () => {
    expect(decideOutcome({ error: null, transcript: "toll 850", confidence: 0.9 })).toBe("ok");
    expect(decideOutcome({ error: null, transcript: "toll 850", confidence: 0.2 })).toBe("noisy");
    expect(decideOutcome({ error: null, transcript: "", confidence: null })).toBe("empty");
  });
});

describe("driver messages", () => {
  it("every non-ok outcome has an English + Hindi message", () => {
    for (const notice of Object.values(VOICE_NOTICES)) {
      expect(notice.say.length).toBeGreaterThan(0);
      expect(notice.en.length).toBeGreaterThan(0);
      expect(notice.hi).toMatch(/[ऀ-ॿ]/); // Devanagari
    }
  });

  it("uses the exact silence and noise lines from PROJECT_CONTEXT §4", () => {
    expect(VOICE_NOTICES.empty.say).toBe("Kuch sunai nahi diya, phir se boliye");
    expect(VOICE_NOTICES.noisy.say).toBe("Awaaz saaf nahi aayi, phir se boliye");
    expect(VOICE_NOTICES.noisy.offerTyping).toBe(true);
    expect(VOICE_NOTICES.noisy.hint).toBeDefined();
    expect(VOICE_NOTICES.unsupported.en).toContain("Voice not supported in this browser, please type");
  });
});

// ---------------------------------------------------------------------------
// Feature detection (unsupported browser) and device policy
// ---------------------------------------------------------------------------

describe("feature detection", () => {
  it("finds the standard or the webkit-prefixed constructor", () => {
    const Standard = function () {};
    const Webkit = function () {};
    expect(getSpeechRecognitionCtor({ webkitSpeechRecognition: Webkit })).toBe(Webkit);
    expect(getSpeechRecognitionCtor({ SpeechRecognition: Standard, webkitSpeechRecognition: Webkit })).toBe(
      Standard,
    );
  });

  it("returns null when the API is missing (Firefox) or there is no window (server)", () => {
    expect(getSpeechRecognitionCtor({})).toBeNull();
    expect(getSpeechRecognitionCtor({ webkitSpeechRecognition: "nope" })).toBeNull();
    expect(getSpeechRecognitionCtor(undefined)).toBeNull();
  });

  it("detectVoiceSupport: supported / unsupported / insecure / unknown on the server", () => {
    expect(detectVoiceSupport({ SpeechRecognition: FakeRecognition, isSecureContext: true })).toBe("supported");
    expect(detectVoiceSupport({ SpeechRecognition: null, isSecureContext: true })).toBe("unsupported");
    expect(detectVoiceSupport({ SpeechRecognition: FakeRecognition, isSecureContext: false })).toBe("insecure");
    expect(typeof window).toBe("undefined");
    expect(detectVoiceSupport()).toBe("unknown");
  });

  it("Android: no continuous mode and no clip (mic conflict); desktop: both", () => {
    expect(shouldUseContinuous(DESKTOP_UA)).toBe(true);
    expect(shouldRecordAudio(DESKTOP_UA)).toBe(true);
    expect(shouldUseContinuous(ANDROID_UA)).toBe(false);
    expect(shouldRecordAudio(ANDROID_UA)).toBe(false);
  });

  it("pressOutcome: short press is a tap, long press is hold-to-talk", () => {
    expect(pressOutcome(0)).toBe("tap");
    expect(pressOutcome(HOLD_THRESHOLD_MS - 1)).toBe("tap");
    expect(pressOutcome(HOLD_THRESHOLD_MS)).toBe("hold");
    expect(pressOutcome(2500)).toBe("hold");
  });
});

// ---------------------------------------------------------------------------
// Recorder
// ---------------------------------------------------------------------------

describe("recorder helpers", () => {
  it("acceptClip keeps clips of at least 1 KB only", () => {
    expect(acceptClip(null)).toBeNull();
    expect(acceptClip(new Blob([new Uint8Array(MIN_CLIP_BYTES - 1)]))).toBeNull();
    const ok = new Blob([new Uint8Array(MIN_CLIP_BYTES)]);
    expect(acceptClip(ok)).toBe(ok);
  });

  it("pickMimeType prefers webm/opus, falls back to mp4, then the browser default", () => {
    expect(pickMimeType(() => true)).toBe("audio/webm;codecs=opus");
    expect(pickMimeType((t) => t === "audio/mp4")).toBe("audio/mp4");
    expect(pickMimeType(() => false)).toBe("");
    expect(
      pickMimeType(() => {
        throw new Error("boom");
      }),
    ).toBe("");
  });

  it("micFailureFromError sorts getUserMedia errors", () => {
    expect(micFailureFromError({ name: "NotAllowedError" })).toBe("not-allowed");
    expect(micFailureFromError({ name: "SecurityError" })).toBe("not-allowed");
    expect(micFailureFromError({ name: "NotFoundError" })).toBe("no-mic");
    expect(micFailureFromError({ name: "NotReadableError" })).toBe("unavailable");
    expect(micFailureFromError(null)).toBe("unavailable");
  });
});

describe("startRecorder", () => {
  it("no getUserMedia (server, old browser) → unavailable", async () => {
    expect(await startRecorder({})).toEqual({ status: "unavailable" });
  });

  it("permission denied → not-allowed", async () => {
    const env: RecorderEnv = {
      getUserMedia: async () => {
        throw Object.assign(new Error("denied"), { name: "NotAllowedError" });
      },
    };
    expect(await startRecorder(env)).toEqual({ status: "not-allowed" });
  });

  it("no MediaRecorder → unavailable and the mic is released", async () => {
    const { stream, track } = fakeStream();
    expect(await startRecorder({ getUserMedia: async () => stream })).toEqual({ status: "unavailable" });
    expect(track.stop).toHaveBeenCalled();
  });

  it("MediaRecorder constructor throws → unavailable and the mic is released", async () => {
    const { stream, track } = fakeStream();
    const Broken = function () {
      throw new Error("no codec");
    } as unknown as RecorderCtorLike;
    expect(await startRecorder({ getUserMedia: async () => stream, MediaRecorder: Broken })).toEqual({
      status: "unavailable",
    });
    expect(track.stop).toHaveBeenCalled();
  });

  it("records a clip and releases the mic on stop", async () => {
    const env = recorderEnv(4096);
    const started = await startRecorder(env);
    expect(started.status).toBe("recording");
    if (started.status !== "recording") return;
    expect(started.recorder.mimeType).toBe("audio/webm;codecs=opus");
    const clip = await started.recorder.stop();
    expect(clip?.size).toBe(4096);
    expect(env.track.stop).toHaveBeenCalled();
  });

  it("a clip under 1 KB comes back as null", async () => {
    const started = await startRecorder(recorderEnv(300));
    if (started.status !== "recording") throw new Error("expected recording");
    expect(await started.recorder.stop()).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// One listening session (recorder first, then recognition)
// ---------------------------------------------------------------------------

describe("startVoiceCapture", () => {
  it("unsupported browser → 'unsupported', delivered asynchronously, never throws", async () => {
    const { done } = capture(voiceEnv({ SpeechRecognition: null }));
    expect(done).toHaveLength(0); // not synchronous
    await flush();
    expect(done).toEqual([{ outcome: "unsupported", transcript: "", confidence: null, audio: null }]);
  });

  it("insecure page (http on a LAN IP) → 'insecure'", async () => {
    const { done } = capture(voiceEnv({ isSecureContext: false }));
    await flush();
    expect(done[0].outcome).toBe("insecure");
  });

  it("happy path: live text, then the final transcript with the clip", async () => {
    const env = voiceEnv();
    const { handle, done, interim } = capture(env);
    await flush();
    const rec = FakeRecognition.last!;
    expect(rec.started).toBe(true);
    expect(rec.continuous).toBe(true);
    expect(rec.interimResults).toBe(true);

    rec.say([{ text: "Nagpur cross kiya", final: false }]);
    rec.say([{ text: "Nagpur cross kiya, 120 litre diesel bhara 11,400 diya UPI se", confidence: 0.91 }]);
    expect(interim).toEqual(["Nagpur cross kiya", "Nagpur cross kiya, 120 litre diesel bhara 11,400 diya UPI se"]);

    handle.stop();
    await flush();
    expect(done).toHaveLength(1);
    expect(done[0].outcome).toBe("ok");
    expect(done[0].transcript).toBe("Nagpur cross kiya, 120 litre diesel bhara 11,400 diya UPI se");
    expect(done[0].confidence).toBeCloseTo(0.91);
    expect(done[0].audio?.size).toBe(4096);
  });

  it("silence → 'empty' and no clip", async () => {
    const { handle, done } = capture(voiceEnv());
    await flush();
    handle.stop();
    await flush();
    expect(done[0]).toMatchObject({ outcome: "empty", transcript: "", audio: null });
  });

  it("Chrome's no-speech error → 'empty'", async () => {
    const { done } = capture(voiceEnv());
    await flush();
    FakeRecognition.last!.fail("no-speech");
    await flush();
    expect(done[0].outcome).toBe("empty");
  });

  it("low confidence → 'noisy' with the heard text and the clip (a server transcriber may still hear it)", async () => {
    const { handle, done } = capture(voiceEnv());
    await flush();
    FakeRecognition.last!.say([{ text: "dijal gyaa", confidence: 0.3 }]);
    handle.stop();
    await flush();
    expect(done[0]).toMatchObject({ outcome: "noisy", transcript: "dijal gyaa" });
    expect(done[0].audio).toBeInstanceOf(Blob);
  });

  it("only an interim guess when it ends → that guess is used", async () => {
    const { handle, done } = capture(voiceEnv());
    await flush();
    FakeRecognition.last!.say([{ text: "toll 850 fastag", final: false }]);
    handle.stop();
    await flush();
    expect(done[0]).toMatchObject({ outcome: "ok", transcript: "toll 850 fastag", confidence: null });
  });

  it("mic permission denied → 'not-allowed' and recognition is never started", async () => {
    FakeRecognition.last = null;
    const env = voiceEnv({
      recorder: {
        getUserMedia: async () => {
          throw Object.assign(new Error("denied"), { name: "NotAllowedError" });
        },
      },
    });
    const { done } = capture(env);
    await flush();
    expect(done[0].outcome).toBe("not-allowed");
    expect(FakeRecognition.last).toBeNull();
  });

  it("recognition permission/network errors are reported, first error wins", async () => {
    const a = capture(voiceEnv());
    await flush();
    FakeRecognition.last!.fail("not-allowed");
    await flush();
    expect(a.done[0].outcome).toBe("not-allowed");

    const b = capture(voiceEnv());
    await flush();
    const rec = FakeRecognition.last!;
    rec.say([{ text: "diesel 500", confidence: 0.9 }]);
    rec.onerror?.({ error: "network" });
    rec.fail("aborted");
    await flush();
    expect(b.done[0].outcome).toBe("network");
  });

  it("no MediaRecorder → still listens, ok result without a clip", async () => {
    const { stream } = fakeStream();
    const { handle, done } = capture(voiceEnv({ recorder: { getUserMedia: async () => stream } }));
    await flush();
    FakeRecognition.last!.say([{ text: "parking 100 cash", confidence: 0.8 }]);
    handle.stop();
    await flush();
    expect(done[0]).toMatchObject({ outcome: "ok", transcript: "parking 100 cash", audio: null });
  });

  it("Android: does not open the recorder, uses non-continuous mode", async () => {
    const getUserMedia = vi.fn();
    const { handle, done } = capture(voiceEnv({ userAgent: ANDROID_UA, recorder: { getUserMedia } }));
    await flush();
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(FakeRecognition.last!.continuous).toBe(false);
    FakeRecognition.last!.say([{ text: "khana 200", confidence: 0.8 }]);
    handle.stop();
    await flush();
    expect(done[0]).toMatchObject({ outcome: "ok", audio: null });
  });

  it("released before the mic opened → 'aborted' with beforeStart, mic released", async () => {
    FakeRecognition.last = null;
    const env = voiceEnv();
    const { handle, done } = capture(env);
    handle.stop(); // still waiting on getUserMedia (e.g. the permission prompt)
    await flush();
    expect(done[0]).toMatchObject({ outcome: "aborted", beforeStart: true });
    expect(FakeRecognition.last).toBeNull();
    expect((env.recorder as ReturnType<typeof recorderEnv>).track.stop).toHaveBeenCalled();
  });

  it("abort() while listening → 'aborted' and the heard text is dropped", async () => {
    const { handle, done } = capture(voiceEnv());
    await flush();
    FakeRecognition.last!.say([{ text: "toll 850", confidence: 0.9 }]);
    handle.abort();
    await flush();
    expect(done[0]).toMatchObject({ outcome: "aborted", transcript: "" });
  });

  it("delivers exactly once even if stop is called again after the end", async () => {
    const { handle, done } = capture(voiceEnv());
    await flush();
    handle.stop();
    handle.stop();
    handle.abort();
    await flush();
    expect(done).toHaveLength(1);
  });

  it("recognition.start() throwing → 'error'", async () => {
    class Throws extends FakeRecognition {
      start() {
        throw new Error("InvalidStateError");
      }
    }
    const { done } = capture(voiceEnv({ SpeechRecognition: Throws }));
    await flush();
    expect(done[0].outcome).toBe("error");
  });

  it("browser never fires 'end' after stop → watchdog finishes the session", async () => {
    vi.useFakeTimers();
    try {
      class NeverEnds extends FakeRecognition {
        stop() {}
        abort() {}
      }
      const { handle, done } = capture(voiceEnv({ SpeechRecognition: NeverEnds }));
      await vi.advanceTimersByTimeAsync(0);
      FakeRecognition.last!.say([{ text: "toll 850", confidence: 0.9 }]);
      handle.stop();
      await vi.advanceTimersByTimeAsync(4000);
      expect(done).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(2000);
      expect(done[0]).toMatchObject({ outcome: "ok", transcript: "toll 850" });
    } finally {
      vi.useRealTimers();
    }
  });
});
