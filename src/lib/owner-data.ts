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
  rulesForTruck,
  listEntries,
  listFleetTrucks,
  listTrucks,
  RepoError,
  type LedgerEntry,
  type TruckSummary,
} from "@/lib/repo";
import { tripPhotos } from "@/lib/repo-live";

/** A flag reason as sent to the browser. */
export type FlagReason = Pick<Flag, "rule" | "en" | "hi">;

/** One ledger row for the owner: no file path, but a playable URL when a clip exists. */
export interface OwnerEntry extends Omit<LedgerEntry, "audio_path" | "photo_path"> {
  /** `/api/audio/<id>` when the entry has a clip, else null (▶ is hidden). */
  audio_url: string | null;
  /** `/api/photos/bill/<id>` when there is a photo of the bill. */
  photo_url: string | null;
  flags: FlagReason[];
}

export interface OwnerTruck extends TruckSummary {
  /** Flagged confirmed entries on the current trip (the red badge). */
  flagCount: number;
  /** Confirmed diesel litres on the current trip. */
  dieselLitres: number;
  /** Litres the current trip should need (distance ÷ mileage, rounded down); null without a trip. */
  dieselAllowedLitres: number | null;
  /** Photos of the delivery slip on the current trip. */
  slipCount: number;
}

export interface EntriesQuery {
  /** Only this fleet (owner routes always pass it). Unknown or other-fleet truckId → not_found. */
  fleetId?: number;
  truckId?: number;
  tripId?: number;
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
      const rules = rulesForTruck(truck, db);
      trips.push({
        id: trip.id,
        distance_km: trip.distance_km,
        mileage_kmpl_x10: truck.mileage_kmpl_x10,
        diesel_check: rules.dieselCheck,
        diesel_margin_pct: rules.dieselMarginPct,
      });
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

export function photoUrlFor(entry: Pick<LedgerEntry, "id" | "photo_path">): string | null {
  return entry.photo_path ? `/api/photos/bill/${entry.id}` : null;
}

/** A row for the browser: links to its clip and photo instead of the server's file paths. */
export function withUrls<E extends Pick<LedgerEntry, "id" | "audio_path" | "photo_path">>(entry: E) {
  const { audio_path, photo_path, ...rest } = entry;
  return { ...rest, audio_url: audioUrlFor({ id: entry.id, audio_path }), photo_url: photoUrlFor({ id: entry.id, photo_path }) };
}

function toOwnerEntry(entry: LedgerEntry, flags: Flag[] | undefined): OwnerEntry {
  return {
    ...withUrls(entry),
    flags: (flags ?? []).map(({ rule, en, hi }) => ({ rule, en, hi })),
  };
}

/** Which trucks a card list covers: one fleet, one truck (a driver's own), or all. */
export interface TruckScope {
  fleetId?: number;
  truckId?: number;
}

/** GET /api/trucks: one card per truck with today's spend, balance and flag count. */
export function ownerTrucks(scope: TruckScope = {}, db: DB = getDb()): OwnerTruck[] {
  let trucks = scope.fleetId !== undefined ? listFleetTrucks(scope.fleetId, db) : listTrucks(db);
  if (scope.truckId !== undefined) trucks = trucks.filter((t) => t.truck.id === scope.truckId);
  const tripIds = trucks.flatMap((t) => (t.trip ? [t.trip.id] : []));
  const { flags, tripEntries } = flagsForTrips(tripIds, db);
  const counts = flaggedEntryCountByTruck(flags);
  const litres = dieselLitresByTrip(tripEntries);
  return trucks.map((t) => ({
    ...t,
    flagCount: counts.get(t.truck.id) ?? 0,
    dieselLitres: t.trip ? (litres.get(t.trip.id) ?? 0) : 0,
    dieselAllowedLitres: t.trip ? allowedDieselLitres(t.trip.distance_km, t.truck.mileage_kmpl_x10) : null,
    slipCount: t.trip ? tripPhotos(t.trip.id, db).length : 0,
  }));
}

/**
 * GET /api/entries/list: ledger rows newest first (cancelled rows included,
 * never hidden), each with its flag reasons. Unknown truck → RepoError not_found.
 */
export function ownerEntries(query: EntriesQuery = {}, db: DB = getDb()): OwnerEntry[] {
  if (query.truckId !== undefined) {
    const truck = getTruck(query.truckId, db);
    if (!truck || (query.fleetId !== undefined && truck.fleet_id !== query.fleetId)) {
      throw new RepoError("not_found", `truck ${query.truckId} not found`);
    }
  }
  const rows = listEntries(
    { fleetId: query.fleetId, truckId: query.truckId, tripId: query.tripId, since: query.since, limit: query.limit },
    db,
  );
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
  username_taken: 409,
  plate_taken: 409,
  trip_open: 409,
  driver_removed: 409,
  photos_full: 409,
  already_changed: 409,
  already_saved: 409,
};

/** RepoError → its documented HTTP status (03 changelog); anything else → 500. */
export function errorResponse(err: unknown): Response {
  if (err instanceof RepoError) {
    return Response.json({ error: err.code, message: err.message }, { status: STATUS_BY_CODE[err.code] });
  }
  console.error("[owner api]", err);
  return Response.json({ error: "server_error", message: "Something went wrong" }, { status: 500 });
}
