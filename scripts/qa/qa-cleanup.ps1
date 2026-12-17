<#
.SYNOPSIS
    Remove what scripts/qa/qa-pr.ps1 created for one run: its processes, temporary databases and worktrees.

.DESCRIPTION
    Reads state.json written by qa-pr.ps1 (in QA_OUT, default %TEMP%\gobox-qa\<Name>).
    Stops only the process trees that run started (same id and same start time, so a reused id is left alone),
    drops only databases named GoBox_QA_<32 hex>, and removes only folders that git lists as worktrees of the
    repository (never the main one), after deleting the generated appsettings.json in them.

.EXAMPLE
    ./scripts/qa/qa-cleanup.ps1 -Name pr262
#>
param([Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9-]{1,40}$')][string]$Name)
$out = $(if ($env:QA_OUT) { $env:QA_OUT } else { Join-Path ([IO.Path]::GetTempPath()) "gobox-qa\$Name" })
$stateFile = Join-Path $out 'state.json'
if (-not (Test-Path $stateFile)) { Write-Host "No QA state for $Name ($stateFile)."; exit 0 }
$state = Get-Content -Raw $stateFile | ConvertFrom-Json

foreach ($p in @($state.processes)) {
    if (-not $p -or -not $p.id) { continue }
    $proc = Get-Process -Id $p.id -ErrorAction SilentlyContinue
    if ($proc -and $proc.StartTime.ToString('o') -eq $p.start) {
        taskkill /PID $p.id /T /F 2>&1 | Out-Null
        Write-Host "stopped process tree $($p.id)"
    } elseif ($proc) {
        Write-Host "left process $($p.id): it is not the one the QA run started"
    }
}
foreach ($db in @($state.databases)) {
    if ($db -match '^GoBox_QA_[a-f0-9]{32}$') {
        sqlcmd -S $state.sqlServer -E -b -Q "IF DB_ID('$db') IS NOT NULL BEGIN ALTER DATABASE [$db] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$db]; END" | Out-Null
        if ($LASTEXITCODE -eq 0) { Write-Host "dropped $db" } else { Write-Host "could not drop $db (sqlcmd exit $LASTEXITCODE)" }
    }
}
Remove-Item (Join-Path $out 'media') -Recurse -Force -ErrorAction SilentlyContinue
$registered = @(git -C $state.repo worktree list --porcelain | Where-Object { $_ -like 'worktree *' } |
    ForEach-Object { [IO.Path]::GetFullPath(($_ -replace '^worktree ', '')) })
foreach ($p in @($state.worktrees)) {
    if (-not $p) { continue }
    $full = [IO.Path]::GetFullPath($p)
    if ($registered.Count -and $full -ne $registered[0] -and $registered -contains $full) {
        Remove-Item (Join-Path $full 'backend\SelfStorageSystem\appsettings.json') -Force -ErrorAction SilentlyContinue
        git -C $state.repo worktree remove --force $full 2>&1 | Out-Null
        Write-Host "removed worktree $full"
    } elseif (Test-Path $full) {
        Write-Host "left $full`: not a QA worktree of $($state.repo)"
    }
}
Remove-Item $stateFile -Force
