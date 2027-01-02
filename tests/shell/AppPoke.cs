// A harmless stand-in app for tests/shell-apps-test.mjs: started by the shell core the way a real app would be (from a
// shortcut, by path, from the Run box), it only writes "<its process id> <what it was given>" to poke.log beside itself.
// Its one window is never shown, so nothing appears on screen or takes the keyboard. It closes when asked, or after 30 seconds.
using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

static class AppPoke {
    class W : NativeWindow {
        public W() { CreateHandle(new CreateParams { Caption = "WS-APPS-POKE", X = -3000, Y = -3000, Width = 10, Height = 10, ExStyle = 0x08000080 /* no-activate tool window */ }); }
        protected override void WndProc(ref Message m) { if (m.Msg == 0x10) { DestroyHandle(); Application.Exit(); return; } base.WndProc(ref m); }
    }
    [STAThread] static void Main(string[] a) {
        var log = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "poke.log");
        File.AppendAllText(log, Process.GetCurrentProcess().Id + " " + string.Join(" ", a) + "\r\n");
        var w = new W(); var t = new Timer { Interval = 30000 }; t.Tick += (s, e) => Application.Exit(); t.Start();
        Application.Run(); /* a message loop, so Windows' "starting" cursor goes away at once */
    }
}
