# Names start with ea_ (and Ea for functions, the type EAW) so nothing of run.ps1 is overwritten. Named zz- so it runs after every
# other check: it starts every app there is, and whatever an app leaves behind can't disturb the others.
# Every app Start would show, listed and started with no Explorer (run by run.ps1 inside Windows Sandbox while our core is the shell):
# the core's list against Windows' own (Get-StartApps, the list Start itself reads), Store apps and Start Menu apps alike; then each one
# started through apps.launch as the launcher starts it, and what really came onto the screen compared with what the core said:
# a window showed (opened), or the core said plainly that it did not. An app said to be working that never showed anything is a
# failure. Each app is closed again before the next. Uninstallers are left alone. A request to run as administrator is cancelled.
Add-Type @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class EAW {
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
    [DllImport("user32")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    /// every top-level window really on the screen (shown, not cloaked, not tiny): "handle|pid|class|title"
    public static string[] Shown() {
        var l = new List<string>();
        EnumWindows((h, x) => {
            if (!IsWindowVisible(h)) return true; int c; if (DwmGetWindowAttribute(h, 14, out c, 4) == 0 && c != 0) return true;
            RECT r; GetWindowRect(h, out r); if (r.R - r.L < 40 || r.B - r.T < 40) return true;
            uint p; GetWindowThreadProcessId(h, out p); var t = new StringBuilder(200); GetWindowText(h, t, 200); var k = new StringBuilder(200); GetClassName(h, k, 200);
            l.Add(h.ToInt64() + "|" + p + "|" + k + "|" + t); return true;
        }, IntPtr.Zero);
        return l.ToArray();
    }
}
"@
$ea_keep = 'svchost|RuntimeBroker|dllhost|sihost|taskhostw|ctfmon|TextInputHost|SearchHost|SearchApp|StartMenuExperienceHost|ShellExperienceHost|WmiPrvSE|backgroundTaskHost|smartscreen|SecurityHealth|audiodg|MsMpEng|NisSrv|ApplicationFrameHost|WorkstationShell|Workstation|WorkstationNotes|DeskStandIn|msedgewebview2|SystemSettingsBroker|UserOOBEBroker|LockApp|csrss|winlogon|dwm|fontdrvhost|WUDFHost|CompPkgSrv|WindowsInternal|Widgets|wermgr|WerFault'
$ea_sess = (Get-Process -Id $PID).SessionId
function EaOurs { @(Get-Process WorkstationShell, Workstation -ErrorAction SilentlyContinue | ForEach-Object { [string]$_.Id }) }
function EaNewWins([string[]]$ea_b) { $ea_o = EaOurs; @([EAW]::Shown() | Where-Object { $ea_b -notcontains $_ -and $ea_o -notcontains ($_ -split '\|')[1] }) }
function EaWinName([string]$ea_w) { if (($ea_w -split '\|')[1] -eq '0') { return ($ea_w -split '\|', 4)[3] }; $ea_p =Get-Process -Id ([int]($ea_w -split '\|')[1]) -ErrorAction SilentlyContinue; "$(if ($ea_p) { $ea_p.ProcessName } else { '?' }) '$(($ea_w -split '\|', 4)[3])'" }
# closes what the app started: its windows' processes, then any other new process of this sign-in that isn't part of Windows
function EaTidy([int[]]$ea_pb) {
    Get-Process consent -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    foreach ($ea_w in @(EaNewWins $script:ea_before)) { [void][EAW]::SendMessage([IntPtr][long]($ea_w -split '\|')[0], 0x10, [IntPtr]::Zero, [IntPtr]::Zero) } <# WM_CLOSE, as the window's own x #>
    Start-Sleep -Milliseconds 700
    Get-Process | Where-Object { $ea_pb -notcontains $_.Id -and $_.SessionId -eq $ea_sess -and $_.ProcessName -notmatch "^($ea_keep)$" } | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500
}

# ---- 1. The list, against Windows' own
$ea_t0 = Get-Date; $ea_l = Ask @{ do = 'apps.list' }; $ea_ms = [int]((Get-Date) - $ea_t0).TotalMilliseconds
$ea_apps = @($ea_l.data.apps)
$ea_store = @($ea_apps | Where-Object { $_.kind -eq 'store' }); $ea_desk = @($ea_apps | Where-Object { $_.kind -eq 'desktop' })
Note "every app: $($ea_apps.Count) listed ($($ea_store.Count) Store apps, $($ea_desk.Count) from the Start Menu folders), from $($ea_l.data.source), read in $($ea_l.data.ms) ms, answered in $ea_ms ms"
$ea_win = $null; try { $ea_win = @(Get-StartApps -ErrorAction Stop) } catch { Note "Get-StartApps: $($_.Exception.Message)" }
if ($ea_win) {
    $ea_ids = @{}; foreach ($ea_a in $ea_apps) { $ea_ids[[string]$ea_a.id] = 1; if ($ea_a.aumid) { $ea_ids[[string]$ea_a.aumid] = 1 } }
    $ea_miss = @($ea_win | Where-Object { -not $ea_ids.ContainsKey([string]$_.AppID) })
    $ea_wids = @{}; foreach ($ea_w in $ea_win) { $ea_wids[[string]$ea_w.AppID] = 1 }
    $ea_extra = @($ea_apps | Where-Object { -not $ea_wids.ContainsKey([string]$_.id) -and -not ($_.aumid -and $ea_wids.ContainsKey([string]$_.aumid)) })
    Note "Windows' own Start list (Get-StartApps, no Explorer): $($ea_win.Count) apps; not on ours: $(if ($ea_miss.Count) { ($ea_miss | ForEach-Object { "$($_.Name) [$($_.AppID)]" }) -join '; ' } else { 'none' }); ours has beyond it: $(if ($ea_extra.Count) { ($ea_extra | ForEach-Object { "$($_.name) [$($_.id)]" }) -join '; ' } else { 'none' })"
    Check "every app Windows' own Start list has is on ours ($($ea_win.Count - $ea_miss.Count) of $($ea_win.Count))" ($ea_miss.Count -eq 0)
    $ea_wstore = @($ea_win | Where-Object { $_.AppID -match '!' }).Count
    Check "Store apps are on it: $($ea_store.Count) (Windows lists $ea_wstore)" ($ea_store.Count -gt 0 -and $ea_store.Count -ge $ea_wstore)
} else { Check 'Windows'' own Start list could be read to compare (Get-StartApps)' $false }
Check 'every listed app has a picture' (@($ea_apps | Where-Object { -not $_.icon }).Count -eq 0); Note "without a picture: $((@($ea_apps | Where-Object { -not $_.icon }) | ForEach-Object { $_.name }) -join ', ')"
$ea_uac = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -ErrorAction SilentlyContinue
Note "UAC here: EnableLUA $($ea_uac.EnableLUA), ConsentPromptBehaviorAdmin $($ea_uac.ConsentPromptBehaviorAdmin), PromptOnSecureDesktop $($ea_uac.PromptOnSecureDesktop)"

# ---- 2. Start each one, as the launcher does
$ea_res = @(); $ea_slow = @()
foreach ($ea_a in ($ea_apps | Sort-Object kind, name)) {
    if ($ea_a.name -match 'uninstall|^Reset ' -or $ea_a.target -match 'unins[^\\]*\.exe$') { Note "every app: $($ea_a.name): left alone (an uninstaller)"; continue }
    $script:ea_before = [EAW]::Shown(); $ea_pb = @(Get-Process | ForEach-Object Id); $script:events.Clear()
    $ea_t0 = Get-Date; $ea_ans = Ask @{ do = 'apps.launch'; app = $ea_a.id }; $ea_am = [int]((Get-Date) - $ea_t0).TotalMilliseconds
    if ($ea_am -gt 3000) { $ea_slow += "$($ea_a.name) $ea_am ms" }
    $ea_r = [ordered]@{ name = $ea_a.name; kind = $ea_a.kind; answer = $ea_am; how = ''; win = -1; said = ''; told = $null; uac = $false; what = '' }
    if (-not $ea_ans) { $ea_r.said = 'no answer in 10 s' }
    elseif ($ea_ans.ok -and $ea_ans.data.handled) { $ea_r.said = "handled: $($ea_ans.data.handled)"; $ea_res += [pscustomobject]$ea_r; [void](Ask @{ do = 'hello' }); continue }
    elseif (-not $ea_ans.ok) { $ea_r.said = "failed: $($ea_ans.error)"; $ea_r.told = $false }
    else { $ea_r.how = $ea_ans.data.how; $ea_r.said = if ($ea_ans.data.pending) { 'under way' } else { "started pid $($ea_ans.data.pid)" } }
    # what came onto the screen, and what the core reports (apps.launched)
    $ea_lim = if ($ea_a.kind -eq 'store') { 25 } else { 21 } <# the core waits 20 s for a window before it says nothing came (LaunchSeen.cs) #>; $ea_end = (Get-Date).AddSeconds($ea_lim); $ea_w = @()
    while ((Get-Date) -lt $ea_end) {
        $ea_w = @(EaNewWins $script:ea_before); if ($ea_w.Count) { $ea_r.win = [int]((Get-Date) - $ea_t0).TotalMilliseconds; break }
        if (Get-Process consent -ErrorAction SilentlyContinue) { $ea_r.uac = $true; break }
        [void](Ask @{ do = 'hello' }); $ea_ev = @($script:events | Where-Object { $_.ev -eq 'apps.launched' -and $_.data.app -eq $ea_a.id }) | Select-Object -Last 1
        $ea_fo = @($script:events | Where-Object { $_.ev -eq 'files.open' }) | Select-Object -First 1 <# a folder window Explorer would have shown: caught, and opened in Workstation's Files #>
        if ($ea_fo) { $ea_r.win = [int]((Get-Date) - $ea_t0).TotalMilliseconds; $ea_w = @("0|0|files|Workstation's Files: $($ea_fo.data.path)$($ea_fo.data.paths)"); break }
        if ($ea_ev -and $ea_ev.data.ok -eq $false) { break }
        Start-Sleep -Milliseconds 250
    }
    if ($ea_w.Count) { $ea_r.what = ($ea_w | Select-Object -First 2 | ForEach-Object { EaWinName $_ }) -join '; ' }
    [void](WaitFor { [void](Ask @{ do = 'hello' }); [bool](@($script:events | Where-Object { $_.ev -eq 'apps.launched' -and $_.data.app -eq $ea_a.id })) } $(if ($ea_r.told -eq $false) { 1 } else { 20 }))
    $ea_ev = @($script:events | Where-Object { $_.ev -eq 'apps.launched' -and $_.data.app -eq $ea_a.id }) | Select-Object -Last 1
    if ($ea_ev) { $ea_r.told = [bool]$ea_ev.data.ok; if (-not $ea_ev.data.ok) { $ea_r.said += "; reported not opened: $($ea_ev.data.error)" } else { $ea_r.said += "; reported working ($($ea_ev.data.how), $($ea_ev.data.ms) ms$(if ($ea_ev.data.seen) { ', seen' }))" } }
    $ea_res += [pscustomobject]$ea_r
    Note ("every app: $($ea_a.kind) '$($ea_a.name)': answered in $ea_am ms, $($ea_r.said); " + $(if ($ea_r.win -ge 0) { "its window showed after $($ea_r.win) ms ($($ea_r.what))" } elseif ($ea_r.uac) { 'Windows asked to run it as administrator (cancelled here)' } else { 'nothing came onto the screen' }))
    EaTidy $ea_pb
}

# ---- 3. What it adds up to
$ea_tried = @($ea_res | Where-Object { $_.said -notlike 'handled:*' }); $ea_hand = @($ea_res | Where-Object { $_.said -like 'handled:*' })
$ea_open = @($ea_tried | Where-Object { $_.win -ge 0 }); $ea_uacs = @($ea_tried | Where-Object { $_.win -lt 0 -and $_.uac })
$ea_plain = @($ea_tried | Where-Object { $_.win -lt 0 -and -not $_.uac -and $_.told -eq $false })
$ea_lie = @($ea_tried | Where-Object { $_.win -lt 0 -and -not $_.uac -and $_.told -ne $false })
Note "every app: $($ea_res.Count) started: $($ea_open.Count) showed a window, $($ea_hand.Count) opened by Workstation itself ($(($ea_hand | ForEach-Object { $_.name }) -join ', ')), $($ea_uacs.Count) asked for administrator, $($ea_plain.Count) said plainly they did not open ($(($ea_plain | ForEach-Object { "$($_.name) [$($_.kind)]" }) -join ', '))"
$ea_sm = @($ea_open | Sort-Object win | ForEach-Object { $_.win }); if ($ea_sm.Count) { Note "every app: launch to window, median $($ea_sm[[int][math]::Floor($ea_sm.Count / 2)]) ms, slowest $($ea_sm[-1]) ms" }
Check 'every app answered at once, none froze the shell (each under 3 s)' ($ea_slow.Count -eq 0); if ($ea_slow.Count) { Note "slow answers: $($ea_slow -join '; ')" }
Check "every Start Menu (desktop) app showed its window with no Explorer ($(@($ea_open | Where-Object { $_.kind -eq 'desktop' }).Count) of $(@($ea_tried | Where-Object { $_.kind -eq 'desktop' -and -not $_.uac }).Count), administrator ones apart)" (@($ea_tried | Where-Object { $_.kind -eq 'desktop' -and $_.win -lt 0 -and -not $_.uac }).Count -eq 0)
Check "Store apps: $(@($ea_open | Where-Object { $_.kind -eq 'store' }).Count) of $(@($ea_tried | Where-Object { $_.kind -eq 'store' }).Count) showed a window; the rest said plainly they did not open" (@($ea_lie | Where-Object { $_.kind -eq 'store' }).Count -eq 0)
Check 'no app was said to be working without anything on the screen' ($ea_lie.Count -eq 0); if ($ea_lie.Count) { Note "said working, nothing shown: $(($ea_lie | ForEach-Object { "$($_.name) [$($_.kind)]: $($_.said)" }) -join ' | ')" }
# Control Panel and Windows Tools are Explorer's own windows: ours open, and explorer.exe is never started for them
foreach ($ea_n in 'Control Panel', 'Windows Tools') {
    $ea_x = $ea_apps | Where-Object { $_.name -eq $ea_n } | Select-Object -First 1; if (-not $ea_x) { Note "every app: no '$ea_n' on the list here"; continue }
    $script:events.Clear(); $ea_ans = Ask @{ do = 'apps.launch'; app = $ea_x.id }; $ea_ex = $false; $ea_e = (Get-Date).AddSeconds(4); while ((Get-Date) -lt $ea_e) { if (Get-Process explorer -ErrorAction SilentlyContinue) { $ea_ex = $true; break }; Start-Sleep -Milliseconds 50 }
    $ea_want = if ($ea_n -eq 'Control Panel') { 'winsettings' } else { 'files' }
    Check "$ea_n opens ours ($($ea_ans.data.handled) $($ea_ans.data.page)$($ea_ans.data.path)), and explorer.exe is never started for it" ($ea_ans.ok -and $ea_ans.data.handled -eq $ea_want -and -not $ea_ex)
}
$ea_a = Ask @{ do = 'hello' }; Check 'after every app, the core still answers at once, and still no Explorer' ($ea_a -and $ea_a.ok -and -not (Get-Process explorer -ErrorAction SilentlyContinue))
