// How loud the mic is, and when the speaker has finished. Only used when a clip
// is recorded without the browser's recogniser (Android, see stt.ts), which would
// otherwise do both jobs. The meter is optional: without Web Audio the recording
// still works, it just ends on a tap or at the time limit.

import type { StreamLike } from "./recorder";

/** Quiet for this long after speech = finished. */
export const SILENCE_MS = 1800;
/** A silent mic for this long = stop waiting. */
export const NO_SPEECH_MS = 8000;
/** A recording never runs longer than this. */
export const MAX_RECORD_MS = 30_000;
/** A "haan" is one word: do not wait as long after it, or for it. */
export const ANSWER = { silenceMs: 700, noSpeechMs: 5000, maxMs: 7000 } as const;
/** Below this the mic is as good as silent (a normal voice is about 0.05 and up). */
const SPEECH_MIN = 0.015;
/** Speech must also stand out this much from the background (an engine, a hall). */
const ABOVE_NOISE = 2;
/** The person at the phone is much louder than a TV or someone across the room: below this share of the loudest, it is not them. */
const NEAR_SHARE = 0.15;
/** Readings a level must last (about a third of a second) to count as the loudest: a horn or a slammed door does not. */
const SUSTAIN = 3;

/**
 * Feeds on loudness readings (0..1) with their time and says when to stop.
 * The background level is the quietest the mic has been, creeping up slowly,
 * so a running engine counts as background and not as someone talking.
 */
export class SpeechEnd {
  constructor(
    private readonly silenceMs = SILENCE_MS,
    private readonly noSpeechMs = NO_SPEECH_MS,
  ) {}
  private floor: number | null = null;
  private startedAt: number | null = null;
  private lastVoiceAt: number | null = null;
  /** Last time it was about as loud as the loudest so far, whatever the background is. */
  private lastLoudAt = 0;
  private loudest = 0;
  /** The loudest level that lasted SUSTAIN readings: what the speaker's own voice is measured against. */
  private peak = 0;
  private recent: number[] = [];

  push(level: number, at: number): "go" | "stop" {
    this.startedAt ??= at;
    this.loudest = Math.max(this.loudest, level);
    this.recent = [...this.recent.slice(1 - SUSTAIN), level];
    if (this.recent.length === SUSTAIN) this.peak = Math.max(this.peak, Math.min(...this.recent));
    this.floor = this.floor === null ? level : level < this.floor ? level : this.floor + (level - this.floor) * 0.005;
    const near = Math.max(SPEECH_MIN, this.peak * NEAR_SHARE);
    if (level > near) this.lastLoudAt = at;
    if (level > Math.max(near, this.floor * ABOVE_NOISE)) this.lastVoiceAt = at;
    // Talking from the very first moment looked like background; once it gets quiet it is clear that it was speech.
    else if (this.lastVoiceAt === null && this.loudest > Math.max(SPEECH_MIN, this.floor * ABOVE_NOISE)) this.lastVoiceAt = this.lastLoudAt;
    if (this.lastVoiceAt !== null) return at - this.lastVoiceAt >= this.silenceMs ? "stop" : "go";
    // Over a loud engine a voice may never stand out, so only a really silent mic ends early.
    return this.silent && at - this.startedAt >= this.noSpeechMs ? "stop" : "go";
  }

  /**
   * True when the mic worked but nobody spoke, so the clip need not be sent
   * anywhere. A meter that only ever read 0 proves nothing, so that is false.
   */
  get silent(): boolean {
    return this.loudest > 0 && this.loudest < SPEECH_MIN;
  }
}

/**
 * Loudness guessed from the size of one recorded piece (a quarter of a second): Opus spends
 * almost nothing on silence (about 90 bytes) and a lot on a voice (1,300 to 4,800). Measured on a
 * Samsung S26 Ultra, where the real meter now and then reads 0 for a whole recording.
 */
export function levelOfChunk(bytes: number): number {
  return Math.max(0.001, Math.min(0.3, ((bytes - 400) / 4400) * 0.3));
}

export interface LevelMeter {
  stop(): void;
}

/** Reads the mic's loudness about ten times a second. Null when the browser cannot. */
export type MeterFactory = (stream: StreamLike, onLevel: (level: number, at: number) => void) => LevelMeter | null;

/** One for the whole page: a new one for every recording sometimes stays silent on a phone. */
let shared: AudioContext | null = null;

export const startMeter: MeterFactory = (stream, onLevel) => {
  if (typeof AudioContext === "undefined") return null;
  try {
    shared ??= new AudioContext();
    const ctx = shared;
    void ctx.resume();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    const source = ctx.createMediaStreamSource(stream as unknown as MediaStream);
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const timer = setInterval(() => {
      if (ctx.state !== "running") return;
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += s * s;
      onLevel(Math.sqrt(sum / samples.length), performance.now());
    }, 100);
    return {
      stop() {
        clearInterval(timer);
        source.disconnect();
      },
    };
  } catch {
    return null;
  }
};
