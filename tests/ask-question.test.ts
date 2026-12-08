// Reading the owner's question: rules only, so the same words always mean the same lookup.

import { describe, expect, it } from "vitest";
import { cleanQuestion, periodRange, readQuestion, type Names } from "@/lib/ask/question";
import type { Question } from "@/lib/ask/types";

const NAMES: Names = {
  trucks: [
    { id: 1, name: "Lakshmi", plate: "TS08 UA 4521" },
    { id: 2, name: "Bahubali", plate: "AP39 TB 7788" },
    { id: 3, name: "Toofan", plate: "MH31 CQ 9087" },
    { id: 4, name: "Rani", plate: "KA01 AF 3345" },
  ],
  drivers: [
    { id: 11, name: "Raju" },
    { id: 12, name: "Suresh" },
    { id: 13, name: "Imran" },
    { id: 14, name: "Selvam" },
  ],
};

function ask(text: string, names = NAMES): Partial<Question> | string {
  const r = readQuestion(text, names);
  if (r.kind !== "question") return r.kind;
  return Object.fromEntries(Object.entries(r.question).filter(([, v]) => v !== null));
}

describe("the three main languages", () => {
  const cases: [string, Partial<Question> | string][] = [
    ["How much diesel did Lakshmi use this month?", { topic: "spend", category: "diesel", period: "month", truckId: 1 }],
    ["Lakshmi gaadi mein is mahine kitna diesel laga", { topic: "spend", category: "diesel", period: "month", truckId: 1 }],
    ["लक्ष्मी में इस महीने कितना डीज़ल लगा", { topic: "spend", category: "diesel", period: "month", truckId: 1 }],
    ["Ee nela Lakshmi bandi ki entha diesel kharchu ayyindi", { topic: "spend", category: "diesel", period: "month", truckId: 1 }],
    ["ఈ నెల లక్ష్మికి ఎంత డీజిల్ అయ్యింది", { topic: "spend", category: "diesel", period: "month", truckId: 1 }],
    ["Raju ke paas abhi kitna cash bacha hai", { topic: "cash", period: "month", driverId: 11 }],
    ["राजू के पास कितना पैसा है", { topic: "cash", period: "month", driverId: 11 }],
    ["How much cash does Raju have left?", { topic: "cash", period: "month", driverId: 11 }],
    ["Raju daggara inka entha cash undi", { topic: "cash", period: "month", driverId: 11 }],
    ["రాజు దగ్గర ఎంత క్యాష్ ఉంది", { topic: "cash", period: "month", driverId: 11 }],
    ["Aaj ka poora kharcha batao", { topic: "spend", period: "today" }],
    ["आज का कुल खर्चा बताओ", { topic: "spend", period: "today" }],
    ["Ee roju mottam kharchu entha", { topic: "spend", period: "today" }],
    ["What did we spend yesterday", { topic: "spend", period: "yesterday" }],
    ["pichle mahine kitna toll laga", { topic: "spend", category: "toll", period: "last_month" }],
    ["is mahine kitna diesel gaya", { topic: "spend", category: "diesel", period: "month" }],
    ["last month profit", { topic: "earning", period: "last_month" }],
    ["is hafte kitni kamai hui", { topic: "earning", period: "week" }],
    ["Rani ka mileage kitna hai", { topic: "mileage", period: "month", truckId: 4 }],
    ["Any entries to check?", { topic: "check", period: "month" }],
    ["kuch gadbad hai kya", { topic: "check", period: "month" }],
    ["Toofan kahan hai", { topic: "where", period: "month", truckId: 3 }],
    ["Where is Rani?", { topic: "where", period: "month", truckId: 4 }],
    ["Where did we spend the most this week", { topic: "spend", period: "week" }],
    ["Lakshmi ka insurance kab khatam hoga", { topic: "papers", doc: "insurance", period: "month", truckId: 1 }],
    ["kis gaadi ke kagaz khatam ho rahe hain", { topic: "papers", period: "month" }],
    ["How much did we pay by UPI today", { topic: "spend", payment: "upi", period: "today" }],
    ["cash mein kitna kharcha hua", { topic: "spend", payment: "cash", period: "month" }],
    ["udhaar kitna hai", { topic: "spend", payment: "credit", period: "month" }],
    ["kitna bhada mila is mahine", { topic: "freight", period: "month" }],
    ["check post pe kitna laga", { topic: "spend", category: "police_rto", period: "month" }],
    ["Raju ka hisaab", { topic: "spend", period: "month", driverId: 11 }],
    ["4521 ka kharcha", { topic: "spend", period: "month", truckId: 1 }],
    ["tell me a joke", "unknown"],
    ["what is the weather", "unknown"],
    ["", "unknown"],
  ];
  it.each(cases)("%s", (text, expected) => expect(ask(text)).toEqual(expected));
});

describe("a question is never answered with part of it left out", () => {
  const which = (text: string) => {
    const r = readQuestion(text, NAMES);
    return r.kind === "which" ? r.by : r.kind;
  };
  it.each([
    "is saal kitna kharcha hua", "parso ka kharcha", "day before yesterday spend", "last 10 days spend", "last 3 months diesel", "do hafte ka kharcha",
    "November ka kharcha", "1 December ka kharcha", "Is trip mein kitna kharcha hua", "aaj tak ka total kharcha", "ఈ సంవత్సరం ఖర్చు ఎంత", "aaj aur kal ka kharcha",
  ])("asks for when: %s", (text) => expect(which(text)).toBe("period"));

  it.each([
    "Rajesh ka kharcha", "Rajesh ke paas kitna cash hai", "How much did Rajesh spend", "how much did rajesh spend", "Rajesh daggara entha cash undi", "Laxman ka kharcha",
    "Ranipet ka kharcha", "9999 ka kharcha", "राजेश का खर्चा",
  ])("asks for who: %s", (text) => expect(which(text)).toBe("name"));

  it("asks which spend when two are named", () => expect(which("diesel aur toll ka kharcha")).toBe("category"));

  it.each([
    "diesel chhod ke kitna kharcha", "spend except diesel", "Nagpur mein kitna diesel bhara", "नागपुर में कितना डीज़ल भरा", "how many trips this month", "Raju ka phone number",
    "average kharcha per km", "Rajesh ka last 3 months kharcha", "is saal diesel aur toll ka kharcha", "Laxman ka is saal ka kharcha", "customer se kitna paisa baaki hai", "hello",
  ])("says it cannot: %s", (text) => expect(which(text)).toBe("unknown"));
});

describe("everyday words are not filters", () => {
  const cases: [string, Partial<Question>][] = [
    ["How much did we spend in this month", { topic: "spend", period: "month" }],
    ["Profit in last month", { topic: "earning", period: "last_month" }],
    ["इन गाड़ियों का इस महीने कितना खर्चा हुआ", { topic: "spend", period: "month" }],
    ["aaj ka kharcha bata do", { topic: "spend", period: "today" }],
    ["आज का खर्चा बता दो", { topic: "spend", period: "today" }],
    ["hamari gaadiyon ka kharcha", { topic: "spend", period: "month" }],
    ["Raju kitna kharcha karta hai", { topic: "spend", period: "month", driverId: 11 }],
    ["Raju ko kitna advance diya", { topic: "cash", period: "month", driverId: 11 }],
    ["how much do I owe Raju", { topic: "cash", period: "month", driverId: 11 }],
    ["Raju ko kitna dena hai", { topic: "cash", period: "month", driverId: 11 }],
    ["How much money is with Raju right now", { topic: "cash", period: "month", driverId: 11 }],
    ["How much money does Raju have", { topic: "cash", period: "month", driverId: 11 }],
    ["How much have we paid today", { topic: "spend", period: "today" }],
    ["how much did we make this month", { topic: "earning", period: "month" }],
    ["Which truck spent the most this month?", { topic: "spend", period: "month" }],
    ["Give me Rani's food expense", { topic: "spend", category: "food", period: "month", truckId: 4 }],
    ["Tell me the spend for Lakshmi today please", { topic: "spend", period: "today", truckId: 1 }],
    ["load kahan pahuncha", { topic: "where", period: "month" }],
    ["लक्ष्मी की गाड़ी में आज कितना तेल डाला", { topic: "spend", category: "diesel", period: "today", truckId: 1 }],
    ["Tell me today's diesel", { topic: "spend", category: "diesel", period: "today" }],
    ["Kisi entry mein gadbad to nahi", { topic: "check", period: "month" }],
    ["Raju se kitna wapas lena hai", { topic: "cash", period: "month", driverId: 11 }],
    ["Bahubali ka average kya hai", { topic: "mileage", period: "month", truckId: 2 }],
  ];
  it.each(cases)("%s", (text, expected) => expect(ask(text)).toEqual(expected));
});

describe("the other seven languages", () => {
  const diesel: Partial<Question> = { topic: "spend", category: "diesel", period: "month", truckId: 1 };
  const cash: Partial<Question> = { topic: "cash", period: "month", driverId: 12 };
  const today: Partial<Question> = { topic: "spend", period: "today" };
  const where: Partial<Question> = { topic: "where", period: "month", truckId: 4 };
  const cases: [string, Partial<Question>][] = [
    ["लक्ष्मीला या महिन्यात किती डिझेल लागले", diesel],
    ["सुरेशकडे किती रोख शिल्लक आहे", cash],
    ["आजचा एकूण खर्च सांगा", today],
    ["राणी कुठे आहे", where],
    ["এই মাসে লক্ষ্মীতে কত ডিজেল লাগল", diesel],
    ["সুরেশের কাছে কত নগদ আছে", cash],
    ["আজকের মোট খরচ কত", today],
    ["রানী কোথায়", where],
    ["இந்த மாதம் லட்சுமிக்கு எவ்வளவு டீசல் ஆனது", diesel],
    ["சுரேஷ் கையில் எவ்வளவு ரொக்கம் இருக்கிறது", cash],
    ["இன்று மொத்தம் செலவு எவ்வளவு", today],
    ["ராணி எங்கே", where],
    ["લક્ષ્મીમાં આ મહિને કેટલું ડીઝલ ગયું", diesel],
    ["સુરેશ પાસે કેટલા રોકડા છે", cash],
    ["આજે કુલ ખર્ચ કેટલો", today],
    ["રાણી ક્યાં છે", where],
    ["لکشمی میں اس مہینے کتنا ڈیزل لگا", diesel],
    ["سریش کے پاس کتنا نقد ہے", cash],
    ["آج کتنا خرچ ہوا", today],
    ["رانی کہاں ہے", where],
    ["ಈ ತಿಂಗಳು ಲಕ್ಷ್ಮಿಗೆ ಎಷ್ಟು ಡೀಸೆಲ್ ಆಯಿತು", diesel],
    ["ಸುರೇಶ್ ಬಳಿ ಎಷ್ಟು ನಗದು ಇದೆ", cash],
    ["ಇಂದು ಒಟ್ಟು ಖರ್ಚು ಎಷ್ಟು", today],
    ["ರಾಣಿ ಎಲ್ಲಿದೆ", where],
    ["ഈ മാസം ലക്ഷ്മിക്ക് എത്ര ഡീസൽ ആയി", diesel],
    ["സുരേഷിന്റെ കയ്യിൽ എത്ര ക്യാഷ് ഉണ്ട്", cash],
    ["ഇന്ന് ആകെ ചെലവ് എത്ര", today],
    ["റാണി എവിടെ", where],
  ];
  it.each(cases)("%s", (text, expected) => expect(ask(text)).toEqual(expected));
});

describe("names", () => {
  it("survive how speech engines spell them", () => {
    expect(ask("Laxmi ka diesel")).toMatchObject({ truckId: 1 });
    expect(ask("bahubaali ka kharcha")).toMatchObject({ truckId: 2 });
    expect(ask("tufan ka toll")).toMatchObject({ truckId: 3 });
  });
  it("asks which one when two fit equally, and never guesses", () => {
    const twins: Names = { trucks: [], drivers: [{ id: 1, name: "Raju Yadav" }, { id: 2, name: "Raju Singh" }] };
    const r = readQuestion("Raju ke paas kitna cash hai", twins);
    expect(r.kind === "which" && r.options.map((o) => [o.topic, o.driverId])).toEqual([["cash", 1], ["cash", 2]]);
    expect(ask("Raju Singh ke paas kitna cash hai", twins)).toMatchObject({ topic: "cash", driverId: 2 });
    expect(ask("Lakshmi aur Rani ka kharcha")).toBe("which");
  });
  it("keeps a truck and a driver in one question", () => {
    expect(ask("Raju ne Lakshmi mein kitna kharcha kiya")).toMatchObject({ truckId: 1, driverId: 11 });
  });
});

describe("a question sent back by the screen", () => {
  const q: Question = { topic: "spend", category: "diesel", payment: null, doc: null, period: "month", truckId: 1, driverId: null };
  it("is taken only when every part is allowed", () => {
    expect(cleanQuestion(q, NAMES)).toEqual(q);
    expect(cleanQuestion({ ...q, truckId: 99 }, NAMES)).toBeNull();
    expect(cleanQuestion({ ...q, driverId: "11 OR 1=1" }, NAMES)).toBeNull();
    expect(cleanQuestion({ ...q, topic: "delete" }, NAMES)).toBeNull();
    expect(cleanQuestion({ ...q, category: "fuel" }, NAMES)).toBeNull();
    expect(cleanQuestion({ ...q, period: "ever" }, NAMES)).toBeNull();
    expect(cleanQuestion("spend", NAMES)).toBeNull();
  });
});

describe("periods are India days", () => {
  // 1 January 2027, 00:30 in India = 31 December 19:00 UTC.
  const now = Date.parse("2027-01-01T00:30:00+05:30");
  const at = (s: string) => Date.parse(`${s}T00:00:00+05:30`);
  it("also across a new year", () => {
    expect(periodRange("today", now)).toEqual({ from: at("2027-01-01"), to: at("2027-01-02") });
    expect(periodRange("yesterday", now)).toEqual({ from: at("2026-12-31"), to: at("2027-01-01") });
    expect(periodRange("week", now)).toEqual({ from: at("2026-12-26"), to: at("2027-01-02") });
    expect(periodRange("month", now)).toEqual({ from: at("2027-01-01"), to: at("2027-01-02") });
    expect(periodRange("last_month", now)).toEqual({ from: at("2026-12-01"), to: at("2027-01-01") });
  });
});
