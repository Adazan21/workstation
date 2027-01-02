// Keyboard shortcuts Explorer used to answer. Without Explorer, Windows key shortcuts like Win+E or Win+D do nothing, so the
// shell watches the keyboard (only in the whole-desktop edition) and answers them: some itself (snapping windows, showing the
// desktop, Settings), the rest by telling Workstation's screen ("keys" event: open the launcher, Files, the Run box...).
// Shortcuts Windows still answers by itself are left alone: Win+L (lock), Ctrl+Alt+Del, and Ctrl+Shift+Win+E, our escape key.
// Print Screen was Explorer's too: with no Explorer it does nothing useful (Win+Print Screen saves nothing; with Windows' setting "Use
// the Print screen key to open screen capture" on, Print Screen opens nothing). So Print Screen opens our snip overlay when that
// setting is on (Windows 11's default) and otherwise copies every screen and saves it; Win+Print Screen always copies and saves every
// screen (Snip.cs). Alt+Print Screen (the window in front, to the clipboard) is Windows' own and still works, so it is left alone.
// Alt+Tab and Win+Tab are our own switcher (Switcher.cs): every key is shown to it first, and while it is open it keeps the ones it uses.
// Win+V (clipboard history), Win+. and Win+; (emoji) and Win+H (voice typing) were Explorer's too: with no Explorer they show nothing
// (tests\sandbox\checks\inputs.ps1). They go to the screen, which shows Workstation's own (typing.js), with the window you were in, so what
// you pick is typed there (Typing.cs, ClipHistory.cs).
// Windows + Space (the list of keyboard layouts, drawn by Explorer) is our own list too (Keyboards.cs), shown to it next.
// Win+G, Win+Alt+Print Screen and Win+Alt+R are our own Game Bar's (GameBar.cs): Windows' Game Bar never shows without Explorer.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

class Keys : IShellPart {
    public string Name { get { return "keys"; } }
    ShellContext ctx; IntPtr hook; K.LowLevelProc proc; /* kept here so the collector never frees it while Windows still calls it */
    bool winDown, combo, printSeen; string printAct; readonly List<IntPtr> hidden = new List<IntPtr>(); /* windows Win+D put away, to bring back */

    public void Start(ShellContext c) {
        ctx = c; if (c.Test) return; /* test mode never watches the real keyboard */
        proc = Hook; hook = K.SetWindowsHookEx(13 /* WH_KEYBOARD_LL */, proc, N.GetModuleHandle(null), 0);
        if (hook == IntPtr.Zero) Core.Log("keys: Windows would not let us watch the keyboard");
    }
    public void Stop() { if (hook != IntPtr.Zero) { K.UnhookWindowsHookEx(hook); hook = IntPtr.Zero; } }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "keys.decide": answer = Decide((int)Q.L(q, "vk"), Q.B(q, "win"), Q.B(q, "shift"), Q.B(q, "ctrl"), Q.B(q, "alt"), Q.B(q, "printSnips")); return true;
            case "keys.printsnips": answer = PrintSnips(); return true;
            case "keys.snap": answer = Snap(Q.S(q, "dir"), Box(q, "work"), Box(q, "frame"), Box(q, "rect"), Q.B(q, "maximized")); return true;
            case "keys.do": if (ctx.Test) { answer = new { would = Q.S(q, "action") }; return true; } answer = Act(Q.S(q, "action")); return true;
            case "keys.state": answer = new { watching = hook != IntPtr.Zero, hidden = hidden.Count }; return true;
        }
        return false;
    }

    /// What a key press means. Returns null for keys we leave to Windows or the app. Ctrl or Alt held means it isn't ours:
    /// that keeps Ctrl+Shift+Win+E (the escape key) and app shortcuts working.
    /// printSnips: Windows' setting "Use the Print screen key to open screen capture" (PrintSnips reads it).
    public static string Decide(int vk, bool win, bool shift, bool ctrl, bool alt, bool printSnips = false) {
        if (win && alt && !ctrl && !shift) { if (vk == 0x2C) return "game-shot"; if (vk == 0x52) return "game-record"; } /* the Game Bar's own shortcuts (GameBar.cs): a screenshot of the game, a clip */
        if (vk == 0x2C /* Print Screen */) return ctrl || alt ? null : win ? "screenshot" : shift ? null : printSnips ? "screenclip" : "screenshot";
        if (!win || ctrl || alt) return null;
        if (shift) {
            switch (vk) { case 0x25: return "screen:left"; case 0x27: return "screen:right"; case 0x4D: return "restore-all"; case 0x53: return "screenclip"; }
            return null;
        }
        if (vk >= 0x31 && vk <= 0x39) return "app:" + (vk - 0x30); if (vk == 0x30) return "app:10";
        switch (vk) {
            case 0x45: return "files"; case 0x44: return "desktop"; case 0x52: return "run"; case 0x49: return "settings"; case 0x58: return "power";
            case 0x41: return "quick"; case 0x4E: return "notifications"; case 0x53: return "search"; case 0x4D: return "minimize-all"; case 0x09: return "switcher";
            case 0x47: return "gamebar"; /* Win+G: our own Game Bar (Windows' is a Store app that never shows without Explorer) */
            case 0x25: return "snap:left"; case 0x27: return "snap:right"; case 0x26: return "snap:up"; case 0x28: return "snap:down";
            case 0x56: return "clipboard"; case 0xBE: case 0xBA: return "emoji"; case 0x48: return "dictate"; /* Win+V, Win+. or Win+;, Win+H */
        }
        return null; /* Win+L, Win+P, Win+Ctrl+...: Windows' own */
    }

    IntPtr Hook(int code, IntPtr w, IntPtr l) {
        if (code >= 0) {
            var k = (K.KBD)Marshal.PtrToStructure(l, typeof(K.KBD)); int msg = (int)w.ToInt64(); bool down = msg == 0x100 || msg == 0x104, up = msg == 0x101 || msg == 0x105;
            if (Switcher.Current != null && Switcher.Current.Key(k, down, up, winDown)) return (IntPtr)1; /* Alt+Tab, and keys while the switcher is open (Switcher.cs) */
            if (KeyboardPicker.Current != null && KeyboardPicker.Current.Key(k.vk, down, up, winDown)) { if (winDown) combo = true; return (IntPtr)1; } /* Windows + Space: our list of keyboard layouts (Keyboards.cs) */
            if (k.vk == 0x5B || k.vk == 0x5C) {
                if (down) { if (!winDown) combo = false; winDown = true; }
                if (up) { var solo = winDown && !combo && !Held(0x11) && !Held(0x12); winDown = false; if (solo) { var at = Core.Clock(); ctx.Post(() => Act("launcher", at)); } } /* at: when the key came up, for the screen's own timing */
            } else if (down && winDown) {
                combo = true; if (k.vk == 0x2C) { printSeen = true; printAct = null; } /* Win+Print Screen: its "up" isn't done again below */ var a = Decide(k.vk, true, Held(0x10), Held(0x11), Held(0x12));
                if (a == "gamebar" && GameBar.Current != null && !GameBar.Current.Ours) a = null; /* Settings: Win+G left to Windows */
                if (a != null) { var at = Core.Clock(); ctx.Post(() => Act(a, at)); return (IntPtr)1; } /* ours: Windows and the app never see it; at: when the key went down, for the screen's own timing */
            } else if (k.vk == 0x2C && down) {
                printSeen = true; printAct = Decide(k.vk, false, Held(0x10), Held(0x11), Held(0x12), PrintSnips()); if (printAct != null) return (IntPtr)1;
            } else if (k.vk == 0x2C && up) { /* done once, as it comes up; some keyboards send only the "up" */
                var a = printSeen ? printAct : Decide(k.vk, false, Held(0x10), Held(0x11), Held(0x12), PrintSnips()); printSeen = false; printAct = null;
                if (a != null) { ctx.Post(() => Act(a)); return (IntPtr)1; }
            }
        }
        return K.CallNextHookEx(hook, code, w, l);
    }
    static bool Held(int vk) { return (K.GetAsyncKeyState(vk) & 0x8000) != 0; }
    /// Windows' setting "Use the Print screen key to open screen capture" (Settings, Accessibility, Keyboard). Missing means
    /// Windows' default: on in Windows 11 from 22H2 (build 22621), off before. Read again at most every 5 seconds.
    static bool printSnips; static DateTime printRead;
    public static bool PrintSnips() {
        if ((DateTime.UtcNow - printRead).TotalSeconds < 5) return printSnips; printRead = DateTime.UtcNow;
        try { using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Control Panel\Keyboard")) { var v = k == null ? null : k.GetValue("PrintScreenKeyForSnippingEnabled"); printSnips = v != null ? Convert.ToInt32(v) != 0 : Build() >= 22621; } }
        catch { printSnips = false; }
        return printSnips;
    }
    /// Windows' build number (Environment.OSVersion says 9200 to programs like this one, which don't declare newer Windows).
    static int Build() { try { using (var k = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion")) return int.Parse(Convert.ToString(k.GetValue("CurrentBuildNumber"))); } catch { return 0; } }

    /// Does what a shortcut means. Things only the screen can show go to it as a "keys" event.
    object Act(string a, double at = 0) {
        if (at > 0 && (a == "quick" || a == "notifications" || a == "launcher" || a == "search")) { /* the panels the bar's window shows: told first, before anything else is looked at (Target is not theirs), and timed */
            var t1 = Core.Clock(); ctx.Say("keys", new { action = a, at = Math.Round(at, 2) }); Core.Busy();
            if (Switcher.Current != null) Switcher.Current.Hide();
            Core.Log("keys: " + a + " told " + (Core.Clock() - at).ToString("0.00") + " ms after the key (on the desktop's thread after " + (t1 - at).ToString("0.00") + ")"); return true;
        }
        try {
            Core.Busy(); /* the shell is in use: its memory is tidied only once it rests again (Host.Rest) */
            if (Switcher.Current != null) { if (a == "switcher") return Switcher.Current.Overview("keys"); Switcher.Current.Hide(); } /* Win+Tab is our own overview; any other shortcut closes it */
            /* Win+I ("settings") goes to the screen too: it opens our own Windows settings window (winset.js). Windows' Settings app can't show a
               window without Explorer (its process starts and shows nothing, and Windows' call waits 45 seconds before saying so: Launcher.cs),
               so asking for it here showed nothing at all. Measured in Sandbox, tests/bench/RESULTS.md. */
            if (a == "screenclip") { if (Snip.Current == null) return false; Snip.Current.Begin("keys"); return true; } /* our own overlay: Windows' needs Explorer (Snip.cs) */
            if (a == "screenshot") { if (Snip.Current == null) return false; Snip.Current.Whole("keys", ""); return true; } /* every screen, copied and saved */
            if (a == "gamebar" || a == "game-shot" || a == "game-record") { var gb = GameBar.Current; if (gb == null) return false; return a == "gamebar" ? gb.Toggle("keys") : a == "game-shot" ? gb.Shot("keys") : gb.Record(null); } /* GameBar.cs */
            if (a == "desktop") return ToggleDesktop();
            if (a == "minimize-all") { hidden.Clear(); foreach (var t in ctx.Tasks.All()) { var h = (IntPtr)t.hwnd; if (!N.IsIconic(h)) { hidden.Add(h); N.ShowWindow(h, 6); } } return true; }
            if (a == "restore-all") { RestoreHidden(); return true; }
            if (a.StartsWith("snap:")) return SnapForeground(a.Substring(5));
            if (a.StartsWith("screen:")) return MoveToScreen(a.Substring(7));
        } catch (Exception x) { Core.Log("keys " + a + ": " + x.Message); return false; }
        ctx.Say("keys", new { action = a, target = Target().ToInt64(), caret = a == "clipboard" || a == "emoji" ? Caret() : null }); return true; /* launcher, files, run, power, quick, notifications, search, switcher, app:N, clipboard, emoji, dictate; target: the window you were in */
    }

    /// The window you were in, for what the emoji picker, clipboard history and voice typing type: the one with the keyboard, unless that
    /// is Workstation's own bar or desktop (you had clicked the bar), when it is the app that was last in front.
    IntPtr Target() {
        var fg = N.GetForegroundWindow(); if (fg == IntPtr.Zero || ctx.Tasks.Belongs(fg)) return fg;
        try { if (!Path.GetFileName(N.ExeOf(N.Pid(fg))).Equals("Workstation.exe", StringComparison.OrdinalIgnoreCase)) return fg; } catch { return fg; } /* a dialog or a pop-up of an app: typed there */
        var t = ctx.Tasks.All().FirstOrDefault(x => x.active); return t != null ? (IntPtr)t.hwnd : fg;
    }
    /// Where the text cursor is in the window with the keyboard (screen pixels), so the emoji panel can open beside it as Windows' does; null
    /// when the app doesn't say (many draw their own cursor).
    static object Caret() {
        var fg = N.GetForegroundWindow(); var g = new K.GUITHREADINFO { cbSize = Marshal.SizeOf(typeof(K.GUITHREADINFO)) };
        uint pid; if (fg == IntPtr.Zero || !K.GetGUIThreadInfo(N.GetWindowThreadProcessId(fg, out pid), ref g) || g.hwndCaret == IntPtr.Zero) return null;
        var p = new K.POINT { X = g.rcCaret.L, Y = g.rcCaret.B }; if (!K.ClientToScreen(g.hwndCaret, ref p)) return null;
        return new { x = p.X, y = p.Y - (g.rcCaret.B - g.rcCaret.T), h = g.rcCaret.B - g.rcCaret.T };
    }

    /// Win+D: everything goes down; pressed again (before you opened anything else), it all comes back.
    bool ToggleDesktop() {
        var open = ctx.Tasks.All().Where(t => !N.IsIconic((IntPtr)t.hwnd)).ToList();
        if (open.Count == 0 && hidden.Count > 0) { RestoreHidden(); return true; }
        hidden.Clear(); foreach (var t in open) { hidden.Add((IntPtr)t.hwnd); N.ShowWindow((IntPtr)t.hwnd, 7 /* SW_SHOWMINNOACTIVE */); }
        return true;
    }
    void RestoreHidden() { foreach (var h in hidden.AsEnumerable().Reverse()) if (N.IsWindow(h) && N.IsIconic(h)) N.ShowWindow(h, 4 /* SW_SHOWNOACTIVATE */); if (hidden.Count > 0 && N.IsWindow(hidden[0])) N.Raise(hidden[0]); hidden.Clear(); }

    /// Where a window goes when snapped. Windows 11 windows have invisible borders round their visible frame, so the rect we set is the
    /// visible frame's target grown by those borders: the visible edge then sits exactly on the half of the screen.
    public static N.RECT Snap(string dir, N.RECT work, N.RECT frame, N.RECT rect, bool maximized) {
        int bl = frame.L - rect.L, bt = frame.T - rect.T, br = rect.R - frame.R, bb = rect.B - frame.B; int mid = work.L + (work.R - work.L) / 2;
        N.RECT t = work;
        if (dir == "left") t = new N.RECT { L = work.L, T = work.T, R = mid, B = work.B };
        else if (dir == "right") t = new N.RECT { L = mid, T = work.T, R = work.R, B = work.B };
        else return rect; /* up and down are maximise, restore and minimise: Windows does those itself */
        return new N.RECT { L = t.L - bl, T = t.T - bt, R = t.R + br, B = t.B + bb };
    }

    bool SnapForeground(string dir) {
        var h = N.GetForegroundWindow(); if (h == IntPtr.Zero || !ctx.Tasks.Belongs(h)) return false;
        if (dir == "up") { N.ShowWindow(h, 3 /* SW_MAXIMIZE */); return true; }
        if (dir == "down") { N.ShowWindow(h, K.IsZoomed(h) ? 9 /* restore */ : 6 /* minimise */); return true; }
        if (K.IsZoomed(h)) N.ShowWindow(h, 9);
        N.RECT r, f; K.GetWindowRect(h, out r); if (K.DwmGetWindowAttribute(h, 9 /* DWMWA_EXTENDED_FRAME_BOUNDS */, out f, 16) != 0) f = r;
        var m = K.Monitor(h); var t = Snap(dir, m.work, f, r, false);
        return K.SetWindowPos(h, IntPtr.Zero, t.L, t.T, t.R - t.L, t.B - t.T, 0x14 /* SWP_NOZORDER | SWP_NOACTIVATE */);
    }

    /// Win+Shift+arrow: to the next screen, at the same place and size relative to that screen's work area.
    bool MoveToScreen(string dir) {
        var h = N.GetForegroundWindow(); if (h == IntPtr.Zero || !ctx.Tasks.Belongs(h)) return false;
        var all = K.Monitors().OrderBy(m => m.work.L).ToList(); if (all.Count < 2) return false;
        var here = K.Monitor(h); int i = all.FindIndex(m => m.work.L == here.work.L && m.work.T == here.work.T); if (i < 0) return false;
        var to = all[(i + (dir == "left" ? all.Count - 1 : 1)) % all.Count]; bool max = K.IsZoomed(h); if (max) N.ShowWindow(h, 9);
        N.RECT r; K.GetWindowRect(h, out r); int w = r.R - r.L, hh = r.B - r.T;
        double fx = (r.L - here.work.L) / (double)Math.Max(1, here.work.R - here.work.L), fy = (r.T - here.work.T) / (double)Math.Max(1, here.work.B - here.work.T);
        w = Math.Min(w, to.work.R - to.work.L); hh = Math.Min(hh, to.work.B - to.work.T);
        int x = to.work.L + (int)(fx * (to.work.R - to.work.L)), y = to.work.T + (int)(fy * (to.work.B - to.work.T)); x = Math.Min(x, to.work.R - w); y = Math.Min(y, to.work.B - hh);
        K.SetWindowPos(h, IntPtr.Zero, x, y, w, hh, 0x14); if (max) N.ShowWindow(h, 3); return true;
    }

    static N.RECT Box(Dictionary<string, object> q, string k) {
        var d = q.ContainsKey(k) ? q[k] as Dictionary<string, object> : null; if (d == null) return new N.RECT();
        return new N.RECT { L = (int)Q.L(d, "L"), T = (int)Q.L(d, "T"), R = (int)Q.L(d, "R"), B = (int)Q.L(d, "B") };
    }
}

/// Windows calls only the keyboard part uses.
static class K {
    public delegate IntPtr LowLevelProc(int code, IntPtr w, IntPtr l);
    [StructLayout(LayoutKind.Sequential)] public struct KBD { public int vk, scan, flags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public N.RECT mon, work; public int flags; }
    [StructLayout(LayoutKind.Sequential)] public struct GUITHREADINFO { public int cbSize, flags; public IntPtr hwndActive, hwndFocus, hwndCapture, hwndMenuOwner, hwndMoveSize, hwndCaret; public N.RECT rcCaret; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
    [DllImport("user32")] public static extern bool GetGUIThreadInfo(uint thread, ref GUITHREADINFO g);
    [DllImport("user32")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
    public class Mon { public N.RECT mon, work; }
    delegate bool MonEnum(IntPtr m, IntPtr dc, ref N.RECT r, IntPtr l);
    [DllImport("user32")] public static extern IntPtr SetWindowsHookEx(int id, LowLevelProc fn, IntPtr mod, uint thread);
    [DllImport("user32")] public static extern bool UnhookWindowsHookEx(IntPtr h);
    [DllImport("user32")] public static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr w, IntPtr l);
    [DllImport("user32")] public static extern short GetAsyncKeyState(int vk);
    [DllImport("user32")] public static extern bool IsZoomed(IntPtr h);
    [DllImport("user32")] public static extern bool GetWindowRect(IntPtr h, out N.RECT r);
    [DllImport("user32")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
    [DllImport("dwmapi")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out N.RECT r, int size);
    [DllImport("user32")] static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
    [DllImport("user32")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO i);
    [DllImport("user32")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonEnum fn, IntPtr l);
    static Mon Info(IntPtr m) { var i = new MONITORINFO { cbSize = Marshal.SizeOf(typeof(MONITORINFO)) }; GetMonitorInfo(m, ref i); return new Mon { mon = i.mon, work = i.work }; }
    public static Mon Monitor(IntPtr h) { return Info(MonitorFromWindow(h, 2 /* nearest */)); }
    public static List<Mon> Monitors() { var all = new List<Mon>(); EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr m, IntPtr dc, ref N.RECT r, IntPtr l) => { all.Add(Info(m)); return true; }, IntPtr.Zero); return all; }
}
