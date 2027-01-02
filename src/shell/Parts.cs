// Shell parts: everything beyond the core (app bars, the launcher, files, keys, quick settings...). Each part is one class in its
// own file that implements IShellPart; the core finds them all when it starts. A part that fails to start is logged and left out,
// never taking the desktop down with it.
using System;
using System.Collections.Generic;
using System.Linq;

interface IShellPart {
    /// Short name, shown in "hello" and the log.
    string Name { get; }
    /// Called once, on the desktop's thread, after the core's windows exist. In test mode (ctx.Test) a part must change nothing
    /// on the PC: no registry, no keyboard hooks, no system settings, no taking over Explorer's jobs.
    void Start(ShellContext ctx);
    /// A request from the pipe, such as "apps.list". Return false when it isn't this part's. It runs on the desktop's thread, so it
    /// must never wait there: anything that waits or starts something slow answers with a Task<object> instead (the core sends
    /// it when it finishes), and starts apps through Launcher.
    bool Do(string what, Dictionary<string, object> q, out object answer);
    /// The shell is handing over or ending: undo anything temporary.
    void Stop();
}

/// What a part may use. All callbacks run on the desktop's thread.
class ShellContext {
    public bool Test;
    /// Sends an event to everyone listening on the pipe: Say("apps.changed", data).
    public Action<string, object> Say;
    /// Runs something on the desktop's thread (from a part's own background thread).
    public Action<Action> Post;
    /// The same, for an answer: runs f on the desktop's thread and gives what it returns as a Task (after waiting elsewhere first).
    public System.Threading.Tasks.Task<object> Desk(Func<object> f) {
        var t = new System.Threading.Tasks.TaskCompletionSource<object>();
        Post(() => { try { t.SetResult(f()); } catch (Exception x) { t.SetException(x); } });
        return t.Task;
    }
    /// The core's hidden window (hot keys, display and device messages arrive here).
    public RawWindow Hook;
    public Tray Tray; public Tasks Tasks;
    /// Windows that belong to the shell itself and must never be listed as apps: add any window a part creates.
    public HashSet<IntPtr> Mine;
    /// Extra handlers for messages to the hook window: return a value to answer it, or null to pass it on.
    public readonly List<Func<uint, IntPtr, IntPtr, IntPtr?>> HookMessage = new List<Func<uint, IntPtr, IntPtr, IntPtr?>>();
    /// Called for every shell hook message (window opened, closed, focused, flashing) after the window list has seen it.
    public readonly List<Action<IntPtr, IntPtr>> ShellHook = new List<Action<IntPtr, IntPtr>>();
}

/// Small helpers for reading requests.
static class Q {
    public static string S(Dictionary<string, object> q, string k) { return q != null && q.ContainsKey(k) && q[k] != null ? Convert.ToString(q[k]) : ""; }
    public static long L(Dictionary<string, object> q, string k) { return q != null && q.ContainsKey(k) && q[k] != null ? Convert.ToInt64(q[k]) : 0; }
    public static bool B(Dictionary<string, object> q, string k) { return q != null && q.ContainsKey(k) && q[k] is bool && (bool)q[k]; }
}

static class Parts {
    public static List<IShellPart> StartAll(ShellContext ctx) {
        var started = new List<IShellPart>();
        foreach (var t in typeof(Parts).Assembly.GetTypes().Where(t => typeof(IShellPart).IsAssignableFrom(t) && !t.IsAbstract && !t.IsInterface).OrderBy(t => t.Name)) {
            IShellPart p = null;
            try { p = (IShellPart)Activator.CreateInstance(t); p.Start(ctx); started.Add(p); Core.Log("part started: " + p.Name); }
            catch (Exception x) { Core.Log("part " + (p != null ? p.Name : t.Name) + " could not start, left out: " + x); }
        }
        return started;
    }
}
