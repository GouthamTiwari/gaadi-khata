// Task 06: /api/understand, /api/config, the AI path and the entry cards.
// No network: `fetch` is always a mock (vi.stubGlobal), and every AI env var is
// reset per test, so a key on the developer's machine can never cause a real call.

import { createElement } from "react";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { closeDb } from "@/lib/db";
import { signedIn } from "./support/session";
import { GET as getConfig } from "@/app/api/config/route";
import { MAX_TEXT_LENGTH, POST } from "@/app/api/understand/route";
import EntryCard, { EntryCardList, isLowConfidence } from "@/components/driver/EntryCard";
import { CATEGORY_ICON, categoryKey, paymentKey } from "@/components/driver/labels";
import { DICTS, t as translate, type Dict } from "@/lib/i18n";
import { LangProvider } from "@/lib/i18n/LangProvider";
import { AI_ONLY_CONFIDENCE, aiEnabled, understand, type UnderstandResult } from "@/lib/ai";
import { DEFAULT_MODEL_ID, DEFAULT_REGION, readBedrockConfig } from "@/lib/ai/bedrock";
import { extractJson, extractionSchema, pickSchemaFields, validateExtraction } from "@/lib/ai/validate";
import { parse } from "@/lib/parser";
import { askWhichAmount } from "@/lib/parser/questions";
import { CATEGORIES, PAYMENT_MODES, type ParsedEntry } from "@/lib/types";

const TOKEN = "test-bedrock-key-MUST-NOT-LEAK-1234";
const AI_VARS = ["AI_PROVIDER", "AWS_BEARER_TOKEN_BEDROCK", "AWS_REGION", "AI_MODEL_ID"] as const;

const PC001 = "Nagpur cross kiya, 120 litre diesel bhara 11,400 diya UPI se";
const PC001_ENTRY: ParsedEntry = {
  category: "diesel",
  amount_inr: 11400,
  quantity: 120,
  unit: "litre",
  place: "Nagpur",
  vehicle: null,
  payment_mode: "upi",
  counterparty: null,
};

let fetchMock: Mock<typeof fetch>;
let warnSpy: Mock<(...args: unknown[]) => void>;
let dataDir: string;

beforeEach(() => {
  // The route needs a signed-in user, so each test gets its own seeded database.
  dataDir = mkdtempSync(path.join(os.tmpdir(), "gk-understand-"));
  vi.stubEnv("DATA_DIR", dataDir);
  closeDb();
  for (const name of AI_VARS) vi.stubEnv(name, undefined);
  fetchMock = vi.fn<typeof fetch>(() => Promise.reject(new Error("no network in tests")));
  vi.stubGlobal("fetch", fetchMock);
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  closeDb();
  rmSync(dataDir, { recursive: true, force: true });
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function enableAi(over: Partial<Record<(typeof AI_VARS)[number], string>> = {}) {
  vi.stubEnv("AI_PROVIDER", "bedrock");
  vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", TOKEN);
  vi.stubEnv("AWS_REGION", "");
  vi.stubEnv("AI_MODEL_ID", "");
  for (const [k, v] of Object.entries(over)) vi.stubEnv(k, v);
}

function entry(over: Partial<ParsedEntry> & Pick<ParsedEntry, "category" | "amount_inr">): ParsedEntry {
  return { quantity: null, unit: null, place: null, vehicle: null, payment_mode: "unknown", counterparty: null, ...over };
}

/** A Bedrock Converse reply whose text is `text`. */
function converseReply(text: string, status = 200): Response {
  return new Response(
    JSON.stringify({ output: { message: { role: "assistant", content: [{ text }] } }, stopReason: "end_turn" }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

/** The AI "answers" with these entries, as schema-shaped JSON. */
function aiSays(entries: ParsedEntry[], needs_clarification = false) {
  fetchMock.mockResolvedValue(
    converseReply(JSON.stringify({ entries, needs_clarification, clarification_reason: null })),
  );
}

function postRaw(body: string): Promise<Response> {
  return POST(signedIn("raju", "http://localhost/api/understand", { method: "POST", headers: { "Content-Type": "application/json" }, body }));
}

async function postJson(body: unknown): Promise<{ status: number; json: UnderstandResult; raw: string }> {
  const res = await postRaw(JSON.stringify(body));
  const raw = await res.text();
  return { status: res.status, json: JSON.parse(raw) as UnderstandResult, raw };
}

// ---------------------------------------------------------------------------

describe("AI configuration (empty env = unset)", () => {
  it("is off with no env at all, and /api/config says so", async () => {
    expect(readBedrockConfig()).toBeNull();
    expect(aiEnabled()).toBe(false);
    const res = getConfig();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ aiEnabled: false, ttsProvider: "browser", sttProvider: "browser" });
  });

  it("is off when the token is an empty string (Docker Compose style)", async () => {
    vi.stubEnv("AI_PROVIDER", "bedrock");
    vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", "");
    expect(aiEnabled()).toBe(false);
    expect(await getConfig().json()).toEqual({ aiEnabled: false, ttsProvider: "browser", sttProvider: "browser" });
  });

  it("is off when the token is only spaces", () => {
    vi.stubEnv("AI_PROVIDER", "bedrock");
    vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", "   ");
    expect(aiEnabled()).toBe(false);
  });

  it("is off when AI_PROVIDER is empty or not bedrock, even with a token", () => {
    vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", TOKEN);
    vi.stubEnv("AI_PROVIDER", "");
    expect(aiEnabled()).toBe(false);
    vi.stubEnv("AI_PROVIDER", "openai");
    expect(aiEnabled()).toBe(false);
  });

  it("is on with AI_PROVIDER=bedrock and a token; defaults region and model", async () => {
    enableAi();
    expect(readBedrockConfig()).toEqual({ token: TOKEN, region: DEFAULT_REGION, modelId: DEFAULT_MODEL_ID });
    expect(DEFAULT_REGION).toBe("ap-south-1");
    expect(DEFAULT_MODEL_ID).toBe("apac.amazon.nova-lite-v1:0");
    const res = getConfig();
    const raw = await res.text();
    expect(JSON.parse(raw)).toEqual({ aiEnabled: true, ttsProvider: "browser", sttProvider: "browser" });
    expect(raw).not.toContain(TOKEN);
  });

  it("uses AWS_REGION and AI_MODEL_ID when they are set", () => {
    enableAi({ AWS_REGION: "ap-southeast-1", AI_MODEL_ID: "apac.amazon.nova-micro-v1:0" });
    expect(readBedrockConfig()).toMatchObject({ region: "ap-southeast-1", modelId: "apac.amazon.nova-micro-v1:0" });
  });
});

describe("parser path (no key)", () => {
  it("uses the parser and makes no fetch call when env is empty", async () => {
    const r = await understand(PC001, "hi");
    expect(r.source).toBe("parser");
    expect(r.aiNote).toBeUndefined();
    expect(r.entries).toEqual([PC001_ENTRY]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("makes no fetch call when the token is an empty string", async () => {
    vi.stubEnv("AI_PROVIDER", "bedrock");
    vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", "");
    const r = await understand(PC001, "hi");
    expect(r.source).toBe("parser");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns exactly the parser's result plus source", async () => {
    for (const text of [PC001, "diesel bhara", "diesel 12000 ya 12500 yaad nahi", "haan", "", "😀"]) {
      expect(await understand(text, "hi")).toEqual({ ...parse(text, "hi"), source: "parser" });
    }
  });
});

describe("AI path (fetch mocked)", () => {
  it("sends one Converse request with the bearer token, JSON-only instructions and the transcript", async () => {
    enableAi();
    aiSays([PC001_ENTRY]);
    await understand(PC001, "hi");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://bedrock-runtime.ap-south-1.amazonaws.com/model/apac.amazon.nova-lite-v1%3A0/converse");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(String(init?.body));
    expect(body.system[0].text).toMatch(/ONE JSON object and nothing else/);
    expect(body.system[0].text).toContain('"additionalProperties":false');
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].role).toBe("user");
    expect(body.messages[0].content[0].text).toContain(PC001);
    expect(body.inferenceConfig).toEqual({ maxTokens: 400, temperature: 0 });
    // The token is only in the header, never in the body.
    expect(String(init?.body)).not.toContain(TOKEN);
  });

  it("valid AI reply that agrees with the parser → validated result, source ai", async () => {
    enableAi();
    aiSays([PC001_ENTRY]);
    const r = await understand(PC001, "hi");
    expect(r.source).toBe("ai");
    expect(r.intent).toBe("expense");
    expect(r.needs_clarification).toBe(false);
    expect(r.entries).toEqual([PC001_ENTRY]);
    expect(r.aiNote).toBeUndefined();
    expect(validateExtraction({ entries: r.entries, needs_clarification: false, clarification_reason: null }).ok).toBe(true);
    // Agreement keeps the parser's confidence (nothing turns amber).
    expect(r.confidence).toEqual(parse(PC001, "hi").confidence);
  });

  it("accepts a reply wrapped in ```json fences", async () => {
    enableAi();
    const json = JSON.stringify({ entries: [PC001_ENTRY], needs_clarification: false, clarification_reason: null });
    fetchMock.mockResolvedValue(converseReply("```json\n" + json + "\n```"));
    expect((await understand(PC001, "hi")).source).toBe("ai");
  });

  it("fills a field only the AI heard, and marks it amber", async () => {
    enableAi();
    const text = "kamareddy mein diesel 5000 cash";
    expect(parse(text, "hi").entries[0].place).toBeNull(); // the parser's known lowercase-place gap
    aiSays([entry({ category: "diesel", amount_inr: 5000, payment_mode: "cash", place: " Kamareddy " })]);
    const r = await understand(text, "hi");
    expect(r.source).toBe("ai");
    expect(r.entries[0].place).toBe("Kamareddy");
    expect(r.confidence[0].place).toBe(AI_ONLY_CONFIDENCE);
    expect(isLowConfidence(r.confidence[0].place)).toBe(true);
    expect(isLowConfidence(r.confidence[0].amount_inr)).toBe(false);
  });

  it("keeps the parser's value but marks it amber when AI disagrees on another field", async () => {
    enableAi();
    aiSays([{ ...PC001_ENTRY, category: "other", payment_mode: "cash" }]);
    const r = await understand(PC001, "hi");
    expect(r.source).toBe("ai");
    expect(r.entries[0].category).toBe("diesel");
    expect(r.entries[0].payment_mode).toBe("upi");
    expect(isLowConfidence(r.confidence[0].category)).toBe(true);
    expect(isLowConfidence(r.confidence[0].payment_mode)).toBe(true);
  });

  it("pairs several entries by amount even if the AI lists them in another order", async () => {
    enableAi();
    const text = "Loading charge 1500 aur unloading 1200, dono cash";
    const parsed = parse(text, "hi");
    expect(parsed.entries).toHaveLength(2);
    aiSays([...parsed.entries].reverse());
    const r = await understand(text, "hi");
    expect(r.source).toBe("ai");
    expect(r.intent).toBe("expense");
    expect(r.entries).toEqual(parsed.entries);
  });

  it("mocked amount mismatch → clarify two_amounts with both options and a question", async () => {
    enableAi();
    aiSays([{ ...PC001_ENTRY, amount_inr: 14000 }]);
    const r = await understand(PC001, "hi");
    expect(r.intent).toBe("clarify");
    expect(r.needs_clarification).toBe(true);
    expect(r.question_type).toBe("two_amounts");
    expect(r.options).toEqual([11400, 14000]);
    expect(r.question).toBe(askWhichAmount("hi", 11400, 14000));
    expect(r.question).toBeTruthy();
    expect(r.target).toEqual({ category: "diesel" });
    expect(r.entries).toEqual([]); // same shape as the parser's own two_amounts: never guessed
    expect(r.clarification_reason).toMatch(/11400.*14000/);
  });

  it("amount mismatch in one of two entries asks about that one and keeps the other", async () => {
    enableAi();
    const text = "diesel 100 litre 9,500 aur toll 620";
    const parsed = parse(text, "hi");
    aiSays([parsed.entries[0], { ...parsed.entries[1], amount_inr: 650 }]);
    const r = await understand(text, "te");
    expect(r.question_type).toBe("two_amounts");
    expect(r.options).toEqual([620, 650]);
    expect(r.question).toBe(askWhichAmount("te", 620, 650));
    expect(r.entries).toEqual([parsed.entries[0]]);
    expect(r.confidence).toHaveLength(1);
    expect(r.target).toEqual({ category: "toll" });
  });

  it("different number of entries → parser result with a note", async () => {
    enableAi();
    aiSays([PC001_ENTRY, entry({ category: "toll", amount_inr: 300 })]);
    const r = await understand(PC001, "hi");
    expect(r.source).toBe("parser");
    expect(r.entries).toEqual([PC001_ENTRY]);
    expect(r.aiNote).toMatch(/AI found 2 entries, parser found 1/);
  });

  it("noise / no money talk (parser unrecognised) never reaches the AI, even with a key", async () => {
    enableAi();
    // If the AI were asked it would "find" a spend; it must not be asked at all.
    aiSays([entry({ category: "diesel", amount_inr: 2000, payment_mode: "cash" })]);
    for (const text of ["gaadi mein daal diya pura tank", "gaadi theek chal rahi hai"]) {
      const r = await understand(text, "hi");
      expect(r.intent, text).toBe("unrecognised");
      expect(r.entries, text).toEqual([]);
      expect(r.source, text).toBe("parser");
      expect(r.aiNote, text).toBeUndefined();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gibberish → plain parser result and no AI call", async () => {
    enableAi();
    aiSays([]);
    const r = await understand("asdf qwer", "hi");
    expect(r).toEqual({ ...parse("asdf qwer", "hi"), source: "parser" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("an extra key per entry (e.g. confidence) is dropped, and the reply is still validated and used", async () => {
    enableAi();
    fetchMock.mockResolvedValue(
      converseReply(
        JSON.stringify({
          entries: [{ ...PC001_ENTRY, confidence: 0.9, notes: "paid at pump" }],
          needs_clarification: false,
          clarification_reason: null,
          language: "hi",
        }),
      ),
    );
    const r = await understand(PC001, "hi");
    expect(r.source).toBe("ai");
    expect(r.aiNote).toBeUndefined();
    expect(r.entries).toEqual([PC001_ENTRY]);
    expect(Object.keys(r.entries[0]).sort()).toEqual(Object.keys(PC001_ENTRY).sort());
  });

  it("never asks the AI about dialogue intents or the parser's own questions", async () => {
    enableAi();
    aiSays([PC001_ENTRY]);
    const cases: [string, string][] = [
      ["haan", "confirm_yes"],
      ["nahi", "confirm_no"],
      ["cancel", "confirm_no"],
      ["nahi, 11,000 tha", "correction"],
      ["kal wala advance cancel karo", "cancel"],
      ["aaj kuch kharcha nahi hua", "no_expense"],
      ["", "empty"],
      ["diesel bhara", "clarify"],
      ["diesel 12000 ya 12500 yaad nahi", "clarify"],
      ["Ghar pe 3000 bheje", "clarify"],
    ];
    for (const [text, intent] of cases) {
      const r = await understand(text, "hi");
      expect(r.intent, text).toBe(intent);
      expect(r.source, text).toBe("parser");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("AI failures fall back to the parser", () => {
  const parserPc001 = () => ({ ...parse(PC001, "hi"), source: "parser" });

  it("mocked invalid JSON → parser result", async () => {
    enableAi();
    fetchMock.mockResolvedValue(converseReply("Sure! Diesel was 11400 rupees {not json"));
    const r = await understand(PC001, "hi");
    expect(r).toMatchObject(parserPc001());
    expect(r.aiNote).toMatch(/not valid JSON; using built-in parser/);
  });

  it("JSON that breaks the schema (unknown category, missing or wrong-typed field, float amount) → parser result", async () => {
    enableAi();
    const { vehicle: _drop, ...noVehicle } = PC001_ENTRY;
    void _drop;
    const bad = [
      { entries: [{ ...PC001_ENTRY, category: "fuel" }], needs_clarification: false, clarification_reason: null },
      // An extra key does not rescue a missing required one.
      { entries: [{ ...noVehicle, confidence: 0.9 }], needs_clarification: false, clarification_reason: null },
      { entries: [{ ...PC001_ENTRY, quantity: "120" }], needs_clarification: false, clarification_reason: null },
      { entries: [{ ...PC001_ENTRY, amount_inr: 11400.5 }], needs_clarification: false, clarification_reason: null },
      { entries: [PC001_ENTRY] },
      { entries: ["diesel 11400"], needs_clarification: false, clarification_reason: null },
    ];
    for (const reply of bad) {
      fetchMock.mockResolvedValueOnce(converseReply(JSON.stringify(reply)));
      const r = await understand(PC001, "hi");
      expect(r).toMatchObject(parserPc001());
      expect(r.aiNote).toMatch(/did not match the schema/);
    }
  });

  it("HTTP error → parser result, note has only the status", async () => {
    enableAi();
    fetchMock.mockResolvedValue(new Response(`{"message":"bad key ${TOKEN}"}`, { status: 403 }));
    const r = await understand(PC001, "hi");
    expect(r).toMatchObject(parserPc001());
    expect(r.aiNote).toBe("AI service replied HTTP 403; using built-in parser");
  });

  it("network error (fetch rejects or throws) → parser result", async () => {
    enableAi();
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await understand(PC001, "hi")).aiNote).toMatch(/could not be reached/);
    fetchMock.mockImplementationOnce(() => {
      throw new Error("boom");
    });
    expect(await understand(PC001, "hi")).toMatchObject(parserPc001());
  });

  it("a reply with no text → parser result", async () => {
    enableAi();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ output: { message: { content: [] } } }), { status: 200 }));
    expect((await understand(PC001, "hi")).aiNote).toMatch(/no text/);
  });

  it("times out after 5 s → parser result", async () => {
    enableAi();
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    let settled = false;
    const pending = understand(PC001, "hi").then((r) => {
      settled = true;
      return r;
    });
    await vi.advanceTimersByTimeAsync(4999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const r = await pending;
    expect(r).toMatchObject(parserPc001());
    expect(r.aiNote).toBe("AI took longer than 5 s; using built-in parser");
  });

  it("logs one line per fallback and never logs the token", async () => {
    enableAi();
    fetchMock.mockResolvedValue(new Response(TOKEN, { status: 500 }));
    await understand(PC001, "hi");
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain(TOKEN);
  });
});

describe("POST /api/understand", () => {
  it("pc001 typed → one diesel entry ₹11,400, 120 litre, Nagpur, UPI", async () => {
    const { status, json } = await postJson({ text: PC001, lang: "hi" });
    expect(status).toBe(200);
    expect(json.intent).toBe("expense");
    expect(json.source).toBe("parser");
    expect(json.entries).toEqual([PC001_ENTRY]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 400 on bad input", async () => {
    const bad: string[] = [
      "not json",
      "",
      "null",
      "[]",
      '"diesel 500"',
      JSON.stringify({}),
      JSON.stringify({ lang: "hi" }),
      JSON.stringify({ text: 500 }),
      JSON.stringify({ text: null }),
      JSON.stringify({ text: ["diesel", "500"] }),
      JSON.stringify({ text: "a".repeat(MAX_TEXT_LENGTH + 1) }),
    ];
    for (const body of bad) {
      const res = await postRaw(body);
      expect(res.status, body.slice(0, 40)).toBe(400);
      expect(await res.json()).toHaveProperty("error");
    }
  });

  it("accepts text of exactly the maximum length", async () => {
    expect(MAX_TEXT_LENGTH).toBe(2000);
    const { status } = await postJson({ text: "a".repeat(MAX_TEXT_LENGTH) });
    expect(status).toBe(200);
  });

  it("never gives a 500 for odd text; unknown lang falls back to hi", async () => {
    const odd = ["", "   ", "😀😀😀", "\u0000‍", "؟؟؟", "ఇది ఏమిటి", "diesel ".repeat(250), "<script>alert(1)</script>"];
    for (const text of odd) {
      const { status, json } = await postJson({ text, lang: "xx" });
      expect(status, text).toBe(200);
      expect(json.source).toBe("parser");
      expect(Array.isArray(json.entries)).toBe(true);
    }
    const { json } = await postJson({ text: "diesel bhara", lang: 42 });
    expect(json.question).toBe(parse("diesel bhara", "hi").question);
  });

  it("passes lang through (Telugu question for te)", async () => {
    const { json } = await postJson({ text: "diesel bhara", lang: "te" });
    expect(json.question).toBe(parse("diesel bhara", "te").question);
    expect(json.question).not.toBe(parse("diesel bhara", "hi").question);
  });

  it("with AI on and the AI failing, still answers 200 from the parser", async () => {
    enableAi();
    fetchMock.mockRejectedValue(new Error("down"));
    const { status, json } = await postJson({ text: PC001, lang: "hi" });
    expect(status).toBe(200);
    expect(json.source).toBe("parser");
    expect(json.entries).toEqual([PC001_ENTRY]);
    expect(json.aiNote).toBeTruthy();
  });

  it("the token never appears in any response body", async () => {
    enableAi();
    const replies: (() => Response | Promise<Response>)[] = [
      () => converseReply(JSON.stringify({ entries: [PC001_ENTRY], needs_clarification: false, clarification_reason: null })),
      () => converseReply(JSON.stringify({ entries: [{ ...PC001_ENTRY, amount_inr: 14000 }], needs_clarification: false, clarification_reason: null })),
      () => converseReply(`not json ${TOKEN}`),
      () => converseReply(JSON.stringify({ entries: [{ ...PC001_ENTRY, place: 7 }], token: TOKEN })),
      () => new Response(`{"error":"invalid key ${TOKEN}"}`, { status: 401 }),
      () => Promise.reject(new Error(`request with Bearer ${TOKEN} failed`)),
    ];
    for (const make of replies) {
      fetchMock.mockImplementationOnce(() => Promise.resolve().then(make));
      const { status, raw } = await postJson({ text: PC001, lang: "hi" });
      expect(status).toBe(200);
      expect(raw).not.toContain(TOKEN);
    }
    for (const body of ["nope", JSON.stringify({ text: 1 })]) {
      expect(await (await postRaw(body)).text()).not.toContain(TOKEN);
    }
    expect(await getConfig().text()).not.toContain(TOKEN);
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain(TOKEN);
  });
});

describe("validateExtraction / extractJson", () => {
  const ok = { entries: [PC001_ENTRY], needs_clarification: false, clarification_reason: null };

  it("accepts schema-valid output and rejects the rest", () => {
    expect(validateExtraction(ok)).toEqual({ ok: true, value: ok });
    expect(validateExtraction({ ...ok, entries: [] }).ok).toBe(true);
    expect(validateExtraction(null).ok).toBe(false);
    expect(validateExtraction({ ...ok, extra: 1 }).ok).toBe(false);
    expect(validateExtraction({ ...ok, entries: [{ ...PC001_ENTRY, amount_inr: 0 }] }).ok).toBe(false);
    expect(validateExtraction({ ...ok, entries: [{ ...PC001_ENTRY, amount_inr: "11400" }] }).ok).toBe(false);
    expect(validateExtraction({ ...ok, entries: [{ ...PC001_ENTRY, payment_mode: "gpay" }] }).ok).toBe(false);
    const { vehicle: _drop, ...missingVehicle } = PC001_ENTRY;
    void _drop;
    expect(validateExtraction({ ...ok, entries: [missingVehicle] }).ok).toBe(false);
  });

  it("pickSchemaFields keeps exactly the schema's keys and fills nothing in", () => {
    const schemaEntryKeys = Object.keys(extractionSchema.properties.entries.items.properties).sort();
    const picked = pickSchemaFields({ ...ok, extra: 1, entries: [{ ...PC001_ENTRY, confidence: 0.9 }] }) as typeof ok;
    expect(Object.keys(picked).sort()).toEqual(Object.keys(extractionSchema.properties).sort());
    expect(Object.keys(picked.entries[0]).sort()).toEqual(schemaEntryKeys);
    expect(pickSchemaFields({ entries: [{ amount_inr: 5 }] })).toEqual({ entries: [{ amount_inr: 5 }] });
    expect(pickSchemaFields(null)).toBeNull();
    expect(pickSchemaFields([1])).toEqual([1]);
  });

  it("finds the JSON object inside fences or chatter", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Here you go: {"a":{"b":2}} hope it helps')).toEqual({ a: { b: 2 } });
    expect(extractJson("no json here")).toBeUndefined();
    expect(extractJson("{broken")).toBeUndefined();
  });
});

describe("EntryCard", () => {
  // Rendered in English (the provider's language); every label comes from the dictionary.
  const render = (el: Parameters<typeof renderToStaticMarkup>[0]) =>
    renderToStaticMarkup(createElement(EnglishProvider, { initial: "en", dict: DICTS.en }, el));
  // children arrive as createElement's third argument (react/no-children-prop), so make them optional here.
  const EnglishProvider = LangProvider as (props: { initial: "en"; dict: Dict; children?: ReactNode }) => ReactNode;

  it("has an icon and a translated label for every category and payment mode", () => {
    for (const c of CATEGORIES) {
      expect(CATEGORY_ICON[c]).toBeTruthy();
      expect(translate(categoryKey(c), "hi")).not.toBe(translate(categoryKey(c), "en"));
    }
    for (const m of PAYMENT_MODES) expect(translate(paymentKey(m), "en")).toBeTruthy();
  });

  it("shows pc001 as one diesel card: ₹11,400, 120 litre, Nagpur, UPI", () => {
    const r = parse(PC001, "hi");
    const html = render(createElement(EntryCard, { entry: r.entries[0], confidence: r.confidence[0] }));
    expect(html).toContain("Diesel");
    expect(html).toContain("₹11,400");
    expect(html).toContain("120 litre");
    expect(html).toContain("Nagpur");
    expect(html).toContain("UPI");
    expect(html).not.toContain("gk-check"); // all fields confident
    expect(html).not.toMatch(/[ऀ-ॿ]/); // English only: no Hindi pair next to it
  });

  it("marks a field below 0.7 with a Check pill (icon + word), not colour only", () => {
    const html = render(
      createElement(EntryCard, {
        entry: PC001_ENTRY,
        confidence: { category: 0.95, amount_inr: 0.95, place: 0.6, payment_mode: 0.69 },
      }),
    );
    expect(html.match(/gk-check/g)).toHaveLength(2);
    expect(html.match(/>Check</g)).toHaveLength(2);
    expect(isLowConfidence(0.7)).toBe(false);
    expect(isLowConfidence(0.69)).toBe(true);
    expect(isLowConfidence(undefined)).toBe(false);
  });

  it("renders one card per entry for multi-entry results", () => {
    const r = parse("Loading charge 1500 aur unloading 1200, dono cash", "hi");
    const html = render(createElement(EntryCardList, { entries: r.entries, confidence: r.confidence }));
    expect(html.match(/<article/g)).toHaveLength(2);
    expect(html).toContain("₹1,500");
    expect(html).toContain("₹1,200");
    expect(html).toContain("2/2");
  });
});
