# ============================================================================
# TFCO Corporate Compliance Module — Third Schedule Size Classification Engine
# & Latest Filed Return Reconciliation Engine (Phase 3 Step 2)
#
# Strict Rules:
#   1. Never classify a company from its name or industry.
#   2. If required inputs are missing/unverified OR the Third Schedule rule is
#      unverified, display: "Company Size Classification Pending Verification".
#   3. Always show exact figures used, rule version, and criterion met.
#   4. Reconcile corporate profile against latest filed returns and show diffs
#      for human review — NEVER auto-overwrite.
# ============================================================================

function Invoke-EvaluateCompanySize($corpProfile, [bool]$thirdScheduleVerified = $false, [string]$ruleVersion = "Third Schedule (Companies Act 2017 — Pending Technical Verification)") {
    $pendingLabel = "Company Size Classification Pending Verification"
    if ($null -eq $corpProfile) {
        return [PSCustomObject]@{
            classification = $pendingLabel
            isPending      = $true
            ruleVersion    = $ruleVersion
            criterionMet   = "Corporate profile not yet populated."
            figuresUsed    = [PSCustomObject]@{}
            missingInputs  = @("legalStructure","listedStatus","publicInterestStatus","paidUpCapitalPkr","turnoverPkr","employeeCount")
        }
    }

    $ls = [string]$corpProfile.legalStructure
    if ($ls -in @('LLP', 'AOP / Partnership', 'Sole Proprietorship', 'Trust')) {
        return [PSCustomObject]@{
            classification = "Not Applicable ($ls — Non-Company)"
            isPending      = $false
            ruleVersion    = $ruleVersion
            criterionMet   = "Third Schedule company-size classification applies to companies under Companies Act 2017."
            figuresUsed    = [PSCustomObject]@{ legalStructure = $ls }
            missingInputs  = @()
        }
    }

    $listed = [string]$corpProfile.listedStatus
    $pic    = [string]$corpProfile.publicInterestStatus
    $paidUp = $corpProfile.paidUpCapitalPkr
    $turn   = $corpProfile.turnoverPkr
    $assets = $corpProfile.totalAssetsPkr
    $emps   = $corpProfile.employeeCount

    $figures = [PSCustomObject]@{
        legalStructure       = $ls
        listedStatus         = $listed
        publicInterestStatus = $pic
        paidUpCapitalPkr     = $paidUp
        turnoverPkr          = $turn
        totalAssetsPkr       = $assets
        employeeCount        = $emps
    }

    $missing = @()
    if ([string]::IsNullOrWhiteSpace($ls)) { $missing += "legalStructure" }
    if ([string]::IsNullOrWhiteSpace($listed) -or $listed -eq 'Unknown') { $missing += "listedStatus" }
    if ([string]::IsNullOrWhiteSpace($pic) -or $pic -eq 'Unknown') { $missing += "publicInterestStatus" }

    # If the Third Schedule rule itself is not yet verified by TFCO technical reviewer, NEVER issue a final classification
    if (-not $thirdScheduleVerified) {
        return [PSCustomObject]@{
            classification = $pendingLabel
            isPending      = $true
            ruleVersion    = $ruleVersion
            criterionMet   = "Third Schedule thresholds require TFCO reviewer verification before issuing binding size classifications."
            figuresUsed    = $figures
            missingInputs  = $missing
        }
    }

    # Verified Third Schedule evaluation (PIC -> LSC -> MSC -> SSC)
    if ($listed -eq 'Listed' -or $pic -eq 'Yes' -or $ls -eq 'Section 42 Company') {
        $reason = if ($listed -eq 'Listed') { "Listed company (Third Schedule PIC)" } elseif ($ls -eq 'Section 42 Company') { "Section 42 NPO company (Third Schedule PIC)" } else { "Public Interest / SECP-licensed PIC" }
        return [PSCustomObject]@{ classification = "PIC (Public Interest Company)"; isPending = $false; ruleVersion = $ruleVersion; criterionMet = $reason; figuresUsed = $figures; missingInputs = @() }
    }

    # For non-PIC companies, require paid-up capital, turnover, and employee count
    if ($null -eq $paidUp -or "$paidUp" -eq "") { $missing += "paidUpCapitalPkr" }
    if ($null -eq $turn   -or "$turn"   -eq "") { $missing += "turnoverPkr" }
    if ($null -eq $emps   -or "$emps"   -eq "") { $missing += "employeeCount" }
    if ($missing.Count -gt 0) {
        return [PSCustomObject]@{
            classification = $pendingLabel
            isPending      = $true
            ruleVersion    = $ruleVersion
            criterionMet   = "Incomplete verified financial/headcount figures: $($missing -join ', ')"
            figuresUsed    = $figures
            missingInputs  = $missing
        }
    }

    $p = [double]$paidUp; $t = [double]$turn; $e = [int]$emps
    # Standard Third Schedule thresholds (verified version):
    # LSC: paid-up >= Rs 200M OR turnover >= Rs 1,000M OR employees > 750
    if ($p -ge 200000000 -or $t -ge 1000000000 -or $e -gt 750) {
        return [PSCustomObject]@{ classification = "LSC (Large Sized Company)"; isPending = $false; ruleVersion = $ruleVersion; criterionMet = "Paid-up >= Rs 200M, Turnover >= Rs 1B, or Employees > 750"; figuresUsed = $figures; missingInputs = @() }
    }
    # SSC: paid-up <= Rs 10M AND turnover <= Rs 100M AND employees <= 250 (private company)
    if ($ls -in @('Private Limited','Single Member Company') -and $p -le 10000000 -and $t -le 100000000 -and $e -le 250) {
        return [PSCustomObject]@{ classification = "SSC (Small Sized Company)"; isPending = $false; ruleVersion = $ruleVersion; criterionMet = "Private company with Paid-up <= Rs 10M, Turnover <= Rs 100M, Employees <= 250"; figuresUsed = $figures; missingInputs = @() }
    }
    return [PSCustomObject]@{ classification = "MSC (Medium Sized Company)"; isPending = $false; ruleVersion = $ruleVersion; criterionMet = "Non-PIC, Non-LSC, exceeds SSC criteria"; figuresUsed = $figures; missingInputs = @() }
}

function Compare-CorporateProfileToFiledReturn($corpProfile) {
    # Shows differences between current corporateProfile and latestFiledReturnSnapshot — NEVER overwrites!
    $diffs = New-Object System.Collections.ArrayList
    if ($null -eq $corpProfile -or -not ($corpProfile.PSObject.Properties.Name -contains 'latestFiledReturnSnapshot') -or $null -eq $corpProfile.latestFiledReturnSnapshot) {
        return @()
    }
    $snap = $corpProfile.latestFiledReturnSnapshot
    $pairs = @(
        @{ key='registeredOffice'; label='Registered Office' },
        @{ key='paidUpCapitalPkr'; label='Paid-Up Capital (PKR)' },
        @{ key='chiefExecutive';   label='Chief Executive' },
        @{ key='auditor';          label='Auditor' },
        @{ key='lastAgmDate';      label='Last AGM Date' }
    )
    foreach ($pr in $pairs) {
        $cur = if ($corpProfile.PSObject.Properties.Name -contains $pr.key) { ([string]$corpProfile.($pr.key)).Trim() } else { "" }
        $fil = if ($snap.PSObject.Properties.Name -contains $pr.key) { ([string]$snap.($pr.key)).Trim() } else { "" }
        if (-not [string]::IsNullOrWhiteSpace($fil) -and $cur -ne $fil) {
            [void]$diffs.Add([PSCustomObject]@{
                field        = $pr.label
                profileValue = if ($cur) { $cur } else { '(Blank)' }
                filedValue   = $fil
                note         = "Difference detected between Corporate Profile and Latest Filed Return — review manually (not auto-overwritten)"
            })
        }
    }
    return $diffs.ToArray()
}
