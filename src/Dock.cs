// A program's own window inside the desktop: Blender, the Godot editor, any app with a window of its own. Beside the desktop it takes the right
// of the screen and the desktop moves over; filled, it covers the desktop. Either way the page draws a glass panel there (dock.js): a header with
// the app's name, Tiffany's status, an Ask box and the ways out, and a bezel round the app. The app's window sits inside that panel, below the
// header with a small margin, with rounded corners of its own (a window region), so the two read as one thing. The page is told both places
// ({t:'dock', ..., rect, inner, area, free} in device pixels from the page's top left), so they line up to the pixel at any DPI.
// The window is never made a child of the desktop: it stays a top-level window of its own program (GPU apps keep their input and drawing as they were),
// loses its caption and borders, and is kept exactly over its place. It is not owned either: an owner drags its owned windows in the z-order,
// the desktop pins itself to the bottom, and an owner in another program ties both programs' input together, so a hung app could freeze the desktop.
// Motion: docking hides the window, moves it into place and shows it once the panel has slid in, so a bare or maximised window never flashes;
// side <-> full and the Ask column glide: the window follows the panel in small steps on the same curve. Undocking hides it while the panel eases out,
// then gives it back the styles and the place it had. If the app closes, the place is given back to the desktop.
using System; using System.Collections.Generic; using System.Diagnostics; using System.Drawing; using System.Drawing.Drawing2D; using System.Drawing.Imaging; using System.Globalization; using System.IO; using System.Runtime.InteropServices; using System.Text; using System.Text.RegularExpressions; using System.Threading.Tasks; using System.Web.Script.Serialization; using System.Windows.Forms; using Microsoft.Web.WebView2.Core;
class DockHost : IDisposable {
    // in 96-dpi pixels (the page draws them at the same CSS sizes): the gap round the panel, its header, the margin round the app, the app's corners
    public const int Gap = 12, Head = 54, Edge = 10, Round = 10;
    public const int Ms = 300; // the panel's glide in the page (dock.js uses what it is told); the window follows on the same curve, an ease-out cubic
    public static bool Steps = true; // false: the window hides while the panel moves and comes back in its new place (for an app that flickers when resized often)
    public static bool Corners = true; // false: no window region (an app that draws wrongly with one): the page's frame alone
    public static int Width(int room) { return Math.Min(room - 360, Math.Max(560, room * 48 / 100)); } // as wide as a docked web page
    /// While you drag a panel's edge every panel follows at once, with no glide; the last message of the drag turns it off again.
    public static bool Live;
    public const int Least = 360, Spare = 420; // in 96-dpi pixels: the narrowest a dragged panel goes, and what the desktop always keeps beside it
    /// How wide a panel's place is in what is left (room). css: the width you dragged it to, in 96-dpi pixels (0: usual, its own width); extra: Tiffany's column.
    public static int Wide(int css, int usual, int extra, int room, int dpi, int least = 0) {
        if (css <= 0) return Math.Min(room - 360, usual + extra);
        return Math.Min(Math.Max(Px(css, dpi), Math.Max(Px(Least, dpi), least)) + extra, Math.Max(room / 2, room - Px(Spare, dpi)));
    }
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] struct PLACE { public int length, flags, show; public Point min, max; public RECT normal; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PROC { public uint size, usage, pid; public IntPtr heap; public uint module, threads, parent; public int pri; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string exe; }
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc fn, IntPtr l);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
    [DllImport("user32")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32", EntryPoint = "GetWindowLongW")] static extern int GetLong(IntPtr h, int i);
    [DllImport("user32", EntryPoint = "SetWindowLongW")] static extern int SetLong(IntPtr h, int i, int v);
    [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32")] static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32")] static extern bool GetWindowPlacement(IntPtr h, ref PLACE p);
    [DllImport("user32")] static extern bool SetWindowPlacement(IntPtr h, ref PLACE p);
    [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern bool AttachThreadInput(uint a, uint b, bool on);
    [DllImport("user32")] static extern int SetWindowRgn(IntPtr h, IntPtr rgn, bool redraw);
    [DllImport("gdi32")] static extern IntPtr CreateRoundRectRgn(int l, int t, int r, int b, int w, int h);
    [DllImport("gdi32")] static extern bool DeleteObject(IntPtr o);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("kernel32")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool Process32First(IntPtr s, ref PROC p);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool Process32Next(IntPtr s, ref PROC p);
    [DllImport("kernel32")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32")] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p, int flags, StringBuilder s, ref int n);
    [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int size);
    const int Frame = 0x00C00000 | 0x00040000 | 0x00010000; // caption, sizing border, maximise box: none while docked (no drag, no snap, no Win+Up)
    const int Edges = 0x1 | 0x100 | 0x200 | 0x20000; // dialog frame, window edge, client edge, static edge
    const uint Quiet = 0x10 | 0x200; // no activation; the desktop (its owner, if it had one) is not moved with it

    readonly Form owner; readonly Action<string> say; readonly Action relay; readonly Timer keep = new Timer { Interval = 250 }, step = new Timer { Interval = 15 };
    IntPtr h; int pid, wpid, seeking, style, ex, hunt, room, turn, free, grow, least; string mode = "off", name = "", why, told, exe, title; PLACE was; bool topmost, hidden, gone, veiled, held;
    Rectangle area, view, from, to; Size cut; DateTime t0; // area: the docked place, in the owner's client pixels; view: the page's place; free: the width the desktop keeps
    /// owner: the desktop window. say: a line for the page. relay: lay the desktop out again (the docked place came or went).
    public DockHost(Form owner, Action<string> say, Action relay) {
        this.owner = owner; this.say = say; this.relay = relay; keep.Tick += (s, a) => Keep(); step.Tick += (s, a) => Step();
        owner.LocationChanged += (s, a) => Keep(); owner.VisibleChanged += (s, a) => Keep();
    }
    public bool On { get { return h != IntPtr.Zero; } }
    public bool Full { get { return On && mode == "full"; } }
    public IntPtr Window { get { return h; } }
    /// Beside the desktop, how much wider than usual its place should be: Tiffany's column (the panel grows into the desktop rather than squeezing the app),
    /// and whatever the app will not shrink below (Godot's editor keeps at least 1024 pixels). Desk.Lay adds it.
    public int Extra { get { return On && mode == "side" ? Column + grow : 0; } }
    /// The same without what the app insists on: a width you dragged counts from Floor instead, the narrowest place the app fits in.
    public int Column { get { return On && mode == "side" && room > 0 ? Px(room) + Px(Edge) : 0; } }
    public int Floor { get { return least > 0 ? least + 2 * Px(Edge) + 2 * Px(Gap) : 0; } }

    // ---- where things go (owner client pixels)
    int Px(int css) { return (int)Math.Round(css * owner.DeviceDpi / 96.0); }
    Rectangle Panel { get { return PanelIn(area, owner.DeviceDpi); } }
    Rectangle Inner { get { return HoleIn(Panel, room, owner.DeviceDpi); } }
    /// The glass panel inside a docked place (a gap all round), and the hole in it where the window sits: below the header, a margin round it,
    /// Tiffany's column (room, in 96-dpi pixels) beside it. The browser's panel (Browser.cs) is laid out by the same two, so both read as one thing.
    public static Rectangle PanelIn(Rectangle area, int dpi) { var g = Px(Gap, dpi); return new Rectangle(area.X + g, area.Y + g, Math.Max(1, area.Width - 2 * g), Math.Max(1, area.Height - 2 * g)); }
    /// head: the header's height (the browser's is taller: its address bar is a second row); foot: a strip below the hole (the browser's downloads).
    public static Rectangle HoleIn(Rectangle p, int room, int dpi, int head = Head, int foot = 0) { int m = Px(Edge, dpi), top = Px(head, dpi), side = room > 0 ? Px(room, dpi) + m : 0, low = foot > 0 ? Px(foot, dpi) : 0; return new Rectangle(p.X + m, p.Y + top, Math.Max(1, p.Width - 2 * m - side), Math.Max(1, p.Height - top - m - low)); }
    static int Px(int css, int dpi) { return (int)Math.Round(css * dpi / 96.0); }
    /// The desktop laid itself out: a is the docked place, v the page's own place (it covers the docked place too, so it can draw round the app), f the width left to the desktop.
    public void Place(Rectangle a, Rectangle v, int f) {
        var moved = On && !veiled && a != area && area.Width > 0; area = a; view = v; free = f; Tell(); if (moved && !Live) Glide(); else { if (Live) step.Stop(); Keep(); }
    }
    /// The page opened or closed the Ask column (css: its width in 96-dpi pixels, 0 for none): the app makes room beside it.
    public void Room(int css) { css = Math.Max(0, Math.Min(520, css)); if (css == room) return; room = css; if (On && !veiled && mode == "side") relay(); else { Tell(); if (On && !veiled) Glide(); } } // beside the desktop the panel widens (Place glides it); filled, the app narrows
    /// The page gives the keyboard back to the app (Escape in the Ask box, a click on the bezel).
    public void Focus() { Raise(); }

    void Tell() {
        Func<Rectangle, object> rel = r => new { x = r.X - view.X, y = r.Y - view.Y, w = r.Width, h = r.Height };
        var line = new JavaScriptSerializer().Serialize(new { t = "dock", pid, mode = On ? mode : "off", name, on = On, why, exe, title, veil = veiled, ms = Live ? 0 : Ms, resize = true, room,
            rect = On ? rel(Panel) : null, inner = On ? rel(Inner) : null, area = On ? rel(area) : null, free = On ? free : 0, round = Corners ? Round : 0 });
        if (line != told) say(told = line);
    }
    public void Again() { told = null; Tell(); }

    /// The engine (or the header) asked: dock this program's window beside the desktop ("side"), over it ("full"), or give it back ("off").
    /// The window may not be there yet (an app that is still starting, or one that opens its window from a child process): it is looked for for 20 s.
    public async Task Use(int p, string m, string n) {
        if (gone) return; m = m == "full" || m == "side" ? m : "off"; if (!string.IsNullOrEmpty(n)) n = n.Length > 60 ? n.Substring(0, 60) : n;
        if (m == "off") { if (p == 0 || p == pid || p == seeking) { hunt++; seeking = 0; if (On) Release("off", true); else Tell(); } return; }
        if (On && p == pid) { mode = m; if (!string.IsNullOrEmpty(n)) name = n; why = null; Tell(); relay(); Raise(); return; }
        if (p <= 0) return; var me = ++hunt; seeking = p;
        for (int i = 0; i < 80; i++) {
            if (me != hunt || gone) return; var w = Find(p);
            if (w != IntPtr.Zero) { seeking = 0; if (On) Release("other", false); Take(w, p, m, string.IsNullOrEmpty(n) ? Title(w, p) : n); return; }
            if (!Alive(p) && Kids(p).Count == 1) break; await Task.Delay(250);
        }
        if (me != hunt) return; seeking = 0; why = "nowindow"; if (!On) { pid = p; name = n ?? ""; } told = null; Tell(); why = null; // nothing came: the page can say so
    }

    async void Take(IntPtr w, int p, string m, string n) {
        if (pending != null) { var b = pending; pending = null; b(); } // docked again while it was being given back: it is given back first, so its own styles are the ones kept
        h = w; pid = p; wpid = Owner(w); mode = m; name = n; why = null; style = GetLong(w, -16); ex = GetLong(w, -20); topmost = false; hidden = false; room = 0; grow = 0; least = 0; cut = Size.Empty; exe = Path(wpid); title = Text(w);
        was = new PLACE { length = Marshal.SizeOf(typeof(PLACE)) }; GetWindowPlacement(w, ref was); var me = ++turn;
        if (IsIconic(w)) ShowWindow(w, 4); // back from the taskbar first (a minimised window cannot be placed)
        veiled = true; ShowWindow(w, 0); // hidden while its frame comes off and it moves: nothing bare or maximised flashes
        if (IsZoomed(w)) SetLong(w, -16, GetLong(w, -16) & ~0x01000000); // no longer maximised, without the restore animation (its placement is given back on undock)
        keep.Start(); relay(); Keep(); // laying out tells the page (the panel slides in) and puts the window in place, still hidden
        await Task.Delay(Ms - 40); if (me != turn || h != w || gone) return;
        veiled = false; Keep(); Raise(); Tell(); // the panel is there: the app appears inside it
    }
    bool Plain() { bool c = false; var s = GetLong(h, -16); if ((s & Frame) != 0) { SetLong(h, -16, s & ~Frame); c = true; } var e = GetLong(h, -20); if ((e & Edges) != 0) { SetLong(h, -20, e & ~Edges); c = true; } return c; } // the app may put its frame back (a mode change): take it off again

    /// Gives the window back as it was: its styles, its place (maximised again if it was), not on top of everything.
    /// soft: it stays hidden while the panel eases out, then comes back in its own place.
    async void Release(string because, bool soft) {
        keep.Stop(); step.Stop(); held = false; var w = h; h = IntPtr.Zero; mode = "off"; why = because; var me = ++turn; var top = topmost; room = 0; cut = Size.Empty;
        soft = soft && !gone && w != IntPtr.Zero && IsWindow(w) && owner.Visible;
        if (soft) try { ShowWindow(w, 0); } catch { }
        var st = style; var sx = ex; var pl = was; Action back = () => { if (w != IntPtr.Zero && IsWindow(w) && h != w) try {
            SetWindowRgn(w, IntPtr.Zero, true); SetLong(w, -16, st & ~0x21000000); SetLong(w, -20, sx); // its styles, but not maximised or minimised yet: the placement does that, properly
            if (top) SetWindowPos(w, new IntPtr(-2), 0, 0, 0, 0, 0x13);
            var p = pl; if (p.show == 0 || p.show == 2 || p.show == 6 || p.show == 7) p.show = (p.flags & 2) != 0 ? 3 : 1; p.length = Marshal.SizeOf(typeof(PLACE)); SetWindowPlacement(w, ref p); // shows it again too
            SetWindowPos(w, IntPtr.Zero, 0, 0, 0, 0, 0x37); // frame changed, no move, no size, no z-order, no activation
        } catch { } };
        veiled = false; topmost = false; hidden = false; if (!gone) { relay(); Tell(); } why = null; // the page eases the panel out and the desktop takes its room back
        if (!soft) { back(); return; }
        if (pending != null) pending(); pending = back; await Task.Delay(Ms - 60); if (pending == back) { pending = null; back(); }
    }
    Action pending; // a window being given back once the panel has eased out: given back at once if the desktop quits first

    /// Every quarter second while docked, and whenever the desktop moves or lays out: the window keeps its place, its plain frame, its corners, and stays above the desktop.
    void Keep() {
        if (!On) return;
        if (!IsWindow(h) || Owner(h) != wpid) { h = IntPtr.Zero; keep.Stop(); step.Stop(); mode = "off"; why = "closed"; room = 0; cut = Size.Empty; veiled = false; relay(); Tell(); why = null; return; } // the app closed
        if (!owner.Visible) { if (!hidden && IsWindowVisible(h)) { ShowWindow(h, 0); hidden = true; } return; } // the desktop was put away: so is what is docked in it
        if (hidden) { if (!veiled) ShowWindow(h, 8); hidden = false; }
        if (step.Enabled) return; // gliding: Step has it
        if (IsIconic(h) || IsZoomed(h)) { if (veiled) SetLong(h, -16, GetLong(h, -16) & ~0x21000000); else ShowWindow(h, 4); } // part of the desktop: it does not minimise or maximise on its own
        var framed = Plain();
        var r = owner.RectangleToScreen(Inner); RECT now; GetWindowRect(h, out now);
        uint f = Quiet; if (now.L == r.X && now.T == r.Y && now.R == r.Right && now.B == r.Bottom) f |= 0x3; // already there: no move, no size
        // never below the desktop: in game mode the desktop comes to the front, and the docked app goes just above it; on top of everything if the desktop is
        var top = (GetLong(owner.Handle, -20) & 8) != 0; IntPtr after = IntPtr.Zero; bool z = false;
        if (top != topmost) { after = new IntPtr(top ? -1 : -2); topmost = top; z = true; }
        else if (Above(owner.Handle, h)) { var a = GetWindow(owner.Handle, 3); after = a == IntPtr.Zero || a == h ? IntPtr.Zero : a; z = true; }
        if (!z) f |= 0x4; // no z-order change
        var show = !veiled && (GetLong(h, -16) & 0x10000000) == 0;
        if ((f & 0x7) != 0x7 || framed || show) SetWindowPos(h, after, r.X, r.Y, Math.Max(1, r.Width), Math.Max(1, r.Height), f | (show ? 0x40u : 0) | (framed ? 0x20u : 0)); // shown (unless veiled); frame changed when the styles just did
        Cut(r.Size);
        if (mode == "side" && !Live) { RECT got; GetWindowRect(h, out got); int wide = got.R - got.L, over = wide - r.Width; if (over > 1 && (grow == 0 || wide > least)) { least = wide; if (grow == 0) grow = Math.Min(over, Px(900)); owner.BeginInvoke(relay); } } // it will not be that narrow: its place widens to fit it, rather than cutting it off
        if (!veiled) { var t = Text(h); if (t != title) { title = t; Tell(); } }
    }
    /// Rounded corners on the app itself: a window region the size of the window, set again whenever its size changes.
    void Cut(Size s) {
        if (!Corners || s == cut || s.Width < 2) return; int d = Px(Round) * 2; var rgn = CreateRoundRectRgn(0, 0, s.Width + 1, s.Height + 1, d, d);
        if (SetWindowRgn(h, rgn, !veiled) != 0) cut = s; else DeleteObject(rgn); // once set, Windows owns the region
    }

    /// side <-> full, the Ask column: the window glides to its new place with the panel, or hides and comes back there (Steps false).
    void Glide() {
        RECT now; GetWindowRect(h, out now); from = new Rectangle(now.L, now.T, now.R - now.L, now.B - now.T); to = owner.RectangleToScreen(Inner);
        if (from == to) { Keep(); return; } t0 = DateTime.UtcNow;
        if (Steps) { step.Start(); Step(); return; }
        held = true; veiled = true; ShowWindow(h, 0); Tell(); var me = ++turn; step.Start();
        Task.Delay(Ms - 30).ContinueWith(x => owner.BeginInvoke((Action)(() => { if (me != turn || !On) return; step.Stop(); held = false; veiled = false; Keep(); Tell(); })));
    }
    void Step() {
        if (!On) { step.Stop(); return; } to = owner.RectangleToScreen(Inner);
        if (held) { SetWindowPos(h, IntPtr.Zero, to.X, to.Y, to.Width, to.Height, Quiet | 0x4); Cut(to.Size); return; } // hidden: straight to the end
        var t = Math.Min(1.0, (DateTime.UtcNow - t0).TotalMilliseconds / Ms); var e = 1 - Math.Pow(1 - t, 3); // ease-out cubic: CSS cubic-bezier(.33,1,.68,1)
        Func<int, int, int> mix = (a, b) => (int)Math.Round(a + (b - a) * e);
        var r = t >= 1 ? to : Rectangle.FromLTRB(mix(from.Left, to.Left), mix(from.Top, to.Top), mix(from.Right, to.Right), mix(from.Bottom, to.Bottom));
        SetWindowPos(h, IntPtr.Zero, r.X, r.Y, Math.Max(1, r.Width), Math.Max(1, r.Height), Quiet | 0x4 | 0x4000); Cut(r.Size); // asynchronous: a slow app never holds the desktop up
        if (t >= 1) { step.Stop(); Keep(); }
    }
    static bool Above(IntPtr a, IntPtr b) { int n = 0; for (var x = GetWindow(b, 3); x != IntPtr.Zero && n < 4000; x = GetWindow(x, 3), n++) if (x == a) return true; return false; } // is a above b?
    void Raise() {
        if (!On || !owner.Visible || veiled) return; uint me = GetCurrentThreadId(), other = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero); var tie = other != 0 && other != me && AttachThreadInput(me, other, true);
        try { SetForegroundWindow(h); } finally { if (tie) AttachThreadInput(me, other, false); }
    }

    // ---- finding the window
    static int Owner(IntPtr w) { uint p; GetWindowThreadProcessId(w, out p); return (int)p; }
    static bool Alive(int p) { if (p <= 0) return false; try { using (var x = Process.GetProcessById(p)) return !x.HasExited; } catch { return false; } }
    /// Where the program lives (for its icon in the header). Works across 32 and 64 bits, unlike Process.MainModule.
    static string Path(int p) { var o = OpenProcess(0x1000, false, p); if (o == IntPtr.Zero) return null; try { var s = new StringBuilder(1024); int n = s.Capacity; return QueryFullProcessImageName(o, 0, s, ref n) ? s.ToString() : null; } finally { CloseHandle(o); } }
    static string Text(IntPtr w) { var s = new StringBuilder(256); GetWindowText(w, s, 256); var t = s.ToString(); return t.Length > 120 ? t.Substring(0, 120) : t; } // another program's window: read without a message, so a hung app cannot block it
    /// The program and every process it started (a launcher like Blender's, or a console starter like Godot's, opens the real window from a child).
    static HashSet<int> Kids(int root) {
        var all = new List<PROC>(); var s = CreateToolhelp32Snapshot(2, 0);
        if (s != new IntPtr(-1)) try { var e = new PROC { size = (uint)Marshal.SizeOf(typeof(PROC)) }; if (Process32First(s, ref e)) do all.Add(e); while (Process32Next(s, ref e)); } finally { CloseHandle(s); }
        var set = new HashSet<int> { root }; for (bool more = true; more; ) { more = false; foreach (var e in all) if (e.pid != 0 && e.pid != e.parent && set.Contains((int)e.parent) && set.Add((int)e.pid)) more = true; }
        return set;
    }
    static string Class(IntPtr w) { var s = new StringBuilder(128); GetClassName(w, s, 128); return s.ToString(); }
    /// Its main window: visible, top-level, not owned, not a tool window or a console, big enough to be the app; the largest if there are several.
    static IntPtr Find(int p) {
        var fam = Kids(p); IntPtr main = IntPtr.Zero, best = IntPtr.Zero; long most = 0;
        try { using (var x = Process.GetProcessById(p)) main = x.MainWindowHandle; } catch { }
        EnumWindows((w, l) => {
            if (!fam.Contains(Owner(w)) || !IsWindowVisible(w) || GetWindow(w, 4) != IntPtr.Zero) return true;
            if ((GetLong(w, -20) & 0x80) != 0 || (GetLong(w, -16) & 0x40000000) != 0) return true; // tool windows, children
            int cloaked; if (DwmGetWindowAttribute(w, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
            var c = Class(w); if (c == "ConsoleWindowClass" || c == "PseudoConsoleWindow" || c == "IME" || c.StartsWith("MSCTFIME")) return true;
            RECT r; GetWindowRect(w, out r); long a = (long)(r.R - r.L) * (r.B - r.T); if (r.R - r.L < 240 || r.B - r.T < 160) return true;
            if (w == main) a = long.MaxValue; if (a > most) { most = a; best = w; } return true;
        }, IntPtr.Zero);
        return best;
    }
    static string Title(IntPtr w, int p) {
        var t = Text(w);
        if (t.Length == 0) try { using (var x = Process.GetProcessById(Owner(w))) t = x.ProcessName; } catch { }
        return t.Length > 60 ? t.Substring(0, 60) : t;
    }
    /// The desktop is quitting: give the window back first, so the app is not left without a frame.
    public void Dispose() { hunt++; gone = true; if (pending != null) { var b = pending; pending = null; b(); } if (On) Release("quit", false); keep.Dispose(); step.Dispose(); }
}

/// A browser of the desktop's own in the same glass panel as a docked app: the desktop's web browser (Browser.cs). (The web Discord that was the
/// other one is gone: Discord is the person's own app now, Discord.cs.)
/// The page draws the panel (dock.js); the browser's box sits in the hole below the header with rounded corners of its own, so the two read as one.
/// Beside the desktop it takes the right of the screen and the desktop moves over; filled, it covers the desktop. Opening, side <-> full and
/// Tiffany's column glide on the panel's curve. A page that draws no panel (the standalone game mode) gets a plain strip instead.
/// Each tells the page where its panel is as {t:'<kind>.dock', on, mode, name, title, veil, ms, room, foot, rect, inner, area, free, round}.
abstract class GlassPane : IDisposable {
    [DllImport("gdi32")] static extern IntPtr CreateRoundRectRgn(int l, int t, int r, int b, int w, int h);
    [DllImport("gdi32")] static extern bool DeleteObject(IntPtr o);
    protected readonly Panel box = new Panel { Visible = false, BackColor = Color.Black }; protected readonly Form owner; protected readonly Action<string> say; protected readonly Action relay; readonly Timer step = new Timer { Interval = 15 };
    protected bool on, gone, framed, veiled, keys, shown, theatre; protected string mode = "side"; protected int room, free, turn; string toldDock; // shown: it is up (after the panel slid in); theatre: a video fills the whole screen
    protected Rectangle area, page; Rectangle from, to; Size cut; DateTime t0; // area: its place, in the owner's client pixels; page: the page's own place; free: the width the desktop keeps
    /// owner: the desktop window. say: a line for the page. relay: lay the desktop out again. framed: the page draws its panel.
    protected GlassPane(Form owner, Action<string> say, Action relay, bool framed) {
        this.owner = owner; this.say = say; this.relay = relay; this.framed = framed; owner.Controls.Add(box); box.Resize += (s, a) => Fit(); step.Tick += (s, a) => Step();
    }
    public bool On { get { return on; } }
    public bool Full { get { return on && mode == "full"; } }
    public bool Framed { get { return framed; } }
    /// Beside the desktop, how much wider its place is with Tiffany's column open (the panel grows into the desktop rather than squeezing the browser).
    public int Extra { get { return on && mode == "side" && room > 0 ? Px(room) + Px(DockHost.Edge) : 0; } }
    public bool Under(Point p) { return on && box.Visible && box.RectangleToScreen(box.ClientRectangle).Contains(p); }
    protected int Px(int css) { return (int)Math.Round(css * owner.DeviceDpi / 96.0); }
    protected abstract string Kind { get; } // "browser": its messages are browser.dock
    protected abstract string Name { get; }
    protected abstract string Heading(); // the header's second line: what a browser tab would show
    protected virtual int Top { get { return DockHost.Head; } } // the header's height in 96-dpi pixels
    protected virtual int Bottom { get { return 0; } } // a strip below the page (the browser's downloads)
    protected abstract void Fit(); // the box changed size: the browser inside follows
    public abstract void Focus();
    protected abstract void Shown(); // it is up: what goes in the box appears
    protected abstract void Hidden(); // it went out of sight

    // ---- where it goes (owner client pixels)
    protected Rectangle Hole { get { return framed ? DockHost.HoleIn(DockHost.PanelIn(area, owner.DeviceDpi), room, owner.DeviceDpi, Top, Bottom) : area; } }
    /// The desktop laid itself out: a is its place (empty when it is away), v the page's own place (it covers this place too, to draw round it),
    /// f the width left to the desktop, fr whether the page draws the glass panel (dock.js) or it is a plain strip.
    public void Place(Rectangle a, Rectangle v, int f, bool fr) {
        var glide = !DockHost.Live && on && framed && fr && !veiled && !theatre && box.Visible && area.Width > 0 && a.Width > 0 && a != area;
        area = a; page = v; free = f; framed = fr; TellDock(); if (a.Width <= 0) return;
        if (glide) Glide(); else { step.Stop(); Put(Hole); Fit(); }
    }
    void Put(Rectangle r) { if (theatre) r = owner.ClientRectangle; if (box.Bounds != r) box.Bounds = r; Cut(); }
    /// Rounded corners in the panel, the same as a docked app's: a region the size of the box, set again whenever its size changes. None for a film.
    void Cut() {
        var s = framed && DockHost.Corners && !theatre ? box.Size : Size.Empty; if (s == cut) return; cut = s; var old = box.Region;
        if (s.Width < 2 || s.Height < 2) box.Region = null;
        else { int d = Px(DockHost.Round) * 2; var h = CreateRoundRectRgn(0, 0, s.Width + 1, s.Height + 1, d, d); try { box.Region = Region.FromHrgn(h); } finally { DeleteObject(h); } }
        if (old != null) old.Dispose();
    }
    /// side <-> full, Tiffany's column, a strip below: it glides to its new place with the panel (an ease-out cubic over DockHost.Ms, as dock.js draws it).
    void Glide() { from = box.Bounds; to = Hole; if (from == to || theatre) { Put(to); return; } t0 = DateTime.UtcNow; step.Start(); Step(); }
    void Step() {
        if (!on || area.Width <= 0) { step.Stop(); return; } to = Hole;
        var t = Math.Min(1.0, (DateTime.UtcNow - t0).TotalMilliseconds / DockHost.Ms); var e = 1 - Math.Pow(1 - t, 3);
        Func<int, int, int> mix = (a, b) => (int)Math.Round(a + (b - a) * e);
        Put(t >= 1 ? to : Rectangle.FromLTRB(mix(from.Left, to.Left), mix(from.Top, to.Top), mix(from.Right, to.Right), mix(from.Bottom, to.Bottom)));
        if (t >= 1) { step.Stop(); Fit(); }
    }
    protected bool Gliding { get { return step.Enabled; } }
    /// Something below the header changed (a strip came or went): tell the page and glide there.
    protected void Reflow() { TellDock(); if (!on || area.Width <= 0) return; if (framed && !veiled && box.Visible) Glide(); else { step.Stop(); Put(Hole); Fit(); } }
    /// A film went full screen (or came back): the box takes the whole desktop window, over the panel, with square corners.
    protected void Theatre(bool v) { if (v == theatre) return; theatre = v; step.Stop(); if (v) box.BringToFront(); if (area.Width > 0 || v) { Put(v ? owner.ClientRectangle : Hole); Fit(); } }
    public bool Covers { get { return Full || on && theatre; } }
    /// The page opened or closed Tiffany's column (css: its width in 96-dpi pixels, 0 for none): the browser makes room beside it.
    public void Room(int css) { css = Math.Max(0, Math.Min(520, css)); if (css == room) return; room = css; if (on && framed && mode == "side") relay(); else { TellDock(); if (on && framed && box.Visible && area.Width > 0) Glide(); } }
    /// Beside the desktop ("side") or over it ("full"): the header's buttons, or a double-click on it.
    public void Mode(string m) { m = m == "full" ? "full" : "side"; if (m == mode) return; mode = m; if (on) relay(); else TellDock(); }
    /// The page's own asks: {mode}, {room} (Tiffany's column) or {focus} (the keyboard back to the browser). True if it was one of them.
    public virtual bool Use(Dictionary<string, object> q) {
        object v; if (q.TryGetValue("mode", out v)) { Mode(v as string); return true; }
        if (q.TryGetValue("room", out v)) { Room(v is int ? (int)v : 0); return true; }
        if (q.ContainsKey("focus")) { Focus(); return true; } return false;
    }

    // ---- what the page is told
    protected void TellDock() {
        var show = on && framed && area.Width > 0 && !gone; Func<Rectangle, object> rel = r => new { x = r.X - page.X, y = r.Y - page.Y, w = r.Width, h = r.Height };
        var line = new JavaScriptSerializer().Serialize(new { t = Kind + ".dock", on = show, mode = show ? mode : "off", name = Name, title = show ? Heading() : "", veil = show && veiled, ms = DockHost.Live ? 0 : DockHost.Ms, resize = true, room, foot = show ? Bottom : 0,
            rect = show ? rel(DockHost.PanelIn(area, owner.DeviceDpi)) : null, inner = show ? rel(Hole) : null, area = show ? rel(area) : null, free = show ? free : 0, round = DockHost.Corners ? DockHost.Round : 0 });
        if (line != toldDock) say(toldDock = line);
    }
    protected void Retell() { toldDock = null; TellDock(); }

    // ---- up and away
    /// Shows it (want) or puts it out of sight. In the panel it stays hidden while the panel slides in ("Opening ..."), then appears inside it.
    protected void Lift(bool want, bool focus) {
        var was = on && (shown || veiled); on = want; var me = ++turn; keys = focus;
        if (!on) { step.Stop(); veiled = false; shown = false; box.Visible = false; Hidden(); }
        else if (!was) { if (framed) { veiled = true; Reveal(me); } else { shown = true; Shown(); } }
    }
    async void Reveal(int me) {
        await Task.Delay(DockHost.Ms - 40); if (me != turn || !on || gone) return; // the panel is there: the browser appears inside it
        veiled = false; shown = true; Shown(); TellDock();
    }
    /// Put away fully (Quit): the page is told it is gone; what it holds is let go in Free.
    protected void Drop() { on = false; veiled = false; shown = false; box.Visible = false; area = Rectangle.Empty; TellDock(); Dispose(); }
    protected abstract void Free(); // close its browsers (also after the browser behind them has gone)
    public void Dispose() { if (gone) return; gone = true; turn++; try { step.Dispose(); } catch { } try { Free(); } catch { } box.Dispose(); }

    // ---- shared by Tiffany's tools (the engine asks through the page; see Browser.cs for their rules)
    /// A request whose time has passed (the engine gave up on it) is never run late.
    public static bool Stale(Dictionary<string, object> q) { object u; if (!q.TryGetValue("until", out u) || u == null) return true; try { return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() > Convert.ToInt64(u, CultureInfo.InvariantCulture); } catch { return true; } }
    public static string Bad(string why) { return "{\"bad\":\"" + why + "\"}"; }
    protected static string Str(Dictionary<string, object> q, string k, int most) { object v; var s = q.TryGetValue(k, out v) ? v as string ?? "" : ""; return s.Length > most ? s.Substring(0, most) : s; }
    protected static int Num(Dictionary<string, object> q, string k, int lo, int hi, int none) { object v; double d; if (!q.TryGetValue(k, out v) || v == null || !double.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture, out d) || double.IsNaN(d)) return none; return (int)Math.Max(lo, Math.Min(hi, Math.Round(d))); }
    /// Runs one script in a page and waits for its promise (the DevTools protocol, which works with DevTools switched off for the person); in world
    /// (an isolated world's id) when given, so the page's own scripts can neither see it nor change what it sees. Only JSON text comes back; anything
    /// else, an error, or no answer in time is a refusal. lost: the page went away under it (a new page loaded).
    protected static async Task<string> Run(CoreWebView2 w, string js, int ms, long world = 0) {
        var json = new JavaScriptSerializer { MaxJsonLength = 32 << 20 };
        var call = w.CallDevToolsProtocolMethodAsync("Runtime.evaluate", world != 0 ? json.Serialize(new { expression = js, contextId = world, awaitPromise = true, returnByValue = true, userGesture = false }) : json.Serialize(new { expression = js, awaitPromise = true, returnByValue = true, userGesture = false }));
        if (await Task.WhenAny(call, Task.Delay(ms)) != call) return Bad("slow");
        try {
            var o = json.Deserialize<Dictionary<string, object>>(await call); object res, v; Dictionary<string, object> rd;
            if (o.ContainsKey("exceptionDetails") || !o.TryGetValue("result", out res) || (rd = res as Dictionary<string, object>) == null || !rd.TryGetValue("value", out v) || !(v is string) || ((string)v).Length > 400000) return Bad("page");
            return json.Serialize(json.Deserialize<Dictionary<string, object>>((string)v)); // an object, written again here: one clean line for the engine
        } catch (Exception x) { return Bad(world != 0 && Regex.IsMatch(x.Message ?? "", "context|navigat|destroyed|detached|closed", RegexOptions.IgnoreCase) ? "lost" : "page"); }
    }
    protected static string Shrink(byte[] png, int most, out int w, out int h) {
        using (var src = new MemoryStream(png)) using (var b = new Bitmap(src)) {
            double k = Math.Min(1.0, most / (double)Math.Max(b.Width, b.Height)); w = Math.Max(1, (int)Math.Round(b.Width * k)); h = Math.Max(1, (int)Math.Round(b.Height * k)); if (k >= 1) return Convert.ToBase64String(png);
            using (var c = new Bitmap(w, h)) { using (var g = Graphics.FromImage(c)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.DrawImage(b, 0, 0, w, h); }
                using (var o = new MemoryStream()) { c.Save(o, ImageFormat.Png); return Convert.ToBase64String(o.ToArray()); } }
        }
    }
}
