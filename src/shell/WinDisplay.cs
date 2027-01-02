// Windows Settings' Display page, without Settings (WinSettings.cs answers the requests): every screen with its size (resolution),
// how often it redraws (refresh rate), its scale, which way up it is, where it stands beside the others, which one is the main
// screen, HDR, and how the screens are used together (extend, duplicate, only one).
//
// How it is read: QueryDisplayConfig (Windows' list of what each graphics output shows) for names, scale and HDR, and
// EnumDisplaySettings for sizes and refresh rates. How it is changed: ChangeDisplaySettingsEx, the same call Windows' own
// Display page has used for years, all screens at once; scale and HDR through DisplayConfigSetDeviceInfo, the call Settings
// itself makes (scale's is not written down by Microsoft: the values are the ones tools like SetDPI use, relative to the
// screen's recommended scale). A copy of everything is taken first, so "keep these changes?" can put it all back exactly.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;

static class WinDisplay {
    /// Windows' scale steps, in the order its scale values count them.
    public static readonly int[] SCALES = { 100, 125, 150, 175, 200, 225, 250, 300, 350, 400, 450, 500 };

    public class Screen {
        public string id, gdi, name, path; public bool main, builtin, active;
        public int x, y, width, height, hz, orientation, bits;
        public int scale, recommendedScale; public List<int> scales = new List<int>();
        public int nativeWidth, nativeHeight;
        public bool hdrSupported, hdrOn;
        public List<int[]> modes = new List<int[]>(); /* {width, height, hz} */
        public LUID srcAdapter, tgtAdapter; public uint srcId, tgtId;
    }

    /// Every screen that is showing something now (a screen switched off by "only one screen" is not listed).
    public static List<Screen> Read() { return Phys(ReadNow); }

    static List<Screen> ReadNow() {
        var list = new List<Screen>();
        PATH[] paths; MODE[] modes;
        if (!Query(QDC_ONLY_ACTIVE_PATHS, out paths, out modes)) paths = new PATH[0];
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in paths) {
            var src = new SOURCE_NAME { header = Head(1, Marshal.SizeOf(typeof(SOURCE_NAME)), p.sourceInfo.adapterId, p.sourceInfo.id) };
            if (DisplayConfigGetDeviceInfo(ref src) != 0 || string.IsNullOrEmpty(src.viewGdiDeviceName)) continue;
            if (!seen.Add(src.viewGdiDeviceName)) continue; /* duplicated screens share one picture: one line, named by the first */
            var tgt = new TARGET_NAME { header = Head(2, Marshal.SizeOf(typeof(TARGET_NAME)), p.targetInfo.adapterId, p.targetInfo.id) };
            var named = DisplayConfigGetDeviceInfo(ref tgt) == 0;
            var s = new Screen { gdi = src.viewGdiDeviceName, active = true, srcAdapter = p.sourceInfo.adapterId, srcId = p.sourceInfo.id, tgtAdapter = p.targetInfo.adapterId, tgtId = p.targetInfo.id };
            s.path = named ? tgt.monitorDevicePath : "";
            s.builtin = named && (tgt.outputTechnology == 0x80000000 /* INTERNAL */ || tgt.outputTechnology == 11 /* DISPLAYPORT_EMBEDDED */ || tgt.outputTechnology == 13 /* UDI_EMBEDDED */);
            s.name = named && !string.IsNullOrWhiteSpace(tgt.monitorFriendlyDeviceName) ? tgt.monitorFriendlyDeviceName : s.builtin ? "Built-in screen" : "Monitor";
            s.id = Id(s);
            Fill(s);
            ReadScale(s); ReadHdr(s); ReadNative(s);
            list.Add(s);
        }
        if (list.Count == 0) { /* QueryDisplayConfig said nothing (a remote session): the older list still knows the screens */
            var d = new DISPLAY_DEVICE { cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE)) };
            for (uint i = 0; EnumDisplayDevices(null, i, ref d, 0); i++, d.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE))) {
                if ((d.StateFlags & 1 /* ATTACHED_TO_DESKTOP */) == 0) continue;
                var s = new Screen { gdi = d.DeviceName, name = string.IsNullOrWhiteSpace(d.DeviceString) ? "Monitor" : d.DeviceString, active = true, path = "" };
                s.id = Id(s); Fill(s); s.scale = s.recommendedScale = 100; s.scales.Add(100); list.Add(s);
            }
        }
        /* the main screen first, then left to right, as Settings numbers them */
        return list.OrderByDescending(s => s.main).ThenBy(s => s.x).ThenBy(s => s.y).ToList();
    }

    /// A screen's id stays the same while it is plugged into the same output: the GDI name (\\.\DISPLAY1) plus its monitor.
    static string Id(Screen s) { return s.gdi + "|" + (s.path ?? ""); }

    static void Fill(Screen s) {
        var dm = Mode(); if (EnumDisplaySettingsEx(s.gdi, ENUM_CURRENT_SETTINGS, ref dm, 0)) {
            s.width = (int)dm.dmPelsWidth; s.height = (int)dm.dmPelsHeight; s.hz = (int)dm.dmDisplayFrequency; s.x = dm.dmPositionX; s.y = dm.dmPositionY;
            s.orientation = (int)dm.dmDisplayOrientation * 90; s.bits = (int)dm.dmBitsPerPel;
        }
        s.main = s.x == 0 && s.y == 0;
        var all = new HashSet<string>();
        for (int i = 0; ; i++) {
            var m = Mode(); if (!EnumDisplaySettingsEx(s.gdi, i, ref m, 0)) break;
            if (m.dmBitsPerPel != 32 && s.bits == 32) continue; /* only the colour depth in use: older 16-bit modes would double the list */
            if (m.dmDisplayFixedOutput != 0 && m.dmDisplayFixedOutput != DMDFO_DEFAULT) continue;
            int w = (int)m.dmPelsWidth, h = (int)m.dmPelsHeight;
            if (s.orientation % 180 != 0 && w > h) { var t = w; w = h; h = t; } /* a turned screen lists its sizes the way it now stands */
            if (all.Add(w + "x" + h + "@" + m.dmDisplayFrequency)) s.modes.Add(new[] { w, h, (int)m.dmDisplayFrequency });
        }
        s.modes = s.modes.OrderByDescending(m => m[0]).ThenByDescending(m => m[1]).ThenByDescending(m => m[2]).ToList(); /* widest first, as Settings lists them */
    }

    static void ReadScale(Screen s) {
        var g = new DPI_GET { header = Head(-3, Marshal.SizeOf(typeof(DPI_GET)), s.srcAdapter, s.srcId) };
        if (DisplayConfigGetDeviceInfo(ref g) != 0) { s.scale = s.recommendedScale = 100; s.scales.Add(100); return; }
        int rec = Math.Abs(g.minScaleRel), cur = Clamp(rec + g.curScaleRel), lo = Clamp(rec + g.minScaleRel), hi = Clamp(rec + g.maxScaleRel);
        s.recommendedScale = SCALES[Clamp(rec)]; s.scale = SCALES[cur];
        for (int i = lo; i <= hi; i++) s.scales.Add(SCALES[i]);
    }
    static int Clamp(int i) { return Math.Max(0, Math.Min(SCALES.Length - 1, i)); }

    static void ReadHdr(Screen s) {
        var c = new COLOR_INFO { header = Head(9, Marshal.SizeOf(typeof(COLOR_INFO)), s.tgtAdapter, s.tgtId) };
        if (DisplayConfigGetDeviceInfo(ref c) != 0) return;
        s.hdrSupported = (c.value & 1) != 0 && (c.value & 8) == 0; s.hdrOn = (c.value & 2) != 0;
    }

    static void ReadNative(Screen s) {
        var p = new PREFERRED { header = Head(3, Marshal.SizeOf(typeof(PREFERRED)), s.tgtAdapter, s.tgtId) };
        if (DisplayConfigGetDeviceInfo(ref p) == 0 && p.width > 0) { s.nativeWidth = (int)p.width; s.nativeHeight = (int)p.height; if (s.orientation % 180 != 0) { s.nativeWidth = (int)p.height; s.nativeHeight = (int)p.width; } }
        else if (s.modes.Count > 0) { s.nativeWidth = s.modes[0][0]; s.nativeHeight = s.modes[0][1]; }
    }

    /// What the page gets for one screen.
    public static Dictionary<string, object> Public(Screen s, int number) {
        var sizes = s.modes.GroupBy(m => m[0] + "x" + m[1]).Select(g => new Dictionary<string, object> { { "width", g.First()[0] }, { "height", g.First()[1] }, { "hz", g.Select(m => m[2]).Distinct().OrderByDescending(h => h).ToList() }, { "native", g.First()[0] == s.nativeWidth && g.First()[1] == s.nativeHeight } }).ToList();
        return new Dictionary<string, object> {
            { "id", s.id }, { "number", number }, { "name", s.name }, { "main", s.main }, { "builtin", s.builtin }, { "device", s.gdi },
            { "x", s.x }, { "y", s.y }, { "width", s.width }, { "height", s.height }, { "hz", s.hz }, { "orientation", s.orientation },
            { "scale", s.scale }, { "recommendedScale", s.recommendedScale }, { "scales", s.scales }, { "nativeWidth", s.nativeWidth }, { "nativeHeight", s.nativeHeight },
            { "hdr", new Dictionary<string, object> { { "supported", s.hdrSupported }, { "on", s.hdrOn } } }, { "sizes", sizes },
        };
    }

    /// How the screens are used together now: extend, duplicate, or only one ("internal"/"external" as Windows calls them).
    public static string Topology() {
        return Phys(() => {
            PATH[] p; MODE[] m; uint topo;
            int n = 0, c = 0; if (GetDisplayConfigBufferSizes(QDC_DATABASE_CURRENT, out n, out c) != 0) return "unknown";
            p = new PATH[n]; m = new MODE[c];
            if (QueryDisplayConfigTopo(QDC_DATABASE_CURRENT, ref n, p, ref c, m, out topo) != 0) return "unknown";
            return topo == 1 ? "internal" : topo == 2 ? "clone" : topo == 4 ? "extend" : topo == 8 ? "external" : "unknown";
        });
    }

    /// A change asked for. Each field is optional; checked against the screen's real list before anything changes.
    public class Change { public string screen; public int? width, height, hz, orientation, scale, x, y; public bool? main, hdr; public string place, beside, topology; }

    /// Checks a change and says in plain words what it would do. Throws (plain words) when it can't be done. needsKeep: the change
    /// can leave a screen black or unreadable, so the page must ask "keep these changes?" (size, refresh rate, turning, main, place).
    public static Dictionary<string, object> Plan(Change c, List<Screen> all, out bool needsKeep) {
        needsKeep = false; var would = new Dictionary<string, object>();
        if (c.topology != null) {
            if (!new[] { "extend", "clone", "internal", "external" }.Contains(c.topology)) throw new InvalidOperationException("How the screens are used is one of: extend, clone (duplicate), internal (only the main one) or external (only the second one).");
            would["topology"] = c.topology; needsKeep = true; return would;
        }
        var s = all.FirstOrDefault(x => x.id == c.screen || x.gdi == c.screen); if (s == null) throw new InvalidOperationException("There is no such screen (it may have been unplugged).");
        would["screen"] = s.id;
        if (c.width.HasValue || c.height.HasValue || c.hz.HasValue) {
            int w = c.width ?? s.width, h = c.height ?? s.height;
            var fits = s.modes.Where(m => m[0] == w && m[1] == h).ToList();
            if (fits.Count == 0) throw new InvalidOperationException("This screen can't show " + w + " × " + h + ".");
            int hz = c.hz ?? (fits.Any(m => m[2] == s.hz) ? s.hz : fits.Max(m => m[2]));
            if (!fits.Any(m => m[2] == hz)) throw new InvalidOperationException("At " + w + " × " + h + " this screen can't redraw " + hz + " times a second.");
            if (w != s.width || h != s.height) { would["width"] = w; would["height"] = h; needsKeep = true; }
            if (hz != s.hz) { would["hz"] = hz; needsKeep = true; }
        }
        if (c.orientation.HasValue) {
            if (c.orientation.Value % 90 != 0 || c.orientation.Value < 0 || c.orientation.Value > 270) throw new InvalidOperationException("Which way up is 0, 90, 180 or 270.");
            if (c.orientation.Value != s.orientation) { would["orientation"] = c.orientation.Value; needsKeep = true; }
        }
        if (c.scale.HasValue) {
            if (!s.scales.Contains(c.scale.Value)) throw new InvalidOperationException("This screen's scale can be " + string.Join(", ", s.scales.Select(x => x + "%")) + ".");
            if (c.scale.Value != s.scale) would["scale"] = c.scale.Value;
        }
        if (c.hdr.HasValue) {
            if (!s.hdrSupported) throw new InvalidOperationException("This screen doesn't do HDR.");
            if (c.hdr.Value != s.hdrOn) would["hdr"] = c.hdr.Value;
        }
        if (c.main == true && !s.main) { if (all.Count < 2) throw new InvalidOperationException("There is only one screen."); would["main"] = true; needsKeep = true; }
        if (c.place != null) {
            var o = all.FirstOrDefault(x => x.id == c.beside || x.gdi == c.beside); if (o == null || o == s) throw new InvalidOperationException("Say which other screen to put it beside.");
            int[] at = Beside(s, o, c.place); would["x"] = at[0]; would["y"] = at[1]; would["place"] = c.place; would["beside"] = o.id; needsKeep = true;
        } else if (c.x.HasValue || c.y.HasValue) { would["x"] = c.x ?? s.x; would["y"] = c.y ?? s.y; needsKeep = true; }
        if (would.Count == 1) would["nothing"] = true; /* already like that */
        return would;
    }

    /// Where a screen goes to stand left of, right of, above or below another, lined up along their top or left edges.
    public static int[] Beside(Screen s, Screen o, string place) {
        int w = s.width, h = s.height;
        switch (place) {
            case "left": return new[] { o.x - w, o.y };
            case "right": return new[] { o.x + o.width, o.y };
            case "above": return new[] { o.x, o.y - h };
            case "below": return new[] { o.x, o.y + o.height };
        }
        throw new InvalidOperationException("place is left, right, above or below.");
    }

    /// Everything as it is now, to put back exactly: Windows' own picture of the paths and modes, and every screen's settings.
    public class Saved { public PATH[] paths; public MODE[] modes; public List<Screen> screens; public Dictionary<string, int> scales = new Dictionary<string, int>(); }
    public static Saved Save() {
        return Phys(() => {
            var s = new Saved { screens = ReadNow() };
            if (!Query(QDC_ALL_PATHS, out s.paths, out s.modes)) { s.paths = null; s.modes = null; }
            foreach (var x in s.screens) s.scales[x.id] = x.scale;
            return s;
        });
    }

    /// Does the change (never in test mode: WinSettings.cs answers dry there). Throws in plain words if Windows says no.
    public static void Apply(Dictionary<string, object> would, List<Screen> all) {
        Phys<object>(() => {
            if (would.ContainsKey("topology")) {
                var t = (string)would["topology"]; uint f = t == "extend" ? SDC_TOPOLOGY_EXTEND : t == "clone" ? SDC_TOPOLOGY_CLONE : t == "internal" ? SDC_TOPOLOGY_INTERNAL : SDC_TOPOLOGY_EXTERNAL;
                var r = SetDisplayConfig(0, null, 0, null, SDC_APPLY | f); if (r != 0) throw new InvalidOperationException("Windows would not use the screens that way (" + r + ").");
                return null;
            }
            var s = all.First(x => x.id == (string)would["screen"]);
            if (would.ContainsKey("scale")) SetScale(s, (int)would["scale"]);
            if (would.ContainsKey("hdr")) { var h = new COLOR_SET { header = Head(10, Marshal.SizeOf(typeof(COLOR_SET)), s.tgtAdapter, s.tgtId), value = (bool)would["hdr"] ? 1u : 0u }; var r = DisplayConfigSetDeviceInfo(ref h); if (r != 0) throw new InvalidOperationException("Windows would not switch HDR (" + r + ")."); }
            bool modes = would.ContainsKey("width") || would.ContainsKey("hz") || would.ContainsKey("orientation") || would.ContainsKey("x") || would.ContainsKey("main");
            if (!modes) return null;
            /* every screen is written (positions move when the main one changes), then all applied together */
            int dx = 0, dy = 0; if (would.ContainsKey("main")) { dx = -s.x; dy = -s.y; }
            foreach (var x in all) {
                var dm = Mode(); if (!EnumDisplaySettingsEx(x.gdi, ENUM_CURRENT_SETTINGS, ref dm, 0)) continue;
                dm.dmFields = DM_POSITION; uint flags = CDS_UPDATEREGISTRY | CDS_NORESET;
                dm.dmPositionX = x.x + dx; dm.dmPositionY = x.y + dy;
                if (x == s) {
                    if (would.ContainsKey("x")) { dm.dmPositionX = (int)would["x"] + dx; dm.dmPositionY = (int)would["y"] + dy; }
                    int w = would.ContainsKey("width") ? (int)would["width"] : x.width, h = would.ContainsKey("height") ? (int)would["height"] : x.height, o = would.ContainsKey("orientation") ? (int)would["orientation"] : x.orientation;
                    if ((o % 180 != 0) != (x.orientation % 180 != 0)) { var t = w; w = h; h = t; } /* sizes are listed as the screen stands now; turning it a quarter, Windows wants them the other way round */
                    dm.dmPelsWidth = (uint)w; dm.dmPelsHeight = (uint)h; dm.dmDisplayOrientation = (uint)(o / 90); dm.dmFields |= DM_PELSWIDTH | DM_PELSHEIGHT | DM_DISPLAYORIENTATION;
                    if (would.ContainsKey("hz")) { dm.dmDisplayFrequency = (uint)(int)would["hz"]; dm.dmFields |= DM_DISPLAYFREQUENCY; }
                    if (would.ContainsKey("main")) { dm.dmPositionX = 0; dm.dmPositionY = 0; flags |= CDS_SET_PRIMARY; }
                }
                var r = ChangeDisplaySettingsEx(x.gdi, ref dm, IntPtr.Zero, flags, IntPtr.Zero);
                if (r != 0) { ChangeDisplaySettingsEx(null, IntPtr.Zero, IntPtr.Zero, 0, IntPtr.Zero); throw new InvalidOperationException(Why(r)); }
            }
            var a = ChangeDisplaySettingsEx(null, IntPtr.Zero, IntPtr.Zero, 0, IntPtr.Zero); if (a != 0) throw new InvalidOperationException(Why(a));
            return null;
        });
    }

    /// Asks the graphics driver whether it could do a size or refresh rate, without changing anything (CDS_TEST).
    public static bool Testable(Dictionary<string, object> would, List<Screen> all, out string why) {
        why = null; if (!would.ContainsKey("width") && !would.ContainsKey("hz") && !would.ContainsKey("orientation")) return true;
        var s = all.First(x => x.id == (string)would["screen"]); string w2 = null;
        var ok = Phys(() => {
            var dm = Mode(); if (!EnumDisplaySettingsEx(s.gdi, ENUM_CURRENT_SETTINGS, ref dm, 0)) return true;
            int w = would.ContainsKey("width") ? (int)would["width"] : s.width, h = would.ContainsKey("height") ? (int)would["height"] : s.height, o = would.ContainsKey("orientation") ? (int)would["orientation"] : s.orientation;
            if ((o % 180 != 0) != (s.orientation % 180 != 0)) { var t = w; w = h; h = t; }
            dm.dmPelsWidth = (uint)w; dm.dmPelsHeight = (uint)h; dm.dmDisplayOrientation = (uint)(o / 90); dm.dmFields = DM_PELSWIDTH | DM_PELSHEIGHT | DM_DISPLAYORIENTATION;
            if (would.ContainsKey("hz")) { dm.dmDisplayFrequency = (uint)(int)would["hz"]; dm.dmFields |= DM_DISPLAYFREQUENCY; }
            var r = ChangeDisplaySettingsEx(s.gdi, ref dm, IntPtr.Zero, CDS_TEST, IntPtr.Zero); if (r != 0) w2 = Why(r); return r == 0;
        });
        why = w2; return ok;
    }

    /// Puts everything back as it was saved: Windows' own picture first (exact), each screen's settings if that fails, then scales.
    public static void Restore(Saved was) {
        Phys<object>(() => {
            bool done = false;
            if (was.paths != null) {
                var r = SetDisplayConfig((uint)was.paths.Length, was.paths, (uint)was.modes.Length, was.modes, SDC_APPLY | SDC_USE_SUPPLIED_DISPLAY_CONFIG | SDC_SAVE_TO_DATABASE | SDC_ALLOW_CHANGES);
                done = r == 0; if (!done) Core.Log("display: putting back with SetDisplayConfig failed (" + r + "), trying each screen");
            }
            if (!done) {
                foreach (var x in was.screens) {
                    var dm = Mode(); if (!EnumDisplaySettingsEx(x.gdi, ENUM_CURRENT_SETTINGS, ref dm, 0)) continue;
                    int w = x.width, h = x.height;
                    dm.dmPelsWidth = (uint)w; dm.dmPelsHeight = (uint)h; dm.dmDisplayFrequency = (uint)x.hz; dm.dmDisplayOrientation = (uint)(x.orientation / 90); dm.dmPositionX = x.x; dm.dmPositionY = x.y;
                    dm.dmFields = DM_PELSWIDTH | DM_PELSHEIGHT | DM_DISPLAYFREQUENCY | DM_DISPLAYORIENTATION | DM_POSITION;
                    ChangeDisplaySettingsEx(x.gdi, ref dm, IntPtr.Zero, CDS_UPDATEREGISTRY | CDS_NORESET | (x.main ? CDS_SET_PRIMARY : 0), IntPtr.Zero);
                }
                ChangeDisplaySettingsEx(null, IntPtr.Zero, IntPtr.Zero, 0, IntPtr.Zero);
            }
            var now = ReadNow();
            foreach (var x in now) { int sc; if (was.scales.TryGetValue(x.id, out sc) && sc != x.scale && x.scales.Contains(sc)) try { SetScale(x, sc); } catch (Exception e) { Core.Log("display: scale back: " + e.Message); } }
            return null;
        });
    }

    static void SetScale(Screen s, int pct) {
        int rec = Array.IndexOf(SCALES, s.recommendedScale), want = Array.IndexOf(SCALES, pct); if (rec < 0 || want < 0) throw new InvalidOperationException("That scale isn't one Windows has.");
        var set = new DPI_SET { header = Head(-4, Marshal.SizeOf(typeof(DPI_SET)), s.srcAdapter, s.srcId), scaleRel = want - rec };
        var r = DisplayConfigSetDeviceInfo(ref set); if (r != 0) throw new InvalidOperationException("Windows would not change the scale (" + r + ").");
    }

    static string Why(int r) {
        switch (r) {
            case 1: return "Windows needs a restart for that.";
            case -2: return "The screen can't show that.";
            case -1: return "The graphics driver said no.";
            case -3: return "Windows couldn't save it.";
            case -6: return "Those screens can't be set up that way together.";
            default: return "Windows said no (" + r + ").";
        }
    }

    // ---- Windows calls only this file uses ----
    static T Phys<T>(Func<T> f) {
        var old = IntPtr.Zero;
        try { old = SetThreadDpiAwarenessContext((IntPtr)(-4)); if (old == IntPtr.Zero) old = SetThreadDpiAwarenessContext((IntPtr)(-3)); } catch (EntryPointNotFoundException) { }
        try { return f(); } finally { if (old != IntPtr.Zero) SetThreadDpiAwarenessContext(old); }
    }
    [DllImport("user32")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);

    const uint QDC_ALL_PATHS = 1, QDC_ONLY_ACTIVE_PATHS = 2, QDC_DATABASE_CURRENT = 4;
    const uint SDC_TOPOLOGY_INTERNAL = 1, SDC_TOPOLOGY_CLONE = 2, SDC_TOPOLOGY_EXTEND = 4, SDC_TOPOLOGY_EXTERNAL = 8, SDC_USE_SUPPLIED_DISPLAY_CONFIG = 0x20, SDC_APPLY = 0x80, SDC_SAVE_TO_DATABASE = 0x200, SDC_ALLOW_CHANGES = 0x400;
    const int ENUM_CURRENT_SETTINGS = -1; const uint DMDFO_DEFAULT = 0;
    const uint CDS_UPDATEREGISTRY = 1, CDS_TEST = 2, CDS_SET_PRIMARY = 0x10, CDS_NORESET = 0x10000000;
    const uint DM_POSITION = 0x20, DM_DISPLAYORIENTATION = 0x80, DM_PELSWIDTH = 0x80000, DM_PELSHEIGHT = 0x100000, DM_DISPLAYFREQUENCY = 0x400000;

    static bool Query(uint flags, out PATH[] paths, out MODE[] modes) {
        paths = null; modes = null;
        for (int tries = 0; tries < 3; tries++) {
            int n, c; if (GetDisplayConfigBufferSizes(flags, out n, out c) != 0) return false;
            var p = new PATH[n]; var m = new MODE[c];
            var r = QueryDisplayConfig(flags, ref n, p, ref c, m, IntPtr.Zero);
            if (r == 122 /* ERROR_INSUFFICIENT_BUFFER: a screen came or went just now */) continue;
            if (r != 0) return false;
            Array.Resize(ref p, n); Array.Resize(ref m, c); paths = p; modes = m; return true;
        }
        return false;
    }

    static HEADER Head(int type, int size, LUID a, uint id) { return new HEADER { type = type, size = (uint)size, adapterId = a, id = id }; }
    static DEVMODE Mode() { return new DEVMODE { dmSize = (ushort)Marshal.SizeOf(typeof(DEVMODE)) }; }

    [StructLayout(LayoutKind.Sequential)] public struct LUID { public uint Low; public int High; }
    [StructLayout(LayoutKind.Sequential)] public struct PATH_SOURCE { public LUID adapterId; public uint id, modeInfoIdx, statusFlags; }
    [StructLayout(LayoutKind.Sequential)] public struct RATIONAL { public uint Numerator, Denominator; }
    [StructLayout(LayoutKind.Sequential)] public struct PATH_TARGET { public LUID adapterId; public uint id, modeInfoIdx, outputTechnology, rotation, scaling; public RATIONAL refreshRate; public uint scanLineOrdering; public int targetAvailable; public uint statusFlags; }
    [StructLayout(LayoutKind.Sequential)] public struct PATH { public PATH_SOURCE sourceInfo; public PATH_TARGET targetInfo; public uint flags; }
    /// One mode in Windows' list: a source (its size and place) or a target (its signal), 64 bytes either way. Kept whole, never read here.
    [StructLayout(LayoutKind.Explicit, Size = 64)] public struct MODE { [FieldOffset(0)] public uint infoType; [FieldOffset(4)] public uint id; [FieldOffset(8)] public LUID adapterId; [FieldOffset(16)] public ulong a; [FieldOffset(24)] public ulong b; [FieldOffset(32)] public ulong c; [FieldOffset(40)] public ulong d; [FieldOffset(48)] public ulong e; [FieldOffset(56)] public ulong f; }
    [StructLayout(LayoutKind.Sequential)] struct HEADER { public int type; public uint size; public LUID adapterId; public uint id; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct SOURCE_NAME { public HEADER header; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string viewGdiDeviceName; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct TARGET_NAME {
        public HEADER header; public uint flags, outputTechnology; public ushort edidManufactureId, edidProductCodeId; public uint connectorInstance;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string monitorFriendlyDeviceName; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string monitorDevicePath;
    }
    [StructLayout(LayoutKind.Sequential)] struct DPI_GET { public HEADER header; public int minScaleRel, curScaleRel, maxScaleRel; }
    [StructLayout(LayoutKind.Sequential)] struct DPI_SET { public HEADER header; public int scaleRel; }
    [StructLayout(LayoutKind.Sequential)] struct COLOR_INFO { public HEADER header; public uint value, colorEncoding, bitsPerColorChannel; }
    [StructLayout(LayoutKind.Sequential)] struct COLOR_SET { public HEADER header; public uint value; }
    [StructLayout(LayoutKind.Explicit, Size = 80)] struct PREFERRED { [FieldOffset(0)] public HEADER header; [FieldOffset(20)] public uint width; [FieldOffset(24)] public uint height; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct DEVMODE {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
        public ushort dmSpecVersion, dmDriverVersion, dmSize, dmDriverExtra; public uint dmFields;
        public int dmPositionX, dmPositionY; public uint dmDisplayOrientation, dmDisplayFixedOutput;
        public short dmColor, dmDuplex, dmYResolution, dmTTOption, dmCollate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
        public ushort dmLogPixels; public uint dmBitsPerPel, dmPelsWidth, dmPelsHeight, dmDisplayFlags, dmDisplayFrequency;
        public uint dmICMMethod, dmICMIntent, dmMediaType, dmDitherType, dmReserved1, dmReserved2, dmPanningWidth, dmPanningHeight;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct DISPLAY_DEVICE {
        public int cb; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceString;
        public uint StateFlags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceID; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceKey;
    }

    [DllImport("user32")] static extern int GetDisplayConfigBufferSizes(uint flags, out int paths, out int modes);
    [DllImport("user32")] static extern int QueryDisplayConfig(uint flags, ref int nPaths, [Out] PATH[] paths, ref int nModes, [Out] MODE[] modes, IntPtr topology);
    [DllImport("user32", EntryPoint = "QueryDisplayConfig")] static extern int QueryDisplayConfigTopo(uint flags, ref int nPaths, [Out] PATH[] paths, ref int nModes, [Out] MODE[] modes, out uint topology);
    [DllImport("user32")] static extern int SetDisplayConfig(uint nPaths, [In] PATH[] paths, uint nModes, [In] MODE[] modes, uint flags);
    [DllImport("user32")] static extern int DisplayConfigGetDeviceInfo(ref SOURCE_NAME p);
    [DllImport("user32")] static extern int DisplayConfigGetDeviceInfo(ref TARGET_NAME p);
    [DllImport("user32")] static extern int DisplayConfigGetDeviceInfo(ref DPI_GET p);
    [DllImport("user32")] static extern int DisplayConfigGetDeviceInfo(ref COLOR_INFO p);
    [DllImport("user32")] static extern int DisplayConfigGetDeviceInfo(ref PREFERRED p);
    [DllImport("user32")] static extern int DisplayConfigSetDeviceInfo(ref DPI_SET p);
    [DllImport("user32")] static extern int DisplayConfigSetDeviceInfo(ref COLOR_SET p);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettingsEx(string dev, int mode, ref DEVMODE dm, uint flags);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsEx(string dev, ref DEVMODE dm, IntPtr hwnd, uint flags, IntPtr param);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsEx(string dev, IntPtr dm, IntPtr hwnd, uint flags, IntPtr param);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool EnumDisplayDevices(string dev, uint i, ref DISPLAY_DEVICE d, uint flags);
}
