// The Run box (Win+R) without Explorer. "run.resolve" only reads and says what would happen; "run.go" does it.
//
//   run.resolve {text}            -> {kind, ...}
//   run.go      {text, admin?}    -> the same, plus {done, pid} (admin: true asks to run it as administrator, like Ctrl+Shift+Enter);
//                                    pending: true when it was still starting after a second (then apps.launched says how it went)
//
// Kinds:  folder {path}        a folder: Workstation's Files opens it (go never opens an Explorer window)
//         shell {name, path?}  a shell place with no folder on disk (Recycle Bin, This PC, Control Panel...): Files shows it
//         program {exe, args, found}   found: "path" (typed with its folder), "search" (Windows' search folders), "apppaths" (App Paths registry)
//         file {path, opensWith}   a document or other file: opened with its app
//         url {url}  web address;  protocol {url, scheme, opensWith, own?, handled?, page?}  ms-settings:, mailto: and other links;
//                             own: the name of Workstation's own page or app that opens it instead (Activate.cs), as Windows can't without Explorer
//         app {id}            shell:AppsFolder\<app id>: starts that app
//         unknown {error}     Windows can't find it;  empty
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;
using A = AppsNative;

class RunBox : IShellPart {
    public string Name { get { return "run"; } }
    ShellContext ctx;
    public void Start(ShellContext c) { ctx = c; }
    public void Stop() { }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        if (what == "run.resolve") { answer = Resolve(Q.S(q, "text")); return true; }
        if (what == "run.go") { answer = Go(Q.S(q, "text"), Q.B(q, "admin")); return true; }
        return false;
    }

    static readonly string[] PROGRAMS = { ".exe", ".com", ".bat", ".cmd" };
    static readonly Regex SCHEME = new Regex(@"^([a-zA-Z][a-zA-Z0-9+.\-]+):(.*)$", RegexOptions.Singleline);

    static Dictionary<string, object> R(string kind, params object[] kv) {
        var d = new Dictionary<string, object> { { "kind", kind } };
        for (int i = 0; i + 1 < kv.Length; i += 2) if (kv[i + 1] != null) d[(string)kv[i]] = kv[i + 1];
        return d;
    }

    /// What typing this into Run would do. Reads only.
    public static Dictionary<string, object> Resolve(string text) {
        var raw = (text ?? "").Trim(); var d = Read(raw); d["text"] = raw; return d;
    }

    static Dictionary<string, object> Read(string raw) {
        if (raw == "") return R("empty");
        var t = Environment.ExpandEnvironmentVariables(raw);
        if (!Core.ExplorerIsDesktop()) { var place = OwnLinks.Place(t); if (place != null) return R("protocol", "url", t, "opensWith", place.name, "own", place.name, "handled", place.handled, "page", place.page); } /* "control", Control Panel's places: ours (Activate.cs) */

        // shell: places, and an app by its id
        if (t.StartsWith("shell:", StringComparison.OrdinalIgnoreCase)) {
            if (t.StartsWith("shell:AppsFolder\\", StringComparison.OrdinalIgnoreCase) && t.Length > 17) return R("app", "id", t.Substring(17));
            return Place(t);
        }
        if (t.StartsWith("::{")) return Place(t);

        // web addresses and other links
        var m = SCHEME.Match(t);
        if (m.Success) {
            var scheme = m.Groups[1].Value.ToLowerInvariant();
            if (scheme == "http" || scheme == "https" || scheme == "ftp") return R("url", "url", t);
            if (scheme == "file") { try { return Read(new Uri(t).LocalPath); } catch { return R("unknown", "error", "That address isn't a file Windows can find."); } }
            var by = Protocol(scheme);
            var own = Launcher.OwnFor(t); /* Workstation's own, where Windows' app can't show without Explorer (Activate.cs) */
            if (own != null) return R("protocol", "url", t, "scheme", scheme, "opensWith", own.name, "own", own.name, "handled", own.handled, "page", own.page);
            if (by != null || IsProtocol(scheme)) return R("protocol", "url", t, "scheme", scheme, "opensWith", by);
            return R("unknown", "error", "No app on this PC opens \"" + scheme + ":\" links.");
        }
        if (t.StartsWith("www.", StringComparison.OrdinalIgnoreCase) && !t.Contains(" ")) return R("url", "url", "http://" + t);

        // a path: typed with its folder, or relative to your user folder (where Run starts)
        if (LooksLikePath(t)) {
            var whole = Full(Unquote(t));
            if (whole != null && Directory.Exists(whole)) return R("folder", "path", whole);
            if (whole != null && File.Exists(whole)) return AFile(whole, "", "path");
            string exe, args; Startup.Split(t.StartsWith("\"") ? t : QuoteRelative(t), out exe, out args);
            var full = Full(exe);
            /* with words after it, only a program (or a quoted path) counts: a stray file named like the first half of a path,
               such as "C:\Users\hitlers" on this PC, must never be opened instead */
            if (full != null && File.Exists(full) && (t.StartsWith("\"") || PROGRAMS.Contains(Path.GetExtension(full).ToLowerInvariant()))) return AFile(full, args, "path");
            if (full != null && Directory.Exists(full) && args == "") return R("folder", "path", full);
            return R("unknown", "error", "Windows can't find '" + raw + "'. Check the spelling and try again.");
        }

        // a command: its first word is a program Windows can find
        string first, rest; First(t, out first, out rest);
        var found = Search(first);
        if (found != null) return AFile(found, rest, "search");
        found = AppPath(first);
        if (found != null) return AFile(found, rest, "apppaths");
        return R("unknown", "error", "Windows can't find '" + first + "'. Check the spelling and try again.");
    }

    static Dictionary<string, object> AFile(string path, string args, string found) {
        var ext = Path.GetExtension(path).ToLowerInvariant();
        if (PROGRAMS.Contains(ext)) return R("program", "exe", path, "args", args ?? "", "found", found);
        if (ext == ".lnk") { var target = LinkTarget(path); if (target != null && Directory.Exists(target)) return R("folder", "path", target, "via", path); }
        return R("file", "path", path, "args", string.IsNullOrEmpty(args) ? null : args, "opensWith", OpensWith(ext), "found", found);
    }

    /// A shell: name or ::{...} place. Real folders become folders; the rest are places Files shows itself.
    static Dictionary<string, object> Place(string t) {
        var it = A.Item(t);
        if (it == null) return R("unknown", "error", "Windows doesn't know the place '" + t + "'.");
        try {
            var path = A.Name(it, A.SIGDN_FILESYSPATH);
            if (!string.IsNullOrEmpty(path) && Directory.Exists(path)) return R("folder", "path", path, "name", t);
            if (!string.IsNullOrEmpty(path) && File.Exists(path)) return AFile(path, "", "path");
            return R("shell", "name", t, "parsing", A.Name(it, A.SIGDN_DESKTOPABSOLUTEPARSING), "label", A.Name(it, A.SIGDN_NORMALDISPLAY));
        } finally { A.Free(it); }
    }

    static bool LooksLikePath(string t) {
        string first, rest; First(t, out first, out rest); /* "cmd /k dir" is a command with switches, not a path; "cmd" in quotes is still a command */
        return first.Contains("\\") || first.Contains("/") || first == "." || first == ".." || first.StartsWith("~") || Regex.IsMatch(t.TrimStart('"'), @"^[a-zA-Z]:");
    }
    static string Unquote(string t) { t = t.Trim(); return t.Length >= 2 && t.StartsWith("\"") && t.EndsWith("\"") && t.IndexOf('"', 1) == t.Length - 1 ? t.Substring(1, t.Length - 2) : t; }
    /// A relative path is read from your user folder, as Run does; "~" is your user folder too.
    static string Full(string p) {
        try {
            if (string.IsNullOrEmpty(p)) return null; p = p.Replace('/', '\\');
            if (Regex.IsMatch(p, @"^[a-zA-Z]:$")) p += "\\"; /* "D:" is the top of drive D */
            if (p == "~" || p.StartsWith("~\\")) p = Apps.Home + p.Substring(1);
            if (p.StartsWith("\\") && !p.StartsWith("\\\\")) p = Path.GetPathRoot(Apps.Home).TrimEnd('\\') + p; /* "\" is the top of your own drive, not this program's */
            return Path.GetFullPath(Path.IsPathRooted(p) ? p : Path.Combine(Apps.Home, p));
        } catch { return null; }
    }
    /// Startup.Split reads a path relative to the program's folder; give it the full path first so it finds the program.
    static string QuoteRelative(string t) {
        if (Path.IsPathRooted(t.Split(' ')[0]) || t.StartsWith("\\\\")) return t;
        var f = Full(t.Split(' ')[0]); return f == null ? t : f + t.Substring(t.Split(' ')[0].Length);
    }

    static void First(string t, out string first, out string rest) {
        if (t.StartsWith("\"")) { var e = t.IndexOf('"', 1); if (e > 0) { first = t.Substring(1, e - 1); rest = t.Substring(e + 1).Trim(); return; } }
        var sp = t.IndexOf(' '); if (sp < 0) { first = t; rest = ""; } else { first = t.Substring(0, sp); rest = t.Substring(sp + 1).Trim(); }
    }

    /// Windows' search for a bare name: its own folders, then every folder on PATH, trying each program ending (.exe, .bat...).
    public static string Search(string name) {
        if (string.IsNullOrEmpty(name) || name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) return null;
        var dirs = new List<string> { Environment.GetFolderPath(Environment.SpecialFolder.System), Environment.GetFolderPath(Environment.SpecialFolder.Windows) };
        dirs.AddRange((Environment.GetEnvironmentVariable("PATH") ?? "").Split(';').Select(d => d.Trim().Trim('"')).Where(d => d != ""));
        var exts = (Environment.GetEnvironmentVariable("PATHEXT") ?? ".COM;.EXE;.BAT;.CMD").Split(';').Where(e => e != "").ToList();
        var hasExt = Path.GetExtension(name) != "";
        foreach (var d in dirs) {
            string dir; try { dir = Environment.ExpandEnvironmentVariables(d); if (!Path.IsPathRooted(dir)) continue; } catch { continue; }
            try {
                if (hasExt) { var f = Path.Combine(dir, name); if (File.Exists(f)) return f; }
                foreach (var e in exts) { var f = Path.Combine(dir, name + e.ToLowerInvariant()); if (File.Exists(f)) return f; }
            } catch { }
        }
        return null;
    }

    /// Programs that register themselves by name ("chrome", "winword", "msedge") in App Paths: yours first, then the PC's.
    public static string AppPath(string name) {
        if (string.IsNullOrEmpty(name) || name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) return null;
        var n = Path.GetExtension(name) == "" ? name + ".exe" : name;
        foreach (var hive in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine })
            foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 }) {
                try {
                    using (var b = RegistryKey.OpenBaseKey(hive, view)) using (var k = b.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\App Paths\" + n)) {
                        var v = k == null ? null : k.GetValue("") as string; if (string.IsNullOrWhiteSpace(v)) continue;
                        v = Environment.ExpandEnvironmentVariables(v.Trim().Trim('"')); if (File.Exists(v)) return v;
                    }
                } catch { }
            }
        return null;
    }

    static bool IsProtocol(string scheme) {
        try { using (var k = Registry.ClassesRoot.OpenSubKey(scheme)) return k != null && k.GetValue("URL Protocol") != null; } catch { return false; }
    }
    /// The friendly name of the app that opens a kind of link or file, or null when none does.
    static string Protocol(string scheme) { return Assoc(scheme); }
    static string OpensWith(string ext) { return string.IsNullOrEmpty(ext) ? null : Assoc(ext); }
    static string Assoc(string what) {
        var s = new StringBuilder(512); int n = s.Capacity;
        return A.AssocQueryString(0x20 /* ASSOCF_NOTRUNCATE */ | 0x400 /* ASSOCF_INIT_IGNOREUNKNOWN */, 4 /* ASSOCSTR_FRIENDLYAPPNAME */, what, null, s, ref n) == 0 && s.Length > 0 ? s.ToString() : null;
    }
    static string LinkTarget(string lnk) {
        var it = A.Item(lnk); if (it == null) return null;
        try { return A.Str((A.IShellItem2)it, A.LinkTarget); } catch { return null; } finally { A.Free(it); }
    }

    /// Does it. Folders and shell places are not opened here: the answer tells the screen to show them in Files.
    /// Anything that starts something is started by the Launcher, on a thread of its own: the answer comes once Windows says how it
    /// went, or after a second with {done: true, pending: true} while it is still starting (then apps.launched says how it went).
    /// A program run as administrator waits for its Windows question, so it is nearly always pending.
    public object Go(string text, bool admin) {
        var d = Resolve(text); var kind = (string)d["kind"]; string err = null;
        LaunchStep step = null; string target = null;
        switch (kind) {
            case "folder": case "shell": d["open"] = "files"; d["done"] = true; d["pid"] = 0; Core.Log("run " + kind + ": " + text); return d;
            case "app": {
                if (Apps.Current == null) { err = "The app list isn't ready."; break; }
                object r; try { r = Apps.Current.Launch((string)d["id"], null, null, "run"); } catch (Exception x) { err = x.Message; break; }
                var rt = r as System.Threading.Tasks.Task<object> ?? System.Threading.Tasks.Task.FromResult(r);
                return rt.ContinueWith(t => {
                    if (t.IsFaulted) { d["done"] = false; d["pid"] = 0; d["error"] = t.Exception.InnerExceptions[0].Message; }
                    else { d["launch"] = t.Result; d["done"] = true; d["pid"] = 0; }
                    Core.Log("run app: " + text + ((bool)d["done"] ? "" : " (not done: " + d["error"] + ")")); return (object)d;
                });
            }
            case "program": step = Launcher.ShellStep("program", (string)d["exe"], (string)d["args"], admin ? "runas" : null, Apps.Home); break;
            case "file": target = (string)d["path"]; err = Launcher.CantShow(target); if (err != null) break; step = Launcher.ShellStep("file", target, d.ContainsKey("args") ? (string)d["args"] : null, admin ? "runas" : null, Apps.Home); break;
            case "url": case "protocol": {
                target = (string)d["url"]; var own = Launcher.OwnFor(target);
                if (own != null) { /* Windows can't show Settings, the Store... without Explorer: ours opens (Activate.cs) */
                    Launcher.Own(new LaunchJob { app = (string)d["text"], from = "run" }, own);
                    d["done"] = true; d["pid"] = 0; d["handled"] = own.handled; d["page"] = own.page; d["own"] = own.name; Core.Log("run " + kind + ": " + text + " (ours: " + own.handled + ")"); return d;
                }
                err = Launcher.CantShow(target); if (err != null) break; /* a link only an older Store app opens: said at once (Activate.cs) */
                step = Launcher.ShellStep(kind, target, null); break;
            }
            default: err = d.ContainsKey("error") ? (string)d["error"] : "Type the name of a program, folder, document or website."; break;
        }
        if (step == null) { d["done"] = false; d["pid"] = 0; d["error"] = err; Core.Log("run " + kind + ": " + text + " (not done: " + err + ")"); return d; }
        var j = new LaunchJob { app = (string)d["text"], from = "run", family = target == null ? null : Launcher.FamilyFor(target) };
        return Launcher.Run(j, step).ContinueWith(t => {
            bool known, ok; int pid; string how, why; j.Snap(out known, out ok, out pid, out how, out why); ok = ok || !known;
            d["done"] = ok; d["pid"] = pid; if (!known) d["pending"] = true; if (!ok) d["error"] = why;
            Core.Log("run " + kind + ": " + text + (ok ? (known ? "" : " (still starting)") : " (not done: " + why + ")"));
            return (object)d;
        });
    }
}
