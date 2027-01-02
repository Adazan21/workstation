// Apps open full screen (the whole-desktop edition's "Open apps full screen", Settings > System; on unless switched off). A normal app
// window that opens is maximised once, so it fills the screen with the 3D bar lying over it (the bar keeps no strip of its own: bar3d.js
// sends bar.set with reserve:false). Only real main windows: shown, on the bar's list of apps, with a title bar, a sizing border and a
// maximise box, not owned by another window, not a tool or always-on-top window, not a dialog, not already maximised, minimised or full
// screen, and not one that asks to keep its size (Workstation's Calculator, Clock and snip pictures set the window property
// "Workstation.KeepSize"). Each window once only: one you restore or resize afterwards is never maximised again.
// Apps often put back their own saved size a moment after they open, so the window is left to settle first (its place unchanged for a
// moment, at most about a second) and maximised after; one you start moving or resizing in that time is left as you put it. A window that
// opens behind the one you are using waits until it first comes to the front, so maximising it never pulls it over your work.
// Requests: windows.fill {on} switches it (remembered in data\shell\fill.json, so it is right from the very first window at sign-in);
// without "on" it answers how it stands. Events: win.fill {hwnd, did: "maximised" | "waiting" | "left", why}.
// Test mode changes nothing on the PC: it only acts on the windows of programs a check names (fill.test {pids}), and fill.test.front
// {hwnd} stands in for that window coming to the front (a check never takes the keyboard).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

class Fill : IShellPart {
    public string Name { get { return "fill"; } }

    class Wait { public IntPtr h; public DateTime born, still; public N.RECT rc; public bool front, settled, said; }
    ShellContext ctx; bool test, on = true;
    readonly Dictionary<IntPtr, Wait> waiting = new Dictionary<IntPtr, Wait>();
    readonly HashSet<IntPtr> done = new HashSet<IntPtr>(); /* decided once, for good */
    readonly HashSet<uint> testPids = new HashSet<uint>();
    readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer { Interval = 60 };
    N.WinEventProc moving; IntPtr movingHook; /* kept here so the collector never frees it while Windows still calls it */
    /// How long a new window is left to settle: at least FIRST after it shows, then unchanged for STILL, and never more than LONGEST.
    const int FIRST = 150, STILL = 120, LONGEST = 1200;
    const int ACTIVATED = 4, DESTROYED = 2, RUDE = 0x8004;
    const long WS_CHILD = 0x40000000, WS_CAPTION = 0x00C00000, WS_THICKFRAME = 0x00040000, WS_MAXIMIZEBOX = 0x00010000, WS_MAXIMIZE = 0x01000000;
    const long WS_EX_DLGMODALFRAME = 0x1, WS_EX_TOOLWINDOW = 0x80, WS_EX_TOPMOST = 0x8, WS_EX_NOACTIVATE = 0x08000000;
    const uint SC_MAXIMIZE = 0xF030, EVENT_SYSTEM_MOVESIZESTART = 0x000A;

    string File_ { get { return Path.Combine(Core.Dir, "fill.json"); } }

    public void Start(ShellContext ctx) {
        this.ctx = ctx; test = ctx.Test;
        if (!test) try { if (File.Exists(File_)) { var d = Core.Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(File_)); object v; if (d != null && d.TryGetValue("on", out v) && v is bool) on = (bool)v; } } catch { }
        ctx.Tasks.Added.Add(Joined);
        ctx.ShellHook.Add((w, l) => {
            int code = (int)w.ToInt64();
            if (code == DESTROYED) { waiting.Remove(l); done.Remove(l); }
            else if (code == ACTIVATED || code == RUDE) Front(l);
        });
        /* someone starting to drag or resize a window (out of context: nothing runs inside other apps) */
        moving = (hk, ev, h, obj, child, th, t) => { Wait x; if (obj != 0 || child != 0 || !waiting.TryGetValue(h, out x)) return; Leave(h, "you moved or resized it as it opened"); };
        movingHook = N.SetWinEventHook(EVENT_SYSTEM_MOVESIZESTART, EVENT_SYSTEM_MOVESIZESTART, IntPtr.Zero, moving, 0, 0, N.WINEVENT_OUTOFCONTEXT);
        tick.Tick += (s, e) => Phys(() => { Settle(); return 0; });
    }
    public void Stop() { tick.Stop(); if (movingHook != IntPtr.Zero) N.UnhookWinEvent(movingHook); movingHook = IntPtr.Zero; waiting.Clear(); }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "windows.fill":
                if (q != null && q.ContainsKey("on") && q["on"] is bool) {
                    var want = (bool)q["on"];
                    if (want != on) { on = want; Core.Log("open apps full screen: " + (on ? "on" : "off")); if (!on) waiting.Clear(); }
                    if (!test) try { Directory.CreateDirectory(Core.Dir); File.WriteAllText(File_, Core.Json.Serialize(new { on })); } catch { }
                }
                answer = new { on, waiting = waiting.Count }; return true;
            case "fill.test":
                if (!test) throw new InvalidOperationException("Only in test mode.");
                testPids.Clear(); if (q != null && q["pids"] is System.Collections.IEnumerable) foreach (var p in (System.Collections.IEnumerable)q["pids"]) testPids.Add(Convert.ToUInt32(p));
                answer = testPids.Count; return true;
            case "fill.test.front":
                if (!test) throw new InvalidOperationException("Only in test mode.");
                Front((IntPtr)Q.L(q, "hwnd")); answer = true; return true;
        }
        return false;
    }

    /// A window joined the bar's list: it waits to settle (a few timer ticks) before anything is decided.
    void Joined(IntPtr h) {
        if (!on || done.Contains(h) || waiting.ContainsKey(h)) return;
        if (test && !testPids.Contains(N.Pid(h))) return; /* test mode: only a check's own windows */
        var r = Phys(() => { N.RECT x; GetWindowRect(h, out x); return x; });
        waiting[h] = new Wait { h = h, born = DateTime.UtcNow, still = DateTime.UtcNow, rc = r, front = N.GetForegroundWindow() == h };
        tick.Start();
    }

    /// It came to the front (or a check says so): one that waited for that is maximised now; one still settling remembers it.
    void Front(IntPtr h) {
        Wait x; if (!waiting.TryGetValue(h, out x)) return;
        x.front = true; if (x.settled) Phys(() => { Decide(x); return 0; });
    }

    void Settle() {
        var now = DateTime.UtcNow;
        foreach (var x in waiting.Values.ToList()) {
            if (!N.IsWindow(x.h)) { waiting.Remove(x.h); continue; }
            if (x.settled) continue;
            N.RECT r; GetWindowRect(x.h, out r);
            if (!Same(r, x.rc)) { x.rc = r; x.still = now; } /* the app is still putting its own size back */
            var age = (now - x.born).TotalMilliseconds;
            if (age < FIRST || (now - x.still).TotalMilliseconds < STILL && age < LONGEST) continue;
            x.settled = true; Decide(x);
        }
        if (!waiting.Values.Any(x => !x.settled)) tick.Stop();
    }

    /// Maximised, waiting for the front, or left as it is (and why).
    void Decide(Wait x) {
        var h = x.h; var why = Why(h);
        if (why != null) { Leave(h, why); return; }
        if (!x.front && N.GetForegroundWindow() != h) {
            if (!x.said) { x.said = true; ctx.Say("win.fill", new { hwnd = h.ToInt64(), did = "waiting", why = "it opened behind the window in front" }); }
            return;
        }
        waiting.Remove(h); done.Add(h);
        N.PostMessage(h, N.WM_SYSCOMMAND, (IntPtr)SC_MAXIMIZE, IntPtr.Zero); /* as its own maximise button: the app maximises itself */
        Core.Log("opened full screen: " + N.Text(h));
        ctx.Say("win.fill", new { hwnd = h.ToInt64(), did = "maximised", rect = new[] { x.rc.L, x.rc.T, x.rc.R, x.rc.B } });
    }
    void Leave(IntPtr h, string why) { waiting.Remove(h); done.Add(h); ctx.Say("win.fill", new { hwnd = h.ToInt64(), did = "left", why }); }

    /// Why a window is not one to open full screen, or null when it is.
    string Why(IntPtr h) {
        if (!on) return "open apps full screen is off";
        if (!N.IsWindow(h) || !N.IsWindowVisible(h) || N.Cloaked(h)) return "it is not shown";
        if (N.IsIconic(h)) return "it is minimised";
        if (!ctx.Tasks.Belongs(h)) return "it is not on the bar's list of apps";
        var style = N.GetWindowLongPtr(h, N.GWL_STYLE).ToInt64(); var ex = N.Ex(h);
        if ((style & WS_MAXIMIZE) != 0) return "it is maximised already";
        if ((style & WS_CHILD) != 0 || N.GetWindow(h, N.GW_OWNER) != IntPtr.Zero) return "it belongs to another window";
        if ((ex & (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE)) != 0) return "it is a tool window";
        if ((ex & WS_EX_TOPMOST) != 0) return "it stays on top of other windows";
        if ((ex & WS_EX_DLGMODALFRAME) != 0 || N.Class(h) == "#32770") return "it is a dialog";
        if ((style & WS_CAPTION) != WS_CAPTION) return "it has no title bar (a splash screen or a game)";
        if ((style & WS_THICKFRAME) == 0 || (style & WS_MAXIMIZEBOX) == 0) return "it has a fixed size";
        if (GetProp(h, "Workstation.KeepSize") != IntPtr.Zero) return "it keeps its own size";
        N.RECT r; GetWindowRect(h, out r);
        if (r.R - r.L < 160 || r.B - r.T < 90) return "it is too small to be an app's main window";
        var mi = new MONITORINFO { cbSize = Marshal.SizeOf(typeof(MONITORINFO)) };
        if (GetMonitorInfo(MonitorFromWindow(h, 2), ref mi) && r.L <= mi.rcMonitor.L && r.T <= mi.rcMonitor.T && r.R >= mi.rcMonitor.R && r.B >= mi.rcMonitor.B) return "it is full screen already";
        var app = Path.GetFileNameWithoutExtension(N.ExeOf(N.Pid(h)));
        if (app.Equals("WorkstationShell", StringComparison.OrdinalIgnoreCase)) return "it is the shell's own";
        return null;
    }

    static bool Same(N.RECT a, N.RECT b) { return a.L == b.L && a.T == b.T && a.R == b.R && a.B == b.B; }
    /// Places in real screen pixels: the core itself isn't DPI-aware (as AppBar.cs).
    static T Phys<T>(Func<T> f) {
        var old = IntPtr.Zero;
        try { old = SetThreadDpiAwarenessContext((IntPtr)(-4)); if (old == IntPtr.Zero) old = SetThreadDpiAwarenessContext((IntPtr)(-3)); } catch (EntryPointNotFoundException) { }
        try { return f(); } finally { if (old != IntPtr.Zero) SetThreadDpiAwarenessContext(old); }
    }

    [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cbSize; public N.RECT rcMonitor, rcWork; public uint dwFlags; }
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out N.RECT r);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern IntPtr GetProp(IntPtr h, string name);
    [DllImport("user32")] static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
    [DllImport("user32")] static extern bool GetMonitorInfo(IntPtr h, ref MONITORINFO mi);
    [DllImport("user32")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
}
