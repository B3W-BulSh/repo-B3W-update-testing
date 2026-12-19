<#
.SYNOPSIS
  Bring a local GoBox SQL Server database to the same structure and demo data as the team (dev branch).

.DESCRIPTION
  Runs the scripts in database/ in a fixed order with sqlcmd. Incremental sync refuses legacy
  inventory. Use reset-team-demo.ps1 to replace stale local demo databases.
  Each file is read as UTF-8 and passed to sqlcmd as UTF-8 (on Windows via `-f 65001`; on Linux/macOS
  go-sqlcmd reads UTF-8 natively without `-f`), which avoids the broken Vietnamese names of #79.
  The database name in a script is replaced by -DatabaseName.
  Defaults to Windows authentication (`-E`). Pass `-SqlUser` and `-SqlPassword` (and optionally
  `-TrustServerCertificate`, auto-enabled on Linux) to use SQL authentication.
  Stops at the first failing script (sqlcmd -b). Completed scripts remain committed.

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
    [ValidatePattern('^[A-Za-z][A-Za-z0-9_]{0,100}$')][string]$DatabaseName = 'GoBox',
    [string]$SqlUser,
    [string]$SqlPassword,
    [switch]$TrustServerCertificate,
    [switch]$Fresh,
    [switch]$Backup,
    [switch]$SeedOperationalFlows
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
if (-not (Get-Command sqlcmd -ErrorAction SilentlyContinue)) { throw 'sqlcmd was not found. Install SQL Server command line tools.' }

function Get-SqlCmdAuthArgs {
    $argsList = @('-S', $SqlServer)
    if ($SqlUser) {
        if (-not $SqlPassword) { throw 'Pass -SqlPassword when -SqlUser is specified.' }
        $argsList += @('-U', $SqlUser, '-P', $SqlPassword)
    } else {
        $argsList += '-E'
    }
    if ($TrustServerCertificate -or $IsLinux) { $argsList += '-C' }
    return $argsList
}

function Invoke-SqlScript([string]$File, [switch]$NoDatabase) {
    $path = Join-Path $repo "database/$File"
    if (-not (Test-Path $path)) { throw "Missing script: database/$File" }
    $sql = [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8)
    # Match database references only. Keep GoBox labels, descriptions and data unchanged.
    $sql = $sql.Replace('[GoBox]', "[$DatabaseName]").Replace("'GoBox'", "'$DatabaseName'")
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ("gobox-sync-" + [guid]::NewGuid().ToString('N') + '.sql')
    [IO.File]::WriteAllText($tmp, $sql, (New-Object Text.UTF8Encoding $true))
    try {
        Write-Host "==> $File"
        $codepageArgs = $(if ($IsLinux -or $IsMacOS) { @() } else { @('-f', '65001') })
        $sqlArgs = (Get-SqlCmdAuthArgs) + @('-I', '-b') + $codepageArgs + @('-i', $tmp)
        if (-not $NoDatabase) { $sqlArgs = @('-d', $DatabaseName) + $sqlArgs }
        & sqlcmd @sqlArgs
        if ($LASTEXITCODE -ne 0) { throw "$File failed (exit $LASTEXITCODE). Later scripts were not run." }
    } finally { Remove-Item $tmp -Force -ErrorAction SilentlyContinue }
}

$authArgs = Get-SqlCmdAuthArgs
$exists = (& sqlcmd @authArgs -h -1 -W -Q "SET NOCOUNT ON; SELECT COUNT(*) FROM sys.databases WHERE name = N'$DatabaseName'").Trim()
if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect SQL Server.' }
if ($Fresh) {
    if ($exists -ne '0') { throw "$DatabaseName already exists. Run without -Fresh to update it, or rename/drop it yourself first." }
    Invoke-SqlScript 'GoBox_SQLServer_CleanInstall.sql' -NoDatabase
} elseif ($exists -eq '0') {
    throw "$DatabaseName does not exist. Run with -Fresh to create it."
} elseif ($Backup) {
    $stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
    Write-Host "==> Backup $DatabaseName (COPY_ONLY) to the instance default backup folder"
    & sqlcmd @authArgs -b -Q "DECLARE @p nvarchar(400) = CAST(SERVERPROPERTY('InstanceDefaultBackupPath') AS nvarchar(400)) + N'\${DatabaseName}_before_sync_$stamp.bak'; BACKUP DATABASE [$DatabaseName] TO DISK = @p WITH COPY_ONLY, INIT, CHECKSUM; SELECT @p AS backup_file;"
    if ($LASTEXITCODE -ne 0) { throw 'Backup failed. Nothing was changed.' }
}

if (-not $Fresh) {
    # Do not partially overlay a different demo dataset (or reset account passwords there).
    & sqlcmd @authArgs -d $DatabaseName -b -Q @"
IF (SELECT COUNT(*) FROM core.facilities)<>2
 OR (SELECT COUNT(*) FROM core.facilities WHERE code IN ('HCM-TD','HN-CG'))<>2
 OR NOT EXISTS (SELECT 1 FROM core.users WHERE email='customer.one@example.test')
 OR EXISTS (
    SELECT 1 FROM core.storage_units u
    JOIN core.facilities f ON f.id=u.facility_id JOIN core.unit_types t ON t.id=u.unit_type_id
    WHERE f.code NOT IN ('HCM-TD','HN-CG') OR t.code NOT IN ('STD-S','STD-M','STD-L','FRZ-S','FRZ-M','FRZ-L')
       OR (u.unit_code NOT IN (CONCAT('V2-',f.code,'-',t.code,'-1'),CONCAT('V2-',f.code,'-',t.code,'-2'))
           AND u.unit_code NOT LIKE CONCAT(CASE f.code WHEN 'HCM-TD' THEN 'Gobox1-' ELSE 'Gobox2-' END,
             CASE WHEN t.code LIKE 'FRZ-%' THEN 'COLD-' ELSE '' END,
             CASE RIGHT(t.code,1) WHEN 'S' THEN 'A' WHEN 'M' THEN 'B' ELSE 'C' END,'[12]'))
) OR (SELECT COUNT(*) FROM core.storage_units)>24
    THROW 51000, 'Foreign or legacy units found. Use reset-team-demo.ps1 to replace local demo data.', 1;
"@
    if ($LASTEXITCODE -ne 0) { throw 'Preflight failed. Database unchanged.' }
}

# Structure (idempotent migrations), in dependency order.
@(
    'Migration_Add_StorageUnitCustomFields_And_PricingConfig.sql',
    'Migration_Unit_Responsibility.sql',
    'Migration_Split_BusinessOperationsManager_Role.sql',
    'Migration_Booking_Goods_Declaration.sql',
    'Migration_Reservation_CheckIn_Assignment.sql',
    'Migration_CheckIn_Code.sql',
    'Migration_CheckIn_Assignment_Time.sql',
    'Migration_Storage_Model_V2.sql',
    'Migration_Storage_Size_Code_Legacy.sql',
    'Migration_Booking_Terms.sql',
    'Migration_Booking_Contacts.sql',
    'Migration_Contract_Snapshots.sql',
    'Migration_Disable_Automatic_Late_Fee.sql',
    'Migration_Add_Refund_Proof_Image_Url.sql',
    'Migration_Staff_Task_Maintenance.sql',
    'Migration_Warehouse_Archive.sql',
    'Migration_Overdue_4Days_And_Triggers.sql',
    # Data repairs (#79, #186).
    'Fix_79_Unit_Type_Names.sql',
    'Fix_186_Invoice_Line_Unit_Names.sql',
    # Shared local/demo data: test accounts (password 1), V2 catalog and units, demo prices, vouchers.
    'Local_Test_Accounts.sql',
    'Local_Storage_Model_V2_Seed.sql',
    'Local_Demo_Pricing.sql',
    'Local_Customer_Vouchers.sql',
    'Verify_Core_Demo.sql'
) | ForEach-Object { Invoke-SqlScript $_ }

if ($SeedOperationalFlows) {
    Invoke-SqlScript 'Local_Operational_Flows_Seed.sql'
}

Write-Host ''

& sqlcmd @authArgs -d $DatabaseName -b -W -Q @"
SET NOCOUNT ON;
DECLARE @today date = CONVERT(date, SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time');
SELECT f.code AS facility, t.code AS unit_type, r.monthly_rate, r.deposit_amount, r.booking_fee,
       r.monthly_rate + r.deposit_amount + r.booking_fee AS first_payment_1_month
FROM core.facility_rates r JOIN core.facilities f ON f.id = r.facility_id JOIN core.unit_types t ON t.id = r.unit_type_id
WHERE t.is_bookable = 1 AND r.valid_from <= @today AND (r.valid_to IS NULL OR r.valid_to > @today)
ORDER BY f.code, t.code;
SELECT COUNT(*) AS test_accounts FROM core.users WHERE email LIKE N'%@example.test';
"@
if ($LASTEXITCODE -ne 0) { throw 'Cannot read final pricing report.' }
Write-Host "Verified $DatabaseName against the team demo catalog."
