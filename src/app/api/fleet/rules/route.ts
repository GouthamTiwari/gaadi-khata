import { requireUser } from "@/lib/auth/guard";
import { jsonError, readJsonObject } from "@/lib/auth/http";
import { errorResponse } from "@/lib/owner-data";
import { cleanRules } from "@/lib/pay";
import { rulesOf, setFleetRules } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * PATCH /api/fleet/rules (owner) { bhattaPerDayInr?, bachatSharePct?, dieselCheck?, dieselMarginPct? }
 * → { rules }. Any part may be sent alone. bhattaPerDayInr: whole rupees 0–5,000;
 * bachatSharePct: 0, 25 or 50; dieselCheck: true/false; dieselMarginPct: 0, 10 or 20.
 * Applies to open trips at once and to trips settled from now on; settled trips keep their pay.
 */
export async function PATCH(request: Request): Promise<Response> {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const body = await readJsonObject(request);
  const rules = cleanRules(body, rulesOf(me.value.fleet));
  if (!rules) return jsonError(400, "invalid", "Send JSON: { bhattaPerDayInr?, bachatSharePct?, dieselCheck?, dieselMarginPct? }");
  try {
    return Response.json({ rules: setFleetRules(me.value.fleet.id, rules) });
  } catch (err) {
    return errorResponse(err);
  }
}
