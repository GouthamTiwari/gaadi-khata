// Server-only: the numbers behind the driver dashboard (GET /api/driver/overview)
// and the owner's Today tab (GET /api/owner/overview). Rows come through
// repo.ts; the maths is the pure code in dashboard.ts.

import { getDb, type DB } from "@/lib/db";
import {
  DAY_MS,
  istDayStart,
  spendByCategory,
  spendByDay,
  spendTotal,
  tripDay,
  type CategoryTotal,
  type DayTotal,
} from "@/lib/dashboard";
import { allowedDieselLitres, dieselLitresByTrip } from "@/lib/flags";
import { audioUrlFor, photoUrlFor } from "@/lib/owner-data";
import type { PayAck, TripPay } from "@/lib/pay";
import { assignedTruck, getTripTotals, lastSettledTrip, listEntries, openTripOf } from "@/lib/repo";
import { computeSettlement, type DueDirection } from "@/lib/settle";
import { tripPhotos } from "@/lib/repo-live";
import { entryOfRow, type SavedEntry } from "@/lib/dialogue";

/** One of the driver's own entries: what the list shows, and everything needed to change it. */
export interface RecentEntry extends SavedEntry {
  audioUrl: string | null;
  photoUrl: string | null;
}

/** Entries of the trip sent to the driver; he sees five until he asks for more. */
const RECENT_ROWS = 100;
/** A settled trip stays on the driver's screen this long, so he can say whether he got paid. */
const SETTLED_SHOWN_MS = 7 * DAY_MS;

/** The driver's last settled trip: what it paid him, who owes whom, and his answer. */
export interface SettledPay {
  tripId: number;
  fromCity: string;
  toCity: string;
  closedAt: number;
  pay: TripPay;
  due: { direction: DueDirection; amountInr: number };
  ack: PayAck | null;
  /** The account line by line: advance given, what he paid himself, his bhatta and reward. */
  advanceInr: number;
  driverPaidInr: number;
}

export interface DriverOverview {
  truck: { id: number; plate: string; name: string | null } | null;
  trip: {
    id: number;
    fromCity: string;
    toCity: string;
    distanceKm: number;
    openedAt: number;
    day: number;
    /** Photos of the delivery slip sent so far. */
    slipCount: number;
  } | null;
  /** Cash: advance at start + top-ups, spent so far, and what is left with the driver. */
  /**
   * The cash bar: spentInr is only what the driver paid himself (cash, UPI, not said),
   * leftInr = advanceInr − spentInr (negative: the owner owes him). Owner-paid
   * (FASTag/card/bank) and credit spends are listed apart; they never touch his cash.
   */
  totals: { advanceInr: number; spentInr: number; leftInr: number; ownerPaidInr: number; creditInr: number } | null;
  today: { spentInr: number; byCategory: CategoryTotal[] };
  diesel: { used: number; allowed: number } | null;
  /** The open trip's bhatta so far and the reward per saved litre (the owner's rules). */
  pay: TripPay | null;
  /** The last settled trip, for 7 days. */
  settled: SettledPay | null;
  recent: RecentEntry[];
  serverTime: number;
}

/** The signed-in driver's truck, open trip and its money; empty parts when there is none. */
export function driverOverview(userId: number, now: number = Date.now(), db: DB = getDb()): DriverOverview {
  const empty: DriverOverview = {
    truck: null,
    trip: null,
    totals: null,
    today: { spentInr: 0, byCategory: [] },
    diesel: null,
    pay: null,
    settled: null,
    recent: [],
    serverTime: now,
  };
  const truck = assignedTruck(userId, db);
  if (!truck) return empty;
  const truckView = {
    id: truck.id,
    plate: truck.plate,
    name: truck.name ?? null,
  };
  // Only a trip this driver drove: a truck moved to him keeps its old driver's pay private.
  const last = lastSettledTrip(truck.id, now, SETTLED_SHOWN_MS, db);
  const lastTotals = last && last.driver_id === userId ? getTripTotals(last.id, db, now) : null;
  const settled: SettledPay | null =
    last && lastTotals
      ? {
          tripId: last.id,
          fromCity: last.from_city,
          toCity: last.to_city,
          closedAt: last.closed_at!,
          pay: lastTotals.pay,
          due: computeSettlement(lastTotals).due,
          advanceInr: lastTotals.totalAdvanceInr,
          driverPaidInr: lastTotals.driverPaidInr,
          ack: last.driver_ack ?? null,
        }
      : null;
  const trip = openTripOf(truck.id, db);
  if (!trip) return { ...empty, truck: truckView, settled };

  const confirmed = listEntries({ tripId: trip.id, status: "confirmed", limit: 2000 }, db);
  const money = getTripTotals(trip.id, db, now);
  const todayStart = istDayStart(now);
  return {
    truck: truckView,
    trip: {
      id: trip.id,
      fromCity: trip.from_city,
      toCity: trip.to_city,
      distanceKm: trip.distance_km,
      openedAt: trip.opened_at,
      day: tripDay(trip.opened_at, now),
      slipCount: tripPhotos(trip.id, db).length,
    },
    totals: money
      ? {
          advanceInr: money.totalAdvanceInr,
          spentInr: money.driverPaidInr,
          leftInr: money.cashWithDriverInr,
          ownerPaidInr: money.ownerPaidInr,
          creditInr: money.creditInr,
        }
      : null,
    today: {
      spentInr: spendTotal(confirmed, todayStart),
      byCategory: spendByCategory(confirmed, todayStart),
    },
    diesel: {
      used: Math.round((dieselLitresByTrip(confirmed).get(trip.id) ?? 0) * 10) / 10,
      allowed: allowedDieselLitres(trip.distance_km, truck.mileage_kmpl_x10),
    },
    pay: money?.pay ?? null,
    settled,
    recent: confirmed.slice(0, RECENT_ROWS).map((e) => ({
      ...entryOfRow(e),
      id: e.id,
      trip_id: e.trip_id,
      status: e.status,
      created_at: e.created_at,
      transcript: e.transcript,
      bill_id: e.bill_id ?? null,
      audioUrl: audioUrlFor(e),
      photoUrl: photoUrlFor(e),
    })),
    serverTime: now,
  };
}

export interface OwnerOverview {
  todayInr: number;
  weekInr: number;
  /** Last 7 IST days, oldest first, today last. */
  week: DayTotal[];
  /** Today's fleet-wide spend per category, biggest first. */
  todayByCategory: CategoryTotal[];
  serverTime: number;
}

/** Fleet-wide spend for the owner's Today tab: today, the last 7 days, today by category. */
export function ownerOverview(fleetId: number, now: number = Date.now(), db: DB = getDb()): OwnerOverview {
  const todayStart = istDayStart(now);
  const rows = listEntries(
    {
      fleetId,
      since: todayStart - 6 * DAY_MS,
      status: "confirmed",
      limit: 2000,
    },
    db,
  );
  return {
    todayInr: spendTotal(rows, todayStart),
    weekInr: spendTotal(rows),
    week: spendByDay(rows, now, 7),
    todayByCategory: spendByCategory(rows, todayStart),
    serverTime: now,
  };
}
