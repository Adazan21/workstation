// The desktop window: a borderless page pinned just above the wallpaper and below every other window.
// It hosts the screen (app/looks) and relays its messages to the engine (app/engine.mjs) over private pipes. Started with --shell (by the
// whole-desktop edition's WorkstationShell.exe) there is no Explorer underneath: it is simply the bottom window, and Shell.cs links the 3D bar
// to the shell core's open windows and tray icons. Being the bottom window, it would hide the bar behind apps, so there the bar and its panels
// live in a window of their own in front of apps (BarWindow.cs), showing the same page with &bar=1; for the same reason Files (and the other
// Workstation apps made to replace Explorer's) open as normal windows of their own (AppWindow.cs, OpenApp). Settings, System switches between the
// two editions (Editions.cs); when the shell core steps aside for Explorer (its escape key, or the tray's "Use Windows Explorer for now"), this
// starts again as the Alongside edition, on top of Explorer (StepAside). This window opens no network port;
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
    [DllImport("kernel32", EntryPoint = "K32EmptyWorkingSet")] public static extern bool EmptyWorkingSet(IntPtr process);
    [DllImport("kernel32")] public static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32")] public static extern bool CloseHandle(IntPtr h);
    /// Another of our processes gives its working set back (what it still uses comes back by itself, from memory).
    public static void Trim(int pid) { var h = OpenProcess(0x0100 /* set quota */ | 0x0400 /* query */, false, pid); if (h == IntPtr.Zero) return; try { EmptyWorkingSet(h); } finally { CloseHandle(h); } }
    [StructLayout(LayoutKind.Sequential)] struct LASTINPUT { public uint size, time; }
    [DllImport("user32")] static extern bool GetLastInputInfo(ref LASTINPUT i);
    /// Seconds since the last key or mouse movement anywhere on this PC (0 if Windows won't say).
    public static double IdleSeconds() { var i = new LASTINPUT { size = 8 }; return GetLastInputInfo(ref i) ? unchecked((uint)Environment.TickCount - i.time) / 1000.0 : 0; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PE32 { public int size, usage, pid; public IntPtr heap; public int module, threads, parent, pri, flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string exe; }
    [DllImport("kernel32")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr s, ref PE32 e);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr s, ref PE32 e);
    /// The programs a program started (its direct children), with their file names: the engine's helpers.
    public static List<KeyValuePair<int, string>> Children(int pid) {
        var l = new List<KeyValuePair<int, string>>(); var s = CreateToolhelp32Snapshot(2 /* processes */, 0); if (s == IntPtr.Zero || s == new IntPtr(-1)) return l;
        try { var e = new PE32 { size = Marshal.SizeOf(typeof(PE32)) }; for (var ok = Process32FirstW(s, ref e); ok; ok = Process32NextW(s, ref e)) if (e.parent == pid && e.pid != pid) l.Add(new KeyValuePair<int, string>(e.pid, e.exe ?? "")); }
        finally { CloseHandle(s); }
        return l;
    }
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
    [StructLayout(LayoutKind.Sequential)] public struct DIB { public int size, width, height; public short planes, bpp; public int comp, bytes, x, y, used, important, c0, c1, c2, c3; }
    [DllImport("gdi32")] public static extern int GetDIBits(IntPtr dc, IntPtr bmp, uint start, uint lines, IntPtr bits, ref DIB info, uint usage);
    [DllImport("gdi32", EntryPoint = "GetObjectW")] public static extern int GetObject(IntPtr h, int n, out BITMAP b);
    [DllImport("shell32", CharSet = CharSet.Unicode, PreserveSig = false)] public static extern void SHCreateItemFromParsingName(string path, IntPtr ctx, [MarshalAs(UnmanagedType.LPStruct)] Guid id, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory item);
    [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellItemImageFactory { [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr bmp); }
    public static string ClassOf(IntPtr h) { var s = new StringBuilder(64); GetClassName(h, s, 64); return s.ToString(); }
    public static bool IsDesktop(IntPtr h) { var c = ClassOf(h); return c == "Progman" || c == "WorkerW"; }
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32", EntryPoint = "GetWindowThreadProcessId")] public static extern uint ProcessOf(IntPtr h, out uint pid);
    /// Explorer's taskbar is up: Explorer is the Windows desktop.
    public static bool ExplorerUp() {
        var t = FindWindow("Shell_TrayWnd", null); uint pid; if (t == IntPtr.Zero) return false; ProcessOf(t, out pid);
        try { using (var p = Process.GetProcessById((int)pid)) return p.ProcessName.Equals("explorer", StringComparison.OrdinalIgnoreCase); } catch { return false; }
    }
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
    bool covered, quitting, ready, devBusy; DateTime devSince; int crashes; IntPtr above = IntPtr.Zero;
    DateTime coveredAt, restFrom; bool resting, restCovered, idleTold; // covered a while, or nobody at the PC for a minute: the page asks its browser for less memory (Rest)

    // One window per monitor. The first runs everything; the others only show their own parts and pass messages along.
    readonly int index; readonly Desk main; readonly List<Desk> sides = new List<Desk>(); CoreWebView2Environment env; int count = 1; static bool split;
    static bool front; // game mode: the whole screen, taskbar included, in front of other windows until you go back to work
    static bool shell; // the whole-desktop edition (--shell, started by WorkstationShell.exe): no Explorer underneath, and the 3D bar is the taskbar (Shell.cs)
    ShellLink link; // the line to the shell core, on the main window only
    BarWindow bar; static bool barOn; // the whole-desktop edition: the bar's own window in front of apps (BarWindow.cs), on the main window only; barOn unless --bar-on-desk
    string BarPage { get { return Origin + Look + "/index.html?s=0&n=" + main.count + "&bar=1"; } }
    readonly List<AppWindow> apps = new List<AppWindow>(); int appSeq; static bool appsOn; // the whole-desktop edition: Files and the other apps in normal windows of their own (AppWindow.cs), on the main window's list; appsOn unless --apps-on-desk
    bool Up { get { return front && index == 0; } }
    static List<Rectangle> Areas() {
        var p = front || shell ? Screen.PrimaryScreen.Bounds : Screen.PrimaryScreen.WorkingArea; /* the whole-desktop edition fills the screen: the work area there is what the bar leaves free, not room for Explorer's taskbar */ if (split) return new List<Rectangle> { new Rectangle(p.X, p.Y, p.Width / 2, p.Height), new Rectangle(p.X + p.Width / 2, p.Y, p.Width - p.Width / 2, p.Height) };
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
        if (shell) { // no Explorer, so no wallpaper windows (Progman, WorkerW) to sit on: simply the bottom, under every other window
            for (var h = Win.GetWindow(Handle, 2); h != IntPtr.Zero; h = Win.GetWindow(h, 2)) { if (!Win.IsWindowVisible(h) || Everyone.Any(d => d.IsHandleCreated && d.Handle == h)) continue; Win.SetWindowPos(Handle, new IntPtr(1), 0, 0, 0, 0, 0x13); break; }
            return;
        }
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
        bool c = !Visible || (dock != null && dock.On && dock.Full) || (browser != null && browser.Covers && browser.Framed); var a = shell ? Rectangle.Intersect(Bounds, Screen.FromHandle(Handle).WorkingArea) : Bounds; int cloaked; /* the whole-desktop edition: a maximised window stops above the 3D bar, and that covers the scene */ // an app docked full screen (or the browser filling it) covers the scene: it rests
        for (var h = Win.GetTopWindow(IntPtr.Zero); !c && h != IntPtr.Zero && h != Handle; h = Win.GetWindow(h, 2)) {
            if (!Win.IsWindowVisible(h) || Win.IsIconic(h) || Win.IsDesktop(h)) continue;
            if (main.bar != null && main.bar.IsHandleCreated && h == main.bar.Handle) continue; // the bar's own window covers the screen, but only where the bar is
            int ex = Win.GetWindowLong(h, -20);
            if ((ex & 0x20) != 0) continue; // click-through overlays
            if ((ex & 0x08000080) == 0x08000080) continue; // no-activate tool windows: game and GPU overlays (NVIDIA's CEF-OSC-WIDGET), tooltips. They never take focus, so they never really cover the scene
            if (Win.DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) continue;
            Win.RECT r; Win.GetWindowRect(h, out r);
            c = r.L <= a.Left + 8 && r.T <= a.Top + 8 && r.R >= a.Right - 8 && r.B >= a.Bottom - 8;
        }
        if (c != covered) { covered = c; coveredAt = DateTime.UtcNow; Own("{\"t\":\"covered\",\"on\":" + (c ? "true" : "false") + "}"); }
        Rest();
    }
    /// Memory at rest. Covered for a while (an app over the whole desktop, as it mostly is), or in sight with nobody at the PC for a minute
    /// (no key or mouse anywhere: the bare desktop, idle), the desktop's page asks its browser to use as little memory as it can
    /// (MemoryUsageTargetLevel Low: caches let go, the page's idle memory may go to disk; its scripts keep running, so the scene keeps moving and
    /// the bar's news, live updates and hot reload carry on); the moment it is in sight again or a key or the mouse moves, back to Normal. The
    /// 3D scene already lets its graphics memory go 15 seconds after it is covered (the look's own spare()). The bar's page is never asked: it
    /// is always in sight and must answer at once. The main window also tidies this program's own memory and its helpers' once into each rest
    /// (a minute covered, or 15 seconds into an idle one), and tells the engine when nobody is there (it lets its background helpers go).
    void Rest() {
        var w = view != null ? view.CoreWebView2 : null; if (w == null) return; var now = DateTime.UtcNow; var rest = covered ? (now - coveredAt).TotalSeconds : 0;
        var idle = Win.IdleSeconds(); bool away = idle > 60, want = covered ? rest > 10 : away;
        try {
            if (want && (!resting || restCovered != covered)) { if (!resting) w.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low; resting = true; restCovered = covered; restFrom = now; tidied = false; } /* covered and bare rest apart: each tidies once */
            else if (!want && resting) { resting = false; tidied = false; w.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Normal; }
        } catch { } /* an older WebView2 without it: as before */
        if (index != 0) return;
        if (away != idleTold) { idleTold = away; ToEngine("{\"t\":\"idle\",\"on\":" + (away ? "true" : "false") + "}"); }
        if (resting && !tidied && (now - restFrom).TotalSeconds > (restCovered ? 50 : 15)) { tidied = true; GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect(); Win.EmptyWorkingSet(Process.GetCurrentProcess().Handle); TidyOthers(); }
    }
    /// At rest: the desktop page's own renderer (never one the bar's page shares: the bar must answer at once), the browser's main process,
    /// the engine and its helpers (the collector, the task list, the music listener) give their working sets back too. The 3D scene has let go
    /// of its graphics by then when covered; what the page and the engine still use comes back by itself as they run.
    async void TidyOthers() {
        try {
            var desk = new HashSet<uint>(); foreach (var d in Everyone) if (d.view != null) try { desk.Add(d.view.CoreWebView2.FrameId); } catch { }
            uint barFrame = 0; try { if (bar != null && bar.Web != null) barFrame = bar.Web.FrameId; } catch { }
            foreach (var x in await env.GetProcessExtendedInfosAsync()) {
                if (x.ProcessInfo.Kind != CoreWebView2ProcessKind.Renderer) continue; bool mine = false, shared = false;
                foreach (var f in x.AssociatedFrameInfos) { if (desk.Contains(f.FrameId)) mine = true; if (barFrame != 0 && f.FrameId == barFrame) shared = true; }
                if (mine && !shared && resting) Win.Trim(x.ProcessInfo.ProcessId);
            }
            if (engine != null && !engine.HasExited) { Win.Trim(engine.Id); foreach (var c in Win.Children(engine.Id)) if (Helpers.Contains(c.Value)) Win.Trim(c.Key); }
            if (resting) try { Win.Trim((int)view.CoreWebView2.BrowserProcessId); } catch { } /* the browser's own process: it only passes messages along; the bar's drawing is the renderer's and the graphics process's, left alone */
        } catch { } /* an older WebView2 without these: as before */
    }
    static readonly HashSet<string> Helpers = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "node.exe", "Procs.exe", "Beat.exe", "Sensors.exe", "Tunes.exe", "Media.exe", "GameAsk.exe" }; /* the engine's own helpers; never a chat (claude.exe) */
    bool tidied;

    protected override async void OnLoad(EventArgs e) {
        base.OnLoad(e); Directory.CreateDirectory(Data); if (index == 0 && Look == "games") { Rise(true); Fit(); } if (index == 0) MakeTray();
        // one hook for every monitor, owned by the window that never closes: Windows keeps calling it until the program ends
        if (index == 0) { hook = (a, b, c, d, f, g, i) => { foreach (var x in Everyone.ToArray()) x.StayOnDesktop(); if (bar != null) { bar.Foreground(c); bar.Front(); } /* the bar remembers who had the keyboard, and stays in front */ }; Win.SetWinEventHook(3, 3, IntPtr.Zero, hook, 0, 0, 0); } // foreground changes
        if (index == 0) QuitWhenAsked(); /* removing Workstation asks this copy to quit (installer/Setup.cs) */
        if (index == 0 && shell) link = new ShellLink(l => { string grew = null, gk = null; double ui = 0, grown = 0; if (bar != null && l.StartsWith("{\"t\":\"shell.ev\",\"ev\":\"keys\"")) { ui = ShellLink.Clock(); gk = l.Contains("\"action\":\"quick\"") ? "quick" : l.Contains("\"action\":\"notifications\"") ? "cal" : l.Contains("\"action\":\"launcher\"") || l.Contains("\"action\":\"search\"") ? "launcher" : null; if (gk != null) { grew = bar.Pregrow(gk); grown = ShellLink.Clock(); } } /* Win+A, Win+N, the Win key: the bar's window takes the panel's shape before its page draws it (BarWindow.Pregrow), or shows the panel its page keeps drawn out of sight */ if (l.StartsWith("{\"t\":\"shell.ev\",\"ev\":\"dormant\"")) StepAside(); /* the core stepped aside for Explorer */ foreach (var d in Everyone) d.Own(l.StartsWith("{\"t\":\"shell\",") ? l.Replace("{\"t\":\"shell\",", "{\"t\":\"shell\",\"device\":" + json.Serialize(d.IsHandleCreated ? Screen.FromHandle(d.Handle).DeviceName : "") + "," + (d == this && barOn ? "\"barwin\":true," : "") + (appsOn ? "\"apps\":true," : "")) : l); if (grown > 0 && bar != null) bar.Own("{\"t\":\"bar.trace\",\"key\":\"" + gk + "\",\"recv\":" + ShellLink.KeysAt.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture) + ",\"ui\":" + ui.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture) + ",\"grown\":" + grown.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture) + ",\"posted\":" + ShellLink.Clock().ToString("0.00", System.Globalization.CultureInfo.InvariantCulture) + ",\"how\":" + json.Serialize(grew) + "}"); /* Win+A, Win+N timed hop by hop: when the line came off the pipe, reached this thread, the window took its shape, the page was told (quick.js keeps them with its own) */ }, Post, IconOf, AppWindow.Own); /* the whole-desktop edition: open apps and tray icons from the shell core; "linked" tells each screen which monitor it is on, the main one that its bar has a window of its own, and every one that apps open in windows of their own; Workstation's own app windows come as their app (AppWindow.Own) */
        if (index == 0) { SystemEvents.DisplaySettingsChanged += (s, a) => Post(Fit); SystemEvents.UserPreferenceChanged += (s, a) => Post(Fit); SystemEvents.PowerModeChanged += (s, a) => Post(() => { foreach (var d in Everyone) d.Say(d.Power()); }); /* plugged in or out, Energy saver on or off */ }
        tick.Tick += async (s, a) => { StayOnDesktop(); CheckCovered(); if (nudge != null) nudge.Tick(); if (dev && index == 0) await Dev(); }; tick.Start();
        try {
            env = index > 0 ? main.env : await MakeEnv();
            await MakeView();
        } catch (Exception x) { if (index > 0 || quitting) return; MessageBox.Show("The desktop could not start its display: " + x.Message, "Workstation"); Quit(); return; }
        if (index > 0) return; StartEngine(); Fit(); if (shell && barOn) MakeBar();
    }
    /// The browser behind every page (the desktop's and the web browser's, each in a profile of its own; the old web Discord's profile, "discord", is left on disk untouched). It never signs in with the Windows
    /// account by itself. Extensions are allowed so the web browser (Browser.cs) can add one from a folder; the desktop's own profile has none. If the
    /// browser left over from a moment ago (a restart) was started without them, it is used as it is, and the web browser simply offers none this time.
    /// The whole-desktop edition: the bar's always-on-top window spans the whole screen (only its shape shows), so the browser engine would think
    /// the desktop under it is hidden and slow its timers and drawing right down (the back arrow then "fills but never goes back"). Not there.
    /// Its network part runs inside the browser's own process rather than one of its own (NetworkServiceInProcess2, as Chromium does on
    /// low-memory phones): one process fewer at rest (about 11 MB committed, 6 MB in use), for every page alike.
    const string Awake = "--disable-features=CalculateNativeWinOcclusion --enable-features=NetworkServiceInProcess2";
    static async Task<CoreWebView2Environment> MakeEnv() {
        var dir = Path.Combine(Data, "browser");
        try { var o = new CoreWebView2EnvironmentOptions(); o.AllowSingleSignOnUsingOSPrimaryAccount = false; o.AreBrowserExtensionsEnabled = true; if (shell) o.AdditionalBrowserArguments = Awake; var e = await CoreWebView2Environment.CreateAsync(null, dir, o); Browser.Extensions = true; return e; } catch { }
        var plain = new CoreWebView2EnvironmentOptions(); plain.AllowSingleSignOnUsingOSPrimaryAccount = false; if (shell) plain.AdditionalBrowserArguments = Awake; Browser.Extensions = false; return await CoreWebView2Environment.CreateAsync(null, dir, plain);
    }
    /// The page itself: made when the window opens, and made again if the browser behind every page stops (see Revive).
    async Task MakeView() {
        var made = await env.CreateCoreWebView2ControllerAsync(Handle); if (quitting) { made.Close(); return; } view = made;
        view.DefaultBackgroundColor = BackColor; view.Bounds = ClientRectangle;
        var w = view.CoreWebView2; var o = w.Settings;
        o.AreDevToolsEnabled = dev; o.IsStatusBarEnabled = false; o.IsZoomControlEnabled = false; o.AreHostObjectsAllowed = false; o.IsPasswordAutosaveEnabled = false; o.IsGeneralAutofillEnabled = false; o.AreBrowserAcceleratorKeysEnabled = false;
        Map(w);
        w.NavigationStarting += (s, a) => { if (!a.Uri.StartsWith(Origin)) { a.Cancel = true; OpenLink(a.Uri); } else if (index == 0) browserFrame = false; }; /* a new page: the browser is framed again once it says it draws its panel (dock.js) */
        w.NewWindowRequested += (s, a) => { a.Handled = true; OpenLink(a.Uri); };
        w.PermissionRequested += (s, a) => a.State = CoreWebView2PermissionState.Deny;
        w.WebMessageReceived += OnPage;
        w.ProcessFailed += (s, a) => { if (a.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) { ready = false; w.Reload(); } else if (a.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) main.Post(main.Revive); };
        try { if (index == 0) await w.CallDevToolsProtocolMethodAsync("Network.clearBrowserCache", "{}"); } catch { } // or an updated file could go on showing its old self; sign-ins are kept
        try { await w.CallDevToolsProtocolMethodAsync("Network.enable", "{}"); await w.CallDevToolsProtocolMethodAsync("Network.setCacheDisabled", "{\"cacheDisabled\":true}"); } catch { } // a live update reloads the page: without this it can mix a new file with a remembered old one, and nothing draws
        w.Navigate(Page);
    }
    /// The folders a page may load from: the looks, your backgrounds, and pictures of your games straight from Steam's own folders.
    static void Map(CoreWebView2 w) {
        w.SetVirtualHostNameToFolderMapping("workstation.local", Path.Combine(Root, "looks"), CoreWebView2HostResourceAccessKind.Deny);
        var bgs = Path.Combine(Directory.GetParent(Root).FullName, "backgrounds"); Directory.CreateDirectory(bgs); w.SetVirtualHostNameToFolderMapping("backgrounds.local", bgs, CoreWebView2HostResourceAccessKind.Allow);
        var steam = Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath", null) as string;
        if (steam != null) foreach (var x in new[] { new[] { "steamart.local", @"appcache\librarycache" }, new[] { "steamface.local", @"config\avatarcache" } }) { var d = Path.Combine(steam, x[1]); if (Directory.Exists(d)) w.SetVirtualHostNameToFolderMapping(x[0], d, CoreWebView2HostResourceAccessKind.Allow); }
    }
    /// The whole-desktop edition: the bar and its panels in a window of their own, in front of apps (BarWindow.cs). Its page is the desktop's
    /// look with &bar=1; it hears everything the main page hears (Own) and its requests are answered as the main page's (FromBar). If the
    /// window cannot be made, the bar stays on the desktop's page as before: the page starts again without being told the bar has a window.
    async void MakeBar() {
        try {
            bar = new BarWindow(Areas()[0]); bar.Heard += FromBar; bar.Link += OpenLink; bar.Show(); bar.Away(front);
            await bar.Start(env, BarPage, Map, dev);
        } catch (Exception x) {
            var b = bar; bar = null; barOn = false; try { if (b != null) { b.Stop(); b.Close(); } } catch { }
            if (tray != null) tray.ShowBalloonTip(8000, "Workstation", "The bar's own window could not open (" + x.Message + "), so the bar stays on the desktop for now.", ToolTipIcon.Warning);
            Turn();
        }
    }
    const string PrefsLine = "E{\"t\":\"prefs\",";
    /// What the main page hears, its bar's page hears too, except answers meant for one page only: the shell core's answers (by request
    /// id), the two pages' own notes to each other, the answers to a file or folder dialog, and "Discord is not installed" (for the page that asked).
    static bool Shared(string l) { return !(l.StartsWith("{\"t\":\"shell.re\"") || l.StartsWith("{\"t\":\"bar.") || l.StartsWith("{\"t\":\"prefs.sync\"") || l.StartsWith("{\"t\":\"bgfile\"") || l.StartsWith("{\"t\":\"folder\"") || l.StartsWith("{\"t\":\"discord.missing\"")); }
    /// A line from the bar's page: its own business here (its readiness, its shape, its requests for the shell core and their answers,
    /// a note for the desktop's page, a file or folder dialog), the rest exactly as if the main page had said it.
    void FromBar(string m, CoreWebView2WebMessageReceivedEventArgs a) {
        if (string.IsNullOrEmpty(m) || bar == null) return;
        if (m[0] == 'E') { if (m.StartsWith(PrefsLine)) Own("{\"t\":\"prefs.sync\"," + m.Substring(PrefsLine.Length)); /* a setting changed on the bar (Settings is opened from it): the desktop's page follows */ if (m.Contains("\"games.")) Win.AllowSetForegroundWindow(-1); ToEngine(m.Substring(1)); return; }
        Dictionary<string, object> q; try { q = json.Deserialize<Dictionary<string, object>>(m.Substring(1)); } catch { return; } if (q == null) return;
        var t = q.ContainsKey("t") ? q["t"] as string : null;
        try {
            switch (t) {
                case "ready": bar.Hello(); bar.Own(json.Serialize(new { t = "covered", on = covered })); bar.Own(json.Serialize(new { t = "autostart", on = File.Exists(Link) })); bar.Own(json.Serialize(new { t = "looks", list = Looks })); bar.Own(json.Serialize(Power())); bar.Own(json.Serialize(new { t = "shell", on = link != null && link.On, device = BarDevice, barwin = true, apps = appsOn })); if (voice != null) { bar.Own(json.Serialize(new { t = "voice", on = true })); bar.Own(json.Serialize(new { t = "ears" })); } ToEngine("{\"t\":\"hello\"}"); return;
                case "drop.paths": Dropped(q, a); bar.Own(json.Serialize(new Dictionary<string, object> { { "t", "drop.paths" }, { "id", q.ContainsKey("id") ? q["id"] : null }, { "paths", q.ContainsKey("items") ? q["items"] : new System.Collections.ArrayList() } })); return; /* files dropped on the bar: the page asks where they are */
                case "shell.do": Dropped(q, a); ShellDo(q, bar.ToScreen, BarDevice, bar.Own); return;
                case "discord": UseDiscord(q, bar.Own); return; /* the Discord app forward, or started; "not installed" is answered on the bar's page, where it was asked */
                case "bar.park": { bar.Park(q.ContainsKey("key") ? q["key"] as string : null, q.ContainsKey("rect") ? q["rect"] as System.Collections.ArrayList : null); return; }
                case "bar.prezone": { bar.Prezone(q.ContainsKey("key") ? q["key"] as string : null, q.ContainsKey("rect") ? q["rect"] as System.Collections.ArrayList : null); return; }
                case "bar.zone": { object k; bar.Zone(q.ContainsKey("rects") ? q["rects"] as System.Collections.ArrayList : null, q.TryGetValue("keys", out k) && k is bool && (bool)k); return; }
                case "bar.relay": Own(json.Serialize(q)); return; /* for the desktop's page */
                case "bar.back": bar.Back(); return; /* the bar was hidden: the keyboard back to the app you were in */
                case "bgfile": using (var f = new OpenFileDialog { Title = "Choose a background", Filter = "Pictures, videos and Wallpaper Engine projects|*.jpg;*.jpeg;*.png;*.webp;*.avif;*.gif;*.bmp;*.mp4;*.webm;project.json" }) if (f.ShowDialog(bar) == DialogResult.OK) bar.Own(json.Serialize(new { t = "bgfile", path = f.FileName })); return;
                case "folder": using (var f = new FolderBrowserDialog { Description = "Choose a folder to work in" }) if (f.ShowDialog(bar) == DialogResult.OK) bar.Own(json.Serialize(new { t = "folder", path = f.SelectedPath })); return;
            }
        } catch (Exception x) { bar.Own(json.Serialize(new { t = "toast", text = x.Message })); return; }
        Heard(m);
    }
    string BarDevice { get { return bar != null && bar.IsHandleCreated ? Screen.FromHandle(bar.Handle).DeviceName : Screen.PrimaryScreen.DeviceName; } }

    /// The whole-desktop edition: Files (and the other apps Workstation has in Explorer's place) in a normal window of its own, in front, with
    /// a key on the bar (AppWindow.cs). Any page asks, with {t:'app.open', app, args, reuse, name, size, min} (appwin.js): app is its name in
    /// appwin.js's list, args what it opens (sent to its page as {t:'app.args', args}), reuse brings the app's frontmost window forward with the
    /// new args instead of opening another, size and min its size and smallest size in page pixels. A new window opens where the last one of
    /// that app was (data\appwins.json), a step down and right of one already there.
    void OpenApp(Dictionary<string, object> q) {
        object v; var app = q.TryGetValue("app", out v) ? v as string : null;
        if (!appsOn || env == null || app == null || !System.Text.RegularExpressions.Regex.IsMatch(app, "^[a-z][a-z0-9-]{0,31}$")) return;
        var args = q.TryGetValue("args", out v) && v is Dictionary<string, object> ? (Dictionary<string, object>)v : new Dictionary<string, object>();
        if (q.TryGetValue("reuse", out v) && v is bool && (bool)v) {
            var same = new HashSet<IntPtr>(apps.Where(a => a.App == app && a.IsHandleCreated).Select(a => a.Handle));
            for (var h = Win.GetTopWindow(IntPtr.Zero); same.Count > 0 && h != IntPtr.Zero; h = Win.GetWindow(h, 2)) if (same.Contains(h)) { var w = apps.First(a => a.Handle == h); w.Front(); w.Own(json.Serialize(new Dictionary<string, object> { { "t", "app.args" }, { "args", args } })); return; }
        }
        Func<string, int[]> pair = k => { object o; var l = q.TryGetValue(k, out o) ? o as System.Collections.ArrayList : null; try { return l != null && l.Count == 2 ? new[] { Math.Max(200, Math.Min(4000, Convert.ToInt32(l[0]))), Math.Max(150, Math.Min(3000, Convert.ToInt32(l[1]))) } : null; } catch { return null; } };
        var size = pair("size") ?? new[] { 1100, 720 }; var min = pair("min") ?? new[] { 480, 320 }; var name = q.TryGetValue("name", out v) && v is string && ((string)v).Length < 60 ? (string)v : app;
        var s = DeviceDpi / 96.0; Func<int, int> px = n => (int)Math.Round(n * s);
        var kept = Places(); Dictionary<string, object> was; kept.TryGetValue(app, out was);
        Func<string, int> num = k => { object o; try { return was != null && was.TryGetValue(k, out o) ? Convert.ToInt32(o) : 0; } catch { return 0; } };
        var saved = new Rectangle(num("x"), num("y"), num("w"), num("h")); object mx; var max = was != null && was.TryGetValue("max", out mx) && mx is bool && (bool)mx;
        var works = new[] { Screen.PrimaryScreen }.Concat(Screen.AllScreens.Where(x => !x.Primary)).Select(x => x.WorkingArea).ToArray();
        var place = AppWindow.PlaceFor(saved, new Size(px(size[0]), px(size[1])), new Size(px(min[0]), px(min[1])), works, apps.Where(a => a.App == app && a.IsHandleCreated && a.Visible).Select(a => a.Normal), px(28));
        var win = new AppWindow(app, ++appSeq, name, place, new Size(px(min[0]), px(min[1]))) { Args = args };
        object icon; if (was != null && was.TryGetValue("icon", out icon)) win.SetIcon(icon as string); /* the icon its page drew last time, at once */
        win.Heard += FromApp; win.Link += OpenLink; win.Moved += Remember; win.FormClosed += (o, e) => apps.Remove(win);
        apps.Add(win); if (max) win.WindowState = FormWindowState.Maximized; win.Show(); win.Front();
        win.Start(env, AppPage(win), Map, dev).ContinueWith(x => Post(() => { try { win.Close(); } catch { } Say(new { t = "toast", text = name + " could not open its window: " + x.Exception.GetBaseException().Message }); }), TaskContinuationOptions.OnlyOnFaulted);
    }
    string AppPage(AppWindow w) { return Origin + "shared/app.html?app=" + Uri.EscapeDataString(w.App) + "&look=" + Uri.EscapeDataString(Look) + "&n=" + w.Number; }
    static string PlacesFile { get { return Path.Combine(Data, "appwins.json"); } }
    Dictionary<string, Dictionary<string, object>> places;
    Dictionary<string, Dictionary<string, object>> Places() {
        if (places != null) return places; places = new Dictionary<string, Dictionary<string, object>>();
        try { var d = json.Deserialize<Dictionary<string, object>>(File.ReadAllText(PlacesFile)); if (d != null) foreach (var kv in d) { var o = kv.Value as Dictionary<string, object>; if (o != null) places[kv.Key] = o; } } catch { }
        return places;
    }
    /// An app window moved, was resized, maximised or closed: the next window of its app opens like it (with its icon, so the bar shows it at once).
    void Remember(AppWindow w) {
        var r = w.Normal; var all = Places(); if (r.Width <= 0 || r.Height <= 0) return;
        all[w.App] = new Dictionary<string, object> { { "x", r.X }, { "y", r.Y }, { "w", r.Width }, { "h", r.Height }, { "max", w.Maximised }, { "icon", w.IconData } };
        try { File.WriteAllText(PlacesFile, json.Serialize(all)); } catch { }
    }
    /// A line from an app window's page: its window's own business (its title, icon, buttons), its readiness, its requests for the shell
    /// core (answered to it alone), a setting it changed (every other page follows), another app to open; the rest as if the main page said it.
    void FromApp(AppWindow w, string m, CoreWebView2WebMessageReceivedEventArgs a) {
        if (string.IsNullOrEmpty(m) || quitting) return;
        if (m[0] == 'E') { if (m.StartsWith(PrefsLine)) { var sync = "{\"t\":\"prefs.sync\"," + m.Substring(PrefsLine.Length); Own(sync); if (bar != null) bar.Own(sync); } ToEngine(m.Substring(1)); return; }
        Dictionary<string, object> q; try { q = json.Deserialize<Dictionary<string, object>>(m.Substring(1)); } catch { return; } if (q == null) return;
        var t = q.ContainsKey("t") ? q["t"] as string : null;
        try {
            if (w.Does(q)) { if (t == "app.icon" || t == "app.title") { if (t == "app.icon") Remember(w); TellBar(w); } return; }
            switch (t) {
                case "ready": { object h; if (q.TryGetValue("hear", out h)) w.Hear(h as System.Collections.IEnumerable); }
                    w.Hello(); w.Own(json.Serialize(new { t = "shell", on = link != null && link.On, device = w.IsHandleCreated ? Screen.FromHandle(w.Handle).DeviceName : "", apps = appsOn, appwin = w.App })); w.Own(json.Serialize(Power()));
                    w.Own(json.Serialize(new Dictionary<string, object> { { "t", "app.args" }, { "args", w.Args ?? new Dictionary<string, object>() } })); w.Own(json.Serialize(new { t = "app.state", max = w.WindowState == FormWindowState.Maximized, active = Form.ActiveForm == w }));
                    ToEngine("{\"t\":\"hello\"}"); return; /* its settings come with the engine's answer */
                case "drop.paths": Dropped(q, a); w.Own(json.Serialize(new Dictionary<string, object> { { "t", "drop.paths" }, { "id", q.ContainsKey("id") ? q["id"] : null }, { "paths", q.ContainsKey("items") ? q["items"] : new System.Collections.ArrayList() } })); return;
                case "shell.do": Dropped(q, a); ShellDo(q, w.ToScreen, w.IsHandleCreated ? Screen.FromHandle(w.Handle).DeviceName : "", w.Own); return;
                case "app.open": OpenApp(q); return;
                case "bgfile": case "folder": return; /* the desktop's own dialogs: not from an app window */
            }
        } catch (Exception x) { w.Own(json.Serialize(new { t = "toast", text = x.Message })); return; }
        Heard(m);
    }
    /// An app window's title or icon changed: the bar's key follows at once (the shell core only says so for a title, and later).
    void TellBar(AppWindow w) { if (link == null || !w.IsHandleCreated) return; var d = new Dictionary<string, object> { { "hwnd", w.Handle.ToInt64() }, { "title", w.Title }, { "app", w.AppName }, { "exe", "" } }; if (w.IconData != null) d["icon"] = w.IconData; var line = json.Serialize(new Dictionary<string, object> { { "t", "shell.ev" }, { "ev", "win.change" }, { "data", d } }); foreach (var x in Everyone) x.Own(line); }
    /// Files dragged onto a page from another app: the page cannot see where they are, the window can; they go with the request as its items.
    static void Dropped(Dictionary<string, object> q, CoreWebView2WebMessageReceivedEventArgs a) {
        if (a == null) return; try { var extra = a.AdditionalObjects; if (extra != null && extra.Count > 0) { var dropped = new System.Collections.ArrayList(); foreach (var o in extra) { var f = o as CoreWebView2File; if (f != null && !string.IsNullOrEmpty(f.Path)) dropped.Add(f.Path); } if (dropped.Count > 0) q["items"] = dropped; } } catch { }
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
            foreach (var x in new IDisposable[] { reels, browser, watch, site }) try { if (x != null) x.Dispose(); } catch { } reels = null; browser = null; watch = null; site = null; // they lived in the same browser; they are made again when next opened (the web browser's tabs come back)
            for (int i = 0; ; i++) { await Task.Delay(1000 << i); if (quitting) return; try { env = await MakeEnv(); break; } catch { if (i >= 3) throw; } }
            foreach (var d in Everyone) { d.env = env; await d.MakeView(); }
            if (bar != null) await bar.Again(env, BarPage, Map, dev);
            foreach (var w in apps.ToArray()) await w.Again(env, AppPage(w), Map, dev); /* each opens what it showed first */
            Lay(); Fit();
        } catch (Exception x) { if (tray != null) tray.ShowBalloonTip(15000, "Workstation", "The display stopped and could not be restarted: " + x.Message, ToolTipIcon.Warning); }
        finally { reviving = false; }
    }
    /// Follows monitors as they are plugged in, unplugged or moved.
    void Fit() {
        if (quitting || view == null) return; var a = Areas(); if (Bounds != a[0]) Bounds = a[0]; if (bar != null) bar.Place(a[0]);
        var want = Look == "orbit" ? 1 : a.Count; // the first version only knows one screen
        while (sides.Count > want - 1) { var d = sides[sides.Count - 1]; sides.RemoveAt(sides.Count - 1); d.Unplug(); }
        var was = count; count = want; for (int i = 1; i < want; i++) if (i <= sides.Count) { if (sides[i - 1].Bounds != a[i]) sides[i - 1].Bounds = a[i]; } else { var d = new Desk(dev, i, this); sides.Add(d); if (Visible) d.Show(); }
        if (was != want) foreach (var d in Everyone) d.Turn();
    }
    void Rise(bool on) {
        if (front == on) return; front = on; if (bar != null) bar.Away(on); /* game mode has the whole screen */ var x = Win.GetWindowLong(Handle, -20); Win.SetWindowLong(Handle, -20, on ? x & ~0x80 | 0x40000 : x & ~0x40000 | 0x80); // in Alt+Tab only while in front
        if (on) Front(0); else { Win.SetWindowPos(Handle, new IntPtr(1), 0, 0, 0, 0, 0x13); StayOnDesktop(); }
    }
    /// Brings game mode forward, or the game it just started as soon as that has a window.
    async void Front(int pid) {
        if (pid == 0) { if (!Up) return; if (Visible) { Win.Raise(Handle); Activate(); } return; }
        for (int i = 0; i < 80; i++) { try { using (var p = Process.GetProcessById(pid)) { var h = p.MainWindowHandle; if (h != IntPtr.Zero && Win.IsWindowVisible(h)) { if (Win.IsIconic(h)) Win.ShowWindow(h, 9); Win.Raise(h); return; } } } catch { return; } await Task.Delay(250); }
    }
    void Turn() { if (view == null) return; ready = false; view.CoreWebView2.Navigate(Page); if (bar != null) bar.Go(BarPage); }
    void Unplug() { tick.Stop(); quitting = true; if (view != null) view.Close(); view = null; Close(); Dispose(); }
    protected override void OnResize(EventArgs e) { base.OnResize(e); Lay(); }
    /// The reels column takes its own strip at the right; the desktop rearranges itself in what is left, so nothing is covered.
    Reels reels; void Lay() {
        var c = ClientRectangle; if (reels != null && reels.On) { var w = Math.Min((int)(c.Height * .54), (int)(c.Width * .36)); reels.Place(new Rectangle(c.Right - w, 0, w, c.Height)); c.Width -= w; }
        var all = c; Rectangle docked = Rectangle.Empty, bc = Rectangle.Empty; /* an app's own window (Dock.cs) and the web browser (Browser.cs): beside the desktop, or over it. The page keeps covering their places, to draw the glass round them */
        bool aFull = dock != null && dock.On && dock.Full, bOn = browser != null && browser.On && browserFrame, bFull = bOn && browser.Full && !aFull; /* the browser on the far right; filled, it takes what a docked app leaves */
        if (bOn && !bFull) { var w = DockHost.Wide(wideBrowser, Browser.Width(c.Width), browser.Extra, c.Width, DeviceDpi); bc = new Rectangle(c.Right - w, 0, w, c.Height); c.Width -= w; }
        if (dock != null && dock.On) { if (dock.Full) docked = c; else { var w = DockHost.Wide(wideDock, DockHost.Width(c.Width), wideDock > 0 ? dock.Column : dock.Extra, c.Width, DeviceDpi, dock.Floor); docked = new Rectangle(c.Right - w, 0, w, c.Height); c.Width -= w; } }
        if (bFull) bc = c;
        if (site != null && site.On) { if (site.Full) { var k = (int)(44 * DeviceDpi / 96.0); site.Place(new Rectangle(c.X + k, c.Y, c.Width - k, c.Height)); } else { var w = WebPane.Width(c.Width); site.Place(new Rectangle(c.Right - w, 0, w, c.Height)); c.Width -= w; } }
        var vb = docked.IsEmpty && bc.IsEmpty ? c : all; if (view != null && view.Bounds != vb) view.Bounds = vb; if (watch != null) watch.Place(c);
        var free = aFull || bFull ? vb.Width : c.Right - vb.X; if (!docked.IsEmpty) dock.Place(docked, vb, free); if (browser != null) browser.Place(bc, vb, free, browserFrame); /* last: they tell the page where the panels go and how much the desktop keeps */
    }
    /// You dragged a panel's edge ({t:'dock.wide', id: browser|dock, w, live}): its width in 96-dpi pixels, 0 for its usual one. live: still dragging.
    /// The page keeps the widths and sends them again when it loads. Nothing here opens a panel.
    int wideBrowser, wideDock;
    void Widen(string id, int w, bool live) {
        w = Math.Max(0, Math.Min(8000, w)); if (id == "browser") wideBrowser = w; else if (id == "dock") wideDock = w; else return;
        DockHost.Live = live; Lay();
    }
    /// Discord is the person's own Discord app (Discord.cs): asked from any page ({t:'discord', on}), its window comes forward, or the app starts.
    /// Whole-desktop edition: the shell core brings the window forward (window.focus) or starts the app by its Start menu entry (apps.launch), as the
    /// bar and the launcher do. Alongside Explorer: this window raises it, or Windows starts it. on:false ("Tiffany, put Discord away") only minimises
    /// its window: a call carries on, and nothing is ever closed. Not installed: reply (the asking page alone) hears {t:'discord.missing', url}.
    void UseDiscord(Dictionary<string, object> q, Action<string> reply) {
        if (main != this) { main.UseDiscord(q, reply); return; } if (q.ContainsKey("tell")) { TellDiscord(); return; }
        var h = DiscordApp.Window(); var off = q.ContainsKey("on") && q["on"] is bool && !(bool)q["on"];
        if (off) { if (h != IntPtr.Zero && !Win.IsIconic(h)) Win.ShowWindow(h, 6); TellDiscord(); return; } /* SW_MINIMIZE */
        if (h != IntPtr.Zero) { FrontDiscord(h); TellDiscord(); return; }
        var how = DiscordApp.Start(); if (how == null) { reply(json.Serialize(new { t = "discord.missing", url = DiscordApp.Download })); TellDiscord(); return; }
        var hidden = DiscordApp.IsRunning(); /* running, closed to the tray: its launcher hands over to it and it shows its window, then it is brought forward */
        if (shell && link != null) ShellDo(DiscordApp.Ask(how), (x, y) => Point.Empty, null, r => Post(() => { var why = Failed(r); if (why != null) Say(new { t = "toast", text = "Discord could not start: " + why }); }));
        else try { Process.Start(new ProcessStartInfo(how[0], how[1]) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(how[0]) ?? "" }); } catch (Exception x) { Say(new { t = "toast", text = "Discord could not start: " + x.Message }); return; }
        Say(new { t = "discord", on = true, count = 0, app = true, installed = true }); if (hidden) AfterDiscord();
    }
    void FrontDiscord(IntPtr h) { if (shell && link != null) ShellDo(new Dictionary<string, object> { { "id", "discord.front" }, { "do", "window.focus" }, { "hwnd", h.ToInt64() } }, (x, y) => Point.Empty, null, r => { }); else { if (Win.IsIconic(h)) Win.ShowWindow(h, 9); Win.Raise(h); } }
    async void AfterDiscord() { for (int i = 0; i < 32; i++) { await Task.Delay(250); var h = DiscordApp.Window(); if (h != IntPtr.Zero) { FrontDiscord(h); return; } } } /* up to 8 s for its window to show */
    /// What the pages know of it: whether it is running (on) and installed. Discord's unread count is the app's own now, so count is always 0.
    void TellDiscord() { Say(new { t = "discord", on = DiscordApp.IsRunning(), count = 0, app = true, installed = DiscordApp.Start() != null }); }
    /// The shell core's answer: null when it went, else why not (in its words, or a plain line when it gave none).
    string Failed(string r) { try { var d = json.Deserialize<Dictionary<string, object>>(r); object ok, e; if (d.TryGetValue("ok", out ok) && ok is bool && (bool)ok) return null; return d.TryGetValue("error", out e) && e is string && ((string)e).Length > 0 ? (string)e : "the desktop's shell did not say why."; } catch { return "the desktop's shell did not answer."; } }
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
    /// A link meant for "your browser" (Open in your browser, a link out of a chat once you have chosen, a site you asked for out loud): where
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
    /// links clicked on the desktop: once you have chosen in Settings (Open links in), there; until then as before: inside the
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
    protected override void OnActivated(EventArgs e) { base.OnActivated(e); if (browser != null && browser.Under(Cursor.Position)) browser.Focus(); else if (view != null && (watch == null || !watch.On)) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }

    // ---- page and engine
    void ToPage(string line) { foreach (var d in Everyone) d.Own(line); }
    void Own(string line) { if (quitting || main.quitting) return; /* closing (Quit, Restart, or starting again as the Alongside edition): news that arrives late has no page left to go to */ if (bar != null && Shared(line)) bar.Own(line); if (this == main) foreach (var w in apps) if (w.Wants(line)) w.Own(line); /* the app windows: the news each asked for */ if (view == null || !ready) { if (waiting.Count < 400) waiting.Add(line); return; } try { view.CoreWebView2.PostWebMessageAsJson(line); } catch (ObjectDisposedException) { } catch (InvalidOperationException) { } /* a page going away this moment */ }
    void Say(object o) { Own(json.Serialize(o)); }
    /// On battery, or with Energy saver on, a laptop's Auto graphics draws lighter (gfx.js). A PC with no battery is never "on battery" or "saving".
    object Power() { Win.POWER p; if (!Win.GetSystemPowerStatus(out p)) return new { t = "power" }; return new { t = "power", battery = p.ac == 0 && (p.battery & 128) == 0, saver = p.saver == 1 && (p.battery & 128) == 0 }; }
    void OnPage(object s, CoreWebView2WebMessageReceivedEventArgs a) { if (a.Source.StartsWith(Origin)) Heard(a.TryGetWebMessageAsString(), a); }
    void Heard(string m, CoreWebView2WebMessageReceivedEventArgs a = null) { /* a: only from the page itself (files dropped on Files come with it) */
        if (string.IsNullOrEmpty(m)) return;
        if (m[0] == 'E') { if (m.StartsWith(PrefsLine)) { var sync = "{\"t\":\"prefs.sync\"," + m.Substring(PrefsLine.Length); if (main.bar != null) main.bar.Own(sync); foreach (var w in main.apps) w.Own(sync); } /* the bar's page and the app windows follow the desktop's settings */ if (m.Contains("\"games.")) Win.AllowSetForegroundWindow(-1); ToEngine(m.Substring(1)); return; }
        var q = json.Deserialize<Dictionary<string, object>>(m.Substring(1)); Func<string, string> str = k => q.ContainsKey(k) ? q[k] as string : null;
        if (str("t") == "shell.do") Dropped(q, a); /* files dragged into Files from another app: the page cannot see where they are, this window can */
        try {
            switch (str("t")) {
                case "ready": ready = true; foreach (var l in waiting) view.CoreWebView2.PostWebMessageAsJson(l); waiting.Clear(); Say(new { t = "covered", on = covered }); Say(new { t = "autostart", on = File.Exists(Link) }); Say(new { t = "looks", list = Looks }); Say(Power()); ToEngine("{\"t\":\"hello\"}"); if (shell) Say(new { t = "shell", on = main.link != null && main.link.On, device = Screen.FromHandle(Handle).DeviceName, barwin = index == 0 && barOn, apps = appsOn }); /* the whole-desktop edition: the bar shows open apps and tray icons (barwin: in its own window, not on this page) */ if (index == 0 && voice != null) { Say(new { t = "voice", on = true }); Say(new { t = "ears" }); } break;
                case "open": { var op = str("path"); if (shell && main.link != null && op != null && op.StartsWith("shell:AppsFolder\\")) { var d = new Dictionary<string, object> { { "id", "app.open" }, { "do", "apps.launch" }, { "app", op.Substring(17) } }; if (main.bar != null) main.ShellDo(d, main.bar.ToScreen, main.BarDevice, main.bar.Own); else main.ShellDo(d, main); } /* the whole-desktop edition (answered where the launcher is: the bar's window, or the main screen): no Explorer to start apps through, so the shell core starts them (Apps.cs); its answer "app.open" goes to the launcher (launcher.js), which opens Files or the Run box for the special ones */ else if (op != null && op.StartsWith("http")) Route(op); else Open(op); } break; /* a web address goes where Settings says links go */
                case "icon": var p = str("path"); Task.Run(() => { var d = IconOf(p); BeginInvoke((Action)(() => Say(new { t = "icon", path = p, data = d }))); }); break;
                case "bgfile": using (var f = new OpenFileDialog { Title = "Choose a background", Filter = "Pictures, videos and Wallpaper Engine projects|*.jpg;*.jpeg;*.png;*.webp;*.avif;*.gif;*.bmp;*.mp4;*.webm;project.json" }) if (f.ShowDialog() == DialogResult.OK) Say(new { t = "bgfile", path = f.FileName }); break;
                case "folder": using (var f = new FolderBrowserDialog { Description = "Choose a folder to work in" }) if (f.ShowDialog() == DialogResult.OK) Say(new { t = "folder", path = f.SelectedPath }); break;
                case "autostart": Autostart(q.ContainsKey("on") && (bool)q["on"]); break;
                case "edition": { var w = shell; Task.Run(() => Editions.State(w)).ContinueWith(t => Post(() => Say(t.Result))); } break; /* Settings, System: which edition this is, and which the next sign-in will be (Editions.cs) */
                case "edition.set": { var to = q.ContainsKey("whole") && q["whole"] is bool && (bool)q["whole"]; var w = shell; Task.Run(() => Editions.Switch(to, w)).ContinueWith(t => Post(() => { if (!to && t.Result.ContainsKey("did")) try { if (!File.Exists(Link)) Autostart(true); } catch { } /* back to Alongside: Workstation still starts with Windows, on top of the normal desktop */ Say(t.Result); })); } break;
                case "signout": Editions.SignOut(); break; /* after a switch, when you said "Sign out now" */
                case "explorer.now": if (shell && main.link != null) main.link.Ask(new Dictionary<string, object> { { "do", "explorer" } }, null, r => { if (!r.Contains("\"ok\":true")) main.Say(new { t = "toast", text = "Windows Explorer could not be started: the desktop's shell did not answer. Ctrl+Shift+Win+E does the same." }); }); break; /* the tray's "Use Windows Explorer for now", once you said yes: the core steps aside as its escape key does */
                case "hide": main.Toggle(); break;
                case "drop.paths": Dropped(q, a); Say(new Dictionary<string, object> { { "t", "drop.paths" }, { "id", q.ContainsKey("id") ? q["id"] : null }, { "paths", q.ContainsKey("items") ? q["items"] : new System.Collections.ArrayList() } }); break; /* files dropped on the chat: the page asks where they are */
                case "shell.do": main.ShellDo(q, this); break; /* the whole-desktop edition: a request for the shell core (Shell.cs) */
                case "app.open": main.OpenApp(q); break; /* the whole-desktop edition: Files (or another of Workstation's apps) in a window of its own (appwin.js) */
                case "desk.front": if (shell) Nudge.Clear(main.Bounds, main.Handle, Me, AppWindow.Mine); break; /* something you did on the bar shows on the desktop (a chat): what covers it goes down to the bar, as a chat's note does (barwin.js) */
                case "bar.relay": if (main.bar != null) main.bar.Own(json.Serialize(q)); break; /* the desktop's page tells the bar's page something (barwin.js): what is on screen, a toast, where the bar stands */
                case "bar.type": if (main.bar != null) { main.bar.Own(json.Serialize(q)); main.bar.Raise(); } break; /* typing on the desktop goes to the ask box, which is on the bar's window */
                case "look": main.UseLook(str("name")); break;
                case "games": if (index == 0) { var play = q.ContainsKey("on") && (bool)q["on"]; if (!play) { var t = UseWatch(null, null, false, false); } Rise(play); Fit(); } break;
                case "reels": if (index == 0) { var on = q.ContainsKey("on") && (bool)q["on"]; UseReels(on, q.ContainsKey("sound") && (bool)q["sound"]).ContinueWith(x => Post(() => Say(new { t = "toast", text = "Reels could not open: " + x.Exception.GetBaseException().Message })), TaskContinuationOptions.OnlyOnFaulted); } break;
                case "watch": if (index == 0) UseWatch(str("id"), str("url"), q.ContainsKey("tv") && (bool)q["tv"], q.ContainsKey("keep") && (bool)q["keep"], q.ContainsKey("far") && (bool)q["far"]).ContinueWith(x => Post(() => Say(new { t = "toast", text = "That could not open: " + x.Exception.GetBaseException().Message })), TaskContinuationOptions.OnlyOnFaulted); break;
                case "site": if (index == 0) { if (q.ContainsKey("esc")) WebPane.EscOut = q["esc"] is bool && (bool)q["esc"]; /* the setup: Esc inside the page is its */ if (q.ContainsKey("out")) { if (site != null && site.Url != null) Route(site.Url); break; } if (q.ContainsKey("tell")) { if (site != null) site.Again(); break; } UseSite(str("url"), q.ContainsKey("full") ? (bool?)(bool)q["full"] : null, q.ContainsKey("on") ? (bool?)(bool)q["on"] : null, str("go")).ContinueWith(x => Post(() => Say(new { t = "toast", text = "That page could not open: " + x.Exception.GetBaseException().Message })), TaskContinuationOptions.OnlyOnFaulted); } break;
                case "dock.room": if (index == 0 && dock != null) { object rw; dock.Room(q.TryGetValue("w", out rw) && rw is int ? (int)rw : 0); } break; /* the page's Ask column opened (its width) or closed (0): the app makes room */
                case "dock.wide": if (index == 0) { object ww; Widen(str("id"), q.TryGetValue("w", out ww) && ww is int ? (int)ww : 0, q.ContainsKey("live") && q["live"] is bool && (bool)q["live"]); } break;
                case "dock.focus": if (index == 0 && dock != null) dock.Focus(); break; /* the keyboard back to the docked app */
                case "dock": if (index == 0) { if (q.ContainsKey("tell")) { if (dock != null) dock.Again(); break; } object dp; UseDock(q.TryGetValue("pid", out dp) && dp is int ? (int)dp : 0, str("mode"), str("name")); } break; /* {t:'dock', pid, mode: side|full|off, name}; it answers {t:'dock', pid, mode, name, on} */
                case "discord": if (index == 0) UseDiscord(q, Own); break; /* the Discord app forward, or started (UseDiscord); frame, esc, peek, quit, mode and tint were the old web Discord's and are ignored */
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
    /// The whole-desktop edition: a request from a page for the shell core; its answer goes back to that page. Places come in page
    /// pixels and go on in screen pixels: tray.click's point "at" [x, y]; bar.set's "bar" {L,T,R,B} (the strip the 3D bar stands in, which
    /// becomes the core's one-screen list, with this window's screen, and its "reserve": false when the bar lies over apps); tray.rects' "rects" {key: {L,T,R,B}}. Bringing a window or app
    /// forward, or opening a tray app's menu, needs the right to take the front, which only the window you just clicked (this one) can
    /// hand on: to the core, by its process number.
    void ShellDo(Dictionary<string, object> q, Desk from) {
        var scale = from.DeviceDpi / 96.0 * (from.view != null ? from.view.ZoomFactor : 1); var vb = from.view != null ? from.view.Bounds : from.ClientRectangle;
        ShellDo(q, (x, y) => from.PointToScreen(new Point(vb.X + (int)Math.Round(x * scale), vb.Y + (int)Math.Round(y * scale))), Screen.FromHandle(from.Handle).DeviceName, from.Own);
    }
    /// screen: a page's pixels to the screen's; device: that page's monitor; reply: the answer to that page alone.
    void ShellDo(Dictionary<string, object> q, Func<double, double, Point> screen, string device, Action<string> reply) {
        object id; q.TryGetValue("id", out id); var what = q.ContainsKey("do") ? q["do"] as string : null;
        if (link == null || what == null) { reply(json.Serialize(new { t = "shell.re", id, ok = false, error = "This is not the whole-desktop edition." })); return; }
        Func<object, Dictionary<string, object>> rect = o => { var d = o as Dictionary<string, object>; if (d == null || !d.ContainsKey("L") || !d.ContainsKey("T") || !d.ContainsKey("R") || !d.ContainsKey("B")) return null; var a = screen(Convert.ToDouble(d["L"]), Convert.ToDouble(d["T"])); var z = screen(Convert.ToDouble(d["R"]), Convert.ToDouble(d["B"])); return new Dictionary<string, object> { { "L", a.X }, { "T", a.Y }, { "R", z.X }, { "B", z.Y } }; };
        object at; var pt = q.TryGetValue("at", out at) ? at as System.Collections.ArrayList : null;
        if (pt != null && pt.Count == 2) { var s = screen(Convert.ToDouble(pt[0]), Convert.ToDouble(pt[1])); q["x"] = s.X; q["y"] = s.Y; q.Remove("at"); }
        if (what == "bar.set" && q.ContainsKey("bar")) { var r = rect(q["bar"]); var edge = q.ContainsKey("edge") && q["edge"] as string == "top" ? "top" : "bottom"; /* a look with the bar at the top (Day) */ var keep = !(q.ContainsKey("reserve") && q["reserve"] is bool && !(bool)q["reserve"]); /* reserve:false: the bar on its own window lies over apps, which fill the screen under it */ q.Remove("bar"); q.Remove("edge"); q.Remove("reserve"); q["screens"] = r == null ? new object[0] : new object[] { new Dictionary<string, object> { { "device", device }, { "edge", edge }, { "bar", r }, { "autohide", false }, { "reserve", keep } } }; }
        if (what == "tray.rects" && q.ContainsKey("rects")) { var all = new Dictionary<string, object>(); var d = q["rects"] as Dictionary<string, object>; if (d != null) foreach (var kv in d) { var r = rect(kv.Value); if (r != null) all[kv.Key] = r; } q["rects"] = all; }
        if (what.StartsWith("previews.") && q.ContainsKey("key")) { var r = rect(q["key"]); if (r != null) q["key"] = r; } /* window previews: where the key rested on is (Previews.cs) */
        if (what == "window.focus" || what == "window.toggle" || what == "tray.click" || what == "apps.launch" || what.StartsWith("files.")) Win.AllowSetForegroundWindow(link.CorePid > 0 ? link.CorePid : -1);
        link.Ask(q, id, reply);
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
        var i = new ProcessStartInfo(File.Exists(ownNode) ? ownNode : "node", "--max-semi-space-size=2 \"" + Path.Combine(Root, "engine.mjs") + "\"") /* a small young generation: V8 grows it to 16 MB twice over after a busy moment and keeps it (about 25 MB committed for nothing at rest); collecting it more often costs well under a millisecond each time */ { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = new UTF8Encoding(false), StandardErrorEncoding = new UTF8Encoding(false), WorkingDirectory = Data };
        i.EnvironmentVariables["WORKSTATION_DATA"] = Data;
        if (shell) i.EnvironmentVariables["WS_DESKTOP"] = "whole"; // the whole-desktop edition: Tiffany opens apps through the shell core, not Explorer (voice.mjs)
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
    internal static string IconOf(string path) {
        IntPtr h = IntPtr.Zero;
        try {
            Win.IShellItemImageFactory f; Win.SHCreateItemFromParsingName(path, IntPtr.Zero, typeof(Win.IShellItemImageFactory).GUID, out f);
            if (f.GetImage(new Win.SIZE { cx = 64, cy = 64 }, 0, out h) != 0) return null;
            Win.BITMAP b; Win.GetObject(h, Marshal.SizeOf(typeof(Win.BITMAP)), out b); if (b.bpp != 32 || b.bits == IntPtr.Zero) return null;
            using (var c = new Bitmap(b.width, b.height, PixelFormat.Format32bppPArgb)) using (var g = Graphics.FromHwnd(IntPtr.Zero)) using (var s = new MemoryStream()) {
                // some icons come top row first, others bottom row first: Windows knows which, and gives the rows in the order asked for (a negative height: top first)
                var info = new Win.DIB { size = 40, width = b.width, height = -b.height, planes = 1, bpp = 32 }; var to = c.LockBits(new Rectangle(0, 0, b.width, b.height), ImageLockMode.WriteOnly, PixelFormat.Format32bppPArgb); var dc = g.GetHdc(); int rows = 0;
                try { rows = Win.GetDIBits(dc, h, 0, (uint)b.height, to.Scan0, ref info, 0); } finally { g.ReleaseHdc(dc); c.UnlockBits(to); } if (rows == 0) return null; c.Save(s, ImageFormat.Png); return "data:image/png;base64," + Convert.ToBase64String(s.ToArray());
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
        var m = new ContextMenuStrip(); var show = new ToolStripMenuItem("Show normal desktop"); var auto = new ToolStripMenuItem("Start with Windows"); /* the whole-desktop edition has neither: there is no Windows desktop behind this one, and the shell core starts it */
        var explorer = new ToolStripMenuItem("Use Windows Explorer for now"); /* the whole-desktop edition's way to the normal desktop: asked on the screen first (editions.js), then the core steps aside until you sign out */
        explorer.Click += (s, a) => { var line = "{\"t\":\"explorer.ask\"}"; if (bar != null) bar.Own(line); else Own(line); }; /* asked where it shows in front: the bar's own window */ if (shell) m.Items.Add(explorer);
        show.Click += (s, a) => Toggle(); auto.Click += (s, a) => { try { Autostart(!File.Exists(Link)); } catch (Exception x) { MessageBox.Show(x.Message, "Workstation"); } };
        m.Opening += (s, a) => { show.Text = Visible ? "Show normal desktop" : "Show workstation"; auto.Checked = File.Exists(Link); };
        var looks = new ToolStripMenuItem("Look"); m.Opening += (s, a) => { looks.DropDownItems.Clear(); var all = Looks; var now = Look; foreach (var o in Offered) { var n = o[0]; if (all.Contains(n)) looks.DropDownItems.Add(new ToolStripMenuItem(o[1], null, (x, y) => UseLook(n)) { Checked = n == now }); } };
        looks.DropDownItems.Add("…"); if (!shell) m.Items.Add(show); m.Items.Add(looks); if (!shell) m.Items.Add(auto); m.Items.Add("Reload screen", null, (s, a) => { foreach (var d in Everyone) d.Turn(); }); m.Items.Add("Restart", null, (s, a) => ToPage("{\"t\":\"restart.ask\"}")); /* the screen asks first if chats are still working */ m.Items.Add("Quit", null, (s, a) => Quit());
        tray = new NotifyIcon { Icon = Icon, Text = "Workstation", ContextMenuStrip = m, Visible = true }; if (!shell) tray.DoubleClick += (s, a) => Toggle();
        nudge = new Nudge(tray, Icon, Looking, Reveal);
    }
    /// You are looking at the desktop: it is shown, nothing covers it, and the keyboard is with it (or with the wallpaper or taskbar under it). Game mode counts while it is in front.
    bool Looking() {
        if (!Visible) return false; var h = Nudge.Front(); if (h == IntPtr.Zero) return !covered; if (AppWindow.Mine(h)) return false; /* Files and the other app windows are apps like any other */
        if (Nudge.PidOf(h) == Me) return Up || !covered;
        var c = Win.ClassOf(h); return !Up && !covered && (Win.IsDesktop(h) || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd");
    }
    /// A note about a chat was clicked: the desktop comes forward (what covers it goes down to the taskbar, a game included) with that chat open.
    void Reveal(string id) {
        if (!Visible) Toggle(); if (Up) Win.Raise(Handle); else Nudge.Clear(Bounds, Handle, Me, AppWindow.Mine);
        Activate(); ToPage(json.Serialize(new { t = "chat.show", id = id }));
    }
    void Toggle() { if (shell && Visible) { Say(new { t = "toast", text = "This is the whole desktop: there is no Windows desktop behind it to show." }); return; } if (Visible) Hide(); else { Show(); StayOnDesktop(); } if (view != null) view.IsVisible = Visible; foreach (var d in sides) { d.Visible = Visible; if (d.view != null) d.view.IsVisible = Visible; } }
    public bool Restarting; public void Restart() { Restarting = true; Quit(); } // closes like Quit, then Main starts a fresh copy
    /// The shell core stepped aside for Explorer until you sign out. Once Explorer's taskbar is up (up to 30 seconds), this starts again
    /// without --shell: the Alongside edition, on top of the normal desktop, until the next sign-in. If Explorer never comes, it stays.
    static bool aside; bool asiding;
    async void StepAside() {
        if (asiding || !shell || quitting) return; asiding = true;
        for (int i = 0; i < 120 && !quitting; i++) { if (Win.ExplorerUp()) { aside = true; Restart(); return; } await Task.Delay(250); }
        asiding = false;
    }
    /// The name of the signal that asks this copy to quit: one per app folder, so only Setup removing this very folder sets it.
    public static string QuitName(string appDir) { using (var h = System.Security.Cryptography.SHA1.Create()) return "Local\\WorkstationQuit." + BitConverter.ToString(h.ComputeHash(Encoding.UTF8.GetBytes(Path.GetFullPath(appDir).TrimEnd('\\').ToLowerInvariant()))).Replace("-", "").Substring(0, 16); }
    void QuitWhenAsked() { try { var e = new EventWaitHandle(false, EventResetMode.ManualReset, QuitName(Root)); new Thread(() => { e.WaitOne(); Post(Quit); }) { IsBackground = true, Name = "quit signal" }.Start(); } catch { } }
    void Quit() { quitting = true; if (bar != null) bar.Stop(); foreach (var w in apps.ToArray()) try { w.Close(); } catch { } /* their places are kept for next time */ if (dock != null) dock.Dispose(); /* a docked app gets its own frame back */ if (browser != null) try { browser.Dispose(); } catch { } /* its tabs are kept for next time */ if (voice != null) voice.Dispose(); tick.Stop(); if (tray != null) tray.Visible = false; try { engine.StandardInput.Close(); engine.WaitForExit(2500); } catch { } Application.Exit(); }

    /// Test hook, only with --dev: runs data/dev.js in the page, then saves the result and a picture.
    async Task Dev() {
        var f = Path.Combine(Data, "dev.js"); if ((devBusy || !ready) && File.Exists(f)) try { File.WriteAllText(Path.Combine(Data, "dev.wait"), devBusy ? "busy with the last one since " + devSince.ToString("HH:mm:ss") : "the page has not said it is ready"); } catch { } /* why a request waits, for the checks' notes */
        if (devBusy || !ready || !File.Exists(f)) return; devBusy = true; devSince = DateTime.Now;
        try { var js = File.ReadAllText(f); var view = js.StartsWith("//side") && sides.Count > 0 ? sides[0].view : this.view; var web = js.StartsWith("//bar") && bar != null && bar.Web != null ? bar.Web : view.CoreWebView2; /* //bar: the bar's own window */ File.Delete(f); if (js.Trim() == "//quit") { Quit(); return; } if (js.Trim() == "//split") { split = !split; Fit(); File.WriteAllText(Path.Combine(Data, "dev.out"), count + " screens, " + (1 + sides.Count) + " windows, main " + Bounds.Width + " wide"); return; }
            if (js.StartsWith("//cdp ")) { var c = js.Substring(6).Trim(); File.WriteAllText(Path.Combine(Data, "dev.out"), await view.CoreWebView2.CallDevToolsProtocolMethodAsync(c.Split(' ')[0], c.Contains(' ') ? c.Substring(c.IndexOf(' ') + 1) : "{}")); return; }
            if (js.StartsWith("//barshape")) { File.WriteAllText(Path.Combine(Data, "dev.out"), bar == null ? "no bar" : string.Join(" ", bar.Shape.Select(r => r.Left + "," + r.Top + "," + r.Right + "," + r.Bottom)) + (bar.Keys ? " keys" : "")); return; }
            if (js.StartsWith("//watch")) { File.WriteAllText(Path.Combine(Data, "dev.out"), watch == null ? "no watch" : await watch.Test(js, Path.Combine(Data, "dev.png"))); return; }
            if (js.StartsWith("//browser")) { File.WriteAllText(Path.Combine(Data, "dev.out"), browser == null ? "no browser" : await browser.Test(js, Path.Combine(Data, "dev.png"))); return; }
            if (js.StartsWith("//reels")) { File.WriteAllText(Path.Combine(Data, "dev.out"), reels == null ? "no reels" : await reels.Test(js, Path.Combine(Data, "dev.png"))); return; }
            var r = await web.ExecuteScriptAsync(js); await Task.Delay(900);
            var pic = new MemoryStream(); var cap = web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, pic); /* a picture can be slow (no graphics card in Windows Sandbox): the answer never waits more than 6 s for it */
            if (await Task.WhenAny(cap, Task.Delay(6000)) == cap) File.WriteAllBytes(Path.Combine(Data, "dev.png"), pic.ToArray());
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
            if (!first) { if (Process.GetProcessesByName("WorkstationShell").Length > 0) return; /* the whole-desktop edition: it is the desktop already (a Startup-folder shortcut run by Explorer after the escape key says nothing) */ MessageBox.Show("Workstation is already running. Its cube icon is by the clock.", "Workstation"); return; }
            var next = Staged(); // only the first copy swaps files, never one started while the app is already up
            if (next != null) try {
                one.ReleaseMutex(); one.Dispose(); one = null; // the new copy must be able to take it
                Process.Start(new ProcessStartInfo(next, string.Join(" ", args.Select(Quote))) { UseShellExecute = false, WorkingDirectory = Environment.CurrentDirectory }); return;
            } catch { if (one == null) { one = new Mutex(true, "Local\\ClaudeWorkstation", out first); if (!first) return; } } // it would not start: carry on as this one
            split = args.Contains("--split"); shell = args.Contains("--shell"); barOn = shell && !args.Contains("--bar-on-desk"); /* --bar-on-desk: the bar drawn on the desktop's page, as before its own window */ appsOn = shell && !args.Contains("--apps-on-desk"); /* --apps-on-desk: Files drawn on the desktop's page, as before its own windows */ Application.EnableVisualStyles(); var d = new Desk(args.Contains("--dev")); Application.Run(d);
            if (d.Restarting) { one.ReleaseMutex(); one.Dispose(); one = null; try { Process.Start(new ProcessStartInfo(Application.ExecutablePath, string.Join(" ", args.Where(x => !(aside && x == "--shell")).Select(Quote))) { UseShellExecute = false, WorkingDirectory = Environment.CurrentDirectory }); } catch { } } // Restart: a fresh copy, which also installs any staged update; after the core stepped aside, as the Alongside edition
        } finally { if (one != null) one.Dispose(); }
    }
}
