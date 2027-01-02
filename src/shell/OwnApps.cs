// Workstation's own small apps in the launcher's list, standing in for Windows apps that can't show without Explorer: Calculator,
// Clock (Alarms & Clock) and Screen snip. Windows' own Calculator and Clock, when installed, stay in the list under their own names
// and pictures, but open ours (apps.launch answers {handled: "calc"} or "clock", as File Explorer answers "files"); when they aren't
// installed, ours are added so searching "calculator" still finds one. Screen snip is always added: the Snipping Tool's window opens
// without Explorer, but its snip overlay doesn't (Snip.cs is ours). The Microsoft Store, Windows Security and Windows Backup open
// our Get apps, Windows Security and Backup pages (SysApps.cs; the screen shows them in Windows settings): "store", "security", "backup".
// Windows' Settings opens our own Windows settings window ("winsettings"); its links (ms-settings:...) go there too (Activate.cs).
// Sticky Notes, Sound Recorder, Camera, Photos, Media Player (Groove) and Movies & TV can't show without Explorer either: they open our
// own (app windows: "stickies", "recorder", "camera", "photos", "music", "video"), and ours are added under those names where they're missing.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;

static class OwnApps {
    static readonly string[][] OWN = { new[] { "Workstation.Calculator", "Calculator", "calc" }, new[] { "Workstation.Clock", "Clock", "clock" }, new[] { "Workstation.Snip", "Screen snip", "snip" },
        new[] { "Workstation.GetApps", "Get apps", "store" }, new[] { "Workstation.Security", "Windows Security", "security" }, new[] { "Workstation.Backup", "Windows Backup", "backup" },
        new[] { "Workstation.StickyNotes", "Sticky notes", "stickies" }, new[] { "Workstation.SoundRecorder", "Sound recorder", "recorder" }, new[] { "Workstation.Camera", "Camera", "camera" },
        new[] { "Workstation.Photos", "Photos", "photos" }, new[] { "Workstation.Music", "Music", "music" }, new[] { "Workstation.Videos", "Videos", "video" } };
    /// Windows' own apps that can't show without Explorer, and ours that open instead (the screen's own.js): package name -> ours.
    static readonly string[][] STANDINS = { new[] { "Microsoft.MicrosoftStickyNotes_", "stickies" }, new[] { "Microsoft.WindowsSoundRecorder_", "recorder" }, new[] { "Microsoft.WindowsCamera_", "camera" },
        new[] { "Microsoft.Windows.Photos_", "photos" }, new[] { "Microsoft.OneDrive.Photos_", "photos" }, new[] { "Microsoft.ZuneMusic_", "music" }, new[] { "Microsoft.ZuneVideo_", "video" } };

    /// Windows apps that open ours instead, or null.
    public static string Special(App a) {
        var id = (a.id ?? "") + "|" + (a.package ?? "");
        if (id.IndexOf("windows.immersivecontrolpanel_", StringComparison.OrdinalIgnoreCase) >= 0) return "winsettings"; /* Windows' Settings: our own Windows settings (winset.js) */
        if (id.IndexOf("Microsoft.WindowsCalculator_", StringComparison.OrdinalIgnoreCase) >= 0) return "calc";
        if (id.IndexOf("Microsoft.WindowsAlarms_", StringComparison.OrdinalIgnoreCase) >= 0) return "clock";
        if (id.IndexOf("Microsoft.WindowsStore_", StringComparison.OrdinalIgnoreCase) >= 0) return "store";
        if (id.IndexOf("Microsoft.SecHealthUI_", StringComparison.OrdinalIgnoreCase) >= 0) return "security";
        if ((a.id ?? "").EndsWith("!WindowsBackup", StringComparison.OrdinalIgnoreCase)) return "backup";
        foreach (var x in STANDINS) if (id.IndexOf(x[0], StringComparison.OrdinalIgnoreCase) >= 0) return x[1];
        foreach (var o in OWN) if (a.id == o[0]) return o[2];
        return null;
    }

    /// Ours that the list doesn't already have a stand-in for.
    public static IEnumerable<App> Missing(List<App> all) {
        foreach (var o in OWN) if (!all.Any(a => a.special == o[2])) { var a = new App { id = o[0], name = o[1], kind = "workstation", folder = "", special = o[2], from = "workstation" }; a.icon = AppIcons.FileFor(a); yield return a; }
    }

    /// The picture for one of ours: a tile of the desktop's dark glass with its drawing in the bar's light.
    public static string Icon(App a, string file) {
        var s = a.special; if (a.kind != "workstation" || s == null) return null;
        const int Z = 64; var k = Z / 32f;
        using (var b = new Bitmap(Z, Z, PixelFormat.Format32bppArgb)) using (var g = Graphics.FromImage(b)) {
            g.Clear(Color.Transparent); Glass.Smooth(g);
            using (var p = Glass.Round(new RectangleF(1.5f * k, 1.5f * k, 29 * k, 29 * k), 8 * k)) {
                using (var f = new LinearGradientBrush(new PointF(0, 0), new PointF(0, Z), Color.FromArgb(255, 30, 38, 56), Color.FromArgb(255, 10, 13, 20))) g.FillPath(f, p);
                using (var rim = new Pen(Color.FromArgb(150, Glass.Accent), 1.2f * k)) g.DrawPath(rim, p);
            }
            using (var pen = new Pen(Color.FromArgb(238, 241, 247), 1.7f * k) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round }) using (var acc = new Pen(Glass.Accent, 1.9f * k) { StartCap = LineCap.Round, EndCap = LineCap.Round }) {
                if (s == "calc") {
                    using (var q = Glass.Round(new RectangleF(9 * k, 7 * k, 14 * k, 18 * k), 2.5f * k)) g.DrawPath(pen, q);
                    g.DrawLine(acc, 11.5f * k, 11 * k, 20.5f * k, 11 * k);
                    using (var dot = new SolidBrush(Color.FromArgb(238, 241, 247))) for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) g.FillEllipse(dot, (11.2f + x * 4.1f) * k, (14.6f + y * 3.4f) * k, 1.9f * k, 1.9f * k);
                } else if (s == "clock") {
                    g.DrawEllipse(pen, 8 * k, 8 * k, 16 * k, 16 * k); g.DrawLine(acc, 16 * k, 16 * k, 16 * k, 10.8f * k); g.DrawLine(acc, 16 * k, 16 * k, 19.6f * k, 18 * k);
                } else if (s == "store") { /* a shopping bag */
                    using (var q = Glass.Round(new RectangleF(8.5f * k, 12 * k, 15 * k, 12.5f * k), 2.5f * k)) g.DrawPath(pen, q);
                    g.DrawArc(acc, 12 * k, 7.5f * k, 8 * k, 9 * k, 180, 180);
                } else if (s == "security") { /* a shield with a tick */
                    using (var q = new GraphicsPath()) { q.AddLine(16 * k, 7 * k, 24 * k, 10 * k); q.AddBezier(24 * k, 10 * k, 24 * k, 18 * k, 21 * k, 22.5f * k, 16 * k, 25 * k); q.AddBezier(16 * k, 25 * k, 11 * k, 22.5f * k, 8 * k, 18 * k, 8 * k, 10 * k); q.CloseFigure(); g.DrawPath(pen, q); }
                    g.DrawLines(acc, new[] { new PointF(12.5f * k, 16 * k), new PointF(15 * k, 18.6f * k), new PointF(19.8f * k, 13.2f * k) });
                } else if (s == "backup") { /* a cloud with an arrow up */
                    using (var q = new GraphicsPath()) { q.AddArc(7 * k, 13 * k, 8 * k, 8 * k, 90, 180); q.AddArc(11 * k, 8.5f * k, 10 * k, 10 * k, 200, 140); q.AddArc(18 * k, 12.5f * k, 8 * k, 8.5f * k, 270, 180); q.CloseFigure(); g.DrawPath(pen, q); }
                    g.DrawLine(acc, 16 * k, 24.5f * k, 16 * k, 15 * k); g.DrawLine(acc, 16 * k, 15 * k, 13.2f * k, 17.8f * k); g.DrawLine(acc, 16 * k, 15 * k, 18.8f * k, 17.8f * k);
                } else if (s == "stickies") { /* a note with its corner turned */
                    using (var q = new GraphicsPath()) { q.AddLine(9 * k, 8 * k, 23 * k, 8 * k); q.AddLine(23 * k, 8 * k, 23 * k, 18.5f * k); q.AddLine(23 * k, 18.5f * k, 17.5f * k, 24 * k); q.AddLine(17.5f * k, 24 * k, 9 * k, 24 * k); q.CloseFigure(); g.DrawPath(pen, q); }
                    g.DrawLine(acc, 12 * k, 13 * k, 20 * k, 13 * k); g.DrawLine(acc, 12 * k, 17 * k, 17 * k, 17 * k);
                } else if (s == "recorder") { /* a microphone */
                    using (var q = Glass.Round(new RectangleF(13 * k, 7 * k, 6 * k, 11 * k), 3 * k)) g.DrawPath(pen, q);
                    g.DrawArc(acc, 10 * k, 10.5f * k, 12 * k, 11 * k, 0, 180); g.DrawLine(pen, 16 * k, 21.5f * k, 16 * k, 25 * k);
                } else if (s == "camera") { /* a camera with its lens */
                    using (var q = Glass.Round(new RectangleF(7.5f * k, 11 * k, 17 * k, 12.5f * k), 2.5f * k)) g.DrawPath(pen, q);
                    g.DrawLine(pen, 12.5f * k, 11 * k, 14 * k, 8.5f * k); g.DrawLine(pen, 14 * k, 8.5f * k, 18 * k, 8.5f * k); g.DrawLine(pen, 18 * k, 8.5f * k, 19.5f * k, 11 * k); g.DrawEllipse(acc, 13 * k, 14 * k, 6 * k, 6 * k);
                } else if (s == "photos") { /* a picture: a hill and the sun */
                    using (var q = Glass.Round(new RectangleF(7.5f * k, 9 * k, 17 * k, 14 * k), 2.5f * k)) g.DrawPath(pen, q);
                    g.DrawLines(acc, new[] { new PointF(9 * k, 21 * k), new PointF(14 * k, 16 * k), new PointF(17.5f * k, 19.5f * k), new PointF(20 * k, 17.5f * k), new PointF(23 * k, 20.5f * k) }); g.DrawEllipse(pen, 18.5f * k, 11.5f * k, 2.6f * k, 2.6f * k);
                } else if (s == "music") { /* two notes */
                    g.DrawLines(pen, new[] { new PointF(13 * k, 21 * k), new PointF(13 * k, 9.5f * k), new PointF(22 * k, 8 * k), new PointF(22 * k, 19 * k) });
                    g.DrawEllipse(acc, 9 * k, 19 * k, 4 * k, 3.6f * k); g.DrawEllipse(acc, 18 * k, 17 * k, 4 * k, 3.6f * k);
                } else if (s == "video") { /* a screen with a play sign */
                    using (var q = Glass.Round(new RectangleF(7.5f * k, 9.5f * k, 17 * k, 13 * k), 2.5f * k)) g.DrawPath(pen, q);
                    using (var tri = new GraphicsPath()) { tri.AddPolygon(new[] { new PointF(14 * k, 13 * k), new PointF(14 * k, 19 * k), new PointF(19.2f * k, 16 * k) }); using (var f = new SolidBrush(Glass.Accent)) g.FillPath(f, tri); }
                } else {
                    using (var d = new Pen(Color.FromArgb(238, 241, 247), 1.6f * k) { DashPattern = new[] { 2f, 1.6f } }) g.DrawRectangle(d, 8 * k, 9 * k, 16 * k, 13 * k);
                    g.DrawLine(acc, 8 * k, 9 * k, 12 * k, 9 * k); g.DrawLine(acc, 8 * k, 9 * k, 8 * k, 13 * k); g.DrawLine(acc, 24 * k, 22 * k, 20 * k, 22 * k); g.DrawLine(acc, 24 * k, 22 * k, 24 * k, 18 * k);
                }
            }
            Directory.CreateDirectory(Path.GetDirectoryName(file)); b.Save(file, ImageFormat.Png); a.icon = file; return file;
        }
    }
}
