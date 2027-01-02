// The rest of Windows Settings, without Settings: Storage, Time and language, Mouse and keyboard, Accounts, Privacy.
// Every change answers dry in test mode ({dry: true, would}).
//
//   win.storage                     -> {drives: [{root, label, kind, total, free, system}], kinds: {documents, pictures, videos, music,
//                                      downloads, desktop, temp, bin} | null (measured after; then event win.storage.kinds {kinds}),
//                                      sense: on|off}
//   win.storage.set {sense}         Storage Sense on or off (it cleans temporary files and the bin by itself) -> {done}
//   win.storage.clean {what: bin|temp|cleanup}
//                                   bin: empty the Recycle Bin; temp: delete your temporary files older than a day that aren't in use;
//                                   cleanup: open Windows' own Disk Cleanup -> {done, freed} | {opened}
//   win.time                        -> {zone: {id, name}, zones: [{id, name}], auto: {time, zone}, hours24, now, keyboards: [{name, layout, default}]}
//   win.time.set {zone?, hours24?, autoTime?, autoZone?}
//                                   autoTime and autoZone change Windows' services: Windows asks for permission first -> {done}
//   win.input                       -> {pointerSpeed 1-20, precision, swap, scrollLines (-1 = a screen at a time), doubleClick ms,
//                                      repeatDelay 0-3, repeatRate 0-31}
//   win.input.set {pointerSpeed?, precision?, swap?, scrollLines?, doubleClick?, repeatDelay?, repeatRate?} -> {done}
//   win.account                     -> {user, fullName, email, admin, kind: microsoft|local|work, picture (data:) | null, howToChange}
//   win.privacy                     -> {kinds: [{id: webcam|microphone|location, label, device: on|off, you: on|off, apps: [{id, ids, name,
//                                      packaged, on, lastUsed, inUse}]}]}
//   win.privacy.set {kind, app?, on}   no app: the "let apps use it" switch for you; app: one app -> {done}
//   win.privacy.device {kind, on}   the switch for the whole PC: Windows asks for permission first -> {done}
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Threading.Tasks;
using Microsoft.Win32;

static class WinMore {
    // ---- Storage

    const string SENSE = @"Software\Microsoft\Windows\CurrentVersion\StorageSense\Parameters\StoragePolicy";
    public static Dictionary<string, object> Storage() {
        var drives = new List<Dictionary<string, object>>();
        foreach (var d in DriveInfo.GetDrives()) {
            try {
                if (!d.IsReady || (d.DriveType != DriveType.Fixed && d.DriveType != DriveType.Removable)) continue;
                drives.Add(new Dictionary<string, object> { { "root", d.Name }, { "label", d.VolumeLabel }, { "kind", d.DriveType == DriveType.Fixed ? "fixed" : "removable" }, { "total", d.TotalSize }, { "free", d.AvailableFreeSpace }, { "system", d.Name.Equals(Path.GetPathRoot(Environment.SystemDirectory), StringComparison.OrdinalIgnoreCase) } });
            } catch { }
        }
        return new Dictionary<string, object> { { "drives", drives }, { "kinds", KindsCache }, { "sense", Dw(RegistryHive.CurrentUser, SENSE, "01", 0) == 1 ? "on" : "off" } };
    }
    public static volatile Dictionary<string, object> KindsCache;
    /// What fills your folders, by kind (at most a minute of looking in all).
    public static Dictionary<string, object> Kinds() {
        var until = DateTime.UtcNow.AddSeconds(60); var k = new Dictionary<string, object>();
        Func<string, long> size = dir => { long n = 0; try { if (Directory.Exists(dir)) foreach (var f in new DirectoryInfo(dir).EnumerateFiles("*", SearchOption.AllDirectories)) { try { n += f.Length; } catch { } if (DateTime.UtcNow > until) break; } } catch { } return n; };
        var sf = new Dictionary<string, Environment.SpecialFolder> { { "documents", Environment.SpecialFolder.MyDocuments }, { "pictures", Environment.SpecialFolder.MyPictures }, { "videos", Environment.SpecialFolder.MyVideos }, { "music", Environment.SpecialFolder.MyMusic }, { "desktop", Environment.SpecialFolder.DesktopDirectory } };
        foreach (var f in sf) k[f.Key] = size(Environment.GetFolderPath(f.Value));
        k["downloads"] = size(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads"));
        k["temp"] = size(Path.GetTempPath());
        k["bin"] = Bin();
        KindsCache = k; return k;
    }
    static long Bin() { var q = new SHQUERYRBINFO { cbSize = Marshal.SizeOf(typeof(SHQUERYRBINFO)) }; return SHQueryRecycleBin(null, ref q) == 0 ? q.i64Size : 0; }
    public static void SetSense(bool on) { using (var k = Registry.CurrentUser.CreateSubKey(SENSE)) k.SetValue("01", on ? 1 : 0, RegistryValueKind.DWord); }
    /// Empties the Recycle Bin (no Windows box, no sound). Answers what it freed.
    public static long EmptyBin() { var was = Bin(); var hr = SHEmptyRecycleBin(IntPtr.Zero, null, 0x7 /* NOCONFIRMATION | NOPROGRESSUI | NOSOUND */); if (hr != 0 && hr != unchecked((int)0x8000FFFF) /* already empty */) throw new InvalidOperationException("Windows couldn't empty the bin (0x" + hr.ToString("X8") + ")."); return was; }
    /// Deletes your temporary files older than a day that nothing is using. Answers what it freed.
    public static long CleanTemp() {
        long freed = 0; var root = Path.GetTempPath(); var old = DateTime.UtcNow.AddDays(-1);
        foreach (var f in Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories)) { try { var i = new FileInfo(f); if (i.LastWriteTimeUtc > old) continue; var n = i.Length; i.Delete(); freed += n; } catch { } }
        foreach (var d in Directory.EnumerateDirectories(root, "*", SearchOption.AllDirectories).OrderByDescending(x => x.Length)) { try { if (!Directory.EnumerateFileSystemEntries(d).Any()) Directory.Delete(d); } catch { } }
        return freed;
    }

    // ---- Time and language

    public static Dictionary<string, object> Time() {
        var tz = TimeZoneInfo.Local; var fmt = Text(RegistryHive.CurrentUser, @"Control Panel\International", "sShortTime") ?? System.Globalization.CultureInfo.CurrentCulture.DateTimeFormat.ShortTimePattern;
        var kb = new List<Dictionary<string, object>>();
        try { var def = System.Windows.Forms.InputLanguage.DefaultInputLanguage; foreach (System.Windows.Forms.InputLanguage l in System.Windows.Forms.InputLanguage.InstalledInputLanguages) kb.Add(new Dictionary<string, object> { { "name", l.Culture.DisplayName }, { "layout", l.LayoutName }, { "default", l.Equals(def) } }); } catch { }
        return new Dictionary<string, object> {
            { "zone", new Dictionary<string, object> { { "id", tz.Id }, { "name", tz.DisplayName } } },
            { "zones", TimeZoneInfo.GetSystemTimeZones().Select(z => new Dictionary<string, object> { { "id", z.Id }, { "name", z.DisplayName } }).ToList() },
            { "auto", new Dictionary<string, object> { { "time", AutoTime() }, { "zone", Dw(RegistryHive.LocalMachine, @"SYSTEM\CurrentControlSet\Services\tzautoupdate", "Start", 4) == 3 } } },
            { "hours24", fmt.Contains("H") }, { "now", DateTime.Now.ToString("s") }, { "keyboards", kb },
        };
    }
    static bool AutoTime() { var t = Text(RegistryHive.LocalMachine, @"SYSTEM\CurrentControlSet\Services\W32Time\Parameters", "Type"); return t != null && !t.Equals("NoSync", StringComparison.OrdinalIgnoreCase); }
    public static bool Zone(string id) { return TimeZoneInfo.GetSystemTimeZones().Any(z => z.Id == id); }
    /// Sets the time zone with Windows' own tool (anyone may change their time zone).
    public static void SetZone(string id) {
        if (!Zone(id)) throw new InvalidOperationException("That isn't one of Windows' time zones.");
        using (var p = Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "tzutil.exe"), "/s \"" + id + "\"") { UseShellExecute = false, CreateNoWindow = true })) { p.WaitForExit(10000); if (p.ExitCode != 0) throw new InvalidOperationException("Windows didn't change the time zone (" + p.ExitCode + ")."); }
        TimeZoneInfo.ClearCachedData();
    }
    /// 12 or 24 hours, the way the Region settings keep it, then every app is told.
    public static void SetHours24(bool on) {
        using (var k = Registry.CurrentUser.CreateSubKey(@"Control Panel\International")) {
            k.SetValue("sShortTime", on ? "HH:mm" : "h:mm tt"); k.SetValue("sTimeFormat", on ? "HH:mm:ss" : "h:mm:ss tt"); k.SetValue("iTime", on ? "1" : "0");
        }
        WinLook.Tell("intl");
    }
    /// The administrator copy (WinAdmin.cs): Windows sets the time from the internet, or not.
    public static void TimeAutoAsAdmin(bool on) {
        using (var b = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)) using (var k = b.CreateSubKey(@"SYSTEM\CurrentControlSet\Services\W32Time\Parameters")) k.SetValue("Type", on ? "NTP" : "NoSync");
        if (on) { Run("sc.exe", "config w32time start= auto"); Run("net.exe", "start w32time"); Run("w32tm.exe", "/config /update"); Run("w32tm.exe", "/resync /nowait"); }
        else Run("w32tm.exe", "/config /update");
    }
    /// The administrator copy: Windows sets the time zone from where the PC is, or not.
    public static void ZoneAutoAsAdmin(bool on) {
        using (var b = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)) using (var k = b.CreateSubKey(@"SYSTEM\CurrentControlSet\Services\tzautoupdate")) k.SetValue("Start", on ? 3 : 4, RegistryValueKind.DWord);
    }
    static void Run(string exe, string args) { try { using (var p = Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, exe), args) { UseShellExecute = false, CreateNoWindow = true })) p.WaitForExit(15000); } catch (Exception x) { Core.Log("admin " + exe + ": " + x.Message); } }

    // ---- Mouse and keyboard

    public static Dictionary<string, object> Input() {
        int speed = 10, lines = 3, delay = 1, rate = 31; var m = new int[3];
        SPI(0x70, 0, ref speed); SPI(0x68, 0, ref lines); SPI(0x16, 0, ref delay); SPI(0x0A, 0, ref rate); SystemParametersInfo(0x03, 0, m, 0);
        return new Dictionary<string, object> {
            { "pointerSpeed", speed }, { "precision", m[2] != 0 }, { "swap", GetSystemMetrics(23) != 0 }, { "scrollLines", lines == -1 ? -1 : lines },
            { "doubleClick", (int)GetDoubleClickTime() }, { "repeatDelay", delay }, { "repeatRate", rate },
        };
    }
    public static Dictionary<string, object> PlanInput(Dictionary<string, object> q) {
        var would = new Dictionary<string, object>();
        Action<string, int, int> num = (k, lo, hi) => { if (!q.ContainsKey(k)) return; var o = q[k]; if (!(o is int || o is long || o is decimal || o is double)) throw new InvalidOperationException(k + " is a number."); var v = (int)Math.Round(Convert.ToDouble(o)); if (v < lo || v > hi) throw new InvalidOperationException(k + " is " + lo + " to " + hi + "."); would[k] = v; };
        num("pointerSpeed", 1, 20); num("scrollLines", -1, 100); num("doubleClick", 200, 900); num("repeatDelay", 0, 3); num("repeatRate", 0, 31);
        foreach (var k in new[] { "precision", "swap" }) if (q.ContainsKey(k)) { if (!(q[k] is bool)) throw new InvalidOperationException(k + " is true or false."); would[k] = q[k]; }
        if (would.ContainsKey("scrollLines") && (int)would["scrollLines"] == 0) throw new InvalidOperationException("scrollLines is 1 or more, or -1 for a screen at a time.");
        if (would.Count == 0) throw new InvalidOperationException("Say what to change.");
        return would;
    }
    public static void ApplyInput(Dictionary<string, object> w) {
        const uint SAVE = 3; /* UPDATEINIFILE | SENDCHANGE: kept after sign-out, and apps are told */
        if (w.ContainsKey("pointerSpeed")) SystemParametersInfo(0x71, 0, (IntPtr)(int)w["pointerSpeed"], SAVE);
        if (w.ContainsKey("scrollLines")) SystemParametersInfo(0x69, unchecked((uint)(int)w["scrollLines"]), IntPtr.Zero, SAVE);
        if (w.ContainsKey("doubleClick")) SystemParametersInfo(0x20, (uint)(int)w["doubleClick"], IntPtr.Zero, SAVE);
        if (w.ContainsKey("repeatDelay")) SystemParametersInfo(0x17, (uint)(int)w["repeatDelay"], IntPtr.Zero, SAVE);
        if (w.ContainsKey("repeatRate")) SystemParametersInfo(0x0B, (uint)(int)w["repeatRate"], IntPtr.Zero, SAVE);
        if (w.ContainsKey("swap")) SystemParametersInfo(0x21, (bool)w["swap"] ? 1u : 0u, IntPtr.Zero, SAVE);
        if (w.ContainsKey("precision")) { var m = new int[3]; SystemParametersInfo(0x03, 0, m, 0); bool on = (bool)w["precision"]; m[0] = on ? 6 : 0; m[1] = on ? 10 : 0; m[2] = on ? 1 : 0; SystemParametersInfo(0x04, 0, m, SAVE); }
    }

    // ---- Accounts

    public static Dictionary<string, object> Account() {
        var id = WindowsIdentity.GetCurrent(); var sid = id.User.Value; string email = null, full = null, kind = "local";
        try { using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\IdentityCRL\UserExtendedProperties")) if (k != null) email = k.GetSubKeyNames().FirstOrDefault(n => n.Contains("@")); } catch { }
        if (email != null) kind = "microsoft";
        else if (!string.Equals(Environment.UserDomainName, Environment.MachineName, StringComparison.OrdinalIgnoreCase)) kind = "work"; /* signed in to a company's network */
        try { using (var s = new System.Management.ManagementObjectSearcher("SELECT FullName FROM Win32_UserAccount WHERE SID='" + sid + "'")) foreach (System.Management.ManagementObject o in s.Get()) full = o["FullName"] as string; } catch { }
        var admin = Elevation(id.Token) != 1 /* 2 or 3: an administrator, running with or without the extra rights */ || (id.Groups != null && id.Groups.Any(g => g.Value == "S-1-5-32-544"));
        return new Dictionary<string, object> {
            { "user", Environment.UserName }, { "fullName", string.IsNullOrWhiteSpace(full) ? null : full }, { "email", email }, { "kind", kind }, { "admin", admin }, { "picture", Picture(sid) },
            { "howToChange", kind == "microsoft" ? "Press Ctrl + Alt + Delete and choose Change a password, or change it at account.microsoft.com." : "Press Ctrl + Alt + Delete and choose Change a password." },
        };
    }
    static int Elevation(IntPtr token) { int v, n; return GetTokenInformation(token, 18 /* TokenElevationType */, out v, 4, out n) ? v : 1; }
    [DllImport("advapi32", SetLastError = true)] static extern bool GetTokenInformation(IntPtr token, int cls, out int value, int size, out int needed);
    static string Picture(string sid) {
        try {
            using (var b = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)) using (var k = b.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\AccountPicture\Users\" + sid)) {
                var p = k == null ? null : (k.GetValue("Image192") ?? k.GetValue("Image208") ?? k.GetValue("Image96")) as string;
                if (p != null && File.Exists(p)) return "data:image/" + (p.EndsWith(".png", StringComparison.OrdinalIgnoreCase) ? "png" : "jpeg") + ";base64," + Convert.ToBase64String(File.ReadAllBytes(p));
            }
        } catch { }
        return null;
    }

    // ---- Privacy

    const string CONSENT = @"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\";
    public static readonly string[][] KINDS = { new[] { "webcam", "Camera" }, new[] { "microphone", "Microphone" }, new[] { "location", "Location" } };
    public static Dictionary<string, object> Privacy() {
        var names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        try { foreach (var p in new Windows.Management.Deployment.PackageManager().FindPackagesForUser("")) { try { if (!names.ContainsKey(p.Id.FamilyName)) names[p.Id.FamilyName] = p.DisplayName; } catch { } } } catch { }
        var list = new List<Dictionary<string, object>>();
        foreach (var kind in KINDS) {
            var apps = new List<Dictionary<string, object>>();
            try {
                using (var k = Registry.CurrentUser.OpenSubKey(CONSENT + kind[0])) if (k != null) {
                    foreach (var n in k.GetSubKeyNames()) {
                        if (n == "NonPackaged") { using (var np = k.OpenSubKey(n)) foreach (var m in np.GetSubKeyNames()) using (var e = np.OpenSubKey(m)) apps.Add(App(e, m, m.Replace('#', '\\'), false)); continue; }
                        using (var e = k.OpenSubKey(n)) { string nm; names.TryGetValue(n, out nm); apps.Add(App(e, n, string.IsNullOrWhiteSpace(nm) || nm.StartsWith("ms-resource:") ? n.Split('_')[0] : nm, true)); }
                    }
                }
            } catch (Exception x) { Core.Log("privacy " + kind[0] + ": " + x.Message); }
            list.Add(new Dictionary<string, object> {
                { "id", kind[0] }, { "label", kind[1] }, { "device", Consent(RegistryHive.LocalMachine, kind[0]) }, { "you", Consent(RegistryHive.CurrentUser, kind[0]) },
                { "apps", Merge(apps).OrderByDescending(a => (bool)a["inUse"]).ThenBy(a => (string)a["name"], StringComparer.CurrentCultureIgnoreCase).ToList() },
            });
        }
        return new Dictionary<string, object> { { "kinds", list } };
    }
    /// One line per app: an app that updates itself into a new folder each time (Discord) is listed by Windows once per folder.
    /// ids: every entry of it, all switched together.
    static IEnumerable<Dictionary<string, object>> Merge(List<Dictionary<string, object>> apps) {
        return apps.GroupBy(a => (string)a["name"] + "|" + a["packaged"]).Select(g => { var l = g.ToList(); var a = new Dictionary<string, object>(l.OrderByDescending(x => (string)x["lastUsed"] ?? "").First());
            a["ids"] = l.Select(x => (string)x["id"]).ToList(); a["on"] = l.All(x => (bool)x["on"]); a["inUse"] = l.Any(x => (bool)x["inUse"]); return a; });
    }
    static Dictionary<string, object> App(RegistryKey e, string id, string name, bool packaged) {
        var start = e.GetValue("LastUsedTimeStart") is long ? (long)e.GetValue("LastUsedTimeStart") : 0; var stop = e.GetValue("LastUsedTimeStop") is long ? (long)e.GetValue("LastUsedTimeStop") : 0;
        if (!packaged) { try { var path = id.Replace('#', '\\'); name = Path.GetFileNameWithoutExtension(path); if (File.Exists(path)) { var d = FileVersionInfo.GetVersionInfo(path).FileDescription; if (!string.IsNullOrWhiteSpace(d) && d.Length < 60) name = d.Trim(); } } catch { } }
        return new Dictionary<string, object> {
            { "id", id }, { "name", name }, { "packaged", packaged }, { "on", !"Deny".Equals(e.GetValue("Value") as string, StringComparison.OrdinalIgnoreCase) },
            { "lastUsed", stop > 0 ? DateTime.FromFileTimeUtc(stop).ToString("o") : start > 0 ? DateTime.FromFileTimeUtc(start).ToString("o") : null }, { "inUse", start > 0 && stop == 0 },
        };
    }
    static string Consent(RegistryHive h, string kind) {
        try { using (var b = RegistryKey.OpenBaseKey(h, RegistryView.Registry64)) using (var k = b.OpenSubKey(CONSENT + kind)) return "Deny".Equals(k == null ? null : k.GetValue("Value") as string, StringComparison.OrdinalIgnoreCase) ? "off" : "on"; } catch { return "on"; }
    }
    public static bool Kind(string k) { return KINDS.Any(x => x[0] == k); }
    /// The registry key for your switch for a kind (app null), or one app's on the list. Throws for an app that isn't listed.
    public static string ConsentKey(string kind, string app) {
        if (!Kind(kind)) throw new InvalidOperationException("kind is webcam, microphone or location.");
        var path = CONSENT + kind; if (string.IsNullOrEmpty(app)) return path;
        if (app.IndexOfAny(new[] { '\\', '/' }) >= 0 || app.Contains("..")) throw new InvalidOperationException("That isn't an app on the list.");
        using (var k = Registry.CurrentUser.OpenSubKey(path)) {
            if (k == null) throw new InvalidOperationException("That isn't an app on the list.");
            using (var np = k.OpenSubKey("NonPackaged")) if (np != null && np.GetSubKeyNames().Contains(app)) return path + "\\NonPackaged\\" + app;
            if (k.GetSubKeyNames().Contains(app) && app != "NonPackaged") return path + "\\" + app;
        }
        throw new InvalidOperationException("That isn't an app on the list.");
    }
    /// Written where Settings writes them, in your part of the registry.
    public static void SetConsent(string key, bool on) { using (var k = Registry.CurrentUser.CreateSubKey(key)) k.SetValue("Value", on ? "Allow" : "Deny"); }
    public static void DeviceConsentAsAdmin(string kind, bool on) {
        if (!Kind(kind)) throw new ArgumentException("kind");
        using (var b = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)) using (var k = b.CreateSubKey(CONSENT + kind)) k.SetValue("Value", on ? "Allow" : "Deny");
    }

    // ---- small helpers
    static int Dw(RegistryHive h, string key, string name, int otherwise) { try { using (var b = RegistryKey.OpenBaseKey(h, RegistryView.Registry64)) using (var k = b.OpenSubKey(key)) { var v = k == null ? null : k.GetValue(name); return v is int ? (int)v : otherwise; } } catch { return otherwise; } }
    static string Text(RegistryHive h, string key, string name) { try { using (var b = RegistryKey.OpenBaseKey(h, RegistryView.Registry64)) using (var k = b.OpenSubKey(key)) return k == null ? null : k.GetValue(name) as string; } catch { return null; } }
    static void SPI(uint a, uint b, ref int v) { SystemParametersInfo(a, b, ref v, 0); }

    [StructLayout(LayoutKind.Sequential, Pack = 4)] struct SHQUERYRBINFO { public int cbSize; public long i64Size, i64NumItems; }
    [DllImport("shell32", CharSet = CharSet.Unicode)] static extern int SHQueryRecycleBin(string root, ref SHQUERYRBINFO info);
    [DllImport("shell32", CharSet = CharSet.Unicode)] static extern int SHEmptyRecycleBin(IntPtr hwnd, string root, uint flags);
    [DllImport("user32")] static extern bool SystemParametersInfo(uint a, uint b, ref int v, uint f);
    [DllImport("user32")] static extern bool SystemParametersInfo(uint a, uint b, int[] v, uint f);
    [DllImport("user32")] static extern bool SystemParametersInfo(uint a, uint b, IntPtr v, uint f);
    [DllImport("user32")] static extern int GetSystemMetrics(int i);
    [DllImport("user32")] static extern uint GetDoubleClickTime();
}

partial class WinSettings {
    bool DoMoreStill(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "win.storage": answer = Off(() => {
                var s = WinMore.Storage(); s["test"] = ctx.Test;
                if (s["kinds"] == null) Task.Run(() => { var k = WinMore.Kinds(); ctx.Post(() => ctx.Say("win.storage.kinds", new { kinds = k })); }); /* measured afterwards */
                return s; }); return true;
            case "win.storage.set": { var on = Bo(q, "sense"); if (!on.HasValue) throw new InvalidOperationException("Say sense: true or false."); if (ctx.Test) { answer = Dry(new { sense = on.Value }); return true; } WinMore.SetSense(on.Value); answer = new { done = true }; return true; }
            case "win.storage.clean": answer = Clean(Q.S(q, "what")); return true;
            case "win.time": answer = Off(() => { var t = WinMore.Time(); t["test"] = ctx.Test; return t; }); return true;
            case "win.time.set": answer = TimeSet(q); return true;
            case "win.input": answer = Off(() => { var i = WinMore.Input(); i["test"] = ctx.Test; return i; }); return true;
            case "win.input.set": { var would = WinMore.PlanInput(q); if (ctx.Test) { answer = Dry(would); return true; } WinMore.ApplyInput(would); answer = new { done = true, would }; return true; }
            case "win.account": answer = Off(() => { var a = WinMore.Account(); a["test"] = ctx.Test; return a; }); return true;
            case "win.privacy": answer = Sta(() => { var p = WinMore.Privacy(); p["test"] = ctx.Test; return p; }); return true;
            case "win.privacy.set": {
                var on = Bo(q, "on"); if (!on.HasValue) throw new InvalidOperationException("Say on: true or false.");
                var key = WinMore.ConsentKey(Q.S(q, "kind"), St(q, "app"));
                if (ctx.Test) { answer = Dry(new { kind = Q.S(q, "kind"), app = St(q, "app"), on = on.Value }); return true; }
                WinMore.SetConsent(key, on.Value); answer = new { done = true }; return true;
            }
            case "win.privacy.device": {
                var kind = Q.S(q, "kind"); var on = Bo(q, "on");
                if (!WinMore.Kind(kind)) throw new InvalidOperationException("kind is webcam, microphone or location."); if (!on.HasValue) throw new InvalidOperationException("Say on: true or false.");
                if (ctx.Test) { answer = Dry(new { kind, on = on.Value }, new { asks = "Windows' permission question" }); return true; }
                answer = Admin(new Dictionary<string, object> { { "job", "privacy" }, { "kind", kind }, { "on", on.Value } }); return true;
            }
        }
        return false;
    }

    /// An administrator job (WinAdmin.cs), answered done once Windows' question was answered yes and the job finished.
    static Task<object> Admin(Dictionary<string, object> job) {
        return WinAdmin.Start(job).ContinueWith(t => { if (t.Result != 0) throw new InvalidOperationException("Windows did not let it change (" + t.Result + ")."); return (object)new { done = true, asked = true }; });
    }

    object Clean(string what) {
        if (what != "bin" && what != "temp" && what != "cleanup") throw new InvalidOperationException("what is bin, temp or cleanup.");
        if (ctx.Test) return Dry(what == "bin" ? "empty the Recycle Bin" : what == "temp" ? "delete your temporary files older than a day" : "open Windows' Disk Cleanup");
        if (what == "cleanup") {
            return Launcher.Run(new LaunchJob { app = "Disk Cleanup", from = "winsettings" }, Launcher.ShellStep("cleanup", Path.Combine(Environment.SystemDirectory, "cleanmgr.exe"), null)).ContinueWith(t => {
                bool known, ok; int pid; string how, why; t.Result.Snap(out known, out ok, out pid, out how, out why);
                if (known && !ok) throw new InvalidOperationException("Disk Cleanup could not open: " + why); return (object)new { opened = true };
            });
        }
        return Task.Run(() => { var freed = what == "bin" ? WinMore.EmptyBin() : WinMore.CleanTemp(); WinMore.KindsCache = null; return (object)new { done = true, freed }; });
    }

    object TimeSet(Dictionary<string, object> q) {
        var zone = St(q, "zone"); var h24 = Bo(q, "hours24"); var autoTime = Bo(q, "autoTime"); var autoZone = Bo(q, "autoZone");
        if (zone != null && !WinMore.Zone(zone)) throw new InvalidOperationException("That isn't one of Windows' time zones.");
        if (zone == null && !h24.HasValue && !autoTime.HasValue && !autoZone.HasValue) throw new InvalidOperationException("Say what to change: zone, hours24, autoTime or autoZone.");
        var would = new Dictionary<string, object>(); if (zone != null) would["zone"] = zone; if (h24.HasValue) would["hours24"] = h24.Value; if (autoTime.HasValue) would["autoTime"] = autoTime.Value; if (autoZone.HasValue) would["autoZone"] = autoZone.Value;
        if (ctx.Test) return Dry(would, new { asks = autoTime.HasValue || autoZone.HasValue ? "Windows' permission question" : null });
        return Task.Run(() => {
            if (zone != null) WinMore.SetZone(zone);
            if (h24.HasValue) WinMore.SetHours24(h24.Value);
            if (autoTime.HasValue) Admin(new Dictionary<string, object> { { "job", "timeauto" }, { "on", autoTime.Value } }).Wait();
            if (autoZone.HasValue) Admin(new Dictionary<string, object> { { "job", "zoneauto" }, { "on", autoZone.Value } }).Wait();
            return (object)new { done = true, would };
        });
    }
}
