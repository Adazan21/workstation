// Windows calls the shell core needs. Kept in one place so the rest reads as plain steps.
using System;
using System.Runtime.InteropServices;
using System.Text;

static class N {
    public delegate IntPtr WndProc(IntPtr h, uint m, IntPtr w, IntPtr l);
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    public delegate void WinEventProc(IntPtr hook, uint ev, IntPtr h, int obj, int child, uint thread, uint time);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct WNDCLASSEX { public int cbSize; public uint style; public WndProc lpfnWndProc; public int cbClsExtra, cbWndExtra; public IntPtr hInstance, hIcon, hCursor, hbrBackground; public string lpszMenuName, lpszClassName; public IntPtr hIconSm; }
    [StructLayout(LayoutKind.Sequential)] public struct COPYDATASTRUCT { public IntPtr dwData; public int cbData; public IntPtr lpData; }
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] public struct MINIMIZEDMETRICS { public int cbSize, iWidth, iHorzGap, iVertGap, iArrange; }

    [DllImport("user32", CharSet = CharSet.Unicode, SetLastError = true)] public static extern ushort RegisterClassEx(ref WNDCLASSEX c);
    [DllImport("user32", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr CreateWindowEx(uint ex, string cls, string title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr param);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern IntPtr DefWindowProc(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32")] public static extern bool DestroyWindow(IntPtr h);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32")] public static extern IntPtr GetShellWindow();
    [DllImport("user32")] public static extern bool SetShellWindow(IntPtr h);
    [DllImport("user32")] public static extern bool RegisterShellHookWindow(IntPtr h);
    [DllImport("user32")] public static extern bool SetTaskmanWindow(IntPtr h); /* not in the docs, but what Explorer calls: "this window is the taskbar" */
    [DllImport("user32")] public static extern bool DeregisterShellHookWindow(IntPtr h);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern uint RegisterWindowMessage(string s);
    [DllImport("user32")] public static extern bool ChangeWindowMessageFilterEx(IntPtr h, uint m, uint action, IntPtr info);
    [DllImport("user32")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32")] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr result);
    [DllImport("user32")] public static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint key);
    [DllImport("user32")] public static extern bool UnregisterHotKey(IntPtr h, int id);
    [DllImport("user32")] public static extern bool SystemParametersInfo(uint a, uint b, ref MINIMIZEDMETRICS m, uint ini);
    [DllImport("user32")] public static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEventProc fn, uint pid, uint tid, uint flags);
    [DllImport("user32")] public static extern bool UnhookWinEvent(IntPtr h);
    [DllImport("user32")] public static extern IntPtr GetTopWindow(IntPtr h);
    [DllImport("user32")] public static extern bool EnumWindows(EnumProc fn, IntPtr l);
    [DllImport("user32")] public static extern bool IsWindow(IntPtr h);
    [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32")] public static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32")] public static extern bool AllowSetForegroundWindow(int pid);
    [DllImport("user32")] public static extern bool AttachThreadInput(uint a, uint b, bool on);
    [DllImport("user32")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32", EntryPoint = "GetWindowLongPtrW")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32")] public static extern IntPtr CopyIcon(IntPtr h);
    [DllImport("user32")] public static extern bool DestroyIcon(IntPtr h);
    [DllImport("dwmapi")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int size);
    [DllImport("kernel32")] public static extern uint GetCurrentThreadId();
    [DllImport("kernel32", EntryPoint = "K32EmptyWorkingSet")] public static extern bool EmptyWorkingSet(IntPtr process); /* memory at rest (Host.Rest) */
    [DllImport("kernel32", CharSet = CharSet.Unicode)] public static extern IntPtr GetModuleHandle(string name);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] public static extern IntPtr OpenEvent(uint access, bool inherit, string name);
    [DllImport("kernel32")] public static extern bool SetEvent(IntPtr h);
    [DllImport("kernel32")] public static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] public static extern bool QueryFullProcessImageName(IntPtr p, int flags, StringBuilder s, ref int n);
    [DllImport("kernel32")] public static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);

    public const uint WM_DESTROY = 0x2, WM_COPYDATA = 0x4A, WM_HOTKEY = 0x312, WM_CLOSE = 0x10, WM_SYSCOMMAND = 0x112, WM_USER = 0x400;
    public const uint WM_LBUTTONDOWN = 0x201, WM_LBUTTONUP = 0x202, WM_LBUTTONDBLCLK = 0x203, WM_RBUTTONDOWN = 0x204, WM_RBUTTONUP = 0x205, WM_CONTEXTMENU = 0x7B, WM_MOUSEMOVE = 0x200;
    public const uint NIN_SELECT = 0x400, NIN_KEYSELECT = 0x401;
    public const uint WS_POPUP = 0x80000000, WS_EX_TOOLWINDOW = 0x80, WS_EX_APPWINDOW = 0x40000, WS_EX_NOACTIVATE = 0x08000000, WS_EX_TOPMOST = 0x8;
    public const int GWL_EXSTYLE = -20, GWL_STYLE = -16, DWMWA_CLOAKED = 14, SW_RESTORE = 9, SW_MINIMIZE = 6;
    public const uint GW_HWNDNEXT = 2, GW_OWNER = 4, MSGFLT_ALLOW = 1, SC_CLOSE = 0xF060, SC_MINIMIZE = 0xF020;
    public const uint MOD_SHIFT = 4, MOD_CONTROL = 2, MOD_WIN = 8, MOD_NOREPEAT = 0x4000;
    public const uint SPI_GETMINIMIZEDMETRICS = 0x2B, SPI_SETMINIMIZEDMETRICS = 0x2C, ARW_HIDE = 8;
    public const uint EVENT_SYSTEM_MINIMIZESTART = 0x16, EVENT_SYSTEM_MINIMIZEEND = 0x17, WINEVENT_OUTOFCONTEXT = 0;
    public static readonly IntPtr HWND_BROADCAST = (IntPtr)0xFFFF;

    public static string Text(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
    public static string Class(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
    public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
    public static long Ex(IntPtr h) { return GetWindowLongPtr(h, GWL_EXSTYLE).ToInt64(); }
    public static bool Cloaked(IntPtr h) { int v; return DwmGetWindowAttribute(h, DWMWA_CLOAKED, out v, 4) == 0 && v != 0; }
    /// The full path of a process's program, or "" when Windows won't say (a protected or ended process).
    public static string ExeOf(uint pid) {
        var p = OpenProcess(0x1000, false, pid); if (p == IntPtr.Zero) return "";
        try { var s = new StringBuilder(1024); int n = s.Capacity; return QueryFullProcessImageName(p, 0, s, ref n) ? s.ToString() : ""; } finally { CloseHandle(p); }
    }
    /// Brings a window forward even when another program has the keyboard (Windows refuses otherwise).
    public static void Raise(IntPtr h) {
        if (IsIconic(h)) ShowWindow(h, SW_RESTORE);
        uint ignore, me = GetCurrentThreadId(), other = GetWindowThreadProcessId(GetForegroundWindow(), out ignore); var tie = other != 0 && other != me && AttachThreadInput(me, other, true);
        try { SetForegroundWindow(h); } finally { if (tie) AttachThreadInput(me, other, false); }
        /* Windows refuses for a while after any window came forward (the "foreground lock"), even with the trick above. An empty
           mouse event (no movement, no click) makes us the last to have had input, which Windows accepts as permission. */
        if (GetForegroundWindow() != h) { var i = new MOUSEINPUT { type = 0 /* INPUT_MOUSE */ }; SendInput(1, ref i, Marshal.SizeOf(typeof(MOUSEINPUT))); SetForegroundWindow(h); }
    }
    /// What Windows' own Alt+Tab uses to bring a window forward: accepted more often than SetForegroundWindow when another program has the
    /// keyboard (the Game Bar's overlay over a game falls back on it).
    [DllImport("user32")] static extern void SwitchToThisWindow(IntPtr h, bool altTab);
    public static void SwitchTo(IntPtr h) { try { SwitchToThisWindow(h, true); } catch { } }
    [StructLayout(LayoutKind.Explicit, Size = 40)] struct MOUSEINPUT { [FieldOffset(0)] public uint type; [FieldOffset(8)] public int dx; [FieldOffset(12)] public int dy; [FieldOffset(16)] public uint data; [FieldOffset(20)] public uint flags; [FieldOffset(24)] public uint time; [FieldOffset(32)] public IntPtr extra; }
    [DllImport("user32")] static extern uint SendInput(uint n, ref MOUSEINPUT i, int size);
}

/// A plain window with a class name we choose. Windows apps look for the shell by class name ("Shell_TrayWnd", "Progman"),
/// which a WinForms window can't have.
class RawWindow {
    public readonly IntPtr Handle; readonly N.WndProc proc; /* kept here so the collector never frees it while Windows still calls it */
    public Func<uint, IntPtr, IntPtr, IntPtr?> OnMessage;
    public RawWindow(string cls, string title, uint style, uint ex, int x = 0, int y = 0, int w = 0, int h = 0) {
        proc = Proc; var inst = N.GetModuleHandle(null);
        var c = new N.WNDCLASSEX { cbSize = Marshal.SizeOf(typeof(N.WNDCLASSEX)), lpfnWndProc = proc, hInstance = inst, lpszClassName = cls };
        if (N.RegisterClassEx(ref c) == 0 && Marshal.GetLastWin32Error() != 1410) throw new InvalidOperationException("Could not register window class " + cls);
        Handle = N.CreateWindowEx(ex, cls, title, style, x, y, w, h, IntPtr.Zero, IntPtr.Zero, inst, IntPtr.Zero);
        if (Handle == IntPtr.Zero) throw new InvalidOperationException("Could not create window " + cls);
    }
    IntPtr Proc(IntPtr h, uint m, IntPtr w, IntPtr l) {
        if (OnMessage != null) try { var r = OnMessage(m, w, l); if (r.HasValue) return r.Value; } catch (Exception x) { Core.Log("window " + m + ": " + x.Message); }
        return N.DefWindowProc(h, m, w, l);
    }
}
