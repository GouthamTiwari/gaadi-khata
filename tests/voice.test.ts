// Spoken text in the ten app languages (Task 19): native script, plates read
// character by character, amounts as the voice should say them.
import { describe, expect, it } from "vitest";
import { APP_LANGS, type AppLang } from "@/lib/langs";
import type { ParsedEntry } from "@/lib/types";
import {
  MAX_TTS_CHARS,
  QUESTION_KINDS,
  chunkSpeech,
  questionSpeech,
  readbackSpeech,
  speakPlate,
  spokenAmount,
  summarySpeech,
} from "@/lib/voice";

function entry(over: Partial<ParsedEntry> & Pick<ParsedEntry, "category" | "amount_inr">): ParsedEntry {
  return { quantity: null, unit: null, place: null, vehicle: null, payment_mode: "unknown", counterparty: null, ...over };
}

/** Unicode block of each language's script. */
const SCRIPT: Record<Exclude<AppLang, "en">, RegExp> = {
  hi: /[ऀ-ॿ]/,
  mr: /[ऀ-ॿ]/,
  bn: /[ঀ-৿]/,
  te: /[ఀ-౿]/,
  ta: /[஀-௿]/,
  gu: /[઀-૿]/,
  ur: /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/,
  kn: /[ಀ-೿]/,
  ml: /[ഀ-ൿ]/,
};

/** Every letter is in the language's script (digits, punctuation, ZWJ/ZWNJ and `allow` excepted). */
function expectNativeScript(text: string, lang: AppLang, allow: RegExp = /$^/) {
  expect(text.trim().length).toBeGreaterThan(0);
  if (lang === "en") return expect(text).toMatch(/^[\x20-\x7E]+$/);
  const letters = [...text.replace(allow, "")].filter((ch) => /\p{L}|\p{M}/u.test(ch));
  const foreign = letters.filter((ch) => !SCRIPT[lang].test(ch));
  expect(foreign.join(""), `${lang}: ${text}`).toBe("");
}

const OTHER_LANGS = APP_LANGS.map((l) => l.code).filter((c) => c !== "en");
const DIESEL = entry({ category: "diesel", amount_inr: 11400, payment_mode: "upi", place: "Nagpur" });

describe("read-back in every language", () => {
  it("is written only in the language's own script", () => {
    for (const { code } of APP_LANGS) {
      expectNativeScript(readbackSpeech([DIESEL], code), code);
      expectNativeScript(readbackSpeech([DIESEL, entry({ category: "toll", amount_inr: 850, payment_mode: "fastag" })], code), code);
    }
  });

  it("says amounts as words in Hindi/Telugu and Indian-grouped digits + rupee word elsewhere", () => {
    expect(readbackSpeech([DIESEL], "hi")).toBe("डीज़ल, ग्यारह हज़ार चार सौ रुपये, यूपीआई, नागपुर। ठीक है?");
    expect(readbackSpeech([DIESEL], "te")).toBe("డీజిల్, పదకొండు వేల నాలుగు వందల రూపాయలు, యూపీఐ, నాగపూర్. సరేనా?");
    expect(readbackSpeech([DIESEL], "bn")).toBe("ডিজেল, 11,400 টাকা, ইউপিআই, নাগপুর। ঠিক আছে?");
    expect(readbackSpeech([DIESEL], "ur")).toBe("ڈیزل، 11,400 روپے، یو پی آئی، ناگپور۔ ٹھیک ہے؟");
    expect(readbackSpeech([DIESEL], "en")).toBe("Diesel, 11,400 rupees, UPI, Nagpur. Is that right?");
    expect(spokenAmount(150000, "ml")).toBe("1,50,000 രൂപ");
    expect(spokenAmount(150000, "hi")).toBe("डेढ़ लाख रुपये");
  });

  it("no entries → nothing to say", () => {
    for (const { code } of APP_LANGS) expect(readbackSpeech([], code)).toBe("");
  });
});

describe("vehicle numbers", () => {
  it("are spelled letter by letter and digit by digit, never as a big number", () => {
    expect(speakPlate("TS08 UA 4521", "hi")).toBe("टी एस, शून्य आठ, यू ए, चार पाँच दो एक");
    expect(speakPlate("TS08 UA 4521", "en")).toBe("T S, zero eight, U A, four five two one");
    expect(speakPlate("TS08 UA 4521", "te")).toBe("టీ ఎస్, సున్నా ఎనిమిది, యూ ఏ, నాలుగు ఐదు రెండు ఒకటి");
    for (const { code } of APP_LANGS) {
      const said = speakPlate("AP39 TB 7788", code);
      expect(said).not.toMatch(/\d/);
      expect(said).not.toMatch(/thousand|हज़ार|వేల|ஆயிரம்|হাজার|हजार|હજાર|ہزار|ಸಾವಿರ|ആയിരം/i);
      // Tamil keeps Latin capitals (its script writes B/P and D/T alike); the rest are native.
      expectNativeScript(said, code, code === "ta" ? /[A-Z]/g : undefined);
    }
  });
});

describe("dialogue questions", () => {
  const vars = {
    category: "diesel" as const,
    amount: 11400,
    amounts: [12000, 12500],
    when: "yesterday",
    field: "vehicle" as const,
    entry: entry({ category: "diesel", amount_inr: 11400, vehicle: "TS08UA4521" }),
  };

  it("every kind exists in every language, in that language's script", () => {
    for (const { code } of APP_LANGS) {
      for (const kind of QUESTION_KINDS) {
        expectNativeScript(questionSpeech(kind, code, vars), code, code === "ta" ? /[A-Z]/g : undefined);
      }
    }
  });

  it("asks naturally (spot checks)", () => {
    expect(questionSpeech("missing_amount", "hi", vars)).toBe("डीज़ल के कितने पैसे दिए?");
    expect(questionSpeech("two_amounts", "hi", vars)).toBe("बारह हज़ार या साढ़े बारह हज़ार?");
    expect(questionSpeech("missing_amount", "en", vars)).toBe("How much did you pay for diesel?");
    expect(questionSpeech("uncertain_field", "hi", vars)).toContain("चार पाँच दो एक");
    expect(questionSpeech("saved", "ta", vars)).toBe("சேமிக்கப்பட்டது.");
  });

  it("different languages really differ", () => {
    const said = new Set(OTHER_LANGS.map((l) => questionSpeech("personal_or_trip", l, vars)));
    expect(said.size).toBe(OTHER_LANGS.length);
  });
});

describe("summary speech", () => {
  it("is native script in every language and spells the truck number", () => {
    const input = {
      trucks: [{ id: 1, plate: "TS08 UA 4521" }],
      entries: [{ id: 1, truck_id: 1, category: "diesel" as const, amount_inr: 11400, status: "confirmed" as const }],
      flaggedEntryIds: [],
    };
    for (const { code } of APP_LANGS) {
      const said = summarySpeech(input, code);
      expectNativeScript(said, code);
      expect(said).not.toMatch(/4521/);
    }
  });
});

describe("chunkSpeech", () => {
  it("keeps short text whole and splits long text at sentence ends under the limit", () => {
    expect(chunkSpeech("  ठीक   है? ")).toEqual(["ठीक है?"]);
    expect(chunkSpeech("")).toEqual([]);
    const long = Array.from({ length: 30 }, (_, i) => `वाक्य संख्या ${i} यहाँ है।`).join(" ");
    const parts = chunkSpeech(long);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(MAX_TTS_CHARS);
    expect(parts.join(" ")).toBe(long);
  });
});
