// Refuses a request that changes something when another website sent it (CSRF).
// The session cookie is already SameSite=Lax, so browsers do not attach it to a
// cross-site POST; this is the second lock on the same door. Pure (tested).

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * True when a write (POST, PATCH, PUT, DELETE) comes from another site. Browsers say
 * so in Sec-Fetch-Site; older ones send an Origin to compare with the host. A request
 * with neither (curl, a server, a test) is not a browser on another site, so it passes.
 */
export function crossSiteWrite(method: string, headers: Headers): boolean {
  if (READS.has(method.toUpperCase())) return false;
  const site = headers.get("sec-fetch-site");
  if (site) return site === "cross-site";
  const origin = headers.get("origin");
  if (!origin) return false;
  if (origin === "null") return true;
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}
