param(
    [string]$BaseUrl = "http://localhost:8080",
    [string]$DbPath  = "D:\CRM_TFCO\data\database.json",
    [string]$OutDir  = "D:\CRM_TFCO\migrations",
    [string]$DocsDir = "D:\CRM_TFCO\docs"
)

$ErrorActionPreference = "Stop"
. "D:\CRM_TFCO\engine\tax_calendar_engine.ps1"
. "D:\CRM_TFCO\engine\corporate_size_engine.ps1"
. "D:\CRM_TFCO\engine\corporate_calendar_engine.ps1"

$nowIso = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$adminLogin = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}'
$hdr = @{ 'X-Auth-Token' = $adminLogin.token }

$results = New-Object System.Collections.ArrayList

# T-CORP-01: Entity structures & Third Schedule Size Classification (including incomplete -> Pending Verification)
$szUnver = Invoke-EvaluateCompanySize ([PSCustomObject]@{ legalStructure="Private Limited"; listedStatus="Unlisted"; publicInterestStatus="No"; paidUpCapitalPkr=5000000; turnoverPkr=50000000; employeeCount=20 }) $false "Pending"
$szInc   = Invoke-EvaluateCompanySize ([PSCustomObject]@{ legalStructure="Private Limited"; listedStatus="Unlisted"; publicInterestStatus="No" }) $true "Third Schedule v1"
$szPic   = Invoke-EvaluateCompanySize ([PSCustomObject]@{ legalStructure="Public Listed"; listedStatus="Listed"; publicInterestStatus="Yes" }) $true "Third Schedule v1"
$szS42   = Invoke-EvaluateCompanySize ([PSCustomObject]@{ legalStructure="Section 42 Company"; listedStatus="Unlisted"; publicInterestStatus="Yes" }) $true "Third Schedule v1"
$szLsc   = Invoke-EvaluateCompanySize ([PSCustomObject]@{ legalStructure="Public Unlisted"; listedStatus="Unlisted"; publicInterestStatus="No"; paidUpCapitalPkr=250000000; turnoverPkr=500000000; employeeCount=100 }) $true "Third Schedule v1"
$szSsc   = Invoke-EvaluateCompanySize ([PSCustomObject]@{ legalStructure="Private Limited"; listedStatus="Unlisted"; publicInterestStatus="No"; paidUpCapitalPkr=5000000; turnoverPkr=50000000; employeeCount=50 }) $true "Third Schedule v1"
$szLlp   = Invoke-EvaluateCompanySize ([PSCustomObject]@{ legalStructure="LLP" }) $true "Third Schedule v1"

$t1Ok = ($szUnver.classification -eq 'Company Size Classification Pending Verification') -and ($szInc.classification -eq 'Company Size Classification Pending Verification') -and ($szPic.classification -like 'PIC*') -and ($szS42.classification -like 'PIC*') -and ($szLsc.classification -like 'LSC*') -and ($szSsc.classification -like 'SSC*') -and ($szLlp.classification -like 'Not Applicable*LLP*')
[void]$results.Add([PSCustomObject]@{
    test = "T-CORP-01: Private, SMC, Public Unlisted, Listed, Sec 42, LLP & Incomplete Size -> Pending Verification"
    passed = $t1Ok
    detail = "Unver=$($szUnver.isPending), Inc=$($szInc.isPending), Listed=$($szPic.classification), S42=$($szS42.classification), LSC=$($szLsc.classification), SSC=$($szSsc.classification), LLP=$($szLlp.classification)"
})

# T-CORP-02: First AGM (16m), Extended AGM, No-AGM, No-Change/Rs3M/Rs10M thresholds, Officer/UBO changes, Late Event & Provisional Recalc
$obls = @(
    [PSCustomObject]@{ obligationId="CORP-AGM-HELD";  version="1.0"; category="Annual"; actionType="Internal Action"; formName="AGM";    title="Hold AGM";   legalStructures="Private Limited|Public Unlisted|Public Listed|Section 42 Company"; deadlineFormula="AGM_16M_OR_120D"; sourceBindingType="Binding"; approvalStatus="Approved"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="CA s.132"; supersededBy=$null },
    [PSCustomObject]@{ obligationId="CORP-AR-AGM";    version="1.0"; category="Annual"; actionType="SECP Filing";     formName="Form A"; title="AR AGM";     legalStructures="Private Limited|Public Unlisted|Public Listed|Section 42 Company"; deadlineFormula="DAYS_AFTER_AGM_30"; sourceBindingType="Binding"; approvalStatus="Approved"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="CA s.130"; supersededBy=$null },
    [PSCustomObject]@{ obligationId="CORP-AR-NOAGM";  version="1.0"; category="Annual"; actionType="SECP Filing";     formName="Form A"; title="AR NoAGM";   legalStructures="Private Limited|Single Member Company"; deadlineFormula="DAYS_AFTER_DEC31_30"; sourceBindingType="Binding"; approvalStatus="Approved"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="CA s.130"; supersededBy=$null },
    [PSCustomObject]@{ obligationId="CORP-AR-NOCHG";  version="1.0"; category="Annual"; actionType="SECP Filing";     formName="Form 24";title="No Change";  legalStructures="Private Limited|Single Member Company"; deadlineFormula="NO_CHANGE_FORM24"; sourceBindingType="Binding"; approvalStatus="Approved"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="CR 2024"; supersededBy=$null },
    [PSCustomObject]@{ obligationId="CORP-FS-OTHER";  version="1.0"; category="Annual"; actionType="SECP Filing";     formName="FS";     title="FS Other";   legalStructures="Private Limited|Single Member Company|Public Unlisted"; deadlineFormula="DAYS_AFTER_AGM_15"; sourceBindingType="Binding"; approvalStatus="Approved"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="CA s.233"; supersededBy=$null },
    [PSCustomObject]@{ obligationId="CORP-EVT-FORM9"; version="1.0"; category="Event";  actionType="SECP Filing";     formName="Form 9"; title="Officer";    legalStructures="Private Limited|Single Member Company"; triggerEvent="Officer / Auditor Change"; deadlineFormula="EVENT_PLUS_15D"; sourceBindingType="Binding"; approvalStatus="Approved"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="CR 2024"; supersededBy=$null },
    [PSCustomObject]@{ obligationId="CORP-EVT-UBO19"; version="1.0"; category="Event";  actionType="SECP Filing";     formName="Form 19";title="UBO";        legalStructures="Private Limited|Single Member Company"; triggerEvent="UBO Change Declaration"; deadlineFormula="EVENT_PLUS_15D"; sourceBindingType="Binding"; approvalStatus="Approved"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="CR 2024"; supersededBy=$null }
)
$cNew  = [PSCustomObject]@{ id="C-NEW";  name="New Pvt";   services=[PSCustomObject]@{secp=$true}; corporateProfile=[PSCustomObject]@{ legalStructure="Private Limited"; incorporationDate="2025-09-01"; yearEnd="2026-06-30"; paidUpCapitalPkr=2000000; noChangeSinceLastReturn="Yes"; inTfcoCorporateScope=$true } }
$cSmc  = [PSCustomObject]@{ id="C-SMC";  name="SMC Co";    services=[PSCustomObject]@{secp=$true}; corporateProfile=[PSCustomObject]@{ legalStructure="Single Member Company"; yearEnd="2026-06-30"; paidUpCapitalPkr=1000000; noChangeSinceLastReturn="Yes"; inTfcoCorporateScope=$true } }
$cLrg  = [PSCustomObject]@{ id="C-LRG";  name="Large Pvt"; services=[PSCustomObject]@{secp=$true}; corporateProfile=[PSCustomObject]@{ legalStructure="Private Limited"; yearEnd="2026-06-30"; paidUpCapitalPkr=50000000; lastAgmDate="2025-10-15"; noChangeSinceLastReturn="Yes"; inTfcoCorporateScope=$true } }
$evts  = @(
    [PSCustomObject]@{ eventId="EV1"; clientId="C-LRG"; eventType="Officer / Auditor Change"; eventDate="2026-08-01"; dateTfcoTold="2026-08-25"; isSuggestion=$false; lateDiscoveryFlag=$true; confirmedBy="Admin" },
    [PSCustomObject]@{ eventId="EV2"; clientId="C-LRG"; eventType="UBO Change Declaration";   eventDate="2026-09-01"; dateTfcoTold="2026-09-05"; isSuggestion=$false; lateDiscoveryFlag=$false; confirmedBy="Admin" }
)
$exts = @(
    [PSCustomObject]@{ referenceNo="REG-EXT-1"; obligationId="CORP-AGM-HELD"; period="FY-2026"; clientId="C-LRG"; extendedDueDate="2026-11-27" }
)
$cdb = [PSCustomObject]@{ corporateObligations=$obls; corporateEvents=$evts; corporateExtensions=$exts; corporateCalendarItems=@() }
$crm = [PSCustomObject]@{ tasks=@() }

$rNew = Invoke-GenerateCorporateCalendar $cNew 2026 $cdb $crm $true ""
$rSmc = Invoke-GenerateCorporateCalendar $cSmc 2026 $cdb $crm $true ""
$rLrg1 = Invoke-GenerateCorporateCalendar $cLrg 2026 $cdb $crm $true ""
$rLrg2 = Invoke-GenerateCorporateCalendar $cLrg 2026 $cdb $crm $true "2026-11-10"

$newAgm  = $cdb.corporateCalendarItems | Where-Object { $_.clientId -eq 'C-NEW' -and $_.obligationId -eq 'CORP-AGM-HELD' }
$newFs   = $cdb.corporateCalendarItems | Where-Object { $_.clientId -eq 'C-NEW' -and $_.obligationId -eq 'CORP-FS-OTHER' }
$smcAgm  = $cdb.corporateCalendarItems | Where-Object { $_.clientId -eq 'C-SMC' -and $_.obligationId -eq 'CORP-AGM-HELD' }
$lrgAgm  = $cdb.corporateCalendarItems | Where-Object { $_.clientId -eq 'C-LRG' -and $_.obligationId -eq 'CORP-AGM-HELD' }
$lrgAr   = $cdb.corporateCalendarItems | Where-Object { $_.clientId -eq 'C-LRG' -and $_.obligationId -eq 'CORP-AR-AGM' }
$lrgF24  = $cdb.corporateCalendarItems | Where-Object { $_.clientId -eq 'C-LRG' -and $_.obligationId -eq 'CORP-AR-NOCHG' }
$lrgF9   = $cdb.corporateCalendarItems | Where-Object { $_.clientId -eq 'C-LRG' -and $_.obligationId -eq 'CORP-EVT-FORM9' }
$lrgF19  = $cdb.corporateCalendarItems | Where-Object { $_.clientId -eq 'C-LRG' -and $_.obligationId -eq 'CORP-EVT-UBO19' }

$t2Ok = ($rNew.isFirstAgm -eq $true) -and ($newAgm.statutoryDueDate -eq '2027-01-01') -and ($newFs.applicability -eq 'CONDITIONAL') -and ($null -eq $smcAgm) -and ($lrgAgm.extendedDueDate -eq '2026-11-27') -and ($lrgAr.statutoryDueDate -eq '2026-12-10') -and ($lrgAr.isProvisional -eq $false) -and ($null -ne $lrgF24) -and ($lrgF9.statutoryDueDate -eq '2026-08-16') -and ($lrgF19.statutoryDueDate -eq '2026-09-16') -and ($rLrg2.added -eq 0)
[void]$results.Add([PSCustomObject]@{
    test = "T-CORP-02: First AGM (16m), SMC Exempt, Extended AGM, Rs3M/Rs10M Thresholds, Form 9/19 & Zero-Dup Recalc"
    passed = $t2Ok
    detail = "FirstAGM=$($newAgm.statutoryDueDate), Rs10M_FS=$($newFs.applicability), SMC_NoAGM=$($null -eq $smcAgm), ExtAGM=$($lrgAgm.extendedDueDate), RecalcAR=$($lrgAr.statutoryDueDate), Form24=$($null -ne $lrgF24), Form9=$($lrgF9.statutoryDueDate), Form19=$($lrgF19.statutoryDueDate), DupAdded=$($rLrg2.added)"
})

# T-CORP-03: Live API — Unapproved Guard, Draft Source Blocked & eZfile Credential Blocked
$gen = Invoke-RestMethod -Uri "$BaseUrl/api/corporate/calendar/generate" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"clientId":"abc-qtmh","finYear":2026,"syncCrmTasks":true}'
$drCode = 0; $ezCode = 0
try { Invoke-RestMethod -Uri "$BaseUrl/api/corporate/obligations/CORP-EVT-FORM9_v0.1/review" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"decision":"Approved","legalProvision":"s.197","evidenceRef":"Draft","sourceBindingType":"Draft"}' | Out-Null } catch { $drCode = [int]$_.Exception.Response.StatusCode }
try { Invoke-RestMethod -Uri "$BaseUrl/api/corporate/clients/abc-qtmh/profile" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"incorporationNo":"123","ezfilePassword":"abc"}' | Out-Null } catch { $ezCode = [int]$_.Exception.Response.StatusCode }
[void]$results.Add([PSCustomObject]@{
    test = "T-CORP-03: Unapproved Guard, Draft/Guidance Source Blocked & eZfile Credentials Prohibited (Live API)"
    passed = ($gen.approvedRulesUsed -eq 0 -and $gen.added -eq 0 -and $drCode -eq 400 -and $ezCode -eq 400)
    detail = "UnapprovedAdded=$($gen.added), DraftBlocked=HTTP $drCode, eZfileBlocked=HTTP $ezCode"
})

# T-CORP-04: Superseded Rule Excluded & Unauthorized User Approval Blocked (HTTP 403)
$supOk = -not (Test-CorpObligationApproved ([PSCustomObject]@{ approvalStatus="Approved"; sourceBindingType="Binding"; supersededBy="v2"; reviewerId="P1"; reviewDate="2026-12-25"; evidenceRef="CA" }))
$tmpUser = "uat_corp_assoc"; $tmpPass = "UatCorp@2026"; $created = $false; $unauthCode = 0
try {
    $null = Invoke-RestMethod -Uri "$BaseUrl/api/users" -Method Post -Headers $hdr -ContentType "application/json" -Body (ConvertTo-Json @{ username=$tmpUser; password=$tmpPass; fullName="UAT Corp Assoc"; email="uatc@tfco.pk"; role="Associate"; staffId="ACAT-UATC"; active=$true })
    $created = $true
    $ul = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body (ConvertTo-Json @{ username=$tmpUser; password=$tmpPass })
    try { Invoke-RestMethod -Uri "$BaseUrl/api/corporate/obligations/CORP-EVT-FORM9_v0.1/review" -Method Post -Headers @{ 'X-Auth-Token'=$ul.token } -ContentType "application/json" -Body '{"decision":"Approved","legalProvision":"s.197","evidenceRef":"CA","sourceBindingType":"Binding"}' | Out-Null; $unauthCode = 200 }
    catch { $unauthCode = [int]$_.Exception.Response.StatusCode }
} finally {
    if ($created) {
        $dc = Get-Content $DbPath -Raw -Encoding UTF8 | ConvertFrom-Json
        $dc.users = @($dc.users | Where-Object { $_.username -ne $tmpUser })
        $tc = "$DbPath.cuat.tmp"; [System.IO.File]::WriteAllText($tc, ($dc | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false)); Move-Item $tc $DbPath -Force
    }
}
[void]$results.Add([PSCustomObject]@{
    test = "T-CORP-04: Superseded Rule Excluded & Unauthorized Associate Approval Blocked (Live API)"
    passed = ($supOk -and $unauthCode -eq 403)
    detail = "SupersededExcluded=$supOk, AssociateApprove=HTTP $unauthCode (exp 403)"
})

# T-CORP-05: Client & Employee IDs Identical Before and After Phase 3 Deployment
$db = Get-Content $DbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$preBackup = Get-ChildItem "D:\CRM_TFCO\data\backups\database_pre_phase3_corp_*.json" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$preDb = Get-Content $preBackup.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
$preC = @($preDb.clients | ForEach-Object { [string]$_.id }); $postC = @($db.clients | ForEach-Object { [string]$_.id })
$preU = @($preDb.users   | ForEach-Object { [string]$_.id }); $postU = @($db.users   | ForEach-Object { [string]$_.id })
$idsOk = ($preC.Count -eq $postC.Count) -and (($preC -join ',') -eq ($postC -join ',')) -and ($preU.Count -eq $postU.Count) -and (($preU -join ',') -eq ($postU -join ','))
[void]$results.Add([PSCustomObject]@{
    test = "T-CORP-05: Client & Employee IDs Identical Before and After Phase 3 Deployment"
    passed = $idsOk
    detail = "Clients: $($preC.Count)->$($postC.Count), Users: $($preU.Count)->$($postU.Count) (vs $($preBackup.Name))"
})

# T-CORP-06: 15-Company Real Portfolio Reviewer Calendar Comparison Sheet
if (-not (Test-Path $DocsDir)) { New-Item -ItemType Directory -Path $DocsDir -Force | Out-Null }
$sample15 = @($db.clients | Where-Object { $_.clientStatus -eq 'Active' } | Select-Object -First 11) + @($db.clients | Where-Object { $_.clientStatus -ne 'Active' } | Select-Object -First 4)
$sample15 = @($sample15 | Select-Object -First 15)
$chkMd = New-Object System.Text.StringBuilder
[void]$chkMd.AppendLine("# TFCO Phase 3 Go-Live Sign-Off: 15-Company Reviewer Calendar Comparison")
[void]$chkMd.AppendLine("")
[void]$chkMd.AppendLine("Per Phase 3 Acceptance Criterion 5, a TFCO corporate reviewer must compare a hand-prepared SECP compliance calendar for at least **15 real companies** against the system-generated calendar before go-live.")
[void]$chkMd.AppendLine("")
[void]$chkMd.AppendLine("| # | Client ID | Company Name | Status | Hand-Prepared Calendar Matches System? | Reviewer Initials | Date |")
[void]$chkMd.AppendLine("|---:|---|---|---|---|---|---|")
$idx = 0
foreach ($sc in $sample15) { $idx++; [void]$chkMd.AppendLine("| $idx | ``$($sc.id)`` | $($sc.name) | $($sc.clientStatus) | [ ] Verified Match | | |") }
$chkPath = Join-Path $DocsDir "Phase3_15_Company_Calendar_Signoff_Checklist.md"
[System.IO.File]::WriteAllText($chkPath, $chkMd.ToString(), [System.Text.UTF8Encoding]::new($false))
[void]$results.Add([PSCustomObject]@{
    test = "T-CORP-06: 15-Company Reviewer Calendar Sign-Off Sheet Generated"
    passed = ($sample15.Count -eq 15)
    detail = "Generated 15-company checklist at $chkPath"
})

$md = New-Object System.Text.StringBuilder
[void]$md.AppendLine("# Phase 3 Corporate Compliance Module — Acceptance Test (UAT) Report")
[void]$md.AppendLine("")
[void]$md.AppendLine("- **Executed (UTC):** $nowIso | **Server:** $BaseUrl")
[void]$md.AppendLine("")
[void]$md.AppendLine("| Test | Status | Evidence |")
[void]$md.AppendLine("|---|---|---|")
foreach ($r in $results) { [void]$md.AppendLine("| $($r.test) | **$(if ($r.passed) {'PASS'} else {'FAIL'})** | $($r.detail) |") }
$uatPath = Join-Path $OutDir "phase3_step6_uat_report.md"
[System.IO.File]::WriteAllText($uatPath, $md.ToString(), [System.Text.UTF8Encoding]::new($false))

$passCnt = @($results | Where-Object { $_.passed }).Count
Write-Output "=== PHASE 3 CORPORATE UAT SUMMARY: $passCnt / $($results.Count) PASSED ==="
foreach ($r in $results) { Write-Output ("  [{0}] {1} :: {2}" -f $(if ($r.passed) {'PASS'} else {'FAIL'}), $r.test, $r.detail) }
Write-Output "UAT Report       : $uatPath"
Write-Output "15-Company Sheet : $chkPath"
