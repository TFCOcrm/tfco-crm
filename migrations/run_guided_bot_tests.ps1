$ErrorActionPreference = "Stop"
$BaseUrl = "http://localhost:8080"
$DbPath  = "D:\CRM_TFCO\data\database.json"
$BakDb   = "D:\CRM_TFCO\data\database.guided_test.bak"
Copy-Item $DbPath $BakDb -Force

$pass = 0; $fail = 0
function Assert-T([string]$Id, [string]$Name, [bool]$Cond, [string]$Detail = "") {
    if ($Cond) {
        $script:pass++
        Write-Host ("[PASS] {0} - {1}{2}" -f $Id, $Name, $(if ($Detail) { " ($Detail)" } else { "" })) -ForegroundColor Green
    } else {
        $script:fail++
        Write-Host ("[FAIL] {0} - {1}{2}" -f $Id, $Name, $(if ($Detail) { " ($Detail)" } else { "" })) -ForegroundColor Red
    }
}

function Api-Login([string]$u, [string]$p) {
    $r = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method POST -Body (@{username=$u;password=$p}|ConvertTo-Json) -ContentType "application/json"
    return $r.token
}

function Chat-Send([string]$tok, [string]$msg, $convState = $null, [string]$clientId = "") {
    $hdr = @{ Authorization = "Bearer $tok" }
    $body = @{ message=$msg; activeTab="dashboard"; isVoice=$false; clientId=$clientId; convState=$convState; history=@() } | ConvertTo-Json -Depth 10
    return Invoke-RestMethod -Uri "$BaseUrl/api/aibot/chat" -Method POST -Headers $hdr -Body $body -ContentType "application/json"
}

try {
    $tok = Api-Login "admin" "Admin@123"

    # G01: Greeting returns 5 topic buttons
    $r1 = Chat-Send $tok "Hello"
    $opts1 = @($r1.quickOptions)
    Assert-T "G01" "Greeting offers 5 topic buttons (SECP, Tax, Audit, IFRS, Other compliance)" ($opts1.Count -eq 5 -and ($opts1 -contains "SECP") -and ($opts1 -contains "Other compliance")) "opts=$($opts1 -join ', ')"

    # G02: Menu path ("SECP" -> sub-topics, NO IFRS 16, NO unverified candidate rules!)
    $r2 = Chat-Send $tok "SECP" $r1.convState
    Assert-T "G02" "'SECP' offers sub-topics & zero cross-topic/unverified citations" (($r2.quickOptions -contains "Changes in officers or capital") -and $r2.citations.Count -eq 0) "subTopics=$($r2.quickOptions.Count), citations=$($r2.citations.Count)"

    # G03: Exact live-portal test message ("We appointed a new director in a private company. What should we do?")
    $r3a = Chat-Send $tok "We appointed a new director in a private company. What should we do?"
    Assert-T "G03a" "Direct director-appointment message skips menu, sub-topic & company type, asks event date" ($r3a.convState.topic -eq "SECP" -and $r3a.convState.subTopic -eq "Changes in officers or capital" -and $r3a.convState.facts.companyType -eq "Private Limited" -and $r3a.convState.awaitingFact -eq "eventDate") "reply=$($r3a.shortAnswer)"

    # Answer event date -> asks paid-up capital -> answer "Don't know yet" -> grounded final answer!
    $r3b = Chat-Send $tok "2026-12-20" $r3a.convState
    Assert-T "G03b" "After event date, asks ONE next fact (paid-up capital)" ($r3b.convState.awaitingFact -eq "paidUpCapital") "reply=$($r3b.shortAnswer)"

    $r3c = Chat-Send $tok "Don't know yet" $r3b.convState
    $hasFactsLine = $r3c.shortAnswer -match "^Facts:"
    $hasUnknownNote = $r3c.shortAnswer -match "Still unknown:"
    $hasNextSteps = ($r3c.nextStepActions -contains "Create a task") -and ($r3c.nextStepActions -contains "Hand over to a reviewer")
    $noIfrsLeak = (@($r3c.citations | Where-Object { $_.title -match "IFRS" }).Count -eq 0)
    $noUnverified = (@($r3c.citations | Where-Object { $_.applicabilityStatus -match "Pending Verification|Candidate" }).Count -eq 0)
    Assert-T "G03c" "Final answer repeats facts, notes unknown, approved SECP-only sources (no IFRS/unverified), next steps" ($hasFactsLine -and $hasUnknownNote -and $hasNextSteps -and $noIfrsLeak -and $noUnverified -and $r3c.citations.Count -ge 1) "citations=$($r3c.citations.Count), noIfrs=$noIfrsLeak, noUnverified=$noUnverified"

    # G04: Direct FBR notice (exact sample from page 3)
    $r4 = Chat-Send $tok "We got an FBR notice yesterday, what do we do?"
    Assert-T "G04" "FBR notice skips menu, prioritizes reply date/section & flags handoverRequired" ($r4.convState.topic -eq "Tax" -and $r4.convState.subTopic -eq "Notices" -and $r4.shortAnswer -match "notices carry reply dates" -and $r4.handoverRequired -eq $true) "reply=$($r4.shortAnswer)"

    # G05: Navigation commands (back, change topic, talk to a person)
    $r5a = Chat-Send $tok "change topic" $r4.convState
    $r5b = Chat-Send $tok "talk to a person" $r3b.convState
    Assert-T "G05" "'change topic' returns to 5 buttons & 'talk to a person' triggers handover" (($r5a.quickOptions.Count -eq 5) -and ($r5b.sourceType -eq "Reviewer Handover") -and ($r5b.handoverRequired -eq $true)) "changeOpts=$($r5a.quickOptions.Count), handover=$($r5b.sourceType)"

    # G06: Roman Urdu support
    $r6 = Chat-Send $tok "Humne private company mein naya director appoint kiya hai, kya karna hai?"
    Assert-T "G06" "Roman Urdu query detected & replied in Roman Urdu without menu" ($r6.convState.topic -eq "SECP" -and $r6.shortAnswer -match "tareekh|Theek hai") "reply=$($r6.shortAnswer)"

    # G07: Client-name scrubbing function unit check
    . D:\CRM_TFCO\engine\tfco_rag_provider.ps1
    $dbObj = Get-Content $DbPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $sampleName = ($dbObj.clients | Where-Object { $_.name.Length -ge 6 } | Select-Object -First 1).name
    $scrubbed = Remove-ClientNamesFromText "Please check SECP filing for $sampleName today." $dbObj
    Assert-T "G07" "Typed client name scrubbed before external LLM egress" (($scrubbed -notmatch [regex]::Escape($sampleName)) -and ($scrubbed -match "\[CLIENT_REDACTED\]")) "scrubbed=$scrubbed"

    # G08: Mixed-topic message asks which topic to take first
    $r8 = Chat-Send $tok "We appointed a new director and also got an FBR notice"
    Assert-T "G08" "Mixed-topic message asks which topic to take first (SECP or Tax)" (($r8.quickOptions -contains "SECP") -and ($r8.quickOptions -contains "Tax") -and $r8.shortAnswer -match "more than one topic") "opts=$($r8.quickOptions -join ', ')"

    # G09: Confirm named reviewer endpoint works
    $hdr = @{ Authorization = "Bearer $tok" }
    $r9 = Invoke-RestMethod -Uri "$BaseUrl/api/aibot/knowledge/KB-SECP-COMP/confirm-reviewer" -Method POST -Headers $hdr -Body "{}" -ContentType "application/json"
    Assert-T "G09" "Confirm named reviewer records reviewer name & verified date" ($r9.ok -eq $true -and -not [string]::IsNullOrWhiteSpace($r9.reviewedBy)) "reviewer=$($r9.reviewedBy), date=$($r9.lastVerifiedDate)"

    # G10: Chat Review activity-logs endpoint returns recent chats for weekly review
    $r10 = @(Invoke-RestMethod -Uri "$BaseUrl/api/aibot/activity-logs" -Method GET -Headers $hdr)
    Assert-T "G10" "Weekly Chat Review endpoint returns logged staff chats" ($r10.Count -ge 1) "loggedChats=$($r10.Count)"

    Write-Host ""
    Write-Host ("=== GUIDED BOT TEST SUMMARY: {0}/{1} PASSED ===" -f $pass, ($pass + $fail)) -ForegroundColor Cyan
    if ($fail -gt 0) { exit 1 }
} finally {
    Copy-Item $BakDb $DbPath -Force
    Remove-Item $BakDb -Force -ErrorAction SilentlyContinue
}
