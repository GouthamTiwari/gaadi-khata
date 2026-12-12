// The parts of the dictionary system that need no dictionary but English, so a
// browser page can use them without downloading all ten languages.

import { DEFAULT_LANG, isAppLang, type AppLang } from "@/lib/langs";
import { en, type Dict, type MsgKey } from "./dict/en";

export type { Dict, MsgKey };

export type Vars = Record<string, string | number>;

/** Cookie (readable by the server layout for `<html lang dir>`) and localStorage key. */
export const LANG_COOKIE = "gk_lang";
export const LANG_STORAGE_KEY = "gk.lang";
/** The voice language on this device: a code, or "same" to follow the screen's language. */
export const VOICE_STORAGE_KEY = "gk.voiceLang";

/** Fill {name} placeholders; an unknown placeholder is left as it is so the gap is visible. */
export function format(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole,
  );
}

/** Keeps an amount in one piece inside right-to-left text: "₹500", never "500₹". Invisible characters. */
export function ltr(text: string): string {
  return `⁦${text}⁩`;
}

/** Urdu texts are right-to-left, so the amounts put into them need ltr(). */
function forRtl(vars: Vars | undefined): Vars | undefined {
  if (!vars) return vars;
  return Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, typeof v === "string" && v.includes("₹") ? ltr(v) : v]));
}

const SINGULAR: Record<string, string> = { days: "day", trips: "trip", entries: "entry" };

/** Only English needs this: "1 days" → "1 day". */
function tidyEnglish(text: string): string {
  return text.replace(/(^|[^\d,.])1 (days|trips|entries)\b/g, (_, before: string, noun: string) => `${before}1 ${SINGULAR[noun]}`);
}

export type Translate = (key: MsgKey, vars?: Vars) => string;

/** A t() over one dictionary; a missing or empty text falls back to English. */
export function translatorFor(dict: Partial<Dict>): Translate {
  const rtl = /[؀-ۿ]/.test(dict["app.name"] ?? "");
  return (key, vars) => {
    const own = dict[key];
    return own && own.trim() !== "" && own !== en[key] ? format(own, rtl ? forRtl(vars) : vars) : tidyEnglish(format(en[key], vars));
  };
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
