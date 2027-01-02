// The Game Bar's overlay (GameBar.cs decides, this draws), in game mode's look: near-black glass, white words, white for what is on and
// red for recording, the game left visible under a light veil. Four cards: the game and the time across the top, Capture and
// Performance down the left, Sound down the right, and a line at the bottom saying how to go back.
// It takes the keyboard while open (so the game lets go of the mouse) and gives it back to the game when it closes. Windows leaves it
// out of every capture (our screenshots and clips, and any other app's), so it is never in a picture of the game.
// How it moves: the veil fades in; the cards slide in from their own edge with momentum, one after another, squashing a hair as they
// are thrown and stretching on as they brake, carrying a little past their place and settling (springs with real weight); inside each,
// the big buttons pop up and the meters and sliders fill to their levels a moment after their card lands. A button under the hand lifts
// into a light that follows the pointer; pressed, it gives, and let go it springs back past its place. A slider's knob has mass: it runs
// after the hand on a spring, stretching as it goes, and grows while held. Going back, it all fades as the cards are drawn back.
// Depth: each card's glass (a tight contact shadow under a wide soft one, a dark hairline outside the rim, a sheen over the top, a
// thread of light along the top edge) is drawn once and kept, so a frame only puts it down and writes the words.
// Less motion: it simply appears and goes. Nothing moves or is drawn while nothing changes: the numbers are drawn again once a second.
// RenderFile draws one moment into a picture for checks (gamebar.test.render); nothing is shown.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Linq;
using System.Threading;
using System.Windows.Forms;

/// A place to click: what it is, and for sliders and mutes, whose (-1: the speakers).
class GbSpot { public string Kind; public int Pid; public RectangleF R, Track; }

class GbScene {
    public GbSnap Snap; public float S = 1; public Size Size; public float T; public float Out = -1; public bool Calm;
    public Spring Top, Cap, Perf, Snd, Hint; public string Hover = ""; public string Press = ""; public int Drag = int.MinValue; public readonly Dictionary<string, Spring> Hot = new Dictionary<string, Spring>();
    /// A press's give (0..1) for each thing pressed; each slider's knob (its level as drawn, running after the real one); the hand and
    /// the light that follows it; the cards' kept glass.
    public readonly Dictionary<string, Spring> Push = new Dictionary<string, Spring>(); public readonly Dictionary<int, Spring> Knob = new Dictionary<int, Spring>();
    public PointF Hand; public Spring Hx, Hy; public bool HandOn; public readonly Dictionary<string, Bitmap> Kept = new Dictionary<string, Bitmap>();
    public void Free() { foreach (var b in Kept.Values) b.Dispose(); Kept.Clear(); }
    /// When each card starts in (s after opening), and its spring: thrown in, it carries a little past its place.
    public static readonly float[] Born = { 0, 0.035f, 0.085f, 0.06f, 0.14f }; public const float CardK = 300, CardZ = 0.6f;
    /// How far a card's insides have filled in (the meters and sliders rise to their levels a moment after the card lands).
    public float Fill(int card, float later = 0) { if (Calm) return 1; return 1 - Weight.Left(T - Born[card] - 0.06f - later, 240, 0.78f); }
    public static readonly float EntranceT = 0.14f + 0.06f + 0.09f + Weight.Settle(240, 0.78f, 0.003f);
    public List<GbSpot> Spots = new List<GbSpot>(); public RectangleF TopR, CapR, PerfR, SndR, HintR;
    public static float Ease(float t) { t = Math.Max(0, Math.Min(1, t)); return 1 - (float)Math.Pow(1 - t, 3); }
    public float Alpha() { var a = Calm ? 1 : Ease(T / 0.14f); if (Out >= 0) a *= 1 - Ease(Out); return a; }
    public float Back() { return Out >= 0 && !Calm ? Weight.Clamp01(Out) * Weight.Clamp01(Out) : 0; } /* drawn back quicker and quicker, as if pulled */
}

class GameBarView {
    readonly GameBar owner; GbForm form; GbChip chip; Thread thread; readonly ManualResetEventSlim made = new ManualResetEventSlim();
    public GameBarView(GameBar owner) { this.owner = owner; }
    public void Warm() {
        thread = new Thread(() => {
            var old = Dpi.Physical();
            try { form = new GbForm(this); var h = form.Handle; chip = new GbChip(); h = chip.Handle; made.Set();
                  var warm = new System.Windows.Forms.Timer { Interval = 6000 }; warm.Tick += (s, e) => { warm.Stop(); warm.Dispose(); var sw = Stopwatch.StartNew(); try { RenderFile(new Dictionary<string, object> { { "w", 480L }, { "h", 270L }, { "t", 60L } }); form.WarmVeil(); } catch (Exception x) { Core.Log("gamebar warm: " + x.Message); } Core.Log("gamebar: made ready in " + sw.ElapsedMilliseconds + " ms (its drawing code and fonts, once, a while after the start)"); };
                  warm.Start(); /* the first Win+G then draws as quickly as the rest: cold, it took about a second in Windows Sandbox */
                  Application.Run(new ApplicationContext()); }
            catch (Exception x) { Core.Log("gamebar view: " + x); made.Set(); }
            finally { Dpi.Back(old); }
        }) { IsBackground = true, Name = "gamebar" };
        thread.SetApartmentState(ApartmentState.STA); thread.Start(); made.Wait(3000);
    }
    void On(Action a) { var f = form; if (f == null || !f.IsHandleCreated) return; try { f.BeginInvoke((Action)(() => { try { a(); } catch (Exception x) { Core.Log("gamebar view: " + x); } })); } catch (Exception x) { Core.Log("gamebar view: " + x.Message); } }
    public void Show(GbSnap s) { On(() => { chip.Off(); form.Open(s); }); }
    public void Update(GbSnap s) { On(() => form.Fresh(s)); }
    public void Hide() { On(() => form.Away()); }
    public void Chip(SnipMon mon, double secs) { On(() => { if (mon == null) chip.Off(); else chip.Put(mon, secs); }); }
    public void End() { On(() => { form.Drop(); chip.Off(); Application.ExitThread(); }); }
    internal GameBar Owner { get { return owner; } }

    // ---- the look
    static readonly Color Ink = Color.FromArgb(243, 244, 246), Soft = Color.FromArgb(198, 203, 213), Dim = Color.FromArgb(150, 156, 170), Rec = Color.FromArgb(255, 72, 82);
    static Color Al(Color c, float a) { return Color.FromArgb(Math.Max(0, Math.Min(255, (int)(c.A * a))), c.R, c.G, c.B); }
    static Font F(float px, bool bold = false, bool display = false) { return new Font(display ? "Segoe UI Variable Display" : bold ? "Segoe UI Semibold" : "Segoe UI", Math.Max(1f, px), display ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel); }

    /// Where every card goes on a screen of this size, at this scale (the veil covers the rest).
    public static void Lay(GbScene sc) {
        float s = sc.S, W = sc.Size.Width, H = sc.Size.Height, m = Math.Max(24 * s, Math.Min(48 * s, W * 0.025f));
        sc.TopR = new RectangleF(W / 2 - 290 * s, 26 * s, 580 * s, 60 * s);
        sc.CapR = new RectangleF(m, 112 * s, 372 * s, 206 * s);
        sc.PerfR = new RectangleF(m, sc.CapR.Bottom + 18 * s, 372 * s, 338 * s);
        int rows = 1 + Math.Max(1, sc.Snap.Apps.Count); sc.SndR = new RectangleF(W - m - 392 * s, 112 * s, 392 * s, (66 + rows * 58 + 10) * s);
        sc.HintR = new RectangleF(W / 2 - 260 * s, H - 74 * s, 520 * s, 40 * s);
        foreach (var pid in new[] { -1 }.Concat(sc.Snap.Apps.Select(a => a.pid))) if (!sc.Knob.ContainsKey(pid)) { var sp = new Spring(); sp.Jump(sc.Calm || sc.T > GbScene.EntranceT ? Level(sc, pid) : 0); sc.Knob[pid] = sp; } /* the sliders fill in as the Sound card lands */
    }
    /// How far each card still is from its place (it slides in from its own edge, and draws back a touch as the overlay goes).
    static PointF Off(GbScene sc, string card) {
        float s = sc.S, b = sc.Back();
        Func<Spring, float> left = sp => sc.Calm ? 0 : (1 - sp.X);
        switch (card) {
            case "top": return new PointF(0, -left(sc.Top) * 30 * s - b * 14 * s);
            case "cap": return new PointF(-left(sc.Cap) * 58 * s - b * 18 * s, 0);
            case "perf": return new PointF(-left(sc.Perf) * 58 * s - b * 18 * s, 0);
            case "snd": return new PointF(left(sc.Snd) * 58 * s + b * 18 * s, 0);
            default: return new PointF(0, left(sc.Hint) * 20 * s + b * 10 * s);
        }
    }
    public static RectangleF At(GbScene sc, string card, RectangleF r) { var o = Off(sc, card); r.Offset(o); return r; }
    /// A card's squash and stretch along the way it slides (x for the side cards, y for the top and the hint), and the small shrink as
    /// the overlay goes: (sx, sy) about its middle.
    static PointF Shape(GbScene sc, string card) {
        if (sc.Calm) return new PointF(1, 1); Spring sp; bool across = card == "cap" || card == "perf" || card == "snd";
        switch (card) { case "top": sp = sc.Top; break; case "cap": sp = sc.Cap; break; case "perf": sp = sc.Perf; break; case "snd": sp = sc.Snd; break; default: sp = sc.Hint; break; }
        var st = sp.X <= 0.001f && sp.V == 0 ? 0 : Weight.Stretch(sp.X, sp.V, 1, GbScene.CardK, GbScene.CardZ, 1 / 9000f, 0.035f);
        return across ? new PointF(1 + st, 1) : new PointF(1, 1 + st);
    }
    /// One card's part: its glass is drawn shaped (squashed or stretched along its way, about its middle) while it moves, its words ride
    /// on it as they are (words drawn through a scale are slow and soft, and a few per cent reads on the glass's edges alone).
    [ThreadStatic] static PointF shaping;
    static void Shaped(Graphics g, GbScene sc, string card, RectangleF r, Action draw) { shaping = Shape(sc, card); try { draw(); } finally { shaping = new PointF(1, 1); } }
    public static bool Step(GbScene sc, float dt) {
        bool moving = false;
        Func<float, float> due = born => sc.T - born;
        for (int i = 0; i < GbScene.Born.Length; i++) { var x = new KeyValuePair<int, float>(i, GbScene.Born[i]);
            var to = due(x.Value) >= 0 ? 1f : 0f;
            switch (x.Key) { case 0: moving |= Go(ref sc.Top, to, sc.Calm, dt); break; case 1: moving |= Go(ref sc.Cap, to, sc.Calm, dt); break; case 2: moving |= Go(ref sc.Perf, to, sc.Calm, dt); break; case 3: moving |= Go(ref sc.Snd, to, sc.Calm, dt); break; default: moving |= Go(ref sc.Hint, to, sc.Calm, dt); break; }
        }
        foreach (var k in sc.Hot.Keys.ToList()) { var sp = sc.Hot[k]; var to = k == sc.Hover || (sc.Drag != int.MinValue && k == "slider" + sc.Drag) ? 1f : 0f; if (sc.Calm) sp.Jump(to); else { sp.Step(to, 700, 1, dt); if (sp.Rest(to, 0.004f)) sp.Jump(to); else moving = true; } sc.Hot[k] = sp; }
        foreach (var k in sc.Push.Keys.ToList()) { var sp = sc.Push[k]; var to = k == sc.Press ? 1f : 0f; if (sc.Calm) sp.Jump(0); else if (sp.X != to || sp.V != 0) { if (to > 0) sp.Step(1, 1400, 0.9f, dt); else sp.Step(0, 560, 0.36f, dt); if (Math.Abs(sp.X - to) < 0.004f && Math.Abs(sp.V) < 0.04f) sp.Jump(to); else moving = true; } sc.Push[k] = sp; } /* gives quickly; let go, springs back past its place */
        foreach (var pid in sc.Knob.Keys.ToList()) { var sp = sc.Knob[pid]; var to = Level(sc, pid) * Math.Min(1, sc.Fill(3, pid == -1 ? 0 : 0.03f)); if (sc.Calm) sp.Jump(to); else { sp.Step(to, 900, 0.62f, dt); if (Math.Abs(sp.X - to) < 0.0008f && Math.Abs(sp.V) < 0.01f) sp.Jump(to); else moving = true; } sc.Knob[pid] = sp; } /* the knob has mass: it runs after its level */
        if (sc.HandOn) { if (sc.Calm) { sc.Hx.Jump(sc.Hand.X); sc.Hy.Jump(sc.Hand.Y); } else { sc.Hx.Step(sc.Hand.X, 520, 0.86f, dt); sc.Hy.Step(sc.Hand.Y, 520, 0.86f, dt); if (sc.Hx.Rest(sc.Hand.X, 0.3f) && sc.Hy.Rest(sc.Hand.Y, 0.3f)) { sc.Hx.Jump(sc.Hand.X); sc.Hy.Jump(sc.Hand.Y); } else moving = true; } }
        if (!sc.Calm && sc.T < GbScene.EntranceT) moving = true;
        return moving;
    }
    static bool Go(ref Spring s, float to, bool calm, float dt) { if (calm) { s.Jump(to); return false; } s.Step(to, GbScene.CardK, GbScene.CardZ, dt); if (s.Rest(to, 0.002f)) { s.Jump(to); return false; } return true; }
    public static float Level(GbScene sc, int pid) { if (pid == -1) return Weight.Clamp01(sc.Snap.Master); var a = sc.Snap.Apps.FirstOrDefault(x => x.pid == pid); return a == null ? 0 : Weight.Clamp01(a.level); }
    static float PushOf(GbScene sc, string k) { Spring sp; return sc.Push.TryGetValue(k, out sp) ? sp.X : 0; }
    static float KnobOf(GbScene sc, int pid) { Spring sp; if (!sc.Knob.TryGetValue(pid, out sp)) { sp = new Spring(); sp.Jump(Level(sc, pid)); sc.Knob[pid] = sp; } return sp.X; }
    static PointF HandIn(GbScene sc, RectangleF r) { return sc.HandOn ? new PointF(sc.Hx.X, sc.Hy.X) : new PointF(r.X + r.Width * 0.5f, r.Y + r.Height * 0.25f); }
    static float HotOf(GbScene sc, string k) { Spring sp; if (!sc.Hot.TryGetValue(k, out sp)) { sc.Hot[k] = sp = new Spring(); } return Math.Max(0, Math.Min(1, sp.X)); }

    /// The veil over the game: light enough to see it, darker toward the edges where the cards are.
    public static void Veil(Graphics g, Size size) {
        using (var b = new SolidBrush(Color.FromArgb(96, 4, 5, 8))) g.FillRectangle(b, 0, 0, size.Width, size.Height);
        using (var p = new GraphicsPath()) { p.AddEllipse(-size.Width * 0.25f, -size.Height * 0.3f, size.Width * 1.5f, size.Height * 1.6f); using (var pb = new PathGradientBrush(p) { CenterColor = Color.FromArgb(0, 0, 0, 0), SurroundColors = new[] { Color.FromArgb(120, 0, 0, 0) } }) g.FillPath(pb, p); }
    }
    /// One card of game mode's glass: near-black, a soft shadow, a thin light rim, a faint light along the top.
    /// Drawn once for its size and kept (GbScene.Kept); put down pixel for pixel, or shaped with the card while it moves.
    static void Card(Graphics g, GbScene sc, RectangleF r, float s, bool pill = false) {
        float rad = pill ? r.Height / 2 : 18 * s, m = 28 * s; var key = (pill ? "p" : "c") + (int)Math.Round(r.Width) + "x" + (int)Math.Round(r.Height);
        Bitmap b; if (!sc.Kept.TryGetValue(key, out b)) {
            b = new Bitmap((int)Math.Ceiling(Math.Round(r.Width) + 2 * m), (int)Math.Ceiling(Math.Round(r.Height) + 2 * m), PixelFormat.Format32bppPArgb);
            using (var kg = Graphics.FromImage(b)) { Glass.Smooth(kg); CardArt(kg, new RectangleF(m, m, (float)Math.Round(r.Width), (float)Math.Round(r.Height)), rad, s, pill); }
            sc.Kept[key] = b;
        }
        var k = shaping; if (k.X == 0) k = new PointF(1, 1); int dw = (int)Math.Round(r.Width * (k.X - 1)), dh = (int)Math.Round(r.Height * (k.Y - 1)), x0 = (int)Math.Round(r.X - m - dw / 2f), y0 = (int)Math.Round(r.Y - m - dh / 2f), W = b.Width, H = b.Height;
        var im = g.InterpolationMode; var po = g.PixelOffsetMode; g.InterpolationMode = InterpolationMode.NearestNeighbor; g.PixelOffsetMode = PixelOffsetMode.Half;
        if (dw == 0 && dh == 0) g.DrawImage(b, new Rectangle(x0, y0, W, H), 0, 0, W, H, GraphicsUnit.Pixel);
        else if (dw != 0) { int c1 = (int)(W * 0.4f), c2 = (int)(W * 0.6f); /* squashed or stretched along its way: the ends put down as they are, a plain band across the middle makes up the width (sharp, and as quick as at rest) */
            g.DrawImage(b, new Rectangle(x0, y0, c1, H), 0, 0, c1, H, GraphicsUnit.Pixel); g.DrawImage(b, new Rectangle(x0 + c1, y0, c2 - c1 + dw, H), c1, 0, c2 - c1, H, GraphicsUnit.Pixel); g.DrawImage(b, new Rectangle(x0 + c2 + dw, y0, W - c2, H), c2, 0, W - c2, H, GraphicsUnit.Pixel); }
        else { int c1 = (int)(H * 0.45f), c2 = (int)(H * 0.6f);
            g.DrawImage(b, new Rectangle(x0, y0, W, c1), 0, 0, W, c1, GraphicsUnit.Pixel); g.DrawImage(b, new Rectangle(x0, y0 + c1, W, c2 - c1 + dh), 0, c1, W, c2 - c1, GraphicsUnit.Pixel); g.DrawImage(b, new Rectangle(x0, y0 + c2 + dh, W, H - c2), 0, c2, W, H - c2, GraphicsUnit.Pixel); }
        g.InterpolationMode = im; g.PixelOffsetMode = po;
    }
    static void CardArt(Graphics g, RectangleF q, float rad, float s, bool pill) {
        Weight.Shadow(g, q, rad, s, 1, pill ? 0.7f : 1.15f);
        using (var p = Glass.Round(q, rad)) using (var fb = new LinearGradientBrush(new PointF(0, q.Top), new PointF(0, q.Bottom + 1), pill ? Color.FromArgb(238, 14, 15, 19) : Color.FromArgb(236, 17, 18, 23), Color.FromArgb(242, 8, 9, 12))) g.FillPath(fb, p);
        Weight.Edges(g, q, rad, s, 1, pill ? 36 : 40, pill ? 10 : 14, pill ? 70 : 96, true);
    }
    static void Words(Graphics g, string t, Font f, Color c, RectangleF r, StringAlignment a = StringAlignment.Near) { Glass.Words(g, t, f, c, r, a); }
    static void Title(Graphics g, string t, RectangleF card, float s, string right = null) {
        using (var f = F(12.5f * s, true)) Words(g, t.ToUpperInvariant(), f, Dim, new RectangleF(card.X + 20 * s, card.Y + 14 * s, card.Width - 40 * s, 22 * s));
        if (!string.IsNullOrEmpty(right)) using (var f = F(12 * s)) Words(g, right, f, Dim, new RectangleF(card.X + 20 * s, card.Y + 14 * s, card.Width - 40 * s, 22 * s), StringAlignment.Far);
    }
    static string Pct(double v) { return v < 0 ? "—" : Math.Round(v) + "%"; }
    static string Deg(double v) { return v < 0 ? "" : Math.Round(v) + "°C"; }
    static string Gb(long b) { return (b / 1073741824.0).ToString(b >= 10L * 1073741824 ? "0" : "0.0"); }

    /// Everything, one moment, into g (the overlay's own surface, or a check's picture). The veil is drawn by the caller.
    public static void Render(Graphics g, GbScene sc) {
        Glass.Smooth(g); g.TextRenderingHint = TextRenderingHint.AntiAlias; sc.Spots.Clear(); var s = sc.S; var n = sc.Snap;
        // the top: the game, the time, and ×
        var top = At(sc, "top", sc.TopR); Shaped(g, sc, "top", top, () => {
        Card(g, sc, top, s);
        using (var f = F(11.5f * s, true)) Words(g, "GAME BAR", f, Dim, new RectangleF(top.X + 22 * s, top.Y + 9 * s, 200 * s, 18 * s));
        using (var f = F(17 * s, true)) Words(g, n.Game == "" ? "No game in front" : n.Game, f, n.Game == "" ? Soft : Ink, new RectangleF(top.X + 22 * s, top.Y + 25 * s, top.Width - 170 * s, 26 * s));
        using (var f = F(17 * s, false, true)) Words(g, n.Clock, f, Ink, new RectangleF(top.Right - 150 * s, top.Y, 90 * s, top.Height), StringAlignment.Far);
        var x = new RectangleF(top.Right - 50 * s, top.Y + (top.Height - 34 * s) / 2, 34 * s, 34 * s); Spot(sc, "close", 0, x);
        { var h = HotOf(sc, "close"); var pk = 1 - 0.14f * PushOf(sc, "close"); var xr = new RectangleF(x.X + x.Width * (1 - pk) / 2, x.Y + x.Height * (1 - pk) / 2, x.Width * pk, x.Height * pk);
          using (var p = new GraphicsPath()) { p.AddEllipse(xr); using (var b = new SolidBrush(Color.FromArgb((int)(24 + 40 * h), 255, 255, 255))) g.FillPath(b, p); using (var rim = new Pen(Color.FromArgb((int)(20 + 50 * h), 255, 255, 255), Math.Max(1f, s))) g.DrawPath(rim, p); }
          using (var pen = new Pen(Ink, Math.Max(1.3f, 1.7f * s)) { StartCap = LineCap.Round, EndCap = LineCap.Round }) { var c = xr.Width * 0.34f; g.DrawLine(pen, xr.X + c, xr.Y + c, xr.Right - c, xr.Bottom - c); g.DrawLine(pen, xr.Right - c, xr.Y + c, xr.X + c, xr.Bottom - c); } }
        });

        // capture
        var cap = At(sc, "cap", sc.CapR); Shaped(g, sc, "cap", cap, () => {
        Card(g, sc, cap, s); Title(g, "Capture", cap, s, "Win+Alt+PrtSc  ·  Win+Alt+R");
        float bw = (cap.Width - 52 * s) / 2, bh = 104 * s; var shot = new RectangleF(cap.X + 20 * s, cap.Y + 48 * s, bw, bh); var rec = new RectangleF(shot.Right + 12 * s, shot.Y, bw, bh);
        BigButton(g, sc, "shot", shot, n.Recording ? false : false, (gg, c, a) => Camera(gg, c, s, a), "Screenshot", null);
        BigButton(g, sc, "record", rec, n.Recording, (gg, c, a) => RecDot(gg, c, s, a, n.Recording), n.Recording ? "Stop" : "Record", n.Recording ? Clock(n.RecSeconds) : n.Ffmpeg ? "up to 3 min" : "needs ffmpeg");
        var foot = n.Saved != "" ? n.Saved : "Saved in Pictures\\Screenshots and Videos\\Captures";
        using (var f = F(12 * s)) Words(g, foot, f, n.Saved != "" ? Soft : Dim, new RectangleF(cap.X + 20 * s, cap.Bottom - 42 * s, cap.Width - 40 * s, 28 * s));
        });

        // performance
        var perf = At(sc, "perf", sc.PerfR); Shaped(g, sc, "perf", perf, () => {
        Card(g, sc, perf, s); Title(g, "Performance", perf, s, n.GpuName); var fl = sc.Fill(2);
        using (var f = F(58 * s, false, true)) Words(g, n.Fps < 0 ? "—" : Math.Round(n.Fps).ToString(), f, Ink, new RectangleF(perf.X + 16 * s, perf.Y + 40 * s, 170 * s, 72 * s));
        using (var f = F(12.5f * s, true)) Words(g, "FPS", f, Soft, new RectangleF(perf.X + 22 * s, perf.Y + 108 * s, 120 * s, 18 * s));
        using (var f = F(11.5f * s)) Words(g, n.FpsNote != "" ? n.FpsNote : "frames reaching the screen", f, Dim, new RectangleF(perf.X + 22 * s, perf.Y + 126 * s, 200 * s, 18 * s));
        Spark(g, new RectangleF(perf.X + 190 * s, perf.Y + 56 * s, perf.Width - 210 * s, 70 * s), n.FpsHist, Math.Max(60, n.FpsHist.Count > 0 ? n.FpsHist.Max() * 1.15f : 60), Ink, s);
        float y = perf.Y + 160 * s;
        Row(g, perf, ref y, s, "Processor", Pct(n.Cpu) + (n.CpuTemp >= 0 ? "   " + Deg(n.CpuTemp) : ""), n.CpuHist, 100, n.Cpu >= 0 ? (float)n.Cpu / 100 : -1, fl); /* one after another, top to bottom */
        Row(g, perf, ref y, s, "Graphics", Pct(n.Gpu) + (n.GpuTemp >= 0 ? "   " + Deg(n.GpuTemp) : ""), n.GpuHist, 100, n.Gpu >= 0 ? (float)n.Gpu / 100 : -1, sc.Fill(2, 0.03f));
        Row(g, perf, ref y, s, "Memory", n.RamTotal > 0 ? Gb(n.RamUsed) + " / " + Gb(n.RamTotal) + " GB" : "—", null, 0, n.RamTotal > 0 ? n.RamUsed / (float)n.RamTotal : -1, sc.Fill(2, 0.06f));
        Row(g, perf, ref y, s, "Graphics memory", n.VramTotal > 0 && n.VramUsed >= 0 ? Gb(n.VramUsed) + " / " + Gb(n.VramTotal) + " GB" : "—", null, 0, n.VramTotal > 0 && n.VramUsed >= 0 ? n.VramUsed / (float)n.VramTotal : -1, sc.Fill(2, 0.09f));
        });

        // sound
        var snd = At(sc, "snd", sc.SndR); Shaped(g, sc, "snd", snd, () => {
        Card(g, sc, snd, s); Title(g, "Sound", snd, s);
        float sy = snd.Y + 52 * s;
        SoundRow(g, sc, snd, ref sy, -1, "Speakers", null, n.Master, n.MasterMuted, false);
        using (var p = new Pen(Color.FromArgb(26, 255, 255, 255), Math.Max(1f, s))) g.DrawLine(p, snd.X + 20 * s, sy - 4 * s, snd.Right - 20 * s, sy - 4 * s);
        if (n.Apps.Count == 0) using (var f = F(12.5f * s)) Words(g, "No app is playing sound", f, Dim, new RectangleF(snd.X + 20 * s, sy, snd.Width - 40 * s, 50 * s));
        foreach (var a in n.Apps) SoundRow(g, sc, snd, ref sy, a.pid, a.name, a.exe, a.level, a.muted, a.game);
        });

        // the way back
        var hint = At(sc, "hint", sc.HintR); Shaped(g, sc, "hint", hint, () => {
        Card(g, sc, hint, s, true);
        using (var f = F(13 * s)) { var t1 = "Esc"; var t2 = "  or  "; var t3 = "Win+G"; var t4 = "  back to the game"; float w1 = Glass.Width(g, t1, f) + 10 * s, w2 = Glass.Width(g, t2, f), w3 = Glass.Width(g, t3, f) + 10 * s, w4 = Glass.Width(g, t4, f), x0 = hint.X + (hint.Width - w1 - w2 - w3 - w4) / 2, kh = 22 * s, ky = hint.Y + (hint.Height - kh) / 2;
            Func<string, float, float> key = (t, kx) => { var w = Glass.Width(g, t, f) + 10 * s; var kr = new RectangleF(kx, ky, w, kh); using (var p = Glass.Round(kr, 6 * s)) { using (var b = new LinearGradientBrush(new PointF(0, kr.Top), new PointF(0, kr.Bottom), Color.FromArgb(40, 255, 255, 255), Color.FromArgb(18, 255, 255, 255))) g.FillPath(b, p); using (var rim = new Pen(Color.FromArgb(46, 255, 255, 255), Math.Max(1f, s))) g.DrawPath(rim, p); } using (var lip = new Pen(Color.FromArgb(90, 0, 0, 0), Math.Max(1f, s))) g.DrawLine(lip, kr.X + 4 * s, kr.Bottom + 0.6f * s, kr.Right - 4 * s, kr.Bottom + 0.6f * s); Words(g, t, f, Ink, kr, StringAlignment.Center); return kx + w; }; /* keys drawn as keys: a little raised cap with a lip */
            var xx = key(t1, x0); Words(g, t2, f, Dim, new RectangleF(xx, hint.Y, w2 + 2 * s, hint.Height)); xx = key(t3, xx + w2); Words(g, t4, f, Soft, new RectangleF(xx, hint.Y, w4 + 4 * s, hint.Height)); }
        });
    }
    static void Spot(GbScene sc, string kind, int pid, RectangleF r, RectangleF track = default(RectangleF)) { sc.Spots.Add(new GbSpot { Kind = kind, Pid = pid, R = r, Track = track }); }
    static string Clock(double secs) { var t = TimeSpan.FromSeconds(Math.Max(0, secs)); return t.Minutes + ":" + t.Seconds.ToString("00"); }

    /// A big square button: lit under the hand, giving a little while pressed; "on" fills it (red while recording).
    static void BigButton(Graphics g, GbScene sc, string kind, RectangleF r, bool on, Action<Graphics, PointF, float> icon, string label, string sub) {
        Spot(sc, kind, 0, r); var s = sc.S; var h = HotOf(sc, kind); var pu = PushOf(sc, kind);
        /* it pops up a moment after its card lands; lifts a touch under the hand; gives when pressed and springs back past its place */
        var pop = sc.Calm ? 1 : 0.9f + 0.1f * (1 - Weight.Left(sc.T - GbScene.Born[1] - (kind == "shot" ? 0.06f : 0.1f), 420, 0.5f)); var press = pop * (1 - 0.045f * pu) * (1 + 0.012f * h);
        var c = new PointF(r.X + r.Width / 2, r.Y + r.Height / 2 - 1.5f * s * h + 1.2f * s * pu); var full = r; r = new RectangleF(c.X - r.Width * press / 2, c.Y - r.Height * press / 2, r.Width * press, r.Height * press);
        if (on) using (var p = new GraphicsPath()) { var gl = RectangleF.Inflate(r, 16 * s, 16 * s); p.AddEllipse(gl); using (var pb = new PathGradientBrush(p) { CenterColor = Color.FromArgb(70, Rec), SurroundColors = new[] { Color.FromArgb(0, Rec) } }) g.FillPath(pb, p); } /* recording: it glows red round itself */
        if (h > 0.01f && pu < 0.5f) using (var p = Glass.Round(new RectangleF(r.X, r.Y + 3 * s * h, r.Width, r.Height), 14 * s)) using (var b = new SolidBrush(Color.FromArgb((int)(60 * h), 0, 0, 0))) g.FillPath(b, p); /* lifted: a shadow falls under it */
        using (var p = Glass.Round(r, 14 * s)) {
            using (var b = new LinearGradientBrush(new PointF(0, r.Top), new PointF(0, r.Bottom), on ? Color.FromArgb(230, 150, 30, 40) : Color.FromArgb((int)(24 + 30 * h - 8 * pu), 255, 255, 255), on ? Color.FromArgb(220, 100, 16, 24) : Color.FromArgb((int)(10 + 20 * h), 255, 255, 255))) g.FillPath(b, p);
            if (pu > 0.01f) { var st = g.Save(); g.SetClip(p, CombineMode.Intersect); using (var b = new LinearGradientBrush(new PointF(0, r.Top - 1), new PointF(0, r.Top + 14 * s), Color.FromArgb((int)(110 * pu), 0, 0, 0), Color.FromArgb(0, 0, 0, 0))) g.FillRectangle(b, r.X, r.Top, r.Width, 14 * s); g.Restore(st); } /* pressed in: shaded under its top edge */
        }
        if (h > 0.01f) Weight.HandLight(g, r, 14 * s, HandIn(sc, full), 96 * s, (int)(46 * h), on ? Color.FromArgb(255, 200, 200) : Color.White); /* a light where the hand is */
        using (var p = Glass.Round(r, 14 * s)) using (var rim = new Pen(on ? Color.FromArgb(200, Rec) : Color.FromArgb((int)(30 + 60 * h), 255, 255, 255), Math.Max(1f, s))) g.DrawPath(rim, p);
        { var y = r.Y + 0.8f * s; using (var top = new LinearGradientBrush(new PointF(r.X + 14 * s, y), new PointF(r.Right - 14 * s, y), Color.Transparent, Color.Transparent) { InterpolationColors = new ColorBlend { Colors = new[] { Color.FromArgb(0, 255, 255, 255), Color.FromArgb((int)((on ? 120 : 50 + 70 * h) * (1 - pu)), 255, 255, 255), Color.FromArgb(0, 255, 255, 255) }, Positions = new[] { 0f, 0.5f, 1f } } }) using (var pen = new Pen(top, Math.Max(1f, s))) g.DrawLine(pen, r.X + 14 * s, y, r.Right - 14 * s, y); } /* its top edge catches the light, less when pressed in */
        icon(g, new PointF(c.X, r.Y + 36 * s), 1);
        using (var f = F(14 * s, true)) Words(g, label, f, Ink, new RectangleF(r.X, r.Y + 58 * s, r.Width, 22 * s), StringAlignment.Center);
        if (sub != null) using (var f = F(11.5f * s)) Words(g, sub, f, on ? Color.FromArgb(255, 255, 214, 216) : Dim, new RectangleF(r.X, r.Y + 78 * s, r.Width, 18 * s), StringAlignment.Center);
    }
    static void Camera(Graphics g, PointF c, float s, float a) {
        using (var pen = new Pen(Ink, 1.8f * s) { LineJoin = LineJoin.Round }) {
            var body = new RectangleF(c.X - 15 * s, c.Y - 9 * s, 30 * s, 21 * s); using (var p = Glass.Round(body, 5 * s)) g.DrawPath(pen, p);
            g.DrawEllipse(pen, c.X - 6 * s, c.Y - 4.5f * s, 12 * s, 12 * s); g.DrawLine(pen, c.X - 6 * s, c.Y - 9 * s, c.X - 3 * s, c.Y - 13 * s); g.DrawLine(pen, c.X - 3 * s, c.Y - 13 * s, c.X + 3 * s, c.Y - 13 * s); g.DrawLine(pen, c.X + 3 * s, c.Y - 13 * s, c.X + 6 * s, c.Y - 9 * s);
        }
    }
    static void RecDot(Graphics g, PointF c, float s, float a, bool on) {
        if (on) { using (var b = new SolidBrush(Ink)) { using (var p = Glass.Round(new RectangleF(c.X - 8 * s, c.Y - 8 * s, 16 * s, 16 * s), 3 * s)) g.FillPath(b, p); } return; } /* recording: the stop square */
        using (var pen = new Pen(Ink, 1.8f * s)) g.DrawEllipse(pen, c.X - 13 * s, c.Y - 13 * s, 26 * s, 26 * s);
        using (var b = new SolidBrush(Rec)) g.FillEllipse(b, c.X - 7.5f * s, c.Y - 7.5f * s, 15 * s, 15 * s);
    }
    /// A line of performance: its name, its numbers, and either its last minute as a small graph or a bar of how full it is.
    static void Row(Graphics g, RectangleF card, ref float y, float s, string name, string value, List<float> hist, float max, float level, float fill = 1) {
        using (var f = F(13 * s)) Words(g, name, f, Soft, new RectangleF(card.X + 20 * s, y, 150 * s, 22 * s));
        using (var f = F(13.5f * s, true)) Words(g, value, f, Ink, new RectangleF(card.X + 140 * s, y, card.Width - 160 * s, 22 * s), StringAlignment.Far);
        var bar = new RectangleF(card.X + 20 * s, y + 24 * s, card.Width - 40 * s, 5 * s);
        using (var p = Glass.Round(bar, bar.Height / 2)) { using (var b = new SolidBrush(Color.FromArgb(30, 255, 255, 255))) g.FillPath(b, p); using (var sh = new Pen(Color.FromArgb(70, 0, 0, 0), Math.Max(1f, s * 0.8f))) g.DrawLine(sh, bar.X + bar.Height / 2, bar.Y + 0.5f * s, bar.Right - bar.Height / 2, bar.Y + 0.5f * s); } /* a groove: shaded along its top */
        if (level >= 0) { var lv = Math.Max(0, Math.Min(1, level) * Math.Max(0, Math.Min(1.04f, fill))); var fb = new RectangleF(bar.X, bar.Y, Math.Max(bar.Height, bar.Width * Math.Min(1, lv)), bar.Height); var hot = level > 0.9f; /* it fills to its level as the card lands */
            using (var p = Glass.Round(fb, bar.Height / 2)) using (var b = new LinearGradientBrush(new PointF(0, fb.Top), new PointF(0, fb.Bottom), hot ? Color.FromArgb(255, 255, 196, 130) : Color.FromArgb(245, 255, 255, 255), hot ? Color.FromArgb(255, 240, 140, 60) : Color.FromArgb(215, 210, 214, 224))) g.FillPath(b, p);
            var glow = Weight.Clamp01((lv / Math.Max(0.01f, level) - 0.6f) / 0.4f); /* it lights once the bar has nearly filled */
            if (hot && glow > 0.01f) using (var p = new GraphicsPath()) { var e = new RectangleF(fb.Right - 10 * s, fb.Y - 5 * s, 14 * s, fb.Height + 10 * s); p.AddEllipse(e); using (var pb = new PathGradientBrush(p) { CenterColor = Color.FromArgb((int)(120 * glow), 255, 170, 90), SurroundColors = new[] { Color.FromArgb(0, 255, 170, 90) } }) g.FillPath(pb, p); } /* running hot: its end glows */ }
        y += 44 * s;
    }
    /// The last minute of a number as a thin line with a soft fill under it.
    static void Spark(Graphics g, RectangleF r, List<float> v, float max, Color c, float s) {
        using (var p = new Pen(Color.FromArgb(22, 255, 255, 255), Math.Max(1f, s))) { g.DrawLine(p, r.X, r.Bottom, r.Right, r.Bottom); g.DrawLine(p, r.X, r.Y + r.Height / 2, r.Right, r.Y + r.Height / 2); }
        if (v == null || v.Count < 2) return; var pts = new List<PointF>(); int n = v.Count; float step = r.Width / 59f;
        for (int i = 0; i < n; i++) pts.Add(new PointF(r.Right - (n - 1 - i) * step, r.Bottom - r.Height * Math.Max(0, Math.Min(1, v[i] / Math.Max(1, max)))));
        using (var fill = new GraphicsPath()) { fill.AddLines(pts.ToArray()); fill.AddLine(pts[pts.Count - 1], new PointF(pts[pts.Count - 1].X, r.Bottom)); fill.AddLine(new PointF(pts[pts.Count - 1].X, r.Bottom), new PointF(pts[0].X, r.Bottom)); fill.CloseFigure(); using (var b = new LinearGradientBrush(new PointF(0, r.Y), new PointF(0, r.Bottom), Color.FromArgb(60, c), Color.FromArgb(0, c))) g.FillPath(b, fill); }
        using (var pen = new Pen(Color.FromArgb(230, c), Math.Max(1.2f, 1.6f * s)) { LineJoin = LineJoin.Round }) g.DrawLines(pen, pts.ToArray());
    }
    /// One app's sound: its icon and name, its slider and its mute (the game's own marked).
    static readonly Dictionary<string, Bitmap> icons = new Dictionary<string, Bitmap>(StringComparer.OrdinalIgnoreCase);
    static void SoundRow(Graphics g, GbScene sc, RectangleF card, ref float y, int pid, string name, string exe, float level, bool muted, bool game) {
        var s = sc.S; float x = card.X + 20 * s, ic = 22 * s;
        Bitmap icon = null; lock (icons) if (!string.IsNullOrEmpty(exe)) icon = SwitcherView.IconOf(exe, IntPtr.Zero, icons);
        if (icon != null) g.DrawImage(icon, new RectangleF(x, y + 3 * s, ic, ic)); else Speaker(g, new PointF(x + ic / 2, y + 3 * s + ic / 2), s, pid == -1 ? Ink : Soft, false);
        using (var f = F(13 * s, pid == -1 || game)) Words(g, name, f, Ink, new RectangleF(x + ic + 10 * s, y, card.Width - 150 * s, 28 * s));
        if (game) using (var f = F(10.5f * s, true)) { var t = "GAME"; var w = Glass.Width(g, t, f) + 10 * s; var nx = Math.Min(card.Right - 90 * s - w, x + ic + 14 * s + Glass.Width(g, name, F(13 * s, true))); var tag = new RectangleF(nx, y + 6 * s, w, 16 * s); using (var p = Glass.Round(tag, 8 * s)) using (var b = new SolidBrush(Color.FromArgb(230, 243, 244, 246))) g.FillPath(b, p); Words(g, t, f, Color.FromArgb(16, 17, 21), tag, StringAlignment.Center); }
        var pct = level < 0 ? "—" : Math.Round(level * 100) + "%"; using (var f = F(12.5f * s)) Words(g, muted ? "muted" : pct, f, muted ? Rec : Soft, new RectangleF(card.Right - 120 * s, y, 60 * s, 28 * s), StringAlignment.Far);
        var mute = new RectangleF(card.Right - 52 * s, y, 32 * s, 28 * s); Spot(sc, "mute", pid, mute);
        { var h = HotOf(sc, "mute" + pid); var pk = 1 - 0.1f * PushOf(sc, "mute" + pid); var mr = new RectangleF(mute.X + mute.Width * (1 - pk) / 2, mute.Y + mute.Height * (1 - pk) / 2, mute.Width * pk, mute.Height * pk);
          using (var p = Glass.Round(mr, 8 * s)) { using (var b = new SolidBrush(muted ? Color.FromArgb(200, 120, 22, 30) : Color.FromArgb((int)(10 + 40 * h), 255, 255, 255))) g.FillPath(b, p); if (h > 0.01f || muted) using (var rim = new Pen(muted ? Color.FromArgb(150, Rec) : Color.FromArgb((int)(50 * h), 255, 255, 255), Math.Max(1f, s))) g.DrawPath(rim, p); }
          Speaker(g, new PointF(mr.X + mr.Width / 2, mr.Y + mr.Height / 2), s * 0.8f * pk, Ink, muted); }
        var track = new RectangleF(x + ic + 10 * s, y + 34 * s, card.Right - 20 * s - (x + ic + 10 * s), 4 * s); Spot(sc, "slider", pid, new RectangleF(track.X - 8 * s, track.Y - 12 * s, track.Width + 16 * s, track.Height + 24 * s), track);
        var hs = HotOf(sc, "slider" + pid); var lv = Math.Max(0, Math.Min(1.02f, KnobOf(sc, pid))); /* the knob as it is now: running after its level with mass */
        Spring ks; sc.Knob.TryGetValue(pid, out ks); var speed = sc.Calm ? 0 : Math.Min(1, Math.Abs(ks.V) * track.Width / (1400 * s)); /* px a second, as a share of quick */
        using (var p = Glass.Round(track, track.Height / 2)) { using (var b = new SolidBrush(Color.FromArgb(40, 255, 255, 255))) g.FillPath(b, p); using (var sh = new Pen(Color.FromArgb(70, 0, 0, 0), Math.Max(1f, s * 0.8f))) g.DrawLine(sh, track.X + track.Height / 2, track.Y + 0.5f * s, track.Right - track.Height / 2, track.Y + 0.5f * s); }
        var fill = new RectangleF(track.X, track.Y, Math.Max(track.Height, track.Width * Math.Min(1, lv)), track.Height); using (var p = Glass.Round(fill, track.Height / 2)) using (var b = new SolidBrush(muted ? Color.FromArgb(120, 255, 255, 255) : Color.FromArgb(235, 255, 255, 255))) g.FillPath(b, p);
        var kd = (12 + 6 * hs) * s; var kx = track.X + track.Width * Math.Min(1, lv); float kw = kd * (1 + 0.32f * speed), kh = kd * (1 - 0.16f * speed), kcy = track.Y + track.Height / 2; /* moving fast it stretches along the track */
        var held = sc.Drag == pid ? 1f : 0f;
        if (hs > 0.01f) using (var p = new GraphicsPath()) { var gl = new RectangleF(kx - kw / 2 - 7 * s, kcy - kh / 2 - 7 * s, kw + 14 * s, kh + 14 * s); p.AddEllipse(gl); using (var pb = new PathGradientBrush(p) { CenterColor = Color.FromArgb((int)((36 + 30 * held) * hs), 255, 255, 255), SurroundColors = new[] { Color.FromArgb(0, 255, 255, 255) } }) g.FillPath(pb, p); } /* held or under the hand: a halo */
        using (var b = new SolidBrush(Color.FromArgb(90, 0, 0, 0))) g.FillEllipse(b, kx - kw / 2, kcy - kh / 2 + 1.4f * s, kw, kh); /* its shadow on the track */
        using (var b = new LinearGradientBrush(new PointF(0, kcy - kh / 2), new PointF(0, kcy + kh / 2), Color.FromArgb(255, 255, 255, 255), Color.FromArgb(255, 214, 218, 228))) g.FillEllipse(b, kx - kw / 2, kcy - kh / 2, kw, kh);
        using (var pen = new Pen(Color.FromArgb(70, 0, 0, 0), Math.Max(1f, s))) g.DrawEllipse(pen, kx - kw / 2, kcy - kh / 2, kw, kh);
        y += 58 * s;
    }
    static void Speaker(Graphics g, PointF c, float s, Color col, bool muted) {
        using (var b = new SolidBrush(col)) using (var p = new GraphicsPath()) { p.AddPolygon(new[] { new PointF(c.X - 8 * s, c.Y - 3.5f * s), new PointF(c.X - 4 * s, c.Y - 3.5f * s), new PointF(c.X + 1 * s, c.Y - 8 * s), new PointF(c.X + 1 * s, c.Y + 8 * s), new PointF(c.X - 4 * s, c.Y + 3.5f * s), new PointF(c.X - 8 * s, c.Y + 3.5f * s) }); g.FillPath(b, p); }
        using (var pen = new Pen(col, Math.Max(1.2f, 1.5f * s)) { StartCap = LineCap.Round, EndCap = LineCap.Round }) {
            if (muted) { g.DrawLine(pen, c.X + 4 * s, c.Y - 4 * s, c.X + 10 * s, c.Y + 4 * s); g.DrawLine(pen, c.X + 10 * s, c.Y - 4 * s, c.X + 4 * s, c.Y + 4 * s); }
            else { g.DrawArc(pen, c.X - 2 * s, c.Y - 6 * s, 10 * s, 12 * s, -50, 100); g.DrawArc(pen, c.X - 2 * s, c.Y - 9.5f * s, 15 * s, 19 * s, -50, 100); }
        }
    }
    /// The small recording mark while the overlay is closed: a dark pill with a red dot and the time.
    public static void ChipArt(Graphics g, RectangleF r, float s, double secs) {
        Glass.Smooth(g); g.TextRenderingHint = TextRenderingHint.AntiAlias;
        using (var p = Glass.Round(r, r.Height / 2)) { using (var b = new SolidBrush(Color.FromArgb(220, 10, 11, 14))) g.FillPath(b, p); using (var rim = new Pen(Color.FromArgb(50, 255, 255, 255), Math.Max(1f, s))) g.DrawPath(rim, p); }
        using (var p = new GraphicsPath()) { p.AddEllipse(r.X + 6 * s, r.Y + r.Height / 2 - 12 * s, 24 * s, 24 * s); using (var pb = new PathGradientBrush(p) { CenterColor = Color.FromArgb(120, Rec), SurroundColors = new[] { Color.FromArgb(0, Rec) } }) g.FillPath(pb, p); } /* the red dot glows */
        using (var b = new SolidBrush(Rec)) g.FillEllipse(b, r.X + 13 * s, r.Y + r.Height / 2 - 5 * s, 10 * s, 10 * s);
        using (var f = F(13 * s, true)) Words(g, "REC  " + Clock(secs), f, Ink, new RectangleF(r.X + 30 * s, r.Y, r.Width - 38 * s, r.Height));
    }

    // ---- a picture for checks (never shown)
    /// q: out, w/h, scale, game, fps, cpu, gpu, cpuTemp, gpuTemp, vram [used, total] (GB), ram [used, total] (GB), gpuName, note, apps
    /// [{name, level, muted, game}], master, masterMuted, recording, recSeconds, saved, hover (a spot: close, shot, record, slider:-1,
    /// mute:<pid>...), press, hand {x, y} (where on the hovered spot the pointer is, 0..1), t (ms since it opened; none: settled), out_ms,
    /// calm, frames (to time drawing), chip (the recording mark too).
    public static object RenderFile(Dictionary<string, object> q) {
        var scale = (float)(q.ContainsKey("scale") ? Convert.ToDouble(q["scale"]) : 1.0); int W = q.ContainsKey("w") ? (int)Q.L(q, "w") : (int)(1920 * scale), H = q.ContainsKey("h") ? (int)Q.L(q, "h") : (int)(1080 * scale);
        Func<string, double, double> d = (k, def) => q.ContainsKey(k) && q[k] != null ? Convert.ToDouble(q[k]) : def;
        var n = new GbSnap { Game = q.ContainsKey("game") ? Q.S(q, "game") : "Forza Horizon 5", Clock = "21:42", Fps = d("fps", 143), Cpu = d("cpu", 34), Gpu = d("gpu", 96), CpuTemp = d("cpuTemp", 67), GpuTemp = d("gpuTemp", 71), GpuName = q.ContainsKey("gpuName") ? Q.S(q, "gpuName") : "Radeon RX 9060 XT", FpsNote = Q.S(q, "note"), Master = (float)d("master", 0.62), MasterMuted = Q.B(q, "masterMuted"), Recording = Q.B(q, "recording"), RecSeconds = d("recSeconds", 0), Saved = Q.S(q, "saved"), Ffmpeg = !q.ContainsKey("ffmpeg") || Q.B(q, "ffmpeg") };
        var vr = q.ContainsKey("vram") ? q["vram"] as System.Collections.ArrayList : null; n.VramUsed = (long)((vr != null ? Convert.ToDouble(vr[0]) : 9.4) * 1073741824); n.VramTotal = (long)((vr != null ? Convert.ToDouble(vr[1]) : 16) * 1073741824);
        var rm = q.ContainsKey("ram") ? q["ram"] as System.Collections.ArrayList : null; n.RamUsed = (long)((rm != null ? Convert.ToDouble(rm[0]) : 18.6) * 1073741824); n.RamTotal = (long)((rm != null ? Convert.ToDouble(rm[1]) : 32) * 1073741824);
        var rnd = new Random(7); for (int i = 0; i < 60; i++) { n.FpsHist.Add((float)Math.Max(0, n.Fps + Math.Sin(i * 0.35) * 9 + rnd.Next(-6, 6))); n.CpuHist.Add((float)Math.Max(0, Math.Min(100, n.Cpu + rnd.Next(-8, 8)))); n.GpuHist.Add((float)Math.Max(0, Math.Min(100, n.Gpu + rnd.Next(-5, 3)))); }
        if (n.Fps < 0) n.FpsHist.Clear();
        var apps = q.ContainsKey("apps") ? q["apps"] as System.Collections.ArrayList : null; int pid = 100;
        if (apps != null) foreach (Dictionary<string, object> a in apps) n.Apps.Add(new GbApp { pid = pid++, name = Q.S(a, "name"), exe = Q.S(a, "exe"), level = a.ContainsKey("level") ? Convert.ToSingle(a["level"]) : 1, muted = Q.B(a, "muted"), game = Q.B(a, "game") });
        else { n.Apps.Add(new GbApp { pid = 100, name = "Forza Horizon 5", level = 0.8f, game = true }); n.Apps.Add(new GbApp { pid = 101, name = "Discord", exe = @"C:\Windows\System32\mmc.exe", level = 0.55f }); n.Apps.Add(new GbApp { pid = 102, name = "Spotify", exe = @"C:\Windows\System32\notepad.exe", level = 0.3f, muted = true }); n.Apps.Add(new GbApp { pid = 0, name = "System sounds", level = 1f }); }
        var sc = new GbScene { Snap = n, S = scale, Size = new Size(W, H), Calm = Q.B(q, "calm"), Hover = Q.S(q, "hover"), Press = Q.S(q, "press") };
        if (sc.Hover != "") sc.Hot[sc.Hover] = new Spring { X = 1 };
        if (sc.Press != "") sc.Push[sc.Press] = new Spring { X = sc.Calm ? 0 : 1 };
        Lay(sc); var t = q.ContainsKey("t") ? (float)(Q.L(q, "t") / 1000.0) : 2; sc.T = 0; for (float x = 0; x < t; x += 1 / 120f) { sc.T = x; Step(sc, 1 / 120f); } sc.T = t;
        if (sc.Hover != "") sc.Hot[sc.Hover] = new Spring { X = 1 };
        if (sc.Hover != "") { /* the hand where a person would rest it: over the button's top half (hand {x, y}: 0..1 across and down it) */
            using (var tb = new Bitmap(1, 1)) using (var tg = Graphics.FromImage(tb)) Render(tg, sc); var sp = sc.Spots.FirstOrDefault(x => (x.Kind == "slider" || x.Kind == "mute" ? x.Kind + x.Pid : x.Kind) == sc.Hover);
            if (sp != null) { var hd = q.ContainsKey("hand") ? q["hand"] as Dictionary<string, object> : null; sc.Hand = new PointF(sp.R.X + sp.R.Width * (hd == null ? 0.38f : Convert.ToSingle(hd["x"])), sp.R.Y + sp.R.Height * (hd == null ? 0.3f : Convert.ToSingle(hd["y"]))); sc.Hx.Jump(sc.Hand.X); sc.Hy.Jump(sc.Hand.Y); sc.HandOn = true; } }
        if (q.ContainsKey("out_ms")) sc.Out = (float)(Q.L(q, "out_ms") / 1000.0 / 0.12);
        using (var b = new Bitmap(W, H, PixelFormat.Format32bppPArgb)) using (var g = Graphics.FromImage(b)) {
            GameScene(g, new Size(W, H), scale);
            int frames = q.ContainsKey("frames") ? Math.Max(1, (int)Q.L(q, "frames")) : 1; var watch = new Stopwatch();
            using (var layer = new Bitmap(W, H, PixelFormat.Format32bppPArgb)) using (var lg = Graphics.FromImage(layer)) {
                using (var veil = new Bitmap(W, H, PixelFormat.Format32bppPArgb)) { using (var vg = Graphics.FromImage(veil)) Veil(vg, veil.Size);
                    for (int f = 0; f < frames; f++) { watch.Start(); lg.CompositingMode = CompositingMode.SourceCopy; lg.DrawImageUnscaled(veil, 0, 0); lg.CompositingMode = CompositingMode.SourceOver; Render(lg, sc); lg.Flush(FlushIntention.Sync); watch.Stop(); }
                }
                using (var ia = new ImageAttributes()) { var a = sc.Alpha(); if (a < 0.999f) ia.SetColorMatrix(new ColorMatrix { Matrix33 = a }); g.DrawImage(layer, new Rectangle(0, 0, W, H), 0, 0, W, H, GraphicsUnit.Pixel, ia); }
            }
            if (Q.B(q, "chip")) ChipArt(g, new RectangleF(W - 146 * scale, 22 * scale, 118 * scale, 36 * scale), scale, d("recSeconds", 12));
            var o = Q.S(q, "out"); if (o != "") Glass.Png(b, o);
            Func<RectangleF, object> box = r => new { x = r.X, y = r.Y, w = r.Width, h = r.Height };
            sc.Free();
            return new { w = W, h = H, top = box(At(sc, "top", sc.TopR)), capture = box(At(sc, "cap", sc.CapR)), perf = box(At(sc, "perf", sc.PerfR)), sound = box(At(sc, "snd", sc.SndR)), hint = box(At(sc, "hint", sc.HintR)), placed = box(sc.CapR), spots = sc.Spots.Select(x => new { kind = x.Kind, pid = x.Pid, r = box(x.R) }).ToList(), alpha = sc.Alpha(), ms = watch.Elapsed.TotalMilliseconds / frames, apps = n.Apps.Count };
        }
    }
    /// A made-up game under the overlay in checks: a sunset sky, hills, a road and a speedometer, so the veil and glass can be judged.
    static void GameScene(Graphics g, Size z, float k) {
        Glass.Smooth(g); var r = new Rectangle(Point.Empty, z);
        using (var sky = new LinearGradientBrush(r, Color.FromArgb(255, 30, 46, 92), Color.FromArgb(255, 250, 150, 90), 90f)) g.FillRectangle(sky, r);
        using (var p = new GraphicsPath()) { p.AddEllipse(z.Width * .52f, z.Height * .2f, z.Width * .36f, z.Height * .6f); using (var sun = new PathGradientBrush(p) { CenterColor = Color.FromArgb(255, 255, 236, 180), SurroundColors = new[] { Color.FromArgb(0, 255, 200, 120) } }) g.FillPath(sun, p); }
        using (var hill = new SolidBrush(Color.FromArgb(255, 44, 30, 60))) { var p = new List<PointF>(); for (int i = 0; i <= 40; i++) p.Add(new PointF(z.Width * i / 40f, z.Height * (0.62f + 0.05f * (float)Math.Sin(i * 0.7) + 0.03f * (float)Math.Sin(i * 1.9)))); p.Add(new PointF(z.Width, z.Height)); p.Add(new PointF(0, z.Height)); g.FillPolygon(hill, p.ToArray()); }
        using (var road = new SolidBrush(Color.FromArgb(255, 24, 22, 30))) g.FillPolygon(road, new[] { new PointF(z.Width * .47f, z.Height * .66f), new PointF(z.Width * .53f, z.Height * .66f), new PointF(z.Width * .9f, z.Height), new PointF(z.Width * .1f, z.Height) });
        using (var line = new Pen(Color.FromArgb(230, 255, 220, 120), 6 * k) { DashPattern = new[] { 4f, 3f } }) g.DrawLine(line, z.Width * .5f, z.Height * .67f, z.Width * .5f, z.Height);
        using (var f = F(64 * k, false, true)) using (var b = new SolidBrush(Color.FromArgb(240, 255, 255, 255))) g.DrawString("187", f, b, z.Width - 260 * k, z.Height - 150 * k);
        using (var f = F(18 * k, true)) using (var b = new SolidBrush(Color.FromArgb(220, 255, 255, 255))) g.DrawString("KM/H", f, b, z.Width - 120 * k, z.Height - 100 * k);
    }
}

/// The live overlay: the whole screen of the game, taking the keyboard, left out of captures.
class GbForm : LayeredForm {
    readonly GameBarView v; GbScene sc; readonly System.Windows.Forms.Timer frame = new System.Windows.Forms.Timer { Interval = 8 }; readonly Stopwatch watch = new Stopwatch(); double last; bool visible, told;
    Bitmap veil; Rectangle mon; RectangleF drawn; long lastLevel;
    /// Taking the keyboard: Windows often refuses a window of a program that didn't have the last input (the "foreground lock"), and while it
    /// is being won the overlay can be told it lost it (Windows joining our input to the game's, to hand it over, says so). Until it has
    /// the keyboard, or has tried for a while, a "lost it" is part of its own opening and never closes it.
    readonly System.Windows.Forms.Timer keys = new System.Windows.Forms.Timer { Interval = 15 }; readonly System.Windows.Forms.Timer lost = new System.Windows.Forms.Timer { Interval = 60 };
    bool opening, hasKeys; long openedAt; int tries; const int KEYS_FOR = 900; /* ms it keeps trying */
    /// Made once a while after the start (with the drawing code warmed): the veil for the main screen, so the first Win+G draws as the rest.
    public void WarmVeil() { var m = Dpi.In(() => Frozen.Monitors()).FirstOrDefault(x => x.Primary); if (m == null || veil != null) return; veil = new Bitmap(m.Rect.Width, m.Rect.Height, PixelFormat.Format32bppPArgb); using (var g = Graphics.FromImage(veil)) GameBarView.Veil(g, veil.Size); }
    public GbForm(GameBarView v) : base("Game Bar") { this.v = v; Keys = true; NoCapture = true; KeyPreview = true; frame.Tick += (s, e) => Frame(); keys.Tick += (s, e) => TakeKeys(); lost.Tick += (s, e) => { lost.Stop(); Lost(); }; }

    int opens; /* the first few openings' steps go in the log */
    public void Open(GbSnap s) {
        var t0 = GameBar.Clock.ElapsedMilliseconds; var late = t0 - s.Asked; opens++;
        Drop(); mon = s.Mon.Rect; sc = new GbScene { Snap = s, S = Math.Max(1, s.Mon.Scale), Size = mon.Size, Calm = s.Calm }; GameBarView.Lay(sc);
        Surface(mon.Size); if (veil == null || veil.Size != mon.Size) { if (veil != null) veil.Dispose(); veil = new Bitmap(mon.Width, mon.Height, PixelFormat.Format32bppPArgb); using (var g = Graphics.FromImage(veil)) GameBarView.Veil(g, veil.Size); }
        var t1 = GameBar.Clock.ElapsedMilliseconds; sc.T = 0; watch.Restart(); last = 0; told = false; GameBarView.Step(sc, 0); Paint_(true);
        var t2 = GameBar.Clock.ElapsedMilliseconds; SetWindowPos(Handle, (IntPtr)(-1) /* topmost */, mon.X, mon.Y, mon.Width, mon.Height, 0x10 /* no activate: the keyboard is taken just below, one way */ | 0x40 /* show */); visible = true;
        var t3 = GameBar.Clock.ElapsedMilliseconds; opening = true; hasKeys = false; tries = 0; openedAt = t3;
        Kick(); BeginInvoke((Action)Frame); BeginInvoke((Action)TakeKeys); /* the first frame at once (a posted call comes before timers, which Windows keeps until nothing else waits), then the keyboard: taking it costs tens of ms, after the picture is up */
        var t4 = t3;
        if (opens <= 3) Core.Log("gamebar view: opening " + opens + ": reached its thread " + late + " ms after Win+G; made ready " + (t1 - t0) + " ms, first picture " + (t2 - t1) + " ms, shown " + (t3 - t2) + " ms");
    }
    /// One try at the keyboard, then every 15 ms until it is ours (or KEYS_FOR has passed: it stays open for the mouse, Win+G closes it).
    void TakeKeys() {
        if (sc == null || !visible || sc.Out >= 0) { keys.Stop(); opening = false; return; }
        if (N.GetForegroundWindow() != Handle) { tries++; N.Raise(Handle); if (N.GetForegroundWindow() != Handle) N.SwitchTo(Handle); }
        if (N.GetForegroundWindow() == Handle) { keys.Stop(); opening = false; if (!hasKeys) { hasKeys = true; try { Activate(); Focus(); } catch { } } return; }
        if (GameBar.Clock.ElapsedMilliseconds - openedAt > KEYS_FOR) { keys.Stop(); opening = false; v.Owner.Keyless(GameBar.Clock.ElapsedMilliseconds - openedAt, tries); return; }
        if (!keys.Enabled) keys.Start();
    }
    /// It was told it lost the keyboard, a moment ago: if something else really has it now (not a flicker of its own opening), it steps aside.
    void Lost() { if (sc == null || sc.Out >= 0 || !visible || opening) return; var fg = N.GetForegroundWindow(); if (fg == Handle || fg == IntPtr.Zero) return; v.Owner.FromView("close", 0, 0); }
    public void Fresh(GbSnap s) { if (sc == null || sc.Out >= 0) return; var apps = sc.Snap.Apps.Count; sc.Snap = s; if (s.Apps.Count != apps) GameBarView.Lay(sc); if (!frame.Enabled) { if (GameBarView.Step(sc, 0)) Kick(); else Paint_(false); } } /* a level changed elsewhere: its knob glides there */
    public void Away() { if (sc == null) return; if (sc.Calm || !visible) { Drop(); return; } if (sc.Out < 0) sc.Out = 0; Kick(); }
    void Kick() { if (sc != null && !frame.Enabled) { last = watch.Elapsed.TotalSeconds - 1 / 120.0; frame.Start(); } }
    void Frame() {
        if (sc == null) { frame.Stop(); return; }
        var t = watch.Elapsed.TotalSeconds; var dt = (float)Math.Min(1 / 30.0, Math.Max(0, t - last)); last = t; sc.T += dt;
        var moving = GameBarView.Step(sc, dt);
        if (sc.Out >= 0) { sc.Out += dt / 0.12f; moving = true; if (sc.Out >= 1) { Drop(); return; } }
        Paint_(false);
        if (opening && !hasKeys && N.GetForegroundWindow() == Handle) TakeKeys(); /* taken meanwhile: seen here too, not only on its timer */
        if (!told && sc.T > 0.005f) { told = true; v.Owner.Shown(GameBar.Clock.ElapsedMilliseconds - sc.Snap.Asked, hasKeys, hasKeys ? GameBar.Clock.ElapsedMilliseconds - openedAt : -1, tries); }
        if (!moving) frame.Stop();
    }
    /// Draws what changed: the cards where they are now and where they were (the veil under them put back first), or everything.
    void Paint_(bool all) {
        var area = all ? new RectangleF(0, 0, mon.Width, mon.Height) : Cards(); var dirty = all ? area : RectangleF.Union(area, drawn); drawn = area;
        var d = Rectangle.Round(dirty); d.Intersect(new Rectangle(Point.Empty, mon.Size));
        Sg.SetClip(d); Sg.CompositingMode = CompositingMode.SourceCopy; Sg.DrawImage(veil, d, d, GraphicsUnit.Pixel); Sg.CompositingMode = CompositingMode.SourceOver;
        GameBarView.Render(Sg, sc); Sg.ResetClip(); Sg.Flush(FlushIntention.Sync);
        Push(mon.Location, d, (byte)Math.Max(0, Math.Min(255, sc.Alpha() * 255)));
    }
    RectangleF Cards() { var m = 44 * sc.S; RectangleF u = RectangleF.Empty; foreach (var r in new[] { GameBarView.At(sc, "top", sc.TopR), GameBarView.At(sc, "cap", sc.CapR), GameBarView.At(sc, "perf", sc.PerfR), GameBarView.At(sc, "snd", sc.SndR), GameBarView.At(sc, "hint", sc.HintR) }) { var x = r; x.Inflate(m, m); u = u.IsEmpty ? x : RectangleF.Union(u, x); } return u; }
    public void Drop() { if (frame.Enabled) frame.Stop(); keys.Stop(); lost.Stop(); opening = false; if (visible) { visible = false; HideNow(); } if (sc != null) sc.Free(); sc = null; FreeSurface(); }

    // ---- the hand and the keys
    GbSpot Hit(Point p) { if (sc == null) return null; for (int i = sc.Spots.Count - 1; i >= 0; i--) if (sc.Spots[i].R.Contains(p)) return sc.Spots[i]; return null; }
    static string Key(GbSpot s) { return s == null ? "" : s.Kind == "slider" || s.Kind == "mute" ? s.Kind + s.Pid : s.Kind; }
    bool OnCard(Point p) { foreach (var r in new[] { sc.TopR, sc.CapR, sc.PerfR, sc.SndR, sc.HintR }) if (r.Contains(p)) return true; return false; }
    protected override void OnMouseMove(MouseEventArgs e) {
        if (sc == null || sc.Out >= 0) return;
        if (sc.Drag != int.MinValue) { Slide(e.Location, false); return; }
        var k = Key(Hit(e.Location)); sc.Hand = e.Location; if (!sc.HandOn || k != sc.Hover) { sc.Hx.Jump(e.X); sc.Hy.Jump(e.Y); sc.HandOn = true; } /* the light starts where the hand comes in, then follows it */
        if (k != sc.Hover) { sc.Hover = k; if (k != "" && !sc.Hot.ContainsKey(k)) sc.Hot[k] = new Spring(); Cursor = k == "" ? Cursors.Default : Cursors.Hand; Kick(); }
        else if (k != "") Kick();
    }
    protected override void OnMouseDown(MouseEventArgs e) {
        if (sc == null || sc.Out >= 0 || e.Button != MouseButtons.Left) return; var h = Hit(e.Location);
        if (h == null) { if (!OnCard(e.Location)) v.Owner.FromView("close", 0, 0); return; } /* beside the cards: back to the game */
        if (h.Kind == "slider") { sc.Drag = h.Pid; Capture = true; Slide(e.Location, false); return; }
        sc.Press = Key(h); if (!sc.Push.ContainsKey(sc.Press)) sc.Push[sc.Press] = new Spring(); Kick();
    }
    protected override void OnMouseUp(MouseEventArgs e) {
        if (sc == null) return;
        if (sc.Drag != int.MinValue) { Slide(e.Location, true); sc.Drag = int.MinValue; Capture = false; Kick(); return; }
        var h = Hit(e.Location); var was = sc.Press; sc.Press = ""; Kick(); if (h == null || Key(h) != was) return;
        if (h.Kind == "close") v.Owner.FromView("close", 0, 0); else if (h.Kind == "shot") v.Owner.FromView("shot", 0, 0); else if (h.Kind == "record") v.Owner.FromView("record", 0, 0); else if (h.Kind == "mute") v.Owner.FromView("mute", h.Pid, 0);
    }
    protected override void OnMouseWheel(MouseEventArgs e) {
        var h = sc == null ? null : Hit(e.Location); if (h == null || h.Kind != "slider") return; var lv = Level(h.Pid) + (e.Delta > 0 ? 0.05f : -0.05f); Set(h.Pid, Math.Max(0, Math.Min(1, lv))); v.Owner.FromView("level", h.Pid, Level(h.Pid)); Kick();
    }
    /// Dragging a slider: the knob follows the hand at once; Windows is told at most 20 times a second, and once more when let go.
    void Slide(Point p, bool done) {
        var spot = sc.Spots.FirstOrDefault(x => x.Kind == "slider" && x.Pid == sc.Drag); if (spot == null) return;
        var lv = Math.Max(0, Math.Min(1, (p.X - spot.Track.X) / Math.Max(1, spot.Track.Width))); Set(sc.Drag, lv); Kick(); /* the knob runs after the hand on its spring */
        var now = GameBar.Clock.ElapsedMilliseconds; if (done || now - lastLevel > 50) { lastLevel = now; v.Owner.FromView("level", sc.Drag, lv); }
    }
    float Level(int pid) { if (pid == -1) return sc.Snap.Master; var a = sc.Snap.Apps.FirstOrDefault(x => x.pid == pid); return a == null ? 0 : a.level; }
    void Set(int pid, float lv) { if (pid == -1) sc.Snap.Master = lv; else { var a = sc.Snap.Apps.FirstOrDefault(x => x.pid == pid); if (a != null) a.level = lv; } }
    protected override void OnKeyDown(KeyEventArgs e) { if (e.KeyCode == System.Windows.Forms.Keys.Escape) { e.Handled = true; v.Owner.FromView("close", 0, 0); } base.OnKeyDown(e); }
    protected override void OnDeactivate(EventArgs e) { base.OnDeactivate(e); if (sc == null || sc.Out >= 0 || !visible) return; if (opening) { if (!keys.Enabled) keys.Start(); return; } lost.Stop(); lost.Start(); } /* something else took the keyboard: the overlay steps aside (checked a moment later: never while it is still being opened) */
    protected override void OnActivated(EventArgs e) { base.OnActivated(e); lost.Stop(); }
    protected override void Dispose(bool d) { if (d) { Drop(); if (veil != null) veil.Dispose(); } base.Dispose(d); }
}

/// The recording mark while the overlay is closed: top right of the game's screen, never in the clip, letting every click through.
class GbChip : LayeredForm {
    bool shown; Rectangle at;
    public GbChip() : base("Game Bar recording") { PassThrough = true; NoCapture = true; }
    public void Put(SnipMon m, double secs) {
        var s = Math.Max(1, m.Scale); var size = new Size((int)(118 * s), (int)(36 * s)); at = new Rectangle(m.Rect.Right - size.Width - (int)(28 * s), m.Rect.Top + (int)(22 * s), size.Width, size.Height);
        Surface(size); Sg.CompositingMode = CompositingMode.SourceCopy; Sg.Clear(Color.Transparent); Sg.CompositingMode = CompositingMode.SourceOver;
        GameBarView.ChipArt(Sg, new RectangleF(0.5f, 0.5f, size.Width - 1, size.Height - 1), s, secs); Sg.Flush(FlushIntention.Sync);
        Push(at.Location, Rectangle.Empty, 255); if (!shown) { ShowAt(at.Location); shown = true; }
    }
    public void Off() { if (!shown) return; shown = false; HideNow(); FreeSurface(); }
}
