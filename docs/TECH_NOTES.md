# Tech notes (verified versions and browser facts)

Every finding below was checked on the web on **2026-11-27** unless marked otherwise. Builders: use these versions and follow the gotchas. If something here turns out wrong in practice, write it in your changelog under "Out of scope / follow-ups" so this file gets fixed.

## 1. Versions to use

| Thing | Version / tag | Source (checked 2026-11-27) |
|---|---|---|
| Next.js | **16.4.6** (`next@^16.4.6`), needs Node >= 20.9 | https://registry.npmjs.org/next/latest |
| better-sqlite3 | **13.2.0** (`better-sqlite3@^13.2.0`), needs **Node >= 22** | https://registry.npmjs.org/better-sqlite3/latest |
| Tailwind CSS | **4.3.5** (major 4), with `@tailwindcss/postcss` | https://registry.npmjs.org/tailwindcss/latest |
| Vitest | **5.1.2**, needs Node `^22.12 \|\| ^24 \|\| >=26` | https://registry.npmjs.org/vitest/latest |
| Node in Docker | **`node:22-bookworm-slim`** (tag last updated 2026-11-24). Node 22 is LTS "Jod" (latest v22.23.5, 2026-11-11) and matches Goutham's local Node 22.23 | https://hub.docker.com/v2/repositories/library/node/tags?name=22-bookworm-slim , https://nodejs.org/dist/index.json |

Notes:
- Newer LTS lines exist (v24 "Krypton", v26 "Lithium", per nodejs.org/dist/index.json). We stay on 22 on purpose: it matches the local machine, satisfies better-sqlite3 (>= 22) and Vitest (>= 22.12), and is still LTS. Do not mix majors between local and Docker.
- `node:24-bookworm-slim` also exists if 22 ever causes trouble.

## 2. Next.js 16 (App Router)

- **Route handlers:** `src/app/api/<name>/route.ts` exporting `GET`, `POST`, etc. Use `Response.json(...)`. Dynamic params are a **Promise**: `{ params }: { params: Promise<{ id: string }> }` then `const { id } = await params`. `GET` handlers are **dynamic (not cached) by default** since v15. Add `export const runtime = 'nodejs'` on any route that touches SQLite or the file system. Source: https://nextjs.org/docs/app/api-reference/file-conventions/route
- **`next lint` is removed in v16** and `next build` no longer lints. Our `lint` script must call ESLint directly (`eslint .`) with a flat config (`eslint.config.mjs`) and `eslint-config-next@16`. Source: https://nextjs.org/docs/app/guides/upgrading/version-16
- **Turbopack is the default** for `next dev` and `next build` in v16 (no flag needed). Do not add a custom `webpack` config: the build fails if one is found. Same source.
- `middleware` is renamed `proxy`; we do not need either. Same source.
- **`output: "standalone"` suits Docker:** it writes `.next/standalone` with a minimal `server.js` and only the `node_modules` files it traced. It does **not** copy `public/` or `.next/static/`; copy them into `standalone/public` and `standalone/.next/static` yourself. Start with `node server.js`; set `PORT=3000` and `HOSTNAME=0.0.0.0`. If `.env` exists at build time it is copied into the standalone folder, so keep `.env` out of the Docker build context (`.dockerignore`). Source: https://nextjs.org/docs/app/api-reference/config/next-config-js/output
- **`serverExternalPackages`:** `better-sqlite3` is already on Next's built-in opt-out list, so it is loaded with plain `require` and not bundled. We still list it explicitly in `next.config.ts` (harmless, self-documenting). Source: https://nextjs.org/docs/app/api-reference/config/next-config-js/serverExternalPackages

## 3. better-sqlite3 in Docker (Debian bookworm-slim, linux x64 glibc)

- v13 removed `prebuild-install`; **prebuilt binaries now ship inside the npm package** for major platforms, and v13 needs Node >= 22 (Node-API 10). Sources: https://newreleases.io/project/npm/better-sqlite3/release/13.0.0 , https://unpkg.com/better-sqlite3@13.2.0/README.md . The README does not list exact platforms, so linux-x64-glibc is *expected* but not proven until Task 02 runs.
- **Build tools:** none needed. Note (27 Nov, Task 01): `npm ci` runs `node-gyp rebuild` for better-sqlite3 even when a prebuild exists, because the lockfile cannot record `"gypfile": false`. The repo `.npmrc` sets `ignore-scripts=true`, so npm uses the bundled prebuilds (linux-x64, linux-arm64, win32, darwin) and the Docker builder needs no `python3 make g++`; the Dockerfile instead fails fast if the binary cannot load.
- **Never copy the Windows `node_modules` into the image.** `.dockerignore` must list `node_modules`, `.next`, `.env`, `data`, `.git`. Run `npm ci` inside the Linux builder stage.
- **Standalone tracing gotcha:** after `next build`, check that `.next/standalone/node_modules/better-sqlite3/` contains the `.node` binary. If it is missing, add `outputFileTracingIncludes: { '/*': ['node_modules/better-sqlite3/**/*'] }` in `next.config.ts`. The `/api/health` route (Task 01) opens an in-memory SQLite database, so the Docker healthcheck proves the native module loads.
- **Volume permissions:** create `/app/data` in the image and `chown node:node` it before `USER node`; a new named volume copies that ownership. Otherwise SQLite fails with "unable to open database file".
- **No `curl` in slim images:** the healthcheck uses Node itself: `node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"`.
- **Missing `.env` must not break compose:** use the long form `env_file: [{ path: .env, required: false }]` (plain `env_file: .env` errors if the file is absent).

## 4. Tailwind CSS v4 with Next

Install `tailwindcss @tailwindcss/postcss postcss`; `postcss.config.mjs` = `export default { plugins: { "@tailwindcss/postcss": {} } }`; first line of `src/app/globals.css` = `@import "tailwindcss";`. No `tailwind.config.js` is needed in v4. Source: https://tailwindcss.com/docs/installation/framework-guides/nextjs

## 5. Speech-to-text: Web Speech API `SpeechRecognition`

- **Support:** Chrome (desktop and Android) supports it as `webkitSpeechRecognition` (caniuse: "partial"). **Firefox: disabled by default** (treat as unsupported). **Safari / iOS Safari: partial** and behaves differently (do not promise it). caniuse showed Edge as not supported, which conflicts with common experience; treat Edge as "maybe" and test it. **Our target browser for voice is Chrome.** Source: https://caniuse.com/speech-recognition Update (27 Nov, Task 05): Chrome 156 also exposes the unprefixed `SpeechRecognition`.
- **Languages:** we set `recognition.lang` to `hi-IN`, `te-IN` or `en-IN`. MDN and caniuse do not publish a per-language list; Chrome's server recognition is widely used with all three, but **this must be checked by hand in Chrome on day 1 (Task 05 acceptance)**. Source: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition
- **Audio goes to a server:** MDN: on some browsers recognition "uses a server-based recognition engine by default. Your audio is sent to a web service". In Chrome that service is Google's. **README privacy line (Task 13):** "Voice typing uses your browser's built-in speech recognition; in Chrome the audio is processed by Google's speech service. Gaadi Khata itself stores audio clips only on your own server (Docker volume)." Newer spec additions (`processLocally`, `SpeechRecognition.available()`, `.install()`) allow on-device recognition but are not something to rely on this weekend. Same MDN source.
- **HTTPS or localhost only:** microphone access (`getUserMedia`) and Chrome's speech recognition only work in a secure context: `https://` or `http://localhost`. A phone on `http://192.168.x.x:3000` will **not** get the mic. Use the live HTTPS link (Task 14) or Chrome desktop on localhost for the demo. (Secure-context rule is standard for `getUserMedia`; MDN page above did not restate it, so this line is from long-standing browser behaviour, not re-verified today.)
- **Feature check:** `const SR = window.SpeechRecognition || window.webkitSpeechRecognition;` If undefined → show "Voice not supported in this browser, please type" + the typing box.

## 6. Read-back: `speechSynthesis` voices (Hindi, Telugu)

From the Readium voice lists (https://raw.githubusercontent.com/readium/speech/main/json/hi.json and .../te.json, project overview https://readium.org/speech/docs/WebSpeech.html):

| Platform | Hindi (`hi-IN`) | Telugu (`te-IN`) |
|---|---|---|
| Chrome desktop (Windows) | "Google हिन्दी" (online voice), plus Windows "Microsoft Kalpana" / "Microsoft Hemant" | **none listed** |
| Edge desktop | Microsoft Swara / Madhur Online (Natural) | **Microsoft Shruti / Mohan Online (Natural)** |
| Android Chrome | Google हिन्दी 1-4 (Natural) | Google Telugu voices (te-in-x-tef/tem-network) |
| macOS / iOS | Kiyara, Lekha, Neel | Geeta |

Gotchas (same sources):
- Voices load **asynchronously**: wait for the `voiceschanged` event before `getVoices()`.
- **Choose by `voice.lang` prefix (`hi`, `te`), never by voice name.**
- Android Chrome may not list the real installed voices, and **falls back to an English voice** if a language pack is not downloaded.
- Chrome's Google voices need internet.
- **Rule for Task 07:** for Telugu, use a `te` voice if present; otherwise speak the Hindi/Hinglish read-back with a small note "Telugu voice not available in this browser". For the demo video, record the Telugu step in **Edge** or on an Android phone if a Telugu voice is wanted.

## 7. MediaRecorder + SpeechRecognition on the same mic

- **Desktop Chrome:** both can run together (a `getUserMedia` stream for `MediaRecorder` while `webkitSpeechRecognition` listens). Since Chrome 133 (desktop only) `SpeechRecognition` can also take a `MediaStreamTrack`, so one stream can feed both. Source: https://groups.google.com/a/chromium.org/g/blink-dev/c/4ibjEVQ-i0s
- **Android Chrome: known conflict.** Reports say only one consumer gets the mic: either the recording is silent or recognition fails. The Chrome 133 track feature is **not** shipped on Android, and a Chromium commenter notes both APIs try to get an exclusive mic handle on some Android devices. Sources: same blink-dev thread; https://kaweah.freedombox.rocks/kiwix/content/stackoverflow.com_en_all_2023-11/questions/25920854/failure-to-record-audio-while-using-webkitspeechrecognition-on-android-chrome
- **Rule for Task 05/07:** recognition is the priority. Start `MediaRecorder` first, then recognition. If the clip comes back empty/tiny (< 1 KB) or recording fails, save the entry **without audio** and show "audio clip not saved on this device". Never block confirmation on the clip. The ▶ button on the owner screen is hidden for entries without audio.
- **Update (8 Dec, Task 24):** when the server has an ElevenLabs key, Android does not run the browser's recogniser for a spend at all. It records one clip (`startClipCapture` in `src/lib/speech/stt.ts`), sends it to Scribe and keeps it with the entry. Without live results there is nothing to end the sentence, so `src/lib/speech/level.ts` watches the loudness and stops 1.8 s after the speaker does. The yes/no answer still uses the browser's recogniser. Checked with a made-up sound in a desktop browser that identified itself as Android, not on a real phone yet.

## 8. Optional AI provider: Amazon Bedrock (chosen)

- **Why:** Goutham already has AWS credits and Bedrock experience; one provider only.
- **Auth with a Bedrock API key:** Bedrock recognises the env var **`AWS_BEARER_TOKEN_BEDROCK`**, or the key can be sent as `Authorization: Bearer <key>`. API keys work for Bedrock Runtime actions, **including `Converse`** (not for bidirectional streaming or Agents). Source: https://docs.aws.amazon.com/bedrock/latest/userguide/api-keys-use.html
- **Call it with plain `fetch`, no AWS SDK.** `POST https://bedrock-runtime.${AWS_REGION}.amazonaws.com/model/${encodeURIComponent(modelId)}/converse` with headers `Content-Type: application/json` and `Authorization: Bearer ${process.env.AWS_BEARER_TOKEN_BEDROCK}`, body `{ "messages": [{ "role": "user", "content": [{ "text": "..." }] }], "system": [{ "text": "..." }], "inferenceConfig": { "maxTokens": 400, "temperature": 0 } }`. Reply text is at `output.message.content[0].text`. Same AWS source (cURL example). Reason: smaller image, no extra dependency.
  - FYI: the JS SDK `@aws-sdk/client-bedrock-runtime` (latest 3.1178.0) also supports bearer auth via `@aws-sdk/token-providers` `fromEnvSigningName({ signingName: "bedrock" })`, which only checks that the env var **exists**. Docker Compose sets declared-but-empty vars to `""`, which would count as "set". Our own code must treat an **empty string as "not set"**. Sources: https://cdn.jsdelivr.net/npm/@aws-sdk/client-bedrock-runtime/dist-cjs/runtimeConfig.js , https://cdn.jsdelivr.net/npm/@aws-sdk/token-providers/dist-cjs/index.js
- **Model:** **Amazon Nova Lite** through the APAC cross-region inference profile, called from **Mumbai `ap-south-1`**. AWS's regional table shows Nova Lite and Nova Micro as "Geo" (cross-region) supported from `ap-south-1`, not in-region; Nova 2 Lite is "Global" only. Default model ID: **`apac.amazon.nova-lite-v1:0`** (cheaper fallback: `apac.amazon.nova-micro-v1:0`). Source: https://docs.aws.amazon.com/bedrock/latest/userguide/models-region-compatibility.html . The exact profile ID string comes from the usual `apac.` naming; **Goutham should confirm it once** with `aws bedrock list-inference-profiles --region ap-south-1 --type-equals SYSTEM_DEFINED` (see https://docs.aws.amazon.com/bedrock/latest/userguide/inference-profiles-support.html). Cross-region means a request can be served from another APAC region; say so in the README.
- **Env vars (see `.env.example`):** `AI_PROVIDER` (`bedrock` or empty), `AWS_REGION` (default `ap-south-1`), `AWS_BEARER_TOKEN_BEDROCK`, `AI_MODEL_ID` (default `apac.amazon.nova-lite-v1:0`). AI mode is on only when `AI_PROVIDER=bedrock` **and** the token is a non-empty string.
- **Safety:** 5 s timeout; any error, timeout or schema failure → use the rule parser result silently and log one line. LLM output is validated against `seed/schema.json` (Ajv, draft 2020-12 build `ajv/dist/2020`) and cross-checked with the parser (amount mismatch → ask the driver).

## 9. Other builder gotchas

- **Money:** integer rupees in SQLite (`INTEGER`), never `REAL`. Indian grouping: `new Intl.NumberFormat('en-IN').format(150000)` → `1,50,000` (built into Node and browsers).
- **SQLite in route handlers:** open one connection per process (module-level singleton in `src/lib/db.ts`), `journal_mode = WAL`, path `${DATA_DIR ?? './data'}/gaadi-khata.sqlite`; create the folder if missing.
- **Vitest + native module:** tests run in the `node` environment (not jsdom). DB tests use `':memory:'` or a temp folder, never `./data`.
- **Client vs server code:** `src/lib/db.ts` must never be imported by a `'use client'` file (Turbopack will fail on `fs`). Keep browser-only code (speech, MediaRecorder) under `src/lib/speech/` and only import it from client components.
- **Windows line endings:** `.gitattributes` exists; keep shell scripts and the Dockerfile LF.
