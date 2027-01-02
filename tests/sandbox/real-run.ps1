# Runs inside Windows Sandbox at sign-in (real.wsb): the REAL Workstation screen as the whole desktop, end to end. It installs what Setup
# installs (the app folder and Node.js, from sandbox\kit-real: tests\sandbox\prepare-real.cmd), makes the shell core this account's shell,
# takes Explorer away, lets the core start Workstation.exe --shell, and checks the screen: its engine, the desktop page and the bar's own
# window, open apps and tray icons on the bar, the Win key's launcher, Files, the work area, quick settings, the keyboard given back, and
# the screen coming back after it is killed. Screenshots of the whole screen go to C:\ws\results (sandbox\results-real on the PC) at each
# step, with the page's own pictures beside them. Results: results.txt there. Nothing here runs outside the Sandbox.
# Test hooks: once the core has started the screen as a user's sign-in would, it is started once more by hand with --dev too, so the
# checks can run a script in either page (data\dev.js, Workstation.cs Dev: //bar for the bar's page) and read the bar window's shape.
$ErrorActionPreference = 'Continue'
$kit = 'C:\ws\kit'; $out = 'C:\ws\results'; $run = 'C:\ws\run'; $log = "$out\results.txt"
Set-Content $log "started $(Get-Date -Format s)" -Encoding utf8
function Check([string]$name, [bool]$ok) { Add-Content $log ($(if ($ok) { 'pass  ' } else { 'FAIL  ' }) + $name) -Encoding utf8 }
function Note([string]$s) { Add-Content $log ('note  ' + $s) -Encoding utf8 }
function WaitFor([scriptblock]$f, [int]$sec = 15) { $end = (Get-Date).AddSeconds($sec); while ((Get-Date) -lt $end) { if (& $f) { return $true }; Start-Sleep -Milliseconds 300 }; return [bool](& $f) }
if ($env:USERNAME -ne 'WDAGUtilityAccount') { Note 'not in Windows Sandbox: stopping without doing anything'; exit 1 }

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
    [DllImport("user32")] public static extern IntPtr GetTopWindow(IntPtr h);
    [DllImport("user32")] public static extern IntPtr GetWindow(IntPtr h, uint c);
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
    public static void RClick(int x, int y) { SetCursorPos(x, y); System.Threading.Thread.Sleep(120); mouse_event(8, 0, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(70); mouse_event(16, 0, 0, 0, UIntPtr.Zero); }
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
function Desk { Get-Process Workstation -ErrorAction SilentlyContinue | Select-Object -First 1 }
function Cmdline([int]$id) { (Get-CimInstance Win32_Process -Filter "ProcessId=$id" -ErrorAction SilentlyContinue).CommandLine }
function Engine([int]$parent) { Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'engine\.mjs' -and ($parent -eq 0 -or $_.ParentProcessId -eq $parent) } | Select-Object -First 1 }
function Fg { [RS]::GetForegroundWindow().ToInt64() } <# who has the keyboard: a window handle as a number, as the others here #>

# 0. What this Sandbox has.
$wv = Get-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}' -ErrorAction SilentlyContinue
$wvDir = Get-ChildItem 'C:\Program Files (x86)\Microsoft\EdgeWebView\Application' -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^\d' } | Select-Object -First 1
Note "Windows $([Environment]::OSVersion.Version); screen $([RS]::Screen() -join 'x'); WebView2 runtime $($wv.pv) $($wvDir.Name)"
Check 'the Sandbox has the WebView2 runtime the screen needs' ([bool]$wv.pv -or [bool]$wvDir)

# 1. Install as Setup does: the app folder and Node.js under %LOCALAPPDATA%\Programs\Workstation, data beside them. A person who has been
#    through the first-run setup (prefs.setupDone), with update checks off (no network here).
$inst = Join-Path $env:LOCALAPPDATA 'Programs\Workstation'; $app = "$inst\app"; $data = "$inst\data"
New-Item -ItemType Directory -Force $inst, $data, $run | Out-Null
robocopy "$kit\app" $app /E /NFL /NDL /NJH /NJS /NP | Out-Null; robocopy "$kit\node" "$inst\node" /E /NFL /NDL /NJH /NJS /NP | Out-Null
Set-Content "$data\prefs.json" '{"v":3,"setupDone":true,"updateCheck":false}' -Encoding ascii
Copy-Item "$kit\TrayApp.exe", "$kit\WinPoke.exe" $run
# Two apps pinned on Windows' own taskbar before the desktop first starts (shortcuts in its pins folder): the bar takes them as its own pins
$pinDir = "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"; New-Item -ItemType Directory -Force $pinDir | Out-Null
foreach ($n in 'A', 'B') { New-Item -ItemType Directory -Force "$run\pin$n" | Out-Null; Copy-Item "$kit\WinPoke.exe" "$run\pin$n\Pin$n.exe"; $s = (New-Object -ComObject WScript.Shell).CreateShortcut("$pinDir\WS Pin $n.lnk"); $s.TargetPath = "$run\pin$n\Pin$n.exe"; $s.Arguments = "PIN$n"; $s.WorkingDirectory = "$run\pin$n"; $s.Save(); Start-Sleep -Milliseconds 300 }
Note "Windows' taskbar pins folder here: $((Get-ChildItem $pinDir -Filter *.lnk | ForEach-Object Name) -join ', ')"
Check 'installed: Workstation.exe, the shell core, the engine and Node.js' ((Test-Path "$app\Workstation.exe") -and (Test-Path "$app\WorkstationShell.exe") -and (Test-Path "$app\engine.mjs") -and (Test-Path "$inst\node\node.exe"))
$core = "$app\WorkstationShell.exe"

# 2. Make it this account's shell, then take Explorer away; the core starts the screen as at sign-in.
& $core --install | Out-Null; $st = & $core --status | ConvertFrom-Json
Check 'the shell setting points at the shell core' ($st.ours -eq $true)
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
$auto = WaitFor { Get-Process WorkstationShell -ErrorAction SilentlyContinue } 12
if ($auto) { Note 'Windows restarted the shell by itself, and started ours' }
else {
    if (Get-Process explorer -ErrorAction SilentlyContinue) { Note 'Windows brought Explorer back; taking it away again'; Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' AutoRestartShell 0 -Type DWord; Stop-Process -Name explorer -Force; Start-Sleep 2 }
    else { Note 'Windows did not restart a shell by itself; starting ours the way sign-in would' }
    Start-Process $core
}
Check 'the shell core is running, and no Explorer' ((WaitFor { Get-Process WorkstationShell -ErrorAction SilentlyContinue } 10) -and -not (Get-Process explorer -ErrorAction SilentlyContinue))

# 3. The real screen, as the core started it.
Check 'the core started the real Workstation.exe' (WaitFor { Desk } 20)
$d = Desk; $dl = if ($d) { Cmdline $d.Id } else { '' }; Note "screen: $dl"
Check 'marked as the whole desktop (--shell)' ($dl -match '--shell')
Check 'its engine runs (the installed Node.js, started by the screen)' (WaitFor { $e = Engine $d.Id; $e -and $e.ExecutablePath -like "$inst\node\*" } 30)
Check 'the browser behind the page runs (msedgewebview2)' (WaitFor { Get-Process msedgewebview2 -ErrorAction SilentlyContinue } 30)
$deskWin = $null; $barWin = $null
[void](WaitFor { $script:deskWin = [RS]::Of($d.Id, 'Workstation') | Where-Object { [RS]::IsWindowVisible([IntPtr]$_) } | Select-Object -First 1; $script:barWin = [RS]::Of($d.Id, 'Workstation bar') | Select-Object -First 1; $script:deskWin -and $script:barWin } 30)
Check 'the desktop window is shown, over the whole screen' ($deskWin -and (([RS]::Rect([IntPtr]$deskWin)) -join ',') -eq "0,0,$(([RS]::Screen()) -join ',')")
Check 'the bar has its own window' ([bool]$barWin)
Start-Sleep 12; $f = Shot 'core-started'; $lit = [RS]::Lit($f); Note ("screen drawn: {0:P0} of it not black" -f $lit)
Check 'the screen draws something (not a black or empty screen)' ($lit -gt .05)

# 4. Again with the test hooks (--dev): stopped, and started by hand before the core notices.
Stop-Process -Id $d.Id -Force; [void](WaitFor { -not (Desk) } 5)
$mx = $null; [void](WaitFor { -not [Threading.Mutex]::TryOpenExisting('Local\ClaudeWorkstation', [ref]$mx) } 5)
Start-Process "$app\Workstation.exe" -ArgumentList '--shell', '--dev' -WorkingDirectory $app
[void](WaitFor { $x = Desk; $x -and (Cmdline $x.Id) -match '--dev' } 10); $d = Desk
Check 'the screen runs again with the test hooks' ($d -and (Cmdline $d.Id) -match '--dev')
$devIn = "$data\dev.js"; $devOut = "$data\dev.out"; $devPng = "$data\dev.png"
# runs a script in the desktop's page (or with //bar first, the bar's): its answer as an object, the page's own picture saved as $pic.
# The script runs in the copy of the page you see: a page that reloaded itself (hot.js puts a fresh copy in a frame and the window's own
# page falls asleep) would otherwise answer from the sleeping one (the real-screen proof run: every check after Win+E read it). //top
# first (after //bar) runs it in the window's own page instead.
function Dev([string]$js, [string]$pic = $null, [int]$sec = 25) {
    if ($js -notmatch '^//(barshape|cdp|watch|browser|reels|quit|split|side)') {
        $b = $js.StartsWith("//bar`n"); $body = if ($b) { $js.Substring(6) } else { $js }
        if (-not $body.StartsWith('//top')) { $js = $(if ($b) { "//bar`n" } else { '' }) + '(window.__live || window).eval(' + (ConvertTo-Json $body -Compress) + ')' }
    }
    Remove-Item $devOut, $devPng -ErrorAction SilentlyContinue; Set-Content $devIn $js -Encoding utf8
    if (-not (WaitFor { Test-Path $devOut } $sec)) { Note "dev: no answer to $($js.Substring(0, [Math]::Min(60, $js.Length)))"; return $null }
    Start-Sleep -Milliseconds 200; $t = Get-Content $devOut -Raw
    if ($pic -and (Test-Path $devPng)) { $script:shotN++; Copy-Item $devPng ("$out\{0:D2}-page-$pic.png" -f $script:shotN) }
    if ($t -like 'ERR*') { Note "dev error: $($t.Substring(0, [Math]::Min(400, $t.Length)))"; return $null }
    try { return $t | ConvertFrom-Json } catch { return $t }
}
function Bar([string]$js, [string]$pic = $null) { return Dev ("//bar`n" + $js) $pic }
$barWin = $null; [void](WaitFor { $script:barWin = [RS]::Of($d.Id, 'Workstation bar') | Select-Object -First 1; [bool]$script:barWin } 30)
$deskWin = [RS]::Of($d.Id, 'Workstation') | Where-Object { [RS]::IsWindowVisible([IntPtr]$_) } | Select-Object -First 1
$pg = $null; [void](WaitFor { $script:pg = Dev '(() => ({ state: document.readyState, look: location.pathname, bar3d: !!window.__bar3d, nobar: document.body.classList.contains("nobar"), launcher: !!window.__launcher, files: !!window.__files }))()' 'desk' 10; $script:pg -and $script:pg.nobar } 60)
Note "desktop page: $($pg | ConvertTo-Json -Compress)"
Check 'the desktop page loaded (the look, the 3D bar code, Files, the launcher)' ($pg -and $pg.state -eq 'complete' -and $pg.bar3d -and $pg.files)
Check 'the desktop page knows its bar has a window of its own (nobar)' ($pg -and $pg.nobar)
$bp = $null; [void](WaitFor { $script:bp = Bar '(() => { const a = window.__bar3d?.apps?.(); return { state: document.readyState, barwin: document.body.classList.contains("barwin"), shell: a?.shell, linked: a?.linked, keys: document.querySelectorAll("#shelf3d .k3").length, dpr: devicePixelRatio, w: innerWidth, h: innerHeight } })()' 'bar' ; $script:bp -and $script:bp.linked } 40)
Note "bar page: $($bp | ConvertTo-Json -Compress)"
Check 'the bar''s page loaded, linked to the shell core, with its keys' ($bp -and $bp.barwin -and $bp.linked -and $bp.keys -gt 0)
$dpr = if ($bp -and $bp.dpr) { [double]$bp.dpr } else { 1 }
function Px($v) { return [int][Math]::Round([double]$v * $dpr) }

# what the bar's page went through (focus, panels opening and closing, the host's news), and who had the keyboard: for notes when a step fails
$spyJs = @'
(() => { if (!window.__rs) { window.__rs = []; const t0 = performance.now(), L = s => { if (__rs.length < 200) __rs.push(Math.round(performance.now() - t0) + ' ' + s) };
  addEventListener('blur', e => { if (e.target === window) L('window blur') }, true); addEventListener('focus', e => { if (e.target === window) L('window focus') }, true);
  let was = ''; new MutationObserver(() => { const n = 'launcher=' + (window.__launcher?.open || '-') + ' row=' + (window.__bar3d?.apps?.().open || '-') + ' quick=' + !!window.__quick?.shown; if (n !== was) { was = n; L(n) } }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  window.chrome?.webview?.addEventListener('message', e => { const d = e.data; if (d && (d.ev === 'keys' || d.t === 'shell' || d.t === 'bar.relay' || d.t === 'shell.re' && !/^launcher/.test(d.id))) L('heard ' + JSON.stringify(d).slice(0, 140)) });
  const what = e => { const b = e.target.closest?.('button'); return (b ? (b.dataset.hwnd || b.id || b.className) : e.target.tagName) + ' detail ' + e.detail + ' at ' + Math.round(e.clientX) + ',' + Math.round(e.clientY) };
  for (const t of ['pointerdown', 'click']) addEventListener(t, e => L(t + ' ' + what(e)), true) }
  const out = __rs.slice(); __rs.length = 0; return out })()
'@
# which copy of a page answers: the window's own page asleep (it reloaded itself) and what its frame holds, for notes when a step fails
function Live([string]$what) { $t = Bar "//top`n(() => ({ asleep: !!window.__asleep, hot: document.getElementById('hot')?.src?.replace(/^.*[?]/, '?') ?? null, busy: window.__hot?.busy ?? null, restarts: sessionStorage.restarts ?? null }))()"; $d = Dev "//top`n(() => ({ asleep: !!window.__asleep, hot: document.getElementById('hot')?.src?.replace(/^.*[?]/, '?') ?? null, restarts: sessionStorage.restarts ?? null }))()"; Note ("pages at ${what}: bar " + ($t | ConvertTo-Json -Compress) + ", desktop " + ($d | ConvertTo-Json -Compress)); return $t }
# the windows at the top of the screen, top first: for notes about where a click went
function ZOrder([int]$n = 8) { $l = @(); $h = [RS]::GetTopWindow([IntPtr]::Zero); while ($h -ne [IntPtr]::Zero -and $l.Count -lt $n) { if ([RS]::IsWindowVisible($h)) { $l += "$([RS]::Title($h))/$([RS]::Cls($h))$(if (([RS]::GetWindowLong($h, -20) -band 8) -ne 0) { ' topmost' })" }; $h = [RS]::GetWindow($h, 2) }; return ($l -join ' > ') }
function Spy([string]$what) { $l = Bar $spyJs; if ($l) { Note ("bar page during ${what}: " + (@($l) -join ' | ')) } }
function FgTrail([int]$ms) { $end = (Get-Date).AddMilliseconds($ms); $seq = @(); $last = -1; while ((Get-Date) -lt $end) { $h = Fg; if ($h -ne $last) { $last = $h; $seq += "$([int]((Get-Date) - $script:trail0).TotalMilliseconds) $([RS]::Title([IntPtr]$h))" }; Start-Sleep -Milliseconds 50 }; return ($seq -join ' > ') }

# 5. The bar's window: on top, see-through, shaped.
$bh = [IntPtr]$barWin; $ex = [RS]::GetWindowLong($bh, -20)
Check 'the bar window is always on top, a tool window, with no picture of its own (see-through)' ((($ex -band 0x8) -ne 0) -and (($ex -band 0x80) -ne 0) -and (($ex -band 0x00200000) -ne 0))
Check 'the bar window covers the screen, shown' ([RS]::IsWindowVisible($bh) -and (([RS]::Rect($bh)) -join ',') -eq "0,0,$(([RS]::Screen()) -join ',')")
$shape = $null; [void](WaitFor { $script:shape = Dev '//barshape'; $script:shape -and $script:shape -ne 'no bar' -and "$($script:shape)".Trim() -ne '' } 20)
Note "bar shape: $shape; region box: $(([RS]::RgnBox($bh)) -join ',')"
$rects = @("$shape".Trim() -split ' ' | Where-Object { $_ -match '^-?\d+,-?\d+,-?\d+,-?\d+$' } | ForEach-Object { , ([int[]]($_ -split ',')) })
Check 'it is shaped to what the bar draws: a few rectangles, far less than the screen' ($rects.Count -gt 0 -and (($rects | ForEach-Object { ($_[2] - $_[0]) * ($_[3] - $_[1]) } | Measure-Object -Sum).Sum) -lt ([RS]::Screen()[0] * [RS]::Screen()[1] / 2))
$sw = [RS]::Screen()[0]; $sh = [RS]::Screen()[1]
$inBar = if ($rects.Count) { $r = $rects | Sort-Object { $_[3] } -Descending | Select-Object -First 1; @([int](($r[0] + $r[2]) / 2), [int]($r[3] - 20)) } else { @([int]($sw / 2), $sh - 40) }
$outside = @([int]($sw / 2), [int]($sh / 3))
Check 'a point on the bar lands on the bar window' ([RS]::At($inBar[0], $inBar[1]) -eq $barWin)
Check 'a point away from the bar does not (it lands on the desktop under it)' ([RS]::At($outside[0], $outside[1]) -ne $barWin)

# 6. An app window: its key on the bar; clicks outside the bar's shape reach it. "Open apps full screen" is off for these checks, which place
#    windows by hand (step 10 checks it on).
$fo = Bar '(() => { window.__bar3d.fill(false); return 1 })()'; Start-Sleep -Milliseconds 600
$wp = Start-Process "$run\WinPoke.exe" -ArgumentList 'WS-UNDER' -PassThru; $uw = $null
[void](WaitFor { $script:uw = [RS]::Of($wp.Id, 'WS-UNDER-WIN') | Select-Object -First 1; [bool]$script:uw } 10); $uh = [IntPtr]$uw
# a full-screen app in front (a game, a film): the bar steps aside, as Explorer's taskbar does, and comes back when it is not full screen
[void][RS]::SetWindowPos($uh, [IntPtr]::Zero, 0, 0, $sw, $sh, 0x4); [RS]::Click($outside[0], $outside[1])
Check 'a full-screen app in front: the bar steps aside (its window has no shape)' (WaitFor { "$(Dev '//barshape')".Trim() -eq '' } 10)
$f = Shot 'fullscreen-app'
# one pixel short of the screen: an ordinary big window, under the bar
[void][RS]::SetWindowPos($uh, [IntPtr]::Zero, 0, 0, $sw, $sh - 1, 0x14)
Check 'not full screen: the bar is back' (WaitFor { "$(Dev '//barshape')".Trim() -ne '' } 10); Start-Sleep 1
Check 'with an app under the whole bar, a point away from the bar lands on the app' ([RS]::At($outside[0], $outside[1]) -eq $uw)
$at = [RS]::At($inBar[0], $inBar[1]); if ($at -ne $barWin) { Note "over an app, the point $($inBar -join ',') lands on: $([RS]::Title([IntPtr]$at)) ($([RS]::Cls([IntPtr]$at))); bar shape now $(Dev '//barshape')" }
Check 'and a point on the bar still lands on the bar' ($at -eq $barWin)
[RS]::Click($outside[0], $outside[1]); Start-Sleep -Milliseconds 600
Check 'a real click away from the bar reaches the app (it has the keyboard)' ((Fg) -eq $uw)
$key = $null; [void](WaitFor { $a = Bar "(() => { const b = document.querySelector('#shelf3d .k3.app[data-hwnd=""$uw""]'); const r = b?.getBoundingClientRect(); return { apps: window.__bar3d.apps().apps, key: r ? [r.left, r.top, r.right, r.bottom] : null, on: b?.hasAttribute('data-on') } })()"; $script:key = $a; $a -and $a.key } 15)
Note "app key: $($key | ConvertTo-Json -Compress -Depth 5)"
Check 'the app has its own key on the bar' ($key -and $key.key)
Check 'lit as the app in front' ($key -and $key.on)
$f = Shot 'app-key-on-bar'
# a second app in front, then the first one's key, pressed by the page (as a click on it does)
Copy-Item "$run\WinPoke.exe" "$run\WinPoke2.exe" -Force <# another program: two windows of one program share one key on the bar (a stack), so WS-UNDER would have no key of its own #>
$wp2 = Start-Process "$run\WinPoke2.exe" -ArgumentList 'WS-OTHER' -PassThru; $ow = $null
[void](WaitFor { $script:ow = [RS]::Of($wp2.Id, 'WS-OTHER-WIN') | Select-Object -First 1; [bool]$script:ow } 10); $oh = [IntPtr]$ow
[void][RS]::SetWindowPos($oh, [IntPtr]::Zero, 200, 150, 700, 400, 0x4); [RS]::Click(400, 300); Start-Sleep -Milliseconds 600
Check 'another app is in front now' ((Fg) -eq $ow)
$script:trail0 = Get-Date; [void](Bar "(() => { document.querySelector('#shelf3d .k3.app[data-hwnd=""$uw""]').click(); return 1 })()")
$pk = WaitFor { (Fg) -eq $uw } 5; if (-not $pk) { Note ("first app's key: keyboard " + (FgTrail 800) + "; it is minimised: $([RS]::IsIconic($uh)); its key: " + ((Bar "(() => { const k = document.querySelector('#shelf3d .k3.app[data-hwnd=""$uw""]'); return k ? { cls: k.className, active: k.dataset.active ?? null } : null })()") | ConvertTo-Json -Compress)) }
Check 'pressing the first app''s key (from the page) brings it forward' $pk
[void](Bar "(() => { document.querySelector('#shelf3d .k3.app[data-hwnd=""$ow""]').click(); return 1 })()"); Check 'the other app''s key brings it forward again' (WaitFor { (Fg) -eq $ow } 5) <# a click on the screen would land on the first app, now over everything #>
$key = Bar "(() => { const r = document.querySelector('#shelf3d .k3.app[data-hwnd=""$uw""]')?.getBoundingClientRect(); return { key: r ? [r.left, r.top, r.right, r.bottom] : null } })()" <# again: the second app's key moved it #>
if ($key -and $key.key) { $kx = Px (($key.key[0] + $key.key[2]) / 2); $ky = Px (($key.key[1] + $key.key[3]) / 2)
    Spy 'nothing (start)'
    [RS]::Hover($kx, $ky - 4); Start-Sleep -Milliseconds 900; $f = Shot 'hover-app-key'
    $under = Bar "(() => document.elementsFromPoint($($kx / $dpr), $($ky / $dpr)).slice(0, 5).map(e => e.tagName + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ').join('.') : '') + ' ' + getComputedStyle(e).pointerEvents))()"; Note ('under the pointer on the key: ' + (@($under) -join ' < '))
    $script:trail0 = Get-Date; [RS]::Click($kx, $ky); Note ('keyboard after a real click on the key: ' + (FgTrail 1500)); Spy 'a real click on the key'
    Check 'a real click on its key brings it forward' (WaitFor { (Fg) -eq $uw } 5)
    Start-Sleep -Milliseconds 1200 <# not a double-click: the bar takes one press at a time #>; [RS]::Click($kx, $ky); Check 'a second click on its key minimises it' (WaitFor { [RS]::IsIconic($uh) } 5)
    Start-Sleep -Milliseconds 1200; [RS]::Click($kx, $ky); Check 'and a third brings it back' (WaitFor { -not [RS]::IsIconic($uh) -and (Fg) -eq $uw } 5) }
Stop-Process -Id $wp2.Id -Force -ErrorAction SilentlyContinue
Check 'a closed app''s key leaves the bar' (WaitFor { $x = Bar "(() => ({ n: window.__bar3d.apps().apps.filter(a => a.hwnd == $ow).length }))()"; $x -and $x.n -eq 0 } 8)

# 7. A tray icon on the bar.
Remove-Item "$out\tray-clicks.txt" -ErrorAction SilentlyContinue; $ta = Start-Process "$run\TrayApp.exe" -PassThru
$tr = $null; [void](WaitFor { $script:tr = Bar '(() => { const t = document.getElementById("tray3dkey"), r = t?.getBoundingClientRect(); return { tray: window.__bar3d.apps().tray, key: r && !t.hidden ? [r.left, r.top, r.right, r.bottom] : null } })()'; $script:tr -and @($script:tr.tray).Count -gt 0 -and $script:tr.key } 15)
Note "tray: $($tr | ConvertTo-Json -Compress)"
Check 'a real app''s tray icon arrives on the bar (its tray key shows)' ($tr -and @($tr.tray).Count -gt 0 -and $tr.key)
if ($tr -and $tr.key) {
    Spy 'nothing (start)'; $script:trail0 = Get-Date; [RS]::Click((Px (($tr.key[0] + $tr.key[2]) / 2)), (Px (($tr.key[1] + $tr.key[3]) / 2)))
    $row = $null; [void](WaitFor { $script:row = Bar '(() => { const r = document.getElementById("tray3d"), b = r && !r.hidden ? [...r.querySelectorAll("button")].map(x => { const q = x.getBoundingClientRect(); return { name: x.dataset.name || x.getAttribute("aria-label"), at: [q.left, q.top, q.right, q.bottom] } }) : null; return { open: window.__bar3d.apps().open, icons: b } })()'; $script:row -and $script:row.open -eq 'tray3d' -and @($script:row.icons).Count -gt 0 } 6)
    Spy 'the tray key click'; Note "tray row: $($row | ConvertTo-Json -Compress -Depth 5)"
    Check 'a click on the tray key opens the row of tray icons' ($row -and $row.open -eq 'tray3d')
    $f = Shot 'tray-row'
    $ic = @($row.icons) | Where-Object { $_.name -match 'WS Real Tray' } | Select-Object -First 1
    if ($ic) { [RS]::Click((Px (($ic.at[0] + $ic.at[2]) / 2)), (Px (($ic.at[1] + $ic.at[3]) / 2)))
        Check 'a real click on the icon reaches the app as its own click' (WaitFor { (Test-Path "$out\tray-clicks.txt") -and (Get-Content "$out\tray-clicks.txt" -Raw) -match 'click Left' } 5) }
    else { Check 'the test app''s icon is in the row' $false }
    [RS]::Keys([byte[]](0x1B)); Start-Sleep -Milliseconds 500
}

# 7b. Pinned apps (bar3d.js "pinned apps", BarPins.cs): Windows' taskbar pins became the bar's own; a real click starts one, its key lights
#     once it runs and a second click brings it forward; Unpin from bar takes it off and it stays off.
$pinJs = '(() => { const a = window.__bar3d.apps(); return { pins: a.pins.map(p => { const b = document.querySelector(`#shelf3d .k3.pin3d[data-pin="${CSS.escape(p.key)}"]`), r = b?.getBoundingClientRect(); return { ...p, at: r ? [r.left, r.top, r.right, r.bottom] : null } }) } })()'
$pn = $null; [void](WaitFor { $script:pn = Bar $pinJs; $script:pn -and @($script:pn.pins | Where-Object { $_.name -match '^WS Pin [AB]$' }).Count -ge 2 } 20)
Note "pins: $(@($pn.pins | ForEach-Object { $_.name + '/' + $_.where + '/run ' + $_.run }) -join ', ')"
$pa = @($pn.pins) | Where-Object { $_.name -eq 'WS Pin A' } | Select-Object -First 1; $pb = @($pn.pins) | Where-Object { $_.name -eq 'WS Pin B' } | Select-Object -First 1
Check 'Windows'' taskbar pins are on the bar as its own pinned keys (both test apps, Windows'' order)' ($pa -and $pb -and $pa.where -eq 'bar' -and $pb.where -eq 'bar' -and [array]::IndexOf(@($pn.pins.key), $pa.key) -lt [array]::IndexOf(@($pn.pins.key), $pb.key))
$kept = try { (Get-Content "$data\prefs.json" -Raw | ConvertFrom-Json).barPins } catch { $null }
Check 'they are kept with the settings (prefs.barPins)' (@($kept | Where-Object { $_.name -match '^WS Pin [AB]$' }).Count -eq 2)
$f = Shot 'pins-on-bar'
if ($pa -and $pa.at) {
    $ax = Px (($pa.at[0] + $pa.at[2]) / 2); $ay = Px (($pa.at[1] + $pa.at[3]) / 2) <# the middle of the key #>
    $t0 = Get-Date; [RS]::Click($ax, $ay); $pw = 0
    $started = WaitFor { $script:pw = [RS]::Find('PINA-WIN'); $script:pw -ne 0 } 15; $ms = [int]((Get-Date) - $t0).TotalMilliseconds
    Check 'a real click on a pinned app that is not running starts it' $started; Note "click to the app's window: $ms ms (the click itself takes 190 ms of that)"
    $lit = $null; Check 'its key then shows it running (one key: no extra open-app key)' (WaitFor { $script:lit = Bar $pinJs; $x = @($script:lit.pins) | Where-Object { $_.key -eq $pa.key }; $y = Bar "(() => ({ n: window.__bar3d.apps().apps.filter(a => a.hwnd == $pw && a.where !== 'pin').length }))()"; $x -and $x.run -ge 1 -and $y -and $y.n -eq 0 } 8)
    [RS]::Click(500, 300); [void](WaitFor { (Fg) -eq $uw } 3) <# another app in front: the stand-in showed its window without taking the keyboard, so it stood on top unlit, and a click would put it down, as on Windows' taskbar #>
    Start-Sleep -Milliseconds 800; $t0 = Get-Date; [RS]::Click($ax, $ay)
    Check 'a real click on it again brings its window forward' (WaitFor { (Fg) -eq $pw } 5); Note "click to the app in front: $([int]((Get-Date) - $t0).TotalMilliseconds) ms"
    Check 'and its key is lit as the app in front' (WaitFor { $x = @((Bar $pinJs).pins) | Where-Object { $_.key -eq $pa.key }; $x -and $x.on } 5)
    $f = Shot 'pin-running-lit'
}
if ($pb -and $pb.at) {
    [RS]::Click(500, 300); Start-Sleep -Milliseconds 400 <# away from the bar first #>
    $bx = Px (($pb.at[0] + $pb.at[2]) / 2); $by = Px (($pb.at[1] + $pb.at[3]) / 2); [RS]::RClick($bx, $by); $mn = $null
    [void](WaitFor { $script:mn = Bar '(() => { const m = document.querySelector(".menu3d"); if (!m) return null; return { items: [...m.querySelectorAll(".pick1")].map(b => { const r = b.getBoundingClientRect(); return { t: b.querySelector("b").textContent, at: [r.left, r.top, r.right, r.bottom] } }) } })()'; [bool]$script:mn } 6)
    Note "pin menu: $(@($mn.items | ForEach-Object t) -join ', ')"; $f = Shot 'pin-menu'
    $un = @($mn.items) | Where-Object { $_.t -eq 'Unpin from bar' } | Select-Object -First 1
    Check 'a real right-click on a pinned key opens its menu with Unpin from bar' ([bool]$un)
    if ($un) { [RS]::Click((Px (($un.at[0] + $un.at[2]) / 2)), (Px (($un.at[1] + $un.at[3]) / 2)))
        Check 'Unpin from bar takes its key off the bar' (WaitFor { $x = Bar $pinJs; $x -and -not (@($x.pins) | Where-Object { $_.key -eq $pb.key }) } 6)
        Check 'and it stays off (prefs.barPins)' (WaitFor { $k = try { (Get-Content "$data\prefs.json" -Raw | ConvertFrom-Json).barPins } catch { $null }; $k -and -not (@($k) | Where-Object { $_.name -eq 'WS Pin B' }) } 6) }
    $f = Shot 'pin-unpinned'
}
Get-Process PinA, PinB -ErrorAction SilentlyContinue | Stop-Process -Force
New-Item "$out\tray-exit" -ItemType File -Force | Out-Null

# 8. The Win key: the launcher, in front, with the keyboard; typing a name and Enter starts it (a Start Menu shortcut).
# An app installed while the desktop runs: its Start Menu shortcut, which the shell core's list picks up (Apps.cs). (One made just before
# the core's first look is left out on purpose: it counts as one Windows' own list hides, as Start does.)
$n0 = (Bar '(() => ({ n: window.__launcher?.apps() }))()').n
$wsh = New-Object -ComObject WScript.Shell; $lnk = $wsh.CreateShortcut("$env:APPDATA\Microsoft\Windows\Start Menu\Programs\WS Poke.lnk"); $lnk.TargetPath = "$run\WinPoke.exe"; $lnk.Arguments = 'WS-LNCH'; $lnk.Save()
Check 'an app installed while the desktop runs joins the launcher''s list' (WaitFor { $x = Bar '(() => ({ n: window.__launcher?.apps() }))()'; $x -and $x.n -gt $n0 } 25)
[void][RS]::SetWindowPos($uh, [IntPtr]::Zero, 100, 80, 900, 600, 0x4); [RS]::Click(500, 300); [void](WaitFor { (Fg) -eq $uw } 3)
Spy 'nothing (start)'; $script:trail0 = Get-Date; [RS]::Keys([byte[]](0x5B)); Note ('keyboard after the Win key: ' + (FgTrail 2500)); $ln = $null
[void](WaitFor { $script:ln = Bar '(() => ({ open: window.__launcher?.open, apps: window.__launcher?.apps(), focus: document.activeElement?.tagName + "#" + document.activeElement?.id }))()'; $script:ln -and $script:ln.open } 8)
Note "launcher: $($ln | ConvertTo-Json -Compress)"; Spy 'the Win key'
Check 'the Win key opens the launcher on the bar''s window' ($ln -and $ln.open)
Check 'it lists the apps (the shell core''s Start Menu list)' ($ln -and $ln.apps -gt 0)
Check 'the bar window has the keyboard for it' (WaitFor { (Fg) -eq $barWin } 3)
$dn = Dev '(() => ({ open: window.__launcher?.open }))()'; Check 'and only there: the desktop''s page did not open one of its own' ($dn -and -not $dn.open)
if ($ln -and $ln.open) {
    [RS]::Type('ws poke'); Start-Sleep -Milliseconds 800
    $li = Bar '(() => ({ items: window.__launcher.items().slice(0, 4), text: document.activeElement?.value }))()' 'launcher'
    Note "launcher search: $($li | ConvertTo-Json -Compress -Depth 4)"
    Check 'typing searches: the shortcut is the top match' ($li -and @($li.items).Count -gt 0 -and @($li.items)[0].name -match 'WS Poke')
    $f = Shot 'launcher-search'
    [RS]::Keys([byte[]](0x0D)); $lw = $null
    Check 'Enter starts it (no Explorer needed)' (WaitFor { $script:lw = [RS]::Find('WS-LNCH-WIN'); $script:lw -ne 0 } 15)
    Check 'and the launcher closes' (WaitFor { $x = Bar '(() => ({ open: window.__launcher?.open }))()'; $x -and -not $x.open } 6)
    if ($lw) { Get-Process WinPoke -ErrorAction SilentlyContinue | Where-Object { (Cmdline $_.Id) -match 'WS-LNCH' } | Stop-Process -Force }
} else { [RS]::Keys([byte[]](0x1B)); Note 'the launcher did not open: no typing (it would go to the ask box)' }

# 9. Win+E: Files, never Explorer. Files opens in a window of its own (app windows), in front, with the keyboard.
[RS]::Keys([byte[]](0x5B, 0x45))
$fwOk = WaitFor { [RS]::Title([RS]::GetForegroundWindow()) -match ' - Files$' } 12
$fg = [RS]::GetForegroundWindow(); Note "after Win+E the keyboard is with: $([RS]::Title($fg)) ($([RS]::Cls($fg)))"
Check 'Win+E opens Files in its own window, in front with the keyboard, and no Explorer starts' ($fwOk -and -not (Get-Process explorer -ErrorAction SilentlyContinue))
[void](Live 'Win+E') <# a page that reloads itself here was the real-screen proof run's trouble #>
Start-Sleep 1; $f = Shot 'files-win-e'
$at = [RS]::At(500, 300); Note ('in the middle of the screen a click lands on ' + [RS]::Title([IntPtr]$at))
if ($fwOk) { [RS]::Keys([byte[]](0x11, 0x57)) <# Ctrl+W closes the Files window #> }
Check 'Ctrl+W closes the Files window, and the keyboard goes back to the app' (WaitFor { [RS]::Title([RS]::GetForegroundWindow()) -notmatch ' - Files$' } 8)

# 10. Apps open full screen, with the bar lying over them (it keeps no strip); dialogs and fixed-size windows keep their size; a window you
#     restore stays restored; hiding the bar slides it away and a click where it was reaches the app; the tab brings it back; a full-screen
#     window still makes the bar step aside.
[void](Bar '(() => { window.__bar3d.fill(true); return 1 })()'); Start-Sleep 1
$fp = Start-Process "$run\WinPoke.exe" -ArgumentList 'WS-FULL', 'fill-real' -PassThru; $fw = 0; $fx = 0
[void](WaitFor { $script:fw = [RS]::Find('WS-FULL-WIN'); $script:fx = [RS]::Find('WS-FULL-FIXED'); $script:fw -ne 0 -and $script:fx -ne 0 } 10); $fwh = [IntPtr]$fw; $fxh = [IntPtr]$fx
$fxr0 = [RS]::Rect($fxh); Start-Sleep -Milliseconds 800
Check 'a new app window that opened behind the one in front waits (not pulled over your work)' (-not [RS]::IsZoomed($fwh))
[RS]::Click(900, 600)
Check 'a new normal app window opens maximised once it comes to the front' (WaitFor { [RS]::IsZoomed($fwh) } 5); Start-Sleep -Milliseconds 800
$mr = [RS]::Rect($fwh); $wa = [RS]::Work(); Note "work area $($wa -join ','); maximised $($mr -join ','); screen $sw x $sh"
Check 'it fills the whole screen: the bar keeps no strip (work area = screen)' ($wa[3] -eq $sh -and $mr[1] -le 0 -and $mr[3] -ge $sh)
Check 'the bar lies over it: a point on the bar lands on the bar window' ([RS]::At($inBar[0], $inBar[1]) -eq $barWin)
Check 'a maximised app is not taken for a full-screen game (the bar stays)' ("$(Dev '//barshape')".Trim() -ne '')
Check 'away from the bar a point lands on the app' ([RS]::At($outside[0], $outside[1]) -eq $fw)
$f = Shot 'app-full-screen-under-bar'
[void](Bar "(() => { document.querySelector('#shelf3d .k3.app[data-hwnd=""$fx""]')?.click(); return 1 })()"); [void](WaitFor { (Fg) -eq $fx } 5); Start-Sleep 1
$fxr = [RS]::Rect($fxh); Note "fixed-size window $($fxr0 -join ',') then $($fxr -join ',')"
Check 'a fixed-size window (no sizing border or maximise box) keeps its size when it comes to the front' (-not [RS]::IsZoomed($fxh) -and ($fxr[2] - $fxr[0]) -eq ($fxr0[2] - $fxr0[0]) -and ($fxr[3] - $fxr[1]) -eq ($fxr0[3] - $fxr0[1]))
[void][RS]::ShowWindow($fwh, 9); Start-Sleep -Milliseconds 500
[void](Bar "(() => { document.querySelector('#shelf3d .k3.app[data-hwnd=""$fw""]')?.click(); return 1 })()"); [void](WaitFor { (Fg) -eq $fw } 5); Start-Sleep 1
Check 'restored by you, it stays restored when it comes to the front again (only once)' (-not [RS]::IsZoomed($fwh))
[void][RS]::ShowWindow($fwh, 3); Start-Sleep 1
[void](Live 'the hide key'); Spy 'before the hide key'
$hk = Bar '(() => { const r = document.getElementById("hide3dkey")?.getBoundingClientRect(); return r && r.width ? [r.left, r.top, r.right, r.bottom] : null })()'
# a point on the bar that stays clear of where the tab will be: Tiffany's key, the bar's leftmost (at home the typing bar is put away and
# #ask is an invisible box as wide as the bar, so a point on it was empty screen)
$ab = Bar '(() => { const r = document.getElementById("tiffany3d")?.getBoundingClientRect(); return r && r.width ? [r.left, r.top, r.right, r.bottom] : null })()'
$was = if ($ab) { @((Px (($ab[0] + $ab[2]) / 2)), (Px (($ab[1] + $ab[3]) / 2))) } else { $inBar }
Check 'a point on the bar (Tiffany''s key) lands on the bar window' ($ab -and [RS]::At($was[0], $was[1]) -eq $barWin)
Check 'the bar has its drop-down key to hide it' ([bool]$hk)
if ($hk) {
    $hx = Px (($hk[0] + $hk[2]) / 2); $hy = Px ($hk[3] - 20); $hat = [IntPtr][RS]::At($hx, $hy)
    Note "hide key at $hx,$hy (page $($hk -join ',')): the point lands on '$([RS]::Title($hat))' ($([RS]::Cls($hat))); bar window shape $(([RS]::RgnBox($bh)) -join ','); $(Dev '//barshape'); top of the screen: $(ZOrder)"
    $script:trail0 = Get-Date; [RS]::Click($hx, $hy); Start-Sleep -Milliseconds 150; $f = Shot 'bar-hiding-midway'; Note ('keyboard after the hide click: ' + (FgTrail 1500)); Spy 'the hide click'
    Check 'a real click on it slides the bar away' (WaitFor { $x = Bar '(() => window.__bar3d.hidden())()'; $x -and $x.gone } 5)
    Check 'and the keyboard goes back to the app' (WaitFor { (Fg) -eq $fw } 5)
    $box = [RS]::RgnBox($bh); Note "bar window shape while hidden: $($box -join ','); $(Dev '//barshape')"
    Check 'the bar window is shaped to the slim tab alone' ($box -and ($box[4] - $box[2]) -lt 60 -and ($box[3] - $box[1]) -lt 260)
    Check 'a point where the bar was lands on the app now' ([RS]::At($was[0], $was[1]) -eq $fw)
    [RS]::Click($was[0], $was[1]); Start-Sleep -Milliseconds 500; Check 'and a real click there reaches it' ((Fg) -eq $fw)
    $f = Shot 'bar-hidden-tab'
    $tb = Bar '(() => { const r = document.getElementById("bartab")?.getBoundingClientRect(); return r && r.width ? [r.left, r.top, r.right, r.bottom] : null })()'
    Check 'the tab shows at the bottom in the middle' ($tb -and [Math]::Abs((Px (($tb[0] + $tb[2]) / 2)) - $sw / 2) -lt 4 -and (Px $tb[3]) -ge $sh - 1)
    if ($tb) { [RS]::Click((Px (($tb[0] + $tb[2]) / 2)), (Px ($tb[3] - 6)))
        Check 'a real click on the tab slides the bar back' (WaitFor { $x = Bar '(() => window.__bar3d.hidden())()'; $x -and -not $x.away -and -not $x.moving } 5)
        Check 'and the bar is clickable again where it stands' (WaitFor { [RS]::At($was[0], $was[1]) -eq $barWin } 5); $f = Shot 'bar-back' }
}
[void][RS]::ShowWindow($fwh, 9); Start-Sleep -Milliseconds 400; [void][RS]::SetWindowPos($fwh, [IntPtr]::Zero, 0, 0, $sw, $sh, 0x4); [RS]::Click($outside[0], $outside[1])
Check 'a full-screen window still makes the bar step aside' (WaitFor { "$(Dev '//barshape')".Trim() -eq '' } 10)
[void][RS]::SetWindowPos($fwh, [IntPtr]::Zero, 100, 100, 900, 600, 0x14); Check 'and it comes back after' (WaitFor { "$(Dev '//barshape')".Trim() -ne '' } 10)
Stop-Process -Id $fp.Id -Force -ErrorAction SilentlyContinue

# 11. Quick settings (Win+A), then Escape gives the keyboard back.
[RS]::Click(500, 300); [void](WaitFor { (Fg) -eq $uw } 3); Check 'the app has the keyboard before quick settings' ((Fg) -eq $uw)
Spy 'nothing (start)'; $script:trail0 = Get-Date; [RS]::Keys([byte[]](0x5B, 0x41)); Note ('keyboard after Win+A: ' + (FgTrail 2500)); $qs = $null
[void](WaitFor { $script:qs = Bar '(() => ({ shown: window.__quick?.shown, view: window.__quick?.view }))()'; $script:qs -and $script:qs.shown } 8)
Spy 'Win+A'; Check 'Win+A opens quick settings' ($qs -and $qs.shown)
Start-Sleep 1; $f = Shot 'quick-settings'; [void](Bar '(() => 1)()' 'quick')
Check 'it has the keyboard' ((Fg) -eq $barWin)
[RS]::Keys([byte[]](0x1B))
Check 'Escape closes it' (WaitFor { $x = Bar '(() => ({ shown: window.__quick?.shown }))()'; $x -and -not $x.shown } 5)
Check 'and gives the keyboard back to the app' (WaitFor { (Fg) -eq $uw } 5)
# the bar's Apps key, clicked for real, then Escape
$sk = Bar '(() => { const r = document.getElementById("start3dkey")?.getBoundingClientRect(); return r ? [r.left, r.top, r.right, r.bottom] : null })()'
if ($sk) { [RS]::Click((Px (($sk[0] + $sk[2]) / 2)), (Px (($sk[1] + $sk[3]) / 2)))
    Check 'a real click on the bar''s Apps key opens the launcher' (WaitFor { $x = Bar '(() => ({ open: window.__launcher?.open }))()'; $x -and $x.open } 6)
    [RS]::Keys([byte[]](0x1B)); Check 'Escape closes it and the keyboard goes back to the app' ((WaitFor { $x = Bar '(() => ({ open: window.__launcher?.open }))()'; $x -and -not $x.open } 5) -and (WaitFor { (Fg) -eq $uw } 5)) }
$f = Shot 'after-escape'
Stop-Process -Id $wp.Id -Force -ErrorAction SilentlyContinue
Check 'closed apps leave the bar' (WaitFor { $x = Bar '(() => ({ n: window.__bar3d.apps().apps.filter(a => /WS-/.test(a.name || "")).length }))()'; $x -and $x.n -eq 0 } 8)

# 11b. Checks of other parts (tests\sandbox\real-checks\*.ps1), dot-sourced here: they can use Dev, Bar, Shot, Check, Note, WaitFor and [RS].
foreach ($c in Get-ChildItem "$kit\real-checks\*.ps1" -ErrorAction SilentlyContinue | Sort-Object Name) { try { . $c.FullName } catch { Check ("$($c.BaseName) ran to the end: " + $_.Exception.Message) $false } }

[void](Live 'the end of the checks'); $lv = Bar "//top`n(() => !!window.__asleep)()"; $dv = Dev "//top`n(() => !!window.__asleep)()"
Check 'neither of the screen''s pages reloaded itself during the checks (no sleeping copy)' ($lv -eq $false -and $dv -eq $false)

# 12. The screen comes back if it is killed (started by the core again, as at sign-in: no test hooks).
$old = (Desk).Id; Stop-Process -Id $old -Force
Check 'the core starts the screen again after it is killed' (WaitFor { $x = Desk; $x -and $x.Id -ne $old } 20)
$d = Desk; Check 'again as the whole desktop' ($d -and (Cmdline $d.Id) -match '--shell')
Check 'with its engine' (WaitFor { Engine $d.Id } 30)
Check 'and its bar window' (WaitFor { [RS]::Of($d.Id, 'Workstation bar').Count -gt 0 } 30)
function Engines { @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'engine\.mjs' }).Count }
Check 'the killed screen''s engine went with it (one engine)' (WaitFor { (Engines) -eq 1 } 15); Note "engines running now: $(Engines)"
Start-Sleep 15; $f = Shot 'after-restart'; Check 'the restarted screen draws' ([RS]::Lit($f) -gt .05)

Copy-Item "$data\shell\shell.log", "$data\engine.log", "$data\screen.log" $out -ErrorAction SilentlyContinue
$t = Get-Content $log; Add-Content $log ("done  " + ($t | Where-Object { $_ -like 'pass*' }).Count + " passed, " + ($t | Where-Object { $_ -like 'FAIL*' }).Count + " failed") -Encoding utf8
