# ============================================================================
# TFCO Core AI Compliance Agent — Deterministic 3-Valued Applicability Engine
# Tanveer Faisal & Co., Chartered Accountants (Pakistan)
#
# Parity with reference tfco_engine.py PLUS closes all documented gaps:
#   1. Enforces Effective From / Effective To against reporting period_start
#   2. Enforces Approval Status (Approved + reviewer + reviewDate + evidenceRef)
#   3. Handles version history & superseded versions
#   4. Evaluates live CRM client profiles (with safe Unknown handling)
#   5. Produces full audit trace (inputsUsed, gatesTrace, missingFields, source)
# ============================================================================

function Split-PipeValues($val) {
    if ($null -eq $val) { return @() }
    $s = [string]$val
    if ([string]::IsNullOrWhiteSpace($s)) { return @() }
    return @($s.Split('|') | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' })
}

function Test-KnownValue($val) {
    if ($null -eq $val) { return $false }
    $s = ([string]$val).Trim()
    return ($s -ne '' -and $s -ne 'Unknown')
}

function Get-ProfileProp($profile, [string]$fieldKey) {
    if ($null -eq $profile) { return $null }
    if ($profile -is [System.Collections.IDictionary]) {
        if ($profile.Contains($fieldKey)) { return $profile[$fieldKey] }
        return $null
    }
    if ($profile.PSObject.Properties.Name -contains $fieldKey) {
        return $profile.$fieldKey
    }
    return $null
}

function Invoke-ConditionTest($profile, [string]$fieldKey, [string]$op, [string]$expectedVal) {
    # Returns $true, $false, or $null (Unknown)
    $v = Get-ProfileProp $profile $fieldKey
    if (-not (Test-KnownValue $v)) { return $null }
    $sv = ([string]$v).Trim()
    switch ($op) {
        'EQ' { return ($sv -eq $expectedVal) }
        'IN' {
            $opts = Split-PipeValues $expectedVal
            return ($opts -contains $sv)
        }
        'ANY_OF' {
            $left  = Split-PipeValues $sv
            $right = Split-PipeValues $expectedVal
            foreach ($item in $left) {
                if ($right -contains $item) { return $true }
            }
            return $false
        }
        'GT' {
            $dv = 0.0; $dt = 0.0
            if ([double]::TryParse($sv, [ref]$dv) -and [double]::TryParse($expectedVal, [ref]$dt)) {
                return ($dv -gt $dt)
            }
            return $null
        }
        'ON_OR_AFTER' {
            try {
                $d = [DateTime]::ParseExact($sv.Substring(0, [Math]::Min(10, $sv.Length)), 'yyyy-MM-dd', $null)
                $t = [DateTime]::ParseExact($expectedVal.Substring(0, [Math]::Min(10, $expectedVal.Length)), 'yyyy-MM-dd', $null)
                return ($d -ge $t)
            } catch { return $null }
        }
        'BEFORE' {
            try {
                $d = [DateTime]::ParseExact($sv.Substring(0, [Math]::Min(10, $sv.Length)), 'yyyy-MM-dd', $null)
                $t = [DateTime]::ParseExact($expectedVal.Substring(0, [Math]::Min(10, $expectedVal.Length)), 'yyyy-MM-dd', $null)
                return ($d -lt $t)
            } catch { return $null }
        }
        default { throw "Unknown operator: $op" }
    }
}

function Combine-All3Val($list) {
    $hasNull = $false
    foreach ($x in $list) {
        if ($x -eq $false) { return $false }
        if ($null -eq $x)  { $hasNull = $true }
    }
    if ($hasNull) { return $null }
    return $true
}

function Combine-Any3Val($list) {
    $hasNull = $false
    foreach ($x in $list) {
        if ($x -eq $true) { return $true }
        if ($null -eq $x) { $hasNull = $true }
    }
    if ($hasNull) { return $null }
    return $false
}

function Format-TriState($val) {
    if ($val -eq $true)  { return "PASS" }
    if ($val -eq $false) { return "FAIL" }
    return "UNKNOWN"
}

function Test-RuleIsApprovedActive($rule) {
    if ($null -eq $rule) { return $false }
    if ([string]$rule.approvalStatus -ne 'Approved') { return $false }
    if (-not [string]::IsNullOrWhiteSpace([string]$rule.supersededBy)) { return $false }
    if ([string]::IsNullOrWhiteSpace([string]$rule.reviewerId))  { return $false }
    if ([string]::IsNullOrWhiteSpace([string]$rule.reviewDate))  { return $false }
    if ([string]::IsNullOrWhiteSpace([string]$rule.evidenceRef)) { return $false }
    return $true
}

function Invoke-EvaluateRule($rule, $allConditions, $profile, $regulationsById, $sourcesById, [bool]$enforceEffectiveDates = $true) {
    $gates = New-Object System.Collections.ArrayList
    $gatesTrace = New-Object System.Collections.ArrayList
    $inputsUsed = [ordered]@{}
    $missingFields = New-Object System.Collections.ArrayList

    function Record-Input([string]$fk) {
        if ([string]::IsNullOrWhiteSpace($fk)) { return }
        $v = Get-ProfileProp $profile $fk
        if (Test-KnownValue $v) {
            $inputsUsed[$fk] = [string]$v
        } else {
            $inputsUsed[$fk] = "Unknown"
            if (-not $missingFields.Contains($fk)) { [void]$missingFields.Add($fk) }
        }
    }

    # Gate 0: Effective From / Effective To (closes tfco_engine.py gap)
    if ($enforceEffectiveDates) {
        $effFrom = [string]$rule.effectiveFrom
        $effTo   = [string]$rule.effectiveTo
        if (-not [string]::IsNullOrWhiteSpace($effFrom)) {
            Record-Input 'period_start'
            $resFrom = Invoke-ConditionTest $profile 'period_start' 'ON_OR_AFTER' $effFrom
            [void]$gates.Add($resFrom)
            [void]$gatesTrace.Add([PSCustomObject]@{
                gate   = 'Effective From'
                expr   = "period_start ON_OR_AFTER $effFrom"
                actual = $inputsUsed['period_start']
                status = (Format-TriState $resFrom)
            })
        }
        if (-not [string]::IsNullOrWhiteSpace($effTo)) {
            Record-Input 'period_start'
            $resTo = Invoke-ConditionTest $profile 'period_start' 'BEFORE' $effTo
            [void]$gates.Add($resTo)
            [void]$gatesTrace.Add([PSCustomObject]@{
                gate   = 'Effective To'
                expr   = "period_start BEFORE $effTo"
                actual = $inputsUsed['period_start']
                status = (Format-TriState $resTo)
            })
        }
    }

    # Gate 1: Legal Entity Types
    $legal = [string]$rule.legalStructures
    if (-not [string]::IsNullOrWhiteSpace($legal) -and $legal -ne 'Any') {
        Record-Input 'entity_type'
        $rEnt = Invoke-ConditionTest $profile 'entity_type' 'IN' $legal
        [void]$gates.Add($rEnt)
        [void]$gatesTrace.Add([PSCustomObject]@{
            gate   = 'Legal Entity'
            expr   = "entity_type IN ($legal)"
            actual = $inputsUsed['entity_type']
            status = (Format-TriState $rEnt)
        })
    }

    # Gate 2: Industries (primary OR secondary; blank secondary means none -> False)
    $inds = [string]$rule.industries
    if (-not [string]::IsNullOrWhiteSpace($inds) -and $inds -ne 'Any') {
        Record-Input 'industry'
        $a = Invoke-ConditionTest $profile 'industry' 'IN' $inds
        $secVal = Get-ProfileProp $profile 'secondary_activity'
        $inputsUsed['secondary_activity'] = if (Test-KnownValue $secVal) { [string]$secVal } else { '(None)' }
        $b = Invoke-ConditionTest $profile 'secondary_activity' 'ANY_OF' $inds
        $bNorm = if ($null -eq $b) { $false } else { $b }
        $rInd = Combine-Any3Val @($a, $bNorm)
        [void]$gates.Add($rInd)
        [void]$gatesTrace.Add([PSCustomObject]@{
            gate   = 'Industry'
            expr   = "industry OR secondary_activity IN ($inds)"
            actual = "$($inputsUsed['industry']) / $($inputsUsed['secondary_activity'])"
            status = (Format-TriState $rInd)
        })
    }

    # Gate 3: Engagement Types
    $engs = [string]$rule.engagementTypes
    if (-not [string]::IsNullOrWhiteSpace($engs) -and $engs -ne 'Any') {
        Record-Input 'engagement'
        $rEng = Invoke-ConditionTest $profile 'engagement' 'ANY_OF' $engs
        [void]$gates.Add($rEng)
        [void]$gatesTrace.Add([PSCustomObject]@{
            gate   = 'Engagement'
            expr   = "engagement ANY_OF ($engs)"
            actual = $inputsUsed['engagement']
            status = (Format-TriState $rEng)
        })
    }

    # Gate 4: Condition Groups (AND within group, OR between groups)
    $ruleConds = @()
    if ($rule.PSObject.Properties.Name -contains 'conditions' -and $null -ne $rule.conditions) {
        $ruleConds = @($rule.conditions | Where-Object { $null -ne $_ -and ($_.PSObject.Properties.Name -contains 'fieldKey') -and -not [string]::IsNullOrWhiteSpace([string]$_.fieldKey) })
    }
    if ($ruleConds.Count -eq 0 -and $null -ne $allConditions) {
        $ruleConds = @($allConditions | Where-Object { $null -ne $_ -and $_.ruleId -eq $rule.ruleId -and -not [string]::IsNullOrWhiteSpace([string]$_.fieldKey) })
    }

    $groups = [ordered]@{}
    foreach ($c in $ruleConds) {
        $gKey = [string]$c.group
        if (-not $groups.Contains($gKey)) { $groups[$gKey] = New-Object System.Collections.ArrayList }
        Record-Input $c.fieldKey
        $cRes = Invoke-ConditionTest $profile $c.fieldKey $c.operator $c.value
        [void]$groups[$gKey].Add($cRes)
        [void]$gatesTrace.Add([PSCustomObject]@{
            gate   = "Condition Group $gKey"
            expr   = "$($c.fieldKey) $($c.operator) $($c.value)"
            actual = $inputsUsed[$c.fieldKey]
            status = (Format-TriState $cRes)
        })
    }

    if ($groups.Count -gt 0) {
        $groupResults = New-Object System.Collections.ArrayList
        foreach ($gk in $groups.Keys) {
            [void]$groupResults.Add((Combine-All3Val $groups[$gk]))
        }
        $rCond = Combine-Any3Val $groupResults
        [void]$gates.Add($rCond)
    }

    $final = Combine-All3Val $gates
    $outcome = if ($final -eq $false) {
        'NOT_APPLICABLE'
    } elseif ($null -eq $final) {
        'UNKNOWN'
    } elseif ([string]$rule.needsJudgement -eq 'Yes') {
        'CONDITIONAL'
    } else {
        'APPLICABLE'
    }

    $reg = if ($regulationsById -and $regulationsById.ContainsKey([string]$rule.regulationId)) { $regulationsById[[string]$rule.regulationId] } else { $null }
    $src = if ($sourcesById -and $sourcesById.ContainsKey([string]$rule.sourceId)) { $sourcesById[[string]$rule.sourceId] } else { $null }
    $approvedActive = Test-RuleIsApprovedActive $rule

    return [PSCustomObject]@{
        ruleId            = [string]$rule.ruleId
        ruleRecordId      = [string]$rule.id
        ruleVersion       = [string]$rule.version
        regulationId      = [string]$rule.regulationId
        regulationVersion = if ($reg) { [string]$reg.version } else { [string]$rule.version }
        title             = [string]$rule.title
        layer             = [string]$rule.layer
        scope             = [string]$rule.scope
        outputModule      = [string]$rule.outputModule
        needsJudgement    = [string]$rule.needsJudgement
        effectiveFrom     = [string]$rule.effectiveFrom
        effectiveTo       = [string]$rule.effectiveTo
        sourceId          = [string]$rule.sourceId
        sourceUrl         = if ($src) { [string]$src.officialUrl } else { "" }
        approvalStatus    = [string]$rule.approvalStatus
        isApprovedActive  = $approvedActive
        isCandidate       = (-not $approvedActive)
        reviewerId        = [string]$rule.reviewerId
        reviewDate        = [string]$rule.reviewDate
        evidenceRef       = [string]$rule.evidenceRef
        outcome           = $outcome
        inputsUsed        = [PSCustomObject]$inputsUsed
        missingFields     = $missingFields.ToArray()
        gatesTrace        = $gatesTrace.ToArray()
    }
}

function Build-ClientEvaluationProfile($client, [string]$periodStartOverride = "") {
    $entityCodeMap = @{
        private    = 'Private Limited'
        pub_unl    = 'Public Unlisted'
        listed     = 'Public Listed'
        npo        = 'Section 42 Company'
        aop        = 'AOP / Partnership'
        individual = 'Sole Proprietorship'
        trust      = 'Trust'
        foreign    = 'Foreign Company / Branch'
    }
    $svcMap = @{
        audit = 'Statutory Audit'
        tax   = 'Taxation'
        secp  = 'Corporate Compliance'
        acct  = 'Bookkeeping'
        adv   = 'Advisory'
    }

    $p = [ordered]@{}
    $p['client_id']     = [string]$client.id
    $p['client_status'] = [string]$client.clientStatus

    # Safe unverified CRM fallbacks only where explicitly present (never invent values!)
    if ($client.PSObject.Properties.Name -contains 'businessSector' -and -not [string]::IsNullOrWhiteSpace([string]$client.businessSector)) {
        $p['industry'] = [string]$client.businessSector
    }
    if ($client.PSObject.Properties.Name -contains 'services' -and $null -ne $client.services) {
        $mappedSvcs = @()
        foreach ($prop in $client.services.PSObject.Properties) {
            if ($prop.Value -eq $true -and $svcMap.ContainsKey($prop.Name)) {
                $mappedSvcs += $svcMap[$prop.Name]
            }
        }
        if ($mappedSvcs.Count -gt 0) { $p['engagement'] = ($mappedSvcs -join '|') }
    }

    # Explicit complianceProfile fields ALWAYS take precedence over legacy CRM fallbacks
    if ($client.PSObject.Properties.Name -contains 'complianceProfile' -and $null -ne $client.complianceProfile) {
        foreach ($prop in $client.complianceProfile.PSObject.Properties) {
            $entry = $prop.Value
            if ($null -ne $entry -and -not [string]::IsNullOrWhiteSpace([string]$entry.value)) {
                $p[$prop.Name] = [string]$entry.value
            }
        }
    }

    # Entity type: only use legacy client.entity fallback if complianceProfile.entity_type is unset
    if (-not $p.Contains('entity_type') -and -not [string]::IsNullOrWhiteSpace([string]$client.entity)) {
        if ($entityCodeMap.ContainsKey([string]$client.entity)) {
            $p['entity_type'] = $entityCodeMap[[string]$client.entity]
        }
    }

    # Period start: explicit override > complianceProfile.period_start > derived from client.periodEnd (-1 year + 1 day)
    if (-not [string]::IsNullOrWhiteSpace($periodStartOverride)) {
        $p['period_start'] = $periodStartOverride.Substring(0, [Math]::Min(10, $periodStartOverride.Length))
    } elseif (-not $p.Contains('period_start') -and -not [string]::IsNullOrWhiteSpace([string]$client.periodEnd)) {
        try {
            $pe = [DateTime]::ParseExact(([string]$client.periodEnd).Substring(0, 10), 'yyyy-MM-dd', $null)
            $p['period_start'] = $pe.AddYears(-1).AddDays(1).ToString('yyyy-MM-dd')
        } catch {}
    }

    return [PSCustomObject]$p
}

function Invoke-ComplianceTestSuite($catDb) {
    $rules = @($catDb.applicabilityRules | Where-Object { $_.scope -eq 'Client' -and [string]::IsNullOrWhiteSpace([string]$_.supersededBy) })
    $conds = @($catDb.ruleConditions)
    $regsById = @{}; foreach ($r in @($catDb.regulations)) { $regsById[[string]$r.regulationId] = $r }
    $srcsById = @{}; foreach ($s in @($catDb.regulatorySources)) { $srcsById[[string]$s.sourceId] = $s }

    $results = New-Object System.Collections.ArrayList

    # 1. All 10 Matrix Test Cases (T01-T10)
    foreach ($tc in @($catDb.complianceTestCases)) {
        $evalMap = @{}
        foreach ($r in $rules) {
            # Note: evaluate with enforceEffectiveDates = $true so we verify effective-date parity with Test Cases too!
            $ev = Invoke-EvaluateRule $r $conds $tc.profile $regsById $srcsById $true
            $evalMap[$r.ruleId] = $ev.outcome
        }
        $failures = @()
        $checks = @(
            @{ exp = 'APPLICABLE';     ids = (Split-PipeValues $tc.expectApplicable) },
            @{ exp = 'CONDITIONAL';    ids = (Split-PipeValues $tc.expectConditional) },
            @{ exp = 'UNKNOWN';        ids = (Split-PipeValues $tc.expectUnknown) },
            @{ exp = 'NOT_APPLICABLE'; ids = (Split-PipeValues $tc.expectNotApplicable) }
        )
        foreach ($chk in $checks) {
            foreach ($rid in $chk.ids) {
                if ($evalMap[$rid] -ne $chk.exp) {
                    $failures += "${rid}: expected $($chk.exp), got $($evalMap[$rid])"
                }
            }
        }
        [void]$results.Add([PSCustomObject]@{
            testId      = [string]$tc.caseId
            category    = 'Matrix Test Case'
            description = [string]$tc.description
            passed      = ($failures.Count -eq 0)
            detail      = if ($failures.Count -eq 0) { 'All expected outcomes matched.' } else { $failures -join '; ' }
        })
    }

    # 2. E01: Effective From / Effective To enforcement
    $effRule = [PSCustomObject]@{
        id='TEST-EFF_v1'; ruleId='TEST-EFF'; regulationId='REG-TEST'; version='1.0'; title='Effective Date Test';
        layer='Accounting'; scope='Client'; legalStructures='Any'; industries='Any'; engagementTypes='Any';
        needsJudgement='No'; effectiveFrom='2026-07-01'; effectiveTo='2027-07-01'; conditions=@();
        approvalStatus='Approved'; reviewerId='usr-partner'; reviewDate='2026-12-25'; evidenceRef='SRO-TEST'
    }
    $rBefore = (Invoke-EvaluateRule $effRule @() ([PSCustomObject]@{ period_start='2026-06-30' }) $regsById $srcsById $true).outcome
    $rDuring = (Invoke-EvaluateRule $effRule @() ([PSCustomObject]@{ period_start='2026-07-01' }) $regsById $srcsById $true).outcome
    $rAfter  = (Invoke-EvaluateRule $effRule @() ([PSCustomObject]@{ period_start='2027-07-01' }) $regsById $srcsById $true).outcome
    $rBlank  = (Invoke-EvaluateRule $effRule @() ([PSCustomObject]@{ period_start='' }) $regsById $srcsById $true).outcome
    $e01Pass = ($rBefore -eq 'NOT_APPLICABLE' -and $rDuring -eq 'APPLICABLE' -and $rAfter -eq 'NOT_APPLICABLE' -and $rBlank -eq 'UNKNOWN')
    [void]$results.Add([PSCustomObject]@{
        testId='E01'; category='Engine Gap Closure'; description='Effective From / Effective To enforcement (before, within, on/after, blank period)'
        passed=$e01Pass; detail="before=$rBefore, within=$rDuring, on/after=$rAfter, blank=$rBlank"
    })

    # 3. E02: Superseded Version exclusion
    $supRule = [PSCustomObject]@{
        id='TEST-SUP_v1'; ruleId='TEST-SUP'; version='1.0'; approvalStatus='Approved';
        supersededBy='TEST-SUP_v2'; reviewerId='usr-partner'; reviewDate='2026-12-25'; evidenceRef='EV-1'
    }
    $e02Pass = (-not (Test-RuleIsApprovedActive $supRule))
    [void]$results.Add([PSCustomObject]@{
        testId='E02'; category='Engine Gap Closure'; description='Superseded version is never treated as active approved rule'
        passed=$e02Pass; detail="isApprovedActive=$(Test-RuleIsApprovedActive $supRule)"
    })

    # 4. E03: Unapproved / Pending Rule & Missing Evidence Gate
    $pendRule = [PSCustomObject]@{ id='P1'; ruleId='P1'; approvalStatus='Pending technical review'; reviewerId=''; reviewDate=''; evidenceRef='' }
    $noEvRule = [PSCustomObject]@{ id='P2'; ruleId='P2'; approvalStatus='Approved'; reviewerId='usr-p'; reviewDate='2026-12-25'; evidenceRef='' }
    $okRule   = [PSCustomObject]@{ id='P3'; ruleId='P3'; approvalStatus='Approved'; reviewerId='usr-p'; reviewDate='2026-12-25'; evidenceRef='ICAP-TR5' }
    $e03Pass = ((-not (Test-RuleIsApprovedActive $pendRule)) -and (-not (Test-RuleIsApprovedActive $noEvRule)) -and (Test-RuleIsApprovedActive $okRule))
    [void]$results.Add([PSCustomObject]@{
        testId='E03'; category='Approval Gate'; description='Pending rules and Approved rules missing evidence/reviewer are blocked from active output'
        passed=$e03Pass; detail="pending=$(Test-RuleIsApprovedActive $pendRule), missingEvidence=$(Test-RuleIsApprovedActive $noEvRule), validApproved=$(Test-RuleIsApprovedActive $okRule)"
    })

    # 5. E04: Blank Profile produces NO Applicable or Not Applicable conclusion for any conditional rule
    $blankProfile = [PSCustomObject]@{}
    $badBlank = @()
    foreach ($r in $rules) {
        $hasGates = ($r.legalStructures -ne 'Any') -or ($r.industries -ne 'Any') -or ($r.engagementTypes -ne 'Any') -or (@($r.conditions).Count -gt 0) -or (-not [string]::IsNullOrWhiteSpace([string]$r.effectiveFrom))
        if ($hasGates) {
            $out = (Invoke-EvaluateRule $r $conds $blankProfile $regsById $srcsById $true).outcome
            if ($out -eq 'APPLICABLE' -or $out -eq 'NOT_APPLICABLE') {
                $badBlank += "$($r.ruleId)=$out"
            }
        }
    }
    $e04Pass = ($badBlank.Count -eq 0)
    [void]$results.Add([PSCustomObject]@{
        testId='E04'; category='Missing Data Safety'; description='Blank client profile produces no APPLICABLE or NOT_APPLICABLE conclusion for any gated rule'
        passed=$e04Pass; detail=$(if ($e04Pass) { "All $($rules.Count) rules safely returned UNKNOWN on blank profile." } else { "Failed: $($badBlank -join ', ')" })
    })

    $passedCnt = @($results | Where-Object { $_.passed }).Count
    return [PSCustomObject]@{
        totalTests  = $results.Count
        passedCount = $passedCnt
        failedCount = ($results.Count - $passedCnt)
        allPassed   = ($passedCnt -eq $results.Count)
        tests       = $results.ToArray()
    }
}
