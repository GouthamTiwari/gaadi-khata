import { describe, expect, it } from "vitest";
import { APP_LANGS } from "@/lib/langs";
import { FIXED_LINES, fixedLineSpeech, type FixedLineKey } from "@/lib/voice/lines";
import { spokenLine, idleReason } from "@/components/driver/speech";
import { INITIAL_STATE, step, type DialogueContext } from "@/lib/dialogue";
import { parse } from "@/lib/parser";

const keys = Object.keys(FIXED_LINES) as FixedLineKey[];

describe("fixed dialogue lines in ten languages", () => {
  it.each(keys)("%s exists, non-empty, in every language", (key) => {
    for (const { code } of APP_LANGS) expect(fixedLineSpeech(key, code).trim()).not.toBe("");
  });

  it("Indian-language lines are in their own script, not romanised", () => {
    for (const key of keys) {
      for (const { code } of APP_LANGS) {
        if (code === "en") continue;
        expect(FIXED_LINES[key][code], `${key}/${code}`).not.toMatch(/[A-Za-z]{3,}/);
      }
    }
  });
});

describe("driver screen speaks fixed lines natively", () => {
  const ctx = { lang: "hi", speakLang: "hi", tripOpen: true, now: Date.now() } as unknown as DialogueContext;

  it("noise typed as text is said in Devanagari", () => {
    const before = INITIAL_STATE;
    const event = { type: "utterance", text: "hmm aaa ha", result: parse("hmm aaa ha", "hi"), audio: null } as const;
    const { state } = step(before, event as never, ctx);
    const line = spokenLine(state, "hi", idleReason(before, event as never));
    expect(line).toMatch(/[ऀ-ॿ]/);
    expect(line).not.toMatch(/Awaaz/);
  });

  it("a keyed idle line uses the ten-language table", () => {
    const state = { phase: "idle", message: { text: "Aisi koi entry nahi mili.", key: "notFound" } } as never;
    expect(spokenLine(state, "ta")).toBe(FIXED_LINES.notFound.ta);
  });
});
