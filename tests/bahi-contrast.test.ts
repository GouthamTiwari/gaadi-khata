// The bahi look's colour pairs must stay readable: WCAG AA (4.5:1) for text.
// The values are read from globals.css itself, so the test follows any change.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK, LOOKS, parseLook, THEME_COLOR } from "@/lib/ui/look";

const css = readFileSync(path.join(__dirname, "..", "src", "app", "globals.css"), "utf8");

/** The --gk-* colours of one block: `:root {` (classic) or `[data-ui="bahi"] {`. */
function tokens(opener: string): Record<string, string> {
  const start = css.indexOf(opener);
  if (start < 0) throw new Error(`no block ${opener}`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--gk-([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2].toLowerCase()]));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const bahi = tokens('[data-ui="bahi"] {');
const PLATE_TEXT = "#111111";
const WHITE = "#ffffff";

describe("bahi tokens", () => {
  it("defines every colour the brief asks for", () => {
    expect(bahi).toMatchObject({
      ink: "#fbf5e9", surface: "#fffdf8", raised: "#f1e7d3", muted: "#d9ccb4", subtle: "#5c5247", text: "#1c1712",
      green: "#1b7a3a", yellow: "#8a5a00", red: "#b3261e", in: "#2f6f96", out: "#a35a17", sky: "#0b5c8a",
      brand: "#a4161a", mic: "#f5b700", plate: "#f7c600",
    });
  });

  // [foreground, background, what it is]
  const pairs: Array<[string, string, string]> = [
    ["text", "ink", "ink text on the page"],
    ["text", "surface", "ink text on paper"],
    ["text", "raised", "ink text on a raised control"],
    ["subtle", "surface", "secondary text on paper"],
    ["subtle", "ink", "secondary text on the page"],
    ["green", "surface", "saved, on paper"],
    ["yellow", "surface", "check, on paper"],
    ["red", "surface", "flag, on paper"],
    ["sky", "surface", "a link, on paper"],
    ["ink", "text", "cream text on an ink (primary) button"],
    ["surface", "brand", "paper text on bahi red"],
    ["text", "mic", "ink on the marigold mic"],
    ["red", "ink", "the listening ring on the page (text-level, above the 3:1 for marks)"],
  ];
  it.each(pairs)("%s on %s (%s) is at least 4.5:1", (fg, bg) => {
    expect(contrast(bahi[fg], bahi[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it("number plate text on the plate is at least 4.5:1", () => {
    expect(contrast(PLATE_TEXT, bahi.plate)).toBeGreaterThanOrEqual(4.5);
  });
  it("white on the green yes button and on the red flag ribbon is at least 4.5:1", () => {
    expect(contrast(WHITE, bahi.green)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(WHITE, bahi.red)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("classic is untouched", () => {
  it("keeps its own palette in :root", () => {
    expect(tokens(":root {")).toMatchObject({
      ink: "#06141b", surface: "#11212d", raised: "#253745", muted: "#4a5c6a", subtle: "#9ba8ab", text: "#ccd0ce",
      green: "#30d158", yellow: "#ffd60a", red: "#ff453a", in: "#3987b5", out: "#c98443", sky: "#8cc8e8",
    });
  });
});

describe("the look cookie", () => {
  it("is classic or bahi, bahi when unknown on this branch", () => {
    expect(LOOKS).toEqual(["classic", "bahi"]);
    expect(DEFAULT_LOOK).toBe("bahi");
    expect(parseLook("classic")).toBe("classic");
    expect(parseLook("bahi")).toBe("bahi");
    expect(parseLook("<script>")).toBe("bahi");
    expect(parseLook(undefined)).toBe("bahi");
  });
  it("gives the browser bar the page colour of each look", () => {
    expect(THEME_COLOR).toEqual({ classic: "#06141B", bahi: "#FBF5E9" });
  });
});
