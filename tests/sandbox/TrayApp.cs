// A normal app with a real tray icon (WinForms NotifyIcon calls Windows' Shell_NotifyIcon), to prove our tray gets what Windows sends.
using System; using System.Drawing; using System.IO; using System.Windows.Forms;
static class TrayApp {
    const string Out = @"C:\ws\results\";
    [STAThread] static void Main() {
        var icon = new NotifyIcon { Icon = SystemIcons.Information, Text = "WS Real Tray", Visible = true };
        icon.MouseClick += (s, e) => File.AppendAllText(Out + "tray-clicks.txt", "click " + e.Button + "\r\n");
        var t = new Timer { Interval = 300 }; int n = 0;
        t.Tick += (s, e) => {
            if (++n == 4) icon.ShowBalloonTip(3000, "WS balloon", "Hello from a real tray app", ToolTipIcon.Info);
            if (File.Exists(Out + "tray-exit")) { t.Stop(); icon.Visible = false; icon.Dispose(); Application.Exit(); }
        };
        t.Start(); Application.Run();
    }
}
