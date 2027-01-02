// Windows Settings' Windows Update page, without Settings: whether the PC is up to date, when it last looked, looking now, the
// updates waiting (with their size and whether they are optional), downloading and installing them, whether a restart is needed
// (the power menu's "Update and restart" does it, Power.cs), and pausing updates for up to five weeks.
//
// It uses Windows Update's own documented programming interface (the Windows Update Agent: Microsoft.Update.Session), which
// works with no Explorer and no Settings. Looking for updates works as you; installing them and pausing need an administrator,
// so they go through Windows' "allow this app to make changes?" question (WinAdmin.cs). The administrator copy writes how it is
// getting on to data\shell\update-progress.json, one line per step, and this part passes each step on as an event.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;

static class WinUpdate {
    const string UX = @"SOFTWARE\Microsoft\WindowsUpdate\UX\Settings";
    public static string Progress { get { return Path.Combine(Core.Dir, "update-progress.json"); } }
    static string Found { get { return Path.Combine(Core.Dir, "updates.json"); } }
    static readonly object gate = new object();
    public static volatile string Doing; /* checking | installing | null */

    /// Everything the page shows, read now (a moment: Windows Update is asked when it last looked, and its history).
    public static Dictionary<string, object> State() {
        var d = new Dictionary<string, object>();
        DateTime? lastCheck = null, lastInstall = null;
        try { dynamic au = Activator.CreateInstance(Type.GetTypeFromProgID("Microsoft.Update.AutoUpdate")); lastCheck = When(au.Results.LastSearchSuccessDate); lastInstall = When(au.Results.LastInstallationSuccessDate); } catch { }
        var power = PowerMenu.Updates();
        var found = ReadFound();
        d["lastCheck"] = Iso(lastCheck ?? found.at); d["lastInstall"] = Iso(lastInstall);
        d["restart"] = power.pending; d["doing"] = Doing;
        d["paused"] = Paused(); d["updates"] = found.updates; d["checkedHere"] = Iso(found.at);
        d["history"] = History(12);
        d["status"] = Doing == "checking" ? "checking" : Doing == "installing" ? "installing" : power.pending ? "restart" : d["paused"] != null ? "paused" : found.updates.Any(u => !Q.B(u, "optional")) ? "available" : "up-to-date";
        return d;
    }

    class FoundList { public DateTime? at; public List<Dictionary<string, object>> updates = new List<Dictionary<string, object>>(); }
    static FoundList ReadFound() { try { lock (gate) return Core.Json.Deserialize<FoundList>(File.ReadAllText(Found)) ?? new FoundList(); } catch { return new FoundList(); } }

    /// Until when updates are paused (Settings' own values), or null.
    public static Dictionary<string, object> Paused() {
        try {
            using (var b = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)) using (var k = b.OpenSubKey(UX)) {
                var s = k == null ? null : k.GetValue("PauseUpdatesExpiryTime") as string; DateTime t;
                if (s != null && DateTime.TryParse(s, null, System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out t) && t > DateTime.UtcNow) return new Dictionary<string, object> { { "until", t.ToString("o") } };
            }
        } catch { }
        return null;
    }

    /// The last updates Windows installed (or failed to), newest first.
    static List<Dictionary<string, object>> History(int n) {
        var list = new List<Dictionary<string, object>>();
        try {
            dynamic s = Activator.CreateInstance(Type.GetTypeFromProgID("Microsoft.Update.Session")); dynamic se = s.CreateUpdateSearcher();
            int total = se.GetTotalHistoryCount(); if (total == 0) return list;
            dynamic h = se.QueryHistory(0, Math.Min(total, n * 2));
            foreach (dynamic e in h) {
                string title = e.Title; if (string.IsNullOrEmpty(title) || (int)e.Operation != 1 /* installation */) continue;
                int rc = e.ResultCode; /* 2 succeeded, 3 succeeded with errors, 4 failed, 5 aborted */
                var date = Iso(When(e.Date)); if (list.Any(x => (string)x["title"] == title && (string)x["date"] == date)) continue; /* Store apps are often listed twice */
                list.Add(new Dictionary<string, object> { { "title", title }, { "date", date }, { "ok", rc == 2 || rc == 3 }, { "result", rc == 2 ? "installed" : rc == 3 ? "installed, with problems" : rc == 4 ? "failed" : rc == 5 ? "stopped" : "unknown" } });
                if (list.Count >= n) break;
            }
        } catch (Exception x) { Core.Log("update history: " + x.Message); }
        return list;
    }

    /// Looks for updates now (a minute or more). Saves what it found for the page and answers it.
    public static List<Dictionary<string, object>> Check() {
        var t = new TaskCompletionSource<List<Dictionary<string, object>>>();
        var th = new Thread(() => {
            try {
                dynamic s = Activator.CreateInstance(Type.GetTypeFromProgID("Microsoft.Update.Session")); s.ClientApplicationID = "Workstation";
                dynamic se = s.CreateUpdateSearcher(); dynamic r = se.Search("IsInstalled=0 and IsHidden=0");
                var list = new List<Dictionary<string, object>>();
                foreach (dynamic u in r.Updates) list.Add(Public(u));
                lock (gate) { Directory.CreateDirectory(Core.Dir); File.WriteAllText(Found, Core.Json.Serialize(new FoundList { at = DateTime.UtcNow, updates = list })); }
                t.SetResult(list);
            } catch (Exception x) { t.SetException(new InvalidOperationException(Plain(x))); }
        }) { IsBackground = true, Name = "update check" };
        th.SetApartmentState(ApartmentState.STA); th.Start();
        return t.Task.Result;
    }

    static Dictionary<string, object> Public(dynamic u) {
        long size = 0; try { size = (long)(decimal)u.MaxDownloadSize; } catch { }
        var kbs = new List<string>(); try { foreach (string k in u.KBArticleIDs) kbs.Add("KB" + k); } catch { }
        var kinds = new List<string>(); try { foreach (dynamic c in u.Categories) kinds.Add((string)c.Name); } catch { }
        bool optional = false; try { optional = (bool)u.BrowseOnly; } catch { }
        int reboot = 0; try { reboot = (int)u.InstallationBehavior.RebootBehavior; } catch { }
        return new Dictionary<string, object> {
            { "id", (string)u.Identity.UpdateID }, { "title", (string)u.Title }, { "size", size }, { "kb", kbs }, { "kinds", kinds },
            { "optional", optional }, { "downloaded", (bool)u.IsDownloaded }, { "restart", reboot != 0 }, { "driver", (int)u.Type == 2 },
        };
    }

    static string Plain(Exception x) {
        var h = x is System.Runtime.InteropServices.COMException ? ((System.Runtime.InteropServices.COMException)x).ErrorCode : x.HResult;
        if (h == unchecked((int)0x8024402C) || h == unchecked((int)0x80072EE7) || h == unchecked((int)0x8024401C)) return "Windows Update couldn't reach Microsoft: check the internet connection.";
        if (h == unchecked((int)0x8024001E)) return "Windows Update was stopped part-way (the PC may be shutting down).";
        if (h == unchecked((int)0x80240044)) return "Only an administrator can do that.";
        if (h == unchecked((int)0x8024A000)) return "Windows Update is busy installing something else. Try again in a few minutes.";
        return "Windows Update said: " + x.Message.Trim() + " (0x" + h.ToString("X8") + ")";
    }

    // ---- the administrator copy (WinAdmin.cs)

    /// Pauses updates until a time (ISO, UTC), or resumes them (empty), with the values Settings writes.
    public static void PauseAsAdmin(string until) {
        using (var b = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)) using (var k = b.CreateSubKey(UX)) {
            var names = new[] { "PauseUpdatesStartTime", "PauseUpdatesExpiryTime", "PauseFeatureUpdatesStartTime", "PauseFeatureUpdatesEndTime", "PauseQualityUpdatesStartTime", "PauseQualityUpdatesEndTime" };
            if (string.IsNullOrEmpty(until)) { foreach (var n in names) k.DeleteValue(n, false); return; }
            DateTime t; if (!DateTime.TryParse(until, null, System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out t)) throw new ArgumentException("until");
            if (t > DateTime.UtcNow.AddDays(35.5)) t = DateTime.UtcNow.AddDays(35); /* Settings' own limit: five weeks */
            string now = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ"), end = t.ToString("yyyy-MM-ddTHH:mm:ssZ");
            k.SetValue("PauseUpdatesStartTime", now); k.SetValue("PauseFeatureUpdatesStartTime", now); k.SetValue("PauseQualityUpdatesStartTime", now);
            k.SetValue("PauseUpdatesExpiryTime", end); k.SetValue("PauseFeatureUpdatesEndTime", end); k.SetValue("PauseQualityUpdatesEndTime", end);
        }
    }

    /// Downloads and installs the updates asked for (ids; none means every one that isn't optional), one at a time, writing each step.
    public static int InstallAsAdmin(Dictionary<string, object> job) {
        var want = new HashSet<string>(((job.ContainsKey("ids") ? job["ids"] as System.Collections.IEnumerable : null) ?? new object[0]).Cast<object>().Select(Convert.ToString));
        Action<object> step = o => { try { File.AppendAllText(Progress, Core.Json.Serialize(o) + "\n"); } catch { } };
        try {
            dynamic s = Activator.CreateInstance(Type.GetTypeFromProgID("Microsoft.Update.Session")); s.ClientApplicationID = "Workstation";
            step(new { step = "looking" });
            dynamic r = s.CreateUpdateSearcher().Search("IsInstalled=0 and IsHidden=0");
            var pick = new List<dynamic>();
            foreach (dynamic u in r.Updates) { string id = u.Identity.UpdateID; if (want.Count > 0 ? want.Contains(id) : !(bool)u.BrowseOnly) pick.Add(u); }
            if (pick.Count == 0) { step(new { step = "done", installed = 0, failed = 0, restart = false }); return 0; }
            int i = 0, ok = 0, bad = 0; bool restart = false;
            foreach (var u in pick) {
                i++; string title = u.Title;
                try {
                    if (!(bool)u.EulaAccepted) u.AcceptEula();
                    dynamic one = Activator.CreateInstance(Type.GetTypeFromProgID("Microsoft.Update.UpdateColl")); one.Add(u);
                    if (!(bool)u.IsDownloaded) { step(new { step = "download", i, n = pick.Count, title }); dynamic d = s.CreateUpdateDownloader(); d.Updates = one; d.Download(); }
                    step(new { step = "install", i, n = pick.Count, title });
                    dynamic ins = s.CreateUpdateInstaller(); ins.Updates = one; dynamic res = ins.Install();
                    int rc = res.ResultCode; if (rc == 2 || rc == 3) ok++; else bad++;
                    if ((bool)res.RebootRequired) restart = true;
                    step(new { step = "installed", i, n = pick.Count, title, ok = rc == 2 || rc == 3 });
                } catch (Exception x) { bad++; step(new { step = "installed", i, n = pick.Count, title, ok = false, error = Plain(x) }); }
            }
            step(new { step = "done", installed = ok, failed = bad, restart });
            return bad == 0 ? 0 : 1;
        } catch (Exception x) { step(new { step = "done", installed = 0, failed = 0, restart = false, error = Plain(x) }); return 1; }
    }

    static DateTime? When(object o) { try { if (o == null || o is DBNull) return null; var t = Convert.ToDateTime(o); return t.Year < 2000 ? (DateTime?)null : DateTime.SpecifyKind(t, DateTimeKind.Utc); /* Windows Update gives its times in UTC already */ } catch { return null; } }
    static string Iso(DateTime? t) { return t.HasValue ? DateTime.SpecifyKind(t.Value, DateTimeKind.Utc).ToString("o") : null; }
}
