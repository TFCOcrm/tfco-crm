param(
    [string]$BaseUrl = "http://localhost:8080",
    [string]$DbPath  = "D:\CRM_TFCO\data\database.json"
)
$ErrorActionPreference = "Stop"

# Take a clean backup before test so we can restore exact test-only mutations cleanly
$preJson = Get-Content $DbPath -Raw -Encoding UTF8
$adminLogin = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}'
$hdr = @{ 'X-Auth-Token' = $adminLogin.token }
$db = $preJson | ConvertFrom-Json

$tests = New-Object System.Collections.ArrayList
function Add-T([string]$n, [bool]$ok, [string]$d) { [void]$tests.Add([PSCustomObject]@{ name=$n; passed=$ok; detail=$d }) }

try {
    $inactiveClient = @($db.clients | Where-Object { $_.clientStatus -eq 'Inactive' }) | Select-Object -First 1
    $cName = [string]$inactiveClient.name
    $cId   = [string]$inactiveClient.id

    # 1. Exact existing client name match
    $d1 = Invoke-RestMethod -Uri ("$BaseUrl/api/clients/check-duplicate?name=" + [Uri]::EscapeDataString($cName)) -Headers $hdr
    Add-T "1. Duplicate Check — Exact existing name" (@($d1.matches | Where-Object { $_.id -eq $cId -and $_.matchConfidence -ge 90 }).Count -ge 1) "matches=$($d1.count)"

    # 2. Incomplete client name match
    $part = $cName.Substring(0, [Math]::Min(7, $cName.Length))
    $d2 = Invoke-RestMethod -Uri ("$BaseUrl/api/clients/check-duplicate?name=" + [Uri]::EscapeDataString($part)) -Headers $hdr
    Add-T "2. Duplicate Check — Incomplete name ('$part')" (@($d2.matches | Where-Object { $_.id -eq $cId }).Count -ge 1) "matches=$($d2.count)"

    # 3. Misspelled client name match
    $miss = $cName.Substring(0, 2) + "x" + $cName.Substring(3)
    $d3 = Invoke-RestMethod -Uri ("$BaseUrl/api/clients/check-duplicate?name=" + [Uri]::EscapeDataString($miss)) -Headers $hdr
    Add-T "3. Duplicate Check — Misspelled name" ($d3.count -ge 1) "matches=$($d3.count)"

    # 4. Attempt to create unconfirmed duplicate -> HTTP 409 Conflict
    $dupCode = 0
    try { Invoke-RestMethod -Uri "$BaseUrl/api/clients/create-checked" -Method Post -Headers $hdr -ContentType "application/json" -Body (ConvertTo-Json @{ name=$cName }) | Out-Null; $dupCode = 200 }
    catch { $dupCode = [int]$_.Exception.Response.StatusCode }
    Add-T "4. Block unconfirmed duplicate creation (HTTP 409)" ($dupCode -eq 409) "HTTP $dupCode"

    # 5. Reactivate inactive client -> preserves exact permanent Client ID!
    $re = Invoke-RestMethod -Uri "$BaseUrl/api/clients/$cId/reactivate" -Method Post -Headers $hdr
    Add-T "5. Reactivate inactive client preserving permanent ID" ($re.id -eq $cId -and $re.clientStatus -eq 'Active') "id=$($re.id), status=$($re.clientStatus)"

    # 6. Create genuinely new client -> unique sequential TFCO-XXX ID
    $nc = Invoke-RestMethod -Uri "$BaseUrl/api/clients/create-checked" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"name":"Zeta Quantum Holdings (Pvt.) Ltd.","entity":"private"}'
    Add-T "6. Create genuinely new client with unique permanent TFCO-XXX ID" ($nc.id -match '^TFCO-\d{3,}$') "newId=$($nc.id)"

    # 7. Edit 22-field Client Info (incomplete fields allowed) + Audit Trail + Permanent ID unchanged
    $ed = Invoke-RestMethod -Uri "$BaseUrl/api/clients/$($nc.id)/info" -Method Post -Headers $hdr -ContentType "application/json" -Body (ConvertTo-Json @{
        fields = @{ ntn = "9988776-1"; businessSector = "Manufacturing"; remarks = "UAT test update" }
    })
    $hasTrail = @($ed.client.infoAuditTrail | Where-Object { $_.fieldKey -eq 'ntn' -and $_.updatedValue -eq '9988776-1' }).Count -ge 1
    Add-T "7. 22-Field Client Info edit, incomplete save & field audit trail" ($ed.ok -eq $true -and $ed.client.id -eq $nc.id -and $hasTrail) "changed=$($ed.changedCount), trailCount=$(@($ed.client.infoAuditTrail).Count)"

    # 8. Role permissions: Associate blocked on unassigned client (403), allowed on assigned client (200); HR Officer blocked (403)
    $null = Invoke-RestMethod -Uri "$BaseUrl/api/users" -Method Post -Headers $hdr -ContentType "application/json" -Body (ConvertTo-Json @{ username="uat_ci_assoc"; password="CiAssoc@2026"; fullName="UAT CI Assoc"; email="cia@tfco.pk"; role="Associate"; staffId="ACAT-CI"; active=$true })
    $null = Invoke-RestMethod -Uri "$BaseUrl/api/users" -Method Post -Headers $hdr -ContentType "application/json" -Body (ConvertTo-Json @{ username="uat_ci_hr";    password="CiHr@2026";    fullName="UAT CI HR";    email="cih@tfco.pk"; role="HR Officer"; staffId="E-CI"; active=$true })
    $al = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"username":"uat_ci_assoc","password":"CiAssoc@2026"}'
    $hl = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"username":"uat_ci_hr","password":"CiHr@2026"}'

    $aUnauth = 0; $hrUnauth = 0
    try { Invoke-RestMethod -Uri "$BaseUrl/api/clients/$($nc.id)/info" -Method Post -Headers @{ 'X-Auth-Token'=$al.token } -ContentType "application/json" -Body '{"fields":{"remarks":"Blocked"}}' | Out-Null; $aUnauth = 200 } catch { $aUnauth = [int]$_.Exception.Response.StatusCode }
    try { Invoke-RestMethod -Uri "$BaseUrl/api/clients/$($nc.id)/info" -Method Post -Headers @{ 'X-Auth-Token'=$hl.token } -ContentType "application/json" -Body '{"fields":{"remarks":"Blocked"}}' | Out-Null; $hrUnauth = 200 } catch { $hrUnauth = [int]$_.Exception.Response.StatusCode }

    # Assign client to UAT CI Assoc -> now Associate MUST be allowed (200)
    $null = Invoke-RestMethod -Uri "$BaseUrl/api/clients/$($nc.id)/info" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"fields":{"assignedEmployee":"UAT CI Assoc"}}'
    $aAuth = Invoke-RestMethod -Uri "$BaseUrl/api/clients/$($nc.id)/info" -Method Post -Headers @{ 'X-Auth-Token'=$al.token } -ContentType "application/json" -Body '{"fields":{"remarks":"Authorized ACAT edit"}}'

    Add-T "8. RBAC: Unassigned ACAT blocked (403), HR blocked (403), Assigned ACAT allowed (200)" ($aUnauth -eq 403 -and $hrUnauth -eq 403 -and $aAuth.ok -eq $true) "UnassignedACAT=$aUnauth, HR=$hrUnauth, AssignedACAT=$($aAuth.ok)"

    # 9. Verify static assets (tfco_ai_bot.js & client_info_manager.js) served with HTTP 200 & close X button present
    $bJs = Invoke-WebRequest -Uri "$BaseUrl/tfco_ai_bot.js" -UseBasicParsing
    $cJs = Invoke-WebRequest -Uri "$BaseUrl/client_info_manager.js" -UseBasicParsing
    Add-T "9. AI Bot popup X-close button & Client Info 22-field JS served (HTTP 200)" ($bJs.StatusCode -eq 200 -and $bJs.Content -match 'aibotCloseBtn' -and $cJs.StatusCode -eq 200) "botBytes=$($bJs.Content.Length), cliBytes=$($cJs.Content.Length)"
} finally {
    # Restore exact pre-test database so 168 clients & 28 users stay 100% untouched!
    $tmp = "$DbPath.restore.tmp"
    [System.IO.File]::WriteAllText($tmp, $preJson, [System.Text.UTF8Encoding]::new($false))
    Move-Item $tmp $DbPath -Force
}

$pass = @($tests | Where-Object { $_.passed }).Count
Write-Output "=== MODULE 1-3 VERIFICATION SUMMARY: $pass / $($tests.Count) PASSED ==="
foreach ($t in $tests) { Write-Output ("  [{0}] {1} :: {2}" -f $(if ($t.passed) {'PASS'} else {'FAIL'}), $t.name, $t.detail) }
