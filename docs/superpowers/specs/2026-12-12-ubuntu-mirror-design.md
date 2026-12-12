# Ubuntu mirror of the barber app — design

Date: 2026-12-12
Status: approved

## Goal

Have a working copy of this app on **ai-ubuntu-lp** (`guya@192.168.50.20`) under
`~/dev`, kept in step with the Windows PC copy, including the files git does not carry.

## Decisions

- **Sync model:** manual git push/pull, same as the other `~/dev` repos. No timers, no live sync.
- **Untracked files:** copied once now, then on demand by a script run on the PC.
- **Ubuntu role:** working copy only. Nothing runs as a service.

## 1. Initial setup

- Clone `https://github.com/Guyeche/Romki-Barber-App-V2.git` to `~/dev/romki-barber-app`
  on ai-ubuntu-lp. Auth uses the `gh` login already on that host (account Guyeche).
- Push the local-only branch `feature/whatsapp-broadcast` to `origin` so Ubuntu can check it out.
  `claude/adoring-taussig-94b360` is a worktree leftover and is not pushed.
- On Ubuntu run `npx -y npm@11 ci` (Linux-native `node_modules`; the Windows one is never copied).
  Ubuntu's npm 10.9 rejects this lockfile; npm 11 (as on the PC) accepts it.
- `barberlaki-landing-lux/` was an unused April 2026 prototype whose GitHub repo no longer
  existed; it was deleted on 2026-12-12 instead of synced.

## 2. Local-file sync: `scripts/sync-local.ps1`

Usage, always from the PC repo root:

```powershell
.\scripts\sync-local.ps1 push   # PC -> Ubuntu
.\scripts\sync-local.ps1 pull   # Ubuntu -> PC
```

- Transport: Windows built-in `tar` piped through `ssh`, using key
  `C:\Users\GuyAvitan\.ssh\homelab_ed25519`. No new tools on either machine.
- Paths synced (only those that exist on the source side):
  `.env`, `photos/`, `.claude/skills/`, `.claude/.agents/`,
  `.claude/skills-lock.json`.
- Never synced: `node_modules/`, `.next/`, `tsconfig.tsbuildinfo`, `.claude/worktrees/`,
  `.claude/settings.local.json` (machine-specific).
- Runs only on the PC: Ubuntu cannot SSH into Windows.
- Known limit: deletions do not propagate. A file removed on one side stays on the other
  until removed there by hand.
- Error handling: the script stops with a non-zero exit if `ssh` or `tar` fails, so a
  half-finished copy is reported rather than silent.
- Secrets (`.env`) travel only over SSH on the LAN; they are never committed.

## 3. Daily workflow

| Changed | Action |
|---|---|
| Code (tracked files) | commit + `git push` on the machine you edited; `git pull` on the other |
| `.env`, photos, skills | `.\scripts\sync-local.ps1 push` or `pull` on the PC |
| `package-lock.json` after a pull | `npm ci` (PC) / `npx -y npm@11 ci` (Ubuntu: npm 10 rejects the lockfile) |

A short "Ubuntu copy" section in `README.md` documents this table.

## 4. Verification

- On Ubuntu: `git -C ~/dev/romki-barber-app status --short` shows no modified tracked files on
  `main` (only the same `??` untracked entries the PC shows).
- File counts of each synced path match between PC and Ubuntu.
- `npm run build` succeeds on Ubuntu.

## Out of scope

Auto-pull timers, live sync (Syncthing), running the site as a LAN service.
