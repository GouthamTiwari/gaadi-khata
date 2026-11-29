import { describe, expect, it } from "vitest";
import { DICTS, format, langOrDefault, parseLang, placeholders, t } from "@/lib/i18n";
import { en } from "@/lib/i18n/dict/en";
import { APP_LANGS, dirFor } from "@/lib/langs";
import { CATEGORIES, PAYMENT_MODES } from "@/lib/types";

const KEYS = Object.keys(en) as (keyof typeof en)[];

describe("dictionaries", () => {
  it("has one dictionary per app language", () => {
    expect(Object.keys(DICTS).sort()).toEqual(APP_LANGS.map((l) => l.code).sort());
  });

  for (const [code, dict] of Object.entries(DICTS)) {
    it(`${code}: every key, no empty strings, same placeholders`, () => {
      expect(Object.keys(dict).sort()).toEqual([...KEYS].sort());
      for (const key of KEYS) {
        const value = (dict as Record<string, string>)[key];
        expect(typeof value, `${code} ${key}`).toBe("string");
        expect(value.trim(), `${code} ${key}`).not.toBe("");
        expect(placeholders(value), `${code} ${key}`).toEqual(placeholders(en[key]));
      }
    });
  }

  it("covers every category and payment mode", () => {
    for (const c of CATEGORIES) expect(KEYS).toContain(`cat.${c}`);
    for (const p of PAYMENT_MODES) expect(KEYS).toContain(`pay.${p}`);
  });
});

describe("t()", () => {
  it("translates and fills placeholders", () => {
    expect(t("entry.savedCount", "en", { count: 2 })).toBe("2 saved");
    expect(t("common.yes", "hi")).not.toBe("Yes");
  });

  it("leaves unknown placeholders visible", () => {
    expect(format("{a} and {b}", { a: 1 })).toBe("1 and {b}");
  });

  it("parses language codes safely", () => {
    expect(parseLang("ur")).toBe("ur");
    expect(parseLang("xx")).toBeNull();
    expect(langOrDefault(undefined)).toBe("hi");
    expect(dirFor("ur")).toBe("rtl");
    expect(dirFor("ta")).toBe("ltr");
  });
});
