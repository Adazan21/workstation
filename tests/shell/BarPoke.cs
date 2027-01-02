// A stand-in host for tests/shell-barwin-host-test.mjs: the very same BarWindow (src/BarWindow.cs) Workstation.exe makes for the whole-desktop
// edition's bar, placed far off every screen and never given the keyboard (Quiet), so a check never shows anything or gets in anyone's way.
// Its page is a tiny see-through one; commands come one per line on stdin, answers go out on stdout:
//   zone <json rects> <keys 0|1>   shape it as the page would ({t:'bar.zone'}), then "shape ..." (the window's own region, from Windows)
//   away <0|1>                     game mode: no shape at all
//   style                          its window styles: "style <ex> <topmost> <tool> <noredirect> <visible>"
//   screen <x> <y>                 a page point on the screen
//   fg <hwnd>                      another window got the keyboard (what the desktop's foreground hook tells it)
//   pic <file>                     a picture of its page: "pic <alpha in a corner> <alpha in the middle>"
//   page <js>                      runs in the page; what it posts comes back as "heard <line>"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

static class BarPoke {
    [DllImport("user32")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] static extern int GetWindowRgn(IntPtr h, IntPtr rgn);
    [DllImport("gdi32")] static extern IntPtr CreateRectRgn(int l, int t, int r, int b);
    [DllImport("gdi32")] static extern bool DeleteObject(IntPtr h);
    [DllImport("gdi32")] static extern int GetRegionData(IntPtr rgn, int size, byte[] data);
    static readonly JavaScriptSerializer json = new JavaScriptSerializer();
    static void Say(string s) { Console.WriteLine(s); Console.Out.Flush(); }

    static string Shape(BarWindow b) {
        var rgn = CreateRectRgn(0, 0, 0, 0);
        try {
            var kind = GetWindowRgn(b.Handle, rgn); if (kind == 0) return "shape none";
            int n = GetRegionData(rgn, 0, null); var d = new byte[n]; GetRegionData(rgn, n, d);
            int count = BitConverter.ToInt32(d, 8); var l = new List<string>();
            for (int i = 0; i < count; i++) { int o = 32 + i * 16; l.Add(BitConverter.ToInt32(d, o) + "," + BitConverter.ToInt32(d, o + 4) + "," + BitConverter.ToInt32(d, o + 8) + "," + BitConverter.ToInt32(d, o + 12)); }
            return "shape " + kind + " " + string.Join(" ", l);
        } finally { DeleteObject(rgn); }
    }

    [STAThread] static void Main(string[] a) {
        var dir = a[0]; Directory.CreateDirectory(dir);
        File.WriteAllText(Path.Combine(dir, "index.html"), "<!doctype html><html style=\"background:transparent\"><body style=\"margin:0;background:transparent\"><div id=\"b\" style=\"position:absolute;left:100px;top:300px;width:1000px;height:400px;background:#3a7bd5\"></div><script>chrome.webview.postMessage('H' + JSON.stringify({ t: 'ready' }))</script></body></html>");
        Application.EnableVisualStyles();
        var bar = new BarWindow(new Rectangle(-6000, -6000, 1280, 720)) { Quiet = true };
        bar.Heard += (l, a) => Say("heard " + l); bar.Link += u => Say("link " + u);
        bar.Shown += async (s, e) => {
            try {
                var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(dir, "profile"));
                await bar.Start(env, "https://barpoke.local/index.html", w => w.SetVirtualHostNameToFolderMapping("barpoke.local", dir, CoreWebView2HostResourceAccessKind.Deny), false);
                Say("hwnd " + bar.Handle.ToInt64());
            } catch (Exception x) { Say("error " + x.Message); }
            Task.Run(() => { string line; while ((line = Console.ReadLine()) != null) { var l = line; bar.BeginInvoke((Action)(() => Do(bar, l))); } bar.BeginInvoke((Action)(() => Application.Exit())); });
        };
        bar.Show(); Application.Run();
    }

    static async void Do(BarWindow bar, string line) {
        try {
            var sp = line.IndexOf(' '); var cmd = sp < 0 ? line : line.Substring(0, sp); var rest = sp < 0 ? "" : line.Substring(sp + 1);
            if (cmd == "zone") { var k = rest.LastIndexOf(' '); bar.Zone(json.Deserialize<System.Collections.ArrayList>(rest.Substring(0, k)), rest.Substring(k + 1) == "1"); Say(Shape(bar) + " keys=" + bar.Keys + " raised=" + bar.Raised + " gaveback=" + bar.GaveBack + " empty=" + bar.Empty); }
            else if (cmd == "away") { bar.Away(rest == "1"); Say(Shape(bar) + " empty=" + bar.Empty); }
            else if (cmd == "style") { int ex = GetWindowLong(bar.Handle, -20); Say("style " + ex + " " + ((ex & 8) != 0) + " " + ((ex & 0x80) != 0) + " " + ((ex & 0x00200000) != 0) + " " + IsWindowVisible(bar.Handle)); }
            else if (cmd == "screen") { var p = rest.Split(' '); var s = bar.ToScreen(double.Parse(p[0]), double.Parse(p[1])); Say("screen " + s.X + " " + s.Y + " scale=" + bar.PageScale); }
            else if (cmd == "fg") { bar.Foreground(new IntPtr(long.Parse(rest))); Say("ok"); }
            else if (cmd == "pic") {
                using (var f = File.Create(rest)) await bar.Web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, f);
                using (var b = new Bitmap(rest)) Say("pic " + b.GetPixel(5, 5).A + " " + b.GetPixel(600, 600).A);
            }
            else if (cmd == "page") Say("ran " + await bar.Web.ExecuteScriptAsync(rest));
            else Say("unknown " + cmd);
        } catch (Exception x) { Say("error " + x.Message); }
    }
}
