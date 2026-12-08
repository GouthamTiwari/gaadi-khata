// The last step before a sentence goes to ElevenLabs. English amounts are written
// out the way people in India say them, so "1,10,124" is "one lakh ten thousand…"
// and never "one, ten, one hundred twenty-four". Hindi and Telugu arrive in words
// already (numbers.ts); the other languages keep their digits, which the model
// reads in the language it is told to speak. The screen keeps the digits.

import type { AppLang } from "@/lib/langs";

const ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function below100(n: number): string {
  if (n < 20) return ONES[n];
  return n % 10 === 0 ? TENS[n / 10] : `${TENS[Math.floor(n / 10)]}-${ONES[n % 10]}`;
}

/** 110124 → "one lakh ten thousand one hundred and twenty-four". */
export function englishWords(n: number): string {
  if (n < 100) return below100(n);
  const parts: string[] = [];
  let rest = n;
  for (const [size, word] of [[10_000_000, "crore"], [100_000, "lakh"], [1000, "thousand"], [100, "hundred"]] as const) {
    const count = Math.floor(rest / size);
    rest %= size;
    if (count > 0) parts.push(`${englishWords(count)} ${word}`);
  }
  if (rest > 0) parts.push(`and ${below100(rest)}`);
  return parts.join(" ");
}

/** Numbers on their own; the digits of a plate ("TS09AB1234") are left alone. */
const NUMBER = /(?<![\p{L}\d])\d[\d,]*(?:\.\d+)?(?![\p{L}\d])/gu;

/** At the start of a read-back "Toll," is easily heard as "Total,"; people say "toll tax" anyway. */
const TOLL: Partial<Record<AppLang, [RegExp, string]>> = {
  en: [/(^|[;.] )Toll,/g, "$1Toll tax,"],
  hi: [/(^|[;।] )टोल,/g, "$1टोल टैक्स,"],
  mr: [/(^|[;.] )टोल,/g, "$1टोल टॅक्स,"],
  gu: [/(^|[;.] )ટોલ,/g, "$1ટોલ ટેક્સ,"],
  ur: [/(^|[؛۔] )ٹول،/g, "$1ٹول ٹیکس،"],
};

export function speakable(original: string, lang: AppLang): string {
  const toll = TOLL[lang];
  const text = toll ? original.replace(toll[0], toll[1]) : original;
  if (lang !== "en") return text;
  return text.replace(NUMBER, (raw) => {
    const trailing = raw.endsWith(",") ? "," : "";
    const [whole, fraction] = raw.replace(/,/g, "").split(".");
    // A long run of digits without commas is a number to spell, not an amount.
    if (whole.length > 9 || (whole.length > 1 && whole.startsWith("0"))) return raw;
    const point = fraction ? ` point ${[...fraction].map((d) => ONES[Number(d)]).join(" ")}` : "";
    return `${englishWords(Number(whole))}${point}${trailing}`;
  });
}
