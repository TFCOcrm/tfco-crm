param(
    [string]$TargetDbPath = "D:\CRM_TFCO\data\database.staging.json"
)

$ErrorActionPreference = "Stop"
$nowIso = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")

$db = Get-Content -Path $TargetDbPath -Raw -Encoding UTF8 | ConvertFrom-Json

function New-TaxObl(
    [string]$oid, [string]$taxType, [string]$dutyType, [string]$title,
    [string]$authority, [string]$jurisdiction, [string]$cats, [string]$freq,
    [string]$periodRule, [string]$formula, [string]$startNote, [string]$filingMethod,
    [string]$docs, [string]$sourceId, [int]$sourceRank, [bool]$firstWave = $false
) {
    return [PSCustomObject]@{
        id                  = "${oid}_v0.1"
        obligationId        = $oid
        version             = "0.1"
        taxType             = $taxType
        dutyType            = $dutyType
        title               = $title
        legalProvision      = "" # Left blank until technical reviewer verifies exact section
        authority           = $authority
        taxpayerCategories  = $cats
        jurisdiction        = $jurisdiction
        conditions          = @()
        frequency           = $freq
        taxPeriodRule       = $periodRule
        dueDateFormula      = $formula
        startingDateToVerify = $startNote
        holidayRule         = "" # Applied ONLY where a cited provision/notification allows it
        effectiveFrom       = ""
        effectiveTo         = ""
        filingMethod        = $filingMethod
        requiredDocuments   = $docs
        penaltyProvision    = "" # Never invented; reviewer verifies exact penalty section
        sourceId            = $sourceId
        sourceRank          = $sourceRank
        firstWave           = $firstWave
        supersededBy        = $null
        preparerId          = "SYSTEM_PHASE2_SEED"
        preparerName        = "Phase 2 Obligation Seed"
        reviewerId          = ""
        reviewerName        = ""
        reviewDate          = ""
        evidenceRef         = ""
        reviewNote          = ""
        approvalStatus      = "Pending technical review"
        createdAt           = $nowIso
        updatedAt           = $nowIso
    }
}

$obligations = @(
    # === FIRST WAVE OF 7 OBLIGATIONS TO VERIFY (ALL PENDING TECHNICAL REVIEW) ===
    (New-TaxObl "TAX-IT-RET-SPEC" "Income Tax" "Filing" "Income tax return (Individuals, AOPs & companies with year ending 1 Jul - 31 Dec)" "FBR" "Federal" "Individual|AOP / Partnership|Private Limited|Single Member Company|Public Unlisted|Public Listed|NPO / Section 42|Trust|Foreign Company / Branch" "Annual" "Tax Year (year-end 1 Jul - 31 Dec)" "ANNUAL_SEP_30" "30 September after the year-end" "IRIS Portal (Manual filing by staff)" "Audited/Unaudited FS, Tax Computation, WHT Challans, Bank Statements" "FBR-ITO2001" 1 $true),
    (New-TaxObl "TAX-IT-RET-NORM" "Income Tax" "Filing" "Income tax return (Companies with year ending 1 Jan - 30 Jun)" "FBR" "Federal" "Private Limited|Single Member Company|Public Unlisted|Public Listed|NPO / Section 42|Foreign Company / Branch" "Annual" "Tax Year (year-end 1 Jan - 30 Jun)" "ANNUAL_DEC_31" "31 December" "IRIS Portal (Manual filing by staff)" "Audited Financial Statements, Tax Computation, Deferred Tax & WHT Reconciliations" "FBR-ITO2001" 1 $true),
    (New-TaxObl "TAX-IT-ADV-CO"   "Income Tax" "Payment" "Advance tax payment (Companies & AOPs, June year-end)" "FBR" "Federal" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Foreign Company / Branch" "Quarterly" "Q1-Q4 of Tax Year" "QTR_ADV_CO" "25 September, 25 December, 25 March, 15 June" "PSID / CPR Payment (Manual)" "Quarterly Turnover Estimate, Prior Tax Ratio, WHT Credits" "FBR-ITO2001" 1 $true),
    (New-TaxObl "TAX-IT-ADV-IND"  "Income Tax" "Payment" "Advance tax payment (Individuals)" "FBR" "Federal" "Individual" "Quarterly" "Q1-Q4 of Tax Year" "QTR_ADV_IND" "15th of September, December, March and June" "PSID / CPR Payment (Manual)" "Latest Assessed Tax / Estimated Income" "FBR-ITO2001" 1 $true),
    (New-TaxObl "TAX-IT-WHT-165"  "Income Tax" "Statement" "Withholding tax statement (Section 165)" "FBR" "Federal" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|NPO / Section 42|Trust|Foreign Company / Branch" "Quarterly" "Calendar Quarter" "QTR_FOLLOWING_20" "20th of the month after each quarter" "IRIS Portal (Manual filing by staff)" "Party-wise Deduction Ledger, CPRs, Salary Sheet" "FBR-ITO2001" 1 $true),
    (New-TaxObl "TAX-ST-PAY-FED"  "Sales Tax"  "Payment" "Federal sales tax payment (separate from return filing)" "FBR" "Federal" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Individual|Foreign Company / Branch" "Monthly" "Calendar Month" "MONTHLY_FOLLOWING_15" "15th of the following month" "PSID / CPR Payment (Manual)" "Sales & Purchase Registers, Input/Output Tax Working" "FBR-STA1990" 1 $true),
    (New-TaxObl "TAX-ST-RET-FED"  "Sales Tax"  "Filing" "Federal sales tax return & invoice annexures (separate from payment)" "FBR" "Federal" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Individual|Foreign Company / Branch" "Monthly" "Calendar Month" "MONTHLY_FOLLOWING_18" "18th of the following month" "IRIS / e-FBR Portal (Manual filing)" "CPR, Annex-A/C Invoices, Stock/Debit/Credit Notes" "FBR-STA1990" 1 $true),

    # === ADDITIONAL SEPARATE DUTIES (UNVERIFIED SHELLS — NO DATES INVENTED) ===
    (New-TaxObl "TAX-IT-WEALTH"   "Income Tax" "Filing" "Wealth statement & reconciliation" "FBR" "Federal" "Individual" "Annual" "Tax Year" "" "Verify statutory due date against Income Tax Ordinance 2001" "IRIS Portal" "Personal Assets/Liabilities, Bank Statements, Expense Summary" "FBR-ITO2001" 1 $false),
    (New-TaxObl "TAX-IT-WHT-DEP"  "Income Tax" "Payment" "Withholding tax deposit (deducted tax remittance)" "FBR" "Federal" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|NPO / Section 42|Trust|Foreign Company / Branch" "Event-Based" "Within statutory days of deduction" "" "Verify statutory deposit timeline under Income Tax Rules 2002" "PSID / CPR Payment" "Vendor Invoices, Payment Vouchers, Tax Deduction Schedule" "FBR-ITO2001" 1 $false),
    (New-TaxObl "TAX-ICT-PAY"     "ICT Services Tax" "Payment" "ICT sales tax on services payment (FBR-administered)" "FBR" "ICT" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Individual|Foreign Company / Branch" "Monthly" "Calendar Month" "" "Verify statutory payment date under ICT (Tax on Services) Ordinance 2001" "PSID / CPR Payment" "ICT Services Invoices, Output Tax Summary" "FBR-ICT2001" 1 $false),
    (New-TaxObl "TAX-ICT-RET"     "ICT Services Tax" "Filing" "ICT sales tax on services return (FBR-administered)" "FBR" "ICT" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Individual|Foreign Company / Branch" "Monthly" "Calendar Month" "" "Verify statutory filing date under ICT (Tax on Services) Ordinance 2001" "IRIS / e-FBR Portal" "CPR, ICT Service Invoice Annexure" "FBR-ICT2001" 1 $false),
    (New-TaxObl "TAX-PRA-PAY"     "Provincial Sales Tax" "Payment" "Punjab (PRA) sales tax on services payment" "PRA" "Punjab" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Individual|Foreign Company / Branch" "Monthly" "Calendar Month" "" "Verify statutory payment date under Punjab Sales Tax on Services Act 2012" "e-PRA PSID / CPR" "Punjab Services Invoices, Input Adjustment Working" "PRA-PSTS2012" 1 $false),
    (New-TaxObl "TAX-PRA-RET"     "Provincial Sales Tax" "Filing" "Punjab (PRA) sales tax on services return" "PRA" "Punjab" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Individual|Foreign Company / Branch" "Monthly" "Calendar Month" "" "Verify statutory filing date under Punjab Sales Tax on Services Act 2012" "e-PRA Portal" "CPR, PRA Annexures" "PRA-PSTS2012" 1 $false),
    (New-TaxObl "TAX-SRB-PAY"     "Provincial Sales Tax" "Payment" "Sindh (SRB) sales tax on services payment" "SRB" "Sindh" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Individual|Foreign Company / Branch" "Monthly" "Calendar Month" "" "Verify statutory payment date under Sindh Sales Tax on Services Act 2011" "e-SRB PSID / CPR" "Sindh Services Invoices, Input Adjustment Working" "SRB-SSTS2011" 1 $false),
    (New-TaxObl "TAX-SRB-RET"     "Provincial Sales Tax" "Filing" "Sindh (SRB) sales tax on services return" "SRB" "Sindh" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Individual|Foreign Company / Branch" "Monthly" "Calendar Month" "" "Verify statutory filing date under Sindh Sales Tax on Services Act 2011" "e-SRB Portal" "CPR, SRB Annexures" "SRB-SSTS2011" 1 $false),
    (New-TaxObl "TAX-KPRA-PAY"    "Provincial Sales Tax" "Payment" "KP (KPRA) sales tax on services payment" "KPRA" "KP" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Individual|Foreign Company / Branch" "Monthly" "Calendar Month" "" "Verify statutory payment date under KP Finance Act 2013" "KPRA Portal PSID" "KP Services Invoices" "KPRA-FA2013" 1 $false),
    (New-TaxObl "TAX-KPRA-RET"    "Provincial Sales Tax" "Filing" "KP (KPRA) sales tax on services return" "KPRA" "KP" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Individual|Foreign Company / Branch" "Monthly" "Calendar Month" "" "Verify statutory filing date under KP Finance Act 2013" "KPRA Portal" "CPR, KPRA Annexures" "KPRA-FA2013" 1 $false),
    (New-TaxObl "TAX-BRA-PAY"     "Provincial Sales Tax" "Payment" "Balochistan (BRA) sales tax on services payment" "BRA" "Balochistan" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Individual|Foreign Company / Branch" "Monthly" "Calendar Month" "" "Verify statutory payment date under Balochistan Sales Tax on Services Act 2015" "BRA PSID" "Balochistan Services Invoices" "BRA-BSTS2015" 1 $false),
    (New-TaxObl "TAX-BRA-RET"     "Provincial Sales Tax" "Filing" "Balochistan (BRA) sales tax on services return" "BRA" "Balochistan" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Individual|Foreign Company / Branch" "Monthly" "Calendar Month" "" "Verify statutory filing date under Balochistan Sales Tax on Services Act 2015" "BRA Portal" "CPR, BRA Annexures" "BRA-BSTS2015" 1 $false),
    (New-TaxObl "TAX-FED-RET"     "FED" "Filing" "Federal Excise Duty (FED) return & payment review" "FBR" "Federal" "Private Limited|Single Member Company|Public Unlisted|Public Listed|AOP / Partnership|Foreign Company / Branch" "Monthly" "Calendar Month" "" "Verify statutory dates under Federal Excise Act 2005" "IRIS / e-FBR Portal" "Excisable Goods/Services Schedule, CPR" "FBR-FEA2005" 1 $false)
)

$db | Add-Member -NotePropertyName "taxObligations" -NotePropertyValue $obligations -Force
$tmp = "$TargetDbPath.seed.tmp"
[System.IO.File]::WriteAllText($tmp, ($db | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
Move-Item -Path $tmp -Destination $TargetDbPath -Force

Write-Output "[TAX OBLIGATIONS SEEDED] Total=$($obligations.Count) (First Wave=7, Additional Separate Payment/Filing Shells=13, Approved=0, All Pending technical review)"
