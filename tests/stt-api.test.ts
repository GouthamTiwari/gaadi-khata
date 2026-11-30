import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/lib/db";
import { readSttConfig, sttForm, sttProvider, transcribe } from "@/lib/voice/scribe";
import { POST } from "@/app/api/stt/route";
import { GET as config } from "@/app/api/config/route";
import { signedIn } from "./support/session";

const clip = () => new Blob([new Uint8Array(2048)], { type: "audio/webm" });
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

describe("Scribe config", () => {
  it("is off without a key, on with one, off when STT_PROVIDER=browser", () => {
    expect(readSttConfig({})).toBeNull();
    expect(readSttConfig({ ELEVENLABS_API_KEY: "  " })).toBeNull();
    expect(readSttConfig({ ELEVENLABS_API_KEY: "k" })).toEqual({ apiKey: "k", modelId: "scribe_v3" });
    expect(readSttConfig({ ELEVENLABS_API_KEY: "k", STT_PROVIDER: "browser" })).toBeNull();
    expect(sttProvider({ ELEVENLABS_API_KEY: "k" })).toBe("elevenlabs");
  });

  it("hints the driver's language plus the usual mix languages", () => {
    const form = sttForm(clip(), "te", "scribe_v3", true);
    expect(form.get("model_id")).toBe("scribe_v3");
    expect(form.get("language_code")).toBe("te");
    expect(form.getAll("secondary_language_codes")).toEqual(["en", "hi"]);
    expect(sttForm(clip(), "te", "scribe_v3", false).get("language_code")).toBeNull();
  });
});

describe("transcribe()", () => {
  it("returns Scribe's text and sends the key only as a header", async () => {
    const fetchMock = vi.fn(async () => ok({ text: " bara hazar 80 liters petrol ", language_code: "hin" }));
    const out = await transcribe(clip(), "hi", { apiKey: "secret-key", modelId: "scribe_v3" }, fetchMock as never);
    expect(out).toEqual({ text: "bara hazar 80 liters petrol", language: "hin" });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)["xi-api-key"]).toBe("secret-key");
  });

  it("retries once without language hints when they are rejected", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("bad", { status: 422 }))
      .mockResolvedValueOnce(ok({ text: "toll 450" }));
    const out = await transcribe(clip(), "ta", { apiKey: "k", modelId: "scribe_v3" }, fetchMock);
    expect(out.text).toBe("toll 450");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[1][1].body as FormData).get("language_code")).toBeNull();
  });

  it("does not retry on a bad key", async () => {
    const fetchMock = vi.fn(async () => new Response("no", { status: 401 }));
    await expect(transcribe(clip(), "hi", { apiKey: "k", modelId: "m" }, fetchMock as never)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/stt", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "gk-stt-"));
    closeDb();
  });
  afterEach(() => {
    process.env = { ...saved };
    closeDb();
    vi.unstubAllGlobals();
  });

  const post = (signedInAs: string | null, form: FormData) =>
    POST(
      signedInAs
        ? signedIn(signedInAs, "http://test/api/stt", { method: "POST", body: form })
        : new Request("http://test/api/stt", { method: "POST", body: form }),
    );
  const formWith = (blob: Blob) => {
    const f = new FormData();
    f.append("audio", blob, "clip.webm");
    f.append("lang", "hi");
    return f;
  };

  it("needs a signed-in user", async () => {
    process.env.ELEVENLABS_API_KEY = "k";
    expect((await post(null, formWith(clip()))).status).toBe(401);
  });

  it("says key_not_set (404) with no key and never calls out", async () => {
    delete process.env.ELEVENLABS_API_KEY;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await post("raju", formWith(clip()));
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("key_not_set");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("transcribes with a key and never returns the key", async () => {
    process.env.ELEVENLABS_API_KEY = "very-secret";
    vi.stubGlobal("fetch", vi.fn(async () => ok({ text: "barah hazaar ka diesel", language_code: "hin" })));
    const res = await post("raju", formWith(clip()));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text).text).toBe("barah hazaar ka diesel");
    expect(text).not.toContain("very-secret");
  });

  it("rejects non-audio uploads", async () => {
    process.env.ELEVENLABS_API_KEY = "k";
    const res = await post("raju", formWith(new Blob(["<html>"], { type: "text/html" })));
    expect(res.status).toBe(415);
  });

  it("config reports sttProvider", async () => {
    process.env.ELEVENLABS_API_KEY = "k";
    expect((await config().json()).sttProvider).toBe("elevenlabs");
    delete process.env.ELEVENLABS_API_KEY;
    expect((await config().json()).sttProvider).toBe("browser");
  });
});
