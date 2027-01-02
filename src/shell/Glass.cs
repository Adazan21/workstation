// The desktop's glass look, drawn by the shell core itself for the few things it shows on its own (the screen snip's overlay and
// the alarm card): dark glass, a thin light rim, the bar's blue edge light, light words. Everything is drawn at a scale (1 at 100%
// screen scaling, 1.5 at 150%...) so it is as sharp and as big on every screen as the page's own glass.
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;

static class Glass {
    public static readonly Color Text = Color.FromArgb(238, 241, 247), Soft = Color.FromArgb(182, 189, 204), Dim = Color.FromArgb(147, 156, 176), Accent = Color.FromArgb(96, 156, 255);

    public static GraphicsPath Round(RectangleF r, float rad) {
        var p = new GraphicsPath(); rad = Math.Max(0.5f, Math.Min(rad, Math.Min(r.Width, r.Height) / 2)); var d = rad * 2;
        p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure();
        return p;
    }

    public static void Smooth(Graphics g) { g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit; g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.InterpolationMode = InterpolationMode.HighQualityBicubic; }

    /// A piece of glass: a soft shadow under it, the dark body, a faint light top edge, the thin rim and the blue edge light.
    public static void Panel(Graphics g, RectangleF r, float rad, float s, int alpha = 226, bool shadow = true) {
        if (shadow) for (int i = 1; i <= 6; i++) { var o = i * 2.2f * s; using (var p = Round(new RectangleF(r.X - o / 2, r.Y - o / 3, r.Width + o, r.Height + o), rad + o / 2)) using (var b = new SolidBrush(Color.FromArgb(Math.Max(2, 22 - i * 3), 0, 0, 0))) g.FillPath(b, p); }
        using (var p = Round(r, rad)) {
            using (var b = new LinearGradientBrush(new PointF(0, r.Top), new PointF(0, r.Bottom + 1), Color.FromArgb(alpha, 14, 18, 26), Color.FromArgb(alpha, 6, 8, 12))) g.FillPath(b, p);
            using (var glow = new Pen(Color.FromArgb(70, Accent), 3.2f * s)) g.DrawPath(glow, p);
            using (var rim = new Pen(Color.FromArgb(60, 255, 255, 255), Math.Max(1f, s))) g.DrawPath(rim, p);
        }
        using (var top = new Pen(Color.FromArgb(44, 255, 255, 255), Math.Max(1f, s))) g.DrawLine(top, r.X + rad, r.Y + Math.Max(1f, s), r.Right - rad, r.Y + Math.Max(1f, s));
    }

    /// A button on the glass: quiet, lit when the hand is over it, or filled with the edge light for the main choice.
    public static void Button(Graphics g, RectangleF r, string text, float s, bool hot, bool main, bool on = false) {
        using (var p = Round(r, 9 * s)) {
            var fill = main ? Color.FromArgb(hot ? 255 : 235, hot ? 120 : 96, hot ? 172 : 156, 255) : on ? Color.FromArgb(hot ? 72 : 58, Accent) : Color.FromArgb(hot ? 40 : 20, 255, 255, 255);
            using (var b = new SolidBrush(fill)) g.FillPath(b, p);
            using (var rim = new Pen(main ? Color.FromArgb(120, 255, 255, 255) : on ? Color.FromArgb(150, Accent) : Color.FromArgb(hot ? 70 : 38, 255, 255, 255), Math.Max(1f, s))) g.DrawPath(rim, p);
        }
        using (var f = Font(13.5f * s, true)) Words(g, text, f, main ? Color.FromArgb(10, 16, 30) : Text, r, StringAlignment.Center);
    }

    public static Font Font(float px, bool bold = false) { return new Font(bold ? "Segoe UI Semibold" : "Segoe UI", Math.Max(1f, px), FontStyle.Regular, GraphicsUnit.Pixel); }

    /// Words in a box on one line, cut short with "…" when they don't fit.
    public static void Words(Graphics g, string t, Font f, Color c, RectangleF r, StringAlignment along = StringAlignment.Near) {
        using (var fmt = new StringFormat(StringFormatFlags.NoWrap) { Alignment = along, LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter }) using (var b = new SolidBrush(c)) g.DrawString(t ?? "", f, b, r, fmt);
    }
    /// How wide Words will draw t (measured the same way it draws, with its small margins, and a pixel to spare).
    public static float Width(Graphics g, string t, Font f) { using (var fmt = new StringFormat(StringFormatFlags.NoWrap)) return g.MeasureString(t ?? "", f, 100000, fmt).Width + 2; }

    public static void Png(Bitmap b, string file) { Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(file))); b.Save(file, ImageFormat.Png); }
}

/// Real screen pixels for one thread: the core isn't DPI-aware, so a thread that shows or captures the screen asks Windows for
/// per-screen awareness first (each screen's own pixels, no scaling).
static class Dpi {
    [DllImport("user32")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
    public static IntPtr Physical() {
        try { var old = SetThreadDpiAwarenessContext((IntPtr)(-4) /* per monitor v2 */); if (old == IntPtr.Zero) old = SetThreadDpiAwarenessContext((IntPtr)(-3)); return old; } catch (EntryPointNotFoundException) { return IntPtr.Zero; }
    }
    public static void Back(IntPtr old) { if (old != IntPtr.Zero) try { SetThreadDpiAwarenessContext(old); } catch { } }
    public static T In<T>(Func<T> f) { var old = Physical(); try { return f(); } finally { Back(old); } }
}
