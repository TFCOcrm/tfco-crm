# ============================================================================
# TFCO CRM — ADMIN-ONLY USER LOGIN, PASSWORD RESET & AUTH HISTORY ENGINE
# Tanveer Faisal & Co., Chartered Accountants, Pakistan
# - Cryptographically secure single-use setup & reset tokens (stored SHA-256 hashed ONLY)
# - Zero plaintext passwords stored, emailed, logged, or displayed
# - Immediate session revocation across BOTH Web CRM and TFCO Mobile
# - Login rate limiting, password policy & permanent Authentication History
# ============================================================================

$script:LoginFailTracker = @{}

function Get-Sha256Hex([string]$text) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($text))
        return ([BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
    } finally { $sha.Dispose() }
}

function New-SecureUrlToken {
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes); $rng.Dispose()
    return ([Convert]::ToBase64String($bytes) -replace '\+', '-' -replace '/', '_' -replace '=', '')
}

function Test-PasswordPolicy([string]$pwd) {
    if ([string]::IsNullOrWhiteSpace($pwd) -or $pwd.Length -lt 8) {
        return "Password must be at least 8 characters long."
    }
    if ($pwd -cnotmatch '[A-Z]') { return "Password must include at least one uppercase letter (A-Z)." }
    if ($pwd -cnotmatch '[a-z]') { return "Password must include at least one lowercase letter (a-z)." }
    if ($pwd -notmatch '[0-9]')  { return "Password must include at least one number (0-9)." }
    if ($pwd -notmatch '[^A-Za-z0-9]') { return "Password must include at least one special character (e.g., @, #, $, !)." }
    return ""
}

function Test-LoginRateLimit([string]$key) {
    $k = ([string]$key).Trim().ToLowerInvariant()
    if (-not $script:LoginFailTracker.ContainsKey($k)) { return $null }
    $rec = $script:LoginFailTracker[$k]
    $now = [DateTime]::UtcNow
    if ($rec.lockedUntil -and $now -lt $rec.lockedUntil) {
        $rem = [int][Math]::Ceiling(($rec.lockedUntil - $now).TotalMinutes)
        return "Too many failed login attempts. Please wait $rem minute(s) before trying again."
    }
    if ($rec.lockedUntil -and $now -ge $rec.lockedUntil) {
        $script:LoginFailTracker.Remove($k)
    }
    return $null
}

function Register-LoginAttempt([string]$key, [bool]$success) {
    $k = ([string]$key).Trim().ToLowerInvariant()
    if ($success) { $script:LoginFailTracker.Remove($k); return }
    $cur = if ($script:LoginFailTracker.ContainsKey($k)) { $script:LoginFailTracker[$k] } else { [PSCustomObject]@{ count=0; lockedUntil=$null } }
    $cur.count++
    if ($cur.count -ge 5) {
        $cur.lockedUntil = [DateTime]::UtcNow.AddMinutes(5)
    }
    $script:LoginFailTracker[$k] = $cur
}

function Add-AuthHistoryEntry($db, [string]$empId, [string]$staffId, [string]$username, [string]$action, [string]$initiatedBy, [string]$result, [string]$reason = "") {
    $now = Get-PktNow
    $list = New-Object System.Collections.ArrayList
    foreach ($x in @($db.authHistory)) { if ($null -ne $x) { [void]$list.Add($x) } }
    $entry = [PSCustomObject]@{
        id          = "AUTH-" + $now.pktObj.ToString("yyyyMMddHHmmss") + "-" + (Get-Random -Minimum 100 -Maximum 999)
        employeeId  = $empId
        staffId     = $staffId
        username    = $username
        action      = $action
        initiatedBy = $initiatedBy
        dateTimePkt = $now.pktFull
        dateTimeUtc = $now.utcIso
        result      = $result
        reason      = $reason
    }
    $list.Insert(0, $entry)
    if ($list.Count -gt 2500) { $list.RemoveRange(2500, $list.Count - 2500) }
    $db | Add-Member -NotePropertyName "authHistory" -NotePropertyValue $list.ToArray() -Force
}

function Revoke-UserAllSessions($Sessions, [string]$userId) {
    if ($null -eq $Sessions) { return 0 }
    $toRevoke = @($Sessions.Keys | Where-Object { $Sessions[$_].userId -eq $userId })
    foreach ($k in $toRevoke) { $Sessions.Remove($k) }
    return $toRevoke.Count
}

function Get-UserAccountStatus($u) {
    if ($u.PSObject.Properties.Name -contains 'accountStatus' -and -not [string]::IsNullOrWhiteSpace([string]$u.accountStatus)) {
        return [string]$u.accountStatus
    }
    if ($u.active -eq $false) { return "Inactive" }
    return "Active"
}

function Get-UserPasswordStatus($u) {
    if ($u.PSObject.Properties.Name -contains 'passwordStatus' -and -not [string]::IsNullOrWhiteSpace([string]$u.passwordStatus)) {
        return [string]$u.passwordStatus
    }
    if ([string]::IsNullOrWhiteSpace([string]$u.passwordHash)) { return "Setup Pending" }
    return "Active"
}

function New-PasswordActionToken($db, $targetUser, $adminUser, [string]$purpose, [int]$expiryHours, [string]$reason, [string]$baseUrl) {
    $now = Get-PktNow
    $hrs = if ($expiryHours -ge 1 -and $expiryHours -le 168) { $expiryHours } else { if ($purpose -eq "setup") { 24 } else { 2 } }
    $expUtc = [DateTime]::UtcNow.AddHours($hrs)
    $expPkt = $expUtc.AddHours(5)

    # Revoke any prior unused tokens for this user
    $tokList = New-Object System.Collections.ArrayList
    foreach ($t in @($db.passwordTokens)) {
        if ($null -eq $t) { continue }
        if ($t.userId -eq $targetUser.id -and -not $t.used -and -not $t.revoked) {
            $t | Add-Member -NotePropertyName "revoked" -NotePropertyValue $true -Force
            $t | Add-Member -NotePropertyName "revokedAtUtc" -NotePropertyValue $now.utcIso -Force
        }
        [void]$tokList.Add($t)
    }

    $rawToken = New-SecureUrlToken
    $tokHash  = Get-Sha256Hex $rawToken
    $tid      = "PTK-" + $now.pktObj.ToString("yyyyMMddHHmmss") + "-" + (Get-Random -Minimum 100 -Maximum 999)

    $tokObj = [PSCustomObject]@{
        tokenId      = $tid
        tokenHash    = $tokHash
        userId       = [string]$targetUser.id
        staffId      = if ($targetUser.staffId) { [string]$targetUser.staffId } else { [string]$targetUser.username }
        username     = [string]$targetUser.username
        purpose      = $purpose # 'setup' | 'reset' | 'assisted-recovery'
        expiresAtUtc = $expUtc.ToString("yyyy-MM-ddTHH:mm:ssZ")
        expiresAtPkt = $expPkt.ToString("yyyy-MM-dd HH:mm:ss") + " PKT"
        used         = $false
        revoked      = $false
        initiatedBy  = [string]$adminUser.fullName
        reason       = $reason
        createdAtUtc = $now.utcIso
        createdAtPkt = $now.pktFull
    }
    [void]$tokList.Add($tokObj)
    $db | Add-Member -NotePropertyName "passwordTokens" -NotePropertyValue $tokList.ToArray() -Force

    if ($purpose -eq "reset" -or $purpose -eq "assisted-recovery") {
        $targetUser | Add-Member -NotePropertyName "passwordStatus" -NotePropertyValue "Reset Required" -Force
    } elseif ($purpose -eq "setup") {
        $targetUser | Add-Member -NotePropertyName "passwordStatus" -NotePropertyValue "Setup Pending" -Force
    }

    $actName = switch ($purpose) {
        "setup"             { "PASSWORD_SETUP_INITIATED" }
        "assisted-recovery" { "ASSISTED_RECOVERY_INITIATED" }
        default             { "PASSWORD_RESET_REQUESTED" }
    }
    Add-AuthHistoryEntry $db $targetUser.id $tokObj.staffId $targetUser.username $actName $adminUser.fullName "Success (Expires $($tokObj.expiresAtPkt))" $reason
    Add-AuditLog $db $adminUser $actName "user" $targetUser.id "$actName for $($targetUser.username) (tokenId=$tid, expires=$($tokObj.expiresAtPkt))"

    $bUrl = if ($baseUrl) { $baseUrl.TrimEnd('/') } else { "https://crm.tanveerfaisalco.com" }
    return [PSCustomObject]@{
        ok           = $true
        tokenId      = $tid
        purpose      = $purpose
        expiresAtPkt = $tokObj.expiresAtPkt
        link         = "$bUrl/reset-password.html?token=$rawToken"
        email        = [string]$targetUser.email
    }
}

function Get-PasswordTokenStatus($db, [string]$rawToken) {
    if ([string]::IsNullOrWhiteSpace($rawToken)) { return [PSCustomObject]@{ valid=$false; error="Missing password token." } }
    $h = Get-Sha256Hex $rawToken.Trim()
    $tok = @($db.passwordTokens | Where-Object { $_.tokenHash -eq $h }) | Select-Object -First 1
    if ($null -eq $tok) { return [PSCustomObject]@{ valid=$false; error="Invalid or unrecognized password link." } }
    if ($tok.used -eq $true) { return [PSCustomObject]@{ valid=$false; error="This single-use link has already been used." } }
    if ($tok.revoked -eq $true) { return [PSCustomObject]@{ valid=$false; error="This link has been revoked by the Administrator." } }
    $expUtc = [DateTime]::Parse($tok.expiresAtUtc).ToUniversalTime()
    if ([DateTime]::UtcNow -gt $expUtc) { return [PSCustomObject]@{ valid=$false; error="This link has expired. Please request a new link from your Administrator." } }

    $u = @($db.users | Where-Object { $_.id -eq $tok.userId }) | Select-Object -First 1
    if ($null -eq $u) { return [PSCustomObject]@{ valid=$false; error="Associated user account not found." } }
    $acSt = Get-UserAccountStatus $u
    if ($acSt -in @("Suspended","Inactive")) {
        return [PSCustomObject]@{ valid=$false; error="This account is currently $acSt. Contact the Administrator." }
    }
    return [PSCustomObject]@{
        valid        = $true
        tokenObj     = $tok
        userObj      = $u
        employeeName = [string]$u.fullName
        purpose      = [string]$tok.purpose
        expiresAtPkt = [string]$tok.expiresAtPkt
    }
}

function Complete-PasswordToken($db, $Sessions, [string]$rawToken, [string]$verifyIdentity, [string]$newPassword, [string]$confirmPassword) {
    $st = Get-PasswordTokenStatus $db $rawToken
    if (-not $st.valid) { return [PSCustomObject]@{ error=$st.error; code=400 } }

    $u = $st.userObj
    $tok = $st.tokenObj

    # Mandatory identity verification (Employee must confirm their Username or Staff ID!)
    $v = ([string]$verifyIdentity).Trim().ToLowerInvariant()
    $uMatch = ($v -eq ([string]$u.username).Trim().ToLowerInvariant()) -or ($u.staffId -and $v -eq ([string]$u.staffId).Trim().ToLowerInvariant())
    if (-not $uMatch) {
        return [PSCustomObject]@{ error="Identity verification failed. Please enter your exact CRM Username or Staff ID."; code=403 }
    }
    if ($newPassword -cne $confirmPassword) {
        return [PSCustomObject]@{ error="Passwords do not match."; code=400 }
    }
    $polErr = Test-PasswordPolicy $newPassword
    if ($polErr) { return [PSCustomObject]@{ error=$polErr; code=400 } }

    $now = Get-PktNow
    $salt = New-Salt
    $hash = Get-PasswordHash $newPassword $salt
    $u | Add-Member -NotePropertyName "passwordSalt"   -NotePropertyValue $salt -Force
    $u | Add-Member -NotePropertyName "passwordHash"   -NotePropertyValue $hash -Force
    $u | Add-Member -NotePropertyName "passwordStatus" -NotePropertyValue "Active" -Force
    $u | Add-Member -NotePropertyName "accountStatus"  -NotePropertyValue "Active" -Force
    $u | Add-Member -NotePropertyName "active"         -NotePropertyValue $true -Force

    $tok | Add-Member -NotePropertyName "used"      -NotePropertyValue $true -Force
    $tok | Add-Member -NotePropertyName "usedAtUtc" -NotePropertyValue $now.utcIso -Force

    # Immediately revoke all existing Web & Mobile sessions!
    $revokedCount = Revoke-UserAllSessions $Sessions $u.id
    $actName = if ($tok.purpose -eq "setup") { "PASSWORD_SETUP_COMPLETED" } else { "PASSWORD_RESET_COMPLETED" }
    Add-AuthHistoryEntry $db $u.id $tok.staffId $u.username $actName $u.fullName "Success ($revokedCount prior session(s) revoked)" "Single-use token $($tok.tokenId)"
    Add-AuditLog $db $u $actName "user" $u.id "$actName for $($u.username); revoked $revokedCount session(s)"
    $db.updatedAt = $now.utcIso
    return [PSCustomObject]@{ ok=$true; username=$u.username; employeeName=$u.fullName; revokedSessions=$revokedCount }
}
