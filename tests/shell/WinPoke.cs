// A stand-in app window for tests/shell-core-test.mjs: a normal window, a tool window and an owned window, all off-screen and
// shown without taking the keyboard, so a test never gets in the way of whoever is using the PC. Only the first belongs on a taskbar.
//   WinPoke <name>             those three
//   WinPoke <name> fill        windows for "open apps full screen" (src/shell/Fill.cs), off-screen: a normal one (-WIN), a fixed-size one
//                              (-FIXED), a dialog (-DLG), one that puts its own saved size back a moment after it opens (-RESIZE), one
//                              the user starts dragging as it opens (-MOVED), one that asks to keep its size (-KEEP) and an always-on-top
//                              one (-TOP), after a line on its input ("go"). Maximising is only said ("maximize <title>"), never done, so nothing comes onto the screen.
//   WinPoke <name> fill-real   the normal and the fixed-size one, on the screen, really maximised (Windows Sandbox only)
using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;

static class WinPoke {
    [DllImport("user32")] static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool SetProp(IntPtr h, string name, IntPtr v);
    [DllImport("user32")] static extern void NotifyWinEvent(uint ev, IntPtr h, int obj, int child);
    static bool swallow;
    class W : NativeWindow {
        readonly string name;
        public W(string title, int style, int ex, IntPtr owner, int x = -3000, int y = -3000, int w = 300, int h = 120) { name = title; CreateHandle(new CreateParams { Caption = title, Style = style, ExStyle = ex, X = x, Y = y, Width = w, Height = h, Parent = owner }); }
        public W Show() { ShowWindow(Handle, 4 /* SW_SHOWNOACTIVATE */); return this; }
        protected override void WndProc(ref Message m) {
            if (m.Msg == 0x10) { Console.WriteLine("closed " + name); Console.Out.Flush(); DestroyHandle(); if (name.EndsWith("WIN")) Application.Exit(); return; }
            if (m.Msg == 0x112 && ((int)m.WParam & 0xFFF0) == 0xF020) { Console.WriteLine("minimize " + name); Console.Out.Flush(); }
            if (m.Msg == 0x112 && ((int)m.WParam & 0xFFF0) == 0xF030) { Console.WriteLine("maximize " + name); Console.Out.Flush(); if (swallow) return; }
            base.WndProc(ref m);
        }
    }
    const int NORMAL = unchecked((int)0x00CF0000) /* WS_OVERLAPPEDWINDOW */, FIXED = unchecked((int)(0x00C00000 | 0x00080000 | 0x00020000)) /* title bar, system menu, minimise: no sizing border or maximise box */;
    [STAThread] static void Main(string[] a) {
        var t = a.Length > 0 ? a[0] : "WS-SHELL-TEST"; var mode = a.Length > 1 ? a[1] : "";
        if (mode == "fill") {
            swallow = true; Console.ReadLine(); /* "go": once the check has named this program to the core */
            var list = new System.Collections.Generic.List<W>();
            foreach (var spec in new[] { "WIN", "FIXED", "DLG", "RESIZE", "MOVED", "KEEP", "TOP" }) {
                var w = new W(t + "-" + spec, spec == "FIXED" ? FIXED : NORMAL, spec == "DLG" ? 0x1 /* WS_EX_DLGMODALFRAME */ : spec == "TOP" ? 0x8 /* WS_EX_TOPMOST */ : 0, IntPtr.Zero);
                if (spec == "KEEP") SetProp(w.Handle, "Workstation.KeepSize", (IntPtr)1);
                list.Add(w.Show());
                if (spec == "MOVED") { var tm = new Timer { Interval = 60 }; tm.Tick += (s, e) => { tm.Stop(); NotifyWinEvent(0x000A /* EVENT_SYSTEM_MOVESIZESTART */, w.Handle, 0, 0); }; tm.Start(); } /* as if dragged by its title bar a moment after it opened */
                if (spec == "RESIZE") { var n = 0; var tm = new Timer { Interval = 110 }; tm.Tick += (s, e) => { n++; SetWindowPos(w.Handle, IntPtr.Zero, -3000, -3000, 400 + n * 60, 200 + n * 40, 0x14); if (n == 3) tm.Stop(); }; tm.Start(); } /* its saved size, put back in steps */
            }
            Console.WriteLine("fill " + string.Join(" ", list.ConvertAll(w => w.Handle.ToInt64().ToString()))); Console.Out.Flush();
            Application.Run(); return;
        }
        if (mode == "fill-real") {
            var w = new W(t + "-WIN", NORMAL, 0, IntPtr.Zero, 200, 150, 800, 500).Show(); var f = new W(t + "-FIXED", FIXED, 0, IntPtr.Zero, 260, 220, 420, 260).Show();
            Console.WriteLine("fill " + w.Handle.ToInt64() + " " + f.Handle.ToInt64()); Console.Out.Flush();
            Application.Run(); return;
        }
        var main = new W(t + "-WIN", NORMAL, 0, IntPtr.Zero).Show();
        var tool = new W(t + "-TOOL", NORMAL, 0x80 /* WS_EX_TOOLWINDOW */, IntPtr.Zero).Show();
        var owned = new W(t + "-OWNED", NORMAL, 0, main.Handle).Show();
        Console.WriteLine("hwnd " + main.Handle.ToInt64() + " " + tool.Handle.ToInt64() + " " + owned.Handle.ToInt64()); Console.Out.Flush();
        Application.Run();
    }
}
