// A stand-in for tests/shell-appbar-test.mjs: docked toolbars, full-screen windows and the messages they send. Built twice,
// 64-bit and 32-bit, because Windows packs app bar messages for both. Nothing here shows on screen or takes the keyboard.
//
//   relay <desktop> <tray>       makes a private, never-shown desktop with its own "Shell_TrayWnd" that hands every message on to
//                                the test core's tray window. Apps on that desktop then reach the test core through Windows' own
//                                SHAppBarMessage and Shell_NotifyIconGetRect, while the real taskbar is never involved.
//   bar real <desktop>           a docked toolbar asking through the real SHAppBarMessage, from a thread on that desktop
//   bar raw <tray>               a docked toolbar that builds each message by hand and sends it straight to the test tray window
//       commands, one per line: new | remove | query <edge> L T R B | set <edge> L T R B | state | setstate <n> | taskbar |
//       activate | moved | gethide <edge> | sethide <edge> <0|1> | gethideex <edge> L T R B | sethideex <edge> <0|1> L T R B |
//       iconrect <id> | iconguid <guid> | badsize | badinner | exit       answers: "ok <cmd> <result> <edge> L T R B"
//       messages from the shell: "cb <what> <lParam>"
//   full L T R B                 a window covering that rectangle, shown without taking focus. Commands: move L T R B | front L T R B |
//                                nofront | hide | show | style <window style> | exit
//   send <hwnd> <msg> <wparam>   sends one message and prints "sent <result>"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

static class AppBarPoke {
    delegate IntPtr WndProc(IntPtr h, uint m, IntPtr w, IntPtr l);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct WNDCLASSEX { public int cbSize; public uint style; public WndProc proc; public int a, b; public IntPtr inst, icon, cursor, brush; public string menu, cls; public IntPtr sm; }
    [StructLayout(LayoutKind.Sequential)] struct CDS { public IntPtr dwData; public int cbData; public IntPtr lpData; }
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr h; public uint m; public IntPtr w, l; public uint t; public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct ABD { public int cbSize; public IntPtr hWnd; public uint callback, edge; public RECT rc; public IntPtr lParam; }
    [StructLayout(LayoutKind.Sequential)] struct NII { public int cbSize; public IntPtr hWnd; public uint uID; public Guid guid; }
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern ushort RegisterClassEx(ref WNDCLASSEX c);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern IntPtr CreateWindowEx(uint ex, string cls, string t, uint st, int x, int y, int w, int h, IntPtr p, IntPtr m, IntPtr i, IntPtr pa);
    [DllImport("user32")] static extern IntPtr DefWindowProc(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
    [DllImport("user32")] static extern IntPtr DispatchMessage(ref MSG m);
    [DllImport("user32")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32")] static extern void PostQuitMessage(int c);
    [DllImport("user32")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, ref CDS l, uint f, uint ms, out IntPtr r);
    [DllImport("user32")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint ms, out IntPtr r);
    [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
    [DllImport("user32")] static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32")] static extern bool DestroyWindow(IntPtr h);
    [DllImport("user32")] static extern bool ChangeWindowMessageFilterEx(IntPtr h, uint m, uint a, IntPtr i);
    [DllImport("user32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktop(string n, IntPtr d, IntPtr dm, uint f, uint a, IntPtr sa);
    [DllImport("user32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr OpenDesktop(string n, uint f, bool i, uint a);
    [DllImport("user32", SetLastError = true)] static extern bool SetThreadDesktop(IntPtr d);
    [DllImport("kernel32")] static extern IntPtr GetModuleHandle(string n);
    [DllImport("kernel32")] static extern uint GetCurrentProcessId();
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("shell32")] static extern IntPtr SHAppBarMessage(uint m, ref ABD d);
    [DllImport("shell32")] static extern int Shell_NotifyIconGetRect(ref NII id, out RECT r);
    [DllImport("shlwapi", EntryPoint = "#7")] static extern IntPtr SHAllocShared(byte[] data, uint size, uint pid);
    [DllImport("shlwapi", EntryPoint = "#8")] static extern IntPtr SHLockShared(IntPtr h, uint pid);
    [DllImport("shlwapi", EntryPoint = "#9")] static extern bool SHUnlockShared(IntPtr p);
    [DllImport("shlwapi", EntryPoint = "#10")] static extern bool SHFreeShared(IntPtr h, uint pid);

    const uint WM_COPYDATA = 0x4A, WM_APP = 0x8000, CALLBACK = WM_APP + 42, GO = WM_APP + 1, WS_POPUP = 0x80000000, TOOL_NOACTIVATE = 0x80 | 0x08000000;
    static readonly List<WndProc> keep = new List<WndProc>(); static readonly object say = new object();
    static void Say(string s) { lock (say) { Console.WriteLine(s); Console.Out.Flush(); } }

    static IntPtr Window(string cls, WndProc p, uint ex = 0x80) {
        keep.Add(p); var c = new WNDCLASSEX { cbSize = Marshal.SizeOf(typeof(WNDCLASSEX)), proc = p, inst = GetModuleHandle(null), cls = cls }; RegisterClassEx(ref c);
        return CreateWindowEx(ex, cls, cls, WS_POPUP, -30500, -30500, 10, 10, IntPtr.Zero, IntPtr.Zero, GetModuleHandle(null), IntPtr.Zero);
    }
    static void Pump() { MSG m; while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) DispatchMessage(ref m); }

    /// Lines from stdin, each handed to the window's own thread (so messages are sent from the thread that owns the window).
    static readonly Queue<string> lines = new Queue<string>();
    static void ReadInto(IntPtr h) {
        new Thread(() => { string l; while ((l = Console.ReadLine()) != null) { lock (lines) lines.Enqueue(l); PostMessage(h, GO, IntPtr.Zero, IntPtr.Zero); } lock (lines) lines.Enqueue("exit"); PostMessage(h, GO, IntPtr.Zero, IntPtr.Zero); }) { IsBackground = true }.Start();
    }
    static string Next() { lock (lines) return lines.Count > 0 ? lines.Dequeue() : null; }

    static int Main(string[] a) {
        if (a.Length >= 3 && a[0] == "relay") return Relay(a[1], (IntPtr)long.Parse(a[2]));
        if (a.Length >= 3 && a[0] == "bar") return BarMain(a[1] == "real", a[2]);
        if (a.Length >= 5 && a[0] == "full") return FullMain(a);
        if (a.Length >= 4 && a[0] == "send") { IntPtr r; var ok = SendMessageTimeout((IntPtr)long.Parse(a[1]), uint.Parse(a[2]), (IntPtr)long.Parse(a[3]), IntPtr.Zero, 2, 5000, out r); Say("sent " + (ok != IntPtr.Zero ? r.ToInt64().ToString() : "failed")); return 0; }
        Say("usage: relay | bar | full | send"); return 1;
    }

    // ---- relay ----

    static int Relay(string desk, IntPtr tray) {
        var d = CreateDesktop(desk, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero);
        if (d == IntPtr.Zero) { Say("no desktop " + Marshal.GetLastWin32Error()); return 2; }
        /* The hand-on is sent from a thread of the normal desktop, where the test core's window lives. */
        var ask = new AutoResetEvent(false); var answered = new AutoResetEvent(false); long kind = 0; byte[] data = null; IntPtr from = IntPtr.Zero; IntPtr result = IntPtr.Zero;
        new Thread(() => {
            while (true) {
                ask.WaitOne(); var p = Marshal.AllocHGlobal(Math.Max(1, data.Length));
                try { Marshal.Copy(data, 0, p, data.Length); var cd = new CDS { dwData = (IntPtr)kind, cbData = data.Length, lpData = p }; IntPtr r; result = SendMessageTimeout(tray, WM_COPYDATA, from, ref cd, 2, 5000, out r) != IntPtr.Zero ? r : IntPtr.Zero; }
                finally { Marshal.FreeHGlobal(p); }
                answered.Set();
            }
        }) { IsBackground = true }.Start();
        var t = new Thread(() => {
            if (!SetThreadDesktop(d)) { Say("could not join the desktop " + Marshal.GetLastWin32Error()); return; }
            var w = Window("Shell_TrayWnd", (h, m, wp, lp) => {
                if (m != WM_COPYDATA) return DefWindowProc(h, m, wp, lp);
                var cd = (CDS)Marshal.PtrToStructure(lp, typeof(CDS)); var b = new byte[cd.cbData]; if (cd.cbData > 0) Marshal.Copy(cd.lpData, b, 0, b.Length);
                kind = cd.dwData.ToInt64(); data = b; from = wp; ask.Set(); answered.WaitOne();
                Say("fwd " + kind + " " + b.Length + " " + (b.Length >= (kind == 0 ? 44 : 8) ? BitConverter.ToUInt32(b, kind == 0 ? 40 : 4) : 0) + " " + result.ToInt64() + (kind == 3 ? " " + BitConverter.ToString(b) : ""));
                return result;
            });
            ChangeWindowMessageFilterEx(w, WM_COPYDATA, 1, IntPtr.Zero);
            Say("relay " + w.ToInt64()); Pump();
        }) { IsBackground = true }; t.Start();
        Console.ReadLine(); /* ends when the test closes our stdin */
        return 0;
    }

    // ---- a docked toolbar ----

    static bool real; static IntPtr me, tray; static uint pid = GetCurrentProcessId();
    static readonly AutoResetEvent job = new AutoResetEvent(false), finished = new AutoResetEvent(false); static Action work;
    /// Runs one call on the thread that sits on the private desktop, and waits for it.
    static void OnDesk(Action a) { work = a; job.Set(); finished.WaitOne(); }

    static int BarMain(bool isReal, string where) {
        real = isReal;
        if (real) {
            /* The toolbar's window stays on the normal desktop, where the test core can see it and tell it things (Windows hides a
               window on another desktop from other programs). Only the questions are asked from a thread on the private desktop, so
               Windows finds the stand-in Shell_TrayWnd there and never the real taskbar. */
            var d = OpenDesktop(where, 0, false, 0x10000000); if (d == IntPtr.Zero) { Say("could not open the desktop " + Marshal.GetLastWin32Error()); return 2; }
            var joined = new ManualResetEvent(false); bool ok = false;
            new Thread(() => { ok = SetThreadDesktop(d); joined.Set(); if (!ok) return; while (true) { job.WaitOne(); try { work(); } catch (Exception x) { Say("error " + x.Message); } finished.Set(); } }) { IsBackground = true }.Start();
            joined.WaitOne(); if (!ok) { Say("could not join the desktop"); return 2; }
        }
        else tray = (IntPtr)long.Parse(where);
        me = Window("AppBarPoke" + IntPtr.Size * 8 + (real ? "Real" : "Raw"), (h, m, w, l) => {
            if (m == CALLBACK) { Say("cb " + w.ToInt64() + " " + l.ToInt64()); return IntPtr.Zero; }
            if (m == GO) { string c; while ((c = Next()) != null) if (!Command(c)) { PostQuitMessage(0); break; } return IntPtr.Zero; }
            return DefWindowProc(h, m, w, l);
        });
        Say("bar " + me.ToInt64() + " " + pid + " " + IntPtr.Size * 8);
        ReadInto(me); Pump(); return 0;
    }

    static bool Command(string line) {
        var p = line.Trim().Split(' '); var c = p[0]; Func<int, int> n = i => p.Length > i ? int.Parse(p[i]) : 0;
        Func<int, RECT> rect = i => new RECT { L = n(i), T = n(i + 1), R = n(i + 2), B = n(i + 3) };
        var abd = new ABD { cbSize = Marshal.SizeOf(typeof(ABD)), hWnd = me, callback = CALLBACK }; long r = -1;
        switch (c) {
            case "exit": return false;
            case "new": r = Ask(0, ref abd); break;
            case "remove": r = Ask(1, ref abd); break;
            case "query": abd.edge = (uint)n(1); abd.rc = rect(2); r = Ask(2, ref abd); break;
            case "set": abd.edge = (uint)n(1); abd.rc = rect(2); r = Ask(3, ref abd); break;
            case "state": r = Ask(4, ref abd); break;
            case "taskbar": abd.edge = 99; r = Ask(5, ref abd); break;
            case "activate": abd.lParam = (IntPtr)1; r = Ask(6, ref abd); break;
            case "gethide": abd.edge = (uint)n(1); r = Ask(7, ref abd); break;
            case "sethide": abd.edge = (uint)n(1); abd.lParam = (IntPtr)n(2); r = Ask(8, ref abd); break;
            case "moved": r = Ask(9, ref abd); break;
            case "setstate": abd.lParam = (IntPtr)n(1); r = Ask(10, ref abd); break;
            case "gethideex": abd.edge = (uint)n(1); abd.rc = rect(2); r = Ask(11, ref abd); break;
            case "sethideex": abd.edge = (uint)n(1); abd.lParam = (IntPtr)n(2); abd.rc = rect(3); r = Ask(12, ref abd); break;
            case "iconrect": case "iconguid": {
                var id = new NII { cbSize = Marshal.SizeOf(typeof(NII)), hWnd = c == "iconrect" ? me : IntPtr.Zero, uID = c == "iconrect" ? (uint)n(1) : 0, guid = c == "iconguid" ? new Guid(p[1]) : Guid.Empty };
                RECT ir; r = IconRect(id, out ir); abd.rc = ir; break;
            }
            case "badsize": r = Raw(0, new byte[40]); break;
            case "badinner": { var b = Build(0, abd, IntPtr.Zero, 0); BitConverter.GetBytes(36).CopyTo(b, 0); r = Raw(0, b); break; }
        }
        Say("ok " + c + " " + r + " " + abd.edge + " " + abd.rc.L + " " + abd.rc.T + " " + abd.rc.R + " " + abd.rc.B);
        return true;
    }

    /// One app bar question: through Windows (real), or built by hand the way Windows 10 and 11 lay it out (raw).
    static long Ask(uint msg, ref ABD abd) {
        if (real) { var copy = abd; long r = 0; OnDesk(() => r = SHAppBarMessage(msg, ref copy).ToInt64()); abd = copy; return r; }
        var withAnswer = msg == 2 || msg == 3 || msg == 5; var shared = IntPtr.Zero;
        /* As Windows does: the shared block is made for the tray window's process, and named with that process's id. */
        uint owner; GetWindowThreadProcessId(tray, out owner);
        if (withAnswer) shared = SHAllocShared(Build(msg, abd, IntPtr.Zero, owner).Take40(), 40, owner);
        try {
            var r = Raw(0, Build(msg, abd, shared, owner));
            if (shared != IntPtr.Zero) {
                var q = SHLockShared(shared, owner);
                if (q != IntPtr.Zero) { abd.edge = (uint)Marshal.ReadInt32(q, 12); abd.rc = new RECT { L = Marshal.ReadInt32(q, 16), T = Marshal.ReadInt32(q, 20), R = Marshal.ReadInt32(q, 24), B = Marshal.ReadInt32(q, 28) }; SHUnlockShared(q); }
            }
            return r;
        } finally { if (shared != IntPtr.Zero) SHFreeShared(shared, owner); }
    }

    static byte[] Build(uint msg, ABD abd, IntPtr shared, uint owner) {
        var b = new byte[64]; Action<int, long, int> put = (at, v, len) => { var x = BitConverter.GetBytes(v); Array.Copy(x, 0, b, at, len); };
        put(0, 40, 4); put(4, abd.hWnd.ToInt64(), 4); put(8, abd.callback, 4); put(12, abd.edge, 4);
        put(16, abd.rc.L, 4); put(20, abd.rc.T, 4); put(24, abd.rc.R, 4); put(28, abd.rc.B, 4); put(32, abd.lParam.ToInt64(), 8);
        put(40, msg, 4); put(44, IntPtr.Size == 4 ? 1 : 0, 4); put(48, shared.ToInt64(), 8); put(56, owner, 4);
        return b;
    }
    static byte[] Take40(this byte[] b) { var x = new byte[40]; Array.Copy(b, x, 40); return x; }

    static long Raw(long kind, byte[] data) {
        var p = Marshal.AllocHGlobal(data.Length);
        try { Marshal.Copy(data, 0, p, data.Length); var cd = new CDS { dwData = (IntPtr)kind, cbData = data.Length, lpData = p }; IntPtr r; return SendMessageTimeout(tray, WM_COPYDATA, me, ref cd, 2, 5000, out r) != IntPtr.Zero ? r.ToInt64() : -2; }
        finally { Marshal.FreeHGlobal(p); }
    }

    /// Where is my tray icon? Real: Windows' own Shell_NotifyIconGetRect (0 = found). Raw: the two questions it asks, by hand
    /// (1: the top-left corner, 2: the width and height, each as two 16-bit numbers).
    static long IconRect(NII id, out RECT r) {
        r = new RECT();
        if (real) { var copy = id; var got = new RECT(); long hr = 0; OnDesk(() => hr = Shell_NotifyIconGetRect(ref copy, out got)); r = got; return hr; }
        Func<uint, long> one = what => { var b = new byte[40]; BitConverter.GetBytes(0x34753423).CopyTo(b, 0); BitConverter.GetBytes(what).CopyTo(b, 4); BitConverter.GetBytes(40).CopyTo(b, 8); BitConverter.GetBytes((uint)id.hWnd.ToInt64()).CopyTo(b, 16); BitConverter.GetBytes(id.uID).CopyTo(b, 20); id.guid.ToByteArray().CopyTo(b, 24); return Raw(3, b); };
        long a = one(1), z = one(2);
        r = new RECT { L = (short)(a & 0xFFFF), T = (short)((a >> 16) & 0xFFFF) }; r.R = r.L + (short)(z & 0xFFFF); r.B = r.T + (short)((z >> 16) & 0xFFFF); /* the second answer is the size */
        return a == 0 && z == 0 ? 1 : 0;
    }

    // ---- a full-screen window ----

    [System.Runtime.InteropServices.DllImport("user32")] static extern IntPtr SetWindowLongPtrW(IntPtr h, int i, IntPtr v);
    static int FullMain(string[] a) {
        Func<string[], int, RECT> rect = (p, i) => new RECT { L = int.Parse(p[i]), T = int.Parse(p[i + 1]), R = int.Parse(p[i + 2]), B = int.Parse(p[i + 3]) };
        IntPtr front = IntPtr.Zero; IntPtr w = IntPtr.Zero;
        Action<IntPtr, RECT> place = (h, r) => SetWindowPos(h, IntPtr.Zero, r.L, r.T, r.R - r.L, r.B - r.T, 0x10 | 0x40); /* no activate, show, on top of normal windows */
        w = Window("AppBarPokeFull", (h, m, wp, lp) => {
            if (m != GO) return DefWindowProc(h, m, wp, lp);
            string c;
            while ((c = Next()) != null) {
                var p = c.Trim().Split(' ');
                if (p[0] == "exit") { PostQuitMessage(0); break; }
                if (p[0] == "move") place(w, rect(p, 1));
                else if (p[0] == "hide") ShowWindow(w, 0);
                else if (p[0] == "show") place(w, new RECT { L = int.Parse(a[1]), T = int.Parse(a[2]), R = int.Parse(a[3]), B = int.Parse(a[4]) });
                else if (p[0] == "front") { if (front == IntPtr.Zero) front = Window("AppBarPokeFront", (hh, mm, ww, ll) => DefWindowProc(hh, mm, ww, ll), TOOL_NOACTIVATE); place(front, rect(p, 1)); }
                else if (p[0] == "nofront" && front != IntPtr.Zero) ShowWindow(front, 0);
                else if (p[0] == "style") { SetWindowLongPtrW(w, -16 /* GWL_STYLE */, (IntPtr)long.Parse(p[1])); SetWindowPos(w, IntPtr.Zero, 0, 0, 0, 0, 0x1 | 0x2 | 0x4 | 0x10 | 0x20 /* frame changed, nothing else */); }
                Say("done " + p[0]);
            }
            return IntPtr.Zero;
        }, TOOL_NOACTIVATE);
        place(w, rect(a, 1)); Say("full " + w.ToInt64());
        ReadInto(w); Pump(); return 0;
    }
}
