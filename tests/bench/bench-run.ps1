# The benchmark: Windows' own desktop parts against ours, timed the same way (runs inside Windows Sandbox at sign-in: bench.wsb, kit made
# by tests\bench\prepare.cmd). kit\mode.txt says which side this run measures:
#   windows  Explorer as Windows has it: Start, File Explorer, Settings, the taskbar, quick settings, notifications, snip, Alt+Tab
#   ours     the real Workstation screen as the whole desktop (installed as Setup does, Explorer taken away, as tests\sandbox\real-run.ps1)
# Every part is pressed or clicked for real, kit\times (default 10) times, and timed by watching the screen (Bench.cs says how). Then the
# memory and processor time each side uses when nothing happens. Results go to C:\ws\results (sandbox\results-bench on the PC):
# times.csv (every reading), summary.txt (medians and spread), memory.txt, results.txt (notes), and a few screenshots.
# Nothing here runs outside the Sandbox.
$ErrorActionPreference = 'Continue'
$kit = 'C:\ws\kit'; $out = 'C:\ws\results'; $run = 'C:\ws\run'; $log = "$out\results.txt"
New-Item -ItemType Directory -Force $out, $run | Out-Null
Set-Content $log "started $(Get-Date -Format s)" -Encoding utf8
function Note([string]$s) { Add-Content $log ('note  ' + $s) -Encoding utf8 }
function WaitFor([scriptblock]$f, [int]$sec = 15) { $end = (Get-Date).AddSeconds($sec); while ((Get-Date) -lt $end) { if (& $f) { return $true }; Start-Sleep -Milliseconds 250 }; return [bool](& $f) }
if ($env:USERNAME -ne 'WDAGUtilityAccount') { Note 'not in Windows Sandbox: stopping without doing anything'; exit 1 }
$side = (Get-Content "$kit\mode.txt" -ErrorAction SilentlyContinue | Select-Object -First 1).Trim(); if (-not $side) { $side = 'windows' }
$times = 10; if (Test-Path "$kit\times.txt") { $times = [int](Get-Content "$kit\times.txt" | Select-Object -First 1) }
$only = @(); if (Test-Path "$kit\only.txt") { $only = @(Get-Content "$kit\only.txt" | Where-Object { $_.Trim() }) } <# a short run: only these parts #>
Note "side: $side; $times times each$(if ($only.Count) { '; only ' + ($only -join ', ') })"

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Path "$kit\BenchEye.dll" <# Bench.cs, built by prepare.cmd #>
Copy-Item "$kit\BenchApp.exe" $run -Force
Note "Windows $([Environment]::OSVersion.Version) build $((Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion').CurrentBuild); processors $([Environment]::ProcessorCount); screen $([System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width)x$([System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Height)"

function Shot([string]$name) {
    try { $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height; $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen(0, 0, 0, 0, $bmp.Size); $g.Dispose(); $bmp.Save("$out\$side-$name.png"); $bmp.Dispose() } catch { Note "screenshot $name failed: $($_.Exception.Message)" }
}
function Want([string]$what) { return $only.Count -eq 0 -or $only -contains $what }
function Tap([int]$vk) { [B]::Tap($vk); Start-Sleep -Milliseconds 60 }
function Combo([int[]]$vks) { foreach ($k in $vks) { [B]::Down($k); Start-Sleep -Milliseconds 25 }; for ($i = $vks.Count - 1; $i -ge 0; $i--) { [B]::Up($vks[$i]) }; Start-Sleep -Milliseconds 60 }
function Settle([int]$q = 400, [int]$max = 4000) { [void][B]::Quiet($q, $max) }
<# each stand-in its own program in its own folder (a\BenchA.exe...): Windows' taskbar groups windows of one program under one button, and
   our bar counts a program in a pinned app's folder as that app's #>
function Bench([string]$title, [int]$x, [int]$y, [int]$w, [int]$h, [string]$rgb, [string]$more = '') { $l = $title.Substring($title.Length - 1); $exe = "$run\$l\Bench$l.exe"; if (-not (Test-Path $exe)) { New-Item -ItemType Directory -Force "$run\$l" | Out-Null; Copy-Item "$run\BenchApp.exe" $exe }; $a = @($title, $x, $y, $w, $h, $rgb); if ($more) { $a += $more }; Start-Process $exe -ArgumentList $a -PassThru }
<# A still, maximised app behind everything (BENCH-BACK, BenchK.exe), on both sides: what is timed shows over an app, as it mostly does, and
   Workstation's 3D scene rests behind a window that covers it (Workstation.cs CheckCovered), so the screen is still before each press. #>
function Back { if (-not (Get-Process BenchK -ErrorAction SilentlyContinue)) { [void](Bench 'BENCH-BACK' 0 0 900 600 '20242c' 'max'); Start-Sleep 2 } }
function Kill-Bench { Get-Process BenchApp, BenchA, BenchB, BenchC, BenchD, BenchE -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep -Milliseconds 300 }
<# Quick Alt+Tab taps (parts alt-tap, alt-sweep): does a person's quick tap flash the switcher up? Two small windows at the top left
   (BENCH-D, BENCH-E: the switch itself changes only that corner), the still app behind; Alt let go 30, 45, 60 or 75 ms after the Tab
   (people's quick taps, from the Sandbox proof run), and held 400 ms: when the switcher itself is first seen, with nothing else on the
   screen (the bar) counted. Only a box in the
   middle of the screen, right of the windows, is watched: where both Windows' switcher and ours stand, and nothing else changes.
   Every tap goes to taps.csv. waits: ours only, the core's wait before the tiles show for each round (switcher.set wait; -1: as it is),
   each round timed held too (alt-tab-wait<ms>, part alt-sweep). #>
<# One request to our shell core over its pipe (the same as the pages' requests): its answer line, or ''. A fresh connection each time, closed
   after: the core writes every event to every open connection, and one nobody reads would fill up and hold it back. #>
function Core-Ask([string]$what) {
    if ($side -ne 'ours') { return '' }
    $c = $null
    try {
        $c = New-Object IO.Pipes.NamedPipeClientStream('.', 'workstation-shell', [IO.Pipes.PipeDirection]::InOut); $c.Connect(2000); $w = New-Object IO.StreamWriter($c); $r = New-Object IO.StreamReader($c)
        $id = 'b' + [Guid]::NewGuid().ToString('N').Substring(0, 8); $w.WriteLine("{`"id`":`"$id`",`"do`":`"$what`"}"); $w.Flush()
        $end = (Get-Date).AddSeconds(3); while ((Get-Date) -lt $end) { $l = $r.ReadLine(); if ($l -and $l.Contains($id)) { return $l } }; return ''
    } catch { return "pipe: $($_.Exception.Message)" } finally { if ($c) { $c.Dispose() } }
}
function Measure-Taps([int[]]$waits, [int]$reps = 8) {
    if (-not ((Want 'alt-tap') -or (Want 'alt-sweep'))) { return }
    Kill-Bench; Back; [void](Bench 'BENCH-D' 30 40 380 260 '16a085'); [void](Bench 'BENCH-E' 70 80 380 260 'd35400'); Start-Sleep 2
    <# each used once by hand, D then E, so both are known as used (Alt+Tab goes between them, never to the still app: with that maximised
       app in front, the eye was shown no new pictures after the switcher went, so the next press looked like no change at all) #>
    [B]::Click(200, 55); Start-Sleep -Milliseconds 400; [B]::Click(300, 250); Start-Sleep -Milliseconds 400; [B]::Move(1900, 300); Settle 600 5000
    $front = { $t = [B]::Title([B]::GetForegroundWindow()); if ($t -ne 'BENCH-D' -and $t -ne 'BENCH-E') { [B]::Click(300, 250); Start-Sleep -Milliseconds 300; [B]::Move(1900, 300); Settle 400 3000 } }
    $sb = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $bx = @([int]($sb.Width * 0.32), [int]($sb.Height * 0.40), [int]($sb.Width * 0.68), [int]($sb.Height * 0.60))
    if (-not (Test-Path "$out\taps.csv")) { Set-Content "$out\taps.csv" 'side,wait,hold,run,alt_up_ms,box_px,box_first_ms,pictures' -Encoding ascii }
    foreach ($w in $waits) {
        if ($w -ge 0) { $r = Bar "(() => { chrome.webview.postMessage('H' + JSON.stringify({ t: 'shell.do', id: 'bench-wait', do: 'switcher.set', wait: $w })) /* as the page's own host() sends it (link.js) */; return 1 })()"; Start-Sleep -Milliseconds 600 }
        $wl = if ($w -ge 0) { "$w" } elseif ($side -eq 'ours') { 'asis' } else { 'windows' }
        if (Want 'alt-sweep') { Measure-Part "alt-tab-wait$wl" 'hold:12+09' -tidy { [B]::Up(0x12); Start-Sleep -Milliseconds 300 } -timeout 4000 -quiet 500 -always }
        $line = "alt-tap wait $wl (box $($bx -join ',')):"
        foreach ($h in 30, 45, 60, 75, 400) {
            $px = @(); $firsts = @()
            for ($i = 1; $i -le $(if ($h -ge 400) { 10 } else { $reps }); $i++) {
                & $front; Settle 300 2500; $script:midSaid = ''
                $mid = if ($h -ge 400) { [Action]{ $script:midSaid = Core-Ask 'switcher.state'; if ($i -le 3) { Shot "held-$wl-$i" } } } else { $null }
                $t = [Dup]::Tap($h, $bx[0], $bx[1], $bx[2], $bx[3], 450, $mid)
                if ($h -ge 400) { Add-Content "$out\taps-held.txt" "$side wait $wl run $i box $($t[0]) px first $($t[1]) ms: $script:midSaid" -Encoding utf8 }
                Add-Content "$out\taps.csv" "$side,$wl,$h,$i,$($t[2]),$($t[0]),$($t[1]),$($t[3])" -Encoding ascii; $px += $t[0]; if ($t[1] -ge 0) { $firsts += $t[1] }
                Start-Sleep -Milliseconds 250
            }
            $fs = @($firsts | Sort-Object); $med = if ($fs.Count) { $fs[[int][Math]::Floor(($fs.Count - 1) / 2)] } else { -1 }
            if ($h -ge 400) { $line += "  HELD (Alt up at $h ms): the switcher itself first seen at $med ms (median of $($fs.Count) of $($px.Count); all: $($fs -join '/'))" }
            else { $line += "  Alt up at $h ms: box changed in $(@($px | Where-Object { $_ -ge 40 }).Count) of $reps (most px $(($px | Measure-Object -Maximum).Maximum); first seen $($fs -join '/'))" }
        }
        Add-Content "$out\summary.txt" "$side  $line" -Encoding utf8; Note "TAPS $line"
    }
    if ($side -eq 'ours' -and $waits -ne $null -and @($waits | Where-Object { $_ -ge 0 }).Count) { [void](Bar "(() => { chrome.webview.postMessage('H' + JSON.stringify({ t: 'shell.do', id: 'bench-wait', do: 'switcher.set', wait: -1 })); return 1 })()") }
    Kill-Bench
}

# The eye (Bench.cs): Windows' desktop duplication where there is one (exact present times), else GDI readings of the screen.
function Start-Eye {
    [B]::Setup(4)
    if ([Dup]::Start()) { Start-Sleep 2; Note "timing by $([Dup]::How): exact times of each new picture; each costs $([Math]::Round([Dup]::CostMs / [Math]::Max(1, [Dup]::Frames), 2)) ms to compare, on a thread of its own" }
    else { $p = 0; foreach ($st in 8, 4) { [B]::Setup($st); $p = [B]::Period(10); if ($p -le 6) { break } }; Note "no desktop duplication ($([Dup]::Why)): reading the screen with GDI, every $([B]::Step)th line, $([Math]::Round($p, 2)) ms a reading (times late by up to one reading)" }
}
# One part, timed $n times: $prep gets it ready (not timed), $what is done and timed (Bench.cs Timed), $tidy puts things back.
Set-Content "$out\times.csv" 'side,part,run,first_ms,settled_ms,pictures,ms_per_picture,pixels_changed,drawn_ms' -Encoding ascii
$script:sum = @()
function Measure-Part([string]$part, [string]$what, [scriptblock]$prep = {}, [scriptblock]$tidy = {}, [int]$timeout = 6000, [int]$quiet = 600, [int]$n = $times, [switch]$always) {
    if (-not $always -and -not (Want $part)) { return }
    $rows = @()
    for ($i = 1; $i -le $n; $i++) {
        try { & $prep } catch { Note "$part prep: $($_.Exception.Message)" }
        Settle 300 2500
        $w = [regex]::Replace($what, '\{(\w+)\}', { param($m) [string](Get-Variable $m.Groups[1].Value -Scope Script -ValueOnly) })
        $r = [B]::Timed($w, $timeout, $quiet)
        Add-Content "$out\times.csv" "$side,$part,$i,$($r[0]),$($r[1]),$($r[2]),$($r[3]),$($r[4]),$($r[5])" -Encoding ascii
        if ([Dup]::Ok) { Add-Content "$out\trace.txt" "$side $part $i (first $($r[0]), drawn $($r[5])): $([Dup]::Trace)" -Encoding ascii } <# every picture after the press: ms:changed from before:changed from the last #>
        $rows += , $r
        if ($i -eq 1) { Start-Sleep -Milliseconds 150; Shot $part }
        try { & $tidy } catch { Note "$part tidy: $($_.Exception.Message)" }
        Settle 400 3000
    }
    $ok = @($rows | Where-Object { $_[0] -ge 0 })
    $f = @($ok | ForEach-Object { $_[0] } | Sort-Object); $s = @($ok | ForEach-Object { $_[1] } | Sort-Object); $dr = @($ok | ForEach-Object { $_[5] } | Where-Object { $_ -ge 0 } | Sort-Object)
    $med = { param($a) if ($a.Count -eq 0) { -1 } elseif ($a.Count % 2) { $a[[int](($a.Count - 1) / 2)] } else { ($a[$a.Count / 2 - 1] + $a[$a.Count / 2]) / 2 } }
    $line = "{0,-22} first {1,6} ms (min {2}, max {3})   drawn {11,6} ms (min {12}, max {13})   settled {4,6} ms (min {5}, max {6})   1st run settled {7}   shown {8} of {9}   picture {10} ms" -f $part, (& $med $f), ($f | Select-Object -First 1), ($f | Select-Object -Last 1), (& $med $s), ($s | Select-Object -First 1), ($s | Select-Object -Last 1), $rows[0][1], $ok.Count, $n, [Math]::Round((($rows | ForEach-Object { $_[3] } | Measure-Object -Average).Average), 2), (& $med $dr), ($dr | Select-Object -First 1), ($dr | Select-Object -Last 1)
    Add-Content "$out\summary.txt" "$side  $line" -Encoding utf8; Note "TIMING $line"
}

# A frame strip of one more press (not counted): the first whole pictures after it, saved as strip-<side>-<part>-<ms>.png, and its trace
function Strip([string]$part, [string]$what, [scriptblock]$tidy = {}) {
    if (-not (Want $part) -or -not [Dup]::Ok) { return }
    Settle 400 3000; [Dup]::Kept.Clear(); [Dup]::Keep = 14
    $r = [B]::Timed($what, 3000, 600); [Dup]::Keep = 0; Start-Sleep -Milliseconds 100
    Note "STRIP $part (first $($r[0]), drawn $($r[5]), settled $($r[1])): $([Dup]::Kept.Count) pictures kept; trace $([Dup]::Trace)"
    $w = [Dup]::FullW; $h = [Dup]::FullH
    foreach ($kv in @([Dup]::Kept)) {
        try { $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppRgb); $d = $bmp.LockBits((New-Object System.Drawing.Rectangle 0, 0, $w, $h), [System.Drawing.Imaging.ImageLockMode]::WriteOnly, $bmp.PixelFormat); [Runtime.InteropServices.Marshal]::Copy($kv.Value, 0, $d.Scan0, $w * $h); $bmp.UnlockBits($d); $bmp.Save("$out\strip-$side-$part-$('{0:0000}' -f [int]$kv.Key).png"); $bmp.Dispose() } catch { Note "strip picture: $($_.Exception.Message)" }
    }
    [Dup]::Kept.Clear(); [GC]::Collect(); try { & $tidy } catch { }; Settle 400 3000
}

# ---------------------------------------------------------------------------------------------------------------- the same test things
# A folder of 2,000 files (10 of them named report-*), and a stand-in app in the Start menu and pinned.
$f2 = 'C:\bench\f2000'; New-Item -ItemType Directory -Force $f2 | Out-Null
for ($i = 1; $i -le 2000; $i++) { $nm = if ($i % 200 -eq 0) { 'report-{0:D4}.txt' -f $i } else { 'file-{0:D4}.txt' -f $i }; [IO.File]::WriteAllText("$f2\$nm", "bench $i") }
$progs = "$env:ProgramData\Microsoft\Windows\Start Menu\Programs"
function Shortcut([string]$path, [string]$title) { $d = "$run\" + $title.ToLower(); New-Item -ItemType Directory -Force $d | Out-Null; Copy-Item "$run\BenchApp.exe" "$d\BenchApp.exe" -Force; $s = (New-Object -ComObject WScript.Shell).CreateShortcut($path); $s.TargetPath = "$d\BenchApp.exe"; $s.Arguments = "$title 220 160 760 460 2a8f5a"; $s.WorkingDirectory = $d; $s.Save() } <# each in a folder of its own, as above #>

# ---------------------------------------------------------------------------------------------------------------- Windows' own side
if ($side -eq 'windows') {
    [void](WaitFor { [B]::OfClass('Shell_TrayWnd').Count -gt 0 } 60)
    # Bench Pin on Windows' taskbar: its own policy for taskbar pins (Windows 11 reads it when Explorer starts)
    Shortcut "$progs\Bench Pin.lnk" 'BENCH-PIN'
    $lay = "$env:ProgramData\bench-layout.xml"
    Set-Content $lay @"
<LayoutModificationTemplate xmlns="http://schemas.microsoft.com/Start/2014/LayoutModification" xmlns:defaultlayout="http://schemas.microsoft.com/Start/2014/FullDefaultLayout" xmlns:start="http://schemas.microsoft.com/Start/2014/StartLayout" xmlns:taskbar="http://schemas.microsoft.com/Start/2014/TaskbarLayout" Version="1">
  <CustomTaskbarLayoutCollection PinListPlacement="Replace">
    <defaultlayout:TaskbarLayout>
      <taskbar:TaskbarPinList>
        <taskbar:DesktopApp DesktopApplicationLinkPath="%ALLUSERSPROFILE%\Microsoft\Windows\Start Menu\Programs\Bench Pin.lnk" />
      </taskbar:TaskbarPinList>
    </defaultlayout:TaskbarLayout>
  </CustomTaskbarLayoutCollection>
</LayoutModificationTemplate>
"@ -Encoding utf8
    $pol = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\Explorer'; New-Item $pol -Force | Out-Null
    Set-ItemProperty $pol StartLayoutFile $lay; Set-ItemProperty $pol LockedStartLayout 1 -Type DWord
    Remove-Item 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Taskband' -Recurse -Force -ErrorAction SilentlyContinue
    Stop-Process -Name explorer -Force; [void](WaitFor { [B]::OfClass('Shell_TrayWnd').Count -gt 0 } 30)
    if (-not (Get-Process explorer -ErrorAction SilentlyContinue)) { Start-Process explorer.exe; [void](WaitFor { [B]::OfClass('Shell_TrayWnd').Count -gt 0 } 30) }
    Shortcut "$progs\Bench Poke.lnk" 'BENCH-POKE'
    Start-Sleep 25; Back; Settle 1000 10000
    $tray = [B]::OfClass('Shell_TrayWnd') | Select-Object -First 1
    Note "taskbar names: $([B]::Names($tray, 40))"
    Start-Eye
    Shot 'desktop'
    Note "motion here: Windows animates $([B]::Animates())"

    # Start: the Win key, then typing a name
    Measure-Part 'start-open' 'tap:5B' -tidy { Tap 0x1B }; Strip 'start-open' 'tap:5B' -tidy { Tap 0x1B }
    Measure-Part 'start-type' 'type:poke' -prep { Tap 0x5B; Start-Sleep -Milliseconds 300; Settle 400 3000 } -tidy { Tap 0x1B; Start-Sleep -Milliseconds 200; Tap 0x1B } -quiet 800
    Measure-Part 'start-enter-app' 'key:0D' -prep { Tap 0x5B; Start-Sleep -Milliseconds 300; Settle 300 3000; [B]::Type('poke'); Settle 600 4000 } -tidy { Kill-Bench } -timeout 8000

    # File Explorer: Win+E, a 2,000-file folder (typed into the address, as in ours), searching it
    $closeEx = { [B]::OfClass('CabinetWClass') | ForEach-Object { [B]::Close($_) }; Start-Sleep -Milliseconds 400 }
    Measure-Part 'files-open' 'combo:5B+45' -tidy $closeEx -timeout 8000
    $toFolder = { Combo 0x5B, 0x45; [void](WaitFor { [B]::OfClass('CabinetWClass').Count -gt 0 } 8); Settle 500 5000; Combo 0x11, 0x4C; Start-Sleep -Milliseconds 300; [B]::Type($f2) ; Start-Sleep -Milliseconds 300 }
    Measure-Part 'files-2000' 'key:0D' -prep $toFolder -tidy $closeEx -timeout 8000 -quiet 800
    Measure-Part 'files-search' 'typelast:report' -prep { & $toFolder; Tap 0x0D; Settle 800 8000; Combo 0x11, 0x46; Start-Sleep -Milliseconds 300; Settle 300 2000 } -tidy $closeEx -timeout 15000 -quiet 1000

    # Settings: Win+I, then System > Display
    $closeSet = { [B]::Titled('Settings') | Where-Object { [B]::Cls($_) -eq 'ApplicationFrameWindow' } | ForEach-Object { [B]::Close($_) }; Start-Sleep -Milliseconds 600 }
    Measure-Part 'settings-open' 'combo:5B+49' -tidy $closeSet -timeout 12000 -quiet 800
    # a page: Personalization (Windows Sandbox's Settings has no Display page: its screen is a remote one)
    $script:pers = '0,0'
    Measure-Part 'settings-page' 'click:{pers}' -prep {
        Combo 0x5B, 0x49; [void](WaitFor { [B]::Titled('Settings').Count -gt 0 } 10); Settle 800 6000
        $sw = [B]::Titled('Settings') | Select-Object -First 1; $d = [B]::Named($sw, 'Personali', $true, 3000)
        if ($d) { $script:pers = "$($d[0]),$($d[1])" } else { Note "Settings: no Personalization found" }
    } -tidy $closeSet -timeout 8000 -quiet 800
    # The taskbar: a pinned app, a running app's button, the preview on hover
    Kill-Bench; $script:pin = $null
    $p = [B]::Named($tray, 'Bench Pin', $true, 3000); if ($p) { $script:pin = "$($p[0]),$($p[1])"; Note "Bench Pin on the taskbar at $script:pin" } else { Note "Bench Pin is not on Windows' taskbar (the policy did not take)" }
    if ($script:pin) { Measure-Part 'bar-pinned-start' 'click:{pin}' -prep { [B]::Move(700, 400) } -tidy { Kill-Bench } -timeout 8000 }
    $ba = Bench 'BENCH-A' 80 80 700 500 c0392b; $bb = Bench 'BENCH-B' 420 220 700 500 2471a3; Start-Sleep 2; Settle 600 5000
    $bBtn = [B]::Named($tray, 'BenchB', $true, 4000); if (-not $bBtn) { Note "taskbar names now: $([B]::Names($tray, 40))" }; $script:bbtn = if ($bBtn) { "$($bBtn[0]),$($bBtn[1])" } else { $null }; Note "BENCH-B's taskbar button: $script:bbtn"
    if ($script:bbtn) {
        Measure-Part 'bar-running-front' 'click:{bbtn}' -prep { [B]::Click(150, 150); Start-Sleep -Milliseconds 300 } -timeout 5000
        Measure-Part 'bar-hover-preview' 'hover:{bbtn}' -prep { [B]::Move(700, 300); Settle 500 4000 } -tidy { [B]::Move(700, 300) } -timeout 5000 -quiet 800
    }
    # Alt+Tab (held: the switcher shows), three windows open
    $bc = Bench 'BENCH-C' 260 140 700 500 8e44ad; Start-Sleep 1
    Measure-Part 'alt-tab' 'hold:12+09' -tidy { [B]::Up(0x12); Start-Sleep -Milliseconds 300 } -timeout 4000 -quiet 500
    Kill-Bench
    Measure-Taps @(-1)

    # Quick settings, notifications and calendar, snip, Calculator (from Start, as in ours from the launcher)
    Measure-Part 'quick-settings' 'combo:5B+41' -tidy { Tap 0x1B } -timeout 5000
    Measure-Part 'notifications' 'combo:5B+4E' -tidy { Tap 0x1B } -timeout 5000
    Measure-Part 'snip' 'combo:5B+10+53' -tidy { Tap 0x1B; Start-Sleep -Milliseconds 300 } -timeout 5000
    $calc = Get-AppxPackage *WindowsCalculator* -ErrorAction SilentlyContinue; Note "Windows' Calculator here: $(if ($calc) { $calc.Version } else { 'not installed (Windows Sandbox has no Store apps)' })"
    Measure-Part 'calculator' 'key:0D' -prep { Tap 0x5B; Start-Sleep -Milliseconds 300; Settle 300 3000; [B]::Type('calculator'); Settle 600 4000 } -tidy { [B]::Titled('Calculator') | ForEach-Object { [B]::Close($_) }; Start-Sleep -Milliseconds 500; Tap 0x1B } -timeout 8000
}

# ---------------------------------------------------------------------------------------------------------------- our side
if ($side -eq 'ours') {
    Start-Eye <# now, while Explorer is still there: Windows.Graphics.Capture can't start capturing a screen without it (it keeps going after) #>
    # Install as Setup does and make the core this account's shell (tests\sandbox\real-run.ps1 steps 1 and 2)
    $inst = Join-Path $env:LOCALAPPDATA 'Programs\Workstation'; $app = "$inst\app"; $data = "$inst\data"
    New-Item -ItemType Directory -Force $inst, $data | Out-Null
    robocopy "$kit\app" $app /E /NFL /NDL /NJH /NJS /NP | Out-Null; robocopy "$kit\node" "$inst\node" /E /NFL /NDL /NJH /NJS /NP | Out-Null
    Set-Content "$data\prefs.json" '{"v":3,"setupDone":true,"updateCheck":false}' -Encoding ascii
    $pinDir = "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"; New-Item -ItemType Directory -Force $pinDir | Out-Null
    Shortcut "$pinDir\Bench Pin.lnk" 'BENCH-PIN'
    $core = "$app\WorkstationShell.exe"; & $core --install | Out-Null
    Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
    if (-not (WaitFor { Get-Process WorkstationShell -ErrorAction SilentlyContinue } 12)) {
        if (Get-Process explorer -ErrorAction SilentlyContinue) { Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' AutoRestartShell 0 -Type DWord; Stop-Process -Name explorer -Force; Start-Sleep 2 }
        Start-Process $core
    }
    [void](WaitFor { Get-Process Workstation -ErrorAction SilentlyContinue } 30); Start-Sleep 8
    # again with the test hooks (--dev), to find the bar's keys
    Get-Process Workstation -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 1
    $mx = $null; [void](WaitFor { -not [Threading.Mutex]::TryOpenExisting('Local\ClaudeWorkstation', [ref]$mx) } 5)
    Start-Process "$app\Workstation.exe" -ArgumentList '--shell', '--dev' -WorkingDirectory $app
    $devIn = "$data\dev.js"; $devOut = "$data\dev.out"
    function Dev([string]$js, [int]$sec = 20) {
        Remove-Item $devOut -ErrorAction SilentlyContinue; Set-Content $devIn $js -Encoding utf8
        if (-not (WaitFor { Test-Path $devOut } $sec)) { return $null }; Start-Sleep -Milliseconds 150; $t = Get-Content $devOut -Raw
        if ($t -like 'ERR*') { Note "dev error: $($t.Substring(0, [Math]::Min(300, $t.Length)))"; return $null }; try { return $t | ConvertFrom-Json } catch { return $t }
    }
    function Bar([string]$js) { return Dev ("//bar`n" + $js) }
    $bp = $null; [void](WaitFor { $script:bp = Bar '(() => { const a = window.__bar3d?.apps?.(); return { linked: a?.linked, keys: document.querySelectorAll("#shelf3d .k3").length, dpr: devicePixelRatio } })()'; $script:bp -and $script:bp.linked } 90)
    Note "bar page: $($bp | ConvertTo-Json -Compress)"; $dpr = if ($bp -and $bp.dpr) { [double]$bp.dpr } else { 1 }
    [void](Bar '(() => { window.__bar3d.fill(false); return 1 })()') <# windows are placed by hand here: "open apps full screen" off #>
    Shortcut "$progs\Bench Poke.lnk" 'BENCH-POKE' <# made after the core's first look, as an app installed later (real-run.ps1 step 8) #>
    [void](WaitFor { $x = Bar '(() => ({ n: window.__launcher?.items ? 1 : 0, open: window.__launcher?.open }))()'; $x } 20)
    Start-Sleep 20; Back; Settle 1000 10000
    $mo = Bar '(() => ({ reduced: matchMedia(''(prefers-reduced-motion:reduce)'').matches, lessmotion: document.body.classList.contains(''lessmotion''), calm: !!window.__ws?.prefs?.calm }))()'
    Note "motion here: Windows animates $([B]::Animates()); the bar's page: $($mo | ConvertTo-Json -Compress)"
    $f0 = [Dup]::Frames; Combo 0x5B, 0x41; Start-Sleep -Milliseconds 800; Tap 0x1B; Start-Sleep -Milliseconds 800; Note "the eye still sees, with Explorer gone: $([Dup]::Frames - $f0) pictures while quick settings opened and closed ($([Dup]::How))"
    Shot 'desktop'
    $fg = { [B]::GetForegroundWindow().ToInt64() }

    # the launcher (the Win key), then typing a name
    Measure-Part 'start-open' 'tap:5B' -tidy { Tap 0x1B }; Strip 'start-open' 'tap:5B' -tidy { Tap 0x1B }
    if (Want 'start-open') { $lt = Bar '({ presses: window.__lnTrace || [], zones: (window.__zoneLog || []).slice(-80), parked: window.__barwin?.parkedAll?.() ?? null, last: window.__barwin?.last?.() ?? null, now: performance.now() })'; if ($lt) { Set-Content "$out\ln-trace.json" ($lt | ConvertTo-Json -Depth 6 -Compress) -Encoding utf8; Note "the Win key timed hop by hop: $(@($lt.presses).Count) presses (ln-trace.json); parked now: $($lt.parked | ConvertTo-Json -Compress)" } }
    Measure-Part 'start-type' 'type:poke' -prep { Tap 0x5B; Start-Sleep -Milliseconds 300; Settle 400 3000 } -tidy { Tap 0x1B; Start-Sleep -Milliseconds 200; Tap 0x1B } -quiet 800
    Measure-Part 'start-enter-app' 'key:0D' -prep { Tap 0x5B; Start-Sleep -Milliseconds 300; Settle 300 3000; [B]::Type('poke'); Settle 600 4000 } -tidy { Kill-Bench } -timeout 8000

    # Files: Win+E, the 2,000-file folder typed into the address, searching it
    $closeF = { [B]::Titled(' - Files') | ForEach-Object { [B]::Close($_) }; Start-Sleep -Milliseconds 500 }
    Measure-Part 'files-open' 'combo:5B+45' -tidy $closeF -timeout 8000
    $toFolder = { Combo 0x5B, 0x45; [void](WaitFor { [B]::Titled(' - Files').Count -gt 0 } 8); Settle 500 5000; Combo 0x11, 0x4C; Start-Sleep -Milliseconds 300; [B]::Type($f2); Start-Sleep -Milliseconds 300 }
    Measure-Part 'files-2000' 'key:0D' -prep $toFolder -tidy $closeF -timeout 8000 -quiet 800
    Measure-Part 'files-search' 'typelast:report' -prep { & $toFolder; Tap 0x0D; Settle 800 8000; Combo 0x11, 0x46; Start-Sleep -Milliseconds 300; Settle 300 2000 } -tidy $closeF -timeout 15000 -quiet 1000

    # Settings: Win+I, then Display (our Windows settings window)
    $closeSet = { [B]::Titled('Settings') | Where-Object { [B]::Cls($_) -ne 'ApplicationFrameWindow' -and [B]::Title($_) -match 'Windows settings$| - Settings$|^Settings$' } <# ours is titled "Display - Windows settings" #> | ForEach-Object { [B]::Close($_) }; Start-Sleep -Milliseconds 600 }
    Measure-Part 'settings-open' 'combo:5B+49' -tidy $closeSet -timeout 12000 -quiet 800
    Note "after Win+I: $(([B]::Visible() | Where-Object { $_ -match 'Settings' }) -join ' ;; ')"
    # a page: Personalisation, from Display (where ours opens), as in Windows' from System
    $script:pers = '0,0'
    Measure-Part 'settings-page' 'click:{pers}' -prep {
        Combo 0x5B, 0x49; [void](WaitFor { [B]::Titled('Settings').Count -gt 0 } 10); Settle 800 6000
        $sw = [B]::Titled('Settings') | Select-Object -First 1; $d = [B]::Named($sw, 'Personali', $true, 3000)
        if ($d) { $script:pers = "$($d[0]),$($d[1])" } else { Note "Settings: no Personalisation found; names: $([B]::Names($sw, 60))" }
    } -tidy $closeSet -timeout 8000 -quiet 800
    # the bar: a pinned app, a running app's key
    $pinJs = '(() => { const a = window.__bar3d.apps(); return { pins: a.pins.map(p => { const b = document.querySelector(`#shelf3d .k3.pin3d[data-pin="${CSS.escape(p.key)}"]`), r = b?.getBoundingClientRect(); return { name: p.name, at: r ? [r.left, r.top, r.right, r.bottom] : null } }) } })()'
    Kill-Bench; $pn = $null; [void](WaitFor { $script:pn = Bar $pinJs; $script:pn -and @($script:pn.pins | Where-Object { $_.name -eq 'Bench Pin' -and $_.at }).Count } 20)
    $pa = @($pn.pins) | Where-Object { $_.name -eq 'Bench Pin' } | Select-Object -First 1
    if ($pa -and $pa.at) { $script:pin = "$([int](($pa.at[0] + $pa.at[2]) / 2 * $dpr)),$([int](($pa.at[1] + $pa.at[3]) / 2 * $dpr))"; Note "Bench Pin key at $script:pin"
        Measure-Part 'bar-pinned-start' 'click:{pin}' -prep { [B]::Move(700, 400) } -tidy { Kill-Bench } -timeout 8000 }
    else { Note "Bench Pin not on the bar: $($pn | ConvertTo-Json -Compress -Depth 4)" }
    $ba = Bench 'BENCH-A' 80 80 700 500 c0392b; $bb = Bench 'BENCH-B' 420 220 700 500 2471a3; Start-Sleep 2; Settle 600 5000
    $bh = [B]::Titled('BENCH-B') | Select-Object -First 1; $key = $null
    [void](WaitFor { $script:key = Bar "(() => { const r = document.querySelector('#shelf3d .k3.app[data-hwnd=""$bh""]')?.getBoundingClientRect(); return { key: r ? [r.left, r.top, r.right, r.bottom] : null } })()"; $script:key -and $script:key.key } 15)
    if (-not ($key -and $key.key)) { Note "BENCH-B's key: $((Bar '(() => ({ apps: window.__bar3d.apps().apps.map(a => a.title + "/" + a.hwnd + "/" + a.where), keys: [...document.querySelectorAll("#shelf3d .k3")].map(b => b.className + ":" + (b.dataset.hwnd || b.dataset.pin || b.id)) }))()') | ConvertTo-Json -Compress -Depth 4)" }
    if ($key -and $key.key) { $script:bbtn = "$([int](($key.key[0] + $key.key[2]) / 2 * $dpr)),$([int](($key.key[1] + $key.key[3]) / 2 * $dpr))"; Note "BENCH-B's key: $script:bbtn"
        Measure-Part 'bar-running-front' 'click:{bbtn}' -prep { [B]::Click(150, 150); Start-Sleep -Milliseconds 300 } -timeout 5000 } <# no hover preview: ours isn't merged yet #>
    else { Note "BENCH-B has no key on the bar" }
    $bc = Bench 'BENCH-C' 260 140 700 500 8e44ad; Start-Sleep 1
    Measure-Part 'alt-tab' 'hold:12+09' -tidy { [B]::Up(0x12); Start-Sleep -Milliseconds 300 } -timeout 4000 -quiet 500
    Kill-Bench
    Measure-Taps $(if (Want 'alt-sweep') { @(30, 45, 60, 80) } else { @(-1) })

    <# quick settings drawn by its page when the key comes (its parked copy switched off: quick.js park), then as it is (shown ready drawn) #>
    if (Want 'quick-settings-drawn') { [void](Bar '(window.__quick?.park?.(false) ?? "none")'); Start-Sleep 1; Measure-Part 'quick-settings-drawn' 'combo:5B+41' -tidy { Tap 0x1B } -timeout 5000; [void](Bar '(window.__quick?.park?.(true) ?? "none")'); Start-Sleep 2 }
    Measure-Part 'quick-settings' 'combo:5B+41' -tidy { Tap 0x1B } -timeout 5000
    Measure-Part 'notifications' 'combo:5B+4E' -tidy { Tap 0x1B } -timeout 5000
    <# each Win+A and Win+N timed hop by hop on one clock (the core, Workstation.exe, the bar's page: quick.js window.__qsTrace), for where the time goes #>
    if ((Want 'quick-settings') -or (Want 'notifications')) { $tr = Bar '(window.__qsTrace || [])'; if ($tr) { Set-Content "$out\qs-trace.json" ($tr | ConvertTo-Json -Depth 6 -Compress) -Encoding utf8; Note "quick settings and calendar timed hop by hop: $(@($tr).Count) presses (qs-trace.json)" } else { Note 'no hop timings from the bar page' } }
    Measure-Part 'snip' 'combo:5B+10+53' -tidy { Tap 0x1B; Start-Sleep -Milliseconds 300 } -timeout 5000
    Measure-Part 'calculator' 'key:0D' -prep { Tap 0x5B; Start-Sleep -Milliseconds 300; Settle 300 3000; [B]::Type('calculator'); Settle 600 4000 } -tidy { [B]::Titled('Calculator') | ForEach-Object { [B]::Close($_) }; Start-Sleep -Milliseconds 500 } -timeout 8000
}

# ---------------------------------------------------------------------------------------------------------------- memory and processor time at rest
# Twice: with the still app over the desktop (covered: how a desktop mostly is), then with nothing open (the bare desktop: Workstation's 3D
# scene moves). The eye is stopped first, so its own work isn't in the way. Graphics card use where Windows counts it per program.
function Measure-Idle([string]$label) {
    $names = if ($side -eq 'windows') { 'explorer', 'ShellExperienceHost', 'StartMenuExperienceHost', 'SearchHost', 'SearchApp', 'TextInputHost', 'ShellHost', 'Widgets', 'WidgetService', 'LockApp', 'ApplicationFrameHost', 'SystemSettings', 'RuntimeBroker', 'dllhost', 'sihost', 'ctfmon', 'SearchIndexer', 'dwm', 'msedgewebview2' }
             else { 'WorkstationShell', 'Workstation', 'WorkstationNotes', 'node', 'msedgewebview2', 'Media', 'Beat', 'Procs', 'Tunes', 'Sensors', 'Hands', 'Share', 'GameAsk', 'explorer', 'ShellExperienceHost', 'StartMenuExperienceHost', 'SearchHost', 'TextInputHost', 'ShellHost', 'ApplicationFrameHost', 'SystemSettings', 'RuntimeBroker', 'dllhost', 'sihost', 'ctfmon', 'SearchIndexer', 'dwm' }
    $ps0 = @{}; foreach ($p in Get-Process -ErrorAction SilentlyContinue | Where-Object { $names -contains $_.ProcessName }) { try { $ps0[$p.Id] = $p.TotalProcessorTime.TotalMilliseconds } catch { } }
    $t0 = Get-Date
    $gpu = @{}; try { $s = Get-Counter '\GPU Engine(*)\Utilization Percentage' -SampleInterval 2 -MaxSamples 25 -ErrorAction Stop; foreach ($set in $s) { foreach ($x in $set.CounterSamples) { if ($x.InstanceName -match 'pid_(\d+)_') { $k = [int]$Matches[1]; $gpu[$k] = [double]$gpu[$k] + $x.CookedValue / $s.Count } } } } catch { Note "no graphics card counters: $($_.Exception.Message)"; Start-Sleep 50 }
    $rest = 60 - ((Get-Date) - $t0).TotalSeconds; if ($rest -gt 0) { Start-Sleep -Seconds $rest }; $secs = ((Get-Date) - $t0).TotalSeconds
    $perf = @{}; foreach ($q in Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -ErrorAction SilentlyContinue) { $perf[[int]$q.IDProcess] = $q }
    $lines = @("$side, $label, memory and processor at rest ($([int]$secs) s with nothing happening; private working set as Task Manager shows it; private bytes; graphics card: all its engines added up, % of one)")
    $tot = @{}; $kinds = @{}; $owner = @{}; $all = @{}; foreach ($w in Get-CimInstance Win32_Process -ErrorAction SilentlyContinue) { $all[[int]$w.ProcessId] = $w }
    foreach ($w in $all.Values | Where-Object { $_.Name -eq 'msedgewebview2.exe' }) {
        $cl = [string]$w.CommandLine; $kinds[[int]$w.ProcessId] = if ($cl -match '--type=([\w-]+)') { $Matches[1] + $(if ($cl -match '--utility-sub-type=([\w.]+)') { ' ' + $Matches[1] } elseif ($cl -match '--extension-process') { ' extension' } else { '' }) } else { 'browser' } <# which part of the browser each one is #>
        $x = $w; for ($i = 0; $i -lt 6 -and $x -and $x.Name -eq 'msedgewebview2.exe'; $i++) { $x = $all[[int]$x.ParentProcessId] }; $owner[[int]$w.ProcessId] = if ($x) { [IO.Path]::GetFileNameWithoutExtension($x.Name) } else { 'gone' } <# whose browser: the program above its browser process #>
    }
    foreach ($p in Get-Process -ErrorAction SilentlyContinue | Where-Object { $names -contains $_.ProcessName } | Sort-Object ProcessName) {
        $cpu = try { if ($ps0.ContainsKey($p.Id)) { ($p.TotalProcessorTime.TotalMilliseconds - $ps0[$p.Id]) / ($secs * 10) } else { $null } } catch { $null }
        $ws = if ($perf.ContainsKey($p.Id)) { [Math]::Round($perf[$p.Id].WorkingSetPrivate / 1MB, 1) } else { -1 }
        $pb = [Math]::Round($p.PrivateMemorySize64 / 1MB, 1); $g = [Math]::Round([double]$gpu[$p.Id], 2)
        $lines += "  {0,-26} pid {1,6}  private working set {2,7} MB  private bytes {3,7} MB  processor {4} % of one core  graphics {5} %{6}" -f $p.ProcessName, $p.Id, $ws, $pb, $(if ($null -ne $cpu) { [Math]::Round($cpu, 3) } else { '?' }), $g, $(if ($kinds.ContainsKey($p.Id)) { '  (' + $kinds[$p.Id] + ', for ' + $owner[$p.Id] + ')' } else { '' })
        $n = $p.ProcessName; if ($owner.ContainsKey($p.Id)) { $n += ' for ' + $owner[$p.Id] }; if (-not $tot[$n]) { $tot[$n] = @(0, 0, 0, 0) }; $tot[$n] = @(($tot[$n][0] + [Math]::Max(0, $ws)), ($tot[$n][1] + $pb), ($tot[$n][2] + [double]$cpu), ($tot[$n][3] + $g))
    }
    $lines += '  totals by name:'; foreach ($k in $tot.Keys | Sort-Object) { $lines += "    {0,-24} {1,8} MB ws  {2,8} MB private  {3} % cpu  {4} % graphics" -f $k, [Math]::Round($tot[$k][0], 1), [Math]::Round($tot[$k][1], 1), [Math]::Round($tot[$k][2], 3), [Math]::Round($tot[$k][3], 2) }
    $mine = if ($side -eq 'ours') { $tot.Keys | Where-Object { $_ -match '^(WorkstationShell|Workstation|WorkstationNotes|node|Media|Beat|Procs|Tunes|Sensors|Hands|Share|GameAsk|msedgewebview2 for Workstation)$' } } else { $tot.Keys | Where-Object { $_ -ne 'dwm' -and $_ -notmatch '^msedgewebview2 for (?!SearchHost|explorer|StartMenuExperienceHost|ShellExperienceHost|Widgets)' } }
    $lines += "  the side's own total: {0} MB private working set, {1} MB private bytes ({2})" -f [Math]::Round(($mine | ForEach-Object { $tot[$_][0] } | Measure-Object -Sum).Sum, 1), [Math]::Round(($mine | ForEach-Object { $tot[$_][1] } | Measure-Object -Sum).Sum, 1), (($mine | Sort-Object) -join ', ')
    if ($side -eq 'windows') { $ws0 = $mine | Where-Object { $_ -notmatch '^msedgewebview2' }; $lines += "  without Search's WebView2: {0} MB private working set" -f [Math]::Round(($ws0 | ForEach-Object { $tot[$_][0] } | Measure-Object -Sum).Sum, 1) }
    $os = Get-CimInstance Win32_OperatingSystem; $lines += "  whole Sandbox in use: $([Math]::Round(($os.TotalVisibleMemorySize - $os.FreePhysicalMemory) / 1KB)) MB of $([Math]::Round($os.TotalVisibleMemorySize / 1KB)) MB"
    Add-Content "$out\memory-$side.txt" ($lines + '') -Encoding utf8
}
if (Want 'idle') {
    if ($side -eq 'ours') { <# the Files index reads a fresh drive once, after installing (in the background, ~4 minutes in this Sandbox; from then on it
        is loaded from disk at each start): rest is measured after that first reading, as on any PC after its first minutes #>
        $slog = Join-Path $env:LOCALAPPDATA 'Programs\Workstation\data\shell\shell.log'; $t0 = Get-Date
        while (((Get-Date) - $t0).TotalMinutes -lt 8 -and -not (Select-String -Path $slog -Pattern 'files index: .* read,' -Quiet -ErrorAction SilentlyContinue)) { Start-Sleep 5 }
        Note "the Files index's first reading was done $([int]((Get-Date) - $t0).TotalSeconds) s into the wait before resting ($((Select-String -Path $slog -Pattern 'files index: .* read,' -ErrorAction SilentlyContinue | Select-Object -First 1).Line))" }
    Note "visible windows before resting: $(([B]::Visible() | Select-Object -First 25) -join ' ;; ')"
    $left = @([B]::Titled(' - Files')) + @([B]::Titled('Windows settings')) + @([B]::Titled('Calculator')) + @([B]::Titled('File Explorer')) + @([B]::Titled('Settings') | Where-Object { [B]::Cls($_) -eq 'ApplicationFrameWindow' }) + @([B]::OfClass('CabinetWClass'))
    foreach ($h in $left | Where-Object { $_ } | Select-Object -Unique) { Note "closing a window left open: $([B]::Title($h))"; [B]::Close($h) }; Start-Sleep 2
    Kill-Bench; [Dup]::Stop(); Back; Start-Sleep 30; Measure-Idle 'covered by a still app'
    Get-Process BenchK -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 20; Shot 'bare-desktop'; Measure-Idle 'bare desktop'
    if ($side -eq 'ours') { <# where the pages' own memory goes (after the readings: asking wakes them a little) #>
        $pm = '(() => { const m = performance.memory || {}, mb = x => Math.round((x || 0) / 1048576); return { jsUsed: mb(m.usedJSHeapSize), jsTotal: mb(m.totalJSHeapSize), canvases: [...document.querySelectorAll(''canvas'')].map(c => c.width + ''x'' + c.height), images: document.images.length, nodes: document.getElementsByTagName(''*'').length, dpr: devicePixelRatio } })()'
        [void](Dev '(() => { window.__benchFc = 0; const f = () => { window.__benchFc++; requestAnimationFrame(f) }; requestAnimationFrame(f); return 1 })()'); Start-Sleep 3; $fc = Dev '(() => ({ frames: window.__benchFc, still: document.body.classList.contains(''still''), hidden: document.hidden }))()'
        Note "the desktop page at rest (idle, in sight): $($fc | ConvertTo-Json -Compress) frames in about 3 s (its scene keeps moving)"
        Note "the desktop page's own memory: $((Dev $pm) | ConvertTo-Json -Compress -Depth 4)"; Note "the bar page's own memory: $((Bar $pm) | ConvertTo-Json -Compress -Depth 4)"
        Note "the core's own memory: $(Core-Ask 'status')" }
}
if ($side -eq 'ours') { Copy-Item (Join-Path $env:LOCALAPPDATA 'Programs\Workstation\data\shell\shell.log') "$out\shell-core.log" -ErrorAction SilentlyContinue }
Note "visible windows at the end: $(([B]::Visible() | Select-Object -First 25) -join ' ;; ')"
Add-Content $log "done $(Get-Date -Format s)" -Encoding utf8
