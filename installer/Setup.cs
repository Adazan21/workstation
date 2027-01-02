// Workstation's installer: one dark page with Tiffany's ring turning at the top, the folder, the optional parts, and Install; then
// "How should Workstation run?": Alongside the normal Windows desktop (the default) or as the whole desktop (Desktop, below).
// It gets what a fresh PC is missing (Node.js, Claude Code, WebView2), puts the app in place, makes the shortcuts and an uninstaller,
// then opens Workstation, which starts in its own setup. Per-user, never asks for admin. Built by build-installer.cmd.
//   Setup.exe                         install. The app (core.zip) is inside Setup.exe; a core.zip beside it wins. Optional parts come from beside it, else from the release on GitHub, only when ticked
//   Setup.exe /uninstall [folder]     remove, asking whether to keep your data and brain
//   Setup.exe /test <folder> [/with ffmpeg,godot] [/whole] [/fresh-node] [/ui] [/shots <dir>] [/payload <dir>] [/log <file>]
//                                     a test install: no shortcuts, a "Workstation Test" uninstall entry, never opens Workstation;
//                                     /whole sets the whole desktop in the shell core's test key only, never this PC's own setting
//   Setup.exe /uninstall <folder> /test [/keep]   a test removal with no questions
//   Setup.exe /render <dir>           pictures of each page (1x and 2x), drawn without opening a window
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

static class Program {
    public static string Log = Path.Combine(Path.GetTempPath(), "WorkstationSetup.log");
    public static void Note(string s) { try { File.AppendAllText(Log, DateTime.Now.ToString("s") + " " + s + "\r\n"); } catch { } }

    [STAThread]
    static int Main(string[] argv) {
        var a = new List<string>(argv);
        Func<string, bool> has = k => a.Any(x => string.Equals(x, k, StringComparison.OrdinalIgnoreCase));
        Func<string, string> after = k => { int i = a.FindIndex(x => string.Equals(x, k, StringComparison.OrdinalIgnoreCase)); return i >= 0 && i + 1 < a.Count && !a[i + 1].StartsWith("/") ? a[i + 1] : null; };
        if (after("/log") != null) Log = Path.GetFullPath(after("/log"));
        try { ServicePointManager.SecurityProtocol = (SecurityProtocolType)12288 | SecurityProtocolType.Tls12; } catch { ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12; }
        Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
        if (after("/render") != null) { SetupForm.Render(Path.GetFullPath(after("/render"))); return 0; }
        bool test = has("/test");
        if (has("/uninstall")) {
            var dir = after("/uninstall") ?? (test ? after("/test") : null) ?? Path.GetDirectoryName(Application.ExecutablePath);
            dir = Path.GetFullPath(dir).TrimEnd('\\');
            // a program cannot delete itself: when this copy lives in the folder being removed, a copy in Temp does the work
            if (Path.GetDirectoryName(Application.ExecutablePath).TrimEnd('\\').Equals(dir, StringComparison.OrdinalIgnoreCase)) {
                var tmp = Path.Combine(Path.GetTempPath(), "WorkstationRemove-" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".exe");
                File.Copy(Application.ExecutablePath, tmp, true);
                var rest = string.Join(" ", a.Where(x => !x.Equals("/uninstall", StringComparison.OrdinalIgnoreCase) && !x.Equals(after("/uninstall") ?? "\u0000")).Select(Q));
                var p = Process.Start(new ProcessStartInfo(tmp, "/uninstall " + Q(dir) + " /selfdelete " + rest) { UseShellExecute = false, WorkingDirectory = Path.GetTempPath() });
                return 0;
            }
            int code;
            if (test) {
                var u = new Remover(dir, true, has("/keep"));
                try { u.Run(); Note("removed " + dir); code = 0; } catch (Exception x) { Note("remove failed: " + x.Message); code = 1; }
            } else { var f = new SetupForm(null, dir); Application.Run(f); code = 0; }
            if (has("/selfdelete")) SelfDelete();
            return code;
        }
        var plan = new Plan();
        plan.Test = test; plan.FreshNode = has("/fresh-node"); plan.Whole = has("/whole");
        plan.Payload = after("/payload") ?? Path.GetDirectoryName(Application.ExecutablePath);
        plan.Dir = test ? after("/test") : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Workstation");
        if (plan.Dir == null) { Note("/test needs a folder"); return 2; }
        plan.Dir = Path.GetFullPath(plan.Dir).TrimEnd('\\');
        if (!test && Desktop.PointsInto(Desktop.Value(false), plan.Dir)) plan.Whole = true; /* installing again over the whole desktop: it stays the choice unless you change it */
        foreach (var x in Extra.All) x.Size = Extra.SizeOf(Path.Combine(plan.Payload, x.Key + ".zip"), x.Size);
        if (test && after("/with") != null) foreach (var k in after("/with").Split(',')) { var e = Extra.All.FirstOrDefault(x => x.Key == k.Trim()); if (e != null) plan.Extras.Add(e); }
        if (test && !has("/ui")) {
            var r = new Installer(plan, new Report());
            r.Report.Line = (k, n, d, s) => { if (s != 1 || !d.StartsWith("downloading")) Note("  [" + "wait,run,ok,skip,FAIL".Split(',')[s] + "] " + n + (d != "" ? ": " + d : "")); };
            try { r.Run(); Note("installed into " + plan.Dir); return 0; } catch (Exception x) { Note("FAILED: " + x.Message); return 1; }
        }
        if (!test) foreach (var e in Extra.All) if (e.On) plan.Extras.Add(e);
        var form = new SetupForm(plan, null);
        form.ShotDir = after("/shots");
        Application.Run(form);
        return form.Failed ? 1 : 0;
    }
    public static string Q(string s) { return "\"" + s.Replace("\"", "") + "\""; }
    static void SelfDelete() {
        try { Process.Start(new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 3 >nul & del /f /q " + Q(Application.ExecutablePath)) { CreateNoWindow = true, UseShellExecute = false, WindowStyle = ProcessWindowStyle.Hidden }); } catch { }
    }
}

// ---------------------------------------------------------------- what to install

class Extra {
    public string Key, Name, About; public long Size; public bool On, Remote;
    public const string Release = "https://github.com/Adazan21/workstation/releases/download/v0.2.0/";
    public static readonly Extra[] All = {
        new Extra { Key = "blender", Name = "Blender 3D studio", About = "Make 3D models with Tiffany", Size = 880L << 20 },
        new Extra { Key = "godot", Name = "Godot game studio", About = "Build games with Tiffany", Size = 156L << 20 },
        new Extra { Key = "ffmpeg", Name = "Video export", About = "Save your edits as videos", Size = 318L << 20, On = true },
        new Extra { Key = "openrgb", Name = "RGB lights", About = "Lights that follow your PC", Size = 49L << 20 },
    };
    // the unpacked size, read from the zip's own list; null when the zip is not in this download
    public bool Present = true;
    public static long SizeOf(string zip, long guess) {
        try { using (var z = ZipFile.OpenRead(zip)) return z.Entries.Sum(e => e.Length); } catch { foreach (var x in All) if (zip.EndsWith("\\" + x.Key + ".zip")) { x.Present = true; x.Remote = !File.Exists(zip); } return guess; }
    }
    public static string Mb(long b) { return b >= 1000L << 20 ? (b / (double)(1L << 30)).ToString("0.0") + " GB" : Math.Max(1, (b + (1L << 19)) >> 20) + " MB"; }
}

class Plan { public string Dir, Payload, Core, WholeFailed; public bool Test, FreshNode, Whole; public List<Extra> Extras = new List<Extra>(); }

class Problem : Exception { public Problem(string m) : base(m) { } }

class Report {
    public Action<string, string, string, int> Line = delegate { };   // key, name, detail, state: 0 wait, 1 running, 2 done, 3 skipped, 4 failed
    public Action<double> Progress = delegate { };
}

static class Net {
    public const string Offline = "No internet. Setup needs it once, to fetch Node.js, Claude Code and WebView2. Connect, then Try again.";
    public static bool IsOffline(WebException x) {
        return x.Status == WebExceptionStatus.NameResolutionFailure || x.Status == WebExceptionStatus.ConnectFailure || x.Status == WebExceptionStatus.Timeout
            || x.Status == WebExceptionStatus.ProxyNameResolutionFailure || x.Status == WebExceptionStatus.SendFailure || x.Status == WebExceptionStatus.ConnectionClosed;
    }
    static HttpWebRequest Ask(string url) {
        var r = (HttpWebRequest)WebRequest.Create(url); r.UserAgent = "WorkstationSetup/1.0"; r.Timeout = 30000; r.ReadWriteTimeout = 60000; r.AllowAutoRedirect = true; return r;
    }
    public static string Text(string url) {
        try { using (var w = Ask(url).GetResponse()) using (var s = new StreamReader(w.GetResponseStream(), Encoding.UTF8)) return s.ReadToEnd(); }
        catch (WebException x) { if (IsOffline(x)) throw new Problem(Offline); throw new Problem("Could not reach " + new Uri(url).Host + ": " + x.Message); }
    }
    public static void Get(string url, string file, Action<long, long> got) {
        var part = file + ".part";
        try {
            using (var w = Ask(url).GetResponse()) using (var s = w.GetResponseStream()) using (var o = File.Create(part)) {
                long all = w.ContentLength, n = 0; var b = new byte[1 << 16]; int k; var last = DateTime.MinValue;
                while ((k = s.Read(b, 0, b.Length)) > 0) { o.Write(b, 0, k); n += k; if ((DateTime.Now - last).TotalMilliseconds > 100) { last = DateTime.Now; got(n, all); } }
                got(n, all);
            }
            if (File.Exists(file)) File.Delete(file); File.Move(part, file);
        } catch (WebException x) { try { File.Delete(part); } catch { } if (IsOffline(x)) throw new Problem(Offline); throw new Problem("The download from " + new Uri(url).Host + " failed: " + x.Message); }
        catch (IOException x) { try { File.Delete(part); } catch { } throw new Problem("The download could not be saved: " + x.Message); }
    }
    public static void Reach(string host) { try { Dns.GetHostEntry(host); } catch { throw new Problem(Offline); } }
}

static class Find {
    // every folder on PATH: this process's, plus the saved user and machine ones (an install made a moment ago may only be there)
    public static IEnumerable<string> PathDirs() {
        var all = new List<string>();
        Action<string> add = s => { if (string.IsNullOrEmpty(s)) return; foreach (var d in Environment.ExpandEnvironmentVariables(s).Split(';')) { var t = d.Trim().Trim('"'); if (t.Length > 0 && !all.Contains(t, StringComparer.OrdinalIgnoreCase)) all.Add(t); } };
        add(Environment.GetEnvironmentVariable("PATH"));
        try { using (var k = Registry.CurrentUser.OpenSubKey("Environment")) if (k != null) add(k.GetValue("Path", "", RegistryValueOptions.DoNotExpandEnvironmentNames) as string); } catch { }
        try { using (var k = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Session Manager\Environment")) if (k != null) add(k.GetValue("Path", "", RegistryValueOptions.DoNotExpandEnvironmentNames) as string); } catch { }
        return all;
    }
    public static string OnPath(string exe) { foreach (var d in PathDirs()) { try { var f = Path.Combine(d, exe); if (File.Exists(f)) return f; } catch { } } return null; }
    public static int NodeMajor(string node) {
        try {
            var p = Process.Start(new ProcessStartInfo(node, "-v") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true });
            var o = p.StandardOutput.ReadToEnd(); if (!p.WaitForExit(15000)) { try { p.Kill(); } catch { } return 0; }
            var m = Regex.Match(o, @"v(\d+)"); return m.Success ? int.Parse(m.Groups[1].Value) : 0;
        } catch { return 0; }
    }
    // the same places the engine looks (app/engine.mjs, CLAUDE)
    public static string Claude() {
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var npm = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"npm\node_modules\@anthropic-ai\claude-code\bin\claude.exe");
        var native = Path.Combine(home, @".local\bin\claude.exe");
        if (File.Exists(npm)) return npm; if (File.Exists(native)) return native; return OnPath("claude.exe");
    }
    public static string WebView2() {
        const string id = @"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
        var spots = new[] { Tuple.Create(RegistryHive.LocalMachine, @"SOFTWARE\WOW6432Node\" + id), Tuple.Create(RegistryHive.LocalMachine, @"SOFTWARE\" + id), Tuple.Create(RegistryHive.CurrentUser, @"Software\" + id) };
        foreach (var s in spots) {
            try { using (var b = RegistryKey.OpenBaseKey(s.Item1, RegistryView.Registry64)) using (var k = b.OpenSubKey(s.Item2)) { var v = k == null ? null : k.GetValue("pv") as string; if (!string.IsNullOrEmpty(v) && v != "0.0.0.0") return v; } } catch { }
        }
        return null;
    }
}

// ---------------------------------------------------------------- the install itself

class Installer {
    public readonly Plan Plan; public readonly Report Report;
    public Installer(Plan p, Report r) { Plan = p; Report = r; }
    string Dir { get { return Plan.Dir; } }
    public const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Workstation", TestKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\WorkstationTest";
    static readonly string Temp = Path.Combine(Path.GetTempPath(), "WorkstationSetup");

    class Step { public string Key, Name; public double Weight; public Action<Step> Run; }
    List<Step> steps; double done, total; Step cur;
    void Say(Step s, string detail, int state) { Report.Line(s.Key, s.Name, detail ?? "", state); }
    void Part(double f) { Report.Progress(Math.Min(1, (done + Math.Max(0, Math.Min(1, f)) * cur.Weight) / total)); }

    public void Run() {
        Program.Note("install into " + Dir + (Plan.Test ? " (test)" : "") + " with " + string.Join(",", Plan.Extras.Select(e => e.Key)));
        steps = new List<Step> {
            new Step { Key = "node", Name = "Node.js", Weight = 10, Run = Node },
            new Step { Key = "claude", Name = "Claude Code", Weight = 10, Run = Claude },
            new Step { Key = "webview", Name = "WebView2", Weight = 5, Run = WebView },
            new Step { Key = "core", Name = "Workstation", Weight = 20, Run = s => Unzip(s, Plan.Core, Dir) },
        };
        foreach (var e in Plan.Extras) { var x = e; steps.Add(new Step { Key = "x-" + x.Key, Name = x.Name, Weight = Math.Max(4, x.Size / (40.0 * (1 << 20))), Run = s => Unzip(s, Fetch(s, x), Path.Combine(Dir, "tools", x.Key)) }); }
        steps.Add(new Step { Key = "links", Name = "Shortcuts", Weight = 1, Run = Links });
        steps.Add(new Step { Key = "entry", Name = "Uninstaller", Weight = 2, Run = Entry });
        if (Plan.Whole) steps.Add(new Step { Key = "shell", Name = "Whole desktop", Weight = 1, Run = Whole }); /* last: only once everything it starts is in place */
        total = steps.Sum(s => s.Weight); done = 0;
        Check();
        foreach (var s in steps) {
            cur = s; Say(s, "", 1); Part(0);
            try { s.Run(s); }
            catch (Problem x) { Say(s, "", 4); Program.Note(s.Name + ": " + x.Message); throw; }
            catch (Exception x) { Say(s, "", 4); Program.Note(s.Name + ": " + x); throw new Problem(s.Name + " did not install: " + x.Message); }
            done += s.Weight; Part(0);
        }
        Report.Progress(1);
    }

    // room on the drive, a folder that is safe to use, and Workstation not open over the top of itself
    void Check() {
        var core = Plan.Core = Bundled(Plan.Payload);
        if (core == null) throw new Problem("The install files are missing. Download Setup.exe again and run it.");
        if (Directory.Exists(Path.Combine(Dir, ".git")) || Directory.Exists(Path.Combine(Dir, "src"))) throw new Problem("That folder holds Workstation's source. Pick another folder.");
        Directory.CreateDirectory(Dir);
        long need = Extra.SizeOf(core, 100L << 20) + Plan.Extras.Sum(e => e.Size) + (150L << 20);
        try { var d = new DriveInfo(Path.GetPathRoot(Dir)); if (d.AvailableFreeSpace < need) throw new Problem("Not enough room on " + d.Name.TrimEnd('\\') + ". It needs " + Extra.Mb(need) + " and has " + Extra.Mb(d.AvailableFreeSpace) + " free."); } catch (Problem) { throw; } catch { }
        if (Locked(Path.Combine(Dir, "app", "WorkstationShell.exe"))) throw new Problem("Workstation is your whole desktop right now, so Setup can't replace it. Go back to the normal desktop in Settings, System, sign out and in, then run Setup again.");
        if (Locked(Path.Combine(Dir, "app", "Workstation.exe")) || Locked(Path.Combine(Dir, "node", "node.exe"))) throw new Problem("Workstation is open. Quit it from its icon by the clock, then Try again.");
        /* the whole desktop set from this folder: while its files are replaced, the next sign-in must not depend on them. Given back to
           Explorer now; the last step sets it again if it is still the choice, so a failed install leaves the normal desktop */
        if (Desktop.PointsInto(Desktop.Value(Plan.Test), Dir)) { Desktop.Clear(Dir, Plan.Test); Program.Note("the whole desktop pointed into this folder: Explorer until the install finishes"); }
    }
    public static bool Locked(string f) {
        if (!File.Exists(f)) return false;
        try { using (File.Open(f, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) return false; } catch (IOException) { return true; } catch { return false; }
    }

    void Node(Step s) {
        var own = Path.Combine(Dir, "node", "node.exe");
        if (!Plan.FreshNode) {
            var found = Find.OnPath("node.exe");
            if (found != null) { int v = Find.NodeMajor(found); if (v >= 20) { Say(s, "found v" + v, 2); return; } }
            if (File.Exists(own) && Find.NodeMajor(own) >= 20) { Say(s, "found", 2); return; }
        }
        Say(s, "finding the latest", 1);
        var list = new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.DeserializeObject(Net.Text("https://nodejs.org/dist/index.json")) as object[];
        string ver = null;
        foreach (var o in list ?? new object[0]) {
            var d = o as Dictionary<string, object>; if (d == null) continue;
            object lts, files; d.TryGetValue("lts", out lts); d.TryGetValue("files", out files);
            if (lts == null || lts is bool && !(bool)lts) continue;
            var f = files as object[]; if (f == null || !f.Any(x => (x as string) == "win-x64-zip")) continue;
            ver = d["version"] as string; break;
        }
        if (ver == null || !Regex.IsMatch(ver, @"^v\d+\.\d+\.\d+$")) throw new Problem("Could not tell which Node.js to get. Try again later.");
        Directory.CreateDirectory(Temp);
        var zip = Path.Combine(Temp, "node-" + ver + "-win-x64.zip");
        Net.Get("https://nodejs.org/dist/" + ver + "/node-" + ver + "-win-x64.zip", zip, (n, all) => { Say(s, "downloading " + ver + " · " + Extra.Mb(n) + (all > 0 ? " of " + Extra.Mb(all) : ""), 1); if (all > 0) Part(.85 * n / all); });
        Say(s, "unpacking " + ver, 1);
        var part = Path.Combine(Dir, "node.part"); var dest = Path.Combine(Dir, "node");
        if (Directory.Exists(part)) Directory.Delete(part, true);
        Extract(zip, part, 1, f => Part(.85 + .15 * f));
        if (!File.Exists(Path.Combine(part, "node.exe"))) throw new Problem("The Node.js download was not complete. Try again.");
        if (Directory.Exists(dest)) Directory.Delete(dest, true);
        Directory.Move(part, dest);
        try { File.Delete(zip); } catch { }
        Say(s, ver + " installed", 2);
    }

    void Claude(Step s) {
        var c = Find.Claude();
        if (c != null) { Say(s, "found", 2); return; }
        Net.Reach("claude.ai");
        Say(s, "installing", 1);
        var i = new ProcessStartInfo("powershell.exe", "-NoProfile -ExecutionPolicy Bypass -Command \"irm https://claude.ai/install.ps1 | iex\"") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, WindowStyle = ProcessWindowStyle.Hidden };
        var said = new StringBuilder(); string last = "";
        using (var p = new Process { StartInfo = i }) {
            DataReceivedEventHandler take = (o, e) => { if (string.IsNullOrWhiteSpace(e.Data)) return; lock (said) { said.AppendLine(e.Data); last = e.Data.Trim(); } };
            p.OutputDataReceived += take; p.ErrorDataReceived += take;
            p.Start(); p.BeginOutputReadLine(); p.BeginErrorReadLine();
            var began = DateTime.Now;
            while (!p.WaitForExit(500)) { Part(Math.Min(.95, (DateTime.Now - began).TotalSeconds / 90)); if ((DateTime.Now - began).TotalMinutes > 15) { try { p.Kill(); } catch { } throw new Problem("Claude Code took too long to install. Try again."); } }
        }
        Program.Note("claude install said: " + said);
        if (Find.Claude() == null) {
            var t = said.ToString();
            if (Regex.IsMatch(t, "could not be resolved|Unable to connect|No such host|actively refused", RegexOptions.IgnoreCase)) throw new Problem(Net.Offline);
            throw new Problem("Claude Code did not install" + (last != "" ? ": " + (last.Length > 160 ? last.Substring(0, 160) + "…" : last) : ".") + " Try again.");
        }
        Say(s, "installed", 2);
    }

    void WebView(Step s) {
        var v = Find.WebView2();
        if (v != null) { Say(s, "found", 2); return; }
        Directory.CreateDirectory(Temp);
        var f = Path.Combine(Temp, "MicrosoftEdgeWebview2Setup.exe");
        Net.Get("https://go.microsoft.com/fwlink/p/?LinkId=2124703", f, (n, all) => { Say(s, "downloading", 1); if (all > 0) Part(.3 * n / all); });
        Say(s, "installing", 1);
        using (var p = Process.Start(new ProcessStartInfo(f, "/silent /install") { UseShellExecute = false, CreateNoWindow = true })) {
            var began = DateTime.Now;
            while (!p.WaitForExit(500)) { Part(.3 + Math.Min(.65, (DateTime.Now - began).TotalSeconds / 120)); if ((DateTime.Now - began).TotalMinutes > 10) throw new Problem("WebView2 took too long to install. Try again."); }
        }
        try { File.Delete(f); } catch { }
        if (Find.WebView2() == null) throw new Problem("WebView2 did not install. Check the internet, then Try again.");
        Say(s, "installed", 2);
    }

    // the app: a core.zip beside Setup.exe wins, else the copy built into Setup.exe, written out once to the temp folder
    static string Bundled(string payload) {
        var beside = Path.Combine(payload, "core.zip"); if (File.Exists(beside)) return beside;
        using (var r = typeof(Installer).Assembly.GetManifestResourceStream("core.zip")) { if (r == null) return null;
            Directory.CreateDirectory(Temp); var f = Path.Combine(Temp, "core.zip");
            if (!File.Exists(f) || new FileInfo(f).Length != r.Length) { var part = f + ".part"; using (var o = File.Create(part)) r.CopyTo(o); if (File.Exists(f)) File.Delete(f); File.Move(part, f); }
            return f; } }
    // an optional part: beside Setup.exe if it is there, else downloaded from the release
    string Fetch(Step s, Extra x) {
        var beside = Path.Combine(Plan.Payload, x.Key + ".zip"); if (File.Exists(beside)) return beside;
        Directory.CreateDirectory(Temp); var f = Path.Combine(Temp, x.Key + ".zip");
        Net.Get(Extra.Release + x.Key + ".zip", f, (n, all) => { Say(s, "downloading · " + Extra.Mb(n) + (all > 0 ? " of " + Extra.Mb(all) : ""), 1); if (all > 0) Part(.6 * n / all); });
        return f; }

    void Unzip(Step s, string zip, string dest) {
        Directory.CreateDirectory(dest);
        Say(s, "copying", 1);
        var names = Extract(zip, dest, 0, f => { Part(f); });
        if (zip.EndsWith("core.zip")) Remember(names.Where(n => n.Length > 0));
        else Remember(new[] { "tools\\" + Path.GetFileNameWithoutExtension(zip) });
        Say(s, "done", 2);
    }

    // unpacks a zip with overwrite, never outside dest; skip drops that many leading folders (Node's zip has one). Returns the top-level names.
    public static HashSet<string> Extract(string zip, string dest, int skip, Action<double> got) {
        var top = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var root = Path.GetFullPath(dest).TrimEnd('\\') + "\\";
        Directory.CreateDirectory(root);
        try {
            using (var z = ZipFile.OpenRead(zip)) {
                long all = Math.Max(1, z.Entries.Sum(e => e.Length)), n = 0; var b = new byte[1 << 16]; var last = DateTime.MinValue;
                foreach (var e in z.Entries) {
                    var name = e.FullName.Replace('\\', '/');
                    while (name.StartsWith("./")) name = name.Substring(2);
                    var bits = name.Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
                    if (bits.Length <= skip || bits.Any(x => x == "..")) continue;
                    var rel = string.Join("\\", bits.Skip(skip));
                    var full = Path.GetFullPath(Path.Combine(root, rel));
                    if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;
                    top.Add(bits[skip]);
                    if (name.EndsWith("/")) { Directory.CreateDirectory(full); continue; }
                    Directory.CreateDirectory(Path.GetDirectoryName(full));
                    using (var i = e.Open()) using (var o = File.Create(full)) {
                        int k; while ((k = i.Read(b, 0, b.Length)) > 0) { o.Write(b, 0, k); n += k; if ((DateTime.Now - last).TotalMilliseconds > 80) { last = DateTime.Now; got(n / (double)all); } }
                    }
                    try { File.SetLastWriteTime(full, e.LastWriteTime.DateTime); } catch { }
                }
                got(1);
            }
        } catch (InvalidDataException) { throw new Problem(Path.GetFileName(zip) + " is damaged. Download Workstation Setup again."); }
        catch (UnauthorizedAccessException x) { throw new Problem("Setup may not write there: " + x.Message); }
        catch (IOException x) { if (x is FileNotFoundException) throw new Problem(Path.GetFileName(zip) + " is missing."); if (x.HResult == unchecked((int)0x80070070)) throw new Problem("The drive is full."); throw new Problem("A file is in use, so it could not be replaced. Quit Workstation, then Try again. (" + x.Message + ")"); }
        return top;
    }

    // setup.txt lists what Setup put in the folder, so removing it never touches anything else
    void Remember(IEnumerable<string> names) {
        var f = Path.Combine(Dir, "setup.txt");
        var have = File.Exists(f) ? File.ReadAllLines(f).Where(l => l.Trim().Length > 0 && !l.StartsWith("#")).ToList() : new List<string>();
        foreach (var n in names.Concat(new[] { "setup.txt", "Setup.exe" })) if (!have.Contains(n, StringComparer.OrdinalIgnoreCase)) have.Add(n);
        if (Directory.Exists(Path.Combine(Dir, "node")) && !have.Contains("node", StringComparer.OrdinalIgnoreCase) && File.Exists(Path.Combine(Dir, "node", "node.exe"))) have.Add("node");
        File.WriteAllLines(f, new[] { "# What Workstation Setup put here. Removing Workstation removes these (and data, brain and backgrounds only if you say so)." }.Concat(have));
    }

    void Links(Step s) {
        if (Plan.Test) { Say(s, "skipped in a test", 3); return; }
        var exe = Path.Combine(Dir, "app", "Workstation.exe");
        foreach (var where in new[] { Environment.GetFolderPath(Environment.SpecialFolder.Programs), Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory) }) {
            Directory.CreateDirectory(where);
            Shortcut(Path.Combine(where, "Workstation.lnk"), exe);
        }
        Say(s, "Start menu and desktop", 2);
    }
    public static void Shortcut(string lnk, string exe) {
        dynamic sh = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic l = sh.CreateShortcut(lnk); l.TargetPath = exe; l.WorkingDirectory = Path.GetDirectoryName(exe); l.Description = "Workstation, with Tiffany"; l.IconLocation = exe + ",0"; l.Save();
    }
    public static string Target(string lnk) {
        try { if (!File.Exists(lnk)) return null; dynamic sh = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")); dynamic l = sh.CreateShortcut(lnk); return (string)l.TargetPath; } catch { return null; }
    }

    /// The whole desktop, when you chose it: set through the shell core, for this account only, from the next sign-in. If it can't be
    /// set, nothing is left half set and Workstation simply runs alongside the normal desktop; the install itself still counts.
    void Whole(Step s) {
        try { Desktop.Set(Dir, Plan.Test); Say(s, Plan.Test ? "set in the test key" : "from your next sign-in", 2); Program.Note("whole desktop set" + (Plan.Test ? " (test key)" : "")); }
        catch (Problem x) { Plan.WholeFailed = "Installed, but it could not become your whole desktop, so it runs alongside the normal one. You can try again in Settings, System."; Say(s, "alongside instead", 4); Program.Note("whole desktop not set: " + x.Message); }
    }

    void Entry(Step s) {
        var me = Application.ExecutablePath; var copy = Path.Combine(Dir, "Setup.exe");
        if (!me.Equals(copy, StringComparison.OrdinalIgnoreCase)) File.Copy(me, copy, true);
        Remember(new string[0]);
        long kb = 0; foreach (var n in new[] { "app", "node", "tools" }) kb += Size(Path.Combine(Dir, n)) / 1024;
        var ver = "0.1.0"; try { var m = Regex.Match(File.ReadAllText(Path.Combine(Dir, "app", "version.json")), "\"version\"\\s*:\\s*\"([^\"]+)\""); if (m.Success) ver = m.Groups[1].Value; } catch { }
        using (var k = Registry.CurrentUser.CreateSubKey(Plan.Test ? TestKey : Key)) {
            k.SetValue("DisplayName", Plan.Test ? "Workstation Test" : "Workstation");
            k.SetValue("DisplayIcon", Path.Combine(Dir, "app", "Workstation.exe"));
            k.SetValue("DisplayVersion", ver);
            k.SetValue("Publisher", "Workstation");
            k.SetValue("UninstallString", Program.Q(copy) + " /uninstall");
            k.SetValue("QuietUninstallString", Program.Q(copy) + " /uninstall");
            k.SetValue("InstallLocation", Dir);
            k.SetValue("EstimatedSize", (int)Math.Min(int.MaxValue, kb), RegistryValueKind.DWord);
            k.SetValue("NoModify", 1, RegistryValueKind.DWord); k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }
        Say(s, Plan.Test ? "test entry" : "in Installed apps", 2);
    }
    public static long Size(string d) { try { return Directory.Exists(d) ? new DirectoryInfo(d).EnumerateFiles("*", SearchOption.AllDirectories).Sum(f => f.Length) : 0; } catch { return 0; } }
}

// ---------------------------------------------------------------- removing it again

class Remover {
    readonly string Dir; readonly bool Test; public bool Keep;
    public Report Report = new Report();
    public Remover(string dir, bool test, bool keep) { Dir = dir; Test = test; Keep = keep; }
    public void Run() {
        /* the whole desktop goes first, before any file: a sign-in must never look for a desktop that is gone. Removing it from inside
           the whole desktop also brings Explorer back now and closes Workstation, so its files can go */
        var running = !Test && Desktop.Running(Dir);
        if (Desktop.PointsInto(Desktop.Value(Test), Dir) || running) {
            Report.Line("desktop", "Normal desktop", "", 1);
            try { Desktop.Clear(Dir, Test); } catch (Problem) { Report.Line("desktop", "Normal desktop", "", 4); throw; }
            if (running) Desktop.StepAside(Dir, d => Report.Line("desktop", "Normal desktop", d, 1));
            Report.Line("desktop", "Normal desktop", "Windows Explorer is back", 2); Program.Note("the whole desktop was given back to Explorer before any file was removed" + (Test ? " (test key)" : ""));
        }
        if (Installer.Locked(Path.Combine(Dir, "app", "Workstation.exe")) || Installer.Locked(Path.Combine(Dir, "node", "node.exe"))) throw new Problem("Workstation is open. Quit it from its icon by the clock, then Try again.");
        if (Directory.Exists(Path.Combine(Dir, ".git")) || Directory.Exists(Path.Combine(Dir, "src"))) throw new Problem("That folder holds Workstation's source, so Setup will not remove it.");
        var f = Path.Combine(Dir, "setup.txt");
        var list = File.Exists(f) ? File.ReadAllLines(f).Where(l => l.Trim().Length > 0 && !l.StartsWith("#")).Select(l => l.Trim()).ToList()
                                  : new List<string> { "app", "node", @"tools\blender", @"tools\godot", @"tools\ffmpeg", @"tools\openrgb", "LICENSE", "THIRD-PARTY-NOTICES.txt", "README.txt", "Setup.exe", "setup.txt" };
        if (!Keep) list.AddRange(new[] { "data", "brain", "backgrounds" });
        Report.Line("files", "Files", "", 1);
        int i = 0;
        foreach (var n in list) {
            Report.Progress(.8 * i++ / Math.Max(1, list.Count));
            if (n.Contains("..") || Path.IsPathRooted(n)) continue;
            var p = Path.Combine(Dir, n);
            try { for (int k = 0; ; k++) try { if (Directory.Exists(p)) Directory.Delete(p, true); else if (File.Exists(p)) File.Delete(p); break; } catch (Exception) { if (k >= 80) throw; Thread.Sleep(250); } } /* the Setup.exe that started this copy, or a program just ended, may take a moment to let go */
            catch (Exception x) { Report.Line("files", "Files", "", 4); throw new Problem("Could not remove " + n + ": " + x.Message); }
        }
        try { if (Directory.Exists(Path.Combine(Dir, "tools")) && !Directory.EnumerateFileSystemEntries(Path.Combine(Dir, "tools")).Any()) Directory.Delete(Path.Combine(Dir, "tools")); } catch { }
        try { if (!Directory.EnumerateFileSystemEntries(Dir).Any()) Directory.Delete(Dir); } catch { }
        Report.Line("files", "Files", Keep ? "your data and brain are kept" : "", 2);
        Report.Line("links", "Shortcuts", "", 1);
        if (!Test) foreach (var where in new[] { Environment.GetFolderPath(Environment.SpecialFolder.Programs), Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Environment.GetFolderPath(Environment.SpecialFolder.Startup) /* Start with Windows */ }) {
            var l = Path.Combine(where, "Workstation.lnk"); var t = Installer.Target(l);
            if (t != null && t.StartsWith(Dir + "\\", StringComparison.OrdinalIgnoreCase)) try { File.Delete(l); } catch { }
        }
        Report.Line("links", "Shortcuts", Test ? "none in a test" : "", 2); Report.Progress(.9);
        Report.Line("entry", "Uninstall entry", "", 1);
        try { Registry.CurrentUser.DeleteSubKeyTree(Test ? Installer.TestKey : Installer.Key, false); } catch { }
        Report.Line("entry", "Uninstall entry", "", 2); Report.Progress(1);
    }
}

// ---------------------------------------------------------------- the whole-desktop edition: the shell setting, for this account only
// Windows starts the program named in HKCU\...\Winlogon\Shell at sign-in instead of Explorer. Setup sets it only when you choose the whole
// desktop, only after everything else is in place, and only through the shell core itself (WorkstationShell.exe --install, which never
// points at a missing file). Removing it always comes before any file goes. A test run uses the core's test key instead
// (HKCU\Software\WorkstationShellTest\Winlogon, --test), so a test never changes how this PC starts.

static class Desktop {
    const string Real = @"Software\Microsoft\Windows NT\CurrentVersion\Winlogon", TestKey = @"Software\WorkstationShellTest\Winlogon";
    static readonly string[] Opener = { @"Folder\shell\open\command", @"Folder\shell\explore\command", @"CLSID\{52205fd8-5dfb-447d-801a-d0b52f2e83e1}\shell\opennewwindow\command" };
    public static string Value(bool test) { try { using (var k = Registry.CurrentUser.OpenSubKey(test ? TestKey : Real)) return k == null ? null : k.GetValue("Shell") as string; } catch { return null; } }
    public static bool IsOurs(string v) { return v != null && v.IndexOf("WorkstationShell.exe", StringComparison.OrdinalIgnoreCase) >= 0; }
    /// The setting names the shell core in this install folder.
    public static bool PointsInto(string v, string dir) { return IsOurs(v) && v.Trim().Trim('"').StartsWith(dir.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase); }
    static string Core(string dir) { return Path.Combine(dir, "app", "WorkstationShell.exe"); }

    /// Runs the core with --status, --install or --remove (--test in a test) and reads the JSON it prints; null if it didn't answer.
    static Dictionary<string, object> Ask(string dir, string what, bool test) {
        try {
            using (var p = Process.Start(new ProcessStartInfo(Core(dir), what + (test ? " --test" : "")) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, WorkingDirectory = Path.Combine(dir, "app") })) {
                var o = p.StandardOutput.ReadToEndAsync(); if (!p.WaitForExit(20000)) { try { p.Kill(); } catch { } return null; }
                return new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(o.Result);
            }
        } catch { return null; }
    }

    /// Makes the whole desktop this account's shell from the next sign-in. If anything is wrong, nothing is left set and it says why.
    public static void Set(string dir, bool test) {
        if (!File.Exists(Core(dir)) || !File.Exists(Path.Combine(dir, "app", "Workstation.exe"))) throw new Problem("the desktop's shell is not in this download");
        if (Ask(dir, "--status", test) == null) throw new Problem("the desktop's shell did not start on this PC");
        var r = Ask(dir, "--install", test); object e = null; var v = Value(test);
        if (r == null || r.TryGetValue("error", out e) && e != null || !PointsInto(v, dir) || !File.Exists(v.Trim().Trim('"'))) {
            try { Clear(dir, test); } catch { }
            throw new Problem(e != null ? Convert.ToString(e) : "the setting did not take");
        }
    }

    /// Gives the next sign-in back to Explorer: through the core when it is there (it puts folder opening back exactly as it was), then
    /// directly for anything left. Only ever removes our own lines; throws if the setting is still ours after all that.
    public static void Clear(string dir, bool test) {
        if (File.Exists(Core(dir))) Ask(dir, "--remove", test);
        try { using (var k = Registry.CurrentUser.OpenSubKey(test ? TestKey : Real, true)) if (k != null && IsOurs(k.GetValue("Shell") as string)) k.DeleteValue("Shell", false); } catch { }
        foreach (var key in Opener) try { /* folder opening left pointing at a core that is about to go */
            using (var k = Registry.CurrentUser.OpenSubKey((test ? @"Software\WorkstationShellTest\Classes\" : @"Software\Classes\") + key, true)) { var c = k == null ? null : k.GetValue("") as string; if (c != null && IsOurs(c) && c.IndexOf("--open", StringComparison.OrdinalIgnoreCase) >= 0) { k.DeleteValue("", false); k.DeleteValue("DelegateExecute", false); } }
        } catch { }
        if (IsOurs(Value(test))) throw new Problem("Could not give the desktop back to Windows Explorer, so nothing was removed. Try again, or press Ctrl+Shift+Win+E first.");
    }

    /// Programs running from inside the install folder, Setup's own copy aside.
    static List<Process> From(string dir) {
        var me = Process.GetCurrentProcess().Id; var l = new List<Process>();
        foreach (var p in Process.GetProcesses()) { try { if (p.Id != me && p.MainModule.FileName.StartsWith(dir.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)) l.Add(p); } catch { } }
        return l;
    }
    /// The whole desktop is running from this folder right now (its shell core, or the copy asleep after handing over to an update).
    public static bool Running(string dir) { return From(Path.Combine(dir, "app")).Any(p => p.ProcessName.StartsWith("WorkstationShell", StringComparison.OrdinalIgnoreCase)); }
    static bool ExplorerUp() {
        var t = FindWindow("Shell_TrayWnd", null); uint pid; if (t == IntPtr.Zero) return false; GetWindowThreadProcessId(t, out pid);
        try { using (var p = Process.GetProcessById((int)pid)) return p.ProcessName.Equals("explorer", StringComparison.OrdinalIgnoreCase); } catch { return false; }
    }
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);

    /// Removing Workstation from inside the whole desktop (never in a test): the core is asked to step aside, as its escape key does, so
    /// Explorer comes back now; Workstation is asked to quit (the signal Workstation.cs QuitWhenAsked waits for); then whatever still
    /// runs from the folder (the core, asleep now, and its helpers) is ended, so the files can go.
    public static void StepAside(string dir, Action<string> say) {
        if (!ExplorerUp()) {
            say("bringing back Windows Explorer");
            try { using (var c = new System.IO.Pipes.NamedPipeClientStream(".", "workstation-shell", System.IO.Pipes.PipeDirection.InOut)) { c.Connect(3000); var w = new StreamWriter(c, new UTF8Encoding(false)); w.WriteLine("{\"id\":1,\"do\":\"explorer\"}"); w.Flush(); var r = new StreamReader(c, new UTF8Encoding(false)).ReadLineAsync(); r.Wait(8000); } } catch (Exception x) { Program.Note("asking the shell core to step aside: " + x.Message); }
            for (int i = 0; i < 120 && !ExplorerUp(); i++) Thread.Sleep(250);
            if (!ExplorerUp()) { /* it didn't answer: end it and start Explorer here (the setting is Explorer's again already) */
                foreach (var p in From(Path.Combine(dir, "app")).Where(p => p.ProcessName.StartsWith("WorkstationShell", StringComparison.OrdinalIgnoreCase))) try { p.Kill(); } catch { }
                Thread.Sleep(3000); if (!ExplorerUp()) try { Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe")) { UseShellExecute = true }); } catch { }
                for (int i = 0; i < 120 && !ExplorerUp(); i++) Thread.Sleep(250);
            }
        }
        say("closing Workstation");
        var family = Family(From(dir).Where(p => p.ProcessName.Equals("Workstation", StringComparison.OrdinalIgnoreCase)).Select(p => p.Id)); /* before it quits: its pages' WebView2 programs keep its working folder (app) open after it is gone */
        using (var e = new EventWaitHandle(false, EventResetMode.ManualReset, QuitName(Path.Combine(dir, "app")))) {
            e.Set(); for (int i = 0; i < 80 && From(dir).Any(p => p.ProcessName.Equals("Workstation", StringComparison.OrdinalIgnoreCase)); i++) Thread.Sleep(250);
            foreach (var p in From(dir)) try { p.Kill(); p.WaitForExit(5000); } catch { }
        }
        /* Workstation's pages run in WebView2's own programs (installed with Windows, so not "from" the folder), which outlive it and keep
           its folder open: the ones it started (found by parent before it quit), and any started for this folder's browser data, are
           ended too, never anyone else's */
        int ended = 0; foreach (var id in family) try { using (var p = Process.GetProcessById(id)) if (!p.HasExited && p.ProcessName.Equals("msedgewebview2", StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(3000); ended++; } } catch { }
        Program.Note("ended " + ended + " of Workstation's page programs (" + family.Count + " in its family)");
        try {
            using (var q = new System.Management.ManagementObjectSearcher("SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name = 'msedgewebview2.exe'"))
                foreach (System.Management.ManagementObject o in q.Get()) { var c = o["CommandLine"] as string; if (c != null && c.IndexOf(dir.TrimEnd('\\') + "\\data\\", StringComparison.OrdinalIgnoreCase) >= 0) try { using (var p = Process.GetProcessById(Convert.ToInt32(o["ProcessId"]))) { p.Kill(); p.WaitForExit(3000); } } catch { } }
        } catch (Exception x) { Program.Note("ending Workstation's pages: " + x.Message); }
        Thread.Sleep(1000);
    }
    /// Every program these started, and those they started in turn (by parent process), with the roots themselves.
    static HashSet<int> Family(IEnumerable<int> roots) {
        var fam = new HashSet<int>(roots); if (fam.Count == 0) return fam;
        try {
            var all = new List<int[]>(); using (var q = new System.Management.ManagementObjectSearcher("SELECT ProcessId, ParentProcessId FROM Win32_Process")) foreach (System.Management.ManagementObject o in q.Get()) all.Add(new[] { Convert.ToInt32(o["ProcessId"]), Convert.ToInt32(o["ParentProcessId"]) });
            for (bool grew = true; grew; ) { grew = false; foreach (var t in all) if (!fam.Contains(t[0]) && fam.Contains(t[1])) { fam.Add(t[0]); grew = true; } }
        } catch (Exception x) { Program.Note("finding Workstation's programs: " + x.Message); }
        return fam;
    }
    /// The same name Workstation.cs QuitName makes: one per app folder.
    public static string QuitName(string appDir) { using (var h = System.Security.Cryptography.SHA1.Create()) return "Local\\WorkstationQuit." + BitConverter.ToString(h.ComputeHash(Encoding.UTF8.GetBytes(Path.GetFullPath(appDir).TrimEnd('\\').ToLowerInvariant()))).Replace("-", "").Substring(0, 16); }
    [DllImport("user32")] static extern bool ExitWindowsEx(uint how, uint reason);
    /// After choosing the whole desktop: signing out is how it starts.
    public static void SignOut() { ExitWindowsEx(0 /* EWX_LOGOFF */, 0x80000000 | 0x00040000 | 0x4 /* planned, by an app, a change of set-up */); }
}

// ---------------------------------------------------------------- Tiffany's ring: a short loop of the real one, rendered by the desktop's own engine
// installer/ring/render.mjs draws the home screen's Ring in headless Edge on the graphics card and packs each loop (idle, speak, bright) as JPEG frames.
// A thread keeps time to the frame (30 a second), decodes the next picture off the window's thread, crossfades between loops, and hands it over.

class Reel {
    public byte[][] Frames; public int Fps, Width, Height;
    public static Reel Load(string name) {
        using (var s = typeof(Reel).Assembly.GetManifestResourceStream(name)) {
            if (s == null) return null;
            var r = new BinaryReader(s);
            if (new string(r.ReadChars(4)) != "RING") return null;
            var x = new Reel(); int n = r.ReadInt32(); x.Fps = r.ReadInt32(); x.Width = r.ReadInt32(); x.Height = r.ReadInt32();
            x.Frames = new byte[n][]; for (int i = 0; i < n; i++) x.Frames[i] = r.ReadBytes(r.ReadInt32());
            return x;
        }
    }
    public Bitmap Frame(int i) {
        using (var ms = new MemoryStream(Frames[((i % Frames.Length) + Frames.Length) % Frames.Length])) using (var img = Image.FromStream(ms)) {
            var b = new Bitmap(Width, Height, PixelFormat.Format32bppPArgb);
            using (var g = Graphics.FromImage(b)) { g.CompositingMode = CompositingMode.SourceCopy; g.DrawImage(img, 0, 0, Width, Height); }
            return b;
        }
    }
}

class Player : IDisposable {
    [DllImport("winmm")] static extern uint timeBeginPeriod(uint p);
    [DllImport("winmm")] static extern uint timeEndPeriod(uint p);
    readonly Dictionary<string, Reel> reels = new Dictionary<string, Reel>();
    readonly Action<Bitmap> show; readonly Thread thread; volatile bool alive = true;
    public volatile bool Playing;
    volatile string kind = "idle", from = null; long fadeAt; const double Fade = .8;
    readonly Stopwatch clock = Stopwatch.StartNew();
    public Player(Action<Bitmap> show) {
        this.show = show;
        foreach (var k in new[] { "idle", "speak", "bright" }) { var r = Reel.Load("ring-" + k + ".pack"); if (r != null) reels[k] = r; }
        thread = new Thread(Run) { IsBackground = true, Name = "ring", Priority = ThreadPriority.AboveNormal }; thread.Start();
    }
    public bool Ready { get { return reels.ContainsKey("idle"); } }
    public void Kind(string k) { if (k == kind || !reels.ContainsKey(k)) return; from = kind; fadeAt = clock.ElapsedTicks; kind = k; }
    // one picture for this moment: the current loop, blended over the last one while they cross
    public Bitmap At(double t) {
        Reel a; if (!reels.TryGetValue(kind, out a)) return null;
        int i = (int)Math.Floor(t * a.Fps);
        var b = a.Frame(i); var f = from; double w = (clock.ElapsedTicks - fadeAt) / (double)Stopwatch.Frequency / Fade;
        if (f != null && w < 1 && reels.ContainsKey(f)) {
            using (var old = reels[f].Frame(i)) using (var mix = new Bitmap(b.Width, b.Height, PixelFormat.Format32bppPArgb)) using (var g = Graphics.FromImage(mix)) {
                g.DrawImageUnscaled(old, 0, 0);
                var m = new ColorMatrix { Matrix33 = (float)(w * w * (3 - 2 * w)) };
                using (var ia = new ImageAttributes()) { ia.SetColorMatrix(m); g.DrawImage(b, new Rectangle(0, 0, b.Width, b.Height), 0, 0, b.Width, b.Height, GraphicsUnit.Pixel, ia); }
                b.Dispose(); return (Bitmap)mix.Clone();
            }
        } else if (f != null && w >= 1) from = null;
        return b;
    }
    void Run() {
        timeBeginPeriod(1);
        try {
            double frame = 1.0 / 30, next = clock.Elapsed.TotalSeconds;
            while (alive) {
                if (!Playing) { Thread.Sleep(50); next = clock.Elapsed.TotalSeconds; continue; }
                next += frame; double now = clock.Elapsed.TotalSeconds;
                if (next < now - frame * 3) next = now + frame;          // fell behind (a busy moment): pick up again rather than rush
                while (alive && clock.Elapsed.TotalSeconds < next - .002) Thread.Sleep(1);
                try { var b = At(next); if (b != null) show(b); } catch { }
            }
        } finally { timeEndPeriod(1); }
    }
    public void Dispose() { alive = false; }
}

// ---------------------------------------------------------------- the window

class SetupForm : Form {
    [DllImport("dwmapi")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int n);
    [DllImport("user32")] static extern uint GetDpiForWindow(IntPtr h);

    enum Page { Main, Edition, Busy, Done, Failed, Remove, Removing, Removed }
    class Line { public string Key, Name, Detail; public int State; public double Born; }
    class Hit { public string Id; public RectangleF R; public bool On = true; }

    const float W = 600, H = 640;
    readonly Plan plan; readonly string removeDir; Page page;
    readonly List<Line> lines = new List<Line>(); Player player; Bitmap hero; int painted; readonly object heroLock = new object();
    readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer { Interval = 33 };
    readonly Stopwatch clock = Stopwatch.StartNew();
    double phase, speed = .22, shine, progress, shownProgress, last;
    float S = 1; string error = "", status = ""; bool keepData = true, keys;
    List<Hit> hits = new List<Hit>(); string hover, press, focus;
    readonly Dictionary<string, float> glowOf = new Dictionary<string, float>();
    Font fTitle, fSub, fBody, fBold, fSmall, fButton, fTiny;
    string shotDir; public bool Failed;
    public string ShotDir { get { return shotDir; } set { shotDir = value; if (value != null) ShowInTaskbar = false; } }

    public SetupForm(Plan p, string remove) {
        plan = p; removeDir = remove; page = remove != null ? Page.Remove : Page.Main;
        Text = remove != null ? "Remove Workstation" : "Workstation Setup";
        FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None;
        BackColor = Color.Black; DoubleBuffered = true; KeyPreview = true; MaximizeBox = false; Icon = Cube();
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
        tick.Tick += (s, e) => Frame();
        player = new Player(b => Post(() => { lock (heroLock) { if (hero != null) hero.Dispose(); hero = b; } painted++; if (Visible) Invalidate(new Rectangle(0, 0, ClientSize.Width, (int)(244 * S))); }));
        try { lock (heroLock) hero = player.At(0); } catch { }
        Fonts();
    }

    protected override CreateParams CreateParams { get { var c = base.CreateParams; c.Style |= 0x00C00000 | 0x00040000 | 0x00020000 | 0x00080000; return c; } } // caption + thick frame: Windows gives it a shadow and round corners; the frame itself is drawn away below

    protected override void OnHandleCreated(EventArgs e) {
        base.OnHandleCreated(e);
        int on = 1, round = 2, mica = 2, border = 0x302620; // a dark border (0x00BBGGRR)
        try { DwmSetWindowAttribute(Handle, 20, ref on, 4); DwmSetWindowAttribute(Handle, 33, ref round, 4); DwmSetWindowAttribute(Handle, 38, ref mica, 4); DwmSetWindowAttribute(Handle, 34, ref border, 4); } catch { }
        try { S = GetDpiForWindow(Handle) / 96f; } catch { S = DeviceDpi / 96f; }
        if (S <= 0) S = 1;
        Fonts();
        var wa = Screen.FromPoint(Cursor.Position).WorkingArea;
        var w = (int)(W * S); var h = (int)(H * S);
        if (ShotDir != null) Bounds = new Rectangle(-32000, -32000, w, h);   // a test run with pictures stays off your screen
        else Bounds = new Rectangle(wa.Left + (wa.Width - w) / 2, wa.Top + Math.Max(0, (wa.Height - h) / 2), w, h);
    }
    protected override bool ShowWithoutActivation { get { return ShotDir != null; } }

    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x83 && m.WParam != IntPtr.Zero) { m.Result = IntPtr.Zero; return; }  // WM_NCCALCSIZE: the whole window is ours to draw
        if (m.Msg == 0x84) {                                                                // WM_NCHITTEST: drag by the top, never resize
            var p = PointToClient(new Point((short)(m.LParam.ToInt64() & 0xFFFF), (short)((m.LParam.ToInt64() >> 16) & 0xFFFF)));
            float x = p.X / S, y = p.Y / S;
            m.Result = (IntPtr)(y < 44 && !hits.Any(h => h.R.Contains(x, y)) ? 2 : 1); return;
        }
        if (m.Msg == 0x2E0) {                                                               // WM_DPICHANGED: a new size for the new screen
            S = ((int)m.WParam & 0xFFFF) / 96f; Fonts();
            var r = (RECT)Marshal.PtrToStructure(m.LParam, typeof(RECT));
            Bounds = new Rectangle(r.L, r.T, (int)(W * S), (int)(H * S)); Invalidate(); m.Result = IntPtr.Zero; return;
        }
        base.WndProc(ref m);
    }
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }

    static FontFamily Fam(params string[] names) { foreach (var n in names) try { return new FontFamily(n); } catch { } return FontFamily.GenericSansSerif; }
    void Fonts() {
        var title = Fam("Bahnschrift SemiLight", "Bahnschrift", "Segoe UI Light"); var text = Fam("Segoe UI Variable Text", "Segoe UI"); var bold = Fam("Segoe UI Variable Text Semibold", "Segoe UI Semibold", "Segoe UI");
        var disp = Fam("Segoe UI Variable Display Semib", "Segoe UI Semibold", "Segoe UI");
        fTitle = new Font(title, 34, FontStyle.Regular, GraphicsUnit.Pixel); fSub = new Font(text, 15, FontStyle.Regular, GraphicsUnit.Pixel);
        fBody = new Font(text, 13.5f, FontStyle.Regular, GraphicsUnit.Pixel); fBold = new Font(bold, 14, FontStyle.Regular, GraphicsUnit.Pixel);
        fSmall = new Font(text, 12, FontStyle.Regular, GraphicsUnit.Pixel); fButton = new Font(disp, 15, FontStyle.Regular, GraphicsUnit.Pixel); fTiny = new Font(bold, 11, FontStyle.Regular, GraphicsUnit.Pixel);
    }

    // ---- life: the ring turns about 30 times a second, only while you can see the window
    protected override void OnShown(EventArgs e) {
        base.OnShown(e); tick.Start(); player.Playing = true; last = clock.Elapsed.TotalSeconds;
        if (ShotDir != null) Shots();
    }
    protected override void OnResize(EventArgs e) { base.OnResize(e); if (WindowState == FormWindowState.Minimized) { tick.Stop(); player.Playing = false; } else if (Visible) { player.Playing = true; last = clock.Elapsed.TotalSeconds; tick.Start(); } }
    protected override void OnVisibleChanged(EventArgs e) { base.OnVisibleChanged(e); if (!Visible) { tick.Stop(); if (player != null) player.Playing = false; } }
    protected override void OnFormClosing(FormClosingEventArgs e) { if ((page == Page.Busy || page == Page.Removing) && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; return; } tick.Stop(); player.Dispose(); base.OnFormClosing(e); }

    void Frame() {
        double now = clock.Elapsed.TotalSeconds, dt = Math.Min(.1, now - last); last = now;
        double want = page == Page.Busy || page == Page.Removing ? .5 : page == Page.Done || page == Page.Removed ? .14 : .22;
        speed += (want - speed) * Math.Min(1, dt * 2); phase += speed * dt;
        shine += ((page == Page.Done ? 1 : 0) - shine) * Math.Min(1, dt * 1.6);
        shownProgress += (progress - shownProgress) * Math.Min(1, dt * 6);
        bool moving = Math.Abs(progress - shownProgress) > .001 || lines.Any(l => now - l.Born < .6 || l.State == 1) || page == Page.Done && shine < .99;
        foreach (var k in glowOf.Keys.ToList()) { float to = k == hover || keys && k == focus ? 1 : 0, v = glowOf[k] + (to - glowOf[k]) * (float)Math.Min(1, dt * 10); if (Math.Abs(v - glowOf[k]) > .002) moving = true; glowOf[k] = Math.Abs(to - v) < .01 ? to : v; }
        if (moving) Invalidate();
        player.Kind(page == Page.Busy || page == Page.Removing ? "speak" : page == Page.Done || page == Page.Removed ? "bright" : "idle");
    }

    // ---- drawing (everything in 96-dpi units; S scales it to the screen)
    static Color C(int a, int r, int g, int b) { return Color.FromArgb(Math.Max(0, Math.Min(255, a)), r, g, b); }
    static readonly Color Blue = Color.FromArgb(91, 155, 255), Text1 = Color.FromArgb(238, 241, 247), Soft = Color.FromArgb(182, 189, 204), Dim = Color.FromArgb(135, 144, 163), Red = Color.FromArgb(255, 110, 110);
    static GraphicsPath Round(RectangleF r, float rad) {
        var p = new GraphicsPath(); float d = Math.Min(rad * 2, Math.Min(r.Width, r.Height));
        p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure(); return p;
    }
    static void Glow(Graphics g, RectangleF r, float rad, Color c, float amount) {
        if (amount <= .01f) return;
        for (int i = 4; i >= 1; i--) { var o = i * 2.2f; using (var p = Round(RectangleF.Inflate(r, o, o), rad + o)) using (var pen = new Pen(C((int)(amount * c.A * (5 - i) / 18f), c.R, c.G, c.B), 2.4f)) g.DrawPath(pen, p); }
    }
    float G(string id) { float v; if (!glowOf.TryGetValue(id, out v)) glowOf[id] = v = 0; return v; }
    Hit Add(string id, RectangleF r, bool on = true) { var h = new Hit { Id = id, R = r, On = on }; hits.Add(h); return h; }
    void Write(Graphics g, string s, Font f, Color c, RectangleF r, StringAlignment h = StringAlignment.Near, StringAlignment v = StringAlignment.Center, bool wrap = false, StringTrimming trim = StringTrimming.EllipsisCharacter) {
        using (var b = new SolidBrush(c)) using (var sf = new StringFormat { Alignment = h, LineAlignment = v, Trimming = trim }) { if (!wrap) sf.FormatFlags = StringFormatFlags.NoWrap; g.DrawString(s, f, b, r, sf); }
    }

    protected override void OnPaint(PaintEventArgs e) { Draw(e.Graphics, S); }

    void Draw(Graphics g, float s) {
        g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit; g.InterpolationMode = InterpolationMode.Bilinear; g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.Clear(Color.Black);
        g.ScaleTransform(s, s);
        hits = new List<Hit>();
        double now = clock.Elapsed.TotalSeconds;
        // a faint blue wash from the top, then the ring
        Hero(g);
        using (var br = new LinearGradientBrush(new RectangleF(0, 0, W, 300), C(22, 40, 80, 170), C(0, 0, 0, 0), 90f)) g.FillRectangle(br, 0, 0, W, 300);   // a faint blue wash from the top, over the ring too, so there is no edge
        // the top bar: name, minimise, close
        Write(g, Text.ToUpperInvariant(), fTiny, C(150, 135, 144, 163), new RectangleF(22, 8, 300, 28));
        var mn = Add("min", new RectangleF(W - 92, 0, 46, 36)); var cl = Add("close", new RectangleF(W - 46, 0, 46, 36), page != Page.Busy && page != Page.Removing);
        if (G("min") > 0) using (var b = new SolidBrush(C((int)(40 * G("min")), 255, 255, 255))) g.FillRectangle(b, mn.R);
        if (G("close") > 0 && cl.On) using (var b = new SolidBrush(C((int)(255 * G("close")), 196, 43, 28))) g.FillRectangle(b, cl.R);
        using (var pen = new Pen(C(200, 200, 206, 218), 1.1f)) { g.DrawLine(pen, mn.R.X + 18, 18, mn.R.X + 28, 18); pen.Color = cl.On ? C(220, 220, 226, 236) : C(70, 200, 206, 218); g.DrawLine(pen, cl.R.X + 18, 13, cl.R.X + 28, 23); g.DrawLine(pen, cl.R.X + 28, 13, cl.R.X + 18, 23); }
        if (keys) foreach (var id in new[] { "min", "close" }) if (focus == id) using (var p = new Pen(C(200, 91, 155, 255), 1.5f)) g.DrawRectangle(p, Rectangle.Round(RectangleF.Inflate(id == "min" ? mn.R : cl.R, -3, -3)));

        switch (page) {
            case Page.Main: Main(g); break;
            case Page.Edition: EditionPage(g); break;
            case Page.Remove: RemovePage(g); break;
            default: Progress(g, now); break;
        }
    }

    // the ring, on the window's own black, its edges feathered away so no box shows
    static readonly RectangleF HeroAt = new RectangleF(W / 2 - 120, 22, 240, 210);
    void Hero(Graphics g) {
        lock (heroLock) {
            if (hero == null) return;
            var im = g.InterpolationMode; var pm = g.PixelOffsetMode; g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            using (var ia = new ImageAttributes()) { ia.SetWrapMode(WrapMode.TileFlipXY); g.DrawImage(hero, Rectangle.Round(HeroAt), 0, 0, hero.Width, hero.Height, GraphicsUnit.Pixel, ia); }
            g.InterpolationMode = im; g.PixelOffsetMode = pm;
        }
        var r = HeroAt; const float f = 16;
        using (var b = new LinearGradientBrush(new RectangleF(r.X - 1, r.Y, f + 1, r.Height), Color.Black, Color.FromArgb(0, 0, 0, 0), 0f)) g.FillRectangle(b, r.X - 1, r.Y, f + 1, r.Height);
        using (var b = new LinearGradientBrush(new RectangleF(r.Right - f, r.Y, f + 1, r.Height), Color.FromArgb(0, 0, 0, 0), Color.Black, 0f)) g.FillRectangle(b, r.Right - f, r.Y, f + 1, r.Height);
        using (var b = new LinearGradientBrush(new RectangleF(r.X, r.Y - 1, r.Width, f + 1), Color.Black, Color.FromArgb(0, 0, 0, 0), 90f)) g.FillRectangle(b, r.X, r.Y - 1, r.Width, f + 1);
        using (var b = new LinearGradientBrush(new RectangleF(r.X, r.Bottom - f, r.Width, f + 1), Color.FromArgb(0, 0, 0, 0), Color.Black, 90f)) g.FillRectangle(b, r.X, r.Bottom - f, r.Width, f + 1);
    }

    void Heading(Graphics g, string title, string sub, Color subColour) {
        Write(g, title, fTitle, Text1, new RectangleF(0, 200, W, 44), StringAlignment.Center);
        Write(g, sub, fSub, subColour, new RectangleF(40, 244, W - 80, 40), StringAlignment.Center, StringAlignment.Near, true);
    }

    void Main(Graphics g) {
        Heading(g, "Workstation", "Your living desktop, with Tiffany.", Soft);
        // where it goes
        var fr = new RectangleF(32, 284, W - 64, 54);
        Card(g, fr, G("change") * .4f, false);
        Write(g, "Install to", fSmall, Dim, new RectangleF(fr.X + 18, fr.Y + 7, 200, 18));
        Write(g, plan.Dir, fBody, Text1, new RectangleF(fr.X + 18, fr.Y + 24, fr.Width - 140, 22), trim: StringTrimming.EllipsisPath);
        Ghost(g, Add("change", new RectangleF(fr.Right - 104, fr.Y + 12, 90, 30)), "Change…");
        // the optional parts
        Write(g, "OPTIONAL", fTiny, C(170, 135, 144, 163), new RectangleF(34, 348, 200, 18));
        float cw = (W - 64 - 12) / 2;
        for (int i = 0; i < Extra.All.Length; i++) {
            var x = Extra.All[i]; var r = new RectangleF(32 + (i % 2) * (cw + 12), 370 + (i / 2) * 76, cw, 66);
            var h = Add("x-" + x.Key, r, x.Present); bool on = plan.Extras.Contains(x);
            Card(g, r, G(h.Id), on);
            var box = new RectangleF(r.X + 16, r.Y + 15, 18, 18);
            Check(g, box, on, x.Present);
            Write(g, x.Name, fBold, x.Present ? Text1 : Dim, new RectangleF(box.Right + 10, r.Y + 11, r.Width - 110, 24));
            Write(g, x.Present ? x.About + (x.Remote ? " · downloads if ticked" : "") : "Not in this download", fSmall, Dim, new RectangleF(box.Right + 10, r.Y + 34, r.Width - 60, 20));
            Write(g, Extra.Mb(x.Size), fSmall, on ? C(255, 150, 190, 255) : Dim, new RectangleF(r.Right - 80, r.Y + 11, 66, 24), StringAlignment.Far);
            Focus(g, h, 12);
        }
        Pill(g, Add("install", new RectangleF(W / 2 - 110, 534, 220, 48)), "Install");
        Write(g, "Needs the internet for Node.js, Claude Code and WebView2 if they are missing.", fSmall, C(160, 135, 144, 163), new RectangleF(0, 594, W, 20), StringAlignment.Center);
    }

    // "How should Workstation run?": after Install on the first page, before anything is installed. Alongside is the default.
    void EditionPage(Graphics g) {
        Heading(g, "How should Workstation run?", "You can change this any time in Settings, System.", Soft);
        Choice(g, "alongside", new RectangleF(32, 284, W - 64, 92), !plan.Whole, "Alongside Windows", "RECOMMENDED", "Workstation sits on top of the normal Windows desktop. The taskbar, Start and File Explorer stay as they are. Best for most people.");
        Choice(g, "whole", new RectangleF(32, 388, W - 64, 140), plan.Whole, "As the whole desktop", null, "Workstation starts instead of the Windows desktop when you sign in. Your 3D bar becomes the taskbar, with your open apps and tray icons beside its keys; Windows' own taskbar and Start are gone. Only for this Windows account, and Ctrl+Shift+Win+E brings the normal desktop back whenever you need it.");
        Pill(g, Add("install", new RectangleF(W / 2 - 170, 546, 200, 48)), "Install");
        Ghost(g, Add("back", new RectangleF(W / 2 + 46, 550, 124, 40)), "Back");
        Write(g, plan.Whole ? "It starts as your whole desktop when you next sign in." : "Needs the internet for Node.js, Claude Code and WebView2 if they are missing.", fSmall, C(160, 135, 144, 163), new RectangleF(0, 604, W, 20), StringAlignment.Center);
    }
    void Choice(Graphics g, string id, RectangleF r, bool on, string title, string tag, string text) {
        var h = Add(id, r); Card(g, r, G(id), on);
        var dot = new RectangleF(r.X + 18, r.Y + 17, 18, 18); Radio(g, dot, on);
        Write(g, title, fBold, Text1, new RectangleF(dot.Right + 12, r.Y + 13, r.Width - 190, 24));
        if (tag != null) Write(g, tag, fTiny, on ? C(255, 150, 190, 255) : Dim, new RectangleF(r.Right - 150, r.Y + 14, 132, 22), StringAlignment.Far);
        Write(g, text, fSmall, Soft, new RectangleF(dot.Right + 12, r.Y + 40, r.Right - dot.Right - 30, r.Height - 46), StringAlignment.Near, StringAlignment.Near, true);
        Focus(g, h, 12);
    }
    static void Radio(Graphics g, RectangleF b, bool on) {
        using (var pen = new Pen(on ? C(255, 120, 175, 255) : C(255, 80, 90, 112), 1.6f)) g.DrawEllipse(pen, b);
        if (on) using (var br = new LinearGradientBrush(b, C(255, 140, 190, 255), C(255, 70, 130, 245), 90f)) g.FillEllipse(br, RectangleF.Inflate(b, -4.5f, -4.5f));
    }

    void RemovePage(Graphics g) {
        Heading(g, "Remove Workstation", "From " + removeDir, Soft);
        var r = new RectangleF(32, 300, W - 64, 76); var h = Add("keep", r);
        Card(g, r, G("keep"), keepData);
        var box = new RectangleF(r.X + 18, r.Y + 20, 18, 18); Check(g, box, keepData, true);
        Write(g, "Keep my data and brain", fBold, Text1, new RectangleF(box.Right + 12, r.Y + 14, r.Width - 80, 24));
        Write(g, "Your settings, conversations and Tiffany's memory stay in the folder.", fSmall, Dim, new RectangleF(box.Right + 12, r.Y + 38, r.Width - 80, 22));
        Focus(g, h, 12);
        Pill(g, Add("remove", new RectangleF(W / 2 - 170, 528, 200, 48)), "Remove");
        Ghost(g, Add("cancel", new RectangleF(W / 2 + 46, 532, 124, 40)), "Cancel");
    }

    void Progress(Graphics g, double now) {
        string title = page == Page.Busy ? "Installing" : page == Page.Done ? "All set" : page == Page.Removing ? "Removing" : page == Page.Removed ? "Removed" : "That did not work";
        bool whole = plan != null && plan.Whole && plan.WholeFailed == null;
        string sub = page == Page.Done ? (plan != null && plan.WholeFailed != null ? plan.WholeFailed : whole ? "Sign out and back in, and Workstation becomes your whole desktop. Until then it runs on top of the normal one." : "Open Workstation and Tiffany will set it up with you.") : page == Page.Removed ? (keepData ? "Workstation is gone. Your data and brain are still in the folder." : "Workstation is gone.") : page == Page.Failed ? error : status;
        Heading(g, title, sub, page == Page.Failed ? Red : Soft);
        // the progress line, with a glow and a bright head
        float y = 296, x0 = 64, x1 = W - 64, p = (float)Math.Max(0, Math.Min(1, page == Page.Done || page == Page.Removed ? 1 : shownProgress)), xe = x0 + (x1 - x0) * p;
        using (var pen = new Pen(C(255, 27, 33, 48), 2f) { StartCap = LineCap.Round, EndCap = LineCap.Round }) g.DrawLine(pen, x0, y, x1, y);
        var lc = page == Page.Failed ? Red : Blue;
        if (p > .002f) {
            for (int i = 3; i >= 1; i--) using (var pen = new Pen(C(22 * (4 - i), lc.R, lc.G, lc.B), 2 + i * 3.2f) { StartCap = LineCap.Round, EndCap = LineCap.Round }) g.DrawLine(pen, x0, y, xe, y);
            using (var br = new LinearGradientBrush(new RectangleF(x0 - 1, y - 2, Math.Max(2, xe - x0 + 2), 4), C(255, 60, 110, 220), lc, 0f)) using (var pen = new Pen(br, 2.2f) { StartCap = LineCap.Round, EndCap = LineCap.Round }) g.DrawLine(pen, x0, y, xe, y);
            if (page == Page.Busy || page == Page.Removing) { float pulse = (float)(.6 + .4 * Math.Sin(now * 5)); using (var b = new SolidBrush(C((int)(70 * pulse), 140, 190, 255))) g.FillEllipse(b, xe - 7, y - 7, 14, 14); using (var b = new SolidBrush(C(255, 220, 235, 255))) g.FillEllipse(b, xe - 2.4f, y - 2.4f, 4.8f, 4.8f); }
        }
        // the step lines, each fading and sliding in as it starts
        float ly = 312;
        foreach (var l in lines) {
            float a = (float)Math.Min(1, (now - l.Born) / .45), ease = 1 - (1 - a) * (1 - a), yy = ly + (1 - ease) * 8;
            var ic = new RectangleF(84, yy + 6, 14, 14);
            if (l.State == 1) {
                using (var pen = new Pen(C((int)(60 * ease), 91, 155, 255), 2f)) g.DrawEllipse(pen, ic);
                using (var pen = new Pen(C((int)(255 * ease), 120, 175, 255), 2f) { StartCap = LineCap.Round, EndCap = LineCap.Round }) g.DrawArc(pen, ic, (float)(now * 360 % 360), 100);
            } else if (l.State == 2) Tick(g, ic, C((int)(255 * ease), 110, 170, 255));
            else if (l.State == 3) using (var pen = new Pen(C((int)(150 * ease), 135, 144, 163), 2f) { StartCap = LineCap.Round, EndCap = LineCap.Round }) g.DrawLine(pen, ic.X + 3, ic.Y + 7, ic.Right - 3, ic.Y + 7);
            else if (l.State == 4) using (var pen = new Pen(C((int)(255 * ease), Red.R, Red.G, Red.B), 2f) { StartCap = LineCap.Round, EndCap = LineCap.Round }) { g.DrawLine(pen, ic.X + 3, ic.Y + 3, ic.Right - 3, ic.Bottom - 3); g.DrawLine(pen, ic.Right - 3, ic.Y + 3, ic.X + 3, ic.Bottom - 3); }
            var tc = l.State == 1 ? Text1 : l.State == 4 ? Red : Soft;
            Write(g, l.Name, l.State == 1 ? fBold : fBody, C((int)(255 * ease), tc.R, tc.G, tc.B), new RectangleF(110, yy, 220, 24));
            Write(g, l.Detail, fSmall, C((int)(220 * ease), 135, 144, 163), new RectangleF(300, yy, W - 84 - 300, 24), StringAlignment.Far);
            ly += lines.Count > 10 ? 20 : 23; /* eleven lines (every part, and the whole desktop) still clear the buttons */
        }
        if (page == Page.Done && whole) {
            Pill(g, Add("signout", new RectangleF(W / 2 - 170, 560, 210, 48)), "Sign out now", (float)shine);
            Ghost(g, Add("later", new RectangleF(W / 2 + 56, 564, 114, 40)), "Later");
        } else if (page == Page.Done) {
            Pill(g, Add("open", new RectangleF(W / 2 - 170, 560, 210, 48)), "Open Workstation", (float)shine);
            Ghost(g, Add("done", new RectangleF(W / 2 + 56, 564, 114, 40)), "Close");
        } else if (page == Page.Failed) {
            Pill(g, Add("retry", new RectangleF(W / 2 - 170, 560, 200, 48)), "Try again");
            Ghost(g, Add("done", new RectangleF(W / 2 + 46, 564, 124, 40)), "Close");
        } else if (page == Page.Removed) Pill(g, Add("done", new RectangleF(W / 2 - 100, 560, 200, 48)), "Close", (float)shine);
    }

    // glass: a dark card with a faint top light, a fine edge, and a soft blue glow when it is on or under the pointer
    void Card(Graphics g, RectangleF r, float hot, bool on) {
        if (on) Glow(g, r, 12, C(120, 91, 155, 255), .55f + .45f * hot); else Glow(g, r, 12, C(90, 91, 155, 255), hot * .7f);
        using (var p = Round(r, 12)) {
            using (var br = new LinearGradientBrush(r, on ? C(255, 18, 26, 44) : C(255, 16, 19, 27), on ? C(255, 11, 15, 26) : C(255, 10, 12, 17), 90f)) g.FillPath(br, p);
            using (var pen = new Pen(on ? C((int)(150 + 80 * hot), 91, 155, 255) : C((int)(255 - 60 * (1 - hot)), (int)(37 + 40 * hot), (int)(43 + 70 * hot), (int)(57 + 120 * hot)), 1f)) g.DrawPath(pen, p);
        }
        using (var pen = new Pen(C(on ? 40 : 22, 255, 255, 255), 1f)) g.DrawLine(pen, r.X + 14, r.Y + 1, r.Right - 14, r.Y + 1);
    }
    void Check(Graphics g, RectangleF b, bool on, bool can) {
        using (var p = Round(b, 5)) {
            if (on) { using (var br = new LinearGradientBrush(b, C(255, 120, 175, 255), C(255, 70, 130, 245), 90f)) g.FillPath(br, p); Tick(g, RectangleF.Inflate(b, -3, -3), C(255, 5, 10, 25)); }
            else using (var pen = new Pen(can ? C(255, 80, 90, 112) : C(255, 45, 50, 62), 1.4f)) g.DrawPath(pen, p);
        }
    }
    static void Tick(Graphics g, RectangleF r, Color c) {
        using (var pen = new Pen(c, 2f) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
            g.DrawLines(pen, new[] { new PointF(r.X + r.Width * .15f, r.Y + r.Height * .55f), new PointF(r.X + r.Width * .42f, r.Y + r.Height * .8f), new PointF(r.X + r.Width * .88f, r.Y + r.Height * .22f) });
    }
    void Pill(Graphics g, Hit h, string label, float extra = 0) {
        var r = h.R; float hot = Math.Max(G(h.Id), extra); bool down = press == h.Id && hover == h.Id;
        Glow(g, r, r.Height / 2, C(255, 91, 155, 255), .45f + .55f * hot);
        if (hot > .01f) using (var path = new GraphicsPath()) { var big = RectangleF.Inflate(r, 30, 18); path.AddEllipse(big); using (var br = new PathGradientBrush(path) { CenterColor = C((int)(60 * hot), 91, 155, 255), SurroundColors = new[] { C(0, 91, 155, 255) } }) g.FillPath(br, path); }
        using (var p = Round(r, r.Height / 2)) {
            using (var br = new LinearGradientBrush(r, down ? C(255, 80, 140, 240) : C(255, (int)(112 + 30 * hot), (int)(170 + 20 * hot), 255), down ? C(255, 50, 100, 210) : C(255, 66, 124, 240), 90f)) g.FillPath(br, p);
            using (var pen = new Pen(C(90, 255, 255, 255), 1f)) g.DrawLine(pen, r.X + r.Height / 2, r.Y + 1.2f, r.Right - r.Height / 2, r.Y + 1.2f);
        }
        Write(g, label, fButton, C(255, 4, 10, 26), r, StringAlignment.Center);
        Focus(g, h, r.Height / 2);
    }
    void Ghost(Graphics g, Hit h, string label) {
        var r = h.R; float hot = G(h.Id);
        using (var p = Round(r, r.Height / 2)) {
            using (var b = new SolidBrush(C((int)(18 + 26 * hot), 120, 160, 255))) g.FillPath(b, p);
            using (var pen = new Pen(C((int)(90 + 120 * hot), 91, 155, 255), 1f)) g.DrawPath(pen, p);
        }
        Write(g, label, fBody, C(255, 200, 216, 245), r, StringAlignment.Center);
        Focus(g, h, r.Height / 2);
    }
    void Focus(Graphics g, Hit h, float rad) {
        if (!keys || focus != h.Id) return;
        using (var p = Round(RectangleF.Inflate(h.R, 4, 4), rad + 4)) using (var pen = new Pen(C(230, 150, 195, 255), 2f)) g.DrawPath(pen, p);
    }

    // ---- pointer and keys
    Hit At(Point p) { float x = p.X / S, y = p.Y / S; return hits.LastOrDefault(h => h.On && h.R.Contains(x, y)); }
    protected override void OnMouseMove(MouseEventArgs e) { var h = At(e.Location); var id = h == null ? null : h.Id; if (id != hover) { hover = id; if (id != null) G(id); Cursor = id != null ? Cursors.Hand : Cursors.Default; Invalidate(); } }
    protected override void OnMouseLeave(EventArgs e) { hover = null; Cursor = Cursors.Default; Invalidate(); }
    protected override void OnMouseDown(MouseEventArgs e) { if (e.Button != MouseButtons.Left) return; var h = At(e.Location); press = h == null ? null : h.Id; if (keys) { keys = false; } Invalidate(); }
    protected override void OnMouseUp(MouseEventArgs e) { var h = At(e.Location); var was = press; press = null; if (h != null && h.Id == was) Act(h.Id); Invalidate(); }
    string[] Order() {
        switch (page) {
            case Page.Main: return new[] { "change" }.Concat(Extra.All.Where(x => x.Present).Select(x => "x-" + x.Key)).Concat(new[] { "install", "min", "close" }).ToArray();
            case Page.Edition: return new[] { "alongside", "whole", "install", "back", "min", "close" };
            case Page.Remove: return new[] { "keep", "remove", "cancel", "min", "close" };
            case Page.Done: return plan != null && plan.Whole && plan.WholeFailed == null ? new[] { "signout", "later", "min", "close" } : new[] { "open", "done", "min", "close" };
            case Page.Failed: return new[] { "retry", "done", "min", "close" };
            case Page.Removed: return new[] { "done", "min", "close" };
            default: return new[] { "min" };
        }
    }
    protected override bool ProcessCmdKey(ref Message msg, Keys k) {
        var o = Order(); int i = Array.IndexOf(o, focus);
        switch (k) {
            case Keys.Tab: case Keys.Right: case Keys.Down: keys = true; focus = o[(i + 1) % o.Length]; G(focus); Invalidate(); return true;
            case Keys.Tab | Keys.Shift: case Keys.Left: case Keys.Up: keys = true; focus = o[(i - 1 + o.Length * 2) % o.Length]; G(focus); Invalidate(); return true;
            case Keys.Enter: case Keys.Space:
                if (focus == null || i < 0) { focus = page == Page.Main || page == Page.Edition ? "install" : o[0]; if (k == Keys.Space) { keys = true; Invalidate(); return true; } }
                Act(focus); return true;
            case Keys.Escape: Act(page == Page.Edition ? "back" : "close"); return true;
        }
        return base.ProcessCmdKey(ref msg, k);
    }

    void Act(string id) {
        if (id == null) return;
        if (id == "min") { WindowState = FormWindowState.Minimized; return; }
        if (id == "close" || id == "done" || id == "cancel") { if (page != Page.Busy && page != Page.Removing) Close(); return; }
        if (id == "change" && page == Page.Main) {
            using (var d = new FolderBrowserDialog { Description = "Pick where Workstation goes. Setup makes a Workstation folder inside it.", SelectedPath = Directory.Exists(plan.Dir) ? plan.Dir : Path.GetDirectoryName(plan.Dir), ShowNewFolderButton = true })
                if (d.ShowDialog(this) == DialogResult.OK) { var p = d.SelectedPath.TrimEnd('\\'); if (!Path.GetFileName(p).Equals("Workstation", StringComparison.OrdinalIgnoreCase)) p = Path.Combine(p, "Workstation"); plan.Dir = p; Invalidate(); }
            return;
        }
        if (id.StartsWith("x-") && page == Page.Main) { var x = Extra.All.First(e => "x-" + e.Key == id); if (!x.Present) return; if (plan.Extras.Contains(x)) plan.Extras.Remove(x); else plan.Extras.Add(x); Invalidate(); return; }
        if (id == "keep" && page == Page.Remove) { keepData = !keepData; Invalidate(); return; }
        if (id == "install" && page == Page.Main) { page = Page.Edition; if (keys) focus = plan.Whole ? "whole" : "alongside"; Invalidate(); return; } /* then: how should it run? */
        if ((id == "alongside" || id == "whole") && page == Page.Edition) { plan.Whole = id == "whole"; Invalidate(); return; }
        if (id == "back" && page == Page.Edition) { page = Page.Main; focus = keys ? "install" : null; Invalidate(); return; }
        if ((id == "install" && page == Page.Edition) || (id == "retry" && page == Page.Failed && plan != null)) { Begin(); return; }
        if (id == "signout" && page == Page.Done) {
            if (plan.Test) { Program.Note("test: Sign out now pressed, nobody signed out"); Close(); return; } /* a test never signs anyone out */
            Desktop.SignOut(); Close(); return;
        }
        if (id == "later" && page == Page.Done) id = "open"; /* until you sign out it runs on top of the normal desktop */
        if (id == "retry" && page == Page.Failed) { Remove(); return; }
        if (id == "remove" && page == Page.Remove) { Remove(); return; }
        if (id == "open" && page == Page.Done) {
            if (plan.Test) { Program.Note("test: Open Workstation pressed, nothing opened"); Close(); return; }   // a test never starts a second Workstation
            var exe = Path.Combine(plan.Dir, "app", "Workstation.exe");
            try { Process.Start(new ProcessStartInfo(exe) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(exe) }); Close(); }
            catch (Exception x) { error = "Workstation would not open: " + x.Message; page = Page.Failed; Invalidate(); }
        }
    }

    // ---- the work, on its own thread; the page follows along
    void Post(Action a) { try { if (IsHandleCreated && !IsDisposed) BeginInvoke(a); } catch { } }
    Report Follow() {
        var r = new Report();
        r.Line = (key, name, detail, state) => Post(() => {
            var l = lines.FirstOrDefault(x => x.Key == key);
            if (l == null) lines.Add(l = new Line { Key = key, Name = name, Born = clock.Elapsed.TotalSeconds });
            l.Detail = detail; l.State = state;
            if (state == 1) status = Doing(name, detail);
        });
        r.Progress = f => Post(() => { progress = Math.Max(progress, f); });
        return r;
    }
    static string Doing(string name, string detail) {
        if (detail.StartsWith("downloading")) return "Downloading " + name + "…";
        if (detail == "installing") return "Installing " + name + "…";
        if (name == "Workstation") return "Putting Workstation in place…";
        if (detail == "copying") return "Adding " + name + "…";
        return "Checking " + name + "…";
    }
    void Begin() {
        page = Page.Busy; lines.Clear(); progress = shownProgress = 0; error = ""; status = "Getting ready…"; focus = null; Failed = false; Invalidate();
        var inst = new Installer(plan, Follow());
        var t = new Thread(() => {
            try { inst.Run(); Post(() => { page = Page.Done; focus = "open"; progress = 1; Invalidate(); }); }
            catch (Exception x) { var m = x is Problem ? x.Message : "Something went wrong: " + x.Message; Program.Note("failed: " + x); Post(() => { page = Page.Failed; Failed = true; error = m; focus = "retry"; Invalidate(); }); }
        }) { IsBackground = true }; t.SetApartmentState(ApartmentState.STA); t.Start();
    }
    void Remove() {
        page = Page.Removing; lines.Clear(); progress = shownProgress = 0; error = ""; status = "Removing Workstation…"; focus = null; Invalidate();
        var rm = new Remover(removeDir, false, keepData) { Report = Follow() };
        var t = new Thread(() => {
            try { rm.Run(); Post(() => { page = Page.Removed; focus = "done"; Invalidate(); }); }
            catch (Exception x) { var m = x is Problem ? x.Message : "Something went wrong: " + x.Message; Program.Note("remove failed: " + x.Message); Post(() => { page = Page.Failed; error = m; focus = "retry"; Invalidate(); }); }
        }) { IsBackground = true }; t.SetApartmentState(ApartmentState.STA); t.Start();
    }

    /// Pictures of every page for checking how they look (Setup.exe /render <dir>), drawn straight to pictures: no window is opened.
    public static void Render(string dir) {
        Directory.CreateDirectory(dir);
        var plan = new Plan { Dir = @"C:\Users\you\AppData\Local\Programs\Workstation", Test = true }; plan.Extras.Add(Extra.All.First(x => x.On));
        Func<string, string, string, int, Line> L = (k, n, d, st) => new Line { Key = k, Name = n, Detail = d, State = st, Born = -10 };
        using (var f = new SetupForm(plan, null)) {
            f.Snap(dir, "setup-1-main");
            f.page = Page.Edition; plan.Whole = false; f.Snap(dir, "setup-2-choice-alongside");
            plan.Whole = true; f.hover = "whole"; f.glowOf["whole"] = 1; f.Snap(dir, "setup-3-choice-whole"); f.hover = null; f.glowOf["whole"] = 0;
            f.page = Page.Done; f.shine = 1; f.progress = 1;
            f.lines.AddRange(new[] { L("node", "Node.js", "found v20", 2), L("claude", "Claude Code", "found", 2), L("webview", "WebView2", "found", 2), L("core", "Workstation", "done", 2), L("x-ffmpeg", "Video export", "done", 2), L("links", "Shortcuts", "Start menu and desktop", 2), L("entry", "Uninstaller", "in Installed apps", 2), L("shell", "Whole desktop", "from your next sign-in", 2) });
            f.Snap(dir, "setup-4-done-whole");
            plan.WholeFailed = "Installed, but it could not become your whole desktop, so it runs alongside the normal one. You can try again in Settings, System."; f.lines[f.lines.Count - 1] = L("shell", "Whole desktop", "alongside instead", 4);
            f.Snap(dir, "setup-5-done-whole-failed");
            plan.Whole = false; plan.WholeFailed = null; f.lines.RemoveAt(f.lines.Count - 1); f.Snap(dir, "setup-6-done-alongside");
        }
        using (var f = new SetupForm(null, @"C:\Users\you\AppData\Local\Programs\Workstation")) {
            f.Snap(dir, "setup-7-remove");
            f.page = Page.Removing; f.progress = f.shownProgress = .3; f.status = "Removing Workstation…"; f.lines.Add(L("desktop", "Normal desktop", "bringing back Windows Explorer", 1)); f.Snap(dir, "setup-8-removing-whole");
            f.page = Page.Removed; f.shine = 1; f.lines.Clear(); f.lines.AddRange(new[] { L("desktop", "Normal desktop", "Windows Explorer is back", 2), L("files", "Files", "your data and brain are kept", 2), L("links", "Shortcuts", "", 2), L("entry", "Uninstall entry", "", 2) }); f.Snap(dir, "setup-9-removed");
        }
    }
    void Snap(string dir, string name) { foreach (var sc in new[] { 1f, 2f }) Shot(Path.Combine(dir, name + (sc == 1 ? "" : "@2x") + ".png"), sc); }

    // ---- pictures for a test run: the first page, mid-install and the finish, at 100% and 200%, with the window's round corners
    void Shots() {
        Directory.CreateDirectory(ShotDir);
        var steps = new List<Tuple<Func<bool>, string>> {
            Tuple.Create<Func<bool>, string>(() => clock.Elapsed.TotalSeconds > 1.5, "main"),
            Tuple.Create<Func<bool>, string>(() => { if (page == Page.Main || page == Page.Edition) Act("install"); return page != Page.Main && page != Page.Edition && progress > .35; }, "busy"), /* Install, then Install again on "How should Workstation run?" */
            Tuple.Create<Func<bool>, string>(() => (page == Page.Done && shine > .97) || page == Page.Failed, "done"),
        };
        int at = 0; double since = -1;
        var w = new System.Windows.Forms.Timer { Interval = 50 };
        w.Tick += (s, e) => {
            if (at >= steps.Count) { w.Stop(); Program.Note("test: the ring showed " + painted + " frames in " + clock.Elapsed.TotalSeconds.ToString("0.0") + " s (" + (painted / clock.Elapsed.TotalSeconds).ToString("0.0") + " a second)"); if (page == Page.Done) Act("open"); else Close(); return; }
            if (!steps[at].Item1()) { since = -1; return; }
            if (since < 0) since = clock.Elapsed.TotalSeconds;
            if (clock.Elapsed.TotalSeconds - since < .8) return;
            since = -1;
            foreach (var sc in new[] { 1f, 2f }) Shot(Path.Combine(ShotDir, steps[at].Item2 + (sc == 1 ? "" : "@2x") + ".png"), sc);
            at++;
        };
        w.Start();
    }
    void Shot(string file, float sc) {
        int w = (int)(W * sc), h = (int)(H * sc);
        using (var b = new Bitmap(w, h, PixelFormat.Format32bppArgb)) using (var g = Graphics.FromImage(b)) {
            using (var flat = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
                using (var f = Graphics.FromImage(flat)) Draw(f, sc);
                g.Clear(Color.Transparent); g.SmoothingMode = SmoothingMode.AntiAlias;
                using (var p = Round(new RectangleF(0, 0, w, h), 8 * sc)) using (var tb = new TextureBrush(flat)) g.FillPath(tb, p);
            }
            b.Save(file, ImageFormat.Png);
        }
        Invalidate();
    }

    static Icon Cube() {
        using (var b = new Bitmap(32, 32)) using (var g = Graphics.FromImage(b)) {
            g.SmoothingMode = SmoothingMode.AntiAlias; Func<float, float, PointF> p = (x, y) => new PointF(x, y);
            g.FillPolygon(new SolidBrush(Color.FromArgb(190, 218, 255)), new[] { p(16, 2), p(29, 9), p(16, 16), p(3, 9) });
            g.FillPolygon(new SolidBrush(Color.FromArgb(40, 84, 170)), new[] { p(3, 9), p(16, 16), p(16, 31), p(3, 23) });
            g.FillPolygon(new SolidBrush(Color.FromArgb(91, 155, 255)), new[] { p(29, 9), p(16, 16), p(16, 31), p(29, 23) });
            return Icon.FromHandle(b.GetHicon());
        }
    }
}
