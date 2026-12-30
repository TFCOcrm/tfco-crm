param(
    [string]$RouterName = "OfficeRouter",
    [string]$CrmUrl     = "https://crm.tanveerfaisalco.com/api/mobile/sync-office-ip",
    [string]$SyncKey    = "TFCO-SYNC-9K4M-7P2X-8Q5W"
)
$ErrorActionPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
try {
    $body = @{ routerName = $RouterName } | ConvertTo-Json -Compress
    $res = Invoke-RestMethod -Uri $CrmUrl -Method POST -Headers @{ "X-TFCO-Sync-Key" = $SyncKey } -Body $body -ContentType "application/json" -TimeoutSec 15
    $logLine = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') | $RouterName | IP=$($res.ip) | changed=$($res.changed) | all=$($res.allOfficeIps -join ',')"
    Add-Content -Path (Join-Path $PSScriptRoot "sync_log.txt") -Value $logLine
} catch {
    $errLine = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') | $RouterName | ERROR=$($_.Exception.Message)"
    Add-Content -Path (Join-Path $PSScriptRoot "sync_log.txt") -Value $errLine
}
