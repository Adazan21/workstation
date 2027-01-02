// The bar's window previews, drawn (Previews.cs decides when, this draws). A see-through window over the strip of screen above the bar,
// always on top, that never takes the keyboard. Each open window of the key you rest on gets a tile: its app's icon and title, a × to
// close it, and the window itself, live (a DWM thumbnail: Windows' compositor draws the window's real picture into the tile, so video
// keeps playing and nothing is copied). A minimised window Windows kept no picture of shows its app's icon and "Minimised".
//
// How it moves (every movement a small spring, run by real time, so it has weight and never stutters when a frame is late):
//   appearing   the glass rises out of the key, carrying a little past its place and settling back; thrown up, it stretches a hair as
//               it brakes and squashes a hair as it settles (weight), and the key's light flares as it leaves. The tiles follow it one
//               by one, rippling out from the key, each on its own spring that carries a little past its place (follow-through)
//   another key the glass glides sideways and changes size; the old tiles fade out as the new ones rise in (no second wait)
//   the hand    a tile under the hand lifts a little on a deeper shadow and lights up where the hand is (the light follows the pointer
//               on a spring); its × shows, and turns red under the hand. Pressed, a tile gives (and the one picked stays pressed in as
//               the glass goes); the × gives too
//   closing     a closed window's tile folds up and fades; the others slide together with a little overshoot and dip as the gap closes
//               (nearest hardest), and the glass narrows to fit
//   going away  it sinks back a little toward the key and fades
//   picked out  the window in front of a grouped key's (a click on the key again brings the next one forward): its tile stands a hair
//               higher, ringed in the bar's blue with a soft glow, and a short light on its edge nearest the key, like the key's own
//               light for the app in front. The ring moves to the next tile on a spring: the old one lets go as the new one takes it
//   Less motion (Workstation's setting, or Windows' "Animation effects" off): everything simply appears and changes in place.
// Peek: resting on a tile a moment dims everything else on that screen (a veil under the bar) and shows that window where it really is,
// so you can see which one it is before you pick it; the veil fades as the hand leaves. Done with the same live picture, so it is clean:
// nothing is moved, minimised or hidden, and no window is touched.
// Render() draws one moment into any picture, so checks look at it without anything showing (previews.test.render).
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

/// One window to preview.
class PvItem { public long hwnd; public string title = "", app = "", exe = ""; public bool minimized, flashing, closing; public PvItem Copy() { return (PvItem)MemberwiseClone(); } }

/// Where the glass and every tile go, in the screen's own pixels (relative to the monitor), for n windows over a key.
class PvLayout {
    public RectangleF Panel; public List<RectangleF> Tiles = new List<RectangleF>(); public int Cols = 1, Rows = 1; public float K = 1; public bool Below; public float AnchorX;
    /// The sizes at 100% scaling: a tile, its title row, the gap between tiles, the glass's own padding.
    public const float TW = 236, TH = 176, HEAD = 36, GAP = 6, PAD = 8;
    public static PvLayout Lay(int n, RectangleF key, RectangleF work, float s) {
        var L = new PvLayout(); n = Math.Max(1, n);
        float maxW = work.Width - 24 * s;
        Func<int, float> width = c => (2 * PAD + c * TW + (c - 1) * GAP) * s;
        Func<int, float> height = r => (2 * PAD + r * TH + (r - 1) * GAP) * s;
        L.Below = key.Y + key.Height / 2 < work.Y + work.Height / 2; /* a bar at the top of the screen (the Day look): the previews hang below it */
        float room = Math.Max(40 * s, L.Below ? work.Bottom - key.Bottom - 20 * s : key.Y - work.Y - 20 * s);
        /* one row at full size when they fit; else as many rows as make the tiles biggest (one row stays while it keeps two thirds of the size) */
        int cols = n, rows = 1; float k = Math.Min(1, Math.Min(maxW / width(n), room / height(1)));
        if (k < 0.66f) for (int c = n - 1; c >= 1; c--) { int rr = (n + c - 1) / c; float kc = Math.Min(1, Math.Min(maxW / width(c), room / height(rr))); if (kc > k + 0.001f) { k = kc; cols = c; rows = rr; } }
        L.K = k; L.Cols = cols; L.Rows = rows;
        float w = width(cols) * k, h = height(rows) * k, cx = key.X + key.Width / 2;
        float x = Math.Max(work.X + 12 * s, Math.Min(work.Right - 12 * s - w, cx - w / 2)), y = L.Below ? key.Bottom + 10 * s : key.Y - 10 * s - h;
        if (!L.Below) y = Math.Max(work.Y + 8 * s, y); else y = Math.Min(work.Bottom - 8 * s - h, y);
        L.Panel = new RectangleF(x, y, w, h); L.AnchorX = Math.Max(x + 20 * s, Math.Min(x + w - 20 * s, cx));
        float u = s * k;
        for (int i = 0; i < n; i++) {
            int r = i / cols, c = i % cols, inRow = Math.Min(cols, n - r * cols); float rowW = (inRow * TW + (inRow - 1) * GAP) * u, x0 = x + (w - rowW) / 2;
            L.Tiles.Add(new RectangleF(x0 + c * (TW + GAP) * u, y + (PAD + r * (TH + GAP)) * u, TW * u, TH * u));
        }
        return L;
    }
    /// The picture's place inside a tile, and its × (both follow the tile wherever it is drawn).
    public static RectangleF Well(RectangleF t, float u) { return new RectangleF(t.X + 8 * u, t.Y + HEAD * u, t.Width - 16 * u, t.Height - HEAD * u - 8 * u); }
    public static RectangleF Close(RectangleF t, float u) { float d = 24 * u; return new RectangleF(t.Right - 8 * u - d, t.Y + (HEAD * u - d) / 2 + 1 * u, d, d); }
}

class PvTile {
    public PvItem It; public Spring X, Y, W, H, Hot, Bump, Sel; public RectangleF Target; public bool Placed; /* Bump: px toward the key, a dip as a neighbour's gap closes */
    public float Born; public float Going = -1; public bool Fold; /* Going: 0..1 while it leaves; Fold: a closed window's tile folds up (else it only fades: another key's) */
    public IntPtr Thumb; public SizeF Src = new SizeF(16, 10); public N.RECT Crop; public bool Live; public Bitmap Icon; public Bitmap Plate; public SizeF PlateFor; public bool PlateMin;
    /// The plate already faded to a few levels, made only while it fades in or out (a faded copy drawn plainly is many times quicker
    /// than fading it as it is drawn), and let go as soon as it is fully there.
    public Bitmap[] Faded;
    public RectangleF Now() { return new RectangleF(X.X, Y.X, W.X, H.X); }
    public void Unfade() { if (Faded == null) return; foreach (var b in Faded) if (b != null) b.Dispose(); Faded = null; }
    public void Free() { Unfade(); if (Plate != null) Plate.Dispose(); Plate = null; }
}

class PvScene {
    public SnipMon Mon; public float S = 1; public bool Calm; public RectangleF Key; public PvLayout L; public long Sel, SelWas; /* the window picked out (0: none), and the one picked out before it (where its light comes from) */
    public List<PvTile> Tiles = new List<PvTile>(); public List<PvTile> Leaving = new List<PvTile>();
    public float T; public Spring Pop, Px, Py, Pw, Ph, Ax; public int Hover = -1; public bool HoverClose; public float Out = -1;
    /// The hand: where the pointer is (monitor pixels) and the light that follows it on a spring; a press (which tile, on its ×?) and
    /// how far it has given (Push: 0..1, let go it springs back past its place).
    public PointF Hand; public Spring Hx, Hy; public bool HandOn; public int Pressed = -1; public bool PressedClose, Held; public Spring Push;
    /// The tiles' own rise: stiff enough to keep up with the glass, held back a little less, so each carries a hair past its place.
    public const float LiftK = 340, LiftZ = 0.58f; public static readonly float LiftT = Weight.Settle(LiftK, LiftZ, 0.02f);
    /// Away from the key: up for a bar at the bottom (y shrinks), down for one at the top.
    public float Up { get { return L != null && L.Below ? 1 : -1; } }
    public Bitmap Glass; public SizeF GlassFor;
    public float U { get { return S * (L == null ? 1 : L.K); } }
    public static float Ease(float t) { t = Math.Max(0, Math.Min(1, t)); return 1 - (float)Math.Pow(1 - t, 3); }
    public float Alpha() { var a = Calm ? 1 : Ease(T / 0.09f); if (Out >= 0) a *= 1 - Ease(Out); return a; }
    /// How big it is drawn now. Always its own size: it rises rather than grows, so every kept picture is drawn pixel for pixel (quick,
    /// and sharp on every frame).
    public float Scale() { return 1; }
    /// How far it is still to rise (or, going away, has sunk back) toward the key, in pixels: the rise carries a little past its place
    /// and settles back (weight).
    public float Drop() { if (Calm) return 0; var d = (1 - Pop.X) * 22 * S; if (Out >= 0) d += 8 * S * Ease(Out); return L != null && L.Below ? -d : d; }
    /// How much longer the glass is drawn now, away from the key (px; below 0: squashed): the rise's spring pulling on it. Pushed up from
    /// the key it squashes, braking at the top it stretches on, and it squashes a hair as it comes back to rest.
    public float Stretch() { if (Calm || Out >= 0 || L == null) return 0; return Weight.Stretch(Pop.X, Pop.V, 1, 420, 0.62f, 1 / 120f, 1) * 3.4f * S; }
    public PointF Anchor() { var p = PanelNow(); return new PointF(Ax.X, L != null && L.Below ? p.Y : p.Bottom); }
    public RectangleF PanelNow() { return new RectangleF(Px.X, Py.X, Pw.X, Ph.X); }
    public RectangleF Grow(RectangleF r) { var c = Anchor(); var k = Scale(); var d = Drop(); return new RectangleF(c.X + (r.X - c.X) * k, c.Y + (r.Y - c.Y) * k + d, r.Width * k, r.Height * k); }
    public float TileAlpha(PvTile t) { var a = Calm ? 1 : Ease((T - t.Born) / 0.13f); if (t.Going >= 0) a *= 1 - Ease(t.Fold ? t.Going * 1.15f : t.Going); return a; }
    public float TileLift(PvTile t) { if (Calm) return 0; var d = Weight.Left(T - t.Born, LiftK, LiftZ) * 13 * S; return L != null && L.Below ? -d : d; }
}

/// What the view needs to show one moment.
class PvSnap { public SnipMon Mon; public RectangleF Key; public List<PvItem> Items = new List<PvItem>(); public bool Calm; public long Asked; public long Sel; }

class PreviewView {
    readonly Previews owner; PvForm form; PeekForm peek; Thread thread; readonly ManualResetEventSlim made = new ManualResetEventSlim();
    /// Where the glass is on the screen now (the core checks the pointer against it); empty while nothing shows.
    public volatile int PL, PT, PR, PB;
    public PreviewView(Previews owner) { this.owner = owner; }
    public void Warm() {
        thread = new Thread(() => {
            var old = Dpi.Physical();
            try { form = new PvForm(this); var h = form.Handle; peek = new PeekForm(); h = peek.Handle; made.Set(); Application.Run(new ApplicationContext()); }
            catch (Exception x) { Core.Log("previews view: " + x); made.Set(); }
            finally { Dpi.Back(old); }
        }) { IsBackground = true, Name = "previews" };
        thread.SetApartmentState(ApartmentState.STA); thread.Start(); made.Wait(3000);
    }
    void On(Action a) { var f = form; if (f == null || !f.IsHandleCreated) return; try { f.BeginInvoke(a); } catch (Exception x) { Core.Log("previews view: " + x.Message); } }
    public void Show(PvSnap s) { On(() => { try { form.Apply(s); } catch (Exception x) { Core.Log("previews view: " + x); } }); }
    public void Hide(bool now) { On(() => { peek.Off(true); form.Away(now); }); }
    public void Select(long hwnd) { On(() => form.Select(hwnd)); }
    public void Peek(long hwnd) { On(() => { if (hwnd == 0) peek.Off(false); else peek.On_((IntPtr)hwnd, form.Handle); }); }
    public void End() { On(() => { peek.Off(true); form.Drop(); Application.ExitThread(); }); }
    internal Previews Owner { get { return owner; } }
    internal void Where(Rectangle r) { PL = r.Left; PT = r.Top; PR = r.Right; PB = r.Bottom; }
    public Rectangle Panel { get { return Rectangle.FromLTRB(PL, PT, PR, PB); } }

    // ---- drawing (one moment, into any picture: the live window's, or a check's)
    /// layer: the window fades as a whole (Windows does it, for free), so only the tiles fade here; otherwise (pictures) all of it does.
    public static void Render(Graphics g, PvScene sc, bool live, bool layer) {
        Glass.Smooth(g); g.TextRenderingHint = TextRenderingHint.AntiAlias; var a = layer ? 1 : sc.Alpha(); if (sc.Alpha() <= 0.003f) return;
        var p = sc.Grow(sc.PanelNow()); var k = sc.Scale(); var s = sc.S; var st = (float)Math.Round(sc.Stretch()); var below = sc.L != null && sc.L.Below;
        if (sc.Glass != null && Math.Abs(sc.GlassFor.Width - sc.Pw.X) < 1 && Math.Abs(sc.GlassFor.Height - sc.Ph.X) < 1) { var m = Margin(s); if (st == 0) Blit(g, sc.Glass, new RectangleF(p.X - m * k, p.Y - m * k, sc.Glass.Width * k, sc.Glass.Height * k), a); else Stretched(g, sc.Glass, (int)Math.Round(p.X - m), (int)Math.Round(p.Y - m), m, p.Height, st, below, a); }
        else PanelGlass(g, Longer(p, st, below), 16 * s * k, s, a);
        p = Longer(p, st, below); KeyLight(g, sc, p, a);
        var swap = sc.Leaving.Any(t => !t.Fold); GraphicsState gs = null;
        if (swap) { gs = g.Save(); using (var clip = Glass.Round(p, 16 * s)) g.SetClip(clip, CombineMode.Intersect); } /* another key's: the old tiles fade inside the glass as it changes shape, never outside it */
        foreach (var t in sc.Leaving.Concat(sc.Tiles)) Tile(g, sc, t, live, a);
        if (gs != null) g.Restore(gs);
    }
    /// The glass made longer (st px; below 0 shorter) on its edge away from the key.
    static RectangleF Longer(RectangleF p, float st, bool below) { return below ? new RectangleF(p.X, p.Y, p.Width, p.Height + st) : new RectangleF(p.X, p.Y - st, p.Width, p.Height + st); }
    /// The kept glass drawn st px longer without drawing it again: its top and bottom are put down pixel for pixel and only a band
    /// across the middle (plain glass there: its gradient runs down, its rims run down) is stretched or squashed to make up the length.
    static void Stretched(Graphics g, Bitmap b, int x, int y, float m, float ph, float st, bool below, float a) {
        int c1 = (int)(m + ph * 0.42f), c2 = (int)(m + ph * 0.62f), s = (int)st, H = b.Height, W = b.Width; if (c2 - c1 + s < 2) { Blit(g, b, new RectangleF(x, y - (below ? 0 : s), W, H), a); return; }
        int topY = below ? y : y - s, midY = topY + c1, botY = midY + (c2 - c1) + s;
        var im = g.InterpolationMode; var po = g.PixelOffsetMode; g.PixelOffsetMode = PixelOffsetMode.Half; g.InterpolationMode = InterpolationMode.NearestNeighbor; /* the band only runs down, so repeating or dropping a row of it shows nothing */
        var ia = a < 0.999f ? Fade(a) : null; /* fully there: drawn plainly (a colour matrix, even one that changes nothing, is the slow way) */
        try { g.DrawImage(b, new Rectangle(x, topY, W, c1), 0, 0, W, c1, GraphicsUnit.Pixel, ia); g.DrawImage(b, new Rectangle(x, botY, W, H - c2), 0, c2, W, H - c2, GraphicsUnit.Pixel, ia); g.DrawImage(b, new Rectangle(x, midY, W, c2 - c1 + s), 0, c1, W, c2 - c1, GraphicsUnit.Pixel, ia); }
        finally { if (ia != null) ia.Dispose(); }
        g.InterpolationMode = im; g.PixelOffsetMode = po;
    }
    public static float Margin(float s) { return 30 * s; }
    static Color Al(Color c, float a) { return Color.FromArgb(Math.Max(0, Math.Min(255, (int)(c.A * a))), c.R, c.G, c.B); }
    static ImageAttributes Fade(float a) { var ia = new ImageAttributes(); if (a < 0.999f) ia.SetColorMatrix(new ColorMatrix { Matrix33 = Math.Max(0, a) }); return ia; }
    static void Blit(Graphics g, Bitmap b, RectangleF to, float a) {
        var one = Math.Abs(to.Width - b.Width) < 0.75f && Math.Abs(to.Height - b.Height) < 0.75f; var im = g.InterpolationMode; var po = g.PixelOffsetMode;
        g.InterpolationMode = one ? InterpolationMode.NearestNeighbor : InterpolationMode.Bilinear; g.PixelOffsetMode = one ? PixelOffsetMode.Half : PixelOffsetMode.HighSpeed;
        var d = one ? new Rectangle((int)Math.Round(to.X), (int)Math.Round(to.Y), b.Width, b.Height) : Rectangle.Round(to);
        if (a >= 0.999f) g.DrawImage(b, d, 0, 0, b.Width, b.Height, GraphicsUnit.Pixel); else using (var ia = Fade(a)) g.DrawImage(b, d, 0, 0, b.Width, b.Height, GraphicsUnit.Pixel, ia);
        g.InterpolationMode = im; g.PixelOffsetMode = po;
    }

    /// The glass: the desktop's dark glass, lit faintly from above, a bright thread of light along its top edge, a thin rim and the
    /// bar's blue edge light, on a soft shadow that falls a little lower than it (it floats above the bar).
    /// Refined (pass 4): a tight contact shadow under the wide soft one, a dark hairline outside the rim so it reads on a bright
    /// wallpaper, a sheen over the top of its face and a faint shade along the bottom inside (Weight.Shadow, Weight.Edges).
    static void PanelGlass(Graphics g, RectangleF p, float rad, float s, float a) {
        Weight.Shadow(g, p, rad, s, a, 1.1f);
        using (var path = Glass.Round(new RectangleF(p.X - 0.9f * s, p.Y - 0.9f * s, p.Width + 1.8f * s, p.Height + 1.8f * s), rad + 0.9f * s)) using (var pen = new Pen(Color.FromArgb((int)(70 * a), 0, 0, 0), Math.Max(1f, s))) g.DrawPath(pen, path);
        using (var path = Glass.Round(p, rad)) {
            using (var b = new LinearGradientBrush(new PointF(0, p.Top), new PointF(0, p.Bottom + 1), Color.FromArgb((int)(244 * a), 19, 23, 33), Color.FromArgb((int)(248 * a), 8, 10, 15))) g.FillPath(b, path);
            var st = g.Save(); g.SetClip(path, CombineMode.Intersect);
            using (var pool = new GraphicsPath()) { pool.AddEllipse(p.X + p.Width * 0.08f, p.Y - p.Height * 0.6f, p.Width * 0.84f, p.Height); using (var pb = new PathGradientBrush(pool) { CenterColor = Color.FromArgb((int)(34 * a), 96, 156, 255), SurroundColors = new[] { Color.FromArgb(0, 96, 156, 255) } }) g.FillPath(pb, pool); }
            g.Restore(st);
            using (var glow = new Pen(Color.FromArgb((int)(56 * a), Glass.Accent), 3f * s)) g.DrawPath(glow, path);
        }
        Weight.Edges(g, p, rad, s, a, 58, 13, 124, false);
    }
    /// The lifted key's light, caught by the glass's edge nearest it: a short soft line of the bar's blue, right over the key.
    static void KeyLight(Graphics g, PvScene sc, RectangleF p, float a) {
        /* flare: the light burns brighter and wider while the glass is still leaving the key fast, and calms as it lands */
        var f = sc.Calm || sc.Out >= 0 ? 0 : Math.Min(1, Math.Abs(sc.Pop.V) / 9f);
        var s = sc.S * sc.Scale(); var c = sc.Grow(new RectangleF(sc.Ax.X, 0, 0, 0)).X; float y = sc.L != null && sc.L.Below ? p.Y + 0.75f * s : p.Bottom - 0.75f * s, half = 34 * s * (1 + 0.55f * f);
        using (var b = new LinearGradientBrush(new PointF(c - half, y), new PointF(c + half, y), Color.Transparent, Color.Transparent) { InterpolationColors = new ColorBlend { Colors = new[] { Color.FromArgb(0, 120, 176, 255), Color.FromArgb((int)(Math.Min(255, 200 + 55 * f) * a), 150 + (int)(60 * f), 196 + (int)(40 * f), 255), Color.FromArgb(0, 120, 176, 255) }, Positions = new[] { 0f, 0.5f, 1f } } })
        using (var pen = new Pen(b, Math.Max(1.2f, 1.6f * s))) g.DrawLine(pen, c - half, y, c + half, y);
        using (var path = new GraphicsPath()) { var r = new RectangleF(c - half * 1.3f, y - 9 * s * (1 + f), half * 2.6f, 18 * s * (1 + f)); path.AddEllipse(r); using (var pb = new PathGradientBrush(path) { CenterColor = Color.FromArgb((int)((46 + 50 * f) * a), 96, 156, 255), SurroundColors = new[] { Color.FromArgb(0, 96, 156, 255) } }) g.FillPath(pb, path); }
    }

    /// Where a tile is drawn now: its place, grown with the glass, lifted while it appears, folded while a closed one goes.
    public static RectangleF TileRect(PvScene sc, PvTile t) {
        var r = sc.Grow(t.Now()); r.Y += sc.TileLift(t);
        if (!sc.Calm) { var hot = Math.Max(0, Math.Min(1.2f, t.Hot.X)); var sel = Math.Max(0, Math.Min(1.25f, t.Sel.X)); r.Y += sc.Up * (2.2f * sc.S * hot + 2.6f * sc.S * sel + sc.Stretch() / 2) - sc.Up * t.Bump.X; } /* picked out, it stands a hair higher too */ /* lifted under the hand; riding the middle of a stretching glass; dipped by a neighbour's gap closing */
        int i = sc.Tiles.IndexOf(t); if (i >= 0 && i == sc.Pressed && !sc.PressedClose && sc.Push.X > 0.001f) { var pk = 1 - 0.035f * sc.Push.X; r = new RectangleF(r.X + r.Width * (1 - pk) / 2, r.Y + r.Height * (1 - pk) / 2, r.Width * pk, r.Height * pk); } /* pressed, it gives */
        if (t.Going >= 0 && t.Fold) { var e = PvScene.Ease(t.Going); var kx = 1 - 0.9f * e; var ky = 1 - 0.12f * e; var c = new PointF(r.X + r.Width / 2, r.Y + r.Height / 2 + 8 * sc.S * e); r = new RectangleF(c.X - r.Width * kx / 2, c.Y - r.Height * ky / 2, r.Width * kx, r.Height * ky); }
        return r;
    }
    static float TileU(PvScene sc, PvTile t, RectangleF r) { return sc.U * (r.Height / Math.Max(1, t.Target.Height)); }
    public static RectangleF FitIn(RectangleF well, SizeF src) { return SwitchLayout.Fit(well, src.Width, src.Height); }

    static void Tile(Graphics g, PvScene sc, PvTile t, bool live, float a) {
        var r = TileRect(sc, t); var ta = a * sc.TileAlpha(t); if (ta <= 0.01f || r.Width < 3) return; var u = TileU(sc, t, r);
        var hot = Math.Max(0, Math.Min(1, t.Hot.X)); int i = sc.Tiles.IndexOf(t);
        if (hot > 0.01f && t.Going < 0) for (int l = 1; l <= 3; l++) { var o = l * 2.2f * sc.S; using (var p = Glass.Round(new RectangleF(r.X - o / 2, r.Y + o * 0.9f, r.Width + o, r.Height + o * 0.4f), 10 * u + o / 2)) using (var b = new SolidBrush(Color.FromArgb((int)((34 - l * 8) * hot * ta), 0, 0, 0))) g.FillPath(b, p); } /* lifted: its shadow falls deeper */
        var plate = Plate(sc, t); var k = r.Height / Math.Max(1, t.PlateFor.Height); var m = 5 * sc.S;
        if (t.Fold && t.Going >= 0) { using (var ia = Fade(ta)) g.DrawImage(plate, Rectangle.Round(new RectangleF(r.X - m * (r.Width / Math.Max(1, t.PlateFor.Width)), r.Y - m * k, plate.Width * (r.Width / Math.Max(1, t.PlateFor.Width)), plate.Height * k)), 0, 0, plate.Width, plate.Height, GraphicsUnit.Pixel, ia); }
        else { var one = Math.Abs(k - 1) < 0.004f && ta < 0.985f; Blit(g, one ? FadedPlate(t, plate, ta) : plate, new RectangleF(r.X - m * k, r.Y - m * k, plate.Width * k, plate.Height * k), one ? 1 : ta); }
        var pk = Math.Max(0, Math.Min(1, t.Sel.X)); if (pk > 0.01f && t.Going < 0) Picked(g, sc, t, r, u, pk * ta);
        if (hot > 0.01f) {
            using (var p = Glass.Round(r, 10 * u)) using (var b = new SolidBrush(Color.FromArgb((int)(12 * hot * ta), 255, 255, 255))) g.FillPath(b, p);
            var hand = sc.HandOn ? new PointF(sc.Hx.X, sc.Hy.X) : new PointF(r.X + r.Width * 0.5f, r.Y + r.Height * 0.3f); /* the light where the hand is, following it on a spring */
            Weight.HandLight(g, r, 10 * u, hand, 130 * u, (int)(60 * hot * ta), Color.FromArgb(200, 222, 255));
            using (var p = Glass.Round(r, 10 * u)) using (var rim = new Pen(Color.FromArgb((int)(120 * hot * ta), 150, 196, 255), Math.Max(1f, 1.2f * sc.S))) g.DrawPath(rim, p);
            var y = r.Y + 0.9f * sc.S; using (var top = new LinearGradientBrush(new PointF(r.X + 10 * u, y), new PointF(r.Right - 10 * u, y), Color.Transparent, Color.Transparent) { InterpolationColors = new ColorBlend { Colors = new[] { Color.FromArgb(0, 255, 255, 255), Color.FromArgb((int)(150 * hot * ta), 226, 238, 255), Color.FromArgb(0, 255, 255, 255) }, Positions = new[] { 0f, Weight.Clamp01((hand.X - r.X - 10 * u) / Math.Max(1, r.Width - 20 * u)) * 0.8f + 0.1f, 1f } } }) using (var pen = new Pen(top, Math.Max(1f, sc.S))) g.DrawLine(pen, r.X + 10 * u, y, r.Right - 10 * u, y); /* the top edge catches the light nearest the hand */
        }
        var well = PvLayout.Well(r, u);
        if (!t.Live || !live) {
            if (!live && t.Live) Fake(g, FitIn(well, t.Src), t, ta);
            else if (t.Icon != null) { var d = Math.Min(56 * u, Math.Min(well.Width, well.Height) * 0.5f); using (var ia = Fade(ta * (t.It.minimized ? 0.85f : 1))) g.DrawImage(t.Icon, Rectangle.Round(new RectangleF(well.X + (well.Width - d) / 2, well.Y + (well.Height - d) / 2 - 7 * u, d, d)), 0, 0, t.Icon.Width, t.Icon.Height, GraphicsUnit.Pixel, ia); }
            if (!t.Live && t.It.minimized) using (var f = Glass.Font(11f * u, true)) { var w = Glass.Width(g, "Minimised", f) + 16 * u; var box = new RectangleF(well.X + (well.Width - w) / 2, well.Bottom - 26 * u, w, 19 * u); using (var p = Glass.Round(box, box.Height / 2)) using (var b = new SolidBrush(Color.FromArgb((int)(150 * ta), 0, 0, 0))) g.FillPath(b, p); Glass.Words(g, "Minimised", f, Al(Glass.Soft, ta), box, StringAlignment.Center); }
        }
        if (hot > 0.01f && t.Going < 0 && i >= 0) {
            var x = PvLayout.Close(r, u); bool xh = i == sc.Hover && sc.HoverClose; var xa = ta * hot;
            if (i == sc.Pressed && sc.PressedClose) { var xk = 1 - 0.2f * sc.Push.X; x = new RectangleF(x.X + x.Width * (1 - xk) / 2, x.Y + x.Height * (1 - xk) / 2, x.Width * xk, x.Height * xk); } /* the × gives under the press */
            if (xh) using (var p = new GraphicsPath()) { var gl = new RectangleF(x.X - x.Width * 0.45f, x.Y - x.Height * 0.45f, x.Width * 1.9f, x.Height * 1.9f); p.AddEllipse(gl); using (var pb = new PathGradientBrush(p) { CenterColor = Color.FromArgb((int)(90 * xa), 228, 64, 80), SurroundColors = new[] { Color.FromArgb(0, 228, 64, 80) } }) g.FillPath(pb, p); } /* red light round it */
            using (var p = new GraphicsPath()) { p.AddEllipse(x); using (var b = new SolidBrush(xh ? Color.FromArgb((int)(240 * xa), 228, 64, 80) : Color.FromArgb((int)(40 * xa), 255, 255, 255))) g.FillPath(b, p); }
            using (var pen = new Pen(Al(Color.FromArgb(xh ? 255 : 220, 255, 255, 255), xa), Math.Max(1.2f, 1.5f * u)) { StartCap = LineCap.Round, EndCap = LineCap.Round }) { var c = x.Width * 0.33f; g.DrawLine(pen, x.X + c, x.Y + c, x.Right - c, x.Bottom - c); g.DrawLine(pen, x.Right - c, x.Y + c, x.X + c, x.Bottom - c); }
        }
    }

    /// The window in front, picked out: a soft glow of the bar's blue round its tile, a crisp ring on its edge, and a short bright light on
    /// the edge nearest the key (the key's own light for the app in front, caught by the tile). a: how far it is picked out, faded with it.
    /// Refinement pass 5: the pick has weight as it moves. Its light arrives from the side of the tile picked before (and the old one's leaves
    /// toward the new), sliding along the edge as the pick is taken, and the glow swells a little as the spring carries past and settles.
    static void Picked(Graphics g, PvScene sc, PvTile t, RectangleF r, float u, float a) {
        var s = sc.S; float rad = 10 * u, raw = t.Sel.X, over = Math.Max(0, raw - 1) / 0.25f, swell = 1 + 0.6f * Math.Min(1, over);
        for (int l = 3; l >= 1; l--) { var o = l * 2.1f * s * swell; using (var p = Glass.Round(new RectangleF(r.X - o, r.Y - o, r.Width + o * 2, r.Height + o * 2), rad + o)) using (var b = new SolidBrush(Color.FromArgb((int)((5 + (3 - l) * 7) * a), Glass.Accent))) g.FillPath(b, p); }
        using (var p = Glass.Round(new RectangleF(r.X - 0.5f * s, r.Y - 0.5f * s, r.Width + s, r.Height + s), rad + 0.5f * s)) using (var pen = new Pen(Color.FromArgb((int)(210 * a), 150, 196, 255), Math.Max(1.2f, 1.5f * s))) g.DrawPath(pen, p);
        float y = sc.L != null && sc.L.Below ? r.Y + 0.4f * s : r.Bottom - 0.4f * s, cx = r.X + r.Width / 2, half = 24 * u;
        long oh = t.It.hwnd == sc.Sel ? sc.SelWas : sc.Sel; /* the other end of the move: where the pick came from, or where it went */
        if (oh != 0 && oh != t.It.hwnd && raw < 0.999f) foreach (var x in sc.Tiles) if (x.It.hwnd == oh) { var xr = TileRect(sc, x); var d = xr.X + xr.Width / 2 - cx; cx += Math.Sign(d) * Math.Min(Math.Abs(d), r.Width * 0.5f) * (1 - Math.Max(0, raw)); break; }
        cx = Math.Max(r.X + rad + half, Math.Min(r.Right - rad - half, cx));
        using (var b = new LinearGradientBrush(new PointF(cx - half, y), new PointF(cx + half, y), Color.Transparent, Color.Transparent) { InterpolationColors = new ColorBlend { Colors = new[] { Color.FromArgb(0, 150, 196, 255), Color.FromArgb((int)(255 * a), 226, 238, 255), Color.FromArgb(0, 150, 196, 255) }, Positions = new[] { 0f, 0.5f, 1f } } })
        using (var pen = new Pen(b, Math.Max(1.6f, 2.2f * s)) { StartCap = LineCap.Round, EndCap = LineCap.Round }) g.DrawLine(pen, cx - half, y, cx + half, y);
    }

    /// The plate faded to the nearest of 12 levels (made the first time each is needed; a level is a twelfth of the way, finer than the
    /// eye follows in the eight or so frames a tile takes to fade in).
    const int LEVELS = 12;
    static Bitmap FadedPlate(PvTile t, Bitmap plate, float a) {
        int l = (int)Math.Round(a * LEVELS); if (l >= LEVELS) return plate; l = Math.Max(1, l);
        if (t.Faded == null) t.Faded = new Bitmap[LEVELS]; if (t.Faded[l] != null) return t.Faded[l];
        var b = new Bitmap(plate.Width, plate.Height, PixelFormat.Format32bppPArgb); var rect = new Rectangle(0, 0, plate.Width, plate.Height);
        var src = plate.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppPArgb); var px = new int[plate.Width * plate.Height]; Marshal.Copy(src.Scan0, px, 0, px.Length); plate.UnlockBits(src);
        int f = l * 256 / LEVELS; for (int i = 0; i < px.Length; i++) { var p = (uint)px[i]; if (p == 0) continue; px[i] = (int)((((p >> 24) * f >> 8) << 24) | ((((p >> 16) & 255) * f >> 8) << 16) | ((((p >> 8) & 255) * f >> 8) << 8) | ((p & 255) * f >> 8)); } /* premultiplied: every channel scales together */
        var dst = b.LockBits(rect, ImageLockMode.WriteOnly, PixelFormat.Format32bppPArgb); Marshal.Copy(px, 0, dst.Scan0, px.Length); b.UnlockBits(dst);
        return t.Faded[l] = b;
    }

    /// A tile's still parts (its plate, the dark well, its icon and title) drawn once at its size and kept.
    static Bitmap Plate(PvScene sc, PvTile t) {
        var size = t.Target.Size; if (t.Plate != null && t.PlateFor == size && t.PlateMin == t.It.minimized) return t.Plate;
        t.Free(); var s = sc.S; var u = sc.U; var m = 5 * s;
        var b = new Bitmap((int)Math.Ceiling(size.Width + m * 2), (int)Math.Ceiling(size.Height + m * 2), PixelFormat.Format32bppPArgb);
        using (var g = Graphics.FromImage(b)) {
            Glass.Smooth(g); g.TextRenderingHint = TextRenderingHint.AntiAlias; var r = new RectangleF(m, m, size.Width, size.Height); float rad = 10 * u;
            using (var p = Glass.Round(new RectangleF(r.X - 0.6f * s, r.Y + 2.4f * s, r.Width + 1.2f * s, r.Height + 0.6f * s), rad + 0.6f * s)) using (var sh = new SolidBrush(Color.FromArgb(34, 0, 0, 0))) g.FillPath(sh, p); /* a soft shadow, and a tight one right under its edge */
            using (var p = Glass.Round(new RectangleF(r.X, r.Y + 1.2f * s, r.Width, r.Height), rad)) using (var sh = new SolidBrush(Color.FromArgb(58, 0, 0, 0))) g.FillPath(sh, p);
            using (var p = Glass.Round(r, rad)) using (var f = new LinearGradientBrush(new PointF(0, r.Top), new PointF(0, r.Bottom), Color.FromArgb(30, 255, 255, 255), Color.FromArgb(10, 255, 255, 255))) g.FillPath(f, p);
            Weight.Edges(g, r, rad, s, 1, 34, 10, 66, true);
            var well = PvLayout.Well(r, u);
            using (var p = Glass.Round(well, 6 * u)) {
                using (var f = new SolidBrush(Color.FromArgb(170, 2, 3, 6))) g.FillPath(f, p);
                var st = g.Save(); g.SetClip(p, CombineMode.Intersect); using (var sb = new LinearGradientBrush(new PointF(0, well.Y - 1), new PointF(0, well.Y + 7 * u), Color.FromArgb(120, 0, 0, 0), Color.FromArgb(0, 0, 0, 0))) g.FillRectangle(sb, well.X, well.Y, well.Width, 7 * u); g.Restore(st); /* the well is sunk: shaded under its top edge */
                using (var rim = new Pen(Color.FromArgb(18, 255, 255, 255), Math.Max(1f, s * 0.8f))) g.DrawPath(rim, p);
                using (var lip = new Pen(Color.FromArgb(22, 255, 255, 255), Math.Max(1f, s * 0.8f))) g.DrawLine(lip, well.X + 6 * u, well.Bottom + 0.6f * s, well.Right - 6 * u, well.Bottom + 0.6f * s); /* its lower lip catches the light */
            }
            float head = PvLayout.HEAD * u, ic = 17 * u, x = r.X + 11 * u;
            if (t.Icon != null) { g.DrawImage(t.Icon, new RectangleF(x, r.Y + (head - ic) / 2 + 1 * u, ic, ic)); x += ic + 8 * u; }
            if (t.It.flashing) { var d = 7 * u; var dy = r.Y + (head - d) / 2 + 1 * u; using (var halo = new GraphicsPath()) { halo.AddEllipse(x - d, dy - d, d * 3, d * 3); using (var pb = new PathGradientBrush(halo) { CenterColor = Color.FromArgb(110, 255, 184, 76), SurroundColors = new[] { Color.FromArgb(0, 255, 184, 76) } }) g.FillPath(pb, halo); } using (var dot = new SolidBrush(Color.FromArgb(255, 255, 184, 76))) g.FillEllipse(dot, x, dy, d, d); using (var hi = new SolidBrush(Color.FromArgb(170, 255, 240, 214))) g.FillEllipse(hi, x + d * 0.22f, dy + d * 0.16f, d * 0.36f, d * 0.3f); x += d + 6 * u; } /* asking for you: an amber dot with its own glow */
            var room = new RectangleF(x, r.Y + 1 * u, r.Right - x - 38 * u, head);
            using (var f = Glass.Font(12.5f * u, true)) Glass.Words(g, string.IsNullOrWhiteSpace(t.It.title) ? t.It.app : t.It.title, f, t.It.minimized ? Glass.Soft : Glass.Text, room);
        }
        t.Plate = b; t.PlateFor = size; t.PlateMin = t.It.minimized; return b;
    }

    /// For checks: a made-up window picture, light or dark, so the look can be judged.
    static void Fake(Graphics g, RectangleF r, PvTile t, float a) {
        var seed = (int)(t.It.hwnd % 7); bool dark = seed % 3 == 0; var hue = new[] { Color.FromArgb(58, 120, 255), Color.FromArgb(230, 90, 60), Color.FromArgb(40, 170, 110), Color.FromArgb(170, 90, 230), Color.FromArgb(240, 170, 40), Color.FromArgb(30, 160, 200), Color.FromArgb(220, 60, 140) }[seed];
        var k = r.Height / 300f; var body = dark ? Color.FromArgb(32, 34, 40) : Color.FromArgb(246, 247, 250);
        using (var b = new SolidBrush(Al(body, a))) g.FillRectangle(b, r);
        using (var b = new SolidBrush(Al(dark ? Color.FromArgb(24, 25, 30) : Color.FromArgb(226, 230, 238), a))) g.FillRectangle(b, r.X, r.Y, r.Width, 26 * k);
        using (var b = new SolidBrush(Al(hue, a))) { g.FillRectangle(b, r.X + 14 * k, r.Y + 44 * k, r.Width * 0.3f, 34 * k); g.FillRectangle(b, r.X + 14 * k, r.Bottom - 70 * k, r.Width * 0.55f, 46 * k); }
        using (var b = new SolidBrush(Al(dark ? Color.FromArgb(70, 74, 84) : Color.FromArgb(205, 210, 220), a))) for (int i = 0; i < 6; i++) g.FillRectangle(b, r.X + 14 * k, r.Y + (96 + i * 20) * k, (r.Width - 28 * k) * (0.45f + (i * 37 % 50) / 100f), 9 * k);
    }

    // ---- shared by the live view and checks
    /// Lays the tiles out (again). first: everything starts in its place (it then rises from the key); swap: another key's windows.
    public static void Lay(PvScene sc, bool first, bool swap) {
        var m = sc.Mon; var work = new RectangleF(m.Work.X - m.Rect.X, m.Work.Y - m.Rect.Y, m.Work.Width, m.Work.Height);
        sc.L = PvLayout.Lay(sc.Tiles.Count, sc.Key, work, sc.S);
        /* one after another, rippling out from the key: the tile nearest it first, then the next nearest on either side */
        var ax = sc.L.AnchorX; var rank = Enumerable.Range(0, sc.Tiles.Count).OrderBy(i => Math.Abs(sc.L.Tiles[i].X + sc.L.Tiles[i].Width / 2 - ax) + sc.L.Tiles[i].Y * 0.01f).ToList(); int stagger = 0;
        foreach (var i in rank) {
            var t = sc.Tiles[i]; t.Target = sc.L.Tiles[i];
            if (!t.Placed || first) { t.X.Jump(t.Target.X); t.Y.Jump(t.Target.Y); t.W.Jump(t.Target.Width); t.H.Jump(t.Target.Height); t.Sel.Jump(t.It.hwnd == sc.Sel && sc.Sel != 0 ? 1 : 0) /* arriving picked out: it rises with the others, ring and all */; t.Placed = true; t.Born = first ? Math.Min(0.17f, stagger++ * 0.03f) : sc.T + Math.Min(0.1f, stagger++ * 0.018f); }
        }
        if (first) { var p = sc.L.Panel; sc.Px.Jump(p.X); sc.Py.Jump(p.Y); sc.Pw.Jump(p.Width); sc.Ph.Jump(p.Height); sc.Ax.Jump(sc.L.AnchorX); }
    }
    /// One step of every spring. Answers whether anything still moves.
    public static bool Step(PvScene sc, float dt) {
        bool moving = false, calm = sc.Calm;
        if (calm) sc.Pop.Jump(1); else { sc.Pop.Step(1, 420, 0.62f, dt); if (!sc.Pop.Rest(1, 0.002f)) moving = true; }
        for (int i = 0; i < sc.Tiles.Count; i++) {
            var t = sc.Tiles[i]; var r = t.Target; moving |= Go(ref t.X, r.X, 420, 0.74f, dt, calm) | Go(ref t.Y, r.Y, 420, 0.8f, dt, calm) | Go(ref t.W, r.Width, 420, 0.92f, dt, calm) | Go(ref t.H, r.Height, 420, 0.92f, dt, calm); /* sliding over to close a gap, they carry a little past and settle */
            if (calm) t.Bump.Jump(0); else if (t.Bump.X != 0 || t.Bump.V != 0) { t.Bump.Step(0, 300, 0.42f, dt); if (Math.Abs(t.Bump.X) < 0.05f && Math.Abs(t.Bump.V) < 0.5f) t.Bump.Jump(0); else moving = true; }
            if (t.Faded != null && sc.TileAlpha(t) >= 0.999f) t.Unfade(); /* fully there: its faded copies go */
            var hot = i == sc.Hover ? 1f : 0f; if (calm) t.Hot.Jump(hot); else { t.Hot.Step(hot, 700, 1f, dt); if (t.Hot.Rest(hot, 0.004f)) t.Hot.Jump(hot); else moving = true; }
            var pick = sc.Sel != 0 && t.It.hwnd == sc.Sel ? 1f : 0f; if (calm) t.Sel.Jump(pick); else if (t.Sel.X != pick || t.Sel.V != 0) { t.Sel.Step(pick, pick > 0 ? 520 : 700, pick > 0 ? 0.55f : 0.95f, dt); if (t.Sel.Rest(pick, 0.004f)) t.Sel.Jump(pick); else moving = true; } /* taken with a little give (it carries past and settles); let go cleanly */
        }
        foreach (var t in sc.Leaving.ToList()) { t.Going = calm ? 1 : Math.Min(1, t.Going + dt / (t.Fold ? 0.24f : 0.1f)); if (t.Going >= 1) { sc.Leaving.Remove(t); t.Free(); } else moving = true; }
        if (sc.L != null) { var p = sc.L.Panel; moving |= Go(ref sc.Px, p.X, 380, 0.88f, dt, calm) | Go(ref sc.Py, p.Y, 380, 0.88f, dt, calm) | Go(ref sc.Pw, p.Width, 380, 0.9f, dt, calm) | Go(ref sc.Ph, p.Height, 380, 0.9f, dt, calm) | Go(ref sc.Ax, sc.L.AnchorX, 380, 0.9f, dt, calm); }
        if (sc.HandOn) moving |= Go(ref sc.Hx, sc.Hand.X, 520, 0.86f, dt, calm) | Go(ref sc.Hy, sc.Hand.Y, 520, 0.86f, dt, calm); /* the light trails the hand a touch */
        var push = sc.Held ? 1f : 0f; if (calm) sc.Push.Jump(0); else if (sc.Push.X != push || sc.Push.V != 0) { if (sc.Held) sc.Push.Step(1, 1400, 0.9f, dt); else sc.Push.Step(0, 560, 0.36f, dt); if (Math.Abs(sc.Push.X - push) < 0.004f && Math.Abs(sc.Push.V) < 0.04f) sc.Push.Jump(push); else moving = true; } /* gives quickly; let go, springs back past its place */
        if (!sc.Held && sc.Push.X == 0 && sc.Push.V == 0 && sc.Out < 0) sc.Pressed = -1;
        if (!calm && (sc.T < 0.25f || sc.Tiles.Any(t => sc.T - t.Born < PvScene.LiftT))) moving = true;
        return moving;
    }
    /// A closed window's tile has gone from gap (its place): the tiles left dip toward the key as the gap closes, the nearest hardest.
    public static void Knock(PvScene sc, RectangleF gap) {
        if (sc.Calm) return; var gx = gap.X + gap.Width / 2;
        foreach (var t in sc.Tiles) { var d = Math.Abs(t.Target.X + t.Target.Width / 2 - gx) / Math.Max(1, gap.Width); t.Bump.V += 95 * sc.S / (1 + 1.4f * (float)Math.Max(0, d - 0.5f)); }
    }
    static bool Go(ref Spring s, float to, float k, float z, float dt, bool calm) { if (calm) { s.Jump(to); return false; } s.Step(to, k, z, dt); if (s.Rest(to, 0.3f)) { s.Jump(to); return false; } return true; }
    public static void SettleTo(PvScene sc, float t) { sc.T = 0; sc.Pop.Jump(sc.Calm ? 1 : 0); for (float x = 0; x < t; x += 1 / 120f) { sc.T = x; Step(sc, 1 / 120f); } sc.T = t; }
    public static Bitmap GlassFor(SizeF panel, float s) {
        var m = Margin(s); var b = new Bitmap((int)Math.Ceiling(panel.Width + m * 2), (int)Math.Ceiling(panel.Height + m * 2), PixelFormat.Format32bppPArgb);
        using (var g = Graphics.FromImage(b)) { Glass.Smooth(g); PanelGlass(g, new RectangleF(m, m, panel.Width, panel.Height), 16 * s, s, 1); }
        return b;
    }

    // ---- a picture for checks (never shown)
    /// q: out, n, titles [], minimized [indexes], live [indexes with a real picture; the rest show their icon], flashing [], scale, w/h (the
    /// screen), work {x,y,w,h}, key {x,y,w,h} (the key's lifted face; default: the middle of the bar), hover, hoverClose, t (ms since it
    /// appeared; none: settled), out_ms (ms into going away), going + goingT (a closed window's tile folding, 0..1), swap {from: n, t: ms}
    /// (another key's windows arriving), calm, frames (to time drawing), peek (index: the veil and that window as Peek draws them),
    /// hand {x, y} (where the pointer is on the hovered tile, 0..1 across and down; default near its top middle), press (index held
    /// down) + pressClose (on its ×), closed + closedT (that window closed, ms ago: its tile folding and the others closing the gap), sel
    /// (index picked out: the window in front) + selFrom + selT (the pick moved from selFrom to sel, ms ago: a click on the key cycling).
    /// Answers where things landed and how long one moment takes to draw.
    public static object RenderFile(Dictionary<string, object> q) {
        var scale = (float)(q.ContainsKey("scale") ? Convert.ToDouble(q["scale"]) : 1.0); int W = q.ContainsKey("w") ? (int)Q.L(q, "w") : (int)(1920 * scale), H = q.ContainsKey("h") ? (int)Q.L(q, "h") : (int)(1080 * scale);
        var wk = q.ContainsKey("work") ? q["work"] as Dictionary<string, object> : null; var work = wk == null ? new Rectangle(0, 0, W, H) : new Rectangle((int)Q.L(wk, "x"), (int)Q.L(wk, "y"), (int)Q.L(wk, "w"), (int)Q.L(wk, "h"));
        var mon = new SnipMon { Rect = new Rectangle(0, 0, W, H), Work = work, Scale = scale, Primary = true };
        var kk = q.ContainsKey("key") ? q["key"] as Dictionary<string, object> : null; var key = kk == null ? new RectangleF(W / 2f + 60 * scale, H - 118 * scale, 46 * scale, 50 * scale) : new RectangleF(Q.L(kk, "x"), Q.L(kk, "y"), Q.L(kk, "w"), Q.L(kk, "h"));
        var titles = Strs(q, "titles"); int n = q.ContainsKey("n") ? (int)Q.L(q, "n") : Math.Max(1, titles.Count); var mins = Ints(q, "minimized"); var live = q.ContainsKey("live") ? Ints(q, "live") : null;
        string[] apps = { "Notepad", "Command Prompt", "Registry Editor", "Task Manager", "Remote Desktop Connection", "Character Map", "Microsoft Management Console", "Windows PowerShell" };
        string[] exes = { @"C:\Windows\System32\notepad.exe", @"C:\Windows\System32\cmd.exe", @"C:\Windows\regedit.exe", @"C:\Windows\System32\Taskmgr.exe", @"C:\Windows\System32\mstsc.exe", @"C:\Windows\System32\charmap.exe", @"C:\Windows\System32\mmc.exe", @"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" };
        Func<int, int, PvItem> item = (i, b) => new PvItem { hwnd = b + i, title = i < titles.Count ? titles[i] : "Window " + (i + 1), app = apps[(b == 1000 ? 0 : 3) % apps.Length], exe = exes[(b == 1000 ? 0 : 3) % exes.Length], minimized = b == 1000 && mins.Contains(i), flashing = b == 1000 && Ints(q, "flashing").Contains(i) };
        var icons = new Dictionary<string, Bitmap>(StringComparer.OrdinalIgnoreCase);
        Func<PvItem, int, PvTile> tile = (it, i) => new PvTile { It = it, Live = live == null ? !it.minimized : live.Contains(i), Src = new SizeF(new[] { 1600, 1280, 1000, 1920, 800 }[i % 5], new[] { 1000, 900, 760, 1040, 820 }[i % 5]), Icon = SwitcherView.IconOf(it.exe, IntPtr.Zero, icons) };
        var sc = new PvScene { Mon = mon, S = scale, Calm = Q.B(q, "calm"), Key = key, Hover = q.ContainsKey("hover") ? (int)Q.L(q, "hover") : -1, HoverClose = Q.B(q, "hoverClose") };
        var sw = q.ContainsKey("swap") ? q["swap"] as Dictionary<string, object> : null;
        if (sw != null) { /* another key's windows arrive while these show: the earlier key was 3 keys to the left */
            int from = (int)Math.Max(1, Q.L(sw, "from")); sc.Key = new RectangleF(key.X - 3 * 52 * scale, key.Y, key.Width, key.Height);
            for (int i = 0; i < from; i++) sc.Tiles.Add(tile(item(i, 5000), i + 2)); Lay(sc, true, false); SettleTo(sc, 1);
            foreach (var t in sc.Tiles) { t.Going = 0; t.Target = t.Now(); sc.Leaving.Add(t); }
            sc.Tiles = Enumerable.Range(0, n).Select(i => tile(item(i, 1000), i)).ToList(); sc.Key = key; Lay(sc, false, true);
            var to = sc.T + (float)(Q.L(sw, "t") / 1000.0); for (float x = sc.T; x < to; x += 1 / 120f) { sc.T = x; Step(sc, 1 / 120f); } sc.T = to;
        } else {
            for (int i = 0; i < n; i++) sc.Tiles.Add(tile(item(i, 1000), i));
            var si = q.ContainsKey("sel") ? (int)Q.L(q, "sel") : -1; var sf = q.ContainsKey("selFrom") ? (int)Q.L(q, "selFrom") : -1; Func<int, long> hw = i => i >= 0 && i < sc.Tiles.Count ? sc.Tiles[i].It.hwnd : 0;
            sc.Sel = q.ContainsKey("selT") ? hw(sf) : hw(si);
            Lay(sc, true, false); SettleTo(sc, q.ContainsKey("t") ? (float)(Q.L(q, "t") / 1000.0) : 2);
            if (q.ContainsKey("selT")) { sc.SelWas = sc.Sel; sc.Sel = hw(si); var to = sc.T + (float)(Q.L(q, "selT") / 1000.0); for (float x = sc.T; x < to; x += 1 / 120f) { sc.T = x; Step(sc, 1 / 120f); } sc.T = to; }
            if (q.ContainsKey("closed")) { var ci = (int)Q.L(q, "closed"); if (ci >= 0 && ci < sc.Tiles.Count && sc.Tiles.Count > 1) { /* as PvForm.Apply does when a window closes */
                var t = sc.Tiles[ci]; var gap = t.Target; t.Going = 0; t.Fold = true; t.Target = t.Now(); sc.Leaving.Add(t); sc.Tiles.RemoveAt(ci); Lay(sc, false, false); Knock(sc, gap);
                var to = sc.T + (float)(Q.L(q, "closedT") / 1000.0); for (float x = sc.T; x < to; x += 1 / 120f) { sc.T = x; Step(sc, 1 / 120f); } sc.T = to; } }
        }
        sc.Glass = GlassFor(sc.L.Panel.Size, scale); sc.GlassFor = sc.L.Panel.Size;
        if (q.ContainsKey("going")) { var gi = (int)Q.L(q, "going"); if (gi >= 0 && gi < sc.Tiles.Count) { var t = sc.Tiles[gi]; t.Going = (float)(q.ContainsKey("goingT") ? Convert.ToDouble(q["goingT"]) : 0.5); t.Fold = true; } }
        if (q.ContainsKey("out_ms")) sc.Out = (float)(Q.L(q, "out_ms") / 1000.0 / 0.13);
        if (sc.Hover >= 0 && sc.Hover < sc.Tiles.Count) { sc.Tiles[sc.Hover].Hot.Jump(1); var hr = TileRect(sc, sc.Tiles[sc.Hover]); var hd = q.ContainsKey("hand") ? q["hand"] as Dictionary<string, object> : null; float fx = hd == null ? 0.42f : Convert.ToSingle(hd["x"]), fy = hd == null ? 0.22f : Convert.ToSingle(hd["y"]); sc.Hand = new PointF(hr.X + hr.Width * fx, hr.Y + hr.Height * fy); sc.Hx.Jump(sc.Hand.X); sc.Hy.Jump(sc.Hand.Y); sc.HandOn = true; }
        if (q.ContainsKey("press")) { sc.Pressed = (int)Q.L(q, "press"); sc.PressedClose = Q.B(q, "pressClose"); sc.Held = true; if (!sc.Calm) sc.Push.Jump(1); }
        using (var b = new Bitmap(W, H, PixelFormat.Format32bppPArgb)) using (var g = Graphics.FromImage(b)) {
            var bar = Desk(g, mon, key, n);
            if (q.ContainsKey("peek")) { /* the veil goes under the bar (the bar's own window stays over it), so the bar's strip is left as it is */
                var pi = (int)Q.L(q, "peek"); g.SetClip(bar, CombineMode.Exclude); PeekForm.Veil(g, new Rectangle(0, 0, W, H), scale, 1);
                if (pi >= 0 && pi < sc.Tiles.Count) { var wr = new RectangleF(160 * scale, 100 * scale, 1100 * scale, 700 * scale); PeekForm.Edge(g, Rectangle.Round(wr), scale, 1); Fake(g, wr, sc.Tiles[pi], 1); }
                g.ResetClip();
            }
            int frames = q.ContainsKey("frames") ? Math.Max(1, (int)Q.L(q, "frames")) : 1; var watch = new Stopwatch();
            using (var layer = new Bitmap(W, H, PixelFormat.Format32bppPArgb)) using (var lg = Graphics.FromImage(layer)) {
                for (int f = 0; f < frames; f++) { lg.CompositingMode = CompositingMode.SourceCopy; lg.Clear(Color.Transparent); lg.CompositingMode = CompositingMode.SourceOver; watch.Start(); Render(lg, sc, false, frames > 1 /* timed as the live window draws: it fades as a whole */); lg.Flush(FlushIntention.Sync); watch.Stop(); }
                g.DrawImageUnscaled(layer, 0, 0);
            }
            var o = Q.S(q, "out"); if (o != "") Glass.Png(b, o);
            Func<RectangleF, object> box = r => new { x = r.X, y = r.Y, w = r.Width, h = r.Height };
            var res = new { w = W, h = H, panel = box(sc.Grow(sc.PanelNow())), target = box(sc.L.Panel), key = box(sc.Key), below = sc.L.Below, tiles = sc.Tiles.Select(t => box(TileRect(sc, t))).ToList(), wells = sc.Tiles.Select(t => { var r = TileRect(sc, t); return box(FitIn(PvLayout.Well(r, TileU(sc, t, r)), t.Src)); }).ToList(), closes = sc.Tiles.Select(t => { var r = TileRect(sc, t); return box(PvLayout.Close(r, TileU(sc, t, r))); }).ToList(), cols = sc.L.Cols, rows = sc.L.Rows, k = sc.L.K, shown = sc.Tiles.Count, leaving = sc.Leaving.Count, ms = watch.Elapsed.TotalMilliseconds / frames, alpha = sc.Alpha(), scaleNow = sc.Scale(), pop = sc.Pop.X, stretch = sc.Stretch(), bumps = sc.Tiles.Select(t => t.Bump.X).ToList(), icons = sc.Tiles.Count(t => t.Icon != null), titles = sc.Tiles.Select(t => t.It.title).ToList(), sel = sc.Tiles.FindIndex(t => t.It.hwnd == sc.Sel && sc.Sel != 0), picked = sc.Tiles.Select(t => t.Sel.X).ToList() };
            foreach (var t in sc.Tiles.Concat(sc.Leaving)) t.Free(); foreach (var i in icons.Values) if (i != null) i.Dispose(); if (sc.Glass != null) sc.Glass.Dispose();
            return res;
        }
    }
    static List<string> Strs(Dictionary<string, object> q, string k) { var l = q.ContainsKey(k) ? q[k] as System.Collections.ArrayList : null; return l == null ? new List<string>() : l.Cast<object>().Select(Convert.ToString).ToList(); }
    static HashSet<int> Ints(Dictionary<string, object> q, string k) { var l = q.ContainsKey(k) ? q[k] as System.Collections.ArrayList : null; return l == null ? new HashSet<int>() : new HashSet<int>(l.Cast<object>().Select(Convert.ToInt32)); }

    /// A made-up desktop under the previews in checks: a dark wallpaper, a window, and the 3D bar's strip with its keys (the one rested on lifted).
    static RectangleF Desk(Graphics g, SnipMon m, RectangleF key, int n) {
        var r = m.Rect; Glass.Smooth(g); var k = m.Scale;
        using (var w = new LinearGradientBrush(r, Color.FromArgb(24, 40, 74), Color.FromArgb(64, 28, 58), 35f)) g.FillRectangle(w, r);
        using (var p = new GraphicsPath()) { p.AddEllipse(r.Width * .5f, r.Height * .05f, r.Width * .6f, r.Height * .8f); using (var pb = new PathGradientBrush(p) { CenterColor = Color.FromArgb(120, 120, 170, 255), SurroundColors = new[] { Color.FromArgb(0, 0, 0, 0) } }) g.FillPath(pb, p); }
        var win = new RectangleF(140 * k, 90 * k, 1100 * k, 640 * k);
        using (var p = Glass.Round(win, 8 * k)) using (var f = new SolidBrush(Color.FromArgb(242, 244, 248))) g.FillPath(f, p);
        using (var t = new SolidBrush(Color.FromArgb(224, 228, 236))) g.FillRectangle(t, win.X, win.Y + 8 * k, win.Width, 30 * k);
        using (var line = new SolidBrush(Color.FromArgb(206, 211, 220))) for (int i = 0; i < 12; i++) g.FillRectangle(line, win.X + 24 * k, win.Y + 70 * k + i * 30 * k, (win.Width - 48 * k) * (0.5f + (i * 37 % 50) / 100f), 11 * k);
        float bw = 940 * k, bh = 64 * k; var bar = new RectangleF(r.Width / 2f - bw / 2, key.Bottom + 6 * k + 18 * k - bh / 2 + 10 * k, bw, bh); if (bar.Bottom > r.Bottom - 8 * k) bar.Y = r.Bottom - 8 * k - bh;
        using (var p = Glass.Round(bar, 18 * k)) { using (var f = new LinearGradientBrush(new PointF(0, bar.Top), new PointF(0, bar.Bottom), Color.FromArgb(236, 22, 28, 40), Color.FromArgb(240, 8, 10, 16))) g.FillPath(f, p); using (var rim = new Pen(Color.FromArgb(70, Glass.Accent), 1.4f * k)) g.DrawPath(rim, p); }
        for (int i = -7; i <= 7; i++) { var kx = key.X + i * 52 * k; if (i == 0 || kx < bar.X + 10 * k || kx + key.Width > bar.Right - 10 * k) continue; var kr = new RectangleF(kx, key.Y + 30 * k, key.Width, key.Height - 12 * k); using (var p = Glass.Round(kr, 10 * k)) { using (var f = new SolidBrush(Color.FromArgb(60, 150, 180, 240))) g.FillPath(f, p); using (var rim = new Pen(Color.FromArgb(70, 255, 255, 255), k)) g.DrawPath(rim, p); } }
        KeyFace(g, key, k);
        return new RectangleF(bar.X - 20 * k, key.Y - 4 * k, bar.Width + 40 * k, r.Bottom - key.Y + 4 * k);
    }
    /// The key rested on, lifted and lit, as the bar draws it.
    static void KeyFace(Graphics g, RectangleF key, float k) {
        using (var p = new GraphicsPath()) { p.AddEllipse(key.X - 18 * k, key.Bottom - 6 * k, key.Width + 36 * k, 22 * k); using (var pb = new PathGradientBrush(p) { CenterColor = Color.FromArgb(120, 96, 156, 255), SurroundColors = new[] { Color.FromArgb(0, 96, 156, 255) } }) g.FillPath(pb, p); }
        using (var p = Glass.Round(key, 11 * k)) { using (var f = new LinearGradientBrush(new PointF(0, key.Top), new PointF(0, key.Bottom), Color.FromArgb(220, 120, 170, 255), Color.FromArgb(220, 52, 92, 200))) g.FillPath(f, p); using (var rim = new Pen(Color.FromArgb(200, 200, 226, 255), 1.4f * k)) g.DrawPath(rim, p); }
        using (var p = Glass.Round(new RectangleF(key.X + key.Width * 0.27f, key.Y + key.Height * 0.25f, key.Width * 0.46f, key.Height * 0.46f), 6 * k)) using (var f = new SolidBrush(Color.FromArgb(235, 255, 255, 255))) g.FillPath(f, p);
    }
}

/// The live previews window: a band of the screen above the key (the screen's width, as tall as the glass needs), see-through where
/// nothing is drawn, so clicks there reach the apps below.
class PvForm : LayeredForm {
    readonly PreviewView v; PvScene sc; readonly System.Windows.Forms.Timer frame = new System.Windows.Forms.Timer { Interval = 8 };
    readonly Stopwatch watch = new Stopwatch(); double last; bool visible, ticking, inside; long asked; readonly Dictionary<string, Bitmap> icons = new Dictionary<string, Bitmap>(StringComparer.OrdinalIgnoreCase);
    Rectangle band, drawn; bool full = true; double firstMs;

    public PvForm(PreviewView v) : base("Window previews") { this.v = v; frame.Tick += (s, e) => Frame(); }
    PvTile NewTile(PvItem it) { var t = new PvTile { It = it, Icon = SwitcherView.IconOf(it.exe, (IntPtr)it.hwnd, icons) }; Thumb(t); return t; }

    /// New previews, or (while showing) another key's: laid out at once; another key's arrive without a second wait.
    public void Apply(PvSnap s) {
        asked = s.Asked;
        if (sc == null || sc.Out >= 0 || sc.Mon.Rect != s.Mon.Rect) {
            Drop(false); sc = new PvScene { Mon = s.Mon, S = Math.Max(1, s.Mon.Scale), Calm = s.Calm, Key = Local(s.Key, s.Mon), Sel = s.Sel };
            foreach (var it in s.Items) sc.Tiles.Add(NewTile(it));
            PreviewView.Lay(sc, true, false); NewGlass(); Band(true); sc.T = 0; last = 0; watch.Restart(); firstMs = 0; full = true;
            PreviewView.Step(sc, 0); Paint_(); Place(); ShowAt(new Point(sc.Mon.Rect.X + band.X, sc.Mon.Rect.Y + band.Y)); visible = true;
            v.Owner.Shown(sc.Tiles.Count, Previews.Clock.ElapsedMilliseconds - asked, firstMs); Kick(); return;
        }
        sc.Calm = s.Calm; var key = Local(s.Key, s.Mon); var other = key != sc.Key; sc.Key = key; if (sc.Sel != s.Sel) sc.SelWas = sc.Sel; sc.Sel = s.Sel;
        var keep = new HashSet<long>(s.Items.Select(i => i.hwnd)); var had = sc.Tiles.ToDictionary(t => t.It.hwnd);
        var gaps = new List<RectangleF>(); foreach (var t in sc.Tiles.Where(t => !keep.Contains(t.It.hwnd)).ToList()) { if (!other) gaps.Add(t.Target); t.Going = 0; t.Fold = !other; t.Target = t.Now(); sc.Leaving.Add(t); Thumbs.Drop(ref t.Thumb); }
        sc.Tiles = s.Items.Select(i => { PvTile t; if (!other && had.TryGetValue(i.hwnd, out t)) { t.It.closing = i.closing; t.It.title = i.title; t.It.minimized = i.minimized; return t; } if (other && had.TryGetValue(i.hwnd, out t)) { Thumbs.Drop(ref t.Thumb); t.Free(); } return NewTile(i); }).ToList();
        if (sc.Hover >= sc.Tiles.Count) sc.Hover = -1;
        var size = sc.L.Panel.Size; PreviewView.Lay(sc, false, other); if (size != sc.L.Panel.Size) NewGlass(); foreach (var gp in gaps) PreviewView.Knock(sc, gp);
        if (other) { sc.Pressed = -1; sc.Held = false; sc.Push.Jump(0); }
        if (sc.Tiles.Count == 0) { Away(false); return; }
        Band(false); Kick();
    }
    /// Picks out another window's tile (the key was clicked again and brought it forward): the ring moves over on its spring.
    public void Select(long h) { if (sc == null || sc.Out >= 0 || sc.Sel == h) return; sc.SelWas = sc.Sel; sc.Sel = h; Kick(); }
    static RectangleF Local(RectangleF r, SnipMon m) { return new RectangleF(r.X - m.Rect.X, r.Y - m.Rect.Y, r.Width, r.Height); }
    void NewGlass() { if (sc.Glass != null) sc.Glass.Dispose(); sc.Glass = PreviewView.GlassFor(sc.L.Panel.Size, sc.S); sc.GlassFor = sc.L.Panel.Size; }

    /// The strip of the screen the window covers: room for the glass, its rise, its shadow and its overshoot. Grows when it must.
    void Band(bool fresh) {
        var p = sc.L.Panel; var m = PreviewView.Margin(sc.S) + 30 * sc.S; int top = (int)Math.Floor(Math.Min(p.Y, sc.Key.Y) - m), bottom = (int)Math.Ceiling(Math.Max(p.Bottom, sc.Key.Y) + m);
        if (sc.L.Below) { top = (int)Math.Floor(Math.Min(p.Y, sc.Key.Bottom) - m); bottom = (int)Math.Ceiling(p.Bottom + m); }
        top = Math.Max(0, top); bottom = Math.Min(sc.Mon.Rect.Height, bottom);
        var want = new Rectangle(0, top, sc.Mon.Rect.Width, Math.Max(1, bottom - top));
        if (!fresh && band.Contains(want)) return;
        band = fresh ? want : Rectangle.Union(band, want); if (Surface(band.Size)) full = true; full = true;
        if (visible) ShowAt(new Point(sc.Mon.Rect.X + band.X, sc.Mon.Rect.Y + band.Y));
    }
    void Kick() { if (sc != null && !frame.Enabled) { last = watch.Elapsed.TotalSeconds - 1 / 120.0; frame.Start(); Fine(true); } }
    void Fine(bool on) { if (on == ticking) return; ticking = on; if (on) timeBeginPeriod(1); else timeEndPeriod(1); }

    /// Going away: a short sink and fade (at once with Less motion, or when asked to).
    public void Away(bool now) { if (sc == null) return; if (!visible || sc.Calm || now) { Drop(); return; } if (sc.Out < 0) sc.Out = 0; Kick(); }

    void Frame() {
        if (sc == null) { frame.Stop(); Fine(false); return; }
        var t = watch.Elapsed.TotalSeconds; var dt = (float)Math.Min(1 / 30.0, Math.Max(0, t - last)); last = t; sc.T += dt;
        var moving = PreviewView.Step(sc, dt);
        if (sc.Out >= 0) { sc.Out += dt / 0.13f; moving = true; if (sc.Out >= 1) { Drop(); return; } }
        Paint_(); Place();
        if (!moving) { frame.Stop(); Fine(false); }
    }
    void Paint_() {
        var t0 = Stopwatch.GetTimestamp(); var p = sc.Grow(sc.PanelNow()); var m = PreviewView.Margin(sc.S) + 12 * sc.S; p.Inflate(m, m);
        var area = Rectangle.Round(p); area.Offset(-band.X, -band.Y); area.Intersect(new Rectangle(Point.Empty, band.Size));
        var dirty = full ? new Rectangle(Point.Empty, band.Size) : Rectangle.Union(area, drawn); drawn = area;
        Sg.ResetTransform(); Sg.SetClip(dirty); Sg.CompositingMode = CompositingMode.SourceCopy; Sg.Clear(Color.Transparent); Sg.CompositingMode = CompositingMode.SourceOver;
        Sg.TranslateTransform(-band.X, -band.Y); PreviewView.Render(Sg, sc, true, true); Sg.ResetTransform(); Sg.ResetClip(); Sg.Flush(FlushIntention.Sync);
        Push(new Point(sc.Mon.Rect.X + band.X, sc.Mon.Rect.Y + band.Y), dirty, (byte)Math.Max(0, Math.Min(255, sc.Alpha() * 255))); full = false;
        if (firstMs == 0) firstMs = (Stopwatch.GetTimestamp() - t0) * 1000.0 / Stopwatch.Frequency;
        var g = Rectangle.Round(sc.Grow(sc.PanelNow())); g.Offset(sc.Mon.Rect.X, sc.Mon.Rect.Y); v.Where(sc.Out >= 0 ? Rectangle.Empty : g);
    }

    // ---- the windows' own pictures (Windows draws them over ours; we only say where)
    void Thumb(PvTile t) { N.RECT c; SizeF s; bool live; t.Thumb = Thumbs.Make(Handle, (IntPtr)t.It.hwnd, out c, out s, out live); t.Crop = c; t.Src = s; t.Live = live && t.Thumb != IntPtr.Zero; }
    void Place() {
        var a = sc.Alpha();
        foreach (var t in sc.Tiles) {
            if (t.Thumb == IntPtr.Zero) continue; var r = PreviewView.TileRect(sc, t); var u = sc.U * (r.Height / Math.Max(1, t.Target.Height));
            var fit = PreviewView.FitIn(PvLayout.Well(r, u), t.Src); fit.Offset(-band.X, -band.Y);
            Thumbs.Put(t.Thumb, Rectangle.Round(fit), t.Crop, a * sc.TileAlpha(t) * (t.It.minimized ? 0.86f : 1));
        }
    }

    /// Hidden again, and every live picture let go.
    public void Drop(bool tell = true) {
        if (frame.Enabled) frame.Stop(); Fine(false); v.Where(Rectangle.Empty);
        if (sc != null) { foreach (var t in sc.Tiles.Concat(sc.Leaving)) { Thumbs.Drop(ref t.Thumb); t.Free(); } if (sc.Glass != null) sc.Glass.Dispose(); sc = null; }
        if (visible) { visible = false; HideNow(); if (tell) v.Owner.FromView("gone", 0); }
        inside = false;
    }

    // ---- the hand (over the glass: its own window gets the pointer)
    int Hit(Point p, out bool close) {
        close = false; if (sc == null || sc.L == null || sc.Out >= 0) return -1; p.Offset(band.X, band.Y);
        for (int i = 0; i < sc.Tiles.Count; i++) { var r = PreviewView.TileRect(sc, sc.Tiles[i]); if (!r.Contains(p)) continue; var x = PvLayout.Close(r, sc.U * (r.Height / Math.Max(1, sc.Tiles[i].Target.Height))); x.Inflate(4 * sc.S, 4 * sc.S); close = x.Contains(p); return i; }
        return -1;
    }
    protected override void OnMouseMove(MouseEventArgs e) {
        if (sc == null || sc.Out >= 0) return; if (!inside) { inside = true; v.Owner.FromView("enter", 0); }
        bool c; var i = Hit(e.Location, out c);
        var hand = new PointF(e.X + band.X, e.Y + band.Y); sc.Hand = hand; if (!sc.HandOn || sc.Hover < 0) { sc.Hx.Jump(hand.X); sc.Hy.Jump(hand.Y); sc.HandOn = true; } /* the light starts where the hand comes in, then follows it */
        if (i != sc.Hover || c != sc.HoverClose) { var was = sc.Hover; sc.Hover = i; sc.HoverClose = c; Kick(); if (i != was) v.Owner.FromView("tile", i >= 0 ? sc.Tiles[i].It.hwnd : 0); }
        else if (i >= 0) Kick(); /* the light follows the hand across the tile (and stops asking for frames once it has caught up) */
    }
    protected override void OnMouseLeave(EventArgs e) { inside = false; if (sc != null) { if (sc.Held && sc.Out < 0) { sc.Held = false; Kick(); } if (sc.Hover >= 0) { sc.Hover = -1; Kick(); v.Owner.FromView("tile", 0); } v.Owner.FromView("leave", 0); } base.OnMouseLeave(e); }
    protected override void OnMouseDown(MouseEventArgs e) {
        if (sc == null || sc.Out >= 0) return; bool c; var i = Hit(e.Location, out c); if (i < 0) return;
        var h = sc.Tiles[i].It.hwnd;
        if (e.Button == MouseButtons.Left) { sc.Pressed = i; sc.PressedClose = c; sc.Held = true; Kick(); } /* it gives under the press (the one picked stays pressed in as the glass goes) */
        if (e.Button == MouseButtons.Middle || e.Button == MouseButtons.Left && c) v.Owner.FromView("close", h);
        else if (e.Button == MouseButtons.Left) v.Owner.FromView("pick", h);
    }
    protected override void OnMouseUp(MouseEventArgs e) { if (sc != null && sc.Held) { sc.Held = false; Kick(); } base.OnMouseUp(e); }
    protected override void Dispose(bool d) { if (d) { Drop(); foreach (var b in icons.Values) if (b != null) b.Dispose(); } base.Dispose(d); }
    [DllImport("winmm")] static extern uint timeBeginPeriod(uint ms);
    [DllImport("winmm")] static extern uint timeEndPeriod(uint ms);
}

/// Peek: the window rested on, where it really is, with everything else on its screen dimmed behind a dark veil. The veil lies under
/// the bar and the previews (they stay as they are) and lets every click through. It is drawn once and faded as a whole.
class PeekForm : LayeredForm {
    IntPtr thumb, win; N.RECT crop; Rectangle mon, at; float a; int dir; readonly System.Windows.Forms.Timer frame = new System.Windows.Forms.Timer { Interval = 8 }; readonly Stopwatch watch = new Stopwatch(); double last;
    public PeekForm() : base("Window peek") { PassThrough = true; frame.Tick += (s, e) => Frame(); }
    public bool Showing { get { return win != IntPtr.Zero; } }

    /// The veil: deep and slightly blue, darker toward the edges, so the window peeked at stands out.
    public static void Veil(Graphics g, Rectangle r, float s, float a) {
        using (var b = new SolidBrush(Color.FromArgb((int)(176 * a), 5, 7, 12))) g.FillRectangle(b, r);
        using (var p = new GraphicsPath()) { p.AddEllipse(r.X - r.Width * 0.2f, r.Y - r.Height * 0.25f, r.Width * 1.4f, r.Height * 1.5f); using (var pb = new PathGradientBrush(p) { CenterColor = Color.FromArgb(0, 0, 0, 0), SurroundColors = new[] { Color.FromArgb((int)(70 * a), 0, 0, 0) } }) g.FillPath(pb, p); }
    }
    /// A soft light round the window peeked at, in the bar's blue, so its edges read against the veil.
    public static void Edge(Graphics g, Rectangle w, float s, float a) {
        Glass.Smooth(g);
        for (int i = 4; i >= 1; i--) { var o = i * 3 * s; using (var p = Glass.Round(new RectangleF(w.X - o, w.Y - o, w.Width + o * 2, w.Height + o * 2), 8 * s + o)) using (var b = new SolidBrush(Color.FromArgb((int)((6 + (4 - i) * 5) * a), Glass.Accent))) g.FillPath(b, p); }
        using (var p = Glass.Round(new RectangleF(w.X - 1, w.Y - 1, w.Width + 2, w.Height + 2), 8 * s)) using (var pen = new Pen(Color.FromArgb((int)(150 * a), 150, 196, 255), Math.Max(1f, s))) g.DrawPath(pen, p);
    }

    /// Peeks at h (under the previews' window "over"). A minimised window, or one Windows has no picture of, is not peeked at.
    public void On_(IntPtr h, IntPtr over) {
        if (h == win && dir >= 0 && Showing) return;
        if (N.IsIconic(h) || !N.IsWindow(h)) { Off(false); return; }
        N.RECT f; if (K.DwmGetWindowAttribute(h, 9, out f, 16) != 0) { Off(false); return; }
        var m = Frozen.Monitors().FirstOrDefault(x => x.Rect.Contains(new Point((f.L + f.R) / 2, (f.T + f.B) / 2))) ?? Frozen.Monitors().FirstOrDefault(x => x.Primary); if (m == null) return;
        Thumbs.Drop(ref thumb); win = h; mon = m.Rect; at = Rectangle.FromLTRB(f.L - mon.X, f.T - mon.Y, f.R - mon.X, f.B - mon.Y);
        Surface(mon.Size); Sg.CompositingMode = CompositingMode.SourceCopy; Sg.Clear(Color.Transparent); Sg.CompositingMode = CompositingMode.SourceOver;
        Veil(Sg, new Rectangle(Point.Empty, mon.Size), Math.Max(1, m.Scale), 1); Edge(Sg, at, Math.Max(1, m.Scale), 1);
        using (var clear = new GraphicsPath()) { clear.AddRectangle(at); Sg.SetClip(clear); Sg.CompositingMode = CompositingMode.SourceCopy; Sg.Clear(Color.Transparent); Sg.CompositingMode = CompositingMode.SourceOver; Sg.ResetClip(); } /* the window's own place is left clear: its live picture goes there */
        Sg.Flush(FlushIntention.Sync);
        SizeF src; bool live; thumb = Thumbs.Make(Handle, h, out crop, out src, out live);
        Push(mon.Location, Rectangle.Empty, (byte)(a * 255)); ShowAt(mon.Location); Below(over);
        Thumbs.Put(thumb, at, crop, a); dir = 1; Run();
    }
    /// Off again: a quick fade (now: at once).
    public void Off(bool now) { if (!Showing) return; if (now) { Gone(); return; } dir = -1; Run(); }
    void Run() { if (!frame.Enabled) { watch.Restart(); last = 0; frame.Start(); } }
    void Frame() {
        var t = watch.Elapsed.TotalSeconds; var dt = (float)Math.Min(1 / 30.0, t - last); last = t;
        a = Math.Max(0, Math.Min(1, a + dir * dt / (dir > 0 ? 0.18f : 0.12f)));
        if (dir < 0 && a <= 0) { Gone(); return; }
        var e = dir > 0 ? Weight.Smooth(a) : PvScene.Ease(a); Push(mon.Location, Rectangle.Empty, (byte)(e * 255)); Thumbs.Put(thumb, at, crop, e); /* the veil comes in gently (no edge at either end) and goes quickly */
        if (dir > 0 && a >= 1) frame.Stop();
    }
    void Gone() { frame.Stop(); a = 0; dir = 0; Thumbs.Drop(ref thumb); win = IntPtr.Zero; HideNow(); FreeSurface(); }
    /// Under the previews and under the bar's own window, whichever of the two is lower, so both stay over the veil.
    void Below(IntPtr over) {
        var bar = IntPtr.Zero; N.EnumWindows((h, l) => { if (N.IsWindowVisible(h) && N.Text(h) == "Workstation bar") { bar = h; return false; } return true; }, IntPtr.Zero);
        int ib = -1, io = -1, i = 0; for (var h = N.GetTopWindow(IntPtr.Zero); h != IntPtr.Zero && (ib < 0 || io < 0) && i < 4000; h = N.GetWindow(h, N.GW_HWNDNEXT), i++) { if (h == bar) ib = i; if (h == over) io = i; }
        Under(bar != IntPtr.Zero && ib > io ? bar : over);
    }
}
