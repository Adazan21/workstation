# Runs inside Windows Sandbox at sign-in (shell.wsb). Makes the shell core this account's shell, removes Explorer, and checks the
# real thing end to end: real tray icons, startup apps, the window list, hidden minimised windows, restarts, the escape key and
# the automatic hand-back. Results go to C:\ws\results\results.txt (sandbox\results on the PC). Nothing here runs outside the Sandbox.
$ErrorActionPreference = 'Continue'
$kit = 'C:\ws\kit'; $out = 'C:\ws\results'; $run = 'C:\ws\run'; $log = "$out\results.txt"
Set-Content $log "started $(Get-Date -Format s)" -Encoding utf8
function Check([string]$name, [bool]$ok) { Add-Content $log ($(if ($ok) { 'pass  ' } else { 'FAIL  ' }) + $name) -Encoding utf8 }
function Note([string]$s) { Add-Content $log ('note  ' + $s) -Encoding utf8 }
function WaitFor([scriptblock]$f, [int]$sec = 15) { $end = (Get-Date).AddSeconds($sec); while ((Get-Date) -lt $end) { if (& $f) { return $true }; Start-Sleep -Milliseconds 300 }; return [bool](& $f) }
if ($env:USERNAME -ne 'WDAGUtilityAccount') { Note 'not in Windows Sandbox: stopping without doing anything'; exit 1 }

Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class U {
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
    [DllImport("user32")] public static extern IntPtr GetShellWindow();
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [DllImport("user32")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
    public static string Cls(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
    public static int Left(IntPtr h) { RECT r; GetWindowRect(h, out r); return r.L; }
    [StructLayout(LayoutKind.Sequential)] public struct MM { public int cb, w, h, v, arrange; }
    [DllImport("user32")] static extern bool SystemParametersInfo(uint a, uint b, ref MM m, uint i);
    public static int Arrange() { var m = new MM { cb = 20 }; SystemParametersInfo(0x2B, 20, ref m, 0); return m.arrange; }
    public static void Keys(byte[] down) { foreach (var k in down) keybd_event(k, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(80); for (int i = down.Length - 1; i >= 0; i--) keybd_event(down[i], 0, 2, UIntPtr.Zero); }
}
"@
function TrayOwner { $t = [U]::FindWindow('Shell_TrayWnd', $null); if ($t -eq [IntPtr]::Zero) { return $null }; $p = Get-Process -Id ([U]::Pid($t)) -ErrorAction SilentlyContinue; if ($p) { $p.ProcessName } }
function Core { Get-Process WorkstationShell -ErrorAction SilentlyContinue }

# 1. A copy to run from (the kit folder is read-only), with the stand-in for Workstation's screen.
New-Item -ItemType Directory -Force "$run\app", "$run\data" | Out-Null
Copy-Item "$kit\WorkstationShell.exe" "$run\app\"; Copy-Item "$kit\DeskStandIn.exe" "$run\app\Workstation.exe"; Copy-Item "$kit\TrayApp.exe", "$kit\WinPoke.exe" $run
$core = "$run\app\WorkstationShell.exe"

# 2. Startup entries the shell must handle: one on, one switched off in Task Manager, one RunOnce, one in the Startup folder.
$k = 'HKCU:\Software\Microsoft\Windows\CurrentVersion'
New-Item "$k\RunOnce" -Force | Out-Null; New-Item "$k\Explorer\StartupApproved\Run" -Force | Out-Null
Set-ItemProperty "$k\Run" 'WsTestRun' "C:\Windows\System32\cmd.exe /c echo ran> $out\startup-run.txt"
Set-ItemProperty "$k\Run" 'WsTestOff' "cmd.exe /c echo ran> $out\startup-off.txt"
Set-ItemProperty "$k\Explorer\StartupApproved\Run" 'WsTestOff' ([byte[]](3,0,0,0,0,0,0,0,0,0,0,0)) -Type Binary
Set-ItemProperty "$k\RunOnce" 'WsTestOnce' "cmd.exe /c echo ran> $out\startup-once.txt"
Set-Content "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\wstest.cmd" "@echo ran> $out\startup-folder.txt" -Encoding ascii

# 3. Make it this account's shell, then take Explorer away.
& $core --install | Out-Null; $st = & $core --status | ConvertFrom-Json
Check 'the shell setting points at the shell core' ($st.ours -eq $true)
$p = Start-Process $core -PassThru; [void]$p.WaitForExit(15000); Check 'while Explorer is the desktop, the real core refuses to start' ($p.HasExited -and $p.ExitCode -eq 2)
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
$auto = WaitFor { Core } 12
if ($auto) { Note 'Windows restarted the shell by itself, and started ours: what sign-in does' }
else {
    if (TrayOwner -eq 'explorer') { Note 'Windows brought Explorer back by itself; taking it away again'; Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' AutoRestartShell 0 -Type DWord; Stop-Process -Name explorer -Force; Start-Sleep 2 }
    else { Note 'Windows did not restart a shell by itself; starting ours the way sign-in would' }
    Start-Process $core
}
Check 'the shell core is running' (WaitFor { Core } 10)
Check 'it owns the tray window apps send icons to (Shell_TrayWnd)' (WaitFor { (TrayOwner) -eq 'WorkstationShell' } 10)
$sw = [U]::GetShellWindow(); Check 'Windows names it the desktop (shell window, class Progman)' ($sw -ne [IntPtr]::Zero -and [U]::Cls($sw) -eq 'Progman' -and (Get-Process -Id ([U]::Pid($sw))).ProcessName -eq 'WorkstationShell')
Check 'no Explorer is running' (-not (Get-Process explorer -ErrorAction SilentlyContinue))
Check 'it started Workstation''s screen, marked as the whole desktop (--shell)' (WaitFor { (Test-Path "$out\desk-starts.txt") -and (Get-Content "$out\desk-starts.txt" -Raw) -match '--shell' } 10)

# 4. The pipe.
$pipe = New-Object System.IO.Pipes.NamedPipeClientStream('.', 'workstation-shell', [System.IO.Pipes.PipeDirection]::InOut)
try { $pipe.Connect(8000) } catch { Note "pipe: $($_.Exception.Message)" }
Check 'the private pipe opens' $pipe.IsConnected
$script:wsPipeReader = New-Object System.IO.StreamReader($pipe); $script:wsPipeWriter = New-Object System.IO.StreamWriter($pipe); $script:wsPipeWriter.AutoFlush = $true
$script:events = New-Object System.Collections.ArrayList; $script:id = 0; $script:pending = $null
function Ask($q) {
    $script:id++; $q.id = $script:id; $script:wsPipeWriter.WriteLine(($q | ConvertTo-Json -Compress -Depth 10))
    while ($true) {
        if (-not $script:pending) { $script:pending = $script:wsPipeReader.ReadLineAsync() }
        if (-not $script:pending.Wait(10000)) { return $null }
        $l = $script:pending.Result; $script:pending = $null; if ($l -eq $null) { return $null }
        $o = $l | ConvertFrom-Json; if ($o.id -eq $script:id) { return $o }; [void]$script:events.Add($o)
    }
}
$a = Ask @{ do = 'hello' }; Check 'it answers, and is not in test mode' ($a.ok -and $a.data.test -eq $false)
$a = Ask @{ do = 'quit' }; Check 'the real shell refuses to just quit' ($a.ok -eq $false)

# 5. Startup apps.
Check 'a startup app ran' (WaitFor { Test-Path "$out\startup-run.txt" } 15)
Check 'a RunOnce app ran' (Test-Path "$out\startup-once.txt"); Check 'and its RunOnce entry is gone' ($null -eq (Get-ItemProperty "$k\RunOnce" -Name WsTestOnce -ErrorAction SilentlyContinue))
Check 'a Startup-folder item ran' (WaitFor { Test-Path "$out\startup-folder.txt" } 10)
Check 'an app switched off in Task Manager did not run' (-not (Test-Path "$out\startup-off.txt"))

# 6. A real tray icon, sent by Windows' own Shell_NotifyIcon.
Start-Process "$run\TrayApp.exe"
$icon = $null; [void](WaitFor { $t = Ask @{ do = 'tray' }; $script:icon = @($t.data) | Where-Object { $_.tip -eq 'WS Real Tray' } | Select-Object -First 1; [bool]$script:icon } 10)
Check 'a real app''s tray icon arrives' ([bool]$icon); Check 'with its picture and app name' ($icon -and $icon.png -like 'data:image/png;base64,*' -and $icon.app -eq 'TrayApp')
if ($icon) {
    $a = Ask @{ do = 'tray.click'; key = $icon.key; button = 'left'; x = 10; y = 10 }
    Check 'a left click reaches the app as its own click' (WaitFor { (Test-Path "$out\tray-clicks.txt") -and (Get-Content "$out\tray-clicks.txt" -Raw) -match 'click Left' } 5)
    $a = Ask @{ do = 'tray.click'; key = $icon.key; button = 'right'; x = 10; y = 10 }
    Check 'a right click reaches the app (its menu would open)' (WaitFor { (Get-Content "$out\tray-clicks.txt" -Raw) -match 'click Right' } 5)
    Start-Sleep 2; [void](Ask @{ do = 'hello' }); Check 'its balloon message arrives' ([bool](@($script:events) | Where-Object { $_.ev -eq 'tray.balloon' -and $_.data.title -eq 'WS balloon' }))
    New-Item "$out\tray-exit" -ItemType File | Out-Null
    Check 'when the app removes its icon, it goes' (WaitFor { $t = Ask @{ do = 'tray' }; -not (@($t.data) | Where-Object { $_.tip -eq 'WS Real Tray' }) } 8)
}

# 7. Windows on the taskbar, and minimised windows.
$wp = Start-Process "$run\WinPoke.exe" -ArgumentList 'WS-SB' -PassThru
$win = $null; [void](WaitFor { $t = Ask @{ do = 'windows' }; $script:win = @($t.data) | Where-Object { $_.title -eq 'WS-SB-WIN' } | Select-Object -First 1; [bool]$script:win } 10)
Check 'a new app window is on the list' ([bool]$win)
Check 'its tool window and dialog are not' (-not (@((Ask @{ do = 'windows' }).data) | Where-Object { $_.title -in 'WS-SB-TOOL', 'WS-SB-OWNED' }))
if ($win) {
    [void](Ask @{ do = 'window.minimize'; hwnd = $win.hwnd }); Start-Sleep 1
    Note ('minimised window: iconic=' + [U]::IsIconic([IntPtr][long]$win.hwnd) + ' left=' + [U]::Left([IntPtr][long]$win.hwnd) + ' arrange=' + [U]::Arrange())
    Check 'minimised windows are hidden, not parked at the bottom of the screen' ([U]::IsIconic([IntPtr][long]$win.hwnd) -and [U]::Left([IntPtr][long]$win.hwnd) -le -30000)
    [void](Ask @{ do = 'window.close'; hwnd = $win.hwnd }); Check 'close works' (WaitFor { $wp.HasExited } 5)
}
$cp = Start-Process cmd.exe -ArgumentList '/k', 'title WS-SB-CMD' -PassThru
Check 'an ordinary command window is on the list' (WaitFor { $t = Ask @{ do = 'windows' }; [bool](@($t.data) | Where-Object { $_.title -match 'WS-SB-CMD' }) } 10)
Stop-Process -Id $cp.Id -Force -ErrorAction SilentlyContinue

# 7b. Checks for each shell part (tests\sandbox\checks\*.ps1). They can use Ask, Check, Note and WaitFor, and must leave the
# desktop as they found it. A check can add a script block to $script:afterHandBack: it runs once Explorer is back (step 9).
$script:afterHandBack = @()
foreach ($c in Get-ChildItem "$kit\checks\*.ps1" -ErrorAction SilentlyContinue | Sort-Object Name) {
    Note ('-- ' + $c.BaseName); try { . $c.FullName } catch { Check ("$($c.BaseName) ran to the end: " + $_.Exception.Message) $false }
}

# 8. Workstation's screen comes back if it goes away.
$before = (Get-Content "$out\desk-starts.txt").Count; Stop-Process -Name Workstation -Force
Check 'Workstation''s screen is started again after it stops' (WaitFor { (Get-Content "$out\desk-starts.txt").Count -gt $before } 15)

# 9. The escape key: Ctrl+Shift+Win+E gives Explorer back for this sign-in.
$pipe.Dispose(); [U]::Keys([byte[]](0x11, 0x10, 0x5B, 0x45))
Check 'the escape key gives Explorer the desktop' (WaitFor { (TrayOwner) -eq 'explorer' } 20)
Start-Sleep 5; Check 'and it stays Explorer''s: Windows did not bring the shell back' ((TrayOwner) -eq 'explorer' -and @(Core).Count -le 1)
$pipe = New-Object System.IO.Pipes.NamedPipeClientStream('.', 'workstation-shell', [System.IO.Pipes.PipeDirection]::InOut)
try { $pipe.Connect(5000); $script:wsPipeReader = New-Object System.IO.StreamReader($pipe); $script:wsPipeWriter = New-Object System.IO.StreamWriter($pipe); $script:wsPipeWriter.AutoFlush = $true; $script:pending = $null; $a = Ask @{ do = 'hello' } } catch { $a = $null }
Check 'the shell sleeps beside Explorer, so the screen knows to work alongside it' ($a.data.dormant -eq $true)
$a = Ask @{ do = 'windows' }; Check 'and does nothing else until sign-out' ($a.ok -eq $false); $pipe.Dispose()
Check 'the setting is kept: the next sign-in is the whole desktop again' ((& $core --status | ConvertFrom-Json).ours -eq $true)
foreach ($f in $script:afterHandBack) { try { & $f } catch { Check ("a check after the hand-back ran to the end: " + $_.Exception.Message) $false } }

# 10. Auto-rollback: after 3 failed sign-ins it hands back to Explorer for good, and says why.
Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' AutoRestartShell 0 -Type DWord
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue; Stop-Process -Name Workstation, WorkstationShell -Force -ErrorAction SilentlyContinue; Start-Sleep 2
New-Item -ItemType Directory -Force "$run\data\shell" | Out-Null; Set-Content "$run\data\shell\guard.json" '{"failedStarts":3,"crashes":[],"rolledBack":null}' -Encoding ascii
$p = Start-Process $core -PassThru; [void]$p.WaitForExit(15000); Check 'after 3 failed sign-ins it does not start' ($p.HasExited -and $p.ExitCode -eq 4) <# not -Wait: that also waits for Explorer, which it starts #>
Check 'it gives the desktop back to Explorer' (WaitFor { (TrayOwner) -eq 'explorer' } 20)
$st = & $core --status | ConvertFrom-Json
Check 'the setting is removed, so Explorer stays' ($st.ours -eq $false); Check 'and the reason is written down' ($st.guard.rolledBack -match 'sign-ins failed')

Copy-Item "$run\data\shell\shell.log" "$out\shell.log" -ErrorAction SilentlyContinue
$t = Get-Content $log; Add-Content $log ("done  " + ($t | Where-Object { $_ -like 'pass*' }).Count + " passed, " + ($t | Where-Object { $_ -like 'FAIL*' }).Count + " failed") -Encoding utf8
