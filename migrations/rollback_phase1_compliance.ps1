param(
    [string]$TargetDbPath = "D:\CRM_TFCO\data\database.staging.json"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $TargetDbPath)) {
    throw "Target database not found: $TargetDbPath"
}

$db = Get-Content -Path $TargetDbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$preClientIds = @($db.clients | ForEach-Object { [string]$_.id })
$preUserIds   = @($db.users   | ForEach-Object { [string]$_.id })

$phase1Keys = @(
    "phase1ComplianceMeta",
    "regulatorySources",
    "regulations",
    "applicabilityRules",
    "ruleConditions",
    "complianceLists",
    "profileFieldDefinitions",
    "frameworkRouting",
    "applicabilityEvaluations",
    "regulatoryChangeProposals",
    "complianceTestCases"
)

$removed = @()
foreach ($k in $phase1Keys) {
    if ($db.PSObject.Properties.Name -contains $k) {
        $db.PSObject.Properties.Remove($k)
        $removed += $k
    }
}

$tmpPath = "$TargetDbPath.rollback.tmp"
$jsonOut = $db | ConvertTo-Json -Depth 15
[System.IO.File]::WriteAllText($tmpPath, $jsonOut, [System.Text.UTF8Encoding]::new($false))
Move-Item -Path $tmpPath -Destination $TargetDbPath -Force

$verifyDb = Get-Content -Path $TargetDbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$postClientIds = @($verifyDb.clients | ForEach-Object { [string]$_.id })
$postUserIds   = @($verifyDb.users   | ForEach-Object { [string]$_.id })

Write-Output "[ROLLBACK COMPLETE] Removed $($removed.Count) Phase 1 keys from $TargetDbPath"
Write-Output "Clients Identical : $(($preClientIds -join ',') -eq ($postClientIds -join ',')) ($($postClientIds.Count))"
Write-Output "Users Identical   : $(($preUserIds -join ',') -eq ($postUserIds -join ',')) ($($postUserIds.Count))"
