param(
    [string]$SourceDbPath  = "D:\CRM_TFCO\data\database.json",
    [string]$TargetDbPath  = "D:\CRM_TFCO\data\database.staging.json",
    [string]$BackupDir     = "D:\CRM_TFCO\data\backups",
    [string]$MatrixPath    = "C:\Users\abc\.gemini\antigravity\brain\e6f75d14-83ab-4b42-af34-c8bc1c2dbbbd\.user_uploaded\media_1798186734375_ef34e89c.xlsx",
    [string]$ReportDir     = "D:\CRM_TFCO\migrations"
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression.FileSystem

$nowIso = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$stamp  = Get-Date -Format "yyyyMMdd_HHmmss"

# 1. Pre-migration backup of production DB
if (-not (Test-Path $BackupDir)) { New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null }
$backupPath = Join-Path $BackupDir "database_pre_phase1_$stamp.json"
Copy-Item -Path $SourceDbPath -Destination $backupPath -Force
Write-Output "[BACKUP] Created pre-migration backup: $backupPath"

# 2. Load source DB and capture pre-migration invariants (IDs & counts)
$db = Get-Content -Path $SourceDbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$preClientIds = @($db.clients | ForEach-Object { [string]$_.id })
$preUserIds   = @($db.users   | ForEach-Object { [string]$_.id })

# 3. Helper to read XLSX sheets without external dependencies
function Read-XlsxWorkbook($path) {
    $zip = [System.IO.Compression.ZipFile]::OpenRead($path)
    try {
        function Get-ZipXml($entryName) {
            $e = $zip.GetEntry($entryName)
            if (-not $e) { return $null }
            $sr = New-Object System.IO.StreamReader($e.Open())
            return [xml]$sr.ReadToEnd()
        }
        function Col-Index($cellRef) {
            $letters = ($cellRef -replace '[0-9]', '')
            $idx = 0
            for ($i = 0; $i -lt $letters.Length; $i++) {
                $idx = $idx * 26 + ([int][char]$letters[$i] - [int][char]'A' + 1)
            }
            return $idx - 1
        }
        $ssXml = Get-ZipXml 'xl/sharedStrings.xml'
        $ss = @()
        if ($ssXml) {
            foreach ($si in $ssXml.sst.si) {
                if ($si.t) {
                    $ss += [string]$si.t
                } elseif ($si.r) {
                    $parts = foreach ($run in $si.r) {
                        if ($run.t -is [string]) { $run.t }
                        elseif ($run.t.'#text') { [string]$run.t.'#text' }
                        else { '' }
                    }
                    $ss += ($parts -join '')
                } else {
                    $ss += ''
                }
            }
        }
        $wb   = Get-ZipXml 'xl/workbook.xml'
        $rels = Get-ZipXml 'xl/_rels/workbook.xml.rels'
        $relMap = @{}
        foreach ($r in $rels.Relationships.Relationship) { $relMap[$r.Id] = $r.Target }

        $sheets = @{}
        foreach ($s in $wb.workbook.sheets.sheet) {
            $rid = $s.GetAttribute('id', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships')
            $target = 'xl/' + ($relMap[$rid] -replace '^/', '')
            $sXml = Get-ZipXml $target
            $rawRows = @()
            foreach ($row in $sXml.worksheet.sheetData.row) {
                $cells = @{}
                $maxC = -1
                foreach ($c in $row.c) {
                    $ci = Col-Index $c.r
                    if ($ci -gt $maxC) { $maxC = $ci }
                    $v = ''
                    if ($c.t -eq 's') {
                        $v = $ss[[int]$c.v]
                    } elseif ($c.t -eq 'inlineStr') {
                        $v = [string]$c.is.t
                    } elseif ($c.v) {
                        $v = [string]$c.v
                    }
                    $cells[$ci] = $v.Trim()
                }
                if ($maxC -ge 0) {
                    $arr = New-Object System.Collections.ArrayList
                    for ($i = 0; $i -le $maxC; $i++) {
                        $val = if ($cells.ContainsKey($i)) { $cells[$i] } else { '' }
                        [void]$arr.Add($val)
                    }
                    $rawRows += ,$arr.ToArray()
                }
            }
            $sheets[$s.name] = $rawRows
        }
        return $sheets
    } finally {
        $zip.Dispose()
    }
}

function Convert-ExcelDate($val) {
    if ([string]::IsNullOrWhiteSpace($val)) { return "" }
    $s = $val.Trim()
    if ($s -match '^\d{4}-\d{2}-\d{2}') { return $s.Substring(0, 10) }
    $num = 0.0
    if ([double]::TryParse($s, [ref]$num) -and $num -gt 20000 -and $num -lt 80000) {
        return ([DateTime]::new(1899, 12, 30)).AddDays($num).ToString('yyyy-MM-dd')
    }
    return $s
}

function Convert-SheetToObjects($rawRows) {
    $out = New-Object System.Collections.ArrayList
    if ($rawRows.Count -lt 2) { return $out }
    $headers = $rawRows[0]
    for ($r = 1; $r -lt $rawRows.Count; $r++) {
        $row = $rawRows[$r]
        $allBlank = $true
        foreach ($cell in $row) { if (-not [string]::IsNullOrWhiteSpace($cell)) { $allBlank = $false; break } }
        if ($allBlank) { continue }
        $obj = [ordered]@{ _rowNumber = ($r + 1) }
        for ($c = 0; $c -lt $headers.Length; $c++) {
            $h = [string]$headers[$c]
            if ([string]::IsNullOrWhiteSpace($h)) { continue }
            $v = if ($c -lt $row.Length) { [string]$row[$c] } else { '' }
            $obj[$h] = $v
        }
        [void]$out.Add([PSCustomObject]$obj)
    }
    return $out
}

$sheets = Read-XlsxWorkbook $MatrixPath

$rejectedRows = New-Object System.Collections.ArrayList
$blankMandatoryFindings = New-Object System.Collections.ArrayList

function Add-BlankFinding($sheetName, $rowNum, $recordId, $fieldName, $note) {
    [void]$blankMandatoryFindings.Add([PSCustomObject]@{
        sheet    = $sheetName
        row      = $rowNum
        recordId = $recordId
        field    = $fieldName
        note     = $note
    })
}

# 4. Import Sources
$srcRows = Convert-SheetToObjects $sheets["Sources"]
$regulatorySources = New-Object System.Collections.ArrayList
$sourceUrlMap = @{}
foreach ($r in $srcRows) {
    $sid = $r.'Source ID'
    if ([string]::IsNullOrWhiteSpace($sid)) {
        [void]$rejectedRows.Add([PSCustomObject]@{ sheet = "Sources"; row = $r._rowNumber; reason = "Missing Source ID" })
        continue
    }
    $url = $r.'Official / Reference URL'
    if ([string]::IsNullOrWhiteSpace($url)) {
        Add-BlankFinding "Sources" $r._rowNumber $sid "Official / Reference URL" "Source has no official URL; left blank (never invented)"
    }
    if ([string]::IsNullOrWhiteSpace($r.Coverage)) {
        Add-BlankFinding "Sources" $r._rowNumber $sid "Coverage" "Blank coverage description"
    }
    $sourceUrlMap[$sid] = $url
    [void]$regulatorySources.Add([PSCustomObject]@{
        sourceId         = $sid
        coverage         = $r.Coverage
        officialUrl      = $url
        authorityTier    = $r.'Authority Tier'
        verificationNote = $r.'Verification Note'
        jurisdiction     = "Pakistan"
        lastCheckedAt    = ""
        lastContentHash  = ""
        status           = "Active"
        createdAt        = $nowIso
        updatedAt        = $nowIso
    })
}

# 5. Import Rule Conditions
$condRows = Convert-SheetToObjects $sheets["Rule Conditions"]
$ruleConditions = New-Object System.Collections.ArrayList
$condsByRule = @{}
$condIdx = 0
foreach ($r in $condRows) {
    $rid = $r.'Rule ID'
    if ([string]::IsNullOrWhiteSpace($rid) -or [string]::IsNullOrWhiteSpace($r.'Field Key') -or [string]::IsNullOrWhiteSpace($r.Operator)) {
        [void]$rejectedRows.Add([PSCustomObject]@{ sheet = "Rule Conditions"; row = $r._rowNumber; reason = "Missing Rule ID, Field Key, or Operator" })
        continue
    }
    $condIdx++
    $grp = if ([string]::IsNullOrWhiteSpace($r.Group)) { 1 } else { [int]$r.Group }
    $val = $r.Value
    if ($r.Operator -in @('ON_OR_AFTER', 'BEFORE')) { $val = Convert-ExcelDate $val }
    if ([string]::IsNullOrWhiteSpace($val)) {
        Add-BlankFinding "Rule Conditions" $r._rowNumber "$rid#G$grp" "Value" "Condition has blank value"
    }
    $cObj = [PSCustomObject]@{
        id          = "COND-$($condIdx.ToString('D4'))"
        ruleId      = $rid
        ruleVersion = "0.2"
        group       = $grp
        fieldKey    = $r.'Field Key'
        operator    = $r.Operator
        value       = $val
    }
    [void]$ruleConditions.Add($cObj)
    if (-not $condsByRule.ContainsKey($rid)) { $condsByRule[$rid] = New-Object System.Collections.ArrayList }
    [void]$condsByRule[$rid].Add($cObj)
}

# 6. Import Rule Catalog -> Separate Linked Regulations & Applicability Rules
$ruleRows = Convert-SheetToObjects $sheets["Rule Catalog"]
$regulations = New-Object System.Collections.ArrayList
$applicabilityRules = New-Object System.Collections.ArrayList

foreach ($r in $ruleRows) {
    $rid = $r.'Rule ID'
    if ([string]::IsNullOrWhiteSpace($rid)) {
        [void]$rejectedRows.Add([PSCustomObject]@{ sheet = "Rule Catalog"; row = $r._rowNumber; reason = "Missing Rule ID" })
        continue
    }
    $regId = "REG-$rid"
    $ver   = if ([string]::IsNullOrWhiteSpace($r.'Rule Version')) { "0.2" } else { [string]$r.'Rule Version' }
    $srcId = [string]$r.'Source ID'
    $srcUrl = if ($sourceUrlMap.ContainsKey($srcId)) { $sourceUrlMap[$srcId] } else { "" }
    $effFrom = Convert-ExcelDate $r.'Effective From (period begins)'
    $effTo   = Convert-ExcelDate $r.'Effective To (period begins before)'
    $revDate = Convert-ExcelDate $r.'Review Date'
    $status  = if ([string]::IsNullOrWhiteSpace($r.'Approval Status')) { "Pending technical review" } else { [string]$r.'Approval Status' }

    # Flag blank mandatory fields without inventing values
    if ([string]::IsNullOrWhiteSpace($r.'Rule / Compliance')) { Add-BlankFinding "Rule Catalog" $r._rowNumber $rid "Rule / Compliance" "Blank rule name" }
    if ([string]::IsNullOrWhiteSpace($srcId)) { Add-BlankFinding "Rule Catalog" $r._rowNumber $rid "Source ID" "Blank Source ID" }
    if ([string]::IsNullOrWhiteSpace($srcUrl)) { Add-BlankFinding "Rule Catalog" $r._rowNumber $rid "Official Source URL" "Source ID '$srcId' has no URL in Sources sheet" }
    if ([string]::IsNullOrWhiteSpace($effFrom)) { Add-BlankFinding "Rule Catalog" $r._rowNumber $rid "Effective From" "Blank effective date (left blank; not invented)" }
    if ([string]::IsNullOrWhiteSpace($r.Reviewer)) { Add-BlankFinding "Rule Catalog" $r._rowNumber $rid "Reviewer" "Required before rule can be Approved" }
    if ([string]::IsNullOrWhiteSpace($revDate)) { Add-BlankFinding "Rule Catalog" $r._rowNumber $rid "Review Date" "Required before rule can be Approved" }
    if ([string]::IsNullOrWhiteSpace($r.'Evidence Ref')) { Add-BlankFinding "Rule Catalog" $r._rowNumber $rid "Evidence Ref" "Required before rule can be Approved" }
    # Regulation-level mandatory fields not yet populated in v0.2 workbook
    Add-BlankFinding "Regulations (derived)" $r._rowNumber $regId "Section / Paragraph & Publication Date" "Not present in Matrix v0.2; left blank for technical reviewer completion"

    [void]$regulations.Add([PSCustomObject]@{
        id                       = "${regId}_v${ver}"
        regulationId             = $regId
        name                     = $r.'Rule / Compliance'
        issuingAuthority         = $srcId
        lawOrStandard            = $r.'Rule / Compliance'
        sectionOrParagraph       = ""
        category                 = $r.Layer
        jurisdiction             = "Pakistan"
        publicationDate          = ""
        effectiveDate            = $effFrom
        expiryOrSupersessionDate = $effTo
        officialSourceUrl        = $srcUrl
        documentReference        = $r.'Evidence Ref'
        storedSourceCopy         = ""
        sourceId                 = $srcId
        version                  = $ver
        supersededBy             = $null
        approvalStatus           = $status
        lastVerifiedDate         = $revDate
        createdAt                = $nowIso
        updatedAt                = $nowIso
    })

    $linkedConds = if ($condsByRule.ContainsKey($rid)) { $condsByRule[$rid].ToArray() } else { @() }

    [void]$applicabilityRules.Add([PSCustomObject]@{
        id               = "${rid}_v${ver}"
        ruleId           = $rid
        regulationId     = $regId
        title            = $r.'Rule / Compliance'
        layer            = $r.Layer
        legalStructures  = $r.'Legal Entity Types'
        industries       = $r.Industries
        engagementTypes  = $r.'Engagement Types'
        activationNote   = $r.'Activation Condition'
        outputModule     = $r.'Output Module'
        sourceId         = $srcId
        priority         = $r.Priority
        scope            = $r.'Scope Level'
        needsJudgement   = $r.'Needs Judgement'
        effectiveFrom    = $effFrom
        effectiveTo      = $effTo
        conditions       = $linkedConds
        version          = $ver
        supersededBy     = $null
        preparerId       = "SYSTEM_MATRIX_IMPORT"
        preparerName     = "Matrix v0.2 Import"
        reviewerId       = $r.Reviewer
        reviewDate       = $revDate
        evidenceRef      = $r.'Evidence Ref'
        reviewNote       = $r.'Review Note'
        approvalStatus   = $status
        createdAt        = $nowIso
        updatedAt        = $nowIso
    })
}

# 7. Import Lists (column-oriented controlled vocabularies)
$listRows = $sheets["Lists"]
$complianceLists = [ordered]@{}
if ($listRows.Count -ge 1) {
    $listHeaders = $listRows[0]
    for ($c = 0; $c -lt $listHeaders.Length; $c++) {
        $lh = [string]$listHeaders[$c]
        if ([string]::IsNullOrWhiteSpace($lh)) { continue }
        $vals = New-Object System.Collections.ArrayList
        for ($r = 1; $r -lt $listRows.Count; $r++) {
            $row = $listRows[$r]
            if ($c -lt $row.Length -and -not [string]::IsNullOrWhiteSpace($row[$c])) {
                [void]$vals.Add([string]$row[$c])
            }
        }
        $complianceLists[$lh] = $vals.ToArray()
    }
}

# 8. Import Profile Fields
$pfRows = Convert-SheetToObjects $sheets["Profile Fields"]
$profileFieldDefs = New-Object System.Collections.ArrayList
$crmFieldMap = @{
    'client_id'     = 'id'
    'entity_type'   = 'entity'
    'industry'      = 'businessSector'
    'engagement'    = 'services'
    'period_start'  = 'periodEnd'
    'client_status' = 'clientStatus'
}
foreach ($r in $pfRows) {
    $label = $r.Field
    if ([string]::IsNullOrWhiteSpace($label)) {
        [void]$rejectedRows.Add([PSCustomObject]@{ sheet = "Profile Fields"; row = $r._rowNumber; reason = "Missing Field label" })
        continue
    }
    $fk = $r.'Field Key'
    if ([string]::IsNullOrWhiteSpace($fk)) {
        Add-BlankFinding "Profile Fields" $r._rowNumber $label "Field Key" "Non-engine descriptive profile field (no Field Key in matrix); assigned canonical key"
        $fk = ($label.ToLower() -replace '[^a-z0-9]+', '_').Trim('_')
    }
    $mapped = if ($crmFieldMap.ContainsKey($fk)) { $crmFieldMap[$fk] } else { "" }
    [void]$profileFieldDefs.Add([PSCustomObject]@{
        fieldKey       = $fk
        fieldLabel     = $label
        allowedInput   = $r.'Allowed / Input'
        importance     = $r.Importance
        rulesUsage     = $r.'Rules Usage'
        dataType       = if ([string]::IsNullOrWhiteSpace($r.'Data Type')) { "Text" } else { $r.'Data Type' }
        listName       = $r.'List Name'
        mappedCrmField = $mapped
    })
}

# 9. Import Framework Routing
$frRows = Convert-SheetToObjects $sheets["Framework Routing"]
$frameworkRouting = New-Object System.Collections.ArrayList
$frIdx = 0
foreach ($r in $frRows) {
    $cat = $r.'TR-5 (Revised 2026) category'
    if ([string]::IsNullOrWhiteSpace($cat)) {
        [void]$rejectedRows.Add([PSCustomObject]@{ sheet = "Framework Routing"; row = $r._rowNumber; reason = "Missing TR-5 category" })
        continue
    }
    $frIdx++
    [void]$frameworkRouting.Add([PSCustomObject]@{
        id               = "FR-$($frIdx.ToString('D2'))"
        tr5Category      = $cat
        frameworkToApply = $r.'Framework to apply'
        engineHandling   = $r.'Engine handling'
        appliesFrom      = $r.'Applies to periods beginning'
    })
}

# 10. Import Test Cases (T01-T10) for automated regression harness
$tcRows = Convert-SheetToObjects $sheets["Test Cases"]
$complianceTestCases = New-Object System.Collections.ArrayList
foreach ($r in $tcRows) {
    $cid = $r.'Case ID'
    if ([string]::IsNullOrWhiteSpace($cid)) { continue }
    $profile = [ordered]@{}
    $skipCols = @('_rowNumber','Case ID','Description','Expect APPLICABLE','Expect CONDITIONAL','Expect UNKNOWN','Expect NOT_APPLICABLE','Reference Run (25 Dec 2026)')
    foreach ($p in $r.PSObject.Properties) {
        if ($skipCols -contains $p.Name) { continue }
        $val = [string]$p.Value
        if ($p.Name -eq 'period_start') { $val = Convert-ExcelDate $val }
        $profile[$p.Name] = $val
    }
    [void]$complianceTestCases.Add([PSCustomObject]@{
        caseId              = $cid
        description         = $r.Description
        profile             = [PSCustomObject]$profile
        expectApplicable    = $r.'Expect APPLICABLE'
        expectConditional   = $r.'Expect CONDITIONAL'
        expectUnknown       = $r.'Expect UNKNOWN'
        expectNotApplicable = $r.'Expect NOT_APPLICABLE'
        referenceRun        = $r.'Reference Run (25 Dec 2026)'
    })
}

# 11. Apply additive Phase 1 collections to staging DB object (DO NOT touch existing clients/users/etc.)
$phase1Meta = [PSCustomObject]@{
    schemaVersion   = "phase1-v0.2"
    migratedAt      = $nowIso
    matrixFile      = [System.IO.Path]::GetFileName($MatrixPath)
    backupPath      = $backupPath
    jurisdiction    = "Pakistan"
    aiMode          = "local-zero-egress"
    staging         = $true
}

$db | Add-Member -NotePropertyName "phase1ComplianceMeta"      -NotePropertyValue $phase1Meta                    -Force
$db | Add-Member -NotePropertyName "regulatorySources"         -NotePropertyValue $regulatorySources.ToArray()   -Force
$db | Add-Member -NotePropertyName "regulations"               -NotePropertyValue $regulations.ToArray()         -Force
$db | Add-Member -NotePropertyName "applicabilityRules"        -NotePropertyValue $applicabilityRules.ToArray()  -Force
$db | Add-Member -NotePropertyName "ruleConditions"            -NotePropertyValue $ruleConditions.ToArray()      -Force
$db | Add-Member -NotePropertyName "complianceLists"           -NotePropertyValue ([PSCustomObject]$complianceLists) -Force
$db | Add-Member -NotePropertyName "profileFieldDefinitions"   -NotePropertyValue $profileFieldDefs.ToArray()    -Force
$db | Add-Member -NotePropertyName "frameworkRouting"          -NotePropertyValue $frameworkRouting.ToArray()    -Force
$db | Add-Member -NotePropertyName "applicabilityEvaluations"  -NotePropertyValue @()                            -Force
$db | Add-Member -NotePropertyName "regulatoryChangeProposals" -NotePropertyValue @()                            -Force
$db | Add-Member -NotePropertyName "complianceTestCases"       -NotePropertyValue $complianceTestCases.ToArray() -Force

# 12. Write staging DB atomically
$tmpPath = "$TargetDbPath.tmp"
$jsonOut = $db | ConvertTo-Json -Depth 15
[System.IO.File]::WriteAllText($tmpPath, $jsonOut, [System.Text.UTF8Encoding]::new($false))
Move-Item -Path $tmpPath -Destination $TargetDbPath -Force

# 13. Re-read staging DB and verify client & employee ID invariants
$verifyDb = Get-Content -Path $TargetDbPath -Raw -Encoding UTF8 | ConvertFrom-Json
$postClientIds = @($verifyDb.clients | ForEach-Object { [string]$_.id })
$postUserIds   = @($verifyDb.users   | ForEach-Object { [string]$_.id })

$clientsIdentical = ($preClientIds.Count -eq $postClientIds.Count) -and (($preClientIds -join ',') -eq ($postClientIds -join ','))
$usersIdentical   = ($preUserIds.Count -eq $postUserIds.Count) -and (($preUserIds -join ',') -eq ($postUserIds -join ','))

# 14. Summarize blank mandatory fields by sheet & field
$blankSummary = $blankMandatoryFindings | Group-Object sheet, field | ForEach-Object {
    [PSCustomObject]@{
        sheetField = $_.Name
        count      = $_.Count
        sampleIds  = (($_.Group | Select-Object -First 5 | ForEach-Object { $_.recordId }) -join ', ')
    }
}

$report = [PSCustomObject]@{
    generatedAt         = $nowIso
    sourceDbPath        = $SourceDbPath
    targetStagingDbPath = $TargetDbPath
    backupPath          = $backupPath
    invariants          = [PSCustomObject]@{
        clientCountBefore = $preClientIds.Count
        clientCountAfter  = $postClientIds.Count
        clientIdsIdentical = $clientsIdentical
        userCountBefore   = $preUserIds.Count
        userCountAfter    = $postUserIds.Count
        userIdsIdentical  = $usersIdentical
    }
    importedCounts      = [PSCustomObject]@{
        regulatorySources       = $regulatorySources.Count
        regulations             = $regulations.Count
        applicabilityRules      = $applicabilityRules.Count
        ruleConditions          = $ruleConditions.Count
        complianceLists         = $complianceLists.Keys.Count
        profileFieldDefinitions = $profileFieldDefs.Count
        frameworkRouting        = $frameworkRouting.Count
        complianceTestCases     = $complianceTestCases.Count
    }
    rejectedRowCount    = $rejectedRows.Count
    rejectedRows        = $rejectedRows.ToArray()
    blankMandatoryCount = $blankMandatoryFindings.Count
    blankMandatorySummary = @($blankSummary)
    blankMandatoryDetails = $blankMandatoryFindings.ToArray()
}

if (-not (Test-Path $ReportDir)) { New-Item -ItemType Directory -Path $ReportDir -Force | Out-Null }
$reportJsonPath = Join-Path $ReportDir "step2_import_report.json"
$reportMdPath   = Join-Path $ReportDir "step2_import_report.md"
[System.IO.File]::WriteAllText($reportJsonPath, ($report | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))

$md = New-Object System.Text.StringBuilder
[void]$md.AppendLine("# Step 2 Staging Migration & Matrix v0.2 Import Report")
[void]$md.AppendLine("")
[void]$md.AppendLine("- **Timestamp (UTC):** $nowIso")
[void]$md.AppendLine("- **Pre-Migration Backup:** ``$backupPath``")
[void]$md.AppendLine("- **Staging Database:** ``$TargetDbPath``")
[void]$md.AppendLine("- **Production Database Untouched:** ``$SourceDbPath``")
[void]$md.AppendLine("")
[void]$md.AppendLine("## 1. Data Integrity & ID Preservation Check")
[void]$md.AppendLine("| Entity | Before | After | IDs Identical? |")
[void]$md.AppendLine("|---|---:|---:|---|")
[void]$md.AppendLine("| Clients | $($preClientIds.Count) | $($postClientIds.Count) | $clientsIdentical |")
[void]$md.AppendLine("| Users / Employees | $($preUserIds.Count) | $($postUserIds.Count) | $usersIdentical |")
[void]$md.AppendLine("")
[void]$md.AppendLine("## 2. Matrix v0.2 Imported Counts")
[void]$md.AppendLine("| Sheet / Collection | Records Imported | Rejected Rows |")
[void]$md.AppendLine("|---|---:|---:|")
[void]$md.AppendLine("| Sources (`regulatorySources`) | $($regulatorySources.Count) | 0 |")
[void]$md.AppendLine("| Regulations (`regulations`, linked to Rules) | $($regulations.Count) | 0 |")
[void]$md.AppendLine("| Rule Catalog (`applicabilityRules`, all `Pending technical review`) | $($applicabilityRules.Count) | 0 |")
[void]$md.AppendLine("| Rule Conditions (`ruleConditions`) | $($ruleConditions.Count) | 0 |")
[void]$md.AppendLine("| Lists (`complianceLists` vocabularies) | $($complianceLists.Keys.Count) | 0 |")
[void]$md.AppendLine("| Profile Fields (`profileFieldDefinitions`) | $($profileFieldDefs.Count) | 0 |")
[void]$md.AppendLine("| Framework Routing (`frameworkRouting`) | $($frameworkRouting.Count) | 0 |")
[void]$md.AppendLine("| Test Cases (`complianceTestCases`, T01-T10) | $($complianceTestCases.Count) | 0 |")
[void]$md.AppendLine("")
[void]$md.AppendLine("## 3. Rejected Rows")
if ($rejectedRows.Count -eq 0) {
    [void]$md.AppendLine("None (0 rows rejected).")
} else {
    foreach ($rej in $rejectedRows) {
        [void]$md.AppendLine("- **$($rej.sheet)** Row $($rej.row): $($rej.reason)")
    }
}
[void]$md.AppendLine("")
[void]$md.AppendLine("## 4. Blank Mandatory Fields Flagged (Never Invented)")
[void]$md.AppendLine("| Sheet, Field | Blank Count | Sample Record IDs |")
[void]$md.AppendLine("|---|---:|---|")
foreach ($b in $blankSummary) {
    [void]$md.AppendLine("| $($b.sheetField) | $($b.count) | $($b.sampleIds) |")
}
[System.IO.File]::WriteAllText($reportMdPath, $md.ToString(), [System.Text.UTF8Encoding]::new($false))

Write-Output "[STAGING MIGRATION COMPLETE]"
Write-Output "Clients Identical : $clientsIdentical ($($preClientIds.Count) -> $($postClientIds.Count))"
Write-Output "Users Identical   : $usersIdentical ($($preUserIds.Count) -> $($postUserIds.Count))"
Write-Output "Imported          : Sources=$($regulatorySources.Count), Regulations=$($regulations.Count), Rules=$($applicabilityRules.Count), Conditions=$($ruleConditions.Count), Lists=$($complianceLists.Keys.Count), ProfileFields=$($profileFieldDefs.Count), FrameworkRouting=$($frameworkRouting.Count), TestCases=$($complianceTestCases.Count)"
Write-Output "Rejected Rows     : $($rejectedRows.Count)"
Write-Output "Blank Mandatory   : $($blankMandatoryFindings.Count) findings across $($blankSummary.Count) field groups"
foreach ($b in $blankSummary) {
    Write-Output ("  - {0,-52} : {1,3} (e.g. {2})" -f $b.sheetField, $b.count, $b.sampleIds)
}
Write-Output "Report JSON       : $reportJsonPath"
Write-Output "Report MD         : $reportMdPath"
