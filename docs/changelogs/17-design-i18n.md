# Task 17: Design system, ten-language i18n, welcome and sign-in UI
Agent: builder (Opus) | Branch: task/17-design-i18n | Date: 2026-11-29

## What changed
- `src/app/globals.css`: palette tokens (`--gk-*`) exposed as Tailwind 4 `@theme` colours, Apple type scale (34/22/17/15/13), radii, soft shadow, spring easing, sheet/fade/pulse/spin animations, Apple system font stack with Noto / Nirmala UI fallbacks per script and Nastaliq for Urdu, focus ring, everything off under `prefers-reduced-motion`. Dark palette applies only to pages that render `<Screen>` (`:root:has(.gk-screen)`), so the old `/driver` and `/owner` screens keep working, light, until Task 18.
- `src/app/layout.tsx`: `<html lang dir>` from the `gk_lang` cookie (Urdu → `rtl`), `LangProvider` around the app, localized title.
- `src/lib/langs.ts`: `dirFor()`.
- `src/lib/i18n/`: `t(key, lang, vars?)` with English fallback, `useLang()` (`LangProvider`: cookie → localStorage → default; `adoptLang` applies a signed-in account's language only when this device has not picked one, so a judge who picks English and taps "Driver Raju" stays in English). Dictionaries for hi, bn, mr, te, ta, gu, ur, kn, ml, en: welcome/auth/settings plus everything Task 18 needs (balance, mic states, confirm, saved/discarded, 10 categories, 7 payment modes, flags, tabs, ledger, fleet, trips, settle, empty states, voice errors, AI/voice key not set).
- `src/components/ui/`: Button/ButtonLink, Card, Sheet (frosted `<dialog>`), ListGroup/ListRow, SegmentedControl, TextField/FieldError, PinField (4 boxes over one real input; native-script digits accepted), Chip, StatusPill (icon + text), NavBar (large title), TabBar, Icon (inline SVG, RTL-mirrored chevrons), EmptyState, Spinner, Screen, LanguageList; `index.ts` barrel; `account-checks.ts` (username / PIN / join-code checks, API error → message key); `api.ts` (fetch wrapper that never throws).
- `src/app/page.tsx` + `src/app/(auth)/Welcome.tsx`: `/` checks `GET /api/me` → `/owner` or `/driver`; otherwise language picker (10 native names) → home with "Try the demo" (Owner Ramesh, Driver Raju, Driver Suresh → `POST /api/auth/demo`), Sign in, Create a fleet (shows the new join code), Join a fleet. 401/404/offline show a calm message.
- `src/app/settings/page.tsx`: account row, language picker (`PATCH /api/me`, note if it fails), sign out. Contract §5 lists `/settings` under Task 18; built here because the task brief asked for it. Task 18 may restyle it.

## How to verify
- `npm run dev`, open `/` at 360 px → language list → pick اردو → page flips right-to-left, chevrons mirror, PIN boxes stay left-to-right.
- Sign in with a 2-digit PIN → "enter all 4 digits" error with icon. With Task 16 merged: tap "Driver Raju" → `/driver`.
- `/settings` without a session → "not signed in" with a Sign in button.

## Tests
- Added `tests/ui-i18n.test.ts` (every language has every key, no empty strings, same placeholders, all categories/payment modes covered, t() fallback, RTL) and `tests/ui-forms.test.ts` (username, PIN, join code, form checks, API error mapping, PIN sanitising).
- `npm test`: 17 files, 530 passed. Lint, typecheck and `npm run build` clean. Checked on port 3017 at 360 px (Hindi picker, Urdu home, sign-in form, settings); `/api/me` was 404 there (Task 16 not merged) and the screens handled it.

## Out of scope / follow-ups
- The demo / sign-in / sign-up round trip is untested end to end until Task 16's routes are merged; error codes mapped from Task 16's branch (`wrong_pin`, `locked`, `username_taken`, `bad_join_code`, `driver_removed`).
- Translations I am least sure of (worth a native speaker's look): Kannada and Malayalam technical words (PIN, parser, key), Urdu spelling of loan words, Tamil "advance" and "loading", and Bengali/Marathi "on credit". English loan words drivers actually use (UPI, FASTag, PIN, AI) are kept.
- Driver/owner screens still use the v1 look; Task 18 moves them onto these components.

## Review log
- Round 1: APPROVED (orchestrator review; reviewer agent skipped at Goutham's request to save tokens).
