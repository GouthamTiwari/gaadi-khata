// The ten app languages (docs/V2_CONTRACT.md §1): the top 9 Indian languages
// by speakers plus English. The user picks one; every screen then uses only it.

export const APP_LANGS = [
  { code: "hi", name: "हिन्दी", english: "Hindi", bcp47: "hi-IN", rtl: false, parser: "full" },
  { code: "bn", name: "বাংলা", english: "Bengali", bcp47: "bn-IN", rtl: false, parser: "basic" },
  { code: "mr", name: "मराठी", english: "Marathi", bcp47: "mr-IN", rtl: false, parser: "basic" },
  { code: "te", name: "తెలుగు", english: "Telugu", bcp47: "te-IN", rtl: false, parser: "full" },
  { code: "ta", name: "தமிழ்", english: "Tamil", bcp47: "ta-IN", rtl: false, parser: "basic" },
  { code: "gu", name: "ગુજરાતી", english: "Gujarati", bcp47: "gu-IN", rtl: false, parser: "basic" },
  { code: "ur", name: "اردو", english: "Urdu", bcp47: "ur-IN", rtl: true, parser: "basic" },
  { code: "kn", name: "ಕನ್ನಡ", english: "Kannada", bcp47: "kn-IN", rtl: false, parser: "basic" },
  { code: "ml", name: "മലയാളം", english: "Malayalam", bcp47: "ml-IN", rtl: false, parser: "basic" },
  { code: "en", name: "English", english: "English", bcp47: "en-IN", rtl: false, parser: "full" },
] as const;

export type AppLang = (typeof APP_LANGS)[number]["code"];

export const DEFAULT_LANG: AppLang = "hi";

export function isAppLang(value: unknown): value is AppLang {
  return typeof value === "string" && APP_LANGS.some((l) => l.code === value);
}

export function langInfo(code: AppLang) {
  return APP_LANGS.find((l) => l.code === code) ?? APP_LANGS[0];
}

/** Text direction for a language: Urdu is right-to-left, the rest left-to-right. */
export function dirFor(code: AppLang): "rtl" | "ltr" {
  return langInfo(code).rtl ? "rtl" : "ltr";
}
