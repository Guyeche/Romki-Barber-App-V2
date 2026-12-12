# Ubuntu Mirror Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working copy of this repo on ai-ubuntu-lp at `~/dev/romki-barber-app`, kept in step with the PC via git plus a PC-side script for untracked files.

**Architecture:** Code moves through GitHub (`git push` / `git pull`). Untracked files (`.env`, photos, landing folder, `.claude` skills) move through `scripts/sync-local.ps1`, which pipes `tar` through `ssh` in either direction. The script always runs on the PC.

**Tech Stack:** Windows PowerShell 5.1, Windows built-in `tar.exe` (bsdtar) and `ssh.exe`, GNU tar on Ubuntu 24.04, git, Node 22 / npm.

**Spec:** `docs/superpowers/specs/2026-12-12-ubuntu-mirror-design.md`

## Global Constraints

- Host: `guya@192.168.50.20`, key `C:\Users\GuyAvitan\.ssh\homelab_ed25519`.
- Remote path: `~/dev/romki-barber-app`.
- Repo URL: `https://github.com/Guyeche/Romki-Barber-App-V2.git` (Ubuntu auth = existing `gh` login).
- Synced paths, exactly: `.env`, `photos`, `barberlaki-landing-lux`, `.claude/skills`, `.claude/.agents`, `.claude/skills-lock.json`.
- Never sync: `node_modules`, `.next`, `tsconfig.tsbuildinfo`, `.claude/worktrees`, `.claude/settings.local.json`.
- `.env` must never be committed or echoed; it travels only over SSH.
- Windows PowerShell 5.1 pipes between native exes are NOT binary-safe — the tar|ssh pipe must run inside `cmd /c`.

---

### Task 1: Clone the repo on Ubuntu and install deps

**Files:** none in the repo (remote setup only).

**Interfaces:**
- Produces: `~/dev/romki-barber-app` on ai-ubuntu-lp, git checkout of `main` with `node_modules` installed. Task 2 extracts into this directory.

- [ ] **Step 1: Confirm the target does not exist yet**

Run:
```powershell
ssh -i C:\Users\GuyAvitan\.ssh\homelab_ed25519 guya@192.168.50.20 "test -e ~/dev/romki-barber-app && echo EXISTS || echo FREE"
```
Expected: `FREE`. If `EXISTS`, stop and ask the user.

- [ ] **Step 2: Push the local-only feature branch**

Run:
```powershell
git push -u origin feature/whatsapp-broadcast
```
Expected: `* [new branch] feature/whatsapp-broadcast -> feature/whatsapp-broadcast`.

- [ ] **Step 3: Clone and install on Ubuntu**

Run (takes a few minutes; run in background if needed):
```powershell
ssh -i C:\Users\GuyAvitan\.ssh\homelab_ed25519 guya@192.168.50.20 "git clone https://github.com/Guyeche/Romki-Barber-App-V2.git ~/dev/romki-barber-app && cd ~/dev/romki-barber-app && npm ci --no-audit --no-fund"
```
Expected: clone succeeds, `npm ci` ends with `added N packages`.

- [ ] **Step 4: Verify branches are visible**

Run:
```powershell
ssh -i C:\Users\GuyAvitan\.ssh\homelab_ed25519 guya@192.168.50.20 "git -C ~/dev/romki-barber-app branch -a"
```
Expected: `* main` and `remotes/origin/feature/whatsapp-broadcast` listed.

No commit (nothing changed in the repo).

---

### Task 2: `scripts/sync-local.ps1` + README section

**Files:**
- Create: `scripts/sync-local.ps1`
- Modify: `README.md` (append an "Ubuntu copy" section at the end)

**Interfaces:**
- Consumes: `~/dev/romki-barber-app` from Task 1.
- Produces: `.\scripts\sync-local.ps1 push|pull`, run from anywhere (it `cd`s to the repo root). Throws on non-zero exit.

- [ ] **Step 1: Write the script**

`scripts/sync-local.ps1`:
```powershell
# Copies the files git doesn't carry between this PC and ai-ubuntu-lp.
#   .\scripts\sync-local.ps1 push   # PC -> Ubuntu
#   .\scripts\sync-local.ps1 pull   # Ubuntu -> PC
# ponytail: deletions don't propagate; remove stale files on the other side by hand.
param([Parameter(Mandatory)][ValidateSet('push', 'pull')][string]$Direction)
$ErrorActionPreference = 'Stop'

$ssh    = "ssh -i $env:USERPROFILE\.ssh\homelab_ed25519 guya@192.168.50.20"
$remote = '~/dev/romki-barber-app'
$paths  = '.env', 'photos', 'barberlaki-landing-lux', '.claude/skills', '.claude/.agents', '.claude/skills-lock.json'

Set-Location (Split-Path $PSScriptRoot)

# cmd /c: PowerShell 5.1 pipes between native exes corrupt binary data.
if ($Direction -eq 'push') {
    $list = ($paths | Where-Object { Test-Path $_ }) -join ' '
    cmd /c "tar -cf - $list | $ssh `"tar -xf - -C $remote`""
} else {
    cmd /c "$ssh `"cd $remote && ls -d $paths 2>/dev/null | tar -cf - -T -`" | tar -xf - -C ."
}
if ($LASTEXITCODE) { throw "sync-local $Direction failed (exit $LASTEXITCODE)" }
Write-Host "sync-local $Direction done"
```

- [ ] **Step 2: Run push**

Run: `.\scripts\sync-local.ps1 push`
Expected: `sync-local push done`, no error.

- [ ] **Step 3: Verify counts match (this is the test)**

Run:
```powershell
$paths = '.env','photos','barberlaki-landing-lux','.claude/skills','.claude/.agents','.claude/skills-lock.json'
$local = ($paths | Where-Object { Test-Path $_ } | ForEach-Object { if ((Get-Item $_ -Force).PSIsContainer) { Get-ChildItem $_ -Recurse -File -Force } else { Get-Item $_ -Force } }).Count
$remote = ssh -i C:\Users\GuyAvitan\.ssh\homelab_ed25519 guya@192.168.50.20 "cd ~/dev/romki-barber-app && find $($paths -join ' ') -type f 2>/dev/null | wc -l"
"local=$local remote=$remote"
```
Expected: `local` equals `remote`. Also verify a binary survived intact:
```powershell
$f = (Get-ChildItem photos -File | Select-Object -First 1).Name
(Get-FileHash "photos\$f" -Algorithm SHA256).Hash.ToLower()
ssh -i C:\Users\GuyAvitan\.ssh\homelab_ed25519 guya@192.168.50.20 "sha256sum ~/dev/romki-barber-app/photos/'$f'"
```
Expected: same hash.

- [ ] **Step 4: Verify pull is a no-op round trip**

Run: `.\scripts\sync-local.ps1 pull` then `git status --short`
Expected: `sync-local pull done`; `git status` shows only the same `??` entries as before (no tracked changes).

- [ ] **Step 5: Append README section**

Append to `README.md`:
```markdown
## Ubuntu copy (ai-ubuntu-lp)

A working copy lives at `~/dev/romki-barber-app` on ai-ubuntu-lp.

| Changed | Do |
|---|---|
| Code | commit + `git push` where you edited, `git pull` on the other machine |
| `.env`, `photos/`, `barberlaki-landing-lux/`, `.claude` skills | on the PC: `.\scripts\sync-local.ps1 push` (PC → Ubuntu) or `pull` (Ubuntu → PC) |
| `package-lock.json` after a pull | `npm ci` on that machine |

Deletions are not synced by the script — remove stale files on the other side by hand.
```

- [ ] **Step 6: Commit and push**

```powershell
git add scripts/sync-local.ps1 README.md
git commit -m "feat: sync-local script and docs for the Ubuntu copy"
git push origin main
```
Note: pushing `main` may trigger a hosting deploy; the change is docs + a script, no app code.

---

### Task 3: Pull on Ubuntu and verify the build

**Files:** none.

**Interfaces:**
- Consumes: Task 2's pushed commit and synced `.env`.

- [ ] **Step 1: Pull on Ubuntu**

Run:
```powershell
ssh -i C:\Users\GuyAvitan\.ssh\homelab_ed25519 guya@192.168.50.20 "cd ~/dev/romki-barber-app && git pull --ff-only && git status --short"
```
Expected: fast-forward to the Task 2 commit; status shows only `??` untracked entries (`barberlaki-landing-lux/`, `.claude/...`), no `M`.

- [ ] **Step 2: Build**

Run (a few minutes):
```powershell
ssh -i C:\Users\GuyAvitan\.ssh\homelab_ed25519 guya@192.168.50.20 "cd ~/dev/romki-barber-app && npm run build 2>&1 | tail -25"
```
Expected: Next.js build completes with the route table and no `Error`. No commit.
