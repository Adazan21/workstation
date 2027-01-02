// A see-through window the core draws itself (the bar's window previews, the peek veil, the Game Bar overlay): Windows shows our own
// pixels, see-through where we drew nothing, and a click on a see-through pixel goes to the window below. Always on top, never on the
// bar's list or in Alt+Tab. It never takes the keyboard unless Keys is set (the Game Bar overlay takes it, so a game lets go of the mouse).
// The picture lives in one block of memory Windows reads from (a DIB section): we draw into it with GDI+ and hand Windows only the part
// that changed. Nothing here runs unless something is shown: no timers, no drawing.
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Windows.Forms;

class LayeredForm : Form {
    IntPtr memDc, dib, bits, oldBmp; protected Bitmap Surf; protected Graphics Sg; protected Size SurfSize;
    /// Takes the keyboard when shown (the Game Bar overlay). Otherwise it never does, and never makes the app in front look inactive.
    protected bool Keys;
    /// Clicks pass straight through, even on our own pixels (the peek veil).
    protected bool PassThrough;
    /// Left out of screenshots and recordings (Windows 10 2004 and later): the overlay never shows up in the game's own capture.
    protected bool NoCapture;

    public LayeredForm(string title) { FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None; Text = title; }
    protected override bool ShowWithoutActivation { get { return !Keys; } }
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80000 /* layered */ | 0x80 /* tool window */ | 0x8 /* topmost */ | (Keys ? 0 : 0x08000000 /* never takes the keyboard */) | (PassThrough ? 0x20 /* clicks go through */ : 0); return p; } }
    protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); if (NoCapture) try { SetWindowDisplayAffinity(Handle, 0x11 /* WDA_EXCLUDEFROMCAPTURE */); } catch { } }
    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x21 /* WM_MOUSEACTIVATE */ && !Keys) { m.Result = (IntPtr)3 /* MA_NOACTIVATE */; return; }
        if (m.Msg == 0x02E0 /* WM_DPICHANGED: we are in real pixels already */) return;
        base.WndProc(ref m);
    }

    /// The drawing surface, made (again) only when the size changes. Answers whether it was made fresh (everything must be drawn).
    protected bool Surface(Size size) {
        if (Surf != null && SurfSize == size) return false;
        FreeSurface(); var screen = GetDC(IntPtr.Zero); memDc = CreateCompatibleDC(screen); ReleaseDC(IntPtr.Zero, screen);
        var bi = new BITMAPINFO { size = 40, width = Math.Max(1, size.Width), height = -Math.Max(1, size.Height), planes = 1, bitCount = 32 };
        dib = CreateDIBSection(memDc, ref bi, 0, out bits, IntPtr.Zero, 0); oldBmp = SelectObject(memDc, dib);
        Surf = new Bitmap(Math.Max(1, size.Width), Math.Max(1, size.Height), Math.Max(1, size.Width) * 4, PixelFormat.Format32bppPArgb, bits); Sg = Graphics.FromImage(Surf); SurfSize = size; return true;
    }
    protected void FreeSurface() { if (Sg != null) Sg.Dispose(); if (Surf != null) Surf.Dispose(); if (memDc != IntPtr.Zero) { SelectObject(memDc, oldBmp); DeleteObject(dib); DeleteDC(memDc); } Sg = null; Surf = null; memDc = IntPtr.Zero; SurfSize = Size.Empty; }

    /// Hands Windows the picture: the window at "at" on the screen, the whole surface, of which only "dirty" changed; alpha fades all of it.
    protected void Push(Point at, Rectangle dirty, byte alpha) {
        var pos = new POINT { x = at.X, y = at.Y }; var size = new SIZE { cx = SurfSize.Width, cy = SurfSize.Height }; var src = new POINT(); var blend = new BLEND { op = 0, flags = 0, alpha = alpha, format = 1 /* AC_SRC_ALPHA */ };
        var rc = new RECT { L = dirty.Left, T = dirty.Top, R = dirty.Right, B = dirty.Bottom };
        var hp = GCHandle.Alloc(pos, GCHandleType.Pinned); var hs = GCHandle.Alloc(size, GCHandleType.Pinned); var hsrc = GCHandle.Alloc(src, GCHandleType.Pinned); var hb = GCHandle.Alloc(blend, GCHandleType.Pinned); var hr = GCHandle.Alloc(rc, GCHandleType.Pinned);
        try {
            var info = new ULWINFO { cbSize = Marshal.SizeOf(typeof(ULWINFO)), pptDst = hp.AddrOfPinnedObject(), psize = hs.AddrOfPinnedObject(), hdcSrc = memDc, pptSrc = hsrc.AddrOfPinnedObject(), pblend = hb.AddrOfPinnedObject(), dwFlags = 2 /* ULW_ALPHA */, prcDirty = dirty.IsEmpty ? IntPtr.Zero : hr.AddrOfPinnedObject() };
            if (!UpdateLayeredWindowIndirect(Handle, ref info)) { info.prcDirty = IntPtr.Zero; if (!UpdateLayeredWindowIndirect(Handle, ref info)) Core.Log(Text + ": Windows would not take the picture (" + Marshal.GetLastWin32Error() + ")"); }
        } finally { hp.Free(); hs.Free(); hsrc.Free(); hb.Free(); hr.Free(); }
    }
    /// Shown on top of everything, at "at" with the surface's size, without taking the keyboard (unless Keys).
    protected void ShowAt(Point at) { SetWindowPos(Handle, (IntPtr)(-1) /* topmost */, at.X, at.Y, SurfSize.Width, SurfSize.Height, (Keys ? 0u : 0x10u /* no activate */) | 0x40 /* show */); }
    /// Straight under another window (the peek veil goes under the bar), still above every ordinary one.
    protected void Under(IntPtr above) { SetWindowPos(Handle, above, 0, 0, 0, 0, 0x1 | 0x2 | 0x10 | 0x40); }
    protected void HideNow() { ShowWindow(Handle, 0); }
    protected override void Dispose(bool d) { if (d) FreeSurface(); base.Dispose(d); }

    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] struct BLEND { public byte op, flags, alpha, format; }
    [StructLayout(LayoutKind.Sequential)] struct ULWINFO { public int cbSize; public IntPtr hdcDst, pptDst, psize, hdcSrc, pptSrc; public uint crKey; public IntPtr pblend; public uint dwFlags; public IntPtr prcDirty; }
    [StructLayout(LayoutKind.Sequential)] struct BITMAPINFO { public int size, width, height; public short planes, bitCount; public int compression, sizeImage, xppm, yppm, clrUsed, clrImportant; }
    [DllImport("user32", SetLastError = true)] static extern bool UpdateLayeredWindowIndirect(IntPtr h, ref ULWINFO info);
    [DllImport("user32")] protected static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
    [DllImport("user32")] protected static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32")] static extern bool SetWindowDisplayAffinity(IntPtr h, uint a);
    [DllImport("user32")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
    [DllImport("gdi32")] static extern bool DeleteObject(IntPtr o);
    [DllImport("gdi32")] static extern IntPtr CreateDIBSection(IntPtr dc, ref BITMAPINFO bi, uint usage, out IntPtr bits, IntPtr section, uint offset);
}

/// Windows' compositor drawing one window's live picture into one of ours (a DWM thumbnail): nothing is copied, video keeps playing.
static class Thumbs {
    [StructLayout(LayoutKind.Sequential)] public struct SZ { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential)] public struct TP { public int flags; public N.RECT dest, src; public byte opacity; [MarshalAs(UnmanagedType.Bool)] public bool visible; [MarshalAs(UnmanagedType.Bool)] public bool clientOnly; }
    [DllImport("dwmapi")] public static extern int DwmRegisterThumbnail(IntPtr dest, IntPtr src, out IntPtr thumb);
    [DllImport("dwmapi")] public static extern int DwmUnregisterThumbnail(IntPtr thumb);
    [DllImport("dwmapi")] public static extern int DwmUpdateThumbnailProperties(IntPtr thumb, ref TP p);
    [DllImport("dwmapi")] public static extern int DwmQueryThumbnailSourceSize(IntPtr thumb, out SZ size);

    /// Registers a window's live picture on ours. src: its size without the invisible borders round Windows 11 windows (crop: the part
    /// of the picture that is the window). live: false for a minimised window Windows kept no real picture of (only its small title bar).
    public static IntPtr Make(IntPtr dest, IntPtr win, out N.RECT crop, out SizeF src, out bool live) {
        IntPtr th; crop = new N.RECT(); src = new SizeF(16, 10); live = false;
        if (DwmRegisterThumbnail(dest, win, out th) != 0) return IntPtr.Zero;
        SZ z; DwmQueryThumbnailSourceSize(th, out z); N.RECT r, f;
        live = z.cx >= 120 && z.cy >= 90; crop = new N.RECT { L = 0, T = 0, R = z.cx, B = z.cy };
        if (!N.IsIconic(win) && K.GetWindowRect(win, out r) && K.DwmGetWindowAttribute(win, 9, out f, 16) == 0 && r.R > r.L && r.B > r.T) {
            double kx = z.cx / (double)(r.R - r.L), ky = z.cy / (double)(r.B - r.T);
            crop = new N.RECT { L = (int)Math.Round((f.L - r.L) * kx), T = (int)Math.Round((f.T - r.T) * ky), R = (int)Math.Round(z.cx - (r.R - f.R) * kx), B = (int)Math.Round(z.cy - (r.B - f.B) * ky) };
        }
        src = new SizeF(Math.Max(1, crop.R - crop.L), Math.Max(1, crop.B - crop.T));
        if (!live) { DwmUnregisterThumbnail(th); return IntPtr.Zero; }
        var p = new TP { flags = 8, visible = false }; DwmUpdateThumbnailProperties(th, ref p); return th;
    }
    /// Where Windows draws it on our window now (window pixels), how opaque, and whether at all.
    public static void Put(IntPtr th, Rectangle d, N.RECT crop, float opacity) {
        if (th == IntPtr.Zero) return;
        var p = new TP { flags = 1 | 2 | 4 | 8 | 0x10, dest = new N.RECT { L = d.Left, T = d.Top, R = d.Right, B = d.Bottom }, src = crop, opacity = (byte)Math.Max(0, Math.Min(255, opacity * 255)), visible = opacity > 0.004f && d.Width > 2 && d.Height > 2, clientOnly = false };
        DwmUpdateThumbnailProperties(th, ref p);
    }
    public static void Drop(ref IntPtr th) { if (th != IntPtr.Zero) { DwmUnregisterThumbnail(th); th = IntPtr.Zero; } }
}

/// Motion with weight and small lit details, shared by the core's own drawn windows (the bar's window previews, the Game Bar): the
/// same language as the pages' motion.js (refinement passes 1-4), in C#.
static class Weight {
    /// A spring let go from 1 toward 0 after t seconds, solved exactly (no steps, so a picture of any moment is the same as the live
    /// window's): k how stiff, z how much it is held back (below 1 it carries a little past 0 and comes back; weight).
    public static float Left(float t, float k, float z) {
        if (t <= 0) return 1; double w = Math.Sqrt(k), e = Math.Exp(-z * w * t);
        if (z < 0.999f) { double wd = w * Math.Sqrt(1 - z * z); return (float)(e * (Math.Cos(wd * t) + z * w / wd * Math.Sin(wd * t))); }
        return (float)(e * (1 + w * t));
    }
    /// How long that spring takes to come within eps of 0 and stay there (when nothing needs drawing any more).
    public static float Settle(float k, float z, float eps = 0.004f) { double w = Math.Sqrt(k); return (float)(Math.Log(1 / eps) / (Math.Min(1, z) * w)) + 0.02f; }
    /// Squash and stretch from a spring's pull: a thing pushed from behind squashes along its way, one braking stretches on; the
    /// answer is how much longer (+) or shorter (-) along its way, at most "most" (0.04: 4%).
    public static float Stretch(float x, float v, float to, float k, float z, float gain, float most) { float a = k * (to - x) - 2 * z * (float)Math.Sqrt(k) * v; return Math.Max(-most, Math.Min(most, -a * gain)); }
    public static float Clamp01(float x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
    /// Ease in and out (a fade with no edge at either end).
    public static float Smooth(float t) { t = Clamp01(t); return t * t * t * (t * (t * 6 - 15) + 10); }

    /// Depth under a piece of glass: a tight, dark contact shadow right under its edge and a wide soft one that falls a little lower
    /// (it floats). Drawn once into a kept picture by the callers, so it costs nothing a frame.
    public static void Shadow(Graphics g, RectangleF r, float rad, float s, float a, float deep = 1) {
        for (int i = 1; i <= 8; i++) { var o = i * 2.6f * s * deep; using (var p = Glass.Round(new RectangleF(r.X - o / 2, r.Y - o / 5 + o * 0.22f, r.Width + o, r.Height + o * 0.9f), rad + o / 2)) using (var b = new SolidBrush(Color.FromArgb((int)(Math.Max(1.5f, 22 - i * 2.6f) * a), 0, 0, 0))) g.FillPath(b, p); }
        for (int i = 1; i <= 2; i++) { var o = i * 1.1f * s; using (var p = Glass.Round(new RectangleF(r.X - o / 2, r.Y + o * 0.6f, r.Width + o, r.Height + o * 0.6f), rad + o / 2)) using (var b = new SolidBrush(Color.FromArgb((int)((i == 1 ? 70 : 40) * a), 0, 0, 0))) g.FillPath(b, p); }
    }
    /// The lit edges of a piece of glass: a dark hairline just outside (it reads on a bright wallpaper or game), a thin light rim, a
    /// sheen over the top part of its face, a brighter thread of light along the top edge and a faint shade along the bottom inside.
    public static void Edges(Graphics g, RectangleF r, float rad, float s, float a, int rim = 40, int sheen = 16, int thread = 110, bool dark = true) {
        if (dark) using (var p = Glass.Round(new RectangleF(r.X - 0.9f * s, r.Y - 0.9f * s, r.Width + 1.8f * s, r.Height + 1.8f * s), rad + 0.9f * s)) using (var pen = new Pen(Color.FromArgb((int)(80 * a), 0, 0, 0), Math.Max(1f, s))) g.DrawPath(pen, p);
        using (var p = Glass.Round(r, rad)) {
            var st = g.Save(); g.SetClip(p, CombineMode.Intersect);
            var h = Math.Min(r.Height * 0.42f, 64 * s); using (var b = new LinearGradientBrush(new PointF(0, r.Y - 1), new PointF(0, r.Y + h), Color.FromArgb((int)(sheen * a), 255, 255, 255), Color.FromArgb(0, 255, 255, 255))) g.FillRectangle(b, r.X, r.Y, r.Width, h);
            using (var b = new LinearGradientBrush(new PointF(0, r.Bottom - 10 * s), new PointF(0, r.Bottom + 1), Color.FromArgb(0, 0, 0, 0), Color.FromArgb((int)(60 * a), 0, 0, 0))) g.FillRectangle(b, r.X, r.Bottom - 10 * s, r.Width, 10 * s + 1);
            g.Restore(st);
            using (var pen = new Pen(Color.FromArgb((int)(rim * a), 255, 255, 255), Math.Max(1f, s))) g.DrawPath(pen, p);
        }
        var y = r.Y + Math.Max(1f, s) * 0.75f;
        using (var top = new LinearGradientBrush(new PointF(r.X + rad, y), new PointF(r.Right - rad, y), Color.Transparent, Color.Transparent) { InterpolationColors = new ColorBlend { Colors = new[] { Color.FromArgb(0, 255, 255, 255), Color.FromArgb((int)(thread * a), 232, 240, 255), Color.FromArgb(0, 255, 255, 255) }, Positions = new[] { 0f, 0.5f, 1f } } })
        using (var pen = new Pen(top, Math.Max(1f, s))) g.DrawLine(pen, r.X + rad, y, r.Right - rad, y);
    }
    /// A soft light where the hand is, inside r (round corners rad): the light follows the pointer across a tile or a button.
    public static void HandLight(Graphics g, RectangleF r, float rad, PointF hand, float radius, int alpha, Color c) {
        if (alpha <= 0) return;
        using (var p = Glass.Round(r, rad)) {
            var st = g.Save(); g.SetClip(p, CombineMode.Intersect);
            using (var e = new GraphicsPath()) { e.AddEllipse(hand.X - radius, hand.Y - radius, radius * 2, radius * 2); using (var pb = new PathGradientBrush(e) { CenterColor = Color.FromArgb(Math.Min(255, alpha), c), SurroundColors = new[] { Color.FromArgb(0, c) }, FocusScales = new PointF(0.08f, 0.08f) }) g.FillPath(pb, e); }
            g.Restore(st);
        }
    }
}
