// Changes only an administrator may make (pausing Windows Update, installing updates, setting the time and time zone automatically, a startup app
// for the whole PC, camera/microphone/location for the whole PC; and for SysApps.cs: a Defender scan or definitions update when Windows
// says only an administrator may, the firewall, real-time protection, removing threats, a restore point). The shell
// runs as you, without administrator rights, so for these it starts a second copy of itself "as administrator": Windows shows
// its own "Do you want to allow this app to make changes?" question first, and nothing happens unless you say yes.
// What that copy may do is a short fixed list, given in its command line (where Windows' question shows it), never read from a
// file anyone could swap: WorkstationShell.exe --admin <job as base64 JSON>.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

static class WinAdmin {
    /// Starts the administrator copy for one job. Answers its exit code (0 done) once it ends, or throws in plain words.
    public static Task<int> Start(Dictionary<string, object> job) {
        var b64 = Convert.ToBase64String(Encoding.UTF8.GetBytes(Core.Json.Serialize(job)));
        return Task.Run(() => {
            Process p;
            try { p = Process.Start(new ProcessStartInfo(Core.Exe, "--admin " + b64) { UseShellExecute = true, Verb = "runas", WindowStyle = ProcessWindowStyle.Hidden }); }
            catch (System.ComponentModel.Win32Exception x) when (x.NativeErrorCode == 1223) { throw new InvalidOperationException("You said no to Windows' question, so nothing was changed."); }
            if (p == null) throw new InvalidOperationException("Windows did not start it.");
            using (p) { p.WaitForExit(); return p.ExitCode; }
        });
    }

    /// The administrator copy: does one job from the fixed list and quits. 0 done, 1 failed, 2 not on the list.
    public static int Run(string b64) {
        Dictionary<string, object> job;
        try { job = Core.Json.Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(Convert.FromBase64String(b64))); } catch { return 2; }
        var what = Q.S(job, "job");
        try {
            switch (what) {
                case "pause": WinUpdate.PauseAsAdmin(Q.S(job, "until")); return 0;
                case "updates": return WinUpdate.InstallAsAdmin(job);
                case "timeauto": WinMore.TimeAutoAsAdmin(Q.B(job, "on")); return 0;
                case "startup": WinApps.StartupAsAdmin(Q.S(job, "key"), Q.S(job, "name"), Q.B(job, "on")); return 0;
                case "zoneauto": WinMore.ZoneAutoAsAdmin(Q.B(job, "on")); return 0;
                case "privacy": WinMore.DeviceConsentAsAdmin(Q.S(job, "kind"), Q.B(job, "on")); return 0;
                case "defscan": return Security.ScanAsAdmin(Q.S(job, "kind")); /* 0 nothing found, 3 threats found */
                case "defupdate": return Security.UpdateAsAdmin();
                case "firewall": Security.FirewallAsAdmin(Q.S(job, "profile"), Q.B(job, "on")); return 0;
                case "defrealtime": Security.RealtimeAsAdmin(true); return 0; /* only ever turned on from here */
                case "defremove": Security.RemoveThreatsAsAdmin(); return 0;
                case "restorepoint": return Backup.RestorePointAsAdmin(Q.S(job, "name")); /* 4: system protection is off */
            }
        } catch (Exception x) { Core.Log("admin " + what + ": " + x); return 1; }
        return 2;
    }
}
