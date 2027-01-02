// Windows Settings' Apps pages, without Settings: every installed app (desktop programs and Store apps) with its size, publisher and
// version; uninstalling one (the page always asks first); startup apps on or off; and which app opens each kind of file or link.
//
// Installed programs are the ones Windows lists for uninstalling: the Uninstall keys (64-bit and 32-bit, the PC's and yours),
// leaving out Windows' own parts and updates, as Settings does. Store apps come from Windows' package list for your account.
// Uninstalling runs the app's own uninstaller (through Launcher.cs, so it can ask for permission and show its own window); a Store
// app is removed the way Settings removes it (PackageManager.RemovePackageAsync). Startup apps are switched on and off where Task
// Manager does (StartupApproved), and the shell's own startup (Startup.cs) follows the same switch.
// Default apps: Windows only lets its own chooser set them (anything else is undone by Windows), so "Change" opens that chooser
// ("How do you want to open .pdf files?", SHOpenWithDialog), which works without Explorer.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;

static class WinApps {
    const string UNINSTALL = @"Software\Microsoft\Windows\CurrentVersion\Uninstall";

    public class Installed { public string id, name, publisher, version, kind, where, uninstall, quiet, location, key, package, family; public long size; public DateTime? installed; public bool canRemove, system, sizeKnown; public RegistryHive hive; public RegistryView view; }

    /// Every app you could uninstall, by name.
    public static List<Installed> List() {
        var all = new List<Installed>();
        Keys(all, RegistryHive.LocalMachine, RegistryView.Registry64, "pc");
        if (Environment.Is64BitOperatingSystem) Keys(all, RegistryHive.LocalMachine, RegistryView.Registry32, "pc");
        Keys(all, RegistryHive.CurrentUser, RegistryView.Registry64, "you");
        if (Environment.Is64BitOperatingSystem) Keys(all, RegistryHive.CurrentUser, RegistryView.Registry32, "you");
        try { all.AddRange(Packages()); } catch (Exception x) { Core.Log("apps: Store packages: " + x.Message); }
        /* the same program listed twice (both 64-bit and 32-bit keys, as some installers do): once */
        return all.GroupBy(a => (a.name + "|" + a.version + "|" + a.kind).ToLowerInvariant()).Select(g => g.First()).OrderBy(a => a.name, StringComparer.CurrentCultureIgnoreCase).ToList();
    }

    static void Keys(List<Installed> all, RegistryHive hive, RegistryView view, string where) {
        try {
            using (var b = RegistryKey.OpenBaseKey(hive, view)) using (var k = b.OpenSubKey(UNINSTALL)) {
                if (k == null) return;
                foreach (var n in k.GetSubKeyNames()) {
                    try {
                        using (var e = k.OpenSubKey(n)) {
                            if (e == null) continue;
                            var name = Clean(e.GetValue("DisplayName") as string); if (string.IsNullOrEmpty(name)) continue;
                            if (Dw(e, "SystemComponent") == 1) continue; /* Windows' own parts: Settings leaves them out too */
                            if (!string.IsNullOrEmpty(e.GetValue("ParentKeyName") as string)) continue; /* an update to another program */
                            var rt = e.GetValue("ReleaseType") as string; if (rt != null && (rt.Contains("Update") || rt.Contains("Hotfix"))) continue;
                            var un = e.GetValue("UninstallString") as string; var quiet = e.GetValue("QuietUninstallString") as string;
                            if (string.IsNullOrEmpty(un) && string.IsNullOrEmpty(quiet)) continue; /* nothing to run: Settings doesn't list these either */
                            var a = new Installed {
                                id = "reg:" + (hive == RegistryHive.LocalMachine ? "pc" : "you") + (view == RegistryView.Registry32 ? "32" : "64") + ":" + n, key = n, hive = hive, view = view,
                                name = name, publisher = Clean(e.GetValue("Publisher") as string), version = Clean(Convert.ToString(e.GetValue("DisplayVersion"))), kind = "desktop", where = where,
                                uninstall = un, quiet = quiet, location = Clean(e.GetValue("InstallLocation") as string), canRemove = Dw(e, "NoRemove") != 1,
                            };
                            var kb = Dw(e, "EstimatedSize"); if (kb > 0) { a.size = (long)kb * 1024; a.sizeKnown = true; }
                            var d = e.GetValue("InstallDate") as string; DateTime t;
                            if (d != null && d.Length == 8 && DateTime.TryParseExact(d, "yyyyMMdd", null, System.Globalization.DateTimeStyles.None, out t)) a.installed = t;
                            all.Add(a);
                        }
                    } catch { }
                }
            }
        } catch (Exception x) { Core.Log("apps: uninstall keys " + hive + " " + view + ": " + x.Message); }
    }

    /// Store apps for your account (not Windows' frameworks, language packs or parts of other apps).
    static List<Installed> Packages() {
        var list = new List<Installed>();
        var pm = new Windows.Management.Deployment.PackageManager();
        foreach (var p in pm.FindPackagesForUser("")) {
            try {
                if (p.IsFramework || p.IsResourcePackage) continue;
                string name = null, pub = null; try { name = p.DisplayName; pub = p.PublisherDisplayName; } catch { }
                if (string.IsNullOrWhiteSpace(name) || name.StartsWith("ms-resource:")) continue;
                bool system = false; try { system = p.SignatureKind == Windows.ApplicationModel.PackageSignatureKind.System; } catch { }
                var v = p.Id.Version; var a = new Installed {
                    id = "pkg:" + p.Id.FullName, package = p.Id.FullName, family = p.Id.FamilyName, name = name, publisher = pub, version = v.Major + "." + v.Minor + "." + v.Build + "." + v.Revision,
                    kind = "store", where = "you", system = system, canRemove = !system,
                };
                try { a.installed = p.InstalledDate.UtcDateTime; } catch { }
                try { a.location = p.InstalledLocation.Path; } catch { }
                if (system) continue; /* parts of Windows (Settings says "can't be uninstalled" and most can't be at all): left out */
                list.Add(a);
            } catch { }
        }
        return list;
    }

    public static Dictionary<string, object> Public(Installed a, Dictionary<string, long> sizes) {
        long s = a.size; bool known = a.sizeKnown; long found;
        if (!known && sizes != null && sizes.TryGetValue(a.id, out found)) { s = found; known = true; }
        return new Dictionary<string, object> {
            { "id", a.id }, { "name", a.name }, { "publisher", a.publisher }, { "version", a.version }, { "kind", a.kind }, { "where", a.where },
            { "size", known ? (object)s : null }, { "installed", a.installed.HasValue ? a.installed.Value.ToString("yyyy-MM-dd") : null }, { "canRemove", a.canRemove },
        };
    }

    // ---- sizes the app doesn't give: measured in the background, remembered in data\shell\app-sizes.json

    static string SizesFile { get { return Path.Combine(Core.Dir, "app-sizes.json"); } }
    public static Dictionary<string, long> Sizes() { try { return Core.Json.Deserialize<Dictionary<string, long>>(File.ReadAllText(SizesFile)) ?? new Dictionary<string, long>(); } catch { return new Dictionary<string, long>(); } }
    /// Measures the folders of apps with no size yet (at most a minute in all). Answers the new sizes.
    public static Dictionary<string, long> Measure(List<Installed> apps) {
        var known = Sizes(); var found = new Dictionary<string, long>(); var until = DateTime.UtcNow.AddSeconds(60);
        foreach (var a in apps) {
            if (a.sizeKnown || known.ContainsKey(a.id) || string.IsNullOrEmpty(a.location) || DateTime.UtcNow > until) continue;
            try { if (!Directory.Exists(a.location)) continue; long n = 0; foreach (var f in new DirectoryInfo(a.location).EnumerateFiles("*", SearchOption.AllDirectories)) { n += f.Length; if (DateTime.UtcNow > until) break; } found[a.id] = n; } catch { }
        }
        if (found.Count > 0) { foreach (var f in found) known[f.Key] = f.Value; try { Directory.CreateDirectory(Core.Dir); File.WriteAllText(SizesFile, Core.Json.Serialize(known)); } catch { } }
        return found;
    }

    // ---- uninstalling (never in test mode)

    /// What would run to remove it, in plain words for the answer.
    public static Dictionary<string, object> Plan(Installed a) {
        if (!a.canRemove) throw new InvalidOperationException(a.name + " can't be uninstalled here (it says so itself).");
        if (a.kind == "store") return new Dictionary<string, object> { { "app", a.id }, { "name", a.name }, { "how", "remove the Store package " + a.package } };
        string exe, args; Command(a, out exe, out args);
        return new Dictionary<string, object> { { "app", a.id }, { "name", a.name }, { "how", "run its own uninstaller" }, { "run", exe }, { "args", args } };
    }

    /// The uninstaller to run: the app's own command, with Windows Installer's "/I" (change) turned into "/X" (remove).
    public static void Command(Installed a, out string exe, out string args) {
        var cmd = Environment.ExpandEnvironmentVariables((a.uninstall ?? a.quiet ?? "").Trim());
        Startup.Split(cmd, out exe, out args);
        if (Path.GetFileName(exe).Equals("MsiExec.exe", StringComparison.OrdinalIgnoreCase)) args = System.Text.RegularExpressions.Regex.Replace(args, @"(?i)/I\s*(\{[0-9A-F\-]+\})", "/X$1");
    }

    /// Still installed? (its Uninstall key, or its package, is still there)
    public static bool Still(Installed a) {
        if (a.kind == "store") { try { return new Windows.Management.Deployment.PackageManager().FindPackageForUser("", a.package) != null; } catch { return false; } }
        try { using (var b = RegistryKey.OpenBaseKey(a.hive, a.view)) using (var k = b.OpenSubKey(UNINSTALL + "\\" + a.key)) return k != null; } catch { return true; }
    }

    /// Removes a Store app for your account. Answers null when done, or why not.
    public static string RemovePackage(Installed a) {
        try {
            var op = new Windows.Management.Deployment.PackageManager().RemovePackageAsync(a.package);
            var t = System.WindowsRuntimeSystemExtensions.AsTask(op); if (!t.Wait(TimeSpan.FromMinutes(5))) return "Windows took too long to remove it.";
            var r = t.Result; return r.ExtendedErrorCode == null || r.ExtendedErrorCode.HResult == 0 ? null : (string.IsNullOrEmpty(r.ErrorText) ? "Windows said 0x" + r.ExtendedErrorCode.HResult.ToString("X8") : r.ErrorText.Trim());
        } catch (Exception x) { return (x.InnerException ?? x).Message; }
    }

    // ---- startup apps

    public static string StartupId(StartItem it) { return it.kind + "|" + it.where + "|" + it.name; }
    public static Dictionary<string, object> StartupPublic(StartItem it) {
        string pub = null; try { if (!string.IsNullOrEmpty(it.exe) && File.Exists(it.exe)) { var v = System.Diagnostics.FileVersionInfo.GetVersionInfo(it.exe); pub = Clean(v.CompanyName); } } catch { }
        string name = it.name; try { if (it.file != null) name = Path.GetFileNameWithoutExtension(it.name); if (!string.IsNullOrEmpty(it.exe) && File.Exists(it.exe)) { var d = Clean(System.Diagnostics.FileVersionInfo.GetVersionInfo(it.exe).FileDescription); if (!string.IsNullOrEmpty(d) && d.Length < 60) name = d; } } catch { }
        return new Dictionary<string, object> { { "id", StartupId(it) }, { "name", name }, { "entry", it.name }, { "publisher", pub }, { "command", it.command }, { "where", it.where }, { "kind", it.kind }, { "on", it.on }, { "once", it.once }, { "ours", it.ours }, { "canSwitch", !it.once && !it.ours } };
    }
    /// Where Task Manager keeps the switch for this entry: which hive, and the key under StartupApproved.
    public static void Approved(StartItem it, out RegistryHive hive, out string key) {
        hive = it.where == "you" ? RegistryHive.CurrentUser : RegistryHive.LocalMachine;
        key = it.kind == "Startup folder" ? "StartupFolder" : it.where == "pc (32-bit)" ? "Run32" : "Run";
    }
    /// Task Manager's value: 02 when on; 03 and the time it was switched off when off.
    public static byte[] Switch(bool on) { var b = new byte[12]; b[0] = (byte)(on ? 2 : 3); if (!on) BitConverter.GetBytes(DateTime.UtcNow.ToFileTimeUtc()).CopyTo(b, 4); return b; }
    /// Writes the switch. Answers false when Windows needs an administrator for it (an entry for the whole PC).
    public static bool SetStartup(RegistryHive hive, string key, string name, bool on) {
        try {
            using (var b = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64)) using (var k = b.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\" + key)) k.SetValue(name, Switch(on), RegistryValueKind.Binary);
            /* the same entry switched off in the other place would still count: Startup.cs reads both */
            if (on && hive == RegistryHive.LocalMachine) using (var b = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64)) using (var k = b.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\" + key, true)) { var v = k == null ? null : k.GetValue(name) as byte[]; if (v != null && v.Length > 0 && (v[0] & 1) == 1) k.SetValue(name, Switch(true), RegistryValueKind.Binary); }
            return true;
        } catch (UnauthorizedAccessException) { return false; } catch (System.Security.SecurityException) { return false; }
    }
    public static void StartupAsAdmin(string key, string name, bool on) {
        if (key != "Run" && key != "Run32" && key != "StartupFolder") throw new ArgumentException("key");
        using (var b = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)) using (var k = b.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\" + key)) k.SetValue(name, Switch(on), RegistryValueKind.Binary);
    }

    // ---- default apps

    /// The kinds Settings shows first, each with the types it covers.
    public static readonly string[][] KINDS = {
        new[] { "browser", "Web browser", "http", "https", ".html", ".htm" }, new[] { "email", "Email", "mailto" }, new[] { "pdf", "PDF files", ".pdf" },
        new[] { "photos", "Photos", ".jpg", ".png", ".gif", ".webp", ".heic" }, new[] { "video", "Videos", ".mp4", ".mkv", ".mov", ".avi" }, new[] { "music", "Music", ".mp3", ".m4a", ".flac", ".wav" },
        new[] { "text", "Text files", ".txt", ".log", ".md" }, new[] { "zip", "Zip files", ".zip" },
    };
    public static List<Dictionary<string, object>> Defaults(IEnumerable<string> extra) {
        var list = KINDS.Select(k => new Dictionary<string, object> { { "id", k[0] }, { "label", k[1] }, { "types", k.Skip(2).Select(Type).ToList() } }).ToList();
        foreach (var t in extra ?? new string[0]) list.Add(new Dictionary<string, object> { { "id", t }, { "label", t }, { "types", new List<object> { Type(t) } } });
        return list;
    }
    /// One type: which app opens it now (its name), and whether the chooser can change it here (file types; links can't).
    public static Dictionary<string, object> Type(string t) {
        var b = new System.Text.StringBuilder(512); int n = b.Capacity; string app = null;
        if (AssocQueryString(0x20 /* NOTRUNCATE */ | 0x400 /* INIT_IGNOREUNKNOWN */, 4 /* FRIENDLYAPPNAME */, t, null, b, ref n) == 0) app = b.ToString();
        if (string.IsNullOrEmpty(app)) app = null;
        return new Dictionary<string, object> { { "type", t }, { "app", app }, { "link", !t.StartsWith(".") } };
    }
    public static bool GoodType(string t) { return System.Text.RegularExpressions.Regex.IsMatch(t ?? "", @"^\.[A-Za-z0-9_\-]{1,16}$"); }

    /// Windows' own "How do you want to open .x files?" chooser, with "Always use this app". On its own thread; answers when it closes.
    public static Task<bool> Choose(string type) {
        var done = new TaskCompletionSource<bool>();
        var th = new Thread(() => {
            try {
                var link = !type.StartsWith("."); string f = type;
                if (!link) { var dir = Path.Combine(Path.GetTempPath(), "Workstation"); Directory.CreateDirectory(dir); f = Path.Combine(dir, "Example" + type); if (!File.Exists(f)) File.WriteAllBytes(f, new byte[0]); } /* an empty example file of that type: nothing opens it */
                var info = new OPENASINFO { pcszFile = f, oaifInFlags = 0x1 /* ALLOW_REGISTRATION: shows "Always use this app" */ | 0x2 /* REGISTER_EXT: and does it */ | (link ? 0x40u /* URL_PROTOCOL: a kind of link, like http */ : 0) };
                var hr = SHOpenWithDialog(IntPtr.Zero, ref info);
                done.SetResult(hr == 0);
            } catch (Exception x) { done.SetException(x); }
        }) { IsBackground = true, Name = "open with" };
        th.SetApartmentState(ApartmentState.STA); th.Start();
        return done.Task;
    }

    static int Dw(RegistryKey k, string n) { var v = k.GetValue(n); return v is int ? (int)v : 0; }
    static string Clean(string s) { if (s == null) return null; s = s.Trim().Trim('\0'); return s.Length == 0 ? null : s; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct OPENASINFO { public string pcszFile, pcszClass; public uint oaifInFlags; }
    [DllImport("shell32", CharSet = CharSet.Unicode)] static extern int SHOpenWithDialog(IntPtr hwnd, ref OPENASINFO info);
    [DllImport("shlwapi", CharSet = CharSet.Unicode)] static extern int AssocQueryString(uint flags, int str, string assoc, string extra, System.Text.StringBuilder outs, ref int n);
}
