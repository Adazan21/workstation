// Quiet jobs Explorer did in the background, as events for Workstation's screen (screen changes are AppBar.cs's): drives
// plugged in or taken out (so the screen can ask what to do, as AutoPlay did); theme, accent colour and wallpaper changes; and
// signing out or shutting down, so the screen can save first. Windows sends all of these to every top-level window, including
// the core's hidden one, so this part only listens; it changes nothing, in test mode or not.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;

class Devices : IShellPart {
    public string Name { get { return "devices"; } }
    ShellContext ctx; string lastScreens = ""; DateTime screensAt = DateTime.MinValue; System.Windows.Forms.Timer settle;
    const uint WM_DISPLAYCHANGE = 0x7E, WM_SETTINGCHANGE = 0x1A, WM_DEVICECHANGE = 0x219, WM_QUERYENDSESSION = 0x11, WM_ENDSESSION = 0x16, WM_DWMCOLORIZATIONCOLORCHANGED = 0x320, WM_THEMECHANGED = 0x31A;
    const int DBT_DEVICEARRIVAL = 0x8000, DBT_DEVICEREMOVECOMPLETE = 0x8004, DBT_DEVTYP_VOLUME = 2, DBTF_MEDIA = 1;

    [StructLayout(LayoutKind.Sequential)] struct VOLUME { public int size, type, reserved, unitmask; public short flags; }

    public void Start(ShellContext c) {
        ctx = c; lastScreens = ScreensKey();
        settle = new System.Windows.Forms.Timer { Interval = 600 }; settle.Tick += (s, e) => { settle.Stop(); ScreensMaybeChanged(); };
        c.HookMessage.Add(Message);
    }
    public void Stop() { if (settle != null) settle.Stop(); }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "screens": answer = Screens(); return true;
            case "drives": answer = Drives(); return true;
            case "devices.decode": answer = Decode((int)Q.L(q, "unitmask"), (short)Q.L(q, "flags")); return true; /* for checks: which letters a message names */
        }
        return false;
    }

    IntPtr? Message(uint m, IntPtr w, IntPtr l) {
        /* screen changes are told by the app bar part ("screens.changed" with why and screens), which also refits the bar */
        if (m == WM_SETTINGCHANGE) {
            var what = l != IntPtr.Zero ? Marshal.PtrToStringUni(l) : ""; var code = (uint)w.ToInt64();
            if (what == "ImmersiveColorSet") ctx.Say("theme.changed", new { what = "colors" });
            else if (code == 0x14 /* SPI_SETDESKWALLPAPER */) ctx.Say("theme.changed", new { what = "wallpaper" });
            return null;
        }
        if (m == WM_DWMCOLORIZATIONCOLORCHANGED) { ctx.Say("theme.changed", new { what = "accent" }); return null; }
        if (m == WM_THEMECHANGED) { ctx.Say("theme.changed", new { what = "theme" }); return null; }
        if (m == WM_DEVICECHANGE) { Device((int)w.ToInt64(), l); return null; }
        if (m == WM_QUERYENDSESSION) { ctx.Say("session.ending", new { final = false, logoff = (l.ToInt64() & 0x80000000L) != 0 }); return (IntPtr)1; } /* yes: apps decide for themselves */
        if (m == WM_ENDSESSION && w != IntPtr.Zero) { ctx.Say("session.ending", new { final = true }); return null; }
        return null;
    }

    /// Screens: resolution, position, scaling. Only told when something really changed.
    void ScreensMaybeChanged() { var k = ScreensKey(); if (k == lastScreens) return; lastScreens = k; ctx.Say("screens.changed", Screens()); }
    static string ScreensKey() { return string.Join("|", Screen.AllScreens.Select(s => s.DeviceName + s.Bounds + s.WorkingArea + s.Primary)); }
    public static List<object> Screens() {
        return Screen.AllScreens.Select(s => (object)new { name = s.DeviceName, primary = s.Primary, bounds = Box(s.Bounds), work = Box(s.WorkingArea) }).ToList();
    }
    static object Box(System.Drawing.Rectangle r) { return new { L = r.Left, T = r.Top, R = r.Right, B = r.Bottom }; }

    void Device(int ev, IntPtr l) {
        if ((ev != DBT_DEVICEARRIVAL && ev != DBT_DEVICEREMOVECOMPLETE) || l == IntPtr.Zero) return;
        if (Marshal.ReadInt32(l, 4) != DBT_DEVTYP_VOLUME) return;
        var v = (VOLUME)Marshal.PtrToStructure(l, typeof(VOLUME));
        foreach (var d in Decode(v.unitmask, v.flags)) {
            if (ev == DBT_DEVICEARRIVAL) ctx.Say("drive.added", Drive(d.letter, d.media));
            else ctx.Say("drive.removed", new { letter = d.letter, media = d.media });
        }
    }

    public class Unit { public string letter; public bool media; }
    /// The message names drives as bits: bit 0 is A:, bit 2 is C:... "media" means a disc or card went in, not a new device.
    public static List<Unit> Decode(int mask, short flags) {
        var all = new List<Unit>(); for (int i = 0; i < 26; i++) if ((mask & (1 << i)) != 0) all.Add(new Unit { letter = ((char)('A' + i)).ToString(), media = (flags & DBTF_MEDIA) != 0 });
        return all;
    }

    public static List<object> Drives() { return DriveInfo.GetDrives().Select(d => Drive(d.Name.Substring(0, 1), false)).ToList(); }
    /// What the screen needs to ask "what should happen with this?": its name, kind and what's on it.
    static object Drive(string letter, bool media) {
        try {
            var d = new DriveInfo(letter + ":\\"); var ready = d.IsReady;
            return new { letter, media, kind = d.DriveType.ToString().ToLowerInvariant(), ready, label = ready ? d.VolumeLabel : "", format = ready ? d.DriveFormat : "", size = ready ? d.TotalSize : 0, free = ready ? d.AvailableFreeSpace : 0, has = ready ? Has(d.RootDirectory.FullName) : new string[0] };
        } catch (Exception x) { return new { letter, media, kind = "unknown", ready = false, error = x.Message }; }
    }

    /// A quick look at the top of the drive (never deeper than one level, never more than a few hundred names): pictures, videos,
    /// music, or a program to install, as AutoPlay used to offer.
    static string[] Has(string root) {
        var found = new HashSet<string>(); int seen = 0;
        try {
            var dirs = new[] { root }.Concat(Directory.EnumerateDirectories(root).Take(30));
            foreach (var dir in dirs) foreach (var f in SafeFiles(dir)) {
                if (++seen > 400) break; var e = Path.GetExtension(f).ToLowerInvariant();
                if (e == ".jpg" || e == ".jpeg" || e == ".png" || e == ".heic" || e == ".raw" || e == ".cr2" || e == ".nef") found.Add("pictures");
                else if (e == ".mp4" || e == ".mov" || e == ".mkv" || e == ".avi") found.Add("videos");
                else if (e == ".mp3" || e == ".flac" || e == ".m4a" || e == ".wav") found.Add("music");
                else if (Path.GetFileName(f).Equals("setup.exe", StringComparison.OrdinalIgnoreCase) || Path.GetFileName(f).Equals("autorun.inf", StringComparison.OrdinalIgnoreCase)) found.Add("installer");
            }
            if (Directory.Exists(Path.Combine(root, "DCIM"))) found.Add("pictures");
        } catch { }
        return found.OrderBy(s => s).ToArray();
    }
    static IEnumerable<string> SafeFiles(string dir) { try { return Directory.EnumerateFiles(dir).Take(200).ToList(); } catch { return new string[0]; } }
}
