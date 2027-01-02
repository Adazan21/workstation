// Tray icons. Every app's tray icon (Discord, Steam, Spotify...) is sent by Windows as a message to the window named
// "Shell_TrayWnd", which is normally Explorer's taskbar. In the whole-desktop edition that window is ours: we read the icons,
// and pass clicks back so each app's own menu opens. Test mode uses another name, so Explorer's real tray is never touched.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

/// The fixed layout Windows uses for tray messages (the same for 32- and 64-bit apps: window and icon handles are 32-bit here).
[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
struct TrayData {
    public int signature; public uint message;
    public int cbSize; public uint hWnd; public uint uID; public uint uFlags; public uint uCallbackMessage; public uint hIcon;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string szTip;
    public uint dwState, dwStateMask;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string szInfo;
    public uint uVersion; /* or uTimeout, in older apps */
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string szInfoTitle;
    public uint dwInfoFlags; public Guid guidItem; public uint hBalloonIcon;
}

class TrayIcon {
    public string key, tip, png, app; public uint hwnd, id, callback, version, pid; public Guid guid; public bool hidden, sharedIcon;
    public long added, changed; [System.Web.Script.Serialization.ScriptIgnore] public IntPtr icon;
}

class Tray {
    public const int SIGNATURE = 0x34753423;
    public const uint NIM_ADD = 0, NIM_MODIFY = 1, NIM_DELETE = 2, NIM_SETFOCUS = 3, NIM_SETVERSION = 4;
    public const uint NIF_MESSAGE = 1, NIF_ICON = 2, NIF_TIP = 4, NIF_STATE = 8, NIF_INFO = 0x10, NIF_GUID = 0x20, NIS_HIDDEN = 1, NIS_SHAREDICON = 2;
    public readonly RawWindow Window; readonly Action<string, object> say;
    public readonly Dictionary<string, TrayIcon> Icons = new Dictionary<string, TrayIcon>();
    public readonly uint TaskbarCreated = N.RegisterWindowMessage("TaskbarCreated");
    /// Other kinds of message to this window, answered by shell parts (see Parts.cs): kind -> answer.
    public readonly Dictionary<long, Func<N.COPYDATASTRUCT, IntPtr>> CopyData = new Dictionary<long, Func<N.COPYDATASTRUCT, IntPtr>>();

    public Tray(bool test, Action<string, object> say) {
        this.say = say;
        Window = new RawWindow(test ? "WorkstationTestTrayWnd" + Core.TestId : "Shell_TrayWnd", "", N.WS_POPUP, N.WS_EX_TOOLWINDOW | N.WS_EX_TOPMOST);
        N.ChangeWindowMessageFilterEx(Window.Handle, N.WM_COPYDATA, N.MSGFLT_ALLOW, IntPtr.Zero); /* apps of any trust level may send icons */
        Window.OnMessage = Message;
    }

    /// Asks every running app to send its icons again, as Explorer does when it (re)starts.
    public void Announce() { N.PostMessage(N.HWND_BROADCAST, TaskbarCreated, IntPtr.Zero, IntPtr.Zero); }

    IntPtr? Message(uint m, IntPtr w, IntPtr l) {
        if (m != N.WM_COPYDATA) return null;
        var cd = (N.COPYDATASTRUCT)Marshal.PtrToStructure(l, typeof(N.COPYDATASTRUCT));
        var kind = cd.dwData.ToInt64();
        if (kind == 1) return (IntPtr)(Handle(cd) ? 1 : 0);
        Func<N.COPYDATASTRUCT, IntPtr> f; /* 0: app bars (docked toolbars, "where is the taskbar?"); 3: "where is my icon on screen?" */
        if (CopyData.TryGetValue(kind, out f)) return f(cd);
        return (IntPtr)0; /* no part answers: what apps see on a PC whose taskbar can't tell them */
    }

    /// Reads one tray message. Shorter, older layouts are padded with zeros, so a field an old app doesn't send reads as empty.
    public bool Handle(N.COPYDATASTRUCT cd) {
        int full = Marshal.SizeOf(typeof(TrayData)); if (cd.cbData < 8 + 24 || cd.lpData == IntPtr.Zero) return false;
        var buf = Marshal.AllocHGlobal(full);
        try {
            var zero = new byte[full]; Marshal.Copy(zero, 0, buf, full);
            var bytes = new byte[Math.Min(cd.cbData, full)]; Marshal.Copy(cd.lpData, bytes, 0, bytes.Length); Marshal.Copy(bytes, 0, buf, bytes.Length);
            var d = (TrayData)Marshal.PtrToStructure(buf, typeof(TrayData));
            if (d.signature != SIGNATURE) return false;
            return Apply(d);
        } finally { Marshal.FreeHGlobal(buf); }
    }

    static string KeyOf(TrayData d) { return (d.uFlags & NIF_GUID) != 0 && d.guidItem != Guid.Empty ? "g:" + d.guidItem.ToString() : "w:" + d.hWnd + ":" + d.uID; }

    bool Apply(TrayData d) {
        var key = KeyOf(d); TrayIcon t; var has = Icons.TryGetValue(key, out t); var now = DateTime.UtcNow.Ticks / 10000;
        switch (d.message) {
            case NIM_ADD:
                if (has) return false;
                t = new TrayIcon { key = key, hwnd = d.hWnd, id = d.uID, guid = d.guidItem, added = now };
                t.pid = N.Pid((IntPtr)(long)d.hWnd); t.app = Path.GetFileNameWithoutExtension(N.ExeOf(t.pid));
                Update(t, d); Icons[key] = t; say("tray.add", Public(t)); return true;
            case NIM_MODIFY:
                if (!has) return false; Update(t, d); t.changed = now; say("tray.change", Public(t)); return true;
            case NIM_DELETE:
                if (!has) return false; Drop(t); say("tray.remove", new { key }); return true;
            case NIM_SETVERSION:
                if (!has) return false; t.version = d.uVersion; return true;
            case NIM_SETFOCUS: return has;
        }
        return false;
    }

    void Update(TrayIcon t, TrayData d) {
        if ((d.uFlags & NIF_MESSAGE) != 0) t.callback = d.uCallbackMessage;
        if ((d.uFlags & NIF_TIP) != 0) t.tip = d.szTip ?? "";
        if ((d.uFlags & NIF_STATE) != 0) {
            if ((d.dwStateMask & NIS_HIDDEN) != 0) t.hidden = (d.dwState & NIS_HIDDEN) != 0;
            if ((d.dwStateMask & NIS_SHAREDICON) != 0) t.sharedIcon = (d.dwState & NIS_SHAREDICON) != 0;
        }
        if ((d.uFlags & NIF_ICON) != 0 && d.hIcon != 0) {
            var copy = N.CopyIcon((IntPtr)(long)d.hIcon); /* the app may free its icon at any time: keep our own copy */
            if (copy != IntPtr.Zero) { if (t.icon != IntPtr.Zero) N.DestroyIcon(t.icon); t.icon = copy; t.png = Png(copy); }
        }
        if ((d.uFlags & NIF_INFO) != 0 && !string.IsNullOrEmpty(d.szInfo)) say("tray.balloon", new { key = t.key, title = d.szInfoTitle ?? "", text = d.szInfo, app = t.app });
    }

    void Drop(TrayIcon t) { if (t.icon != IntPtr.Zero) N.DestroyIcon(t.icon); Icons.Remove(t.key); }

    static string Png(IntPtr icon) {
        try { using (var i = Icon.FromHandle(icon)) using (var b = i.ToBitmap()) using (var m = new MemoryStream()) { b.Save(m, ImageFormat.Png); return "data:image/png;base64," + Convert.ToBase64String(m.ToArray()); } }
        catch { return null; }
    }

    public static object Public(TrayIcon t) { return new { t.key, t.tip, t.png, t.app, t.hidden, t.pid }; }
    public List<object> All() { Prune(); return Icons.Values.OrderBy(t => t.added).Select(Public).ToList(); }

    /// Icons whose app has quit without saying goodbye (a crash, or ended in Task Manager) go away, as Explorer's do when hovered.
    public void Prune() {
        foreach (var t in Icons.Values.Where(t => !N.IsWindow((IntPtr)(long)t.hwnd)).ToList()) { Drop(t); say("tray.remove", new { key = t.key }); }
    }

    /// A click on one of our drawn icons, passed to its app the way Explorer would: older apps get the mouse message alone; apps that
    /// asked for version 4 also get where the click was and the "select" or "context menu" messages.
    public bool Click(string key, string button, int x, int y) {
        TrayIcon t; if (!Icons.TryGetValue(key, out t) || t.callback == 0) return false;
        var h = (IntPtr)(long)t.hwnd; if (!N.IsWindow(h)) { Prune(); return false; }
        N.AllowSetForegroundWindow((int)t.pid);
        var seq = button == "right" ? new[] { N.WM_RBUTTONDOWN, N.WM_RBUTTONUP } : button == "double" ? new[] { N.WM_LBUTTONDOWN, N.WM_LBUTTONUP, N.WM_LBUTTONDBLCLK, N.WM_LBUTTONUP } : new[] { N.WM_LBUTTONDOWN, N.WM_LBUTTONUP };
        var list = seq.ToList(); if (t.version >= 4) list.Add(button == "right" ? N.WM_CONTEXTMENU : N.NIN_SELECT);
        foreach (var m in list) Post(t, h, m, x, y);
        return true;
    }

    static void Post(TrayIcon t, IntPtr h, uint m, int x, int y) {
        if (t.version >= 4) N.PostMessage(h, t.callback, (IntPtr)((y << 16) | (x & 0xFFFF)), (IntPtr)(((int)t.id << 16) | (int)(m & 0xFFFF)));
        else N.PostMessage(h, t.callback, (IntPtr)t.id, (IntPtr)m);
    }
}
