# ============================================================================
# TFCO CRM — CENTRALIZED ROLES, HIERARCHY & THREE-STATE ACCESS CONTROL ENGINE
# Tanveer Faisal & Co., Chartered Accountants, Pakistan
# 6-Level Evaluation Order:
#   1. Mandatory Security Restrictions (Prohibited Access - Locked)
#   2. Mandatory Basic Attendance Access (Mandatory Access - Locked)
#   3. Explicit User-Level Restrictions (Deny Overrides)
#   4. Explicit User-Level Grants (Grant Overrides)
#   5. Assigned Role Template Permissions
#   6. Default Deny
# ============================================================================

function Get-StaffClassification([string]$staffId, [string]$role) {
    $sid = ([string]$staffId).Trim().ToUpperInvariant()
    if ($sid -match '^ADMIN') { return [PSCustomObject]@{ prefix="ADMIN"; label="System Administrator" } }
    if ($sid -match '^ACAT')  { return [PSCustomObject]@{ prefix="ACAT";  label="Audit Trainees" } }
    if ($sid -match '^P\d')   { return [PSCustomObject]@{ prefix="P";     label="Partner" } }
    if ($sid -match '^D\d')   { return [PSCustomObject]@{ prefix="D";     label="Director" } }
    if ($sid -match '^T\d')   { return [PSCustomObject]@{ prefix="T";     label="Trainees" } }
    if ($sid -match '^E\d')   { return [PSCustomObject]@{ prefix="E";     label="Employees" } }
    # Fallback without altering Staff ID
    switch ($role) {
        "Administrator"      { return [PSCustomObject]@{ prefix="ADMIN"; label="System Administrator" } }
        "Partner"            { return [PSCustomObject]@{ prefix="P";     label="Partner" } }
        "Executive Director" { return [PSCustomObject]@{ prefix="D";     label="Director" } }
        "Director"           { return [PSCustomObject]@{ prefix="D";     label="Director" } }
        "HR Officer"         { return [PSCustomObject]@{ prefix="E";     label="Employees" } }
        "Accounts Officer"   { return [PSCustomObject]@{ prefix="E";     label="Employees" } }
        default              { return [PSCustomObject]@{ prefix="ACAT";  label="Audit Trainees" } }
    }
}

function Get-DefaultDesignation($user) {
    if ($user.PSObject.Properties.Name -contains 'hierarchyDesignation' -and -not [string]::IsNullOrWhiteSpace([string]$user.hierarchyDesignation)) {
        return [string]$user.hierarchyDesignation
    }
    switch ([string]$user.role) {
        "Partner"            { return "Partner" }
        "Executive Director" { return "Director" }
        "Director"           { return "Director" }
        "Supervisor"         { return "Supervisor" }
        "Senior Associate"   { return "Senior Associate" }
        "Associate"          { return "Associate" }
        "Accounts Officer"   { return "Accounts Officer" }
        "HR Officer"         { return "HR Officer" }
        "Administrator"      { return "Administrator" }
        default              { return "Associate" }
    }
}

function Get-DefaultRoleTemplateName($user) {
    if ($user.PSObject.Properties.Name -contains 'roleTemplate' -and -not [string]::IsNullOrWhiteSpace([string]$user.roleTemplate)) {
        return [string]$user.roleTemplate
    }
    switch ([string]$user.role) {
        "Administrator"      { return "Administrator" }
        "Partner"            { return "Partner" }
        "Executive Director" { return "Director" }
        "Director"           { return "Director" }
        "HR Officer"         { return "HR Officer" }
        "Accounts Officer"   { return "Accounts Officer" }
        "Supervisor" {
            if ($user.id -eq "usr-acat04" -or ($user.department -match 'Advisory')) { return "Advisory Supervisor" }
            if ($user.department -match 'Tax') { return "Tax Supervisor" }
            return "Audit Supervisor"
        }
        "Senior Associate"   { return "Senior Associate" }
        "Associate"          { return "Associate" }
        default              { return "ACAT" }
    }
}

function Get-RbacPermissionCatalog {
    # All 13 Main CRM Tabs -> Submenus -> Functions with exact supported actions
    return @(
        [PSCustomObject]@{ tabId="dash"; tabNum=1; tabName="Dashboard"; submenus=@(
            [PSCustomObject]@{ id="dashboard_main"; name="Financial & Practice Dashboard"; navArg="dash"; actions=@("view","export") }
        )}
        [PSCustomObject]@{ tabId="eng"; tabNum=2; tabName="Engagements"; submenus=@(
            [PSCustomObject]@{ id="engagements"; name="Engagement Management"; navArg="eng"; actions=@("view","create","edit","delete","approve","export") }
        )}
        [PSCustomObject]@{ tabId="ref"; tabNum=3; tabName="Referrals"; submenus=@(
            [PSCustomObject]@{ id="referrals"; name="Referral Partners & Commissions"; navArg="ref"; actions=@("view","create","edit","delete","approve","export") }
        )}
        [PSCustomObject]@{ tabId="clients"; tabNum=4; tabName="Clients"; submenus=@(
            [PSCustomObject]@{ id="clients_checklists"; name="Checklists & Client Master"; navArg="check"; actions=@("view","create","edit","delete","export") }
            [PSCustomObject]@{ id="clients_ownership";  name="Client Ownership"; navArg="check"; actions=@("view","edit","administer") }
            [PSCustomObject]@{ id="clients_import";     name="Client Import"; navArg="import"; actions=@("view","create","administer") }
        )}
        [PSCustomObject]@{ tabId="compliances"; tabNum=5; tabName="Compliances"; submenus=@(
            [PSCustomObject]@{ id="comp_ai";   name="AI Compliance"; navArg="aicomp"; actions=@("view","create","edit","approve","export") }
            [PSCustomObject]@{ id="comp_tax";  name="Tax Compliance"; navArg="taxcomp"; actions=@("view","create","edit","approve","export") }
            [PSCustomObject]@{ id="comp_corp"; name="Corporate (SECP)"; navArg="corpcomp"; actions=@("view","create","edit","approve","export") }
        )}
        [PSCustomObject]@{ tabId="aitrain"; tabNum=6; tabName="AI Training"; submenus=@(
            [PSCustomObject]@{ id="ai_training"; name="Knowledge Base, Commands, Chat Review & AI Provider"; navArg="aitrain"; actions=@("view","create","edit","approve","administer") }
        )}
        [PSCustomObject]@{ tabId="planner"; tabNum=7; tabName="Planner"; submenus=@(
            [PSCustomObject]@{ id="planner_tasks";    name="Tasks"; navArg="task"; actions=@("view","create","edit","delete","approve") }
            [PSCustomObject]@{ id="planner_calendar"; name="Calendar & Meetings"; navArg="cal"; actions=@("view","create","edit","delete") }
            [PSCustomObject]@{ id="planner_planning"; name="Daily Resource Planning"; navArg="plan"; actions=@("view","create","edit","export") }
        )}
        [PSCustomObject]@{ tabId="finance"; tabNum=8; tabName="Finance"; submenus=@(
            [PSCustomObject]@{ id="fin_quotations"; name="Quotations"; navArg="quot"; actions=@("view","create","edit","delete","approve","export") }
            [PSCustomObject]@{ id="fin_invoices";   name="Invoices"; navArg="inv"; actions=@("view","create","edit","delete","approve","export") }
            [PSCustomObject]@{ id="fin_receipts";   name="Receipts"; navArg="rec"; actions=@("view","create","edit","delete","approve","export") }
            [PSCustomObject]@{ id="fin_recon";      name="Bank Recon"; navArg="recon"; actions=@("view","create","edit","approve","export") }
        )}
        [PSCustomObject]@{ tabId="staffhr"; tabNum=9; tabName="Staff & HR"; submenus=@(
            [PSCustomObject]@{ id="att_own_view";         name="Own Attendance — View Own Attendance"; navArg="hratt"; actions=@("view") }
            [PSCustomObject]@{ id="att_mobile_checkin";   name="Own Attendance — Mobile Check-In"; navArg="hratt"; actions=@("create") }
            [PSCustomObject]@{ id="att_mobile_checkout";  name="Own Attendance — Mobile Check-Out"; navArg="hratt"; actions=@("create") }
            [PSCustomObject]@{ id="att_own_history";      name="Own Attendance — View Own Attendance History"; navArg="hratt"; actions=@("view") }
            [PSCustomObject]@{ id="att_own_status";       name="Own Attendance — View Own Attendance Status"; navArg="hratt"; actions=@("view") }
            [PSCustomObject]@{ id="att_correction_req";   name="Own Attendance — Submit Attendance Correction Request"; navArg="hratt"; actions=@("create") }
            [PSCustomObject]@{ id="att_correction_status";name="Own Attendance — View Own Correction Status"; navArg="hratt"; actions=@("view") }
            [PSCustomObject]@{ id="att_location_request"; name="Own Attendance — Submit Work Location Request"; navArg="hratt"; actions=@("create","view") }
            [PSCustomObject]@{ id="hr_attendance_mon";    name="HR Attendance Monitoring & Approvals"; navArg="hratt"; actions=@("view","approve","export") }
            [PSCustomObject]@{ id="hr_staff_leave";       name="Staff Profiles, Timesheets & Leave"; navArg="staff"; actions=@("view","create","edit","approve","export") }
            [PSCustomObject]@{ id="hr_emp_admin";         name="Employee Master Admin, Salaries & Staff IDs"; navArg="staff"; actions=@("view","create","edit","delete","administer") }
            [PSCustomObject]@{ id="public_holidays";      name="Public Holidays"; navArg="staff"; actions=@("view","create","edit","delete") }
        )}
        [PSCustomObject]@{ tabId="rep"; tabNum=10; tabName="Reports"; submenus=@(
            [PSCustomObject]@{ id="reports_financial"; name="Financial & Revenue Reports"; navArg="rep"; actions=@("view","export") }
            [PSCustomObject]@{ id="reports_ops_hr";    name="Operations & HR Reports"; navArg="rep"; actions=@("view","export") }
        )}
        [PSCustomObject]@{ tabId="alr"; tabNum=11; tabName="Alerts"; submenus=@(
            [PSCustomObject]@{ id="alerts"; name="Alerts & Notifications"; navArg="alr"; actions=@("view") }
        )}
        [PSCustomObject]@{ tabId="users"; tabNum=12; tabName="Users & Logs"; submenus=@(
            [PSCustomObject]@{ id="users_accounts"; name="User Accounts & Passwords"; navArg="users"; actions=@("view","create","edit","delete","administer") }
            [PSCustomObject]@{ id="users_rbac";     name="Roles & Hierarchy / Access Control"; navArg="users"; actions=@("view","edit","administer") }
            [PSCustomObject]@{ id="users_logs";     name="Audit Logs & Permission History"; navArg="users"; actions=@("view","export") }
        )}
        [PSCustomObject]@{ tabId="settingsdata"; tabNum=13; tabName="Settings & Data"; submenus=@(
            [PSCustomObject]@{ id="settings_firm";   name="Firm & Data Settings / Backup"; navArg="set"; actions=@("view","edit","administer") }
            [PSCustomObject]@{ id="settings_mobile"; name="Mobile App Portal & Geofence"; navArg="mobapp"; actions=@("view","edit","administer") }
        )}
    )
}

# All 8 Mandatory Basic Attendance permission keys (cannot be disabled for any active employee!)
$script:MandatoryAttendanceKeys = @(
    "att_own_view:view",
    "att_mobile_checkin:create",
    "att_mobile_checkout:create",
    "att_own_history:view",
    "att_own_status:view",
    "att_correction_req:create",
    "att_correction_status:view",
    "att_location_request:create",
    "att_location_request:view"
)

function Get-RbacRoleTemplates {
    $allKeys = New-Object System.Collections.ArrayList
    foreach ($t in (Get-RbacPermissionCatalog)) {
        foreach ($sm in $t.submenus) {
            foreach ($act in $sm.actions) { [void]$allKeys.Add("$($sm.id):$act") }
        }
    }
    $mgmtKeys = @($allKeys | Where-Object { $_ -notmatch '^users_accounts:(create|edit|delete|administer)$|^users_rbac:(edit|administer)$|^public_holidays:(create|edit|delete)$|^hr_emp_admin:(create|edit|delete|administer)$' })
    $supKeys  = @(
        "dashboard_main:view","engagements:view","engagements:create","engagements:edit",
        "clients_checklists:view","clients_checklists:edit","comp_ai:view","comp_tax:view","comp_corp:view",
        "planner_tasks:view","planner_tasks:create","planner_tasks:edit","planner_tasks:approve",
        "planner_calendar:view","planner_calendar:create","planner_calendar:edit",
        "planner_planning:view","planner_planning:create","planner_planning:edit",
        "hr_attendance_mon:view","hr_attendance_mon:approve","hr_staff_leave:view","hr_staff_leave:create",
        "public_holidays:view","reports_ops_hr:view","alerts:view","settings_mobile:view"
    )
    $staffKeys = @(
        "engagements:view","clients_checklists:view","clients_checklists:edit",
        "comp_ai:view","comp_tax:view","comp_corp:view",
        "planner_tasks:view","planner_tasks:edit","planner_calendar:view",
        "hr_staff_leave:view","hr_staff_leave:create","public_holidays:view",
        "alerts:view","settings_mobile:view"
    )
    $hrKeys = @(
        "dashboard_main:view","planner_tasks:view","planner_tasks:create","planner_tasks:edit",
        "planner_calendar:view","planner_calendar:create",
        "hr_attendance_mon:view","hr_attendance_mon:approve","hr_attendance_mon:export",
        "hr_staff_leave:view","hr_staff_leave:create","hr_staff_leave:edit","hr_staff_leave:approve","hr_staff_leave:export",
        "hr_emp_admin:view","hr_emp_admin:create","hr_emp_admin:edit","hr_emp_admin:administer",
        "public_holidays:view","public_holidays:create","public_holidays:edit","public_holidays:delete",
        "reports_ops_hr:view","reports_ops_hr:export","alerts:view","settings_mobile:view","settings_mobile:edit"
    )
    $accKeys = @(
        "dashboard_main:view","clients_checklists:view","engagements:view",
        "fin_quotations:view","fin_quotations:create","fin_quotations:edit","fin_quotations:export",
        "fin_invoices:view","fin_invoices:create","fin_invoices:edit","fin_invoices:export",
        "fin_receipts:view","fin_receipts:create","fin_receipts:edit","fin_receipts:export",
        "fin_recon:view","fin_recon:create","fin_recon:edit","fin_recon:export",
        "reports_financial:view","reports_financial:export","public_holidays:view",
        "alerts:view","settings_mobile:view"
    )

    return [ordered]@{
        "Administrator"       = @($allKeys)
        "Partner"             = $mgmtKeys
        "Director"            = $mgmtKeys
        "Audit Supervisor"    = $supKeys
        "Advisory Supervisor" = $supKeys
        "Tax Supervisor"      = $supKeys
        "Senior Associate"    = $staffKeys
        "Associate"           = $staffKeys
        "ACAT"                = $staffKeys
        "Trainee"             = @("engagements:view","clients_checklists:view","planner_tasks:view","planner_tasks:edit","hr_staff_leave:view","hr_staff_leave:create","public_holidays:view","alerts:view","settings_mobile:view")
        "Employee"            = @("planner_tasks:view","planner_tasks:edit","planner_calendar:view","hr_staff_leave:view","hr_staff_leave:create","public_holidays:view","alerts:view","settings_mobile:view")
        "Accounts Officer"    = $accKeys
        "HR Officer"          = $hrKeys
    }
}

function Get-ProhibitedReason([string]$permKey, $user, $staffClass, [string]$roleTpl) {
    $role = [string]$user.role
    # 1. Public Holidays C/E/D: ONLY HR Officer and Administrator!
    if ($permKey -match '^public_holidays:(create|edit|delete)$' -and $role -notin @("HR Officer","Administrator")) {
        return "Prohibited Access: Only HR Officer and Administrator may create, edit, or remove Public Holidays."
    }
    # 2. HR Officer: Compliances strictly prohibited + User account administration prohibited
    if ($role -eq "HR Officer" -or $roleTpl -eq "HR Officer") {
        if ($permKey -match '^comp_(ai|tax|corp):') {
            return "Prohibited Access: Compliances (AI, Tax, Corporate SECP) are permanently hidden and inaccessible for HR roles."
        }
        if ($permKey -match '^users_accounts:(create|edit|delete|administer)$|^users_rbac:(edit|administer)$') {
            return "Prohibited Access: User account and role administration is reserved exclusively for Administrator."
        }
    }
    # 3. Accounts Officer: Compliances strictly prohibited + HR Employee Admin prohibited
    if ($role -eq "Accounts Officer" -or $roleTpl -eq "Accounts Officer") {
        if ($permKey -match '^comp_(ai|tax|corp):') {
            return "Prohibited Access: Compliances (AI, Tax, Corporate SECP) are permanently hidden and inaccessible for Accounts Officer."
        }
        if ($permKey -match '^hr_emp_admin:') {
            return "Prohibited Access: Confidential HR Employee Master Administration is restricted for Accounts Officer."
        }
    }
    # 4. ACAT (Audit Trainees): Restricted Employee Management prohibited (plus Users Admin & Finance)
    $isAcat = ($staffClass.prefix -eq "ACAT" -or $roleTpl -in @("ACAT","Associate","Senior Associate","Trainee")) -and ($role -notin @("Administrator","Partner","Executive Director","Director","HR Officer","Accounts Officer"))
    if ($isAcat) {
        if ($permKey -match '^hr_emp_admin:|^users_accounts:|^users_rbac:') {
            return "Prohibited Access: ACAT / Trainee staff cannot access Employee Master Administration, Salaries, Staff ID Generation, or User Accounts."
        }
        if ($permKey -match '^clients_ownership:|^fin_|^reports_financial:') {
            return "Prohibited Access: Confidential financial and client ownership records are restricted for ACAT staff."
        }
    }
    return ""
}

function Get-EffectiveUserPermissions($user, $db) {
    $catalog    = Get-RbacPermissionCatalog
    $templates  = Get-RbacRoleTemplates
    $staffClass = Get-StaffClassification ([string]$user.staffId) ([string]$user.role)
    $roleTpl    = Get-DefaultRoleTemplateName $user
    $desig      = Get-DefaultDesignation $user
    $tplPerms   = if ($templates.Contains($roleTpl)) { @($templates[$roleTpl]) } else { @() }

    $ovGrant = @(); $ovDeny = @()
    if ($user.PSObject.Properties.Name -contains 'permissionOverrides' -and $null -ne $user.permissionOverrides) {
        if ($user.permissionOverrides.grant) { $ovGrant = @($user.permissionOverrides.grant | ForEach-Object { [string]$_ }) }
        if ($user.permissionOverrides.deny)  { $ovDeny  = @($user.permissionOverrides.deny  | ForEach-Object { [string]$_ }) }
    }

    $permMap = [ordered]@{}
    $effectiveGranted = New-Object System.Collections.ArrayList
    $mandatoryList    = New-Object System.Collections.ArrayList
    $prohibitedList   = New-Object System.Collections.ArrayList

    foreach ($tab in $catalog) {
        foreach ($sm in $tab.submenus) {
            foreach ($act in $sm.actions) {
                $key = "$($sm.id):$act"
                $prohReason = Get-ProhibitedReason $key $user $staffClass $roleTpl

                if (-not [string]::IsNullOrWhiteSpace($prohReason)) {
                    # Level 1: Mandatory Security Restriction (Prohibited - Locked)
                    $permMap[$key] = [PSCustomObject]@{ granted=$false; state="prohibited"; locked=$true; reason=$prohReason; source="Mandatory Security Restriction" }
                    [void]$prohibitedList.Add([PSCustomObject]@{ key=$key; tab=$tab.tabName; submenu=$sm.name; action=$act; reason=$prohReason })
                } elseif (($script:MandatoryAttendanceKeys -contains $key) -or ($user.role -eq "Administrator" -and $key -in @("users_rbac:view","users_rbac:edit","users_rbac:administer","users_accounts:view","users_accounts:administer"))) {
                    # Level 2: Mandatory Basic Attendance Access (or Admin Safe Recovery)
                    $mReason = if ($script:MandatoryAttendanceKeys -contains $key) {
                        "Mandatory staff self-service permission. This access cannot be disabled through the Access Control Checklist."
                    } else {
                        "Mandatory Administrator recovery safeguard."
                    }
                    $permMap[$key] = [PSCustomObject]@{ granted=$true; state="mandatory"; locked=$true; reason=$mReason; source="Mandatory Access" }
                    [void]$effectiveGranted.Add($key)
                    [void]$mandatoryList.Add([PSCustomObject]@{ key=$key; tab=$tab.tabName; submenu=$sm.name; action=$act; reason=$mReason })
                } elseif ($ovDeny -contains $key) {
                    # Level 3: Explicit User-Level Restriction
                    $permMap[$key] = [PSCustomObject]@{ granted=$false; state="unchecked"; locked=$false; reason="Explicitly restricted by Administrator"; source="User Override (Deny)" }
                } elseif ($ovGrant -contains $key) {
                    # Level 4: Explicit User-Level Grant
                    $permMap[$key] = [PSCustomObject]@{ granted=$true; state="checked"; locked=$false; reason="Explicitly granted by Administrator"; source="User Override (Grant)" }
                    [void]$effectiveGranted.Add($key)
                } elseif ($tplPerms -contains $key) {
                    # Level 5: Assigned Role Template
                    $permMap[$key] = [PSCustomObject]@{ granted=$true; state="checked"; locked=$false; reason="Granted by $roleTpl template"; source="Role Template ($roleTpl)" }
                    [void]$effectiveGranted.Add($key)
                } else {
                    # Level 6: Default Deny
                    $permMap[$key] = [PSCustomObject]@{ granted=$false; state="unchecked"; locked=$false; reason="Default deny"; source="Default Deny" }
                }
            }
        }
    }

    # Build Effective Access Preview (Enabled, Partially Enabled, Disabled Main Tabs + Submenus)
    $visTabs = New-Object System.Collections.ArrayList
    $partialTabs = New-Object System.Collections.ArrayList
    $visSubmenus = New-Object System.Collections.ArrayList
    $hiddenTabs = New-Object System.Collections.ArrayList
    $navAllowed = @{}

    foreach ($tab in $catalog) {
        $eligibleSubCount = 0; $enabledSubCount = 0; $anyTabVis = $false
        foreach ($sm in $tab.submenus) {
            $hasAny = $false; $hasNonProh = $false
            foreach ($act in $sm.actions) {
                $st = $permMap["$($sm.id):$act"]
                if ($st.state -ne "prohibited") { $hasNonProh = $true }
                if ($st.granted) { $hasAny = $true }
            }
            if ($hasNonProh) { $eligibleSubCount++ }
            if ($hasAny) {
                $anyTabVis = $true
                $enabledSubCount++
                [void]$visSubmenus.Add("$($tab.tabName) -> $($sm.name)")
                if ($sm.navArg) { $navAllowed[$sm.navArg] = $true }
            }
        }
        if ($anyTabVis) {
            if ($eligibleSubCount -gt 0 -and $enabledSubCount -lt $eligibleSubCount) { [void]$partialTabs.Add($tab.tabName) }
            else { [void]$visTabs.Add($tab.tabName) }
        } else { [void]$hiddenTabs.Add($tab.tabName) }
    }

    # Determine Reporting Supervisor & Approval Authority
    $repSupId = if ($user.PSObject.Properties.Name -contains 'reportingSupervisorId' -and $user.reportingSupervisorId) { [string]$user.reportingSupervisorId } else { "" }
    if ([string]::IsNullOrWhiteSpace($repSupId)) {
        if ($desig -in @("Associate","Senior Associate")) { $repSupId = "usr-acat02" }
        elseif ($desig -in @("Supervisor","Accounts Officer","HR Officer")) { $repSupId = "usr-d01" }
    }
    $repSupName = if ($repSupId) { Get-UserNameById $db $repSupId } else { "Managing Partner / Board" }

    $apprRoles = New-Object System.Collections.ArrayList
    $map = Get-LocationApproverMap $db
    if ($user.id -eq $map.auditSupervisorId)    { [void]$apprRoles.Add("Audit Work Location Requests (Supervisor 1)") }
    if ($user.id -eq $map.advisorySupervisorId) { [void]$apprRoles.Add("Advisory Work Location Requests (Supervisor 2)") }
    if (@($map.directorPartnerIds) -contains $user.id) { [void]$apprRoles.Add("Supervisor & General Staff Work Location Requests (Director/Partner)") }
    if ($user.role -in @("HR Officer","Administrator")) { [void]$apprRoles.Add("HR Attendance Exceptions & Public Holidays") }

    return [PSCustomObject]@{
        userId                = [string]$user.id
        staffId               = if ($user.staffId) { [string]$user.staffId } else { [string]$user.username }
        fullName              = [string]$user.fullName
        role                  = [string]$user.role
        roleTemplate          = $roleTpl
        staffClassification   = $staffClass.label
        staffPrefix           = $staffClass.prefix
        designation           = $desig
        department            = if ($user.department) { [string]$user.department } else { "" }
        reportingSupervisorId = $repSupId
        reportingSupervisor   = $repSupName
        approvalAuthority     = @($apprRoles)
        permissions           = $permMap
        grantedKeys           = @($effectiveGranted)
        navAllowed            = $navAllowed
        preview               = [PSCustomObject]@{
            visibleMainTabs         = @($visTabs)
            partiallyEnabledMainTabs= @($partialTabs)
            hiddenMainTabs          = @($hiddenTabs)
            visibleSubmenus         = @($visSubmenus)
            mandatoryCount          = $mandatoryList.Count
            prohibitedCount         = $prohibitedList.Count
            mandatoryList           = @($mandatoryList)
            prohibitedList          = @($prohibitedList)
        }
    }
}

function Add-PermissionHistoryEntry($db, $actor, $targetUser, [string]$permKey, [string]$prevVal, [string]$newVal, [string]$reason) {
    $now = Get-PktNow
    $list = New-Object System.Collections.ArrayList
    foreach ($x in @($db.permissionHistory)) { if ($null -ne $x) { [void]$list.Add($x) } }
    $entry = [PSCustomObject]@{
        id            = "PH-" + $now.pktObj.ToString("yyyyMMddHHmmss") + "-" + (Get-Random -Minimum 100 -Maximum 999)
        employeeId    = [string]$targetUser.id
        staffId       = if ($targetUser.staffId) { [string]$targetUser.staffId } else { [string]$targetUser.username }
        employeeName  = [string]$targetUser.fullName
        permission    = $permKey
        previousValue = $prevVal
        updatedValue  = $newVal
        changedBy     = [string]$actor.fullName
        changedById   = [string]$actor.id
        changedAtPkt  = $now.pktFull
        changedAtUtc  = $now.utcIso
        reason        = if ($reason) { $reason } else { "Administrator update" }
    }
    $list.Insert(0, $entry)
    if ($list.Count -gt 2000) { $list.RemoveRange(2000, $list.Count - 2000) }
    $db | Add-Member -NotePropertyName "permissionHistory" -NotePropertyValue $list.ToArray() -Force
}

function Save-UserPermissionChanges($targetUser, $changes, [string]$reason, $db, $actor) {
    $effBefore = Get-EffectiveUserPermissions $targetUser $db
    $templates = Get-RbacRoleTemplates
    $tplPerms  = if ($templates.Contains($effBefore.roleTemplate)) { @($templates[$effBefore.roleTemplate]) } else { @() }

    $grantSet = New-Object System.Collections.Generic.HashSet[string]
    $denySet  = New-Object System.Collections.Generic.HashSet[string]
    if ($targetUser.PSObject.Properties.Name -contains 'permissionOverrides' -and $null -ne $targetUser.permissionOverrides) {
        foreach ($g in @($targetUser.permissionOverrides.grant)) { if ($g) { [void]$grantSet.Add([string]$g) } }
        foreach ($d in @($targetUser.permissionOverrides.deny))  { if ($d) { [void]$denySet.Add([string]$d) } }
    }

    $applied = 0; $blockedLocked = @()
    foreach ($ch in @($changes)) {
        $k = [string]$ch.key
        $want = [bool]$ch.granted
        if (-not $effBefore.permissions.Contains($k)) { continue }
        $cur = $effBefore.permissions[$k]
        if ($cur.locked) {
            if ($cur.granted -ne $want) { $blockedLocked += "$k ($($cur.state))" }
            continue
        }
        if ($cur.granted -eq $want) { continue }

        $inTpl = ($tplPerms -contains $k)
        [void]$grantSet.Remove($k); [void]$denySet.Remove($k)
        if ($want -and -not $inTpl) { [void]$grantSet.Add($k) }
        elseif (-not $want -and $inTpl) { [void]$denySet.Add($k) }

        Add-PermissionHistoryEntry $db $actor $targetUser $k $(if ($cur.granted) { "Granted" } else { "Restricted" }) $(if ($want) { "Granted" } else { "Restricted" }) $reason
        $applied++
    }

    $targetUser | Add-Member -NotePropertyName "permissionOverrides" -NotePropertyValue ([PSCustomObject]@{
        grant = @($grantSet)
        deny  = @($denySet)
    }) -Force
    Add-AuditLog $db $actor "RBAC_PERMISSIONS_UPDATED" "user" $targetUser.id "Updated $applied permission(s) for $($targetUser.fullName). Reason: $reason"
    return [PSCustomObject]@{ ok=$true; appliedCount=$applied; blockedLocked=$blockedLocked; effective=(Get-EffectiveUserPermissions $targetUser $db) }
}
