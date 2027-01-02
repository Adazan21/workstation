# Starts a Sandbox run once nobody else is using Windows Sandbox (helpers share it; only one runs at a time, and someone else's is never
# stopped), out of sight: the window is first moved far off the screen (a Sandbox minimised at once often never signs in), then
# minimised once its run has started (the run writes its first results file). If it doesn't sign in, that one (only ours, by its own id)
# is stopped and started once more. Same way as tests\bench\start-when-free.ps1, for any .wsb.
#   powershell -File start-when-free.ps1 <file.wsb> <results file the run writes first> [minutes to wait for the Sandbox to be free]
param([Parameter(Mandatory)][string]$wsb, [Parameter(Mandatory)][string]$res, [int]$wait = 90)
Add-Type -Name W -Namespace U -MemberDefinition '[DllImport("user32")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);'
# Only processes are looked at while waiting: running wsb.exe (a console program) every few seconds flashes a window on the screen.
function Busy { [bool](Get-Process WindowsSandbox, WindowsSandboxRemoteSession, WindowsSandboxServer -ErrorAction SilentlyContinue) }
function Wsb([string]$a) { $o = [IO.Path]::GetTempFileName(); Start-Process wsb -ArgumentList $a -WindowStyle Hidden -Wait -RedirectStandardOutput $o; $t = Get-Content $o -Raw; Remove-Item $o -ErrorAction SilentlyContinue; $t } <# never a console window on the screen #>
for ($try = 1; $try -le 2; $try++) {
    $end = (Get-Date).AddMinutes($wait); $free = $false
    while (-not $free -and (Get-Date) -lt $end) { if (Busy) { Start-Sleep 2; continue }; Start-Sleep -Milliseconds 700; $free = -not (Busy) } <# free twice, a moment apart: another helper may be starting theirs #>
    if (-not $free) { "still busy after $wait minutes"; exit 1 }
    Start-Process $wsb -WindowStyle Minimized; $p = $null; $t = (Get-Date).AddSeconds(30)
    while ((Get-Date) -lt $t) { $p = Get-Process WindowsSandboxRemoteSession -ErrorAction SilentlyContinue | Select-Object -First 1; if ($p -and $p.MainWindowHandle -ne 0) { [void][U.W]::SetWindowPos($p.MainWindowHandle, [IntPtr]::Zero, -9000, -9000, 0, 0, 0x15 <# no size, no order, no activate #>); break }; Start-Sleep -Milliseconds 100 }
    Start-Sleep 4; $id = ((Wsb 'list') -split "`n" | Where-Object { $_ -match '^[0-9a-f-]{36}' } | Select-Object -First 1); if ($id) { $id = $id.Trim() }
    "try $try at $(Get-Date -Format T): sandbox $id, window process $($p.Id)"
    $t = (Get-Date).AddSeconds(180); while ((Get-Date) -lt $t -and -not (Test-Path $res)) { Start-Sleep 1; if ($p) { $p.Refresh(); if ($p.MainWindowHandle -ne 0) { [void][U.W]::SetWindowPos($p.MainWindowHandle, [IntPtr]::Zero, -9000, -9000, 0, 0, 0x15) } } }
    if (Test-Path $res) { if ($p) { $p.Refresh(); [void][U.W]::ShowWindow($p.MainWindowHandle, 6) }; "running: sandbox $id, window process $($p.Id)"; exit 0 }
    "no sign-in: stopping it"; if ($id) { [void](Wsb "stop --id $id") }; Start-Sleep 4; if ($p) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }; Start-Sleep 8
}
exit 1
