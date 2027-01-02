# Names start with sa_ (and Sa for functions) so nothing of run.ps1 (its pipe reader and writer, $k, $p, $a...) is overwritten.
# Get apps, Windows Security and Windows Backup with no Explorer, for real (run by run.ps1 inside Windows Sandbox while our core is
# the shell): winget there or not (the Sandbox often has no winget and no network: both are said plainly), Defender's status
# against Windows' own reading, a real quick scan with its progress, the firewall, the backup status, a restore point if Windows
# allows one, and the launcher's Microsoft Store, Windows Security and Windows Backup opening our pages.
# Nothing here runs outside the Sandbox (run.ps1 stops first). Nothing is installed: winget only searches.

# Ask waits at most 10 seconds for an answer; these can take longer. The answer still comes, so keep reading until it does.
function SaLong($q, [int]$sec = 60) {
    $r = Ask $q; if ($r) { return $r }
    $sa_want = $script:id
    [void](WaitFor { [void](Ask @{ do = 'hello' }); $script:sa_hit = @($script:events) | Where-Object { $_.id -eq $sa_want } | Select-Object -First 1; [bool]$script:sa_hit } $sec)
    return $script:sa_hit
}
function SaSaid([string]$ev, [scriptblock]$f) { [void](Ask @{ do = 'hello' }); [bool](@($script:events) | Where-Object { $_.ev -eq $ev -and (& $f $_.data) }) }

$sa_a = Ask @{ do = 'hello' }; Check 'the sysapps part is loaded' ($sa_a.data.parts -contains 'sysapps')

# ---- Get apps: winget, present or not
$sa_st = (SaLong @{ do = 'store.state' } 30).data
Check 'store.state answers in the real shell' ($sa_st -and $sa_st.test -eq $false)
$sa_wg = Get-Command winget -ErrorAction SilentlyContinue
if (-not $sa_st.winget.present) {
    Note "winget: not in this Sandbox"
    Check 'no winget: it says so plainly, and how to get it' ($sa_st.winget.why -match "isn't on this PC" -and $sa_st.winget.how -match 'getwinget')
    Check 'and Windows agrees (no winget command here)' (-not $sa_wg)
    $sa_a = Ask @{ do = 'store.search'; query = 'notepad' }; Check 'no winget: a search says why, in plain words' ($sa_a.ok -eq $false -and $sa_a.error -match "isn't on this PC")
} else {
    Note "winget: $($sa_st.winget.version) at $($sa_st.winget.path)"
    Check 'winget is found where Windows has it' ([bool]$sa_wg)
    $sa_a = SaLong @{ do = 'store.search'; query = 'notepad++' } 120
    if ($sa_a.ok) { Check 'a search finds apps (the Sandbox is online)' (@($sa_a.data.results).Count -gt 0); Note "winget search: $(@($sa_a.data.results).Count) results" }
    else { Note "winget search: $($sa_a.error)"; Check 'offline: the search says so plainly, not a crash' ($sa_a.ok -eq $false -and $sa_a.error -match 'online|reach|too long|catalogue') }
    $sa_a = SaLong @{ do = 'store.updates' } 150; Check 'the updates list answers (or says plainly why not)' ($sa_a -and ($sa_a.ok -or $sa_a.error.Length -gt 0))
}

# ---- Windows Security: readings against Windows' own
$sa_sec = (SaLong @{ do = 'security.state' } 60).data
Check 'security.state answers' ($sa_sec -and $sa_sec.test -eq $false -and $sa_sec.verdict.title)
Note "security: $($sa_sec.verdict.title); $(@($sa_sec.verdict.fix | ForEach-Object { $_.level + ': ' + $_.title }) -join '; ')"
$sa_mp = Get-MpComputerStatus -ErrorAction SilentlyContinue
if ($sa_mp) {
    Check 'Defender''s running mode agrees with Get-MpComputerStatus' ($sa_sec.defender.mode -eq $sa_mp.AMRunningMode)
    Check 'real-time protection agrees' ($sa_sec.defender.realtime -eq $sa_mp.RealTimeProtectionEnabled)
    Check 'tamper protection agrees' ($sa_sec.defender.tamper -eq $sa_mp.IsTamperProtected)
} else { Note 'Get-MpComputerStatus gave nothing here' }
$sa_fw = Get-NetFirewallProfile -ErrorAction SilentlyContinue
if ($sa_fw) { foreach ($sa_p in @($sa_sec.firewall.profiles)) { $sa_w = $sa_fw | Where-Object { $_.Name -eq $sa_p.id }; if ($sa_w) { Check "the $($sa_p.id) firewall is $(if ($sa_p.on) { 'on' } else { 'off' }), as Windows says" ([bool]$sa_w.Enabled -eq [bool]$sa_p.on) } } }

# ---- a real quick scan, with progress
if ($sa_sec.defender.running) {
    $sa_end0 = (Get-MpComputerStatus -ErrorAction SilentlyContinue).QuickScanEndTime
    $script:events.Clear(); $sa_a = SaLong @{ do = 'security.scan'; kind = 'quick' } 30
    Check 'a quick scan starts' ($sa_a.ok -and $sa_a.data.started)
    if ($sa_a.ok) {
        Check 'progress comes while it scans (security.scan, scanning)' (WaitFor { SaSaid 'security.scan' { param($d) $d.step -eq 'scanning' -and $d.percent -ge 0 } } 20)
        $sa_a = Ask @{ do = 'security.state' }; Check 'the reading says a scan is running' ($sa_a.data.scanning.step -eq 'scanning' -or (SaSaid 'security.scan' { param($d) $d.step -ne 'scanning' }))
        Check 'the scan finishes (within 20 minutes)' (WaitFor { SaSaid 'security.scan' { param($d) $d.step -eq 'done' -or $d.step -eq 'failed' } } 1200)
        $sa_done = @($script:events) | Where-Object { $_.ev -eq 'security.scan' -and $_.data.step -ne 'scanning' } | Select-Object -Last 1
        Note "scan: $($sa_done.data.step) in $($sa_done.data.seconds) s, threats $($sa_done.data.threats), asked as administrator: $($sa_done.data.asked), error: $($sa_done.data.error)"
        Check 'it finished without an error, at 100%' ($sa_done.data.step -eq 'done' -and $sa_done.data.percent -eq 100)
        Check 'a fresh Sandbox has no threats' ($sa_done.data.threats -eq 0)
        Check 'Defender itself says a quick scan just ended' ((Get-MpComputerStatus).QuickScanEndTime -ne $sa_end0)
        Check 'progress never said 100% before the end' (-not (@($script:events) | Where-Object { $_.ev -eq 'security.scan' -and $_.data.step -eq 'scanning' -and $_.data.percent -ge 100 }))
    }
    $script:events.Clear(); $sa_a = Ask @{ do = 'security.update' }
    if ($sa_a.ok) { [void](WaitFor { SaSaid 'security.update' { param($d) $d.step -ne 'updating' } } 180); $sa_u = @($script:events) | Where-Object { $_.ev -eq 'security.update' -and $_.data.step -ne 'updating' } | Select-Object -Last 1; Note "definitions update: $($sa_u.data.step) $($sa_u.data.error)"; Check 'a definitions update ends, done or with a plain reason (offline)' ($sa_u -and ($sa_u.data.step -eq 'done' -or $sa_u.data.error.Length -gt 0)) }
} else {
    Note 'Defender is not running in this Sandbox: no scan'
    $sa_a = SaLong @{ do = 'security.scan'; kind = 'quick' } 30; Check 'a scan with Defender off is refused in plain words' ($sa_a.ok -eq $false -and $sa_a.error -match "isn't running")
}

# ---- Windows Backup
$sa_b = (SaLong @{ do = 'backup.state' } 60).data
Check 'backup.state answers' ($sa_b -and $sa_b.test -eq $false -and $sa_b.verdict.title)
Check 'Desktop, Documents and Pictures where Windows says they are' ((@($sa_b.onedrive.folders) | ForEach-Object { $_.path }) -join '|' -eq ([Environment]::GetFolderPath('Desktop') + '|' + [Environment]::GetFolderPath('MyDocuments') + '|' + [Environment]::GetFolderPath('MyPictures')))
Note "backup: OneDrive $($sa_b.onedrive.on) (installed $($sa_b.onedrive.installed)), File History $($sa_b.fileHistory.state), last restore point $($sa_b.restore.last.when) $($sa_b.restore.last.name); $($sa_b.verdict.title)"
$sa_before = $sa_b.restore.last.when
$sa_a = SaLong @{ do = 'backup.restorepoint'; name = 'Workstation Sandbox check' } 300
if ($sa_a.ok) {
    Note "restore point: made $($sa_a.data.made) $($sa_a.data.why)"
    Check 'a restore point is made, or Windows skipping it is said plainly' ($sa_a.data.made -or $sa_a.data.why -match 'skipped')
    if ($sa_a.data.made) { Check 'and the event log has it' ([bool](Get-WinEvent -FilterHashtable @{ LogName = 'Application'; Id = 8194 } -MaxEvents 1 -ErrorAction SilentlyContinue | Where-Object { $_.Message -match 'Workstation Sandbox check' })) }
} else { Note "restore point: $($sa_a.error)"; Check 'no restore point allowed here (system protection off): said plainly' ($sa_a.error -match 'System protection is off|said no|couldn''t make') }

# ---- the launcher: Windows' Store, Security and Backup (or ours, where the Sandbox lacks them) open our pages
$sa_apps = (SaLong @{ do = 'apps.list' } 60).data
$sa_list = if ($sa_apps.apps) { @($sa_apps.apps) } else { @($sa_apps) }
foreach ($sa_sp in 'store', 'security', 'backup') {
    $sa_x = $sa_list | Where-Object { $_.special -eq $sa_sp } | Select-Object -First 1
    Check "the launcher has $sa_sp (Windows' or ours)" ([bool]$sa_x)
    if ($sa_x) { $sa_a = Ask @{ do = 'apps.launch'; app = $sa_x.id }; Check "opening $($sa_x.name) answers handled: $sa_sp (our page, nothing started)" ($sa_a.ok -and $sa_a.data.handled -eq $sa_sp) }
}
