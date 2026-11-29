// Read-back text: what the app says before saving. It must say exactly what the
// cards show (category, amount, payment, place), in the driver's language.
import { describe, expect, it } from "vitest";
import { parse } from "@/lib/parser";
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
  it("11400 and 12500 are native-script words in Hindi and Telugu", () => {
    expect(amountPhrase(11400, "hi")).toBe("ग्यारह हज़ार चार सौ रुपये");
    expect(amountPhrase(12500, "hi")).toBe("साढ़े बारह हज़ार रुपये");
    expect(amountPhrase(12500, "te")).toBe("పన్నెండు వేల ఐదు వందల రూపాయలు");
  });

  it("other languages get Indian-grouped digits and their rupee word", () => {
    expect(amountPhrase(150000, "bn")).toBe("1,50,000 টাকা");
    expect(amountPhrase(11400, "ta")).toBe("11,400 ரூபாய்");
    expect(amountPhrase(11400, "en")).toBe("11,400 rupees");
  });
});

describe("one entry", () => {
  it("pc001 reads back exactly as PROJECT_CONTEXT §3 step 5", () => {
    const result = parse(PC001, "hi");
    expect(buildReadback(result.entries, "hi")).toBe("डीज़ल, ग्यारह हज़ार चार सौ रुपये, यूपीआई, नागपुर। ठीक है?");
  });

  it("pc001 in Telugu", () => {
    const result = parse(PC001, "te");
    expect(buildReadback(result.entries, "te")).toBe("డీజిల్, పదకొండు వేల నాలుగు వందల రూపాయలు, యూపీఐ, నాగపూర్. సరేనా?");
  });

  it("leaves out payment when the driver did not say one (the card says Not said) and place when there is none", () => {
    expect(entryPhrase(entry({ category: "food", amount_inr: 220 }), "hi")).toBe("खाना, दो सौ बीस रुपये");
    expect(entryPhrase(entry({ category: "toll", amount_inr: 850, payment_mode: "fastag" }), "hi")).toBe("टोल, साढ़े आठ सौ रुपये, फ़ास्टैग");
  });

  it("says every field the card shows (category, amount, payment, place) and nothing that contradicts it", () => {
    const e = entry({ category: "repair", amount_inr: 1500, payment_mode: "cash", place: "Adilabad", counterparty: "mechanic" });
    const text = buildReadback([e], "hi");
    expect(text).toBe("रिपेयर, डेढ़ हज़ार रुपये, कैश, आदिलाबाद। ठीक है?");
  });

  it("trims the place and ignores a blank one", () => {
    expect(entryPhrase(entry({ category: "parking", amount_inr: 100, place: "  Nirmal " }), "hi")).toBe("पार्किंग, एक सौ रुपये, निर्मल");
    expect(entryPhrase(entry({ category: "parking", amount_inr: 100, place: "   " }), "hi")).toBe("पार्किंग, एक सौ रुपये");
  });

  it("has a spoken word for every payment mode except unknown, in both languages", () => {
    for (const mode of PAYMENT_MODES) {
      for (const lang of ["hi", "te"] as const) {
        const word = paymentWord(mode, lang);
        if (mode === "unknown") expect(word).toBeNull();
        else expect(word && word.length > 1).toBe(true);
      }
    }
    expect(paymentWord("credit", "hi")).toBe("उधार");
  });
});

describe("several entries", () => {
  it("two entries → one read-back listing both, one question", () => {
    const result = parse("chai pani 60, khana 220", "hi");
    expect(result.entries).toHaveLength(2);
    const text = buildReadback(result.entries, "hi");
    expect(text).toBe("दो एंट्री: खाना, साठ रुपये; खाना, दो सौ बीस रुपये। ठीक है?");
    expect(text.match(/ठीक है\?/g)).toHaveLength(1);
  });

  it("two different spends keep their order and their own payment", () => {
    const text = buildReadback(
      [
        entry({ category: "diesel", amount_inr: 11400, payment_mode: "upi", place: "Nagpur" }),
        entry({ category: "toll", amount_inr: 850, payment_mode: "fastag" }),
      ],
      "hi",
    );
    expect(text).toBe("दो एंट्री: डीज़ल, ग्यारह हज़ार चार सौ रुपये, यूपीआई, नागपुर; टोल, साढ़े आठ सौ रुपये, फ़ास्टैग। ठीक है?");
  });

  it("Telugu list", () => {
    const text = buildReadback(parse("chai pani 60, khana 220", "te").entries, "te");
    expect(text).toBe("రెండు ఎంట్రీలు: భోజనం, అరవై రూపాయలు; భోజనం, రెండు వందల ఇరవై రూపాయలు. సరేనా?");
  });
});

describe("question and fallbacks", () => {
  it("no entries → no read-back", () => {
    expect(buildReadback([], "hi")).toBe("");
    expect(buildReask([], "te")).toBe("");
  });

  it("English drivers hear English (v2); the legacy dialogue language stays hi/te", () => {
    expect(readbackLang("en")).toBe("hi");
    const e = [entry({ category: "toll", amount_inr: 850, payment_mode: "fastag" })];
    expect(buildReadback(e, "en")).toBe("Toll, 850 rupees, FASTag. Is that right?");
  });

  it("re-ask starts with 'हाँ या नहीं बोलिए' and repeats the read-back", () => {
    const e = [entry({ category: "toll", amount_inr: 850, payment_mode: "fastag" })];
    expect(buildReask(e, "hi")).toBe("हाँ या नहीं बोलिए। टोल, साढ़े आठ सौ रुपये, फ़ास्टैग। ठीक है?");
    expect(buildReask(e, "te")).toMatch(/^అవును లేదా కాదు చెప్పండి\. టోల్, .*సరేనా\?$/);
  });

  it("the expected answers to the question are understood as yes/no by the parser", () => {
    for (const yes of ["haan", "haan ji", "ha", "ok", "theek hai", "sahi hai"]) expect(parse(yes, "hi").intent).toBe("confirm_yes");
    for (const yes of ["sare", "sari", "avunu", "sare na"]) expect(parse(yes, "te").intent).toBe("confirm_yes");
    for (const no of ["nahi", "nahi nahi", "galat hai"]) expect(parse(no, "hi").intent).toBe("confirm_no");
    for (const no of ["kaadu", "vaddu"]) expect(parse(no, "te").intent).toBe("confirm_no");
    // A new spend instead of yes/no is not a confirmation (kept for Task 08).
    expect(parse("toll 850 fastag se kata", "hi").intent).toBe("expense");
    expect(CONFIRM_QUESTION.hi).toBe("ठीक है?");
  });
});
