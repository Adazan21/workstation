// Stands in for Workstation.exe inside the Sandbox: holds the same "running" marker and covers the screen, nothing else.
using System; using System.Drawing; using System.IO; using System.Threading; using System.Windows.Forms;
static class DeskStandIn {
    [STAThread] static void Main(string[] a) {
        bool first; using (var m = new Mutex(true, "Local\\ClaudeWorkstation", out first)) {
            if (!first) return;
            try { File.AppendAllText(@"C:\ws\results\desk-starts.txt", System.Diagnostics.Process.GetCurrentProcess().Id + " " + string.Join(" ", a) + "\r\n"); } catch { }
            var f = new Form { FormBorderStyle = FormBorderStyle.None, ShowInTaskbar = false, BackColor = Color.FromArgb(8, 10, 16), Bounds = Screen.PrimaryScreen.Bounds, Text = "Workstation stand-in" };
            f.Controls.Add(new Label { Text = "Workstation stand-in: the shell core is the desktop", ForeColor = Color.White, AutoSize = true, Location = new Point(40, 40), Font = new Font("Segoe UI", 16) });
            Application.Run(f);
        }
    }
}
