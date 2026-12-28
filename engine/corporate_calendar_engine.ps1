# ============================================================================
# TFCO Corporate Compliance Module — Linked Annual & Event Calendar Engine
# Tanveer Faisal & Co., Chartered Accountants (Pakistan)
#
# Strict Rules:
#   1. Only Approved Binding corporate rules create confirmed deadlines/tasks.
#   2. Linked annual dates: Year-end -> AGM (first 16m / yearly 120d) -> Annual Return
#      & Financial Statements. Dependent dates are marked Provisional until actual AGM
#      date is entered, then recalculate automatically.
#   3. Separate rules for SMCs, no-AGM, no-change (Form 24 vs <= Rs 3M), and paid-up
#      capital threshold (<= Rs 10M accounts exemption).
#   4. Event intake flags late discovery when dateTfcoTold is already past deadline;
#      unconfirmed suggestions never trigger deadlines.
#   5. Idempotent: one task per client + obligation + period/event; never alters Filed/Completed.
# ============================================================================

function Test-CorpObligationApproved($obl) {
    if ($null -eq $obl) { return $false }
    if ([string]$obl.approvalStatus -ne 'Approved') { return $false }
    if (-not [string]::IsNullOrWhiteSpace([string]$obl.supersededBy)) { return $false }
    if ([string]$obl.sourceBindingType -ne 'Binding') { return $false }
    if ([string]::IsNullOrWhiteSpace([string]$obl.reviewerId)) { return $false }
    if ([string]::IsNullOrWhiteSpace([string]$obl.reviewDate)) { return $false }
    if ([string]::IsNullOrWhiteSpace([string]$obl.evidenceRef)) { return $false }
    return $true
}

function Test-CorpObligationApplicability($client, $obl) {
    $cp = if ($client.PSObject.Properties.Name -contains 'corporateProfile' -and $null -ne $client.corporateProfile) { $client.corporateProfile } else { $null }
    $ls = if ($cp -and $cp.legalStructure) { [string]$cp.legalStructure } else { "" }

    $allowed = @(([string]$obl.legalStructures).Split('|') | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' })
    if ($allowed.Count -gt 0 -and ($allowed -notcontains 'All')) {
        if ([string]::IsNullOrWhiteSpace($ls)) { return "UNKNOWN" }
        if ($allowed -notcontains $ls) { return "NOT_APPLICABLE" }
    }

    $paidUpKnown = ($cp -and $null -ne $cp.paidUpCapitalPkr -and "$($cp.paidUpCapitalPkr)" -ne "")
    $paidUp = if ($paidUpKnown) { [double]$cp.paidUpCapitalPkr } else { -1 }
    $noChg = if ($cp -and $cp.noChangeSinceLastReturn) { [string]$cp.noChangeSinceLastReturn } else { "Unknown" }

    switch ([string]$obl.obligationId) {
        'CORP-AR-NOCHG' {
            if ($noChg -eq 'No') { return "NOT_APPLICABLE" }
            if ($noChg -ne 'Yes') { return "UNKNOWN" }
            if ($ls -eq 'Single Member Company') { return "NOT_APPLICABLE" } # SMCs exempt when no change
            if (-not $paidUpKnown) { return "UNKNOWN" }
            if ($ls -eq 'Private Limited' -and $paidUp -le 3000000) { return "NOT_APPLICABLE" } # <= Rs 3M exempt
            return "APPLICABLE" # Larger private company -> Form 24
        }
        'CORP-FS-OTHER' {
            if ($ls -in @('Private Limited', 'Single Member Company')) {
                if (-not $paidUpKnown) { return "UNKNOWN" }
                if ($paidUp -le 10000000) { return "CONDITIONAL" } # <= Rs 10M generally exempt (verify exceptions)
            }
            return "APPLICABLE"
        }
        default {
            return "APPLICABLE"
        }
    }
}

function Invoke-GenerateCorporateCalendar($client, [int]$finYear, $corpDb, $crmDb, [bool]$syncCrmTasks = $false, [string]$actualAgmOverride = "") {
    $nowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    $cp = if ($client.PSObject.Properties.Name -contains 'corporateProfile' -and $null -ne $client.corporateProfile) { $client.corporateProfile } else { $null }
    $inScope = if ($cp -and $cp.PSObject.Properties.Name -contains 'inTfcoCorporateScope') { [bool]$cp.inTfcoCorporateScope } else { ($null -ne $client.services -and $client.services.secp -eq $true) }

    $approvedObls = @($corpDb.corporateObligations | Where-Object { Test-CorpObligationApproved $_ })
    $existing = New-Object System.Collections.ArrayList
    foreach ($it in @($corpDb.corporateCalendarItems)) { [void]$existing.Add($it) }

    $added = 0; $updated = 0; $preservedFiled = 0; $crmTasksCreated = 0
    $periodTag = "FY-$finYear"

    # Determine year-end date for FY-$finYear
    $yeStr = if ($cp -and $cp.yearEnd) { [string]$cp.yearEnd } elseif ($client.periodEnd) { [string]$client.periodEnd } else { "${finYear}-06-30" }
    try {
        $yeDt = [DateTime]::ParseExact($yeStr.Substring(0, 10), 'yyyy-MM-dd', $null)
        $yeDt = [DateTime]::new($finYear, $yeDt.Month, [Math]::Min($yeDt.Day, [DateTime]::DaysInMonth($finYear, $yeDt.Month)))
    } catch { $yeDt = [DateTime]::new($finYear, 6, 30) }

    # Check if an Actual AGM Held event is recorded for this client/year
    $actualAgmDate = $actualAgmOverride
    if ([string]::IsNullOrWhiteSpace($actualAgmDate)) {
        $agmEvt = @($corpDb.corporateEvents | Where-Object { $_.clientId -eq $client.id -and $_.eventType -eq 'Actual AGM Held' -and (-not $_.isSuggestion -or -not [string]::IsNullOrWhiteSpace([string]$_.confirmedBy)) -and [string]$_.eventDate -like "$finYear*" }) | Sort-Object eventDate -Descending | Select-Object -First 1
        if ($agmEvt) { $actualAgmDate = [string]$agmEvt.eventDate }
    }

    # Calculate statutory AGM due date (First AGM within 16 months of incorporation; else yearly within 120 days of year-end)
    $isFirstAgm = $false
    $statAgmDt = $yeDt.AddDays(120)
    $incStr = if ($cp -and $cp.incorporationDate) { [string]$cp.incorporationDate } else { [string]$client.incorporationDate }
    $lastAgm = if ($cp -and $cp.lastAgmDate) { [string]$cp.lastAgmDate } else { "" }
    if ([string]::IsNullOrWhiteSpace($lastAgm) -and -not [string]::IsNullOrWhiteSpace($incStr)) {
        try {
            $incDt = [DateTime]::ParseExact($incStr.Substring(0, 10), 'yyyy-MM-dd', $null)
            if ($incDt.Year -ge ($finYear - 2)) {
                $statAgmDt = $incDt.AddMonths(16)
                $isFirstAgm = $true
            }
        } catch {}
    }

    # Check Registrar / SECP extension for AGM
    $agmExt = @($corpDb.corporateExtensions | Where-Object { ($_.clientId -eq $client.id -or [string]::IsNullOrWhiteSpace([string]$_.clientId)) -and $_.obligationId -eq 'CORP-AGM-HELD' -and $_.period -eq $periodTag }) | Select-Object -First 1
    $agmExtDate = if ($agmExt) { [string]$agmExt.extendedDueDate } else { "" }
    $agmBaseStr = if (-not [string]::IsNullOrWhiteSpace($actualAgmDate)) { $actualAgmDate } elseif ($agmExtDate) { $agmExtDate } else { $statAgmDt.ToString('yyyy-MM-dd') }
    $agmBaseDt  = [DateTime]::ParseExact($agmBaseStr.Substring(0, 10), 'yyyy-MM-dd', $null)
    $isAgmProvisional = [string]::IsNullOrWhiteSpace($actualAgmDate)

    function Upsert-CorpCalItem($obl, [string]$perOrEvtId, [string]$app, [string]$statDue, [string]$extDue, [string]$extRef, [bool]$isProv) {
        $effDue = if ($extDue) { $extDue } else { $statDue }
        $match = $null
        foreach ($ex in $existing) {
            if ($ex.clientId -eq $client.id -and $ex.obligationId -eq $obl.obligationId -and $ex.periodOrEventId -eq $perOrEvtId) {
                $match = $ex; break
            }
        }
        $dueStat = if (Get-Command Get-CalculatedDueStatus -ErrorAction SilentlyContinue) {
            Get-CalculatedDueStatus $effDue $(if ($match) { $match.workStatus } else { "Not Started" }) $(if ($match) { $match.filingDate } else { "" })
        } else { "Upcoming" }

        if ($null -ne $match) {
            if ($match.workStatus -in @('Filed', 'Resubmitted', 'Completed')) {
                $script:preservedFiled++; return
            }
            $match | Add-Member -NotePropertyName "obligationVersion" -NotePropertyValue $obl.version -Force
            $match | Add-Member -NotePropertyName "applicability"     -NotePropertyValue $app         -Force
            $match | Add-Member -NotePropertyName "isProvisional"     -NotePropertyValue $isProv      -Force
            $match | Add-Member -NotePropertyName "statutoryDueDate"  -NotePropertyValue $statDue     -Force
            $match | Add-Member -NotePropertyName "extendedDueDate"   -NotePropertyValue $extDue      -Force
            $match | Add-Member -NotePropertyName "extensionRef"      -NotePropertyValue $extRef      -Force
            $match | Add-Member -NotePropertyName "dueStatus"         -NotePropertyValue $dueStat     -Force
            $match | Add-Member -NotePropertyName "updatedAt"         -NotePropertyValue $nowUtc      -Force
            $script:updated++
        } else {
            $calId = "CCAL-$($client.id)-$($obl.obligationId)-$perOrEvtId"
            $crmTaskId = ""
            if ($syncCrmTasks -and $inScope -and $app -eq 'APPLICABLE' -and $null -ne $crmDb) {
                $exTask = @($crmDb.tasks | Where-Object { $_.corpCalendarId -eq $calId }) | Select-Object -First 1
                if ($null -eq $exTask) {
                    $crmTaskId = "tsk-corp-" + ([Guid]::NewGuid().ToString("N").Substring(0, 8))
                    $tList = New-Object System.Collections.ArrayList
                    foreach ($tk in @($crmDb.tasks)) { [void]$tList.Add($tk) }
                    [void]$tList.Add([PSCustomObject]@{
                        id = $crmTaskId; clientId = $client.id;
                        title = "[$($obl.formName)] $($obl.title) ($perOrEvtId)";
                        category = "SECP Compliance"; priority = "High"; dueDate = $effDue;
                        status = "Not Started"; progressPct = 0; sourceModule = "Corporate (SECP)";
                        corpCalendarId = $calId; createdAt = $nowUtc
                    })
                    $crmDb | Add-Member -NotePropertyName "tasks" -NotePropertyValue $tList.ToArray() -Force
                    $script:crmTasksCreated++
                } else { $crmTaskId = [string]$exTask.id }
            }
            $intTarget = try { ([DateTime]::ParseExact($effDue.Substring(0, 10), 'yyyy-MM-dd', $null)).AddDays(-5).ToString('yyyy-MM-dd') } catch { $effDue }
            [void]$existing.Add([PSCustomObject]@{
                calendarId           = $calId
                clientId             = [string]$client.id
                clientName           = [string]$client.name
                obligationId         = [string]$obl.obligationId
                obligationVersion    = [string]$obl.version
                category             = [string]$obl.category
                actionType           = [string]$obl.actionType
                formName             = [string]$obl.formName
                title                = [string]$obl.title
                periodOrEventId      = $perOrEvtId
                inTfcoScope          = $inScope
                crmTaskId            = $crmTaskId
                assignedEmployeeId   = ""
                assignedEmployeeName = ""
                isProvisional        = $isProv
                statutoryDueDate     = $statDue
                extendedDueDate      = $extDue
                extensionRef         = $extRef
                internalTargetDate   = $intTarget
                applicability        = $app
                dueStatus            = $dueStat
                workStatus           = "Not Started"
                acknowledgementRef   = ""
                filingDate           = ""
                evidenceFileRef      = ""
                filedBy              = ""
                managementApprovedBy = ""
                completedApprovedBy  = ""
                createdAt            = $nowUtc
                updatedAt            = $nowUtc
            })
            $script:added++
        }
    }

    # 1. Annual Approved Obligations (linked Year-End -> AGM -> Annual Return / FS)
    foreach ($obl in ($approvedObls | Where-Object { $_.category -eq 'Annual' })) {
        $app = Test-CorpObligationApplicability $client $obl
        if ($app -eq 'NOT_APPLICABLE') { continue }
        $f = [string]$obl.deadlineFormula
        if ($f -eq 'AGM_16M_OR_120D') {
            Upsert-CorpCalItem $obl $periodTag $app ($statAgmDt.ToString('yyyy-MM-dd')) $agmExtDate $(if ($agmExt) { [string]$agmExt.referenceNo } else { "" }) $false
        } elseif ($f -eq 'DAYS_AFTER_AGM_30') {
            Upsert-CorpCalItem $obl $periodTag $app ($agmBaseDt.AddDays(30).ToString('yyyy-MM-dd')) "" "" $isAgmProvisional
        } elseif ($f -eq 'DAYS_AFTER_AGM_15') {
            Upsert-CorpCalItem $obl $periodTag $app ($agmBaseDt.AddDays(15).ToString('yyyy-MM-dd')) "" "" $isAgmProvisional
        } elseif ($f -eq 'DAYS_AFTER_DEC31_30') {
            # Applicable when no AGM held for calendar year
            if ([string]::IsNullOrWhiteSpace($actualAgmDate)) {
                Upsert-CorpCalItem $obl $periodTag $app ([DateTime]::new($finYear + 1, 1, 30).ToString('yyyy-MM-dd')) "" "" $false
            }
        } elseif ($f -eq 'NO_CHANGE_FORM24') {
            Upsert-CorpCalItem $obl $periodTag $app ($agmBaseDt.AddDays(30).ToString('yyyy-MM-dd')) "" "" $isAgmProvisional
        }
    }

    # 2. Event-Based Approved Obligations (triggered ONLY by confirmed corporateEvents!)
    $clientEvts = @($corpDb.corporateEvents | Where-Object { $_.clientId -eq $client.id -and (-not $_.isSuggestion -or -not [string]::IsNullOrWhiteSpace([string]$_.confirmedBy)) })
    foreach ($ev in $clientEvts) {
        foreach ($obl in ($approvedObls | Where-Object { $_.category -eq 'Event' })) {
            if ([string]$obl.triggerEvent -ne [string]$ev.eventType) { continue }
            $app = Test-CorpObligationApplicability $client $obl
            if ($app -eq 'NOT_APPLICABLE') { continue }
            if ([string]$obl.deadlineFormula -eq 'EVENT_PLUS_15D') {
                try {
                    $evDt = [DateTime]::ParseExact(([string]$ev.eventDate).Substring(0, 10), 'yyyy-MM-dd', $null)
                    Upsert-CorpCalItem $obl ([string]$ev.eventId) $app ($evDt.AddDays(15).ToString('yyyy-MM-dd')) "" "" $false
                } catch {}
            }
        }
    }

    $corpDb | Add-Member -NotePropertyName "corporateCalendarItems" -NotePropertyValue $existing.ToArray() -Force
    return [PSCustomObject]@{
        clientId          = [string]$client.id
        finYear           = $finYear
        approvedRulesUsed = $approvedObls.Count
        isFirstAgm        = $isFirstAgm
        isAgmProvisional  = $isAgmProvisional
        added             = $added
        updated           = $updated
        preservedFiled    = $preservedFiled
        crmTasksCreated   = $crmTasksCreated
    }
}
