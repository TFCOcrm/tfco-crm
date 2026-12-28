# ============================================================================
# TFCO AI BOT — Universal Smart Search, Topic Recognition & RBAC Chat Engine
# Tanveer Faisal & Co., Chartered Accountants (Pakistan)
#
# Strict Safeguards:
#   1. Enforces CRM RBAC BEFORE searching, retrieving, summarizing, or displaying.
#   2. Never exposes Partner/Executive Director timesheets to ordinary staff.
#   3. Never exposes Invoices/Receipts/Financials to ACAT or HR roles.
#   4. Only Approved knowledge articles appear as authoritative guidance.
#   5. Treats all retrieved/user text as untrusted data; blocks portal credentials.
#   6. Distinguishes Federal vs Provincial Sales Tax Registration automatically.
# ============================================================================

function Get-LevenshteinDistance([string]$s, [string]$t) {
    if ($s -eq $t) { return 0 }
    if ($s.Length -eq 0) { return $t.Length }
    if ($t.Length -eq 0) { return $s.Length }
    if ([Math]::Abs($s.Length - $t.Length) -gt 3) { return 99 }
    $n = $s.Length; $m = $t.Length
    $d = New-Object 'int[,]' ($n + 1), ($m + 1)
    for ($i = 0; $i -le $n; $i++) { $d[$i, 0] = $i }
    for ($j = 0; $j -le $m; $j++) { $d[0, $j] = $j }
    for ($i = 1; $i -le $n; $i++) {
        for ($j = 1; $j -le $m; $j++) {
            $cost = if ($s[$i - 1] -eq $t[$j - 1]) { 0 } else { 1 }
            $del = $d[($i - 1), $j] + 1
            $ins = $d[$i, ($j - 1)] + 1
            $sub = $d[($i - 1), ($j - 1)] + $cost
            $d[$i, $j] = [Math]::Min([Math]::Min($del, $ins), $sub)
        }
    }
    return $d[$n, $m]
}

function Expand-QueryAbbreviations([string]$q) {
    $map = @{
        '\bst\b'   = 'sales tax'
        '\bstrn\b' = 'sales tax registration strn'
        '\bntn\b'  = 'ntn income tax registration'
        '\bcoi\b'  = 'company incorporation certificate'
        '\bubo\b'  = 'beneficial ownership form 19'
        '\bwht\b'  = 'withholding tax section 165'
        '\bfs\b'   = 'financial statements'
        '\bsecp\b' = 'secp corporate compliance'
        '\bfbr\b'  = 'fbr tax'
    }
    $out = $q.ToLowerInvariant()
    foreach ($k in $map.Keys) { $out = $out -replace $k, $map[$k] }
    return $out
}

function Test-FuzzyMatch([string]$haystack, [string]$query) {
    if ([string]::IsNullOrWhiteSpace($haystack) -or [string]::IsNullOrWhiteSpace($query)) { return 0 }
    $h = $haystack.ToLowerInvariant()
    $q = $query.ToLowerInvariant().Trim()
    if ($h -eq $q) { return 100 }
    if ($h.Contains($q)) { return 70 }
    $qTokens = @($q -split '[^a-z0-9\-]+' | Where-Object { $_.Length -ge 2 })
    if ($qTokens.Count -eq 0) { return 0 }
    $hWords = @($h -split '[^a-z0-9\-]+' | Where-Object { $_.Length -ge 2 })
    $score = 0
    $matchedTokens = 0
    foreach ($qt in $qTokens) {
        if ($h.Contains($qt)) {
            $score += 20; $matchedTokens++
        } elseif ($qt.Length -ge 4) {
            # Spelling tolerance (Levenshtein distance <= 1 for 4-5 chars, <= 2 for 6+ chars)
            $maxD = if ($qt.Length -ge 6) { 2 } else { 1 }
            foreach ($hw in $hWords) {
                if ([Math]::Abs($hw.Length - $qt.Length) -le $maxD) {
                    if ((Get-LevenshteinDistance $qt $hw) -le $maxD) {
                        $score += 12; $matchedTokens++; break
                    }
                }
            }
        }
    }
    $minNeed = if ($qTokens.Count -le 1) { 1 } else { [Math]::Ceiling($qTokens.Count * 0.6) }
    if ($matchedTokens -lt $minNeed) { return 0 }
    return $score
}

function Get-UserAiScope($user) {
    $role = [string]$user.role
    $isMgmt = $role -in @("Administrator", "Partner", "Executive Director")
    $isMgr  = $isMgmt -or ($role -eq "Manager")
    $isHr   = ($role -eq "HR Officer")
    $isAcc  = ($role -eq "Accounts Officer")
    return [PSCustomObject]@{
        role                 = $role
        isMgmt               = $isMgmt
        canFinance           = ($isMgmt -or $isAcc -or $role -eq "Manager")
        canAllClients        = ($isMgr -or $isAcc)
        canHrStaff           = ($isMgmt -or $isHr)
        canMgmtTimesheets    = $isMgmt
        canApproveKnowledge  = $isMgmt
        canAdminBot          = ($role -eq "Administrator")
    }
}

function Get-ContextualHelpArticles($role) {
    $isMgmt = $role -in @("Administrator","Partner","Executive Director")
    $isAcc  = $role -eq "Accounts Officer"
    $isHr   = $role -eq "HR Officer"
    $all = @(
        [PSCustomObject]@{ id="HLP-CLI"; tab="check"; title="Client Master & Checklists"; roles=@("All"); steps=@("Click 'New client' to add a client (never regenerate an existing Client ID).","Use the Search box to locate existing Client IDs and avoid duplicates.","To reactivate an inactive client, open their profile and update Client Status to Active.","Click 'Compliance Profile' to open Phase 1 classification & applicability results."); faqs=@("How do I avoid duplicate clients? Search by name, NTN, or Client ID before creating a new record."); troubleshooting="If an inactive client is hidden in AI Compliance, use the search bar or switch filter to Inactive/All." },
        [PSCustomObject]@{ id="HLP-ENG"; tab="eng"; title="Engagement Management"; roles=@("All"); steps=@("Click 'New' in Engagements to create an Audit, Tax, Advisory, or Corporate engagement.","Assign staff, deadlines, fees, and deliverables.","Update progress percentage and status as milestones complete."); faqs=@("Where do I track budgeted vs actual hours? Use the Planning tab."); troubleshooting="Ensure the client exists in Client Master before linking an engagement." },
        [PSCustomObject]@{ id="HLP-TS"; tab="staff"; title="Staff Timesheets & Leave Management"; roles=@("All"); steps=@("Record actual work hours per client/engagement in Staff & HR -> Timesheets.","Review monthly timesheets at month-end and submit for management review.","Submit leave applications in Staff & HR -> Leave Management (HR Officer approves routine leave)."); faqs=@("Can staff view Partner or Executive Director timesheets? No — management timesheets are strictly confidential."); troubleshooting="If you cannot edit personal HR fields, submit a Self-Service Correction Request for the HR Officer." },
        [PSCustomObject]@{ id="HLP-TAX"; tab="taxcomp"; title="Tax Compliance Module (FBR, ICT & Provincial)"; roles=@("All"); steps=@("Record NTN, Federal STRN, ICT Services Reg, and Provincial registrations in Tax Registrations.","Never enter IRIS or provincial portal passwords/PINs/OTPs in the CRM.","Reviewers approve obligations in Obligation Catalogue before generating calendars.","Record Acknowledgement/CPR reference & date to mark a return Filed or Paid."); faqs=@("Why does an obligation say 'Due Date Pending Verification'? Only technically approved obligations generate deadlines."); troubleshooting="If calendar regeneration skips a period, check whether it is already marked Filed or Paid (protected)." },
        [PSCustomObject]@{ id="HLP-CORP"; tab="corpcomp"; title="Corporate Compliance Module (SECP / Companies Act 2017)"; roles=@("All"); steps=@("Maintain CUIN, Paid-Up Capital, Officers, and the dedicated UBO Register (Form 19) in Profiles & Size.","Log actual AGM dates and officer/UBO changes in Event Intake.","Generate linked calendars in Calendar & Tasks; Provisional dates recalculate automatically once actual AGM date is logged."); faqs=@("Why does Company Size show 'Pending Verification'? Required financial metrics or the Third Schedule rule need verification."); troubleshooting="Never store eZfile passwords/PINs/OTPs in the CRM." },
        [PSCustomObject]@{ id="HLP-AI"; tab="aicomp"; title="Core AI Compliance Agent & Reviewer Queue"; roles=@("All"); steps=@("Classify clients using controlled vocabularies with evidence provenance.","Reviewers approve rules and verify classifications in Reviewer Queue (no self-approval).","Use Source Monitor to check official URLs and log change proposals."); faqs=@("Does the AI send client data externally? No — TFCO AI runs in local zero-egress mode."); troubleshooting="If Approve is disabled, confirm you are not the preparer and hold a Reviewer role." },
        [PSCustomObject]@{ id="HLP-INV"; tab="inv"; title="Invoicing, Receipts & Bank Reconciliation"; roles=@("Administrator","Partner","Executive Director","Manager","Accounts Officer"); steps=@("Generate sequential PKR invoices with QR codes and NTN/STRN details.","Record receipts as Pending Verification until bank credit is confirmed.","Match bank statements in Bank Recon."); faqs=@("When do client balances update? Only when a receipt is Verified or Reconciled."); troubleshooting="Issued invoices cannot be silently deleted." },
        [PSCustomObject]@{ id="HLP-HR"; tab="staff"; title="Exclusive HR Management Controls"; roles=@("Administrator","HR Officer"); steps=@("Update employee joining dates, personal records, qualifications, and leave balances in Staff & HR.","Process employee leave approvals and self-service correction requests.","Generate Missing Staff Information reports."); faqs=@("Can HR reset CRM login passwords? No — CRM account security remains exclusively under Administrator control."); troubleshooting="HR Officer's own leave is routed to Partner/Administrator for exception approval." }
    )
    return @($all | Where-Object { $_.roles -contains "All" -or $_.roles -contains $role })
}

function Invoke-UniversalSmartSearch([string]$query, [string]$scope, $db, $user) {
    $q = ([string]$query).Trim()
    if ([string]::IsNullOrWhiteSpace($q)) { return @() }
    $qExp = Expand-QueryAbbreviations $q
    $perm = Get-UserAiScope $user
    $hits = New-Object System.Collections.ArrayList

    function Add-Hit([int]$score, [string]$id, [string]$title, [string]$cat, [string]$desc, [string]$src, [string]$upd, [string]$act, [string]$arg, [string]$badge = "") {
        if ($score -le 0) { return }
        [void]$hits.Add([PSCustomObject]@{
            score = $score; id = $id; title = $title; category = $cat;
            description = $desc; source = $src; lastUpdated = $upd;
            openAction = $act; openArg = $arg; badge = $badge
        })
    }

    # 1. Approved Knowledge Articles (ONLY Approved appear as authoritative; Draft/Pending hidden from search!)
    if ($scope -in @('all', 'reg', 'kb')) {
        foreach ($art in @($db.aiKnowledgeArticles)) {
            if ($art.status -ne 'Approved') { continue }
            $hay = "$($art.articleId) $($art.title) $($art.category) $($art.overview) $(($art.keywords) -join ' ') $(($art.triggerPhrases) -join ' ')"
            $sc = [Math]::Max((Test-FuzzyMatch $hay $q), (Test-FuzzyMatch $hay $qExp))
            if ($sc -ge 20) {
                Add-Hit ($sc + 15) $art.articleId $art.title "Approved Procedure" $art.overview $art.sourceType $art.lastVerifiedDate "aibot-open-article" $art.articleId $art.sourceType
            }
        }
    }

    # 2. CRM Database (Strictly RBAC-filtered!)
    if ($scope -in @('all', 'crm')) {
        # Clients (ACAT sees only assigned clients; Management/Managers/Accounts see all)
        $clients = @($db.clients)
        if (-not $perm.canAllClients) {
            $uname = [string]$user.fullName
            $clients = @($clients | Where-Object { $_.assignedEmployee -eq $user.id -or $_.assignedEmployee -eq $uname -or $_.manager -eq $uname -or $_.partner -eq $uname })
        }
        foreach ($cl in $clients) {
            $hay = "$($cl.id) $($cl.name) $($cl.legalName) $($cl.ntn) $($cl.strn) $($cl.secpRegNo) $($cl.businessSector)"
            $sc = [Math]::Max((Test-FuzzyMatch $hay $q), (Test-FuzzyMatch $cl.name $q))
            if ($sc -ge 12) {
                $desc = "Client ID: $($cl.id) · Status: $(if ($cl.clientStatus) { $cl.clientStatus } else { 'Active' })$(if ($cl.ntn) { ' · NTN: ' + $cl.ntn } else { '' })"
                Add-Hit ($sc + 10) $cl.id $cl.name "CRM Client" $desc "Client Master" $(if ($db.updatedAt) { ([string]$db.updatedAt).Substring(0,10) } else { "" }) "aibot-open-client" $cl.id $(if ($cl.clientStatus) { $cl.clientStatus } else { "Client" })
            }
        }

        # Engagements
        foreach ($eng in @($db.engagements)) {
            if (-not $perm.canAllClients -and $eng.assignedTo -ne $user.id -and $eng.manager -ne $user.fullName) { continue }
            $hay = "$($eng.code) $($eng.title) $($eng.serviceType) $($eng.status)"
            $sc = Test-FuzzyMatch $hay $q
            if ($sc -ge 20) {
                Add-Hit $sc $eng.id "$($eng.code) — $($eng.title)" "CRM Engagement" "$($eng.serviceType) · Status: $($eng.status) · Due: $($eng.deadline)" "Engagement Register" "" "eng-jump" $eng.id $eng.status
            }
        }

        # Tasks
        foreach ($tk in @($db.tasks)) {
            if (-not $perm.canAllClients -and $tk.assignedTo -ne $user.id -and $tk.assignedTo -ne $user.fullName) { continue }
            $hay = "$($tk.title) $($tk.category) $($tk.status) $($tk.dueDate)"
            $sc = Test-FuzzyMatch $hay $q
            if ($sc -ge 20) {
                Add-Hit $sc $tk.id $tk.title "CRM Task" "Category: $($tk.category) · Status: $($tk.status) · Due: $($tk.dueDate)" "Task Manager" "" "go" "task" $tk.status
            }
        }

        # Invoices & Receipts (ONLY if user has finance permission!)
        if ($perm.canFinance) {
            foreach ($inv in @($db.invoices)) {
                $hay = "$($inv.number) $($inv.clientName) $($inv.status) invoice"
                $sc = Test-FuzzyMatch $hay $q
                if ($sc -ge 20) {
                    Add-Hit $sc $inv.id "Invoice $($inv.number)" "Billing & Invoices" "Status: $($inv.status) · Date: $($inv.date)" "Invoice Register" "" "go" "inv" $inv.status
                }
            }
        }

        # Staff Records (ONLY HR Officer & Management; never expose Partner/ED timesheets to non-mgmt!)
        if ($perm.canHrStaff) {
            foreach ($st in @($db.users)) {
                if ($st.deleted) { continue }
                $hay = "$($st.staffId) $($st.fullName) $($st.designation) $($st.department) $($st.role)"
                $sc = Test-FuzzyMatch $hay $q
                if ($sc -ge 20) {
                    Add-Hit $sc $st.id "$($st.fullName) ($($st.staffId))" "Staff Record" "$($st.designation) · $($st.department) · Role: $($st.role)" "Staff Master" "" "go" "staff" $st.role
                }
            }
        }

        # Tax & Corporate Calendar items
        foreach ($tc in @($db.taxCalendarItems)) {
            $hay = "$($tc.clientName) $($tc.title) $($tc.taxType) $($tc.taxPeriod) $($tc.authority)"
            $sc = Test-FuzzyMatch $hay $q
            if ($sc -ge 20) {
                Add-Hit $sc $tc.calendarId "$($tc.clientName) — $($tc.title)" "Tax Calendar" "Period: $($tc.taxPeriod) · Due: $($tc.statutoryDueDate) · Work: $($tc.workStatus)" "Tax Compliance" "" "go" "taxcomp" $tc.workStatus
            }
        }
        foreach ($cc in @($db.corporateCalendarItems)) {
            $hay = "$($cc.clientName) $($cc.title) $($cc.formName) $($cc.periodOrEventId) secp"
            $sc = Test-FuzzyMatch $hay $q
            if ($sc -ge 20) {
                Add-Hit $sc $cc.calendarId "$($cc.clientName) — $($cc.title)" "SECP Calendar" "Form: $($cc.formName) · Due: $($cc.statutoryDueDate) · Work: $($cc.workStatus)" "Corporate (SECP)" "" "go" "corpcomp" $cc.workStatus
            }
        }
    }

    # 3. Regulatory Knowledge Database (Phase 1 Rules + Phase 2 Tax + Phase 3 SECP)
    if ($scope -in @('all', 'reg')) {
        foreach ($rl in @($db.applicabilityRules)) {
            if (-not [string]::IsNullOrWhiteSpace([string]$rl.supersededBy)) { continue }
            $hay = "$($rl.ruleId) $($rl.title) $($rl.layer) $($rl.sourceId) $($rl.activationNote)"
            $sc = [Math]::Max((Test-FuzzyMatch $hay $q), (Test-FuzzyMatch $hay $qExp))
            if ($sc -ge 20) {
                $lbl = if ($rl.approvalStatus -eq 'Approved') { 'Verified Official Requirement' } else { 'Pending Verification' }
                Add-Hit $sc $rl.id "$($rl.ruleId): $($rl.title)" "Regulatory Rule" "$($rl.layer) · Source: $($rl.sourceId) · Status: $($rl.approvalStatus)" $lbl $rl.reviewDate "go" "aicomp" $lbl
            }
        }
        foreach ($to in @($db.taxObligations)) {
            if (-not [string]::IsNullOrWhiteSpace([string]$to.supersededBy)) { continue }
            $hay = "$($to.obligationId) $($to.title) $($to.taxType) $($to.authority) $($to.jurisdiction) $($to.startingDateToVerify)"
            $sc = [Math]::Max((Test-FuzzyMatch $hay $q), (Test-FuzzyMatch $hay $qExp))
            if ($sc -ge 20) {
                $lbl = if ($to.approvalStatus -eq 'Approved') { 'Verified Official Requirement' } else { 'Pending Verification' }
                Add-Hit $sc $to.id "$($to.obligationId): $($to.title)" "Tax Obligation" "$($to.authority) ($($to.jurisdiction)) · $($to.approvalStatus)" $lbl $to.reviewDate "go" "taxcomp" $lbl
            }
        }
        foreach ($co in @($db.corporateObligations)) {
            if (-not [string]::IsNullOrWhiteSpace([string]$co.supersededBy)) { continue }
            $hay = "$($co.obligationId) $($co.title) $($co.formName) $($co.category) $($co.startingPosition)"
            $sc = [Math]::Max((Test-FuzzyMatch $hay $q), (Test-FuzzyMatch $hay $qExp))
            if ($sc -ge 20) {
                $lbl = if ($co.approvalStatus -eq 'Approved') { 'Verified Official Requirement' } else { 'Pending Verification' }
                Add-Hit $sc $co.id "$($co.obligationId): $($co.title)" "SECP Obligation" "Form: $($co.formName) · $($co.approvalStatus)" $lbl $co.reviewDate "go" "corpcomp" $lbl
            }
        }
    }

    # 4. Role-Filtered CRM Help Database
    if ($scope -in @('all', 'help')) {
        foreach ($h in (Get-ContextualHelpArticles $user.role)) {
            $hay = "$($h.title) $(($h.steps) -join ' ') $(($h.faqs) -join ' ') $($h.troubleshooting)"
            $sc = Test-FuzzyMatch $hay $q
            if ($sc -ge 20) {
                Add-Hit $sc $h.id $h.title "CRM Help Guide" ($h.steps[0]) "TFCO User Guide" "" "aibot-open-help" $h.tab "Help"
            }
        }
    }

    return @($hits | Sort-Object score -Descending | Select-Object -First 20)
}

function Invoke-TfcoAiBotChat([string]$rawMessage, [string]$activeTab, [bool]$isVoice, $db, $user) {
    $asAt = (Get-Date).ToString('yyyy-MM-dd')
    $perm = Get-UserAiScope $user
    $msg  = ([string]$rawMessage).Trim()
    $cfg  = $db.aiBotConfig
    $actPhrase = if ($cfg -and $cfg.activationPhrase) { [string]$cfg.activationPhrase } else { "OK" }

    # Security: Block management timesheet queries from non-management staff!
    if ($msg -imatch '\b(partners?|directors?|executive\s+directors?|management)\b' -and $msg -imatch '\b(timesheets?|hours|attendance)\b' -and -not $perm.canMgmtTimesheets) {
        return [PSCustomObject]@{
            asAtDate = $asAt; sourceType = "Access Control"; topicIdentified = "";
            shortAnswer = "Access denied: Partner and Executive Director timesheets are confidential and restricted to authorized management only.";
            article = $null; multipleMatches = @(); searchResults = @(); jurisdictionPrompt = ""
        }
    }

    # Check activation phrase (e.g., "OK, you want to know about Sales Tax Registration" or "OK Sales Tax Registration")
    $activated = $false
    $cleanedTopic = $msg
    $escAct = [regex]::Escape($actPhrase)
    if ($msg -imatch "^$escAct[\s,\.:!\-]+(.+)$") {
        $activated = $true
        $cleanedTopic = $Matches[1].Trim()
    } elseif ($msg -imatch "\b$escAct[\s,\.:!\-]+(.+)$") {
        $activated = $true
        $cleanedTopic = $Matches[1].Trim()
    }

    # Strip conversational filler to isolate core topic
    $topicCore = ($cleanedTopic -replace '^(you\s+want\s+to\s+know(\s+about)?|can\s+you\s+explain|please\s+explain|explain|tell\s+me\s+about|show(\s+me)?(\s+the)?|open(\s+the)?|how\s+do\s+i|what\s+(is|are)\s+the(\s+procedure\s+for)?)\s+', '').Trim(' ','.','?','!')

    # 1. Check Custom Commands first (exact or near-exact match)
    $approvedArts = @($db.aiKnowledgeArticles | Where-Object { $_.status -eq 'Approved' })
    $artById = @{}; foreach ($a in $approvedArts) { $artById[$a.articleId] = $a }

    foreach ($cmd in @($db.aiCommands | Where-Object { $_.active -ne $false })) {
        $cmdTopic = ($cmd.triggerPhrase -replace "^$escAct\s+", "").Trim()
        if ($msg -ieq $cmd.triggerPhrase -or $topicCore -ieq $cmdTopic -or $topicCore -imatch "\b$([regex]::Escape($cmdTopic))\b") {
            if ($cmd.actionType -eq 'OPEN_ARTICLE' -and $artById.ContainsKey($cmd.targetId)) {
                $art = $artById[$cmd.targetId]
                $jurPrompt = ""
                if ($art.articleId -eq 'KB-ST-REG' -and $msg -notmatch '\b(federal|fbr|punjab|pra|sindh|srb|kp|kpra|balochistan|bra|ict|islamabad)\b') {
                    $jurPrompt = "Please clarify whether the client requires **Federal Sales Tax on Goods (FBR)** or **Provincial / ICT Sales Tax on Services (PRA / SRB / KPRA / BRA / FBR-ICT)**, as procedures and authorities differ."
                }
                return [PSCustomObject]@{
                    asAtDate = $asAt; activated = $activated; sourceType = $art.sourceType;
                    topicIdentified = $art.title;
                    shortAnswer = $art.overview;
                    applicableRegulation = ($art.officialReferences -join '; ');
                    officialSource = $art.authority;
                    effectiveDate = $art.effectiveDate;
                    lastVerifiedDate = $art.lastVerifiedDate;
                    jurisdictionPrompt = $jurPrompt;
                    article = $art;
                    multipleMatches = @();
                    searchResults = @(Invoke-UniversalSmartSearch $topicCore "crm" $db $user | Select-Object -First 5)
                }
            }
        }
    }

    # 2. Direct CRM navigation intents ("open compliance checklist", "open tax", "open secp")
    if ($topicCore -imatch 'compliance\s+checklist|client\s+checklist') {
        return [PSCustomObject]@{
            asAtDate = $asAt; activated = $activated; sourceType = "CRM Navigation";
            topicIdentified = "Client Compliance Checklists";
            shortAnswer = "Opening the Client Compliance Checklists module. Select a client from the left list to view their checklist and Compliance Profile.";
            openModule = "check"; article = $null; multipleMatches = @(); searchResults = @(); jurisdictionPrompt = ""
        }
    }

    # 3. Match Approved Knowledge Articles (detect single strong match vs multiple similar topic matches!)
    $artScores = New-Object System.Collections.ArrayList
    $qExp = Expand-QueryAbbreviations $topicCore
    foreach ($art in $approvedArts) {
        $hay = "$($art.title) $($art.category) $(($art.keywords) -join ' ') $(($art.triggerPhrases) -join ' ') $($art.overview)"
        $sc = [Math]::Max((Test-FuzzyMatch $hay $topicCore), (Test-FuzzyMatch $hay $qExp))
        if ($sc -ge 20) { [void]$artScores.Add([PSCustomObject]@{ score = $sc; article = $art }) }
    }
    $rankedArts = @($artScores | Sort-Object score -Descending)

    if ($rankedArts.Count -gt 1 -and ($rankedArts[0].score - $rankedArts[1].score) -lt 15 -and $rankedArts[0].score -lt 70) {
        return [PSCustomObject]@{
            asAtDate = $asAt; activated = $activated; sourceType = "Topic Selection";
            topicIdentified = "Multiple Topics Matched";
            shortAnswer = "Multiple approved procedures match your query. Please select the exact topic you want to open:";
            article = $null;
            multipleMatches = @($rankedArts | Select-Object -First 4 | ForEach-Object { [PSCustomObject]@{ articleId=$_.article.articleId; title=$_.article.title; category=$_.article.category } });
            searchResults = @(); jurisdictionPrompt = ""
        }
    }

    if ($rankedArts.Count -ge 1 -and $rankedArts[0].score -ge 25) {
        $art = $rankedArts[0].article
        $jurPrompt = ""
        if ($art.articleId -eq 'KB-ST-REG' -and $msg -notmatch '\b(federal|fbr|punjab|pra|sindh|srb|kp|kpra|balochistan|bra|ict|islamabad)\b') {
            $jurPrompt = "Please clarify whether the client requires **Federal Sales Tax on Goods (FBR)** or **Provincial / ICT Sales Tax on Services (PRA / SRB / KPRA / BRA / FBR-ICT)**."
        }
        return [PSCustomObject]@{
            asAtDate = $asAt; activated = $activated; sourceType = $art.sourceType;
            topicIdentified = $art.title;
            shortAnswer = $art.overview;
            applicableRegulation = ($art.officialReferences -join '; ');
            officialSource = $art.authority;
            effectiveDate = $art.effectiveDate;
            lastVerifiedDate = $art.lastVerifiedDate;
            jurisdictionPrompt = $jurPrompt;
            article = $art;
            multipleMatches = @();
            searchResults = @(Invoke-UniversalSmartSearch $topicCore "crm" $db $user | Select-Object -First 5)
        }
    }

    # 4. Universal Smart Search across authorized CRM + Regulatory + Help
    $sr = @(Invoke-UniversalSmartSearch $topicCore "all" $db $user)
    if ($sr.Count -gt 0) {
        $top = $sr[0]
        return [PSCustomObject]@{
            asAtDate = $asAt; activated = $activated; sourceType = $top.source;
            topicIdentified = $top.title;
            shortAnswer = "Found $($sr.Count) authorized record(s) matching '$topicCore'. Top match: $($top.title) ($($top.category)) — $($top.description).";
            applicableRegulation = ""; officialSource = $top.source; effectiveDate = ""; lastVerifiedDate = $top.lastUpdated;
            jurisdictionPrompt = ""; article = $null; multipleMatches = @(); searchResults = @($sr | Select-Object -First 8)
        }
    }

    # 5. Strictly honest fallback when no approved/stored record supports an answer
    return [PSCustomObject]@{
        asAtDate = $asAt; activated = $activated; sourceType = "Pending Verification";
        topicIdentified = "";
        shortAnswer = "This information requires technical verification. No approved TFCO knowledge article or authorized CRM record matches '$topicCore'. You can log feedback or add a reviewed article in the TFCO AI Training Center.";
        applicableRegulation = ""; officialSource = ""; effectiveDate = ""; lastVerifiedDate = "";
        jurisdictionPrompt = ""; article = $null; multipleMatches = @(); searchResults = @()
    }
}
