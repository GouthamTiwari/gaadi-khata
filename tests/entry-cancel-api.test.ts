// PATCH /api/entries/<id> (cancel only, never delete) and GET /api/entries/duplicate.
// Temp DATA_DIR per test, like tests/entries-api.test.ts.
import { signedIn } from "./support/session";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH } from "@/app/api/entries/[id]/route";
import { GET as getDuplicate } from "@/app/api/entries/duplicate/route";
import { closeDb, getDb } from "@/lib/db";
import { parse } from "@/lib/parser";
import { closeTrip, getDriverView, getEntry, insertConfirmedEntries } from "@/lib/repo";

let dir: string;
let previousDataDir: string | undefined;

beforeEach(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-cancel-api-"));
  process.env.DATA_DIR = dir;
  closeDb();
});

afterEach(() => {
  vi.useRealTimers();
  closeDb();
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  rmSync(dir, { recursive: true, force: true });
});

/** Truck 1 / trip 1 = TS08 UA 4521 in the seed. */
// Paid in cash, so it moves the driver's balance (a FASTag toll would not; task 22).
function saveOne(text = "toll 850 cash diya") {
  return insertConfirmedEntries(1, parse(text, "hi").entries, text, null)[0];
}

function patch(id: string, body: unknown, raw = false) {
  return PATCH(
    signedIn("ramesh", `http://localhost/api/entries/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: raw ? (body as string) : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
}

const countRows = () => (getDb().prepare("SELECT COUNT(*) AS n FROM entries").get() as { n: number }).n;

describe("PATCH /api/entries/[id]", () => {
  it("cancelled row still exists with status cancelled (never deleted)", async () => {
    const entry = saveOne();
    expect(getDriverView(1)?.balanceInr).toBe(10_000 - 850);
    const res = await patch(String(entry.id), { status: "cancelled" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.entry).toMatchObject({ id: entry.id, status: "cancelled", category: "toll", amount_inr: 850 });
    expect(body.entry.audio_path).toBeUndefined(); // no server path in the reply
    // The row is still there, marked cancelled, and no longer counts in the balance.
    expect(countRows()).toBe(1);
    expect(getEntry(entry.id)).toMatchObject({ status: "cancelled" });
    expect(getEntry(entry.id)?.cancelled_at).toEqual(expect.any(Number));
    expect(getDriverView(1)?.balanceInr).toBe(10_000);
    // Cancelling twice is harmless.
    expect((await patch(String(entry.id), { status: "cancelled" })).status).toBe(200);
    expect(countRows()).toBe(1);
  });

  it("anything other than { status: 'cancelled' } → 400, row unchanged", async () => {
    const entry = saveOne();
    for (const body of [
      { status: "confirmed" },
      { status: "deleted" },
      { status: "cancelled", amount_inr: 1 },
      { amount_inr: 1 },
      {},
      [],
      null,
      "cancelled",
    ]) {
      const res = await patch(String(entry.id), body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect((await patch(String(entry.id), "not json", true)).status).toBe(400);
    expect(getEntry(entry.id)).toMatchObject({ status: "confirmed", amount_inr: 850 });
  });

  it("junk id → 400, unknown id → 404, closed trip → 409", async () => {
    for (const id of ["abc", "0", "-1", "1.5", "..%2F1", "9999999999"]) {
      expect((await patch(id, { status: "cancelled" })).status, id).toBe(400);
    }
    expect((await patch("999", { status: "cancelled" })).status).toBe(404);
    const entry = saveOne();
    closeTrip(1, 0);
    const res = await patch(String(entry.id), { status: "cancelled" });
    expect(res.status).toBe(409);
    expect(getEntry(entry.id)).toMatchObject({ status: "confirmed" });
  });
});

describe("GET /api/entries/duplicate", () => {
  const get = (q: string) => getDuplicate(signedIn("ramesh", `http://localhost/api/entries/duplicate?${q}`));

  it("finds the same category + amount on this truck within 2 minutes only", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T09:00:00Z"));
    const entry = saveOne();
    let body = await (await get("truckId=1&category=toll&amount=850")).json();
    expect(body.duplicate).toMatchObject({ id: entry.id });
    // Other amount, other category, other truck: not a duplicate.
    expect((await (await get("truckId=1&category=toll&amount=800")).json()).duplicate).toBeNull();
    expect((await (await get("truckId=1&category=parking&amount=850")).json()).duplicate).toBeNull();
    expect((await (await get("truckId=2&category=toll&amount=850")).json()).duplicate).toBeNull();
    // After 2 minutes it is no longer a duplicate.
    vi.setSystemTime(new Date("2026-11-29T09:02:01Z"));
    body = await (await get("truckId=1&category=toll&amount=850")).json();
    expect(body.duplicate).toBeNull();
  });

  it("a cancelled entry is not a duplicate", async () => {
    const entry = saveOne();
    await patch(String(entry.id), { status: "cancelled" });
    expect((await (await get("truckId=1&category=toll&amount=850")).json()).duplicate).toBeNull();
  });

  it("bad query → 400, unknown truck → 404", async () => {
    for (const q of ["", "truckId=1&category=toll", "truckId=1&amount=5", "truckId=x&category=toll&amount=5", "truckId=1&category=petrol&amount=5", "truckId=1&category=toll&amount=1.5"]) {
      expect((await get(q)).status, q).toBe(400);
    }
    expect((await get("truckId=99&category=toll&amount=5")).status).toBe(404);
  });
});
