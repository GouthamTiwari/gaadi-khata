// Pure navigation helpers (tested in tests/ui-screens.test.ts).

import { homeFor } from "./account-checks";

/**
 * The tab whose href is the longest prefix of the path, so on /owner/fleet the
 * Fleet tab is active and not Today (/owner), which is also a prefix.
 */
export function activeTab(items: readonly { href: string }[], path: string): string | null {
  let best: string | null = null;
  for (const { href } of items) {
    const match = path === href || path.startsWith(`${href}/`);
    if (match && (best === null || href.length > best.length)) best = href;
  }
  return best;
}

/**
 * The tab to light up: the one just tapped while its page is still on the way (so a tap
 * answers at once and is not tapped again), else the one for the page shown. A tap is
 * forgotten once the path changes, or when it was tapped on the page already shown.
 */
export function shownTab(pathActive: string | null, tapped: { href: string; from: string } | null, path: string): string | null {
  if (tapped && tapped.from === path && tapped.href !== pathActive) return tapped.href;
  return pathActive;
}

/**
 * Where a screen for `want` should send the user after GET /api/me answered.
 * Signed out (401) or removed (403) → the welcome page; the other role → its
 * own screen; null = stay (signed in with the right role, or a network/server
 * problem the screen shows with a retry).
 */
export function sessionRedirect(status: number, role: unknown, want: "owner" | "driver"): string | null {
  if (status === 401 || status === 403) return "/";
  if (status >= 200 && status < 300 && role !== want) return homeFor(role);
  return null;
}
