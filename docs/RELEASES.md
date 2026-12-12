# Releases

Gaadi Khata has two versions. Each is a git tag, so either one can be checked out and run on its own:

```
git checkout v1.0.0     # the version submitted to the Scaler x Wispr Flow hackathon
git checkout v2.5.0     # the version for the finals on 13 Dec 2026 (v2.0.0 to v2.4.0 were its first parts)
docker compose up --build
```

Each task's full notes are in `docs/changelogs/<NN>-<name>.md`, and `docs/CHANGELOG.md` has one line per task. Every commit is one patch: `git show <commit>` shows exactly what it changed.

| Version | Tag | Branch | Date | Tests |
|---|---|---|---|---|
| Hackathon submission | `v1.0.0` | commit `3e8e3e4` (was `main` until 12 Dec) | 30 Nov 2026 | 660 |
| Finals, first part | `v2.0.0` | `finals/prep` | 10 Dec 2026 | 1,031 |
| Finals, trip money | `v2.1.0` | `finals/prep` | 11 Dec 2026 | 1,067 |
| Finals, tests and layout | `v2.2.0` | `finals/prep` | 11 Dec 2026 | 1,194 |
| Finals, offline saves | `v2.3.0` | `main` and `finals/prep` | 12 Dec 2026 | 1,263 |
| Finals, voice language | `v2.4.0` | `main` and `finals/prep` | 12 Dec 2026 | 1,280 |
| Finals | `v2.5.0` | `main` and `finals/prep` | 12 Dec 2026 | 1,299 |

## v2.5.0: finals, two looks (12 Dec 2026)

| Task | What it adds | Commit |
|---|---|---|
| 32 | Settings → Look: "Night Drive" (the dark original) and "Bahi Khata" (cream ledger paper, bahi red, marigold mic, yellow plates, stamped "saved" with a buzz, red flag ribbons); Anek Devanagari and Telugu; a WCAG contrast test; study material in `docs/study/` | `84efc5e`, `379fb48` |

## v2.4.0: finals, a separate voice language (12 Dec 2026)

| Task | What it adds | Commit |
|---|---|---|
| 31 | Settings → Voice language, apart from the app language: listen, read back and answer aloud in one language while the screen is in another; a robustness pass on every page in three languages and two widths; long sentences no longer refused at save | see `v2.4.0` |

## v2.3.0: finals, hardening and offline saves (12 Dec 2026)

`main` now carries the finals work (Scaler allowed updates before the finale); `v1.0.0` keeps the submitted version.

| Task | What it adds | Commit |
|---|---|---|
| 29 | PIN lock that grows and survives a restart, cross-site writes refused, security headers, per-user limits on paid speech and AI; the full expense card (amount, how paid, voice note, bill photo, why it was flagged); lakh amounts read out right | `621ac46` |
| fix | Telugu written tens no longer dropped ("మూడు వందల యాభై" is ₹350) | `9e3f1d3` |
| cleanup | Dead code and unused labels removed; one error helper and one speaker button | `965ee23` |
| 30 | Offline and once-only saves: the phone's outbox, a one-time key per save, the phone understanding the words itself when offline | see `v2.3.0` |

## v2.2.0: finals, tests, security and layout (11 Dec 2026)

| Task | What it adds | Commit |
|---|---|---|
| 28 | `/api/understand` needs sign-in (it could call a paid AI for anyone); a security test that finds every API route by itself; random-input tests; the driver's settled account line by line; Today, Reports, Fleet and the trip sheet laid out without gaps, in phone order for keyboards and screen readers | see `v2.2.0` |

## v2.1.0: finals, trip money (11 Dec 2026)

| Task | What it adds | Commit |
|---|---|---|
| 27 | Bhaada check ("faayda hoga?") by voice and form; the driver's bhatta and pay, read out, with "did you get it?"; the diesel savings reward; the owner's diesel check switch and margin with gentler wording; each truck's monthly fixed cost. Why it is built this way: `docs/WHY.md` | see `v2.1.0` |

## v2.0.0: finals (10 Dec 2026)

Built after the shortlist, for the finale at Scaler, Electronic City, Bengaluru. Everything in v1.0.0 still works, including starting with no keys.

| Task | What it adds | Commit |
|---|---|---|
| 23 | Laptop layout for the owner, Reports, a map of where each driver was last seen (only with the driver's consent), truck paper reminders, an owner resetting a driver's PIN, one live feed, sample history | `7ea7a8c`, `c39081a`, `c008b2a` |
| 24 | On Android, the clip is recorded and read by ElevenLabs; a tap screen after two misses; the owner asks the ledger by voice ("Ask your khata"); bill and delivery-slip photos; the trip account as a WhatsApp message | `c293f6c` |
| 25 | Changing a saved entry by voice within two minutes ("nahi nahi, 800 nahi 100 tha") or from the list later; Eleven v4 voices with whole sentences in ten languages; the owner's bottom menu no longer hides Sign out | `3899a76` |
| 26 | Voice first on phones: one-word "haan" and "yes" understood the first time; the mic stops by itself and ignores a TV; "cash or UPI?" when it was not said; the payment of a saved entry changed by voice ("that 1800 mechanic was UPI") | see `v2.0.0` |

## v1.0.0: hackathon submission (30 Nov 2026)

The version the judges received: repo, demo video and pitch deck.

- Driver speaks a spend in Hindi, Telugu, English or a mix; the rule parser reads it, the app reads it back, and nothing is saved without a yes (tasks 04 to 08).
- Owner screen with trucks, ledger and flags; evening summary and trip settlement (tasks 09, 10).
- Owner and driver accounts with a fleet join code, ten languages, the redesign, native-script voices and optional ElevenLabs (tasks 16 to 19).
- Dashboards with truck names; driver cash only goes down for what the driver pays (tasks 21, 22).
- Docker with no keys needed, README, deck and demo video (tasks 01, 02, 13).
