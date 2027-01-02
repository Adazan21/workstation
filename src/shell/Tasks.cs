// The open-windows list a taskbar shows. Windows tells the shell when windows open, close, get focus, change or flash
// (the "shell hook"); we keep the list and pass each change on. Which windows belong on a taskbar follows Explorer's rules.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

class TaskWin { public long hwnd; public string title, app, exe, cls; public uint pid; public bool minimized, active, flashing;
    public string aumid; /* the window's app id (AppUserModelID), when it has one: how the bar's pins know their windows (BarPins.cs) */ }

class Tasks {
    const int CREATED = 1, DESTROYED = 2, ACTIVATED = 4, REDRAW = 6, REPLACED = 13, HIGHBIT = 0x8000;
    public readonly uint ShellHook = N.RegisterWindowMessage("SHELLHOOK");
    readonly RawWindow window; readonly Action<string, object> say; readonly HashSet<IntPtr> mine;
    readonly Dictionary<IntPtr, TaskWin> list = new Dictionary<IntPtr, TaskWin>();
    readonly N.WinEventProc minimizing; /* kept here so the collector never frees it while Windows still calls it */
    /// Called for each window that joins the list after the shell started (not the ones already open then): parts that act on new
    /// windows (Fill.cs opens them full screen) hear it here.
    public readonly List<Action<IntPtr>> Added = new List<Action<IntPtr>>();

    public Tasks(RawWindow window, HashSet<IntPtr> mine, Action<string, object> say) {
        this.window = window; this.mine = mine; this.say = say;
        foreach (var h in Belonging()) list[h] = Describe(h);
        if (!N.RegisterShellHookWindow(window.Handle)) Core.Log("Windows would not send window changes (shell hook)");
        /* the shell hook never says when a window is minimised or comes back; a window event does (out of context: nothing runs inside other apps) */
        minimizing = (hk, ev, h, obj, child, th, t) => { TaskWin x; if (obj != 0 || child != 0 || !list.TryGetValue(h, out x)) return; x.minimized = ev == N.EVENT_SYSTEM_MINIMIZESTART; say("win.change", x); };
        if (N.SetWinEventHook(N.EVENT_SYSTEM_MINIMIZESTART, N.EVENT_SYSTEM_MINIMIZEEND, IntPtr.Zero, minimizing, 0, 0, N.WINEVENT_OUTOFCONTEXT) == IntPtr.Zero) Core.Log("Windows would not say when windows are minimised");
    }

    /// Explorer's rule, in short: visible, not hidden by Windows (cloaked: other virtual desktops, suspended Store apps),
    /// and either marked as an app window or not a tool window, not owned by another window and able to take focus.
    public bool Belongs(IntPtr h) {
        if (mine.Contains(h) || !N.IsWindowVisible(h) || N.Cloaked(h)) return false;
        var ex = N.Ex(h); if ((ex & N.WS_EX_APPWINDOW) != 0) return true;
        if ((ex & N.WS_EX_TOOLWINDOW) != 0 || (ex & N.WS_EX_NOACTIVATE) != 0) return false;
        return N.GetWindow(h, N.GW_OWNER) == IntPtr.Zero;
    }

    List<IntPtr> Belonging() { var all = new List<IntPtr>(); N.EnumWindows((h, l) => { if (Belongs(h)) all.Add(h); return true; }, IntPtr.Zero); return all; }

    TaskWin Describe(IntPtr h) {
        var pid = N.Pid(h); var exe = N.ExeOf(pid);
        return new TaskWin { hwnd = h.ToInt64(), title = N.Text(h), cls = N.Class(h), pid = pid, exe = exe, app = exe == "" ? "" : Path.GetFileNameWithoutExtension(exe), minimized = N.IsIconic(h), active = N.GetForegroundWindow() == h, aumid = WinAumid.Of(h, pid) };
    }

    public List<TaskWin> All() {
        foreach (var h in list.Keys.Where(h => !N.IsWindow(h) || !Belongs(h)).ToList()) list.Remove(h); /* windows that hid themselves without a message */
        foreach (var h in Belonging()) if (!list.ContainsKey(h)) { list[h] = Describe(h); Joined(h); }
        var fg = N.GetForegroundWindow();
        foreach (var kv in list) { kv.Value.title = N.Text(kv.Key); kv.Value.minimized = N.IsIconic(kv.Key); kv.Value.active = kv.Key == fg; }
        return list.Values.ToList();
    }

    /// One shell hook message. The high bit marks a window asking for attention (FLASH) or forced to the front (rude activation).
    public void Hook(IntPtr w, IntPtr l) {
        int code = (int)w.ToInt64(); var h = l; bool high = (code & HIGHBIT) != 0; code &= 0x7FFF;
        switch (code) {
            case CREATED: case REPLACED:
                if (Belongs(h) && !list.ContainsKey(h)) Add(h);
                break;
            case DESTROYED:
                if (list.Remove(h)) say("win.remove", new { hwnd = h.ToInt64() });
                break;
            case ACTIVATED:
                TaskWin a; if (list.TryGetValue(h, out a)) a.flashing = false;
                else if (Belongs(h)) Add(h);
                say("win.active", new { hwnd = h.ToInt64() });
                break;
            case REDRAW:
                TaskWin r;
                if (list.TryGetValue(h, out r)) { r.title = N.Text(h); if (high) r.flashing = true; say(high ? "win.flash" : "win.change", r); }
                else if (Belongs(h)) Add(h);
                break;
        }
    }
    void Add(IntPtr h) { list[h] = Describe(h); say("win.add", list[h]); Joined(h); }
    void Joined(IntPtr h) { foreach (var f in Added) try { f(h); } catch (Exception x) { Core.Log("a new window's part: " + x.Message); } }

    /// A click on an app's key on the bar, as on Explorer's taskbar: a minimised window comes back, the app window in front goes
    /// down, any other comes to the front. Decided here, from the real order of windows, because by the time the click arrives the
    /// desktop (where the bar is drawn) has the keyboard, so "which one was active" can't be told from focus.
    public string Toggle(long hwnd) {
        var h = (IntPtr)hwnd; if (!N.IsWindow(h)) return "gone";
        if (!N.IsIconic(h) && Front((N.Ex(h) & N.WS_EX_TOPMOST) != 0) == h) { Minimize(hwnd); return "minimized"; }
        N.Raise(h); return "focused";
    }
    /// The app window nearest the front that isn't minimised: among always-on-top windows, or among the rest.
    IntPtr Front(bool topmost) {
        for (var h = N.GetTopWindow(IntPtr.Zero); h != IntPtr.Zero; h = N.GetWindow(h, N.GW_HWNDNEXT)) {
            if (((N.Ex(h) & N.WS_EX_TOPMOST) != 0) != topmost || N.IsIconic(h) || !(list.ContainsKey(h) || Belongs(h))) continue;
            return h;
        }
        return IntPtr.Zero;
    }

    public bool Focus(long hwnd) { var h = (IntPtr)hwnd; if (!N.IsWindow(h)) return false; N.Raise(h); return true; }
    public bool Minimize(long hwnd) { var h = (IntPtr)hwnd; return N.IsWindow(h) && N.PostMessage(h, N.WM_SYSCOMMAND, (IntPtr)N.SC_MINIMIZE, IntPtr.Zero); }
    /// Asks the window to close, as its X button would, so it can still ask "save changes?".
    public bool Close(long hwnd) { var h = (IntPtr)hwnd; return N.IsWindow(h) && N.PostMessage(h, N.WM_SYSCOMMAND, (IntPtr)N.SC_CLOSE, IntPtr.Zero); }
}
