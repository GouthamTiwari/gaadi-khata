// POST /api/tts (optional ElevenLabs voice), GET /api/config's ttsProvider and
// the client's speakNatural fallback. No real network: fetch is always faked.
import { signedIn } from "./support/session";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getConfig } from "@/app/api/config/route";
import { POST as postTts } from "@/app/api/tts/route";
import { closeDb } from "@/lib/db";
import { resetTtsProvider, speakNatural, type AudioLike } from "@/lib/speech/natural";
import { cancelSpeech, type SpeakResult } from "@/lib/speech/tts";
import { chooseModel, DEFAULT_VOICE_ID, requestBody, TTS_TIMEOUT_MS } from "@/lib/voice/elevenlabs";

const KEY = "sk_test_never_leak_this_123";
const MP3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 1, 2, 3]);
const TTS_VARS = ["TTS_PROVIDER", "ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_ID", "ELEVENLABS_MODEL_ID"] as const;

let dir: string;
let previousDataDir: string | undefined;

beforeEach(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-tts-"));
  process.env.DATA_DIR = dir;
  closeDb();
  for (const name of TTS_VARS) vi.stubEnv(name, undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  closeDb();
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  rmSync(dir, { recursive: true, force: true });
});

function enable() {
  vi.stubEnv("TTS_PROVIDER", "elevenlabs");
  vi.stubEnv("ELEVENLABS_API_KEY", KEY);
}

function ttsRequest(body: unknown, user: string | null = "raju"): Request {
  const init = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  return user ? signedIn(user, "http://localhost/api/tts", init) : new Request("http://localhost/api/tts", init);
}

const audioResponse = () => new Response(MP3, { status: 200, headers: { "Content-Type": "audio/mpeg" } });

describe("POST /api/tts", () => {
  it("unset → 404 key_not_set and no call to ElevenLabs", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("TTS_PROVIDER", "elevenlabs");
    vi.stubEnv("ELEVENLABS_API_KEY", ""); // Docker Compose style empty value
    const res = await postTts(ttsRequest({ text: "ठीक है?", lang: "hi" }));
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("key_not_set");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signed out → 401 and no call, even with a key", async () => {
    enable();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await postTts(ttsRequest({ text: "ठीक है?", lang: "hi" }, null));
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("set → one ElevenLabs call, then the disk cache; the key never appears in the answer", async () => {
    enable();
    const fetchMock = vi.fn(async () => audioResponse());
    vi.stubGlobal("fetch", fetchMock);
    const body = { text: "డీజిల్, పదకొండు వేల రూపాయలు. సరేనా?", lang: "te" };

    const first = await postTts(ttsRequest(body));
    expect(first.status).toBe(200);
    expect(first.headers.get("content-type")).toBe("audio/mpeg");
    expect(first.headers.get("x-tts-cache")).toBe("miss");
    expect(new Uint8Array(await first.arrayBuffer())).toEqual(MP3);
    expect([...first.headers.values()].join(" ")).not.toContain(KEY);

    const second = await postTts(ttsRequest(body));
    expect(second.headers.get("x-tts-cache")).toBe("hit");
    expect(new Uint8Array(await second.arrayBuffer())).toEqual(MP3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(readdirSync(path.join(dir, "tts-cache")).filter((f) => f.endsWith(".mp3"))).toHaveLength(1);

    // What went to ElevenLabs: the key only in its header, the model and language in the body.
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(`/v1/text-to-speech/${DEFAULT_VOICE_ID}`);
    expect((init.headers as Record<string, string>)["xi-api-key"]).toBe(KEY);
    expect(JSON.parse(String(init.body))).toEqual({ text: body.text, model_id: "eleven_v4_turbo", language_code: "te" });
  });

  it("an 8 s timeout → 504 tts_timeout (the client then uses the browser voice)", async () => {
    enable();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted")))),
      ),
    );
    let res: Response | null = null;
    void postTts(ttsRequest({ text: "Saved.", lang: "en" })).then((r) => (res = r));
    // Let the cache read (real disk I/O) finish, then jump past the 8 s limit.
    for (let i = 0; i < 50 && !res; i++) {
      await new Promise((r) => setImmediate(r));
      await vi.advanceTimersByTimeAsync(TTS_TIMEOUT_MS / 4);
    }
    if (!res) throw new Error("no answer");
    res = res as Response;
    expect(res.status).toBe(504);
    const text = await res.text();
    expect(JSON.parse(text).error).toBe("tts_timeout");
    expect(text).not.toContain(KEY);
    expect(existsSync(path.join(dir, "tts-cache"))).toBe(false);
  });

  it("upstream errors and bad input never echo the key", async () => {
    enable();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(`invalid key ${KEY}`, { status: 401 })));
    const res = await postTts(ttsRequest({ text: "Saved.", lang: "en" }));
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain(KEY);
    expect((await postTts(ttsRequest({ text: "", lang: "en" }))).status).toBe(400);
    expect((await postTts(ttsRequest({ text: "x".repeat(401), lang: "en" }))).status).toBe(413);
    expect((await postTts(ttsRequest({ text: "hello", lang: "fr" }))).status).toBe(400);
  });

  it("model choice: v4 by default, a known override only for languages it speaks", () => {
    expect(chooseModel("ml")).toBe("eleven_v4_turbo");
    expect(chooseModel("hi")).toBe("eleven_flash_v2_5");
    expect(chooseModel("hi", "eleven_flash_v2_5")).toBe("eleven_flash_v2_5");
    expect(chooseModel("te", "eleven_flash_v2_5")).toBe("eleven_v4_turbo");
    expect(chooseModel("te", "eleven_v5_future")).toBe("eleven_v5_future");
    expect(requestBody("x", "hi", "eleven_multilingual_v2")).toEqual({ text: "x", model_id: "eleven_multilingual_v2" });
  });
});

describe("GET /api/config ttsProvider", () => {
  it("browser by default, elevenlabs only with provider and key, never the key itself", async () => {
    expect((await getConfig().json()).ttsProvider).toBe("browser");
    vi.stubEnv("TTS_PROVIDER", "elevenlabs");
    expect((await getConfig().json()).ttsProvider).toBe("browser");
    vi.stubEnv("ELEVENLABS_API_KEY", KEY);
    const raw = await getConfig().text();
    expect(JSON.parse(raw).ttsProvider).toBe("elevenlabs");
    expect(raw).not.toContain(KEY);
  });
});

// ---------------------------------------------------------------------------
// Client: speakNatural
// ---------------------------------------------------------------------------

class FakeAudio implements AudioLike {
  static all: FakeAudio[] = [];
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  paused = false;
  constructor(public url: string) {
    FakeAudio.all.push(this);
  }
  play() {
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
}

function clientDeps(provider: string, tts: () => Promise<Response>) {
  const browser = vi.fn(async (): Promise<SpeakResult> => ({ outcome: "spoken", plan: null, provider: "browser" }));
  const fetchMock = vi.fn(async (url: string) =>
    url === "/api/config" ? Response.json({ aiEnabled: false, ttsProvider: provider }) : tts(),
  );
  return {
    browser,
    fetchMock,
    deps: {
      fetch: fetchMock as unknown as typeof fetch,
      makeAudio: (url: string) => new FakeAudio(url),
      createUrl: () => "blob:fake",
      revokeUrl: () => {},
      speakBrowser: browser,
    },
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("speakNatural", () => {
  beforeEach(() => {
    resetTtsProvider();
    FakeAudio.all = [];
  });

  it("browser provider → the browser voice, no /api/tts call", async () => {
    const { browser, fetchMock, deps } = clientDeps("browser", async () => audioResponse());
    await speakNatural("ठीक है?", "hi", {}, deps);
    expect(browser).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/config"]);
  });

  it("elevenlabs → plays the MP3 and resolves when it ends", async () => {
    const { browser, deps } = clientDeps("elevenlabs", async () => audioResponse());
    const done = speakNatural("ঠিক আছে?", "bn", {}, deps);
    while (!FakeAudio.all.length) await tick();
    FakeAudio.all[0].onended?.();
    expect(await done).toMatchObject({ outcome: "spoken", provider: "elevenlabs" });
    expect(browser).not.toHaveBeenCalled();
  });

  it("any /api/tts error → falls back to the browser voice with the same text", async () => {
    const { browser, deps } = clientDeps("elevenlabs", async () => Response.json({ error: "tts_timeout" }, { status: 504 }));
    expect(await speakNatural("சரியா?", "ta", {}, deps)).toMatchObject({ provider: "browser" });
    expect(browser).toHaveBeenCalledWith({ text: "சரியா?" }, "ta", {});
  });

  it("cancelSpeech() stops the audio and settles as cancelled", async () => {
    const { browser, deps } = clientDeps("elevenlabs", async () => audioResponse());
    const done = speakNatural("Saved.", "en", {}, deps);
    while (!FakeAudio.all.length) await tick();
    cancelSpeech();
    expect(await done).toMatchObject({ outcome: "cancelled" });
    expect(FakeAudio.all[0].paused).toBe(true);
    expect(browser).not.toHaveBeenCalled();
  });
});
