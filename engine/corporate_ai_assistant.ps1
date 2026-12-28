# ============================================================================
# TFCO Corporate Compliance Module — Zero-Egress Corporate AI Assistant
# Tanveer Faisal & Co., Chartered Accountants (Pakistan)
#
# Strict Safeguards:
#   1. Zero external LLM egress (no client data sent externally).
#   2. Answers ONLY from stored records & cited SECP sources.
#   3. States as-at date, separates Binding Requirements from Guidance/Pending.
#   4. Explicitly states when it cannot confirm an answer.
#   5. Rejects eZfile passwords, PINs, or one-time codes.
# ============================================================================

function Invoke-CorporateAssistantQuery([string]$question, [string]$clientId, $corpDb, $crmDb, $user) {
    $asAt = (Get-Date).ToString('yyyy-MM-dd')
    $q = ([string]$question).Trim()
    if ([string]::IsNullOrWhiteSpace($q)) {
        return [PSCustomObject]@{ asAtDate=$asAt; aiMode="local-zero-egress"; grounded=$false; answer="Enter a corporate compliance question."; bindingRequirements=@(); guidanceOrPending=@(); citations=@() }
    }
    $ql = $q.ToLowerInvariant()
    $srcMap = @{}; foreach ($s in @($corpDb.corporateSources)) { $srcMap[[string]$s.sourceId] = $s }
    $binding = New-Object System.Collections.ArrayList
    $pending = New-Object System.Collections.ArrayList
    $cites   = New-Object System.Collections.ArrayList

    $targetClient = if ($clientId) { @($crmDb.clients | Where-Object { $_.id -eq $clientId }) | Select-Object -First 1 } else { $null }

    # Intent 1: Company Size Classification
    if ($ql -match '\b(classification|size\s+class|third\s+schedule|pic|lsc|msc|ssc)\b') {
        if ($targetClient) {
            $cp = $targetClient.corporateProfile
            $sz = if ($cp -and $cp.sizeEvaluation) { $cp.sizeEvaluation } else { Invoke-EvaluateCompanySize $cp $false "Third Schedule (Pending Verification)" }
            if ($sz.isPending) {
                [void]$pending.Add("$($targetClient.name): $($sz.classification) — $($sz.criterionMet)")
            } else {
                [void]$binding.Add("$($targetClient.name): $($sz.classification) — $($sz.criterionMet) (Rule: $($sz.ruleVersion))")
            }
            [void]$cites.Add([PSCustomObject]@{ ref="SECP-3RDSCH"; source="Third Schedule, Companies Act 2017"; detail=$sz.ruleVersion })
            return [PSCustomObject]@{ asAtDate=$asAt; aiMode="local-zero-egress"; grounded=$true; answer="As at ${asAt}: Company size classification check for $($targetClient.name)."; bindingRequirements=$binding.ToArray(); guidanceOrPending=$pending.ToArray(); citations=$cites.ToArray() }
        } else {
            [void]$pending.Add("Select a specific client to evaluate Third Schedule size classification. Incomplete profiles or unverified rules always display 'Company Size Classification Pending Verification'.")
            [void]$cites.Add([PSCustomObject]@{ ref="SECP-3RDSCH"; source="Third Schedule, Companies Act 2017"; detail="Binding statute (verify amended thresholds)" })
            return [PSCustomObject]@{ asAtDate=$asAt; aiMode="local-zero-egress"; grounded=$true; answer="As at ${asAt}: Third Schedule size classification requires verified client financial/headcount figures and an approved Third Schedule rule."; bindingRequirements=@(); guidanceOrPending=$pending.ToArray(); citations=$cites.ToArray() }
        }
    }

    # Intent 2: Outstanding / Applicable SECP Filings or Documents Required
    if ($ql -match '\b(filing|annual|outstanding|apply|documents|required|form\s*9|form\s*19|form\s*24|agm|ubo)\b') {
        $obls = @($corpDb.corporateObligations | Where-Object { [string]::IsNullOrWhiteSpace([string]$_.supersededBy) })
        foreach ($o in ($obls | Select-Object -First 12)) {
            $src = if ($srcMap.ContainsKey([string]$o.sourceId)) { $srcMap[[string]$o.sourceId] } else { $null }
            $docPart = if ($ql -match '\bdocument') { " | Required Docs: $($o.requiredDocuments)" } else { "" }
            if ($o.approvalStatus -eq 'Approved' -and $o.sourceBindingType -eq 'Binding') {
                [void]$binding.Add("[$($o.obligationId) v$($o.version)] $($o.title) (Form: $($o.formName)) — $($o.legalProvision)$docPart")
            } else {
                [void]$pending.Add("[$($o.obligationId) v$($o.version) — Pending Technical Review] $($o.title) (Form: $($o.formName)) | Starting position: $($o.startingPosition)$docPart")
            }
            [void]$cites.Add([PSCustomObject]@{ ref="$($o.obligationId) v$($o.version)"; source=$o.sourceId; detail=$(if ($src) { $src.officialUrl } else { "" }) })
        }
        return [PSCustomObject]@{
            asAtDate=$asAt; aiMode="local-zero-egress"; grounded=($obls.Count -gt 0);
            answer="As at ${asAt}: Retrieved $($obls.Count) SECP corporate obligation record(s). Binding approved rules are separated from Pending technical review items below.";
            bindingRequirements=$binding.ToArray(); guidanceOrPending=$pending.ToArray(); citations=$cites.ToArray()
        }
    }

    # Intent 3: Latest SECP notification / amendment impact
    if ($ql -match '\b(notification|sro|circular|amendment|changed|affected)\b') {
        $props = @($crmDb.regulatoryChangeProposals | Where-Object { $_.sourceId -match 'SECP|CORP' })
        foreach ($p in ($props | Select-Object -First 8)) {
            if ($p.status -eq 'Approved') { [void]$binding.Add("[$($p.proposalId) — $($p.sourceId)] $($p.title): $($p.summary) (Impacted clients: $($p.affectedClientCount))") }
            else { [void]$pending.Add("[$($p.proposalId) — Pending Review] $($p.sourceId) — $($p.title): $($p.summary)") }
            [void]$cites.Add([PSCustomObject]@{ ref=$p.proposalId; source=$p.sourceId; detail=$p.evidenceUrl })
        }
        $msg = if ($props.Count -gt 0) { "As at ${asAt}: Found $($props.Count) logged SECP regulatory update(s)." }
               else { "As at ${asAt}: No SECP regulatory change proposals are logged yet. Use 'Log Manual SECP Notification' in Updates & AI to record one." }
        return [PSCustomObject]@{ asAtDate=$asAt; aiMode="local-zero-egress"; grounded=($props.Count -gt 0); answer=$msg; bindingRequirements=$binding.ToArray(); guidanceOrPending=$pending.ToArray(); citations=$cites.ToArray() }
    }

    # Strict fallback (require >= 60% meaningful token hits)
    $stop = @('what','which','does','apply','when','how','for','the','and','with','from','that','this','are','pakistan','tfco','client','secp')
    $tokens = @($ql -split '[^a-z0-9\-]+' | Where-Object { $_.Length -ge 3 -and ($stop -notcontains $_) } | Select-Object -Unique)
    $minHits = if ($tokens.Count -le 1) { 1 } else { [Math]::Ceiling($tokens.Count * 0.6) }
    foreach ($o in @($corpDb.corporateObligations)) {
        $hay = ("$($o.obligationId) $($o.title) $($o.category) $($o.formName) $($o.legalProvision) $($o.startingPosition) $($o.requiredDocuments)").ToLowerInvariant()
        $hits = 0
        foreach ($t in $tokens) { if ($hay.Contains($t)) { $hits++ } }
        if ($hits -ge $minHits) {
            if ($o.approvalStatus -eq 'Approved') { [void]$binding.Add("[$($o.obligationId)] $($o.title) ($($o.legalProvision))") }
            else { [void]$pending.Add("[$($o.obligationId) — Pending Verification] $($o.title) ($($o.formName))") }
            [void]$cites.Add([PSCustomObject]@{ ref="$($o.obligationId) v$($o.version)"; source=$o.sourceId; detail=$o.sourceBindingType })
        }
    }
    if ($binding.Count -eq 0 -and $pending.Count -eq 0) {
        return [PSCustomObject]@{
            asAtDate=$asAt; aiMode="local-zero-egress"; grounded=$false;
            answer="As at ${asAt}: I cannot confirm an answer to this question from TFCO's stored SECP corporate records. Verify directly against the consolidated Companies Act 2017 / Companies Regulations 2024 and log a reviewed rule.";
            bindingRequirements=@(); guidanceOrPending=@(); citations=@()
        }
    }
    return [PSCustomObject]@{ asAtDate=$asAt; aiMode="local-zero-egress"; grounded=$true; answer="As at ${asAt}: Matched stored SECP records."; bindingRequirements=$binding.ToArray(); guidanceOrPending=$pending.ToArray(); citations=$cites.ToArray() }
}
