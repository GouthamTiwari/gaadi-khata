import { jsonError, readJsonObject } from "@/lib/auth/http";
import { signedInResponse } from "@/lib/auth/signin";
import { cleanJoinCode, cleanLang, cleanName, cleanPin, cleanUsername } from "@/lib/auth/validate";
import { errorResponse } from "@/lib/owner-data";
import { createDriverAccount, RepoError } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/driver-join { joinCode, name, username, pin, lang }
 * Adds the driver to the fleet with that code (spaces/dashes and case ignored)
 * and signs him in. He has no truck until the owner assigns one.
 * 201 { user, fleet: { id, name } } + cookie; 400 invalid; 404 bad_join_code; 409 username_taken.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await readJsonObject(request);
  if (!body) return jsonError(400, "invalid_body", "Send JSON: { joinCode, name, username, pin, lang }");
  const joinCode = cleanJoinCode(body.joinCode);
  const name = cleanName(body.name);
  const username = cleanUsername(body.username);
  const pin = cleanPin(body.pin);
  const lang = cleanLang(body.lang);
  if (!joinCode) return jsonError(400, "invalid", "joinCode: 6 letters or digits");
  if (!name) return jsonError(400, "invalid", "name: 1-40 characters");
  if (!username) return jsonError(400, "invalid", "username: 3-20 lowercase letters, digits or _");
  if (!pin) return jsonError(400, "invalid", "pin: exactly 4 digits");
  if (!lang) return jsonError(400, "invalid", "lang: one of the 10 app languages");
  try {
    const { user, fleet } = createDriverAccount({ joinCode, name, username, pin, lang });
    return signedInResponse(request, user, fleet, 201);
  } catch (err) {
    if (err instanceof RepoError && err.code === "not_found") {
      return jsonError(404, "bad_join_code", "No fleet has this join code. Ask your owner for it");
    }
    return errorResponse(err);
  }
}
