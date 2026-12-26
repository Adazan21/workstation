// Discord beside the desktop: its web version in a browser of its own, with its own sign-in. Closing the panel only puts it out of sight,
// so a call goes on and new messages are still counted. It cannot reach the workstation: no messages, no files. Discord's page is never read;
// the count comes from the page title, the way a browser tab shows it.
using System; using System.Drawing; using System.IO; using System.Text.RegularExpressions; using System.Threading.Tasks; using System.Windows.Forms; using Microsoft.Web.WebView2.Core;
class Discord : IDisposable {
    const string Home = "https://discord.com/app";
    readonly Panel box = new Panel { Visible = false, BackColor = Color.FromArgb(30, 31, 34) }; readonly Action<string> say, web; CoreWebView2Controller view; bool on, making, gone; string told;
    public Discord(Form owner, Action<string> say, Action<string> web) { this.say = say; this.web = web; owner.Controls.Add(box); box.Resize += (s, a) => Fit(); }
    public bool On { get { return on; } }
    public bool Under(Point p) { return on && box.RectangleToScreen(box.ClientRectangle).Contains(p); }
    public static int Width(int room) { return Math.Min(room * 6 / 10, Math.Max(480, Math.Min(1040, room * 2 / 5))); }
    public void Place(Rectangle r) { if (box.Bounds != r) box.Bounds = r; }
    void Fit() { if (view == null || box.Width < 50) return; view.Bounds = box.ClientRectangle; view.ZoomFactor = Math.Max(.6, Math.Min(1, box.Width / 980.0)); } // Discord needs about this much width for its three columns
    public void Focus() { if (on && view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }
    static bool Ours(string u) { Uri x; return Uri.TryCreate(u, UriKind.Absolute, out x) && x.Scheme == "https" && (x.Host == "discord.com" || x.Host.EndsWith(".discord.com")); }
    void Out(string u) { if (u.StartsWith("https://") || u.StartsWith("http://")) web(u); }
    void Tell() {
        var m = view == null ? null : Regex.Match(view.CoreWebView2.DocumentTitle ?? "", "^\\((\\d{1,4})\\)"); var line = "{\"t\":\"discord\",\"on\":" + (on ? "true" : "false") + ",\"count\":" + (m != null && m.Success ? m.Groups[1].Value : "0") + "}";
        if (line != told) say(told = line);
    }
    public async Task Show(CoreWebView2Environment env, bool want, bool focus) {
        on = want; box.Visible = on; if (on) box.BringToFront(); Tell();
        if (on && view == null && !making) { making = true; try {
            var o = env.CreateCoreWebView2ControllerOptions(); o.ProfileName = "discord"; var v = await env.CreateCoreWebView2ControllerAsync(box.Handle, o); if (gone) { v.Close(); return; }
            var w = v.CoreWebView2; var s = w.Settings; s.AreDevToolsEnabled = false; s.IsWebMessageEnabled = false; s.AreHostObjectsAllowed = false; s.IsPasswordAutosaveEnabled = false; s.IsGeneralAutofillEnabled = false; s.IsStatusBarEnabled = false;
            // microphone and camera: the browser asks you, the first time you join a call. Nothing else is given.
            w.PermissionRequested += (a, b) => b.State = Ours(b.Uri) && (b.PermissionKind == CoreWebView2PermissionKind.Microphone || b.PermissionKind == CoreWebView2PermissionKind.Camera) ? CoreWebView2PermissionState.Default : CoreWebView2PermissionState.Deny;
            w.DownloadStarting += (a, b) => { b.Cancel = true; Out(b.DownloadOperation.Uri); }; w.LaunchingExternalUriScheme += (a, b) => b.Cancel = true; // never hands over to the separate app
            w.NavigationStarting += (a, b) => { if (b.Uri != "about:blank" && !Ours(b.Uri)) { b.Cancel = true; if (b.IsUserInitiated) Out(b.Uri); } }; w.NewWindowRequested += (a, b) => { b.Handled = true; if (b.IsUserInitiated) Out(b.Uri); };
            w.DocumentTitleChanged += (a, b) => Tell(); w.ProcessFailed += (a, b) => { if (b.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) w.Reload(); };
            v.DefaultBackgroundColor = box.BackColor; view = v; Fit(); w.Navigate(Home);
        } finally { making = false; } }
        if (view == null) return; view.IsVisible = on; if (on) { Fit(); if (focus) Focus(); }
    }
    public void Again() { told = null; Tell(); }
    public async Task<string> Test(string js, string png) { if (view == null) return "closed"; var state = (on ? "shown " : "hidden ") + box.Bounds + " zoom " + view.ZoomFactor + " " + view.CoreWebView2.Source + " | " + view.CoreWebView2.DocumentTitle + " | "; var r = await view.CoreWebView2.ExecuteScriptAsync(js); if (on) using (var s = File.Create(png)) await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, s); return state + r; }
    public void Dispose() { gone = true; if (view != null) view.Close(); view = null; box.Dispose(); }
}
