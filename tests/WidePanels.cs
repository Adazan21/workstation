// The desktop window's own layout (Desk.Lay, Desk.Widen), never shown: tests/wide-test.mjs builds and runs it. Prints pass/FAIL lines.
using System; using System.Drawing; using System.Reflection; using System.Windows.Forms;
static class WidePanels {
    const BindingFlags All = BindingFlags.Instance | BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public | BindingFlags.FlattenHierarchy;
    static int bad; static void Check(string n, bool v, string x = "") { if (!v) bad++; Console.WriteLine((v ? "pass  " : "FAIL  ") + n + (v ? "" : "  " + x)); }
    static FieldInfo F(Type t, string n) { for (; t != null; t = t.BaseType) { var f = t.GetField(n, All | BindingFlags.DeclaredOnly); if (f != null) return f; } throw new Exception("no field " + n); }
    static void Set(object o, string n, object v) { F(o.GetType(), n).SetValue(o, v); } static object Get(object o, string n) { return F(o.GetType(), n).GetValue(o); }
    static void Up(GlassPane p, bool on) { Set(p, "on", on); Set(p, "shown", on); ((Panel)Get(p, "box")).Visible = on; }
    static Rectangle Area(GlassPane p) { return (Rectangle)Get(p, "area"); }
    [STAThread] static int Main() {
        var desk = (Desk)Activator.CreateInstance(typeof(Desk), All, null, new object[] { false, 0, null }, null); desk.Bounds = new Rectangle(-9000, -9000, 4096, 2052); var h = desk.Handle; int dpi = desk.DeviceDpi; double k = dpi / 96.0; int W = desk.ClientRectangle.Width;
        Console.WriteLine("dpi " + dpi + ", client " + W); string last = null; Action<string> say = s => last = s; Action lay = () => typeof(Desk).GetMethod("Lay", All).Invoke(desk, null);
        Action<string, int, bool> widen = (id, w, live) => typeof(Desk).GetMethod("Widen", All).Invoke(desk, new object[] { id, w, live }); Func<double, int> px = v => (int)Math.Round(v * k);
        Set(desk, "browserFrame", true);
        widen("browser", 500, false); Check("a width sent before a panel exists opens nothing", Get(desk, "browser") == null); widen("browser", 0, false);
        widen("discord", 500, false); Check("the old web Discord's panel is gone: its width changes nothing", !DockHost.Live && typeof(Desk).GetField("discord", All) == null && typeof(Desk).GetField("wideDiscord", All) == null);
        Browser b = null;
        try { b = new Browser(desk, say, s => { }, lay, () => { }, s => { }, System.IO.Path.Combine(System.IO.Path.GetTempPath(), "ws-wide-" + Guid.NewGuid().ToString("N")), true); } catch (Exception x) { Check("the browser is made", false, x.Message); }
        if (b != null) {
            Set(desk, "browser", b); Up(b, true); lay();
            Check("the browser's usual width is as before", Area(b).Width == Math.Min(W - 360, Math.Max(560, W * 48 / 100)) && Area(b).Right == W, Area(b).ToString());
            Check("the page is told it can resize", last.Contains("\"resize\":true") && last.Contains("\"ms\":300"), last);
            widen("browser", 700, true); Check("dragging: 700 wide", Area(b).Width == px(700) && Area(b).Right == W, Area(b).ToString()); Check("dragging: no glide", last.Contains("\"ms\":0"), last);
            var box = (Panel)Get(b, "box"); Check("dragging: the browser is in its new place at once", box.Bounds == (Rectangle)typeof(GlassPane).GetProperty("Hole", All).GetValue(b, null), box.Bounds.ToString());
            widen("browser", 700, false); Check("let go: glides are back", last.Contains("\"ms\":300") && !DockHost.Live, last);
            widen("browser", 10, false); Check("never narrower than the least", Area(b).Width == px(DockHost.Least), Area(b).ToString());
            widen("browser", 8000, false); Check("the desktop keeps its part", Area(b).Width == Math.Max(W / 2, W - px(DockHost.Spare)), Area(b).ToString());
            b.Room(340); widen("browser", 500, false); Check("Tiffany's column adds to the width", Area(b).Width == px(500) + px(340) + px(10), Area(b).ToString()); b.Room(0); Check("and goes again", Area(b).Width == px(500), Area(b).ToString());
            b.Mode("full"); Check("filled: the whole width", Area(b).Width == W, Area(b).ToString()); b.Mode("side"); Check("back beside: the width you chose", Area(b).Width == px(500), Area(b).ToString());
            widen("browser", 0, false); Check("double-click: the usual width again", Area(b).Width == Math.Min(W - 360, Math.Max(560, W * 48 / 100)), Area(b).ToString());
        }
        widen("nonsense", 500, true); Check("an unknown panel changes nothing", !DockHost.Live);
        Check("a docked app is not squeezed below what it needs", DockHost.Wide(400, 0, 0, 4096, 216, 2400) == 2400); Check("its usual width is as before", DockHost.Wide(0, 1000, 50, 4096, 216) == 1050);
        return bad;
    }
}