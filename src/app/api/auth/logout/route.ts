import { clearedSessionCookie } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/logout → { ok: true } and the cookie is cleared.
 * Always 200 (signing out twice is harmless). The token itself is stateless:
 * a copied cookie stays valid until it expires (see the Task 16 changelog).
 */
export function POST(request: Request): Response {
  return Response.json({ ok: true }, { headers: { "Set-Cookie": clearedSessionCookie(request) } });
}
