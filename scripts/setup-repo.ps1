# Run once inside the project folder (PowerShell):  powershell -ExecutionPolicy Bypass -File scripts\setup-repo.ps1
if (-not (Test-Path .git)) { git init -b main }
git config user.name  "Goutham Tiwari"
git config user.email "tiwgoutham@gmail.com"
git config core.hooksPath .githooks
Write-Host "Identity: $(git config user.name) <$(git config user.email)>"
Write-Host "Hooks:    $(git config core.hooksPath)"
Get-ChildItem Env: | Where-Object { $_.Name -match '^GIT_(AUTHOR|COMMITTER)_(NAME|EMAIL)$' -and $_.Value -notmatch 'Goutham Tiwari|tiwgoutham@gmail.com' } |
  ForEach-Object { Write-Warning "$($_.Name) overrides your git identity. Remove it." }
