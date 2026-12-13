// The phone's outbox for confirmed saves. A save the driver said yes to is put
// here BEFORE it is sent, and taken out once the server has answered. So:
//
// - no network, a timeout or a server hiccup: the save stays on the phone and is
//   sent again by itself (when the network is back, every few seconds, on reopening);
// - a page refresh in the middle of a save: the outbox still has it;
// - sent twice (the first answer was lost): every copy carries the same one-time
//   key, so the server keeps one (see saveKey in /api/entries).
//
// Kept in IndexedDB (it can hold the voice clip and bill photo); in memory when
// the browser has none. Pure apart from the store and fetch, so it is tested in Node.

import type { ParsedEntry } from "@/lib/types";

export interface OutboxItem {
  /** One-time key; the server saves each key once. */
  key: string;
  /** The driver who confirmed it: another driver signing in on this phone never sends it. */
  userId: number;
  truckId: number;
  tripId: number;
  entries: ParsedEntry[];
  transcript: string;
  /** When the driver said yes (ms); the entry is dated with it. */
  confirmedAt: number;
  lat: number | null;
  lng: number | null;
  audio: Blob | null;
  audioName: string | null;
  photo: Blob | null;
  /** The entry this one corrects (cancelled in the same step), or null. */
  replaces: number | null;
  /** `replaces` is one part of a bill and the whole bill is replaced. */
  replaceBill?: boolean;
  /** Bill numbers beside `entries`: parts of one bill paid two ways (lib/bills.ts). */
  bills?: (number | null)[];
}

export interface OutboxStore {
  put(item: OutboxItem): Promise<void>;
  remove(key: string): Promise<void>;
  all(): Promise<OutboxItem[]>;
}

/** What the server said to a save. */
export interface SaveBody {
  balanceInr?: number | null;
  balanceText?: string | null;
  audioSaved?: boolean;
  replayed?: boolean;
  error?: string;
}

export type SendResult =
  | { kind: "saved"; body: SaveBody }
  /** Not sent or no clear answer: keep it and try again later. */
  | { kind: "later"; status: number }
  /** The server said no (trip closed, not your truck...): sending again would not help. */
  | { kind: "refused"; status: number; body: SaveBody };

/** Longest transcript /api/entries keeps; a longer one is cut, never refused (see saveForm). */
export const MAX_TRANSCRIPT_CHARS = 2000;

/** A save waits at most this long for an answer before it is kept for later. */
export const SAVE_TIMEOUT_MS = 20_000;
/** How often waiting saves are tried again while the screen is open. */
export const RETRY_MS = 15_000;

/**
 * HTTP status → what to do. 0 = no answer at all. 401 waits for the driver to sign
 * in again; 408/429 and 5xx are passing troubles. Any other 4xx is final.
 */
export function judge(status: number): SendResult["kind"] {
  if (status >= 200 && status < 300) return "saved";
  if (status === 0 || status === 401 || status === 408 || status === 429 || status >= 500) return "later";
  return "refused";
}

/** A fresh one-time key (a UUID where the browser has one). */
export function newSaveKey(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const bytes = new Uint8Array(16);
  c.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The multipart body /api/entries takes. */
export function saveForm(item: OutboxItem): FormData {
  const form = new FormData();
  form.append("entries", JSON.stringify(item.entries));
  // A pasted page or a run-on recording must not stop a confirmed save: keep the start.
  form.append("transcript", item.transcript.slice(0, MAX_TRANSCRIPT_CHARS));
  form.append("truckId", String(item.truckId));
  form.append("tripId", String(item.tripId));
  form.append("saveKey", item.key);
  form.append("confirmedAt", String(item.confirmedAt));
  if (item.lat !== null && item.lng !== null) {
    form.append("lat", String(item.lat));
    form.append("lng", String(item.lng));
  }
  if (item.audio) form.append("audio", item.audio, item.audioName ?? "clip.webm");
  if (item.photo) form.append("photo", item.photo, "bill.jpg");
  if (item.replaces !== null) form.append("replaces", String(item.replaces));
  if (item.replaces !== null && item.replaceBill) form.append("replaces_bill", "1");
  if (item.bills) form.append("bills", JSON.stringify(item.bills));
  return form;
}

export type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/** Sends one save. Never throws: no network or a timeout is "later". */
export async function sendSave(item: OutboxItem, fetchImpl: Fetch = fetch, timeoutMs = SAVE_TIMEOUT_MS): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetchImpl("/api/entries", { method: "POST", body: saveForm(item), signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    return { kind: "later", status: 0 };
  }
  const body = (await res.json().catch(() => ({}))) as SaveBody;
  const kind = judge(res.status);
  if (kind === "saved") return { kind, body };
  if (kind === "later") return { kind, status: res.status };
  return { kind, status: res.status, body };
}

export interface FlushResult {
  sent: number;
  refused: Array<{ item: OutboxItem; status: number; error: string | null }>;
  /** This driver's saves still waiting. */
  left: number;
}

/**
 * Sends this driver's waiting saves, oldest first. Saves another part of the
 * screen is sending right now (`busy`) are skipped. Stops at the first "later":
 * the network is still down, so the rest would fail too.
 */
export async function flushOutbox(
  store: OutboxStore,
  userId: number,
  busy: ReadonlySet<string> = new Set(),
  send: (item: OutboxItem) => Promise<SendResult> = (item) => sendSave(item),
): Promise<FlushResult> {
  const mine = (await store.all()).filter((i) => i.userId === userId).sort((a, b) => a.confirmedAt - b.confirmedAt);
  const result: FlushResult = { sent: 0, refused: [], left: mine.length };
  for (const item of mine) {
    if (busy.has(item.key)) continue;
    const r = await send(item);
    if (r.kind === "later") break;
    await store.remove(item.key);
    result.left -= 1;
    if (r.kind === "saved") result.sent += 1;
    else result.refused.push({ item, status: r.status, error: r.body.error ?? null });
  }
  return result;
}

/** How many saves of this driver are waiting. */
export async function waitingCount(store: OutboxStore, userId: number): Promise<number> {
  return (await store.all()).filter((i) => i.userId === userId).length;
}

/** An outbox that lasts as long as the page (tests, and browsers without IndexedDB). */
export function memoryStore(): OutboxStore {
  const items = new Map<string, OutboxItem>();
  return {
    async put(item) {
      items.set(item.key, item);
    },
    async remove(key) {
      items.delete(key);
    },
    async all() {
      return [...items.values()];
    },
  };
}

const DB_NAME = "gaadi-khata";
const STORE = "outbox";

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * The outbox in IndexedDB, so it survives a refresh or a closed tab. Falls back
 * to memory if IndexedDB is missing or refuses (some private windows).
 */
export function browserStore(): OutboxStore {
  if (typeof indexedDB === "undefined") return memoryStore();
  const fallback = memoryStore();
  let opened: Promise<IDBDatabase | null> | null = null;
  const open = () =>
    (opened ??= new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "key" });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    }));
  const run = async <T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>, mem: () => Promise<T>) => {
    const db = await open();
    if (!db) return mem();
    try {
      return await request(work(db.transaction(STORE, mode).objectStore(STORE)));
    } catch {
      return mem();
    }
  };
  return {
    async put(item) {
      await run("readwrite", (s) => s.put(item), () => fallback.put(item).then(() => item.key as IDBValidKey));
    },
    async remove(key) {
      await run("readwrite", (s) => s.delete(key), () => fallback.remove(key).then(() => undefined));
      await fallback.remove(key);
    },
    async all() {
      const kept = (await run("readonly", (s) => s.getAll() as IDBRequest<OutboxItem[]>, () => fallback.all())) ?? [];
      const extra = await fallback.all();
      return [...kept, ...extra.filter((m) => !kept.some((k) => k.key === m.key))];
    },
  };
}
