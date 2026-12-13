// "Ask your khata" bhaada questions said the way owners say them: digits, words,
// Hindi script (either form of ड़), Telugu, English.
import { describe, expect, it } from "vitest";
import { readBhaada } from "@/lib/bhaada";

const input = (text: string) => {
  const r = readBhaada(text, []);
  return r?.kind === "bhaada" ? [r.input.km, r.input.freightInr] : r?.kind ?? null;
};

describe("bhaada questions in every common form", () => {
  it.each([
    ["hyd se pune 200Km 150000 bhada", [200, 150000]],
    ["hyd se pune 200 km 1,50,000 bhaada", [200, 150000]],
    ["hyd se pune 200 km dedh lakh bhada", [200, 150000]],
    ["hyd se pune do sau kilometre dedh lakh bhada", [200, 150000]],
    ["हैदराबाद से पुणे 200 किलोमीटर डेढ़ लाख भाड़ा", [200, 150000]],
    ["हैदराबाद से पुणे 200 किलोमीटर डेढ़ लाख भाड़ा".normalize("NFD"), [200, 150000]],
    ["Hyderabad to Pune 200 km freight one lakh fifty thousand", [200, 150000]],
    ["pune 200 km ek lakh pachas hazaar ka load", [200, 150000]],
    ["560 km ka bhada 1.5 lakh hai, faayda hoga?", [560, 150000]],
    ["హైదరాబాద్ నుండి పూణే 560 కిలోమీటర్లు 150000 కిరాయి", [560, 150000]],
  ] as const)("%s", (text, want) => {
    expect(input(text)).toEqual(want);
  });

  it("a load with no km asks for the km; other questions are left alone", () => {
    expect(input("dedh lakh bhada milega")).toBe("need");
    expect(input("aaj kitna kharcha hua")).toBeNull();
  });
});
