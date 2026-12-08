// Reports, the single owner feed, driver location, truck papers, PIN reset and
// the sample fleet. Each test gets its own temp DATA_DIR and a fresh database.

import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PATCH as patchLocation, POST as postLocation } from "@/app/api/driver/location/route";
import { POST as postEntries } from "@/app/api/entries/route";
import { POST as resetPin } from "@/app/api/fleet/drivers/[id]/pin/route";
import { PATCH as patchTruck } from "@/app/api/fleet/trucks/[id]/route";
import { GET as getMe } from "@/app/api/me/route";
import { GET as getFeed } from "@/app/api/owner/feed/route";
import { GET as getExport } from "@/app/api/owner/report/export/route";
import { GET as getReport } from "@/app/api/owner/report/route";
import { POST as sampleReset } from "@/app/api/owner/sample-reset/route";
import { GET as getTripSheet } from "@/app/api/owner/trips/[id]/route";
import { POST as login } from "@/app/api/auth/login/route";
import { resetLockouts } from "@/lib/auth/lockout";
import { DAY_MS, istDayStart } from "@/lib/dashboard";
import { closeDb, getDb } from "@/lib/db";
import { cityByName, distanceKm, nearestCity, tripProgress } from "@/lib/geo";
import { daysUntil, fleetReport, type OwnerFeed, type TripSheet } from "@/lib/owner-feed";
import { addTruck, closeTrip, createOwnerAccount, getUserByUsername, insertConfirmedEntries, listFleetTrucks } from "@/lib/repo";
import { addLocation, cleanDate, LOCATION_KEEP_DAYS, setShareLocation } from "@/lib/repo-live";
import { changePercent, csvCell, parseDays, toCsv, type Report } from "@/lib/reports";
import { ensureSampleHistory, resetSampleFleet } from "@/lib/sample-fleet";
import type { ParsedEntry } from "@/lib/types";
import { cookieFor, signedIn } from "./support/session";

let dir: string;
let previousDataDir: string | undefined;

beforeEach(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-reports-"));
  process.env.DATA_DIR = dir;
  closeDb();
  resetLockouts();
});

afterEach(() => {
  closeDb();
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  rmSync(dir, { recursive: true, force: true });
});

const URL_ = "http://localhost/api";
const json = (body: unknown, method = "POST"): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const params = (id: number | string) => ({ params: Promise.resolve({ id: String(id) }) });
const count = (sql: string, ...args: unknown[]) => (getDb().prepare(sql).get(...args) as { n: number }).n;

function spend(category: ParsedEntry["category"], amount_inr: number, over: Partial<ParsedEntry> = {}): ParsedEntry {
  return { category, amount_inr, quantity: null, unit: null, place: null, vehicle: null, payment_mode: "cash", counterparty: null, ...over };
}

function otherOwner(username = "kiran") {
  return createOwnerAccount({ name: "Kiran", username, pin: "9999", lang: "en", fleetName: "Kiran Roadways" });
}

describe("places", () => {
  it("names the nearest town, or none far from all of them", () => {
    expect(nearestCity({ lat: 17.39, lng: 78.49 })).toEqual({ city: "Hyderabad", km: 1 });
    expect(nearestCity({ lat: 51.5, lng: -0.12 })).toBeNull();
    expect(cityByName(" Vizag ")?.name).toBe("Visakhapatnam");
  });

  it("measures distance and progress along a trip", () => {
    expect(distanceKm(cityByName("Hyderabad")!, cityByName("Nagpur")!)).toBeGreaterThan(400);
    expect(tripProgress("Hyderabad", "Nagpur", cityByName("Hyderabad")!)).toBe(0);
    expect(tripProgress("Hyderabad", "Nagpur", cityByName("Nagpur")!)).toBe(1);
    expect(tripProgress("Hyderabad", "My village", cityByName("Nagpur")!)).toBeNull();
  });
});

describe("report maths", () => {
  it("adds up freight, spend and earning, and gives each trip its own line", () => {
    insertConfirmedEntries(1, [spend("diesel", 9200, { quantity: 100, unit: "litre" }), spend("toll", 800), spend("freight_received", 5000)], "x", null);
    closeTrip(1, 20000);
    insertConfirmedEntries(2, [spend("food", 300), spend("driver_advance", 2000)], "y", null);

    const r = fleetReport(1, 7);
    expect(r).toMatchObject({ freightInr: 25000, spendInr: 10300, earningInr: 14700, tripCount: 1, km: 500, costPerKmInr: 20 });
    expect(r.trips).toHaveLength(1);
    expect(r.trips[0]).toMatchObject({ freightInr: 25000, spendInr: 10000, earningInr: 15000, driverName: "Raju" });
    expect(r.trucks.find((t) => t.truckId === 1)).toMatchObject({ kmpl: 5, costPerKmInr: 20, trips: 1, spendInr: 10000 });
    expect(r.trucks.find((t) => t.truckId === 2)).toMatchObject({ kmpl: null, costPerKmInr: null, trips: 0, spendInr: 300 });
    expect(r.categories.map((c) => [c.category, c.percent])).toEqual([["diesel", 89], ["toll", 8], ["food", 3]]);
    expect(r.buckets).toHaveLength(7);
    expect(r.buckets.at(-1)).toMatchObject({ freightInr: 25000, spendInr: 10300 });
    expect(r.insights).toContainEqual({ kind: "top_category", category: "diesel", percent: 89 });
  });

  it("keeps the period before apart, but counts a closed trip's earlier days in its own line", () => {
    const [old] = insertConfirmedEntries(1, [spend("repair", 4000)], "x", null);
    insertConfirmedEntries(1, [spend("food", 1000)], "x", null);
    getDb().prepare("UPDATE entries SET created_at = ? WHERE id = ?").run(istDayStart() - 9 * DAY_MS, old.id);
    closeTrip(1, 0);
    const r = fleetReport(1, 7);
    expect(r.spendInr).toBe(1000);
    expect(r.previous.spendInr).toBe(4000);
    expect(r.trips[0].spendInr).toBe(5000);
    expect(r.insights).toContainEqual({ kind: "loss_trips", count: 1 });
    expect(r.insights).toContainEqual({ kind: "spend_down", percent: 75 });
  });

  it("does not count cancelled entries or give a km/l when litres are missing", () => {
    const [bad] = insertConfirmedEntries(1, [spend("diesel", 9200, { quantity: 100, unit: "litre" })], "x", null);
    insertConfirmedEntries(1, [spend("diesel", 5000)], "x", null);
    getDb().prepare("UPDATE entries SET status = 'cancelled' WHERE id = ?").run(bad.id);
    closeTrip(1, 0);
    const r = fleetReport(1, 30);
    expect(r.spendInr).toBe(5000);
    expect(r.trucks.find((t) => t.truckId === 1)?.kmpl).toBeNull();
  });

  it("is empty but valid for a fleet with nothing in it", () => {
    const { fleet } = otherOwner();
    const r = fleetReport(fleet.id, 90);
    expect(r).toMatchObject({ freightInr: 0, spendInr: 0, costPerKmInr: null, categories: [], trips: [], insights: [] });
    expect(r.buckets).toHaveLength(13);
    expect(changePercent(5, 0)).toBeNull();
  });

  it("writes CSV that a spreadsheet cannot run as a formula", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell(-5)).toBe("-5");
    expect(toCsv([["डीज़ल", null]])).toBe("﻿डीज़ल,\r\n");
    expect(parseDays("30")).toBe(30);
    expect(parseDays("31")).toBeNull();
  });
});

describe("report routes", () => {
  it("answer the owner only, for his own fleet only", async () => {
    insertConfirmedEntries(1, [spend("toll", 500)], "toll 500", null);
    otherOwner();
    const mine = (await getReport(signedIn("ramesh", `${URL_}/owner/report?days=7`)).json()) as Report;
    const theirs = (await getReport(signedIn("kiran", `${URL_}/owner/report?days=7`)).json()) as Report;
    expect([mine.spendInr, theirs.spendInr]).toEqual([500, 0]);
    expect(getReport(signedIn("raju", `${URL_}/owner/report?days=7`)).status).toBe(403);
    expect(getReport(new Request(`${URL_}/owner/report?days=7`)).status).toBe(401);
    expect(getReport(signedIn("ramesh", `${URL_}/owner/report?days=5`)).status).toBe(400);

    expect((await getTripSheet(signedIn("kiran", `${URL_}/owner/trips/1`), params(1))).status).toBe(404);
    const sheet = (await (await getTripSheet(signedIn("ramesh", `${URL_}/owner/trips/1`), params(1))).json()) as TripSheet;
    expect(sheet).toMatchObject({ trip: { id: 1, status: "open", spendInr: 500, closedAt: null }, settlement: { cashWithDriverInr: 9500 } });
  });

  it("export the ledger and the trips as a file", async () => {
    insertConfirmedEntries(1, [spend("toll", 500)], "toll 500, FASTag", null);
    const res = getExport(signedIn("ramesh", `${URL_}/owner/report/export?days=7&kind=ledger`));
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("content-disposition")).toContain("gaadi-khata-ledger-7-days.csv");
    const text = await res.text();
    expect(text).toContain("Lakshmi,TS08 UA 4521,Raju,toll,500");
    expect(text).toContain('"toll 500, FASTag"');
    expect(getExport(signedIn("ramesh", `${URL_}/owner/report/export?days=7&kind=users`)).status).toBe(400);
    expect(getExport(signedIn("raju", `${URL_}/owner/report/export?days=7&kind=ledger`)).status).toBe(403);
  });
});

describe("owner feed", () => {
  it("answers 304 until something changes", async () => {
    const first = getFeed(signedIn("ramesh", `${URL_}/owner/feed`));
    const etag = first.headers.get("etag")!;
    const body = (await first.json()) as OwnerFeed;
    expect(body.trucks).toHaveLength(2);
    expect(body.isSample).toBe(true);

    const again = () => getFeed(signedIn("ramesh", `${URL_}/owner/feed`, { headers: { "if-none-match": etag } }));
    const same = again();
    expect(same.status).toBe(304);
    expect(Number(same.headers.get("x-server-time"))).toBeGreaterThan(0);
    insertConfirmedEntries(1, [spend("toll", 500)], "toll", null);
    expect(again().status).toBe(200);
  });

  it("shows only the owner's own fleet and refuses a driver", async () => {
    otherOwner();
    const body = (await getFeed(signedIn("kiran", `${URL_}/owner/feed`)).json()) as OwnerFeed;
    expect(body).toMatchObject({ trucks: [], entries: [], live: [], docAlerts: [], isSample: false });
    expect(getFeed(signedIn("raju", `${URL_}/owner/feed`)).status).toBe(403);
  });
});

describe("driver location", () => {
  const here = { lat: 18.67, lng: 78.09, accuracyM: 15.4, speedKmph: 48.2 };
  const send = (who = "raju", body: unknown = here) => postLocation(signedIn(who, `${URL_}/driver/location`, json(body)));
  const share = (on: unknown, who = "raju") => patchLocation(signedIn(who, `${URL_}/driver/location`, json({ share: on }, "PATCH")));
  const live = async () => ((await getFeed(signedIn("ramesh", `${URL_}/owner/feed`)).json()) as OwnerFeed).live.find((l) => l.truckId === 1)!;

  it("keeps nothing until the driver turns it on, then shows the owner where he is", async () => {
    expect(await (await send()).json()).toEqual({ stored: false });
    expect(await live()).toMatchObject({ sharing: false, last: null, trail: [] });

    expect(await (await share(true)).json()).toEqual({ share: true });
    expect(await (await send()).json()).toEqual({ stored: true });
    const l = await live();
    expect(l).toMatchObject({ sharing: true, last: { accuracyM: 15, speedKmph: 48, near: { city: "Nizamabad", km: 0 } } });
    expect(l.progress).toBeGreaterThan(0.2);
    // A second point seconds later is skipped.
    expect(await (await send()).json()).toEqual({ stored: false });
  });

  it("turning it off deletes his points and hides him", async () => {
    await share(true);
    await send();
    await share(false);
    expect(count("SELECT COUNT(*) AS n FROM locations")).toBe(0);
    expect(await live()).toMatchObject({ sharing: false, last: null });
  });

  it("keeps nothing without an open trip and drops old points", async () => {
    const raju = getUserByUsername("raju")!.id;
    setShareLocation(raju, true);
    const p = { lat: 18, lng: 78, accuracyM: null, speedKmph: null };
    expect(addLocation(raju, p, Date.now() - (LOCATION_KEEP_DAYS + 1) * DAY_MS)).toBe(true);
    expect(addLocation(raju, p)).toBe(true);
    expect(count("SELECT COUNT(*) AS n FROM locations")).toBe(1);
    closeTrip(1, 0);
    expect(addLocation(raju, p, Date.now() + 60_000)).toBe(false);
  });

  it("refuses junk positions, owners and strangers", async () => {
    expect((await send("raju", { lat: 91, lng: 0 })).status).toBe(400);
    expect((await send("raju", { lat: "18", lng: 78 })).status).toBe(400);
    expect((await send("ramesh")).status).toBe(403);
    expect((await share("yes")).status).toBe(400);
    expect((await postLocation(new Request(`${URL_}/driver/location`, json(here)))).status).toBe(401);
  });

  it("puts the position on an entry only when he shares it", async () => {
    const save = async () => {
      const form = new FormData();
      form.append("entries", JSON.stringify([spend("toll", 500)]));
      form.append("transcript", "toll 500");
      form.append("truckId", "1");
      form.append("tripId", "1");
      form.append("lat", "18.67");
      form.append("lng", "78.09");
      const res = await postEntries(signedIn("raju", `${URL_}/entries`, { method: "POST", body: form }));
      expect(res.status).toBe(201);
      return ((await res.json()) as { entries: { lat: number | null; lng: number | null }[] }).entries[0];
    };
    expect(await save()).toMatchObject({ lat: null, lng: null });
    await share(true);
    expect(await save()).toMatchObject({ lat: 18.67, lng: 78.09 });
  });

  it("tells the driver's own screen what he chose", async () => {
    await share(true);
    expect(await getMe(signedIn("raju", `${URL_}/me`)).json()).toMatchObject({ user: { shareLocation: true }, fleet: { isSample: true } });
  });
});

describe("truck papers", () => {
  const patch = (docs: unknown, who = "ramesh", id = 1) => patchTruck(signedIn(who, `${URL_}/fleet/trucks/${id}`, json({ docs }, "PATCH")), params(id));
  const inDays = (n: number) => new Date(istDayStart() + n * DAY_MS + DAY_MS / 2).toISOString().slice(0, 10);

  it("warns from 30 days before the date and after it", async () => {
    expect((await patch({ insurance: inDays(12), fitness: inDays(200), puc: inDays(-3) })).status).toBe(200);
    const feed = (await getFeed(signedIn("ramesh", `${URL_}/owner/feed`)).json()) as OwnerFeed;
    expect(feed.docAlerts.map((d) => [d.kind, d.daysLeft])).toEqual([["puc", -3], ["insurance", 12]]);
    expect(Object.keys(feed.fleet.trucks[0].docs)).toHaveLength(3);
    await patch({ puc: null });
    expect(count("SELECT COUNT(*) AS n FROM truck_docs")).toBe(2);
  });

  it("refuses bad dates, unknown papers and other fleets, changing nothing", async () => {
    expect((await patch({ insurance: inDays(5), puc: "2026-02-30" })).status).toBe(400);
    expect((await patch({ licence: inDays(5) })).status).toBe(400);
    otherOwner();
    expect((await patch({ insurance: inDays(5) }, "kiran")).status).toBe(404);
    expect(count("SELECT COUNT(*) AS n FROM truck_docs")).toBe(0);
    expect(cleanDate("2028-02-29")).toBe("2028-02-29");
    expect(daysUntil(inDays(0), Date.now())).toBe(0);
  });
});

describe("PIN reset", () => {
  it("gives a new PIN and signs the old phone out", async () => {
    const raju = getUserByUsername("raju")!.id;
    const oldCookie = cookieFor("raju");
    await new Promise((r) => setTimeout(r, 5));
    const reset = await resetPin(signedIn("ramesh", `${URL_}/fleet/drivers/${raju}/pin`, json({ pin: "8642" })), params(raju));
    expect(reset.status).toBe(200);
    expect(getMe(new Request(`${URL_}/me`, { headers: { cookie: oldCookie } })).status).toBe(401);
    const tryPin = (pin: string) => login(new Request(`${URL_}/auth/login`, json({ username: "raju", pin })));
    expect((await tryPin("1111")).status).toBe(401);
    const ok = await tryPin("8642");
    expect(ok.status).toBe(200);
    const cookie = ok.headers.get("set-cookie")!.split(";")[0];
    expect(getMe(new Request(`${URL_}/me`, { headers: { cookie } })).status).toBe(200);
  });

  it("is refused for junk, other fleets, owners and drivers", async () => {
    const raju = getUserByUsername("raju")!.id;
    const ramesh = getUserByUsername("ramesh")!.id;
    otherOwner();
    const call = async (who: string, id: number, pin: unknown) =>
      (await resetPin(signedIn(who, `${URL_}/fleet/drivers/${id}/pin`, json({ pin })), params(id))).status;
    expect(await call("ramesh", raju, "12")).toBe(400);
    expect(await call("kiran", raju, "1234")).toBe(404);
    expect(await call("ramesh", ramesh, "1234")).toBe(404);
    expect(await call("suresh", raju, "1234")).toBe(403);
  });
});

describe("sample fleet", () => {
  it("adds its history once and keeps what visitors recorded", () => {
    insertConfirmedEntries(1, [spend("toll", 777)], "mine", null);
    expect(ensureSampleHistory()).toBe(true);
    const after = count("SELECT COUNT(*) AS n FROM entries");
    expect(after).toBeGreaterThan(300);
    expect(ensureSampleHistory()).toBe(false);
    expect(count("SELECT COUNT(*) AS n FROM entries")).toBe(after);
    expect(count("SELECT COUNT(*) AS n FROM entries WHERE amount_inr = 777")).toBe(1);
    // Nothing is dated in the future, and the two sign-in drivers still hold their full advance.
    expect(count("SELECT COUNT(*) AS n FROM entries WHERE created_at > ?", Date.now())).toBe(0);
    const suresh = listFleetTrucks(1).find((t) => t.truck.plate === "AP39 TB 7788")!;
    expect(suresh).toMatchObject({ balanceInr: 10000, trip: { status: "open" } });

    const r = fleetReport(1, 30);
    expect(r.earningInr).toBeGreaterThan(0);
    expect(r.tripCount).toBeGreaterThan(10);
    expect(r.insights.find((i) => i.kind === "low_mileage")).toMatchObject({ truck: "Bahubali" });
  });

  it("resets only itself", async () => {
    ensureSampleHistory();
    const { fleet } = otherOwner();
    addTruck(fleet.id, "GJ01 AB 1234", 40);
    insertConfirmedEntries(1, [spend("toll", 777)], "mine", null);
    expect(sampleReset(signedIn("kiran", `${URL_}/owner/sample-reset`, { method: "POST" })).status).toBe(403);
    const cookie = cookieFor("raju");
    expect(sampleReset(signedIn("ramesh", `${URL_}/owner/sample-reset`, { method: "POST" })).status).toBe(200);
    expect(count("SELECT COUNT(*) AS n FROM entries WHERE amount_inr = 777 AND transcript = 'mine'")).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM trucks WHERE fleet_id = ?", fleet.id)).toBe(1);
    expect(listFleetTrucks(1)).toHaveLength(4);
    // The sample driver stays signed in and has his truck and trip again.
    const me = (await getMe(new Request(`${URL_}/me`, { headers: { cookie } })).json()) as { truck: unknown; trip: unknown };
    expect(me.truck && me.trip).toBeTruthy();
    expect(resetSampleFleet().audioPaths).toEqual([]);
  });
});
