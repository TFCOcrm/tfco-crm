param(
    [string]$BaseUrl = "http://localhost:8080",
    [string]$DbPath  = "D:\CRM_TFCO\data\database.json",
    [string]$OutDir  = "D:\CRM_TFCO\migrations"
)

$ErrorActionPreference = "Stop"
$adminLogin = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}'
$hdr = @{ 'X-Auth-Token' = $adminLogin.token }

$tests = New-Object System.Collections.ArrayList
function Add-Res([string]$name, [bool]$ok, [string]$detail) {
    [void]$tests.Add([PSCustomObject]@{ name=$name; passed=$ok; detail=$detail })
}

# 1. Search existing Client ID
$s1 = Invoke-RestMethod -Uri "$BaseUrl/api/aibot/search?q=abc-qtmh" -Headers $hdr
Add-Res "1. Search existing Client ID (abc-qtmh)" (@($s1.results | Where-Object { $_.id -eq 'abc-qtmh' }).Count -ge 1) "hits=$($s1.count)"

# 2. Search client using incomplete name
$db = Get-Content $DbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$sampleClient = $db.clients[1]
$partial = ([string]$sampleClient.name).Substring(0, [Math]::Min(6, ([string]$sampleClient.name).Length))
$s2 = Invoke-RestMethod -Uri ("$BaseUrl/api/aibot/search?q=" + [Uri]::EscapeDataString($partial)) -Headers $hdr
Add-Res "2. Search incomplete client name ('$partial')" ($s2.count -ge 1) "hits=$($s2.count)"

# 3. Search misspelled query (fuzzy spelling tolerance: 'Regstration' -> Registration)
$s3 = Invoke-RestMethod -Uri "$BaseUrl/api/aibot/search?q=Sales%20Tax%20Regstration" -Headers $hdr
Add-Res "3. Search misspelled query ('Sales Tax Regstration')" (@($s3.results | Where-Object { $_.id -eq 'KB-ST-REG' }).Count -ge 1) "hits=$($s3.count)"

# 4. Recognize "OK Sales Tax Registration" & distinguish Federal vs Provincial
$c1 = Invoke-RestMethod -Uri "$BaseUrl/api/aibot/chat" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"message":"OK Sales Tax Registration","isVoice":true}'
Add-Res "4. Recognize 'OK Sales Tax Registration' + Federal vs Provincial clarifier" ($c1.activated -eq $true -and $c1.article.articleId -eq 'KB-ST-REG' -and $c1.jurisdictionPrompt -like '*Federal*Provincial*') "topic=$($c1.topicIdentified)"

# 5. Recognize conversational phrase "OK, you want to know Sales Tax Registration."
$c2 = Invoke-RestMethod -Uri "$BaseUrl/api/aibot/chat" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"message":"OK, you want to know Sales Tax Registration.","isVoice":true}'
Add-Res "5. Recognize 'OK, you want to know Sales Tax Registration.'" ($c2.activated -eq $true -and $c2.article.articleId -eq 'KB-ST-REG') "topic=$($c2.topicIdentified)"

# 6. Explain IFRS 16
$c3 = Invoke-RestMethod -Uri "$BaseUrl/api/aibot/chat" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"message":"Explain IFRS 16","isVoice":false}'
Add-Res "6. Chat query 'Explain IFRS 16'" ($c3.article.articleId -eq 'KB-IFRS-STD') "topic=$($c3.topicIdentified)"

# 7. Unknown activation phrase / unavailable info returns "This information requires technical verification."
$c4 = Invoke-RestMethod -Uri "$BaseUrl/api/aibot/chat" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"message":"OK quantum spaceship tariff","isVoice":true}'
Add-Res "7. Unknown topic returns 'This information requires technical verification.'" ($c4.sourceType -eq 'Pending Verification' -and $c4.shortAnswer -like '*requires technical verification*') "status=$($c4.sourceType)"

# 8. RBAC Security: Temporary Associate blocked from Management Timesheets, Invoices, and AI Training Config (HTTP 403)
$tmpUser = "uat_bot_assoc"; $tmpPass = "BotAssoc@2026"; $created = $false
try {
    $null = Invoke-RestMethod -Uri "$BaseUrl/api/users" -Method Post -Headers $hdr -ContentType "application/json" -Body (ConvertTo-Json @{ username=$tmpUser; password=$tmpPass; fullName="UAT Bot Associate"; email="botu@tfco.pk"; role="Associate"; staffId="ACAT-BOT"; active=$true })
    $created = $true
    $ul = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body (ConvertTo-Json @{ username=$tmpUser; password=$tmpPass })
    $uHdr = @{ 'X-Auth-Token' = $ul.token }

    $tsAns = Invoke-RestMethod -Uri "$BaseUrl/api/aibot/chat" -Method Post -Headers $uHdr -ContentType "application/json" -Body '{"message":"Show Partner timesheets"}'
    Add-Res "8. Prevent ordinary staff from accessing Partner/ED timesheets" ($tsAns.sourceType -eq 'Access Control' -and $tsAns.shortAnswer -like '*Access denied*') "msg=$($tsAns.shortAnswer)"

    $invSearch = Invoke-RestMethod -Uri "$BaseUrl/api/aibot/search?q=invoice" -Headers $uHdr
    $hasInv = @($invSearch.results | Where-Object { $_.category -eq 'Billing & Invoices' }).Count -gt 0
    Add-Res "9. Reject ACAT access to Billing/Invoices in Universal Search" (-not $hasInv) "billingHits=$(@($invSearch.results | Where-Object { $_.category -eq 'Billing & Invoices' }).Count)"

    $cfgCode = 0
    try { Invoke-RestMethod -Uri "$BaseUrl/api/aibot/config" -Method Post -Headers $uHdr -ContentType "application/json" -Body '{"activationPhrase":"HEY"}' | Out-Null; $cfgCode = 200 }
    catch { $cfgCode = [int]$_.Exception.Response.StatusCode }
    Add-Res "10. Block unauthorized Associate from modifying AI Bot config (HTTP 403)" ($cfgCode -eq 403) "HTTP $cfgCode"

    # Unapproved Draft/Pending knowledge article must NOT appear in Associate's knowledge list
    $draftRes = Invoke-RestMethod -Uri "$BaseUrl/api/aibot/knowledge" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"articleId":"KB-DRAFT-TEST","title":"Secret Draft Rule","overview":"Unapproved","status":"Draft"}'
    $assocKb = Invoke-RestMethod -Uri "$BaseUrl/api/aibot/knowledge" -Headers $uHdr
    $draftVisible = @($assocKb | Where-Object { $_.articleId -eq 'KB-DRAFT-TEST' }).Count -gt 0
    Add-Res "11. Prevent unapproved Draft knowledge from appearing as verified guidance" (-not $draftVisible) "draftVisible=$draftVisible"
} finally {
    # Clean up temp user and temp draft article so DB stays 100% clean!
    $dc = Get-Content $DbPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $dc.users = @($dc.users | Where-Object { $_.username -ne $tmpUser })
    $dc.aiKnowledgeArticles = @($dc.aiKnowledgeArticles | Where-Object { $_.articleId -ne 'KB-DRAFT-TEST' })
    $tc = "$DbPath.botclean.tmp"; [System.IO.File]::WriteAllText($tc, ($dc | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false)); Move-Item $tc $DbPath -Force
}

# 12. Portal password guard in chat
$pCode = 0
try { Invoke-RestMethod -Uri "$BaseUrl/api/aibot/chat" -Method Post -Headers $hdr -ContentType "application/json" -Body '{"message":"Save my iris password 1234"}' | Out-Null; $pCode = 200 }
catch { $pCode = [int]$_.Exception.Response.StatusCode }
Add-Res "12. Reject IRIS/eZfile portal passwords in AI Bot chat (HTTP 400)" ($pCode -eq 400) "HTTP $pCode"

$passCnt = @($tests | Where-Object { $_.passed }).Count
Write-Output "=== TFCO AI BOT TEST SUMMARY: $passCnt / $($tests.Count) PASSED ==="
foreach ($t in $tests) { Write-Output ("  [{0}] {1} :: {2}" -f $(if ($t.passed) {'PASS'} else {'FAIL'}), $t.name, $t.detail) }
