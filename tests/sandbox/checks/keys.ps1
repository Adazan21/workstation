# Names start with kk_ so nothing of run.ps1 (its pipe reader $r and writer $w) is overwritten.
# Keyboard shortcuts with no Explorer, pressed for real (run by run.ps1 inside Windows Sandbox while our core is the shell).
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class KK {
    [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, R2, B; }
    [DllImport("user32")] public static extern bool GetWindowRect(IntPtr h, out R r);
    [DllImport("user32")] public static extern bool SystemParametersInfo(uint a, uint b, out R r, uint i);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    public static int[] Rect(IntPtr h) { R r; GetWindowRect(h, out r); return new[] { r.L, r.T, r.R2, r.B }; }
    public static int[] Work() { R r; SystemParametersInfo(0x30, 0, out r, 0); return new[] { r.L, r.T, r.R2, r.B }; }
}
"@
$a = Ask @{ do = 'keys.state' }; Check 'the real shell watches the keyboard' ($a.data.watching -eq $true)
$kk_kp = Start-Process "$run\WinPoke.exe" -ArgumentList 'WS-KEY' -PassThru; $kk_kw = $null
[void](WaitFor { $t = Ask @{ do = 'windows' }; $script:kk_kw = @($t.data) | Where-Object { $_.title -eq 'WS-KEY-WIN' } | Select-Object -First 1; [bool]$script:kk_kw } 10)
if ($kk_kw) {
    $kk_h = [IntPtr][long]$kk_kw.hwnd; [void](Ask @{ do = 'window.focus'; hwnd = $kk_kw.hwnd }); Start-Sleep -Milliseconds 500
    Check 'a window can be brought forward for the key checks' ([KK]::GetForegroundWindow() -eq $kk_h)
    [U]::Keys([byte[]](0x5B, 0x27)); Start-Sleep 1; $kk_r = [KK]::Rect($kk_h); $kk_w = [KK]::Work(); $kk_mid = $kk_w[0] + [int](($kk_w[2] - $kk_w[0]) / 2)
    Check 'Win+Right snaps it to the right half' ([Math]::Abs($kk_r[0] - $kk_mid) -le 12 -and [Math]::Abs($kk_r[2] - $kk_w[2]) -le 12)
    [U]::Keys([byte[]](0x5B, 0x25)); Start-Sleep 1; $kk_r = [KK]::Rect($kk_h)
    Check 'Win+Left snaps it to the left half' ([Math]::Abs($kk_r[0] - $kk_w[0]) -le 12 -and [Math]::Abs($kk_r[2] - $kk_mid) -le 12)
    [U]::Keys([byte[]](0x5B, 0x44)); Start-Sleep 1; Check 'Win+D puts every window away' ([U]::IsIconic($kk_h))
    [U]::Keys([byte[]](0x5B, 0x44)); Start-Sleep 1; Check 'Win+D again brings them back' (-not [U]::IsIconic($kk_h))
    [void](Ask @{ do = 'window.close'; hwnd = $kk_kw.hwnd }); [void](WaitFor { $kk_kp.HasExited } 5)
}
$script:events.Clear()
[U]::Keys([byte[]](0x5B)); Start-Sleep -Milliseconds 700; [void](Ask @{ do = 'hello' })
Check 'the Win key on its own asks the screen to open the launcher' ([bool](@($script:events) | Where-Object { $_.ev -eq 'keys' -and $_.data.action -eq 'launcher' }))
[U]::Keys([byte[]](0x5B, 0x45)); Start-Sleep -Milliseconds 700; [void](Ask @{ do = 'hello' })
Check 'Win+E asks the screen for Files, and no Explorer opens' ([bool](@($script:events) | Where-Object { $_.ev -eq 'keys' -and $_.data.action -eq 'files' }) -and -not (Get-Process explorer -ErrorAction SilentlyContinue))
[U]::Keys([byte[]](0x5B, 0x32)); Start-Sleep -Milliseconds 700; [void](Ask @{ do = 'hello' })
Check 'Win+2 asks for the second app on the bar' ([bool](@($script:events) | Where-Object { $_.ev -eq 'keys' -and $_.data.action -eq 'app:2' }))
# Win+I: our own Windows settings window, asked of the screen like Win+E (Windows' Settings app shows no window without Explorer: it used
# to be started here, and nothing showed; tests/bench/RESULTS.md).
Stop-Process -Name SystemSettings -Force -ErrorAction SilentlyContinue
$script:events.Clear(); [U]::Keys([byte[]](0x5B, 0x49)); Start-Sleep -Milliseconds 700; [void](Ask @{ do = 'hello' })
Check 'Win+I asks the screen for our own Windows settings' ([bool](@($script:events) | Where-Object { $_.ev -eq 'keys' -and $_.data.action -eq 'settings' }))
Check '  and does not start Windows'' Settings, which can''t show without Explorer' (-not (Get-Process SystemSettings -ErrorAction SilentlyContinue))
# Win+Shift+S now opens our own snip overlay (Snip.cs): checked in tools.ps1.
