// The desktop's own web browser: real tabs, an address bar, a blocker and Tiffany, in the same glass panel as Discord and docked apps (GlassPane, Dock.cs).
// It runs on the browser the desktop already runs (WebView2): one browser process for the desktop, Discord and this, so it costs little more than its
// pages. It has a profile of its own ("browser"): its own sign-ins, history and storage, apart from the desktop's and Discord's. If this PC's WebView2
// cannot do profiles, it gets a browser of its own instead (data/browsing/own): heavier, still apart.
// The page draws the panel (dock.js, browser.js): tabs in the header, back, forward, reload and the address bar under them, the downloads strip below the
// page. This keeps one WebView2 per tab in the hole. A new tab has no page at all until you go somewhere: the desktop page draws its start view there, so
// an empty tab costs nothing; so does a tab put back after a restart until you look at it (data/browsing/tabs.json). Tabs you have not looked at for a
// while are put to sleep (suspended) and wake when you come back. × puts it out of sight with its tabs; Quit browser frees every tab (they come back next
// time). Pages cannot reach the workstation: no web messages, no host objects. It never signs in with the Windows account by itself (the environment's
// AllowSingleSignOnUsingOSPrimaryAccount stays false) and never pretends to be another browser (the user agent is WebView2's own).
// Downloads go to your Downloads folder and are never opened by themselves: only you, with Open (for files that cannot run) or Show in folder.
// The blocker (Blocker, below; the list is studio/browser/block.txt): the big ad and tracking networks, kept short. Only requests to those hosts are even
// looked at (a filter per rule, so ordinary requests pay nothing), then a set lookup on the host and its parents. The page you asked for, and requests
// within its own site, always go through; the shield in the address bar turns it off for one site.
// Tiffany (app/studio/browser.mjs) acts here only when one of her tools is called: studio/browser/page.js runs once in an isolated world of the page
// (the page's own scripts can neither see it nor lie to it) and its answer goes straight to the engine. HARD RULES, here and in page.js:
// - never types into a password, card or one-time-code box; never presses anything that pays, orders or changes an account unless you pressed the
//   confirm card in the desktop: only Decide (from the desktop page) can say sure, nothing the engine sends can; moving money is never done at all;
// - stops at a CAPTCHA or bot check (page.js refuses every op there), and no picture is taken of one;
// - never reads cookies or storage (nothing here touches the CookieManager); a page is read only when a tool asks, never on a timer.
using System; using System.Collections.Generic; using System.Diagnostics; using System.Drawing; using System.Globalization; using System.IO; using System.Linq; using System.Runtime.InteropServices; using System.Security.Cryptography; using System.Text; using System.Text.RegularExpressions; using System.Threading.Tasks; using System.Web.Script.Serialization; using System.Windows.Forms; using Microsoft.Web.WebView2.Core; using Microsoft.Win32;
class Browser : GlassPane {
    public const int Bar = 42, Strip = 52; // the address bar's row under the header, and the downloads strip under the page (96-dpi pixels; browser.css draws them the same)
    const string Profile = "browser";
    static readonly string Here = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string HandsFile = Path.Combine(Here, "studio", "browser", "page.js"), FindFile = Path.Combine(Here, "studio", "browser", "find.js"), ListFile = Path.Combine(Here, "studio", "browser", "block.txt");
    public static bool Extensions; // the desktop's browser was started with extensions allowed (Workstation.cs): "Add an extension from a folder" can work
    public static string DownloadsTo = null; // tests only: somewhere else than your Downloads folder
    static string search = "https://search.brave.com/search?q=%s"; static bool blocking = true; // Settings: the search engine, and the blocker on or off
    public static int Width(int room) { return DockHost.Width(room); } // as wide as a docked app

    class Tab { public int Id, From, Blocked, Navs; public string Url = "", Title = "", Icon, Going; public CoreWebView2Controller View; public bool Busy, Making, Bad, Audio, Muted; public long World; public double Zoom = 1; public DateTime Seen = DateTime.UtcNow; }
    class Dl { public int Id; public CoreWebView2DownloadOperation Op; public string File, Name, State = "going", Why; public long Got, Total; }
    class Ask { public Tab Tab; public string Op, Url, What, Why, Site; public Dictionary<string, object> Arg; }
    readonly List<Tab> tabs = new List<Tab>(); readonly List<Dl> dls = new List<Dl>(); readonly Dictionary<string, Ask> asks = new Dictionary<string, Ask>(); readonly List<string> closed = new List<string>();
    readonly HashSet<string> open = new HashSet<string>(StringComparer.OrdinalIgnoreCase); // sites whose shield you turned off
    readonly Action<string> engine, elsewhere; readonly Action home; readonly string data;
    readonly Timer saver = new Timer { Interval = 800 }, rest = new Timer { Interval = 60000 }, soon = new Timer { Interval = 200 }, dlSoon = new Timer { Interval = 250 };
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 32 << 20 };
    CoreWebView2Environment env, own; Tab cur; int ids, dlIds; bool strip, peek, restored; string told, toldTabs, toldDl;
    /// owner: the desktop window. say: a line for the page. engine: a line straight to the engine (Tiffany's answers, visits for history). relay: lay the
    /// desktop out again. home: the keyboard to the desktop page (Ctrl+L: the address bar is the page's). elsewhere: a link for your other browser.
    /// data: where tabs and shields are kept. framed: the page draws the panel.
    public Browser(Form owner, Action<string> say, Action<string> engine, Action relay, Action home, Action<string> elsewhere, string data, bool framed) : base(owner, say, relay, framed) {
        this.engine = engine; this.home = home; this.elsewhere = elsewhere; this.data = data; box.BackColor = Color.FromArgb(3, 4, 5);
        saver.Tick += (s, a) => { saver.Stop(); Save(); }; rest.Tick += (s, a) => Rest(); soon.Tick += (s, a) => { soon.Stop(); TellTabs(); }; dlSoon.Tick += (s, a) => { dlSoon.Stop(); TellDl(); }; rest.Start();
        try { foreach (var x in json.Deserialize<string[]>(File.ReadAllText(Path.Combine(data, "shields.json")))) open.Add(x); } catch { }
        Blocker.Ensure(ListFile);
    }
    protected override string Kind { get { return "browser"; } }
    protected override string Name { get { return "Browser"; } }
    protected override string Heading() { return cur == null ? "" : TitleOf(cur); }
    protected override int Top { get { return DockHost.Head + Bar; } }
    protected override int Bottom { get { return strip && framed ? Strip : 0; } }
    protected override void Fit() { if (cur == null || cur.View == null || box.Width < 50) return; cur.View.Bounds = box.ClientRectangle; }
    public override void Focus() { if (on && shown && box.Visible && cur != null && cur.View != null) cur.View.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }
    protected override void Shown() { Present(); if (keys) { if (cur != null && Blank(cur)) Keyboard("l"); else Focus(); } TellTabs(); }
    protected override void Hidden() { peek = false; Theatre(false); foreach (var t in tabs) { if (t.View != null && t.View.IsVisible) t.View.IsVisible = false; t.Seen = DateTime.UtcNow; } }
    static bool Blank(Tab t) { return t.View == null && t.Url == "" && t.Going == null; } // a new tab with nowhere to go yet: the desktop page draws the start view
    static string TitleOf(Tab t) { if (Blank(t)) return "New tab"; if (t.Title.Length > 0) return t.Title.Length > 140 ? t.Title.Substring(0, 140) : t.Title; var h = HostOf(t.Going ?? t.Url); return h ?? (t.Going ?? t.Url); }
    static string HostOf(string u) { Uri x; return u != null && Uri.TryCreate(u, UriKind.Absolute, out x) && (x.Scheme == "http" || x.Scheme == "https") ? Regex.Replace(x.Host.ToLowerInvariant(), "^www\\.", "") : null; }
    public static bool Web(string u) { Uri x; return u != null && Uri.TryCreate(u, UriKind.Absolute, out x) && (x.Scheme == "https" || x.Scheme == "http"); }
    public static bool Fine(string u) { Uri x; return u != null && Uri.TryCreate(u, UriKind.Absolute, out x) && (x.Scheme == "https" || x.Scheme == "http" || x.Scheme == "file"); }
    static string Bare(string u) { if (u == null) return null; var i = u.IndexOf('#'); return i < 0 ? u : u.Substring(0, i); }

    // ---- up and away
    /// Shows it (want) or puts it out of sight. url: open this in a new tab (a link from the desktop). The tabs from last time come back first, asleep.
    public async Task Show(CoreWebView2Environment e, bool want, bool focus, string url = null) {
        env = e; Restore(); Lift(want, focus);
        if (want && url != null && Fine(url)) { var t = cur != null && Blank(cur) ? cur : New(cur); Go(t, url); Pick(t, false); }
        Tell(); TellDock(); TellTabs(); Present();
        if (want && cur != null && !Blank(cur) && cur.View == null && !cur.Making) await Make(cur, cur.Going ?? cur.Url);
    }
    /// Quit browser (the header's menu): every tab's page is let go and the page is told it is gone. The tabs come back next time, asleep.
    public void Quit() { on = false; Save(); say(told = "{\"t\":\"browser\",\"on\":false,\"n\":0}"); Drop(); }
    protected override void Free() {
        Save(); foreach (var t in tabs) { try { if (t.View != null) t.View.Close(); } catch { } t.View = null; }
        foreach (var x in new[] { saver, rest, soon, dlSoon }) try { x.Dispose(); } catch { }
        foreach (var a in asks.Keys.ToList()) Drop(a, "closed");
    } /* also after the browser behind it has gone */
    /// What shows in the hole: the tab's page, or (a new tab, or while you type in the address bar) nothing, so the desktop page's own view shows there.
    void Present() {
        var show = on && shown && cur != null && !Blank(cur) && (!peek || theatre);
        foreach (var t in tabs) if (t != cur && t.View != null && t.View.IsVisible) t.View.IsVisible = false;
        if (box.Visible != show) { box.Visible = show; if (show) box.BringToFront(); }
        if (cur != null && cur.View != null && cur.View.IsVisible != show) cur.View.IsVisible = show;
        if (show) Fit();
    }

    // ---- tabs
    void Restore() {
        if (restored) return; restored = true;
        try {
            var o = json.Deserialize<Dictionary<string, object>>(File.ReadAllText(Path.Combine(data, "tabs.json"))); var list = o["tabs"] as System.Collections.ArrayList; var at = Convert.ToInt32(o["active"], CultureInfo.InvariantCulture);
            if (list != null) foreach (var x in list.OfType<Dictionary<string, object>>().Take(60)) { var u = x.ContainsKey("url") ? x["url"] as string ?? "" : ""; if (u != "" && !Fine(u)) continue; tabs.Add(new Tab { Id = ++ids, Url = u, Title = x.ContainsKey("title") ? x["title"] as string ?? "" : "" }); }
            if (tabs.Count > 0) cur = tabs[Math.Max(0, Math.Min(tabs.Count - 1, at))];
        } catch { }
        if (tabs.Count == 0) cur = New(null);
    }
    void Saving() { saver.Stop(); saver.Start(); }
    void Save() {
        if (!restored) return;
        try { Directory.CreateDirectory(data); var f = Path.Combine(data, "tabs.json");
            File.WriteAllText(f + ".tmp", json.Serialize(new { active = Math.Max(0, tabs.IndexOf(cur)), tabs = tabs.Select(t => new { url = Fine(t.Going ?? t.Url) ? t.Going ?? t.Url : "", title = t.Title }).ToArray() }));
            if (File.Exists(f)) File.Replace(f + ".tmp", f, null); else File.Move(f + ".tmp", f); } catch { }
    }
    Tab New(Tab after) { var t = new Tab { Id = ++ids }; var i = after == null ? -1 : tabs.IndexOf(after); if (i < 0) tabs.Add(t); else tabs.Insert(i + 1, t); Saving(); return t; }
    Tab ById(object v) { int id; try { id = Convert.ToInt32(v, CultureInfo.InvariantCulture); } catch { return null; } return tabs.FirstOrDefault(t => t.Id == id); }
    /// Ctrl+T, the + button: a new tab, the start view, the keyboard in the address bar. With url: that page in it.
    void NewTab(string url) { var t = New(cur); if (url != null) Go(t, url); Pick(t, url != null); if (url == null) Keyboard("l"); }
    void Pick(Tab t, bool focus) {
        if (t == null) return; if (cur != t) { Theatre(false); peek = false; }
        cur = t; t.Seen = DateTime.UtcNow; if (t.View == null && !Blank(t) && !t.Making) { var m = Make(t, t.Going ?? t.Url); } // asleep since the restart: it wakes
        Present(); Tell(); TellTabs(); TellDock(); Saving(); if (focus) { if (Blank(t)) Keyboard("l"); else Focus(); }
    }
    void Next(int by) { if (tabs.Count < 2 || cur == null) return; var i = tabs.IndexOf(cur); Pick(tabs[((i + by) % tabs.Count + tabs.Count) % tabs.Count], true); }
    /// A tab closes (×, Ctrl+W, a middle click, or the page closing its own popup). The one on its right comes next, as in other browsers; a popup that
    /// closes itself (a sign-in window) goes back to the tab that opened it. The last tab leaves a new one behind.
    void Close(Tab t, bool byPage) {
        if (t == null || !tabs.Contains(t)) return; var i = tabs.IndexOf(t); var u = t.Going ?? t.Url;
        if (Web(u)) { closed.Add(u); if (closed.Count > 25) closed.RemoveAt(0); }
        tabs.Remove(t); var v = t.View; t.View = null; try { if (v != null) v.Close(); } catch { }
        foreach (var a in asks.Where(x => x.Value.Tab == t).Select(x => x.Key).ToList()) Drop(a, "closed");
        if (t == cur) { cur = null; Theatre(false); var back = byPage ? tabs.FirstOrDefault(x => x.Id == t.From) : null; if (tabs.Count == 0) New(null); Pick(back ?? tabs[Math.Min(i, tabs.Count - 1)], true); }
        else { TellTabs(); Saving(); } Tell();
    }
    void Reopen() { if (closed.Count == 0) return; var u = closed[closed.Count - 1]; closed.RemoveAt(closed.Count - 1); NewTab(u); }
    void Move(int id, int to) { var t = tabs.FirstOrDefault(x => x.Id == id); if (t == null) return; tabs.Remove(t); tabs.Insert(Math.Max(0, Math.Min(tabs.Count, to)), t); TellTabs(); Saving(); }
    void Go(Tab t, string url) { if (url == null) return; t.Going = url; if (t.View == null) { if (!t.Making) { var m = Make(t, url); } } else t.View.CoreWebView2.Navigate(url); if (t == cur) Present(); TellTabs(); Saving(); }
    void Nav(string how) {
        var t = cur; if (t == null || t.View == null) { if (t != null && how == "reload" && !Blank(t) && !t.Making) { var m = Make(t, t.Going ?? t.Url); } return; } var w = t.View.CoreWebView2;
        if (how == "back" && w.CanGoBack) w.GoBack(); else if (how == "forward" && w.CanGoForward) w.GoForward(); else if (how == "stop") w.Stop(); else if (how == "reload") w.Reload();
        else if (how == "hard") { var c = w.CallDevToolsProtocolMethodAsync("Page.reload", "{\"ignoreCache\":true}"); }
    }
    static readonly double[] Zooms = { .25, .33, .5, .67, .75, .8, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5 };
    void Zoom(string how) {
        var t = cur; if (t == null || t.View == null) return; var z = t.View.ZoomFactor; var i = Array.FindIndex(Zooms, x => Math.Abs(x - z) < .01);
        if (how == "reset") z = 1; else if (how == "in") z = i >= 0 ? Zooms[Math.Min(Zooms.Length - 1, i + 1)] : Zooms.FirstOrDefault(x => x > z + .01); else if (how == "out") z = i >= 0 ? Zooms[Math.Max(0, i - 1)] : Zooms.LastOrDefault(x => x < z - .01);
        if (z > 0) t.View.ZoomFactor = z; t.Zoom = t.View.ZoomFactor; TellTabs();
    }

    /// A tab's own browser: made the first time the tab has somewhere to go, in this browser's profile, sharing the desktop's browser process.
    async Task Make(Tab t, string url) {
        if (t.View != null || t.Making || gone || env == null) return; t.Making = true;
        try {
            var v = await Controller(); if (gone || !tabs.Contains(t)) { v.Close(); return; }
            Wire(t, v); t.View = v; v.IsVisible = false; v.Bounds = box.ClientRectangle;
            if (Fine(url) || url == "about:blank") { t.Going = url; v.CoreWebView2.Navigate(url); }
            if (t == cur) { Present(); if (keys && shown) Focus(); } TellTabs();
        } finally { t.Making = false; }
    }
    async Task<CoreWebView2Controller> Controller() {
        if (own == null) {
            CoreWebView2ControllerOptions o = null; try { o = env.CreateCoreWebView2ControllerOptions(); o.ProfileName = Profile; } catch { o = null; } // an older WebView2 without profiles
            if (o != null) return await env.CreateCoreWebView2ControllerAsync(box.Handle, o);
            var eo = new CoreWebView2EnvironmentOptions(); eo.AllowSingleSignOnUsingOSPrimaryAccount = false; // never the Windows account by itself
            own = await CoreWebView2Environment.CreateAsync(null, Path.Combine(data, "own"), eo);
        }
        return await own.CreateCoreWebView2ControllerAsync(box.Handle);
    }
    CoreWebView2Environment Env { get { return own ?? env; } }
    void Wire(Tab t, CoreWebView2Controller v) {
        var w = v.CoreWebView2; var s = w.Settings;
        s.IsWebMessageEnabled = false; s.AreHostObjectsAllowed = false; s.IsStatusBarEnabled = true; s.IsZoomControlEnabled = true; s.AreBrowserAcceleratorKeysEnabled = true; s.IsBuiltInErrorPageEnabled = true; s.IsPasswordAutosaveEnabled = false;
        try { var p = w.Profile; p.DefaultDownloadFolderPath = DownloadsDir; p.PreferredColorScheme = CoreWebView2PreferredColorScheme.Dark; } catch { } // dark where a site offers it, like the desktop
        v.DefaultBackgroundColor = box.BackColor;
        v.AcceleratorKeyPressed += (a, b) => { if ((b.KeyEventKind == CoreWebView2KeyEventKind.KeyDown || b.KeyEventKind == CoreWebView2KeyEventKind.SystemKeyDown) && Key((Keys)b.VirtualKey, Control.ModifierKeys)) b.Handled = true; };
        v.ZoomFactorChanged += (a, b) => { t.Zoom = v.ZoomFactor; TellTabs(); };
        w.NavigationStarting += (a, b) => { t.Navs++; t.Busy = true; t.Going = b.Uri; t.World = 0; t.Bad = false; if (!b.IsRedirected) t.Blocked = 0; Soon(t); };
        w.ContentLoading += (a, b) => { t.World = 0; };
        w.SourceChanged += (a, b) => { t.Url = w.Source; if (b.IsNewDocument) t.World = 0; Soon(t); Saving(); };
        w.NavigationCompleted += (a, b) => { t.Busy = false; t.Going = null; t.Url = w.Source; t.Title = w.DocumentTitle ?? t.Title; TellTabs(); TellDock(); Saving(); if (b.IsSuccess) Visit(t, false); };
        w.DocumentTitleChanged += (a, b) => { t.Title = w.DocumentTitle ?? ""; Soon(t); if (t == cur) TellDock(); Saving(); if (!t.Busy) Visit(t, true); };
        w.HistoryChanged += (a, b) => Soon(t);
        w.FaviconChanged += (a, b) => Favicon(t);
        w.IsDocumentPlayingAudioChanged += (a, b) => { t.Audio = w.IsDocumentPlayingAudio; TellTabs(); };
        w.IsMutedChanged += (a, b) => { t.Muted = w.IsMuted; TellTabs(); };
        w.ServerCertificateErrorDetected += (a, b) => { t.Bad = true; b.Action = CoreWebView2ServerCertificateErrorAction.Default; TellTabs(); }; // the browser's own warning page shows; nothing is let through
        w.ContainsFullScreenElementChanged += (a, b) => { if (t == cur && shown) { Theatre(w.ContainsFullScreenElement); Present(); } };
        w.WindowCloseRequested += (a, b) => Close(t, true);
        w.NewWindowRequested += (a, b) => Popup(t, b);
        w.DownloadStarting += (a, b) => Download(b);
        w.ProcessFailed += (a, b) => { if (b.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) try { w.Reload(); } catch { } };
        w.WebResourceRequested += (a, b) => Check(t, b);
        foreach (var f in Blocker.Filters) try { w.AddWebResourceRequestedFilter(f, CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All); } catch { try { w.AddWebResourceRequestedFilter(f, CoreWebView2WebResourceContext.All); } catch { } } // workers too, where this WebView2 can
    }
    /// A link that wants a new window (a middle click, Ctrl+click, target=_blank, a sign-in popup): a new tab beside its opener, handed to the page as its
    /// window so the two can still talk (sign-ins with Google, Apple or Microsoft need that). A popup nobody clicked for is not opened.
    async void Popup(Tab from, CoreWebView2NewWindowRequestedEventArgs e) {
        if (!e.IsUserInitiated) { e.Handled = true; say("{\"t\":\"browser.note\",\"text\":\"Blocked a pop-up\"}"); return; }
        var d = e.GetDeferral();
        try { var t = New(from); t.From = from.Id; t.Going = e.Uri; var v = await Controller(); if (gone) { v.Close(); return; } Wire(t, v); t.View = v; v.IsVisible = false; v.Bounds = box.ClientRectangle; e.NewWindow = v.CoreWebView2; e.Handled = true; Pick(t, true); }
        catch { e.Handled = true; } finally { d.Complete(); }
    }
    void Soon(Tab t) { if (t == cur) { soon.Stop(); soon.Start(); } }
    void Visit(Tab t, bool again) { var u = t.Url; if (!Web(u)) return; engine(json.Serialize(new { t = "browser.visit", url = u.Length > 2000 ? u.Substring(0, 2000) : u, title = t.Title.Length > 300 ? t.Title.Substring(0, 300) : t.Title, again })); } // for history and the address bar's suggestions (the engine keeps them)
    async void Favicon(Tab t) {
        try { if (t.View == null) return; using (var s = await t.View.CoreWebView2.GetFaviconAsync(CoreWebView2FaviconImageFormat.Png)) using (var m = new MemoryStream()) {
            if (s != null) await s.CopyToAsync(m); if (m.Length == 0 || m.Length > 2000000) { t.Icon = null; TellTabs(); return; } int w, h; t.Icon = "data:image/png;base64," + Shrink(m.ToArray(), 32, out w, out h); TellTabs(); } } catch { }
    }
    /// Tabs nobody has looked at for five minutes sleep (WebView2's suspend): no scripts, no timers, less memory. One that plays sound keeps going.
    async void Rest() {
        foreach (var t in tabs.ToList()) try {
            if (t.View == null || t.Audio || (t == cur && shown) || t.View.IsVisible || (DateTime.UtcNow - t.Seen).TotalMinutes < (t == cur ? 1 : 5)) continue;
            var w = t.View.CoreWebView2; if (!w.IsSuspended) await w.TrySuspendAsync();
        } catch { }
    }

    // ---- keys inside a page (the page's own keys work as ever; these are the browser's)
    bool Key(Keys k, Keys m) {
        bool c = (m & Keys.Control) != 0, sh = (m & Keys.Shift) != 0, alt = (m & Keys.Alt) != 0;
        if (c && !alt) {
            if (k == Keys.T) { if (sh) Reopen(); else NewTab(null); return true; }
            if (k == Keys.N) { if (!sh) NewTab(null); return true; } // one window: a new tab; nothing for a private one
            if (k == Keys.W || k == Keys.F4) { Close(cur, false); return true; }
            if (k == Keys.Tab) { Next(sh ? -1 : 1); return true; } if (k == Keys.PageDown) { Next(1); return true; } if (k == Keys.PageUp) { Next(-1); return true; }
            if (k >= Keys.D1 && k <= Keys.D8) { var i = k - Keys.D1; if (i < tabs.Count) Pick(tabs[i], true); return true; } if (k == Keys.D9) { Pick(tabs.LastOrDefault(), true); return true; }
            if (k == Keys.L || k == Keys.E || k == Keys.K) { Keyboard("l"); return true; }
            if (k == Keys.F) { Keyboard("f"); return true; } if (k == Keys.G) { Keyboard(sh ? "F" : "g"); return true; }
            if (k == Keys.R) { Nav(sh ? "hard" : "reload"); return true; } if (k == Keys.F5) { Nav("hard"); return true; }
            if (k == Keys.D) { Keyboard("d"); return true; } if (k == Keys.J) { Keyboard("j"); return true; } if (k == Keys.H) return true;
        }
        if (alt && !c && k == Keys.D) { Keyboard("l"); return true; }
        if (!c && !alt) {
            if (k == Keys.F6) { Keyboard("l"); return true; } if (k == Keys.F5) { Nav(sh ? "hard" : "reload"); return true; } if (k == Keys.F3) { Keyboard(sh ? "F" : "g"); return true; }
            if (k == Keys.F11) { Mode(mode == "full" ? "side" : "full"); return true; }
        }
        return false;
    }
    /// The keyboard to the desktop page, for its part of the browser: l the address bar, f/g/F find, d the bookmark star, j the downloads strip.
    void Keyboard(string k) { home(); say("{\"t\":\"browser.key\",\"k\":\"" + k + "\"}"); }

    // ---- the address bar
    static readonly HashSet<string> Tlds = new HashSet<string>("com net org io co uk de fr app dev ai gov edu me tv info biz us ca au nz jp cn ru es it nl se no fi dk pl ch at be ie in br mx kr tw hk sg za xyz site online tech store blog news shop gg ly to fm sh so cc ws eu asia pro page zone link club live space top cloud art design studio games social email work world today life one fun wiki moe gay lgbt church health law money bank edu.au gle tube".Split(' '));
    /// What you typed, as somewhere to go: an address (https:// added when it has none), or else a search with your search engine.
    public static string Address(string s, string with = null) {
        s = (s ?? "").Trim(); if (s.Length == 0) return null; if (s.Length > 4000) s = s.Substring(0, 4000); Uri u;
        if (Regex.IsMatch(s, "^(https?|file)://", RegexOptions.IgnoreCase) && Uri.TryCreate(s, UriKind.Absolute, out u)) return u.AbsoluteUri;
        if (string.Equals(s, "about:blank", StringComparison.OrdinalIgnoreCase)) return "about:blank";
        if (!Regex.IsMatch(s, "\\s")) {
            var m = Regex.Match(s, "^(?<h>localhost|\\d{1,3}(\\.\\d{1,3}){3}|[\\w-]+(\\.[\\w-]+)+)(?<p>:\\d{1,5})?(?<r>[/?#].*)?$", RegexOptions.IgnoreCase);
            if (m.Success) { var h = m.Groups["h"].Value.ToLowerInvariant(); var tld = h.Substring(h.LastIndexOf('.') + 1); var local = h == "localhost" || Regex.IsMatch(h, "^[\\d.]+$");
                if ((local || Tlds.Contains(tld) || m.Groups["r"].Success && m.Groups["r"].Value.StartsWith("/") || m.Groups["p"].Success) && Uri.TryCreate((local ? "http://" : "https://") + s, UriKind.Absolute, out u)) return u.AbsoluteUri; }
        }
        return (with ?? search).Replace("%s", Uri.EscapeDataString(s));
    }
    /// Settings (from the page): the search engine ("https://.../?q=%s", https only) and the blocker on or off.
    public static void Settle(Dictionary<string, object> s) {
        object v; if (s == null) return;
        if (s.TryGetValue("search", out v) && v is string) { var t = ((string)v).Replace("{searchTerms}", "%s"); if (t.StartsWith("https://") && t.Contains("%s") && t.Length < 400 && Uri.IsWellFormedUriString(t.Replace("%s", "x"), UriKind.Absolute)) search = t; }
        if (s.TryGetValue("block", out v) && v is bool) blocking = (bool)v;
    }
    public void Settled() { TellTabs(); }

    // ---- the blocker, per request (only those the filters let through to here: the listed hosts)
    void Check(Tab t, CoreWebView2WebResourceRequestedEventArgs e) {
        if (!blocking) return; string u; try { u = e.Request.Uri; } catch { return; }
        if (e.ResourceContext == CoreWebView2WebResourceContext.Document && Bare(u) == Bare(t.Going ?? t.Url)) return; // the page you asked for, or a link you followed
        var top = HostOf(t.Going ?? t.Url); if (top != null && open.Contains(Blocker.Site(top))) return; // its shield is off
        string stand; if (Blocker.Hit(u, top, out stand) == null) return;
        try { e.Response = stand != null && e.ResourceContext == CoreWebView2WebResourceContext.Script ? Env.CreateWebResourceResponse(new MemoryStream(Encoding.UTF8.GetBytes(Blocker.Stand(stand))), 200, "OK", "Content-Type: text/javascript\r\nCache-Control: no-store")
            : Env.CreateWebResourceResponse(null, 204, "No Content", "Cache-Control: no-store"); } catch { return; }
        t.Blocked++; Soon(t);
    }
    bool Shielded(Tab t) { var h = t == null ? null : HostOf(t.Going ?? t.Url); return blocking && h != null && !open.Contains(Blocker.Site(h)); }
    /// The shield in the address bar: the blocker off (or on again) for this site; the page loads again so it takes effect.
    void Shield(bool v) {
        var h = cur == null ? null : HostOf(cur.Going ?? cur.Url); if (h == null) return; var site = Blocker.Site(h); if (v) open.Remove(site); else open.Add(site);
        try { Directory.CreateDirectory(data); File.WriteAllText(Path.Combine(data, "shields.json"), json.Serialize(open.OrderBy(x => x).ToArray())); } catch { }
        TellTabs(); Nav("reload");
    }

    // ---- downloads: always to your Downloads folder, shown in the strip, never opened by themselves
    [DllImport("shell32", CharSet = CharSet.Unicode)] static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid id, uint flags, IntPtr token, out IntPtr path);
    public static string DownloadsDir { get {
        if (DownloadsTo != null) return DownloadsTo; IntPtr p;
        if (SHGetKnownFolderPath(new Guid("374DE290-123F-4565-9164-39C4925E467B"), 0, IntPtr.Zero, out p) == 0) try { return Marshal.PtrToStringUni(p); } finally { Marshal.FreeCoTaskMem(p); }
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads"); } }
    void Download(CoreWebView2DownloadStartingEventArgs e) {
        var dir = DownloadsDir; string file = e.ResultFilePath ?? "";
        try { if (!string.Equals((Path.GetDirectoryName(file) ?? "").TrimEnd('\\'), dir.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)) e.ResultFilePath = Unique(Path.Combine(dir, Clean(Path.GetFileName(file)))); } catch { e.ResultFilePath = Unique(Path.Combine(dir, "download")); }
        e.Handled = true; // the browser's own downloads flyout stays shut: the strip shows it
        var op = e.DownloadOperation; var d = new Dl { Id = ++dlIds, Op = op, File = e.ResultFilePath, Name = Path.GetFileName(e.ResultFilePath), Total = op.TotalBytesToReceive.HasValue ? (long)op.TotalBytesToReceive.Value : 0 };
        op.BytesReceivedChanged += (a, b) => { d.Got = op.BytesReceived; dlSoon.Stop(); dlSoon.Start(); };
        op.StateChanged += (a, b) => {
            var st = op.State; var why = op.InterruptReason; d.Got = op.BytesReceived; d.File = op.ResultFilePath ?? d.File; d.Name = Path.GetFileName(d.File);
            d.State = st == CoreWebView2DownloadState.Completed ? "done" : st == CoreWebView2DownloadState.InProgress ? "going" : why == CoreWebView2DownloadInterruptReason.UserCanceled ? "cancelled" : why == CoreWebView2DownloadInterruptReason.UserPaused ? "paused" : "stopped";
            d.Why = st == CoreWebView2DownloadState.Interrupted ? Words(why) : null; TellDl();
        };
        dls.Insert(0, d); while (dls.Count > 20) dls.RemoveAt(dls.Count - 1); if (!strip) { strip = true; Reflow(); } TellDl();
    }
    static string Words(CoreWebView2DownloadInterruptReason r) {
        switch (r) {
            case CoreWebView2DownloadInterruptReason.FileMalicious: case CoreWebView2DownloadInterruptReason.FileSecurityCheckFailed: case CoreWebView2DownloadInterruptReason.FileBlockedByPolicy: return "Windows blocked it as unsafe";
            case CoreWebView2DownloadInterruptReason.FileNoSpace: return "Not enough space"; case CoreWebView2DownloadInterruptReason.FileAccessDenied: return "No permission to save it";
            case CoreWebView2DownloadInterruptReason.NetworkFailed: case CoreWebView2DownloadInterruptReason.NetworkTimeout: case CoreWebView2DownloadInterruptReason.NetworkDisconnected: case CoreWebView2DownloadInterruptReason.NetworkServerDown: return "The connection dropped";
            case CoreWebView2DownloadInterruptReason.UserCanceled: return "Cancelled"; case CoreWebView2DownloadInterruptReason.UserPaused: return "Paused"; case CoreWebView2DownloadInterruptReason.UserShutdown: return "Stopped when the browser closed";
            default: return "The site stopped sending it";
        }
    }
    static string Clean(string n) { n = Regex.Replace(n ?? "", "[\\\\/:*?\"<>|\\x00-\\x1f]", "_").Trim(' ', '.'); return n.Length == 0 ? "download" : n.Length > 150 ? n.Substring(n.Length - 150) : n; }
    static string Unique(string f) { if (!File.Exists(f)) return f; var d = Path.GetDirectoryName(f); var n = Path.GetFileNameWithoutExtension(f); var x = Path.GetExtension(f); for (int i = 1; i < 1000; i++) { var g = Path.Combine(d, n + " (" + i + ")" + x); if (!File.Exists(g)) return g; } return f; }
    /// Open is only offered for files that cannot run anything: documents, pictures, sound, film, archives. Anything else is Show in folder only.
    static readonly HashSet<string> Opens = new HashSet<string>(".pdf .txt .md .csv .png .jpg .jpeg .gif .webp .bmp .avif .heic .mp3 .m4a .wav .flac .ogg .mp4 .m4v .mov .mkv .webm .avi .zip .7z .rar .epub .docx .xlsx .pptx .odt .ods .odp .rtf".Split(' '), StringComparer.OrdinalIgnoreCase);
    static bool CanOpen(string f) { return f != null && Opens.Contains(Path.GetExtension(f)); }
    void TellDl() {
        var line = json.Serialize(new { t = "browser.dl", strip, list = dls.Take(6).Select(d => new { id = d.Id, name = d.Name, got = d.Got, total = d.Total, state = d.State, why = d.Why, open = d.State == "done" && CanOpen(d.File) }).ToArray() });
        if (line != toldDl) say(toldDl = line);
    }
    void DlDo(int id, string act) {
        var d = dls.FirstOrDefault(x => x.Id == id); if (d == null) return;
        try {
            if (act == "show" && File.Exists(d.File)) Process.Start(new ProcessStartInfo("explorer.exe", "/select,\"" + d.File + "\"") { UseShellExecute = true });
            else if (act == "show") Process.Start(new ProcessStartInfo(Path.GetDirectoryName(d.File)) { UseShellExecute = true });
            else if (act == "open" && d.State == "done" && CanOpen(d.File) && File.Exists(d.File)) Process.Start(new ProcessStartInfo(d.File) { UseShellExecute = true }); // only when you press Open
            else if (act == "cancel" && d.State == "going") d.Op.Cancel();
            else if (act == "pause" && d.State == "going") d.Op.Pause();
            else if (act == "resume" && d.Op.CanResume) d.Op.Resume();
            else if (act == "forget") { dls.Remove(d); TellDl(); }
        } catch (Exception x) { say(json.Serialize(new { t = "toast", text = "That did not work: " + x.Message })); }
    }
    void Shelf(bool v) { if (!v) dls.RemoveAll(d => d.State != "going" && d.State != "paused"); if (v == strip) { TellDl(); return; } strip = v; Reflow(); TellDl(); }

    // ---- find in the page (the person's own find bar: studio/browser/find.js, in the same isolated world)
    async void Find(string q, int dir) {
        var t = cur; if (t == null || t.View == null || !Fine(t.Url)) { say(json.Serialize(new { t = "browser.find", q, n = 0, i = 0 })); return; }
        string src; try { src = File.ReadAllText(FindFile).Trim().TrimEnd(';'); } catch { return; }
        var r = await InWorld(t, "(" + src + ")(" + json.Serialize(q ?? "") + "," + dir + ")", 5000, true);
        try { var g = json.Deserialize<Dictionary<string, object>>(r); object n, i; say(json.Serialize(new { t = "browser.find", q, n = g.TryGetValue("n", out n) ? n : 0, i = g.TryGetValue("i", out i) ? i : 0 })); } catch { }
    }

    // ---- peeking: while you type in the address bar, the page steps aside for the suggestions (a frosted picture of it stays behind them)
    async void Peek(object v) {
        if (v is string && (string)v == "hide") { peek = true; Present(); return; }
        if (!(v is bool) || !(bool)v) { peek = false; Present(); return; }
        string img = null; var t = cur;
        if (t != null && t.View != null && box.Visible) try { using (var s = new MemoryStream()) { await t.View.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Jpeg, s); if (s.Length < 6000000) img = "data:image/jpeg;base64," + Convert.ToBase64String(s.ToArray()); } } catch { }
        say(json.Serialize(new { t = "browser.peek", img }));
    }

    // ---- other browsers
    static string brave; static DateTime braveAt;
    /// Brave on this PC, if it is there: its App Paths entry, then the usual folders (for everyone and for this user). Looked for again every minute.
    public static string Brave() {
        if (brave != null && File.Exists(brave)) return brave; if ((DateTime.UtcNow - braveAt).TotalSeconds < 60) return brave; braveAt = DateTime.UtcNow; brave = null;
        foreach (var hive in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine }) foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 }) try {
            using (var b = RegistryKey.OpenBaseKey(hive, view)) using (var k = b.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\brave.exe")) { var p = k == null ? null : k.GetValue(null) as string; if (p != null) { p = p.Trim().Trim('"'); if (File.Exists(p)) return brave = p; } }
        } catch { }
        foreach (var d in new[] { Environment.GetEnvironmentVariable("ProgramW6432"), Environment.GetEnvironmentVariable("ProgramFiles"), Environment.GetEnvironmentVariable("ProgramFiles(x86)"), Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData) }) {
            if (string.IsNullOrEmpty(d)) continue; var p = Path.Combine(d, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"); if (File.Exists(p)) return brave = p;
        }
        return null;
    }
    /// Opens a web address in Brave. False if Brave is not on this PC (or it would not start): the caller uses the default browser instead.
    public static bool OpenBrave(string u) {
        Uri x; var b = Brave(); if (b == null || u == null || !Uri.TryCreate(u, UriKind.Absolute, out x) || (x.Scheme != "https" && x.Scheme != "http")) return false;
        try { Process.Start(new ProcessStartInfo(b, "\"" + x.AbsoluteUri.Replace("\"", "%22") + "\"") { UseShellExecute = false }); return true; } catch { return false; }
    }

    // ---- extensions (unpacked, from a folder; WebView2 cannot install from a web store)
    CoreWebView2 Any() { var t = cur != null && cur.View != null ? cur : tabs.FirstOrDefault(x => x.View != null); return t == null ? null : t.View.CoreWebView2; }
    async void Exts() {
        var w = Any(); if (!Extensions || w == null) { say(json.Serialize(new { t = "browser.exts", can = Extensions, cold = w == null, list = new object[0] })); return; }
        try { var l = await w.Profile.GetBrowserExtensionsAsync(); say(json.Serialize(new { t = "browser.exts", can = true, cold = false, list = l.Select(x => new { id = x.Id, name = x.Name, on = x.IsEnabled }).ToArray() })); }
        catch { say(json.Serialize(new { t = "browser.exts", can = false, cold = false, list = new object[0] })); }
    }
    async void Ext(string what, string id, bool on1) {
        var w = Any(); if (w == null) { if (cur != null && Blank(cur)) Go(cur, "about:blank"); say(json.Serialize(new { t = "toast", text = "Open a page in the browser first, then try again." })); return; }
        try {
            if (what == "add") {
                string dir = null; using (var f = new FolderBrowserDialog { Description = "Choose the extension's folder (the one with manifest.json in it)" }) if (f.ShowDialog(owner) == DialogResult.OK) dir = f.SelectedPath;
                if (dir == null) return; if (!File.Exists(Path.Combine(dir, "manifest.json"))) { say(json.Serialize(new { t = "toast", text = "That folder has no manifest.json, so it is not an unpacked extension." })); return; }
                var x = await w.Profile.AddBrowserExtensionAsync(dir); say(json.Serialize(new { t = "toast", text = "Added " + x.Name }));
            } else { var l = await w.Profile.GetBrowserExtensionsAsync(); var x = l.FirstOrDefault(e => e.Id == id); if (x != null) { if (what == "remove") await x.RemoveAsync(); else if (what == "toggle") await x.EnableAsync(on1); } }
        } catch (Exception x) { say(json.Serialize(new { t = "toast", text = "That extension could not be changed: " + x.Message })); }
        Exts();
    }

    // ---- what the page is told
    void Tell() { var line = "{\"t\":\"browser\",\"on\":" + (on ? "true" : "false") + ",\"n\":" + tabs.Count(t => !Blank(t)) + "}"; if (line != told) say(told = line); } // n: tabs with a page (for the bar's key)
    static string Secure(Tab t) {
        if (t == null || Blank(t)) return ""; if (t.Bad) return "bad"; var u = t.Going ?? t.Url; Uri x; if (!Uri.TryCreate(u, UriKind.Absolute, out x)) return "";
        return x.Scheme == "https" ? "https" : x.Scheme == "http" ? (x.IsLoopback ? "local" : "http") : x.Scheme == "file" ? "file" : "";
    }
    void TellTabs() {
        var c = cur; var w = c != null && c.View != null ? c.View.CoreWebView2 : null; bool back = false, fwd = false; try { if (w != null) { back = w.CanGoBack; fwd = w.CanGoForward; } } catch { }
        var line = json.Serialize(new { t = "browser.tabs", active = c == null ? 0 : c.Id, tabs = tabs.Select(x => new { id = x.Id, title = TitleOf(x), url = x.Going ?? x.Url, icon = x.Icon, busy = x.Busy || x.Making, audio = x.Audio, muted = x.Muted, asleep = x.View == null && !Blank(x) }).ToArray(),
            url = c == null ? "" : c.Going ?? c.Url, back, fwd, busy = c != null && (c.Busy || c.Making), secure = Secure(c), zoom = c == null ? 1 : c.Zoom, shield = Shielded(c), blocked = c == null ? 0 : c.Blocked, brave = Brave() != null, start = c != null && Blank(c), exts = Extensions, profile = own == null ? "shared" : "own" });
        if (line != toldTabs) say(toldTabs = line); Tell();
    }
    public void Again() { told = null; toldTabs = null; toldDl = null; Tell(); TellTabs(); TellDl(); Retell(); foreach (var a in asks) Card(a.Key, a.Value); }

    /// The page's own asks, besides GlassPane's {mode}, {room} and {focus}: tabs, the address bar, find, zoom, the shield, downloads, peeking, a
    /// confirm card's answer, extensions. True if it was one of them.
    public override bool Use(Dictionary<string, object> q) {
        if (base.Use(q)) return true; object v;
        if (q.TryGetValue("pick", out v)) { Pick(ById(v), true); return true; }
        if (q.TryGetValue("close", out v)) { Close(ById(v), false); return true; }
        if (q.ContainsKey("newtab")) { object u; NewTab(q.TryGetValue("url", out u) ? Address(u as string) : null); return true; }
        if (q.TryGetValue("nav", out v)) { Nav(v as string); return true; }
        if (q.TryGetValue("go", out v)) { var u = Address(v as string); if (u != null) { if (cur == null) NewTab(u); else { peek = false; Go(cur, u); Present(); Focus(); } } return true; }
        if (q.TryGetValue("zoom", out v)) { Zoom(v as string); return true; }
        if (q.TryGetValue("find", out v)) { Find(v as string ?? "", Num(q, "dir", -1, 1, 0)); return true; }
        if (q.TryGetValue("shield", out v)) { Shield(v is bool && (bool)v); return true; }
        if (q.TryGetValue("strip", out v)) { Shelf(v is bool && (bool)v); return true; }
        if (q.ContainsKey("dl")) { DlDo(Num(q, "dl", 0, int.MaxValue, 0), Str(q, "act", 10)); return true; }
        if (q.ContainsKey("brave")) { var u = cur == null ? null : cur.Going ?? cur.Url; if (Web(u) && !OpenBrave(u)) elsewhere(u); return true; }
        if (q.TryGetValue("peek", out v)) { Peek(v); return true; }
        if (q.TryGetValue("confirm", out v)) { object ok; Decide(v as string, q.TryGetValue("ok", out ok) && ok is bool && (bool)ok); return true; }
        if (q.TryGetValue("ext", out v)) { object o; Ext(v as string, Str(q, "id", 64), q.TryGetValue("on", out o) && o is bool && (bool)o); return true; }
        if (q.ContainsKey("exts")) { Exts(); return true; }
        if (q.TryGetValue("mute", out v)) { var t = ById(v); if (t != null && t.View != null) t.View.CoreWebView2.IsMuted = !t.View.CoreWebView2.IsMuted; return true; }
        if (q.TryGetValue("move", out v)) { Move(Num(q, "move", 0, int.MaxValue, 0), Num(q, "to", 0, 999, 0)); return true; }
        if (q.ContainsKey("reopen")) { Reopen(); return true; }
        return false;
    }

    // ---- Tiffany's tools (app/studio/browser.mjs), asked through the page as {t:'browser.do', rid, op, until, ...}. The rules at the top hold here.
    static readonly string[] Ops = { "read", "go", "click", "type", "snap", "tabs" };
    /// One tool call. read, click and type run page.js once in the page's isolated world, with only the fields each needs (and never "sure": only Decide
    /// says that, after you pressed the card). go only goes to web addresses or searches. snap takes the picture only after page.js's gate said yes.
    public async Task<string> Do(Dictionary<string, object> q) {
        var op = Str(q, "op", 10); if (Array.IndexOf(Ops, op) < 0) return Bad("op"); if (Stale(q)) return Bad("old"); Restore();
        if (op == "tabs") { var to = Num(q, "switch", 0, int.MaxValue, 0); if (to > 0) { var p = ById(to); if (p == null) return Bad("notab"); Pick(p, false); await Settled(p, 8000); } return TabList(); }
        if (op == "go") {
            var a = Address(Str(q, "url", 4000)); if (a == null || !Web(a)) return Bad("url");
            var t = Str(q, "tab", 8) == "new" || cur == null ? New(cur) : cur; Go(t, a); Pick(t, false); await Settled(t, 20000);
            return json.Serialize(new { ok = true, url = t.Going ?? t.Url, title = TitleOf(t), tab = t.Id, busy = t.Busy });
        }
        var tab = cur; if (op == "read" && q.ContainsKey("tab") && q["tab"] != null) { tab = ById(q["tab"]); if (tab == null) return Bad("notab"); }
        if (tab == null || Blank(tab)) return Bad("blank");
        if (tab.View == null && !tab.Making) await Make(tab, tab.Going ?? tab.Url); // a tab asleep since the restart wakes to be read
        for (int i = 0; i < 100 && !gone && (tab.Making || tab.View == null); i++) await Task.Delay(100);
        if (gone || tab.View == null || !tabs.Contains(tab)) return Bad("closed");
        await Settled(tab, 10000); if (!Web(tab.Url)) return Bad("notweb");
        var arg = new Dictionary<string, object>(); // only these, each checked: nothing else from the request reaches the page
        if (op == "read") { arg["max"] = Num(q, "max", 2000, 20000, 12000); arg["els"] = Num(q, "els", 10, 200, 120); }
        if (op == "click" || op == "type") arg["ref"] = Str(q, "ref", 12);
        if (op == "type") { arg["text"] = Str(q, "text", 4001); object en; arg["enter"] = q.TryGetValue("enter", out en) && en is bool && (bool)en; }
        if ((op == "click" || op == "type") && tab != cur) return Bad("away");
        var navs = tab.Navs; var r = await Hands(tab, op == "snap" ? "gate" : op, arg, op == "read" ? 12000 : 15000);
        if (op == "read") return r;
        var g = Parse(r);
        if (op == "click" || op == "type") return g != null && Is(g, "confirm") ? Hold(tab, op, arg, g) : await After(tab, r, g, navs);
        if (g == null || !(g.ContainsKey("ok") && g["ok"] is bool && (bool)g["ok"])) return r; // page.js said no (a bot check): no picture
        for (int i = 0; i < 20 && veiled && !gone; i++) await Task.Delay(50); if (!on || !box.Visible || tab != cur || tab.View == null || gone) return Bad("closed"); await Task.Delay(120); // just brought up: let it draw
        byte[] png; using (var s = new MemoryStream()) { await tab.View.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, s); png = s.ToArray(); }
        var again = Parse(await Hands(tab, "gate", new Dictionary<string, object>(), 5000)); if (again == null || !again.ContainsKey("ok")) return Bad("captcha"); // a bot check came up meanwhile: the picture is thrown away
        int pw, ph; var b64 = Shrink(png, Num(q, "size", 400, 1600, 1200), out pw, out ph);
        return json.Serialize(new { ok = true, image = b64, w = pw, h = ph, url = tab.Url, title = TitleOf(tab) });
    }
    Dictionary<string, object> Parse(string r) { try { return json.Deserialize<Dictionary<string, object>>(r); } catch { return null; } }
    static bool Is(Dictionary<string, object> g, string bad) { object b; return g.TryGetValue("bad", out b) && b as string == bad; }
    /// After a click or typing: where the page is now. A page that moved on under the script (a link, a sent form: the answer is lost with the old
    /// page, so it comes back lost, slow or garbled) counts as done.
    async Task<string> After(Tab t, string r, Dictionary<string, object> g, int navs) {
        if (g == null) return r; var moved = Is(g, "lost") || (Is(g, "page") || Is(g, "slow")) && t.Navs != navs; if (!moved && !g.ContainsKey("ok")) return r;
        await Task.Delay(250); await Settled(t, 8000); if (moved) { g.Remove("bad"); g["ok"] = true; g["moved"] = true; }
        g["url"] = t.Url; g["title"] = TitleOf(t); return json.Serialize(g);
    }
    async Task Settled(Tab t, int ms) { for (int i = 0; i < ms / 100 && !gone && (t.Busy || t.Making); i++) await Task.Delay(100); }
    string TabList() { return json.Serialize(new { ok = true, active = cur == null ? 0 : cur.Id, tabs = tabs.Select(x => new { id = x.Id, title = TitleOf(x), url = x.Going ?? x.Url, active = x == cur, asleep = x.View == null && !Blank(x) }).ToArray() }); }
    async Task<string> Hands(Tab t, string op, Dictionary<string, object> arg, int ms) {
        string src; try { src = File.ReadAllText(HandsFile).Trim().TrimEnd(';'); } catch (IOException) { return Bad("nofile"); } catch (UnauthorizedAccessException) { return Bad("nofile"); }
        return await InWorld(t, "(" + src + ")(" + json.Serialize(op) + "," + json.Serialize(arg) + ")", ms, op == "read" || op == "gate");
    }
    /// Runs a script in the tab's isolated world (made once per page, kept in t.World), so the page's own scripts never see it or the refs it keeps.
    /// again: only for looking (read, gate, find): if the page was replaced under it, once more in the new page's world. Never for a click or typing.
    async Task<string> InWorld(Tab t, string js, int ms, bool again) {
        for (int tries = 0; tries < 2; tries++) {
            if (t.View == null || gone) return Bad("closed"); var id = await World(t); if (id == 0) return Bad("page");
            var r = await Run(t.View.CoreWebView2, js, ms, id); if (r != Bad("lost") || !again || tries > 0) return r;
            await Settled(t, 5000); t.World = 0;
        }
        return Bad("page");
    }
    async Task<long> World(Tab t) {
        if (t.World != 0) return t.World; var w = t.View.CoreWebView2;
        try {
            var tree = Parse(await w.CallDevToolsProtocolMethodAsync("Page.getFrameTree", "{}")); var ft = tree == null ? null : tree["frameTree"] as Dictionary<string, object>; var fr = ft == null ? null : ft["frame"] as Dictionary<string, object>; var fid = fr == null ? null : fr["id"] as string; if (fid == null) return 0;
            var r = Parse(await w.CallDevToolsProtocolMethodAsync("Page.createIsolatedWorld", json.Serialize(new { frameId = fid, worldName = "tiffany" }))); if (r == null || !r.ContainsKey("executionContextId")) return 0;
            return t.World = Convert.ToInt64(r["executionContextId"], CultureInfo.InvariantCulture);
        } catch { return 0; }
    }

    // ---- the confirm card: pressing something that pays, orders or changes an account waits for you in the desktop
    /// page.js said this needs you: nothing was pressed. The card goes up in the panel (browser.js) with what and where; the engine is told to wait.
    string Hold(Tab t, string op, Dictionary<string, object> arg, Dictionary<string, object> g) {
        var b = new byte[12]; using (var rng = new RNGCryptoServiceProvider()) rng.GetBytes(b); var n = BitConverter.ToString(b).Replace("-", "").ToLowerInvariant(); object what, why;
        var a = new Ask { Tab = t, Op = op, Arg = arg, Url = t.Url, What = g.TryGetValue("what", out what) ? Convert.ToString(what) : "", Why = g.TryGetValue("why", out why) ? Convert.ToString(why) : "buy", Site = HostOf(t.Url) ?? "" };
        if (a.What.Length > 80) a.What = a.What.Substring(0, 80); asks[n] = a; Card(n, a); Expire(n);
        return json.Serialize(new { bad = "confirm", nonce = n, what = a.What, why = a.Why, site = a.Site, kind = op, wait = 120 });
    }
    void Card(string n, Ask a) { say(json.Serialize(new { t = "browser.confirm", nonce = n, what = a.What, why = a.Why, site = a.Site, kind = a.Op, typed = a.Op == "type" })); }
    async void Expire(string n) { await Task.Delay(120000); if (asks.ContainsKey(n)) Drop(n, "late"); }
    void Drop(string n, string why) { asks.Remove(n); say(json.Serialize(new { t = "browser.confirm", nonce = n, gone = true })); engine("{\"t\":\"browser.decided\",\"nonce\":" + json.Serialize(n) + ",\"ok\":false,\"r\":" + Bad(why) + "}"); }
    /// You pressed the card (only the desktop page sends this; the tabs' pages cannot message the desktop at all). Yes: the same thing is done, with
    /// sure, on the same page, if it is still there. Either way the engine hears what happened.
    async void Decide(string n, bool ok) {
        Ask a; if (n == null || !asks.TryGetValue(n, out a)) return; asks.Remove(n); say(json.Serialize(new { t = "browser.confirm", nonce = n, gone = true }));
        string r;
        if (!ok) r = Bad("no");
        else if (gone || !tabs.Contains(a.Tab) || a.Tab.View == null || a.Tab.Url != a.Url) r = Bad("moved");
        else { var arg = new Dictionary<string, object>(a.Arg); arg["sure"] = true; var navs = a.Tab.Navs; var raw = await Hands(a.Tab, a.Op, arg, 15000); r = await After(a.Tab, raw, Parse(raw), navs); }
        engine("{\"t\":\"browser.decided\",\"nonce\":" + json.Serialize(n) + ",\"ok\":" + (ok ? "true" : "false") + ",\"r\":" + r + "}");
    }

    /// Test hook (--dev): runs js in the current tab and saves a picture, unless a bot check is showing.
    public async Task<string> Test(string js, string png) {
        if (cur == null || cur.View == null) return "no tab"; var w = cur.View.CoreWebView2; var state = (on ? "shown " : "hidden ") + box.Bounds + " tabs " + tabs.Count + " profile " + (own == null ? w.Profile.ProfileName : "own") + " pid " + w.BrowserProcessId + " " + w.Source + " | " + w.DocumentTitle + " | ";
        var r = await w.ExecuteScriptAsync(js); var g = Parse(await Hands(cur, "gate", new Dictionary<string, object>(), 5000)); if (on && g != null && g.ContainsKey("ok")) using (var s = File.Create(png)) await w.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, s); return state + r;
    }
}

/// The blocker's list (studio/browser/block.txt) and the one question it answers: is this request for one of the big ad or tracking networks?
/// Kept apart and static so the test can check it on its own (tests/browser-test.mjs compiles it into a small program).
static class Blocker {
    static readonly HashSet<string> hosts = new HashSet<string>(StringComparer.OrdinalIgnoreCase); static readonly Dictionary<string, string> stands = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    static readonly List<KeyValuePair<string, Regex>> paths = new List<KeyValuePair<string, Regex>>(); static string[] filters = new string[0]; static string loaded;
    /// The patterns given to WebView2 (two a rule: with and without a port): only requests matching one even reach the browser's check, so ordinary
    /// requests pay nothing.
    public static string[] Filters { get { return filters; } }
    public static int Count { get { return hosts.Count + paths.Count; } }
    public static void Ensure(string file) { if (loaded == file) return; loaded = file; try { Load(File.ReadAllLines(file)); } catch { Load(new string[0]); } }
    public static void Load(IEnumerable<string> lines) {
        hosts.Clear(); stands.Clear(); paths.Clear(); var f = new List<string>();
        foreach (var raw in lines) {
            var l = raw ?? ""; var hash = l.IndexOf('#'); if (hash >= 0) l = l.Substring(0, hash); l = l.Trim(); if (l.Length == 0) continue;
            string stand = null; var eq = l.IndexOf('='); if (eq > 0) { stand = l.Substring(eq + 1).Trim(); l = l.Substring(0, eq).Trim(); }
            var slash = l.IndexOf('/'); var host = (slash < 0 ? l : l.Substring(0, slash)).ToLowerInvariant().Trim('.');
            if (!Regex.IsMatch(host, "^[a-z0-9-]+(\\.[a-z0-9-]+)+$")) continue;
            if (slash < 0) { hosts.Add(host); if (!string.IsNullOrEmpty(stand)) stands[host] = stand; f.Add("*" + host + "/*"); f.Add("*" + host + ":*"); } // with or without a port
            else { var p = l.Substring(slash); if (p.Length < 2) continue; paths.Add(new KeyValuePair<string, Regex>(host, new Regex("^" + Regex.Escape(p).Replace("\\*", "[^/]+") + (p.EndsWith("/") ? "" : "($|/)"), RegexOptions.IgnoreCase))); f.Add("*" + host + p + "*"); f.Add("*" + host + ":*" + p + "*"); }
        }
        filters = f.Distinct().ToArray();
    }
    /// The rule this request falls under, or null. top: the host of the page it is for: nothing within that page's own site is ever blocked.
    public static string Hit(string url, string top, out string stand) {
        stand = null; Uri u; if (url == null || !Uri.TryCreate(url, UriKind.Absolute, out u)) return null;
        var s = u.Scheme; if (s != "http" && s != "https" && s != "ws" && s != "wss") return null;
        var h = u.Host.ToLowerInvariant().TrimEnd('.'); if (h.Length == 0) return null;
        if (!string.IsNullOrEmpty(top) && Site(h) == Site(top)) return null;
        for (var d = h; d.Length > 0; ) { if (hosts.Contains(d)) { stands.TryGetValue(d, out stand); return d; } var i = d.IndexOf('.'); if (i < 0) break; d = d.Substring(i + 1); }
        foreach (var p in paths) if ((h == p.Key || h.EndsWith("." + p.Key)) && p.Value.IsMatch(u.AbsolutePath)) return p.Key + " " + p.Value;
        return null;
    }
    static readonly HashSet<string> Second = new HashSet<string>("co com net org gov ac edu ltd plc me ne or go gv mil nic sch".Split(' '));
    /// A host's site, roughly the way browsers mean it: example.com for www.example.com, example.co.uk for shop.example.co.uk.
    public static string Site(string h) {
        if (string.IsNullOrEmpty(h)) return ""; h = h.ToLowerInvariant().TrimEnd('.'); if (Regex.IsMatch(h, "^[\\d.]+$") || h.Contains(":")) return h;
        var p = h.Split('.'); if (p.Length <= 2) return h; var n = p[p.Length - 1].Length == 2 && Second.Contains(p[p.Length - 2]) ? 3 : 2; return string.Join(".", p, p.Length - n, n);
    }
    /// Tiny stand-ins for two script loaders, so a page that waits for them (a link that only moves on once its tracking is sent) still works.
    public static string Stand(string name) { return name == "ga" ? GA : name == "gtm" ? GTM : ""; }
    const string GA = "(function(){var q=(window.ga&&window.ga.q)||[];function cb(a){for(var i=a.length-1;i>=0;i--){var o=a[i];if(o&&typeof o==='object'&&typeof o.hitCallback==='function'){try{setTimeout(o.hitCallback,1)}catch(e){}return}}}var ga=function(){cb(arguments)};ga.create=function(){return{get:function(){},set:function(){},send:function(){cb(arguments)}}};ga.getByName=function(){return null};ga.getAll=function(){return[]};ga.remove=function(){};ga.loaded=true;window.ga=ga;window.GoogleAnalyticsObject='ga';for(var i=0;i<q.length;i++)cb(q[i])})();";
    const string GTM = "(function(){var d=window.dataLayer=window.dataLayer||[];function f(o){try{if(!o)return;if(typeof o.eventCallback==='function')setTimeout(o.eventCallback,1);else if(o[0]==='event'&&o[2]&&typeof o[2].event_callback==='function')setTimeout(o[2].event_callback,1)}catch(e){}}for(var i=0;i<d.length;i++)f(d[i]);d.push=function(){for(var i=0;i<arguments.length;i++)f(arguments[i]);return Array.prototype.push.apply(this,arguments)};window.google_tag_manager=window.google_tag_manager||{};})();";
}
