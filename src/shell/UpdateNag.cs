// Windows Update's restart reminders, with no Explorer (Windows shows them through Explorer's notifications and Settings). When
// updates wait for a restart (the power part's own reading: Windows Update's "reboot required", its registry key, and the update
// orchestrator's value Start reads, Power.cs), the screen shows one calm notice: Restart now, Tonight (at an hour you tap), or Later.
// It never asks more than Windows does: at most once a day, never in the first minutes after you sign in, never over a full-screen
// game or video (it waits until that's gone), and never again once "Tonight" is set. "Tonight" restarts at that hour through the
// power part's "Update and restart" (the same as Start's); if you are still using the PC then, it waits half an hour at a time
// (until 6:00, then asks again the next day), and it tells the screen ten minutes before.
//
// Requests:
//   update.nag.state              -> {pending, show, tonight: "ISO time" | null, snoozed, told, hours: [21, 22, 23, 0, 1, 2, 3, 4], test}
//   update.nag.answer {answer: now | tonight | later | cancel, hour?}
//                                 -> now: the power part's answer (test: dry); tonight: {tonight}; later: {snoozed}; cancel: {cancelled}
//   update.nag.check              looks now (in the background) -> {started: true}; an "update.restart" event follows if it should show
//   update.nag.decide {pending, now, told?, snoozed?, tonight?, fullscreen?, startedAt?}   pure: {show, why} (checks)
//   update.nag.when {hour, now}   pure: when "tonight at that hour" is -> {at}
// Events: update.restart {pending, show, tonight, hours} (show: true is the notice; pending: false takes it away),
//         update.restart.soon {at} (ten minutes before), update.restart.later {at, why} (still in use: waited)
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;

class UpdateNag : IShellPart {
    public string Name { get { return "updatenag"; } }
    ShellContext ctx; NagState st = new NagState(); System.Windows.Forms.Timer look, at; DateTime started = DateTime.Now; bool pending, checking, soonTold;
    public static readonly int[] HOURS = { 21, 22, 23, 0, 1, 2, 3, 4 };
    public class NagState { public string told, snoozed, tonight, since; }
    string File_ { get { return Path.Combine(Core.Dir, ctx.Test ? "update-nag-test" + Core.TestId + ".json" : "update-nag.json"); } }

    public void Start(ShellContext c) {
        ctx = c;
        try { if (File.Exists(File_)) st = Core.Json.Deserialize<NagState>(File.ReadAllText(File_)) ?? new NagState(); } catch { }
        look = new System.Windows.Forms.Timer { Interval = 3 * 60 * 1000 }; look.Tick += (s, e) => { look.Interval = 15 * 60 * 1000; Check(); }; /* first look 3 minutes after sign-in, then every 15 */
        if (!c.Test) look.Start();
        at = new System.Windows.Forms.Timer(); at.Tick += (s, e) => Due(); Arm();
    }
    public void Stop() { if (look != null) look.Stop(); if (at != null) at.Stop(); }
    void Save() { try { Directory.CreateDirectory(Core.Dir); File.WriteAllText(File_, Core.Json.Serialize(st)); } catch (Exception x) { Core.Log("update reminder: could not save: " + x.Message); } }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "update.nag.state": answer = State(); return true;
            case "update.nag.check": Check(); answer = new { started = true }; return true;
            case "update.nag.answer": answer = Answer(Q.S(q, "answer"), q.ContainsKey("hour") ? (int?)Q.L(q, "hour") : null); return true;
            case "update.nag.decide": {
                var d = Decide(Q.B(q, "pending"), DateTime.Parse(Q.S(q, "now")), Opt(q, "told"), Opt(q, "snoozed"), Opt(q, "tonight"), Q.B(q, "fullscreen"), q.ContainsKey("startedAt") ? DateTime.Parse(Q.S(q, "startedAt")) : DateTime.Parse(Q.S(q, "now")).AddHours(-1));
                answer = new { show = d == null, why = d }; return true;
            }
            case "update.nag.when": answer = new { at = When((int)Q.L(q, "hour"), DateTime.Parse(Q.S(q, "now"))).ToString("s") }; return true;
        }
        return false;
    }
    static DateTime? Opt(Dictionary<string, object> q, string k) { var s = Q.S(q, k); DateTime t; return s != "" && DateTime.TryParse(s, out t) ? t : (DateTime?)null; }
    static DateTime? Opt(string s) { DateTime t; return !string.IsNullOrEmpty(s) && DateTime.TryParse(s, null, System.Globalization.DateTimeStyles.RoundtripKind, out t) ? t : (DateTime?)null; }

    Dictionary<string, object> State() {
        var show = pending && Decide(pending, DateTime.Now, Opt(st.told), Opt(st.snoozed), Opt(st.tonight), FullScreen(), started) == null;
        return new Dictionary<string, object> { { "pending", pending }, { "show", show }, { "tonight", st.tonight }, { "snoozed", st.snoozed }, { "told", st.told }, { "since", st.since }, { "hours", HOURS }, { "test", ctx.Test }, { "checked", checking ? "now" : null } };
    }

    /// Why not to show the notice now (null: show it). The rules that keep it from asking more than Windows would.
    public static string Decide(bool pending, DateTime now, DateTime? told, DateTime? snoozed, DateTime? tonight, bool fullscreen, DateTime startedAt) {
        if (!pending) return "no restart is waiting";
        if (tonight.HasValue && tonight.Value > now) return "a restart is already set for " + tonight.Value.ToString("HH:mm");
        if (snoozed.HasValue && snoozed.Value > now) return "you said later";
        if (told.HasValue && (now - told.Value).TotalHours < 24) return "already asked today";
        if ((now - startedAt).TotalMinutes < 3) return "just signed in";
        if (fullscreen) return "a full-screen app is in front";
        return null;
    }
    /// "Tonight at that hour": today if it is still ahead (by more than ten minutes), else the next day's.
    public static DateTime When(int hour, DateTime now) {
        hour = ((hour % 24) + 24) % 24; var t = now.Date.AddHours(hour);
        if (hour < 12 && now.Hour >= 12) t = t.AddDays(1); /* after midnight: the coming night's */
        if (t <= now.AddMinutes(10)) t = t.AddDays(1);
        return t;
    }

    /// Looks whether a restart waits (Windows Update's own answer takes a moment: off the desktop's thread).
    void Check() {
        if (checking) return; checking = true;
        Task.Run(() => { bool p = false; try { p = PowerMenu.Updates().pending; } catch (Exception x) { Core.Log("update reminder: " + x.Message); } return p; })
            .ContinueWith(t => ctx.Post(() => { checking = false; Seen(t.Result); }));
    }
    void Seen(bool p) {
        var was = pending; pending = p;
        if (!p) {
            if (st.since != null || st.tonight != null) { st.since = null; st.tonight = null; st.snoozed = null; Save(); Arm(); }
            if (was) ctx.Say("update.restart", new { pending = false, show = false });
            return;
        }
        if (st.since == null) { st.since = DateTime.Now.ToString("o"); Save(); }
        if (Decide(true, DateTime.Now, Opt(st.told), Opt(st.snoozed), Opt(st.tonight), FullScreen(), started) != null) return;
        st.told = DateTime.Now.ToString("o"); Save();
        ctx.Say("update.restart", new { pending = true, show = true, tonight = st.tonight, hours = HOURS });
    }

    object Answer(string a, int? hour) {
        switch (a) {
            case "now":
                if (PowerMenu.Me == null) throw new InvalidOperationException("The power menu isn't running.");
                return PowerMenu.Me.Run("update-restart", ctx.Test); /* test mode: what it would do */
            case "tonight": {
                var h = hour ?? 3; if (Array.IndexOf(HOURS, h) < 0) throw new InvalidOperationException("Pick an hour from 21:00 to 04:00.");
                var t = When(h, DateTime.Now); if (ctx.Test) return new { dry = true, tonight = t.ToString("s") };
                st.tonight = t.ToString("o"); st.snoozed = null; Save(); Arm(); return new { tonight = st.tonight };
            }
            case "later": { var t = DateTime.Now.AddHours(24); if (ctx.Test) return new { dry = true, snoozed = t.ToString("s") }; st.snoozed = t.ToString("o"); Save(); return new { snoozed = st.snoozed }; }
            case "cancel": if (ctx.Test) return new { dry = true, cancelled = true }; st.tonight = null; Save(); Arm(); return new { cancelled = true };
        }
        throw new InvalidOperationException("answer is now, tonight, later or cancel.");
    }

    /// The timer for "tonight": ten minutes before (a word to the screen), then the time itself.
    void Arm() {
        at.Stop(); soonTold = false; var t = Opt(st.tonight); if (!t.HasValue || ctx.Test) return;
        var ms = (t.Value.AddMinutes(-10) - DateTime.Now).TotalMilliseconds; if (ms < 1000) ms = Math.Max(1000, (t.Value - DateTime.Now).TotalMilliseconds);
        at.Interval = (int)Math.Min(int.MaxValue - 1, Math.Max(1000, Math.Min(ms, 30 * 60 * 1000))); at.Start(); /* at most half an hour ahead: a sleeping PC or a clock change is seen soon */
    }
    void Due() {
        at.Stop(); var t = Opt(st.tonight); if (!t.HasValue) return; var now = DateTime.Now;
        if (now < t.Value.AddMinutes(-10)) { Arm(); return; }
        if (now < t.Value) { if (!soonTold) { soonTold = true; ctx.Say("update.restart.soon", new { at = st.tonight }); } at.Interval = (int)Math.Max(1000, (t.Value - now).TotalMilliseconds); at.Start(); return; }
        Task.Run(() => { try { return PowerMenu.Updates().pending; } catch { return true; } }).ContinueWith(x => ctx.Post(() => {
            if (!x.Result) { st.tonight = null; Save(); ctx.Say("update.restart", new { pending = false, show = false }); return; } /* done already (or gone) */
            if (IdleSeconds() < 300) { /* you are using the PC: wait half an hour, but not into the morning */
                var next = DateTime.Now.AddMinutes(30);
                if (next.Hour >= 6 && next.Hour < 21) { st.tonight = null; st.told = null; st.snoozed = DateTime.Now.Date.AddHours(next.Hour < 21 ? 10 : 0).ToString("o"); Save(); ctx.Say("update.restart.later", new { at = (string)null, why = "You were using the PC all night, so it didn't restart. It will ask again later today." }); return; }
                st.tonight = next.ToString("o"); Save(); Arm(); ctx.Say("update.restart.later", new { at = st.tonight, why = "You're using the PC, so it waits half an hour." }); return;
            }
            st.tonight = null; Save();
            try { Core.Log("update reminder: restarting for updates, as you asked"); PowerMenu.Me.Run("update-restart", false); } catch (Exception e) { Core.Log("update reminder: restart: " + e.Message); }
        }));
    }

    [StructLayout(LayoutKind.Sequential)] struct LASTINPUT { public int size; public uint time; }
    [DllImport("user32")] static extern bool GetLastInputInfo(ref LASTINPUT l);
    [DllImport("user32")] static extern int GetWindowLong(IntPtr h, int i);
    static double IdleSeconds() { var l = new LASTINPUT { size = 8 }; return GetLastInputInfo(ref l) ? (Environment.TickCount - (int)l.time) / 1000.0 : 1e9; }
    /// A game or a video covering the whole of its screen, in front.
    bool FullScreen() {
        try {
            var h = N.GetForegroundWindow(); if (h == IntPtr.Zero || ctx.Mine.Contains(h)) return false;
            var c = N.Class(h); if (c == "Progman" || c == "WorkerW") return false;
            if (Path.GetFileName(N.ExeOf(N.Pid(h))).Equals("Workstation.exe", StringComparison.OrdinalIgnoreCase)) return false; /* the desktop's own screen */
            if ((GetWindowLong(h, -16 /* GWL_STYLE */) & 0x00C00000 /* a title bar */) == 0x00C00000) return false; /* a window filling the screen with its title bar is only maximised */
            N.RECT r; if (!K.GetWindowRect(h, out r)) return false; var m = K.Monitor(h).mon;
            return r.L <= m.L && r.T <= m.T && r.R >= m.R && r.B >= m.B;
        } catch { return false; }
    }
}
