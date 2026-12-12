# Task 29: stronger sign-in and headers, the full expense card, amounts said in lakh
Agent: builder (Opus) | Branch: finals/prep | Date: 2026-12-11
## What changed
- Chip focus ring no longer cut into half-moons inside scrolling rows or rounded lists (`globals.css`).
- Amounts of a lakh or more are spoken right in every language and on both voices: "one lakh thirty-one thousand" in English, "1 लाख 31 हजार" style in the others (`speakable.ts`, now also used by the phone's own voice in `tts.ts`).
- Expense detail card (`EntryDetail.tsx`, `GET /api/owner/entries/[id]`): amount, category, truck, driver, time, payment, litres, place, what the driver said with his voice, the bill photo, why it is flagged, map and trip sheet links. Opens from the ledger and from "To check".
- Sign-in lock (`lockout.ts`, table `login_guard`): every 5 wrong PINs lock the username for 1 min, 15 min, 1 h, then 24 h; every 20 wrong PINs from one address lock the address; kept in the database, so a restart does not reset it.
- `src/proxy.ts` refuses writes sent by other websites; security headers on every page (CSP, no framing, nosniff, permissions for mic/camera/location only for the app, HSTS on HTTPS); no X-Powered-By.
- Per-user limits on speech, the AI check and owner questions (429); JSON bodies over 64 KB refused.
## Tests
- New `tests/hardening.test.ts`; a phone-voice amount test in `tts.test.ts`. 1,212 passing.
## Out of scope / follow-ups
- Not yet reviewed by a fresh reviewer, and not checked in the browser (CSP on the live pages, the detail sheet).
- Scripts still need 'unsafe-inline' (Next.js inline scripts); a nonce-based CSP would remove it.
## Review log
- Not reviewed by a separate agent. Checked in the browser on 12 Dec: the security headers do not block map tiles, the expense card or sign-in.
