$ErrorActionPreference = "Stop"
$BaseUrl = "http://localhost:8085"
$DbPath  = "D:\CRM_TFCO\data\database.json"
$BakDb   = "D:\CRM_TFCO\data\database.mobile_test.bak"
$PhotoDir = "D:\CRM_TFCO\data\attendance_photos"
Copy-Item $DbPath $BakDb -Force

$pass = 0; $fail = 0
function Assert-M([string]$Id, [string]$Name, [bool]$Cond, [string]$Detail = "") {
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
function Api-Post([string]$tok, [string]$path, $obj) {
    return Invoke-RestMethod -Uri "$BaseUrl$path" -Method POST -Headers @{Authorization="Bearer $tok"} -Body ($obj | ConvertTo-Json -Depth 10) -ContentType "application/json"
}
function Api-Get([string]$tok, [string]$path) {
    return Invoke-RestMethod -Uri "$BaseUrl$path" -Method GET -Headers @{Authorization="Bearer $tok"}
}

try {
    # M01: Public PWA, download portal & manifest
    $p1 = (Invoke-WebRequest -Uri "$BaseUrl/mobile/" -UseBasicParsing).StatusCode
    $p2 = (Invoke-WebRequest -Uri "$BaseUrl/mobile/download" -UseBasicParsing).StatusCode
    $p3 = (Invoke-WebRequest -Uri "$BaseUrl/mobile/manifest.json" -UseBasicParsing).StatusCode
    $pub = Invoke-RestMethod -Uri "$BaseUrl/api/mobile/public-info"
    Assert-M "M01" "Mobile PWA, Download Portal, Manifest & Public Info OK (no fake store URLs)" ($p1 -eq 200 -and $p2 -eq 200 -and $p3 -eq 200 -and $pub.version -eq "1.0.0" -and [string]::IsNullOrWhiteSpace($pub.androidDownloadUrl)) "v=$($pub.version)"

    # M02: Auth (invalid 401 + valid login + bootstrap 8 modules)
    $bad401 = $false
    try { $null = Api-Login "admin" "WrongPassword!" } catch { if ($_.Exception.Response.StatusCode.value__ -eq 401) { $bad401 = $true } }
    $adminTok = Api-Login "admin" "Admin@123"
    $boot = Api-Get $adminTok "/api/mobile/bootstrap"
    $activeMods = @($boot.modules | Where-Object { $_.status -eq "Active" })
    $soonMods   = @($boot.modules | Where-Object { $_.status -eq "Coming Soon" })
    Assert-M "M02" "Invalid login 401, valid login & bootstrap (1 Active Attendance + 7 Coming Soon)" ($bad401 -and $activeMods.Count -eq 1 -and $activeMods[0].id -eq "attendance" -and $soonMods.Count -eq 7) "active=$($activeMods.Count), soon=$($soonMods.Count)"

    # M03: Configure Office GPS via Admin /api/mobile/config
    $cfgRes = Api-Post $adminTok "/api/mobile/config" @{ officeName="TFCO Islamabad Office"; officeLat=33.6844; officeLng=73.0479; officeRadiusMeters=150; lateAfterTime="09:30"; serviceEnabled=$true }
    Assert-M "M03" "Admin configures Office GPS geofence (150m)" ($cfgRes.ok -eq $true -and $cfgRes.config.officeLat -eq 33.6844) "radius=$($cfgRes.config.officeRadiusMeters)m"

    # M04: Office GPS Check-In inside geofence -> Approved
    $ci1 = Api-Post $adminTok "/api/attendance/check-in" @{ requestId="REQ-M04"; workLocationType="TFCO Office"; verificationMethod="GPS"; latitude=33.6845; longitude=73.0480; accuracy=15; coordAgeSec=5 }
    Assert-M "M04" "Office GPS Check-In inside geofence Approved with PKT timestamp" ($ci1.ok -eq $true -and $ci1.record.approvalStatus -eq "Approved" -and $ci1.record.distanceMeters -lt 30 -and $ci1.record.checkInTimePkt -match "PKT") "dist=$($ci1.record.distanceMeters)m"

    # M05: Duplicate Check-In blocked (409)
    $dup409 = $false
    try { $null = Api-Post $adminTok "/api/attendance/check-in" @{ workLocationType="TFCO Office"; verificationMethod="GPS"; latitude=33.6845; longitude=73.0480; accuracy=15 } }
    catch { if ($_.Exception.Response.StatusCode.value__ -eq 409) { $dup409 = $true } }
    Assert-M "M05" "Duplicate Check-In while active session open blocked (HTTP 409)" $dup409

    # M06: Check-Out calculates duration & non-billable; duplicate Check-Out blocked (400)
    $co1 = Api-Post $adminTok "/api/attendance/check-out" @{ latitude=33.6845; longitude=73.0480; accuracy=18 }
    $dupOut400 = $false
    try { $null = Api-Post $adminTok "/api/attendance/check-out" @{} }
    catch { if ($_.Exception.Response.StatusCode.value__ -eq 400) { $dupOut400 = $true } }
    Assert-M "M06" "Check-Out records duration, non-billable flag & blocks duplicate Check-Out" ($co1.ok -eq $true -and $co1.record.isBillableTimesheet -eq $false -and -not [string]::IsNullOrWhiteSpace($co1.record.durationDisplay) -and $dupOut400) "dur=$($co1.record.durationDisplay)"

    # Create temporary ACAT user for outside-geofence, camera, client-site & RBAC tests
    $null = Api-Post $adminTok "/api/users" @{ username="mob_test_acat"; fullName="Mobile Test Staff"; staffId="ACAT-MOB99"; role="Associate"; active=$true; email="mob@tfco.pk"; password="TestUser@123" }
    $acatTok = Api-Login "mob_test_acat" "TestUser@123"

    # M07: Outside-geofence Check-In -> Pending Verification + flag
    $ciOut = Api-Post $acatTok "/api/attendance/check-in" @{ workLocationType="TFCO Office"; verificationMethod="GPS"; latitude=33.7200; longitude=73.0900; accuracy=20; explanation="Traffic delay near F-6" }
    $null = Api-Post $acatTok "/api/attendance/check-out" @{}
    Assert-M "M07" "Outside-geofence Check-In flagged & marked Pending Verification" ($ciOut.record.approvalStatus -eq "Pending Verification" -and ($ciOut.record.flags -join ';') -match "Outside Authorized Office Geofence") "dist=$($ciOut.record.distanceMeters)m"

    # M08: Live Camera verification (reject gallery, accept live, private photo fetch, detect reused photo)
    $fakeJpgBytes = New-Object byte[] 800; $fakeJpgBytes[0] = 0xFF; $fakeJpgBytes[1] = 0xD8; $fakeJpgBytes[798] = 0xFF; $fakeJpgBytes[799] = 0xD9
    $fakeDataUrl = "data:image/jpeg;base64," + [Convert]::ToBase64String($fakeJpgBytes)
    $galBlocked = $false
    try { $null = Api-Post $acatTok "/api/attendance/check-in" @{ workLocationType="Other Authorized Location"; verificationMethod="Camera"; photoDataUrl=$fakeDataUrl; liveCameraCaptured=$false } }
    catch { if ($_.Exception.Response.StatusCode.value__ -eq 400) { $galBlocked = $true } }
    $ciCam = Api-Post $acatTok "/api/attendance/check-in" @{ workLocationType="Other Authorized Location"; verificationMethod="Camera"; photoDataUrl=$fakeDataUrl; liveCameraCaptured=$true; explanation="GPS weak indoors" }
    $photoResp = Invoke-WebRequest -Uri "$BaseUrl/api/attendance/photo/$($ciCam.record.photoReference)" -Headers @{Authorization="Bearer $adminTok"} -UseBasicParsing
    $null = Api-Post $acatTok "/api/attendance/check-out" @{}
    # Reuse exact same photo -> must flag Possible Reused Photograph!
    $ciReuse = Api-Post $acatTok "/api/attendance/check-in" @{ workLocationType="Other Authorized Location"; verificationMethod="Camera"; photoDataUrl=$fakeDataUrl; liveCameraCaptured=$true }
    $null = Api-Post $acatTok "/api/attendance/check-out" @{}
    Assert-M "M08" "Gallery blocked (400), live camera saved privately (200), reused photo flagged" ($galBlocked -and $ciCam.record.approvalStatus -eq "Pending Verification" -and $photoResp.StatusCode -eq 200 -and ($ciReuse.record.flags -join ';') -match "Reused Photograph") "photo=$($ciCam.record.photoReference)"

    # M09: Client-Site Check-In (Admin authorized -> Unverified Client Location; ACAT unauthorized -> 403)
    $dbObj = Get-Content $DbPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $firstCl = $dbObj.clients | Select-Object -First 1
    $acatCl403 = $false
    try { $null = Api-Post $acatTok "/api/attendance/check-in" @{ workLocationType="Client Site"; clientId=$firstCl.id; verificationMethod="GPS"; latitude=33.69; longitude=73.05; accuracy=25 } }
    catch { if ($_.Exception.Response.StatusCode.value__ -eq 403) { $acatCl403 = $true } }
    $ciCl = Api-Post $adminTok "/api/attendance/check-in" @{ workLocationType="Client Site"; clientId=$firstCl.id; verificationMethod="GPS"; latitude=33.69; longitude=73.05; accuracy=25 }
    Assert-M "M09" "Client-Site RBAC (403 unauthorized ACAT) & Unregistered Client GPS marked Unverified" ($acatCl403 -and $ciCl.record.clientId -eq $firstCl.id -and $ciCl.record.approvalStatus -eq "Pending Verification") "client=$($ciCl.record.clientCode)"

    # M10: HR Summary & HR Exception Review (ACAT blocked 403; Admin/HR approves with remarks)
    $acatSum403 = $false
    try { $null = Api-Get $acatTok "/api/attendance/summary" } catch { if ($_.Exception.Response.StatusCode.value__ -eq 403) { $acatSum403 = $true } }
    $acatRev403 = $false
    try { $null = Api-Post $acatTok "/api/attendance/$($ciOut.record.attendanceId)/review" @{ decision="Approved"; remarks="Self" } } catch { if ($_.Exception.Response.StatusCode.value__ -eq 403) { $acatRev403 = $true } }
    $sum = Api-Get $adminTok "/api/attendance/summary"
    $rev = Api-Post $adminTok "/api/attendance/$($ciOut.record.attendanceId)/review" @{ decision="Approved"; remarks="Verified with manager" }
    Assert-M "M10" "HR Summary & Review RBAC (ACAT 403) + Admin/HR exception approval" ($acatSum403 -and $acatRev403 -and $sum.presentEmployees -ge 2 -and $rev.record.approvalStatus -eq "Approved" -and $rev.record.hrRemarks -eq "Verified with manager") "present=$($sum.presentEmployees)"

    Write-Host ""
    Write-Host ("=== TFCO MOBILE v1.0 TEST SUMMARY: {0}/{1} PASSED ===" -f $pass, ($pass + $fail)) -ForegroundColor Cyan
    if ($fail -gt 0) { exit 1 }
} finally {
    Copy-Item $BakDb $DbPath -Force
    Remove-Item $BakDb -Force -ErrorAction SilentlyContinue
    if (Test-Path $PhotoDir) { Remove-Item (Join-Path $PhotoDir "ATT-*.jpg") -Force -ErrorAction SilentlyContinue }
}
