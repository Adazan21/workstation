// Workstation's own Alt+Tab and Win+Tab (the whole-desktop edition). Without Explorer, Windows' Alt+Tab is only its plain old grid of
// icons, and Win+Tab is nothing at all. This part answers both, drawn by the core itself over everything, games included:
//   Alt+Tab      hold Alt, tap Tab: live pictures of every window (most recently used first), Shift+Tab back, arrows, the mouse;
//                letting go of Alt switches, Esc cancels, Delete or a tile's × closes a window. A quick Alt+Tab goes straight back
//                to the last window without showing anything.
//   Win+Tab      the same, larger, and it stays open: click a window, or type to find one, Enter switches, Esc closes. Ctrl+Alt+Tab too.
// Over a game running full screen on its own (exclusive full screen), nothing is shown (it would knock the game out of full
// screen): Alt+Tab still switches. Settings, Mouse and keyboard: "Alt+Tab: Workstation's switcher / Windows' own".
// The keys arrive from the keyboard part (Keys.cs), which only watches the keyboard in the real whole-desktop edition: in test
// mode nothing here ever sees a key, and nothing is ever shown; checks drive the same thinking (SwitchLogic.cs) and draw the
// switcher into a picture instead (SwitcherView.cs).
//
// Requests (pipe, {do: ...}):
//   switcher.get                  -> {altTab: "ours"|"windows", calm, watching}
//   switcher.set {altTab?, calm?} saves the choice (calm: Less motion, sent by the screen)
//   switcher.open {mode?}         opens Win+Tab's overview (test mode: {would})
//   switcher.state                -> {open, mode, shown, sel, count, filter, order}
//   switcher.test.* (test mode only, nothing shown): order, keys, layout, render, game (see Do)
// Events: switcher.shown {mode, ms, delay, windows, frame}   switcher.switched {hwnd, how}   switcher.closed
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

class Switcher : IShellPart {
    public string Name { get { return "switcher"; } }
    public static Switcher Current;
    ShellContext ctx; readonly SwitchOrder order = new SwitchOrder(); readonly SwitchMachine m = new SwitchMachine();
    public static readonly Stopwatch Clock = Stopwatch.StartNew(); long pressed; /* when the key that opened it came, for "how fast it showed" */
    System.Windows.Forms.Timer tick; SwitcherView view; string altTab = "ours"; bool calm;
    readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    const uint MARK = 0x5753574B; /* on the harmless key we send, so we know it as ours when it comes back */

    string SettingsFile { get { return Path.Combine(Core.Dir, ctx.Test ? "switcher-test" + Core.TestId + ".json" : "switcher.json"); } }

    public void Start(ShellContext c) {
        ctx = c; Current = this; Load();
        /* the order so far: the screen's own front-to-back order is the best guess at "last used" */
        var z = new List<long>(); N.EnumWindows((h, l) => { z.Add(h.ToInt64()); return true; }, IntPtr.Zero); for (int i = z.Count - 1; i >= 0; i--) order.Touch(z[i]);
        c.ShellHook.Add(Heard);
        tick = new System.Windows.Forms.Timer { Interval = 10 }; tick.Tick += (s, e) => Tick();
        if (!c.Test) { view = new SwitcherView(this); view.Warm(); } /* its window is made now, hidden, so the first Alt+Tab is as quick as the rest */
    }
    public void Stop() { if (tick != null) tick.Stop(); Interlocked.Exchange(ref dueAt, -1); Fine(false); if (view != null) view.End(); }
    /// The shell is resting (Host.Rest): the view lets go of its pictures while nothing shows.
    public void Rest() { if (!m.Open && view != null) view.Rest(); }

    void Load() {
        try { var t = File.Exists(SettingsFile) ? File.ReadAllText(SettingsFile) : ""; var d = t == "" ? null : Core.Json.Deserialize<Dictionary<string, object>>(t); if (d != null) { altTab = Q.S(d, "altTab") == "windows" ? "windows" : "ours"; calm = Q.B(d, "calm"); } } catch { }
    }
    void Save() { try { Directory.CreateDirectory(Core.Dir); File.WriteAllText(SettingsFile, Core.Json.Serialize(new { altTab, calm })); } catch (Exception x) { Core.Log("switcher: could not save the setting: " + x.Message); } }

    /// The shell hook: a window came forward (moved to the front of the order) or closed (forgotten, and its tile goes).
    void Heard(IntPtr w, IntPtr l) {
        int code = (int)w.ToInt64(); var h = l.ToInt64();
        if (code == 4 || code == 0x8004) order.Touch(h);
        else if (code == 2) { order.Drop(h); if (m.Open) Run(fx => m.Gone(h, fx)); }
    }

    /// The windows Alt+Tab offers, newest first: the bar's own list (Explorer's rules), with each app's proper name.
    List<SwitchItem> Windows() {
        var fg = N.GetForegroundWindow(); var all = ctx.Tasks.All(); if (all.Any(t => t.hwnd == fg.ToInt64())) order.Touch(fg.ToInt64()); /* in case a "came forward" was missed */
        return order.Sort(all, t => t.hwnd).Select(t => new SwitchItem { hwnd = t.hwnd, title = t.title ?? "", exe = t.exe ?? "", app = AppName(t.exe, t.app), minimized = t.minimized, flashing = t.flashing }).ToList();
    }
    string AppName(string exe, string fallback) {
        if (string.IsNullOrEmpty(exe)) return fallback ?? ""; string n;
        if (names.TryGetValue(exe, out n)) return n;
        try { n = FileVersionInfo.GetVersionInfo(exe).FileDescription; } catch { } if (string.IsNullOrWhiteSpace(n)) n = fallback ?? ""; n = n.Trim();
        names[exe] = n; return n;
    }

    /// Windows' own measure: an exclusive full-screen game (Direct3D) has the screen.
    [DllImport("shell32")] static extern int SHQueryUserNotificationState(out int state);
    static bool Game() { int s; try { return SHQueryUserNotificationState(out s) == 0 && s == 3 /* QUNS_RUNNING_D3D_FULL_SCREEN */; } catch { return false; } }

    // ---- keys (Keys.cs calls these on the desktop's thread, from its keyboard watch: they must be quick)
    /// One key from the keyboard watch. True: it is ours, and nobody else sees it.
    public bool Key(K.KBD k, bool down, bool up, bool winDown) {
        if (!down && !up) return false;
        if ((k.flags & 0x10) != 0 && (uint)k.extra.ToInt64() == MARK) return false; /* the harmless key we sent ourselves */
        var mods = new SwitchMods { alt = (k.flags & 0x20) != 0 || Held(0x12), shift = Held(0x10), ctrl = Held(0x11), win = winDown };
        if (!m.Open) {
            if (k.vk != 0x09 || !down || !mods.alt || mods.win || altTab != "ours") return false; /* the usual case, at once */
            /* Alt+Tab: kept from Windows now, opened just after. Windows gives a keyboard watch only a moment to answer (and drops one
               that is often slow), so listing the windows and the rest never happens inside it. */
            pressed = Clock.ElapsedMilliseconds; long fg = N.GetForegroundWindow().ToInt64(), at = pressed; var mm = mods; Dummy();
            ctx.Post(() => { if (!m.Open) Run(fx => m.Key(0x09, true, mm, true, Windows, fg, Game(), at, fx)); });
            return true;
        }
        if (view != null) m.Columns = view.Columns; /* up and down go a row of tiles */
        var did = new List<string>(); var ours = m.Key(k.vk, down, mods, altTab == "ours", Windows, N.GetForegroundWindow().ToInt64(), false, Clock.ElapsedMilliseconds, did);
        if (did.Count > 0) ctx.Post(() => Apply(did)); /* what it does (switching, closing, drawing) happens just after, outside the watch */
        return ours;
    }
    static bool Held(int vk) { return (K.GetAsyncKeyState(vk) & 0x8000) != 0; }

    /// Win+Tab: opens the overview, or closes it when it is open.
    public bool Overview(string from) {
        if (m.Open) { Run(fx => m.Cancel(fx)); return true; }
        pressed = Clock.ElapsedMilliseconds; bool ok = false;
        Run(fx => ok = m.Begin("overview", Windows(), N.GetForegroundWindow().ToInt64(), false, Game(), Clock.ElapsedMilliseconds, fx));
        if (!ok) Core.Log("switcher: Win+Tab over a full-screen game: nothing shown");
        return ok;
    }
    /// Another shortcut was used: an open overview steps aside.
    public void Hide() { if (m.Open && m.Mode == "overview") Run(fx => m.Cancel(fx)); }

    /// From the tiles (the view's thread posts these here): a click, a ×, the hand over a tile.
    public void FromView(string what, long hwnd) {
        ctx.Post(() => { if (!m.Open) return; Run(fx => { if (what == "pick") m.Pick(hwnd, fx); else if (what == "close") m.CloseOne(hwnd, fx); else if (what == "hover") m.Choose(hwnd, fx); else if (what == "cancel") m.Cancel(fx); else if (what == "step") m.Step((int)hwnd, fx); }); });
    }
    int shownLogged; /* the first few times it shows each run go in the log: how quick it really is on this PC */
    public void Shown(string mode, long ms, int windows, double frame) { ctx.Post(() => { ctx.Say("switcher.shown", new { mode, ms, delay = mode == "alt" ? m.Wait : 0, windows, frame }); if (shownLogged++ < 20) Core.Log("switcher: " + mode + " shown " + ms + " ms after the key (waits " + (mode == "alt" ? m.Wait : 0) + " ms), " + windows + " windows, its first picture took " + frame.ToString("0.0") + " ms" + (calm || !SwitcherView.WindowsAnimates() ? ", still (Less motion or no animations)" : "")); }); }

    /// Runs one step of the thinking and does what it says.
    void Run(Action<List<string>> step) {
        var fx = new List<string>(); step(fx); Apply(fx);
    }
    void Apply(List<string> fx) {
        Core.Busy(); foreach (var f in fx) Do(f);
        if (m.Open) { tick.Start(); Fine(true); } else { tick.Stop(); Fine(false); }
        if (fx.Contains("open") && m.Mode == "alt" && !m.Shown && !m.Hidden) Soon(m.Started + m.Wait); /* the moment the wait is over, to the millisecond */
    }
    /// A clock of its own for the moment the tiles show: the 10 ms tick can land up to a tick late, and .NET's timers go by a 15.6 ms
    /// clock; a thread that sleeps exactly (timer steps are 1 ms while the switcher is open, Fine) lands on it.
    long dueAt = -1; Thread clock; readonly AutoResetEvent wake = new AutoResetEvent(false);
    void Soon(long at) {
        Interlocked.Exchange(ref dueAt, at);
        if (clock == null) { clock = new Thread(() => { while (true) { wake.WaitOne(); while (true) { var d = Interlocked.Read(ref dueAt); if (d < 0) break; var left = d - Clock.ElapsedMilliseconds; if (left <= 0) { Interlocked.CompareExchange(ref dueAt, -1, d); ctx.Post(Tick); break; } Thread.Sleep((int)Math.Min(left, 50)); } } }) { IsBackground = true, Name = "switcher clock" }; clock.Start(); }
        wake.Set();
    }
    /// Finer timer steps while it is open, so the tiles show when they should to the millisecond, not up to 15 ms late.
    bool fine; void Fine(bool on) { if (on == fine) return; fine = on; if (on) timeBeginPeriod(1); else timeEndPeriod(1); }
    [DllImport("winmm")] static extern uint timeBeginPeriod(uint ms); [DllImport("winmm")] static extern uint timeEndPeriod(uint ms);
    void Do(string f) {
        if (f == "dummy") return; /* already sent, from inside the keyboard watch (it must reach the app before Alt goes up) */
        if (f == "open") { if (view != null && !m.Hidden) view.Set(Snap(), false); return; } /* laid out at once, shown a moment later */
        if (f == "show") { if (view != null && !m.Hidden) view.Set(Snap(), true); return; }
        if (f == "move" || f == "filter") { if (view != null && m.Shown && !m.Hidden) view.Set(Snap(), true); return; }
        if (f == "cancel") { if (view != null) view.Leave(0); ctx.Say("switcher.closed", new { }); return; }
        if (f.StartsWith("switch:")) {
            var h = long.Parse(f.Substring(7)); if (view != null) view.Leave(h);
            if (!ctx.Test && N.IsWindow((IntPtr)h)) N.Raise((IntPtr)h); order.Touch(h);
            ctx.Say("switcher.switched", new { hwnd = h, how = "keys" }); return;
        }
        if (f.StartsWith("close:")) { var h = long.Parse(f.Substring(6)); if (!ctx.Test) ctx.Tasks.Close(h); if (view != null) view.Set(Snap(), true); return; }
    }
    SwitcherSnap Snap() { return new SwitcherSnap { Mode = m.Mode, Items = m.Visible().Select(i => i.Copy()).ToList(), Sel = m.Sel, Filter = m.Filter, Total = m.Items.Count, Pressed = pressed, Calm = calm || !SwitcherView.WindowsAnimates() }; }

    /// While it is open: the tiles show once Alt has been held a moment; windows closed from it go once they are really gone.
    void Tick() {
        if (!m.Open) { tick.Stop(); Fine(false); return; }
        Run(fx => {
            m.Tick(Clock.ElapsedMilliseconds, m.Mode != "alt" || Held(0x12), fx);
            foreach (var i in m.Items.Where(i => i.closing && (!N.IsWindow((IntPtr)i.hwnd) || !N.IsWindowVisible((IntPtr)i.hwnd))).ToList()) m.Gone(i.hwnd, fx);
        });
        if (m.Open && m.Mode == "alt" && !m.Shown && !m.Hidden && Interlocked.Read(ref dueAt) < 0) Soon(m.Started + m.Wait); /* woken a hair early: again for what is left, not a 10 ms tick later */
    }

    /// A key nobody uses (0xFF) pressed and let go: an app that saw Alt go down and up with nothing between would open its menu bar.
    [StructLayout(LayoutKind.Explicit, Size = 40)] struct KEYIN { [FieldOffset(0)] public uint type; [FieldOffset(8)] public ushort vk; [FieldOffset(10)] public ushort scan; [FieldOffset(12)] public uint flags; [FieldOffset(16)] public uint time; [FieldOffset(24)] public IntPtr extra; }
    [DllImport("user32")] static extern uint SendInput(uint n, KEYIN[] i, int size);
    void Dummy() { if (ctx.Test) return; var x = (IntPtr)(long)MARK; SendInput(2, new[] { new KEYIN { type = 1, vk = 0xFF, extra = x }, new KEYIN { type = 1, vk = 0xFF, flags = 2, extra = x } }, Marshal.SizeOf(typeof(KEYIN))); }

    // ---- requests
    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "switcher.get": answer = new { altTab, calm, watching = !ctx.Test }; return true;
            case "switcher.set":
                if (q.ContainsKey("altTab")) { var v = Q.S(q, "altTab"); if (v != "ours" && v != "windows") throw new InvalidOperationException("altTab is \"ours\" or \"windows\"."); altTab = v; }
                if (q.ContainsKey("calm")) calm = Q.B(q, "calm");
                if (q.ContainsKey("wait")) { var w = (int)Q.L(q, "wait"); m.Wait = w < 0 ? SwitchMachine.DELAY : Math.Min(400, w); } /* the benchmark's sweep only (tests\bench alt-sweep): kept until the shell restarts, never saved */
                Save(); answer = new { altTab, calm, wait = m.Wait }; return true;
            case "switcher.open": if (ctx.Test) { answer = new { would = "overview" }; return true; } answer = Overview(Q.S(q, "from")); return true;
            case "switcher.state": answer = new { open = m.Open, mode = m.Mode, shown = m.Shown, sel = m.Sel, count = m.Items.Count, filter = m.Filter, wait = m.Wait, order = order.All().Take(30).ToList(), view = view == null ? null : view.Diag() }; return true;
        }
        if (!what.StartsWith("switcher.test.")) return false;
        if (!ctx.Test) throw new InvalidOperationException("switcher checks run in test mode only");
        switch (what) {
            case "switcher.test.order": answer = TestOrder(q); return true;
            case "switcher.test.keys": answer = TestKeys(q); return true;
            case "switcher.test.layout": {
                var w = q.ContainsKey("work") ? q["work"] as Dictionary<string, object> : null; var area = w == null ? new System.Drawing.RectangleF(0, 0, 1920, 1032) : new System.Drawing.RectangleF(Q.L(w, "x"), Q.L(w, "y"), Q.L(w, "w"), Q.L(w, "h"));
                var L = SwitchLayout.Lay((int)Q.L(q, "n"), area, (float)(q.ContainsKey("scale") ? Convert.ToDouble(q["scale"]) : 1.0), Q.B(q, "overview"));
                Func<System.Drawing.RectangleF, object> box = r => new { x = r.X, y = r.Y, w = r.Width, h = r.Height };
                answer = new { panel = box(L.Panel), search = box(L.Search), cards = L.Cards.Select(box).ToList(), wells = L.Wells.Select(box).ToList(), labels = L.Labels.Select(box).ToList(), close = Enumerable.Range(0, L.Cards.Count).Select(i => box(L.CloseBox(i))).ToList(), columns = L.Columns, rows = L.Rows, k = L.K }; return true;
            }
            case "switcher.test.render": answer = OnThread(() => SwitcherView.RenderFile(q)); return true;
            case "switcher.test.game": { int s = -1; try { SHQueryUserNotificationState(out s); } catch { } answer = new { state = s, game = s == 3 }; return true; }
        }
        throw new InvalidOperationException("unknown request " + what);
    }

    /// The order after a list of made-up events: [{ev: "activate"|"destroy", h}], over windows given front to back.
    static object TestOrder(Dictionary<string, object> q) {
        var o = new SwitchOrder(); var wins = List(q, "windows").Cast<object>().Select(x => Convert.ToInt64(x)).ToList();
        for (int i = wins.Count - 1; i >= 0; i--) o.Touch(wins[i]);
        foreach (Dictionary<string, object> e in List(q, "events")) { var h = Q.L(e, "h"); if (Q.S(e, "ev") == "activate") o.Touch(h); else o.Drop(h); }
        var alive = new HashSet<long>(List(q, "alive").Cast<object>().Select(x => Convert.ToInt64(x)));
        return o.Sort(alive.Count > 0 ? alive.ToList() : wins, h => h);
    }
    /// A made-up session: windows, then keys, ticks, clicks and windows going, step by step; each answers what happened.
    static object TestKeys(Dictionary<string, object> q) {
        var mm = new SwitchMachine(); var items = List(q, "items").Cast<Dictionary<string, object>>().Select(d => new SwitchItem { hwnd = Q.L(d, "hwnd"), title = Q.S(d, "title"), app = Q.S(d, "app"), minimized = Q.B(d, "minimized") }).ToList();
        bool ours = !q.ContainsKey("ours") || Q.B(q, "ours"), game = Q.B(q, "game"); long front = Q.L(q, "front"); mm.Columns = q.ContainsKey("columns") ? (int)Q.L(q, "columns") : 4;
        var out_ = new List<object>(); bool alt = false;
        foreach (Dictionary<string, object> s in List(q, "steps")) {
            var fx = new List<string>(); bool mine = false; long at = Q.L(s, "at");
            if (s.ContainsKey("vk")) {
                int vk = (int)Q.L(s, "vk"); bool down = !s.ContainsKey("down") || Q.B(s, "down");
                if (vk == 0x12 || vk == 0xA4 || vk == 0xA5) alt = down; else if (s.ContainsKey("alt")) alt = Q.B(s, "alt");
                mine = mm.Key(vk, down, new SwitchMods { alt = alt || (vk == 0x12 && down), shift = Q.B(s, "shift"), ctrl = Q.B(s, "ctrl"), win = Q.B(s, "win") }, ours, () => items.Select(i => i.Copy()).ToList(), front, game, at, fx);
            } else if (s.ContainsKey("tick")) mm.Tick(Q.L(s, "tick"), s.ContainsKey("alt") ? Q.B(s, "alt") : alt, fx);
            else if (s.ContainsKey("pick")) mm.Pick(Q.L(s, "pick"), fx);
            else if (s.ContainsKey("close")) mm.CloseOne(Q.L(s, "close"), fx);
            else if (s.ContainsKey("gone")) mm.Gone(Q.L(s, "gone"), fx);
            else if (s.ContainsKey("overview")) mm.Begin("overview", items.Select(i => i.Copy()).ToList(), front, false, game, at, fx);
            var c = mm.Chosen();
            out_.Add(new { ours = mine, fx, mode = mm.Mode, sel = mm.Sel, chosen = c == null ? 0 : c.hwnd, shown = mm.Shown, hidden = mm.Hidden, filter = mm.Filter, count = mm.Items.Count, visible = mm.Visible().Count });
        }
        return out_;
    }
    static System.Collections.ArrayList List(Dictionary<string, object> q, string k) { return (q.ContainsKey(k) ? q[k] as System.Collections.ArrayList : null) ?? new System.Collections.ArrayList(); }

    /// Real screen pixels, on a thread of its own, answered when done (as the snip's checks do).
    static Task<object> OnThread(Func<object> f) {
        var done = new TaskCompletionSource<object>();
        var t = new Thread(() => { var old = Dpi.Physical(); try { done.SetResult(f()); } catch (Exception x) { done.SetException(x); } finally { Dpi.Back(old); } }) { IsBackground = true, Name = "switcher check" };
        t.SetApartmentState(ApartmentState.STA); t.Start(); return done.Task;
    }
}

/// What the view needs to draw one moment: the tiles shown (after any search), which is chosen, and whether to move calmly.
class SwitcherSnap { public string Mode, Filter = ""; public List<SwitchItem> Items = new List<SwitchItem>(); public int Sel, Total; public long Pressed; public bool Calm; }
