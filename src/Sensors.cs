// Reads the hardware every couple of seconds and prints one JSON line: AMD driver sensors, video memory, processor watts, graphics use by program.
// Talks to the driver and to Windows' counters directly. Line in: "slow" or "fast". Ends when its input closes.
using System; using System.Text; using System.Linq; using System.Threading; using System.Diagnostics; using System.Globalization; using System.Collections.Generic; using System.Runtime.InteropServices; using Microsoft.Win32;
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
}
static class Program {
  static string Esc(string s) { return s.Replace("\\", "").Replace("\"", ""); }
  static void Main() {
    var ci = CultureInfo.InvariantCulture; bool adl = false; try { adl = Adl.Init(); } catch { } long total = 0; bool fast = true; var wake = new AutoResetEvent(false);
    try { using (var k = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}")) foreach (var n in k.GetSubKeyNames().Where(x => x.StartsWith("0"))) try { using (var s = k.OpenSubKey(n)) { var v = s.GetValue("HardwareInformation.qwMemorySize"); if (v is long) total = Math.Max(total, (long)v); } } catch { } } catch { }
    var t = new Thread(() => { string l; while ((l = Console.In.ReadLine()) != null) { fast = l.Trim() != "slow"; if (fast) wake.Set(); } Environment.Exit(0); }) { IsBackground = true }; t.Start();
    var q = Pdh.Query(); var mem = Pdh.Add(q, @"\GPU Adapter Memory(*)\Dedicated Usage"); var watt = Pdh.Add(q, @"\Energy Meter(RAPL_Package0_PKG)\Power"); var by = Pdh.Query(); var eng = Pdh.Add(by, @"\GPU Engine(*)\Utilization Percentage"); Pdh.Collect(q); Pdh.Collect(by); string top = "[]"; int i = 0;
    var o = new System.IO.StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
    while (true) { Pdh.Collect(q); double vram = Pdh.Read(mem).Select(x => x.Value).DefaultIfEmpty(0).Max(), w = Pdh.Read(watt).Select(x => x.Value).FirstOrDefault() / 1000;
      if (fast && i++ % 4 == 1) { Pdh.Collect(by); var use = new Dictionary<int,double>(); foreach (var e in Pdh.Read(eng)) { if (e.Value < 1 || !e.Key.StartsWith("pid_")) continue; int p, j = e.Key.IndexOf('_', 4); if (j < 0 || !int.TryParse(e.Key.Substring(4, j - 4), out p)) continue; double v; use.TryGetValue(p, out v); use[p] = Math.Max(v, e.Value); }
        top = "[" + string.Join(",", use.OrderByDescending(x => x.Value).Take(3).Select(x => { try { using (var p = Process.GetProcessById(x.Key)) return "{\"name\":\"" + Esc(p.ProcessName) + "\",\"pct\":" + Math.Round(x.Value).ToString(ci) + "}"; } catch { return null; } }).Where(x => x != null)) + "]"; }
      try { o.WriteLine("{\"cards\":" + (adl ? Adl.Read() : "[]") + ",\"vramUsed\":" + ((long)vram).ToString(ci) + ",\"vramTotal\":" + total.ToString(ci) + ",\"cpuWatts\":" + (w > 0 ? w.ToString("0.0", ci) : "null") + ",\"top\":" + top + "}"); } catch { return; }
      wake.WaitOne(fast ? 2000 : 15000); }
  }
}
