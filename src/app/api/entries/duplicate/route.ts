import { DUPLICATE_WINDOW_MS } from "@/lib/dialogue";
import { errorResponse, intParam } from "@/lib/owner-data";
import { findRecentDuplicate, getTruck, RepoError } from "@/lib/repo";
import { CATEGORIES, type Category } from "@/lib/types";

// SQLite is a native Node module.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/entries/duplicate?truckId=1&category=toll&amount=850
 * Read-only. Is there a CONFIRMED entry on this truck with the same category
 * and amount saved in the last 2 minutes? → { duplicate: { id, created_at } | null }.
 * The driver screen asks "Ye pehle wala hi hai?" before saving when it finds one.
 */
export function GET(request: Request): Response {
  try {
    const params = new URL(request.url).searchParams;
    const truckId = intParam(params, "truckId", { min: 1 });
    const amount = intParam(params, "amount", { min: 1 });
    const category = params.get("category");
    if (truckId === undefined || amount === undefined || !CATEGORIES.includes(category as Category)) {
      throw new RepoError("invalid", "truckId, category and amount are required");
    }
    if (!getTruck(truckId)) throw new RepoError("not_found", `truck ${truckId} not found`);
    const dup = findRecentDuplicate(truckId, category as Category, amount, DUPLICATE_WINDOW_MS);
    return Response.json({ duplicate: dup ? { id: dup.id, created_at: dup.created_at } : null });
  } catch (err) {
    return errorResponse(err);
  }
}
