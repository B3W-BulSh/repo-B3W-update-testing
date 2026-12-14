param(
    [string]$SqlServer = 'localhost',
    [ValidatePattern('^[A-Za-z][A-Za-z0-9_]{0,100}$')][string]$DatabaseName = 'SelfStoragePRN222',
    [switch]$InitializeDatabase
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
Write-Host 'Local backend configuration ready. Existing configuration was preserved. See README.md to start the API.'
