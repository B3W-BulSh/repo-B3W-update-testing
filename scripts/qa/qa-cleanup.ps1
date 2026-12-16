<#
.SYNOPSIS
    Remove what scripts/qa/qa-pr.ps1 created for one run: its processes, temporary databases and worktrees.

.DESCRIPTION
    Reads state.json written by qa-pr.ps1 (in QA_OUT, default %TEMP%\gobox-qa\<Name>).
    Stops only the process trees that run started, drops only databases named GoBox_Test_<32 hex>,
    and deletes the copied appsettings.json before removing each temporary worktree.

.EXAMPLE
    ./scripts/qa/qa-cleanup.ps1 -Name pr262
#>
param([Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9-]{1,40}$')][string]$Name)
$out = $(if ($env:QA_OUT) { $env:QA_OUT } else { Join-Path ([IO.Path]::GetTempPath()) "gobox-qa\$Name" })
$stateFile = Join-Path $out 'state.json'
if (-not (Test-Path $stateFile)) { Write-Host "No QA state for $Name ($stateFile)."; exit 0 }
$state = Get-Content -Raw $stateFile | ConvertFrom-Json

foreach ($procId in @($state.pids)) {
    if ($procId -and (Get-Process -Id $procId -ErrorAction SilentlyContinue)) {
        taskkill /PID $procId /T /F 2>&1 | Out-Null
        Write-Host "stopped process tree $procId"
    }
}
foreach ($db in @($state.databases)) {
    if ($db -match '^GoBox_Test_[a-f0-9]{32}$') {
        sqlcmd -S $state.sqlServer -E -b -Q "IF DB_ID('$db') IS NOT NULL BEGIN ALTER DATABASE [$db] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$db]; END" | Out-Null
        Write-Host "dropped $db"
    }
}
Remove-Item (Join-Path $out 'media') -Recurse -Force -ErrorAction SilentlyContinue
foreach ($p in @($state.worktree, $state.devWorktree)) {
    if ($p -and (Test-Path $p)) {
        Remove-Item (Join-Path $p 'backend\SelfStorageSystem\appsettings.json') -Force -ErrorAction SilentlyContinue
        git -C $state.repo worktree remove --force $p 2>&1 | Out-Null
        Write-Host "removed worktree $p"
    }
}
Remove-Item $stateFile -Force
