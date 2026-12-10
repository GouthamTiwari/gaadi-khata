// Sign-in flow shared by login, demo and the two sign-ups. Server-only.

import { getDb, type DB } from "@/lib/db";
import { jsonError } from "@/lib/auth/http";
import { clientAddress, lockRemainingMs, recordGoodPin, recordWrongPin } from "@/lib/auth/lockout";
import { burnPinCheck, verifyPin } from "@/lib/auth/pin";
import { sessionCookie } from "@/lib/auth/session";
import { removedResponse } from "@/lib/auth/guard";
import { publicFleet, publicUser } from "@/lib/auth/views";
import { getFleet, getUserByUsername, type Fleet, type User } from "@/lib/repo";

/** `{ user, fleet }` plus the session cookie. */
export function signedInResponse(request: Request, user: User, fleet: Fleet, status = 200): Response {
  return Response.json(
    { user: publicUser(user), fleet: publicFleet(fleet, user.role === "owner") },
    { status, headers: { "Set-Cookie": sessionCookie(request, user.id) } },
  );
}

function lockedResponse(ms: number): Response {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  return Response.json(
    { error: "locked", message: `Too many wrong PINs. Try again in ${seconds} seconds`, retryAfterSec: seconds },
    { status: 429, headers: { "Retry-After": String(seconds) } },
  );
}

/**
 * Username + PIN → response. Order matters:
 * 1. a locked username gets 429 even with the right PIN;
 * 2. a wrong PIN (or unknown username, same answer and same time) gets 401,
 *    and every fifth wrong one locks the username, longer each time (429; lockout.ts);
 *    many wrong PINs from one address lock that address too;
 * 3. the right PIN for a removed driver gets 403 "removed".
 * `username` and `pin` are already cleaned.
 */
export function loginWithPin(request: Request, username: string, pin: string, db: DB = getDb()): Response {
  const now = Date.now();
  const address = clientAddress(request);
  const lockedMs = lockRemainingMs(username, now, db, address);
  if (lockedMs > 0) return lockedResponse(lockedMs);

  const user = getUserByUsername(username, db);
  const ok = user ? verifyPin(pin, user) : (burnPinCheck(pin), false);
  if (!ok || !user) {
    const { lockedMs: nowLocked } = recordWrongPin(username, now, db, address);
    if (nowLocked > 0) return lockedResponse(nowLocked);
    return jsonError(401, "wrong_pin", "Username or PIN is wrong");
  }
  recordGoodPin(username, db);
  return finishSignIn(request, user, db);
}

/** Signs in a known user (demo buttons skip the PIN). Removed drivers get 403. */
export function finishSignIn(request: Request, user: User, db: DB = getDb()): Response {
  if (user.status !== "active") return removedResponse();
  const fleet = getFleet(user.fleet_id, db);
  if (!fleet) return jsonError(500, "server_error", "Account has no fleet");
  return signedInResponse(request, user, fleet);
}
