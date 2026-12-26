// A small window for hands-test.mjs to practise on.
using System; using System.Windows.Forms;
static class HandsWindow {
    [STAThread] static void Main() {
        var f = new Form { Text = "Hands test window", Width = 620, Height = 420, StartPosition = FormStartPosition.CenterScreen }; Func<Control, string, string, int, Control> add = (c, text, name, y) => { c.Text = text; c.AccessibleName = name; c.Left = 20; c.Top = y; c.Width = 300; f.Controls.Add(c); return c; };
        add(new TextBox(), "old", "Search box", 20); var m = add(new TextBox(), "", "Message", 60); add(new TextBox { UseSystemPasswordChar = true }, "", "Password", 100); var l = add(new Label(), "nothing yet", "nothing yet", 260);
        add(new Button(), "Show weather", "Show weather", 140).Click += (s, a) => l.Text = l.AccessibleName = "sunny and 21"; add(new Button(), "Send message", "Send message", 180).Click += (s, a) => l.Text = l.AccessibleName = "sent " + m.Text;
        var t = new Timer { Interval = 60000 }; t.Tick += (s, a) => f.Close(); t.Start(); Application.Run(f);
    }
}
