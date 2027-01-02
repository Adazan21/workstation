# Names start with ws_ so nothing of run.ps1 (its pipe reader and writer, $k, $p, $a...) is overwritten.
# Windows settings with no Explorer, for real (run by run.ps1 inside Windows Sandbox while our core is the shell): the screen size
# with "keep these changes?" (answered "go back", then left to go back by itself), the desktop picture, light and dark, the accent
# colour, a startup app switched off and on, a tiny test app installed here and then uninstalled through the shell, Storage Sense,
# the 24-hour clock, pointer speed, the microphone switch, and a Windows Update search (search only: nothing is installed).
# Everything is put back exactly as it was. Nothing here runs outside the Sandbox (run.ps1 stops first).
$ws_a = Ask @{ do = 'hello' }; Check 'the Windows settings part is loaded' ($ws_a.data.parts -contains 'winsettings')
function WsSaid([string]$ev, [scriptblock]$f) { [void](Ask @{ do = 'hello' }); [bool](@($script:events) | Where-Object { $_.ev -eq $ev -and (& $f $_.data) }) }
function WsReg([string]$key, [string]$name) { (Get-ItemProperty -Path $key -Name $name -ErrorAction SilentlyContinue).$name }
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class WsW {
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern bool SystemParametersInfo(uint a, uint b, string s, uint f);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern bool SystemParametersInfo(uint a, uint b, StringBuilder s, uint f);
    public static string Wallpaper() { var b = new StringBuilder(520); SystemParametersInfo(0x73, 520, b, 0); return b.ToString(); }
    public static void SetWallpaper(string p) { SystemParametersInfo(0x14, 0, p, 3); }
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, string l, uint f, uint t, out IntPtr r);
    public static void Tell(string what) { IntPtr r; SendMessageTimeout((IntPtr)0xFFFF, 0x1A, IntPtr.Zero, what, 2, 2000, out r); }
}
"@

# ---- Display: a new size, "go back", and going back by itself
$ws_d = (Ask @{ do = 'win.display' }).data; Check 'win.display answers in the real shell' ($ws_d -and $ws_d.test -eq $false -and @($ws_d.screens).Count -ge 1)
$ws_s = @($ws_d.screens)[0]; $ws_w0 = $ws_s.width; $ws_h0 = $ws_s.height
Note "display: $($ws_s.name) $($ws_w0)x$($ws_h0) at $($ws_s.hz) Hz, scale $($ws_s.scale)%, $(@($ws_s.sizes).Count) sizes"
$ws_other = @($ws_s.sizes) | Where-Object { -not ($_.width -eq $ws_w0 -and $_.height -eq $ws_h0) -and $_.width -ge 800 } | Select-Object -First 1
if (-not $ws_other) { Note 'display: the Sandbox offers only one size; size changes not tried' }
else {
    $script:events.Clear(); $ws_a = Ask @{ do = 'win.display.set'; screen = $ws_s.id; width = $ws_other.width; height = $ws_other.height }
    Check 'a new screen size is set for real' ($ws_a.ok -and $ws_a.data.done -and (WaitFor { $ws_n = @((Ask @{ do = 'win.display' }).data.screens)[0]; $ws_n.width -eq $ws_other.width -and $ws_n.height -eq $ws_other.height } 10))
    Check 'and "keep these changes?" is asked, 15 seconds' ($ws_a.data.keep.seconds -eq 15 -and (WsSaid 'win.display.keep' { param($d) $d.token -eq $ws_a.data.keep.token }))
    $ws_t = $ws_a.data.keep.token; $ws_a = Ask @{ do = 'win.display.keep'; token = $ws_t; keep = $false }
    Check 'Go back puts the size back' ($ws_a.ok -and (WaitFor { $ws_n = @((Ask @{ do = 'win.display' }).data.screens)[0]; $ws_n.width -eq $ws_w0 -and $ws_n.height -eq $ws_h0 } 15))
    Check 'and says so (win.display.undone, asked)' (WaitFor { WsSaid 'win.display.undone' { param($d) $d.token -eq $ws_t -and $d.why -eq 'asked' -and -not $d.error } } 10)
    $script:events.Clear(); $ws_a = Ask @{ do = 'win.display.set'; screen = $ws_s.id; width = $ws_other.width; height = $ws_other.height }; $ws_t = $ws_a.data.keep.token
    Check 'no answer: after 15 seconds it goes back by itself' (WaitFor { WsSaid 'win.display.undone' { param($d) $d.token -eq $ws_t -and $d.why -eq 'no-answer' } } 25)
    Check 'to exactly the size it had' (WaitFor { $ws_n = @((Ask @{ do = 'win.display' }).data.screens)[0]; $ws_n.width -eq $ws_w0 -and $ws_n.height -eq $ws_h0 } 10)
}
$ws_sc = @($ws_s.scales) | Where-Object { $_ -ne $ws_s.scale } | Select-Object -First 1
if ($ws_sc) {
    $ws_a = Ask @{ do = 'win.display.set'; screen = $ws_s.id; scale = $ws_sc }
    Check "the scale changes to $ws_sc% for real" ($ws_a.ok -and (WaitFor { @((Ask @{ do = 'win.display' }).data.screens)[0].scale -eq $ws_sc } 10))
    $ws_a = Ask @{ do = 'win.display.set'; screen = $ws_s.id; scale = $ws_s.scale }
    Check 'and back' ($ws_a.ok -and (WaitFor { @((Ask @{ do = 'win.display' }).data.screens)[0].scale -eq $ws_s.scale } 10))
} else { Note 'display: only one scale offered here' }

# ---- Personalisation: the desktop picture (made by the shell with no Explorer), light and dark, the accent
$ws_P = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'; $ws_DWM = 'HKCU:\Software\Microsoft\Windows\DWM'; $ws_ACC = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Accent'; $ws_DESK = 'HKCU:\Control Panel\Desktop'
$ws_save = @{ wall = [WsW]::Wallpaper(); style = WsReg $ws_DESK 'WallpaperStyle'; tile = WsReg $ws_DESK 'TileWallpaper'; apps = WsReg $ws_P 'AppsUseLightTheme'; sys = WsReg $ws_P 'SystemUsesLightTheme'
    pal = WsReg $ws_ACC 'AccentPalette'; menu = WsReg $ws_ACC 'AccentColorMenu'; start = WsReg $ws_ACC 'StartColorMenu'; acc = WsReg $ws_DWM 'AccentColor'; col = WsReg $ws_DWM 'ColorizationColor'; glow = WsReg $ws_DWM 'ColorizationAfterglow'; auto = WsReg $ws_DESK 'AutoColorization' }
$ws_l = (Ask @{ do = 'win.look' }).data; Check 'win.look answers' ([bool]$ws_l)
Check 'with no Explorer the shell does the desktop picture itself' ($ws_l.wallpaper.how -eq 'own')
$ws_pics = (Ask @{ do = 'win.look.pictures' }).data.pictures; $ws_pic = @($ws_pics | Where-Object { $_.path -ne $ws_save.wall })[0].path
if (-not $ws_pic) { $ws_pic = Get-ChildItem "$env:WINDIR\Web\Wallpaper" -Recurse -Include *.jpg | Select-Object -First 1 -ExpandProperty FullName }
if ($ws_pic) {
    $ws_a = Ask @{ do = 'win.look.set'; picture = $ws_pic; fit = 'fit' }
    Check 'a desktop picture is set for real' ($ws_a.ok -and (WaitFor { [WsW]::Wallpaper() -eq $ws_pic -or [WsW]::Wallpaper() -like '*wallpaper.jpg' } 5))
    Check 'with its fit (Windows'' "fit" style)' ((WsReg $ws_DESK 'WallpaperStyle') -eq '6')
    Check 'and the reading says so' ((Ask @{ do = 'win.look' }).data.wallpaper.fit -eq 'fit')
} else { Note 'no picture to try in the Sandbox' }
$script:events.Clear(); $ws_dark = [bool]$ws_l.appsDark
$ws_a = Ask @{ do = 'win.look.set'; appsDark = (-not $ws_dark); windowsDark = (-not $ws_l.windowsDark) }
Check 'light or dark is switched for real' ($ws_a.ok -and (WsReg $ws_P 'AppsUseLightTheme') -eq [int]$ws_dark -and (WsReg $ws_P 'SystemUsesLightTheme') -eq [int][bool]$ws_l.windowsDark)
Check 'and every app is told (the shell hears its own theme.changed)' (WaitFor { WsSaid 'theme.changed' { param($d) $d.what -eq 'colors' } } 5)
$ws_a = Ask @{ do = 'win.look.set'; accent = '#E81123' }
Check 'the accent colour is set for real' ($ws_a.ok -and ('{0:X8}' -f [uint32](WsReg $ws_DWM 'AccentColor')) -eq 'FF2311E8' -and (Ask @{ do = 'win.look' }).data.accent -eq '#E81123')
Check 'with its 8 shades for apps' (@(WsReg $ws_ACC 'AccentPalette').Count -eq 32)
# everything back exactly as it was
foreach ($ws_x in @(@($ws_P, 'AppsUseLightTheme', $ws_save.apps), @($ws_P, 'SystemUsesLightTheme', $ws_save.sys), @($ws_ACC, 'AccentColorMenu', $ws_save.menu), @($ws_ACC, 'StartColorMenu', $ws_save.start), @($ws_DWM, 'AccentColor', $ws_save.acc), @($ws_DWM, 'ColorizationColor', $ws_save.col), @($ws_DWM, 'ColorizationAfterglow', $ws_save.glow))) {
    if ($ws_x[2] -ne $null) { Set-ItemProperty $ws_x[0] $ws_x[1] $ws_x[2] -Type DWord } else { Remove-ItemProperty $ws_x[0] $ws_x[1] -ErrorAction SilentlyContinue }
}
if ($ws_save.pal) { Set-ItemProperty $ws_ACC 'AccentPalette' ([byte[]]$ws_save.pal) -Type Binary }
if ($ws_save.auto -ne $null) { Set-ItemProperty $ws_DESK 'AutoColorization' $ws_save.auto }
if ($ws_save.style -ne $null) { Set-ItemProperty $ws_DESK 'WallpaperStyle' $ws_save.style }; if ($ws_save.tile -ne $null) { Set-ItemProperty $ws_DESK 'TileWallpaper' $ws_save.tile }
[WsW]::SetWallpaper($ws_save.wall); [WsW]::Tell('ImmersiveColorSet')
Remove-Item "$run\data\shell\wallpaper.json" -ErrorAction SilentlyContinue
Check 'the picture, light/dark and accent are put back' ([WsW]::Wallpaper() -eq $ws_save.wall -and (WsReg $ws_P 'AppsUseLightTheme') -eq $ws_save.apps -and (WsReg $ws_DWM 'AccentColor') -eq $ws_save.acc)

# ---- A startup app switched off and on
$ws_RUN = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; $ws_APR = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
Set-ItemProperty $ws_RUN 'WsWinSetTest' 'C:\Windows\System32\cmd.exe /c exit'
$ws_it = @((Ask @{ do = 'win.startup.list' }).data.apps) | Where-Object { $_.entry -eq 'WsWinSetTest' } | Select-Object -First 1
Check 'a startup app is listed, on' ($ws_it -and $ws_it.on -and $ws_it.canSwitch)
if ($ws_it) {
    $ws_a = Ask @{ do = 'win.startup.set'; app = $ws_it.id; on = $false }
    Check 'switching it off writes Task Manager''s switch (03...)' ($ws_a.ok -and $ws_a.data.where -eq 'you' -and @(WsReg $ws_APR 'WsWinSetTest')[0] -eq 3)
    Check 'and the list says off' (-not (@((Ask @{ do = 'win.startup.list' }).data.apps) | Where-Object { $_.entry -eq 'WsWinSetTest' }).on)
    $ws_a = Ask @{ do = 'win.startup.set'; app = $ws_it.id; on = $true }
    Check 'and on again (02...)' ($ws_a.ok -and @(WsReg $ws_APR 'WsWinSetTest')[0] -eq 2)
}
Remove-ItemProperty $ws_RUN 'WsWinSetTest' -ErrorAction SilentlyContinue; Remove-ItemProperty $ws_APR 'WsWinSetTest' -ErrorAction SilentlyContinue

# ---- A tiny app installed here, then uninstalled through the shell (its own uninstaller runs)
$ws_dir = "$env:LOCALAPPDATA\WsTinyApp"; $ws_UN = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\WsTinyApp'
New-Item -ItemType Directory -Force $ws_dir | Out-Null; Set-Content "$ws_dir\tiny.txt" 'tiny' -Encoding ascii
Set-Content "$ws_dir\uninstall.cmd" "@echo off`r`nreg delete HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\WsTinyApp /f`r`ndel /q `"$ws_dir\tiny.txt`"`r`n" -Encoding ascii
New-Item $ws_UN -Force | Out-Null; Set-ItemProperty $ws_UN 'DisplayName' 'WS Tiny Test App'; Set-ItemProperty $ws_UN 'Publisher' 'Workstation checks'; Set-ItemProperty $ws_UN 'DisplayVersion' '1.0'
Set-ItemProperty $ws_UN 'UninstallString' "`"$ws_dir\uninstall.cmd`""; Set-ItemProperty $ws_UN 'EstimatedSize' 4 -Type DWord
$ws_app = @((Ask @{ do = 'win.apps.list' }).data.apps) | Where-Object { $_.name -eq 'WS Tiny Test App' } | Select-Object -First 1
Check 'the installed test app is listed with its publisher, version and size' ($ws_app -and $ws_app.publisher -eq 'Workstation checks' -and $ws_app.version -eq '1.0' -and $ws_app.size -eq 4096)
if ($ws_app) {
    $script:events.Clear(); $ws_a = Ask @{ do = 'win.apps.uninstall'; app = $ws_app.id }
    Check 'uninstalling runs its own uninstaller' ($ws_a.ok -and $ws_a.data.started)
    Check 'and the shell tells when it is gone' (WaitFor { WsSaid 'win.apps.removed' { param($d) $d.app -eq $ws_app.id -and $d.ok } } 30)
    Check 'it is no longer listed' (-not (@((Ask @{ do = 'win.apps.list' }).data.apps) | Where-Object { $_.name -eq 'WS Tiny Test App' }))
}
Remove-Item $ws_UN -Force -ErrorAction SilentlyContinue; Remove-Item $ws_dir -Recurse -Force -ErrorAction SilentlyContinue

# ---- Small ones: Storage Sense, the 24-hour clock, pointer speed, the microphone switch (each switched and put back)
$ws_sg = (Ask @{ do = 'win.storage' }).data; Check 'win.storage answers' ($ws_sg -and @($ws_sg.drives).Count -ge 1)
$ws_on = $ws_sg.sense -eq 'on'; [void](Ask @{ do = 'win.storage.set'; sense = (-not $ws_on) }); Check 'Storage Sense switches' (((Ask @{ do = 'win.storage' }).data.sense -eq 'on') -eq (-not $ws_on))
[void](Ask @{ do = 'win.storage.set'; sense = $ws_on })
$ws_tm = (Ask @{ do = 'win.time' }).data; $ws_ft = WsReg 'HKCU:\Control Panel\International' 'sShortTime'; $ws_ft2 = WsReg 'HKCU:\Control Panel\International' 'sTimeFormat'; $ws_it2 = WsReg 'HKCU:\Control Panel\International' 'iTime'
[void](Ask @{ do = 'win.time.set'; hours24 = (-not $ws_tm.hours24) }); Check 'the 24-hour clock switches' ((Ask @{ do = 'win.time' }).data.hours24 -eq (-not $ws_tm.hours24))
Set-ItemProperty 'HKCU:\Control Panel\International' 'sShortTime' $ws_ft; Set-ItemProperty 'HKCU:\Control Panel\International' 'sTimeFormat' $ws_ft2; if ($ws_it2 -ne $null) { Set-ItemProperty 'HKCU:\Control Panel\International' 'iTime' $ws_it2 }; [WsW]::Tell('intl')
$ws_in = (Ask @{ do = 'win.input' }).data; $ws_sp = if ($ws_in.pointerSpeed -lt 20) { $ws_in.pointerSpeed + 1 } else { 19 }
[void](Ask @{ do = 'win.input.set'; pointerSpeed = $ws_sp }); Check 'pointer speed changes' ((Ask @{ do = 'win.input' }).data.pointerSpeed -eq $ws_sp)
[void](Ask @{ do = 'win.input.set'; pointerSpeed = $ws_in.pointerSpeed }); Check 'and goes back' ((Ask @{ do = 'win.input' }).data.pointerSpeed -eq $ws_in.pointerSpeed)
$ws_MIC = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone'; $ws_mv = WsReg $ws_MIC 'Value'
[void](Ask @{ do = 'win.privacy.set'; kind = 'microphone'; on = $false }); Check 'the microphone switch for apps goes off' ((WsReg $ws_MIC 'Value') -eq 'Deny')
if ($ws_mv) { Set-ItemProperty $ws_MIC 'Value' $ws_mv } else { Remove-ItemProperty $ws_MIC 'Value' -ErrorAction SilentlyContinue }

# ---- Windows Update: a search only (the Sandbox has no network, so "couldn't reach Microsoft" in plain words is a pass too)
$ws_u = $null; [void](WaitFor { $script:ws_u = Ask @{ do = 'win.update' }; [bool]$script:ws_u } 60)
Check 'win.update answers in the real shell' ($ws_u.ok -and $ws_u.data.test -eq $false); Note "update: $($ws_u.data.status), last looked $($ws_u.data.lastCheck)"
$script:events.Clear(); $ws_a = Ask @{ do = 'win.update.check' }; Check 'Look for updates starts a search' ($ws_a.ok -and $ws_a.data.started)
Check 'and the search ends with what it found, or a plain reason' (WaitFor { WsSaid 'win.update.changed' { param($d) $d.updates -ne $null -or ($d.error -and $d.error -notmatch '0x0') } } 300)
$ws_e = @($script:events) | Where-Object { $_.ev -eq 'win.update.changed' -and ($_.data.updates -ne $null -or $_.data.error) } | Select-Object -Last 1
Note ("update search: " + $(if ($ws_e.data.error) { $ws_e.data.error } else { "$($ws_e.data.found) found" }))
