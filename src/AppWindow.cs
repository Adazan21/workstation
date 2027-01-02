// The whole-desktop edition's app windows: Files (and Settings, Calculator, Clock... as they come) as normal windows of their own, as
// Explorer's file windows were. The desktop (Workstation.cs) is the bottom window there, so an app drawn on it would open out of sight under
// the apps you have open; one of these opens in front, has a key on the 3D bar (the shell core lists it like any app's window), is in Alt+Tab,
// can be minimised, maximised, resized, snapped (Win+arrows, or dragged to an edge) and closed, and several can be open at once.
//   The page: app/looks/shared/app.html?app=<name> (apppage.js), the same folders and browser as the desktop's page, showing only that app.
//   It talks to the host as the desktop's page does ('E' + JSON for the engine, 'H' + JSON for the host); Workstation.cs answers its shell
//   core requests to it alone, and passes it the news it asked for (see Wants). appwin.js says how a page opens one, and how to add an app.
//   The frame: Windows' own, minus its title bar. The window keeps every normal style (so Windows treats it as any app: snapping, Win+arrows,
//   maximise to the work area, Alt+F4, the system menu, Win11's rounded corners and shadow) but its title bar is drawn here, in the desktop's
//   dark glass colours: the app's icon and title, then minimise, maximise and close. The left, right and bottom resize borders are Windows'
//   own (invisible, as on every Windows 11 window); the top one is the title bar's top few pixels. Dragging, double-click to maximise,
//   right-click for the system menu and dragging to a screen edge to snap are Windows' own too: the title bar answers "this is a caption".
//   Why not draw the title bar in the page: then Windows would need the page to say where it can be dragged, and the page is another process.
// Without --shell none of this exists: the Alongside edition has Explorer's own windows.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

class AppWindow : Form {
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] struct NCCALC { public RECT r0, r1, r2; public IntPtr pos; }
    [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
    [DllImport("user32")] static extern bool AttachThreadInput(uint a, uint b, bool on);
    [DllImport("kernel32")] static extern uint GetCurrentThreadId();
    [DllImport("user32")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32")] static extern int GetSystemMetricsForDpi(int i, uint dpi);
    [DllImport("user32")] static extern bool DestroyIcon(IntPtr h);
    [DllImport("dwmapi")] static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int v, int size);
    [StructLayout(LayoutKind.Sequential)] struct MARGINS { public int L, R, T, B; }
    [DllImport("dwmapi")] static extern int DwmExtendFrameIntoClientArea(IntPtr h, ref MARGINS m);
    [StructLayout(LayoutKind.Sequential)] struct BLURBEHIND { public int Flags; public bool Enable; public IntPtr Region; public bool Maximized; }
    [DllImport("dwmapi")] static extern int DwmEnableBlurBehindWindow(IntPtr h, ref BLURBEHIND b);
    [DllImport("gdi32")] static extern IntPtr CreateRectRgn(int l, int t, int r, int b);
    [DllImport("gdi32")] static extern bool DeleteObject(IntPtr o);
    [DllImport("gdi32")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
    [DllImport("gdi32")] static extern bool BitBlt(IntPtr dc, int x, int y, int w, int h, IntPtr src, int sx, int sy, int rop);
    [DllImport("gdi32")] static extern IntPtr GetStockObject(int i);
    [DllImport("user32")] static extern int FillRect(IntPtr dc, ref RECT r, IntPtr brush);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool SetProp(IntPtr h, string name, IntPtr v);
    /// Small tools with a size of their own (Calculator, Clock, a snip's picture) keep it when they open; Files, Settings and the rest open
    /// full screen like any app (the shell core's "Open apps full screen").
    public static bool KeepsSize(string app) { return app == "calc" || app == "clock" || app == "snip"; }

    /// Every app window open now, by its handle: the shell link (Shell.cs) asks which are ours, for their icon and name on the bar.
    static readonly Dictionary<IntPtr, AppWindow> open = new Dictionary<IntPtr, AppWindow>();
    /// [name, icon] for one of these windows ("Files", a data: picture or null), or null if the handle is not one of them. Any thread.
    public static string[] Own(IntPtr h) { lock (open) { AppWindow w; return open.TryGetValue(h, out w) ? new[] { w.AppName, w.IconData } : null; } }
    public static bool Mine(IntPtr h) { lock (open) return open.ContainsKey(h); }

    public readonly string App; public readonly int Number; public readonly string AppName;
    /// What the page opens first (sent when it says it is ready), and the news it asked to hear besides the usual (Wants).
    public Dictionary<string, object> Args; readonly HashSet<string> hears = new HashSet<string> { "engine", "prefs.sync", "shell", "shell.ev", "power" };
    public string IconData { get; private set; } public string Title { get; private set; }
    CoreWebView2Controller view; bool ready, gone; readonly List<string> waiting = new List<string>(); Bitmap pic; IntPtr iconHandle;
    int hover = -1, pressed = -1; /* the title bar's buttons: 0 minimise, 1 maximise, 2 close */
    /// A line from the page ('E' or 'H' + JSON) and what came with it (files dropped on the page).
    public event Action<AppWindow, string, CoreWebView2WebMessageReceivedEventArgs> Heard;
    /// A link clicked on the page: never opened here, but where the desktop opens links.
    public event Action<string> Link;
    /// Its place or size changed (moved, resized, maximised, restored), to be remembered for the next window of this app.
    public event Action<AppWindow> Moved;
    /// Checks only (tests/shell/AppWinPoke.cs): never takes the keyboard, never shows on the taskbar, and the buttons only say what they would do.
    public readonly bool Quiet; public int Raised; public string Did = "";

    // the title bar, in page pixels at 100% (scaled by the screen's DPI): its height, each button's width, the top resize edge
    const int CAP = 40, BTN = 46, EDGE = 6;
    public static readonly Color Back = Color.FromArgb(10, 14, 22); /* the page's own background (apppage.js): the title bar is one with it */
    /// True glass (Files): the window's back is Windows 11's own Acrylic, the desktop and the windows behind it blurred, drawn by DWM (so it
    /// needs no Explorer). The frame reaches over the whole window, the page is see-through (its background fully clear) and the title bar
    /// is a thin tint of the page's dark on it, the same tint the page's top has (fileswin.css body.glass .fw-alone), so the two stay one
    /// surface. Not in front, Windows may show Acrylic's plain colour instead of the blur: the tint is stronger then, so it never looks broken.
    /// Every app of the whole-desktop edition is glass now (glassart.js: each its own motif inside), Files first.
    public static bool Glassy(string app) { return app == "files" || app == "settings" || app == "calc" || app == "clock" || app == "stickies" || app == "recorder" || app == "camera" || app == "photos" || app == "music" || app == "video"; }
    public static readonly Color GlassTint = Color.FromArgb(1, 10, 14, 22), GlassTintOff = Color.FromArgb(1, 10, 14, 22);
    /// Whether this window is glass: its app is (Glassy) and Windows took the system backdrop (Windows 11 22H2 and later; older: as before).
    public bool Glass { get; private set; }
    /// The page's background as given to the browser (checks: fully clear when Glass).
    public Color PageBack { get { return view != null ? view.DefaultBackgroundColor : Color.Empty; } }
    static readonly Color Ink = Color.FromArgb(238, 241, 247), Soft = Color.FromArgb(135, 144, 163), Red = Color.FromArgb(196, 43, 28);

    public AppWindow(string app, int number, string name, Rectangle place, Size min, bool quiet = false) {
        App = app; Number = number; AppName = string.IsNullOrEmpty(name) ? app : name; Quiet = quiet; Title = AppName;
        Text = AppName; FormBorderStyle = FormBorderStyle.Sizable; StartPosition = FormStartPosition.Manual; Bounds = place; BackColor = Back;
        MinimumSize = min; ShowInTaskbar = !quiet; /* a check's window is owned by a hidden one: no taskbar button, out of Alt+Tab */ DoubleBuffered = true; KeyPreview = false;
        Font = new Font("Segoe UI", 9f);
    }
    protected override bool ShowWithoutActivation { get { return Quiet; } }
    /// Its extended styles: an app window for the taskbar and Alt+Tab (the shell core lists it by Explorer's rules), never a tool window.
    public static int ExStyle(int ex, bool quiet) { ex &= ~0x80; return quiet ? ex : ex | 0x40000 /* WS_EX_APPWINDOW */; }
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle = ExStyle(p.ExStyle, Quiet); if (Glass) p.Style &= ~0x80000; return p; } }
    /// Glass: no WS_SYSMENU. With the frame reaching over the whole window DWM draws Windows' own minimise, maximise and close behind the
    /// title bar (showing through its tint, doubled with ours); a window without a system menu style has none. The system menu itself is
    /// still there, shown by us where Windows would (a right-click on the title bar, Alt+Space: SysMenu); Alt+F4, snapping, Win+arrows and
    /// maximising to the work area need only the caption and the resize frame, which it keeps.
    [DllImport("user32")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32")] static extern int SetWindowLong(IntPtr h, int i, int v);
    [DllImport("user32")] static extern int TrackPopupMenuEx(IntPtr m, uint flags, int x, int y, IntPtr h, IntPtr tpm);
    [DllImport("user32")] static extern bool PostMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
    [DllImport("user32")] static extern IntPtr CreatePopupMenu();
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool AppendMenu(IntPtr m, uint flags, IntPtr id, string text);
    [DllImport("user32")] static extern bool DestroyMenu(IntPtr m);
    /// The system menu (restore, move, size, minimise, maximise, close), at a screen point; true if it was shown. Windows keeps no system menu
    /// for a window without the style (GetSystemMenu gives none), so it is made here with Windows' own commands, which Windows then carries out.
    public bool SysMenu(Point at) {
        var m = CreatePopupMenu(); if (m == IntPtr.Zero) return false; bool max = WindowState == FormWindowState.Maximized;
        Action<uint, string, bool> item = (id, text, on) => AppendMenu(m, on ? 0u : 3u /* MF_GRAYED|MF_DISABLED */, (IntPtr)id, text);
        item(0xF120 /* SC_RESTORE */, "&Restore", max); item(0xF010 /* SC_MOVE */, "&Move", !max); item(0xF000 /* SC_SIZE */, "&Size", !max);
        item(0xF020 /* SC_MINIMIZE */, "Mi&nimize", true); item(0xF030 /* SC_MAXIMIZE */, "Ma&ximize", !max);
        AppendMenu(m, 0x800 /* MF_SEPARATOR */, IntPtr.Zero, null); item(0xF060 /* SC_CLOSE */, "&Close\tAlt+F4", true);
        MenuShown++; int cmd;
        try { cmd = TrackPopupMenuEx(m, 0x0100 /* TPM_RETURNCMD */ | 0x0002 /* TPM_RIGHTBUTTON */, at.X, at.Y, Handle, IntPtr.Zero); } finally { DestroyMenu(m); }
        if (cmd != 0) PostMessage(Handle, 0x112 /* WM_SYSCOMMAND */, (IntPtr)cmd, IntPtr.Zero); return true;
    }
    /// Checks only: how many times the system menu was shown by SysMenu.
    public int MenuShown;
    protected override void OnHandleCreated(EventArgs e) {
        base.OnHandleCreated(e); lock (open) open[Handle] = this; /* before it is shown: the core lists it the moment it shows, and the bar asks */
        int on = 1; DwmSetWindowAttribute(Handle, 20, ref on, 4); /* dark mode: its system menu and border */
        int edge = 0x00332B24; DwmSetWindowAttribute(Handle, 34, ref edge, 4); /* a quiet border, the desktop's line colour (#242b33) */
        if (Glassy(App)) {
            int none = 1 /* DWMSBT_NONE: no Acrylic or Mica, whose frost and tint read as white: clear glass */; Glass = DwmSetWindowAttribute(Handle, 38 /* DWMWA_SYSTEMBACKDROP_TYPE */, ref none, 4) == 0;
            if (Glass) { var all = new MARGINS { L = -1, R = -1, T = -1, B = -1 }; Glass = DwmExtendFrameIntoClientArea(Handle, ref all) == 0; }
            if (Glass) { var rgn = CreateRectRgn(0, 0, -1, -1); var bb = new BLURBEHIND { Flags = 3 /* ENABLE | BLURREGION */, Enable = true, Region = rgn }; DwmEnableBlurBehindWindow(Handle, ref bb); DeleteObject(rgn); } /* an empty blur region: per-pixel see-through with no blur at all, so what is behind shows through clear */
            if (Glass) SetWindowLong(Handle, -16 /* GWL_STYLE */, GetWindowLong(Handle, -16) & ~0x80000 /* WS_SYSMENU: see CreateParams */); /* FRAMECHANGED below */
            if (Glass) { DoubleBuffered = false; SetStyle(ControlStyles.OptimizedDoubleBuffer, false); SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint, true); } /* the title bar goes to the screen in one piece with its own see-through pixels (OnPaint), never through WinForms' buffer, which loses them */
        }
        if (KeepsSize(App)) SetProp(Handle, "Workstation.KeepSize", (IntPtr)1); /* the shell core opens new app windows full screen (src/shell/Fill.cs), but not these */
        SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x27 /* NOSIZE NOMOVE NOZORDER FRAMECHANGED: the title bar goes now */);
    }
    protected override void OnHandleDestroyed(EventArgs e) { lock (open) open.Remove(Handle); base.OnHandleDestroyed(e); }

    // ---- the frame
    int Px(double v) { return (int)Math.Round(v * DeviceDpi / 96.0); }
    public int CaptionHeight { get { return Px(CAP); } }
    /// The invisible resize border Windows keeps round a window (and pushes off the screen when it is maximised).
    int Frame { get { var d = (uint)DeviceDpi; return GetSystemMetricsForDpi(33 /* SM_CYSIZEFRAME */, d) + GetSystemMetricsForDpi(92 /* SM_CXPADDEDBORDER */, d); } }
    /// Where the client area starts at the top: the window's own top (no title bar of Windows'), or below the part a maximised window has
    /// off the screen. Left, right and bottom stay as Windows makes them.
    public static int ClientTop(int windowTop, bool maximised, int frame) { return windowTop + (maximised ? frame : 0); }
    /// What the mouse is over, from the title bar's own point of view (Windows asks with WM_NCHITTEST; base: what Windows itself answered).
    public static int Hit(int baseHit, int x, int y, int width, bool maximised, int cap, int btn, int edge, int corner) {
        if (baseHit != 1 /* HTCLIENT */) return baseHit; /* Windows' own resize borders */
        if (!maximised && y < edge) return x < corner ? 13 /* HTTOPLEFT */ : x >= width - corner ? 14 /* HTTOPRIGHT */ : 12 /* HTTOP */;
        if (y < cap) return x >= width - 3 * btn ? 1 /* a button: ours to press */ : 2 /* HTCAPTION: drag, double-click, system menu, snap */;
        return 1;
    }
    int Button(Point p) { int w = ClientSize.Width, b = Px(BTN); if (p.Y < 0 || p.Y >= CaptionHeight || p.X < w - 3 * b || p.X >= w) return -1; return (p.X - (w - 3 * b)) / b; }
    Rectangle ButtonRect(int i) { int w = ClientSize.Width, b = Px(BTN); return new Rectangle(w - (3 - i) * b, 0, b, CaptionHeight); }

    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x83 /* WM_NCCALCSIZE */ && m.WParam != IntPtr.Zero) {
            var p = (NCCALC)Marshal.PtrToStructure(m.LParam, typeof(NCCALC)); var top = p.r0.T;
            base.WndProc(ref m);
            p = (NCCALC)Marshal.PtrToStructure(m.LParam, typeof(NCCALC)); p.r0.T = ClientTop(top, IsZoomed(Handle), Frame);
            Marshal.StructureToPtr(p, m.LParam, false); m.Result = IntPtr.Zero; return;
        }
        if (Glass && m.Msg == 0xA5 /* WM_NCRBUTTONUP */ && m.WParam.ToInt64() == 2 /* HTCAPTION */) { long l = m.LParam.ToInt64(); SysMenu(new Point((short)(l & 0xFFFF), (short)((l >> 16) & 0xFFFF))); m.Result = IntPtr.Zero; return; }
        if (Glass && m.Msg == 0x112 /* WM_SYSCOMMAND */ && (m.WParam.ToInt64() & 0xFFF0) == 0xF100 /* SC_KEYMENU */ && m.LParam.ToInt64() == ' ') { SysMenu(PointToScreen(new Point(Px(8), CaptionHeight))); m.Result = IntPtr.Zero; return; } /* Alt+Space */
        if (Glass && m.Msg == 0x112 /* WM_SYSCOMMAND */ && (m.WParam.ToInt64() & 0xFFF0) == 0xF060 /* SC_CLOSE: the bar's close, the menu's */) { Close(); m.Result = IntPtr.Zero; return; }
        if (Glass && m.Msg == 0x104 /* WM_SYSKEYDOWN */ && m.WParam.ToInt64() == 0x73 /* F4, with Alt */) { Close(); m.Result = IntPtr.Zero; return; }
        if (m.Msg == 0x84 /* WM_NCHITTEST */) {
            base.WndProc(ref m); long l = m.LParam.ToInt64(); var pt = PointToClient(new Point((short)(l & 0xFFFF), (short)((l >> 16) & 0xFFFF)));
            m.Result = (IntPtr)Hit((int)m.Result.ToInt64(), pt.X, pt.Y, ClientSize.Width, IsZoomed(Handle), CaptionHeight, Px(BTN), Px(EDGE), Px(16)); return;
        }
        base.WndProc(ref m);
    }

    /// Glass: whatever the page does not cover yet (while it starts, or a resize it has not caught up with) is left clear, so the Acrylic
    /// shows there too (GDI's black is "nothing" to DWM on a frame that reaches over the whole window).
    protected override void OnPaintBackground(PaintEventArgs e) {
        if (!Glass) { base.OnPaintBackground(e); return; }
        var c = e.ClipRectangle; if (c.Bottom <= CaptionHeight) return; /* the title bar is drawn whole by OnPaint */
        var r = new RECT { L = c.Left, T = Math.Max(c.Top, CaptionHeight), R = c.Right, B = c.Bottom }; var dc = e.Graphics.GetHdc();
        try { FillRect(dc, ref r, GetStockObject(4 /* BLACK_BRUSH */)); } finally { e.Graphics.ReleaseHdc(dc); }
    }
    [DllImport("user32")] static extern IntPtr GetDCEx(IntPtr h, IntPtr clip, uint flags);
    [DllImport("user32")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    /// Glass: the window's own pixels under the page made clear again (GDI's black), all of them, the page's part too. The page is drawn over
    /// them by the browser and is see-through, so whatever they held shows through it; painting (OnPaintBackground) never reaches under the
    /// page (the browser's child window is clipped out), and when the window changes size Windows keeps what was on the screen where it was:
    /// maximised, the light edges and buttons of the window as it was before stayed there, a line across the screen (seen in Windows Sandbox).
    /// Cleared after every change of size, at once and once more when it has settled. Cheap: one fill, no page repaint.
    public int Cleared;
    void ClearUnderPage() {
        if (!Glass || !IsHandleCreated) return; int w = ClientSize.Width, h = ClientSize.Height, cap = CaptionHeight; if (w <= 0 || h <= cap) return;
        var dc = GetDCEx(Handle, IntPtr.Zero, 0x2 /* DCX_CACHE, and no DCX_CLIPCHILDREN: the page's part too */); if (dc == IntPtr.Zero) return;
        try { var r = new RECT { L = 0, T = cap, R = w, B = h }; FillRect(dc, ref r, GetStockObject(4 /* BLACK_BRUSH */)); Cleared++; } finally { ReleaseDC(Handle, dc); }
    }
    bool clearSoon;
    void ClearAfterResize() {
        if (!Glass || !IsHandleCreated) return; ClearUnderPage(); if (clearSoon) return; clearSoon = true;
        BeginInvoke((Action)(() => { clearSoon = false; ClearUnderPage(); }));
    }
    protected override void OnPaint(PaintEventArgs e) {
        if (!Glass) { DrawCaption(e.Graphics, false); return; }
        int w = ClientSize.Width, cap = CaptionHeight; if (w <= 0 || cap <= 0) return;
        /* drawn with its see-through pixels into a picture of its own (GDI+ keeps them, premultiplied), then put on the window in one copy */
        using (var bmp = new Bitmap(w, cap, System.Drawing.Imaging.PixelFormat.Format32bppPArgb)) {
            using (var g = Graphics.FromImage(bmp)) DrawCaption(g, true);
            IntPtr hb = bmp.GetHbitmap(Color.FromArgb(0)), mem = CreateCompatibleDC(IntPtr.Zero), was = SelectObject(mem, hb), dc = e.Graphics.GetHdc();
            try { BitBlt(dc, 0, 0, w, cap, mem, 0, 0, 0x00CC0020 /* SRCCOPY */); }
            finally { e.Graphics.ReleaseHdc(dc); SelectObject(mem, was); DeleteDC(mem); DeleteObject(hb); }
        }
    }
    void DrawCaption(Graphics g, bool glass) {
        int cap = CaptionHeight, w = ClientSize.Width; var active = Form.ActiveForm == this || Quiet;
        if (glass) { g.CompositingMode = CompositingMode.SourceCopy; using (var b = new SolidBrush(active ? GlassTint : GlassTintOff)) g.FillRectangle(b, 0, 0, w, cap); g.CompositingMode = CompositingMode.SourceOver; }
        else using (var b = new SolidBrush(Back)) g.FillRectangle(b, 0, 0, w, cap);
        g.SmoothingMode = SmoothingMode.AntiAlias; g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        int ic = Px(18), x = Px(14);
        if (pic != null) g.DrawImage(pic, new Rectangle(x, (cap - ic) / 2, ic, ic));
        var room = new Rectangle(x + ic + Px(10), 0, Math.Max(0, w - 3 * Px(BTN) - (x + ic + Px(10)) - Px(8)), cap);
        using (var f = new Font("Segoe UI", 9.5f)) {
            if (!glass) TextRenderer.DrawText(g, Title ?? AppName, f, room, active ? Ink : Soft, Back, TextFormatFlags.VerticalCenter | TextFormatFlags.Left | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine);
            else using (var ink = new SolidBrush(active ? Ink : Soft)) using (var sf = new StringFormat(StringFormatFlags.NoWrap) { LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter, HotkeyPrefix = System.Drawing.Text.HotkeyPrefix.None }) {
                g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit; /* GDI's text (and ClearType) has no see-through pixels: GDI+'s greyscale smoothing does */
                g.DrawString(Title ?? AppName, f, ink, room, sf);
            }
        }
        for (int i = 0; i < 3; i++) {
            var r = ButtonRect(i); bool over = hover == i, down = pressed == i && over;
            if (over || down) using (var b = new SolidBrush(i == 2 ? (down ? Color.FromArgb(160, 36, 24) : Red) : Color.FromArgb(down ? 38 : 28, 255, 255, 255))) g.FillRectangle(b, r);
            var ink = i == 2 && over ? Color.White : active ? Ink : Soft; float s = Px(10), cx = r.X + r.Width / 2f, cy = r.Y + r.Height / 2f, pw = Math.Max(1f, DeviceDpi / 96f);
            using (var p = new Pen(ink, pw)) {
                if (i == 0) g.DrawLine(p, cx - s / 2, cy, cx + s / 2, cy);
                else if (i == 1 && WindowState == FormWindowState.Maximized) { float q = s * .8f, o = s * .2f; g.DrawRectangle(p, cx - s / 2, cy - s / 2 + o, q, q); g.DrawLines(p, new[] { new PointF(cx - s / 2 + o, cy - s / 2 + o), new PointF(cx - s / 2 + o, cy - s / 2), new PointF(cx + s / 2, cy - s / 2), new PointF(cx + s / 2, cy + s / 2 - o), new PointF(cx + s / 2 - o, cy + s / 2 - o) }); }
                else if (i == 1) g.DrawRectangle(p, cx - s / 2, cy - s / 2, s, s);
                else { g.DrawLine(p, cx - s / 2, cy - s / 2, cx + s / 2, cy + s / 2); g.DrawLine(p, cx + s / 2, cy - s / 2, cx - s / 2, cy + s / 2); }
            }
        }
    }
    protected override void OnMouseMove(MouseEventArgs e) { base.OnMouseMove(e); var h = Button(e.Location); if (h != hover) { hover = h; Invalidate(new Rectangle(0, 0, ClientSize.Width, CaptionHeight)); } }
    protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); if (hover >= 0) { hover = -1; Invalidate(new Rectangle(0, 0, ClientSize.Width, CaptionHeight)); } }
    protected override void OnMouseDown(MouseEventArgs e) { base.OnMouseDown(e); if (e.Button != MouseButtons.Left) return; pressed = Button(e.Location); hover = pressed; Invalidate(new Rectangle(0, 0, ClientSize.Width, CaptionHeight)); }
    protected override void OnMouseUp(MouseEventArgs e) {
        base.OnMouseUp(e); var was = pressed; pressed = -1; Invalidate(new Rectangle(0, 0, ClientSize.Width, CaptionHeight));
        if (e.Button != MouseButtons.Left || was < 0 || Button(e.Location) != was) return;
        if (was == 0) Minimise(); else if (was == 1) Maximise(WindowState != FormWindowState.Maximized); else Close();
    }

    FormWindowState lastState = FormWindowState.Normal;
    protected override void OnResize(EventArgs e) {
        base.OnResize(e); Lay(); Invalidate(new Rectangle(0, 0, ClientSize.Width, CaptionHeight)); ClearAfterResize();
        if (WindowState != lastState) { lastState = WindowState; Own("{\"t\":\"app.state\",\"max\":" + (WindowState == FormWindowState.Maximized ? "true" : "false") + "}"); if (WindowState != FormWindowState.Minimized && Moved != null) Moved(this); }
    }
    protected override void OnResizeEnd(EventArgs e) { base.OnResizeEnd(e); ClearAfterResize(); if (Moved != null) Moved(this); }
    protected override void OnShown(EventArgs e) { base.OnShown(e); ClearAfterResize(); }
    protected override void OnDpiChanged(DpiChangedEventArgs e) { base.OnDpiChanged(e); Lay(); Invalidate(); ClearAfterResize(); }
    protected override void OnActivated(EventArgs e) { base.OnActivated(e); Invalidate(new Rectangle(0, 0, ClientSize.Width, CaptionHeight)); if (view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); Own("{\"t\":\"app.state\",\"active\":true}"); }
    protected override void OnDeactivate(EventArgs e) { base.OnDeactivate(e); Invalidate(new Rectangle(0, 0, ClientSize.Width, CaptionHeight)); Own("{\"t\":\"app.state\",\"active\":false}"); }
    protected override void OnFormClosing(FormClosingEventArgs e) { base.OnFormClosing(e); if (!e.Cancel && Moved != null) Moved(this); }
    protected override void OnFormClosed(FormClosedEventArgs e) { Stop(); base.OnFormClosed(e); if (iconHandle != IntPtr.Zero) DestroyIcon(iconHandle); }
    /// The page fills the window under the title bar.
    public Rectangle PageArea { get { var c = ClientRectangle; return new Rectangle(0, CaptionHeight, c.Width, Math.Max(0, c.Height - CaptionHeight)); } }
    void Lay() { if (view != null) view.Bounds = PageArea; }

    // ---- what the window does when asked (its own buttons, the page, the bar's key through the shell core)
    public void Minimise() { Did = "min"; if (!Quiet) WindowState = FormWindowState.Minimized; }
    public void Maximise(bool on) { Did = on ? "max" : "restore"; if (!Quiet) WindowState = on ? FormWindowState.Maximized : FormWindowState.Normal; }
    /// To the front with the keyboard (opened just now, or opened again for the same request), even while another program has it.
    public void Front() {
        Raised++; if (Quiet || !IsHandleCreated) return;
        if (WindowState == FormWindowState.Minimized) WindowState = lastState == FormWindowState.Maximized ? FormWindowState.Maximized : FormWindowState.Normal;
        if (!Visible) Show();
        uint me = GetCurrentThreadId(), other = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero); var tie = other != 0 && other != me && AttachThreadInput(me, other, true);
        try { BringWindowToTop(Handle); SetForegroundWindow(Handle); } finally { if (tie) AttachThreadInput(me, other, false); }
        Activate(); if (view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic);
    }
    /// Its title (the page says what it shows: "Downloads - Files"): the window's text, so Alt+Tab and the bar's key say it too.
    public void SetTitle(string t) { t = (t ?? "").Trim(); if (t.Length == 0) t = AppName; if (t.Length > 200) t = t.Substring(0, 200); if (t == Title) return; Title = t; Text = t; Invalidate(new Rectangle(0, 0, ClientSize.Width, CaptionHeight)); }
    /// Its icon, a PNG the page drew (data:image/png;base64,...): on the title bar, in Alt+Tab, and on the bar's key.
    public bool SetIcon(string data) {
        if (string.IsNullOrEmpty(data) || !data.StartsWith("data:image/png;base64,") || data.Length > 400000) return false;
        try {
            Bitmap b; using (var s = new MemoryStream(Convert.FromBase64String(data.Substring(22)))) using (var x = new Bitmap(s)) b = new Bitmap(x);
            var old = pic; pic = b; if (old != null) old.Dispose(); IconData = data;
            using (var small = new Bitmap(b, Px(32), Px(32))) { var h = small.GetHicon(); var was = iconHandle; Icon = Icon.FromHandle(h); iconHandle = h; if (was != IntPtr.Zero) DestroyIcon(was); }
            Invalidate(new Rectangle(0, 0, ClientSize.Width, CaptionHeight)); return true;
        } catch { return false; }
    }
    /// The page's own requests about its window; true if it was one. app.title {text}, app.icon {png}, app.close, app.min, app.max {on},
    /// app.size {w, h} (the page's new size in page pixels: Calculator's modes; never while maximised).
    public bool Does(Dictionary<string, object> q) {
        object t; if (!q.TryGetValue("t", out t)) return false;
        switch (t as string) {
            case "app.title": { object v; SetTitle(q.TryGetValue("text", out v) ? v as string : null); return true; }
            case "app.icon": { object v; SetIcon(q.TryGetValue("png", out v) ? v as string : null); return true; }
            case "app.close": Close(); return true;
            case "app.min": Minimise(); return true;
            case "app.max": { object v; Maximise(q.TryGetValue("on", out v) && v is bool ? (bool)v : WindowState != FormWindowState.Maximized); return true; }
            case "app.size": {
                object a, b; int w, h; try { w = q.TryGetValue("w", out a) ? Convert.ToInt32(a) : 0; h = q.TryGetValue("h", out b) ? Convert.ToInt32(b) : 0; } catch { return true; }
                if (w < 100 || h < 80 || w > 4000 || h > 3000 || WindowState != FormWindowState.Normal) return true;
                var room = Screen.FromHandle(Handle).WorkingArea; int dw = Width - ClientSize.Width, dh = Height - ClientSize.Height;
                Size = new Size(Math.Min(room.Width, Px(w) + dw), Math.Min(room.Height, Px(h) + CaptionHeight + dh)); Did = "size"; return true;
            }
        }
        return false;
    }
    /// The news this page wants besides the usual: the types it named when it said it was ready (an app that shows the engine's lists, say).
    public void Hear(System.Collections.IEnumerable types) { if (types == null) return; foreach (var o in types) { var s = o as string; if (!string.IsNullOrEmpty(s) && s.Length < 40 && s != "shell.re" && s != "toast") hears.Add(s); } }
    /// Whether a line every page hears is for this one too: by its type (lines start {"t":"<type>"). Answers meant for another page never are.
    public bool Wants(string line) {
        if (line == null || !line.StartsWith("{\"t\":\"")) return false; int e = line.IndexOf('"', 6); return e > 6 && hears.Contains(line.Substring(6, e - 6));
    }

    // ---- the page
    public async Task Start(CoreWebView2Environment env, string url, Action<CoreWebView2> setup, bool dev) {
        var made = await env.CreateCoreWebView2ControllerAsync(Handle); if (gone) { made.Close(); return; } view = made;
        view.DefaultBackgroundColor = Glass ? Color.Transparent : Back; view.Bounds = PageArea; /* glass: the page is see-through to the Acrylic */
        var w = view.CoreWebView2; var o = w.Settings;
        o.AreDevToolsEnabled = dev; o.IsStatusBarEnabled = false; o.IsZoomControlEnabled = false; o.AreHostObjectsAllowed = false; o.IsPasswordAutosaveEnabled = false; o.IsGeneralAutofillEnabled = false; o.AreBrowserAcceleratorKeysEnabled = false;
        if (setup != null) setup(w);
        var origin = new Uri(url).GetLeftPart(UriPartial.Authority) + "/";
        w.PermissionRequested += (s, a) => { a.State = Lets(App, a.PermissionKind, a.Uri, origin) ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny; a.SavesInProfile = false; };
        w.NavigationStarting += (s, a) => { if (!a.Uri.StartsWith(origin)) { a.Cancel = true; if (Link != null) Link(a.Uri); } };
        w.NewWindowRequested += (s, a) => { a.Handled = true; if (Link != null) Link(a.Uri); };
        w.WebMessageReceived += (s, a) => { if (!a.Source.StartsWith(origin)) return; var m = a.TryGetWebMessageAsString(); if (!string.IsNullOrEmpty(m) && Heard != null) Heard(this, m, a); };
        w.ProcessFailed += (s, a) => { if (a.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) { ready = false; w.Reload(); } };
        try { await w.CallDevToolsProtocolMethodAsync("Network.enable", "{}"); await w.CallDevToolsProtocolMethodAsync("Network.setCacheDisabled", "{\"cacheDisabled\":true}"); } catch { } /* as the desktop's page: a live update never mixes old and new files */
        w.Navigate(url);
    }
    /// What a page may use, asked by the page itself: the camera and microphone for our own Camera window, the microphone for our own Sound
    /// recorder's, both only from our own pages; everything else (and every other window, and the desktop's page) is refused, as before.
    /// Never kept in the browser's profile (SavesInProfile false): each window asks again, and the other pages never inherit it.
    public static bool Lets(string app, CoreWebView2PermissionKind kind, string uri, string origin) {
        if (uri == null || origin == null || !uri.StartsWith(origin, StringComparison.Ordinal)) return false;
        if (app == "camera") return kind == CoreWebView2PermissionKind.Camera || kind == CoreWebView2PermissionKind.Microphone;
        if (app == "recorder") return kind == CoreWebView2PermissionKind.Microphone;
        return false;
    }
    public CoreWebView2 Web { get { return view != null ? view.CoreWebView2 : null; } }
    public bool Ready { get { return ready; } }
    /// The page said it is ready: what waited for it goes now.
    public void Hello() { ready = true; if (view == null) return; if (Glass) try { view.CoreWebView2.PostWebMessageAsJson("{\"t\":\"app.state\",\"glass\":true}"); } catch { } /* every time it is ready (a reload too): its own back becomes a thin tint (apppage.js body.glass) */ foreach (var l in waiting) try { view.CoreWebView2.PostWebMessageAsJson(l); } catch { } waiting.Clear(); if (Form.ActiveForm == this) try { view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); } catch { } /* opened in front (Win+E): the keyboard goes straight into the page, so typing and Ctrl+W work at once */ }
    /// A line for the page, kept until it is ready (at most 400).
    public void Own(string line) { if (view == null || !ready) { if (waiting.Count < 400) waiting.Add(line); return; } try { view.CoreWebView2.PostWebMessageAsJson(line); } catch { } }
    public void Stop() { gone = true; ready = false; try { if (view != null) view.Close(); } catch { } view = null; }
    /// Made again after the browser behind every page stopped (Workstation.cs Revive): it opens what it showed first.
    public async Task Again(CoreWebView2Environment env, string url, Action<CoreWebView2> setup, bool dev) { try { if (view != null) view.Close(); } catch { } view = null; ready = false; gone = false; await Start(env, url, setup, dev); }
    /// Page pixels to the screen's (a right-click menu's place, for the shell core).
    public double PageScale { get { return DeviceDpi / 96.0 * (view != null ? view.ZoomFactor : 1); } }
    public Point ToScreen(double x, double y) { var s = PageScale; var a = PageArea; return PointToScreen(new Point(a.X + (int)Math.Round(x * s), a.Y + (int)Math.Round(y * s))); }
    /// Where it is when not minimised or maximised, and whether it is maximised: what the next window of this app opens with.
    public Rectangle Normal { get { return WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; } }
    public bool Maximised { get { return WindowState == FormWindowState.Maximized || WindowState == FormWindowState.Minimized && lastState == FormWindowState.Maximized; } }

    /// Where a new window of an app opens: where the last one was (if that is still on a screen), else the app's own size in the middle of
    /// the main screen; a step down and right of any window of the app already there (as Explorer does), back to the top left at the edge.
    /// saved: remembered (empty if none); want: the app's size in screen pixels; works: each screen's work area, the main one first.
    public static Rectangle PlaceFor(Rectangle saved, Size want, Size min, Rectangle[] works, IEnumerable<Rectangle> taken, int step) {
        var main = works.Length > 0 ? works[0] : new Rectangle(0, 0, 1280, 720);
        Rectangle r; Rectangle work = main;
        var fits = saved.Width > 0 && saved.Height > 0 ? works.Where(a => { var x = Rectangle.Intersect(a, saved); return x.Width >= Math.Min(160, saved.Width) && x.Height >= Math.Min(80, saved.Height); }).ToArray() : new Rectangle[0];
        if (fits.Length > 0) { work = fits.OrderByDescending(a => { var x = Rectangle.Intersect(a, saved); return x.Width * x.Height; }).First(); r = saved; }
        else { int w = Math.Min(want.Width, work.Width * 9 / 10), h = Math.Min(want.Height, work.Height * 9 / 10); r = new Rectangle(work.X + (work.Width - w) / 2, work.Y + (work.Height - h) / 2, w, h); }
        r.Width = Math.Max(Math.Min(r.Width, work.Width), Math.Min(min.Width, work.Width)); r.Height = Math.Max(Math.Min(r.Height, work.Height), Math.Min(min.Height, work.Height));
        if (r.Right > work.Right) r.X = work.Right - r.Width; if (r.Bottom > work.Bottom) r.Y = work.Bottom - r.Height; if (r.X < work.X) r.X = work.X; if (r.Y < work.Y) r.Y = work.Y;
        var all = (taken ?? new Rectangle[0]).ToList();
        for (int i = 0; i < 30 && all.Any(t => Math.Abs(t.X - r.X) < step / 2 && Math.Abs(t.Y - r.Y) < step / 2); i++) {
            r.Offset(step, step);
            if (r.Right > work.Right || r.Bottom > work.Bottom) r.Location = new Point(work.X + step * (i % 5), work.Y + step * (i % 5) / 2);
        }
        return r;
    }
}
