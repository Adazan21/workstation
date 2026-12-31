// The desktop window: a borderless page pinned just above the wallpaper and below every other window.
// It hosts the screen (app/looks) and relays its messages to the engine (app/engine.mjs) over private pipes. This window opens no network port;
// the engine opens one, for its file viewer (app/viewer.mjs): on 127.0.0.1 only, serving only files that were shown, each behind a random key.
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
    [StructLayout(LayoutKind.Sequential)] public struct POWER { public byte ac, battery, percent, saver; public int life, full; }
    [DllImport("kernel32")] public static extern bool GetSystemPowerStatus(out POWER p);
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
    CoreWebView2Controller view; Process engine; NotifyIcon tray; Win.WinEvent hook; Nudge nudge; static readonly uint Me = (uint)Process.GetCurrentProcess().Id;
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
        bool c = !Visible || (dock != null && dock.On && dock.Full) || (discord != null && discord.Full && discord.Framed) || (browser != null && browser.Covers && browser.Framed); var a = Bounds; int cloaked; // an app docked full screen (or Discord or the browser filling it) covers the scene: it rests
        for (var h = Win.GetTopWindow(IntPtr.Zero); !c && h != IntPtr.Zero && h != Handle; h = Win.GetWindow(h, 2)) {
            if (!Win.IsWindowVisible(h) || Win.IsIconic(h) || Win.IsDesktop(h)) continue;
            int ex = Win.GetWindowLong(h, -20);
            if ((ex & 0x20) != 0) continue; // click-through overlays
            if ((ex & 0x08000080) == 0x08000080) continue; // no-activate tool windows: game and GPU overlays (NVIDIA's CEF-OSC-WIDGET), tooltips. They never take focus, so they never really cover the scene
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
        if (index == 0) { SystemEvents.DisplaySettingsChanged += (s, a) => Post(Fit); SystemEvents.UserPreferenceChanged += (s, a) => Post(Fit); SystemEvents.PowerModeChanged += (s, a) => Post(() => { foreach (var d in Everyone) d.Say(d.Power()); }); /* plugged in or out, Energy saver on or off */ }
        tick.Tick += async (s, a) => { StayOnDesktop(); CheckCovered(); if (nudge != null) nudge.Tick(); if (dev && index == 0) await Dev(); }; tick.Start();
        try {
            env = index > 0 ? main.env : await MakeEnv();
            await MakeView();
        } catch (Exception x) { if (index > 0 || quitting) return; MessageBox.Show("The desktop could not start its display: " + x.Message, "Workstation"); Quit(); return; }
        if (index > 0) return; StartEngine(); Fit();
    }
    /// The browser behind every page (the desktop's, Discord's and the web browser's, each in a profile of its own). It never signs in with the Windows
    /// account by itself. Extensions are allowed so the web browser (Browser.cs) can add one from a folder; the desktop's own profile has none. If the
    /// browser left over from a moment ago (a restart) was started without them, it is used as it is, and the web browser simply offers none this time.
    static async Task<CoreWebView2Environment> MakeEnv() {
        var dir = Path.Combine(Data, "browser");
        try { var o = new CoreWebView2EnvironmentOptions(); o.AllowSingleSignOnUsingOSPrimaryAccount = false; o.AreBrowserExtensionsEnabled = true; var e = await CoreWebView2Environment.CreateAsync(null, dir, o); Browser.Extensions = true; return e; } catch { }
        var plain = new CoreWebView2EnvironmentOptions(); plain.AllowSingleSignOnUsingOSPrimaryAccount = false; Browser.Extensions = false; return await CoreWebView2Environment.CreateAsync(null, dir, plain);
    }
    /// The page itself: made when the window opens, and made again if the browser behind every page stops (see Revive).
    async Task MakeView() {
        var made = await env.CreateCoreWebView2ControllerAsync(Handle); if (quitting) { made.Close(); return; } view = made;
        view.DefaultBackgroundColor = BackColor; view.Bounds = ClientRectangle;
        var w = view.CoreWebView2; var o = w.Settings;
        o.AreDevToolsEnabled = dev; o.IsStatusBarEnabled = false; o.IsZoomControlEnabled = false; o.AreHostObjectsAllowed = false; o.IsPasswordAutosaveEnabled = false; o.IsGeneralAutofillEnabled = false; o.AreBrowserAcceleratorKeysEnabled = false;
        w.SetVirtualHostNameToFolderMapping("workstation.local", Path.Combine(Root, "looks"), CoreWebView2HostResourceAccessKind.Deny);
        var bgs = Path.Combine(Directory.GetParent(Root).FullName, "backgrounds"); Directory.CreateDirectory(bgs); w.SetVirtualHostNameToFolderMapping("backgrounds.local", bgs, CoreWebView2HostResourceAccessKind.Allow);
        var steam = Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath", null) as string; // pictures of your games, straight from Steam's own folders
        if (steam != null) foreach (var x in new[] { new[] { "steamart.local", @"appcache\librarycache" }, new[] { "steamface.local", @"config\avatarcache" } }) { var d = Path.Combine(steam, x[1]); if (Directory.Exists(d)) w.SetVirtualHostNameToFolderMapping(x[0], d, CoreWebView2HostResourceAccessKind.Allow); }
        w.NavigationStarting += (s, a) => { if (!a.Uri.StartsWith(Origin)) { a.Cancel = true; OpenLink(a.Uri); } else if (index == 0) discordFrame = browserFrame = false; }; /* a new page: Discord and the browser are framed again once it says it draws their panels (dock.js) */
        w.NewWindowRequested += (s, a) => { a.Handled = true; OpenLink(a.Uri); };
        w.PermissionRequested += (s, a) => a.State = CoreWebView2PermissionState.Deny;
        w.WebMessageReceived += OnPage;
        w.ProcessFailed += (s, a) => { if (a.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) { ready = false; w.Reload(); } else if (a.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) main.Post(main.Revive); };
        try { if (index == 0) await w.CallDevToolsProtocolMethodAsync("Network.clearBrowserCache", "{}"); } catch { } // or an updated file could go on showing its old self; sign-ins are kept
        try { await w.CallDevToolsProtocolMethodAsync("Network.enable", "{}"); await w.CallDevToolsProtocolMethodAsync("Network.setCacheDisabled", "{\"cacheDisabled\":true}"); } catch { } // a live update reloads the page: without this it can mix a new file with a remembered old one, and nothing draws
        w.Navigate(Page);
    }
    /// The browser behind every page stopped, so all of them went with it: make the browser and the pages again.
    /// At most three times in ten minutes, each with a few tries, so it can never go round in circles.
    int revived; DateTime revivedAt; bool reviving;
    async void Revive() {
        if (quitting || reviving) return; if ((DateTime.Now - revivedAt).TotalMinutes > 10) revived = 0;
        if (revived >= 3) { if (tray != null) tray.ShowBalloonTip(15000, "Workstation", "The display stopped again and was not restarted. Quit Workstation from this icon and start it again.", ToolTipIcon.Warning); return; }
        reviving = true; revived++; revivedAt = DateTime.Now;
        try {
            foreach (var d in Everyone) { d.ready = false; var v = d.view; d.view = null; try { if (v != null) v.Close(); } catch { } }
            foreach (var x in new IDisposable[] { reels, discord, browser, watch, site }) try { if (x != null) x.Dispose(); } catch { } reels = null; discord = null; browser = null; watch = null; site = null; // they lived in the same browser; they are made again when next opened (the web browser's tabs come back)
            for (int i = 0; ; i++) { await Task.Delay(1000 << i); if (quitting) return; try { env = await MakeEnv(); break; } catch { if (i >= 3) throw; } }
            foreach (var d in Everyone) { d.env = env; await d.MakeView(); }
            Lay(); Fit();
        } catch (Exception x) { if (tray != null) tray.ShowBalloonTip(15000, "Workstation", "The display stopped and could not be restarted: " + x.Message, ToolTipIcon.Warning); }
        finally { reviving = false; }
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
        var all = c; Rectangle docked = Rectangle.Empty, dc = Rectangle.Empty, bc = Rectangle.Empty; /* an app's own window (Dock.cs), Discord (Discord.cs) and the web browser (Browser.cs): beside the desktop, or over it. The page keeps covering their places, to draw the glass round them */
        bool aFull = dock != null && dock.On && dock.Full, bOn = browser != null && browser.On && browserFrame, bFull = bOn && browser.Full && !aFull, dOn = discord != null && discord.On, dFull = dOn && discordFrame && discord.Full && !aFull && !bFull; /* Discord on the far right, then the browser; filled, one takes what a docked app leaves. A page with no panel: Discord's plain strip */
        if (dOn && !dFull) { var w = discordFrame ? DockHost.Wide(wideDiscord, Discord.Width(c.Width, DeviceDpi), discord.Extra, c.Width, DeviceDpi) : Discord.Width(c.Width, DeviceDpi); dc = new Rectangle(c.Right - w, 0, w, c.Height); c.Width -= w; if (!discordFrame) all = c; }
        if (bOn && !bFull) { var w = DockHost.Wide(wideBrowser, Browser.Width(c.Width), browser.Extra, c.Width, DeviceDpi); bc = new Rectangle(c.Right - w, 0, w, c.Height); c.Width -= w; }
        if (dock != null && dock.On) { if (dock.Full) docked = c; else { var w = DockHost.Wide(wideDock, DockHost.Width(c.Width), wideDock > 0 ? dock.Column : dock.Extra, c.Width, DeviceDpi, dock.Floor); docked = new Rectangle(c.Right - w, 0, w, c.Height); c.Width -= w; } }
        if (dFull) dc = c; if (bFull) bc = c;
        if (site != null && site.On) { if (site.Full) { var k = (int)(44 * DeviceDpi / 96.0); site.Place(new Rectangle(c.X + k, c.Y, c.Width - k, c.Height)); } else { var w = WebPane.Width(c.Width); site.Place(new Rectangle(c.Right - w, 0, w, c.Height)); c.Width -= w; } }
        var vb = docked.IsEmpty && bc.IsEmpty && (dc.IsEmpty || !discordFrame) ? c : all; if (view != null && view.Bounds != vb) view.Bounds = vb; if (watch != null) watch.Place(c);
        var free = aFull || dFull || bFull ? vb.Width : c.Right - vb.X; if (!docked.IsEmpty) dock.Place(docked, vb, free); if (discord != null) discord.Place(dc, vb, free, discordFrame); if (browser != null) browser.Place(bc, vb, free, browserFrame); /* last: they tell the page where the panels go and how much the desktop keeps */
    }
    /// You dragged a panel's edge ({t:'dock.wide', id: discord|browser|dock, w, live}): its width in 96-dpi pixels, 0 for its usual one. live: still dragging.
    /// The page keeps the widths and sends them again when it loads. Nothing here opens a panel.
    int wideDiscord, wideBrowser, wideDock;
    void Widen(string id, int w, bool live) {
        w = Math.Max(0, Math.Min(8000, w)); if (id == "discord") wideDiscord = w; else if (id == "browser") wideBrowser = w; else if (id == "dock") wideDock = w; else return;
        DockHost.Live = live; Lay();
    }
    Discord discord; bool discordFrame; // beside whatever is on screen: the desktop, game mode or a film. discordFrame: the page draws its glass panel (dock.js)
    async Task UseDiscord(bool on, bool focus) {
        if (!on && discord == null) return; if (discord == null) discord = new Discord(this, Own, OpenLink, Lay, discordFrame);
        var t = discord.Show(env, on, focus); Lay(); await t; Lay(); if (!on && view != null) { if (watch != null && watch.On) watch.Focus(); else view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }
    }
    /// The first-run setup asks whether Discord is signed in without opening it: made out of sight, asked, and let go again unless it was opened meanwhile.
    async void PeekDiscord() {
        var fresh = discord == null; if (fresh) discord = new Discord(this, Own, OpenLink, Lay, discordFrame); var d = discord;
        try { await d.Peek(env); } catch (Exception x) { Say(new { t = "discord", on = d.On, count = 0, signed = (bool?)null, why = x.GetBaseException().Message }); }
        if (fresh && discord == d && !d.On) { discord = null; try { d.Forget(); } catch { } }
    }
    void QuitDiscord() { if (discord == null) return; var d = discord; discord = null; d.Quit(); Lay(); if (view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); } /* the header's Quit Discord: it closes fully, a call ends */
    /// One of Tiffany's Discord tools (app/studio/discord.mjs), passed on by the page: the answer goes straight back to the engine. The rules are in Discord.cs:
    /// a stale request never runs, and go, draft and a picture bring the panel up without moving the keyboard into it.
    async void DiscordDo(Dictionary<string, object> q) {
        var rid = q.ContainsKey("rid") ? q["rid"] as string : null; if (rid == null || rid.Length > 64) return; string r;
        try { var op = q.ContainsKey("op") ? q["op"] as string : null; if (Discord.Stale(q)) r = Discord.Bad("old"); else { if ((op == "go" || op == "draft" || op == "snap") && (discord == null || !discord.On)) await UseDiscord(true, false); r = discord == null ? Discord.Bad("closed") : await discord.Do(q); } }
        catch (Exception x) { r = json.Serialize(new { bad = "page", text = x.Message }); }
        ToEngine("{\"t\":\"discord.done\",\"rid\":" + json.Serialize(rid) + ",\"r\":" + r + "}");
    }
    /// The desktop's own web browser (Browser.cs): tabs, Tiffany and a blocker, in the glass panel the page draws (dock.js, browser.js). browserFrame: this page draws it.
    /// links: where links go, from Settings: "tiffany" (this browser), "brave" or "default" (Windows' own choice); null until you choose: as before.
    Browser browser; bool browserFrame; string links;
    async Task UseBrowser(bool on, bool focus, string url = null) {
        if (!on && browser == null) return;
        if (on && !browserFrame) { if (url != null) Elsewhere(url); return; } /* this page draws no browser panel (the standalone game mode): a link goes to your other browser instead */
        if (browser == null) browser = new Browser(this, Own, ToEngine, Lay, () => { if (view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }, Elsewhere, Path.Combine(Data, "browsing"), browserFrame);
        var t = browser.Show(env, on, focus, url); Lay(); await t; Lay(); if (!on && view != null) { if (watch != null && watch.On) watch.Focus(); else view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }
    }
    void QuitBrowser() { if (browser == null) return; var b = browser; browser = null; b.Quit(); Lay(); if (view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); } /* the header's Quit browser: every tab is let go; they come back next time */
    /// One of Tiffany's browser tools (app/studio/browser.mjs), passed on by the page: the answer goes straight back to the engine. The rules are in Browser.cs:
    /// a stale request never runs, and go, click, type and a picture bring the panel up without moving the keyboard into it.
    async void BrowserDo(Dictionary<string, object> q) {
        var rid = q.ContainsKey("rid") ? q["rid"] as string : null; if (rid == null || rid.Length > 64) return; string r;
        try { var op = q.ContainsKey("op") ? q["op"] as string : null; if (Browser.Stale(q)) r = Browser.Bad("old"); else if (!browserFrame) r = Browser.Bad("noframe"); else { if ((op == "go" || op == "click" || op == "type" || op == "snap") && (browser == null || !browser.On)) await UseBrowser(true, false); r = browser == null ? Browser.Bad("closed") : await browser.Do(q); } }
        catch (Exception x) { r = json.Serialize(new { bad = "page", text = x.Message }); }
        ToEngine("{\"t\":\"browser.done\",\"rid\":" + json.Serialize(rid) + ",\"r\":" + r + "}");
    }
    /// A link meant for "your browser" (Open in your browser, a link out of Discord or a chat once you have chosen, a site you asked for out loud): where
    /// Settings says. Brave is used if it is on this PC, otherwise the default browser.
    void Route(string u) {
        if (main != this) { main.Route(u); return; }
        if (links == "tiffany" && Browser.Fine(u) && env != null && browserFrame) { UseBrowser(true, true, u).ContinueWith(x => Post(() => Web(u)), TaskContinuationOptions.OnlyOnFaulted); return; }
        Elsewhere(u);
    }
    void Elsewhere(string u) { if (links == "brave" && Browser.OpenBrave(u)) return; Web(u); } /* Brave if you chose it and it is here; otherwise (and until you choose) Windows' default browser, as before */
    /// A web page inside the desktop: docked on the right with the desktop moved over, or filling the screen but for a strip with the way back.
    WebPane site;
    async Task UseSite(string url, bool? full, bool? on = null, string go = null) {
        if (on == false) { if (site != null && site.On) { site.Hide(); Lay(); if (view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); } return; }
        if (go != null) { if (site != null) site.Go(go); return; } if (site == null) { if (url == null) return; site = new WebPane(this, Own); }
        var t = site.Show(env, url, full); Lay(); await t; Lay();
    }
    /// A program's own window (Blender, the Godot editor...) inside the desktop: docked on the right, or over the desktop, in a glass panel the page draws round it. See Dock.cs.
    DockHost dock;
    void UseDock(int pid, string mode, string name) { if (dock == null) { if (mode == "off") return; dock = new DockHost(this, Own, Lay); } var t = dock.Use(pid, mode, name); }
    /// links clicked on the desktop (and links out of Discord): once you have chosen in Settings (Open links in), there; until then as before: inside the
    /// desktop on the main screen, and anything that is not a web page or file to Windows
    void OpenLink(string u) { if (main.links != null) { Route(u); return; } if (index == 0 && WebPane.Fine(u) && env != null) UseSite(u, null).ContinueWith(x => Post(() => Web(u)), TaskContinuationOptions.OnlyOnFaulted); else Web(u); }
    Watch watch; // streaming, inside the desktop
    async Task UseWatch(string id, string url, bool tv, bool keep, bool far = false) {
        if (url == null) { if (watch != null && watch.On) { await watch.Hide(); if (view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); } return; }
        if (watch == null) watch = new Watch(this, l => { Own(l); if (l.Contains("false") && view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }); Lay(); await watch.Show(env, id, url, tv, keep, far);
    }
    async Task UseReels(bool on, bool sound) {
        if (!on && reels == null) return; if (reels == null) reels = new Reels(this, Web, dev && File.Exists(Path.Combine(Data, "reels-test.txt")) ? File.ReadAllText(Path.Combine(Data, "reels-test.txt")).Trim() : "https://www.instagram.com/reels/");
        var t = reels.Show(env, on, sound); Lay(); await t; Lay();
    }
    protected override void OnActivated(EventArgs e) { base.OnActivated(e); if (discord != null && discord.Under(Cursor.Position)) discord.Focus(); else if (browser != null && browser.Under(Cursor.Position)) browser.Focus(); else if (view != null && (watch == null || !watch.On)) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }

    // ---- page and engine
    void ToPage(string line) { foreach (var d in Everyone) d.Own(line); }
    void Own(string line) { if (view == null || !ready) { if (waiting.Count < 400) waiting.Add(line); return; } view.CoreWebView2.PostWebMessageAsJson(line); }
    void Say(object o) { Own(json.Serialize(o)); }
    /// On battery, or with Energy saver on, a laptop's Auto graphics draws lighter (gfx.js). A PC with no battery is never "on battery" or "saving".
    object Power() { Win.POWER p; if (!Win.GetSystemPowerStatus(out p)) return new { t = "power" }; return new { t = "power", battery = p.ac == 0 && (p.battery & 128) == 0, saver = p.saver == 1 && (p.battery & 128) == 0 }; }
    void OnPage(object s, CoreWebView2WebMessageReceivedEventArgs a) {
        if (!a.Source.StartsWith(Origin)) return;
        var m = a.TryGetWebMessageAsString(); if (string.IsNullOrEmpty(m)) return;
        if (m[0] == 'E') { if (m.Contains("\"games.")) Win.AllowSetForegroundWindow(-1); ToEngine(m.Substring(1)); return; }
        var q = json.Deserialize<Dictionary<string, object>>(m.Substring(1)); Func<string, string> str = k => q.ContainsKey(k) ? q[k] as string : null;
        try {
            switch (str("t")) {
                case "ready": ready = true; foreach (var l in waiting) view.CoreWebView2.PostWebMessageAsJson(l); waiting.Clear(); Say(new { t = "covered", on = covered }); Say(new { t = "autostart", on = File.Exists(Link) }); Say(new { t = "looks", list = Looks }); Say(Power()); ToEngine("{\"t\":\"hello\"}"); if (index == 0 && voice != null) { Say(new { t = "voice", on = true }); Say(new { t = "ears" }); } break;
                case "open": { var op = str("path"); if (op != null && op.StartsWith("http")) Route(op); else Open(op); } break; /* a web address goes where Settings says links go */
                case "icon": var p = str("path"); Task.Run(() => { var d = IconOf(p); BeginInvoke((Action)(() => Say(new { t = "icon", path = p, data = d }))); }); break;
                case "bgfile": using (var f = new OpenFileDialog { Title = "Choose a background", Filter = "Pictures, videos and Wallpaper Engine projects|*.jpg;*.jpeg;*.png;*.webp;*.avif;*.gif;*.bmp;*.mp4;*.webm;project.json" }) if (f.ShowDialog() == DialogResult.OK) Say(new { t = "bgfile", path = f.FileName }); break;
                case "folder": using (var f = new FolderBrowserDialog { Description = "Choose a folder to work in" }) if (f.ShowDialog() == DialogResult.OK) Say(new { t = "folder", path = f.SelectedPath }); break;
                case "autostart": Autostart(q.ContainsKey("on") && (bool)q["on"]); break;
                case "hide": main.Toggle(); break;
                case "look": main.UseLook(str("name")); break;
                case "games": if (index == 0) { var play = q.ContainsKey("on") && (bool)q["on"]; if (!play) { var t = UseWatch(null, null, false, false); } Rise(play); Fit(); } break;
                case "reels": if (index == 0) { var on = q.ContainsKey("on") && (bool)q["on"]; UseReels(on, q.ContainsKey("sound") && (bool)q["sound"]).ContinueWith(x => Post(() => Say(new { t = "toast", text = "Reels could not open: " + x.Exception.GetBaseException().Message })), TaskContinuationOptions.OnlyOnFaulted); } break;
                case "watch": if (index == 0) UseWatch(str("id"), str("url"), q.ContainsKey("tv") && (bool)q["tv"], q.ContainsKey("keep") && (bool)q["keep"], q.ContainsKey("far") && (bool)q["far"]).ContinueWith(x => Post(() => Say(new { t = "toast", text = "That could not open: " + x.Exception.GetBaseException().Message })), TaskContinuationOptions.OnlyOnFaulted); break;
                case "site": if (index == 0) { if (q.ContainsKey("esc")) WebPane.EscOut = q["esc"] is bool && (bool)q["esc"]; /* the setup: Esc inside the page is its */ if (q.ContainsKey("out")) { if (site != null && site.Url != null) Route(site.Url); break; } if (q.ContainsKey("tell")) { if (site != null) site.Again(); break; } UseSite(str("url"), q.ContainsKey("full") ? (bool?)(bool)q["full"] : null, q.ContainsKey("on") ? (bool?)(bool)q["on"] : null, str("go")).ContinueWith(x => Post(() => Say(new { t = "toast", text = "That page could not open: " + x.Exception.GetBaseException().Message })), TaskContinuationOptions.OnlyOnFaulted); } break;
                case "dock.room": if (index == 0 && dock != null) { object rw; dock.Room(q.TryGetValue("w", out rw) && rw is int ? (int)rw : 0); } break; /* the page's Ask column opened (its width) or closed (0): the app makes room */
                case "dock.wide": if (index == 0) { object ww; Widen(str("id"), q.TryGetValue("w", out ww) && ww is int ? (int)ww : 0, q.ContainsKey("live") && q["live"] is bool && (bool)q["live"]); } break;
                case "dock.focus": if (index == 0 && dock != null) dock.Focus(); break; /* the keyboard back to the docked app */
                case "dock": if (index == 0) { if (q.ContainsKey("tell")) { if (dock != null) dock.Again(); break; } object dp; UseDock(q.TryGetValue("pid", out dp) && dp is int ? (int)dp : 0, str("mode"), str("name")); } break; /* {t:'dock', pid, mode: side|full|off, name}; it answers {t:'dock', pid, mode, name, on} */
                case "discord.tint": if (index == 0 && discord != null) discord.Tint(q.ContainsKey("tint") ? q["tint"] as string : null); break; /* its own message, so older builds simply ignore it */
                case "discord.do": if (index == 0) DiscordDo(q); break; /* a Tiffany tool asks Discord something (Discord.cs holds the rules) */
                case "discord": if (index == 0) { if (q.ContainsKey("frame")) { discordFrame = true; if (discord != null) Lay(); break; } /* this page draws Discord's glass panel */ if (q.ContainsKey("esc")) Discord.EscOut = q["esc"] is bool && (bool)q["esc"]; /* the setup: Esc inside Discord is its (sent with tell, which an older window only answers) */ if (q.ContainsKey("peek")) { PeekDiscord(); break; } /* signed in or not, found out of sight */ if (q.ContainsKey("quit")) { QuitDiscord(); break; } if (discord != null && discord.Use(q)) break; /* side/full, Tiffany's column, the keyboard back */ if (discord != null && discord.Framed != discordFrame) Lay(); if (q.ContainsKey("tint")) { if (discord != null) discord.Tint(q["tint"] as string); break; } if (q.ContainsKey("tell")) { if (discord != null) discord.Again(); break; } UseDiscord(q.ContainsKey("on") ? (bool)q["on"] : discord == null || !discord.On, !q.ContainsKey("quiet")).ContinueWith(x => Post(() => Say(new { t = "toast", text = "Discord could not open: " + x.Exception.GetBaseException().Message })), TaskContinuationOptions.OnlyOnFaulted); } break;
                case "browser.do": if (index == 0) BrowserDo(q); break; /* a Tiffany tool asks the browser something (Browser.cs holds the rules) */
                case "link": if (index == 0) Route(str("url")); break; /* a link for your browser, from the engine (a site you asked for out loud) */
                case "browser": if (index == 0) { if (q.ContainsKey("frame")) { browserFrame = true; if (browser != null) Lay(); break; } /* this page draws the browser's glass panel */
                    if (q.ContainsKey("set")) { var st = q["set"] as Dictionary<string, object>; if (st != null) { object lk; if (st.TryGetValue("links", out lk)) links = lk as string == "tiffany" || lk as string == "brave" || lk as string == "default" ? (string)lk : null; Browser.Settle(st); if (browser != null) browser.Settled(); } break; } /* Settings: links, search engine, blocker */
                    if (q.ContainsKey("quit")) { QuitBrowser(); break; } if (q.ContainsKey("tell")) { if (browser != null) browser.Again(); else Own("{\"t\":\"browser\",\"on\":false,\"n\":0}"); break; }
                    if (browser != null && browser.Use(q)) break; /* tabs, the address bar, find, zoom, the shield, downloads, a confirm card's answer... */
                    UseBrowser(q.ContainsKey("on") ? (bool)q["on"] : browser == null || !browser.On, !q.ContainsKey("quiet"), q.ContainsKey("url") ? Browser.Address(q["url"] as string) : null).ContinueWith(x => Post(() => Say(new { t = "toast", text = "The browser could not open: " + x.Exception.GetBaseException().Message })), TaskContinuationOptions.OnlyOnFaulted); } break;
                case "front": if (index == 0) { object pid; Front(q.TryGetValue("pid", out pid) && pid is int ? (int)pid : 0); } break;
                case "restart": main.Restart(); break; case "quit": main.Quit(); break;
                case "show": ToPage(json.Serialize(new { t = "show", part = str("part") })); break;
                case "voice": if (index == 0) UseVoice(q); break;
                case "mics": Say(new { t = "mics", list = Voice.Mics(), chosen = Voice.Chosen }); break;
                case "speak": { object rt; var rate = q.TryGetValue("rate", out rt) && rt is int ? (int)rt : 1; if (voice != null) voice.Speak(str("text"), str("voice"), rate); else if (q.ContainsKey("preview")) Voice.Alone(str("text"), str("voice"), rate); } break; /* voice: one of Windows' voices, chosen in Settings; preview: Settings plays it even with voice control off */
                case "hush": if (voice != null) voice.Hush(); Voice.HushAlone(); break;
                case "speaking": if (voice != null) voice.Quiet(q.ContainsKey("on") && (bool)q["on"]); break; /* her own voice plays in the page: the microphone hears silence meanwhile */
                case "voices": Say(new { t = "voices", list = Voice.Voices() }); break; /* Windows' voices, for Settings */
            }
        } catch (Exception x) { Say(new { t = "toast", text = x.Message }); }
    }
    Voice voice;
    void UseVoice(Dictionary<string, object> q) {
        if (voice != null) { voice.Dispose(); voice = null; } var on = (bool)q["on"]; Voice.Chosen = q.ContainsKey("mic") ? q["mic"] as string : null; /* the microphone chosen in the setup or Settings, by name */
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
        var log = Path.Combine(Data, "engine.log"); string last = null; // the engine's last error line, to say why it stopped
        try { if (File.Exists(log) && new FileInfo(log).Length > 5 << 20) { var old = Path.Combine(Data, "engine.old.log"); File.Delete(old); File.Move(log, old); } } catch { } // over 5 MB: it starts again, one old copy is kept
        var own = Path.Combine(Directory.GetParent(Root).FullName, "node"); var ownNode = Path.Combine(own, "node.exe"); // the installer's own Node.js, when there is no Node.js on PATH
        var i = new ProcessStartInfo(File.Exists(ownNode) ? ownNode : "node", "\"" + Path.Combine(Root, "engine.mjs") + "\"") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = new UTF8Encoding(false), StandardErrorEncoding = new UTF8Encoding(false), WorkingDirectory = Data };
        i.EnvironmentVariables["WORKSTATION_DATA"] = Data;
        if (File.Exists(ownNode)) i.EnvironmentVariables["PATH"] = own + ";" + (i.EnvironmentVariables["PATH"] ?? ""); // so anything the engine starts finds node and npm too
        engine = new Process { StartInfo = i, EnableRaisingEvents = true };
        engine.OutputDataReceived += (s, a) => { if (string.IsNullOrEmpty(a.Data) || a.Data[0] != '{') return; var l = a.Data; if (l.StartsWith("{\"t\":\"notify\"")) Post(() => { if (nudge != null) nudge.Heard(l); }); /* a chat is done or needs you: a Windows note (Notify.cs) */ else Post(() => ToPage(l)); };
        engine.ErrorDataReceived += (s, a) => { if (string.IsNullOrEmpty(a.Data)) return; if (a.Data.Contains("Error") || a.Data.Contains("ERR_")) last = a.Data.Trim(); try { File.AppendAllText(log, DateTime.Now.ToString("s") + " " + a.Data + "\r\n"); } catch { } };
        var began = DateTime.Now;
        engine.Exited += (s, a) => Post(async () => {
            if (quitting) return; int code = 0; try { code = ((Process)s).ExitCode; } catch { }
            if ((DateTime.Now - began).TotalSeconds > 60) crashes = 0; // an update, not a crash: back at once
            var wait = Math.Min(30000, 1000 << Math.Min(5, crashes++)); string why = null; // no reason: it restarted on purpose, for an update
            if (code != 0 || crashes > 1) why = (crashes > 2 ? "The engine keeps stopping" : "The engine stopped") + (last != null ? ": " + (last.Length > 200 ? last.Substring(0, 200) + "…" : last) : code != 0 ? " (exit code " + code + ")" : "") + ". Starting it again in " + wait / 1000 + " s.";
            ToPage(json.Serialize(new { t = "engine", on = false, why = why }));
            await Task.Delay(wait); if (!quitting) { StartEngine(); ToEngine("{\"t\":\"hello\"}"); }
        });
        try { engine.Start(); engine.BeginOutputReadLine(); engine.BeginErrorReadLine(); }
        catch (Exception x) { Say(new { t = "toast", text = "The engine needs Node.js: " + x.Message }); ToPage(json.Serialize(new { t = "engine", on = false, why = "The engine could not start, because Node.js could not be started: " + x.Message + ". Install Node.js 20 or newer, then start Workstation again." })); }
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
    static string Look { get { var l = File.Exists(LookFile) ? File.ReadAllText(LookFile).Trim() : ""; var all = Looks; return all.Contains(l) ? l : all.Contains("jarvis") ? "jarvis" : all[0]; } }
    static readonly string[][] Offered = { new[] { "jarvis", "Desktop" }, new[] { "games", "Game mode" } }; // the looks people are offered; the others stay for testing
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
        var looks = new ToolStripMenuItem("Look"); m.Opening += (s, a) => { looks.DropDownItems.Clear(); var all = Looks; var now = Look; foreach (var o in Offered) { var n = o[0]; if (all.Contains(n)) looks.DropDownItems.Add(new ToolStripMenuItem(o[1], null, (x, y) => UseLook(n)) { Checked = n == now }); } };
        looks.DropDownItems.Add("…"); m.Items.Add(show); m.Items.Add(looks); m.Items.Add(auto); m.Items.Add("Reload screen", null, (s, a) => { foreach (var d in Everyone) d.Turn(); }); m.Items.Add("Restart", null, (s, a) => ToPage("{\"t\":\"restart.ask\"}")); /* the screen asks first if chats are still working */ m.Items.Add("Quit", null, (s, a) => Quit());
        tray = new NotifyIcon { Icon = Icon, Text = "Workstation", ContextMenuStrip = m, Visible = true }; tray.DoubleClick += (s, a) => Toggle();
        nudge = new Nudge(tray, Icon, Looking, Reveal);
    }
    /// You are looking at the desktop: it is shown, nothing covers it, and the keyboard is with it (or with the wallpaper or taskbar under it). Game mode counts while it is in front.
    bool Looking() {
        if (!Visible) return false; var h = Nudge.Front(); if (h == IntPtr.Zero) return !covered;
        if (Nudge.PidOf(h) == Me) return Up || !covered;
        var c = Win.ClassOf(h); return !Up && !covered && (Win.IsDesktop(h) || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd");
    }
    /// A note about a chat was clicked: the desktop comes forward (what covers it goes down to the taskbar, a game included) with that chat open.
    void Reveal(string id) {
        if (!Visible) Toggle(); if (Up) Win.Raise(Handle); else Nudge.Clear(Bounds, Handle, Me);
        Activate(); ToPage(json.Serialize(new { t = "chat.show", id = id }));
    }
    void Toggle() { if (Visible) Hide(); else { Show(); StayOnDesktop(); } if (view != null) view.IsVisible = Visible; foreach (var d in sides) { d.Visible = Visible; if (d.view != null) d.view.IsVisible = Visible; } }
    public bool Restarting; public void Restart() { Restarting = true; Quit(); } // closes like Quit, then Main starts a fresh copy
    void Quit() { quitting = true; if (dock != null) dock.Dispose(); /* a docked app gets its own frame back */ if (browser != null) try { browser.Dispose(); } catch { } /* its tabs are kept for next time */ if (voice != null) voice.Dispose(); tick.Stop(); if (tray != null) tray.Visible = false; try { engine.StandardInput.Close(); engine.WaitForExit(2500); } catch { } Application.Exit(); }

    /// Test hook, only with --dev: runs data/dev.js in the page, then saves the result and a picture.
    async Task Dev() {
        var f = Path.Combine(Data, "dev.js"); if (devBusy || !ready || !File.Exists(f)) return; devBusy = true;
        try { var js = File.ReadAllText(f); var view = js.StartsWith("//side") && sides.Count > 0 ? sides[0].view : this.view; File.Delete(f); if (js.Trim() == "//quit") { Quit(); return; } if (js.Trim() == "//split") { split = !split; Fit(); File.WriteAllText(Path.Combine(Data, "dev.out"), count + " screens, " + (1 + sides.Count) + " windows, main " + Bounds.Width + " wide"); return; }
            if (js.StartsWith("//cdp ")) { var c = js.Substring(6).Trim(); File.WriteAllText(Path.Combine(Data, "dev.out"), await view.CoreWebView2.CallDevToolsProtocolMethodAsync(c.Split(' ')[0], c.Contains(' ') ? c.Substring(c.IndexOf(' ') + 1) : "{}")); return; }
            if (js.StartsWith("//watch")) { File.WriteAllText(Path.Combine(Data, "dev.out"), watch == null ? "no watch" : await watch.Test(js, Path.Combine(Data, "dev.png"))); return; }
            if (js.StartsWith("//browser")) { File.WriteAllText(Path.Combine(Data, "dev.out"), browser == null ? "no browser" : await browser.Test(js, Path.Combine(Data, "dev.png"))); return; }
            if (js.StartsWith("//discord")) { File.WriteAllText(Path.Combine(Data, "dev.out"), discord == null ? "no discord" : await discord.Test(js, Path.Combine(Data, "dev.png"))); return; }
            if (js.StartsWith("//reels")) { File.WriteAllText(Path.Combine(Data, "dev.out"), reels == null ? "no reels" : await reels.Test(js, Path.Combine(Data, "dev.png"))); return; }
            var r = await view.CoreWebView2.ExecuteScriptAsync(js); await Task.Delay(900);
            using (var s = File.Create(Path.Combine(Data, "dev.png"))) await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, s);
            File.WriteAllText(Path.Combine(Data, "dev.out"), r);
        } catch (Exception x) { File.WriteAllText(Path.Combine(Data, "dev.out"), "ERR " + x); } finally { devBusy = false; }
    }

    // Updates (app/update.mjs) are staged beside the running files as X.new.exe; they go in here, at the next start.
    // The desktop itself: the running file steps aside as Workstation.old.exe (Windows lets a running program be renamed), the new one takes
    // its name and is started with the same arguments, and this one bows out. Helpers go in when they are not running. Every failure is
    // swallowed: whatever happens, the app starts.
    static string Staged() {
        try {
            var dir = AppDomain.CurrentDomain.BaseDirectory;
            foreach (var n in new[] { "Hands", "Sensors", "Share", "Beat", "Media" }) try {
                string now = Path.Combine(dir, n + ".exe"), next = Path.Combine(dir, n + ".new.exe"); if (!File.Exists(next)) continue;
                if (File.Exists(now)) { if (Process.GetProcessesByName(n).Length > 0) continue; using (File.Open(now, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { } File.Delete(now); } // a running copy keeps its file locked
                File.Move(next, now);
            } catch { }
            string me = Process.GetCurrentProcess().MainModule.FileName, fresh = Path.Combine(dir, "Workstation.new.exe"), old = Path.Combine(dir, "Workstation.old.exe");
            try { if (File.Exists(old)) File.Delete(old); } catch { } // the one that stepped aside last time
            if (!File.Exists(fresh)) return null;
            if (Same(fresh, me)) { try { File.Delete(fresh); } catch { } return null; }
            if (File.Exists(old)) old = Path.Combine(dir, "Workstation.old." + DateTime.Now.Ticks + ".exe"); // the last one could not be removed yet
            File.Move(me, old);
            try { File.Move(fresh, me); } catch { try { File.Move(old, me); } catch { } return null; } // the new one would not move in: put this one back
            return me;
        } catch { return null; }
    }
    static bool Same(string a, string b) {
        var x = new FileInfo(a); var y = new FileInfo(b); if (x.Length != y.Length) return false;
        using (var p = File.OpenRead(a)) using (var q = File.OpenRead(b)) { var i = new byte[1 << 16]; var j = new byte[1 << 16]; int n; while ((n = p.Read(i, 0, i.Length)) > 0) { int m = 0; while (m < n) { int k = q.Read(j, m, n - m); if (k <= 0) return false; m += k; } for (int t = 0; t < n; t++) if (i[t] != j[t]) return false; } }
        return true;
    }
    static string Quote(string a) { return a.Length > 0 && a.IndexOfAny(new[] { ' ', '\t', '"' }) < 0 ? a : "\"" + a.Replace("\"", "\\\"") + "\""; }

    [STAThread] static void Main(string[] args) {
        bool first; var one = new Mutex(true, "Local\\ClaudeWorkstation", out first);
        try {
            if (!first) { MessageBox.Show("Workstation is already running. Its cube icon is by the clock.", "Workstation"); return; }
            var next = Staged(); // only the first copy swaps files, never one started while the app is already up
            if (next != null) try {
                one.ReleaseMutex(); one.Dispose(); one = null; // the new copy must be able to take it
                Process.Start(new ProcessStartInfo(next, string.Join(" ", args.Select(Quote))) { UseShellExecute = false, WorkingDirectory = Environment.CurrentDirectory }); return;
            } catch { if (one == null) { one = new Mutex(true, "Local\\ClaudeWorkstation", out first); if (!first) return; } } // it would not start: carry on as this one
            split = args.Contains("--split"); Application.EnableVisualStyles(); var d = new Desk(args.Contains("--dev")); Application.Run(d);
            if (d.Restarting) { one.ReleaseMutex(); one.Dispose(); one = null; try { Process.Start(new ProcessStartInfo(Application.ExecutablePath, string.Join(" ", args.Select(Quote))) { UseShellExecute = false, WorkingDirectory = Environment.CurrentDirectory }); } catch { } } // Restart: a fresh copy, which also installs any staged update
        } finally { if (one != null) one.Dispose(); }
    }
}
