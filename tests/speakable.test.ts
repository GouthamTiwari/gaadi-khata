// What is sent to the voice: amounts in words where the voice might not say them
// the Indian way, and complete sentences in every language.

import { describe, expect, it } from "vitest";
import { APP_LANGS } from "@/lib/langs";
import { ASK_PHRASES } from "@/lib/voice/ask-phrases";
import { englishWords, speakable } from "@/lib/voice/speakable";

describe("English numbers", () => {
  it.each([
    [0, "zero"], [15, "fifteen"], [42, "forty-two"], [100, "one hundred"], [850, "eight hundred and fifty"], [1000, "one thousand"],
    [14904, "fourteen thousand nine hundred and four"], [110124, "one lakh ten thousand one hundred and twenty-four"], [12_500_000, "one crore twenty-five lakh"],
  ])("%i", (n, words) => expect(englishWords(n)).toBe(words));

  it("are put into the sentence, and other languages are left alone", () => {
    expect(speakable("Diesel, 11,400 rupees, UPI, Nagpur. Is that right?", "en")).toBe("Diesel, eleven thousand four hundred rupees, UPI, Nagpur. Is that right?");
    expect(speakable("It runs 2.5 kilometres.", "en")).toBe("It runs two point five kilometres.");
    expect(speakable("TS08 UA, TS09AB1234", "en")).toBe("TS08 UA, TS09AB1234");
    expect(speakable("Toll, 850 rupees. Is that right?", "en")).toBe("Toll tax, eight hundred and fifty rupees. Is that right?");
    expect(speakable("टोल, आठ सौ पचास रुपये। ठीक है?", "hi")).toBe("टोल टैक्स, आठ सौ पचास रुपये। ठीक है?");
    expect(speakable("ডিজেল, 11,400 টাকা", "bn")).toBe("ডিজেল, 11,400 টাকা");
  });
});

describe("spoken answers", () => {
  it("have the same blanks in all ten languages, and end like sentences", () => {
    const blanks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const { code } of APP_LANGS) {
      for (const [key, text] of Object.entries(ASK_PHRASES[code])) {
        if (typeof text !== "string") continue;
        expect(blanks(text), `${code} ${key}`).toBe(blanks(ASK_PHRASES.en[key as "spent"]));
        if (key !== "inAccount" && key !== "allTrucks") expect(text, `${code} ${key}`).toMatch(/[.।۔]$/);
      }
    }
  });
});
