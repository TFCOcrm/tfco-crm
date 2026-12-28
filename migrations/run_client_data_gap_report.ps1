param(
    [string]$DbPath      = "D:\CRM_TFCO\data\database.json",
    [string]$StagingPath = "D:\CRM_TFCO\data\database.staging.json",
    [string]$ReportDir   = "D:\CRM_TFCO\migrations"
)

$ErrorActionPreference = "Stop"
$nowIso = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")

# Strictly READ-ONLY: never modifies $DbPath or any client record!
$db = Get-Content -Path $DbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$clients = @($db.clients)

# Required core profile fields from Profile Fields sheet (Importance = Required / Required for reporting)
$requiredFields = @(
    @{ key = 'entity_type';      label = 'Legal Entity Type';        crm = 'entity' },
    @{ key = 'industry';         label = 'Industry';                 crm = 'businessSector' },
    @{ key = 'province';         label = 'Province / Jurisdiction';  crm = '' },
    @{ key = 'size_class';       label = 'Company Size / PIC';       crm = '' },
    @{ key = 'listed_status';    label = 'Listed Status';            crm = '' },
    @{ key = 'engagement';       label = 'Engagement Type';          crm = 'services' },
    @{ key = 'period_start';     label = 'Financial Reporting Period'; crm = 'periodEnd' },
    @{ key = 'public_interest_soe'; label = 'Public Interest / SOE'; crm = '' },
    @{ key = 'supply_type';      label = 'Taxable Goods / Services'; crm = '' },
    @{ key = 'client_status';    label = 'Client Status';            crm = 'clientStatus' }
)

$taxRegFields = @('ntn', 'strn', 'secpRegNo')

function Get-NormalizedName($name) {
    if ([string]::IsNullOrWhiteSpace($name)) { return "" }
    $s = $name.ToLowerInvariant()
    $s = $s -replace '\(pvt\.?\)\s*ltd\.?', ''
    $s = $s -replace '\(private\)\s*limited', ''
    $s = $s -replace '\(smc-pvt\.?\)\s*ltd\.?', ''
    $s = $s -replace '\bprivate\s+limited\b', ''
    $s = $s -replace '\bpvt\.?\s*ltd\.?\b', ''
    $s = $s -replace '\blimited\b', ''
    $s = $s -replace '\bltd\.?\b', ''
    $s = $s -replace '[^a-z0-9]+', ' '
    return $s.Trim()
}

function Get-ProfileFieldVal($client, $key, $crmKey) {
    if ($client.PSObject.Properties.Name -contains 'complianceProfile' -and $null -ne $client.complianceProfile) {
        if ($client.complianceProfile.PSObject.Properties.Name -contains $key) {
            $entry = $client.complianceProfile.$key
            if ($null -ne $entry -and -not [string]::IsNullOrWhiteSpace([string]$entry.value) -and [string]$entry.value -ne 'Unknown') {
                return [PSCustomObject]@{ value = [string]$entry.value; verified = [bool]$entry.verified; fromProfile = $true }
            }
        }
    }
    if (-not [string]::IsNullOrWhiteSpace($crmKey) -and ($client.PSObject.Properties.Name -contains $crmKey)) {
        $v = $client.$crmKey
        if ($crmKey -eq 'services' -and $null -ne $v) {
            $activeSvcs = @($v.PSObject.Properties | Where-Object { $_.Value -eq $true } | ForEach-Object { $_.Name })
            if ($activeSvcs.Count -gt 0) {
                return [PSCustomObject]@{ value = ($activeSvcs -join '|'); verified = $false; fromProfile = $false }
            }
        } elseif ($null -ne $v -and -not [string]::IsNullOrWhiteSpace([string]$v)) {
            return [PSCustomObject]@{ value = [string]$v; verified = $false; fromProfile = $false }
        }
    }
    return $null
}

$clientGaps = New-Object System.Collections.ArrayList
$conflicts  = New-Object System.Collections.ArrayList
$missingFieldCounts = @{}
foreach ($rf in $requiredFields) { $missingFieldCounts[$rf.label] = 0 }
$missingFieldCounts['NTN'] = 0
$missingFieldCounts['STRN'] = 0
$missingFieldCounts['SECP Reg No'] = 0

$nameBuckets = @{}
$activeCount = 0; $inactiveCount = 0; $closedCount = 0; $blankStatusCount = 0

foreach ($c in $clients) {
    $st = [string]$c.clientStatus
    if ($st -eq 'Active') { $activeCount++ }
    elseif ($st -eq 'Inactive') { $inactiveCount++ }
    elseif ($st -eq 'Closed') { $closedCount++ }
    else { $blankStatusCount++ }

    $missing = New-Object System.Collections.ArrayList
    $unverified = New-Object System.Collections.ArrayList

    foreach ($rf in $requiredFields) {
        $res = Get-ProfileFieldVal $c $rf.key $rf.crm
        if ($null -eq $res) {
            [void]$missing.Add($rf.label)
            $missingFieldCounts[$rf.label]++
        } elseif (-not $res.verified) {
            [void]$unverified.Add($rf.label)
        }
    }

    if ([string]::IsNullOrWhiteSpace([string]$c.ntn))       { $missingFieldCounts['NTN']++ }
    if ([string]::IsNullOrWhiteSpace([string]$c.strn))      { $missingFieldCounts['STRN']++ }
    if ([string]::IsNullOrWhiteSpace([string]$c.secpRegNo)) { $missingFieldCounts['SECP Reg No']++ }

    # Detect potential conflicts (FLAG ONLY — never infer or auto-update!)
    $cname = [string]$c.name
    $ent   = [string]$c.entity
    if ($ent -eq 'private') {
        if ($cname -match '\bSMC\b|Single Member') {
            [void]$conflicts.Add([PSCustomObject]@{ clientId = $c.id; clientName = $cname; type = 'Potential Entity Type Conflict'; detail = "CRM entity='private' default, but name contains SMC / Single Member indicator (verify manually; not auto-changed)" })
        } elseif ($cname -match '\bTrust\b|\bFoundation\b|\bWelfare\b|\bSociety\b|\bAssociation\b|\bCouncil\b|\bInstitute\b') {
            [void]$conflicts.Add([PSCustomObject]@{ clientId = $c.id; clientName = $cname; type = 'Potential Entity Type Conflict'; detail = "CRM entity='private' default, but name suggests NPO/Section 42/Trust/Association (verify manually; not auto-changed)" })
        } elseif ($cname -match '\bLLP\b|\bAssociates\b|\bPartners\b|\b& Co\b|\bBrothers\b|\bEnterprises\b|\bTraders\b') {
            [void]$conflicts.Add([PSCustomObject]@{ clientId = $c.id; clientName = $cname; type = 'Potential Entity Type Conflict'; detail = "CRM entity='private' default, but name suggests AOP/LLP/Sole Proprietorship (verify manually; not auto-changed)" })
        } elseif ($cname -match '\bLimited\b' -and $cname -notmatch '\(Pvt|Private|Pvt\.') {
            [void]$conflicts.Add([PSCustomObject]@{ clientId = $c.id; clientName = $cname; type = 'Potential Entity Type Conflict'; detail = "CRM entity='private' default, but name ends in 'Limited' without '(Private)'/'(Pvt.)' — may be Public Unlisted/Listed (verify manually)" })
        }
    }
    if ([string]::IsNullOrWhiteSpace($st)) {
        [void]$conflicts.Add([PSCustomObject]@{ clientId = $c.id; clientName = $cname; type = 'Blank Client Status'; detail = "clientStatus is blank; must be set to Active, Inactive, Closed, or Prospect" })
    }

    # Possible duplicate grouping by normalized name
    $norm = Get-NormalizedName $cname
    if (-not [string]::IsNullOrWhiteSpace($norm)) {
        if (-not $nameBuckets.ContainsKey($norm)) { $nameBuckets[$norm] = New-Object System.Collections.ArrayList }
        [void]$nameBuckets[$norm].Add([PSCustomObject]@{ id = $c.id; name = $cname; status = $st })
    }

    [void]$clientGaps.Add([PSCustomObject]@{
        clientId        = $c.id
        clientName      = $cname
        clientStatus    = if ([string]::IsNullOrWhiteSpace($st)) { '(Blank)' } else { $st }
        crmEntity       = $ent
        missingCount    = $missing.Count
        missingFields   = $missing.ToArray()
        unverifiedCount = $unverified.Count
        completenessPct = [Math]::Round((($requiredFields.Count - $missing.Count) / $requiredFields.Count) * 100)
    })
}

$duplicateGroups = New-Object System.Collections.ArrayList
foreach ($kv in $nameBuckets.GetEnumerator()) {
    if ($kv.Value.Count -gt 1) {
        [void]$duplicateGroups.Add([PSCustomObject]@{
            normalizedName = $kv.Key
            count          = $kv.Value.Count
            clients        = $kv.Value.ToArray()
        })
    }
}

$report = [PSCustomObject]@{
    generatedAt       = $nowIso
    readOnlyAudit     = $true
    recordsModified   = 0
    summary           = [PSCustomObject]@{
        totalClients           = $clients.Count
        activeClients          = $activeCount
        inactiveClients        = $inactiveCount
        closedClients          = $closedCount
        blankStatusClients     = $blankStatusCount
        clientsWithMissingReq  = ($clientGaps | Where-Object { $_.missingCount -gt 0 }).Count
        totalConflictsFlagged  = $conflicts.Count
        possibleDuplicateGroups = $duplicateGroups.Count
    }
    missingFieldCounts = $missingFieldCounts
    conflicts          = $conflicts.ToArray()
    possibleDuplicates = $duplicateGroups.ToArray()
    clientGaps         = $clientGaps.ToArray()
}

if (-not (Test-Path $ReportDir)) { New-Item -ItemType Directory -Path $ReportDir -Force | Out-Null }
$jsonPath = Join-Path $ReportDir "step3_client_data_gap_report.json"
$mdPath   = Join-Path $ReportDir "step3_client_data_gap_report.md"
[System.IO.File]::WriteAllText($jsonPath, ($report | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))

$md = New-Object System.Text.StringBuilder
[void]$md.AppendLine("# Step 3 Read-Only Client Data Gap Report (All $($clients.Count) Clients)")
[void]$md.AppendLine("")
[void]$md.AppendLine("- **Generated (UTC):** $nowIso")
[void]$md.AppendLine("- **Mode:** Read-only audit — **0 client records modified automatically**")
[void]$md.AppendLine("")
[void]$md.AppendLine("## 1. Portfolio Summary")
[void]$md.AppendLine("| Metric | Count |")
[void]$md.AppendLine("|---|---:|")
[void]$md.AppendLine("| Total Clients in CRM | $($clients.Count) |")
[void]$md.AppendLine("| Active Clients (shown by default) | $activeCount |")
[void]$md.AppendLine("| Inactive Clients (searchable) | $inactiveCount |")
[void]$md.AppendLine("| Closed Clients (searchable) | $closedCount |")
[void]$md.AppendLine("| Blank Client Status | $blankStatusCount |")
[void]$md.AppendLine("| Clients Missing >= 1 Required Classification Field | $($report.summary.clientsWithMissingReq) |")
[void]$md.AppendLine("| Potential Conflicts Flagged for Human Review | $($conflicts.Count) |")
[void]$md.AppendLine("| Possible Duplicate Client Name Groups | $($duplicateGroups.Count) |")
[void]$md.AppendLine("")
[void]$md.AppendLine("## 2. Missing Required & Tax Registration Fields")
[void]$md.AppendLine("| Field | Missing Count (of $($clients.Count)) |")
[void]$md.AppendLine("|---|---:|")
foreach ($kv in ($missingFieldCounts.GetEnumerator() | Sort-Object Value -Descending)) {
    [void]$md.AppendLine("| $($kv.Key) | $($kv.Value) |")
}
[void]$md.AppendLine("")
[void]$md.AppendLine("## 3. Potential Conflicts Flagged ($($conflicts.Count))")
if ($conflicts.Count -eq 0) {
    [void]$md.AppendLine("None.")
} else {
    [void]$md.AppendLine("| Client ID | Client Name | Conflict Type | Detail |")
    [void]$md.AppendLine("|---|---|---|---|")
    foreach ($cf in ($conflicts | Select-Object -First 40)) {
        [void]$md.AppendLine("| $($cf.clientId) | $($cf.clientName) | $($cf.type) | $($cf.detail) |")
    }
    if ($conflicts.Count -gt 40) {
        [void]$md.AppendLine("| ... | ... | ... | *($($conflicts.Count - 40) additional conflicts in JSON report)* |")
    }
}
[void]$md.AppendLine("")
[void]$md.AppendLine("## 4. Possible Duplicate Groups ($($duplicateGroups.Count))")
if ($duplicateGroups.Count -eq 0) {
    [void]$md.AppendLine("None detected.")
} else {
    foreach ($dg in $duplicateGroups) {
        $list = ($dg.clients | ForEach-Object { "$($_.name) [$($_.id), $($_.status)]" }) -join '; '
        [void]$md.AppendLine("- **$($dg.normalizedName)** ($($dg.count)): $list")
    }
}
[System.IO.File]::WriteAllText($mdPath, $md.ToString(), [System.Text.UTF8Encoding]::new($false))

Write-Output "[CLIENT DATA GAP REPORT COMPLETE — 0 RECORDS MODIFIED]"
Write-Output "Total Clients          : $($clients.Count) (Active: $activeCount, Inactive: $inactiveCount, Closed: $closedCount, Blank: $blankStatusCount)"
Write-Output "Missing >=1 Req Field  : $($report.summary.clientsWithMissingReq)/$($clients.Count)"
Write-Output "Conflicts Flagged      : $($conflicts.Count)"
Write-Output "Possible Duplicate Grps: $($duplicateGroups.Count)"
Write-Output "JSON Report            : $jsonPath"
Write-Output "Markdown Report        : $mdPath"
