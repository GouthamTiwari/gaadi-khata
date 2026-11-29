import { requireUser, truckAccess } from "@/lib/auth/guard";
import { DUPLICATE_WINDOW_MS } from "@/lib/dialogue";
import { errorResponse, intParam } from "@/lib/owner-data";
import { findRecentDuplicate, RepoError } from "@/lib/repo";
import { CATEGORIES, type Category } from "@/lib/types";

// SQLite is a native Node module.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/entries/duplicate?truckId=1&category=toll&amount=850
 * Read-only. Is there a CONFIRMED entry on this truck with the same category
 * and amount saved in the last 2 minutes? → { duplicate: { id, created_at } | null }.
 * The driver screen asks "Ye pehle wala hi hai?" before saving when it finds one.
 * Signed in: a driver only for his assigned truck (403), an owner for his fleet (404 otherwise).
 */
export function GET(request: Request): Response {
  const me = requireUser(request);
  if (!me.ok) return me.response;
  try {
    const params = new URL(request.url).searchParams;
    const truckId = intParam(params, "truckId", { min: 1 });
    const amount = intParam(params, "amount", { min: 1 });
    const category = params.get("category");
    if (truckId === undefined || amount === undefined || !CATEGORIES.includes(category as Category)) {
      throw new RepoError("invalid", "truckId, category and amount are required");
    }
    const access = truckAccess(me.value, truckId);
    if (!access.ok) return access.response;
    const dup = findRecentDuplicate(truckId, category as Category, amount, DUPLICATE_WINDOW_MS);
    return Response.json({ duplicate: dup ? { id: dup.id, created_at: dup.created_at } : null });
  } catch (err) {
    return errorResponse(err);
  }
}
