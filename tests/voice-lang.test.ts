// The voice language: what the app listens for and speaks in, set apart from
// the screen's language. Stored on the account; the summary and the owner's
// questions are shown in one language and spoken in the other.
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as meGet, PATCH as mePatch } from "@/app/api/me/route";
import { POST as askRoute } from "@/app/api/owner/ask/route";
import { GET as getSummary } from "@/app/api/summary/route";
import { closeDb, getDb } from "@/lib/db";
import { VOICE_STORAGE_KEY } from "@/lib/i18n/core";
import { getUserByUsername, insertConfirmedEntries, listTrucks, RepoError, setUserVoiceLang } from "@/lib/repo";
import type { ParsedEntry } from "@/lib/types";
import { signedIn } from "./support/session";

let dir: string;
let previousDataDir: string | undefined;

beforeEach(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-voice-lang-"));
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

const patch = (user: string, body: unknown) =>
  mePatch(signedIn(user, "http://localhost/api/me", { method: "PATCH", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
const me = async (user: string) => (await meGet(signedIn(user, "http://localhost/api/me")).json()) as { user: { lang: string; voiceLang: string | null } };

describe("the account's voice language", () => {
  it("starts as null (the same as the screen's language)", async () => {
    expect((await me("raju")).user.voiceLang).toBeNull();
  });

  it("is set, read back and cleared with PATCH /api/me, without touching the screen's language", async () => {
    const before = (await me("raju")).user.lang;
    const set = await patch("raju", { voiceLang: "te" });
    expect(set.status).toBe(200);
    expect(((await set.json()) as { user: { voiceLang: string } }).user.voiceLang).toBe("te");
    expect((await me("raju")).user).toMatchObject({ lang: before, voiceLang: "te" });

    expect((await patch("raju", { voiceLang: null })).status).toBe(200);
    expect((await me("raju")).user.voiceLang).toBeNull();
  });

  it("sets both languages in one call", async () => {
    expect((await patch("ramesh", { lang: "en", voiceLang: "hi" })).status).toBe(200);
    expect((await me("ramesh")).user).toMatchObject({ lang: "en", voiceLang: "hi" });
  });

  it.each([[{ voiceLang: "fr" }], [{ voiceLang: 7 }], [{ voiceLang: "" }], [{ voiceLang: ["te"] }], [{ lang: "en", voiceLang: "xx" }], [{}]])(
    "refuses %j with 400 and changes nothing",
    async (body) => {
      await patch("raju", { voiceLang: "ta" });
      const langBefore = (await me("raju")).user.lang;
      expect((await patch("raju", body)).status).toBe(400);
      expect((await me("raju")).user).toMatchObject({ lang: langBefore, voiceLang: "ta" });
    },
  );

  it("still takes { lang } alone, as before", async () => {
    expect((await patch("raju", { lang: "kn" })).status).toBe(200);
    expect((await me("raju")).user.lang).toBe("kn");
  });

  it("needs a signed-in user", async () => {
    const res = await mePatch(new Request("http://localhost/api/me", { method: "PATCH", body: JSON.stringify({ voiceLang: "te" }) }));
    expect(res.status).toBe(401);
  });

  it("the repo refuses a language outside the ten", () => {
    const id = getUserByUsername("raju")!.id;
    expect(() => setUserVoiceLang(id, "fr" as never)).toThrowError(RepoError);
    expect(setUserVoiceLang(id, "ml").voice_lang).toBe("ml");
  });

  it("the device key is its own, apart from the screen's language key", () => {
    expect(VOICE_STORAGE_KEY).toBe("gk.voiceLang");
  });
});

describe("shown in one language, spoken in another", () => {
  function spendToday() {
    const lakshmi = listTrucks().find((t) => t.truck.plate === "TS08 UA 4521")!;
    const toll: ParsedEntry = { category: "toll", amount_inr: 350, quantity: null, unit: null, place: null, vehicle: null, payment_mode: "cash", counterparty: null };
    insertConfirmedEntries(lakshmi.trip!.id, [toll], "toll 350", null);
  }

  it("/api/summary: display in lang, speech in voice", async () => {
    spendToday();
    const get = async (q: string) => {
      const res = getSummary(signedIn("ramesh", `http://localhost/api/summary${q}`));
      return { status: res.status, body: (await res.json()) as { lang: string; display: string; speech: string; speechLang: string; speechHindi?: string } };
    };
    const same = await get("?lang=en");
    expect(same.body.speechLang).toBe("en");
    const split = await get("?lang=en&voice=te");
    expect(split.status).toBe(200);
    expect(split.body.lang).toBe("en");
    expect(split.body.display).toBe(same.body.display); // the screen does not change
    expect(split.body.speechLang).toBe("te");
    expect(split.body.speech).toMatch(/[ఀ-౿]/); // Telugu script
    expect(split.body.speech).not.toBe(same.body.speech);
    expect(split.body.speechHindi).toMatch(/[ऀ-ॿ]/); // the no-Telugu-voice fallback still comes
    expect((await get("?lang=en&voice=fr")).status).toBe(400);
  });

  it("/api/owner/ask: the answer card in lang, the spoken answer in voiceLang", async () => {
    spendToday();
    const ask = async (body: unknown) =>
      (await (await askRoute(signedIn("ramesh", "http://localhost/api/owner/ask", { method: "POST", body: JSON.stringify(body) }))).json()) as {
        status: string;
        label: string;
        headline: string;
        speech: string;
      };
    const en = await ask({ text: "total toll today", lang: "en" });
    const split = await ask({ text: "total toll today", lang: "en", voiceLang: "hi" });
    expect(en.status).toBe("answer");
    expect(split).toMatchObject({ status: "answer", label: en.label, headline: en.headline });
    expect(split.speech).toMatch(/[ऀ-ॿ]/);
    expect(split.speech).not.toBe(en.speech);
    // An unknown voiceLang falls back to the screen's language, as an unknown lang does.
    expect((await ask({ text: "total toll today", lang: "en", voiceLang: "zz" })).speech).toBe(en.speech);
  });

  it("a question asked in Telugu is understood while the screen is in English", async () => {
    spendToday();
    const res = await askRoute(
      signedIn("ramesh", "http://localhost/api/owner/ask", { method: "POST", body: JSON.stringify({ text: "ఈ రోజు టోల్ ఎంత", lang: "en", voiceLang: "te" }) }),
    );
    const body = (await res.json()) as { status: string; headline?: string; speech: string };
    expect(body.status).toBe("answer");
    expect(body.headline).toBe("₹350");
    expect(body.speech).toMatch(/[ఀ-౿]/);
  });
});
