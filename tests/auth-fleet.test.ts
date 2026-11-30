// Task 16: accounts, sessions and the owner's fleet (docs/V2_CONTRACT.md §3).
// Route handlers are called directly with real Request objects and real
// signed cookies. Each test gets its own temp DATA_DIR, so the database and
// session.secret are fresh every time and ./data is never touched.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as demoPost } from "@/app/api/auth/demo/route";
import { POST as joinPost } from "@/app/api/auth/driver-join/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { POST as signupPost } from "@/app/api/auth/owner-signup/route";
import { GET as audioGet } from "@/app/api/audio/[id]/route";
import { GET as driverGet } from "@/app/api/driver/[truckId]/route";
import { PATCH as entryPatch } from "@/app/api/entries/[id]/route";
import { GET as ledgerGet } from "@/app/api/entries/list/route";
import { POST as entriesPost } from "@/app/api/entries/route";
import { POST as removePost } from "@/app/api/fleet/drivers/[id]/remove/route";
import { GET as fleetGet } from "@/app/api/fleet/route";
import { POST as tripsPost } from "@/app/api/fleet/trips/route";
import { PATCH as truckPatch } from "@/app/api/fleet/trucks/[id]/route";
import { POST as trucksPost } from "@/app/api/fleet/trucks/route";
import { GET as meGet, PATCH as mePatch } from "@/app/api/me/route";
import { POST as settlePost } from "@/app/api/settle/route";
import { GET as summaryGet } from "@/app/api/summary/route";
import { GET as trucksGet } from "@/app/api/trucks/route";
import { resetLockouts } from "@/lib/auth/lockout";
import { forgetSessionSecrets, readSessionToken, SECRET_FILE } from "@/lib/auth/session";
import { closeDb, defaultDbPath, getDb, openDb, SCHEMA_SQL } from "@/lib/db";
import { parse } from "@/lib/parser";
import { getTrip, getTruck, getUserByUsername, listEntries } from "@/lib/repo";

let dir: string;
let previousDataDir: string | undefined;

beforeEach(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-auth-fleet-"));
  process.env.DATA_DIR = dir;
  closeDb();
  resetLockouts();
});

afterEach(() => {
  vi.useRealTimers();
  closeDb();
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  rmSync(dir, { recursive: true, force: true });
});

// Helpers -----------------------------------------------------------------------

const BASE = "http://localhost";
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function req(url: string, init: { method?: string; body?: unknown; cookie?: string | null } = {}): Request {
  const headers = new Headers();
  if (init.cookie) headers.set("cookie", init.cookie);
  let body: BodyInit | undefined;
  if (init.body instanceof FormData) body = init.body;
  else if (init.body !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(init.body);
  }
  return new Request(`${BASE}${url}`, { method: init.method ?? (body ? "POST" : "GET"), headers, body });
}

/** "gk_session=<token>" from a response's Set-Cookie, for the next request. */
function cookieOf(res: Response): string {
  const set = res.headers.get("set-cookie") ?? "";
  const pair = set.split(";")[0];
  expect(pair.startsWith("gk_session=")).toBe(true);
  return pair;
}

async function json(res: Response | Promise<Response>): Promise<{ status: number; body: Json }> {
  const r = await res;
  return { status: r.status, body: (await r.json()) as Json };
}

async function demo(as: "owner" | "raju" | "suresh"): Promise<string> {
  const res = await demoPost(req("/api/auth/demo", { body: { as } }));
  expect(res.status).toBe(200);
  return cookieOf(res);
}

const login = (username: string, pin: string) => loginPost(req("/api/auth/login", { body: { username, pin } }));
const me = (cookie: string | null) => json(meGet(req("/api/me", { cookie })));
const params = <K extends string>(key: K, value: number | string) =>
  ({ params: Promise.resolve({ [key]: String(value) }) }) as { params: Promise<Record<K, string>> };

async function signupOwner(username = "anil", fleetName = "Anil Roadways") {
  const res = await signupPost(
    req("/api/auth/owner-signup", { body: { name: "Anil", fleetName, username, pin: "4321", lang: "en" } }),
  );
  expect(res.status).toBe(201);
  const cookie = cookieOf(res);
  const body = (await res.json()) as Json;
  return { cookie, fleet: body.fleet as Json, user: body.user as Json };
}

async function joinDriver(joinCode: string, username: string) {
  const res = await joinPost(
    req("/api/auth/driver-join", { body: { joinCode, name: "Bablu", username, pin: "5555", lang: "hi" } }),
  );
  expect(res.status).toBe(201);
  return { cookie: cookieOf(res), user: ((await res.json()) as Json).user as Json };
}

const PC001 = "Nagpur cross kiya, 120 litre diesel bhara 11,400 diya UPI se";

function entryForm(truckId: number, tripId: number, withClip = false): FormData {
  const f = new FormData();
  f.append("entries", JSON.stringify(parse(PC001, "hi").entries));
  f.append("transcript", PC001);
  f.append("truckId", String(truckId));
  f.append("tripId", String(tripId));
  if (withClip) f.append("audio", new Blob([new Uint8Array([1, 2, 3, 4])], { type: "audio/webm" }), "clip.webm");
  return f;
}

const postEntry = (cookie: string, truckId: number, tripId: number, withClip = false) =>
  json(entriesPost(req("/api/entries", { body: entryForm(truckId, tripId, withClip), cookie })));

// Sign-up, join, login, logout, demo ---------------------------------------------

describe("accounts", () => {
  it("demo owner: cookie is httpOnly + SameSite=Lax for 30 days; /api/me shows the join code", async () => {
    const res = await demoPost(req("/api/auth/demo", { body: { as: "owner" } }));
    expect(res.status).toBe(200);
    const set = res.headers.get("set-cookie") ?? "";
    expect(set).toMatch(/^gk_session=v1\./);
    expect(set).toContain("HttpOnly");
    expect(set).toContain("SameSite=Lax");
    expect(set).toContain(`Max-Age=${30 * 24 * 60 * 60}`);
    expect(set).not.toContain("Secure"); // plain http://localhost must keep working
    const body = (await res.json()) as Json;
    expect(body.user).toMatchObject({ username: "ramesh", role: "owner" });
    expect(JSON.stringify(body)).not.toMatch(/pin_hash|pin_salt/);

    const m = await me(cookieOf(res));
    expect(m.status).toBe(200);
    expect(m.body).toMatchObject({
      user: { name: "Ramesh", username: "ramesh", role: "owner" },
      fleet: { name: "Ramesh Transport", joinCode: "DEMO42" },
      truck: null,
      trip: null,
    });
  });

  it("demo drivers see their own truck and open trip, and no join code", async () => {
    const raju = await me(await demo("raju"));
    expect(raju.body.user).toMatchObject({ username: "raju", role: "driver", lang: "te" });
    expect(raju.body.fleet.joinCode).toBeUndefined();
    expect(raju.body.truck).toMatchObject({ plate: "TS08 UA 4521", mileageKmpl: 3.5 });
    expect(raju.body.trip).toMatchObject({ status: "open", advanceInr: 10000, balanceInr: 10000 });
    const suresh = await me(await demo("suresh"));
    expect(suresh.body.truck.plate).toBe("AP39 TB 7788");
    expect(suresh.body.user.lang).toBe("hi");
    expect((await json(demoPost(req("/api/auth/demo", { body: { as: "admin" } })))).status).toBe(400);
  });

  it("demo PINs work with the normal login: ramesh/1234, raju/1111, suresh/2222", async () => {
    for (const [u, p] of [["ramesh", "1234"], ["raju", "1111"], ["suresh", "2222"]]) {
      const res = await login(u, p);
      expect(res.status).toBe(200);
      expect((await me(cookieOf(res))).body.user.username).toBe(u);
    }
  });

  it("owner sign-up creates a fleet with a 6-character join code; usernames are unique", async () => {
    const { cookie, fleet, user } = await signupOwner();
    expect(user).toMatchObject({ username: "anil", role: "owner", lang: "en" });
    expect(fleet.joinCode).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
    expect((await me(cookie)).body.fleet).toMatchObject({ name: "Anil Roadways", joinCode: fleet.joinCode });

    const taken = await json(
      signupPost(req("/api/auth/owner-signup", { body: { name: "X", fleetName: "Y", username: "RAJU", pin: "1234", lang: "hi" } })),
    );
    expect(taken).toMatchObject({ status: 409, body: { error: "username_taken" } });
    for (const bad of [{ pin: "123" }, { pin: "12a4" }, { username: "ab" }, { username: "Has Space" }, { lang: "xx" }, { name: "" }]) {
      const body = { name: "Anil", fleetName: "F", username: "newuser", pin: "1234", lang: "en", ...bad };
      expect((await json(signupPost(req("/api/auth/owner-signup", { body })))).status).toBe(400);
    }
  });

  it("driver join: code is case/dash tolerant; a bad code is 404; no truck yet", async () => {
    const { fleet } = await signupOwner();
    const code = String(fleet.joinCode);
    const { cookie } = await joinDriver(`${code.slice(0, 3).toLowerCase()}-${code.slice(3)}`, "bablu");
    const m = await me(cookie);
    expect(m.body).toMatchObject({ user: { role: "driver" }, fleet: { name: "Anil Roadways" }, truck: null, trip: null });

    const bad = await json(
      joinPost(req("/api/auth/driver-join", { body: { joinCode: "ZZZZZZ", name: "B", username: "bobby", pin: "1111", lang: "hi" } })),
    );
    expect(bad).toMatchObject({ status: 404, body: { error: "bad_join_code" } });
  });

  it("logout clears the cookie; no cookie or a forged one → 401", async () => {
    const cookie = await demo("owner");
    const out = await logoutPost(req("/api/auth/logout", { method: "POST", cookie }));
    expect(out.status).toBe(200);
    expect(out.headers.get("set-cookie")).toMatch(/^gk_session=;.*Max-Age=0/);

    expect((await me(null)).status).toBe(401);
    const [head, payload] = cookie.slice("gk_session=".length).split(".");
    expect((await me(`gk_session=${head}.${payload}.forged`)).status).toBe(401);
    expect((await me("gk_session=junk")).status).toBe(401);
  });

  it("PATCH /api/me changes the language (any of the 10, nothing else)", async () => {
    const cookie = await demo("raju");
    expect((await json(mePatch(req("/api/me", { method: "PATCH", body: { lang: "ta" }, cookie })))).body.user.lang).toBe("ta");
    expect((await json(mePatch(req("/api/me", { method: "PATCH", body: { lang: "fr" }, cookie })))).status).toBe(400);
    expect((await me(cookie)).body.user.lang).toBe("ta");
  });
});

describe("wrong PINs and lockout", () => {
  it("wrong PIN → 401; the fifth → 429 for 60 s even with the right PIN; then it works again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T09:00:00Z"));
    for (let i = 1; i <= 4; i++) expect((await json(login("ramesh", "9999"))).body.error).toBe("wrong_pin");
    const fifth = await login("ramesh", "9999");
    expect(fifth.status).toBe(429);
    expect(Number(fifth.headers.get("retry-after"))).toBe(60);
    expect((await login("ramesh", "1234")).status).toBe(429);
    // Other usernames are not affected.
    expect((await login("raju", "1111")).status).toBe(200);

    vi.setSystemTime(new Date("2026-11-29T09:01:01Z"));
    expect((await login("ramesh", "1234")).status).toBe(200);
  });

  it("an unknown username gets the same 401 as a wrong PIN", async () => {
    expect(await json(login("nobody", "1234"))).toMatchObject({ status: 401, body: { error: "wrong_pin" } });
  });
});

// Removing a driver -----------------------------------------------------------------

describe("remove a driver", () => {
  it("one tap: status removed, truck unassigned, cookie dead, login 403; user and ledger rows stay", async () => {
    const owner = await demo("owner");
    const raju = await demo("raju");
    const saved = await postEntry(raju, 1, 1);
    expect(saved.status).toBe(201);
    const rajuId = getUserByUsername("raju")!.id;

    const removed = await json(removePost(req(`/api/fleet/drivers/${rajuId}/remove`, { method: "POST", cookie: owner }), params("id", rajuId)));
    expect(removed).toMatchObject({ status: 200, body: { driver: { id: rajuId, status: "removed", truckId: null } } });
    expect(getTruck(1)?.driver_id).toBeNull();

    expect(await me(raju)).toMatchObject({ status: 403, body: { error: "removed" } });
    expect((await postEntry(raju, 1, 1)).status).toBe(403);
    expect(await json(login("raju", "1111"))).toMatchObject({ status: 403, body: { error: "removed" } });
    expect((await json(demoPost(req("/api/auth/demo", { body: { as: "raju" } })))).status).toBe(403);

    // Never deleted: the user row and his ledger rows are still there and still shown to the owner.
    expect(getUserByUsername("raju")).toMatchObject({ status: "removed" });
    expect(listEntries({ truckId: 1 })).toHaveLength(1);
    const ledger = await json(ledgerGet(req("/api/entries/list?truckId=1", { cookie: owner })));
    expect(ledger.body.entries).toHaveLength(1);
    expect(ledger.body.entries[0].driver_name).toBe("Raju");
    const fleet = await json(fleetGet(req("/api/fleet", { cookie: owner })));
    expect(fleet.body.drivers.map((d: Json) => [d.username, d.status])).toEqual([["suresh", "active"], ["raju", "removed"]]);

    // A removed driver cannot be given a truck again.
    const assign = await json(truckPatch(req("/api/fleet/trucks/1", { method: "PATCH", body: { driverId: rajuId }, cookie: owner }), params("id", 1)));
    expect(assign).toMatchObject({ status: 409, body: { error: "driver_removed" } });
  });

  it("drivers cannot use owner routes", async () => {
    const raju = await demo("raju");
    expect((await json(fleetGet(req("/api/fleet", { cookie: raju })))).status).toBe(403);
    const sureshId = getUserByUsername("suresh")!.id;
    expect((await removePost(req(`/api/fleet/drivers/${sureshId}/remove`, { method: "POST", cookie: raju }), params("id", sureshId))).status).toBe(403);
    expect((await settlePost(req("/api/settle", { body: { tripId: 1, freightInr: 0 }, cookie: raju }))).status).toBe(403);
  });
});

// Fleet: trucks, assignment, trips -----------------------------------------------------

describe("fleet management", () => {
  it("add truck, assign, start trip (409 when one is open), driver records, unassign", async () => {
    const { cookie: owner, fleet } = await signupOwner();
    const { cookie: driver, user } = await joinDriver(String(fleet.joinCode), "bablu");

    const added = await json(trucksPost(req("/api/fleet/trucks", { body: { plate: "ka01 ab 1234", mileageKmpl: 4.5 }, cookie: owner })));
    expect(added).toMatchObject({ status: 201, body: { truck: { plate: "KA01 AB 1234", mileageKmpl: 4.5, driverId: null, openTrip: null } } });
    const truckId = added.body.truck.id as number;
    const dup = await json(trucksPost(req("/api/fleet/trucks", { body: { plate: "KA01AB1234", mileageKmpl: 4 }, cookie: owner })));
    expect(dup.status).toBe(409);

    const patchTruck = (driverId: number | null) =>
      json(truckPatch(req(`/api/fleet/trucks/${truckId}`, { method: "PATCH", body: { driverId }, cookie: owner }), params("id", truckId)));
    expect((await patchTruck(user.id)).body.truck.driverId).toBe(user.id);
    expect((await me(driver)).body).toMatchObject({ truck: { id: truckId }, trip: null });

    const start = (body: Json) => json(tripsPost(req("/api/fleet/trips", { body, cookie: owner })));
    const trip = { truckId, fromCity: "Bengaluru", toCity: "Chennai", distanceKm: 350, advanceInr: 8000 };
    const started = await start(trip);
    expect(started).toMatchObject({ status: 201, body: { trip: { truckId, status: "open", driverId: user.id, advanceInr: 8000 } } });
    expect(await start(trip)).toMatchObject({ status: 409, body: { error: "trip_open" } });
    expect((await start({ ...trip, distanceKm: 0 })).status).toBe(400);
    expect((await start({ ...trip, advanceInr: 10.5 })).status).toBe(400);

    const tripId = started.body.trip.id as number;
    expect((await me(driver)).body.trip).toMatchObject({ id: tripId, balanceInr: 8000 });
    expect((await postEntry(driver, truckId, tripId)).status).toBe(201);
    const view = await json(fleetGet(req("/api/fleet", { cookie: owner })));
    expect(view.body.trucks[0]).toMatchObject({ id: truckId, driverId: user.id, openTrip: { balanceInr: 8000 - 11400 } });
    expect(view.body.drivers).toEqual([{ id: user.id, name: "Bablu", username: "bablu", lang: "hi", status: "active", truckId }]);

    // Settle closes it, then a new trip can start.
    expect((await json(settlePost(req("/api/settle", { body: { tripId, freightInr: 20000 }, cookie: owner })))).status).toBe(200);
    expect((await start(trip)).status).toBe(201);

    // Unassign: the driver now has no truck and cannot record.
    expect((await patchTruck(null)).body.truck.driverId).toBeNull();
    expect((await me(driver)).body).toMatchObject({ truck: null, trip: null });
    expect(await postEntry(driver, truckId, tripId + 1)).toMatchObject({ status: 409, body: { error: "no_truck" } });
  });

  it("assigning a driver to a second truck moves him (one truck per driver)", async () => {
    const owner = await demo("owner");
    const rajuId = getUserByUsername("raju")!.id;
    const res = await json(truckPatch(req("/api/fleet/trucks/2", { method: "PATCH", body: { driverId: rajuId }, cookie: owner }), params("id", 2)));
    expect(res.body.truck.driverId).toBe(rajuId);
    expect(getTruck(1)?.driver_id).toBeNull();
    expect((await me(await demo("raju"))).body.truck.plate).toBe("AP39 TB 7788");
    expect((await me(await demo("suresh"))).body.truck).toBeNull();
  });

  it("a driver can only record for his own truck and play his own clips", async () => {
    const raju = await demo("raju");
    const suresh = await demo("suresh");
    expect(await postEntry(raju, 2, 2)).toMatchObject({ status: 403, body: { error: "not_your_truck" } });
    expect((await postEntry(await demo("owner"), 1, 1)).status).toBe(403); // owners do not record
    const mine = await postEntry(suresh, 2, 2, true);
    expect(mine.status).toBe(201);
    const id = mine.body.entries[0].id as number;
    expect((await audioGet(req(`/api/audio/${id}`, { cookie: suresh }), params("id", id))).status).toBe(200);
    expect((await audioGet(req(`/api/audio/${id}`, { cookie: raju }), params("id", id))).status).toBe(404);
    expect((await driverGet(req("/api/driver/2", { cookie: raju }), params("truckId", 2))).status).toBe(403);
    expect((await entryPatch(req(`/api/entries/${id}`, { method: "PATCH", body: { status: "cancelled" }, cookie: raju }), params("id", id))).status).toBe(403);
    const ledger = await json(ledgerGet(req("/api/entries/list?truckId=2", { cookie: raju })));
    expect(ledger.status).toBe(403);
    expect((await json(trucksGet(req("/api/trucks", { cookie: raju })))).body.trucks.map((t: Json) => t.truck.id)).toEqual([1]);
  });
});

// Owner A cannot see owner B ------------------------------------------------------------

describe("fleet isolation", () => {
  it("a second owner sees none of the demo fleet's trucks, entries, summary, clips or trips", async () => {
    const suresh = await demo("suresh");
    const saved = await postEntry(suresh, 2, 2, true);
    const entryId = saved.body.entries[0].id as number;
    const { cookie: other } = await signupOwner();
    await json(trucksPost(req("/api/fleet/trucks", { body: { plate: "MH12 XY 9999", mileageKmpl: 4 }, cookie: other })));

    const fleet = await json(fleetGet(req("/api/fleet", { cookie: other })));
    expect(fleet.body.drivers).toEqual([]);
    expect(fleet.body.trucks.map((t: Json) => t.plate)).toEqual(["MH12 XY 9999"]);
    expect((await json(trucksGet(req("/api/trucks", { cookie: other })))).body.trucks.map((t: Json) => t.truck.plate)).toEqual(["MH12 XY 9999"]);
    expect((await json(ledgerGet(req("/api/entries/list", { cookie: other })))).body.entries).toEqual([]);
    expect((await json(ledgerGet(req("/api/entries/list?truckId=2", { cookie: other })))).status).toBe(404);
    const summary = await json(summaryGet(req("/api/summary?lang=hi", { cookie: other })));
    expect(summary.status).toBe(200);
    expect(JSON.stringify(summary.body)).not.toContain("AP39");
    expect((await audioGet(req(`/api/audio/${entryId}`, { cookie: other }), params("id", entryId))).status).toBe(404);
    expect((await driverGet(req("/api/driver/2", { cookie: other }), params("truckId", 2))).status).toBe(404);
    expect((await entryPatch(req(`/api/entries/${entryId}`, { method: "PATCH", body: { status: "cancelled" }, cookie: other }), params("id", entryId))).status).toBe(404);
    expect((await json(settlePost(req("/api/settle", { body: { tripId: 2, freightInr: 0 }, cookie: other })))).status).toBe(404);
    expect(getTrip(2)?.status).toBe("open");
    expect((await truckPatch(req("/api/fleet/trucks/2", { method: "PATCH", body: { driverId: null }, cookie: other }), params("id", 2))).status).toBe(404);
    expect(getTruck(2)?.driver_id).not.toBeNull();
    const trip = { truckId: 2, fromCity: "A", toCity: "B", distanceKm: 10, advanceInr: 0 };
    expect((await tripsPost(req("/api/fleet/trips", { body: trip, cookie: other }))).status).toBe(404);
    const sureshId = getUserByUsername("suresh")!.id;
    expect((await removePost(req(`/api/fleet/drivers/${sureshId}/remove`, { method: "POST", cookie: other }), params("id", sureshId))).status).toBe(404);
    expect(getUserByUsername("suresh")?.status).toBe("active");

    // ...and the demo owner still sees all of it.
    const owner = await demo("owner");
    expect((await json(ledgerGet(req("/api/entries/list", { cookie: owner })))).body.entries).toHaveLength(1);
    expect((await audioGet(req(`/api/audio/${entryId}`, { cookie: owner }), params("id", entryId))).status).toBe(200);
  });
});

// Migration and the session secret ---------------------------------------------------------

describe("migration of a v1 database", () => {
  it("adds accounts and keeps every truck, trip and ledger row", async () => {
    // A v1 volume: the old tables only, filled like the v1 seed, plus one saved entry.
    const file = defaultDbPath();
    const old = new Database(file);
    old.exec(SCHEMA_SQL);
    old.prepare("INSERT INTO owners (name) VALUES ('Ramesh Transport')").run();
    old.prepare("INSERT INTO trucks (owner_id, plate, mileage_kmpl_x10) VALUES (1, 'TS08 UA 4521', 35), (1, 'AP39 TB 7788', 30)").run();
    old.prepare("INSERT INTO drivers (name, lang, truck_id) VALUES ('Raju', 'te', 1), ('Suresh', 'hi', 2)").run();
    old.prepare(
      "INSERT INTO trips (truck_id, from_city, to_city, distance_km, advance_inr, opened_at) VALUES (1, 'Hyderabad', 'Nagpur', 500, 10000, 1), (2, 'Nizamabad', 'Vijayawada', 420, 10000, 1)",
    ).run();
    old.prepare(
      "INSERT INTO entries (trip_id, truck_id, driver_id, category, amount_inr, payment_mode, transcript, created_at) VALUES (1, 1, 1, 'toll', 850, 'fastag', 'toll 850', 2)",
    ).run();
    old.close();

    // First start on the new code (getDb opens and migrates).
    const db = getDb();
    expect(db.prepare("SELECT COUNT(*) AS n FROM entries").get()).toEqual({ n: 1 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM trucks").get()).toEqual({ n: 2 });
    expect(db.prepare("SELECT join_code FROM fleets").all()).toEqual([{ join_code: "DEMO42" }]);
    const raju = getUserByUsername("raju")!;
    expect(raju).toMatchObject({ role: "driver", lang: "te", status: "active" });
    expect(getTruck(1)).toMatchObject({ fleet_id: 1, driver_id: raju.id });
    expect(listEntries({ truckId: 1 })[0]).toMatchObject({ amount_inr: 850, driver_user_id: raju.id, driver_name: "Raju" });
    expect(getTrip(1)?.driver_id).toBe(raju.id);

    // The demo PINs work on the migrated data, and Raju still sees his trip balance
    // (the 850 toll went on the owner's FASTag, so his cash is untouched).
    const res = await login("raju", "1111");
    expect(res.status).toBe(200);
    expect((await me(cookieOf(res))).body).toMatchObject({ truck: { plate: "TS08 UA 4521" }, trip: { id: 1, balanceInr: 10000 } });
    expect((await login("ramesh", "1234")).status).toBe(200);

    // Running the migration again changes nothing.
    closeDb();
    const again = openDb(file);
    expect(again.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 3 });
    expect(again.prepare("SELECT COUNT(*) AS n FROM fleets").get()).toEqual({ n: 1 });
    again.close();
  });
});

describe("session secret", () => {
  it("is created once in DATA_DIR and reused after a restart", async () => {
    const file = path.join(dir, SECRET_FILE);
    expect(existsSync(file)).toBe(false);
    const cookie = await demo("owner");
    expect(existsSync(file)).toBe(true);
    const first = readFileSync(file, "utf8");
    expect(first.trim()).toMatch(/^[0-9a-f]{64}$/);

    // "Restart": forget the cached key; the file is read back, not rewritten.
    forgetSessionSecrets();
    closeDb();
    expect(readSessionToken(cookie.slice("gk_session=".length))).not.toBeNull();
    expect((await me(cookie)).status).toBe(200);
    await demo("raju");
    expect(readFileSync(file, "utf8")).toBe(first);
  });
});
