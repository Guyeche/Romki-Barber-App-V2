# Copies the files git doesn't carry between this PC and ai-ubuntu-lp.
#   .\scripts\sync-local.ps1 push   # PC -> Ubuntu
#   .\scripts\sync-local.ps1 pull   # Ubuntu -> PC
# ponytail: deletions don't propagate; remove stale files on the other side by hand.
param([Parameter(Mandatory)][ValidateSet('push', 'pull')][string]$Direction)
$ErrorActionPreference = 'Stop'

$ssh    = "ssh -i $env:USERPROFILE\.ssh\homelab_ed25519 guya@192.168.50.20"
$remote = '~/dev/romki-barber-app'
$paths  = '.env', 'photos', '.claude/skills', '.claude/.agents', '.claude/skills-lock.json'

Set-Location (Split-Path $PSScriptRoot)

# cmd /c: PowerShell 5.1 pipes between native exes corrupt binary data.
if ($Direction -eq 'push') {
    $list = ($paths | Where-Object { Test-Path $_ }) -join ' '
    cmd /c "tar -cf - $list | $ssh `"tar --warning=no-unknown-keyword -xf - -C $remote`""
} else {
    cmd /c "$ssh `"cd $remote && ls -d $paths 2>/dev/null | tar -cf - -T -`" | tar -xf - -C ."
}
if ($LASTEXITCODE) { throw "sync-local $Direction failed (exit $LASTEXITCODE)" }
Write-Host "sync-local $Direction done"
