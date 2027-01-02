// Files, not Explorer: folders, drives and "open file location" open in Workstation's own Files. Three pieces work together:
//   the opener (FoldersOpener.cs)   Windows runs "WorkstationShell.exe --open <folder>" instead of Explorer
//   the catcher (FoldersCatcher.cs) an Explorer folder window that something starts anyway is closed and opened in Files
//   places (Places.cs)              shell:Downloads, ::{CLSID} names and paths are turned into folders or named places
// Either way the screen hears {"ev":"files.open","data":{path, select, place, kind, name, from}} and shows that place.
//
//   WorkstationShell.exe --open <folder | shell:name | ::{CLSID}>    open it in Files (what Windows runs for a folder)
//   WorkstationShell.exe --select <file>                             open its folder in Files, with the file picked
// Both pass the request to the running shell core over its pipe and end. If no core is running (only possible if the setting
// was left behind), they start Explorer with the same place instead, so the click is never lost. Add --test to reach the test
// core; then nothing is started, and what would have been started is printed instead.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

class Folders : IShellPart {
    public string Name { get { return "folders"; } }
    ShellContext ctx; FolderOpener opener; FolderCatcher catcher; FolderReveal reveal;

    public void Start(ShellContext c) {
        ctx = c; opener = new FolderOpener(c.Test);
        if (c.Test) return; /* test mode: nothing on the PC changes; the test key is only written when a test asks (files.opener) */
        try { opener.Apply(); } catch (Exception x) { Core.Log("folders: the opener could not be set: " + x.Message); }
        catcher = new FolderCatcher(c, (where, sel, from) => Open(where, sel, from)); catcher.Start();
        reveal = new FolderReveal(c, (where, sel, from) => Open(where, sel, from));
    }

    public void Stop() {
        if (catcher != null) catcher.Stop(); if (reveal != null) reveal.Off();
        try { opener.Restore(); } catch (Exception x) { Core.Log("folders: could not hand back the opener: " + x.Message); }
    }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "files.open": answer = Open(Q.S(q, "path"), Q.S(q, "select"), Q.S(q, "from") == "" ? "screen" : Q.S(q, "from")); return true;
            case "files.place": answer = Places.Json(Places.Resolve(Q.S(q, "path"))); return true;
            case "files.status": answer = Status(); return true;
            case "files.opener":
                if (!q.ContainsKey("on")) throw new ArgumentException("say on: true or false");
                if (Q.B(q, "on")) opener.Apply(); else { if (reveal != null) reveal.Off(); opener.Restore(); }
                answer = Status(); return true;
            case "files.explorer": answer = Explorer(Q.S(q, "path"), Q.S(q, "select"), true); return true;
            case "files.windows": answer = OnOwnThread(() => FolderWindows.All().Select(w => (object)new { w.hwnd, w.path, w.title, w.picked }).ToList()); return true;
            case "files.explorer-args": string p, s; Places.ExplorerArgs(Q.S(q, "command"), out p, out s); answer = new { path = p, select = s }; return true;
        }
        return false;
    }

    object Status() { return new { opener = opener.On, root = @"HKCU\" + opener.Root, undo = File.Exists(opener.UndoFile), catcher = catcher != null && catcher.Watching, caught = catcher == null ? 0 : catcher.Caught, left = catcher == null ? 0 : catcher.Left, test = ctx.Test }; }

    /// Shows a place in Files: tells the screen. Places only Explorer can show (Control Panel, printers...) go to Explorer.
    object Open(string path, string select, string from) {
        path = Places.Clean(path); select = Places.Clean(select); Place p;
        if (select != "") p = Places.Resolve(path != "" ? path : Parent(select));
        else { p = Places.Resolve(path); if (p.kind == "file") { select = p.path; p = Places.Resolve(Parent(p.path)); } }
        if (!p.files && !Core.ExplorerIsDesktop()) { var own = OwnLinks.Place(p.path) ?? OwnLinks.Place(path); if (own != null) { Launcher.Own(new LaunchJob { app = path, from = "files" }, own); return new { shown = true, handled = own.handled, page = own.page, place = Places.Json(p) }; } } /* Control Panel: ours, never Explorer's window */
        if (!p.files) return new { shown = false, explorer = Explorer(path, select, false), place = Places.Json(p) };
        var data = new { path = p.path, select = select == "" ? null : select, p.place, p.kind, p.name, from };
        Core.Log("folders: open in Files: " + p.path + (select == "" ? "" : " (pick " + select + ")") + " from " + from);
        ctx.Say("files.open", data);
        if (reveal != null && from == "open" && p.kind == "folder") reveal.Opened(p.path); /* in case it was "open file location" (FoldersReveal.cs) */
        return new { shown = true, data };
    }
    static string Parent(string f) { try { return Path.GetDirectoryName(f.TrimEnd('\\')) ?? f; } catch { return f; } }

    /// Real Explorer, on purpose: the catcher lets this one through. In test mode it is only announced (files.explorer).
    object Explorer(string path, string select, bool wanted) {
        var args = ExplorerArgs(path, select);
        if (ctx.Test) { ctx.Say("files.explorer", new { args }); return new { args, started = false }; }
        if (catcher != null) catcher.Allow(select != "" ? Parent(select) : path);
        return new { args, started = StartExplorer(args) };
    }

    static string Quote(string s) { return s.IndexOfAny(new[] { ' ', ',', ';' }) >= 0 ? "\"" + s + "\"" : s; }
    public static string ExplorerArgs(string path, string select) { return select != "" ? "/select," + Quote(select) : path == "" ? "" : Quote(path); }

    /// Starts explorer.exe with a marker, so a --open it might lead back to can tell it came from here and never loops.
    static bool StartExplorer(string args) {
        try {
            var si = new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), args) { UseShellExecute = false };
            si.EnvironmentVariables["WS_SHELL_OPEN_FALLBACK"] = "1"; Process.Start(si); return true;
        } catch (Exception x) { Core.Log("folders: could not start Explorer: " + x.Message); return false; }
    }

    static object OnOwnThread(Func<object> f) {
        object r = null; Exception err = null; var t = new Thread(() => { try { r = f(); } catch (Exception x) { err = x; } }) { IsBackground = true }; t.SetApartmentState(ApartmentState.STA); t.Start();
        if (!t.Join(8000)) throw new TimeoutException("Windows' window list did not answer"); if (err != null) throw err; return r;
    }

    /// --open / --select, run by Windows when something opens a folder. Hands the request to the running core and ends.
    public static int Forward(string[] a, bool test) {
        var at = Array.FindIndex(a, x => x.Equals("--open", StringComparison.OrdinalIgnoreCase) || x.Equals("--select", StringComparison.OrdinalIgnoreCase));
        var how = a[at].ToLowerInvariant(); var target = Places.Clean(at + 1 < a.Length && !a[at + 1].Equals("--test", StringComparison.OrdinalIgnoreCase) ? a[at + 1] : "");
        try { FN.AllowSetForegroundWindow(-1 /* ASFW_ANY */); } catch { } /* the click gave us the right to come forward: pass it on to the screen */
        var q = new Dictionary<string, object> { { "id", 1 }, { "do", "files.open" }, { "from", how.TrimStart('-') }, { how == "--select" ? "select" : "path", target } };
        string reply = null;
        try {
            using (var p = new NamedPipeClientStream(".", test ? "workstation-shell-test" + Core.TestId : "workstation-shell", PipeDirection.InOut)) {
                p.Connect(1500);
                var w = new StreamWriter(p, new UTF8Encoding(false)); var r = new StreamReader(p, new UTF8Encoding(false));
                w.WriteLine(Core.Json.Serialize(q)); w.Flush();
                var end = DateTime.UtcNow.AddSeconds(6);
                while (reply == null && DateTime.UtcNow < end) {
                    var t = r.ReadLineAsync(); var left = end - DateTime.UtcNow; if (left < TimeSpan.Zero || !t.Wait(left) || t.Result == null) break;
                    if (t.Result.StartsWith("{\"id\":1,")) reply = t.Result; /* skip the events the core sends everyone */
                }
            }
        } catch (Exception x) { Core.Log("folders: --open could not reach the shell core: " + x.Message); }
        if (reply != null) {
            Dictionary<string, object> o = null; try { o = Core.Json.Deserialize<Dictionary<string, object>>(reply); } catch { }
            if (o != null && o.ContainsKey("ok") && true.Equals(o["ok"])) return 0;
        }
        /* No core, or it said no (it has stepped aside for Explorer): Explorer opens it, so the click is never lost. */
        var args = how == "--select" ? ExplorerArgs("", target) : ExplorerArgs(target, "");
        if (test) { using (var o = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false))) o.Write(Core.Json.Serialize(new { fallback = "explorer.exe", args })); return 5; }
        if (Environment.GetEnvironmentVariable("WS_SHELL_OPEN_FALLBACK") != null) { Core.Log("folders: --open came back from the Explorer we started; stopping so it can't loop: " + target); return 6; }
        Core.Log("folders: no shell core: Explorer opens " + args); return StartExplorer(args) ? 0 : 1;
    }
}
