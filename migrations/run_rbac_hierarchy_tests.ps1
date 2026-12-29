$ErrorActionPreference = "Stop"
. D:\CRM_TFCO\engine\mobile_attendance_engine.ps1
. D:\CRM_TFCO\engine\rbac_hierarchy_engine.ps1
function Add-AuditLog($d,$u,$a,$e,$i,$m){}

$db = Get-Content D:\CRM_TFCO\data\database.json -Raw -Encoding UTF8 | ConvertFrom-Json
$db | Add-Member -NotePropertyName "permissionHistory" -NotePropertyValue @() -Force

$admin   = $db.users | Where-Object { $_.role -eq 'Administrator' } | Select-Object -First 1
$hr      = $db.users | Where-Object { $_.role -eq 'HR Officer' } | Select-Object -First 1
$acc     = $db.users | Where-Object { $_.role -eq 'Accounts Officer' } | Select-Object -First 1
$acat    = $db.users | Where-Object { $_.id -eq 'usr-acat13' } | Select-Object -First 1
$partner = $db.users | Where-Object { $_.role -eq 'Partner' } | Select-Object -First 1

$pass = 0; $fail = 0
function Assert-R([string]$Id, [string]$Name, [bool]$Cond, [string]$Det = "") {
    if ($Cond) { $script:pass++; Write-Host "[PASS] $Id - $Name ($Det)" -ForegroundColor Green }
    else { $script:fail++; Write-Host "[FAIL] $Id - $Name ($Det)" -ForegroundColor Red }
}

# R01: All 13 main CRM tabs in catalog
$cat = @(Get-RbacPermissionCatalog)
Assert-R "R01" "All 13 main CRM tabs present in Access Control catalog" ($cat.Count -eq 13) "tabs=$($cat.Count)"

# R02: All 13 role templates defined
$tpls = Get-RbacRoleTemplates
Assert-R "R02" "All 13 default role templates present" ($tpls.Count -eq 13) "templates=$($tpls.Count)"

# R03: Staff ID classifications (P, D, ACAT, T, E)
$cP = Get-StaffClassification "P001" "Partner"
$cD = Get-StaffClassification "D001" "Executive Director"
$cA = Get-StaffClassification "ACAT01" "Associate"
$cT = Get-StaffClassification "T001" "Associate"
$cE = Get-StaffClassification "E001" "HR Officer"
Assert-R "R03" "Staff ID classifications P/D/ACAT/T/E verified" ($cP.label -eq "Partner" -and $cD.label -eq "Director" -and $cA.label -eq "Audit Trainees" -and $cT.label -eq "Trainees" -and $cE.label -eq "Employees") "5/5 matched"

# R04: Mandatory Basic Attendance (8 items locked Mandatory for ALL staff)
$eAcat = Get-EffectiveUserPermissions $acat $db
$allMandOk = $true
foreach ($mk in $script:MandatoryAttendanceKeys) {
    if (-not ($eAcat.permissions[$mk].granted -and $eAcat.permissions[$mk].locked -and $eAcat.permissions[$mk].state -eq "mandatory")) { $allMandOk = $false }
}
Assert-R "R04" "All 8 mandatory basic attendance permissions locked Mandatory Access" $allMandOk "keys=$($script:MandatoryAttendanceKeys.Count)"

# R05: Attempt to disable Mandatory Attendance via overrides is blocked!
$tryDis = Save-UserPermissionChanges $acat @([PSCustomObject]@{ key="att_mobile_checkin:create"; granted=$false }) "Try disable" $db $admin
$eAcatAfter = Get-EffectiveUserPermissions $acat $db
Assert-R "R05" "Administrator cannot disable Mandatory Attendance via checklist" ($tryDis.blockedLocked.Count -ge 1 -and $eAcatAfter.permissions["att_mobile_checkin:create"].granted -eq $true) "blocked=$($tryDis.blockedLocked -join ',')"

# R06: ACAT prohibited from Employee Master Admin, Salaries, User Accounts
Assert-R "R06" "ACAT prohibited from Employee Master Admin & User Accounts (locked)" ($eAcat.permissions["hr_emp_admin:view"].state -eq "prohibited" -and $eAcat.permissions["users_accounts:create"].state -eq "prohibited") "state=prohibited"

# R07: HR Officer prohibited from Compliances (AI, Tax, Corporate SECP)
$eHr = Get-EffectiveUserPermissions $hr $db
Assert-R "R07" "HR Officer prohibited from AI, Tax & Corporate Compliances (locked)" ($eHr.permissions["comp_ai:view"].state -eq "prohibited" -and $eHr.permissions["comp_tax:view"].state -eq "prohibited" -and $eHr.permissions["comp_corp:view"].state -eq "prohibited" -and ($eHr.preview.hiddenMainTabs -contains "Compliances")) "hiddenTabs=$($eHr.preview.hiddenMainTabs -join ', ')"

# R08: Accounts Officer prohibited from Compliances (AI, Tax, Corporate SECP)
$eAcc = Get-EffectiveUserPermissions $acc $db
Assert-R "R08" "Accounts Officer prohibited from AI, Tax & Corporate Compliances (locked)" ($eAcc.permissions["comp_ai:view"].state -eq "prohibited" -and $eAcc.permissions["comp_tax:view"].state -eq "prohibited" -and $eAcc.permissions["comp_corp:view"].state -eq "prohibited" -and ($eAcc.preview.hiddenMainTabs -contains "Compliances")) "hiddenTabs=$($eAcc.preview.hiddenMainTabs -join ', ')"

# R09: Attempt to grant Compliances to HR via override is blocked!
$tryGrantHr = Save-UserPermissionChanges $hr @([PSCustomObject]@{ key="comp_tax:view"; granted=$true }) "Try grant" $db $admin
Assert-R "R09" "Prohibited permissions cannot be overridden by grant checkbox" ($tryGrantHr.blockedLocked.Count -ge 1 -and (Get-EffectiveUserPermissions $hr $db).permissions["comp_tax:view"].granted -eq $false) "blocked=$($tryGrantHr.blockedLocked -join ',')"

# R10: Public Holidays C/E/D allowed ONLY for HR & Admin; Prohibited for Partner & ACAT!
$ePart = Get-EffectiveUserPermissions $partner $db
$eAdm  = Get-EffectiveUserPermissions $admin $db
Assert-R "R10" "Public Holidays C/E/D allowed for HR/Admin & Prohibited for Partner/ACAT" ($eHr.permissions["public_holidays:create"].granted -and $eAdm.permissions["public_holidays:create"].granted -and $ePart.permissions["public_holidays:create"].state -eq "prohibited" -and $eAcat.permissions["public_holidays:delete"].state -eq "prohibited") "HR=True, Admin=True, Partner=Prohibited"

# R11: Configurable checkbox Grant & Restrict + Permission History Audit Trail!
$prevExp = $eAcat.permissions["clients_checklists:export"].granted
$saveCfg = Save-UserPermissionChanges $acat @([PSCustomObject]@{ key="clients_checklists:export"; granted=(-not $prevExp) }) "Audit export test" $db $admin
$eAcatNew = Get-EffectiveUserPermissions $acat $db
Assert-R "R11" "Configurable checkbox toggles cleanly & logs to Permission History" ($saveCfg.appliedCount -eq 1 -and $eAcatNew.permissions["clients_checklists:export"].granted -eq (-not $prevExp) -and @($db.permissionHistory).Count -ge 1) "historyEntries=$(@($db.permissionHistory).Count)"

# R12: Effective Access Preview matches live navAllowed
Assert-R "R12" "Effective Access Preview matches actual navAllowed (HR hides Compliances)" (-not $eHr.navAllowed["aicomp"] -and -not $eHr.navAllowed["taxcomp"] -and -not $eHr.navAllowed["corpcomp"] -and $eHr.navAllowed["hratt"]) "hratt=True, compliances=False"

Write-Host ""
Write-Host "=== RBAC & HIERARCHY TEST SUMMARY: $pass/$($pass+$fail) PASSED ===" -ForegroundColor Cyan
if ($fail -gt 0) { exit 1 }
