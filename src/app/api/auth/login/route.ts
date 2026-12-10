import { jsonError, readJsonObject } from "@/lib/auth/http";
import { loginWithPin } from "@/lib/auth/signin";
import { cleanPin, cleanUsername } from "@/lib/auth/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/login { username, pin } → { user, fleet } + cookie.
 * 400 invalid shape (not counted as a wrong PIN), 401 wrong_pin,
 * 429 locked (every 5 wrong PINs: 1 min, 15 min, 1 h, then 24 h; also per address; Retry-After header), 403 removed.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await readJsonObject(request);
  if (!body) return jsonError(400, "invalid_body", "Send JSON: { username, pin }");
  const username = cleanUsername(body.username);
  const pin = cleanPin(body.pin);
  if (!username || !pin) return jsonError(400, "invalid", "username (3-20 a-z, 0-9, _) and a 4-digit pin are required");
  return loginWithPin(request, username, pin);
}
