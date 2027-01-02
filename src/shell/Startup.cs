// Startup apps. Explorer runs these at sign-in; in the whole-desktop edition nobody else will, so the shell core does,
// once per sign-in, skipping whatever is switched off in Task Manager. "List" only reads; "Run" starts them.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using Microsoft.Win32;

class StartItem {
    public string name, command, file, where, kind; public bool on, once, ours;
    public string exe, args;
}

static class Startup {
    const string RUN = @"Software\Microsoft\Windows\CurrentVersion\Run", ONCE = @"Software\Microsoft\Windows\CurrentVersion\RunOnce";
    const string APPROVED = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\";

    /// Everything Windows would start at sign-in, in Explorer's order: the PC's Run keys, yours, then both Startup folders.
    public static List<StartItem> List() {
        var all = new List<StartItem>();
        Keys(all, RegistryHive.LocalMachine, RegistryView.Registry64, ONCE, "pc", "RunOnce", true, "Run");
        Keys(all, RegistryHive.LocalMachine, RegistryView.Registry32, ONCE, "pc (32-bit)", "RunOnce", true, "Run32");
        Keys(all, RegistryHive.CurrentUser, RegistryView.Default, ONCE, "you", "RunOnce", true, "Run");
        Keys(all, RegistryHive.LocalMachine, RegistryView.Registry64, RUN, "pc", "Run", false, "Run");
        Keys(all, RegistryHive.LocalMachine, RegistryView.Registry32, RUN, "pc (32-bit)", "Run", false, "Run32");
        Keys(all, RegistryHive.CurrentUser, RegistryView.Default, RUN, "you", "Run", false, "Run");
        Folder(all, Environment.GetFolderPath(Environment.SpecialFolder.CommonStartup), "everyone", RegistryHive.LocalMachine);
        Folder(all, Environment.GetFolderPath(Environment.SpecialFolder.Startup), "you", RegistryHive.CurrentUser);
        return all;
    }

    static void Keys(List<StartItem> all, RegistryHive hive, RegistryView view, string path, string where, string kind, bool once, string approvedKey) {
        try {
            using (var b = RegistryKey.OpenBaseKey(hive, view)) using (var k = b.OpenSubKey(path)) {
                if (k == null) return;
                if (hive == RegistryHive.LocalMachine && view == RegistryView.Registry32 && Environment.Is64BitOperatingSystem == false) return; /* a 32-bit Windows has no second view */
                foreach (var n in k.GetValueNames()) {
                    try { /* each entry on its own: one odd entry must never hide the others */
                        if (n == "") continue; var raw = k.GetValue(n) as string; if (string.IsNullOrWhiteSpace(raw)) continue;
                        var cmd = Environment.ExpandEnvironmentVariables(raw.Trim()); string exe, args; Split(cmd, out exe, out args);
                        all.Add(new StartItem { name = n, command = cmd, where = where, kind = kind, once = once, exe = exe, args = args, on = once || Approved(approvedKey, "Run", n, hive), ours = Ours(exe) });
                    } catch (Exception x) { Core.Log("startup entry " + where + " " + kind + " \"" + n + "\": " + x.Message); }
                }
            }
        } catch (Exception x) { Core.Log("startup keys " + where + " " + kind + ": " + x.Message); }
    }

    static void Folder(List<StartItem> all, string dir, string where, RegistryHive hive) {
        try {
            if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return;
            foreach (var f in Directory.GetFiles(dir).OrderBy(f => f, StringComparer.OrdinalIgnoreCase)) {
                var n = Path.GetFileName(f); if (n.Equals("desktop.ini", StringComparison.OrdinalIgnoreCase) || (File.GetAttributes(f) & FileAttributes.Hidden) != 0) continue;
                var target = n.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase) ? LinkTarget(f) : f;
                all.Add(new StartItem { name = n, file = f, command = f, where = where, kind = "Startup folder", exe = target, args = "", on = Approved("StartupFolder", null, n, hive), ours = Ours(target) || n.Equals("Workstation.lnk", StringComparison.OrdinalIgnoreCase) });
            }
        } catch (Exception x) { Core.Log("startup folder " + where + ": " + x.Message); }
    }

    /// Task Manager's on/off switch. The first byte of the value is even when the entry is on, odd when it was switched off.
    /// Either your copy or the PC's copy can switch an entry off.
    static bool Approved(string key, string unused, string name, RegistryHive hive) {
        foreach (var h in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine }) {
            try {
                using (var b = RegistryKey.OpenBaseKey(h, RegistryView.Registry64)) using (var k = b.OpenSubKey(APPROVED + key)) {
                    var v = k == null ? null : k.GetValue(name) as byte[]; if (v != null && v.Length > 0 && (v[0] & 1) == 1) return false;
                }
            } catch { }
        }
        return true;
    }

    /// Splits "C:\Program Files\App\app.exe" --quiet into the program and its arguments, the way Windows reads an unquoted
    /// path with spaces: the shortest prefix that is a real file wins.
    public static void Split(string cmd, out string exe, out string args) {
        cmd = cmd.Trim(); exe = cmd; args = "";
        if (cmd.StartsWith("\"")) { var e = cmd.IndexOf('"', 1); if (e > 0) { exe = cmd.Substring(1, e - 1); args = cmd.Substring(e + 1).Trim(); } return; }
        for (int i = 0; i <= cmd.Length; i++) {
            if (i < cmd.Length && cmd[i] != ' ') continue;
            var head = cmd.Substring(0, i);
            var found = Program(head) ? head : Program(head + ".exe") ? head + ".exe" : null; /* only real programs: a stray file named "C:\Users\name" must never run */
            if (found != null) { exe = found; args = i < cmd.Length ? cmd.Substring(i + 1).Trim() : ""; return; }
        }
        var x = cmd.IndexOf(".exe", StringComparison.OrdinalIgnoreCase); /* the file is gone: Windows would fail too, so just name it sensibly */
        if (x > 0 && (x + 4 == cmd.Length || cmd[x + 4] == ' ')) { exe = cmd.Substring(0, x + 4); args = cmd.Substring(x + 4).Trim(); return; }
        var sp = cmd.IndexOf(' '); if (sp > 0) { exe = cmd.Substring(0, sp); args = cmd.Substring(sp + 1).Trim(); }
    }

    static bool Program(string f) {
        try { var e = Path.GetExtension(f).ToLowerInvariant(); return (e == ".exe" || e == ".com" || e == ".bat" || e == ".cmd") && File.Exists(f); }
        catch (ArgumentException) { return false; } /* characters no file name may have (a ">" in "echo hi> file"): not a program */
    }

    static bool Ours(string exe) {
        if (string.IsNullOrEmpty(exe)) return false; string n; try { n = Path.GetFileName(exe); } catch (ArgumentException) { return false; }
        return n.Equals("Workstation.exe", StringComparison.OrdinalIgnoreCase) || n.Equals("WorkstationShell.exe", StringComparison.OrdinalIgnoreCase);
    }

    static string LinkTarget(string lnk) {
        try { dynamic sh = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")); dynamic l = sh.CreateShortcut(lnk); return (string)l.TargetPath; } catch { return ""; }
    }

    /// Starts every switched-on entry, a moment apart so sign-in stays smooth. RunOnce entries are removed first, as Windows does,
    /// so a broken one can't run again on every sign-in; "!" entries are removed after they start. Our own entries are skipped:
    /// the shell core already starts the desktop.
    public static void Run(Action<StartItem, string> told) {
        foreach (var it in List()) {
            if (!it.on || it.ours) continue;
            string error = null;
            try {
                if (it.once && !it.name.StartsWith("!") && !Forget(it)) { told(it, "skipped: Windows would not let us remove it, so it would run at every sign-in"); continue; }
                if (it.file != null) Process.Start(new ProcessStartInfo(it.file) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(it.file) });
                else Process.Start(new ProcessStartInfo(it.exe, it.args) { UseShellExecute = true, WorkingDirectory = SafeDir(it.exe) });
                if (it.once && it.name.StartsWith("!")) Forget(it);
            } catch (Exception x) { error = x.Message; }
            told(it, error); System.Threading.Thread.Sleep(150);
        }
    }

    static string SafeDir(string exe) { try { var d = Path.GetDirectoryName(exe); return Directory.Exists(d) ? d : Environment.GetFolderPath(Environment.SpecialFolder.UserProfile); } catch { return Environment.GetFolderPath(Environment.SpecialFolder.UserProfile); } }

    static bool Forget(StartItem it) {
        var hive = it.where == "you" ? RegistryHive.CurrentUser : RegistryHive.LocalMachine; var view = it.where == "pc (32-bit)" ? RegistryView.Registry32 : it.where == "you" ? RegistryView.Default : RegistryView.Registry64;
        try { using (var b = RegistryKey.OpenBaseKey(hive, view)) using (var k = b.OpenSubKey(ONCE, true)) { if (k != null) k.DeleteValue(it.name, false); } return true; }
        catch (Exception x) { Core.Log("RunOnce " + it.name + " could not be removed: " + x.Message); return false; }
    }
}
