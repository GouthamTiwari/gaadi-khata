#!/bin/sh
# Run once inside the project folder (Git Bash):  bash scripts/setup-repo.sh
# Sets the only allowed identity and turns on the authorship hooks.
set -e
[ -d .git ] || git init -b main
git config user.name  "Goutham Tiwari"
git config user.email "tiwgoutham@gmail.com"
git config core.hooksPath .githooks
chmod +x .githooks/* 2>/dev/null || true
echo "Identity: $(git config user.name) <$(git config user.email)>"
echo "Hooks:    $(git config core.hooksPath)"
if env | grep -E '^GIT_(AUTHOR|COMMITTER)_(NAME|EMAIL)=' | grep -vE 'Goutham Tiwari|tiwgoutham@gmail.com'; then
  echo "WARNING: the variables above override your git identity. Unset them." >&2
fi
