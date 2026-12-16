<#
.SYNOPSIS
    QA a pull request on its "dev merged in" state, in an isolated environment, and write a QA report to paste on the PR.

.DESCRIPTION
    Process and criteria: docs/qa/pr-quality-gate.md.
    The script never pushes, merges or changes the PR branch. Everything runs in a temporary worktree and
    temporary databases named GoBox_Test_<32 hex>:
      1. Take the PR head, merge origin/dev into the temporary worktree (--no-commit). Stop on conflicts.
      2. Pick the scope from the files the PR changes against dev (or -Scope All):
         - database/ : fresh install + second run; dev install + PR scripts on top (upgrade path).
         - backend/  : dotnet test, LiveSql included, Quarantine excluded.
         - frontend/ : npm ci, lint, test, build.
         - backend/ or frontend/ : run the backend and Vite on spare ports and run Playwright (chromium + api projects).
    The environment is removed at the end. With -KeepEnv it stays up for manual checks;
    remove it later with scripts/qa/qa-cleanup.ps1 -Name <Name>.

.EXAMPLE
    ./scripts/qa/qa-pr.ps1 -Pr 262
    ./scripts/qa/qa-pr.ps1 -Pr 262 -Scope All -KeepEnv
    ./scripts/qa/qa-pr.ps1 -Branch fix/some-branch

.NOTES
    Needs: git, .NET 8 SDK, Node 22.12+, SQL Server with Windows authentication and sqlcmd,
    a Playwright browser (npx playwright install chromium) or PW_CHROMIUM_PATH.
    Optional environment variables:
      QA_OUT            folder for the report and logs (default %TEMP%\gobox-qa\<Name>)
      QA_APPSETTINGS    appsettings.json for the backend (default: the main worktree's file if present,
                        else appsettings.example.json). The script copies it and never prints it.
      PW_CHROMIUM_PATH  a Chromium already on the machine.
    Uses only the @example.test accounts seeded in the temporary databases. Never point it at a team or production database.
#>
param(
    [int]$Pr,
    [string]$Branch,
    [string]$Name,
    [ValidateSet('Auto', 'All')][string]$Scope = 'Auto',
    [string]$SqlServer = '.',
    [int]$BackendPort = 51393,
    [int]$VitePort = 5181,
    [switch]$KeepEnv
)
$ErrorActionPreference = 'Continue'
if (-not $Pr -and -not $Branch) { throw 'Pass -Pr <number> or -Branch <name>.' }
if (-not $Name) { $Name = $(if ($Pr) { "pr$Pr" } else { ($Branch -replace '[^A-Za-z0-9]', '-') }) }
if ($Name -notmatch '^[A-Za-z0-9-]{1,40}$') { throw "Invalid -Name: $Name" }

$repo = (git -C $PSScriptRoot rev-parse --show-toplevel).Trim()
$mainWorktree = ((git -C $repo worktree list --porcelain | Select-Object -First 1) -replace '^worktree ', '').Trim()
$wt = Join-Path (Split-Path $repo -Parent) "qa-$Name-wt"
$devWt = Join-Path (Split-Path $repo -Parent) "qa-$Name-dev"
$out = $(if ($env:QA_OUT) { $env:QA_OUT } else { Join-Path ([IO.Path]::GetTempPath()) "gobox-qa\$Name" })
New-Item -ItemType Directory -Force $out | Out-Null
$report = Join-Path $out 'qa-report.md'
$stateFile = Join-Path $out 'state.json'
Remove-Item $report -ErrorAction SilentlyContinue
$failed = New-Object System.Collections.Generic.List[string]

function Write-Report([string]$line) { Add-Content -Encoding UTF8 -Path $report -Value $line; Write-Host $line }
function Add-Result([string]$step, [bool]$ok, [string]$detail) {
    if (-not $ok) { $failed.Add($step) }
    Write-Report ('| {0} | {1} | {2} |' -f $step, $(if ($ok) { 'pass' } else { '**FAIL**' }), $detail)
}
function New-TestDbName { 'GoBox_Test_' + [guid]::NewGuid().ToString('N') }
function Save-State { $script:state | ConvertTo-Json | Set-Content -Encoding UTF8 $stateFile }
function Test-PortFree([int]$port) { -not (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Invoke-Sync([string]$root, [string]$db, [switch]$Fresh) {
    $syncArgs = @{ SqlServer = $SqlServer; DatabaseName = $db }
    if ($Fresh) { $syncArgs.Fresh = $true }
    $o = & (Join-Path $root 'scripts\sync-team-db.ps1') @syncArgs *>&1 | Out-String
    $ok = $o -match 'test_accounts'
    if (-not $ok) { $o | Set-Content -Encoding UTF8 (Join-Path $out "sync-$db.log") }
    return $ok
}
function Get-Mark([bool]$ok) { $(if ($ok) { 'pass' } else { 'FAIL' }) }

# 1. PR head, then merge dev into it
Set-Location $repo
git fetch -q origin
if ($Pr) { git fetch -q origin "pull/$Pr/head"; $ref = (git rev-parse FETCH_HEAD).Trim() }
else { $ref = (git rev-parse "origin/$Branch").Trim() }
if (-not $ref) { throw 'Could not resolve the PR head commit.' }
$dev = (git rev-parse origin/dev).Trim()
$behind = (git rev-list --count "$ref..$dev").Trim()
foreach ($p in @($wt, $devWt)) { if (Test-Path $p) { git worktree remove --force $p 2>&1 | Out-Null } }
git worktree add --detach $wt $ref 2>&1 | Out-Null
$state = @{ name = $Name; repo = $repo; sqlServer = $SqlServer; worktree = $wt; devWorktree = $devWt; databases = @(); pids = @(); out = $out }
Save-State

Write-Report ('## QA report: {0}' -f $(if ($Pr) { "PR #$Pr" } else { $Branch }))
Write-Report ''
Write-Report ('- PR head `{0}`, dev `{1}`. The PR is {2} commit(s) behind dev; tested on the result of merging dev into the PR head.' -f $ref.Substring(0, 7), $dev.Substring(0, 7), $behind)
Set-Location $wt
git -c user.name=qa -c user.email=qa@example.test merge --no-commit --no-ff $dev 2>&1 | Out-Null
$conflicts = @(git diff --name-only --diff-filter=U)
$changed = @(git diff --name-only "$dev...$ref")
$areas = @{
    database = [bool]($changed | Where-Object { $_ -like 'database/*' -or $_ -eq 'scripts/sync-team-db.ps1' })
    backend  = [bool]($changed | Where-Object { $_ -like 'backend/*' })
    frontend = [bool]($changed | Where-Object { $_ -like 'frontend/*' })
}
if ($Scope -eq 'All') { $areas.database = $true; $areas.backend = $true; $areas.frontend = $true }
$scopeText = (@($areas.Keys | Where-Object { $areas[$_] } | Sort-Object)) -join ', '
Write-Report ('- Files changed by the PR: {0}. Scope ({1}): {2}.' -f $changed.Count, $Scope, $(if ($scopeText) { $scopeText } else { 'no database/, backend/ or frontend/ changes, nothing to build' }))
Write-Report ''
Write-Report '| Step | Result | Detail |'
Write-Report '|---|---|---|'
if ($conflicts.Count) {
    Add-Result 'Merge dev' $false ('conflicts: ' + ($conflicts -join ', '))
    Write-Report ''
    Write-Report 'Stopped: the author must merge dev into the PR branch and resolve the conflicts.'
    Set-Location $repo
    if (-not $KeepEnv) { & (Join-Path $PSScriptRoot 'qa-cleanup.ps1') -Name $Name | Out-Null }
    exit 1
}
Add-Result 'Merge dev' $true 'no conflicts'

$needApp = $areas.backend -or $areas.frontend

# 2. Database scripts: fresh install, second run, upgrade from dev
if ($areas.database) {
    $dbFresh = New-TestDbName; $state.databases += $dbFresh; Save-State
    $ok1 = Invoke-Sync $wt $dbFresh -Fresh
    $ok2 = $ok1 -and (Invoke-Sync $wt $dbFresh)
    Add-Result 'DB fresh install + second run' ($ok1 -and $ok2) ('-Fresh: {0}; second run: {1}' -f (Get-Mark $ok1), (Get-Mark $ok2))
    git -C $repo worktree add --detach $devWt $dev 2>&1 | Out-Null
    $dbUp = New-TestDbName; $state.databases += $dbUp; Save-State
    $ok3 = Invoke-Sync $devWt $dbUp -Fresh
    $ok4 = $ok3 -and (Invoke-Sync $wt $dbUp)
    Add-Result 'DB upgrade from dev' ($ok3 -and $ok4) ('dev -Fresh: {0}; PR scripts on top: {1}' -f (Get-Mark $ok3), (Get-Mark $ok4))
}

# 3. Test database + backend tests (LiveSql included)
if ($needApp) {
    $appSettings = $env:QA_APPSETTINGS
    if (-not $appSettings) {
        $mainSettings = Join-Path $mainWorktree 'backend\SelfStorageSystem\appsettings.json'
        $appSettings = $(if (Test-Path $mainSettings) { $mainSettings } else { Join-Path $wt 'backend\SelfStorageSystem\appsettings.example.json' })
    }
    Copy-Item $appSettings (Join-Path $wt 'backend\SelfStorageSystem\appsettings.json') -Force
    $db = New-TestDbName; $state.databases += $db; Save-State
    if (-not (Invoke-Sync $wt $db -Fresh)) { Add-Result 'Test database' $false "sync -Fresh failed, see $out" }
    $env:ConnectionStrings__DefaultConnection = "Server=$SqlServer;Database=$db;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=True"
}
if ($areas.backend) {
    Set-Location (Join-Path $wt 'backend')
    $t = dotnet test SelfStorageSystem.sln -nologo --filter 'Category!=Quarantine' 2>&1 | Out-String; $beOk = $LASTEXITCODE -eq 0
    $t | Set-Content -Encoding UTF8 (Join-Path $out 'backend-test.log')
    $lines = (@($t -split "`n" | Select-String -Pattern 'Passed!|Failed!' | ForEach-Object { $_.Line.Trim() })) -join '<br>'
    Add-Result 'Backend dotnet test (LiveSql included)' $beOk $(if ($lines) { $lines } else { 'see backend-test.log' })
}

# 4. Frontend lint, unit tests, build
if ($needApp) {
    Set-Location (Join-Path $wt 'frontend')
    npm ci --no-audit --no-fund 2>&1 | Out-File -Encoding UTF8 (Join-Path $out 'npm-ci.log')
}
if ($areas.frontend) {
    $lt = npm run lint 2>&1 | Out-String; $lintOk = $LASTEXITCODE -eq 0
    $lt | Set-Content -Encoding UTF8 (Join-Path $out 'frontend-lint.log')
    Add-Result 'Frontend lint' $lintOk $(if ($lintOk) { 'exit 0' } else { 'see frontend-lint.log' })
    $ft = npm test 2>&1 | Out-String; $testOk = $LASTEXITCODE -eq 0
    $ft | Set-Content -Encoding UTF8 (Join-Path $out 'frontend-test.log')
    $counts = (@($ft -split "`n" | Select-String -Pattern '^\S+ (tests|pass|fail) \d+' | ForEach-Object { $_.Line.Trim() -replace '^\S+ ', '' })) -join ', '
    Add-Result 'Frontend unit tests' $testOk $counts
    $bt = npm run build 2>&1 | Out-String; $buildOk = $LASTEXITCODE -eq 0
    $bt | Set-Content -Encoding UTF8 (Join-Path $out 'frontend-build.log')
    Add-Result 'Frontend build' $buildOk ''
}

# 5. Backend + Vite + Playwright (chromium and api projects)
if ($needApp) {
    if (-not (Test-PortFree $BackendPort) -or -not (Test-PortFree $VitePort)) {
        Add-Result 'E2E' $false "port $BackendPort or $VitePort is busy; pass -BackendPort/-VitePort"
    } else {
        $env:MediaSettings__WebRootPath = Join-Path $out 'media'
        New-Item -ItemType Directory -Force $env:MediaSettings__WebRootPath | Out-Null
        $env:ASPNETCORE_ENVIRONMENT = 'Development'; $env:ASPNETCORE_URLS = "http://localhost:$BackendPort"
        $be = Start-Process dotnet -ArgumentList 'run', '--no-launch-profile' -WorkingDirectory (Join-Path $wt 'backend\SelfStorageSystem') -PassThru -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $out 'backend.log') -RedirectStandardError (Join-Path $out 'backend.err')
        $env:VITE_API_URL = "http://localhost:$BackendPort/api"
        $fe = Start-Process cmd -ArgumentList '/c', "npx vite --port $VitePort --strictPort" -WorkingDirectory (Join-Path $wt 'frontend') -PassThru -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $out 'vite.log') -RedirectStandardError (Join-Path $out 'vite.err')
        $state.pids = @($be.Id, $fe.Id); Save-State
        $up = $false
        for ($i = 0; $i -lt 60 -and -not $up; $i++) {
            try { Invoke-WebRequest -UseBasicParsing "http://localhost:$BackendPort/health" -TimeoutSec 3 | Out-Null; $up = $true }
            catch { if ($_.Exception.Response) { $up = $true } else { Start-Sleep 3 } }
        }
        if (-not $up) { Add-Result 'E2E' $false 'backend did not start, see backend.err' }
        else {
            Set-Location (Join-Path $wt 'frontend')
            # No screenshots, video or trace: results come from the list reporter.
            Set-Content -Encoding ASCII playwright.qa.config.js 'import base from "./playwright.config.js"; export default { ...base, use: { ...base.use, screenshot: "off", video: "off", trace: "off" }, reporter: [["list"]] };'
            $env:E2E_BASE_URL = "http://localhost:$VitePort"; $env:E2E_API_URL = "http://localhost:$BackendPort/api"
            $e = npx playwright test -c playwright.qa.config.js 2>&1 | Out-String; $e2eOk = $LASTEXITCODE -eq 0
            $e | Set-Content -Encoding UTF8 (Join-Path $out 'e2e.log')
            $sum = (@($e -split "`n" | Select-String -Pattern '^\s+\d+ (passed|failed|flaky|skipped|did not run)' | ForEach-Object { $_.Line.Trim() })) -join ', '
            $fails = (@($e -split "`n" | Select-String -Pattern '^\s+\d+\) ' | ForEach-Object { $_.Line.Trim() } | Select-Object -First 10)) -join '<br>'
            Add-Result 'E2E Playwright (chromium + api)' $e2eOk ($sum + $(if ($fails) { "<br>$fails" } else { '' }))
            Remove-Item playwright.qa.config.js -ErrorAction SilentlyContinue
        }
    }
}

Write-Report ''
if ($failed.Count) { Write-Report ('**Result: FAIL** ({0}). Logs: {1}' -f ($failed -join ', '), $out) }
else { Write-Report '**Result: pass** for the automated steps. Manual checks and the UX review (PRs with the U flag) follow docs/qa/pr-quality-gate.md.' }
Set-Location $repo
if ($KeepEnv) { Write-Host "Environment kept: backend $BackendPort, vite $VitePort. Remove it with: scripts/qa/qa-cleanup.ps1 -Name $Name" }
else { & (Join-Path $PSScriptRoot 'qa-cleanup.ps1') -Name $Name | Out-Null }
Write-Host "Report: $report"
exit $(if ($failed.Count) { 1 } else { 0 })
