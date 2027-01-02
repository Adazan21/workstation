# Night light, keyboard layouts, safely removing a drive and Windows Update's restart reminders, for real with no Explorer (run by
# run.ps1 inside Windows Sandbox while our core is the shell). Everything changed here is put back. Names start with l1_ so nothing
# of run.ps1 is overwritten. Pictures of the screen go to the results folder (l1-*.png).
Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms @"
using System; using System.Runtime.InteropServices; using System.Text; using System.Collections.Generic;
public static class L1 {
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32")] static extern IntPtr GetKeyboardLayout(uint t);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    public static int Layout(IntPtr h) { uint p; var t = GetWindowThreadProcessId(h, out p); return (int)(GetKeyboardLayout(t).ToInt64() & 0xFFFF); }
    public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
    public static List<string> Visible() { var l = new List<string>(); EnumWindows((h, x) => { if (IsWindowVisible(h)) { var s = new StringBuilder(200); GetWindowText(h, s, 200); l.Add(h.ToInt64() + "|" + Pid(h) + "|" + s); } return true; }, IntPtr.Zero); return l; }
    [DllImport("user32")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32")] static extern bool GetDeviceGammaRamp(IntPtr dc, [Out] ushort[] r);
    public static int Blue() { var r = new ushort[768]; var dc = GetDC(IntPtr.Zero); try { return GetDeviceGammaRamp(dc, r) ? r[767] : -1; } finally { ReleaseDC(IntPtr.Zero, dc); } }
    public static void Down(byte vk) { keybd_event(vk, 0, 0, UIntPtr.Zero); } public static void Up(byte vk) { keybd_event(vk, 0, 2, UIntPtr.Zero); }
    public static void Shot(string file) {
        var b = System.Windows.Forms.Screen.PrimaryScreen.Bounds; using (var bm = new System.Drawing.Bitmap(b.Width, b.Height)) { using (var g = System.Drawing.Graphics.FromImage(bm)) g.CopyFromScreen(b.Location, System.Drawing.Point.Empty, b.Size); bm.Save(file, System.Drawing.Imaging.ImageFormat.Png); }
    }
}
"@
$l1_corePid = (Core | Select-Object -First 1).Id
function L1Said([string]$ev, [scriptblock]$f) { [void](Ask @{ do = 'hello' }); [bool](@($script:events) | Where-Object { $_.ev -eq $ev -and (& $f $_.data) }) }
$l1_a = Ask @{ do = 'hello' }; Check 'night light, keyboards, eject and update reminder parts are loaded' ((@('nightlight', 'keyboards', 'eject', 'updatenag') | ForEach-Object { $l1_a.data.parts -contains $_ }) -notcontains $false)

# ---------------- 1. Night light ----------------
$l1_r0 = (Ask @{ do = 'nightlight.ramp' }).data; $l1_st = (Ask @{ do = 'nightlight.state' }).data
Note ("night light: how=$($l1_st.how) why=$($l1_st.why) screens=" + (@($l1_st.screens) | ForEach-Object { "$($_.name) $($_.gamma) hdr=$($_.hdr)" }) -join '; ')
Note ("colour tables at the start: " + (@($l1_r0) | ForEach-Object { "$($_.device) read=$($_.read) r=$($_.r) g=$($_.g) b=$($_.b)" }) -join '; ')
Check 'nightlight.state answers in the real shell' ($l1_st -and $l1_st.test -eq $false)
$l1_base = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current'
$l1_stKey = "$l1_base\default`$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate"
$l1_hasRec = Test-Path -LiteralPath $l1_stKey; Note "Windows' night light record here at the start: $l1_hasRec"
if (-not $l1_hasRec) { New-Item -Path $l1_stKey -Force | Out-Null; Set-ItemProperty -LiteralPath $l1_stKey Data ([byte[]](0x43,0x42,0x01,0x00,0x0A,0x02,0x01,0x00,0x2A,0x06,0x9B,0xEA,0x8E,0xD9,0x06,0x2A,0x2B,0x0E,0x13,0x43,0x42,0x01,0x00,0xD0,0x0A,0x02,0xC6,0x14,0xD2,0x8D,0x87,0xF2,0xAE,0x8A,0xD1,0xEE,0x01,0x00,0x00,0x00,0x00)) -Type Binary; $l1_hasRec = $true; Note 'made one (off), as Settings would' }
function L1Hex([byte[]]$b) { ($b | ForEach-Object { $_.ToString('X2') }) -join ' ' }
function L1Bytes([string]$h) { [byte[]]($h.Split(' ') | ForEach-Object { [Convert]::ToByte($_, 16) }) }
function L1WinState([bool]$on) {
    $b = (Get-ItemProperty -LiteralPath $l1_stKey).Data; $n = Ask @{ do = 'nightlight.blob'; kind = 'state'; hex = (L1Hex $b); on = $on }
    if (-not $n.ok -or -not $n.data.hex) { Note ("Windows' record could not be rebuilt: " + $n.error + " (it is: " + (L1Hex $b) + ")"); return $false }
    Set-ItemProperty -LiteralPath $l1_stKey Data (L1Bytes $n.data.hex) -Type Binary; return $true
}
if ($l1_hasRec) { Note ("it is: " + (L1Hex (Get-ItemProperty -LiteralPath $l1_stKey).Data)) }
function L1Blue { $r = @((Ask @{ do = 'nightlight.ramp' }).data)[0]; if ($r.read) { [int]$r.b } else { -1 } }
$l1_b0 = L1Blue

# Windows' own way, with no Explorer: its record says on. Does anything warm the screen?
if ($l1_hasRec -and (L1WinState $true)) {
    Start-Sleep 5; $l1_b1 = L1Blue
    Note "Windows' record set to on with no Explorer: blue at the top $l1_b0 -> $l1_b1"
    if ($l1_b0 -lt 0) { Note 'the Sandbox''s screen has no colour table to read, so whether Windows warms it can only be seen in the pictures' }
    else { Check 'with no Explorer, Windows itself does not apply night light from its record (so the shell must)' ($l1_b1 -eq $l1_b0) }
    $l1_h = (Ask @{ do = 'nightlight.windows' }); Note ("Windows' own night light class made inside the shell: " + ($l1_h.data | ConvertTo-Json -Compress) + " " + $l1_h.error)
    Start-Sleep 4; [void](L1WinState $false); Start-Sleep 1; [void](L1WinState $true); Start-Sleep 5; $l1_b2 = L1Blue
    Note "with Windows' class made in the shell, record on again: blue $l1_b0 -> $l1_b2"
    [void](L1WinState $false); Start-Sleep 2
} else { Note "no Windows night light record in a fresh Sandbox (Settings never opened): Windows' own way can't even be told here" }

# Our way 1: the colour tables
$l1_t = (Ask @{ do = 'nightlight.try'; how = 'gamma'; strength = 60 }).data
Note ("colour table warm (60%): " + ($l1_t | ConvertTo-Json -Compress -Depth 5))
$l1_gammaOk = [bool](@($l1_t.set) | Where-Object { $_.ok }); $l1_gammaTook = [bool](@($l1_t.ramps) | Where-Object { $_.read -and $_.b -lt $_.r - 2000 })
Check 'the colour tables: Windows answers (taken, or refused in plain words)' ($l1_t -ne $null -and @($l1_t.set).Count -ge 1)
Note "colour tables in Sandbox: set ok=$l1_gammaOk, read back warm=$l1_gammaTook"
$l1_t = (Ask @{ do = 'nightlight.try'; off = $true }).data; $l1_r1 = @($l1_t.ramps)[0]
Check 'and off again: the colour tables are back exactly as they were' (-not @($l1_r0)[0].read -or ($l1_r1.r -eq @($l1_r0)[0].r -and $l1_r1.b -eq @($l1_r0)[0].b -and $l1_r1.mid -eq @($l1_r0)[0].mid))

# Our way 2: Windows' colour filter (for HDR)
$l1_t = (Ask @{ do = 'nightlight.try'; how = 'filter'; strength = 60 }).data; Start-Sleep 1
Note ("colour filter warm (60%): filter=$($l1_t.filter) effect=" + ($l1_t.effect -join ',') + " why=$($l1_t.why)")
Check 'Windows'' colour filter starts with no Explorer and holds the warm tint' ($l1_t.filter -eq $true -and $l1_t.effect -and [double]$l1_t.effect[2] -lt 0.9)
[L1]::Shot("$out\l1-filter-warm.png")
$l1_t = (Ask @{ do = 'nightlight.try'; off = $true }).data; Start-Sleep 1; [L1]::Shot("$out\l1-filter-off.png")
Check 'and the filter goes off again' ($l1_t.filter -eq $false)

# The real thing: switched on (a short fade for the check), warm, off again, back exactly
$script:events.Clear()
$l1_a = Ask @{ do = 'nightlight.set'; on = $true; strength = 55; fade = 3000 }
Check 'nightlight.set switches it on for real' ($l1_a.ok -and $l1_a.data.done -contains 'on' -and -not $l1_a.data.dry)
Start-Sleep -Milliseconds 1200; $l1_m = (Ask @{ do = 'nightlight.state' }).data
Check 'it fades in (part of the way after a moment)' ($l1_m.level -gt 0 -and $l1_m.level -lt 1 -and $l1_m.fading)
Check 'then it is fully on' (WaitFor { $l1_x = (Ask @{ do = 'nightlight.state' }).data; $l1_x.level -eq 1 -and -not $l1_x.fading } 8)
$l1_s = (Ask @{ do = 'nightlight.state' }).data; $l1_bOn = L1Blue
Note "on: how=$($l1_s.how) limit=$($l1_s.limit) blue $l1_b0 -> $l1_bOn why=$($l1_s.why)"
if ($l1_s.how -eq 'gamma' -and $l1_gammaOk) { Check 'the screen''s colour table is warm (less blue)' ($l1_bOn -lt $l1_b0 - 2000) }
[L1]::Shot("$out\l1-night-on.png")
Check 'quick settings is told it is on' (WaitFor { L1Said 'quick.changed' { param($d) $d.what -eq 'nightLight' -and $d.nightLight.on -eq $true } } 6)
if ($l1_hasRec) { Check 'Windows'' own record now says on too (for when Explorer is back)' ((Ask @{ do = 'quick.nightlight.parse'; hex = (L1Hex (Get-ItemProperty -LiteralPath $l1_stKey).Data) }).data.on -eq $true) }
$l1_a = Ask @{ do = 'nightlight.set'; strength = 80 }; Start-Sleep -Milliseconds 800; $l1_b80 = L1Blue
if ($l1_s.how -eq 'gamma' -and $l1_gammaOk) { Check 'a stronger setting glides warmer at once' ($l1_b80 -lt $l1_bOn) }
$l1_a = Ask @{ do = 'nightlight.set'; on = $false; fade = 2000 }
Check 'and off: it fades out' (WaitFor { $l1_x = (Ask @{ do = 'nightlight.state' }).data; $l1_x.level -eq 0 -and -not $l1_x.fading } 8)
$l1_r2 = @((Ask @{ do = 'nightlight.ramp' }).data)[0]
Check 'the screen''s colours are exactly as they were' (-not $l1_r2.read -or ($l1_r2.r -eq @($l1_r0)[0].r -and $l1_r2.b -eq @($l1_r0)[0].b -and $l1_r2.mid -eq @($l1_r0)[0].mid))
# a schedule that is on now: it comes on by itself
$l1_from = (Get-Date).AddMinutes(-5).ToString('HH:mm'); $l1_to = (Get-Date).AddHours(1).ToString('HH:mm')
$l1_a = Ask @{ do = 'nightlight.set'; schedule = 'hours'; from = $l1_from; to = $l1_to; fade = 1500 }
Check 'a schedule that has started switches it on at once' ($l1_a.ok -and $l1_a.data.nightLight.on -eq $true -and $l1_a.data.nightLight.next.on -eq $false)
Check 'and the colours warm' (WaitFor { (Ask @{ do = 'nightlight.state' }).data.level -eq 1 } 6)
$l1_a = Ask @{ do = 'nightlight.set'; schedule = 'off'; on = $false; fade = 1000 }
Check 'schedule off and night light off again' (WaitFor { $l1_x = (Ask @{ do = 'nightlight.state' }).data; $l1_x.level -eq 0 -and $l1_x.on -eq $false -and $l1_x.schedule -eq 'off' } 6)
$script:afterHandBack += {
    # with Explorer back (our shell asleep, its colours handed back): does Windows' own night light warm the Sandbox's screen at all?
    $l1_e0 = [L1]::Blue(); $l1_eb = (Get-ItemProperty -LiteralPath $l1_stKey).Data
    $l1_on = New-Object System.Collections.Generic.List[byte]; $l1_on.AddRange([byte[]]$l1_eb)
    if ($l1_on.Count -gt 24 -and $l1_on[23] -ne 0x10) { $l1_on.InsertRange(23, [byte[]](0x10, 0x00)); $l1_on[18] = [byte]($l1_on[18] + 2) } <# 10 00 after the inner record's start; its length two more #>
    Set-ItemProperty -LiteralPath $l1_stKey Data ([byte[]]$l1_on.ToArray()) -Type Binary; Start-Sleep 8; $l1_e1 = [L1]::Blue()
    Note "with Explorer: Windows' record on, blue at the top of the colour table $l1_e0 -> $l1_e1"
    Note ('with Explorer, the night light part (Windows.Shell.BlueLightReduction.dll) is loaded by: ' + ((Get-Process | Where-Object { try { $_.Modules.ModuleName -contains 'Windows.Shell.BlueLightReduction.dll' } catch { $false } } | ForEach-Object { $_.ProcessName }) -join ', '))
    Set-ItemProperty -LiteralPath $l1_stKey Data $l1_eb -Type Binary
}

# ---------------- 2. Keyboard layouts ----------------
$l1_k0 = (Ask @{ do = 'keyboard.list' }).data; Note ("keyboards at the start: " + (@($l1_k0.layouts) | ForEach-Object { "$($_.tag) $($_.layout)" }) -join ', ')
Check 'keyboard.list answers with no Explorer' (@($l1_k0.layouts).Count -ge 1)
$l1_a = Ask @{ do = 'keyboard.add'; layout = '0407:00000407' }
Check 'adding German works for real' ($l1_a.ok -and $l1_a.data.done -and -not $l1_a.data.dry)
$l1_k1 = (Ask @{ do = 'keyboard.list' }).data
Check 'and it is in the list' ([bool](@($l1_k1.layouts) | Where-Object { $_.id -eq '0407:00000407' }))
Check 'Windows'' own list agrees (Get-WinUserLanguageList)' ((Get-WinUserLanguageList).InputMethodTips -contains '0407:00000407')
Check 'quick settings hears there are two now' (WaitFor { (Ask @{ do = 'quick.state' }).data.keyboard.many -eq $true } 4)
$l1_wp = Start-Process "$run\WinPoke.exe" -ArgumentList 'L1' -PassThru
$l1_win = $null; [void](WaitFor { $l1_tt = Ask @{ do = 'windows' }; $script:l1_win = @($l1_tt.data) | Where-Object { $_.title -eq 'L1-WIN' } | Select-Object -First 1; [bool]$script:l1_win } 10)
if ($l1_win) {
    $l1_h = [IntPtr][long]$l1_win.hwnd; [void](Ask @{ do = 'window.focus'; hwnd = $l1_win.hwnd }); Start-Sleep 1
    Note ("in front: " + ([L1]::GetForegroundWindow() -eq $l1_h) + ", its layout 0x" + ([L1]::Layout($l1_h)).ToString('X4'))
    $l1_a = Ask @{ do = 'keyboard.switch'; layout = '0407:00000407' }; Note ("switch to German: " + ($l1_a.data | ConvertTo-Json -Compress) + " " + $l1_a.error); Start-Sleep 1
    Check 'keyboard.switch: the app in front types German' ($l1_a.ok -and (WaitFor { [L1]::Layout($l1_h) -eq 0x0407 } 4))
    Check 'and the bar''s key is told (DEU)' (WaitFor { L1Said 'quick.changed' { param($d) $d.what -eq 'keyboard' -and $d.keyboard.current.tag -eq 'DEU' } } 5)
    [void](Ask @{ do = 'window.focus'; hwnd = $l1_win.hwnd }); Start-Sleep -Milliseconds 500
    $l1_a = Ask @{ do = 'keyboard.switch'; layout = $l1_k0.layouts[0].id }; Note ("switch back: " + ($l1_a.data | ConvertTo-Json -Compress) + " " + $l1_a.error + "; in front: " + ([L1]::GetForegroundWindow() -eq $l1_h)); Start-Sleep 1
    Check 'and back' (WaitFor { [L1]::Layout($l1_h) -eq [Convert]::ToInt32($l1_k0.layouts[0].id.Substring(0, 4), 16) } 4)
    # Windows + Space, our own list: hold Windows, Space, a picture, let go
    Note ("before Windows + Space: " + ((@((Ask @{ do = 'keyboard.list' }).data.layouts) | ForEach-Object { $_.tag + $(if ($_.current) { '*' } else { '' }) }) -join ', ') + ", in front 0x" + ([L1]::Layout($l1_h)).ToString('X4'))
    $l1_lay1 = [L1]::Layout($l1_h); $l1_before = [L1]::Visible(); [L1]::Down(0x5B); [L1]::Down(0x20); [L1]::Up(0x20); Start-Sleep -Milliseconds 700
    $l1_pick = @([L1]::Visible() | Where-Object { $_ -like "*|$l1_corePid|Keyboard layout" })
    [L1]::Shot("$out\l1-winspace-ours.png"); [L1]::Up(0x5B); Start-Sleep 1
    Check 'Windows + Space shows our own list of layouts' ($l1_pick.Count -ge 1)
    Check 'and letting go of Windows switches to the next one' (WaitFor { [L1]::Layout($l1_h) -ne $l1_lay1 } 4)
    Check 'the launcher did not open on the way (it was a combination)' (-not (@($script:events) | Where-Object { $_.ev -eq 'keys' -and $_.data.action -eq 'launcher' }))
    Check 'the list goes away' (WaitFor { -not @([L1]::Visible() | Where-Object { $_ -like "*|$l1_corePid|Keyboard layout" }) } 4)
    # and what Windows itself does with Windows + Space when we leave it alone (with no Explorer)
    [void](Ask @{ do = 'keyboard.own'; own = $false }); [void](Ask @{ do = 'window.focus'; hwnd = $l1_win.hwnd }); Start-Sleep 1
    $l1_lay0 = [L1]::Layout($l1_h); $l1_before = [L1]::Visible()
    [L1]::Down(0x5B); [L1]::Down(0x20); [L1]::Up(0x20); Start-Sleep -Milliseconds 900; $l1_after = [L1]::Visible(); [L1]::Shot("$out\l1-winspace-windows.png"); [L1]::Up(0x5B); Start-Sleep 1
    $l1_new = @($l1_after | Where-Object { $l1_before -notcontains $_ })
    Note ("Windows + Space left to Windows, no Explorer: layout 0x" + $l1_lay0.ToString('X4') + " -> 0x" + ([L1]::Layout($l1_h)).ToString('X4') + "; new windows: " + ($l1_new -join ' / '))
    [void](Ask @{ do = 'keyboard.own'; own = $true })
    [void](Ask @{ do = 'keyboard.switch'; layout = $l1_k0.layouts[0].id })
    Stop-Process -Id $l1_wp.Id -Force -ErrorAction SilentlyContinue
} else { Check 'a test window to type in opened' $false }
$l1_a = Ask @{ do = 'keyboard.remove'; layout = '0407:00000407' }; if (-not $l1_a.ok) { Note ("remove: " + $l1_a.error) }
Check 'removing German works for real' ($l1_a.ok -and $l1_a.data.done)
Start-Sleep 2
$l1_ids1 = (@((Ask @{ do = 'keyboard.list' }).data.layouts) | ForEach-Object { $_.id }) -join ','; $l1_ids0 = (@($l1_k0.layouts) | ForEach-Object { $_.id }) -join ','
Check 'and the list is as it was' ($l1_ids1 -eq $l1_ids0)
$l1_a = Ask @{ do = 'keyboard.remove'; layout = $l1_k0.layouts[0].id }; Check 'the last layout can''t be removed' ($l1_a.ok -eq $false)

# ---------------- 3. Safely remove ----------------
$l1_vhd = 'C:\ws\run\l1-test.vhdx'; $l1_in = "$env:TEMP\l1-in.txt"; $l1_out = "$env:TEMP\l1-out.txt"
Set-Content $l1_in "create vdisk file=$l1_vhd maximum=64 type=expandable`r`nselect vdisk file=$l1_vhd`r`nattach vdisk`r`ncreate partition primary`r`nformat quick fs=fat32 label=L1STICK`r`nassign letter=U" -Encoding ascii
Set-Content $l1_out "select vdisk file=$l1_vhd`r`ndetach vdisk" -Encoding ascii
diskpart /s $l1_in | Out-Null; Set-Content 'U:\note.txt' 'hello'
$l1_rm = @((Ask @{ do = 'drive.removable' }).data); Note ("drives that can come out: " + (($l1_rm | ForEach-Object { "$($_.letter): $($_.name) ($($_.kind))" }) -join ', '))
$l1_u = $l1_rm | Where-Object { $_.letter -eq 'U' }
if ($l1_u) {
    $l1_fs = [System.IO.File]::Open('U:\note.txt', 'Open', 'Read', 'Read')
    $l1_a = Ask @{ do = 'drive.eject'; letter = 'U' }
    Note ("eject with a file open: " + ($l1_a.data | ConvertTo-Json -Compress))
    Check 'with a file open, it is not taken out, and says so' ($l1_a.ok -and $l1_a.data.done -eq $false -and $l1_a.data.inUse)
    Check 'naming the program (PowerShell has it open)' ($l1_a.data.by -match 'PowerShell')
    Check 'the drive is still there' (Test-Path 'U:\note.txt')
    $l1_fs.Dispose(); Start-Sleep 1
    $l1_a = Ask @{ do = 'drive.eject'; letter = 'U' }
    Note ("eject with nothing open: " + ($l1_a.data | ConvertTo-Json -Compress))
    Check 'with nothing open: safe to remove' ($l1_a.ok -and $l1_a.data.done -eq $true -and $l1_a.data.safe)
    Check 'and the drive is gone' (WaitFor { -not (Test-Path 'U:\') } 8)
    Check 'the screen is told it was taken out' (WaitFor { L1Said 'drive.ejected' { param($d) $d.letter -eq 'U' } } 5)
} else {
    Note 'the Sandbox''s virtual drive is not one Windows lets be taken out (a virtual disk is not removable), so a real eject can''t be tried here'
    $l1_a = Ask @{ do = 'drive.eject'; letter = 'U' }; Note ("eject asked anyway: " + $l1_a.error)
    Check 'asking to take it out is refused in plain words' ($l1_a.ok -eq $false -and $l1_a.error -match 'USB drive')
}
diskpart /s $l1_out 2>$null | Out-Null; Remove-Item $l1_vhd, $l1_in, $l1_out -Force -ErrorAction SilentlyContinue
$l1_ev = Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-Kernel-PnP'; Id = 225 } -MaxEvents 3 -ErrorAction SilentlyContinue
Note ("Windows' own 'stopped the removal' events: " + (@($l1_ev) | ForEach-Object { $_.Message -replace '\s+', ' ' }) -join ' | ')

# ---------------- 4. Windows Update restart reminders ----------------
$l1_rr = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired'
$l1_had = Test-Path $l1_rr; if (-not $l1_had) { New-Item $l1_rr -Force | Out-Null }
$script:events.Clear(); [void](Ask @{ do = 'update.nag.check' })
$l1_shown = WaitFor { L1Said 'update.restart' { param($d) $d.show -eq $true -and $d.pending -eq $true } } 20
$l1_ns = (Ask @{ do = 'update.nag.state' }).data; Note ("update reminder: " + ($l1_ns | ConvertTo-Json -Compress))
if (-not $l1_shown -and ((Get-Date) - (Get-Process -Id $l1_corePid).StartTime).TotalMinutes -lt 3) { Note 'the shell started less than 3 minutes ago: the reminder rightly waits' }
else { Check 'a restart waiting: the calm notice is told to the screen' $l1_shown }
Check 'it knows a restart waits' ($l1_ns.pending -eq $true)
[void](Ask @{ do = 'update.nag.check' }); Start-Sleep 3; $script:events.Clear(); [void](Ask @{ do = 'update.nag.check' }); Start-Sleep 3
Check 'asked once: not again the same day' (-not (L1Said 'update.restart' { param($d) $d.show -eq $true }))
$l1_a = Ask @{ do = 'update.nag.answer'; answer = 'tonight'; hour = 3 }
Check '"Tonight at 3" is set for real' ($l1_a.ok -and $l1_a.data.tonight -match 'T03:00:00')
Check 'and kept' ((Ask @{ do = 'update.nag.state' }).data.tonight -match 'T03:00:00')
$l1_a = Ask @{ do = 'update.nag.answer'; answer = 'cancel' }; Check 'and cancelled' ($l1_a.ok -and -not (Ask @{ do = 'update.nag.state' }).data.tonight)
$l1_a = Ask @{ do = 'update.nag.answer'; answer = 'later' }; Check '"Later" is kept' ($l1_a.ok -and (Ask @{ do = 'update.nag.state' }).data.snoozed)
if (-not $l1_had) { Remove-Item $l1_rr -Force }
$script:events.Clear(); [void](Ask @{ do = 'update.nag.check' })
Check 'once no restart waits, the screen is told to take it away' (WaitFor { L1Said 'update.restart' { param($d) $d.pending -eq $false } } 20)
