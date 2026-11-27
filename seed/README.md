# Seed files

- `schema.json`: the exact shape of one parsed result (`entries`, `needs_clarification`, `clarification_reason`). Every entry from the parser or the optional AI must validate against `entries.items`.
- `parser_cases.jsonl`: 58 test cases for the understanding layer. Each line: `id`, `transcript`, `language`, `phenomena`, `intent`, `entries`, and where relevant `question_type`, `options`, `correction`, `target`.

## Intents
`expense` · `clarify` (with `question_type`: `missing_amount`, `two_amounts` + `options`, `personal_or_trip`, `missing_category`) · `correction` (with `correction.field` and `.value`) · `cancel` (with `target`) · `confirm_yes` · `confirm_no` · `no_expense` · `empty` (silence) · `unrecognised` (noise or no money talk).

## How the tests judge a case
- **Blocking fields (must match exactly, every case):** `intent`, number of entries, and per entry `category`, `amount_inr`, `quantity`, `unit`, `payment_mode`; plus `question_type`, `options` and `correction` when present.
- **Soft fields:** `place`, `vehicle`, `counterparty`. Compared case-insensitively; the suite reports the match rate and must reach **at least 80%** across all cases, but a single soft miss does not fail the build.

All names, places and vehicle numbers are illustrative.
