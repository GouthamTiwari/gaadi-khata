import { requireUser } from "@/lib/auth/guard";
import { jsonError } from "@/lib/auth/http";
import { errorResponse } from "@/lib/owner-data";
import { fleetReport } from "@/lib/owner-feed";
import { reportEntries } from "@/lib/repo-live";
import { ledgerCsv, parseDays, reportRange, tripsCsv } from "@/lib/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/owner/report/export?days=30&kind=ledger|trips (owner) → a CSV file for Excel or Google Sheets. */
export function GET(request: Request): Response {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const q = new URL(request.url).searchParams;
  const days = parseDays(q.get("days"));
  const kind = q.get("kind");
  if (!days || (kind !== "ledger" && kind !== "trips")) {
    return jsonError(400, "invalid", "days: 7, 30 or 90; kind: ledger or trips");
  }
  try {
    const now = Date.now();
    const fleetId = me.value.fleet.id;
    const { from, to } = reportRange(days, now);
    const csv =
      kind === "trips" ? tripsCsv(fleetReport(fleetId, days, now).trips) : ledgerCsv(reportEntries(fleetId, from, to));
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="gaadi-khata-${kind}-${days}-days.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
