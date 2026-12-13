// The phone's outbox: what is kept, what is sent again, what is given up, and
// (against the real /api/entries) that a save whose answer was lost is kept once.
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as postEntries } from "@/app/api/entries/route";
import { closeDb, getDb } from "@/lib/db";
import {
  flushOutbox, judge, MAX_TRANSCRIPT_CHARS, memoryStore, newSaveKey, saveForm, sendSave, waitingCount,
  type Fetch, type OutboxItem, type SendResult,
} from "@/lib/outbox";
import { parse } from "@/lib/parser";
import { getTrip, getUserByUsername, listEntries } from "@/lib/repo";
import { signedIn } from "./support/session";

const SAID = "toll saadhe teen sau";

function item(over: Partial<OutboxItem> = {}): OutboxItem {
  return {
    key: newSaveKey(),
    userId: 7,
    truckId: 1,
    tripId: 1,
    entries: parse(SAID, "hi").entries,
    transcript: SAID,
    confirmedAt: 1_000,
    lat: null,
    lng: null,
    audio: null,
    audioName: null,
    photo: null,
    replaces: null,
    ...over,
  };
}

const answer = (status: number, body: object = {}) => Promise.resolve(Response.json(body, { status }));

describe("judge", () => {
  it.each([
    [201, "saved"], [200, "saved"],
    [0, "later"], [401, "later"], [408, "later"], [429, "later"], [500, "later"], [502, "later"], [503, "later"],
    [400, "refused"], [403, "refused"], [404, "refused"], [409, "refused"], [413, "refused"],
  ])("%i → %s", (status, kind) => expect(judge(status)).toBe(kind));
});

describe("saveForm", () => {
  it("carries the key, the confirm time and everything the route reads", () => {
    const clip = new Blob(["a"], { type: "audio/webm" });
    const photo = new Blob(["p"], { type: "image/jpeg" });
    const f = saveForm(item({ key: "k-12345678", lat: 17.4, lng: 78.5, audio: clip, audioName: "clip.webm", photo, replaces: 9 }));
    expect(f.get("saveKey")).toBe("k-12345678");
    expect(f.get("confirmedAt")).toBe("1000");
    expect(JSON.parse(f.get("entries") as string)[0]).toMatchObject({ category: "toll", amount_inr: 350 });
    expect([f.get("truckId"), f.get("tripId"), f.get("lat"), f.get("lng"), f.get("replaces")]).toEqual(["1", "1", "17.4", "78.5", "9"]);
    expect(f.get("audio")).toBeInstanceOf(Blob);
    expect(f.get("photo")).toBeInstanceOf(Blob);
  });

  it("leaves out what is not there", () => {
    const f = saveForm(item());
    for (const k of ["lat", "lng", "audio", "photo", "replaces"]) expect(f.has(k)).toBe(false);
  });

  it("makes a new key every time, in the shape the server accepts", () => {
    const keys = new Set(Array.from({ length: 50 }, newSaveKey));
    expect(keys.size).toBe(50);
    for (const k of keys) expect(k).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  });
});

describe("sendSave", () => {
  it("is 'later' with no network, never a throw", async () => {
    const r = await sendSave(item(), () => Promise.reject(new TypeError("Failed to fetch")));
    expect(r).toEqual({ kind: "later", status: 0 });
  });
  it("is 'later' when no answer comes in time", async () => {
    const hang: Fetch = (_url, init) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)));
    expect(await sendSave(item(), hang, 20)).toEqual({ kind: "later", status: 0 });
  });
  it("is 'later' on a server hiccup and 'refused' with the reason on a final no", async () => {
    expect(await sendSave(item(), () => answer(503))).toEqual({ kind: "later", status: 503 });
    const r = await sendSave(item(), () => answer(409, { error: "trip_closed" }));
    expect(r).toEqual({ kind: "refused", status: 409, body: { error: "trip_closed" } });
  });
  it("is 'saved' with the server's answer", async () => {
    const r = await sendSave(item(), () => answer(201, { balanceInr: 500, replayed: true }));
    expect(r).toEqual({ kind: "saved", body: { balanceInr: 500, replayed: true } });
  });
});

describe("flushOutbox", () => {
  it("sends this driver's saves oldest first and leaves other drivers' alone", async () => {
    const store = memoryStore();
    await store.put(item({ key: "late-0001", confirmedAt: 30 }));
    await store.put(item({ key: "early-001", confirmedAt: 10 }));
    await store.put(item({ key: "other-001", userId: 8, confirmedAt: 5 }));
    const order: string[] = [];
    const r = await flushOutbox(store, 7, new Set(), async (i) => {
      order.push(i.key);
      return { kind: "saved", body: {} };
    });
    expect(order).toEqual(["early-001", "late-0001"]);
    expect(r).toEqual({ sent: 2, refused: [], left: 0 });
    expect((await store.all()).map((i) => i.key)).toEqual(["other-001"]);
  });

  it("stops at the first 'later' and keeps the rest", async () => {
    const store = memoryStore();
    for (const [k, at] of [["a-000001", 1], ["b-000001", 2], ["c-000001", 3]] as const) await store.put(item({ key: k, confirmedAt: at }));
    const sent: string[] = [];
    const r = await flushOutbox(store, 7, new Set(), async (i): Promise<SendResult> => {
      sent.push(i.key);
      return i.key === "b-000001" ? { kind: "later", status: 0 } : { kind: "saved", body: {} };
    });
    expect(sent).toEqual(["a-000001", "b-000001"]);
    expect(r.left).toBe(2);
    expect(await waitingCount(store, 7)).toBe(2);
  });

  it("gives up a refused save and reports why", async () => {
    const store = memoryStore();
    await store.put(item({ key: "closed-01" }));
    const r = await flushOutbox(store, 7, new Set(), async () => ({ kind: "refused", status: 409, body: { error: "trip_closed" } }));
    expect(r.sent).toBe(0);
    expect(r.refused.map((x) => [x.item.key, x.status, x.error])).toEqual([["closed-01", 409, "trip_closed"]]);
    expect(await store.all()).toEqual([]);
  });

  it("skips a save the screen is sending right now", async () => {
    const store = memoryStore();
    await store.put(item({ key: "busy-0001" }));
    let calls = 0;
    const r = await flushOutbox(store, 7, new Set(["busy-0001"]), async () => {
      calls += 1;
      return { kind: "saved", body: {} };
    });
    expect(calls).toBe(0);
    expect(r.left).toBe(1);
  });
});

describe("against the real save route", () => {
  let dir: string;
  let previousDataDir: string | undefined;

  beforeEach(() => {
    previousDataDir = process.env.DATA_DIR;
    dir = mkdtempSync(path.join(os.tmpdir(), "gk-outbox-"));
    process.env.DATA_DIR = dir;
    closeDb();
    getDb();
  });

  afterEach(() => {
    closeDb();
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
    rmSync(dir, { recursive: true, force: true });
  });

  const asRaju: Fetch = (url, init) => postEntries(signedIn("raju", `http://localhost${url}`, init));
  const rows = () => listEntries({ tripId: 1 }).filter((e) => e.transcript === SAID);

  it("keeps one entry when the first answer was lost and the outbox sends it again", async () => {
    const raju = getUserByUsername("raju")!;
    const store = memoryStore();
    const save = item({ userId: raju.id, confirmedAt: Date.now() - 60_000 });
    await store.put(save);

    // The server saves it, but the phone never hears back (the network dropped).
    const lost: Fetch = async (url, init) => {
      await asRaju(url, init);
      throw new TypeError("Failed to fetch");
    };
    expect(await sendSave(save, lost)).toEqual({ kind: "later", status: 0 });
    expect(rows()).toHaveLength(1);

    // Network back: the outbox sends the same save again.
    const r = await flushOutbox(store, raju.id, new Set(), (i) => sendSave(i, asRaju));
    expect(r).toEqual({ sent: 1, refused: [], left: 0 });
    expect(rows()).toHaveLength(1);
    expect(rows()[0].amount_inr).toBe(350);
  });

  it("saves a save that never reached the server exactly once, dated when it was confirmed", async () => {
    const raju = getUserByUsername("raju")!;
    const store = memoryStore();
    const at = Date.now() - 5 * 60_000;
    await store.put(item({ userId: raju.id, confirmedAt: at }));
    const offline = await flushOutbox(store, raju.id, new Set(), (i) => sendSave(i, () => Promise.reject(new TypeError("offline"))));
    expect(offline).toEqual({ sent: 0, refused: [], left: 1 });
    expect(rows()).toHaveLength(0);

    await flushOutbox(store, raju.id, new Set(), (i) => sendSave(i, asRaju));
    await flushOutbox(store, raju.id, new Set(), (i) => sendSave(i, asRaju));
    expect(rows()).toHaveLength(1);
    expect(rows()[0].created_at).toBe(Math.max(at, getTrip(1)!.opened_at));
  });
});

describe("a very long transcript", () => {
  it("is cut to the route's limit in the save, so a confirmed save is never refused for its length", () => {
    const f = saveForm(item({ transcript: "diesel 1500 " + "bahut lamba ".repeat(300) }));
    expect((f.get("transcript") as string).length).toBe(MAX_TRANSCRIPT_CHARS);
    expect((f.get("transcript") as string).startsWith("diesel 1500")).toBe(true);
  });
});

describe("knowing the phone is offline", () => {
  it("isOnline follows navigator.onLine, and counts unknown as online", async () => {
    const { isOnline } = await import("@/components/driver/DriverScreen");
    const desc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    try {
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: false } });
      expect(isOnline()).toBe(false);
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true } });
      expect(isOnline()).toBe(true);
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
      expect(isOnline()).toBe(true);
    } finally {
      if (desc) Object.defineProperty(globalThis, "navigator", desc);
      else delete (globalThis as { navigator?: unknown }).navigator;
    }
  });
});
