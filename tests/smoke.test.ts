import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATEGORIES, PAYMENT_MODES } from "@/lib/types";
import { GET } from "@/app/api/health/route";

// The schema is the source of truth; types.ts must not drift from it.
const schema = JSON.parse(
  readFileSync(new URL("../seed/schema.json", import.meta.url), "utf8"),
);
const entryProps = schema.properties.entries.items.properties;

describe("shared types match seed/schema.json", () => {
  it("Category list equals the schema enum (10 values)", () => {
    expect(entryProps.category.enum).toHaveLength(10);
    expect([...CATEGORIES]).toEqual(entryProps.category.enum);
  });

  it("PaymentMode list equals the schema enum", () => {
    expect([...PAYMENT_MODES]).toEqual(entryProps.payment_mode.enum);
  });
});

describe("GET /api/health", () => {
  it("opens SQLite in memory and reports ok", async () => {
    const res = GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.sqlite).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
