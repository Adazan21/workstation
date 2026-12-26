# Emits one JSON line every couple of seconds: AMD driver sensors, VRAM, GPU use by program.
param([int]$ParentPid, [int]$IntervalMs = 2000)
$ErrorActionPreference = 'SilentlyContinue'
$adlOk = $false
try {
Add-Type -ErrorAction Stop -TypeDefinition @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Adl {
  public delegate IntPtr Alloc(int n);
  static Alloc al = n => Marshal.AllocCoTaskMem(n);
  static IntPtr ctx; const int SZ = 1572;
  [DllImport("atiadlxx.dll")] static extern int ADL2_Main_Control_Create(Alloc a, int e, out IntPtr c);
  [DllImport("atiadlxx.dll")] static extern int ADL2_Adapter_NumberOfAdapters_Get(IntPtr c, out int n);
  [DllImport("atiadlxx.dll")] static extern int ADL2_Adapter_AdapterInfo_Get(IntPtr c, IntPtr p, int size);
  [DllImport("atiadlxx.dll")] static extern int ADL2_New_QueryPMLogData_Get(IntPtr c, int i, IntPtr p);
  static List<KeyValuePair<int,string>> cards = new List<KeyValuePair<int,string>>();
  static IntPtr buf = Marshal.AllocHGlobal(8192);
  public static bool Init() {
    if (ADL2_Main_Control_Create(al, 1, out ctx) != 0) return false;
    int n; ADL2_Adapter_NumberOfAdapters_Get(ctx, out n); if (n < 1) return false;
    IntPtr info = Marshal.AllocHGlobal(SZ * n); ADL2_Adapter_AdapterInfo_Get(ctx, info, SZ * n);
    var seen = new HashSet<int>();
    for (int i = 0; i < n; i++) { IntPtr b = IntPtr.Add(info, i * SZ);
      if (seen.Add(Marshal.ReadInt32(b, 264))) cards.Add(new KeyValuePair<int,string>(Marshal.ReadInt32(b, 4), Marshal.PtrToStringAnsi(IntPtr.Add(b, 280)))); }
    Marshal.FreeHGlobal(info); return cards.Count > 0; }
  public static string Read() {
    var sb = new StringBuilder("["); bool first = true;
    foreach (var c in cards) {
      for (int k = 0; k < 8192; k += 4) Marshal.WriteInt32(buf, k, 0);
      if (ADL2_New_QueryPMLogData_Get(ctx, c.Key, buf) != 0) continue;
      if (!first) sb.Append(","); first = false;
      sb.Append("{\"name\":\"" + c.Value.Replace("\\", "").Replace("\"", "") + "\",\"s\":{"); bool f2 = true;
      for (int s = 0; s < 256; s++) if (Marshal.ReadInt32(buf, 4 + s * 8) != 0) { if (!f2) sb.Append(","); f2 = false; sb.Append("\"" + s + "\":" + Marshal.ReadInt32(buf, 8 + s * 8)); }
      sb.Append("}}"); }
    return sb.Append("]").ToString(); }
}
'@
$adlOk = [Adl]::Init() } catch {}

$vramTotal = [long](Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*' |
  ForEach-Object { $_.'HardwareInformation.qwMemorySize' } | Measure-Object -Maximum).Maximum
$i = 0; $top = @()
while (Get-Process -Id $ParentPid) {
  $cards = '[]'; if ($adlOk) { $cards = [Adl]::Read() }
  $vram = [long](Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory | Measure-Object DedicatedUsage -Maximum).Maximum
  if ($i % 4 -eq 0) {
    $by = @{}
    Get-CimInstance -Query 'SELECT Name,UtilizationPercentage FROM Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine WHERE UtilizationPercentage > 0' | ForEach-Object {
      if ($_.Name -match '^pid_(\d+)_') { $p = [int]$Matches[1]; $v = [int]$_.UtilizationPercentage; if (-not $by[$p] -or $by[$p] -lt $v) { $by[$p] = $v } } }
    $top = @($by.GetEnumerator() | Sort-Object Value -Descending | Select-Object -First 3 | ForEach-Object {
      $n = (Get-Process -Id $_.Key).ProcessName; if ($n) { @{ name = $n; pct = $_.Value } } })
  }
  $i++
  $t = ConvertTo-Json -Compress -InputObject @($top)
  [Console]::Out.WriteLine("{`"cards`":$cards,`"vramUsed`":$vram,`"vramTotal`":$vramTotal,`"top`":$t}")
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds $IntervalMs
}
