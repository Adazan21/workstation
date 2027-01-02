// The benchmark's eye and hands (tests/bench/bench-run.ps1 loads it inside Windows Sandbox): presses keys and clicks for real, and
// times what the screen does after, the same way for Windows' own parts and for ours.
//
// How a time is taken, the best way first: Windows' own desktop duplication (Dup below, what screen recorders use) hands over every
// new picture of the screen with the moment it was put on the screen (its present time, on the same clock as Stopwatch) and the parts
// of it that changed; every 4th line of each picture is compared with the picture before the press, on a thread of its own, so the times
// are exact to the frame. Windows Sandbox's screen is a remote one with no duplication: there Windows.Graphics.Capture does the same (the
// moment each picture was drawn, only when something changed). The mouse pointer is never in the pictures. With neither, the screen is
// read over and over instead (GDI BitBlt; in the Sandbox one reading takes 30-60 ms, so those times are rough).
// "first" is when the screen first changed (something started to show), "settled" when it last changed before standing still for a
// while (fully drawn, its opening motion finished). Both count from the moment of the input that decides it: the key going down
// (Win+E), the Win key coming up (Win alone, as both Windows and our shell act on the key coming up), the mouse button going down, the
// program being asked to start.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;
using System.Runtime.InteropServices.WindowsRuntime;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using Windows.Graphics.DirectX.Direct3D11;

public static class B {
    [DllImport("user32")] static extern bool SystemParametersInfo(uint a, uint b, out int v, uint i);
    /// Windows' own "Animation effects" (off in some remote screens): what our parts follow when they choose to move or simply appear
    public static bool Animates() { int v; return !SystemParametersInfo(0x1042 /* SPI_GETCLIENTAREAANIMATION */, 0, out v, 0) || v != 0; }
    [DllImport("user32")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32")] static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
    [DllImport("user32")] static extern int GetSystemMetrics(int i);
    [DllImport("user32")] static extern bool SetProcessDPIAware();
    [DllImport("user32")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
    [DllImport("gdi32")] static extern bool BitBlt(IntPtr d, int x, int y, int w, int h, IntPtr s, int sx, int sy, int rop);
    [DllImport("gdi32")] static extern bool GdiFlush();
    [DllImport("gdi32")] static extern IntPtr CreateDIBSection(IntPtr dc, ref BMI bmi, uint usage, out IntPtr bits, IntPtr sec, uint off);
    [DllImport("winmm")] static extern uint timeBeginPeriod(uint p);
    [DllImport("winmm")] static extern uint timeEndPeriod(uint p);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] public static extern bool IsWindow(IntPtr h);
    [DllImport("user32")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
    delegate bool EP(IntPtr h, IntPtr l); [DllImport("user32")] static extern bool EnumWindows(EP f, IntPtr l);
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] struct BMI { public int size, w, h; public short planes, bits; public int comp, img, xp, yp, used, imp; }

    [DllImport("user32")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
    static B() { try { if (!SetProcessDpiAwarenessContext((IntPtr)(-4) /* per screen: what desktop duplication wants */)) SetProcessDPIAware(); } catch { try { SetProcessDPIAware(); } catch { } } }
    public static int W, H, Step, Rows; static IntPtr mem, bits; static int[] before, prev, cur;
    /// Reads every step-th line of the screen from now on (1: every line).
    public static void Setup(int step) {
        W = GetSystemMetrics(0); H = GetSystemMetrics(1); Step = Math.Max(1, step); Rows = (H + Step - 1) / Step;
        if (mem == IntPtr.Zero) { var scr = GetDC(IntPtr.Zero); mem = CreateCompatibleDC(scr); ReleaseDC(IntPtr.Zero, scr); } /* once: the picture below is chosen into this one */
        if (bits == IntPtr.Zero) { var bmi = new BMI { size = 40, w = W, h = -H, planes = 1, bits = 32 }; var dib = CreateDIBSection(mem, ref bmi, 0, out bits, IntPtr.Zero, 0); SelectObject(mem, dib); }
        before = new int[W * Rows]; prev = new int[W * Rows]; cur = new int[W * Rows];
    }
    /// One copy of the whole screen (one call: each call costs far more than its size), then every Step-th line of it is kept.
    static void Grab(int[] into) {
        var scr = GetDC(IntPtr.Zero);
        BitBlt(mem, 0, 0, W, H, scr, 0, 0, 0x00CC0020);
        ReleaseDC(IntPtr.Zero, scr); GdiFlush();
        for (int r = 0; r < Rows; r++) Marshal.Copy(bits + r * Step * W * 4, into, r * W, W);
    }
    /// how many pixels differ clearly (more than 48 levels over red, green and blue together)
    static int Diff(int[] a, int[] b) {
        int n = 0;
        for (int i = 0; i < a.Length; i++) { int x = a[i], y = b[i]; if (x == y) continue; int d = Math.Abs(((x >> 16) & 255) - ((y >> 16) & 255)) + Math.Abs(((x >> 8) & 255) - ((y >> 8) & 255)) + Math.Abs((x & 255) - (y & 255)); if (d > 48) n++; }
        return n;
    }
    /// How long one reading of the screen takes now (ms, the average of n).
    public static double Period(int n) { var sw = Stopwatch.StartNew(); for (int i = 0; i < n; i++) Grab(cur); return sw.Elapsed.TotalMilliseconds / n; }
    /// Waits until the screen stands still for quiet ms (at most max ms). True when it did.
    public static bool Quiet(int quiet, int max) {
        if (Dup.Ok) return Dup.Quiet(quiet, max);
        timeBeginPeriod(1);
        try {
            var sw = Stopwatch.StartNew(); Grab(prev); long last = 0;
            while (sw.ElapsedMilliseconds < max) { Thread.Sleep(15); Grab(cur); if (Diff(prev, cur) >= MinPx) last = sw.ElapsedMilliseconds; var t = prev; prev = cur; cur = t; if (sw.ElapsedMilliseconds - last >= quiet) return true; }
            return false;
        } finally { timeEndPeriod(1); }
    }
    /// A change of fewer pixels than this is not counted (a blinking text cursor, a clock's seconds).
    public static int MinPx = 12;

    // ---- the hands
    public static void Down(int vk) { keybd_event((byte)vk, 0, Ext(vk) ? 1u : 0u, UIntPtr.Zero); }
    public static void Up(int vk) { keybd_event((byte)vk, 0, (Ext(vk) ? 1u : 0u) | 2u, UIntPtr.Zero); }
    static bool Ext(int vk) { return vk == 0x5B || vk == 0x5C || (vk >= 0x21 && vk <= 0x2E); }
    public static void Tap(int vk) { Down(vk); Thread.Sleep(12); Up(vk); }
    public static void Move(int x, int y) { SetCursorPos(x, y); }
    public static void Click(int x, int y) { SetCursorPos(x, y); Thread.Sleep(60); mouse_event(2, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(40); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
    public static void Type(string s) { foreach (var c in s) { TypeChar(c); Thread.Sleep(25); } }
    static void TypeChar(char c) {
        if (c >= 'a' && c <= 'z') { Tap(c - 32); return; } if (c >= 'A' && c <= 'Z' || c >= '0' && c <= '9') { Tap(c); return; }
        int vk = c == ' ' ? 0x20 : c == '-' ? 0xBD : c == '.' ? 0xBE : c == '\\' ? 0xDC : c == ':' ? -1 : c == '\n' ? 0x0D : 0;
        if (vk == -1) { Down(0x10); Tap(0xBA); Up(0x10); return; } if (vk > 0) Tap(vk);
    }

    /// Does one thing and times the screen after it. What it does:
    ///   tap:VK            that key down, then the clock starts as it comes up (the Win key alone)
    ///   combo:M+..+VK     the held keys down first; the clock starts as the last one goes down (Win+E, Win+Shift+S)
    ///   hold:M+VK         as combo, but the first key stays held (Alt+Tab: the caller lets go with Up)
    ///   key:VK            the clock starts as it goes down (Enter, Escape)
    ///   type:TEXT         the clock starts as the first letter goes down
    ///   typelast:TEXT     the clock starts as the last letter goes down
    ///   click:X,Y         the pointer goes there first (and the screen settles: a hover look is not counted), the clock starts as the button goes down
    ///   hover:X,Y         the clock starts as the pointer arrives
    ///   run:FILE|ARGS     the clock starts as Windows is asked to start it (as a double-click or a link would)
    /// Answers [first, settled, pictures (or readings), ms per picture, pixels changed at the end, drawn (90% of the end change)]. -1: nothing
    /// changed within timeout ms.
    public static double[] Timed(string what, int timeout, int quiet) {
        int i = what.IndexOf(':'); string kind = i < 0 ? what : what.Substring(0, i), arg = i < 0 ? "" : what.Substring(i + 1);
        string[] keys = arg.Split('+');
        if (kind == "click" || kind == "hover") {
            var p = arg.Split(','); int x = int.Parse(p[0]), y = int.Parse(p[1]);
            if (kind == "click") { SetCursorPos(x, y); Quiet(250, 1500); }
        }
        if (kind == "combo" || kind == "hold") { for (int k = 0; k < keys.Length - 1; k++) { Down(Convert.ToInt32(keys[k], 16)); Thread.Sleep(30); } }
        if (kind == "tap") { Down(Convert.ToInt32(arg, 16)); Thread.Sleep(30); }
        if (Dup.Ok) return Dup.Timed(start => Fire(kind, arg, keys, start), timeout, quiet);
        Grab(before); Array.Copy(before, prev, before.Length);
        timeBeginPeriod(1);
        try {
            var sw = new Stopwatch();
            Fire(kind, arg, keys, sw.Start);
            long first = -1, settled = -1; int n = 0; double took = 0;
            while (sw.ElapsedMilliseconds < timeout) {
                var t = sw.Elapsed.TotalMilliseconds; Grab(cur); n++; took += sw.Elapsed.TotalMilliseconds - t;
                if (first < 0) { if (Diff(before, cur) >= MinPx) { first = (long)t; settled = (long)t; } }
                else if (Diff(prev, cur) >= MinPx) settled = (long)t;
                var s = prev; prev = cur; cur = s;
                if (first >= 0 && sw.ElapsedMilliseconds - settled >= quiet) break;
                Thread.Sleep(1);
            }
            return new double[] { first, settled, n, n == 0 ? 0 : Math.Round(took / n, 2), Diff(before, prev), -1 /* drawn: only with the exact eye */ };
        } finally { timeEndPeriod(1); }
    }
    /// The timed part of each kind: start() is called at the moment that decides it.
    static void Fire(string kind, string arg, string[] keys, Action start) {
        switch (kind) {
            case "tap": start(); Up(Convert.ToInt32(arg, 16)); break;
            case "combo": { int last = Convert.ToInt32(keys[keys.Length - 1], 16); start(); Down(last); Thread.Sleep(15); Up(last); for (int k = keys.Length - 2; k >= 0; k--) Up(Convert.ToInt32(keys[k], 16)); break; }
            case "hold": { int last = Convert.ToInt32(keys[keys.Length - 1], 16); start(); Down(last); Thread.Sleep(15); Up(last); break; }
            case "key": { int k = Convert.ToInt32(arg, 16); start(); Down(k); Thread.Sleep(12); Up(k); break; }
            case "type": start(); Type(arg); break;
            case "typelast": Type(arg.Substring(0, arg.Length - 1)); Thread.Sleep(25); start(); TypeChar(arg[arg.Length - 1]); break;
            case "click": start(); mouse_event(2, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(40); mouse_event(4, 0, 0, 0, UIntPtr.Zero); break;
            case "hover": { var p = arg.Split(','); start(); SetCursorPos(int.Parse(p[0]), int.Parse(p[1])); break; }
            case "run": { var p = arg.Split('|'); start(); try { Process.Start(new ProcessStartInfo(p[0], p.Length > 1 ? p[1] : "") { UseShellExecute = true }); } catch { } break; }
            default: start(); break;
        }
    }

    // ---- windows
    public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
    public static string Title(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
    public static string Cls(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
    public static bool Cloaked(IntPtr h) { int v; return DwmGetWindowAttribute(h, 14, out v, 4) == 0 && v != 0; }
    public static int[] Rect(IntPtr h) { RECT r; GetWindowRect(h, out r); return new[] { r.L, r.T, r.R, r.B }; }
    /// Visible, not cloaked top windows whose title has this in it (case ignored).
    public static long[] Titled(string part) {
        var l = new List<long>();
        EnumWindows((h, x) => { if (IsWindowVisible(h) && !Cloaked(h) && Title(h).IndexOf(part, StringComparison.OrdinalIgnoreCase) >= 0) l.Add(h.ToInt64()); return true; }, IntPtr.Zero);
        return l.ToArray();
    }
    public static long[] OfClass(string cls) {
        var l = new List<long>(); EnumWindows((h, x) => { if (Cls(h) == cls) l.Add(h.ToInt64()); return true; }, IntPtr.Zero); return l.ToArray();
    }
    public static void Close(long h) { PostMessage((IntPtr)h, 0x10, IntPtr.Zero, IntPtr.Zero); }
    /// every visible top window: "handle|class|process id|title", for notes
    public static string[] Visible() {
        var l = new List<string>(); EnumWindows((h, x) => { if (IsWindowVisible(h) && !Cloaked(h)) { var r = Rect(h); l.Add(h.ToInt64() + "|" + Cls(h) + "|" + Pid(h) + "|" + Title(h) + "|" + string.Join(",", r)); } return true; }, IntPtr.Zero); return l.ToArray();
    }

    // ---- UI Automation: what a person sees by name (Windows' own parts, and our pages too: WebView2 shows them the same way)
    /// The middle of the first element under the window (0: the whole desktop) whose name is this (exact) or has it (part), or null.
    public static int[] Named(long root, string name, bool part, int timeout) {
        var sw = Stopwatch.StartNew();
        do {
            try {
                var r = root == 0 ? AutomationElement.RootElement : AutomationElement.FromHandle((IntPtr)root);
                foreach (AutomationElement e in r.FindAll(TreeScope.Descendants, Condition.TrueCondition)) {
                    string n; try { n = e.Current.Name ?? ""; } catch { continue; }
                    if (part ? n.IndexOf(name, StringComparison.OrdinalIgnoreCase) >= 0 : n == name) {
                        var b = e.Current.BoundingRectangle; if (b.IsEmpty || b.Width < 2) continue;
                        return new[] { (int)(b.X + b.Width / 2), (int)(b.Y + b.Height / 2), (int)b.Width, (int)b.Height };
                    }
                }
            } catch { }
            Thread.Sleep(200);
        } while (sw.ElapsedMilliseconds < timeout);
        return null;
    }
    /// Names of the elements under a window, for notes when something isn't found.
    public static string Names(long root, int max) {
        var sb = new StringBuilder();
        try { var r = root == 0 ? AutomationElement.RootElement : AutomationElement.FromHandle((IntPtr)root); int k = 0; foreach (AutomationElement e in r.FindAll(TreeScope.Descendants, Condition.TrueCondition)) { string n; try { n = e.Current.Name; } catch { continue; } if (string.IsNullOrEmpty(n)) continue; sb.Append(n.Length > 50 ? n.Substring(0, 50) : n).Append(" | "); if (++k >= max) break; } } catch (Exception x) { sb.Append("error " + x.Message); }
        return sb.ToString();
    }
}

/// Windows' desktop duplication (DXGI): every new picture of the screen, with the moment it was presented, copied to memory the PC
/// can read (a few lines of it compared, as the GDI way does) on a thread of its own. Start() answers false where Windows has none.
public static class Dup {
    [DllImport("d3d11")] static extern int D3D11CreateDevice(IntPtr adapter, int type, IntPtr soft, uint flags, IntPtr levels, uint n, uint sdk, out IntPtr dev, out int level, out IntPtr ctx);
    delegate int QIf(IntPtr s, ref Guid g, out IntPtr o);
    delegate int GetF(IntPtr s, out IntPtr o);
    delegate int EnumF(IntPtr s, uint i, out IntPtr o);
    delegate int DupF(IntPtr s, IntPtr dev, out IntPtr o);
    delegate int AcqF(IntPtr s, uint ms, out FI info, out IntPtr res);
    delegate int RelF(IntPtr s);
    delegate void DescF(IntPtr s, out TD d);
    delegate int TexF(IntPtr s, ref TD d, IntPtr init, out IntPtr tex);
    delegate void CopyF(IntPtr s, IntPtr dst, IntPtr src);
    delegate int MapF(IntPtr s, IntPtr res, uint sub, int type, uint flags, out MS m);
    delegate void UnmapF(IntPtr s, IntPtr res, uint sub);
    [StructLayout(LayoutKind.Sequential)] struct FI { public long present, mouse; public uint frames; public int coalesced, prot, px, py, pvis; public uint meta, shape; }
    [StructLayout(LayoutKind.Sequential)] struct TD { public uint w, h, mips, arr, fmt, count, quality, usage, bind, cpu, misc; }
    [StructLayout(LayoutKind.Sequential)] struct MS { public IntPtr data; public uint pitch, depth; }
    static T V<T>(IntPtr o, int slot) where T : class { return Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(o), slot * IntPtr.Size), typeof(T)) as T; }
    static IntPtr dev, ctx, out1, dup, stage; static uint tw, th;
    public static bool Ok; public static string Why = "", How = "";
    public static int Step = 4;
    [DllImport("dxgi")] static extern int CreateDXGIFactory1(ref Guid g, out IntPtr f);
    /// Every graphics adapter that has a screen, in turn: the Direct3D device is made on that adapter (duplication needs the one that
    /// owns the screen; in Windows Sandbox that isn't the first, rendering one).
    public static bool Start() {
        try {
            try { SetProcessDpiAwarenessContext((IntPtr)(-4) /* per screen, v2: duplication wants it */); } catch { }
            var gF = new Guid("770aae78-f26f-4dba-a829-253c83d1b387"); IntPtr fac; int hr = CreateDXGIFactory1(ref gF, out fac);
            if (hr != 0) { Why = "no DXGI factory (0x" + hr.ToString("X8") + ")"; return false; }
            var g1 = new Guid("00cddea8-939b-4b83-a340-a685226666cc"); bool opened = false;
            for (uint a = 0; a < 8 && !opened; a++) {
                IntPtr ad; if (V<EnumF>(fac, 7)(fac, a, out ad) != 0) break;
                IntPtr o; hr = V<EnumF>(ad, 7)(ad, 0, out o); if (hr != 0) { Why += "adapter " + a + ": no screen; "; continue; }
                int lvl; hr = D3D11CreateDevice(ad, 0 /* unknown: this adapter */, IntPtr.Zero, 0, IntPtr.Zero, 0, 7, out dev, out lvl, out ctx);
                if (hr != 0) { Why += "adapter " + a + ": no Direct3D device (0x" + hr.ToString("X8") + "); "; continue; }
                hr = V<QIf>(o, 0)(o, ref g1, out out1); if (hr != 0) { Why += "adapter " + a + ": no IDXGIOutput1; "; continue; }
                if (Open()) opened = true; else Why += "adapter " + a + ": " + lastWhy + "; ";
            }
            if (!opened) { var dupWhy = Why; Why = ""; if (StartWgc()) { How = "Windows.Graphics.Capture (desktop duplication: " + dupWhy.Trim() + ")"; return true; } Why = dupWhy + " Windows.Graphics.Capture: " + Why; return false; }
            How = "desktop duplication";
            run = true; thread = new Thread(Loop) { IsBackground = true, Priority = ThreadPriority.AboveNormal }; thread.Start();
            var sw = Stopwatch.StartNew(); while (sw.ElapsedMilliseconds < 3000 && !seen) Thread.Sleep(20); /* the first picture (the whole screen) */
            if (!seen) { run = false; Why = "no picture came"; return false; }
            Ok = true; return true;
        } catch (Exception x) { Why = x.Message; return false; }
    }
    /// Stops watching (before the memory and processor readings, so the eye's own work isn't counted in the way).
    public static void Stop() {
        run = false; Ok = false;
        try { if (session != null) session.Dispose(); if (pool != null) pool.Dispose(); } catch { }
        session = null; pool = null;
    }
    static string lastWhy = "";
    delegate int Dup1F(IntPtr s, IntPtr dev, uint flags, uint n, int[] formats, out IntPtr o);
    [DllImport("user32")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
    /// The plain way first; then IDXGIOutput5's, which some screens (remote ones) need, with the picture format named.
    static bool Open() {
        int hr = V<DupF>(out1, 22)(out1, dev, out dup); if (hr == 0) return true;
        lastWhy = "Windows refused duplication (0x" + hr.ToString("X8") + ")";
        var g5 = new Guid("80a07424-ab52-42eb-833c-0c42fd282d98"); IntPtr o5;
        if (V<QIf>(out1, 0)(out1, ref g5, out o5) != 0) return false;
        hr = V<Dup1F>(o5, 26)(o5, dev, 0, 2, new[] { 87 /* B8G8R8A8 */, 28 /* R8G8B8A8 */ }, out dup); if (hr == 0) return true;
        lastWhy += ", and the newer way too (0x" + hr.ToString("X8") + ")"; return false;
    }

    class Ev { public long t; public int dBase, dPrev, dReg; }
    static readonly List<Ev> evs = new List<Ev>(); static readonly object gate = new object();
    static volatile bool run, seen; static Thread thread; static long t0; /* 0: no press yet, every picture is "before" */
    static int[] baseP, prevP, curP; static int rows, width;
    public static int Frames, Missed; public static double CostMs;
    static void Loop() {
        while (run) {
            FI fi; IntPtr res; int hr;
            try { hr = V<AcqF>(dup, 8)(dup, 50, out fi, out res); } catch { Thread.Sleep(20); continue; }
            if (hr == unchecked((int)0x887A0027)) continue; /* nothing new within 50 ms */
            if (hr != 0) { /* lost (a mode change, the lock screen): open it again */ try { Marshal.Release(dup); } catch { } Thread.Sleep(100); try { Open(); } catch { } continue; }
            try {
                if (fi.present != 0 && res != IntPtr.Zero) OnFrame(fi.present, (int)fi.frames, res);
            } catch { }
            finally { if (res != IntPtr.Zero) Marshal.Release(res); try { V<RelF>(dup, 14)(dup); } catch { } }
        }
    }
    /// One new picture, presented at this moment (Stopwatch ticks): before the press it becomes the picture to compare with; after it,
    /// how much differs from that and from the picture before is kept.
    static readonly object frameGate = new object();
    static void OnFrame(long present, int accumulated, IntPtr res) {
        lock (frameGate) {
            long at = t0; var rg = reg; bool full = at != 0 && present >= at && Kept.Count < Keep && Ms(present - at) < 1500; /* a frame strip (Strip): whole pictures too */
            var sw = Stopwatch.StartNew(); Read(res, full ? present - at : -1); CostMs += sw.Elapsed.TotalMilliseconds; Frames++; if (accumulated > 1) Missed += accumulated - 1;
            seen = true;
            if (at == 0 || present < at) { var x = baseP; baseP = curP; curP = x; Array.Copy(baseP, prevP, baseP.Length); }
            else { var e = new Ev { t = present, dBase = Diff(baseP, curP), dPrev = Diff(prevP, curP), dReg = rg == null ? 0 : DiffIn(baseP, curP, rg) }; lock (gate) evs.Add(e); var x = prevP; prevP = curP; curP = x; }
        }
    }
    /// A frame strip: while Keep > 0, the first Keep whole pictures after the press (and how long after it each came) are kept here, for
    /// bench-run.ps1 to save. Trace: every picture after the last press, as ms:changed-from-before:changed-from-the-last (sampled pixels).
    public static int Keep; public static readonly List<KeyValuePair<double, int[]>> Kept = new List<KeyValuePair<double, int[]>>();
    public static int FullW { get { return (int)tw; } } public static int FullH { get { return (int)th; } }
    public static string Trace = "";
    static void Read(IntPtr res, long keepAt) {
        var gTex = new Guid("6f15aaf2-d208-4e89-9ab4-489535d34f9c"); IntPtr tex; V<QIf>(res, 0)(res, ref gTex, out tex);
        try {
            if (stage == IntPtr.Zero) {
                TD d; V<DescF>(tex, 10)(tex, out d); tw = d.w; th = d.h;
                var s = new TD { w = d.w, h = d.h, mips = 1, arr = 1, fmt = d.fmt, count = 1, quality = 0, usage = 3 /* staging */, bind = 0, cpu = 0x20000 /* read */, misc = 0 };
                int hr = V<TexF>(dev, 5)(dev, ref s, IntPtr.Zero, out stage); if (hr != 0) throw new Exception("no staging texture 0x" + hr.ToString("X8"));
                width = (int)tw; rows = ((int)th + Step - 1) / Step; baseP = new int[width * rows]; prevP = new int[width * rows]; curP = new int[width * rows];
            }
            V<CopyF>(ctx, 47)(ctx, stage, tex);
            MS m; int h2 = V<MapF>(ctx, 14)(ctx, stage, 0, 1 /* read */, 0, out m); if (h2 != 0) return;
            try { for (int r = 0; r < rows; r++) Marshal.Copy(m.data + r * Step * (int)m.pitch, curP, r * width, width);
                if (keepAt >= 0) { var f = new int[width * th]; for (int r = 0; r < th; r++) Marshal.Copy(m.data + r * (int)m.pitch, f, r * width, width); Kept.Add(new KeyValuePair<double, int[]>(Math.Round(Ms(keepAt), 1), f)); } }
            finally { V<UnmapF>(ctx, 15)(ctx, stage, 0); }
        } finally { Marshal.Release(tex); }
    }
    static int Diff(int[] a, int[] b) {
        int n = 0;
        for (int i = 0; i < a.Length; i++) { int x = a[i], y = b[i]; if (x == y) continue; int d = Math.Abs(((x >> 16) & 255) - ((y >> 16) & 255)) + Math.Abs(((x >> 8) & 255) - ((y >> 8) & 255)) + Math.Abs((x & 255) - (y & 255)); if (d > 48) n++; }
        return n;
    }
    static double Ms(long ticks) { return ticks * 1000.0 / Stopwatch.Frequency; }
    /// Only inside a box of the screen (x0, y0, x1, y1 in screen pixels; every Step-th line as everywhere), counting faint changes too: a quick
    /// Alt+Tab's check (dark glass over a dark app changes a pixel by little, and nothing else moves there).
    static int[] reg;
    static int DiffIn(int[] a, int[] b, int[] r) {
        int n = 0, r0 = Math.Max(0, r[1] / Step), r1 = Math.Min(rows - 1, r[3] / Step), c0 = Math.Max(0, r[0]), c1 = Math.Min(width - 1, r[2]);
        for (int y = r0; y <= r1; y++) for (int i = y * width + c0, e = y * width + c1; i <= e; i++) { int x = a[i], z = b[i]; if (x == z) continue; int d = Math.Abs(((x >> 16) & 255) - ((z >> 16) & 255)) + Math.Abs(((x >> 8) & 255) - ((z >> 8) & 255)) + Math.Abs((x & 255) - (z & 255)); if (d > 9) n++; } /* any real change: the screen stands still here, and a dark glass over a dark app differs only a little */
        return n;
    }
    [DllImport("winmm")] static extern uint timeBeginPeriod(uint p);
    [DllImport("winmm")] static extern uint timeEndPeriod(uint p);
    /// A quick Alt+Tab as a person taps it, timed to the millisecond: Alt down, 30 ms, Tab down (the clock starts) and up 12 ms later, Alt
    /// let go hold ms after the Tab went down. Then the screen is watched for watch ms, but only inside the box where a switcher shows
    /// and nothing else changes (the windows it switches between stand elsewhere). Answers [most pixels changed in the box in any one
    /// picture, ms after the Tab when the box first changed (-1: never), ms after the Tab Alt really went up, pictures seen].
    public static double[] Tap(int hold, int x0, int y0, int x1, int y1, int watch) { return Tap(hold, x0, y0, x1, y1, watch, null); }
    /// mid: called once while Alt is still held, 60% of the way (a held press: what the switcher says it is doing then).
    public static double[] Tap(int hold, int x0, int y0, int x1, int y1, int watch, Action mid) {
        lock (gate) evs.Clear(); t0 = 0; reg = new[] { x0, y0, x1, y1 };
        timeBeginPeriod(1);
        try {
            Thread.Sleep(30); B.Down(0x12); Thread.Sleep(30);
            long at = Stopwatch.GetTimestamp(); t0 = at; B.Down(0x09); Thread.Sleep(12); B.Up(0x09);
            if (mid != null) { while (Ms(Stopwatch.GetTimestamp() - at) < hold * 0.6) Thread.Sleep(1); try { mid(); } catch { } }
            while (Ms(Stopwatch.GetTimestamp() - at) < hold - 1.5) Thread.Sleep(1);
            while (Ms(Stopwatch.GetTimestamp() - at) < hold) Thread.SpinWait(200);
            var up = Ms(Stopwatch.GetTimestamp() - at); B.Up(0x12);
            Thread.Sleep(watch);
            int most = 0, n = 0; double first = -1;
            lock (gate) foreach (var e in evs) { if (e.t < at) continue; n++; if (e.dReg > most) most = e.dReg; if (first < 0 && e.dReg >= B.MinPx) first = Ms(e.t - at); }
            return new double[] { most, Math.Round(first, 1), Math.Round(up, 1), n };
        } finally { t0 = 0; reg = null; timeEndPeriod(1); }
    }
    /// first and settled (ms after t0) from what came: settled is the last change before quiet ms of nothing
    static double[] Read2(long at, int quiet, out int n) {
        double first = -1, settled = -1; n = 0;
        lock (gate) foreach (var e in evs) {
            if (e.t < at) continue; var t = Ms(e.t - at);
            if (first < 0) { if (e.dBase >= B.MinPx) { first = t; settled = t; n = 1; } continue; }
            if (e.dPrev < B.MinPx) continue;
            if (t - settled >= quiet) break;
            settled = t; n++;
        }
        return new[] { first, settled };
    }
    public static double[] Timed(Action<Action> fire, int timeout, int quiet) {
        lock (gate) evs.Clear(); t0 = 0; long at = 0;
        Thread.Sleep(30); /* pictures already on their way count as "before" */
        int f0 = Frames; double c0 = CostMs;
        fire(() => { at = Stopwatch.GetTimestamp(); t0 = at; });
        int n; double[] r;
        while (true) {
            Thread.Sleep(10); var now = Ms(Stopwatch.GetTimestamp() - at);
            r = Read2(at, quiet, out n);
            if (now > timeout) break;
            if (r[0] >= 0 && now - r[1] >= quiet + 40) break;
        }
        int fr = Frames - f0; var cost = fr > 0 ? (CostMs - c0) / fr : 0;
        /* "drawn": when the screen first got to 90% of how different it ends up (at settled) from before the press; late small changes
           (an icon loading, a clock) move "settled" a lot but this hardly at all */
        double endPx = 0, drawn = -1;
        lock (gate) {
            var tr = new StringBuilder(); foreach (var e in evs) { if (e.t < at) continue; var t = Ms(e.t - at); if (t > 2000) break; tr.Append(Math.Round(t)).Append(':').Append(e.dBase).Append(':').Append(e.dPrev).Append(' '); } Trace = tr.ToString().Trim();
            foreach (var e in evs) { if (e.t < at) continue; if (Ms(e.t - at) <= r[1] + 0.05) endPx = e.dBase; }
            if (r[0] >= 0) foreach (var e in evs) { if (e.t < at) continue; var t = Ms(e.t - at); if (t >= r[0] - 0.05 && e.dBase >= 0.9 * endPx) { drawn = t; break; } }
        }
        t0 = 0;
        return new double[] { Math.Round(r[0], 1), Math.Round(r[1], 1), n, Math.Round(cost, 2), endPx, Math.Round(drawn, 1) };
    }
    public static bool Quiet(int quiet, int max) {
        lock (gate) evs.Clear(); long at = Stopwatch.GetTimestamp(); t0 = at; /* changes from now on */
        try {
            while (Ms(Stopwatch.GetTimestamp() - at) < max) {
                Thread.Sleep(15); double last = 0; lock (gate) foreach (var e in evs) if (e.dPrev >= B.MinPx) last = Ms(e.t - at);
                if (Ms(Stopwatch.GetTimestamp() - at) - last >= quiet) return true;
            }
            return false;
        } finally { t0 = 0; }
    }

    // ---- Windows.Graphics.Capture, where duplication isn't there (Windows Sandbox's screen is a remote one): the same pictures with the
    //      moment each was drawn (SystemRelativeTime, on the same clock), handed over only when something changed.
    [ComImport, Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IItemInterop { IntPtr CreateForWindow(IntPtr w, ref Guid iid); IntPtr CreateForMonitor(IntPtr m, ref Guid iid); }
    [ComImport, Guid("A9B3D012-3DF2-4EE3-B8D1-8695F457D3C1"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDxgiAccess { IntPtr GetInterface(ref Guid iid); }
    [DllImport("d3d11")] static extern int CreateDirect3D11DeviceFromDXGIDevice(IntPtr dxgi, out IntPtr dev);
    [StructLayout(LayoutKind.Sequential)] struct PT { public int x, y; }
    [DllImport("user32")] static extern IntPtr MonitorFromPoint(PT p, uint flags);
    static Direct3D11CaptureFramePool pool; static GraphicsCaptureSession session; /* kept: the capture lasts as long as they do */
    static bool StartWgc() {
        try {
            if (!GraphicsCaptureSession.IsSupported()) { Why = "not supported here"; return false; }
            int lvl; int hr = D3D11CreateDevice(IntPtr.Zero, 1 /* hardware */, IntPtr.Zero, 0x20 /* BGRA */, IntPtr.Zero, 0, 7, out dev, out lvl, out ctx);
            if (hr != 0) { Why = "no Direct3D device (0x" + hr.ToString("X8") + ")"; return false; }
            var gDev = new Guid("54ec77fa-1377-44e6-8c32-88fd5f44c84c"); IntPtr dx; V<QIf>(dev, 0)(dev, ref gDev, out dx);
            IntPtr insp; hr = CreateDirect3D11DeviceFromDXGIDevice(dx, out insp); if (hr != 0) { Why = "no WinRT device (0x" + hr.ToString("X8") + ")"; return false; }
            var d3d = Marshal.GetObjectForIUnknown(insp) as IDirect3DDevice; Marshal.Release(insp);
            var interop = (IItemInterop)WindowsRuntimeMarshal.GetActivationFactory(typeof(GraphicsCaptureItem));
            var gi = new Guid("79C3F95B-31F7-4EC2-A464-632EF5D30760"); var ip = interop.CreateForMonitor(MonitorFromPoint(new PT(), 1 /* primary */), ref gi);
            var item = Marshal.GetObjectForIUnknown(ip) as GraphicsCaptureItem; Marshal.Release(ip);
            pool = Direct3D11CaptureFramePool.CreateFreeThreaded(d3d, DirectXPixelFormat.B8G8R8A8UIntNormalized, 2, item.Size);
            pool.FrameArrived += (s, a) => {
                try {
                    using (var f = s.TryGetNextFrame()) {
                        if (f == null) return;
                        long t = (long)(f.SystemRelativeTime.Ticks * (double)Stopwatch.Frequency / 1e7);
                        var g = new Guid("6f15aaf2-d208-4e89-9ab4-489535d34f9c"); IntPtr tex = ((IDxgiAccess)(object)f.Surface).GetInterface(ref g);
                        try { OnFrame(t, 1, tex); } finally { Marshal.Release(tex); }
                    }
                } catch { }
            };
            session = pool.CreateCaptureSession(item);
            try { session.IsCursorCaptureEnabled = false; } catch { }
            try { session.IsBorderRequired = false; } catch { }
            session.StartCapture();
            var sw = Stopwatch.StartNew(); while (sw.ElapsedMilliseconds < 3000 && !seen) Thread.Sleep(20);
            if (!seen) { Why = "no picture came"; return false; }
            Ok = true; return true;
        } catch (Exception x) { Why = x.GetType().Name + ": " + x.Message; return false; }
    }
}