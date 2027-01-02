# Names start with l2 (functions L2..., variables $l2_..., the type L2W) so nothing of run.ps1 is overwritten.
# Typing helpers with no Explorer (run by run.ps1 inside Windows Sandbox while our core is the shell): what Windows still does by itself
# for Win+V (clipboard history), Win+. (emoji), Win+H (voice typing), the touch keyboard, Win+Ctrl+D/Left/Right (virtual desktops) and the
# Print Screen variants, written down as WORKS or MISSING; then Workstation's own for the ones that are missing (the shell core's side:
# the key reaches the screen, the clipboard history fills, a paste and an emoji land in a stand-in app). Once Explorer is back (after the
# escape key, step 9 of run.ps1) the same keys are timed with Windows' own, to compare.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing @"
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Text;
public static class L2W {
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern int GetSystemMetrics(int i);
    [DllImport("user32")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32")] static extern bool BitBlt(IntPtr d, int x, int y, int w, int h, IntPtr s, int sx, int sy, int rop);
    /// every top-level window really on the screen (shown, not cloaked by the window manager, not empty): "handle|pid|class|title"
    public static string[] Shown() {
        var l = new List<string>();
        EnumWindows((h, x) => {
            if (!IsWindowVisible(h)) return true; int c; if (DwmGetWindowAttribute(h, 14 /* DWMWA_CLOAKED */, out c, 4) == 0 && c != 0) return true;
            RECT r; GetWindowRect(h, out r); if (r.R - r.L < 8 || r.B - r.T < 8) return true;
            uint p; GetWindowThreadProcessId(h, out p); var t = new StringBuilder(200); GetWindowText(h, t, 200); var k = new StringBuilder(200); GetClassName(h, k, 200);
            l.Add(h.ToInt64() + "|" + p + "|" + k + "|" + t); return true;
        }, IntPtr.Zero);
        return l.ToArray();
    }
    [DllImport("user32")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    static Bitmap Grab(int x, int y, int w, int h) {
        var b = new Bitmap(w, h, PixelFormat.Format32bppRgb); using (var g = Graphics.FromImage(b)) { var src = GetDC(IntPtr.Zero); var dst = g.GetHdc(); try { BitBlt(dst, 0, 0, w, h, src, x, y, 0x00CC0020 | 0x40000000); } finally { g.ReleaseHdc(dst); ReleaseDC(IntPtr.Zero, src); } } return b;
    }
    static double Diff(Bitmap a, Bitmap b) {
        int n = 0, d = 0; for (int y = 0; y < a.Height; y += 6) for (int x = 0; x < a.Width; x += 6) { var p = a.GetPixel(x, y); var q = b.GetPixel(x, y); n++; if (Math.Abs(p.R - q.R) + Math.Abs(p.G - q.G) + Math.Abs(p.B - q.B) > 60) d++; } return n == 0 ? 0 : (double)d / n;
    }
    /// Presses keys (all down, then up after 80 ms, as a hand does) and says how many ms after the last key went down the screen in the box
    /// x, y, w, h changed (a panel came): -1 if it did not within ms.
    public static int Press(byte[] keys, int x, int y, int w, int h, int ms) {
        using (var a = Grab(x, y, w, h)) {
            foreach (var k in keys) keybd_event(k, 0, 0, UIntPtr.Zero); var sw = System.Diagnostics.Stopwatch.StartNew(); bool up = false; int got = -1;
            while (sw.ElapsedMilliseconds < ms) {
                if (!up && sw.ElapsedMilliseconds >= 80) { for (int i = keys.Length - 1; i >= 0; i--) keybd_event(keys[i], 0, 2, UIntPtr.Zero); up = true; }
                using (var b = Grab(x, y, w, h)) if (Diff(a, b) > 0.04) { got = (int)sw.ElapsedMilliseconds; break; }
            }
            if (!up) for (int i = keys.Length - 1; i >= 0; i--) keybd_event(keys[i], 0, 2, UIntPtr.Zero);
            return got;
        }
    }
    public static void Shot(string path) {
        int w = GetSystemMetrics(0), h = GetSystemMetrics(1);
        using (var b = new Bitmap(w, h, PixelFormat.Format32bppRgb)) using (var g = Graphics.FromImage(b)) {
            var src = GetDC(IntPtr.Zero); var dst = g.GetHdc();
            try { BitBlt(dst, 0, 0, w, h, src, 0, 0, 0x00CC0020 | 0x40000000); } finally { g.ReleaseHdc(dst); ReleaseDC(IntPtr.Zero, src); }
            b.Save(path, ImageFormat.Png);
        }
    }
}
"@
function L2Shot([string]$l2_n) { try { [L2W]::Shot("$out\inputs-$l2_n.png"); Note "screenshot inputs-$l2_n.png" } catch { Note "screenshot $l2_n failed: $($_.Exception.Message)" } }
function L2Name([string]$l2_w) { $l2_p = Get-Process -Id ([int]($l2_w -split '\|')[1]) -ErrorAction SilentlyContinue; "$(if ($l2_p) { $l2_p.ProcessName } else { '?' }) '$(($l2_w -split '\|', 4)[3])' ($(($l2_w -split '\|')[2]))" }
function L2Ours([int]$l2_vk, [bool]$l2_shift = $false, [bool]$l2_ctrl = $false) { (Ask @{ do = 'keys.decide'; vk = $l2_vk; win = $true; shift = $l2_shift; ctrl = $l2_ctrl }).data }
# presses keys and says what came onto the screen: new windows (and whose), new processes, the core's "keys" events
function L2Press([string]$l2_what, [byte[]]$l2_keys, [int]$l2_ms = 2500) {
    $l2_before = [L2W]::Shown(); $l2_pb = @(Get-Process | ForEach-Object Id); $script:events.Clear()
    [U]::Keys($l2_keys); Start-Sleep -Milliseconds $l2_ms; [void](Ask @{ do = 'hello' })
    $l2_new = @([L2W]::Shown() | Where-Object { $l2_before -notcontains $_ }); $l2_np = @(Get-Process | Where-Object { $l2_pb -notcontains $_.Id } | ForEach-Object ProcessName)
    $l2_ev = @($script:events | Where-Object { $_.ev -eq 'keys' } | ForEach-Object { $_.data.action })
    Note ("$l2_what -> new windows: " + $(if ($l2_new.Count) { ($l2_new | ForEach-Object { L2Name $_ }) -join '; ' } else { 'none' }) + '; new processes: ' + $(if ($l2_np.Count) { $l2_np -join ', ' } else { 'none' }) + '; keys events: ' + $(if ($l2_ev.Count) { $l2_ev -join ', ' } else { 'none' }))
    return [pscustomobject]@{ wins = $l2_new; procs = $l2_np; ev = $l2_ev }
}
function L2Result([string]$l2_what, [bool]$l2_works, [string]$l2_why) { Note ("RESULT  $l2_what without Explorer: " + $(if ($l2_works) { 'WORKS' } else { 'MISSING' }) + " ($l2_why)") }
function L2Clip { try { [System.Windows.Forms.Clipboard]::ContainsImage() } catch { $false } }
function L2Desktops { $l2_v = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\VirtualDesktops' -ErrorAction SilentlyContinue).VirtualDesktopIDs; if ($l2_v) { [int]($l2_v.Length / 16) } else { 0 } }
function L2Input { @([L2W]::Shown() | Where-Object { (L2Name $_) -match '^TextInputHost ' }) }

# Windows' clipboard history has to be on for Win+V to list anything (Settings, System, Clipboard): on, in this Sandbox only
New-Item 'HKCU:\Software\Microsoft\Clipboard' -Force | Out-Null; Set-ItemProperty 'HKCU:\Software\Microsoft\Clipboard' EnableClipboardHistory 1 -Type DWord
$l2_tf = "$out\inputs-typed.txt"; Remove-Item $l2_tf -ErrorAction SilentlyContinue
$l2_tp = Start-Process "$kit\TypeTarget.exe" -ArgumentList 'WS-TYPE', $l2_tf -PassThru -ErrorAction SilentlyContinue
$l2_tw = $null; [void](WaitFor { $script:l2_tw = @((Ask @{ do = 'windows' }).data) | Where-Object { $_.title -eq 'WS-TYPE' } | Select-Object -First 1; [bool]$script:l2_tw } 10)
Check 'a stand-in app with a text box is open to type into' ([bool]$l2_tw)
if ($l2_tw) { [void](Ask @{ do = 'window.focus'; hwnd = $l2_tw.hwnd }); Start-Sleep -Milliseconds 500 }
function L2Front { if ($l2_tw) { [void](Ask @{ do = 'window.focus'; hwnd = $l2_tw.hwnd }); Start-Sleep -Milliseconds 300 } }

# ---- 1. Windows' own, with no Explorer (only for keys our core leaves to Windows)
$l2_map = [ordered]@{ 'Win+V (clipboard history)' = @(0x56, 'clipboard'); 'Win+. (emoji panel)' = @(0xBE, 'emoji'); 'Win+; (emoji panel)' = @(0xBA, 'emoji'); 'Win+H (voice typing)' = @(0x48, 'dictate') }
foreach ($l2_k in $l2_map.Keys) {
    $l2_vk = [int]$l2_map[$l2_k][0]; $l2_mine = L2Ours $l2_vk
    if ($l2_mine) { Note "$l2_k is Workstation's own now ($l2_mine): Windows' is checked once Explorer is back"; continue }
    L2Front; $l2_r = L2Press $l2_k ([byte[]](0x5B, $l2_vk)) 3000; L2Shot ($l2_k -replace '[^A-Za-z]', '')
    $l2_ui = @($l2_r.wins | Where-Object { (L2Name $_) -notmatch '^(WorkstationShell|TypeTarget|WinPoke) ' })
    L2Result $l2_k ($l2_ui.Count -gt 0) $(if ($l2_ui.Count) { 'a window came: ' + (($l2_ui | ForEach-Object { L2Name $_ }) -join '; ') } else { 'nothing came onto the screen' })
    [U]::Keys([byte[]](0x1B)); Start-Sleep -Milliseconds 400
}
# the touch keyboard: started the way its taskbar button starts it (TabTip), then asked for by Windows' own call
$l2_tab = "$env:CommonProgramFiles\microsoft shared\ink\TabTip.exe"; $l2_before = [L2W]::Shown()
if (Test-Path $l2_tab) { L2Front; Start-Process $l2_tab -ErrorAction SilentlyContinue; Start-Sleep 3 }
$l2_new = @([L2W]::Shown() | Where-Object { $l2_before -notcontains $_ } | Where-Object { (L2Name $_) -notmatch '^(WorkstationShell|TypeTarget) ' }); L2Shot 'touchkeyboard'
Note "touch keyboard: TabTip there $(Test-Path $l2_tab); new windows: $(($l2_new | ForEach-Object { L2Name $_ }) -join '; '); TextInputHost running $([bool](Get-Process TextInputHost -ErrorAction SilentlyContinue))"
L2Result 'Touch keyboard (TabTip)' ($l2_new.Count -gt 0) $(if ($l2_new.Count) { 'it showed' } else { 'nothing came onto the screen' })
Get-Process TabTip -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
# virtual desktops: Win+Ctrl+D makes one, Win+Ctrl+Left/Right move between them (Explorer keeps them)
$l2_d0 = L2Desktops; L2Front; $l2_r = L2Press 'Win+Ctrl+D (new virtual desktop)' ([byte[]](0x5B, 0x11, 0x44)) 2500; $l2_d1 = L2Desktops
L2Result 'Win+Ctrl+D (new virtual desktop)' ($l2_d1 -gt $l2_d0) "desktops $l2_d0 then $l2_d1"
$l2_r = L2Press 'Win+Ctrl+Right' ([byte[]](0x5B, 0x11, 0x27)) 1500; $l2_r = L2Press 'Win+Ctrl+Left' ([byte[]](0x5B, 0x11, 0x25)) 1500
$l2_r = L2Press 'Win+Ctrl+F4 (close this desktop)' ([byte[]](0x5B, 0x11, 0x73)) 1500
# Print Screen and its variants, with the stand-in app in front
foreach ($l2_p in @(@('Print Screen', [byte[]](0x2C)), @('Alt+Print Screen', [byte[]](0x12, 0x2C)), @('Shift+Print Screen', [byte[]](0x10, 0x2C)), @('Ctrl+Print Screen', [byte[]](0x11, 0x2C)), @('Win+Print Screen', [byte[]](0x5B, 0x2C)), @('Win+Alt+Print Screen (Game Bar)', [byte[]](0x5B, 0x12, 0x2C)))) {
    L2Front; try { [System.Windows.Forms.Clipboard]::Clear() } catch { }; $script:events.Clear(); [U]::Keys($l2_p[1]); Start-Sleep 2; [void](Ask @{ do = 'hello' })
    $l2_snip = @($script:events | Where-Object { $_.ev -like 'snip.*' } | ForEach-Object { $_.ev + '/' + $_.data.kind }); $l2_img = L2Clip
    $l2_shown = @([L2W]::Shown() | Where-Object { (L2Name $_) -match 'Screen snip' }).Count -gt 0
    Note "$($l2_p[0]): picture on the clipboard $l2_img; the core's snip events: $(if ($l2_snip.Count) { $l2_snip -join ', ' } else { 'none' }); snip overlay showing $l2_shown"
    if ($l2_shown) { [U]::Keys([byte[]](0x1B)); Start-Sleep -Milliseconds 600 }
    L2Result $l2_p[0] ($l2_img -or $l2_snip.Count -gt 0 -or $l2_shown) $(if ($l2_snip.Count -or $l2_shown) { "Workstation's own snip ($($l2_snip -join ', '))" } elseif ($l2_img) { "Windows' own: the picture is on the clipboard" } else { 'nothing happened' })
}

# ---- 2. Workstation's own (src/shell/Clip.cs, Typing.cs), when the core has them
$l2_has = (Ask @{ do = 'hello' }).data.parts
if ($l2_has -contains 'clip') {
    $l2_a = Ask @{ do = 'clip.state' }; Check 'the clipboard history watches the clipboard' ($l2_a.data.watching -eq $true)
    Set-Clipboard -Value 'ws clip one'; Start-Sleep -Milliseconds 700; Set-Clipboard -Value 'ws clip two'; Start-Sleep -Milliseconds 700
    $l2_l = $null; [void](WaitFor { $script:l2_l = (Ask @{ do = 'clip.list' }).data; @($script:l2_l.items | Where-Object { $_.text -eq 'ws clip one' }).Count -gt 0 } 6)
    Check 'text copied in another app joins the history, newest first' ($l2_l -and @($l2_l.items)[0].text -eq 'ws clip two' -and @($l2_l.items | Where-Object { $_.text -eq 'ws clip one' }).Count -eq 1)
    Add-Type -AssemblyName System.Drawing; $l2_bm = New-Object System.Drawing.Bitmap 40, 30; [System.Windows.Forms.Clipboard]::SetImage($l2_bm); Start-Sleep -Milliseconds 900
    $l2_l = (Ask @{ do = 'clip.list' }).data; Check 'a copied picture joins it too, with a small picture to show' (@($l2_l.items)[0].kind -eq 'image' -and @($l2_l.items)[0].thumb -like 'data:image/png;base64,*' -and @($l2_l.items)[0].w -eq 40)
    $l2_f = "$run\ws clip file.txt"; Set-Content $l2_f 'x'; $l2_sc = New-Object System.Collections.Specialized.StringCollection; [void]$l2_sc.Add($l2_f); [System.Windows.Forms.Clipboard]::SetFileDropList($l2_sc); Start-Sleep -Milliseconds 900
    $l2_l = (Ask @{ do = 'clip.list' }).data; Check 'and copied files (their names)' (@($l2_l.items)[0].kind -eq 'files' -and @(@($l2_l.items)[0].files) -contains $l2_f)
    $l2_one = @($l2_l.items | Where-Object { $_.text -eq 'ws clip one' })[0]
    if ($l2_tw -and $l2_one) {
        L2Front; Remove-Item $l2_tf -ErrorAction SilentlyContinue; $l2_t0 = Get-Date
        $l2_a = Ask @{ do = 'clip.paste'; key = $l2_one.key; target = $l2_tw.hwnd }
        Check 'picking an older item pastes it into the app you were in' ((WaitFor { (Test-Path $l2_tf) -and (Get-Content $l2_tf -Raw) -match 'ws clip one' } 5))
        Note "clip.paste: $($l2_a | ConvertTo-Json -Compress); text in the app after $([int]((Get-Date) - $l2_t0).TotalMilliseconds) ms"
        Check 'and it is the newest on the clipboard now' ((Get-Clipboard) -eq 'ws clip one')
    }
    $l2_a = Ask @{ do = 'clip.pin'; key = $l2_one.key; on = $true }; [void](Ask @{ do = 'clip.clear' })
    $l2_l = (Ask @{ do = 'clip.list' }).data; Check 'Clear all keeps pinned items' (@($l2_l.items).Count -eq 1 -and @($l2_l.items)[0].pinned -eq $true)
    $l2_t0 = Get-Date; $script:events.Clear(); L2Front; [U]::Keys([byte[]](0x5B, 0x56)); [void](WaitFor { [void](Ask @{ do = 'hello' }); @($script:events | Where-Object { $_.ev -eq 'keys' -and $_.data.action -eq 'clipboard' }).Count -gt 0 } 3)
    $l2_e = @($script:events | Where-Object { $_.ev -eq 'keys' -and $_.data.action -eq 'clipboard' })[0]
    Check 'Win+V asks the screen for the clipboard history, naming the app you were in' ($l2_e -and [long]$l2_e.data.target -eq [long]$l2_tw.hwnd)
}
if ($l2_has -contains 'typing') {
    $script:events.Clear(); L2Front; [U]::Keys([byte[]](0x5B, 0xBE)); [void](WaitFor { [void](Ask @{ do = 'hello' }); @($script:events | Where-Object { $_.ev -eq 'keys' -and $_.data.action -eq 'emoji' }).Count -gt 0 } 3)
    Check 'Win+. asks the screen for the emoji picker' (@($script:events | Where-Object { $_.ev -eq 'keys' -and $_.data.action -eq 'emoji' }).Count -gt 0)
    $script:events.Clear(); L2Front; [U]::Keys([byte[]](0x5B, 0x48)); [void](WaitFor { [void](Ask @{ do = 'hello' }); @($script:events | Where-Object { $_.ev -eq 'keys' -and $_.data.action -eq 'dictate' }).Count -gt 0 } 3)
    Check 'Win+H asks the screen for voice typing' (@($script:events | Where-Object { $_.ev -eq 'keys' -and $_.data.action -eq 'dictate' }).Count -gt 0)
    if ($l2_tw) {
        L2Front; Set-Content $l2_tf '' -NoNewline; $l2_t0 = Get-Date
        $l2_a = Ask @{ do = 'type.text'; text = "hi $([char]::ConvertFromUtf32(0x1F600)) $([char]::ConvertFromUtf32(0x1F44D))$([char]::ConvertFromUtf32(0x1F3FD))"; target = $l2_tw.hwnd }
        Check 'an emoji (and one with a skin tone) is typed into the app you were in' (WaitFor { (Test-Path $l2_tf) -and (Get-Content $l2_tf -Raw -Encoding utf8) -match [regex]::Escape([char]::ConvertFromUtf32(0x1F44D) + [char]::ConvertFromUtf32(0x1F3FD)) } 5)
        Note "type.text: $($l2_a | ConvertTo-Json -Compress); in the app after $([int]((Get-Date) - $l2_t0).TotalMilliseconds) ms: $(Get-Content $l2_tf -Raw -Encoding utf8)"
        $l2_a = Ask @{ do = 'type.text'; text = 'x'; target = 12345 }; Check 'nothing is typed when the app has gone' ($l2_a.ok -eq $false -or $l2_a.data.typed -eq $false)
    }
}
if ($l2_tp) { Stop-Process -Id $l2_tp.Id -Force -ErrorAction SilentlyContinue }

# ---- 3. Windows' own with Explorer back (after the escape key): what we compare with
$script:afterHandBack += {
    Start-Sleep 8; Note '-- inputs: Windows'' own, with Explorer'
    $l2_tp2 = Start-Process "$kit\TypeTarget.exe" -ArgumentList 'WS-TYPE2', "$out\inputs-typed2.txt" -PassThru -ErrorAction SilentlyContinue; Start-Sleep 2
    $l2_tw2 = (Get-Process -Id $l2_tp2.Id -ErrorAction SilentlyContinue).MainWindowHandle; Note "stand-in app's window: $l2_tw2"
    foreach ($l2_k in @(@('Win+V', 0x56), @('Win+.', 0xBE), @('Win+H', 0x48))) {
        $l2_times = @(); for ($l2_i = 0; $l2_i -lt 6; $l2_i++) {
            [U]::Keys([byte[]](0x1B)); Start-Sleep -Milliseconds 1200
            $l2_times += [L2W]::Press([byte[]](0x5B, [byte]$l2_k[1]), 160, 400, 540, 240, 4000) <# the screen under the stand-in app, where the panel comes #>
            Start-Sleep -Milliseconds 600; if ($l2_i -eq 0) { L2Shot ("windows-" + ($l2_k[0] -replace '[^A-Za-z]', '')) }; [U]::Keys([byte[]](0x1B)); Start-Sleep -Milliseconds 700
        }
        Note "WINDOWS  $($l2_k[0]) with Explorer: its panel on the screen $($l2_times -join ', ') ms after the key went down (the first is cold; -1: nothing came)"
    }
    $l2_d0 = L2Desktops; [U]::Keys([byte[]](0x5B, 0x11, 0x44)); Start-Sleep 2; $l2_d1 = L2Desktops; Note "WINDOWS  Win+Ctrl+D with Explorer: desktops $l2_d0 then $l2_d1"
    if ($l2_d1 -gt $l2_d0) { [U]::Keys([byte[]](0x5B, 0x11, 0x73)); Start-Sleep 1 }
    $l2_before = [L2W]::Shown(); Start-Process "$env:CommonProgramFiles\microsoft shared\ink\TabTip.exe" -ErrorAction SilentlyContinue; Start-Sleep 3
    Note "WINDOWS  touch keyboard with Explorer: new windows $((@([L2W]::Shown() | Where-Object { $l2_before -notcontains $_ }) | ForEach-Object { L2Name $_ }) -join '; ')"; L2Shot 'windows-touchkeyboard'
    Get-Process TabTip -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    if ($l2_tp2) { Stop-Process -Id $l2_tp2.Id -Force -ErrorAction SilentlyContinue }
}
