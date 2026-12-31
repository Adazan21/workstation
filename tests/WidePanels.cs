// The desktop window's own layout (Desk.Lay, Desk.Widen), never shown: tests/wide-test.mjs builds and runs it. Prints pass/FAIL lines.
using System; using System.Drawing; using System.Reflection; using System.Runtime.Serialization; using System.Windows.Forms;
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
        Set(desk, "discordFrame", true); Set(desk, "browserFrame", true);
        widen("discord", 500, false); Check("a width sent before a panel exists opens nothing", Get(desk, "discord") == null && Get(desk, "browser") == null); widen("discord", 0, false);
        var d = new Discord(desk, say, s => { }, lay, true); Set(desk, "discord", d); Up(d, true); lay();
        Check("Discord's usual width", Area(d).Width == Math.Min(W * 6 / 10, Math.Max(480 * dpi / 96, Math.Min(1040 * dpi / 96, W * 2 / 5))), Area(d).ToString());
        Check("the page is told it can resize", last.Contains("\"resize\":true") && last.Contains("\"ms\":300"), last);
        widen("discord", 700, true); Check("dragging: 700 wide", Area(d).Width == px(700) && Area(d).Right == W, Area(d).ToString()); Check("dragging: no glide", last.Contains("\"ms\":0"), last);
        var box = (Panel)Get(d, "box"); Check("dragging: the browser is in its new place at once", box.Bounds == (Rectangle)typeof(GlassPane).GetProperty("Hole", All).GetValue(d, null), box.Bounds.ToString());
        widen("discord", 700, false); Check("let go: glides are back", last.Contains("\"ms\":300") && !DockHost.Live, last);
        widen("discord", 10, false); Check("never narrower than the least", Area(d).Width == px(DockHost.Least), Area(d).ToString());
        widen("discord", 8000, false); Check("the desktop keeps its part", Area(d).Width == Math.Max(W / 2, W - px(DockHost.Spare)), Area(d).ToString());
        d.Room(340); int withCol = Area(d).Width; widen("discord", 500, false); Check("Tiffany's column adds to the width", Area(d).Width == px(500) + px(340) + px(10), Area(d).ToString()); d.Room(0); Check("and goes again", Area(d).Width == px(500), Area(d).ToString());
        d.Mode("full"); Check("filled: the whole width", Area(d).Width == W, Area(d).ToString()); d.Mode("side"); Check("back beside: the width you chose", Area(d).Width == px(500), Area(d).ToString());
        var b = (Browser)FormatterServices.GetUninitializedObject(typeof(Browser)); b = null;
        try { b = new Browser(desk, say, s => { }, lay, () => { }, s => { }, System.IO.Path.Combine(System.IO.Path.GetTempPath(), "ws-wide-" + Guid.NewGuid().ToString("N")), true); } catch (Exception x) { Check("the browser is made", false, x.Message); }
        if (b != null) {
            Set(desk, "browser", b); Up(b, true); lay(); int left = W - Area(d).Width; Check("the browser's usual width is as before", Area(b).Width == Math.Min(left - 360, Math.Max(560, left * 48 / 100)), Area(b).ToString());
            widen("browser", 420, false); Check("the browser beside Discord", Area(b).Width == Math.Min(px(420), Math.Max(left / 2, left - px(DockHost.Spare))) && Area(b).Right == Area(d).Left, Area(b) + " " + Area(d)); Check("Discord did not move", Area(d).Width == px(500));
            widen("browser", 8000, false); widen("discord", 8000, false); Check("both far too wide: neither covers the other or the desktop", Area(b).Left > 0 && Area(b).Right == Area(d).Left && Area(d).Right == W && Area(b).Width > 0, Area(b) + " " + Area(d));
            widen("discord", 0, false); widen("browser", 0, false); left = W - Area(d).Width; Check("double-click: usual widths again", Area(b).Width == Math.Min(left - 360, Math.Max(560, left * 48 / 100)) && Area(d).Width == Math.Min(W * 6 / 10, Math.Max(480 * dpi / 96, Math.Min(1040 * dpi / 96, W * 2 / 5))));
        }
        widen("nonsense", 500, true); Check("an unknown panel changes nothing", !DockHost.Live);
        Check("a docked app is not squeezed below what it needs", DockHost.Wide(400, 0, 0, 4096, 216, 2400) == 2400); Check("its usual width is as before", DockHost.Wide(0, 1000, 50, 4096, 216) == 1050);
        return bad;
    }
}