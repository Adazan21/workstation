// Shares the processor between projects while they compete, by the sliders you set, and gives everything back afterwards.
// Reads and writes one JSON line at a time. It only touches programs working inside a listed project folder, and their children.
// Needs no administrator rights. What it changed is noted in a file, so a crash cannot leave a program limited.
using System; using System.Collections; using System.Collections.Generic; using System.Diagnostics; using System.IO; using System.Linq; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Web.Script.Serialization;

static class Share {
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, int pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr h, IntPtr at, byte[] b, IntPtr n, out IntPtr got);
    [DllImport("kernel32.dll")] static extern bool GetProcessAffinityMask(IntPtr h, out UIntPtr p, out UIntPtr s);
    [DllImport("kernel32.dll")] static extern bool SetProcessAffinityMask(IntPtr h, UIntPtr m);
    [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h, out long c, out long e, out long k, out long u);
    [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle, out long k, out long u);
    [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint f, uint p);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr s, ref ENTRY e);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr s, ref ENTRY e);
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int c, ref BASIC b, int n, out int got);
    [DllImport("gdi32.dll")] static extern int D3DKMTSetProcessSchedulingPriorityClass(IntPtr h, int c);
    [DllImport("gdi32.dll")] static extern int D3DKMTGetProcessSchedulingPriorityClass(IntPtr h, out int c);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct ENTRY { public uint size, use; public int pid; public IntPtr heap; public uint mod, threads; public int parent; public int pri; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string exe; }
    [StructLayout(LayoutKind.Sequential)] struct BASIC { public IntPtr a, peb, b, c, d, e; }

    class P { public int pid, parent; public string exe, cwd; public long born, cpu; }
    class Proj { public string cwd; public double share = 50, cpu; public int n, threads; public List<P> ps = new List<P>(); }
    class Was { public long born; public ulong mask; public int gpu; public ulong given; }
    static readonly JavaScriptSerializer J = new JavaScriptSerializer(); static readonly object gate = new object();
    static List<Proj> want = new List<Proj>(); static bool on; static double gpu; static readonly Dictionary<int, P> known = new Dictionary<int, P>(); static readonly Dictionary<int, Was> changed = new Dictionary<int, Was>();
    static string note; static readonly HashSet<string> Never = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "Workstation.exe", "Share.exe", "msedgewebview2.exe", "explorer.exe", "dwm.exe", "csrss.exe", "winlogon.exe", "services.exe", "lsass.exe", "svchost.exe", "audiodg.exe" };

    static string Norm(string p) { return string.IsNullOrEmpty(p) ? "" : p.Replace('/', '\\').TrimEnd('\\').ToLowerInvariant(); }
    // a folder so broad that half the PC lives in it is not a project
    static bool Broad(string p) { var home = Norm(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)); return p.Length < 4 || p == home || home.StartsWith(p + "\\") || p.StartsWith(Norm(Environment.GetFolderPath(Environment.SpecialFolder.Windows))); }
    static long Ptr(IntPtr h, long at) { var b = new byte[8]; IntPtr g; return ReadProcessMemory(h, (IntPtr)at, b, (IntPtr)8, out g) ? BitConverter.ToInt64(b, 0) : 0; }
    static string Cwd(int pid) {
        var h = OpenProcess(0x1010, false, pid); if (h == IntPtr.Zero) return ""; try { var b = new BASIC(); int n; if (NtQueryInformationProcess(h, 0, ref b, Marshal.SizeOf(b), out n) != 0 || b.peb == IntPtr.Zero) return ""; var pp = Ptr(h, (long)b.peb + 0x20); if (pp == 0) return ""; var l = new byte[2]; IntPtr g; if (!ReadProcessMemory(h, (IntPtr)(pp + 0x38), l, (IntPtr)2, out g)) return ""; int len = BitConverter.ToUInt16(l, 0); var s = new byte[len]; return ReadProcessMemory(h, (IntPtr)Ptr(h, pp + 0x40), s, (IntPtr)len, out g) ? Encoding.Unicode.GetString(s) : ""; } finally { CloseHandle(h); }
    }
    static void Scan() {
        var alive = new HashSet<int>(); var s = CreateToolhelp32Snapshot(2, 0); var e = new ENTRY(); e.size = (uint)Marshal.SizeOf(e);
        for (var ok = Process32FirstW(s, ref e); ok; ok = Process32NextW(s, ref e)) { if (e.pid < 8) continue; var h = OpenProcess(0x1000, false, e.pid); if (h == IntPtr.Zero) continue; long c, x, k, u; var got = GetProcessTimes(h, out c, out x, out k, out u); CloseHandle(h); if (!got) continue; alive.Add(e.pid); P p; if (!known.TryGetValue(e.pid, out p) || p.born != c) known[e.pid] = p = new P { pid = e.pid, parent = e.parent, exe = e.exe, born = c, cpu = k + u, cwd = Norm(Cwd(e.pid)) }; p.parent = e.parent; now[e.pid] = k + u; }
        CloseHandle(s); foreach (var d in known.Keys.Where(k => !alive.Contains(k)).ToList()) { known.Remove(d); changed.Remove(d); }
    }
    static readonly Dictionary<int, long> now = new Dictionary<int, long>();
    static Proj Of(P p, List<Proj> ps, int depth) { if (Never.Contains(p.exe)) return null; var hit = ps.Where(q => p.cwd == q.cwd || p.cwd.StartsWith(q.cwd + "\\")).OrderByDescending(q => q.cwd.Length).FirstOrDefault(); if (hit != null) return hit; P up; return depth < 12 && known.TryGetValue(p.parent, out up) && up.born <= p.born ? Of(up, ps, depth + 1) : null; }

    static void Give(P p, ulong mask, bool low) {
        var h = OpenProcess(0x1200, false, p.pid); if (h == IntPtr.Zero) return; try { UIntPtr m, sys; if (!GetProcessAffinityMask(h, out m, out sys)) return; Was w; if (!changed.TryGetValue(p.pid, out w)) { int g; if (D3DKMTGetProcessSchedulingPriorityClass(h, out g) != 0) g = 2; var inherited = changed.Values.Any(q => q.given == (ulong)m); changed[p.pid] = w = new Was { born = p.born, mask = inherited ? (ulong)sys : (ulong)m, gpu = inherited ? 2 : g }; }
            var next = mask & (ulong)sys; if (next != 0 && (ulong)m != next && SetProcessAffinityMask(h, (UIntPtr)next)) w.given = next; if (low) D3DKMTSetProcessSchedulingPriorityClass(h, 1); else D3DKMTSetProcessSchedulingPriorityClass(h, w.gpu); } finally { CloseHandle(h); }
    }
    static void Back() { foreach (var c in changed) Restore(c.Key, c.Value); changed.Clear(); try { File.Delete(note); } catch { } }
    static void Restore(int pid, Was w) { var h = OpenProcess(0x1200, false, pid); if (h == IntPtr.Zero) return; long c, x, k, u; if (GetProcessTimes(h, out c, out x, out k, out u) && c == w.born) { SetProcessAffinityMask(h, (UIntPtr)w.mask); D3DKMTSetProcessSchedulingPriorityClass(h, w.gpu); } CloseHandle(h); }

    static void Main(string[] a) {
        note = a.Length > 0 ? a[0] : "share.txt"; double high = a.Length > 1 ? double.Parse(a[1]) : 80; Console.OutputEncoding = new UTF8Encoding(false);
        try { foreach (var l in File.ReadAllLines(note)) { var f = l.Split(' '); Restore(int.Parse(f[0]), new Was { born = long.Parse(f[1]), mask = ulong.Parse(f[2]), gpu = int.Parse(f[3]) }); } File.Delete(note); } catch { }
        var stop = false; new Thread(() => { var r = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8); string l; while ((l = r.ReadLine()) != null) try { var m = J.Deserialize<Dictionary<string, object>>(l); lock (gate) { if (m.ContainsKey("gpu")) gpu = Convert.ToDouble(m["gpu"]); if (m.ContainsKey("on")) on = (bool)m["on"]; if (m.ContainsKey("projects")) want = ((ArrayList)m["projects"]).Cast<Dictionary<string, object>>().Select(q => new Proj { cwd = Norm((string)q["cwd"]), share = Math.Max(5, Math.Min(100, Convert.ToDouble(q["share"]))) }).Where(q => !Broad(q.cwd)).GroupBy(q => q.cwd).Select(g => g.First()).ToList(); } } catch { } stop = true; }) { IsBackground = true }.Start();
        long i0, k0, u0; GetSystemTimes(out i0, out k0, out u0); int calm = 9, hot = 0; int cores = Environment.ProcessorCount; var active = false;
        while (!stop) {
            for (int z = 0; z < 20 && !stop; z++) Thread.Sleep(100); long i1, k1, u1; GetSystemTimes(out i1, out k1, out u1); double span = Math.Max(1, k1 + u1 - k0 - u0), total = 100 * (1 - (i1 - i0) / span); i0 = i1; k0 = k1; u0 = u1;
            lock (gate) {
                now.Clear(); Scan(); var ps = want; foreach (var q in ps) { q.cpu = 0; q.n = 0; q.threads = 0; q.ps.Clear(); }
                foreach (var p in known.Values) { long c; if (!now.TryGetValue(p.pid, out c)) continue; var used = 100.0 * (c - p.cpu) / span; p.cpu = c; var q = Of(p, ps, 0); if (q == null) continue; q.ps.Add(p); q.n++; q.cpu += used; }
                var rivals = ps.Where(q => q.cpu > (active ? 1.5 : 4)).ToList(); var fight = rivals.Count > 1 && (total > (active ? high * .5 : high) || gpu > 88); hot = fight ? hot + 1 : 0; calm = fight ? 0 : calm + 1; var was = active; active = on && (hot > 1 || active && calm < 2);
                if (active && rivals.Count > 1) {
                    var sum = rivals.Sum(q => q.share); var left = cores; var top = rivals.Max(q => q.share); int at = 0; var list = rivals.OrderByDescending(q => q.share).ToList();
                    for (int k = 0; k < list.Count; k++) { var q = list[k]; var rest = list.Count - k - 1; q.threads = k == list.Count - 1 ? left : Math.Max(1, Math.Min(left - rest, (int)Math.Round(cores * q.share / sum))); left -= q.threads; ulong mask = 0; for (int b = 0; b < q.threads; b++) mask |= 1UL << (at + b); at += q.threads; foreach (var p in q.ps) Give(p, mask, q.share < top); }
                    try { File.WriteAllLines(note, changed.Select(c => c.Key + " " + c.Value.born + " " + c.Value.mask + " " + c.Value.gpu)); } catch { }
                } else if (!active && was || !active && changed.Count > 0) Back();
                Console.WriteLine(J.Serialize(new { t = "share", on, active, cores, total = Math.Round(total), rows = ps.Select(q => new { q.cwd, q.share, cpu = Math.Round(Math.Min(100, q.cpu), 1), q.n, q.threads }).ToArray() })); Console.Out.Flush();
            }
        }
        lock (gate) Back();
    }
}
