// Window previews on the 3D bar (the whole-desktop edition), as Windows' taskbar thumbnails: rest the pointer on an app's key (or a
// pinned key with windows open) and its windows show above it, live, one tile each with its title and a × to close it. A click on a
// tile brings that window forward; resting on a tile a moment peeks at it (everything else on its screen dims and the window shows where
// it really is). Moving to another key swaps the previews at once, with no second wait. The bar's page says which key the pointer is on
// and where the key is on the screen (bar3d.js, "window previews"); the core does the rest, drawing natively (PreviewView.cs), because a
// web page can't show Windows' live window pictures. While previews show, the core also watches where the pointer is (30 times a
// second, only then), so they go away even if the page never hears the pointer leave (it went onto another window).
// Timing, against Windows' own: Windows waits 400 ms of rest (its "extended UI hover time"); we wait 350 ms, swap instantly between
// keys as it does, and give the hand 300 ms to cross from the key to the previews (or to another key) before they go.
// Test mode: nothing is ever shown. Hover requests only say what they would do; checks drive the same thinking (PvMachine) and draw
// the previews into pictures instead (previews.test.*).
//
// Requests (pipe, {do: ...}):
//   previews.hover {key: {L,T,R,B} (screen pixels: the key's face, lifted), hwnds: [...], calm?, now?, sel?}   the pointer is on a key.
//                 now: show at once, no rest (a click on a key holding several windows of one app: its windows, as Windows' grouped
//                 button shows them); sel: the window of them that is in front, picked out on its tile
//   previews.select {hwnd}        pick out that window's tile (a click on the key again cycles through its windows: this one came forward)
//   previews.leave                the pointer left the key (they go after a moment unless it reaches them)
//   previews.hide                 at once (the key was clicked, the bar went away, a game took the screen)
//   previews.get / previews.set {on?}   whether previews are on (Settings); on unless switched off
//   previews.state                -> {mode, hwnds, key, peek, sel, panel}
//   previews.test.* (test mode only): logic {steps}, layout {n, key, work, scale}, render {...} (see PreviewView.RenderFile)
// Events: previews.shown {windows, ms (from the hover asked to the first picture), frame (ms to draw it)}  previews.closed
//         previews.picked {hwnd}   previews.peek {hwnd} (0: peek ended)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

/// When previews show, swap, peek and go: only times and events in, only what to do out, so checks can drive it step by step.
class PvMachine {
    public const int DELAY = 350, GRACE = 300, PEEK = 500;
    public string Mode = "idle"; /* idle, wait (the pointer rests on a key), open, closing (it left: a moment to come back) */
    public List<long> Hwnds = new List<long>(); public RectangleF Key; public long Due, PeekDue; public long Tile; public bool Peeking;
    public long Sel; /* the window picked out on its tile (the one in front, as a click on a grouped key cycles through them); 0: none */
    static bool Same(List<long> a, List<long> b) { return a.Count == b.Count && a.SequenceEqual(b); }
    public bool Shown { get { return Mode == "open" || Mode == "closing"; } }

    /// The pointer came onto a key with these windows. atOnce: a click asked for them, so no rest first. sel: the one to pick out (0: none).
    public void Hover(RectangleF key, List<long> hwnds, long now, List<string> fx, bool atOnce = false, long sel = 0) {
        if (hwnds.Count == 0) { if (Shown) Hide(fx); else Mode = "idle"; return; } /* a pinned key with nothing open: no previews (its name shows) */
        var pick = hwnds.Contains(sel) ? sel : 0;
        if (Shown) { var changed = key != Key || !Same(hwnds, Hwnds); Key = key; Hwnds = hwnds.ToList(); Mode = "open"; if (changed) { EndPeek(fx); Tile = 0; Sel = pick; fx.Add("swap"); } else if (atOnce && pick != Sel) { Sel = pick; fx.Add("sel:" + pick); } return; } /* already showing: at once */
        if (atOnce) { Key = key; Hwnds = hwnds.ToList(); Sel = pick; Mode = "open"; Tile = 0; Peeking = false; fx.Add("show"); return; }
        if (Mode == "wait" && key == Key && Same(hwnds, Hwnds)) return; /* still resting on the same key: the wait goes on */
        Mode = "wait"; Key = key; Hwnds = hwnds.ToList(); Due = now + DELAY; Sel = pick;
    }
    /// Pick out one window's tile (a click on its key again brought it forward). Only one that is showing.
    public void Select(long h, List<string> fx) { if (!Shown || !Hwnds.Contains(h) || h == Sel) return; Sel = h; fx.Add("sel:" + h); }
    /// The pointer left the key.
    public void Leave(long now, List<string> fx) { if (Mode == "wait") Mode = "idle"; else if (Mode == "open") { Mode = "closing"; Due = now + GRACE; } }
    /// Where the pointer is now: on the key, on the previews, or neither.
    public void Pointer(bool onKey, bool onPanel, long now, List<string> fx) {
        if (Mode == "wait" && !onKey) Mode = "idle";
        else if (Mode == "open" && !onKey && !onPanel) { Mode = "closing"; Due = now + GRACE; }
        else if (Mode == "closing" && (onKey || onPanel)) Mode = "open";
    }
    /// The pointer reached the previews.
    public void Enter(List<string> fx) { if (Mode == "closing") Mode = "open"; }
    public void Tick(long now, List<string> fx) {
        if (Mode == "wait" && now >= Due) { Mode = "open"; Tile = 0; Peeking = false; fx.Add("show"); return; }
        if (Mode == "closing" && now >= Due) { Hide(fx); return; }
        if (Shown && Tile != 0 && !Peeking && now >= PeekDue) { Peeking = true; fx.Add("peek:" + Tile); }
    }
    /// The pointer came onto a tile (0: off every tile).
    public void OnTile(long h, long now, List<string> fx) {
        if (!Shown) return;
        if (h == 0) { Tile = 0; EndPeek(fx); return; }
        if (h == Tile) return; Tile = h;
        if (Peeking) fx.Add("peek:" + h); else PeekDue = now + PEEK; /* peeking already: straight to the next window */
    }
    void EndPeek(List<string> fx) { if (Peeking) { Peeking = false; fx.Add("peek:0"); } }
    public void Pick(long h, List<string> fx) { if (!Shown) return; fx.Add("focus:" + h); Hide(fx); }
    public void Close(long h, List<string> fx) { if (!Shown || !Hwnds.Contains(h)) return; fx.Add("close:" + h); }
    /// A window closed (by the ×, or any other way).
    public void Gone(long h, List<string> fx) {
        if (!Hwnds.Remove(h)) return; if (Tile == h) { Tile = 0; EndPeek(fx); } if (Sel == h) Sel = 0;
        if (Hwnds.Count == 0) { if (Shown) Hide(fx); else Mode = "idle"; } else if (Shown) fx.Add("swap");
    }
    public void Hide(List<string> fx) { var was = Shown; EndPeek(fx); Mode = "idle"; Tile = 0; Sel = 0; if (was) fx.Add("hide"); }
}

class Previews : IShellPart {
    public string Name { get { return "previews"; } }
    public static readonly Stopwatch Clock = Stopwatch.StartNew();
    ShellContext ctx; readonly PvMachine m = new PvMachine(); PreviewView view; System.Windows.Forms.Timer tick; bool on = true, calm; long asked;
    readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    string SettingsFile { get { return Path.Combine(Core.Dir, ctx.Test ? "previews-test" + Core.TestId + ".json" : "previews.json"); } }

    public void Start(ShellContext c) {
        ctx = c; Load();
        tick = new System.Windows.Forms.Timer { Interval = 15 }; tick.Tick += (s, e) => Tick();
        c.ShellHook.Add((w, l) => { var code = (int)w.ToInt64() & 0x7FFF; if (code == 2 /* a window closed */) Run(fx => m.Gone(l.ToInt64(), fx)); });
        if (!c.Test) { view = new PreviewView(this); view.Warm(); }
    }
    public void Stop() { if (tick != null) tick.Stop(); if (view != null) view.End(); }
    void Load() { try { var t = File.Exists(SettingsFile) ? File.ReadAllText(SettingsFile) : ""; var d = t == "" ? null : Core.Json.Deserialize<Dictionary<string, object>>(t); if (d != null && d.ContainsKey("on")) on = Q.B(d, "on"); } catch { } }
    void Save() { try { Directory.CreateDirectory(Core.Dir); File.WriteAllText(SettingsFile, Core.Json.Serialize(new { on })); } catch (Exception x) { Core.Log("previews: could not save the setting: " + x.Message); } }

    void Run(Action<List<string>> step) { var fx = new List<string>(); step(fx); foreach (var f in fx) Do(f); if (m.Mode == "idle") tick.Stop(); else if (!tick.Enabled) tick.Start(); }
    /// Only while something is waiting or showing: the pointer is checked, and the times come due. Idle, nothing runs at all.
    void Tick() {
        if (m.Mode == "idle") { tick.Stop(); return; }
        Run(fx => {
            if (!ctx.Test) { var p = Dpi.In(() => System.Windows.Forms.Cursor.Position); var k = m.Key; k.Inflate(6, 6); var onKey = k.Contains(p); var pan = view != null ? view.Panel : Rectangle.Empty; pan.Inflate(4, 4); m.Pointer(onKey, !pan.IsEmpty && pan.Contains(p), Clock.ElapsedMilliseconds, fx); }
            m.Tick(Clock.ElapsedMilliseconds, fx);
        });
    }
    void Do(string f) {
        if (f == "show" || f == "swap") { if (view != null) view.Show(Snap()); return; }
        if (f == "hide") { if (view != null) view.Hide(false); ctx.Say("previews.closed", new { }); return; }
        if (f.StartsWith("sel:")) { if (view != null) view.Select(long.Parse(f.Substring(4))); return; }
        if (f.StartsWith("peek:")) { var h = long.Parse(f.Substring(5)); if (view != null) view.Peek(h); ctx.Say("previews.peek", new { hwnd = h }); return; }
        if (f.StartsWith("focus:")) { var h = long.Parse(f.Substring(6)); if (!ctx.Test) ctx.Tasks.Focus(h); ctx.Say("previews.picked", new { hwnd = h }); return; }
        if (f.StartsWith("close:")) { var h = long.Parse(f.Substring(6)); if (!ctx.Test) ctx.Tasks.Close(h); return; }
    }

    /// The windows to show, as the bar knows them, with each app's proper name.
    PvSnap Snap() {
        var all = ctx.Tasks.All().ToDictionary(t => t.hwnd); var items = new List<PvItem>();
        foreach (var h in m.Hwnds) { TaskWin t; if (all.TryGetValue(h, out t)) items.Add(new PvItem { hwnd = h, title = t.title ?? "", exe = t.exe ?? "", app = AppName(t.exe, t.app), minimized = t.minimized, flashing = t.flashing }); else if (N.IsWindow((IntPtr)h)) items.Add(new PvItem { hwnd = h, title = N.Text((IntPtr)h), minimized = N.IsIconic((IntPtr)h) }); }
        var c = new PointF(m.Key.X + m.Key.Width / 2, m.Key.Y + m.Key.Height / 2); var mons = Dpi.In(() => Frozen.Monitors());
        var mon = mons.FirstOrDefault(x => x.Rect.Contains(Point.Round(c))) ?? mons.FirstOrDefault(x => x.Primary) ?? mons.First();
        return new PvSnap { Mon = mon, Key = m.Key, Items = items, Calm = calm || !SwitcherView.WindowsAnimates(), Asked = asked, Sel = m.Sel };
    }
    string AppName(string exe, string fallback) {
        if (string.IsNullOrEmpty(exe)) return fallback ?? ""; string n; if (names.TryGetValue(exe, out n)) return n;
        try { n = FileVersionInfo.GetVersionInfo(exe).FileDescription; } catch { } if (string.IsNullOrWhiteSpace(n)) n = fallback ?? ""; names[exe] = n = n.Trim(); return n;
    }
    /// From the previews' window (its thread posts these here).
    public void FromView(string what, long hwnd) {
        ctx.Post(() => Run(fx => {
            var now = Clock.ElapsedMilliseconds;
            if (what == "enter") m.Enter(fx); else if (what == "leave") { m.OnTile(0, now, fx); m.Pointer(false, false, now, fx); }
            else if (what == "tile") m.OnTile(hwnd, now, fx); else if (what == "pick") m.Pick(hwnd, fx); else if (what == "close") m.Close(hwnd, fx);
            else if (what == "gone" && m.Shown) m.Hide(new List<string>()); /* it went by itself (another screen layout): no second "hide" */
        }));
    }
    public void Shown(int windows, long ms, double frame) { ctx.Post(() => ctx.Say("previews.shown", new { windows, ms, frame, delay = PvMachine.DELAY })); }

    static RectangleF Rect(Dictionary<string, object> q, string k) {
        var d = q.ContainsKey(k) ? q[k] as Dictionary<string, object> : null; if (d == null) return RectangleF.Empty;
        if (d.ContainsKey("L")) return RectangleF.FromLTRB(Q.L(d, "L"), Q.L(d, "T"), Q.L(d, "R"), Q.L(d, "B"));
        return new RectangleF(Q.L(d, "x"), Q.L(d, "y"), Q.L(d, "w"), Q.L(d, "h"));
    }
    static List<long> Longs(Dictionary<string, object> q, string k) { var l = q.ContainsKey(k) ? q[k] as System.Collections.ArrayList : null; return l == null ? new List<long>() : l.Cast<object>().Select(x => Convert.ToInt64(x)).Distinct().ToList(); }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "previews.hover": {
                var key = Rect(q, "key"); var hw = Longs(q, "hwnds"); if (q.ContainsKey("calm")) calm = Q.B(q, "calm"); var now = Q.B(q, "now"); var sel = q.ContainsKey("sel") ? Q.L(q, "sel") : 0;
                if (!on) { answer = new { on = false }; return true; }
                if (key.Width <= 0 || key.Height <= 0) throw new ArgumentException("previews.hover needs \"key\": {L,T,R,B}, where the key is on the screen");
                if (ctx.Test) { answer = new { would = hw.Count == 0 ? "nothing" : now ? "show " + hw.Count + " at once" : "wait " + PvMachine.DELAY + " ms, then show " + hw.Count }; return true; }
                if (!m.Shown) asked = Clock.ElapsedMilliseconds; Run(fx => m.Hover(key, hw, Clock.ElapsedMilliseconds, fx, now, sel)); answer = new { mode = m.Mode }; return true;
            }
            case "previews.select": Run(fx => m.Select(Q.L(q, "hwnd"), fx)); answer = new { sel = m.Sel }; return true;
            case "previews.leave": if (!ctx.Test) Run(fx => m.Leave(Clock.ElapsedMilliseconds, fx)); answer = new { mode = m.Mode }; return true;
            case "previews.hide": Run(fx => m.Hide(fx)); answer = true; return true;
            case "previews.get": answer = new { on, calm }; return true;
            case "previews.set": if (q.ContainsKey("on")) { on = Q.B(q, "on"); if (!on) Run(fx => m.Hide(fx)); } if (q.ContainsKey("calm")) calm = Q.B(q, "calm"); Save(); answer = new { on, calm }; return true;
            case "previews.state": { var p = view != null ? view.Panel : Rectangle.Empty; answer = new { mode = m.Mode, hwnds = m.Hwnds, key = new { L = m.Key.Left, T = m.Key.Top, R = m.Key.Right, B = m.Key.Bottom }, peek = m.Peeking ? m.Tile : 0, sel = m.Sel, panel = new { L = p.Left, T = p.Top, R = p.Right, B = p.Bottom } }; return true; }
        }
        if (!what.StartsWith("previews.test.")) return false;
        if (!ctx.Test) throw new InvalidOperationException("previews checks run in test mode only");
        switch (what) {
            case "previews.test.logic": answer = TestLogic(q); return true;
            case "previews.test.layout": {
                var w = q.ContainsKey("work") ? Rect(q, "work") : new RectangleF(0, 0, 1920, 1080); var key = q.ContainsKey("key") ? Rect(q, "key") : new RectangleF(1000, 960, 46, 50);
                var L = PvLayout.Lay((int)Q.L(q, "n"), key, w, (float)(q.ContainsKey("scale") ? Convert.ToDouble(q["scale"]) : 1.0));
                Func<RectangleF, object> box = r => new { x = r.X, y = r.Y, w = r.Width, h = r.Height };
                answer = new { panel = box(L.Panel), tiles = L.Tiles.Select(box).ToList(), cols = L.Cols, rows = L.Rows, k = L.K, below = L.Below, anchor = L.AnchorX }; return true;
            }
            case "previews.test.render": answer = OnThread(() => PreviewView.RenderFile(q)); return true;
        }
        throw new InvalidOperationException("unknown request " + what);
    }

    /// A made-up session, step by step: {hover: {key, hwnds}, at} | {leave, at} | {pointer: {key, panel}, at} | {enter} | {tick: at} |
    /// {tile: h, at} | {pick: h} | {close: h} | {gone: h} | {hide} | {select: h}; a hover may say now (no rest) and sel. Each answers what
    /// happened and the state after it.
    static object TestLogic(Dictionary<string, object> q) {
        var mm = new PvMachine(); var out_ = new List<object>(); var steps = q.ContainsKey("steps") ? q["steps"] as System.Collections.ArrayList : null;
        foreach (Dictionary<string, object> s in steps ?? new System.Collections.ArrayList()) {
            var fx = new List<string>(); long at = Q.L(s, "at");
            if (s.ContainsKey("hover")) { var h = s["hover"] as Dictionary<string, object>; mm.Hover(Rect(h, "key"), Longs(h, "hwnds"), at, fx, Q.B(h, "now"), h.ContainsKey("sel") ? Q.L(h, "sel") : 0); }
            else if (s.ContainsKey("select")) mm.Select(Q.L(s, "select"), fx);
            else if (s.ContainsKey("leave")) mm.Leave(at, fx);
            else if (s.ContainsKey("pointer")) { var p = s["pointer"] as Dictionary<string, object>; mm.Pointer(Q.B(p, "key"), Q.B(p, "panel"), at, fx); }
            else if (s.ContainsKey("enter")) mm.Enter(fx);
            else if (s.ContainsKey("tick")) mm.Tick(Q.L(s, "tick"), fx);
            else if (s.ContainsKey("tile")) mm.OnTile(Q.L(s, "tile"), at, fx);
            else if (s.ContainsKey("pick")) mm.Pick(Q.L(s, "pick"), fx);
            else if (s.ContainsKey("close")) mm.Close(Q.L(s, "close"), fx);
            else if (s.ContainsKey("gone")) mm.Gone(Q.L(s, "gone"), fx);
            else if (s.ContainsKey("hide")) mm.Hide(fx);
            out_.Add(new { fx, mode = mm.Mode, hwnds = mm.Hwnds.ToList(), peek = mm.Peeking ? mm.Tile : 0, shown = mm.Shown, sel = mm.Sel });
        }
        return out_;
    }
    static Task<object> OnThread(Func<object> f) {
        var done = new TaskCompletionSource<object>();
        var t = new Thread(() => { var old = Dpi.Physical(); try { done.SetResult(f()); } catch (Exception x) { done.SetException(x); } finally { Dpi.Back(old); } }) { IsBackground = true, Name = "previews check" };
        t.SetApartmentState(ApartmentState.STA); t.Start(); return done.Task;
    }
}
