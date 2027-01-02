// WorkstationShell.exe: what Windows starts at sign-in instead of Explorer, in the whole-desktop edition.
// It does Explorer's quiet jobs (startup apps, tray icons, the open-windows list, being "the desktop" other apps look for)
// and keeps Workstation's own screen running. It stays small on purpose: if it crashes, the PC has no desktop.
//
//   WorkstationShell.exe             the real thing (only when set as your shell; refuses to run while Explorer is the desktop)
//   WorkstationShell.exe --test      beside Explorer, for checks: test window names, changes nothing, prints what happens
//   --split "<command>"              how a startup command is read (for checks)
//   --startup-list / --windows       print the startup apps or the open-windows list and quit (read-only)
//   --pins                           print Windows' taskbar pins as the 3D bar takes them (BarPins.cs; read-only)
//   --status / --install / --remove  whether it is your shell; make it your shell; give the desktop back to Explorer. With --test they
//                                    use a test key nothing in Windows reads (HKCU\Software\WorkstationShellTest\Winlogon), never yours
//   (an update)                      a new core waiting beside this one as WorkstationShell.new.exe goes in at the next start (Updated)
//   --open <folder> / --select <file>  what Windows runs to open a folder: passed to the running core (Folders.cs)
//   --accent RRGGBB / --admin <job>  Windows settings' helpers: Windows' colour call in a copy of its own (WinLook.cs); a change
//                                    only an administrator may make, after Windows' own permission question (WinAdmin.cs)
//
// Pipe requests (one JSON per line, {"id":n,"do":...}): hello, windows, window.focus / minimize / close / toggle {hwnd},
// tray, tray.click {key, button, x, y}, startup, status, explorer, quit; and whatever the parts answer (bar.set, apps.list...).
// Each request is answered on its own (see Answer): answers can come back in a different order from the requests.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

static class Core {
    public static readonly string Root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
    public static readonly string Data = Path.Combine(Directory.GetParent(Root).FullName, "data"), Dir = Path.Combine(Data, "shell");
    public static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 64 << 20 };
    public static bool Test; static readonly object logLock = new object();
    /// The last time something of the shell's own was used (a shortcut, the switcher): memory is tidied once it has rested a while (Host.Rest).
    public static DateTime LastBusy = DateTime.UtcNow; public static void Busy() { LastBusy = DateTime.UtcNow; }
    /// Something big was just made and the old copy dropped (the Files index read a drive again): tidied again at the next rest.
    public static volatile bool TidyAgain;
    /// The wall clock to a fraction of a millisecond (ms since 1970, as a page's performance.timeOrigin + performance.now()), so one
    /// press can be timed across the core, Workstation.exe and the bar's page (Keys.cs: "at" in a "keys" event).
    [DllImport("kernel32")] static extern void GetSystemTimePreciseAsFileTime(out long t);
    public static double Clock() { long t; GetSystemTimePreciseAsFileTime(out t); return (t - 116444736000000000L) / 10000.0; }
    /// Several test copies can run at once (one per helper) when each has its own WS_SHELL_TEST_ID: it ends every test name.
    public static readonly string TestId = Environment.GetEnvironmentVariable("WS_SHELL_TEST_ID") ?? "";
    const string WINLOGON = @"Software\Microsoft\Windows NT\CurrentVersion\Winlogon", TEST_WINLOGON = @"Software\WorkstationShellTest\Winlogon";
    /// Where the shell setting is: your account's real one, or in test mode a test key nothing in Windows reads.
    static string Winlogon { get { return Test ? TEST_WINLOGON : WINLOGON; } }

    public static void Log(string s) {
        try {
            lock (logLock) {
                Directory.CreateDirectory(Dir); var f = Path.Combine(Dir, Test ? "shell-test" + TestId + ".log" : "shell.log");
                if (File.Exists(f) && new FileInfo(f).Length > 1 << 20) File.Copy(f, f + ".old", true); else if (File.Exists(f)) { File.AppendAllText(f, DateTime.Now.ToString("s") + "  " + s + "\r\n"); return; }
                File.WriteAllText(f, DateTime.Now.ToString("s") + "  " + s + "\r\n");
            }
        } catch { }
    }

    [STAThread] static int Main(string[] a) {
        var args = new HashSet<string>(a, StringComparer.OrdinalIgnoreCase); Test = args.Contains("--test");
        if (args.Contains("--open") || args.Contains("--select")) return Folders.Forward(a, Test); /* a folder being opened (Folders.cs) */
        if (a.Length == 2 && a[0] == "--accent") return WinLook.AccentHelper(a[1]); /* Windows' colour call, in a copy of its own (WinLook.cs) */
        if (a.Length == 2 && a[0] == "--admin") return WinAdmin.Run(a[1]); /* a change only an administrator may make, after Windows asked (WinAdmin.cs) */
        if (args.Contains("--startup-list")) return Print(Startup.List());
        if (a.Length == 2 && a[0] == "--split") { string exe, rest; Startup.Split(Environment.ExpandEnvironmentVariables(a[1]), out exe, out rest); return Print(new { exe, args = rest }); }
        if (args.Contains("--pins")) return Print(BarPins.Windows(false)); /* Windows' taskbar pins as the bar would take them (BarPins.cs; read-only) */
        if (args.Contains("--windows")) return Print(new Tasks(new RawWindow("WorkstationShellPeek", "", N.WS_POPUP, N.WS_EX_TOOLWINDOW), new HashSet<IntPtr>(), (t, d) => { }).All());
        if (args.Contains("--status")) return Print(new { shell = ShellValue(), ours = IsOurs(ShellValue()), explorerDesktop = ExplorerIsDesktop(), guard = Guard.Read(), version = Version(), exe = Exe, test = Test });
        if (args.Contains("--install")) { try { Install(); } catch (Exception x) { Print(new { shell = ShellValue(), error = x.Message }); return 1; } return Print(new { shell = ShellValue() }); }
        if (args.Contains("--remove")) { Remove(); return Print(new { shell = ShellValue() }); }

        if (!Test && (ExplorerIsDesktop() || ExplorerStarting())) { Log("refused: Explorer is already the desktop"); return 2; } /* never a second taskbar next to Explorer's */
        if (!Test || Environment.GetEnvironmentVariable("WS_SHELL_SWAP_TEST") == "1") Updated(a); /* an update waiting beside this copy goes in first; in a test only when asked */
        bool first; using (var one = new Mutex(true, MutexName, out first)) {
            if (!first) { Log("another copy of the shell core is already running"); return 3; }
            if (!Test) {
                try { Environment.CurrentDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile); } catch { } /* what it starts (Explorer after the escape key, startup apps) inherits this folder: never Workstation's own, or Explorer would hold it open and Workstation could not be removed until sign-out */
                string why = Guard.Starting(); if (why != null) { Guard.Rollback(why, null); return 4; }
                AppDomain.CurrentDomain.UnhandledException += (s, e) => Guard.Crashed(e.ExceptionObject as Exception, a);
                Application.ThreadException += (s, e) => Guard.Crashed(e.Exception, a);
                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            }
            SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
            var host = new Host(Test); Log((Test ? "test " : "") + "shell core started"); Application.Run(host); host.Stop();
        }
        return 0;
    }

    static int Print(object o) { var s = Json.Serialize(o); using (var w = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false))) w.Write(s); return 0; }

    public static bool ExplorerIsDesktop() { var t = N.FindWindow("Shell_TrayWnd", null); return t != IntPtr.Zero && Path.GetFileName(N.ExeOf(N.Pid(t))).Equals("explorer.exe", StringComparison.OrdinalIgnoreCase); }
    /// An Explorer that started moments ago may be about to become the desktop (after the escape key, or a hand-back): give it
    /// up to 10 seconds to show its taskbar before taking over. One that has run a while is only a folder window.
    static bool ExplorerStarting() {
        var me = Process.GetCurrentProcess().SessionId;
        var young = Process.GetProcessesByName("explorer").Where(p => { try { return p.SessionId == me && (DateTime.Now - p.StartTime).TotalSeconds < 30; } catch { return false; } }).ToList();
        if (young.Count == 0) return false;
        for (int i = 0; i < 40; i++) { if (ExplorerIsDesktop()) return true; if (young.All(p => { try { return p.HasExited; } catch { return true; } })) return false; Thread.Sleep(250); }
        return false;
    }
    public static string Exe { get { return Path.Combine(Root, "WorkstationShell.exe"); } }
    static string MutexName { get { return Test ? "Local\\WorkstationShellTest" + TestId : "Local\\WorkstationShell"; } }
    /// The one version both editions share (app\version.json), or null.
    static string Version() { try { var m = System.Text.RegularExpressions.Regex.Match(File.ReadAllText(Path.Combine(Root, "version.json")), "\"version\"\\s*:\\s*\"([^\"]+)\""); return m.Success ? m.Groups[1].Value : null; } catch { return null; } }
    public static string ShellValue() { using (var k = Registry.CurrentUser.OpenSubKey(Winlogon)) return k == null ? null : k.GetValue("Shell") as string; }
    public static bool IsOurs(string v) { return v != null && v.IndexOf("WorkstationShell.exe", StringComparison.OrdinalIgnoreCase) >= 0; }
    /// For your account only. Other accounts, Safe Mode and the PC-wide setting keep Explorer. It never points at a file that isn't
    /// there: the core and Workstation.exe beside it must both be in place first.
    public static void Install() {
        if (!File.Exists(Exe)) throw new FileNotFoundException("The shell core is missing: " + Exe);
        if (!File.Exists(Path.Combine(Root, "Workstation.exe"))) throw new FileNotFoundException("Workstation.exe is missing beside the shell core.");
        using (var k = Registry.CurrentUser.CreateSubKey(Winlogon)) k.SetValue("Shell", "\"" + Exe + "\"", RegistryValueKind.String); Log("set as the shell for this account" + (Test ? " (test key)" : ""));
    }
    /// Gives the desktop back to Explorer from the next sign-in. Only removes the setting if it is ours.
    public static void Remove() { using (var k = Registry.CurrentUser.OpenSubKey(Winlogon, true)) if (k != null && IsOurs(k.GetValue("Shell") as string)) k.DeleteValue("Shell", false); FolderOpener.HandBack(); Log("shell setting removed: Explorer from the next sign-in" + (Test ? " (test key)" : "")); }

    /// An update can't replace the running core, so it waits beside it as WorkstationShell.new.exe (app/update.mjs, checked there to
    /// start). It goes in here, at the core's next start (your next sign-in): this copy steps aside as WorkstationShell.old.exe (Windows
    /// lets a running program be renamed), the new one takes its name and is started, and this copy watches it take over: holding the
    /// core's lock within 20 seconds and still holding it 5 seconds later. If it doesn't, the new one is ended and kept as
    /// WorkstationShell.bad.exe (never tried again), the old one goes back, and this copy carries on as the shell as before. The Guard
    /// counts every start either way, so a new core that fails later still hands the desktop back to Explorer.
    /// The copy that handed over never ends: Windows started it as the shell and would start another if it did. It sleeps, with no
    /// windows, until you sign out.
    static void Updated(string[] a) {
        string next = Path.Combine(Root, "WorkstationShell.new.exe"), old = Path.Combine(Root, "WorkstationShell.old.exe"), bad = Path.Combine(Root, "WorkstationShell.bad.exe");
        foreach (var f in Directory.GetFiles(Root, "WorkstationShell.old*.exe")) try { File.Delete(f); } catch { } /* the copy that handed over last time (asleep until that sign-out) */
        if (!File.Exists(next) || a.Contains("--updated", StringComparer.OrdinalIgnoreCase)) return;
        try {
            if (Same(next, Exe) || File.Exists(bad) && Same(next, bad)) { File.Delete(next); return; } /* nothing new, or the one that failed before */
            if (!Process.GetCurrentProcess().MainModule.FileName.Equals(Exe, StringComparison.OrdinalIgnoreCase)) return;
            if (File.Exists(old)) old = Path.Combine(Root, "WorkstationShell.old." + DateTime.Now.Ticks + ".exe");
            File.Move(Exe, old);
            try { File.Move(next, Exe); } catch (Exception x) { File.Move(old, Exe); Log("update: the new shell core would not move in: " + x.Message); return; }
        } catch (Exception x) { Log("update: could not put the new shell core in place: " + x.Message); return; }
        Log("update: the new shell core is in place; starting it");
        Process p = null; bool up = false;
        try {
            p = Process.Start(new ProcessStartInfo(Exe, string.Join(" ", a.Select(Quote).Concat(new[] { "--updated" }))) { UseShellExecute = false, WorkingDirectory = Root });
            for (var until = DateTime.UtcNow.AddSeconds(20); DateTime.UtcNow < until && !up; Thread.Sleep(250)) { up = Held(); if (!up && p.HasExited) { Thread.Sleep(2000); up = Held(); break; } } /* ended at once: only a copy it restarted could hold the lock */
            if (up) { Thread.Sleep(5000); up = Held(); }
        } catch (Exception x) { Log("update: the new shell core did not start: " + x.Message); }
        if (up) { Log("update: the new shell core took over; this copy sleeps until sign-out"); Thread.Sleep(Timeout.Infinite); }
        try { if (p != null && !p.HasExited) { p.Kill(); p.WaitForExit(5000); } } catch { }
        for (int i = 0; i < 20; i++) try { if (File.Exists(bad)) File.Delete(bad); File.Move(Exe, bad); File.Move(old, Exe); break; } catch { Thread.Sleep(250); }
        Log("update: the new shell core did not take over: the old one is back (the new one is kept as WorkstationShell.bad.exe)");
        var s = Guard.Read(); s.update = DateTime.Now.ToString("s") + " the new shell core did not start; the old one is back"; Guard.Write(s);
    }
    /// Whether a copy of the core holds its lock (is running as the shell, or as the test copy).
    static bool Held() { Mutex m; if (!Mutex.TryOpenExisting(MutexName, out m)) return false; m.Dispose(); return true; }
    static bool Same(string x, string y) { try { return File.Exists(x) && File.Exists(y) && new FileInfo(x).Length == new FileInfo(y).Length && File.ReadAllBytes(x).SequenceEqual(File.ReadAllBytes(y)); } catch { return false; } }
    static string Quote(string s) { return s.Length > 0 && s.IndexOfAny(new[] { ' ', '\t', '"' }) < 0 ? s : "\"" + s.Replace("\"", "\\\"") + "\""; }
}

/// The safety net. A shell that fails leaves a black screen, so: 3 sign-ins in a row that didn't last a minute, or 3 crashes in
/// 2 minutes, and it gives the desktop back to Explorer (now and from then on) and leaves a note saying why.
static class Guard {
    static string File_ { get { return Path.Combine(Core.Dir, "guard.json"); } }
    public class State { public int failedStarts; public List<long> crashes = new List<long>(); public string rolledBack, update; }
    public static State Read() { try { return Core.Json.Deserialize<State>(File.ReadAllText(File_)) ?? new State(); } catch { return new State(); } }
    public static void Write(State s) { try { Directory.CreateDirectory(Core.Dir); File.WriteAllText(File_, Core.Json.Serialize(s)); } catch { } }
    static long Now { get { return DateTime.UtcNow.Ticks / 10000000; } }

    /// Returns why we must not start, or null. Counts this start as failed until Healthy() says it lasted.
    public static string Starting() {
        var s = Read();
        if (!File.Exists(Path.Combine(Core.Root, "Workstation.exe"))) return "Workstation.exe is missing";
        if (s.failedStarts >= 3) return "the last 3 sign-ins failed";
        s.failedStarts++; Write(s); return null;
    }
    public static void Healthy() { var s = Read(); if (s.failedStarts != 0) { s.failedStarts = 0; Write(s); } }
    /// Signing out before the first minute is not a failure.
    public static void Undo() { var s = Read(); if (s.failedStarts > 0) { s.failedStarts--; Write(s); } }

    public static void Crashed(Exception x, string[] args) {
        Core.Log("crashed: " + x);
        var s = Read(); s.crashes = s.crashes.Where(t => Now - t < 120).ToList(); s.crashes.Add(Now); s.failedStarts = Math.Max(0, s.failedStarts - 1); Write(s);
        if (s.crashes.Count >= 3) Rollback("it crashed 3 times in 2 minutes", Host.Current);
        else { Host.Current?.Release(); try { Process.Start(new ProcessStartInfo(Core.Exe, "--again") { UseShellExecute = false }); } catch { Rollback("it could not restart itself", null); } }
        Environment.Exit(1);
    }

    /// Gives the desktop back to Explorer: removes the setting, lets go of the shell windows so Explorer can take them, starts it.
    public static void Rollback(string why, Host host) {
        Core.Log("giving the desktop back to Explorer: " + why);
        var s = Read(); s.rolledBack = DateTime.Now.ToString("s") + " " + why; s.failedStarts = 0; s.crashes.Clear(); Write(s);
        try { Core.Remove(); } catch (Exception x) { Core.Log("could not remove the setting: " + x.Message); }
        if (host != null) host.Release();
        try { Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe")) { UseShellExecute = true }); } catch (Exception x) { Core.Log("could not start Explorer: " + x.Message); }
    }
}

/// The running shell: its windows, the private pipe Workstation's screen talks through, startup apps and the desktop's upkeep.
class Host : ApplicationContext {
    public static Host Current;
    readonly ManualResetEventSlim listening = new ManualResetEventSlim();
    readonly ShellContext ctx; List<IShellPart> parts = new List<IShellPart>(); bool stopped;
    readonly bool test; readonly RawWindow hook; RawWindow desktop; readonly Tray tray; readonly Tasks tasks;
    readonly List<StreamWriter> clients = new List<StreamWriter>(); readonly SynchronizationContext ui = SynchronizationContext.Current;
    readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer { Interval = 3000 };
    readonly DateTime born = DateTime.UtcNow; bool healthy, released, dormant; int missing, restarts; DateTime restartWindow = DateTime.UtcNow;
    const int ESCAPE = 1; const string DESK_MUTEX = "Local\\ClaudeWorkstation";
    public string PipeName { get { return Test ? "workstation-shell-test" + Core.TestId : "workstation-shell"; } }
    bool Test { get { return test; } }

    public Host(bool test) {
        Current = this; this.test = test;
        hook = new RawWindow(test ? "WorkstationTestShellHook" + Core.TestId : "WorkstationShellHook", "", N.WS_POPUP, N.WS_EX_TOOLWINDOW);
        if (!test) {
            desktop = new RawWindow("Progman", "Program Manager", N.WS_POPUP, N.WS_EX_TOOLWINDOW, SystemInformation.VirtualScreen.X, SystemInformation.VirtualScreen.Y, SystemInformation.VirtualScreen.Width, SystemInformation.VirtualScreen.Height);
            if (!N.SetShellWindow(desktop.Handle)) Core.Log("Windows did not accept us as the desktop window (another shell window exists)");
        }
        tray = new Tray(test, Say);
        var mine = new HashSet<IntPtr> { hook.Handle, tray.Window.Handle }; if (desktop != null) mine.Add(desktop.Handle);
        tasks = new Tasks(hook, mine, Say);
        ctx = new ShellContext { Test = test, Say = Say, Post = Post, Hook = hook, Tray = tray, Tasks = tasks, Mine = mine };
        hook.OnMessage = (m, w, l) => {
            if (m == tasks.ShellHook) { tasks.Hook(w, l); foreach (var f in ctx.ShellHook) try { f(w, l); } catch (Exception x) { Core.Log("shell hook part: " + x.Message); } return IntPtr.Zero; }
            foreach (var f in ctx.HookMessage) { IntPtr? r = null; try { r = f(m, w, l); } catch (Exception x) { Core.Log("part message " + m + ": " + x.Message); } if (r.HasValue) return r; }
            if (m == N.WM_HOTKEY && w.ToInt64() == ESCAPE) { Escape(); return IntPtr.Zero; }
            if (m == 0x16 /* WM_ENDSESSION */ && w != IntPtr.Zero) { if (!healthy && !test) Guard.Undo(); Core.Log("session ending"); }
            return null;
        };
        if (!test) {
            if (!N.SetTaskmanWindow(hook.Handle)) Core.Log("Windows did not accept us as the taskbar"); /* without it, minimised windows are parked in a corner even with ARW_HIDE */
            HideMinimized(); tray.Announce(); Ready();
            if (!N.RegisterHotKey(hook.Handle, ESCAPE, N.MOD_CONTROL | N.MOD_SHIFT | N.MOD_WIN | N.MOD_NOREPEAT, 'E')) Core.Log("the escape key (Ctrl+Shift+Win+E) is taken by another app");
            StartDesk(); new Thread(RunStartupOnce) { IsBackground = true, Name = "startup apps" }.Start();
        }
        Launcher.Use(ctx); parts = Parts.StartAll(ctx);
        tick.Tick += (s, e) => Upkeep(); tick.Start();
        new Thread(Listen) { IsBackground = true, Name = "pipe" }.Start(); listening.Wait(3000); /* "ready" only once the pipe can be opened */
        Say("ready", new { test, pipe = PipeName, tray = tray.Window.Handle.ToInt64(), hook = hook.Handle.ToInt64() });
    }

    /// Without a taskbar, Windows parks minimised windows as small bars at the bottom of the screen. Explorer hides them; so do we.
    static void HideMinimized() {
        var m = new N.MINIMIZEDMETRICS { cbSize = System.Runtime.InteropServices.Marshal.SizeOf(typeof(N.MINIMIZEDMETRICS)) };
        N.SystemParametersInfo(N.SPI_GETMINIMIZEDMETRICS, (uint)m.cbSize, ref m, 0); m.iArrange |= (int)N.ARW_HIDE; N.SystemParametersInfo(N.SPI_SETMINIMIZEDMETRICS, (uint)m.cbSize, ref m, 0);
    }

    /// Tells Windows the desktop is up, so it stops holding back startup work (it waits up to about 30 seconds otherwise).
    static void Ready() {
        foreach (var name in new[] { "Local\\ShellDesktopSwitchEvent", "Global\\msgina: ShellReadyEvent", "msgina: ShellReadyEvent" }) {
            var e = N.OpenEvent(0x2 /* EVENT_MODIFY_STATE */, false, name); if (e != IntPtr.Zero) { N.SetEvent(e); N.CloseHandle(e); }
        }
    }

    /// Once per sign-in: a marker in "Volatile Environment", which Windows clears at sign-out, stops a restarted core running them twice.
    void RunStartupOnce() {
        try {
            using (var k = Registry.CurrentUser.OpenSubKey("Volatile Environment", true)) { if (k == null || k.GetValue("WorkstationStartupRan") != null) return; k.SetValue("WorkstationStartupRan", "1"); }
            Thread.Sleep(2000);
            Startup.Run((it, err) => { Core.Log("startup " + (err == null ? "started " : "failed ") + it.name + (err == null ? "" : ": " + err)); Post(() => Say("startup.ran", new { it.name, it.where, error = err })); });
        } catch (Exception x) { Core.Log("startup apps: " + x.Message); }
    }

    /// Starts Workstation's screen, and again if it goes away. Its own Restart starts a new copy, so a gap of one check is allowed.
    void StartDesk() {
        try { Process.Start(new ProcessStartInfo(Path.Combine(Core.Root, "Workstation.exe"), "--shell") { UseShellExecute = false, WorkingDirectory = Core.Root }); }
        catch (Exception x) { Core.Log("could not start Workstation: " + x.Message); }
    }
    static bool DeskRunning() { Mutex m; if (!Mutex.TryOpenExisting(DESK_MUTEX, out m)) return false; m.Dispose(); return true; }

    void Upkeep() {
        tray.Prune();
        if (test) return;
        if (Core.TidyAgain) { Core.TidyAgain = false; rested = false; } /* the Files index's new reading is in place: its old one and the reading's leftovers go at the next rest */
        if ((DateTime.UtcNow - Core.LastBusy).TotalSeconds < 45) rested = false; else if (!rested) Rest();
        if (!healthy && (DateTime.UtcNow - born).TotalSeconds > 60) { healthy = true; Guard.Healthy(); Core.Log("healthy"); }
        if (DeskRunning()) { missing = 0; return; }
        if (++missing < 2) return;
        if ((DateTime.UtcNow - restartWindow).TotalMinutes > 2) { restartWindow = DateTime.UtcNow; restarts = 0; }
        if (++restarts > 5) { tick.Stop(); Guard.Rollback("Workstation's screen stopped 5 times in 2 minutes", this); ExitThread(); return; }
        Core.Log("Workstation's screen is not running: starting it"); missing = 0; StartDesk();
    }

    /// Ctrl+Shift+Win+E: real Explorer, right now, for this sign-in only. Workstation keeps running on top of it, as the
    /// Alongside edition does; the next sign-in is the whole desktop again.
    /// It doesn't quit: Windows would see its shell end and start it again a moment later, fighting Explorer. It steps aside and
    /// sleeps until sign-out instead, answering only "hello" (dormant: true) so Workstation's screen knows to work alongside Explorer.
    void Escape() {
        if (dormant) return; Core.Log("escape key: Explorer for this sign-in"); tick.Stop(); Stop(); dormant = true;
        try { Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe")) { UseShellExecute = true }); } catch (Exception x) { Core.Log("could not start Explorer: " + x.Message); }
        Say("dormant", new { why = "escape" });
    }

    /// Lets go of everything that makes us the shell, so Explorer can take over.
    public void Release() {
        if (released) return; released = true;
        try { N.UnregisterHotKey(hook.Handle, ESCAPE); N.DeregisterShellHookWindow(hook.Handle); } catch { }
        try { N.DestroyWindow(tray.Window.Handle); if (desktop != null) N.DestroyWindow(desktop.Handle); desktop = null; } catch { }
    }
    public void Stop() { if (stopped) return; stopped = true; foreach (var p in parts) try { p.Stop(); } catch (Exception x) { Core.Log("stopping " + p.Name + ": " + x.Message); } Release(); }

    void Post(Action a) { ui.Post(_ => a(), null); }

    /// Memory at rest: 45 seconds after the shell's own things were last used, once. The switcher lets go of its screen-sized picture (made
    /// again, untouched, at the next Alt+Tab), what is no longer used is collected, and the working set is given back to Windows (what is
    /// still used comes back by itself, from memory, not from disk, unless the PC needed the room). Used again: tidied again after the next rest.
    bool rested;
    void Rest() {
        rested = true;
        try {
            if (Switcher.Current != null) Switcher.Current.Rest();
            System.Runtime.GCSettings.LargeObjectHeapCompactionMode = System.Runtime.GCLargeObjectHeapCompactionMode.CompactOnce; GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect();
            Post(() => N.EmptyWorkingSet(Process.GetCurrentProcess().Handle)); /* after the switcher's thread has let its picture go */
        } catch (Exception x) { Core.Log("rest: " + x.Message); }
    }

    /// Every change goes to everyone listening on the pipe, one JSON line each. In test mode it is also printed.
    public void Say(string ev, object data) {
        var line = Core.Json.Serialize(new { ev, data });
        if (test) { try { Console.Out.WriteLine(line); Console.Out.Flush(); } catch { } }
        lock (clients) foreach (var c in clients.ToList()) try { c.WriteLine(line); c.Flush(); } catch { clients.Remove(c); }
    }

    /// The private pipe: only this Windows account can open it. One JSON request per line, one JSON answer per line, plus events.
    void Listen() {
        var sec = new PipeSecurity(); sec.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User, PipeAccessRights.FullControl, AccessControlType.Allow));
        while (true) {
            NamedPipeServerStream p;
            try { p = new NamedPipeServerStream(PipeName, PipeDirection.InOut, NamedPipeServerStream.MaxAllowedServerInstances, PipeTransmissionMode.Byte, PipeOptions.Asynchronous, 1 << 16, 1 << 16, sec); }
            catch (Exception x) { Core.Log("pipe: " + x.Message); Thread.Sleep(2000); continue; }
            listening.Set(); p.WaitForConnection(); new Thread(() => Serve(p)) { IsBackground = true, Name = "pipe client" }.Start();
        }
    }

    void Serve(NamedPipeServerStream p) {
        var r = new StreamReader(p, new UTF8Encoding(false)); var w = new StreamWriter(p, new UTF8Encoding(false));
        lock (clients) clients.Add(w);
        try {
            string line;
            while ((line = r.ReadLine()) != null) {
                Dictionary<string, object> q; try { q = Core.Json.Deserialize<Dictionary<string, object>>(line); } catch { continue; }
                if (q == null) continue;
                Answer(q, reply => { lock (clients) { try { w.WriteLine(reply); w.Flush(); } catch { } } });
            }
        } catch { } finally { lock (clients) clients.Remove(w); try { p.Dispose(); } catch { } }
    }

    /// How long a request may wait for the desktop's thread before it is answered "busy" (and then never done late).
    const int BUSY_MS = 8000;

    /// Each request is answered on its own, so a slow one never holds up the next: the pipe reads on while it runs, and answers
    /// go back in whatever order they finish (each has its id). Requests run on the desktop's thread, where the parts live; a part
    /// that has to wait answers with a Task, which is sent when it finishes without holding that thread.
    void Answer(Dictionary<string, object> q, Action<string> send) {
        var id = q.ContainsKey("id") ? q["id"] : null; int state = 0; /* 0 waiting for the desktop's thread, 1 running, 2 answered "busy" */
        Action<object, string> reply = (data, error) => send(Core.Json.Serialize(error == null ? (object)new { id, ok = true, data } : new { id, ok = false, error }));
        Post(() => {
            if (Interlocked.CompareExchange(ref state, 1, 0) != 0) return;
            object answer; try { answer = Do(q); } catch (Exception x) { reply(null, x.Message); return; }
            var later = answer as System.Threading.Tasks.Task<object>;
            if (later == null) { reply(answer, null); return; }
            later.ContinueWith(t => { if (t.IsFaulted) reply(null, t.Exception.InnerExceptions.Count > 0 ? t.Exception.InnerExceptions[0].Message : t.Exception.Message); else reply(t.Result, null); });
        });
        System.Threading.Tasks.Task.Delay(BUSY_MS).ContinueWith(_ => {
            if (Interlocked.CompareExchange(ref state, 2, 0) != 0) return;
            Core.Log("pipe: " + Convert.ToString(q.ContainsKey("do") ? q["do"] : "") + " waited " + BUSY_MS + " ms for the desktop's thread: answered busy");
            reply(null, "The desktop's shell is busy; try again in a moment.");
        });
    }

    static string S(Dictionary<string, object> q, string k) { return q.ContainsKey(k) && q[k] != null ? Convert.ToString(q[k]) : ""; }
    static long L(Dictionary<string, object> q, string k) { return q.ContainsKey(k) && q[k] != null ? Convert.ToInt64(q[k]) : 0; }

    object Do(Dictionary<string, object> q) {
        if (dormant && S(q, "do") != "hello" && S(q, "do") != "status") throw new InvalidOperationException("The shell has stepped aside for Explorer until you sign out.");
        switch (S(q, "do")) {
            case "hello": return new { test, dormant, pid = Process.GetCurrentProcess().Id, since = born.ToString("o"), healthy, parts = parts.Select(p => p.Name).ToList() };
            case "tray": return tray.All();
            case "tray.click": return tray.Click(S(q, "key"), S(q, "button"), (int)L(q, "x"), (int)L(q, "y"));
            case "windows": return tasks.All();
            case "window.focus": return tasks.Focus(L(q, "hwnd"));
            case "window.minimize": return tasks.Minimize(L(q, "hwnd"));
            case "window.close": return tasks.Close(L(q, "hwnd"));
            case "window.toggle": return tasks.Toggle(L(q, "hwnd"));
            case "startup": return Startup.List();
            case "status": { var me = Process.GetCurrentProcess(); return new { shell = Core.ShellValue(), ours = Core.IsOurs(Core.ShellValue()), guard = Guard.Read(), memory = new { managed = GC.GetTotalMemory(false), privateBytes = me.PrivateMemorySize64, workingSet = me.WorkingSet64, rested } }; } /* memory: how much is the .NET heap, for the benchmark and checks */
            case "explorer": if (test) return false; Post(Escape); return true;
            case "quit": if (!test) throw new InvalidOperationException("The shell only quits in test mode; use \"explorer\" to hand over."); Post(ExitThread); return true;
        }
        var what = S(q, "do");
        foreach (var p in parts) { object answer; if (p.Do(what, q, out answer)) return answer; }
        throw new InvalidOperationException("unknown request " + what);
    }
}
