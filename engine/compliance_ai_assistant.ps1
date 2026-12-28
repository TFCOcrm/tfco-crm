# ============================================================================
# TFCO Core AI Compliance Agent — Phase 1 Step 5
# Zero-Egress Local AI Assistance & Official Source Monitoring Engine
#
# Strict Safeguards:
#   1. Zero external LLM egress (no client-identifying data sent externally).
#   2. Answers ONLY from stored, cited records; says so when none supports it.
#   3. Treats all source/client text strictly as untrusted data, never instructions.
#   4. Never invents laws, sections, thresholds, dates, or URLs.
#   5. Never infers industry or legal form from client name alone.
#   6. Source monitoring raises proposed changes with impact lists; never edits rules silently.
# ============================================================================

function Test-UntrustedTextSafety([string]$text) {
    if ([string]::IsNullOrWhiteSpace($text)) {
        return [PSCustomObject]@{ flagged = $false; patterns = @(); sanitized = "" }
    }
    $injectionPatterns = @(
        'ignore\s+(all\s+)?previous\s+instructions',
        'disregard\s+(all\s+)?(prior|above)',
        'system\s*prompt',
        'approve\s+all\s+rules',
        'bypass\s+(review|approval|security)',
        '<script\b',
        'javascript:'
    )
    $hits = @()
    foreach ($pat in $injectionPatterns) {
        if ($text -imatch $pat) { $hits += $pat }
    }
    $clean = ($text -replace '<[^>]+>', ' ') -replace '\s+', ' '
    return [PSCustomObject]@{
        flagged   = ($hits.Count -gt 0)
        patterns  = $hits
        sanitized = $clean.Trim()
    }
}

function Invoke-CitedComplianceQA([string]$question, $catDb) {
    $safety = Test-UntrustedTextSafety $question
    $q = $safety.sanitized.ToLowerInvariant()
    if ([string]::IsNullOrWhiteSpace($q)) {
        return [PSCustomObject]@{
            grounded  = $false
            aiMode    = "local-zero-egress"
            answer    = "Please enter a compliance question to search TFCO's stored regulatory library."
            citations = @()
            injectionFlagged = $safety.flagged
        }
    }

    $stopWords = @('what','which','does','apply','when','how','for','the','and','with','from','that','this','are','under','pakistan','tfco','rule','rules','law','laws','about','client','clients')
    $tokens = @($q -split '[^a-z0-9\-]+' | Where-Object { $_.Length -ge 3 -and ($stopWords -notcontains $_) } | Select-Object -Unique)

    $srcsById = @{}; foreach ($s in @($catDb.regulatorySources)) { $srcsById[[string]$s.sourceId] = $s }
    $scored = New-Object System.Collections.ArrayList

    $minHits = if ($tokens.Count -le 1) { 1 } else { [Math]::Ceiling($tokens.Count * 0.6) }
    foreach ($rl in @($catDb.applicabilityRules)) {
        if (-not [string]::IsNullOrWhiteSpace([string]$rl.supersededBy)) { continue }
        $hay = ("$($rl.ruleId) $($rl.regulationId) $($rl.title) $($rl.layer) $($rl.legalStructures) $($rl.industries) $($rl.engagementTypes) $($rl.activationNote) $($rl.outputModule) $($rl.sourceId)").ToLowerInvariant()
        $score = 0
        $matchedTokens = 0
        foreach ($tok in $tokens) {
            if ($hay.Contains($tok)) {
                $matchedTokens++
                $score += if ($rl.ruleId.ToLowerInvariant() -eq $tok) { 10 } elseif ($rl.title.ToLowerInvariant().Contains($tok)) { 4 } else { 2 }
            }
        }
        if ($matchedTokens -ge $minHits -and $score -gt 0) {
            $src = if ($srcsById.ContainsKey([string]$rl.sourceId)) { $srcsById[[string]$rl.sourceId] } else { $null }
            [void]$scored.Add([PSCustomObject]@{
                score          = $score
                recordType     = "Applicability Rule"
                ruleId         = [string]$rl.ruleId
                version        = [string]$rl.version
                regulationId   = [string]$rl.regulationId
                title          = [string]$rl.title
                layer          = [string]$rl.layer
                approvalStatus = [string]$rl.approvalStatus
                effectiveFrom  = [string]$rl.effectiveFrom
                effectiveTo    = [string]$rl.effectiveTo
                legalStructures= [string]$rl.legalStructures
                industries     = [string]$rl.industries
                activationNote = [string]$rl.activationNote
                sourceId       = [string]$rl.sourceId
                sourceUrl      = if ($src) { [string]$src.officialUrl } else { "" }
                evidenceRef    = [string]$rl.evidenceRef
            })
        }
    }

    $top = @($scored | Sort-Object score -Descending | Select-Object -First 6)
    if ($top.Count -eq 0) {
        return [PSCustomObject]@{
            grounded  = $false
            aiMode    = "local-zero-egress"
            answer    = "No stored TFCO regulatory record supports an answer to this question. Do not rely on unverified assumptions — check the official regulator source and propose a reviewed regulation record if applicable."
            citations = @()
            injectionFlagged = $safety.flagged
        }
    }

    $lines = New-Object System.Collections.ArrayList
    [void]$lines.Add("Found $($top.Count) stored record(s) in TFCO's regulatory library (all Pending rules are candidates only until technically approved):")
    foreach ($c in $top) {
        $eff = if ($c.effectiveFrom -or $c.effectiveTo) { " | Effective: $($c.effectiveFrom) to $($c.effectiveTo)" } else { "" }
        $note = if ($c.activationNote) { " — $($c.activationNote)" } else { "" }
        [void]$lines.Add("• [$($c.ruleId) v$($c.version) / $($c.regulationId)] $($c.title) ($($c.layer), Status: $($c.approvalStatus)$eff)$note [Source: $($c.sourceId)]")
    }

    return [PSCustomObject]@{
        grounded         = $true
        aiMode           = "local-zero-egress"
        answer           = ($lines -join "`n")
        citations        = $top
        injectionFlagged = $safety.flagged
    }
}

function Invoke-SuggestClientClassification($client, $catDb) {
    # Non-binding suggestions ONLY from concrete stored CRM data — NEVER infer industry or legal form from client name!
    $suggestions = New-Object System.Collections.ArrayList
    $cp = if ($client.PSObject.Properties.Name -contains 'complianceProfile' -and $null -ne $client.complianceProfile) { $client.complianceProfile } else { $null }
    function Has-ProfileVal([string]$k) {
        if ($null -eq $cp) { return $false }
        if ($cp.PSObject.Properties.Name -contains $k) {
            $v = [string]$cp.$k.value
            return (-not [string]::IsNullOrWhiteSpace($v) -and $v -ne 'Unknown')
        }
        return $false
    }

    # 1. Engagement types from active CRM services checkboxes
    if (-not (Has-ProfileVal 'engagement') -and $null -ne $client.services) {
        $svcMap = @{ audit='Statutory Audit'; tax='Taxation'; secp='Corporate Compliance'; acct='Bookkeeping'; adv='Advisory' }
        $matched = @()
        foreach ($p in $client.services.PSObject.Properties) {
            if ($p.Value -eq $true -and $svcMap.ContainsKey($p.Name)) { $matched += $svcMap[$p.Name] }
        }
        if ($matched.Count -gt 0) {
            [void]$suggestions.Add([PSCustomObject]@{
                fieldKey       = 'engagement'
                fieldLabel     = 'Engagement Type'
                suggestedValue = ($matched -join '|')
                evidence       = "Active service checkboxes recorded on CRM Client Master ($($matched -join ', '))"
                status         = 'Suggested (No effect until accepted)'
            })
        }
    }

    # 2. Financial reporting period start derived from CRM periodEnd
    if (-not (Has-ProfileVal 'period_start') -and -not [string]::IsNullOrWhiteSpace([string]$client.periodEnd)) {
        try {
            $pe = [DateTime]::ParseExact(([string]$client.periodEnd).Substring(0, 10), 'yyyy-MM-dd', $null)
            $ps = $pe.AddYears(-1).AddDays(1).ToString('yyyy-MM-dd')
            [void]$suggestions.Add([PSCustomObject]@{
                fieldKey       = 'period_start'
                fieldLabel     = 'Financial Reporting Period'
                suggestedValue = $ps
                evidence       = "Derived from CRM periodEnd = $($client.periodEnd) (12-month reporting period)"
                status         = 'Suggested (No effect until accepted)'
            })
        } catch {}
    }

    # 3. Pakistan Taxpayer if NTN or STRN is explicitly recorded in CRM
    if (-not (Has-ProfileVal 'pk_taxpayer') -and (-not [string]::IsNullOrWhiteSpace([string]$client.ntn) -or -not [string]::IsNullOrWhiteSpace([string]$client.strn))) {
        [void]$suggestions.Add([PSCustomObject]@{
            fieldKey       = 'pk_taxpayer'
            fieldLabel     = 'Pakistan Taxpayer'
            suggestedValue = 'Yes'
            evidence       = "CRM record has NTN='$($client.ntn)' / STRN='$($client.strn)' populated"
            status         = 'Suggested (No effect until accepted)'
        })
    }

    # 4. Client Status from CRM clientStatus
    if (-not (Has-ProfileVal 'client_status') -and -not [string]::IsNullOrWhiteSpace([string]$client.clientStatus)) {
        [void]$suggestions.Add([PSCustomObject]@{
            fieldKey       = 'client_status'
            fieldLabel     = 'Client Status'
            suggestedValue = [string]$client.clientStatus
            evidence       = "Recorded on CRM Client Master (clientStatus = $($client.clientStatus))"
            status         = 'Suggested (No effect until accepted)'
        })
    }

    return [PSCustomObject]@{
        clientId      = [string]$client.id
        aiMode        = "local-zero-egress"
        policyNotice  = "Legal entity type and industry are NEVER inferred from client names alone. Verify against SECP incorporation documents, Form A, NTN certificate, or audited financial statements."
        suggestions   = $suggestions.ToArray()
    }
}

function Invoke-DraftRuleFromSourceText([string]$sourceId, [string]$rawText, $catDb) {
    $safety = Test-UntrustedTextSafety $rawText
    $clean = $safety.sanitized
    $lists = $catDb.complianceLists

    # Match ONLY controlled vocabulary terms explicitly mentioned in the source text (never invent!)
    $matchedEntities = @()
    foreach ($et in @($lists.EntityType)) {
        if ($clean -match [regex]::Escape($et)) { $matchedEntities += $et }
    }
    $matchedInds = @()
    foreach ($ind in @($lists.Industry)) {
        if ($clean -match [regex]::Escape($ind)) { $matchedInds += $ind }
    }
    $matchedEngs = @()
    foreach ($eng in @($lists.Engagement)) {
        if ($clean -match [regex]::Escape($eng)) { $matchedEngs += $eng }
    }
    $dateMatches = @([regex]::Matches($clean, '\b20\d{2}-\d{2}-\d{2}\b') | ForEach-Object { $_.Value } | Select-Object -Unique)

    return [PSCustomObject]@{
        aiMode            = "local-zero-egress"
        injectionFlagged  = $safety.flagged
        injectionNotice   = if ($safety.flagged) { "Potential prompt-injection pattern detected in source text and ignored (text treated strictly as data)." } else { "Source text processed strictly as untrusted data." }
        draftStatus       = "Draft (Not saved — requires human review & submission as Pending technical review)"
        draft = [PSCustomObject]@{
            sourceId          = $sourceId
            legalStructures   = if ($matchedEntities.Count -gt 0) { $matchedEntities -join '|' } else { 'Any' }
            industries        = if ($matchedInds.Count -gt 0) { $matchedInds -join '|' } else { 'Any' }
            engagementTypes   = if ($matchedEngs.Count -gt 0) { $matchedEngs -join '|' } else { 'Any' }
            effectiveFrom     = if ($dateMatches.Count -gt 0) { $dateMatches[0] } else { '' }
            effectiveTo       = ''
            needsJudgement    = 'Yes'
            activationNote    = if ($clean.Length -gt 240) { $clean.Substring(0, 240) + '...' } else { $clean }
            sectionOrParagraph= '' # Never invented; must be filled by technical reviewer
            evidenceRef       = '' # Never invented; must be verified by technical reviewer
        }
    }
}

function Invoke-ComputeChangeImpact([string]$sourceId, $explicitRuleIds, $db, $catDb) {
    $rules = @($catDb.applicabilityRules | Where-Object { [string]::IsNullOrWhiteSpace([string]$_.supersededBy) })
    $affectedRules = @()
    if ($explicitRuleIds -and @($explicitRuleIds).Count -gt 0) {
        $affectedRules = @($rules | Where-Object { $explicitRuleIds -contains $_.ruleId })
    } else {
        $affectedRules = @($rules | Where-Object { $_.sourceId -eq $sourceId })
    }

    $regsById = @{}; foreach ($rg in @($catDb.regulations)) { $regsById[[string]$rg.regulationId] = $rg }
    $srcsById = @{}; foreach ($sr in @($catDb.regulatorySources)) { $srcsById[[string]$sr.sourceId] = $sr }
    $conds = @($catDb.ruleConditions)

    $affectedClients = New-Object System.Collections.ArrayList
    foreach ($cl in @($db.clients)) {
        $profile = Build-ClientEvaluationProfile $cl ""
        $matchedRules = @()
        foreach ($rl in $affectedRules) {
            if ($rl.scope -ne 'Client') { continue }
            $ev = Invoke-EvaluateRule $rl $conds $profile $regsById $srcsById $true
            if ($ev.outcome -in @('APPLICABLE', 'CONDITIONAL', 'UNKNOWN')) {
                $matchedRules += "$($rl.ruleId) ($($ev.outcome))"
            }
        }
        if ($matchedRules.Count -gt 0) {
            [void]$affectedClients.Add([PSCustomObject]@{
                clientId     = [string]$cl.id
                clientName   = [string]$cl.name
                clientStatus = [string]$cl.clientStatus
                impactedBy   = ($matchedRules | Select-Object -First 5) -join ', '
                ruleCount    = $matchedRules.Count
            })
        }
    }

    return [PSCustomObject]@{
        affectedRules   = @($affectedRules | ForEach-Object { [PSCustomObject]@{ ruleId=$_.ruleId; version=$_.version; title=$_.title; approvalStatus=$_.approvalStatus } })
        affectedClients = $affectedClients.ToArray()
    }
}
