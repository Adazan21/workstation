# Starts one benchmark side in Windows Sandbox once nobody else is using it (helpers share the Sandbox), out of sight. A Sandbox window
# minimised at once often never signs in (no results after minutes), so it is first moved far off the screen (never seen, and it keeps its
# size), and minimised once its run has started. If it still doesn't sign in, that one is stopped (only ours: by its own id and its own
# window's process) and started once more.
#   powershell -File start-when-free.ps1 windows|ours [minutes to wait]
param([string]$side = 'ours', [int]$wait = 60, [int]$mem = 4096)
$root = Split-Path (Split-Path $PSScriptRoot); $res = "$root\sandbox\results-bench-$side\results.txt"
<# the Sandbox's folders are this worktree's own (the .wsb names one worktree), and its memory as asked (the PC has little to spare: 4 GB) #>
$wsb = "$root\sandbox\bench-$side.wsb"; $x = Get-Content "$PSScriptRoot\bench-$side.wsb" -Raw
$x = [regex]::Replace($x, '<HostFolder>[^<]*?\\sandbox\\', { param($m) "<HostFolder>$root\sandbox\" }); $x = [regex]::Replace($x, '<MemoryInMB>\d+</MemoryInMB>', "<MemoryInMB>$mem</MemoryInMB>")
Set-Content $wsb $x -Encoding ascii
Add-Type -Name W -Namespace U -MemberDefinition '[DllImport("user32")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);'
function Busy { (Get-Process WindowsSandboxRemoteSession -ErrorAction SilentlyContinue) -or ((wsb list 2>&1 | Out-String).Trim() -match '[0-9a-f]{8}-') }
for ($try = 1; $try -le 2; $try++) {
    $end = (Get-Date).AddMinutes($wait); while ((Busy) -and (Get-Date) -lt $end) { Start-Sleep 5 }
    if (Busy) { "still busy after $wait minutes"; exit 1 }
    Start-Process $wsb -WindowStyle Minimized; $p = $null; $t = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $t) { $p = Get-Process WindowsSandboxRemoteSession -ErrorAction SilentlyContinue | Select-Object -First 1; if ($p -and $p.MainWindowHandle -ne 0) { [void][U.W]::SetWindowPos($p.MainWindowHandle, [IntPtr]::Zero, -9000, -9000, 0, 0, 0x15 <# no size, no order, no activate #>); break }; Start-Sleep -Milliseconds 100 }
    Start-Sleep 4; $id = ((wsb list 2>&1 | Out-String) -split "`n" | Where-Object { $_ -match '^[0-9a-f-]{36}' } | Select-Object -First 1).Trim()
    "try $try at $(Get-Date -Format T): sandbox $id, window process $($p.Id)"
    $t = (Get-Date).AddSeconds(150); while ((Get-Date) -lt $t -and -not (Test-Path $res)) { Start-Sleep 1; if ($p) { $p.Refresh(); if ($p.MainWindowHandle -ne 0) { [void][U.W]::SetWindowPos($p.MainWindowHandle, [IntPtr]::Zero, -9000, -9000, 0, 0, 0x15) } } } <# kept out of sight: it may move itself as it connects #>
    if (Test-Path $res) { if ($p) { [void][U.W]::ShowWindow($p.MainWindowHandle, 6) }; "running: sandbox $id, window process $($p.Id)"; exit 0 }
    "no sign-in: stopping it"; wsb stop --id $id 2>&1 | Out-Null; Start-Sleep 4; if ($p) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }; Start-Sleep 8
}
exit 1
