// The launcher's side of the shell: every app Start would show (desktop apps from both Start Menu folders, and Store apps),
// each with a picture, starting any of them with no Explorer, and telling the screen when apps are installed or removed.
//
//   apps.list   {icons:"data"?}    the list (pictures as files under data\shell\icons; "data" puts them in the answer instead)
//   apps.icon   {app}              one app's picture, as a data: address (app = the id from the list; "id" is the pipe's own request number)
//   apps.launch {app | path, args?} starts it (Launcher.cs); answers {id, how, pid} once Windows says (pid 0 if it gives none), or
//                                  {id, how, pid: 0, pending: true} if it is still starting after a second: then apps.launched says how it went
//   event apps.launched {app, from, how, ok, pid, error, seen, ms}   how every start went (see Launcher.cs)
//                                  Ones the screen opens itself answer {id, handled}: "files" (File Explorer, This PC), "run" (the Run box),
//                                  "calc", "clock" and "snip" (Workstation's own Calculator, Clock and Screen snip: OwnApps.cs)
//   apps.refresh                   reads the list again now
//   apps.kind {what}               for checks: the Store app that opens it {appId, needsExplorer, cantShow: why it can't open now, or null}
//   apps.own {what}                for checks: Workstation's own stand-in for a link or app id ({handled, page, name, now}: now
//                                  false while Explorer is the desktop, when Windows opens it), or null (Activate.cs)
//   apps.scan                      for checks: the list made by hand (Start Menu folders + Store packages), as used if the folder fails
//   event apps.changed {why, added, removed, count}   why: "installed", "removed", "changed" or "icons" (new pictures ready)
//
// Where the list comes from: the shell's own Applications folder (shell:AppsFolder), the same list Start shows. It is part of
// Windows' shell library, not of Explorer, so it works with no Explorer running. Shortcuts the folder hasn't caught up with yet
// are added from the Start Menu folders themselves, and if the folder can't be read at all, the whole list is made by hand from
// the Start Menu folders and the installed Store packages.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Xml;
using Microsoft.Win32;
using A = AppsNative;

class App {
    public string id, name, kind, aumid, target, args, link, folder, package, special, stamp, icon, from; public bool minor;
    /// What the screen gets: only the fields that have something in them, so the list stays small.
    public Dictionary<string, object> Public(bool data) {
        var d = new Dictionary<string, object> { { "id", id }, { "name", name }, { "kind", kind } };
        Put(d, "aumid", aumid); Put(d, "target", target); Put(d, "args", args); Put(d, "link", link); if (folder != null) d["folder"] = folder; /* "" means the top of Start */ Put(d, "package", package); Put(d, "special", special); Put(d, "from", from);
        if (minor) d["minor"] = true;
        if (icon != null && File.Exists(icon)) d["icon"] = data ? AppIcons.DataUrl(icon) : icon;
        return d;
    }
    static void Put(Dictionary<string, object> d, string k, string v) { if (!string.IsNullOrEmpty(v)) d[k] = v; }
}

class Apps : IShellPart {
    public string Name { get { return "apps"; } }
    public static Apps Current;
    ShellContext ctx; volatile List<App> list = new List<App>(); volatile string source = "", trouble; long took;
    readonly ManualResetEvent ready = new ManualResetEvent(false); readonly AutoResetEvent again = new AutoResetEvent(false);
    readonly List<FileSystemWatcher> watchers = new List<FileSystemWatcher>(); Timer later; volatile bool stopping; Thread packageWatch;
    static readonly Regex MINOR = new Regex(@"uninstall|readme|release notes|^https?:", RegexOptions.IgnoreCase); /* the same ones the screen leaves out today */

    public void Start(ShellContext c) {
        ctx = c; Current = this;
        var t = new Thread(Work) { IsBackground = true, Name = "apps", Priority = ThreadPriority.BelowNormal }; t.SetApartmentState(ApartmentState.STA); t.Start();
        foreach (var root in Roots()) Watch(root.Item1);
        packageWatch = new Thread(WatchPackages) { IsBackground = true, Name = "apps: packages" }; packageWatch.Start();
    }
    public void Stop() { stopping = true; foreach (var w in watchers) try { w.Dispose(); } catch { } again.Set(); }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "apps.list": {
                var data = Q.S(q, "icons") == "data";
                answer = Task.Run(() => { /* off the desktop's thread: the very first ask waits while the list is first read, and pictures inside take a while */
                    ready.WaitOne(8000); var l = list;
                    return (object)new Dictionary<string, object> { { "source", source }, { "ready", ready.WaitOne(0) }, { "ms", took }, { "count", l.Count }, { "trouble", trouble }, { "apps", l.Select(a => a.Public(data)).ToList() } };
                });
                return true;
            }
            case "apps.icon": {
                var a = Find(Q.S(q, "app")); if (a == null) throw new InvalidOperationException("no app " + Q.S(q, "app"));
                var f = a.icon != null && File.Exists(a.icon) ? a.icon : AppIcons.Make(a, true);
                answer = new { id = a.id, png = f == null ? null : AppIcons.DataUrl(f) }; return true;
            }
            case "apps.launch": answer = Launch(Q.S(q, "app"), Q.S(q, "path"), Q.S(q, "args")); return true;
            case "apps.refresh": again.Set(); answer = true; return true;
            case "launcher.test.seen": if (!ctx.Test) throw new InvalidOperationException("checks only (test mode)"); answer = LaunchSeen.Test(q); return true;
            case "apps.kind": { var w = Q.S(q, "what"); var id = Launcher.AppIdFor(w); answer = new { appId = id, needsExplorer = id != null && StoreKind.NeedsExplorer(id), cantShow = Launcher.CantShow(w) }; return true; } /* pure, for checks: is it an older Store app that only shows with Explorer (Activate.cs) */
            case "apps.own": { var o = OwnLinks.For(Q.S(q, "what")); answer = o == null ? null : new { handled = o.handled, page = o.page, name = o.name, now = Launcher.OwnFor(Q.S(q, "what")) != null }; return true; } /* pure, for checks: what of ours opens this link or app (Activate.cs) */
            case "apps.scan": { /* for checks: the list made by hand, the way it would be if Windows' Applications folder failed */
                string src; var l = Read(out src, true);
                answer = new Dictionary<string, object> { { "source", src }, { "count", l.Count }, { "apps", l.Select(a => a.Public(false)).ToList() } }; return true;
            }
        }
        return false;
    }

    /// The list as it is now, and waiting (up to ms) for its first reading: for the bar's pins (BarPins.cs).
    public List<App> All { get { return list; } }
    public bool Ready(int ms) { return ready.WaitOne(ms); }
    /// By its id, or by its shortcut's own path (what Tiffany has for a shortcut Windows' Start list hasn't caught up with yet).
    public App Find(string id) { if (string.IsNullOrEmpty(id)) return null; var l = list; return l.FirstOrDefault(a => a.id == id) ?? l.FirstOrDefault(a => string.Equals(a.id, id, StringComparison.OrdinalIgnoreCase)) ?? l.FirstOrDefault(a => a.link != null && string.Equals(a.link, id, StringComparison.OrdinalIgnoreCase)); }

    // ---- reading the list, on its own thread (the shell's objects want a single-threaded apartment)
    void Work() {
        bool first = true;
        while (!stopping) {
            try {
                var sw = System.Diagnostics.Stopwatch.StartNew(); string src; var fresh = Read(out src); sw.Stop();
                var old = list; list = fresh; source = src; took = sw.ElapsedMilliseconds; trouble = null; ready.Set();
                if (!first) Tell(old, fresh);
                Core.Log("apps: " + fresh.Count + " from " + src + " in " + took + " ms");
                var made = AppIcons.MakeAll(fresh, () => stopping);
                if (fresh.Count > 3) AppIcons.Prune(fresh);
                if (made > 0) { Core.Log("apps: " + made + " new pictures"); ctx.Post(() => ctx.Say("apps.changed", new { why = "icons", added = new object[0], removed = new object[0], count = fresh.Count })); }
            } catch (Exception x) { trouble = x.Message; Core.Log("apps: " + x); ready.Set(); }
            first = false; again.WaitOne();
            if (!stopping) Thread.Sleep(1500); /* let a whole install land (and Windows' own list catch up) before reading again */
            while (again.WaitOne(0)) { }
        }
    }

    void Tell(List<App> old, List<App> fresh) {
        var was = new HashSet<string>(old.Select(a => a.id)); var now = new HashSet<string>(fresh.Select(a => a.id));
        var added = fresh.Where(a => !was.Contains(a.id)).Select(a => new { a.id, a.name }).ToList(); var removed = old.Where(a => !now.Contains(a.id)).Select(a => new { a.id, a.name }).ToList();
        var before = new Dictionary<string, App>(); foreach (var o in old) before[o.id] = o;
        var renamed = fresh.Any(a => { App o; return before.TryGetValue(a.id, out o) && (o.name != a.name || o.folder != a.folder || o.link != a.link); });
        if (added.Count == 0 && removed.Count == 0 && !renamed) return;
        var why = added.Count > 0 ? "installed" : removed.Count > 0 ? "removed" : "changed";
        ctx.Post(() => ctx.Say("apps.changed", new { why, added, removed, count = fresh.Count }));
    }

    /// The whole list, sorted by name. Tries Windows' own Applications folder first.
    /// Shortcuts Windows' own list left out the first time it was read (uninstallers, broken ones, doubles): Start hides them on
    /// purpose, so they stay out. A shortcut that is new or changed after that is added if Windows' list hasn't caught up.
    readonly HashSet<string> hiddenByWindows = new HashSet<string>(StringComparer.OrdinalIgnoreCase); bool hiddenKnown;

    public List<App> Read(out string src, bool byHand = false) {
        var all = new List<App>(); src = "appsfolder";
        if (!byHand) try { all = FromAppsFolder(); } catch (Exception x) { Core.Log("apps: the Applications folder could not be read: " + x.Message); }
        if (all.Count < 3) {
            src = "scan"; all = new List<App>(); try { all.AddRange(FromPackages()); } catch (Exception x) { Core.Log("apps: Store packages: " + x.Message); }
        }
        var have = new HashSet<string>(all.Where(a => a.link != null).Select(a => a.link), StringComparer.OrdinalIgnoreCase);
        var ids = new HashSet<string>(all.Select(a => a.id), StringComparer.OrdinalIgnoreCase);
        var targets = new HashSet<string>(all.Where(a => a.target != null).Select(a => a.target + "|" + a.args), StringComparer.OrdinalIgnoreCase);
        int extra = 0; var learn = src == "appsfolder" && !hiddenKnown && !byHand;
        foreach (var a in FromStartMenu(have)) {
            if (have.Contains(a.link) || ids.Contains(a.id) || targets.Contains(a.target + "|" + a.args)) continue; /* already there, maybe by another shortcut */
            if (src == "appsfolder" && !InTestFolder(a.link)) { var key = a.link + "|" + a.stamp; if (learn) { hiddenByWindows.Add(key); continue; } if (hiddenByWindows.Contains(key)) continue; }
            a.from = "startmenu"; all.Add(a); ids.Add(a.id); targets.Add(a.target + "|" + a.args); extra++;
        }
        if (learn) hiddenKnown = true;
        if (extra > 0 && src == "appsfolder") src = "appsfolder+startmenu";
        foreach (var a in all) { a.minor = MINOR.IsMatch(a.name + " " + a.id) || a.target != null && MINOR.IsMatch(a.target); a.special = Special(a); a.icon = AppIcons.FileFor(a); }
        all.AddRange(OwnApps.Missing(all).ToList()); /* Calculator, Clock and Screen snip of our own (OwnApps.cs) */
        var by = System.Globalization.CultureInfo.CurrentCulture.CompareInfo; /* "On-Screen" before "OneNote", as the screen sorts */
        return all.OrderBy(a => a.name, Comparer<string>.Create((x, y) => by.Compare(x, y, System.Globalization.CompareOptions.IgnoreCase | System.Globalization.CompareOptions.StringSort))).ThenBy(a => a.id, StringComparer.Ordinal).ToList();
    }

    /// Start's own list: one item per app, with its app id, name, shortcut and Store package.
    static List<App> FromAppsFolder() {
        var all = new List<App>(); var folder = A.Item("shell:AppsFolder"); if (folder == null) throw new InvalidOperationException("no Applications folder");
        IntPtr pe = IntPtr.Zero; A.IEnumShellItems en = null;
        try {
            var bh = A.BHID_EnumItems; var ie = A.IID_IEnumShellItems; var hr = folder.BindToHandler(IntPtr.Zero, ref bh, ref ie, out pe);
            if (hr != 0) throw new InvalidOperationException("the Applications folder would not list its items (0x" + hr.ToString("X8") + ")");
            en = (A.IEnumShellItems)Marshal.GetObjectForIUnknown(pe);
            A.IShellItem it; uint got;
            while (en.Next(1, out it, out got) == 0 && got == 1) {
                try {
                    var i2 = (A.IShellItem2)it; var id = A.Name(it, A.SIGDN_PARENTRELATIVEPARSING); if (string.IsNullOrEmpty(id)) continue;
                    var a = new App { id = id, name = A.Name(it, A.SIGDN_NORMALDISPLAY) ?? id };
                    a.package = A.Str(i2, A.PackageFamilyName);
                    if (!string.IsNullOrEmpty(a.package)) { a.kind = "store"; a.aumid = A.Str(i2, A.AppId) ?? id; a.target = a.aumid; a.stamp = A.Str(i2, A.PackageFullName); }
                    else {
                        a.kind = "desktop"; a.aumid = Explicit(A.Str(i2, A.AppId));
                        a.link = A.PathProp(i2, A.BestShortcut); a.target = A.Str(i2, A.LinkTarget); a.args = A.Str(i2, A.LinkArguments);
                        a.folder = StartFolder(a.link) ?? A.Str(i2, A.SuiteName);
                        a.stamp = Stamp(a.link) + Stamp(a.target);
                    }
                    all.Add(a);
                } finally { A.Free(it); }
            }
        } finally { A.Free(en); if (pe != IntPtr.Zero) Marshal.Release(pe); A.Free(folder); }
        return all;
    }

    /// The Start Menu folders: everyone's and yours (and, for checks only, a test folder).
    static IEnumerable<Tuple<string, string>> Roots() {
        var r = new List<Tuple<string, string>>();
        foreach (var f in new[] { Environment.SpecialFolder.CommonStartMenu, Environment.SpecialFolder.StartMenu }) { var d = Environment.GetFolderPath(f); if (!string.IsNullOrEmpty(d) && Directory.Exists(d)) r.Add(Tuple.Create(d, Path.Combine(d, "Programs"))); }
        var t = TestFolder; if (t != null && Directory.Exists(t)) r.Add(Tuple.Create(t, t));
        return r;
    }
    /// Checks can't add shortcuts to your real Start Menu, so in test mode a folder named by WS_SHELL_TEST_STARTMENU counts as a third one.
    static string TestFolder { get { var t = Environment.GetEnvironmentVariable("WS_SHELL_TEST_STARTMENU"); return Core.Test && !string.IsNullOrEmpty(t) ? Path.GetFullPath(t).TrimEnd('\\') : null; } }
    static bool InTestFolder(string link) { var t = TestFolder; return t != null && link != null && link.StartsWith(t + "\\", StringComparison.OrdinalIgnoreCase); }

    /// The folder an app sits in on Start ("" for the top level), from where its shortcut is.
    static string StartFolder(string link) {
        if (string.IsNullOrEmpty(link)) return null;
        foreach (var r in Roots()) foreach (var b in new[] { r.Item2, r.Item1 }) {
            var root = b.TrimEnd('\\') + "\\"; if (!link.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;
            var d = Path.GetDirectoryName(link.Substring(root.Length)); return d ?? "";
        }
        return null;
    }

    static string Stamp(string file) { try { return !string.IsNullOrEmpty(file) && File.Exists(file) ? File.GetLastWriteTimeUtc(file).Ticks.ToString() : ""; } catch { return ""; } }

    /// Every shortcut in the Start Menu folders, read by hand. Startup-folder items are not apps on Start.
    static List<App> FromStartMenu(HashSet<string> skip) {
        var all = new List<App>();
        foreach (var r in Roots()) {
            IEnumerable<string> files; try { files = Directory.EnumerateFiles(r.Item1, "*.*", SearchOption.AllDirectories).ToList(); } catch (Exception x) { Core.Log("apps: " + r.Item1 + ": " + x.Message); continue; }
            foreach (var f in files) {
                var ext = Path.GetExtension(f).ToLowerInvariant(); if (ext != ".lnk" && ext != ".url") continue;
                var rel = StartFolder(f) ?? ""; if (rel.Equals("Startup", StringComparison.OrdinalIgnoreCase) || rel.StartsWith("Startup\\", StringComparison.OrdinalIgnoreCase)) continue;
                try { if ((File.GetAttributes(f) & FileAttributes.Hidden) != 0) continue; } catch { continue; }
                if (skip.Contains(f)) continue; var a = FromShortcut(f); if (a != null) all.Add(a); /* only shortcuts Windows' list did not already name are read */
            }
        }
        return all;
    }

    /// One shortcut file as an app. Its id is the one Windows would give it where that can be worked out (the shortcut's own
    /// app id, or its program's path under a known folder), else the shortcut's own path.
    public static App FromShortcut(string f) {
        var it = A.Item(f); if (it == null) return null;
        try {
            var i2 = (A.IShellItem2)it; var a = new App { kind = "desktop", link = f, name = A.Name(it, A.SIGDN_NORMALDISPLAY) ?? Path.GetFileNameWithoutExtension(f) };
            if (a.name.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase) || a.name.EndsWith(".url", StringComparison.OrdinalIgnoreCase)) a.name = a.name.Substring(0, a.name.Length - 4);
            a.target = A.Str(i2, A.LinkTarget); a.args = A.Str(i2, A.LinkArguments); a.aumid = Explicit(A.Str(i2, A.AppId));
            if (a.target == null && f.EndsWith(".url", StringComparison.OrdinalIgnoreCase)) a.target = UrlOf(f);
            a.id = a.aumid ?? (string.IsNullOrEmpty(a.args) ? KnownFolderId(a.target) : null) ?? f;
            a.folder = StartFolder(f) ?? ""; a.stamp = Stamp(f) + Stamp(a.target);
            return a;
        } catch { return null; } finally { A.Free(it); }
    }

    /// An app id the app chose itself ("Chrome", "MSEdge"), not one Windows made up from a path.
    static string Explicit(string id) {
        if (string.IsNullOrEmpty(id) || id.StartsWith("{") || id.StartsWith("Microsoft.AutoGenerated.", StringComparison.OrdinalIgnoreCase) || id.Contains(":\\") || id.StartsWith("\\\\") || id.Contains("://")) return null;
        return id;
    }

    static string UrlOf(string f) { try { foreach (var l in File.ReadAllLines(f)) if (l.StartsWith("URL=", StringComparison.OrdinalIgnoreCase)) return l.Substring(4).Trim(); } catch { } return null; }

    /// Windows names a desktop app by its program's path, with a known folder written as its GUID ("{1AC14E77-...}\cmd.exe").
    static readonly string[][] KNOWN = {
        new[] { "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}", Environment.GetFolderPath(Environment.SpecialFolder.System) },
        new[] { "{D65231B0-B2F1-4857-A4CE-A8E7C6EA7D27}", Environment.GetFolderPath(Environment.SpecialFolder.SystemX86) },
        new[] { "{6D809377-6AF0-444B-8957-A3773F02200E}", Environment.GetEnvironmentVariable("ProgramW6432") ?? Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles) },
        new[] { "{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}", Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86) },
        new[] { "{F38BF404-1D43-42F2-9305-67DE0B28FC23}", Environment.GetFolderPath(Environment.SpecialFolder.Windows) },
        new[] { "{F1B32785-6FBA-4FCF-9D55-7B8E7F157091}", Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData) },
    };
    static string KnownFolderId(string target) {
        if (string.IsNullOrEmpty(target) || !Path.IsPathRooted(target)) return target;
        foreach (var k in KNOWN) { var root = (k[1] ?? "").TrimEnd('\\') + "\\"; if (root.Length > 3 && target.StartsWith(root, StringComparison.OrdinalIgnoreCase)) return k[0] + "\\" + target.Substring(root.Length); }
        return target;
    }

    /// Store apps read by hand, for when the Applications folder can't be: each installed package's own description of its apps.
    static List<App> FromPackages() {
        var all = new List<App>();
        using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages")) {
            if (k == null) return all;
            foreach (var full in k.GetSubKeyNames()) {
                try {
                    string root; using (var p = k.OpenSubKey(full)) root = p == null ? null : p.GetValue("PackageRootFolder") as string;
                    var man = root == null ? null : Path.Combine(root, "AppxManifest.xml"); if (man == null || !File.Exists(man)) continue;
                    var parts = full.Split('_'); if (parts.Length < 5) continue; var family = parts[0] + "_" + parts[parts.Length - 1];
                    var x = new XmlDocument(); x.Load(man); var ns = new XmlNamespaceManager(x.NameTable); ns.AddNamespace("m", x.DocumentElement.NamespaceURI);
                    foreach (XmlElement app in x.SelectNodes("//m:Applications/m:Application", ns)) {
                        XmlElement ve = null; foreach (XmlNode c in app.ChildNodes) if (c is XmlElement && c.LocalName == "VisualElements") ve = (XmlElement)c;
                        if (ve == null || ve.GetAttribute("AppListEntry") == "none") continue;
                        var appId = app.GetAttribute("Id"); var aumid = family + "!" + appId;
                        all.Add(new App { id = aumid, aumid = aumid, target = aumid, kind = "store", package = family, stamp = full, name = Resource(full, parts[0], ve.GetAttribute("DisplayName")) ?? appId });
                    }
                } catch { }
            }
        }
        return all;
    }

    /// A Store app's name is often a pointer into its own text resources ("ms-resource:AppName"); Windows looks it up.
    static string Resource(string full, string name, string v) {
        if (string.IsNullOrEmpty(v) || !v.StartsWith("ms-resource:", StringComparison.OrdinalIgnoreCase)) return v;
        var r = v.Substring(12); var tries = r.StartsWith("//") ? new[] { "ms-resource:" + r } : r.StartsWith("/") ? new[] { "ms-resource://" + name + r } : new[] { "ms-resource://" + name + "/Resources/" + r, "ms-resource://" + name + "/" + r };
        foreach (var t in tries) { var s = new StringBuilder(512); if (A.SHLoadIndirectString("@{" + full + "?" + t + "}", s, s.Capacity, IntPtr.Zero) == 0 && s.Length > 0) return s.ToString(); }
        return null;
    }

    /// Items that are not programs but places or boxes the screen shows itself: File Explorer means Files, Run means the Run box.
    public static string Special(App a) {
        var t = (a.target ?? "").ToUpperInvariant();
        if (a.id == "Microsoft.Windows.Explorer" || t == "::{52205FD8-5DFB-447D-801A-D0B52F2E83E1}" || t.EndsWith("\\EXPLORER.EXE") && string.IsNullOrEmpty(a.args)) return "files";
        if (a.id == "Microsoft.Windows.Shell.RunDialog" || t == "::{2559A1F3-21D7-11D4-BDAF-00C04F60B9F0}") return "run";
        return OwnApps.Special(a); /* Windows' Calculator and Clock open ours: theirs can't show without Explorer */
    }

    // ---- watching for installs and removals
    void Watch(string dir) {
        try {
            var w = new FileSystemWatcher(dir) { IncludeSubdirectories = true, NotifyFilter = NotifyFilters.FileName | NotifyFilters.DirectoryName | NotifyFilters.LastWrite };
            FileSystemEventHandler on = (s, e) => Soon(); w.Created += on; w.Deleted += on; w.Changed += on; w.Renamed += (s, e) => Soon(); w.Error += (s, e) => Soon();
            w.EnableRaisingEvents = true; watchers.Add(w);
        } catch (Exception x) { Core.Log("apps: cannot watch " + dir + ": " + x.Message); }
    }
    /// Many files change during one install: read again once things go quiet for a moment.
    void Soon() { if (stopping) return; lock (again) { if (later == null) later = new Timer(_ => again.Set()); later.Change(1000, Timeout.Infinite); } }

    /// Store installs and removals: Windows' package list for this account changes (only watched, never written).
    void WatchPackages() {
        const string KEY = @"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages";
        try {
            using (var k = Registry.CurrentUser.OpenSubKey(KEY)) using (var ev = new AutoResetEvent(false)) {
                if (k == null) return;
                while (!stopping) {
                    if (A.RegNotifyChangeKeyValue(k.Handle.DangerousGetHandle(), false, 1 /* REG_NOTIFY_CHANGE_NAME */, ev.SafeWaitHandle.DangerousGetHandle(), true) != 0) return;
                    ev.WaitOne(); if (!stopping) Soon();
                }
            }
        } catch (Exception x) { Core.Log("apps: cannot watch Store packages: " + x.Message); }
    }

    // ---- starting apps
    public object Launch(string id, string path, string args, string from = "apps") {
        App a = null;
        if (!string.IsNullOrEmpty(path)) {
            if (!File.Exists(path) && !Directory.Exists(path)) throw new InvalidOperationException("not found: " + path);
            if (Directory.Exists(path)) return new { id = path, handled = "files", path, pid = 0 }; /* a folder opens in Workstation's Files */
            a = path.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase) || path.EndsWith(".url", StringComparison.OrdinalIgnoreCase) ? FromShortcut(path) : null;
            if (a == null) a = new App { id = path, name = Path.GetFileNameWithoutExtension(path), kind = "desktop", target = path };
            else a.link = path;
        } else {
            a = Find(id);
            if (a == null && id != null && id.Contains("!")) a = new App { id = id, kind = "store", aumid = id, target = id }; /* a Store app id the list hasn't seen */
            if (a == null && id != null && id.IndexOf(':') == 1 && (File.Exists(id) || Directory.Exists(id))) return Launch(null, id, args, from); /* a shortcut, program or folder by its path (Tiffany's list) */
            if (a == null) throw new InvalidOperationException("no app " + id);
        }
        if (a.special != null) return new { id = a.id, handled = a.special, pid = 0 }; /* the screen opens its own Files or Run box */
        if (!Core.ExplorerIsDesktop()) { var own = OwnLinks.Place(a.id) ?? OwnLinks.Place(a.target) ?? OwnLinks.Place((a.target ?? "") + " " + (a.args ?? ""));
            if (own != null) { Core.Log("launch " + from + ": " + a.name + " opens ours (" + own.handled + (own.page != null ? " " + own.page : "") + "): it is Explorer's own window"); return new Dictionary<string, object> { { "id", a.id }, { "handled", own.handled }, { "pid", 0 }, { "page", own.page }, { "path", own.handled == "files" ? own.page : null }, { "own", own.name } }; } } /* Control Panel, Windows Tools: never explorer.exe */
        /* Started on a thread of its own (Launcher.cs): a Store app can keep Windows' call waiting for half a minute with no Explorer */
        var j = new LaunchJob { app = a.id, from = from };
        Task<LaunchJob> t;
        if (a.kind == "store") {
            var why = Launcher.CantShow(a.aumid ?? a.id, a.name); if (why != null) throw new InvalidOperationException(why); /* at once: Windows would start it hidden and fail 45 s later */
            j.family = a.package ?? Launcher.FamilyFor(a.aumid ?? a.id);
            t = Launcher.RunSome(j, Launcher.StoreStep(a.aumid ?? a.id, args), Launcher.AppsFolderStep(a.id, args));
        } else {
            var file = a.link ?? a.target; var fileArgs = a.link != null ? (string.IsNullOrEmpty(args) ? null : args) : Join(a.args, args);
            var steps = new List<LaunchStep>();
            if (!string.IsNullOrEmpty(file) && !file.StartsWith("::")) steps.Add(Launcher.ShellStep(a.link != null ? "shortcut" : "program", file, fileArgs));
            steps.Add(Launcher.AppsFolderStep(a.id, args)); /* only with Explorer: without it Windows says "Class not registered" */
            t = Launcher.RunSome(j, steps.ToArray());
        }
        var name = a.name;
        return t.ContinueWith(done => Answer(done.Result, name));
    }
    /// The answer to a start: how it went if that is known yet, or that it is under way (the outcome follows as apps.launched).
    public static object Answer(LaunchJob j, string name) {
        bool known, ok; int pid; string how, why; j.Snap(out known, out ok, out pid, out how, out why);
        if (known && !ok) throw new InvalidOperationException("could not start " + name + ": " + why);
        if (!known) return new Dictionary<string, object> { { "id", j.app }, { "how", how }, { "pid", 0 }, { "pending", true } };
        return new Dictionary<string, object> { { "id", j.app }, { "how", how }, { "pid", pid } };
    }
    static string Join(string a, string b) { return string.IsNullOrEmpty(a) ? b : string.IsNullOrEmpty(b) ? a : a + " " + b; }

    public static string Home { get { return Environment.GetFolderPath(Environment.SpecialFolder.UserProfile); } }
}

/// App pictures: made once with Windows' own picture maker for shell items, kept as PNG files under data\shell\icons and made
/// again only when the app changes (its shortcut or program, or a new version of its Store package).
static class AppIcons {
    public const int SIZE = 64;
    public static string Dir { get { return Path.Combine(Core.Dir, "icons"); } }

    public static string FileFor(App a) {
        using (var h = SHA1.Create()) {
            var b = h.ComputeHash(Encoding.UTF8.GetBytes(a.id + "|" + a.link + "|" + a.stamp + "|" + SIZE));
            return Path.Combine(Dir, BitConverter.ToString(b, 0, 10).Replace("-", "").ToLowerInvariant() + ".png");
        }
    }

    /// Makes every missing picture. Returns how many were made.
    public static int MakeAll(List<App> all, Func<bool> stop) {
        int made = 0;
        foreach (var a in all) { if (stop()) break; if (a.icon == null || File.Exists(a.icon)) continue; if (Make(a, false) != null) made++; }
        return made;
    }

    /// Pictures of apps that are gone (or of an older version) are thrown away, a day after they were made.
    public static void Prune(List<App> all) {
        try {
            if (!Directory.Exists(Dir)) return; var keep = new HashSet<string>(all.Where(a => a.icon != null).Select(a => a.icon), StringComparer.OrdinalIgnoreCase);
            foreach (var f in Directory.GetFiles(Dir, "*.png")) if (!keep.Contains(f) && (DateTime.UtcNow - File.GetLastWriteTimeUtc(f)).TotalDays > 1) try { File.Delete(f); } catch { }
        } catch { }
    }

    public static string Make(App a, bool now) {
        try {
            Directory.CreateDirectory(Dir); var f = a.icon ?? FileFor(a);
            if (a.kind == "workstation") return OwnApps.Icon(a, f);
            var it = (a.kind == "store" || a.link == null) && a.id != null && !Path.IsPathRooted(a.id) ? A.Item("shell:AppsFolder\\" + a.id) : null;
            if (it == null && a.link != null) it = A.Item(a.link);
            if (it == null && a.target != null && Path.IsPathRooted(a.target)) it = A.Item(a.target);
            if (it == null) return null;
            try {
                var g = A.IID_ImageFactory; IntPtr pf; var unk = Marshal.GetIUnknownForObject(it);
                try { if (Marshal.QueryInterface(unk, ref g, out pf) != 0) return null; } finally { Marshal.Release(unk); }
                var fac = (A.IShellItemImageFactory)Marshal.GetObjectForIUnknown(pf); Marshal.Release(pf);
                try {
                    IntPtr bmp; if (fac.GetImage(new A.SIZE { cx = SIZE, cy = SIZE }, A.SIIGBF_ICONONLY | A.SIIGBF_BIGGERSIZEOK, out bmp) != 0 || bmp == IntPtr.Zero) return null;
                    try { var png = Png(bmp); if (png == null) return null; var tmp = f + ".tmp"; File.WriteAllBytes(tmp, png); if (File.Exists(f)) File.Delete(f); File.Move(tmp, f); a.icon = f; return f; }
                    finally { A.DeleteObject(bmp); }
                } finally { A.Free(fac); }
            } finally { A.Free(it); }
        } catch (Exception x) { Core.Log("apps: picture for " + a.id + ": " + x.Message); return null; }
    }

    /// A Windows bitmap with see-through edges, as PNG bytes. Windows hands these over with colours already darkened by their
    /// see-through amount (made for drawing straight onto the screen); PNG wants them undone.
    public static byte[] Png(IntPtr hbmp) {
        var bm = new A.BITMAP(); if (A.GetObject(hbmp, Marshal.SizeOf(typeof(A.BITMAP)), ref bm) == 0) return null;
        int w = bm.bmWidth, h = Math.Abs(bm.bmHeight); if (w <= 0 || h <= 0 || w > 1024 || h > 1024) return null;
        var bits = new byte[w * h * 4]; var info = new A.BITMAPINFOHEADER { biSize = 40, biWidth = w, biHeight = -h, biPlanes = 1, biBitCount = 32 };
        var dc = A.GetDC(IntPtr.Zero); try { if (A.GetDIBits(dc, hbmp, 0, (uint)h, bits, ref info, 0) == 0) return null; } finally { A.ReleaseDC(IntPtr.Zero, dc); }
        bool anyAlpha = false, straight = false;
        for (int i = 0; i < bits.Length; i += 4) { var al = bits[i + 3]; if (al != 0) anyAlpha = true; if (bits[i] > al || bits[i + 1] > al || bits[i + 2] > al) straight = true; }
        for (int i = 0; i < bits.Length; i += 4) {
            if (!anyAlpha) { bits[i + 3] = 255; continue; } /* an old-style picture with no see-through part */
            var al = bits[i + 3]; if (straight || al == 0 || al == 255) continue;
            for (int c = 0; c < 3; c++) bits[i + c] = (byte)Math.Min(255, bits[i + c] * 255 / al);
        }
        using (var b = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
            var d = b.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
            try { for (int y = 0; y < h; y++) Marshal.Copy(bits, y * w * 4, d.Scan0 + y * d.Stride, w * 4); } finally { b.UnlockBits(d); }
            using (var m = new MemoryStream()) { b.Save(m, ImageFormat.Png); return m.ToArray(); }
        }
    }

    public static string DataUrl(string file) { try { return "data:image/png;base64," + Convert.ToBase64String(File.ReadAllBytes(file)); } catch { return null; } }
}
