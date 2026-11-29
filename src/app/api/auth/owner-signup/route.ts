import { jsonError, readJsonObject } from "@/lib/auth/http";
import { signedInResponse } from "@/lib/auth/signin";
import { cleanLang, cleanName, cleanPin, cleanUsername } from "@/lib/auth/validate";
import { errorResponse } from "@/lib/owner-data";
import { createOwnerAccount } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/owner-signup { name, fleetName, username, pin, lang }
 * Creates a fleet with a new 6-character join code and its owner, and signs him in.
 * 201 { user, fleet: { id, name, joinCode } } + gk_session cookie.
 * 400 invalid (which field in `message`), 409 username_taken.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await readJsonObject(request);
  if (!body) return jsonError(400, "invalid_body", "Send JSON: { name, fleetName, username, pin, lang }");
  const name = cleanName(body.name);
  const fleetName = cleanName(body.fleetName, 60);
  const username = cleanUsername(body.username);
  const pin = cleanPin(body.pin);
  const lang = cleanLang(body.lang);
  if (!name) return jsonError(400, "invalid", "name: 1-40 characters");
  if (!fleetName) return jsonError(400, "invalid", "fleetName: 1-60 characters");
  if (!username) return jsonError(400, "invalid", "username: 3-20 lowercase letters, digits or _");
  if (!pin) return jsonError(400, "invalid", "pin: exactly 4 digits");
  if (!lang) return jsonError(400, "invalid", "lang: one of the 10 app languages");
  try {
    const { user, fleet } = createOwnerAccount({ name, fleetName, username, pin, lang });
    return signedInResponse(request, user, fleet, 201);
  } catch (err) {
    return errorResponse(err);
  }
}
