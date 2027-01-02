// WorkstationNotes.exe: a small helper that reads apps' notifications with Windows' listener, as a program with a package identity.
// The identity comes from a sparse package (installer\notes: "packaging with external location") whose only program is this file,
// and from the line in this program's own manifest (notes.manifest) that names that package. With it Windows asks about, and
// remembers, notification access for "Workstation notifications" by name, so notifications can be read even where Windows refuses
// plain programs. It never uses the listener's change event: with a package that crashes Windows' notification service
// (NotifyListen.cs says more), so it looks once a second, as the core does.
// The shell core (src/shell/Notify.cs) starts it and reads what it prints; nothing else uses it. Without the package registered it
// runs as an ordinary program, says so (identity: false) and the core reads notifications itself instead.
//   --serve    one JSON per line: {t:"hello", identity, access}, {t:"ready", ok}, {t:"added", note}, {t:"removed", id},
//              {t:"log", text}; reads {do:"remove", id} and {do:"quit"}; ends when its input closes (the core went away)
//   --status   {identity, package, access} once, for checks and the installer
//   --ask      asks Windows for notification access (Windows shows its own question) and prints what it says
//   --step access|list   one of Windows' listener calls on its own, and what it said (for checks)
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using Windows.UI.Notifications.Management;

static class NotesHelper {
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern int GetCurrentPackageFullName(ref uint length, StringBuilder name);
    static readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 16 << 20 };
    static readonly object gate = new object(); static StreamWriter o;

    /// The package this program runs as, or null (APPMODEL_ERROR_NO_PACKAGE: an ordinary program).
    static string Package() { uint n = 0; if (GetCurrentPackageFullName(ref n, null) == 15700) return null; var s = new StringBuilder((int)n + 1); n = (uint)s.Capacity; return GetCurrentPackageFullName(ref n, s) == 0 ? s.ToString() : null; }

    static void Send(object m) { lock (gate) { try { o.WriteLine(json.Serialize(m)); o.Flush(); } catch { } } }

    static int Main(string[] a) {
        o = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
        var pkg = Package(); var mode = a.Length > 0 ? a[0] : "--status";
        if (mode == "--ask") {
            string s; try { s = UserNotificationListener.Current.RequestAccessAsync().AsTask().Result.ToString(); } catch (Exception x) { s = "error: " + x.Message; }
            Send(new { access = s, identity = pkg != null }); return 0;
        }
        if (mode == "--status") {
            Send(new { identity = pkg != null, package = pkg, access = ListenerSource.Access() }); return 0;
        }
        if (mode == "--step" && a.Length > 1) { /* one call on its own, for checks that find which of Windows' calls misbehaves */
            string said; try {
                var who = UserNotificationListener.Current;
                if (a[1] == "access") said = who.GetAccessStatus().ToString();
                else if (a[1] == "list") said = who.GetNotificationsAsync(Windows.UI.Notifications.NotificationKinds.Toast).AsTask().Result.Count + " listed";
                else said = "unknown step";
            } catch (Exception x) { said = "error: " + (x.InnerException ?? x).Message.Trim(); }
            Send(new { step = a[1], identity = pkg != null, result = said }); return 0;
        }
        if (mode != "--serve") { Send(new { error = "unknown " + mode }); return 1; }
        NoteLog.To = t => Send(new { t = "log", text = t });
        var access = ListenerSource.Access(); Send(new { t = "hello", identity = pkg != null, package = pkg, access });
        var l = new ListenerSource(); bool ok = false;
        if (access == "Allowed") try { ok = l.Start(n => Send(new { t = "added", note = n }), id => Send(new { t = "removed", id })); } catch (Exception x) { NoteLog.Say("could not start: " + x.Message); }
        Send(new { t = "ready", ok });
        var r = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)); string line;
        while ((line = r.ReadLine()) != null) {
            System.Collections.Generic.Dictionary<string, object> q; try { q = json.Deserialize<System.Collections.Generic.Dictionary<string, object>>(line); } catch { continue; }
            var what = q != null && q.ContainsKey("do") ? Convert.ToString(q["do"]) : "";
            if (what == "remove" && q.ContainsKey("id")) l.Remove(Convert.ToInt64(q["id"]));
            else if (what == "quit") break;
        }
        l.Stop(); return 0;
    }
}
