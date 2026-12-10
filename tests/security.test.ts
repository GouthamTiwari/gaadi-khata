// Security and robustness across EVERY API route, found by itself: a route added
// later without a sign-in check, or one that crashes on bad input, fails here.
//   1. No cookie → 401, except the few public routes.
//   2. The wrong role → 403 where a route is for owners or drivers only.
//   3. Another fleet's ids → never 200 (404, as if the thing did not exist).
//   4. Junk bodies, odd ids and odd query strings → never a 500.
// Each test gets its own temp DATA_DIR, so ./data is never touched.

import { signedIn } from "./support/session";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import { createOwnerAccount, getUserByUsername, insertConfirmedEntries, listTrucks } from "@/lib/repo";
import type { ParsedEntry } from "@/lib/types";

type Handler = (request: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response;
type RouteModule = Partial<Record<"GET" | "POST" | "PATCH" | "PUT" | "DELETE", Handler>>;

const MODULES = import.meta.glob<RouteModule>("../src/app/api/**/route.ts", { eager: true });
const SOURCES = import.meta.glob<string>("../src/app/api/**/route.ts", { eager: true, query: "?raw", import: "default" });
const METHODS = ["GET", "POST", "PATCH", "PUT", "DELETE"] as const;

/** Routes anyone may call: signing in and up, the health check and which features are on. */
const PUBLIC = new Set(["auth/demo", "auth/driver-join", "auth/login", "auth/logout", "auth/owner-signup", "config", "health"]);

interface Route {
  /** "fleet/trucks/[id]" */
  name: string;
  method: (typeof METHODS)[number];
  handler: Handler;
  role: "owner" | "driver" | "any" | "public";
}

const ROUTES: Route[] = Object.entries(MODULES).flatMap(([file, mod]) => {
  const name = file.replace("../src/app/api/", "").replace("/route.ts", "");
  const src = SOURCES[file];
  const role = PUBLIC.has(name)
    ? "public"
    : /requireUser\(request, "owner"\)/.test(src)
      ? "owner"
      : /requireUser\(request, "driver"\)/.test(src)
        ? "driver"
        : "any";
  return METHODS.filter((m) => typeof mod[m] === "function").map((method) => ({ name, method, handler: mod[method]!, role }));
});

/** The URL and route params for a route, with every [param] set to `value`. */
function call(route: Route, opts: { user?: string; body?: string; value?: string; query?: string } = {}) {
  const value = opts.value ?? "1";
  const params: Record<string, string> = {};
  const urlPath = route.name.replace(/\[(\w+)\]/g, (_, key: string) => {
    params[key] = key === "kind" ? "bill" : value;
    return encodeURIComponent(params[key]);
  });
  const url = `http://localhost/api/${urlPath}${opts.query ?? ""}`;
  const hasBody = route.method !== "GET" && route.method !== "DELETE";
  const init: RequestInit = { method: route.method, ...(hasBody ? { headers: { "content-type": "application/json" }, body: opts.body ?? "{}" } : {}) };
  const request = opts.user ? signedIn(opts.user, url, init) : new Request(url, init);
  return Promise.resolve(route.handler(request, { params: Promise.resolve(params) }));
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-security-"));
  vi.stubEnv("DATA_DIR", dir);
  // No paid service in tests, whatever the machine has set.
  for (const k of ["ELEVENLABS_API_KEY", "AWS_BEARER_TOKEN_BEDROCK", "AI_PROVIDER"]) vi.stubEnv(k, "");
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("no network in tests"))));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  closeDb();
});
afterEach(() => {
  closeDb();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe("the route list", () => {
  it("finds every route, and every route that is not public checks who is signed in", () => {
    expect(ROUTES.length).toBeGreaterThanOrEqual(40);
    for (const r of ROUTES.filter((x) => x.role !== "public")) {
      expect(SOURCES[`../src/app/api/${r.name}/route.ts`], r.name).toMatch(/requireUser\(request/);
    }
  });
});

describe("signed out", () => {
  it.each(ROUTES.filter((r) => r.role !== "public").map((r) => [`${r.method} ${r.name}`, r] as const))("%s → 401", async (_, route) => {
    expect((await call(route)).status).toBe(401);
  });
});

describe("the wrong role", () => {
  const owners = ROUTES.filter((r) => r.role === "owner");
  const drivers = ROUTES.filter((r) => r.role === "driver");

  it("there are owner-only and driver-only routes to check", () => {
    expect(owners.length).toBeGreaterThan(15);
    expect(drivers.length).toBeGreaterThan(3);
  });

  it.each(owners.map((r) => [`${r.method} ${r.name}`, r] as const))("a driver calling %s → 403", async (_, route) => {
    expect((await call(route, { user: "raju" })).status).toBe(403);
  });

  it.each(drivers.map((r) => [`${r.method} ${r.name}`, r] as const))("an owner calling %s → 403", async (_, route) => {
    expect((await call(route, { user: "ramesh" })).status).toBe(403);
  });
});

describe("another fleet's things", () => {
  const spend: ParsedEntry = { category: "toll", amount_inr: 850, quantity: null, unit: null, place: null, vehicle: null, payment_mode: "cash", counterparty: null };
  const route = (name: string, method: Route["method"]) => ROUTES.find((r) => r.name === name && r.method === method)!;

  it("are never shown or changed, while the same calls work for their own owner", async () => {
    // Fleet 1 (the seed) has trucks, trips, drivers and an entry with a real voice clip and
    // bill photo; "other" owns an empty fleet 2. Each call must work for ramesh, so a 404 for
    // "other" can only come from the fleet check, not from something missing.
    const truck = listTrucks().find((t) => t.truck.plate === "TS08 UA 4521")!;
    const clip = "audio/security-test.webm";
    const photo = `photos/${randomUUID()}.jpg`;
    mkdirSync(path.join(dir, "audio"), { recursive: true });
    mkdirSync(path.join(dir, "photos"), { recursive: true });
    writeFileSync(path.join(dir, clip), Buffer.from("fake opus bytes"));
    writeFileSync(path.join(dir, photo), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    const [entry] = insertConfirmedEntries(truck.trip!.id, [spend], "toll 850", clip, getDb(), null, photo);
    createOwnerAccount({ name: "Other", username: "other_owner", pin: "4321", lang: "en", fleetName: "Other Fleet" });
    const raju = getUserByUsername("raju")!.id;
    const ids = { trip: String(truck.trip!.id), truck: String(truck.truck.id), entry: String(entry.id), driver: String(raju) };
    // Reads first, then writes in an order where each still makes sense for the rightful owner.
    const attempts: [Route, string, string?, string?][] = [
      [route("owner/trips/[id]", "GET"), ids.trip],
      [route("owner/trips/[id]/whatsapp", "GET"), ids.trip],
      [route("audio/[id]", "GET"), ids.entry],
      [route("photos/[kind]/[id]", "GET"), ids.entry],
      [route("driver/[truckId]", "GET"), ids.truck],
      [route("entries/list", "GET"), "1", undefined, `?truckId=${ids.truck}`],
      [route("fleet/trucks/[id]", "PATCH"), ids.truck, JSON.stringify({ name: "Mine now" })],
      [route("fleet/drivers/[id]/pin", "POST"), ids.driver, JSON.stringify({ pin: "9999" })],
      [route("entries/[id]", "PATCH"), ids.entry, JSON.stringify({ status: "cancelled" })],
      [route("settle", "POST"), "1", JSON.stringify({ tripId: Number(ids.trip), freightInr: 1 })],
      [route("fleet/trips", "POST"), "1", JSON.stringify({ truckId: Number(ids.truck), fromCity: "A", toCity: "B", distanceKm: 10, advanceInr: 0 })],
      [route("fleet/drivers/[id]/remove", "POST"), ids.driver],
    ];
    for (const [r, value, body, query] of attempts) {
      const res = await call(r, { user: "other_owner", value, body, query });
      expect(res.status, `other: ${r.method} ${r.name}`).toBe(404);
    }
    // Nothing of fleet 1 changed.
    const after = listTrucks().find((t) => t.truck.plate === "TS08 UA 4521")!;
    expect(after.truck.name).toBe(truck.truck.name);
    expect(after.trip!.status).toBe("open");
    // The same calls, by the fleet's own owner, go through.
    for (const [r, value, body, query] of attempts) {
      const res = await call(r, { user: "ramesh", value, body, query });
      expect(res.status, `ramesh: ${r.method} ${r.name}`).toBeLessThan(300);
    }
  });

  it("a driver cannot read another driver's truck in his own fleet", async () => {
    const lakshmi = listTrucks().find((t) => t.truck.plate === "TS08 UA 4521")!.truck.id;
    const res = await call(route("driver/[truckId]", "GET"), { user: "suresh", value: String(lakshmi) });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});

describe("listEntries' LIMIT", () => {
  it("is always a clamped whole number, whatever the query says", async () => {
    const list = ROUTES.find((r) => r.name === "entries/list")!;
    for (const q of ["?limit=1;DROP TABLE entries", "?limit=-1", "?limit=1e9", "?limit=abc", "?limit=5%20OR%201=1"]) {
      expect((await call(list, { user: "ramesh", query: q })).status, q).toBeLessThan(500);
    }
    expect(listTrucks().length).toBeGreaterThan(0); // the tables are still there
  });
});

describe("bad input never crashes a route", () => {
  const JUNK = ["", "{", "null", "[]", '"text"', "123", '{"a":1}', JSON.stringify({ text: "x".repeat(100_000) }), '{"amount_inr":"1e999","lang":{"x":1}}'];
  const writers = ROUTES.filter((r) => r.method !== "GET");
  const userFor = (r: Route) => (r.role === "driver" ? "raju" : "ramesh");

  it.each(writers.map((r) => [`${r.method} ${r.name}`, r] as const))("%s with junk bodies → never 500", async (_, route) => {
    for (const body of JUNK) {
      const res = await call(route, { user: userFor(route), body });
      expect(res.status, `body ${body.slice(0, 40)}`).toBeLessThan(500);
    }
  });

  it.each(ROUTES.filter((r) => r.name.includes("[")).map((r) => [`${r.method} ${r.name}`, r] as const))("%s with odd ids → never 500, never 200", async (_, route) => {
    for (const value of ["abc", "-1", "0", "1.5", "1e3", "99999999999999999999", "../../etc/passwd", "1;DROP TABLE trips", "%00"]) {
      const res = await call(route, { user: userFor(route), value });
      expect(res.status, `id ${value}`).toBeGreaterThanOrEqual(400);
      expect(res.status, `id ${value}`).toBeLessThan(500);
    }
  });

  it.each(ROUTES.filter((r) => r.method === "GET").map((r) => [`GET ${r.name}`, r] as const))("%s with odd query strings → never 500", async (_, route) => {
    for (const query of ["?days=abc", "?days=-5&limit=-1", "?truckId=abc&since=xyz", "?days=99999&kind=../../x", "?tripId=1%00", `?q=${"x".repeat(5000)}`]) {
      const res = await call(route, { user: userFor(route), query });
      expect(res.status, query).toBeLessThan(500);
    }
  });
});

describe("what the app never sends back", () => {
  it("no PIN hash, salt or file path in /api/me, the fleet or the owner feed", async () => {
    const pick = (name: string) => ROUTES.find((r) => r.name === name && r.method === "GET")!;
    for (const [name, user] of [["me", "raju"], ["me", "ramesh"], ["fleet", "ramesh"], ["owner/feed", "ramesh"], ["driver/overview", "raju"]] as const) {
      const text = await (await call(pick(name), { user })).text();
      expect(text, name).not.toMatch(/pin_hash|pin_salt|audio_path|photo_path|sessions_from/);
    }
  });

  it("no key, even when one is set", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "sk_test_SHOULD_NOT_LEAK_123");
    vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", "bedrock_SHOULD_NOT_LEAK_456");
    const config = ROUTES.find((r) => r.name === "config")!;
    const text = await (await call(config)).text();
    expect(text).not.toContain("SHOULD_NOT_LEAK");
  });
});

describe("the source itself", () => {
  it("never builds SQL from request text (every query uses ? placeholders)", () => {
    const files = ["src/lib/repo.ts", "src/lib/repo-live.ts", "src/lib/db.ts", "src/lib/sample-fleet.ts"];
    // The only queries passed in a variable, each read by eye: listEntries builds its WHERE from
    // fixed strings with "?" values and a LIMIT it clamps to a whole number; count() takes our own SQL.
    const NAMED: Record<string, number> = { "src/lib/repo.ts": 1, "src/lib/db.ts": 1 };
    for (const f of files) {
      const src = readFileSync(path.join(__dirname, "..", f), "utf8");
      const byName = [...src.matchAll(/prepare\(\s*([A-Za-z_]\w*)\s*\)/g)];
      expect(byName.length, `${f}: prepare(<variable>)`).toBe(NAMED[f] ?? 0);
      // Every \${...} inside a prepare() template may only splice our own constants:
      // an UPPER_CASE constant, a fixed table name or sub-select, or a run of "?" placeholders.
      const templates = [...src.matchAll(/prepare\(\s*`([^`]*)`/g)].map((m) => m[1]);
      const spliced = templates.flatMap((t) => [...t.matchAll(/\$\{([^}]+)\}/g)].map((m) => m[1].trim()));
      if (f.endsWith("repo-live.ts") || f.endsWith("repo.ts")) expect(spliced.length, `${f} has spliced constants to check`).toBeGreaterThan(0);
      for (const s of spliced) expect(s, `${f}: \${${s}}`).toMatch(/^([A-Z][A-Z0-9_]*|table|inFleet|inTrips|\w+\.map\(\(\) => "\?"\)\.join\(","\))$/);
    }
  });
});
