// The app's two looks. "classic" is the dark look the finals were built in;
// "bahi" is cream bahi-khata paper with dark ink. Only colours, type and a few
// small moments change: every screen, feature and API is the same.
// The choice lives in the gk_ui cookie, read by the server layout so the first
// HTML already has the right look (no flash).

export const UI_COOKIE = "gk_ui";
export const LOOKS = ["classic", "bahi"] as const;
export type Look = (typeof LOOKS)[number];
/** The look on this branch when nothing was picked. */
export const DEFAULT_LOOK: Look = "bahi";

export function parseLook(value: unknown): Look {
  return LOOKS.includes(value as Look) ? (value as Look) : DEFAULT_LOOK;
}

/** Browser bar colour per look (the page background). */
export const THEME_COLOR: Record<Look, string> = { classic: "#06141B", bahi: "#FBF5E9" };

const ONE_YEAR_S = 60 * 60 * 24 * 365;

/** Saves the look on this device; the caller refreshes so the server layout re-renders. */
export function saveLook(look: Look): void {
  document.cookie = `${UI_COOKIE}=${look}; path=/; max-age=${ONE_YEAR_S}; samesite=lax`;
  document.documentElement.dataset.ui = look;
}
