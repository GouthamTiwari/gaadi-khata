// Bill photos, delivery slips and the WhatsApp message: who may add, who may
// look, what is kept, and what the driver is (not) told.

import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as postSlip } from "@/app/api/driver/slip/route";
import { POST as postEntries } from "@/app/api/entries/route";
import { PATCH as patchEntry } from "@/app/api/entries/[id]/route";
import { POST as sampleReset } from "@/app/api/owner/sample-reset/route";
import { GET as whatsapp } from "@/app/api/owner/trips/[id]/whatsapp/route";
import { GET as getPhoto } from "@/app/api/photos/[kind]/[id]/route";
import { closeDb, getDb } from "@/lib/db";
import { translator } from "@/lib/i18n";
import { APP_LANGS } from "@/lib/langs";
import { ownerEntries, ownerTrucks } from "@/lib/owner-data";
import { tripSheet } from "@/lib/owner-feed";
import { driverOverview } from "@/lib/overview";
import { fitWithin } from "@/lib/photo";
import { isPhotoPath, MAX_PHOTO_BYTES } from "@/lib/photo-store";
import { closeTrip, createOwnerAccount, getEntry, getFleet, getUserByUsername, insertConfirmedEntries } from "@/lib/repo";
import { MAX_TRIP_PHOTOS } from "@/lib/repo-live";
import { tripMessage } from "@/lib/trip-message";
import type { ParsedEntry } from "@/lib/types";
import { signedIn } from "./support/session";

let dir: string;
let previousDataDir: string | undefined;
beforeEach(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-photos-"));
  process.env.DATA_DIR = dir;
  closeDb();
});
afterEach(() => {
  closeDb();
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  rmSync(dir, { recursive: true, force: true });
});

const U = "http://localhost/api/x";
const jpeg = (extra = 100) => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), new Uint8Array(extra)], { type: "image/jpeg" });
const files = () => (existsSync(path.join(dir, "photos")) ? readdirSync(path.join(dir, "photos")) : []);
const DIESEL: ParsedEntry = {
  category: "diesel", amount_inr: 9200, quantity: 100, unit: "litre", place: null, vehicle: null, payment_mode: "cash", counterparty: null,
};

function save(fields: Record<string, string | Blob> = {}, user = "raju", trip = 1) {
  const form = new FormData();
  form.append("entries", JSON.stringify([DIESEL]));
  form.append("transcript", "diesel 9200");
  form.append("truckId", String(trip));
  form.append("tripId", String(trip));
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return postEntries(signedIn(user, U, { method: "POST", body: form }));
}
function slip(photo: Blob | string = jpeg(), user = "raju", trip = user === "suresh" ? 2 : 1) {
  const form = new FormData();
  form.append("tripId", String(trip));
  form.append("photo", photo);
  return postSlip(signedIn(user, U, { method: "POST", body: form }));
}
const look = (user: string, kind: string, id: number | string) =>
  getPhoto(signedIn(user, U), { params: Promise.resolve({ kind, id: String(id) }) });

function otherFleet() {
  return createOwnerAccount({ name: "Kiran", username: "kiran", pin: "9999", lang: "en", fleetName: "Kiran Roadways" });
}

describe("a photo of the bill", () => {
  it("is saved with the entry and shown to the owner and the driver who took it", async () => {
    const res = await save({ photo: jpeg() });
    expect(res.status).toBe(201);
    const { entries } = (await res.json()) as { entries: Record<string, unknown>[] };
    expect(entries[0]).toMatchObject({ photo_url: `/api/photos/bill/${entries[0].id}`, audio_url: null });
    expect(entries[0]).not.toHaveProperty("photo_path");
    expect(JSON.stringify(ownerEntries({ fleetId: 1 }))).not.toContain("photos/0");
    expect(ownerEntries({ fleetId: 1 })[0].photo_url).toBe(entries[0].photo_url);
    expect(driverOverview(getUserByUsername("raju")!.id).recent[0].photoUrl).toBe(entries[0].photo_url);

    for (const user of ["ramesh", "raju"]) {
      const photo = await look(user, "bill", entries[0].id as number);
      expect(photo.status).toBe(200);
      expect(photo.headers.get("content-type")).toBe("image/jpeg");
      expect((await photo.arrayBuffer()).byteLength).toBe(104);
    }
    otherFleet();
    for (const user of ["suresh", "kiran"]) expect((await look(user, "bill", entries[0].id as number)).status).toBe(404);
    expect((await getPhoto(new Request(U), { params: Promise.resolve({ kind: "bill", id: "1" }) })).status).toBe(401);
  });

  it("must be a real JPEG of sensible size, or nothing is saved at all", async () => {
    expect((await save({ photo: new Blob(["<svg onload=alert(1)>"], { type: "image/jpeg" }) })).status).toBe(415);
    expect((await save({ photo: new Blob([]) })).status).toBe(400);
    expect((await save({ photo: jpeg(MAX_PHOTO_BYTES) })).status).toBe(413);
    expect(ownerEntries({ fleetId: 1 })).toHaveLength(0);
    expect(files()).toHaveLength(0);
  });

  it("leaves no file behind when the entry cannot be saved", async () => {
    closeTrip(1, 0);
    expect((await save({ photo: jpeg() })).status).toBe(409);
    expect(files()).toHaveLength(0);
  });

  it("moves on to the corrected copy, but never from another trip", async () => {
    await save({ photo: jpeg() });
    getDb().prepare("UPDATE entries SET created_at = 1000, lat = 17, lng = 78, audio_path = 'audio/a.webm' WHERE id = 1").run();
    expect((await save({ replaces: "1" }, "suresh", 2)).status).toBe(409);
    const changed = await save({ replaces: "1" });
    expect(await changed.json()).toMatchObject({ balanceInr: 10000 - 9200 }); // one of the two counts
    const [old, copy] = [getEntry(1)!, getEntry(2)!];
    expect(old.status).toBe("cancelled");
    // Same day, place, voice note and bill: only what was wrong is different.
    expect(copy).toMatchObject({ status: "confirmed", created_at: 1000, lat: 17, lng: 78, audio_path: "audio/a.webm", photo_path: old.photo_path });
    // A list that was out of date cannot bring it back or double it.
    const again = await save({ replaces: "1" });
    expect([again.status, ((await again.json()) as { error: string }).error]).toEqual([409, "already_changed"]);
    expect((await save({ replaces: "x" })).status).toBe(409);
    expect(getEntry(3)).toBeNull();
    const res = await patchEntry(signedIn("raju", U, { method: "PATCH", body: JSON.stringify({ status: "cancelled" }) }), {
      params: Promise.resolve({ id: "1" }),
    });
    expect(JSON.stringify(await res.json())).not.toContain("photos/");
    expect((await look("ramesh", "bill", 1)).status).toBe(200);
  });

  it("is only ever read from its own folder", () => {
    expect(isPhotoPath("photos/3f2504e0-4f89-41d3-9a0c-0305e82c3301.jpg")).toBe(true);
    for (const p of ["photos/../gaadi-khata.sqlite", "audio/x.webm", "photos/a.jpg", "/etc/passwd", null]) expect(isPhotoPath(p)).toBe(false);
  });
});

describe("the delivery slip", () => {
  it("goes to the driver's open trip and shows on the owner's side", async () => {
    expect(await (await slip()).json()).toEqual({ count: 1 });
    expect(driverOverview(getUserByUsername("raju")!.id).trip?.slipCount).toBe(1);
    expect(ownerTrucks({ fleetId: 1 }).map((t) => t.slipCount).sort()).toEqual([0, 1]);
    const sheet = tripSheet(getFleet(1)!, 1);
    expect(sheet.slips).toMatchObject([{ id: 1, url: "/api/photos/slip/1" }]);
    expect((await look("ramesh", "slip", 1)).status).toBe(200);
    expect((await look("raju", "slip", 1)).status).toBe(200);
    otherFleet();
    expect((await look("suresh", "slip", 1)).status).toBe(404);
    expect((await look("kiran", "slip", 1)).status).toBe(404);
    expect((await look("ramesh", "other", 1)).status).toBe(404);
    expect((await look("ramesh", "slip", "1e1")).status).toBe(404);
  });

  it("is refused for owners, closed trips, non-photos and a seventh picture", async () => {
    expect((await slip(jpeg(), "ramesh")).status).toBe(403);
    expect((await slip("text")).status).toBe(400);
    expect((await slip(new Blob(["GIF89a"]))).status).toBe(415);
    for (let i = 0; i < MAX_TRIP_PHOTOS; i++) expect((await slip()).status).toBe(201);
    expect((await slip()).status).toBe(409);
    expect(files()).toHaveLength(MAX_TRIP_PHOTOS);
    closeTrip(2, 0);
    expect((await slip(jpeg(), "suresh")).status).toBe(409);
    expect(files()).toHaveLength(MAX_TRIP_PHOTOS);
  });

  it("never lands on another trip, also when the owner has just started the next one", async () => {
    expect((await slip(jpeg(), "raju", 2)).status).toBe(409);
    closeTrip(1, 0);
    getDb().prepare("INSERT INTO trips (truck_id, from_city, to_city, distance_km, advance_inr, opened_at) VALUES (1, 'Nagpur', 'Hyderabad', 500, 0, 1)").run();
    expect((await slip()).status).toBe(409);
    expect(files()).toHaveLength(0);
    expect((await slip(jpeg(), "raju", 3)).status).toBe(201);
  });

  it("is removed with the rest when the sample fleet is reset", async () => {
    await slip();
    await save({ photo: jpeg() });
    expect(files()).toHaveLength(2);
    expect(sampleReset(signedIn("ramesh", U, { method: "POST" })).status).toBe(200);
    expect(files()).toHaveLength(0);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM trip_photos").get()).toEqual({ n: 0 });
  });
});

describe("shrinking", () => {
  it("keeps the shape and never enlarges", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(10000, 2)).toEqual({ width: 1600, height: 1 });
  });
});

describe("the WhatsApp message", () => {
  const en = translator("en");
  it("has the driver's side only: no freight, no earning, no cancelled entry", () => {
    insertConfirmedEntries(1, [DIESEL, { ...DIESEL, category: "food", amount_inr: 2000 }, { ...DIESEL, category: "freight_received", amount_inr: 43210 }], "x", null);
    insertConfirmedEntries(1, [{ ...DIESEL, category: "toll", amount_inr: 777 }], "x", null);
    getDb().prepare("UPDATE entries SET status = 'cancelled' WHERE category = 'toll'").run();
    closeTrip(1, 54321);
    const text = tripMessage(tripSheet(getFleet(1)!, 1), "en", en);
    expect(text).toContain("Hyderabad → Nagpur");
    expect(text).toContain("Advance: ₹10,000");
    expect(text).toContain("Diesel: ₹9,200");
    expect(text).toContain("Spends: ₹11,200");
    expect(text).toContain("*Owner owes you: ₹1,200*");
    for (const secret of ["43,210", "54,321", "97,531", "Freight", "Earning", "777"]) expect(text).not.toContain(secret);
  });

  it("is complete in all ten languages", () => {
    insertConfirmedEntries(1, [DIESEL, { ...DIESEL, payment_mode: "credit" }, { ...DIESEL, payment_mode: "fastag" }], "x", null);
    for (const { code } of APP_LANGS) {
      const text = tripMessage(tripSheet(getFleet(1)!, 1), code, translator(code));
      expect(text).not.toMatch(/[{}]|undefined/);
      expect(text).toContain("₹9,200");
    }
  });

  it("opens WhatsApp in the driver's language, for the owner only", async () => {
    const open = (user: string, id = "1") => whatsapp(signedIn(user, U), { params: Promise.resolve({ id }) });
    getDb().prepare("UPDATE users SET lang = 'te' WHERE username = 'raju'").run();
    getDb().prepare(`UPDATE trucks SET name = '"><script>alert(1)</script>' WHERE id = 1`).run();
    const html = await (await open("ramesh")).text();
    const link = /href="(https:\/\/wa\.me\/\?text=[^"]+)"/.exec(html)![1];
    expect(decodeURIComponent(link.split("text=")[1])).toContain(translator("te")("trip.advance"));
    expect(html).not.toContain("<script");
    expect((await open("raju")).status).toBe(403);
    otherFleet();
    expect((await open("kiran")).status).toBe(404);
    expect((await open("ramesh", "x")).status).toBe(400);
  });
});
