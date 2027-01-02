# Names start with ph_ (and Ph for functions) so nothing of run.ps1 is overwritten.
# Phones and cameras with no Explorer (run by run.ps1 inside Windows Sandbox while our core is the shell). The Sandbox has no phone to
# plug in, so the stand-in is Windows' own message: the WM_DEVICECHANGE Windows sends when a portable device (a phone's MTP face) comes
# and goes, laid out exactly as Windows lays it out (DEV_BROADCAST_DEVICEINTERFACE_W, the portable-device interface class), sent from
# this script to the core's own window. The real core is not in test mode, so its pretend-phone call is refused: this is the path a real
# phone takes. Checked: the core watches for phones, a plugged-in phone is announced and named from its maker's number, it is listed,
# Files is told This PC changed, a USB stick's own portable-device face is not taken for a phone, and unplugging takes it away.
# The message is sent by a program of its own (a second PowerShell): Windows copies a WM_DEVICECHANGE's structure out of the sender's
# memory, so pointing it into the core's process (as this check once did) made Windows read a bad address in the sender, and the run's
# own PowerShell died there (the proof runs that "stopped at the phones"). Measured on the PC: an access violation in SendMessageTimeout.
# Sent from the sender's own memory, Windows carries only the fixed part (the name cut to its first letter); broadcast, it carries all of it.
$ph_send = "$run\phone-send.ps1"
Set-Content $ph_send -Encoding utf8 @'
param([string]$how, [int]$ev, [string]$id, [string]$out)
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class PhS {
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
    [DllImport("user32", SetLastError = true)] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint ms, out IntPtr r);
    [DllImport("user32", SetLastError = true)] static extern int BroadcastSystemMessage(uint f, ref uint to, uint m, IntPtr w, IntPtr l);
    public static string Send(string how, int ev, string id) {
        var g = new Guid("6AC27878-A6FA-4155-BA85-F98F491D4F33").ToByteArray(); var s = Encoding.Unicode.GetBytes(id + "\0"); int size = 28 + s.Length;
        var p = Marshal.AllocHGlobal(size); var b = new byte[size]; BitConverter.GetBytes(size).CopyTo(b, 0); BitConverter.GetBytes(5).CopyTo(b, 4); Array.Copy(g, 0, b, 12, 16); Array.Copy(s, 0, b, 28, s.Length); Marshal.Copy(b, 0, p, size);
        try {
            if (how == "broadcast") { uint to = 8 /* BSM_APPLICATIONS */; var n = BroadcastSystemMessage(0x2 /* not to us */ | 0x20 /* even to a hung one */ | 0x8 /* never wait on a hung one */, ref to, 0x219, (IntPtr)ev, p); return n > 0 ? "broadcast" : "broadcast failed " + Marshal.GetLastWin32Error(); }
            var h = FindWindow("WorkstationShellHook", null); if (h == IntPtr.Zero) return "no window"; IntPtr r;
            return SendMessageTimeout(h, 0x219, (IntPtr)ev, p, 0x2 /* abort if hung */, 4000, out r) != IntPtr.Zero ? "sent" : "not answered in 4 s (" + Marshal.GetLastWin32Error() + ")";
        } finally { Marshal.FreeHGlobal(p); }
    }
}
"@
Set-Content $out ([PhS]::Send($how, $ev, $id))
'@
function PhSend([string]$how, [int]$ev, [string]$id) {
    $o = "$run\phone-send-$how-$ev.txt"; Remove-Item $o -ErrorAction SilentlyContinue; $sw = [Diagnostics.Stopwatch]::StartNew()
    $p = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $ph_send, $how, $ev, ('"' + $id + '"'), $o -WindowStyle Hidden -PassThru
    if (-not $p.WaitForExit(20000)) { try { $p.Kill() } catch { }; return "the sender did not finish in 20 s" }
    $t = if (Test-Path $o) { (Get-Content $o -Raw).Trim() } else { "the sender ended with $($p.ExitCode) and said nothing" }; return "$t ($($sw.ElapsedMilliseconds) ms)"
}
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class PhW { [DllImport("user32", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t); }
"@
function PhEv([string]$ph_ev, [scriptblock]$ph_f) { [void](Ask @{ do = 'hello' }); @($script:events | Where-Object { $_.ev -eq $ph_ev -and (& $ph_f $_.data) }) }

$ph_st = (Ask @{ do = 'phones.status' }).data
Note "phones: $($ph_st | ConvertTo-Json -Compress)"
Check 'phones: the core watches for phones and cameras plugged in (Windows took its device watch), with no Explorer' ($ph_st -and $ph_st.watching -eq $true)
Check 'phones: Windows'' Portable Devices manager answers it' ($ph_st -and $ph_st.manager -eq $true)
$ph_a = Ask @{ do = 'phones.pretend'; device = 'x' }; Check 'phones: the real shell refuses pretend phones (checks-only call)' ($ph_a -and $ph_a.ok -eq $false)
$ph_h = [PhW]::FindWindow('WorkstationShellHook', $null); Check 'phones: the core''s own window is there for Windows'' messages' ($ph_h -ne [IntPtr]::Zero)
$ph_n0 = @((Ask @{ do = 'phones' }).data).Count

if ($ph_h -ne [IntPtr]::Zero) {
    $ph_id = '\\?\usb#vid_18d1&pid_4ee1#wssandbox0001#{6ac27878-a6fa-4155-ba85-f98f491d4f33}'
    # first, as another program's message reaches the core: only its fixed part, the name cut short. Left alone, and the core never waits
    $script:events.Clear(); $ph_cut = PhSend 'send' 0x8000 $ph_id; Note "phones: plug-in message from another program: $ph_cut"
    $ph_sw = [Diagnostics.Stopwatch]::StartNew(); $ph_hi = Ask @{ do = 'hello' }; $ph_ms = $ph_sw.ElapsedMilliseconds; Start-Sleep 2
    Check "phones: a plug-in message cut short (as Windows carries one from another program) is left alone, and the core answers at once ($ph_ms ms)" ($ph_hi.ok -and $ph_ms -lt 1000 -and @(PhEv 'phone.added' { param($d) $true }).Count -eq 0)
    $script:events.Clear(); $ph_t0 = Get-Date; $ph_how = PhSend 'broadcast' 0x8000 $ph_id; Note "phones: plug-in message, broadcast as Windows does it: $ph_how"
    $ph_add = $null; [void](WaitFor { $script:ph_add = @(PhEv 'phone.added' { param($d) $d.id -eq $ph_id })[0]; [bool]$script:ph_add } 8)
    $ph_cutb = [bool](Select-String -Path "$run\data\shell\shell.log" -Pattern 'no proper device id' -SimpleMatch -ErrorAction SilentlyContinue | Select-Object -Skip 1)
    if ($ph_add -or -not $ph_cutb) { Check 'phones: a phone plugged in (Windows'' own message) is announced (phone.added)' ([bool]$ph_add) }
    else { Note 'phones: broadcast, Windows cut the message short as well (the core left it alone, its log says): the whole path is shown with a test core below' }
    if ($ph_add) {
        Note "phone.added: $($ph_add.data | ConvertTo-Json -Compress) ($([int]((Get-Date) - $ph_t0).TotalMilliseconds) ms here, the core's own part $($ph_add.data.ms) ms)"
        Check 'phones:   named from its maker''s number when Windows has no name for it (Google phone)' ($ph_add.data.name -eq 'Google phone')
        Check 'phones:   as a phone, opened in Files under This PC' ($ph_add.data.kind -match 'phone' -and $ph_add.data.path -like '::{20D04FE0-3AEA-1069-A2D8-08002B30309D}\*')
        Check 'phones:   Files is told This PC changed' (@(PhEv 'files.changed' { param($d) $d.path -eq 'this-pc' }).Count -gt 0)
        Check 'phones:   and it is on the list' ([bool](@((Ask @{ do = 'phones' }).data) | Where-Object { $_.id -eq $ph_id }))
        $ph_r = $null; [void](WaitFor { $script:ph_r = @(PhEv 'phone.ready' { param($d) $d.id -eq $ph_id })[0]; [bool]$script:ph_r } 10)
        Note "phone.ready: $(if ($ph_r) { $ph_r.data | ConvertTo-Json -Compress } else { 'none in 10 s' })"
        Check 'phones:   looking inside it ends plainly (no phone behind the message: nothing found, said as locked)' ($ph_r -and $ph_r.data.locked -eq $true)
    }
    # a USB stick's own portable-device face: a drive (Devices.cs has it), never a second "phone"
    $ph_vol = '\\?\swd#wpdbusenum#_??_usbstor#disk&ven_ws&prod_stick#0001#{6ac27878-a6fa-4155-ba85-f98f491d4f33}'
    $script:events.Clear(); [void](PhSend 'broadcast' 0x8000 $ph_vol); Start-Sleep 2
    Check 'phones: a USB stick''s portable-device face is not taken for a phone' (@(PhEv 'phone.added' { param($d) $d.id -eq $ph_vol }).Count -eq 0)
    [void](PhSend 'broadcast' 0x8004 $ph_vol)
    $script:events.Clear(); [void](PhSend 'broadcast' 0x8004 $ph_id)
    if ($ph_add) { Check 'phones: unplugged, it goes (phone.removed)' (WaitFor { @(PhEv 'phone.removed' { param($d) $d.id -eq $ph_id }).Count -gt 0 } 6) }
    Check 'phones:   and leaves the list' (@((Ask @{ do = 'phones' }).data).Count -eq $ph_n0)
}
# Windows carries only the fixed part of this message from another program, broadcast too (the core logs the cut-short id), so the path a
# real phone takes after Windows' message is also shown with a test-mode core of its own: its checks-only call builds Windows' message inside
# that core's own process, exactly as Windows lays it out; with no pretend name, Windows' Portable Devices manager itself is asked about a
# phone it has never heard of (the lookup a core could once wait on). The core must answer at once meanwhile.
$env:WS_SHELL_TEST_ID = 'sbphones'; $ph_tc = Start-Process "$run\app\WorkstationShell.exe" -ArgumentList '--test' -PassThru -WindowStyle Hidden; Remove-Item Env:\WS_SHELL_TEST_ID
try {
    $ph_p = New-Object System.IO.Pipes.NamedPipeClientStream('.', 'workstation-shell-testsbphones', [System.IO.Pipes.PipeDirection]::InOut); $ph_p.Connect(15000)
    $ph_r = New-Object System.IO.StreamReader($ph_p); $ph_w = New-Object System.IO.StreamWriter($ph_p); $ph_w.AutoFlush = $true; $ph_ev = New-Object System.Collections.ArrayList; $ph_n = 0
    function PhAsk($q, [int]$ms = 5000) { $script:ph_n++; $q.id = $script:ph_n; $ph_w.WriteLine(($q | ConvertTo-Json -Compress)); $end = (Get-Date).AddMilliseconds($ms); while ((Get-Date) -lt $end) { $t = $ph_r.ReadLineAsync(); if (-not $t.Wait([Math]::Max(1, [int]($end - (Get-Date)).TotalMilliseconds))) { return $null }; $o = $t.Result | ConvertFrom-Json; if ($o.id -eq $script:ph_n) { return $o }; [void]$ph_ev.Add($o) }; return $null }
    $ph_u = '\\?\usb#vid_18d1&pid_4ee1#wssandbox0002#{6ac27878-a6fa-4155-ba85-f98f491d4f33}'; $ph_sw = [Diagnostics.Stopwatch]::StartNew()
    [void](PhAsk @{ do = 'phones.pretend'; ev = 'added'; device = $ph_u }); $ph_h1 = PhAsk @{ do = 'hello' }; $ph_hms = $ph_sw.ElapsedMilliseconds
    $ph_got = $null; $ph_e = (Get-Date).AddSeconds(8); while (-not $ph_got -and (Get-Date) -lt $ph_e) { [void](PhAsk @{ do = 'hello' } 1000); $ph_got = $ph_ev | Where-Object { $_.ev -eq 'phone.added' -and $_.data.id -eq $ph_u } | Select-Object -First 1 }
    Note "phones (test core): phone.added $(if ($ph_got) { $ph_got.data | ConvertTo-Json -Compress } else { 'none in 8 s' }) after $($ph_sw.ElapsedMilliseconds) ms; hello answered $ph_hms ms after the message"
    Check "phones: a phone Windows' own manager doesn't know, through Windows' message in a core's own process, is announced and named (test core: $($ph_got.data.name))" ($ph_got -and $ph_got.data.name -eq 'Google phone' -and $ph_got.data.path -like '::{20D04FE0-3AEA-1069-A2D8-08002B30309D}\*')
    Check "phones:   and that core answered at once meanwhile ($ph_hms ms)" ($ph_h1 -and $ph_h1.ok -and $ph_hms -lt 1500)
    [void](PhAsk @{ do = 'quit' }); $ph_p.Dispose()
} catch { Check "phones: the test core's check ran to the end: $($_.Exception.Message)" $false }
finally { if ($ph_tc -and -not $ph_tc.WaitForExit(3000)) { try { $ph_tc.Kill() } catch { } } }
Check 'phones: the core still answers, and still no Explorer' ((Ask @{ do = 'hello' }).ok -and -not (Get-Process explorer -ErrorAction SilentlyContinue))
