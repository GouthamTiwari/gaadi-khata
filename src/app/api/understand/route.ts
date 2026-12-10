import { understand, type UnderstandResult } from "@/lib/ai";
import { requireUser } from "@/lib/auth/guard";
import { limitResponse } from "@/lib/auth/rate";
import { parse } from "@/lib/parser";
import type { Lang } from "@/lib/types";

// The AI path uses process.env and fetch with a timeout; keep it on the Node runtime.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Longest transcript accepted. A voice note is a sentence or two; this stops abuse, not drivers. */
export const MAX_TEXT_LENGTH = 2000;

const LANGS: readonly Lang[] = ["hi", "te", "en"];

function badRequest(error: string) {
  return Response.json({ error }, { status: 400 });
}

/**
 * POST { text, lang } → ParseResult + { source, aiNote? }.
 * Bad input → 400. Odd text (emoji, gibberish, other scripts) is never an error:
 * it comes back as an "empty" or "unrecognised" result with status 200.
 * Nothing is saved here; saving happens only after the driver confirms (Task 07).
 * Signed-in users only (401 otherwise): with an AI key set, every call can cost money.
 */
export async function POST(request: Request) {
  const me = requireUser(request);
  if (!me.ok) return me.response;
  const slow = limitResponse("understand", me.value.user.id);
  if (slow) return slow;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return badRequest("Body must be JSON: { text, lang }");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return badRequest("Body must be a JSON object: { text, lang }");
  }
  const { text, lang } = body as { text?: unknown; lang?: unknown };
  if (typeof text !== "string") return badRequest("text must be a string");
  if (text.length > MAX_TEXT_LENGTH) return badRequest(`text must be at most ${MAX_TEXT_LENGTH} characters`);
  // An unknown language is not worth a 400: fall back to the default chip.
  const safeLang: Lang = LANGS.includes(lang as Lang) ? (lang as Lang) : "hi";

  return Response.json(await safeUnderstand(text, safeLang));
}

/** understand() is written not to throw; this is the last guard so odd text never gives a 500. */
async function safeUnderstand(text: string, lang: Lang): Promise<UnderstandResult> {
  try {
    return await understand(text, lang);
  } catch {
    console.warn("[understand] unexpected error, using built-in parser");
    try {
      return { ...parse(text, lang), source: "parser" };
    } catch {
      return {
        intent: "unrecognised",
        entries: [],
        confidence: [],
        needs_clarification: false,
        clarification_reason: null,
        source: "parser",
      };
    }
  }
}
