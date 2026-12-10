// Small JSON helpers shared by the auth, me and fleet routes. Errors follow
// the contract shape { error: code, message }.

export function jsonError(status: number, error: string, message: string, headers?: HeadersInit): Response {
  return Response.json({ error, message }, { status, headers });
}

/** Largest JSON body any route takes (the longest is a 2,000-character transcript). */
export const MAX_JSON_CHARS = 64 * 1024;

/** The request body as a plain JSON object, or null (not JSON, an array, a string, too big…). */
export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > MAX_JSON_CHARS * 4) return null;
    const text = await request.text();
    if (text.length > MAX_JSON_CHARS) return null;
    const body: unknown = JSON.parse(text);
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
