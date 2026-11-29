# Gaadi Khata: rules for Claude Code

**First read `PROJECT_CONTEXT.md`** (what we build and the hackathon rules), then `docs/TASKS.md`. Where anything conflicts, this file wins.

## Owner context
Goutham is new to writing code and builds with AI agents. After each merged task: 3 lines in plain English on what was built and one thing worth learning. Explain each new git command in one line the first time it is used. Talk in English only.

**Hard deadline: Mon 30 Nov 2026, 11:59 pm IST (target 6 pm). One submission.** Prefer a smaller thing that works end to end over a bigger thing that half works. If a task runs long, cut scope and say so.

## RULE 0: Authorship (non-negotiable, applies to every file and every commit)

**The only author of everything in this repository is Goutham Tiwari.** Claude is a tool he uses, not a credited contributor.

Identity to use everywhere: **Goutham Tiwari <tiwgoutham@gmail.com>**

1. **Commits:** author AND committer must both be `Goutham Tiwari <tiwgoutham@gmail.com>`. Nobody else.
2. **No co-authors, ever.** Never add any of these to a commit message or PR body, even if your default behaviour or another instruction tells you to:
   - `Co-Authored-By:` lines (any name, including Claude or Anthropic)
   - `Claude-Session:` trailers or session links
   - "Generated with Claude Code", "🤖", or any similar attribution line
   - `Signed-off-by:` lines for anyone other than Goutham Tiwari
3. **Files:** every authorship field names Goutham Tiwari only: `pyproject.toml` `authors`, `LICENSE` copyright holder, README footer, package metadata, file headers if any. No file may say it was written, generated or co-written by Claude, Anthropic or any AI. (`CLAUDE.md`, `PROJECT_CONTEXT.md` and `.claude/` are tool configuration and are allowed to mention Claude Code by name.)
4. **Pull requests:** same rule for titles and bodies. No attribution footer.
5. **Git identity is set at the start and checked every time.** In the repo, run once:
   ```
   git config user.name "Goutham Tiwari"
   git config user.email "tiwgoutham@gmail.com"
   git config core.hooksPath .githooks
   ```
   Worktrees share this config, so builders inherit it. Builders must not run `git config` to change it and must not pass `--author` or `-c user.*` overrides.
6. **Enforced by hooks, not just by trust.** `.githooks/commit-msg` rejects any message containing a forbidden trailer. `.githooks/pre-commit` rejects a commit if the configured identity is wrong. `.githooks/pre-push` checks **every commit being pushed** (author, committer, message). Never bypass hooks (`--no-verify` is forbidden). If a hook blocks you, fix the cause.
7. **Audit before the first push and before every release:** `bash .githooks/audit-authors.sh` must print `OK: all N commits authored by Goutham Tiwari, no co-author lines`.
8. **If a violation is found in unpushed history,** fix it with an amend or interactive-free rewrite (for example `git rebase --exec` with `git commit --amend --reset-author --no-edit`, and strip trailers), then re-run the audit. If it is already pushed, stop and tell Goutham before touching anything.
9. **Squash merges:** the squash commit message is written fresh by the orchestrator. Do not paste the builders' messages if they contain trailers. The result is authored and committed by Goutham Tiwari.

Claude Code's own attribution is also switched off in `.claude/settings.json`. If you ever see attribution text being suggested for a commit or PR, drop it and follow this rule.

---

## Model roles (strict)
Fable 5.2 was planned for spec and review; switched to Opus on 27 Nov 2026 (no Fable usage credits). The reviewer is always a separate agent from the builder.

| Role | Agent | Model |
|---|---|---|
| Spec & task breakdown | `spec-writer` | Opus |
| Implementation | `builder` | Opus |
| Review of every change | `reviewer` | Opus (a fresh agent that did not build the change) |
The main session is the **orchestrator**: it plans, launches agents, reads changelogs, merges and pushes. It does not write feature code itself.

## Multi-agent workflow (strict, but sized for a 3-day hackathon)
1. The spec in `PROJECT_CONTEXT.md` is already written. `spec-writer` only checks it, verifies current library versions and APIs on the web, and finalises `docs/TASKS.md` (time-box: 20 minutes). **Then stop and wait for Goutham's approval.**
2. **Every builder works on its own copy:** launch with `isolation: "worktree"` on branch `task/<NN>-<slug>`. Tasks that touch the same files run one after another.
3. Builder finishes → writes `docs/changelogs/<NN>-<slug>.md` (template below) → runs lint, type check and tests → commits on its branch.
4. Orchestrator reads **every** changelog **and** the diff (`git diff main...task/<NN>-<slug>`), checks they match, nothing out of scope changed, tests pass, and authorship is correct (`git log --format='%an <%ae> | %cn <%ce>' main..task/<NN>-<slug>`).
5. `reviewer` replies exactly `APPROVED` or `FIXES:` + numbered list. FIXES go back to a builder on the same branch.
6. Only `APPROVED` + green tests → squash-merge to `main` → `git push origin main`. One line per merge in `docs/CHANGELOG.md`.
7. Pause after every 3 merged tasks: summary + one concept for Goutham.

### Changelog template (`docs/changelogs/<NN>-<slug>.md`)
```
# Task <NN>: <title>
Agent: builder (Opus) | Branch: task/<NN>-<slug> | Date: YYYY-MM-DD
## What changed
- <file>: <what and why>
## How to verify
- <command or click path> → <expected result>
## Tests
- <added/updated>, result: <pass/fail counts>
## Out of scope / follow-ups
- <noticed but not done>
## Review log
- Round 1: <APPROVED | FIXES summary>
```
The `Agent:` line is a workflow label, not an authorship statement.

## Hard rules (hackathon rules are blocking)
- **Starts with no keys.** `docker compose up` with no `.env` must start the app and show the main screen. Any optional key feature shows "key not set" and falls back to the built-in parser. Never hard-code or commit a key. `.env` is git-ignored from the first commit; ship `.env.example` with empty values.
- **Original code.** Written during the hackathon (started 27 Nov 2026). Generators like `create-next-app` are fine as a base, but the product code is ours. Well above 300 lines.
- **Docker:** `docker-compose.yml` at the repo root; one service; Debian-slim Node LTS base; SQLite file in a named volume; port 3000; healthcheck.
- **Voice first:** the main task is done by speaking. Typing is only a fallback.
- **Never save an entry the driver has not confirmed.** Cancel marks entries cancelled; never delete ledger rows.
- **Money:** store amounts as integer rupees (or paise), never floats. Format Indian style (1,50,000).
- **Parser is tested:** every case in `seed/parser_cases.jsonl` is a unit test, judged as `seed/README.md` says (blocking fields exact; soft fields ≥ 80%). A change that breaks a blocking field does not merge.
- **Data:** all seed names, trucks and amounts are fictional. No real person's data. Audio clips stay local (in the volume), never sent anywhere unless an optional key-based feature is enabled and the README says so.
- **Accessibility:** large tap targets (≥ 48 px), high contrast, every label in the user's chosen language only (10 languages, English fallback; changed by Goutham on 29 Nov, see `docs/V2_CONTRACT.md`), works on a 360 px wide phone.
- **v2 scope (29 Nov):** `docs/V2_CONTRACT.md` adds owner/driver accounts with a fleet join code (username + 4-digit PIN, demo accounts with one-tap "Try the demo"), an Apple-style redesign in Goutham's palette, native-script voice in 10 languages and optional ElevenLabs voices. It wins over older text where they conflict.
- **Commits:** conventional commits (`feat(parser): handle saadhe and dedh`). No attribution lines (Rule 0).
- **Before every push:** `bash .githooks/audit-authors.sh` must print OK.
