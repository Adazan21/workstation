# Names start with tl_ (and the helper class is TLX) so nothing of run.ps1 (its pipe reader and writer, $r, $w, $a...) is overwritten.
# Our own stand-ins for what needs Explorer, pressed for real inside Windows Sandbox while our core is the shell (dot-sourced by run.ps1):
# the screen snip (Win+Shift+S, a drag, Escape, Print Screen, Win+Print Screen), the alarm card, and the launcher's Calculator and Clock.
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class TLX {
    [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, R2, B; }
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out R r);
    [DllImport("user32")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
    [DllImport("user32")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32")] static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
    [DllImport("user32")] static extern int GetSystemMetrics(int i);
    /// Visible windows of one process: "title|left,top,right,bottom|topmost".
    public static string[] Windows(int pid) {
        var l = new List<string>();
        EnumWindows((h, x) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid && IsWindowVisible(h)) { var s = new StringBuilder(256); GetWindowText(h, s, 256); R r; GetWindowRect(h, out r); l.Add(s + "|" + r.L + "," + r.T + "," + r.R2 + "," + r.B + "|" + ((GetWindowLong(h, -20) & 8) != 0)); } return true; }, IntPtr.Zero);
        return l.ToArray();
    }
    public static int[] Virt() { return new[] { GetSystemMetrics(76), GetSystemMetrics(77), GetSystemMetrics(78), GetSystemMetrics(79) }; }
    /// A real drag with the left button, in steps, as a hand would.
    public static void Drag(int x1, int y1, int x2, int y2) {
        SetCursorPos(x1, y1); System.Threading.Thread.Sleep(150); mouse_event(2, 0, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(80);
        for (int i = 1; i <= 12; i++) { SetCursorPos(x1 + (x2 - x1) * i / 12, y1 + (y2 - y1) * i / 12); System.Threading.Thread.Sleep(30); }
        System.Threading.Thread.Sleep(80); mouse_event(4, 0, 0, 0, UIntPtr.Zero);
    }
}
"@
function TlCore { (Get-Process WorkstationShell -ErrorAction SilentlyContinue | Select-Object -First 1).Id }
function TlOverlay { @([TLX]::Windows((TlCore))) | Where-Object { $_ -like 'Screen snip|*' } }
function TlEvent([string]$tl_name, [scriptblock]$tl_f = { $true }, [int]$tl_sec = 10) {
    $script:tl_found = $null
    [void](WaitFor { [void](Ask @{ do = 'hello' }); $script:tl_found = @($script:events) | Where-Object { $_.ev -eq $tl_name -and (& $tl_f $_.data) } | Select-Object -Last 1; [bool]$script:tl_found } $tl_sec)
    return $script:tl_found
}
$tl_pics = Join-Path ([Environment]::GetFolderPath('MyPictures')) 'Screenshots'
$tl_a = Ask @{ do = 'snip.folder' }; Note "snips go to $($tl_a.data.folder)"
Check 'snips are saved in Pictures\Screenshots' ($tl_a.data.folder -eq $tl_pics -or $tl_a.data.folder -like '*\Screenshots')
$tl_pics = $tl_a.data.folder

# 1. Win+Shift+S shows our overlay; Escape closes it with nothing taken
$script:events.Clear(); [U]::Keys([byte[]](0x5B, 0x10, 0x53))
$tl_e = TlEvent 'snip.started' { param($d) $d.from -eq 'keys' } 8
Check 'Win+Shift+S starts our screen snip (no Explorer needed)' ([bool]$tl_e)
$tl_ov = $null; [void](WaitFor { $script:tl_ov = TlOverlay; [bool]$script:tl_ov } 5)
$tl_v = [TLX]::Virt(); Note "overlay: $tl_ov; screens: $($tl_v -join ',')"
Check 'its overlay shows, on top, over all the screens' ($tl_ov -and ($tl_ov -split '\|')[2] -eq 'True' -and ($tl_ov -split '\|')[1] -eq "$($tl_v[0]),$($tl_v[1]),$($tl_v[0] + $tl_v[2]),$($tl_v[1] + $tl_v[3])")
Check 'and it has the keyboard (so Escape reaches it)' ([U]::Pid([TLX]::GetForegroundWindow()) -eq (TlCore))
$tl_before = @(Get-ChildItem $tl_pics -Filter *.png -ErrorAction SilentlyContinue).Count
[U]::Keys([byte[]](0x1B))
Check 'Escape closes it' (WaitFor { -not (TlOverlay) } 5)
Check 'and it is told as cancelled, with nothing saved' ([bool](TlEvent 'snip.cancelled' { $true } 5) -and @(Get-ChildItem $tl_pics -Filter *.png -ErrorAction SilentlyContinue).Count -eq $tl_before)

# 2. A drag saves the area and fills the clipboard
[System.Windows.Forms.Clipboard]::Clear()
$script:events.Clear(); [U]::Keys([byte[]](0x5B, 0x10, 0x53)); [void](WaitFor { TlOverlay } 6); Start-Sleep -Milliseconds 400
[TLX]::Drag(200, 150, 600, 450)
$tl_e = TlEvent 'snip.done' { param($d) $d.kind -eq 'area' } 10
Note "drag: $($tl_e.data.path) $($tl_e.data.w)x$($tl_e.data.h) clipboard $($tl_e.data.clipboard)"
Check 'a drag takes that area (snip.done, kind area)' ([bool]$tl_e)
Check 'it is saved in Pictures\Screenshots as a picture' ($tl_e -and (Test-Path $tl_e.data.path) -and $tl_e.data.path -like "$tl_pics\Screenshot *.png")
Check 'it is the size dragged (about 400 by 300 at 100% scaling)' ($tl_e -and [Math]::Abs($tl_e.data.w - 401) -le 3 -and [Math]::Abs($tl_e.data.h - 301) -le 3)
Check 'the overlay is gone afterwards' (WaitFor { -not (TlOverlay) } 3)
$tl_img = $null; try { $tl_img = [System.Windows.Forms.Clipboard]::GetImage() } catch { }
Check 'the clipboard holds the picture' ($tl_img -ne $null -and [Math]::Abs($tl_img.Width - $tl_e.data.w) -le 1)
Check 'and the PNG copy too (for apps that keep it sharp)' ([System.Windows.Forms.Clipboard]::ContainsData('PNG'))
$tl_first = $tl_e.data.path

# 3. A click without dragging takes the window under it
$tl_wp = Start-Process "$run\WinPoke.exe" -ArgumentList 'WS-SNIP' -PassThru; $tl_kw = $null
[void](WaitFor { $script:tl_kw = @((Ask @{ do = 'windows' }).data) | Where-Object { $_.title -eq 'WS-SNIP-WIN' } | Select-Object -First 1; [bool]$script:tl_kw } 10)
if ($tl_kw) {
    [void][TLX]::SetWindowPos([IntPtr][long]$tl_kw.hwnd, [IntPtr]::Zero, 300, 300, 300, 120, 0x14) # WinPoke makes it at -3000,-3000, off every screen: bring it where a click can reach it (SWP_NOZORDER|SWP_NOACTIVATE)
    [void](Ask @{ do = 'window.focus'; hwnd = $tl_kw.hwnd }); Start-Sleep -Milliseconds 500
    $tl_rect = (@([TLX]::Windows($tl_wp.Id)) | Where-Object { $_ -like 'WS-SNIP-WIN|*' } | Select-Object -First 1) -split '\|' | Select-Object -Index 1
    $tl_xy = $tl_rect -split ','; $tl_cx = [int](([int]$tl_xy[0] + [int]$tl_xy[2]) / 2); $tl_cy = [int](([int]$tl_xy[1] + [int]$tl_xy[3]) / 2)
    $script:events.Clear(); [U]::Keys([byte[]](0x5B, 0x10, 0x53)); [void](WaitFor { TlOverlay } 6); Start-Sleep -Milliseconds 400
    [TLX]::Drag($tl_cx, $tl_cy, $tl_cx, $tl_cy)
    $tl_e = TlEvent 'snip.done' { param($d) $d.kind -eq 'window' } 10
    Check 'a click takes the window under it (kind window)' ([bool]$tl_e)
    Note "window snip: $($tl_e.data.w)x$($tl_e.data.h); window rect $tl_rect"
    [void](Ask @{ do = 'window.close'; hwnd = $tl_kw.hwnd }); [void](WaitFor { $tl_wp.HasExited } 5)
}

# 4. Print Screen and Win+Print Screen (Explorer's jobs before)
$tl_kb = 'HKCU:\Control Panel\Keyboard'; $tl_was = (Get-ItemProperty $tl_kb -Name PrintScreenKeyForSnippingEnabled -ErrorAction SilentlyContinue).PrintScreenKeyForSnippingEnabled
Note "Windows' 'Print Screen opens screen capture' setting was: $(if ($tl_was -eq $null) { 'not set (Windows'' default)' } else { $tl_was }); core reads it as $((Ask @{ do = 'keys.printsnips' }).data)"
Set-ItemProperty $tl_kb PrintScreenKeyForSnippingEnabled 0 -Type DWord; Start-Sleep 6
$script:events.Clear(); [U]::Keys([byte[]](0x2C))
$tl_e = TlEvent 'snip.done' { param($d) $d.kind -eq 'all' -and $d.from -eq 'keys' } 10
Check 'with that setting off, Print Screen copies every screen and saves it' ($tl_e -and (Test-Path $tl_e.data.path) -and $tl_e.data.clipboard -eq $true)
Check '  at the size of all the screens' ($tl_e -and $tl_e.data.w -eq $tl_v[2] -and $tl_e.data.h -eq $tl_v[3])
Check '  never over the snip before it' ($tl_e -and $tl_e.data.path -ne $tl_first -and (Test-Path $tl_first))
Set-ItemProperty $tl_kb PrintScreenKeyForSnippingEnabled 1 -Type DWord; Start-Sleep 6
$script:events.Clear(); [U]::Keys([byte[]](0x2C))
Check 'with it on (Windows 11''s default), Print Screen opens the snip overlay' ([bool](TlEvent 'snip.started' { $true } 8) -and (WaitFor { TlOverlay } 5))
[U]::Keys([byte[]](0x1B)); [void](WaitFor { -not (TlOverlay) } 5)
$script:events.Clear(); [U]::Keys([byte[]](0x5B, 0x2C))
$tl_e = TlEvent 'snip.done' { param($d) $d.kind -eq 'all' } 10
Check 'Win+Print Screen copies and saves every screen, whatever the setting' ($tl_e -and (Test-Path $tl_e.data.path))
$script:events.Clear(); [U]::Keys([byte[]](0x12, 0x2C)); Start-Sleep 1; [void](Ask @{ do = 'hello' })
Check 'Alt+Print Screen is left to Windows (no snip of ours)' (-not (@($script:events) | Where-Object { $_.ev -like 'snip.*' }))
Note ('Alt+Print Screen: Windows put ' + $(if ([System.Windows.Forms.Clipboard]::ContainsImage()) { 'a picture' } else { 'nothing' }) + ' on the clipboard by itself')
if ($tl_was -eq $null) { Remove-ItemProperty $tl_kb PrintScreenKeyForSnippingEnabled -ErrorAction SilentlyContinue } else { Set-ItemProperty $tl_kb PrintScreenKeyForSnippingEnabled $tl_was -Type DWord }

# 5. A timer rings: the card shows over everything without taking the keyboard, and Stop ends it
$tl_t = (Ask @{ do = 'clock.timer.save'; timer = @{ label = 'WS sandbox timer'; ms = 3000 } }).data.timer
$tl_fg = [TLX]::GetForegroundWindow(); $script:events.Clear()
[void](Ask @{ do = 'clock.timer.start'; timer = $tl_t.id })
$tl_e = TlEvent 'clock.ringing' { param($d) $d.id -eq $tl_t.id } 10
Check 'a timer rings when it ends (clock.ringing)' ([bool]$tl_e)
$tl_card = $null; [void](WaitFor { $script:tl_card = @([TLX]::Windows((TlCore))) | Where-Object { $_ -like 'Timer|*' }; [bool]$script:tl_card } 5)
Note "ringing card: $tl_card"
Check 'its card shows, on top' ($tl_card -and ($tl_card -split '\|')[2] -eq 'True')
Check 'without taking the keyboard from what you were using' ([TLX]::GetForegroundWindow() -eq $tl_fg)
[void](Ask @{ do = 'clock.stop'; ring = $tl_t.id })
Check 'Stop ends it and the card goes' ((WaitFor { -not (@([TLX]::Windows((TlCore))) | Where-Object { $_ -like 'Timer|*' }) } 5) -and ((Ask @{ do = 'clock.state' }).data.ringing.Count -eq 0))
[void](Ask @{ do = 'clock.timer.delete'; timer = $tl_t.id })
Check 'the clock is kept in the data folder' (Test-Path "$run\data\clock.json")

# 6. The launcher's Calculator and Clock open ours
$tl_apps = @((Ask @{ do = 'apps.list' }).data.apps)
foreach ($tl_sp in 'calc', 'clock', 'snip') {
    $tl_x = $tl_apps | Where-Object { $_.special -eq $tl_sp } | Select-Object -First 1
    Check "the launcher lists one that opens our $tl_sp ($($tl_x.name))" ([bool]$tl_x)
    if ($tl_x) { $tl_l = Ask @{ do = 'apps.launch'; app = $tl_x.id }; Check "  and opening it answers handled: $tl_sp (nothing else starts)" ($tl_l.data.handled -eq $tl_sp) }
}
