// Reads the hardware every couple of seconds and prints one JSON line: AMD driver sensors (ADL), NVIDIA's (NVML), each graphics adapter's use and memory from
// Windows' own counters (any maker, Intel included), processor watts, graphics use by program. Line in: "slow" or "fast". Ends when its input closes.
// The line only ever gains fields: "cards" (ADL), "vramUsed", "vramTotal", "cpuWatts", "top" are as they always were; v 2 adds "gpus", one per adapter (DXGI).
using System; using System.Text; using System.Linq; using System.Threading; using System.Diagnostics; using System.Globalization; using System.Collections.Generic; using System.Runtime.InteropServices; using Microsoft.Win32;
public static class Adl {
  public delegate IntPtr Alloc(int n);
  static Alloc al = n => Marshal.AllocCoTaskMem(n);
  static IntPtr ctx; const int SZ = 1572;
  [DllImport("atiadlxx.dll")] static extern int ADL2_Main_Control_Create(Alloc a, int e, out IntPtr c);
  [DllImport("atiadlxx.dll")] static extern int ADL2_Adapter_NumberOfAdapters_Get(IntPtr c, out int n);
  [DllImport("atiadlxx.dll")] static extern int ADL2_Adapter_AdapterInfo_Get(IntPtr c, IntPtr p, int size);
  [DllImport("atiadlxx.dll")] static extern int ADL2_New_QueryPMLogData_Get(IntPtr c, int i, IntPtr p);
  public static List<KeyValuePair<int,string>> cards = new List<KeyValuePair<int,string>>();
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
// One graphics adapter, as DXGI lists it, with whatever could be read about it this time round. -1: no reading.
public class Gpu { public string Name = "", Luid = "", Src = ""; public uint Vendor, Device; public long Ded, Shr, DedUsed = -1, ShrUsed = -1, VramUsed = -1, VramTotal = -1; public double Pct = -1, Pct3d = -1, Temp = -1, Watts = -1, Fan = -1, Mhz = -1, MemMhz = -1; public bool Sleep; public IntPtr Nv = IntPtr.Zero; public DateTime BusyAt = DateTime.MinValue; }
// The adapters, from DXGI by hand (the COM table by slot), so no extra library is needed: name, maker (PCI vendor), memory and the LUID Windows' counters name it by.
static class Dxgi {
  [DllImport("dxgi.dll")] static extern int CreateDXGIFactory1(ref Guid riid, out IntPtr f);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int EnumFn(IntPtr self, uint i, out IntPtr a);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int DescFn(IntPtr self, IntPtr d);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate uint RelFn(IntPtr self);
  static T Fn<T>(IntPtr o, int slot) where T : class { return Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(o), slot * IntPtr.Size), typeof(T)) as T; }
  public static List<Gpu> List() {
    var l = new List<Gpu>(); var iid = new Guid("770aae78-f26f-4dba-a829-253c83d1b387"); IntPtr f; if (CreateDXGIFactory1(ref iid, out f) != 0 || f == IntPtr.Zero) return l;
    IntPtr d = Marshal.AllocHGlobal(512);
    try { for (uint i = 0; i < 16; i++) { IntPtr a; if (Fn<EnumFn>(f, 12)(f, i, out a) != 0 || a == IntPtr.Zero) break; // IDXGIFactory1::EnumAdapters1; the end of the list is DXGI_ERROR_NOT_FOUND
        try { if (Fn<DescFn>(a, 10)(a, d) != 0) continue; // IDXGIAdapter1::GetDesc1
          var g = new Gpu { Name = Marshal.PtrToStringUni(d), Vendor = (uint)Marshal.ReadInt32(d, 256), Device = (uint)Marshal.ReadInt32(d, 260), Ded = Marshal.ReadInt64(d, 272), Shr = Marshal.ReadInt64(d, 288) };
          g.Luid = string.Format("luid_0x{0:X8}_0x{1:X8}", Marshal.ReadInt32(d, 300), Marshal.ReadInt32(d, 296));
          if ((Marshal.ReadInt32(d, 304) & 2) == 0 && g.Vendor != 0x1414) l.Add(g); } // not the software adapter (Microsoft Basic Render)
        finally { Fn<RelFn>(a, 2)(a); } } }
    finally { Marshal.FreeHGlobal(d); Fn<RelFn>(f, 2)(f); }
    return l; }
}
// NVIDIA's own readings (nvml.dll comes with every NVIDIA driver, in System32 or the old NVSMI folder). Missing or failing: no readings, nothing else changes.
static class Nvml {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr LoadLibraryW(string p);
  [DllImport("nvml.dll")] static extern int nvmlInit_v2();
  [DllImport("nvml.dll")] static extern int nvmlDeviceGetCount_v2(out uint n);
  [DllImport("nvml.dll")] static extern int nvmlDeviceGetHandleByIndex_v2(uint i, out IntPtr d);
  [DllImport("nvml.dll")] static extern int nvmlDeviceGetName(IntPtr d, byte[] name, uint len);
  [DllImport("nvml.dll")] static extern int nvmlDeviceGetTemperature(IntPtr d, int sensor, out uint t);
  [StructLayout(LayoutKind.Sequential)] struct Util { public uint gpu, mem; }
  [DllImport("nvml.dll")] static extern int nvmlDeviceGetUtilizationRates(IntPtr d, out Util u);
  [DllImport("nvml.dll")] static extern int nvmlDeviceGetPowerUsage(IntPtr d, out uint mw);
  [DllImport("nvml.dll")] static extern int nvmlDeviceGetFanSpeed(IntPtr d, out uint pct);
  [StructLayout(LayoutKind.Sequential)] struct Mem { public ulong total, free, used; }
  [DllImport("nvml.dll")] static extern int nvmlDeviceGetMemoryInfo(IntPtr d, out Mem m);
  [DllImport("nvml.dll")] static extern int nvmlDeviceGetClockInfo(IntPtr d, int type, out uint mhz);
  // the NVIDIA cards NVML knows, joined to DXGI's by name (else in order); one DXGI does not list is added
  public static void Init(List<Gpu> gpus) {
    if (LoadLibraryW("nvml.dll") == IntPtr.Zero) { var pf = Environment.GetEnvironmentVariable("ProgramW6432") ?? Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles); if (LoadLibraryW(System.IO.Path.Combine(pf, @"NVIDIA Corporation\NVSMI\nvml.dll")) == IntPtr.Zero) return; }
    if (nvmlInit_v2() != 0) return; uint n; if (nvmlDeviceGetCount_v2(out n) != 0) return;
    for (uint i = 0; i < n && i < 16; i++) { IntPtr h; if (nvmlDeviceGetHandleByIndex_v2(i, out h) != 0) continue; var b = new byte[96]; string name = nvmlDeviceGetName(h, b, 96) == 0 ? Encoding.ASCII.GetString(b, 0, Math.Max(0, Array.IndexOf(b, (byte)0))) : "NVIDIA graphics";
      var g = gpus.FirstOrDefault(x => x.Vendor == 0x10DE && x.Nv == IntPtr.Zero && string.Equals(x.Name.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase)) ?? gpus.FirstOrDefault(x => x.Vendor == 0x10DE && x.Nv == IntPtr.Zero);
      if (g == null) { g = new Gpu { Name = name, Vendor = 0x10DE }; gpus.Add(g); } g.Nv = h; } }
  public static void Read(Gpu g) {
    uint v; Util u; Mem m; g.Src = "nvml";
    if (nvmlDeviceGetTemperature(g.Nv, 0, out v) == 0) g.Temp = v;
    if (nvmlDeviceGetUtilizationRates(g.Nv, out u) == 0) g.Pct = u.gpu;
    if (nvmlDeviceGetPowerUsage(g.Nv, out v) == 0) g.Watts = v / 1000.0;
    try { if (nvmlDeviceGetFanSpeed(g.Nv, out v) == 0) g.Fan = v; } catch { } // laptops often have none
    if (nvmlDeviceGetMemoryInfo(g.Nv, out m) == 0 && m.total > 0) { g.VramTotal = (long)m.total; g.VramUsed = (long)m.used; }
    try { if (nvmlDeviceGetClockInfo(g.Nv, 0, out v) == 0) g.Mhz = v; if (nvmlDeviceGetClockInfo(g.Nv, 2, out v) == 0) g.MemMhz = v; } catch { } }
}
static class Pdh {
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhOpenQueryW(string s, IntPtr u, out IntPtr q);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhAddEnglishCounterW(IntPtr q, string p, IntPtr u, out IntPtr c);
  [DllImport("pdh.dll")] static extern int PdhRemoveCounter(IntPtr c);
  [DllImport("pdh.dll")] static extern int PdhCollectQueryData(IntPtr q);
  [DllImport("pdh.dll")] static extern int PdhGetFormattedCounterArrayW(IntPtr c, uint f, ref int size, out int n, IntPtr b);
  public static IntPtr Query() { IntPtr q; PdhOpenQueryW(null, IntPtr.Zero, out q); return q; }
  public static IntPtr Add(IntPtr q, string p) { IntPtr c; return PdhAddEnglishCounterW(q, p, IntPtr.Zero, out c) == 0 ? c : IntPtr.Zero; }
  public static void Collect(IntPtr q) { PdhCollectQueryData(q); }
  static IntPtr buf = IntPtr.Zero; static int room = 0;
  public static List<KeyValuePair<string,double>> Read(IntPtr c) { var l = new List<KeyValuePair<string,double>>(); if (c == IntPtr.Zero) return l; int size = 0, n; PdhGetFormattedCounterArrayW(c, 0x200, ref size, out n, IntPtr.Zero); if (size <= 0) return l;
    if (size > room) { if (buf != IntPtr.Zero) Marshal.FreeHGlobal(buf); room = size + 65536; buf = Marshal.AllocHGlobal(room); } size = room; if (PdhGetFormattedCounterArrayW(c, 0x200, ref size, out n, buf) != 0) return l;
    for (int i = 0; i < n; i++) { var e = IntPtr.Add(buf, i * 24); if (Marshal.ReadInt32(e, 8) > 1) continue; l.Add(new KeyValuePair<string,double>(Marshal.PtrToStringUni(Marshal.ReadIntPtr(e)), BitConverter.Int64BitsToDouble(Marshal.ReadInt64(e, 16)))); } return l; }
  // "pid_12_luid_0x00000000_0x0000D1B2_phys_0_eng_0_engtype_3D" -> "LUID_0X00000000_0X0000D1B2"
  public static string Luid(string k) { int i = k.IndexOf("luid_", StringComparison.OrdinalIgnoreCase); return i < 0 || k.Length < i + 26 ? "" : k.Substring(i, 26).ToUpperInvariant(); }
}
static class Program {
  [StructLayout(LayoutKind.Sequential)] struct Power { public byte ac, battery, pct, reserved; public int life, full; }
  [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out Power p);
  static string Esc(string s) { return s.Replace("\\", "").Replace("\"", ""); }
  static string Vendor(uint v) { return v == 0x10DE ? "nvidia" : v == 0x8086 ? "intel" : v == 0x1002 || v == 0x1022 ? "amd" : "other"; }
  static string Gpus(List<Gpu> l, CultureInfo ci) {
    return "[" + string.Join(",", l.Select(g => { var sb = new StringBuilder("{\"name\":\"" + Esc(g.Name.Trim()) + "\",\"vendor\":\"" + Vendor(g.Vendor) + "\",\"dev\":\"" + g.Device.ToString("X4") + "\",\"luid\":\"" + g.Luid + "\",\"ded\":" + g.Ded.ToString(ci) + ",\"shr\":" + g.Shr.ToString(ci));
      Action<string, double, string> num = (k, v, f) => { if (v >= 0) sb.Append(",\"" + k + "\":" + v.ToString(f, ci)); };
      num("dedUsed", g.DedUsed, "0"); num("shrUsed", g.ShrUsed, "0"); num("pct3d", g.Pct3d, "0"); num("pct", g.Pct, "0"); num("temp", g.Temp, "0"); num("watts", g.Watts, "0.0"); num("fan", g.Fan, "0"); num("mhz", g.Mhz, "0"); num("memMhz", g.MemMhz, "0"); num("vramUsed", g.VramUsed, "0"); num("vramTotal", g.VramTotal, "0");
      if (g.Src != "") sb.Append(",\"src\":\"" + g.Src + "\""); if (g.Sleep) sb.Append(",\"sleep\":true"); return sb.Append("}").ToString(); })) + "]"; }
  static void Main() {
    var ci = CultureInfo.InvariantCulture; bool adl = false; try { adl = Adl.Init(); } catch { } long total = 0; bool fast = true; var wake = new AutoResetEvent(false);
    try { using (var k = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}")) foreach (var n in k.GetSubKeyNames().Where(x => x.StartsWith("0"))) try { using (var s = k.OpenSubKey(n)) { var v = s.GetValue("HardwareInformation.qwMemorySize"); if (v is long) total = Math.Max(total, (long)v); } } catch { } } catch { }
    var gpus = new List<Gpu>(); try { gpus = Dxgi.List(); } catch { } try { Nvml.Init(gpus); } catch { }
    // a laptop with a second adapter: asking NVML would wake a resting NVIDIA chip and drain the battery, so it is asked only while Windows sees that chip at work
    Power pw; bool laptop = GetSystemPowerStatus(out pw) && pw.battery != 128 && pw.battery != 255, hybrid = laptop && gpus.Count > 1;
    // Windows' own per-adapter use, for every adapter no maker's library reads (Intel, an AMD card ADL does not list, an NVIDIA card without NVML), and for the laptop check above
    bool needEng = gpus.Any(g => g.Vendor == 0x10DE ? g.Nv == IntPtr.Zero || hybrid : g.Vendor == 0x1002 || g.Vendor == 0x1022 ? !(adl && Adl.cards.Any(c => string.Equals((c.Value ?? "").Trim(), g.Name.Trim(), StringComparison.OrdinalIgnoreCase))) : true);
    if (Environment.GetEnvironmentVariable("WORKSTATION_SENSORS_ENGINES") == "1") needEng = true; // tests: read Windows' per-adapter use even where a maker's library would do
    var t = new Thread(() => { string l; while ((l = Console.In.ReadLine()) != null) { fast = l.Trim() != "slow"; if (fast) wake.Set(); } Environment.Exit(0); }) { IsBackground = true }; t.Start();
    var q = Pdh.Query(); var mem = Pdh.Add(q, @"\GPU Adapter Memory(*)\Dedicated Usage"); var shr = Pdh.Add(q, @"\GPU Adapter Memory(*)\Shared Usage"); var watt = Pdh.Add(q, @"\Energy Meter(RAPL_Package0_PKG)\Power"); var by = Pdh.Query(); var eng = Pdh.Add(by, @"\GPU Engine(*)\Utilization Percentage"); Pdh.Collect(q); Pdh.Collect(by); string top = "[]"; int i = 0;
    var live = needEng ? Pdh.Query() : IntPtr.Zero; var all = needEng ? Pdh.Add(live, @"\GPU Engine(*)\Utilization Percentage") : IntPtr.Zero; if (needEng) Pdh.Collect(live);
    var o = new System.IO.StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
    while (true) { Pdh.Collect(q); var ded = Pdh.Read(mem); double vram = ded.Select(x => x.Value).DefaultIfEmpty(0).Max(), w = Pdh.Read(watt).Select(x => x.Value).FirstOrDefault() / 1000;
      if (gpus.Count > 0) { var shu = Pdh.Read(shr); foreach (var g in gpus) { if (g.Luid == "") continue; string L = g.Luid.ToUpperInvariant(); var a = ded.Where(x => Pdh.Luid(x.Key) == L).ToList(); var b = shu.Where(x => Pdh.Luid(x.Key) == L).ToList(); g.DedUsed = a.Count > 0 ? (long)a.Sum(x => x.Value) : -1; g.ShrUsed = b.Count > 0 ? (long)b.Sum(x => x.Value) : -1; } }
      if (needEng) { Pdh.Collect(live); var e3 = new Dictionary<string,double>(); var any = new HashSet<string>(); foreach (var e in Pdh.Read(all)) { string L = Pdh.Luid(e.Key); if (L == "") continue; if (e.Value >= 1) any.Add(L); if (e.Key.EndsWith("engtype_3D", StringComparison.OrdinalIgnoreCase)) { double v; e3.TryGetValue(L, out v); e3[L] = v + e.Value; } }
        foreach (var g in gpus) { if (g.Luid == "") continue; string L = g.Luid.ToUpperInvariant(); double v; g.Pct3d = e3.TryGetValue(L, out v) ? Math.Min(100, v) : 0; if (any.Contains(L)) g.BusyAt = DateTime.UtcNow; } }
      foreach (var g in gpus) { if (g.Nv == IntPtr.Zero) continue; g.Sleep = hybrid && (DateTime.UtcNow - g.BusyAt).TotalSeconds > 30; // resting: left alone, and read again once it has been at work in the last half minute
        g.Temp = g.Pct = g.Watts = g.Fan = g.Mhz = g.MemMhz = -1; g.VramUsed = g.VramTotal = -1; if (!g.Sleep) try { Nvml.Read(g); } catch { } }
      if (fast && i++ % 4 == 1) { Pdh.Collect(by); var use = new Dictionary<int,double>(); foreach (var e in Pdh.Read(eng)) { if (e.Value < 1 || !e.Key.StartsWith("pid_")) continue; int p, j = e.Key.IndexOf('_', 4); if (j < 0 || !int.TryParse(e.Key.Substring(4, j - 4), out p)) continue; double v; use.TryGetValue(p, out v); use[p] = Math.Max(v, e.Value); }
        top = "[" + string.Join(",", use.OrderByDescending(x => x.Value).Take(3).Select(x => { try { using (var p = Process.GetProcessById(x.Key)) return "{\"name\":\"" + Esc(p.ProcessName) + "\",\"pct\":" + Math.Round(x.Value).ToString(ci) + "}"; } catch { return null; } }).Where(x => x != null)) + "]"; }
      try { o.WriteLine("{\"cards\":" + (adl ? Adl.Read() : "[]") + ",\"vramUsed\":" + ((long)vram).ToString(ci) + ",\"vramTotal\":" + total.ToString(ci) + ",\"cpuWatts\":" + (w > 0 ? w.ToString("0.0", ci) : "null") + ",\"top\":" + top + ",\"v\":2,\"gpus\":" + Gpus(gpus, ci) + "}"); } catch { return; }
      wake.WaitOne(fast ? 2000 : 15000); }
  }
}
