<#
.SYNOPSIS
    QA a pull request on its "dev merged in" state, in an isolated environment, and write a QA report to paste on the PR.

.DESCRIPTION
    Process and criteria: docs/qa/pr-quality-gate.md.
    The script never pushes, merges or changes the PR branch. Everything runs in a temporary worktree and
    temporary databases named GoBox_QA_<32 hex> (not GoBox_Test_: LiveSql tests drop those after 30 minutes):
      1. Take the PR head, merge origin/dev into the temporary worktree (--no-commit). Stop on conflicts.
      -Scope Auto | All | Database | Backend | BackendDb | Api:
          Auto (default): pick from changed files vs dev.
          All           : database + backend + frontend + full E2E.
          Database      : database scripts only (fresh + second run + upgrade from dev).
          Backend       : backend dotnet test (LiveSql included) on a fresh temp DB; skips npm/Vite/Chromium.
          BackendDb     : Database + Backend; skips npm/Vite/Chromium.
          Api           : BackendDb + Playwright API smoke (--project=api); skips Vite/Chromium.
    The environment is removed at the end. With -KeepEnv it stays up for manual checks;
    remove it later with scripts/qa/qa-cleanup.ps1 -Name <Name>. A run left by an earlier call with the
    same -Name is removed first.
    Exit code: 0 all automated steps pass, 1 a step failed or dev does not merge, 2 the script itself stopped.

.EXAMPLE
    ./scripts/qa/qa-pr.ps1 -Pr 262
    ./scripts/qa/qa-pr.ps1 -Pr 262 -Scope All -KeepEnv
    ./scripts/qa/qa-pr.ps1 -Branch fix/some-branch

.NOTES
    Needs: git, .NET 8 SDK, Node 22.12+, SQL Server with Windows authentication and sqlcmd,
    a Playwright browser (npx playwright install chromium) or PW_CHROMIUM_PATH.
    Backend settings: appsettings.example.json of the PR, with new random JwtSettings:Secret and SePay ApiKey.
    Its mail settings are placeholders, so in Development the backend logs mail instead of sending it.
    Optional environment variables:
      QA_OUT            folder for the report and logs (default %TEMP%\gobox-qa\<Name>)
      QA_APPSETTINGS    your own appsettings.json instead of the example. Its mail and payment settings are
                        used as they are: never pass a file with real keys. The script copies it and never prints it.
      PW_CHROMIUM_PATH  a Chromium already on the machine.
    LiveSql tests always connect to Server=localhost (hard-coded in the tests), whatever -SqlServer says.
    Environment variables the run sets, and the current folder, are restored at the end.
    Uses only the @example.test accounts seeded in the temporary databases. Never point it at a team or production database.
#>
param(
    [int]$Pr,
    [string]$Branch,
    [string]$Name,
    [ValidateSet('Auto', 'All', 'Database', 'Backend', 'BackendDb', 'Api')][string]$Scope = 'Auto',
    [string]$SqlServer = '.',
    [int]$BackendPort = 51393,
    [int]$VitePort = 5181,
    [ValidateRange(1, 64)][int]$Workers = 4,
    [switch]$KeepEnv
)
$ErrorActionPreference = 'Continue'
if (-not $Pr -and -not $Branch) { throw 'Pass -Pr <number> or -Branch <name>.' }
if (-not $Name) {
    if ($Pr) { $Name = "pr$Pr" }
    else {
        $Name = $Branch -replace '[^A-Za-z0-9]', '-'
        if ($Name.Length -gt 40) {
            # Keep long branch names unique: 31 characters + '-' + 8 hex characters of the branch hash.
            $sha = New-Object Security.Cryptography.SHA1Managed
            $hash = -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Branch)) | ForEach-Object { $_.ToString('x2') })
            $Name = $Name.Substring(0, 31) + '-' + $hash.Substring(0, 8)
        }
    }
}
if ($Name -notmatch '^[A-Za-z0-9-]{1,40}$') { throw "Invalid -Name: $Name" }

$top = git -C $PSScriptRoot rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0 -or -not $top) { throw "Not inside a git repository: $PSScriptRoot" }
$repo = [IO.Path]::GetFullPath($top.Trim())
$parent = Split-Path $repo -Parent
$wt = [IO.Path]::GetFullPath((Join-Path $parent "qa-$Name-wt"))
$devWt = [IO.Path]::GetFullPath((Join-Path $parent "qa-$Name-dev"))
$out = $(if ($env:QA_OUT) { $env:QA_OUT } else { Join-Path ([IO.Path]::GetTempPath()) "gobox-qa\$Name" })
New-Item -ItemType Directory -Force $out | Out-Null
$report = Join-Path $out 'qa-report.md'
$stateFile = Join-Path $out 'state.json'
$failed = New-Object System.Collections.Generic.List[string]
$savedEnv = @{}

function Write-Report([string]$line) { Add-Content -Encoding UTF8 -Path $report -Value $line; Write-Host $line }
function Add-Result([string]$step, [bool]$ok, [string]$detail) {
    if (-not $ok) { $failed.Add($step) }
    Write-Report ('| {0} | {1} | {2} |' -f $step, $(if ($ok) { 'pass' } else { '**FAIL**' }), $detail)
}
function New-QaDbName { 'GoBox_QA_' + [guid]::NewGuid().ToString('N') }
function New-RandomKey {
    $bytes = New-Object byte[] 48
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    [Convert]::ToBase64String($bytes)
}
function Save-State { $script:state | ConvertTo-Json -Depth 4 | Set-Content -Encoding UTF8 $stateFile }
function Set-RunEnv([string]$key, [string]$value) {
    if (-not $script:savedEnv.ContainsKey($key)) { $script:savedEnv[$key] = [Environment]::GetEnvironmentVariable($key, 'Process') }
    [Environment]::SetEnvironmentVariable($key, $value, 'Process')
}
function Get-Worktrees {
    @(git -C $repo worktree list --porcelain | Where-Object { $_ -like 'worktree *' } |
        ForEach-Object { [IO.Path]::GetFullPath(($_ -replace '^worktree ', '')) })
}
function Add-Worktree([string]$path, [string]$commit) {
    # Never reuse a folder: remove an old QA worktree, refuse anything else.
    if (Test-Path $path) {
        if ((Get-Worktrees) -contains $path) { git -C $repo worktree remove --force $path 2>&1 | Out-Null }
        if (Test-Path $path) { throw "$path exists and is not a worktree of $repo. Remove it or pass another -Name." }
    }
    git -C $repo worktree add --detach $path $commit 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0 -or -not ((Get-Worktrees) -contains $path)) { throw "git worktree add failed for $path" }
}
function Format-Elapsed($sw) { '{0:N1}s' -f $sw.Elapsed.TotalSeconds }
function Test-PortFree([int]$port) { -not (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Wait-Http([string]$url, [int]$tries, $proc) {
    for ($i = 0; $i -lt $tries; $i++) {
        if ($proc -and $proc.HasExited) { return $false }
        try { Invoke-WebRequest -UseBasicParsing $url -TimeoutSec 3 | Out-Null; return $true }
        catch { if ($_.Exception.Response) { return $true } else { Start-Sleep 3 } }
    }
    return $false
}
# sync-team-db.ps1 stops with throw on errors: run it in a child PowerShell and read its exit code.
$psExe = (Get-Process -Id $PID).Path
if ([IO.Path]::GetFileNameWithoutExtension($psExe) -notin @('powershell', 'pwsh')) { $psExe = 'powershell.exe' }
function Invoke-Sync([string]$root, [string]$db, [switch]$Fresh) {
    $syncArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $root 'scripts\sync-team-db.ps1'), '-SqlServer', $SqlServer, '-DatabaseName', $db)
    if ($Fresh) { $syncArgs += '-Fresh' }
    $o = & $psExe @syncArgs 2>&1 | Out-String
    $ok = ($LASTEXITCODE -eq 0) -and ($o -match 'test_accounts')
    if (-not $ok) { $o | Set-Content -Encoding UTF8 (Join-Path $out "sync-$db.log") }
    return $ok
}
function Get-Mark([bool]$ok) { $(if ($ok) { 'pass' } else { 'FAIL' }) }

$exitCode = 2
Push-Location
try {
    if (Test-Path $stateFile) {
        Write-Host "Removing the earlier QA run '$Name' first."
        & (Join-Path $PSScriptRoot 'qa-cleanup.ps1') -Name $Name | Out-Null
    }
    Remove-Item $report -ErrorAction SilentlyContinue

    # 1. PR head, then merge dev into it
    git -C $repo fetch -q origin
    if ($LASTEXITCODE -ne 0) { throw 'git fetch origin failed.' }
    if ($Pr) {
        git -C $repo fetch -q origin "pull/$Pr/head"
        if ($LASTEXITCODE -ne 0) { throw "Cannot fetch PR #$Pr from origin." }
        $ref = git -C $repo rev-parse --verify --quiet 'FETCH_HEAD^{commit}'
    } else {
        $ref = git -C $repo rev-parse --verify --quiet "origin/${Branch}^{commit}"
    }
    if ($LASTEXITCODE -ne 0 -or -not $ref) { throw $(if ($Pr) { "Cannot resolve the head of PR #$Pr." } else { "Branch origin/$Branch does not exist." }) }
    $ref = $ref.Trim()
    $dev = git -C $repo rev-parse --verify --quiet 'origin/dev^{commit}'
    if ($LASTEXITCODE -ne 0 -or -not $dev) { throw 'Cannot resolve origin/dev.' }
    $dev = $dev.Trim()
    $behind = (git -C $repo rev-list --count "$ref..$dev").Trim()

    $state = @{ name = $Name; repo = $repo; sqlServer = $SqlServer; worktrees = @(); databases = @(); processes = @(); out = $out }
    Add-Worktree $wt $ref
    $state.worktrees += $wt; Save-State

    Write-Report ('## QA report: {0}' -f $(if ($Pr) { "PR #$Pr" } else { $Branch }))
    Write-Report ''
    Write-Report ('- PR head `{0}`, dev `{1}`. The PR is {2} commit(s) behind dev; tested on the result of merging dev into the PR head.' -f $ref.Substring(0, 7), $dev.Substring(0, 7), $behind)
    git -C $wt -c user.name=qa -c user.email=qa@example.test merge --no-commit --no-ff $dev 2>&1 | Out-Null
    $mergeExit = $LASTEXITCODE
    $conflicts = @(git -C $wt diff --name-only --diff-filter=U)
    if ($mergeExit -ne 0 -and -not $conflicts.Count) { throw "git merge of dev failed in $wt (exit $mergeExit)." }
    $changed = @(git -C $repo diff --name-only "$dev...$ref")
    $areas = @{
        database = [bool]($changed | Where-Object { $_ -like 'database/*' -or $_ -eq 'scripts/sync-team-db.ps1' })
        backend  = [bool]($changed | Where-Object { $_ -like 'backend/*' })
        frontend = [bool]($changed | Where-Object { $_ -like 'frontend/*' })
    }
    if ($Scope -eq 'All') { $areas.database = $true; $areas.backend = $true; $areas.frontend = $true }
    elseif ($Scope -eq 'Database') { $areas.database = $true; $areas.backend = $false; $areas.frontend = $false }
    elseif ($Scope -eq 'Backend') { $areas.database = $false; $areas.backend = $true; $areas.frontend = $false }
    elseif ($Scope -in @('BackendDb', 'Api')) { $areas.database = $true; $areas.backend = $true; $areas.frontend = $false }

    $needDbSetup       = $areas.backend -or $areas.frontend
    $runFrontendChecks = $areas.frontend -and ($Scope -in @('Auto', 'All'))
    $runE2eMode        = if ($Scope -eq 'Api') { 'api' } elseif ($Scope -in @('Auto', 'All') -and $needDbSetup) { 'all' } else { 'none' }
    $needNpm           = $runFrontendChecks -or ($runE2eMode -ne 'none')

    if (-not (Get-Command sqlcmd -ErrorAction SilentlyContinue)) {
        $sqlcmdDir = Get-ChildItem "${env:ProgramFiles}\Microsoft SQL Server" -Recurse -Filter sqlcmd.exe -ErrorAction SilentlyContinue |
            Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty DirectoryName
        if ($sqlcmdDir) { Set-RunEnv 'PATH' "$sqlcmdDir;$env:PATH" }
    }

    $scopeText = (@($areas.Keys | Where-Object { $areas[$_] } | Sort-Object)) -join ', '
    Write-Report ('- Files changed by the PR: {0}. Scope ({1}): {2}.' -f $changed.Count, $Scope, $(if ($scopeText) { $scopeText } else { 'no database/, backend/ or frontend/ changes, nothing to build' }))
    if ($needDbSetup) {
        Write-Report ('- Backend settings: {0}.' -f $(if ($env:QA_APPSETTINGS) { 'QA_APPSETTINGS (its mail and payment settings are live)' } else { 'appsettings.example.json with new random local keys; mail is logged, not sent' }))
    }
    Write-Report ''
    Write-Report '| Step | Result | Detail |'
    Write-Report '|---|---|---|'
    if ($conflicts.Count) {
        Add-Result 'Merge dev' $false ('conflicts: ' + ($conflicts -join ', '))
        Write-Report ''
        Write-Report 'Stopped: the author must merge dev into the PR branch and resolve the conflicts.'
        $exitCode = 1
        exit 1
    }
    Add-Result 'Merge dev' $true 'no conflicts'

    # 2. Database scripts: fresh install, second run, upgrade from dev
    $dbFresh = $null; $ok1 = $false; $ok2 = $false
    if ($areas.database) {
        $swDb = [Diagnostics.Stopwatch]::StartNew()
        $dbFresh = New-QaDbName; $state.databases += $dbFresh; Save-State
        $ok1 = Invoke-Sync $wt $dbFresh -Fresh
        $ok2 = $ok1 -and (Invoke-Sync $wt $dbFresh)
        Add-Result 'DB fresh install + second run' ($ok1 -and $ok2) ('-Fresh: {0}; second run: {1} ({2})' -f (Get-Mark $ok1), (Get-Mark $ok2), (Format-Elapsed $swDb))
        Add-Worktree $devWt $dev
        $state.worktrees += $devWt; Save-State
        $swUp = [Diagnostics.Stopwatch]::StartNew()
        $dbUp = New-QaDbName; $state.databases += $dbUp; Save-State
        $ok3 = Invoke-Sync $devWt $dbUp -Fresh
        $ok4 = $ok3 -and (Invoke-Sync $wt $dbUp)
        Add-Result 'DB upgrade from dev' ($ok3 -and $ok4) ('dev -Fresh: {0}; PR scripts on top: {1} ({2})' -f (Get-Mark $ok3), (Get-Mark $ok4), (Format-Elapsed $swUp))
    }

    # 3. Test database, backend settings, backend tests (LiveSql included)
    $dbOk = $false; $beOk = $false
    if ($needDbSetup) {
        if ($areas.database -and $dbFresh -and $ok1 -and $ok2) {
            $db = $dbFresh
            $dbOk = $true
        } else {
            $db = New-QaDbName; $state.databases += $db; Save-State
            $dbOk = Invoke-Sync $wt $db -Fresh
            if (-not $dbOk) { Add-Result 'Test database' $false "sync -Fresh failed, see $out" }
        }
        $connection = "Server=$SqlServer;Database=$db;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=True"
        $settingsPath = Join-Path $wt 'backend\SelfStorageSystem\appsettings.json'
        if ($env:QA_APPSETTINGS) { Copy-Item $env:QA_APPSETTINGS $settingsPath -Force }
        else {
            $config = Get-Content -Raw (Join-Path $wt 'backend\SelfStorageSystem\appsettings.example.json') | ConvertFrom-Json
            $config.ConnectionStrings.DefaultConnection = $connection
            $config.JwtSettings.Secret = New-RandomKey
            $config.PaymentSettings.SePay.ApiKey = New-RandomKey
            $config | ConvertTo-Json -Depth 8 | Set-Content -Encoding UTF8 $settingsPath
        }
        Set-RunEnv 'ConnectionStrings__DefaultConnection' $connection
    }
    if ($areas.backend) {
        $swBe = [Diagnostics.Stopwatch]::StartNew()
        Set-Location (Join-Path $wt 'backend')
        $t = dotnet test SelfStorageSystem.sln -nologo --filter 'Category!=Quarantine' 2>&1 | Out-String; $beOk = $LASTEXITCODE -eq 0
        $t | Set-Content -Encoding UTF8 (Join-Path $out 'backend-test.log')
        $lines = (@($t -split "`n" | Select-String -Pattern 'Passed!|Failed!' | ForEach-Object { $_.Line.Trim() })) -join '<br>'
        $beDetail = $(if ($lines) { "$lines ($(Format-Elapsed $swBe))" } else { "see backend-test.log ($(Format-Elapsed $swBe))" })
        Add-Result 'Backend dotnet test (LiveSql included)' $beOk $beDetail
    }

    # 4. Frontend lint, unit tests, build
    $npmOk = $false
    if ($needNpm) {
        Set-Location (Join-Path $wt 'frontend')
        npm ci --no-audit --no-fund 2>&1 | Out-File -Encoding UTF8 (Join-Path $out 'npm-ci.log')
        $npmOk = $LASTEXITCODE -eq 0
        if (-not $npmOk) { Add-Result 'npm ci' $false 'see npm-ci.log; frontend steps and E2E skipped' }
    }
    if ($runFrontendChecks -and $npmOk) {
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

    # 5. Backend + Playwright (all or api-only)
    if ($runE2eMode -ne 'none' -and $npmOk) {
        $needVite = $runE2eMode -eq 'all'
        if (-not $dbOk) { Add-Result 'E2E' $false 'skipped: no test database' }
        elseif (-not (Test-PortFree $BackendPort) -or ($needVite -and -not (Test-PortFree $VitePort))) {
            Add-Result 'E2E' $false "port $BackendPort or $VitePort is busy; pass -BackendPort/-VitePort"
        } else {
            Set-RunEnv 'MediaSettings__WebRootPath' (Join-Path $out 'media')
            New-Item -ItemType Directory -Force (Join-Path $out 'media') | Out-Null
            Set-RunEnv 'ASPNETCORE_ENVIRONMENT' 'Development'
            Set-RunEnv 'ASPNETCORE_URLS' "http://localhost:$BackendPort"
            $beArgs = @('run', '--no-launch-profile')
            if ($areas.backend -and $beOk) { $beArgs += '--no-build' }
            $be = Start-Process dotnet -ArgumentList $beArgs -WorkingDirectory (Join-Path $wt 'backend\SelfStorageSystem') -PassThru -WindowStyle Hidden `
                -RedirectStandardOutput (Join-Path $out 'backend.log') -RedirectStandardError (Join-Path $out 'backend.err')
            $state.processes += @{ id = $be.Id; start = $be.StartTime.ToString('o') }; Save-State
            $fe = $null
            if ($needVite) {
                # In dev mode the app calls /api on the Vite server, which proxies it to VITE_API_URL: no cross-origin calls.
                Set-RunEnv 'VITE_API_URL' "http://localhost:$BackendPort/api"
                $fe = Start-Process cmd -ArgumentList '/c', "npx vite --port $VitePort --strictPort" -WorkingDirectory (Join-Path $wt 'frontend') -PassThru -WindowStyle Hidden `
                    -RedirectStandardOutput (Join-Path $out 'vite.log') -RedirectStandardError (Join-Path $out 'vite.err')
                $state.processes += @{ id = $fe.Id; start = $fe.StartTime.ToString('o') }; Save-State
            }
            if (-not (Wait-Http "http://localhost:$BackendPort/health" 60 $be)) { Add-Result 'E2E' $false 'backend did not start, see backend.log and backend.err' }
            elseif ($needVite -and -not (Wait-Http "http://localhost:$VitePort/" 40 $fe)) { Add-Result 'E2E' $false 'Vite did not start, see vite.log and vite.err' }
            else {
                Set-Location (Join-Path $wt 'frontend')
                $swE2e = [Diagnostics.Stopwatch]::StartNew()
                if ($runE2eMode -eq 'api') {
                    Set-RunEnv 'E2E_API_URL' "http://localhost:$BackendPort/api"
                    $e = npx playwright test --project=api --reporter=list 2>&1 | Out-String; $e2eOk = $LASTEXITCODE -eq 0
                    $stepLabel = 'E2E Playwright (api only)'
                } else {
                    # Vite already runs: no second web server. No screenshots, video or trace: results come from the list reporter.
                    # A few workers only: on a cold Vite, one worker per two CPUs made different tests time out from run to run.
                    Set-Content -Encoding ASCII playwright.qa.config.js ('import base from "./playwright.config.js"; export default { ...base, workers: ' + $Workers + ', webServer: undefined, use: { ...base.use, screenshot: "off", video: "off", trace: "off" }, reporter: [["list"]] };')
                    Set-RunEnv 'E2E_BASE_URL' "http://localhost:$VitePort"
                    Set-RunEnv 'E2E_API_URL' "http://localhost:$BackendPort/api"
                    $e = npx playwright test -c playwright.qa.config.js 2>&1 | Out-String; $e2eOk = $LASTEXITCODE -eq 0
                    Remove-Item playwright.qa.config.js -ErrorAction SilentlyContinue
                    $stepLabel = "E2E Playwright (chromium + api, $Workers workers)"
                }
                $e | Set-Content -Encoding UTF8 (Join-Path $out 'e2e.log')
                $sum = (@($e -split "`n" | Select-String -Pattern '^\s+\d+ (passed|failed|flaky|skipped|did not run)' | ForEach-Object { $_.Line.Trim() })) -join ', '
                $fails = (@($e -split "`n" | Select-String -Pattern '^\s+\d+\) ' | ForEach-Object { $_.Line.Trim() } | Select-Object -First 10)) -join '<br>'
                Add-Result $stepLabel $e2eOk ("$sum ($(Format-Elapsed $swE2e))" + $(if ($fails) { "<br>$fails" } else { '' }))
            }
        }
    }

    Write-Report ''
    if ($failed.Count) { Write-Report ('**Result: FAIL** ({0}). Logs: {1}' -f ($failed -join ', '), $out) }
    else { Write-Report '**Result: pass** for the automated steps. Manual checks and the UX review (PRs with the U flag) follow docs/qa/pr-quality-gate.md.' }
    $exitCode = $(if ($failed.Count) { 1 } else { 0 })
} catch {
    Write-Report ''
    Write-Report ('**Result: ERROR**, the script stopped: {0}' -f $_.Exception.Message)
    $exitCode = 2
} finally {
    # Runs on exit inside try too: restore the caller's environment and folder, then clean up.
    Pop-Location
    if ($KeepEnv) {
        $kept = $(if ($state -and @($state.processes).Count) { "backend $BackendPort, vite $VitePort" } else { 'worktree and databases' })
        Write-Host "Environment kept ($kept). Remove it with: scripts/qa/qa-cleanup.ps1 -Name $Name"
    }
    else { & (Join-Path $PSScriptRoot 'qa-cleanup.ps1') -Name $Name | Out-Null }
    foreach ($key in @($savedEnv.Keys)) { [Environment]::SetEnvironmentVariable($key, $savedEnv[$key], 'Process') }
    Write-Host "Report: $report"
}
exit $exitCode
