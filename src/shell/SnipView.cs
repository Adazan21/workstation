// The screen snip's overlay (Snip.cs starts it): the frozen picture of every screen, dimmed, over everything, in real pixels on
// every screen whatever its scaling. A bar of glass at the top of the screen under the hand picks how to snip:
//   Area    drag a rectangle (a click without dragging takes the window under the hand instead)
//   Window  the window under the hand lights up; a click takes it
//   Screen  the screen under the hand lights up; a click takes it
// Escape, a right click or the bar's Cancel closes it with nothing taken; Tab goes to the next way; Enter takes the area drawn.
// What is lit stays at full brightness with a thin light outline and the bar's blue edge light, and its size in pixels beside it.
// Render draws all of it into any picture, so checks can look at the overlay without it ever showing (Snip.cs snip.test.render).
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Linq;
using System.Windows.Forms;

enum SnipMode { Area, Window, Screen }

/// Everything one picture of the overlay needs (the live overlay keeps one and redraws from it).
class SnipScene {
    public Frozen F; public SnipMode Mode = SnipMode.Area; public Rectangle Sel; public bool Dragging; public Point Mouse; public int Hot = -1;
    public Bitmap Dim; /* the frozen picture already dimmed, made once */
    public SnipMon Bar; /* the screen the bar of choices stands on */
    public readonly List<RectangleF> Buttons = new List<RectangleF>(); public RectangleF BarBox, HintBox;
    /// What would be taken if the hand clicked now (screen pixels), or empty.
    public Rectangle Lit() {
        if (Mode == SnipMode.Area) return Sel;
        if (Mode == SnipMode.Window) { var i = SnipView.Pick(F.Wins, Mouse); if (i < 0) return Rectangle.Empty; var r = F.Wins[i].Rect; r.Intersect(F.Virt); return r; }
        var m = F.Mons.FirstOrDefault(x => x.Rect.Contains(Mouse)); return m == null ? Rectangle.Empty : m.Rect;
    }
}

class SnipView : Form {
    readonly SnipScene sc; readonly string from; Point? down; bool hintGone;
    public Rectangle Result = Rectangle.Empty; public string Kind = "area";
    static readonly string[] NAMES = { "Area", "Window", "Screen", "Cancel" };
    static readonly string[] HINTS = { "Drag to snip an area, or click a window", "Click a window to snip it", "Click a screen to snip all of it" };

    public SnipView(Frozen f, string from) {
        this.from = from; sc = new SnipScene { F = f, Mouse = Cursor.Position };
        sc.Bar = f.Mons.FirstOrDefault(m => m.Rect.Contains(Cursor.Position)) ?? f.Mons.FirstOrDefault(m => m.Primary) ?? f.Mons.FirstOrDefault();
        sc.Dim = Dimmed(f.Pic);
        FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; TopMost = true; KeyPreview = true; AutoScaleMode = AutoScaleMode.None;
        Bounds = f.Virt; Text = "Screen snip"; Cursor = Cursors.Cross; BackColor = Color.Black;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.Opaque, true);
    }
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80 /* tool window: not an app on the bar */ | 0x8 /* topmost */; return p; } }
    protected override void OnShown(EventArgs e) { base.OnShown(e); Bounds = sc.F.Virt; Front(); }
    public void Front() { try { N.Raise(Handle); Activate(); Focus(); } catch { } }
    public void Cancel() { Result = Rectangle.Empty; Close(); }
    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x02E0 /* WM_DPICHANGED: we are in real pixels already; never let Windows resize us */) return;
        if (m.Msg == 0x007E /* WM_DISPLAYCHANGE: the screens changed under the frozen picture */) { BeginInvoke((Action)Cancel); }
        base.WndProc(ref m);
    }
    protected override void OnDeactivate(EventArgs e) { base.OnDeactivate(e); }
    protected override void Dispose(bool d) { if (d && sc.Dim != null) { sc.Dim.Dispose(); sc.Dim = null; } base.Dispose(d); }

    Point Screen(Point client) { return new Point(client.X + sc.F.Virt.X, client.Y + sc.F.Virt.Y); }

    protected override void OnPaint(PaintEventArgs e) { Render(e.Graphics, sc, e.ClipRectangle); }

    protected override void OnKeyDown(KeyEventArgs e) {
        if (e.KeyCode == System.Windows.Forms.Keys.Escape) { Cancel(); return; }
        if (e.KeyCode == System.Windows.Forms.Keys.Tab) { Mode((SnipMode)(((int)sc.Mode + (e.Shift ? 2 : 1)) % 3)); return; }
        if (e.KeyCode == System.Windows.Forms.Keys.Enter && sc.Mode == SnipMode.Area && sc.Sel.Width > 1 && sc.Sel.Height > 1) { Take(sc.Sel, "area"); return; }
        if (e.KeyCode == System.Windows.Forms.Keys.Enter) { var r = sc.Lit(); if (!r.IsEmpty) Take(r, sc.Mode == SnipMode.Window ? "window" : "screen"); return; }
        base.OnKeyDown(e);
    }

    void Mode(SnipMode m) { sc.Mode = m; sc.Sel = Rectangle.Empty; Cursor = m == SnipMode.Area ? Cursors.Cross : Cursors.Hand; Invalidate(); }

    int ButtonAt(Point client) { for (int i = 0; i < sc.Buttons.Count; i++) if (sc.Buttons[i].Contains(client)) return i; return -1; }

    protected override void OnMouseDown(MouseEventArgs e) {
        if (e.Button == MouseButtons.Right) { Cancel(); return; }
        if (e.Button != MouseButtons.Left) return;
        var b = ButtonAt(e.Location); if (b >= 0) { if (b == 3) Cancel(); else Mode((SnipMode)b); return; }
        down = Screen(e.Location); if (sc.Mode == SnipMode.Area) { sc.Sel = Rectangle.Empty; sc.Dragging = true; }
    }
    protected override void OnMouseMove(MouseEventArgs e) {
        var p = Screen(e.Location); var was = sc.Lit(); var hot = ButtonAt(e.Location); sc.Mouse = p;
        if (hot != sc.Hot) { sc.Hot = hot; Cursor = hot >= 0 ? Cursors.Hand : sc.Mode == SnipMode.Area ? Cursors.Cross : Cursors.Hand; Invalidate(Rectangle.Round(sc.BarBox)); }
        if (sc.Dragging && down.HasValue) {
            sc.Sel = Rectangle.FromLTRB(Math.Min(down.Value.X, p.X), Math.Min(down.Value.Y, p.Y), Math.Max(down.Value.X, p.X) + 1, Math.Max(down.Value.Y, p.Y) + 1); sc.Sel.Intersect(sc.F.Virt);
            if (!hintGone && sc.Sel.Width > 3) { hintGone = true; Invalidate(); return; }
        }
        var now = sc.Lit(); if (now != was) { Invalidate(Grow(was)); Invalidate(Grow(now)); }
    }
    protected override void OnMouseUp(MouseEventArgs e) {
        if (e.Button != MouseButtons.Left || !down.HasValue) return;
        var p = Screen(e.Location); var start = down.Value; down = null; sc.Dragging = false;
        if (sc.Mode == SnipMode.Area) {
            if (Math.Abs(p.X - start.X) < 4 && Math.Abs(p.Y - start.Y) < 4) { var i = Pick(sc.F.Wins, p); if (i >= 0) { var r = sc.F.Wins[i].Rect; r.Intersect(sc.F.Virt); Take(r, "window"); } else { sc.Sel = Rectangle.Empty; Invalidate(); } return; }
            if (sc.Sel.Width > 1 && sc.Sel.Height > 1) Take(sc.Sel, "area");
            return;
        }
        sc.Mouse = p; var lit = sc.Lit(); if (!lit.IsEmpty) Take(lit, sc.Mode == SnipMode.Window ? "window" : "screen");
    }
    void Take(Rectangle r, string kind) { Result = r; Kind = kind; Close(); }

    /// A box in the window's own pixels round something lit, with room for its outline and its size label.
    Rectangle Grow(Rectangle screen) { if (screen.IsEmpty) return Rectangle.Empty; var r = screen; r.Offset(-sc.F.Virt.X, -sc.F.Virt.Y); var k = (int)(64 * Scale(sc, screen.Location)); r.Inflate(k, k); r.Height += k; return r; }

    /// The top window under a point, or -1.
    public static int Pick(List<SnipWin> wins, Point p) { for (int i = 0; i < wins.Count; i++) if (wins[i].Rect.Contains(p)) return i; return -1; }

    static float Scale(SnipScene s, Point screen) { var m = s.F.Mons.FirstOrDefault(x => x.Rect.Contains(screen)) ?? s.Bar; return m == null ? 1 : Math.Max(1, m.Scale); }

    static Bitmap Dimmed(Bitmap pic) {
        var d = new Bitmap(pic.Width, pic.Height, PixelFormat.Format32bppPArgb);
        using (var g = Graphics.FromImage(d)) { g.DrawImageUnscaled(pic, 0, 0); using (var b = new SolidBrush(Color.FromArgb(150, 4, 6, 12))) g.FillRectangle(b, 0, 0, d.Width, d.Height); }
        return d;
    }

    // ---- drawing
    /// Draws the overlay as it is now into g (the window's own pixels: 0,0 is the top left of all the screens).
    public static void Render(Graphics g, SnipScene s, Rectangle clip) {
        var v = s.F.Virt; g.CompositingQuality = CompositingQuality.HighSpeed; g.InterpolationMode = InterpolationMode.NearestNeighbor; g.PixelOffsetMode = PixelOffsetMode.Half;
        if (clip.IsEmpty) clip = new Rectangle(0, 0, v.Width, v.Height);
        g.DrawImage(s.Dim, clip, clip, GraphicsUnit.Pixel);
        var lit = s.Lit();
        if (!lit.IsEmpty) {
            var r = lit; r.Offset(-v.X, -v.Y); var a = Rectangle.Intersect(r, clip);
            if (!a.IsEmpty) g.DrawImage(s.F.Pic, a, a, GraphicsUnit.Pixel);
            Outline(g, s, r, Scale(s, lit.Location));
        }
        Glass.Smooth(g); Bar(g, s); g.SmoothingMode = SmoothingMode.None;
    }

    static void Outline(Graphics g, SnipScene s, Rectangle r, float k) {
        Glass.Smooth(g);
        var rf = new RectangleF(r.X + .5f, r.Y + .5f, r.Width - 1, r.Height - 1);
        using (var glow = new Pen(Color.FromArgb(90, Glass.Accent), 4 * k)) g.DrawRectangle(glow, rf.X - 1.5f * k, rf.Y - 1.5f * k, rf.Width + 3 * k, rf.Height + 3 * k);
        using (var line = new Pen(Color.FromArgb(235, 255, 255, 255), Math.Max(1f, 1.25f * k))) g.DrawRectangle(line, rf.X, rf.Y, rf.Width, rf.Height);
        var c = Math.Min(16 * k, Math.Min(r.Width, r.Height) / 3f); /* corner marks, a little brighter and thicker */
        using (var m = new Pen(Color.White, Math.Max(2f, 3f * k)) { StartCap = LineCap.Round, EndCap = LineCap.Round }) {
            if (c > 4) foreach (var p in new[] { new { x = rf.Left, y = rf.Top, dx = 1, dy = 1 }, new { x = rf.Right, y = rf.Top, dx = -1, dy = 1 }, new { x = rf.Left, y = rf.Bottom, dx = 1, dy = -1 }, new { x = rf.Right, y = rf.Bottom, dx = -1, dy = -1 } }) {
                g.DrawLine(m, p.x, p.y, p.x + p.dx * c, p.y); g.DrawLine(m, p.x, p.y, p.x, p.y + p.dy * c);
            }
        }
        /* the size, in a small piece of glass under the bottom right corner (inside it when there's no room below) */
        var text = r.Width + " × " + r.Height;
        using (var f = Glass.Font(13 * k, true)) {
            var w = Glass.Width(g, text, f) + 20 * k; var h = 26 * k; var x = Math.Max(rf.Left, rf.Right - w); var y = rf.Bottom + 8 * k;
            if (y + h > s.F.Virt.Height - 4 * k || !Below(s, r, y + h)) y = rf.Bottom - h - 8 * k;
            x = Math.Max(4 * k, Math.Min(x, s.F.Virt.Width - w - 4 * k));
            var box = new RectangleF(x, y, w, h); Glass.Panel(g, box, h / 2, k, 230, false);
            Glass.Words(g, text, f, Glass.Text, box, StringAlignment.Center);
        }
        g.SmoothingMode = SmoothingMode.None;
    }
    /// Whether a point under r is still on a screen (screens of different sizes leave gaps in the big picture).
    static bool Below(SnipScene s, Rectangle r, float y) { var p = new Point(r.Right - 1 + s.F.Virt.X, (int)y + s.F.Virt.Y); return s.F.Mons.Any(m => m.Rect.Contains(p)); }

    /// The bar of choices: glass at the top middle of its screen, with a hint under it until you start.
    static void Bar(Graphics g, SnipScene s) {
        var m = s.Bar; if (m == null) return; var k = Math.Max(1, m.Scale); var v = s.F.Virt;
        s.Buttons.Clear(); float pad = 6 * k, bh = 40 * k, gap = 4 * k, x = 0;
        using (var f = Glass.Font(14 * k, true)) {
            var widths = NAMES.Select((n, i) => (i == 3 ? 0 : 26 * k) + Glass.Width(g, n, f) + 30 * k).ToArray();
            var total = pad * 2 + widths.Sum() + gap * 3 + 13 * k; /* the gap before Cancel is wider, with a thin line in it */
            var left = m.Rect.X - v.X + (m.Rect.Width - total) / 2f; var top = m.Rect.Y - v.Y + 22 * k;
            s.BarBox = new RectangleF(left, top, total, bh + pad * 2); Glass.Panel(g, s.BarBox, (bh + pad * 2) / 2, k);
            x = left + pad;
            for (int i = 0; i < 4; i++) {
                if (i == 3) { x += 9 * k; using (var sep = new Pen(Color.FromArgb(50, 255, 255, 255), Math.Max(1, k))) g.DrawLine(sep, x - 6 * k, top + pad + 9 * k, x - 6 * k, top + pad + bh - 9 * k); }
                var b = new RectangleF(x, top + pad, widths[i], bh); s.Buttons.Add(b);
                var on = i < 3 && (int)s.Mode == i; var hot = s.Hot == i;
                if (on || hot) using (var p = Glass.Round(b, bh / 2)) {
                    using (var fill = new SolidBrush(on ? Color.FromArgb(hot ? 84 : 66, Glass.Accent) : Color.FromArgb(34, 255, 255, 255))) g.FillPath(fill, p);
                    if (on) using (var rim = new Pen(Color.FromArgb(160, Glass.Accent), Math.Max(1, k))) g.DrawPath(rim, p);
                }
                var tx = b.X + 15 * k;
                if (i < 3) { Glyph(g, i, new RectangleF(tx, b.Y + (bh - 18 * k) / 2, 18 * k, 18 * k), k, on ? Color.White : Glass.Soft); tx += 26 * k; }
                Glass.Words(g, NAMES[i], f, on || hot ? Glass.Text : Glass.Soft, new RectangleF(tx, b.Y, b.Right - tx - 13 * k, bh));
                x += widths[i] + gap;
            }
        }
        if (s.Dragging && s.Sel.Width > 3) { s.HintBox = RectangleF.Empty; return; }
        using (var f = Glass.Font(13 * k)) {
            var t = HINTS[(int)s.Mode] + "  ·  Esc to cancel"; var w = Glass.Width(g, t, f) + 32 * k; var h = 30 * k;
            s.HintBox = new RectangleF(s.BarBox.X + (s.BarBox.Width - w) / 2, s.BarBox.Bottom + 10 * k, w, h);
            Glass.Panel(g, s.HintBox, h / 2, k, 200, false); Glass.Words(g, t, f, Glass.Soft, s.HintBox, StringAlignment.Center);
        }
    }

    /// The little line drawings: an area with dashed edges, a window, a screen on its stand.
    static void Glyph(Graphics g, int i, RectangleF r, float k, Color c) {
        using (var p = new Pen(c, Math.Max(1.2f, 1.6f * k)) { LineJoin = LineJoin.Round, StartCap = LineCap.Round, EndCap = LineCap.Round }) {
            if (i == 0) { p.DashPattern = new[] { 2.2f, 1.8f }; using (var q = Glass.Round(new RectangleF(r.X + 1 * k, r.Y + 2.5f * k, r.Width - 2 * k, r.Height - 5 * k), 2.5f * k)) g.DrawPath(p, q); }
            else if (i == 1) { using (var q = Glass.Round(new RectangleF(r.X + 1 * k, r.Y + 2 * k, r.Width - 2 * k, r.Height - 4 * k), 2.5f * k)) g.DrawPath(p, q); g.DrawLine(p, r.X + 1 * k, r.Y + 6 * k, r.Right - 1 * k, r.Y + 6 * k); }
            else { using (var q = Glass.Round(new RectangleF(r.X + .5f * k, r.Y + 1.5f * k, r.Width - 1 * k, r.Height - 6.5f * k), 2.5f * k)) g.DrawPath(p, q); g.DrawLine(p, r.X + r.Width / 2, r.Bottom - 5 * k, r.X + r.Width / 2, r.Bottom - 2 * k); g.DrawLine(p, r.X + 5 * k, r.Bottom - 1.5f * k, r.Right - 5 * k, r.Bottom - 1.5f * k); }
        }
    }

    // ---- a picture of the overlay for checks (never shown)
    /// q: out (a .png path), mode area|window|screen, sel {L,T,R,B}, mouse {x,y}, hot (a button), two (two screens: the second at 150%),
    /// real (the real screens instead of a made-up desktop). Answers where the bar's buttons and hint landed, for checks.
    public static object RenderFile(Dictionary<string, object> q) {
        Frozen f;
        if (Q.B(q, "real")) f = Frozen.Take(null);
        else {
            var two = Q.B(q, "two"); var mons = new List<SnipMon> { new SnipMon { Rect = new Rectangle(0, 0, 1920, 1080), Work = new Rectangle(0, 0, 1920, 1080), Scale = (float)(q.ContainsKey("scale") ? Convert.ToDouble(q["scale"]) : 1.0), Primary = true } };
            if (two) mons.Add(new SnipMon { Rect = new Rectangle(1920, -180, 2880, 1620), Work = new Rectangle(1920, -180, 2880, 1620), Scale = 1.5f });
            var virt = mons.Select(m => m.Rect).Aggregate(Rectangle.Union);
            var pic = Desk(virt, mons); f = new Frozen(pic, virt) { Mons = mons, Wins = FakeWins(mons) };
        }
        using (f) {
            var s = new SnipScene { F = f, Mode = Q.S(q, "mode") == "window" ? SnipMode.Window : Q.S(q, "mode") == "screen" ? SnipMode.Screen : SnipMode.Area, Hot = q.ContainsKey("hot") ? (int)Q.L(q, "hot") : -1 };
            var mouse = q.ContainsKey("mouse") ? q["mouse"] as Dictionary<string, object> : null; s.Mouse = mouse != null ? new Point((int)Q.L(mouse, "x"), (int)Q.L(mouse, "y")) : new Point(f.Virt.X + 400, f.Virt.Y + 400);
            var sel = q.ContainsKey("sel") ? q["sel"] as Dictionary<string, object> : null; if (sel != null) { s.Sel = Rectangle.FromLTRB((int)Q.L(sel, "L"), (int)Q.L(sel, "T"), (int)Q.L(sel, "R"), (int)Q.L(sel, "B")); s.Dragging = Q.B(q, "dragging"); }
            s.Bar = f.Mons.FirstOrDefault(m => m.Rect.Contains(s.Mouse)) ?? f.Mons.First(); s.Dim = Dimmed(f.Pic);
            using (s.Dim) using (var b = new Bitmap(f.Virt.Width, f.Virt.Height, PixelFormat.Format32bppArgb)) using (var g = Graphics.FromImage(b)) {
                g.Clear(Color.Black); Render(g, s, Rectangle.Empty); var out_ = Q.S(q, "out"); if (out_ != "") Glass.Png(b, out_);
                Func<RectangleF, object> box = r => new { L = r.Left, T = r.Top, R = r.Right, B = r.Bottom };
                return new { w = b.Width, h = b.Height, buttons = s.Buttons.Select(box).ToList(), bar = box(s.BarBox), hint = s.HintBox.IsEmpty ? null : box(s.HintBox), lit = s.Lit().IsEmpty ? null : new { L = s.Lit().Left, T = s.Lit().Top, R = s.Lit().Right, B = s.Lit().Bottom } };
            }
        }
    }

    /// A made-up desktop to snip in checks: a dark wallpaper with soft light, and a few app windows.
    static Bitmap Desk(Rectangle virt, List<SnipMon> mons) {
        var b = new Bitmap(virt.Width, virt.Height, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(b)) {
            g.Clear(Color.Black); Glass.Smooth(g);
            foreach (var m in mons) {
                var r = m.Rect; r.Offset(-virt.X, -virt.Y);
                using (var w = new LinearGradientBrush(r, Color.FromArgb(28, 44, 78), Color.FromArgb(70, 30, 60), 35f)) g.FillRectangle(w, r);
                using (var p = new GraphicsPath()) { p.AddEllipse(r.X + r.Width * .55f, r.Y + r.Height * .1f, r.Width * .6f, r.Height * .8f); using (var pb = new PathGradientBrush(p) { CenterColor = Color.FromArgb(120, 120, 170, 255), SurroundColors = new[] { Color.FromArgb(0, 0, 0, 0) } }) g.FillPath(pb, p); }
            }
            foreach (var w in FakeWins(mons).AsEnumerable().Reverse()) {
                var r = w.Rect; r.Offset(-virt.X, -virt.Y); var k = mons.First(m => m.Rect.Contains(w.Rect.Location)).Scale;
                using (var p = Glass.Round(r, 8 * k)) { using (var f = new SolidBrush(Color.FromArgb(243, 244, 247))) g.FillPath(f, p); }
                using (var t = new SolidBrush(Color.FromArgb(225, 229, 236))) g.FillRectangle(t, r.X, r.Y + 8 * k, r.Width, 28 * k);
                using (var f = Glass.Font(13 * k, true)) Glass.Words(g, w.Title, f, Color.FromArgb(40, 44, 52), new RectangleF(r.X + 14 * k, r.Y, r.Width - 100 * k, 40 * k));
                using (var line = new SolidBrush(Color.FromArgb(206, 211, 220))) for (int i = 0; i < 9; i++) g.FillRectangle(line, r.X + 24 * k, r.Y + 64 * k + i * 26 * k, (r.Width - 48 * k) * (0.5f + (i * 37 % 50) / 100f), 10 * k);
            }
        }
        return b;
    }
    static List<SnipWin> FakeWins(List<SnipMon> mons) {
        var l = new List<SnipWin> { new SnipWin { Rect = new Rectangle(240, 170, 900, 600), Title = "Notes — Shopping list for the weekend" }, new SnipWin { Rect = new Rectangle(820, 320, 860, 560), Title = "Budget 2027.xlsx" } };
        if (mons.Count > 1) { var m = mons[1].Rect; l.Add(new SnipWin { Rect = new Rectangle(m.X + 300, m.Y + 360, 1500, 900), Title = "Workstation — Files" }); }
        return l;
    }
}

/// The quick dim over every screen after Print Screen: shown without taking the keyboard, and clicks go through it.
class SnipFlash : Form {
    public SnipFlash(Rectangle virt) { FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; Bounds = virt; BackColor = Color.Black; Opacity = 0.3; }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80 | 0x8 | 0x20 /* transparent to clicks */ | 0x08000000 /* never takes the keyboard */; return p; } }
}
