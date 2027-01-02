// The card an alarm or timer shows while it rings (Clock.cs): a small piece of the desktop's glass at the top middle of the main
// screen, over everything (a game in a window, a full-screen video), with Snooze and Stop to click. It never takes the keyboard, so
// what you were typing in carries on. Drawn by the shell core itself, so it rings even while Workstation's screen is restarting.
// Windows draws it from a picture with see-through parts (a layered window): rounded corners and a soft shadow.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;

class ClockCard : Form {
    readonly Ring r; readonly Action stop, snooze; int hot = -1; float k = 1; Rectangle where;
    public const int W = 400, H = 136, M = 18; /* the card's size at 100%, and the room round it for its shadow */

    public ClockCard(Ring ring, Action stop, Action snooze) {
        r = ring; this.stop = stop; this.snooze = snooze;
        FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; TopMost = true; Text = ring.kind == "timer" ? "Timer" : "Alarm";
        var old = Dpi.Physical(); try { CreateHandle(); } finally { Dpi.Back(old); } /* made in real pixels, so it is sharp on every screen */
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80000 /* layered */ | 0x80 | 0x8 | 0x08000000 /* never takes the keyboard */; return p; } }
    protected override void WndProc(ref Message m) { if (m.Msg == 0x02E0) return; if (m.Msg == 0x21 /* WM_MOUSEACTIVATE */) { m.Result = (IntPtr)3 /* MA_NOACTIVATE */; return; } base.WndProc(ref m); }

    /// Stands it in its place: the i-th card from the top, on the main screen, at that screen's scale.
    public void Stand(int i) {
        Dpi.In(() => {
            var mon = Frozen.Monitors(); var main = mon.FirstOrDefault(x => x.Primary) ?? mon.FirstOrDefault(); if (main == null) return 0;
            k = Math.Max(1, main.Scale); int w = (int)((W + M * 2) * k), h = (int)((H + M * 2) * k);
            where = new Rectangle(main.Work.X + (main.Work.Width - w) / 2, main.Work.Y + (int)(14 * k) + i * (int)((H + 10) * k), w, h);
            if (!Visible) { SetWindowPos(Handle, (IntPtr)(-1), where.X, where.Y, w, h, 0x10 | 0x40 /* no activate, show */); }
            else SetWindowPos(Handle, (IntPtr)(-1), where.X, where.Y, w, h, 0x10);
            Paint_(); return 0;
        });
    }

    void Paint_() {
        using (var b = Render(r, k, hot, DateTime.Now)) Blit(b);
    }

    /// The card as a picture: k is the screen's scale, hot the button under the hand (0 Snooze, 1 Stop).
    public static Bitmap Render(Ring r, float k, int hot, DateTime now) {
        int w = (int)((W + M * 2) * k), h = (int)((H + M * 2) * k);
        var b = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(b)) {
            g.Clear(Color.Transparent); Glass.Smooth(g);
            var card = new RectangleF(M * k, M * k, W * k, H * k); Glass.Panel(g, card, 20 * k, k, 250);
            /* the ring: the home screen's light, round a bell (alarm) or an hourglass (timer) */
            var c = new RectangleF(card.X + 20 * k, card.Y + 22 * k, 46 * k, 46 * k);
            using (var glow = new Pen(Color.FromArgb(70, Glass.Accent), 6 * k)) g.DrawEllipse(glow, c);
            using (var ring = new Pen(Glass.Accent, 2.2f * k)) g.DrawEllipse(ring, c);
            using (var p = new Pen(Glass.Text, 1.9f * k) { StartCap = System.Drawing.Drawing2D.LineCap.Round, EndCap = System.Drawing.Drawing2D.LineCap.Round, LineJoin = System.Drawing.Drawing2D.LineJoin.Round }) {
                float cx = c.X + c.Width / 2, cy = c.Y + c.Height / 2;
                if (r.kind == "timer") { g.DrawLine(p, cx - 7 * k, cy - 10 * k, cx + 7 * k, cy - 10 * k); g.DrawLine(p, cx - 7 * k, cy + 10 * k, cx + 7 * k, cy + 10 * k); g.DrawBezier(p, cx - 6 * k, cy - 10 * k, cx - 6 * k, cy - 2 * k, cx + 6 * k, cy + 2 * k, cx + 6 * k, cy + 10 * k); g.DrawBezier(p, cx + 6 * k, cy - 10 * k, cx + 6 * k, cy - 2 * k, cx - 6 * k, cy + 2 * k, cx - 6 * k, cy + 10 * k); }
                else { using (var bell = new System.Drawing.Drawing2D.GraphicsPath()) { bell.AddBezier(cx - 9 * k, cy + 6 * k, cx - 8 * k, cy - 12 * k, cx + 8 * k, cy - 12 * k, cx + 9 * k, cy + 6 * k); g.DrawPath(p, bell); } g.DrawLine(p, cx - 11 * k, cy + 6 * k, cx + 11 * k, cy + 6 * k); g.DrawArc(p, cx - 3 * k, cy + 6 * k, 6 * k, 5 * k, 0, 180); }
            }
            float tx = c.Right + 16 * k, tw = card.Right - 20 * k - tx;
            var label = r.label != "" ? r.label : r.kind == "timer" ? "Your timer has finished." : "Time to get going.";
            using (var f = Glass.Font(13 * k)) Glass.Words(g, r.kind == "timer" ? "Timer" : "Alarm", f, Glass.Soft, new RectangleF(tx, card.Y + 16 * k, tw, 20 * k));
            using (var f = Glass.Font(20 * k, true)) Glass.Words(g, r.kind == "timer" ? (r.label != "" ? r.label : "Time's up") : Clock(r.time), f, Glass.Text, new RectangleF(tx, card.Y + 34 * k, tw, 30 * k));
            using (var f = Glass.Font(13.5f * k)) Glass.Words(g, r.kind == "timer" ? "Your timer has finished." : label, f, Glass.Soft, new RectangleF(tx, card.Y + 62 * k, tw, 20 * k));
            foreach (var x in Buttons(k).Select((rr, i) => new { rr, i })) Glass.Button(g, x.rr, x.i == 0 ? (r.kind == "timer" ? "Again in 1 min" : "Snooze " + r.snooze + " min") : "Stop", k, hot == x.i, x.i == 1);
        }
        return b;
    }
    static RectangleF[] Buttons(float k) {
        float y = (M + H - 16 - 34) * k, h = 34 * k, right = (M + W - 18) * k, stopW = 92 * k, snW = 150 * k;
        return new[] { new RectangleF(right - stopW - 10 * k - snW, y, snW, h), new RectangleF(right - stopW, y, stopW, h) };
    }
    static string Clock(string hhmm) {
        if (string.IsNullOrEmpty(hhmm)) return ""; var p = hhmm.Split(':'); int h, m; if (p.Length != 2 || !int.TryParse(p[0], out h) || !int.TryParse(p[1], out m)) return hhmm;
        return new DateTime(2000, 1, 1, h, m, 0).ToString("t", System.Globalization.CultureInfo.CurrentCulture);
    }

    protected override void OnMouseMove(MouseEventArgs e) { var h = At(e.Location); if (h != hot) { hot = h; Cursor = h >= 0 ? Cursors.Hand : Cursors.Default; Dpi.In(() => { Paint_(); return 0; }); } }
    protected override void OnMouseLeave(EventArgs e) { if (hot != -1) { hot = -1; Dpi.In(() => { Paint_(); return 0; }); } }
    protected override void OnMouseUp(MouseEventArgs e) { if (e.Button != MouseButtons.Left) return; var h = At(e.Location); if (h == 0) snooze(); else if (h == 1) stop(); }
    int At(Point p) { var b = Buttons(k); for (int i = 0; i < b.Length; i++) if (b[i].Contains(p)) return i; return -1; }

    // ---- handing the picture to Windows
    [StructLayout(LayoutKind.Sequential)] struct PT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct SZ { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] struct BLEND { public byte op, flags, alpha, format; }
    [DllImport("user32")] static extern bool UpdateLayeredWindow(IntPtr h, IntPtr dst, ref PT pos, ref SZ size, IntPtr src, ref PT at, int key, ref BLEND b, int flags);
    [DllImport("user32")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
    [DllImport("gdi32")] static extern bool DeleteObject(IntPtr o);
    [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
    void Blit(Bitmap b) {
        IntPtr screen = GetDC(IntPtr.Zero), mem = CreateCompatibleDC(screen), hb = b.GetHbitmap(Color.FromArgb(0)), old = SelectObject(mem, hb);
        try { var pos = new PT { x = where.X, y = where.Y }; var size = new SZ { cx = b.Width, cy = b.Height }; var at = new PT(); var bl = new BLEND { op = 0, alpha = 255, format = 1 /* AC_SRC_ALPHA */ }; UpdateLayeredWindow(Handle, screen, ref pos, ref size, mem, ref at, 0, ref bl, 2 /* ULW_ALPHA */); }
        finally { SelectObject(mem, old); DeleteObject(hb); DeleteDC(mem); ReleaseDC(IntPtr.Zero, screen); }
    }

    /// For checks: the card drawn into a file, never shown. q: out, kind alarm|timer, label, time, snooze, scale, hot.
    public static object RenderFile(Dictionary<string, object> q) {
        var ring = new Ring { id = "x", kind = Q.S(q, "kind") == "timer" ? "timer" : "alarm", label = Q.S(q, "label"), time = Q.S(q, "time") == "" ? "07:30" : Q.S(q, "time"), snooze = q.ContainsKey("snooze") ? (int)Q.L(q, "snooze") : 10 };
        var k = (float)(q.ContainsKey("scale") ? Convert.ToDouble(q["scale"]) : 1.0); var hot = q.ContainsKey("hot") ? (int)Q.L(q, "hot") : -1;
        using (var card = Render(ring, k, hot, DateTime.Now)) {
            /* on a made-up busy screen behind it, so the picture shows how it reads over things */
            using (var b = new Bitmap(card.Width + 80, card.Height + 60)) using (var g = Graphics.FromImage(b)) {
                using (var w = new System.Drawing.Drawing2D.LinearGradientBrush(new Rectangle(0, 0, b.Width, b.Height), Color.FromArgb(214, 222, 236), Color.FromArgb(60, 90, 140), 30f)) g.FillRectangle(w, 0, 0, b.Width, b.Height);
                using (var f = Glass.Font(26)) using (var br = new SolidBrush(Color.FromArgb(30, 34, 44))) for (int i = 0; i < 6; i++) g.DrawString("A game or a video is playing here", f, br, 10, 8 + i * 40);
                g.DrawImage(card, 40, 30); var o = Q.S(q, "out"); if (o != "") Glass.Png(b, o);
                return new { w = card.Width, h = card.Height, buttons = Buttons(k).Select(x => new { L = x.Left, T = x.Top, R = x.Right, B = x.Bottom }).ToList() };
            }
        }
    }
}
