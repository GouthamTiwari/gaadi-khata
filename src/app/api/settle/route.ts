import { errorResponse } from "@/lib/owner-data";
import { closeTrip } from "@/lib/repo";
import { computeSettlement } from "@/lib/settle";

// SQLite is a native Node module, so this route must not run on the Edge runtime.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function badRequest(message: string) {
  return Response.json({ error: "invalid", message }, { status: 400 });
}

/**
 * Settle a trip: POST { tripId, freightInr } (whole rupees, 0 allowed).
 * Closes the trip (read-only from then on) and returns its final numbers.
 * Errors: bad body or amount → 400, unknown trip → 404, already closed → 409.
 * → { totals, settlement }
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return badRequest("Body must be JSON: { tripId, freightInr }");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return badRequest("Body must be a JSON object: { tripId, freightInr }");
  }
  const { tripId, freightInr } = body as { tripId?: unknown; freightInr?: unknown };
  if (typeof tripId !== "number") return badRequest("tripId must be a number");
  if (typeof freightInr !== "number") return badRequest("freightInr must be a number (0 if none)");
  try {
    // closeTrip checks the id and the amount (whole rupees) and throws RepoError otherwise.
    const totals = closeTrip(tripId, freightInr);
    return Response.json({ totals, settlement: computeSettlement(totals) });
  } catch (err) {
    return errorResponse(err);
  }
}
