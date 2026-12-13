import { describe, expect, it } from "vitest";
import { parse } from "@/lib/parser";
import { isEcho } from "@/components/driver/echo";

const brief = (text: string) => parse(text, "hi").entries.map((e) => [e.category, e.amount_inr, e.quantity, e.payment_mode]);

describe("one spend paid two ways", () => {
  it("40 L diesel, 2,000 cash, 2,000 UPI → two diesel entries, no question", () => {
    const r = parse("40 liters diesel, 2,000 paid in cash, 2,000 paid via UPI.", "hi");
    expect(r.intent).toBe("expense");
    expect(brief("40 liters diesel, 2,000 paid in cash, 2,000 paid via UPI.")).toEqual([
      ["diesel", 2000, 40, "cash"],
      ["diesel", 2000, null, "upi"],
    ]);
  });

  it("works in Hinglish too", () => {
    expect(brief("diesel 40 litre, 2000 cash aur 2000 phonepe se")).toEqual([
      ["diesel", 2000, 40, "cash"],
      ["diesel", 2000, null, "upi"],
    ]);
  });

  it("the inherited category is marked for checking", () => {
    const r = parse("toll 500 cash, 300 fastag", "hi");
    expect(r.entries.map((e) => e.category)).toEqual(["toll", "toll"]);
    expect(r.confidence[1].category).toBeLessThan(0.8);
  });

  it.each([
    "Diesel 1000, 500 cash and 500 UPI",
    "diesel 1000 500 cash and 500 UPI",
    "diesel 1000 500 cash 500 UPI",
    "diesel 1000 dala, 500 cash aur 500 UPI se",
    "1000 ka diesel, 500 cash 500 phonepe",
    "diesel 1000 jisme 500 cash aur 500 UPI",
    "diesel ek hazaar, paanch sau cash aur paanch sau UPI",
    "डीज़ल 1000, 500 कैश और 500 यूपीआई",
  ])("the total said first is not a third spend: %s", (text) => {
    expect(brief(text)).toEqual([
      ["diesel", 500, null, "cash"],
      ["diesel", 500, null, "upi"],
    ]);
  });

  it("the total's litres go to the first part", () => {
    expect(brief("diesel 40 litre 4000, 2000 cash aur 2000 UPI")).toEqual([
      ["diesel", 2000, 40, "cash"],
      ["diesel", 2000, null, "upi"],
    ]);
  });

  it("parts that don't add up to a total said in the same breath are asked about, never guessed", () => {
    const r = parse("diesel 1000 500 cash 300 UPI", "hi");
    expect(r.entries).toEqual([]);
    expect(r.question_type).toBe("two_amounts");
  });

  it("a total that already says how it was paid is its own spend", () => {
    expect(brief("diesel 1000 cash, toll 500 UPI")).toEqual([
      ["diesel", 1000, null, "cash"],
      ["toll", 500, null, "upi"],
    ]);
  });

  it("a bare amount with no payment and nothing before it still asks", () => {
    expect(parse("500", "hi").question_type).toBe("missing_category");
  });
});

describe("the app's own voice coming back through the mic", () => {
  const question = "2,000 रुपये किस चीज़ के लिए दिए?";
  it("is recognised as echo", () => {
    expect(isEcho("2000 रुपये किस चीज़ के लिए दिए", question)).toBe(true);
    expect(isEcho("What were the 2,000 rupees for", "What were the 2,000 rupees for?")).toBe(true);
  });
  it("never swallows a real short answer", () => {
    expect(isEcho("haan", "डीज़ल, दो हज़ार रुपये। ठीक है?")).toBe(false);
    expect(isEcho("ठीक है", "डीज़ल, दो हज़ार रुपये। ठीक है?")).toBe(false);
    expect(isEcho("diesel ke liye", question)).toBe(false);
    expect(isEcho("toll tha", null)).toBe(false);
  });
});
