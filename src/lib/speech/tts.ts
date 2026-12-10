// Text-to-speech for the read-back (and later the owner's summary), using the
// browser's built-in speechSynthesis. No key, no network of our own.
//
// Facts this follows (TECH_NOTES §6):
// - Voices load asynchronously: wait for `voiceschanged` before trusting getVoices().
// - Match a voice by `voice.lang` prefix; among those, rank by name quality
//   (Task 19): "Natural"/"Online"/"Neural"/"Google" voices sound human, the old
//   offline ones robotic. Then exact locale (hi-IN), then any India region.
// - Windows Chrome has no Telugu voice; Edge and Android do. For Telugu without a
//   Telugu voice we read the Hindi text with a Hindi voice and say so on screen.
//
// SSR-safe: nothing touches `window` at import time, and every browser object is
// passed in through `TtsEnv` so tests can fake it. Nothing here ever throws; when
// speech is missing the text simply stays on screen.
import { isAppLang, langInfo, type AppLang } from "@/lib/langs";
import { speakable } from "@/lib/voice/speakable";
import type { Lang } from "@/lib/types";

// Minimal shapes of the browser objects we use (real ones fit them).
export interface VoiceLike {
  lang: string;
  name: string;
  default?: boolean;
  localService?: boolean;
}

export interface UtteranceLike {
  text: string;
  lang: string;
  voice: VoiceLike | null;
  rate: number;
  pitch: number;
  volume: number;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
}

export interface SynthLike {
  speaking: boolean;
  pending: boolean;
  getVoices(): VoiceLike[];
  speak(utterance: UtteranceLike): void;
  cancel(): void;
  addEventListener?(type: "voiceschanged", listener: () => void): void;
  removeEventListener?(type: "voiceschanged", listener: () => void): void;
}

export type UtteranceCtor = new (text: string) => UtteranceLike;

export interface TtsEnv {
  synth: SynthLike | null;
  Utterance: UtteranceCtor | null;
}

/** The real browser, read lazily. On the server (or an old browser) both are null. */
export function browserTtsEnv(): TtsEnv {
  if (typeof window === "undefined") return { synth: null, Utterance: null };
  const w = window as unknown as { speechSynthesis?: SynthLike; SpeechSynthesisUtterance?: UtteranceCtor };
  return {
    synth: w.speechSynthesis ?? null,
    Utterance: typeof w.SpeechSynthesisUtterance === "function" ? w.SpeechSynthesisUtterance : null,
  };
}

export function ttsSupported(env: TtsEnv = browserTtsEnv()): boolean {
  return Boolean(env.synth && env.Utterance);
}

// ---------------------------------------------------------------------------
// Voice choice (pure)
// ---------------------------------------------------------------------------

const norm = (code: string) => (code ?? "").toLowerCase().replace(/_/g, "-");
const prefixOf = (code: string) => norm(code).split("-")[0];

/**
 * Names of the good-sounding voices: Edge's "Microsoft … Online (Natural)",
 * Chrome's "Google हिन्दी", Android/macOS neural voices. The older offline
 * Windows voices (e.g. "Microsoft Kalpana") sound robotic, so these come first.
 */
const NATURAL_NAME = /natural|online|neural|google|premium|enhanced/i;

/** Higher is better: natural name, then exact locale (hi-IN), then any India region, local, default. */
export function voiceScore(v: VoiceLike, bcp47: string): number {
  const lang = norm(v.lang);
  return (
    (NATURAL_NAME.test(v.name ?? "") ? 16 : 0) +
    (lang === norm(bcp47) ? 8 : 0) +
    (lang.endsWith("-in") ? 4 : 0) +
    (v.localService ? 2 : 0) +
    (v.default ? 1 : 0)
  );
}

/** Voices for `bcp47`'s language (matched by prefix), best first. */
export function rankVoices(voices: readonly VoiceLike[], bcp47: string): VoiceLike[] {
  const prefix = prefixOf(bcp47);
  return voices
    .filter((v) => prefixOf(v.lang) === prefix)
    .map((v, i) => ({ v, i, s: voiceScore(v, bcp47) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.v);
}

/** Best voice whose lang starts with `prefix` ("hi", or a full tag like "hi-IN"). */
export function findVoice(voices: readonly VoiceLike[], prefix: string): VoiceLike | null {
  const tag = prefix.includes("-") || prefix.includes("_") ? prefix : `${prefix}-IN`;
  return rankVoices(voices, tag)[0] ?? null;
}

export interface VoicePlan {
  /** Language the voice speaks (one of the ten). */
  lang: AppLang;
  /** Legacy dialogue language (Task 08 builds its lines in "hi" or "te"). */
  speakLang: "hi" | "te";
  /** Chosen voice, or null to let the browser use its default for `langCode`. */
  voice: VoiceLike | null;
  /** BCP-47 code set on the utterance. */
  langCode: string;
  /** True when Telugu was wanted but no Telugu voice exists, so Hindi is used. */
  teluguFallback: boolean;
  /** True when this device has no voice at all for the language (show NO_VOICE_NOTE). */
  noVoice: boolean;
}

const toAppLang = (lang: Lang | AppLang): AppLang => (isAppLang(lang) ? lang : "hi");

/**
 * The best installed voice for `lang`. Telugu with no Telugu voice reads the
 * Hindi text with a Hindi voice (Task 07 behaviour, `teluguFallback`). Any
 * other language with no voice keeps its BCP-47 code (the browser may still
 * manage) and sets `noVoice` so the screen can say so.
 */
export function planVoice(voices: readonly VoiceLike[], lang: Lang | AppLang): VoicePlan {
  const want = toAppLang(lang);
  const bcp47 = langInfo(want).bcp47;
  const best = rankVoices(voices, bcp47)[0] ?? null;
  const legacy = want === "te" ? "te" : "hi";
  if (best) return { lang: want, speakLang: legacy, voice: best, langCode: best.lang || bcp47, teluguFallback: false, noVoice: false };
  if (want === "te") {
    const hi = rankVoices(voices, "hi-IN")[0] ?? null;
    return { lang: "hi", speakLang: "hi", voice: hi, langCode: hi?.lang || "hi-IN", teluguFallback: true, noVoice: false };
  }
  return { lang: want, speakLang: legacy, voice: null, langCode: bcp47, teluguFallback: false, noVoice: true };
}

/** Shown (in the chosen language) when the device has no voice for it. */
export const NO_VOICE_NOTE: Record<AppLang, string> = {
  hi: "इस फ़ोन में हिंदी आवाज़ नहीं है, कृपया लिखा हुआ पढ़िए",
  bn: "এই ফোনে বাংলা ভয়েস নেই, লেখাটা পড়ে নিন",
  mr: "या फोनमध्ये मराठी आवाज नाही, कृपया लिहिलेले वाचा",
  te: "ఈ ఫోన్‌లో తెలుగు వాయిస్ లేదు, రాసింది చదవండి",
  ta: "இந்த போனில் தமிழ் குரல் இல்லை, எழுத்தைப் படியுங்கள்",
  gu: "આ ફોનમાં ગુજરાતી અવાજ નથી, કૃપા કરીને લખાણ વાંચો",
  ur: "اس فون میں اردو آواز نہیں ہے، براہ کرم لکھا ہوا پڑھیں",
  kn: "ಈ ಫೋನ್‌ನಲ್ಲಿ ಕನ್ನಡ ಧ್ವನಿ ಇಲ್ಲ, ದಯವಿಟ್ಟು ಬರಹ ಓದಿ",
  ml: "ഈ ഫോണിൽ മലയാളം ശബ്ദമില്ല, എഴുതിയത് വായിക്കൂ",
  en: "No English voice on this device; please read the text",
};

/** Bilingual note shown when Telugu is read in Hindi. */
export const TELUGU_FALLBACK_NOTE = {
  en: "Telugu voice not on this device, reading in Hindi",
  hi: "इस फ़ोन/ब्राउज़र में तेलुगु आवाज़ नहीं है, हिंदी में पढ़ रहे हैं",
  te: "ఈ పరికరంలో తెలుగు వాయిస్ లేదు, హిందీలో చదువుతున్నాం",
} as const;

/** Bilingual note shown when the browser cannot speak at all. */
export const NO_TTS_NOTE = {
  en: "This browser cannot speak; please read the text",
  hi: "यह ब्राउज़र बोल नहीं सकता, कृपया लिखा हुआ पढ़िए",
} as const;

/**
 * How long to wait for `onend` before giving up. Some browsers never fire it
 * (Chrome is known to drop long utterances), and the confirm listening waits on it.
 * Roughly 90 ms per character at normal rate plus a start-up allowance, capped.
 */
export function speechTimeoutMs(text: string): number {
  return Math.min(30_000, 2_500 + text.length * 90);
}

// ---------------------------------------------------------------------------
// Voices load asynchronously
// ---------------------------------------------------------------------------

/** How long to wait for `voiceschanged` when getVoices() is still empty. */
export const VOICES_WAIT_MS = 1_500;

/** Resolves with the voice list, waiting briefly for `voiceschanged` if it is empty. Never rejects. */
export function loadVoices(env: TtsEnv = browserTtsEnv(), waitMs = VOICES_WAIT_MS): Promise<VoiceLike[]> {
  const synth = env.synth;
  if (!synth) return Promise.resolve([]);
  const read = () => {
    try {
      return synth.getVoices() ?? [];
    } catch {
      return [];
    }
  };
  const now = read();
  if (now.length || !synth.addEventListener) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      synth.removeEventListener?.("voiceschanged", done);
      resolve(read());
    };
    const timer = setTimeout(done, waitMs);
    synth.addEventListener?.("voiceschanged", done);
  });
}

// ---------------------------------------------------------------------------
// Speaking
// ---------------------------------------------------------------------------

export type SpeakOutcome = "spoken" | "error" | "timeout" | "unsupported" | "cancelled";

export interface SpeakResult {
  outcome: SpeakOutcome;
  /** Who spoke: the browser voice (default) or ElevenLabs via /api/tts (see natural.ts). */
  provider?: "browser" | "elevenlabs";
  /** The plan used (null when speech is unsupported). */
  plan: VoicePlan | null;
}

export interface SpeakText {
  /** Text in the chosen language. */
  text: string;
  /** Hindi text to read instead when Telugu was asked but no Telugu voice exists. */
  hindiFallback?: string;
}

/** Bumped on every speak/cancel so an older speak() settles as `cancelled`. */
let generation = 0;
let settleCurrent: ((outcome: SpeakOutcome) => void) | null = null;
/** Extra stoppers (natural.ts registers its <audio> player), run by cancelSpeech. */
const cancelHooks = new Set<() => void>();

/** Lets another player (ElevenLabs audio) stop whenever cancelSpeech() is called. Returns an unregister function. */
export function onCancelSpeech(hook: () => void): () => void {
  cancelHooks.add(hook);
  return () => cancelHooks.delete(hook);
}

/** Old screens pass Lang "en" with the Hindi read-back: Devanagari text needs a Hindi voice. */
const DEVANAGARI = /[ऀ-ॿ]/;

/** Stops whatever is being said now. Safe to call when nothing is speaking or speech is missing. */
export function cancelSpeech(env: TtsEnv = browserTtsEnv()): void {
  generation += 1;
  settleCurrent?.("cancelled");
  settleCurrent = null;
  for (const hook of [...cancelHooks]) {
    try {
      hook();
    } catch {
      // A stopper must never break cancel.
    }
  }
  try {
    env.synth?.cancel();
  } catch {
    // Nothing to cancel.
  }
}

export interface SpeakOptions {
  env?: TtsEnv;
  /** Speech rate; slightly slower than normal so amounts are easy to follow. */
  rate?: number;
  /** Override the onend safety timeout (tests). */
  timeoutMs?: number;
  /** Override the voiceschanged wait (tests). */
  voicesWaitMs?: number;
}

/**
 * Speaks `what` in `lang` and resolves when speaking has ended (or failed, timed
 * out, or was cancelled by a newer speak/cancel). Never rejects, never throws.
 * Any speech already playing is cancelled first.
 */
export async function speak(what: SpeakText | string, lang: Lang | AppLang, options: SpeakOptions = {}): Promise<SpeakResult> {
  const env = options.env ?? browserTtsEnv();
  const input: SpeakText = typeof what === "string" ? { text: what } : what;
  cancelSpeech(env);
  const mine = generation;
  if (!ttsSupported(env) || !input.text.trim()) return { outcome: "unsupported", plan: null };

  const voices = await loadVoices(env, options.voicesWaitMs ?? VOICES_WAIT_MS);
  // A newer speak() or cancel() happened while voices were loading.
  if (mine !== generation) return { outcome: "cancelled", plan: null };

  const plan = planVoice(voices, lang === "en" && DEVANAGARI.test(input.text) ? "hi" : lang);
  const hindi = plan.teluguFallback && input.hindiFallback;
  // Amounts said the way people say them ("one lakh thirty-one thousand"), as ElevenLabs gets them.
  const text = speakable(hindi ? input.hindiFallback! : input.text, hindi ? "hi" : (lang as AppLang));

  return new Promise<SpeakResult>((resolve) => {
    let settled = false;
    const finish = (outcome: SpeakOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (settleCurrent === finish) settleCurrent = null;
      resolve({ outcome, plan, provider: "browser" });
    };
    const timer = setTimeout(() => finish("timeout"), options.timeoutMs ?? speechTimeoutMs(text));
    settleCurrent = finish;
    try {
      const Utterance = env.Utterance as UtteranceCtor;
      const u = new Utterance(text);
      u.lang = plan.langCode;
      if (plan.voice) u.voice = plan.voice;
      u.rate = options.rate ?? 0.95;
      u.pitch = 1;
      u.volume = 1;
      u.onend = () => finish("spoken");
      // Chrome reports "interrupted"/"canceled" when we cancel on purpose.
      u.onerror = (event) =>
        finish(event?.error === "interrupted" || event?.error === "canceled" ? "cancelled" : "error");
      env.synth?.speak(u);
    } catch {
      finish("error");
    }
  });
}

// ---------------------------------------------------------------------------
// Saved chime: a short two-note beep made with WebAudio (no audio file needed)
// ---------------------------------------------------------------------------

interface AudioContextLike {
  currentTime: number;
  destination: unknown;
  state?: string;
  createOscillator(): {
    type: string;
    frequency: { setValueAtTime(v: number, t: number): void };
    connect(node: unknown): void;
    start(t: number): void;
    stop(t: number): void;
  };
  createGain(): {
    gain: { setValueAtTime(v: number, t: number): void; exponentialRampToValueAtTime(v: number, t: number): void };
    connect(node: unknown): void;
  };
  resume?(): Promise<void>;
  close?(): Promise<void>;
}

/** Plays a short rising "ding-ding" (about 0.35 s). Silently does nothing without WebAudio. */
export function playChime(): void {
  if (typeof window === "undefined") return;
  const w = window as unknown as { AudioContext?: new () => AudioContextLike; webkitAudioContext?: new () => AudioContextLike };
  const Ctx = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctx) return;
  try {
    const ctx = new Ctx();
    void ctx.resume?.();
    const notes: Array<[number, number]> = [
      [880, 0],
      [1320, 0.14],
    ];
    for (const [freq, at] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime + at;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    }
    setTimeout(() => void ctx.close?.(), 600);
  } catch {
    // No sound is fine; the screen shows "Saved".
  }
}
