// Task 29: the sign-in lock, cross-site writes, per-user limits, body size,
// security headers, the expense detail route and amounts said in lakh.
// Each test gets its own temp DATA_DIR, so ./data is never touched.

import { signedIn } from "./support/session";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as getEntry } from "@/app/api/owner/entries/[id]/route";
import { POST as understandRoute } from "@/app/api/understand/route";
import { askLedger, type Answer } from "@/lib/ask/answer";
import { readJsonObject, MAX_JSON_CHARS } from "@/lib/auth/http";
import { clientAddress, lockRemainingMs, recordWrongPin, resetLockouts } from "@/lib/auth/lockout";
import { crossSiteWrite } from "@/lib/auth/origin";
import { LIMITS, overLimit, resetLimits } from "@/lib/auth/rate";
import { closeDb, getDb } from "@/lib/db";
import { createOwnerAccount, getFleet, insertConfirmedEntries, listTrucks } from "@/lib/repo";
import type { ParsedEntry } from "@/lib/types";
import { lakhForm, speakable } from "@/lib/voice/speakable";
import nextConfig from "../next.config";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-harden-"));
  vi.stubEnv("DATA_DIR", dir);
  closeDb();
  resetLimits();
});
afterEach(() => {
  closeDb();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

const MIN = 60_000;
const attempt = (username: string, pin: string, ip = "203.0.113.7") =>
  login(new Request("http://localhost/api/auth/login", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify({ username, pin }) }));

describe("PIN guessing", () => {
  it("locks longer every 5 wrong PINs: 1 min, 15 min, 1 h, 24 h", () => {
    const db = getDb();
    let now = Date.UTC(2026, 11, 11, 9);
    const locks: number[] = [];
    for (let round = 0; round < 5; round++) {
      let lock = 0;
      for (let i = 0; i < 5; i++) lock = recordWrongPin("raju", now, db).lockedMs;
      locks.push(lock);
      now += lock + 1; // wait out the lock, then guess again
    }
    expect(locks).toEqual([MIN, 15 * MIN, 60 * MIN, 24 * 60 * MIN, 24 * 60 * MIN]);
  });

  it("survives a restart (it is in the database, not in memory)", () => {
    const now = Date.now();
    for (let i = 0; i < 5; i++) recordWrongPin("raju", now, getDb());
    closeDb();
    expect(lockRemainingMs("raju", now + 1000, getDb())).toBeGreaterThan(0);
  });

  it("locks an address that tries one PIN on many usernames, without touching other addresses", async () => {
    for (let i = 0; i < 20; i++) await attempt(`guess_${i}`, "1234", "198.51.100.9");
    expect((await attempt("raju", "1111", "198.51.100.9")).status).toBe(429);
    expect((await attempt("raju", "1111", "192.0.2.44")).status).toBe(200);
  });

  it("forgets a count after a quiet day", () => {
    const now = Date.UTC(2026, 11, 11, 9);
    for (let i = 0; i < 4; i++) recordWrongPin("raju", now, getDb());
    expect(recordWrongPin("raju", now + 25 * 60 * MIN, getDb()).lockedMs).toBe(0); // counted as the first again
  });

  it("takes the proxy's address from the end of X-Forwarded-For", () => {
    const req = (h: Record<string, string>) => new Request("http://x", { headers: h });
    expect(clientAddress(req({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" }))).toBe("203.0.113.7");
    expect(clientAddress(req({}))).toBe("local");
    resetLockouts();
  });
});

describe("cross-site writes", () => {
  const h = (o: Record<string, string>) => new Headers(o);
  it("refuses a write from another site, allows reads, same-site writes and non-browsers", () => {
    expect(crossSiteWrite("POST", h({ "sec-fetch-site": "cross-site" }))).toBe(true);
    expect(crossSiteWrite("POST", h({ "sec-fetch-site": "same-origin" }))).toBe(false);
    expect(crossSiteWrite("GET", h({ "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(crossSiteWrite("PATCH", h({ origin: "https://evil.example", host: "gaadi.example" }))).toBe(true);
    expect(crossSiteWrite("PATCH", h({ origin: "https://gaadi.example", host: "gaadi.example" }))).toBe(false);
    expect(crossSiteWrite("POST", h({ origin: "null", host: "gaadi.example" }))).toBe(true);
    expect(crossSiteWrite("POST", h({}))).toBe(false);
  });
});

describe("per-user limits on the paid routes", () => {
  it("allows a normal pace and stops a flood", () => {
    const now = 1_000_000;
    for (let i = 0; i < LIMITS.stt.max; i++) expect(overLimit("stt:7", LIMITS.stt, now)).toBe(0);
    expect(overLimit("stt:7", LIMITS.stt, now)).toBeGreaterThan(0);
    expect(overLimit("stt:8", LIMITS.stt, now)).toBe(0); // someone else is not affected
    expect(overLimit("stt:7", LIMITS.stt, now + LIMITS.stt.windowMs)).toBe(0); // the next minute
  });

  it("a route answers 429 with Retry-After once over", async () => {
    const send = () => understandRoute(signedIn("raju", "http://localhost/api/understand", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "diesel 800", lang: "hi" }) }));
    for (let i = 0; i < LIMITS.understand.max; i++) expect((await send()).status).toBe(200);
    const res = await send();
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});

describe("request bodies", () => {
  it("refuses a body far bigger than any real request", async () => {
    const big = new Request("http://x", { method: "POST", body: JSON.stringify({ text: "x".repeat(MAX_JSON_CHARS) }) });
    expect(await readJsonObject(big)).toBeNull();
    const ok = new Request("http://x", { method: "POST", body: JSON.stringify({ text: "diesel 800" }) });
    expect(await readJsonObject(ok)).toEqual({ text: "diesel 800" });
  });
});

describe("security headers", () => {
  it("are on every page: no framing, no sniffing, only our own scripts, mic and camera for us only", async () => {
    const rules = await nextConfig.headers!();
    const all = Object.fromEntries(rules.find((r) => r.source === "/:path*")!.headers.map((x) => [x.key, x.value]));
    expect(all["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(all["Content-Security-Policy"]).toContain("object-src 'none'");
    expect(all["Content-Security-Policy"]).not.toMatch(/script-src[^;]*https?:/);
    expect(all["X-Frame-Options"]).toBe("DENY");
    expect(all["X-Content-Type-Options"]).toBe("nosniff");
    expect(all["Permissions-Policy"]).toContain("microphone=(self)");
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});

describe("one expense in full", () => {
  const toll: ParsedEntry = { category: "toll", amount_inr: 850, quantity: null, unit: null, place: "Nagpur", vehicle: null, payment_mode: "fastag", counterparty: null };
  const open = (user: string, id: number) => getEntry(signedIn(user, `http://localhost/api/owner/entries/${id}`), { params: Promise.resolve({ id: String(id) }) });

  it("gives the owner every detail, and nobody else anything", async () => {
    const trip = listTrucks().find((t) => t.truck.plate === "TS08 UA 4521")!.trip!.id;
    const [e] = insertConfirmedEntries(trip, [toll], "toll 850 fastag Nagpur", null);
    const res = await open("ramesh", e.id);
    expect(res.status).toBe(200);
    const { entry } = (await res.json()) as { entry: Record<string, unknown> };
    expect(entry).toMatchObject({ id: e.id, amount_inr: 850, place: "Nagpur", payment_mode: "fastag", transcript: "toll 850 fastag Nagpur", driver_name: "Raju", flags: [] });
    expect(entry).not.toHaveProperty("audio_path");
    createOwnerAccount({ name: "Other", username: "other_owner", pin: "4321", lang: "en", fleetName: "Other" });
    expect((await open("other_owner", e.id)).status).toBe(404);
    expect((await open("raju", e.id)).status).toBe(403);
    expect((await open("ramesh", 999999)).status).toBe(404);
  });

  it("the 'To check' answer lets each flagged expense be opened", () => {
    const trip = listTrucks().find((t) => t.truck.plate === "TS08 UA 4521")!.trip!.id;
    const [e] = insertConfirmedEntries(trip, [{ ...toll, category: "repair", amount_inr: 25000, payment_mode: "cash" }], "repair 25000", null);
    const a = askLedger(getFleet(1)!, { question: { topic: "check", category: null, payment: null, doc: null, period: "month", truckId: null, driverId: null } }, "en") as Answer;
    expect(a.rows.find((r) => r.entryId === e.id)).toBeTruthy();
  });
});

describe("amounts said in lakh", () => {
  it("in English words and, in the other languages, lakh and thousand in their own words", () => {
    expect(speakable("₹1,31,000", "en")).toBe("₹one lakh thirty-one thousand");
    expect(speakable("1,31,000 रुपये", "mr")).toBe("1 लाख 31 हजार रुपये");
    expect(speakable("25,00,000 টাকা", "bn")).toBe("25 লাখ টাকা");
    expect(speakable("2,10,45,500 ரூபாய்", "ta")).toBe("2 கோடி 10 லட்சம் 45 ஆயிரம் 500 ரூபாய்");
    expect(lakhForm(131250, "kn")).toBe("1 ಲಕ್ಷ 31 ಸಾವಿರ 250");
    // Below a lakh every voice reads the digits right, so they stay.
    expect(speakable("12,500 روپے", "ur")).toBe("12,500 روپے");
    // A long code is not an amount.
    expect(speakable("9876543210", "gu")).toBe("9876543210");
  });
});
