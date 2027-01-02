// Starting apps, links and Settings pages with no Explorer, for every part (the launcher, the Run box, quick settings, the keys).
// Without Explorer, Windows' calls that start Store apps and the links they open (ms-settings:, ms-screenclip: and the like)
// wait about 45 seconds and then say they failed (0x80040905): they wait for an answer only Explorer gives. Store apps that are
// ordinary windows inside (the new Notepad, Snipping Tool) open anyway; ones that need Explorer's frame (Settings, seen in the
// Sandbox) start a process that never shows a window. So nothing is ever started on the desktop's thread: each start runs on a
// thread of its own, and while Windows' call waits we watch the app's own processes. A window of theirs showing up means it
// opened, whatever the call says later; a process that shows no window within NO_WINDOW ms means it won't, and we say so.
//
//   Launcher.Run(job, steps)   tries each way to start it in turn, on its own thread. Answers a Task that finishes as soon as the
//                              outcome is known, or after QUICK ms with the job still under way (job.done false: "pending").
//   event apps.launched {app, from, how, ok, pid, error, seen, late, ms}   in the real shell ok only once a window of it showed (LaunchSeen.cs)
//                              the outcome of every start, once. from: apps, run, quick or keys. seen: decided by watching the
//                              app (its window showed, or it never did) rather than by Windows' answer. late: the request was
//                              already answered "under way" (or nobody waited, as for a key), so only this event tells how it went.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using A = AppsNative;

/// One start: what it is, and (once done) how it went.
class LaunchJob {
    public string app, from, how, family, error; public int pid; public bool ok, seen, late;
    public volatile bool done;
    /// How it stands, read once for an answer. If it isn't decided yet, the outcome will be "late" (only the event tells it).
    public void Snap(out bool known, out bool good, out int id, out string way, out string why) {
        lock (this) { known = done; good = ok; id = pid; way = how; why = error; if (!done) late = true; }
    }
    public readonly DateTime at = DateTime.UtcNow;
    internal readonly TaskCompletionSource<LaunchJob> end = new TaskCompletionSource<LaunchJob>();
    /// Processes of the app that started after we started it (the watcher fills it in).
    internal readonly List<int> appeared = new List<int>();
    public Dictionary<string, object> Event() {
        return new Dictionary<string, object> { { "app", app }, { "from", from }, { "how", how }, { "ok", ok }, { "pid", pid }, { "error", error }, { "seen", seen }, { "late", late }, { "ms", (int)(DateTime.UtcNow - at).TotalMilliseconds } };
    }
}

/// One way of starting it. run answers true when Windows started it (with pid when Windows says), or false with error.
class LaunchStep {
    public readonly string how; public readonly Func<LaunchStep, bool> run; public int pid; public string error, exe; /* exe: the program it runs, when known (a second copy handing over to the first is known by it) */
    public LaunchStep(string how, Func<LaunchStep, bool> run) { this.how = how; this.run = run; }
}

static class Launcher {
    /// How long a request waits for the outcome before answering "under way" (the rest comes as apps.launched).
    public const int QUICK = 1000;
    /// After this long with no outcome, the start counts as failed.
    const int LONGEST = 90000;
    /// A new process of the app that shows no window for this long, while Windows' call still waits, is not going to.
    const int NO_WINDOW = 15000;
    const string NO_WINDOW_WHY = "Windows started it but never showed its window. Without Explorer, Windows can't show some Store apps (Settings is one).";
    static ShellContext ctx;
    public static void Use(ShellContext c) { ctx = c; }

    public static Task<LaunchJob> Run(LaunchJob j, params LaunchStep[] steps) {
        if (steps.Length > 0) j.how = steps[0].how;
        if (ctx != null && !ctx.Test) N.AllowSetForegroundWindow(-1); /* the new app may come to the front: we are the shell */
        var verify = ctx != null && !ctx.Test; /* the real shell: a start counts once something of it is on the screen (LaunchSeen.cs) */
        var t = new Thread(() => {
            var was = verify ? LaunchSeen.Now() : null; /* what was on the screen and running just before */
            if (j.family != null) { var before = Running(j.family); /* that app's processes running before we start it */ new Thread(() => Watch(j, before)) { IsBackground = true, Name = "launch watch" }.Start(); }
            foreach (var s in steps) {
                if (j.done) return; /* already seen opening */
                bool ok = false; try { ok = s.run(s); } catch (Exception x) { s.error = x.Message; }
                if (ok && !verify) { Finish(j, true, s.how, s.pid, null, false); return; }
                if (ok) { /* Windows started it: opened once its window shows, else said plainly that nothing came */
                    var seen = LaunchSeen.Wait(j, was, s.pid, s.exe);
                    if (seen > 0) Finish(j, true, s.how, seen, null, true);
                    else Finish(j, false, s.how, s.pid, "Windows started it" + (s.pid > 0 ? " (process " + s.pid + ")" : "") + ", but no window of it came onto the screen in " + LaunchSeen.WAIT / 1000 + " s. Without Explorer some apps can't show; it may also be running out of sight.", true);
                    return;
                }
                if (j.done) { Core.Log("launch " + j.app + ": Windows' call came back (" + (s.error ?? "no") + ") after it had opened: nothing wrong"); return; } /* its window showed while the call still waited */
                if (s.error != null) Core.Log("launch " + j.app + ": " + s.how + " did not work (" + s.error + ")");
                j.error = s.error;
            }
            /* every way said no, but Windows' "no" can come while the app is opening: give it a moment to show up */
            if (j.family != null) {
                var until = DateTime.UtcNow.AddSeconds(4);
                while (!j.done && DateTime.UtcNow < until) Thread.Sleep(200);
                if (j.done) return;
                var shown = Shown(Running(j.family)); /* it was open already: Windows brings an open app forward */
                if (shown > 0) { Finish(j, true, j.how, shown, null, true); return; }
                bool any; lock (j) any = j.appeared.Count > 0;
                if (any) { Finish(j, false, j.how, 0, NO_WINDOW_WHY, true); return; }
            }
            Finish(j, false, j.how, 0, j.error ?? "Windows did not start it.", false);
        }) { IsBackground = true, Name = "launch" };
        t.SetApartmentState(ApartmentState.STA); t.Start();
        Task.Delay(LONGEST).ContinueWith(_ => Finish(j, false, j.how, 0, "Windows did not start it in time.", false));
        return Task.WhenAny(j.end.Task, Task.Delay(QUICK)).ContinueWith(_ => j);
    }

    /// Opens a link or file with Windows' own rules (for the keys and quick settings: nothing waits for the answer).
    /// nobodyWaits: no answer will say how it went (a key), so a failure is told as late.
    public static Task<LaunchJob> Open(string what, string from, bool nobodyWaits = false) {
        var j = new LaunchJob { app = what, from = from, late = nobodyWaits }; var own = OwnFor(what);
        if (own != null) return Own(j, own); /* ms-settings:, ms-windows-store:...: Windows can't show those apps without Explorer */
        var why = CantShow(what); if (why != null) { Finish(j, false, "refused", 0, why, false); return Task.FromResult(j); } /* said at once, not after 45 s */
        j.family = FamilyFor(what); return Run(j, ShellStep("protocol", what, null));
    }

    /// Workstation's own stand-in (OwnLinks, Activate.cs) for a link or app that Windows can't show without Explorer, or null when
    /// there is none or Explorer is the desktop (then Windows shows it itself).
    public static OwnLink OwnFor(string what) { var o = OwnLinks.For(what); return o == null || Core.ExplorerIsDesktop() ? null : o; }
    /// Opens our own stand-in instead: the screen is told (apps.handled) and opens it; Windows' older Sound window is started here.
    /// Decided at once: nothing waits on Windows.
    public static Task<LaunchJob> Own(LaunchJob j, OwnLink o) {
        if (o.handled == "sound") return Run(j, ShellStep("classic", Path.Combine(Environment.SystemDirectory, "rundll32.exe"), "shell32.dll,Control_RunDLL mmsys.cpl"));
        var ev = o.Event(j.app, j.from);
        if (ctx != null) ctx.Post(() => ctx.Say("apps.handled", ev));
        Finish(j, true, "own:" + o.handled, 0, null, false);
        return Task.FromResult(j);
    }

    public static LaunchStep ShellStep(string how, string file, string args, string verb = null, string dir = null) {
        return new LaunchStep(how, s => { int pid; string e; var ok = Shell(file, args, out pid, out e, verb, dir); s.pid = pid; s.error = e; if (ok && file != null && file.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) s.exe = file; return ok; });
    }
    public static LaunchStep StoreStep(string aumid, string args) {
        return new LaunchStep("activate", s => { string why; var pid = Activate(aumid, args, out why); s.pid = (int)pid; s.error = why; return pid > 0 || why == null; });
    }

    static void Finish(LaunchJob j, bool ok, string how, int pid, string error, bool seen) {
        Dictionary<string, object> ev;
        lock (j) { if (j.done) return; j.ok = ok; j.how = how; j.pid = pid; j.error = ok ? null : error; j.seen = seen; j.done = true; ev = j.Event(); }
        Core.Log("launch " + j.from + ": " + j.app + (ok ? " started (" + how + (pid > 0 ? ", pid " + pid : "") + (seen ? ", seen opening" : "") + ")" : " failed: " + error + (j.family != null ? " (watched " + j.family + ")" : "")) + " in " + ev["ms"] + " ms");
        if (ctx != null) ctx.Post(() => ctx.Say("apps.launched", ev));
        j.end.TrySetResult(j);
    }

    /// Watches for new processes of the app's package (a Store app, or the Store app a link opens) until the start is decided:
    /// one of them showing a window means it opened; one showing none for NO_WINDOW ms means it won't.
    static void Watch(LaunchJob j, HashSet<int> before) {
        var looked = new HashSet<int>(before); DateTime? first = null;
        while (!j.done && (DateTime.UtcNow - j.at).TotalMilliseconds < LONGEST) {
            foreach (var p in Process.GetProcesses()) {
                var id = p.Id; p.Dispose();
                if (!looked.Add(id)) continue;
                if (string.Equals(FamilyOf(id), j.family, StringComparison.OrdinalIgnoreCase)) { lock (j) j.appeared.Add(id); if (first == null) first = DateTime.UtcNow; }
            }
            List<int> mine; lock (j) mine = j.appeared.ToList();
            var shown = Shown(mine); if (shown > 0) { Finish(j, true, j.how, shown, null, true); return; }
            if (first != null && (DateTime.UtcNow - first.Value).TotalMilliseconds > NO_WINDOW) { Finish(j, false, j.how, 0, NO_WINDOW_WHY, true); return; }
            Thread.Sleep(250);
        }
    }

    /// The first of these processes that shows a window (visible, not hidden by Windows), or 0.
    static int Shown(ICollection<int> pids) {
        if (pids.Count == 0) return 0;
        var want = new HashSet<uint>(pids.Select(p => (uint)p)); int found = 0;
        N.EnumWindows((h, l) => { if (want.Contains(N.Pid(h)) && N.IsWindowVisible(h) && !N.Cloaked(h)) { found = (int)N.Pid(h); return false; } return true; }, IntPtr.Zero);
        return found;
    }

    /// The processes of one app package running now.
    static HashSet<int> Running(string family) {
        var all = new HashSet<int>();
        foreach (var p in Process.GetProcesses()) { var id = p.Id; p.Dispose(); if (string.Equals(FamilyOf(id), family, StringComparison.OrdinalIgnoreCase)) all.Add(id); }
        return all;
    }

    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern int GetPackageFamilyName(IntPtr process, ref uint length, StringBuilder name);
    /// A process's app package family (Store apps only), or null.
    static string FamilyOf(int pid) {
        var h = N.OpenProcess(0x1000 /* QUERY_LIMITED_INFORMATION */, false, (uint)pid); if (h == IntPtr.Zero) return null;
        try { uint n = 256; var s = new StringBuilder((int)n); return GetPackageFamilyName(h, ref n, s) == 0 ? s.ToString() : null; } finally { A.CloseHandle(h); }
    }

    /// The Store app package that will open this (an app id, shell:AppsFolder\<id>, a link, or a file), or null for a desktop app.
    public static string FamilyFor(string what) { var id = AppIdFor(what); var bang = id == null ? -1 : id.IndexOf('!'); return bang > 0 ? id.Substring(0, bang) : null; }
    /// The Store app (family!app) that will open this, or null for a desktop app.
    public static string AppIdFor(string what) {
        if (string.IsNullOrEmpty(what)) return null;
        if (what.StartsWith("shell:AppsFolder\\", StringComparison.OrdinalIgnoreCase)) what = what.Substring(17);
        var bang = what.IndexOf('!');
        if (bang > 0 && what.IndexOfAny(new[] { ':', '\\', '/' }) < 0) return what;
        string assoc = null; var colon = what.IndexOf(':');
        if (colon > 1 && System.Text.RegularExpressions.Regex.IsMatch(what.Substring(0, colon), @"^[a-zA-Z][a-zA-Z0-9+.\-]+$")) assoc = what.Substring(0, colon);
        else { try { var ext = Path.GetExtension(what.Trim('"')); if (!string.IsNullOrEmpty(ext) && ext != ".exe" && ext != ".lnk") assoc = ext; } catch { } }
        if (assoc == null) return null;
        var b = new StringBuilder(512); int size = b.Capacity;
        if (A.AssocQueryString(0x20 /* NOTRUNCATE */ | 0x400 /* INIT_IGNOREUNKNOWN */, 21 /* ASSOCSTR_APPID */, assoc, null, b, ref size) != 0) return null;
        var aumid = b.ToString(); return aumid.IndexOf('!') > 0 ? aumid : null;
    }

    /// Why this can't open on a desktop with no Explorer, said at once, or null. A Store app of the older kind (or a link or file one opens)
    /// can only show while Explorer runs: Windows starts it hidden and reports an error 45 seconds later (StoreKind, Activate.cs).
    public static string CantShow(string what, string name = null) {
        var id = AppIdFor(what); if (id == null || !StoreKind.NeedsExplorer(id) || Core.ExplorerIsDesktop()) return null;
        if (StoreKind.Hosted(id)) return (name != null ? name + " is" : "It opens in") + " part of Windows' own shell, which Windows' Explorer shows, so it can't open on this desktop.";
        return (name != null ? name + " is" : "It opens in") + " one of Windows' older Store apps, which only show while Windows' Explorer runs, so it can't open on this desktop.";
    }
    /// shell:AppsFolder\<id> through Windows' shell: only while Explorer is the desktop. Without it Windows answers "Class not registered"
    /// (0x80070154) at once for every app, even ones that open by their app id (Sandbox, activate-run.ps1), so it is never tried then.
    public static LaunchStep AppsFolderStep(string id, string args) { return Core.ExplorerIsDesktop() ? ShellStep("shell", "shell:AppsFolder\\" + id, args) : null; }
    /// Runs the ways that apply (null ones are left out).
    public static Task<LaunchJob> RunSome(LaunchJob j, params LaunchStep[] steps) { var list = steps.Where(x => x != null).ToArray(); return list.Length > 0 ? Run(j, list) : Run(j, ShellStep("shell", "shell:AppsFolder\\" + j.app, null)); }

    /// Starts a Store app the way Start does. Answers its process id, or 0 and why not.
    static uint Activate(string aumid, string args, out string why) {
        why = null; object m = null;
        try {
            m = new A.ApplicationActivationManager(); uint pid; var hr = ((A.IApplicationActivationManager)m).ActivateApplication(aumid, string.IsNullOrEmpty(args) ? null : args, 0x2 /* AO_NOERRORUI: never Windows' own error box */, out pid);
            if (hr != 0) { why = "Windows said 0x" + hr.ToString("X8"); return 0; }
            return pid;
        } catch (Exception x) { why = x.Message; return 0; } finally { A.Free(m); }
    }

    /// Opens a file, shortcut, program or address with Windows' own rules, never showing Windows' error boxes.
    public static bool Shell(string file, string args, out int pid, out string error, string verb = null, string dir = null) {
        pid = 0; error = null;
        var i = new A.SHELLEXECUTEINFO { cbSize = Marshal.SizeOf(typeof(A.SHELLEXECUTEINFO)), fMask = A.SEE_MASK_NOCLOSEPROCESS | A.SEE_MASK_FLAG_NO_UI | A.SEE_MASK_NOASYNC | A.SEE_MASK_UNICODE, lpVerb = verb, lpFile = file, lpParameters = string.IsNullOrEmpty(args) ? null : args, lpDirectory = dir ?? Apps.Home, nShow = Core.Test ? 4 /* SW_SHOWNOACTIVATE: checks never take the keyboard */ : 1 };
        if (!A.ShellExecuteEx(ref i)) { var e = Marshal.GetLastWin32Error(); error = new System.ComponentModel.Win32Exception(e).Message + " (" + e + ")"; return false; }
        if (i.hProcess != IntPtr.Zero) { pid = (int)A.GetProcessId(i.hProcess); A.CloseHandle(i.hProcess); }
        return true;
    }
}
