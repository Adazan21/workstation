// Windows Backup's status, without its app (it can't show without Explorer): are your Desktop, Documents and Pictures backed up
// to OneDrive (OneDrive's "folder backup" moves those folders into OneDrive, so Windows' own idea of where they are says it), is
// File History on and when did it last copy your files, and when did Windows last make a restore point. Making a restore point
// needs an administrator, so it goes through Windows' "allow this app to make changes?" question (WinAdmin.cs).
//   File History: Windows' own File History settings object (FhConfigMgr, the one Control Panel uses), read only.
//   Restore points: Windows' Application event log (System Restore writes "created restore point" there, readable by anyone;
//   the list of restore points itself is for administrators only).
// What only Windows' Settings can do (Windows Backup's "remember my apps and preferences" on your Microsoft account) is said plainly.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Diagnostics.Eventing.Reader;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using Microsoft.Win32;

static class Backup {
    // ---- OneDrive

    public static readonly string[][] FOLDERS = { new[] { "desktop", "Desktop" }, new[] { "documents", "Documents" }, new[] { "pictures", "Pictures" } };

    public static string OneDriveExe() {
        foreach (var f in new[] { Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Microsoft\OneDrive\OneDrive.exe"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft OneDrive\OneDrive.exe"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft OneDrive\OneDrive.exe") })
            if (File.Exists(f)) return f;
        return null;
    }

    public static Dictionary<string, object> OneDrive() {
        var accounts = new List<Dictionary<string, object>>();
        try {
            using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\OneDrive\Accounts")) if (k != null) foreach (var n in k.GetSubKeyNames()) using (var a = k.OpenSubKey(n)) {
                var folder = a == null ? null : a.GetValue("UserFolder") as string; if (string.IsNullOrEmpty(folder)) continue;
                var email = a.GetValue("UserEmail") as string;
                accounts.Add(new Dictionary<string, object> { { "kind", n.StartsWith("Business") ? "work" : "personal" }, { "folder", folder }, { "email", string.IsNullOrEmpty(email) ? null : email } });
            }
        } catch { }
        var exe = OneDriveExe();
        var paths = new Dictionary<string, string> { { "desktop", Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory) }, { "documents", Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments) }, { "pictures", Environment.GetFolderPath(Environment.SpecialFolder.MyPictures) } };
        return Folders(exe != null, Process.GetProcessesByName("OneDrive").Length > 0, accounts, paths);
    }

    /// Which folders are inside OneDrive (pure, so checks can give it any PC).
    public static Dictionary<string, object> Folders(bool installed, bool running, List<Dictionary<string, object>> accounts, Dictionary<string, string> paths) {
        var roots = accounts.Select(a => ((string)a["folder"]).TrimEnd('\\') + "\\").ToList();
        var list = FOLDERS.Select(f => { string p; paths.TryGetValue(f[0], out p); return new Dictionary<string, object> { { "id", f[0] }, { "name", f[1] }, { "path", p }, { "backedUp", p != null && roots.Any(r => (p.TrimEnd('\\') + "\\").StartsWith(r, StringComparison.OrdinalIgnoreCase)) } }; }).ToList();
        return new Dictionary<string, object> {
            { "installed", installed }, { "running", running }, { "signedIn", accounts.Any(a => a["email"] != null) }, { "accounts", accounts },
            { "folders", list }, { "on", list.All(f => (bool)f["backedUp"]) ? "all" : list.Any(f => (bool)f["backedUp"]) ? "some" : "none" },
        };
    }

    // ---- File History (Windows' own settings object; read only)

    [ComImport, Guid("6A5FEA5B-BF8F-4EE5-B8C3-44D8A0D7331C"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFhConfigMgr {
        void LoadConfiguration();
        void CreateDefaultConfiguration(int overwrite);
        void SaveConfiguration();
        void AddRemoveExcludeRule(int add, int category, [MarshalAs(UnmanagedType.BStr)] string item);
        void GetIncludeExcludeRules(int include, int category, out IntPtr iterator);
        void GetLocalPolicy(int type, out ulong value);
        void SetLocalPolicy(int type, ulong value);
        void GetBackupStatus(out int status);
        void SetBackupStatus(int status);
        void GetDefaultTarget(out IFhTarget target);
        void ValidateTarget([MarshalAs(UnmanagedType.BStr)] string url, out int result);
        void ProvisionAndSetNewTarget([MarshalAs(UnmanagedType.BStr)] string url, [MarshalAs(UnmanagedType.BStr)] string name);
        void ChangeDefaultTargetRecommendation(int recommend);
        void QueryProtectionStatus(out uint state, [MarshalAs(UnmanagedType.BStr)] out string until);
    }
    [ComImport, Guid("D87965FD-2BAD-4657-BD3B-9567EB300CED"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFhTarget {
        void GetStringProperty(int type, [MarshalAs(UnmanagedType.BStr)] out string value);
        void GetNumericalProperty(int type, out ulong value);
    }
    static readonly Guid FhConfigMgr = new Guid("ED43BB3C-09E9-498A-9DF6-2177244C6DB4");

    /// state: on, off, not-set-up, policy (switched off by your organisation), unknown. problem: what File History itself says is wrong.
    /// Needs a thread of the right kind (STA).
    public static Dictionary<string, object> FileHistory() {
        var d = new Dictionary<string, object> { { "state", "unknown" }, { "target", null }, { "last", null }, { "problem", null } };
        object o = null;
        try {
            o = Activator.CreateInstance(Type.GetTypeFromCLSID(FhConfigMgr)); var m = (IFhConfigMgr)o;
            try { m.LoadConfiguration(); } catch (COMException x) { d["state"] = "not-set-up"; d["why"] = "0x" + x.ErrorCode.ToString("X8"); return d; }
            int status; m.GetBackupStatus(out status);
            d["state"] = status == 2 ? "on" : status == 1 ? "policy" : "off"; /* 0 off, 1 off by policy, 2 on, 3 being brought back to a new PC */
            if (status == 3) d["state"] = "on";
            try { IFhTarget t; m.GetDefaultTarget(out t); string name, url; t.GetStringProperty(0, out name); t.GetStringProperty(1, out url); d["target"] = new Dictionary<string, object> { { "name", name }, { "path", url } }; Marshal.ReleaseComObject(t); } catch { }
            try { uint st; string until; m.QueryProtectionStatus(out st, out until); d["problem"] = Problem(st); DateTime u; if (!string.IsNullOrEmpty(until) && DateTime.TryParse(until, out u) && u.Year > 2000) d["last"] = u.ToUniversalTime().ToString("o"); d["code"] = (int)st; } catch { }
        } catch (Exception x) { d["why"] = x.Message; if (!Directory.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Microsoft\Windows\FileHistory\Configuration"))) d["state"] = "not-set-up"; }
        finally { if (o != null) try { Marshal.ReleaseComObject(o); } catch { } }
        return d;
    }

    /// File History's own state numbers, in plain words (null: nothing wrong).
    public static string Problem(uint s) {
        switch (s) {
            case 0x0D: return "The backup drive can't hold File History's copies (its file system is too old).";
            case 0x0E: return "File History isn't allowed to write to the backup drive.";
            case 0x0F: return "The backup drive needs checking for errors.";
            case 0x10: case 0x11: return "The backup drive is full.";
            case 0x12: return "This PC's own space for File History is full.";
            case 0x13: return "The backup drive is nearly full.";
            case 0x14: return "The backup drive isn't plugged in, so recent changes aren't copied.";
            case 0x15: return "It's been a long time since the backup drive was connected.";
            case 0x03: return "File History's settings are damaged.";
            default: return null;
        }
    }

    // ---- restore points

    /// The newest restore points Windows wrote down as made (System Restore's event 8194 in the Application log).
    public static List<Dictionary<string, object>> RestorePoints(int max = 5) {
        var list = new List<Dictionary<string, object>>();
        try {
            var q = new EventLogQuery("Application", PathType.LogName, "*[System[(EventID=8194)]]") { ReverseDirection = true };
            using (var r = new EventLogReader(q)) {
                EventRecord e;
                while (list.Count < max && (e = r.ReadEvent()) != null) using (e) {
                    if ((e.ProviderName ?? "").IndexOf("Restore", StringComparison.OrdinalIgnoreCase) < 0 && (e.ProviderName ?? "") != "SR") continue;
                    string name = null; try { var p = e.Properties; if (p.Count >= 2) name = Convert.ToString(p[1].Value); } catch { }
                    if (string.IsNullOrEmpty(name)) try { var m = System.Text.RegularExpressions.Regex.Match(e.FormatDescription() ?? "", @"Description = (.+?)\)\.?\s*$"); if (m.Success) name = m.Groups[1].Value; } catch { }
                    list.Add(new Dictionary<string, object> { { "when", e.TimeCreated.HasValue ? e.TimeCreated.Value.ToUniversalTime().ToString("o") : null }, { "name", Clean(name) } });
                }
            }
        } catch (Exception x) { Core.Log("backup: restore points: " + x.Message); }
        return list;
    }
    static string Clean(string s) { if (s == null) return null; s = s.Trim(); return s.Length == 0 ? null : s; }

    /// Everything the page shows, with the verdict. On a thread of the right kind (STA), for File History's object.
    public static Dictionary<string, object> State() {
        var points = RestorePoints();
        var d = new Dictionary<string, object> { { "onedrive", OneDrive() }, { "fileHistory", FileHistory() }, { "restore", new Dictionary<string, object> { { "last", points.FirstOrDefault() }, { "recent", points } } } };
        d["verdict"] = Verdict(d);
        return d;
    }

    /// The one big line: are your files safe somewhere else? (pure, so checks can give it any PC)
    public static Dictionary<string, object> Verdict(IDictionary<string, object> s) {
        Func<object, string, object> G = (o, k) => { var x = o as IDictionary<string, object>; return x != null && x.ContainsKey(k) ? x[k] : null; };
        var od = G(s, "onedrive"); var fh = G(s, "fileHistory"); var on = G(od, "on") as string; var fhState = G(fh, "state") as string;
        var fix = new List<Dictionary<string, object>>();
        Action<string, string, string, object> add = (level, title, text, action) => fix.Add(new Dictionary<string, object> { { "level", level }, { "title", title }, { "text", text }, { "action", action } });
        bool fhOn = fhState == "on" && G(fh, "problem") == null;
        if (on != "all" && !fhOn) {
            var names = ((System.Collections.IEnumerable)(G(od, "folders") ?? new object[0])).Cast<object>().Where(f => !true.Equals(G(f, "backedUp"))).Select(f => G(f, "name") as string).ToList();
            add("fix", on == "none" ? "Back up your Desktop, Documents and Pictures" : string.Join(", ", names) + (names.Count == 1 ? " isn't" : " aren't") + " backed up",
                !true.Equals(G(od, "installed")) ? "OneDrive isn't installed. File History can copy them to a USB drive instead." : !true.Equals(G(od, "signedIn")) ? "Sign in to OneDrive, then choose Manage backup in its settings." : "In OneDrive's settings, choose Sync and back up, then Manage backup.",
                true.Equals(G(od, "installed")) ? new Dictionary<string, object> { { "do", "backup.open" }, { "what", "onedrive" }, { "label", "Open OneDrive" } } : null);
        }
        if (fhState == "on" && G(fh, "problem") != null) add("fix", "File History needs you", G(fh, "problem") as string, null);
        var last = G(G(s, "restore"), "last");
        if (last == null) add("warn", "No restore point lately", "A restore point lets Windows go back to how it was if an update or a driver goes wrong.", new Dictionary<string, object> { { "do", "backup.restorepoint" }, { "label", "Create one" } });
        var must = fix.Count(f => (string)f["level"] != "warn");
        var title = on == "all" ? "Your files are backed up to OneDrive" : fhOn ? "File History is copying your files" : on == "some" ? "Your files are partly backed up" : "Your files aren't backed up";
        if (fhState == "on" && !fhOn && on != "all") title = "File History needs you";
        return new Dictionary<string, object> { { "ok", must == 0 }, { "level", fix.Count == 0 ? "ok" : (string)fix[0]["level"] }, { "title", title }, { "fix", fix } };
    }

    /// Run by the administrator copy: asks System Restore for a restore point. 0 made (or skipped by Windows: made in the last day), 1 failed.
    public static int RestorePointAsAdmin(string name) {
        name = string.IsNullOrWhiteSpace(name) ? "Made in Workstation" : name.Trim(); if (name.Length > 60) name = name.Substring(0, 60);
        using (var c = new System.Management.ManagementClass(new System.Management.ManagementScope(@"\\.\root\default"), new System.Management.ManagementPath("SystemRestore"), null)) {
            var a = c.GetMethodParameters("CreateRestorePoint"); a["Description"] = name; a["RestorePointType"] = 12u; /* changing settings */ a["EventType"] = 100u; /* a change begins */
            var r = c.InvokeMethod("CreateRestorePoint", a, null); var code = Convert.ToUInt32(r["ReturnValue"]);
            if (code != 0) Core.Log("restore point: System Restore said " + code);
            return code == 0 ? 0 : code == 1058 ? 4 : 1; /* 1058: system protection is off for the Windows drive */
        }
    }
}
