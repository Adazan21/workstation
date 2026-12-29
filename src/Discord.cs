// Discord beside the desktop: its web version in a browser of its own, with its own sign-in, inside the same glass panel as a docked app (Dock.cs).
// The page draws the panel (dock.js: Discord's name and mark, the channel, Ask Tiffany, side/full, × and a menu with Quit Discord); the panel's
// place, glides and veil are GlassPane's (Dock.cs), shared with the desktop's own browser (Browser.cs). A page that draws no panel (the standalone
// game mode) gets Discord as a plain strip, as before.
// × only puts it out of sight, so a call goes on and new messages are still counted. Quit Discord closes it fully (a call ends); the sign-in stays.
// The unread count, and the channel's name in the header, come from the page title, the way a browser tab shows them.
// Tiffany can read it, but only when asked: a chat called one of her tools (app/studio/discord.mjs), or you pressed one of her buttons. Then
// studio/discord/page.js (read afresh each time) runs once in the page and its answer goes straight to the engine. Nothing reads it in the background.
// HARD RULES. Discord bans accounts that post by themselves, and every message must be the person's own:
// - Nothing here sends, reacts, joins or leaves, or presses anything that posts. A draft in the message box is the limit: the person reads it and
//   presses Enter. A draft never moves the keyboard into Discord, so an Enter meant for something else can never send it.
// - No tokens, cookies, storage or sign-in data are read or touched. Only page.js runs, only with the few fields it needs, only on a channel page.
// - On the sign-in or QR-code screen (or in Settings, or with a password box or QR code showing), read, draft and snapshot refuse, here and again in
//   page.js: no pictures of Discord's QR code.
// Otherwise it cannot reach the workstation: no web messages, no host objects, no files.
// It wears the desktop's look: looks/shared/discord.css is laid over every Discord page, read again each time a page loads and whenever
// the file is saved, so the look can be changed without rebuilding. Only a stylesheet goes in; nothing comes back out.
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Drawing2D; using System.Drawing.Imaging; using System.Globalization; using System.IO; using System.Runtime.InteropServices; using System.Text.RegularExpressions; using System.Threading.Tasks; using System.Web.Script.Serialization; using System.Windows.Forms; using Microsoft.Web.WebView2.Core;
class Discord : GlassPane {
    const string Home = "https://discord.com/app";
    static readonly string SkinFile = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "looks", "shared", "discord.css");
    static readonly string HandsFile = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "studio", "discord", "page.js"); // what Tiffany's tools run in the page
    // one stylesheet of its own on Discord's top page, replaced in place when the file changes (a constructed sheet: no page markup is touched)
    const string Paint = "c=>{ if (top !== self || !/(^|\\.)discord\\.com$/.test(location.hostname)) return; let s = window.__wsSkin; if (!s) s = window.__wsSkin = new CSSStyleSheet(); if (!document.adoptedStyleSheets.includes(s)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; try { s.replaceSync(c) } catch (e) {} }";
    // RGB mode: the desktop's colour, as "r,g,b", laid over the accent (--ws-a) in a second small sheet of its own, so the look file stays as it is.
    // The accent bits that show most glide between the few updates a second; with no colour the sheet is emptied and the file's accent is back.
    const string Tinter = "t=>{ if (top !== self || !/(^|\\.)discord\\.com$/.test(location.hostname)) return; let s = window.__wsTint; if (!s) s = window.__wsTint = new CSSStyleSheet(); if (!document.adoptedStyleSheets.includes(s)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; try { s.replaceSync(t ? ':root, .theme-dark, .theme-darker, .theme-midnight, .theme-light, .visual-refresh, .custom-theme-background, .custom-user-profile-theme { --ws-a: ' + t + ' !important } nav[class*=\"guilds_\"] [class*=\"pill_\"] span, [class*=\"channelTextArea_\"], a, [class*=\"mention\"], [class*=\"selected_\"], [class*=\"tabBar\"] [aria-selected=\"true\"] { transition: background-color .35s linear, border-color .35s linear, box-shadow .35s linear, color .35s linear !important }' : '') } catch (e) {} }";
    string tint; // null: the look file's own accent
    /// The desktop's RGB colour for Discord's accent ("r,g,b"), or null to go back to the look's own. Anything else is ignored.
    public void Tint(string c) {
        if (c != null && !Regex.IsMatch(c, "^\\d{1,3},\\d{1,3},\\d{1,3}$")) return; if (c == tint) return; tint = c; Retint();
    }
    async void Retint() { try { if (view == null || gone) return; await view.CoreWebView2.ExecuteScriptAsync(TintJs()); } catch { } }
    string TintJs() { return "(" + Tinter + ")(" + (tint == null ? "null" : "'" + tint + "'") + ")"; }
    readonly Action<string> web; CoreWebView2Controller view; bool making, dressing, redress; string told, skin, skinId; FileSystemWatcher watcher;
    /// owner: the desktop window. say: a line for the page. web: a link for the desktop's browser. relay: lay the desktop out again. framed: the page draws its panel.
    public Discord(Form owner, Action<string> say, Action<string> web, Action relay, bool framed) : base(owner, say, relay, framed) { this.web = web; }
    public static int Width(int room, int dpi = 96) { return Math.Min(room * 6 / 10, Math.Max(480 * dpi / 96, Math.Min(1040 * dpi / 96, room * 2 / 5))); } // the limits are in 96-dpi pixels: a screen at 225% needs that many more
    protected override string Kind { get { return "discord"; } }
    protected override string Name { get { return "Discord"; } }
    protected override void Fit() { if (view == null || box.Width < 50) return; view.Bounds = box.ClientRectangle; if (!Gliding && !DockHost.Live) view.ZoomFactor = Math.Max(.6, Math.Min(1, box.Width * 96.0 / owner.DeviceDpi / 980)); } // Discord needs about this much width for its three columns; the zoom settles once a glide ends
    public override void Focus() { if (on && !veiled && view != null) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }
    protected override void Shown() { box.Visible = true; box.BringToFront(); if (view != null) { view.IsVisible = true; Fit(); if (keys) Focus(); } }
    protected override void Hidden() { }

    // ---- what the page is told
    static bool Ours(string u) { Uri x; return Uri.TryCreate(u, UriKind.Absolute, out x) && x.Scheme == "https" && (x.Host == "discord.com" || x.Host.EndsWith(".discord.com")); }
    void Out(string u) { if (u.StartsWith("https://") || u.StartsWith("http://")) web(u); }
    string Title { get { try { return view == null || gone ? "" : view.CoreWebView2.DocumentTitle ?? ""; } catch { return ""; } } }
    void Tell() {
        var m = Regex.Match(Title, "^\\((\\d{1,4})\\)"); var line = "{\"t\":\"discord\",\"on\":" + (on ? "true" : "false") + ",\"count\":" + (m.Success ? m.Groups[1].Value : "0") + ",\"signed\":" + Signed + "}";
        if (line != told) say(told = line);
    }
    /// whether this browser is signed in to Discord: true on a channel page, false anywhere in the sign-in flow, null while it finds its way (or before it is made).
    /// Read from the address alone (Where), never from tokens, cookies or storage.
    string Signed { get { var w = Where(); return w == "app" ? "true" : w == "signin" ? "false" : "null"; } }
    /// "#general · Book Club" from "(2) Discord | #general | Book Club": what a browser tab would show, for the header.
    protected override string Heading() {
        var t = Regex.Replace(Regex.Replace(Title, "^\\(\\d+\\)\\s*", ""), "^[•·]\\s*", ""); t = Regex.Replace(t, "\\s+-\\s+Discord$", ""); var bits = new List<string>();
        foreach (var b in t.Split(new[] { " | " }, StringSplitOptions.RemoveEmptyEntries)) { var x = b.Trim(); if (x.Length > 0 && x != "Discord") bits.Add(x); }
        var s = string.Join(" · ", bits); return s.Length > 90 ? s.Substring(0, 90) : s;
    }
    public void Again() { told = null; Tell(); Retell(); } // the panel's place goes as {t:'discord.dock', ...} (GlassPane.TellDock)

    /// Puts the desktop's look on: the stylesheet as the file is now, for the page that is open and for every page that loads after it.
    /// If the file is missing or half-written, the look it had stays. A failure here never stops Discord itself.
    async Task Dress() {
        if (dressing) { redress = true; return; } dressing = true;
        try { do {
            redress = false; if (view == null || gone) return; string css; try { css = File.ReadAllText(SkinFile); } catch (IOException) { return; } catch (UnauthorizedAccessException) { return; }
            var w = view.CoreWebView2; var js = "(" + Paint + ")(" + new JavaScriptSerializer { MaxJsonLength = 8 << 20 }.Serialize(css) + ")";
            if (css != skin) { skin = css; var old = skinId; skinId = null; if (old != null) w.RemoveScriptToExecuteOnDocumentCreated(old); skinId = await w.AddScriptToExecuteOnDocumentCreatedAsync(js); if (view == null || gone) return; }
            await w.ExecuteScriptAsync(js); if (tint != null) await w.ExecuteScriptAsync(TintJs()); // a page that loads in RGB mode gets the colour too
        } while (redress); } catch { } finally { dressing = false; }
    }
    async void Redress() { await Task.Delay(250); await Dress(); } // a save often comes as several quick writes: read once they have settled
    void WatchSkin() {
        try {
            watcher = new FileSystemWatcher(Path.GetDirectoryName(SkinFile), Path.GetFileName(SkinFile)) { NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.FileName | NotifyFilters.Size, SynchronizingObject = box };
            watcher.Changed += (a, b) => Redress(); watcher.Created += (a, b) => Redress(); watcher.Renamed += (a, b) => Redress(); watcher.EnableRaisingEvents = true;
        } catch { } // no looks folder: Discord simply keeps the look it has
    }
    /// Shows it (want) or puts it out of sight. In the panel it stays hidden while the panel slides in ("Opening Discord"), then appears inside it.
    public async Task Show(CoreWebView2Environment env, bool want, bool focus) {
        Lift(want, focus); Tell(); TellDock();
        if (on && view == null && !making) await Make(env);
        if (view == null || gone) return; view.IsVisible = on && !veiled; if (on && !veiled) { Fit(); if (focus) Focus(); }
    }
    /// Whether it is signed in, found without showing anything: the browser is made out of sight (its box stays hidden), Discord finds its way to a
    /// channel or to sign-in, and the page is told ({t:'discord', signed}). The first-run setup asks, so an account already here counts without opening.
    public async Task<bool> Peek(CoreWebView2Environment env) {
        if (view == null && !making) await Make(env);
        for (int i = 0; i < 80 && !gone && (making || view == null || Where() == "loading"); i++) await Task.Delay(250); // up to 20 s
        told = null; Tell(); return Where() == "app";
    }
    /// The first-run setup is showing: Esc pressed inside Discord is the setup's (it closes what the setup opened), told as {t:'discord.esc'}. Off otherwise.
    public static bool EscOut;
    async Task Make(CoreWebView2Environment env) {
        if (view != null || making) return; making = true; try {
            var o = env.CreateCoreWebView2ControllerOptions(); o.ProfileName = "discord"; var v = await env.CreateCoreWebView2ControllerAsync(box.Handle, o); if (gone) { v.Close(); return; }
            var w = v.CoreWebView2; var s = w.Settings; s.AreDevToolsEnabled = false; s.IsWebMessageEnabled = false; s.AreHostObjectsAllowed = false; s.IsPasswordAutosaveEnabled = false; s.IsGeneralAutofillEnabled = false; s.IsStatusBarEnabled = false;
            // microphone and camera: the browser asks you, the first time you join a call. Nothing else is given.
            w.PermissionRequested += (a, b) => b.State = Ours(b.Uri) && (b.PermissionKind == CoreWebView2PermissionKind.Microphone || b.PermissionKind == CoreWebView2PermissionKind.Camera) ? CoreWebView2PermissionState.Default : CoreWebView2PermissionState.Deny;
            w.DownloadStarting += (a, b) => { b.Cancel = true; Out(b.DownloadOperation.Uri); }; w.LaunchingExternalUriScheme += (a, b) => b.Cancel = true; // never hands over to the separate app
            w.NavigationStarting += (a, b) => { if (b.Uri != "about:blank" && !Ours(b.Uri)) { b.Cancel = true; if (b.IsUserInitiated) Out(b.Uri); } else if (Ours(b.Uri)) { var t = Dress(); } }; w.NewWindowRequested += (a, b) => { b.Handled = true; if (b.IsUserInitiated) Out(b.Uri); };
            w.NavigationCompleted += (a, b) => { var t = Dress(); }; // each page that loads gets the look as the file is now
            w.DocumentTitleChanged += (a, b) => { Tell(); TellDock(); }; w.SourceChanged += (a, b) => Tell(); /* signed in or not follows the address */ w.ProcessFailed += (a, b) => { if (b.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) w.Reload(); };
            v.AcceleratorKeyPressed += (a, b) => { if (EscOut && b.VirtualKey == 27 && b.KeyEventKind == CoreWebView2KeyEventKind.KeyDown) { b.Handled = true; say("{\"t\":\"discord.esc\"}"); } };
            v.DefaultBackgroundColor = box.BackColor; view = v; Fit(); await Dress(); WatchSkin(); if (view == null || gone) return; w.Navigate(Home);
        } finally { making = false; }
    }
    /// After a Peek nobody asked to see: it goes again, fully (the sign-in stays). The page keeps what it was told.
    public void Forget() { on = false; Drop(); }
    /// Quit Discord (the header's menu): it closes fully and a call ends with it; the page is told it is gone. The sign-in stays for next time.
    public void Quit() { on = false; say(told = "{\"t\":\"discord\",\"on\":false,\"count\":0}"); Drop(); }

    // ---- Tiffany's tools (app/studio/discord.mjs), asked through the page as {t:'discord.do', rid, op, until, ...}. The rules at the top hold here.
    static readonly string[] Ops = { "read", "go", "draft", "snap" };
    /// Where Discord's page is: "app" on a channel page, "signin" anywhere in the sign-in flow, "loading" while /app finds its way, "away" otherwise.
    public static string Where(string u) {
        Uri x; if (!Ours(u ?? "") || !Uri.TryCreate(u, UriKind.Absolute, out x)) return "away"; var p = x.AbsolutePath.ToLowerInvariant();
        if (Regex.IsMatch(p, "^/(login|register|ra/|oauth2|reset|verify|authorize|activate|mfa)")) return "signin";
        if (p.StartsWith("/channels/")) return "app"; return p == "/" || p == "/app" || p == "/app/" ? "loading" : "away";
    }
    string Where() { try { if (view == null || gone) return "away"; var s = view.CoreWebView2.Source; return s == "about:blank" ? "loading" : Where(s); } catch { return "away"; } } // about:blank: just made, Discord not asked for yet
    /// (Stale, Bad, Str, Num, Run and Shrink are GlassPane's, shared with the desktop's browser.)
    /// One tool call: page.js runs once with only the fields its op needs, and its JSON answer is passed on. The desktop brings the panel up first
    /// for go, draft and snap (never with the keyboard). snap takes the picture only after page.js's checks said yes, and throws it away if the page moved meanwhile.
    public async Task<string> Do(Dictionary<string, object> q) {
        var op = Str(q, "op", 10); if (Array.IndexOf(Ops, op) < 0) return Bad("op"); if (Stale(q)) return Bad("old");
        for (int i = 0; i < 60 && !gone && (making || view == null || Where() == "loading"); i++) await Task.Delay(250); // just opened: Discord finds its way to a channel or to sign-in (up to 15 s)
        if (view == null || gone) return Bad("closed"); var where = Where(); if (where != "app") return Bad(where); // sign-in, still loading, or not a channel page: refused before anything runs
        string hands; try { hands = File.ReadAllText(HandsFile).Trim().TrimEnd(';'); } catch (IOException) { return Bad("nofile"); } catch (UnauthorizedAccessException) { return Bad("nofile"); }
        var arg = new Dictionary<string, object>(); // only these, each checked: nothing else from the request reaches the page
        if (op == "read") arg["max"] = Num(q, "max", 1, 60, 60);
        if (op == "go") { arg["name"] = Str(q, "name", 100); var k = Str(q, "kind", 10); if (k == "channel" || k == "dm" || k == "server") arg["kind"] = k; }
        if (op == "draft") { arg["text"] = Str(q, "text", 2000); object rp; arg["replace"] = q.TryGetValue("replace", out rp) && rp is bool && (bool)rp; }
        var json = new JavaScriptSerializer { MaxJsonLength = 32 << 20 };
        var r = await Run(view.CoreWebView2, "(" + hands + ")(" + json.Serialize(op == "snap" ? "gate" : op) + "," + json.Serialize(arg) + ")", op == "go" ? 20000 : 10000);
        if (op != "snap") return r;
        Dictionary<string, object> g; try { g = json.Deserialize<Dictionary<string, object>>(r); } catch { return Bad("page"); }
        object ok; if (!g.TryGetValue("ok", out ok) || !(ok is bool) || !(bool)ok) return r; // page.js said no (sign-in, a QR code, Settings): no picture
        for (int i = 0; i < 20 && veiled && !gone; i++) await Task.Delay(50); if (!on || !box.Visible || view == null || gone) return Bad("closed"); await Task.Delay(120); // just brought up: let it draw
        if (Where() != "app") return Bad("signin"); byte[] png;
        using (var s = new MemoryStream()) { await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, s); png = s.ToArray(); }
        if (gone || Where() != "app") return Bad("signin"); // it moved while the picture was taken: thrown away
        int pw, ph; var b64 = Shrink(png, Num(q, "size", 400, 1600, 1200), out pw, out ph); object sv, cv;
        return json.Serialize(new { ok = true, image = b64, w = pw, h = ph, server = g.TryGetValue("server", out sv) ? sv : "", channel = g.TryGetValue("channel", out cv) ? cv : "" });
    }
    /// Test hook (--dev): runs js in the page and, unless it is on the sign-in screen, saves a picture. Never a picture of the QR code.
    public async Task<string> Test(string js, string png) { if (view == null) return "closed"; var state = (on ? "shown " : "hidden ") + box.Bounds + " zoom " + view.ZoomFactor + " " + view.CoreWebView2.Source + " | " + view.CoreWebView2.DocumentTitle + " | "; var r = await view.CoreWebView2.ExecuteScriptAsync(js); if (on && Where() != "signin") using (var s = File.Create(png)) await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, s); return state + r; }
    protected override void Free() { try { if (watcher != null) watcher.Dispose(); } catch { } watcher = null; try { if (view != null) view.Close(); } catch { } view = null; } /* also after its browser has gone */
}
