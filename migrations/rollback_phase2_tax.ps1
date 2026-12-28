param(
    [string]$TargetDbPath = "D:\CRM_TFCO\data\database.staging.json"
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path $TargetDbPath)) { throw "Database not found: $TargetDbPath" }

$db = Get-Content -Path $TargetDbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$preC = @($db.clients | ForEach-Object { [string]$_.id })
$preU = @($db.users   | ForEach-Object { [string]$_.id })

$phase2Keys = @("phase2TaxMeta", "taxSources", "taxObligations", "taxExtensions", "taxCalendarItems", "taxNotices")
$removed = @()
foreach ($k in $phase2Keys) {
    if ($db.PSObject.Properties.Name -contains $k) {
        $db.PSObject.Properties.Remove($k)
        $removed += $k
    }
}

$tmpPath = "$TargetDbPath.rollback2.tmp"
[System.IO.File]::WriteAllText($tmpPath, ($db | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
Move-Item -Path $tmpPath -Destination $TargetDbPath -Force

$verifyDb = Get-Content -Path $TargetDbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$postC = @($verifyDb.clients | ForEach-Object { [string]$_.id })
$postU = @($verifyDb.users   | ForEach-Object { [string]$_.id })

Write-Output "[PHASE 2 ROLLBACK COMPLETE] Removed $($removed.Count) keys from $TargetDbPath"
Write-Output "Clients Identical : $(($preC -join ',') -eq ($postC -join ',')) ($($postC.Count))"
Write-Output "Users Identical   : $(($preU -join ',') -eq ($postU -join ',')) ($($postU.Count))"
