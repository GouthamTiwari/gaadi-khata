import { requireUser } from "@/lib/auth/guard";
import { jsonError, readJsonObject } from "@/lib/auth/http";
import { cleanMileageX10, cleanPlate } from "@/lib/auth/validate";
import { truckJson } from "@/lib/auth/views";
import { errorResponse } from "@/lib/owner-data";
import { addTruck } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/fleet/trucks (owner) { plate, mileageKmpl, name? } → 201 { truck }.
 * plate is upper-cased with single spaces; mileage 0.5–30 km/l, one decimal
 * at most (stored ×10 as an integer). 400 invalid, 409 plate_taken.
 */
export async function POST(request: Request): Promise<Response> {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const body = await readJsonObject(request);
  if (!body) return jsonError(400, "invalid_body", "Send JSON: { plate, mileageKmpl }");
  const plate = cleanPlate(body.plate);
  const mileage = cleanMileageX10(body.mileageKmpl);
  if (!plate) return jsonError(400, "invalid", "plate: 4-15 letters, digits and spaces, e.g. TS08 UA 4521");
  if (mileage === null) return jsonError(400, "invalid", "mileageKmpl: a number from 0.5 to 30, e.g. 3.5");
  try {
    return Response.json({ truck: truckJson(addTruck(me.value.fleet.id, plate, mileage, undefined, body.name ?? null)) }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
