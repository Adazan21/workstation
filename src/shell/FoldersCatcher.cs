// The catcher: some programs start explorer.exe themselves ("explorer C:\Folder", "explorer /select,C:\file", or "Open file
// location", which Windows sends straight to Explorer). Without this, a lone Explorer window would pop up. We watch for
// Explorer's folder windows (window class CabinetWClass) as they are made, turn them see-through before they are ever drawn,
// keep them off the screen, ask Windows which folder and which picked file each one shows, close it, and open the same place
// in Files instead. Nobody sees the Explorer window.
//
// Never caught: anything while Explorer is the real desktop (after the escape key you get real Explorer), places only
// Explorer can show (Control Panel, printers, a phone: see Places.ForFiles), windows Workstation asked for on purpose
// (files.explorer), and file-open dialogs, which are a different kind of window altogether. Only in real mode.
using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;

class FolderCatcher {
    readonly ShellContext ctx; readonly Action<string, string, string> open;
    FN.WinEventProc proc; IntPtr hook; /* proc is kept here so the collector never frees it while Windows still calls it */
    class Busy { public FN.RECT rect; public bool placed; public long ex; public DateTime seen = DateTime.UtcNow; }
    readonly Dictionary<IntPtr, Busy> busy = new Dictionary<IntPtr, Busy>(); readonly HashSet<IntPtr> spared = new HashSet<IntPtr>(), closing = new HashSet<IntPtr>(); /* closing: caught, on its way out */
    readonly HashSet<uint> seenPids = new HashSet<uint>(); /* an Explorer that showed a window before: its command line is old news */
    readonly List<KeyValuePair<string, DateTime>> wanted = new List<KeyValuePair<string, DateTime>>();
    public int Caught, Left; public bool Watching { get { return hook != IntPtr.Zero; } }

    public FolderCatcher(ShellContext ctx, Action<string, string, string> open) { this.ctx = ctx; this.open = open; }

    public void Start() {
        proc = (h, ev, w, obj, child, thread, time) => { if (obj == 0 && child == 0 && ev != FN.EVENT_OBJECT_DESTROY) try { Consider(w, ev == FN.EVENT_OBJECT_SHOW); } catch (Exception x) { Core.Log("folders: catcher: " + x.Message); } };
        hook = FN.SetWinEventHook(FN.EVENT_OBJECT_CREATE, FN.EVENT_OBJECT_SHOW, IntPtr.Zero, proc, 0, 0, FN.WINEVENT_OUTOFCONTEXT | FN.WINEVENT_SKIPOWNPROCESS);
        if (hook == IntPtr.Zero) { Core.Log("folders: Windows would not tell us about new windows; Explorer windows won't be caught"); return; }
        N.EnumWindows((h, l) => { if (N.IsWindowVisible(h)) Consider(h, true); return true; }, IntPtr.Zero); /* any opened before we started */
    }
    public void Stop() { if (hook != IntPtr.Zero) FN.UnhookWinEvent(hook); hook = IntPtr.Zero; }

    /// Workstation asked for a real Explorer window here (files.explorer): let the next one for this place through.
    public void Allow(string where) { lock (wanted) wanted.Add(new KeyValuePair<string, DateTime>(Key(where), DateTime.UtcNow.AddSeconds(20))); }
    bool IsWanted(string where) {
        lock (wanted) {
            wanted.RemoveAll(w => w.Value < DateTime.UtcNow); var k = Key(where); var i = wanted.FindIndex(w => w.Key == k);
            if (i < 0) return false; wanted.RemoveAt(i); return true;
        }
    }
    static string Key(string where) { var p = Places.Resolve(where); return (p.path ?? "").TrimEnd('\\').ToLowerInvariant(); }

    /// A window was made (shown = false) or shown. Made: we start reading it and make it see-through before it is drawn.
    /// Shown: Explorer has put it where it wants, so it is moved off the screen (still "shown", so Explorer goes on filling in
    /// the folder and picking the file) and its place is remembered in case it is left open after all.
    void Consider(IntPtr h, bool shown) {
        if (spared.Contains(h)) return;
        if (closing.Contains(h)) { if (shown) Away(h, new Busy()); return; } /* it may still show itself once while closing: keep it out of sight */
        Busy b; if (busy.TryGetValue(h, out b)) { if (shown) Away(h, b); return; }
        if (N.Class(h) != "CabinetWClass" || FN.GetAncestor(h, 2 /* GA_ROOT */) != h) return;
        if (Core.ExplorerIsDesktop()) return;
        var pid = N.Pid(h); if (!Path.GetFileName(N.ExeOf(pid)).Equals("explorer.exe", StringComparison.OrdinalIgnoreCase)) return;
        spared.RemoveWhere(s => !N.IsWindow(s)); closing.RemoveWhere(s => !N.IsWindow(s));
        b = new Busy { ex = N.Ex(h) }; busy[h] = b; ctx.Mine.Add(h);
        FN.SetWindowLongPtr(h, N.GWL_EXSTYLE, (IntPtr)(b.ex | FN.WS_EX_LAYERED)); FN.SetLayeredWindowAttributes(h, 0, 0, FN.LWA_ALPHA);
        if (shown || N.IsWindowVisible(h)) Away(h, b);
        bool first = seenPids.Add(pid);
        var t = new Thread(() => Read(h, pid, first)) { IsBackground = true, Name = "folder window" }; t.SetApartmentState(ApartmentState.STA); t.Start();
    }

    static void Away(IntPtr h, Busy b) {
        FN.RECT r; FN.GetWindowRect(h, out r); if (r.L > -30000) { b.rect = r; b.placed = true; }
        FN.SetWindowPos(h, IntPtr.Zero, -32000, -32000, 0, 0, FN.SWP_NOSIZE | FN.SWP_NOZORDER | FN.SWP_NOACTIVATE);
    }

    /// On its own thread: Windows' list of open folder windows (ShellWindows) knows the folder and the picked files.
    void Read(IntPtr h, uint pid, bool fresh) {
        string where = null; List<string> picked = null; string cmdPath = "", cmdSelect = ""; bool viaCom = false; var started = DateTime.UtcNow; var located = started;
        try {
            var cmd = CommandLine(pid);
            viaCom = cmd != null && Regex.IsMatch(cmd, @"/factory|-Embedding", RegexOptions.IgnoreCase); /* started by Windows for "Open file location" */
            if (fresh && cmd != null) Places.ExplorerArgs(Regex.Replace(cmd, "^\\s*(\"[^\"]*\"|\\S+)\\s*", ""), out cmdPath, out cmdSelect);
            /* A new Explorer started for this one window says on its command line what it will show: no need to wait for it. */
            if (fresh && !viaCom && cmdPath != "") { var w0 = cmdPath; var s0 = cmdSelect; ctx.Post(() => Decide(h, w0, s0, "its command line")); return; }
            var end = DateTime.UtcNow.AddSeconds(3);
            while (where == null && DateTime.UtcNow < end && N.IsWindow(h)) { FolderWindows.Find(h, out where, out picked); if (where == null) Thread.Sleep(40); }
            /* "explorer /select,file" picks the file a moment after the folder shows. A new Explorer says on its command line
               whether to expect one; one that was already running, or that Windows started for "Open file location", gets a short wait. */
            located = DateTime.UtcNow;
            bool expect = cmdSelect != "" || !fresh || viaCom; var until = DateTime.UtcNow.AddMilliseconds(cmdSelect != "" ? 1500 : 200); /* in the Sandbox the pick was always there as soon as the folder was */
            while (where != null && expect && (picked == null || picked.Count == 0) && DateTime.UtcNow < until && N.IsWindow(h)) { Thread.Sleep(50); string w2; FolderWindows.Find(h, out w2, out picked); }
        } catch (Exception x) { Core.Log("folders: reading an Explorer window: " + x.Message); }
        if (where == null && cmdPath != "") where = cmdPath; /* ShellWindows didn't answer: the command line it was started with */
        if (where == null) { var title = N.Text(h); if (title.Length > 2 && Directory.Exists(title)) where = title; }
        var sel = picked != null && picked.Count > 0 ? picked[0] : cmdSelect;
        var how = "Windows' window list, found after " + (int)(located - started).TotalMilliseconds + " ms";
        ctx.Post(() => Decide(h, where, sel, how));
    }

    void Decide(IntPtr h, string where, string sel, string how) {
        Busy b; if (!busy.TryGetValue(h, out b)) return; busy.Remove(h); ctx.Mine.Remove(h);
        if (!N.IsWindow(h)) return;
        var ms = (int)(DateTime.UtcNow - b.seen).TotalMilliseconds;
        var p = where == null ? null : Places.Resolve(where);
        if (p == null || !p.files || IsWanted(where)) {
            spared.Add(h); Left++;
            FN.SetWindowLongPtr(h, N.GWL_EXSTYLE, (IntPtr)b.ex); if ((b.ex & FN.WS_EX_LAYERED) != 0) FN.SetLayeredWindowAttributes(h, 0, 255, FN.LWA_ALPHA); /* see-through no more */
            if (b.placed) FN.SetWindowPos(h, IntPtr.Zero, b.rect.L, b.rect.T, 0, 0, FN.SWP_NOSIZE | FN.SWP_NOZORDER | FN.SWP_NOACTIVATE | FN.SWP_FRAMECHANGED);
            N.Raise(h);
            Core.Log("folders: left an Explorer window open after " + ms + " ms: " + (where ?? "(could not tell what it shows)")); return;
        }
        closing.Add(h); CloseSoon(h, 6); Caught++;
        Core.Log("folders: caught an Explorer window in " + ms + " ms (read from " + how + "): " + where + (string.IsNullOrEmpty(sel) ? "" : " (picked " + sel + ")"));
        open(where, sel ?? "", "explorer");
    }

    /// Asks the window to close, and asks again if it was still busy opening and didn't (it stays out of sight meanwhile).
    void CloseSoon(IntPtr h, int tries) {
        var pid = N.Pid(h); N.PostMessage(h, N.WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
        var t = new System.Windows.Forms.Timer { Interval = 500 };
        t.Tick += (s, e) => { t.Stop(); t.Dispose(); if (!N.IsWindow(h)) { Tidy(pid, 4); return; } if (tries > 1) CloseSoon(h, tries - 1); else Core.Log("folders: an Explorer window would not close"); };
        t.Start();
    }

    /// Each caught Explorer leaves its process behind with no window; they would pile up until sign-out. A little later, the
    /// process is ended, but only if it still shows no window at all (a copy in progress, a dialog or a window it was allowed to keep
    /// mean it is busy: ask again later) and it isn't the desktop (after the escape key, Explorer is the desktop: never touch it).
    void Tidy(uint pid, int tries) {
        var t = new System.Windows.Forms.Timer { Interval = 15000 };
        t.Tick += (s, e) => {
            t.Stop(); t.Dispose();
            try {
                Process p; try { p = Process.GetProcessById((int)pid); } catch { return; } /* already gone */
                if (!p.ProcessName.Equals("explorer", StringComparison.OrdinalIgnoreCase) || p.SessionId != Process.GetCurrentProcess().SessionId) return;
                var tray = N.FindWindow("Shell_TrayWnd", null); if (tray != IntPtr.Zero && N.Pid(tray) == pid) return; /* it is the desktop */
                if (Core.ExplorerIsDesktop()) return;
                if (HasWindow(pid)) { if (tries > 1) Tidy(pid, tries - 1); return; }
                p.Kill(); Core.Log("folders: ended an Explorer left with no window (process " + pid + ")");
            } catch (Exception x) { Core.Log("folders: could not tidy Explorer " + pid + ": " + x.Message); }
        };
        t.Start();
    }
    static bool HasWindow(uint pid) {
        bool any = false; N.EnumWindows((h, l) => { if (N.Pid(h) == pid && N.IsWindowVisible(h)) { any = true; return false; } return true; }, IntPtr.Zero); return any;
    }

    /// What a process was started with. Windows keeps it with the process; reading it changes nothing.
    static string CommandLine(uint pid) {
        var p = N.OpenProcess(0x1000 /* QUERY_LIMITED_INFORMATION */, false, pid); if (p == IntPtr.Zero) return null;
        try {
            int len; FN.NtQueryInformationProcess(p, 60 /* ProcessCommandLineInformation */, IntPtr.Zero, 0, out len); if (len <= 0 || len > 1 << 16) return null;
            var buf = Marshal.AllocHGlobal(len);
            try { if (FN.NtQueryInformationProcess(p, 60, buf, len, out len) != 0) return null; var us = (FN.UNICODE_STRING)Marshal.PtrToStructure(buf, typeof(FN.UNICODE_STRING)); return Marshal.PtrToStringUni(us.Buffer, us.Length / 2); }
            finally { Marshal.FreeHGlobal(buf); }
        } catch { return null; } finally { N.CloseHandle(p); }
    }
}

/// Windows' list of open Explorer windows (ShellWindows). Each knows its folder and which files are picked. Only reads.
static class FolderWindows {
    static readonly Guid CLSID_ShellWindows = new Guid("9BA05972-F6A8-11CF-A442-00A0C90A8F39");

    /// The folder (a path or "::{...}" name) and picked files of the Explorer window h, or null when it isn't listed yet.
    public static void Find(IntPtr h, out string where, out List<string> picked) {
        where = null; picked = null;
        foreach (var w in All()) if (w.hwnd == h.ToInt64()) { where = w.path; picked = w.picked; }
    }

    public class Win { public long hwnd; public string path, title; public List<string> picked = new List<string>(); }

    /// Every open Explorer window. Asked on a thread of its own: Windows may take a moment to answer.
    public static List<Win> All() {
        var list = new List<Win>(); object sw = null;
        try {
            sw = Activator.CreateInstance(Type.GetTypeFromCLSID(CLSID_ShellWindows)); dynamic all = sw; int n = all.Count;
            for (int i = 0; i < n; i++) {
                dynamic w = null;
                try {
                    w = all.Item(i); if (w == null) continue;
                    var it = new Win { hwnd = Convert.ToInt64(w.HWND) };
                    try { it.title = Convert.ToString(w.LocationName); } catch { }
                    dynamic doc = w.Document; /* the folder view: IShellFolderViewDual */
                    try { it.path = Convert.ToString(doc.Folder.Self.Path); } catch { try { var u = Convert.ToString(w.LocationURL); if (u != "") it.path = new Uri(u).LocalPath; } catch { } }
                    try { dynamic sel = doc.SelectedItems(); int c = sel.Count; for (int j = 0; j < c && j < 50; j++) it.picked.Add(Convert.ToString(sel.Item(j).Path)); } catch { }
                    if (!string.IsNullOrEmpty(it.path)) list.Add(it);
                } catch { } finally { if (w != null) try { Marshal.ReleaseComObject(w); } catch { } }
            }
        } catch (Exception x) { Core.Log("folders: Windows' window list did not answer: " + x.Message); }
        finally { if (sw != null) try { Marshal.ReleaseComObject(sw); } catch { } }
        return list;
    }
}

/// Windows calls only the folders part uses (kept here so the shared Native.cs stays as it is).
static class FN {
    public delegate void WinEventProc(IntPtr hook, uint ev, IntPtr hwnd, int obj, int child, uint thread, uint time);
    public const uint EVENT_OBJECT_CREATE = 0x8000, EVENT_OBJECT_DESTROY = 0x8001, EVENT_OBJECT_SHOW = 0x8002, WINEVENT_OUTOFCONTEXT = 0, WINEVENT_SKIPOWNPROCESS = 2;
    public const uint SWP_NOSIZE = 1, SWP_NOZORDER = 4, SWP_NOACTIVATE = 0x10, SWP_FRAMECHANGED = 0x20, LWA_ALPHA = 2; public const long WS_EX_LAYERED = 0x80000;
    [DllImport("user32", EntryPoint = "SetWindowLongPtrW")] public static extern IntPtr SetWindowLongPtr(IntPtr h, int i, IntPtr v);
    [DllImport("user32")] public static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte alpha, uint flags);
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] public struct UNICODE_STRING { public ushort Length, MaximumLength; public IntPtr Buffer; }
    [DllImport("user32")] public static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr module, WinEventProc fn, uint pid, uint thread, uint flags);
    [DllImport("user32")] public static extern bool UnhookWinEvent(IntPtr h);
    [DllImport("user32")] public static extern IntPtr GetAncestor(IntPtr h, uint how);
    [DllImport("user32")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
    [DllImport("ntdll")] public static extern int NtQueryInformationProcess(IntPtr p, int cls, IntPtr buf, int len, out int ret);
    [DllImport("user32")] public static extern bool AllowSetForegroundWindow(int pid);
    [DllImport("shell32")] public static extern IntPtr ILCombine(IntPtr a, IntPtr b);
    [DllImport("shell32")] public static extern uint ILGetSize(IntPtr p);
    [DllImport("shell32")] public static extern int SHBindToObject(IntPtr folder, IntPtr pidl, IntPtr bc, ref Guid riid, out IntPtr obj);
}
