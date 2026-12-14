# Regression test. Only uses a unique QA database on localhost. Leaves the verified QA backup.
$ErrorActionPreference = 'Stop'
$db = 'GoBox_Test_' + [guid]::NewGuid().ToString('N')
function Invoke-DemoTestQuery([string]$Query) {
    & sqlcmd -S localhost -E -b -I -d $db -Q $Query
    if ($LASTEXITCODE -ne 0) { throw 'Demo assertion failed.' }
}
$sync = Join-Path $PSScriptRoot 'sync-team-db.ps1'
& $sync -Fresh -DatabaseName $db
try {
    # Simulate a prior V2 database with names from the original seed.
    Invoke-DemoTestQuery @"
UPDATE u SET unit_code=CONCAT('V2-',f.code,'-',t.code,'-',RIGHT(u.unit_code,1))
FROM core.storage_units u JOIN core.facilities f ON f.id=u.facility_id JOIN core.unit_types t ON t.id=u.unit_type_id;
UPDATE core.facilities SET name='Thu Duc Self Storage' WHERE code='HCM-TD';
DELETE FROM core.unit_map_positions;
"@
    & $sync -DatabaseName $db
    Invoke-DemoTestQuery @"
IF (SELECT COUNT(*) FROM core.facility_rates)<>12 THROW 51020, 'Duplicate rates.', 1;
IF (SELECT COUNT(*) FROM core.storage_categories)<>6 THROW 51021, 'Duplicate categories.', 1;
INSERT core.storage_units(facility_id,unit_type_id,area_id,unit_code,physical_status,is_listed)
SELECT TOP (97) 1,9,3,CONCAT('OLD-',object_id),'available',1 FROM sys.all_objects;
"@
    try {
        & $sync -DatabaseName $db
        throw 'Unexpected success on 121 units.'
    } catch {
        if ($_.Exception.Message -notlike 'Preflight failed*') { throw }
    }
    Invoke-DemoTestQuery "IF (SELECT COUNT(*) FROM core.storage_units)<>121 THROW 51022, 'Dirty database changed.', 1;"
    # Simulate an API reconnect between stage verification and the second guard.
    $reset = Join-Path $PSScriptRoot 'reset-team-demo.ps1'
    $session = New-Object System.Data.SqlClient.SqlConnection "Server=localhost;Database=$db;Integrated Security=True;Pooling=False"
    $stageName = $null
    $guardRejected = $false
    try {
        & $reset -ConfirmReset $db 6>&1 | ForEach-Object {
            if ("$_" -match '^Verified (GoBoxStage_[a-f0-9]{32}) against') {
                $stageName = $Matches[1]
                $session.Open()
            }
            if ("$_" -match '51002') { $guardRejected = $true }
        }
        throw 'Reset accepted an open session.'
    } catch {
        if (-not $stageName -or -not $guardRejected -or $_.Exception.Message -notlike 'Local demo SQL failed*') { throw }
    } finally {
        $session.Dispose()
    }
    Invoke-DemoTestQuery @"
IF DB_ID(N'$stageName') IS NOT NULL THROW 51024, 'Abandoned stage after reconnect.', 1;
IF (SELECT COUNT(*) FROM core.storage_units)<>121 THROW 51025, 'Original changed after reconnect.', 1;
"@
    Write-Host 'Reconnect rejected. Original retained and stage removed.'
    & $reset -ConfirmReset $db
    & $sync -DatabaseName $db
    Invoke-DemoTestQuery @"
IF (SELECT COUNT(*) FROM core.unit_types)<>6 OR (SELECT COUNT(*) FROM core.facility_rates)<>12
 OR (SELECT COUNT(*) FROM core.storage_categories)<>6 OR EXISTS(SELECT 1 FROM core.reservations)
    THROW 51023, 'Unexpected data after reset and repeat sync.', 1;
DBCC CHECKCONSTRAINTS WITH ALL_CONSTRAINTS;
"@
    Write-Host 'Core demo regression passed.'
} finally {
    if ($db -cmatch '^GoBox_Test_[a-f0-9]{32}\z') {
        & sqlcmd -S localhost -E -b -d master -Q "DROP DATABASE [$db]"
        if ($LASTEXITCODE -ne 0) { throw "Cannot clean up $db." }
    }
}
