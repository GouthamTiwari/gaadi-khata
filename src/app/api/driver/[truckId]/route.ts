import { requireUser, truckAccess } from "@/lib/auth/guard";
import { jsonError } from "@/lib/auth/http";
import { formatInr } from "@/lib/money";
import { errorResponse } from "@/lib/owner-data";
import { getDriverView } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/driver/<truckId>: what the driver screen header needs. The truck,
 * its driver (name + language, so the chip can default to it), the current
 * trip and the balance (advance minus confirmed spends; can be negative).
 * Signed in: a driver sees only his assigned truck (403 not_your_truck), an
 * owner any truck of his fleet; other fleets' trucks → 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ truckId: string }> }) {
  const me = requireUser(request);
  if (!me.ok) return me.response;
  const { truckId: raw } = await params;
  if (!/^\d{1,9}$/.test(raw) || Number(raw) <= 0) {
    return jsonError(400, "invalid", "truckId must be a positive whole number");
  }
  try {
    const access = truckAccess(me.value, Number(raw));
    if (!access.ok) return access.response;
    const view = getDriverView(Number(raw));
    if (!view) return jsonError(404, "not_found", `truck ${raw} not found`);
    const { truck, driver, trip, balanceInr } = view;
    return Response.json({
      truck: { id: truck.id, plate: truck.plate, name: truck.name ?? null },
      driver: driver ? { id: driver.id, name: driver.name, lang: driver.lang } : null,
      trip: trip
        ? { id: trip.id, status: trip.status, from_city: trip.from_city, to_city: trip.to_city, advance_inr: trip.advance_inr }
        : null,
      balanceInr,
      balanceText: balanceInr === null ? null : formatInr(balanceInr),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
