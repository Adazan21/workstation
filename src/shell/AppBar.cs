// App bars, the work area and full-screen apps: the questions other apps ask Explorer's taskbar, answered for Workstation's 3D bar.
//  - Docked toolbars (an app that sticks itself to a screen edge, like a stock ticker or a second taskbar) ask for room through
//    Windows' SHAppBarMessage. Windows sends each question to "Shell_TrayWnd" as WM_COPYDATA kind 0; this part answers it the
//    way Explorer does, writing answers back into the asking app's own shared memory.
//  - Workstation's screen says where the 3D bar sits on each monitor ("bar.set"). That room, plus every docked toolbar's, is kept
//    free (the "work area"), so maximised windows stop above the bar. Kept right when screens or scaling change. The bar on its own
//    always-on-top window (bar3d.js) says reserve:false instead: it lies over apps, which fill the whole screen under it, and it is still
//    the answer to "where is the taskbar?".
//  - "Where is my tray icon on screen?" (Shell_NotifyIconGetRect, kind 3) is answered from where the screen drew each icon.
//  - A game or video full screen on a monitor is noticed, so the bar can step aside ("fullscreen" event), and docked toolbars told.
// Test mode changes nothing on the PC: it works everything out and shows it ("appbar.state") but never sets the work area.
// Every position is in real screen pixels (what a per-monitor DPI-aware program sees), whatever the scaling.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;

class AppBar : IShellPart {
    public string Name { get { return "appbar"; } }

    /// What SHAppBarMessage asks (dwMessage), and what docked toolbars are told (their callback message's wParam).
    const uint ABM_NEW = 0, ABM_REMOVE = 1, ABM_QUERYPOS = 2, ABM_SETPOS = 3, ABM_GETSTATE = 4, ABM_GETTASKBARPOS = 5, ABM_ACTIVATE = 6,
        ABM_GETAUTOHIDEBAR = 7, ABM_SETAUTOHIDEBAR = 8, ABM_WINDOWPOSCHANGED = 9, ABM_SETSTATE = 10, ABM_GETAUTOHIDEBAREX = 11, ABM_SETAUTOHIDEBAREX = 12;
    const uint ABN_STATECHANGE = 0, ABN_POSCHANGED = 1, ABN_FULLSCREENAPP = 2;
    const int ABS_AUTOHIDE = 1, ABS_ALWAYSONTOP = 2;
    const uint LEFT = 0, TOP = 1, RIGHT = 2, BOTTOM = 3, NO_EDGE = uint.MaxValue;
    const uint WM_SETTINGCHANGE = 0x1A, WM_DISPLAYCHANGE = 0x7E, SPI_SETWORKAREA = 0x2F, SPIF_SENDCHANGE = 2;
    static readonly string[] EDGES = { "left", "top", "right", "bottom" };

    class Mon { public string device; public bool primary; public int dpi = 96; public N.RECT rect, work, current; }
    class Bar { public uint edge = BOTTOM; public N.RECT rect; public bool autohide, reserve = true; }
    class Docked { public IntPtr hwnd; public uint callback, pid, edge = NO_EDGE; public N.RECT rc; public bool placed; public string app; }
    class Full { public IntPtr hwnd; public string app; }
    /// One app bar question, as read from the message.
    class Ask { public IntPtr hwnd; public uint callback, edge, msg, pid; public N.RECT rc; public long lParam; public ulong shared; }

    ShellContext ctx; bool test;
    List<Mon> mons = new List<Mon>(); List<Mon> madeUp; /* test mode only: made-up monitors, so checks never depend on this PC's screens */
    readonly Dictionary<string, Bar> bars = new Dictionary<string, Bar>(StringComparer.OrdinalIgnoreCase);
    readonly List<Docked> docked = new List<Docked>();
    readonly Dictionary<string, IntPtr> autohide = new Dictionary<string, IntPtr>(StringComparer.OrdinalIgnoreCase); /* "device|edge" -> window */
    readonly Dictionary<string, Mon> original = new Dictionary<string, Mon>(StringComparer.OrdinalIgnoreCase); /* each screen as we found it */
    readonly Dictionary<string, N.RECT> applied = new Dictionary<string, N.RECT>(StringComparer.OrdinalIgnoreCase); /* the work area we last set */
    readonly Dictionary<string, N.RECT> iconRects = new Dictionary<string, N.RECT>();
    readonly Dictionary<string, Full> full = new Dictionary<string, Full>(StringComparer.OrdinalIgnoreCase);
    readonly Dictionary<uint, string> appNames = new Dictionary<uint, string>(); DateTime appNamesAge = DateTime.UtcNow;
    readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer { Interval = 1000 }, soon = new System.Windows.Forms.Timer { Interval = 250 };
    bool soonDisplay, soonSettings; string lastShape, lastSaid; object askedState;
    readonly List<DateTime> sets = new List<DateTime>(); bool fightLogged;

    public void Start(ShellContext ctx) {
        this.ctx = ctx; test = ctx.Test;
        Phys(() => { mons = ReadMonitors(); foreach (var m in mons) original[m.device] = Snapshot(m); lastShape = Shape(mons); Recompute(null, false); return 0; });
        ctx.Tray.CopyData[0] = cd => Phys(() => AppBarMessage(cd));
        ctx.Tray.CopyData[3] = cd => IconRect(cd);
        ctx.HookMessage.Add(HookMessage);
        ctx.ShellHook.Add((w, l) => { soon.Stop(); soon.Start(); }); /* a window opened, closed or came forward: look for full screen soon */
        tick.Tick += (s, e) => Phys(() => { Upkeep(); return 0; });
        soon.Tick += (s, e) => { soon.Stop(); Phys(() => { Soon(); return 0; }); };
        tick.Start();
    }

    /// Handing back (to Explorer, or ending): the work area goes back to how we found it, unless someone (Explorer coming back) has
    /// already set their own.
    public void Stop() {
        tick.Stop(); soon.Stop();
        if (test) return;
        Phys(() => {
            foreach (var m in ReadMonitors()) {
                Mon was; N.RECT ours; if (!original.TryGetValue(m.device, out was) || !applied.TryGetValue(m.device, out ours) || !Same(m.current, ours)) continue;
                var back = Same(was.rect, m.rect) ? was.current : m.rect; /* the screen changed size since: all of it */
                if (Same(back, m.current)) continue;
                if (SystemParametersInfo(SPI_SETWORKAREA, 0, ref back, SPIF_SENDCHANGE)) Core.Log("work area put back on " + m.device); else Core.Log("could not put the work area back on " + m.device);
            }
            return 0;
        });
    }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "bar.set": answer = Phys(() => SetBars(q)); return true;
            case "tray.rects": answer = SetIconRects(q); return true;
            case "appbar.state": answer = Phys(() => { Refresh(); return State(); }); return true;
            case "appbar.test.monitors":
                if (!test) throw new InvalidOperationException("Made-up screens are for test mode only.");
                answer = Phys(() => MadeUpMonitors(q)); return true;
        }
        return false;
    }

    // ---- Screens and the work area ----

    List<Mon> ReadMonitors() {
        if (madeUp != null) return madeUp.Select(m => new Mon { device = m.device, primary = m.primary, dpi = m.dpi, rect = m.rect, work = m.rect, current = m.current }).ToList();
        var list = new List<Mon>();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (h, dc, r, d) => {
            var mi = new MONITORINFOEX { cbSize = Marshal.SizeOf(typeof(MONITORINFOEX)) };
            if (!GetMonitorInfo(h, ref mi)) return true;
            uint dx = 96, dy; try { if (GetDpiForMonitor(h, 0, out dx, out dy) != 0) dx = 96; } catch { dx = 96; }
            list.Add(new Mon { device = mi.szDevice, primary = (mi.dwFlags & 1) != 0, dpi = (int)dx, rect = mi.rcMonitor, work = mi.rcMonitor, current = mi.rcWork });
            return true;
        }, IntPtr.Zero);
        return list;
    }

    static Mon Snapshot(Mon m) { return new Mon { device = m.device, primary = m.primary, dpi = m.dpi, rect = m.rect, work = m.work, current = m.current }; }
    static string Shape(List<Mon> list) { return string.Join(";", list.Select(m => m.device + "=" + R(m.rect) + "@" + m.dpi + (m.primary ? "*" : ""))); }
    static string R(N.RECT r) { return r.L + "," + r.T + "," + r.R + "," + r.B; }
    static bool Same(N.RECT a, N.RECT b) { return a.L == b.L && a.T == b.T && a.R == b.R && a.B == b.B; }

    /// What Windows has right now, for "appbar.state" and for keeping our work area.
    void Refresh() { var now = ReadMonitors(); foreach (var m in mons) { var n = now.FirstOrDefault(x => x.device == m.device); if (n != null) m.current = n.current; } }

    /// Works out every screen's work area: the whole screen, less the 3D bar (when it keeps its room) and every docked toolbar on it.
    /// Docked toolbars other than the one that just moved ("changed") are told, so they can fit around it.
    void Recompute(Docked changed, bool tellAll) {
        foreach (var m in mons) {
            var w = m.rect; Bar b;
            if (bars.TryGetValue(m.device, out b) && b.reserve && !b.autohide) Cut(ref w, m.rect, b.edge, b.rect);
            foreach (var d in docked) if (d.placed && MonOf(d.rc) == m) Cut(ref w, m.rect, d.edge, d.rc);
            m.work = w;
        }
        Apply();
        if (changed != null || tellAll) foreach (var d in docked.ToList()) if (d != changed) Tell(d, ABN_POSCHANGED, 0);
        SayChanged();
    }

    /// Takes a bar's room off one side. A bar may never leave less than a quarter of the screen, so a confused app can't swallow it.
    static void Cut(ref N.RECT w, N.RECT mon, uint edge, N.RECT r) {
        var n = w;
        switch (edge) {
            case LEFT: n.L = Math.Max(n.L, Math.Min(r.R, mon.R)); break;
            case TOP: n.T = Math.Max(n.T, Math.Min(r.B, mon.B)); break;
            case RIGHT: n.R = Math.Min(n.R, Math.Max(r.L, mon.L)); break;
            case BOTTOM: n.B = Math.Min(n.B, Math.Max(r.T, mon.T)); break;
            default: return;
        }
        if (n.R - n.L < (mon.R - mon.L) / 4 || n.B - n.T < (mon.B - mon.T) / 4) return;
        w = n;
    }

    /// Real mode only: tells Windows each screen's work area, when it differs from what Windows has. Windows then moves maximised
    /// windows to fit. At most 20 changes a minute, so we never fight another program back and forth forever.
    void Apply() {
        if (test) { foreach (var m in mons) applied[m.device] = m.work; return; }
        foreach (var m in mons) {
            if (Same(m.current, m.work)) { applied[m.device] = m.work; continue; }
            sets.RemoveAll(t => (DateTime.UtcNow - t).TotalSeconds > 60);
            if (sets.Count >= 20) { if (!fightLogged) Core.Log("something keeps changing the work area back: leaving it for a minute"); fightLogged = true; return; }
            sets.Add(DateTime.UtcNow); fightLogged = false;
            var r = m.work;
            if (SystemParametersInfo(SPI_SETWORKAREA, 0, ref r, SPIF_SENDCHANGE)) { applied[m.device] = m.work; m.current = m.work; }
            else Core.Log("Windows would not take the work area " + R(m.work) + " for " + m.device);
        }
    }

    /// The monitor a rectangle is mostly on; when it is on none, the nearest.
    Mon MonOf(N.RECT r) {
        Mon best = null; long most = 0;
        foreach (var m in mons) { var a = Overlap(m.rect, r); if (a > most) { most = a; best = m; } }
        if (best != null) return best;
        long cx = ((long)r.L + r.R) / 2, cy = ((long)r.T + r.B) / 2, near = long.MaxValue;
        foreach (var m in mons) {
            long dx = cx < m.rect.L ? m.rect.L - cx : cx > m.rect.R ? cx - m.rect.R : 0, dy = cy < m.rect.T ? m.rect.T - cy : cy > m.rect.B ? cy - m.rect.B : 0;
            if (dx * dx + dy * dy < near) { near = dx * dx + dy * dy; best = m; }
        }
        return best ?? Primary();
    }
    static long Overlap(N.RECT a, N.RECT b) { long w = Math.Min(a.R, b.R) - Math.Max(a.L, b.L), h = Math.Min(a.B, b.B) - Math.Max(a.T, b.T); return w > 0 && h > 0 ? w * h : 0; }
    Mon Primary() { return mons.FirstOrDefault(m => m.primary) ?? mons.FirstOrDefault(); }

    /// Screens were added, removed, resized or rescaled (WM_DISPLAYCHANGE), or a setting changed (WM_SETTINGCHANGE, which also
    /// comes when anyone sets the work area). Both come in bursts, so the work waits a moment (Soon).
    IntPtr? HookMessage(uint m, IntPtr w, IntPtr l) {
        if (m == WM_DISPLAYCHANGE) { soonDisplay = true; soon.Stop(); soon.Start(); }
        else if (m == WM_SETTINGCHANGE) { soonSettings = true; soon.Stop(); soon.Start(); }
        return null;
    }

    void Soon() {
        var display = soonDisplay; var settings = soonSettings; soonDisplay = soonSettings = false;
        if (display || settings) Screens(display ? "display" : "settings", display);
        CheckFull();
    }

    void Upkeep() {
        Prune(); Screens("settings", false); CheckFull();
        if ((DateTime.UtcNow - appNamesAge).TotalMinutes > 1) { appNames.Clear(); appNamesAge = DateTime.UtcNow; }
    }

    /// Reads the screens again. When they changed (or Windows said the display changed), everything is worked out afresh and the
    /// screen is told ("screens.changed"), so the 3D bar can measure itself again and send a new "bar.set". Otherwise, in real mode,
    /// puts our work area back if something else changed it.
    void Screens(string why, bool always) {
        var now = ReadMonitors(); var shape = Shape(now);
        if (always || shape != lastShape) {
            foreach (var m in now) if (!original.ContainsKey(m.device)) original[m.device] = Snapshot(m);
            mons = now; lastShape = shape; Recompute(null, true);
            ctx.Say("screens.changed", new { why, screens = mons.Select(Shown).ToList() });
            return;
        }
        foreach (var m in mons) { var n = now.FirstOrDefault(x => x.device == m.device); if (n != null) m.current = n.current; }
        if (!test && mons.Any(m => !Same(m.current, m.work))) { if (sets.Count < 20) Core.Log("the work area was changed by something else: putting ours back"); Apply(); SayChanged(); }
    }

    /// Docked toolbars whose window has gone (the app quit or crashed without saying goodbye) give their room back.
    void Prune() {
        var gone = docked.Where(d => !N.IsWindow(d.hwnd)).ToList();
        foreach (var k in autohide.Where(kv => !N.IsWindow(kv.Value)).Select(kv => kv.Key).ToList()) autohide.Remove(k);
        if (gone.Count == 0) return;
        foreach (var d in gone) { docked.Remove(d); Core.Log("docked toolbar gone: " + d.app); }
        Recompute(null, gone.Any(d => d.placed));
    }

    /// "bar.set": where the 3D bar is on each screen. Screens not listed have no bar. Each:
    ///   { device: "\\.\DISPLAY1" (or rect: that screen's rectangle), edge: "bottom", bar: {L,T,R,B}, autohide: false, reserve: true }
    /// reserve:false means the bar floats over windows and keeps no room; autohide:true also keeps none, as Explorer's does.
    object SetBars(Dictionary<string, object> q) {
        var list = q != null && q.ContainsKey("screens") ? q["screens"] as IEnumerable : null;
        if (list == null || q["screens"] is string) throw new ArgumentException("bar.set needs \"screens\": a list with one entry per screen that has the bar.");
        var next = new Dictionary<string, Bar>(StringComparer.OrdinalIgnoreCase); var unknown = new List<string>();
        foreach (var o in list) {
            var s = o as Dictionary<string, object>; if (s == null) continue;
            Mon m = null; var dev = Q.S(s, "device"); N.RECT r;
            if (dev != "") m = mons.FirstOrDefault(x => x.device.Equals(dev, StringComparison.OrdinalIgnoreCase));
            else if (Rect(s, "rect", out r)) m = mons.FirstOrDefault(x => Same(x.rect, r)) ?? MonOf(r);
            if (m == null) { unknown.Add(dev); continue; } /* a screen just unplugged: "screens.changed" follows */
            N.RECT br; if (!Rect(s, "bar", out br)) continue;
            var es = Q.S(s, "edge").ToLowerInvariant(); var edge = es == "" ? (int)BOTTOM : Array.IndexOf(EDGES, es);
            if (edge < 0) throw new ArgumentException("edge must be left, top, right or bottom, not " + es);
            next[m.device] = new Bar { edge = (uint)edge, rect = br, autohide = Q.B(s, "autohide"), reserve = !(s.ContainsKey("reserve") && s["reserve"] is bool && !(bool)s["reserve"]) };
        }
        Func<Dictionary<string, Bar>, string> shape = d => string.Join(";", d.OrderBy(kv => kv.Key).Select(kv => kv.Key + "=" + kv.Value.edge + ":" + R(kv.Value.rect) + ":" + kv.Value.autohide + ":" + kv.Value.reserve));
        Func<Dictionary<string, Bar>, string> hides = d => string.Join(";", d.Where(kv => kv.Value.autohide).Select(kv => kv.Key).OrderBy(k => k));
        var moved = shape(bars) != shape(next); var hidden = hides(bars) != hides(next);
        bars.Clear(); foreach (var kv in next) bars[kv.Key] = kv.Value;
        if (moved) Recompute(null, true);
        if (hidden) foreach (var d in docked.ToList()) Tell(d, ABN_STATECHANGE, 0);
        Refresh();
        return new { changed = moved, unknown, state = State() };
    }

    object MadeUpMonitors(Dictionary<string, object> q) {
        var list = q.ContainsKey("monitors") ? q["monitors"] as IEnumerable : null; var next = new List<Mon>();
        if (list != null) foreach (var o in list) {
            var s = o as Dictionary<string, object>; N.RECT r; if (s == null || !Rect(s, "rect", out r)) continue;
            next.Add(new Mon { device = Q.S(s, "device"), primary = Q.B(s, "primary"), dpi = Q.L(s, "dpi") > 0 ? (int)Q.L(s, "dpi") : 96, rect = r, work = r, current = r });
        }
        madeUp = next.Count > 0 ? next : null; applied.Clear();
        Screens("display", true);
        return State();
    }

    /// Reads {L,T,R,B} (or left/top/right/bottom). The screen may send fractions; they are rounded.
    static bool Rect(Dictionary<string, object> s, string key, out N.RECT r) { r = new N.RECT(); return s != null && s.ContainsKey(key) && Rect(s[key], out r); }
    static bool Rect(object o, out N.RECT r) {
        r = new N.RECT(); var d = o as Dictionary<string, object>; if (d == null) return false;
        Func<string, string, int?> n = (a, b) => { object v; if (!d.TryGetValue(a, out v) && !d.TryGetValue(b, out v)) return null; try { return (int)Math.Round(Convert.ToDouble(v)); } catch { return null; } };
        int? l = n("L", "left"), t = n("T", "top"), rr = n("R", "right"), bb = n("B", "bottom");
        if (l == null || t == null || rr == null || bb == null || rr < l || bb < t) return false;
        r = new N.RECT { L = l.Value, T = t.Value, R = rr.Value, B = bb.Value }; return true;
    }

    static string EdgeName(uint e) { return e < 4 ? EDGES[e] : null; }

    object Shown(Mon m) {
        Bar b; bars.TryGetValue(m.device, out b); Full f; full.TryGetValue(m.device, out f); Mon was; original.TryGetValue(m.device, out was);
        return new {
            m.device, m.primary, m.dpi, rect = m.rect, work = m.work, current = m.current, original = was != null ? (object)was.current : null,
            bar = b == null ? null : (object)new { edge = EdgeName(b.edge), rect = b.rect, b.autohide, b.reserve },
            fullscreen = f != null, fullscreenApp = f != null ? f.app : null
        };
    }

    object State() {
        return new {
            test, setsWorkArea = !test, screens = mons.Select(Shown).ToList(),
            bars = Docked_(), autohide = AutoHides(), trayRects = iconRects.Count, askedState
        };
    }
    object Docked_() { return docked.Select(d => new { hwnd = d.hwnd.ToInt64(), d.app, d.pid, edge = EdgeName(d.edge), rect = d.rc, d.placed, screen = d.placed ? MonOf(d.rc).device : null }).ToList(); }
    object AutoHides() { return autohide.Select(kv => new { screen = kv.Key.Split('|')[0], edge = EdgeName(uint.Parse(kv.Key.Split('|')[1])), hwnd = kv.Value.ToInt64() }).ToList(); }

    /// "appbar.changed": docked toolbars or work areas changed. Only said when something really did.
    void SayChanged() {
        var data = new { screens = mons.Select(Shown).ToList(), bars = Docked_(), autohide = AutoHides() };
        var line = Core.Json.Serialize(data); if (line == lastSaid) return; lastSaid = line;
        ctx.Say("appbar.changed", data);
    }

    // ---- App bar questions (WM_COPYDATA kind 0) ----

    /// Windows 10 and 11 send the same 64 bytes from 32- and 64-bit apps (checked with the real SHAppBarMessage from both):
    ///   0 cbSize (40)   4 the app bar's window (32-bit)   8 its callback message   12 edge   16 rectangle (L,T,R,B)   32 lParam (64-bit)
    ///   40 which question   44 set by 32-bit apps   48 shared memory handle (64-bit)   56 the process that handle belongs to
    /// Answers with a rectangle (QUERYPOS, SETPOS, GETTASKBARPOS) go into that shared memory, which holds the same first 40 bytes.
    /// Windows makes the block for the tray window's process (ours) and the asking app reads it back after we answer.
    IntPtr AppBarMessage(N.COPYDATASTRUCT cd) {
        if (cd.lpData == IntPtr.Zero || cd.cbData != 64) { Core.Log("app bar message of unknown size " + cd.cbData + ": ignored"); return IntPtr.Zero; }
        var b = new byte[64]; Marshal.Copy(cd.lpData, b, 0, 64);
        if (BitConverter.ToInt32(b, 0) != 40) { Core.Log("app bar message with an unknown inner size: ignored"); return IntPtr.Zero; }
        var a = new Ask {
            hwnd = (IntPtr)(long)BitConverter.ToUInt32(b, 4), callback = BitConverter.ToUInt32(b, 8), edge = BitConverter.ToUInt32(b, 12),
            rc = new N.RECT { L = BitConverter.ToInt32(b, 16), T = BitConverter.ToInt32(b, 20), R = BitConverter.ToInt32(b, 24), B = BitConverter.ToInt32(b, 28) },
            lParam = BitConverter.ToInt64(b, 32), msg = BitConverter.ToUInt32(b, 40), shared = BitConverter.ToUInt64(b, 48), pid = BitConverter.ToUInt32(b, 56)
        };
        try { return (IntPtr)Answer(a); } catch (Exception x) { Core.Log("app bar message " + a.msg + ": " + x.Message); return IntPtr.Zero; }
    }

    Docked Find(IntPtr h) { return docked.FirstOrDefault(d => d.hwnd == h); }

    long Answer(Ask a) {
        var d = Find(a.hwnd);
        switch (a.msg) {
            case ABM_NEW:
                if (d != null || !N.IsWindow(a.hwnd)) return 0;
                var pid = N.Pid(a.hwnd); d = new Docked { hwnd = a.hwnd, callback = a.callback, pid = pid, app = AppOf(pid) };
                docked.Add(d); Core.Log("docked toolbar added: " + d.app); SayChanged(); return 1;
            case ABM_REMOVE:
                foreach (var k in autohide.Where(kv => kv.Value == a.hwnd).Select(kv => kv.Key).ToList()) autohide.Remove(k);
                if (d != null) { docked.Remove(d); Core.Log("docked toolbar removed: " + d.app); Recompute(null, d.placed); }
                else SayChanged();
                return 1;
            case ABM_QUERYPOS:
                if (d != null && a.edge <= BOTTOM) Write(a, Fit(d, a.edge, a.rc), null);
                return 1;
            case ABM_SETPOS:
                if (d == null || a.edge > BOTTOM) return 1;
                var rc = Fit(d, a.edge, a.rc); var moved = !d.placed || d.edge != a.edge || !Same(d.rc, rc);
                d.edge = a.edge; d.rc = rc; d.placed = true; Write(a, rc, null);
                if (moved) Recompute(d, false);
                return 1;
            case ABM_GETSTATE: { var t = Taskbar(); return ABS_ALWAYSONTOP | (t != null && t.autohide ? ABS_AUTOHIDE : 0); }
            case ABM_SETSTATE: /* an app asks to change the taskbar's own auto-hide: the screen decides */
                askedState = new { autohide = (a.lParam & ABS_AUTOHIDE) != 0, alwaysOnTop = (a.lParam & ABS_ALWAYSONTOP) != 0 };
                ctx.Say("bar.setstate", askedState); return 1;
            case ABM_GETTASKBARPOS: { var t = Taskbar(); return t != null && Write(a, t.rect, t.edge) ? 1 : 0; }
            case ABM_ACTIVATE: case ABM_WINDOWPOSCHANGED: return 1;
            case ABM_GETAUTOHIDEBAR: return AutoHideBar(Primary(), a.edge).ToInt64();
            case ABM_GETAUTOHIDEBAREX: return AutoHideBar(MonOf(a.rc), a.edge).ToInt64();
            case ABM_SETAUTOHIDEBAR: return SetAutoHide(Primary(), a);
            case ABM_SETAUTOHIDEBAREX: return SetAutoHide(MonOf(a.rc), a);
        }
        return 0;
    }

    /// Explorer's rule for where a docked toolbar may go: it gives way to the 3D bar first, then to toolbars docked earlier on the
    /// same edge (they stack inward), and toolbars on the left or right give way to those on the top or bottom (which span the screen).
    N.RECT Fit(Docked me, uint edge, N.RECT rc) {
        var m = MonOf(rc); if (m == null) return rc;
        Bar b; if (bars.TryGetValue(m.device, out b) && b.reserve && !b.autohide) Give(ref rc, b.edge, b.rect);
        var mine = docked.IndexOf(me);
        for (int i = 0; i < docked.Count; i++) {
            var o = docked[i]; if (o == me || !o.placed || MonOf(o.rc) != m) continue;
            if (o.edge == edge ? i < mine : (edge == LEFT || edge == RIGHT) && (o.edge == TOP || o.edge == BOTTOM)) Give(ref rc, o.edge, o.rc);
        }
        return rc;
    }
    static void Give(ref N.RECT rc, uint edge, N.RECT o) {
        switch (edge) { case LEFT: rc.L = Math.Max(rc.L, o.R); break; case TOP: rc.T = Math.Max(rc.T, o.B); break; case RIGHT: rc.R = Math.Min(rc.R, o.L); break; case BOTTOM: rc.B = Math.Min(rc.B, o.T); break; }
    }

    /// Writes an answer into the asking app's shared memory (SHLockShared opens it from the process it belongs to).
    bool Write(Ask a, N.RECT rc, uint? edge) {
        if (a.shared == 0) return false;
        var p = SHLockShared((IntPtr)(long)a.shared, a.pid);
        if (p == IntPtr.Zero) { Core.Log("could not open an app bar's shared memory (process " + a.pid + ")"); return false; }
        try {
            if (Marshal.ReadInt32(p, 0) != 40) return false;
            if (edge.HasValue) Marshal.WriteInt32(p, 12, (int)edge.Value);
            Marshal.WriteInt32(p, 16, rc.L); Marshal.WriteInt32(p, 20, rc.T); Marshal.WriteInt32(p, 24, rc.R); Marshal.WriteInt32(p, 28, rc.B);
            return true;
        } finally { SHUnlockShared(p); }
    }

    /// The 3D bar as "the taskbar": the one on the main screen, else the first.
    Bar Taskbar() { var p = Primary(); Bar b; if (p != null && bars.TryGetValue(p.device, out b)) return b; return bars.Values.FirstOrDefault(); }

    IntPtr AutoHideBar(Mon m, uint edge) {
        if (m == null || edge > BOTTOM) return IntPtr.Zero;
        Bar b; if (bars.TryGetValue(m.device, out b) && b.autohide && b.edge == edge) return ctx.Tray.Window.Handle; /* the 3D bar holds that edge */
        IntPtr h; return autohide.TryGetValue(m.device + "|" + edge, out h) && N.IsWindow(h) ? h : IntPtr.Zero;
    }

    /// One auto-hiding toolbar per edge of each screen, as in Explorer.
    long SetAutoHide(Mon m, Ask a) {
        if (m == null || a.edge > BOTTOM) return 0;
        var key = m.device + "|" + a.edge; IntPtr h; var has = autohide.TryGetValue(key, out h) && N.IsWindow(h);
        if (a.lParam != 0) {
            if (AutoHideBar(m, a.edge) == ctx.Tray.Window.Handle) return 0;
            if (has && h != a.hwnd) return 0;
            autohide[key] = a.hwnd; SayChanged(); return 1;
        }
        if (has && h != a.hwnd) return 0;
        autohide.Remove(key); SayChanged(); return 1;
    }

    /// Tells a docked toolbar something, through the callback message it gave. Posted, so a hung app never holds up the desktop.
    void Tell(Docked d, uint what, long l) { if (d.callback != 0 && N.IsWindow(d.hwnd)) N.PostMessage(d.hwnd, d.callback, (IntPtr)what, (IntPtr)l); }

    // ---- "Where is my tray icon?" (WM_COPYDATA kind 3) ----

    /// "tray.rects": where the screen drew each tray icon, by the tray's key: { rects: { "w:123:1": {L,T,R,B}, ... } }. Replaces the lot.
    object SetIconRects(Dictionary<string, object> q) {
        var d = q != null && q.ContainsKey("rects") ? q["rects"] as Dictionary<string, object> : null;
        if (d == null) throw new ArgumentException("tray.rects needs \"rects\": { key: {L,T,R,B} }");
        iconRects.Clear(); foreach (var kv in d) { N.RECT r; if (Rect(kv.Value, out r)) iconRects[kv.Key] = r; }
        return new { count = iconRects.Count };
    }

    /// Shell_NotifyIconGetRect asks twice: question 1 wants the top-left corner, question 2 the width and height, each packed as two
    /// 16-bit numbers. 0 when we don't know the icon. Layout: 0 tray signature, 4 question, 8 size, 16 window (32-bit), 20 id, 24 GUID.
    IntPtr IconRect(N.COPYDATASTRUCT cd) {
        if (cd.lpData == IntPtr.Zero || cd.cbData < 40) return IntPtr.Zero;
        var b = new byte[40]; Marshal.Copy(cd.lpData, b, 0, 40);
        if (BitConverter.ToInt32(b, 0) != Tray.SIGNATURE) return IntPtr.Zero;
        uint what = BitConverter.ToUInt32(b, 4), hwnd = BitConverter.ToUInt32(b, 16), id = BitConverter.ToUInt32(b, 20);
        var g = new Guid(b.Skip(24).Take(16).ToArray()); N.RECT r;
        if (!(g != Guid.Empty && iconRects.TryGetValue("g:" + g, out r)) && !iconRects.TryGetValue("w:" + hwnd + ":" + id, out r)) return IntPtr.Zero;
        if (what == 1) return Pack(r.L, r.T);
        if (what == 2) return Pack(r.R - r.L, r.B - r.T);
        return IntPtr.Zero;
    }
    static IntPtr Pack(int lo, int hi) { return (IntPtr)((hi << 16) | (lo & 0xFFFF)); }

    // ---- Full screen ----

    /// A screen is "full screen" when the frontmost window on it covers all of it (a game, a video, a slideshow). Small windows in
    /// front (pop-ups, volume, notifications) don't end it; a big one does. Maximised windows with a title bar or a sizing border never
    /// count (with the bar keeping no strip, a maximised app covers the whole screen too, under the bar), nor do
    /// Workstation's own windows, the desktop, or see-through overlays. Checked every second and soon after any window change.
    void CheckFull() {
        if (mons.Count == 0) return;
        var found = new Dictionary<Mon, Full>(); var decided = new HashSet<Mon>(); var shell = GetShellWindow();
        N.EnumWindows((h, l) => {
            if (decided.Count == mons.Count) return false;
            if (!Counts(h, shell)) return true;
            N.RECT r; if (!GetWindowRect(h, out r) || r.R <= r.L || r.B <= r.T) return true;
            var style = N.GetWindowLongPtr(h, N.GWL_STYLE).ToInt64(); var maxTitled = (style & WS_MAXIMIZE) != 0 && ((style & WS_CAPTION) == WS_CAPTION || (style & WS_THICKFRAME) != 0); /* an app maximised under the bar, its own title bar drawn or not (Chrome, VS Code): not full screen */
            foreach (var m in mons) {
                if (decided.Contains(m)) continue;
                var over = Overlap(m.rect, r); if (over == 0) continue;
                var covers = r.L <= m.rect.L && r.T <= m.rect.T && r.R >= m.rect.R && r.B >= m.rect.B;
                if (covers && !maxTitled) { found[m] = new Full { hwnd = h, app = AppOf(N.Pid(h)) }; decided.Add(m); continue; }
                if (over * 4 >= (long)(m.rect.R - m.rect.L) * (m.rect.B - m.rect.T)) decided.Add(m);
            }
            return true;
        }, IntPtr.Zero);
        foreach (var m in mons) {
            Full f, was; found.TryGetValue(m, out f); full.TryGetValue(m.device, out was);
            if (f == null && was == null || f != null && was != null && f.hwnd == was.hwnd) continue;
            if (f == null) full.Remove(m.device); else full[m.device] = f;
            ctx.Say("fullscreen", new { device = m.device, on = f != null, hwnd = f != null ? f.hwnd.ToInt64() : 0, app = f != null ? f.app : null });
            if ((f == null) != (was == null)) foreach (var d in docked.ToList()) if ((d.placed ? MonOf(d.rc) : Primary()) == m) Tell(d, ABN_FULLSCREENAPP, f != null ? 1 : 0);
        }
    }

    bool Counts(IntPtr h, IntPtr shell) {
        if (h == shell || ctx.Mine.Contains(h) || !N.IsWindowVisible(h) || N.IsIconic(h) || N.Cloaked(h)) return false;
        var ex = N.Ex(h); if ((ex & 0x20) != 0 && (ex & 0x80000) != 0) return false; /* see-through and click-through: an overlay */
        var c = N.Class(h); if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd") return false;
        var app = AppOf(N.Pid(h)); return !app.Equals("Workstation", StringComparison.OrdinalIgnoreCase) && !app.Equals("WorkstationShell", StringComparison.OrdinalIgnoreCase);
    }

    string AppOf(uint pid) {
        string n; if (appNames.TryGetValue(pid, out n)) return n;
        var exe = N.ExeOf(pid); n = exe == "" ? "" : System.IO.Path.GetFileNameWithoutExtension(exe); appNames[pid] = n; return n;
    }

    // ---- Windows calls only this part needs ----

    /// Runs something in real screen pixels: the core itself isn't DPI-aware, so without this Windows would scale every position.
    static T Phys<T>(Func<T> f) {
        var old = IntPtr.Zero;
        try { old = SetThreadDpiAwarenessContext((IntPtr)(-4)); if (old == IntPtr.Zero) old = SetThreadDpiAwarenessContext((IntPtr)(-3)); } catch (EntryPointNotFoundException) { }
        try { return f(); } finally { if (old != IntPtr.Zero) SetThreadDpiAwarenessContext(old); }
    }

    const long WS_MAXIMIZE = 0x01000000, WS_CAPTION = 0x00C00000, WS_THICKFRAME = 0x00040000;
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct MONITORINFOEX { public int cbSize; public N.RECT rcMonitor, rcWork; public uint dwFlags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szDevice; }
    delegate bool MonitorProc(IntPtr h, IntPtr dc, IntPtr r, IntPtr data);
    [DllImport("user32")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonitorProc f, IntPtr data);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr h, ref MONITORINFOEX mi);
    [DllImport("shcore")] static extern int GetDpiForMonitor(IntPtr h, int type, out uint x, out uint y);
    [DllImport("user32")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
    [DllImport("user32")] static extern bool SystemParametersInfo(uint a, uint b, ref N.RECT r, uint f);
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out N.RECT r);
    [DllImport("user32")] static extern IntPtr GetShellWindow();
    [DllImport("shlwapi", EntryPoint = "#8")] static extern IntPtr SHLockShared(IntPtr h, uint pid);
    [DllImport("shlwapi", EntryPoint = "#9")] static extern bool SHUnlockShared(IntPtr p);
}
