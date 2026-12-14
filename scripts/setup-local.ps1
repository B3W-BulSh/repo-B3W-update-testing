param(
    [string]$SqlServer = 'localhost',
    [ValidatePattern('^[A-Za-z][A-Za-z0-9_]{0,100}$')][string]$DatabaseName = 'GoBox',
    [switch]$InitializeDatabase,
    [switch]$UpdateLegacyConnection
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
Add-Type -AssemblyName System.Data
$connectionString = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
$connectionString['Data Source'] = $SqlServer
$connectionString['Initial Catalog'] = $DatabaseName
$connectionString['Integrated Security'] = $true
$connectionString['TrustServerCertificate'] = $true
$connectionString['MultipleActiveResultSets'] = $true
if ($InitializeDatabase) {
    & (Join-Path $PSScriptRoot 'sync-team-db.ps1') -SqlServer $SqlServer -DatabaseName $DatabaseName -Fresh
}
$configPath = Join-Path $repo 'backend/SelfStorageSystem/appsettings.json'
if (-not (Test-Path $configPath)) {
    $config = Get-Content (Join-Path $repo 'backend/SelfStorageSystem/appsettings.example.json') -Raw | ConvertFrom-Json
    $config.ConnectionStrings.DefaultConnection = $connectionString.ConnectionString
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $bytes = New-Object byte[] 48
        $random.GetBytes($bytes)
        $config.JwtSettings.Secret = [Convert]::ToBase64String($bytes)
        $random.GetBytes($bytes)
        $config.PaymentSettings.SePay.ApiKey = [Convert]::ToBase64String($bytes)
    } finally { $random.Dispose() }
    $config | ConvertTo-Json -Depth 8 | Set-Content $configPath -Encoding utf8
}
if ($UpdateLegacyConnection -and $DatabaseName -eq 'GoBox') {
    # Replace only the old catalog in the connection string. Never rewrite unrelated settings.
    $raw = [IO.File]::ReadAllText($configPath)
    $current = ($raw | ConvertFrom-Json).ConnectionStrings.DefaultConnection
    $builder = New-Object System.Data.SqlClient.SqlConnectionStringBuilder($current)
    if ($builder.InitialCatalog -eq 'SelfStoragePRN222' -and $builder.DataSource -in @('localhost','.', '(local)', '127.0.0.1', $env:COMPUTERNAME)) {
        $pattern = '(?i)("DefaultConnection"\s*:\s*"[^"]*?\b(?:Database|Initial Catalog)\s*=\s*)SelfStoragePRN222(?=\s*[;"])'
        $updated = $raw -replace $pattern, '${1}GoBox'
        $check = New-Object System.Data.SqlClient.SqlConnectionStringBuilder(($updated | ConvertFrom-Json).ConnectionStrings.DefaultConnection)
        if ($check.InitialCatalog -ne 'GoBox') { throw 'Check DefaultConnection manually. Existing settings preserved.' }
        [IO.File]::WriteAllText($configPath, $updated)
        Write-Host 'Updated local DefaultConnection database to GoBox.'
    } elseif ($builder.InitialCatalog -ne 'GoBox') {
        Write-Warning 'Custom connection preserved. Check DefaultConnection before starting the API.'
    }
}
Write-Host 'Local backend configuration ready. See README.md to start the API.'
