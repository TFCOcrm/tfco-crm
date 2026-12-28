param(
    [string]$TargetDbPath = "D:\CRM_TFCO\data\database.staging.json"
)
$ErrorActionPreference = "Stop"
$db = Get-Content -Path $TargetDbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$preC = @($db.clients | ForEach-Object { [string]$_.id })
$preU = @($db.users   | ForEach-Object { [string]$_.id })

$keys = @("phase3CorporateMeta","corporateSources","corporateObligations","corporateEvents","corporateExtensions","corporateCalendarItems","corporateNotices")
$removed = @()
foreach ($k in $keys) {
    if ($db.PSObject.Properties.Name -contains $k) { $db.PSObject.Properties.Remove($k); $removed += $k }
}
$tmp = "$TargetDbPath.rb3.tmp"
[System.IO.File]::WriteAllText($tmp, ($db | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
Move-Item $tmp $TargetDbPath -Force

$vDb = Get-Content -Path $TargetDbPath -Raw -Encoding UTF8 | ConvertFrom-Json
Write-Output "[PHASE 3 ROLLBACK COMPLETE] Removed $($removed.Count) keys from $TargetDbPath"
Write-Output "Clients Identical : $(($preC -join ',') -eq (@($vDb.clients | ForEach-Object { [string]$_.id }) -join ',')) ($(@($vDb.clients).Count))"
Write-Output "Users Identical   : $(($preU -join ',') -eq (@($vDb.users   | ForEach-Object { [string]$_.id }) -join ',')) ($(@($vDb.users).Count))"
