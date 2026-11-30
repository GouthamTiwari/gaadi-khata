import { aiEnabled } from "@/lib/ai";
import { ttsProvider } from "@/lib/voice/elevenlabs";
import { sttProvider } from "@/lib/voice/scribe";

// Reads process.env, so it must run on Node at request time (never prerendered at build,
// or a Docker image built without keys would report "off" forever).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What the screens need to know about optional features. Never returns secrets. */
export function GET() {
  return Response.json({ aiEnabled: aiEnabled(), ttsProvider: ttsProvider(), sttProvider: sttProvider() });
}
