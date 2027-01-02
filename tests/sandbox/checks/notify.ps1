# Names start with nt_ (functions with Nt) so nothing of run.ps1 (its pipe reader and writer, $a, $k, $kit, $run, $out...) is overwritten.
# Notifications with no Explorer, for real (run by run.ps1 inside Windows Sandbox while our core is the shell and Explorer is gone):
#   1. Windows' notification service still runs, and a real toast sent by an app (here PowerShell, through Windows' own toast calls) is
#      kept by Windows: Windows' own pop-up host is not there, so nothing of Windows' shows, and our core tells the screen.
#   2. Dismiss takes it out of Windows' own list; Open and a button start what the toast says (a test address handled by cmd);
#      quiet hours keep it from popping up; Clear takes an app's away.
#   3. The sparse package: the test certificate is made and trusted, the package signed and registered with the app folder as its
#      external location (all only here), notification access granted ahead of time in Windows' consent store (as if you had said
#      yes), and the helper then runs with the package identity and the core can read through it.
#   4. Through all of it Windows' notification service never crashed (it did when the helper used the listener's change event with
#      its package: an access violation in wpncore.dll, so the shell never uses that event; NotifyListen.cs).
# Each part runs on its own: a part that fails is told as one FAIL and the next part still runs. A toast Windows won't take is told
# with what Windows said. Everything here changes the Sandbox only, which is thrown away afterwards.
$nt_aumid = 'WsTest.Notify'
$nt_res = 'C:\ws\results'; $nt_dir = 'C:\ws\run\notes'; $nt_since = Get-Date
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
$nt_asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function NtAwait($op, [Type]$t) { $task = $nt_asTask.MakeGenericMethod($t).Invoke($null, @($op)); [void]$task.Wait(10000); $task.Result }
function NtWindowsIds { try { @(NtAwait ([Windows.UI.Notifications.Management.UserNotificationListener]::Current.GetNotificationsAsync([Windows.UI.Notifications.NotificationKinds]::Toast)) ([System.Collections.Generic.IReadOnlyList[Windows.UI.Notifications.UserNotification]])) | ForEach-Object { [long]$_.Id } } catch { Note "Windows' own list could not be read: $($_.Exception.Message)"; @() } }
function NtWpn { (Get-CimInstance Win32_Service -Filter "Name like 'WpnUserService%'" | ForEach-Object { "$($_.State)/pid $($_.ProcessId)" }) -join ' ' }
# Sends a toast as an app would. True if Windows took it; if not, says what Windows said (and what its notification service was doing).
function NtToast([string]$title, [string]$extra = '', [string]$top = 'launch="wstest-notify:opened" activationType="protocol"') {
    $x = "<toast $top><visual><binding template=""ToastGeneric""><text>$title</text><text>Sent by the Sandbox check</text><image placement=""hero"" src=""file:///C:/ws/run/notes/hero.png""/></binding></visual>$extra</toast>"
    try { $d = New-Object Windows.Data.Xml.Dom.XmlDocument; $d.LoadXml($x); [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($nt_aumid).Show((New-Object Windows.UI.Notifications.ToastNotification $d)); return $true }
    catch { Note "Windows did not take toast '$title': $($_.Exception.Message.Trim()) (notification service: $(NtWpn))"; return $false }
}
function NtHeard([string]$ev, [scriptblock]$f) { [void](Ask @{ do = 'hello' }); @($script:events) | Where-Object { $_.ev -eq $ev -and (& $f $_.data) } | Select-Object -First 1 }
function NtArrived([string]$title, [int]$sec = 12) { $script:nt_got = $null; [void](WaitFor { $script:nt_got = NtHeard 'note.added' { param($d) $d.note.title -eq $title }; [bool]$script:nt_got } $sec); $script:nt_got }
function NtSend([string]$title, [string]$extra = '') { if (NtToast $title $extra) { NtArrived $title } else { $null } }
# One part of the check, called as ". NtPart" so it runs in this scope (what it sets is seen by the next part); an error ends only this part.
function NtPart([string]$name, [scriptblock]$f) { try { . $f } catch { Check "notify ($name) ran to the end: $($_.Exception.Message)" $false } }

# ---- 0. Setting up: an app id for the toasts (as an installer registers one), a test address, a picture
. NtPart 'setting up' {
    New-Item -ItemType Directory -Force $nt_dir | Out-Null
    Add-Type -AssemblyName System.Drawing; $nt_b = New-Object Drawing.Bitmap 728, 360; $nt_g = [Drawing.Graphics]::FromImage($nt_b); $nt_g.Clear([Drawing.Color]::FromArgb(255, 40, 90, 200)); $nt_g.Dispose(); $nt_b.Save("$nt_dir\hero.png", [Drawing.Imaging.ImageFormat]::Png); $nt_b.Dispose()
    New-Item "HKCU:\Software\Classes\AppUserModelId\$nt_aumid" -Force | Out-Null; Set-ItemProperty "HKCU:\Software\Classes\AppUserModelId\$nt_aumid" DisplayName 'WS Notify Test'
    New-Item 'HKCU:\Software\Classes\wstest-notify\shell\open\command' -Force | Out-Null; Set-ItemProperty 'HKCU:\Software\Classes\wstest-notify' '(default)' 'URL:WS notify test'; Set-ItemProperty 'HKCU:\Software\Classes\wstest-notify' 'URL Protocol' ''
    Set-ItemProperty 'HKCU:\Software\Classes\wstest-notify\shell\open\command' '(default)' "cmd.exe /c echo %1>> $nt_res\nt-opened.txt"
    Note "notification service at the start: $(NtWpn)"
}

# ---- 1. Windows keeps notifications with no Explorer, and the core tells the screen
$nt_e = $null
. NtPart 'a real toast' {
    $nt_a = Ask @{ do = 'hello' }; Check 'the notifications part is loaded' ($nt_a.data.parts -contains 'notes')
    Check 'no Explorer is running for these checks' (-not (Get-Process explorer -ErrorAction SilentlyContinue))
    Check 'Windows'' notification service runs with no Explorer' ([bool](Get-Service WpnUserService* -ErrorAction SilentlyContinue | Where-Object Status -eq 'Running'))
    $nt_l = (Ask @{ do = 'notes.list' }).data; Note "notes: source $($nt_l.source), access $($nt_l.access), windowsOff $($nt_l.windowsOff)"
    Check 'the core reads notifications from Windows'' listener (no package needed)' ($nt_l.source -eq 'listener')
    Note ('Windows says this app may send toasts: ' + [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($nt_aumid).Setting)
    $script:events.Clear(); $nt_e = NtSend 'WS sandbox toast 1' '<actions><action content="Reply" arguments="wstest-notify:reply" activationType="protocol"/></actions>'
    Check 'a real toast sent with no Explorer arrives as note.added, to pop up' ($nt_e -and $nt_e.data.pop -eq $true)
    Check 'Windows kept it in its own list (not dropped for want of Explorer)' ($nt_e -and (NtWindowsIds) -contains [long]$nt_e.data.note.id)
    Check 'with its app''s name, its picture and its button' ($nt_e -and $nt_e.data.note.app -eq 'WS Notify Test' -and $nt_e.data.note.heroImage -like 'data:image/*' -and $nt_e.data.note.buttons[0].content -eq 'Reply')
    Check 'nothing of Windows'' own pop-up host is running' (-not (Get-Process ShellExperienceHost -ErrorAction SilentlyContinue))
}

# ---- 2. Dismiss, Open, a button, quiet hours, Clear
. NtPart 'dismiss' {
    if (-not $nt_e) { $nt_e = NtSend 'WS sandbox toast 1b' }
    if (-not $nt_e) { Check 'a toast to dismiss arrives' $false; return }
    $nt_id = [long]$nt_e.data.note.id; $script:events.Clear(); $nt_a = Ask @{ do = 'notes.dismiss'; note = $nt_id }
    Check 'Dismiss answers and the screen is told' ($nt_a.ok -and (WaitFor { [bool](NtHeard 'note.removed' { param($d) [long]$d.note -eq $nt_id }) } 5))
    Check 'and it is gone from Windows'' own list too' (WaitFor { -not ((NtWindowsIds) -contains $nt_id) } 5)
}
. NtPart 'open' {
    $nt_e = NtSend 'WS sandbox toast 2'; if (-not $nt_e) { Check 'a toast to open arrives' $false; return }
    $nt_a = Ask @{ do = 'notes.open'; note = [long]$nt_e.data.note.id }
    Check 'Open starts what the toast says (its address)' ($nt_a.ok -and (WaitFor { (Test-Path "$nt_res\nt-opened.txt") -and (Get-Content "$nt_res\nt-opened.txt" -Raw) -match 'wstest-notify:opened' } 10))
}
. NtPart 'a button' {
    $nt_e = NtSend 'WS sandbox toast 3' '<actions><action content="Reply" arguments="wstest-notify:reply" activationType="protocol"/></actions>'; if (-not $nt_e) { Check 'a toast with a button arrives' $false; return }
    $nt_a = Ask @{ do = 'notes.open'; note = [long]$nt_e.data.note.id; button = $nt_e.data.note.buttons[0].id }
    Check 'a button starts what the button says' ($nt_a.ok -and (WaitFor { (Get-Content "$nt_res\nt-opened.txt" -Raw -ErrorAction SilentlyContinue) -match 'wstest-notify:reply' } 10))
    Check 'and once clicked it is gone from Windows'' list, as Windows does' (WaitFor { -not ((NtWindowsIds) -contains [long]$nt_e.data.note.id) } 6)
}
. NtPart 'quiet hours' {
    $nt_a = Ask @{ do = 'notes.quiet'; on = $true; minutes = 30 }; Check 'quiet hours switch on' ($nt_a.ok -and $nt_a.data.quiet.on)
    $nt_e = NtSend 'WS sandbox toast 4'; Check 'in quiet hours a toast is listed but not popped up' ($nt_e -and $nt_e.data.pop -eq $false)
    $nt_a = Ask @{ do = 'notes.quiet'; on = $false }
}
. NtPart 'clear' {
    $nt_ids = @(@((Ask @{ do = 'notes.list' }).data.notes) | Where-Object { $_.aumid -eq $nt_aumid } | ForEach-Object { [long]$_.id })
    if (-not $nt_ids.Count) { if (NtSend 'WS sandbox toast 4b') { $nt_ids = @(@((Ask @{ do = 'notes.list' }).data.notes) | Where-Object { $_.aumid -eq $nt_aumid } | ForEach-Object { [long]$_.id }) } }
    $nt_a = Ask @{ do = 'notes.clear'; app = $nt_aumid }; Start-Sleep 2; $nt_left = @(NtWindowsIds)
    Check 'Clear takes the app''s notifications away, from Windows too' ($nt_a.ok -and $nt_ids.Count -ge 1 -and -not (@((Ask @{ do = 'notes.list' }).data.notes) | Where-Object { $_.aumid -eq $nt_aumid }) -and -not ($nt_ids | Where-Object { $nt_left -contains $_ }))
}

# ---- 3. The sparse package and the helper with its identity (Sandbox only: test certificate, registration, consent)
. NtPart 'the package and the helper' {
    if (-not (Test-Path "$kit\notes\WorkstationNotes.msix")) { Note 'the kit has no notes package (prepare.cmd builds it): package checks not run'; return }
    Copy-Item "$kit\notes\*" $nt_dir -Recurse -Force; Copy-Item "$kit\notes\WorkstationNotes.exe" "$run\app\" -Force
    $nt_how = 'signed'
    try { $nt_said = & powershell -NoProfile -ExecutionPolicy Bypass -File "$nt_dir\notes-package.ps1" -Sign -DevCert -Register -TrustDevCert -Out $nt_dir -AppDir "$run\app" 2>&1; Note ('package: ' + (($nt_said | Out-String).Trim() -replace '\s+', ' ')) } catch { Note "package: $($_.Exception.Message)" }
    if (-not (Get-AppxPackage -Name Workstation.Notes)) {
        $nt_how = 'loose (Developer Mode)'; Note 'signing or registering the signed package did not work here: registering its layout in Developer Mode instead'
        New-Item 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock' -Force | Out-Null; Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock' AllowDevelopmentWithoutDevLicense 1 -Type DWord
        try { Add-AppxPackage -Register "$nt_dir\layout\AppxManifest.xml" -ExternalLocation "$run\app" } catch { Note "loose registration: $($_.Exception.Message)" }
    }
    $nt_p = Get-AppxPackage -Name Workstation.Notes; Check "the sparse package registers with the app folder as its external location ($nt_how)" ([bool]$nt_p)
    if (-not $nt_p) { return }
    $nt_w0 = NtWpn
    $nt_s0 = (& "$run\app\WorkstationNotes.exe" --status | Out-String) | ConvertFrom-Json; Note "helper before consent: identity $($nt_s0.identity), access $($nt_s0.access)"
    $nt_cs = "HKCU:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\userNotificationListener\$($nt_p.PackageFamilyName)"
    New-Item $nt_cs -Force | Out-Null; Set-ItemProperty $nt_cs Value 'Allow' <# granted ahead of time, as if you had said yes to Windows' question #>
    $nt_s = (& "$run\app\WorkstationNotes.exe" --status | Out-String) | ConvertFrom-Json
    Check 'the helper runs with the package identity' ($nt_s.identity -eq $true -and $nt_s.package -like 'Workstation.Notes_*')
    Check 'Windows lets it read notifications (consent granted ahead of time)' ($nt_s.access -eq 'Allowed')
    $nt_st = (& "$run\app\WorkstationNotes.exe" --step list | Out-String) | ConvertFrom-Json; Note "helper, listing with its identity: $($nt_st.result)"
    Start-Sleep 4; Check 'asking with its identity leaves Windows'' notification service running as it was' ((NtWpn) -eq $nt_w0 -and $nt_st.result -match 'listed')
    $script:events.Clear(); $nt_a = Ask @{ do = 'notes.reconnect'; prefer = 'helper' }
    Check 'the core can read through the helper' (WaitFor { (Ask @{ do = 'notes.list' }).data.source -eq 'helper' } 15)
    $nt_t0 = Get-Date; $nt_e = NtSend 'WS sandbox toast 5'
    Check 'a toast arrives through the helper' ([bool]$nt_e); if ($nt_e) { Note ('through the helper it took ' + [int]((Get-Date) - $nt_t0).TotalMilliseconds + ' ms') }
    if ($nt_e) { $nt_a = Ask @{ do = 'notes.dismiss'; note = [long]$nt_e.data.note.id }; Check 'Dismiss through the helper takes it out of Windows'' list' (WaitFor { -not ((NtWindowsIds) -contains [long]$nt_e.data.note.id) } 6) }
    $nt_a = Ask @{ do = 'notes.reconnect' }
    Check 'and on its own the core goes back to reading notifications itself (no package needed)' (WaitFor { (Ask @{ do = 'notes.list' }).data.source -eq 'listener' } 15)
}

# ---- 4. Windows' notification service never crashed during these checks
. NtPart 'the notification service' {
    $nt_crash = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = 7031, 7034; StartTime = $nt_since } -ErrorAction SilentlyContinue | Where-Object { $_.Message -match 'Push Notifications' })
    foreach ($c in $nt_crash) { Note ("notification service: " + ($c.Message -split "`n")[0]) }
    Check 'Windows'' notification service never crashed during the notification checks' ($nt_crash.Count -eq 0)
}
