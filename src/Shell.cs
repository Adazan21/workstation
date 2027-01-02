// The whole-desktop edition: the shell core (WorkstationShell.exe) starts Workstation.exe with --shell, and this is the line between
// them. It connects to the core's private pipe, passes the core's news (windows opening, closing, getting focus, flashing; tray icons)
// to the page, and the page's requests (bring a window forward, minimise, close, click a tray icon) back. One JSON per line each way.
// If the pipe drops (the core restarted), it connects again. Without --shell none of this runs: the Alongside edition is as it was.
//   to the page:   {t:'shell', on}                link up or down
//                  {t:'shell.ev', ev, data}       one of the core's events, as it sent it; a window gets its program's icon (icon)
//                  {t:'shell.ev', ev:'win.icon', data:{exe, icon}}   a program's icon made after its windows were sent (made once, off
//                                                 the pipe's thread, so 30 open apps never hold up the list)
//                  {t:'shell.re', id, ok, data, error}   the answer to the page's request id
//                  {t:'shell.ev', ev:'dormant', data}    the core stepped aside for Explorer until sign-out (also when "hello" finds it so)
//                  Workstation's own app windows (AppWindow.cs: Files...) come as the app they are, with its name and icon, not as Workstation.exe
//   from the page: {t:'shell.do', id, do, ...}    passed on as {id, do, ...}; places come in page pixels and go on in screen pixels
//                                                 (tray.click's "at", bar.set's "bar", tray.rects' "rects"; see Workstation.cs ShellDo)
// For checks beside Explorer, WS_SHELL_PIPE names another pipe (a test copy of the core: workstation-shell-test<id>).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

class ShellLink : IDisposable {
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32")] static extern IntPtr GetAncestor(IntPtr h, uint how);
    public static string PipeName { get { var p = Environment.GetEnvironmentVariable("WS_SHELL_PIPE"); return string.IsNullOrEmpty(p) ? "workstation-shell" : p; } }
    static readonly uint Me = (uint)Process.GetCurrentProcess().Id;
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 64 << 20 };
    readonly Action<string> say; readonly Action<Action> post; readonly Func<string, string> iconOf; readonly Func<IntPtr, string[]> own;
    readonly Dictionary<long, Action<string>> waiting = new Dictionary<long, Action<string>>(); readonly Dictionary<string, string> icons = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    readonly object gate = new object(); StreamWriter w; long next; volatile bool stop; public bool On { get; private set; }
    /// The core's process, from its "hello": bringing a window forward or opening a tray app's menu is allowed to it by this number.
    public int CorePid { get; private set; }
    /// When the last shortcut ("keys") came off the pipe, on Clock: Win+A and Win+N are timed hop by hop (Workstation.cs, bar.trace).
    public static double KeysAt;
    [DllImport("kernel32")] static extern void GetSystemTimePreciseAsFileTime(out long t);
    /// The wall clock to a fraction of a millisecond, as the core's Core.Clock and a page's performance.timeOrigin + performance.now().
    public static double Clock() { long t; GetSystemTimePreciseAsFileTime(out t); return (t - 116444736000000000L) / 10000.0; }

    /// say: a line for every page (on the desktop's thread); post: runs on the desktop's thread; iconOf: a program's icon as a picture;
    /// own: for one of Workstation's own app windows, [its app's name, its icon or null] (any thread), else null.
    public ShellLink(Action<string> say, Action<Action> post, Func<string, string> iconOf, Func<IntPtr, string[]> own = null) {
        this.say = say; this.post = post; this.iconOf = iconOf; this.own = own;
        new Thread(Run) { IsBackground = true, Name = "shell link" }.Start();
    }

    void Run() {
        int wait = 500;
        while (!stop) {
            try {
                using (var p = new NamedPipeClientStream(".", PipeName, PipeDirection.InOut, PipeOptions.Asynchronous)) { /* overlapped: a waiting read must never hold up a request being written (on a plain handle Windows queues them) */
                    p.Connect(2000); wait = 500;
                    var r = new StreamReader(p, new UTF8Encoding(false));
                    lock (gate) w = new StreamWriter(p, new UTF8Encoding(false));
                    On = true; CorePid = 0; Hello(); post(() => say("{\"t\":\"shell\",\"on\":true}"));
                    string line; while (!stop && (line = r.ReadLine()) != null) Heard(line);
                }
            } catch { }
            List<Action<string>> lost; lock (gate) { w = null; lost = new List<Action<string>>(waiting.Values); waiting.Clear(); }
            foreach (var f in lost) f(null); /* requests the old pipe never answered: answered "not connected" */
            if (On) { On = false; post(() => say("{\"t\":\"shell\",\"on\":false}")); }
            if (stop) return; Thread.Sleep(wait); wait = Math.Min(3000, wait * 2);
        }
    }

    /// One line from the core: an answer goes to whoever asked; an event goes to every page, with icons and "whose window is in front" added.
    void Heard(string line) {
        if (line.StartsWith("{\"ev\":\"keys\",")) { KeysAt = Clock(); var k = "{\"t\":\"shell.ev\"," + line.Substring(1); post(() => say(k)); return; } /* a shortcut: passed on as it came (nothing to dress), the moment it came kept for timing (KeysAt) */
        Dictionary<string, object> m; try { m = json.Deserialize<Dictionary<string, object>>(line); } catch { return; }
        if (m == null) return;
        object idv; if (m.TryGetValue("id", out idv) && idv != null && !m.ContainsKey("ev")) {
            long id; try { id = Convert.ToInt64(idv); } catch { return; }
            Action<string> f; lock (gate) { if (!waiting.TryGetValue(id, out f)) return; waiting.Remove(id); }
            object d; if (m.TryGetValue("data", out d)) Dress(d);
            f(json.Serialize(m)); return;
        }
        object ev, data; if (!m.TryGetValue("ev", out ev)) return; m.TryGetValue("data", out data);
        var e = ev as string; var dd = data as Dictionary<string, object>;
        if (e == "win.active" && dd != null) { var h = H(dd); uint pid; GetWindowThreadProcessId(h, out pid); dd["desk"] = pid == Me && Ours(h) == null; /* the desktop itself (where the bar is), not one of its app windows */ dd["owner"] = GetAncestor(h, 3 /* GA_ROOTOWNER */).ToInt64(); /* a dialog lights its app's key */ }
        else Dress(data);
        var text = json.Serialize(new Dictionary<string, object> { { "t", "shell.ev" }, { "ev", e }, { "data", data } });
        post(() => say(text));
    }

    string[] Ours(IntPtr h) { if (own == null || h == IntPtr.Zero) return null; try { return own(h); } catch { return null; } }
    static IntPtr H(Dictionary<string, object> d) { object v; try { return d.TryGetValue("hwnd", out v) && v != null ? (IntPtr)Convert.ToInt64(v) : IntPtr.Zero; } catch { return IntPtr.Zero; } }

    /// A window (or a list of them) gets its program's icon if it is made already; if not, it is made on a thread of its own and sent
    /// as win.icon when ready.
    void Dress(object d) {
        var list = d as System.Collections.IEnumerable; if (list != null && !(d is string) && !(d is Dictionary<string, object>)) { foreach (var x in list) Dress(x); return; }
        var one = d as Dictionary<string, object>; if (one == null) return;
        var mine = Ours(H(one)); if (mine != null) { one["app"] = mine[0]; one["exe"] = ""; /* never dressed as Workstation.exe, nor matched by its icon */ if (mine[1] != null) one["icon"] = mine[1]; else one.Remove("icon"); return; }
        object exe; if (!one.TryGetValue("exe", out exe) || !(exe is string) || ((string)exe).Length == 0) return;
        var path = (string)exe; string pic; bool make = false;
        lock (icons) if (!icons.TryGetValue(path, out pic)) { icons[path] = null; make = true; }
        if (pic != null) one["icon"] = pic;
        if (make) ThreadPool.QueueUserWorkItem(_ => {
            string p = null; try { p = iconOf(path); } catch { } if (p == null) return; lock (icons) icons[path] = p;
            var text = json.Serialize(new Dictionary<string, object> { { "t", "shell.ev" }, { "ev", "win.icon" }, { "data", new Dictionary<string, object> { { "exe", path }, { "icon", p } } } });
            post(() => say(text));
        });
    }

    /// Asks the core who it is, for CorePid. Its answer goes nowhere else.
    void Hello() {
        lock (gate) {
            var id = ++next; waiting[id] = line => { try { var r = json.Deserialize<Dictionary<string, object>>(line ?? "null"); var d = r != null && r.ContainsKey("data") ? r["data"] as Dictionary<string, object> : null; if (d != null && d.ContainsKey("pid")) CorePid = Convert.ToInt32(d["pid"]); object dm; if (d != null && d.TryGetValue("dormant", out dm) && dm is bool && (bool)dm) post(() => say("{\"t\":\"shell.ev\",\"ev\":\"dormant\",\"data\":{\"why\":\"hello\"}}")); /* it had already stepped aside for Explorer: as if it said so now */ } catch { } };
            try { w.WriteLine("{\"id\":" + id + ",\"do\":\"hello\"}"); w.Flush(); } catch { waiting.Remove(id); }
        }
    }

    /// A request from the page. answer gets the core's reply line (already {t:'shell.re'} for the page), or a "not connected" one.
    public void Ask(Dictionary<string, object> q, object pageId, Action<string> answer) {
        Action<string> back = line => {
            Dictionary<string, object> r = null; if (line != null) try { r = json.Deserialize<Dictionary<string, object>>(line); } catch { }
            var o = new Dictionary<string, object> { { "t", "shell.re" }, { "id", pageId } };
            if (r == null) { o["ok"] = false; o["error"] = "The desktop's shell is not connected."; }
            else { object v; o["ok"] = r.TryGetValue("ok", out v) && v is bool && (bool)v; if (r.TryGetValue("data", out v)) o["data"] = v; if (r.TryGetValue("error", out v)) o["error"] = v; }
            var s = json.Serialize(o); post(() => answer(s));
        };
        var send = new Dictionary<string, object>(q); send.Remove("t"); long id;
        lock (gate) {
            if (w == null) { back(null); return; }
            id = ++next; send["id"] = id; waiting[id] = back;
            try { w.WriteLine(json.Serialize(send)); w.Flush(); } catch { waiting.Remove(id); back(null); }
        }
    }

    public void Dispose() { stop = true; lock (gate) try { if (w != null) w.BaseStream.Dispose(); } catch { } }
}
