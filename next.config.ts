import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output gives Docker a small server.js plus only the traced node_modules.
  output: "standalone",
  // better-sqlite3 is a native module: load it with plain require, never bundle it.
  serverExternalPackages: ["better-sqlite3"],
  // Stop `next dev` from writing an AGENTS.md into the repo root when an agent runs it.
  agentRules: false,
};

export default nextConfig;
