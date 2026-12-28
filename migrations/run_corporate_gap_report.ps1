param(
    [string]$DbPath    = "D:\CRM_TFCO\data\database.json",
    [string]$ReportDir = "D:\CRM_TFCO\migrations"
)
$ErrorActionPreference = "Stop"
$nowIso = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")

# Strictly READ-ONLY: modifies 0 client records!
$db = Get-Content -Path $DbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$clients = @($db.clients)

$mc = [ordered]@{
    'CUIN / Incorporation No'  = 0
    'Incorporation Date'       = 0
    'Registered Office'        = 0
    'Paid-Up Capital'          = 0
    'Directors / CEO / Auditor'= 0
    'Beneficial Owners (UBO)'  = 0
    'Last AGM Date'            = 0
    'Size Class Pending'       = 0
}
$gaps = New-Object System.Collections.ArrayList

foreach ($c in $clients) {
    $cp = if ($c.PSObject.Properties.Name -contains 'corporateProfile' -and $null -ne $c.corporateProfile) { $c.corporateProfile } else { $null }
    $cuin = if ($cp -and $cp.incorporationNo) { [string]$cp.incorporationNo } else { [string]$c.secpRegNo }
    $incd = if ($cp -and $cp.incorporationDate) { [string]$cp.incorporationDate } else { [string]$c.incorporationDate }
    $regO = if ($cp -and $cp.registeredOffice) { [string]$cp.registeredOffice } else { [string]$c.registeredAddress }
    $paid = if ($cp -and $null -ne $cp.paidUpCapitalPkr -and "$($cp.paidUpCapitalPkr)" -ne "") { "$($cp.paidUpCapitalPkr)" } else { "" }
    $off  = if ($cp -and ($cp.chiefExecutive -or $cp.auditor -or @($cp.directors).Count -gt 0)) { "OK" } else { "" }
    $ubo  = if ($cp -and @($cp.beneficialOwners).Count -gt 0) { "OK" } else { "" }
    $agm  = if ($cp -and $cp.lastAgmDate) { [string]$cp.lastAgmDate } else { [string]$c.agm }
    $sz   = if ($cp -and $cp.sizeClass -and $cp.sizeClass -notlike '*Pending*') { [string]$cp.sizeClass } else { "" }

    $miss = New-Object System.Collections.ArrayList
    if ([string]::IsNullOrWhiteSpace($cuin)) { [void]$miss.Add('CUIN'); $mc['CUIN / Incorporation No']++ }
    if ([string]::IsNullOrWhiteSpace($incd)) { [void]$miss.Add('Incorporation Date'); $mc['Incorporation Date']++ }
    if ([string]::IsNullOrWhiteSpace($regO)) { [void]$miss.Add('Registered Office'); $mc['Registered Office']++ }
    if ([string]::IsNullOrWhiteSpace($paid)) { [void]$miss.Add('Paid-Up Capital'); $mc['Paid-Up Capital']++ }
    if ([string]::IsNullOrWhiteSpace($off))  { [void]$miss.Add('Officers/Auditor'); $mc['Directors / CEO / Auditor']++ }
    if ([string]::IsNullOrWhiteSpace($ubo))  { [void]$miss.Add('Beneficial Owners (UBO)'); $mc['Beneficial Owners (UBO)']++ }
    if ([string]::IsNullOrWhiteSpace($agm))  { [void]$miss.Add('Last AGM Date'); $mc['Last AGM Date']++ }
    if ([string]::IsNullOrWhiteSpace($sz))   { [void]$miss.Add('Size Class Pending'); $mc['Size Class Pending']++ }

    [void]$gaps.Add([PSCustomObject]@{
        clientId        = $c.id
        clientName      = $c.name
        clientStatus    = if ($c.clientStatus) { [string]$c.clientStatus } else { '(Blank)' }
        cuin            = $cuin
        sizeClass       = if ($sz) { $sz } else { 'Company Size Classification Pending Verification' }
        missingCount    = $miss.Count
        missingFields   = $miss.ToArray()
        completenessPct = [Math]::Round(((8 - $miss.Count) / 8) * 100)
    })
}

$rep = [PSCustomObject]@{
    generatedAt = $nowIso; readOnlyAudit = $true; recordsModified = 0
    summary = [PSCustomObject]@{
        totalClients = $clients.Count; missingCuin = $mc['CUIN / Incorporation No'];
        missingUbo = $mc['Beneficial Owners (UBO)']; sizePending = $mc['Size Class Pending']
    }
    missingCounts = [PSCustomObject]$mc
    clientGaps    = $gaps.ToArray()
}

$jsonPath = Join-Path $ReportDir "phase3_step2_corporate_gap_report.json"
$mdPath   = Join-Path $ReportDir "phase3_step2_corporate_gap_report.md"
[System.IO.File]::WriteAllText($jsonPath, ($rep | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))

$md = New-Object System.Text.StringBuilder
[void]$md.AppendLine("# Phase 3 Step 2 — Read-Only Corporate (SECP) Data Gap Report")
[void]$md.AppendLine("")
[void]$md.AppendLine("- **Generated (UTC):** $nowIso | **Records Modified:** 0")
[void]$md.AppendLine("")
[void]$md.AppendLine("| Field | Missing Count (of $($clients.Count)) |")
[void]$md.AppendLine("|---|---:|")
foreach ($kv in $mc.GetEnumerator()) { [void]$md.AppendLine("| $($kv.Key) | $($kv.Value) |") }
[System.IO.File]::WriteAllText($mdPath, $md.ToString(), [System.Text.UTF8Encoding]::new($false))

Write-Output "[CORPORATE GAP REPORT COMPLETE — 0 RECORDS MODIFIED]"
Write-Output "Total Clients: $($clients.Count) | Missing CUIN: $($mc['CUIN / Incorporation No']) | Missing UBO: $($mc['Beneficial Owners (UBO)']) | Size Pending: $($mc['Size Class Pending'])"
