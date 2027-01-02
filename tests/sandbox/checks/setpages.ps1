# Network & internet, Wi-Fi, Bluetooth & devices and Power & battery (src/shell/WinNet.cs, WinBluetooth.cs, WinPowerSet.cs), for real with no
# Explorer (run by run.ps1 inside Windows Sandbox while our core is the shell). Everything changed here is put back. Names start with sp_ so
# nothing of run.ps1 is overwritten. After the hand-back to Explorer (run.ps1 step 9) it times Windows' own Settings opening the same pages.
# The Sandbox has no Wi-Fi, no Bluetooth and no battery: those parts answer "none here", and what needs them is said as not proven.
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text; using System.Collections.Generic;
public static class SP {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    public static List<string> Visible() { var l = new List<string>(); EnumWindows((h, x) => { if (IsWindowVisible(h)) { var s = new StringBuilder(256); GetWindowText(h, s, 256); var c = new StringBuilder(256); GetClassName(h, c, 256); uint p; GetWindowThreadProcessId(h, out p); l.Add(h.ToInt64() + "|" + p + "|" + c + "|" + s); } return true; }, IntPtr.Zero); return l; }
}
"@
function SpTime([scriptblock]$what) { $t = [Diagnostics.Stopwatch]::StartNew(); $r = & $what; $script:sp_ms = [int]$t.ElapsedMilliseconds; $r }
function SpMed([double[]]$a) { $s = $a | Sort-Object; $s[[int][math]::Floor($s.Count / 2)] }
$sp_a = Ask @{ do = 'hello' }; Check 'the network, Bluetooth and power part (winnet) is loaded' ($sp_a.data.parts -contains 'winnet')

# ---------------- 1. Every reading answers, with no Explorer, and how quickly (5 times each; the first is cold)
$sp_times = @{}
foreach ($r in 'netset.status', 'wifi.list', 'wifiset.saved', 'wifiset.props', 'btset.devices', 'powerset.state', 'quick.state', 'netset.usage') {
    $l = @(); $last = $null; for ($i = 0; $i -lt 5; $i++) { $last = SpTime { Ask @{ do = $r } }; $l += $script:sp_ms }
    $sp_times[$r] = $l; Check "$r answers ($($l -join ', ') ms)" ($last.ok -eq $true)
    Set-Variable -Name ('sp_' + ($r -replace '\W', '_')) -Value $last.data -Scope Script
}
Note ("reading times, first (cold) / median of 5 in ms: " + (($sp_times.Keys | Sort-Object | ForEach-Object { "$_ $($sp_times[$_][0])/$(SpMed $sp_times[$_])" }) -join '; '))
$s = $script:sp_netset_status
Check 'netset.status lists the adapters with their kind, addresses and counts (the Sandbox''s network is on for this)' (@($s.adapters).Count -ge 1 -and @(@($s.adapters) | Where-Object { $_.kind -and $_.mac -ne $null -and $_.sent -ne $null }).Count -ge 1) <# @(): one match is a single object, whose .Count is empty in PowerShell 5.1 #>
Check 'the one in use is named, with its IP address, router and DNS, and the connection is wired' ($s.main -and @($s.main.ipv4).Count -ge 1 -and @($s.main.gateway).Count -ge 1 -and @($s.main.dns).Count -ge 1 -and $s.kind -eq 'wired')
Note ("status: kind=$($s.kind) internet=$($s.internet) main=$($s.main.name) adapters=" + ((@($s.adapters) | ForEach-Object { "$($_.name) [$($_.kind), up=$($_.up), $(@($_.ipv4).ip -join ' ')]" }) -join '; '))
Check 'it names this PC, and reads the proxy (WinINet) and airplane mode' ($s.pc -eq $env:COMPUTERNAME -and $s.proxy -and $s.proxy.PSObject.Properties.Name -contains 'autoDetect')
Note ("airplane=$($s.airplane) proxy=$($s.proxy | ConvertTo-Json -Compress) usage=$($script:sp_netset_usage | ConvertTo-Json -Compress -Depth 4)")
Check 'no Wi-Fi here: the Wi-Fi readings say so plainly' ($script:sp_wifi_list.present -eq $false -and $script:sp_wifiset_saved.present -eq $false -and $script:sp_wifiset_props.present -eq $false)
Check 'no Bluetooth device here: an empty list, no error' (@($script:sp_btset_devices.devices).Count -eq 0 -and $script:sp_btset_devices.pc -eq $env:COMPUTERNAME)
$p = $script:sp_powerset_state
Check 'powerset.state reads the power plan''s screen, sleep and button settings' ($p.screen -and $p.screen.ac -ne $null -and $p.button -and $p.button.ac -in 'nothing', 'sleep', 'hibernate', 'shutdown', 'display')
Note ("power: plan=$($p.plan) balanced=$($p.balanced) battery=$($p.battery.present) lid=$($p.lid) screen=$($p.screen.ac)/$($p.screen.dc) sleep=$($p.sleep.ac)/$($p.sleep.dc) hibernate=$($p.hibernate | ConvertTo-Json -Compress) button=$($p.button.ac) saver=$($p.saver | ConvertTo-Json -Compress)")

# ---------------- 2. Power: a real change, seen by Windows' own powercfg, then put back
function SpCfg([string]$sub, [string]$set) { $o = powercfg /qh SCHEME_CURRENT $sub $set | Out-String; <# /qh: hidden settings too (the power button is hidden where there is none) #> $m = [regex]::Match($o, 'Current AC Power Setting Index:\s*0x([0-9a-fA-F]+)', 'IgnoreCase'); if ($m.Success) { [Convert]::ToInt32($m.Groups[1].Value, 16) } else { -1 } }
$sp_sc0 = $p.screen.ac; $sp_b0 = $p.button.ac
$r = SpTime { Ask @{ do = 'powerset.set'; screenAc = 420; buttonAc = 'shutdown' } }
Check "powerset.set changes the screen time and the power button ($script:sp_ms ms)" ($r.ok -and $r.data.done -and $r.data.state.screen.ac -eq 420 -and $r.data.state.button.ac -eq 'shutdown')
$sp_v = SpCfg 'SUB_VIDEO' 'VIDEOIDLE'; $sp_pb = SpCfg 'SUB_BUTTONS' 'PBUTTONACTION'
if ($sp_v -ne 420 -or $sp_pb -ne 3) { Note ("powercfg said: " + ((powercfg /qh SCHEME_CURRENT SUB_BUTTONS PBUTTONACTION | Out-String) -replace '\s+', ' ')) }
Check "and Windows' own powercfg sees both (screen $sp_v s, button $sp_pb)" ($sp_v -eq 420 -and $sp_pb -eq 3)
$r = Ask @{ do = 'powerset.set'; screenAc = [int]$sp_sc0; buttonAc = $sp_b0 }; Check 'put back as it was' ($r.ok -and (SpCfg 'SUB_VIDEO' 'VIDEOIDLE') -eq [int]$sp_sc0)
$r = Ask @{ do = 'powerset.set'; buttonAc = 'display' }; Check 'the power button can''t be made to only turn off the screen (Windows refuses it too)' (-not $r.ok -and $r.error -match 'power button')
$r = Ask @{ do = 'powerset.set'; screenAc = 'soon' }; Check 'a time that isn''t a number is refused in plain words' (-not $r.ok -and $r.error -match 'number')
$r = Ask @{ do = 'powerset.plan'; plan = 'balanced' }; Check 'powerset.plan switches to Balanced' ($r.ok)

# ---------------- 3. Proxy: a real change, as Windows keeps it (Internet Settings), then put back
$sp_px0 = $s.proxy; $sp_ik = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
$r = SpTime { Ask @{ do = 'netset.proxy'; manual = $true; server = 'proxy.example:8080'; bypass = '*.corp.example'; local = $true; autoDetect = $false } }
$sp_reg = Get-ItemProperty $sp_ik
Check "netset.proxy sets a proxy server for you ($script:sp_ms ms)" ($r.ok -and $r.data.proxy.manual -eq $true -and $r.data.proxy.server -eq 'proxy.example:8080' -and $r.data.proxy.local -eq $true -and $r.data.proxy.autoDetect -eq $false)
Check 'and Windows keeps it where its own proxy page reads it' ($sp_reg.ProxyEnable -eq 1 -and $sp_reg.ProxyServer -eq 'proxy.example:8080' -and $sp_reg.ProxyOverride -match '<local>' -and $sp_reg.ProxyOverride -match 'corp\.example')
$r = Ask @{ do = 'netset.proxy'; script = 'http://wpad.example/proxy.pac' }; Check 'a setup script too' ($r.ok -and $r.data.proxy.script -eq 'http://wpad.example/proxy.pac' -and (Get-ItemProperty $sp_ik).AutoConfigURL -eq 'http://wpad.example/proxy.pac')
$r = Ask @{ do = 'netset.proxy'; script = 'not an address' }; Check 'a script address that isn''t one is refused in plain words' (-not $r.ok -and $r.error -match 'web address')
$r = Ask @{ do = 'netset.proxy'; manual = [bool]$sp_px0.manual; server = [string]$sp_px0.server; bypass = [string]$sp_px0.bypass; local = [bool]$sp_px0.local; autoDetect = [bool]$sp_px0.autoDetect; script = [string]$sp_px0.script }
Check 'put back as it was' ($r.ok -and $r.data.proxy.manual -eq [bool]$sp_px0.manual -and $r.data.proxy.script -eq [string]$sp_px0.script -and (Get-ItemProperty $sp_ik).ProxyEnable -eq [int][bool]$sp_px0.manual)

# ---------------- 4. VPN: one in Windows' own list shows up; joining a server that isn't there fails in plain words; Windows' dialog opens
try { Add-VpnConnection -Name 'WS Test VPN' -ServerAddress 'vpn.invalid' -TunnelType Automatic -Force -ErrorAction Stop; $sp_vpn = $true } catch { $sp_vpn = $false; Note ("Add-VpnConnection: " + $_.Exception.Message) }
if ($sp_vpn) {
    $v = @((Ask @{ do = 'netset.status' }).data.vpn) | Where-Object { $_.name -eq 'WS Test VPN' }
    Check 'a VPN in Windows'' own list shows, with its server, not connected, and can be switched' ($v -and $v.kind -eq 'windows' -and $v.server -eq 'vpn.invalid' -and $v.connected -eq $false -and $v.canSwitch)
    $t = [Diagnostics.Stopwatch]::StartNew(); $r = Ask @{ do = 'netset.vpn'; name = 'WS Test VPN'; on = $true }; $sp_vid = $script:id
    if (-not $r) { [void](WaitFor { [void](Ask @{ do = 'hello' }); $script:sp_late = @($script:events) | Where-Object { $_.id -eq $sp_vid } | Select-Object -First 1; [bool]$script:sp_late } 60); $r = $script:sp_late } <# Windows takes its time to give up on a server (run.ps1's Ask waits 10 s) #>
    Check "joining one that can't be reached fails with Windows' reason in plain words ($($t.ElapsedMilliseconds) ms, Windows' own dialing)" ($r -and -not $r.ok -and $r.error.Length -gt 10)
    Note ("vpn join: " + $r.error)
    Remove-VpnConnection -Name 'WS Test VPN' -Force -ErrorAction SilentlyContinue
}
$r = Ask @{ do = 'netset.vpn'; name = 'No such VPN'; on = $true }; Check 'a VPN Windows doesn''t have is refused at once' (-not $r.ok -and $r.error -match 'no VPN called')
$sp_w0 = [SP]::Visible()
$r = SpTime { Ask @{ do = 'netset.vpn.add' } }
$sp_dlg = $null; [void](WaitFor { $script:sp_dlg = @([SP]::Visible()) | Where-Object { $sp_w0 -notcontains $_ } | Where-Object { $p = Get-Process -Id ([int]($_.Split('|')[1])) -ErrorAction SilentlyContinue; $p -and $p.ProcessName -eq 'rasphone' } | Select-Object -First 1; [bool]$script:sp_dlg } 8)
Check "Add a VPN: Windows' own dialog (rasphone) opens with no Explorer" ($r.ok -and [bool]$sp_dlg)
Note ("vpn dialog: $sp_dlg"); Get-Process rasphone -ErrorAction SilentlyContinue | Stop-Process -Force

# ---------------- 5. Wi-Fi and Bluetooth without the hardware: refusals in plain words, nothing hangs
foreach ($q in @(@{ do = 'wifiset.forget'; profile = 'x' }, @{ do = 'wifiset.auto'; profile = 'x'; on = $true })) { $r = SpTime { Ask $q }; Check "$($q.do) with no Wi-Fi says so ($script:sp_ms ms)" (-not $r.ok -and $r.error -match 'no Wi-Fi' -and $script:sp_ms -lt 2000) }
$r = SpTime { Ask @{ do = 'btset.connect'; device = 'AABBCCDDEEFF'; on = $true } }; Check "btset.connect for a device that isn't paired says so ($script:sp_ms ms)" (-not $r.ok -and $r.error -match 'no paired')
$r = Ask @{ do = 'btset.remove'; device = 'AABBCCDDEEFF' }; Check 'btset.remove too' (-not $r.ok -and $r.error -match 'no paired')
$r = SpTime { Ask @{ do = 'btset.find'; on = $true } }; Note ("btset.find with no Bluetooth: ok=$($r.ok) $($r.data | ConvertTo-Json -Compress) $($r.error) ($script:sp_ms ms)")
Check 'looking for devices with no Bluetooth answers at once (looking or a plain refusal), never hangs' ($script:sp_ms -lt 6000 -and ($r.ok -or $r.error.Length -gt 5))
[void](Ask @{ do = 'btset.find'; on = $false })
$r = Ask @{ do = 'btset.pair'; device = 'nothing' }; Check 'pairing with a device that was never found is refused' (-not $r.ok)

# ---------------- 6. The pure helpers: Wi-Fi bands, generations, phone books, kinds of device
$b = Ask @{ do = 'netset.band'; khz = 5180000 }; $b6 = Ask @{ do = 'netset.band'; khz = 5975000 }; $b2 = Ask @{ do = 'netset.band'; khz = 2437000 }
Check 'band from frequency: 5180 MHz is 5 GHz channel 36, 5975 MHz is 6 GHz channel 5, 2437 MHz is 2.4 GHz channel 6' ($b.data.band -eq '5 GHz' -and $b.data.channel -eq 36 -and $b6.data.band -eq '6 GHz' -and $b6.data.channel -eq 5 -and $b2.data.band -eq '2.4 GHz' -and $b2.data.channel -eq 6)
$y = Ask @{ do = 'netset.phy'; phy = 10 }; $y7 = Ask @{ do = 'netset.phy'; phy = 11 }; Check 'Wi-Fi 6 is 802.11ax, Wi-Fi 7 is 802.11be' ($y.data.phy -eq 'Wi-Fi 6' -and $y.data.standard -eq '802.11ax' -and $y7.data.phy -eq 'Wi-Fi 7')
$k = Ask @{ do = 'netset.parse.pbk'; text = "[Work]`nMEDIA=rastapi`nType=2`nPhoneNumber=vpn.example.com`n[Dial]`nType=1`nPhoneNumber=555`n[Home VPN]`nType=2`nPhoneNumber=10.0.0.1" }
Check 'Windows'' phone book: only its VPNs, with their servers' (@($k.data).Count -eq 2 -and @($k.data)[0].name -eq 'Work' -and @($k.data)[0].server -eq 'vpn.example.com' -and @($k.data)[1].name -eq 'Home VPN')
$ak = @(@('Ethernet', 'Microsoft Hyper-V Network Adapter', 'ethernet'), @('Ethernet', 'Hyper-V Virtual Ethernet Adapter', 'virtual'), @('Wireless80211', 'MediaTek Wi-Fi 7 MT7925 Wireless LAN Card', 'wifi'), @('Ethernet', 'LogMeIn Hamachi Virtual Ethernet Adapter', 'vpn'), @('Ethernet', 'Realtek PCIe 5GbE Family Controller', 'ethernet'), @('Ethernet', 'Bluetooth Device (Personal Area Network)', 'bluetooth'), @('Ppp', 'WAN Miniport (IKEv2)', 'vpn'))
$akOk = $true; foreach ($a in $ak) { $r = Ask @{ do = 'netset.kind'; type = $a[0]; desc = $a[1] }; if ($r.data.kind -ne $a[2]) { $akOk = $false; Note "adapter kind: $($a[1]) -> $($r.data.kind), wanted $($a[2])" } }
Check 'kinds of adapter: a virtual machine''s own card is its cable, a Hyper-V switch is virtual, Hamachi is a VPN' $akOk
$c1 = Ask @{ do = 'btset.kind'; cod = 0x240404; name = 'WH-1000XM5' }; $c2 = Ask @{ do = 'btset.kind'; cod = 0x2580; name = 'MX Master' }; $c3 = Ask @{ do = 'btset.kind'; cod = 0x2508; name = 'Wireless Controller' }; $c4 = Ask @{ do = 'btset.kind'; cod = 0x5a020c; name = 'Pixel 9' }
Check 'kinds of device from Bluetooth''s class: headphones, mouse, controller, phone' ($c1.data.kind -eq 'audio' -and $c2.data.kind -eq 'input' -and $c3.data.kind -eq 'controller' -and $c4.data.kind -eq 'phone')

# ---------------- 7. The links: ms-settings for these pages open ours, at once
foreach ($x in @(@('ms-settings:network-wifi', 'wifi'), @('ms-settings:network-status', 'network'), @('ms-settings:network-proxy', 'network'), @('ms-settings:network-airplanemode', 'network'), @('ms-settings:bluetooth', 'bluetooth'), @('ms-settings:connecteddevices', 'bluetooth'), @('ms-settings:powersleep', 'power'), @('ms-settings:batterysaver', 'power'), @('ms-settings-wifi:', 'wifi'))) {
    $r = Ask @{ do = 'apps.own'; what = $x[0] }; Check "$($x[0]) opens our $($x[1]) page" ($r.ok -and $r.data.handled -eq 'winsettings' -and $r.data.page -eq $x[1])
}
foreach ($pg in @(@('wifi', 'wifi'), @('network', 'network'), @('bluetooth', 'bluetooth'), @('battery', 'power'), @('power', 'power'), @('airplane', 'network'))) {
    $r = SpTime { Ask @{ do = 'quick.open'; page = $pg[0] } }; Check "quick settings' $($pg[0]) button opens our $($pg[1]) page at once ($script:sp_ms ms)" ($r.ok -and $r.data.handled -eq 'winsettings' -and $r.data.ownPage -eq $pg[1] -and $script:sp_ms -lt 500)
}
Note 'not proven here (the Sandbox has none of them): Wi-Fi networks, joining, saved networks, forgetting, "connect automatically", band and speed; Bluetooth devices, battery, connect, disconnect, remove, pairing; the battery, its health and its graph, battery saver.'

# ---------------- 8. After the hand-back: Windows' own Settings opening the same pages, with Explorer (Settings closed first each time, as after
#                   closing its window; timed to its window showing, which is before its page has drawn: generous to Windows)
$script:afterHandBack += {
    Start-Sleep 6
    function SpSettings { @([SP]::Visible()) | Where-Object { $_ -match '\|ApplicationFrameWindow\|' -and $_ -match 'Settings' } | Select-Object -First 1 }
    $res = @{}
    foreach ($u in 'ms-settings:network-status', 'ms-settings:network-wifi', 'ms-settings:bluetooth', 'ms-settings:powersleep') {
        $cold = @()
        for ($i = 0; $i -lt 5; $i++) {
            Get-Process SystemSettings -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 2
            $t = [Diagnostics.Stopwatch]::StartNew(); Start-Process $u; $w = $null; while ($t.ElapsedMilliseconds -lt 20000 -and -not ($w = SpSettings)) { Start-Sleep -Milliseconds 5 }; $cold += $(if ($w) { [int]$t.ElapsedMilliseconds } else { -1 })
        }
        $res[$u] = "$($cold -join '/') ms (median $(SpMed $cold))"
    }
    Get-Process SystemSettings -ErrorAction SilentlyContinue | Stop-Process -Force
    foreach ($k in $res.Keys) { Note "Windows + Explorer, Settings to its window: $k $($res[$k])" }
    Check 'Windows'' own Settings was timed with Explorer for all four pages' ($res.Count -eq 4 -and -not (@($res.Values) -match '(^|/)-1'))
}
