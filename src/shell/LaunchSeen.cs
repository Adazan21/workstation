// Whether a start really put something on the screen (Launcher.cs). Windows' answer only says a process started: with no Explorer a
// process can start and never show anything (Click to Do, some Store apps, Edge in the Sandbox proof run: all reported working, nothing
// on the screen). So a start counts as opened only once a window of it shows, within WAIT ms; otherwise it is said plainly that nothing
// came. A window of it: a new visible window (not hidden by Windows, of a real size) of the process Windows started, of a process that
// one started (a launcher's child), of the same program (a second copy that handed over to the one already running, as browsers do),
// or of the app's package (Store apps); or such a program's window coming to the front. With no process to go by (Windows handed the
// start to a running app), any program started since, or the window in front changing to another program's, counts.
//   launcher.test.seen {before: {windows: [h], pids: [p], front}, windows: [{h, pid, visible, cloaked, w, h}], procs: [{pid, parent, exe}],
//                       front, pid, exe, family: [p]}   (test mode) the decision alone, on made-up windows and processes
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;

class SeenWin { public long hwnd; public int pid; public bool visible, cloaked; public int w, h; }
class SeenProc { public int pid, parent; public string exe; }
/// What was there just before the start.
class SeenBefore { public HashSet<long> windows = new HashSet<long>(); public HashSet<int> pids = new HashSet<int>(); public long front; }

static class LaunchSeen {
    /// How long a start may take to show its first window before it counts as not opened (a cold start of a big app is well under this).
    public const int WAIT = 20000;

    public static SeenBefore Now() {
        var b = new SeenBefore { front = N.GetForegroundWindow().ToInt64() };
        foreach (var w in Windows()) if (w.visible) b.windows.Add(w.hwnd);
        foreach (var p in Procs().Keys) b.pids.Add(p);
        return b;
    }

    /// The process whose window shows that the start opened, or 0 (not yet).
    public static int Decide(SeenBefore before, List<SeenWin> wins, Dictionary<int, SeenProc> procs, long front, int pid, string exe, ICollection<int> family, int me) {
        var exeName = string.IsNullOrEmpty(exe) ? null : Path.GetFileName(exe).ToLowerInvariant();
        Func<int, bool> related = p => {
            if (p <= 0 || p == me) return false;
            if (p == pid || family != null && family.Contains(p)) return true;
            SeenProc sp; if (!procs.TryGetValue(p, out sp)) return pid <= 0 && !before.pids.Contains(p);
            if (exeName != null && !string.IsNullOrEmpty(sp.exe) && Path.GetFileName(sp.exe).ToLowerInvariant() == exeName) return true; /* a second copy handed over to the first */
            if (pid > 0) { var at = sp; for (int i = 0; i < 8 && at != null && !before.pids.Contains(at.pid); i++) { if (at.parent == pid) return true; SeenProc up; at = procs.TryGetValue(at.parent, out up) ? up : null; } return false; } /* started by the one Windows started */
            return !before.pids.Contains(p); /* no process to go by: any program started since */
        };
        foreach (var w in wins) {
            if (!w.visible || w.cloaked || w.w < 40 || w.h < 40) continue;
            var isNew = !before.windows.Contains(w.hwnd); var cameForward = w.hwnd == front && front != before.front;
            if ((isNew || cameForward) && related(w.pid)) return w.pid;
        }
        return 0;
    }

    /// Watches until a window of the start shows (answers its process), the job is decided elsewhere, or WAIT ms pass (answers 0).
    public static int Wait(LaunchJob j, SeenBefore before, int pid, string exe) {
        var me = Process.GetCurrentProcess().Id; var sw = Stopwatch.StartNew();
        if (string.IsNullOrEmpty(exe) && pid > 0) exe = N.ExeOf((uint)pid);
        while (!j.done && sw.ElapsedMilliseconds < WAIT) {
            List<int> fam; lock (j) fam = j.appeared.ToList();
            var got = Decide(before, Windows(), Procs(), N.GetForegroundWindow().ToInt64(), pid, exe, fam, me);
            if (got > 0) return got;
            Thread.Sleep(sw.ElapsedMilliseconds < 2000 ? 50 : 200);
        }
        return 0;
    }

    public static List<SeenWin> Windows() {
        var l = new List<SeenWin>();
        N.EnumWindows((h, x) => { var vis = N.IsWindowVisible(h); var w = new SeenWin { hwnd = h.ToInt64(), pid = (int)N.Pid(h), visible = vis }; if (vis) { w.cloaked = N.Cloaked(h); N.RECT r; if (K.GetWindowRect(h, out r)) { w.w = r.R - r.L; w.h = r.B - r.T; } } l.Add(w); return true; }, IntPtr.Zero);
        return l;
    }
    public static Dictionary<int, SeenProc> Procs() {
        var all = new Dictionary<int, SeenProc>();
        try { var h = CreateToolhelp32Snapshot(2, 0); if (h == (IntPtr)(-1)) return all; try { var e = new PE { size = (uint)Marshal.SizeOf(typeof(PE)) }; if (Process32First(h, ref e)) do { all[(int)e.pid] = new SeenProc { pid = (int)e.pid, parent = (int)e.parent, exe = e.exe }; } while (Process32Next(h, ref e)); } finally { N.CloseHandle(h); } } catch { }
        return all;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PE { public uint size, usage, pid; public IntPtr heap; public uint module, threads, parent; public int pri; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string exe; }
    [DllImport("kernel32")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool Process32First(IntPtr h, ref PE e);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool Process32Next(IntPtr h, ref PE e);

    /// launcher.test.seen: the decision alone (test mode), on made-up windows and processes.
    public static object Test(Dictionary<string, object> q) {
        Func<object, System.Collections.ArrayList> L = o => o as System.Collections.ArrayList ?? new System.Collections.ArrayList();
        var bq = q.ContainsKey("before") ? q["before"] as Dictionary<string, object> : null; var b = new SeenBefore();
        if (bq != null) { foreach (var x in L(bq.ContainsKey("windows") ? bq["windows"] : null)) b.windows.Add(Convert.ToInt64(x)); foreach (var x in L(bq.ContainsKey("pids") ? bq["pids"] : null)) b.pids.Add(Convert.ToInt32(x)); b.front = bq.ContainsKey("front") ? Q.L(bq, "front") : 0; }
        var wins = L(q.ContainsKey("windows") ? q["windows"] : null).Cast<Dictionary<string, object>>().Select(d => new SeenWin { hwnd = Q.L(d, "h"), pid = (int)Q.L(d, "pid"), visible = !d.ContainsKey("visible") || Q.B(d, "visible"), cloaked = Q.B(d, "cloaked"), w = d.ContainsKey("w") ? (int)Q.L(d, "w") : 800, h = d.ContainsKey("ht") ? (int)Q.L(d, "ht") : 600 }).ToList();
        var procs = L(q.ContainsKey("procs") ? q["procs"] : null).Cast<Dictionary<string, object>>().ToDictionary(d => (int)Q.L(d, "pid"), d => new SeenProc { pid = (int)Q.L(d, "pid"), parent = (int)Q.L(d, "parent"), exe = Q.S(d, "exe") });
        var fam = L(q.ContainsKey("family") ? q["family"] : null).Cast<object>().Select(x => Convert.ToInt32(x)).ToList();
        return new { seen = Decide(b, wins, procs, q.ContainsKey("front") ? Q.L(q, "front") : 0, (int)Q.L(q, "pid"), Q.S(q, "exe"), fam, -1) };
    }
}
