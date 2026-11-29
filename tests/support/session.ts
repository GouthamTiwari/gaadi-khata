// Test helper: requests that carry a real signed session cookie, so the
// guarded routes (Task 16) see a signed-in user. The token is signed with the
// secret of the current DATA_DIR, exactly as the login route would sign it.
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth/session";
import { getUserByUsername } from "@/lib/repo";

/** The Cookie header value for a seeded (or created) username. */
export function cookieFor(username: string): string {
  const user = getUserByUsername(username);
  if (!user) throw new Error(`test user ${username} does not exist`);
  return `${SESSION_COOKIE}=${createSessionToken(user.id)}`;
}

/** A Request signed in as `username` (default: the demo owner). */
export function signedIn(username: string, url: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  headers.set("cookie", cookieFor(username));
  return new Request(url, { ...init, headers });
}
