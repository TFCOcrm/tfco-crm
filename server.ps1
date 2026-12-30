param(
    [int]$Port = 8080,
    [string]$BindHost = "localhost",
    [switch]$OpenBrowser
)

$ErrorActionPreference = "Stop"

$RootDir   = Split-Path -Parent $MyInvocation.MyCommand.Path
$PublicDir = Join-Path $RootDir "public"
$DataDir   = Join-Path $RootDir "data"
$BackupDir = Join-Path $DataDir "backups"
$DbFile    = Join-Path $DataDir "database.json"

if (-not (Test-Path $DataDir))   { New-Item -ItemType Directory -Path $DataDir   -Force | Out-Null }
if (-not (Test-Path $BackupDir)) { New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null }

# Load Phase 1 Core AI Compliance deterministic engine & zero-egress AI assistant
$ComplianceEnginePath = Join-Path $RootDir "engine\compliance_engine.ps1"
if (Test-Path $ComplianceEnginePath) { . $ComplianceEnginePath }
$ComplianceAiPath = Join-Path $RootDir "engine\compliance_ai_assistant.ps1"
if (Test-Path $ComplianceAiPath) { . $ComplianceAiPath }
$TaxCalendarEnginePath = Join-Path $RootDir "engine\tax_calendar_engine.ps1"
if (Test-Path $TaxCalendarEnginePath) { . $TaxCalendarEnginePath }
$TaxAiAssistantPath = Join-Path $RootDir "engine\tax_ai_assistant.ps1"
if (Test-Path $TaxAiAssistantPath) { . $TaxAiAssistantPath }
$CorpSizeEnginePath = Join-Path $RootDir "engine\corporate_size_engine.ps1"
if (Test-Path $CorpSizeEnginePath) { . $CorpSizeEnginePath }
$CorpCalEnginePath = Join-Path $RootDir "engine\corporate_calendar_engine.ps1"
if (Test-Path $CorpCalEnginePath) { . $CorpCalEnginePath }
$CorpAiPath = Join-Path $RootDir "engine\corporate_ai_assistant.ps1"
if (Test-Path $CorpAiPath) { . $CorpAiPath }
$AiBotEnginePath = Join-Path $RootDir "engine\tfco_ai_bot_engine.ps1"
if (Test-Path $AiBotEnginePath) { . $AiBotEnginePath }
$AiGuidedFlowPath = Join-Path $RootDir "engine\tfco_guided_flow.ps1"
if (Test-Path $AiGuidedFlowPath) { . $AiGuidedFlowPath }
$AiRagProviderPath = Join-Path $RootDir "engine\tfco_rag_provider.ps1"
if (Test-Path $AiRagProviderPath) { . $AiRagProviderPath }
$MobileAttEnginePath = Join-Path $RootDir "engine\mobile_attendance_engine.ps1"
if (Test-Path $MobileAttEnginePath) { . $MobileAttEnginePath }
$RbacEnginePath = Join-Path $RootDir "engine\rbac_hierarchy_engine.ps1"
if (Test-Path $RbacEnginePath) { . $RbacEnginePath }
$AuthMgmtEnginePath = Join-Path $RootDir "engine\auth_management_engine.ps1"
if (Test-Path $AuthMgmtEnginePath) { . $AuthMgmtEnginePath }

# --- Crypto Helpers (SHA-256 salted password hashing) ---
function New-Salt {
    $bytes = New-Object byte[] 16
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    return [Convert]::ToBase64String($bytes)
}

function Get-PasswordHash([string]$Password, [string]$Salt) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes("$Salt`:$Password")
        for ($i = 0; $i -lt 5000; $i++) {
            $bytes = $sha.ComputeHash($bytes)
        }
        return [Convert]::ToBase64String($bytes)
    } finally { $sha.Dispose() }
}

function New-SessionToken {
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    return ([BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

# --- Role Permissions Matrix (Enforced at API & Database layer — NOT just UI) ---
# Administrator: exclusive user management; Partner/ED: full ops + leave approval; HR (E): staff & HR tasks only; ACAT: zero financial/ownership access
$RolePerms = @{
    "Administrator"    = @("dashboard","clients","clients:write","clients:import","ownership:manage","compliance","compliance:config","engagements","engagements:write","quotations","quotations:write","quotations:approve","tasks","tasks:write","tasks:approve","calendar","planning","staff","staff:hr:view","timesheets","timesheets:approve","leave","leave:approve:hr-exception","invoices","invoices:write","receipts","receipts:write","recon","referrals","referrals:write","referrals:approve","reports","alerts","users","users:manage","audit","settings","backup")
    "Partner"          = @("dashboard","clients","clients:write","clients:import","ownership:manage","compliance","compliance:config","engagements","engagements:write","quotations","quotations:write","quotations:approve","tasks","tasks:write","tasks:approve","calendar","planning","staff","staff:hr:view","timesheets","timesheets:approve","leave","leave:approve:hr-exception","invoices","invoices:write","receipts","receipts:write","recon","referrals","referrals:write","referrals:approve","reports","alerts","audit")
    "Executive Director"= @("dashboard","clients","clients:write","clients:import","ownership:manage","compliance","compliance:config","engagements","engagements:write","quotations","quotations:write","quotations:approve","tasks","tasks:write","tasks:approve","calendar","planning","staff","staff:hr:view","timesheets","timesheets:approve","leave","invoices","invoices:write","receipts","receipts:write","recon","referrals","referrals:write","referrals:approve","reports","alerts","audit")
    "Manager"          = @("dashboard","clients","clients:write","clients:import","compliance","engagements","engagements:write","quotations","quotations:write","tasks","tasks:write","tasks:approve","calendar","staff","timesheets","timesheets:approve","leave","reports:ops","alerts")
    "HR Officer"       = @("dashboard","staff","staff:hr","staff:hr:view","tasks","tasks:hr","calendar","timesheets","leave","leave:approve","reports:hr","alerts")
    "Supervisor"       = @("dashboard","clients","compliance","engagements","tasks","tasks:write","tasks:approve","calendar","planning","staff:self","timesheets","leave","reports:ops","alerts")
    "Senior Associate" = @("dashboard","clients","compliance","engagements","tasks","tasks:write","calendar","staff:self","timesheets","leave","reports:ops","alerts")
    "Associate"        = @("dashboard","clients:assigned","compliance","engagements:assigned","tasks","tasks:write","calendar","staff:self","timesheets","leave","alerts")
    "Accounts Officer" = @("dashboard","clients","calendar","staff:self","timesheets","leave","invoices","invoices:write","receipts","receipts:write","recon","reports","alerts")
}

function Get-EmpCategory([string]$StaffId, [string]$Role) {
    $sid = ([string]$StaffId).Trim().ToUpperInvariant()
    if ($sid.StartsWith("ADMIN") -or $sid.StartsWith("SYS") -or $Role -eq "Administrator") { return "ADMIN" }
    if ($sid.StartsWith("P-") -or $sid -match "^P\d" -or $Role -eq "Partner") { return "P" }
    if ($sid.StartsWith("D-") -or $sid -match "^D\d" -or $Role -eq "Executive Director") { return "D" }
    if ($sid.StartsWith("E-") -or $sid -match "^E\d" -or $Role -eq "HR Officer") { return "E" }
    return "ACAT"
}

function Test-Perm($User, [string]$Perm) {
    if ($null -eq $User) { return $false }
    $list = $RolePerms[$User.role]
    if ($null -eq $list) { return $false }
    return ($list -contains $Perm)
}

# --- In-Memory Session Store ---
$Sessions = @{}

function New-DefaultUsers {
    $defs = @(
        @{ id="usr-admin";   username="admin";    fullName="Tanveer Faisal (Admin)"; email="admin@tfco.pk";    role="Administrator";    pass="Admin@123" },
        @{ id="usr-partner"; username="partner";  fullName="Faisal Mehmood, FCA";    email="partner@tfco.pk";  role="Partner";          pass="Partner@123" },
        @{ id="usr-manager"; username="manager";  fullName="Usman Tariq, ACA";       email="manager@tfco.pk";  role="Manager";          pass="Manager@123" },
        @{ id="usr-senior";  username="senior";   fullName="Ayesha Siddiqui";        email="senior@tfco.pk";   role="Senior Associate"; pass="Senior@123" },
        @{ id="usr-assoc";   username="associate";fullName="Bilal Ahmed";            email="assoc@tfco.pk";    role="Associate";        pass="Assoc@123" },
        @{ id="usr-accts";   username="accounts"; fullName="Sana Khan";              email="accounts@tfco.pk"; role="Accounts Officer"; pass="Accounts@123" }
    )
    $out = @()
    foreach ($d in $defs) {
        $salt = New-Salt
        $hash = Get-PasswordHash $d.pass $salt
        $out += [ordered]@{
            id           = $d.id
            username     = $d.username
            fullName     = $d.fullName
            email        = $d.email
            role         = $d.role
            passwordSalt = $salt
            passwordHash = $hash
            active       = $true
            createdAt    = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
        }
    }
    return $out
}

function Get-DefaultTaxRules {
    return @(
        [ordered]@{ id="tax-ict-15";  name="ICT Sales Tax on Services (15%)"; authority="FBR / ICT"; rate=15; notes="Islamabad Capital Territory services tax"; active=$true },
        [ordered]@{ id="tax-pra-16";  name="PRA Punjab Sales Tax on Services (16%)"; authority="PRA"; rate=16; notes="Punjab Revenue Authority standard rate"; active=$true },
        [ordered]@{ id="tax-srb-15";  name="SRB Sindh Sales Tax on Services (15%)"; authority="SRB"; rate=15; notes="Sindh Revenue Board standard rate"; active=$true },
        [ordered]@{ id="tax-kpra-15"; name="KPRA KP Sales Tax on Services (15%)"; authority="KPRA"; rate=15; notes="Khyber Pakhtunkhwa Revenue Authority"; active=$true },
        [ordered]@{ id="tax-zero-0";  name="Exempt / Export of Services (0%)"; authority="FBR"; rate=0; notes="Zero-rated or tax-exempt advisory services"; active=$true }
    )
}

function Get-DefaultComplianceRules {
    return @(
        [ordered]@{ id="cr-inc-co";   category="FBR Income Tax"; code="FBR-ITR-CO";  label="Corporate Income Tax Return (Jun FYE)";    hint="Default 31 Dec (or 30 Sep for Dec FYE)"; ruleType="fixed_month_day"; fixedMonth=12; fixedDay=31; offsetDays=0; active=$true },
        [ordered]@{ id="cr-inc-ind";  category="FBR Income Tax"; code="FBR-ITR-IND"; label="Individual / AOP Income Tax Return";        hint="Default 30 Sep each year";               ruleType="fixed_month_day"; fixedMonth=9;  fixedDay=30; offsetDays=0; active=$true },
        [ordered]@{ id="cr-wht-mon";  category="Withholding Tax";code="FBR-WHT-M";   label="Monthly Withholding Tax Deposit & Statement"; hint="Due 15th of following month";          ruleType="monthly_day";     fixedMonth=0;  fixedDay=15; offsetDays=0; active=$true },
        [ordered]@{ id="cr-st-mon";   category="Sales Tax";      code="FBR-STR-M";   label="Monthly Sales Tax Return (FBR/PRA/SRB)";   hint="Due 15th (reconcile by 12th)";           ruleType="monthly_day";     fixedMonth=0;  fixedDay=15; offsetDays=0; active=$true },
        [ordered]@{ id="cr-secp-agm"; category="SECP Filings";   code="SECP-AGM";    label="Annual General Meeting (AGM)";              hint="Within 120 days of financial year end";  ruleType="offset_pe";       fixedMonth=0;  fixedDay=0;  offsetDays=120; active=$true },
        [ordered]@{ id="cr-secp-ar";  category="SECP Filings";   code="SECP-FORM-A"; label="SECP Annual Return & Audited Accounts";     hint="Within 30 days of AGM";                  ruleType="agm_offset";      fixedMonth=0;  fixedDay=0;  offsetDays=30; active=$true },
        [ordered]@{ id="cr-fs-prep";  category="Financial Reporting"; code="FS-IFRS"; label="Financial Statements Preparation (IFRS)";  hint="Within 45 days of period end";           ruleType="offset_pe";       fixedMonth=0;  fixedDay=0;  offsetDays=45; active=$true }
    )
}

function Ensure-DbSchema($Db) {
    $changed = $false
    if (-not ($Db.PSObject.Properties.Name -contains "users") -or $null -eq $Db.users -or @($Db.users).Count -eq 0) {
        $Db | Add-Member -NotePropertyName "users" -NotePropertyValue (New-DefaultUsers) -Force
        $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "engagements") -or $null -eq $Db.engagements) {
        $engs = @(
            [ordered]@{
                id = "eng-abc-audit-2026"
                code = "ENG-2026-0001"
                clientId = "abc-qtmh"
                serviceType = "External Audit"
                title = "Statutory Audit FY 2026"
                partner = "Faisal Mehmood, FCA"
                manager = "Usman Tariq, ACA"
                staffIds = @("usr-senior","usr-assoc")
                startDate = "2026-05-01"
                deadline = "2026-10-07"
                billingType = "Annual"
                feeAmount = 25000
                currency = "PKR"
                status = "In Progress"
                progressPct = 35
                deliverables = @(
                    [ordered]@{ title="Audit Planning Memo & PBC List"; done=$true },
                    [ordered]@{ title="Draft Financial Statements & Management Letter"; done=$false },
                    [ordered]@{ title="Signed Independent Auditor's Report"; done=$false }
                )
                notes = "Annual statutory audit under Companies Act 2017."
            }
        )
        $Db | Add-Member -NotePropertyName "engagements" -NotePropertyValue $engs -Force
        $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "tasks") -or $null -eq $Db.tasks) {
        $tasks = @(
            [ordered]@{
                id = "tsk-abc-01"
                clientId = "abc-qtmh"
                engagementId = "eng-abc-audit-2026"
                title = "Complete bank confirmations & trial balance review"
                description = "Obtain direct bank confirmations and tie out year-end trial balance."
                assignedTo = "usr-senior"
                assignedBy = "usr-manager"
                priority = "High"
                dueDate = "2026-12-28"
                status = "In Progress"
                completionPct = 60
                workLogs = @(
                    [ordered]@{ date="2026-12-22"; hours=3.5; note="Sent bank confirmation letters and reconciled cash ledger."; user="Ayesha Siddiqui" }
                )
                reviewerId = "usr-manager"
                reviewNotes = ""
                reviewedAt = ""
            }
        )
        $Db | Add-Member -NotePropertyName "tasks" -NotePropertyValue $tasks -Force
        $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "auditLogs") -or $null -eq $Db.auditLogs) {
        $Db | Add-Member -NotePropertyName "auditLogs" -NotePropertyValue @(
            [ordered]@{
                id = "aud-init"
                timestamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                userId = "system"
                userName = "System"
                userRole = "Administrator"
                action = "SYSTEM_INIT"
                entity = "database"
                entityId = "v2"
                details = "Upgraded CRM_TFCO database to Practice Management System v2."
            }
        ) -Force
        $changed = $true
    }
    if (-not ($Db.settings.PSObject.Properties.Name -contains "taxRules") -or $null -eq $Db.settings.taxRules -or @($Db.settings.taxRules).Count -eq 0) {
        $Db.settings | Add-Member -NotePropertyName "taxRules" -NotePropertyValue (Get-DefaultTaxRules) -Force
        $changed = $true
    }
    if (-not ($Db.settings.PSObject.Properties.Name -contains "complianceRules") -or $null -eq $Db.settings.complianceRules -or @($Db.settings.complianceRules).Count -eq 0) {
        $Db.settings | Add-Member -NotePropertyName "complianceRules" -NotePropertyValue (Get-DefaultComplianceRules) -Force
        $changed = $true
    }
    if (-not ($Db.settings.PSObject.Properties.Name -contains "strn")) {
        $Db.settings | Add-Member -NotePropertyName "strn" -NotePropertyValue "" -Force
        $changed = $true
    }
    if (-not ($Db.settings.PSObject.Properties.Name -contains "logoDataUri")) {
        $Db.settings | Add-Member -NotePropertyName "logoDataUri" -NotePropertyValue "" -Force
        $changed = $true
    }
    # --- Safe Migration for Modules 1-6 (Zero fake sample data) ---
    if (-not ($Db.PSObject.Properties.Name -contains "referralPartners")) {
        $Db | Add-Member -NotePropertyName "referralPartners" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "referralAgreements")) {
        $Db | Add-Member -NotePropertyName "referralAgreements" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "commissionLedger")) {
        $Db | Add-Member -NotePropertyName "commissionLedger" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "commissionPayments")) {
        $Db | Add-Member -NotePropertyName "commissionPayments" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "clientOwners") -or @($Db.clientOwners).Count -eq 0) {
        $owners = @(
            [ordered]@{ id="own-p01"; code="OWN-01"; name="Khwaja Tanveer Ali Mir"; category="Partner"; designation="Managing Partner"; active=$true },
            [ordered]@{ id="own-p02"; code="OWN-02"; name="Faisal Noman"; category="Partner"; designation="Partner"; active=$true },
            [ordered]@{ id="own-d01"; code="OWN-03"; name="Khalid Hameed Awan"; category="Executive Director"; designation="Executive Director"; active=$true },
            [ordered]@{ id="own-firm"; code="OWN-04"; name="Tanveer Faisal & Co."; category="Firm"; designation="Firm Owned"; active=$true }
        )
        $Db | Add-Member -NotePropertyName "clientOwners" -NotePropertyValue $owners -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "ownershipHistory")) {
        $Db | Add-Member -NotePropertyName "ownershipHistory" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "calendarTasks")) {
        $Db | Add-Member -NotePropertyName "calendarTasks" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "importHistory")) {
        $Db | Add-Member -NotePropertyName "importHistory" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.settings.PSObject.Properties.Name -contains "referralSettings")) {
        $Db.settings | Add-Member -NotePropertyName "referralSettings" -NotePropertyValue ([ordered]@{
            maxYears = 3; year1Pct = 20; year2Pct = 15; year3Pct = 10; expiryNotifyDays = 30
            defaultBasis = "Total Fee"; excludeTax = $true; excludeReimb = $true; postExpiryReceipts = "exclude"
        }) -Force; $changed = $true
    }
    if (-not ($Db.settings.PSObject.Properties.Name -contains "completenessConfig")) {
        $Db.settings | Add-Member -NotePropertyName "completenessConfig" -NotePropertyValue ([ordered]@{
            company    = @("name","ntn","secpRegNo","registeredAddress","contactName","contactEmail","ownerId","relationshipManager")
            individual = @("name","ntn","registeredAddress","contactName","contactEmail","ownerId","relationshipManager")
            aop        = @("name","ntn","registeredAddress","contactName","contactEmail","ownerId","relationshipManager")
            foreign    = @("name","registeredAddress","contactName","contactEmail","ownerId","relationshipManager")
        }) -Force; $changed = $true
    }
    # --- Safe v4 Migration: Quotations, Time Entries, Monthly Timesheets, Leave Management ---
    if (-not ($Db.PSObject.Properties.Name -contains "quotations")) {
        $Db | Add-Member -NotePropertyName "quotations" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "quotationTemplates")) {
        $Db | Add-Member -NotePropertyName "quotationTemplates" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "timeEntries")) {
        $Db | Add-Member -NotePropertyName "timeEntries" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "monthlyTimesheets")) {
        $Db | Add-Member -NotePropertyName "monthlyTimesheets" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "leaveApplications")) {
        $Db | Add-Member -NotePropertyName "leaveApplications" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "dailyPlanning")) {
        $Db | Add-Member -NotePropertyName "dailyPlanning" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "googleSyncLogs")) {
        $Db | Add-Member -NotePropertyName "googleSyncLogs" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "bankStatements")) {
        $Db | Add-Member -NotePropertyName "bankStatements" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "reconciliationLogs")) {
        $Db | Add-Member -NotePropertyName "reconciliationLogs" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.PSObject.Properties.Name -contains "hrCorrectionRequests")) {
        $Db | Add-Member -NotePropertyName "hrCorrectionRequests" -NotePropertyValue @() -Force; $changed = $true
    }
    if (-not ($Db.settings.PSObject.Properties.Name -contains "googleSync")) {
        $Db.settings | Add-Member -NotePropertyName "googleSync" -NotePropertyValue ([ordered]@{
            planningSheetId   = "1YSiV09E5XzW_gWYaF9gbBwZ_bMD2od9tAoN6RuB8Gkg"
            timesheetFolderId = "1JC9JAqArA_fg4VqA9rhqSttt6xvFTXFy"
            syncTimePkt       = "08:00"
            standardDailyHrs  = 8
            twoWaySyncEnabled = $false
        }) -Force; $changed = $true
    }
    if (-not ($Db.settings.PSObject.Properties.Name -contains "leavePolicy")) {
        $Db.settings | Add-Member -NotePropertyName "leavePolicy" -NotePropertyValue ([ordered]@{
            annualEntitlement = 14; sickEntitlement = 8; casualEntitlement = 8
            categories = @("Annual Leave","Sick Leave","Casual Leave","Emergency Leave","Unpaid Leave","Other")
        }) -Force; $changed = $true
    }
    if (-not ($Db.settings.PSObject.Properties.Name -contains "quotationCategories")) {
        $Db.settings | Add-Member -NotePropertyName "quotationCategories" -NotePropertyValue @(
            "Statutory Audit","Internal Audit","Taxation Services","Accounting & Bookkeeping",
            "Financial Reporting","Corporate Advisory","Business Advisory","Other Professional Assignments"
        ) -Force; $changed = $true
    }
    # Ensure existing users have empCategory, department, leaveOpening, and correct D-01 / E-03 roles
    foreach ($u in @($Db.users)) {
        if ($null -eq $u) { continue }
        if ($u.staffId -eq "D-01" -and $u.role -eq "Partner") { $u.role = "Executive Director"; $changed = $true }
        if ($u.staffId -eq "E-03" -and $u.role -eq "Manager") { $u.role = "HR Officer"; $changed = $true }
        $cat = Get-EmpCategory $u.staffId $u.role
        if (-not ($u.PSObject.Properties.Name -contains "empCategory") -or $u.empCategory -ne $cat) {
            $u | Add-Member -NotePropertyName "empCategory" -NotePropertyValue $cat -Force; $changed = $true
        }
        if (-not ($u.PSObject.Properties.Name -contains "department")) {
            $dept = if ($cat -eq "E") { "HR & Administration" } elseif ($cat -eq "P" -or $cat -eq "D") { "Management" } elseif ($cat -eq "ADMIN") { "IT & Admin" } else { "Audit & Assurance" }
            $u | Add-Member -NotePropertyName "department" -NotePropertyValue $dept -Force; $changed = $true
        }
        if (-not ($u.PSObject.Properties.Name -contains "leaveOpening")) {
            $u | Add-Member -NotePropertyName "leaveOpening" -NotePropertyValue 0 -Force; $changed = $true
        }
        if (-not ($u.PSObject.Properties.Name -contains "missingDocs")) {
            $u | Add-Member -NotePropertyName "missingDocs" -NotePropertyValue "" -Force; $changed = $true
        }
    }
    if ($changed) {
        Write-DbRaw ($Db | ConvertTo-Json -Depth 25)
    }
    return $Db
}

function Read-DbRaw {
    if (-not (Test-Path $DbFile)) {
        $seed = [ordered]@{
            version   = 2
            updatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
            settings  = [ordered]@{
                name            = "Tanveer Faisal & Co., Chartered Accountants"
                logoDataUri     = ""
                address         = "Office # 3144, 3rd Floor, WTC, GIGA Mall"
                ntn             = "I331923-3"
                strn            = ""
                email           = ""
                phone           = ""
                currency        = "PKR"
                invPrefix       = "INV"
                rctPrefix       = "RCT"
                terms           = 30
                taxPct          = 15
                defaultTaxId    = "tax-ict-15"
                footer          = "Please quote the invoice number with your payment."
                accounts        = @()
                taxRules        = (Get-DefaultTaxRules)
                complianceRules = (Get-DefaultComplianceRules)
            }
            users       = (New-DefaultUsers)
            clients     = @()
            engagements = @()
            tasks       = @()
            invoices    = @()
            receipts    = @()
            auditLogs   = @()
        } | ConvertTo-Json -Depth 25
        Write-DbRaw $seed
    }
    return [System.IO.File]::ReadAllText($DbFile, [System.Text.UTF8Encoding]::new($false))
}

function Read-Db {
    $db = (Read-DbRaw | ConvertFrom-Json)
    return (Ensure-DbSchema $db)
}

function Write-DbRaw([string]$JsonText) {
    $tmp = "$DbFile.tmp"
    $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
    [System.IO.File]::WriteAllText($tmp, $JsonText, $utf8NoBom)
    Move-Item -Path $tmp -Destination $DbFile -Force
}

function Save-DbBackup {
    if (Test-Path $DbFile) {
        $stamp = (Get-Date).ToString("yyyyMMdd-HHmmss")
        $dest  = Join-Path $BackupDir "database-$stamp.json"
        Copy-Item -Path $DbFile -Destination $dest -Force
        $old = Get-ChildItem -Path $BackupDir -Filter "database-*.json" | Sort-Object LastWriteTime -Descending | Select-Object -Skip 30
        foreach ($f in $old) { Remove-Item -Path $f.FullName -Force -ErrorAction SilentlyContinue }
    }
}

function Add-AuditLog($Db, $User, [string]$Action, [string]$Entity, [string]$EntityId, [string]$Details) {
    $logs = [System.Collections.ArrayList]@()
    foreach ($x in @($Db.auditLogs)) { if ($null -ne $x) { [void]$logs.Add($x) } }
    $entry = [ordered]@{
        id        = "aud-" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString()
        timestamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
        userId    = if ($User) { $User.id } else { "anonymous" }
        userName  = if ($User) { $User.fullName } else { "Anonymous" }
        userRole  = if ($User) { $User.role } else { "" }
        action    = $Action
        entity    = $Entity
        entityId  = $EntityId
        details   = $Details
    }
    $logs.Insert(0, $entry)
    if ($logs.Count -gt 1000) { $logs.RemoveRange(1000, $logs.Count - 1000) }
    $Db.auditLogs = @($logs)
}

function Get-SafeUsers($Db, $Requester) {
    $canHrView = ($null -ne $Requester) -and ((Test-Perm $Requester "staff:hr") -or (Test-Perm $Requester "staff:hr:view"))
    $out = @()
    foreach ($u in @($Db.users)) {
        if ($null -eq $u) { continue }
        $isSelf = ($null -ne $Requester) -and ($u.id -eq $Requester.id)
        $showSens = $canHrView -or $isSelf
        $out += [ordered]@{
            id                     = $u.id
            staffId                = $u.staffId
            empCategory            = if ($u.empCategory) { $u.empCategory } else { Get-EmpCategory $u.staffId $u.role }
            username               = $u.username
            fullName               = $u.fullName
            designation            = $u.designation
            department             = $u.department
            email                  = $u.email
            mobile                 = $u.mobile
            role                   = $u.role
            employmentStatus       = $u.employmentStatus
            joiningDate            = $u.joiningDate
            commencementDate       = $u.commencementDate
            probationPeriod        = $u.probationPeriod
            confirmationDate       = $u.confirmationDate
            completionDate         = $u.completionDate
            trainingDuration       = $u.trainingDuration
            reportingManager       = $u.reportingManager
            employmentHistory      = $u.employmentHistory
            leaveOpening           = if ($null -ne $u.leaveOpening) { $u.leaveOpening } else { 0 }
            leaveAnnual            = if ($null -ne $u.leaveAnnual) { $u.leaveAnnual } else { 14 }
            leaveCasual            = if ($null -ne $u.leaveCasual) { $u.leaveCasual } else { 8 }
            leaveSick              = if ($null -ne $u.leaveSick) { $u.leaveSick } else { 8 }
            leaveCarryForward      = if ($null -ne $u.leaveCarryForward) { $u.leaveCarryForward } else { 0 }
            leaveAdjustment        = if ($null -ne $u.leaveAdjustment) { $u.leaveAdjustment } else { 0 }
            # Confidential HR fields protected at API level (HR Officer, Admin/P/D read-only, or self only)
            dob                    = if ($showSens) { $u.dob } else { "" }
            cnic                   = if ($showSens) { $u.cnic } else { "" }
            residentialAddress     = if ($showSens) { $u.residentialAddress } else { "" }
            emergencyContact       = if ($showSens) { $u.emergencyContact } else { "" }
            educationalQual        = if ($showSens) { $u.educationalQual } else { "" }
            professionalQual       = if ($showSens) { $u.professionalQual } else { "" }
            professionalMembership = if ($showSens) { $u.professionalMembership } else { "" }
            missingDocs            = if ($showSens) { $u.missingDocs } else { "" }
            supportingDocs         = if ($showSens -and $u.supportingDocs) { @($u.supportingDocs) } else { @() }
            hrChangeHistory        = if ($showSens -and $u.hrChangeHistory) { @($u.hrChangeHistory) } else { @() }
            active                 = [bool]$u.active
            deleted                = [bool]$u.deleted
            createdAt              = $u.createdAt
        }
    }
    return $out
}

function Get-AuthUser($Req, $Db) {
    $token = $Req.Headers["X-Auth-Token"]
    if ([string]::IsNullOrWhiteSpace($token)) {
        $auth = $Req.Headers["Authorization"]
        if ($auth -and $auth.StartsWith("Bearer ")) { $token = $auth.Substring(7).Trim() }
    }
    if ([string]::IsNullOrWhiteSpace($token)) { return $null }
    $sess = $Sessions[$token]
    if ($null -eq $sess) { return $null }
    if ($sess.expires -lt (Get-Date)) {
        $Sessions.Remove($token)
        return $null
    }
    $u = @($Db.users) | Where-Object { $_.id -eq $sess.userId -and $_.active } | Select-Object -First 1
    return $u
}

function Get-RequestBody($Request) {
    $reader = [System.IO.StreamReader]::new($Request.InputStream, [System.Text.Encoding]::UTF8)
    try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
}

function Send-Response($Response, [int]$StatusCode, [string]$ContentType, [byte[]]$Bytes) {
    $Response.StatusCode = $StatusCode
    $Response.ContentType = $ContentType
    $Response.Headers.Add("Cache-Control", "no-store")
    $Response.Headers.Add("Access-Control-Allow-Origin", "*")
    $Response.Headers.Add("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
    $Response.Headers.Add("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Auth-Token")
    $Response.ContentLength64 = $Bytes.Length
    $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
    $Response.OutputStream.Close()
}

function Send-Json($Response, [int]$StatusCode, [string]$JsonString) {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($JsonString)
    Send-Response $Response $StatusCode "application/json; charset=utf-8" $bytes
}

function Get-MimeType([string]$Ext) {
    switch ($Ext.ToLowerInvariant()) {
        ".html" { return "text/html; charset=utf-8" }
        ".css"  { return "text/css; charset=utf-8" }
        ".js"   { return "application/javascript; charset=utf-8" }
        ".json"        { return "application/json; charset=utf-8" }
        ".webmanifest" { return "application/manifest+json; charset=utf-8" }
        ".svg"         { return "image/svg+xml" }
        ".png"         { return "image/png" }
        ".jpg"         { return "image/jpeg" }
        ".jpeg"        { return "image/jpeg" }
        ".webp"        { return "image/webp" }
        ".ico"         { return "image/x-icon" }
        default { return "application/octet-stream" }
    }
}

# Initialize/upgrade DB on startup
$null = Read-Db

$Prefix = "http://$BindHost`:$Port/"
$Listener = [System.Net.HttpListener]::new()
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "  TANVEER FAISAL & CO. - Practice Management System (CRM_TFCO)"   -ForegroundColor Cyan
Write-Host "  URL:      $Prefix"                                               -ForegroundColor Green
Write-Host "  Database: $DbFile"                                               -ForegroundColor Yellow
Write-Host "  Auth:     Enabled (6 Roles, Salted SHA-256, Audit Logs)"         -ForegroundColor Magenta
Write-Host "  Press Ctrl+C to stop the server."                                -ForegroundColor Gray
Write-Host "=================================================================" -ForegroundColor Cyan

if ($OpenBrowser) { Start-Process "http://localhost:$Port/" }

try {
    while ($Listener.IsListening) {
        $Context = $Listener.GetContext()
        $Req = $Context.Request
        $Res = $Context.Response
        $Method = $Req.HttpMethod.ToUpperInvariant()
        $Path = $Req.Url.AbsolutePath

        try {
            if ($Method -eq "OPTIONS") {
                Send-Response $Res 204 "text/plain" ([byte[]]@())
                continue
            }

            # --- Public Health Check ---
            if ($Path -eq "/api/health" -and $Method -eq "GET") {
                $db = Read-Db
                $payload = @{
                    ok        = $true
                    version   = 2
                    timestamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                    counts    = @{
                        users       = @($db.users).Count
                        clients     = @($db.clients).Count
                        engagements = @($db.engagements).Count
                        tasks       = @($db.tasks).Count
                        invoices    = @($db.invoices).Count
                        receipts    = @($db.receipts).Count
                    }
                } | ConvertTo-Json -Depth 5
                Send-Json $Res 200 $payload
                continue
            }

            # --- Secure Office Router IP Auto-Sync (Authenticated via X-TFCO-Sync-Key, No User Login Needed) ---
            if ($Path -eq "/api/mobile/sync-office-ip" -and $Method -eq "POST") {
                $dbSync = Read-Db
                $mcfg = Get-MobileConfig $dbSync
                $hdrKey = [string]$Req.Headers["X-TFCO-Sync-Key"]
                if ([string]::IsNullOrWhiteSpace($hdrKey) -or $hdrKey.Trim() -ne $mcfg.officeIpSyncKey) {
                    Send-Json $Res 403 '{"error":"Invalid or missing X-TFCO-Sync-Key."}'; continue
                }
                $rawB = Get-RequestBody $Req
                $body = if (-not [string]::IsNullOrWhiteSpace($rawB)) { $rawB | ConvertFrom-Json } else { [PSCustomObject]@{} }
                $rName = if ($body.routerName) { ([string]$body.routerName).Trim() } else { "OfficePrimary" }
                $xff = [string]$Req.Headers["X-Forwarded-For"]
                $cip = if (-not [string]::IsNullOrWhiteSpace($xff)) { ($xff.Split(',')[0]).Trim() } else { [string]$Req.RemoteEndPoint.Address.ToString() }
                if ([string]::IsNullOrWhiteSpace($cip)) { Send-Json $Res 400 '{"error":"Could not detect client IP."}'; continue }

                $now = Get-PktNow
                $mapObj = if ($mcfg.officeRouterIpMap) { $mcfg.officeRouterIpMap } else { [PSCustomObject]@{} }
                $prevIp = if ($mapObj.PSObject.Properties.Name -contains $rName) { [string]$mapObj.$rName } else { "" }

                $changed = ($prevIp -ne $cip) -or (@($mcfg.officeRouterIps) -notcontains $cip)
                if ($changed) {
                    $mapObj | Add-Member -NotePropertyName $rName -NotePropertyValue $cip -Force
                    # Rebuild clean allowed IP list: keep all named router IPs + any manual IPs not replaced
                    $newIps = New-Object System.Collections.ArrayList
                    foreach ($p in $mapObj.PSObject.Properties) {
                        $v = ([string]$p.Value).Trim()
                        if ($v -and ($newIps -notcontains $v)) { [void]$newIps.Add($v) }
                    }
                    foreach ($oldIp in @($mcfg.officeRouterIps)) {
                        $oi = ([string]$oldIp).Trim()
                        if ($oi -and $oi -ne $prevIp -and ($newIps -notcontains $oi)) { [void]$newIps.Add($oi) }
                    }
                    $mcfg | Add-Member -NotePropertyName "officeRouterIpMap" -NotePropertyValue $mapObj -Force
                    $mcfg | Add-Member -NotePropertyName "officeRouterIps"   -NotePropertyValue $newIps.ToArray() -Force
                    $mcfg | Add-Member -NotePropertyName "updatedAt"         -NotePropertyValue $now.utcIso -Force
                    $mcfg | Add-Member -NotePropertyName "updatedBy"         -NotePropertyValue "AutoSync ($rName)" -Force
                    $dbSync | Add-Member -NotePropertyName "mobileConfig"    -NotePropertyValue $mcfg -Force
                    $sysUser = [PSCustomObject]@{ id="sys-ipsync"; fullName="Office IP AutoSync ($rName)"; role="System" }
                    Add-AuditLog $dbSync $sysUser "OFFICE_ROUTER_IP_AUTOSYNC" "mobileConfig" $rName "Auto-updated $rName IP: $prevIp -> $cip"
                    Write-DbRaw ($dbSync | ConvertTo-Json -Depth 25)
                }
                Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; routerName=$rName; ip=$cip; changed=$changed; allOfficeIps=@($mcfg.officeRouterIps); syncedAtPkt=$now.pktFull } -Depth 6)
                continue
            }

            # --- Public Mobile App Download Portal Metadata (No sensitive data) ---
            if ($Path -eq "/api/mobile/public-info" -and $Method -eq "GET") {
                $dbPub = Read-Db
                $mcfg = Get-MobileConfig $dbPub
                $pubOut = [PSCustomObject]@{
                    appName             = $mcfg.appName
                    tagline             = $mcfg.tagline
                    version             = $mcfg.version
                    releaseDate         = $mcfg.releaseDate
                    serviceEnabled      = $mcfg.serviceEnabled
                    pwaUrl              = $mcfg.pwaUrl
                    downloadPageUrl     = $mcfg.downloadPageUrl
                    androidDownloadUrl  = $mcfg.androidDownloadUrl
                    iphoneDownloadUrl   = $mcfg.iphoneDownloadUrl
                    androidStatus       = $mcfg.androidStatus
                    iphoneStatus        = $mcfg.iphoneStatus
                    installInstructions = $mcfg.installInstructions
                    supportInfo         = $mcfg.supportInfo
                    releaseHistory      = $mcfg.releaseHistory
                }
                Send-Json $Res 200 ($pubOut | ConvertTo-Json -Depth 6)
                continue
            }

            # --- Public Single-Use Password Setup / Reset Endpoints ---
            if ($Path -eq "/api/auth/token-info" -and $Method -eq "GET") {
                $dbTok = Read-Db
                $rawTok = [string]$Req.QueryString["token"]
                $st = Get-PasswordTokenStatus $dbTok $rawTok
                if (-not $st.valid) { Send-Json $Res 400 (ConvertTo-Json @{ valid=$false; error=$st.error } -Depth 4); continue }
                Send-Json $Res 200 (ConvertTo-Json @{ valid=$true; employeeName=$st.employeeName; purpose=$st.purpose; expiresAtPkt=$st.expiresAtPkt } -Depth 4)
                continue
            }

            if ($Path -eq "/api/auth/complete-password" -and $Method -eq "POST") {
                $dbTok = Read-Db
                $body = Get-RequestBody $Req | ConvertFrom-Json
                $cRes = Complete-PasswordToken $dbTok $Sessions ([string]$body.token) ([string]$body.verifyIdentity) ([string]$body.newPassword) ([string]$body.confirmPassword)
                if ($cRes.error) {
                    $sc = if ($cRes.code) { [int]$cRes.code } else { 400 }
                    Send-Json $Res $sc (ConvertTo-Json @{ error=$cRes.error } -Depth 4); continue
                }
                Write-DbRaw ($dbTok | ConvertTo-Json -Depth 25)
                Send-Json $Res 200 ($cRes | ConvertTo-Json -Depth 6)
                continue
            }

            # --- Auth: Login ---
            if ($Path -eq "/api/auth/login" -and $Method -eq "POST") {
                $body = Get-RequestBody $Req | ConvertFrom-Json
                $db = Read-Db
                $uname = ([string]$body.username).Trim().ToLowerInvariant()
                $pass  = [string]$body.password
                $rlErr = Test-LoginRateLimit $uname
                if ($rlErr) { Send-Json $Res 429 (ConvertTo-Json @{ error=$rlErr } -Depth 4); continue }
                $u = @($db.users) | Where-Object { $_.username.ToLowerInvariant() -eq $uname } | Select-Object -First 1
                $acSt = if ($null -ne $u) { Get-UserAccountStatus $u } else { "Unknown" }
                if ($null -eq $u -or -not $u.active -or $acSt -in @("Inactive","Suspended","Pending Setup")) {
                    Register-LoginAttempt $uname $false
                    if ($null -ne $u) {
                        Add-AuthHistoryEntry $db $u.id ([string]$u.staffId) $u.username "LOGIN_FAILED" $u.fullName "Blocked ($acSt)" "Account not active"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    }
                    $errMsg = if ($acSt -eq "Pending Setup") { "Account setup pending. Please use your single-use password setup link." }
                              elseif ($acSt -eq "Suspended") { "Account is suspended. Please contact the CRM Administrator." }
                              else { "Invalid username or inactive account." }
                    Send-Json $Res 401 (ConvertTo-Json @{ error=$errMsg } -Depth 4)
                    continue
                }
                $calc = Get-PasswordHash $pass $u.passwordSalt
                if ([string]::IsNullOrWhiteSpace([string]$u.passwordHash) -or $calc -ne $u.passwordHash) {
                    Register-LoginAttempt $uname $false
                    Add-AuditLog $db $u "LOGIN_FAILED" "auth" $u.id "Failed login attempt for $($u.username)"
                    Add-AuthHistoryEntry $db $u.id ([string]$u.staffId) $u.username "LOGIN_FAILED" $u.fullName "Invalid Password" ""
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 401 '{"error":"Invalid username or password."}'
                    continue
                }
                Register-LoginAttempt $uname $true
                $nowPkt = Get-PktNow
                $u | Add-Member -NotePropertyName "lastLoginPkt" -NotePropertyValue $nowPkt.pktFull -Force
                $u | Add-Member -NotePropertyName "lastLoginUtc" -NotePropertyValue $nowPkt.utcIso -Force
                $tok = New-SessionToken
                $Sessions[$tok] = @{ userId = $u.id; expires = (Get-Date).AddHours(12) }
                Add-AuditLog $db $u "LOGIN" "auth" $u.id "User signed in ($($u.role))"
                Add-AuthHistoryEntry $db $u.id ([string]$u.staffId) $u.username "LOGIN_SUCCESS" $u.fullName "Success" ""
                Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                $resp = @{
                    token = $tok
                    user  = @{ id=$u.id; username=$u.username; fullName=$u.fullName; email=$u.email; role=$u.role; passwordStatus=(Get-UserPasswordStatus $u) }
                    perms = $RolePerms[$u.role]
                } | ConvertTo-Json -Depth 6
                Send-Json $Res 200 $resp
                continue
            }

            # --- Auth: Logout ---
            if ($Path -eq "/api/auth/logout" -and $Method -eq "POST") {
                $token = $Req.Headers["X-Auth-Token"]
                if ($token -and $Sessions.ContainsKey($token)) { $Sessions.Remove($token) }
                Send-Json $Res 200 '{"ok":true}'
                continue
            }

            # --- Auth: Me ---
            if ($Path -eq "/api/auth/me" -and $Method -eq "GET") {
                $db = Read-Db
                $u = Get-AuthUser $Req $db
                if ($null -eq $u) { Send-Json $Res 401 '{"error":"Not authenticated"}'; continue }
                $resp = @{
                    user  = @{ id=$u.id; username=$u.username; fullName=$u.fullName; email=$u.email; role=$u.role }
                    perms = $RolePerms[$u.role]
                } | ConvertTo-Json -Depth 6
                Send-Json $Res 200 $resp
                continue
            }

            # --- Protected API Gate ---
            if ($Path.StartsWith("/api/")) {
                $db = Read-Db
                $user = Get-AuthUser $Req $db
                if ($null -eq $user) {
                    Send-Json $Res 401 '{"error":"Authentication required. Please sign in."}'
                    continue
                }

                # --- Full Database GET / PUT (Strips password hashes, enforces role restrictions) ---
                if ($Path -eq "/api/db") {
                    if ($Method -eq "GET") {
                        $empCat      = Get-EmpCategory $user.staffId $user.role
                        $isAcat      = ($empCat -eq "ACAT") -and ($user.role -notin @("Administrator","Partner","Executive Director","Accounts Officer"))
                        $canFinance  = ((Test-Perm $user "invoices") -or (Test-Perm $user "reports")) -and (-not $isAcat)
                        $canReferral = (Test-Perm $user "referrals") -and (-not $isAcat)
                        $canOwnership= (-not $isAcat) -and ($user.role -in @("Administrator","Partner","Executive Director","Manager","Accounts Officer"))
                        $canAudit    = Test-Perm $user "audit"
                        $toList = {
                            param($items)
                            $al = [System.Collections.ArrayList]::new()
                            if ($null -ne $items) {
                                foreach ($it in @($items)) { if ($null -ne $it) { [void]$al.Add($it) } }
                            }
                            return ,$al
                        }
                        # Strictly strip financial & ownership fields from clients for ACAT/HR users at the API layer
                        $clientsSafe = [System.Collections.ArrayList]::new()
                        foreach ($cl in @($db.clients)) {
                            if ($null -eq $cl) { continue }
                            if ($isAcat -or $empCat -eq "E") {
                                $copy = ($cl | ConvertTo-Json -Depth 15 | ConvertFrom-Json)
                                $copy | Add-Member -NotePropertyName "ownerId" -NotePropertyValue "" -Force
                                $copy | Add-Member -NotePropertyName "referringPartnerId" -NotePropertyValue "" -Force
                                $copy | Add-Member -NotePropertyName "extras" -NotePropertyValue @() -Force
                                [void]$clientsSafe.Add($copy)
                            } else {
                                [void]$clientsSafe.Add($cl)
                            }
                        }
                        # STRICT SERVER-SIDE TIMESHEET CONFIDENTIALITY (Module 5):
                        # ADMIN, P, D -> all; HR (E) -> own + E/ACAT only (NO P/D); ACAT -> own ONLY!
                        $pdIds = @($db.users | Where-Object { (Get-EmpCategory $_.staffId $_.role) -in @("P","D") } | ForEach-Object { $_.id })
                        $canSeeAllTs = ($empCat -in @("ADMIN","P","D"))
                        $filterTs = {
                            param($items)
                            $al = [System.Collections.ArrayList]::new()
                            foreach ($it in @($items)) {
                                if ($null -eq $it) { continue }
                                if ($canSeeAllTs) { [void]$al.Add($it) }
                                elseif ($empCat -eq "E") {
                                    if ($it.employeeId -eq $user.id -or ($pdIds -notcontains $it.employeeId)) { [void]$al.Add($it) }
                                } else {
                                    if ($it.employeeId -eq $user.id) { [void]$al.Add($it) }
                                }
                            }
                            return ,$al
                        }
                        $canRecon    = Test-Perm $user "recon"
                        $payload = [ordered]@{
                            version            = 6
                            updatedAt          = $db.updatedAt
                            settings           = $db.settings
                            users              = (& $toList (Get-SafeUsers $db $user))
                            clients            = $clientsSafe
                            engagements        = (& $toList $db.engagements)
                            quotations         = if (Test-Perm $user "quotations") { (& $toList $db.quotations) } else { [System.Collections.ArrayList]::new() }
                            quotationTemplates = if (Test-Perm $user "quotations") { (& $toList $db.quotationTemplates) } else { [System.Collections.ArrayList]::new() }
                            tasks              = (& $toList $db.tasks)
                            timeEntries        = (& $filterTs $db.timeEntries)
                            monthlyTimesheets  = (& $filterTs $db.monthlyTimesheets)
                            leaveApplications  = (& $toList $db.leaveApplications)
                            dailyPlanning      = if (Test-Perm $user "planning") { (& $toList $db.dailyPlanning) } else { [System.Collections.ArrayList]::new() }
                            googleSyncLogs     = if (Test-Perm $user "planning") { (& $toList $db.googleSyncLogs) } else { [System.Collections.ArrayList]::new() }
                            bankStatements     = if ($canRecon) { (& $toList $db.bankStatements) } else { [System.Collections.ArrayList]::new() }
                            reconciliationLogs = if ($canRecon) { (& $toList $db.reconciliationLogs) } else { [System.Collections.ArrayList]::new() }
                            hrCorrectionRequests = (& $toList $db.hrCorrectionRequests)
                            invoices           = if ($canFinance)  { (& $toList $db.invoices) } else { [System.Collections.ArrayList]::new() }
                            receipts           = if ($canFinance)  { (& $toList $db.receipts) } else { [System.Collections.ArrayList]::new() }
                            referralPartners   = if ($canReferral) { (& $toList $db.referralPartners) } else { [System.Collections.ArrayList]::new() }
                            referralAgreements = if ($canReferral) { (& $toList $db.referralAgreements) } else { [System.Collections.ArrayList]::new() }
                            commissionLedger   = if ($canReferral) { (& $toList $db.commissionLedger) } else { [System.Collections.ArrayList]::new() }
                            commissionPayments = if ($canReferral) { (& $toList $db.commissionPayments) } else { [System.Collections.ArrayList]::new() }
                            clientOwners       = if ($canOwnership){ (& $toList $db.clientOwners) } else { [System.Collections.ArrayList]::new() }
                            ownershipHistory   = if ($canOwnership){ (& $toList $db.ownershipHistory) } else { [System.Collections.ArrayList]::new() }
                            calendarTasks      = (& $toList $db.calendarTasks)
                            importHistory      = (& $toList $db.importHistory)
                            auditLogs          = if ($canAudit) { (& $toList $db.auditLogs) } else { [System.Collections.ArrayList]::new() }
                        }
                        Send-Json $Res 200 ($payload | ConvertTo-Json -Depth 25)
                        continue
                    }
                    if ($Method -eq "PUT" -or $Method -eq "POST") {
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $auditAction = if ($body._auditAction) { [string]$body._auditAction } else { "UPDATE" }
                        $auditEntity = if ($body._auditEntity) { [string]$body._auditEntity } else { "database" }
                        $auditId     = if ($body._auditId)     { [string]$body._auditId }     else { "" }
                        $auditDetail = if ($body._auditDetail) { [string]$body._auditDetail } else { "Saved changes" }

                        $empCat      = Get-EmpCategory $user.staffId $user.role
                        $isAcat      = ($empCat -eq "ACAT") -and ($user.role -notin @("Administrator","Partner","Executive Director","Accounts Officer"))
                        $canFinance  = ((Test-Perm $user "invoices:write") -or (Test-Perm $user "receipts:write")) -and (-not $isAcat)
                        $canReferral = (Test-Perm $user "referrals:write") -and (-not $isAcat)
                        $canOwner    = Test-Perm $user "ownership:manage"
                        if (Test-Perm $user "settings" -and $null -ne $body.settings) { $db.settings = $body.settings }
                        # Preserve server-side ownerId/referringPartnerId/extras when ACAT saves client checklist updates
                        if ($null -ne $body.clients) {
                            if ($isAcat -or $empCat -eq "E") {
                                $origMap = @{}
                                foreach ($oc in @($db.clients)) { if ($oc.id) { $origMap[$oc.id] = $oc } }
                                foreach ($nc in @($body.clients)) {
                                    if ($nc.id -and $origMap.ContainsKey($nc.id)) {
                                        $nc | Add-Member -NotePropertyName "ownerId" -NotePropertyValue $origMap[$nc.id].ownerId -Force
                                        $nc | Add-Member -NotePropertyName "referringPartnerId" -NotePropertyValue $origMap[$nc.id].referringPartnerId -Force
                                        $nc | Add-Member -NotePropertyName "extras" -NotePropertyValue $origMap[$nc.id].extras -Force
                                    }
                                }
                            }
                            $db.clients = @($body.clients)
                        }
                        if ($null -ne $body.engagements)        { $db.engagements        = @($body.engagements) }
                        if ($null -ne $body.tasks)              { $db.tasks              = @($body.tasks) }
                        if ($null -ne $body.calendarTasks)      { $db.calendarTasks      = @($body.calendarTasks) }
                        if ($null -ne $body.timeEntries)        { $db.timeEntries        = @($body.timeEntries) }
                        if ($null -ne $body.monthlyTimesheets)  { $db.monthlyTimesheets  = @($body.monthlyTimesheets) }
                        if ($null -ne $body.leaveApplications)  { $db.leaveApplications  = @($body.leaveApplications) }
                        if ((Test-Perm $user "planning") -and $null -ne $body.dailyPlanning) { $db.dailyPlanning = @($body.dailyPlanning) }
                        if ((Test-Perm $user "quotations:write") -and $null -ne $body.quotations) { $db.quotations = @($body.quotations) }
                        if ((Test-Perm $user "quotations:write") -and $null -ne $body.quotationTemplates) { $db.quotationTemplates = @($body.quotationTemplates) }
                        if ($null -ne $body.importHistory -and (Test-Perm $user "clients:import")) { $db.importHistory = @($body.importHistory) }
                        if ($canOwner) {
                            if ($null -ne $body.clientOwners)     { $db.clientOwners     = @($body.clientOwners) }
                            if ($null -ne $body.ownershipHistory) { $db.ownershipHistory = @($body.ownershipHistory) }
                        }
                        if ($canFinance) {
                            if ($null -ne $body.invoices) {
                                # Accounting Control: Accounts Officer cannot delete issued invoices
                                if ($user.role -eq "Accounts Officer") {
                                    $newInvIds = @($body.invoices | ForEach-Object { $_.id })
                                    foreach ($oi in @($db.invoices)) {
                                        if ($oi.status -ne "draft" -and ($newInvIds -notcontains $oi.id)) {
                                            Send-Json $Res 403 '{"error":"Accounts Officer cannot delete issued invoices."}'; continue
                                        }
                                    }
                                }
                                $db.invoices = @($body.invoices)
                            }
                            if ($null -ne $body.receipts) {
                                # Accounting Control: Accounts Officer cannot delete reconciled receipts
                                if ($user.role -eq "Accounts Officer") {
                                    $newRecIds = @($body.receipts | ForEach-Object { $_.id })
                                    foreach ($or in @($db.receipts)) {
                                        if ($or.verificationStatus -eq "Reconciled" -and ($newRecIds -notcontains $or.id)) {
                                            Send-Json $Res 403 '{"error":"Accounts Officer cannot delete reconciled receipts."}'; continue
                                        }
                                    }
                                }
                                $db.receipts = @($body.receipts)
                            }
                        }
                        if (Test-Perm $user "recon") {
                            if ($null -ne $body.bankStatements)     { $db.bankStatements     = @($body.bankStatements) }
                            if ($null -ne $body.reconciliationLogs) { $db.reconciliationLogs = @($body.reconciliationLogs) }
                        }
                        if ($canReferral) {
                            if ($null -ne $body.referralPartners)   { $db.referralPartners   = @($body.referralPartners) }
                            if ($null -ne $body.referralAgreements) { $db.referralAgreements = @($body.referralAgreements) }
                            if ($null -ne $body.commissionLedger)   { $db.commissionLedger   = @($body.commissionLedger) }
                            if ($null -ne $body.commissionPayments) { $db.commissionPayments = @($body.commissionPayments) }
                        }
                        $db.updatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        Add-AuditLog $db $user $auditAction $auditEntity $auditId $auditDetail
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 '{"ok":true}'
                        continue
                    }
                }

                # --- Live Google Sheets Sync Endpoint (Admin / Partner / ED / Manager) ---
                if ($Path -eq "/api/sync/google" -and $Method -eq "POST") {
                    if (-not (Test-Perm $user "planning")) {
                        Send-Json $Res 403 '{"error":"Permission denied for Google Sync."}'; continue
                    }
                    try {
                        $syncOut = & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $RootDir "sync-google.ps1") -DbFile $DbFile 2>&1
                        $jsonStr = ($syncOut | Out-String).Trim()
                        Send-Json $Res 200 $jsonStr
                    } catch {
                        $em = @{ error = $_.Exception.Message } | ConvertTo-Json
                        Send-Json $Res 500 $em
                    }
                    continue
                }

                # --- EXCLUSIVE HR Officer Staff Profile Update (Partners/EDs/Accounts/ACAT receive 403) ---
                if ($Path -eq "/api/staff/profile" -and $Method -eq "POST") {
                    $isHr    = ($user.role -eq "HR Officer")
                    $isAdmin = ($user.role -eq "Administrator")
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $reason = if ($body.reason) { ([string]$body.reason).Trim() } else { "" }
                    if (-not $isHr -and -not ($isAdmin -and $reason.Length -ge 3)) {
                        $errMsg = if ($isAdmin) { '{"error":"Exceptional Administrator HR correction requires a written Reason for Change."}' } else { '{"error":"Access denied. Only the designated HR Officer (Rehman Shafiq) may edit employee HR records, joining dates, or leave balances."}' }
                        Send-Json $Res 403 $errMsg; continue
                    }
                    $target = @($db.users) | Where-Object { $_.id -eq $body.id } | Select-Object -First 1
                    if ($null -eq $target) { Send-Json $Res 404 '{"error":"Employee not found."}'; continue }
                    $allowedFields = @(
                        "fullName","designation","department","joiningDate","commencementDate","probationPeriod","confirmationDate",
                        "mobile","email","dob","residentialAddress","cnic","emergencyContact","reportingManager","employmentStatus",
                        "employmentHistory","educationalQual","professionalQual","professionalMembership","missingDocs",
                        "leaveOpening","leaveAnnual","leaveCasual","leaveSick","leaveCarryForward","leaveAdjustment"
                    )
                    $hist = [System.Collections.ArrayList]@()
                    foreach ($h in @($target.hrChangeHistory)) { if ($null -ne $h) { [void]$hist.Add($h) } }
                    $changedList = @()
                    $tsNow = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                    foreach ($f in $allowedFields) {
                        if ($body.PSObject.Properties.Name -contains $f) {
                            $oldVal = if ($target.PSObject.Properties.Name -contains $f) { [string]$target.$f } else { "" }
                            $newVal = [string]$body.$f
                            if ($oldVal -ne $newVal) {
                                $target | Add-Member -NotePropertyName $f -NotePropertyValue $body.$f -Force
                                $hist.Insert(0, [ordered]@{
                                    timestamp  = $tsNow; employeeId = $target.staffId; changedBy = $user.fullName
                                    field      = $f; oldValue = $oldVal; newValue = $newVal
                                    reason     = if ($reason) { $reason } else { "HR update" }
                                    exception  = $isAdmin
                                })
                                $changedList += $f
                            }
                        }
                    }
                    if ($body.PSObject.Properties.Name -contains "supportingDocs" -and $null -ne $body.supportingDocs) {
                        $target | Add-Member -NotePropertyName "supportingDocs" -NotePropertyValue @($body.supportingDocs) -Force
                        $changedList += "supportingDocs"
                    }
                    if ($hist.Count -gt 200) { $hist.RemoveRange(200, $hist.Count - 200) }
                    $target | Add-Member -NotePropertyName "hrChangeHistory" -NotePropertyValue @($hist) -Force
                    $db.updatedAt = $tsNow
                    $actTag = if ($isAdmin) { "HR_ADMIN_EXCEPTION" } else { "HR_PROFILE_UPDATED" }
                    Add-AuditLog $db $user $actTag "staff" $target.id "Updated $($target.fullName) ($($changedList -join ', ')) — Reason: $reason"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 (ConvertTo-Json -InputObject @(Get-SafeUsers $db $user) -Depth 12)
                    continue
                }

                # --- EXCLUSIVE HR Leave Approval Endpoint (Self-approval blocked; HR's own leave -> Admin/Partner exception) ---
                if ($Path -eq "/api/leave/decide" -and $Method -eq "POST") {
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $lv = @($db.leaveApplications) | Where-Object { $_.id -eq $body.id } | Select-Object -First 1
                    if ($null -eq $lv) { Send-Json $Res 404 '{"error":"Leave application not found."}'; continue }
                    if ($lv.employeeId -eq $user.id) {
                        Send-Json $Res 403 '{"error":"Self-approval of leave is strictly prohibited."}'; continue
                    }
                    $applicant = @($db.users) | Where-Object { $_.id -eq $lv.employeeId } | Select-Object -First 1
                    $isHrApp = ($null -ne $applicant -and $applicant.role -eq "HR Officer")
                    if ($isHrApp) {
                        if ($user.role -notin @("Administrator","Partner")) {
                            Send-Json $Res 403 '{"error":"HR Officer leave requires Administrator or Partner exception approval."}'; continue
                        }
                    } else {
                        if ($user.role -ne "HR Officer") {
                            Send-Json $Res 403 '{"error":"Only the designated HR Officer (Rehman Shafiq) may approve, reject, or cancel employee leave applications."}'; continue
                        }
                    }
                    $decision = [string]$body.decision
                    if ($decision -notin @("Approved","Rejected","Cancelled")) { Send-Json $Res 400 '{"error":"Invalid decision."}'; continue }
                    $tsNow = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                    $lv | Add-Member -NotePropertyName "status" -NotePropertyValue $decision -Force
                    $lv | Add-Member -NotePropertyName "approverId" -NotePropertyValue $user.id -Force
                    $lv | Add-Member -NotePropertyName "approverNotes" -NotePropertyValue ([string]$body.notes) -Force
                    $lv | Add-Member -NotePropertyName "decidedAt" -NotePropertyValue $tsNow -Force

                    if ($decision -eq "Approved") {
                        $calList = [System.Collections.ArrayList]@()
                        foreach ($c in @($db.calendarTasks)) { if ($null -ne $c) { [void]$calList.Add($c) } }
                        $empName = if ($applicant) { $applicant.fullName } else { "Employee" }
                        [void]$calList.Add([ordered]@{
                            id = "cal-lv-" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                            taskCode = "CAL-LV-" + $lv.appNumber
                            clientId = ""; sourceType = "leave"; sourceId = $lv.id
                            title = "Approved Leave: $empName ($($lv.leaveType), $($lv.leaveDays)d)"
                            description = "$($lv.startDate) to $($lv.endDate)"
                            assignedTo = $lv.employeeId; assignedBy = $user.id
                            createdDate = (Get-Date).ToString("yyyy-MM-dd"); dueDate = $lv.startDate; dueTime = "09:00"
                            priority = "Low"; category = "Other"; status = "Completed"; reminderDate = ""; recurring = "None"
                            followUpNotes = "Approved by $($user.fullName) ($($user.role))"; missingFields = @()
                        })
                        $db.calendarTasks = @($calList)
                    }
                    $db.updatedAt = $tsNow
                    Add-AuditLog $db $user "LEAVE_$($decision.ToUpperInvariant())" "leaveApplication" $lv.id "$($lv.appNumber) $decision by $($user.fullName) ($($user.role))"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 '{"ok":true}'
                    continue
                }

                # --- Employee Self-Service HR Correction Request & HR Processing ---
                if ($Path -eq "/api/staff/correction-request" -and $Method -eq "POST") {
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $reqs = [System.Collections.ArrayList]@()
                    foreach ($r in @($db.hrCorrectionRequests)) { if ($null -ne $r) { [void]$reqs.Add($r) } }
                    $tsNow = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                    if ($body.action -eq "resolve") {
                        if ($user.role -ne "HR Officer") { Send-Json $Res 403 '{"error":"Only the HR Officer may resolve correction requests."}'; continue }
                        $found = $reqs | Where-Object { $_.id -eq $body.id } | Select-Object -First 1
                        if ($null -ne $found) {
                            $found | Add-Member -NotePropertyName "status" -NotePropertyValue ([string]$body.status) -Force
                            $found | Add-Member -NotePropertyName "resolvedBy" -NotePropertyValue $user.fullName -Force
                            $found | Add-Member -NotePropertyName "resolvedAt" -NotePropertyValue $tsNow -Force
                        }
                        Add-AuditLog $db $user "HR_CORRECTION_RESOLVED" "hrCorrection" ([string]$body.id) "Marked $($body.status)"
                    } else {
                        $nr = [ordered]@{
                            id = "hrc-" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                            employeeId = $user.id; staffId = $user.staffId; employeeName = $user.fullName
                            field = [string]$body.field; requestedValue = [string]$body.requestedValue
                            reason = [string]$body.reason; status = "Pending HR Review"
                            createdAt = $tsNow; resolvedBy = ""; resolvedAt = ""
                        }
                        $reqs.Insert(0, $nr)
                        Add-AuditLog $db $user "HR_CORRECTION_REQUESTED" "hrCorrection" $nr.id "$($user.fullName) requested update to $($nr.field)"
                    }
                    $db.hrCorrectionRequests = @($reqs)
                    $db.updatedAt = $tsNow
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 '{"ok":true}'
                    continue
                }

                # --- User Management (STRICTLY ADMINISTRATOR ONLY for create/edit/role/password/deactivate) ---
                if ($Path -eq "/api/users") {
                    if ($Method -eq "GET") {
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @(Get-SafeUsers $db $user) -Depth 10)
                        continue
                    }
                    if ($Method -eq "POST") {
                        if (-not (Test-Perm $user "users:manage")) { Send-Json $Res 403 '{"error":"Only the Administrator may create, modify, deactivate, or reset user accounts."}'; continue }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $uname = ([string]$body.username).Trim().ToLowerInvariant()
                        if ([string]::IsNullOrWhiteSpace($uname) -or [string]::IsNullOrWhiteSpace($body.fullName)) {
                            Send-Json $Res 400 '{"error":"Username and full name are required."}'; continue
                        }
                        $list = [System.Collections.ArrayList]@()
                        foreach ($x in @($db.users)) { if ($null -ne $x) { [void]$list.Add($x) } }
                        $existing = $list | Where-Object { $_.id -eq $body.id } | Select-Object -First 1
                        if ($null -ne $existing) {
                            $existing.fullName    = [string]$body.fullName
                            $existing.staffId     = if ($body.staffId) { [string]$body.staffId } else { $existing.staffId }
                            $existing.designation = if ($null -ne $body.designation) { [string]$body.designation } else { $existing.designation }
                            $existing.department  = if ($null -ne $body.department) { [string]$body.department } else { $existing.department }
                            $existing.email       = [string]$body.email
                            $existing.mobile      = if ($null -ne $body.mobile) { [string]$body.mobile } else { $existing.mobile }
                            $existing.role        = [string]$body.role
                            $existing.empCategory = Get-EmpCategory $existing.staffId $existing.role
                            $existing.active      = [bool]$body.active
                            $existing.deleted     = [bool]$body.deleted
                            if (-not $existing.active -or $existing.deleted) {
                                # Immediately revoke any active sessions for deactivated user
                                $toRevoke = @($Sessions.Keys | Where-Object { $Sessions[$_].userId -eq $existing.id })
                                foreach ($k in $toRevoke) { $Sessions.Remove($k) }
                            }
                            if (-not [string]::IsNullOrWhiteSpace($body.password)) {
                                $s = New-Salt
                                $existing.passwordSalt = $s
                                $existing.passwordHash = Get-PasswordHash ([string]$body.password) $s
                            }
                            Add-AuditLog $db $user "USER_UPDATED" "user" $existing.id "Updated $($existing.username) ($($existing.role), active=$($existing.active))"
                        } else {
                            if ($list | Where-Object { $_.username.ToLowerInvariant() -eq $uname -or ($body.staffId -and $_.staffId -eq $body.staffId) }) {
                                Send-Json $Res 409 '{"error":"Username or Employee ID already exists."}'; continue
                            }
                            $pwd = if ([string]::IsNullOrWhiteSpace($body.password)) { "Tfco@123" } else { [string]$body.password }
                            $s = New-Salt
                            $sid = if ($body.staffId) { [string]$body.staffId } else { "ACAT-" + ($list.Count + 1) }
                            $newU = [ordered]@{
                                id               = "usr-" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString()
                                staffId          = $sid
                                empCategory      = Get-EmpCategory $sid ([string]$body.role)
                                username         = $uname
                                fullName         = [string]$body.fullName
                                designation      = [string]$body.designation
                                department       = [string]$body.department
                                email            = [string]$body.email
                                mobile           = [string]$body.mobile
                                role             = [string]$body.role
                                employmentStatus = "Active"
                                joiningDate      = [string]$body.joiningDate
                                completionDate   = ""
                                trainingDuration = ""
                                leaveOpening     = 0
                                missingDocs      = ""
                                passwordSalt     = $s
                                passwordHash     = Get-PasswordHash $pwd $s
                                active           = $true
                                deleted          = $false
                                createdAt        = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                            }
                            [void]$list.Add($newU)
                            Add-AuditLog $db $user "USER_CREATED" "user" $newU.id "Created $uname ($sid, $($newU.role))"
                        }
                        $db.users = @($list)
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @(Get-SafeUsers $db) -Depth 10)
                        continue
                    }
                }

                # --- Phase 1 Core AI Compliance Agent (Step 3: Metadata, Gap Report & Classification) ---
                # --- Mandatory & Parent-Level Compliance Access Enforcement (Backend API Guard) ---
                if ($Path -like "/api/compliance/*" -or $Path -like "/api/tax/*" -or $Path -like "/api/corporate/*") {
                    if ($user.role -in @("HR Officer","Accounts Officer")) {
                        Send-Json $Res 403 '{"error":"Prohibited Access: Compliances (AI, Tax, Corporate SECP) are permanently restricted for HR Officer and Accounts Officer roles."}'; continue
                    }
                    $effComp = Get-EffectiveUserPermissions $user $db
                    $needKey = if ($Path -like "/api/tax/*") { "comp_tax:view" } elseif ($Path -like "/api/corporate/*") { "comp_corp:view" } else { "comp_ai:view" }
                    if ($effComp.permissions.Contains($needKey) -and -not $effComp.permissions[$needKey].granted) {
                        Send-Json $Res 403 '{"error":"Access restricted: Your effective permissions do not include this Compliance module."}'; continue
                    }
                }

                if ($Path -like "/api/compliance/*") {
                    $stagingPath = Join-Path $DataDir "database.staging.json"
                    $catDb = $db
                    if (-not ($db.PSObject.Properties.Name -contains "complianceLists") -and (Test-Path $stagingPath)) {
                        $catDb = Get-Content -Path $stagingPath -Raw -Encoding UTF8 | ConvertFrom-Json
                    }

                    if ($Path -eq "/api/compliance/meta" -and $Method -eq "GET") {
                        $metaObj = [PSCustomObject]@{
                            phase1ComplianceMeta    = $catDb.phase1ComplianceMeta
                            complianceLists         = $catDb.complianceLists
                            profileFieldDefinitions = @($catDb.profileFieldDefinitions)
                            frameworkRouting        = @($catDb.frameworkRouting)
                            counts = [PSCustomObject]@{
                                sources     = @($catDb.regulatorySources).Count
                                regulations = @($catDb.regulations).Count
                                rules       = @($catDb.applicabilityRules).Count
                                conditions  = @($catDb.ruleConditions).Count
                                testCases   = @($catDb.complianceTestCases).Count
                            }
                        }
                        Send-Json $Res 200 ($metaObj | ConvertTo-Json -Depth 12)
                        continue
                    }

                    if ($Path -eq "/api/compliance/gap-report" -and $Method -eq "GET") {
                        $reqFields = @(
                            @{ key = 'entity_type';         label = 'Legal Entity Type';         crm = 'entity' },
                            @{ key = 'industry';            label = 'Industry';                  crm = 'businessSector' },
                            @{ key = 'province';            label = 'Province / Jurisdiction';   crm = '' },
                            @{ key = 'size_class';          label = 'Company Size / PIC';        crm = '' },
                            @{ key = 'listed_status';       label = 'Listed Status';             crm = '' },
                            @{ key = 'engagement';          label = 'Engagement Type';           crm = 'services' },
                            @{ key = 'period_start';        label = 'Financial Reporting Period';crm = 'periodEnd' },
                            @{ key = 'public_interest_soe'; label = 'Public Interest / SOE';     crm = '' },
                            @{ key = 'supply_type';         label = 'Taxable Goods / Services';  crm = '' },
                            @{ key = 'client_status';       label = 'Client Status';             crm = 'clientStatus' }
                        )
                        $mfc = [ordered]@{}
                        foreach ($rf in $reqFields) { $mfc[$rf.label] = 0 }
                        $mfc['NTN'] = 0; $mfc['STRN'] = 0; $mfc['SECP Reg No'] = 0

                        $cGaps = New-Object System.Collections.ArrayList
                        $cConflicts = New-Object System.Collections.ArrayList
                        $buckets = @{}
                        $actCnt = 0; $inactCnt = 0; $clsCnt = 0; $blkCnt = 0

                        foreach ($cl in @($db.clients)) {
                            $st = [string]$cl.clientStatus
                            if ($st -eq 'Active') { $actCnt++ } elseif ($st -eq 'Inactive') { $inactCnt++ } elseif ($st -eq 'Closed') { $clsCnt++ } else { $blkCnt++ }

                            $miss = New-Object System.Collections.ArrayList
                            foreach ($rf in $reqFields) {
                                $hasVal = $false
                                if ($cl.PSObject.Properties.Name -contains 'complianceProfile' -and $null -ne $cl.complianceProfile) {
                                    if ($cl.complianceProfile.PSObject.Properties.Name -contains $rf.key) {
                                        $ev = $cl.complianceProfile.($rf.key)
                                        if ($null -ne $ev -and -not [string]::IsNullOrWhiteSpace([string]$ev.value) -and [string]$ev.value -ne 'Unknown') { $hasVal = $true }
                                    }
                                }
                                if (-not $hasVal -and -not [string]::IsNullOrWhiteSpace($rf.crm) -and ($cl.PSObject.Properties.Name -contains $rf.crm)) {
                                    $cv = $cl.($rf.crm)
                                    if ($rf.crm -eq 'services' -and $null -ne $cv) {
                                        $svcs = @($cv.PSObject.Properties | Where-Object { $_.Value -eq $true })
                                        if ($svcs.Count -gt 0) { $hasVal = $true }
                                    } elseif ($null -ne $cv -and -not [string]::IsNullOrWhiteSpace([string]$cv)) { $hasVal = $true }
                                }
                                if (-not $hasVal) { [void]$miss.Add($rf.label); $mfc[$rf.label]++ }
                            }
                            if ([string]::IsNullOrWhiteSpace([string]$cl.ntn))       { $mfc['NTN']++ }
                            if ([string]::IsNullOrWhiteSpace([string]$cl.strn))      { $mfc['STRN']++ }
                            if ([string]::IsNullOrWhiteSpace([string]$cl.secpRegNo)) { $mfc['SECP Reg No']++ }

                            $cn = [string]$cl.name; $ce = [string]$cl.entity
                            if ($ce -eq 'private') {
                                if ($cn -match '\bSMC\b|Single Member') { [void]$cConflicts.Add([PSCustomObject]@{ clientId=$cl.id; clientName=$cn; type='Potential Entity Type Conflict'; detail="CRM entity='private' default, name contains SMC / Single Member (verify manually)" }) }
                                elseif ($cn -match '\bTrust\b|\bFoundation\b|\bWelfare\b|\bSociety\b|\bAssociation\b|\bCouncil\b|\bInstitute\b') { [void]$cConflicts.Add([PSCustomObject]@{ clientId=$cl.id; clientName=$cn; type='Potential Entity Type Conflict'; detail="CRM entity='private' default, name suggests NPO/Section 42/Trust/Association (verify manually)" }) }
                                elseif ($cn -match '\bLLP\b|\bAssociates\b|\bPartners\b|\b& Co\b|\bBrothers\b|\bEnterprises\b|\bTraders\b') { [void]$cConflicts.Add([PSCustomObject]@{ clientId=$cl.id; clientName=$cn; type='Potential Entity Type Conflict'; detail="CRM entity='private' default, name suggests AOP/LLP/Sole Proprietorship (verify manually)" }) }
                                elseif ($cn -match '\bLimited\b' -and $cn -notmatch '\(Pvt|Private|Pvt\.') { [void]$cConflicts.Add([PSCustomObject]@{ clientId=$cl.id; clientName=$cn; type='Potential Entity Type Conflict'; detail="CRM entity='private' default, name ends in 'Limited' without Private/Pvt (verify manually)" }) }
                            }
                            if ([string]::IsNullOrWhiteSpace($st)) { [void]$cConflicts.Add([PSCustomObject]@{ clientId=$cl.id; clientName=$cn; type='Blank Client Status'; detail="clientStatus is blank" }) }

                            $norm = ($cn.ToLowerInvariant() -replace '\(pvt\.?\)\s*ltd\.?|\(private\)\s*limited|\(smc-pvt\.?\)\s*ltd\.?|\bprivate\s+limited\b|\bpvt\.?\s*ltd\.?\b|\blimited\b|\bltd\.?\b','') -replace '[^a-z0-9]+',' '
                            $norm = $norm.Trim()
                            if ($norm) {
                                if (-not $buckets.ContainsKey($norm)) { $buckets[$norm] = New-Object System.Collections.ArrayList }
                                [void]$buckets[$norm].Add([PSCustomObject]@{ id=$cl.id; name=$cn; status=$st })
                            }
                            [void]$cGaps.Add([PSCustomObject]@{
                                clientId=$cl.id; clientName=$cn; clientStatus=$(if ($st) { $st } else { '(Blank)' }); crmEntity=$ce;
                                missingCount=$miss.Count; missingFields=$miss.ToArray();
                                completenessPct=[Math]::Round((($reqFields.Count - $miss.Count) / $reqFields.Count) * 100)
                            })
                        }
                        $dups = New-Object System.Collections.ArrayList
                        foreach ($kv in $buckets.GetEnumerator()) {
                            if ($kv.Value.Count -gt 1) { [void]$dups.Add([PSCustomObject]@{ normalizedName=$kv.Key; count=$kv.Value.Count; clients=$kv.Value.ToArray() }) }
                        }
                        $gapObj = [PSCustomObject]@{
                            generatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                            readOnlyAudit = $true
                            recordsModified = 0
                            summary = [PSCustomObject]@{
                                totalClients = @($db.clients).Count
                                activeClients = $actCnt
                                inactiveClients = $inactCnt
                                closedClients = $clsCnt
                                blankStatusClients = $blkCnt
                                clientsWithMissingReq = @($cGaps | Where-Object { $_.missingCount -gt 0 }).Count
                                totalConflictsFlagged = $cConflicts.Count
                                possibleDuplicateGroups = $dups.Count
                            }
                            missingFieldCounts = [PSCustomObject]$mfc
                            conflicts = $cConflicts.ToArray()
                            possibleDuplicates = $dups.ToArray()
                            clientGaps = $cGaps.ToArray()
                        }
                        Send-Json $Res 200 ($gapObj | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/compliance/clients/([^/]+)/profile$' -and $Method -eq "POST") {
                        $cid = [Uri]::UnescapeDataString($Matches[1])
                        $client = @($db.clients) | Where-Object { $_.id -eq $cid } | Select-Object -First 1
                        if ($null -eq $client) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $srcNote = [string]$body.source
                        if ([string]::IsNullOrWhiteSpace($srcNote)) { Send-Json $Res 400 '{"error":"Source / evidence reference is required."}'; continue }

                        if (-not ($client.PSObject.Properties.Name -contains "complianceProfile") -or $null -eq $client.complianceProfile) {
                            $client | Add-Member -NotePropertyName "complianceProfile" -NotePropertyValue ([PSCustomObject]@{}) -Force
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $defsByKey = @{}
                        foreach ($d in @($catDb.profileFieldDefinitions)) { $defsByKey[$d.fieldKey] = $d }

                        $changed = @()
                        $validationErr = $null
                        foreach ($p in $body.fields.PSObject.Properties) {
                            $fk = [string]$p.Name
                            if ($fk -eq 'client_id') { continue }
                            $val = if ($null -eq $p.Value) { "" } else { ([string]$p.Value).Trim() }
                            # Validate against controlled list if non-empty
                            if ($val -ne "" -and $defsByKey.ContainsKey($fk)) {
                                $def = $defsByKey[$fk]
                                if ($def.dataType -eq 'List' -and $def.listName -and ($catDb.complianceLists.PSObject.Properties.Name -contains $def.listName)) {
                                    $allowed = @($catDb.complianceLists.($def.listName))
                                    if ($allowed -notcontains $val) {
                                        $validationErr = "Invalid value '$val' for '$fk'. Must be from controlled list $($def.listName)."
                                        break
                                    }
                                }
                            }
                            $prevVal = ""
                            if ($client.complianceProfile.PSObject.Properties.Name -contains $fk) {
                                $prevVal = [string]$client.complianceProfile.$fk.value
                            }
                            if ($val -ne $prevVal) {
                                $entry = [PSCustomObject]@{
                                    value          = $val
                                    source         = $srcNote
                                    enteredBy      = $user.id
                                    enteredByName  = $user.fullName
                                    enteredAt      = $nowUtc
                                    verified       = $false
                                    verifiedBy     = ""
                                    verifiedByName = ""
                                    verifiedAt     = ""
                                }
                                $client.complianceProfile | Add-Member -NotePropertyName $fk -NotePropertyValue $entry -Force
                                $changed += $fk
                            }
                        }
                        if ($validationErr) {
                            Send-Json $Res 400 (ConvertTo-Json @{ error = $validationErr }); continue
                        }
                        if ($changed.Count -gt 0) {
                            $db.updatedAt = $nowUtc
                            Add-AuditLog $db $user "COMPLIANCE_PROFILE_UPDATE" "client" $cid "Updated $($changed.Count) classification field(s): $($changed -join ', ') [Source: $srcNote]"
                            Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        }
                        Send-Json $Res 200 (ConvertTo-Json @{ ok = $true; changed = $changed; clientId = $cid } -Depth 6)
                        continue
                    }

                    if ($Path -match '^/api/compliance/clients/([^/]+)/verify$' -and $Method -eq "POST") {
                        $reviewerRoles = @("Administrator", "Partner", "Executive Director", "Manager")
                        if ($reviewerRoles -notcontains $user.role) {
                            Send-Json $Res 403 '{"error":"Permission denied. Only authorized reviewers (Partner, Executive Director, Manager, Administrator) may verify classifications."}'; continue
                        }
                        $cid = [Uri]::UnescapeDataString($Matches[1])
                        $client = @($db.clients) | Where-Object { $_.id -eq $cid } | Select-Object -First 1
                        if ($null -eq $client) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $fk = [string]$body.fieldKey
                        if (-not ($client.PSObject.Properties.Name -contains "complianceProfile") -or -not ($client.complianceProfile.PSObject.Properties.Name -contains $fk)) {
                            Send-Json $Res 404 '{"error":"Classification field not found on this client."}'; continue
                        }
                        $entry = $client.complianceProfile.$fk
                        if ($entry.enteredBy -eq $user.id) {
                            Send-Json $Res 403 '{"error":"Self-verification is not permitted. Another authorized reviewer must verify this entry."}'; continue
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $entry | Add-Member -NotePropertyName "verified"       -NotePropertyValue $true          -Force
                        $entry | Add-Member -NotePropertyName "verifiedBy"     -NotePropertyValue $user.id       -Force
                        $entry | Add-Member -NotePropertyName "verifiedByName" -NotePropertyValue $user.fullName -Force
                        $entry | Add-Member -NotePropertyName "verifiedAt"     -NotePropertyValue $nowUtc        -Force
                        $db.updatedAt = $nowUtc
                        Add-AuditLog $db $user "COMPLIANCE_PROFILE_VERIFY" "client" $cid "Verified classification field '$fk' = '$($entry.value)'"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 (ConvertTo-Json @{ ok = $true; fieldKey = $fk; verifiedBy = $user.fullName } -Depth 6)
                        continue
                    }

                    # --- Step 4: Rules List, Proposal (Versioned), Reviewer Approval Gate, Client Evaluation, Test Harness & Downstream Interface ---
                    $catTargetPath = if ($db.PSObject.Properties.Name -contains "applicabilityRules") { $DbFile } else { $stagingPath }
                    $reviewerRoles = @("Administrator", "Partner", "Executive Director", "Manager")

                    if ($Path -eq "/api/compliance/rules" -and $Method -eq "GET") {
                        $regsById = @{}; foreach ($rg in @($catDb.regulations)) { $regsById[[string]$rg.regulationId] = $rg }
                        $srcsById = @{}; foreach ($sr in @($catDb.regulatorySources)) { $srcsById[[string]$sr.sourceId] = $sr }
                        $outRules = foreach ($rl in @($catDb.applicabilityRules)) {
                            $rg = if ($regsById.ContainsKey([string]$rl.regulationId)) { $regsById[[string]$rl.regulationId] } else { $null }
                            $sr = if ($srcsById.ContainsKey([string]$rl.sourceId)) { $srcsById[[string]$rl.sourceId] } else { $null }
                            [PSCustomObject]@{
                                id = $rl.id; ruleId = $rl.ruleId; regulationId = $rl.regulationId; version = $rl.version;
                                title = $rl.title; layer = $rl.layer; scope = $rl.scope; outputModule = $rl.outputModule;
                                legalStructures = $rl.legalStructures; industries = $rl.industries; engagementTypes = $rl.engagementTypes;
                                activationNote = $rl.activationNote; needsJudgement = $rl.needsJudgement;
                                effectiveFrom = $rl.effectiveFrom; effectiveTo = $rl.effectiveTo;
                                conditions = @($rl.conditions); supersededBy = $rl.supersededBy;
                                preparerId = $rl.preparerId; preparerName = $rl.preparerName;
                                reviewerId = $rl.reviewerId; reviewDate = $rl.reviewDate; evidenceRef = $rl.evidenceRef; reviewNote = $rl.reviewNote;
                                approvalStatus = $rl.approvalStatus;
                                isApprovedActive = (Test-RuleIsApprovedActive $rl);
                                sourceId = $rl.sourceId; sourceUrl = $(if ($sr) { $sr.officialUrl } else { "" });
                                regulationSection = $(if ($rg) { $rg.sectionOrParagraph } else { "" });
                                jurisdiction = $(if ($rg) { $rg.jurisdiction } else { "Pakistan" })
                            }
                        }
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @($outRules) -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/compliance/rules/propose" -and $Method -eq "POST") {
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $ruleId = ([string]$body.ruleId).Trim().ToUpper()
                        $title  = ([string]$body.title).Trim()
                        if ([string]::IsNullOrWhiteSpace($ruleId) -or [string]::IsNullOrWhiteSpace($title)) {
                            Send-Json $Res 400 '{"error":"Rule ID and Title are required."}'; continue
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $existing = @($catDb.applicabilityRules | Where-Object { $_.ruleId -eq $ruleId })
                        # Compute next version (never overwrite an existing version!)
                        $nextVer = "0.1"
                        if ($existing.Count -gt 0) {
                            $maxV = 0.0
                            foreach ($ex in $existing) { $dv = 0.0; if ([double]::TryParse([string]$ex.version, [ref]$dv) -and $dv -gt $maxV) { $maxV = $dv } }
                            $nextVer = ([Math]::Round($maxV + 0.1, 1)).ToString("0.0")
                        }
                        $regId = if (-not [string]::IsNullOrWhiteSpace([string]$body.regulationId)) { [string]$body.regulationId } else { "REG-$ruleId" }
                        $newRuleId = "${ruleId}_v${nextVer}"
                        $newRule = [PSCustomObject]@{
                            id = $newRuleId; ruleId = $ruleId; regulationId = $regId; title = $title;
                            layer = if ($body.layer) { [string]$body.layer } else { "Corporate" };
                            legalStructures = if ($body.legalStructures) { [string]$body.legalStructures } else { "Any" };
                            industries = if ($body.industries) { [string]$body.industries } else { "Any" };
                            engagementTypes = if ($body.engagementTypes) { [string]$body.engagementTypes } else { "Any" };
                            activationNote = [string]$body.activationNote;
                            outputModule = [string]$body.outputModule;
                            sourceId = [string]$body.sourceId;
                            priority = if ($body.priority) { [string]$body.priority } else { "Conditional" };
                            scope = if ($body.scope) { [string]$body.scope } else { "Client" };
                            needsJudgement = if ($body.needsJudgement -eq "Yes") { "Yes" } else { "No" };
                            effectiveFrom = [string]$body.effectiveFrom;
                            effectiveTo = [string]$body.effectiveTo;
                            conditions = if ($body.conditions) { @($body.conditions) } else { @() };
                            version = $nextVer;
                            supersededBy = $null;
                            preparerId = $user.id;
                            preparerName = $user.fullName;
                            reviewerId = "";
                            reviewDate = "";
                            evidenceRef = [string]$body.evidenceRef;
                            reviewNote = [string]$body.reviewNote;
                            approvalStatus = "Pending technical review";
                            createdAt = $nowUtc; updatedAt = $nowUtc
                        }
                        $rulesList = New-Object System.Collections.ArrayList
                        foreach ($rl in @($catDb.applicabilityRules)) { [void]$rulesList.Add($rl) }
                        [void]$rulesList.Add($newRule)
                        $catDb | Add-Member -NotePropertyName "applicabilityRules" -NotePropertyValue $rulesList.ToArray() -Force

                        # Ensure linked Regulation version exists (never overwrite!)
                        $regList = New-Object System.Collections.ArrayList
                        foreach ($rg in @($catDb.regulations)) { [void]$regList.Add($rg) }
                        [void]$regList.Add([PSCustomObject]@{
                            id = "${regId}_v${nextVer}"; regulationId = $regId; name = $title;
                            issuingAuthority = [string]$body.sourceId; lawOrStandard = $title;
                            sectionOrParagraph = [string]$body.sectionOrParagraph; category = $newRule.layer;
                            jurisdiction = if ($body.jurisdiction) { [string]$body.jurisdiction } else { "Pakistan" };
                            publicationDate = [string]$body.publicationDate; effectiveDate = [string]$body.effectiveFrom;
                            expiryOrSupersessionDate = [string]$body.effectiveTo; officialSourceUrl = [string]$body.officialSourceUrl;
                            documentReference = [string]$body.evidenceRef; storedSourceCopy = "";
                            sourceId = [string]$body.sourceId; version = $nextVer; supersededBy = $null;
                            approvalStatus = "Pending technical review"; lastVerifiedDate = "";
                            createdAt = $nowUtc; updatedAt = $nowUtc
                        })
                        $catDb | Add-Member -NotePropertyName "regulations" -NotePropertyValue $regList.ToArray() -Force

                        $tmpCat = "$catTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmpCat, ($catDb | ConvertTo-Json -Depth 15), [System.Text.UTF8Encoding]::new($false))
                        Move-Item -Path $tmpCat -Destination $catTargetPath -Force

                        Add-AuditLog $db $user "RULE_PROPOSED" "applicabilityRule" $newRuleId "Proposed rule $ruleId v$nextVer (Pending technical review)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($newRule | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/compliance/rules/([^/]+)/review$' -and $Method -eq "POST") {
                        if ($reviewerRoles -notcontains $user.role) {
                            Send-Json $Res 403 '{"error":"Permission denied. Only authorized reviewers (Partner, Executive Director, Manager, Administrator) may approve or reject rules."}'; continue
                        }
                        $rid = [Uri]::UnescapeDataString($Matches[1])
                        $rule = @($catDb.applicabilityRules) | Where-Object { $_.id -eq $rid } | Select-Object -First 1
                        if ($null -eq $rule) { Send-Json $Res 404 '{"error":"Rule record not found."}'; continue }
                        if ([string]$rule.preparerId -eq [string]$user.id) {
                            Send-Json $Res 403 '{"error":"Self-approval is not permitted. Another authorized reviewer must approve this rule."}'; continue
                        }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $decision = [string]$body.decision # 'Approved' or 'Rejected'
                        if ($decision -notin @('Approved', 'Rejected')) {
                            Send-Json $Res 400 '{"error":"Decision must be Approved or Rejected."}'; continue
                        }
                        $evRef = ([string]$body.evidenceRef).Trim()
                        if ($decision -eq 'Approved' -and [string]::IsNullOrWhiteSpace($evRef)) {
                            Send-Json $Res 400 '{"error":"Evidence reference is mandatory to approve a rule."}'; continue
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $todayStr = (Get-Date).ToString("yyyy-MM-dd")

                        # If approving a new version of an existing ruleId, supersede prior Approved/active versions (never overwrite!)
                        if ($decision -eq 'Approved') {
                            foreach ($other in @($catDb.applicabilityRules)) {
                                if ($other.ruleId -eq $rule.ruleId -and $other.id -ne $rule.id -and [string]::IsNullOrWhiteSpace([string]$other.supersededBy)) {
                                    $other | Add-Member -NotePropertyName "supersededBy"   -NotePropertyValue $rule.id     -Force
                                    $other | Add-Member -NotePropertyName "approvalStatus" -NotePropertyValue "Superseded" -Force
                                    $other | Add-Member -NotePropertyName "updatedAt"      -NotePropertyValue $nowUtc      -Force
                                }
                            }
                        }

                        $rule | Add-Member -NotePropertyName "approvalStatus" -NotePropertyValue $decision       -Force
                        $rule | Add-Member -NotePropertyName "reviewerId"     -NotePropertyValue $user.id        -Force
                        $rule | Add-Member -NotePropertyName "reviewerName"   -NotePropertyValue $user.fullName  -Force
                        $rule | Add-Member -NotePropertyName "reviewDate"     -NotePropertyValue $todayStr       -Force
                        $rule | Add-Member -NotePropertyName "evidenceRef"    -NotePropertyValue $evRef          -Force
                        $rule | Add-Member -NotePropertyName "reviewNote"     -NotePropertyValue ([string]$body.reviewNote) -Force
                        $rule | Add-Member -NotePropertyName "updatedAt"      -NotePropertyValue $nowUtc         -Force

                        # Sync linked Regulation approval status
                        $linkedReg = @($catDb.regulations) | Where-Object { $_.regulationId -eq $rule.regulationId -and $_.version -eq $rule.version } | Select-Object -First 1
                        if ($null -ne $linkedReg) {
                            $linkedReg | Add-Member -NotePropertyName "approvalStatus"   -NotePropertyValue $decision -Force
                            $linkedReg | Add-Member -NotePropertyName "lastVerifiedDate" -NotePropertyValue $todayStr -Force
                            if ($evRef) { $linkedReg | Add-Member -NotePropertyName "documentReference" -NotePropertyValue $evRef -Force }
                            $linkedReg | Add-Member -NotePropertyName "updatedAt"        -NotePropertyValue $nowUtc   -Force
                        }

                        $tmpCat = "$catTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmpCat, ($catDb | ConvertTo-Json -Depth 15), [System.Text.UTF8Encoding]::new($false))
                        Move-Item -Path $tmpCat -Destination $catTargetPath -Force

                        Add-AuditLog $db $user "RULE_$($decision.ToUpper())" "applicabilityRule" $rid "$decision rule $($rule.ruleId) v$($rule.version) [Evidence: $evRef]"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($rule | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/compliance/clients/([^/]+)/evaluate$' -and $Method -eq "GET") {
                        $cid = [Uri]::UnescapeDataString($Matches[1])
                        $client = @($db.clients) | Where-Object { $_.id -eq $cid } | Select-Object -First 1
                        if ($null -eq $client) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }

                        $periodStart = [string]$Req.QueryString["periodStart"]
                        $incCand = ([string]$Req.QueryString["includeCandidates"] -eq "true")
                        $canSeeCand = ($reviewerRoles -contains $user.role)
                        if ($incCand -and -not $canSeeCand) { $incCand = $false }

                        $profile = Build-ClientEvaluationProfile $client $periodStart
                        $regsById = @{}; foreach ($rg in @($catDb.regulations)) { $regsById[[string]$rg.regulationId] = $rg }
                        $srcsById = @{}; foreach ($sr in @($catDb.regulatorySources)) { $srcsById[[string]$sr.sourceId] = $sr }
                        $conds = @($catDb.ruleConditions)

                        $activeRules = @($catDb.applicabilityRules | Where-Object { $_.scope -eq 'Client' -and [string]::IsNullOrWhiteSpace([string]$_.supersededBy) })
                        $approvedOut  = New-Object System.Collections.ArrayList
                        $candidateOut = New-Object System.Collections.ArrayList

                        foreach ($rl in $activeRules) {
                            $isAppr = Test-RuleIsApprovedActive $rl
                            if (-not $isAppr -and -not $incCand) { continue }
                            $ev = Invoke-EvaluateRule $rl $conds $profile $regsById $srcsById $true
                            if ($isAppr) { [void]$approvedOut.Add($ev) }
                            else         { [void]$candidateOut.Add($ev) }
                        }

                        $allShown = @($approvedOut.ToArray()) + @($candidateOut.ToArray())
                        $resp = [PSCustomObject]@{
                            clientId          = $client.id
                            clientName        = $client.name
                            periodStart       = [string]$profile.period_start
                            evaluatedAt       = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                            evaluatedBy       = $user.fullName
                            includeCandidates = $incCand
                            profileSnapshot   = $profile
                            summary = [PSCustomObject]@{
                                approvedTotal  = $approvedOut.Count
                                candidateTotal = $candidateOut.Count
                                applicable     = @($allShown | Where-Object { $_.outcome -eq 'APPLICABLE' }).Count
                                conditional    = @($allShown | Where-Object { $_.outcome -eq 'CONDITIONAL' }).Count
                                unknown        = @($allShown | Where-Object { $_.outcome -eq 'UNKNOWN' }).Count
                                notApplicable  = @($allShown | Where-Object { $_.outcome -eq 'NOT_APPLICABLE' }).Count
                            }
                            approvedResults  = $approvedOut.ToArray()
                            candidateResults = $candidateOut.ToArray()
                        }
                        Send-Json $Res 200 ($resp | ConvertTo-Json -Depth 12)
                        continue
                    }

                    if ($Path -eq "/api/compliance/reviewer-queue" -and $Method -eq "GET") {
                        $pendingRules = @($catDb.applicabilityRules | Where-Object { $_.approvalStatus -eq 'Pending technical review' -and [string]::IsNullOrWhiteSpace([string]$_.supersededBy) })
                        $pendingClass = New-Object System.Collections.ArrayList
                        foreach ($cl in @($db.clients)) {
                            if ($cl.PSObject.Properties.Name -contains 'complianceProfile' -and $null -ne $cl.complianceProfile) {
                                foreach ($prop in $cl.complianceProfile.PSObject.Properties) {
                                    $en = $prop.Value
                                    if ($null -ne $en -and -not $en.verified -and -not [string]::IsNullOrWhiteSpace([string]$en.value)) {
                                        [void]$pendingClass.Add([PSCustomObject]@{
                                            clientId      = $cl.id
                                            clientName    = $cl.name
                                            fieldKey      = $prop.Name
                                            value         = [string]$en.value
                                            source        = [string]$en.source
                                            enteredBy     = [string]$en.enteredBy
                                            enteredByName = [string]$en.enteredByName
                                            enteredAt     = [string]$en.enteredAt
                                        })
                                    }
                                }
                            }
                        }
                        $pendingChanges = @($catDb.regulatoryChangeProposals | Where-Object { $_.status -eq 'Pending review' })
                        $qResp = [PSCustomObject]@{
                            canApprove             = ($reviewerRoles -contains $user.role)
                            pendingRules           = @($pendingRules)
                            pendingClassifications = $pendingClass.ToArray()
                            pendingChangeProposals = @($pendingChanges)
                        }
                        Send-Json $Res 200 ($qResp | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/compliance/tests/run" -and $Method -eq "GET") {
                        $suite = Invoke-ComplianceTestSuite $catDb
                        Send-Json $Res 200 ($suite | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/compliance/interface/obligations" -and $Method -eq "GET") {
                        # Clean Phase 2/3 downstream interface: ONLY Approved active rules, zero filing deadlines created in Phase 1
                        $cid = [string]$Req.QueryString["clientId"]
                        $periodStart = [string]$Req.QueryString["periodStart"]
                        $modFilter = [string]$Req.QueryString["module"]
                        $client = @($db.clients) | Where-Object { $_.id -eq $cid } | Select-Object -First 1
                        if ($null -eq $client) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }
                        $profile = Build-ClientEvaluationProfile $client $periodStart
                        $regsById = @{}; foreach ($rg in @($catDb.regulations)) { $regsById[[string]$rg.regulationId] = $rg }
                        $srcsById = @{}; foreach ($sr in @($catDb.regulatorySources)) { $srcsById[[string]$sr.sourceId] = $sr }
                        $conds = @($catDb.ruleConditions)
                        $obligations = New-Object System.Collections.ArrayList
                        foreach ($rl in @($catDb.applicabilityRules)) {
                            if (-not (Test-RuleIsApprovedActive $rl)) { continue }
                            if ($rl.scope -ne 'Client') { continue }
                            if (-not [string]::IsNullOrWhiteSpace($modFilter) -and ($rl.layer -notlike "*$modFilter*" -and $rl.outputModule -notlike "*$modFilter*")) { continue }
                            $ev = Invoke-EvaluateRule $rl $conds $profile $regsById $srcsById $true
                            if ($ev.outcome -in @('APPLICABLE', 'CONDITIONAL')) { [void]$obligations.Add($ev) }
                        }
                        $iface = [PSCustomObject]@{
                            interfaceVersion = "1.0"
                            phase1Note       = "Approved obligations only. No filing deadlines or tasks are created by Phase 1."
                            clientId         = $client.id
                            periodStart      = [string]$profile.period_start
                            moduleFilter     = $modFilter
                            obligations      = $obligations.ToArray()
                        }
                        Send-Json $Res 200 ($iface | ConvertTo-Json -Depth 12)
                        continue
                    }

                    # --- Step 5: Zero-Egress AI Assistance & Official Source Monitoring ---
                    if ($Path -eq "/api/compliance/ai/ask" -and $Method -eq "POST") {
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $ans = Invoke-CitedComplianceQA ([string]$body.question) $catDb
                        Send-Json $Res 200 ($ans | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/compliance/ai/draft-rule" -and $Method -eq "POST") {
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $draft = Invoke-DraftRuleFromSourceText ([string]$body.sourceId) ([string]$body.sourceText) $catDb
                        Send-Json $Res 200 ($draft | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/compliance/clients/([^/]+)/suggestions$' -and $Method -eq "GET") {
                        $cid = [Uri]::UnescapeDataString($Matches[1])
                        $client = @($db.clients) | Where-Object { $_.id -eq $cid } | Select-Object -First 1
                        if ($null -eq $client) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }
                        $sug = Invoke-SuggestClientClassification $client $catDb
                        Send-Json $Res 200 ($sug | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/compliance/sources" -and $Method -eq "GET") {
                        $out = [PSCustomObject]@{
                            aiMode          = "local-zero-egress"
                            sources         = @($catDb.regulatorySources)
                            changeProposals = @($catDb.regulatoryChangeProposals)
                        }
                        Send-Json $Res 200 ($out | ConvertTo-Json -Depth 12)
                        continue
                    }

                    if ($Path -match '^/api/compliance/sources/([^/]+)/check$' -and $Method -eq "POST") {
                        $sid = [Uri]::UnescapeDataString($Matches[1])
                        $src = @($catDb.regulatorySources) | Where-Object { $_.sourceId -eq $sid } | Select-Object -First 1
                        if ($null -eq $src) { Send-Json $Res 404 '{"error":"Source not found."}'; continue }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $url = [string]$src.officialUrl
                        if ([string]::IsNullOrWhiteSpace($url)) {
                            Send-Json $Res 200 (ConvertTo-Json @{ ok=$false; sourceId=$sid; status="No official URL configured (left blank; not invented)"; changed=$false } -Depth 6)
                            continue
                        }
                        $statusMsg = "Checked"
                        $changed = $false
                        $newHash = ""
                        try {
                            $webRes = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 12
                            $sha = [System.Security.Cryptography.SHA256]::Create()
                            $hashBytes = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes([string]$webRes.Content))
                            $newHash = ([BitConverter]::ToString($hashBytes) -replace '-', '').ToLowerInvariant().Substring(0, 16)
                            $sha.Dispose()
                            $prevHash = [string]$src.lastContentHash
                            if (-not [string]::IsNullOrWhiteSpace($prevHash) -and $prevHash -ne $newHash) {
                                $changed = $true
                                $statusMsg = "Content change detected ($prevHash -> $newHash). Review and raise a Proposed Regulatory Change — no rules were altered automatically."
                            } else {
                                $statusMsg = "Reachable (HTTP $($webRes.StatusCode), hash $newHash). No unreviewed change detected."
                            }
                            $src | Add-Member -NotePropertyName "lastCheckedAt"   -NotePropertyValue $nowUtc  -Force
                            $src | Add-Member -NotePropertyName "lastContentHash" -NotePropertyValue $newHash -Force
                            $src | Add-Member -NotePropertyName "status"          -NotePropertyValue $(if ($changed) { "Change Detected" } else { "Active" }) -Force
                        } catch {
                            $statusMsg = "Could not reach official URL automatically ($($_.Exception.Message)). Verify manually in browser."
                            $src | Add-Member -NotePropertyName "lastCheckedAt" -NotePropertyValue $nowUtc -Force
                        }
                        $tmpCat = "$catTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmpCat, ($catDb | ConvertTo-Json -Depth 15), [System.Text.UTF8Encoding]::new($false))
                        Move-Item -Path $tmpCat -Destination $catTargetPath -Force
                        Add-AuditLog $db $user "SOURCE_CHECK" "regulatorySource" $sid $statusMsg
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; sourceId=$sid; changed=$changed; hash=$newHash; status=$statusMsg; lastCheckedAt=$nowUtc } -Depth 6)
                        continue
                    }

                    if ($Path -eq "/api/compliance/changes/propose" -and $Method -eq "POST") {
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $sid = ([string]$body.sourceId).Trim()
                        $title = ([string]$body.title).Trim()
                        $summary = ([string]$body.summary).Trim()
                        if ([string]::IsNullOrWhiteSpace($sid) -or [string]::IsNullOrWhiteSpace($title)) {
                            Send-Json $Res 400 '{"error":"Source ID and Change Title are required."}'; continue
                        }
                        $safety = Test-UntrustedTextSafety $summary
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $expRules = if ($body.ruleIds) { @($body.ruleIds) } else { @() }
                        $impact = Invoke-ComputeChangeImpact $sid $expRules $db $catDb

                        $propId = "CHG-" + (Get-Date -Format "yyyyMMddHHmmss")
                        $proposal = [PSCustomObject]@{
                            proposalId       = $propId
                            sourceId         = $sid
                            title            = $title
                            summary          = $safety.sanitized
                            evidenceUrl      = ([string]$body.evidenceUrl).Trim()
                            injectionFlagged = $safety.flagged
                            affectedRules    = @($impact.affectedRules)
                            affectedClients  = @($impact.affectedClients)
                            affectedClientCount = @($impact.affectedClients).Count
                            status           = "Pending review"
                            preparerId       = $user.id
                            preparerName     = $user.fullName
                            reviewerId       = ""
                            reviewerName     = ""
                            reviewedAt       = ""
                            reviewNote       = ""
                            createdAt        = $nowUtc
                        }
                        $pList = New-Object System.Collections.ArrayList
                        foreach ($p in @($catDb.regulatoryChangeProposals)) { [void]$pList.Add($p) }
                        [void]$pList.Add($proposal)
                        $catDb | Add-Member -NotePropertyName "regulatoryChangeProposals" -NotePropertyValue $pList.ToArray() -Force

                        $tmpCat = "$catTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmpCat, ($catDb | ConvertTo-Json -Depth 15), [System.Text.UTF8Encoding]::new($false))
                        Move-Item -Path $tmpCat -Destination $catTargetPath -Force
                        Add-AuditLog $db $user "REG_CHANGE_PROPOSED" "regulatoryChangeProposal" $propId "Proposed change for $sid affecting $(@($impact.affectedRules).Count) rule(s) and $(@($impact.affectedClients).Count) client(s)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($proposal | ConvertTo-Json -Depth 12)
                        continue
                    }

                    if ($Path -match '^/api/compliance/changes/([^/]+)/review$' -and $Method -eq "POST") {
                        if ($reviewerRoles -notcontains $user.role) {
                            Send-Json $Res 403 '{"error":"Permission denied. Only authorized reviewers may review regulatory change proposals."}'; continue
                        }
                        $pid = [Uri]::UnescapeDataString($Matches[1])
                        $prop = @($catDb.regulatoryChangeProposals) | Where-Object { $_.proposalId -eq $pid } | Select-Object -First 1
                        if ($null -eq $prop) { Send-Json $Res 404 '{"error":"Change proposal not found."}'; continue }
                        if ([string]$prop.preparerId -eq [string]$user.id) {
                            Send-Json $Res 403 '{"error":"Self-approval is not permitted. Another authorized reviewer must review this proposal."}'; continue
                        }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $decision = [string]$body.decision
                        if ($decision -notin @('Approved', 'Rejected')) { Send-Json $Res 400 '{"error":"Decision must be Approved or Rejected."}'; continue }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $prop | Add-Member -NotePropertyName "status"       -NotePropertyValue $decision       -Force
                        $prop | Add-Member -NotePropertyName "reviewerId"   -NotePropertyValue $user.id        -Force
                        $prop | Add-Member -NotePropertyName "reviewerName" -NotePropertyValue $user.fullName  -Force
                        $prop | Add-Member -NotePropertyName "reviewedAt"   -NotePropertyValue $nowUtc         -Force
                        $prop | Add-Member -NotePropertyName "reviewNote"   -NotePropertyValue ([string]$body.reviewNote) -Force

                        $tmpCat = "$catTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmpCat, ($catDb | ConvertTo-Json -Depth 15), [System.Text.UTF8Encoding]::new($false))
                        Move-Item -Path $tmpCat -Destination $catTargetPath -Force
                        Add-AuditLog $db $user "REG_CHANGE_$($decision.ToUpper())" "regulatoryChangeProposal" $pid "$decision change proposal $pid ($($prop.sourceId))"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($prop | ConvertTo-Json -Depth 10)
                        continue
                    }
                }

                # --- Phase 2 Tax Compliance Module (Step 2: Registration Profile, Portal-Secret Blocker & Gap Report) ---
                if ($Path -like "/api/tax/*") {
                    $taxStagingPath = Join-Path $DataDir "database.staging.json"
                    $taxDb = $db
                    if (-not ($db.PSObject.Properties.Name -contains "taxSources") -and (Test-Path $taxStagingPath)) {
                        $taxDb = Get-Content -Path $taxStagingPath -Raw -Encoding UTF8 | ConvertFrom-Json
                    }
                    $taxReviewerRoles = @("Administrator", "Partner", "Executive Director", "Manager")

                    if ($Path -eq "/api/tax/meta" -and $Method -eq "GET") {
                        $tMeta = [PSCustomObject]@{
                            phase2TaxMeta = $taxDb.phase2TaxMeta
                            taxSources    = @($taxDb.taxSources)
                            counts = [PSCustomObject]@{
                                sources     = @($taxDb.taxSources).Count
                                obligations = @($taxDb.taxObligations).Count
                                extensions  = @($taxDb.taxExtensions).Count
                                calendar    = @($taxDb.taxCalendarItems).Count
                                notices     = @($taxDb.taxNotices).Count
                            }
                        }
                        Send-Json $Res 200 ($tMeta | ConvertTo-Json -Depth 12)
                        continue
                    }

                    if ($Path -eq "/api/tax/gap-report" -and $Method -eq "GET") {
                        $mc = [ordered]@{ 'NTN'=0; 'Federal STRN'=0; 'Provincial / ICT Sales Tax'=0; 'Taxpayer Category'=0; 'Tax Year Type'=0; 'ATL Status'=0; 'Withholding Agent Status'=0 }
                        $cGaps = New-Object System.Collections.ArrayList
                        $duties = New-Object System.Collections.ArrayList
                        $taxEngCnt = 0
                        foreach ($cl in @($db.clients)) {
                            $tp = if ($cl.PSObject.Properties.Name -contains 'taxProfile' -and $null -ne $cl.taxProfile) { $cl.taxProfile } else { $null }
                            $cp = if ($cl.PSObject.Properties.Name -contains 'complianceProfile' -and $null -ne $cl.complianceProfile) { $cl.complianceProfile } else { $null }
                            $hasTax = ($null -ne $cl.services -and $cl.services.PSObject.Properties.Name -contains 'tax' -and $cl.services.tax -eq $true)
                            if ($hasTax) { $taxEngCnt++ }

                            $ntn = if ($tp -and $tp.ntn) { [string]$tp.ntn } else { [string]$cl.ntn }
                            $strn = if ($tp -and $tp.federalStrn) { [string]$tp.federalStrn } else { [string]$cl.strn }
                            $ict = if ($tp -and $tp.ictServicesReg) { [string]$tp.ictServicesReg } else { "" }
                            $provs = if ($tp -and $tp.provincialRegs) { @($tp.provincialRegs) } else { @() }
                            $cat = if ($tp -and $tp.taxpayerCategory) { [string]$tp.taxpayerCategory } else { "" }
                            $tyt = if ($tp -and $tp.taxYearType) { [string]$tp.taxYearType } else { "" }
                            $atl = if ($tp -and $tp.atlStatus -and $tp.atlStatus -ne 'Unknown') { [string]$tp.atlStatus } else { "" }
                            $wht = if ($tp -and $tp.withholdingAgent -and $tp.withholdingAgent -ne 'Unknown') { [string]$tp.withholdingAgent } else { "" }

                            $miss = New-Object System.Collections.ArrayList
                            if ([string]::IsNullOrWhiteSpace($ntn)) { [void]$miss.Add('NTN'); $mc['NTN']++ }
                            if ([string]::IsNullOrWhiteSpace($strn)) { [void]$miss.Add('Federal STRN'); $mc['Federal STRN']++ }
                            if ([string]::IsNullOrWhiteSpace($ict) -and $provs.Count -eq 0) { [void]$miss.Add('Provincial / ICT Sales Tax'); $mc['Provincial / ICT Sales Tax']++ }
                            if ([string]::IsNullOrWhiteSpace($cat)) { [void]$miss.Add('Taxpayer Category'); $mc['Taxpayer Category']++ }
                            if ([string]::IsNullOrWhiteSpace($tyt)) { [void]$miss.Add('Tax Year Type'); $mc['Tax Year Type']++ }
                            if ([string]::IsNullOrWhiteSpace($atl)) { [void]$miss.Add('ATL Status'); $mc['ATL Status']++ }
                            if ([string]::IsNullOrWhiteSpace($wht)) { [void]$miss.Add('Withholding Agent Status'); $mc['Withholding Agent Status']++ }

                            if ($hasTax -and [string]::IsNullOrWhiteSpace($ntn)) {
                                [void]$duties.Add([PSCustomObject]@{ clientId=$cl.id; clientName=$cl.name; clientStatus=[string]$cl.clientStatus; flag="Tax engagement active without NTN — verify registration" })
                            }
                            $sup = if ($cp -and $cp.PSObject.Properties.Name -contains 'supply_type') { [string]$cp.supply_type.value } else { "" }
                            if ($sup -in @('Goods','Both') -and [string]::IsNullOrWhiteSpace($strn)) {
                                [void]$duties.Add([PSCustomObject]@{ clientId=$cl.id; clientName=$cl.name; clientStatus=[string]$cl.clientStatus; flag="Taxable Goods supply without Federal STRN — verify sales tax duty" })
                            }
                            if ($sup -in @('Services','Both') -and [string]::IsNullOrWhiteSpace($ict) -and $provs.Count -eq 0) {
                                [void]$duties.Add([PSCustomObject]@{ clientId=$cl.id; clientName=$cl.name; clientStatus=[string]$cl.clientStatus; flag="Taxable Services without ICT/Provincial Sales Tax registration — verify authority" })
                            }
                            [void]$cGaps.Add([PSCustomObject]@{
                                clientId=$cl.id; clientName=$cl.name; clientStatus=$(if ($cl.clientStatus) { [string]$cl.clientStatus } else { '(Blank)' });
                                ntn=$ntn; federalStrn=$strn; missingCount=$miss.Count; missingFields=$miss.ToArray();
                                completenessPct=[Math]::Round(((7 - $miss.Count) / 7) * 100)
                            })
                        }
                        $tGap = [PSCustomObject]@{
                            generatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                            readOnlyAudit = $true; recordsModified = 0
                            summary = [PSCustomObject]@{
                                totalClients = @($db.clients).Count; taxEngagedClients = $taxEngCnt;
                                missingNtn = $mc['NTN']; missingFederalStrn = $mc['Federal STRN'];
                                missingProvOrIct = $mc['Provincial / ICT Sales Tax']; likelyDutyFlagsCount = $duties.Count
                            }
                            missingCounts = [PSCustomObject]$mc; likelyDuties = $duties.ToArray(); clientGaps = $cGaps.ToArray()
                        }
                        Send-Json $Res 200 ($tGap | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/tax/clients/([^/]+)/profile$' -and $Method -eq "POST") {
                        $rawBody = Get-RequestBody $Req
                        # HARD SECURITY RULE: Reject IRIS / provincial portal passwords, PINs, or OTPs
                        if ($rawBody -imatch '"?(iris_?password|portal_?password|iris_?pin|portal_?pin|password|otp_?code)"?\s*:' -or $rawBody -imatch '\b(iris\s+password|portal\s+password|iris\s+pin|portal\s+pin|one[- ]time\s+code)\b') {
                            Send-Json $Res 400 '{"error":"PROHIBITED: Storing IRIS or provincial portal passwords, PINs, or one-time codes in the CRM is strictly forbidden."}'; continue
                        }
                        $cid = [Uri]::UnescapeDataString($Matches[1])
                        $client = @($db.clients) | Where-Object { $_.id -eq $cid } | Select-Object -First 1
                        if ($null -eq $client) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }
                        $body = $rawBody | ConvertFrom-Json
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $tpObj = [PSCustomObject]@{
                            ntn                 = [string]$body.ntn
                            ntnEffectiveFrom    = [string]$body.ntnEffectiveFrom
                            ntnEvidenceRef      = [string]$body.ntnEvidenceRef
                            federalStrn         = [string]$body.federalStrn
                            strnEffectiveFrom   = [string]$body.strnEffectiveFrom
                            strnEvidenceRef     = [string]$body.strnEvidenceRef
                            ictServicesReg      = [string]$body.ictServicesReg
                            ictEffectiveFrom    = [string]$body.ictEffectiveFrom
                            provincialRegs      = if ($body.provincialRegs) { @($body.provincialRegs) } else { @() }
                            taxpayerCategory    = [string]$body.taxpayerCategory
                            businessActivities  = [string]$body.businessActivities
                            operatingLocations  = [string]$body.operatingLocations
                            taxYearType         = [string]$body.taxYearType
                            taxYearStart        = [string]$body.taxYearStart
                            taxYearEnd          = [string]$body.taxYearEnd
                            specialYearApproval = [string]$body.specialYearApproval
                            atlStatus           = if ($body.atlStatus) { [string]$body.atlStatus } else { "Unknown" }
                            atlAsAtDate         = [string]$body.atlAsAtDate
                            withholdingAgent    = if ($body.withholdingAgent) { [string]$body.withholdingAgent } else { "Unknown" }
                            whtSectionBasis     = [string]$body.whtSectionBasis
                            exemptionsNote      = [string]$body.exemptionsNote
                            enteredBy           = $user.id
                            enteredByName       = $user.fullName
                            enteredAt           = $nowUtc
                            verified            = $false
                            verifiedBy          = ""
                            verifiedByName      = ""
                            verifiedAt          = ""
                        }
                        $client | Add-Member -NotePropertyName "taxProfile" -NotePropertyValue $tpObj -Force
                        $db.updatedAt = $nowUtc
                        Add-AuditLog $db $user "TAX_PROFILE_UPDATE" "client" $cid "Updated tax registration profile (NTN=$($tpObj.ntn), STRN=$($tpObj.federalStrn), ICT=$($tpObj.ictServicesReg), Prov=$($tpObj.provincialRegs.Count))"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($tpObj | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/tax/clients/([^/]+)/verify$' -and $Method -eq "POST") {
                        if ($taxReviewerRoles -notcontains $user.role) {
                            Send-Json $Res 403 '{"error":"Permission denied. Only authorized reviewers may verify tax registration profiles."}'; continue
                        }
                        $cid = [Uri]::UnescapeDataString($Matches[1])
                        $client = @($db.clients) | Where-Object { $_.id -eq $cid } | Select-Object -First 1
                        if ($null -eq $client -or -not ($client.PSObject.Properties.Name -contains "taxProfile")) {
                            Send-Json $Res 404 '{"error":"Tax profile not found on this client."}'; continue
                        }
                        if ([string]$client.taxProfile.enteredBy -eq [string]$user.id) {
                            Send-Json $Res 403 '{"error":"Self-verification is not permitted. Another authorized reviewer must verify this tax profile."}'; continue
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $client.taxProfile | Add-Member -NotePropertyName "verified"       -NotePropertyValue $true          -Force
                        $client.taxProfile | Add-Member -NotePropertyName "verifiedBy"     -NotePropertyValue $user.id       -Force
                        $client.taxProfile | Add-Member -NotePropertyName "verifiedByName" -NotePropertyValue $user.fullName -Force
                        $client.taxProfile | Add-Member -NotePropertyName "verifiedAt"     -NotePropertyValue $nowUtc        -Force
                        $db.updatedAt = $nowUtc
                        Add-AuditLog $db $user "TAX_PROFILE_VERIFY" "client" $cid "Verified tax registration profile"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($client.taxProfile | ConvertTo-Json -Depth 10)
                        continue
                    }

                    # --- Phase 2 Step 3: Tax Obligation Catalogue & Reviewer Approval Gate ---
                    $taxTargetPath = if ($db.PSObject.Properties.Name -contains "taxSources") { $DbFile } else { $taxStagingPath }

                    if ($Path -eq "/api/tax/obligations" -and $Method -eq "GET") {
                        $srcMap = @{}; foreach ($s in @($taxDb.taxSources)) { $srcMap[[string]$s.sourceId] = $s }
                        $outObls = foreach ($o in @($taxDb.taxObligations)) {
                            $src = if ($srcMap.ContainsKey([string]$o.sourceId)) { $srcMap[[string]$o.sourceId] } else { $null }
                            $isAppr = ([string]$o.approvalStatus -eq 'Approved') -and [string]::IsNullOrWhiteSpace([string]$o.supersededBy) -and (-not [string]::IsNullOrWhiteSpace([string]$o.reviewerId)) -and (-not [string]::IsNullOrWhiteSpace([string]$o.evidenceRef)) -and ([int]$o.sourceRank -lt 3)
                            [PSCustomObject]@{
                                id = $o.id; obligationId = $o.obligationId; version = $o.version;
                                taxType = $o.taxType; dutyType = $o.dutyType; title = $o.title;
                                legalProvision = $o.legalProvision; authority = $o.authority;
                                taxpayerCategories = $o.taxpayerCategories; jurisdiction = $o.jurisdiction;
                                frequency = $o.frequency; taxPeriodRule = $o.taxPeriodRule;
                                dueDateFormula = $o.dueDateFormula;
                                dueDateDisplay = $(if ($isAppr -and $o.startingDateToVerify) { $o.startingDateToVerify } else { "Due Date Pending Verification" });
                                startingDateToVerify = $o.startingDateToVerify;
                                holidayRule = $o.holidayRule; effectiveFrom = $o.effectiveFrom; effectiveTo = $o.effectiveTo;
                                filingMethod = $o.filingMethod; requiredDocuments = $o.requiredDocuments; penaltyProvision = $o.penaltyProvision;
                                sourceId = $o.sourceId; sourceRank = $o.sourceRank;
                                sourceUrl = $(if ($src) { $src.officialUrl } else { "" });
                                firstWave = [bool]$o.firstWave; supersededBy = $o.supersededBy;
                                preparerId = $o.preparerId; preparerName = $o.preparerName;
                                reviewerId = $o.reviewerId; reviewerName = $o.reviewerName;
                                reviewDate = $o.reviewDate; evidenceRef = $o.evidenceRef; reviewNote = $o.reviewNote;
                                approvalStatus = $o.approvalStatus; isApprovedActive = $isAppr
                            }
                        }
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @($outObls) -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/tax/obligations/propose" -and $Method -eq "POST") {
                        $rawBody = Get-RequestBody $Req
                        if ($rawBody -imatch '\b(iris\s+password|portal\s+password|iris\s+pin|portal\s+pin|one[- ]time\s+code)\b') {
                            Send-Json $Res 400 '{"error":"PROHIBITED: Portal credentials are strictly forbidden."}'; continue
                        }
                        $body = $rawBody | ConvertFrom-Json
                        $oid = ([string]$body.obligationId).Trim().ToUpper()
                        $title = ([string]$body.title).Trim()
                        if ([string]::IsNullOrWhiteSpace($oid) -or [string]::IsNullOrWhiteSpace($title)) {
                            Send-Json $Res 400 '{"error":"Obligation ID and Title are required."}'; continue
                        }
                        $existing = @($taxDb.taxObligations | Where-Object { $_.obligationId -eq $oid })
                        $nextVer = "0.1"
                        if ($existing.Count -gt 0) {
                            $maxV = 0.0
                            foreach ($ex in $existing) { $dv = 0.0; if ([double]::TryParse([string]$ex.version, [ref]$dv) -and $dv -gt $maxV) { $maxV = $dv } }
                            $nextVer = ([Math]::Round($maxV + 0.1, 1)).ToString("0.0")
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $newObl = [PSCustomObject]@{
                            id = "${oid}_v${nextVer}"; obligationId = $oid; version = $nextVer;
                            taxType = if ($body.taxType) { [string]$body.taxType } else { "Income Tax" };
                            dutyType = if ($body.dutyType) { [string]$body.dutyType } else { "Filing" };
                            title = $title; legalProvision = [string]$body.legalProvision;
                            authority = if ($body.authority) { [string]$body.authority } else { "FBR" };
                            taxpayerCategories = if ($body.taxpayerCategories) { [string]$body.taxpayerCategories } else { "All" };
                            jurisdiction = if ($body.jurisdiction) { [string]$body.jurisdiction } else { "Federal" };
                            conditions = @();
                            frequency = if ($body.frequency) { [string]$body.frequency } else { "Annual" };
                            taxPeriodRule = [string]$body.taxPeriodRule;
                            dueDateFormula = [string]$body.dueDateFormula;
                            startingDateToVerify = [string]$body.startingDateToVerify;
                            holidayRule = [string]$body.holidayRule;
                            effectiveFrom = [string]$body.effectiveFrom; effectiveTo = [string]$body.effectiveTo;
                            filingMethod = [string]$body.filingMethod; requiredDocuments = [string]$body.requiredDocuments;
                            penaltyProvision = [string]$body.penaltyProvision;
                            sourceId = [string]$body.sourceId;
                            sourceRank = if ($body.sourceRank) { [int]$body.sourceRank } else { 1 };
                            firstWave = $false; supersededBy = $null;
                            preparerId = $user.id; preparerName = $user.fullName;
                            reviewerId = ""; reviewerName = ""; reviewDate = "";
                            evidenceRef = [string]$body.evidenceRef; reviewNote = "";
                            approvalStatus = "Pending technical review";
                            createdAt = $nowUtc; updatedAt = $nowUtc
                        }
                        $list = New-Object System.Collections.ArrayList
                        foreach ($o in @($taxDb.taxObligations)) { [void]$list.Add($o) }
                        [void]$list.Add($newObl)
                        $taxDb | Add-Member -NotePropertyName "taxObligations" -NotePropertyValue $list.ToArray() -Force
                        $tmp = "$taxTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($taxDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $taxTargetPath -Force
                        Add-AuditLog $db $user "TAX_OBLIGATION_PROPOSED" "taxObligation" $newObl.id "Proposed tax obligation $oid v$nextVer (Pending technical review)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($newObl | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/tax/obligations/([^/]+)/review$' -and $Method -eq "POST") {
                        if ($taxReviewerRoles -notcontains $user.role) {
                            Send-Json $Res 403 '{"error":"Permission denied. Only authorized reviewers may approve or reject tax obligations."}'; continue
                        }
                        $recId = [Uri]::UnescapeDataString($Matches[1])
                        $obl = @($taxDb.taxObligations) | Where-Object { $_.id -eq $recId } | Select-Object -First 1
                        if ($null -eq $obl) { Send-Json $Res 404 '{"error":"Tax obligation record not found."}'; continue }
                        if ([string]$obl.preparerId -eq [string]$user.id) {
                            Send-Json $Res 403 '{"error":"Self-approval is not permitted. Another authorized reviewer must approve this tax obligation."}'; continue
                        }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $decision = [string]$body.decision
                        if ($decision -notin @('Approved', 'Rejected')) { Send-Json $Res 400 '{"error":"Decision must be Approved or Rejected."}'; continue }
                        $legalProv = ([string]$body.legalProvision).Trim()
                        $evRef = ([string]$body.evidenceRef).Trim()
                        $sRank = if ($body.sourceRank) { [int]$body.sourceRank } else { [int]$obl.sourceRank }
                        if ($decision -eq 'Approved') {
                            if ($sRank -ge 3) {
                                Send-Json $Res 400 '{"error":"Secondary commentary (Rank 3) can raise an alert but cannot support an Approved obligation rule. Cite a Statute/Gazette Notification (Rank 1) or Official Provision."}'; continue
                            }
                            if ([string]::IsNullOrWhiteSpace($legalProv) -or [string]::IsNullOrWhiteSpace($evRef)) {
                                Send-Json $Res 400 '{"error":"Both Legal Provision (statute section) and Evidence Reference are mandatory to approve a tax obligation."}'; continue
                            }
                            foreach ($other in @($taxDb.taxObligations)) {
                                if ($other.obligationId -eq $obl.obligationId -and $other.id -ne $obl.id -and [string]::IsNullOrWhiteSpace([string]$other.supersededBy)) {
                                    $other | Add-Member -NotePropertyName "supersededBy"   -NotePropertyValue $obl.id      -Force
                                    $other | Add-Member -NotePropertyName "approvalStatus" -NotePropertyValue "Superseded" -Force
                                }
                            }
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $obl | Add-Member -NotePropertyName "legalProvision" -NotePropertyValue $legalProv       -Force
                        $obl | Add-Member -NotePropertyName "evidenceRef"    -NotePropertyValue $evRef           -Force
                        $obl | Add-Member -NotePropertyName "sourceRank"     -NotePropertyValue $sRank           -Force
                        if ($body.holidayRule)      { $obl | Add-Member -NotePropertyName "holidayRule"      -NotePropertyValue ([string]$body.holidayRule)      -Force }
                        if ($body.penaltyProvision) { $obl | Add-Member -NotePropertyName "penaltyProvision" -NotePropertyValue ([string]$body.penaltyProvision) -Force }
                        $obl | Add-Member -NotePropertyName "reviewNote"     -NotePropertyValue ([string]$body.reviewNote) -Force
                        $obl | Add-Member -NotePropertyName "approvalStatus" -NotePropertyValue $decision        -Force
                        $obl | Add-Member -NotePropertyName "reviewerId"     -NotePropertyValue $user.id         -Force
                        $obl | Add-Member -NotePropertyName "reviewerName"   -NotePropertyValue $user.fullName   -Force
                        $obl | Add-Member -NotePropertyName "reviewDate"     -NotePropertyValue (Get-Date).ToString("yyyy-MM-dd") -Force
                        $obl | Add-Member -NotePropertyName "updatedAt"      -NotePropertyValue $nowUtc          -Force

                        $tmp = "$taxTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($taxDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $taxTargetPath -Force
                        Add-AuditLog $db $user "TAX_OBLIGATION_$($decision.ToUpper())" "taxObligation" $recId "$decision $($obl.obligationId) v$($obl.version) [$legalProv | $evRef]"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($obl | ConvertTo-Json -Depth 10)
                        continue
                    }

                    # --- Phase 2 Step 4: Extensions, Calendar Generation (Idempotent), Task Scope, Evidence & Nil/Revised Returns ---
                    if ($Path -eq "/api/tax/extensions" -and $Method -eq "GET") {
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @($taxDb.taxExtensions) -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/tax/extensions" -and $Method -eq "POST") {
                        if ($taxReviewerRoles -notcontains $user.role) {
                            Send-Json $Res 403 '{"error":"Permission denied. Only authorized reviewers may record tax extensions."}'; continue
                        }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        if ([string]::IsNullOrWhiteSpace([string]$body.referenceNo) -or [string]::IsNullOrWhiteSpace([string]$body.extendedDueDate) -or [string]::IsNullOrWhiteSpace([string]$body.evidenceRef)) {
                            Send-Json $Res 400 '{"error":"Extension reference number, extended due date, and evidence reference are required."}'; continue
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $extObj = [PSCustomObject]@{
                            extensionId        = "EXT-" + (Get-Date -Format "yyyyMMddHHmmss")
                            referenceNo        = ([string]$body.referenceNo).Trim()
                            authority          = if ($body.authority) { [string]$body.authority } else { "FBR" }
                            obligationIds      = if ($body.obligationIds) { @($body.obligationIds) } else { @() }
                            taxpayerCategories = if ($body.taxpayerCategories) { [string]$body.taxpayerCategories } else { "All" }
                            jurisdiction       = if ($body.jurisdiction) { [string]$body.jurisdiction } else { "Federal" }
                            taxPeriods         = if ($body.taxPeriods) { @($body.taxPeriods) } else { @() }
                            clientId           = ([string]$body.clientId).Trim()
                            extendedDueDate    = ([string]$body.extendedDueDate).Trim()
                            evidenceRef        = ([string]$body.evidenceRef).Trim()
                            approvedBy         = $user.fullName
                            approvedAt         = $nowUtc
                            createdAt          = $nowUtc
                        }
                        $eList = New-Object System.Collections.ArrayList
                        foreach ($e in @($taxDb.taxExtensions)) { [void]$eList.Add($e) }
                        [void]$eList.Add($extObj)
                        $taxDb | Add-Member -NotePropertyName "taxExtensions" -NotePropertyValue $eList.ToArray() -Force
                        $tmp = "$taxTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($taxDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $taxTargetPath -Force
                        Add-AuditLog $db $user "TAX_EXTENSION_ADDED" "taxExtension" $extObj.extensionId "Recorded extension $($extObj.referenceNo) -> $($extObj.extendedDueDate) (Client scope: $(if ($extObj.clientId) { $extObj.clientId } else { 'General' }))"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($extObj | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/tax/calendar" -and $Method -eq "GET") {
                        $items = @($taxDb.taxCalendarItems)
                        $fCid = [string]$Req.QueryString["clientId"]
                        $fJur = [string]$Req.QueryString["jurisdiction"]
                        $fTyp = [string]$Req.QueryString["taxType"]
                        if ($fCid) { $items = @($items | Where-Object { $_.clientId -eq $fCid }) }
                        if ($fJur -and $fJur -ne 'All') { $items = @($items | Where-Object { $_.jurisdiction -eq $fJur }) }
                        if ($fTyp -and $fTyp -ne 'All') { $items = @($items | Where-Object { $_.taxType -eq $fTyp }) }
                        foreach ($it in $items) {
                            $eff = if ($it.extendedDueDate) { [string]$it.extendedDueDate } else { [string]$it.statutoryDueDate }
                            $it | Add-Member -NotePropertyName "dueStatus" -NotePropertyValue (Get-CalculatedDueStatus $eff $it.workStatus $it.filedOrPaidDate) -Force
                        }
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @($items) -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/tax/calendar/generate" -and $Method -eq "POST") {
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $cid = [string]$body.clientId
                        $ty  = if ($body.taxYear) { [int]$body.taxYear } else { (Get-Date).Year + 1 }
                        $syncTasks = [bool]$body.syncCrmTasks
                        $client = @($db.clients) | Where-Object { $_.id -eq $cid } | Select-Object -First 1
                        if ($null -eq $client) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }

                        $summary = Invoke-GenerateTaxCalendar $client $ty $taxDb $db $syncTasks @()
                        $tmp = "$taxTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($taxDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $taxTargetPath -Force
                        Add-AuditLog $db $user "TAX_CALENDAR_GENERATED" "client" $cid "Generated TY-$ty tax calendar: added=$($summary.added), updated=$($summary.updated), preservedFiled=$($summary.preservedFiled), crmTasks=$($summary.crmTasksCreated)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($summary | ConvertTo-Json -Depth 8)
                        continue
                    }

                    if ($Path -match '^/api/tax/calendar/([^/]+)/confirm$' -and $Method -eq "POST") {
                        if ($taxReviewerRoles -notcontains $user.role) {
                            Send-Json $Res 403 '{"error":"Permission denied. Only authorized reviewers may confirm generated tax calendars."}'; continue
                        }
                        $calId = [Uri]::UnescapeDataString($Matches[1])
                        $item = @($taxDb.taxCalendarItems) | Where-Object { $_.calendarId -eq $calId } | Select-Object -First 1
                        if ($null -eq $item) { Send-Json $Res 404 '{"error":"Calendar item not found."}'; continue }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $item | Add-Member -NotePropertyName "calendarConfirmedBy" -NotePropertyValue $user.fullName -Force
                        $item | Add-Member -NotePropertyName "calendarConfirmedAt" -NotePropertyValue $nowUtc        -Force
                        $tmp = "$taxTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($taxDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $taxTargetPath -Force
                        Add-AuditLog $db $user "TAX_CALENDAR_CONFIRMED" "taxCalendarItem" $calId "Confirmed tax calendar item $calId"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($item | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/tax/calendar/([^/]+)/update$' -and $Method -eq "POST") {
                        $rawBody = Get-RequestBody $Req
                        if ($rawBody -imatch '\b(iris\s+password|portal\s+password|iris\s+pin|portal\s+pin|one[- ]time\s+code)\b') {
                            Send-Json $Res 400 '{"error":"PROHIBITED: Portal credentials are strictly forbidden."}'; continue
                        }
                        $calId = [Uri]::UnescapeDataString($Matches[1])
                        $item = @($taxDb.taxCalendarItems) | Where-Object { $_.calendarId -eq $calId } | Select-Object -First 1
                        if ($null -eq $item) { Send-Json $Res 404 '{"error":"Calendar item not found."}'; continue }
                        $body = $rawBody | ConvertFrom-Json
                        $newStatus = if ($body.workStatus) { [string]$body.workStatus } else { [string]$item.workStatus }
                        $validStatuses = @('Not Started','In Progress','Pending Client Information','Pending Review','Filed or Paid','Completed')
                        if ($validStatuses -notcontains $newStatus) { Send-Json $Res 400 '{"error":"Invalid workStatus."}'; continue }

                        # Evidence gate for Filed or Paid
                        if ($newStatus -eq 'Filed or Paid') {
                            $rt = ([string]$body.receiptType).Trim()
                            $rn = ([string]$body.filingReferenceNo).Trim()
                            $fd = ([string]$body.filedOrPaidDate).Trim()
                            if ([string]::IsNullOrWhiteSpace($rt) -or [string]::IsNullOrWhiteSpace($rn) -or [string]::IsNullOrWhiteSpace($fd)) {
                                Send-Json $Res 400 '{"error":"Marking Filed or Paid requires Receipt Type (Acknowledgement/CPR), Reference Number, and Filing/Payment Date."}'; continue
                            }
                            $item | Add-Member -NotePropertyName "receiptType"       -NotePropertyValue $rt -Force
                            $item | Add-Member -NotePropertyName "filingReferenceNo" -NotePropertyValue $rn -Force
                            $item | Add-Member -NotePropertyName "filedOrPaidDate"   -NotePropertyValue $fd -Force
                            if ($body.evidenceFileRef) { $item | Add-Member -NotePropertyName "evidenceFileRef" -NotePropertyValue ([string]$body.evidenceFileRef) -Force }
                            $item | Add-Member -NotePropertyName "filedBy"           -NotePropertyValue $user.id -Force
                        }

                        # Reviewer approval & no self-approval gate for Completed
                        if ($newStatus -eq 'Completed') {
                            if ($taxReviewerRoles -notcontains $user.role) {
                                Send-Json $Res 403 '{"error":"Permission denied. Marking Completed requires reviewer approval."}'; continue
                            }
                            if ([string]::IsNullOrWhiteSpace([string]$item.filingReferenceNo) -or [string]::IsNullOrWhiteSpace([string]$item.filedOrPaidDate)) {
                                Send-Json $Res 400 '{"error":"Cannot mark Completed before filing/payment evidence (reference number & date) is recorded."}'; continue
                            }
                            if (-not [string]::IsNullOrWhiteSpace([string]$item.filedBy) -and [string]$item.filedBy -eq [string]$user.id) {
                                Send-Json $Res 403 '{"error":"Self-approval is not permitted. Another authorized reviewer must mark Completed."}'; continue
                            }
                            $item | Add-Member -NotePropertyName "completedApprovedBy" -NotePropertyValue $user.fullName -Force
                            $item | Add-Member -NotePropertyName "completedApprovedAt" -NotePropertyValue (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ") -Force
                        }

                        if ($null -ne $body.assignedEmployeeId) {
                            $emp = @($db.users | Where-Object { $_.id -eq $body.assignedEmployeeId }) | Select-Object -First 1
                            $item | Add-Member -NotePropertyName "assignedEmployeeId"   -NotePropertyValue ([string]$body.assignedEmployeeId) -Force
                            $item | Add-Member -NotePropertyName "assignedEmployeeName" -NotePropertyValue $(if ($emp) { $emp.fullName } else { "" }) -Force
                        }
                        if ($null -ne $body.inTfcoScope) { $item | Add-Member -NotePropertyName "inTfcoScope" -NotePropertyValue ([bool]$body.inTfcoScope) -Force }
                        if ($body.internalTargetDate)    { $item | Add-Member -NotePropertyName "internalTargetDate" -NotePropertyValue ([string]$body.internalTargetDate) -Force }

                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $effDue = if ($item.extendedDueDate) { [string]$item.extendedDueDate } else { [string]$item.statutoryDueDate }
                        $item | Add-Member -NotePropertyName "workStatus" -NotePropertyValue $newStatus -Force
                        $item | Add-Member -NotePropertyName "dueStatus"  -NotePropertyValue (Get-CalculatedDueStatus $effDue $newStatus $item.filedOrPaidDate) -Force
                        $item | Add-Member -NotePropertyName "updatedAt"  -NotePropertyValue $nowUtc -Force

                        $tmp = "$taxTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($taxDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $taxTargetPath -Force
                        Add-AuditLog $db $user "TAX_CALENDAR_UPDATE" "taxCalendarItem" $calId "Updated $calId -> workStatus=$newStatus"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($item | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/tax/calendar/([^/]+)/variant$' -and $Method -eq "POST") {
                        # Handle Nil and Revised returns as their own separate linked records
                        $calId = [Uri]::UnescapeDataString($Matches[1])
                        $orig = @($taxDb.taxCalendarItems) | Where-Object { $_.calendarId -eq $calId } | Select-Object -First 1
                        if ($null -eq $orig) { Send-Json $Res 404 '{"error":"Original calendar item not found."}'; continue }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $vType = [string]$body.returnType
                        if ($vType -notin @('Nil', 'Revised')) { Send-Json $Res 400 '{"error":"returnType must be Nil or Revised."}'; continue }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $newId = "$($orig.calendarId)-$($vType.ToUpper())-" + (Get-Date -Format "HHmmss")
                        $clone = ($orig | ConvertTo-Json -Depth 8 | ConvertFrom-Json)
                        $clone | Add-Member -NotePropertyName "calendarId"          -NotePropertyValue $newId       -Force
                        $clone | Add-Member -NotePropertyName "returnType"          -NotePropertyValue $vType       -Force
                        $clone | Add-Member -NotePropertyName "parentCalendarId"    -NotePropertyValue $orig.calendarId -Force
                        $clone | Add-Member -NotePropertyName "workStatus"          -NotePropertyValue "Not Started" -Force
                        $clone | Add-Member -NotePropertyName "receiptType"         -NotePropertyValue ""           -Force
                        $clone | Add-Member -NotePropertyName "filingReferenceNo"   -NotePropertyValue ""           -Force
                        $clone | Add-Member -NotePropertyName "filedOrPaidDate"     -NotePropertyValue ""           -Force
                        $clone | Add-Member -NotePropertyName "completedApprovedBy" -NotePropertyValue ""           -Force
                        $clone | Add-Member -NotePropertyName "createdAt"           -NotePropertyValue $nowUtc      -Force
                        $clone | Add-Member -NotePropertyName "updatedAt"           -NotePropertyValue $nowUtc      -Force

                        $cList = New-Object System.Collections.ArrayList
                        foreach ($it in @($taxDb.taxCalendarItems)) { [void]$cList.Add($it) }
                        [void]$cList.Add($clone)
                        $taxDb | Add-Member -NotePropertyName "taxCalendarItems" -NotePropertyValue $cList.ToArray() -Force
                        $tmp = "$taxTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($taxDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $taxTargetPath -Force
                        Add-AuditLog $db $user "TAX_VARIANT_CREATED" "taxCalendarItem" $newId "Created $vType return record linked to $($orig.calendarId)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($clone | ConvertTo-Json -Depth 10)
                        continue
                    }

                    # --- Phase 2 Step 5: Notices & Proceedings Register, Tax Dashboard, Tax AI Assistant & Update Monitoring ---
                    if ($Path -eq "/api/tax/notices" -and $Method -eq "GET") {
                        $nOut = foreach ($n in @($taxDb.taxNotices)) {
                            $n | Add-Member -NotePropertyName "escalation" -NotePropertyValue (Get-NoticeEscalation ([string]$n.responseDeadline) ([string]$n.status)) -Force
                            $n
                        }
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @($nOut) -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/tax/notices" -and $Method -eq "POST") {
                        $rawBody = Get-RequestBody $Req
                        if ($rawBody -imatch '\b(iris\s+password|portal\s+password|iris\s+pin|portal\s+pin|one[- ]time\s+code)\b') {
                            Send-Json $Res 400 '{"error":"PROHIBITED: Portal credentials are strictly forbidden."}'; continue
                        }
                        $body = $rawBody | ConvertFrom-Json
                        if ([string]::IsNullOrWhiteSpace([string]$body.clientId) -or [string]::IsNullOrWhiteSpace([string]$body.authority) -or [string]::IsNullOrWhiteSpace([string]$body.dateServed) -or [string]::IsNullOrWhiteSpace([string]$body.responseDeadline)) {
                            Send-Json $Res 400 '{"error":"Client, authority, date served, and response/appeal deadline are required."}'; continue
                        }
                        $cl = @($db.clients | Where-Object { $_.id -eq $body.clientId }) | Select-Object -First 1
                        if ($null -eq $cl) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }
                        $own = @($db.users | Where-Object { $_.id -eq $body.ownerId }) | Select-Object -First 1
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $nid = "NTC-" + (Get-Date -Format "yyyyMMddHHmmss")
                        $nObj = [PSCustomObject]@{
                            noticeId            = $nid
                            clientId            = [string]$cl.id
                            clientName          = [string]$cl.name
                            noticeType          = if ($body.noticeType) { [string]$body.noticeType } else { "Notice" }
                            authority           = ([string]$body.authority).Trim()
                            sectionRef          = ([string]$body.sectionRef).Trim()
                            taxYear             = ([string]$body.taxYear).Trim()
                            amountPkr           = if ($body.amountPkr) { [double]$body.amountPkr } else { 0 }
                            dateServed          = ([string]$body.dateServed).Trim()
                            responseDeadline    = ([string]$body.responseDeadline).Trim()
                            deadlineConfirmedBy = ""
                            deadlineConfirmedAt = ""
                            hearingDates        = if ($body.hearingDates) { @($body.hearingDates) } else { @() }
                            ownerId             = if ($own) { [string]$own.id } else { $user.id }
                            ownerName           = if ($own) { [string]$own.fullName } else { $user.fullName }
                            outcome             = [string]$body.outcome
                            status              = if ($body.status) { [string]$body.status } else { "Open" }
                            evidenceRef         = ([string]$body.evidenceRef).Trim()
                            createdBy           = $user.id
                            createdAt           = $nowUtc
                            updatedAt           = $nowUtc
                            escalation          = (Get-NoticeEscalation ([string]$body.responseDeadline) "Open")
                        }
                        $nList = New-Object System.Collections.ArrayList
                        foreach ($x in @($taxDb.taxNotices)) { [void]$nList.Add($x) }
                        [void]$nList.Add($nObj)
                        $taxDb | Add-Member -NotePropertyName "taxNotices" -NotePropertyValue $nList.ToArray() -Force
                        $tmp = "$taxTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($taxDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $taxTargetPath -Force
                        Add-AuditLog $db $user "TAX_NOTICE_LOGGED" "taxNotice" $nid "Logged $($nObj.noticeType) for $($cl.name) ($($nObj.authority) $($nObj.sectionRef)) due $($nObj.responseDeadline)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($nObj | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/tax/notices/([^/]+)/confirm$' -and $Method -eq "POST") {
                        if ($taxReviewerRoles -notcontains $user.role) {
                            Send-Json $Res 403 '{"error":"Permission denied. Only authorized reviewers may confirm notice deadlines."}'; continue
                        }
                        $nid = [Uri]::UnescapeDataString($Matches[1])
                        $n = @($taxDb.taxNotices) | Where-Object { $_.noticeId -eq $nid } | Select-Object -First 1
                        if ($null -eq $n) { Send-Json $Res 404 '{"error":"Notice not found."}'; continue }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $n | Add-Member -NotePropertyName "deadlineConfirmedBy" -NotePropertyValue $user.fullName -Force
                        $n | Add-Member -NotePropertyName "deadlineConfirmedAt" -NotePropertyValue $nowUtc        -Force
                        $n | Add-Member -NotePropertyName "updatedAt"           -NotePropertyValue $nowUtc        -Force
                        $tmp = "$taxTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($taxDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $taxTargetPath -Force
                        Add-AuditLog $db $user "TAX_NOTICE_DEADLINE_CONFIRMED" "taxNotice" $nid "Confirmed response deadline $($n.responseDeadline) against actual notice"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($n | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/tax/dashboard" -and $Method -eq "GET") {
                        $fEmp = [string]$Req.QueryString["employeeId"]
                        $fCid = [string]$Req.QueryString["clientId"]
                        $fTyp = [string]$Req.QueryString["taxType"]
                        $fJur = [string]$Req.QueryString["jurisdiction"]

                        $cal = @($taxDb.taxCalendarItems)
                        if ($fEmp) { $cal = @($cal | Where-Object { $_.assignedEmployeeId -eq $fEmp }) }
                        if ($fCid) { $cal = @($cal | Where-Object { $_.clientId -eq $fCid }) }
                        if ($fTyp -and $fTyp -ne 'All') { $cal = @($cal | Where-Object { $_.taxType -eq $fTyp }) }
                        if ($fJur -and $fJur -ne 'All') { $cal = @($cal | Where-Object { $_.jurisdiction -eq $fJur }) }
                        foreach ($it in $cal) {
                            $eff = if ($it.extendedDueDate) { [string]$it.extendedDueDate } else { [string]$it.statutoryDueDate }
                            $it | Add-Member -NotePropertyName "dueStatus" -NotePropertyValue (Get-CalculatedDueStatus $eff $it.workStatus $it.filedOrPaidDate) -Force
                        }

                        $openNotices = @($taxDb.taxNotices | Where-Object { $_.status -notin @('Decided','Closed') })
                        if ($fCid) { $openNotices = @($openNotices | Where-Object { $_.clientId -eq $fCid }) }
                        if ($fEmp) { $openNotices = @($openNotices | Where-Object { $_.ownerId -eq $fEmp }) }

                        $taxClients = @($db.clients | Where-Object { $null -ne $_.services -and $_.services.tax -eq $true })
                        $unverifiedObls = @($taxDb.taxObligations | Where-Object { $_.approvalStatus -eq 'Pending technical review' -and [string]::IsNullOrWhiteSpace([string]$_.supersededBy) })
                        $failedSources  = @($taxDb.taxSources | Where-Object { $_.status -like 'Check Failed*' })
                        $newNotifs      = @($db.regulatoryChangeProposals | Where-Object { $_.status -eq 'Pending review' -and $_.sourceId -match 'FBR|PRA|SRB|KPRA|BRA|TAX' })

                        $dash = [PSCustomObject]@{
                            asAtDate = (Get-Date).ToString('yyyy-MM-dd')
                            metrics = [PSCustomObject]@{
                                clientsWithTaxEngagements = $taxClients.Count
                                upcomingFilingsPayments   = @($cal | Where-Object { $_.dueStatus -in @('Upcoming','Due Today') -and $_.workStatus -notin @('Filed or Paid','Completed') }).Count
                                overdueFilingsPayments    = @($cal | Where-Object { $_.dueStatus -eq 'Overdue' -and $_.workStatus -notin @('Filed or Paid','Completed') }).Count
                                filedOrPaidReturns        = @($cal | Where-Object { $_.workStatus -in @('Filed or Paid','Completed') }).Count
                                openNotices               = $openNotices.Count
                                pendingClientInfo         = @($cal | Where-Object { $_.workStatus -eq 'Pending Client Information' }).Count
                                pendingReviews            = @($cal | Where-Object { $_.workStatus -eq 'Pending Review' }).Count + $unverifiedObls.Count
                                newNotifications          = $newNotifs.Count
                                failedSourceChecks        = $failedSources.Count
                                unverifiedObligations     = $unverifiedObls.Count
                            }
                            upcomingItems  = @($cal | Where-Object { $_.workStatus -notin @('Filed or Paid','Completed') } | Select-Object -First 20)
                            openNoticeList = @($openNotices | Select-Object -First 15)
                            failedSources  = $failedSources
                        }
                        Send-Json $Res 200 ($dash | ConvertTo-Json -Depth 12)
                        continue
                    }

                    if ($Path -eq "/api/tax/ai/ask" -and $Method -eq "POST") {
                        $rawBody = Get-RequestBody $Req
                        if ($rawBody -imatch '\b(iris\s+password|portal\s+password|iris\s+pin|portal\s+pin|one[- ]time\s+code)\b') {
                            Send-Json $Res 400 '{"error":"PROHIBITED: Never enter IRIS or provincial portal passwords, PINs, or OTPs in prompts."}'; continue
                        }
                        $body = $rawBody | ConvertFrom-Json
                        $ans = Invoke-TaxAssistantQuery ([string]$body.question) ([string]$body.clientId) $taxDb $db $user
                        Send-Json $Res 200 ($ans | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/tax/sources/([^/]+)/check$' -and $Method -eq "POST") {
                        $sid = [Uri]::UnescapeDataString($Matches[1])
                        $src = @($taxDb.taxSources) | Where-Object { $_.sourceId -eq $sid } | Select-Object -First 1
                        if ($null -eq $src) { Send-Json $Res 404 '{"error":"Tax source not found."}'; continue }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $failed = $false; $changed = $false; $statusMsg = ""
                        try {
                            $w = Invoke-WebRequest -Uri ([string]$src.officialUrl) -UseBasicParsing -TimeoutSec 12
                            $sha = [System.Security.Cryptography.SHA256]::Create()
                            $h = ([BitConverter]::ToString($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes([string]$w.Content))) -replace '-', '').ToLowerInvariant().Substring(0, 16)
                            $sha.Dispose()
                            if (-not [string]::IsNullOrWhiteSpace([string]$src.lastContentHash) -and [string]$src.lastContentHash -ne $h) {
                                $changed = $true; $statusMsg = "Change detected ($($src.lastContentHash) -> $h). Log notification & impact assessment; no rule altered silently."
                                $src | Add-Member -NotePropertyName "status" -NotePropertyValue "Change Detected" -Force
                            } else {
                                $statusMsg = "Reachable (HTTP $($w.StatusCode), hash $h)."; $src | Add-Member -NotePropertyName "status" -NotePropertyValue "Active" -Force
                            }
                            $src | Add-Member -NotePropertyName "lastContentHash" -NotePropertyValue $h -Force
                        } catch {
                            $failed = $true
                            $statusMsg = "Check Failed — Reviewer Alert: Could not reach $($src.officialUrl) ($($_.Exception.Message)). Verify manually or log manual notification."
                            $src | Add-Member -NotePropertyName "status" -NotePropertyValue "Check Failed — Reviewer Alert" -Force
                        }
                        $src | Add-Member -NotePropertyName "lastCheckedAt" -NotePropertyValue $nowUtc -Force
                        $tmp = "$taxTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($taxDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $taxTargetPath -Force
                        Add-AuditLog $db $user $(if ($failed) { "TAX_SOURCE_CHECK_FAILED" } else { "TAX_SOURCE_CHECKED" }) "taxSource" $sid $statusMsg
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 (ConvertTo-Json @{ ok=(-not $failed); failed=$failed; changed=$changed; sourceId=$sid; status=$statusMsg } -Depth 6)
                        continue
                    }

                    if ($Path -eq "/api/tax/notifications/manual" -and $Method -eq "POST") {
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $sid = ([string]$body.sourceId).Trim()
                        $title = ([string]$body.title).Trim()
                        if ([string]::IsNullOrWhiteSpace($sid) -or [string]::IsNullOrWhiteSpace($title)) {
                            Send-Json $Res 400 '{"error":"Source ID and notification title/SRO number are required."}'; continue
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $propId = "TAX-CHG-" + (Get-Date -Format "yyyyMMddHHmmss")
                        $affObls = @($taxDb.taxObligations | Where-Object { $_.sourceId -eq $sid -and [string]::IsNullOrWhiteSpace([string]$_.supersededBy) })
                        $prop = [PSCustomObject]@{
                            proposalId          = $propId
                            sourceId            = $sid
                            title               = $title
                            summary             = ([string]$body.summary).Trim()
                            effectiveDate       = ([string]$body.effectiveDate).Trim()
                            evidenceUrl         = ([string]$body.evidenceUrl).Trim()
                            affectedRules       = @($affObls | ForEach-Object { [PSCustomObject]@{ ruleId=$_.obligationId; version=$_.version; title=$_.title } })
                            affectedClientCount = @($db.clients | Where-Object { $null -ne $_.services -and $_.services.tax -eq $true }).Count
                            status              = "Pending review"
                            preparerId          = $user.id
                            preparerName        = $user.fullName
                            createdAt           = $nowUtc
                        }
                        $pList = New-Object System.Collections.ArrayList
                        foreach ($p in @($db.regulatoryChangeProposals)) { [void]$pList.Add($p) }
                        [void]$pList.Add($prop)
                        $db | Add-Member -NotePropertyName "regulatoryChangeProposals" -NotePropertyValue $pList.ToArray() -Force
                        Add-AuditLog $db $user "TAX_NOTIFICATION_LOGGED" "regulatoryChangeProposal" $propId "Logged manual tax notification $title ($sid) affecting $($affObls.Count) obligation(s)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($prop | ConvertTo-Json -Depth 10)
                        continue
                    }
                }

                # --- Phase 3 Corporate Compliance Module (SECP / Companies Act 2017 — Step 2) ---
                if ($Path -like "/api/corporate/*") {
                    $corpStagingPath = Join-Path $DataDir "database.staging.json"
                    $corpDb = $db
                    if (-not ($db.PSObject.Properties.Name -contains "corporateSources") -and (Test-Path $corpStagingPath)) {
                        $corpDb = Get-Content -Path $corpStagingPath -Raw -Encoding UTF8 | ConvertFrom-Json
                    }
                    $corpTargetPath = if ($db.PSObject.Properties.Name -contains "corporateSources") { $DbFile } else { $corpStagingPath }
                    $corpReviewerRoles = @("Administrator", "Partner", "Executive Director", "Manager")

                    if ($Path -eq "/api/corporate/meta" -and $Method -eq "GET") {
                        $cMeta = [PSCustomObject]@{
                            phase3CorporateMeta = $corpDb.phase3CorporateMeta
                            corporateSources    = @($corpDb.corporateSources)
                            counts = [PSCustomObject]@{
                                sources     = @($corpDb.corporateSources).Count
                                obligations = @($corpDb.corporateObligations).Count
                                events      = @($corpDb.corporateEvents).Count
                                calendar    = @($corpDb.corporateCalendarItems).Count
                                notices     = @($corpDb.corporateNotices).Count
                            }
                        }
                        Send-Json $Res 200 ($cMeta | ConvertTo-Json -Depth 12)
                        continue
                    }

                    if ($Path -eq "/api/corporate/gap-report" -and $Method -eq "GET") {
                        $mc = [ordered]@{ 'CUIN / Incorporation No'=0; 'Incorporation Date'=0; 'Registered Office'=0; 'Paid-Up Capital'=0; 'Directors / CEO / Auditor'=0; 'Beneficial Owners (UBO)'=0; 'Last AGM Date'=0; 'Size Class Pending'=0 }
                        $cGaps = New-Object System.Collections.ArrayList
                        foreach ($cl in @($db.clients)) {
                            $cp = if ($cl.PSObject.Properties.Name -contains 'corporateProfile' -and $null -ne $cl.corporateProfile) { $cl.corporateProfile } else { $null }
                            $cuin = if ($cp -and $cp.incorporationNo) { [string]$cp.incorporationNo } else { [string]$cl.secpRegNo }
                            $incd = if ($cp -and $cp.incorporationDate) { [string]$cp.incorporationDate } else { [string]$cl.incorporationDate }
                            $regO = if ($cp -and $cp.registeredOffice) { [string]$cp.registeredOffice } else { [string]$cl.registeredAddress }
                            $paid = if ($cp -and $null -ne $cp.paidUpCapitalPkr -and "$($cp.paidUpCapitalPkr)" -ne "") { "$($cp.paidUpCapitalPkr)" } else { "" }
                            $off  = if ($cp -and ($cp.chiefExecutive -or $cp.auditor -or @($cp.directors).Count -gt 0)) { "OK" } else { "" }
                            $ubo  = if ($cp -and @($cp.beneficialOwners).Count -gt 0) { "OK" } else { "" }
                            $agm  = if ($cp -and $cp.lastAgmDate) { [string]$cp.lastAgmDate } else { [string]$cl.agm }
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

                            [void]$cGaps.Add([PSCustomObject]@{
                                clientId=$cl.id; clientName=$cl.name; clientStatus=$(if ($cl.clientStatus) { [string]$cl.clientStatus } else { '(Blank)' });
                                cuin=$cuin; sizeClass=$(if ($sz) { $sz } else { 'Company Size Classification Pending Verification' });
                                missingCount=$miss.Count; missingFields=$miss.ToArray(); completenessPct=[Math]::Round(((8 - $miss.Count) / 8) * 100)
                            })
                        }
                        $repObj = [PSCustomObject]@{
                            generatedAt=(Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ"); readOnlyAudit=$true; recordsModified=0;
                            summary=[PSCustomObject]@{ totalClients=@($db.clients).Count; missingCuin=$mc['CUIN / Incorporation No']; missingUbo=$mc['Beneficial Owners (UBO)']; sizePending=$mc['Size Class Pending'] };
                            missingCounts=[PSCustomObject]$mc; clientGaps=$cGaps.ToArray()
                        }
                        Send-Json $Res 200 ($repObj | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/corporate/clients/([^/]+)/profile$' -and $Method -eq "POST") {
                        $rawBody = Get-RequestBody $Req
                        # HARD SECURITY RULE: Reject eZfile passwords, PINs, or one-time codes
                        if ($rawBody -imatch '"?(ezfile_?password|ezfile_?pin|portal_?password|password|otp_?code)"?\s*:' -or $rawBody -imatch '\b(ezfile\s+password|ezfile\s+pin|portal\s+password|one[- ]time\s+code)\b') {
                            Send-Json $Res 400 '{"error":"PROHIBITED: Storing eZfile passwords, PINs, or one-time codes in the CRM is strictly forbidden."}'; continue
                        }
                        $cid = [Uri]::UnescapeDataString($Matches[1])
                        $client = @($db.clients) | Where-Object { $_.id -eq $cid } | Select-Object -First 1
                        if ($null -eq $client) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }
                        $body = $rawBody | ConvertFrom-Json
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $tsVer = if ($corpDb.phase3CorporateMeta) { [bool]$corpDb.phase3CorporateMeta.thirdScheduleRuleVerified } else { $false }
                        $tsVerStr = if ($corpDb.phase3CorporateMeta) { [string]$corpDb.phase3CorporateMeta.thirdScheduleVersion } else { "Pending technical verification" }

                        $prevSnap = if ($client.PSObject.Properties.Name -contains 'corporateProfile' -and $client.corporateProfile -and $client.corporateProfile.PSObject.Properties.Name -contains 'latestFiledReturnSnapshot') { $client.corporateProfile.latestFiledReturnSnapshot } else { $null }

                        $cpObj = [PSCustomObject]@{
                            incorporationNo         = [string]$body.incorporationNo
                            incorporationDate       = [string]$body.incorporationDate
                            legalStructure          = [string]$body.legalStructure
                            listedStatus            = if ($body.listedStatus) { [string]$body.listedStatus } else { "Unknown" }
                            publicInterestStatus    = if ($body.publicInterestStatus) { [string]$body.publicInterestStatus } else { "Unknown" }
                            yearEnd                 = [string]$body.yearEnd
                            authorizedCapitalPkr    = $body.authorizedCapitalPkr
                            paidUpCapitalPkr        = $body.paidUpCapitalPkr
                            turnoverPkr             = $body.turnoverPkr
                            totalAssetsPkr          = $body.totalAssetsPkr
                            employeeCount           = $body.employeeCount
                            inTfcoCorporateScope    = [bool]$body.inTfcoCorporateScope
                            registeredOffice        = [string]$body.registeredOffice
                            chiefExecutive          = [string]$body.chiefExecutive
                            companySecretary        = [string]$body.companySecretary
                            auditor                 = [string]$body.auditor
                            directors               = if ($body.directors) { @($body.directors) } else { @() }
                            lastAgmDate             = [string]$body.lastAgmDate
                            lastAnnualReturnDate    = [string]$body.lastAnnualReturnDate
                            noChangeSinceLastReturn = if ($body.noChangeSinceLastReturn) { [string]$body.noChangeSinceLastReturn } else { "Unknown" }
                            secpLicencesNote        = [string]$body.secpLicencesNote
                            chargesNote             = [string]$body.chargesNote
                            evidenceRef             = [string]$body.evidenceRef
                            beneficialOwners        = if ($body.beneficialOwners) { @($body.beneficialOwners) } else { @() }
                            latestFiledReturnSnapshot = $prevSnap
                            enteredBy               = $user.id
                            enteredByName           = $user.fullName
                            enteredAt               = $nowUtc
                            verified                = $false
                            verifiedBy              = ""
                            verifiedByName          = ""
                            verifiedAt              = ""
                        }
                        $szEval = Invoke-EvaluateCompanySize $cpObj $tsVer $tsVerStr
                        $diffs  = Compare-CorporateProfileToFiledReturn $cpObj
                        $cpObj | Add-Member -NotePropertyName "sizeClass"           -NotePropertyValue $szEval.classification -Force
                        $cpObj | Add-Member -NotePropertyName "sizeEvaluation"      -NotePropertyValue $szEval                -Force
                        $cpObj | Add-Member -NotePropertyName "reconciliationDiffs" -NotePropertyValue @($diffs)              -Force

                        $client | Add-Member -NotePropertyName "corporateProfile" -NotePropertyValue $cpObj -Force
                        $db.updatedAt = $nowUtc
                        Add-AuditLog $db $user "CORPORATE_PROFILE_UPDATE" "client" $cid "Updated corporate profile (CUIN=$($cpObj.incorporationNo), Size=$($cpObj.sizeClass), UBOs=$(@($cpObj.beneficialOwners).Count))"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($cpObj | ConvertTo-Json -Depth 12)
                        continue
                    }

                    if ($Path -match '^/api/corporate/clients/([^/]+)/verify$' -and $Method -eq "POST") {
                        if ($corpReviewerRoles -notcontains $user.role) {
                            Send-Json $Res 403 '{"error":"Permission denied. Only authorized reviewers may verify corporate profiles."}'; continue
                        }
                        $cid = [Uri]::UnescapeDataString($Matches[1])
                        $client = @($db.clients) | Where-Object { $_.id -eq $cid } | Select-Object -First 1
                        if ($null -eq $client -or -not ($client.PSObject.Properties.Name -contains "corporateProfile")) {
                            Send-Json $Res 404 '{"error":"Corporate profile not found."}'; continue
                        }
                        if ([string]$client.corporateProfile.enteredBy -eq [string]$user.id) {
                            Send-Json $Res 403 '{"error":"Self-verification is not permitted. Another authorized reviewer must verify this profile."}'; continue
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $client.corporateProfile | Add-Member -NotePropertyName "verified"       -NotePropertyValue $true          -Force
                        $client.corporateProfile | Add-Member -NotePropertyName "verifiedBy"     -NotePropertyValue $user.id       -Force
                        $client.corporateProfile | Add-Member -NotePropertyName "verifiedByName" -NotePropertyValue $user.fullName -Force
                        $client.corporateProfile | Add-Member -NotePropertyName "verifiedAt"     -NotePropertyValue $nowUtc        -Force
                        $db.updatedAt = $nowUtc
                        Add-AuditLog $db $user "CORPORATE_PROFILE_VERIFY" "client" $cid "Verified corporate profile"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($client.corporateProfile | ConvertTo-Json -Depth 12)
                        continue
                    }

                    # --- Phase 3 Step 3: Corporate Obligation Rules & Reviewer Approval Gate ---
                    if ($Path -eq "/api/corporate/obligations" -and $Method -eq "GET") {
                        $srcMap = @{}; foreach ($s in @($corpDb.corporateSources)) { $srcMap[[string]$s.sourceId] = $s }
                        $outObls = foreach ($o in @($corpDb.corporateObligations)) {
                            $src = if ($srcMap.ContainsKey([string]$o.sourceId)) { $srcMap[[string]$o.sourceId] } else { $null }
                            $isAppr = ([string]$o.approvalStatus -eq 'Approved') -and [string]::IsNullOrWhiteSpace([string]$o.supersededBy) -and (-not [string]::IsNullOrWhiteSpace([string]$o.reviewerId)) -and (-not [string]::IsNullOrWhiteSpace([string]$o.evidenceRef)) -and ([string]$o.sourceBindingType -eq 'Binding')
                            [PSCustomObject]@{
                                id = $o.id; obligationId = $o.obligationId; version = $o.version;
                                category = $o.category; actionType = $o.actionType; title = $o.title;
                                legalStructures = $o.legalStructures; sizeClasses = $o.sizeClasses;
                                legalProvision = $o.legalProvision; authority = $o.authority;
                                triggerEvent = $o.triggerEvent; formName = $o.formName; formVersion = $o.formVersion; formEffectiveFrom = $o.formEffectiveFrom;
                                frequency = $o.frequency; deadlineFormula = $o.deadlineFormula;
                                dueDateDisplay = $(if ($isAppr -and $o.startingPosition) { $o.startingPosition } else { "Due Date Pending Verification" });
                                startingPosition = $o.startingPosition; exemptionsNote = $o.exemptionsNote;
                                requiredDocuments = $o.requiredDocuments; penaltyProvision = $o.penaltyProvision;
                                effectiveFrom = $o.effectiveFrom; effectiveTo = $o.effectiveTo;
                                sourceId = $o.sourceId; sourceBindingType = $o.sourceBindingType;
                                sourceUrl = $(if ($src) { $src.officialUrl } else { "" });
                                isStarter = [bool]$o.isStarter; supersededBy = $o.supersededBy;
                                preparerId = $o.preparerId; preparerName = $o.preparerName;
                                reviewerId = $o.reviewerId; reviewerName = $o.reviewerName;
                                reviewDate = $o.reviewDate; evidenceRef = $o.evidenceRef; reviewNote = $o.reviewNote;
                                approvalStatus = $o.approvalStatus; isApprovedActive = $isAppr
                            }
                        }
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @($outObls) -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/corporate/obligations/propose" -and $Method -eq "POST") {
                        $rawBody = Get-RequestBody $Req
                        if ($rawBody -imatch '\b(ezfile\s+password|ezfile\s+pin|portal\s+password|one[- ]time\s+code)\b') {
                            Send-Json $Res 400 '{"error":"PROHIBITED: eZfile credentials are strictly forbidden."}'; continue
                        }
                        $body = $rawBody | ConvertFrom-Json
                        $oid = ([string]$body.obligationId).Trim().ToUpper()
                        $title = ([string]$body.title).Trim()
                        if ([string]::IsNullOrWhiteSpace($oid) -or [string]::IsNullOrWhiteSpace($title)) {
                            Send-Json $Res 400 '{"error":"Obligation ID and Title are required."}'; continue
                        }
                        $existing = @($corpDb.corporateObligations | Where-Object { $_.obligationId -eq $oid })
                        $nextVer = "0.1"
                        if ($existing.Count -gt 0) {
                            $maxV = 0.0
                            foreach ($ex in $existing) { $dv = 0.0; if ([double]::TryParse([string]$ex.version, [ref]$dv) -and $dv -gt $maxV) { $maxV = $dv } }
                            $nextVer = ([Math]::Round($maxV + 0.1, 1)).ToString("0.0")
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $newO = [PSCustomObject]@{
                            id = "${oid}_v${nextVer}"; obligationId = $oid; version = $nextVer;
                            category = if ($body.category) { [string]$body.category } else { "Annual" };
                            actionType = if ($body.actionType) { [string]$body.actionType } else { "SECP Filing" };
                            title = $title;
                            legalStructures = if ($body.legalStructures) { [string]$body.legalStructures } else { "All" };
                            sizeClasses = if ($body.sizeClasses) { [string]$body.sizeClasses } else { "All" };
                            legalProvision = [string]$body.legalProvision; authority = "SECP";
                            triggerEvent = [string]$body.triggerEvent; formName = [string]$body.formName; formVersion = [string]$body.formVersion; formEffectiveFrom = [string]$body.formEffectiveFrom;
                            frequency = if ($body.frequency) { [string]$body.frequency } else { "Annual" };
                            deadlineFormula = [string]$body.deadlineFormula; startingPosition = [string]$body.startingPosition;
                            exemptionsNote = [string]$body.exemptionsNote; requiredDocuments = [string]$body.requiredDocuments; penaltyProvision = [string]$body.penaltyProvision;
                            effectiveFrom = [string]$body.effectiveFrom; effectiveTo = [string]$body.effectiveTo;
                            sourceId = if ($body.sourceId) { [string]$body.sourceId } else { "SECP-CA2017" };
                            sourceBindingType = if ($body.sourceBindingType) { [string]$body.sourceBindingType } else { "Binding" };
                            isStarter = $false; supersededBy = $null;
                            preparerId = $user.id; preparerName = $user.fullName;
                            reviewerId = ""; reviewerName = ""; reviewDate = ""; evidenceRef = [string]$body.evidenceRef; reviewNote = "";
                            approvalStatus = "Pending technical review"; createdAt = $nowUtc; updatedAt = $nowUtc
                        }
                        $list = New-Object System.Collections.ArrayList
                        foreach ($o in @($corpDb.corporateObligations)) { [void]$list.Add($o) }
                        [void]$list.Add($newO)
                        $corpDb | Add-Member -NotePropertyName "corporateObligations" -NotePropertyValue $list.ToArray() -Force
                        $tmp = "$corpTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($corpDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $corpTargetPath -Force
                        Add-AuditLog $db $user "CORP_OBLIGATION_PROPOSED" "corporateObligation" $newO.id "Proposed corporate rule $oid v$nextVer (Pending technical review)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($newO | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/corporate/obligations/([^/]+)/review$' -and $Method -eq "POST") {
                        if ($corpReviewerRoles -notcontains $user.role) {
                            Send-Json $Res 403 '{"error":"Permission denied. Only authorized reviewers may approve or reject corporate rules."}'; continue
                        }
                        $recId = [Uri]::UnescapeDataString($Matches[1])
                        $obl = @($corpDb.corporateObligations) | Where-Object { $_.id -eq $recId } | Select-Object -First 1
                        if ($null -eq $obl) { Send-Json $Res 404 '{"error":"Corporate obligation not found."}'; continue }
                        if ([string]$obl.preparerId -eq [string]$user.id) {
                            Send-Json $Res 403 '{"error":"Self-approval is not permitted. Another authorized reviewer must approve this rule."}'; continue
                        }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $decision = [string]$body.decision
                        if ($decision -notin @('Approved','Rejected')) { Send-Json $Res 400 '{"error":"Decision must be Approved or Rejected."}'; continue }
                        $legalProv = ([string]$body.legalProvision).Trim()
                        $evRef = ([string]$body.evidenceRef).Trim()
                        $bindType = if ($body.sourceBindingType) { [string]$body.sourceBindingType } else { [string]$obl.sourceBindingType }
                        if ($decision -eq 'Approved') {
                            if ($bindType -ne 'Binding') {
                                Send-Json $Res 400 '{"error":"A Draft or Guidance source cannot create a binding corporate obligation. Cite a Binding statutory provision."}'; continue
                            }
                            if ([string]::IsNullOrWhiteSpace($legalProv) -or [string]::IsNullOrWhiteSpace($evRef)) {
                                Send-Json $Res 400 '{"error":"Both Legal Provision and Evidence Reference are mandatory to approve a corporate rule."}'; continue
                            }
                            foreach ($other in @($corpDb.corporateObligations)) {
                                if ($other.obligationId -eq $obl.obligationId -and $other.id -ne $obl.id -and [string]::IsNullOrWhiteSpace([string]$other.supersededBy)) {
                                    $other | Add-Member -NotePropertyName "supersededBy"   -NotePropertyValue $obl.id      -Force
                                    $other | Add-Member -NotePropertyName "approvalStatus" -NotePropertyValue "Superseded" -Force
                                }
                            }
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $obl | Add-Member -NotePropertyName "legalProvision"    -NotePropertyValue $legalProv       -Force
                        $obl | Add-Member -NotePropertyName "evidenceRef"       -NotePropertyValue $evRef           -Force
                        $obl | Add-Member -NotePropertyName "sourceBindingType" -NotePropertyValue $bindType        -Force
                        if ($body.formName)         { $obl | Add-Member -NotePropertyName "formName"         -NotePropertyValue ([string]$body.formName)         -Force }
                        if ($body.formVersion)      { $obl | Add-Member -NotePropertyName "formVersion"      -NotePropertyValue ([string]$body.formVersion)      -Force }
                        if ($body.penaltyProvision) { $obl | Add-Member -NotePropertyName "penaltyProvision" -NotePropertyValue ([string]$body.penaltyProvision) -Force }
                        $obl | Add-Member -NotePropertyName "reviewNote"        -NotePropertyValue ([string]$body.reviewNote) -Force
                        $obl | Add-Member -NotePropertyName "approvalStatus"    -NotePropertyValue $decision        -Force
                        $obl | Add-Member -NotePropertyName "reviewerId"        -NotePropertyValue $user.id         -Force
                        $obl | Add-Member -NotePropertyName "reviewerName"      -NotePropertyValue $user.fullName   -Force
                        $obl | Add-Member -NotePropertyName "reviewDate"        -NotePropertyValue (Get-Date).ToString("yyyy-MM-dd") -Force
                        $obl | Add-Member -NotePropertyName "updatedAt"         -NotePropertyValue $nowUtc          -Force

                        $tmp = "$corpTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($corpDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $corpTargetPath -Force
                        Add-AuditLog $db $user "CORP_OBLIGATION_$($decision.ToUpper())" "corporateObligation" $recId "$decision $($obl.obligationId) v$($obl.version) [$legalProv | $evRef]"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($obl | ConvertTo-Json -Depth 10)
                        continue
                    }

                    # --- Phase 3 Step 4: Event Intake, Registrar Extensions, Linked Calendar & SECP Filing Controls ---
                    if ($Path -eq "/api/corporate/events" -and $Method -eq "GET") {
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @($corpDb.corporateEvents) -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/corporate/events" -and $Method -eq "POST") {
                        $rawBody = Get-RequestBody $Req
                        if ($rawBody -imatch '\b(ezfile\s+password|ezfile\s+pin|portal\s+password|one[- ]time\s+code)\b') {
                            Send-Json $Res 400 '{"error":"PROHIBITED: eZfile credentials are strictly forbidden."}'; continue
                        }
                        $body = $rawBody | ConvertFrom-Json
                        if ([string]::IsNullOrWhiteSpace([string]$body.clientId) -or [string]::IsNullOrWhiteSpace([string]$body.eventType) -or [string]::IsNullOrWhiteSpace([string]$body.eventDate) -or [string]::IsNullOrWhiteSpace([string]$body.dateTfcoTold)) {
                            Send-Json $Res 400 '{"error":"Client, eventType, eventDate, and dateTfcoTold are required."}'; continue
                        }
                        $cl = @($db.clients | Where-Object { $_.id -eq $body.clientId }) | Select-Object -First 1
                        if ($null -eq $cl) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }
                        $lateFlag = $false
                        try {
                            $ed = [DateTime]::ParseExact(([string]$body.eventDate).Substring(0, 10), 'yyyy-MM-dd', $null)
                            $td = [DateTime]::ParseExact(([string]$body.dateTfcoTold).Substring(0, 10), 'yyyy-MM-dd', $null)
                            if ($td -gt $ed.AddDays(15)) { $lateFlag = $true }
                        } catch {}
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $evObj = [PSCustomObject]@{
                            eventId           = "CEVT-" + (Get-Date -Format "yyyyMMddHHmmss")
                            clientId          = [string]$cl.id
                            clientName        = [string]$cl.name
                            eventType         = [string]$body.eventType
                            eventDate         = ([string]$body.eventDate).Trim()
                            dateTfcoTold      = ([string]$body.dateTfcoTold).Trim()
                            evidenceRef       = ([string]$body.evidenceRef).Trim()
                            details           = ([string]$body.details).Trim()
                            isSuggestion      = [bool]$body.isSuggestion
                            lateDiscoveryFlag = $lateFlag
                            confirmedBy       = if ($body.isSuggestion) { "" } else { $user.fullName }
                            confirmedAt       = if ($body.isSuggestion) { "" } else { $nowUtc }
                            createdBy         = $user.id
                            createdAt         = $nowUtc
                        }
                        $eList = New-Object System.Collections.ArrayList
                        foreach ($x in @($corpDb.corporateEvents)) { [void]$eList.Add($x) }
                        [void]$eList.Add($evObj)
                        $corpDb | Add-Member -NotePropertyName "corporateEvents" -NotePropertyValue $eList.ToArray() -Force
                        $tmp = "$corpTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($corpDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $corpTargetPath -Force
                        Add-AuditLog $db $user "CORP_EVENT_LOGGED" "corporateEvent" $evObj.eventId "Logged $($evObj.eventType) for $($cl.name) on $($evObj.eventDate) (LateDiscovery=$lateFlag)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($evObj | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/corporate/events/([^/]+)/confirm$' -and $Method -eq "POST") {
                        $eid = [Uri]::UnescapeDataString($Matches[1])
                        $ev = @($corpDb.corporateEvents) | Where-Object { $_.eventId -eq $eid } | Select-Object -First 1
                        if ($null -eq $ev) { Send-Json $Res 404 '{"error":"Event not found."}'; continue }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $ev | Add-Member -NotePropertyName "isSuggestion" -NotePropertyValue $false         -Force
                        $ev | Add-Member -NotePropertyName "confirmedBy"  -NotePropertyValue $user.fullName -Force
                        $ev | Add-Member -NotePropertyName "confirmedAt"  -NotePropertyValue $nowUtc        -Force
                        $tmp = "$corpTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($corpDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $corpTargetPath -Force
                        Add-AuditLog $db $user "CORP_EVENT_CONFIRMED" "corporateEvent" $eid "Confirmed extracted corporate event $eid"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($ev | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/corporate/extensions" -and $Method -eq "GET") {
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @($corpDb.corporateExtensions) -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/corporate/extensions" -and $Method -eq "POST") {
                        if ($corpReviewerRoles -notcontains $user.role) {
                            Send-Json $Res 403 '{"error":"Permission denied. Only authorized reviewers may record SECP/Registrar extensions."}'; continue
                        }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        if ([string]::IsNullOrWhiteSpace([string]$body.referenceNo) -or [string]::IsNullOrWhiteSpace([string]$body.extendedDueDate)) {
                            Send-Json $Res 400 '{"error":"Extension reference and extended due date are required."}'; continue
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $ext = [PSCustomObject]@{
                            extensionId     = "CEXT-" + (Get-Date -Format "yyyyMMddHHmmss")
                            referenceNo     = ([string]$body.referenceNo).Trim()
                            authority       = if ($body.authority) { [string]$body.authority } else { "Registrar / SECP" }
                            obligationId    = ([string]$body.obligationId).Trim()
                            period          = ([string]$body.period).Trim()
                            clientId        = ([string]$body.clientId).Trim()
                            extendedDueDate = ([string]$body.extendedDueDate).Trim()
                            evidenceRef     = ([string]$body.evidenceRef).Trim()
                            approvedBy      = $user.fullName
                            createdAt       = $nowUtc
                        }
                        $xList = New-Object System.Collections.ArrayList
                        foreach ($x in @($corpDb.corporateExtensions)) { [void]$xList.Add($x) }
                        [void]$xList.Add($ext)
                        $corpDb | Add-Member -NotePropertyName "corporateExtensions" -NotePropertyValue $xList.ToArray() -Force
                        $tmp = "$corpTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($corpDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $corpTargetPath -Force
                        Add-AuditLog $db $user "CORP_EXTENSION_ADDED" "corporateExtension" $ext.extensionId "Recorded SECP extension $($ext.referenceNo) -> $($ext.extendedDueDate)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($ext | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/corporate/calendar" -and $Method -eq "GET") {
                        $items = @($corpDb.corporateCalendarItems)
                        $fCid = [string]$Req.QueryString["clientId"]
                        if ($fCid) { $items = @($items | Where-Object { $_.clientId -eq $fCid }) }
                        foreach ($it in $items) {
                            $eff = if ($it.extendedDueDate) { [string]$it.extendedDueDate } else { [string]$it.statutoryDueDate }
                            $it | Add-Member -NotePropertyName "dueStatus" -NotePropertyValue (Get-CalculatedDueStatus $eff $it.workStatus $it.filingDate) -Force
                        }
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @($items) -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/corporate/calendar/generate" -and $Method -eq "POST") {
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $cid = [string]$body.clientId
                        $fy  = if ($body.finYear) { [int]$body.finYear } else { (Get-Date).Year }
                        $sync = [bool]$body.syncCrmTasks
                        $agmOv = [string]$body.actualAgmDate
                        $cl = @($db.clients | Where-Object { $_.id -eq $cid }) | Select-Object -First 1
                        if ($null -eq $cl) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }
                        $sum = Invoke-GenerateCorporateCalendar $cl $fy $corpDb $db $sync $agmOv
                        $tmp = "$corpTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($corpDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $corpTargetPath -Force
                        Add-AuditLog $db $user "CORP_CALENDAR_GENERATED" "client" $cid "Generated FY-$fy corporate calendar: added=$($sum.added), updated=$($sum.updated), preservedFiled=$($sum.preservedFiled)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($sum | ConvertTo-Json -Depth 8)
                        continue
                    }

                    if ($Path -match '^/api/corporate/calendar/([^/]+)/update$' -and $Method -eq "POST") {
                        $calId = [Uri]::UnescapeDataString($Matches[1])
                        $item = @($corpDb.corporateCalendarItems) | Where-Object { $_.calendarId -eq $calId } | Select-Object -First 1
                        if ($null -eq $item) { Send-Json $Res 404 '{"error":"Corporate calendar item not found."}'; continue }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $newSt = if ($body.workStatus) { [string]$body.workStatus } else { [string]$item.workStatus }
                        $validSt = @('Not Started','In Progress','Pending Client Documents','Pending Management Review','Filed','Rejected by SECP','Resubmitted','Completed')
                        if ($validSt -notcontains $newSt) { Send-Json $Res 400 '{"error":"Invalid workStatus."}'; continue }

                        if ($newSt -in @('Filed', 'Resubmitted')) {
                            $ack = ([string]$body.acknowledgementRef).Trim()
                            $fdt = ([string]$body.filingDate).Trim()
                            if ([string]::IsNullOrWhiteSpace($ack) -or [string]::IsNullOrWhiteSpace($fdt)) {
                                Send-Json $Res 400 '{"error":"Marking Filed or Resubmitted requires SECP acknowledgement/challan reference and filing date."}'; continue
                            }
                            $item | Add-Member -NotePropertyName "acknowledgementRef" -NotePropertyValue $ack -Force
                            $item | Add-Member -NotePropertyName "filingDate"         -NotePropertyValue $fdt -Force
                            if ($body.evidenceFileRef) { $item | Add-Member -NotePropertyName "evidenceFileRef" -NotePropertyValue ([string]$body.evidenceFileRef) -Force }
                            $item | Add-Member -NotePropertyName "filedBy"            -NotePropertyValue $user.id -Force
                        }
                        if ($newSt -eq 'Completed') {
                            if ($corpReviewerRoles -notcontains $user.role) {
                                Send-Json $Res 403 '{"error":"Permission denied. Marking Completed requires reviewer approval."}'; continue
                            }
                            if ([string]::IsNullOrWhiteSpace([string]$item.acknowledgementRef) -or [string]::IsNullOrWhiteSpace([string]$item.filingDate)) {
                                Send-Json $Res 400 '{"error":"Cannot mark Completed before SECP filing evidence (acknowledgement/challan ref & date) is recorded."}'; continue
                            }
                            if (-not [string]::IsNullOrWhiteSpace([string]$item.filedBy) -and [string]$item.filedBy -eq [string]$user.id) {
                                Send-Json $Res 403 '{"error":"Self-approval is not permitted. Another authorized reviewer must mark Completed."}'; continue
                            }
                            $item | Add-Member -NotePropertyName "completedApprovedBy" -NotePropertyValue $user.fullName -Force
                        }
                        if ($null -ne $body.assignedEmployeeId) {
                            $emp = @($db.users | Where-Object { $_.id -eq $body.assignedEmployeeId }) | Select-Object -First 1
                            $item | Add-Member -NotePropertyName "assignedEmployeeId"   -NotePropertyValue ([string]$body.assignedEmployeeId) -Force
                            $item | Add-Member -NotePropertyName "assignedEmployeeName" -NotePropertyValue $(if ($emp) { $emp.fullName } else { "" }) -Force
                        }
                        $eff = if ($item.extendedDueDate) { [string]$item.extendedDueDate } else { [string]$item.statutoryDueDate }
                        $item | Add-Member -NotePropertyName "workStatus" -NotePropertyValue $newSt -Force
                        $item | Add-Member -NotePropertyName "dueStatus"  -NotePropertyValue (Get-CalculatedDueStatus $eff $newSt $item.filingDate) -Force
                        $item | Add-Member -NotePropertyName "updatedAt"  -NotePropertyValue (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ") -Force

                        $tmp = "$corpTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($corpDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $corpTargetPath -Force
                        Add-AuditLog $db $user "CORP_CALENDAR_UPDATE" "corporateCalendarItem" $calId "Updated $calId -> workStatus=$newSt"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($item | ConvertTo-Json -Depth 10)
                        continue
                    }

                    # --- Phase 3 Step 5: SECP Notices/Show-Cause Register, Corporate Dashboard, Corporate AI Assistant & SECP Update Monitor ---
                    if ($Path -eq "/api/corporate/notices" -and $Method -eq "GET") {
                        $nOut = foreach ($n in @($corpDb.corporateNotices)) {
                            $n | Add-Member -NotePropertyName "escalation" -NotePropertyValue (Get-NoticeEscalation ([string]$n.responseDeadline) ([string]$n.status)) -Force
                            $n
                        }
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @($nOut) -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/corporate/notices" -and $Method -eq "POST") {
                        $rawBody = Get-RequestBody $Req
                        if ($rawBody -imatch '\b(ezfile\s+password|ezfile\s+pin|portal\s+password|one[- ]time\s+code)\b') {
                            Send-Json $Res 400 '{"error":"PROHIBITED: eZfile credentials are strictly forbidden."}'; continue
                        }
                        $body = $rawBody | ConvertFrom-Json
                        if ([string]::IsNullOrWhiteSpace([string]$body.clientId) -or [string]::IsNullOrWhiteSpace([string]$body.dateServed) -or [string]::IsNullOrWhiteSpace([string]$body.responseDeadline)) {
                            Send-Json $Res 400 '{"error":"Client, dateServed, and responseDeadline are required."}'; continue
                        }
                        $cl = @($db.clients | Where-Object { $_.id -eq $body.clientId }) | Select-Object -First 1
                        if ($null -eq $cl) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }
                        $own = @($db.users | Where-Object { $_.id -eq $body.ownerId }) | Select-Object -First 1
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $nid = "CNTC-" + (Get-Date -Format "yyyyMMddHHmmss")
                        $nObj = [PSCustomObject]@{
                            noticeId = $nid; clientId = [string]$cl.id; clientName = [string]$cl.name;
                            proceedingType = if ($body.proceedingType) { [string]$body.proceedingType } else { "Show-Cause" };
                            authority = if ($body.authority) { [string]$body.authority } else { "SECP" };
                            sectionRef = ([string]$body.sectionRef).Trim();
                            dateServed = ([string]$body.dateServed).Trim();
                            responseDeadline = ([string]$body.responseDeadline).Trim();
                            deadlineConfirmedBy = ""; deadlineConfirmedAt = "";
                            ownerId = if ($own) { [string]$own.id } else { $user.id };
                            ownerName = if ($own) { [string]$own.fullName } else { $user.fullName };
                            outcome = [string]$body.outcome; status = "Open";
                            evidenceRef = ([string]$body.evidenceRef).Trim();
                            createdBy = $user.id; createdAt = $nowUtc;
                            escalation = (Get-NoticeEscalation ([string]$body.responseDeadline) "Open")
                        }
                        $nList = New-Object System.Collections.ArrayList
                        foreach ($x in @($corpDb.corporateNotices)) { [void]$nList.Add($x) }
                        [void]$nList.Add($nObj)
                        $corpDb | Add-Member -NotePropertyName "corporateNotices" -NotePropertyValue $nList.ToArray() -Force
                        $tmp = "$corpTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($corpDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $corpTargetPath -Force
                        Add-AuditLog $db $user "CORP_NOTICE_LOGGED" "corporateNotice" $nid "Logged SECP $($nObj.proceedingType) for $($cl.name) due $($nObj.responseDeadline)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($nObj | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/corporate/notices/([^/]+)/confirm$' -and $Method -eq "POST") {
                        if ($corpReviewerRoles -notcontains $user.role) { Send-Json $Res 403 '{"error":"Permission denied."}'; continue }
                        $nid = [Uri]::UnescapeDataString($Matches[1])
                        $n = @($corpDb.corporateNotices) | Where-Object { $_.noticeId -eq $nid } | Select-Object -First 1
                        if ($null -eq $n) { Send-Json $Res 404 '{"error":"Notice not found."}'; continue }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $n | Add-Member -NotePropertyName "deadlineConfirmedBy" -NotePropertyValue $user.fullName -Force
                        $n | Add-Member -NotePropertyName "deadlineConfirmedAt" -NotePropertyValue $nowUtc -Force
                        $tmp = "$corpTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($corpDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $corpTargetPath -Force
                        Add-AuditLog $db $user "CORP_NOTICE_CONFIRMED" "corporateNotice" $nid "Confirmed SECP notice deadline $($n.responseDeadline)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($n | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/corporate/dashboard" -and $Method -eq "GET") {
                        $cal = @($corpDb.corporateCalendarItems)
                        foreach ($it in $cal) {
                            $eff = if ($it.extendedDueDate) { [string]$it.extendedDueDate } else { [string]$it.statutoryDueDate }
                            $it | Add-Member -NotePropertyName "dueStatus" -NotePropertyValue (Get-CalculatedDueStatus $eff $it.workStatus $it.filingDate) -Force
                        }
                        $corpClients = @($db.clients | Where-Object { ($_.PSObject.Properties.Name -contains 'corporateProfile' -and $_.corporateProfile.inTfcoCorporateScope -eq $true) -or ($null -ne $_.services -and $_.services.secp -eq $true) })
                        $incomplete  = @($db.clients | Where-Object { -not ($_.PSObject.Properties.Name -contains 'corporateProfile') -or [string]::IsNullOrWhiteSpace([string]$_.corporateProfile.incorporationNo) })
                        $pendApprovals = @($corpDb.corporateObligations | Where-Object { $_.approvalStatus -eq 'Pending technical review' -and [string]::IsNullOrWhiteSpace([string]$_.supersededBy) })
                        $openNtc = @($corpDb.corporateNotices | Where-Object { $_.status -notin @('Decided','Closed') })
                        $failedSrc = @($corpDb.corporateSources | Where-Object { $_.status -like 'Check Failed*' })
                        $newUpd = @($db.regulatoryChangeProposals | Where-Object { $_.status -eq 'Pending review' -and $_.sourceId -match 'SECP|CORP' })

                        $dash = [PSCustomObject]@{
                            asAtDate = (Get-Date).ToString('yyyy-MM-dd')
                            metrics = [PSCustomObject]@{
                                totalCorporateClients = $corpClients.Count
                                upcomingFilings       = @($cal | Where-Object { $_.dueStatus -in @('Upcoming','Due Today') -and $_.workStatus -notin @('Filed','Resubmitted','Completed') }).Count
                                overdueFilings        = @($cal | Where-Object { $_.dueStatus -eq 'Overdue' -and $_.workStatus -notin @('Filed','Resubmitted','Completed') }).Count
                                pendingDocuments      = @($cal | Where-Object { $_.workStatus -eq 'Pending Client Documents' }).Count
                                completedFilings      = @($cal | Where-Object { $_.workStatus -in @('Filed','Resubmitted','Completed') }).Count
                                openNotices           = $openNtc.Count
                                newSecpUpdates        = $newUpd.Count
                                failedSourceChecks    = $failedSrc.Count
                                pendingApprovals      = $pendApprovals.Count
                                incompleteProfiles    = $incomplete.Count
                            }
                            openNoticeList = @($openNtc | Select-Object -First 15)
                        }
                        Send-Json $Res 200 ($dash | ConvertTo-Json -Depth 12)
                        continue
                    }

                    if ($Path -eq "/api/corporate/ai/ask" -and $Method -eq "POST") {
                        $rawBody = Get-RequestBody $Req
                        if ($rawBody -imatch '\b(ezfile\s+password|ezfile\s+pin|portal\s+password|one[- ]time\s+code)\b') {
                            Send-Json $Res 400 '{"error":"PROHIBITED: Never enter eZfile passwords, PINs, or OTPs in prompts."}'; continue
                        }
                        $body = $rawBody | ConvertFrom-Json
                        $ans = Invoke-CorporateAssistantQuery ([string]$body.question) ([string]$body.clientId) $corpDb $db $user
                        Send-Json $Res 200 ($ans | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/corporate/sources/([^/]+)/check$' -and $Method -eq "POST") {
                        $sid = [Uri]::UnescapeDataString($Matches[1])
                        $src = @($corpDb.corporateSources) | Where-Object { $_.sourceId -eq $sid } | Select-Object -First 1
                        if ($null -eq $src) { Send-Json $Res 404 '{"error":"SECP source not found."}'; continue }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $failed = $false; $statusMsg = ""
                        try {
                            $w = Invoke-WebRequest -Uri ([string]$src.officialUrl) -UseBasicParsing -TimeoutSec 12
                            $sha = [System.Security.Cryptography.SHA256]::Create()
                            $h = ([BitConverter]::ToString($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes([string]$w.Content))) -replace '-', '').ToLowerInvariant().Substring(0, 16)
                            $sha.Dispose()
                            $statusMsg = "Reachable (HTTP $($w.StatusCode), hash $h)."
                            $src | Add-Member -NotePropertyName "lastContentHash" -NotePropertyValue $h -Force
                            $src | Add-Member -NotePropertyName "status" -NotePropertyValue "Active" -Force
                        } catch {
                            $failed = $true
                            $statusMsg = "Check Failed — Reviewer Alert: Could not reach $($src.officialUrl) ($($_.Exception.Message)). Verify manually."
                            $src | Add-Member -NotePropertyName "status" -NotePropertyValue "Check Failed — Reviewer Alert" -Force
                        }
                        $src | Add-Member -NotePropertyName "lastCheckedAt" -NotePropertyValue $nowUtc -Force
                        $tmp = "$corpTargetPath.tmp"
                        [System.IO.File]::WriteAllText($tmp, ($corpDb | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
                        Move-Item $tmp $corpTargetPath -Force
                        Add-AuditLog $db $user $(if ($failed) { "SECP_SOURCE_CHECK_FAILED" } else { "SECP_SOURCE_CHECKED" }) "corporateSource" $sid $statusMsg
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 (ConvertTo-Json @{ ok=(-not $failed); failed=$failed; sourceId=$sid; status=$statusMsg } -Depth 6)
                        continue
                    }

                    if ($Path -eq "/api/corporate/notifications/manual" -and $Method -eq "POST") {
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $sid = if ($body.sourceId) { ([string]$body.sourceId).Trim() } else { "SECP-SRO" }
                        $title = ([string]$body.title).Trim()
                        if ([string]::IsNullOrWhiteSpace($title)) { Send-Json $Res 400 '{"error":"SECP notification / SRO title is required."}'; continue }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $propId = "SECP-CHG-" + (Get-Date -Format "yyyyMMddHHmmss")
                        $prop = [PSCustomObject]@{
                            proposalId = $propId; sourceId = $sid; title = $title;
                            summary = ([string]$body.summary).Trim(); effectiveDate = ([string]$body.effectiveDate).Trim();
                            evidenceUrl = ([string]$body.evidenceUrl).Trim();
                            affectedRules = @($corpDb.corporateObligations | Where-Object { $_.sourceId -eq $sid } | ForEach-Object { [PSCustomObject]@{ ruleId=$_.obligationId; version=$_.version; title=$_.title } });
                            affectedClientCount = @($db.clients).Count;
                            status = "Pending review"; preparerId = $user.id; preparerName = $user.fullName; createdAt = $nowUtc
                        }
                        $pList = New-Object System.Collections.ArrayList
                        foreach ($p in @($db.regulatoryChangeProposals)) { [void]$pList.Add($p) }
                        [void]$pList.Add($prop)
                        $db | Add-Member -NotePropertyName "regulatoryChangeProposals" -NotePropertyValue $pList.ToArray() -Force
                        Add-AuditLog $db $user "SECP_NOTIFICATION_LOGGED" "regulatoryChangeProposal" $propId "Logged SECP notification $title ($sid)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($prop | ConvertTo-Json -Depth 10)
                        continue
                    }
                }

                # --- TFCO AI BOT: Contextual Help, Universal Smart Search, Chat, Voice, Training Center & Feedback ---
                if ($Path -like "/api/aibot/*") {
                    $perm = Get-UserAiScope $user

                    if ($Path -eq "/api/aibot/config" -and $Method -eq "GET") {
                        $cfgOut = [PSCustomObject]@{
                            config      = $db.aiBotConfig
                            permissions = $perm
                            commands    = @($db.aiCommands | Where-Object { $_.active -ne $false })
                            helpArticles = @(Get-ContextualHelpArticles $user.role)
                            approvedArticleCount = @($db.aiKnowledgeArticles | Where-Object { $_.status -eq 'Approved' }).Count
                        }
                        Send-Json $Res 200 ($cfgOut | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/aibot/config" -and $Method -eq "POST") {
                        if (-not $perm.canAdminBot) { Send-Json $Res 403 '{"error":"Only Administrator can modify TFCO AI Bot configuration."}'; continue }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        if ($body.activationPhrase) { $db.aiBotConfig | Add-Member -NotePropertyName "activationPhrase" -NotePropertyValue ([string]$body.activationPhrase).Trim() -Force }
                        if ($body.voiceLanguage)    { $db.aiBotConfig | Add-Member -NotePropertyName "voiceLanguage"    -NotePropertyValue ([string]$body.voiceLanguage).Trim()    -Force }
                        if ($null -ne $body.ttsEnabled) { $db.aiBotConfig | Add-Member -NotePropertyName "ttsEnabled"   -NotePropertyValue ([bool]$body.ttsEnabled)              -Force }
                        $db.aiBotConfig | Add-Member -NotePropertyName "updatedAt" -NotePropertyValue $nowUtc -Force
                        Add-AuditLog $db $user "AIBOT_CONFIG_UPDATE" "aiBotConfig" "config" "Updated activationPhrase=$($db.aiBotConfig.activationPhrase), lang=$($db.aiBotConfig.voiceLanguage)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($db.aiBotConfig | ConvertTo-Json -Depth 6)
                        continue
                    }

                    if ($Path -eq "/api/aibot/search" -and $Method -eq "GET") {
                        $q = [string]$Req.QueryString["q"]
                        $sc = if ($Req.QueryString["scope"]) { [string]$Req.QueryString["scope"] } else { "all" }
                        $hits = @(Invoke-UniversalSmartSearch $q $sc $db $user)
                        Send-Json $Res 200 (ConvertTo-Json @{ query=$q; scope=$sc; count=$hits.Count; results=$hits } -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/aibot/provider-config" -and $Method -eq "GET") {
                        if (-not $perm.canAdminBot) { Send-Json $Res 403 '{"error":"Only Administrator can access AI Provider configuration."}'; continue }
                        $pcfg = Get-AiProviderConfig $db
                        $sec = Get-AiSecrets $DataDir
                        $outCfg = [PSCustomObject]@{
                            provider                 = $pcfg.provider
                            geminiModel              = $pcfg.geminiModel
                            foundryEndpoint          = $pcfg.foundryEndpoint
                            foundryDeployment        = $pcfg.foundryDeployment
                            foundryApiVersion        = $pcfg.foundryApiVersion
                            writtenApprovalConfirmed = [bool]$pcfg.writtenApprovalConfirmed
                            approvalReference        = $pcfg.approvalReference
                            updatedAt                = $pcfg.updatedAt
                            updatedBy                = $pcfg.updatedBy
                            hasGeminiKey             = [bool](-not [string]::IsNullOrWhiteSpace($sec.geminiApiKey))
                            hasFoundryKey            = [bool](-not [string]::IsNullOrWhiteSpace($sec.foundryApiKey))
                            encryptionMethod         = "Windows DPAPI (CurrentUser)"
                            singleProviderEnforced   = $true
                        }
                        Send-Json $Res 200 ($outCfg | ConvertTo-Json -Depth 6)
                        continue
                    }

                    if ($Path -eq "/api/aibot/provider-config" -and $Method -eq "POST") {
                        if (-not $perm.canAdminBot) { Send-Json $Res 403 '{"error":"Only Administrator can modify AI Provider configuration."}'; continue }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $allowedProvs = @("local-zero-egress","google-gemini","microsoft-foundry")
                        $prov = if ($body.provider -and $allowedProvs -contains [string]$body.provider) { [string]$body.provider } else { "local-zero-egress" }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $pcfg = Get-AiProviderConfig $db
                        $newCfg = [PSCustomObject]@{
                            provider                 = $prov
                            geminiModel              = if ($body.geminiModel) { ([string]$body.geminiModel).Trim() } else { $pcfg.geminiModel }
                            foundryEndpoint          = if ($null -ne $body.foundryEndpoint) { ([string]$body.foundryEndpoint).Trim() } else { $pcfg.foundryEndpoint }
                            foundryDeployment        = if ($null -ne $body.foundryDeployment) { ([string]$body.foundryDeployment).Trim() } else { $pcfg.foundryDeployment }
                            foundryApiVersion        = if ($body.foundryApiVersion) { ([string]$body.foundryApiVersion).Trim() } else { $pcfg.foundryApiVersion }
                            writtenApprovalConfirmed = if ($null -ne $body.writtenApprovalConfirmed) { [bool]$body.writtenApprovalConfirmed } else { [bool]$pcfg.writtenApprovalConfirmed }
                            approvalReference        = if ($null -ne $body.approvalReference) { ([string]$body.approvalReference).Trim() } else { $pcfg.approvalReference }
                            updatedAt                = $nowUtc
                            updatedBy                = $user.fullName
                        }
                        $db | Add-Member -NotePropertyName "aiProviderConfig" -NotePropertyValue $newCfg -Force
                        # Encrypt API keys separately using DPAPI (NEVER store plaintext keys in database.json)
                        $curSec = Get-AiSecrets $DataDir
                        $gKey = if ($body.clearGeminiKey) { "" } elseif (-not [string]::IsNullOrWhiteSpace([string]$body.geminiApiKey)) { ([string]$body.geminiApiKey).Trim() } else { $curSec.geminiApiKey }
                        $fKey = if ($body.clearFoundryKey) { "" } elseif (-not [string]::IsNullOrWhiteSpace([string]$body.foundryApiKey)) { ([string]$body.foundryApiKey).Trim() } else { $curSec.foundryApiKey }
                        Save-AiSecrets $DataDir $gKey $fKey
                        Add-AuditLog $db $user "AI_PROVIDER_CONFIG_UPDATE" "aiProviderConfig" $prov "Updated AI backend provider=$prov, writtenApproval=$($newCfg.writtenApprovalConfirmed), ref=$($newCfg.approvalReference)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; provider=$prov; writtenApprovalConfirmed=$newCfg.writtenApprovalConfirmed; hasGeminiKey=(-not [string]::IsNullOrWhiteSpace($gKey)); hasFoundryKey=(-not [string]::IsNullOrWhiteSpace($fKey)) } -Depth 6)
                        continue
                    }

                    if ($Path -eq "/api/aibot/provider-test" -and $Method -eq "POST") {
                        if (-not $perm.canAdminBot) { Send-Json $Res 403 '{"error":"Only Administrator can test AI Provider connectivity."}'; continue }
                        $pcfg = Get-AiProviderConfig $db
                        $sec = Get-AiSecrets $DataDir
                        if ($pcfg.provider -eq "local-zero-egress") {
                            Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; provider="local-zero-egress"; message="Local Zero-Egress RAG engine is active and operational. Zero external API calls." } -Depth 6)
                            continue
                        }
                        if (-not $pcfg.writtenApprovalConfirmed) {
                            Send-Json $Res 200 (ConvertTo-Json @{ ok=$false; provider=$pcfg.provider; message="Blocked: TFCO written data-terms approval checkbox must be confirmed before calling external provider." } -Depth 6)
                            continue
                        }
                        $resTest = Test-AiProviderConnection $pcfg $DataDir
                        Add-AuditLog $db $user "AI_PROVIDER_TEST" "aiProviderConfig" $pcfg.provider "Test result ok=$($resTest.ok), error=$($resTest.error)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 (ConvertTo-Json @{ ok=$resTest.ok; provider=$resTest.provider; message=$(if ($resTest.ok) { "Connected successfully: $($resTest.text)" } else { "Connection failed: $($resTest.error)" }) } -Depth 6)
                        continue
                    }

                    if ($Path -eq "/api/aibot/chat" -and $Method -eq "POST") {
                        $rawBody = Get-RequestBody $Req
                        if ($rawBody -imatch '\b(iris\s+password|ezfile\s+password|portal\s+password|iris\s+pin|ezfile\s+pin|one[- ]time\s+code)\b') {
                            Send-Json $Res 400 '{"error":"PROHIBITED: Never enter IRIS, eZfile, or portal passwords, PINs, or OTPs into TFCO AI Bot."}'; continue
                        }
                        $body = $rawBody | ConvertFrom-Json
                        $ans = Invoke-EnhancedTfcoChat ([string]$body.message) ([string]$body.activeTab) ([bool]$body.isVoice) ([string]$body.clientId) $body.history $body.convState $db $user $DataDir
                        # Log AI activity (text query only — never store raw audio or secrets!)
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $logList = New-Object System.Collections.ArrayList
                        foreach ($l in @($db.aiActivityLogs | Select-Object -Last 199)) { [void]$logList.Add($l) }
                        [void]$logList.Add([PSCustomObject]@{ ts=$nowUtc; userId=$user.id; userName=$user.fullName; role=$user.role; isVoice=[bool]$body.isVoice; intent=$ans.intent; provider=$ans.providerUsed; clientId=([string]$body.clientId); query=([string]$body.message).Substring(0, [Math]::Min(120, ([string]$body.message).Length)); topic=$ans.topicIdentified })
                        $db | Add-Member -NotePropertyName "aiActivityLogs" -NotePropertyValue $logList.ToArray() -Force
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($ans | ConvertTo-Json -Depth 12)
                        continue
                    }

                    if ($Path -eq "/api/aibot/knowledge" -and $Method -eq "GET") {
                        # Non-reviewers see ONLY Approved articles; Admin/Partner/ED see all statuses for Training Center!
                        $arts = if ($perm.canApproveKnowledge) { @($db.aiKnowledgeArticles) } else { @($db.aiKnowledgeArticles | Where-Object { $_.status -eq 'Approved' }) }
                        Send-Json $Res 200 (ConvertTo-Json -InputObject $arts -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/aibot/knowledge/([^/]+)/confirm-reviewer$' -and $Method -eq "POST") {
                        if (-not $perm.canApproveKnowledge) { Send-Json $Res 403 '{"error":"Only Administrator, Partner, or Executive Director may confirm named article reviews."}'; continue }
                        $aid = [Uri]::UnescapeDataString($Matches[1])
                        $art = @($db.aiKnowledgeArticles | Where-Object { $_.articleId -eq $aid }) | Select-Object -First 1
                        if ($null -eq $art) { Send-Json $Res 404 '{"error":"Knowledge article not found."}'; continue }
                        $todayStr = (Get-Date).ToString('yyyy-MM-dd')
                        $art | Add-Member -NotePropertyName "reviewedBy" -NotePropertyValue $user.fullName -Force
                        $art | Add-Member -NotePropertyName "reviewerId" -NotePropertyValue $user.id -Force
                        $art | Add-Member -NotePropertyName "lastVerifiedDate" -NotePropertyValue $todayStr -Force
                        Add-AuditLog $db $user "AIBOT_KB_REVIEWER_CONFIRMED" "aiKnowledgeArticle" $aid "Named reviewer confirmed: $($user.fullName) on $todayStr"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; articleId=$aid; reviewedBy=$user.fullName; lastVerifiedDate=$todayStr } -Depth 6)
                        continue
                    }

                    if ($Path -eq "/api/aibot/activity-logs" -and $Method -eq "GET") {
                        if (-not $perm.canApproveKnowledge) { Send-Json $Res 403 '{"error":"Only Administrator, Partner, or Executive Director may review chat logs."}'; continue }
                        $logs = @($db.aiActivityLogs | Select-Object -Last 100)
                        [Array]::Reverse($logs)
                        Send-Json $Res 200 (ConvertTo-Json -InputObject $logs -Depth 8)
                        continue
                    }

                    if ($Path -eq "/api/aibot/knowledge" -and $Method -eq "POST") {
                        if (-not ($perm.canApproveKnowledge -or $user.role -eq 'Manager')) {
                            Send-Json $Res 403 '{"error":"Permission denied. Only authorized staff may author knowledge articles."}'; continue
                        }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $title = ([string]$body.title).Trim()
                        if ([string]::IsNullOrWhiteSpace($title)) { Send-Json $Res 400 '{"error":"Article title is required."}'; continue }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $aid = if ($body.articleId) { ([string]$body.articleId).Trim().ToUpper() } else { "KB-" + (Get-Date -Format "yyyyMMddHHmmss") }
                        $status = if ($body.status -in @('Draft','Pending Review')) { [string]$body.status } else { 'Pending Review' }
                        $art = [PSCustomObject]@{
                            articleId = $aid; version = "1.0"; title = $title;
                            category = if ($body.category) { [string]$body.category } else { "Tax Registration" };
                            status = $status; # Never auto-approved on creation!
                            sourceType = if ($body.sourceType) { [string]$body.sourceType } else { "Pending Verification" };
                            overview = [string]$body.overview; eligibility = [string]$body.eligibility;
                            authority = [string]$body.authority; jurisdictionNote = [string]$body.jurisdictionNote;
                            requiredDocuments = if ($body.requiredDocuments) { @($body.requiredDocuments) } else { @() };
                            steps = if ($body.steps) { @($body.steps) } else { @() };
                            officialReferences = if ($body.officialReferences) { @($body.officialReferences) } else { @() };
                            estimatedTimeline = [string]$body.estimatedTimeline;
                            tfcoChecklist = if ($body.tfcoChecklist) { @($body.tfcoChecklist) } else { @() };
                            relatedTemplates = if ($body.relatedTemplates) { @($body.relatedTemplates) } else { @() };
                            keywords = if ($body.keywords) { @($body.keywords) } else { @() };
                            triggerPhrases = if ($body.triggerPhrases) { @($body.triggerPhrases) } else { @() };
                            effectiveDate = [string]$body.effectiveDate; lastVerifiedDate = ""; reviewDate = [string]$body.reviewDate;
                            preparerId = $user.id; preparerName = $user.fullName; reviewerId = ""; createdAt = $nowUtc; updatedAt = $nowUtc
                        }
                        $list = New-Object System.Collections.ArrayList
                        foreach ($x in @($db.aiKnowledgeArticles | Where-Object { $_.articleId -ne $aid })) { [void]$list.Add($x) }
                        [void]$list.Add($art)
                        $db | Add-Member -NotePropertyName "aiKnowledgeArticles" -NotePropertyValue $list.ToArray() -Force
                        Add-AuditLog $db $user "AIBOT_KB_SAVED" "aiKnowledgeArticle" $aid "Saved knowledge article '$title' ($status)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($art | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -match '^/api/aibot/knowledge/([^/]+)/review$' -and $Method -eq "POST") {
                        if (-not $perm.canApproveKnowledge) { Send-Json $Res 403 '{"error":"Only Partner, Executive Director, or Administrator may approve or archive knowledge articles."}'; continue }
                        $aid = [Uri]::UnescapeDataString($Matches[1])
                        $art = @($db.aiKnowledgeArticles) | Where-Object { $_.articleId -eq $aid } | Select-Object -First 1
                        if ($null -eq $art) { Send-Json $Res 404 '{"error":"Knowledge article not found."}'; continue }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $dec = [string]$body.status
                        if ($dec -notin @('Approved','Superseded','Archived','Draft')) { Send-Json $Res 400 '{"error":"Invalid status."}'; continue }
                        if ($dec -eq 'Approved' -and [string]$art.preparerId -eq [string]$user.id) {
                            Send-Json $Res 403 '{"error":"Self-approval is not permitted. Another authorized reviewer must approve this knowledge article."}'; continue
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $art | Add-Member -NotePropertyName "status"           -NotePropertyValue $dec -Force
                        $art | Add-Member -NotePropertyName "reviewerId"       -NotePropertyValue $user.id -Force
                        $art | Add-Member -NotePropertyName "reviewerName"     -NotePropertyValue $user.fullName -Force
                        $art | Add-Member -NotePropertyName "lastVerifiedDate" -NotePropertyValue (Get-Date).ToString("yyyy-MM-dd") -Force
                        if ($body.sourceType) { $art | Add-Member -NotePropertyName "sourceType" -NotePropertyValue ([string]$body.sourceType) -Force }
                        $art | Add-Member -NotePropertyName "updatedAt"        -NotePropertyValue $nowUtc -Force
                        Add-AuditLog $db $user "AIBOT_KB_$($dec.ToUpper())" "aiKnowledgeArticle" $aid "Marked knowledge article $aid as $dec"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($art | ConvertTo-Json -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/aibot/commands" -and $Method -eq "GET") {
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @($db.aiCommands) -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/aibot/commands" -and $Method -eq "POST") {
                        if (-not $perm.canAdminBot) { Send-Json $Res 403 '{"error":"Only Administrator may configure custom commands."}'; continue }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        if ([string]::IsNullOrWhiteSpace([string]$body.triggerPhrase) -or [string]::IsNullOrWhiteSpace([string]$body.targetId)) {
                            Send-Json $Res 400 '{"error":"Trigger phrase and target ID are required."}'; continue
                        }
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $cmd = [PSCustomObject]@{
                            commandId = "CMD-" + (Get-Date -Format "HHmmss")
                            triggerPhrase = ([string]$body.triggerPhrase).Trim()
                            actionType = if ($body.actionType) { [string]$body.actionType } else { "OPEN_ARTICLE" }
                            targetId = ([string]$body.targetId).Trim()
                            description = ([string]$body.description).Trim()
                            active = $true; createdBy = $user.fullName; createdAt = $nowUtc
                        }
                        $cList = New-Object System.Collections.ArrayList
                        foreach ($c in @($db.aiCommands)) { [void]$cList.Add($c) }
                        [void]$cList.Add($cmd)
                        $db | Add-Member -NotePropertyName "aiCommands" -NotePropertyValue $cList.ToArray() -Force
                        Add-AuditLog $db $user "AIBOT_CMD_ADDED" "aiCommand" $cmd.commandId "Added custom command '$($cmd.triggerPhrase)' -> $($cmd.targetId)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($cmd | ConvertTo-Json -Depth 8)
                        continue
                    }

                    if ($Path -match '^/api/aibot/commands/([^/]+)$' -and $Method -eq "DELETE") {
                        if (-not $perm.canAdminBot) { Send-Json $Res 403 '{"error":"Only Administrator may delete custom commands."}'; continue }
                        $cid = [Uri]::UnescapeDataString($Matches[1])
                        $db | Add-Member -NotePropertyName "aiCommands" -NotePropertyValue @($db.aiCommands | Where-Object { $_.commandId -ne $cid }) -Force
                        Add-AuditLog $db $user "AIBOT_CMD_DELETED" "aiCommand" $cid "Deleted custom command $cid"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 '{"ok":true}'
                        continue
                    }

                    if ($Path -eq "/api/aibot/feedback" -and $Method -eq "GET") {
                        if (-not $perm.canApproveKnowledge) { Send-Json $Res 403 '{"error":"Only reviewers may view all AI feedback."}'; continue }
                        Send-Json $Res 200 (ConvertTo-Json -InputObject @($db.aiFeedback) -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/aibot/feedback" -and $Method -eq "POST") {
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        $fb = [PSCustomObject]@{
                            feedbackId = "FB-" + (Get-Date -Format "yyyyMMddHHmmss")
                            userId = $user.id; userName = $user.fullName; role = $user.role;
                            queryText = ([string]$body.queryText).Trim(); articleId = ([string]$body.articleId).Trim();
                            feedbackType = if ($body.feedbackType) { [string]$body.feedbackType } else { "Helpful Answer" };
                            comment = ([string]$body.comment).Trim(); status = "Open"; createdAt = $nowUtc
                        }
                        $fList = New-Object System.Collections.ArrayList
                        foreach ($f in @($db.aiFeedback)) { [void]$fList.Add($f) }
                        [void]$fList.Add($fb)
                        $db | Add-Member -NotePropertyName "aiFeedback" -NotePropertyValue $fList.ToArray() -Force
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($fb | ConvertTo-Json -Depth 8)
                        continue
                    }
                }

                # --- Module 2 & 3: Duplicate Client Verification, Reactivation & 22-Field Client Information Editing ---
                if ($Path -eq "/api/clients/check-duplicate" -and $Method -eq "GET") {
                    $qName = ([string]$Req.QueryString["name"]).Trim()
                    $qNtn  = ([string]$Req.QueryString["ntn"]).Trim()
                    $qSecp = ([string]$Req.QueryString["secp"]).Trim()
                    $qId   = ([string]$Req.QueryString["id"]).Trim()
                    $qExcl = ([string]$Req.QueryString["excludeId"]).Trim()

                    function Norm-CliName([string]$s) {
                        if ([string]::IsNullOrWhiteSpace($s)) { return "" }
                        $x = $s.ToLowerInvariant()
                        $x = $x -replace '\(pvt\.?\)\s*ltd\.?|\(private\)\s*limited|\(smc-pvt\.?\)\s*ltd\.?|\bprivate\s+limited\b|\bpvt\.?\s*ltd\.?\b|\blimited\b|\bltd\.?\b|\bllp\b|\bsmc\b|\bco\.?\b|\bcompany\b', ''
                        $x = $x -replace '[^a-z0-9]+', ' '
                        return $x.Trim()
                    }
                    function Get-Acronym([string]$s) {
                        $words = @((Norm-CliName $s) -split '\s+' | Where-Object { $_.Length -gt 0 })
                        return (($words | ForEach-Object { $_[0] }) -join '')
                    }

                    $nQuery = Norm-CliName $qName
                    $aQuery = ($qName.ToLowerInvariant() -replace '[^a-z0-9]', '')
                    $perm   = Get-UserAiScope $user
                    $matchesOut = New-Object System.Collections.ArrayList

                    foreach ($cl in @($db.clients)) {
                        if ($qExcl -and $cl.id -eq $qExcl) { continue }
                        $conf = 0; $reason = ""
                        $cName = [string]$cl.name
                        $cNorm = Norm-CliName $cName
                        $cAcro = Get-Acronym $cName
                        $prevNames = if ($cl.PSObject.Properties.Name -contains 'previousNames' -and $cl.previousNames) { @($cl.previousNames) } else { @() }

                        if ($qId -and [string]$cl.id -ieq $qId) { $conf = 100; $reason = "Exact Client ID match" }
                        elseif ($qNtn -and -not [string]::IsNullOrWhiteSpace([string]$cl.ntn) -and ([string]$cl.ntn -replace '[^0-9a-zA-Z]','') -ieq ($qNtn -replace '[^0-9a-zA-Z]','')) { $conf = 98; $reason = "Exact NTN match" }
                        elseif ($qSecp -and -not [string]::IsNullOrWhiteSpace([string]$cl.secpRegNo) -and ([string]$cl.secpRegNo -replace '[^0-9a-zA-Z]','') -ieq ($qSecp -replace '[^0-9a-zA-Z]','')) { $conf = 98; $reason = "Exact SECP Registration No. match" }
                        elseif ($nQuery.Length -ge 2) {
                            if ($cNorm -eq $nQuery -or ($cl.legalName -and (Norm-CliName ([string]$cl.legalName)) -eq $nQuery)) { $conf = 95; $reason = "Exact normalized name match" }
                            elseif (@($prevNames | Where-Object { (Norm-CliName $_) -eq $nQuery }).Count -gt 0) { $conf = 92; $reason = "Matches previous client name" }
                            elseif ($aQuery.Length -ge 2 -and $aQuery.Length -le 6 -and $cAcro -eq $aQuery) { $conf = 82; $reason = "Abbreviation / acronym match" }
                            elseif ($cNorm.Contains($nQuery) -or ($nQuery.Length -ge 4 -and $nQuery.Contains($cNorm) -and $cNorm.Length -ge 4)) { $conf = 80; $reason = "Partial name match" }
                            elseif ($nQuery.Length -ge 4 -and $cNorm.Length -ge 4) {
                                $dist = Get-LevenshteinDistance $nQuery $cNorm
                                $maxD = if ($nQuery.Length -ge 8) { 2 } else { 1 }
                                if ($dist -le $maxD) { $conf = 78; $reason = "Similar spelling match" }
                                else {
                                    # Token-level fuzzy match
                                    $qToks = @($nQuery -split '\s+' | Where-Object { $_.Length -ge 4 })
                                    $cToks = @($cNorm -split '\s+' | Where-Object { $_.Length -ge 4 })
                                    $tokHits = 0
                                    foreach ($qt in $qToks) {
                                        foreach ($ct in $cToks) {
                                            if ($qt -eq $ct -or (Get-LevenshteinDistance $qt $ct) -le 1) { $tokHits++; break }
                                        }
                                    }
                                    if ($qToks.Count -gt 0 -and $tokHits -ge [Math]::Ceiling($qToks.Count * 0.7)) { $conf = 72; $reason = "Similar name tokens" }
                                }
                            }
                        }

                        if ($conf -ge 70) {
                            $canSeeDetails = $perm.canAllClients -or ($cl.assignedEmployee -eq $user.id) -or ($cl.assignedEmployee -eq $user.fullName) -or ($cl.manager -eq $user.fullName)
                            [void]$matchesOut.Add([PSCustomObject]@{
                                id              = [string]$cl.id
                                name            = $cName
                                clientStatus    = if ($cl.clientStatus) { [string]$cl.clientStatus } else { "Active" }
                                entity          = [string]$cl.entity
                                ntn             = if ($canSeeDetails) { [string]$cl.ntn } else { "" }
                                matchConfidence = $conf
                                matchReason     = $reason
                                canOpen         = $canSeeDetails
                            })
                        }
                    }
                    $sorted = @($matchesOut | Sort-Object matchConfidence -Descending | Select-Object -First 8)
                    Send-Json $Res 200 (ConvertTo-Json @{ count=$sorted.Count; matches=$sorted } -Depth 8)
                    continue
                }

                if ($Path -eq "/api/clients/create-checked" -and $Method -eq "POST") {
                    if (-not (Test-Perm $user "clients:write")) { Send-Json $Res 403 '{"error":"Permission denied to create clients."}'; continue }
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $cName = ([string]$body.name).Trim()
                    if ([string]::IsNullOrWhiteSpace($cName)) { Send-Json $Res 400 '{"error":"Client name is required."}'; continue }

                    # Server-side duplicate check (prevents double-click, simultaneous submits & unconfirmed duplicates)
                    $normNew = (($cName.ToLowerInvariant() -replace '\(pvt\.?\)\s*ltd\.?|\(private\)\s*limited|\bprivate\s+limited\b|\bpvt\.?\s*ltd\.?\b|\blimited\b|\bltd\.?\b','') -replace '[^a-z0-9]+',' ').Trim()
                    $dupHit = $null
                    foreach ($cl in @($db.clients)) {
                        $cNorm = (([string]$cl.name).ToLowerInvariant() -replace '\(pvt\.?\)\s*ltd\.?|\(private\)\s*limited|\bprivate\s+limited\b|\bpvt\.?\s*ltd\.?\b|\blimited\b|\bltd\.?\b','') -replace '[^a-z0-9]+',' '
                        if ($cNorm.Trim() -eq $normNew -and $normNew.Length -ge 2) { $dupHit = $cl; break }
                        if ($body.ntn -and -not [string]::IsNullOrWhiteSpace([string]$cl.ntn) -and ([string]$cl.ntn -replace '[^0-9a-zA-Z]','') -ieq ([string]$body.ntn -replace '[^0-9a-zA-Z]','')) { $dupHit = $cl; break }
                    }
                    if ($null -ne $dupHit) {
                        $confirmedDiff = [bool]$body.confirmDifferentEntity
                        $overrideReason = ([string]$body.duplicateOverrideReason).Trim()
                        if (-not $confirmedDiff -or [string]::IsNullOrWhiteSpace($overrideReason)) {
                            Send-Json $Res 409 (ConvertTo-Json @{ error="Possible existing client found: $($dupHit.name) ($($dupHit.id)). Open/reactivate it or confirm a different legal entity with reason."; duplicateId=$dupHit.id; duplicateName=$dupHit.name } -Depth 6); continue
                        }
                        if ($user.role -notin @("Administrator","Partner","Executive Director","Manager")) {
                            Send-Json $Res 403 '{"error":"High-confidence duplicate override requires authorized reviewer (Partner, Executive Director, Manager, or Administrator)."}'; continue
                        }
                    }

                    # Monotonic permanent Client ID sequence (never reuses deleted/merged/historical IDs)
                    $seq = if ($db.PSObject.Properties.Name -contains 'clientIdSequence' -and [int]$db.clientIdSequence -ge 168) { [int]$db.clientIdSequence } else { [Math]::Max(168, @($db.clients).Count + 1) }
                    do {
                        $newId = "TFCO-$($seq.ToString('D3'))"
                        $seq++
                    } while (@($db.clients | Where-Object { $_.id -eq $newId }).Count -gt 0)
                    $db | Add-Member -NotePropertyName "clientIdSequence" -NotePropertyValue $seq -Force

                    $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                    $newClient = [PSCustomObject]@{
                        id = $newId; name = $cName; legalName = [string]$body.legalName;
                        entity = if ($body.entity) { [string]$body.entity } else { "private" };
                        ntn = [string]$body.ntn; strn = [string]$body.strn; secpRegNo = [string]$body.secpRegNo;
                        incorporationDate = [string]$body.incorporationDate; registeredAddress = [string]$body.registeredAddress;
                        address = [string]$body.address; contactName = [string]$body.contactName;
                        contactPhone = [string]$body.contactPhone; contactEmail = [string]$body.contactEmail;
                        businessSector = [string]$body.businessSector; ownerName = [string]$body.ownerName;
                        relationshipManager = [string]$body.relationshipManager; assignedEmployee = [string]$body.assignedEmployee;
                        referringPartnerName = [string]$body.referringPartnerName;
                        engagementType = if ($body.engagementType) { [string]$body.engagementType } else { "Recurring" };
                        engagementStartDate = [string]$body.engagementStartDate;
                        clientStatus = if ($body.clientStatus) { [string]$body.clientStatus } else { "Active" };
                        remarks = [string]$body.remarks;
                        fye = if ($null -ne $body.fye) { [int]$body.fye } else { 5 };
                        periodEnd = if ($body.periodEnd) { [string]$body.periodEnd } else { (Get-Date).ToString("yyyy") + "-06-30" };
                        risk = "medium"; services = [PSCustomObject]@{ audit=$false; tax=$false; secp=$false; acct=$false; adv=$false; prop=$false };
                        tasks = [PSCustomObject]@{}; customReqs = @(); extras = @();
                        previousNames = @(); infoAuditTrail = @();
                        infoUpdatedBy = $user.fullName; infoUpdatedAt = $nowUtc; createdAt = $nowUtc
                    }
                    $cList = New-Object System.Collections.ArrayList
                    foreach ($x in @($db.clients)) { [void]$cList.Add($x) }
                    [void]$cList.Add($newClient)
                    $db | Add-Member -NotePropertyName "clients" -NotePropertyValue $cList.ToArray() -Force
                    $db.updatedAt = $nowUtc
                    $auditNote = if ($dupHit) { "Created new client $newId ($cName) with duplicate override vs $($dupHit.id) [Reason: $($body.duplicateOverrideReason)]" } else { "Created new client $newId ($cName) after duplicate check" }
                    Add-AuditLog $db $user "CLIENT_CREATED" "client" $newId $auditNote
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 ($newClient | ConvertTo-Json -Depth 12)
                    continue
                }

                if ($Path -match '^/api/clients/([^/]+)/reactivate$' -and $Method -eq "POST") {
                    if ($user.role -notin @("Administrator","Partner","Executive Director","Manager")) {
                        Send-Json $Res 403 '{"error":"Permission denied. Only authorized management may reactivate clients."}'; continue
                    }
                    $cid = [Uri]::UnescapeDataString($Matches[1])
                    $client = @($db.clients) | Where-Object { $_.id -eq $cid } | Select-Object -First 1
                    if ($null -eq $client) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }
                    $prevSt = if ($client.clientStatus) { [string]$client.clientStatus } else { "(Blank)" }
                    $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                    $client | Add-Member -NotePropertyName "clientStatus"  -NotePropertyValue "Active"       -Force
                    $client | Add-Member -NotePropertyName "infoUpdatedBy" -NotePropertyValue $user.fullName -Force
                    $client | Add-Member -NotePropertyName "infoUpdatedAt" -NotePropertyValue $nowUtc        -Force
                    $trail = New-Object System.Collections.ArrayList
                    if ($client.PSObject.Properties.Name -contains 'infoAuditTrail' -and $client.infoAuditTrail) { foreach ($t in @($client.infoAuditTrail)) { [void]$trail.Add($t) } }
                    [void]$trail.Add([PSCustomObject]@{ clientId=$cid; fieldKey="clientStatus"; fieldLabel="Client Status"; previousValue=$prevSt; updatedValue="Active"; updatedBy=$user.fullName; updatedById=$user.id; updatedAt=$nowUtc })
                    $client | Add-Member -NotePropertyName "infoAuditTrail" -NotePropertyValue $trail.ToArray() -Force
                    $db.updatedAt = $nowUtc
                    Add-AuditLog $db $user "CLIENT_REACTIVATED" "client" $cid "Reactivated client $cid ($($client.name)) from $prevSt -> Active (Permanent Client ID preserved)"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 ($client | ConvertTo-Json -Depth 12)
                    continue
                }

                if ($Path -match '^/api/clients/([^/]+)/info$' -and $Method -eq "POST") {
                    # Strict Module 3.4 Role Matrix: Admin, Partner, ED = all clients; ACAT/Manager = authorized clients only; HR & Accounts = NO by default!
                    $cid = [Uri]::UnescapeDataString($Matches[1])
                    $client = @($db.clients) | Where-Object { $_.id -eq $cid } | Select-Object -First 1
                    if ($null -eq $client) { Send-Json $Res 404 '{"error":"Client not found."}'; continue }

                    $role = [string]$user.role
                    $canEditAll = $role -in @("Administrator","Partner","Executive Director")
                    $isAcatOrMgr = $role -in @("Manager","Supervisor","Senior Associate","Associate")
                    $isAuthorizedClient = $canEditAll
                    if (-not $isAuthorizedClient -and $isAcatOrMgr) {
                        $un = [string]$user.fullName
                        $assignedEng = @($db.engagements | Where-Object { $_.clientId -eq $cid -and ($_.assignedTo -eq $user.id -or $_.assignedTo -eq $un -or $_.manager -eq $un) }).Count -gt 0
                        $assignedTsk = @($db.tasks | Where-Object { $_.clientId -eq $cid -and ($_.assignedTo -eq $user.id -or $_.assignedTo -eq $un) }).Count -gt 0
                        if ($client.assignedEmployee -eq $user.id -or $client.assignedEmployee -eq $un -or $client.manager -eq $un -or $client.relationshipManager -eq $un -or $assignedEng -or $assignedTsk -or $role -eq "Manager") {
                            $isAuthorizedClient = $true
                        }
                    }
                    if (-not $isAuthorizedClient) {
                        Send-Json $Res 403 '{"error":"Permission denied. Your role is not authorized to edit this client''s information."}'; continue
                    }

                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    # Optimistic concurrency guard
                    if ($body.expectedUpdatedAt -and $client.PSObject.Properties.Name -contains 'infoUpdatedAt' -and $client.infoUpdatedAt -and ([string]$body.expectedUpdatedAt -ne [string]$client.infoUpdatedAt)) {
                        Send-Json $Res 409 '{"error":"This client was updated by another user. Please reload the client before saving."}'; continue
                    }

                    # Exact 21 editable fields (Permanent Client ID #1 is strictly read-only!)
                    $editableMap = [ordered]@{
                        name                 = 'Client Name'
                        legalName            = 'Legal Entity Name'
                        entity               = 'Client Type'
                        ntn                  = 'NTN'
                        strn                 = 'STRN'
                        secpRegNo            = 'SECP Registration Number'
                        incorporationDate    = 'Incorporation Date'
                        registeredAddress    = 'Registered Address'
                        address              = 'Business Address'
                        contactName          = 'Contact Person'
                        contactPhone         = 'Mobile Number'
                        contactEmail         = 'Email Address'
                        businessSector       = 'Business Sector'
                        ownerName            = 'Client Owner'
                        relationshipManager  = 'Relationship Manager'
                        assignedEmployee     = 'Assigned Employee'
                        referringPartnerName = 'Referring Person'
                        engagementType       = 'Engagement Type'
                        engagementStartDate  = 'Engagement Start Date'
                        clientStatus         = 'Client Status'
                        remarks              = 'Remarks'
                    }

                    $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                    $trail = New-Object System.Collections.ArrayList
                    if ($client.PSObject.Properties.Name -contains 'infoAuditTrail' -and $client.infoAuditTrail) {
                        foreach ($t in @($client.infoAuditTrail)) { [void]$trail.Add($t) }
                    }

                    $changedFields = @()
                    foreach ($fk in $editableMap.Keys) {
                        if (-not ($body.fields.PSObject.Properties.Name -contains $fk)) { continue }
                        $newVal = if ($null -eq $body.fields.$fk) { "" } else { ([string]$body.fields.$fk).Trim() }
                        $oldVal = if ($client.PSObject.Properties.Name -contains $fk -and $null -ne $client.$fk) { ([string]$client.$fk).Trim() } else { "" }
                        if ($newVal -ne $oldVal) {
                            # Preserve previous client name for future duplicate checks!
                            if ($fk -eq 'name' -and -not [string]::IsNullOrWhiteSpace($oldVal)) {
                                $pNames = New-Object System.Collections.ArrayList
                                if ($client.PSObject.Properties.Name -contains 'previousNames' -and $client.previousNames) { foreach ($pn in @($client.previousNames)) { [void]$pNames.Add($pn) } }
                                if (-not $pNames.Contains($oldVal)) { [void]$pNames.Add($oldVal) }
                                $client | Add-Member -NotePropertyName "previousNames" -NotePropertyValue $pNames.ToArray() -Force
                            }
                            $client | Add-Member -NotePropertyName $fk -NotePropertyValue $newVal -Force
                            [void]$trail.Add([PSCustomObject]@{
                                clientId      = $cid
                                fieldKey      = $fk
                                fieldLabel    = $editableMap[$fk]
                                previousValue = $oldVal
                                updatedValue  = $newVal
                                updatedBy     = $user.fullName
                                updatedById   = $user.id
                                updatedAt     = $nowUtc
                            })
                            $changedFields += $editableMap[$fk]
                        }
                    }

                    if ($changedFields.Count -gt 0) {
                        $client | Add-Member -NotePropertyName "infoAuditTrail" -NotePropertyValue $trail.ToArray() -Force
                        $client | Add-Member -NotePropertyName "infoUpdatedBy"  -NotePropertyValue $user.fullName   -Force
                        $client | Add-Member -NotePropertyName "infoUpdatedAt"  -NotePropertyValue $nowUtc          -Force
                        $db.updatedAt = $nowUtc
                        Add-AuditLog $db $user "CLIENT_INFO_UPDATED" "client" $cid "Updated $($changedFields.Count) field(s) on $cid`: $($changedFields -join ', ')"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    }
                    Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; clientId=$cid; changedCount=$changedFields.Count; changedFields=$changedFields; client=$client } -Depth 12)
                    continue
                }

                # --- Phase 5-7: Dedicated Task Persistence, Unified Staff Calendar, Meetings & Find Available Time ---
                if ($Path -eq "/api/tasks" -and $Method -eq "GET") {
                    $perm = Get-UserAiScope $user
                    $uMap = @{}; foreach ($u in @($db.users)) { $uMap[[string]$u.id] = $u }
                    $allTasks = New-Object System.Collections.ArrayList
                    foreach ($t in @($db.tasks)) {
                        $assignee = if ($t.assignedTo -and $uMap.ContainsKey([string]$t.assignedTo)) { $uMap[[string]$t.assignedTo] } else { $null }
                        $assigner = if ($t.assignedBy -and $uMap.ContainsKey([string]$t.assignedBy)) { $uMap[[string]$t.assignedBy] } else { $null }
                        if (-not $perm.canAllClients -and $t.assignedTo -ne $user.id -and $t.assignedBy -ne $user.id -and ($null -eq $assignee -or $assignee.department -ne $user.department)) { continue }
                        $t | Add-Member -NotePropertyName "assignedToName" -NotePropertyValue $(if ($assignee) { $assignee.fullName } else { [string]$t.assignedTo }) -Force
                        $t | Add-Member -NotePropertyName "assignedByName" -NotePropertyValue $(if ($assigner) { $assigner.fullName } else { [string]$t.assignedBy }) -Force
                        $t | Add-Member -NotePropertyName "department"     -NotePropertyValue $(if ($assignee) { [string]$assignee.department } else { "" }) -Force
                        [void]$allTasks.Add($t)
                    }
                    Send-Json $Res 200 (ConvertTo-Json -InputObject $allTasks.ToArray() -Depth 10)
                    continue
                }

                if ($Path -eq "/api/tasks" -and $Method -eq "POST") {
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $title = ([string]$body.title).Trim()
                    if ([string]::IsNullOrWhiteSpace($title)) { Send-Json $Res 400 '{"error":"Task title is required."}'; continue }
                    $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                    $assignedTo = if ($body.assignedTo) { [string]$body.assignedTo } else { $user.id }
                    $dueDate    = [string]$body.dueDate
                    $clientId   = [string]$body.clientId

                    # Prevent duplicate tasks from double-clicks / retries within 60 seconds
                    foreach ($ex in @($db.tasks)) {
                        if ([string]$ex.title -ieq $title -and [string]$ex.clientId -eq $clientId -and [string]$ex.assignedTo -eq $assignedTo -and [string]$ex.dueDate -eq $dueDate -and $ex.createdAt) {
                            try {
                                $diffSec = ((Get-Date).ToUniversalTime() - [DateTime]::Parse($ex.createdAt).ToUniversalTime()).TotalSeconds
                                if ($diffSec -lt 60) {
                                    Send-Json $Res 409 '{"error":"Duplicate task prevented: an identical task was just created."}'; $dupTaskFound = $true; break
                                }
                            } catch {}
                        }
                    }
                    if ($dupTaskFound) { $dupTaskFound = $false; continue }

                    $tid = "TSK-" + (Get-Date -Format "yyyyMMddHHmmss") + "-" + ([Guid]::NewGuid().ToString("N").Substring(0,4).ToUpper())
                    $assignee = @($db.users | Where-Object { $_.id -eq $assignedTo }) | Select-Object -First 1
                    $newTask = [PSCustomObject]@{
                        id             = $tid
                        title          = $title
                        description    = ([string]$body.description).Trim()
                        clientId       = $clientId
                        engagementId   = [string]$body.engagementId
                        assignedTo     = $assignedTo
                        assignedToName = if ($assignee) { $assignee.fullName } else { $assignedTo }
                        assignedBy     = $user.id
                        assignedByName = $user.fullName
                        department     = if ($assignee) { [string]$assignee.department } else { [string]$user.department }
                        startDate      = if ($body.startDate) { [string]$body.startDate } else { (Get-Date).ToString("yyyy-MM-dd") }
                        dueDate        = $dueDate
                        priority       = if ($body.priority) { [string]$body.priority } else { "Medium" }
                        status         = if ($body.status) { [string]$body.status } else { "Not Started" }
                        budgetedHours  = if ($body.budgetedHours) { [double]$body.budgetedHours } else { 0 }
                        actualHours    = if ($body.actualHours) { [double]$body.actualHours } else { 0 }
                        completionPct  = if ($null -ne $body.completionPct) { [int]$body.completionPct } else { 0 }
                        remarks        = ([string]$body.remarks).Trim()
                        workLogs       = @()
                        history        = @([PSCustomObject]@{ ts=$nowUtc; by=$user.fullName; note="Created task ($($body.priority) priority, due $dueDate)" })
                        createdAt      = $nowUtc
                        updatedAt      = $nowUtc
                    }
                    $tList = New-Object System.Collections.ArrayList
                    foreach ($x in @($db.tasks)) { [void]$tList.Add($x) }
                    [void]$tList.Add($newTask)
                    $db | Add-Member -NotePropertyName "tasks" -NotePropertyValue $tList.ToArray() -Force
                    $db.updatedAt = $nowUtc
                    Add-AuditLog $db $user "TASK_CREATED" "task" $tid "Created task '$title' assigned to $($newTask.assignedToName)"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 ($newTask | ConvertTo-Json -Depth 10)
                    continue
                }

                if ($Path -match '^/api/tasks/([^/]+)$' -and $Method -eq "PUT") {
                    $tid = [Uri]::UnescapeDataString($Matches[1])
                    $task = @($db.tasks) | Where-Object { $_.id -eq $tid } | Select-Object -First 1
                    if ($null -eq $task) { Send-Json $Res 404 '{"error":"Task not found."}'; continue }
                    $perm = Get-UserAiScope $user
                    if (-not $perm.canAllClients -and $task.assignedTo -ne $user.id -and $task.assignedBy -ne $user.id) {
                        Send-Json $Res 403 '{"error":"Permission denied to edit this task."}'; continue
                    }
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                    $changes = @()
                    foreach ($f in @("title","description","clientId","engagementId","assignedTo","startDate","dueDate","priority","status","remarks")) {
                        if ($body.PSObject.Properties.Name -contains $f) {
                            $nv = [string]$body.$f
                            $ov = if ($task.PSObject.Properties.Name -contains $f) { [string]$task.$f } else { "" }
                            if ($nv -ne $ov) { $task | Add-Member -NotePropertyName $f -NotePropertyValue $nv -Force; $changes += "$f -> $nv" }
                        }
                    }
                    foreach ($nf in @("budgetedHours","actualHours","completionPct")) {
                        if ($body.PSObject.Properties.Name -contains $nf -and $null -ne $body.$nf -and "$($body.$nf)" -ne "") {
                            $task | Add-Member -NotePropertyName $nf -NotePropertyValue ([double]$body.$nf) -Force
                        }
                    }
                    if ($body.assignedTo) {
                        $asg = @($db.users | Where-Object { $_.id -eq $body.assignedTo }) | Select-Object -First 1
                        if ($asg) { $task | Add-Member -NotePropertyName "assignedToName" -NotePropertyValue $asg.fullName -Force }
                    }
                    $hist = New-Object System.Collections.ArrayList
                    if ($task.PSObject.Properties.Name -contains 'history' -and $task.history) { foreach ($h in @($task.history)) { [void]$hist.Add($h) } }
                    [void]$hist.Add([PSCustomObject]@{ ts=$nowUtc; by=$user.fullName; note=$(if ($changes.Count) { "Updated: " + ($changes -join '; ') } else { "Saved task details" }) })
                    $task | Add-Member -NotePropertyName "history"   -NotePropertyValue $hist.ToArray() -Force
                    $task | Add-Member -NotePropertyName "updatedAt" -NotePropertyValue $nowUtc         -Force
                    $db.updatedAt = $nowUtc
                    Add-AuditLog $db $user "TASK_UPDATED" "task" $tid "Updated task '$($task.title)' ($($task.status))"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 ($task | ConvertTo-Json -Depth 10)
                    continue
                }

                if ($Path -match '^/api/tasks/([^/]+)$' -and $Method -eq "DELETE") {
                    if (-not (Test-Perm $user "tasks:approve")) { Send-Json $Res 403 '{"error":"Permission denied to delete tasks."}'; continue }
                    $tid = [Uri]::UnescapeDataString($Matches[1])
                    $db | Add-Member -NotePropertyName "tasks" -NotePropertyValue @($db.tasks | Where-Object { $_.id -ne $tid }) -Force
                    Add-AuditLog $db $user "TASK_DELETED" "task" $tid "Deleted task $tid"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 '{"ok":true}'
                    continue
                }

                if ($Path -eq "/api/calendar/unified" -and $Method -eq "GET") {
                    if (-not ($db.PSObject.Properties.Name -contains "meetings") -or $null -eq $db.meetings) {
                        $db | Add-Member -NotePropertyName "meetings" -NotePropertyValue @() -Force
                    }
                    $qDate  = [string]$Req.QueryString["date"]
                    $qStart = [string]$Req.QueryString["startDate"]
                    $qEnd   = [string]$Req.QueryString["endDate"]
                    $qEmp   = [string]$Req.QueryString["employeeId"]
                    $perm   = Get-UserAiScope $user
                    $mgmtIds = @($db.users | Where-Object { $_.role -in @("Partner","Executive Director") } | ForEach-Object { [string]$_.id })

                    function Test-DateInRange([string]$d) {
                        if ([string]::IsNullOrWhiteSpace($d)) { return $false }
                        $ds = $d.Substring(0, [Math]::Min(10, $d.Length))
                        if ($qStart -and $qEnd) { return ($ds -ge $qStart -and $ds -le $qEnd) }
                        if ($qDate) { return ($ds -eq $qDate) }
                        return $true
                    }

                    # A. Confirmed Meetings (with privacy masking for private or Partner/ED confidential meetings)
                    $outMeetings = New-Object System.Collections.ArrayList
                    foreach ($m in @($db.meetings)) {
                        if ($m.status -eq 'Cancelled') { continue }
                        if (-not (Test-DateInRange ([string]$m.date))) { continue }
                        $parts = @($m.participantIds)
                        if ($qEmp -and ($parts -notcontains $qEmp) -and $m.organizerId -ne $qEmp) { continue }
                        $isParticipant = ($parts -contains $user.id) -or ($m.organizerId -eq $user.id)
                        $hasMgmt = @($parts | Where-Object { $mgmtIds -contains $_ }).Count -gt 0
                        $maskPrivate = (-not $perm.isMgmt) -and (-not $isParticipant) -and ([bool]$m.isPrivate -or $hasMgmt)
                        [void]$outMeetings.Add([PSCustomObject]@{
                            meetingId        = $m.meetingId
                            title            = if ($maskPrivate) { "Busy (Private Meeting)" } else { $m.title }
                            organizerId      = $m.organizerId
                            organizerName    = $m.organizerName
                            participantIds   = $parts
                            participantNames = @($m.participantNames)
                            date             = $m.date
                            startTime        = $m.startTime
                            endTime          = $m.endTime
                            durationMins     = $m.durationMins
                            meetingType      = if ($maskPrivate) { "Private" } else { $m.meetingType }
                            locationOrLink   = if ($maskPrivate) { "" } else { $m.locationOrLink }
                            agenda           = if ($maskPrivate) { "" } else { $m.agenda }
                            isPrivate        = [bool]$m.isPrivate
                            masked           = $maskPrivate
                            status           = $m.status
                            timezone         = "PKT (UTC+05:00)"
                        })
                    }

                    # B. Planned Staff Assignments (daily workload — does NOT automatically block meetings!)
                    $outPlan = @($db.dailyPlanning | Where-Object {
                        (Test-DateInRange ([string]$_.planDate)) -and
                        (-not $qEmp -or $_.employeeId -eq $qEmp)
                    } | Select-Object -First 250)

                    # C. Approved Leave (HR-controlled — marks staff Unavailable!)
                    $outLeave = @($db.leaveApplications | Where-Object {
                        $_.status -eq 'Approved' -and
                        (-not $qEmp -or $_.employeeId -eq $qEmp) -and
                        (
                            ($qStart -and $qEnd -and $_.startDate -le $qEnd -and $_.endDate -ge $qStart) -or
                            ($qDate -and $_.startDate -le $qDate -and $_.endDate -ge $qDate) -or
                            (-not $qStart -and -not $qDate)
                        )
                    })

                    # D. Sync Status
                    $syncMeta = if ($db.PSObject.Properties.Name -contains 'googleSyncMeta' -and $db.googleSyncMeta) { $db.googleSyncMeta } else { [PSCustomObject]@{ lastSync=""; status="Local CRM Calendar Active"; errors=0 } }

                    Send-Json $Res 200 (ConvertTo-Json @{
                        timezone        = "Asia/Karachi (PKT, UTC+05:00)"
                        dateFilter      = $qDate
                        startDate       = $qStart
                        endDate         = $qEnd
                        meetings        = $outMeetings.ToArray()
                        plannedWorkload = $outPlan
                        approvedLeave   = $outLeave
                        tasksDue        = @($db.tasks | Where-Object { Test-DateInRange ([string]$_.dueDate) } | Select-Object -First 150)
                        syncStatus      = $syncMeta
                    } -Depth 10)
                    continue
                }

                if ($Path -eq "/api/meetings/find-available" -and $Method -eq "POST") {
                    if (-not ($db.PSObject.Properties.Name -contains "meetings") -or $null -eq $db.meetings) {
                        $db | Add-Member -NotePropertyName "meetings" -NotePropertyValue @() -Force
                    }
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $pIds = @($body.participantIds | Where-Object { -not [string]::IsNullOrWhiteSpace([string]$_) })
                    $date = ([string]$body.date).Trim()
                    $dur  = if ($body.durationMins) { [int]$body.durationMins } else { 60 }
                    if ($pIds.Count -eq 0 -or [string]::IsNullOrWhiteSpace($date)) {
                        Send-Json $Res 400 '{"error":"Select at least one participant and a meeting date."}'; continue
                    }

                    function To-Mins([string]$hhmm) {
                        $sp = $hhmm.Split(':')
                        return ([int]$sp[0] * 60) + [int]$sp[1]
                    }
                    function From-Mins([int]$m) {
                        return ("{0:D2}:{1:D2}" -f [int][Math]::Floor($m / 60), [int]($m % 60))
                    }

                    $uMap = @{}; foreach ($u in @($db.users)) { $uMap[[string]$u.id] = $u }
                    $partSummaries = New-Object System.Collections.ArrayList
                    $busyMap = @{}; $leaveMap = @{}; $workloadMap = @{}

                    foreach ($partId in $pIds) {
                        $u = if ($uMap.ContainsKey($partId)) { $uMap[$partId] } else { $null }
                        $onLeave = @($db.leaveApplications | Where-Object { $_.status -eq 'Approved' -and $_.employeeId -eq $partId -and $_.startDate -le $date -and $_.endDate -ge $date }).Count -gt 0
                        $leaveMap[$partId] = $onLeave
                        $dayMtgs = @($db.meetings | Where-Object { $_.status -ne 'Cancelled' -and $_.date -eq $date -and (@($_.participantIds) -contains $partId -or $_.organizerId -eq $partId) })
                        $busyMap[$partId] = $dayMtgs
                        $dayPlan = @($db.dailyPlanning | Where-Object { $_.planDate -eq $date -and ($_.employeeId -eq $partId -or ($u -and $_.employeeName -eq $u.fullName)) })
                        $budHrs = 0.0; foreach ($dp in $dayPlan) { $budHrs += [double]$dp.budgetedHours }
                        $workloadMap[$partId] = $budHrs
                        $dayStatus = if ($onLeave) { "Unavailable (Approved Leave)" } elseif ($dayMtgs.Count -gt 0) { "Busy ($($dayMtgs.Count) meeting(s))" } elseif ($budHrs -gt 0) { "Tentatively Available ($budHrs budgeted hrs)" } else { "Available" }
                        [void]$partSummaries.Add([PSCustomObject]@{
                            employeeId = $partId; name = if ($u) { $u.fullName } else { $partId }; role = if ($u) { $u.role } else { "" };
                            onApprovedLeave = $onLeave; confirmedMeetings = $dayMtgs.Count; budgetedHours = $budHrs; dayStatus = $dayStatus
                        })
                    }

                    # Evaluate 30-min slots from 09:00 (540) to 18:00 (1080) PKT
                    $slots = New-Object System.Collections.ArrayList
                    for ($st = 540; ($st + $dur) -le 1080; $st += 30) {
                        $en = $st + $dur
                        $slotStatus = "Available"
                        $conflicts = @()
                        foreach ($partId in $pIds) {
                            $uname = if ($uMap.ContainsKey($partId)) { $uMap[$partId].fullName } else { $partId }
                            if ($leaveMap[$partId]) {
                                $slotStatus = "Unavailable"; $conflicts += "$uname (Approved Leave)"; continue
                            }
                            foreach ($m in $busyMap[$partId]) {
                                try {
                                    $ms = To-Mins $m.startTime; $me = To-Mins $m.endTime
                                    if ($st -lt $me -and $en -gt $ms) {
                                        $slotStatus = "Busy"; $conflicts += "$uname (Busy $($m.startTime)-$($m.endTime))"
                                    }
                                } catch {}
                            }
                            if ($slotStatus -eq "Available" -and $workloadMap[$partId] -gt 0) {
                                $slotStatus = "Tentatively Available"
                            }
                        }
                        if ($slotStatus -in @("Available", "Tentatively Available")) {
                            [void]$slots.Add([PSCustomObject]@{
                                startTime = (From-Mins $st); endTime = (From-Mins $en); status = $slotStatus; conflicts = $conflicts
                            })
                        }
                    }

                    Send-Json $Res 200 (ConvertTo-Json @{
                        date = $date; durationMins = $dur; timezone = "PKT (UTC+05:00)";
                        participants = $partSummaries.ToArray();
                        suggestedSlots = $slots.ToArray()
                    } -Depth 10)
                    continue
                }

                if ($Path -eq "/api/meetings" -and $Method -eq "POST") {
                    if (-not ($db.PSObject.Properties.Name -contains "meetings") -or $null -eq $db.meetings) {
                        $db | Add-Member -NotePropertyName "meetings" -NotePropertyValue @() -Force
                    }
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $title = ([string]$body.title).Trim()
                    $date  = ([string]$body.date).Trim()
                    $sTime = ([string]$body.startTime).Trim()
                    $eTime = ([string]$body.endTime).Trim()
                    $pIds  = @($body.participantIds | Where-Object { -not [string]::IsNullOrWhiteSpace([string]$_) })
                    if ([string]::IsNullOrWhiteSpace($title) -or [string]::IsNullOrWhiteSpace($date) -or [string]::IsNullOrWhiteSpace($sTime) -or [string]::IsNullOrWhiteSpace($eTime)) {
                        Send-Json $Res 400 '{"error":"Title, date, startTime, and endTime are required."}'; continue
                    }
                    if ($pIds -notcontains $user.id) { $pIds += $user.id }

                    # Conflict check: do NOT silently create overlapping meetings or schedule during approved leave!
                    $conflicts = @()
                    $uMap = @{}; foreach ($u in @($db.users)) { $uMap[[string]$u.id] = $u }
                    foreach ($partId in $pIds) {
                        $un = if ($uMap.ContainsKey($partId)) { $uMap[$partId].fullName } else { $partId }
                        if (@($db.leaveApplications | Where-Object { $_.status -eq 'Approved' -and $_.employeeId -eq $partId -and $_.startDate -le $date -and $_.endDate -ge $date }).Count -gt 0) {
                            $conflicts += "$un is on Approved Leave on $date"
                        }
                        foreach ($m in @($db.meetings | Where-Object { $_.status -ne 'Cancelled' -and $_.date -eq $date -and (@($_.participantIds) -contains $partId -or $_.organizerId -eq $partId) })) {
                            if ($sTime -lt $m.endTime -and $eTime -gt $m.startTime) {
                                $conflicts += "$un already has a confirmed meeting ($($m.startTime)-$($m.endTime))"
                            }
                        }
                    }
                    if ($conflicts.Count -gt 0 -and -not [bool]$body.allowConflictOverride) {
                        Send-Json $Res 409 (ConvertTo-Json @{ error = "Scheduling conflict detected: " + ($conflicts -join '; '); conflicts = $conflicts } -Depth 6); continue
                    }

                    $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                    $mid = "MTG-" + (Get-Date -Format "yyyyMMddHHmmss") + "-" + ([Guid]::NewGuid().ToString("N").Substring(0,3).ToUpper())
                    $pNames = @($pIds | ForEach-Object { if ($uMap.ContainsKey($_)) { $uMap[$_].fullName } else { $_ } })
                    $mtg = [PSCustomObject]@{
                        meetingId        = $mid
                        title            = $title
                        organizerId      = $user.id
                        organizerName    = $user.fullName
                        participantIds   = $pIds
                        participantNames = $pNames
                        date             = $date
                        startTime        = $sTime
                        endTime          = $eTime
                        durationMins     = if ($body.durationMins) { [int]$body.durationMins } else { 60 }
                        meetingType      = if ($body.meetingType) { [string]$body.meetingType } else { "Internal Meeting" }
                        locationOrLink   = ([string]$body.locationOrLink).Trim()
                        agenda           = ([string]$body.agenda).Trim()
                        isPrivate        = [bool]$body.isPrivate
                        status           = "Confirmed"
                        timezone         = "Asia/Karachi (PKT)"
                        createdAt        = $nowUtc
                        updatedAt        = $nowUtc
                    }
                    $mList = New-Object System.Collections.ArrayList
                    foreach ($x in @($db.meetings)) { [void]$mList.Add($x) }
                    [void]$mList.Add($mtg)
                    $db | Add-Member -NotePropertyName "meetings" -NotePropertyValue $mList.ToArray() -Force
                    $db.updatedAt = $nowUtc
                    Add-AuditLog $db $user "MEETING_CREATED" "meeting" $mid "Scheduled '$title' on $date $sTime-$eTime PKT ($($pIds.Count) participants)"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 ($mtg | ConvertTo-Json -Depth 10)
                    continue
                }

                if ($Path -match '^/api/meetings/([^/]+)$' -and $Method -eq "PUT") {
                    $mid = [Uri]::UnescapeDataString($Matches[1])
                    $mtg = @($db.meetings) | Where-Object { $_.meetingId -eq $mid } | Select-Object -First 1
                    if ($null -eq $mtg) { Send-Json $Res 404 '{"error":"Meeting not found."}'; continue }
                    $perm = Get-UserAiScope $user
                    if (-not $perm.isMgmt -and $mtg.organizerId -ne $user.id) { Send-Json $Res 403 '{"error":"Only organizer or management may update/cancel this meeting."}'; continue }
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    if ($body.status) { $mtg | Add-Member -NotePropertyName "status" -NotePropertyValue ([string]$body.status) -Force }
                    if ($body.startTime) { $mtg | Add-Member -NotePropertyName "startTime" -NotePropertyValue ([string]$body.startTime) -Force }
                    if ($body.endTime) { $mtg | Add-Member -NotePropertyName "endTime" -NotePropertyValue ([string]$body.endTime) -Force }
                    $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                    $mtg | Add-Member -NotePropertyName "updatedAt" -NotePropertyValue $nowUtc -Force
                    $db.updatedAt = $nowUtc
                    Add-AuditLog $db $user "MEETING_UPDATED" "meeting" $mid "Updated meeting $mid -> status=$($mtg.status)"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 ($mtg | ConvertTo-Json -Depth 10)
                    continue
                }

                # --- Restore Backup (Administrator / Partner / Accounts) ---
                if ($Path -eq "/api/restore" -and $Method -eq "POST") {
                    if (-not (Test-Perm $user "backup")) { Send-Json $Res 403 '{"error":"Permission denied."}'; continue }
                    $parsed = Get-RequestBody $Req | ConvertFrom-Json
                    if ($null -eq $parsed.clients -or $null -eq $parsed.invoices -or $null -eq $parsed.receipts) {
                        Send-Json $Res 400 '{"error":"Invalid backup file."}'; continue
                    }
                    Save-DbBackup
                    if ($null -ne $parsed.settings)    { $db.settings    = $parsed.settings }
                    $db.clients = @($parsed.clients)
                    $db.invoices = @($parsed.invoices)
                    $db.receipts = @($parsed.receipts)
                    if ($null -ne $parsed.engagements) { $db.engagements = @($parsed.engagements) }
                    if ($null -ne $parsed.tasks)       { $db.tasks       = @($parsed.tasks) }
                    $db.updatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                    Add-AuditLog $db $user "DB_RESTORE" "database" "backup" "Restored backup ($($db.clients.Count) clients, $($db.invoices.Count) invoices)"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 '{"ok":true}'
                    continue
                }

                # --- TFCO MOBILE v1.0 & ATTENDANCE APIs (Single Shared Backend) ---
                if ($Path -eq "/api/mobile/bootstrap" -and $Method -eq "GET") {
                    $now = Get-PktNow
                    $mcfg = Get-MobileConfig $db
                    $perm = Get-UserAiScope $user
                    $todayRec = @($db.attendanceRecords | Where-Object { $_.employeeId -eq $user.id -and $_.attendanceDate -eq $now.pktDate } | Sort-Object checkInTimeUtc -Descending) | Select-Object -First 1
                    $openRec  = @($db.attendanceRecords | Where-Object { $_.employeeId -eq $user.id -and [string]::IsNullOrWhiteSpace([string]$_.checkOutTimeUtc) } | Sort-Object checkInTimeUtc -Descending) | Select-Object -First 1
                    $myRecent = @($db.attendanceRecords | Where-Object { $_.employeeId -eq $user.id } | Sort-Object checkInTimeUtc -Descending | Select-Object -First 15)
                    # Only authorized clients for Client Site selector!
                    $authClients = @($db.clients | Where-Object {
                        $perm.canAllClients -or ($_.assignedEmployee -eq $user.id) -or ($_.assignedEmployee -eq $user.fullName) -or ($_.manager -eq $user.fullName)
                    } | ForEach-Object {
                        $hasSite = ($_.PSObject.Properties.Name -contains 'siteLat') -and ($null -ne $_.siteLat) -and ([string]$_.siteLat -ne "")
                        [PSCustomObject]@{ id=$_.id; code=$(if ($_.code) { $_.code } else { $_.id }); name=$_.name; hasSiteCoords=$hasSite }
                    })
                    $authClientIds = @($authClients | Select-Object -ExpandProperty id)
                    $authEngs = @($db.engagements | Where-Object { $authClientIds -contains $_.clientId } | ForEach-Object {
                        [PSCustomObject]@{ id=$_.id; clientId=$_.clientId; serviceType=$_.serviceType; status=$_.status }
                    })
                    $boot = [PSCustomObject]@{
                        serverPktDate   = $now.pktDate
                        serverPktTime   = $now.pktShort
                        serverPktFull   = $now.pktFull
                        employee        = [PSCustomObject]@{
                            id          = $user.id
                            staffId     = if ($user.staffId) { $user.staffId } else { $user.username }
                            fullName    = $user.fullName
                            department  = if ($user.department) { $user.department } else { "" }
                            designation = if ($user.designation) { $user.designation } else { $user.role }
                            role        = $user.role
                        }
                        appVersion      = $mcfg.version
                        serviceEnabled  = $mcfg.serviceEnabled
                        officeName      = $mcfg.officeName
                        officeConfigured= ($null -ne $mcfg.officeLat -and $null -ne $mcfg.officeLng)
                        officeRadius    = $mcfg.officeRadiusMeters
                        activeSession   = $openRec
                        todayAttendance = $todayRec
                        recentHistory   = $myRecent
                        clients         = $authClients
                        engagements     = $authEngs
                        modules         = @(
                            [PSCustomObject]@{ id="attendance"; name="Attendance"; status="Active" },
                            [PSCustomObject]@{ id="leave"; name="Leave Management"; status="Coming Soon" },
                            [PSCustomObject]@{ id="tasks"; name="My Tasks"; status="Coming Soon" },
                            [PSCustomObject]@{ id="planner"; name="Planner"; status="Coming Soon" },
                            [PSCustomObject]@{ id="timesheets"; name="Timesheets"; status="Coming Soon" },
                            [PSCustomObject]@{ id="visits"; name="Client Visits"; status="Coming Soon" },
                            [PSCustomObject]@{ id="audit"; name="Audit Fieldwork"; status="Coming Soon" },
                            [PSCustomObject]@{ id="aibot"; name="TFCO AI Assistant"; status="Coming Soon" }
                        )
                    }
                    Send-Json $Res 200 ($boot | ConvertTo-Json -Depth 10)
                    continue
                }

                if ($Path -eq "/api/mobile/my-ip" -and $Method -eq "GET") {
                    if ($user.role -notin @("Administrator","HR Officer")) {
                        Send-Json $Res 403 '{"error":"Only Administrator or HR Officer can read router IP."}'; continue
                    }
                    $xff = [string]$Req.Headers["X-Forwarded-For"]
                    $cip = if (-not [string]::IsNullOrWhiteSpace($xff)) { ($xff.Split(',')[0]).Trim() } else { [string]$Req.RemoteEndPoint.Address.ToString() }
                    Send-Json $Res 200 (ConvertTo-Json @{ ip=$cip } -Depth 4)
                    continue
                }

                if ($Path -eq "/api/mobile/config" -and $Method -eq "GET") {
                    $mcfg = Get-MobileConfig $db
                    $isAdminOrHr = ($user.role -in @("Administrator","HR Officer"))
                    $safeCfg = $mcfg
                    if (-not $isAdminOrHr) {
                        # Never expose Office Reception QR token or Office Router IPs to non-Admin/non-HR users!
                        $safeCfg = [PSCustomObject]@{
                            appName             = $mcfg.appName
                            tagline             = $mcfg.tagline
                            version             = $mcfg.version
                            releaseDate         = $mcfg.releaseDate
                            serviceEnabled      = $mcfg.serviceEnabled
                            pwaUrl              = $mcfg.pwaUrl
                            downloadPageUrl     = $mcfg.downloadPageUrl
                            androidDownloadUrl  = $mcfg.androidDownloadUrl
                            iphoneDownloadUrl   = $mcfg.iphoneDownloadUrl
                            androidStatus       = $mcfg.androidStatus
                            iphoneStatus        = $mcfg.iphoneStatus
                            installInstructions = $mcfg.installInstructions
                            supportInfo         = $mcfg.supportInfo
                            releaseHistory      = $mcfg.releaseHistory
                        }
                    }
                    $out = [PSCustomObject]@{
                        config   = $safeCfg
                        canAdmin = $isAdminOrHr
                        status   = if ($mcfg.serviceEnabled) { "Online" } else { "Paused" }
                    }
                    Send-Json $Res 200 ($out | ConvertTo-Json -Depth 8)
                    continue
                }

                if ($Path -eq "/api/mobile/config" -and $Method -eq "POST") {
                    if ($user.role -notin @("Administrator","HR Officer")) {
                        Send-Json $Res 403 '{"error":"Only Administrator or HR Officer can update Mobile App & Office Geofence settings."}'; continue
                    }
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $mcfg = Get-MobileConfig $db
                    $now = Get-PktNow
                    $hist = New-Object System.Collections.ArrayList
                    foreach ($h in @($mcfg.releaseHistory)) { [void]$hist.Add($h) }
                    if ($body.version -and [string]$body.version -ne $mcfg.version) {
                        [void]$hist.Add([PSCustomObject]@{ version=([string]$body.version).Trim(); date=$now.pktDate; notes=$(if ($body.releaseNotes) { [string]$body.releaseNotes } else { "Updated mobile release" }) })
                    }
                    $newMcfg = [PSCustomObject]@{
                        version             = if ($body.version) { ([string]$body.version).Trim() } else { $mcfg.version }
                        releaseDate         = if ($body.releaseDate) { ([string]$body.releaseDate).Trim() } else { $mcfg.releaseDate }
                        serviceEnabled      = if ($null -ne $body.serviceEnabled) { [bool]$body.serviceEnabled } else { $mcfg.serviceEnabled }
                        pwaUrl              = if ($body.pwaUrl) { ([string]$body.pwaUrl).Trim() } else { $mcfg.pwaUrl }
                        downloadPageUrl     = if ($body.downloadPageUrl) { ([string]$body.downloadPageUrl).Trim() } else { $mcfg.downloadPageUrl }
                        androidDownloadUrl  = if ($null -ne $body.androidDownloadUrl) { ([string]$body.androidDownloadUrl).Trim() } else { $mcfg.androidDownloadUrl }
                        iphoneDownloadUrl   = if ($null -ne $body.iphoneDownloadUrl) { ([string]$body.iphoneDownloadUrl).Trim() } else { $mcfg.iphoneDownloadUrl }
                        installInstructions = if ($null -ne $body.installInstructions) { ([string]$body.installInstructions).Trim() } else { $mcfg.installInstructions }
                        supportInfo         = if ($null -ne $body.supportInfo) { ([string]$body.supportInfo).Trim() } else { $mcfg.supportInfo }
                        officeName          = if ($body.officeName) { ([string]$body.officeName).Trim() } else { $mcfg.officeName }
                        officeLat           = if ($null -ne $body.officeLat -and [string]$body.officeLat -ne "") { [double]$body.officeLat } else { $mcfg.officeLat }
                        officeLng           = if ($null -ne $body.officeLng -and [string]$body.officeLng -ne "") { [double]$body.officeLng } else { $mcfg.officeLng }
                        officeRadiusMeters  = if ($body.officeRadiusMeters) { [int]$body.officeRadiusMeters } else { $mcfg.officeRadiusMeters }
                        clientRadiusMeters  = if ($body.clientRadiusMeters) { [int]$body.clientRadiusMeters } else { $mcfg.clientRadiusMeters }
                        maxAccuracyMeters   = if ($body.maxAccuracyMeters) { [int]$body.maxAccuracyMeters } else { $mcfg.maxAccuracyMeters }
                        lateAfterTime         = if ($body.lateAfterTime) { ([string]$body.lateAfterTime).Trim() } else { $mcfg.lateAfterTime }
                        photoRetentionDays    = if ($body.photoRetentionDays) { [int]$body.photoRetentionDays } else { $mcfg.photoRetentionDays }
                        receptionQrToken      = if ($body.regenerateReceptionQr -eq $true) { "TFCO-REC-" + (Get-Date -Format "yyMMdd") + "-" + (Get-Random -Minimum 1000 -Maximum 9999) } elseif ($body.receptionQrToken) { ([string]$body.receptionQrToken).Trim() } else { $mcfg.receptionQrToken }
                        officeIpSyncKey       = $mcfg.officeIpSyncKey
                        officeRouterIpMap     = $mcfg.officeRouterIpMap
                        requireOfficeRouterIp = if ($null -ne $body.requireOfficeRouterIp) { [bool]$body.requireOfficeRouterIp } else { [bool]$mcfg.requireOfficeRouterIp }
                        officeRouterIps       = if ($null -ne $body.officeRouterIps) { @($body.officeRouterIps | ForEach-Object { ([string]$_).Trim() } | Where-Object { $_ -ne "" } | Select-Object -Unique) } else { @($mcfg.officeRouterIps) }
                        releaseHistory        = $hist.ToArray()
                        updatedAt           = $now.utcIso
                        updatedBy           = $user.fullName
                    }
                    $db | Add-Member -NotePropertyName "mobileConfig" -NotePropertyValue $newMcfg -Force
                    Add-AuditLog $db $user "MOBILE_CONFIG_UPDATED" "mobileConfig" $newMcfg.version "Updated TFCO Mobile config (v$($newMcfg.version), officeLat=$($newMcfg.officeLat), radius=$($newMcfg.officeRadiusMeters)m)"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; config=$newMcfg } -Depth 8)
                    continue
                }

                if ($Path -eq "/api/attendance/check-in" -and $Method -eq "POST") {
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $xff = [string]$Req.Headers["X-Forwarded-For"]
                    $cip = if (-not [string]::IsNullOrWhiteSpace($xff)) { ($xff.Split(',')[0]).Trim() } else { [string]$Req.RemoteEndPoint.Address.ToString() }
                    $attRes = Invoke-AttendanceCheckIn $body $db $user $DataDir $cip
                    if ($attRes.error) {
                        $sc = if ($attRes.code) { [int]$attRes.code } else { 400 }
                        Send-Json $Res $sc (ConvertTo-Json @{ error=$attRes.error; existing=$attRes.existing } -Depth 8)
                        continue
                    }
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 ($attRes | ConvertTo-Json -Depth 10)
                    continue
                }

                if ($Path -eq "/api/attendance/check-out" -and $Method -eq "POST") {
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $xff = [string]$Req.Headers["X-Forwarded-For"]
                    $cip = if (-not [string]::IsNullOrWhiteSpace($xff)) { ($xff.Split(',')[0]).Trim() } else { [string]$Req.RemoteEndPoint.Address.ToString() }
                    $attRes = Invoke-AttendanceCheckOut $body $db $user $DataDir $cip
                    if ($attRes.error) {
                        $sc = if ($attRes.code) { [int]$attRes.code } else { 400 }
                        Send-Json $Res $sc (ConvertTo-Json @{ error=$attRes.error } -Depth 6)
                        continue
                    }
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 ($attRes | ConvertTo-Json -Depth 10)
                    continue
                }

                if ($Path -eq "/api/attendance/summary" -and $Method -eq "GET") {
                    if (-not (Test-CanViewAllAttendance $user)) { Send-Json $Res 403 '{"error":"Permission denied: HR attendance summary is restricted to HR Officer, Partner, Executive Director, and Administrator."}'; continue }
                    $d = [string]$Req.QueryString["date"]
                    $sum = Get-AttendanceSummary $db $d
                    Send-Json $Res 200 ($sum | ConvertTo-Json -Depth 6)
                    continue
                }

                if ($Path -eq "/api/attendance/records" -and $Method -eq "GET") {
                    $canAll = Test-CanViewAllAttendance $user
                    $isSup  = ($user.role -eq "Supervisor")
                    $recs = @($db.attendanceRecords)
                    if (-not $canAll) {
                        if ($isSup) {
                            $routedReqIds = @($db.workLocationRequests | Where-Object { @($_.routedApproverIds) -contains $user.id } | Select-Object -ExpandProperty requestId)
                            $recs = @($recs | Where-Object { $_.employeeId -eq $user.id -or ($_.locationRequestId -and ($routedReqIds -contains $_.locationRequestId)) })
                        } else {
                            $recs = @($recs | Where-Object { $_.employeeId -eq $user.id })
                        }
                    }
                    $fDate = [string]$Req.QueryString["date"]
                    $fEmp  = [string]$Req.QueryString["employeeId"]
                    $fDept = [string]$Req.QueryString["department"]
                    $fLoc  = [string]$Req.QueryString["location"]
                    $fStat = [string]$Req.QueryString["status"]
                    $fAppr = [string]$Req.QueryString["approval"]
                    if ($fDate) { $recs = @($recs | Where-Object { $_.attendanceDate -eq $fDate }) }
                    if ($fEmp -and ($canAll -or $isSup)) { $recs = @($recs | Where-Object { $_.employeeId -eq $fEmp }) }
                    if ($fDept) { $recs = @($recs | Where-Object { $_.department -eq $fDept }) }
                    if ($fLoc)  { $recs = @($recs | Where-Object { $_.workLocationType -eq $fLoc }) }
                    if ($fStat) { $recs = @($recs | Where-Object { $_.attendanceStatus -eq $fStat }) }
                    if ($fAppr) { $recs = @($recs | Where-Object { $_.approvalStatus -eq $fAppr }) }
                    $recs = @($recs | Sort-Object checkInTimeUtc -Descending)
                    Send-Json $Res 200 (ConvertTo-Json @{ canReview=(Test-CanReviewAttendance $user); canViewAll=$canAll; isSupervisor=$isSup; count=$recs.Count; records=$recs } -Depth 10)
                    continue
                }

                # --- WORK LOCATION REQUESTS & HIERARCHICAL APPROVAL ROUTING ---
                if ($Path -eq "/api/location-requests" -and $Method -eq "GET") {
                    $allWlrs = @($db.workLocationRequests | Sort-Object createdAtUtc -Descending)
                    $myReqs  = @($allWlrs | Where-Object { $_.employeeId -eq $user.id })
                    $pendApp = @($allWlrs | Where-Object { @($_.routedApproverIds) -contains $user.id -and $_.employeeId -ne $user.id -and $_.status -eq "Pending Approval" })
                    $decidedByMe = @($allWlrs | Where-Object { @($_.routedApproverIds) -contains $user.id -and $_.employeeId -ne $user.id -and $_.status -ne "Pending Approval" } | Select-Object -First 30)
                    $canAll  = Test-CanViewAllAttendance $user
                    $map     = Get-LocationApproverMap $db
                    $isApprover = ($user.id -eq $map.auditSupervisorId) -or ($user.id -eq $map.advisorySupervisorId) -or (@($map.directorPartnerIds) -contains $user.id) -or ($user.role -eq "Administrator")
                    $outWlr = [PSCustomObject]@{
                        isApprover        = $isApprover
                        canViewAll        = $canAll
                        myRequests        = $myReqs
                        pendingApprovals  = $pendApp
                        decidedByMe       = $decidedByMe
                        allRequests       = if ($canAll) { $allWlrs } else { @() }
                        approverGuide     = [PSCustomObject]@{
                            auditSupervisor    = Get-UserNameById $db $map.auditSupervisorId
                            advisorySupervisor = Get-UserNameById $db $map.advisorySupervisorId
                            directorsPartners  = @($map.directorPartnerIds | ForEach-Object { Get-UserNameById $db $_ })
                        }
                    }
                    Send-Json $Res 200 ($outWlr | ConvertTo-Json -Depth 10)
                    continue
                }

                if ($Path -eq "/api/location-requests" -and $Method -eq "POST") {
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $wlrRes = New-WorkLocationRequest $body $db $user $false
                    if ($wlrRes.error) {
                        $sc = if ($wlrRes.code) { [int]$wlrRes.code } else { 400 }
                        Send-Json $Res $sc (ConvertTo-Json @{ error=$wlrRes.error } -Depth 6)
                        continue
                    }
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 ($wlrRes | ConvertTo-Json -Depth 10)
                    continue
                }

                if ($Path -match '^/api/location-requests/([^/]+)/decide$' -and $Method -eq "POST") {
                    $rid = [Uri]::UnescapeDataString($Matches[1])
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $decRes = Invoke-WorkLocationDecision $rid $body $db $user
                    if ($decRes.error) {
                        $sc = if ($decRes.code) { [int]$decRes.code } else { 400 }
                        Send-Json $Res $sc (ConvertTo-Json @{ error=$decRes.error } -Depth 6)
                        continue
                    }
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 ($decRes | ConvertTo-Json -Depth 10)
                    continue
                }

                if ($Path -match '^/api/attendance/([^/]+)/review$' -and $Method -eq "POST") {
                    if (-not (Test-CanReviewAttendance $user)) {
                        Send-Json $Res 403 '{"error":"Only the HR Officer or Administrator may approve or reject attendance exceptions."}'; continue
                    }
                    $aid = [Uri]::UnescapeDataString($Matches[1])
                    $rec = @($db.attendanceRecords | Where-Object { $_.attendanceId -eq $aid }) | Select-Object -First 1
                    if ($null -eq $rec) { Send-Json $Res 404 '{"error":"Attendance record not found."}'; continue }
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $dec = if ($body.decision -in @("Approved","Rejected","Pending Verification")) { [string]$body.decision } else { "Approved" }
                    $now = Get-PktNow
                    $rec | Add-Member -NotePropertyName "approvalStatus" -NotePropertyValue $dec -Force
                    $rec | Add-Member -NotePropertyName "approvedBy"     -NotePropertyValue $user.fullName -Force
                    $rec | Add-Member -NotePropertyName "approvedAt"     -NotePropertyValue $now.utcIso -Force
                    if ($null -ne $body.remarks) { $rec | Add-Member -NotePropertyName "hrRemarks" -NotePropertyValue ([string]$body.remarks).Trim() -Force }
                    if ($dec -eq "Rejected") { $rec | Add-Member -NotePropertyName "attendanceStatus" -NotePropertyValue "Rejected" -Force }
                    $rec | Add-Member -NotePropertyName "updatedAt" -NotePropertyValue $now.utcIso -Force
                    Add-AuditLog $db $user "ATTENDANCE_REVIEWED" "attendance" $aid "HR review $dec for $($rec.employeeName): $($rec.hrRemarks)"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; record=$rec } -Depth 10)
                    continue
                }

                if ($Path -match '^/api/attendance/photo/([^/]+)$' -and $Method -eq "GET") {
                    $fname = [System.IO.Path]::GetFileName([Uri]::UnescapeDataString($Matches[1]))
                    $rec = @($db.attendanceRecords | Where-Object { $_.photoReference -eq $fname -or $_.checkOutPhotoRef -eq $fname }) | Select-Object -First 1
                    if ($null -eq $rec) { Send-Json $Res 404 '{"error":"Photo record not found."}'; continue }
                    if (-not (Test-CanViewAllAttendance $user) -and $rec.employeeId -ne $user.id) {
                        Send-Json $Res 403 '{"error":"Permission denied to view this attendance photograph."}'; continue
                    }
                    $pPath = Join-Path (Join-Path $DataDir "attendance_photos") $fname
                    if (-not (Test-Path $pPath -PathType Leaf)) { Send-Json $Res 404 '{"error":"Photo file not found."}'; continue }
                    $bytes = [System.IO.File]::ReadAllBytes($pPath)
                    Send-Response $Res 200 "image/jpeg" $bytes
                    continue
                }

                # --- CENTRALIZED ROLES, HIERARCHY, THREE-STATE ACCESS CONTROL & PUBLIC HOLIDAYS ---
                if ($Path -eq "/api/rbac/my-effective" -and $Method -eq "GET") {
                    $eff = Get-EffectiveUserPermissions $user $db
                    Send-Json $Res 200 ($eff | ConvertTo-Json -Depth 10)
                    continue
                }

                if ($Path -like "/api/rbac/*") {
                    if ($user.role -ne "Administrator") {
                        Send-Json $Res 403 '{"error":"Access denied: Only Administrator may manage Roles, Hierarchy, and Access Control."}'; continue
                    }

                    if ($Path -eq "/api/rbac/catalog" -and $Method -eq "GET") {
                        $uRows = @($db.users | Where-Object { $_.deleted -ne $true } | ForEach-Object {
                            $e = Get-EffectiveUserPermissions $_ $db
                            [PSCustomObject]@{
                                id                    = $_.id
                                username              = $_.username
                                staffId               = $e.staffId
                                fullName              = $_.fullName
                                active                = ($_.active -ne $false)
                                role                  = $_.role
                                roleTemplate          = $e.roleTemplate
                                staffClassification   = $e.staffClassification
                                staffPrefix           = $e.staffPrefix
                                designation           = $e.designation
                                department            = $e.department
                                reportingSupervisorId = $e.reportingSupervisorId
                                reportingSupervisor   = $e.reportingSupervisor
                                approvalAuthority     = $e.approvalAuthority
                            }
                        })
                        $outCat = [PSCustomObject]@{
                            catalog        = @(Get-RbacPermissionCatalog)
                            roleTemplates  = (Get-RbacRoleTemplates)
                            classifications= @(
                                [PSCustomObject]@{ prefix="P"; label="Partner" },
                                [PSCustomObject]@{ prefix="D"; label="Director" },
                                [PSCustomObject]@{ prefix="ACAT"; label="Audit Trainees" },
                                [PSCustomObject]@{ prefix="T"; label="Trainees" },
                                [PSCustomObject]@{ prefix="E"; label="Employees" }
                            )
                            hierarchyLevels= @("Associate","Senior Associate","Supervisor","Manager (Vacant)","Director","Partner","Accounts Officer","HR Officer","Administrator")
                            departments    = @("Audit & Assurance","Advisory","Tax","HR & Administration","Accounts & Finance","Management","IT & Admin")
                            users          = $uRows
                        }
                        Send-Json $Res 200 ($outCat | ConvertTo-Json -Depth 12)
                        continue
                    }

                    if ($Path -match '^/api/rbac/users/([^/]+)/effective$' -and $Method -eq "GET") {
                        $tid = [Uri]::UnescapeDataString($Matches[1])
                        $tu = @($db.users | Where-Object { $_.id -eq $tid }) | Select-Object -First 1
                        if ($null -eq $tu) { Send-Json $Res 404 '{"error":"Employee not found."}'; continue }
                        $eff = Get-EffectiveUserPermissions $tu $db
                        Send-Json $Res 200 ($eff | ConvertTo-Json -Depth 12)
                        continue
                    }

                    if ($Path -match '^/api/rbac/users/([^/]+)/profile$' -and $Method -eq "POST") {
                        $tid = [Uri]::UnescapeDataString($Matches[1])
                        $tu = @($db.users | Where-Object { $_.id -eq $tid }) | Select-Object -First 1
                        if ($null -eq $tu) { Send-Json $Res 404 '{"error":"Employee not found."}'; continue }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $reason = if ($body.reason) { ([string]$body.reason).Trim() } else { "Hierarchy / Role Template update" }
                        $prevDesig = Get-DefaultDesignation $tu
                        $prevTpl   = Get-DefaultRoleTemplateName $tu
                        if ($body.designation) {
                            $tu | Add-Member -NotePropertyName "hierarchyDesignation" -NotePropertyValue ([string]$body.designation).Trim() -Force
                            if ($prevDesig -ne [string]$body.designation) {
                                Add-PermissionHistoryEntry $db $user $tu "Hierarchy:Designation" $prevDesig ([string]$body.designation) $reason
                            }
                        }
                        if ($null -ne $body.department) { $tu | Add-Member -NotePropertyName "department" -NotePropertyValue ([string]$body.department).Trim() -Force }
                        if ($null -ne $body.reportingSupervisorId) {
                            $prevSup = if ($tu.PSObject.Properties.Name -contains 'reportingSupervisorId') { [string]$tu.reportingSupervisorId } else { "" }
                            $tu | Add-Member -NotePropertyName "reportingSupervisorId" -NotePropertyValue ([string]$body.reportingSupervisorId).Trim() -Force
                            if ($prevSup -ne [string]$body.reportingSupervisorId) {
                                Add-PermissionHistoryEntry $db $user $tu "Hierarchy:ReportingSupervisor" (Get-UserNameById $db $prevSup) (Get-UserNameById $db ([string]$body.reportingSupervisorId)) $reason
                            }
                        }
                        if ($body.roleTemplate) {
                            $tu | Add-Member -NotePropertyName "roleTemplate" -NotePropertyValue ([string]$body.roleTemplate).Trim() -Force
                            if ($body.resetOverrides -eq $true) {
                                $tu | Add-Member -NotePropertyName "permissionOverrides" -NotePropertyValue ([PSCustomObject]@{ grant=@(); deny=@() }) -Force
                            }
                            if ($prevTpl -ne [string]$body.roleTemplate) {
                                Add-PermissionHistoryEntry $db $user $tu "RoleTemplate" $prevTpl ([string]$body.roleTemplate) $reason
                            }
                        }
                        $db.updatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        Add-AuditLog $db $user "RBAC_HIERARCHY_UPDATED" "user" $tu.id "Updated hierarchy/template for $($tu.fullName): desig=$($tu.hierarchyDesignation), tpl=$($tu.roleTemplate)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; effective=(Get-EffectiveUserPermissions $tu $db) } -Depth 12)
                        continue
                    }

                    if ($Path -match '^/api/rbac/users/([^/]+)/permissions$' -and $Method -eq "POST") {
                        $tid = [Uri]::UnescapeDataString($Matches[1])
                        $tu = @($db.users | Where-Object { $_.id -eq $tid }) | Select-Object -First 1
                        if ($null -eq $tu) { Send-Json $Res 404 '{"error":"Employee not found."}'; continue }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $reason = if ($body.reason) { ([string]$body.reason).Trim() } else { "Access Control Checklist update" }
                        $resSave = Save-UserPermissionChanges $tu $body.changes $reason $db $user
                        $db.updatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($resSave | ConvertTo-Json -Depth 12)
                        continue
                    }

                    if ($Path -eq "/api/rbac/bulk" -and $Method -eq "POST") {
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $uids = @($body.userIds | ForEach-Object { [string]$_ } | Where-Object { $_ -ne "" } | Select-Object -Unique)
                        if ($uids.Count -eq 0) { Send-Json $Res 400 '{"error":"Select at least one employee for bulk permission update."}'; continue }
                        $mode = [string]$body.mode # 'applyTemplate' | 'grant' | 'restrict' | 'resetDefaults'
                        $reason = if ($body.reason) { ([string]$body.reason).Trim() } else { "Bulk RBAC update ($mode)" }
                        $affected = 0; $totalChanges = 0; $lockedSkipped = @()
                        foreach ($uid in $uids) {
                            $tu = @($db.users | Where-Object { $_.id -eq $uid }) | Select-Object -First 1
                            if ($null -eq $tu) { continue }
                            if ($mode -eq "applyTemplate" -and $body.roleTemplate) {
                                $prev = Get-DefaultRoleTemplateName $tu
                                $tu | Add-Member -NotePropertyName "roleTemplate" -NotePropertyValue ([string]$body.roleTemplate) -Force
                                $tu | Add-Member -NotePropertyName "permissionOverrides" -NotePropertyValue ([PSCustomObject]@{ grant=@(); deny=@() }) -Force
                                Add-PermissionHistoryEntry $db $user $tu "Bulk:RoleTemplate" $prev ([string]$body.roleTemplate) $reason
                                $affected++; $totalChanges++
                            } elseif ($mode -eq "resetDefaults") {
                                $tu | Add-Member -NotePropertyName "permissionOverrides" -NotePropertyValue ([PSCustomObject]@{ grant=@(); deny=@() }) -Force
                                Add-PermissionHistoryEntry $db $user $tu "Bulk:ResetDefaults" "Custom Overrides" "Role Defaults" $reason
                                $affected++; $totalChanges++
                            } elseif ($mode -in @("grant","restrict") -and $body.permissionKeys) {
                                $want = ($mode -eq "grant")
                                $chs = @($body.permissionKeys | ForEach-Object { [PSCustomObject]@{ key=[string]$_; granted=$want } })
                                $sr = Save-UserPermissionChanges $tu $chs $reason $db $user
                                $totalChanges += $sr.appliedCount
                                foreach ($bl in @($sr.blockedLocked)) { $lockedSkipped += "$($tu.fullName): $bl" }
                                $affected++
                            }
                        }
                        $db.updatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        Add-AuditLog $db $user "RBAC_BULK_UPDATE" "rbac" $mode "Bulk $mode on $affected employee(s), $totalChanges change(s)"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; affectedEmployees=$affected; totalChanges=$totalChanges; lockedSkipped=$lockedSkipped } -Depth 8)
                        continue
                    }

                    if ($Path -eq "/api/rbac/history" -and $Method -eq "GET") {
                        $fEmp = [string]$Req.QueryString["employeeId"]
                        $hist = @($db.permissionHistory)
                        if ($fEmp) { $hist = @($hist | Where-Object { $_.employeeId -eq $fEmp }) }
                        Send-Json $Res 200 (ConvertTo-Json @{ count=$hist.Count; history=@($hist | Select-Object -First 300) } -Depth 8)
                        continue
                    }
                }

                # --- PUBLIC HOLIDAYS (Strictly HR Officer & Administrator ONLY for Create/Edit/Delete!) ---
                if ($Path -eq "/api/public-holidays" -and $Method -eq "GET") {
                    $hols = @($db.publicHolidays | Sort-Object date)
                    Send-Json $Res 200 (ConvertTo-Json @{ canManage=($user.role -in @("HR Officer","Administrator")); holidays=$hols } -Depth 8)
                    continue
                }
                if ($Path -eq "/api/public-holidays" -and $Method -eq "POST") {
                    if ($user.role -notin @("HR Officer","Administrator")) {
                        Send-Json $Res 403 '{"error":"Prohibited Access: Only HR Officer and Administrator may create or edit Public Holidays."}'; continue
                    }
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    if ([string]::IsNullOrWhiteSpace([string]$body.date) -or [string]::IsNullOrWhiteSpace([string]$body.name)) {
                        Send-Json $Res 400 '{"error":"Holiday date and name are required."}'; continue
                    }
                    $now = Get-PktNow
                    $hid = if ($body.id) { [string]$body.id } else { "HOL-" + (Get-Random -Minimum 10000 -Maximum 99999) }
                    $list = New-Object System.Collections.ArrayList
                    foreach ($h in @($db.publicHolidays | Where-Object { $_.id -ne $hid })) { [void]$list.Add($h) }
                    $hol = [PSCustomObject]@{ id=$hid; date=([string]$body.date).Trim(); name=([string]$body.name).Trim(); category=$(if ($body.category) { [string]$body.category } else { "Gazetted Holiday" }); createdBy=$user.fullName; updatedAt=$now.utcIso }
                    [void]$list.Add($hol)
                    $db | Add-Member -NotePropertyName "publicHolidays" -NotePropertyValue $list.ToArray() -Force
                    $db.updatedAt = $now.utcIso
                    Add-AuditLog $db $user "PUBLIC_HOLIDAY_SAVED" "publicHoliday" $hid "Saved holiday $($hol.date) - $($hol.name)"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; holiday=$hol } -Depth 6)
                    continue
                }
                if ($Path -match '^/api/public-holidays/([^/]+)$' -and $Method -eq "DELETE") {
                    if ($user.role -notin @("HR Officer","Administrator")) {
                        Send-Json $Res 403 '{"error":"Prohibited Access: Only HR Officer and Administrator may delete Public Holidays."}'; continue
                    }
                    $hid = [Uri]::UnescapeDataString($Matches[1])
                    $list = @($db.publicHolidays | Where-Object { $_.id -ne $hid })
                    $db | Add-Member -NotePropertyName "publicHolidays" -NotePropertyValue $list -Force
                    $db.updatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                    Add-AuditLog $db $user "PUBLIC_HOLIDAY_DELETED" "publicHoliday" $hid "Removed public holiday $hid"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 '{"ok":true}'
                    continue
                }

                # --- SELF-SERVICE PASSWORD CHANGE (All Authenticated Users — Own Account Only!) ---
                if ($Path -eq "/api/auth/change-password" -and $Method -eq "POST") {
                    $body = Get-RequestBody $Req | ConvertFrom-Json
                    $curPass = [string]$body.currentPassword
                    $newPass = [string]$body.newPassword
                    $cnfPass = [string]$body.confirmPassword
                    $calcCur = Get-PasswordHash $curPass $user.passwordSalt
                    if ($calcCur -ne $user.passwordHash) {
                        Add-AuthHistoryEntry $db $user.id ([string]$user.staffId) $user.username "SELF_PASSWORD_CHANGE_FAILED" $user.fullName "Wrong current password" ""
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 403 '{"error":"Current password is incorrect."}'; continue
                    }
                    if ($newPass -cne $cnfPass) { Send-Json $Res 400 '{"error":"New password and confirmation do not match."}'; continue }
                    $polErr = Test-PasswordPolicy $newPass
                    if ($polErr) { Send-Json $Res 400 (ConvertTo-Json @{ error=$polErr } -Depth 4); continue }
                    $salt = New-Salt
                    $user | Add-Member -NotePropertyName "passwordSalt"   -NotePropertyValue $salt -Force
                    $user | Add-Member -NotePropertyName "passwordHash"   -NotePropertyValue (Get-PasswordHash $newPass $salt) -Force
                    $user | Add-Member -NotePropertyName "passwordStatus" -NotePropertyValue "Active" -Force
                    Add-AuthHistoryEntry $db $user.id ([string]$user.staffId) $user.username "SELF_PASSWORD_CHANGED" $user.fullName "Success" "Self-service password update"
                    Add-AuditLog $db $user "SELF_PASSWORD_CHANGED" "user" $user.id "User changed their own password"
                    Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                    Send-Json $Res 200 '{"ok":true,"message":"Your password has been updated for both TFCO Web CRM and TFCO Mobile."}'
                    continue
                }

                # --- ADMIN-ONLY USER LOGIN, PASSWORD RESET & AUTHENTICATION HISTORY APIs ---
                if ($Path -like "/api/admin/*") {
                    if ($user.role -ne "Administrator") {
                        Send-Json $Res 403 '{"error":"Prohibited Access: User Login & Password Management is strictly restricted to CRM Administrator."}'; continue
                    }

                    if ($Path -eq "/api/admin/users" -and $Method -eq "GET") {
                        $nowUtc = [DateTime]::UtcNow
                        $rows = @($db.users | Where-Object { $_.deleted -ne $true } | ForEach-Object {
                            $uObj = $_
                            $sc = Get-StaffClassification ([string]$uObj.staffId) ([string]$uObj.role)
                            $actTok = @($db.passwordTokens | Where-Object { $_.userId -eq $uObj.id -and -not $_.used -and -not $_.revoked -and ([DateTime]::Parse($_.expiresAtUtc).ToUniversalTime() -gt $nowUtc) } | Select-Object -Last 1) | Select-Object -First 1
                            $sessCount = @($Sessions.Keys | Where-Object { $Sessions[$_].userId -eq $uObj.id }).Count
                            [PSCustomObject]@{
                                id                  = $uObj.id
                                staffId             = if ($uObj.staffId) { [string]$uObj.staffId } else { [string]$uObj.username }
                                fullName            = [string]$uObj.fullName
                                username            = [string]$uObj.username
                                email               = [string]$uObj.email
                                department          = if ($uObj.department) { [string]$uObj.department } else { "" }
                                designation         = Get-DefaultDesignation $uObj
                                staffPrefix         = $sc.prefix
                                staffClassification = $sc.label
                                role                = [string]$uObj.role
                                roleTemplate        = Get-DefaultRoleTemplateName $uObj
                                accountStatus       = Get-UserAccountStatus $uObj
                                passwordStatus      = Get-UserPasswordStatus $uObj
                                lastLoginPkt        = if ($uObj.PSObject.Properties.Name -contains 'lastLoginPkt') { [string]$uObj.lastLoginPkt } else { "Never" }
                                activeSessions      = $sessCount
                                activeToken         = if ($null -ne $actTok) { [PSCustomObject]@{ tokenId=$actTok.tokenId; purpose=$actTok.purpose; expiresAtPkt=$actTok.expiresAtPkt } } else { $null }
                            }
                        })
                        Send-Json $Res 200 (ConvertTo-Json @{ count=$rows.Count; users=$rows } -Depth 10)
                        continue
                    }

                    if ($Path -eq "/api/admin/users/create" -and $Method -eq "POST") {
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $uname = ([string]$body.username).Trim().ToLowerInvariant()
                        $fname = ([string]$body.fullName).Trim()
                        $sid   = ([string]$body.staffId).Trim().ToUpperInvariant()
                        $email = ([string]$body.email).Trim()
                        $role  = if ($body.role) { ([string]$body.role).Trim() } else { "Associate" }
                        $tpl   = if ($body.roleTemplate) { ([string]$body.roleTemplate).Trim() } else { $role }
                        if ([string]::IsNullOrWhiteSpace($uname) -or [string]::IsNullOrWhiteSpace($fname) -or [string]::IsNullOrWhiteSpace($sid)) {
                            Send-Json $Res 400 '{"error":"Employee ID, Employee Name, and Username are required."}'; continue
                        }
                        if ($uname -notmatch '^[a-z0-9._-]{3,32}$') {
                            Send-Json $Res 400 '{"error":"Username must be 3-32 characters (letters, numbers, dot, underscore, hyphen)."}'; continue
                        }
                        if (@($db.users | Where-Object { $_.username.ToLowerInvariant() -eq $uname }).Count -gt 0) {
                            Send-Json $Res 409 '{"error":"Username already exists. Please choose a unique username."}'; continue
                        }
                        if (@($db.users | Where-Object { $_.staffId -and $_.staffId.ToUpperInvariant() -eq $sid }).Count -gt 0) {
                            Send-Json $Res 409 '{"error":"A CRM login already exists for this Employee ID. Use Manage Account instead of creating a duplicate."}'; continue
                        }

                        $now = Get-PktNow
                        $uid = "usr-" + (Get-Date -Format "yyyyMMddHHmmss") + "-" + (Get-Random -Minimum 10 -Maximum 99)
                        $newU = [PSCustomObject]@{
                            id                   = $uid
                            staffId              = $sid
                            username             = $uname
                            fullName             = $fname
                            email                = $email
                            department           = if ($body.department) { ([string]$body.department).Trim() } else { "" }
                            designation          = if ($body.designation) { ([string]$body.designation).Trim() } else { $role }
                            hierarchyDesignation = if ($body.designation) { ([string]$body.designation).Trim() } else { $role }
                            role                 = $role
                            roleTemplate         = $tpl
                            empCategory          = (Get-StaffClassification $sid $role).prefix
                            active               = $false
                            accountStatus        = "Pending Setup"
                            passwordStatus       = "Setup Pending"
                            passwordSalt         = ""
                            passwordHash         = ""
                            lastLoginPkt         = "Never"
                            createdAt            = $now.utcIso
                        }
                        $uList = New-Object System.Collections.ArrayList
                        foreach ($x in @($db.users)) { if ($null -ne $x) { [void]$uList.Add($x) } }
                        [void]$uList.Add($newU)
                        $db | Add-Member -NotePropertyName "users" -NotePropertyValue $uList.ToArray() -Force
                        Add-AuthHistoryEntry $db $uid $sid $uname "USER_ACCOUNT_CREATED" $user.fullName "Pending Setup" "Role: $role, Template: $tpl"
                        Add-AuditLog $db $user "USER_ACCOUNT_CREATED" "user" $uid "Created login $uname ($sid, $role) — Pending Password Setup"

                        $baseUrl = if ($body.baseUrl) { [string]$body.baseUrl } else { "https://crm.tanveerfaisalco.com" }
                        $tokRes = New-PasswordActionToken $db $newU $user "setup" 24 "Initial account password setup" $baseUrl
                        $db.updatedAt = $now.utcIso
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; userId=$uid; username=$uname; staffId=$sid; setupLink=$tokRes.link; expiresAtPkt=$tokRes.expiresAtPkt; tokenId=$tokRes.tokenId } -Depth 8)
                        continue
                    }

                    if ($Path -match '^/api/admin/users/([^/]+)/reset-link$' -and $Method -eq "POST") {
                        $tid = [Uri]::UnescapeDataString($Matches[1])
                        $tu = @($db.users | Where-Object { $_.id -eq $tid }) | Select-Object -First 1
                        if ($null -eq $tu) { Send-Json $Res 404 '{"error":"User not found."}'; continue }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $purpose = if ($body.purpose -in @("setup","reset","assisted-recovery")) { [string]$body.purpose } else { "reset" }
                        $hrs = if ($body.expiryHours) { [int]$body.expiryHours } else { if ($purpose -eq "setup") { 24 } else { 2 } }
                        $reason = if ($body.reason) { ([string]$body.reason).Trim() } else { "Administrator initiated $purpose" }
                        if ($purpose -eq "assisted-recovery" -and (-not $body.identityVerified -or [string]::IsNullOrWhiteSpace($reason))) {
                            Send-Json $Res 400 '{"error":"Administrator-assisted recovery requires confirming identity verification and entering a reason."}'; continue
                        }
                        $baseUrl = if ($body.baseUrl) { [string]$body.baseUrl } else { "https://crm.tanveerfaisalco.com" }
                        $tokRes = New-PasswordActionToken $db $tu $user $purpose $hrs $reason $baseUrl
                        $db.updatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 ($tokRes | ConvertTo-Json -Depth 6)
                        continue
                    }

                    if ($Path -match '^/api/admin/users/([^/]+)/revoke-token$' -and $Method -eq "POST") {
                        $tid = [Uri]::UnescapeDataString($Matches[1])
                        $tu = @($db.users | Where-Object { $_.id -eq $tid }) | Select-Object -First 1
                        if ($null -eq $tu) { Send-Json $Res 404 '{"error":"User not found."}'; continue }
                        $cnt = 0
                        foreach ($t in @($db.passwordTokens | Where-Object { $_.userId -eq $tid -and -not $_.used -and -not $_.revoked })) {
                            $t | Add-Member -NotePropertyName "revoked" -NotePropertyValue $true -Force
                            $cnt++
                        }
                        Add-AuthHistoryEntry $db $tu.id ([string]$tu.staffId) $tu.username "PASSWORD_TOKEN_REVOKED" $user.fullName "Revoked $cnt unused link(s)" ""
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; revokedCount=$cnt } -Depth 4)
                        continue
                    }

                    if ($Path -match '^/api/admin/users/([^/]+)/status$' -and $Method -eq "POST") {
                        $tid = [Uri]::UnescapeDataString($Matches[1])
                        $tu = @($db.users | Where-Object { $_.id -eq $tid }) | Select-Object -First 1
                        if ($null -eq $tu) { Send-Json $Res 404 '{"error":"User not found."}'; continue }
                        $body = Get-RequestBody $Req | ConvertFrom-Json
                        $act = [string]$body.action
                        $reason = if ($body.reason) { ([string]$body.reason).Trim() } else { "Administrator action ($act)" }
                        if ($tu.id -eq $user.id -and $act -in @("suspend","deactivate")) {
                            Send-Json $Res 400 '{"error":"You cannot suspend or deactivate your own Administrator account."}'; continue
                        }
                        $revoked = 0; $histAct = ""
                        switch ($act) {
                            "activate" {
                                $tu | Add-Member -NotePropertyName "accountStatus" -NotePropertyValue "Active" -Force
                                $tu | Add-Member -NotePropertyName "active" -NotePropertyValue $true -Force
                                $histAct = "ACCOUNT_ACTIVATED"
                            }
                            "reactivate" {
                                $tu | Add-Member -NotePropertyName "accountStatus" -NotePropertyValue "Active" -Force
                                $tu | Add-Member -NotePropertyName "active" -NotePropertyValue $true -Force
                                $histAct = "ACCOUNT_REACTIVATED"
                            }
                            "suspend" {
                                $tu | Add-Member -NotePropertyName "accountStatus" -NotePropertyValue "Suspended" -Force
                                $tu | Add-Member -NotePropertyName "active" -NotePropertyValue $false -Force
                                $revoked = Revoke-UserAllSessions $Sessions $tu.id
                                $histAct = "ACCOUNT_SUSPENDED"
                            }
                            "deactivate" {
                                $tu | Add-Member -NotePropertyName "accountStatus" -NotePropertyValue "Inactive" -Force
                                $tu | Add-Member -NotePropertyName "active" -NotePropertyValue $false -Force
                                $revoked = Revoke-UserAllSessions $Sessions $tu.id
                                $histAct = "ACCOUNT_DEACTIVATED"
                            }
                            "requireReset" {
                                $tu | Add-Member -NotePropertyName "passwordStatus" -NotePropertyValue "Reset Required" -Force
                                $revoked = Revoke-UserAllSessions $Sessions $tu.id
                                $histAct = "PASSWORD_RESET_REQUIRED"
                            }
                            "revokeSessions" {
                                $revoked = Revoke-UserAllSessions $Sessions $tu.id
                                $histAct = "SESSIONS_REVOKED"
                            }
                            default { Send-Json $Res 400 '{"error":"Invalid account status action."}'; continue }
                        }
                        Add-AuthHistoryEntry $db $tu.id ([string]$tu.staffId) $tu.username $histAct $user.fullName "Success ($revoked session(s) revoked)" $reason
                        Add-AuditLog $db $user $histAct "user" $tu.id "$histAct for $($tu.username) (revoked $revoked sessions). Reason: $reason"
                        Write-DbRaw ($db | ConvertTo-Json -Depth 25)
                        Send-Json $Res 200 (ConvertTo-Json @{ ok=$true; accountStatus=(Get-UserAccountStatus $tu); passwordStatus=(Get-UserPasswordStatus $tu); revokedSessions=$revoked } -Depth 6)
                        continue
                    }

                    if ($Path -eq "/api/admin/auth-history" -and $Method -eq "GET") {
                        $fEmp = [string]$Req.QueryString["employeeId"]
                        $fAct = [string]$Req.QueryString["action"]
                        $hist = @($db.authHistory)
                        if ($fEmp) { $hist = @($hist | Where-Object { $_.employeeId -eq $fEmp }) }
                        if ($fAct) { $hist = @($hist | Where-Object { $_.action -eq $fAct }) }
                        Send-Json $Res 200 (ConvertTo-Json @{ count=$hist.Count; history=@($hist | Select-Object -First 300) } -Depth 8)
                        continue
                    }
                }

                Send-Json $Res 404 '{"error":"Unknown API route"}'
                continue
            }

            # --- Static File Serving (Cross-Platform Windows + Linux + /mobile PWA routes) ---
            $cleanPath = if ($Path -eq "/" -or [string]::IsNullOrWhiteSpace($Path)) { "index.html" }
                         elseif ($Path -eq "/mobile" -or $Path -eq "/mobile/") { "mobile/index.html" }
                         elseif ($Path -eq "/mobile/download" -or $Path -eq "/mobile/download/") { "mobile/download.html" }
                         else { $Path.TrimStart("/") }
            $sep = [System.IO.Path]::DirectorySeparatorChar
            $relPath = $cleanPath -replace "[/\\]", $sep
            $fullPath = [System.IO.Path]::GetFullPath((Join-Path $PublicDir $relPath))
            $publicRootFull = [System.IO.Path]::GetFullPath($PublicDir)

            if ($fullPath.StartsWith($publicRootFull, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path $fullPath -PathType Leaf)) {
                $ext = [System.IO.Path]::GetExtension($fullPath)
                $bytes = [System.IO.File]::ReadAllBytes($fullPath)
                Send-Response $Res 200 (Get-MimeType $ext) $bytes
            } else {
                Send-Json $Res 404 '{"error":"Not found"}'
            }
        }
        catch {
            $errMsg = @{ error = $_.Exception.Message } | ConvertTo-Json
            try { Send-Json $Res 500 $errMsg } catch {}
        }
    }
}
finally {
    $Listener.Stop()
    $Listener.Close()
}
