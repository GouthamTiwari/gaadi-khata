// Small things a mentor would notice: the real wait on a locked sign-in, the
// wait passed through from the server, and money charts that never show half a rupee.
import { afterEach, describe, expect, it, vi } from "vitest";
import { lockedText } from "@/components/ui/account-checks";
import { api } from "@/components/ui/api";
import { translator } from "@/lib/i18n";

const en = translator("en");
const hi = translator("hi");

describe("a locked sign-in says how long to wait", () => {
  it.each([
    [30, "Too many wrong PINs. Try again in 1 min."],
    [60, "Too many wrong PINs. Try again in 1 min."],
    [61, "Too many wrong PINs. Try again in 2 min."],
    [15 * 60, "Too many wrong PINs. Try again in 15 min."],
    [3599, "Too many wrong PINs. Try again in 60 min."],
    [3600, "Too many wrong PINs. Try again in 1 h."],
    [24 * 3600, "Too many wrong PINs. Try again in 24 h."],
  ])("%i seconds → %s", (seconds, text) => {
    expect(lockedText(en, seconds)).toBe(text);
  });

  it("in Hindi too, with the number filled in", () => {
    expect(lockedText(hi, 15 * 60)).toContain("15");
    expect(lockedText(hi, 15 * 60)).not.toContain("{n}");
  });

  it("the general message no longer promises 'a minute' (locks grow to 24 hours)", () => {
    expect(en("err.locked")).not.toMatch(/minute/i);
  });
});

describe("api() passes the server's wait through", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("from the body", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ error: "locked", retryAfterSec: 900 }, { status: 429 }));
    const r = await api("/api/auth/login", "POST", {});
    expect(r).toMatchObject({ ok: false, status: 429, code: "locked", retryAfterSec: 900 });
  });

  it("from a Retry-After header when the body has none", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ error: "slow_down" }, { status: 429, headers: { "Retry-After": "42" } }));
    expect((await api("/api/stt", "POST", {})).retryAfterSec).toBe(42);
  });

  it("not at all when there is no wait", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ error: "bad_pin" }, { status: 401 }));
    expect((await api("/api/auth/login", "POST", {})).retryAfterSec).toBeUndefined();
  });

  it("no network is status 0, never a throw", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await api("/api/me")).toEqual({ ok: false, status: 0, data: null, code: null });
  });
});
