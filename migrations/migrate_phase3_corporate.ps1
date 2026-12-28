param(
    [string]$SourceDbPath = "D:\CRM_TFCO\data\database.json",
    [string]$TargetDbPath = "D:\CRM_TFCO\data\database.staging.json",
    [string]$BackupDir    = "D:\CRM_TFCO\data\backups"
)

$ErrorActionPreference = "Stop"
$nowIso = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$stamp  = Get-Date -Format "yyyyMMdd_HHmmss"

if (-not (Test-Path $BackupDir)) { New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null }
$backupPath = Join-Path $BackupDir "database_pre_phase3_corp_$stamp.json"
Copy-Item -Path $SourceDbPath -Destination $backupPath -Force
Write-Output "[BACKUP] Created pre-Phase 3 backup: $backupPath"

$db = Get-Content -Path $SourceDbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$preC = @($db.clients | ForEach-Object { [string]$_.id })
$preU = @($db.users   | ForEach-Object { [string]$_.id })

# Official SECP Corporate Sources — each labelled Binding, Guidance, or Draft (Draft never creates an obligation)
$corpSources = @(
    [PSCustomObject]@{ sourceId="SECP-CA2017";    authority="SECP"; lawName="Companies Act, 2017 (Consolidated as amended — check later amendments; 2017 gazette alone is out of date)"; bindingType="Binding"; officialUrl="https://www.secp.gov.pk/laws/acts/"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="SECP-CR2024";    authority="SECP"; lawName="Companies Regulations, 2024 (Unified forms: Form 9, Form 19, Form 24, etc.)"; bindingType="Binding"; officialUrl="https://www.secp.gov.pk/laws/regulations/"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="SECP-LLP2017";   authority="SECP"; lawName="Limited Liability Partnership Act, 2017 & LLP Regulations, 2018"; bindingType="Binding"; officialUrl="https://www.secp.gov.pk/laws/acts/"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="SECP-3RDSCH";    authority="SECP"; lawName="Third Schedule to Companies Act, 2017 (Company Size Classification — verify active amended thresholds)"; bindingType="Binding"; officialUrl="https://www.secp.gov.pk/laws/acts/"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="SECP-CCG2019";   authority="SECP"; lawName="Listed Companies (Code of Corporate Governance) Regulations, 2019 & Amendments"; bindingType="Binding"; officialUrl="https://www.secp.gov.pk/laws/regulations/"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="SECP-AMLCFT";    authority="SECP"; lawName="SECP AML/CFT/CPF Regulations & Beneficial Ownership Directives"; bindingType="Binding"; officialUrl="https://www.secp.gov.pk/laws/regulations/"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="SECP-SRO";       authority="SECP"; lawName="SECP SROs, Circulars & Statutory Directives"; bindingType="Binding"; officialUrl="https://www.secp.gov.pk/laws/notifications/"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="SECP-GUIDE";     authority="SECP"; lawName="SECP Filing Guides, FAQs & eZfile User Manuals (Guidance only — cannot override statute)"; bindingType="Guidance"; officialUrl="https://www.secp.gov.pk/document-category/guides/"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso }
)

$phase3Meta = [PSCustomObject]@{
    schemaVersion            = "phase3-corp-v0.1"
    migratedAt               = $nowIso
    backupPath               = $backupPath
    ezfileCredentialsPolicy  = "PROHIBITED — eZfile passwords, PINs, and one-time codes are never stored"
    autoSubmissionPolicy     = "PROHIBITED — No automatic SECP filing submission in Phase 3"
    aiMode                   = "local-zero-egress"
    thirdScheduleRuleVerified = $false # Remains false until reviewer verifies active Third Schedule version
    thirdScheduleVersion     = "Pending technical verification"
    staging                  = ($TargetDbPath -ne $SourceDbPath)
}

$db | Add-Member -NotePropertyName "phase3CorporateMeta" -NotePropertyValue $phase3Meta -Force
if (-not ($db.PSObject.Properties.Name -contains "corporateSources") -or @($db.corporateSources).Count -eq 0) {
    $db | Add-Member -NotePropertyName "corporateSources" -NotePropertyValue $corpSources -Force
}
foreach ($k in @("corporateObligations","corporateEvents","corporateExtensions","corporateCalendarItems","corporateNotices")) {
    if (-not ($db.PSObject.Properties.Name -contains $k) -or $null -eq $db.$k) {
        $db | Add-Member -NotePropertyName $k -NotePropertyValue @() -Force
    }
}

$tmp = "$TargetDbPath.tmp"
[System.IO.File]::WriteAllText($tmp, ($db | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
Move-Item $tmp $TargetDbPath -Force

$vDb = Get-Content -Path $TargetDbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$postC = @($vDb.clients | ForEach-Object { [string]$_.id })
$postU = @($vDb.users   | ForEach-Object { [string]$_.id })

Write-Output "[PHASE 3 CORPORATE MIGRATION COMPLETE]"
Write-Output "Target DB         : $TargetDbPath"
Write-Output "Clients Identical : $(($preC -join ',') -eq ($postC -join ',')) ($($preC.Count) -> $($postC.Count))"
Write-Output "Users Identical   : $(($preU -join ',') -eq ($postU -join ',')) ($($preU.Count) -> $($postU.Count))"
Write-Output "SECP Sources      : $(@($vDb.corporateSources).Count)"
