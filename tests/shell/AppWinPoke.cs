// A stand-in host for tests/shell-appwin-host-test.mjs: the very same AppWindow (src/AppWindow.cs) Workstation.exe opens for Files and the
// other apps in the whole-desktop edition, and the very same ShellLink (src/Shell.cs) that puts it on the bar, compiled without Workstation.
// The window is placed far off every screen, never given the keyboard and owned by a hidden window (Quiet), so it has no taskbar button and
// is out of Alt+Tab: nothing shows on the person's screen and nothing takes their keyboard. Its page is a tiny one, or (second and third
// arguments) a folder mapped as https://appwinpoke.local/ and the page in it (the real app.html). As Workstation.cs does, the page's ready
// is answered (Hello) and its title and icon go to the window (Does). ShellLink talks to the pipe WS_SHELL_PIPE names (the test's stand-in
// core). Commands one per line on stdin (post <json>: a line for the page, as the host sends them):
//   style                       "style <caption> <thickframe> <minbox> <maxbox> <sysmenu> <tool> <visible> | real <appwindow> <tool>"
//                               (real: the extended styles Workstation.exe's own windows get, without Quiet)
//   frame                       "frame <window L T R B> <client L T R B> <visible L T R B>" in screen pixels (visible: DWM's frame bounds)
//   hit <x> <y>                 what Windows is told is under a client point (WM_NCHITTEST): "hit <code>"
//   press <0|1|2>               a click on the title bar's minimise, maximise or close button: "did <what> closed=<bool>"
//   does <json>                 a page request about its window (Does): "does <bool> title=<...> icon=<bool>"
//   own <hwnd|me>               AppWindow.Own: "own <name> <icon?>" or "own none"
//   wants <line>, hear <json>   which lines every page hears go to it
//   ctop <top> <max> <frame>    AppWindow.ClientTop; place <json>: AppWindow.PlaceFor {saved, want, min, works, taken, step}
//   size <w> <h>                resized: "area <page area x y w h> <page's own size w h>"
//   snap <L T R B>              placed so its visible frame is there (as Win+arrows do): "visible L T R B"
//   screen <x> <y>              a page point on the screen; pic <file>: a picture of the window (title bar and page), "pic <title rgb> <page rgb>"
//   page <js>                   runs in the page: "ran <result>"; what it posts comes back as "heard <line>"
//   ask <json>                  a page request through ShellLink to the stand-in core; the answers and events come back as "page <line>"
//   other                       the handle of another (hidden) window of this program, for "the desktop itself": "other <hwnd>"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

static class AppWinPoke {
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; public override string ToString() { return L + " " + T + " " + R + " " + B; } }
    [DllImport("user32")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32")] static extern bool GetClientRect(IntPtr h, out RECT r);
    [DllImport("user32")] static extern bool ClientToScreen(IntPtr h, ref Point p);
    [DllImport("user32")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
    [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
    [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
    static readonly JavaScriptSerializer json = new JavaScriptSerializer();
    static readonly object outLock = new object();
    static void Say(string s) { lock (outLock) { Console.WriteLine(s); Console.Out.Flush(); } }
    static AppWindow w; static Form other, back, spot; static ShellLink link;
    [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
    [DllImport("user32")] static extern IntPtr WindowFromPoint(Point p);
    [DllImport("user32")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32")] static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string t);
    [DllImport("user32")] static extern bool EndMenu();
    [DllImport("user32")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    /// A window behind Files filling the screen (Sandbox only): bright (a white and colour wallpaper), dark, or busy (an app full of words and lines).
    static void Behind(string mode) {
        if (back == null) { back = new Form { FormBorderStyle = FormBorderStyle.None, StartPosition = FormStartPosition.Manual, Bounds = Screen.PrimaryScreen.Bounds, ShowInTaskbar = false, Text = "behind" }; back.Paint += (s, e) => PaintBehind(e.Graphics, back.ClientSize, (string)back.Tag); }
        back.Tag = mode; if (!back.Visible) back.Show(); back.Invalidate(); SetWindowPos(back.Handle, w.Handle, 0, 0, 0, 0, 0x13 /* NOSIZE NOMOVE NOACTIVATE: under Files */);
        SetWindowPos(w.Handle, new IntPtr(-1) /* HWND_TOPMOST: Files stays over it whoever has the keyboard */, 0, 0, 0, 0, 0x13);
    }
    static void PaintBehind(Graphics g, Size s, string mode) {
        g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        if (mode == "dark") { g.Clear(Color.FromArgb(14, 16, 22)); using (var b = new SolidBrush(Color.FromArgb(40, 90, 160, 255))) g.FillEllipse(b, s.Width / 2, s.Height / 3, 500, 400); return; }
        if (mode == "bright") {
            using (var lg = new System.Drawing.Drawing2D.LinearGradientBrush(new Rectangle(0, 0, s.Width, s.Height), Color.FromArgb(250, 250, 246), Color.FromArgb(255, 214, 120), 35f)) g.FillRectangle(lg, 0, 0, s.Width, s.Height);
            var cs = new[] { Color.FromArgb(255, 80, 80), Color.FromArgb(60, 170, 255), Color.FromArgb(70, 220, 120), Color.FromArgb(255, 255, 255) };
            for (int i = 0; i < 9; i++) using (var b = new SolidBrush(cs[i % cs.Length])) g.FillEllipse(b, (i * 233) % s.Width, (i * 157) % s.Height, 260 + i * 20, 200 + i * 14);
            return;
        }
        g.Clear(Color.White); /* busy: a document window full of text, with a toolbar and coloured tags */
        using (var bar = new SolidBrush(Color.FromArgb(32, 110, 220))) g.FillRectangle(bar, 0, 0, s.Width, 70);
        using (var f = new Font("Segoe UI", 11f)) using (var ink = new SolidBrush(Color.FromArgb(30, 30, 30))) using (var big = new Font("Segoe UI Semibold", 20f))
            for (int y = 90, n = 0; y < s.Height; y += 24, n++) {
                if (n % 12 == 0) { g.DrawString("Section " + (n / 12 + 1) + ": quarterly report and notes", big, ink, 40, y); y += 20; continue; }
                g.DrawString("Line " + n + "  The quick brown fox jumps over the lazy dog. 0123456789 Lorem ipsum dolor sit amet, consectetur adipiscing elit.", f, ink, 40, y);
                using (var tag = new SolidBrush(Color.FromArgb(255, (n * 40) % 255, 120, (n * 90) % 255))) g.FillRectangle(tag, s.Width - 300 + (n % 5) * 40, y + 4, 32, 14);
            }
    }

    [STAThread] static void Main(string[] a) {
        var dir = a[0]; Directory.CreateDirectory(dir);
        if (!File.Exists(Path.Combine(dir, "index.html"))) File.WriteAllText(Path.Combine(dir, "index.html"), "<!doctype html><html><body style=\"margin:0;background:#0a0e16;color:#eef1f7\"><div style=\"position:absolute;inset:0;background:#2a6fd6\"></div><script>chrome.webview.postMessage('H' + JSON.stringify({ t: 'ready', hear: ['apps'] }))</script></body></html>");
        Application.EnableVisualStyles();
        other = new Form { ShowInTaskbar = false, StartPosition = FormStartPosition.Manual, Bounds = new Rectangle(-9000, -9000, 100, 100) }; var oh = other.Handle; /* never shown */
        /* WS_APPWIN_SHOW=1 (Windows Sandbox only, tests/shell-appwin-host-test.mjs --glass): a real window on the Sandbox's screen, in front,
           for pictures of the glass over what is behind it; WS_APPWIN_APP names the app (not "files": the same page without the glass) */
        var show = Environment.GetEnvironmentVariable("WS_APPWIN_SHOW") == "1" && Environment.UserName == "WDAGUtilityAccount";
        w = new AppWindow(Environment.GetEnvironmentVariable("WS_APPWIN_APP") ?? "files", 1, "Files", show ? new Rectangle(160, 90, 1180, 740) : new Rectangle(-6000, -6000, 1180, 740), new Size(520, 360), !show);
        w.Heard += (x, l, e) => { Say("heard " + l); if (l.Length < 2 || l[0] != 'H') return; Dictionary<string, object> q; try { q = json.Deserialize<Dictionary<string, object>>(l.Substring(1)); } catch { return; } if (q == null) return; if (q.ContainsKey("t") && q["t"] as string == "ready") { object h; if (q.TryGetValue("hear", out h)) w.Hear(h as System.Collections.IEnumerable); w.Hello(); } else w.Does(q); }; w.Link += u => Say("link " + u); w.Moved += x => Say("moved");
        w.FormClosed += (s, e) => Say("closed");
        if (show) w.VisibleChanged += (s, e) => Say("note  visible changed to " + w.Visible + " at " + Environment.StackTrace.Replace("\r", "").Replace("\n", " | "));
        w.Shown += async (s, e) => {
            try {
                var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(dir, "..", "profile"));
                var root = a.Length > 2 ? a[1] : dir; var page = a.Length > 2 ? a[2] : "index.html?app=files";
                await w.Start(env, "https://appwinpoke.local/" + page, v => v.SetVirtualHostNameToFolderMapping("appwinpoke.local", root, CoreWebView2HostResourceAccessKind.Deny), false);
                if (Environment.GetEnvironmentVariable("WS_SHELL_PIPE") != null) link = new ShellLink(l => Say("page " + l), f => { try { other.BeginInvoke(f); } catch { } }, exe => "data:image/png;base64,EXE-" + Path.GetFileName(exe), AppWindow.Own);
                Say("hwnd " + w.Handle.ToInt64());
            } catch (Exception x) { Say("error " + x.Message); }
            Task.Run(() => { string line; while ((line = Console.ReadLine()) != null) { var l = line; try { other.BeginInvoke((Action)(() => Do(l))); } catch { } } try { other.BeginInvoke((Action)(() => Application.Exit())); } catch { } });
        };
        w.Show(); if (show) ShowWindow(w.Handle, 1 /* SW_SHOWNORMAL once more: the test starts this program hidden, and Windows turns a program's first show into that (STARTUPINFO) */); Application.Run();
    }

    static string Rgb(Color c) { return c.R + "," + c.G + "," + c.B; }
    [DllImport("user32")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32")] static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
    [DllImport("user32")] static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
    [DllImport("user32")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern IntPtr GetAncestor(IntPtr h, uint f);
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n);
    static string ClassOf(IntPtr h) { var s = new System.Text.StringBuilder(128); GetClassName(h, s, 128); return s.ToString(); }
    /// Visible top-level windows of this program and of the browser's (a menu the browser or Windows shows), as "class L T R B".
    static List<string> Popups() {
        var l = new List<string>(); var mine = (uint)System.Diagnostics.Process.GetCurrentProcess().Id;
        EnumWindows((h, x) => { uint pid; GetWindowThreadProcessId(h, out pid); if (!IsWindowVisible(h)) return true; var c = ClassOf(h); string name = null; try { name = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch { }
            if (pid == mine || c == "#32768" || (name ?? "").StartsWith("msedgewebview2", StringComparison.OrdinalIgnoreCase)) { RECT r; GetWindowRect(h, out r); l.Add(c + " " + r + " " + (pid == mine ? "ours" : name)); } return true; }, IntPtr.Zero);
        return l;
    }
    static string Under(Point s) { var h = WindowFromPoint(s); var top = GetAncestor(h, 2 /* GA_ROOT */); return ClassOf(h) + (top == w.Handle ? " in files" : " in " + ClassOf(top)); }
    static async void Do(string line) {
        try {
            var sp = line.IndexOf(' '); var cmd = sp < 0 ? line : line.Substring(0, sp); var rest = sp < 0 ? "" : line.Substring(sp + 1);
            if (cmd == "style") {
                int st = GetWindowLong(w.Handle, -16), ex = GetWindowLong(w.Handle, -20), real = AppWindow.ExStyle(ex, false);
                Say("style " + ((st & 0xC00000) == 0xC00000) + " " + ((st & 0x40000) != 0) + " " + ((st & 0x20000) != 0) + " " + ((st & 0x10000) != 0) + " " + ((st & 0x80000) != 0) + " " + ((ex & 0x80) != 0) + " " + IsWindowVisible(w.Handle) + " | real " + ((real & 0x40000) != 0) + " " + ((real & 0x80) != 0));
            }
            else if (cmd == "frame") {
                RECT r, c, v; GetWindowRect(w.Handle, out r); GetClientRect(w.Handle, out c); var p = new Point(0, 0); ClientToScreen(w.Handle, ref p); DwmGetWindowAttribute(w.Handle, 9, out v, 16);
                Say("frame " + r + " " + p.X + " " + p.Y + " " + (p.X + c.R) + " " + (p.Y + c.B) + " " + v);
            }
            else if (cmd == "hit") { var q = rest.Split(' '); var p = new Point(int.Parse(q[0]), int.Parse(q[1])); ClientToScreen(w.Handle, ref p); Say("hit " + SendMessage(w.Handle, 0x84, IntPtr.Zero, (IntPtr)((p.Y & 0xFFFF) << 16 | (p.X & 0xFFFF))).ToInt64()); }
            else if (cmd == "press") {
                int i = int.Parse(rest), b = (int)Math.Round(46 * w.DeviceDpi / 96.0), x = w.ClientSize.Width - (3 - i) * b + b / 2, y = w.CaptionHeight / 2; var lp = (IntPtr)(y << 16 | x); w.Did = "";
                SendMessage(w.Handle, 0x200, IntPtr.Zero, lp); SendMessage(w.Handle, 0x201, (IntPtr)1, lp); SendMessage(w.Handle, 0x202, IntPtr.Zero, lp);
                Say("did " + (w.Did == "" ? "nothing" : w.Did) + " closed=" + w.IsDisposed);
            }
            else if (cmd == "does") { var q = json.Deserialize<Dictionary<string, object>>(rest); var ok = w.Does(q); Say("does " + ok + " title=" + w.Title + " text=" + w.Text + " icon=" + (w.IconData != null) + " did=" + w.Did); }
            else if (cmd == "own") { var h = rest == "me" ? w.Handle : rest == "other" ? other.Handle : new IntPtr(long.Parse(rest)); var o = AppWindow.Own(h); Say(o == null ? "own none mine=" + AppWindow.Mine(h) : "own " + o[0] + " " + (o[1] != null) + " mine=" + AppWindow.Mine(h)); }
            else if (cmd == "wants") Say("wants " + w.Wants(rest));
            else if (cmd == "hear") { w.Hear(json.Deserialize<System.Collections.ArrayList>(rest)); Say("ok"); }
            else if (cmd == "ctop") { var q = rest.Split(' '); Say("ctop " + AppWindow.ClientTop(int.Parse(q[0]), q[1] == "1", int.Parse(q[2]))); }
            else if (cmd == "place") {
                var q = json.Deserialize<Dictionary<string, object>>(rest); Func<object, Rectangle> rect = o => { var l = (System.Collections.ArrayList)o; return new Rectangle(Convert.ToInt32(l[0]), Convert.ToInt32(l[1]), Convert.ToInt32(l[2]), Convert.ToInt32(l[3])); };
                Func<object, Size> size = o => { var l = (System.Collections.ArrayList)o; return new Size(Convert.ToInt32(l[0]), Convert.ToInt32(l[1])); };
                var works = new List<Rectangle>(); foreach (var o in (System.Collections.ArrayList)q["works"]) works.Add(rect(o)); var taken = new List<Rectangle>(); foreach (var o in (System.Collections.ArrayList)q["taken"]) taken.Add(rect(o));
                var r = AppWindow.PlaceFor(q.ContainsKey("saved") ? rect(q["saved"]) : Rectangle.Empty, size(q["want"]), size(q["min"]), works.ToArray(), taken, Convert.ToInt32(q["step"]));
                Say("place " + r.X + " " + r.Y + " " + r.Width + " " + r.Height);
            }
            else if (cmd == "size") { var q = rest.Split(' '); w.Size = new Size(int.Parse(q[0]), int.Parse(q[1])); await Task.Delay(300); var a = w.PageArea; var inner = await w.Web.ExecuteScriptAsync("innerWidth + ' ' + innerHeight"); Say("area " + a.X + " " + a.Y + " " + a.Width + " " + a.Height + " " + inner.Trim('"') + " scale=" + w.PageScale); }
            else if (cmd == "snap") {
                var q = rest.Split(' '); int L = int.Parse(q[0]), T = int.Parse(q[1]), R = int.Parse(q[2]), B = int.Parse(q[3]); RECT r, v; GetWindowRect(w.Handle, out r); DwmGetWindowAttribute(w.Handle, 9, out v, 16);
                SetWindowPos(w.Handle, IntPtr.Zero, L - (v.L - r.L), T - (v.T - r.T), (R - L) + (v.L - r.L) + (r.R - v.R), (B - T) + (v.T - r.T) + (r.B - v.B), 0x14 /* NOZORDER NOACTIVATE */);
                await Task.Delay(100); DwmGetWindowAttribute(w.Handle, 9, out v, 16); Say("visible " + v);
            }
            else if (cmd == "screen") { var q = rest.Split(' '); var s = w.ToScreen(double.Parse(q[0]), double.Parse(q[1])); var p = new Point(0, 0); ClientToScreen(w.Handle, ref p); Say("screen " + s.X + " " + s.Y + " client " + p.X + " " + p.Y + " cap=" + w.CaptionHeight + " scale=" + w.PageScale); }
            else if (cmd == "pic") {
                RECT r; GetWindowRect(w.Handle, out r); var p = new Point(0, 0); ClientToScreen(w.Handle, ref p); int ox = p.X - r.L, oy = p.Y - r.T;
                using (var bmp = new Bitmap(r.R - r.L, r.B - r.T, PixelFormat.Format32bppArgb)) {
                    using (var g = Graphics.FromImage(bmp)) { var dc = g.GetHdc(); try { PrintWindow(w.Handle, dc, 2 /* PW_RENDERFULLCONTENT: the page too */); } finally { g.ReleaseHdc(dc); } }
                    var cw = w.ClientSize.Width; using (var crop = bmp.Clone(new Rectangle(ox, oy, cw, w.ClientSize.Height), PixelFormat.Format32bppArgb)) crop.Save(rest, ImageFormat.Png);
                    Say("pic " + Rgb(bmp.GetPixel(ox + cw / 2, oy + w.CaptionHeight / 2)) + " " + Rgb(bmp.GetPixel(ox + cw / 2, oy + w.CaptionHeight + (w.ClientSize.Height - w.CaptionHeight) / 2)));
                }
            }
            else if (cmd == "page") Say("ran " + await w.Web.ExecuteScriptAsync(rest));
            else if (cmd == "ask") { var q = json.Deserialize<Dictionary<string, object>>(rest); link.Ask(q, q["id"], l => Say("page " + l)); }
            else if (cmd == "other") Say("other " + other.Handle.ToInt64());
            else if (cmd == "glass") { int bd = -1, ok = DwmGetWindowAttribute(w.Handle, 38 /* DWMWA_SYSTEMBACKDROP_TYPE */, out bd, 4); int dark = -1; DwmGetWindowAttribute(w.Handle, 20, out dark, 4); var c = w.PageBack; Say("glass " + w.Glass + " backdrop=" + (ok == 0 ? bd : -1) + " dark=" + dark + " pageback=" + c.A + "," + c.R + "," + c.G + "," + c.B + " active=" + (Form.ActiveForm == w)); }
            else if (cmd == "menu") {
                /* the system menu on a right-click on the title bar (Sandbox only: a real menu on its screen), closed again a moment later */
                bool seen = false; var t = new Timer { Interval = 700 }; t.Tick += (x, y) => { t.Stop(); seen = FindWindow("#32768", null) != IntPtr.Zero && IsWindowVisible(FindWindow("#32768", null)); EndMenu(); }; t.Start();
                var c = w.PointToScreen(new Point(200, w.CaptionHeight / 2)); var before = w.MenuShown;
                SendMessage(w.Handle, 0xA5 /* WM_NCRBUTTONUP */, (IntPtr)2 /* HTCAPTION */, (IntPtr)((c.Y & 0xFFFF) << 16 | (c.X & 0xFFFF)));
                Say("menu shown=" + (w.MenuShown - before) + " seen=" + seen + " sysmenustyle=" + ((GetWindowLong(w.Handle, -16) & 0x80000) != 0));
            }
            else if (cmd == "altf4") { w.Front(); await Task.Delay(400); keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x73, 0, 0, UIntPtr.Zero); keybd_event(0x73, 0, 2, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero); await Task.Delay(1500); Say("altf4 closed=" + w.IsDisposed); }
            else if (cmd == "behind") { Behind(rest); await Task.Delay(500); Say("behind " + rest + " visible=" + IsWindowVisible(w.Handle)); }
            else if (cmd == "front") { w.Front(); await Task.Delay(700); Say("front " + (Form.ActiveForm == w) + " visible=" + IsWindowVisible(w.Handle)); }
            else if (cmd == "away") {
                /* another window takes the keyboard (a small one in the corner, clear of Files): Files is not in front */
                if (spot == null) { var sb = Screen.PrimaryScreen.Bounds; spot = new Form { FormBorderStyle = FormBorderStyle.None, StartPosition = FormStartPosition.Manual, Bounds = new Rectangle(sb.Right - 50, sb.Bottom - 50, 30, 30), ShowInTaskbar = false, BackColor = Color.Gray }; spot.Show(); }
                spot.Activate(); await Task.Delay(900); Say("away " + (Form.ActiveForm == w));
            }
            else if (cmd == "shot") {
                /* what the screen really shows (DWM's picture, the Acrylic and what is behind it), round the window's visible frame */
                RECT v; DwmGetWindowAttribute(w.Handle, 9, out v, 16); int pad = 40, x0 = Math.Max(0, v.L - pad), y0 = Math.Max(0, v.T - pad);
                var sb = Screen.PrimaryScreen.Bounds; int x1 = Math.Min(sb.Width, v.R + pad), y1 = Math.Min(sb.Height, v.B + pad);
                using (var bmp = new Bitmap(x1 - x0, y1 - y0, PixelFormat.Format32bppArgb)) {
                    using (var g = Graphics.FromImage(bmp)) g.CopyFromScreen(x0, y0, 0, 0, bmp.Size);
                    bmp.Save(rest, ImageFormat.Png);
                    Func<int, int, string> at = (px, py) => { var c = bmp.GetPixel(Math.Max(0, Math.Min(bmp.Width - 1, px - x0)), Math.Max(0, Math.Min(bmp.Height - 1, py - y0))); return Rgb(c); };
                    var p = new Point(0, 0); ClientToScreen(w.Handle, ref p);
                    int cloak = 0; DwmGetWindowAttribute(w.Handle, 14 /* DWMWA_CLOAKED */, out cloak, 4); var mid = WindowFromPoint(new Point(p.X + w.ClientSize.Width / 2, p.Y + w.ClientSize.Height / 2));
                    Say("note  shot " + Path.GetFileName(rest) + ": visible=" + IsWindowVisible(w.Handle) + " iconic=" + IsIconic(w.Handle) + " cloaked=" + cloak + " frame=" + v + " client=" + p.X + "," + p.Y + " screen=" + sb.Width + "x" + sb.Height + " under the middle: " + (mid == w.Handle ? "files" : back != null && mid == back.Handle ? "behind" : mid.ToInt64().ToString()) + " dpi=" + w.DeviceDpi);
                    Say("shot " + at(p.X + w.ClientSize.Width / 2, p.Y + w.CaptionHeight / 2) + " " + at(p.X + w.ClientSize.Width - 30, p.Y + w.ClientSize.Height - 20) + " " + at(p.X + 60, p.Y + w.ClientSize.Height / 2));
                }
            }
            else if (cmd == "maxwin") {
                /* maximised the way the shell core's "open apps full screen" does it (src/shell/Fill.cs: its own maximise command), or restored */
                if (rest == "0") w.Maximise(false); else PostMessage(w.Handle, 0x112 /* WM_SYSCOMMAND */, (IntPtr)0xF030 /* SC_MAXIMIZE */, IntPtr.Zero);
                await Task.Delay(1800); RECT r, c, v; GetWindowRect(w.Handle, out r); GetClientRect(w.Handle, out c); var p = new Point(0, 0); ClientToScreen(w.Handle, ref p); DwmGetWindowAttribute(w.Handle, 9, out v, 16);
                var sc = Screen.FromHandle(w.Handle); int bc = 0; DwmGetWindowAttribute(w.Handle, 34, out bc, 4);
                Say("maxwin zoomed=" + (w.WindowState == FormWindowState.Maximized) + " window=" + r + " client=" + p.X + " " + p.Y + " " + (p.X + c.R) + " " + (p.Y + c.B) + " visible=" + v + " screen=" + sc.Bounds.Left + " " + sc.Bounds.Top + " " + sc.Bounds.Right + " " + sc.Bounds.Bottom + " work=" + sc.WorkingArea.Left + " " + sc.WorkingArea.Top + " " + sc.WorkingArea.Right + " " + sc.WorkingArea.Bottom + " page=" + w.PageArea + " border=" + bc.ToString("X8"));
            }
            else if (cmd == "grab") {
                /* a piece of the real screen at 1:1 (x y w h in screen pixels), saved as is: "grab <file> <x> <y> <w> <h>" */
                var q = rest.Split(' '); int x = int.Parse(q[1]), y = int.Parse(q[2]), gw = int.Parse(q[3]), gh = int.Parse(q[4]);
                using (var bmp = new Bitmap(gw, gh, PixelFormat.Format32bppArgb)) { using (var g = Graphics.FromImage(bmp)) g.CopyFromScreen(x, y, 0, 0, bmp.Size); bmp.Save(q[0], ImageFormat.Png); }
                Say("grab " + Path.GetFileName(q[0]));
            }
            else if (cmd == "edges") {
                /* the brightness of each of the screen's outer rows and columns and of the rows round the title bar's foot, over what is behind:
                   a light line shows as one row (or column) much brighter than those beside it. "edges <name>=<mean luminance>,<brightest> ..." */
                var sb = Screen.PrimaryScreen.Bounds; var cap = w.CaptionHeight; var sbld = new System.Text.StringBuilder("edges");
                using (var bmp = new Bitmap(sb.Width, sb.Height, PixelFormat.Format32bppArgb)) {
                    using (var g = Graphics.FromImage(bmp)) g.CopyFromScreen(sb.Left, sb.Top, 0, 0, bmp.Size);
                    Func<int, int, int, int, string> run = (x0, y0, dx, dy) => { double sum = 0; int n = 0, top = 0; for (int x = x0, y = y0; x >= 0 && y >= 0 && x < bmp.Width && y < bmp.Height; x += dx, y += dy) { var c = bmp.GetPixel(x, y); int l = (c.R * 299 + c.G * 587 + c.B * 114) / 1000; sum += l; n++; if (l > top) top = l; } return n == 0 ? "-" : (int)(sum / n) + "," + top; };
                    int W = bmp.Width, H = bmp.Height, mid = W / 2;
                    for (int i = 0; i < 4; i++) sbld.Append(" top" + i + "=" + run(0, i, 1, 0));
                    for (int i = cap - 3; i <= cap + 3; i++) sbld.Append(" cap" + (i - cap >= 0 ? "+" : "") + (i - cap) + "=" + run(0, i, 1, 0));
                    for (int i = 0; i < 3; i++) sbld.Append(" left" + i + "=" + run(i, 0, 0, 1) + " right" + i + "=" + run(W - 1 - i, 0, 0, 1) + " bottom" + i + "=" + run(0, H - 1 - i, 1, 0));
                    for (int i = 3; i < 6; i++) sbld.Append(" left" + i + "=" + run(i, 0, 0, 1) + " right" + i + "=" + run(W - 1 - i, 0, 0, 1) + " bottom" + i + "=" + run(0, H - 1 - i, 1, 0));
                }
                Say(sbld.ToString());
            }
            else if (cmd == "rclick") {
                /* a real right-click (the mouse itself, as you click) at a page point: "rclick <page x> <page y>" → where, the windows of this
                   program that showed up for it (a menu of Windows' or the browser's own), and whether Files still has the keyboard */
                var q = rest.Split(' '); var s = w.ToScreen(double.Parse(q[0], System.Globalization.CultureInfo.InvariantCulture), double.Parse(q[1], System.Globalization.CultureInfo.InvariantCulture));
                var before = Popups(); SetCursorPos(s.X, s.Y); await Task.Delay(120); mouse_event(0x8 /* RIGHTDOWN */, 0, 0, 0, UIntPtr.Zero); await Task.Delay(60); mouse_event(0x10 /* RIGHTUP */, 0, 0, 0, UIntPtr.Zero); await Task.Delay(1100);
                var now = Popups(); now.RemoveAll(x => before.Contains(x));
                Say("rclick at " + s.X + "," + s.Y + " under=" + Under(s) + " new windows=[" + string.Join("; ", now) + "] active=" + (Form.ActiveForm == w) + " fg=" + (GetForegroundWindow() == w.Handle));
            }
            else if (cmd == "lum") {
                /* the mean brightness of the screen along a line (x0 y0 x1 y1, a row or a column): "lum <mean>" */
                var q = rest.Split(' '); int x0 = int.Parse(q[0]), y0 = int.Parse(q[1]), x1 = int.Parse(q[2]), y1 = int.Parse(q[3]); var sb = Screen.PrimaryScreen.Bounds;
                int gw = Math.Max(1, x1 - x0 + 1), gh = Math.Max(1, y1 - y0 + 1); double sum = 0; int n = 0;
                using (var bmp = new Bitmap(gw, gh, PixelFormat.Format32bppArgb)) { using (var g = Graphics.FromImage(bmp)) g.CopyFromScreen(x0, y0, 0, 0, bmp.Size); for (int y = 0; y < gh; y++) for (int x = 0; x < gw; x++) { var c = bmp.GetPixel(x, y); sum += (c.R * 299 + c.G * 587 + c.B * 114) / 1000.0; n++; } }
                Say("lum " + (int)Math.Round(sum / Math.Max(1, n)));
            }
            else if (cmd == "ldown" || cmd == "lmove" || cmd == "lup") {
                /* the real left button, at page points: "ldown <x> <y>", "lmove <x> <y>" (in a few steps, held), "lup" */
                if (cmd == "lup") { mouse_event(0x4 /* LEFTUP */, 0, 0, 0, UIntPtr.Zero); await Task.Delay(300); Say("lup"); return; }
                var q = rest.Split(' '); var s = w.ToScreen(double.Parse(q[0], System.Globalization.CultureInfo.InvariantCulture), double.Parse(q[1], System.Globalization.CultureInfo.InvariantCulture));
                if (cmd == "ldown") { SetCursorPos(s.X, s.Y); await Task.Delay(80); mouse_event(0x2 /* LEFTDOWN */, 0, 0, 0, UIntPtr.Zero); await Task.Delay(120); }
                else { var c = Cursor.Position; for (int i = 1; i <= 12; i++) { SetCursorPos(c.X + (s.X - c.X) * i / 12, c.Y + (s.Y - c.Y) * i / 12); await Task.Delay(16); } await Task.Delay(250); }
                Say(cmd + " " + s.X + "," + s.Y);
            }
            else if (cmd == "esc") { keybd_event(0x1B, 0, 0, UIntPtr.Zero); keybd_event(0x1B, 0, 2, UIntPtr.Zero); await Task.Delay(400); Say("esc"); }
            else if (cmd == "post") { w.Own(rest); Say("posted"); }
            else if (cmd == "close") w.Close();
            else Say("unknown " + cmd);
        } catch (Exception x) { Say("error " + x.Message); }
    }
}
