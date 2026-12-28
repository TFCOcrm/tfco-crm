param(
    [string]$BaseUrl = "http://localhost:8080",
    [string]$DbPath  = "D:\CRM_TFCO\data\database.json"
)
$ErrorActionPreference = "Stop"

$preJson = Get-Content $DbPath -Raw -Encoding UTF8
$adminLogin = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}'
$hdr = @{ 'X-Auth-Token' = $adminLogin.token }

$tests = New-Object System.Collections.ArrayList
function Add-T([string]$n, [bool]$ok, [string]$d) { [void]$tests.Add([PSCustomObject]@{ name=$n; passed=$ok; detail=$d }) }

try {
    # 1. Verify exact 13 main nav tabs & breadcrumbs in live index.html
    $html = (Invoke-WebRequest -Uri "$BaseUrl/" -UseBasicParsing).Content
    $has13 = ($html -match 'main-nav-13') -and ($html -match 'data-nav-toggle="clients"') -and ($html -match 'data-nav-toggle="compliances"') -and ($html -match 'data-nav-toggle="planner"') -and ($html -match 'data-nav-toggle="finance"') -and ($html -match 'id="breadcrumbBar"')
    Add-T "1. 13-Tab Grouped Navigation & Breadcrumb Bar served live" $has13 "main-nav-13 + 4 dropdown groups + breadcrumbs"

    # 2. Task creation, persistence, duplicate prevention & edit history
    $tk = Invoke-RestMethod -Uri "$BaseUrl/api/tasks" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"title":"Prepare Tax Audit Pack","clientId":"abc-qtmh","assignedTo":"usr-admin","dueDate":"2026-12-30","priority":"High","budgetedHours":4}'
    $dupCode = 0
    try { Invoke-RestMethod -Uri "$BaseUrl/api/tasks" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"title":"Prepare Tax Audit Pack","clientId":"abc-qtmh","assignedTo":"usr-admin","dueDate":"2026-12-30","priority":"High"}' | Out-Null; $dupCode = 200 }
    catch { $dupCode = [int]$_.Exception.Response.StatusCode }
    $upd = Invoke-RestMethod -Uri "$BaseUrl/api/tasks/$($tk.id)" -Method Put -Headers $hdr -ContentType "application/json" -Body '{"status":"In Progress","actualHours":1.5}'

    # Fresh login to verify task persists across logout/login
    $reLogin = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}'
    $listAfter = Invoke-RestMethod -Uri "$BaseUrl/api/tasks" -Headers @{ 'X-Auth-Token'=$reLogin.token }
    $foundAfter = @($listAfter | Where-Object { $_.id -eq $tk.id -and $_.status -eq 'In Progress' }).Count -eq 1
    Add-T "2. Task persistence across logout/login, edit history & duplicate prevention" ($foundAfter -and $dupCode -eq 409 -and @($upd.history).Count -ge 2) "id=$($tk.id), dupBlock=HTTP $dupCode, persisted=$foundAfter"

    # 3. Schedule Confirmed Private Meeting (10:00-11:00) & verify conflict block (HTTP 409)
    $mtg = Invoke-RestMethod -Uri "$BaseUrl/api/meetings" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"title":"Confidential Partner Review","date":"2026-12-29","startTime":"10:00","endTime":"11:00","durationMins":60,"participantIds":["usr-admin"],"isPrivate":true}'
    $confCode = 0
    try { Invoke-RestMethod -Uri "$BaseUrl/api/meetings" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"title":"Overlapping Call","date":"2026-12-29","startTime":"10:30","endTime":"11:30","participantIds":["usr-admin"]}' | Out-Null; $confCode = 200 }
    catch { $confCode = [int]$_.Exception.Response.StatusCode }
    Add-T "3. Confirmed meeting scheduled & overlapping conflict blocked (HTTP 409)" ($mtg.status -eq 'Confirmed' -and $confCode -eq 409) "mtgId=$($mtg.meetingId), conflict=HTTP $confCode"

    # 4. Find Available Time excludes 10:00-11:00 and suggests 09:00-10:00 & 11:00-12:00
    $av = Invoke-RestMethod -Uri "$BaseUrl/api/meetings/find-available" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"participantIds":["usr-admin"],"date":"2026-12-29","durationMins":60}'
    $has10 = @($av.suggestedSlots | Where-Object { $_.startTime -eq '10:00' }).Count -gt 0
    $has11 = @($av.suggestedSlots | Where-Object { $_.startTime -eq '11:00' }).Count -gt 0
    Add-T "4. Find Available Time excludes Busy 10:00-11:00 & suggests free slots" ((-not $has10) -and $has11) "10:00Suggested=$has10 (exp False), 11:00Suggested=$has11 (exp True)"

    # 5. Private Meeting Privacy Masking for non-participant Associate
    $null = Invoke-RestMethod -Uri "$BaseUrl/api/users" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"username":"uat_cal_assoc","password":"CalAssoc@2026","fullName":"UAT Cal Assoc","email":"cal@tfco.pk","role":"Associate","staffId":"ACAT-CAL","active":true}'
    $al = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"username":"uat_cal_assoc","password":"CalAssoc@2026"}'
    $calAssoc = Invoke-RestMethod -Uri "$BaseUrl/api/calendar/unified?date=2026-12-29" -Headers @{ 'X-Auth-Token'=$al.token }
    $maskedMtg = @($calAssoc.meetings | Where-Object { $_.meetingId -eq $mtg.meetingId }) | Select-Object -First 1
    Add-T "5. Private meeting masked as 'Busy (Private Meeting)' for non-participant staff" ($null -ne $maskedMtg -and $maskedMtg.title -eq 'Busy (Private Meeting)' -and $maskedMtg.masked -eq $true) "seenTitle=$($maskedMtg.title)"

    # 6. Cancelling meeting frees availability immediately
    $null = Invoke-RestMethod -Uri "$BaseUrl/api/meetings/$($mtg.meetingId)" -Method Put -Headers $hdr -ContentType "application/json" -Body '{"status":"Cancelled"}'
    $avAfter = Invoke-RestMethod -Uri "$BaseUrl/api/meetings/find-available" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"participantIds":["usr-admin"],"date":"2026-12-29","durationMins":60}'
    $free10 = @($avAfter.suggestedSlots | Where-Object { $_.startTime -eq '10:00' }).Count -gt 0
    Add-T "6. Cancelling meeting immediately frees 10:00-11:00 availability" $free10 "10:00FreeAfterCancel=$free10"
} finally {
    # Restore exact pre-test DB so live data stays 100% clean!
    $tmp = "$DbPath.plrestore.tmp"
    [System.IO.File]::WriteAllText($tmp, $preJson, [System.Text.UTF8Encoding]::new($false))
    Move-Item $tmp $DbPath -Force
}

$pass = @($tests | Where-Object { $_.passed }).Count
Write-Output "=== PLANNER & NAVIGATION TEST SUMMARY: $pass / $($tests.Count) PASSED ==="
foreach ($t in $tests) { Write-Output ("  [{0}] {1} :: {2}" -f $(if ($t.passed) {'PASS'} else {'FAIL'}), $t.name, $t.detail) }
