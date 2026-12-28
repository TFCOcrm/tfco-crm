param(
    [string]$TargetDbPath = "D:\CRM_TFCO\data\database.staging.json"
)
$ErrorActionPreference = "Stop"
$nowIso = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$db = Get-Content -Path $TargetDbPath -Raw -Encoding UTF8 | ConvertFrom-Json

function New-CorpObl(
    [string]$oid, [string]$cat, [string]$actionType, [string]$title, [string]$structs, [string]$sizes,
    [string]$trigger, [string]$formName, [string]$formVer, [string]$freq, [string]$formula,
    [string]$startPos, [string]$exempt, [string]$docs, [string]$srcId, [string]$bindType, [bool]$isStarter = $false
) {
    return [PSCustomObject]@{
        id                  = "${oid}_v0.1"
        obligationId        = $oid
        version             = "0.1"
        category            = $cat
        actionType          = $actionType
        title               = $title
        legalStructures     = $structs
        sizeClasses         = $sizes
        legalProvision      = "" # Reviewer verifies exact section of Companies Act 2017 / CR 2024
        authority           = "SECP"
        triggerEvent        = $trigger
        formName            = $formName
        formVersion         = $formVer
        formEffectiveFrom   = ""
        frequency           = $freq
        deadlineFormula     = $formula
        startingPosition    = $startPos
        exemptionsNote      = $exempt
        requiredDocuments   = $docs
        penaltyProvision    = "" # Never invented
        effectiveFrom       = ""
        effectiveTo         = ""
        sourceId            = $srcId
        sourceBindingType   = $bindType
        isStarter           = $isStarter
        supersededBy        = $null
        preparerId          = "SYSTEM_PHASE3_SEED"
        preparerName        = "Phase 3 SECP Rule Seed"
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

$obls = @(
    # === 8 STARTING RULES TO VERIFY (ALL PENDING TECHNICAL REVIEW) ===
    (New-CorpObl "CORP-AGM-HELD"   "Annual" "Internal Action" "Hold Annual General Meeting (AGM — not SMCs)" "Private Limited|Public Unlisted|Public Listed|Section 42 Company" "All" "Financial Year-End / Incorporation" "Board & AGM Minutes (Internal)" "CA 2017" "Annual" "AGM_16M_OR_120D" "First within 16 months of incorporation; then yearly within 120 days of year-end" "Single Member Companies (SMCs) exempt from AGM" "Notice of AGM, Audited FS, Directors Report, Attendance & Minutes" "SECP-CA2017" "Binding" $true),
    (New-CorpObl "CORP-AR-AGM"     "Annual" "SECP Filing" "Annual Return (where AGM held)" "Private Limited|Public Unlisted|Public Listed|Section 42 Company" "All" "Actual AGM Held" "Form A / Form B" "CR 2024" "Annual" "DAYS_AFTER_AGM_30" "Within 30 days of the AGM" "See CORP-AR-NOCHG for no-change private <= Rs 3M / Form 24" "Updated Members/Shareholding List, Officer Particulars, Challan" "SECP-CR2024" "Binding" $true),
    (New-CorpObl "CORP-AR-NOAGM"   "Annual" "SECP Filing" "Annual Return (where no AGM is held or concluded)" "Private Limited|Public Unlisted|Public Listed|Section 42 Company|Single Member Company" "All" "Calendar Year-End (No AGM)" "Form A / Form B" "CR 2024" "Annual" "DAYS_AFTER_DEC31_30" "Within 30 days of 31 December" "SMCs & private <= Rs 3M with no change exempt (see CORP-AR-NOCHG)" "Members List as at 31 Dec, Challan" "SECP-CR2024" "Binding" $true),
    (New-CorpObl "CORP-AR-NOCHG"   "Annual" "SECP Filing" "No Change in Particulars Declaration (Form 24 vs <= Rs 3M exemption)" "Private Limited|Single Member Company" "All" "AGM / Year-End (No Change)" "Form 24" "CR 2024" "Annual" "NO_CHANGE_FORM24" "SMCs and private companies up to Rs 3 million paid-up: no return; larger private companies: Form 24" "Paid-up capital <= Rs 3M & SMCs exempt when no change" "Confirmation of No Change in Particulars, Form 24" "SECP-CR2024" "Binding" $true),
    (New-CorpObl "CORP-FS-LISTED"  "Annual" "SECP Filing" "Financial Statement Filing — Listed Companies" "Public Listed" "PIC" "Actual AGM Held" "Audited FS Filing (eZfile)" "CA 2017" "Annual" "DAYS_AFTER_AGM_30" "Within 30 days of the AGM" "None" "Signed Audited FS, Auditors Report, Directors Report, Statement of Compliance" "SECP-CA2017" "Binding" $true),
    (New-CorpObl "CORP-FS-OTHER"   "Annual" "SECP Filing" "Financial Statement Filing — Other Companies" "Private Limited|Single Member Company|Public Unlisted|Section 42 Company" "All" "Actual AGM Held" "Audited FS Filing (eZfile)" "CA 2017" "Annual" "DAYS_AFTER_AGM_15" "Within 15 days of the AGM; private companies up to Rs 10 million paid-up generally exempt" "Private companies with paid-up capital <= Rs 10M generally exempt (verify exceptions)" "Signed Audited FS, Auditors Report, Directors Report" "SECP-CA2017" "Binding" $true),
    (New-CorpObl "CORP-EVT-FORM9"  "Event"  "SECP Filing" "Change of Officers or Auditor (Form 9 — replaces Form 29)" "Private Limited|Single Member Company|Public Unlisted|Public Listed|Section 42 Company" "All" "Officer / Auditor Change" "Form 9 (replaces Form 29)" "CR 2024" "Event-Based" "EVENT_PLUS_15D" "Form 9 within 15 days" "None" "Board/AGM Resolution, Consent Form, Resignation Letter, CNIC/Passport" "SECP-CR2024" "Binding" $true),
    (New-CorpObl "CORP-EVT-UBO19"  "Event"  "SECP Filing" "Change in Beneficial Ownership Particulars (Form 19)" "Private Limited|Single Member Company|Public Unlisted|Public Listed|Section 42 Company" "All" "UBO Change Declaration" "Form 19" "CR 2024" "Event-Based" "EVENT_PLUS_15D" "Form 19 within 15 days of receiving the declaration" "Verify statutory exemptions under s.123A" "UBO Declaration (Form 18), Updated UBO Register, Form 19" "SECP-AMLCFT" "Binding" $true),

    # === 10 ADDITIONAL SEPARATE SHELLS (BLANK DEADLINES — NONE INVENTED) ===
    (New-CorpObl "CORP-EVT-OFFICE"  "Event" "SECP Filing" "Change of Registered Office Address" "Private Limited|Single Member Company|Public Unlisted|Public Listed|Section 42 Company" "All" "Registered Office Change" "Form 21 / CR 2024 equivalent" "Verify" "Event-Based" "" "Verify statutory deadline under Companies Act 2017 s.21 & CR 2024" "" "Board Resolution, Tenancy/Ownership Proof" "SECP-CR2024" "Binding" $false),
    (New-CorpObl "CORP-EVT-CAPITAL" "Event" "SECP Filing" "Share Allotment, Transfer & Capital Alteration" "Private Limited|Single Member Company|Public Unlisted|Public Listed" "All" "Share Allotment / Capital Change" "Form 3 / CR 2024 equivalent" "Verify" "Event-Based" "" "Verify statutory deadline under Companies Act 2017 & CR 2024" "" "Board/Special Resolution, Auditors Certificate, Bank Credit Proof" "SECP-CR2024" "Binding" $false),
    (New-CorpObl "CORP-EVT-CHARGES" "Event" "SECP Filing" "Registration, Modification & Satisfaction of Charges / Mortgages" "Private Limited|Single Member Company|Public Unlisted|Public Listed|Section 42 Company" "All" "Charge / Mortgage Event" "Form 10 / 16 / 17 (CR 2024)" "Verify" "Event-Based" "" "Verify statutory deadline under Companies Act 2017 s.100-109" "" "Charge Instrument, Bank NOC, Board Resolution" "SECP-CA2017" "Binding" $false),
    (New-CorpObl "CORP-EVT-NAME"    "Event" "SECP Filing" "Change of Name, Memorandum or Articles" "Private Limited|Single Member Company|Public Unlisted|Public Listed|Section 42 Company" "All" "Name / Constitution Change" "Special Resolution / Form 26" "Verify" "Event-Based" "" "Verify statutory filing window under Companies Act 2017" "" "Special Resolution, Amended MOA/AOA, SECP Approval" "SECP-CA2017" "Binding" $false),
    (New-CorpObl "CORP-GOV-REGS"    "Governance" "Internal Action" "Statutory Registers & Board / Shareholder Minutes" "Private Limited|Single Member Company|Public Unlisted|Public Listed|Section 42 Company" "All" "Ongoing / Annual" "Statutory Registers (Internal)" "CA 2017" "Ongoing" "" "Maintain up-to-date registers of members, directors, officers, UBOs, charges & minutes" "" "Bound/Electronic Registers & Signed Minutes" "SECP-CA2017" "Binding" $false),
    (New-CorpObl "CORP-GOV-CCG"     "Governance" "SECP Filing" "Listed Company Corporate Governance Compliance" "Public Listed" "PIC" "Annual / Quarterly" "Statement of Compliance (CCG)" "CCG 2019" "Annual" "" "Verify filing timeline under Listed Companies CCG Regulations 2019" "" "Statement of Compliance, Auditors Review Report" "SECP-CCG2019" "Binding" $false),
    (New-CorpObl "CORP-GOV-S42"     "Governance" "SECP Filing" "Section 42 Company Licence Conditions & Renewal" "Section 42 Company" "PIC" "Annual / Licence Expiry" "Section 42 Compliance / Renewal" "CR 2024" "Annual" "" "Verify licence renewal and annual compliance conditions under s.42 & CR 2024" "" "Audited FS, Licence Copy, Donor/Activity Compliance Report" "SECP-CA2017" "Binding" $false),
    (New-CorpObl "CORP-GOV-AML"     "Governance" "SECP Filing" "AML/CFT/CPF Compliance for SECP-Regulated Persons" "Private Limited|Public Unlisted|Public Listed|Section 42 Company" "All" "Annual / Ongoing" "AML/CFT Compliance Return" "SECP AML" "Annual" "" "Verify applicability & deadlines under SECP AML/CFT Regulations" "" "Risk Assessment, Compliance Officer Report, STR/CTR Logs" "SECP-AMLCFT" "Binding" $false),
    (New-CorpObl "CORP-LLP-ANN"     "Annual" "SECP Filing" "LLP Annual Return, Accounts & Partner Change Filings" "LLP" "All" "Year-End / Partner Change" "LLP Forms (LLP Regs 2018)" "LLP 2018" "Annual" "" "Verify deadlines under LLP Act 2017 & LLP Regulations 2018" "" "LLP Statement of Accounts, Partner Change Notice" "SECP-LLP2017" "Binding" $false),
    (New-CorpObl "CORP-FOR-EXIT"    "Foreign-Exit" "SECP Filing" "Foreign Company Filings, Inactive Status, Winding Up & Easy Exit" "Foreign Company / Branch|Private Limited|Single Member Company|Public Unlisted|Public Listed|Section 42 Company" "All" "Annual / Exit Event" "Foreign Co / Easy Exit Forms" "CR 2024" "Event-Based" "" "Verify statutory timelines under Part XII (Foreign Cos) & Easy Exit Regulations" "" "Global Audited FS, Local Agent Details, Solvency Declaration" "SECP-CA2017" "Binding" $false)
)

$db | Add-Member -NotePropertyName "corporateObligations" -NotePropertyValue $obls -Force
$tmp = "$TargetDbPath.cseed.tmp"
[System.IO.File]::WriteAllText($tmp, ($db | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
Move-Item $tmp $TargetDbPath -Force
Write-Output "[CORPORATE OBLIGATIONS SEEDED] Total=$($obls.Count) (Starters=8, Additional Shells=10, Approved=0, All Pending technical review)"
