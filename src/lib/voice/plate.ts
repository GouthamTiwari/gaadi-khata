// Vehicle numbers and other codes, read character by character with short
// pauses (docs/V2_CONTRACT.md §2). "TS08 UA 4521" must never become "four
// thousand five hundred twenty one": letters are said as letter names and
// digits one by one in the listener's language, and each group is followed by
// a comma so the voice pauses there.
//   Hindi:   "टी एस, शून्य आठ, यू ए, चार पाँच दो एक"
//   English: "T S, zero eight, U A, four five two one"
import type { AppLang } from "@/lib/langs";
import { LATIN_LETTERS, lexicon } from "./lexicon";

/** Splits a code into runs of letters and runs of digits; spaces, dashes and dots only separate. */
export function codeGroups(code: string): string[] {
  return code.toUpperCase().match(/[A-Z]+|[0-9]+/g) ?? [];
}

function spellGroup(group: string, lang: AppLang): string {
  const lex = lexicon(lang);
  return [...group]
    .map((ch) => {
      if (ch >= "0" && ch <= "9") return lex.digits[Number(ch)];
      return lex.letters ? lex.letters[LATIN_LETTERS.indexOf(ch)] : ch;
    })
    .join(" ");
}

/**
 * Any code (plate, trip id, join code) spelled for the voice. Text with no
 * Latin letters or digits at all is returned trimmed, unchanged.
 */
export function speakCode(code: string, lang: AppLang): string {
  const groups = codeGroups(code);
  if (!groups.length) return code.trim();
  return groups.map((g) => spellGroup(g, lang)).join(lexicon(lang).comma);
}

/** A vehicle number: `speakPlate("TS08 UA 4521", "hi")` → "टी एस, शून्य आठ, यू ए, चार पाँच दो एक". */
export function speakPlate(plate: string, lang: AppLang): string {
  return speakCode(plate, lang);
}
