// The rest of WinSettings' requests (the areas are in WinLook.cs, WinApps.cs, WinUpdate.cs and WinMore.cs). Every change answers
// dry in test mode ({dry: true, would}) and changes nothing.
//
//   Personalisation (WinLook.cs)
//   win.look                            -> {appsDark, windowsDark, transparency, accent "#RRGGBB", accentAuto, accentOnBars, accents: [..],
//                                          wallpaper: {how: windows|own, fit, fits, color, screens: [{id, name, main, picture, exists}]}}
//   win.look.pictures                   -> {pictures: [{path, name, thumb (a small data: picture)}]}: lately used, then Windows' own
//   win.look.set {picture?, screen?, fit?, appsDark?, windowsDark?, accent?, accentAuto?, accentOnBars?, transparency?}
//                                       -> {done: true, would}; screen: a wallpaper screen id, or "all" (the default)
//   win.look.browse                     -> {path, thumb} or {cancelled: true}: Windows' own "choose a picture" box
//   Apps (WinApps.cs)
//   win.apps.list                       -> {count, apps: [{id, name, publisher, version, kind: desktop|store, where: pc|you, size bytes|null,
//                                          installed "yyyy-mm-dd"|null, canRemove}]}; sizes still unknown are measured afterwards and
//                                          come as the event win.apps.sizes {sizes: {id: bytes}}
//   win.apps.uninstall {app}            -> {started: true, would} (the page has asked first); event win.apps.removed {app, name, ok, error?}
//   win.startup.list                    -> {apps: [{id, name, entry, publisher, command, where, kind, on, once, ours, canSwitch}]}
//   win.startup.set {app, on}           -> {done: true, where: you|pc} (app: an id from the list) ("pc" asked Windows for permission first)
//   win.defaults {types?: [".ext"]}     -> {kinds: [{id, label, types: [{type, app, link}]}]}
//   win.defaults.change {type}          -> {chosen: true|false, now}: Windows' own "How do you want to open these?" chooser
//   Windows Update (WinUpdate.cs)
//   win.update                          -> {status: up-to-date|available|checking|installing|restart|paused, lastCheck, lastInstall, restart,
//                                          paused: {until}|null, updates: [{id, title, size, kb, kinds, optional, downloaded, restart, driver}],
//                                          history: [{title, date, ok, result}], doing}
//   win.update.check                    -> {started: true}; event win.update.changed {status..., found: n} or {error}
//   win.update.install {ids?}           -> {started: true}; events win.update.progress {step: looking|download|install|installed|done, ...}
//   win.update.pause {days 1-35 | 0}    -> {done: true, until}; 0 starts updates again
//   win.check.shades {accent}, win.check.place {w, h, bw, bh, fit}, win.check.uninstall {command}, win.check.startup {on}
//                                       pure helpers for checks (accent shades, how a picture fits, the uninstaller run, the switch)
//   More (WinMore.cs): storage, time and language, mouse and keyboard, accounts, privacy (listed there)
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

partial class WinSettings {
    System.Windows.Forms.Timer progressTimer; long progressAt;
    volatile List<WinApps.Installed> apps;

    void StartMore() { }
    void StopMore() { if (progressTimer != null) progressTimer.Stop(); }

    static object Dry(object would, object more = null) {
        var d = new Dictionary<string, object> { { "dry", true }, { "would", would } };
        if (more != null) foreach (var p in more.GetType().GetProperties()) d[p.Name] = p.GetValue(more, null);
        return d;
    }

    bool DoMore(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            /* Personalisation */
            case "win.look": answer = Off(() => { var s = WinLook.State(); s["test"] = ctx.Test; return s; }); return true;
            case "win.look.pictures": answer = Off(() => new { pictures = WinLook.Pictures() }); return true;
            case "win.look.set": {
                var would = WinLook.Plan(q); if (ctx.Test) { answer = Dry(would); return true; }
                answer = Off(() => { WinLook.Apply(would); return new { done = true, would }; }); return true;
            }
            case "win.look.browse": answer = ctx.Test ? Dry("open Windows' \"choose a picture\" box") : Browse(); return true;
            /* Apps */
            case "win.apps.list": answer = AppsList(); return true;
            case "win.apps.uninstall": answer = Uninstall(Q.S(q, "app")); return true;
            case "win.startup.list": answer = Off(() => new { apps = Startup.List().Select(WinApps.StartupPublic).ToList() }); return true;
            case "win.startup.set": answer = StartupSet(Q.S(q, "app"), q); return true; /* "app", never "id": that is the pipe's own request number */
            case "win.defaults": {
                var extra = List(q, "types");
                foreach (var t in extra) if (!WinApps.GoodType(t)) throw new InvalidOperationException(t + " isn't a file type (like .pdf).");
                answer = Off(() => new { kinds = WinApps.Defaults(extra) }); return true;
            }
            case "win.defaults.change": {
                var t = Q.S(q, "type");
                if (!WinApps.GoodType(t) && !WinApps.KINDS.Any(k => k.Skip(2).Contains(t))) throw new InvalidOperationException("type is a file type like .pdf, or one of the links: http, https, mailto.");
                if (ctx.Test) { answer = Dry("open Windows' \"How do you want to open " + t + "?\" chooser"); return true; }
                answer = WinApps.Choose(t).ContinueWith(x => (object)new { chosen = x.Result, now = WinApps.Type(t) }); return true;
            }
            /* Windows Update */
            case "win.update": answer = Sta(() => { var s = WinUpdate.State(); s["test"] = ctx.Test; return s; }); return true;
            case "win.update.check": answer = UpdateCheck(); return true;
            case "win.update.install": answer = UpdateInstall(q); return true;
            case "win.update.pause": answer = UpdatePause(q); return true;
            /* Pure helpers for checks: they only work something out, never touch the PC */
            case "win.check.shades": { var c = System.Drawing.ColorTranslator.FromHtml(Q.S(q, "accent")); answer = new { shades = WinLook.Shades(c).Select(x => WinLook.Hex(x.R << 16 | x.G << 8 | x.B)).ToList() }; return true; }
            case "win.check.place": { var r = WinLook.Place((int)Q.L(q, "w"), (int)Q.L(q, "h"), new System.Drawing.Rectangle(0, 0, (int)Q.L(q, "bw"), (int)Q.L(q, "bh")), Q.S(q, "fit")); answer = new { x = r.X, y = r.Y, w = r.Width, h = r.Height }; return true; }
            case "win.check.uninstall": { string exe, args; WinApps.Command(new WinApps.Installed { uninstall = Q.S(q, "command") }, out exe, out args); answer = new { exe, args }; return true; }
            case "win.check.startup": answer = new { bytes = WinApps.Switch(Q.B(q, "on")).Select(b => (int)b).ToList() }; return true;
        }
        return DoMoreStill(what, q, out answer);
    }

    static List<string> List(Dictionary<string, object> q, string k) {
        var l = q.ContainsKey(k) ? q[k] as System.Collections.IEnumerable : null;
        return l == null || q[k] is string ? new List<string>() : l.Cast<object>().Select(Convert.ToString).ToList();
    }

    /// A reading that uses Windows' older programming objects (COM), on a thread of the right kind, off the desktop's thread.
    static Task<object> Sta(Func<object> f) {
        var t = new TaskCompletionSource<object>();
        var th = new Thread(() => { try { t.SetResult(f()); } catch (Exception x) { t.SetException(x); } }) { IsBackground = true, Name = "win settings read" };
        th.SetApartmentState(ApartmentState.STA); th.Start(); return t.Task;
    }

    Task<object> Browse() {
        var t = new TaskCompletionSource<object>();
        var th = new Thread(() => {
            try {
                using (var f = new System.Windows.Forms.OpenFileDialog { Title = "Choose a desktop picture", Filter = "Pictures|*.jpg;*.jpeg;*.png;*.bmp;*.gif;*.tif;*.tiff", InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyPictures) })
                    t.SetResult(f.ShowDialog() == System.Windows.Forms.DialogResult.OK ? (object)new { path = f.FileName, thumb = WinLook.Thumb(f.FileName) } : new { cancelled = true });
            } catch (Exception x) { t.SetException(x); }
        }) { IsBackground = true, Name = "choose a picture" };
        th.SetApartmentState(ApartmentState.STA); th.Start(); return t.Task;
    }

    // ---- Apps

    Task<object> AppsList() {
        return Sta(() => {
            var list = WinApps.List(); apps = list; var sizes = WinApps.Sizes();
            var a = new Dictionary<string, object> { { "test", ctx.Test }, { "count", list.Count }, { "apps", list.Select(x => WinApps.Public(x, sizes)).ToList() } };
            Task.Run(() => { var found = WinApps.Measure(list); if (found.Count > 0) ctx.Post(() => ctx.Say("win.apps.sizes", new { sizes = found })); }); /* sizes the apps don't give, measured afterwards */
            return a;
        });
    }

    WinApps.Installed Find(string id) {
        var a = (apps ?? WinApps.List()).FirstOrDefault(x => x.id == id);
        if (a == null) { apps = WinApps.List(); a = apps.FirstOrDefault(x => x.id == id); }
        if (a == null) throw new InvalidOperationException("That app isn't installed any more.");
        return a;
    }

    object Uninstall(string id) {
        return Sta(() => {
            var a = Find(id); var would = WinApps.Plan(a);
            if (ctx.Test) return Dry(would);
            if (a.kind == "store") {
                Task.Run(() => { var why = WinApps.RemovePackage(a); apps = null; ctx.Post(() => ctx.Say("win.apps.removed", new { app = a.id, name = a.name, ok = why == null, error = why })); });
                return (object)new { started = true, would };
            }
            string exe, args; WinApps.Command(a, out exe, out args);
            var started = Launcher.Run(new LaunchJob { app = a.name, from = "winsettings" }, Launcher.ShellStep("uninstall", exe, args)).Result;
            bool known, ok; int pid; string how, why; started.Snap(out known, out ok, out pid, out how, out why);
            if (known && !ok) throw new InvalidOperationException("Its uninstaller could not start: " + why);
            Task.Run(() => WatchRemoval(a, pid));
            return (object)new { started = true, would };
        });
    }

    /// Waits for an uninstaller to finish: done when the app's entry is gone. An uninstaller often hands over to a copy of itself
    /// and ends at once, so the entry is what counts; if it is still there a minute after the uninstaller ended, it was cancelled
    /// (or failed).
    void WatchRemoval(WinApps.Installed a, int pid) {
        var until = DateTime.UtcNow.AddMinutes(30); DateTime? quiet = null;
        while (!stopped && DateTime.UtcNow < until) {
            Thread.Sleep(2000);
            if (!WinApps.Still(a)) { apps = null; ctx.Post(() => ctx.Say("win.apps.removed", new { app = a.id, name = a.name, ok = true })); return; }
            bool running = false; try { running = pid > 0 && !System.Diagnostics.Process.GetProcessById(pid).HasExited; } catch { }
            if (!running) { quiet = quiet ?? DateTime.UtcNow; if ((DateTime.UtcNow - quiet.Value).TotalSeconds > 60) break; } else quiet = null;
        }
        ctx.Post(() => ctx.Say("win.apps.removed", new { app = a.id, name = a.name, ok = false, error = "It is still installed (the uninstaller was closed or didn't finish)." }));
    }

    object StartupSet(string id, Dictionary<string, object> q) {
        var on = Bo(q, "on"); if (!on.HasValue) throw new InvalidOperationException("Say on: true or false.");
        var it = Startup.List().FirstOrDefault(x => WinApps.StartupId(x) == id); if (it == null) throw new InvalidOperationException("That startup app isn't there any more.");
        if (it.ours) throw new InvalidOperationException("Workstation starts itself; switch that in Workstation's own Settings (System).");
        if (it.once) throw new InvalidOperationException("This one runs only once, at the next sign-in, and then removes itself.");
        Microsoft.Win32.RegistryHive hive; string key; WinApps.Approved(it, out hive, out key);
        var where = hive == Microsoft.Win32.RegistryHive.CurrentUser ? "you" : "pc";
        if (ctx.Test) return Dry(new { id, on = on.Value, key, where, name = it.name });
        if (WinApps.SetStartup(hive, key, it.name, on.Value)) return new { done = true, where };
        /* an entry for the whole PC: Windows asks for permission first */
        return WinAdmin.Start(new Dictionary<string, object> { { "job", "startup" }, { "key", key }, { "name", it.name }, { "on", on.Value } }).ContinueWith(t => {
            if (t.Result != 0) throw new InvalidOperationException("Windows did not let it change (" + t.Result + ").");
            return (object)new { done = true, where = "pc", asked = true };
        });
    }

    // ---- Windows Update

    object UpdateCheck() {
        if (ctx.Test) return Dry("look for updates (Windows Update's own search)");
        if (WinUpdate.Doing != null) return new { started = false, already = WinUpdate.Doing };
        WinUpdate.Doing = "checking"; ctx.Say("win.update.changed", new { status = "checking" });
        Sta(() => {
            object ev; try { var found = WinUpdate.Check(); WinUpdate.Doing = null; ev = Merge(WinUpdate.State(), new { found = found.Count }); }
            catch (Exception x) { WinUpdate.Doing = null; ev = new { error = (x.InnerException ?? x).Message }; }
            ctx.Post(() => ctx.Say("win.update.changed", ev)); return null;
        });
        return new { started = true };
    }
    static Dictionary<string, object> Merge(Dictionary<string, object> d, object more) { foreach (var p in more.GetType().GetProperties()) d[p.Name] = p.GetValue(more, null); return d; }

    object UpdateInstall(Dictionary<string, object> q) {
        var ids = List(q, "ids");
        if (ids.Any(i => !System.Text.RegularExpressions.Regex.IsMatch(i, "^[0-9a-fA-F-]{36}$"))) throw new InvalidOperationException("ids are Windows Update's own update ids.");
        if (ctx.Test) return Dry(new { install = ids.Count == 0 ? "every update that isn't optional" : ids.Count + " updates" });
        if (WinUpdate.Doing != null) throw new InvalidOperationException("Windows Update is already " + WinUpdate.Doing + ".");
        try { Directory.CreateDirectory(Core.Dir); File.WriteAllText(WinUpdate.Progress, ""); } catch { }
        WinUpdate.Doing = "installing"; progressAt = 0; ctx.Say("win.update.changed", new { status = "installing" });
        if (progressTimer == null) { progressTimer = new System.Windows.Forms.Timer { Interval = 1000 }; progressTimer.Tick += (s, e) => ReadProgress(); }
        progressTimer.Start();
        WinAdmin.Start(new Dictionary<string, object> { { "job", "updates" }, { "ids", ids } }).ContinueWith(t => ctx.Post(() => {
            ReadProgress(); progressTimer.Stop(); WinUpdate.Doing = null;
            var error = t.IsFaulted ? (t.Exception.InnerException ?? t.Exception).Message : null;
            Sta(() => { object st; try { st = WinUpdate.State(); } catch { st = null; } ctx.Post(() => ctx.Say("win.update.changed", error != null ? (object)new { error } : st)); return null; });
        }));
        return new { started = true };
    }

    /// Passes on each new step the administrator copy wrote.
    void ReadProgress() {
        try {
            using (var f = new FileStream(WinUpdate.Progress, FileMode.Open, FileAccess.Read, FileShare.ReadWrite)) {
                if (f.Length <= progressAt) return; f.Seek(progressAt, SeekOrigin.Begin);
                var r = new StreamReader(f); string line; while ((line = r.ReadLine()) != null) { if (line.Trim().Length == 0) continue; try { ctx.Say("win.update.progress", Core.Json.DeserializeObject(line)); } catch { } }
                progressAt = f.Length;
            }
        } catch { }
    }

    object UpdatePause(Dictionary<string, object> q) {
        var days = I(q, "days") ?? -1; if (days < 0 || days > 35) throw new InvalidOperationException("days is 1 to 35 (five weeks, as Settings allows), or 0 to start updates again.");
        var until = days == 0 ? "" : DateTime.UtcNow.AddDays(days).ToString("o");
        if (ctx.Test) return Dry(days == 0 ? "start updates again" : "pause updates until " + until, new { until = days == 0 ? null : until });
        return WinAdmin.Start(new Dictionary<string, object> { { "job", "pause" }, { "until", until } }).ContinueWith(t => {
            if (t.Result != 0) throw new InvalidOperationException("Windows did not let it change (" + t.Result + ").");
            var p = WinUpdate.Paused(); return (object)new { done = true, until = p == null ? null : p["until"] };
        });
    }
}
