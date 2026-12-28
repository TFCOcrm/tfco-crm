param(
    [string]$DbPath    = "D:\CRM_TFCO\data\database.json",
    [string]$BackupDir = "D:\CRM_TFCO\data\backups"
)

$ErrorActionPreference = "Stop"
$nowIso = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$today  = (Get-Date).ToString("yyyy-MM-dd")
$stamp  = Get-Date -Format "yyyyMMdd_HHmmss"

if (-not (Test-Path $BackupDir)) { New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null }
$backupPath = Join-Path $BackupDir "database_pre_aibot_$stamp.json"
Copy-Item -Path $DbPath -Destination $backupPath -Force
Write-Output "[BACKUP] Created pre-AI-Bot backup: $backupPath"

$db = Get-Content -Path $DbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$preC = @($db.clients | ForEach-Object { [string]$_.id })
$preU = @($db.users   | ForEach-Object { [string]$_.id })

$aiBotConfig = [PSCustomObject]@{
    botName          = "TFCO AI BOT"
    activationPhrase = "OK"
    voiceLanguage    = "en-US"
    ttsEnabled       = $false
    zeroEgress       = $true
    updatedAt        = $nowIso
}

$articles = @(
    [PSCustomObject]@{
        articleId = "KB-ST-REG"; version = "1.0"; title = "Sales Tax Registration (Federal FBR vs Provincial PRA/SRB/KPRA/BRA & ICT)";
        category = "Tax Registration"; status = "Approved"; sourceType = "Approved Internal Guidance";
        overview = "Sales tax registration in Pakistan depends on whether the client supplies taxable Goods (Federal — FBR under Sales Tax Act, 1990) or taxable Services (Provincial — PRA Punjab, SRB Sindh, KPRA KP, BRA Balochistan, or FBR-administered ICT Services Ordinance, 2001). Do not assume all sales tax registrations follow the same procedure.";
        eligibility = "Confirm whether the client deals in taxable Goods (manufacturers, importers, distributors, wholesalers, Tier-1 retailers) or taxable Services (confirm province/ICT of service provision and applicable statutory threshold).";
        authority = "FBR (Goods & ICT Services) / PRA (Punjab) / SRB (Sindh) / KPRA (KP) / BRA (Balochistan)";
        jurisdictionNote = "Clarify jurisdiction first: Federal Sales Tax on Goods (FBR IRIS) vs Provincial Sales Tax on Services (e-PRA / e-SRB / KPRA / BRA) vs Islamabad Capital Territory Services (FBR under ICT Ordinance, 2001).";
        requiredDocuments = @(
            "Valid NTN / IRIS Registration (for Federal & ICT)",
            "CNIC copies of Proprietor / Partners / Directors",
            "Bank Account Maintenance Certificate (business account)",
            "Electricity / Gas Utility Bill & Tenancy Agreement or Ownership Proof of business premises",
            "GPS-tagged photographs of business premises and machinery/signboard (where required by authority)",
            "Biometric verification at NADRA e-Sahulat (for Federal FBR)",
            "Certificate of Incorporation, MOA/AOA & Form A/9 (for Companies) or Partnership Deed & Form C (for AOPs)"
        );
        steps = @(
            "1. Confirm whether client requires Federal (Goods / ICT Services) or Provincial (PRA / SRB / KPRA / BRA) registration, or multiple registrations.",
            "2. Collect and verify all KYC, premises, utility bill, and bank maintenance documents.",
            "3. Submit registration application on the relevant portal (IRIS for FBR/ICT; e-PRA / e-SRB / KPRA / BRA for provincial services). Never store client portal passwords in CRM.",
            "4. Complete biometric verification / physical premises verification if triggered by the authority.",
            "5. Download STRN / Provincial Registration Certificate and record number, effective date, and evidence in CRM Tax Profile."
        );
        officialReferences = @(
            "Sales Tax Act, 1990 & Sales Tax Rules, 2006 (FBR)",
            "ICT (Tax on Services) Ordinance, 2001 (FBR-administered)",
            "Punjab Sales Tax on Services Act, 2012 (PRA) / Sindh Sales Tax on Services Act, 2011 (SRB) / KP Finance Act, 2013 (KPRA) / Balochistan STS Act, 2015 (BRA)"
        );
        estimatedTimeline = "Subject to authority verification and biometric/premises inspection (verify current processing window with relevant authority).";
        tfcoChecklist = @("Verify Client NTN & Legal Structure","Confirm Goods vs Services & Operating Provinces","Collect Premises & Bank Maintenance Proof","Confirm Engagement Letter & Fee","Record Verified Registration in Tax Compliance Module");
        relatedTemplates = @("Sales Tax Registration Document Request Checklist","TFCO Tax Advisory Engagement Letter");
        keywords = @("sales tax","strn","registration","gst","fbr","pra","srb","kpra","bra","ict","services tax","goods");
        triggerPhrases = @("OK Sales Tax Registration","Sales Tax Registration","STRN Registration");
        effectiveDate = "2026-07-01"; lastVerifiedDate = $today; reviewDate = "2027-06-30";
        preparerId = "SYSTEM_AIBOT_SEED"; reviewerId = "SYSTEM_APPROVED"; createdAt = $nowIso; updatedAt = $nowIso
    },
    [PSCustomObject]@{
        articleId = "KB-NTN-REG"; version = "1.0"; title = "NTN / Income Tax Registration Procedure (FBR IRIS)";
        category = "Tax Registration"; status = "Approved"; sourceType = "Approved Internal Guidance";
        overview = "National Tax Number (NTN) and IRIS enrollment procedure for Individuals, AOPs, Companies, and NPOs under the Income Tax Ordinance, 2001.";
        eligibility = "Applicable to persons deriving taxable income, companies incorporated under Companies Act 2017, AOPs, and persons required to file returns or obtain registration under ITO 2001.";
        authority = "Federal Board of Revenue (FBR)";
        jurisdictionNote = "Federal (All Pakistan — administered via FBR IRIS).";
        requiredDocuments = @(
            "CNIC / NICOP / Passport of Individual, Partners, or Principal Officer",
            "Active personal mobile number (registered in applicant's own CNIC) and email address",
            "Tenancy agreement or ownership document & recent utility bill of business premises",
            "Certificate of Incorporation, MOA/AOA (Companies) or Partnership Deed & Form C (AOPs)",
            "Letter of Authorization for Principal Officer (Companies / AOPs)"
        );
        steps = @(
            "1. Confirm taxpayer category (Individual, AOP, Company, NPO).",
            "2. Verify mobile SIM ownership and email access with client.",
            "3. Complete IRIS e-Enrollment (Form 181) and attach required statutory documents. Never store IRIS passwords or PINs in CRM.",
            "4. Obtain Taxpayer Registration Certificate (TRC) and verify ATL status.",
            "5. Record NTN, effective date, and TRC evidence in CRM Tax Profile."
        );
        officialReferences = @("Income Tax Ordinance, 2001 s.181 & Income Tax Rules, 2002");
        estimatedTimeline = "Typically immediate to a few working days upon complete documentation (verify current FBR processing).";
        tfcoChecklist = @("Collect CNIC & Contact Details","Verify Premises & Incorporation Docs","Record NTN & TRC in Tax Profile");
        relatedTemplates = @("NTN Client Information Sheet","Principal Officer Authority Letter");
        keywords = @("ntn","income tax registration","iris","181","taxpayer registration","trc");
        triggerPhrases = @("OK NTN","NTN Registration","NTN Procedure");
        effectiveDate = "2026-07-01"; lastVerifiedDate = $today; reviewDate = "2027-06-30";
        preparerId = "SYSTEM_AIBOT_SEED"; reviewerId = "SYSTEM_APPROVED"; createdAt = $nowIso; updatedAt = $nowIso
    },
    [PSCustomObject]@{
        articleId = "KB-CORP-INC"; version = "1.0"; title = "Company Incorporation Procedure (SECP eZfile)";
        category = "Corporate Formation"; status = "Approved"; sourceType = "Approved Internal Guidance";
        overview = "End-to-end procedure for incorporating a Private Limited Company, Single Member Company (SMC), Public Unlisted Company, Section 42 NPO, or LLP with SECP under the Companies Act, 2017 and Companies Regulations, 2024.";
        eligibility = "Promoters forming a new corporate entity in Pakistan (confirm minimum subscribers, directors, authorized capital, and any sector-specific NOC requirements such as NBFC/SBP/DRAP/PTA).";
        authority = "Securities and Exchange Commission of Pakistan (SECP)";
        jurisdictionNote = "Federal (SECP eZfile — verify Company Registration Office jurisdiction by registered office province).";
        requiredDocuments = @(
            "Three proposed company names (in order of preference)",
            "CNIC copies (or valid passports for foreign nationals) of all subscribers, directors, and Chief Executive",
            "Registered office address and principal line of business",
            "Authorized & paid-up share capital and shareholding breakdown",
            "Memorandum of Association (MOA) and Articles of Association (AOA)",
            "Nominee details & CNIC (mandatory for Single Member Companies)",
            "Sector NOC / Licence (if applicable — e.g., Section 42 licence prior to incorporation)"
        );
        steps = @(
            "1. Conduct name availability search and reserve approved company name on SECP eZfile.",
            "2. Draft Memorandum & Articles of Association aligned with principal line of business.",
            "3. Prepare incorporation application and statutory declarations under Companies Regulations, 2024.",
            "4. Pay SECP challan fees and submit application via eZfile (never store eZfile passwords/PINs in CRM).",
            "5. Obtain Certificate of Incorporation (CUIN), certified MOA/AOA, and set up Client Corporate Profile & UBO Register in CRM."
        );
        officialReferences = @("Companies Act, 2017 (Consolidated as amended)","Companies Regulations, 2024","LLP Act, 2017 & LLP Regulations, 2018");
        estimatedTimeline = "Standard online incorporation is typically processed within a few working days unless security clearance / sector NOC is required.";
        tfcoChecklist = @("Name Availability Check","KYC of Promoters & Directors","Draft MOA/AOA","SECP Fee Challan","Create CRM Corporate Profile & UBO Register");
        relatedTemplates = @("Company Incorporation KYC Questionnaire","Standard MOA/AOA Drafting Checklist");
        keywords = @("company incorporation","company formation","register company","secp","cuin","smc","private limited","llp","moa","aoa");
        triggerPhrases = @("OK Company Formation","Company Incorporation","Company Formation");
        effectiveDate = "2026-07-01"; lastVerifiedDate = $today; reviewDate = "2027-06-30";
        preparerId = "SYSTEM_AIBOT_SEED"; reviewerId = "SYSTEM_APPROVED"; createdAt = $nowIso; updatedAt = $nowIso
    },
    [PSCustomObject]@{
        articleId = "KB-AUDIT-PLAN"; version = "1.0"; title = "Audit Planning & Statutory Assurance Requirements";
        category = "Audit & Assurance"; status = "Approved"; sourceType = "Approved Internal Guidance";
        overview = "TFCO audit planning workflow aligned with International Standards on Auditing (ISAs) adopted by ICAP and Companies Act, 2017 statutory audit requirements.";
        eligibility = "Applicable to Statutory Audit, Internal Audit, and Review engagements accepted by TFCO.";
        authority = "ICAP / SECP / Audit Oversight Board (where applicable)";
        jurisdictionNote = "Pakistan (verify applicable reporting framework under Third Schedule & ICAP TR-5 Revised 2026).";
        requiredDocuments = @(
            "Signed Engagement Letter & Independence Declarations (ISQM 1 / ISA 220)",
            "Prior year audited financial statements & management letter",
            "Trial balance, general ledger, and draft financial statements",
            "Corporate profile, minutes of Board/AGM, and legal confirmations",
            "Entity understanding, materiality calculation & risk assessment working papers (ISA 315 / ISA 320)"
        );
        steps = @(
            "1. Complete client acceptance/continuance and independence sign-off.",
            "2. Confirm company size classification (Third Schedule) and applicable reporting framework (IFRS / IFRS for SMEs / AFRS).",
            "3. Perform risk assessment (ISA 315), set materiality (ISA 320), and design audit plan (ISA 300).",
            "4. Allocate staff budgeted hours in CRM Daily Planning and assign engagement tasks.",
            "5. Obtain Partner/Engagement Manager review before fieldwork execution."
        );
        officialReferences = @("ISA 300 / ISA 315 / ISA 320 / ISQM 1 (ICAP)","Companies Act, 2017 s.246-253");
        estimatedTimeline = "Complete planning sign-off prior to commencement of statutory audit fieldwork.";
        tfcoChecklist = @("Independence Sign-off","Engagement Letter","Third Schedule Framework Check","Materiality & Risk Assessment","Budgeted Hours Allocation");
        relatedTemplates = @("Audit Planning Memorandum","PBC (Provided By Client) Document Request List");
        keywords = @("audit","audit planning","isa","assurance","statutory audit","materiality","isqm","icap");
        triggerPhrases = @("OK Audit","Audit Planning","Audit Services");
        effectiveDate = "2026-07-01"; lastVerifiedDate = $today; reviewDate = "2027-06-30";
        preparerId = "SYSTEM_AIBOT_SEED"; reviewerId = "SYSTEM_APPROVED"; createdAt = $nowIso; updatedAt = $nowIso
    },
    [PSCustomObject]@{
        articleId = "KB-IFRS-STD"; version = "1.0"; title = "Accounting Standards & IFRS Overview (incl. IFRS 16 Leases)";
        category = "Accounting & IFRS"; status = "Approved"; sourceType = "Approved Internal Guidance";
        overview = "Guidance on Pakistan financial reporting frameworks (IFRS, IFRS for SMEs, Revised AFRS for SSEs) routed by Third Schedule & ICAP TR-5 (Revised 2026), including key standards such as IFRS 16 (Leases).";
        eligibility = "Determine applicable framework from the client's verified Third Schedule company size classification and SECP/SBP notifications.";
        authority = "ICAP / SECP / IASB (as notified in Pakistan)";
        jurisdictionNote = "Always verify SECP/SBP deferrals or exemptions in force for the client's reporting period before applying a standard.";
        requiredDocuments = @(
            "Verified Third Schedule Company Size Classification",
            "Lease agreements schedule & incremental borrowing rate working (for IFRS 16)",
            "Accounting policies note & prior year audited financial statements"
        );
        steps = @(
            "1. Verify the client's applicable reporting framework in CRM AI Compliance Profile.",
            "2. For IFRS 16 (Leases): identify lease contracts, assess lease term & discount rate, recognize Right-of-Use (ROU) asset and Lease Liability (subject to short-term / low-value exemptions where elected).",
            "3. Confirm any SECP/SBP notified deferrals or carve-outs for the reporting period.",
            "4. Document technical conclusions for Partner review."
        );
        officialReferences = @("IFRS 16 Leases (as notified by SECP)","ICAP Technical Release TR-5 (Revised 2026)","Third Schedule to Companies Act, 2017");
        estimatedTimeline = "Apply consistently for each financial reporting period beginning on or after effective notification date.";
        tfcoChecklist = @("Verify Reporting Framework","Check SECP/SBP Deferrals","Review Lease / Revenue / Financial Instrument Schedules");
        relatedTemplates = @("IFRS 16 Lease Liability & ROU Schedule","Financial Statement Disclosure Checklist");
        keywords = @("ifrs","ifrs 16","leases","accounting standards","afrs","smes","tr-5","financial reporting","rou");
        triggerPhrases = @("OK IFRS","Explain IFRS 16","Accounting Standards");
        effectiveDate = "2026-07-01"; lastVerifiedDate = $today; reviewDate = "2027-06-30";
        preparerId = "SYSTEM_AIBOT_SEED"; reviewerId = "SYSTEM_APPROVED"; createdAt = $nowIso; updatedAt = $nowIso
    },
    [PSCustomObject]@{
        articleId = "KB-SECP-COMP"; version = "1.0"; title = "SECP Corporate Compliance & Annual/Event Filings Overview";
        category = "SECP Compliance"; status = "Approved"; sourceType = "Approved Internal Guidance";
        overview = "Overview of annual corporate filings (AGM, Form A/B, Form 24 no-change declaration, Audited Financial Statements) and event-based filings (Form 9 officer/auditor changes, Form 19 UBO changes, registered office, capital, charges) under Companies Act, 2017 and Companies Regulations, 2024.";
        eligibility = "Applies to SECP-registered companies and LLPs based on verified Legal Structure, Paid-Up Capital (Rs 3M / Rs 10M thresholds), and confirmed corporate events.";
        authority = "SECP";
        jurisdictionNote = "Pakistan — check approved rules in the Corporate (SECP) tab for verified statutory deadlines.";
        requiredDocuments = @("AGM Notice & Signed Minutes","Signed Audited Financial Statements","Form A / B or Form 24","Form 9 & Consent/Resignation Letters","Form 18/19 UBO Declarations","SECP Challan & Acknowledgement");
        steps = @(
            "1. Verify Corporate Profile, CUIN, Paid-Up Capital, and UBO Register in Corporate (SECP) tab.",
            "2. Log actual AGM date and any event changes in Event Intake.",
            "3. Generate/refresh Corporate Calendar from approved Binding rules.",
            "4. File manually on eZfile and record SECP acknowledgement/challan evidence in CRM."
        );
        officialReferences = @("Companies Act, 2017 (Consolidated as amended)","Companies Regulations, 2024","LLP Act, 2017 & Regulations, 2018");
        estimatedTimeline = "Deadlines depend on actual AGM or triggering event date — verify in Corporate (SECP) Obligation Rules.";
        tfcoChecklist = @("Verify CUIN & Paid-Up Capital","Record Actual AGM Date","Check UBO Register (Form 19)","Record SECP Acknowledgement");
        relatedTemplates = @("Annual SECP Filing Checklist","Form 9 Officer Change Checklist");
        keywords = @("secp","corporate compliance","agm","form 9","form 19","form 24","form a","ubo","beneficial ownership","annual return");
        triggerPhrases = @("OK SECP","SECP Filings","Corporate Compliance");
        effectiveDate = "2026-07-01"; lastVerifiedDate = $today; reviewDate = "2027-06-30";
        preparerId = "SYSTEM_AIBOT_SEED"; reviewerId = "SYSTEM_APPROVED"; createdAt = $nowIso; updatedAt = $nowIso
    }
)

$commands = @(
    [PSCustomObject]@{ commandId="CMD-01"; triggerPhrase="OK Sales Tax Registration"; actionType="OPEN_ARTICLE"; targetId="KB-ST-REG";    description="Open Sales Tax Registration Procedure (Federal vs Provincial)"; active=$true; createdBy="SYSTEM"; createdAt=$nowIso },
    [PSCustomObject]@{ commandId="CMD-02"; triggerPhrase="OK NTN";                    actionType="OPEN_ARTICLE"; targetId="KB-NTN-REG";   description="Open NTN Registration Procedure"; active=$true; createdBy="SYSTEM"; createdAt=$nowIso },
    [PSCustomObject]@{ commandId="CMD-03"; triggerPhrase="OK Company Formation";      actionType="OPEN_ARTICLE"; targetId="KB-CORP-INC";  description="Open Company Incorporation Procedure"; active=$true; createdBy="SYSTEM"; createdAt=$nowIso },
    [PSCustomObject]@{ commandId="CMD-04"; triggerPhrase="OK Audit";                  actionType="OPEN_ARTICLE"; targetId="KB-AUDIT-PLAN";description="Open Audit Services & Planning Knowledge"; active=$true; createdBy="SYSTEM"; createdAt=$nowIso },
    [PSCustomObject]@{ commandId="CMD-05"; triggerPhrase="OK IFRS";                   actionType="OPEN_ARTICLE"; targetId="KB-IFRS-STD";  description="Open Accounting Standards & IFRS Knowledge"; active=$true; createdBy="SYSTEM"; createdAt=$nowIso },
    [PSCustomObject]@{ commandId="CMD-06"; triggerPhrase="OK SECP";                   actionType="OPEN_ARTICLE"; targetId="KB-SECP-COMP"; description="Open Corporate Compliance Knowledge"; active=$true; createdBy="SYSTEM"; createdAt=$nowIso }
)

if (-not ($db.PSObject.Properties.Name -contains "aiBotConfig"))         { $db | Add-Member -NotePropertyName "aiBotConfig"         -NotePropertyValue $aiBotConfig -Force }
if (-not ($db.PSObject.Properties.Name -contains "aiKnowledgeArticles") -or @($db.aiKnowledgeArticles).Count -eq 0) { $db | Add-Member -NotePropertyName "aiKnowledgeArticles" -NotePropertyValue $articles -Force }
if (-not ($db.PSObject.Properties.Name -contains "aiCommands") -or @($db.aiCommands).Count -eq 0)                   { $db | Add-Member -NotePropertyName "aiCommands"          -NotePropertyValue $commands -Force }
if (-not ($db.PSObject.Properties.Name -contains "aiFeedback"))          { $db | Add-Member -NotePropertyName "aiFeedback"          -NotePropertyValue @() -Force }
if (-not ($db.PSObject.Properties.Name -contains "aiActivityLogs"))      { $db | Add-Member -NotePropertyName "aiActivityLogs"      -NotePropertyValue @() -Force }

$tmp = "$DbPath.aibot.tmp"
[System.IO.File]::WriteAllText($tmp, ($db | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
Move-Item $tmp $DbPath -Force

$vDb = Get-Content -Path $DbPath -Raw -Encoding UTF8 | ConvertFrom-Json
Write-Output "[TFCO AI BOT MIGRATION COMPLETE]"
Write-Output "Clients Identical : $(($preC -join ',') -eq (@($vDb.clients | ForEach-Object { [string]$_.id }) -join ',')) ($(@($vDb.clients).Count))"
Write-Output "Users Identical   : $(($preU -join ',') -eq (@($vDb.users   | ForEach-Object { [string]$_.id }) -join ',')) ($(@($vDb.users).Count))"
Write-Output "Seeded            : KnowledgeArticles=$(@($vDb.aiKnowledgeArticles).Count), Commands=$(@($vDb.aiCommands).Count)"
