param(
    [string]$BaseUrl = "http://localhost:8080",
    [string]$DbPath  = "D:\CRM_TFCO\data\database.json",
    [string]$OutDir  = "D:\CRM_TFCO\migrations",
    [string]$DocsDir = "D:\CRM_TFCO\docs"
)

$ErrorActionPreference = "Stop"
. "D:\CRM_TFCO\engine\tax_calendar_engine.ps1"

$nowIso = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$adminLogin = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}'
$hdr = @{ 'X-Auth-Token' = $adminLogin.token }

$results = New-Object System.Collections.ArrayList

# Test 1: All 11+ Taxpayer Categories, Multi-Province, ICT & Incomplete Registration
$testObls = @(
    [PSCustomObject]@{ obligationId="TAX-IT-RET-SPEC"; version="1.0"; taxType="Income Tax"; dutyType="Filing"; title="Spec/Ind/AOP Return"; authority="FBR"; jurisdiction="Federal"; taxpayerCategories="Individual|AOP / Partnership|Private Limited|Public Listed|NPO / Section 42"; dueDateFormula="ANNUAL_SEP_30"; holidayRule=""; approvalStatus="Approved"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="ITO s.118"; sourceRank=1; supersededBy=$null },
    [PSCustomObject]@{ obligationId="TAX-IT-RET-NORM"; version="1.0"; taxType="Income Tax"; dutyType="Filing"; title="Co June Return"; authority="FBR"; jurisdiction="Federal"; taxpayerCategories="Private Limited|Public Listed|NPO / Section 42"; dueDateFormula="ANNUAL_DEC_31"; holidayRule=""; approvalStatus="Approved"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="ITO s.118"; sourceRank=1; supersededBy=$null },
    [PSCustomObject]@{ obligationId="TAX-ST-PAY-FED";  version="1.0"; taxType="Sales Tax";  dutyType="Payment"; title="Fed ST Pay"; authority="FBR"; jurisdiction="Federal"; taxpayerCategories="All"; dueDateFormula="MONTHLY_FOLLOWING_15"; holidayRule="Next Working Day"; approvalStatus="Approved"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="STA s.6"; sourceRank=1; supersededBy=$null },
    [PSCustomObject]@{ obligationId="TAX-ICT-RET";     version="1.0"; taxType="ICT Services Tax"; dutyType="Filing"; title="ICT Return"; authority="FBR"; jurisdiction="ICT"; taxpayerCategories="All"; dueDateFormula="MONTHLY_FOLLOWING_18"; holidayRule=""; approvalStatus="Approved"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="ICT Ord 2001"; sourceRank=1; supersededBy=$null },
    [PSCustomObject]@{ obligationId="TAX-PRA-RET";     version="1.0"; taxType="Provincial Sales Tax"; dutyType="Filing"; title="PRA Return"; authority="PRA"; jurisdiction="Punjab"; taxpayerCategories="All"; dueDateFormula="MONTHLY_FOLLOWING_18"; holidayRule=""; approvalStatus="Approved"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="PSTS 2012"; sourceRank=1; supersededBy=$null },
    [PSCustomObject]@{ obligationId="TAX-SRB-RET";     version="1.0"; taxType="Provincial Sales Tax"; dutyType="Filing"; title="SRB Return"; authority="SRB"; jurisdiction="Sindh"; taxpayerCategories="All"; dueDateFormula="MONTHLY_FOLLOWING_18"; holidayRule=""; approvalStatus="Approved"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="SSTS 2011"; sourceRank=1; supersededBy=$null }
)

$cInd  = [PSCustomObject]@{ id="T-IND"; name="Individual"; services=[PSCustomObject]@{tax=$true}; taxProfile=[PSCustomObject]@{ ntn="101"; taxpayerCategory="Individual"; taxYearEnd="2027-06-30"; operatingLocations="Punjab" } }
$cAop  = [PSCustomObject]@{ id="T-AOP"; name="AOP"; services=[PSCustomObject]@{tax=$true}; taxProfile=[PSCustomObject]@{ ntn="102"; taxpayerCategory="AOP / Partnership"; taxYearEnd="2027-06-30"; operatingLocations="Sindh" } }
$cSpec = [PSCustomObject]@{ id="T-SPEC"; name="Special Year Co"; services=[PSCustomObject]@{tax=$true}; taxProfile=[PSCustomObject]@{ ntn="103"; federalStrn="ST-1"; taxpayerCategory="Private Limited"; taxYearEnd="2026-12-31"; operatingLocations="Punjab, Sindh, ICT"; ictServicesReg="ICT-1"; provincialRegs=@([PSCustomObject]@{authority="PRA (Punjab)";regNo="P-1"},[PSCustomObject]@{authority="SRB (Sindh)";regNo="S-1"}) } }
$cList = [PSCustomObject]@{ id="T-LIST"; name="Listed Mfg"; services=[PSCustomObject]@{tax=$true}; taxProfile=[PSCustomObject]@{ ntn="104"; federalStrn="ST-2"; taxpayerCategory="Public Listed"; taxYearEnd="2027-06-30"; operatingLocations="Punjab" } }
$cNpo  = [PSCustomObject]@{ id="T-NPO"; name="NPO"; services=[PSCustomObject]@{tax=$false}; taxProfile=[PSCustomObject]@{ ntn="105"; taxpayerCategory="NPO / Section 42"; taxYearEnd="2027-06-30"; operatingLocations="Punjab" } }
$cInc  = [PSCustomObject]@{ id="T-INC"; name="Incomplete"; services=[PSCustomObject]@{tax=$true}; taxProfile=[PSCustomObject]@{ ntn=""; federalStrn=""; taxpayerCategory=""; taxYearEnd="" } }

$p1 = (Test-TaxObligationApplicability $cInd  $testObls[0]) -eq 'APPLICABLE' -and (Test-TaxObligationApplicability $cInd  $testObls[1]) -eq 'NOT_APPLICABLE'
$p2 = (Test-TaxObligationApplicability $cAop  $testObls[0]) -eq 'APPLICABLE'
$p3 = (Test-TaxObligationApplicability $cSpec $testObls[0]) -eq 'APPLICABLE' -and (Test-TaxObligationApplicability $cSpec $testObls[1]) -eq 'NOT_APPLICABLE' # Special Dec 31 year-end -> Sep 30!
$p4 = (Test-TaxObligationApplicability $cSpec $testObls[3]) -eq 'APPLICABLE' -and (Test-TaxObligationApplicability $cSpec $testObls[4]) -eq 'APPLICABLE' -and (Test-TaxObligationApplicability $cSpec $testObls[5]) -eq 'APPLICABLE' # Multi-province + ICT!
$p5 = (Test-TaxObligationApplicability $cList $testObls[1]) -eq 'APPLICABLE' -and (Test-TaxObligationApplicability $cList $testObls[2]) -eq 'APPLICABLE'
$p6 = (Test-TaxObligationApplicability $cNpo  $testObls[1]) -eq 'APPLICABLE'
$p7 = (Test-TaxObligationApplicability $cInc  $testObls[0]) -eq 'UNKNOWN' -and (Test-TaxObligationApplicability $cInc  $testObls[2]) -eq 'UNKNOWN'

[void]$results.Add([PSCustomObject]@{
    test = "T-TAX-01: Categories, Special Tax Year, Multi-Province (PRA+SRB), ICT & Incomplete -> UNKNOWN"
    passed = ($p1 -and $p2 -and $p3 -and $p4 -and $p5 -and $p6 -and $p7)
    detail = "Ind=$p1, AOP=$p2, SpecialYear=$p3, MultiProv+ICT=$p4, ListedMfg=$p5, NPO=$p6, IncompleteUnknown=$p7"
})

# Test 2: General & Single-Client Extensions + Holiday Shift + Idempotency + Filed Preservation
$exts = @(
    [PSCustomObject]@{ referenceNo="GEN-EXT"; authority="FBR"; obligationIds=@("TAX-IT-RET-SPEC"); taxpayerCategories="Individual|AOP / Partnership"; jurisdiction="Federal"; taxPeriods=@("TY-2027"); clientId=""; extendedDueDate="2027-10-31" },
    [PSCustomObject]@{ referenceNo="ONE-EXT"; authority="FBR"; obligationIds=@("TAX-IT-RET-NORM"); taxpayerCategories="All"; jurisdiction="Federal"; taxPeriods=@("TY-2027"); clientId="T-LIST"; extendedDueDate="2028-01-31" }
)
$memDb = [PSCustomObject]@{ taxObligations=$testObls; taxExtensions=$exts; taxCalendarItems=@() }
$memCrm = [PSCustomObject]@{ tasks=@() }
$null = Invoke-GenerateTaxCalendar $cInd  2027 $memDb $memCrm $true @()
$null = Invoke-GenerateTaxCalendar $cList 2027 $memDb $memCrm $true @()
$null = Invoke-GenerateTaxCalendar $cNpo  2027 $memDb $memCrm $true @()

$indItem  = $memDb.taxCalendarItems | Where-Object { $_.clientId -eq 'T-IND' -and $_.obligationId -eq 'TAX-IT-RET-SPEC' }
$listItem = $memDb.taxCalendarItems | Where-Object { $_.clientId -eq 'T-LIST' -and $_.obligationId -eq 'TAX-IT-RET-NORM' }
$npoItem  = $memDb.taxCalendarItems | Where-Object { $_.clientId -eq 'T-NPO' -and $_.obligationId -eq 'TAX-IT-RET-NORM' }
$listItem.workStatus = 'Filed or Paid'; $listItem.filedOrPaidDate = '2027-12-20'
$reRun = Invoke-GenerateTaxCalendar $cList 2027 $memDb $memCrm $true @()

# Holiday shift check: 2026-08-15 is Saturday -> shifts to Monday 2026-08-17 ONLY when holidayRule is set
$holShifted = (Apply-HolidayShift ([DateTime]::new(2026,8,15)) "Next Working Day" @()).ToString('yyyy-MM-dd')
$holNoShift = (Apply-HolidayShift ([DateTime]::new(2026,8,15)) "" @()).ToString('yyyy-MM-dd')

$t2Ok = ($indItem.extendedDueDate -eq '2027-10-31') -and ($listItem.extendedDueDate -eq '2028-01-31') -and ([string]$npoItem.extendedDueDate -eq '') -and ($npoItem.inTfcoScope -eq $false) -and ($reRun.added -eq 0) -and ($reRun.preservedFiled -eq 1) -and ($holShifted -eq '2026-08-17') -and ($holNoShift -eq '2026-08-15')
[void]$results.Add([PSCustomObject]@{
    test = "T-TAX-02: General & Single-Client Extensions, Holiday Rule, Out-of-Scope & Idempotent Regeneration"
    passed = $t2Ok
    detail = "GenExt=$($indItem.extendedDueDate), OneExt=$($listItem.extendedDueDate), NoLeak='$($npoItem.extendedDueDate)', OutOfScope=$(-not $npoItem.inTfcoScope), ReRunAdded=$($reRun.added), PreservedFiled=$($reRun.preservedFiled), HolShift=$holShifted/$holNoShift"
})

# Test 3: Live API — No unapproved rule creates a deadline or task
$gen = Invoke-RestMethod -Uri "$BaseUrl/api/tax/calendar/generate" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"clientId":"abc-qtmh","taxYear":2027,"syncCrmTasks":true}'
[void]$results.Add([PSCustomObject]@{
    test = "T-TAX-03: No Unapproved Obligation Creates a Deadline or Task (Live API)"
    passed = ($gen.approvedOblsUsed -eq 0 -and $gen.added -eq 0 -and $gen.crmTasksCreated -eq 0)
    detail = "approvedOblsUsed=$($gen.approvedOblsUsed), added=$($gen.added), crmTasks=$($gen.crmTasksCreated)"
})

# Test 4: Live API — Secondary commentary blocked from approval & Portal credential blocked
$secCode = 0; $credCode = 0
try { Invoke-RestMethod -Uri "$BaseUrl/api/tax/obligations/TAX-ST-PAY-FED_v0.1/review" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"decision":"Approved","legalProvision":"STA s.6","evidenceRef":"Blog","sourceRank":3}' | Out-Null } catch { $secCode = [int]$_.Exception.Response.StatusCode }
try { Invoke-RestMethod -Uri "$BaseUrl/api/tax/clients/abc-qtmh/profile" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"ntn":"123","irisPassword":"abc"}' | Out-Null } catch { $credCode = [int]$_.Exception.Response.StatusCode }
[void]$results.Add([PSCustomObject]@{
    test = "T-TAX-04: Secondary Source Blocked from Approval & Portal Credentials Prohibited (Live API)"
    passed = ($secCode -eq 400 -and $credCode -eq 400)
    detail = "SecondarySource=HTTP $secCode (exp 400), PortalPassword=HTTP $credCode (exp 400)"
})

# Test 5: Client IDs & History Unchanged Before and After Production Migration
$db = Get-Content $DbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$preBackup = Get-ChildItem "D:\CRM_TFCO\data\backups\database_pre_phase2_tax_*.json" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$preDb = Get-Content $preBackup.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
$preC = @($preDb.clients | ForEach-Object { [string]$_.id })
$postC = @($db.clients | ForEach-Object { [string]$_.id })
$preU = @($preDb.users | ForEach-Object { [string]$_.id })
$postU = @($db.users | ForEach-Object { [string]$_.id })
$idsOk = ($preC.Count -eq $postC.Count) -and (($preC -join ',') -eq ($postC -join ',')) -and ($preU.Count -eq $postU.Count) -and (($preU -join ',') -eq ($postU -join ','))
[void]$results.Add([PSCustomObject]@{
    test = "T-TAX-05: Client & Employee IDs Identical Before and After Phase 2 Deployment"
    passed = $idsOk
    detail = "Clients: $($preC.Count)->$($postC.Count), Users: $($preU.Count)->$($postU.Count) (vs $($preBackup.Name))"
})

# Test 6: Generate 15-Client Real Portfolio Reviewer Calendar Comparison Checklist
if (-not (Test-Path $DocsDir)) { New-Item -ItemType Directory -Path $DocsDir -Force | Out-Null }
$sample15 = @($db.clients | Where-Object { $_.clientStatus -eq 'Active' } | Select-Object -First 11) + @($db.clients | Where-Object { $_.clientStatus -ne 'Active' } | Select-Object -First 4)
$sample15 = @($sample15 | Select-Object -First 15)
$chkMd = New-Object System.Text.StringBuilder
[void]$chkMd.AppendLine("# TFCO Phase 2 Go-Live Sign-Off: 15-Client Reviewer Calendar Comparison")
[void]$chkMd.AppendLine("")
[void]$chkMd.AppendLine("Per Phase 2 Acceptance Criterion 5, a TFCO tax reviewer must compare a hand-prepared tax calendar for at least **15 real clients** against the system-generated calendar prior to go-live.")
[void]$chkMd.AppendLine("")
[void]$chkMd.AppendLine("| # | Client ID | Client Name | Status | Hand-Prepared Calendar Matches System? | Reviewer Initials | Date |")
[void]$chkMd.AppendLine("|---:|---|---|---|---|---|---|")
$idx = 0
foreach ($sc in $sample15) {
    $idx++
    [void]$chkMd.AppendLine("| $idx | ``$($sc.id)`` | $($sc.name) | $($sc.clientStatus) | [ ] Verified Match | | |")
}
$chkPath = Join-Path $DocsDir "Phase2_15_Client_Calendar_Signoff_Checklist.md"
[System.IO.File]::WriteAllText($chkPath, $chkMd.ToString(), [System.Text.UTF8Encoding]::new($false))
[void]$results.Add([PSCustomObject]@{
    test = "T-TAX-06: 15-Client Reviewer Calendar Sign-Off Sheet Generated"
    passed = ($sample15.Count -eq 15)
    detail = "Generated 15-client checklist at $chkPath"
})

# Write UAT Report
$md = New-Object System.Text.StringBuilder
[void]$md.AppendLine("# Phase 2 Tax Compliance Module — Acceptance Test (UAT) Report")
[void]$md.AppendLine("")
[void]$md.AppendLine("- **Executed (UTC):** $nowIso")
[void]$md.AppendLine("- **Target Server:** $BaseUrl")
[void]$md.AppendLine("")
[void]$md.AppendLine("| Test | Status | Evidence |")
[void]$md.AppendLine("|---|---|---|")
foreach ($r in $results) {
    [void]$md.AppendLine("| $($r.test) | **$(if ($r.passed) {'PASS'} else {'FAIL'})** | $($r.detail) |")
}
$uatPath = Join-Path $OutDir "phase2_step6_uat_report.md"
[System.IO.File]::WriteAllText($uatPath, $md.ToString(), [System.Text.UTF8Encoding]::new($false))

$passCnt = @($results | Where-Object { $_.passed }).Count
Write-Output "=== PHASE 2 TAX UAT SUMMARY: $passCnt / $($results.Count) PASSED ==="
foreach ($r in $results) {
    Write-Output ("  [{0}] {1} :: {2}" -f $(if ($r.passed) {'PASS'} else {'FAIL'}), $r.test, $r.detail)
}
Write-Output "UAT Report      : $uatPath"
Write-Output "15-Client Sheet : $chkPath"
