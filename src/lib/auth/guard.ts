// Route guards: who is signed in, and may they see this truck or entry?
// Server-only. Every guarded route starts with requireUser().
//
// Answers (all JSON { error, message }):
//   401 signed_out     no cookie, a cookie we did not sign, expired, or the user is gone
//   403 removed        the owner removed this driver (his cookie stops working at once)
//   403 wrong_role     an owner on a driver-only route or the other way round
//   403 not_your_truck a driver asking about another truck of his own fleet
//   404 not_found      anything in another fleet (ids of other fleets are never confirmed)

import { getDb, type DB } from "@/lib/db";
import { jsonError } from "@/lib/auth/http";
import { clearedSessionCookie, readCookie, readSessionToken, SESSION_COOKIE } from "@/lib/auth/session";
import { getFleet, getTruck, getUser, type Fleet, type Role, type Truck, type User } from "@/lib/repo";

export interface SignedIn {
  user: User;
  fleet: Fleet;
}

export type Guarded<T> = { ok: true; value: T } | { ok: false; response: Response };

function fail<T>(response: Response): Guarded<T> {
  return { ok: false, response };
}

export function signedOut(request: Request, hadCookie: boolean): Response {
  // A bad or stale cookie is cleared so the browser stops sending it.
  const headers = hadCookie ? { "Set-Cookie": clearedSessionCookie(request) } : undefined;
  return jsonError(401, "signed_out", "Please sign in", headers);
}

export function removedResponse(): Response {
  return jsonError(403, "removed", "This driver was removed from the fleet by the owner");
}

/** The signed-in, active user (and fleet), optionally of one role. */
export function requireUser(request: Request, role?: Role, db: DB = getDb()): Guarded<SignedIn> {
  const token = readCookie(request, SESSION_COOKIE);
  const claims = readSessionToken(token);
  const user = claims ? getUser(claims.userId, db) : null;
  const fleet = user ? getFleet(user.fleet_id, db) : null;
  if (!user || !fleet) return fail(signedOut(request, token !== null));
  if (user.status !== "active") return fail(removedResponse());
  // A PIN reset signs the driver out of every phone that used the old PIN.
  if (claims && claims.issuedAt < user.sessions_from) return fail(signedOut(request, true));
  if (role && user.role !== role) {
    return fail(jsonError(403, "wrong_role", role === "owner" ? "Only the fleet owner can do this" : "Only a driver can do this"));
  }
  return { ok: true, value: { user, fleet } };
}

function notFound(what: string): Response {
  return jsonError(404, "not_found", `${what} not found`);
}

/**
 * May this user see this truck? Owner: any truck of his fleet. Driver: only
 * the truck assigned to him. Unknown or other-fleet truck → 404.
 */
export function truckAccess(me: SignedIn, truckId: number, db: DB = getDb()): Guarded<Truck> {
  const truck = getTruck(truckId, db);
  if (!truck || truck.fleet_id !== me.fleet.id) return fail(notFound(`truck ${truckId}`));
  if (me.user.role === "driver" && truck.driver_id !== me.user.id) {
    return fail(jsonError(403, "not_your_truck", "This truck is not assigned to you"));
  }
  return { ok: true, value: truck };
}
