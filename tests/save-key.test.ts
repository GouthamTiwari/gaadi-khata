// A save sent twice with the same key (a retry after a lost answer, or the
// phone's offline queue) is saved once. Each test gets its own temp DATA_DIR.
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as postEntries } from "@/app/api/entries/route";
import { closeDb, getDb } from "@/lib/db";
import { parse } from "@/lib/parser";
import {
  closeTrip, entriesForSaveKey, entryTime, getTrip, insertConfirmedEntries, listEntries, MAX_OFFLINE_AGE_MS, RepoError,
} from "@/lib/repo";
import { signedIn } from "./support/session";

let dir: string;
let previousDataDir: string | undefined;

beforeEach(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-save-key-"));
  process.env.DATA_DIR = dir;
  closeDb();
});

afterEach(() => {
  closeDb();
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  rmSync(dir, { recursive: true, force: true });
});

const SAID = "diesel dedh hazaar";
const KEY = "0f8b6c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f";
/** Seed after a fresh start: truck/trip 1 = Raju's, 2 = Suresh's. */
const RAJU = { truckId: 1, tripId: 1 };
const SURESH = { truckId: 2, tripId: 2 };

function form(opts: { key?: string; truck?: typeof RAJU; confirmedAt?: number; audio?: boolean } = {}): FormData {
  const truck = opts.truck ?? RAJU;
  const f = new FormData();
  f.append("entries", JSON.stringify(parse(SAID, "hi").entries));
  f.append("transcript", SAID);
  f.append("truckId", String(truck.truckId));
  f.append("tripId", String(truck.tripId));
  if (opts.key !== undefined) f.append("saveKey", opts.key);
  if (opts.confirmedAt !== undefined) f.append("confirmedAt", String(opts.confirmedAt));
  if (opts.audio) f.append("audio", new Blob([new Uint8Array(2000).fill(7)], { type: "audio/webm" }), "clip.webm");
  return f;
}

function post(body: FormData) {
  const as = body.get("truckId") === "2" ? "suresh" : "raju";
  return postEntries(signedIn(as, "http://localhost/api/entries", { method: "POST", body }));
}

const rows = (tripId = RAJU.tripId) => listEntries({ tripId }).filter((e) => e.transcript === SAID);

describe("POST /api/entries with a save key", () => {
  it("saves once when the same key is sent twice, and answers the repeat with the same rows", async () => {
    const first = await post(form({ key: KEY }));
    expect(first.status).toBe(201);
    const a = await first.json();
    expect(a.replayed).toBe(false);

    const again = await post(form({ key: KEY }));
    expect(again.status).toBe(201);
    const b = await again.json();
    expect(b.replayed).toBe(true);
    expect(b.entries.map((e: { id: number }) => e.id)).toEqual(a.entries.map((e: { id: number }) => e.id));
    expect(b.balanceInr).toBe(a.balanceInr);
    expect(rows()).toHaveLength(1);
  });

  it("saves twice with two different keys, and twice with no key (as before)", async () => {
    expect((await post(form({ key: KEY }))).status).toBe(201);
    expect((await post(form({ key: `${KEY}-2` }))).status).toBe(201);
    expect((await post(form())).status).toBe(201);
    expect((await post(form())).status).toBe(201);
    expect(rows()).toHaveLength(4);
  });

  it.each([["short"], ["has space in it"], ["semi;colon-0000"], ["x".repeat(65)], [""]])(
    "refuses a bad key %j with 400 and saves nothing",
    async (key) => {
      const res = await post(form({ key }));
      expect(res.status).toBe(400);
      expect(rows()).toHaveLength(0);
    },
  );

  it("still answers 'saved' for a repeat that arrives after the owner closed the trip", async () => {
    expect((await post(form({ key: KEY }))).status).toBe(201);
    closeTrip(RAJU.tripId, 30000);
    const again = await post(form({ key: KEY }));
    expect(again.status).toBe(201);
    expect((await again.json()).replayed).toBe(true);
    // A new save on the closed trip is still refused.
    expect((await post(form({ key: `${KEY}-new` }))).status).toBe(409);
  });

  it("keeps keys apart per driver: the same key from another driver is his own save", async () => {
    expect((await post(form({ key: KEY }))).status).toBe(201);
    const other = await post(form({ key: KEY, truck: SURESH }));
    expect(other.status).toBe(201);
    expect((await other.json()).replayed).toBe(false);
    expect(rows(RAJU.tripId)).toHaveLength(1);
    expect(rows(SURESH.tripId)).toHaveLength(1);
  });

  it("writes no second voice clip for a repeat", async () => {
    expect((await post(form({ key: KEY, audio: true }))).status).toBe(201);
    expect((await post(form({ key: KEY, audio: true }))).status).toBe(201);
    const clips = readdirSync(path.join(dir, "audio"), { recursive: true }).filter((f) => String(f).endsWith(".webm"));
    expect(clips).toHaveLength(1);
  });
});

describe("two copies of one save at the same moment", () => {
  it("lets only the first in: the second gets already_saved and writes no rows", () => {
    getDb();
    const entries = parse(SAID, "hi").entries;
    const key = { userId: 2, key: KEY };
    insertConfirmedEntries(RAJU.tripId, entries, SAID, null, undefined, null, null, null, { saveKey: key });
    expect(() => insertConfirmedEntries(RAJU.tripId, entries, SAID, null, undefined, null, null, null, { saveKey: key }))
      .toThrowError(RepoError);
    expect(rows()).toHaveLength(1);
    expect(entriesForSaveKey(2, KEY)?.map((e) => e.transcript)).toEqual([SAID]);
    expect(entriesForSaveKey(2, "never-used-key")).toBeNull();
  });
});

describe("the time stored for a save kept on the phone", () => {
  const now = Date.UTC(2026, 11, 12, 10);
  const opened = now - 2 * 24 * 3600_000;

  it("uses the confirm time when it is believable", () => {
    expect(entryTime(now - 3600_000, opened, now)).toBe(now - 3600_000);
  });
  it("never goes before the trip began", () => {
    expect(entryTime(opened - 3600_000, opened, now)).toBe(opened);
  });
  it("uses now for a time in the future, a very old time, or none", () => {
    expect(entryTime(now + 60_000, opened, now)).toBe(now);
    expect(entryTime(now - MAX_OFFLINE_AGE_MS - 1, 0, now)).toBe(now);
    expect(entryTime(null, opened, now)).toBe(now);
    expect(entryTime(Number.NaN, opened, now)).toBe(now);
  });

  it("stores the phone's confirm time through the route", async () => {
    getDb();
    const opened = getTrip(RAJU.tripId)!.opened_at;
    const at = Math.max(opened, Date.now() - 30 * 60_000);
    const res = await post(form({ key: KEY, confirmedAt: at }));
    expect(res.status).toBe(201);
    expect(rows()[0].created_at).toBe(at);
  });
});

describe("resetting the sample fleet", () => {
  it("forgets its drivers' save keys along with their entries", async () => {
    const { resetSampleFleet } = await import("@/lib/sample-fleet");
    getDb();
    const count = () => (getDb().prepare("SELECT COUNT(*) AS n FROM save_keys").get() as { n: number }).n;
    expect((await post(form({ key: KEY }))).status).toBe(201);
    expect(count()).toBe(1);
    resetSampleFleet();
    expect(count()).toBe(0);
  });
});
