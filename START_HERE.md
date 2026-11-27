# Start here

## Before you paste (10 minutes)
1. Create a GitHub repo named **`gaadi-khata`** (keep it private while building; make it public before submitting).
2. Make an empty folder, e.g. `C:\Users\gouth\Projects\gaadi-khata`, and copy the **whole kit** into it, including the hidden `.claude` and `.githooks` folders, `.gitignore` and `.gitattributes`.
3. Make sure **Docker Desktop** is running and **Chrome** is installed (the voice features need Chrome or Edge).
4. Open a terminal in the folder, run `claude`, and paste the prompt below (or dictate it with Wispr Flow).

---

## The prompt

We are building **Gaadi Khata** for the Build for Bharat hackathon (Scaler × Wispr Flow), theme "Livelihoods and small business". The deadline is **Monday 30 November 2026 at 11:59 pm IST**, one submission only, and I want to submit by **Monday 6 pm**.

Gaadi Khata turns truck drivers' voice notes into the fleet owner's ledger. A driver holds one button and speaks a spend in Hindi, Telugu or Hinglish; the app turns it into entries, reads them back in his language, saves only after he confirms, and asks back by voice when anything is unclear. The owner sees live balances, plays the original voice note for any entry, gets flags for padded diesel or double tolls, hears a spoken evening summary, and settles a trip in one tap.

Read these files fully before doing anything, and follow them strictly:
- `CLAUDE.md`: the rules, including **Rule 0: every commit and file is authored by Goutham Tiwari only, never any Co-Authored-By, Claude-Session, "Generated with" or AI attribution**, the model roles (Fable 5.2 checks the spec and reviews, Opus builds) and the worktree-per-builder workflow with changelogs and reviews.
- `PROJECT_CONTEXT.md`: the hackathon rules, users, the one core voice flow, what happens when things go wrong, the no-key architecture, demo mode and the definition of done.
- `docs/TASKS.md`: the day-by-day task plan.
- `seed/README.md` and `seed/parser_cases.jsonl`: the 58 test cases the parser must pass.
- `docs/SUBMISSION_CHECKLIST.md`, `docs/DEMO_SCRIPT.md`, `docs/PITCH_DECK.md`: what we hand in at the end.

The most important hackathon rules: the repo must be public with a `docker-compose.yml`; `docker compose up` must start the app and show the main screen **with no keys and no `.env`**; optional key features show "key not set"; at least 300 lines of our own code. So the core flow must work with the browser's built-in speech recognition and text-to-speech and our own rule parser, with any AI model only as an optional improvement.

**Step 1: Git.** Run `bash scripts/setup-repo.sh` (or the PowerShell version), explain in one line what it does, and make the first commit with only the kit files. Show me `git log --format=fuller` so I can see author and committer are Goutham Tiwari with no co-author. Connect the remote `github.com/GouthamTiwari/gaadi-khata` and run `bash .githooks/audit-authors.sh` before the first push.

**Step 2: Spec check.** Run the `spec-writer` agent (20-minute time-box): verify current versions and browser speech support, choose the optional AI provider, and finalise `docs/TASKS.md`. Summarise in plain English and wait for my "go".

**Step 3: Build.** After I say go, run the tasks in order with the loop in `CLAUDE.md`: a builder in its own worktree per task, a changelog, your check of changelog against diff and authorship, the reviewer's APPROVED or FIXES, then squash-merge and push. Run tasks marked ∥ in parallel. Today's goal is tasks 01 to 05: by tonight I want to hold the mic in Chrome, speak, and see the transcript and the parser's result.

After every 3 merged tasks, tell me in three lines what works now, what is next, and one thing to learn. If anything threatens the deadline, tell me immediately and propose what to cut. Talk to me in English only.
