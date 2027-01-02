# Launcher, Run box and power checks, run inside Windows Sandbox by run.ps1 while the real shell core is the desktop and Explorer
# is gone. Uses run.ps1's Ask, Check, Note and WaitFor. Closes everything it opens. Power is only ever asked for dry answers:
# nothing here restarts, shuts down, signs out, sleeps or locks, even in the Sandbox.
$SETTINGS = 'windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel'
function AppsNow { $a = Ask @{ do = 'apps.list' }; if ($a -and $a.ok) { @($a.data.apps) } else { @() } }
function WinTitled([string]$t) { @((Ask @{ do = 'windows' }).data) | Where-Object { $_.title -eq $t } | Select-Object -First 1 }
function CloseSettings { $w = WinTitled 'Settings'; if ($w) { [void](Ask @{ do = 'window.close'; hwnd = $w.hwnd }) }; Start-Sleep 1; Stop-Process -Name SystemSettings -Force -ErrorAction SilentlyContinue }
# How a start went: its apps.launched event (Launcher.cs), which follows the answer when Windows was still starting it.
function Launched([string]$app, [string]$from, [int]$sec = 30) { $script:ap_lo = $null; [void](WaitFor { [void](Ask @{ do = 'hello' }); $script:ap_lo = @($script:events) | Where-Object { $_.ev -eq 'apps.launched' -and $_.data.app -eq $app -and $_.data.from -eq $from } | Select-Object -Last 1; [bool]$script:ap_lo } $sec); if ($script:ap_lo) { $script:ap_lo.data } }

# 1. The app list, with no Explorer.
$t0 = Get-Date; $a = Ask @{ do = 'apps.list' }; $ms = [int]((Get-Date) - $t0).TotalMilliseconds
Check 'apps.list answers with no Explorer' ($a -and $a.ok -and @($a.data.apps).Count -gt 10)
if ($a -and $a.ok) { Note ("apps: $(@($a.data.apps).Count) from $($a.data.source), read in $($a.data.ms) ms, answered in $ms ms; trouble: $($a.data.trouble)") }
Check 'the list comes from Windows'' own Applications folder (works without Explorer)' ($a.data.source -like 'appsfolder*')
$apps = @($a.data.apps)
Check 'Settings is on the list by its app id' ([bool]($apps | Where-Object { $_.id -eq $SETTINGS -and $_.kind -eq 'store' }))
Check 'Command Prompt is on the list' ([bool]($apps | Where-Object { $_.id -eq '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\cmd.exe' }))
Check 'desktop apps have their Start folder' ([bool]($apps | Where-Object { $_.kind -eq 'desktop' -and $_.link -and $_.folder -ne $null }))
[void](WaitFor { $n = @(AppsNow | Where-Object { $_.icon }).Count; $n -ge [math]::Max(1, $apps.Count * 0.9) } 60)
$st = AppsNow | Where-Object { $_.id -eq $SETTINGS } | Select-Object -First 1
$png = if ($st -and $st.icon -and (Test-Path $st.icon)) { [IO.File]::ReadAllBytes($st.icon) } else { $null }
Check 'app pictures are made with no Explorer (Settings has a PNG)' ($png -and $png.Length -gt 100 -and $png[0] -eq 0x89 -and $png[1] -eq 0x50 -and $png[2] -eq 0x4E -and $png[3] -eq 0x47)
$a = Ask @{ do = 'apps.scan' }; Note ("hand-made list (if the folder ever fails): $(@($a.data.apps).Count) apps"); Check 'the hand-made list works too' ($a.ok -and @($a.data.apps).Count -gt 10)

# 2. Windows' Settings by its app id. With no Explorer, Windows starts Settings' process but never shows its window (Explorer frames
# Store apps like it) and its call waits 45 s before saying it failed (tests\sandbox\activate-run.ps1 tries every way there is). So the
# shell never asks Windows for it: apps.launch answers at once that ours opens (Activate.cs), and no Settings process is started.
Stop-Process -Name SystemSettings -Force -ErrorAction SilentlyContinue
$script:events.Clear(); $ap_t0 = Get-Date; $a = Ask @{ do = 'apps.launch'; app = $SETTINGS }; $ap_ms = [int]((Get-Date) - $ap_t0).TotalMilliseconds
Check 'launching Windows'' Settings by its app id opens our own Windows settings (handled: winsettings)' ($a -and $a.ok -and $a.data.handled -eq 'winsettings' -and -not $a.data.pid); if ($a -and -not $a.ok) { Note "Settings: $($a.error)" }
Check 'and answered at once (under 300 ms)' ($ap_ms -lt 300); Note "Settings answer in $ap_ms ms"
Start-Sleep 3; Check 'and Windows'' Settings was never started (no hidden Settings process left behind)' (-not (Get-Process SystemSettings -ErrorAction SilentlyContinue))

# 3. A desktop app from a Start Menu shortcut: a new shortcut is noticed, listed, starts, and its removal is noticed.
$dir = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\WS Sandbox Test"; New-Item -ItemType Directory -Force $dir | Out-Null; $lnk = "$dir\WS Sandbox Poke.lnk"
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk); $s.TargetPath = "$run\WinPoke.exe"; $s.Arguments = 'WS-APPS'; $s.WorkingDirectory = $run; $s.Save()
$mine = $null; [void](WaitFor { $script:mine = AppsNow | Where-Object { $_.link -eq $lnk } | Select-Object -First 1; [bool]$script:mine } 20)
Check 'a new Start Menu shortcut is listed' ([bool]$mine); Check 'in its Start folder' ($mine.folder -eq 'WS Sandbox Test')
[void](Ask @{ do = 'hello' }); Check 'and announced (apps.changed)' ([bool](@($script:events) | Where-Object { $_.ev -eq 'apps.changed' -and (@($_.data.added) | Where-Object { $_.name -eq 'WS Sandbox Poke' }) }))
if ($mine) {
    $a = Ask @{ do = 'apps.launch'; app = $mine.id }
    Check 'launching a shortcut works with no Explorer' ($a -and $a.ok -and $a.data.pid -gt 0); if ($a -and -not $a.ok) { Note "shortcut: $($a.error)" }
    $w = $null; [void](WaitFor { $script:w = WinTitled 'WS-APPS-WIN'; [bool]$script:w } 10)
    Check 'its window opens' ([bool]$w); Check 'with the process id the answer gave' ($w -and $w.pid -eq $a.data.pid)
    if ($w) { [void](Ask @{ do = 'window.close'; hwnd = $w.hwnd }) }; Start-Sleep 1; Get-Process WinPoke -ErrorAction SilentlyContinue | Stop-Process -Force
}
Remove-Item $dir -Recurse -Force
Check 'a removed shortcut leaves the list' (WaitFor { -not (AppsNow | Where-Object { $_.link -eq $lnk }) } 20)

# 4. The Run box.
Remove-Item "$out\run-go.txt" -ErrorAction SilentlyContinue
$a = Ask @{ do = 'run.go'; text = "cmd /c echo ran> $out\run-go.txt" }
Check 'run.go of a command works' ($a.ok -and $a.data.kind -eq 'program' -and $a.data.done -eq $true); Check 'and it ran' (WaitFor { Test-Path "$out\run-go.txt" } 10)
$a = Ask @{ do = 'run.go'; text = "`"$run\WinPoke.exe`" WS-RUN" }
Check 'run.go of a program with an argument opens it' ($a.ok -and $a.data.done -and (WaitFor { [bool](WinTitled 'WS-RUN-WIN') } 10))
$w = WinTitled 'WS-RUN-WIN'; if ($w) { [void](Ask @{ do = 'window.close'; hwnd = $w.hwnd }) }; Start-Sleep 1; Get-Process WinPoke -ErrorAction SilentlyContinue | Stop-Process -Force
$a = Ask @{ do = 'run.go'; text = '%windir%' }
Check 'run.go of a folder is handed to Files, not Explorer' ($a.ok -and $a.data.kind -eq 'folder' -and $a.data.open -eq 'files'); Start-Sleep 2
Check 'and no Explorer started' (-not (Get-Process explorer -ErrorAction SilentlyContinue))
$a = Ask @{ do = 'run.resolve'; text = 'ms-settings:display' }; Check 'run.resolve knows ms-settings: links' ($a.ok -and $a.data.kind -eq 'protocol')
Stop-Process -Name SystemSettings -Force -ErrorAction SilentlyContinue
$script:events.Clear(); $ap_t0 = Get-Date; $a = Ask @{ do = 'run.go'; text = 'ms-settings:display' }; $ap_ms = [int]((Get-Date) - $ap_t0).TotalMilliseconds
Check 'run.go of an ms-settings: link opens our own Display page at once with no Explorer' ($a.ok -and $a.data.done -and $a.data.kind -eq 'protocol' -and $a.data.handled -eq 'winsettings' -and $a.data.page -eq 'display' -and $ap_ms -lt 300)
$ap_lo = Launched 'ms-settings:display' 'run' 5; Check 'and it is reported as working (apps.launched, how own)' ($ap_lo -and $ap_lo.ok -eq $true -and $ap_lo.how -eq 'own:winsettings')
Start-Sleep 2; Check 'and Windows'' Settings was never started' (-not (Get-Process SystemSettings -ErrorAction SilentlyContinue)); Note "ms-settings: from Run: answered in $ap_ms ms"
CloseSettings
$a = Ask @{ do = 'hello' }; Check 'the pipe still answers at once after all the starts' ($a -and $a.ok)
$a = Ask @{ do = 'run.resolve'; text = 'shell:Downloads' }; Check 'run.resolve reads shell: places' ($a.ok -and $a.data.kind -eq 'folder')

# 5. Power: dry answers only. What the menus may hold here is read from Windows itself, the way Start reads it: the Sandbox
# has no sleep (a virtual PC with no sleep states) and can switch off "switch user" and the Lock item by policy.
function ApReg([string]$key, [string]$name, $otherwise) { $v = (Get-ItemProperty $key -Name $name -ErrorAction SilentlyContinue).$name; if ($null -eq $v) { $otherwise } else { $v } }
$ap_pol = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'; $ap_fly = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\FlyoutMenuSettings'
$ap_states = (powercfg /a | Out-String) -split '(?m)^.*not available'
$ap_sleep = ($ap_states[0] -match 'Standby') -and (ApReg $ap_fly 'ShowSleepOption' 1) -ne 0
$ap_switch = (ApReg $ap_pol 'HideFastUserSwitching' 0) -ne 1
$ap_lockCan = (ApReg $ap_pol 'DisableLockWorkstation' 0) -ne 1 -and (ApReg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Policies\System' 'DisableLockWorkstation' 0) -ne 1
$ap_lock = $ap_lockCan -and (ApReg $ap_fly 'ShowLockOption' 1) -ne 0
Note "power here: sleep $ap_sleep, switch user $ap_switch, lock allowed $ap_lockCan, lock shown $ap_lock"
$a = Ask @{ do = 'power.options' }
$ap_menu = @(@($a.data.menu) | ForEach-Object { $_.action }); $ap_acct = @(@($a.data.account) | ForEach-Object { $_.action })
if ($a.ok) { Note ("power menu: " + ($ap_menu -join ', ') + "; account: " + ($ap_acct -join ', ') + "; update waiting: $($a.data.update.pending)") }
Check 'power.options answers, with restart, shut down and sign out' ($a.ok -and $ap_menu -contains 'restart' -and $ap_menu -contains 'shutdown' -and $ap_acct -contains 'signout')
Check 'and offers sleep, lock and switch user exactly when Windows allows them here' ($a.ok -and ($ap_menu -contains 'sleep') -eq $ap_sleep -and ($ap_acct -contains 'lock') -eq $ap_lock -and ($ap_acct -contains 'switchuser') -eq $ap_switch)
$ap_can = @{ restart = $true; shutdown = $true; 'update-restart' = $true; signout = $true; lock = $ap_lockCan; switchuser = $ap_switch; sleep = ($ap_states[0] -match 'Standby') }
foreach ($ap_act in 'restart', 'shutdown', 'update-restart', 'signout', 'lock', 'switchuser', 'sleep') {
    $a = Ask @{ do = 'power.do'; action = $ap_act; dry = $true }
    if ($ap_can[$ap_act]) { Check "power $ap_act gives a dry answer and does nothing" ($a.ok -and $a.data.dry -eq $true -and $a.data.done -eq $false -and $a.data.call) }
    else { Check "power $ap_act, which this PC doesn't allow, is refused plainly and does nothing" ($a -and $a.ok -eq $false -and $a.error -match 'not allowed|can''t sleep'); Note "power $($ap_act): $($a.error)" }
}
$a = Ask @{ do = 'power.do'; action = 'lock'; dry = $true }; if ($ap_lockCan) { Check 'lock''s dry answer names LockWorkStation' ($a.ok -and $a.data.call -eq 'LockWorkStation') }
Check 'still no Explorer after all of it' (-not (Get-Process explorer -ErrorAction SilentlyContinue))
