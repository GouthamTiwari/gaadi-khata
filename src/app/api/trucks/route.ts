import { errorResponse, ownerTrucks } from "@/lib/owner-data";

// SQLite is a native Node module, so this route must not run on the Edge runtime.
export const runtime = "nodejs";

/** Owner screen truck cards: today's spend, trip balance, flag count per truck. */
export function GET() {
  try {
    return Response.json({ trucks: ownerTrucks(), serverTime: Date.now() });
  } catch (err) {
    return errorResponse(err);
  }
}
