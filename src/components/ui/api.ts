// Small fetch wrapper for the JSON API: never throws, so screens can show a
// calm message when the network is down or a route is missing (status 0 / 404).

export interface ApiResult<T> {
  ok: boolean;
  /** HTTP status, or 0 when the request never reached the server. */
  status: number;
  data: T | null;
  /** The `{ error }` code from the server's error body, if any. */
  code: unknown;
  /** Seconds to wait, when the server said so (a locked sign-in, a rate limit). */
  retryAfterSec?: number;
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
    });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // empty or non-JSON body (e.g. logout, or a 404 page)
    }
    const code = data && typeof data === "object" ? (data as { error?: unknown }).error : undefined;
    const wait = data && typeof data === "object" ? (data as { retryAfterSec?: unknown }).retryAfterSec : undefined;
    const header = Number(res.headers.get("retry-after"));
    const retryAfterSec = typeof wait === "number" && wait > 0 ? wait : header > 0 ? header : undefined;
    return { ok: res.ok, status: res.status, data: res.ok ? (data as T) : null, code, retryAfterSec };
  } catch {
    return { ok: false, status: 0, data: null, code: null };
  }
}

/** The parts of GET /api/me (V2_CONTRACT §3) the shared screens use. */
export interface MeResponse {
  user: { id: number; name: string; username: string; role: "owner" | "driver"; lang: string; voiceLang?: string | null; shareLocation?: boolean };
  fleet: { id: number; name: string; joinCode?: string; isSample?: boolean };
}
