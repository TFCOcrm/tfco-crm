$ErrorActionPreference = "Stop"
$DbPath = "D:\CRM_TFCO\data\database.json"
$BakPath = "D:\CRM_TFCO\data\backups\database_pre_guided_kb_$(Get-Date -Format 'yyyyMMdd_HHmmss').json"
Copy-Item $DbPath $BakPath -Force

$db = Get-Content $DbPath -Raw -Encoding UTF8 | ConvertFrom-Json

$enrichMap = @{
    "KB-SECP-COMP" = @{
        keywords = @(
            "SECP","director","appointed","resigned","removed","Form 9","Form 29","changes in officers",
            "officer","CEO","chief executive","company secretary","capital","paid-up capital","allotment",
            "share capital","registered office","beneficial ownership","UBO","Form 45","annual return",
            "Form A","AGM","annual general meeting","financial statements","private company","SMC",
            "single member","public company","Section 42","LLP","SECP notice","Companies Act 2017",
            "Companies Regulations 2024","corporate compliance","event filing"
        )
        overview = "Covers SECP corporate filings under the Companies Act, 2017 and Companies Regulations, 2024 (including unified Form 9 for changes in directors/officers/registered office, annual returns Form A, AGM & financial statement filings, share capital allotments, and Form 45 beneficial ownership declarations). Exact statutory deadlines must be confirmed against approved TFCO rules or a reviewer before filing."
    }
    "KB-CORP-INC" = @{
        keywords = @("SECP","incorporation","company formation","new company","register company","private limited","SMC","LLP","Section 42","eZfile","name reservation","memorandum","articles")
    }
    "KB-ST-REG" = @{
        keywords = @("sales tax","STRN","FBR","PRA","SRB","KPRA","BRA","ICT","provincial sales tax","services","goods","registration","IRIS","withholding","notice")
    }
    "KB-NTN-REG" = @{
        keywords = @("NTN","income tax","FBR","IRIS","taxpayer","company","AOP","individual","return","Section 114","Section 122","Section 161","advance tax","withholding","FBR notice")
    }
    "KB-AUDIT-PLAN" = @{
        keywords = @("audit","planning","working papers","opinion","representation letter","management letter","ISA","ISQM","statutory audit","materiality","risk assessment","assurance")
    }
    "KB-IFRS-STD" = @{
        keywords = @("IFRS","IAS","IFRS 16","IFRS 15","IFRS 9","IAS 12","leases","revenue","recognition","measurement","disclosure","AFRS","IFRS for SMEs","accounting standard","financial reporting")
    }
}

$updated = 0
foreach ($art in @($db.aiKnowledgeArticles)) {
    if ($enrichMap.ContainsKey($art.articleId)) {
        $spec = $enrichMap[$art.articleId]
        $curKw = New-Object System.Collections.ArrayList
        foreach ($k in @($art.keywords)) { if ($k -and ($curKw -notcontains $k)) { [void]$curKw.Add($k) } }
        foreach ($k in @($spec.keywords)) { if ($k -and ($curKw -notcontains $k)) { [void]$curKw.Add($k) } }
        $art | Add-Member -NotePropertyName "keywords" -NotePropertyValue $curKw.ToArray() -Force
        if ($spec.ContainsKey("overview")) {
            $art | Add-Member -NotePropertyName "overview" -NotePropertyValue $spec.overview -Force
        }
        if (-not ($art.PSObject.Properties.Name -contains 'reviewedBy') -or [string]::IsNullOrWhiteSpace([string]$art.reviewedBy)) {
            $art | Add-Member -NotePropertyName "reviewedBy" -NotePropertyValue "Pending Named Reviewer Confirmation" -Force
        }
        $updated++
    }
}

$tmp = "$DbPath.tmp"
[System.IO.File]::WriteAllText($tmp, ($db | ConvertTo-Json -Depth 25), [System.Text.UTF8Encoding]::new($false))
Move-Item $tmp $DbPath -Force
Write-Host "Enriched $updated approved knowledge articles (backup: $BakPath). Clients preserved: $($db.clients.Count), Users preserved: $($db.users.Count)." -ForegroundColor Green
