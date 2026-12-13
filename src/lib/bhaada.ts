// "Bhaada check": will a load offered at this freight (bhaada) pay, before the
// owner says yes to it? Pure and deterministic: fixed sums over the owner's own
// numbers, no AI, so it can say "I don't know" but never make a number up.
//
//   run km    = km one way, × 2 when the truck comes back empty
//   diesel    = run km ÷ the truck's mileage × the fleet's own recent ₹/litre
//   tolls, repairs, other road costs = run km × this fleet's own ₹/km on past trips
//   bhatta    = days × the owner's daily bhatta
//   fixed     = the truck's EMI, insurance, permit per month × days ÷ 30
//   broker    = commission % of the bhaada
//   verdict   = loss below cost; "just pays" under a 10% margin; else good
//
// See docs/WHY.md for why it works this way.

import { parseNumbers } from "@/lib/parser/numbers";

/** A truck covers about this much road a day, counting stops: used when the owner says no days. */
export const KM_PER_DAY = 350;
/** A load that keeps less than this share of the bhaada "only just pays". */
export const GOOD_MARGIN = 0.1;
/** Prices are rounded up to this, the way people quote them. */
const QUOTE_STEP = 500;
/** Used only when the fleet has never said litres with a diesel fill. */
export const ASSUMED_DIESEL_INR = 90;

export const BHAADA_LIMITS = { km: 5000, freight: 99_99_999, days: 30, commission: 30 } as const;

export interface BhaadaInput {
  /** One way. */
  km: number;
  /** Null: no price offered yet, so the answer is the price to ask for. */
  freightInr: number | null;
  returnEmpty: boolean;
  /** Null: guessed from the distance. */
  days: number | null;
  commissionPct: number;
  /** Null: the fleet's average truck. */
  truckId: number | null;
}

export interface BhaadaRates {
  kmplX10: number;
  fixedMonthlyInr: number;
  dieselPerLitreInr: number;
  /** No fills with litres yet, so ASSUMED_DIESEL_INR was used. */
  dieselAssumed: boolean;
  /** ₹ per km from this fleet's past trips; null without any. */
  tollPerKm: number | null;
  repairPerKm: number | null;
  otherPerKm: number | null;
  bhattaPerDayInr: number;
}

/** "quote": no bhaada was offered; the answer is the price to ask for. */
export type Verdict = "good" | "thin" | "loss" | "quote";

export interface BhaadaCost {
  runKm: number;
  days: number;
  daysGuessed: boolean;
  dieselLitres: number;
  dieselInr: number;
  tollInr: number;
  repairInr: number;
  otherInr: number;
  bhattaInr: number;
  fixedInr: number;
  brokerInr: number;
  totalInr: number;
  /** Bhaada − total; negative is a loss. Null when no bhaada was offered. */
  profitInr: number | null;
  verdict: Verdict;
  /** The lowest bhaada that loses nothing. */
  breakEvenInr: number;
  /** The bhaada that keeps a GOOD_MARGIN. */
  goodPriceInr: number;
}

const roundUp = (n: number) => Math.ceil(n / QUOTE_STEP) * QUOTE_STEP;

export function bhaadaCost(input: BhaadaInput, rates: BhaadaRates): BhaadaCost {
  const runKm = input.km * (input.returnEmpty ? 2 : 1);
  const daysGuessed = input.days === null;
  const days = input.days ?? Math.max(1, Math.ceil(runKm / KM_PER_DAY));
  const dieselLitres = Math.round((runKm * 10) / rates.kmplX10);
  const dieselInr = Math.round(((runKm * 10) / rates.kmplX10) * rates.dieselPerLitreInr);
  const perKm = (rate: number | null) => Math.round(runKm * (rate ?? 0));
  const tollInr = perKm(rates.tollPerKm);
  const repairInr = perKm(rates.repairPerKm);
  const otherInr = perKm(rates.otherPerKm);
  const bhattaInr = days * rates.bhattaPerDayInr;
  const fixedInr = Math.round((rates.fixedMonthlyInr * days) / 30);
  const share = input.commissionPct / 100;
  const breakEvenInr = roundUp((dieselInr + tollInr + repairInr + otherInr + bhattaInr + fixedInr) / (1 - share));
  // With no offer, costs are shown at the lowest price that loses nothing.
  const freight = input.freightInr ?? breakEvenInr;
  const brokerInr = Math.round(freight * share);
  const runningInr = dieselInr + tollInr + repairInr + otherInr + bhattaInr + fixedInr;
  const totalInr = runningInr + brokerInr;
  const profitInr = input.freightInr === null ? null : input.freightInr - totalInr;
  const verdict: Verdict =
    profitInr === null ? "quote" : profitInr < 0 ? "loss" : profitInr < input.freightInr! * GOOD_MARGIN ? "thin" : "good";
  return {
    runKm,
    days,
    daysGuessed,
    dieselLitres,
    dieselInr,
    tollInr,
    repairInr,
    otherInr,
    bhattaInr,
    fixedInr,
    brokerInr,
    totalInr,
    profitInr,
    verdict,
    // The broker takes a share of the bhaada itself, so it is solved for, not added.
    breakEvenInr,
    goodPriceInr: roundUp(runningInr / (1 - share - GOOD_MARGIN)),
  };
}

/** A bhaada form or JSON body, checked; null when any part is wrong. */
export function cleanBhaada(raw: unknown, truckIds: readonly number[]): BhaadaInput | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const whole = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
  const freightInr = r.freightInr ?? null;
  if (!whole(r.km, 1, BHAADA_LIMITS.km) || (freightInr !== null && !whole(freightInr, 1, BHAADA_LIMITS.freight))) return null;
  if (typeof r.returnEmpty !== "boolean") return null;
  const days = r.days ?? null;
  if (days !== null && !whole(days, 1, BHAADA_LIMITS.days)) return null;
  const commissionPct = r.commissionPct ?? 0;
  if (!whole(commissionPct, 0, BHAADA_LIMITS.commission)) return null;
  const truckId = r.truckId ?? null;
  if (truckId !== null && !truckIds.includes(truckId as number)) return null;
  return {
    km: r.km as number,
    freightInr: freightInr as number | null,
    returnEmpty: r.returnEmpty,
    days: days as number | null,
    commissionPct: commissionPct as number,
    truckId: truckId as number | null,
  };
}

// ---- reading it from a sentence ----------------------------------------------------

/** Words that make a sentence about a load's price. A km figure must come with them. */
const ABOUT_LOAD_RAW = [
  "bhaada", "bhada", "bhaade", "bhade", "bhadha", "bhaara", "kiraya", "kiraaya", "freight", "load", "lod", "rate",
  "faayda", "fayda", "faida", "faaida", "munafa", "profit", "worth", "nuksan", "nuksaan", "loss",
  "भाड़ा", "भाडा", "भाड़े", "भाडे", "किराया", "लोड", "फायदा", "फ़ायदा", "मुनाफ़ा", "मुनाफा", "नुकसान", "नुक़सान",
  "కిరాయి", "బాడుగ", "లోడ్", "లాభం", "నష్టం",
  "வாடகை", "லோடு", "லாபம்", "நஷ்டம்",
  "ಬಾಡಿಗೆ", "ಲೋಡ್", "ಲಾಭ", "ನಷ್ಟ",
  "ভাড়া", "লোড", "লাভ", "ক্ষতি",
  "ભાડું", "ભાડુ", "લોડ", "ફાયદો", "નુકસાન",
  "വാടക", "ലോഡ്", "ലാഭം", "നഷ്ടം",
  "کرایہ", "لوڈ", "فائدہ", "نقصان",
];
/** Kept in one Unicode form, like the text they are looked for in. */
const ABOUT_LOAD = ABOUT_LOAD_RAW.map((w) => w.normalize("NFC"));
const KM_WORDS = ["km", "kms", "kilometer", "kilometre", "kilometers", "kilometres", "किलोमीटर", "किमी", "కిలోమీటర్లు", "కిలోమీటర్", "కిమీ", "கிலோமீட்டர்", "கிமீ", "ಕಿಲೋಮೀಟರ್", "ಕಿಮೀ", "কিলোমিটার", "কিমি", "કિલોમીટર", "કિમી", "കിലോമീറ്റർ", "കിമീ", "کلومیٹر"];
const DAY_WORDS = ["din", "dino", "day", "days", "दिन", "రోజులు", "రోజు", "நாள்", "நாட்கள்", "ದಿನ", "ದಿನಗಳು", "দিন", "દિવસ", "ദിവസം", "دن"];
const EMPTY_WORDS = ["khaali", "khali", "empty", "खाली", "ఖాళీ", "காலி", "ಖಾಲಿ", "খালি", "ખાલી", "ഒഴിഞ്ഞ", "കാലി", "خالی"];
const THOUSAND = ["hazar", "hazaar", "hajar", "thousand", "k", "हज़ार", "हजार", "వేలు", "వేల", "ஆயிரம்", "ಸಾವಿರ", "হাজার", "હજાર", "ആയിരം", "ہزار"];
const LAKH = ["lakh", "lac", "लाख", "లక్ష", "லட்சம்", "ಲಕ್ಷ", "লাখ", "લાખ", "ലക്ഷം", "لاکھ"];
const PERCENT = ["%", "percent", "pratishat", "प्रतिशत", "శాతం", "சதவீதம்", "ಶೇಕಡ", "শতাংশ", "ટકા", "ശതമാനം", "فیصد"];

interface Num {
  value: number;
  /** The word right after the number (unit, "din", "%"...). */
  next: string;
  /** Digits as said, to match a plate's last digits. */
  raw: string;
}

/** Numbers said with digits ("32,000", "32 hazar", "1.5 lakh"), each with the word after it. */
function numbersIn(text: string): Num[] {
  const tokens = text
    .toLowerCase()
    // "32,000" and "1,50,000" are one number each.
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/₹/g, " ")
    .replace(/(\d)\s*%/g, "$1 %")
    .replace(/(\d)(km|kms|k)\b/g, "$1 $2")
    .split(/[\s,;:!?()"'“”।]+/)
    .filter(Boolean);
  const out: Num[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i].replace(/\.$/, "");
    if (!/^\d+(\.\d+)?$/.test(raw)) continue;
    let value = Number(raw);
    let next = tokens[i + 1] ?? "";
    if (THOUSAND.includes(next)) {
      value *= 1000;
      next = tokens[i + 2] ?? "";
      i++;
    } else if (LAKH.includes(next)) {
      value *= 100_000;
      next = tokens[i + 2] ?? "";
      i++;
    }
    out.push({ value: Math.round(value), next: next.replace(/\.$/, ""), raw });
  }
  return out;
}

export type BhaadaReading = { kind: "bhaada"; input: BhaadaInput } | { kind: "need" } | null;

/** "mh12" for "MH12 AB 7788": the state code and district, the way owners often name a truck. */
const PLATE_START = /^[a-z]{2}\d{1,2}$/;

/**
 * Reads "MH12 Pune se Indore 700 km, 32,000 bhaada, return khaali, 3 din, 5% commission".
 * Null when the sentence is not about a load's price (other questions carry on as before),
 * "need" when it names a bhaada but no km. Km with no bhaada ("kitna bhaada lu?") asks for
 * the price to quote.
 */
export function readBhaada(raw: string, trucks: readonly { id: number; name: string | null; plate: string }[]): BhaadaReading {
  // One form for letters with a dot ("भाड़ा" can be typed two ways).
  const text = raw.normalize("NFC");
  const lower = text.toLowerCase();
  const words = new Set(lower.split(/[\s,.;:!?()"'“”।]+/).filter(Boolean));
  if (!ABOUT_LOAD.some((w) => words.has(w) || (w.length > 4 && lower.includes(w)))) return null;
  const nums = numbersIn(text);
  // Numbers with their own unit are never a plate or the bhaada.
  const kmNum = nums.find((n) => KM_WORDS.includes(n.next)) ?? spokenKm(lower);
  const dayNum = nums.find((n) => DAY_WORDS.includes(n.next)) ?? null;
  const pct = nums.find((n) => PERCENT.includes(n.next)) ?? null;
  const bare = nums.filter((n) => n !== kmNum && n !== dayNum && n !== pct);

  // A truck named by its name, by the last digits of its plate ("4521"), or by its start ("MH12").
  const compact = (plate: string) => plate.toLowerCase().replace(/[^a-z0-9]/g, "");
  const plateNums = (t: { plate: string }) => bare.filter((n) => n.raw.length >= 3 && t.plate.replace(/\D/g, "").endsWith(n.raw));
  const starts = [...words].filter((w) => PLATE_START.test(w));
  const byStart = trucks.filter((t) => starts.some((w) => compact(t.plate).startsWith(w)));
  const named = trucks.filter(
    (t) => (t.name && t.name.length >= 3 && words.has(t.name.toLowerCase())) || plateNums(t).length > 0 || (byStart.length === 1 && byStart[0] === t),
  );
  const truckId = named.length === 1 ? named[0].id : null;
  const plateDigits = new Set(named.flatMap(plateNums));
  const freight =
    bare.filter((n) => !plateDigits.has(n) && n.value >= 1000).sort((a, b) => b.value - a.value)[0] ?? (bare.length ? undefined : spokenFreight(lower, kmNum?.value ?? null)); // words only when no digits were said

  // No km: a bhaada with no distance asks for the km; anything else ("4521 ka bhaada kitna aaya",
  // a question about freight already received) is left to the other questions.
  if (!kmNum) return freight ? { kind: "need" } : null;
  const km = kmNum.value;
  if (km < 1 || km > BHAADA_LIMITS.km || (freight && freight.value > BHAADA_LIMITS.freight)) return { kind: "need" };
  const days = dayNum && dayNum.value >= 1 && dayNum.value <= BHAADA_LIMITS.days ? dayNum.value : null;
  const commissionPct = pct && pct.value >= 0 && pct.value <= BHAADA_LIMITS.commission ? pct.value : 0;
  return {
    kind: "bhaada",
    input: {
      km,
      freightInr: freight?.value ?? null,
      returnEmpty: EMPTY_WORDS.some((w) => words.has(w) || lower.includes(w)),
      days,
      commissionPct,
      truckId,
    },
  };
}

/** "do sau kilometre", "दो सौ किलोमीटर": km said in words (the words right before the km word). */
function spokenKm(lower: string): Num | null {
  const tokens = lower.split(/[\s,;:!?()"'“”।]+/).filter(Boolean);
  const at = tokens.findIndex((t) => KM_WORDS.includes(t));
  if (at <= 0) return null;
  for (let from = Math.max(0, at - 4); from < at; from++) {
    const values = parseNumbers(tokens.slice(from, at).join(" "));
    if (values.length === 1 && Number.isInteger(values[0]) && values[0] >= 1) return { value: values[0], raw: String(values[0]), next: tokens[at] };
  }
  return null;
}

/** "dedh lakh bhaada", "डेढ़ लाख", "pachas hazaar": the bhaada said in words, ₹1,000 or more. */
function spokenFreight(lower: string, km: number | null): Num | undefined {
  const values = parseNumbers(lower).filter((v) => v >= 1000 && v !== km);
  const value = values.length ? Math.max(...values) : undefined;
  return value === undefined ? undefined : { value, raw: String(value), next: "" };
}
