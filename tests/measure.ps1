# Measures the running workstation for a few seconds: processor and graphics use of each part, and real watts for the chips.
#   powershell -File tests\measure.ps1 -Label "Jarvis at rest" -Seconds 8        prints one JSON line
# Processor time comes from exact cycle counts, polled ten times a second so that programs living under a second are counted too.
param([string]$Label = 'now', [int]$Seconds = 8)
$ErrorActionPreference = 'SilentlyContinue'
$src = [regex]::Match([IO.File]::ReadAllText("$PSScriptRoot\..\app\sensors.ps1"), "(?s)@'\r?\n(.*?)\r?\n'@").Groups[1].Value
Add-Type -TypeDefinition ($src + @'

public static class Cyc {
  [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int c, IntPtr b, int n, out int need);
  static IntPtr buf = Marshal.AllocHGlobal(8 << 20);
  public class P { public int Pid, Parent; public string Name; public long Cycles, First; public long Born; public bool Seen0; }
  public static Dictionary<string,P> All = new Dictionary<string,P>();
  public static void Poll(bool start) { int need; if (NtQuerySystemInformation(5, buf, 8 << 20, out need) != 0) return; long o = buf.ToInt64();
    while (true) { IntPtr e = new IntPtr(o); int pid = Marshal.ReadIntPtr(e, 80).ToInt32(); long cyc = Marshal.ReadInt64(e, 24), born = Marshal.ReadInt64(e, 32); string k = pid + ":" + born; P p;
      if (!All.TryGetValue(k, out p)) { IntPtr s = Marshal.ReadIntPtr(e, 64); p = new P { Pid = pid, Parent = Marshal.ReadIntPtr(e, 88).ToInt32(), Born = born, Name = s == IntPtr.Zero ? "Idle" : Marshal.PtrToStringUni(s, Marshal.ReadInt16(e, 56) / 2), First = start ? cyc : 0 }; All[k] = p; }
      p.Cycles = Math.Max(p.Cycles, cyc); int nx = Marshal.ReadInt32(e, 0); if (nx == 0) break; o += nx; } }
}
'@)
$adl = [Adl]::Init(); $list = Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe' OR Name='node.exe' OR Name='powershell.exe' OR Name='Workstation.exe' OR Name='Share.exe' OR Name='Sensors.exe'"; $cmd = @{}; foreach ($p in $list) { $cmd[[int]$p.ProcessId] = [string]$p.CommandLine }
$root = [int](Get-Process Workstation | Select-Object -First 1).Id; $gpuPids = @($cmd.Keys | Where-Object { $cmd[$_] -match '--type=gpu-process' -and $cmd[$_] -match 'Workstation' })
$pkg = New-Object Diagnostics.PerformanceCounter 'Energy Meter', 'Power', 'RAPL_Package0_PKG', $true; $eng = @(); foreach ($n in (New-Object Diagnostics.PerformanceCounterCategory 'GPU Engine').GetInstanceNames()) { foreach ($g in $gpuPids) { if ($n -like "pid_${g}_*") { $eng += New-Object Diagnostics.PerformanceCounter 'GPU Engine', 'Utilization Percentage', $n, $true } } }
if (-not $root) { $root = -1 }; [Cyc]::Poll($true); $null = $pkg.NextValue(); foreach ($e in $eng) { $null = $e.NextValue() }; $w = [Diagnostics.Stopwatch]::StartNew(); $gw = @(); $gp = @(); $i = 0
while ($w.Elapsed.TotalSeconds -lt $Seconds) { Start-Sleep -Milliseconds 90; [Cyc]::Poll($false); if ($adl -and ($i++ % 5 -eq 0)) { foreach ($c in ([Adl]::Read() | ConvertFrom-Json)) { if ($c.s.'73' -ne $null) { $gw += $c.s.'73'; $gp += $c.s.'19' } } } }
$cpuW = $pkg.NextValue() / 1000; $g3 = 0; foreach ($e in $eng) { $g3 += $e.NextValue() }; $s = $w.Elapsed.TotalSeconds; $ps = @([Cyc]::All.Values); $sum = ($ps | ForEach-Object { $_.Cycles - $_.First } | Measure-Object -Sum).Sum; $perMs = $sum / ($s * 1000 * [Environment]::ProcessorCount)
$mine = @{}; $mine[$root] = 1; do { $n = $mine.Count; foreach ($p in $ps) { if ($mine[$p.Parent]) { $mine[$p.Pid] = 1 } } } while ($mine.Count -gt $n)
$rest = 0; $ms = [ordered]@{}; $runs = @{}; foreach ($p in $ps) { $c = $cmd[$p.Pid]; $r = $null
  if ($mine[$p.Pid]) { $r = if ($p.Pid -eq $root) { 'window' } elseif ($c -match 'type=renderer') { 'page' } elseif ($c -match 'type=gpu') { 'drawing' } elseif ($p.Name -like 'msedge*') { 'browser' } elseif ($c -match 'engine\.mjs') { 'engine' } elseif ($c -match 'collector\.mjs') { 'collector' } elseif ($c -match 'sensors\.ps1' -or $p.Name -eq 'Sensors.exe') { 'sensors' } elseif ($p.Name -eq 'Share.exe') { 'sharing' } elseif ($p.Name -match 'claude') { 'claude-list' } elseif ($p.Name -match 'git') { 'git' } else { 'other' } }
  elseif ($p.Name -eq 'WmiPrvSE.exe') { $r = 'windows-wmi' } elseif ($p.Name -eq 'dwm.exe') { $r = 'windows-compositor' }
  if (-not $r -and $p.Pid -ne 0) { $rest += ($p.Cycles - $p.First) / $perMs / $s }
  if ($r) { $ms[$r] = [Math]::Round([double]$ms[$r] + ($p.Cycles - $p.First) / $perMs / $s, 2); if ($p.First -eq 0 -and $mine[$p.Pid]) { $runs[$r] = 1 + $runs[$r] } } }
$mem = 0; foreach ($p in $ps) { if ($mine[$p.Pid]) { $mem += (Get-Process -Id $p.Pid).PrivateMemorySize64 } }; $vram = 0; foreach ($n in (New-Object Diagnostics.PerformanceCounterCategory 'GPU Process Memory').GetInstanceNames()) { foreach ($g in $gpuPids) { if ($n -like "pid_${g}_*") { $vram += (New-Object Diagnostics.PerformanceCounter 'GPU Process Memory', 'Dedicated Usage', $n, $true).RawValue } } }
[ordered]@{ label = $Label; memMB = [Math]::Round($mem / 1MB); vramMB = [Math]::Round($vram / 1MB); cpuW = [Math]::Round($cpuW, 1); gpuW = [Math]::Round(($gw | Measure-Object -Average).Average, 1); gpuAll = [Math]::Round(($gp | Measure-Object -Average).Average, 1); gpuOurs = [Math]::Round($g3, 2); others = [Math]::Round($rest); engines = $eng.Count; ms = $ms; started = $runs } | ConvertTo-Json -Compress
