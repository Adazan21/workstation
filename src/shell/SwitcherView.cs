// The window switcher's tiles (Switcher.cs decides, this draws). A see-through window over the whole screen, always on top, that
// never takes the keyboard (the keys come through Keys.cs) and never makes the app in front look inactive. It is drawn in the
// desktop's dark glass (Glass.cs) in the screen's own pixels, whatever its scaling, and each tile shows the window itself, live:
// Windows' compositor draws the window's real picture into the tile (a DWM thumbnail: nothing is copied, video keeps playing).
// A minimised window shows its last picture; when Windows has none, its app's icon.
//
// How it moves (every movement is a small spring, measured in real time, so it has weight and never stutters if a frame is late):
//   appearing   its first picture is already there (drawn while Alt was still deciding, see Prime): the glass, already mostly
//               there, grows the last few percent with a little give, and the tiles and their live windows fill in one after another
//   choosing    the light under the chosen tile glides to the next one
//   switching   the chosen window's picture flies to where the window really is while the rest fades, landing on it
//   closing     a closed window's tile sinks and fades; the others slide together and settle
//   Less motion (Workstation's setting, or Windows' "Animation effects" off): everything simply appears and changes in place.
// Render() draws one moment into any picture, so checks look at it without anything showing (switcher.test.render).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using A = AppsNative;

/// A value that moves toward where it should be like a weight on a spring: k how stiff, z how much it is held back (1: no
/// overshoot, less: a little give).
struct Spring {
    public float X, V;
    public void Step(float to, float k, float z, float dt) { float c = 2 * z * (float)Math.Sqrt(k); float a = k * (to - X) - c * V; V += a * dt; X += V * dt; }
    public bool Rest(float to, float eps) { return Math.Abs(to - X) < eps && Math.Abs(V) < eps * 10; }
    public void Jump(float to) { X = to; V = 0; }
}

/// One tile: its window, where it is drawn now and where it is going, and its live picture.
class SwTile {
    public SwitchItem It; public Spring X, Y, W, H; public RectangleF Target; public bool Placed;
    public float Born; /* seconds after the tiles appeared that this one starts to show (one after another) */
    public float Going = -1; /* 0..1 while a closed window's tile sinks away; -1 when not */
    public IntPtr Thumb; public SizeF Src; public N.RECT Crop; public bool Live; public Bitmap Icon; public bool NeedsIcon; public Bitmap Plate; public SizeF PlateFor; public bool PlateMin;
    public RectangleF Now() { return new RectangleF(X.X, Y.X, W.X, H.X); }
}

/// Everything one moment of the switcher needs.
class SwScene {
    public string Mode; public bool Overview { get { return Mode == "overview"; } }
    public List<SwTile> Tiles = new List<SwTile>(); public List<SwTile> Leaving = new List<SwTile>(); public int Sel; public string Filter = ""; public int Total;
    public SnipMon Mon; public float S = 1; public SwitchLayout L; public bool Calm;
    public float T; /* seconds since it appeared */ public Spring Pop, Hx, Hy, Hw, Hh, Px, Py, Pw, Ph; public bool HiPlaced;
    public int Hover = -1; public bool HoverClose;
    public float Out = -1, OutFor = 0.19f; public long OutTo; public RectangleF OutRect; /* switching away: 0..1, how long it takes, the window chosen, where it really is */
    public Bitmap Glass; public SizeF GlassFor; public Bitmap Tint;
    public Dictionary<string, Bitmap> Plates; /* plates kept from earlier times it showed (the live window's): the same window drawn the same way is not drawn again */
    public const float POP0 = 0.45f; /* where the pop starts: the first frame is already most of the way (94% + 6% x this), then it springs the rest */
    public float Alpha() { var a = Calm ? 1 : 0.7f + 0.3f * Ease(Math.Min(1, T / 0.08f)); if (Out >= 0) a *= 1 - Ease(Math.Min(1, Out / 0.55f)); return a; } /* seen from the first frame (a fade from nothing would hide it for 30-50 ms) */
    public static float Ease(float t) { t = Math.Max(0, Math.Min(1, t)); return 1 - (float)Math.Pow(1 - t, 3); }
    public RectangleF PanelNow() { return new RectangleF(Px.X, Py.X, Pw.X, Ph.X); }
    /// How big the whole thing is drawn now (it grows into place with a little give, and shrinks a touch as it goes).
    public float Scale() { var s = Calm ? 1 : 0.94f + 0.06f * Pop.X; if (Out >= 0 && !Calm) s *= 1 - 0.03f * Ease(Out); return s; }
    public PointF Centre() { var p = Overview ? L.Panel : PanelNow(); return new PointF(p.X + p.Width / 2, p.Y + p.Height / 2); }
    public RectangleF Grow(RectangleF r) { var c = Centre(); var k = Scale(); return new RectangleF(c.X + (r.X - c.X) * k, c.Y + (r.Y - c.Y) * k, r.Width * k, r.Height * k); }
    /// A tile's own fade and lift as the tiles appear one after another, and as a closed one sinks away.
    public float TileAlpha(SwTile t) { var a = Calm ? 1 : 0.5f + 0.5f * Ease((T - t.Born) / 0.12f); if (t.Going >= 0) a *= 1 - Ease(t.Going); return a; } /* half there at once, filling in */
    public float TileLift(SwTile t) { return Calm ? 0 : (1 - Ease((T - t.Born) / 0.18f)) * 6 * S; }
}

class SwitcherView {
    readonly Switcher owner; SwForm form; Thread thread; volatile int columns = 4; readonly ManualResetEventSlim made = new ManualResetEventSlim();
    public int Columns { get { return columns; } }
    public SwitcherView(Switcher owner) { this.owner = owner; }

    /// Its own thread with real screen pixels, and its window made (hidden) at once, so the first Alt+Tab is as quick as the rest.
    public void Warm() {
        thread = new Thread(() => {
            var old = Dpi.Physical();
            try { form = new SwForm(this); var h = form.Handle; form.Warm(); made.Set(); Application.Run(new ApplicationContext()); }
            catch (Exception x) { Core.Log("switcher view: " + x); made.Set(); }
            finally { Dpi.Back(old); }
        }) { IsBackground = true, Name = "switcher" };
        thread.SetApartmentState(ApartmentState.STA); thread.Start(); made.Wait(3000);
    }
    void On(Action a) { var f = form; if (f == null || !f.IsHandleCreated) return; try { f.BeginInvoke(a); } catch (Exception x) { Core.Log("switcher view: " + x.Message); } }
    public void Set(SwitcherSnap s, bool show) { On(() => form.Apply(s, show)); }
    public void Leave(long hwnd) { On(() => form.Away(hwnd)); }
    public void End() { On(() => { form.Drop(); Application.ExitThread(); }); }
    public void Rest() { On(() => form.Rest()); }
    internal void Laid(int cols) { columns = cols; }
    /// What its window is doing now, for the benchmark and checks (read from any thread: a few flags and Windows' own answers).
    public object Diag() { var f = form; return f == null || !f.IsHandleCreated ? null : f.Diag(); }
    internal Switcher Owner { get { return owner; } }

    [DllImport("user32")] static extern bool SystemParametersInfo(uint a, uint b, out int v, uint i);
    /// Windows' own "Animation effects" (Settings, Accessibility, Visual effects).
    public static bool WindowsAnimates() { int v; return !SystemParametersInfo(0x1042 /* SPI_GETCLIENTAREAANIMATION */, 0, out v, 0) || v != 0; }

    // ---- drawing (one moment, into any picture: the live window's, or a check's)
    /// Draws the scene into g, in the screen's own pixels. live: the windows' pictures are Windows' own (laid over afterwards), and
    /// Win+Tab's backdrop fades with the whole window; otherwise (checks) made-up pictures are drawn where they would be.
    public static void Render(Graphics g, SwScene sc, bool live) {
        Glass.Smooth(g); g.TextRenderingHint = TextRenderingHint.AntiAlias; /* true letter spacing (grid-fitting squeezes small words unevenly) */ var s = sc.S; var a = sc.Alpha();
        if (sc.Overview) { if (sc.Tint != null) { if (live) { g.CompositingMode = CompositingMode.SourceCopy; g.DrawImageUnscaled(sc.Tint, 0, 0); g.CompositingMode = CompositingMode.SourceOver; } else using (var ia = Fade(a)) g.DrawImage(sc.Tint, new Rectangle(0, 0, sc.Tint.Width, sc.Tint.Height), 0, 0, sc.Tint.Width, sc.Tint.Height, GraphicsUnit.Pixel, ia); } }
        else {
            var p = sc.Grow(sc.PanelNow()); var k = sc.Scale();
            if (sc.Glass != null && Math.Abs(sc.GlassFor.Width - sc.Pw.X) < 1 && Math.Abs(sc.GlassFor.Height - sc.Ph.X) < 1) {
                var m = Margin(s); Blit(g, sc.Glass, new RectangleF(p.X - m * k, p.Y - m * k, sc.Glass.Width * k, sc.Glass.Height * k), a);
            } else PanelGlass(g, p, 22 * s * k, s, a); /* while the glass changes size (a window closed), drawn fresh each moment */
        }
        var la = live && sc.Overview ? 1 : a; /* live Win+Tab fades as a whole window */
        if (sc.Overview) SearchLine(g, sc, la);
        var chosen = sc.Sel >= 0 && sc.Sel < sc.Tiles.Count ? sc.Tiles[sc.Sel] : null;
        if (chosen != null && sc.HiPlaced && sc.Out < 0) Light(g, sc.Grow(new RectangleF(sc.Hx.X, sc.Hy.X, sc.Hw.X, sc.Hh.X)), s * sc.Scale() * sc.L.K, la);
        foreach (var t in sc.Leaving.Concat(sc.Tiles)) Tile(g, sc, t, live, la);
        if (!sc.Overview && chosen != null) Footer(g, sc, chosen, la);
        if (sc.Tiles.Count == 0) Empty(g, sc, la);
        if (sc.Overview) Hint(g, sc, la);
    }

    static ImageAttributes Fade(float a) { var ia = new ImageAttributes(); if (a < 0.999f) ia.SetColorMatrix(new ColorMatrix { Matrix33 = Math.Max(0, a) }); return ia; }
    /// Draws a kept picture: at its own size a plain quick copy; grown or shrunk (only while something moves) smoothed but quick.
    static void Blit(Graphics g, Bitmap b, RectangleF to, float a) {
        var one = Math.Abs(to.Width - b.Width) < 0.75f && Math.Abs(to.Height - b.Height) < 0.75f; var im = g.InterpolationMode; var po = g.PixelOffsetMode;
        g.InterpolationMode = one ? InterpolationMode.NearestNeighbor : InterpolationMode.Bilinear; g.PixelOffsetMode = one ? PixelOffsetMode.Half : PixelOffsetMode.HighSpeed;
        var d = one ? new Rectangle((int)Math.Round(to.X), (int)Math.Round(to.Y), b.Width, b.Height) : Rectangle.Round(to);
        if (a >= 0.999f) g.DrawImage(b, d, 0, 0, b.Width, b.Height, GraphicsUnit.Pixel); else using (var ia = Fade(a)) g.DrawImage(b, d, 0, 0, b.Width, b.Height, GraphicsUnit.Pixel, ia);
        g.InterpolationMode = im; g.PixelOffsetMode = po;
    }    static Color Al(Color c, float a) { return Color.FromArgb(Math.Max(0, Math.Min(255, (int)(c.A * a))), c.R, c.G, c.B); }
    public static float Margin(float s) { return 28 * s; }

    /// The glass behind Alt+Tab's tiles: the desktop's dark glass, a little deeper, lit faintly from above, with a bright thread of
    /// light along its top edge that fades out towards the corners.
    static void PanelGlass(Graphics g, RectangleF p, float rad, float s, float a) {
        for (int i = 1; i <= 8; i++) { var o = i * 2.6f * s; using (var path = Glass.Round(new RectangleF(p.X - o / 2, p.Y - o / 4, p.Width + o, p.Height + o * 0.9f), rad + o / 2)) using (var b = new SolidBrush(Color.FromArgb((int)(Math.Max(2, 28 - i * 3) * a), 0, 0, 0))) g.FillPath(b, path); }
        using (var path = Glass.Round(p, rad)) {
            using (var b = new LinearGradientBrush(new PointF(0, p.Top), new PointF(0, p.Bottom + 1), Color.FromArgb((int)(246 * a), 18, 22, 32), Color.FromArgb((int)(250 * a), 7, 9, 14))) g.FillPath(b, path);
            var st = g.Save(); g.SetClip(path, CombineMode.Intersect);
            using (var pool = new GraphicsPath()) { pool.AddEllipse(p.X + p.Width * 0.1f, p.Y - p.Height * 0.55f, p.Width * 0.8f, p.Height); using (var pb = new PathGradientBrush(pool) { CenterColor = Color.FromArgb((int)(40 * a), 96, 156, 255), SurroundColors = new[] { Color.FromArgb(0, 96, 156, 255) } }) g.FillPath(pb, pool); }
            g.Restore(st);
            using (var glow = new Pen(Color.FromArgb((int)(60 * a), Glass.Accent), 3.2f * s)) g.DrawPath(glow, path);
            using (var rim = new Pen(Color.FromArgb((int)(58 * a), 255, 255, 255), Math.Max(1f, s))) g.DrawPath(rim, path);
        }
        var y = p.Y + Math.Max(1f, s) * 0.75f;
        using (var top = new LinearGradientBrush(new PointF(p.X + rad, y), new PointF(p.Right - rad, y), Color.Transparent, Color.Transparent) { InterpolationColors = new ColorBlend { Colors = new[] { Color.FromArgb(0, 255, 255, 255), Color.FromArgb((int)(120 * a), 220, 234, 255), Color.FromArgb(0, 255, 255, 255) }, Positions = new[] { 0f, 0.5f, 1f } } })
        using (var pen = new Pen(top, Math.Max(1f, s))) g.DrawLine(pen, p.X + rad, y, p.Right - rad, y);
    }

    /// The light under the chosen tile: the edge light's blue, a soft glow round it and a bright thin rim.
    static void Light(Graphics g, RectangleF r, float s, float a) {
        r.Inflate(4 * s, 4 * s); float rad = 17 * s;
        for (int i = 3; i >= 1; i--) { var o = i * 3 * s; using (var p = Glass.Round(new RectangleF(r.X - o, r.Y - o, r.Width + o * 2, r.Height + o * 2), rad + o)) using (var b = new SolidBrush(Color.FromArgb((int)((8 + (3 - i) * 7) * a), Glass.Accent))) g.FillPath(b, p); }
        using (var p = Glass.Round(r, rad)) {
            using (var b = new LinearGradientBrush(new PointF(0, r.Top), new PointF(0, r.Bottom), Color.FromArgb((int)(84 * a), 112, 170, 255), Color.FromArgb((int)(42 * a), 64, 112, 228))) g.FillPath(b, p);
            using (var rim = new Pen(Color.FromArgb((int)(215 * a), 156, 200, 255), Math.Max(1.2f, 1.6f * s))) g.DrawPath(rim, p);
        }
        using (var hl = new Pen(Color.FromArgb((int)(120 * a), 255, 255, 255), Math.Max(1f, s))) g.DrawLine(hl, r.X + rad, r.Y + 1.2f * s, r.Right - rad, r.Y + 1.2f * s);
    }

    /// One tile: its plate (made once, see Plate), the window's picture (or its icon), the × when chosen or under the hand.
    static void Tile(Graphics g, SwScene sc, SwTile t, bool live, float a) {
        var r = TileRect(sc, t); var ta = a * sc.TileAlpha(t); if (ta <= 0.01f || r.Width < 2) return;
        var s = sc.S * sc.L.K * (r.Width / Math.Max(1, t.Target.Width));
        var plate = Plate(sc, t); var k = r.Width / Math.Max(1, t.PlateFor.Width); var m = 6 * sc.S;
        Blit(g, plate, new RectangleF(r.X - m * k, r.Y - m * k, plate.Width * k, plate.Height * k), ta);
        int i = sc.Tiles.IndexOf(t); bool hot = i >= 0 && i == sc.Hover, chosen = i >= 0 && i == sc.Sel;
        if (hot && !chosen) using (var p = Glass.Round(r, 13 * s)) using (var b = new SolidBrush(Color.FromArgb((int)(18 * ta), 255, 255, 255))) g.FillPath(b, p);
        var well = Well(sc, t, r);
        if (!t.Live || !live) {
            if (!live && t.Live) Fake(g, Fit(t, well), t, ta); /* checks: a made-up picture where Windows would draw the window */
            else if (t.Icon != null) { var d = Math.Min(64 * s, Math.Min(well.Width, well.Height) * 0.46f); using (var ia = Fade(ta * (t.It.minimized ? 0.85f : 1))) g.DrawImage(t.Icon, Rectangle.Round(new RectangleF(well.X + (well.Width - d) / 2, well.Y + (well.Height - d) / 2 - 6 * s, d, d)), 0, 0, t.Icon.Width, t.Icon.Height, GraphicsUnit.Pixel, ia); }
            if (!t.Live && t.It.minimized) using (var f = Glass.Font(11f * s, true)) { var w = Glass.Width(g, "Minimised", f) + 16 * s; var box = new RectangleF(well.X + (well.Width - w) / 2, well.Bottom - 27 * s, w, 19 * s); using (var p = Glass.Round(box, box.Height / 2)) using (var b = new SolidBrush(Color.FromArgb((int)(140 * ta), 0, 0, 0))) g.FillPath(b, p); Glass.Words(g, "Minimised", f, Al(Glass.Soft, ta), box, StringAlignment.Center); }
        }
        if ((chosen || hot) && t.Going < 0 && sc.Out < 0) {
            var x = CloseRect(sc, t, r); bool xh = hot && sc.HoverClose;
            using (var p = new GraphicsPath()) { p.AddEllipse(x); using (var b = new SolidBrush(xh ? Color.FromArgb((int)(240 * ta), 228, 64, 80) : Color.FromArgb((int)(44 * ta), 255, 255, 255))) g.FillPath(b, p); }
            using (var pen = new Pen(Al(Color.FromArgb(xh ? 255 : 215, 255, 255, 255), ta), Math.Max(1.2f, 1.5f * s)) { StartCap = LineCap.Round, EndCap = LineCap.Round }) { var c = x.Width * 0.32f; g.DrawLine(pen, x.X + c, x.Y + c, x.Right - c, x.Bottom - c); g.DrawLine(pen, x.Right - c, x.Y + c, x.X + c, x.Bottom - c); }
        }
    }

    /// Where a tile is drawn now: its place, grown with the rest, lifted while it appears, sunk while it goes.
    public static RectangleF TileRect(SwScene sc, SwTile t) {
        var r = sc.Grow(t.Now()); r.Y += sc.TileLift(t);
        if (t.Going >= 0) { var e = SwScene.Ease(t.Going); var k = 1 - 0.16f * e; var c = new PointF(r.X + r.Width / 2, r.Y + r.Height / 2 + 10 * sc.S * e); r = new RectangleF(c.X - r.Width * k / 2, c.Y - r.Height * k / 2, r.Width * k, r.Height * k); }
        return r;
    }
    static float Pad(SwScene sc) { return (sc.Overview ? 10 : 8) * sc.S * sc.L.K; }
    static float LabelH(SwScene sc) { return (sc.Overview ? 40 : 34) * sc.S * sc.L.K; }
    public static RectangleF Well(SwScene sc, SwTile t, RectangleF r) { var k = r.Width / Math.Max(1, t.Target.Width); float pad = Pad(sc) * k, lh = LabelH(sc) * k; return new RectangleF(r.X + pad, r.Y + pad, r.Width - pad * 2, r.Height - pad - lh); }
    public static RectangleF Fit(SwTile t, RectangleF well) { return SwitchLayout.Fit(well, t.Src.Width, t.Src.Height); }
    public static RectangleF CloseRect(SwScene sc, SwTile t, RectangleF r) { var k = r.Width / Math.Max(1, t.Target.Width); float pad = Pad(sc) * k, lh = LabelH(sc) * k, d = Math.Min(22 * sc.S * Math.Max(0.8f, sc.L.K) * k, lh * 0.8f); return new RectangleF(r.Right - pad - d, r.Bottom - lh / 2 - d / 2, d, d); }

    /// A tile's still parts (its plate, the dark well, its icon and title) drawn once at its size and kept.
    /// What a plate looks like, as a key: the same key is the same picture.
    public static string PlateKey(SwScene sc, SwTile t) { return t.It.hwnd + "|" + t.It.title + "|" + t.It.app + "|" + t.It.minimized + "|" + t.It.flashing + "|" + (t.Icon != null) + "|" + t.Target.Width.ToString("0.0") + "x" + t.Target.Height.ToString("0.0") + "|" + sc.S + "|" + sc.L.K + "|" + sc.Overview; }
    static Bitmap Plate(SwScene sc, SwTile t) {
        var size = t.Target.Size; if (t.Plate != null && t.PlateFor == size && t.PlateMin == t.It.minimized) return t.Plate;
        if (t.Plate != null) t.Plate.Dispose(); t.Plate = null; var s = sc.S; var u = s * sc.L.K; var m = 6 * s;
        Bitmap kept; string key = sc.Plates != null ? PlateKey(sc, t) : null; if (key != null && sc.Plates.TryGetValue(key, out kept)) { sc.Plates.Remove(key); t.Plate = kept; t.PlateFor = size; t.PlateMin = t.It.minimized; return kept; }
        var b = new Bitmap((int)Math.Ceiling(size.Width + m * 2), (int)Math.Ceiling(size.Height + m * 2), PixelFormat.Format32bppPArgb);
        using (var g = Graphics.FromImage(b)) {
            Glass.Smooth(g); g.TextRenderingHint = TextRenderingHint.AntiAlias; var r = new RectangleF(m, m, size.Width, size.Height); float rad = 13 * u;
            using (var p = Glass.Round(new RectangleF(r.X, r.Y + 2f * s, r.Width, r.Height), rad)) using (var sh = new SolidBrush(Color.FromArgb(54, 0, 0, 0))) g.FillPath(sh, p); /* a thin shadow under it: it sits on the glass */
            using (var p = Glass.Round(r, rad)) {
                using (var f = new LinearGradientBrush(new PointF(0, r.Top), new PointF(0, r.Bottom), Color.FromArgb(32, 255, 255, 255), Color.FromArgb(12, 255, 255, 255))) g.FillPath(f, p);
                using (var rim = new Pen(Color.FromArgb(36, 255, 255, 255), Math.Max(1f, s))) g.DrawPath(rim, p);
            }
            using (var hl = new Pen(Color.FromArgb(40, 255, 255, 255), Math.Max(1f, s * 0.8f))) g.DrawLine(hl, r.X + rad, r.Y + 0.8f * s, r.Right - rad, r.Y + 0.8f * s);
            float pad = (sc.Overview ? 10 : 8) * u, lh = (sc.Overview ? 40 : 34) * u; var well = new RectangleF(r.X + pad, r.Y + pad, r.Width - pad * 2, r.Height - pad - lh);
            using (var p = Glass.Round(well, 8 * u)) { using (var f = new SolidBrush(Color.FromArgb(160, 2, 3, 6))) g.FillPath(f, p); using (var rim = new Pen(Color.FromArgb(20, 255, 255, 255), Math.Max(1f, s * 0.8f))) g.DrawPath(rim, p); }
            var label = new RectangleF(well.X, well.Bottom, well.Width, lh); var ic = (sc.Overview ? 22 : 19) * u; float x = label.X + 2 * u;
            if (t.Icon != null) { g.DrawImage(t.Icon, new RectangleF(x, label.Y + (lh - ic) / 2, ic, ic)); x += ic + 8 * u; }
            if (t.It.flashing) { var d = 7 * u; using (var dot = new SolidBrush(Color.FromArgb(255, 255, 184, 76))) g.FillEllipse(dot, x, label.Y + (lh - d) / 2, d, d); x += d + 6 * u; }
            var room = new RectangleF(x, label.Y, label.Right - x - 26 * u, lh);
            using (var f = Glass.Font((sc.Overview ? 13.5f : 12.5f) * u, true)) Glass.Words(g, string.IsNullOrWhiteSpace(t.It.title) ? t.It.app : t.It.title, f, t.It.minimized ? Glass.Soft : Glass.Text, room);
        }
        t.Plate = b; t.PlateFor = size; t.PlateMin = t.It.minimized; return b;
    }

    /// Under Alt+Tab's tiles: the chosen window's app and its whole title, which a tile can only show the start of.
    static void Footer(Graphics g, SwScene sc, SwTile t, float a) {
        var f0 = sc.L.Footer; if (f0.Width <= 0) return; var dy = sc.PanelNow().Bottom - sc.L.Panel.Bottom; var r = sc.Grow(new RectangleF(f0.X, f0.Y + dy, f0.Width, f0.Height)); var s = sc.S * sc.Scale();
        var app = t.It.app ?? ""; var title = string.IsNullOrWhiteSpace(t.It.title) ? "" : t.It.title; if (title == app) title = "";
        var tail = t.It.minimized ? "  ·  minimised" : "";
        using (var fb = Glass.Font(13f * s, true)) using (var fr = Glass.Font(13f * s)) {
            float wa = app == "" ? 0 : Math.Min(Glass.Width(g, app, fb), r.Width * 0.4f), wt = Glass.Width(g, title + tail, fr), gap = app != "" && title + tail != "" ? 12 * s : 0;
            var total = Math.Min(r.Width, wa + gap + wt); var x = r.X + (r.Width - total) / 2;
            if (wa > 0) { Glass.Words(g, app, fb, Al(Glass.Text, a), new RectangleF(x, r.Y, wa, r.Height)); x += wa + gap; }
            if (gap > 0) using (var dot = new SolidBrush(Al(Glass.Dim, a))) g.FillEllipse(dot, x - gap / 2 - 1.5f * s, r.Y + r.Height / 2 - 1.5f * s, 3 * s, 3 * s);
            if (wt > 0) Glass.Words(g, title + tail, fr, Al(Glass.Soft, a), new RectangleF(x, r.Y, r.Right - x, r.Height));
        }
    }

    /// Win+Tab: the search line at the top. What you type finds windows by their title or app.
    static void SearchLine(Graphics g, SwScene sc, float a) {
        var r = sc.L.Search; if (r.Width <= 0) return; var s = sc.S; r.Y += sc.Calm ? 0 : (1 - SwScene.Ease(sc.T / 0.22f)) * -10 * s;
        Glass.Panel(g, r, r.Height / 2, s, (int)(224 * a), true);
        var c = new PointF(r.X + 26 * s, r.Y + r.Height / 2); using (var pen = new Pen(Al(Glass.Soft, a), 1.8f * s) { StartCap = LineCap.Round, EndCap = LineCap.Round }) { g.DrawEllipse(pen, c.X - 7 * s, c.Y - 7 * s, 11 * s, 11 * s); g.DrawLine(pen, c.X + 2.6f * s, c.Y + 2.6f * s, c.X + 7 * s, c.Y + 7 * s); }
        var shown = sc.Tiles.Count; var count = sc.Filter == "" ? (shown == 1 ? "1 window" : shown + " windows") : shown + " of " + sc.Total;
        using (var f = Glass.Font(15 * s)) using (var fs = Glass.Font(12.5f * s)) {
            var cw = Glass.Width(g, count, fs); Glass.Words(g, count, fs, Al(Glass.Dim, a), new RectangleF(r.Right - cw - 20 * s, r.Y, cw, r.Height));
            var tr = new RectangleF(r.X + 46 * s, r.Y, r.Width - 70 * s - cw, r.Height);
            if (sc.Filter == "") Glass.Words(g, "Type to find a window", f, Al(Glass.Dim, a), tr);
            else { Glass.Words(g, sc.Filter, f, Al(Glass.Text, a), tr); var w = Math.Min(tr.Width, Glass.Width(g, sc.Filter, f) - 2 * s); using (var caret = new SolidBrush(Al(Glass.Accent, a))) g.FillRectangle(caret, tr.X + w, r.Y + r.Height * 0.28f, Math.Max(1.5f, 1.5f * s), r.Height * 0.44f); }
        }
    }
    static void Hint(Graphics g, SwScene sc, float a) {
        var s = sc.S; var t = "Click or Enter to switch  ·  Delete closes a window  ·  Esc to go back"; var bottom = sc.Mon.Work.Bottom - sc.Mon.Rect.Y - 20 * s;
        using (var f = Glass.Font(12.5f * s)) { var w = Glass.Width(g, t, f) + 32 * s; var h = 30 * s; var r = new RectangleF((sc.Mon.Rect.Width - w) / 2, bottom - h, w, h); if (r.Y < sc.L.Panel.Bottom + 8 * s) return; Glass.Panel(g, r, h / 2, s, (int)(170 * a), false); Glass.Words(g, t, f, Al(Glass.Dim, a), r, StringAlignment.Center); }
    }
    static void Empty(Graphics g, SwScene sc, float a) {
        var t = sc.Filter != "" ? "No open window matches \u201C" + sc.Filter + "\u201D" : "No windows are open"; var p = sc.Overview ? sc.L.Panel : sc.Grow(sc.PanelNow());
        using (var f = Glass.Font(15 * sc.S, true)) Glass.Words(g, t, f, Al(Glass.Soft, a), p, StringAlignment.Center);
    }

    /// For checks: a made-up window picture, light or dark, with a title bar and lines of "content", so the look can be judged.
    static void Fake(Graphics g, RectangleF r, SwTile t, float a) {
        var seed = (int)(t.It.hwnd % 7); bool dark = seed % 3 == 0; var hue = new[] { Color.FromArgb(58, 120, 255), Color.FromArgb(230, 90, 60), Color.FromArgb(40, 170, 110), Color.FromArgb(170, 90, 230), Color.FromArgb(240, 170, 40), Color.FromArgb(30, 160, 200), Color.FromArgb(220, 60, 140) }[seed];
        var k = r.Height / 300f; var body = dark ? Color.FromArgb(32, 34, 40) : Color.FromArgb(246, 247, 250); var mk = t.It.minimized ? 0.86f : 1;
        using (var b = new SolidBrush(Al(body, a * mk))) g.FillRectangle(b, r);
        using (var b = new SolidBrush(Al(dark ? Color.FromArgb(24, 25, 30) : Color.FromArgb(226, 230, 238), a * mk))) g.FillRectangle(b, r.X, r.Y, r.Width, 26 * k);
        using (var b = new SolidBrush(Al(hue, a * mk))) { g.FillRectangle(b, r.X + 14 * k, r.Y + 44 * k, r.Width * 0.3f, 34 * k); g.FillRectangle(b, r.X + 14 * k, r.Bottom - 70 * k, r.Width * 0.55f, 46 * k); }
        using (var b = new SolidBrush(Al(dark ? Color.FromArgb(70, 74, 84) : Color.FromArgb(205, 210, 220), a * mk))) for (int i = 0; i < 6; i++) g.FillRectangle(b, r.X + 14 * k, r.Y + (96 + i * 20) * k, (r.Width - 28 * k) * (0.45f + (i * 37 % 50) / 100f), 9 * k);
    }

    // ---- a picture for checks (never shown)
    /// q: out, n (windows), titles [], minimized [indexes], live [indexes Windows has a picture of; the rest show their icon], scale,
    /// overview, sel, hover, hoverClose, filter, w/h (the screen, in real pixels), work {x,y,w,h}, t (ms since it appeared; none:
    /// settled), out_ms (ms into switching away), going + goingT (a tile sinking away, 0..1), calm, frames (to time drawing).
    /// Answers where things landed, and how long drawing one moment takes.
    public static object RenderFile(Dictionary<string, object> q) {
        var scale = (float)(q.ContainsKey("scale") ? Convert.ToDouble(q["scale"]) : 1.0); int W = q.ContainsKey("w") ? (int)Q.L(q, "w") : (int)(1920 * scale), H = q.ContainsKey("h") ? (int)Q.L(q, "h") : (int)(1080 * scale);
        var wk = q.ContainsKey("work") ? q["work"] as Dictionary<string, object> : null; var work = wk == null ? new Rectangle(0, 0, W, H - (int)(56 * scale)) : new Rectangle((int)Q.L(wk, "x"), (int)Q.L(wk, "y"), (int)Q.L(wk, "w"), (int)Q.L(wk, "h"));
        var mon = new SnipMon { Rect = new Rectangle(0, 0, W, H), Work = work, Scale = scale, Primary = true };
        var titles = Strs(q, "titles"); int n = q.ContainsKey("n") ? (int)Q.L(q, "n") : titles.Count; var mins = Ints(q, "minimized"); var live = q.ContainsKey("live") ? Ints(q, "live") : null;
        string[] apps = { "Notepad", "Command Prompt", "Registry Editor", "Task Manager", "Remote Desktop Connection", "Character Map", "Microsoft Management Console", "Windows PowerShell" };
        string[] exes = { @"C:\Windows\System32\notepad.exe", @"C:\Windows\System32\cmd.exe", @"C:\Windows\regedit.exe", @"C:\Windows\System32\Taskmgr.exe", @"C:\Windows\System32\mstsc.exe", @"C:\Windows\System32\charmap.exe", @"C:\Windows\System32\mmc.exe", @"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" };
        var items = Enumerable.Range(0, n).Select(i => new SwitchItem { hwnd = 1000 + i, title = i < titles.Count ? titles[i] : "Window " + (i + 1), app = apps[i % apps.Length], exe = exes[i % exes.Length], minimized = mins.Contains(i), flashing = Ints(q, "flashing").Contains(i) }).ToList();
        var filter = Q.S(q, "filter"); var shownItems = items.Where(i => i.Matches(filter)).ToList();
        var sc = new SwScene { Mode = Q.B(q, "overview") ? "overview" : "alt", Mon = mon, S = scale, Filter = filter, Total = items.Count, Calm = Q.B(q, "calm"), Sel = q.ContainsKey("sel") ? (int)Q.L(q, "sel") : Math.Min(1, Math.Max(0, shownItems.Count - 1)), Hover = q.ContainsKey("hover") ? (int)Q.L(q, "hover") : -1, HoverClose = Q.B(q, "hoverClose") };
        var icons = new Dictionary<string, Bitmap>(StringComparer.OrdinalIgnoreCase);
        foreach (var it in shownItems) { int i = items.IndexOf(it); sc.Tiles.Add(new SwTile { It = it, Live = live == null ? !it.minimized : live.Contains(i), Src = new SizeF(new[] { 1600, 1280, 1000, 1920, 800 }[i % 5], new[] { 1000, 900, 760, 1040, 820 }[i % 5]), Icon = IconOf(it.exe, IntPtr.Zero, icons) }); }
        Lay(sc, true);
        if (sc.Overview) sc.Tint = Tint(mon.Rect.Size, scale); else { sc.Glass = GlassFor(sc.L.Panel.Size, scale); sc.GlassFor = sc.L.Panel.Size; }
        SettleTo(sc, q.ContainsKey("t") ? (float)(Q.L(q, "t") / 1000.0) : 3);
        if (q.ContainsKey("going")) { var gi = (int)Q.L(q, "going"); if (gi >= 0 && gi < sc.Tiles.Count) sc.Tiles[gi].Going = (float)(q.ContainsKey("goingT") ? Convert.ToDouble(q["goingT"]) : 0.5); }
        if (q.ContainsKey("out_ms")) sc.Out = (float)(Q.L(q, "out_ms") / 1000.0 / 0.19);
        using (var b = new Bitmap(W, H, PixelFormat.Format32bppPArgb)) using (var g = Graphics.FromImage(b)) {
            Desk(g, mon); int frames = q.ContainsKey("frames") ? Math.Max(1, (int)Q.L(q, "frames")) : 1; var sw = new Stopwatch();
            using (var layer = new Bitmap(W, H, PixelFormat.Format32bppPArgb)) using (var lg = Graphics.FromImage(layer)) {
                for (int f = 0; f < frames; f++) { lg.CompositingMode = CompositingMode.SourceCopy; lg.Clear(Color.Transparent); lg.CompositingMode = CompositingMode.SourceOver; sw.Start(); Render(lg, sc, false); lg.Flush(FlushIntention.Sync); sw.Stop(); }
                g.DrawImageUnscaled(layer, 0, 0);
            }
            var o = Q.S(q, "out"); if (o != "") Glass.Png(b, o);
            Func<RectangleF, object> box = r => new { x = r.X, y = r.Y, w = r.Width, h = r.Height };
            var res = new { w = W, h = H, panel = box(sc.Overview ? sc.L.Panel : sc.Grow(sc.PanelNow())), search = box(sc.L.Search), cards = sc.Tiles.Select(t => box(TileRect(sc, t))).ToList(), wells = sc.Tiles.Select(t => box(Fit(t, Well(sc, t, TileRect(sc, t))))).ToList(), closes = sc.Tiles.Select(t => box(CloseRect(sc, t, TileRect(sc, t)))).ToList(), light = box(new RectangleF(sc.Hx.X, sc.Hy.X, sc.Hw.X, sc.Hh.X)), sel = sc.Sel, columns = sc.L.Columns, k = sc.L.K, shown = sc.Tiles.Count, ms = sw.Elapsed.TotalMilliseconds / frames, alpha = sc.Alpha(), scaleNow = sc.Scale(), icons = sc.Tiles.Count(t => t.Icon != null), titles = sc.Tiles.Select(t => t.It.title).ToList() };
            foreach (var t in sc.Tiles) if (t.Plate != null) t.Plate.Dispose(); foreach (var i in icons.Values) if (i != null) i.Dispose(); if (sc.Glass != null) sc.Glass.Dispose(); if (sc.Tint != null) sc.Tint.Dispose();
            return res;
        }
    }
    /// Runs the springs as the live view would, from the moment it appeared up to t seconds, at 120 steps a second.
    public static void SettleTo(SwScene sc, float t) { sc.T = 0; sc.Pop.Jump(sc.Calm ? 1 : SwScene.POP0); for (float x = 0; x < t; x += 1 / 120f) { sc.T = x; Step(sc, 1 / 120f); } sc.T = t; }
    static List<string> Strs(Dictionary<string, object> q, string k) { var l = q.ContainsKey(k) ? q[k] as System.Collections.ArrayList : null; return l == null ? new List<string>() : l.Cast<object>().Select(Convert.ToString).ToList(); }
    static HashSet<int> Ints(Dictionary<string, object> q, string k) { var l = q.ContainsKey(k) ? q[k] as System.Collections.ArrayList : null; return l == null ? new HashSet<int>() : new HashSet<int>(l.Cast<object>().Select(Convert.ToInt32)); }

    /// A made-up desktop under the switcher in checks: a dark wallpaper with soft light, two windows and the bar's strip.
    static void Desk(Graphics g, SnipMon m) {
        var r = m.Rect; Glass.Smooth(g); var k = m.Scale;
        using (var w = new LinearGradientBrush(r, Color.FromArgb(24, 40, 74), Color.FromArgb(64, 28, 58), 35f)) g.FillRectangle(w, r);
        using (var p = new GraphicsPath()) { p.AddEllipse(r.Width * .5f, r.Height * .05f, r.Width * .6f, r.Height * .8f); using (var pb = new PathGradientBrush(p) { CenterColor = Color.FromArgb(120, 120, 170, 255), SurroundColors = new[] { Color.FromArgb(0, 0, 0, 0) } }) g.FillPath(pb, p); }
        foreach (var w in new[] { new RectangleF(140 * k, 90 * k, 1100 * k, 720 * k), new RectangleF(900 * k, 260 * k, 860 * k, 600 * k) }) {
            using (var p = Glass.Round(w, 8 * k)) using (var f = new SolidBrush(Color.FromArgb(242, 244, 248))) g.FillPath(f, p);
            using (var t = new SolidBrush(Color.FromArgb(224, 228, 236))) g.FillRectangle(t, w.X, w.Y + 8 * k, w.Width, 30 * k);
            using (var line = new SolidBrush(Color.FromArgb(206, 211, 220))) for (int i = 0; i < 12; i++) g.FillRectangle(line, w.X + 24 * k, w.Y + 70 * k + i * 30 * k, (w.Width - 48 * k) * (0.5f + (i * 37 % 50) / 100f), 11 * k);
        }
        using (var bar = new SolidBrush(Color.FromArgb(200, 8, 10, 16))) g.FillRectangle(bar, 0, m.Work.Bottom, r.Width, r.Bottom - m.Work.Bottom);
    }

    // ---- shared by the live view and checks
    /// Lays the tiles out (again): where each goes, where the light goes, and the glass round them. first: everything starts there.
    public static void Lay(SwScene sc, bool first) {
        var m = sc.Mon; var area = new RectangleF(m.Work.X - m.Rect.X, m.Work.Y - m.Rect.Y, m.Work.Width, m.Work.Height);
        sc.L = SwitchLayout.Lay(sc.Tiles.Count, area, sc.S, sc.Overview);
        int stagger = 0;
        for (int i = 0; i < sc.Tiles.Count; i++) {
            var t = sc.Tiles[i]; t.Target = sc.L.Cards[i];
            if (!t.Placed || first) { t.X.Jump(t.Target.X); t.Y.Jump(t.Target.Y); t.W.Jump(t.Target.Width); t.H.Jump(t.Target.Height); t.Placed = true; if (first) t.Born = Math.Min(0.08f, stagger++ * 0.01f); else t.Born = sc.T; }
        }
        if (first) { var p = sc.L.Panel; sc.Px.Jump(p.X); sc.Py.Jump(p.Y); sc.Pw.Jump(p.Width); sc.Ph.Jump(p.Height); }
        if (sc.Sel >= sc.Tiles.Count) sc.Sel = Math.Max(0, sc.Tiles.Count - 1);
        if (sc.Tiles.Count > 0 && (!sc.HiPlaced || first)) { var c = sc.L.Cards[sc.Sel]; sc.Hx.Jump(c.X); sc.Hy.Jump(c.Y); sc.Hw.Jump(c.Width); sc.Hh.Jump(c.Height); sc.HiPlaced = true; }
    }
    /// One step of every spring. Answers whether anything is still moving.
    public static bool Step(SwScene sc, float dt) {
        bool moving = false; var calm = sc.Calm;
        if (calm) sc.Pop.Jump(1); else { sc.Pop.Step(1, 330, 0.58f, dt); if (!sc.Pop.Rest(1, 0.002f)) moving = true; }
        foreach (var t in sc.Tiles) { var r = t.Target; moving |= Go(ref t.X, r.X, 420, 0.84f, dt, calm) | Go(ref t.Y, r.Y, 420, 0.84f, dt, calm) | Go(ref t.W, r.Width, 420, 0.9f, dt, calm) | Go(ref t.H, r.Height, 420, 0.9f, dt, calm); }
        foreach (var t in sc.Leaving.ToList()) { t.Going = calm ? 1 : Math.Min(1, t.Going + dt / 0.2f); if (t.Going >= 1) { sc.Leaving.Remove(t); if (t.Plate != null) t.Plate.Dispose(); t.Plate = null; } else moving = true; }
        if (sc.L != null) { var p = sc.L.Panel; moving |= Go(ref sc.Px, p.X, 380, 0.9f, dt, calm) | Go(ref sc.Py, p.Y, 380, 0.9f, dt, calm) | Go(ref sc.Pw, p.Width, 380, 0.9f, dt, calm) | Go(ref sc.Ph, p.Height, 380, 0.9f, dt, calm); }
        if (sc.Tiles.Count > 0 && sc.Sel >= 0 && sc.Sel < sc.Tiles.Count) { var c = sc.Tiles[sc.Sel].Target; moving |= Go(ref sc.Hx, c.X, 640, 0.78f, dt, calm) | Go(ref sc.Hy, c.Y, 640, 0.78f, dt, calm) | Go(ref sc.Hw, c.Width, 640, 0.86f, dt, calm) | Go(ref sc.Hh, c.Height, 640, 0.86f, dt, calm); }
        if (!calm && (sc.T < 0.3f || sc.Tiles.Any(t => sc.T - t.Born < 0.22f))) moving = true;
        return moving;
    }
    static bool Go(ref Spring s, float to, float k, float z, float dt, bool calm) { if (calm) { s.Jump(to); return false; } s.Step(to, k, z, dt); if (s.Rest(to, 0.3f)) { s.Jump(to); return false; } return true; }

    /// Alt+Tab's glass, drawn once at its size (with room for its shadow) and kept until the size changes.
    public static Bitmap GlassFor(SizeF panel, float s) {
        var m = Margin(s); var b = new Bitmap((int)Math.Ceiling(panel.Width + m * 2), (int)Math.Ceiling(panel.Height + m * 2), PixelFormat.Format32bppPArgb);
        using (var g = Graphics.FromImage(b)) { Glass.Smooth(g); PanelGlass(g, new RectangleF(m, m, panel.Width, panel.Height), 22 * s, s, 1); }
        return b;
    }
    /// Win+Tab's backdrop: the desktop dimmed deep, darker towards the bottom, with the bar's blue light faint at the top.
    public static Bitmap Tint(Size size, float s) {
        var b = new Bitmap(size.Width, size.Height, PixelFormat.Format32bppPArgb);
        using (var g = Graphics.FromImage(b)) {
            using (var f = new LinearGradientBrush(new Rectangle(0, 0, size.Width, size.Height), Color.FromArgb(222, 8, 11, 19), Color.FromArgb(238, 3, 4, 8), 90f)) g.FillRectangle(f, 0, 0, size.Width, size.Height);
            using (var p = new GraphicsPath()) { p.AddEllipse(-size.Width * 0.1f, -size.Height * 0.55f, size.Width * 1.2f, size.Height * 0.9f); using (var pb = new PathGradientBrush(p) { CenterColor = Color.FromArgb(30, 96, 156, 255), SurroundColors = new[] { Color.FromArgb(0, 96, 156, 255) } }) g.FillPath(pb, p); }
        }
        return b;
    }

    /// An app's picture, sharp at any scaling: Windows' own picture maker for the program (as the launcher's), else the window's icon.
    public static string IconKey(string exe, IntPtr hwnd) { return string.IsNullOrEmpty(exe) ? "#" + hwnd.ToInt64() : exe; }
    public static Bitmap IconOf(string exe, IntPtr hwnd, Dictionary<string, Bitmap> cache) {
        var key = IconKey(exe, hwnd); Bitmap b;
        if (cache.TryGetValue(key, out b)) return b;
        b = null;
        if (!string.IsNullOrEmpty(exe)) try {
            var it = A.Item(exe);
            if (it != null) try {
                var gid = A.IID_ImageFactory; IntPtr pf; var unk = Marshal.GetIUnknownForObject(it);
                try {
                    if (Marshal.QueryInterface(unk, ref gid, out pf) == 0) {
                        var fac = (A.IShellItemImageFactory)Marshal.GetObjectForIUnknown(pf); Marshal.Release(pf);
                        try { IntPtr bmp; if (fac.GetImage(new A.SIZE { cx = 96, cy = 96 }, A.SIIGBF_ICONONLY | A.SIIGBF_BIGGERSIZEOK, out bmp) == 0 && bmp != IntPtr.Zero) { try { var png = AppIcons.Png(bmp); if (png != null) using (var ms = new System.IO.MemoryStream(png)) using (var src = new Bitmap(ms)) b = new Bitmap(src); } finally { A.DeleteObject(bmp); } } }
                        finally { A.Free(fac); }
                    }
                } finally { Marshal.Release(unk); }
            } finally { A.Free(it); }
        } catch { b = null; }
        if (b == null && hwnd != IntPtr.Zero) {
            IntPtr r, ic = IntPtr.Zero;
            if (N.SendMessageTimeout(hwnd, 0x7F /* WM_GETICON */, (IntPtr)1 /* big */, IntPtr.Zero, 0x2 /* abort if hung */, 60, out r) != IntPtr.Zero) ic = r;
            if (ic == IntPtr.Zero && N.SendMessageTimeout(hwnd, 0x7F, (IntPtr)2 /* small, as the app made it */, IntPtr.Zero, 0x2, 60, out r) != IntPtr.Zero) ic = r;
            if (ic == IntPtr.Zero) ic = GetClassLongPtr(hwnd, -14 /* GCLP_HICON */);
            if (ic != IntPtr.Zero) try { using (var i = Icon.FromHandle(ic)) b = i.ToBitmap(); } catch { b = null; }
        }
        cache[key] = b; return b;
    }
    [DllImport("user32", EntryPoint = "GetClassLongPtrW")] static extern IntPtr GetClassLongPtr(IntPtr h, int i);
}

/// The live window: see-through (layered: our own pixels, see-through where we drew nothing), on top, never taking the keyboard.
class SwForm : Form {
    readonly SwitcherView v; SwScene sc; readonly System.Windows.Forms.Timer frame = new System.Windows.Forms.Timer { Interval = 8 };
    readonly Stopwatch watch = new Stopwatch(); double last; bool visible, armed, told, ticking; /* armed: on the screen at nothing (alpha 0), its first picture in it, waiting to be revealed */ long pressed; readonly Dictionary<string, Bitmap> icons = new Dictionary<string, Bitmap>(StringComparer.OrdinalIgnoreCase);
    IntPtr memDc, dib, bits, oldBmp; Bitmap surface; Graphics sg; Size surfaceSize; Rectangle drawn; bool full = true;
    readonly Dictionary<Size, Bitmap> tints = new Dictionary<Size, Bitmap>(); double firstMs; string primed;
    readonly Dictionary<string, Bitmap> plates = new Dictionary<string, Bitmap>(); Bitmap glassKept; SizeF glassKeptFor; float glassKeptS; /* from earlier sessions, so the next Alt+Tab's first picture is mostly copies */ /* what the picture waiting in the hidden window shows (Sig), or null */

    public SwForm(SwitcherView v) {
        this.v = v; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None; Text = "Window switcher";
        frame.Tick += (s, e) => Frame();
    }
    /// Made ready before it is ever needed: a picture surface (no memory is touched until it is drawn in). Win+Tab's backdrop is made the
    /// first time it opens (a screen-sized picture: 9 MB at 1080p, 33 MB at 4K, for something used far less than Alt+Tab).
    public void Warm() { try { foreach (var m in Frozen.Monitors()) Surface(m.Rect.Size); } catch (Exception x) { Core.Log("switcher warm: " + x.Message); } }
    byte alphaNow; /* the alpha last given to Windows */
    public object Diag() {
        var h = Handle; var above = new List<string>(); int n = 0;
        for (var w = GetWindow(h, 3 /* GW_HWNDPREV: the windows above it */); w != IntPtr.Zero && n < 40; w = GetWindow(w, 3), n++) { if (!N.IsWindowVisible(w)) continue; var t = new System.Text.StringBuilder(80); GetWindowText(w, t, 80); N.RECT r; K.GetWindowRect(w, out r); above.Add(t + " [" + r.L + "," + r.T + "," + r.R + "," + r.B + "]"); }
        return new { visible, armed, shownOnScreen = N.IsWindowVisible(h), alpha = alphaNow, topmost = (GetWindowLong(h, -20) & 8) != 0, above, thumbs = sc == null ? 0 : sc.Tiles.Count(t => t.Thumb != IntPtr.Zero) };
    }
    [DllImport("user32")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
    [DllImport("user32")] static extern int GetWindowLong(IntPtr h, int i);
    /// At rest (Host.Rest): the screen-sized pictures go while nothing shows; the next time they are made again at once.
    public void Rest() { if (sc != null || visible) return; FreeSurface(); foreach (var b in tints.Values) b.Dispose(); tints.Clear(); foreach (var b in plates.Values) b.Dispose(); plates.Clear(); if (glassKept != null) { glassKept.Dispose(); glassKept = null; } }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80000 /* layered */ | 0x80 /* tool window: never on the bar or in Alt+Tab */ | 0x8 /* topmost */ | 0x08000000 /* never takes the keyboard */; return p; } }
    protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); int off = 1; DwmSetWindowAttribute(Handle, 3 /* DWMWA_TRANSITIONS_FORCEDISABLED */, ref off, 4); } /* Windows' own fade when a window shows or hides never plays on it: its own springs are the motion */
    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x21 /* WM_MOUSEACTIVATE */) { m.Result = (IntPtr)3 /* MA_NOACTIVATE */; return; }
        if (m.Msg == 0x02E0 /* WM_DPICHANGED: we are in real pixels already */) return;
        if (m.Msg == 0x007E /* WM_DISPLAYCHANGE */ && sc != null) v.Owner.FromView("cancel", 0);
        base.WndProc(ref m);
    }

    // ---- the switcher's news (from the desktop's thread)
    public void Apply(SwitcherSnap s, bool show) {
        try {
            if (sc == null || sc.Out >= 0 || sc.Mode != s.Mode) { Drop(); Begin(s); }
            else Change(s);
            if (show && !visible) Show_();
            else if (visible) Kick();
            else Prime();
            if (sc != null && sc.Tiles.Any(t => t.NeedsIcon)) { var at = sc; BeginInvoke((Action)(() => Icons(at))); } /* icons never seen before come just after (one at a time, so showing never waits on them) */
        } catch (Exception x) { Core.Log("switcher view: " + x); }
    }

    /// A new session: the screen it goes on, its tiles and their pictures, laid out at once (shown a moment later for Alt+Tab).
    void Begin(SwitcherSnap s) {
        sessions++; tShown = 0; var mon = Screen_(); var scale = Math.Max(1, mon.Scale);
        sc = new SwScene { Mode = s.Mode, Mon = mon, S = scale, Sel = s.Sel, Filter = s.Filter, Total = s.Total, Calm = s.Calm, Plates = plates }; sc.Pop.Jump(sc.Calm ? 1 : SwScene.POP0);
        foreach (var it in s.Items) sc.Tiles.Add(NewTile(it));
        SwitcherView.Lay(sc, true); v.Laid(sc.L.Columns); pressed = s.Pressed; told = false;
        if (sc.Overview) { Bitmap t; var size = mon.Rect.Size; if (!tints.TryGetValue(size, out t)) tints[size] = t = SwitcherView.Tint(size, scale); sc.Tint = t; }
        else if (glassKept != null && glassKeptFor == sc.L.Panel.Size && glassKeptS == scale) { sc.Glass = glassKept; sc.GlassFor = glassKeptFor; glassKept = null; } /* the same size as last time: the same glass */
        else { sc.Glass = SwitcherView.GlassFor(sc.L.Panel.Size, scale); sc.GlassFor = sc.L.Panel.Size; }
        Surface(mon.Rect.Size);
        foreach (var t in sc.Tiles) Thumb(t);
    }
    SwTile NewTile(SwitchItem it) { Bitmap b; var k = SwitcherView.IconKey(it.exe, (IntPtr)it.hwnd); var known = icons.TryGetValue(k, out b); return new SwTile { It = it, Icon = b, NeedsIcon = !known }; } /* only icons already known: a new one comes just after (Icons) */

    /// The same session, changed: the choice moved, a search narrowed the tiles, or a window went.
    void Change(SwitcherSnap s) {
        sc.Filter = s.Filter; sc.Total = s.Total; sc.Calm = s.Calm;
        var keep = new HashSet<long>(s.Items.Select(i => i.hwnd)); var had = sc.Tiles.ToDictionary(t => t.It.hwnd);
        foreach (var t in sc.Tiles.Where(t => !keep.Contains(t.It.hwnd)).ToList()) { t.Going = 0; t.Target = t.Now(); sc.Leaving.Add(t); Unthumb(t); }
        sc.Tiles = s.Items.Select(i => { SwTile t; if (had.TryGetValue(i.hwnd, out t)) { t.It.closing = i.closing; return t; } var n = NewTile(i); Thumb(n); return n; }).ToList();
        var size = sc.L.Panel.Size; sc.Sel = s.Sel; SwitcherView.Lay(sc, false); v.Laid(sc.L.Columns);
        if (!sc.Overview && size != sc.L.Panel.Size) { if (sc.Glass != null) sc.Glass.Dispose(); sc.Glass = SwitcherView.GlassFor(sc.L.Panel.Size, sc.S); sc.GlassFor = sc.L.Panel.Size; }
    }

    /// Alt+Tab before it shows: its first picture drawn now, into the window while it is still hidden, so that showing it (a moment later,
    /// if Alt is still held) is only a flip: nothing is left to draw then. Drawn again only if something changed in between.
    void Prime() {
        if (sc == null || visible) return;
        full = true; sc.T = 0; firstMs = 0; SwitcherView.Step(sc, 0); Paint_(); primed = Sig();
        if (!armed && !sc.Overview) { var m = sc.Mon.Rect; Text = "Window switcher (ready)"; SetWindowPos(Handle, (IntPtr)(-1) /* topmost */, m.X, m.Y, m.Width, m.Height, 0x10 /* no activate */ | 0x40 /* show */); armed = true; } /* named apart while unseen, so checks can tell it from shown */
        if (armed) Thumbs(true); /* the windows' own pictures are put in place now too, at 1 of 255: Windows takes a few frames to start showing a live picture it was told to show (they came ~60 ms after the glass in Windows Sandbox), and only a change of opacity once it is */
        /* Alt+Tab: shown now, but at nothing (its picture goes to Windows at alpha 0, its windows' pictures stay hidden), so revealing it once
           Alt has been held long enough (SwitchMachine.DELAY) is only a change of alpha: Windows composes that on its next frame, where a
           window shown from hidden takes a few frames more. A quick Alt+Tab never reveals it: nothing is ever seen. */
    }
    /// What a picture shows: which tiles, which is chosen, what was typed.
    string Sig() { return sc == null ? "" : sc.Mode + "|" + sc.Sel + "|" + sc.Filter + "|" + sc.Calm + "|" + string.Join(",", sc.Tiles.Select(t => t.It.hwnd + (t.It.closing ? "x" : "") + (t.Plate == null ? "?" : ""))); }
    void Show_() {
        var m = sc.Mon.Rect; sc.T = 0; last = 0; watch.Restart(); visible = true; bool drawn_ = false;
        if (primed == null || primed != Sig()) { full = true; firstMs = 0; SwitcherView.Step(sc, 0); Paint_(); drawn_ = true; } /* the first picture is ready before the window shows: it never flashes empty */
        primed = null; Thumbs();
        if (armed) { if (!drawn_) Reveal((byte)(sc.Overview ? Math.Max(0, Math.Min(255, sc.Alpha() * 255)) : 255)); } /* already on the screen at nothing: only revealed (its picture is not sent again) */
        else SetWindowPos(Handle, (IntPtr)(-1) /* topmost */, m.X, m.Y, m.Width, m.Height, 0x10 /* no activate */ | 0x40 /* show */);
        if (armed) Text = "Window switcher"; armed = false;
        tShown = Switcher.Clock.ElapsedMilliseconds; tFirst = 0;
        if (!told) { told = true; v.Owner.Shown(sc.Mode, Switcher.Clock.ElapsedMilliseconds - pressed, sc.Tiles.Count, firstMs); }
        Kick();
    }
    long tShown, tFirst; int sessions; /* diagnostics for the log: when it showed, and when its first frame after that went to Windows */
    /// Icons not known yet, one a turn: each tile's plate is drawn again with it (a minimised window's well shows it too).
    void Icons(SwScene at) {
        if (sc != at) return; var t = sc.Tiles.Concat(sc.Leaving).FirstOrDefault(x => x.NeedsIcon); if (t == null) return;
        t.NeedsIcon = false; t.Icon = SwitcherView.IconOf(t.It.exe, (IntPtr)t.It.hwnd, icons);
        if (t.Icon != null) { if (t.Plate != null) t.Plate.Dispose(); t.Plate = null; if (visible) Kick(); else if (primed != null) Prime(); }
        if (sc.Tiles.Any(x => x.NeedsIcon)) BeginInvoke((Action)(() => Icons(at)));
    }
    void Kick() { if (sc != null && !frame.Enabled) { last = watch.Elapsed.TotalSeconds - 1 / 120.0; frame.Start(); Fine(true); } }
    void Fine(bool on) { if (on == ticking) return; ticking = on; if (on) timeBeginPeriod(1); else timeEndPeriod(1); } /* finer timer steps only while something moves */

    /// Switching away (hwnd: the window chosen) or cancelling (0).
    public void Away(long hwnd) {
        if (sc == null) return;
        if (!visible || sc.Calm || watch.Elapsed.TotalSeconds < 0.15) { Drop(); return; } /* seen only a moment (Alt let go just past the wait, a quick Alt+Tab): gone at once, with no leaving motion to be seen */
        sc.Out = 0; sc.OutTo = hwnd; sc.OutRect = RectangleF.Empty;
        if (hwnd != 0) { var r = Where((IntPtr)hwnd); if (!r.IsEmpty) { r.Offset(-sc.Mon.Rect.X, -sc.Mon.Rect.Y); if (r.IntersectsWith(new Rectangle(Point.Empty, sc.Mon.Rect.Size))) sc.OutRect = r; } }
        Kick();
    }

    /// One frame: the springs move by the real time since the last one, the picture is drawn where it changed, and the windows'
    /// own pictures are moved with it.
    void Frame() {
        if (sc == null) { frame.Stop(); Fine(false); return; }
        var now = watch.Elapsed.TotalSeconds; var dt = (float)Math.Min(1 / 30.0, Math.Max(0, now - last)); last = now; sc.T += dt;
        var moving = SwitcherView.Step(sc, dt);
        if (sc.Out >= 0) { sc.Out += dt / sc.OutFor; moving = true; if (sc.Out >= 1) { Drop(); return; } }
        Paint_(); Thumbs();
        if (tFirst == 0 && tShown > 0) { tFirst = Switcher.Clock.ElapsedMilliseconds; if (sessions <= 12) Core.Log("switcher view: time " + sessions + ": shown " + (tShown - pressed) + " ms after the key, its first frame after that " + (tFirst - pressed) + " ms"); }
        if (!moving) { frame.Stop(); Fine(false); }
    }

    void Paint_() {
        var t0 = Stopwatch.GetTimestamp(); var size = sc.Mon.Rect.Size; Rectangle area;
        if (sc.Overview) area = new Rectangle(Point.Empty, size);
        else { var p = sc.Grow(sc.PanelNow()); var m = SwitcherView.Margin(sc.S) + 14 * sc.S; p.Inflate(m, m); area = Rectangle.Round(p); area.Intersect(new Rectangle(Point.Empty, size)); }
        var dirty = full ? new Rectangle(Point.Empty, size) : Rectangle.Union(area, drawn); drawn = area; /* all of it cleared when full, but only the glass drawn: the next frames redraw only that */
        sg.SetClip(dirty); sg.CompositingMode = CompositingMode.SourceCopy; sg.Clear(Color.Transparent); sg.CompositingMode = CompositingMode.SourceOver;
        SwitcherView.Render(sg, sc, true); sg.ResetClip(); sg.Flush(FlushIntention.Sync);
        Push(dirty, (byte)(!visible ? 1 /* not revealed yet (armed, or hidden): 1 of 255, nothing to see, yet Windows keeps its picture ready to compose (at 0 it may not) */ : sc.Overview ? Math.Max(0, Math.Min(255, sc.Alpha() * 255)) : 255)); full = false;
        if (firstMs == 0) firstMs = (Stopwatch.GetTimestamp() - t0) * 1000.0 / Stopwatch.Frequency;
    }

    // ---- the windows' own pictures (Windows draws them over ours; we only say where)
    void Thumb(SwTile t) {
        IntPtr th; if (DwmRegisterThumbnail(Handle, (IntPtr)t.It.hwnd, out th) != 0) { t.Live = false; return; }
        t.Thumb = th; SZ z; DwmQueryThumbnailSourceSize(th, out z);
        N.RECT r, f; bool iconic = N.IsIconic((IntPtr)t.It.hwnd);
        t.Live = z.cx >= 120 && z.cy >= 90; /* a minimised window Windows kept no picture of is only its small title bar: the icon instead */
        t.Crop = new N.RECT { L = 0, T = 0, R = z.cx, B = z.cy };
        if (!iconic && K.GetWindowRect((IntPtr)t.It.hwnd, out r) && K.DwmGetWindowAttribute((IntPtr)t.It.hwnd, 9, out f, 16) == 0 && r.R > r.L && r.B > r.T) {
            double kx = z.cx / (double)(r.R - r.L), ky = z.cy / (double)(r.B - r.T); /* the invisible borders round Windows 11 windows are left out */
            t.Crop = new N.RECT { L = (int)Math.Round((f.L - r.L) * kx), T = (int)Math.Round((f.T - r.T) * ky), R = (int)Math.Round(z.cx - (r.R - f.R) * kx), B = (int)Math.Round(z.cy - (r.B - f.B) * ky) };
        }
        t.Src = new SizeF(Math.Max(1, t.Crop.R - t.Crop.L), Math.Max(1, t.Crop.B - t.Crop.T));
        if (!t.Live) { DwmUnregisterThumbnail(th); t.Thumb = IntPtr.Zero; }
        else { var p = new TP { flags = 8, visible = false }; DwmUpdateThumbnailProperties(th, ref p); }
    }
    void Unthumb(SwTile t) { if (t.Thumb != IntPtr.Zero) { DwmUnregisterThumbnail(t.Thumb); t.Thumb = IntPtr.Zero; } }
    void Thumbs(bool unseen = false) {
        var a = sc.Alpha(); var chosen = sc.Sel >= 0 && sc.Sel < sc.Tiles.Count ? sc.Tiles[sc.Sel] : null;
        foreach (var t in sc.Tiles) {
            if (t.Thumb == IntPtr.Zero) continue;
            var r = SwitcherView.TileRect(sc, t); var fit = SwitcherView.Fit(t, SwitcherView.Well(sc, t, r)); float op = (sc.Overview && sc.Out < 0 ? 1 : a) * sc.TileAlpha(t) * (t.It.minimized ? 0.86f : 1);
            if (sc.Out >= 0 && t == chosen && sc.OutTo == t.It.hwnd && !sc.OutRect.IsEmpty) { /* it flies to where the window is, and lands there */
                var e = SwScene.Ease(Math.Min(1, sc.Out / 0.85f)); var to = sc.OutRect;
                fit = new RectangleF(fit.X + (to.X - fit.X) * e, fit.Y + (to.Y - fit.Y) * e, fit.Width + (to.Width - fit.Width) * e, fit.Height + (to.Height - fit.Height) * e);
                op = sc.Out < 0.8f ? 1 : Math.Max(0, 1 - (sc.Out - 0.8f) / 0.2f);
            }
            var d = Rectangle.Round(fit); var p = new TP { flags = 1 | 2 | 4 | 8 | 0x10, dest = new N.RECT { L = d.Left, T = d.Top, R = d.Right, B = d.Bottom }, src = t.Crop, opacity = unseen ? (byte)1 : (byte)Math.Max(0, Math.Min(255, op * 255)), visible = (unseen || op > 0.004f) && d.Width > 2, clientOnly = false }; /* unseen: armed with the window, at 1 of 255 (nothing to see) */
            DwmUpdateThumbnailProperties(t.Thumb, ref p);
        }
    }

    /// Where a window really is on the screen now (or will be, once it comes back from minimised).
    static Rectangle Where(IntPtr h) {
        N.RECT f;
        if (!N.IsIconic(h)) { if (K.DwmGetWindowAttribute(h, 9, out f, 16) == 0) return Rectangle.FromLTRB(f.L, f.T, f.R, f.B); return Rectangle.Empty; }
        var wp = new WINDOWPLACEMENT { length = Marshal.SizeOf(typeof(WINDOWPLACEMENT)) }; if (!GetWindowPlacement(h, ref wp)) return Rectangle.Empty;
        if ((wp.flags & 2 /* WPF_RESTORETOMAXIMIZED */) != 0) { var m = K.Monitor(h); return Rectangle.FromLTRB(m.work.L, m.work.T, m.work.R, m.work.B); }
        return Rectangle.FromLTRB(wp.normal.L, wp.normal.T, wp.normal.R, wp.normal.B);
    }

    /// The screen it shows on: the one with the window in front, else the one with the pointer.
    static SnipMon Screen_() {
        var all = Frozen.Monitors(); var fg = N.GetForegroundWindow(); N.RECT f;
        if (fg != IntPtr.Zero && !N.IsIconic(fg) && K.DwmGetWindowAttribute(fg, 9, out f, 16) == 0) { var c = new Point(f.L + (f.R - f.L) / 2, f.T + (f.B - f.T) / 2); var m = all.FirstOrDefault(x => x.Rect.Contains(c)); if (m != null) return m; }
        var p = Cursor.Position; return all.FirstOrDefault(x => x.Rect.Contains(p)) ?? all.FirstOrDefault(x => x.Primary) ?? all.FirstOrDefault() ?? new SnipMon { Rect = new Rectangle(0, 0, 1920, 1080), Work = new Rectangle(0, 0, 1920, 1040) };
    }

    /// Hidden again, and every live picture let go.
    public void Drop() {
        if (frame.Enabled) frame.Stop(); Fine(false);
        if (sc != null) {
            foreach (var t in sc.Leaving) { Unthumb(t); if (t.Plate != null) t.Plate.Dispose(); }
            foreach (var t in sc.Tiles) { Unthumb(t); if (t.Plate == null) continue; var k = SwitcherView.PlateKey(sc, t); Bitmap old; if (plates.TryGetValue(k, out old) && old != t.Plate) old.Dispose(); plates[k] = t.Plate; t.Plate = null; } /* kept for next time */
            while (plates.Count > 48) { var k = plates.Keys.First(); plates[k].Dispose(); plates.Remove(k); }
            if (sc.Glass != null && !sc.Overview) { if (glassKept != null && glassKept != sc.Glass) glassKept.Dispose(); glassKept = sc.Glass; glassKeptFor = sc.GlassFor; glassKeptS = sc.S; } else if (sc.Glass != null) sc.Glass.Dispose();
            sc = null;
        }
        if (visible || armed) { visible = false; ShowWindow(Handle, 0); if (armed) Text = "Window switcher"; armed = false; }
        primed = null;
    }

    // ---- the hand
    int HitTile(Point p, out bool close) {
        close = false; if (sc == null || sc.L == null) return -1;
        for (int i = 0; i < sc.Tiles.Count; i++) { var r = SwitcherView.TileRect(sc, sc.Tiles[i]); if (!r.Contains(p)) continue; var x = SwitcherView.CloseRect(sc, sc.Tiles[i], r); x.Inflate(4 * sc.S, 4 * sc.S); close = x.Contains(p); return i; }
        return -1;
    }
    protected override void OnMouseMove(MouseEventArgs e) {
        if (sc == null || sc.Out >= 0) return; bool c; var i = HitTile(e.Location, out c);
        if (i != sc.Hover || c != sc.HoverClose) { sc.Hover = i; sc.HoverClose = c; Kick(); }
    }
    protected override void OnMouseLeave(EventArgs e) { if (sc != null && sc.Hover >= 0) { sc.Hover = -1; Kick(); } base.OnMouseLeave(e); }
    protected override void OnMouseDown(MouseEventArgs e) {
        if (sc == null || sc.Out >= 0) return; bool c; var i = HitTile(e.Location, out c);
        if (i < 0) { if (sc.Overview) v.Owner.FromView("cancel", 0); return; }
        var h = sc.Tiles[i].It.hwnd;
        if (e.Button == MouseButtons.Middle || e.Button == MouseButtons.Left && c) v.Owner.FromView("close", h);
        else if (e.Button == MouseButtons.Left) v.Owner.FromView("pick", h);
    }
    protected override void OnMouseWheel(MouseEventArgs e) { if (sc != null && sc.Out < 0) v.Owner.FromView("step", e.Delta > 0 ? -1 : 1); }

    // ---- the picture Windows shows for a layered window
    void Surface(Size size) {
        if (surface != null && surfaceSize == size) return;
        FreeSurface(); var screen = GetDC(IntPtr.Zero); memDc = CreateCompatibleDC(screen); ReleaseDC(IntPtr.Zero, screen);
        var bi = new BITMAPINFO { size = 40, width = size.Width, height = -size.Height, planes = 1, bitCount = 32 };
        dib = CreateDIBSection(memDc, ref bi, 0, out bits, IntPtr.Zero, 0); oldBmp = SelectObject(memDc, dib);
        surface = new Bitmap(size.Width, size.Height, size.Width * 4, PixelFormat.Format32bppPArgb, bits); sg = Graphics.FromImage(surface); surfaceSize = size; full = true;
    }
    void FreeSurface() { if (sg != null) sg.Dispose(); if (surface != null) surface.Dispose(); if (memDc != IntPtr.Zero) { SelectObject(memDc, oldBmp); DeleteObject(dib); DeleteDC(memDc); } sg = null; surface = null; memDc = IntPtr.Zero; }
    void Push(Rectangle dirty, byte alpha) {
        var pos = new POINT { x = sc.Mon.Rect.X, y = sc.Mon.Rect.Y }; var size = new SIZE { cx = surfaceSize.Width, cy = surfaceSize.Height }; var src = new POINT(); var blend = new BLEND { op = 0, flags = 0, alpha = alpha, format = 1 /* AC_SRC_ALPHA */ };
        var rc = new N.RECT { L = dirty.Left, T = dirty.Top, R = dirty.Right, B = dirty.Bottom }; alphaNow = alpha;
        var hp = GCHandle.Alloc(pos, GCHandleType.Pinned); var hs = GCHandle.Alloc(size, GCHandleType.Pinned); var hsrc = GCHandle.Alloc(src, GCHandleType.Pinned); var hb = GCHandle.Alloc(blend, GCHandleType.Pinned); var hr = GCHandle.Alloc(rc, GCHandleType.Pinned);
        try {
            var info = new ULWINFO { cbSize = Marshal.SizeOf(typeof(ULWINFO)), pptDst = hp.AddrOfPinnedObject(), psize = hs.AddrOfPinnedObject(), hdcSrc = memDc, pptSrc = hsrc.AddrOfPinnedObject(), pblend = hb.AddrOfPinnedObject(), dwFlags = 2 /* ULW_ALPHA */, prcDirty = hr.AddrOfPinnedObject() };
            if (!UpdateLayeredWindowIndirect(Handle, ref info)) { info.prcDirty = IntPtr.Zero; if (!UpdateLayeredWindowIndirect(Handle, ref info)) Core.Log("switcher: Windows would not take the picture (" + Marshal.GetLastWin32Error() + ")"); }
        } finally { hp.Free(); hs.Free(); hsrc.Free(); hb.Free(); hr.Free(); }
    }
    /// Only the window's alpha changes: Windows keeps the picture it has (no source given), so this costs next to nothing. Sending the whole
    /// screen-sized picture again to reveal it took about 90 ms in Windows Sandbox.
    void Reveal(byte alpha) {
        var blend = new BLEND { op = 0, flags = 0, alpha = alpha, format = 1 /* AC_SRC_ALPHA */ }; var hb = GCHandle.Alloc(blend, GCHandleType.Pinned); alphaNow = alpha;
        try { var info = new ULWINFO { cbSize = Marshal.SizeOf(typeof(ULWINFO)), pblend = hb.AddrOfPinnedObject(), dwFlags = 2 /* ULW_ALPHA */ }; if (!UpdateLayeredWindowIndirect(Handle, ref info)) { Core.Log("switcher: Windows would not change its alpha (" + Marshal.GetLastWin32Error() + "): the picture is sent again"); Push(new Rectangle(Point.Empty, sc.Mon.Rect.Size), alpha); } }
        finally { hb.Free(); }
    }
    protected override void Dispose(bool d) { if (d) { Drop(); Rest(); } base.Dispose(d); }

    [StructLayout(LayoutKind.Sequential)] struct POINT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential)] struct SZ { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] struct BLEND { public byte op, flags, alpha, format; }
    [StructLayout(LayoutKind.Sequential)] struct ULWINFO { public int cbSize; public IntPtr hdcDst, pptDst, psize, hdcSrc, pptSrc; public uint crKey; public IntPtr pblend; public uint dwFlags; public IntPtr prcDirty; }
    [StructLayout(LayoutKind.Sequential)] struct BITMAPINFO { public int size, width, height; public short planes, bitCount; public int compression, sizeImage, xppm, yppm, clrUsed, clrImportant; }
    [StructLayout(LayoutKind.Sequential)] struct TP { public int flags; public N.RECT dest, src; public byte opacity; [MarshalAs(UnmanagedType.Bool)] public bool visible; [MarshalAs(UnmanagedType.Bool)] public bool clientOnly; }
    [StructLayout(LayoutKind.Sequential)] struct WINDOWPLACEMENT { public int length, flags, show; public POINT min, max; public N.RECT normal; }
    [DllImport("dwmapi")] static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int value, int size);
    [DllImport("dwmapi")] static extern int DwmRegisterThumbnail(IntPtr dest, IntPtr src, out IntPtr thumb);
    [DllImport("dwmapi")] static extern int DwmUnregisterThumbnail(IntPtr thumb);
    [DllImport("dwmapi")] static extern int DwmUpdateThumbnailProperties(IntPtr thumb, ref TP p);
    [DllImport("dwmapi")] static extern int DwmQueryThumbnailSourceSize(IntPtr thumb, out SZ size);
    [DllImport("user32", SetLastError = true)] static extern bool UpdateLayeredWindowIndirect(IntPtr h, ref ULWINFO info);
    [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
    [DllImport("user32")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32")] static extern bool GetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT wp);
    [DllImport("user32")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
    [DllImport("gdi32")] static extern bool DeleteObject(IntPtr o);
    [DllImport("gdi32")] static extern IntPtr CreateDIBSection(IntPtr dc, ref BITMAPINFO bi, uint usage, out IntPtr bits, IntPtr section, uint offset);
    [DllImport("winmm")] static extern uint timeBeginPeriod(uint ms);
    [DllImport("winmm")] static extern uint timeEndPeriod(uint ms);
}
