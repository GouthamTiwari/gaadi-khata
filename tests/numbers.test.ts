import { describe, expect, it } from "vitest";
import {
  amountToHindiWords, amountToTeluguWords, ENGLISH_NUMBERS, HINDI_NUMBERS, NUMBER_KEY_CLASHES, parseNumber,
  parseNumbers, TELUGU_NUMBERS,
} from "@/lib/parser/numbers";

describe("digits", () => {
  it.each([
    ["1,50,000", 150000], ["11,400", 11400], ["45,000", 45000], ["1,200,000", 1200000],
    ["11.4k", 11400], ["18k", 18000], ["11.4 k", 11400], ["1.2 lakh", 120000], ["2.5 lakh", 250000],
    ["₹620", 620], ["Rs. 450", 450], ["500/-", 500], ["11 hazaar 400", 11400],
  ])("%s → %d", (text, value) => {
    expect(parseNumber(text)).toBe(value);
  });

  it("splits numbers that are not a valid digit grouping", () => {
    expect(parseNumbers("1500,1200")).toEqual([1500, 1200]);
    expect(parseNumbers("chai pani 60, khana 220")).toEqual([60, 220]);
  });
});

describe("Hindi number words", () => {
  it.each([
    ["gyarah hazaar chaar sau", 11400], ["gyara hajar char so", 11400], ["saadhe baarah hazaar", 12500],
    ["dedh lakh", 150000], ["paune do sau", 175], ["sava do sau", 225], ["paune teen hazaar", 2750],
    ["dhai hazaar", 2500], ["saadhe teen sau", 350], ["saadhe gyarah hazaar", 11500], ["char sau pachaas", 450],
    ["chaar sau pachas", 450], ["do lakh pachaas hazaar", 250000], ["ek sau bees", 120], ["sava sau", 125],
    ["dedh sau", 150], ["sau", 100], ["hazaar", 1000], ["ek crore", 10000000], ["saadhe baarah lakh", 1250000],
  ])("%s → %d", (text, value) => {
    expect(parseNumber(text)).toBe(value);
  });

  it("spot checks the 1–99 table: 37, 68, 99", () => {
    expect(parseNumber("saintees rupaye")).toBe(37);
    expect(parseNumber("adsath rupaye")).toBe(68);
    expect(parseNumber("ninyaanve rupaye")).toBe(99);
    expect(parseNumber("pachchees hazaar")).toBe(25000);
  });

  it("knows every Hindi number 1–99 in every listed spelling", () => {
    for (let n = 1; n <= 99; n++) {
      expect(HINDI_NUMBERS[n], `missing ${n}`).toBeDefined();
      for (const word of HINDI_NUMBERS[n]) {
        expect(parseNumber(`${word} rupaye`), word).toBe(n);
        expect(parseNumber(`${word} hazaar`), `${word} hazaar`).toBe(n * 1000);
      }
    }
  });

  it("reads words that are also everyday words only next to a number cue", () => {
    expect(parseNumber("kar do")).toBeNull(); // "do" = do it
    expect(parseNumber("ek chai")).toBeNull(); // "ek" = a
    expect(parseNumber("do sau")).toBe(200);
    expect(parseNumber("sath rupaye")).toBe(60);
  });

  it("reads Devanagari words and digits", () => {
    expect(parseNumber("ग्यारह हज़ार चार सौ")).toBe(11400);
    expect(parseNumber("साढ़े बारह हज़ार")).toBe(12500);
    expect(parseNumber("डेढ़ लाख")).toBe(150000);
    expect(parseNumber("११४००")).toBe(11400);
  });
});

describe("Telugu number words", () => {
  it.each([
    ["veyyi", 1000], ["aidu vandalu", 500], ["rendu velu", 2000], ["iravai aidu", 25], ["oka laksha", 100000],
    ["padi velu", 10000], ["aidu vandala yabhai", 550], ["pannendu vela aidu vandalu", 12500], ["mudu vandalu", 300],
    ["ఐదు వందలు", 500], ["వెయ్యి", 1000],
  ])("%s → %d", (text, value) => {
    expect(parseNumber(text)).toBe(value);
  });

  it("knows Telugu 1–19 and the tens", () => {
    for (const [n, words] of Object.entries(TELUGU_NUMBERS)) {
      for (const word of words) expect(parseNumber(`${word} rupayalu`), word).toBe(Number(n));
    }
  });
});

describe("English number words", () => {
  it.each([
    ["two thousand five hundred", 2500], ["two thousand and five hundred", 2500], ["one hundred and twenty", 120],
    ["twenty five thousand", 25000], ["one thousand two hundred fifty", 1250], ["one lakh twenty thousand", 120000],
  ])("%s → %d", (text, value) => {
    expect(parseNumber(text)).toBe(value);
  });

  it("knows 1–19 and the tens", () => {
    for (const [n, words] of Object.entries(ENGLISH_NUMBERS)) {
      for (const word of words) expect(parseNumber(`${word} rupees`), word).toBe(Number(n));
    }
  });
});

describe("tables", () => {
  it("no spelling is claimed by two different numbers", () => {
    expect(NUMBER_KEY_CLASHES).toEqual([]);
  });
});

describe("amounts back to words", () => {
  it.each([
    [11400, "gyarah hazaar chaar sau"], [12000, "baarah hazaar"], [12500, "saadhe baarah hazaar"],
    [150000, "dedh lakh"], [2500, "dhai hazaar"], [350, "saadhe teen sau"], [500, "paanch sau"], [1250, "ek hazaar do sau pachaas"],
  ])("Hindi %d → %s", (n, words) => {
    expect(amountToHindiWords(n)).toBe(words);
  });

  it.each([
    [500, "aidu vandalu"], [1000, "veyyi"], [12000, "pannendu velu"], [12500, "pannendu vela aidu vandalu"],
    [25, "iravai aidu"], [100000, "oka laksha"],
  ])("Telugu %d → %s", (n, words) => {
    expect(amountToTeluguWords(n)).toBe(words);
  });

  it("every spoken amount parses back to itself (Hindi and Telugu)", () => {
    const samples = [...Array.from({ length: 2000 }, (_, k) => 1 + k * 53), 100000, 150000, 1250000, 10000000, 99999];
    for (const n of samples) {
      expect(parseNumber(`${amountToHindiWords(n)} rupaye`), amountToHindiWords(n)).toBe(n);
      expect(parseNumber(`${amountToTeluguWords(n)} rupayalu`), amountToTeluguWords(n)).toBe(n);
    }
  });
});

describe("Telugu script tens (ై written as one letter, split by NFD)", () => {
  it.each([
    ["యాభై", 50], ["ఇరవై", 20], ["ముప్పై", 30], ["నలభై", 40], ["తొంభై", 90],
    ["మూడు వందల యాభై", 350], ["రెండు వందల ఇరవై ఐదు", 225],
  ])("%s → %d", (text, value) => {
    expect(parseNumber(text)).toBe(value);
  });

  it("reads a spoken Telugu toll in full", async () => {
    const { parse } = await import("@/lib/parser");
    const r = parse("టోల్ మూడు వందల యాభై", "te");
    expect(r.entries[0]).toMatchObject({ category: "toll", amount_inr: 350 });
  });
});
