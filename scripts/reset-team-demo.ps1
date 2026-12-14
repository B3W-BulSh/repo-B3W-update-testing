# Rebuild ONLY a local disposable GoBox demo. Stop API/jobs and close SSMS connections first.
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^(SelfStoragePRN222|GoBox|GoBox_Test_[a-f0-9]{32})\z')]
    [string]$ConfirmReset
)
$ErrorActionPreference = 'Stop'
$DatabaseName = $ConfirmReset
$target = if ($DatabaseName -eq 'SelfStoragePRN222') { 'GoBox' } else { $DatabaseName }
$stamp = [guid]::NewGuid().ToString('N')
$stage = "GoBoxStage_$stamp"
$old = "GoBoxPrevious_$stamp"

function Invoke-LocalDemoSql([string]$Query) {
    & sqlcmd -S localhost -E -b -I -d master -Q $Query
    if ($LASTEXITCODE -ne 0) { throw 'Local demo SQL failed. Check the database names and backup output before retrying.' }
}
# Accept only a known local demo. Do not evict open connections.
$guard = @"
IF N'$DatabaseName' <> N'$target' AND DB_ID(N'$target') IS NOT NULL
    THROW 51005, 'GoBox already exists. Refusing to replace two databases.', 1;
IF DB_ID(N'$DatabaseName') IS NULL OR DB_ID(N'$DatabaseName') <= 4
    THROW 51000, 'Expected existing local demo database.', 1;
IF NOT EXISTS (SELECT 1 FROM [$DatabaseName].core.users WHERE email='customer.one@example.test')
 OR NOT EXISTS (SELECT 1 FROM [$DatabaseName].core.facilities WHERE code='HCM-TD')
 OR NOT EXISTS (SELECT 1 FROM [$DatabaseName].core.facilities WHERE code='HN-CG')
    THROW 51001, 'Missing GoBox demo markers.', 1;
IF EXISTS (SELECT 1 FROM sys.dm_exec_sessions WHERE database_id=DB_ID(N'$DatabaseName') AND is_user_process=1)
    THROW 51002, 'Stop the API and close database connections before resetting.', 1;
"@
Invoke-LocalDemoSql $guard
try {
    Write-Host "Building and verifying $stage before replacing $DatabaseName"
    & (Join-Path $PSScriptRoot 'sync-team-db.ps1') -Fresh -DatabaseName $stage -SqlServer localhost

    # NO_WAIT aborts if another connection has appeared.
    Invoke-LocalDemoSql @"
$guard
DECLARE @path nvarchar(4000)=CONVERT(nvarchar(3000),SERVERPROPERTY('InstanceDefaultBackupPath'))
    + N'\${DatabaseName}_before_reset_$stamp.bak';
DECLARE @prior int=DB_ID(N'$DatabaseName'), @next int=DB_ID(N'$stage');
IF @next IS NULL THROW 51003, 'Missing verified database.', 1;
ALTER DATABASE [$DatabaseName] SET SINGLE_USER WITH NO_WAIT;
BEGIN TRY
    BACKUP DATABASE [$DatabaseName] TO DISK=@path WITH COPY_ONLY, CHECKSUM;
    RESTORE VERIFYONLY FROM DISK=@path WITH CHECKSUM;
    PRINT N'Verified backup: ' + @path;
    ALTER DATABASE [$DatabaseName] MODIFY NAME=[$old];
    ALTER DATABASE [$stage] MODIFY NAME=[$target];
END TRY
BEGIN CATCH
    IF DB_ID(N'$DatabaseName') IS NULL AND DB_ID(N'$old')=@prior
        ALTER DATABASE [$old] MODIFY NAME=[$DatabaseName];
    IF DB_ID(N'$DatabaseName')=@prior ALTER DATABASE [$DatabaseName] SET MULTI_USER;
    THROW;
END CATCH;
IF DB_ID(N'$target')=@next AND DB_ID(N'$old')=@prior
    DROP DATABASE [$old];
ELSE THROW 51004, 'Unexpected database IDs. Original preserved.', 1;
"@
} finally {
    # Never drop a promoted database or remove recovery options after an incomplete swap.
    try {
        Invoke-LocalDemoSql @"
IF DB_ID(N'$stage') IS NOT NULL
BEGIN
    IF DB_ID(N'$DatabaseName') IS NOT NULL AND DB_ID(N'$old') IS NULL
        DROP DATABASE [$stage];
    ELSE
        THROW 51006, 'Incomplete rename. Inspect databases before manual recovery.', 1;
END;
"@
    } catch {
        Write-Warning "Check $stage and $old manually. Cleanup could not be verified: $_"
    }
}
Write-Host "Replaced $DatabaseName with the verified $target demo."
if ($target -eq 'GoBox') {
    & (Join-Path $PSScriptRoot 'setup-local.ps1') -UpdateLegacyConnection
}
