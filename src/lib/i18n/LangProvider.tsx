"use client";

// The chosen UI language for the whole app.
//
// Where it comes from, in order:
//   1. the `gk_lang` cookie, read by the server layout, so the first HTML is
//      already in the right language and <html lang dir> is right (no flash);
//   2. localStorage (`gk.lang`), for a browser that has storage but lost the cookie;
//   3. nothing chosen yet → DEFAULT_LANG for text, `chosen: false` so the
//      welcome screen asks first.
// A signed-in user's stored language (GET /api/me → user.lang) is applied by
// the screen that fetched it, through setLang. This device's explicit choice
// wins over the account's: a judge who picks English and taps "Driver Raju"
// (a Telugu account) keeps English.
//
// The voice language (what the app listens for and speaks in) is separate and
// follows the screen's language until someone picks another one: a driver can
// read the screen in English and speak Telugu. It is kept in localStorage
// (`gk.voiceLang`, a code or "same") and on the account; speech runs only in
// the browser, so the server never needs it for the first HTML.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_LANG, dirFor, type AppLang } from "@/lib/langs";
import { LANG_COOKIE, LANG_STORAGE_KEY, parseLang, translatorFor, VOICE_STORAGE_KEY, type Dict, type Translate } from "./core";

/** Each language is its own small download, fetched only when someone picks it. */
const LOAD: Record<AppLang, () => Promise<Dict>> = {
  hi: () => import("./dict/hi").then((m) => m.hi),
  bn: () => import("./dict/bn").then((m) => m.bn),
  mr: () => import("./dict/mr").then((m) => m.mr),
  te: () => import("./dict/te").then((m) => m.te),
  ta: () => import("./dict/ta").then((m) => m.ta),
  gu: () => import("./dict/gu").then((m) => m.gu),
  ur: () => import("./dict/ur").then((m) => m.ur),
  kn: () => import("./dict/kn").then((m) => m.kn),
  ml: () => import("./dict/ml").then((m) => m.ml),
  en: () => import("./dict/en").then((m) => m.en),
};

export interface LangState {
  lang: AppLang;
  /** False until the user has picked a language on this device. */
  chosen: boolean;
  dir: "rtl" | "ltr";
  t: Translate;
  setLang: (lang: AppLang) => void;
  /** Use a signed-in account's language, but only if nothing was picked on this device. */
  adoptLang: (lang: unknown) => void;
  /** The language the app listens and speaks in: the picked one, else the screen's. */
  voiceLang: AppLang;
  /** The voice language picked on its own, or null when it follows the screen's language. */
  voiceChoice: AppLang | null;
  /** Pick the voice language; null = follow the screen's language. */
  setVoiceLang: (lang: AppLang | null) => void;
  /** Use a signed-in account's voice language, but only if nothing was picked on this device. */
  adoptVoiceLang: (lang: unknown) => void;
}

const fallback: LangState = {
  lang: DEFAULT_LANG,
  chosen: false,
  dir: dirFor(DEFAULT_LANG),
  t: translatorFor({}),
  setLang: () => {},
  adoptLang: () => {},
  voiceLang: DEFAULT_LANG,
  voiceChoice: null,
  setVoiceLang: () => {},
  adoptVoiceLang: () => {},
};

const LangContext = createContext<LangState>(fallback);

const ONE_YEAR_S = 60 * 60 * 24 * 365;

function readStoredLang(): AppLang | null {
  try {
    return parseLang(window.localStorage.getItem(LANG_STORAGE_KEY));
  } catch {
    return null; // private mode or storage blocked
  }
}

/** The voice language picked on this device: a code, "same" (follow the screen), or undefined (never picked). */
function readStoredVoice(): AppLang | null | undefined {
  try {
    const raw = window.localStorage.getItem(VOICE_STORAGE_KEY);
    if (raw === "same") return null;
    return parseLang(raw) ?? undefined;
  } catch {
    return undefined;
  }
}

function persistVoice(choice: AppLang | null) {
  try {
    window.localStorage.setItem(VOICE_STORAGE_KEY, choice ?? "same");
  } catch {
    // storage blocked: the choice lasts until the page is closed
  }
}

function persistLang(lang: AppLang) {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // storage blocked: the cookie below still carries the choice
  }
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=${ONE_YEAR_S}; samesite=lax`;
}

/** Keep <html lang dir> in step on the client (the server sets them on first load). */
function applyToDocument(lang: AppLang) {
  const root = document.documentElement;
  root.lang = lang;
  root.dir = dirFor(lang);
}

interface LangProviderProps {
  initial: AppLang | null;
  /** The texts of `initial` (or the default language), sent with the page by the server layout. */
  dict: Dict;
  children: React.ReactNode;
}

export function LangProvider({ initial, dict, children }: LangProviderProps) {
  // Language and texts change together, so a screen never mixes two languages.
  const [{ lang, texts }, setCurrent] = useState<{ lang: AppLang; texts: Dict }>({ lang: initial ?? DEFAULT_LANG, texts: dict });
  const newest = useRef(0);
  const [chosen, setChosen] = useState(initial !== null);

  const setLang = useCallback((next: AppLang) => {
    const request = ++newest.current;
    persistLang(next);
    setChosen(true);
    LOAD[next]()
      .then((loaded) => {
        if (request !== newest.current) return; // another language was picked meanwhile
        applyToDocument(next);
        setCurrent({ lang: next, texts: loaded });
      })
      .catch(() => {
        // No network: the choice is saved and the next page load shows it.
      });
  }, []);

  // No cookie: fall back to localStorage after mount (it does not exist on the server).
  useEffect(() => {
    if (initial !== null) return;
    const stored = readStoredLang();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of browser-only storage
    if (stored) setLang(stored);
  }, [initial, setLang]);

  const adoptLang = useCallback(
    (account: unknown) => {
      const parsed = parseLang(account);
      if (parsed && !chosen && !readStoredLang()) setLang(parsed);
    },
    [chosen, setLang],
  );

  // The voice language: null = follow the screen's language.
  const [voiceChoice, setVoiceChoice] = useState<AppLang | null>(null);
  useEffect(() => {
    const stored = readStoredVoice();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of browser-only storage
    if (stored !== undefined) setVoiceChoice(stored);
  }, []);

  const setVoiceLang = useCallback((next: AppLang | null) => {
    const choice = parseLang(next);
    persistVoice(choice);
    setVoiceChoice(choice);
  }, []);

  // Not saved on the device: the account stays the source until this phone picks one itself.
  const adoptVoiceLang = useCallback((account: unknown) => {
    if (readStoredVoice() !== undefined) return; // this device already chose
    setVoiceChoice(parseLang(account));
  }, []);

  const voiceLang = voiceChoice ?? lang;
  const value = useMemo<LangState>(
    () => ({
      lang,
      chosen,
      dir: dirFor(lang),
      t: translatorFor(texts),
      setLang,
      adoptLang,
      voiceLang,
      voiceChoice,
      setVoiceLang,
      adoptVoiceLang,
    }),
    [lang, texts, chosen, setLang, adoptLang, voiceLang, voiceChoice, setVoiceLang, adoptVoiceLang],
  );

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

/** The current language, a bound t(), and setLang. Works without a provider (default language). */
export function useLang(): LangState {
  return useContext(LangContext);
}
