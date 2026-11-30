// Builds docs/Gaadi_Khata_Pitch_Deck.pdf from docs/deck/deck.html with headless Chrome.
// Usage: node scripts/build-deck.mjs --tests 646 --video https://youtu.be/... [--live https://...] [--chrome "C:/path/chrome.exe"]
// The PDF keeps every word as selectable text (judges read the words, not pictures).

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, arg, i, all) => (arg.startsWith("--") ? [...pairs, [arg.slice(2), all[i + 1]]] : pairs), []),
);
if (!args.tests || !args.video) {
  console.error("Need --tests <count> and --video <url> (and optionally --live <url>).");
  process.exit(1);
}

const root = path.resolve(import.meta.dirname, "..");
const source = path.join(root, "docs", "deck", "deck.html");
const filled = path.join(root, "docs", "deck", ".deck.filled.html");
const output = path.join(root, "docs", "Gaadi_Khata_Pitch_Deck.pdf");

const html = readFileSync(source, "utf8")
  .replaceAll("{{TESTS}}", String(args.tests))
  .replaceAll("{{VIDEO}}", args.video)
  .replaceAll("{{LIVE}}", args.live ? `</li>\n    <li>Live: ${args.live}` : "");
if (/\{\{|\[[^\]]*\]/.test(html.replace(/<style[\s\S]*?<\/style>/, ""))) {
  console.error("A {{placeholder}} or [bracket] is still in the deck text.");
  process.exit(1);
}
writeFileSync(filled, html);

const chrome =
  args.chrome ??
  ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) =>
    existsSync(p),
  );
if (!chrome) {
  console.error("Chrome or Edge not found; pass --chrome <path>.");
  process.exit(1);
}

execFileSync(chrome, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", `--print-to-pdf=${output}`, pathToFileURL(filled).href], {
  stdio: "ignore",
});
rmSync(filled);
console.log(`Wrote ${output}`);
