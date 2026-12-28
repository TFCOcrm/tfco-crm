param(
    [string]$DbPath    = "D:\CRM_TFCO\data\database.json",
    [string]$ReportDir = "D:\CRM_TFCO\migrations"
)

$ErrorActionPreference = "Stop"
$nowIso = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")

# Strictly READ-ONLY: modifies 0 client records; never infers registrations from legal form!
$db = Get-Content -Path $DbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$clients = @($db.clients)

$gaps = New-Object System.Collections.ArrayList
$likelyDuties = New-Object System.Collections.ArrayList
$missingCounts = [ordered]@{
    'NTN'                        = 0
    'Federal STRN'               = 0
    'Provincial / ICT Sales Tax' = 0
    'Taxpayer Category'          = 0
    'Tax Year Type'              = 0
    'ATL Status'                 = 0
    'Withholding Agent Status'   = 0
}
$taxEngagedCount = 0

foreach ($c in $clients) {
    $tp = if ($c.PSObject.Properties.Name -contains 'taxProfile' -and $null -ne $c.taxProfile) { $c.taxProfile } else { $null }
    $cp = if ($c.PSObject.Properties.Name -contains 'complianceProfile' -and $null -ne $c.complianceProfile) { $c.complianceProfile } else { $null }

    $hasTaxSvc = ($null -ne $c.services -and $c.services.PSObject.Properties.Name -contains 'tax' -and $c.services.tax -eq $true)
    if ($hasTaxSvc) { $taxEngagedCount++ }

    $ntn = if ($tp -and $tp.ntn) { [string]$tp.ntn } else { [string]$c.ntn }
    $strn = if ($tp -and $tp.federalStrn) { [string]$tp.federalStrn } else { [string]$c.strn }
    $ictReg = if ($tp -and $tp.ictServicesReg) { [string]$tp.ictServicesReg } else { "" }
    $provRegs = if ($tp -and $tp.provincialRegs) { @($tp.provincialRegs) } else { @() }
    $cat = if ($tp -and $tp.taxpayerCategory) { [string]$tp.taxpayerCategory } else { "" }
    $tyType = if ($tp -and $tp.taxYearType) { [string]$tp.taxYearType } else { "" }
    $atl = if ($tp -and $tp.atlStatus -and $tp.atlStatus -ne 'Unknown') { [string]$tp.atlStatus } else { "" }
    $wht = if ($tp -and $tp.withholdingAgent -and $tp.withholdingAgent -ne 'Unknown') { [string]$tp.withholdingAgent } else { "" }

    $miss = New-Object System.Collections.ArrayList
    if ([string]::IsNullOrWhiteSpace($ntn)) { [void]$miss.Add('NTN'); $missingCounts['NTN']++ }
    if ([string]::IsNullOrWhiteSpace($strn)) { [void]$miss.Add('Federal STRN'); $missingCounts['Federal STRN']++ }
    if ([string]::IsNullOrWhiteSpace($ictReg) -and $provRegs.Count -eq 0) { [void]$miss.Add('Provincial / ICT Sales Tax'); $missingCounts['Provincial / ICT Sales Tax']++ }
    if ([string]::IsNullOrWhiteSpace($cat)) { [void]$miss.Add('Taxpayer Category'); $missingCounts['Taxpayer Category']++ }
    if ([string]::IsNullOrWhiteSpace($tyType)) { [void]$miss.Add('Tax Year Type'); $missingCounts['Tax Year Type']++ }
    if ([string]::IsNullOrWhiteSpace($atl)) { [void]$miss.Add('ATL Status'); $missingCounts['ATL Status']++ }
    if ([string]::IsNullOrWhiteSpace($wht)) { [void]$miss.Add('Withholding Agent Status'); $missingCounts['Withholding Agent Status']++ }

    # Flag likely duty to register (without inferring registration!)
    if ($hasTaxSvc -and [string]::IsNullOrWhiteSpace($ntn)) {
        [void]$likelyDuties.Add([PSCustomObject]@{
            clientId = $c.id; clientName = $c.name; clientStatus = [string]$c.clientStatus;
            flag = "Tax engagement active in CRM but NTN is missing — verify registration / likely duty to register"
        })
    }
    $supplyType = if ($cp -and $cp.PSObject.Properties.Name -contains 'supply_type') { [string]$cp.supply_type.value } else { "" }
    if ($supplyType -in @('Goods', 'Both') -and [string]::IsNullOrWhiteSpace($strn)) {
        [void]$likelyDuties.Add([PSCustomObject]@{
            clientId = $c.id; clientName = $c.name; clientStatus = [string]$c.clientStatus;
            flag = "Profile shows taxable Goods supply without Federal STRN — verify sales tax registration threshold"
        })
    }
    if ($supplyType -in @('Services', 'Both') -and [string]::IsNullOrWhiteSpace($ictReg) -and $provRegs.Count -eq 0) {
        [void]$likelyDuties.Add([PSCustomObject]@{
            clientId = $c.id; clientName = $c.name; clientStatus = [string]$c.clientStatus;
            flag = "Profile shows taxable Services without ICT/Provincial Sales Tax registration — verify applicable authority (FBR-ICT / PRA / SRB / KPRA / BRA)"
        })
    }

    [void]$gaps.Add([PSCustomObject]@{
        clientId        = $c.id
        clientName      = $c.name
        clientStatus    = if ([string]::IsNullOrWhiteSpace([string]$c.clientStatus)) { '(Blank)' } else { [string]$c.clientStatus }
        hasTaxEngagement = $hasTaxSvc
        ntn             = $ntn
        federalStrn     = $strn
        provincialCount = $provRegs.Count + $(if ($ictReg) { 1 } else { 0 })
        missingCount    = $miss.Count
        missingFields   = $miss.ToArray()
        completenessPct = [Math]::Round(((7 - $miss.Count) / 7) * 100)
    })
}

$report = [PSCustomObject]@{
    generatedAt     = $nowIso
    readOnlyAudit   = $true
    recordsModified = 0
    summary = [PSCustomObject]@{
        totalClients          = $clients.Count
        taxEngagedClients     = $taxEngagedCount
        missingNtn            = $missingCounts['NTN']
        missingFederalStrn    = $missingCounts['Federal STRN']
        missingProvOrIct      = $missingCounts['Provincial / ICT Sales Tax']
        likelyDutyFlagsCount  = $likelyDuties.Count
    }
    missingCounts = [PSCustomObject]$missingCounts
    likelyDuties  = $likelyDuties.ToArray()
    clientGaps    = $gaps.ToArray()
}

if (-not (Test-Path $ReportDir)) { New-Item -ItemType Directory -Path $ReportDir -Force | Out-Null }
$jsonPath = Join-Path $ReportDir "phase2_step2_tax_gap_report.json"
$mdPath   = Join-Path $ReportDir "phase2_step2_tax_gap_report.md"
[System.IO.File]::WriteAllText($jsonPath, ($report | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))

$md = New-Object System.Text.StringBuilder
[void]$md.AppendLine("# Phase 2 Step 2 — Read-Only Tax Registration Data Gap Report")
[void]$md.AppendLine("")
[void]$md.AppendLine("- **Generated (UTC):** $nowIso")
[void]$md.AppendLine("- **Records Modified Automatically:** 0 (Registrations are never inferred from legal form)")
[void]$md.AppendLine("")
[void]$md.AppendLine("| Metric | Count |")
[void]$md.AppendLine("|---|---:|")
[void]$md.AppendLine("| Total Clients Audited | $($clients.Count) |")
[void]$md.AppendLine("| Clients with Tax Engagement Flagged | $taxEngagedCount |")
[void]$md.AppendLine("| Missing NTN | $($missingCounts['NTN']) |")
[void]$md.AppendLine("| Missing Federal STRN | $($missingCounts['Federal STRN']) |")
[void]$md.AppendLine("| Missing Provincial / ICT Sales Tax Reg | $($missingCounts['Provincial / ICT Sales Tax']) |")
[void]$md.AppendLine("| Likely Registration Duty Flags | $($likelyDuties.Count) |")
[System.IO.File]::WriteAllText($mdPath, $md.ToString(), [System.Text.UTF8Encoding]::new($false))

Write-Output "[TAX REGISTRATION GAP REPORT COMPLETE — 0 RECORDS MODIFIED]"
Write-Output "Total Clients     : $($clients.Count) (Tax Engaged: $taxEngagedCount)"
Write-Output "Missing NTN       : $($missingCounts['NTN']) | Missing STRN: $($missingCounts['Federal STRN']) | Missing Prov/ICT: $($missingCounts['Provincial / ICT Sales Tax'])"
Write-Output "Likely Duty Flags : $($likelyDuties.Count)"
Write-Output "JSON Report       : $jsonPath"
Write-Output "Markdown Report   : $mdPath"
