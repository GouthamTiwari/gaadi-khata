// Tiny typed dictionary system (no library), with all ten dictionaries: for the
// server and tests. Browser code must not import this file, only ./core and the
// React hook in ./LangProvider.tsx, or every page would carry ten languages.
//
//   t("entry.savedCount", "hi", { count: 2 })  →  "2 सेव हुए"
//
// Lookup order: the chosen language, then English. A key always exists in
// English (MsgKey is derived from it), so t() never returns undefined.

import type { AppLang } from "@/lib/langs";
import { translatorFor, type Dict, type MsgKey, type Translate, type Vars } from "./core";
import { bn } from "./dict/bn";
import { en } from "./dict/en";
import { gu } from "./dict/gu";
import { hi } from "./dict/hi";
import { kn } from "./dict/kn";
import { ml } from "./dict/ml";
import { mr } from "./dict/mr";
import { ta } from "./dict/ta";
import { te } from "./dict/te";
import { ur } from "./dict/ur";

export * from "./core";

/** Every dictionary by language code. `satisfies` makes a missing language a type error. */
export const DICTS = { hi, bn, mr, te, ta, gu, ur, kn, ml, en } satisfies Record<AppLang, Dict>;

/** Translate one key into one language, falling back to English. */
export function t(key: MsgKey, lang: AppLang, vars?: Vars): string {
  return translator(lang)(key, vars);
}

/** A t() bound to one language, handy for passing into components. */
export function translator(lang: AppLang): Translate {
  return translatorFor(DICTS[lang] ?? {});
}
