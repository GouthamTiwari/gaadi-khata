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
/** Below this the mic is as good as silent (a normal voice is about 0.05 and up). */
const SPEECH_MIN = 0.015;
/** Speech must also stand out this much from the background (an engine, a hall). */
const ABOVE_NOISE = 2;

/**
 * Feeds on loudness readings (0..1) with their time and says when to stop.
 * The background level is the quietest the mic has been, creeping up slowly,
 * so a running engine counts as background and not as someone talking.
 */
export class SpeechEnd {
  private floor: number | null = null;
  private startedAt: number | null = null;
  private lastVoiceAt: number | null = null;
  private loudest = 0;

  push(level: number, at: number): "go" | "stop" {
    this.startedAt ??= at;
    this.loudest = Math.max(this.loudest, level);
    this.floor = this.floor === null ? level : level < this.floor ? level : this.floor + (level - this.floor) * 0.005;
    if (level > Math.max(SPEECH_MIN, this.floor * ABOVE_NOISE)) this.lastVoiceAt = at;
    if (this.lastVoiceAt !== null) return at - this.lastVoiceAt >= SILENCE_MS ? "stop" : "go";
    // Over a loud engine a voice may never stand out, so only a really silent mic ends early.
    return this.silent && at - this.startedAt >= NO_SPEECH_MS ? "stop" : "go";
  }

  /**
   * True when the mic worked but nobody spoke, so the clip need not be sent
   * anywhere. A meter that only ever read 0 proves nothing, so that is false.
   */
  get silent(): boolean {
    return this.loudest > 0 && this.loudest < SPEECH_MIN;
  }
}

export interface LevelMeter {
  stop(): void;
}

/** Reads the mic's loudness about ten times a second. Null when the browser cannot. */
export type MeterFactory = (stream: StreamLike, onLevel: (level: number, at: number) => void) => LevelMeter | null;

export const startMeter: MeterFactory = (stream, onLevel) => {
  if (typeof AudioContext === "undefined") return null;
  try {
    const ctx = new AudioContext();
    void ctx.resume();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream as unknown as MediaStream).connect(analyser);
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
        void ctx.close().catch(() => {});
      },
    };
  } catch {
    return null;
  }
};
