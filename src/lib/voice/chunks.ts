// Splitting long speech (the evening summary) into pieces small enough for one
// /api/tts request. Shared by the server route (the limit) and the client
// (the split), so both agree. Pure.

/** Longest text one POST /api/tts accepts, in characters. A read-back fits easily. */
export const MAX_TTS_CHARS = 400;

// Sentence ends in our ten languages: . ! ? plus the danda (।), Urdu full stop (۔) and question mark (؟).
// Built with `new RegExp` because the tsconfig target (ES2017) rejects lookbehind literals.
const SENTENCE_END = new RegExp("(?<=[.!?।۔؟])\\s+", "u");
const CLAUSE_END = new RegExp("(?<=[,;،؛])\\s+", "u");

function packPieces(pieces: string[], max: number, out: string[], fallback: (piece: string) => string[]): void {
  let current = "";
  for (const piece of pieces) {
    if (piece.length > max) {
      if (current) out.push(current);
      current = "";
      out.push(...fallback(piece));
      continue;
    }
    const joined = current ? `${current} ${piece}` : piece;
    if (joined.length <= max) current = joined;
    else {
      out.push(current);
      current = piece;
    }
  }
  if (current) out.push(current);
}

/** Last resort for one huge clause: cut at spaces (or hard-cut a single giant word). */
function cutWords(text: string, max: number): string[] {
  const out: string[] = [];
  packPieces(text.split(/\s+/), max, out, (word) => word.match(new RegExp(`[^]{1,${max}}`, "gu")) ?? []);
  return out;
}

/**
 * Splits `text` into chunks of at most `max` characters, at sentence ends
 * first, then at commas, then at spaces, so each chunk still sounds natural.
 * Whitespace is normalised; empty text gives [].
 */
export function chunkSpeech(text: string, max = MAX_TTS_CHARS): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= max) return [clean];
  const out: string[] = [];
  packPieces(clean.split(SENTENCE_END), max, out, (sentence) => {
    const inner: string[] = [];
    packPieces(sentence.split(CLAUSE_END), max, inner, (clause) => cutWords(clause, max));
    return inner;
  });
  return out;
}
