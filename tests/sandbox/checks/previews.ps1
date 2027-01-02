# Names start with pv_ so nothing of run.ps1 is overwritten.
# Window previews on the bar and the Game Bar, for real (run by run.ps1 inside Windows Sandbox while our core is the shell).
#   Previews: three stand-in windows; the pointer is put on a key's place (SetCursorPos) and the core told, as the bar's page does;
#   the previews show after the rest, swap at once to another key, peek at a window under the pointer, bring a window forward on a
#   click, close one with its ×, and go when the pointer leaves. Timed against Explorer's own taskbar thumbnails after the hand-back.
#   Game Bar: Win+G over a full-screen stand-in game (it animates, so frames can be counted): the overlay shows and takes the keyboard,
#   a screenshot of the game (without the overlay in it), a clip (Win+Alt+R twice), Esc gives the game the keyboard back, and nothing of
#   it is left running once closed. Pictures of each go to the results folder.
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms @"
using System; using System.Diagnostics; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public static class PVK {
    [DllImport("user32")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32")] static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
    [DllImport("user32")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] public static extern bool IsWindow(IntPtr h);
    [DllImport("user32")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
    [DllImport("user32")] public static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    delegate bool EP(IntPtr h, IntPtr l); [DllImport("user32")] static extern bool EnumWindows(EP f, IntPtr l);
    [DllImport("winmm")] static extern uint timeBeginPeriod(uint p); [DllImport("winmm")] static extern uint timeEndPeriod(uint p);
    public static void Click(int x, int y) { SetCursorPos(x, y); Thread.Sleep(40); mouse_event(2, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(30); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
    public static void Down(byte k) { keybd_event(k, 0, 0, UIntPtr.Zero); }
    public static void Up(byte k) { keybd_event(k, 0, 2, UIntPtr.Zero); }
    public static void Combo(params byte[] k) { foreach (var x in k) { Down(x); Thread.Sleep(20); } Thread.Sleep(30); for (int i = k.Length - 1; i >= 0; i--) { Up(k[i]); Thread.Sleep(10); } }
    static string Proc(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); try { return Process.GetProcessById((int)p).ProcessName; } catch { return ""; } }
    public static string Title(IntPtr h) { var s = new StringBuilder(256); GetWindowText(h, s, 256); return s.ToString(); }
    /// A window of ours with that title that is showing now ("Window previews", "Window peek", "Game Bar"), or zero.
    public static IntPtr Ours(string title) { IntPtr f = IntPtr.Zero; EnumWindows((h, l) => { if (IsWindowVisible(h) && Title(h) == title && Proc(h) == "WorkstationShell") { f = h; return false; } return true; }, IntPtr.Zero); return f; }
    /// A rectangle of the screen as numbers (the sum of each row), to see when what is there changes.
    public static long[] Area(int x, int y, int w, int h) {
        var r = new long[h / 4]; using (var b = new Bitmap(w, h, PixelFormat.Format32bppArgb)) using (var g = Graphics.FromImage(b)) {
            g.CopyFromScreen(x, y, 0, 0, new Size(w, h)); var d = b.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb); var px = new int[w * h]; Marshal.Copy(d.Scan0, px, 0, px.Length); b.UnlockBits(d);
            for (int i = 0; i < r.Length; i++) { long s = 0; for (int xx = 0; xx < w; xx += 2) { var p = px[(i * 4) * w + xx]; s += ((p >> 16) & 255) + ((p >> 8) & 255) + (p & 255); } r[i] = s; }
        }
        return r;
    }
    static bool Differs(long[] a, long[] b, int w) { int n = 0; for (int i = 0; i < a.Length; i++) if (Math.Abs(a[i] - b[i]) > (w / 2) * 3 * 10) n++; return n >= Math.Max(2, a.Length / 10); }
    /// Puts the pointer at (px, py), runs nothing else, and times how long until the area (x, y, w, h) visibly changes: -1 if it never does.
    public static long PointAndWait(int px, int py, int x, int y, int w, int h, int timeout, Action after) {
        timeBeginPeriod(1);
        try { var before = Area(x, y, w, h); var sw = Stopwatch.StartNew(); SetCursorPos(px, py); if (after != null) after(); while (sw.ElapsedMilliseconds < timeout) { if (Differs(before, Area(x, y, w, h), w)) return sw.ElapsedMilliseconds; Thread.Sleep(2); } return -1; }
        finally { timeEndPeriod(1); }
    }
    /// Keys pressed (as Combo), timed to when our window with that title is showing (ms), or -1. The Game Bar's overlay is left out of every
    /// capture (so it is never in a picture of the game), screen grabs included: whether it is showing is asked of Windows instead.
    public static long KeysShown(string title, int ms, params byte[] k) { timeBeginPeriod(1); try { var sw = Stopwatch.StartNew(); foreach (var x in k) { Down(x); Thread.Sleep(20); } long seen = -1; Thread.Sleep(30); for (int i = k.Length - 1; i >= 0; i--) { Up(k[i]); Thread.Sleep(10); } while (sw.ElapsedMilliseconds < ms) { if (Ours(title) != IntPtr.Zero) { seen = sw.ElapsedMilliseconds; break; } Thread.Sleep(1); } return seen; } finally { timeEndPeriod(1); } }
    public static bool GoneWithin(string title, int ms) { var sw = Stopwatch.StartNew(); while (sw.ElapsedMilliseconds < ms) { if (Ours(title) == IntPtr.Zero) return true; Thread.Sleep(5); } return false; }
    public static long ShownWithin(string title, int ms) { timeBeginPeriod(1); try { var sw = Stopwatch.StartNew(); while (sw.ElapsedMilliseconds < ms) { if (Ours(title) != IntPtr.Zero) return sw.ElapsedMilliseconds; Thread.Sleep(1); } return -1; } finally { timeEndPeriod(1); } }
    public static int[] Pixel(string file, int x, int y) { using (var b = new Bitmap(file)) { var c = b.GetPixel(Math.Min(b.Width - 1, x), Math.Min(b.Height - 1, y)); return new[] { (int)c.R, c.G, c.B }; } }
}
"@
function pv_Shot([string]$name) {
    $b = [System.Windows.Forms.SystemInformation]::VirtualScreen; $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height; $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size); $g.Dispose(); $bmp.Save("$out\$name.png"); $bmp.Dispose()
}
function pv_Ev([string]$ev) { [void](Ask @{ do = 'hello' }); @($script:events) | Where-Object { $_.ev -eq $ev } }
$pv_scr = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $pv_scrW = $pv_scr.Width; $pv_scrH = $pv_scr.Height
function pv_Key([int]$i) { $x = [int]($pv_scrW / 2 + $i * 52 - 23); return @{ L = $x; T = $pv_scrH - 112; R = $x + 46; B = $pv_scrH - 62 } }  # a key's lifted face on a bar at the bottom, as the bar's page sends it
function pv_Mid($k) { return @([int](($k.L + $k.R) / 2), [int](($k.T + $k.B) / 2)) }

# ---------------- window previews
$pv_p = @(); $pv_h = @()
foreach ($i in 1..3) {
    $pv_p += Start-Process "$run\WinPoke.exe" -ArgumentList "WS-PV$i" -PassThru; $pv_w = $null
    [void](WaitFor { $t = Ask @{ do = 'windows' }; $script:pv_w = @($t.data) | Where-Object { $_.title -eq "WS-PV$i-WIN" } | Select-Object -First 1; [bool]$script:pv_w } 10)
    if ($pv_w) { $pv_h += [IntPtr][long]$pv_w.hwnd; [void][PVK]::SetWindowPos($pv_h[-1], [IntPtr]::Zero, 80 + ($i - 1) * 320, 80 + ($i - 1) * 70, 640, 420, 0x14) }
}
Check 'previews: three stand-in windows are open' ($pv_h.Count -eq 3)
$a = Ask @{ do = 'previews.set'; on = $true }
if ($pv_h.Count -eq 3) {
    [void](Ask @{ do = 'window.focus'; hwnd = $pv_h[0].ToInt64() })
    $pv_k1 = pv_Key 0; $pv_m1 = pv_Mid $pv_k1; [void][PVK]::SetCursorPos(10, 10); Start-Sleep -Milliseconds 300
    # 1. resting on a key: they show after the wait, above it
    $script:events.Clear(); $pv_t = [PVK]::PointAndWait($pv_m1[0], $pv_m1[1], [int]($pv_scrW / 2 - 300), $pv_scrH - 330, 600, 200, 3000, { [void](Ask @{ do = 'previews.hover'; key = $pv_k1; hwnds = @($pv_h[0].ToInt64()) }) })
    Check "previews: resting on a key, its window's preview shows above it (on screen after $pv_t ms; the core waits 350 on purpose)" ($pv_t -ge 300 -and $pv_t -lt 900)
    $script:pv_oursMs = $pv_t
    $pv_e = pv_Ev 'previews.shown' | Select-Object -Last 1; if ($pv_e) { Note "previews.shown: $($pv_e.data.ms) ms after the hover was asked, $($pv_e.data.windows) window, first picture drawn in $([Math]::Round($pv_e.data.frame, 2)) ms" }
    Check 'previews:   its window is ours, shown without taking the keyboard' ([PVK]::Ours('Window previews') -ne [IntPtr]::Zero -and [PVK]::GetForegroundWindow() -eq $pv_h[0])
    Start-Sleep -Milliseconds 400; pv_Shot 'previews-one'
    $pv_st = (Ask @{ do = 'previews.state' }).data; Check 'previews:   the glass stands above the key, not over it' ($pv_st.panel.B -le $pv_k1.T -and $pv_st.panel.R -gt $pv_st.panel.L)
    # 2. another key: at once
    $pv_k2 = pv_Key 2; $pv_m2 = pv_Mid $pv_k2; $pv_sw = [Diagnostics.Stopwatch]::StartNew(); [void][PVK]::SetCursorPos($pv_m2[0], $pv_m2[1]); [void](Ask @{ do = 'previews.hover'; key = $pv_k2; hwnds = @($pv_h[1].ToInt64(), $pv_h[2].ToInt64()) })
    do { $pv_s = (Ask @{ do = 'previews.state' }).data; if ($pv_s.hwnds.Count -eq 2 -and $pv_s.panel.R - $pv_s.panel.L -gt 400) { break }; Start-Sleep -Milliseconds 10 } while ($pv_sw.ElapsedMilliseconds -lt 2000); $pv_swap = $pv_sw.ElapsedMilliseconds <# asked over and over, not through WaitFor: its 300 ms steps were what got timed #>
    Check "previews: another key swaps them at once, two windows now (in $pv_swap ms, no second wait)" ($pv_swap -lt 300)
    Start-Sleep -Milliseconds 500; pv_Shot 'previews-two'
    # 3. the hand on a tile: it lights, and after a moment peeks
    $pv_st = (Ask @{ do = 'previews.state' }).data; $pv_tx = $pv_st.panel.L + 8 + 118; $pv_ty = $pv_st.panel.T + 8 + 100
    [void][PVK]::SetCursorPos($pv_tx, $pv_ty); Start-Sleep -Milliseconds 900
    Check 'previews: resting on a tile peeks at its window (the rest of the screen dims)' ([bool](pv_Ev 'previews.peek' | Where-Object { $_.data.hwnd -eq $pv_h[1].ToInt64() }) -and [PVK]::Ours('Window peek') -ne [IntPtr]::Zero)
    pv_Shot 'previews-peek'
    Check 'previews:   the previews stayed while the hand crossed from the key to them' ((Ask @{ do = 'previews.state' }).data.mode -eq 'open')
    # 4. a click brings that window forward, and they go
    [PVK]::Click($pv_tx, $pv_ty); Start-Sleep -Milliseconds 500
    Check 'previews: a click on a tile brings that window forward' ([PVK]::GetForegroundWindow() -eq $pv_h[1])
    Check 'previews:   and the previews and the peek go' ([PVK]::GoneWithin('Window previews', 1000) -and [PVK]::GoneWithin('Window peek', 1000))
    # 5. the pointer leaving: they go after a moment
    [void][PVK]::SetCursorPos($pv_m1[0], $pv_m1[1]); [void](Ask @{ do = 'previews.hover'; key = $pv_k1; hwnds = @($pv_h[0].ToInt64()) }); [void]([PVK]::ShownWithin('Window previews', 1500)); Start-Sleep -Milliseconds 300
    $pv_sw = [Diagnostics.Stopwatch]::StartNew(); [void][PVK]::SetCursorPos([int]($pv_scrW / 2), 200); $pv_gone = [PVK]::GoneWithin('Window previews', 1500)
    Check "previews: the pointer leaving both the key and the previews: they go ($($pv_sw.ElapsedMilliseconds) ms, 300 of them waiting for the hand)" ($pv_gone -and $pv_sw.ElapsedMilliseconds -ge 250)
    # 6. the ×: the window closes, its tile goes
    [void][PVK]::SetCursorPos($pv_m2[0], $pv_m2[1]); [void](Ask @{ do = 'previews.hover'; key = $pv_k2; hwnds = @($pv_h[1].ToInt64(), $pv_h[2].ToInt64()) }); [void]([PVK]::ShownWithin('Window previews', 1500)); Start-Sleep -Milliseconds 500
    $pv_st = (Ask @{ do = 'previews.state' }).data; $pv_cx = $pv_st.panel.L + 8 + 236 - 8 - 12; $pv_cy = $pv_st.panel.T + 8 + 19
    [void][PVK]::SetCursorPos($pv_cx, $pv_cy + 40); Start-Sleep -Milliseconds 200; [PVK]::Click($pv_cx, $pv_cy)
    Check 'previews: the × closes that window' (WaitFor { $pv_p[1].HasExited } 5)
    Start-Sleep -Milliseconds 400; pv_Shot 'previews-after-close'
    Check 'previews:   its tile goes and the other stays' (WaitFor { $pv_s = (Ask @{ do = 'previews.state' }).data; $pv_s.mode -eq 'open' -and $pv_s.hwnds.Count -eq 1 } 3)
    [void][PVK]::SetCursorPos([int]($pv_scrW / 2), 200); [void][PVK]::GoneWithin('Window previews', 1500)
    # 7. a minimised window
    [void](Ask @{ do = 'window.minimize'; hwnd = $pv_h[0].ToInt64() }); Start-Sleep -Milliseconds 600
    [void][PVK]::SetCursorPos($pv_m1[0], $pv_m1[1]); [void](Ask @{ do = 'previews.hover'; key = $pv_k1; hwnds = @($pv_h[0].ToInt64()) })
    Check 'previews: a minimised window has a preview too' ([PVK]::ShownWithin('Window previews', 1500) -ge 0); Start-Sleep -Milliseconds 500; pv_Shot 'previews-minimised'
    [void](Ask @{ do = 'previews.hide' }); Check 'previews: hide (a click on the key) takes them away at once' ([PVK]::GoneWithin('Window previews', 600))
    $pv_ts = @(); foreach ($i in 1..4) { [void][PVK]::SetCursorPos([int]($pv_scrW / 2), 200); Start-Sleep -Milliseconds 500; $pv_kk = pv_Key 2; $pv_mm = pv_Mid $pv_kk; $pv_ts += [PVK]::PointAndWait($pv_mm[0], $pv_mm[1], [int]($pv_scrW / 2 - 300), $pv_scrH - 330, 600, 200, 3000, { [void](Ask @{ do = 'previews.hover'; key = $pv_kk; hwnds = @($pv_h[2].ToInt64()) }) }); [void](Ask @{ do = 'previews.hide' }) }
    $pv_sorted = @($pv_ts | Where-Object { $_ -ge 0 } | Sort-Object); if ($pv_sorted.Count) { $script:pv_oursMs = $pv_sorted[[int]($pv_sorted.Count / 2)] }
    Note ("TIMING  ours, previews on screen after the pointer came to rest (ms): " + ($pv_ts -join ', ') + "  (median $script:pv_oursMs; 350 of it waiting on purpose)")
}
foreach ($pv_one in $pv_p) { if (-not $pv_one.HasExited) { try { $pv_one.Kill() } catch { } } }

# ---------------- the Game Bar over a full-screen stand-in game
New-Item -ItemType Directory -Force "$run\tools\ffmpeg" | Out-Null
foreach ($pv_f in 'ffmpeg.exe', 'ffprobe.exe') { if (Test-Path "$kit\checks\$pv_f") { Copy-Item "$kit\checks\$pv_f" "$run\tools\ffmpeg\" -Force } }
if (Test-Path "$kit\checks\Sensors.exe") { Copy-Item "$kit\checks\Sensors.exe" "$run\app\" -Force }
Note ("gamebar: ffmpeg " + $(if (Test-Path "$run\tools\ffmpeg\ffmpeg.exe") { 'present' } else { 'missing (frames and clips are skipped)' }) + ", Sensors.exe " + $(if (Test-Path "$run\app\Sensors.exe") { 'present' } else { 'missing' }))
$pv_game = "$run\GameStandIn.exe"
if (-not (Test-Path $pv_game)) {
    Add-Type -OutputAssembly $pv_game -OutputType WindowsApplication -ReferencedAssemblies System.Drawing, System.Windows.Forms @"
using System; using System.Drawing; using System.Drawing.Drawing2D; using System.Windows.Forms;
static class G { [STAThread] static void Main() {
    var f = new Form { Text = "WS Game Stand-in", FormBorderStyle = FormBorderStyle.None, StartPosition = FormStartPosition.Manual, Bounds = Screen.PrimaryScreen.Bounds, BackColor = Color.Black };
    typeof(Control).GetProperty("DoubleBuffered", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance).SetValue(f, true, null);
    var t0 = DateTime.Now; f.Paint += (s, e) => { var g = e.Graphics; var r = f.ClientRectangle; var k = (DateTime.Now - t0).TotalSeconds;
        using (var b = new LinearGradientBrush(r, Color.FromArgb(255, 30, 46, 92), Color.FromArgb(255, 230, 130, 80), 90f)) g.FillRectangle(b, r);
        var x = (float)(r.Width / 2 + Math.Sin(k * 2.2) * r.Width * 0.35); using (var b = new SolidBrush(Color.FromArgb(255, 255, 236, 140))) g.FillEllipse(b, x - 60, r.Height * 0.45f - 60, 120, 120);
        using (var b = new SolidBrush(Color.FromArgb(255, 40, 30, 60))) g.FillRectangle(b, 0, r.Height * 0.7f, r.Width, r.Height * 0.3f); };
    var tm = new Timer { Interval = 15 }; tm.Tick += (s, e) => f.Invalidate(); tm.Start(); Application.Run(f); } }
"@
}
$pv_g = Start-Process $pv_game -PassThru; Start-Sleep 2
$pv_gw = $null; [void](WaitFor { $t = Ask @{ do = 'windows' }; $script:pv_gw = @($t.data) | Where-Object { $_.title -eq 'WS Game Stand-in' } | Select-Object -First 1; [bool]$script:pv_gw } 10)
Check 'gamebar: a full-screen stand-in game is running' ([bool]$pv_gw)
if ($pv_gw) {
    $pv_gh = [IntPtr][long]$pv_gw.hwnd; [void](Ask @{ do = 'window.focus'; hwnd = $pv_gh.ToInt64() }); Start-Sleep -Milliseconds 600
    $a = Ask @{ do = 'gamebar.set'; on = $true }; $a = Ask @{ do = 'gamebar.state' }; Check 'gamebar: closed, nothing of it runs (no timer, no helper program)' ($a.data.open -eq $false -and $a.data.timers -eq $false -and $a.data.helpers -eq 0)
    # Win+G
    $script:events.Clear(); [void][PVK]::SetCursorPos(10, 10); $pv_t = [PVK]::KeysShown('Game Bar', 3000, 0x5B, 0x47)
    Check "gamebar: Win+G over the game opens the Game Bar (showing after $pv_t ms, from the Win key going down)" ($pv_t -ge 0 -and [PVK]::Ours('Game Bar') -ne [IntPtr]::Zero)
    $pv_k = WaitFor { [PVK]::GetForegroundWindow() -eq [PVK]::Ours('Game Bar') } 2
    Start-Sleep -Milliseconds 1500; [void](Ask @{ do = 'hello' })
    Check 'gamebar:   and it stays open (it does not close itself while it is opening)' ([PVK]::Ours('Game Bar') -ne [IntPtr]::Zero -and -not (@($script:events) | Where-Object { $_.ev -eq 'gamebar.closed' })) Note ("gamebar after Win+G: " + ((@($script:events) | Where-Object { $_.ev -like 'gamebar.*' } | ForEach-Object { $_.ev + ' ' + ($_.data | ConvertTo-Json -Compress) }) -join ' | ') + "; state " + ((Ask @{ do = 'gamebar.state' }).data | ConvertTo-Json -Compress) + "; keyboard with '" + [PVK]::Title([PVK]::GetForegroundWindow()) + "'")
    $pv_e = pv_Ev 'gamebar.shown' | Select-Object -Last 1; if ($pv_e) { Note "gamebar.shown: $($pv_e.data.ms) ms after Win+G reached the core, game: $($pv_e.data.game); keyboard $($pv_e.data.keys) after $($pv_e.data.keysMs) ms, $($pv_e.data.tries) tries" }
    Check "gamebar:   on screen within 150 ms of Win+G reaching the core ($($pv_e.data.ms) ms)" ($pv_e -and $pv_e.data.ms -ge 0 -and $pv_e.data.ms -lt 150)
    Check 'gamebar:   it names the game in front' ($pv_e -and $pv_e.data.game -eq 'WS Game Stand-in')
    Check 'gamebar:   it has the keyboard (so a game lets go of the mouse)' ($pv_k -and [PVK]::GetForegroundWindow() -eq [PVK]::Ours('Game Bar'))
    Start-Sleep 3; pv_Shot 'gamebar-over-game'
    [void](WaitFor { $script:pv_st = (Ask @{ do = 'gamebar.state' }).data; $script:pv_st.fps -gt 5 -or $script:pv_st.noGpu } 8); $a = (Ask @{ do = 'gamebar.state' }).data; Note "gamebar numbers: $($a.fps) frames a second ($($a.fpsNote)), processor $($a.cpu)%, graphics $($a.gpu)%, $($a.apps) apps with sound, $($a.helpers) helpers running"
    Check 'gamebar:   the processor is measured' ($a.cpu -ge 0)
    # Windows Sandbox's stand-in graphics can't start Direct3D 11 for ffmpeg (0x8007000e, as the proof run found): shown here on its own, and
    # then the frames and clips must say so plainly instead of counting and recording
    $pv_gpu = $true; if (Test-Path "$run\tools\ffmpeg\ffmpeg.exe") { $pv_d3 = (& "$run\tools\ffmpeg\ffmpeg.exe" -hide_banner -loglevel error -init_hw_device d3d11va=g -f lavfi -i testsrc2=size=320x240:rate=30 -t 0.2 -f null - 2>&1 | Out-String).Trim(); $pv_gpu = $LASTEXITCODE -eq 0; Note ("gamebar: ffmpeg's own Direct3D 11 here: " + $(if ($pv_gpu) { 'starts' } else { "does not start ($($pv_d3 -replace '\s+', ' '))" })) }
    if (Test-Path "$run\tools\ffmpeg\ffmpeg.exe") {
        if ($pv_gpu) { Check "gamebar:   frames a second are counted for the game's window ($($a.fps))" ($a.fps -gt 5) }
        else { Check "gamebar:   no graphics card for capture here: frames a second say so plainly ('$($a.fpsNote)')" ($a.noGpu -eq $true -and $a.fpsNote -match 'graphics card') }
    }
    # the screenshot button: the game without the overlay
    $pv_s = [Math]::Max(1, [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width / [System.Windows.Forms.SystemInformation]::PrimaryMonitorSize.Width); $pv_m = [Math]::Max(24, [Math]::Min(48, $pv_scrW * 0.025))
    $script:events.Clear(); [PVK]::Click([int]($pv_m + 20 + (372 - 52) / 4), 112 + 48 + 52); Start-Sleep 2
    $pv_d = pv_Ev 'snip.done' | Select-Object -Last 1
    Check 'gamebar: its Screenshot button saves a picture of the game' ($pv_d -and $pv_d.data.kind -eq 'game' -and $pv_d.data.path -and (Test-Path $pv_d.data.path))
    if ($pv_d -and $pv_d.data.path -and (Test-Path $pv_d.data.path)) { Copy-Item $pv_d.data.path "$out\gamebar-screenshot.png"; $pv_px = [PVK]::Pixel($pv_d.data.path, [int]($pv_scrW / 2), 50); Check "gamebar:   and the overlay is not in it (the top middle is the game's sky, $($pv_px -join ','))" ($pv_px[2] -gt 60 -and $pv_px[0] -lt 120) }
    # a clip: Win+Alt+R twice
    if (Test-Path "$run\tools\ffmpeg\ffmpeg.exe") {
        $script:events.Clear(); [PVK]::Combo(0x5B, 0x12, 0x52); Start-Sleep 4; [PVK]::Combo(0x5B, 0x12, 0x52); Start-Sleep 3
        $pv_r = @(pv_Ev 'gamebar.recording'); $pv_on = $pv_r | Where-Object { $_.data.on -eq $true } | Select-Object -First 1; $pv_off = $pv_r | Where-Object { $_.data.on -eq $false -and $_.data.path } | Select-Object -Last 1
        Note ("gamebar clip: " + (($pv_r | ForEach-Object { ($_.data | ConvertTo-Json -Compress) }) -join ' | '))
        if ($pv_gpu) {
            Check "gamebar: Win+Alt+R starts a clip ($($pv_on.data.encoder))" ([bool]$pv_on)
            Check 'gamebar:   and again stops it: an .mp4 in Videos\Captures named after the game' ($pv_off -and (Test-Path $pv_off.data.path) -and (Get-Item $pv_off.data.path).Length -gt 20000 -and $pv_off.data.path -match 'WS Game Stand-in .*\.mp4$')
        } else {
            $pv_err = $pv_r | Where-Object { $_.data.error } | Select-Object -First 1
            Check "gamebar: Win+Alt+R with no graphics card for capture says so plainly ('$($pv_err.data.error)')" ($pv_err -and $pv_err.data.error -match 'graphics card' -and $pv_err.data.error -notmatch 'D3D11VA|8007000e')
            Check 'gamebar:   and nothing of the clip is left running' (-not (Get-CimInstance Win32_Process -Filter "Name='ffmpeg.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'Captures' }))
        }
        if ($pv_off -and (Test-Path $pv_off.data.path)) { Copy-Item $pv_off.data.path "$out\gamebar-clip.mp4"; if (Test-Path "$run\tools\ffmpeg\ffprobe.exe") { Note ("gamebar clip: " + ((& "$run\tools\ffmpeg\ffprobe.exe" -v error -show_entries stream=codec_name,width,height:format=duration -of compact $pv_off.data.path) -join ' ')) } }
    }
    # Esc: back to the game
    $script:events.Clear(); [PVK]::Combo(0x1B); $pv_gone = [PVK]::GoneWithin('Game Bar', 1500)
    Check 'gamebar: Esc goes back to the game' ($pv_gone -and [bool](pv_Ev 'gamebar.closed'))
    Check 'gamebar:   and the game has the keyboard again' (WaitFor { [PVK]::GetForegroundWindow() -eq $pv_gh } 2)
    Start-Sleep 1; $a = (Ask @{ do = 'gamebar.state' }).data
    Check 'gamebar:   nothing of it is left running (no timer, no helper program, no Sensors.exe of its own)' ($a.timers -eq $false -and $a.helpers -eq 0 -and -not (Get-Process Sensors -ErrorAction SilentlyContinue))
    # Win+G twice: open and close
    [void](Ask @{ do = 'window.focus'; hwnd = $pv_gh.ToInt64() }); Start-Sleep -Milliseconds 400; [PVK]::Combo(0x5B, 0x47); $pv_o = [PVK]::ShownWithin('Game Bar', 2000); Start-Sleep -Milliseconds 500; [PVK]::Combo(0x5B, 0x47)
    Check 'gamebar: Win+G again closes it' ($pv_o -ge 0 -and [PVK]::GoneWithin('Game Bar', 1500))
    # Win+Alt+PrtSc while closed
    $script:events.Clear(); [PVK]::Combo(0x5B, 0x12, 0x2C); Start-Sleep 2
    Check 'gamebar: Win+Alt+PrtSc saves a screenshot of the game without opening anything' ([bool](pv_Ev 'snip.done' | Where-Object { $_.data.kind -eq 'game' }) -and [PVK]::Ours('Game Bar') -eq [IntPtr]::Zero)
    $pv_gt = @(); $pv_gk = @(); $script:events.Clear(); foreach ($i in 1..4) { [void](Ask @{ do = 'window.focus'; hwnd = $pv_gh.ToInt64() }); Start-Sleep -Milliseconds 500; $pv_gt += [PVK]::KeysShown('Game Bar', 3000, 0x5B, 0x47); $pv_gk += [bool](WaitFor { [PVK]::GetForegroundWindow() -eq [PVK]::Ours('Game Bar') } 1); Start-Sleep -Milliseconds 400; [PVK]::Combo(0x1B); [void][PVK]::GoneWithin('Game Bar', 1500) }
    $pv_core = @(pv_Ev 'gamebar.shown' | ForEach-Object { $_.data.ms })
    Note ("TIMING  ours, Win+G to the Game Bar showing (ms from the Win key going down): " + ($pv_gt -join ', ') + "; the core's own, from Win+G reaching it to its first frame: " + ($pv_core -join ', ') + "; it had the keyboard: " + ($pv_gk -join ', '))
    Check "gamebar: opened four more times, each showed and took the keyboard ($($pv_gk -join ', '))" (@($pv_gt | Where-Object { $_ -ge 0 }).Count -eq 4 -and @($pv_gk | Where-Object { $_ }).Count -eq 4)
}
try { $pv_g.Kill() } catch { }
Copy-Item "$run\data\shell\shell.log" "$out\shell-after-previews.log" -ErrorAction SilentlyContinue <# the core's own account so far, in case the run is cut off later #>
[void](Ask @{ do = 'gamebar.record'; on = $false }); [void](Ask @{ do = 'gamebar.close' }); [void](Ask @{ do = 'previews.hide' }) # whatever happened above, nothing of ours is left open for the checks after this one

# ---------------- once Explorer is back: its own taskbar thumbnails, timed the same way
$script:afterHandBack += {
    Start-Sleep 3; $pv_q = Start-Process "$run\WinPoke.exe" -ArgumentList 'WS-PVX' -PassThru; Start-Sleep 3
    try {
        Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
        $pv_root = [System.Windows.Automation.AutomationElement]::RootElement; $pv_bar = $pv_root.FindFirst([System.Windows.Automation.TreeScope]::Children, (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, 'Shell_TrayWnd')))
        $pv_btn = $null; if ($pv_bar) { $pv_all = $pv_bar.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition); foreach ($pv_el in $pv_all) { if ($pv_el.Current.Name -like '*WS-PVX*') { $pv_btn = $pv_el; break } } }
        if ($pv_btn) {
            $pv_r = $pv_btn.Current.BoundingRectangle; $pv_bx = [int]($pv_r.X + $pv_r.Width / 2); $pv_by = [int]($pv_r.Y + $pv_r.Height / 2); $pv_ex = @()
            foreach ($i in 1..4) { [void][PVK]::SetCursorPos([int]($pv_scrW / 2), 200); Start-Sleep -Milliseconds 900; $pv_ex += [PVK]::PointAndWait($pv_bx, $pv_by, [Math]::Max(0, $pv_bx - 300), [Math]::Max(0, [int]$pv_r.Y - 260), 600, 240, 3000, $null); if ($i -eq 2) { Start-Sleep -Milliseconds 500; pv_Shot 'previews-explorer-own' } }
            $pv_es = @($pv_ex | Where-Object { $_ -ge 0 } | Sort-Object); Note ("TIMING  Explorer's own taskbar thumbnail on screen after the pointer came to rest (ms): " + ($pv_ex -join ', '))
            if ($pv_es.Count -and $script:pv_oursMs) { $pv_mm = $pv_es[[int]($pv_es.Count / 2)]; Note "TIMING  medians on screen: ours $script:pv_oursMs ms, Explorer's $pv_mm ms"; Check 'previews: ours are on screen no later than Explorer''s own thumbnails' ($script:pv_oursMs -le $pv_mm) }
        } else { Note 'previews: Explorer''s taskbar button for the stand-in window was not found (UI Automation); no comparison' }
    } catch { Note ("previews: the comparison with Explorer could not run: " + $_.Exception.Message) }
    try { $pv_q.Kill() } catch { }
}
