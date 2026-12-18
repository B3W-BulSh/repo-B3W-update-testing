<#
.SYNOPSIS
  Rebuild the GoBox_Demo database for a demo: fresh install, operational seed, optional demo mailboxes.

.DESCRIPTION
  LOCAL / DEMO ONLY. Run it on the demo morning: the operational seed dates everything from the day it
  runs (check-in today, contract ending in 4 days, overdue cases).

  1. If GoBox_Demo exists and -DropExisting is given, drops it. The name is fixed, so GoBox is never touched.
  2. Runs scripts/sync-team-db.ps1 -DatabaseName GoBox_Demo -Fresh -SeedOperationalFlows.
  3. If the mailbox file exists (default database/private/demo-mailboxes.psd1, git-ignored), runs
     database/Local_Demo_Mailboxes.sql so four seeded demo accounts use those mailboxes.
     Without the file, the @example.test accounts stay as they are.

  Stop the API first: dropping the database closes every connection to it.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/build-demo-db.ps1 -DropExisting
#>
param(
    [string]$SqlServer = 'localhost',
    [switch]$DropExisting,
    [string]$MailboxFile
)

$ErrorActionPreference = 'Stop'
$db = 'GoBox_Demo'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (-not $MailboxFile) { $MailboxFile = Join-Path $root 'database\private\demo-mailboxes.psd1' }

# Read and check the mailbox file before touching the database, so a typo never costs the old GoBox_Demo.
$vars = @()
if (Test-Path -LiteralPath $MailboxFile) {
    $box = Import-PowerShellDataFile -LiteralPath $MailboxFile
    foreach ($key in 'CustomerEmail', 'StaffHcmEmail', 'ManagerHcmEmail', 'BomEmail') {
        $value = [string]$box[$key]
        # Plain addresses only: the value goes into a SQL string literal.
        if ($value -notmatch '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$') {
            throw "$key in $MailboxFile is missing or is not a plain email address. Nothing was changed."
        }
        $vars += "$key=$value"
    }
}

$exists = (& sqlcmd -S $SqlServer -E -h -1 -W -Q "SET NOCOUNT ON; SELECT COUNT(*) FROM sys.databases WHERE name = N'$db'").Trim()
if ($LASTEXITCODE -ne 0) { throw "Cannot reach SQL Server '$SqlServer'." }
if ($exists -ne '0') {
    if (-not $DropExisting) { throw "$db already exists. Stop the API, then rerun with -DropExisting to rebuild it." }
    Write-Host "==> Drop $db"
    & sqlcmd -S $SqlServer -E -b -Q "ALTER DATABASE [$db] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$db];"
    if ($LASTEXITCODE -ne 0) { throw "Could not drop $db." }
}

Write-Host "==> Build $db with the operational demo seed"
& powershell -ExecutionPolicy Bypass -File (Join-Path $root 'scripts\sync-team-db.ps1') -SqlServer $SqlServer -DatabaseName $db -Fresh -SeedOperationalFlows
if ($LASTEXITCODE -ne 0) { throw 'sync-team-db.ps1 failed.' }

if ($vars) {
    Write-Host "==> Map four demo accounts to the mailboxes in $MailboxFile"
    & sqlcmd -S $SqlServer -E -d $db -b -I -W -i (Join-Path $root 'database\Local_Demo_Mailboxes.sql') -v $vars
    if ($LASTEXITCODE -ne 0) { throw 'Mapping the demo mailboxes failed.' }
} else {
    Write-Host "==> No mailbox file at ${MailboxFile}, so the @example.test demo accounts are kept."
}

Write-Host ''
Write-Host "Done. Start the API on $db from the repo root:"
Write-Host '  $env:ConnectionStrings__DefaultConnection = "Server=localhost;Database=GoBox_Demo;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=True"'
Write-Host '  dotnet run --project backend/SelfStorageSystem --launch-profile http'
