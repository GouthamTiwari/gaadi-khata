// JSON shapes the auth, me and fleet routes send (docs/V2_CONTRACT.md §3).
// PIN hashes and salts never appear here. Server-only (reads the database).

import { getDb, type DB } from "@/lib/db";
import { isAppLang } from "@/lib/langs";
import { formatInr } from "@/lib/money";
import {
  assignedTruck,
  getTripTotals,
  openTripOf,
  type Fleet,
  type FleetDriver,
  type Trip,
  type Truck,
  type User,
} from "@/lib/repo";
import { SEED } from "@/lib/seed-data";

export function publicUser(u: User) {
  // voiceLang: the language the app listens and speaks in; null = the same as lang.
  const voiceLang = isAppLang(u.voice_lang) ? u.voice_lang : null;
  return { id: u.id, name: u.name, username: u.username, role: u.role, lang: u.lang, voiceLang, status: u.status };
}

/** The join code is shown to the fleet's owner only. */
export function publicFleet(f: Fleet, forOwner: boolean) {
  return forOwner ? { id: f.id, name: f.name, joinCode: f.join_code } : { id: f.id, name: f.name };
}

export function tripJson(trip: Trip, db: DB = getDb()) {
  const balanceInr = getTripTotals(trip.id, db)?.balanceInr ?? null;
  return {
    id: trip.id,
    truckId: trip.truck_id,
    fromCity: trip.from_city,
    toCity: trip.to_city,
    distanceKm: trip.distance_km,
    advanceInr: trip.advance_inr,
    status: trip.status,
    openedAt: trip.opened_at,
    driverId: trip.driver_id,
    balanceInr,
    balanceText: balanceInr === null ? null : formatInr(balanceInr),
  };
}

export function truckJson(truck: Truck, db: DB = getDb()) {
  const open = openTripOf(truck.id, db);
  return {
    id: truck.id,
    plate: truck.plate,
    name: truck.name ?? null,
    mileageKmpl: truck.mileage_kmpl_x10 / 10,
    fixedMonthlyInr: truck.fixed_monthly_inr ?? 0,
    driverId: truck.driver_id,
    openTrip: open ? tripJson(open, db) : null,
  };
}

export function driverJson(d: FleetDriver) {
  return { id: d.id, name: d.name, username: d.username, lang: d.lang, status: d.status, truckId: d.truck_id };
}

/** GET /api/me: the user, the fleet, and for a driver his truck and its open trip. */
export function meJson(user: User, fleet: Fleet, db: DB = getDb()) {
  const isOwner = user.role === "owner";
  const truck = isOwner ? null : assignedTruck(user.id, db);
  const trip = truck ? openTripOf(truck.id, db) : null;
  return {
    user: { ...publicUser(user), shareLocation: user.share_location === 1 },
    // The sample fleet is open to everyone, so its drivers are warned before they share a location.
    fleet: { ...publicFleet(fleet, isOwner), isSample: fleet.join_code === SEED.fleet.joinCode },
    truck: truck ? { id: truck.id, plate: truck.plate, name: truck.name ?? null, mileageKmpl: truck.mileage_kmpl_x10 / 10 } : null,
    trip: trip ? tripJson(trip, db) : null,
  };
}
