# ============================================================================
# TFCO Tax Compliance Module — Phase 2 Step 5
# Zero-Egress Tax AI Assistant & Notice Escalation Engine
#
# Strict Safeguards:
#   1. Zero external LLM egress (no client tax data sent externally).
#   2. Answers ONLY from stored records & cited sources within user permissions.
#   3. Always states as-at date, separates Confirmed Requirements from Recommendations.
#   4. Explicitly states when it cannot confirm an answer from stored records.
#   5. Rejects IRIS / provincial portal passwords, PINs, or OTPs.
# ============================================================================

function Get-NoticeEscalation([string]$deadline, [string]$status) {
    if ($status -in @('Decided', 'Closed')) { return "Closed" }
    if ([string]::IsNullOrWhiteSpace($deadline)) { return "Deadline Missing" }
    try {
        $due = [DateTime]::ParseExact($deadline.Substring(0, 10), 'yyyy-MM-dd', $null)
        $today = (Get-Date).Date
        $days = ($due - $today).Days
        if ($days -lt 0)  { return "OVERDUE ($([Math]::Abs($days))d late — ESCALATE)" }
        if ($days -le 3)  { return "URGENT (${days}d left — ESCALATE)" }
        if ($days -le 7)  { return "Approaching (${days}d left)" }
        return "On Track (${days}d left)"
    } catch { return "Verify Date" }
}

function Invoke-TaxAssistantQuery([string]$question, [string]$clientId, $taxDb, $crmDb, $user) {
    $asAt = (Get-Date).ToString('yyyy-MM-dd')
    $q = ([string]$question).Trim()
    if ([string]::IsNullOrWhiteSpace($q)) {
        return [PSCustomObject]@{
            asAtDate = $asAt; aiMode = "local-zero-egress"; grounded = $false;
            confirmedRequirements = @(); recommendations = @("Enter a specific tax compliance question.");
            answer = "Please enter a question to query TFCO's stored tax compliance records."; citations = @()
        }
    }

    $ql = $q.ToLowerInvariant()
    $srcMap = @{}; foreach ($s in @($taxDb.taxSources)) { $srcMap[[string]$s.sourceId] = $s }
    $confirmed = New-Object System.Collections.ArrayList
    $recs      = New-Object System.Collections.ArrayList
    $citations = New-Object System.Collections.ArrayList

    $targetClient = $null
    if (-not [string]::IsNullOrWhiteSpace($clientId)) {
        $targetClient = @($crmDb.clients | Where-Object { $_.id -eq $clientId }) | Select-Object -First 1
    }

    # Intent 1: Due / Outstanding tax filings for client or portfolio
    if ($ql -match '\b(due|outstanding|upcoming|overdue|pending|remain)\b' -and $ql -match '\b(filing|return|tax|payment|deadline)\b') {
        $items = @($taxDb.taxCalendarItems | Where-Object { $_.workStatus -notin @('Filed or Paid', 'Completed') })
        if ($targetClient) { $items = @($items | Where-Object { $_.clientId -eq $targetClient.id }) }
        foreach ($it in ($items | Select-Object -First 15)) {
            $eff = if ($it.extendedDueDate) { $it.extendedDueDate } else { $it.statutoryDueDate }
            [void]$confirmed.Add("[$($it.clientName)] $($it.dutyType): $($it.title) ($($it.taxPeriod)) — Due $eff ($($it.dueStatus), Work: $($it.workStatus))")
            [void]$citations.Add([PSCustomObject]@{ ref="$($it.obligationId) v$($it.obligationVersion)"; source=$it.authority; detail="Calendar ID $($it.calendarId)" })
        }
        $unapprovedCnt = @($taxDb.taxObligations | Where-Object { $_.approvalStatus -eq 'Pending technical review' }).Count
        if ($unapprovedCnt -gt 0) {
            [void]$recs.Add("$unapprovedCnt tax obligation(s) remain 'Pending technical review' and show 'Due Date Pending Verification' until approved by a TFCO tax reviewer.")
        }
        $msg = if ($confirmed.Count -gt 0) {
            "As at ${asAt}: Found $($confirmed.Count) confirmed open tax filing/payment item(s) from approved obligations."
        } else {
            "As at ${asAt}: No confirmed open tax calendar items found" + $(if ($targetClient) { " for $($targetClient.name)" } else { "" }) + ". Note: unapproved obligations do not generate deadlines until technically approved."
        }
        return [PSCustomObject]@{ asAtDate=$asAt; aiMode="local-zero-egress"; grounded=($confirmed.Count -gt 0 -or $unapprovedCnt -gt 0); answer=$msg; confirmedRequirements=$confirmed.ToArray(); recommendations=$recs.ToArray(); citations=$citations.ToArray() }
    }

    # Intent 2: Withholding obligations
    if ($ql -match '\b(withholding|wht|165|deduct)\b') {
        $whtObls = @($taxDb.taxObligations | Where-Object { $_.obligationId -like 'TAX-IT-WHT*' -or $_.title -imatch 'withholding' })
        foreach ($o in $whtObls) {
            $src = if ($srcMap.ContainsKey([string]$o.sourceId)) { $srcMap[[string]$o.sourceId] } else { $null }
            if ($o.approvalStatus -eq 'Approved') {
                [void]$confirmed.Add("[$($o.obligationId) v$($o.version)] $($o.title) — $($o.legalProvision) ($($o.startingDateToVerify))")
            } else {
                [void]$recs.Add("[$($o.obligationId) v$($o.version) — Pending Technical Review] $($o.title) | Starting date to verify: $($o.startingDateToVerify) (Not yet approved)")
            }
            [void]$citations.Add([PSCustomObject]@{ ref="$($o.obligationId) v$($o.version)"; source=$o.sourceId; detail=$(if ($src) { $src.officialUrl } else { "" }) })
        }
        return [PSCustomObject]@{
            asAtDate=$asAt; aiMode="local-zero-egress"; grounded=($whtObls.Count -gt 0);
            answer="As at ${asAt}: Retrieved $($whtObls.Count) stored withholding obligation(s). Confirmed requirements are separated from Pending technical review items below.";
            confirmedRequirements=$confirmed.ToArray(); recommendations=$recs.ToArray(); citations=$citations.ToArray()
        }
    }

    # Intent 3: Legal basis for a deadline / obligation
    if ($ql -match '\b(legal\s+basis|section|provision|statute|law|authority)\b') {
        $obls = @($taxDb.taxObligations | Where-Object { [string]::IsNullOrWhiteSpace([string]$_.supersededBy) })
        foreach ($o in ($obls | Select-Object -First 10)) {
            $src = if ($srcMap.ContainsKey([string]$o.sourceId)) { $srcMap[[string]$o.sourceId] } else { $null }
            if ($o.approvalStatus -eq 'Approved' -and $o.legalProvision) {
                [void]$confirmed.Add("[$($o.obligationId)] $($o.title): Legal provision = $($o.legalProvision) (Evidence: $($o.evidenceRef))")
            } else {
                [void]$recs.Add("[$($o.obligationId) — Pending Verification] $($o.title): Legal provision not yet verified against $($o.sourceId).")
            }
            [void]$citations.Add([PSCustomObject]@{ ref=$o.obligationId; source=$o.sourceId; detail=$(if ($src) { "$($src.lawName) — $($src.officialUrl)" } else { "" }) })
        }
        return [PSCustomObject]@{
            asAtDate=$asAt; aiMode="local-zero-egress"; grounded=($obls.Count -gt 0);
            answer="As at ${asAt}: Legal basis summary from TFCO's stored tax obligation catalogue (Rank 1 Statute/Gazette sources only for approved items).";
            confirmedRequirements=$confirmed.ToArray(); recommendations=$recs.ToArray(); citations=$citations.ToArray()
        }
    }

    # Intent 4: Latest FBR / Provincial notification or SRO impact
    if ($ql -match '\b(sro|notification|circular|amendment|changed|latest\s+fbr|affected\s+by)\b') {
        $props = @($crmDb.regulatoryChangeProposals | Where-Object { $_.sourceId -match 'FBR|PRA|SRB|KPRA|BRA|TAX' })
        foreach ($p in ($props | Select-Object -First 8)) {
            if ($p.status -eq 'Approved') {
                [void]$confirmed.Add("[$($p.proposalId) — $($p.sourceId)] $($p.title): $($p.summary) (Impacted clients: $($p.affectedClientCount))")
            } else {
                [void]$recs.Add("[$($p.proposalId) — Pending Review] $($p.sourceId) — $($p.title): $($p.summary) (Impacted clients: $($p.affectedClientCount))")
            }
            [void]$citations.Add([PSCustomObject]@{ ref=$p.proposalId; source=$p.sourceId; detail=$p.evidenceUrl })
        }
        $msg = if ($props.Count -gt 0) { "As at ${asAt}: Found $($props.Count) stored tax notification / SRO change proposal(s)." }
               else { "As at ${asAt}: No FBR/provincial SRO change proposals are currently logged in TFCO's stored register. Use 'Log Manual Tax Notification' in Source Monitor to record one." }
        return [PSCustomObject]@{ asAtDate=$asAt; aiMode="local-zero-egress"; grounded=($props.Count -gt 0); answer=$msg; confirmedRequirements=$confirmed.ToArray(); recommendations=$recs.ToArray(); citations=$citations.ToArray() }
    }

    # General fallback: strict keyword search over stored taxObligations & taxSources (requiring >= 60% meaningful token hits)
    $stop = @('what','which','does','apply','when','how','for','the','and','with','from','that','this','are','pakistan','tfco','client')
    $tokens = @($ql -split '[^a-z0-9\-]+' | Where-Object { $_.Length -ge 3 -and ($stop -notcontains $_) } | Select-Object -Unique)
    $minHits = if ($tokens.Count -le 1) { 1 } else { [Math]::Ceiling($tokens.Count * 0.6) }
    foreach ($o in @($taxDb.taxObligations)) {
        $hay = ("$($o.obligationId) $($o.taxType) $($o.dutyType) $($o.title) $($o.authority) $($o.jurisdiction) $($o.legalProvision) $($o.startingDateToVerify)").ToLowerInvariant()
        $hits = 0
        foreach ($t in $tokens) { if ($hay.Contains($t)) { $hits++ } }
        if ($hits -ge $minHits) {
            if ($o.approvalStatus -eq 'Approved') { [void]$confirmed.Add("[$($o.obligationId)] $($o.title) ($($o.legalProvision))") }
            else { [void]$recs.Add("[$($o.obligationId) — Pending Verification] $($o.title) ($($o.authority), $($o.jurisdiction))") }
            [void]$citations.Add([PSCustomObject]@{ ref="$($o.obligationId) v$($o.version)"; source=$o.sourceId; detail=$o.approvalStatus })
        }
    }

    if ($confirmed.Count -eq 0 -and $recs.Count -eq 0) {
        return [PSCustomObject]@{
            asAtDate=$asAt; aiMode="local-zero-egress"; grounded=$false;
            answer="As at ${asAt}: I cannot confirm an answer to this question from TFCO's stored tax records. Please verify directly against the applicable statute or gazette notification and log a reviewed obligation record.";
            confirmedRequirements=@(); recommendations=@(); citations=@()
        }
    }
    return [PSCustomObject]@{
        asAtDate=$asAt; aiMode="local-zero-egress"; grounded=$true;
        answer="As at ${asAt}: Found $($confirmed.Count) confirmed requirement(s) and $($recs.Count) pending item(s) in TFCO's stored tax library.";
        confirmedRequirements=$confirmed.ToArray(); recommendations=$recs.ToArray(); citations=$citations.ToArray()
    }
}
