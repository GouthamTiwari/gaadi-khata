// Server-only: everything the owner's screens show live, in one answer, plus
// the report and trip sheet readers. Rows come from repo.ts and repo-live.ts;
// the maths is in reports.ts, geo.ts and dashboard.ts.

import { createHash } from "node:crypto";
import { driverJson, truckJson } from "@/lib/auth/views";
import { DAY_MS, istDayStart } from "@/lib/dashboard";
import { getDb, type DB } from "@/lib/db";
import { nearestCity, tripProgress } from "@/lib/geo";
import { ownerEntries, ownerTrucks, type OwnerEntry, type OwnerTruck } from "@/lib/owner-data";
import { ownerOverview } from "@/lib/overview";
import { getTripTotals, getUser, listFleetDrivers, listFleetTruckRows, RepoError, rulesOf, type Fleet } from "@/lib/repo";
import { closedTripEntries, closedTrips, fleetTrip, listFleetDocs, reportEntries, tripPhotos, tripTrail } from "@/lib/repo-live";
import { buildReport, reportRange, tripLine, type Report, type ReportDays, type TripLine } from "@/lib/reports";
import { SEED } from "@/lib/seed-data";
import type { TripPay } from "@/lib/pay";
import { computeSettlement, type Settlement } from "@/lib/settle";
import type { DocKind } from "@/lib/types";

/** Newest ledger rows sent with every refresh; the export has all of them. */
const FEED_ENTRIES = 300;
/** Points drawn as the route behind a truck. */
const TRAIL_POINTS = 80;
/** Papers are shown as "expiring" from this many days before the date. */
export const DOC_WARN_DAYS = 30;

export interface LiveTruck {
  truckId: number;
  tripId: number;
  /** The driver's choice; false = he has not turned location on. */
  sharing: boolean;
  last: {
    lat: number;
    lng: number;
    accuracyM: number | null;
    speedKmph: number | null;
    at: number;
    near: { city: string; km: number } | null;
  } | null;
  /** 0…1 along the trip, when both towns are known. */
  progress: number | null;
  trail: [number, number][];
}

export interface DocAlert {
  truckId: number;
  kind: DocKind;
  expiresOn: string;
  /** Days from today (India); negative = already expired. */
  daysLeft: number;
}

/** Where the trucks on open trips are, for drivers who share their location. */
export function liveTrucks(trucks: readonly OwnerTruck[], db: DB = getDb()): LiveTruck[] {
  return trucks.flatMap((t) => {
    if (t.trip?.status !== "open" || !t.driver) return [];
    const sharing = getUser(t.driver.id, db)?.share_location === 1;
    const rows = sharing ? tripTrail(t.trip.id, t.driver.id, TRAIL_POINTS, db) : [];
    const last = rows.at(-1);
    return [
      {
        truckId: t.truck.id,
        tripId: t.trip.id,
        sharing,
        last: last
          ? {
              lat: last.lat,
              lng: last.lng,
              accuracyM: last.accuracy_m,
              speedKmph: last.speed_kmph,
              at: last.recorded_at,
              near: nearestCity(last),
            }
          : null,
        progress: last ? tripProgress(t.trip.from_city, t.trip.to_city, last) : null,
        trail: rows.map((r): [number, number] => [r.lat, r.lng]),
      },
    ];
  });
}

/** Whole India days from today to a 'YYYY-MM-DD' date. */
export function daysUntil(date: string, now: number): number {
  return Math.round((Date.parse(`${date}T00:00:00+05:30`) - istDayStart(now)) / DAY_MS);
}

export function ownerFeed(fleet: Fleet, now: number = Date.now(), db: DB = getDb()) {
  const trucks = ownerTrucks({ fleetId: fleet.id }, db);
  const docs = listFleetDocs(fleet.id, db);
  // The clock goes in a header instead, so an unchanged feed stays byte-identical.
  const { todayInr, weekInr, week, todayByCategory } = ownerOverview(fleet.id, now, db);
  return {
    trucks,
    entries: ownerEntries({ fleetId: fleet.id, limit: FEED_ENTRIES }, db),
    fleet: {
      fleet: { id: fleet.id, name: fleet.name, joinCode: fleet.join_code, rules: rulesOf(fleet) },
      drivers: listFleetDrivers(fleet.id, db).map(driverJson),
      trucks: listFleetTruckRows(fleet.id, db).map((t) => ({
        ...truckJson(t, db),
        docs: Object.fromEntries(
          docs.filter((d) => d.truck_id === t.id).map((d) => [d.kind, d.expires_on]),
        ) as Partial<Record<DocKind, string>>,
      })),
    },
    overview: { todayInr, weekInr, week, todayByCategory },
    live: liveTrucks(trucks, db),
    docAlerts: docs
      .map(
        (d): DocAlert => ({
          truckId: d.truck_id,
          kind: d.kind,
          expiresOn: d.expires_on,
          daysLeft: daysUntil(d.expires_on, now),
        }),
      )
      .filter((d) => d.daysLeft <= DOC_WARN_DAYS),
    /** The public sample fleet: the screens say so, and its owner can reset it. */
    isSample: fleet.join_code === SEED.fleet.joinCode,
  };
}

export type OwnerFeed = ReturnType<typeof ownerFeed>;

/** A short fingerprint of an answer, so an unchanged refresh costs a few bytes. */
export function etagOf(body: string): string {
  return `"${createHash("sha1").update(body).digest("base64url").slice(0, 22)}"`;
}

export function fleetReport(fleetId: number, days: ReportDays, now: number = Date.now(), db: DB = getDb()): Report {
  const { from, to, previousFrom } = reportRange(days, now);
  return buildReport({
    days,
    now,
    trucks: listFleetTruckRows(fleetId, db),
    entries: reportEntries(fleetId, previousFrom, to, db),
    trips: closedTrips(fleetId, previousFrom, to, db),
    tripEntries: closedTripEntries(fleetId, from, to, db),
  });
}

export interface TripSheet {
  trip: TripLine & { status: "open" | "closed" };
  settlement: Settlement;
  /** The driver's bhatta and reward, with the days and litres behind them. */
  pay: TripPay;
  /** Oldest first, cancelled rows included (shown struck through). */
  entries: OwnerEntry[];
  /** Photos of the signed delivery slip. */
  slips: { id: number; url: string; at: number }[];
  fleetName: string;
}

/** One trip with every entry and its settlement. Another fleet's trip is "not found". */
export function tripSheet(fleet: Fleet, tripId: number, db: DB = getDb()): TripSheet {
  const trip = fleetTrip(fleet.id, tripId, db);
  const totals = trip ? getTripTotals(trip.id, db) : null;
  if (!trip || !totals) throw new RepoError("not_found", `trip ${tripId} not found`);
  const entries = ownerEntries({ fleetId: fleet.id, tripId, limit: 2000 }, db).reverse();
  return {
    trip: { ...tripLine(trip, entries.filter((e) => e.status === "confirmed")), status: trip.status },
    settlement: computeSettlement(totals),
    pay: totals.pay,
    entries,
    slips: tripPhotos(trip.id, db).map((p) => ({ id: p.id, url: `/api/photos/slip/${p.id}`, at: p.created_at })),
    fleetName: fleet.name,
  };
}
