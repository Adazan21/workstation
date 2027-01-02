# App bars, the work area, tray icon places and full screen, with the real shell core as the desktop. Asks through Windows' own
# SHAppBarMessage and Shell_NotifyIconGetRect, as any app would. Dot-sourced by run.ps1 inside Windows Sandbox (Ask, Check, Note,
# WaitFor). Leaves the desktop as it found it: no bar set, no docked toolbar, no tray icon places, the work area as before.
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Windows.Forms;
public static class AppBarCheck {
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] struct ABD { public int cbSize; public IntPtr hWnd; public uint cb, edge; public RECT rc; public IntPtr lParam; }
    [StructLayout(LayoutKind.Sequential)] struct NII { public int cbSize; public IntPtr hWnd; public uint uID; public Guid guid; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr h; public uint m; public IntPtr w, l; public uint t; public int x, y; }
    [DllImport("shell32")] static extern IntPtr SHAppBarMessage(uint m, ref ABD d);
    [DllImport("shell32")] static extern int Shell_NotifyIconGetRect(ref NII id, out RECT r);
    [DllImport("user32")] static extern bool SystemParametersInfo(uint a, uint b, ref RECT r, uint f);
    [DllImport("user32")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
    [DllImport("user32")] static extern bool PeekMessage(out MSG m, IntPtr h, uint a, uint b, uint remove);
    [DllImport("user32")] static extern bool TranslateMessage(ref MSG m);
    [DllImport("user32")] static extern IntPtr DispatchMessage(ref MSG m);
    [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
    const uint CB = 0x8000 + 43;
    class W : NativeWindow {
        public W() { CreateHandle(new CreateParams { Caption = "WS appbar check", X = -3000, Y = -3000, Width = 10, Height = 10, Style = unchecked((int)0x80000000) }); }
        protected override void WndProc(ref Message m) { if (m.Msg == CB) lock (Seen) Seen.Add(m.WParam.ToInt64() + " " + m.LParam.ToInt64()); base.WndProc(ref m); }
    }
    static W w; static IntPtr old; public static readonly List<string> Seen = new List<string>();
    public static uint Edge; static RECT last;
    public static long Hwnd { get { return w.Handle.ToInt64(); } }
    /// Real screen pixels from here on, as the shell core uses, whatever the scaling.
    public static void Start() { try { old = SetThreadDpiAwarenessContext((IntPtr)(-4)); } catch { } w = new W(); }
    public static void Done() { try { w.DestroyHandle(); } catch { } try { if (old != IntPtr.Zero) SetThreadDpiAwarenessContext(old); } catch { } }
    public static long Ask(uint msg, uint edge, int l, int t, int r, int b, long lParam) {
        var d = new ABD { cbSize = Marshal.SizeOf(typeof(ABD)), hWnd = w.Handle, cb = CB, edge = edge, rc = new RECT { L = l, T = t, R = r, B = b }, lParam = (IntPtr)lParam };
        var x = SHAppBarMessage(msg, ref d).ToInt64(); Edge = d.edge; last = d.rc; return x;
    }
    public static int[] Rc() { return new[] { last.L, last.T, last.R, last.B }; }
    public static int[] Work() { var r = new RECT(); SystemParametersInfo(0x30, 0, ref r, 0); return new[] { r.L, r.T, r.R, r.B }; }
    public static int IconRect(uint id) { var n = new NII { cbSize = Marshal.SizeOf(typeof(NII)), hWnd = w.Handle, uID = id }; var hr = Shell_NotifyIconGetRect(ref n, out last); return hr; }
    public static void Pump(int ms) {
        var end = DateTime.UtcNow.AddMilliseconds(ms); MSG m;
        while (DateTime.UtcNow < end) { while (PeekMessage(out m, IntPtr.Zero, 0, 0, 1)) { TranslateMessage(ref m); DispatchMessage(ref m); } System.Threading.Thread.Sleep(20); }
    }
    /// Waits for a message from the shell to the docked toolbar: "what lParam" (1 0 = things moved, 2 1 / 2 0 = full screen on / off).
    public static bool WaitCallback(long what, long l, int ms) {
        var end = DateTime.UtcNow.AddMilliseconds(ms);
        while (DateTime.UtcNow < end) { Pump(50); lock (Seen) if (Seen.Contains(what + " " + l)) return true; }
        return false;
    }
    public static void Clear() { lock (Seen) Seen.Clear(); }
    /// A maximised window's outline (without its invisible resize border), then closed.
    public static int[] MaxFrame() {
        using (var f = new Form { Text = "WS appbar maximised", WindowState = FormWindowState.Maximized, ShowInTaskbar = false }) {
            f.Show(); Pump(600); RECT r; DwmGetWindowAttribute(f.Handle, 9, out r, Marshal.SizeOf(typeof(RECT))); f.Close(); return new[] { r.L, r.T, r.R, r.B };
        }
    }
    /// A borderless window covering a screen, as a game or a full-screen video would.
    public static Form Full(int l, int t, int r, int b) {
        var f = new Form { Text = "WS appbar full screen", FormBorderStyle = FormBorderStyle.None, StartPosition = FormStartPosition.Manual, TopMost = true, ShowInTaskbar = false, BackColor = System.Drawing.Color.Black };
        f.Show(); f.Bounds = new System.Drawing.Rectangle(l, t, r - l, b - t); Pump(200); return f;
    }
}
"@
function AbSame($x, [int]$l, [int]$t, [int]$r, [int]$b) { [bool]($x -and $x[0] -eq $l -and $x[1] -eq $t -and $x[2] -eq $r -and $x[3] -eq $b) }
function AbText($x) { if ($x) { ($x -join ',') } else { '?' } }
function AbFull($dev) { $x = Ask @{ do = 'appbar.state' }; [bool](@($x.data.screens) | Where-Object { $_.device -eq $dev -and $_.fullscreen }) }

[AppBarCheck]::Start()
$abBefore = [AppBarCheck]::Work()
try {
    $s = Ask @{ do = 'appbar.state' }
    Check 'app bars: the part runs in the real shell and keeps the work area' ($s.ok -and $s.data.test -eq $false -and $s.data.setsWorkArea -eq $true)
    $p = @($s.data.screens) | Where-Object { $_.primary } | Select-Object -First 1
    if (-not $p) { Check 'app bars: the main screen is known' $false; return }
    $m = $p.rect; Note ("app bars: main screen $($p.device) $($m.L),$($m.T),$($m.R),$($m.B) at $($p.dpi) dpi; work area " + (AbText $abBefore))

    # The 3D bar as the taskbar.
    $bar = @{ L = $m.L; T = $m.B - 48; R = $m.R; B = $m.B }
    $a = Ask @{ do = 'bar.set'; screens = @(@{ device = $p.device; edge = 'bottom'; bar = $bar }) }
    Check 'app bars: bar.set is taken' ([bool]$a.ok)
    Check 'app bars: with the 3D bar set, the work area stops above it' (WaitFor { AbSame ([AppBarCheck]::Work()) $m.L $m.T $m.R ($m.B - 48) } 5)
    $f = [AppBarCheck]::MaxFrame(); Note ('app bars: a maximised window: ' + (AbText $f))
    Check 'app bars: a maximised window fills the work area, stopping above the bar' (AbSame $f $m.L $m.T $m.R ($m.B - 48))
    $r = [AppBarCheck]::Ask(5, 0, 0, 0, 0, 0, 0)
    Check 'app bars: SHAppBarMessage finds the taskbar where the 3D bar is, on the bottom edge' ($r -eq 1 -and [AppBarCheck]::Edge -eq 3 -and (AbSame ([AppBarCheck]::Rc()) $bar.L $bar.T $bar.R $bar.B))
    Check 'app bars: the taskbar state is always on top, not hiding' ([AppBarCheck]::Ask(4, 0, 0, 0, 0, 0, 0) -eq 2)

    # A docked toolbar on the left.
    Check 'app bars: a test toolbar docks (ABM_NEW)' ([AppBarCheck]::Ask(0, 0, 0, 0, 0, 0, 0) -eq 1)
    [void][AppBarCheck]::Ask(2, 0, $m.L, $m.T, ($m.L + 120), $m.B, 0)
    Check 'app bars: asking for the left edge, it is told to stop above the bar' (AbSame ([AppBarCheck]::Rc()) $m.L $m.T ($m.L + 120) ($m.B - 48))
    [void][AppBarCheck]::Ask(3, 0, $m.L, $m.T, ($m.L + 120), ($m.B - 48), 0)
    Check 'app bars: docking it shrinks the work area (SPI_GETWORKAREA)' (WaitFor { AbSame ([AppBarCheck]::Work()) ($m.L + 120) $m.T $m.R ($m.B - 48) } 5)
    $s = Ask @{ do = 'appbar.state' }
    Check 'app bars: the toolbar is listed for the screen' ([bool](@($s.data.bars) | Where-Object { $_.hwnd -eq [AppBarCheck]::Hwnd -and $_.edge -eq 'left' -and $_.screen -eq $p.device }))

    # The bar moves: the toolbar is told, and refits.
    [AppBarCheck]::Clear()
    [void](Ask @{ do = 'bar.set'; screens = @(@{ device = $p.device; edge = 'bottom'; bar = @{ L = $m.L; T = $m.B - 60; R = $m.R; B = $m.B } }) })
    Check 'app bars: when the bar moves, the docked toolbar is told (ABN_POSCHANGED)' ([AppBarCheck]::WaitCallback(1, 0, 4000))
    [void][AppBarCheck]::Ask(2, 0, $m.L, $m.T, ($m.L + 120), $m.B, 0); $q = [AppBarCheck]::Rc()
    [void][AppBarCheck]::Ask(3, 0, $q[0], $q[1], $q[2], $q[3], 0)
    Check 'app bars: and the work area follows the bar' (WaitFor { AbSame ([AppBarCheck]::Work()) ($m.L + 120) $m.T $m.R ($m.B - 60) } 5)

    # Where is my tray icon?
    $icon = @{ L = $m.R - 100; T = $m.B - 44; R = $m.R - 76; B = $m.B - 20 }
    [void](Ask @{ do = 'tray.rects'; rects = @{ ('w:' + [AppBarCheck]::Hwnd + ':5') = $icon } })
    $hr = [AppBarCheck]::IconRect(5); Note ('app bars: icon place answer ' + $hr + ' ' + (AbText ([AppBarCheck]::Rc())))
    Check 'app bars: Shell_NotifyIconGetRect finds a tray icon where the screen drew it' ($hr -eq 0 -and (AbSame ([AppBarCheck]::Rc()) $icon.L $icon.T $icon.R $icon.B))
    Check 'app bars: an icon the screen did not draw is not found' ([AppBarCheck]::IconRect(6) -ne 0)

    # Full screen.
    [AppBarCheck]::Clear(); $script:events.Clear()
    $full = [AppBarCheck]::Full($m.L, $m.T, $m.R, $m.B)
    Check 'app bars: a full-screen window is noticed' (WaitFor { AbFull $p.device } 5)
    Check 'app bars: the screen gets a "fullscreen" event for that screen' ([bool](@($script:events) | Where-Object { $_.ev -eq 'fullscreen' -and $_.data.on -and $_.data.device -eq $p.device }))
    Check 'app bars: the docked toolbar is told (ABN_FULLSCREENAPP on)' ([AppBarCheck]::WaitCallback(2, 1, 4000))
    $full.Close(); $full.Dispose()
    Check 'app bars: when it closes, full screen ends' (WaitFor { -not (AbFull $p.device) } 5)
    Check 'app bars: and the toolbar is told (ABN_FULLSCREENAPP off)' ([AppBarCheck]::WaitCallback(2, 0, 4000))

    # Undocking gives the room back.
    Check 'app bars: the test toolbar undocks (ABM_REMOVE)' ([AppBarCheck]::Ask(1, 0, 0, 0, 0, 0, 0) -eq 1)
    Check 'app bars: its room is given back' (WaitFor { AbSame ([AppBarCheck]::Work()) $m.L $m.T $m.R ($m.B - 60) } 5)
}
finally {
    [void][AppBarCheck]::Ask(1, 0, 0, 0, 0, 0, 0)
    [void](Ask @{ do = 'tray.rects'; rects = @{} }); [void](Ask @{ do = 'bar.set'; screens = @() })
    Check 'app bars: the desktop is left as found (the work area as before)' (WaitFor { AbSame ([AppBarCheck]::Work()) $abBefore[0] $abBefore[1] $abBefore[2] $abBefore[3] } 5)
    [AppBarCheck]::Done()
}
