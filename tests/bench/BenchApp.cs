// A plain stand-in app for the benchmark (tests/bench): one ordinary window, filled with one strong colour so a change on the screen is
// easy to see, shown where it is told and given the keyboard as any app's window is. Closing it ends it.
//   BenchApp <title> <x> <y> <w> <h> [rrggbb] [max]
// max: maximised, as an app someone works in (behind everything the benchmark opens: a still screen, and Workstation's 3D scene rests
// behind a window that covers it, as it does on a real desktop).
using System; using System.Drawing; using System.Windows.Forms;
static class BenchApp {
    [STAThread] static void Main(string[] a) {
        var title = a.Length > 0 ? a[0] : "WS-BENCH";
        int x = a.Length > 4 ? int.Parse(a[1]) : 200, y = a.Length > 4 ? int.Parse(a[2]) : 150, w = a.Length > 4 ? int.Parse(a[3]) : 800, h = a.Length > 4 ? int.Parse(a[4]) : 500;
        var c = a.Length > 5 ? ColorTranslator.FromHtml("#" + a[5]) : Color.FromArgb(220, 60, 40);
        var f = new Form { Text = title, StartPosition = FormStartPosition.Manual, Bounds = new Rectangle(x, y, w, h), BackColor = c, ShowInTaskbar = true };
        if (a.Length > 6 && a[6] == "max") f.WindowState = FormWindowState.Maximized;
        f.Controls.Add(new Label { Text = title, Font = new Font("Segoe UI", 28, FontStyle.Bold), ForeColor = Color.White, AutoSize = true, Location = new Point(24, 24) });
        Application.Run(f);
    }
}
