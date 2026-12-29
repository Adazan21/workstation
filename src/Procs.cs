// The task manager in This PC: every running program, read every 1.5 seconds while that view is open, and never otherwise.
// One system call reads every process at once (no handle per process each time): processor time, private memory, disk reads and writes,
// its parent and when it started. Graphics use comes from Windows' own GPU counters, windows and hangs from the window list.
// Each program's path, name and icon are read once. Prints one JSON line per reading; ends when its input closes.
// Args: --every <ms>  --skip <pid,pid> (the desktop's own processes: never named as the one you were just in)  --check (prints a self-test and ends)
using System; using System.Text; using System.Linq; using System.Threading; using System.Diagnostics; using System.Globalization; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Drawing; using System.Drawing.Imaging; using System.IO;
static class W {
  [DllImport("ntdll.dll")] public static extern int NtQuerySystemInformation(int cls, IntPtr buf, int len, out int need);
  [DllImport("ntdll.dll")] public static extern int NtQueryInformationProcess(IntPtr h, int cls, out int v, int len, IntPtr ret);
  [DllImport("kernel32.dll")] public static extern IntPtr OpenProcess(int access, bool inherit, int pid);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern bool QueryFullProcessImageNameW(IntPtr h, int flags, StringBuilder s, ref int n);
  public delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, Each f, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, int cmd);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll")] public static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern IntPtr GetShellWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetWindowTextLengthW(IntPtr h);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
}
static class Pdh {
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhOpenQueryW(string s, IntPtr u, out IntPtr q);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhAddEnglishCounterW(IntPtr q, string p, IntPtr u, out IntPtr c);
  [DllImport("pdh.dll")] static extern int PdhCollectQueryData(IntPtr q);
  [DllImport("pdh.dll")] static extern int PdhGetFormattedCounterArrayW(IntPtr c, uint f, ref int size, out int n, IntPtr b);
  public static IntPtr Query() { IntPtr q; PdhOpenQueryW(null, IntPtr.Zero, out q); return q; }
  public static IntPtr Add(IntPtr q, string p) { IntPtr c; return PdhAddEnglishCounterW(q, p, IntPtr.Zero, out c) == 0 ? c : IntPtr.Zero; }
  public static void Collect(IntPtr q) { PdhCollectQueryData(q); }
  static IntPtr buf = IntPtr.Zero; static int room = 0;
  // instance name and value, for every instance of a counter
  public static List<KeyValuePair<string, double>> Read(IntPtr c) { var l = new List<KeyValuePair<string, double>>(); if (c == IntPtr.Zero) return l; int size = 0, n; PdhGetFormattedCounterArrayW(c, 0x200, ref size, out n, IntPtr.Zero); if (size <= 0) return l;
    if (size > room) { if (buf != IntPtr.Zero) Marshal.FreeHGlobal(buf); room = size + 65536; buf = Marshal.AllocHGlobal(room); } size = room; if (PdhGetFormattedCounterArrayW(c, 0x200, ref size, out n, buf) != 0) return l;
    for (int i = 0; i < n; i++) { var e = IntPtr.Add(buf, i * 24); if (Marshal.ReadInt32(e, 8) > 1) continue; l.Add(new KeyValuePair<string, double>(Marshal.PtrToStringUni(Marshal.ReadIntPtr(e)), BitConverter.Int64BitsToDouble(Marshal.ReadInt64(e, 16)))); } return l; }
}
class P { public int pid, ppid, session, exe = -2; public string name; public long start, cpu, io, mem; public bool critical; }
class Exe { public int id; public string path, name, icon; }
static class Program {
  static readonly CultureInfo ci = CultureInfo.InvariantCulture;
  static IntPtr buf = IntPtr.Zero; static int room = 0;
  // every process at once: SYSTEM_PROCESS_INFORMATION, 64-bit layout
  static Dictionary<int, P> Read() {
    var all = new Dictionary<int, P>(); int need;
    for (int k = 0; k < 6; k++) { if (room == 0) { room = 1 << 20; buf = Marshal.AllocHGlobal(room); } int st = W.NtQuerySystemInformation(5, buf, room, out need); if (st == 0) break; if (st != unchecked((int)0xC0000004)) return all; Marshal.FreeHGlobal(buf); room = Math.Max(room * 2, need + 65536); buf = Marshal.AllocHGlobal(room); }
    int at = 0;
    while (true) { IntPtr e = IntPtr.Add(buf, at); int next = Marshal.ReadInt32(e, 0); int pid = (int)Marshal.ReadInt64(e, 80);
      if (pid != 0) { var p = new P(); p.pid = pid; p.ppid = (int)Marshal.ReadInt64(e, 88); p.session = Marshal.ReadInt32(e, 100); p.mem = Marshal.ReadInt64(e, 8); p.start = Marshal.ReadInt64(e, 32); p.cpu = Marshal.ReadInt64(e, 40) + Marshal.ReadInt64(e, 48); p.io = Marshal.ReadInt64(e, 232) + Marshal.ReadInt64(e, 240);
        int len = Marshal.ReadInt16(e, 56) & 0xffff; IntPtr s = Marshal.ReadIntPtr(e, 64); p.name = s != IntPtr.Zero && len > 0 ? Marshal.PtrToStringUni(s, len / 2) : (pid == 4 ? "System" : "Process " + pid); all[pid] = p; }
      if (next == 0) break; at += next; }
    return all;
  }
  static string PathOf(int pid, out bool critical) {
    critical = false; IntPtr h = W.OpenProcess(0x1000, false, pid); if (h == IntPtr.Zero) return null;
    try { int v; if (W.NtQueryInformationProcess(h, 29, out v, 4, IntPtr.Zero) == 0) critical = v != 0; var sb = new StringBuilder(1024); int n = sb.Capacity; return W.QueryFullProcessImageNameW(h, 0, sb, ref n) ? sb.ToString(0, n) : null; } finally { W.CloseHandle(h); }
  }
  static string IconOf(string path) {
    try { using (var ic = Icon.ExtractAssociatedIcon(path)) { if (ic == null) return null; using (var bm = new Bitmap(32, 32, PixelFormat.Format32bppArgb)) { using (var g = Graphics.FromImage(bm)) { g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.DrawIcon(ic, new Rectangle(0, 0, 32, 32)); } using (var ms = new MemoryStream()) { bm.Save(ms, ImageFormat.Png); return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray()); } } } } catch { return null; }
  }
  static string NameOf(string path, string exe) {
    try { var v = FileVersionInfo.GetVersionInfo(path); var d = (v.FileDescription ?? "").Trim(); if (d.Length > 1 && d.Length < 60) return d; var pn = (v.ProductName ?? "").Trim(); if (pn.Length > 1 && pn.Length < 60) return pn; } catch { }
    return null;
  }
  static void Str(StringBuilder b, string s) { b.Append('"'); foreach (char c in s ?? "") { if (c == '"' || c == '\\') b.Append('\\').Append(c); else if (c < 0x20) b.Append("\\u").Append(((int)c).ToString("x4")); else b.Append(c); } b.Append('"'); }
  static long Unix(long ft) { return ft > 116444736000000000L ? (ft - 116444736000000000L) / 10000 : 0; }

  static void Main(string[] args) {
    int every = 1500; var skip = new HashSet<int>(); bool check = false;
    for (int i = 0; i < args.Length; i++) { if (args[i] == "--every" && i + 1 < args.Length) every = Math.Max(500, int.Parse(args[++i], ci)); else if (args[i] == "--skip" && i + 1 < args.Length) foreach (var s in args[++i].Split(',')) { int v; if (int.TryParse(s, out v)) skip.Add(v); } else if (args[i] == "--check") check = true; }
    var o = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
    if (check) { SelfCheck(o); return; }
    var input = new Thread(() => { try { while (Console.In.ReadLine() != null) { } } catch { } Environment.Exit(0); }) { IsBackground = true }; input.Start();
    int cores = Environment.ProcessorCount; var exes = new Dictionary<string, Exe>(StringComparer.OrdinalIgnoreCase); var known = new Dictionary<long, P>(); /* pid and start: what was read once about a process */
    var gq = Pdh.Query(); var eng = Pdh.Add(gq, @"\GPU Engine(*)\Utilization Percentage"); Pdh.Collect(gq);
    var before = Read(); var sw = Stopwatch.StartNew(); long was = 0; bool first = true;
    while (true) {
      // the first reading comes quickly; the rest at the steady pace
      long wait = (first ? 700 : every) - (sw.ElapsedMilliseconds - was); if (wait > 0) Thread.Sleep((int)wait);
      long now = sw.ElapsedMilliseconds, dt = Math.Max(1, now - was); was = now; first = false;
      var all = Read(); Pdh.Collect(gq);
      var gpu = new Dictionary<int, double>(); foreach (var e in Pdh.Read(eng)) { if (e.Value <= 0 || !e.Key.StartsWith("pid_")) continue; int p, j = e.Key.IndexOf('_', 4); if (j < 0 || !int.TryParse(e.Key.Substring(4, j - 4), out p)) continue; double v; gpu.TryGetValue(p, out v); gpu[p] = Math.Max(v, e.Value); } /* like Task Manager: a program's busiest engine */
      // windows: which programs have one you can switch to, which hang, which is in front, and the one you were in before the desktop
      var win = new Dictionary<int, IntPtr>(); var hung = new HashSet<int>(); var titles = new Dictionary<int, string>(); int prev = 0, fg = 0; IntPtr fgw = W.GetForegroundWindow();
      int shell = 0; { int sp; W.GetWindowThreadProcessId(W.GetShellWindow(), out sp); shell = sp; }
      var mine = new HashSet<int>(skip); bool grew = true; while (grew) { grew = false; foreach (var p in all.Values) if (!mine.Contains(p.pid) && mine.Contains(p.ppid) && all.ContainsKey(p.ppid) && all[p.ppid].start <= p.start) { mine.Add(p.pid); grew = true; } }
      W.EnumWindows((h, l) => {
        if (!W.IsWindowVisible(h) || W.GetWindow(h, 4) != IntPtr.Zero) return true; int ex = W.GetWindowLong(h, -20); if ((ex & 0x80) != 0) return true; int cl; if (W.DwmGetWindowAttribute(h, 14, out cl, 4) == 0 && cl != 0 && cl != 2) return true;
        int len = W.GetWindowTextLengthW(h); if (len <= 0) return true; int pid; W.GetWindowThreadProcessId(h, out pid); P owner; if (!all.TryGetValue(pid, out owner)) return true;
        if (owner.name.Equals("ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase)) { int inner = 0; W.EnumChildWindows(h, (c, l2) => { int cp; W.GetWindowThreadProcessId(c, out cp); if (cp != pid) { inner = cp; return false; } return true; }, IntPtr.Zero); if (inner != 0 && all.ContainsKey(inner)) pid = inner; }
        if (!win.ContainsKey(pid)) { win[pid] = h; var sb = new StringBuilder(Math.Min(len, 200) + 1); W.GetWindowTextW(h, sb, sb.Capacity); titles[pid] = sb.ToString(); }
        if (W.IsHungAppWindow(h)) hung.Add(pid);
        if (h == fgw && !mine.Contains(pid)) fg = pid;
        if (prev == 0 && cl == 0 && (ex & 0x8) == 0 && !mine.Contains(pid)) prev = pid;
        return true; }, IntPtr.Zero);
      var b = new StringBuilder(64 * 1024); var sbx = new StringBuilder();
      foreach (var p in all.Values) { long key = ((long)p.pid << 40) ^ (p.start & 0xffffffffffL); P k; if (known.TryGetValue(key, out k)) { p.exe = k.exe; p.critical = k.critical; continue; }
        bool crit; string path = PathOf(p.pid, out crit); p.critical = crit;
        if (path != null) { Exe x; if (!exes.TryGetValue(path, out x)) { x = new Exe { id = exes.Count, path = path, name = NameOf(path, p.name), icon = IconOf(path) }; exes[path] = x;
            sbx.Append("{\"t\":\"exe\",\"id\":").Append(x.id).Append(",\"path\":"); Str(sbx, x.path); sbx.Append(",\"name\":"); if (x.name != null) Str(sbx, x.name); else sbx.Append("null"); sbx.Append(",\"icon\":"); if (x.icon != null) Str(sbx, x.icon); else sbx.Append("null"); sbx.Append("}\n"); }
          p.exe = x.id; } else p.exe = -1;
        known[key] = p; }
      if (known.Count > all.Count * 2 + 200) { var live = new HashSet<long>(all.Values.Select(p => ((long)p.pid << 40) ^ (p.start & 0xffffffffffL))); foreach (var dead in known.Keys.Where(x => !live.Contains(x)).ToList()) known.Remove(dead); }
      b.Append("{\"t\":\"tick\",\"at\":").Append(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()).Append(",\"dt\":").Append(dt).Append(",\"n\":").Append(cores).Append(",\"fg\":").Append(fg).Append(",\"prev\":").Append(prev).Append(",\"shell\":").Append(shell).Append(",\"p\":[");
      bool f1 = true; double wall = dt * 10000.0 * cores; /* 100 ns units, all threads */
      foreach (var p in all.Values) { P a; before.TryGetValue(p.pid, out a); if (a != null && a.start != p.start) a = null;
        double cpu = a == null ? 0 : Math.Max(0, Math.Min(100, (p.cpu - a.cpu) * 100.0 / wall)); double io = a == null ? 0 : Math.Max(0, (p.io - a.io) * 1000.0 / dt); double g; gpu.TryGetValue(p.pid, out g);
        int flags = (win.ContainsKey(p.pid) ? 1 : 0) | (hung.Contains(p.pid) ? 2 : 0) | (p.critical ? 4 : 0) | (p.session == 0 ? 8 : 0);
        if (!f1) b.Append(','); f1 = false;
        b.Append('[').Append(p.pid).Append(',').Append(p.ppid).Append(','); Str(b, p.name); b.Append(',').Append(cpu.ToString("0.0", ci)).Append(',').Append(p.mem).Append(',').Append(Math.Min(100, g).ToString("0.0", ci)).Append(',').Append(Math.Round(io).ToString(ci)).Append(',').Append(Unix(p.start)).Append(',').Append(p.cpu / 10000).Append(',').Append(flags).Append(',').Append(p.exe).Append(']'); }
      b.Append("],\"w\":{"); bool f2 = true; foreach (var t in titles) { if (!f2) b.Append(','); f2 = false; b.Append('"').Append(t.Key).Append("\":"); Str(b, t.Value); } b.Append("}}");
      try { if (sbx.Length > 0) o.Write(sbx.ToString()); o.WriteLine(b.ToString()); } catch { return; }
      before = all;
    }
  }
  // compares one reading of this process with what .NET says about it, so the layout is known to be right on this Windows
  static void SelfCheck(StreamWriter o) {
    var all = Read(); var me = Process.GetCurrentProcess(); P p; all.TryGetValue(me.Id, out p); bool crit; string path = PathOf(me.Id, out crit);
    var b = new StringBuilder("{\"count\":"); b.Append(all.Count).Append(",\"found\":").Append(p != null ? "true" : "false");
    if (p != null) { b.Append(",\"name\":"); Str(b, p.name); b.Append(",\"ppid\":").Append(p.ppid).Append(",\"privateWs\":").Append(p.mem).Append(",\"ws\":").Append(me.WorkingSet64).Append(",\"privateBytes\":").Append(me.PrivateMemorySize64).Append(",\"startMs\":").Append(Unix(p.start)).Append(",\"netStartMs\":").Append(new DateTimeOffset(me.StartTime.ToUniversalTime()).ToUnixTimeMilliseconds()).Append(",\"cpuMs\":").Append(p.cpu / 10000).Append(",\"netCpuMs\":").Append((long)me.TotalProcessorTime.TotalMilliseconds).Append(",\"session\":").Append(p.session).Append(",\"netSession\":").Append(me.SessionId).Append(",\"io\":").Append(p.io); }
    b.Append(",\"path\":"); Str(b, path); b.Append(",\"critical\":").Append(crit ? "true" : "false"); bool sc; PathOf(4, out sc); b.Append(",\"systemPathOpen\":").Append(PathOf(4, out sc) != null ? "true" : "false");
    P sys; b.Append(",\"pid4\":"); Str(b, all.TryGetValue(4, out sys) ? sys.name : null); b.Append("}"); o.WriteLine(b.ToString());
  }
}
