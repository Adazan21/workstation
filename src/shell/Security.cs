// Windows Security, without its app (it can't show without Explorer): is virus protection on, how old are its definitions, what
// threats were found and what happened to them, scanning, updating, the firewall for each kind of network, controlled folder
// access and tamper protection, and any other antivirus. All of it is read from Windows' own sources:
//   Microsoft Defender: WMI root\Microsoft\Windows\Defender (MSFT_MpComputerStatus, MSFT_MpPreference, MSFT_MpThreat,
//                       MSFT_MpThreatDetection: the same as PowerShell's Get-MpComputerStatus and Get-MpThreat).
//   Other antivirus and firewalls: Windows' Security Center list, WMI root\SecurityCenter2 (what Windows Security shows too).
//   The firewall: Windows Firewall's own object (HNetCfg.FwPolicy2), for the domain, private and public networks.
// Scanning and updating use Defender's own command-line tool (MpCmdRun.exe). If Windows only lets an administrator do it, the
// shell asks through Windows' "allow this app to make changes?" question (WinAdmin.cs). Switching the firewall, turning real-time
// protection back on and removing threats always need an administrator.
// Verdict() turns all of it into the one big line ("Your PC is protected", or what to fix) and the list of what is off.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Management;
using System.Reflection;

static class Security {
    const string NS = @"root\Microsoft\Windows\Defender";

    static ManagementObjectCollection Query(string ns, string cls) {
        var s = new ManagementObjectSearcher(new ManagementScope(ns, new ConnectionOptions { Timeout = TimeSpan.FromSeconds(10) }), new SelectQuery(cls), new EnumerationOptions { Timeout = TimeSpan.FromSeconds(20), ReturnImmediately = false });
        return s.Get();
    }
    static object V(ManagementBaseObject o, string k) { try { return o[k]; } catch { return null; } }
    static string Iso(object wmiDate) {
        var s = wmiDate as string; if (string.IsNullOrEmpty(s)) return wmiDate is DateTime ? ((DateTime)wmiDate).ToUniversalTime().ToString("o") : null;
        try { var d = ManagementDateTimeConverter.ToDateTime(s); return d.Year < 1990 ? null : d.ToUniversalTime().ToString("o"); } catch { return null; }
    }
    /// Defender says 65535 or 4294967295 days for "never".
    static object Age(object v) { if (v == null) return null; var n = Convert.ToInt64(v); return n >= 65535 ? null : (object)(int)n; }

    // ---- Microsoft Defender

    public static Dictionary<string, object> Defender() {
        var d = new Dictionary<string, object> { { "present", false } };
        try {
            foreach (ManagementObject o in Query(NS, "MSFT_MpComputerStatus")) {
                var mode = V(o, "AMRunningMode") as string;
                d["present"] = true; d["mode"] = mode; /* Normal, Passive (another antivirus is in charge), EDR Block Mode, Not running */
                d["running"] = Convert.ToBoolean(V(o, "AMServiceEnabled") ?? false) && mode != "Not running";
                d["antivirus"] = Convert.ToBoolean(V(o, "AntivirusEnabled") ?? false);
                d["realtime"] = Convert.ToBoolean(V(o, "RealTimeProtectionEnabled") ?? false);
                d["tamper"] = Convert.ToBoolean(V(o, "IsTamperProtected") ?? false);
                d["version"] = V(o, "AMProductVersion") as string;
                d["signatures"] = new Dictionary<string, object> { { "version", V(o, "AntivirusSignatureVersion") as string }, { "updated", Iso(V(o, "AntivirusSignatureLastUpdated")) }, { "age", Age(V(o, "AntivirusSignatureAge")) }, { "outOfDate", Convert.ToBoolean(V(o, "DefenderSignaturesOutOfDate") ?? false) } };
                d["quickScan"] = new Dictionary<string, object> { { "age", Age(V(o, "QuickScanAge")) }, { "start", Iso(V(o, "QuickScanStartTime")) }, { "end", Iso(V(o, "QuickScanEndTime")) } };
                d["fullScan"] = new Dictionary<string, object> { { "age", Age(V(o, "FullScanAge")) }, { "start", Iso(V(o, "FullScanStartTime")) }, { "end", Iso(V(o, "FullScanEndTime")) } };
                break;
            }
        } catch (Exception x) { d["why"] = Plain(x); }
        /* controlled folder access: 0 off, 1 on, 2 only noting what would be blocked, 3-6 parts of it */
        d["cfa"] = null;
        if (true.Equals(d["running"])) try { foreach (ManagementObject o in Query(NS, "MSFT_MpPreference")) { var n = Convert.ToInt32(V(o, "EnableControlledFolderAccess") ?? 0); d["cfa"] = n == 0 ? "off" : n == 1 ? "on" : n == 2 ? "audit" : "partly"; break; } } catch { }
        return d;
    }

    /// Threats Defender found, newest first, with what happened to each.
    public static List<Dictionary<string, object>> Threats(out string why) {
        why = null; var list = new List<Dictionary<string, object>>();
        try {
            var names = new Dictionary<long, ManagementBaseObject>();
            foreach (ManagementObject o in Query(NS, "MSFT_MpThreat")) { try { names[Convert.ToInt64(V(o, "ThreatID"))] = o; } catch { } }
            foreach (ManagementObject o in Query(NS, "MSFT_MpThreatDetection")) {
                long id = 0; try { id = Convert.ToInt64(V(o, "ThreatID")); } catch { }
                ManagementBaseObject t; names.TryGetValue(id, out t);
                var status = Convert.ToInt32(V(o, "ThreatStatusID") ?? 0);
                var files = (V(o, "Resources") as string[] ?? new string[0]).Select(r => System.Text.RegularExpressions.Regex.Replace(r, @"^\w+:_", "")).Take(10).ToList();
                list.Add(new Dictionary<string, object> {
                    { "id", id.ToString() }, { "name", t != null ? V(t, "ThreatName") as string : "Unknown threat" }, { "severity", Severity(t != null ? Convert.ToInt32(V(t, "SeverityID") ?? 0) : 0) },
                    { "status", status }, { "action", Action(status) }, { "active", Active(status) }, { "when", Iso(V(o, "InitialDetectionTime")) }, { "files", files },
                });
            }
        } catch (Exception x) { why = Plain(x); }
        return list.OrderByDescending(x => x["when"] as string ?? "").ToList();
    }
    public static string Severity(int s) { return s == 1 ? "low" : s == 2 ? "moderate" : s == 4 ? "high" : s == 5 ? "severe" : "unknown"; }
    /// What happened to a threat, in plain words (Defender's ThreatStatusID).
    public static string Action(int s) {
        switch (s) {
            case 1: return "Found, not dealt with yet"; case 2: return "Cleaned"; case 3: return "Locked away (quarantined)"; case 4: return "Removed";
            case 5: return "Allowed (you said it's fine)"; case 6: return "Blocked"; case 102: return "Couldn't be locked away"; case 103: return "Couldn't be removed";
            case 104: return "Couldn't be allowed"; case 105: return "Left alone"; case 107: return "Couldn't be blocked"; default: return "Not known yet";
        }
    }
    public static bool Active(int s) { return s == 0 || s == 1 || s == 102 || s == 103 || s == 105 || s == 107; }

    // ---- other antivirus and firewalls (Windows' Security Center)

    /// Security Center's productState: the middle byte says on (0x10 set) or off, the low byte up to date (0x00) or old (0x10).
    public static Dictionary<string, object> Product(long state) {
        var mid = (state >> 8) & 0xFF; var low = state & 0xFF;
        return new Dictionary<string, object> { { "on", (mid & 0x10) != 0 }, { "upToDate", low == 0 } };
    }

    public static List<Dictionary<string, object>> Products(string cls) {
        var list = new List<Dictionary<string, object>>();
        try {
            foreach (ManagementObject o in Query(@"root\SecurityCenter2", cls)) {
                var name = V(o, "displayName") as string; long st = 0; try { st = Convert.ToInt64(V(o, "productState")); } catch { }
                var path = V(o, "pathToSignedProductExe") as string ?? "";
                var p = Product(st); p["name"] = name; p["defender"] = path.StartsWith("windowsdefender:", StringComparison.OrdinalIgnoreCase) || name == "Windows Defender" || name == "Microsoft Defender Antivirus" || name == "Windows Firewall"; /* Windows' own: read from Defender itself */
                list.Add(p);
            }
        } catch { }
        return list;
    }

    // ---- the firewall

    public static readonly string[][] PROFILES = { new[] { "domain", "1", "Work or school network", "work or school networks" }, new[] { "private", "2", "Private network (home)", "networks at home" }, new[] { "public", "4", "Public network (cafés, airports)", "public networks" } };

    public static Dictionary<string, object> Firewall() {
        var list = new List<Dictionary<string, object>>(); string why = null;
        try {
            var t = Type.GetTypeFromProgID("HNetCfg.FwPolicy2"); var fw = Activator.CreateInstance(t);
            int current = Convert.ToInt32(t.InvokeMember("CurrentProfileTypes", BindingFlags.GetProperty, null, fw, null));
            foreach (var p in PROFILES) {
                int k = int.Parse(p[1]); bool on = Convert.ToBoolean(t.InvokeMember("FirewallEnabled", BindingFlags.GetProperty, null, fw, new object[] { k }));
                list.Add(new Dictionary<string, object> { { "id", p[0] }, { "name", p[2] }, { "plural", p[3] }, { "on", on }, { "active", (current & k) != 0 } });
            }
            Release(fw);
        } catch (Exception x) { why = Plain(x); }
        return new Dictionary<string, object> { { "profiles", list }, { "why", why }, { "others", Products("FirewallProduct").Where(x => !(bool)x["defender"]).ToList() } };
    }
    static void Release(object o) { try { System.Runtime.InteropServices.Marshal.ReleaseComObject(o); } catch { } }

    /// Everything the page shows, with the verdict.
    public static Dictionary<string, object> State() {
        var d = new Dictionary<string, object>();
        d["defender"] = Defender();
        string why; d["threats"] = Threats(out why); d["threatsWhy"] = why;
        d["others"] = Products("AntiVirusProduct").Where(x => !(bool)x["defender"]).ToList();
        d["firewall"] = Firewall();
        d["verdict"] = Verdict(d);
        return d;
    }

    // ---- the verdict: one plain line, and what to fix (most important first)

    static object G(object o, string k) { var d = o as IDictionary<string, object>; return d != null && d.ContainsKey(k) ? d[k] : null; }
    static bool T(object o, string k) { return true.Equals(G(o, k)); }
    static IEnumerable<object> E(object o) { return o is string || !(o is IEnumerable) ? new object[0] : ((IEnumerable)o).Cast<object>(); }

    /// level: bad (you're at risk now), fix (should be fixed), warn (good to know). action: a request the page can offer.
    public static Dictionary<string, object> Verdict(IDictionary<string, object> s) {
        var fix = new List<Dictionary<string, object>>();
        Action<string, string, string, object> add = (level, title, text, action) => fix.Add(new Dictionary<string, object> { { "level", level }, { "title", title }, { "text", text }, { "action", action } });
        var def = G(s, "defender"); var others = E(G(s, "others")).ToList();
        var otherOn = others.Where(o => T(o, "on")).ToList();
        bool defOn = T(def, "present") && T(def, "running") && T(def, "realtime");
        var active = E(G(s, "threats")).Where(t => T(t, "active")).ToList();
        if (active.Count > 0) add("bad", active.Count == 1 ? "A threat needs you" : active.Count + " threats need you", "Microsoft Defender found something it hasn't dealt with: " + string.Join(", ", active.Take(3).Select(t => G(t, "name") as string)) + ".", T(def, "running") ? new Dictionary<string, object> { { "do", "security.remove" }, { "label", "Remove threats" } } : null);
        if (!defOn && otherOn.Count == 0) {
            if (T(def, "present") && T(def, "running")) add("bad", "Real-time protection is off", "Nothing is checking files as they arrive. Turn it back on.", new Dictionary<string, object> { { "do", "security.realtime" }, { "on", true }, { "label", "Turn on" } });
            else add("bad", "No virus protection is on", others.Count > 0 ? string.Join(", ", others.Select(o => G(o, "name") as string)) + " is installed but switched off, and Microsoft Defender isn't running." : "Microsoft Defender isn't running and no other antivirus is installed. Install one, or make sure nothing switched Defender off (a setting or another antivirus left behind).", null);
        }
        foreach (var o in otherOn) if (!T(o, "upToDate")) add("fix", G(o, "name") + "'s definitions are out of date", "Open " + G(o, "name") + " and let it update.", null);
        if (defOn && otherOn.Count == 0) {
            var sig = G(def, "signatures"); var age = G(sig, "age");
            if (T(sig, "outOfDate") || (age != null && Convert.ToInt32(age) > 3)) add("fix", "Virus definitions are " + (age == null ? "out of date" : Convert.ToInt32(age) + " days old"), "Defender recognises new threats from these. Update them now.", new Dictionary<string, object> { { "do", "security.update" }, { "label", "Update now" } });
            if (!T(def, "tamper")) add("warn", "Tamper protection is off", "Other apps could switch Defender's settings off. Windows only lets its own Security app turn this on.", null);
            var q = G(def, "quickScan"); if (G(q, "age") == null && G(G(def, "fullScan"), "age") == null) add("warn", "No scan has run yet", "A quick scan checks the places threats usually hide, in a few minutes.", new Dictionary<string, object> { { "do", "security.scan" }, { "kind", "quick" }, { "label", "Quick scan" } });
        }
        var fw = G(s, "firewall"); var fwOther = E(G(fw, "others")).Any(o => T(o, "on"));
        if (!fwOther) foreach (var p in E(G(fw, "profiles"))) {
            if (T(p, "on")) continue;
            add(T(p, "active") ? "fix" : "warn", "The firewall is off for " + (G(p, "plural") as string ?? "a kind of network"), T(p, "active") ? "You're on this kind of network now, and nothing is blocking unwanted connections." : "You're not on this kind of network now, but you'd have no firewall if you were.", new Dictionary<string, object> { { "do", "security.firewall" }, { "profile", G(p, "id") }, { "on", true }, { "label", "Turn on" } });
        }
        var order = new[] { "bad", "fix", "warn" };
        fix = fix.OrderBy(f => Array.IndexOf(order, f["level"] as string)).ToList();
        var must = fix.Count(f => (string)f["level"] != "warn");
        var title = must == 0 ? "Your PC is protected" : fix.Any(f => (string)f["title"] == "No virus protection is on") ? "Your PC has no virus protection" : active.Count > 0 ? "Your PC needs you now" : must == 1 ? "One thing to fix" : must + " things to fix";
        var by = defOn ? "Microsoft Defender" : otherOn.Count > 0 ? string.Join(", ", otherOn.Select(o => G(o, "name") as string)) : null;
        return new Dictionary<string, object> { { "ok", must == 0 }, { "level", fix.Count == 0 ? "ok" : (string)fix[0]["level"] }, { "title", title }, { "by", by }, { "fix", fix } };
    }

    // ---- scanning and updating (Defender's own tool)

    /// MpCmdRun.exe: the newest copy Defender's updates brought, else the one Windows came with.
    public static string Tool() {
        try {
            var plat = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), @"Microsoft\Windows Defender\Platform");
            if (Directory.Exists(plat)) { var f = Directory.GetDirectories(plat).OrderByDescending(x => x, StringComparer.OrdinalIgnoreCase).Select(x => Path.Combine(x, "MpCmdRun.exe")).FirstOrDefault(File.Exists); if (f != null) return f; }
        } catch { }
        var w = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Windows Defender\MpCmdRun.exe");
        return File.Exists(w) ? w : null;
    }
    public static string ScanArgs(string kind) { return "-Scan -ScanType " + (kind == "full" ? "2" : "1"); }

    /// How far a scan probably is (Defender's tool doesn't say): from how long the last one of the same kind took. Never 100 until
    /// it has really finished; past the expected time it creeps towards 99.
    public static int Estimate(double seconds, double expected) {
        if (expected <= 0) expected = 180;
        if (seconds < expected) return (int)Math.Floor(95 * seconds / expected);
        return (int)Math.Min(99, Math.Floor(95 + 4 * (1 - Math.Exp(-(seconds - expected) / expected))));
    }
    /// How long a scan of this kind took last time, in seconds (from Defender's own times), or the usual time.
    public static double Expected(Dictionary<string, object> def, string kind) {
        var s = def != null && def.ContainsKey(kind == "full" ? "fullScan" : "quickScan") ? def[kind == "full" ? "fullScan" : "quickScan"] as Dictionary<string, object> : null;
        try { if (s != null && s["start"] != null && s["end"] != null) { var t = (DateTime.Parse((string)s["end"]) - DateTime.Parse((string)s["start"])).TotalSeconds; if (t > 10 && t < 86400) return t; } } catch { }
        return kind == "full" ? 3600 : 180;
    }

    /// Runs Defender's tool hidden and waits. Answers its exit code; denied: Windows only lets an administrator do this.
    public static int RunTool(string args, out bool denied, out string said, Func<bool> stop = null) {
        denied = false; said = null; var exe = Tool(); if (exe == null) throw new InvalidOperationException("Defender's scanning tool (MpCmdRun.exe) isn't on this PC.");
        var r = GetApps.Run(exe, args.Split(' '), 6 * 3600 * 1000, null, stop);
        said = r.text; denied = r.text.IndexOf("0x80070005", StringComparison.OrdinalIgnoreCase) >= 0 || r.text.IndexOf("access is denied", StringComparison.OrdinalIgnoreCase) >= 0;
        return r.exit;
    }

    // ---- what only an administrator may do (WinAdmin.cs runs these after Windows' question)

    /// 0 no threats, 3 threats found, 1 failed.
    public static int ScanAsAdmin(string kind) { if (kind != "quick" && kind != "full") throw new ArgumentException("kind"); bool d; string s; var e = RunTool(ScanArgs(kind), out d, out s); return e == 0 ? 0 : e == 2 ? 3 : 1; }
    public static int UpdateAsAdmin() { bool d; string s; return RunTool("-SignatureUpdate", out d, out s) == 0 ? 0 : 1; }
    public static void FirewallAsAdmin(string profile, bool on) {
        var p = PROFILES.FirstOrDefault(x => x[0] == profile); if (p == null) throw new ArgumentException("profile");
        var t = Type.GetTypeFromProgID("HNetCfg.FwPolicy2"); var fw = Activator.CreateInstance(t);
        t.InvokeMember("FirewallEnabled", BindingFlags.SetProperty, null, fw, new object[] { int.Parse(p[1]), on }); Release(fw);
    }
    public static void RealtimeAsAdmin(bool on) {
        using (var c = new ManagementClass(new ManagementScope(NS), new ManagementPath("MSFT_MpPreference"), null)) {
            var a = c.GetMethodParameters("Set"); a["DisableRealtimeMonitoring"] = !on; c.InvokeMethod("Set", a, null);
        }
    }
    public static void RemoveThreatsAsAdmin() {
        using (var c = new ManagementClass(new ManagementScope(NS), new ManagementPath("MSFT_MpThreat"), null)) c.InvokeMethod("Remove", c.GetMethodParameters("Remove"), null);
    }

    static string Plain(Exception x) {
        var m = x as ManagementException;
        if (m != null && m.ErrorCode == ManagementStatus.AccessDenied) return "Windows only shows this to an administrator.";
        if (m != null && (m.ErrorCode == ManagementStatus.InvalidNamespace || m.ErrorCode == ManagementStatus.InvalidClass)) return "Microsoft Defender isn't on this PC.";
        if (x is UnauthorizedAccessException) return "Windows only shows this to an administrator.";
        var h = x.HResult; if ((uint)h == 0x800106BA) return "Microsoft Defender isn't running.";
        return x.Message;
    }
}
