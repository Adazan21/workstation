// The two editions of one product, and the switch between them (Settings, System: editions.js).
//   Alongside       Explorer is the Windows desktop and Workstation sits on top of it (today's).
//   Whole desktop   WorkstationShell.exe starts at sign-in instead of Explorer and starts Workstation.exe --shell (src/shell/Core.cs).
// The switch is the shell setting for this Windows account only (HKCU ...\Winlogon\Shell), and it takes effect when you next sign in.
// Every change goes through the shell core itself (--install / --remove / --status), so there is one place that writes the setting and
// it never points at a file that isn't there. With Test set (the checks' stand-in, tests/shell/EditionsPoke.cs) the core is asked with
// --test, so only its test key changes (HKCU\Software\WorkstationShellTest\Winlogon), and signing out is only written down.
//   to the page:  {t:'edition', whole, set, can, version, error?, did?}
//                 whole: this sign-in is the whole desktop; set: the next sign-in will be; can: the shell core is here to switch to
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;

static class Editions {
    [DllImport("user32")] static extern bool ExitWindowsEx(uint how, uint reason);
    public static bool Test = false; /* the checks' stand-in sets it */
    static readonly JavaScriptSerializer json = new JavaScriptSerializer();
    static string Root { get { return AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\'); } }
    public static string Core { get { return Path.Combine(Root, "WorkstationShell.exe"); } }

    /// Asks the core how things stand. whole: whether this copy was started as the whole desktop (Workstation.exe --shell).
    public static Dictionary<string, object> State(bool whole, string error = null, string did = null) {
        var o = new Dictionary<string, object> { { "t", "edition" }, { "whole", whole }, { "set", false }, { "can", File.Exists(Core) } };
        var st = Ask("--status");
        if (st != null) { object v; o["set"] = st.TryGetValue("ours", out v) && v is bool && (bool)v; if (st.TryGetValue("version", out v)) o["version"] = v; }
        else if (File.Exists(Core)) o["can"] = false; /* there, but it doesn't answer: never switch to it */
        if (error != null) o["error"] = error; if (did != null) o["did"] = did; if (Test) o["test"] = true;
        return o;
    }

    /// Makes the next sign-in the whole desktop (true) or the normal Windows desktop (false), and says how it stands after.
    public static Dictionary<string, object> Switch(bool toWhole, bool whole) {
        if (!File.Exists(Core)) return State(whole, toWhole ? "The desktop's shell (WorkstationShell.exe) is missing, so this copy of Workstation can't replace the Windows desktop. Install Workstation again to get it." : null, toWhole ? null : "alongside");
        var r = Ask(toWhole ? "--install" : "--remove"); var now = State(whole);
        object e; if (r != null && r.TryGetValue("error", out e) && e != null) { now["error"] = "That did not work: " + e + "."; return now; }
        if (r == null || (bool)now["set"] != toWhole) { now["error"] = toWhole ? "The Windows desktop could not be replaced. Nothing was changed." : "The normal Windows desktop could not be set back. Ctrl+Shift+Win+E still brings it back for a sign-in."; return now; }
        now["did"] = toWhole ? "whole" : "alongside"; return now;
    }

    /// Signing out is how a switch takes effect. Apps are asked to save first, as when you sign out from Start.
    public static bool SignOut() {
        if (Test) { Console.Out.WriteLine("would sign out"); Console.Out.Flush(); return true; }
        return ExitWindowsEx(0 /* EWX_LOGOFF */, 0x80000000 | 0x00040000 | 0x4 /* planned, by an app, a change of set-up */);
    }

    /// Runs the core with one of its read-or-switch words and reads the JSON it prints; null when it didn't answer.
    static Dictionary<string, object> Ask(string what) {
        if (!File.Exists(Core)) return null;
        try {
            using (var p = Process.Start(new ProcessStartInfo(Core, what + (Test ? " --test" : "")) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, WorkingDirectory = Root })) {
                var t = p.StandardOutput.ReadToEndAsync(); if (!p.WaitForExit(20000)) { try { p.Kill(); } catch { } return null; }
                return json.Deserialize<Dictionary<string, object>>(t.Result);
            }
        } catch { return null; }
    }
}
