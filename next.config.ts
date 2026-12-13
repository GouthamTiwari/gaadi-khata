import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

/**
 * Only our own scripts, styles, fonts and media; map tiles from OpenStreetMap; no
 * page may frame the app (clickjacking); nothing loads plug-ins. Next.js puts small
 * inline scripts in each page, hence 'unsafe-inline' for scripts; outside scripts
 * stay blocked. Development also needs eval and the hot-reload socket.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org",
  "media-src 'self' blob: data:",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws: wss:" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The app uses the mic, the camera (bill photos) and location (the driver's choice), only for itself.
  { key: "Permissions-Policy", value: "microphone=(self), camera=(self), geolocation=(self), payment=(), usb=(), bluetooth=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Browsers act on this only over HTTPS (the live site); plain http://localhost ignores it.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // No "X-Powered-By: Next.js": no need to tell anyone what runs the server.
  poweredByHeader: false,
  // Standalone output gives Docker a small server.js plus only the traced node_modules.
  output: "standalone",
  // better-sqlite3 is a native module: load it with plain require, never bundle it.
  serverExternalPackages: ["better-sqlite3"],
  // Stop `next dev` from writing an AGENTS.md into the repo root when an agent runs it.
  agentRules: false,
  experimental: {
    // Every page reads the language cookie, so it is rendered per request. Keep a page the
    // owner already opened for 30 s, so going back to a tab is instant (its data reloads live).
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
