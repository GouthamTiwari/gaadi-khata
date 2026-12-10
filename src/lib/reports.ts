// The owner's reports: pure maths over ledger rows, no database and no clock,
// so the API, the CSV export and the tests share one set of rules.
//
// What counts where:
//   totals, chart, categories: by DATE. Freight and spends recorded in the period
//     (freight typed in when a trip was settled counts on the day it was closed).
//   trips, cost per km, km per litre, trip earning: by TRIP. Only trips closed in
//     the period, each with ALL its entries, so a half-done trip never looks cheap.

import { DAY_MS, istDayStart } from "@/lib/dashboard";
import { dieselLitres } from "@/lib/flags";
import { categoryEffect, computeTripMoney, type MoneyLine } from "@/lib/money";
import type { LedgerEntry, Truck } from "@/lib/repo";
import type { ReportTrip } from "@/lib/repo-live";
import type { Category } from "@/lib/types";

export const REPORT_DAYS = [7, 30, 90] as const;
export type ReportDays = (typeof REPORT_DAYS)[number];

/** "30" → 30; anything but 7, 30 or 90 → null. */
export function parseDays(raw: string | null): ReportDays | null {
  return REPORT_DAYS.find((d) => String(d) === raw) ?? null;
}

export interface ReportRange {
  from: number;
  /** End of today in India (exclusive). */
  to: number;
  previousFrom: number;
}

/** The last `days` India days including today, and the same length before it. */
export function reportRange(days: ReportDays, now: number): ReportRange {
  const to = istDayStart(now) + DAY_MS;
  return { from: to - days * DAY_MS, to, previousFrom: to - 2 * days * DAY_MS };
}

export interface Bucket {
  from: number;
  to: number;
  freightInr: number;
  spendInr: number;
}

export interface TripLine {
  id: number;
  truckId: number;
  truckName: string | null;
  plate: string;
  driverName: string | null;
  fromCity: string;
  toCity: string;
  distanceKm: number;
  openedAt: number;
  closedAt: number | null;
  freightInr: number;
  spendInr: number;
  /** Bhatta and diesel reward paid to the driver at settlement (task 27). */
  driverPayInr: number;
  /** Freight − spends − driver pay. */
  earningInr: number;
}

export interface TruckLine {
  truckId: number;
  name: string | null;
  plate: string;
  /** By date, like the totals. */
  freightInr: number;
  spendInr: number;
  /** From trips closed in the period. */
  trips: number;
  km: number;
  costPerKmInr: number | null;
  /** km ÷ litres filled, one decimal; null when no litres were said. */
  kmpl: number | null;
  ratedKmpl: number;
}

export interface DriverLine {
  driverId: number;
  name: string;
  trips: number;
  km: number;
  entries: number;
  spendInr: number;
}

export type Insight =
  | { kind: "top_category"; category: Category; percent: number }
  | { kind: "spend_up" | "spend_down"; percent: number }
  | { kind: "low_mileage"; truck: string; kmpl: number; ratedKmpl: number }
  | { kind: "costly_truck"; truck: string; costPerKmInr: number; fleetPerKmInr: number }
  | { kind: "loss_trips"; count: number };

export interface Report {
  days: ReportDays;
  from: number;
  to: number;
  freightInr: number;
  spendInr: number;
  /** Bhatta and rewards of trips settled in the period: part of what the owner paid out. */
  driverPayInr: number;
  earningInr: number;
  previous: { freightInr: number; spendInr: number; driverPayInr: number; earningInr: number };
  costPerKmInr: number | null;
  tripCount: number;
  km: number;
  buckets: Bucket[];
  categories: { category: Category; amountInr: number; percent: number }[];
  trucks: TruckLine[];
  drivers: DriverLine[];
  trips: TripLine[];
  insights: Insight[];
}

export interface ReportInput {
  days: ReportDays;
  now: number;
  trucks: readonly Pick<Truck, "id" | "name" | "plate" | "mileage_kmpl_x10">[];
  /** Confirmed entries from `previousFrom` to `to`. */
  entries: readonly LedgerEntry[];
  /** Trips closed from `previousFrom` to `to`, newest first. */
  trips: readonly ReportTrip[];
  /** All confirmed entries of the trips closed in the current period. */
  tripEntries: readonly LedgerEntry[];
}

const isSpend = (e: LedgerEntry) => categoryEffect(e.category) === "spend";
const isFreight = (e: LedgerEntry) => categoryEffect(e.category) === "income";
const within = (ms: number | null, from: number, to: number) => ms !== null && ms >= from && ms < to;
const sum = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0);
const perKm = (spend: number, km: number) => (km > 0 ? Math.round(spend / km) : null);
/** What a settled trip paid its driver (0 for trips settled before pay was tracked). */
const payOf = (trip: Pick<ReportTrip, "bhatta_inr" | "bachat_inr">) => (trip.bhatta_inr ?? 0) + (trip.bachat_inr ?? 0);

/** One trip's money from its confirmed entries. */
export function tripLine(trip: ReportTrip, entries: readonly MoneyLine[]): TripLine {
  const money = computeTripMoney(trip.advance_inr, entries, trip.freight_inr);
  return {
    id: trip.id,
    truckId: trip.truck_id,
    truckName: trip.truck_name,
    plate: trip.truck_plate,
    driverName: trip.driver_name,
    fromCity: trip.from_city,
    toCity: trip.to_city,
    distanceKm: trip.distance_km,
    openedAt: trip.opened_at,
    closedAt: trip.closed_at,
    freightInr: money.freightReceivedInr,
    spendInr: money.spendsInr,
    driverPayInr: payOf(trip),
    earningInr: money.freightReceivedInr - money.spendsInr - payOf(trip),
  };
}

export function buildReport(input: ReportInput): Report {
  const { days, entries } = input;
  const { from, to, previousFrom } = reportRange(days, input.now);
  const closedNow = input.trips.filter((t) => within(t.closed_at, from, to));

  const moneyIn = (a: number, b: number, truckId?: number) => {
    const rows = entries.filter((e) => within(e.created_at, a, b) && (truckId === undefined || e.truck_id === truckId));
    const closed = input.trips.filter(
      (t) => within(t.closed_at, a, b) && (truckId === undefined || t.truck_id === truckId),
    );
    const freightInr = sum(rows.filter(isFreight).map((e) => e.amount_inr)) + sum(closed.map((t) => t.freight_inr));
    const spendInr = sum(rows.filter(isSpend).map((e) => e.amount_inr));
    const driverPayInr = sum(closed.map(payOf));
    return { freightInr, spendInr, driverPayInr, earningInr: freightInr - spendInr - driverPayInr };
  };

  const totals = moneyIn(from, to);

  // One bar a day up to a month, then one a week.
  const step = days === 90 ? 7 * DAY_MS : DAY_MS;
  const buckets: Bucket[] = [];
  for (let end = to; end > from; end -= step) {
    const start = Math.max(from, end - step);
    const m = moneyIn(start, end);
    buckets.unshift({ from: start, to: end, freightInr: m.freightInr, spendInr: m.spendInr });
  }

  const byCategory = new Map<Category, number>();
  for (const e of entries) {
    if (!isSpend(e) || !within(e.created_at, from, to)) continue;
    byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount_inr);
  }
  const categories = [...byCategory]
    .map(([category, amountInr]) => ({ category, amountInr, percent: Math.round((amountInr / totals.spendInr) * 100) }))
    .sort((a, b) => b.amountInr - a.amountInr);

  const entriesOf = new Map<number, LedgerEntry[]>();
  for (const e of input.tripEntries) {
    const list = entriesOf.get(e.trip_id);
    if (list) list.push(e);
    else entriesOf.set(e.trip_id, [e]);
  }
  const trips = closedNow.map((t) => tripLine(t, entriesOf.get(t.id) ?? []));

  const trucks = input.trucks
    .map((truck): TruckLine => {
      const mine = trips.filter((t) => t.truckId === truck.id);
      const km = sum(mine.map((t) => t.distanceKm));
      // Only trips where litres were said for every diesel fill give a true km/l.
      let litres = 0;
      let litreKm = 0;
      for (const t of mine) {
        const said = (entriesOf.get(t.id) ?? []).filter((e) => e.category === "diesel").map(dieselLitres);
        if (said.length === 0 || said.some((l) => l === null)) continue;
        litres += sum(said as number[]);
        litreKm += t.distanceKm;
      }
      const { freightInr, spendInr } = moneyIn(from, to, truck.id);
      return {
        truckId: truck.id,
        name: truck.name,
        plate: truck.plate,
        freightInr,
        spendInr,
        trips: mine.length,
        km,
        costPerKmInr: perKm(sum(mine.map((t) => t.spendInr)), km),
        kmpl: litres > 0 ? Math.round((litreKm / litres) * 10) / 10 : null,
        ratedKmpl: truck.mileage_kmpl_x10 / 10,
      };
    })
    .sort((a, b) => b.freightInr - b.spendInr - (a.freightInr - a.spendInr) || a.truckId - b.truckId);

  const drivers = new Map<number, DriverLine>();
  const driverOf = (id: number | null, name: string | null): DriverLine | null => {
    if (id === null) return null;
    const known = drivers.get(id) ?? { driverId: id, name: name ?? "—", trips: 0, km: 0, entries: 0, spendInr: 0 };
    drivers.set(id, known);
    return known;
  };
  for (const e of entries) {
    if (!within(e.created_at, from, to)) continue;
    const d = driverOf(e.driver_user_id, e.driver_name);
    if (!d) continue;
    d.entries += 1;
    if (isSpend(e)) d.spendInr += e.amount_inr;
  }
  for (const t of closedNow) {
    const d = driverOf(t.driver_id, t.driver_name);
    if (!d) continue;
    d.trips += 1;
    d.km += t.distance_km;
  }

  const km = sum(trips.map((t) => t.distanceKm));
  const facts: Omit<Report, "insights"> = {
    days,
    from,
    to,
    ...totals,
    previous: moneyIn(previousFrom, from),
    costPerKmInr: perKm(sum(trips.map((t) => t.spendInr)), km),
    tripCount: trips.length,
    km,
    buckets,
    categories,
    trucks,
    drivers: [...drivers.values()].sort((a, b) => b.km - a.km || a.driverId - b.driverId),
    trips,
  };
  return { ...facts, insights: findInsights(facts) };
}

/** Percent change from `before` to `now`; null when there was nothing before. */
export function changePercent(now: number, before: number): number | null {
  return before > 0 ? Math.round(((now - before) / before) * 100) : null;
}

/** The few things worth saying, most useful first. Each one is a fact from the report. */
export function findInsights(r: Omit<Report, "insights">): Insight[] {
  const out: Insight[] = [];
  const losses = r.trips.filter((t) => t.earningInr < 0).length;
  if (losses > 0) out.push({ kind: "loss_trips", count: losses });

  // More than 10 % under the truck's own mileage, worst first.
  const thirsty = r.trucks
    .filter((t) => t.kmpl !== null && t.kmpl < t.ratedKmpl * 0.9)
    .sort((a, b) => a.kmpl! / a.ratedKmpl - b.kmpl! / b.ratedKmpl)[0];
  if (thirsty) {
    out.push({
      kind: "low_mileage",
      truck: thirsty.name ?? thirsty.plate,
      kmpl: thirsty.kmpl!,
      ratedKmpl: thirsty.ratedKmpl,
    });
  }

  // At least 15 % above the fleet's own cost per km, only when there are trucks to compare.
  const measured = r.trucks.filter((t) => t.costPerKmInr !== null).sort((a, b) => b.costPerKmInr! - a.costPerKmInr!);
  if (measured.length > 1 && r.costPerKmInr && measured[0].costPerKmInr! >= r.costPerKmInr * 1.15) {
    out.push({
      kind: "costly_truck",
      truck: measured[0].name ?? measured[0].plate,
      costPerKmInr: measured[0].costPerKmInr!,
      fleetPerKmInr: r.costPerKmInr,
    });
  }

  const change = changePercent(r.spendInr, r.previous.spendInr);
  if (change !== null && change >= 10) out.push({ kind: "spend_up", percent: change });
  if (change !== null && change <= -10) out.push({ kind: "spend_down", percent: -change });

  const top = r.categories[0];
  if (top) out.push({ kind: "top_category", category: top.category, percent: top.percent });
  return out;
}

// ---------------------------------------------------------------------------
// CSV export (opens in Excel and Google Sheets)
// ---------------------------------------------------------------------------

type Cell = string | number | null;

/**
 * One CSV cell. Text that starts like a formula gets a leading apostrophe, so a
 * spoken or typed "=..." can never run as a formula on the owner's computer.
 */
export function csvCell(value: Cell): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The byte-order mark makes Excel read Hindi, Telugu and the rest correctly. */
export function toCsv(rows: readonly (readonly Cell[])[]): string {
  return `﻿${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

const istStamp = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "2026-12-08 14:05" in India time. */
export function istText(ms: number): string {
  return istStamp.format(ms).replace(", ", " ");
}

export function ledgerCsv(entries: readonly LedgerEntry[]): string {
  const head = ["Date and time (IST)", "Truck", "Number", "Driver", "Type", "Amount (INR)"];
  const more = ["Quantity", "Unit", "Place", "Paid by", "Paid to", "What was said"];
  return toCsv([
    [...head, ...more],
    ...entries.map((e) => [
      istText(e.created_at),
      e.truck_name,
      e.truck_plate,
      e.driver_name,
      e.category,
      e.amount_inr,
      e.quantity,
      e.unit,
      e.place,
      e.payment_mode,
      e.counterparty,
      e.transcript,
    ]),
  ]);
}

export function tripsCsv(trips: readonly TripLine[]): string {
  const head = ["Trip", "Truck", "Number", "Driver", "From", "To", "Km"];
  const more = ["Started (IST)", "Closed (IST)", "Freight (INR)", "Spend (INR)", "Earning (INR)"];
  return toCsv([
    [...head, ...more],
    ...trips.map((t) => [
      t.id,
      t.truckName,
      t.plate,
      t.driverName,
      t.fromCity,
      t.toCity,
      t.distanceKm,
      istText(t.openedAt),
      t.closedAt === null ? null : istText(t.closedAt),
      t.freightInr,
      t.spendInr,
      t.earningInr,
    ]),
  ]);
}
