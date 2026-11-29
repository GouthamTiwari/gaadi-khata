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

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { DEFAULT_LANG, dirFor, type AppLang } from "@/lib/langs";
import { LANG_COOKIE, LANG_STORAGE_KEY, parseLang, translator, type Translate } from "./index";

export interface LangState {
  lang: AppLang;
  /** False until the user has picked a language on this device. */
  chosen: boolean;
  dir: "rtl" | "ltr";
  t: Translate;
  setLang: (lang: AppLang) => void;
  /** Use a signed-in account's language, but only if nothing was picked on this device. */
  adoptLang: (lang: unknown) => void;
}

const fallback: LangState = {
  lang: DEFAULT_LANG,
  chosen: false,
  dir: dirFor(DEFAULT_LANG),
  t: translator(DEFAULT_LANG),
  setLang: () => {},
  adoptLang: () => {},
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

export function LangProvider({ initial, children }: { initial: AppLang | null; children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLang>(initial ?? DEFAULT_LANG);
  const [chosen, setChosen] = useState(initial !== null);

  // No cookie: fall back to localStorage after mount (it does not exist on the server).
  useEffect(() => {
    if (initial !== null) return;
    const stored = readStoredLang();
    if (!stored) return;
    persistLang(stored); // restore the cookie for the next server render
    applyToDocument(stored);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of browser-only storage
    setLangState(stored);
    setChosen(true);
  }, [initial]);

  const setLang = useCallback((next: AppLang) => {
    persistLang(next);
    applyToDocument(next);
    setLangState(next);
    setChosen(true);
  }, []);

  const adoptLang = useCallback(
    (account: unknown) => {
      const parsed = parseLang(account);
      if (parsed && !chosen && !readStoredLang()) setLang(parsed);
    },
    [chosen, setLang],
  );

  const value = useMemo<LangState>(
    () => ({ lang, chosen, dir: dirFor(lang), t: translator(lang), setLang, adoptLang }),
    [lang, chosen, setLang, adoptLang],
  );

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

/** The current language, a bound t(), and setLang. Works without a provider (default language). */
export function useLang(): LangState {
  return useContext(LangContext);
}
