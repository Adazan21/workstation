// Windows Settings' Personalisation page, without Settings: the desktop picture for each screen and how it fits, light or dark
// for apps and for Windows, the accent colour, accent on title bars, and see-through (transparency) effects.
//
// Light/dark, transparency and accent live in your part of the registry, where Settings keeps them; after a change every open
// app is told (WM_SETTINGCHANGE "ImmersiveColorSet"), which is how apps hear it from Settings too. The accent is also handed to
// Windows' own colour call (uxtheme's SetUserColorPreference, which Settings uses) in a separate copy of the shell core, so a
// Windows that has changed that call can never take the desktop down.
//
// The desktop picture: with Explorer running, Windows' own wallpaper object (IDesktopWallpaper) does it per screen. Without
// Explorer that object doesn't exist (Explorer provides it), so the shell does Explorer's job: it fits each screen's picture
// into one picture as big as all the screens together, and gives that to Windows spanning them (data\shell\wallpaper.jpg).
// Workstation's own scenes and backgrounds (Settings, Look) are drawn in front of it and are never changed here.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using Microsoft.Win32;

static class WinLook {
    const string PERSONALIZE = @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", DWM = @"Software\Microsoft\Windows\DWM", ACCENT = @"Software\Microsoft\Windows\CurrentVersion\Explorer\Accent", DESKTOP = @"Control Panel\Desktop";
    public static readonly string[] FITS = { "fill", "fit", "stretch", "tile", "center", "span" };
    static string Saved { get { return Path.Combine(Core.Dir, "wallpaper.json"); } }
    static string Made { get { return Path.Combine(Core.Dir, "wallpaper.jpg"); } }

    /// Settings' own accent colours (its 48 swatches, the first row of each column), for the page's palette.
    public static readonly string[] ACCENTS = {
        "#FFB900", "#FF8C00", "#F7630C", "#CA5010", "#DA3B01", "#EF6950", "#D13438", "#FF4343", "#E74856", "#E81123", "#EA005E", "#C30052",
        "#E3008C", "#BF0077", "#C239B3", "#9A0089", "#0078D4", "#0063B1", "#8E8CD8", "#6B69D6", "#8764B8", "#744DA9", "#B146C2", "#881798",
        "#0099BC", "#2D7D9A", "#00B7C3", "#038387", "#00B294", "#018574", "#00CC6A", "#10893E", "#7A7574", "#5D5A58", "#68768A", "#515C6B",
        "#567C73", "#486860", "#498205", "#107C10", "#767676", "#4C4A48", "#69797E", "#4A5459", "#647C64", "#525E54", "#847545", "#7E735F",
    };

    // ---- reading

    public static Dictionary<string, object> State() {
        int apps = Dword(PERSONALIZE, "AppsUseLightTheme", 1), win = Dword(PERSONALIZE, "SystemUsesLightTheme", 1), see = Dword(PERSONALIZE, "EnableTransparency", 1);
        var accent = Dword(DWM, "AccentColor", unchecked((int)0xFFD47800));
        return new Dictionary<string, object> {
            { "appsDark", apps == 0 }, { "windowsDark", win == 0 }, { "transparency", see != 0 },
            { "accent", Hex(Abgr(accent)) }, { "accentAuto", Text(DESKTOP, "AutoColorization") == "1" }, { "accentOnBars", Dword(DWM, "ColorPrevalence", 0) == 1 },
            { "accents", ACCENTS }, { "wallpaper", Wallpaper() },
        };
    }

    public static Dictionary<string, object> Wallpaper() {
        var screens = WinDisplay.Read(); var list = new List<Dictionary<string, object>>(); string how = "windows", fit = null;
        var dw = Desk();
        try {
            if (dw != null) {
                fit = FITS_BY_POS[(int)dw.GetPosition()];
                foreach (var s in screens) { string p = null; try { p = dw.GetWallpaper(s.path); } catch { } list.Add(Screen(s, p)); }
            }
        } catch (Exception x) { Core.Log("wallpaper: Windows' wallpaper object: " + x.Message); dw = null; list.Clear(); }
        finally { if (dw != null) Marshal.ReleaseComObject(dw); }
        if (dw == null) {
            how = "own"; var own = ReadSaved(); fit = own.fit ?? FitFromRegistry();
            var one = Current();
            foreach (var s in screens) { string p; if (!own.screens.TryGetValue(s.path ?? "", out p)) p = one == Made ? null : one; list.Add(Screen(s, p)); }
        }
        return new Dictionary<string, object> { { "how", how }, { "fit", fit ?? "fill" }, { "fits", FITS }, { "screens", list }, { "color", Hex(BackgroundColor()) } };
    }
    static Dictionary<string, object> Screen(WinDisplay.Screen s, string picture) {
        if (string.IsNullOrEmpty(picture)) picture = null;
        return new Dictionary<string, object> { { "id", s.path ?? s.gdi }, { "name", s.name }, { "main", s.main }, { "picture", picture }, { "exists", picture != null && File.Exists(picture) }, { "width", s.width }, { "height", s.height } };
    }
    static readonly string[] FITS_BY_POS = { "center", "tile", "stretch", "fit", "fill", "span" };

    /// Pictures to pick from: the ones you used lately, then Windows' own.
    public static List<Dictionary<string, object>> Pictures() {
        var all = new List<string>();
        try { using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\Wallpapers")) if (k != null) for (int i = 0; i < 5; i++) { var p = k.GetValue("BackgroundHistoryPath" + i) as string; if (!string.IsNullOrEmpty(p)) all.Add(p); } } catch { }
        var cur = Current(); if (!string.IsNullOrEmpty(cur) && cur != Made) all.Insert(0, cur);
        foreach (var dir in new[] { Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), @"Web\Wallpaper"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), @"Web\Screen") })
            try { if (Directory.Exists(dir)) all.AddRange(Directory.GetFiles(dir, "*.*", SearchOption.AllDirectories).Where(Picture).OrderBy(f => f, StringComparer.OrdinalIgnoreCase)); } catch { }
        return all.Where(File.Exists).Distinct(StringComparer.OrdinalIgnoreCase).Take(40).Select(p => new Dictionary<string, object> { { "path", p }, { "name", Path.GetFileNameWithoutExtension(p) }, { "thumb", Thumb(p) } }).ToList();
    }
    public static bool Picture(string f) { var e = Path.GetExtension(f).ToLowerInvariant(); return e == ".jpg" || e == ".jpeg" || e == ".png" || e == ".bmp" || e == ".gif" || e == ".tif" || e == ".tiff"; }

    static readonly Dictionary<string, string> thumbs = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    /// A small copy of a picture (192 × 108) for the page, as a data: address; null if it can't be read.
    public static string Thumb(string path) {
        try {
            var key = path + "|" + File.GetLastWriteTimeUtc(path).Ticks; lock (thumbs) { string t; if (thumbs.TryGetValue(key, out t)) return t; }
            using (var src = Image.FromFile(path)) using (var b = new Bitmap(192, 108)) using (var g = Graphics.FromImage(b)) {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic; var r = Cover(src.Width, src.Height, 192, 108); g.DrawImage(src, r);
                using (var m = new MemoryStream()) { b.Save(m, ImageFormat.Jpeg); var t = "data:image/jpeg;base64," + Convert.ToBase64String(m.ToArray()); lock (thumbs) thumbs[key] = t; return t; }
            }
        } catch { return null; }
    }
    static Rectangle Cover(int w, int h, int W, int H) { var k = Math.Max((double)W / w, (double)H / h); int a = (int)Math.Ceiling(w * k), b = (int)Math.Ceiling(h * k); return new Rectangle((W - a) / 2, (H - b) / 2, a, b); }

    // ---- changing (never called in test mode: WinSettings answers dry there)

    /// Checks a change and says what it would do, in the same words the answer uses.
    public static Dictionary<string, object> Plan(Dictionary<string, object> q) {
        var would = new Dictionary<string, object>();
        foreach (var k in new[] { "appsDark", "windowsDark", "transparency", "accentOnBars", "accentAuto" }) if (q.ContainsKey(k)) { if (!(q[k] is bool)) throw new InvalidOperationException(k + " is true or false."); would[k] = q[k]; }
        if (q.ContainsKey("accent")) { var c = Convert.ToString(q["accent"]); if (!System.Text.RegularExpressions.Regex.IsMatch(c ?? "", "^#[0-9a-fA-F]{6}$")) throw new InvalidOperationException("accent is a colour like #0078D4."); would["accent"] = c.ToUpperInvariant(); }
        if (q.ContainsKey("fit")) { var f = Convert.ToString(q["fit"]); if (!FITS.Contains(f)) throw new InvalidOperationException("fit is one of: " + string.Join(", ", FITS) + "."); would["fit"] = f; }
        if (q.ContainsKey("picture")) {
            var p = Convert.ToString(q["picture"]);
            if (string.IsNullOrEmpty(p) || !File.Exists(p)) throw new InvalidOperationException("That picture isn't there any more.");
            if (!Picture(p)) throw new InvalidOperationException("Windows can use a JPG, PNG, BMP, GIF or TIFF picture.");
            would["picture"] = p; would["screen"] = q.ContainsKey("screen") && q["screen"] != null ? Convert.ToString(q["screen"]) : "all";
            if ((string)would["screen"] != "all" && !WinDisplay.Read().Any(s => s.path == (string)would["screen"] || s.gdi == (string)would["screen"])) throw new InvalidOperationException("There is no such screen.");
        }
        if (would.Count == 0) throw new InvalidOperationException("Say what to change: picture, fit, appsDark, windowsDark, accent, accentAuto, accentOnBars or transparency.");
        return would;
    }

    public static void Apply(Dictionary<string, object> would) {
        bool colours = false;
        if (would.ContainsKey("appsDark")) { SetDword(PERSONALIZE, "AppsUseLightTheme", (bool)would["appsDark"] ? 0 : 1); colours = true; }
        if (would.ContainsKey("windowsDark")) { SetDword(PERSONALIZE, "SystemUsesLightTheme", (bool)would["windowsDark"] ? 0 : 1); colours = true; }
        if (would.ContainsKey("transparency")) { SetDword(PERSONALIZE, "EnableTransparency", (bool)would["transparency"] ? 1 : 0); colours = true; }
        if (would.ContainsKey("accentOnBars")) { SetDword(DWM, "ColorPrevalence", (bool)would["accentOnBars"] ? 1 : 0); colours = true; }
        if (would.ContainsKey("accentAuto")) { using (var k = Registry.CurrentUser.CreateSubKey(DESKTOP)) k.SetValue("AutoColorization", (bool)would["accentAuto"] ? "1" : "0", RegistryValueKind.String); colours = true; }
        if (would.ContainsKey("accent")) { Accent((string)would["accent"]); colours = true; }
        if (would.ContainsKey("picture") || would.ContainsKey("fit")) SetWallpaper(would.ContainsKey("picture") ? (string)would["picture"] : null, would.ContainsKey("screen") ? (string)would["screen"] : "all", would.ContainsKey("fit") ? (string)would["fit"] : null);
        if (colours) Tell("ImmersiveColorSet");
    }

    /// The accent: Settings' registry values (the colour and its 8 shades), then Windows' own colour call in a separate copy of the core.
    static void Accent(string hex) {
        var c = ColorTranslator.FromHtml(hex); var shades = Shades(c);
        var palette = new byte[32]; for (int i = 0; i < 8; i++) { palette[i * 4] = shades[i].R; palette[i * 4 + 1] = shades[i].G; palette[i * 4 + 2] = shades[i].B; palette[i * 4 + 3] = 0; }
        using (var k = Registry.CurrentUser.CreateSubKey(ACCENT)) { k.SetValue("AccentPalette", palette, RegistryValueKind.Binary); k.SetValue("AccentColorMenu", ToAbgr(c), RegistryValueKind.DWord); k.SetValue("StartColorMenu", ToAbgr(shades[4]), RegistryValueKind.DWord); }
        using (var k = Registry.CurrentUser.CreateSubKey(DWM)) { k.SetValue("AccentColor", ToAbgr(c), RegistryValueKind.DWord); var argb = unchecked((int)(0xC4000000u | (uint)(c.R << 16 | c.G << 8 | c.B))); k.SetValue("ColorizationColor", argb, RegistryValueKind.DWord); k.SetValue("ColorizationAfterglow", argb, RegistryValueKind.DWord); }
        using (var k = Registry.CurrentUser.CreateSubKey(DESKTOP)) k.SetValue("AutoColorization", "0", RegistryValueKind.String);
        try {
            using (var p = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(Core.Exe, "--accent " + hex.TrimStart('#')) { UseShellExecute = false, CreateNoWindow = true })) if (!p.WaitForExit(8000)) { try { p.Kill(); } catch { } }
        } catch (Exception x) { Core.Log("accent: Windows' colour call: " + x.Message); }
    }

    /// --accent RRGGBB: the separate copy. Tells Windows' colour system the new accent the way Settings does, then quits.
    public static int AccentHelper(string hex) {
        try {
            var c = ColorTranslator.FromHtml("#" + hex); var pref = new COLOR_PREF();
            if (GetUserColorPreference(ref pref, false) != 0) return 2;
            pref.accent = (uint)(c.R | c.G << 8 | c.B << 16) | 0xFF000000u;
            var f = GetProcAddress(LoadLibrary("uxtheme.dll"), (IntPtr)122); if (f == IntPtr.Zero) return 3;
            var set = (SetPref)Marshal.GetDelegateForFunctionPointer(f, typeof(SetPref));
            return set(ref pref, true) == 0 ? 0 : 4;
        } catch (Exception x) { Core.Log("accent helper: " + x.Message); return 1; }
    }

    /// Light to dark, as Settings stores them: three lighter, the colour, three darker, and a deep one.
    public static Color[] Shades(Color c) {
        double h, s, l; Hsl(c, out h, out s, out l);
        var steps = new[] { .30, .20, .10, 0, -.10, -.20, -.30, -.42 };
        return steps.Select(d => FromHsl(h, s, Math.Max(0, Math.Min(1, l + d)))).ToArray();
    }

    static void SetWallpaper(string picture, string screen, string fit) {
        var dw = Desk();
        if (dw != null) {
            try {
                if (fit != null) dw.SetPosition((uint)Array.IndexOf(FITS_BY_POS, fit));
                if (picture != null) dw.SetWallpaper(screen == "all" ? null : screen, picture);
                return;
            } finally { Marshal.ReleaseComObject(dw); }
        }
        /* no Explorer: the shell fits the pictures itself */
        var own = ReadSaved(); var screens = WinDisplay.Read();
        if (fit != null) own.fit = fit; own.fit = own.fit ?? FitFromRegistry();
        var before = Current();
        if (picture != null) {
            if (screen == "all") { own.screens.Clear(); foreach (var s in screens) own.screens[s.path ?? s.gdi] = picture; }
            else { foreach (var s in screens) if (!own.screens.ContainsKey(s.path ?? s.gdi)) own.screens[s.path ?? s.gdi] = before != Made && File.Exists(before ?? "") ? before : picture; own.screens[screen] = picture; }
        }
        WriteSaved(own);
        var pics = screens.Select(s => { string p; own.screens.TryGetValue(s.path ?? s.gdi, out p); return p; }).ToList();
        if (own.fit == "span" || pics.Distinct(StringComparer.OrdinalIgnoreCase).Count() <= 1) {
            /* one picture for every screen: Windows draws it on each by itself */
            var one = pics.FirstOrDefault(p => p != null) ?? before; Style(own.fit); Spi(one); return;
        }
        Compose(screens, pics, own.fit); Style("span"); Spi(Made);
    }

    /// One picture as big as all the screens together, each screen's own picture fitted into its place.
    static void Compose(List<WinDisplay.Screen> screens, List<string> pics, string fit) {
        int L = screens.Min(s => s.x), T = screens.Min(s => s.y), R = screens.Max(s => s.x + s.width), B = screens.Max(s => s.y + s.height);
        using (var all = new Bitmap(R - L, B - T)) using (var g = Graphics.FromImage(all)) {
            g.Clear(ColorTranslator.FromHtml(Hex(BackgroundColor()))); g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            for (int i = 0; i < screens.Count; i++) {
                var s = screens[i]; if (pics[i] == null || !File.Exists(pics[i])) continue;
                var box = new Rectangle(s.x - L, s.y - T, s.width, s.height);
                using (var p = Image.FromFile(pics[i])) {
                    g.SetClip(box);
                    if (fit == "tile") { using (var tb = new TextureBrush(p)) { tb.TranslateTransform(box.X, box.Y); g.FillRectangle(tb, box); } }
                    else g.DrawImage(p, Place(p.Width, p.Height, box, fit));
                    g.ResetClip();
                }
            }
            Directory.CreateDirectory(Core.Dir);
            var jpg = ImageCodecInfo.GetImageEncoders().First(e => e.FormatID == ImageFormat.Jpeg.Guid); var ps = new EncoderParameters(1); ps.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 95L);
            all.Save(Made, jpg, ps);
        }
    }
    public static Rectangle Place(int w, int h, Rectangle box, string fit) {
        if (fit == "stretch") return box;
        if (fit == "center") return new Rectangle(box.X + (box.Width - w) / 2, box.Y + (box.Height - h) / 2, w, h);
        var k = fit == "fit" ? Math.Min((double)box.Width / w, (double)box.Height / h) : Math.Max((double)box.Width / w, (double)box.Height / h);
        int a = (int)Math.Round(w * k), b = (int)Math.Round(h * k); return new Rectangle(box.X + (box.Width - a) / 2, box.Y + (box.Height - b) / 2, a, b);
    }

    class Own { public string fit; public Dictionary<string, string> screens = new Dictionary<string, string>(); }
    static Own ReadSaved() { try { return Core.Json.Deserialize<Own>(File.ReadAllText(Saved)) ?? new Own(); } catch { return new Own(); } }
    static void WriteSaved(Own o) { Directory.CreateDirectory(Core.Dir); File.WriteAllText(Saved, Core.Json.Serialize(o)); }

    static void Style(string fit) {
        string style = fit == "tile" ? "0" : fit == "center" ? "0" : fit == "stretch" ? "2" : fit == "fit" ? "6" : fit == "span" ? "22" : "10";
        using (var k = Registry.CurrentUser.CreateSubKey(DESKTOP)) { k.SetValue("WallpaperStyle", style, RegistryValueKind.String); k.SetValue("TileWallpaper", fit == "tile" ? "1" : "0", RegistryValueKind.String); }
    }
    static string FitFromRegistry() { var s = Text(DESKTOP, "WallpaperStyle"); var t = Text(DESKTOP, "TileWallpaper"); return t == "1" ? "tile" : s == "2" ? "stretch" : s == "6" ? "fit" : s == "22" ? "span" : s == "0" ? "center" : "fill"; }
    static void Spi(string path) { if (!SystemParametersInfo(0x14 /* SPI_SETDESKWALLPAPER */, 0, path ?? "", 3 /* UPDATEINIFILE | SENDCHANGE */)) throw new InvalidOperationException("Windows would not use that picture."); }
    public static string Current() { var b = new System.Text.StringBuilder(520); return SystemParametersInfo(0x73 /* SPI_GETDESKWALLPAPER */, 520, b, 0) ? b.ToString() : null; }
    static int BackgroundColor() { var s = Text(@"Control Panel\Colors", "Background") ?? "0 0 0"; var p = s.Split(' ').Select(x => { int v; int.TryParse(x, out v); return v; }).ToArray(); return p.Length == 3 ? p[0] | p[1] << 8 | p[2] << 16 : 0; }

    static IDesktopWallpaper Desk() {
        try { var t = Type.GetTypeFromCLSID(new Guid("C2CF3110-460E-4fc1-B9D0-8A1C0C9CC4BD")); return (IDesktopWallpaper)Activator.CreateInstance(t); } catch { return null; } /* no Explorer: it isn't there */
    }

    /// Tells every open window that a setting changed, the way Settings does, never waiting more than a moment for any one.
    public static void Tell(string what) { IntPtr r; SendMessageTimeout((IntPtr)0xFFFF, 0x1A /* WM_SETTINGCHANGE */, IntPtr.Zero, what, 2 /* ABORTIFHUNG */, 2000, out r); }

    // ---- small helpers
    static int Dword(string key, string name, int otherwise) { try { using (var k = Registry.CurrentUser.OpenSubKey(key)) { var v = k == null ? null : k.GetValue(name); return v is int ? (int)v : otherwise; } } catch { return otherwise; } }
    static string Text(string key, string name) { try { using (var k = Registry.CurrentUser.OpenSubKey(key)) return k == null ? null : Convert.ToString(k.GetValue(name)); } catch { return null; } }
    static void SetDword(string key, string name, int v) { using (var k = Registry.CurrentUser.CreateSubKey(key)) k.SetValue(name, v, RegistryValueKind.DWord); }
    /// Windows keeps colours as 0xAABBGGRR; the page wants #RRGGBB.
    static int Abgr(int v) { return (v & 0xFF) << 16 | (v & 0xFF00) | (v >> 16 & 0xFF); }
    static int ToAbgr(Color c) { return unchecked((int)(0xFF000000u | (uint)(c.B << 16 | c.G << 8 | c.R))); }
    public static string Hex(int rgb) { return "#" + (rgb & 0xFFFFFF).ToString("X6"); }
    static void Hsl(Color c, out double h, out double s, out double l) { h = c.GetHue() / 360.0; s = c.GetSaturation(); l = c.GetBrightness(); }
    static Color FromHsl(double h, double s, double l) {
        Func<double, double, double, double> f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6.0 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3.0 ? p + (q - p) * (2 / 3.0 - t) * 6 : p; };
        if (s == 0) { var g = (int)Math.Round(l * 255); return Color.FromArgb(g, g, g); }
        var q2 = l < .5 ? l * (1 + s) : l + s - l * s; var p2 = 2 * l - q2;
        return Color.FromArgb((int)Math.Round(f(p2, q2, h + 1 / 3.0) * 255), (int)Math.Round(f(p2, q2, h) * 255), (int)Math.Round(f(p2, q2, h - 1 / 3.0) * 255));
    }

    [StructLayout(LayoutKind.Sequential)] struct COLOR_PREF { public uint start, accent; }
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int SetPref(ref COLOR_PREF p, bool commit);
    [DllImport("uxtheme", EntryPoint = "GetUserColorPreference")] static extern int GetUserColorPreference(ref COLOR_PREF p, bool reload);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern IntPtr LoadLibrary(string n);
    [DllImport("kernel32")] static extern IntPtr GetProcAddress(IntPtr m, IntPtr ordinal);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool SystemParametersInfo(uint a, uint b, string s, uint f);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool SystemParametersInfo(uint a, uint b, System.Text.StringBuilder s, uint f);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, string l, uint flags, uint ms, out IntPtr r);

    [ComImport, Guid("B92B56A9-8B55-4E14-9A89-0199BBB6F93B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDesktopWallpaper {
        void SetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitor, [MarshalAs(UnmanagedType.LPWStr)] string wallpaper);
        [return: MarshalAs(UnmanagedType.LPWStr)] string GetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitor);
        [return: MarshalAs(UnmanagedType.LPWStr)] string GetMonitorDevicePathAt(uint i);
        uint GetMonitorDevicePathCount();
        N.RECT GetMonitorRECT([MarshalAs(UnmanagedType.LPWStr)] string monitor);
        void SetBackgroundColor(uint color);
        uint GetBackgroundColor();
        void SetPosition(uint position);
        uint GetPosition();
    }
}
