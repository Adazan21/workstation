// A stand-in app to type into, for the Sandbox checks of the clipboard history, the emoji picker and voice typing (checks\inputs.ps1):
// a normal window with one text box. Whatever is in the box is written to the file named on the command line each time it changes, so a
// check can read what arrived. Windows Sandbox only.
//   TypeTarget <title> <file>
using System;
using System.IO;
using System.Text;
using System.Windows.Forms;

static class TypeTarget {
    [STAThread] static void Main(string[] a) {
        var title = a.Length > 0 ? a[0] : "WS-TYPE"; var file = a.Length > 1 ? a[1] : null;
        var f = new Form { Text = title, Width = 520, Height = 260, StartPosition = FormStartPosition.Manual, Left = 160, Top = 140 };
        var box = new TextBox { Multiline = true, Dock = DockStyle.Fill, Font = new System.Drawing.Font("Segoe UI", 14) };
        box.TextChanged += (s, e) => { if (file != null) try { File.WriteAllText(file, box.Text, new UTF8Encoding(false)); } catch { } };
        f.Controls.Add(box); f.Shown += (s, e) => box.Focus();
        Application.Run(f);
    }
}
