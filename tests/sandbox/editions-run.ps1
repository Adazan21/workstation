# Runs inside Windows Sandbox at sign-in (editions.wsb): the two editions of one product, end to end, for real. The real installer is run
# and Whole desktop chosen on its page; the whole desktop starts; Settings and the tray menu are looked at; an update is put in while the
# whole desktop runs (the shell core waits for the next sign-in, and takes over then, the old one standing by); Settings switches back to
# the normal desktop (the question, "Sign out now?"); the tray's "Use Windows Explorer for now"; an update in the normal desktop; Settings
# replaces it again; and Workstation is removed from inside the whole desktop, with Explorer back. Screenshots of the whole screen at
# each step go to C:\ws\results (sandbox\results-editions on the PC); results.txt there. Nothing here runs outside the Sandbox.
# Windows Sandbox doesn't log back on after a real sign-out, so signing out and in is done as SignOutIn describes.
# The kit (tests\sandbox\prepare-editions.cmd): the built Setup.exe, Node.js, and two updates (0.3.3 and 0.3.4, each with a changed core).
$ErrorActionPreference = 'Continue'
$kit = 'C:\ws\kit'; $out = 'C:\ws\results'; $run = 'C:\ws\run'; $log = "$out\results.txt"
Set-Content $log "started $(Get-Date -Format s)" -Encoding utf8
function Check([string]$name, [bool]$ok) { Add-Content $log ($(if ($ok) { 'pass  ' } else { 'FAIL  ' }) + $name) -Encoding utf8 }
function Note([string]$s) { Add-Content $log ('note  ' + $s) -Encoding utf8 }
function WaitFor([scriptblock]$f, [int]$sec = 15) { $end = (Get-Date).AddSeconds($sec); while ((Get-Date) -lt $end) { if (& $f) { return $true }; Start-Sleep -Milliseconds 300 }; return [bool](& $f) }
if ($env:USERNAME -ne 'WDAGUtilityAccount') { Note 'not in Windows Sandbox: stopping without doing anything'; exit 1 }
New-Item -ItemType Directory -Force $run | Out-Null

Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing @"
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Text; using System.Windows.Forms;
public static class RS {
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] public static extern bool IsWindow(IntPtr h);
    [DllImport("user32")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32")] public static extern bool IsZoomed(IntPtr h);
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32")] public static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern IntPtr WindowFromPoint(POINT p);
    [DllImport("user32")] static extern IntPtr GetAncestor(IntPtr h, uint how);
    [DllImport("user32")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32")] static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
    [DllImport("user32")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32")] public static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32")] static extern bool SystemParametersInfo(uint a, uint b, out RECT r, uint i);
    [DllImport("user32")] static extern int GetSystemMetrics(int i);
    [DllImport("user32")] static extern bool SetProcessDPIAware();
    [DllImport("user32")] static extern int GetWindowRgnBox(IntPtr h, out RECT r);
    static RS() { try { SetProcessDPIAware(); } catch { } }
    public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
    public static string Title(IntPtr h) { var s = new StringBuilder(256); GetWindowText(h, s, 256); return s.ToString(); }
    public static string Cls(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
    public static int[] Rect(IntPtr h) { RECT r; GetWindowRect(h, out r); return new[] { r.L, r.T, r.R, r.B }; }
    public static int[] Work() { RECT r; SystemParametersInfo(0x30, 0, out r, 0); return new[] { r.L, r.T, r.R, r.B }; }
    public static int[] Screen() { return new[] { GetSystemMetrics(0), GetSystemMetrics(1) }; }
    /// the shape a window is clipped to (its region's bounding box), or null with no region
    public static int[] RgnBox(IntPtr h) { RECT r; var k = GetWindowRgnBox(h, out r); return k == 0 ? null : new[] { k, r.L, r.T, r.R, r.B }; }
    /// every top-level window of a process with a title: its handle
    public static long[] Of(int pid, string title) {
        var l = new List<long>(); EnumWindows((h, x) => { if (Pid(h) == pid && (title == null || Title(h) == title)) l.Add(h.ToInt64()); return true; }, IntPtr.Zero); return l.ToArray();
    }
    public static long Find(string title) { long f = 0; EnumWindows((h, x) => { if (Title(h) == title) { f = h.ToInt64(); return false; } return true; }, IntPtr.Zero); return f; }
    /// the top-level window a click at this point would land on (window regions respected)
    public static long At(int x, int y) { return GetAncestor(WindowFromPoint(new POINT { X = x, Y = y }), 2).ToInt64(); }
    public static void Click(int x, int y) { SetCursorPos(x, y); System.Threading.Thread.Sleep(120); mouse_event(2, 0, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(70); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
    public static void Hover(int x, int y) { SetCursorPos(x, y); }
    public static void Keys(byte[] down) { foreach (var k in down) keybd_event(k, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(80); for (int i = down.Length - 1; i >= 0; i--) keybd_event(down[i], 0, 2, UIntPtr.Zero); System.Threading.Thread.Sleep(60); }
    public static void Type(string s) { foreach (var c in s.ToUpperInvariant()) { Keys(new[] { (byte)c }); System.Threading.Thread.Sleep(90); } }
    /// the whole screen as it is shown now (what DWM composes: the page included), saved as PNG
    [DllImport("user32")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32")] static extern bool BitBlt(IntPtr d, int x, int y, int w, int h, IntPtr s, int sx, int sy, int rop);
    public static void Shot(string path) {
        var w = GetSystemMetrics(0); var h = GetSystemMetrics(1);
        using (var b = new Bitmap(w, h, PixelFormat.Format32bppRgb)) using (var g = Graphics.FromImage(b)) {
            var src = GetDC(IntPtr.Zero); var dst = g.GetHdc();
            try { BitBlt(dst, 0, 0, w, h, src, 0, 0, 0x00CC0020 | 0x40000000 /* SRCCOPY | CAPTUREBLT: layered windows too */); } finally { g.ReleaseHdc(dst); ReleaseDC(IntPtr.Zero, src); }
            b.Save(path, ImageFormat.Png);
        }
    }
    /// how much of a picture is not plain black (a page that never drew shows nothing)
    public static double Lit(string path) {
        using (var b = new Bitmap(path)) { int n = 0, lit = 0; for (int y = 0; y < b.Height; y += 7) for (int x = 0; x < b.Width; x += 7) { var c = b.GetPixel(x, y); n++; if (c.R + c.G + c.B > 60) lit++; } return n == 0 ? 0 : (double)lit / n; }
    }
}
"@
$script:shotN = 0
function Shot([string]$name) { $script:shotN++; $f = "$out\{0:D2}-$name.png" -f $script:shotN; try { [RS]::Shot($f); Note "screenshot $(Split-Path $f -Leaf)" } catch { Note "screenshot $name failed: $($_.Exception.Message)" }; return $f }
function Cmdline([int]$id) { (Get-CimInstance Win32_Process -Filter "ProcessId=$id" -ErrorAction SilentlyContinue).CommandLine }
function Desk { Get-Process Workstation -ErrorAction SilentlyContinue | Select-Object -First 1 }
function Cores { @(Get-Process WorkstationShell -ErrorAction SilentlyContinue) }
function ShellValue { (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Winlogon' -Name Shell -ErrorAction SilentlyContinue).Shell }
function ExplorerUp { $t = [ED]::FindWindow('Shell_TrayWnd', [NullString]::Value); if ($t -eq [IntPtr]::Zero) { return $false }; $p = Get-Process -Id ([RS]::Pid($t)) -ErrorAction SilentlyContinue; return $p -and $p.ProcessName -eq 'explorer' }
function Same([string]$a, [string]$b) { if (-not ((Test-Path $a) -and (Test-Path $b))) { return $false }; return (Get-FileHash $a).Hash -eq (Get-FileHash $b).Hash }
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class ED { [DllImport("user32", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t); [DllImport("user32")] public static extern bool SetForegroundWindow(IntPtr h); }
"@
# the shell core's private pipe: one request, its answer
function Pipe([string]$q) {
    try { $c = New-Object IO.Pipes.NamedPipeClientStream('.', 'workstation-shell', [IO.Pipes.PipeDirection]::InOut); $c.Connect(3000); $w = New-Object IO.StreamWriter($c); $r = New-Object IO.StreamReader($c)
        $w.WriteLine($q); $w.Flush(); $t = $r.ReadLineAsync(); if (-not $t.Wait(8000)) { $c.Dispose(); return $null }
        while ($t.Result -and $t.Result.StartsWith('{"ev"')) { $t = $r.ReadLineAsync(); if (-not $t.Wait(8000)) { break } }
        $c.Dispose(); return $t.Result | ConvertFrom-Json } catch { return $null }
}
# Signing out and in, as far as Windows Sandbox allows: it doesn't log back on after a real sign-out (checked: it stays on the sign-in
# screen). So every program of this sign-in that Workstation or Explorer started is ended, the once-per-sign-in marker is cleared, and
# Windows' choice of shell is started as Winlogon does: this account's Shell setting when there is one, else Explorer.
function SignOutIn([string]$why) {
    Note "--- sign out and back in ($why)"
    foreach ($n in 'Workstation', 'WorkstationShell', 'msedgewebview2', 'explorer') { Get-Process $n -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue }
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.ExecutablePath -like "$inst\*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Remove-ItemProperty 'HKCU:\Volatile Environment' -Name WorkstationStartupRan -ErrorAction SilentlyContinue
    Start-Sleep 2; $v = ShellValue
    if ($v -match 'WorkstationShell') { Note "the Shell setting names ${v}: starting it as Winlogon would"; Start-Process ($v.Trim('"')) -WorkingDirectory $app } <# the worst case: the core must not pass its own folder on to Explorer #>
    else {
        Note 'no Shell setting of ours: Explorer, as Windows starts it'; Start-Process "$env:WINDIR\explorer.exe"; [void](WaitFor { ExplorerUp } 30)
        $lnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'Workstation.lnk'
        if (Test-Path $lnk) { if (-not (WaitFor { Desk } 8)) { Note 'Explorer did not run the Startup folder again (a restarted Explorer never does): starting Workstation.lnk as a sign-in would'; Start-Process $lnk } }
    }
}
<# Scripts in Workstation's real pages go through its test hook (--dev, Workstation.cs Dev): data\dev.js is run in the desktop's page (or with
   //bar first, the bar's own page) and its answer comes back in data\dev.out #>
function Dev([string]$js, [int]$sec = 45) {
    $devIn = "$data\dev.js"; $devOut = "$data\dev.out"
    if (Test-Path $devIn) { [void](WaitFor { -not (Test-Path $devIn) } 20) } <# the last request is still waiting to be taken #>
    Remove-Item $devOut -ErrorAction SilentlyContinue; Set-Content $devIn $js -Encoding utf8
    if (-not (WaitFor { Test-Path $devOut } $sec)) { $d = Desk; Note "dev: no answer to $($js.Substring(0, [Math]::Min(60, $js.Length))) (request $(if (Test-Path $devIn) { 'never taken: ' + (Get-Content "$data\dev.wait" -Raw -ErrorAction SilentlyContinue) } else { 'taken' }); screen: $(if ($d) { Cmdline $d.Id } else { 'not running' }))"; return $null }
    Start-Sleep -Milliseconds 300; $t = Get-Content $devOut -Raw -Encoding UTF8
    if ($t -like 'ERR*') { Note "dev error: $($t.Substring(0, [Math]::Min(400, $t.Length)))"; return $null }
    try { return $t | ConvertFrom-Json } catch { return $t }
}
function Bar([string]$js) { return Dev ("//bar`n" + $js) }
<# the screen again with the test hook, as the core would start it (with --shell in the whole-desktop edition). In the whole desktop the core
   starts the screen again by itself a few seconds after it stops, without the hook: so it is stopped and started again until the only copy
   running is the one with --dev (a second copy started meanwhile quits by itself) #>
function DevDesk([bool]$whole) {
    for ($i = 0; $i -lt 6; $i++) {
        $all = @(Get-Process Workstation -ErrorAction SilentlyContinue); if ($all.Count -eq 1 -and (Cmdline $all[0].Id) -match '--dev') { break }
        Get-Process Workstation -ErrorAction SilentlyContinue | Stop-Process -Force; [void](WaitFor { -not (Desk) } 5)
        Start-Process "$app\Workstation.exe" -ArgumentList $(if ($whole) { '--shell', '--dev' } else { , '--dev' }) -WorkingDirectory $app
        Start-Sleep 7
    }
    $d = Desk; Note "screen for the checks: $(if ($d) { Cmdline $d.Id } else { 'not running' })"
    Remove-Item "$data\dev.js", "$data\dev.out" -ErrorAction SilentlyContinue
    $ok = WaitFor { (Dev 'document.readyState === "complete" && !!document.querySelector("#gear")' 30) -eq $true } 90
    if ($whole) { $ok = $ok -and (WaitFor { (Bar 'document.readyState === "complete" && !!document.querySelector("#gear")') -eq $true } 90) }
    Start-Sleep 2; return $ok
}
# Settings on the page that shows it (the bar's own window in the whole-desktop edition, the desktop's page in the Alongside one)
function P([bool]$whole, [string]$js) { if ($whole) { return Bar $js } else { return Dev $js } }
$sysJs = '(() => { const g = document.querySelector("#gear"); if (document.querySelector("#settings").hidden) g.click(); [...document.querySelectorAll("#settings [role=tab]")].find(t => t.textContent === "System")?.click(); return true })()'
$rowsJs = '[...document.querySelectorAll("#settings .pane .set")].map(r => ({ b: r.querySelector("b")?.textContent, small: r.querySelector("small")?.textContent, btns: [...r.querySelectorAll(".btn")].map(b => b.textContent), sw: !!r.querySelector("input[role=switch]") }))'
function Tap([bool]$whole, [string]$sel, [string]$text) { return P $whole ("(() => { const b = [...document.querySelectorAll(" + (ConvertTo-Json $sel) + ")].find(x => x.textContent.trim() === " + (ConvertTo-Json $text) + " && x.offsetParent); if (!b) return false; b.click(); return true })()") }
$dlgJs = '(() => { const d = document.querySelector(".dlg-wrap.on .dlg"); return d ? { title: d.querySelector("h3")?.textContent, btns: [...d.querySelectorAll(".btn")].map(b => b.textContent) } : null })()'
function Row([bool]$whole, [string]$name) { $r = P $whole $rowsJs; return @($r) | Where-Object { $_.b -eq $name } | Select-Object -First 1 }
# the Setup window: a click at a point given in its own 96-dpi units (Setup.cs draws everything in them)
function SetupClick([string]$title, [double]$x, [double]$y) {
    $h = [ED]::FindWindow([NullString]::Value, $title); if ($h -eq [IntPtr]::Zero) { Note "no window '$title'"; return $false }
    $r = [RS]::Rect($h); $s = ($r[2] - $r[0]) / 600.0; [void][ED]::SetForegroundWindow($h); Start-Sleep -Milliseconds 300
    [RS]::Click([int]($r[0] + $x * $s), [int]($r[1] + $y * $s)); Start-Sleep -Milliseconds 700; return $true
}
$inst = Join-Path $env:LOCALAPPDATA 'Programs\Workstation'; $app = "$inst\app"; $data = "$inst\data"; $core = "$app\WorkstationShell.exe"
Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' AutoRestartShell 0 -Type DWord <# the script starts each shell itself, as a sign-in would, so Windows never starts a second one #>

# ===== A. The real installer, choosing the whole desktop (from Explorer, as a person would run it)
Note "Windows $([Environment]::OSVersion.Version); screen $([RS]::Screen() -join 'x')"
New-Item -ItemType Directory -Force "$inst\node", $data, "$run\setup", "$env:USERPROFILE\.local\bin" | Out-Null
Copy-Item "$kit\node\node.exe" "$inst\node\" <# no internet here: Setup finds Node.js where it puts its own copy #>
Copy-Item "$kit\node\node.exe" "$env:USERPROFILE\.local\bin\claude.exe" <# and a stand-in where Claude Code goes, so it isn't fetched #>
Set-Content "$data\prefs.json" '{"v":3,"setupDone":true,"updateCheck":false}' -Encoding ascii
Copy-Item "$kit\Setup.exe" "$run\setup\"
Check 'this account starts with Explorer, no Shell setting' (-not (ShellValue) -and (ExplorerUp))
$sp = Start-Process "$run\setup\Setup.exe" -PassThru
Check 'Setup opens' (WaitFor { [ED]::FindWindow([NullString]::Value, 'Workstation Setup') -ne [IntPtr]::Zero } 30); Start-Sleep 3
[void](SetupClick 'Workstation Setup' 163 479) <# untick Video export: it would be downloaded, and there is no internet here #>
$f = Shot 'setup-main'
[void](SetupClick 'Workstation Setup' 300 558); Start-Sleep 1; $f = Shot 'setup-choice-alongside-default'
[void](SetupClick 'Workstation Setup' 300 458); Start-Sleep 1; $f = Shot 'setup-choice-whole'
Check 'nothing is set before installing' (-not (ShellValue))
[void](SetupClick 'Workstation Setup' 230 570)
Check 'Setup installs, and sets the whole desktop only after installing' (WaitFor { (Test-Path "$inst\setup.txt") -and ((ShellValue) -match 'WorkstationShell') } 180)
Start-Sleep 3; $f = Shot 'setup-done-whole'
Check 'the setting names the installed shell core, which is there' ((ShellValue) -eq "`"$core`"" -and (Test-Path $core) -and (Test-Path "$app\Workstation.exe"))
Check 'only for this account (the PC-wide setting is still Explorer)' ((Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon').Shell -eq 'explorer.exe')
[void](SetupClick 'Workstation Setup' 413 584) <# Later: Workstation runs on top of the normal desktop until the next sign-in #>
Check '"Later" opens Workstation alongside Explorer until the next sign-in' ((WaitFor { Desk } 20) -and (Cmdline (Desk).Id) -notmatch '--shell' -and (ExplorerUp))
Start-Sleep 8; $f = Shot 'later-alongside'

# ===== B. Signed in to the whole desktop
SignOutIn 'the whole desktop starts'
Check 'the shell core started, and no Explorer' ((WaitFor { (Cores).Count -ge 1 } 15) -and -not (Get-Process explorer -ErrorAction SilentlyContinue))
Check 'the core started Workstation as the whole desktop (--shell)' ((WaitFor { $d = Desk; $d -and (Cmdline $d.Id) -match '--shell' } 25))
Start-Sleep 12; $f = Shot 'whole-desktop-started'
Check 'the screen runs with the test hook' (DevDesk $true)
[void](Bar $sysJs); Start-Sleep 2
$r = Row $true 'Go back to the normal Windows desktop'; Note "row: $($r | ConvertTo-Json -Compress)"
Check 'Settings, System: "Go back to the normal Windows desktop"' ($r -and $r.btns -contains 'Go back…')
$sw = Row $true 'Start with Windows'; Check 'Start with Windows is no switch here, and says it always starts' ($sw -and -not $sw.sw -and $sw.small -match 'Always')
$f = Shot 'whole-settings-system'
[void](Bar '(() => { document.querySelector("#settings .btn")?.click(); return true })()') <# closes Settings for the next step #>

# the tray menu, opened as a right-click on Workstation's icon in the bar's tray row would
$tl = Pipe '{"id":1,"do":"tray"}'; $mine = @($tl.data) | Where-Object { $_.tip -eq 'Workstation' } | Select-Object -First 1
Note "tray icons: $(@($tl.data | ForEach-Object { $_.tip }) -join ', ')"
if ($mine) {
    [RS]::Hover([int]([RS]::Screen()[0] / 2), [RS]::Screen()[1] - 140)
    [void](Pipe ('{"id":2,"do":"tray.click","key":' + (ConvertTo-Json $mine.key) + ',"button":"right","x":' + [int]([RS]::Screen()[0] / 2) + ',"y":' + ([RS]::Screen()[1] - 140) + '}'))
    Start-Sleep 2; $f = Shot 'tray-menu-whole'; [RS]::Keys([byte[]](0x1B))
} else { Check 'Workstation''s tray icon reaches the shell core' $false }

# updating in the whole-desktop edition: the updater's own code (app/update.mjs putInPlace) with the release's files
$put = & "$inst\node\node.exe" -e "import('file:///$($app.Replace('\','/'))/update.mjs').then(m => console.log(JSON.stringify(m.putInPlace(process.argv[1], process.argv[2])))).catch(e => console.log(JSON.stringify({ error: e.message })))" "$kit\update1\app" $app | ConvertFrom-Json
Note "update 1: $($put | ConvertTo-Json -Compress)"
Check 'update in the whole desktop: in place, version 0.3.3 for both editions' (-not $put.error -and ((Get-Content "$app\version.json" -Raw) -match '0\.3\.3'))
Check 'the running shell core is left alone; the new one waits for the next sign-in' ($put.signin -and (Same "$app\WorkstationShell.new.exe" "$kit\update1\app\WorkstationShell.exe") -and -not (Same $core "$kit\update1\app\WorkstationShell.exe"))
Check 'Workstation.exe waits beside the running one' (Same "$app\Workstation.new.exe" "$kit\update1\app\Workstation.exe")
[void](Dev '(() => { setTimeout(() => chrome.webview.postMessage("H" + JSON.stringify({ t: "restart" })), 300); return true })()' 10) <# Settings > Restart Workstation #> <# Settings > Restart Workstation #>
Check 'Restart Workstation finishes its part: the new Workstation.exe runs, still the whole desktop' (WaitFor { $d = Desk; $d -and (Cmdline $d.Id) -match '--shell' -and (Same "$app\Workstation.exe" "$kit\update1\app\Workstation.exe") } 40)
SignOutIn 'to finish the update'
Check 'at sign-in the new shell core goes in and takes over' (WaitFor { (Same $core "$kit\update1\app\WorkstationShell.exe") -and ((Get-Content "$data\shell\shell.log" -Raw) -match 'took over; this copy sleeps') } 40)
Check 'the old copy stays asleep beside it, and the new one started the screen' ((Cores).Count -ge 2 -and (WaitFor { $d = Desk; $d -and (Cmdline $d.Id) -match '--shell' } 25))
$h = Pipe '{"id":3,"do":"hello"}'; Check 'the core answering is the new one, healthy and not stepped aside' ($h.ok -and -not $h.data.dormant)
Start-Sleep 8; $f = Shot 'whole-after-update'

# ===== C. Back to the normal desktop through Settings, then "Use Windows Explorer for now" from the tray
Check 'the screen runs with the test hook' (DevDesk $true)
[void](Bar $sysJs); Start-Sleep 1; [void](Tap $true '#settings .set .btn' 'Go back…'); Start-Sleep 1; $f = Shot 'whole-go-back-explanation'
[void](Tap $true '#settings .pane .btns .btn' 'Go back to the normal desktop'); Start-Sleep 1
$dl = Bar $dlgJs; Check 'one question with two answers to tap' ($dl -and $dl.title -eq 'Go back to the normal Windows desktop?' -and $dl.btns.Count -eq 2); $f = Shot 'whole-go-back-question'
[void](Tap $true '.dlg .btn' 'Yes, go back')
Check 'the Shell setting is gone (Explorer from the next sign-in)' (WaitFor { -not (ShellValue) } 20)
[void](WaitFor { $x = Bar $dlgJs; $x -and $x.title -eq 'Sign out now?' } 15); $dl = Bar $dlgJs
Check 'then "Sign out now?" with Yes and Later' ($dl -and $dl.title -eq 'Sign out now?' -and ($dl.btns -join ',') -eq 'Later,Yes, sign out'); $f = Shot 'whole-sign-out-question'
[void](Tap $true '.dlg .btn' 'Later'); Start-Sleep 1
$r = Row $true 'Go back to the normal Windows desktop'; Check 'the row says the normal desktop comes back at the next sign-in' ($r -and $r.small -match 'comes back when you next sign in'); $f = Shot 'whole-go-back-waiting'
Check 'Workstation will still start with Windows, on top of the normal desktop (Startup folder)' (Test-Path (Join-Path ([Environment]::GetFolderPath('Startup')) 'Workstation.lnk'))
[void](Bar '(() => { document.querySelector("#settings .btn")?.click(); return true })()')
$tl = Pipe '{"id":4,"do":"tray"}'; $mine = @($tl.data) | Where-Object { $_.tip -eq 'Workstation' } | Select-Object -First 1
if ($mine) {
    [void](Pipe ('{"id":5,"do":"tray.click","key":' + (ConvertTo-Json $mine.key) + ',"button":"right","x":' + [int]([RS]::Screen()[0] / 2) + ',"y":' + ([RS]::Screen()[1] - 140) + '}')); Start-Sleep 2
    [RS]::Keys([byte[]](0x28)); Start-Sleep -Milliseconds 300; [RS]::Keys([byte[]](0x0D)) <# the first item: Use Windows Explorer for now #>
}
Check 'the tray item asks first, on the bar''s window' (WaitFor { $x = Bar $dlgJs; $x -and $x.title -eq 'Use Windows Explorer for now?' } 10); $f = Shot 'tray-explorer-question'
[void](Tap $true '.dlg .btn' 'Use Explorer for now')
Check 'Explorer comes back now' (WaitFor { ExplorerUp } 30)
$h = Pipe '{"id":6,"do":"hello"}'; Check 'the shell core stepped aside until sign-out' ($h -and $h.data.dormant)
Check 'Workstation carries on, on top of Explorer (started again without --shell)' (WaitFor { $d = Desk; $d -and (Cmdline $d.Id) -notmatch '--shell' } 45)
Start-Sleep 10; $f = Shot 'explorer-for-now'

# ===== D. Signed in to the normal desktop: updating there, and replacing it again through Settings
SignOutIn 'the normal desktop comes back'
Check 'Explorer is the desktop, and no shell core runs' ((WaitFor { ExplorerUp } 20) -and (Cores).Count -eq 0)
Check 'Workstation starts with Windows, on top of it' (WaitFor { $d = Desk; $d -and (Cmdline $d.Id) -notmatch '--shell' } 30)
$put = & "$inst\node\node.exe" -e "import('file:///$($app.Replace('\','/'))/update.mjs').then(m => console.log(JSON.stringify(m.putInPlace(process.argv[1], process.argv[2])))).catch(e => console.log(JSON.stringify({ error: e.message })))" "$kit\update2\app" $app | ConvertFrom-Json
Note "update 2: $($put | ConvertTo-Json -Compress)"
Check 'update in the normal desktop: the shell core (not running) is replaced at once, version 0.3.4' (-not $put.error -and -not $put.signin -and (Same $core "$kit\update2\app\WorkstationShell.exe") -and -not (Test-Path "$app\WorkstationShell.new.exe") -and ((Get-Content "$app\version.json" -Raw) -match '0\.3\.4'))
Check 'the screen runs with the test hook' (DevDesk $false)
[void](Dev $sysJs); Start-Sleep 2
$r = Row $false 'Replace the Windows desktop'; Note "row: $($r | ConvertTo-Json -Compress)"
Check 'Settings, System: "Replace the Windows desktop"' ($r -and $r.btns -contains 'Replace…'); $f = Shot 'alongside-settings-system'
[void](Tap $false '#settings .set .btn' 'Replace…'); Start-Sleep 1; $f = Shot 'alongside-explanation'
[void](Tap $false '#settings .pane .btns .btn' 'Replace the Windows desktop'); Start-Sleep 1; $f = Shot 'alongside-replace-question'
[void](Tap $false '.dlg .btn' 'Yes, replace it')
Check 'the Shell setting names the shell core again' (WaitFor { (ShellValue) -eq "`"$core`"" } 20)
[void](WaitFor { $x = Dev $dlgJs; $x -and $x.title -eq 'Sign out now?' } 15); $f = Shot 'alongside-sign-out-question'
[void](Tap $false '.dlg .btn' 'Later')

# ===== E. Whole desktop again, and Workstation removed from inside it
SignOutIn 'the whole desktop again'
Check 'the whole desktop is back (core, screen with --shell, no Explorer)' ((WaitFor { (Cores).Count -ge 1 } 15) -and (WaitFor { $d = Desk; $d -and (Cmdline $d.Id) -match '--shell' } 25) -and -not (Get-Process explorer -ErrorAction SilentlyContinue))
Start-Sleep 10
Start-Process "$inst\Setup.exe" -ArgumentList '/uninstall'
Check 'the remover opens (from a copy in Temp)' (WaitFor { [ED]::FindWindow([NullString]::Value, 'Remove Workstation') -ne [IntPtr]::Zero } 30); Start-Sleep 3; $f = Shot 'remove-page'
[void](SetupClick 'Remove Workstation' 230 552); Start-Sleep 2; $f = Shot 'removing'
Check 'removing from the whole desktop: the Shell setting goes first' (WaitFor { -not (ShellValue) } 30)
Check 'Explorer is back now' (WaitFor { ExplorerUp } 60)
Check 'Workstation and its shell core are closed, and their files gone' (WaitFor { -not (Desk) -and (Cores).Count -eq 0 -and -not (Test-Path "$app\WorkstationShell.exe") -and -not (Test-Path "$app\Workstation.exe") } 90)
Check 'your data is kept (Keep my data, the default)' (Test-Path "$data\prefs.json")
$removed = WaitFor { -not (ShellValue) -and -not (Test-Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Workstation") } 90
Check 'Removed: the uninstall entry is gone, and the next sign-in is Explorer''s' $removed
Start-Sleep 3; $f = Shot 'removed'
if (-not $removed) {
    Note "left in app: $(@(Get-ChildItem $app -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 15 | ForEach-Object { $_.FullName.Substring($app.Length) }) -join ', ')"
    $holders = @(Get-Process | Where-Object { try { @($_.Modules | Where-Object { $_.FileName -like "$app\*" }).Count -gt 0 } catch { $false } } | ForEach-Object { "$($_.ProcessName) ($($_.Id))" })
    Note "programs with files from app loaded: $($holders -join ', ')"
    Note "programs running from the install folder: $(@(Get-Process | Where-Object { try { $_.Path -like "$inst\*" } catch { $false } } | ForEach-Object { $_.ProcessName }) -join ', ')"
    Note "WebView2 programs still running: $(@(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | ForEach-Object { "$($_.ProcessId) (parent $($_.ParentProcessId)): $($_.CommandLine.Substring(0, [Math]::Min(160, $_.CommandLine.Length)))" }) -join ' | ')"
}
Copy-Item "$env:TEMP\WorkstationSetup.log" "$out\setup.log" -ErrorAction SilentlyContinue
[void](SetupClick 'Remove Workstation' 577 18) <# its close button, on the finished page or the failed one #>
Check 'no Workstation shortcut is left in the Startup folder (it would point at nothing)' (-not (Test-Path (Join-Path ([Environment]::GetFolderPath('Startup')) 'Workstation.lnk')))
Start-Sleep 10; $f = Shot 'explorer-after-removing'
Check 'Explorer''s taskbar is there' (ExplorerUp)
Add-Content $log "finished $(Get-Date -Format s)" -Encoding utf8
Start-Sleep 5; Stop-Computer -Force <# the Sandbox closes itself: its results are on the PC already #>
