# ============================================================================
# TFCO Tax Compliance Module — Deterministic Due-Date & Calendar Engine
# Tanveer Faisal & Co., Chartered Accountants (Pakistan)
#
# Strict Rules:
#   1. Only Approved obligations (Rank 1/2, reviewer + date + evidence, not superseded)
#      may create calendar deadlines or tasks.
#   2. Code calculates dates deterministically; never an LLM.
#   3. Keeps statutoryDueDate, extendedDueDate, and internalTargetDate separate.
#   4. Keeps workStatus, dueStatus (calculated), and applicability separate.
#   5. Applies holiday shifts ONLY when a cited holidayRule is configured on the obligation.
#   6. Applies extensions ONLY within their exact class, period, jurisdiction & clientId scope.
#   7. Idempotent regeneration: never duplicates tasks and never alters already-filed periods.
# ============================================================================

function Test-TaxObligationApproved($obl) {
    if ($null -eq $obl) { return $false }
    if ([string]$obl.approvalStatus -ne 'Approved') { return $false }
    if (-not [string]::IsNullOrWhiteSpace([string]$obl.supersededBy)) { return $false }
    if ([string]::IsNullOrWhiteSpace([string]$obl.reviewerId)) { return $false }
    if ([string]::IsNullOrWhiteSpace([string]$obl.reviewDate)) { return $false }
    if ([string]::IsNullOrWhiteSpace([string]$obl.evidenceRef)) { return $false }
    if ([int]$obl.sourceRank -ge 3) { return $false }
    return $true
}

function Apply-HolidayShift([DateTime]$dt, [string]$holidayRule, [string[]]$publicHolidays = @()) {
    # Apply holiday shift ONLY where a cited provision or notification allows it!
    if ([string]::IsNullOrWhiteSpace($holidayRule)) { return $dt }
    $cur = $dt
    while ($cur.DayOfWeek -eq [DayOfWeek]::Saturday -or $cur.DayOfWeek -eq [DayOfWeek]::Sunday -or ($publicHolidays -contains $cur.ToString('yyyy-MM-dd'))) {
        if ($holidayRule -imatch 'previous|prior|before') { $cur = $cur.AddDays(-1) }
        else { $cur = $cur.AddDays(1) } # Default: next working day (e.g. General Clauses Act s.10)
    }
    return $cur
}

function Get-CalculatedDueStatus([string]$effectiveDueDate, [string]$workStatus, [string]$filedOrPaidDate, [string]$todayIso = "") {
    if ([string]::IsNullOrWhiteSpace($effectiveDueDate)) { return "Pending Verification" }
    if ([string]::IsNullOrWhiteSpace($todayIso)) { $todayIso = (Get-Date).ToString('yyyy-MM-dd') }
    try {
        $due   = [DateTime]::ParseExact($effectiveDueDate.Substring(0, 10), 'yyyy-MM-dd', $null)
        $today = [DateTime]::ParseExact($todayIso.Substring(0, 10), 'yyyy-MM-dd', $null)
        if ($workStatus -in @('Filed or Paid', 'Completed') -and -not [string]::IsNullOrWhiteSpace($filedOrPaidDate)) {
            $filed = [DateTime]::ParseExact($filedOrPaidDate.Substring(0, 10), 'yyyy-MM-dd', $null)
            if ($filed -gt $due) { return "Filed Late" }
            return "On Time"
        }
        if ($today -gt $due) { return "Overdue" }
        if ($today -eq $due) { return "Due Today" }
        return "Upcoming"
    } catch {
        return "Upcoming"
    }
}

function Test-TaxObligationApplicability($client, $obl) {
    # Deterministic 3-valued check: APPLICABLE | CONDITIONAL | UNKNOWN | NOT_APPLICABLE
    $tp = if ($client.PSObject.Properties.Name -contains 'taxProfile' -and $null -ne $client.taxProfile) { $client.taxProfile } else { $null }
    $cat = if ($tp -and -not [string]::IsNullOrWhiteSpace([string]$tp.taxpayerCategory)) { [string]$tp.taxpayerCategory } else { "" }

    # 1. Taxpayer Category gate
    $allowedCats = @(([string]$obl.taxpayerCategories).Split('|') | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' })
    if ($allowedCats.Count -gt 0 -and ($allowedCats -notcontains 'All') -and ($allowedCats -notcontains 'Any')) {
        if ([string]::IsNullOrWhiteSpace($cat)) { return "UNKNOWN" }
        if ($allowedCats -notcontains $cat) { return "NOT_APPLICABLE" }
    }

    $ntn = if ($tp -and $tp.ntn) { [string]$tp.ntn } else { [string]$client.ntn }
    $strn = if ($tp -and $tp.federalStrn) { [string]$tp.federalStrn } else { [string]$client.strn }
    $ictReg = if ($tp -and $tp.ictServicesReg) { [string]$tp.ictServicesReg } else { "" }
    $provRegs = if ($tp -and $tp.provincialRegs) { @($tp.provincialRegs) } else { @() }
    $wht = if ($tp -and $tp.withholdingAgent) { [string]$tp.withholdingAgent } else { "Unknown" }

    # 2. Registration / Jurisdiction gate (missing info -> UNKNOWN, never NOT_APPLICABLE)
    switch ([string]$obl.taxType) {
        'Income Tax' {
            if ([string]$obl.obligationId -like 'TAX-IT-WHT-*') {
                if ($wht -eq 'No') { return "NOT_APPLICABLE" }
                if ($wht -ne 'Yes') { return "UNKNOWN" }
            }
            if ([string]::IsNullOrWhiteSpace($ntn)) { return "UNKNOWN" }
            # Distinguish special vs normal company return year-end
            if ($obl.obligationId -in @('TAX-IT-RET-SPEC', 'TAX-IT-RET-NORM')) {
                $yeStr = if ($tp -and $tp.taxYearEnd) { [string]$tp.taxYearEnd } else { [string]$client.periodEnd }
                if ([string]::IsNullOrWhiteSpace($yeStr)) { return "UNKNOWN" }
                try {
                    $yeMonth = ([DateTime]::ParseExact($yeStr.Substring(0, 10), 'yyyy-MM-dd', $null)).Month
                    $isCompany = $cat -in @('Private Limited','Single Member Company','Public Unlisted','Public Listed','NPO / Section 42','Foreign Company / Branch')
                    if ($obl.obligationId -eq 'TAX-IT-RET-NORM') {
                        if (-not $isCompany) { return "NOT_APPLICABLE" }
                        if ($yeMonth -ge 1 -and $yeMonth -le 6) { return "APPLICABLE" } else { return "NOT_APPLICABLE" }
                    } else {
                        # TAX-IT-RET-SPEC: Individuals, AOPs, Trust, OR companies with year ending Jul-Dec
                        if (-not $isCompany) { return "APPLICABLE" }
                        if ($yeMonth -ge 7 -and $yeMonth -le 12) { return "APPLICABLE" } else { return "NOT_APPLICABLE" }
                    }
                } catch { return "UNKNOWN" }
            }
            return "APPLICABLE"
        }
        'Sales Tax' {
            if (-not [string]::IsNullOrWhiteSpace($strn)) { return "APPLICABLE" }
            return "UNKNOWN"
        }
        'ICT Services Tax' {
            if (-not [string]::IsNullOrWhiteSpace($ictReg)) { return "APPLICABLE" }
            $locs = if ($tp -and $tp.operatingLocations) { [string]$tp.operatingLocations } else { "" }
            if ([string]::IsNullOrWhiteSpace($locs)) { return "UNKNOWN" }
            if ($locs -imatch 'ICT|Islamabad') { return "UNKNOWN" }
            return "NOT_APPLICABLE"
        }
        'Provincial Sales Tax' {
            $jur = [string]$obl.jurisdiction
            $hasProv = @($provRegs | Where-Object { $_.authority -like "*$jur*" -and -not [string]::IsNullOrWhiteSpace([string]$_.regNo) }).Count -gt 0
            if ($hasProv) { return "APPLICABLE" }
            $locs = if ($tp -and $tp.operatingLocations) { [string]$tp.operatingLocations } else { "" }
            if ([string]::IsNullOrWhiteSpace($locs)) { return "UNKNOWN" }
            if ($locs -imatch [regex]::Escape($jur)) { return "UNKNOWN" }
            return "NOT_APPLICABLE"
        }
        default {
            return "CONDITIONAL"
        }
    }
}

function Expand-TaxPeriodDueDates($obl, [int]$taxYear, [string[]]$publicHolidays = @()) {
    # Tax Year e.g. 2027 runs 2026-07-01 to 2027-06-30
    $prevYr = $taxYear - 1
    $formula = [string]$obl.dueDateFormula
    $hol = [string]$obl.holidayRule
    $out = New-Object System.Collections.ArrayList

    function Add-Period([string]$periodLabel, [DateTime]$rawDue) {
        $adj = Apply-HolidayShift $rawDue $hol $publicHolidays
        [void]$out.Add([PSCustomObject]@{
            taxPeriod        = $periodLabel
            statutoryDueDate = $adj.ToString('yyyy-MM-dd')
            internalTarget   = $adj.AddDays(-5).ToString('yyyy-MM-dd')
        })
    }

    switch ($formula) {
        'ANNUAL_SEP_30' {
            Add-Period "TY-$taxYear" ([DateTime]::new($taxYear, 9, 30))
        }
        'ANNUAL_DEC_31' {
            Add-Period "TY-$taxYear" ([DateTime]::new($taxYear, 12, 31))
        }
        'QTR_ADV_CO' {
            Add-Period "TY-$taxYear-Q1" ([DateTime]::new($prevYr, 9, 25))
            Add-Period "TY-$taxYear-Q2" ([DateTime]::new($prevYr, 12, 25))
            Add-Period "TY-$taxYear-Q3" ([DateTime]::new($taxYear, 3, 25))
            Add-Period "TY-$taxYear-Q4" ([DateTime]::new($taxYear, 6, 15))
        }
        'QTR_ADV_IND' {
            Add-Period "TY-$taxYear-Q1" ([DateTime]::new($prevYr, 9, 15))
            Add-Period "TY-$taxYear-Q2" ([DateTime]::new($prevYr, 12, 15))
            Add-Period "TY-$taxYear-Q3" ([DateTime]::new($taxYear, 3, 15))
            Add-Period "TY-$taxYear-Q4" ([DateTime]::new($taxYear, 6, 15))
        }
        'QTR_FOLLOWING_20' {
            Add-Period "TY-$taxYear-Q1" ([DateTime]::new($prevYr, 10, 20))
            Add-Period "TY-$taxYear-Q2" ([DateTime]::new($taxYear, 1, 20))
            Add-Period "TY-$taxYear-Q3" ([DateTime]::new($taxYear, 4, 20))
            Add-Period "TY-$taxYear-Q4" ([DateTime]::new($taxYear, 7, 20))
        }
        'MONTHLY_FOLLOWING_15' {
            for ($m = 0; $m -lt 12; $m++) {
                $pStart = ([DateTime]::new($prevYr, 7, 1)).AddMonths($m)
                $dueDt  = $pStart.AddMonths(1)
                Add-Period $pStart.ToString('yyyy-MM') ([DateTime]::new($dueDt.Year, $dueDt.Month, 15))
            }
        }
        'MONTHLY_FOLLOWING_18' {
            for ($m = 0; $m -lt 12; $m++) {
                $pStart = ([DateTime]::new($prevYr, 7, 1)).AddMonths($m)
                $dueDt  = $pStart.AddMonths(1)
                Add-Period $pStart.ToString('yyyy-MM') ([DateTime]::new($dueDt.Year, $dueDt.Month, 18))
            }
        }
        default {
            # Unconfigured formula -> no invented date!
        }
    }
    return $out.ToArray()
}

function Find-MatchingExtension($extensions, [string]$clientId, [string]$taxpayerCategory, $obl, [string]$taxPeriod) {
    $best = $null
    foreach ($ext in @($extensions)) {
        # Client-specific extension MUST NOT apply to any other client!
        if (-not [string]::IsNullOrWhiteSpace([string]$ext.clientId) -and [string]$ext.clientId -ne $clientId) { continue }
        # Obligation match
        $eObls = @($ext.obligationIds)
        if ($eObls.Count -gt 0 -and ($eObls -notcontains [string]$obl.obligationId)) { continue }
        # Tax period match
        $ePers = @($ext.taxPeriods)
        if ($ePers.Count -gt 0 -and ($ePers -notcontains $taxPeriod)) { continue }
        # Jurisdiction match
        if (-not [string]::IsNullOrWhiteSpace([string]$ext.jurisdiction) -and [string]$ext.jurisdiction -ne 'All' -and [string]$ext.jurisdiction -ne [string]$obl.jurisdiction) { continue }
        # Taxpayer category match
        $eCats = @(([string]$ext.taxpayerCategories).Split('|') | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' })
        if ($eCats.Count -gt 0 -and ($eCats -notcontains 'All') -and ($eCats -notcontains $taxpayerCategory)) { continue }

        # Single-client extension takes precedence over general extension
        if ($null -eq $best -or -not [string]::IsNullOrWhiteSpace([string]$ext.clientId)) {
            $best = $ext
        }
    }
    return $best
}

function Invoke-GenerateTaxCalendar($client, [int]$taxYear, $taxDb, $crmDb, [bool]$syncCrmTasks = $false, [string[]]$publicHolidays = @()) {
    $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    $tp = if ($client.PSObject.Properties.Name -contains 'taxProfile' -and $null -ne $client.taxProfile) { $client.taxProfile } else { $null }
    $cat = if ($tp -and $tp.taxpayerCategory) { [string]$tp.taxpayerCategory } else { "" }
    $inScopeDefault = ($null -ne $client.services -and $client.services.PSObject.Properties.Name -contains 'tax' -and $client.services.tax -eq $true)

    $existingItems = New-Object System.Collections.ArrayList
    foreach ($it in @($taxDb.taxCalendarItems)) { [void]$existingItems.Add($it) }

    $added = 0; $updated = 0; $preservedFiled = 0; $crmTasksCreated = 0

    $approvedObls = @($taxDb.taxObligations | Where-Object { Test-TaxObligationApproved $_ })

    foreach ($obl in $approvedObls) {
        $app = Test-TaxObligationApplicability $client $obl
        if ($app -eq 'NOT_APPLICABLE') { continue }

        $periods = Expand-TaxPeriodDueDates $obl $taxYear $publicHolidays
        foreach ($per in $periods) {
            $ext = Find-MatchingExtension $taxDb.taxExtensions ([string]$client.id) $cat $obl $per.taxPeriod
            $extDate = if ($ext) { [string]$ext.extendedDueDate } else { "" }
            $extRef  = if ($ext) { [string]$ext.referenceNo } else { "" }
            $effDue  = if ($extDate) { $extDate } else { $per.statutoryDueDate }

            # Idempotency check: match existing Original item by (clientId, obligationId, taxPeriod, returnType='Original')
            $match = $null
            foreach ($ex in $existingItems) {
                if ($ex.clientId -eq $client.id -and $ex.obligationId -eq $obl.obligationId -and $ex.taxPeriod -eq $per.taxPeriod -and $ex.returnType -eq 'Original') {
                    $match = $ex; break
                }
            }

            if ($null -ne $match) {
                # NEVER alter already-filed or completed periods!
                if ($match.workStatus -in @('Filed or Paid', 'Completed')) {
                    $preservedFiled++
                    continue
                }
                $match | Add-Member -NotePropertyName "obligationVersion" -NotePropertyValue $obl.version          -Force
                $match | Add-Member -NotePropertyName "applicability"     -NotePropertyValue $app                  -Force
                $match | Add-Member -NotePropertyName "statutoryDueDate"  -NotePropertyValue $per.statutoryDueDate -Force
                $match | Add-Member -NotePropertyName "extendedDueDate"   -NotePropertyValue $extDate              -Force
                $match | Add-Member -NotePropertyName "extensionRef"      -NotePropertyValue $extRef               -Force
                $match | Add-Member -NotePropertyName "dueStatus"         -NotePropertyValue (Get-CalculatedDueStatus $effDue $match.workStatus $match.filedOrPaidDate) -Force
                $match | Add-Member -NotePropertyName "updatedAt"         -NotePropertyValue $nowUtc               -Force
                $updated++
            } else {
                $calId = "TCAL-$($client.id)-$($obl.obligationId)-$($per.taxPeriod)-ORIG"
                $crmTaskId = ""
                if ($syncCrmTasks -and $inScopeDefault -and $app -eq 'APPLICABLE' -and $null -ne $crmDb) {
                    $existingTask = @($crmDb.tasks | Where-Object { $_.taxCalendarId -eq $calId }) | Select-Object -First 1
                    if ($null -eq $existingTask) {
                        $crmTaskId = "tsk-tax-" + ([Guid]::NewGuid().ToString("N").Substring(0, 8))
                        $tList = New-Object System.Collections.ArrayList
                        foreach ($tk in @($crmDb.tasks)) { [void]$tList.Add($tk) }
                        [void]$tList.Add([PSCustomObject]@{
                            id            = $crmTaskId
                            clientId      = $client.id
                            title         = "[$($obl.dutyType)] $($obl.title) ($($per.taxPeriod))"
                            category      = "Tax Compliance"
                            priority      = "High"
                            dueDate       = $effDue
                            status        = "Not Started"
                            progressPct   = 0
                            sourceModule  = "Tax Compliance"
                            taxCalendarId = $calId
                            createdAt     = $nowUtc
                        })
                        $crmDb | Add-Member -NotePropertyName "tasks" -NotePropertyValue $tList.ToArray() -Force
                        $crmTasksCreated++
                    } else {
                        $crmTaskId = [string]$existingTask.id
                    }
                }
                [void]$existingItems.Add([PSCustomObject]@{
                    calendarId          = $calId
                    clientId            = [string]$client.id
                    clientName          = [string]$client.name
                    obligationId        = [string]$obl.obligationId
                    obligationVersion   = [string]$obl.version
                    taxType             = [string]$obl.taxType
                    dutyType            = [string]$obl.dutyType
                    title               = [string]$obl.title
                    authority           = [string]$obl.authority
                    jurisdiction        = [string]$obl.jurisdiction
                    taxPeriod           = [string]$per.taxPeriod
                    returnType          = "Original"
                    parentCalendarId    = ""
                    inTfcoScope         = $inScopeDefault
                    crmTaskId           = $crmTaskId
                    assignedEmployeeId  = ""
                    assignedEmployeeName = ""
                    applicability       = $app
                    statutoryDueDate    = $per.statutoryDueDate
                    extendedDueDate     = $extDate
                    extensionRef        = $extRef
                    internalTargetDate  = $per.internalTarget
                    dueStatus           = (Get-CalculatedDueStatus $effDue "Not Started" "")
                    workStatus          = "Not Started"
                    calendarConfirmedBy = ""
                    calendarConfirmedAt = ""
                    receiptType         = ""
                    filingReferenceNo   = ""
                    filedOrPaidDate     = ""
                    evidenceFileRef     = ""
                    filedBy             = ""
                    completedApprovedBy = ""
                    completedApprovedAt = ""
                    createdAt           = $nowUtc
                    updatedAt           = $nowUtc
                })
                $added++
            }
        }
    }

    $taxDb | Add-Member -NotePropertyName "taxCalendarItems" -NotePropertyValue $existingItems.ToArray() -Force
    return [PSCustomObject]@{
        clientId          = [string]$client.id
        taxYear           = $taxYear
        approvedOblsUsed  = $approvedObls.Count
        added             = $added
        updated           = $updated
        preservedFiled    = $preservedFiled
        crmTasksCreated   = $crmTasksCreated
    }
}
