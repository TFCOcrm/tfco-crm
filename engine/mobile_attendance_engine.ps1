# ============================================================================
# TFCO MOBILE v1.0 — ATTENDANCE, GEOFENCING & VERIFICATION ENGINE
# Tanveer Faisal & Co., Chartered Accountants, Pakistan
# Single Shared Backend: extends D:\CRM_TFCO\data\database.json safely
# - GPS-First Attendance (Haversine geofence, foreground-only, no tracking)
# - Live Camera Verification (SHA-256 reuse check, private photo storage)
# - Office, Client-Site & Other Authorized Location Check-In / Check-Out
# - Pakistan Standard Time (PKT = UTC+05:00) server-verified timestamps
# - HR Verification, Exception Workflow & Complete Audit Trail
# ============================================================================

function Get-PktNow {
    $utc = (Get-Date).ToUniversalTime()
    $pkt = $utc.AddHours(5)
    return [PSCustomObject]@{
        utcIso   = $utc.ToString("yyyy-MM-ddTHH:mm:ssZ")
        pktDate  = $pkt.ToString("yyyy-MM-dd")
        pktTime  = $pkt.ToString("HH:mm:ss")
        pktShort = $pkt.ToString("hh:mm tt")
        pktFull  = $pkt.ToString("yyyy-MM-dd HH:mm:ss") + " PKT"
        pktObj   = $pkt
    }
}

function Get-DistanceMeters([double]$lat1, [double]$lon1, [double]$lat2, [double]$lon2) {
    $R = 6371000.0
    $toRad = [Math]::PI / 180.0
    $dLat = ($lat2 - $lat1) * $toRad
    $dLon = ($lon2 - $lon1) * $toRad
    $a = [Math]::Sin($dLat / 2.0) * [Math]::Sin($dLat / 2.0) +
         [Math]::Cos($lat1 * $toRad) * [Math]::Cos($lat2 * $toRad) *
         [Math]::Sin($dLon / 2.0) * [Math]::Sin($dLon / 2.0)
    $c = 2.0 * [Math]::Atan2([Math]::Sqrt($a), [Math]::Sqrt(1.0 - $a))
    return [Math]::Round($R * $c, 1)
}

function Get-MobileConfig($db) {
    $c = if ($db -and $db.PSObject.Properties.Name -contains 'mobileConfig' -and $null -ne $db.mobileConfig) { $db.mobileConfig } else { $null }
    return [PSCustomObject]@{
        appName               = "TFCO Mobile"
        tagline               = "Your TFCO CRM companion application."
        version               = if ($c -and $c.version) { [string]$c.version } else { "1.0.0" }
        releaseDate           = if ($c -and $c.releaseDate) { [string]$c.releaseDate } else { "2026-12-28" }
        serviceEnabled        = if ($c -and $c.PSObject.Properties.Name -contains 'serviceEnabled') { [bool]$c.serviceEnabled } else { $true }
        pwaUrl                = if ($c -and $c.pwaUrl) { [string]$c.pwaUrl } else { "https://crm.tanveerfaisalco.com/mobile/" }
        downloadPageUrl       = if ($c -and $c.downloadPageUrl) { [string]$c.downloadPageUrl } else { "https://crm.tanveerfaisalco.com/mobile/download" }
        androidDownloadUrl    = if ($c -and $c.androidDownloadUrl) { [string]$c.androidDownloadUrl } else { "" }
        iphoneDownloadUrl     = if ($c -and $c.iphoneDownloadUrl) { [string]$c.iphoneDownloadUrl } else { "" }
        androidStatus         = if ($c -and $c.androidDownloadUrl) { "Available" } else { "Install via PWA (Native APK Coming Soon)" }
        iphoneStatus          = if ($c -and $c.iphoneDownloadUrl) { "Available" } else { "Install via Safari Home Screen (App Store Coming Soon)" }
        installInstructions   = if ($c -and $c.installInstructions) { [string]$c.installInstructions } else { "Android (Chrome): Open the Mobile App link and tap 'Install App' or Menu -> Add to Home screen. iPhone (Safari): Open the link in Safari, tap the Share icon, and choose 'Add to Home Screen'." }
        supportInfo           = if ($c -and $c.supportInfo) { [string]$c.supportInfo } else { "For login or attendance support, contact TFCO HR Officer (Rehman Shafiq) or CRM Administrator." }
        officeName            = if ($c -and $c.officeName) { [string]$c.officeName } else { "TFCO Head Office" }
        officeLat             = if ($c -and $null -ne $c.officeLat -and [string]$c.officeLat -ne "") { [double]$c.officeLat } else { $null }
        officeLng             = if ($c -and $null -ne $c.officeLng -and [string]$c.officeLng -ne "") { [double]$c.officeLng } else { $null }
        officeRadiusMeters    = if ($c -and $c.officeRadiusMeters) { [int]$c.officeRadiusMeters } else { 150 }
        clientRadiusMeters    = if ($c -and $c.clientRadiusMeters) { [int]$c.clientRadiusMeters } else { 250 }
        maxAccuracyMeters     = if ($c -and $c.maxAccuracyMeters) { [int]$c.maxAccuracyMeters } else { 100 }
        lateAfterTime         = if ($c -and $c.lateAfterTime) { [string]$c.lateAfterTime } else { "09:30" }
        photoRetentionDays    = if ($c -and $c.photoRetentionDays) { [int]$c.photoRetentionDays } else { 90 }
        receptionQrToken      = if ($c -and $c.receptionQrToken) { [string]$c.receptionQrToken } else { "TFCO-OFFICE-QR-2026" }
        officeIpSyncKey       = if ($c -and $c.officeIpSyncKey) { [string]$c.officeIpSyncKey } else { "TFCO-SYNC-9K4M-7P2X-8Q5W" }
        requireOfficeRouterIp = if ($c -and $c.PSObject.Properties.Name -contains 'requireOfficeRouterIp') { [bool]$c.requireOfficeRouterIp } else { $false }
        officeRouterIps       = if ($c -and $c.officeRouterIps) { @($c.officeRouterIps | Where-Object { -not [string]::IsNullOrWhiteSpace([string]$_) }) } else { @() }
        officeRouterIpMap     = if ($c -and $c.PSObject.Properties.Name -contains 'officeRouterIpMap' -and $null -ne $c.officeRouterIpMap) { $c.officeRouterIpMap } else { [PSCustomObject]@{} }
        locationApprovers     = if ($c -and $c.PSObject.Properties.Name -contains 'locationApprovers' -and $null -ne $c.locationApprovers) { $c.locationApprovers } else {
            [PSCustomObject]@{
                auditSupervisorId    = "usr-acat02"
                advisorySupervisorId = "usr-acat04"
                directorPartnerIds   = @("usr-d01","usr-p01")
            }
        }
        releaseHistory        = if ($c -and $c.releaseHistory) { @($c.releaseHistory) } else { @([PSCustomObject]@{ version="1.0.0"; date="2026-12-28"; notes="Initial release: GPS-first attendance, live camera verification, office & client-site check-in/out, HR verification." }) }
        updatedAt             = if ($c -and $c.updatedAt) { [string]$c.updatedAt } else { "" }
        updatedBy             = if ($c -and $c.updatedBy) { [string]$c.updatedBy } else { "" }
    }
}

function Get-LocationApproverMap($db) {
    $cfg = Get-MobileConfig $db
    $m = $cfg.locationApprovers
    $audId = if ($m -and $m.auditSupervisorId) { [string]$m.auditSupervisorId } else { "usr-acat02" }
    $advId = if ($m -and $m.advisorySupervisorId) { [string]$m.advisorySupervisorId } else { "usr-acat04" }
    $dpIds = if ($m -and $m.directorPartnerIds) { @($m.directorPartnerIds | ForEach-Object { [string]$_ } | Where-Object { $_ -ne "" }) } else { @("usr-d01","usr-p01") }
    return [PSCustomObject]@{
        auditSupervisorId    = $audId
        advisorySupervisorId = $advId
        directorPartnerIds   = $dpIds
    }
}

function Get-UserNameById($db, [string]$uid) {
    $u = @($db.users | Where-Object { $_.id -eq $uid }) | Select-Object -First 1
    if ($null -ne $u) { return [string]$u.fullName }
    return $uid
}

function Resolve-LocationApprovers($requester, [string]$assignmentCategory, $db) {
    $map = Get-LocationApproverMap $db
    $cat = if ($assignmentCategory -in @("Audit Assignment","Advisory Assignment","Other / General")) { $assignmentCategory } else { "Other / General" }
    $isSup = ($requester.id -eq $map.auditSupervisorId) -or ($requester.id -eq $map.advisorySupervisorId) -or ($requester.role -eq "Supervisor")

    $rawIds = @()
    $routeLabel = ""
    if ($isSup) {
        $rawIds = @($map.directorPartnerIds)
        $routeLabel = "Supervisor Request -> Director / Partner"
    } elseif ($cat -eq "Audit Assignment") {
        $rawIds = @($map.auditSupervisorId)
        $routeLabel = "Audit Assignment -> Supervisor 1 (Momina)"
    } elseif ($cat -eq "Advisory Assignment") {
        $rawIds = @($map.advisorySupervisorId)
        $routeLabel = "Advisory Assignment -> Supervisor 2 (Aitezaz)"
    } else {
        $rawIds = @($map.directorPartnerIds)
        $routeLabel = "Other Staff / General -> Director / Partner"
    }

    # Strictly prevent self-approval!
    $finalIds = @($rawIds | Where-Object { $_ -ne $requester.id -and -not [string]::IsNullOrWhiteSpace($_) } | Select-Object -Unique)
    if ($finalIds.Count -eq 0) {
        $finalIds = @($map.directorPartnerIds | Where-Object { $_ -ne $requester.id } | Select-Object -Unique)
    }
    $names = @($finalIds | ForEach-Object { Get-UserNameById $db $_ })
    return [PSCustomObject]@{
        approverIds   = $finalIds
        approverNames = $names
        routeLabel    = $routeLabel
    }
}

function New-WorkLocationRequest($body, $db, $user, [bool]$autoFromCheckIn = $false) {
    $now = Get-PktNow
    $locType = if ($body.workLocationType -in @("Client Site","Other Authorized Location")) { [string]$body.workLocationType } else { "" }
    if ([string]::IsNullOrWhiteSpace($locType)) {
        return [PSCustomObject]@{ error="Work Location Request applies to 'Client Site' or 'Other Authorized Location'."; code=400 }
    }
    $cat = if ($body.assignmentCategory -in @("Audit Assignment","Advisory Assignment","Other / General")) { [string]$body.assignmentCategory } else { "Other / General" }
    $reqDate = if ($body.requestDate -and [string]$body.requestDate -match '^\d{4}-\d{2}-\d{2}$') { [string]$body.requestDate } else { $now.pktDate }
    $endDate = if ($body.endDate -and [string]$body.endDate -match '^\d{4}-\d{2}-\d{2}$') { [string]$body.endDate } else { $reqDate }
    $reason = if ($body.reason) { ([string]$body.reason).Trim() } elseif ($body.explanation) { ([string]$body.explanation).Trim() } else { "" }
    $siteAddr = if ($body.siteAddress) { ([string]$body.siteAddress).Trim() } else { "" }

    $clientId = ""; $clientCode = ""; $clientName = ""; $engId = ""; $engTitle = ""
    if ($locType -eq "Client Site") {
        $cid = ([string]$body.clientId).Trim()
        if ([string]::IsNullOrWhiteSpace($cid)) { return [PSCustomObject]@{ error="Please select a client for a Client Site request."; code=400 } }
        $cl = @($db.clients | Where-Object { $_.id -eq $cid }) | Select-Object -First 1
        if ($null -eq $cl) { return [PSCustomObject]@{ error="Selected client not found."; code=404 } }
        $perm = Get-UserAiScope $user
        $isAuth = $perm.canAllClients -or ($cl.assignedEmployee -eq $user.id) -or ($cl.assignedEmployee -eq $user.fullName) -or ($cl.manager -eq $user.fullName)
        if (-not $isAuth) { return [PSCustomObject]@{ error="Access denied: You are not authorized for this client."; code=403 } }
        $clientId = [string]$cl.id
        $clientCode = if ($cl.code) { [string]$cl.code } else { $clientId }
        $clientName = [string]$cl.name
        if ($body.engagementId) {
            $e = @($db.engagements | Where-Object { $_.id -eq [string]$body.engagementId -and $_.clientId -eq $clientId }) | Select-Object -First 1
            if ($null -ne $e) { $engId = [string]$e.id; $engTitle = [string]$e.serviceType }
        }
    }

    $routing = Resolve-LocationApprovers $user $cat $db
    $rid = "WLR-" + $now.pktObj.ToString("yyyyMMdd") + "-" + (Get-Random -Minimum 1000 -Maximum 9999)
    $wlr = [PSCustomObject]@{
        requestId           = $rid
        employeeId          = [string]$user.id
        staffId             = if ($user.staffId) { [string]$user.staffId } else { [string]$user.username }
        employeeName        = [string]$user.fullName
        employeeRole        = [string]$user.role
        department          = if ($user.department) { [string]$user.department } else { "" }
        requestDate         = $reqDate
        endDate             = $endDate
        workLocationType    = $locType
        assignmentCategory  = $cat
        clientId            = $clientId
        clientCode          = $clientCode
        clientName          = $clientName
        engagementId        = $engId
        engagementTitle     = $engTitle
        siteAddress         = $siteAddr
        reason              = if ($reason) { $reason } elseif ($autoFromCheckIn) { "Auto-created from mobile Check-In" } else { "" }
        routedApproverIds   = @($routing.approverIds)
        routedApproverNames = @($routing.approverNames)
        routeLabel          = $routing.routeLabel
        status              = "Pending Approval"
        decisionBy          = ""
        decisionById        = ""
        decisionAtUtc       = ""
        decisionAtPkt       = ""
        decisionRemarks     = ""
        autoFromCheckIn     = $autoFromCheckIn
        createdAtUtc        = $now.utcIso
        createdAtPkt        = $now.pktFull
        updatedAtUtc        = $now.utcIso
    }

    $list = New-Object System.Collections.ArrayList
    foreach ($x in @($db.workLocationRequests)) { if ($null -ne $x) { [void]$list.Add($x) } }
    [void]$list.Add($wlr)
    $db | Add-Member -NotePropertyName "workLocationRequests" -NotePropertyValue $list.ToArray() -Force
    $db.updatedAt = $now.utcIso
    Add-AuditLog $db $user "WORK_LOCATION_REQUEST_CREATED" "workLocationRequest" $rid "Submitted $locType ($cat) for $reqDate -> Routed to: $($routing.approverNames -join ', ')"
    return [PSCustomObject]@{ ok=$true; request=$wlr }
}

function Invoke-WorkLocationDecision([string]$reqId, $body, $db, $user) {
    $now = Get-PktNow
    $wlr = @($db.workLocationRequests | Where-Object { $_.requestId -eq $reqId }) | Select-Object -First 1
    if ($null -eq $wlr) { return [PSCustomObject]@{ error="Work Location Request not found."; code=404 } }

    # Strictly prevent self-approval!
    if ($wlr.employeeId -eq $user.id) {
        return [PSCustomObject]@{ error="Self-approval is strictly prohibited. Your request must be approved by $($wlr.routedApproverNames -join ' or ')."; code=403 }
    }
    $allowedApprovers = @($wlr.routedApproverIds | ForEach-Object { [string]$_ })
    if (($allowedApprovers -notcontains $user.id) -and ($user.role -ne "Administrator")) {
        return [PSCustomObject]@{ error="Permission denied: This request is routed exclusively to $($wlr.routedApproverNames -join ' or ')."; code=403 }
    }

    $dec = if ($body.decision -in @("Approved","Rejected")) { [string]$body.decision } else { "" }
    if ([string]::IsNullOrWhiteSpace($dec)) { return [PSCustomObject]@{ error="Decision must be 'Approved' or 'Rejected'."; code=400 } }
    $rem = if ($body.remarks) { ([string]$body.remarks).Trim() } else { "" }
    if ($dec -eq "Rejected" -and [string]::IsNullOrWhiteSpace($rem)) {
        return [PSCustomObject]@{ error="Remarks are required when rejecting a Work Location Request."; code=400 }
    }

    $wlr | Add-Member -NotePropertyName "status"          -NotePropertyValue $dec -Force
    $wlr | Add-Member -NotePropertyName "decisionBy"      -NotePropertyValue $user.fullName -Force
    $wlr | Add-Member -NotePropertyName "decisionById"    -NotePropertyValue $user.id -Force
    $wlr | Add-Member -NotePropertyName "decisionAtUtc"   -NotePropertyValue $now.utcIso -Force
    $wlr | Add-Member -NotePropertyName "decisionAtPkt"   -NotePropertyValue $now.pktFull -Force
    $wlr | Add-Member -NotePropertyName "decisionRemarks" -NotePropertyValue $rem -Force
    $wlr | Add-Member -NotePropertyName "updatedAtUtc"    -NotePropertyValue $now.utcIso -Force

    # Sync decision to any linked attendance records!
    foreach ($att in @($db.attendanceRecords | Where-Object { $_.locationRequestId -eq $reqId })) {
        $att | Add-Member -NotePropertyName "locationRequestStatus" -NotePropertyValue $dec -Force
        $att | Add-Member -NotePropertyName "locationApprovedBy"    -NotePropertyValue $user.fullName -Force
        if ($dec -eq "Rejected") {
            $att | Add-Member -NotePropertyName "approvalStatus" -NotePropertyValue "Rejected" -Force
            $att | Add-Member -NotePropertyName "hrRemarks"      -NotePropertyValue "Work Location Request rejected by $($user.fullName): $rem" -Force
        }
        $att | Add-Member -NotePropertyName "updatedAt" -NotePropertyValue $now.utcIso -Force
    }

    $db.updatedAt = $now.utcIso
    Add-AuditLog $db $user "WORK_LOCATION_REQUEST_$($dec.ToUpper())" "workLocationRequest" $reqId "$dec request for $($wlr.employeeName) ($($wlr.workLocationType)): $rem"
    return [PSCustomObject]@{ ok=$true; request=$wlr }
}

function Test-CanReviewAttendance($user) {
    if ($null -eq $user) { return $false }
    # Exclusive HR Officer control + Administrator oversight
    return ($user.role -in @("HR Officer","Administrator"))
}

function Test-CanViewAllAttendance($user) {
    if ($null -eq $user) { return $false }
    return ($user.role -in @("HR Officer","Administrator","Partner","Executive Director"))
}

function Save-AttendancePhoto([string]$dataDir, [string]$attId, [string]$kind, [string]$photoDataUrl, $db) {
    if ([string]::IsNullOrWhiteSpace($photoDataUrl)) { return $null }
    # Strip data URL prefix
    $b64 = $photoDataUrl
    if ($b64 -match '^data:image/(jpeg|jpg|png|webp);base64,(.+)$') {
        $b64 = $Matches[2]
    }
    try {
        $bytes = [Convert]::FromBase64String($b64)
    } catch {
        throw "Invalid camera photo payload."
    }
    if ($bytes.Length -lt 500) { throw "Camera photo is empty or too small." }
    if ($bytes.Length -gt 5242880) { throw "Camera photo exceeds 5 MB limit." }

    # Compute SHA-256 hash to detect reused photographs!
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $hashBytes = $sha.ComputeHash($bytes)
        $photoHash = ([BitConverter]::ToString($hashBytes) -replace '-', '').ToLowerInvariant()
    } finally { $sha.Dispose() }

    $reused = $false
    foreach ($rec in @($db.attendanceRecords)) {
        if ($rec.checkInPhotoHash -eq $photoHash -or $rec.checkOutPhotoHash -eq $photoHash) {
            $reused = $true; break
        }
    }

    $photoDir = Join-Path $dataDir "attendance_photos"
    if (-not (Test-Path $photoDir)) { New-Item -ItemType Directory -Path $photoDir -Force | Out-Null }
    $fileName = "${attId}_${kind}.jpg"
    $fullPath = Join-Path $photoDir $fileName
    [System.IO.File]::WriteAllBytes($fullPath, $bytes)

    return [PSCustomObject]@{
        fileName  = $fileName
        photoHash = $photoHash
        sizeBytes = $bytes.Length
        reused    = $reused
    }
}

function Test-OfficeRouterIpMatch([string]$clientIp, $allowedList) {
    if ([string]::IsNullOrWhiteSpace($clientIp)) { return $false }
    $cip = $clientIp.Trim()
    foreach ($pat in @($allowedList)) {
        $p = ([string]$pat).Trim()
        if ([string]::IsNullOrWhiteSpace($p)) { continue }
        if ($p -eq $cip) { return $true }
        if ($p.EndsWith("*")) {
            $pref = $p.TrimEnd("*")
            if ($pref.Length -ge 4 -and $cip.StartsWith($pref)) { return $true }
        }
    }
    return $false
}

function Invoke-AttendanceCheckIn($body, $db, $user, [string]$dataDir, [string]$clientIp = "") {
    $now = Get-PktNow
    $cfg = Get-MobileConfig $db
    if (-not $cfg.serviceEnabled) { throw "TFCO Mobile attendance service is currently paused by Administrator." }

    $records = New-Object System.Collections.ArrayList
    foreach ($r in @($db.attendanceRecords)) { if ($null -ne $r) { [void]$records.Add($r) } }

    # Duplicate / active session protection (server-side!)
    $openToday = @($records | Where-Object { $_.employeeId -eq $user.id -and $_.attendanceDate -eq $now.pktDate -and [string]::IsNullOrWhiteSpace([string]$_.checkOutTimeUtc) }) | Select-Object -First 1
    if ($null -ne $openToday) {
        return [PSCustomObject]@{ error="You already have an active Check-In today ($($openToday.checkInTimePkt)). Please Check Out first."; code=409; existing=$openToday }
    }
    $clientReqId = if ($body.requestId) { [string]$body.requestId } else { "" }
    if ($clientReqId) {
        $dupReq = @($records | Where-Object { $_.requestId -eq $clientReqId }) | Select-Object -First 1
        if ($null -ne $dupReq) { return [PSCustomObject]@{ ok=$true; duplicateIgnored=$true; record=$dupReq } }
    }

    $locType = if ($body.workLocationType -in @("TFCO Office","Client Site","Other Authorized Location")) { [string]$body.workLocationType } else { "TFCO Office" }
    $verMethod = if ($body.verificationMethod -in @("GPS","Camera","GPS+Camera","Manual Exception")) { [string]$body.verificationMethod } else { "GPS" }
    $explanation = if ($body.explanation) { ([string]$body.explanation).Trim() } else { "" }

    # Client-site validation (RBAC enforced!)
    $clientId = ""; $clientName = ""; $clientCode = ""; $engId = ""; $engTitle = ""
    $targetClient = $null
    if ($locType -eq "Client Site") {
        $cid = ([string]$body.clientId).Trim()
        if ([string]::IsNullOrWhiteSpace($cid)) { return [PSCustomObject]@{ error="Please select a client for Client Site attendance."; code=400 } }
        $targetClient = @($db.clients | Where-Object { $_.id -eq $cid }) | Select-Object -First 1
        if ($null -eq $targetClient) { return [PSCustomObject]@{ error="Selected client was not found."; code=404 } }
        $perm = Get-UserAiScope $user
        $isAuth = $perm.canAllClients -or ($targetClient.assignedEmployee -eq $user.id) -or ($targetClient.assignedEmployee -eq $user.fullName) -or ($targetClient.manager -eq $user.fullName)
        if (-not $isAuth) { return [PSCustomObject]@{ error="Access denied: You are not authorized to select this client."; code=403 } }
        $clientId = [string]$targetClient.id
        $clientName = [string]$targetClient.name
        $clientCode = if ($targetClient.code) { [string]$targetClient.code } else { $clientId }
        if ($body.engagementId) {
            $e = @($db.engagements | Where-Object { $_.id -eq [string]$body.engagementId -and $_.clientId -eq $clientId }) | Select-Object -First 1
            if ($null -ne $e) { $engId = [string]$e.id; $engTitle = [string]$e.serviceType }
        }
    }

    $attId = "ATT-" + $now.pktObj.ToString("yyyyMMdd") + "-" + (Get-Random -Minimum 1000 -Maximum 9999)
    $flags = New-Object System.Collections.ArrayList
    $distMeters = $null
    $gpsLat = $null; $gpsLng = $null; $gpsAcc = $null
    $approvalStatus = "Approved"
    $attendanceStatus = "Present"

    # Check late arrival against configurable PKT start time
    $lateParts = $cfg.lateAfterTime.Split(':')
    if ($lateParts.Count -ge 2) {
        $lateCut = $now.pktObj.Date.AddHours([int]$lateParts[0]).AddMinutes([int]$lateParts[1])
        if ($now.pktObj -gt $lateCut) { $attendanceStatus = "Late" }
    }

    # Process GPS if provided
    $hasGps = ($null -ne $body.latitude -and $null -ne $body.longitude -and [string]$body.latitude -ne "" -and [string]$body.longitude -ne "")
    if ($hasGps) {
        $gpsLat = [double]$body.latitude
        $gpsLng = [double]$body.longitude
        $gpsAcc = if ($null -ne $body.accuracy -and [string]$body.accuracy -ne "") { [Math]::Round([double]$body.accuracy, 1) } else { $null }

        if ($gpsLat -lt -90 -or $gpsLat -gt 90 -or $gpsLng -lt -180 -or $gpsLng -gt 180 -or ($gpsLat -eq 0 -and $gpsLng -eq 0)) {
            [void]$flags.Add("Suspicious GPS Coordinates")
            $approvalStatus = "Pending Verification"
        }
        if ($null -ne $gpsAcc -and $gpsAcc -gt $cfg.maxAccuracyMeters) {
            [void]$flags.Add("Low GPS Accuracy (${gpsAcc}m)")
            $approvalStatus = "Pending Verification"
        }
        if ($body.coordAgeSec -and [double]$body.coordAgeSec -gt 120) {
            [void]$flags.Add("Stale Coordinates")
            $approvalStatus = "Pending Verification"
        }
        if ($body.possibleMock -eq $true) {
            [void]$flags.Add("Possible Mock Location Signal")
            $approvalStatus = "Pending Verification"
        }

        if ($locType -eq "TFCO Office") {
            if ($null -ne $cfg.officeLat -and $null -ne $cfg.officeLng) {
                $distMeters = Get-DistanceMeters $gpsLat $gpsLng $cfg.officeLat $cfg.officeLng
                if ($distMeters -gt $cfg.officeRadiusMeters) {
                    [void]$flags.Add("Outside Authorized Office Geofence (${distMeters}m > $($cfg.officeRadiusMeters)m)")
                    $approvalStatus = "Pending Verification"
                }
            } else {
                [void]$flags.Add("Office GPS Coordinates Not Yet Configured by Admin")
                $approvalStatus = "Pending Verification"
            }
        } elseif ($locType -eq "Client Site" -and $null -ne $targetClient) {
            $hasClientCoords = ($targetClient.PSObject.Properties.Name -contains 'siteLat') -and ($null -ne $targetClient.siteLat) -and ([string]$targetClient.siteLat -ne "")
            if ($hasClientCoords) {
                $cRad = if ($targetClient.siteRadiusMeters) { [int]$targetClient.siteRadiusMeters } else { $cfg.clientRadiusMeters }
                $distMeters = Get-DistanceMeters $gpsLat $gpsLng ([double]$targetClient.siteLat) ([double]$targetClient.siteLng)
                if ($distMeters -gt $cRad) {
                    [void]$flags.Add("Outside Client Site Geofence (${distMeters}m > ${cRad}m)")
                    $approvalStatus = "Pending Verification"
                }
            } else {
                [void]$flags.Add("Client Location Not Registered (Unverified)")
                $approvalStatus = "Pending Verification"
            }
        } elseif ($locType -eq "Other Authorized Location") {
            [void]$flags.Add("Other Authorized Location")
            $approvalStatus = "Pending Verification"
        }
    } else {
        if ($verMethod -eq "GPS") {
            [void]$flags.Add("GPS Unavailable")
            $approvalStatus = "Pending Verification"
        }
    }

    # Process live camera photo if provided (Camera-only always requires HR verification!)
    $photoRef = ""; $photoHash = ""
    if (-not [string]::IsNullOrWhiteSpace([string]$body.photoDataUrl)) {
        if ($body.liveCameraCaptured -ne $true) {
            return [PSCustomObject]@{ error="Gallery uploads are not allowed. Please capture a live camera photograph."; code=400 }
        }
        $pRes = Save-AttendancePhoto $dataDir $attId "in" ([string]$body.photoDataUrl) $db
        $photoRef = $pRes.fileName
        $photoHash = $pRes.photoHash
        if ($pRes.reused) {
            [void]$flags.Add("Possible Reused Photograph")
            $approvalStatus = "Pending Verification"
        }
        if ($verMethod -eq "Camera") {
            [void]$flags.Add("Camera-Only Verification (HR Review Required)")
            $approvalStatus = "Pending Verification"
        }
    } elseif ($verMethod -eq "Camera") {
        return [PSCustomObject]@{ error="A live camera photograph is required when Camera verification is selected."; code=400 }
    }

    if ($body.exceptionReason -and -not [string]::IsNullOrWhiteSpace([string]$body.exceptionReason)) {
        [void]$flags.Add([string]$body.exceptionReason)
        $approvalStatus = "Pending Verification"
    }

    # 4-Way Matching checks for TFCO Office (Employee ID + Reception QR + GPS + Office Router IP)
    $scannedQr = if ($body.receptionQrToken) { ([string]$body.receptionQrToken).Trim() } else { "" }
    $qrMatched = $false
    if (-not [string]::IsNullOrWhiteSpace($scannedQr)) {
        if ($scannedQr -eq $cfg.receptionQrToken) {
            $qrMatched = $true
        } else {
            [void]$flags.Add("Invalid or Revoked Office Reception QR Code")
            $approvalStatus = "Pending Verification"
        }
    }
    $routerIps = @($cfg.officeRouterIps | ForEach-Object { ([string]$_).Trim() } | Where-Object { $_ -ne "" })
    $routerMatched = $null
    if ($locType -eq "TFCO Office" -and $routerIps.Count -gt 0) {
        $routerMatched = Test-OfficeRouterIpMatch $clientIp $routerIps
        if (-not $routerMatched -and $cfg.requireOfficeRouterIp) {
            [void]$flags.Add("Not Connected to Office Wi-Fi Router (Detected IP: $clientIp)")
            $approvalStatus = "Pending Verification"
        }
    }
    $gpsOk = ($hasGps -and (($flags | Where-Object { $_ -match 'Geofence|Suspicious GPS|Low GPS|Stale|Mock|Not Yet Configured|Not Registered' }).Count -eq 0))
    $wayChecks = @("ID:OK")
    if ($qrMatched) { $wayChecks += "QR:OK" }
    if ($gpsOk) { $wayChecks += "GPS:OK" } elseif ($hasGps) { $wayChecks += "GPS:WARN" }
    if ($routerMatched -eq $true) { $wayChecks += "WiFi:OK" } elseif ($routerMatched -eq $false) { $wayChecks += "WiFi:MISMATCH" }
    $fourWaySummary = ($wayChecks -join " | ")

    # Link existing Approved Work Location Request OR auto-create Pending Approval Request for Client Site / Other Authorized Location!
    $wlrId = ""; $wlrStatus = ""; $wlrApprovedBy = ""; $wlrCat = if ($body.assignmentCategory) { [string]$body.assignmentCategory } else { "Other / General" }
    if ($locType -in @("Client Site","Other Authorized Location")) {
        $matchedWlr = @($db.workLocationRequests | Where-Object {
            $_.employeeId -eq $user.id -and $_.status -eq "Approved" -and $_.workLocationType -eq $locType -and
            $now.pktDate -ge $_.requestDate -and $now.pktDate -le $(if ($_.endDate) { $_.endDate } else { $_.requestDate }) -and
            ($locType -ne "Client Site" -or $_.clientId -eq $clientId)
        } | Sort-Object @{Expression={ if ($_.assignmentCategory -eq $wlrCat) { 0 } else { 1 } }}, @{Expression='createdAtUtc';Descending=$true}) | Select-Object -First 1

        if ($null -ne $matchedWlr) {
            $wlrId = [string]$matchedWlr.requestId
            $wlrStatus = "Approved"
            $wlrApprovedBy = [string]$matchedWlr.decisionBy
            $wlrCat = [string]$matchedWlr.assignmentCategory
        } else {
            $autoReq = New-WorkLocationRequest ([PSCustomObject]@{
                workLocationType   = $locType
                assignmentCategory = $wlrCat
                clientId           = $clientId
                engagementId       = $engId
                requestDate        = $now.pktDate
                explanation        = $explanation
            }) $db $user $true
            if ($autoReq.ok -and $autoReq.request) {
                $wlrId = [string]$autoReq.request.requestId
                $wlrStatus = "Pending Approval"
                [void]$flags.Add("Work Location Request $wlrId Pending Approval ($($autoReq.request.routedApproverNames -join ' / '))")
                $approvalStatus = "Pending Verification"
            }
        }
    }

    $rec = [PSCustomObject]@{
        attendanceId        = $attId
        requestId           = $clientReqId
        employeeId          = [string]$user.id
        staffId             = if ($user.staffId) { [string]$user.staffId } else { [string]$user.username }
        employeeName        = [string]$user.fullName
        department          = if ($user.department) { [string]$user.department } else { "" }
        designation         = if ($user.designation) { [string]$user.designation } else { [string]$user.role }
        attendanceDate      = $now.pktDate
        checkInTimeUtc      = $now.utcIso
        checkInTimePkt      = $now.pktFull
        checkInShortPkt     = $now.pktShort
        checkOutTimeUtc     = ""
        checkOutTimePkt     = ""
        checkOutShortPkt    = ""
        durationMinutes     = $null
        durationDisplay     = ""
        isBillableTimesheet = $false
        workLocationType    = $locType
        clientId            = $clientId
        clientCode          = $clientCode
        clientName          = $clientName
        engagementId        = $engId
        engagementTitle     = $engTitle
        gpsLatitude         = $gpsLat
        gpsLongitude        = $gpsLng
        locationAccuracy    = $gpsAcc
        distanceMeters      = $distMeters
        checkOutLat         = $null
        checkOutLng         = $null
        checkOutAccuracy    = $null
        verificationMethod  = $verMethod
        photoReference      = $photoRef
        checkInPhotoHash    = $photoHash
        checkOutPhotoRef    = ""
        checkOutPhotoHash   = ""
        clientIp            = $clientIp
        receptionQrVerified = $qrMatched
        routerIpMatched     = $routerMatched
        fourWaySummary      = $fourWaySummary
        locationRequestId   = $wlrId
        locationRequestStatus = $wlrStatus
        locationApprovedBy  = $wlrApprovedBy
        assignmentCategory  = $wlrCat
        flags               = @($flags)
        explanation         = $explanation
        attendanceStatus    = $attendanceStatus
        approvalStatus      = $approvalStatus
        approvedBy          = if ($approvalStatus -eq "Approved") { "System (Verified Geofence)" } else { "" }
        approvedAt          = if ($approvalStatus -eq "Approved") { $now.utcIso } else { "" }
        hrRemarks           = ""
        createdAt           = $now.utcIso
        updatedAt           = $now.utcIso
    }

    [void]$records.Add($rec)
    $db | Add-Member -NotePropertyName "attendanceRecords" -NotePropertyValue $records.ToArray() -Force
    $db.updatedAt = $now.utcIso
    Add-AuditLog $db $user "ATTENDANCE_CHECK_IN" "attendance" $attId "Check-in ($locType, $verMethod, status=$attendanceStatus, approval=$approvalStatus)"
    return [PSCustomObject]@{ ok=$true; record=$rec }
}

function Invoke-AttendanceCheckOut($body, $db, $user, [string]$dataDir, [string]$clientIp = "") {
    $now = Get-PktNow
    $cfg = Get-MobileConfig $db
    $records = @($db.attendanceRecords)
    $open = @($records | Where-Object { $_.employeeId -eq $user.id -and [string]::IsNullOrWhiteSpace([string]$_.checkOutTimeUtc) } | Sort-Object checkInTimeUtc -Descending) | Select-Object -First 1
    if ($null -eq $open) {
        return [PSCustomObject]@{ error="No active Check-In session found to Check Out. Please Check In first."; code=400 }
    }

    $inUtc = [DateTime]::Parse($open.checkInTimeUtc).ToUniversalTime()
    $outUtc = [DateTime]::Parse($now.utcIso).ToUniversalTime()
    $mins = [int][Math]::Max(0, [Math]::Round(($outUtc - $inUtc).TotalMinutes))
    $hrs = [int][Math]::Floor($mins / 60)
    $remM = $mins % 60
    $durDisp = "${hrs}h ${remM}m"

    $open | Add-Member -NotePropertyName "checkOutTimeUtc"  -NotePropertyValue $now.utcIso -Force
    $open | Add-Member -NotePropertyName "checkOutTimePkt"  -NotePropertyValue $now.pktFull -Force
    $open | Add-Member -NotePropertyName "checkOutShortPkt" -NotePropertyValue $now.pktShort -Force
    $open | Add-Member -NotePropertyName "durationMinutes"  -NotePropertyValue $mins -Force
    $open | Add-Member -NotePropertyName "durationDisplay"  -NotePropertyValue $durDisp -Force
    $open | Add-Member -NotePropertyName "checkOutClientIp" -NotePropertyValue $clientIp -Force

    # Check-out 4-way verification (Office Reception QR + GPS + Office Router IP)
    $coFlags = New-Object System.Collections.ArrayList
    foreach ($fl in @($open.flags)) { if ($fl) { [void]$coFlags.Add([string]$fl) } }
    $scannedQr = if ($body.receptionQrToken) { ([string]$body.receptionQrToken).Trim() } else { "" }
    if (-not [string]::IsNullOrWhiteSpace($scannedQr)) {
        if ($scannedQr -eq $cfg.receptionQrToken) {
            $open | Add-Member -NotePropertyName "checkOutQrVerified" -NotePropertyValue $true -Force
        } else {
            [void]$coFlags.Add("Check-Out: Invalid/Revoked Reception QR")
            $open | Add-Member -NotePropertyName "approvalStatus" -NotePropertyValue "Pending Verification" -Force
        }
    }
    if ($open.workLocationType -eq "TFCO Office" -and $cfg.requireOfficeRouterIp -and @($cfg.officeRouterIps).Count -gt 0) {
        $rIps = @($cfg.officeRouterIps | ForEach-Object { ([string]$_).Trim() })
        if (-not (Test-OfficeRouterIpMatch $clientIp $rIps)) {
            [void]$coFlags.Add("Check-Out: Not on Office Wi-Fi Router (IP: $clientIp)")
            $open | Add-Member -NotePropertyName "approvalStatus" -NotePropertyValue "Pending Verification" -Force
        }
    }
    if ($null -ne $body.latitude -and $null -ne $body.longitude -and [string]$body.latitude -ne "") {
        $coLat = [double]$body.latitude; $coLng = [double]$body.longitude
        $open | Add-Member -NotePropertyName "checkOutLat" -NotePropertyValue $coLat -Force
        $open | Add-Member -NotePropertyName "checkOutLng" -NotePropertyValue $coLng -Force
        if ($null -ne $body.accuracy -and [string]$body.accuracy -ne "") {
            $open | Add-Member -NotePropertyName "checkOutAccuracy" -NotePropertyValue ([Math]::Round([double]$body.accuracy, 1)) -Force
        }
        if ($open.workLocationType -eq "TFCO Office" -and $null -ne $cfg.officeLat -and $null -ne $cfg.officeLng) {
            $coDist = Get-DistanceMeters $coLat $coLng $cfg.officeLat $cfg.officeLng
            $open | Add-Member -NotePropertyName "checkOutDistMeters" -NotePropertyValue $coDist -Force
            if ($coDist -gt $cfg.officeRadiusMeters) {
                [void]$coFlags.Add("Check-Out Outside Office Geofence (${coDist}m)")
                $open | Add-Member -NotePropertyName "approvalStatus" -NotePropertyValue "Pending Verification" -Force
            }
        }
    }
    $open | Add-Member -NotePropertyName "flags" -NotePropertyValue $coFlags.ToArray() -Force
    if (-not [string]::IsNullOrWhiteSpace([string]$body.photoDataUrl)) {
        if ($body.liveCameraCaptured -ne $true) {
            return [PSCustomObject]@{ error="Gallery uploads are not allowed. Please capture a live camera photograph."; code=400 }
        }
        $pRes = Save-AttendancePhoto $dataDir $open.attendanceId "out" ([string]$body.photoDataUrl) $db
        $open | Add-Member -NotePropertyName "checkOutPhotoRef"  -NotePropertyValue $pRes.fileName -Force
        $open | Add-Member -NotePropertyName "checkOutPhotoHash" -NotePropertyValue $pRes.photoHash -Force
    }
    if ($body.explanation -and -not [string]::IsNullOrWhiteSpace([string]$body.explanation)) {
        $prevExp = [string]$open.explanation
        $newExp = if ($prevExp) { "$prevExp | Check-Out: $($body.explanation)" } else { "Check-Out: $($body.explanation)" }
        $open | Add-Member -NotePropertyName "explanation" -NotePropertyValue $newExp -Force
    }
    $open | Add-Member -NotePropertyName "updatedAt" -NotePropertyValue $now.utcIso -Force
    $db.updatedAt = $now.utcIso
    Add-AuditLog $db $user "ATTENDANCE_CHECK_OUT" "attendance" $open.attendanceId "Check-out ($durDisp, PKT=$($now.pktShort))"
    return [PSCustomObject]@{ ok=$true; record=$open }
}

function Get-AttendanceSummary($db, [string]$dateStr) {
    $now = Get-PktNow
    $d = if ([string]::IsNullOrWhiteSpace($dateStr)) { $now.pktDate } else { $dateStr }
    $activeUsers = @($db.users | Where-Object { $_.active -ne $false -and $_.deleted -ne $true })
    $dayRecs = @($db.attendanceRecords | Where-Object { $_.attendanceDate -eq $d })
    $presentEmpIds = @($dayRecs | Select-Object -ExpandProperty employeeId -Unique)

    return [PSCustomObject]@{
        date                = $d
        totalStaff          = $activeUsers.Count
        presentEmployees    = $presentEmpIds.Count
        absentEmployees     = [Math]::Max(0, $activeUsers.Count - $presentEmpIds.Count)
        lateArrivals        = @($dayRecs | Where-Object { $_.attendanceStatus -eq "Late" }).Count
        officeAttendance    = @($dayRecs | Where-Object { $_.workLocationType -eq "TFCO Office" }).Count
        clientSiteAttendance= @($dayRecs | Where-Object { $_.workLocationType -eq "Client Site" }).Count
        pendingVerification = @($dayRecs | Where-Object { $_.approvalStatus -eq "Pending Verification" }).Count
        missingCheckOuts    = @($dayRecs | Where-Object { [string]::IsNullOrWhiteSpace([string]$_.checkOutTimeUtc) }).Count
    }
}
