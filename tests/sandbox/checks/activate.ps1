# Opening apps, links, files and "Open with" with no Explorer: every kind opens cleanly, and no Windows error comes after. Run inside
# Windows Sandbox by run.ps1 while the real shell core is the desktop and Explorer is gone. Uses run.ps1's Ask, Check, Note and WaitFor.
# Closes everything it opens. Windows' own side (the same things with Explorer, and every way of asking Windows without it) is
# tests\sandbox\activate-run.ps1; together they are the comparison in SHELL-PLAN.md.
$ac_run = 'C:\ws\run\activate'; New-Item -ItemType Directory -Force $ac_run | Out-Null
$ac_poke = "$run\WinPoke.exe"; $SETTINGS = 'windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel'
function AcWin([string]$t) { @((Ask @{ do = 'windows' }).data) | Where-Object { $_.title -like $t } | Select-Object -First 1 }
# (the test is kept in a script variable: run.ps1's WaitFor names its own script block $f, which a local $f here would call forever)
function AcEvent([string]$name, [scriptblock]$test, [int]$sec = 5) { $script:ac_e = $null; $script:ac_name = $name; $script:ac_test = $test; [void](WaitFor { [void](Ask @{ do = 'hello' }); $script:ac_e = @($script:events) | Where-Object { $_.ev -eq $script:ac_name -and (& $script:ac_test $_.data) } | Select-Object -Last 1; [bool]$script:ac_e } $sec); if ($script:ac_e) { $script:ac_e.data } }
function AcTime([scriptblock]$what) { $t = [Diagnostics.Stopwatch]::StartNew(); $r = & $what; $script:ac_ms = [int]$t.ElapsedMilliseconds; $r }
function AcPkgProcs { @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -in 'SystemSettings', 'WinStore.App', 'ScreenClippingHost', 'CalculatorApp', 'Time', 'SecHealthUI', 'ApplicationFrameHost' }) }
# Windows' own error boxes: any new visible window of Windows' (not an app we opened) that shows up while a check runs
function AcBoxes($before) { @(@((Ask @{ do = 'windows' }).data) | Where-Object { $before -notcontains $_.hwnd -and $_.title -notlike 'WS-*' }) }

# 1. Links and apps Windows can only show with Explorer (Settings, the Store, the screen clip tool, Calculator, Clock, Security): ours
#    opens at once, and Windows is never asked (no hidden process of theirs starts, nothing waits 45 seconds, no late error).
$ac_pkg0 = AcPkgProcs | ForEach-Object { $_.Id }; $ac_w0 = @((Ask @{ do = 'windows' }).data | ForEach-Object { $_.hwnd })
foreach ($x in @(@('ms-settings:', 'winsettings', 'display'), @('ms-settings:display', 'winsettings', 'display'), @('ms-settings:windowsupdate-action', 'winsettings', 'update'), @('ms-settings:privacy-webcam', 'winsettings', 'privacy'),
        @('ms-settings:appsfeatures', 'winsettings', 'apps'), @('ms-windows-store://home', 'store', $null), @('ms-screenclip:', 'snip', $null), @('calculator:', 'calc', $null), @('ms-clock:', 'clock', $null), @('windowsdefender:', 'security', $null),
        @('ms-settings:network-wifi', 'winsettings', 'wifi'), @('ms-actioncenter:', 'notifications', $null))) {
    $script:events.Clear(); $a = AcTime { Ask @{ do = 'run.go'; text = $x[0] } }
    Check "run.go $($x[0]) opens ours ($($x[1])$(if ($x[2]) { ' ' + $x[2] })) at once ($script:ac_ms ms)" ($a.ok -and $a.data.done -and $a.data.handled -eq $x[1] -and $a.data.page -eq $x[2] -and $script:ac_ms -lt 500)
    $e = AcEvent 'apps.handled' { param($d) $d.app -eq $x[0] }; Check "  and the screen is told to open it (apps.handled)" ($e -and $e.handled -eq $x[1])
}
$a = AcTime { Ask @{ do = 'quick.open'; page = 'display' } }; Check "quick settings' Display button opens our own Display page at once ($script:ac_ms ms)" ($a.ok -and $a.data.handled -eq 'winsettings' -and $a.data.ownPage -eq 'display' -and $script:ac_ms -lt 500)
$a = AcTime { Ask @{ do = 'quick.open'; page = 'wifi' } }; Check "its Wi-Fi settings button opens our own Wi-Fi page at once ($script:ac_ms ms)" ($a.ok -and $a.data.handled -eq 'winsettings' -and $a.data.ownPage -eq 'wifi' -and $script:ac_ms -lt 500)
Start-Sleep 3
Check 'none of it started a hidden Windows app that can''t show' (-not (AcPkgProcs | Where-Object { $ac_pkg0 -notcontains $_.Id }))
$b = AcBoxes $ac_w0; Check 'and no Windows window or error box came up' ($b.Count -eq 0); if ($b) { Note ('windows that came up: ' + (($b | ForEach-Object { "$($_.title) ($($_.exe))" }) -join '; ')) }

# 2. What Windows opens itself with no Explorer: a link to a program, a file type, a Store-style app that is a plain window (by its app
#    id, its own link and its own file type), a text file, and "Open with". Each opens, its window shows, and Windows' answer is yes (never a late error in the log).
$cls = 'HKCU:\Software\Classes'
New-Item "$cls\wsactivate\shell\open\command" -Force | Out-Null; Set-ItemProperty "$cls\wsactivate" '(default)' 'URL:wsactivate'; Set-ItemProperty "$cls\wsactivate" 'URL Protocol' ''
Set-ItemProperty "$cls\wsactivate\shell\open\command" '(default)' "`"$ac_poke`" WS-ACT-LINK"
New-Item "$cls\.wsactivate" -Force | Out-Null; Set-ItemProperty "$cls\.wsactivate" '(default)' 'wsactivate.file'
New-Item "$cls\wsactivate.file\shell\open\command" -Force | Out-Null; Set-ItemProperty "$cls\wsactivate.file\shell\open\command" '(default)' "`"$ac_poke`" WS-ACT-FILE"
Set-Content "$ac_run\a.wsactivate" 'x' -Encoding ascii; Set-Content "$ac_run\a.txt" 'hello' -Encoding ascii

$script:events.Clear(); $a = AcTime { Ask @{ do = 'run.go'; text = 'wsactivate:hello' } }; $ac_t = $script:ac_ms
Check "a link to a plain program opens it (run.go wsactivate:, $ac_t ms)" ($a.ok -and $a.data.done -and $a.data.pid -gt 0 -and (WaitFor { [bool](AcWin 'WS-ACT-LINK-WIN') } 10))
$w = AcWin 'WS-ACT-LINK-WIN'; if ($w) { [void](Ask @{ do = 'window.close'; hwnd = $w.hwnd }) }; Start-Sleep 1; Get-Process WinPoke -ErrorAction SilentlyContinue | Stop-Process -Force

$a = AcTime { Ask @{ do = 'files.run'; path = "$ac_run\a.wsactivate"; verb = '' } }; $ac_t = $script:ac_ms
Check "a file opens with the program its type names (files.run, $ac_t ms)" ($a.ok -and $a.data.started -and (WaitFor { [bool](AcWin 'WS-ACT-FILE-WIN') } 10))
$w = AcWin 'WS-ACT-FILE-WIN'; if ($w) { [void](Ask @{ do = 'window.close'; hwnd = $w.hwnd }) }; Start-Sleep 1; Get-Process WinPoke -ErrorAction SilentlyContinue | Stop-Process -Force

# A packaged (Store-style) app that is a plain window: our own test package (..\testpkg.ps1; the Sandbox has almost no Store apps),
# started by its app id, by a link only it owns (wsactpkg:, the AppX way), and by a file type only it opens (.wsactpkg).
. "$kit\testpkg.ps1" "$ac_run\pkg" $ac_poke
if ($TestPkg) {
    Set-Content "$ac_run\a.wsactpkg" 'x' -Encoding ascii
    foreach ($x in @(@('by its app id', @{ do = 'apps.launch'; app = $TestPkg.aumid }, $TestPkg.aumid), @('by its own link (wsactpkg:)', @{ do = 'run.go'; text = 'wsactpkg:hello' }, 'wsactpkg:hello'), @('by a file only it opens (.wsactpkg)', @{ do = 'files.run'; path = "$ac_run\a.wsactpkg"; verb = '' }, "$ac_run\a.wsactpkg"))) {
        $ac_before = @(Get-Process | ForEach-Object { $_.Id }); $script:events.Clear(); $t = [Diagnostics.Stopwatch]::StartNew()
        $a = Ask $x[1]; $ac_t = [int]$t.ElapsedMilliseconds
        $ac_w = $null; [void](WaitFor { $script:ac_w = @((Ask @{ do = 'windows' }).data) | Where-Object { $ac_before -notcontains $_.pid -and $_.title -like '*-WIN' } | Select-Object -First 1; [bool]$script:ac_w } 15); $ac_wt = [int]$t.ElapsedMilliseconds
        Check "a packaged app that is a plain window opens $($x[0]): answered in $ac_t ms, its window in $ac_wt ms" ($a.ok -and -not $a.data.handled -and [bool]$ac_w)
        $ac_lo = AcEvent 'apps.launched' { param($d) $d.app -eq $x[2] -or $d.app -eq $x[1].text } 30
        Check "  and it is reported as working ($($ac_lo.how), $($ac_lo.ms) ms)" ($ac_lo -and $ac_lo.ok -eq $true); if ($ac_lo -and -not $ac_lo.ok) { Note "  reported: $($ac_lo.error)" }
        Note "packaged app $($x[0]): answer $ac_t ms, window $ac_wt ms, reported $($ac_lo.ms) ms by $($ac_lo.how)$(if ($ac_lo.seen) { ', seen opening' })"
        if ($ac_w) { [void](Ask @{ do = 'window.close'; hwnd = $ac_w.hwnd }) }; Start-Sleep 1; Get-Process WinPoke -ErrorAction SilentlyContinue | Where-Object { $ac_before -notcontains $_.Id } | Stop-Process -Force
    }
} else { Check "the test package registers in the Sandbox ($TestPkgError)" $false }

# A text file and "Open with". This Sandbox has no Notepad, and Windows' own "Open with" shows nothing in it even with Explorer
# (activate-run.ps1 measured both sides), so here they must answer cleanly, with no error and no error box; what shows is noted.
$ac_w0 = @((Ask @{ do = 'windows' }).data | ForEach-Object { $_.hwnd }); $ac_before = @(Get-Process | ForEach-Object { $_.Id })
$a = AcTime { Ask @{ do = 'files.run'; path = "$ac_run\a.txt"; verb = '' } }; $ac_t = $script:ac_ms
Check "a text file is handed to Windows cleanly with no Explorer (files.run, answered in $ac_t ms)" ($a.ok -and $ac_t -lt 3000)
$a2 = AcTime { Ask @{ do = 'files.run'; path = "$ac_run\a.txt"; verb = 'openas' } }; $ac_t2 = $script:ac_ms
Check "`"Open with`" is handed to Windows cleanly too (answered in $ac_t2 ms)" ($a2.ok -and $ac_t2 -lt 3000)
Start-Sleep 5; $b = AcBoxes $ac_w0
Note ('text file and Open with, what showed: ' + $(if ($b) { ($b | ForEach-Object { "$($_.title) ($($_.exe))" }) -join '; ' } else { 'nothing (as with Explorer in this Sandbox)' }))
Check '  and no Windows error box came up' (-not ($b | Where-Object { $_.cls -eq '#32770' -and $_.exe -match 'WorkstationShell' }))
@((Ask @{ do = 'windows' }).data) | Where-Object { $ac_w0 -notcontains $_.hwnd } | ForEach-Object { [void](Ask @{ do = 'window.close'; hwnd = $_.hwnd }) }
Get-Process | Where-Object { $ac_before -notcontains $_.Id -and $_.ProcessName -in 'notepad', 'Notepad', 'OpenWith' } | Stop-Process -Force -ErrorAction SilentlyContinue

# An older Store app with no stand-in of ours (Click to Do's helpers aside, Settings is the only one here and it is ours): checked with
# its manifest reading instead, on Windows' own Settings package (apps.kind).
$a = Ask @{ do = 'apps.kind'; what = $SETTINGS }; Check 'Windows'' Settings is read as an older Store app that only shows with Explorer (its manifest)' ($a.ok -and $a.data.needsExplorer -eq $true -and $a.data.cantShow -match 'older Store apps')
if ($TestPkg) { $a = Ask @{ do = 'apps.kind'; what = $TestPkg.aumid }; Check 'and the plain-window test package is not' ($a.ok -and $a.data.needsExplorer -eq $false -and -not $a.data.cantShow) }

# 3. Nothing Windows answered later was an error: the shell's log has no failed start from this check.
$ac_log = "$run\data\shell\shell.log"
Start-Sleep 2; $ac_bad = @(Get-Content $ac_log -ErrorAction SilentlyContinue | Where-Object { $_ -match 'launch ' -and $_ -match 'did not work|failed:' -and $_ -match 'wsactivate|wsactpkg|WsTest\.ActivateApp|ms-settings|ms-windows-store|ms-screenclip|calculator:|ms-clock|windowsdefender|a\.txt' })
Check 'the shell''s log has no failed or late-failed start from any of it' ($ac_bad.Count -eq 0); foreach ($l in $ac_bad) { Note "log: $l" }
Remove-Item "$cls\wsactivate", "$cls\.wsactivate", "$cls\wsactivate.file" -Recurse -Force -ErrorAction SilentlyContinue
if ($TestPkg) { Get-AppxPackage WsTest.ActivateApp | Remove-AppxPackage -ErrorAction SilentlyContinue }
