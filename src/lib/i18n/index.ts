// Tiny typed dictionary system (no library). Pure: safe on the server, in client
// components and in tests. The React hook lives in ./LangProvider.tsx.
//
//   t("entry.savedCount", "hi", { count: 2 })  →  "2 सेव हुए"
//
// Lookup order: the chosen language, then English. A key always exists in
// English (MsgKey is derived from it), so t() never returns undefined.

import { DEFAULT_LANG, isAppLang, type AppLang } from "@/lib/langs";
import { bn } from "./dict/bn";
import { en, type Dict, type MsgKey } from "./dict/en";
import { gu } from "./dict/gu";
import { hi } from "./dict/hi";
import { kn } from "./dict/kn";
import { ml } from "./dict/ml";
import { mr } from "./dict/mr";
import { ta } from "./dict/ta";
import { te } from "./dict/te";
import { ur } from "./dict/ur";

export type { Dict, MsgKey };

/** Every dictionary by language code. `satisfies` makes a missing language a type error. */
export const DICTS = { hi, bn, mr, te, ta, gu, ur, kn, ml, en } satisfies Record<AppLang, Dict>;

export type Vars = Record<string, string | number>;

/** Cookie (readable by the server layout for `<html lang dir>`) and localStorage key. */
export const LANG_COOKIE = "gk_lang";
export const LANG_STORAGE_KEY = "gk.lang";

/** Fill {name} placeholders; an unknown placeholder is left as it is so the gap is visible. */
export function format(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole,
  );
}

/** Translate one key into one language, falling back to English. */
export function t(key: MsgKey, lang: AppLang, vars?: Vars): string {
  const own: string | undefined = DICTS[lang]?.[key];
  const text = own && own.trim() !== "" ? own : en[key];
  return format(text, vars);
}

export type Translate = (key: MsgKey, vars?: Vars) => string;

/** A t() bound to one language, handy for passing into components. */
export function translator(lang: AppLang): Translate {
  return (key, vars) => t(key, lang, vars);
}

/** Read a language code from anywhere (cookie, storage, API); anything unknown → null. */
export function parseLang(value: unknown): AppLang | null {
  return isAppLang(value) ? value : null;
}

/** The language to use when nothing was chosen yet. */
export function langOrDefault(value: unknown): AppLang {
  return parseLang(value) ?? DEFAULT_LANG;
}

/** The {placeholders} a template uses, sorted (the dictionary test compares these). */
export function placeholders(template: string): string[] {
  return [...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}
