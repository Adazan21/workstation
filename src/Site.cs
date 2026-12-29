// Web pages inside the desktop: links you open and the site a chat is building. Docked on the right, the desktop moves over to make room;
// filled, the page covers the screen except a thin strip on the left that holds the way back. A browser profile of its own; pages cannot reach the workstation.
using System; using System.Drawing; using System.Threading.Tasks; using System.Web.Script.Serialization; using System.Windows.Forms; using Microsoft.Web.WebView2.Core;
class WebPane : IDisposable {
    readonly Panel box = new Panel { Visible = false, BackColor = Color.FromArgb(12, 15, 22) }; readonly Action<string> say; CoreWebView2Controller view; bool on, full, making, gone; string want, told;
    public WebPane(Form owner, Action<string> say) { this.say = say; owner.Controls.Add(box); box.Resize += (s, a) => { if (view != null) view.Bounds = box.ClientRectangle; }; }
    public bool On { get { return on; } }
    /// The first-run setup opened this page (a sign-in): Esc pressed in it closes it, told as {t:'site.esc'}.
    public static bool EscOut;
    public bool Full { get { return full; } }
    public string Url { get { return view != null ? view.CoreWebView2.Source : want; } }
    public static int Width(int room) { return Math.Min(room - 360, Math.Max(560, room * 48 / 100)); }
    public void Place(Rectangle r) { if (box.Bounds != r) box.Bounds = r; }
    public static bool Fine(string u) { Uri x; return Uri.TryCreate(u, UriKind.Absolute, out x) && (x.Scheme == "https" || x.Scheme == "http" || x.Scheme == "file"); }
    void Tell() {
        var w = view == null ? null : view.CoreWebView2;
        var line = new JavaScriptSerializer().Serialize(new { t = "site", on, full, url = w != null ? w.Source : want, title = w != null ? w.DocumentTitle : "", back = w != null && w.CanGoBack, fwd = w != null && w.CanGoForward });
        if (line != told) say(told = line);
    }
    public async Task Show(CoreWebView2Environment env, string url, bool? fill) {
        if (url != null) { if (!Fine(url)) return; want = url; } if (want == null) return; if (fill.HasValue) full = fill.Value; on = true; box.Visible = true; box.BringToFront(); Tell();
        if (view == null && !making) { making = true; try {
            var o = env.CreateCoreWebView2ControllerOptions(); o.ProfileName = "sites"; var v = await env.CreateCoreWebView2ControllerAsync(box.Handle, o); if (gone) { v.Close(); return; }
            var w = v.CoreWebView2; var s = w.Settings; s.IsWebMessageEnabled = false; s.AreHostObjectsAllowed = false; s.IsStatusBarEnabled = false;
            w.NewWindowRequested += (a, b) => { b.Handled = true; if (Fine(b.Uri)) w.Navigate(b.Uri); }; // a link that wants a new window opens here instead
            w.SourceChanged += (a, b) => Tell(); w.DocumentTitleChanged += (a, b) => Tell(); w.HistoryChanged += (a, b) => Tell(); w.NavigationCompleted += (a, b) => Tell();
            w.ProcessFailed += (a, b) => { if (b.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) w.Reload(); };
            v.AcceleratorKeyPressed += (a, b) => { if (EscOut && b.VirtualKey == 27 && b.KeyEventKind == CoreWebView2KeyEventKind.KeyDown) { b.Handled = true; say("{\"t\":\"site.esc\"}"); } }; // the first-run setup is showing: Esc is its
            v.DefaultBackgroundColor = box.BackColor; view = v; view.Bounds = box.ClientRectangle; w.Navigate(want);
        } finally { making = false; } }
        else if (view != null && url != null && view.CoreWebView2.Source != url) view.CoreWebView2.Navigate(url);
        if (view == null) return; view.IsVisible = true; view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); Tell();
    }
    public void Hide() { on = false; full = false; box.Visible = false; if (view != null) view.IsVisible = false; Tell(); }
    public void Go(string how) { if (view == null) return; var w = view.CoreWebView2; if (how == "back" && w.CanGoBack) w.GoBack(); else if (how == "forward" && w.CanGoForward) w.GoForward(); else if (how == "reload") w.Reload(); }
    public void Again() { told = null; Tell(); }
    public void Dispose() { gone = true; try { if (view != null) view.Close(); } catch { } view = null; box.Dispose(); } /* also after its browser has gone */
}
