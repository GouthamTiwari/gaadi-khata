# Task 28: tests for the whole app, a security fix, and a cleaner layout
Agent: builder (Opus) | Branch: finals/prep | Date: 2026-12-11
## What changed
- **Security:** `/api/understand` answered anyone, signed in or not. With an AI key set, a stranger could make the owner pay for AI calls. It now needs a signed-in user, like every other route.
- `tests/security.test.ts` (new): finds every API route by itself, so a route added later is checked too:
  - signed out → 401, except signing in, the health check and which features are on;
  - the wrong role → 403;
  - another fleet's trip, truck, driver, entry, voice note or photo → never shown or changed;
  - junk bodies, odd ids (`../../etc/passwd`, `1;DROP TABLE trips`, huge numbers) and odd query strings → never a server error;
  - no PIN hash, file path or key in any answer;
  - SQL only ever splices our own constants.
- `tests/robustness.test.ts` (new): 3,000 random sentences (Hindi, Telugu, English, other scripts, emoji, huge and broken numbers, control characters) through the spend parser, the question readers and the bhaada reader; 400 random conversations of 30 steps; thousands of random bhaada and reward sums. Nothing may throw, and money is always whole rupees.
- **Driver's settled trip** (`DriverPay.tsx`, `overview.ts`): the account line by line: spent by you (+), advance you took (−), bhatta (+), diesel reward (+). "You get ₹17,530" now shows how it is made. A reward that was paid stays shown even if today's checks could not work it out again (`repo.ts`). Between trips, "No trip started" sits under the card instead of floating in the middle.
- **Keyboard and screen-reader order** match the phone screen: Today and Fleet are written in phone order, and the laptop places the cards with grid rows and columns instead of reordering them.
- **Today (owner):** one grid with no holes. On a laptop, attention and a taller week chart are on the left, the day (account, spent today, recent activity) on the right, ending at the same line, and every truck full width below. On a phone: attention, the week, the trucks, then the day.
- **Reports:** two columns that stack on their own, so a tall card on one side no longer leaves a gap on the other. The phone keeps the same reading order.
- **Fleet:** drivers moved under trucks, so the laptop's left column is no longer half empty.
- **Trip sheet:** the money summary is full width with two sides: what the trip made, and the driver's account ending in what is due.
- **Trip money rules / truck cost forms:** the hint sits under the row, so the Save button lines up with its box.
## How to verify
- `npm run check` → all tests pass.
- Signed out: `POST /api/understand` → 401.
- Owner on a laptop (1366 px): Today, Reports and Fleet have no empty gap between cards; the trip sheet's summary fills its width. On a phone (375 px) the order reads attention → week → trucks → the day, and Tab follows the same order.
- Driver Raju after a settlement: the account lines add up to "You get".
## Tests
- New: `security.test.ts` (117), `robustness.test.ts` (7), and "the driver's account adds up" in `trip-money.test.ts`. Changed: `understand.test.ts` signs in.
## Out of scope / follow-ups
- The welcome page asks "am I signed in?" and gets a 401 when you aren't, which shows as a red line in the browser console. It is harmless.
- Bhaada and bhatta maths wait for the research report (`gaadi-khata-research-prompt-3.md`).
## Review log
- Round 1 (a fresh reviewer): FIXES, 3 findings, all fixed: the cross-fleet test for voice notes and photos passed for the wrong reason (the entry had none), so it now uses real files and also checks that each call works for the rightful owner; the SQL check now counts queries passed in a variable against a named list; on a phone, Tab went through the day column before the trucks shown above it.
- Round 2 (the same reviewer): FIXES, 1 finding, fixed: with many trucks, the laptop Fleet page could open a gap between the join code and the rules (the grid's first row now fits the join card).
