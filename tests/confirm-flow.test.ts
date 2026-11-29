// The rules that keep "never save without a yes" true in the read-back step.
import { describe, expect, it } from "vitest";
import { canSaveReview, canStopEarly, decideReply, finalReplyText, replyText } from "@/lib/confirm-flow";

const heard = (finalText: string, interimText = "") => ({ finalText, interimText });

describe("decideReply: judged on the whole reply", () => {
  it("clear yes / no", () => {
    expect(decideReply("haan", "hi")).toBe("yes");
    expect(decideReply("theek hai", "hi")).toBe("yes");
    expect(decideReply("sari", "te")).toBe("yes");
    expect(decideReply("avunu", "te")).toBe("yes");
    expect(decideReply("nahi", "hi")).toBe("no");
    expect(decideReply("kaadu", "te")).toBe("no");
  });

  it("refusals that start with a yes-word are NOT a yes", () => {
    for (const [text, lang] of [
      ["sari kaadu", "te"],
      ["theek nahi hai", "hi"],
      ["sahi nahi hai", "hi"],
      ["avunu kaadu", "te"],
      ["haan nahi nahi", "hi"],
    ] as const) {
      expect(decideReply(text, lang), text).not.toBe("yes");
    }
  });

  it("a new spend instead of yes/no is other", () => {
    expect(decideReply("toll 400 cash diya", "hi")).toBe("other");
  });
});

describe("canStopEarly: only on settled text", () => {
  it('interim "sari" → keep listening', () => {
    expect(canStopEarly(heard("", "sari"), "te")).toBe(false);
    expect(canStopEarly(heard("", "haan"), "hi")).toBe(false);
  });

  it("settled yes followed by words still being guessed → keep listening", () => {
    expect(canStopEarly(heard("sari", "kaadu"), "te")).toBe(false);
  });

  it('settled "sari kaadu" / "theek nahi hai" / "avunu kaadu" → keep listening (not a clear yes/no)', () => {
    expect(canStopEarly(heard("sari kaadu"), "te")).toBe(false);
    expect(canStopEarly(heard("theek nahi hai"), "hi")).toBe(false);
    expect(canStopEarly(heard("avunu kaadu"), "te")).toBe(false);
  });

  it('settled "haan" → may stop (yes); settled "nahi" → may stop (no)', () => {
    expect(canStopEarly(heard("haan"), "hi")).toBe(true);
    expect(decideReply("haan", "hi")).toBe("yes");
    expect(canStopEarly(heard("nahi"), "hi")).toBe(true);
    expect(decideReply("nahi", "hi")).toBe("no");
  });

  it("nothing heard → keep listening", () => {
    expect(canStopEarly(heard("", ""), "hi")).toBe(false);
  });
});

describe("finalReplyText: the longest text heard wins", () => {
  it('stop mid-sentence: transcript "sari" but heard "sari kaadu" → judged as "sari kaadu" (not yes)', () => {
    const text = finalReplyText("sari", replyText(heard("sari", "kaadu")));
    expect(text).toBe("sari kaadu");
    expect(decideReply(text, "te")).not.toBe("yes");
  });

  it("normal case keeps the transcript", () => {
    expect(finalReplyText("haan ji", "haan")).toBe("haan ji");
    expect(finalReplyText("haan", "")).toBe("haan");
  });
});

describe("canSaveReview: ✓ saves only the review on screen", () => {
  it("the current review can be saved", () => {
    expect(canSaveReview({ id: 3, step: "waiting" }, 3)).toBe(true);
    expect(canSaveReview({ id: 3, step: "listening" }, 3)).toBe(true);
  });

  it("a stale review id (replaced by a newer utterance) is dropped", () => {
    expect(canSaveReview({ id: 4, step: "waiting" }, 3)).toBe(false);
    expect(canSaveReview(null, 3)).toBe(false);
  });

  it("no second save while one is running", () => {
    expect(canSaveReview({ id: 3, step: "saving" }, 3)).toBe(false);
  });
});
