# Submission checklist (one submission only, by Mon 30 Nov 2026, 11:59 pm IST)

## Code on GitHub
- [x] Repo is **public**
- [x] `docker-compose.yml` at the root; `docker compose up` starts the app
- [x] Starts and shows the main screen **without any `.env` or keys**
- [x] Optional key features show "key not set" instead of crashing
- [x] Well over 300 lines of our own code (check: `git ls-files src | xargs wc -l`)
- [x] Fresh-clone test done on a different machine or folder
- [x] `bash .githooks/audit-authors.sh` prints OK (every commit by Goutham Tiwari, no co-author lines)
- [x] README explains start, use, no-key mode and limits
- [x] No secrets in history (`git log -p | grep -iE "AKIA|secret|token="` finds nothing)

## YouTube demo
- [x] 3:00 or less (target 2:45)
- [ ] Public or unlisted; link opens in a private window
- [x] Shows the product working: voice in, read-back, confirm, clarification, owner screen, summary

## Pitch deck PDF
- [x] Text, not images, for every key point
- [x] Problem and solution · who it's for and how many · what it depends on and what happens if costly or down · launch plan
- [x] No [bracket] placeholders left
- [x] Links to repo, video, live site

## Live link (optional bonus)
- [x] HTTPS (browsers only allow the mic on HTTPS)
- [ ] Works in Chrome on a phone
- [ ] Stays up until at least 2 Dec

## Submit
- [ ] Submitted by Mon 6 pm IST (buffer before 11:59 pm)
