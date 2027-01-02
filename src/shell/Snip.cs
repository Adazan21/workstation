// Screen snip with no Explorer. Windows' own snip (Win+Shift+S, the Snipping Tool's "New") draws its overlay with a piece of
// Explorer, so without Explorer it never shows (seen in Windows Sandbox). This part is our own: the shell core freezes a picture of
// every screen, shows it dimmed over everything (SnipView.cs), and you drag an area, click a window, or click a whole screen; Escape
// or a right click cancels. The snip goes to the clipboard and is saved in Pictures\Screenshots (never over another file), and the
// screen is told (snip.done) so it can show a small note with Open, Show in Files and Mark up (tools.js).
// Print Screen and Win+Print Screen were Explorer's too: Keys.cs sends them here (whole screens to the clipboard and a file, or the
// overlay when Windows' own setting "Use the Print screen key to open screen capture" is on).
//
// Requests (pipe, {do: ...}):
//   snip.start {from?}            shows the overlay -> {started: true} (or {already: true}); in test mode {would: "overlay"}, nothing shown
//   snip.screen {from?, dir?}     every screen at once, to the clipboard and a file -> {path, w, h}. Test mode: only into dir (a temp
//                                 folder; without one, kept in memory only) and never the clipboard: {path?, w, h, clipboard: false}
//   snip.cancel                   closes the overlay if it is open
//   snip.folder                   -> {folder}: where snips are saved
//   snip.picture {path}           a saved snip as a data: address, for the screen's viewer -> {png, w, h} (only snips in that folder)
//   snip.save {png, near, from?}  a marked-up copy (png: a data: address) saved beside the snip it came from as "... (marked up).png",
//                                 never over a file, and copied -> {path}; snip.done follows with kind "markup"
//   snip.test.* (test mode only, nothing shown):  capture (the real screens, into memory: sizes and screens), crop {virt, sel} (a made-up
//                                 picture cut the way a snip cuts), save {dir, n} (names never overwrite), pick {wins, x, y} (the window
//                                 under a point), render {out, mode, sel?, hover?, scale?, real?} (a picture of the overlay drawn into a file)
// Events:
//   snip.started {from}   snip.cancelled {from}   snip.failed {from, error}
//   snip.done {path, folder, name, w, h, kind: area|window|screen|all|markup, from, clipboard, test, thumb (a small data: picture)}
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

class Snip : IShellPart {
    public string Name { get { return "snip"; } }
    public static Snip Current;
    ShellContext ctx; volatile SnipView open; readonly HashSet<string> saved = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

    public void Start(ShellContext c) { ctx = c; Current = this; }
    public void Stop() { var v = open; if (v != null) try { v.BeginInvoke((Action)(() => v.Cancel())); } catch { } }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "snip.start": answer = Begin(Q.S(q, "from") == "" ? "apps" : Q.S(q, "from")); return true;
            case "snip.screen": answer = Whole(Q.S(q, "from") == "" ? "apps" : Q.S(q, "from"), Q.S(q, "dir")); return true;
            case "snip.cancel": { var v = open; if (v != null) v.BeginInvoke((Action)(() => v.Cancel())); answer = v != null; return true; }
            case "snip.folder": answer = new { folder = Folder() }; return true;
            case "snip.picture": answer = Picture(Q.S(q, "path")); return true;
            case "snip.save": answer = Marked(Q.S(q, "png"), Q.S(q, "near"), Q.S(q, "from")); return true;
        }
        if (!what.StartsWith("snip.test.")) return false;
        if (!ctx.Test) throw new InvalidOperationException("snip checks run in test mode only");
        switch (what) {
            case "snip.test.capture": answer = OnThread(() => { using (var f = Frozen.Take(null)) return (object)new { virt = Box(f.Virt), w = f.Pic.Width, h = f.Pic.Height, screens = f.Mons.Select(m => new { rect = Box(m.Rect), m.Scale, m.Primary }).ToList(), windows = f.Wins.Count, lit = Lit(f.Pic) }; }); return true;
            case "snip.test.crop": { var v = Rect(q, "virt"); var s = Rect(q, "sel"); using (var pic = Made(v.Width, v.Height)) using (var f = new Frozen(pic, v)) using (var b = f.Cut(s)) answer = b == null ? null : (object)new { w = b.Width, h = b.Height, tl = Px(b, 0, 0), br = Px(b, b.Width - 1, b.Height - 1) }; return true; }
            case "snip.test.save": { var dir = Q.S(q, "dir"); var at = new DateTime(2026, 12, 29, 10, 30, 15); var names = new List<string>(); using (var b = Made(64, 40)) for (int i = 0; i < Math.Max(1, (int)Q.L(q, "n")); i++) names.Add(Path.GetFileName(SaveNew(b, dir, at, ""))); answer = names; return true; }
            case "snip.test.pick": { var wins = ((q.ContainsKey("wins") ? q["wins"] as System.Collections.ArrayList : null) ?? new System.Collections.ArrayList()).Cast<Dictionary<string, object>>().Select(d => new SnipWin { Rect = Rectangle.FromLTRB((int)Q.L(d, "L"), (int)Q.L(d, "T"), (int)Q.L(d, "R"), (int)Q.L(d, "B")), Title = Q.S(d, "title") }).ToList(); var i = SnipView.Pick(wins, new Point((int)Q.L(q, "x"), (int)Q.L(q, "y"))); answer = i; return true; }
            case "snip.test.render": answer = OnThread(() => (object)SnipView.RenderFile(q)); return true;
        }
        throw new InvalidOperationException("unknown request " + what);
    }

    // ---- the overlay
    /// Freezes the screens and shows the overlay on a thread of its own (the desktop's thread goes on answering the pipe meanwhile).
    public object Begin(string from) {
        if (ctx.Test) return new { would = "overlay", from };
        var was = open; if (was != null) { try { was.BeginInvoke((Action)(() => was.Front())); } catch { } return new { already = true }; }
        var mine = new HashSet<IntPtr>(ctx.Mine); /* read here, on the desktop's thread, where it is changed */
        var t = new Thread(() => {
            var old = Dpi.Physical(); Frozen f = null;
            try {
                f = Frozen.Take(mine); var v = new SnipView(f, from); open = v; Post("snip.started", new { from });
                var h = IntPtr.Zero; v.HandleCreated += (s, e) => { h = v.Handle; ctx.Post(() => ctx.Mine.Add(h)); };
                Application.Run(v); open = null; if (h != IntPtr.Zero) ctx.Post(() => ctx.Mine.Remove(h));
                if (v.Result == Rectangle.Empty) { Post("snip.cancelled", new { from }); return; }
                using (var b = f.Cut(v.Result)) Finish(b, v.Kind, from, false);
            } catch (Exception x) { open = null; Core.Log("snip: " + x); Post("snip.failed", new { from, error = x.Message }); }
            finally { if (f != null) f.Dispose(); Dpi.Back(old); }
        }) { IsBackground = true, Name = "snip" };
        t.SetApartmentState(ApartmentState.STA); t.Start();
        return new { started = true };
    }

    /// Every screen at once (Print Screen, Win+Print Screen): no overlay, a quick dim of the screens says it was taken.
    public object Whole(string from, string dir) {
        return OnThread(() => {
            using (var f = Frozen.Take(null)) {
                if (ctx.Test) {
                    string path = null; if (dir != "") path = SaveNew(f.Pic, dir, DateTime.Now, "");
                    Post("snip.done", Done(f.Pic, path, "all", from, false));
                    return (object)new { path, w = f.Pic.Width, h = f.Pic.Height, clipboard = false };
                }
                Flash(f.Virt);
                var p = Finish(f.Pic, "all", from, true); return (object)new { path = p, w = f.Pic.Width, h = f.Pic.Height, clipboard = true };
            }
        });
    }

    /// One screen (the Game Bar's screenshot of the game, GameBar.cs): saved and copied as every snip is, and the screen told (snip.done,
    /// kind "game"). The Game Bar's own overlay is never in it (it asks Windows to be left out of captures). Test mode: only into dir.
    public object Screen(Rectangle screen, string from, string dir) {
        return OnThread(() => {
            using (var f = Frozen.Take(null)) using (var b = f.Cut(screen)) {
                if (b == null) throw new InvalidOperationException("That screen isn't there any more.");
                if (ctx.Test) { string path = dir == "" ? null : SaveNew(b, dir, DateTime.Now, ""); Post("snip.done", Done(b, path, "game", from, false)); return (object)new { path, w = b.Width, h = b.Height, clipboard = false }; }
                var p = Finish(b, "game", from, true); return (object)new { path = p, w = b.Width, h = b.Height, clipboard = true };
            }
        });
    }

    /// The snip is made: clipboard, file, and the screen told. Answers the file.
    string Finish(Bitmap b, string kind, string from, bool quiet) {
        string path = null, why = null; bool clip = false;
        try { path = SaveNew(b, Folder(), DateTime.Now, ""); lock (saved) saved.Add(path); } catch (Exception x) { why = "It could not be saved: " + x.Message; Core.Log("snip save: " + x.Message); }
        if (!ctx.Test) clip = Clip(b);
        if (path == null && !clip) { Post("snip.failed", new { from, error = why ?? "It could not be copied or saved." }); return null; }
        Post("snip.done", Done(b, path, kind, from, clip)); return path;
    }

    Dictionary<string, object> Done(Bitmap b, string path, string kind, string from, bool clip) {
        return new Dictionary<string, object> { { "path", path }, { "folder", path == null ? null : Path.GetDirectoryName(path) }, { "name", path == null ? null : Path.GetFileName(path) }, { "w", b.Width }, { "h", b.Height }, { "kind", kind }, { "from", from }, { "clipboard", clip }, { "test", ctx.Test }, { "thumb", Thumb(b, 360, 220) } };
    }

    void Post(string ev, object data) { ctx.Post(() => ctx.Say(ev, data)); }

    /// Runs f on a thread of its own with real screen pixels and the clipboard allowed (STA), answering when it finishes.
    static Task<object> OnThread(Func<object> f) {
        var done = new TaskCompletionSource<object>();
        var t = new Thread(() => { var old = Dpi.Physical(); try { done.SetResult(f()); } catch (Exception x) { done.SetException(x); } finally { Dpi.Back(old); } }) { IsBackground = true, Name = "snip work" };
        t.SetApartmentState(ApartmentState.STA); t.Start(); return done.Task;
    }

    /// A short dim over every screen, as Windows does for Win+Print Screen, so you know it was taken (never takes the keyboard).
    static void Flash(Rectangle virt) {
        try { using (var f = new SnipFlash(virt)) { f.Show(); f.Bounds = virt; f.Refresh(); Thread.Sleep(160); f.Hide(); } } catch { }
    }

    // ---- where snips go
    [DllImport("shell32")] static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid id, uint flags, IntPtr token, out IntPtr path);
    static readonly Guid SCREENSHOTS = new Guid("b7bede81-df94-4682-a7d8-57a52620b86f");
    /// Pictures\Screenshots, where Windows puts them (moved with Pictures if you moved it). In test mode a temp folder of its own.
    public string Folder() {
        if (ctx != null && ctx.Test) { var d = Environment.GetEnvironmentVariable("WS_TOOLS_DIR"); return Path.Combine(string.IsNullOrEmpty(d) ? Path.Combine(Path.GetTempPath(), "ws-tools-test" + Core.TestId) : d, "Screenshots"); }
        IntPtr p; if (SHGetKnownFolderPath(SCREENSHOTS, 0x8000 /* create it */, IntPtr.Zero, out p) == 0) { try { var s = Marshal.PtrToStringUni(p); if (!string.IsNullOrEmpty(s)) return s; } finally { Marshal.FreeCoTaskMem(p); } }
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyPictures), "Screenshots");
    }

    /// "Screenshot 2026-12-29 103015.png", the name Windows' Snipping Tool gives; " (2)", " (3)"... when that name is taken. Made with
    /// CreateNew, so two snips in the same second can never write over each other.
    public static string SaveNew(Bitmap b, string dir, DateTime at, string extra) {
        Directory.CreateDirectory(dir); var stem = "Screenshot " + at.ToString("yyyy-MM-dd HHmmss", System.Globalization.CultureInfo.InvariantCulture) + extra;
        for (int i = 1; i < 10000; i++) {
            var f = Path.Combine(dir, stem + (i == 1 ? "" : " (" + i + ")") + ".png");
            if (File.Exists(f)) continue;
            try { using (var s = new FileStream(f, FileMode.CreateNew, FileAccess.Write)) b.Save(s, ImageFormat.Png); return f; } catch (IOException) when (File.Exists(f)) { }
        }
        throw new IOException("no free name in " + dir);
    }

    /// The clipboard gets the picture twice: as a plain bitmap (every app) and as PNG (apps that keep its sharpness and see-through parts).
    static bool Clip(Bitmap b) {
        for (int i = 0; i < 6; i++) {
            try {
                var d = new DataObject(); d.SetData(DataFormats.Bitmap, true, b); var png = new MemoryStream(); b.Save(png, ImageFormat.Png); d.SetData("PNG", false, png);
                Clipboard.SetDataObject(d, true); return true;
            } catch (ExternalException) { Thread.Sleep(80); /* another app has the clipboard open for a moment */ }
        }
        Core.Log("snip: the clipboard stayed busy"); return false;
    }

    static string Thumb(Bitmap b, int mw, int mh) {
        var k = Math.Min(1.0, Math.Min(mw / (double)b.Width, mh / (double)b.Height)); int w = Math.Max(1, (int)(b.Width * k)), h = Math.Max(1, (int)(b.Height * k));
        using (var t = new Bitmap(w, h)) using (var g = Graphics.FromImage(t)) using (var m = new MemoryStream()) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.DrawImage(b, 0, 0, w, h); t.Save(m, ImageFormat.Png); return "data:image/png;base64," + Convert.ToBase64String(m.ToArray()); }
    }

    /// Only snips we saved, or pictures in the snips folder, are handed to the screen.
    bool Ours(string path) {
        if (string.IsNullOrEmpty(path)) return false; string full; try { full = Path.GetFullPath(path); } catch { return false; }
        lock (saved) if (saved.Contains(full)) return true;
        var dir = Folder().TrimEnd('\\') + "\\"; return full.StartsWith(dir, StringComparison.OrdinalIgnoreCase) && Regex(full);
    }
    static bool Regex(string f) { var e = Path.GetExtension(f).ToLowerInvariant(); return e == ".png" || e == ".jpg" || e == ".jpeg"; }

    object Picture(string path) {
        if (!Ours(path)) throw new InvalidOperationException("That picture isn't one of your snips.");
        if (!File.Exists(path)) throw new InvalidOperationException("That snip is gone: it was moved or deleted.");
        var bytes = File.ReadAllBytes(path); int w = 0, h = 0; using (var m = new MemoryStream(bytes)) using (var i = Image.FromStream(m)) { w = i.Width; h = i.Height; }
        return new { png = "data:image/" + (path.EndsWith(".png", StringComparison.OrdinalIgnoreCase) ? "png" : "jpeg") + ";base64," + Convert.ToBase64String(bytes), w, h, path };
    }

    object Marked(string png, string near, string from) {
        if (!Ours(near)) throw new InvalidOperationException("That picture isn't one of your snips.");
        var i = png.IndexOf("base64,", StringComparison.Ordinal); if (!png.StartsWith("data:image/png") || i < 0) throw new InvalidOperationException("The marked-up picture didn't arrive.");
        var bytes = Convert.FromBase64String(png.Substring(i + 7));
        var stem = Path.GetFileNameWithoutExtension(near); var dir = Path.GetDirectoryName(Path.GetFullPath(near));
        return OnThread(() => {
            using (var m = new MemoryStream(bytes)) using (var src = new Bitmap(m)) using (var b = new Bitmap(src)) { /* a copy: GDI+ can't always save a picture straight from the stream it came in */
                string f = null; var name = stem.EndsWith(" (marked up)") ? stem : stem + " (marked up)";
                for (int n = 1; n < 10000 && f == null; n++) { var t = Path.Combine(dir, name + (n == 1 ? "" : " (" + n + ")") + ".png"); if (File.Exists(t)) continue; try { using (var s = new FileStream(t, FileMode.CreateNew, FileAccess.Write)) b.Save(s, ImageFormat.Png); f = t; } catch (IOException) when (File.Exists(t)) { } }
                if (f == null) throw new IOException("no free name");
                lock (saved) saved.Add(f); var clip = !ctx.Test && Clip(b);
                Post("snip.done", Done(b, f, "markup", from == "" ? "markup" : from, clip));
                return (object)new { path = f, clipboard = clip };
            }
        });
    }

    // ---- for checks
    static Bitmap Made(int w, int h) {
        var b = new Bitmap(Math.Max(1, w), Math.Max(1, h), PixelFormat.Format32bppArgb);
        var d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb); var px = new int[b.Width * b.Height];
        for (int y = 0; y < b.Height; y++) for (int x = 0; x < b.Width; x++) px[y * b.Width + x] = unchecked((int)0xFF000000) | ((x & 255) << 16) | ((y & 255) << 8) | (((x >> 8) & 15) << 4 | ((y >> 8) & 15));
        Marshal.Copy(px, 0, d.Scan0, px.Length); b.UnlockBits(d); return b; /* each pixel says where it was: red = x, green = y, blue = the 256s of both */
    }
    static int[] Px(Bitmap b, int x, int y) { var c = b.GetPixel(x, y); return new[] { (int)c.R, c.G, c.B }; }
    static bool Lit(Bitmap b) { for (int i = 0; i < 64; i++) { var c = b.GetPixel(b.Width * (i % 8) / 8 + b.Width / 16, b.Height * (i / 8) / 8 + b.Height / 16); if (c.R + c.G + c.B > 0) return true; } return false; }
    static object Box(Rectangle r) { return new { L = r.Left, T = r.Top, R = r.Right, B = r.Bottom }; }
    static Rectangle Rect(Dictionary<string, object> q, string k) {
        var d = q.ContainsKey(k) ? q[k] as Dictionary<string, object> : null; if (d == null) return Rectangle.Empty;
        if (d.ContainsKey("w")) return new Rectangle((int)Q.L(d, "x"), (int)Q.L(d, "y"), (int)Q.L(d, "w"), (int)Q.L(d, "h"));
        return Rectangle.FromLTRB((int)Q.L(d, "L"), (int)Q.L(d, "T"), (int)Q.L(d, "R"), (int)Q.L(d, "B"));
    }
}

/// One screen, in real pixels.
class SnipMon { public Rectangle Rect, Work; public float Scale = 1; public bool Primary; }
/// One window you could click, in real pixels (its visible frame), top first.
class SnipWin { public Rectangle Rect; public string Title; }

/// The frozen picture of every screen, with where each screen and window was when it was taken.
class Frozen : IDisposable {
    public readonly Bitmap Pic; public readonly Rectangle Virt; public List<SnipMon> Mons = new List<SnipMon>(); public List<SnipWin> Wins = new List<SnipWin>();
    public Frozen(Bitmap pic, Rectangle virt) { Pic = pic; Virt = virt; }

    /// Must run on a thread that sees real pixels (Dpi.Physical). mine: the shell's own windows, never offered as a window to snip.
    public static Frozen Take(HashSet<IntPtr> mine) {
        var v = new Rectangle(GetSystemMetrics(76), GetSystemMetrics(77), GetSystemMetrics(78), GetSystemMetrics(79));
        var pic = new Bitmap(Math.Max(1, v.Width), Math.Max(1, v.Height), PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(pic)) {
            g.Clear(Color.Black); IntPtr screen = GetDC(IntPtr.Zero), dc = g.GetHdc();
            try { BitBlt(dc, 0, 0, v.Width, v.Height, screen, v.X, v.Y, 0x00CC0020 /* SRCCOPY */ | 0x40000000 /* CAPTUREBLT: see-through windows too */); } finally { g.ReleaseHdc(dc); ReleaseDC(IntPtr.Zero, screen); }
        }
        var f = new Frozen(pic, v); f.Mons = Monitors(); f.Wins = Windows(mine); return f;
    }

    /// The part of the picture inside r (screen pixels), or null when r is off every screen.
    public Bitmap Cut(Rectangle r) {
        r.Intersect(Virt); if (r.Width < 1 || r.Height < 1) return null;
        var b = new Bitmap(r.Width, r.Height, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(b)) { g.CompositingMode = CompositingMode.SourceCopy; g.InterpolationMode = InterpolationMode.NearestNeighbor; g.PixelOffsetMode = PixelOffsetMode.Half; g.DrawImage(Pic, new Rectangle(0, 0, r.Width, r.Height), new Rectangle(r.X - Virt.X, r.Y - Virt.Y, r.Width, r.Height), GraphicsUnit.Pixel); }
        return b;
    }
    public void Dispose() { Pic.Dispose(); }

    [StructLayout(LayoutKind.Sequential)] struct MI { public int cb; public N.RECT mon, work; public int flags; }
    delegate bool MonProc(IntPtr m, IntPtr dc, IntPtr r, IntPtr l);
    [DllImport("user32")] static extern int GetSystemMetrics(int i);
    [DllImport("user32")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32")] static extern bool BitBlt(IntPtr dst, int x, int y, int w, int h, IntPtr src, int sx, int sy, int rop);
    [DllImport("user32")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonProc f, IntPtr l);
    [DllImport("user32")] static extern bool GetMonitorInfo(IntPtr m, ref MI i);
    [DllImport("shcore")] static extern int GetDpiForMonitor(IntPtr m, int type, out uint x, out uint y);
    [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out N.RECT r, int size);
    public static List<SnipMon> Monitors() {
        var all = new List<SnipMon>();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (m, dc, r, l) => {
            var i = new MI { cb = Marshal.SizeOf(typeof(MI)) }; GetMonitorInfo(m, ref i); uint dx = 96, dy; try { if (GetDpiForMonitor(m, 0, out dx, out dy) != 0) dx = 96; } catch { dx = 96; }
            all.Add(new SnipMon { Rect = Rectangle.FromLTRB(i.mon.L, i.mon.T, i.mon.R, i.mon.B), Work = Rectangle.FromLTRB(i.work.L, i.work.T, i.work.R, i.work.B), Scale = dx / 96f, Primary = (i.flags & 1) != 0 }); return true;
        }, IntPtr.Zero);
        return all;
    }
    /// Windows you can see, top first: shown, not minimised, not hidden by Windows (cloaked), with a real size.
    static List<SnipWin> Windows(HashSet<IntPtr> mine) {
        var all = new List<SnipWin>();
        N.EnumWindows((h, l) => {
            if (!N.IsWindowVisible(h) || N.IsIconic(h) || N.Cloaked(h) || (mine != null && mine.Contains(h))) return true;
            var ex = N.Ex(h); if ((ex & 0x20 /* WS_EX_TRANSPARENT */) != 0) return true;
            N.RECT r; if (DwmGetWindowAttribute(h, 9 /* extended frame bounds */, out r, 16) != 0) return true;
            var rect = Rectangle.FromLTRB(r.L, r.T, r.R, r.B); if (rect.Width < 24 || rect.Height < 24) return true;
            var c = N.Class(h); if (c == "Progman" || c == "WorkerW" || c == "WorkstationShellSnip") return true;
            all.Add(new SnipWin { Rect = rect, Title = N.Text(h) }); return true;
        }, IntPtr.Zero);
        return all;
    }
}
