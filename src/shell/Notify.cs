// Notifications from apps, shown as Workstation's own. Windows' pop-ups and its notification list are drawn by Explorer (its shell
// experience host), so with no Explorer apps still send them and Windows still keeps them, but nothing shows them. This part reads
// them and tells the screen, which shows its own pop-up in front of apps (on the bar's window) and the list in the clock key's
// calendar (Win+N, app/looks/shared/notes.js).
//
// Where they come from (the first that works, checked at start and on notes.reconnect):
//   listener   Windows' notification listener in this program: on Windows 11 it reads every app's notifications with no package
//              at all, looking again once a second (its change event is never used: NotifyListen.cs says why).
//   helper     WorkstationNotes.exe (src/notes/Notes.cs) registered with a package identity (a sparse package: installer\notes),
//              for a PC where Windows won't let a plain program read them: Windows asks about the helper by name instead.
//              Only used when Windows says it is registered and allowed (notes.reconnect {prefer: "helper"} tries it first).
//   database   Windows' own notification database read directly (read-only), if the listener says no: Dismiss then only hides one
//              here, as Windows' copy can't be changed from outside.
// Whatever the listener gives is filled in from the notification's own text (NotifyToast.cs): pictures, buttons, what a click sends.
// Clicking one (or a button) starts the app the way Windows' own pop-up would (NotifyOpen.cs), then it goes from the list, as there.
//
// Quiet hours are Workstation's own: while on, nothing pops up (alarms, incoming calls and urgent ones still do); everything still
// goes in the list and the clock key still counts it. Windows' own "Do not disturb" only ever silenced Explorer's pop-ups, which
// aren't there. The screen also keeps pop-ups away while a game fills the screen.
//
// Requests (pipe, {do: ...}); every change is also told as notes.changed {state} or as the events below:
//   notes.list                 -> {notes (newest first), quiet {on, until}, unread, source, access, windowsOff, test, why}
//   notes.dismiss {note}       takes it away (in Windows too)        notes.clear {app?} every one, or one app's (its aumid)
//   notes.open {note, button?, inputs? {id: text}}   starts the app as the click would; then it goes from the list
//   notes.quiet {on, minutes?} quiet hours on (for that long, or until switched off) or off
//   notes.seen                 the list was looked at: nothing is new any more (the clock key's count goes)
//   notes.access               asks Windows to let Workstation read notifications (Windows asks you; never in test mode)
//   notes.reconnect {prefer?}  finds where to read them again (after the installer registered the helper, say); prefer "helper"
//                              tries the helper before the listener
// Events: note.added {note, pop, unread}   note.removed {note (its id), why: dismissed|cleared|opened|gone|snoozed, unread}
//         notes.changed {state}
// Test mode (checks; nothing on this PC is read or changed unless asked, and nothing is ever taken from Windows' list):
//   notes.test.add {note: {id?, aumid, app, icon, title, lines, xml, time, old}}   a stand-in notification arrives
//   notes.test.remove {note}   the stand-in app took it back       notes.test.parse {xml, pfn?}   what a notification's text says
//   notes.test.db {put: [{id, aumid, xml, time, silent}], drop: [ids]}   writes the stand-in database (a temp file)
//   notes.test.source {kind: standin|database|listener}   database reads the stand-in file; listener is Windows' real one, read-only
//   notes.test.now {ms}        pretends it is now that time (quiet hours ending, snoozes coming back)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;

class NotesData { public bool quiet; public long until, seenUpTo; public List<long> hidden = new List<long>(); public List<Snoozed> snoozed = new List<Snoozed>(); }
class Snoozed { public long until; public Note note; }

class NotesPart : IShellPart {
    public string Name { get { return "notes"; } }
    ShellContext ctx; NotesData d = new NotesData(); INoteSource src; string kind = "none", access = "", why; long shift;
    readonly List<Note> notes = new List<Note>(); System.Windows.Forms.Timer tick; int picks;
    const int MAX = 200;
    static readonly string[] URGENT = { "alarm", "incomingCall", "urgent" };

    long Now { get { return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + shift; } }
    string Dir_ { get {
        if (!ctx.Test) return Core.Data;
        var dir = Environment.GetEnvironmentVariable("WS_NOTES_DIR"); return string.IsNullOrEmpty(dir) ? Path.Combine(Path.GetTempPath(), "ws-notes-test" + Core.TestId) : dir;
    } }
    string File_ { get { return Path.Combine(Dir_, "notes.json"); } }
    /// Windows' notification database, or the stand-in one in test mode.
    string Db { get { return ctx.Test ? Path.Combine(Dir_, "wpndatabase.db") : WpnDb.Real; } }

    public void Start(ShellContext c) {
        ctx = c; NoteLog.To = Core.Log; Load();
        tick = new System.Windows.Forms.Timer { Interval = 1000 }; tick.Tick += (s, e) => Upkeep(); tick.Start();
        if (ctx.Test) Use(new StandIn());
        else new Thread(Pick) { IsBackground = true, Name = "notes: pick" }.Start();
    }
    public void Stop() { if (tick != null) tick.Stop(); var s = src; src = null; if (s != null) try { s.Stop(); } catch { } }

    // ---- where they come from
    void Pick() { Pick(false); }
    void Pick(bool helperFirst) {
        picks++; why = null;
        access = ListenerSource.Access();
        if (!helperFirst && access == "Allowed" && Use(new ListenerSource())) return;
        var h = new HelperSource(); h.Lost = () => ctx.Post(() => { if (src != h || picks > 20) return; Core.Log("notes: looking for another way to read them"); Switch(null); new Thread(Pick) { IsBackground = true }.Start(); }); /* it stopped by itself */
        if (Use(h)) return;
        if (h.Said != null) Core.Log("notes: the helper is not used (" + h.Said + ")");
        if (helperFirst && access == "Allowed" && Use(new ListenerSource())) return;
        Core.Log("notes: Windows' listener says " + access + ": reading Windows' notification database instead");
        if (Use(new DbSource(Db))) return;
        kind = "none"; why = "Windows did not let Workstation read notifications (" + access + ")."; ctx.Post(Changed);
    }
    bool Use(INoteSource s) {
        var was = src; src = s;
        try { if (s.Start(n => Arrived(n, s), id => ctx.Post(() => { if (src == s) Gone(id, "gone"); }))) { kind = s.Kind; if (s is ListenerSource || s is HelperSource) access = "Allowed"; Core.Log("notes: reading from " + kind); ctx.Post(Changed); if (was != null && was != s) try { was.Stop(); } catch { } return true; } }
        catch (Exception x) { Core.Log("notes: " + s.Kind + " could not start: " + x.Message); }
        src = was; try { s.Stop(); } catch { } return false;
    }
    void Switch(INoteSource s) {
        var old = src; src = null; if (old != null) try { old.Stop(); } catch { }
        var ids = notes.Select(n => n.id).ToList(); notes.Clear(); foreach (var id in ids) Say("note.removed", new { note = id, why = "gone", unread = 0 });
        if (s == null || !Use(s)) { kind = "none"; Changed(); }
    }

    /// A notification arrived (on the source's own thread): filled in there, then added on the desktop's thread.
    void Arrived(Note n, INoteSource s) {
        try { Dress(n, s); } catch (Exception x) { Core.Log("notes: filling in " + n.id + ": " + x.Message); }
        ctx.Post(() => { if (src == s) Add(n); });
    }
    void Dress(Note n, INoteSource s) {
        if (!(s is DbSource)) try {
            var row = WpnDb.One(Db, n.id);
            if (row != null) {
                var title = n.title; var lines = n.lines; NoteToast.Fill(n, row.xml, DbSource.Pfn(n.aumid ?? row.aumid));
                if (string.IsNullOrEmpty(n.title)) { n.title = title; n.lines = lines; }
                n.silent = n.silent || row.suppress; n.tag = row.tag; n.group = row.group; if (string.IsNullOrEmpty(n.aumid)) n.aumid = row.aumid;
            }
        } catch (Exception x) { Core.Log("notes: Windows' copy of " + n.id + " could not be read: " + x.Message); }
        if (string.IsNullOrEmpty(n.app) || n.icon == null) {
            var a = Apps.Current != null ? Apps.Current.Find(n.aumid) : null;
            if (a != null) {
                if (string.IsNullOrEmpty(n.app)) n.app = a.name;
                if (n.icon == null) { var f = a.icon != null && File.Exists(a.icon) ? a.icon : AppIcons.Make(a, true); if (f != null) n.icon = AppIcons.DataUrl(f); }
            }
            if (!string.IsNullOrEmpty(n.aumid) && (string.IsNullOrEmpty(n.app) || n.icon == null)) try {
                using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Classes\AppUserModelId\" + n.aumid)) if (k != null) {
                    if (string.IsNullOrEmpty(n.app)) n.app = k.GetValue("DisplayName") as string;
                    var ic = k.GetValue("IconUri") as string; if (n.icon == null && !string.IsNullOrEmpty(ic)) n.icon = NoteToast.Picture(ic, null, 64, 64);
                }
            } catch { }
        }
        if (string.IsNullOrEmpty(n.app)) n.app = NameFrom(n.aumid);
    }
    /// An app's name from its id when nothing better is known: "Microsoft.WindowsCalculator_8wekyb3d8bbwe!App" -> "WindowsCalculator",
    /// "{...}\WindowsPowerShell\v1.0\powershell.exe" -> "powershell".
    static string NameFrom(string aumid) {
        if (string.IsNullOrEmpty(aumid)) return "An app";
        var s = aumid; var bang = s.IndexOf('!'); if (bang > 0 && DbSource.Pfn(s) != null) { s = s.Substring(0, bang); var u = s.LastIndexOf('_'); if (u > 0) s = s.Substring(0, u); var dot = s.LastIndexOf('.'); if (dot >= 0 && dot < s.Length - 1) s = s.Substring(dot + 1); return s; }
        s = s.Replace('/', '\\'); var slash = s.LastIndexOf('\\'); if (slash >= 0) s = s.Substring(slash + 1);
        if (s.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) s = s.Substring(0, s.Length - 4);
        return s.Length > 0 ? s : "An app";
    }

    // ---- the list
    bool QuietNow { get { return d.quiet && (d.until == 0 || d.until > Now); } }
    int Unread() { return notes.Count(n => n.unread); }

    void Add(Note n) {
        if (d.hidden.Contains(n.id)) return;
        notes.RemoveAll(x => x.id == n.id);
        n.unread = n.time > d.seenUpTo || !n.old;
        var at = notes.FindIndex(x => x.time < n.time); if (at < 0) notes.Add(n); else notes.Insert(at, n);
        while (notes.Count > MAX) notes.RemoveAt(notes.Count - 1);
        var pop = !n.old && !n.silent && (!QuietNow || URGENT.Contains(n.scenario));
        Say("note.added", new Dictionary<string, object> { { "note", n }, { "pop", pop }, { "unread", Unread() } });
    }
    void Gone(long id, string how) {
        if (notes.RemoveAll(x => x.id == id) == 0) return;
        Say("note.removed", new { note = id, why = how, unread = Unread() });
    }
    Note NoteOf(long id) { var n = notes.FirstOrDefault(x => x.id == id); if (n == null) throw new InvalidOperationException("That notification is gone."); return n; }

    /// Takes one away, from Windows' list too. Test mode never takes anything from Windows' real list.
    void Dismiss(Note n, string how) {
        var s = src; bool done = false;
        if (s != null && !(ctx.Test && s is ListenerSource)) done = s.Remove(n.id);
        if (!done) { d.hidden.Add(n.id); while (d.hidden.Count > 2000) d.hidden.RemoveAt(0); Save(); } /* Windows' copy stays: hidden here */
        Gone(n.id, how);
    }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null; if (!what.StartsWith("notes.")) return false;
        switch (what) {
            case "notes.list": answer = State(); return true;
            case "notes.dismiss": Dismiss(NoteOf(Q.L(q, "note")), "dismissed"); answer = Summary(); return true;
            case "notes.clear": { var app = Q.S(q, "app"); foreach (var n in notes.Where(x => app == "" || string.Equals(x.aumid, app, StringComparison.OrdinalIgnoreCase)).ToList()) Dismiss(n, "cleared"); answer = Summary(); return true; }
            case "notes.open": answer = Open(NoteOf(Q.L(q, "note")), Q.S(q, "button"), Inputs(q)); return true;
            case "notes.quiet": {
                var on = Q.B(q, "on"); var min = Q.L(q, "minutes"); var ms = ctx.Test ? Q.L(q, "ms") : 0;
                if (min < 0 || min > 60 * 24 * 7) throw new InvalidOperationException("Quiet hours can last up to a week.");
                d.quiet = on; d.until = on && (min > 0 || ms > 0) ? Now + (ms > 0 ? ms : min * 60000) : 0; Save(); Changed(); answer = Summary(); return true;
            }
            case "notes.seen": foreach (var n in notes) n.unread = false; d.seenUpTo = Math.Max(Now, notes.Count > 0 ? notes.Max(n => n.time) : 0); Save(); Changed(); answer = Summary(); return true;
            case "notes.access": answer = Ask(); return true;
            case "notes.reconnect": { if (ctx.Test) throw new InvalidOperationException("only outside test mode"); var first = Q.S(q, "prefer") == "helper"; Switch(null); new Thread(() => Pick(first)) { IsBackground = true }.Start(); answer = true; return true; }
        }
        if (!ctx.Test) throw new InvalidOperationException("only in test mode: " + what);
        switch (what) {
            case "notes.test.add": { var s = src as StandIn; if (s == null) throw new InvalidOperationException("the stand-in is not the source now"); answer = s.Add(Dict(q, "note")); return true; }
            case "notes.test.remove": { var s = src as StandIn; if (s == null) throw new InvalidOperationException("the stand-in is not the source now"); s.TakeBack(Q.L(q, "note")); answer = true; return true; }
            case "notes.test.parse": { var n = new Note(); NoteToast.Fill(n, Q.S(q, "xml"), Q.S(q, "pfn") == "" ? null : Q.S(q, "pfn")); answer = n; return true; }
            case "notes.test.db": WpnDb.Put(Db, Dicts(q, "put"), Longs(q, "drop")); answer = new { file = Db }; return true;
            case "notes.test.source": {
                var k = Q.S(q, "kind"); Switch(k == "standin" ? new StandIn() : k == "database" ? new DbSource(Db) : k == "listener" ? (INoteSource)new ListenerSource() : null);
                answer = new { source = kind, access = k == "listener" ? ListenerSource.Access() : access }; return true;
            }
            case "notes.test.now": shift = Q.L(q, "ms") - DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(); Upkeep(); answer = State(); return true;
        }
        throw new InvalidOperationException("unknown request " + what);
    }

    /// A click on it, or on one of its buttons. Snooze and Dismiss (Windows' own buttons) are done here; anything else starts the app.
    object Open(Note n, string button, Dictionary<string, string> inputs) {
        NoteButton b = null; if (button != "") { b = n.buttons.FirstOrDefault(x => x.id == button); if (b == null) throw new InvalidOperationException("That button is gone."); }
        if (b != null && b.how == "system") {
            if (b.args == "snooze") {
                string pick = null; if (b.input != null && inputs != null) inputs.TryGetValue(b.input, out pick); long min; if (!long.TryParse(pick, out min) || min < 1 || min > 24 * 60) min = 5;
                d.snoozed.Add(new Snoozed { until = Now + min * 60000, note = n }); while (d.snoozed.Count > 50) d.snoozed.RemoveAt(0); Dismiss(n, "snoozed"); return new { way = "snooze", minutes = min };
            }
            Dismiss(n, "dismissed"); return new { way = "dismiss" };
        }
        var test = ctx.Test; var id = n.id;
        return Task.Run(() => {
            var plan = NoteOpen.Plan_(n, b, inputs); /* off the desktop's thread: finding an app's click handler reads its shortcut */
            if (test) { ctx.Post(() => { var x = notes.FirstOrDefault(y => y.id == id); if (x != null) Dismiss(x, "opened"); }); return Task.FromResult((object)new { would = plan }); }
            if (plan.way == "none") throw new InvalidOperationException("Windows did not say which app sent it.");
            return NoteOpen.Go(plan).ContinueWith(t => { if (t.IsFaulted) throw t.Exception.InnerExceptions[0]; ctx.Post(() => { var x = notes.FirstOrDefault(y => y.id == id); if (x != null) Dismiss(x, "opened"); }); return t.Result; });
        });
    }

    object Ask() {
        if (ctx.Test) throw new InvalidOperationException("In test mode Windows is never asked.");
        return Task.Run(() => {
            string said = null;
            if (File.Exists(HelperSource.Exe)) said = HelperSource.Run("--ask"); /* the helper's own permission, if it is registered */
            try { said = UserNotificationListenerAsk(); } catch (Exception x) { if (said == null) said = "error: " + x.Message; }
            access = ListenerSource.Access(); ctx.Post(() => { Switch(null); new Thread(Pick) { IsBackground = true }.Start(); });
            return (object)new { access };
        });
    }
    static string UserNotificationListenerAsk() { return Windows.UI.Notifications.Management.UserNotificationListener.Current.RequestAccessAsync().AsTask().Result.ToString(); }

    /// Once a second: quiet hours that are over end; snoozed ones come back (as new).
    void Upkeep() {
        var now = Now; bool changed = false;
        if (d.quiet && d.until > 0 && d.until <= now) { d.quiet = false; d.until = 0; changed = true; }
        foreach (var z in d.snoozed.Where(z => z.until <= now).ToList()) {
            d.snoozed.Remove(z); d.hidden.Remove(z.note.id); var n = z.note; n.old = false; n.time = now; n.source = "snoozed"; Add(n); changed = true;
        }
        if (changed) { Save(); Changed(); }
    }

    // ---- what the screen gets
    Dictionary<string, object> Summary() { return new Dictionary<string, object> { { "quiet", new { on = QuietNow, until = QuietNow ? d.until : 0 } }, { "unread", Unread() }, { "count", notes.Count }, { "source", kind }, { "access", access }, { "windowsOff", WindowsOff() }, { "test", ctx.Test }, { "why", why } }; }
    Dictionary<string, object> State() { var s = Summary(); s["notes"] = notes; return s; }
    void Changed() { ctx.Say("notes.changed", Summary()); }
    void Say(string ev, object data) { ctx.Say(ev, data); }
    /// Windows' own "Get notifications from apps" switch (read only): off, and apps send none at all.
    static bool WindowsOff() {
        try {
            using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\PushNotifications")) { var v = k == null ? null : k.GetValue("ToastEnabled"); if (v is int && (int)v == 0) return true; }
            using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Notifications\Settings")) { var v = k == null ? null : k.GetValue("NOC_GLOBAL_SETTING_TOASTS_ENABLED"); if (v is int && (int)v == 0) return true; }
        } catch { }
        return false;
    }

    void Load() {
        try { if (File.Exists(File_)) d = Core.Json.Deserialize<NotesData>(File.ReadAllText(File_)) ?? new NotesData(); } catch (Exception x) { Core.Log("notes: could not read " + File_ + ": " + x.Message); d = new NotesData(); }
        if (d.hidden == null) d.hidden = new List<long>(); if (d.snoozed == null) d.snoozed = new List<Snoozed>(); d.snoozed.RemoveAll(z => z == null || z.note == null);
        if (d.seenUpTo == 0) { d.seenUpTo = Now; if (!ctx.Test) Save(); } /* the first time: what is already there is not new (test copies write nothing until asked to change something) */
    }
    void Save() {
        try { var f = File_; Directory.CreateDirectory(Path.GetDirectoryName(f)); var t = f + ".new"; File.WriteAllText(t, Core.Json.Serialize(d)); if (File.Exists(f)) File.Replace(t, f, null); else File.Move(t, f); }
        catch (Exception x) { Core.Log("notes: could not save: " + x.Message); }
    }

    static Dictionary<string, object> Dict(Dictionary<string, object> q, string k) { return q != null && q.ContainsKey(k) ? q[k] as Dictionary<string, object> : null; }
    static List<Dictionary<string, object>> Dicts(Dictionary<string, object> q, string k) { var l = q.ContainsKey(k) ? q[k] as System.Collections.ArrayList : null; return l == null ? new List<Dictionary<string, object>>() : l.OfType<Dictionary<string, object>>().ToList(); }
    static List<long> Longs(Dictionary<string, object> q, string k) { var l = q.ContainsKey(k) ? q[k] as System.Collections.ArrayList : null; return l == null ? new List<long>() : l.Cast<object>().Select(o => Convert.ToInt64(o)).ToList(); }
    static Dictionary<string, string> Inputs(Dictionary<string, object> q) { var i = Dict(q, "inputs"); var r = new Dictionary<string, string>(); if (i != null) foreach (var kv in i) if (kv.Value != null && r.Count < 10) r[kv.Key] = Convert.ToString(kv.Value).Length > 2000 ? Convert.ToString(kv.Value).Substring(0, 2000) : Convert.ToString(kv.Value); return r; }

    /// Test mode's notifications: made by the checks, never by an app or Windows.
    class StandIn : INoteSource {
        Action<Note> added; Action<long> removed; readonly HashSet<long> have = new HashSet<long>(); long next = 900000;
        public string Kind { get { return "standin"; } }
        public bool Start(Action<Note> a, Action<long> r) { added = a; removed = r; return true; }
        public object Add(Dictionary<string, object> o) {
            if (o == null) throw new InvalidOperationException("no note");
            var n = new Note { id = o.ContainsKey("id") ? Q.L(o, "id") : ++next, aumid = Q.S(o, "aumid"), app = Q.S(o, "app"), title = Q.S(o, "title"), time = o.ContainsKey("time") ? Q.L(o, "time") : DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), old = Q.B(o, "old"), silent = Q.B(o, "silent"), source = "standin" };
            if (Q.S(o, "icon") != "") n.icon = Q.S(o, "icon");
            var l = o.ContainsKey("lines") ? o["lines"] as System.Collections.ArrayList : null; if (l != null) n.lines = l.Cast<object>().Select(Convert.ToString).ToList();
            if (Q.S(o, "xml") != "") NoteToast.Fill(n, Q.S(o, "xml"), DbSource.Pfn(n.aumid));
            have.Add(n.id); added(n); return new { id = n.id };
        }
        public void TakeBack(long id) { if (have.Remove(id)) removed(id); }
        public bool Remove(long id) { return have.Remove(id); }
        public void Stop() { }
    }
}

/// WorkstationNotes.exe, the small helper with a package identity (installer\notes), for a PC where Windows won't let a plain program
/// read notifications. It runs only when it says it has the identity and Windows lets it read them; otherwise the core does it itself.
/// It speaks one JSON per line: {t:"hello", identity, access}, {t:"ready", ok}, {t:"added", note}, {t:"removed", id}; and hears
/// {do:"remove", id}. It ends when the core does (its input closes).
class HelperSource : INoteSource {
    public static string Exe { get { return Path.Combine(Core.Root, "WorkstationNotes.exe"); } }
    Process p; StreamWriter w; readonly ManualResetEvent hello = new ManualResetEvent(false); volatile bool stop; bool identity; string access;
    public string Said; public Action Lost;
    public string Kind { get { return "helper"; } }
    public bool Start(Action<Note> added, Action<long> removed) {
        if (!File.Exists(Exe)) { Said = "not installed"; return false; }
        p = new Process { StartInfo = new ProcessStartInfo(Exe, "--serve") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, StandardOutputEncoding = new UTF8Encoding(false) } };
        p.Start(); w = new StreamWriter(p.StandardInput.BaseStream, new UTF8Encoding(false)) { AutoFlush = true };
        new Thread(() => {
            try {
                string line; while ((line = p.StandardOutput.ReadLine()) != null) {
                    Dictionary<string, object> m; try { m = Core.Json.Deserialize<Dictionary<string, object>>(line); } catch { continue; }
                    var t = Q.S(m, "t");
                    if (t == "hello") { identity = Q.B(m, "identity"); access = Q.S(m, "access"); hello.Set(); }
                    else if (t == "added" && m.ContainsKey("note")) { try { added(Core.Json.ConvertToType<Note>(m["note"])); } catch (Exception x) { Core.Log("notes: helper sent a note that could not be read: " + x.Message); } }
                    else if (t == "removed") removed(Q.L(m, "id"));
                    else if (t == "log") Core.Log("notes helper: " + Q.S(m, "text"));
                }
            } catch { }
            if (!stop) { Core.Log("notes: the helper stopped"); if (hello.WaitOne(0) && Lost != null) Lost(); }
        }) { IsBackground = true, Name = "notes: helper" }.Start();
        if (!hello.WaitOne(5000)) { Said = "it did not answer"; Stop(); return false; }
        if (!identity) { Said = "it is not registered (no package identity)"; Stop(); return false; }
        if (access != "Allowed") { Said = "Windows says " + access; Stop(); return false; }
        return true;
    }
    public bool Remove(long id) { try { w.WriteLine("{\"do\":\"remove\",\"id\":" + id + "}"); return true; } catch { return false; } }
    public void Stop() { stop = true; try { if (w != null) w.Dispose(); } catch { } try { if (p != null && !p.WaitForExit(1500)) p.Kill(); } catch { } }
    /// Runs it once for something else (--ask: Windows' permission question for it) and gives back what it printed.
    public static string Run(string arg) {
        try { using (var x = Process.Start(new ProcessStartInfo(Exe, arg) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true })) { var s = x.StandardOutput.ReadToEnd(); x.WaitForExit(60000); return s.Trim(); } }
        catch (Exception e) { return "error: " + e.Message; }
    }
}
