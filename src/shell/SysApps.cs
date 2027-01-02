// Our own versions of three Windows apps that can't show without Explorer: the Microsoft Store (Get apps, with winget:
// GetApps.cs), Windows Security (Security.cs) and Windows Backup (Backup.cs). The screen draws them as pages of Windows settings
// (app/looks/shared/winset-sys.js); the launcher's Microsoft Store, Windows Security and Windows Backup open them (OwnApps.cs).
// In test mode (--test) nothing is ever changed: no install, update or uninstall, no scan, no Defender, firewall or backup
// setting, no restore point. Every one of those answers with what it would do ({dry: true, would}). Reading is real.
//
// Requests (pipe, {do: ...}):
//   Get apps
//   store.state                        -> {test, winget: {present, path, version} | {present: false, why, how}, busy: progress|null}
//   store.search {query, source?}      -> {query, results: [{name, id, version|null, source: winget|msstore, match?, cut}], more}
//                                         source: winget or msstore (both when left out). No match: results [].
//   store.details {app, source}        -> {id, name, publisher, version, source, description, homepage, license, tags, installerType,
//                                          released, pricing, category, notes, installed: version|null, update: version|null}
//   store.updates                      -> {updates: [{name, id, version, available, source, explicit}], unknown: n}
//   store.install {app, source, name?} -> {started: true, job} or in test mode {dry: true, would: {run, app, source}}
//   store.update {app, source, name?} | {all: true}
//                                      -> the same; all: every app in store.updates (not ones winget says need asking by name)
//   store.cancel                       -> {stopped: true} (winget is stopped; an installer it already started finishes by itself)
//   store.getwinget                    -> {started: true} | dry: asks Windows to set up App Installer (winget) for you
//   events store.progress {job, kind: install|update|winget, app, name, source, i, n, step: starting|download|verify|install|
//                          installed|failed, percent|null, got, total, error}, store.done {job, kind, ok: [ids], failed: [{id, name, error}]}
//   Windows Security
//   security.state                     -> {test, defender: {present, running, mode, antivirus, realtime, tamper, cfa: on|off|audit|partly|
//                                          null, signatures: {version, updated, age, outOfDate}, quickScan, fullScan}, threats: [{id, name,
//                                          severity, status, action, active, when, files}], threatsWhy, others: [{name, on, upToDate}],
//                                          firewall: {profiles: [{id, name, plural, on, active}], others, why}, scanning|null,
//                                          verdict: {ok, level, title, by, fix: [{level: bad|fix|warn, title, text, action}]}}
//   security.scan {kind: quick|full}   -> {started: true}; events security.scan {step: scanning|done|failed, kind, seconds, percent,
//                                          estimated: true, threats, asked, error}. Windows' question comes first only if it must.
//   security.scan.stop                 -> {stopped: true}
//   security.update                    -> {started: true}; event security.update {step: updating|done|failed, version, error}
//   security.firewall {profile, on}    -> {done: true, asked: true} (always Windows' question first)
//   security.realtime {on: true}       -> {done: true, asked: true}
//   security.remove                    -> {done: true, asked: true}: Defender removes the threats it found
//   Windows Backup
//   backup.state                       -> {test, onedrive: {installed, running, signedIn, accounts, folders: [{id, name, path, backedUp}],
//                                          on: all|some|none}, fileHistory: {state: on|off|not-set-up|policy|unknown, target, last,
//                                          problem}, restore: {last: {when, name}|null, recent}, verdict: {ok, level, title, fix}}
//   backup.restorepoint {name?}        -> {done: true, asked: true, made: true|false, last} (made false: Windows skipped it)
//   backup.open {what: onedrive|protection}
//                                      -> {started: true}: OneDrive's own window, or Windows' System Protection box
//   Pure helpers for checks (they only work something out): store.check.table {text}, store.check.show {text},
//   store.check.progress {text}, security.check.verdict {state}, security.check.product {state}, security.check.estimate
//   {seconds, expected}, backup.check.verdict {state}, backup.check.folders {installed, running, accounts, paths}
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

class SysApps : IShellPart {
    public string Name { get { return "sysapps"; } }
    ShellContext ctx; volatile bool stopped;
    public void Start(ShellContext c) { ctx = c; }
    public void Stop() { stopped = true; stopJob = true; scanStop = true; }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        if (!what.StartsWith("store.") && !what.StartsWith("security.") && !what.StartsWith("backup.")) return false;
        switch (what) {
            case "store.state": answer = Task.Run(() => (object)StoreState()); return true;
            case "store.search": answer = Search(q); return true;
            case "store.details": answer = Details(q); return true;
            case "store.updates": answer = Updates(); return true;
            case "store.install": answer = Install("install", q); return true;
            case "store.update": answer = Install("update", q); return true;
            case "store.cancel": answer = Cancel(); return true;
            case "store.getwinget": answer = GetWinget(); return true;
            case "store.check.table": answer = new { tables = GetApps.Tables(Q.S(q, "text")).Select(t => new { t.columns, t.rows, t.more, t.title, apps = t.rows.Select(r => GetApps.App(r)).ToList() }).ToList() }; return true;
            case "store.check.show": { var s = GetApps.Show(Q.S(q, "text")); answer = new { show = s, details = s == null ? null : GetApps.Details(s, "winget") }; return true; }
            case "store.check.progress": answer = new { steps = Q.S(q, "text").Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries).Select(GetApps.Progress).Where(x => x != null).ToList(), last = GetApps.LastWords(Q.S(q, "text")) }; return true;

            case "security.state": answer = Task.Run(() => { var s = Security.State(); s["test"] = ctx.Test; s["scanning"] = scan == null ? null : ScanNow(); return (object)s; }); return true;
            case "security.scan": answer = Scan(Q.S(q, "kind")); return true;
            case "security.scan.stop": if (ctx.Test) { answer = Dry("stop the scan"); return true; } scanStop = true; answer = new { stopped = scan != null }; if (scan != null) Task.Run(() => { bool d; string s; try { Security.RunTool("-Scan -Cancel", out d, out s); } catch { } }); return true;
            case "security.update": answer = Update(); return true;
            case "security.firewall": {
                var p = Q.S(q, "profile"); if (!Security.PROFILES.Any(x => x[0] == p)) throw new InvalidOperationException("profile is domain, private or public.");
                if (!(q.ContainsKey("on") && q["on"] is bool)) throw new InvalidOperationException("Say on: true or false.");
                var on = Q.B(q, "on");
                if (ctx.Test) { answer = Dry(new { profile = p, on }, new { asks = "Windows' permission question" }); return true; }
                answer = Admin(new Dictionary<string, object> { { "job", "firewall" }, { "profile", p }, { "on", on } }, "security.changed"); return true;
            }
            case "security.realtime": {
                if (!Q.B(q, "on")) throw new InvalidOperationException("Real-time protection can only be turned on here. (Switching it off is Windows Security's own job.)");
                if (ctx.Test) { answer = Dry(new { realtime = true }, new { asks = "Windows' permission question" }); return true; }
                answer = Admin(new Dictionary<string, object> { { "job", "defrealtime" }, { "on", true } }, "security.changed"); return true;
            }
            case "security.remove": if (ctx.Test) { answer = Dry("remove every threat Defender found and hasn't dealt with", new { asks = "Windows' permission question" }); return true; }
                answer = Admin(new Dictionary<string, object> { { "job", "defremove" } }, "security.changed"); return true;
            case "security.check.verdict": answer = Security.Verdict(Obj(q, "state")); return true;
            case "security.check.product": answer = Security.Product(Q.L(q, "state")); return true;
            case "security.check.estimate": answer = new { percent = Security.Estimate(Convert.ToDouble(q["seconds"]), Convert.ToDouble(q["expected"])) }; return true;

            case "backup.state": answer = Sta(() => { var s = Backup.State(); s["test"] = ctx.Test; return s; }); return true;
            case "backup.restorepoint": answer = RestorePoint(Q.S(q, "name")); return true;
            case "backup.open": answer = Open(Q.S(q, "what")); return true;
            case "backup.check.verdict": answer = Backup.Verdict(Obj(q, "state")); return true;
            case "backup.check.folders": {
                var acc = (q.ContainsKey("accounts") && q["accounts"] is System.Collections.IEnumerable ? ((System.Collections.IEnumerable)q["accounts"]).Cast<object>() : new object[0]).Select(a => (Dictionary<string, object>)a).ToList();
                var paths = Obj(q, "paths").ToDictionary(k => k.Key, k => Convert.ToString(k.Value));
                answer = Backup.Folders(Q.B(q, "installed"), Q.B(q, "running"), acc, paths); return true;
            }
        }
        throw new InvalidOperationException("unknown request " + what);
    }

    static Dictionary<string, object> Obj(Dictionary<string, object> q, string k) { var o = q.ContainsKey(k) ? q[k] as Dictionary<string, object> : null; if (o == null) throw new InvalidOperationException(k + " is an object."); return o; }
    static object Dry(object would, object more = null) {
        var d = new Dictionary<string, object> { { "dry", true }, { "would", would } };
        if (more != null) foreach (var p in more.GetType().GetProperties()) d[p.Name] = p.GetValue(more, null);
        return d;
    }
    /// What a task gave, or its own error (not .NET's "one or more errors occurred").
    static T Wait<T>(Task<T> t) { try { return t.Result; } catch (AggregateException x) { throw x.Flatten().InnerException; } }
    static Task<object> Sta(Func<object> f) {
        var t = new TaskCompletionSource<object>();
        var th = new Thread(() => { try { t.SetResult(f()); } catch (Exception x) { t.SetException(x); } }) { IsBackground = true, Name = "sysapps read" };
        th.SetApartmentState(ApartmentState.STA); th.Start(); return t.Task;
    }
    /// An administrator job, answered once Windows' question was answered yes and the job finished; then tells the page to read again.
    Task<object> Admin(Dictionary<string, object> job, string changed) {
        return WinAdmin.Start(job).ContinueWith(t => {
            ctx.Post(() => ctx.Say(changed, new { job = job["job"] }));
            if (t.IsFaulted) throw new InvalidOperationException((t.Exception.InnerException ?? t.Exception).Message);
            if (t.Result != 0) throw new InvalidOperationException("Windows did not let it change (" + t.Result + ").");
            return (object)new { done = true, asked = true };
        });
    }

    // ---- Get apps (winget)

    /// winget's path, or null. In test mode WS_SHELL_NO_WINGET=1 pretends it isn't there (to check what the page is told).
    string Winget() { if (ctx.Test && Environment.GetEnvironmentVariable("WS_SHELL_NO_WINGET") == "1") return null; return GetApps.Find(); }
    string MustWinget() { var w = Winget(); if (w == null) throw new InvalidOperationException(GetApps.MISSING + " " + GetApps.HOW); return w; }
    string version;

    Dictionary<string, object> StoreState() {
        var w = Winget(); Job j = job;
        var d = new Dictionary<string, object> { { "test", ctx.Test }, { "busy", j == null ? null : j.Now() } };
        if (w == null) { d["winget"] = new Dictionary<string, object> { { "present", false }, { "why", GetApps.MISSING }, { "how", GetApps.HOW } }; return d; }
        if (version == null) { try { var r = GetApps.Run(w, new[] { "--version" }, 15000); var v = r.text.Trim(); if (r.exit == 0 && v.StartsWith("v")) version = v; } catch (Exception x) { Core.Log("store: winget --version: " + x.Message); } }
        d["winget"] = new Dictionary<string, object> { { "present", true }, { "path", w }, { "version", version } };
        return d;
    }

    Task<object> Search(Dictionary<string, object> q) {
        var query = Q.S(q, "query"); var source = Q.S(q, "source");
        if (!GetApps.GoodQuery(query)) throw new InvalidOperationException("Type what to look for (up to 100 letters, no quote marks).");
        if (source != "" && !GetApps.GoodSource(source)) throw new InvalidOperationException("source is winget or msstore.");
        var w = MustWinget();
        return Task.Run(() => {
            var args = new List<string> { "search", query, "--count", "60" }; if (source != "") { args.Add("--source"); args.Add(source); } args.AddRange(GetApps.COMMON);
            var r = GetApps.Run(w, args, 90000);
            var tables = GetApps.Tables(r.text);
            if (tables.Count == 0) {
                if (r.text.IndexOf("No package found matching input criteria", StringComparison.OrdinalIgnoreCase) >= 0) return (object)new Dictionary<string, object> { { "query", query }, { "results", new List<object>() }, { "more", false } };
                throw new InvalidOperationException(GetApps.Failed(r));
            }
            var results = tables.SelectMany(t => t.rows.Select(x => GetApps.App(x, source == "" ? null : source))).ToList();
            /* one source failing (often the Store's, offline or busy) still leaves the other's results: say so */
            var note = r.exit != 0 ? GetApps.LastWords(r.text) : null;
            return (object)new Dictionary<string, object> { { "query", query }, { "results", results }, { "more", tables.Any(t => t.more) }, { "note", note } };
        });
    }

    Task<object> Details(Dictionary<string, object> q) {
        var id = Q.S(q, "app"); var source = Q.S(q, "source");
        if (!GetApps.GoodId(id)) throw new InvalidOperationException("That isn't an app id winget knows the shape of.");
        if (!GetApps.GoodSource(source)) throw new InvalidOperationException("source is winget or msstore.");
        var w = MustWinget();
        return Task.Run(() => {
            var args = new List<string> { "show", "--id", id, "--exact", "--source", source }; args.AddRange(GetApps.COMMON);
            var list = new List<string> { "list", "--id", id, "--exact" }; list.AddRange(GetApps.COMMON);
            var shown = Task.Run(() => GetApps.Run(w, args, 60000)); var installed = Task.Run(() => GetApps.Run(w, list, 60000));
            var r = Wait(shown); var s = GetApps.Show(r.text);
            if (s == null) throw new InvalidOperationException(GetApps.Failed(r));
            var d = GetApps.Details(s, source);
            d["installed"] = null; d["update"] = null;
            try { var t = GetApps.Tables(installed.Result.text).SelectMany(x => x.rows).Select(x => GetApps.App(x)).FirstOrDefault(x => string.Equals(x["id"] as string, id, StringComparison.OrdinalIgnoreCase)); if (t != null) { d["installed"] = t["version"] ?? "installed"; d["update"] = t.ContainsKey("available") ? t["available"] : null; } } catch { }
            return (object)d;
        });
    }

    Task<object> Updates() {
        var w = MustWinget();
        return Task.Run(() => (object)ReadUpdates(w));
    }
    Dictionary<string, object> ReadUpdates(string w) {
        var args = new List<string> { "list", "--upgrade-available" }; args.AddRange(GetApps.COMMON);
        var r = GetApps.Run(w, args, 120000); var tables = GetApps.Tables(r.text);
        if (tables.Count == 0 && r.text.IndexOf("No installed package found", StringComparison.OrdinalIgnoreCase) < 0 && r.text.IndexOf("No available upgrade", StringComparison.OrdinalIgnoreCase) < 0 && r.exit != 0) throw new InvalidOperationException(GetApps.Failed(r));
        var list = new List<Dictionary<string, object>>();
        for (int i = 0; i < tables.Count; i++) foreach (var x in tables[i].rows) { var a = GetApps.App(x); a["explicit"] = i > 0 && (tables[i].title ?? "").IndexOf("explicit", StringComparison.OrdinalIgnoreCase) >= 0; list.Add(a); }
        var m = System.Text.RegularExpressions.Regex.Match(r.text, @"(\d+) package\(s\) have version numbers that cannot be determined");
        return new Dictionary<string, object> { { "updates", list }, { "unknown", m.Success ? int.Parse(m.Groups[1].Value) : 0 } };
    }

    /// One winget job at a time: installing or updating one or more apps, one after another.
    class Job {
        public string id, kind; public List<Dictionary<string, object>> apps; public int i; public Dictionary<string, object> last;
        public List<object> ok = new List<object>(), failed = new List<object>();
        public Dictionary<string, object> Now() { lock (this) return last == null ? new Dictionary<string, object> { { "job", id }, { "kind", kind }, { "step", "starting" }, { "i", i + 1 }, { "n", apps.Count } } : new Dictionary<string, object>(last); }
    }
    volatile Job job; volatile bool stopJob; int jobs;

    object Install(string kind, Dictionary<string, object> q) {
        var apps = new List<Dictionary<string, object>>();
        if (kind == "update" && Q.B(q, "all")) {
            if (ctx.Test) return Dry(new { run = GetApps.Line(new[] { "winget" }.Concat(GetApps.InstallArgs("update", "<each app>", "<its source>"))), all = true });
            var w = MustWinget();
            return Task.Run(() => {
                var u = ((List<Dictionary<string, object>>)ReadUpdates(w)["updates"]).Where(x => !(bool)x["explicit"] && GetApps.GoodId(x["id"] as string) && GetApps.GoodSource(x["source"] as string ?? "winget")).ToList();
                if (u.Count == 0) return (object)new { started = false, nothing = true };
                return Wait(ctx.Desk(() => StartJob(kind, u.Select(x => new Dictionary<string, object> { { "id", x["id"] }, { "source", x["source"] ?? "winget" }, { "name", x["name"] } }).ToList(), w)));
            });
        }
        var id = Q.S(q, "app"); var source = Q.S(q, "source"); var name = Q.S(q, "name");
        if (!GetApps.GoodId(id)) throw new InvalidOperationException("That isn't an app id winget knows the shape of.");
        if (!GetApps.GoodSource(source)) throw new InvalidOperationException("source is winget or msstore.");
        var line = GetApps.Line(new[] { "winget" }.Concat(GetApps.InstallArgs(kind, id, source)));
        if (ctx.Test) return Dry(new { run = line, app = id, source, name = name == "" ? id : name });
        return StartJob(kind, new List<Dictionary<string, object>> { new Dictionary<string, object> { { "id", id }, { "source", source }, { "name", name == "" ? id : name } } }, MustWinget());
    }

    object StartJob(string kind, List<Dictionary<string, object>> apps, string w) {
        if (job != null) throw new InvalidOperationException("Already " + (job.kind == "update" ? "updating" : "installing") + " " + (job.apps[Math.Min(job.i, job.apps.Count - 1)]["name"]) + ". Wait for it to finish.");
        var j = new Job { id = "j" + (++jobs), kind = kind, apps = apps }; job = j; stopJob = false;
        new Thread(() => RunJob(j, w)) { IsBackground = true, Name = "winget job" }.Start();
        return new { started = true, job = j.id, n = apps.Count };
    }

    void Tell(Job j, Dictionary<string, object> d) { lock (j) j.last = d; var copy = new Dictionary<string, object>(d); ctx.Post(() => ctx.Say("store.progress", copy)); }

    void RunJob(Job j, string w) {
        for (j.i = 0; j.i < j.apps.Count && !stopJob && !stopped; j.i++) {
            var a = j.apps[j.i]; var id = (string)a["id"]; var src = (string)a["source"];
            var p = new Dictionary<string, object> { { "job", j.id }, { "kind", j.kind }, { "app", id }, { "name", a["name"] }, { "source", src }, { "i", j.i + 1 }, { "n", j.apps.Count }, { "step", "starting" }, { "percent", null }, { "got", null }, { "total", null }, { "error", null } };
            Tell(j, p); string problem = null; bool done = false; var lastTell = DateTime.MinValue;
            GetApps.Ran r = null;
            try {
                r = GetApps.Run(w, GetApps.InstallArgs(j.kind, id, src), 2 * 3600 * 1000, piece => {
                    var s = GetApps.Progress(piece); if (s == null) return;
                    var step = (string)s["step"];
                    if (step == "problem") { problem = (string)s["error"]; return; }
                    if (step == "found") return;
                    if (step == "installed") done = true;
                    if (step == "busy") { s.Remove("step"); } /* a percentage alone: the step stays what it was */
                    foreach (var k in s) p[k.Key] = k.Value;
                    if (step == "verify" || step == "install") { p["percent"] = null; }
                    /* a download redraws many times a second: at most four times a second to the page */
                    if (step == "download" && s.ContainsKey("percent") && (DateTime.UtcNow - lastTell).TotalMilliseconds < 250 && (int)s["percent"] < 100) return;
                    lastTell = DateTime.UtcNow; Tell(j, new Dictionary<string, object>(p));
                }, () => stopJob || stopped);
            } catch (Exception x) { problem = "winget could not start: " + x.Message; }
            if (r != null && r.exit == 0 && problem == null) done = true;
            if (stopJob) problem = problem ?? "Stopped.";
            p["step"] = done ? "installed" : "failed"; p["percent"] = done ? (object)100 : null; p["error"] = done ? null : problem ?? (r == null ? "winget could not start." : GetApps.Failed(r));
            if (done) j.ok.Add(id); else j.failed.Add(new Dictionary<string, object> { { "id", id }, { "name", a["name"] }, { "error", p["error"] } });
            Tell(j, p);
        }
        job = null;
        var end = new { job = j.id, kind = j.kind, ok = j.ok, failed = j.failed };
        ctx.Post(() => ctx.Say("store.done", end));
    }

    object Cancel() {
        if (ctx.Test) return Dry("stop winget");
        var j = job; if (j == null) return new { stopped = false, nothing = true };
        stopJob = true; return new { stopped = true };
    }

    /// Asks Windows to (re)register Microsoft's App Installer, which brings winget: first from what's already on the PC, then from
    /// Microsoft's download (aka.ms/getwinget).
    object GetWinget() {
        const string cmd = "try { Add-AppxPackage -RegisterByFamilyName -MainPackage Microsoft.DesktopAppInstaller_8wekyb3d8bbwe -ErrorAction Stop } catch { Add-AppxPackage -Path https://aka.ms/getwinget -ErrorAction Stop }";
        if (ctx.Test) return Dry(new { run = "powershell " + cmd });
        if (job != null) throw new InvalidOperationException("winget is busy. Wait for it to finish.");
        var j = new Job { id = "j" + (++jobs), kind = "winget", apps = new List<Dictionary<string, object>> { new Dictionary<string, object> { { "id", "Microsoft.AppInstaller" }, { "source", "msstore" }, { "name", "App Installer (winget)" } } } }; job = j;
        new Thread(() => {
            var p = new Dictionary<string, object> { { "job", j.id }, { "kind", "winget" }, { "app", "Microsoft.AppInstaller" }, { "name", "App Installer (winget)" }, { "i", 1 }, { "n", 1 }, { "step", "install" }, { "percent", null } };
            Tell(j, p); string error = null;
            try {
                var r = GetApps.Run(Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"), new[] { "-NoProfile", "-NonInteractive", "-Command", cmd }, 30 * 60000);
                if (r.exit != 0) error = "Windows couldn't set it up: " + (GetApps.LastWords(r.text) ?? "no reason given") + ".";
            } catch (Exception x) { error = x.Message; }
            version = null; if (error == null && GetApps.Find() == null) error = "Windows finished, but winget still isn't there. Try signing out and in again.";
            p["step"] = error == null ? "installed" : "failed"; p["error"] = error; Tell(j, p); job = null;
            ctx.Post(() => ctx.Say("store.done", new { job = j.id, kind = "winget", ok = error == null ? new object[] { "Microsoft.AppInstaller" } : new object[0], failed = error == null ? new object[0] : new object[] { new { id = "Microsoft.AppInstaller", name = "App Installer (winget)", error } } }));
        }) { IsBackground = true, Name = "get winget" }.Start();
        return new { started = true, job = j.id };
    }

    // ---- Windows Security: scanning and updating

    class Scanning { public string kind; public DateTime started; public double expected; public bool asked; }
    volatile Scanning scan; volatile bool scanStop; volatile bool updating;

    Dictionary<string, object> ScanNow() {
        var s = scan; if (s == null) return null; var secs = (DateTime.UtcNow - s.started).TotalSeconds;
        return new Dictionary<string, object> { { "step", "scanning" }, { "kind", s.kind }, { "seconds", (int)secs }, { "percent", Security.Estimate(secs, s.expected) }, { "estimated", true }, { "asked", s.asked } };
    }

    object Scan(string kind) {
        if (kind != "quick" && kind != "full") throw new InvalidOperationException("kind is quick or full.");
        var tool = Security.Tool();
        if (ctx.Test) return Dry(new { run = (tool ?? "MpCmdRun.exe") + " " + Security.ScanArgs(kind), kind }, new { asks = "only if Windows says an administrator must" });
        if (scan != null) throw new InvalidOperationException("A " + scan.kind + " scan is already running.");
        return Task.Run(() => {
            var def = Security.Defender();
            if (!true.Equals(def["running"])) throw new InvalidOperationException("Microsoft Defender isn't running on this PC, so it can't scan." + (def.ContainsKey("mode") && (string)def["mode"] == "Passive" ? " Another antivirus is in charge: scan with that one." : ""));
            if (tool == null) throw new InvalidOperationException("Defender's scanning tool (MpCmdRun.exe) isn't on this PC.");
            var s = new Scanning { kind = kind, started = DateTime.UtcNow, expected = Security.Expected(def, kind) };
            scan = s; scanStop = false;
            new Thread(() => { while (scan == s && !stopped) { var n = ScanNow(); if (n != null) ctx.Post(() => ctx.Say("security.scan", n)); Thread.Sleep(2000); } }) { IsBackground = true, Name = "scan ticker" }.Start();
            new Thread(() => {
                string error = null; int exit = -1;
                try {
                    bool denied; string said; exit = Security.RunTool(Security.ScanArgs(kind), out denied, out said, () => scanStop || stopped);
                    if (denied && !scanStop) {
                        s.asked = true; /* Windows only lets an administrator scan here: its own question first */
                        var a = WinAdmin.Start(new Dictionary<string, object> { { "job", "defscan" }, { "kind", kind } }).Result;
                        exit = a == 0 ? 0 : a == 3 ? 2 : -1; if (a != 0 && a != 3) error = "Defender couldn't finish the scan.";
                    } else if (exit != 0 && exit != 2 && !scanStop) error = "Defender couldn't finish the scan" + (said != null && said.Trim().Length > 0 ? ": " + GetApps.LastWords(said) : ".");
                } catch (AggregateException x) { error = (x.InnerException ?? x).Message; } catch (Exception x) { error = x.Message; }
                if (scanStop) error = "The scan was stopped.";
                string why; var threats = Security.Threats(out why).Where(t => (bool)t["active"]).ToList();
                var secs = (int)(DateTime.UtcNow - s.started).TotalSeconds; scan = null;
                var ev = new Dictionary<string, object> { { "step", error == null ? "done" : "failed" }, { "kind", kind }, { "seconds", secs }, { "percent", error == null ? (object)100 : null }, { "threats", threats.Count }, { "found", exit == 2 }, { "asked", s.asked }, { "error", error } };
                ctx.Post(() => { ctx.Say("security.scan", ev); ctx.Say("security.changed", new { job = "scan" }); });
            }) { IsBackground = true, Name = "scan" }.Start();
            return (object)new { started = true, kind, expected = (int)s.expected };
        });
    }

    object Update() {
        var tool = Security.Tool();
        if (ctx.Test) return Dry(new { run = (tool ?? "MpCmdRun.exe") + " -SignatureUpdate" }, new { asks = "only if Windows says an administrator must" });
        if (updating) throw new InvalidOperationException("Defender is already updating.");
        if (tool == null) throw new InvalidOperationException("Defender's tool (MpCmdRun.exe) isn't on this PC.");
        updating = true; ctx.Say("security.update", new { step = "updating" });
        new Thread(() => {
            string error = null;
            try {
                bool denied; string said; var e = Security.RunTool("-SignatureUpdate", out denied, out said);
                if (denied) { if (WinAdmin.Start(new Dictionary<string, object> { { "job", "defupdate" } }).Result != 0) error = "Defender couldn't update its definitions."; }
                else if (e != 0) error = "Defender couldn't update its definitions" + (said != null && GetApps.LastWords(said) != null ? ": " + GetApps.LastWords(said) : ". Is the PC online?");
            } catch (AggregateException x) { error = (x.InnerException ?? x).Message; } catch (Exception x) { error = x.Message; }
            updating = false;
            object v = null; try { v = ((Dictionary<string, object>)Security.Defender()["signatures"])["version"]; } catch { }
            var ev = new { step = error == null ? "done" : "failed", version = v, error };
            ctx.Post(() => { ctx.Say("security.update", ev); ctx.Say("security.changed", new { job = "update" }); });
        }) { IsBackground = true, Name = "defender update" }.Start();
        return new { started = true };
    }

    // ---- Windows Backup

    object RestorePoint(string name) {
        if (name.Length > 60) throw new InvalidOperationException("A restore point's name is at most 60 letters.");
        if (ctx.Test) return Dry(new { restorePoint = name == "" ? "Made in Workstation" : name }, new { asks = "Windows' permission question" });
        var before = Backup.RestorePoints(1).FirstOrDefault();
        return WinAdmin.Start(new Dictionary<string, object> { { "job", "restorepoint" }, { "name", name } }).ContinueWith(t => {
            if (t.IsFaulted) throw new InvalidOperationException((t.Exception.InnerException ?? t.Exception).Message);
            if (t.Result == 4) throw new InvalidOperationException("System protection is off for the Windows drive, so Windows can't make restore points. Open System Protection to switch it on.");
            if (t.Result != 0) throw new InvalidOperationException("Windows couldn't make a restore point (" + t.Result + ").");
            Thread.Sleep(1500);
            var now = Backup.RestorePoints(1).FirstOrDefault();
            var made = now != null && (before == null || (string)now["when"] != (string)before["when"]);
            ctx.Post(() => ctx.Say("backup.changed", new { job = "restorepoint" }));
            return (object)new { done = true, asked = true, made, last = now, why = made ? null : "Windows skipped it: it makes at most one a day, and one was made less than 24 hours ago." };
        });
    }

    object Open(string what) {
        string exe, label;
        if (what == "onedrive") { exe = Backup.OneDriveExe(); label = "OneDrive"; if (exe == null && !ctx.Test) throw new InvalidOperationException("OneDrive isn't installed."); }
        else if (what == "protection") { exe = Path.Combine(Environment.SystemDirectory, "SystemPropertiesProtection.exe"); label = "System Protection"; }
        else throw new InvalidOperationException("what is onedrive or protection.");
        if (ctx.Test) return Dry("open " + label + " (" + (exe ?? "not installed") + ")");
        return Launcher.Run(new LaunchJob { app = label, from = "backup" }, Launcher.ShellStep("backup", exe, null)).ContinueWith(t => {
            bool known, ok; int pid; string how, why; t.Result.Snap(out known, out ok, out pid, out how, out why);
            if (known && !ok) throw new InvalidOperationException(label + " didn't open: " + why);
            return (object)new { started = true, pid };
        });
    }
}
