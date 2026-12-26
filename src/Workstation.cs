// The desktop window: a borderless page pinned just above the wallpaper and below every other window.
// It hosts the screen (app/ui) and relays its messages to the engine (app/engine.mjs) over private pipes. No network port.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

static class Win {
    [StructLayout(LayoutKind.Sequential)] public struct WINDOWPOS { public IntPtr hwnd, after; public int x, y, cx, cy; public uint flags; }
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] public struct SIZE { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential)] public struct BITMAP { public int type, width, height, stride; public short planes, bpp; public IntPtr bits; }
    public delegate void WinEvent(IntPtr hook, uint ev, IntPtr hwnd, int obj, int child, uint thread, uint time);
    [DllImport("user32")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32", EntryPoint = "SetWindowLong")] public static extern int SetWindowLong(IntPtr h, int i, int v);
    [DllImport("user32")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
    [DllImport("user32")] static extern bool AttachThreadInput(uint a, uint b, bool on);
    [DllImport("kernel32")] static extern uint GetCurrentThreadId();
    /// Brings a window forward even when another program has the keyboard: you asked for it by voice, controller or by quitting a game.
    public static void Raise(IntPtr h) {
        uint me = GetCurrentThreadId(), other = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero); var tie = other != 0 && other != me && AttachThreadInput(me, other, true);
        try { SetWindowPos(h, IntPtr.Zero, 0, 0, 0, 0, 3); SetForegroundWindow(h); } finally { if (tie) AttachThreadInput(me, other, false); }
    }
    [DllImport("user32")] public static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32")] public static extern bool AllowSetForegroundWindow(int pid);
    [DllImport("user32")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32")] public static extern IntPtr GetTopWindow(IntPtr h);
    [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32", EntryPoint = "GetWindowLong")] public static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32")] public static extern IntPtr SetWinEventHook(uint a, uint b, IntPtr mod, WinEvent fn, uint pid, uint tid, uint flags);
    [DllImport("dwmapi")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int size);
    [DllImport("gdi32")] public static extern bool DeleteObject(IntPtr h);
    [DllImport("gdi32", EntryPoint = "GetObjectW")] public static extern int GetObject(IntPtr h, int n, out BITMAP b);
    [DllImport("shell32", CharSet = CharSet.Unicode, PreserveSig = false)] public static extern void SHCreateItemFromParsingName(string path, IntPtr ctx, [MarshalAs(UnmanagedType.LPStruct)] Guid id, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory item);
    [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellItemImageFactory { [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr bmp); }
    public static string ClassOf(IntPtr h) { var s = new StringBuilder(64); GetClassName(h, s, 64); return s.ToString(); }
    public static bool IsDesktop(IntPtr h) { var c = ClassOf(h); return c == "Progman" || c == "WorkerW"; }
}

class Desk : Form {
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
    static readonly string Data = Path.Combine(Directory.GetParent(Root).FullName, "data");
    const string Origin = "https://workstation.local/";
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 64 << 20 };
    readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer { Interval = 700 };
    readonly bool dev;
    CoreWebView2Controller view; Process engine; NotifyIcon tray; Win.WinEvent hook;
    readonly List<string> waiting = new List<string>();
    bool covered, quitting, ready, devBusy; int crashes; IntPtr above = IntPtr.Zero;

    // One window per monitor. The first runs everything; the others only show their own parts and pass messages along.
    readonly int index; readonly Desk main; readonly List<Desk> sides = new List<Desk>(); CoreWebView2Environment env; int count = 1; static bool split;
    static bool front; // game mode: the whole screen, taskbar included, in front of other windows until you go back to work
    bool Up { get { return front && index == 0; } }
    static List<Rectangle> Areas() {
        var p = front ? Screen.PrimaryScreen.Bounds : Screen.PrimaryScreen.WorkingArea; if (split) return new List<Rectangle> { new Rectangle(p.X, p.Y, p.Width / 2, p.Height), new Rectangle(p.X + p.Width / 2, p.Y, p.Width - p.Width / 2, p.Height) };
        var l = new List<Rectangle> { p }; l.AddRange(Screen.AllScreens.Where(s => !s.Primary).OrderBy(s => s.Bounds.X).ThenBy(s => s.Bounds.Y).Take(3).Select(s => s.WorkingArea)); return l;
    }
    IEnumerable<Desk> Everyone { get { return new[] { main }.Concat(main.sides); } }
    string Page { get { return Origin + Look + "/index.html?s=" + index + "&n=" + main.count; } }

    Desk(bool dev, int index = 0, Desk main = null) {
        this.index = index; this.main = main ?? this; if (main == null) count = Areas().Count;
        this.dev = dev; Text = "Workstation"; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(11, 13, 18); Bounds = Areas()[Math.Min(index, Areas().Count - 1)]; Icon = Cube();
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80; return p; } } // out of Alt+Tab

    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x46 && !Up) { // WM_WINDOWPOSCHANGING: whatever asks, stay at the bottom
            var p = (Win.WINDOWPOS)Marshal.PtrToStructure(m.LParam, typeof(Win.WINDOWPOS));
            p.after = lifting ? above : new IntPtr(1); p.flags &= ~4u;
            Marshal.StructureToPtr(p, m.LParam, false);
        }
        if (m.Msg == 0x112) { int c = (int)m.WParam & 0xFFF0; if (c == 0xF020 || c == 0xF060) return; } // no minimise, no Alt+F4
        base.WndProc(ref m);
    }

    /// One rule: sit directly above the wallpaper, wherever Windows has just moved it.
    void StayOnDesktop() {
        if (!Visible || Up) return;
        for (var h = Win.GetTopWindow(IntPtr.Zero); h != IntPtr.Zero; h = Win.GetWindow(h, 2)) {
            if (!Win.IsWindowVisible(h) || !Win.IsDesktop(h)) continue;
            Win.RECT r; Win.GetWindowRect(h, out r); if (r.R - r.L < Width) continue;
            // our own windows on other monitors may share the place just above the wallpaper
            for (above = Win.GetWindow(h, 3); above != IntPtr.Zero && Everyone.Any(d => d.IsHandleCreated && d.Handle == above); above = Win.GetWindow(above, 3)) if (above == Handle) return;
            lifting = true; Win.SetWindowPos(Handle, above, 0, 0, 0, 0, 0x13); lifting = false; return;
        }
    }
    bool lifting;

    /// Nothing animates while a window covers the desktop.
    void CheckCovered() {
        bool c = !Visible; var a = Bounds; int cloaked;
        for (var h = Win.GetTopWindow(IntPtr.Zero); !c && h != IntPtr.Zero && h != Handle; h = Win.GetWindow(h, 2)) {
            if (!Win.IsWindowVisible(h) || Win.IsIconic(h) || Win.IsDesktop(h)) continue;
            if ((Win.GetWindowLong(h, -20) & 0x20) != 0) continue; // click-through overlays
            if (Win.DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) continue;
            Win.RECT r; Win.GetWindowRect(h, out r);
            c = r.L <= a.Left + 8 && r.T <= a.Top + 8 && r.R >= a.Right - 8 && r.B >= a.Bottom - 8;
        }
        if (c != covered) { covered = c; Own("{\"t\":\"covered\",\"on\":" + (c ? "true" : "false") + "}"); }
    }

    protected override async void OnLoad(EventArgs e) {
        base.OnLoad(e); Directory.CreateDirectory(Data); if (index == 0 && Look == "games") { Rise(true); Fit(); } if (index == 0) MakeTray();
        // one hook for every monitor, owned by the window that never closes: Windows keeps calling it until the program ends
        if (index == 0) { hook = (a, b, c, d, f, g, i) => { foreach (var x in Everyone.ToArray()) x.StayOnDesktop(); }; Win.SetWinEventHook(3, 3, IntPtr.Zero, hook, 0, 0, 0); } // foreground changes
        if (index == 0) { SystemEvents.DisplaySettingsChanged += (s, a) => Post(Fit); SystemEvents.UserPreferenceChanged += (s, a) => Post(Fit); }
        tick.Tick += async (s, a) => { StayOnDesktop(); CheckCovered(); if (dev && index == 0) await Dev(); }; tick.Start();
        try {
            env = index > 0 ? main.env : await CoreWebView2Environment.CreateAsync(null, Path.Combine(Data, "browser"), new CoreWebView2EnvironmentOptions());
            view = await env.CreateCoreWebView2ControllerAsync(Handle);
        } catch (Exception x) { if (index > 0 || quitting) return; MessageBox.Show("The desktop could not start its display: " + x.Message, "Workstation"); Quit(); return; }
        view.DefaultBackgroundColor = BackColor; view.Bounds = ClientRectangle;
        var w = view.CoreWebView2; var o = w.Settings;
        o.AreDevToolsEnabled = dev; o.IsStatusBarEnabled = false; o.IsZoomControlEnabled = false; o.AreHostObjectsAllowed = false; o.IsPasswordAutosaveEnabled = false; o.IsGeneralAutofillEnabled = false; o.AreBrowserAcceleratorKeysEnabled = false;
        w.SetVirtualHostNameToFolderMapping("workstation.local", Path.Combine(Root, "looks"), CoreWebView2HostResourceAccessKind.Deny);
        var bgs = Path.Combine(Directory.GetParent(Root).FullName, "backgrounds"); Directory.CreateDirectory(bgs); w.SetVirtualHostNameToFolderMapping("backgrounds.local", bgs, CoreWebView2HostResourceAccessKind.Allow);
        var steam = Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath", null) as string; // pictures of your games, straight from Steam's own folders
        if (steam != null) foreach (var x in new[] { new[] { "steamart.local", @"appcache\librarycache" }, new[] { "steamface.local", @"config\avatarcache" } }) { var d = Path.Combine(steam, x[1]); if (Directory.Exists(d)) w.SetVirtualHostNameToFolderMapping(x[0], d, CoreWebView2HostResourceAccessKind.Allow); }
        w.NavigationStarting += (s, a) => { if (!a.Uri.StartsWith(Origin)) { a.Cancel = true; Web(a.Uri); } };
        w.NewWindowRequested += (s, a) => { a.Handled = true; Web(a.Uri); };
        w.PermissionRequested += (s, a) => a.State = CoreWebView2PermissionState.Deny;
        w.WebMessageReceived += OnPage;
        w.ProcessFailed += (s, a) => { if (a.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) { ready = false; w.Reload(); } };
        try { if (index == 0) await w.CallDevToolsProtocolMethodAsync("Network.clearBrowserCache", "{}"); } catch { } // or an updated file could go on showing its old self; sign-ins are kept
        try { await w.CallDevToolsProtocolMethodAsync("Network.enable", "{}"); await w.CallDevToolsProtocolMethodAsync("Network.setCacheDisabled", "{\"cacheDisabled\":true}"); } catch { } // a live update reloads the page: without this it can mix a new file with a remembered old one, and nothing draws
        w.Navigate(Page); if (index > 0) return; StartEngine(); Fit();
    }
    /// Follows monitors as they are plugged in, unplugged or moved.
    void Fit() {
        if (quitting || view == null) return; var a = Areas(); if (Bounds != a[0]) Bounds = a[0];
        var want = Look == "orbit" ? 1 : a.Count; // the first version only knows one screen
        while (sides.Count > want - 1) { var d = sides[sides.Count - 1]; sides.RemoveAt(sides.Count - 1); d.Unplug(); }
        var was = count; count = want; for (int i = 1; i < want; i++) if (i <= sides.Count) { if (sides[i - 1].Bounds != a[i]) sides[i - 1].Bounds = a[i]; } else { var d = new Desk(dev, i, this); sides.Add(d); if (Visible) d.Show(); }
        if (was != want) foreach (var d in Everyone) d.Turn();
    }
    void Rise(bool on) {
        if (front == on) return; front = on; var x = Win.GetWindowLong(Handle, -20); Win.SetWindowLong(Handle, -20, on ? x & ~0x80 | 0x40000 : x & ~0x40000 | 0x80); // in Alt+Tab only while in front
        if (on) Front(0); else { Win.SetWindowPos(Handle, new IntPtr(1), 0, 0, 0, 0, 0x13); StayOnDesktop(); }
    }
    /// Brings game mode forward, or the game it just started as soon as that has a window.
    async void Front(int pid) {
        if (pid == 0) { if (!Up) return; if (Visible) { Win.Raise(Handle); Activate(); } return; }
        for (int i = 0; i < 80; i++) { try { using (var p = Process.GetProcessById(pid)) { var h = p.MainWindowHandle; if (h != IntPtr.Zero && Win.IsWindowVisible(h)) { if (Win.IsIconic(h)) Win.ShowWindow(h, 9); Win.Raise(h); return; } } } catch { return; } await Task.Delay(250); }
    }
    void Turn() { if (view == null) return; ready = false; view.CoreWebView2.Navigate(Page); }
    void Unplug() { tick.Stop(); quitting = true; if (view != null) view.Close(); view = null; Close(); Dispose(); }
    protected override void OnResize(EventArgs e) { base.OnResize(e); Lay(); }
    /// The reels column takes its own strip at the right; the desktop rearranges itself in what is left, so nothing is covered.
    Reels reels; void Lay() {
        var c = ClientRectangle; if (reels != null && reels.On) { var w = Math.Min((int)(c.Height * .54), (int)(c.Width * .36)); reels.Place(new Rectangle(c.Right - w, 0, w, c.Height)); c.Width -= w; }
        if (discord != null && discord.On) { var w = Discord.Width(c.Width); discord.Place(new Rectangle(c.Right - w, 0, w, c.Height)); c.Width -= w; }
        if (view != null && view.Bounds != c) view.Bounds = c; if (watch != null) watch.Place(c);
    }
    Discord discord; // beside whatever is on screen: the desktop, game mode or a film
    async Task UseDiscord(bool on, bool focus) {
        if (!on && discord == null) return; if (discord == null) discord = new Discord(this, Own, Web);
        var t = discord.Show(env, on, focus); Lay(); await t; Lay(); if (!on && view != null) { if (watch != null && watch.On) watch.Focus(); else view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }
    }
    Watch watch; // streaming, inside the desktop
    async Task UseWatch(string id, string url, bool tv, bool keep, bool far = false) {
        if (url == null) { if (watch != null && watch.On) { await watch.Hide(); if (view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); } return; }
        if (watch == null) watch = new Watch(this, l => { Own(l); if (l.Contains("false") && view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }); Lay(); await watch.Show(env, id, url, tv, keep, far);
    }
    async Task UseReels(bool on, bool sound) {
        if (!on && reels == null) return; if (reels == null) reels = new Reels(this, Web, dev && File.Exists(Path.Combine(Data, "reels-test.txt")) ? File.ReadAllText(Path.Combine(Data, "reels-test.txt")).Trim() : "https://www.instagram.com/reels/");
        var t = reels.Show(env, on, sound); Lay(); await t; Lay();
    }
    protected override void OnActivated(EventArgs e) { base.OnActivated(e); if (discord != null && discord.Under(Cursor.Position)) discord.Focus(); else if (view != null && (watch == null || !watch.On)) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }

    // ---- page and engine
    void ToPage(string line) { foreach (var d in Everyone) d.Own(line); }
    void Own(string line) { if (view == null || !ready) { if (waiting.Count < 400) waiting.Add(line); return; } view.CoreWebView2.PostWebMessageAsJson(line); }
    void Say(object o) { Own(json.Serialize(o)); }
    void OnPage(object s, CoreWebView2WebMessageReceivedEventArgs a) {
        if (!a.Source.StartsWith(Origin)) return;
        var m = a.TryGetWebMessageAsString(); if (string.IsNullOrEmpty(m)) return;
        if (m[0] == 'E') { if (m.Contains("\"games.")) Win.AllowSetForegroundWindow(-1); ToEngine(m.Substring(1)); return; }
        var q = json.Deserialize<Dictionary<string, object>>(m.Substring(1)); Func<string, string> str = k => q.ContainsKey(k) ? q[k] as string : null;
        try {
            switch (str("t")) {
                case "ready": ready = true; foreach (var l in waiting) view.CoreWebView2.PostWebMessageAsJson(l); waiting.Clear(); Say(new { t = "covered", on = covered }); Say(new { t = "autostart", on = File.Exists(Link) }); Say(new { t = "looks", list = Looks }); ToEngine("{\"t\":\"hello\"}"); if (index == 0 && voice != null) { Say(new { t = "voice", on = true }); Say(new { t = "ears" }); } break;
                case "open": Open(str("path")); break;
                case "icon": var p = str("path"); Task.Run(() => { var d = IconOf(p); BeginInvoke((Action)(() => Say(new { t = "icon", path = p, data = d }))); }); break;
                case "bgfile": using (var f = new OpenFileDialog { Title = "Choose a background", Filter = "Pictures, videos and Wallpaper Engine projects|*.jpg;*.jpeg;*.png;*.webp;*.avif;*.gif;*.bmp;*.mp4;*.webm;project.json" }) if (f.ShowDialog() == DialogResult.OK) Say(new { t = "bgfile", path = f.FileName }); break;
                case "folder": using (var f = new FolderBrowserDialog { Description = "Choose a folder to work in" }) if (f.ShowDialog() == DialogResult.OK) Say(new { t = "folder", path = f.SelectedPath }); break;
                case "autostart": Autostart(q.ContainsKey("on") && (bool)q["on"]); break;
                case "hide": main.Toggle(); break;
                case "look": main.UseLook(str("name")); break;
                case "games": if (index == 0) { var play = q.ContainsKey("on") && (bool)q["on"]; if (!play) { var t = UseWatch(null, null, false, false); } Rise(play); Fit(); } break;
                case "reels": if (index == 0) { var on = q.ContainsKey("on") && (bool)q["on"]; UseReels(on, q.ContainsKey("sound") && (bool)q["sound"]).ContinueWith(x => Post(() => Say(new { t = "toast", text = "Reels could not open: " + x.Exception.GetBaseException().Message })), TaskContinuationOptions.OnlyOnFaulted); } break;
                case "watch": if (index == 0) UseWatch(str("id"), str("url"), q.ContainsKey("tv") && (bool)q["tv"], q.ContainsKey("keep") && (bool)q["keep"], q.ContainsKey("far") && (bool)q["far"]).ContinueWith(x => Post(() => Say(new { t = "toast", text = "That could not open: " + x.Exception.GetBaseException().Message })), TaskContinuationOptions.OnlyOnFaulted); break;
                case "discord": if (index == 0) { if (q.ContainsKey("tell")) { if (discord != null) discord.Again(); break; } UseDiscord(q.ContainsKey("on") ? (bool)q["on"] : discord == null || !discord.On, !q.ContainsKey("quiet")).ContinueWith(x => Post(() => Say(new { t = "toast", text = "Discord could not open: " + x.Exception.GetBaseException().Message })), TaskContinuationOptions.OnlyOnFaulted); } break;
                case "front": if (index == 0) { object pid; Front(q.TryGetValue("pid", out pid) && pid is int ? (int)pid : 0); } break;
                case "quit": main.Quit(); break;
                case "show": ToPage(json.Serialize(new { t = "show", part = str("part") })); break;
                case "voice": if (index == 0) UseVoice(q); break;
                case "speak": if (voice != null) voice.Speak(str("text")); break;
                case "hush": if (voice != null) voice.Hush(); break;
            }
        } catch (Exception x) { Say(new { t = "toast", text = x.Message }); }
    }
    Voice voice;
    void UseVoice(Dictionary<string, object> q) {
        if (voice != null) { voice.Dispose(); voice = null; } var on = (bool)q["on"];
        if (on) try { var t = Path.Combine(Data, "voice-test.wav"); voice = new Voice(o => Post(() => ToPage(json.Serialize(o))), ToEngineSafe, Path.Combine(Root, "ear"), dev && File.Exists(t) ? t : null); voice.Start(); } catch (Exception x) { if (voice != null) voice.Dispose(); voice = null; on = false; Say(new { t = "toast", text = "Voice could not start: " + x.Message }); }
        Say(new { t = "voice", on = on });
    }
    void ToEngineSafe(string line) { Post(() => ToEngine(line)); }
    static void Web(string u) { Uri x; if (Uri.TryCreate(u, UriKind.Absolute, out x) && (x.Scheme == "https" || x.Scheme == "http")) Process.Start(new ProcessStartInfo(x.AbsoluteUri) { UseShellExecute = true }); }
    static void Open(string p) {
        if (string.IsNullOrEmpty(p)) return;
        if (p.StartsWith("shell:AppsFolder\\")) Process.Start(new ProcessStartInfo("explorer.exe", "\"" + p.Replace("\"", "") + "\"") { UseShellExecute = true });
        else if (p.StartsWith("http")) Web(p);
        else if (System.Text.RegularExpressions.Regex.IsMatch(p, "^claude://claude\\.ai/epitaxy/[A-Za-z0-9_-]+$")) Process.Start(new ProcessStartInfo(p) { UseShellExecute = true });
        else if (File.Exists(p) || Directory.Exists(p)) Process.Start(new ProcessStartInfo(p) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(p) ?? "" });
        else throw new FileNotFoundException("That item is no longer there: " + p);
    }
    void ToEngine(string line) { if (index > 0) { main.ToEngine(line); return; } try { var b = Encoding.UTF8.GetBytes(line + "\n"); engine.StandardInput.BaseStream.Write(b, 0, b.Length); engine.StandardInput.BaseStream.Flush(); } catch { } }
    void StartEngine() {
        var i = new ProcessStartInfo("node", "\"" + Path.Combine(Root, "engine.mjs") + "\"") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = new UTF8Encoding(false), StandardErrorEncoding = new UTF8Encoding(false), WorkingDirectory = Data };
        i.EnvironmentVariables["WORKSTATION_DATA"] = Data;
        engine = new Process { StartInfo = i, EnableRaisingEvents = true };
        engine.OutputDataReceived += (s, a) => { if (!string.IsNullOrEmpty(a.Data) && a.Data[0] == '{') Post(() => ToPage(a.Data)); };
        engine.ErrorDataReceived += (s, a) => { if (!string.IsNullOrEmpty(a.Data)) try { File.AppendAllText(Path.Combine(Data, "engine.log"), DateTime.Now.ToString("s") + " " + a.Data + "\r\n"); } catch { } };
        var began = DateTime.Now;
        engine.Exited += (s, a) => Post(async () => {
            if (quitting) return; if ((DateTime.Now - began).TotalSeconds > 60) crashes = 0; // an update, not a crash: back at once Say(new { t = "engine", on = false });
            await Task.Delay(Math.Min(30000, 1000 << Math.Min(5, crashes++))); if (!quitting) { StartEngine(); ToEngine("{\"t\":\"hello\"}"); }
        });
        try { engine.Start(); engine.BeginOutputReadLine(); engine.BeginErrorReadLine(); } catch (Exception x) { Say(new { t = "toast", text = "The engine needs Node.js: " + x.Message }); }
    }
    void Post(Action a) { try { if (IsHandleCreated) BeginInvoke(a); } catch { } }

    // ---- icons, tray, start-up
    static string IconOf(string path) {
        IntPtr h = IntPtr.Zero;
        try {
            Win.IShellItemImageFactory f; Win.SHCreateItemFromParsingName(path, IntPtr.Zero, typeof(Win.IShellItemImageFactory).GUID, out f);
            if (f.GetImage(new Win.SIZE { cx = 64, cy = 64 }, 0, out h) != 0) return null;
            Win.BITMAP b; Win.GetObject(h, Marshal.SizeOf(typeof(Win.BITMAP)), out b); if (b.bpp != 32 || b.bits == IntPtr.Zero) return null;
            using (var raw = new Bitmap(b.width, b.height, b.stride, PixelFormat.Format32bppPArgb, b.bits)) using (var c = new Bitmap(raw)) using (var s = new MemoryStream()) {
                c.RotateFlip(RotateFlipType.RotateNoneFlipY); c.Save(s, ImageFormat.Png); return "data:image/png;base64," + Convert.ToBase64String(s.ToArray());
            }
        } catch { return null; } finally { if (h != IntPtr.Zero) Win.DeleteObject(h); }
    }
    static Icon Cube() {
        using (var b = new Bitmap(32, 32)) using (var g = Graphics.FromImage(b)) {
            g.SmoothingMode = SmoothingMode.AntiAlias; Func<float, float, PointF> p = (x, y) => new PointF(x, y);
            g.FillPolygon(new SolidBrush(Color.FromArgb(168, 236, 208)), new[] { p(16, 2), p(29, 9), p(16, 16), p(3, 9) });
            g.FillPolygon(new SolidBrush(Color.FromArgb(32, 122, 90)), new[] { p(3, 9), p(16, 16), p(16, 31), p(3, 23) });
            g.FillPolygon(new SolidBrush(Color.FromArgb(46, 184, 134)), new[] { p(29, 9), p(16, 16), p(16, 31), p(29, 23) });
            return Icon.FromHandle(b.GetHicon());
        }
    }
    // Each folder in app/looks is a complete screen over the same engine.
    static string LookFile { get { return Path.Combine(Data, "look.txt"); } }
    static string[] Looks { get { return Directory.GetDirectories(Path.Combine(Root, "looks")).Select(Path.GetFileName).Where(n => File.Exists(Path.Combine(Root, "looks", n, "index.html"))).ToArray(); } }
    static string Look { get { var l = File.Exists(LookFile) ? File.ReadAllText(LookFile).Trim() : ""; return Looks.Contains(l) ? l : Looks[0]; } }
    void UseLook(string l) {
        if (!Looks.Contains(l)) return; if (l != "games") { var t = UseWatch(null, null, false, false); } File.WriteAllText(LookFile, l); var n = count; main.Rise(l == "games"); Fit(); if (n == count) foreach (var d in Everyone) d.Turn();
    }
    static string Link { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Startup), "Workstation.lnk"); } }
    void Autostart(bool on) {
        if (on) { dynamic sh = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")); dynamic l = sh.CreateShortcut(Link); l.TargetPath = Application.ExecutablePath; l.WorkingDirectory = Root; l.Save(); }
        else if (File.Exists(Link)) File.Delete(Link);
        Say(new { t = "autostart", on = File.Exists(Link) });
    }
    void MakeTray() {
        var m = new ContextMenuStrip(); var show = new ToolStripMenuItem("Show normal desktop"); var auto = new ToolStripMenuItem("Start with Windows");
        show.Click += (s, a) => Toggle(); auto.Click += (s, a) => { try { Autostart(!File.Exists(Link)); } catch (Exception x) { MessageBox.Show(x.Message, "Workstation"); } };
        m.Opening += (s, a) => { show.Text = Visible ? "Show normal desktop" : "Show workstation"; auto.Checked = File.Exists(Link); };
        var looks = new ToolStripMenuItem("Look"); m.Opening += (s, a) => { looks.DropDownItems.Clear(); foreach (var l in Looks) { var n = l; looks.DropDownItems.Add(new ToolStripMenuItem(char.ToUpper(n[0]) + n.Substring(1), null, (x, y) => UseLook(n)) { Checked = n == Look }); } };
        looks.DropDownItems.Add("…"); m.Items.Add(show); m.Items.Add(looks); m.Items.Add(auto); m.Items.Add("Reload screen", null, (s, a) => { foreach (var d in Everyone) d.Turn(); }); m.Items.Add("Quit", null, (s, a) => Quit());
        tray = new NotifyIcon { Icon = Icon, Text = "Workstation", ContextMenuStrip = m, Visible = true }; tray.DoubleClick += (s, a) => Toggle();
    }
    void Toggle() { if (Visible) Hide(); else { Show(); StayOnDesktop(); } if (view != null) view.IsVisible = Visible; foreach (var d in sides) { d.Visible = Visible; if (d.view != null) d.view.IsVisible = Visible; } }
    void Quit() { quitting = true; if (voice != null) voice.Dispose(); tick.Stop(); if (tray != null) tray.Visible = false; try { engine.StandardInput.Close(); engine.WaitForExit(2500); } catch { } Application.Exit(); }

    /// Test hook, only with --dev: runs data/dev.js in the page, then saves the result and a picture.
    async Task Dev() {
        var f = Path.Combine(Data, "dev.js"); if (devBusy || !ready || !File.Exists(f)) return; devBusy = true;
        try { var js = File.ReadAllText(f); var view = js.StartsWith("//side") && sides.Count > 0 ? sides[0].view : this.view; File.Delete(f); if (js.Trim() == "//quit") { Quit(); return; } if (js.Trim() == "//split") { split = !split; Fit(); File.WriteAllText(Path.Combine(Data, "dev.out"), count + " screens, " + (1 + sides.Count) + " windows, main " + Bounds.Width + " wide"); return; }
            if (js.StartsWith("//cdp ")) { var c = js.Substring(6).Trim(); File.WriteAllText(Path.Combine(Data, "dev.out"), await view.CoreWebView2.CallDevToolsProtocolMethodAsync(c.Split(' ')[0], c.Contains(' ') ? c.Substring(c.IndexOf(' ') + 1) : "{}")); return; }
            if (js.StartsWith("//watch")) { File.WriteAllText(Path.Combine(Data, "dev.out"), watch == null ? "no watch" : await watch.Test(js, Path.Combine(Data, "dev.png"))); return; }
            if (js.StartsWith("//discord")) { File.WriteAllText(Path.Combine(Data, "dev.out"), discord == null ? "no discord" : await discord.Test(js, Path.Combine(Data, "dev.png"))); return; }
            if (js.StartsWith("//reels")) { File.WriteAllText(Path.Combine(Data, "dev.out"), reels == null ? "no reels" : await reels.Test(js, Path.Combine(Data, "dev.png"))); return; }
            var r = await view.CoreWebView2.ExecuteScriptAsync(js); await Task.Delay(900);
            using (var s = File.Create(Path.Combine(Data, "dev.png"))) await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, s);
            File.WriteAllText(Path.Combine(Data, "dev.out"), r);
        } catch (Exception x) { File.WriteAllText(Path.Combine(Data, "dev.out"), "ERR " + x); } finally { devBusy = false; }
    }

    [STAThread] static void Main(string[] args) {
        bool first; using (var one = new Mutex(true, "Local\\ClaudeWorkstation", out first)) {
            if (!first) { MessageBox.Show("Workstation is already running. Its cube icon is by the clock.", "Workstation"); return; }
            split = args.Contains("--split"); Application.EnableVisualStyles(); var d = new Desk(args.Contains("--dev")); Application.Run(d);
        }
    }
}
