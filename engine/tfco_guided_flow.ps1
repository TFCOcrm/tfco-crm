# ============================================================================
# TFCO AI BOT — STATEFUL GUIDED CONVERSATION ENGINE (tfco_guided_flow.ps1)
# Implements @Khalid's Guided Conversation Design (Dec 25, 2026):
# - 5 Topics: SECP, Tax, Audit, IFRS, Other compliance
# - One short question at a time, skipping facts already stated or in CRM client profile
# - Back / Change topic / Talk to a person at any point
# - English + Urdu / Roman Urdu replies
# - Strictly Approved-only sources & zero invented deadlines/sections/rates
# - Mandatory reviewer handover for notices with deadlines, disputes, penalties, opinions
# - Next steps: Create a task, Hand over to a reviewer, Ask another question
# ============================================================================

function Get-DetectedLanguage([string]$text) {
    if ([string]::IsNullOrWhiteSpace($text)) { return "en" }
    if ($text -match '[\u0600-\u06FF]') { return "ur" }
    if ($text -imatch '\b(kya|kaise|kab|karna|karni|hai|hain|humne|hum|naya|naye|mila|mili|wapas|badlo|baat|batao|bataen|chahiye|zaroori|pata\s+nahi|samjha|dijiye|kijiye)\b') {
        return "roman-ur"
    }
    return "en"
}

function Get-TopicSpec([string]$topic) {
    switch ($topic) {
        "SECP" {
            return [PSCustomObject]@{
                topic     = "SECP"
                intent    = "Corporate Compliance"
                subTopics = @("Incorporation", "Annual filings", "Changes in officers or capital", "Beneficial ownership", "Notices")
                facts     = @(
                    [PSCustomObject]@{ key="companyType"; label="Company type"; subTopics=@("All"); q="What type of company is it? (e.g., Private Limited, SMC, Public Unlisted, Listed, Section 42, LLP)"; qUr="Yeh kis qisam ki company hai? (Private Limited, SMC, Public Unlisted, Listed, Section 42, ya LLP)"; options=@("Private Limited","Single Member Company (SMC)","Public Unlisted","Listed","Section 42","LLP") }
                    [PSCustomObject]@{ key="eventDate";   label="Event date";   subTopics=@("Changes in officers or capital","Beneficial ownership","Notices"); q="On what date did this change or notice occur?"; qUr="Yeh tabdeeli ya notice kis tareekh ko hua?"; options=@("Today","Yesterday","Don't know yet") }
                    [PSCustomObject]@{ key="paidUpCapital"; label="Paid-up capital"; subTopics=@("Annual filings","Changes in officers or capital"); q="What is the company's paid-up capital? (Needed to confirm filing thresholds and exemptions.)"; qUr="Company ka paid-up capital kitna hai? (Filing thresholds aur exemptions check karne ke liye zaroori hai.)"; options=@("Up to PKR 1M","PKR 1M - 10M","Above PKR 10M","Don't know yet") }
                    [PSCustomObject]@{ key="yearEnd";     label="Financial year-end"; subTopics=@("Annual filings"); q="What is the company's financial year-end?"; qUr="Company ka financial year-end kya hai?"; options=@("30 June","31 December","Other","Don't know yet") }
                )
            }
        }
        "Tax" {
            return [PSCustomObject]@{
                topic     = "Tax"
                intent    = "Tax Compliance"
                subTopics = @("Income tax return", "Withholding", "Advance tax", "Sales tax", "Notices")
                facts     = @(
                    [PSCustomObject]@{ key="noticeSectionAndDue"; label="Notice section & reply date"; subTopics=@("Notices"); q="Which section is it issued under, and what reply date does it show?"; qUr="Yeh notice kis section ke tehat aaya hai aur reply ki aakhri tareekh kya hai?"; options=@("Section 122","Section 161","Section 114","Don't know yet") }
                    [PSCustomObject]@{ key="taxpayerType"; label="Taxpayer type"; subTopics=@("Income tax return","Withholding","Advance tax","Sales tax"); q="What is the taxpayer type?"; qUr="Taxpayer ki qisam kya hai?"; options=@("Company","AOP","Individual / Sole Proprietor","NPO / Trust") }
                    [PSCustomObject]@{ key="taxYear";      label="Tax year";      subTopics=@("Income tax return","Advance tax"); q="Which tax year is this for?"; qUr="Yeh kis tax year ke liye hai?"; options=@("TY 2026","TY 2025","TY 2024","Don't know yet") }
                    [PSCustomObject]@{ key="province";     label="Province / Jurisdiction"; subTopics=@("Sales tax","Withholding"); q="Which province or jurisdiction applies? (Determines FBR vs PRA, SRB, KPRA, BRA, or ICT.)"; qUr="Kaunsa sooba ya jurisdiction laagu hoti hai? (FBR, PRA, SRB, KPRA, BRA ya ICT ke liye.)"; options=@("Federal / FBR (Goods)","Punjab (PRA)","Sindh (SRB)","KP (KPRA)","Balochistan (BRA)","ICT (Islamabad)") }
                    [PSCustomObject]@{ key="transactionType"; label="Type of transaction"; subTopics=@("Withholding","Sales tax"); q="What type of transaction is involved? (e.g., goods supply, services, salary, rent, imports)"; qUr="Transaction kis qisam ki hai? (e.g., goods, services, salary, rent, imports)"; options=@("Sale of Goods","Provision of Services","Salary / Payments","Imports / Exports","Don't know yet") }
                )
            }
        }
        "Audit" {
            return [PSCustomObject]@{
                topic     = "Audit"
                intent    = "Auditing Standards"
                subTopics = @("Planning", "Working papers", "Opinion", "Representation letter", "Management letter")
                facts     = @(
                    [PSCustomObject]@{ key="entityType"; label="Entity type"; subTopics=@("All"); q="What type of entity is being audited?"; qUr="Kis qisam ki entity ka audit ho raha hai?"; options=@("Private Limited","Public / Listed","NPO / Section 42","AOP / Partnership") }
                    [PSCustomObject]@{ key="period";     label="Audit period"; subTopics=@("All"); q="What financial period is covered by the audit?"; qUr="Audit kis financial period ka hai?"; options=@("FY 2026 (June)","FY 2025 (June)","CY 2025 (Dec)","Don't know yet") }
                    [PSCustomObject]@{ key="framework";  label="Reporting framework"; subTopics=@("Planning","Opinion","Working papers"); q="Which financial reporting framework applies?"; qUr="Kaunsa financial reporting framework laagu hai?"; options=@("Full IFRS","IFRS for SMEs","AFRS for SSEs","Don't know yet") }
                    [PSCustomObject]@{ key="auditStage"; label="Stage of the audit"; subTopics=@("Planning","Working papers","Management letter"); q="What stage is the audit currently in?"; qUr="Audit is waqt kis stage par hai?"; options=@("Planning","Fieldwork","Completion & Review","Reporting / Opinion") }
                )
            }
        }
        "IFRS" {
            return [PSCustomObject]@{
                topic     = "IFRS"
                intent    = "Accounting Standards"
                subTopics = @("Recognition", "Measurement", "Disclosure", "A specific standard")
                facts     = @(
                    [PSCustomObject]@{ key="framework";   label="Reporting framework"; subTopics=@("All"); q="Which reporting framework does the entity apply?"; qUr="Entity kaunsa reporting framework istemal karti hai?"; options=@("Full IFRS","IFRS for SMEs","AFRS for SSEs","Don't know yet") }
                    [PSCustomObject]@{ key="transaction"; label="Transaction / Standard"; subTopics=@("All"); q="Which standard or transaction is involved? (e.g., IFRS 16 leases, IFRS 15 revenue, IAS 12 deferred tax)"; qUr="Kaunsa standard ya transaction hai? (e.g., IFRS 16 leases, IFRS 15 revenue, IAS 12)"; options=@("IFRS 16 (Leases)","IFRS 15 (Revenue)","IFRS 9 (Financial Instruments)","IAS 12 (Income Taxes)","Other") }
                    [PSCustomObject]@{ key="period";      label="Reporting period"; subTopics=@("Recognition","Measurement","Disclosure"); q="What reporting period does this affect?"; qUr="Yeh kis reporting period ko mutasir karta hai?"; options=@("Current Year","Prior Period","Transition / First-time","Don't know yet") }
                    [PSCustomObject]@{ key="amounts";     label="Amounts"; subTopics=@("Recognition","Measurement","Disclosure"); q="What approximate amounts are involved? (Needed to assess materiality and disclosure thresholds.)"; qUr="Andazan kitni raqam shamil hai? (Materiality aur disclosure thresholds ke liye.)"; options=@("Material","Immaterial","Don't know yet") }
                )
            }
        }
        "Other compliance" {
            return [PSCustomObject]@{
                topic     = "Other compliance"
                intent    = "Procedure Request"
                subTopics = @("AML", "Not-for-profit", "Licences", "KSA (ZATCA, incorporation)")
                facts     = @(
                    [PSCustomObject]@{ key="country";   label="Country";   subTopics=@("All"); q="Which country does this apply to?"; qUr="Yeh kis mulk ke liye hai?"; options=@("Pakistan","Saudi Arabia (KSA)","UAE / Other") }
                    [PSCustomObject]@{ key="sector";    label="Sector";    subTopics=@("All"); q="What sector or activity is the client in?"; qUr="Client kis sector ya karobar mein hai?"; options=@("Services","Trading / Manufacturing","NPO / Charity","Financial / DNFBP","Other") }
                    [PSCustomObject]@{ key="regulator"; label="Regulator"; subTopics=@("All"); q="Which regulator is involved? (e.g., SECP, PCP, FMU, ZATCA, SBP)"; qUr="Kaunsa regulator shamil hai? (SECP, PCP, FMU, ZATCA, SBP)"; options=@("SECP","PCP / Charity Commission","FMU / AML","ZATCA (KSA)","Other / Not sure") }
                )
            }
        }
        default { return $null }
    }
}

function Detect-AllTopicsFromText([string]$msg) {
    $m = ([string]$msg).Trim().ToLowerInvariant()
    $found = New-Object System.Collections.ArrayList
    if ($m -eq 'secp' -or $m -match '\b(secp|director|appointed|resigned|form\s*9|form\s*29|form\s*a|form\s*19|form\s*24|form\s*45|agm|beneficial\s+ownership|ubo|companies\s+act|incorporation|company\s+formation|share\s+capital|allotment|registered\s+office|llp|officer)\b') { [void]$found.Add("SECP") }
    if ($m -eq 'tax' -or $m -match '\b(fbr|iris|ntn|strn|sales\s+tax|income\s+tax|withholding|advance\s+tax|section\s*122|section\s*161|section\s*165|pra|srb|kpra|bra|ict\s+services|tax\s+return|tax\s+notice)\b') { [void]$found.Add("Tax") }
    if ($m -eq 'audit' -or $m -match '\b(audit|isa\s*\d+|isqm|working\s+papers|audit\s+opinion|representation\s+letter|management\s+letter|statutory\s+audit|assurance)\b') { [void]$found.Add("Audit") }
    if ($m -eq 'ifrs' -or $m -match '\b(ifrs|ias\s*\d+|afrs|leases|revenue\s+recognition|recognition|measurement|disclosure|accounting\s+standard|financial\s+reporting)\b') { [void]$found.Add("IFRS") }
    if ($m -eq 'other compliance' -or $m -eq 'other' -or $m -match '\b(aml|cft|fmu|not-for-profit|npo|charity|pcp|licence|license|ksa|zatca|saudi)\b') { [void]$found.Add("Other compliance") }
    return @($found)
}

function Detect-TopicFromText([string]$msg) {
    $all = @(Detect-AllTopicsFromText $msg)
    if ($all.Count -gt 0) { return [string]$all[0] }
    return ""
}

function Detect-SubTopicFromText([string]$topic, [string]$msg) {
    $m = ([string]$msg).Trim().ToLowerInvariant()
    switch ($topic) {
        "SECP" {
            if ($m -match '\b(incorporat|formation|new\s+company|register\s+a\s+company)\b') { return "Incorporation" }
            if ($m -match '\b(annual|form\s*a|agm|financial\s+statement\s+filing)\b') { return "Annual filings" }
            if ($m -match '\b(director|officer|ceo|chief\s+executive|appointed|resigned|removed|form\s*9|form\s*29|capital|allotment|share|change)\b') { return "Changes in officers or capital" }
            if ($m -match '\b(beneficial|ubo|form\s*45)\b') { return "Beneficial ownership" }
            if ($m -match '\b(notice|show\s+cause|penalty|order|default)\b') { return "Notices" }
        }
        "Tax" {
            if ($m -match '\b(notice|show\s+cause|section\s*122|section\s*161|order|penalty|audit\s+notice)\b') { return "Notices" }
            if ($m -match '\b(sales\s+tax|strn|pra|srb|kpra|bra|ict)\b') { return "Sales tax" }
            if ($m -match '\b(withholding|wht|section\s*165|deduction)\b') { return "Withholding" }
            if ($m -match '\b(advance\s+tax|section\s*147)\b') { return "Advance tax" }
            if ($m -match '\b(income\s+tax|ntn|return|section\s*114)\b') { return "Income tax return" }
        }
        "Audit" {
            if ($m -match '\b(planning|plan|materiality|risk\s+assessment)\b') { return "Planning" }
            if ($m -match '\b(working\s+paper|documentation|evidence)\b') { return "Working papers" }
            if ($m -match '\b(opinion|report|modified|qualified|unqualified|emphasis)\b') { return "Opinion" }
            if ($m -match '\b(representation\s+letter|rep\s+letter|isa\s*580)\b') { return "Representation letter" }
            if ($m -match '\b(management\s+letter|internal\s+control|isa\s*265)\b') { return "Management letter" }
        }
        "IFRS" {
            if ($m -match '\b(ifrs\s*\d+|ias\s*\d+|specific\s+standard)\b') { return "A specific standard" }
            if ($m -match '\b(recogni)\b') { return "Recognition" }
            if ($m -match '\b(measur|fair\s+value|amortis|depreciat)\b') { return "Measurement" }
            if ($m -match '\b(disclos|note|presentation)\b') { return "Disclosure" }
        }
        "Other compliance" {
            if ($m -match '\b(aml|cft|fmu|money\s+laundering)\b') { return "AML" }
            if ($m -match '\b(npo|not-for-profit|charity|pcp|trust|ngo)\b') { return "Not-for-profit" }
            if ($m -match '\b(licen)\b') { return "Licences" }
            if ($m -match '\b(ksa|zatca|saudi)\b') { return "KSA (ZATCA, incorporation)" }
        }
    }
    return ""
}

function Extract-FactsFromMessage([string]$topic, [string]$msg, [hashtable]$facts) {
    $m = ([string]$msg).Trim()
    $ml = $m.ToLowerInvariant()
    if ($topic -eq "SECP") {
        if (-not $facts.ContainsKey("companyType")) {
            if ($ml -match '\b(private\s+limited|private\s+company|pvt)\b') { $facts["companyType"] = "Private Limited" }
            elseif ($ml -match '\b(single\s+member|smc)\b') { $facts["companyType"] = "Single Member Company (SMC)" }
            elseif ($ml -match '\b(listed)\b') { $facts["companyType"] = "Listed" }
            elseif ($ml -match '\b(public\s+unlisted|public\s+company)\b') { $facts["companyType"] = "Public Unlisted" }
            elseif ($ml -match '\b(section\s*42)\b') { $facts["companyType"] = "Section 42" }
            elseif ($ml -match '\b(llp|limited\s+liability\s+partnership)\b') { $facts["companyType"] = "LLP" }
        }
        if (-not $facts.ContainsKey("eventDetail")) {
            if ($ml -match '\b(new\s+director|appointed\s+.*director|director\s+appoint)\b') { $facts["eventDetail"] = "Director appointment" }
            elseif ($ml -match '\b(resign|removed)\b.*director|director.*\b(resign|removed)\b') { $facts["eventDetail"] = "Director resignation/removal" }
            elseif ($ml -match '\b(allotment|share\s+capital|increase\s+.*capital)\b') { $facts["eventDetail"] = "Share capital / allotment change" }
        }
        if (-not $facts.ContainsKey("eventDate")) {
            if ($m -match '\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{2,4})\b') {
                $facts["eventDate"] = $Matches[1]
            } elseif ($ml -match '\byesterday\b') { $facts["eventDate"] = (Get-Date).AddDays(-1).ToString('yyyy-MM-dd') }
            elseif ($ml -match '\btoday\b') { $facts["eventDate"] = (Get-Date).ToString('yyyy-MM-dd') }
        }
    }
    if ($topic -eq "Tax") {
        if (-not $facts.ContainsKey("province")) {
            if ($ml -match '\b(punjab|pra|lahore)\b') { $facts["province"] = "Punjab (PRA)" }
            elseif ($ml -match '\b(sindh|srb|karachi)\b') { $facts["province"] = "Sindh (SRB)" }
            elseif ($ml -match '\b(kpra|kpk|khyber|peshawar)\b') { $facts["province"] = "KP (KPRA)" }
            elseif ($ml -match '\b(balochistan|bra|quetta)\b') { $facts["province"] = "Balochistan (BRA)" }
            elseif ($ml -match '\b(ict|islamabad)\b') { $facts["province"] = "ICT (Islamabad)" }
            elseif ($ml -match '\b(federal|fbr)\b' -and $ml -notmatch 'notice') { $facts["province"] = "Federal / FBR" }
        }
        if (-not $facts.ContainsKey("taxpayerType")) {
            if ($ml -match '\b(company|pvt|limited)\b') { $facts["taxpayerType"] = "Company" }
            elseif ($ml -match '\b(aop|partnership)\b') { $facts["taxpayerType"] = "AOP" }
            elseif ($ml -match '\b(individual|sole\s+proprietor|salaried)\b') { $facts["taxpayerType"] = "Individual" }
            elseif ($ml -match '\b(npo|ngo|trust|charity)\b') { $facts["taxpayerType"] = "NPO / Trust" }
        }
        if (-not $facts.ContainsKey("taxYear")) {
            if ($m -match '\b(TY\s*20\d{2}|20\d{2})\b') { $facts["taxYear"] = $Matches[1] }
        }
    }
    if ($topic -eq "IFRS") {
        if (-not $facts.ContainsKey("transaction")) {
            if ($m -match '\b((?:IFRS|IAS)\s*\d+)\b') { $facts["transaction"] = $Matches[1].ToUpperInvariant() }
        }
    }
    if ($topic -eq "Other compliance") {
        if (-not $facts.ContainsKey("country")) {
            if ($ml -match '\b(ksa|saudi|zatca)\b') { $facts["country"] = "Saudi Arabia (KSA)" }
            elseif ($ml -match '\b(pakistan)\b') { $facts["country"] = "Pakistan" }
        }
    }
}

function Merge-ClientProfileFacts([string]$topic, $clientCtx, [hashtable]$facts) {
    if ($null -eq $clientCtx) { return }
    if ($clientCtx.legalStructure -and $clientCtx.legalStructure -ne 'Unknown') {
        if ($topic -eq "SECP" -and -not $facts.ContainsKey("companyType")) { $facts["companyType"] = $clientCtx.legalStructure }
        if ($topic -eq "Audit" -and -not $facts.ContainsKey("entityType")) { $facts["entityType"] = $clientCtx.legalStructure }
        if ($topic -eq "Tax" -and -not $facts.ContainsKey("taxpayerType")) { $facts["taxpayerType"] = $clientCtx.legalStructure }
    }
    if ($clientCtx.jurisdiction -and $clientCtx.jurisdiction -ne 'Unknown') {
        if ($topic -eq "Tax" -and -not $facts.ContainsKey("province")) { $facts["province"] = $clientCtx.jurisdiction }
    }
    if ($clientCtx.yearEnd -and -not [string]::IsNullOrWhiteSpace($clientCtx.yearEnd)) {
        if ($topic -eq "SECP" -and -not $facts.ContainsKey("yearEnd")) { $facts["yearEnd"] = $clientCtx.yearEnd }
    }
    if ($clientCtx.paidUpCapital -and -not [string]::IsNullOrWhiteSpace($clientCtx.paidUpCapital)) {
        if ($topic -eq "SECP" -and -not $facts.ContainsKey("paidUpCapital")) { $facts["paidUpCapital"] = $clientCtx.paidUpCapital }
    }
}

function Get-NextMissingFact($spec, [string]$subTopic, [hashtable]$facts) {
    foreach ($f in @($spec.facts)) {
        $applies = ($f.subTopics -contains "All") -or ($f.subTopics -contains $subTopic)
        if (-not $applies) { continue }
        if (-not $facts.ContainsKey($f.key) -or [string]::IsNullOrWhiteSpace([string]$facts[$f.key])) {
            return $f
        }
    }
    return $null
}

function Invoke-GuidedTfcoFlow([string]$rawMessage, $convStateIn, [string]$clientId, $clientCtx, $db, $user) {
    $asAt = (Get-Date).ToString('yyyy-MM-dd')
    $msg = ([string]$rawMessage).Trim()
    $ml  = $msg.ToLowerInvariant()
    $lang = Get-DetectedLanguage $msg

    # Parse incoming conversation state (held in code, never solely in prompt!)
    $topic = ""; $subTopic = ""; $awaitingFact = ""; $stage = "idle"
    $facts = @{}
    $historySteps = New-Object System.Collections.ArrayList
    if ($null -ne $convStateIn) {
        if ($convStateIn.topic)        { $topic = [string]$convStateIn.topic }
        if ($convStateIn.subTopic)     { $subTopic = [string]$convStateIn.subTopic }
        if ($convStateIn.awaitingFact) { $awaitingFact = [string]$convStateIn.awaitingFact }
        if ($convStateIn.stage)        { $stage = [string]$convStateIn.stage }
        if ($convStateIn.facts) {
            foreach ($p in $convStateIn.facts.PSObject.Properties) {
                $facts[$p.Name] = [string]$p.Value
            }
        }
        if ($convStateIn.steps) {
            foreach ($s in @($convStateIn.steps)) { [void]$historySteps.Add([string]$s) }
        }
    }

    $mainMenuBtns = @("SECP", "Tax", "Audit", "IFRS", "Other compliance")

    # 1. Global navigation commands: Talk to a person / Change topic / Back
    if ($ml -match '\b(talk\s+to\s+a\s+person|hand\s*over|human|speak\s+to\s+(a\s+)?(reviewer|partner|manager|person)|kisi\s+se\s+baat)\b') {
        $txt = if ($lang -eq "roman-ur") {
            "Bilkul — main is maamle ko TFCO ke reviewer/manager ke hawale karne ke liye tayar hoon. Neeche 'Hand over to a reviewer' par click karein ya apna sawaal aur client detail share karein."
        } else {
            "I can hand this over to a TFCO reviewer right away. Click 'Hand over to a reviewer' below to log a review task with the facts collected so far."
        }
        return [PSCustomObject]@{
            handled = $true; needsAnswer = $false; handoverRequired = $true;
            convState = [PSCustomObject]@{ stage="handover"; topic=$topic; subTopic=$subTopic; awaitingFact=""; facts=$facts; steps=@($historySteps) }
            intent = if ($topic) { (Get-TopicSpec $topic).intent } else { "General Conversation" }
            sourceType = "Reviewer Handover"; topicIdentified = if ($topic) { "$topic — Reviewer Handover" } else { "Reviewer Handover" }
            shortAnswer = $txt; quickOptions = @(); nextStepActions = @("Hand over to a reviewer","Create a task","Change topic")
        }
    }

    if ($ml -match '^(change\s+topic|topic\s+badlo|start\s+over|main\s+menu|menu|ask\s+another\s+question)$') {
        $txt = if ($lang -eq "roman-ur") {
            "Theek hai — main aap ki kis cheez mein madad kar sakta hoon? Neeche se topic chunein ya apna sawaal likhein."
        } else {
            "Sure — what can I help with? Pick a topic below or type your question."
        }
        return [PSCustomObject]@{
            handled = $true; needsAnswer = $false; handoverRequired = $false;
            convState = [PSCustomObject]@{ stage="menu"; topic=""; subTopic=""; awaitingFact=""; facts=@{}; steps=@() }
            intent = "General Conversation"; sourceType = "TFCO Assistant"; topicIdentified = "Choose a Topic"
            shortAnswer = $txt; quickOptions = $mainMenuBtns; nextStepActions = @()
        }
    }

    if ($ml -match '^(back|wapas|go\s+back|previous)$') {
        if ($awaitingFact -and $historySteps.Count -gt 0) {
            $prevKey = $historySteps[$historySteps.Count - 1]
            $historySteps.RemoveAt($historySteps.Count - 1)
            $facts.Remove($prevKey)
            $awaitingFact = ""
        } elseif ($subTopic) {
            $subTopic = ""; $awaitingFact = ""
        } else {
            $topic = ""; $subTopic = ""; $awaitingFact = ""; $facts = @{}
        }
    }

    # 2. If greeting only (no active topic) -> Greet + 5 Topic Buttons
    if ([string]::IsNullOrWhiteSpace($topic) -and $ml -match '^(hi|hello|hey|salam|assalam|assalam[\s-]o[\s-]alaikum|good\s+(morning|afternoon|evening)|thanks|thank\s+you|how\s+are\s+you)[\s!,\.]*$') {
        $txt = if ($ml -match 'thank') {
            if ($lang -eq "roman-ur") { "Khush aamdeed, $($user.fullName)! Koi aur madad chahiye ho to topic chunein ya sawaal likhein." }
            else { "You're welcome, $($user.fullName). Let me know if you need anything else — pick a topic below or type your question." }
        } else {
            if ($lang -eq "roman-ur") { "Assalam-o-Alaikum $($user.fullName), main TFCO Assistant hoon. Main aap ki kis maamle mein madad kar sakta hoon: SECP, Tax, Audit, IFRS ya Other compliance?" }
            else { "Hello $($user.fullName), I'm the TFCO Assistant. What can I help with: SECP, Tax, Audit, IFRS, or Other compliance?" }
        }
        return [PSCustomObject]@{
            handled = $true; needsAnswer = $false; handoverRequired = $false;
            convState = [PSCustomObject]@{ stage="menu"; topic=""; subTopic=""; awaitingFact=""; facts=@{}; steps=@() }
            intent = "General Conversation"; sourceType = "TFCO Assistant"; topicIdentified = "TFCO Assistant"
            shortAnswer = $txt; quickOptions = $mainMenuBtns; nextStepActions = @()
        }
    }

    # 3. Record answer if we were awaiting a specific fact
    if (-not [string]::IsNullOrWhiteSpace($topic) -and -not [string]::IsNullOrWhiteSpace($awaitingFact) -and $ml -notmatch '^(back|wapas|go\s+back|previous)$') {
        if ($ml -match '\b(don.?t\s+know|not\s+sure|unknown|skip|pata\s+nahi|nahi\s+pata)\b') {
            $facts[$awaitingFact] = "Not confirmed"
        } else {
            $facts[$awaitingFact] = $msg
        }
        [void]$historySteps.Add($awaitingFact)
        $awaitingFact = ""
    }

    # 4. Detect topic if not yet set — if message covers TWO+ topics, ask which to take first!
    if ([string]::IsNullOrWhiteSpace($topic)) {
        $allTopics = @(Detect-AllTopicsFromText $msg)
        if ($allTopics.Count -gt 1) {
            $tList = ($allTopics -join " or ")
            $txt = if ($lang -eq "roman-ur") {
                "Aap ke sawaal mein ek se zyada topics hain ($tList). Pehle kaunsa topic dekhein?"
            } else {
                "Your question covers more than one topic ($tList). Which one should we take first?"
            }
            return [PSCustomObject]@{
                handled = $true; needsAnswer = $false; handoverRequired = $false;
                convState = [PSCustomObject]@{ stage="menu"; topic=""; subTopic=""; awaitingFact=""; facts=@{}; steps=@() }
                intent = "General Conversation"; sourceType = "TFCO Assistant"; topicIdentified = "Choose First Topic"
                shortAnswer = $txt; quickOptions = $allTopics; nextStepActions = @()
            }
        }
        if ($allTopics.Count -eq 1) { $topic = [string]$allTopics[0] }
    }
    if ([string]::IsNullOrWhiteSpace($topic)) {
        # Not a guided topic yet — let standard search / RAG handle CRM Help or client search, or ask to clarify
        return [PSCustomObject]@{ handled = $false; needsAnswer = $false; convState = [PSCustomObject]@{ stage="idle"; topic=""; subTopic=""; awaitingFact=""; facts=@{}; steps=@() } }
    }

    $spec = Get-TopicSpec $topic
    # Merge any facts from selected CRM client profile (never ask those again!)
    Merge-ClientProfileFacts $topic $clientCtx $facts
    # Extract any facts already mentioned in the user's message (skip those!)
    Extract-FactsFromMessage $topic $msg $facts

    # 5. Detect or ask Sub-topic
    if ([string]::IsNullOrWhiteSpace($subTopic)) {
        $detSub = Detect-SubTopicFromText $topic $msg
        if (-not [string]::IsNullOrWhiteSpace($detSub)) {
            $subTopic = $detSub
        } else {
            # Check exact match against subTopics list
            foreach ($st in $spec.subTopics) {
                if ($ml -eq $st.ToLowerInvariant()) { $subTopic = $st; break }
            }
        }
    }

    if ([string]::IsNullOrWhiteSpace($subTopic)) {
        $subList = ($spec.subTopics -join ", ")
        $txt = if ($lang -eq "roman-ur") {
            "Theek hai ($topic). Is mein se kaunsa maamla hai: $subList?"
        } else {
            "Sure. Under $topic, is this about: $subList?"
        }
        return [PSCustomObject]@{
            handled = $true; needsAnswer = $false; handoverRequired = $false;
            convState = [PSCustomObject]@{ stage="subtopic"; topic=$topic; subTopic=""; awaitingFact=""; facts=$facts; steps=@($historySteps) }
            intent = $spec.intent; sourceType = "TFCO Assistant"; topicIdentified = $topic
            shortAnswer = $txt; quickOptions = $spec.subTopics; nextStepActions = @()
        }
    }

    # 6. Check if mandatory handover applies (notices with deadline, disputes, penalties, audit opinions to be signed)
    $needsHandover = ($subTopic -eq "Notices") -or ($subTopic -eq "Opinion") -or ($ml -match '\b(penalty|dispute|appeal|show\s+cause|sign\s+opinion)\b')

    # 7. Ask ONE missing fact at a time (max 3 questions!)
    $nextFact = Get-NextMissingFact $spec $subTopic $facts
    if ($null -ne $nextFact -and $historySteps.Count -lt 3) {
        $qText = if ($lang -eq "roman-ur") { $nextFact.qUr } else { $nextFact.q }
        $prefix = ""
        if ($subTopic -eq "Notices" -and $historySteps.Count -eq 0) {
            $prefix = if ($lang -eq "roman-ur") { "Pehle is notice ko dekhte hain, kyunki notices par reply ki tareekh hoti hai. " }
                      else { "Let's deal with this first, as notices carry reply dates. " }
        } elseif ($facts.ContainsKey("eventDetail") -and $nextFact.key -eq "eventDate") {
            $qText = if ($lang -eq "roman-ur") { "Theek hai ($($facts['eventDetail'])). Yeh kis tareekh ko hua?" }
                     else { "Got it. On what date was the $($facts['eventDetail'].ToLowerInvariant())?" }
        } else {
            $prefix = if ($lang -eq "roman-ur") { "Theek hai ($topic — $subTopic). " } else { "Got it ($topic — $subTopic). " }
        }
        return [PSCustomObject]@{
            handled = $true; needsAnswer = $false; handoverRequired = $needsHandover;
            convState = [PSCustomObject]@{ stage="facts"; topic=$topic; subTopic=$subTopic; awaitingFact=$nextFact.key; facts=$facts; steps=@($historySteps) }
            intent = $spec.intent; sourceType = "TFCO Assistant"; topicIdentified = "$topic — $subTopic"
            shortAnswer = "$prefix$qText"
            quickOptions = @($nextFact.options)
            nextStepActions = @()
        }
    }

    # 8. All needed facts collected -> return signal to produce the final grounded answer!
    $factParts = New-Object System.Collections.ArrayList
    foreach ($k in $facts.Keys) {
        if (-not [string]::IsNullOrWhiteSpace([string]$facts[$k])) {
            [void]$factParts.Add("${k}: $($facts[$k])")
        }
    }
    $factsLine = if ($factParts.Count -gt 0) { "Facts: $topic -> $subTopic | " + ($factParts -join " | ") } else { "Facts: $topic -> $subTopic" }
    $unknowns = @($facts.Keys | Where-Object { $facts[$_] -eq "Not confirmed" })

    return [PSCustomObject]@{
        handled          = $true
        needsAnswer      = $true
        handoverRequired = $needsHandover
        topic            = $topic
        subTopic         = $subTopic
        intent           = $spec.intent
        language         = $lang
        factsLine        = $factsLine
        facts            = $facts
        unknownFacts     = $unknowns
        convState        = [PSCustomObject]@{ stage="answered"; topic=$topic; subTopic=$subTopic; awaitingFact=""; facts=$facts; steps=@($historySteps) }
        nextStepActions  = @("Create a task", "Hand over to a reviewer", "Ask another question")
    }
}
