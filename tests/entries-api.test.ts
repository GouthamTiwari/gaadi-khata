// API tests for saving confirmed entries, the driver header and clip playback.
// Each test gets its own temp DATA_DIR (never ./data) and a fresh shared
// connection: closeDb() drops the old one so getDb() reopens in the new folder.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as getAudio } from "@/app/api/audio/[id]/route";
import { GET as getDriver } from "@/app/api/driver/[truckId]/route";
import { GET as getLedger } from "@/app/api/entries/list/route";
import { POST as postEntries } from "@/app/api/entries/route";
import { MAX_AUDIO_BYTES, resolveClipPath } from "@/lib/audio-store";
import { MAX_PHOTO_BYTES } from "@/lib/photo-store";
import { closeDb, getDb } from "@/lib/db";
import { parse } from "@/lib/parser";
import { closeTrip, getDriverView, listEntries } from "@/lib/repo";
import type { ParsedEntry } from "@/lib/types";
import { signedIn } from "./support/session";

let dir: string;
let previousDataDir: string | undefined;

beforeEach(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-entries-api-"));
  process.env.DATA_DIR = dir;
  closeDb();
});

afterEach(() => {
  closeDb();
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  rmSync(dir, { recursive: true, force: true });
});

const PC001 = "Nagpur cross kiya, 120 litre diesel bhara 11,400 diya UPI se";

/** Seed after a fresh start: truck/trip 1 = TS08 UA 4521 (Raju), 2 = AP39 TB 7788 (Suresh). */
const T4521 = { truckId: 1, tripId: 1 };
const T7788 = { truckId: 2, tripId: 2 };

function diesel(): ParsedEntry {
  return parse(PC001, "hi").entries[0];
}

interface PostOptions {
  entries?: unknown;
  rawEntries?: string;
  transcript?: string;
  truckId?: number | string;
  tripId?: number | string;
  audio?: Blob | string;
  omit?: Array<"entries" | "transcript" | "truckId" | "tripId">;
}

function form(opts: PostOptions = {}): FormData {
  const f = new FormData();
  const omit = new Set(opts.omit ?? []);
  if (!omit.has("entries")) f.append("entries", opts.rawEntries ?? JSON.stringify(opts.entries ?? [diesel()]));
  if (!omit.has("transcript")) f.append("transcript", opts.transcript ?? PC001);
  if (!omit.has("truckId")) f.append("truckId", String(opts.truckId ?? T4521.truckId));
  if (!omit.has("tripId")) f.append("tripId", String(opts.tripId ?? T4521.tripId));
  if (opts.audio !== undefined) {
    if (typeof opts.audio === "string") f.append("audio", opts.audio);
    else f.append("audio", opts.audio, "clip.webm");
  }
  return f;
}

function post(body: FormData | string, headers: Record<string, string> = {}) {
  // Signed in as the driver of the posted truck (Raju drives 1, Suresh 2).
  const as = body instanceof FormData && body.get("truckId") === "2" ? "suresh" : "raju";
  return postEntries(signedIn(as, "http://localhost/api/entries", { method: "POST", body, headers }));
}

function audioGet(id: string) {
  return getAudio(signedIn("ramesh", `http://localhost/api/audio/${id}`), { params: Promise.resolve({ id }) });
}

function driverGet(truckId: string) {
  return getDriver(signedIn("ramesh", `http://localhost/api/driver/${truckId}`), { params: Promise.resolve({ truckId }) });
}

/** A small fake clip; the content does not matter to the server. */
function clip(bytes = 4096, type = "audio/webm;codecs=opus"): Blob {
  const data = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i++) data[i] = i % 251;
  return new Blob([data], { type });
}

function entryCount(): number {
  return (getDb().prepare("SELECT COUNT(*) AS n FROM entries").get() as { n: number }).n;
}

function audioFiles(): string[] {
  const folder = path.join(dir, "audio");
  return existsSync(folder) ? readdirSync(folder) : [];
}

describe("POST /api/entries: saving", () => {
  it("POST with no audio saves audio_path = null and returns the new balance", async () => {
    const res = await post(form());
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.balanceInr).toBe(-1400);
    expect(body.balanceText).toBe("-₹1,400");
    expect(body.audioSaved).toBe(false);
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0]).toMatchObject({
      category: "diesel",
      amount_inr: 11400,
      quantity: 120,
      place: "Nagpur",
      payment_mode: "upi",
      status: "confirmed",
      audio_url: null,
    });
    expect(body.entries[0]).not.toHaveProperty("audio_path");
    const rows = listEntries({ truckId: 1 });
    expect(rows).toHaveLength(1);
    expect(rows[0].audio_path).toBeNull();
    expect(rows[0].transcript).toBe(PC001);
    expect(audioFiles()).toEqual([]);
  });

  it("balance drops by 11,400 on the driver route", async () => {
    const before = await (await driverGet("1")).json();
    expect(before.balanceInr).toBe(10000);
    await post(form());
    const after = await (await driverGet("1")).json();
    expect(before.balanceInr - after.balanceInr).toBe(11400);
  });

  it("saves several entries from one utterance all together", async () => {
    const entries = parse("chai pani 60, khana 220", "hi").entries;
    const res = await post(form({ entries, transcript: "chai pani 60, khana 220", ...T7788 }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.entries.map((e: ParsedEntry) => e.amount_inr)).toEqual([60, 220]);
    expect(body.balanceInr).toBe(10000 - 280);
    expect(listEntries({ truckId: 2 })).toHaveLength(2);
  });

  it("with a clip: writes ${DATA_DIR}/audio/<id>.webm, stores a relative path, and the entry shows up on the owner ledger with a playable URL", async () => {
    const res = await post(form({ audio: clip() }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.audioSaved).toBe(true);
    const id = body.entries[0].id as number;
    expect(body.entries[0].audio_url).toBe(`/api/audio/${id}`);

    const row = listEntries({ truckId: 1 })[0];
    expect(row.audio_path).toMatch(/^audio\/[0-9a-f-]{36}\.webm$/);
    expect(path.isAbsolute(row.audio_path!)).toBe(false);
    expect(audioFiles()).toHaveLength(1);

    const ledger = await (await getLedger(signedIn("ramesh", "http://localhost/api/entries/list"))).json();
    expect(ledger.entries[0]).toMatchObject({ id, audio_url: `/api/audio/${id}`, amount_inr: 11400 });

    const audio = await audioGet(String(id));
    expect(audio.status).toBe(200);
    expect(audio.headers.get("content-type")).toBe("audio/webm");
    const bytes = new Uint8Array(await audio.arrayBuffer());
    expect(bytes.byteLength).toBe(4096);
    expect(bytes[250]).toBe(250);
  });

  it("all entries of one utterance share the one clip", async () => {
    const entries = parse("chai pani 60, khana 220", "hi").entries;
    const body = await (await post(form({ entries, audio: clip(2048, "audio/ogg") }))).json();
    const [a, b] = body.entries;
    expect(a.audio_url).toBe(`/api/audio/${a.id}`);
    const rows = listEntries({ truckId: 1 });
    expect(new Set(rows.map((r) => r.audio_path)).size).toBe(1);
    expect(rows[0].audio_path).toMatch(/\.ogg$/);
    expect((await audioGet(String(b.id))).headers.get("content-type")).toBe("audio/ogg");
  });

  it("mp4 clips (Safari) are stored as .m4a and served as audio/mp4", async () => {
    const body = await (await post(form({ audio: clip(2048, "audio/mp4") }))).json();
    expect(listEntries({})[0].audio_path).toMatch(/\.m4a$/);
    expect((await audioGet(String(body.entries[0].id))).headers.get("content-type")).toBe("audio/mp4");
  });
});

describe("POST /api/entries: rejected, and nothing is written", () => {
  async function expectNothingWritten(res: Response, status: number) {
    expect(res.status).toBe(status);
    const body = await res.json();
    expect(typeof body.error).toBe("string");
    expect(entryCount()).toBe(0);
    expect(audioFiles()).toEqual([]);
    expect(getDriverView(1)?.balanceInr).toBe(10000);
    return body;
  }

  it("a non-integer amount → 400", async () => {
    await expectNothingWritten(await post(form({ entries: [{ ...diesel(), amount_inr: 11400.5 }] })), 400);
  });

  it("zero, negative and string amounts → 400", async () => {
    for (const amount_inr of [0, -5, "11400", null]) {
      await expectNothingWritten(await post(form({ entries: [{ ...diesel(), amount_inr }] })), 400);
    }
  });

  it("nothing is written for a request without entries (missing, empty array, not an array, bad JSON)", async () => {
    await expectNothingWritten(await post(form({ omit: ["entries"], audio: clip() })), 400);
    await expectNothingWritten(await post(form({ entries: [], audio: clip() })), 400);
    await expectNothingWritten(await post(form({ entries: { category: "diesel" } })), 400);
    await expectNothingWritten(await post(form({ rawEntries: "[{not json" })), 400);
  });

  it("one bad entry rejects the whole save (all or nothing)", async () => {
    const good = diesel();
    await expectNothingWritten(await post(form({ entries: [good, { ...good, category: "petrol" }], audio: clip() })), 400);
    await expectNothingWritten(await post(form({ entries: [good, { ...good, payment_mode: "bitcoin" }] })), 400);
    await expectNothingWritten(await post(form({ entries: [good, { ...good, extra: 1 }] })), 400);
    const { counterparty: _c, ...missing } = good;
    void _c;
    await expectNothingWritten(await post(form({ entries: [missing] })), 400);
    await expectNothingWritten(await post(form({ entries: [{ ...good, quantity: "120" }] })), 400);
  });

  it("more than 20 entries → 400", async () => {
    await expectNothingWritten(await post(form({ entries: Array.from({ length: 21 }, diesel) })), 400);
  });

  it("bad ids → 400; unknown trip → 404; trip of another truck → 400", async () => {
    await expectNothingWritten(await post(form({ omit: ["truckId"] })), 400);
    await expectNothingWritten(await post(form({ tripId: "abc" })), 400);
    await expectNothingWritten(await post(form({ truckId: 0 })), 400);
    await expectNothingWritten(await post(form({ tripId: 99 })), 404);
    await expectNothingWritten(await post(form({ truckId: 2, tripId: 1 })), 400);
  });

  it("transcript missing or over 2000 characters → 400", async () => {
    await expectNothingWritten(await post(form({ omit: ["transcript"] })), 400);
    await expectNothingWritten(await post(form({ transcript: "a".repeat(2001) })), 400);
  });

  it("a closed trip → 409, even with a clip", async () => {
    closeTrip(1, 45000);
    const body = await expectNothingWritten(await post(form({ audio: clip() })), 409);
    expect(body.error).toBe("trip_closed");
  });

  it("a non-multipart body → 400", async () => {
    await expectNothingWritten(await post(JSON.stringify({ entries: [diesel()] }), { "content-type": "application/json" }), 400);
  });

  it("clip over 2 MB → 413; non-audio type → 415; empty clip or text in the audio field → 400", async () => {
    await expectNothingWritten(await post(form({ audio: clip(MAX_AUDIO_BYTES + 1) })), 413);
    await expectNothingWritten(await post(form({ audio: clip(2048, "text/html") })), 415);
    await expectNothingWritten(await post(form({ audio: clip(2048, "video/webm") })), 415);
    await expectNothingWritten(await post(form({ audio: clip(2048, "") })), 415);
    await expectNothingWritten(await post(form({ audio: new Blob([], { type: "audio/webm" }) })), 400);
    await expectNothingWritten(await post(form({ audio: "not a file" })), 400);
  });

  it("a body declared larger than the cap is refused before it is read → 413", async () => {
    const res = await post(form(), { "content-length": String(MAX_AUDIO_BYTES + MAX_PHOTO_BYTES + 1024 * 1024) });
    await expectNothingWritten(res, 413);
  });

  it("exactly 2 MB is accepted", async () => {
    const res = await post(form({ audio: clip(MAX_AUDIO_BYTES) }));
    expect(res.status).toBe(201);
    expect(audioFiles()).toHaveLength(1);
  });
});

describe("GET /api/audio/[id]", () => {
  it("404 for an entry without a clip, an unknown entry and junk ids", async () => {
    const body = await (await post(form())).json();
    for (const id of [String(body.entries[0].id), "999", "0", "-1", "abc", "1.5", ""]) {
      expect((await audioGet(id)).status).toBe(404);
    }
  });

  it("404 when the stored file is missing (e.g. removed by a demo reset)", async () => {
    const body = await (await post(form({ audio: clip() }))).json();
    rmSync(path.join(dir, "audio"), { recursive: true, force: true });
    expect((await audioGet(String(body.entries[0].id))).status).toBe(404);
  });

  it("traversal attempts in the URL are refused", async () => {
    for (const id of ["../gaadi-khata.sqlite", "..%2F..%2Fetc%2Fpasswd", "1/../../secret", "%2e%2e"]) {
      expect((await audioGet(id)).status).toBe(404);
    }
  });

  it("never serves a stored path outside DATA_DIR/audio, even if one got into the DB", async () => {
    // A secret next to the DB and one outside DATA_DIR.
    writeFileSync(path.join(dir, "secret.webm"), "top secret");
    mkdirSync(path.join(dir, "other"), { recursive: true });
    writeFileSync(path.join(dir, "other", "x.webm"), "not a clip");
    const body = await (await post(form())).json();
    const id = body.entries[0].id as number;
    const db = getDb();
    for (const bad of ["secret.webm", "other/x.webm", "audio/../secret.webm", "../secret.webm", "/etc/passwd", "C:/Windows/win.ini", "audio/x.txt"]) {
      db.prepare("UPDATE entries SET audio_path = ? WHERE id = ?").run(bad, id);
      const res = await audioGet(String(id));
      expect(res.status, bad).toBe(404);
      expect(await res.text()).not.toContain("secret");
    }
  });

  it("resolveClipPath only accepts audio/<name>.<ext> inside DATA_DIR/audio", () => {
    expect(resolveClipPath("audio/abc.webm")).toBe(path.resolve(dir, "audio", "abc.webm"));
    for (const bad of [null, undefined, "", "audio", "audio/", "audio/../x.webm", "x.webm", "audio\\x.webm", "audio//x.webm"]) {
      expect(resolveClipPath(bad as string)).toBeNull();
    }
  });
});

describe("GET /api/driver/[truckId]", () => {
  it("returns truck, driver with language, open trip and balance for both seed trucks", async () => {
    const raju = await (await driverGet("1")).json();
    expect(raju).toMatchObject({
      truck: { id: 1, plate: "TS08 UA 4521" },
      driver: { name: "Raju", lang: "te" },
      trip: { id: 1, status: "open" },
      balanceInr: 10000,
      balanceText: "₹10,000",
    });
    const suresh = await (await driverGet("2")).json();
    expect(suresh).toMatchObject({ truck: { plate: "AP39 TB 7788" }, driver: { name: "Suresh", lang: "hi" } });
  });

  it("404 for an unknown truck, 400 for junk", async () => {
    expect((await driverGet("99")).status).toBe(404);
    for (const id of ["0", "abc", "-1", "1.5"]) expect((await driverGet(id)).status).toBe(400);
  });

  it("shows a closed trip as closed", async () => {
    closeTrip(1, 0);
    const body = await (await driverGet("1")).json();
    expect(body.trip.status).toBe("closed");
  });
});
