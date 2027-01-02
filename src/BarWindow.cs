// The whole-desktop edition's taskbar window. The desktop (Workstation.cs) is the bottom window there, so anything drawn on it hides behind
// apps; the 3D bar and every panel it opens (the launcher, Run box, power menu, quick settings, calendar, tray and "more" rows, an app's menu,
// AutoPlay, Settings) live here instead, in front of apps, as Explorer's taskbar did.
//   One see-through window over the whole main screen, always on top, out of Alt+Tab and off the bar's own list of apps. It shows the same
//   page as the desktop (app/looks) with &bar=1, which draws only the bar and its panels (barwin.js); the rest of the page is see-through.
//   Clicks: the window is shaped to what the page draws (its "zone": a few rectangles, the bar, the label over a lifted key, an open panel),
//   so a click anywhere else lands on the app below, as if this window were not there. The page sends its zone whenever it changes
//   ({t:'bar.zone', rects:[[L,T,R,B]...], keys}); nothing to show (a full-screen game, game mode) leaves it with no shape at all.
//   Keyboard: keys:true means a panel that takes the keyboard is open (the Win key's launcher, Win+A...). The window then comes forward with
//   the keyboard, and when the last such panel closes the keyboard goes back to the window that had it (only if this window took it for the
//   panel: a click on the bar, then Escape, gives it back too; typing in the ask box for a while, then a panel, keeps it here).
//   Why shape the window, not resize it: the page lays out exactly as on the desktop (same size, same place), so the bar is pixel for
//   pixel the one on the desktop page, its springs and labels are never clipped by a window edge, and places on the page are places on
//   the screen (bar.set, tray.rects). Why not WS_EX_TRANSPARENT: that would let every click through, the bar's included.
// See-through: WS_EX_NOREDIRECTIONBITMAP (the window has no picture of its own, only the page's) and a transparent page background.
// Without --shell none of this exists: the Alongside edition draws its bar on the desktop as before.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

class BarWindow : Form {
    [DllImport("user32")] static extern int SetWindowRgn(IntPtr h, IntPtr rgn, bool redraw);
    [DllImport("gdi32")] static extern IntPtr CreateRectRgn(int l, int t, int r, int b);
    [DllImport("gdi32")] static extern int CombineRgn(IntPtr dest, IntPtr a, IntPtr b, int mode);
    [DllImport("gdi32")] static extern bool DeleteObject(IntPtr h);
    [DllImport("user32")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
    [DllImport("user32")] static extern bool AttachThreadInput(uint a, uint b, bool on);
    [DllImport("kernel32")] static extern uint GetCurrentThreadId();
    static readonly IntPtr TOPMOST = new IntPtr(-1);
    const uint NOSIZE = 1, NOMOVE = 2, NOACTIVATE = 0x10;

    CoreWebView2Controller view; bool ready, gone; readonly List<string> waiting = new List<string>();
    Rectangle[] zone = new Rectangle[0]; bool keys, away, giveBack; IntPtr lastApp; DateTime activeAt;
    /// A line from the page ('E' + JSON for the engine, 'H' + JSON for the host), as the desktop's own page sends them.
    /// The event arguments come with it: files dropped on the page are in AdditionalObjects, and the page itself cannot see their paths.
    public event Action<string, CoreWebView2WebMessageReceivedEventArgs> Heard;
    /// A link clicked on the page (an answer above the box, Settings): never opened in this window, but where the desktop opens links.
    public event Action<string> Link;
    /// Checks only (tests/shell/BarPoke.cs): the window never takes the keyboard, it only says it would have.
    public bool Quiet = false; public int Raised, GaveBack;

    public BarWindow(Rectangle screen) {
        Text = "Workstation bar"; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual;
        BackColor = Color.Black; Bounds = screen;
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80 /* tool window: out of Alt+Tab and the bar's list */ | 0x8 /* topmost */ | 0x00200000 /* no picture of its own: only the page's, see-through where it is */; return p; } }
    protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); SetWindowRgn(Handle, CreateRectRgn(0, 0, 0, 0), false); /* nothing to click until the page says what it draws */ }
    protected override void OnPaintBackground(PaintEventArgs e) { } /* nothing to paint: the window has no picture of its own */
    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x112) { int c = (int)m.WParam & 0xFFF0; if (c == 0xF020 || c == 0xF060 || c == 0xF030) return; } /* never minimised, maximised or closed with Alt+F4 */
        base.WndProc(ref m);
    }
    protected override void OnActivated(EventArgs e) { base.OnActivated(e); activeAt = DateTime.Now; if (view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }
    protected override void OnResize(EventArgs e) { base.OnResize(e); if (view != null) view.Bounds = ClientRectangle; }

    /// The page: the same environment and the same folders as the desktop's (setup maps them), with a see-through background.
    public async Task Start(CoreWebView2Environment env, string url, Action<CoreWebView2> setup, bool dev) {
        var made = await env.CreateCoreWebView2ControllerAsync(Handle); if (gone) { made.Close(); return; } view = made;
        view.DefaultBackgroundColor = Color.Transparent; view.Bounds = ClientRectangle;
        var w = view.CoreWebView2; var o = w.Settings;
        o.AreDevToolsEnabled = dev; o.IsStatusBarEnabled = false; o.IsZoomControlEnabled = false; o.AreHostObjectsAllowed = false; o.IsPasswordAutosaveEnabled = false; o.IsGeneralAutofillEnabled = false; o.AreBrowserAcceleratorKeysEnabled = false;
        if (setup != null) setup(w);
        w.PermissionRequested += (s, a) => a.State = CoreWebView2PermissionState.Deny;
        var origin = new Uri(url).GetLeftPart(UriPartial.Authority) + "/"; /* only the page itself: anything else goes out as a link */
        w.NavigationStarting += (s, a) => { if (!a.Uri.StartsWith(origin)) { a.Cancel = true; if (Link != null) Link(a.Uri); } };
        w.NewWindowRequested += (s, a) => { a.Handled = true; if (Link != null) Link(a.Uri); };
        w.WebMessageReceived += (s, a) => { if (!a.Source.StartsWith(origin)) return; var m = a.TryGetWebMessageAsString(); if (!string.IsNullOrEmpty(m) && Heard != null) Heard(m, a); };
        w.ProcessFailed += (s, a) => { if (a.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) { ready = false; w.Reload(); } };
        try { await w.CallDevToolsProtocolMethodAsync("Network.enable", "{}"); await w.CallDevToolsProtocolMethodAsync("Network.setCacheDisabled", "{\"cacheDisabled\":true}"); } catch { } /* as the desktop's page: a live update never mixes old and new files */
        w.Navigate(url);
    }
    public CoreWebView2 Web { get { return view != null ? view.CoreWebView2 : null; } }
    public bool Ready { get { return ready; } }
    /// The page said it is ready: what waited for it goes now.
    public void Hello() { ready = true; parked.Clear(); if (view == null) return; foreach (var l in waiting) view.CoreWebView2.PostWebMessageAsJson(l); waiting.Clear(); }
    /// A line for the page, kept until it is ready (at most 400).
    public void Own(string line) { if (view == null || !ready) { if (waiting.Count < 400) waiting.Add(line); return; } try { view.CoreWebView2.PostWebMessageAsJson(line); } catch { } }
    /// A new look, or the page again: the window keeps its place and shape until the new page says what it draws.
    public void Go(string url) { if (view == null) return; ready = false; parked.Clear(); view.CoreWebView2.Navigate(url); }
    public void Place(Rectangle screen) { if (Bounds != screen) Bounds = screen; }
    public void Stop() { gone = true; ready = false; try { if (view != null) view.Close(); } catch { } view = null; }
    /// Made again after the browser behind every page stopped (Workstation.cs Revive).
    public async Task Again(CoreWebView2Environment env, string url, Action<CoreWebView2> setup, bool dev) { try { if (view != null) view.Close(); } catch { } view = null; ready = false; gone = false; await Start(env, url, setup, dev); }

    /// Page pixels to window pixels, and to the screen.
    public double PageScale { get { return DeviceDpi / 96.0 * (view != null ? view.ZoomFactor : 1); } }
    public Point ToScreen(double x, double y) { var s = PageScale; return PointToScreen(new Point((int)Math.Round(x * s), (int)Math.Round(y * s))); }

    /// Game mode (the whole screen is the game's) or anything else that wants the bar out of the way for now.
    public void Away(bool on) { if (away == on) return; away = on; Show_(); }

    /// The page's zone: [[L,T,R,B], ...] in page pixels, and whether a panel wants the keyboard.
    public void Zone(System.Collections.ArrayList rects, bool wantKeys) {
        var s = PageScale; var list = new List<Rectangle>();
        if (rects != null) foreach (var o in rects) {
            var r = o as System.Collections.ArrayList; if (r == null || r.Count != 4) continue;
            double l, t, rr, b; try { l = Convert.ToDouble(r[0]); t = Convert.ToDouble(r[1]); rr = Convert.ToDouble(r[2]); b = Convert.ToDouble(r[3]); } catch { continue; }
            var x = Rectangle.FromLTRB((int)Math.Floor(l * s), (int)Math.Floor(t * s), (int)Math.Ceiling(rr * s), (int)Math.Ceiling(b * s));
            x.Intersect(ClientRectangle); if (x.Width > 0 && x.Height > 0) list.Add(x);
        }
        var now = list.ToArray(); if (!now.SequenceEqual(zone)) { zone = now; Show_(); } /* the same shape again (the page's settling resend): Windows is not asked to redo the window's region */
        if (wantKeys && !keys) { keys = true; TakeKeys(); }
        else if (!wantKeys && keys) { keys = false; GiveBack(); }
    }
    /// What the window is shaped to now, in window pixels (checks).
    public Rectangle[] Shape { get { return zone; } }
    /// Where a panel stood the last time it opened (the page says, {t:'bar.prezone', key, rect}), so the window can take its shape the
    /// moment its shortcut comes (Pregrow), before the page has even drawn it: a frame sooner on screen. The page's next zone replaces it.
    readonly Dictionary<string, Rectangle> prezones = new Dictionary<string, Rectangle>();
    public void Prezone(string key, System.Collections.ArrayList r) {
        if (string.IsNullOrEmpty(key) || r == null || r.Count != 4) return; var s = PageScale;
        try { var x = Rectangle.FromLTRB((int)Math.Floor(Convert.ToDouble(r[0]) * s), (int)Math.Floor(Convert.ToDouble(r[1]) * s), (int)Math.Ceiling(Convert.ToDouble(r[2]) * s), (int)Math.Ceiling(Convert.ToDouble(r[3]) * s)); x.Intersect(ClientRectangle); if (x.Width > 0 && x.Height > 0) prezones[key] = x; } catch { }
    }
    /// Answers what it did, for the timing (bar.trace): "shown" (the panel was drawn and waiting: it is on screen now), "shaped" (the
    /// window took its shape; the page draws it next), or null.
    public string Pregrow(string key) {
        Rectangle r; bool ready = parked.TryGetValue(key, out r);
        if (away || !ready && !prezones.TryGetValue(key, out r)) return null;
        if (!ready && parked.Values.Any(p => p.IntersectsWith(r))) return null; /* another panel is parked there (the calendar where quick settings waits): its page sends that away first, then shapes the window */
        if (!zone.Any(z => z.Contains(r))) { zone = zone.Concat(new[] { r }).ToArray(); Show_(); }
        if (ready) parked.Remove(key); /* shown once: the page parks it again when it is put away */
        return ready ? "shown" : "shaped";
    }
    /// A panel the page keeps drawn in its place while it is closed, out of sight: the window's shape leaves it out (the page leaves it out
    /// of its zone, and never lets anything else of the zone overlap it), so the moment its shortcut comes (Pregrow) the window only has to
    /// take it into its shape and it is on the screen, drawn already: no waiting for the page to draw a frame. {t:'bar.park', key, rect}
    /// (page pixels) parks it; rect null: it is no longer drawn there (something else needs that place, or it opened).
    readonly Dictionary<string, Rectangle> parked = new Dictionary<string, Rectangle>();
    public void Park(string key, System.Collections.ArrayList r) {
        if (string.IsNullOrEmpty(key)) return; if (r == null || r.Count != 4) { parked.Remove(key); return; } var s = PageScale;
        try { var x = Rectangle.FromLTRB((int)Math.Ceiling(Convert.ToDouble(r[0]) * s), (int)Math.Ceiling(Convert.ToDouble(r[1]) * s), (int)Math.Floor(Convert.ToDouble(r[2]) * s), (int)Math.Floor(Convert.ToDouble(r[3]) * s)); x.Intersect(ClientRectangle); if (x.Width > 0 && x.Height > 0) parked[key] = x; else parked.Remove(key); } catch { parked.Remove(key); }
    }
    public Rectangle? Parked(string key) { Rectangle r; return parked.TryGetValue(key, out r) ? r : (Rectangle?)null; }
    public bool Keys { get { return keys; } }

    /// The window's shape: the zone, or nothing at all (a full-screen game, game mode, a page not ready yet). The window itself stays shown
    /// (a hidden window's page would stop drawing and could not answer the Win key at once); with no shape it draws and catches nothing.
    void Show_() {
        if (!IsHandleCreated) return;
        IntPtr all = CreateRectRgn(0, 0, 0, 0);
        if (!away) foreach (var r in zone) { var one = CreateRectRgn(r.Left, r.Top, r.Right, r.Bottom); CombineRgn(all, all, one, 2 /* RGN_OR */); DeleteObject(one); }
        SetWindowRgn(Handle, all, true); /* Windows owns the region now */
        if (!Visible) Visible = true; /* shown without taking the keyboard (ShowWithoutActivation) */
        SetWindowPos(Handle, TOPMOST, 0, 0, 0, 0, NOMOVE | NOSIZE | NOACTIVATE);
    }
    /// Nothing to see or click now (checks).
    public bool Empty { get { return away || zone.Length == 0; } }
    /// In front of every other window again (another always-on-top window may have come over it), without taking the keyboard.
    public void Front() { if (IsHandleCreated && Visible) SetWindowPos(Handle, TOPMOST, 0, 0, 0, 0, NOMOVE | NOSIZE | NOACTIVATE); }

    /// Another window got the keyboard (the desktop's foreground hook): remembered, so a panel can give it back.
    public void Foreground(IntPtr h) { if (h == IntPtr.Zero) return; if (IsHandleCreated && h == Handle) activeAt = DateTime.Now; else lastApp = h; }

    /// A panel that takes the keyboard opened: this window comes forward with it, unless it has it already.
    void TakeKeys() {
        var fg = GetForegroundWindow();
        if (IsHandleCreated && fg == Handle) { giveBack = (DateTime.Now - activeAt).TotalMilliseconds < 1500; /* just clicked: Escape gives the keyboard back */ return; }
        if (fg != IntPtr.Zero) lastApp = fg; giveBack = true; Raise();
    }
    /// Brings this window forward with the keyboard, even while another program has it (the Win key belongs to nobody).
    public void Raise() {
        Raised++; if (Quiet || !IsHandleCreated) return;
        if (!Visible) Visible = true;
        uint me = GetCurrentThreadId(), other = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero); var tie = other != 0 && other != me && AttachThreadInput(me, other, true);
        try { SetWindowPos(Handle, TOPMOST, 0, 0, 0, 0, NOMOVE | NOSIZE); SetForegroundWindow(Handle); } finally { if (tie) AttachThreadInput(me, other, false); }
        if (view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic);
    }
    /// The bar was just hidden (its drop-down key, bar3d.js): the click on the key gave this window the keyboard, and now nothing of it shows,
    /// so the keyboard goes back to the app you were in.
    public void Back() {
        giveBack = false;
        if (!IsHandleCreated || GetForegroundWindow() != Handle || lastApp == IntPtr.Zero || lastApp == Handle || !IsWindow(lastApp) || !IsWindowVisible(lastApp) || IsIconic(lastApp)) return;
        GaveBack++; if (!Quiet) SetForegroundWindow(lastApp);
    }
    /// The last such panel closed: the keyboard goes back where it was, if this window took it for the panel and still has it.
    void GiveBack() {
        var back = giveBack; giveBack = false;
        if (!back || !IsHandleCreated || GetForegroundWindow() != Handle || lastApp == IntPtr.Zero || lastApp == Handle || !IsWindow(lastApp) || !IsWindowVisible(lastApp) || IsIconic(lastApp)) return;
        GaveBack++; if (!Quiet) SetForegroundWindow(lastApp);
    }
}
