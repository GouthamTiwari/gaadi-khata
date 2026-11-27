// What the app says back. Romanised Hindi (and romanised Telugu when the
// driver's chip is Telugu), matching the read-back style in PROJECT_CONTEXT.
// Every clarify result carries one of these as `question`.
import type { Category, Lang, ParseResult } from "@/lib/types";
import { amountToWords } from "./numbers";

type Spoken = "hi" | "te";
const spoken = (lang: Lang): Spoken => (lang === "te" ? "te" : "hi");

const CATEGORY_LABELS: Record<Spoken, Record<Category, string>> = {
  hi: {
    diesel: "Diesel", toll: "Toll", driver_advance: "Advance", loading_unloading: "Loading", repair: "Repair",
    food: "Khana", police_rto: "Police", parking: "Parking", freight_received: "Bhada", other: "Doosra kharcha",
  },
  te: {
    diesel: "Diesel", toll: "Toll", driver_advance: "Advance", loading_unloading: "Hamali", repair: "Repair",
    food: "Bhojanam", police_rto: "Police", parking: "Parking", freight_received: "Kiraya", other: "Itara kharchu",
  },
};

/** Spoken name of a category ("Khana", "Bhojanam"). */
export function categoryLabel(category: Category, lang: Lang = "hi"): string {
  return CATEGORY_LABELS[spoken(lang)][category];
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Diesel ke kitne paise diye?" / "Kitne paise diye?" */
export function askAmount(lang: Lang, category?: Category): string {
  const label = category ? categoryLabel(category, lang) : "";
  if (spoken(lang) === "te") {
    if (category === "freight_received") return "Kiraya entha vachindi?";
    return label ? `${label} ki entha ichcharu?` : "Entha ichcharu?";
  }
  if (category === "freight_received") return "Kitna bhada mila?";
  return label ? `${label} ke kitne paise diye?` : "Kitne paise diye?";
}

/** "Baarah hazaar ya saadhe baarah hazaar?" */
export function askWhichAmount(lang: Lang, a: number, b: number): string {
  const [x, y] = [amountToWords(a, lang), amountToWords(b, lang)];
  return spoken(lang) === "te" ? `${capitalise(x)} aa, leka ${y} aa?` : `${capitalise(x)} ya ${y}?`;
}

/** "Ye trip ka kharcha hai ya personal?" */
export function askPersonal(lang: Lang): string {
  return spoken(lang) === "te" ? "Idi trip kharchu aa, leka personal aa?" : "Ye trip ka kharcha hai ya personal?";
}

/** "Paanch sau rupaye kis cheez ke liye?" */
export function askCategory(lang: Lang, amount?: number): string {
  if (spoken(lang) === "te") {
    return amount ? `${capitalise(amountToWords(amount, lang))} rupayalu deniki ichcharu?` : "Deniki ichcharu?";
  }
  return amount ? `${capitalise(amountToWords(amount, lang))} rupaye kis cheez ke liye?` : "Kis cheez ke paise the?";
}

const WHEN_PHRASES: Record<Spoken, Record<string, string>> = {
  hi: { yesterday: "Kal wala", today: "Aaj wala", day_before_yesterday: "Parson wala", last: "Pichhla" },
  te: { yesterday: "Ninnati", today: "Ivalti", day_before_yesterday: "Monnati", last: "Mundu" },
};

/** Confirmation before cancelling: "Kal wala do hazaar ka Advance cancel karein?" */
export function askCancel(lang: Lang, target: NonNullable<ParseResult["target"]>): string {
  const s = spoken(lang);
  const parts: string[] = [];
  if (target.when) parts.push(WHEN_PHRASES[s][target.when] ?? "");
  if (target.amount_inr) parts.push(s === "te" ? `${amountToWords(target.amount_inr, lang)} rupayala` : `${amountToWords(target.amount_inr, lang)} ka`);
  if (target.category) parts.push(categoryLabel(target.category, lang));
  const what = parts.filter(Boolean).join(" ") || (s === "te" ? "Aa entry" : "Wo entry");
  return `${capitalise(what)} ${s === "te" ? "cancel cheyyala?" : "cancel karein?"}`;
}

/** Fixed replies for results that are not questions (PROJECT_CONTEXT section 4). */
export const REPLIES: Record<"empty" | "unrecognised" | "no_expense", Record<Spoken, string>> = {
  empty: { hi: "Kuch sunai nahi diya, phir se boliye", te: "Emi vinipinchaledu, malli cheppandi" },
  unrecognised: { hi: "Awaaz saaf nahi aayi, phir se boliye", te: "Sariga vinipinchaledu, malli cheppandi" },
  no_expense: { hi: "Theek hai, koi entry nahi", te: "Sare, entry emi ledu" },
};

export function reply(kind: keyof typeof REPLIES, lang: Lang = "hi"): string {
  return REPLIES[kind][spoken(lang)];
}
