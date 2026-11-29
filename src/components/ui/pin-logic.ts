// Pure helpers behind PinField, kept apart so they are unit-tested in node.

/** First code point of "0" in each Indian script's digit block (plus Arabic-Indic for Urdu). */
const DIGIT_ZEROS = [
  0x0966, // Devanagari ०
  0x09e6, // Bengali ০
  0x0a66, // Gurmukhi ੦
  0x0ae6, // Gujarati ૦
  0x0b66, // Odia ୦
  0x0be6, // Tamil ௦
  0x0c66, // Telugu ౦
  0x0ce6, // Kannada ೦
  0x0d66, // Malayalam ൦
  0x0660, // Arabic-Indic ٠
  0x06f0, // Extended Arabic-Indic ۰ (Urdu keyboards)
];

/** Turn any Indian-script or Arabic-Indic digit into its ASCII digit; leave other characters alone. */
export function toAsciiDigits(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    const zero = DIGIT_ZEROS.find((z) => code >= z && code <= z + 9);
    out += zero === undefined ? ch : String(code - zero);
  }
  return out;
}

/**
 * What a PIN box keeps from typed or pasted text: digits only (native digits
 * converted), at most `length`. "12-34", "१२३४" and " 1 2 3 4 " all give "1234".
 */
export function sanitizePin(raw: string, length = 4): string {
  return toAsciiDigits(raw).replace(/\D/g, "").slice(0, length);
}

/** Which of the boxes shows the "you are typing here" ring: the next empty one, or the last. */
export function activeBox(value: string, length = 4): number {
  return Math.min(value.length, length - 1);
}
