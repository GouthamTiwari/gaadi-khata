// Read-back text: what the app says before saving. It must say exactly what the
// cards show (category, amount, payment, place), in the driver's language.
import { describe, expect, it } from "vitest";
import { amountToHindiWords, amountToTeluguWords, parse, parseNumber } from "@/lib/parser";
import {
  CONFIRM_QUESTION,
  amountPhrase,
  buildReadback,
  buildReask,
  entryPhrase,
  paymentWord,
  readbackLang,
} from "@/lib/readback";
import { PAYMENT_MODES, type ParsedEntry } from "@/lib/types";

function entry(over: Partial<ParsedEntry> & Pick<ParsedEntry, "category" | "amount_inr">): ParsedEntry {
  return { quantity: null, unit: null, place: null, vehicle: null, payment_mode: "unknown", counterparty: null, ...over };
}

const PC001 = "Nagpur cross kiya, 120 litre diesel bhara 11,400 diya UPI se";

describe("amount words", () => {
  it('11400 → "gyarah hazaar chaar sau"', () => {
    expect(amountPhrase(11400, "hi")).toBe("gyarah hazaar chaar sau rupaye");
    expect(buildReadback([entry({ category: "diesel", amount_inr: 11400 })], "hi")).toContain("gyarah hazaar chaar sau");
  });

  it('12500 → "saadhe baarah hazaar" (Hindi) and "pannendu vela aidu vandalu" (Telugu)', () => {
    expect(amountPhrase(12500, "hi")).toBe("saadhe baarah hazaar rupaye");
    expect(amountPhrase(12500, "te")).toBe("pannendu vela aidu vandalu rupayalu");
  });

  it("uses the parser's own number words, so the parser understands what the app says", () => {
    for (const n of [60, 220, 850, 1500, 11400, 12500, 20001, 150000]) {
      expect(amountPhrase(n, "hi")).toBe(`${amountToHindiWords(n)} rupaye`);
      expect(amountPhrase(n, "te")).toBe(`${amountToTeluguWords(n)} rupayalu`);
      // As spoken in the read-back ("... rupaye"): words like "saath" (60) need the currency cue.
      expect(parseNumber(amountPhrase(n, "hi"))).toBe(n);
      expect(parseNumber(amountPhrase(n, "te"))).toBe(n);
    }
  });
});

describe("one entry", () => {
  it("pc001 reads back exactly as PROJECT_CONTEXT §3 step 5", () => {
    const result = parse(PC001, "hi");
    expect(buildReadback(result.entries, "hi")).toBe("Diesel, gyarah hazaar chaar sau rupaye, UPI, Nagpur. Theek hai?");
  });

  it("pc001 in Telugu", () => {
    const result = parse(PC001, "te");
    expect(buildReadback(result.entries, "te")).toBe(
      "Diesel, padakondu vela naalugu vandalu rupayalu, UPI, Nagpur. Sare na?",
    );
  });

  it("leaves out payment when the driver did not say one (the card says Not said) and place when there is none", () => {
    expect(entryPhrase(entry({ category: "food", amount_inr: 220 }), "hi")).toBe("Khana, do sau bees rupaye");
    expect(entryPhrase(entry({ category: "toll", amount_inr: 850, payment_mode: "fastag" }), "hi")).toBe(
      "Toll, saadhe aath sau rupaye, FASTag",
    );
  });

  it("says every field the card shows (category, amount, payment, place) and nothing that contradicts it", () => {
    const e = entry({ category: "repair", amount_inr: 1500, payment_mode: "cash", place: "Adilabad", counterparty: "mechanic" });
    const text = buildReadback([e], "hi");
    expect(text).toBe("Repair, dedh hazaar rupaye, cash, Adilabad. Theek hai?");
    // Amount in the text parses back to the card's amount.
    expect(parseNumber(text.split(",")[1])).toBe(1500);
  });

  it("trims the place and ignores a blank one", () => {
    expect(entryPhrase(entry({ category: "parking", amount_inr: 100, place: "  Nirmal " }), "hi")).toBe(
      "Parking, ek sau rupaye, Nirmal",
    );
    expect(entryPhrase(entry({ category: "parking", amount_inr: 100, place: "   " }), "hi")).toBe("Parking, ek sau rupaye");
  });

  it("has a spoken word for every payment mode except unknown, in both languages", () => {
    for (const mode of PAYMENT_MODES) {
      for (const lang of ["hi", "te"] as const) {
        const word = paymentWord(mode, lang);
        if (mode === "unknown") expect(word).toBeNull();
        else expect(word && word.length > 1).toBe(true);
      }
    }
    expect(paymentWord("credit", "hi")).toBe("udhaar");
  });
});

describe("several entries", () => {
  it("two entries → one read-back listing both, one question", () => {
    const result = parse("chai pani 60, khana 220", "hi");
    expect(result.entries).toHaveLength(2);
    const text = buildReadback(result.entries, "hi");
    expect(text).toBe("Do entry: Khana, saath rupaye; Khana, do sau bees rupaye. Theek hai?");
    expect(text.match(/Theek hai\?/g)).toHaveLength(1);
  });

  it("two different spends keep their order and their own payment", () => {
    const text = buildReadback(
      [
        entry({ category: "diesel", amount_inr: 11400, payment_mode: "upi", place: "Nagpur" }),
        entry({ category: "toll", amount_inr: 850, payment_mode: "fastag" }),
      ],
      "hi",
    );
    expect(text).toBe("Do entry: Diesel, gyarah hazaar chaar sau rupaye, UPI, Nagpur; Toll, saadhe aath sau rupaye, FASTag. Theek hai?");
  });

  it("Telugu list", () => {
    const text = buildReadback(parse("chai pani 60, khana 220", "te").entries, "te");
    expect(text).toBe("Rendu entries: Bhojanam, aravai rupayalu; Bhojanam, rendu vandala iravai rupayalu. Sare na?");
  });
});

describe("question and fallbacks", () => {
  it("no entries → no read-back", () => {
    expect(buildReadback([], "hi")).toBe("");
    expect(buildReask([], "te")).toBe("");
  });

  it("English drivers hear the Hindi read-back (the app speaks Hindi)", () => {
    expect(readbackLang("en")).toBe("hi");
    const e = [entry({ category: "toll", amount_inr: 850, payment_mode: "fastag" })];
    expect(buildReadback(e, "en")).toBe(buildReadback(e, "hi"));
  });

  it("re-ask starts with 'Haan ya nahi boliye' and repeats the read-back", () => {
    const e = [entry({ category: "toll", amount_inr: 850, payment_mode: "fastag" })];
    expect(buildReask(e, "hi")).toBe("Haan ya nahi boliye. Toll, saadhe aath sau rupaye, FASTag. Theek hai?");
    expect(buildReask(e, "te")).toMatch(/^Avunu leka kaadu cheppandi\. Toll, .*Sare na\?$/);
  });

  it("the expected answers to the question are understood as yes/no by the parser", () => {
    for (const yes of ["haan", "haan ji", "ha", "ok", "theek hai", "sahi hai"]) expect(parse(yes, "hi").intent).toBe("confirm_yes");
    for (const yes of ["sare", "sari", "avunu", "sare na"]) expect(parse(yes, "te").intent).toBe("confirm_yes");
    for (const no of ["nahi", "nahi nahi", "galat hai"]) expect(parse(no, "hi").intent).toBe("confirm_no");
    for (const no of ["kaadu", "vaddu"]) expect(parse(no, "te").intent).toBe("confirm_no");
    // A new spend instead of yes/no is not a confirmation (kept for Task 08).
    expect(parse("toll 850 fastag se kata", "hi").intent).toBe("expense");
    expect(CONFIRM_QUESTION.hi).toBe("Theek hai?");
  });
});
