<#
.SYNOPSIS
  1-Click Installer for TFCO Automatic Morning Office Router IP Sync.
  Run once on any Office PC connected to Nayatel (use -RouterName "Nayatel")
  and optionally on a second Office PC connected to PTCL (use -RouterName "PTCL").
#>
param(
    [string]$RouterName = "Nayatel",
    [string]$SyncKey    = "TFCO-SYNC-9K4M-7P2X-8Q5W"
)
$ErrorActionPreference = "Stop"
$InstallDir = "C:\TFCO_Sync"
New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null

$Src = Join-Path $PSScriptRoot "Sync_Office_IP.ps1"
$Dst = Join-Path $InstallDir "Sync_Office_IP.ps1"
Copy-Item $Src $Dst -Force

$TaskName = "TFCO_Office_IP_AutoSync_$RouterName"
$Arg = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$Dst`" -RouterName `"$RouterName`" -SyncKey `"$SyncKey`""

$action   = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $Arg
$trig1    = New-ScheduledTaskTrigger -AtLogOn
$trig2    = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 15)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger @($trig1, $trig2) -Settings $settings -Description "Automatically syncs TFCO Office $RouterName public IP to crm.tanveerfaisalco.com every 15 minutes and at morning startup." -Force | Out-Null

# Run immediately once to verify!
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Dst -RouterName $RouterName -SyncKey $SyncKey
Write-Host ""
Write-Host "Installed Scheduled Task: $TaskName (Runs at Logon + Every 15 Minutes)" -ForegroundColor Green
Write-Host "Latest sync log:" -ForegroundColor Cyan
Get-Content (Join-Path $InstallDir "sync_log.txt") -Tail 3
