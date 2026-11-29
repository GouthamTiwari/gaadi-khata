import { jsonError, readJsonObject } from "@/lib/auth/http";
import { finishSignIn } from "@/lib/auth/signin";
import { getUserByUsername } from "@/lib/repo";
import { DEMO_LOGINS, type DemoLogin } from "@/lib/seed-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/demo { as: "owner" | "raju" | "suresh" } → same as login.
 * The "Try the demo" buttons: signs in as a seeded account without a PIN
 * (the demo PINs are public anyway). Only these three usernames.
 * 400 unknown `as`, 404 demo_missing (seed not present), 403 removed.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await readJsonObject(request);
  const as = body?.as;
  if (typeof as !== "string" || !Object.hasOwn(DEMO_LOGINS, as)) {
    return jsonError(400, "invalid", 'as must be "owner", "raju" or "suresh"');
  }
  const user = getUserByUsername(DEMO_LOGINS[as as DemoLogin]);
  if (!user) return jsonError(404, "demo_missing", "The demo accounts are not in this database");
  return finishSignIn(request, user);
}
