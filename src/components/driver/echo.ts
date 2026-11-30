// The phone's speaker can leak the app's own question back into the mic that
// starts listening right after it ("What were the 2,000 rupees for?" heard as
// the answer), which made the app ask the same thing twice. An "answer" that
// is mostly the words the app just said is that echo, not the driver.
// Short real answers ("haan", "ठीक है", "12,500") are never treated as echo.

const MIN_WORDS = 3;
const OVERLAP = 0.7;

function words(text: string): string[] {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** True when `heard` is (mostly) the app's own last spoken line coming back through the mic. */
export function isEcho(heard: string, lastSpoken: string | null): boolean {
  if (!lastSpoken) return false;
  const h = words(heard);
  if (h.length < MIN_WORDS) return false;
  const spoken = new Set(words(lastSpoken));
  const hits = h.filter((w) => spoken.has(w)).length;
  return hits / h.length >= OVERLAP;
}
