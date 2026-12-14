<#
.SYNOPSIS
  Bring a local GoBox SQL Server database to the same structure and demo data as the team (dev branch).

.DESCRIPTION
  Runs the scripts in database/ in a fixed order with sqlcmd. Every script after CleanInstall is
  idempotent, so the same command updates an existing database or finishes a fresh one.
  Each file is read as UTF-8 and passed to sqlcmd as UTF-8 (-f 65001), which avoids the
  broken Vietnamese names of #79. The database name in a script is replaced by -DatabaseName.
  Stops at the first failing script (sqlcmd -b); a failing script rolls back its own transaction.

  LOCAL / DEMO ONLY. Never run against staging or production: it inserts synthetic test accounts,
  demo prices (5,000 VND first payment for STD-S) and demo vouchers.

.EXAMPLE
  # Existing database: back it up first, then update structure and demo data.
  powershell -ExecutionPolicy Bypass -File scripts/sync-team-db.ps1 -Backup

.EXAMPLE
  # New database from scratch (refuses if it already exists).
  powershell -ExecutionPolicy Bypass -File scripts/sync-team-db.ps1 -Fresh
#>
param(
    [string]$SqlServer = 'localhost',
    [ValidatePattern('^[A-Za-z][A-Za-z0-9_]{0,100}$')][string]$DatabaseName = 'SelfStoragePRN222',
    [switch]$Fresh,
    [switch]$Backup
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
if (-not (Get-Command sqlcmd -ErrorAction SilentlyContinue)) { throw 'sqlcmd was not found. Install SQL Server command line tools.' }

function Invoke-SqlScript([string]$File, [switch]$NoDatabase) {
    $path = Join-Path $repo "database/$File"
    if (-not (Test-Path $path)) { throw "Missing script: database/$File" }
    $sql = [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8)
    if ($DatabaseName -ne 'SelfStoragePRN222') { $sql = $sql.Replace('SelfStoragePRN222', $DatabaseName) }
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ("gobox-sync-" + [guid]::NewGuid().ToString('N') + '.sql')
    [IO.File]::WriteAllText($tmp, $sql, (New-Object Text.UTF8Encoding $true))
    try {
        Write-Host "==> $File"
        $sqlArgs = @('-S', $SqlServer, '-E', '-I', '-b', '-f', '65001', '-i', $tmp)
        if (-not $NoDatabase) { $sqlArgs = @('-d', $DatabaseName) + $sqlArgs }
        & sqlcmd @sqlArgs
        if ($LASTEXITCODE -ne 0) { throw "$File failed (exit $LASTEXITCODE). Later scripts were not run." }
    } finally { Remove-Item $tmp -Force -ErrorAction SilentlyContinue }
}

$exists = (& sqlcmd -S $SqlServer -E -h -1 -W -Q "SET NOCOUNT ON; SELECT COUNT(*) FROM sys.databases WHERE name = N'$DatabaseName'").Trim()
if ($Fresh) {
    if ($exists -ne '0') { throw "$DatabaseName already exists. Run without -Fresh to update it, or rename/drop it yourself first." }
    Invoke-SqlScript 'SelfStoragePRN222_SQLServer_CleanInstall.sql' -NoDatabase
} elseif ($exists -eq '0') {
    throw "$DatabaseName does not exist. Run with -Fresh to create it."
} elseif ($Backup) {
    $stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
    Write-Host "==> Backup $DatabaseName (COPY_ONLY) to the instance default backup folder"
    & sqlcmd -S $SqlServer -E -b -Q "DECLARE @p nvarchar(400) = CAST(SERVERPROPERTY('InstanceDefaultBackupPath') AS nvarchar(400)) + N'\${DatabaseName}_before_sync_$stamp.bak'; BACKUP DATABASE [$DatabaseName] TO DISK = @p WITH COPY_ONLY, INIT, CHECKSUM; SELECT @p AS backup_file;"
    if ($LASTEXITCODE -ne 0) { throw 'Backup failed. Nothing was changed.' }
}

# Structure (idempotent migrations), in dependency order.
@(
    'Migration_Add_StorageUnitCustomFields_And_PricingConfig.sql',
    'Migration_Split_BusinessOperationsManager_Role.sql',
    'Migration_Booking_Goods_Declaration.sql',
    'Migration_Reservation_CheckIn_Assignment.sql',
    'Migration_Storage_Model_V2.sql',
    'Migration_Storage_Size_Code_Legacy.sql',
    'Migration_Booking_Terms.sql',
    'Migration_Booking_Contacts.sql',
    # Data repairs (#79, #186).
    'Fix_79_Unit_Type_Names.sql',
    'Fix_186_Invoice_Line_Unit_Names.sql',
    # Shared local/demo data: test accounts (password 1), V2 catalog and units, demo prices, vouchers.
    'Local_Test_Accounts.sql',
    'Local_Storage_Model_V2_Seed.sql',
    'Local_Demo_Pricing.sql',
    'Local_Customer_Vouchers.sql'
) | ForEach-Object { Invoke-SqlScript $_ }

Write-Host ''
Write-Host "Done. $DatabaseName matches the team structure and demo data."
& sqlcmd -S $SqlServer -E -d $DatabaseName -W -Q @"
SET NOCOUNT ON;
DECLARE @today date = CONVERT(date, SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time');
SELECT f.code AS facility, t.code AS unit_type, r.monthly_rate, r.deposit_amount, r.booking_fee,
       r.monthly_rate + r.deposit_amount + r.booking_fee AS first_payment_1_month
FROM core.facility_rates r JOIN core.facilities f ON f.id = r.facility_id JOIN core.unit_types t ON t.id = r.unit_type_id
WHERE t.is_bookable = 1 AND r.valid_from <= @today AND (r.valid_to IS NULL OR r.valid_to > @today)
ORDER BY f.code, t.code;
SELECT COUNT(*) AS test_accounts FROM core.users WHERE email LIKE N'%@example.test';
"@
