import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Same `@/` alias as tsconfig.json, so tests import app code the same way.
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // Node, not jsdom: tests cover pure logic, API routes and the native SQLite module.
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
