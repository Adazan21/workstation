# Names start with sw_ so nothing of run.ps1 is overwritten (it has its own $sw, never assigned here).
# Our own Alt+Tab and Win+Tab, pressed for real (run by run.ps1 inside Windows Sandbox while our core is the shell): three stand-in
# windows, a quick Alt+Tab (straight back, nothing shown), Alt held (the tiles show, Tab steps, letting go switches), Delete
# closes, Win+Tab opens and Esc closes, typing finds a window. Then Windows' own Alt+Tab, timed the same way, for comparison;
# and once Explorer is back (after the hand-back), Explorer's Alt+Tab too. Pictures of each go to the results folder.
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms @"
using System; using System.Collections.Generic; using System.Diagnostics; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public static class SWK {
    [DllImport("user32")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] public static extern bool IsWindow(IntPtr h);
    [DllImport("user32")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    delegate bool EP(IntPtr h, IntPtr l); [DllImport("user32")] static extern bool EnumWindows(EP f, IntPtr l);
    [DllImport("winmm")] static extern uint timeBeginPeriod(uint p); [DllImport("winmm")] static extern uint timeEndPeriod(uint p);
    public static void Down(byte k) { keybd_event(k, 0, 0, UIntPtr.Zero); }
    public static void Up(byte k) { keybd_event(k, 0, 2, UIntPtr.Zero); }
    public static void Tap(byte k) { Down(k); Thread.Sleep(15); Up(k); }
    static string Proc(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); try { return Process.GetProcessById((int)p).ProcessName; } catch { return ""; } }
    static string Cls(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
    static string Title(IntPtr h) { var s = new StringBuilder(256); GetWindowText(h, s, 256); return s.ToString(); }
    /// The switcher window of a kind that is showing now: ours (WorkstationShell's "Window switcher"), Windows' plain one (#32771),
    /// or Explorer's (its Alt+Tab host).
    public static IntPtr Shown(string kind) {
        IntPtr found = IntPtr.Zero;
        EnumWindows((h, l) => {
            if (!IsWindowVisible(h)) return true; var c = Cls(h);
            bool ok = kind == "ours" ? Title(h) == "Window switcher" && Proc(h) == "WorkstationShell"
                    : kind == "classic" ? c == "#32771"
                    : (c == "XamlExplorerHostIslandWindow" || c == "MultitaskingViewFrame" || c == "TaskSwitcherWnd") && Proc(h) == "explorer";
            if (ok) { found = h; return false; } return true;
        }, IntPtr.Zero);
        return found;
    }
    /// Holds Alt, taps Tab, and times how long until a switcher of that kind shows (ms), or -1. Alt stays held.
    public static long HoldAltTab(string kind, int timeout) {
        timeBeginPeriod(1);
        try {
            Down(0x12); Thread.Sleep(40); var sw = Stopwatch.StartNew(); Down(0x09); Thread.Sleep(10); Up(0x09);
            while (sw.ElapsedMilliseconds < timeout) { if (Shown(kind) != IntPtr.Zero) return sw.ElapsedMilliseconds; Thread.Sleep(1); }
            return -1;
        } finally { timeEndPeriod(1); }
    }
    /// Win+Tab, timed the same way.
    public static long WinTab(string kind, int timeout) {
        timeBeginPeriod(1);
        try {
            Down(0x5B); Thread.Sleep(20); var sw = Stopwatch.StartNew(); Down(0x09); Thread.Sleep(10); Up(0x09); Up(0x5B);
            while (sw.ElapsedMilliseconds < timeout) { if (Shown(kind) != IntPtr.Zero) return sw.ElapsedMilliseconds; Thread.Sleep(1); }
            return -1;
        } finally { timeEndPeriod(1); }
    }
    /// Three rows across the middle of the main screen, as numbers: what the eye would see there.
    static long[] Rows() {
        var w = System.Windows.Forms.Screen.PrimaryScreen.Bounds.Width; var h = System.Windows.Forms.Screen.PrimaryScreen.Bounds.Height; int x0 = w / 5, n = w * 3 / 5; var sums = new long[3];
        using (var b = new Bitmap(n, 1, PixelFormat.Format32bppArgb)) using (var g = Graphics.FromImage(b))
            for (int r = 0; r < 3; r++) { g.CopyFromScreen(x0, h / 2 - 60 + r * 60, 0, 0, new Size(n, 1)); var d = b.LockBits(new Rectangle(0, 0, n, 1), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb); var px = new int[n]; Marshal.Copy(d.Scan0, px, 0, n); b.UnlockBits(d); long s = 0; foreach (var p in px) s += ((p >> 16) & 255) + ((p >> 8) & 255) + (p & 255); sums[r] = s; }
        return sums;
    }
    static bool Changed(long[] a, long[] b, int n) { for (int i = 0; i < 3; i++) if (Math.Abs(a[i] - b[i]) > n * 3 * 6) return true; return false; } /* on average more than 6 levels of brightness, across a row */
    /// Holds Alt (or Win, for Win+Tab), taps Tab, and times two things: when Windows says the switcher's window is showing, and
    /// when the middle of the screen really changes (what the eye sees). -1: never, within the time.
    public static long[] Timed(string kind, bool win, int timeout) {
        timeBeginPeriod(1);
        try {
            var n = System.Windows.Forms.Screen.PrimaryScreen.Bounds.Width * 3 / 5; var before = Rows(); long shown = -1, seen = -1;
            Down(win ? (byte)0x5B : (byte)0x12); Thread.Sleep(40); var sw = Stopwatch.StartNew(); Down(0x09); Thread.Sleep(10); Up(0x09); if (win) Up(0x5B);
            while (sw.ElapsedMilliseconds < timeout && (shown < 0 || seen < 0)) { if (shown < 0 && Shown(kind) != IntPtr.Zero) shown = sw.ElapsedMilliseconds; if (seen < 0 && Changed(before, Rows(), n)) seen = sw.ElapsedMilliseconds; Thread.Sleep(1); }
            return new[] { shown, seen };
        } finally { timeEndPeriod(1); }
    }
    /// A quick Alt+Tab, timed to the millisecond: Alt down, Tab tapped, Alt let go "ms" after the Tab went down. Watches for our switcher
    /// being revealed from the Tab until 300 ms after: the ms it was seen at, or -1 (never: nothing flashed up). Ours waits on the screen at
    /// nothing from the Tab, named "Window switcher (ready)"; only once revealed is it "Window switcher".
    public static long QuickTap(int ms) {
        timeBeginPeriod(1);
        try {
            Down(0x12); Thread.Sleep(30); var sw = Stopwatch.StartNew(); Down(0x09); Thread.Sleep(12); Up(0x09); long seen = -1; bool up = false;
            while (sw.ElapsedMilliseconds < 300) { if (!up && sw.ElapsedMilliseconds >= ms) { Up(0x12); up = true; } if (seen < 0 && Shown("ours") != IntPtr.Zero) seen = sw.ElapsedMilliseconds; Thread.Sleep(1); }
            if (!up) Up(0x12); return seen;
        } finally { timeEndPeriod(1); }
    }
    public static bool GoneWithin(string kind, int ms) { var sw = Stopwatch.StartNew(); while (sw.ElapsedMilliseconds < ms) { if (Shown(kind) == IntPtr.Zero) return true; Thread.Sleep(5); } return false; }
}
"@
function sw_Shot([string]$name) {
    try { $b = [System.Windows.Forms.SystemInformation]::VirtualScreen } catch { Add-Type -AssemblyName System.Windows.Forms; $b = [System.Windows.Forms.SystemInformation]::VirtualScreen }
    $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height; $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size); $g.Dispose(); $bmp.Save("$out\switcher-$name.png"); $bmp.Dispose()
}
function sw_Ev([string]$ev) { [void](Ask @{ do = 'hello' }); @($script:events) | Where-Object { $_.ev -eq $ev } }
function sw_Fg([IntPtr]$h, [int]$ms = 2000) { WaitFor { [SWK]::GetForegroundWindow() -eq $h } ([Math]::Max(1, [int]($ms / 1000))) }

$a = Ask @{ do = 'switcher.get' }; Check 'the switcher is there, and the real shell watches the keyboard' ($a.ok -and $a.data.watching -eq $true)
[void](Ask @{ do = 'switcher.set'; altTab = 'ours'; calm = $false })

# three stand-in windows, put on the screen side by side so their live pictures show
$sw_p = @(); $sw_h = @()
foreach ($i in 1..3) {
    $sw_p += Start-Process "$run\WinPoke.exe" -ArgumentList "WS-SW$i" -PassThru; $sw_w = $null
    [void](WaitFor { $t = Ask @{ do = 'windows' }; $script:sw_w = @($t.data) | Where-Object { $_.title -eq "WS-SW$i-WIN" } | Select-Object -First 1; [bool]$script:sw_w } 10)
    if ($sw_w) { $sw_h += [IntPtr][long]$sw_w.hwnd; [void][SWK]::SetWindowPos($sw_h[-1], [IntPtr]::Zero, 60 + ($i - 1) * 300, 80 + ($i - 1) * 90, 560, 380, 0x14) }
}
Check 'three stand-in windows are open' ($sw_h.Count -eq 3)
if ($sw_h.Count -eq 3) {
    foreach ($h in $sw_h) { [void](Ask @{ do = 'window.focus'; hwnd = $h.ToInt64() }); Start-Sleep -Milliseconds 400 }
    Check 'the third is in front, the second was used before it' ((sw_Fg $sw_h[2]))
    $a = Ask @{ do = 'switcher.state' }; Note ('order (newest first): ' + (@($a.data.order) | Select-Object -First 5) -join ', ')

    # 1. a quick Alt+Tab: straight back to the last window, nothing shown
    #    (Alt let go 40 ms after the Tab, then 44 ms: quicker than the wait, 45 ms, SwitchMachine.DELAY; slower taps may show it for a
    #    moment, as Windows' own does on most of them: tests\bench alt-tap)
    $script:events.Clear(); $sw_q1 = [SWK]::QuickTap(40)
    Check 'a quick Alt+Tab goes back to the window used before' (sw_Fg $sw_h[1])
    Check "  without showing the switcher (nothing flashes up: Alt up 40 ms after the Tab, seen $sw_q1)" ($sw_q1 -lt 0 -and -not (sw_Ev 'switcher.shown'))
    Check '  and it was ours, not Windows'' plain one' ([bool](sw_Ev 'switcher.switched'))
    $script:events.Clear(); $sw_q2 = [SWK]::QuickTap(44)
    Check 'again: back to the third (Alt+Tab, Alt+Tab goes back and forth)' (sw_Fg $sw_h[2])
    Check "  and a tap let go 44 ms after the Tab shows nothing either (seen $sw_q2)" ($sw_q2 -lt 0 -and -not (sw_Ev 'switcher.shown'))
    $sw_taps = @(); foreach ($i in 1..6) { $script:events.Clear(); $sw_taps += [SWK]::QuickTap(@(30, 35, 44, 38, 42, 40)[$i - 1]); Start-Sleep -Milliseconds 350; if (sw_Ev 'switcher.shown') { $sw_taps[-1] = [Math]::Max(0, $sw_taps[-1]) } }
    Check "  six more quick taps (30-44 ms) never flash it up (seen: $($sw_taps -join ', '))" (@($sw_taps | Where-Object { $_ -ge 0 }).Count -eq 0)
    [void](sw_Fg $sw_h[2]); if ([SWK]::GetForegroundWindow() -ne $sw_h[2]) { [void](Ask @{ do = 'window.focus'; hwnd = $sw_h[2].ToInt64() }); Start-Sleep -Milliseconds 300 }

    # 2. Alt held: the tiles show, Tab steps, letting go switches
    $script:events.Clear(); $sw_ms = [SWK]::HoldAltTab('ours', 2500)
    Check "holding Alt, the switcher shows (in $sw_ms ms from the Tab, 45 of them waiting on purpose so a quick Alt+Tab shows nothing)" ($sw_ms -ge 0)
    Start-Sleep -Milliseconds 350; sw_Shot 'alt-held'
    $sw_e = sw_Ev 'switcher.shown' | Select-Object -Last 1; if ($sw_e) { Note "switcher.shown: $($sw_e.data.ms) ms after the key, $($sw_e.data.windows) windows, first picture drawn in $([Math]::Round($sw_e.data.frame, 1)) ms" }
    Check '  Windows'' own plain grid did not show as well' ([SWK]::Shown('classic') -eq [IntPtr]::Zero)
    Check '  the window in front still has the keyboard (the switcher never takes it)' ([SWK]::GetForegroundWindow() -eq $sw_h[2])
    [SWK]::Tap(0x09); Start-Sleep -Milliseconds 250; sw_Shot 'alt-step'
    [SWK]::Up(0x12)
    Check 'letting go of Alt switches to the window chosen (Tab twice: the first window)' (sw_Fg $sw_h[0])
    Check '  and the switcher goes away' ([SWK]::GoneWithin('ours', 1500))

    # 3. Esc cancels
    [void][SWK]::HoldAltTab('ours', 2500); Start-Sleep -Milliseconds 200; [SWK]::Tap(0x1B); Start-Sleep -Milliseconds 100; [SWK]::Up(0x12)
    Check 'Esc cancels: the same window stays in front' ((sw_Fg $sw_h[0]) -and [SWK]::GoneWithin('ours', 1500))

    # 4. Delete closes the window chosen
    [void][SWK]::HoldAltTab('ours', 2500); Start-Sleep -Milliseconds 250; [SWK]::Tap(0x2E)
    $sw_closed = WaitFor { @($sw_p | Where-Object { $_.HasExited }).Count -ge 1 } 5
    Check 'Delete closes the window chosen, while the switcher stays open' ($sw_closed -and [SWK]::Shown('ours') -ne [IntPtr]::Zero)
    Start-Sleep -Milliseconds 300; sw_Shot 'alt-after-delete'; [SWK]::Up(0x12); [void][SWK]::GoneWithin('ours', 1500)
    $sw_left = @($sw_h | Where-Object { [SWK]::IsWindow($_) })

    # 5. Win+Tab: stays open, Esc closes; typing finds a window, Enter switches
    $sw_wms = [SWK]::WinTab('ours', 2500)
    Check "Win+Tab opens the overview (in $sw_wms ms)" ($sw_wms -ge 0)
    Start-Sleep -Milliseconds 500; Check '  it stays open after the keys are let go' ([SWK]::Shown('ours') -ne [IntPtr]::Zero); sw_Shot 'overview'
    [SWK]::Tap(0x1B); Check 'Esc closes it' ([SWK]::GoneWithin('ours', 1500))
    if ($sw_left.Count -ge 1) {
        $sw_t = @((Ask @{ do = 'windows' }).data) | Where-Object { $_.hwnd -eq $sw_left[0].ToInt64() } | Select-Object -First 1; $sw_d = ($sw_t.title -replace '\D', '')
        [void][SWK]::WinTab('ours', 2500); Start-Sleep -Milliseconds 300
        foreach ($c in [char[]]("sw$sw_d")) { [SWK]::Tap([byte][char]([string]$c).ToUpper()); Start-Sleep -Milliseconds 40 }
        Start-Sleep -Milliseconds 300; sw_Shot 'overview-search'; [SWK]::Tap(0x0D)
        Check "typing ""sw$sw_d"" in Win+Tab finds that window, and Enter switches to it" ((sw_Fg $sw_left[0]) -and [SWK]::GoneWithin('ours', 1500))
    }

    # 6. timed several times, against Windows' own Alt+Tab without Explorer: [when its window shows, when the screen really changes]
    $sw_ours = @(); foreach ($i in 1..5) { $sw_ours += ,[SWK]::Timed('ours', $false, 2500); Start-Sleep -Milliseconds 300; [SWK]::Up(0x12); [void][SWK]::GoneWithin('ours', 1500); Start-Sleep -Milliseconds 400 }
    [void](Ask @{ do = 'switcher.set'; altTab = 'windows' }); $sw_f0 = [SWK]::GetForegroundWindow()
    $sw_win = @(); foreach ($i in 1..3) { $sw_win += ,[SWK]::Timed('classic', $false, 1500); Start-Sleep -Milliseconds 300; if ($i -eq 1) { sw_Shot 'windows-own' }; [SWK]::Up(0x12); Start-Sleep -Milliseconds 400 }
    Check 'set to Windows'' own, our switcher stays away (Alt+Tab is left to Windows)' ([SWK]::Shown('ours') -eq [IntPtr]::Zero)
    $sw_shownW = @($sw_win | Where-Object { $_[0] -ge 0 -or $_[1] -ge 0 }).Count
    Note ("FINDING  Windows' own Alt+Tab without Explorer: " + $(if ($sw_shownW) { "shows something ($sw_shownW of 3 times)" } else { 'shows nothing at all (no window, nothing changes on screen)' }) + "; the window in front " + $(if ([SWK]::GetForegroundWindow() -ne $sw_f0) { 'changed' } else { 'did not change' }))
    [void](Ask @{ do = 'switcher.set'; altTab = 'ours' })
    $sw_seen = @($sw_ours | ForEach-Object { $_[1] } | Where-Object { $_ -ge 0 } | Sort-Object)
    Note ("TIMING  ours, Alt+Tab held [window shown, screen changed] ms: " + (($sw_ours | ForEach-Object { '[' + ($_ -join ',') + ']' }) -join ' ') + "  |  Windows' own: " + (($sw_win | ForEach-Object { '[' + ($_ -join ',') + ']' }) -join ' '))
    if ($sw_seen.Count) { $script:sw_oursMedian = $sw_seen[[int]($sw_seen.Count / 2)]; Note "TIMING  ours: on screen after $script:sw_oursMedian ms (median; 45 of them on purpose, so a quick Alt+Tab never flashes)" }
    $sw_wt = @(); foreach ($i in 1..3) { $sw_wt += ,[SWK]::Timed('ours', $true, 2500); Start-Sleep -Milliseconds 300; [SWK]::Tap(0x1B); [void][SWK]::GoneWithin('ours', 1500); Start-Sleep -Milliseconds 400 }
    Note ("TIMING  ours, Win+Tab [window shown, screen changed] ms: " + (($sw_wt | ForEach-Object { '[' + ($_ -join ',') + ']' }) -join ' ') + " (Windows without Explorer shows nothing at all)")
}
foreach ($p in $sw_p) { if (-not $p.HasExited) { try { $p.Kill() } catch { } } }

# once Explorer is back (step 9 of run.ps1): Explorer's own Alt+Tab, timed the same way, for comparison
$script:afterHandBack += {
    Start-Sleep 3; $sw_q = @(); foreach ($i in 1..3) { $sw_q += Start-Process "$run\WinPoke.exe" -ArgumentList "WS-SWX$i" -PassThru }; Start-Sleep 3
    $sw_ex = @(); foreach ($i in 1..5) { $sw_ex += ,[SWK]::Timed('explorer', $false, 3000); Start-Sleep -Milliseconds 400; if ($i -eq 2) { sw_Shot 'explorer-own' }; [SWK]::Up(0x12); Start-Sleep -Milliseconds 900 }
    $sw_es = @($sw_ex | ForEach-Object { $_[1] } | Where-Object { $_ -ge 0 } | Sort-Object)
    Note ("TIMING  Explorer's own Alt+Tab (with Explorer) [window shown, screen changed] ms: " + (($sw_ex | ForEach-Object { '[' + ($_ -join ',') + ']' }) -join ' '))
    if ($sw_es.Count -and $script:sw_oursMedian) { $m = $sw_es[[int]($sw_es.Count / 2)]; Note "TIMING  medians on screen: ours $script:sw_oursMedian ms, Explorer's $m ms"; Check 'ours is on screen no later than Explorer''s own Alt+Tab' ($script:sw_oursMedian -le $m) }
    $sw_et = @(); foreach ($i in 1..3) { $sw_et += ,[SWK]::Timed('explorer', $true, 3000); Start-Sleep -Milliseconds 600; [SWK]::Tap(0x1B); Start-Sleep -Milliseconds 900 }
    Note ("TIMING  Explorer's own Win+Tab (Task View) [window shown, screen changed] ms: " + (($sw_et | ForEach-Object { '[' + ($_ -join ',') + ']' }) -join ' '))
    foreach ($p in $sw_q) { try { $p.Kill() } catch { } }
}
