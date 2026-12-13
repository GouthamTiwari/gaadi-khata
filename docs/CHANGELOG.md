# Changelog

One line per merged task.

- 2026-11-27 Task 01 repo setup: Next 16 + Tailwind 4 + Vitest 5 + ESLint 9 skeleton, shared types, /api/health with SQLite, bilingual home page. Review: APPROVED round 1.
- 2026-11-27 Task 03 domain + DB: SQLite schema, seed, repo queries, money helpers (52 tests). Review: APPROVED round 1.
- 2026-11-27 Task 02 Docker: multi-stage image, compose with named volume and healthcheck, starts with no .env. Review: APPROVED round 1.
- 2026-11-27 Task 05 driver screen + voice capture: mic, language chip, live transcript, typing fallback (53 tests). Review: APPROVED round 1.
- 2026-11-27 Task 09 owner screen: truck cards, ledger, flags with bilingual reasons, 5 s polling (137 tests). Review: FIXES round 1 (Hindi wording), APPROVED round 2.
- 2026-11-27 Task 04 rule parser: all 58 seed cases pass, soft fields 100%, 230 tests. Review: FIXES round 1 ('ke saath' as 60, native-script UPI), APPROVED round 2.
- 2026-11-27 Task 06 understand API + entry cards: parser always, optional Bedrock cross-check, AI key not set banner (407 tests). Review: FIXES round 1 (AI on unrecognised text), APPROVED round 2.
- 2026-11-29 Task 07 read-back + confirm: spoken read-back, haan/nahi or buttons, save with audio, owner sees it (478 tests). Review: FIXES round 1 (interim yes/no, stale review), APPROVED round 2.
- 2026-11-29 Task 10 evening summary + settle trip: spoken Hindi/Telugu summary, settlement maths, one-tap close with confirm (506 tests). Review: APPROVED round 1.
- 2026-11-29 Task 13 README: full judge-facing README with Mermaid architecture. Review: FIXES round 1 (Edge privacy, Safari, counterparty wording), APPROVED round 2.
- 2026-11-29 Task 08 clarify + error paths: dialogue state machine for every section 4 row, cancel-only PATCH (503 tests). Review: APPROVED round 1.
- 2026-11-29 Task 16 accounts + fleet: join code, PIN sign-in, session-scoped routes, demo accounts (548 tests). Review: orchestrator, APPROVED.
- 2026-11-29 Task 17 design system + i18n + sign-in: palette, UI kit, 10 languages, welcome/demo flow. Review: orchestrator, APPROVED.
- 2026-11-29 Task 19 voice: native-script speech in 10 languages, digit-by-digit plates, optional ElevenLabs with cache (593 tests). Review: orchestrator, APPROVED.
- 2026-11-29 Task 18 redesign: Apple-style driver and owner screens, fleet management, voice wired (605 tests). Review: orchestrator, APPROVED.
- 2026-11-30 Task 21 dashboards + truck names: informative driver and owner screens (646 tests). Review: orchestrator, APPROVED.
- 2026-11-30 Task 22 driver cash rules: only cash/UPI reduce driver cash, 'owner owes you' instead of negatives (660 tests). Review: orchestrator, APPROVED.
- 2026-12-08 Task 23 reports, map and a finished look: laptop layout, Reports, Map with driver consent, paper reminders, PIN reset, one live feed, sample history (690 tests). On branch finals/prep.
- 2026-12-08 Task 24 Android voice, asking the ledger, photos and WhatsApp: clip-only recording with ElevenLabs, tap entry after two misses, spoken answers by fixed rules, bill and delivery slip photos, trip account as a WhatsApp message (855 tests). Review: FIXES round 1, all fixed. On branch finals/prep.
- 2026-12-08 Task 25 corrections and voice: change a saved entry by voice within two minutes or from the list later, Eleven v4 with whole sentences, room for the bottom menu (943 tests). Review: FIXES round 1, all fixed. On branch finals/prep.
- 2026-12-10 Task 26 voice first on phones: one-word yes/no read by ElevenLabs on Android and iPhone, end of speech that ignores a TV, "cash or UPI?" when not said, payment and details of a saved entry changed by voice (1,031 tests). Review: FIXES round 1, both fixed. On branch finals/prep.
- 2026-12-11 Task 27 trip money: bhaada check by voice and form, the driver's bhatta and pay with "did you get it?", diesel savings reward, the owner's diesel check switch and margin, truck fixed costs (1,067 tests). Review: FIXES round 1 (6), all fixed; APPROVED round 2. On branch finals/prep.
- 2026-12-11 Task 28 tests, security and layout: /api/understand needs sign-in; every API route checked for sign-in, roles, other fleets and bad input; random-input tests; the driver's account line by line; Today, Reports, Fleet and the trip sheet without gaps (1,194 tests). Review: FIXES round 1 (3) and round 2 (1), all fixed. On branch finals/prep.
- 2026-12-11 Task 29 stronger sign-in and headers, the full expense card, amounts said in lakh: PIN lock that grows (1 min to 24 h) and survives a restart, cross-site writes refused, security headers, per-user limits on paid speech and AI, the expense card from the ledger and "To check" (1,212 tests).
- 2026-12-12 Telugu written tens (యాభై, ఇరవై...) no longer dropped, so "మూడు వందల యాభై" is ₹350, not ₹300 (1,222 tests).
- 2026-12-12 Cleanup: dead code and 27 unused labels removed, one error helper and one speaker button shared, test config warning gone (1,220 tests).
- 2026-12-12 Task 30 offline and once-only saves: every confirmed save waits in the phone's outbox until the server answers and is sent again by itself when the network is back; a one-time key means a retry is never saved twice; offline the phone understands the words itself (1,263 tests). main now carries the finals work.
- 2026-12-12 Task 31 voice language apart from the app language: Settings has App language and Voice language; listening, read-back and spoken answers use the voice language, the screen the app language; robustness pass on every page in three languages and two widths, long sentences no longer refused at save (1,280 tests).
- 2026-12-12 Two looks: "Night Drive" (the dark original) and "Bahi Khata" (cream ledger paper, bahi red, marigold mic, yellow number plates, stamped "saved"), switched in Settings, with Anek Devanagari and Telugu fonts and a contrast test; study material in docs/study (1,299 tests).
- 2026-12-13 Bills as one thing: a saved split bill can be corrected by voice ("nhi nhi it was 2000 and 750 cash and 1250 UPI"), in the read-back, or from the list, and is replaced or cancelled whole (all parts in one step on the server); corrections that name the new shares reach back 10 minutes so they work after reopening the app; the driver's recent list shows one row per bill; the tap screen splits a bill across Cash, UPI and Credit cards (1,444 tests).
- 2026-12-13 Fast tabs: every page reads the language cookie, so pages are rendered per request and a tab tap waited for the server (1 to 1.5 s on the live site). Tabs now load their pages ahead, a tapped tab lights up at once, a page opened in the last 30 s comes back instantly, and a spinner shows at once if a page is still on its way (1,447 tests).
- 2026-12-13 Airplane mode: speaking needs the internet, so with no network the mic now opens the tap screen at once (and an answer is tapped), with a banner saying what you save stays on the phone and goes by itself when the network is back; before, the mic just said "Network problem" (1,448 tests).
