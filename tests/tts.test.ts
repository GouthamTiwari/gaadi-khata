// tts.ts with a fake speechSynthesis (tests run in Node, no window).
import { APP_LANGS } from "@/lib/langs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  browserTtsEnv,
  cancelSpeech,
  findVoice,
  loadVoices,
  planVoice,
  rankVoices,
  NO_VOICE_NOTE,
  speak,
  speechTimeoutMs,
  ttsSupported,
  type SynthLike,
  type TtsEnv,
  type UtteranceLike,
  type VoiceLike,
} from "@/lib/speech/tts";

const HI: VoiceLike = { lang: "hi-IN", name: "Google हिन्दी" };
const HI_LOCAL: VoiceLike = { lang: "hi-IN", name: "Microsoft Kalpana", localService: true };
const TE: VoiceLike = { lang: "te-IN", name: "Microsoft Shruti Online" };
const EN: VoiceLike = { lang: "en-US", name: "Google US English", default: true };

class FakeUtterance implements UtteranceLike {
  lang = "";
  voice: VoiceLike | null = null;
  rate = 1;
  pitch = 1;
  volume = 1;
  onend: (() => void) | null = null;
  onerror: ((event: { error?: string }) => void) | null = null;
  constructor(public text: string) {}
}

class FakeSynth implements SynthLike {
  speaking = false;
  pending = false;
  spoken: FakeUtterance[] = [];
  cancels = 0;
  listeners: Array<() => void> = [];
  /** "end" = fire onend at once, "never" = never fire (Chrome bug), "error" = fire onerror. */
  constructor(
    public voices: VoiceLike[] = [HI, EN],
    public mode: "end" | "never" | "error" = "end",
  ) {}
  getVoices() {
    return this.voices;
  }
  speak(u: UtteranceLike) {
    this.spoken.push(u as FakeUtterance);
    if (this.mode === "end") queueMicrotask(() => u.onend?.());
    if (this.mode === "error") queueMicrotask(() => u.onerror?.({ error: "synthesis-failed" }));
  }
  cancel() {
    this.cancels += 1;
    const last = this.spoken.at(-1);
    last?.onerror?.({ error: "interrupted" });
  }
  addEventListener(_type: "voiceschanged", l: () => void) {
    this.listeners.push(l);
  }
  removeEventListener(_type: "voiceschanged", l: () => void) {
    this.listeners = this.listeners.filter((x) => x !== l);
  }
  fireVoicesChanged() {
    for (const l of [...this.listeners]) l();
  }
}

const envOf = (synth: SynthLike | null): TtsEnv => ({ synth, Utterance: synth ? FakeUtterance : null });

afterEach(() => {
  vi.useRealTimers();
});

describe("voice choice", () => {
  it("picks by lang prefix, preferring natural-sounding voices over old offline ones", () => {
    // "Google हिन्दी" beats the robotic offline "Microsoft Kalpana" (Task 19).
    expect(findVoice([EN, HI_LOCAL, HI], "hi")).toBe(HI);
    expect(findVoice([EN, HI_LOCAL], "hi")).toBe(HI_LOCAL);
    expect(findVoice([EN, { lang: "hi_IN", name: "x" }], "hi")?.name).toBe("x");
    expect(findVoice([EN], "te")).toBeNull();
  });

  it("Telugu with a Telugu voice (Edge/Android) speaks Telugu", () => {
    const plan = planVoice([HI, TE, EN], "te");
    expect(plan).toMatchObject({ speakLang: "te", voice: TE, langCode: "te-IN", teluguFallback: false });
  });

  it("Telugu without a Telugu voice (Windows Chrome) falls back to Hindi with the note flag", () => {
    const plan = planVoice([HI, EN], "te");
    expect(plan).toMatchObject({ speakLang: "hi", voice: HI, langCode: "hi-IN", teluguFallback: true });
  });

  it("Hindi uses a Hindi voice; with no voices at all the browser default for hi-IN is asked for", () => {
    expect(planVoice([TE, HI], "hi").voice).toBe(HI);
    expect(planVoice([], "hi")).toMatchObject({ voice: null, langCode: "hi-IN", teluguFallback: false, noVoice: true });
  });

  it("ranks Natural/Online/Neural/Google first, then the exact locale, then the language prefix", () => {
    const voices: VoiceLike[] = [
      { lang: "ta-LK", name: "Tamil Sri Lanka" },
      { lang: "ta-IN", name: "Microsoft Valluvar", localService: true },
      { lang: "ta-IN", name: "Microsoft Pallavi Online (Natural) - Tamil (India)" },
      { lang: "ta_LK", name: "Google தமிழ்" },
    ];
    expect(rankVoices(voices, "ta-IN").map((v) => v.name)).toEqual([
      "Microsoft Pallavi Online (Natural) - Tamil (India)",
      "Google தமிழ்",
      "Microsoft Valluvar",
      "Tamil Sri Lanka",
    ]);
    expect(rankVoices([{ lang: "bn-BD", name: "b" }, { lang: "bn-IN", name: "a" }], "bn-IN")[0].name).toBe("a");
  });

  it("every app language asks for its own BCP-47 voice; no voice sets noVoice with a note in that language", () => {
    const BN: VoiceLike = { lang: "bn-IN", name: "Microsoft Tanishaa Online (Natural)" };
    expect(planVoice([HI, BN], "bn")).toMatchObject({ lang: "bn", voice: BN, langCode: "bn-IN", noVoice: false });
    expect(planVoice([HI, EN], "en")).toMatchObject({ lang: "en", voice: EN, noVoice: false });
    for (const { code, bcp47 } of APP_LANGS) {
      const plan = planVoice([], code);
      expect(plan.langCode).toBe(code === "te" ? "hi-IN" : bcp47);
      if (code !== "te") expect(plan.noVoice).toBe(true);
      expect(NO_VOICE_NOTE[code].length).toBeGreaterThan(5);
    }
  });
});

describe("SSR safety and missing speech", () => {
  it("on the server (no window) nothing is supported and nothing throws", async () => {
    expect(browserTtsEnv()).toEqual({ synth: null, Utterance: null });
    expect(ttsSupported()).toBe(false);
    expect(() => cancelSpeech()).not.toThrow();
    await expect(speak("Theek hai?", "hi")).resolves.toEqual({ outcome: "unsupported", plan: null });
  });

  it("missing speechSynthesis → unsupported, text stays on screen (caller's job)", async () => {
    await expect(speak("Theek hai?", "hi", { env: envOf(null) })).resolves.toMatchObject({ outcome: "unsupported" });
    expect(await loadVoices(envOf(null))).toEqual([]);
  });
});

describe("loading voices", () => {
  it("waits for voiceschanged when the list starts empty", async () => {
    const synth = new FakeSynth([]);
    const p = loadVoices(envOf(synth), 1000);
    synth.voices = [TE];
    synth.fireVoicesChanged();
    expect(await p).toEqual([TE]);
    expect(synth.listeners).toHaveLength(0);
  });

  it("gives up after the wait and returns what there is", async () => {
    vi.useFakeTimers();
    const synth = new FakeSynth([]);
    const p = loadVoices(envOf(synth), 1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await p).toEqual([]);
  });
});

describe("speak()", () => {
  it("speaks with the chosen voice and resolves when speaking ends", async () => {
    const synth = new FakeSynth([HI, TE]);
    const res = await speak("Sare na?", "te", { env: envOf(synth) });
    expect(res.outcome).toBe("spoken");
    expect(synth.spoken[0]).toMatchObject({ text: "Sare na?", lang: "te-IN", voice: TE });
  });

  it("Telugu fallback reads the Hindi text when it is given", async () => {
    const synth = new FakeSynth([HI]);
    const res = await speak({ text: "Sare na?", hindiFallback: "Theek hai?" }, "te", { env: envOf(synth) });
    expect(res.plan?.teluguFallback).toBe(true);
    expect(synth.spoken[0]).toMatchObject({ text: "Theek hai?", lang: "hi-IN" });
  });

  it("cancels ongoing speech before new speech; the older call settles as cancelled", async () => {
    const synth = new FakeSynth([HI], "never");
    const first = speak("pehla", "hi", { env: envOf(synth), timeoutMs: 10_000 });
    await Promise.resolve();
    await Promise.resolve();
    synth.mode = "end";
    const second = speak("doosra", "hi", { env: envOf(synth) });
    expect((await first).outcome).toBe("cancelled");
    expect((await second).outcome).toBe("spoken");
    expect(synth.cancels).toBeGreaterThanOrEqual(2);
  });

  it("safety timeout resolves when onend never fires", async () => {
    vi.useFakeTimers();
    const synth = new FakeSynth([HI], "never");
    const p = speak("Theek hai?", "hi", { env: envOf(synth), timeoutMs: 3000 });
    await vi.advanceTimersByTimeAsync(2999);
    let settled = false;
    void p.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((await p).outcome).toBe("timeout");
  });

  it("a speech error resolves (never rejects)", async () => {
    const synth = new FakeSynth([HI], "error");
    await expect(speak("Theek hai?", "hi", { env: envOf(synth) })).resolves.toMatchObject({ outcome: "error" });
  });

  it("a throwing speak() resolves as error", async () => {
    const synth = new FakeSynth([HI]);
    synth.speak = () => {
      throw new Error("boom");
    };
    await expect(speak("Theek hai?", "hi", { env: envOf(synth) })).resolves.toMatchObject({ outcome: "error" });
  });

  it("cancelSpeech() settles the current speak as cancelled", async () => {
    const synth = new FakeSynth([HI], "never");
    const p = speak("Theek hai?", "hi", { env: envOf(synth), timeoutMs: 10_000 });
    await Promise.resolve();
    await Promise.resolve();
    cancelSpeech(envOf(synth));
    expect((await p).outcome).toBe("cancelled");
  });

  it("timeout grows with text length and is capped", () => {
    expect(speechTimeoutMs("a".repeat(10))).toBeLessThan(speechTimeoutMs("a".repeat(100)));
    expect(speechTimeoutMs("a".repeat(10_000))).toBe(30_000);
  });
});

describe("amounts on the phone's own voice", () => {
  it("says lakh and crore the way people do, like ElevenLabs gets them", async () => {
    const synth = new FakeSynth([HI, EN]);
    await speak("Total spend is ₹1,31,000 today.", "en", { env: envOf(synth) });
    expect(synth.spoken[0].text).toBe("Total spend is ₹one lakh thirty-one thousand today.");
  });
});
