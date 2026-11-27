// Server-only glue for the owner screen's two API routes: reads rows through
// repo.ts, runs the pure flag rules from flags.ts and shapes the JSON.
// No SQL here (all queries stay in repo.ts). Never import from 'use client' files.

import { getDb, type DB } from "@/lib/db";
import {
  allowedDieselLitres,
  computeFlags,
  dieselLitresByTrip,
  flaggedEntryCountByTruck,
  flagsByEntry,
  type Flag,
  type FlagTrip,
} from "@/lib/flags";
import {
  getTrip,
  getTruck,
  listEntries,
  listTrucks,
  RepoError,
  type LedgerEntry,
  type TruckSummary,
} from "@/lib/repo";

/** A flag reason as sent to the browser. */
export type FlagReason = Pick<Flag, "rule" | "en" | "hi">;

/** One ledger row for the owner: no file path, but a playable URL when a clip exists. */
export interface OwnerEntry extends Omit<LedgerEntry, "audio_path"> {
  /** `/api/audio/<id>` when the entry has a clip, else null (▶ is hidden). */
  audio_url: string | null;
  flags: FlagReason[];
}

export interface OwnerTruck extends TruckSummary {
  /** Flagged confirmed entries on the current trip (the red badge). */
  flagCount: number;
  /** Confirmed diesel litres on the current trip. */
  dieselLitres: number;
  /** Litres the current trip should need (distance ÷ mileage, rounded down); null without a trip. */
  dieselAllowedLitres: number | null;
}

export interface EntriesQuery {
  truckId?: number;
  since?: number;
  limit?: number;
}

/** Collects the trip rows (with the truck's mileage) the diesel rule needs. */
function flagTripsFor(tripIds: Iterable<number>, db: DB): FlagTrip[] {
  const trips: FlagTrip[] = [];
  for (const id of new Set(tripIds)) {
    const trip = getTrip(id, db);
    const truck = trip ? getTruck(trip.truck_id, db) : null;
    if (trip && truck) {
      trips.push({ id: trip.id, distance_km: trip.distance_km, mileage_kmpl_x10: truck.mileage_kmpl_x10 });
    }
  }
  return trips;
}

/**
 * Flags for whole trips. A time-filtered ledger slice is not enough, because
 * the diesel rule needs every earlier fill on the trip and the toll rule needs
 * the neighbouring toll, so this always reads the full confirmed trip.
 */
function flagsForTrips(tripIds: Iterable<number>, db: DB): { flags: Flag[]; tripEntries: LedgerEntry[] } {
  const ids = [...new Set(tripIds)];
  const tripEntries = ids.flatMap((tripId) => listEntries({ tripId, status: "confirmed", limit: 2000 }, db));
  return { flags: computeFlags(tripEntries, flagTripsFor(ids, db)), tripEntries };
}

export function audioUrlFor(entry: Pick<LedgerEntry, "id" | "audio_path">): string | null {
  return entry.audio_path ? `/api/audio/${entry.id}` : null;
}

function toOwnerEntry(entry: LedgerEntry, flags: Flag[] | undefined): OwnerEntry {
  const { audio_path: _audioPath, ...rest } = entry;
  void _audioPath; // the server path is not sent to the browser
  return {
    ...rest,
    audio_url: audioUrlFor(entry),
    flags: (flags ?? []).map(({ rule, en, hi }) => ({ rule, en, hi })),
  };
}

/** GET /api/trucks: one card per truck with today's spend, balance and flag count. */
export function ownerTrucks(db: DB = getDb()): OwnerTruck[] {
  const trucks = listTrucks(db);
  const tripIds = trucks.flatMap((t) => (t.trip ? [t.trip.id] : []));
  const { flags, tripEntries } = flagsForTrips(tripIds, db);
  const counts = flaggedEntryCountByTruck(flags);
  const litres = dieselLitresByTrip(tripEntries);
  return trucks.map((t) => ({
    ...t,
    flagCount: counts.get(t.truck.id) ?? 0,
    dieselLitres: t.trip ? (litres.get(t.trip.id) ?? 0) : 0,
    dieselAllowedLitres: t.trip ? allowedDieselLitres(t.trip.distance_km, t.truck.mileage_kmpl_x10) : null,
  }));
}

/**
 * GET /api/entries/list: ledger rows newest first (cancelled rows included,
 * never hidden), each with its flag reasons. Unknown truck → RepoError not_found.
 */
export function ownerEntries(query: EntriesQuery = {}, db: DB = getDb()): OwnerEntry[] {
  if (query.truckId !== undefined && !getTruck(query.truckId, db)) {
    throw new RepoError("not_found", `truck ${query.truckId} not found`);
  }
  const rows = listEntries({ truckId: query.truckId, since: query.since, limit: query.limit }, db);
  const { flags } = flagsForTrips(
    rows.map((r) => r.trip_id),
    db,
  );
  const byEntry = flagsByEntry(flags);
  return rows.map((r) => toOwnerEntry(r, byEntry.get(r.id)));
}

// ---------------------------------------------------------------------------
// Query-string parsing and error mapping shared by the two routes
// ---------------------------------------------------------------------------

/** Parses an optional whole-number query param; throws RepoError("invalid") on junk. */
export function intParam(
  params: URLSearchParams,
  name: string,
  { min }: { min: number },
): number | undefined {
  const raw = params.get(name);
  if (raw === null || raw.trim() === "") return undefined;
  if (!/^\d+$/.test(raw.trim())) throw new RepoError("invalid", `${name} must be a whole number`);
  const value = Number(raw.trim());
  if (!Number.isSafeInteger(value) || value < min) {
    throw new RepoError("invalid", `${name} must be a whole number of at least ${min}`);
  }
  return value;
}

const STATUS_BY_CODE: Record<RepoError["code"], number> = {
  not_found: 404,
  invalid: 400,
  trip_closed: 409,
  already_closed: 409,
};

/** RepoError → its documented HTTP status (03 changelog); anything else → 500. */
export function errorResponse(err: unknown): Response {
  if (err instanceof RepoError) {
    return Response.json({ error: err.code, message: err.message }, { status: STATUS_BY_CODE[err.code] });
  }
  console.error("[owner api]", err);
  return Response.json({ error: "server_error", message: "Something went wrong" }, { status: 500 });
}
