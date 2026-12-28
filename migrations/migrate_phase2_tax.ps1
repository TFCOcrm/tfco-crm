param(
    [string]$SourceDbPath = "D:\CRM_TFCO\data\database.json",
    [string]$TargetDbPath = "D:\CRM_TFCO\data\database.staging.json",
    [string]$BackupDir    = "D:\CRM_TFCO\data\backups"
)

$ErrorActionPreference = "Stop"
$nowIso = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$stamp  = Get-Date -Format "yyyyMMdd_HHmmss"

if (-not (Test-Path $BackupDir)) { New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null }
$backupPath = Join-Path $BackupDir "database_pre_phase2_tax_$stamp.json"
Copy-Item -Path $SourceDbPath -Destination $backupPath -Force
Write-Output "[BACKUP] Created pre-Phase 2 backup: $backupPath"

$db = Get-Content -Path $SourceDbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$preClientIds = @($db.clients | ForEach-Object { [string]$_.id })
$preUserIds   = @($db.users   | ForEach-Object { [string]$_.id })

# Official Pakistan Tax Sources with Authority Ranking (1=Statute/Gazette, 2=Official Guidance, 3=Secondary)
$taxSources = @(
    [PSCustomObject]@{ sourceId="FBR-ITO2001";  authority="FBR";  lawName="Income Tax Ordinance, 2001 & Income Tax Rules, 2002"; jurisdiction="Federal"; sourceRank=1; rankLabel="Statute / Gazette Notification"; officialUrl="https://www.fbr.gov.pk/income-tax-ordinance-2001/51147"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="FBR-STA1990";  authority="FBR";  lawName="Sales Tax Act, 1990 & Sales Tax Rules, 2006"; jurisdiction="Federal"; sourceRank=1; rankLabel="Statute / Gazette Notification"; officialUrl="https://www.fbr.gov.pk/sales-tax-act-1990/51149"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="FBR-ICT2001";  authority="FBR";  lawName="Islamabad Capital Territory (Tax on Services) Ordinance, 2001 (FBR-administered)"; jurisdiction="ICT"; sourceRank=1; rankLabel="Statute / Gazette Notification"; officialUrl="https://www.fbr.gov.pk/sros"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="FBR-FEA2005";  authority="FBR";  lawName="Federal Excise Act, 2005 & Federal Excise Rules"; jurisdiction="Federal"; sourceRank=1; rankLabel="Statute / Gazette Notification"; officialUrl="https://www.fbr.gov.pk/federal-excise-act-2005/51151"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="FBR-SRO";      authority="FBR";  lawName="Finance Acts, FBR SROs, Circulars, General Orders & Filing Instructions"; jurisdiction="Federal"; sourceRank=1; rankLabel="Statute / Gazette Notification"; officialUrl="https://www.fbr.gov.pk/sros"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="PRA-PSTS2012"; authority="PRA";  lawName="Punjab Sales Tax on Services Act, 2012 & PRA Notifications"; jurisdiction="Punjab"; sourceRank=1; rankLabel="Statute / Gazette Notification"; officialUrl="https://pra.punjab.gov.pk/"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="SRB-SSTS2011"; authority="SRB";  lawName="Sindh Sales Tax on Services Act, 2011 & SRB Notifications"; jurisdiction="Sindh"; sourceRank=1; rankLabel="Statute / Gazette Notification"; officialUrl="https://www.srb.gos.pk/"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="KPRA-FA2013";  authority="KPRA"; lawName="Khyber Pakhtunkhwa Finance Act, 2013 (Sales Tax on Services) & KPRA Notifications"; jurisdiction="KP"; sourceRank=1; rankLabel="Statute / Gazette Notification"; officialUrl="https://kpra.gov.pk/"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso },
    [PSCustomObject]@{ sourceId="BRA-BSTS2015"; authority="BRA";  lawName="Balochistan Sales Tax on Services Act, 2015 & BRA Notifications"; jurisdiction="Balochistan"; sourceRank=1; rankLabel="Statute / Gazette Notification"; officialUrl="https://bra.gob.pk/"; datedCopyRef=""; lastCheckedAt=""; lastContentHash=""; status="Active"; createdAt=$nowIso }
)

$phase2Meta = [PSCustomObject]@{
    schemaVersion          = "phase2-tax-v0.1"
    migratedAt             = $nowIso
    backupPath             = $backupPath
    portalCredentialsPolicy = "PROHIBITED — IRIS and provincial portal passwords, PINs, and OTPs are never stored"
    autoFilingPolicy       = "PROHIBITED — People file and pay; CRM records evidence only"
    aiMode                 = "local-zero-egress"
    staging                = ($TargetDbPath -ne $SourceDbPath)
}

$db | Add-Member -NotePropertyName "phase2TaxMeta"    -NotePropertyValue $phase2Meta -Force
if (-not ($db.PSObject.Properties.Name -contains "taxSources") -or @($db.taxSources).Count -eq 0) {
    $db | Add-Member -NotePropertyName "taxSources" -NotePropertyValue $taxSources -Force
}
foreach ($arrKey in @("taxObligations", "taxExtensions", "taxCalendarItems", "taxNotices")) {
    if (-not ($db.PSObject.Properties.Name -contains $arrKey) -or $null -eq $db.$arrKey) {
        $db | Add-Member -NotePropertyName $arrKey -NotePropertyValue @() -Force
    }
}

$tmpPath = "$TargetDbPath.tmp"
[System.IO.File]::WriteAllText($tmpPath, ($db | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
Move-Item -Path $tmpPath -Destination $TargetDbPath -Force

$verifyDb = Get-Content -Path $TargetDbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$postClientIds = @($verifyDb.clients | ForEach-Object { [string]$_.id })
$postUserIds   = @($verifyDb.users   | ForEach-Object { [string]$_.id })

$cOk = ($preClientIds.Count -eq $postClientIds.Count) -and (($preClientIds -join ',') -eq ($postClientIds -join ','))
$uOk = ($preUserIds.Count -eq $postUserIds.Count) -and (($preUserIds -join ',') -eq ($postUserIds -join ','))

Write-Output "[PHASE 2 TAX MIGRATION COMPLETE]"
Write-Output "Target DB         : $TargetDbPath"
Write-Output "Clients Identical : $cOk ($($preClientIds.Count) -> $($postClientIds.Count))"
Write-Output "Users Identical   : $uOk ($($preUserIds.Count) -> $($postUserIds.Count))"
Write-Output "Tax Sources Seeded: $(@($verifyDb.taxSources).Count) (all Rank 1 Statute/Gazette)"
