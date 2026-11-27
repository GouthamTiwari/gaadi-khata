# Submission checklist (one submission only, by Mon 30 Nov 2026, 11:59 pm IST)

## Code on GitHub
- [ ] Repo is **public**
- [ ] `docker-compose.yml` at the root; `docker compose up` starts the app
- [ ] Starts and shows the main screen **without any `.env` or keys**
- [ ] Optional key features show "key not set" instead of crashing
- [ ] Well over 300 lines of our own code (check: `git ls-files src | xargs wc -l`)
- [ ] Fresh-clone test done on a different machine or folder
- [ ] `bash .githooks/audit-authors.sh` prints OK (every commit by Goutham Tiwari, no co-author lines)
- [ ] README explains start, use, no-key mode and limits
- [ ] No secrets in history (`git log -p | grep -iE "AKIA|secret|token="` finds nothing)

## YouTube demo
- [ ] 3:00 or less (target 2:45)
- [ ] Public or unlisted; link opens in a private window
- [ ] Shows the product working: voice in, read-back, confirm, clarification, owner screen, summary

## Pitch deck PDF
- [ ] Text, not images, for every key point
- [ ] Problem and solution · who it's for and how many · what it depends on and what happens if costly or down · launch plan
- [ ] No [bracket] placeholders left
- [ ] Links to repo, video, live site

## Live link (optional bonus)
- [ ] HTTPS (browsers only allow the mic on HTTPS)
- [ ] Works in Chrome on a phone
- [ ] Stays up until at least 2 Dec

## Submit
- [ ] Submitted by Mon 6 pm IST (buffer before 11:59 pm)
