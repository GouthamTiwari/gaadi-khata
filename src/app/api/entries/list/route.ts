import { errorResponse, intParam, ownerEntries } from "@/lib/owner-data";

// SQLite is a native Node module, so this route must not run on the Edge runtime.
export const runtime = "nodejs";

/**
 * Owner ledger: GET /api/entries/list?truckId=&since=&limit=
 * - truckId: optional truck id (404 if it does not exist)
 * - since:   optional epoch milliseconds; only rows created at or after it
 * - limit:   optional max rows (newest first; repo caps it at 2000, default 500)
 * Cancelled rows are included with status "cancelled"; every row carries its flag reasons.
 */
export function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const entries = ownerEntries({
      truckId: intParam(params, "truckId", { min: 1 }),
      since: intParam(params, "since", { min: 0 }),
      limit: intParam(params, "limit", { min: 1 }),
    });
    return Response.json({ entries, serverTime: Date.now() });
  } catch (err) {
    return errorResponse(err);
  }
}
