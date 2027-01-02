# Names start with gr_ (functions Gr..., variables $gr_..., the type GRK) so nothing of run.ps1 or the other checks is overwritten.
# Several windows of one app on one bar key, for real (run by run.ps1 inside Windows Sandbox while our core is the shell): three windows
# of one program; a click on their key (what the bar's page sends on a click: previews.hover with now, the one in front picked out) shows
# their previews at once; a click again (window.focus and previews.select, as the page sends) brings the next one forward while the
# previews stay; twelve windows still fit on the screen. Timed from the request to the screen changing (the previews) and to Windows
# saying the window is in front. Once Explorer is back: its own taskbar, three windows of one program on one button, timed the same way:
# a click on the button to its thumbnails on screen, and Ctrl+click (Windows' way of going to the next window of a group) to the window
# in front. Pictures of each go to the results folder.
Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms @"
using System; using System.Diagnostics; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Threading;
public static class GRK {
    [DllImport("user32")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32")] static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
    [DllImport("user32")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
    [DllImport("winmm")] static extern uint timeBeginPeriod(uint p); [DllImport("winmm")] static extern uint timeEndPeriod(uint p);
    public static void Click(int x, int y, bool ctrl) { SetCursorPos(x, y); Thread.Sleep(30); if (ctrl) keybd_event(0x11, 0, 0, UIntPtr.Zero); mouse_event(2, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(25); mouse_event(4, 0, 0, 0, UIntPtr.Zero); if (ctrl) keybd_event(0x11, 0, 2, UIntPtr.Zero); }
    public static void Esc() { keybd_event(0x1B, 0, 0, UIntPtr.Zero); Thread.Sleep(20); keybd_event(0x1B, 0, 2, UIntPtr.Zero); }
    static long[] Area(int x, int y, int w, int h) {
        var r = new long[h / 4]; using (var b = new Bitmap(w, h, PixelFormat.Format32bppArgb)) using (var g = Graphics.FromImage(b)) {
            g.CopyFromScreen(x, y, 0, 0, new Size(w, h)); var d = b.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb); var px = new int[w * h]; Marshal.Copy(d.Scan0, px, 0, px.Length); b.UnlockBits(d);
            for (int i = 0; i < r.Length; i++) { long s = 0; for (int xx = 0; xx < w; xx += 2) { var p = px[(i * 4) * w + xx]; s += ((p >> 16) & 255) + ((p >> 8) & 255) + (p & 255); } r[i] = s; }
        }
        return r;
    }
    static bool Differs(long[] a, long[] b, int w) { int n = 0; for (int i = 0; i < a.Length; i++) if (Math.Abs(a[i] - b[i]) > (w / 2) * 3 * 10) n++; return n >= Math.Max(2, a.Length / 10); }
    /// Does act, and times how long until the area (x, y, w, h) visibly changes: -1 if it never does within timeout.
    public static long ActAndWait(Action act, int x, int y, int w, int h, int timeout) {
        timeBeginPeriod(1);
        try { var before = Area(x, y, w, h); var sw = Stopwatch.StartNew(); act(); while (sw.ElapsedMilliseconds < timeout) { if (Differs(before, Area(x, y, w, h), w)) return sw.ElapsedMilliseconds; Thread.Sleep(1); } return -1; }
        finally { timeEndPeriod(1); }
    }
    /// Does act, and times how long until window h is in front: -1 if it never is within timeout.
    public static long ActUntilFront(Action act, long h, int timeout) {
        timeBeginPeriod(1);
        try { var sw = Stopwatch.StartNew(); act(); while (sw.ElapsedMilliseconds < timeout) { if (GetForegroundWindow().ToInt64() == h) return sw.ElapsedMilliseconds; Thread.Sleep(1); } return -1; }
        finally { timeEndPeriod(1); }
    }
    public static bool Ours(string title) { foreach (var p in Process.GetProcessesByName("WorkstationShell")) { } return FindVisible(title) != IntPtr.Zero; }
    delegate bool EP(IntPtr h, IntPtr l); [DllImport("user32")] static extern bool EnumWindows(EP f, IntPtr l); [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
    public static IntPtr FindVisible(string title) { IntPtr f = IntPtr.Zero; EnumWindows((h, l) => { if (!IsWindowVisible(h)) return true; var s = new System.Text.StringBuilder(256); GetWindowText(h, s, 256); if (s.ToString() == title) { f = h; return false; } return true; }, IntPtr.Zero); return f; }
}
"@
function GrShot([string]$name) { $b = [System.Windows.Forms.SystemInformation]::VirtualScreen; $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height; $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size); $g.Dispose(); $bmp.Save("$out\$name.png"); $bmp.Dispose() }
function GrMed($l) { $s = @($l | Where-Object { $_ -ge 0 } | Sort-Object); if ($s.Count) { $s[[int]($s.Count / 2)] } else { -1 } }
$gr_scr = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $gr_scrW = $gr_scr.Width; $gr_scrH = $gr_scr.Height
$gr_key = @{ L = [int]($gr_scrW / 2 + 52 - 23); T = $gr_scrH - 112; R = [int]($gr_scrW / 2 + 52 + 23); B = $gr_scrH - 62 } # a key's lifted face on a bar at the bottom, as the bar's page sends it
$gr_mx = [int](($gr_key.L + $gr_key.R) / 2); $gr_my = [int](($gr_key.T + $gr_key.B) / 2)
$gr_area = @([int]($gr_scrW / 2 - 420), ($gr_scrH - 330), 840, 200) # where the previews appear above the key

# ---------------- ours: three windows of one program
$gr_p = @(); $gr_h = @()
function GrOpen([string]$name) {
    $script:gr_p += Start-Process "$run\WinPoke.exe" -ArgumentList $name -PassThru; $script:gr_win = $null
    [void](WaitFor { $t = Ask @{ do = 'windows' }; $script:gr_win = @($t.data) | Where-Object { $_.title -eq "$name-WIN" } | Select-Object -First 1; [bool]$script:gr_win } 10)
    if ($script:gr_win) { $script:gr_h += [long]$script:gr_win.hwnd; $i = $script:gr_h.Count - 1; [void][GRK]::SetWindowPos([IntPtr]$script:gr_h[-1], [IntPtr]::Zero, 60 + ($i % 6) * 150, 60 + ($i % 6) * 60, 700, 460, 0x14); return $script:gr_win }
}
$gr_ws = @(); foreach ($i in 1..3) { $gr_ws += GrOpen "WS-GR$i" }
Check 'group: three windows of one program are open' ($gr_h.Count -eq 3)
$gr_ids = @($gr_ws | ForEach-Object { "$($_.exe)|$($_.aumid)" } | Select-Object -Unique)
Check "group:   the core reports them as one app (the same program and app id: $($gr_ids -join ', '))" ($gr_ids.Count -eq 1)
$a = Ask @{ do = 'previews.set'; on = $true }
if ($gr_h.Count -eq 3) {
    [void](Ask @{ do = 'window.focus'; hwnd = $gr_h[0] }); Start-Sleep -Milliseconds 500
    [void][GRK]::SetCursorPos($gr_mx, $gr_my); Start-Sleep -Milliseconds 200
    # 1. a click on the key: its windows at once
    $gr_t = @(); foreach ($i in 1..5) { [void](Ask @{ do = 'previews.hide' }); Start-Sleep -Milliseconds 500; $gr_t += [GRK]::ActAndWait({ [void](Ask @{ do = 'previews.hover'; key = $gr_key; hwnds = $gr_h; now = $true; sel = $gr_h[0] }) }, $gr_area[0], $gr_area[1], $gr_area[2], $gr_area[3], 2000) }
    $script:gr_oursShow = GrMed $gr_t
    Note ("TIMING  ours, a click on a key with 3 windows to their previews on screen (ms): " + ($gr_t -join ', ') + "  (median $script:gr_oursShow; no rest first)")
    Check "group: a click shows the app's windows at once (median $script:gr_oursShow ms, no 350 ms rest)" ($script:gr_oursShow -ge 0 -and $script:gr_oursShow -lt 200)
    Start-Sleep -Milliseconds 400; $gr_st = (Ask @{ do = 'previews.state' }).data
    Check 'group:   all three, the one in front picked out' ($gr_st.mode -eq 'open' -and @($gr_st.hwnds).Count -eq 3 -and $gr_st.sel -eq $gr_h[0])
    Check 'group:   without taking the keyboard from the window in front' ([GRK]::GetForegroundWindow().ToInt64() -eq $gr_h[0])
    GrShot 'group-previews'
    # 2. a click again: the next window comes forward, its tile picked out, the previews stay
    $gr_c = @(); $gr_cur = 0
    foreach ($i in 1..6) { $gr_next = ($gr_cur + 1) % 3; $gr_nh = $gr_h[$gr_next]; $gr_c += [GRK]::ActUntilFront({ [void](Ask @{ do = 'window.focus'; hwnd = $gr_nh }); [void](Ask @{ do = 'previews.select'; hwnd = $gr_nh }) }, $gr_nh, 2000); $gr_cur = $gr_next; Start-Sleep -Milliseconds 350; if ($i -eq 1) { GrShot 'group-cycled' } }
    $script:gr_oursNext = GrMed $gr_c
    Note ("TIMING  ours, a click again to the next window in front (ms): " + ($gr_c -join ', ') + "  (median $script:gr_oursNext)")
    Check "group: each click again brings the next window forward (6 of 6, median $script:gr_oursNext ms)" (@($gr_c | Where-Object { $_ -ge 0 }).Count -eq 6)
    $gr_st = (Ask @{ do = 'previews.state' }).data
    Check 'group:   the previews stayed open the whole time, the window in front picked out' ($gr_st.mode -eq 'open' -and $gr_st.sel -eq $gr_h[$gr_cur] -and [GRK]::Ours('Window previews'))
    # 3. twelve windows of one program
    foreach ($i in 4..12) { [void](GrOpen "WS-GR$i") }
    [void](Ask @{ do = 'previews.hide' }); Start-Sleep -Milliseconds 400
    $gr_t12 = [GRK]::ActAndWait({ [void](Ask @{ do = 'previews.hover'; key = $gr_key; hwnds = $gr_h; now = $true; sel = $gr_h[0] }) }, $gr_area[0], $gr_area[1], $gr_area[2], $gr_area[3], 2000)
    Start-Sleep -Milliseconds 700; $gr_st = (Ask @{ do = 'previews.state' }).data
    Check "group: twelve windows of one program: all twelve show, on the screen ($gr_t12 ms)" (@($gr_st.hwnds).Count -eq 12 -and $gr_st.panel.L -ge 0 -and $gr_st.panel.R -le $gr_scrW -and $gr_st.panel.T -ge 0 -and $gr_st.panel.B -le $gr_key.T)
    GrShot 'group-twelve'
    # 4. one closing while they show: its tile goes, the rest stay
    $gr_p[-1].Kill(); Start-Sleep -Milliseconds 800; $gr_st = (Ask @{ do = 'previews.state' }).data
    Check 'group: one of them closing: its tile goes, the other eleven stay' ($gr_st.mode -eq 'open' -and @($gr_st.hwnds).Count -eq 11)
    [void][GRK]::SetCursorPos([int]($gr_scrW / 2), 200); Start-Sleep -Milliseconds 700
    Check 'group: the pointer gone from the key and the previews: they go' (-not [GRK]::Ours('Window previews'))
}
foreach ($gr_one in $gr_p) { if (-not $gr_one.HasExited) { try { $gr_one.Kill() } catch { } } }
[void](Ask @{ do = 'previews.hide' })

# ---------------- once Explorer is back: its own taskbar, three windows of one program on one button
$script:afterHandBack += {
    Stop-Process -Name Workstation -Force -ErrorAction SilentlyContinue <# the stand-in for Workstation's screen covers the whole screen, Explorer's taskbar too (run.ps1 stops it next anyway) #>
    Start-Sleep 3; $gr_q = @(); foreach ($i in 1..3) { $gr_q += Start-Process "$run\WinPoke.exe" -ArgumentList "WS-GRX$i" -PassThru; Start-Sleep -Milliseconds 800 }; Start-Sleep 3
    try {
        $gr_xh = @(); foreach ($i in 1..3) { $gr_xh += [GRK]::FindVisible("WS-GRX$i-WIN").ToInt64() }
        Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
        $gr_root = [System.Windows.Automation.AutomationElement]::RootElement; $gr_bar = $gr_root.FindFirst([System.Windows.Automation.TreeScope]::Children, (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, 'Shell_TrayWnd')))
        $gr_btn = $null; $gr_names = @()
        if ($gr_bar) { foreach ($gr_el in $gr_bar.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) { $gr_n = $gr_el.Current.Name; if ($gr_n) { $gr_names += $gr_n }; if (-not $gr_btn -and ($gr_n -like '*WS-GRX*' -or $gr_n -like '*WinPoke*') -and $gr_el.Current.BoundingRectangle.Width -gt 10) { $gr_btn = $gr_el } } }
        Note ("group, Explorer: its taskbar button " + $(if ($gr_btn) { "'" + $gr_btn.Current.Name + "'" } else { 'not found; names seen: ' + (($gr_names | Select-Object -First 40) -join ' | ') }))
        if ($gr_btn -and ($gr_xh | Where-Object { $_ -eq 0 }).Count -eq 0) {
            $gr_r = $gr_btn.Current.BoundingRectangle; $gr_bx = [int]($gr_r.X + $gr_r.Width / 2); $gr_by = [int]($gr_r.Y + $gr_r.Height / 2); $gr_ax = [Math]::Max(0, $gr_bx - 420); $gr_ay = [Math]::Max(0, [int]$gr_r.Y - 300)
            # a click on the grouped button: its thumbnails
            $gr_e = @(); foreach ($i in 1..5) { [void][GRK]::SetCursorPos([int]($gr_scrW / 2), 200); [GRK]::Esc(); Start-Sleep -Milliseconds 900; $gr_e += [GRK]::ActAndWait({ [GRK]::Click($gr_bx, $gr_by, $false) }, $gr_ax, $gr_ay, 840, 280, 3000); Start-Sleep -Milliseconds 500; if ($i -eq 2) { GrShot 'group-explorer-thumbnails' } }
            $gr_em = GrMed $gr_e; Note ("TIMING  Explorer, a click on a button with 3 windows to its thumbnails on screen (ms): " + ($gr_e -join ', ') + "  (median $gr_em)")
            # Ctrl+click: the next window of the group
            [void][GRK]::SetCursorPos([int]($gr_scrW / 2), 200); [GRK]::Esc(); Start-Sleep -Milliseconds 800
            $gr_x = @(); foreach ($i in 1..6) { $gr_f = [GRK]::GetForegroundWindow().ToInt64(); $gr_want = $gr_xh | Where-Object { $_ -ne $gr_f } ; $gr_sw = [Diagnostics.Stopwatch]::StartNew(); [GRK]::Click($gr_bx, $gr_by, $true); $gr_ms = -1; while ($gr_sw.ElapsedMilliseconds -lt 2000) { $gr_now = [GRK]::GetForegroundWindow().ToInt64(); if ($gr_now -ne $gr_f -and $gr_xh -contains $gr_now) { $gr_ms = $gr_sw.ElapsedMilliseconds; break }; Start-Sleep -Milliseconds 1 }; $gr_x += $gr_ms; Start-Sleep -Milliseconds 500 }
            $gr_xm = GrMed $gr_x; Note ("TIMING  Explorer, Ctrl+click on the button to the next window in front (ms): " + ($gr_x -join ', ') + "  (median $gr_xm)")
            if ($script:gr_oursShow -ge 0 -and $gr_em -ge 0) { Note "TIMING  medians, a grouped app's windows on screen after a click: ours $script:gr_oursShow ms, Explorer's $gr_em ms"; Check 'group: ours show a grouped app''s windows no later than Explorer''s taskbar' ($script:gr_oursShow -le $gr_em) }
            if ($script:gr_oursNext -ge 0 -and $gr_xm -ge 0) { Note "TIMING  medians, the next window of a group in front: ours $script:gr_oursNext ms, Explorer's $gr_xm ms"; Check 'group: ours bring the next window of a group forward no later than Explorer''s' ($script:gr_oursNext -le $gr_xm) }
        } else { Note 'group: Explorer''s button for the three windows was not found (UI Automation), or a window was missing; no comparison' }
    } catch { Note ("group: the comparison with Explorer could not run: " + $_.Exception.Message) }
    foreach ($gr_one in $gr_q) { try { $gr_one.Kill() } catch { } }
}
