// Alarms, timers, the stopwatch and world clocks, for the Clock app on the screen (clock.js). Windows' Alarms & Clock app needs
// Explorer to show, so this is our own. The shell core keeps the schedule, not the page: an alarm rings even while a game fills the
// screen or Workstation's screen is restarting. Ringing is a sound and a small card of glass over everything (ClockCard.cs) with
// Snooze and Stop; the Clock app shows the same buttons. Everything is kept in Workstation's data folder (data\clock.json), so alarms
// and running timers carry on across restarts of the screen, the shell core and the PC.
// An alarm is a time of day (your PC's time zone) with the days it repeats on, or none for once. One that comes due within 15 minutes
// of its time rings (the PC was busy or asleep for a moment); later than that it is told as missed instead of ringing hours late.
// Ringing stops by itself after 10 minutes (told as missed).
//
// Requests (pipe, {do: ...}); every change answers the whole state and also tells it as clock.changed:
//   clock.state                       -> {now, test, alarms, timers, watch, zones, ringing, sounds}
//   clock.alarm.save {alarm: {id?, time: "07:30", label, days: [0-6, 0 is Sunday], on, sound, snooze (minutes)}}
//   clock.alarm.on {alarm (its id), on}   clock.alarm.delete {alarm}   ("id" is the pipe's own request number, so ids go by these names)
//   clock.timer.save {timer: {id?, label, ms, sound}}   clock.timer.start|pause|reset|delete {timer (its id)}
//   clock.watch {action: start|pause|lap|reset}
//   clock.zones {zones: [{id, tz (an IANA name like "Asia/Tokyo"), name}]}
//   clock.snooze {ring, min?}   clock.stop {ring}        ring: the id of a ringing alarm or timer
//   clock.preview {sound}             plays a sound for a few seconds (never in test mode)
//   clock.next {time, days, from (ms), tz (a Windows time zone id)}   when an alarm would next ring: for checks
//   clock.test.now {ms}               test mode only: pretends it is now that time, and looks at the schedule
//   clock.card.render {out, kind, label, time, scale, hot}   test mode only: a picture of the ringing card in a file, never shown
// Events: clock.changed {state}   clock.ringing {ring}   clock.done {id, kind, label, how: stopped|snoozed|missed}
// Each alarm in the state has next (ms, when it rings next; 0 when off); each timer has left (ms) and endsAt (ms, 0 unless running);
// the stopwatch has elapsed (ms, now) and laps (the total at each lap). Times are milliseconds since 1970, UTC.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Media;
using System.Text.RegularExpressions;

class Alarm { public string id, time = "07:00", label = "", sound = "Alarm01"; public List<int> days = new List<int>(); public bool on = true; public int snooze = 10; public long next; }
class CTimer { public string id, label = "", sound = "Alarm02"; public long ms, left, endsAt; public bool running; }
class Watch { public bool running; public long since, banked; public List<long> laps = new List<long>(); }
class Zone { public string id, tz, name; }
class Ring { public string id, kind, label, sound, time; public long since, until; public int snoozes, snooze = 10; }
class ClockData { public List<Alarm> alarms = new List<Alarm>(); public List<CTimer> timers = new List<CTimer>(); public Watch watch = new Watch(); public List<Zone> zones = new List<Zone>(); public List<Ring> ringing = new List<Ring>(); }

class ClockPart : IShellPart {
    public string Name { get { return "clock"; } }
    ShellContext ctx; ClockData d = new ClockData(); System.Windows.Forms.Timer tick; long shift; /* test mode: pretend time */
    SoundPlayer player; string playing; readonly Dictionary<string, ClockCard> cards = new Dictionary<string, ClockCard>();
    const long LATE = 15 * 60000, RING_FOR = 10 * 60000;
    public static readonly string[] SOUNDS = { "Alarm01", "Alarm02", "Alarm03", "Alarm04", "Alarm05", "Alarm06", "Alarm07", "Alarm08", "Alarm09", "Alarm10" };

    long Now { get { return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + shift; } }
    string File_ { get {
        if (!ctx.Test) return Path.Combine(Core.Data, "clock.json");
        var dir = Environment.GetEnvironmentVariable("WS_TOOLS_DIR"); return Path.Combine(string.IsNullOrEmpty(dir) ? Path.Combine(Path.GetTempPath(), "ws-tools-test" + Core.TestId) : dir, "clock.json");
    } }

    public void Start(ShellContext c) {
        ctx = c; Load();
        foreach (var a in d.alarms) if (a.on && a.next == 0) a.next = Next(a, Now, TimeZoneInfo.Local);
        tick = new System.Windows.Forms.Timer { Interval = 1000 }; tick.Tick += (s, e) => Look(); tick.Start(); Look();
        foreach (var r in d.ringing.Where(r => r.until == 0).ToList()) Show(r); /* rang before a restart and nobody answered: still ringing */
    }
    public void Stop() { if (tick != null) tick.Stop(); Quiet(); foreach (var k in cards.Values.ToList()) try { k.Close(); } catch { } cards.Clear(); }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null; if (!what.StartsWith("clock.")) return false;
        switch (what) {
            case "clock.state": answer = State(); return true;
            case "clock.alarm.save": { var a = SaveAlarm(Dict(q, "alarm")); answer = Changed(new { alarm = Public(a) }); return true; }
            case "clock.alarm.on": { var a = AlarmOf(Q.S(q, "alarm")); a.on = Q.B(q, "on"); a.next = a.on ? Next(a, Now, TimeZoneInfo.Local) : 0; answer = Changed(); return true; }
            case "clock.alarm.delete": { var a = AlarmOf(Q.S(q, "alarm")); d.alarms.Remove(a); End(a.id, "stopped", false); answer = Changed(); return true; }
            case "clock.timer.save": { var t = SaveTimer(Dict(q, "timer")); answer = Changed(new { timer = PublicT(t) }); return true; }
            case "clock.timer.start": { var t = TimerOf(Q.S(q, "timer")); if (!t.running) { if (t.left <= 0) t.left = t.ms; t.endsAt = Now + t.left; t.running = true; } answer = Changed(); return true; }
            case "clock.timer.pause": { var t = TimerOf(Q.S(q, "timer")); if (t.running) { t.left = Math.Max(0, t.endsAt - Now); t.endsAt = 0; t.running = false; } answer = Changed(); return true; }
            case "clock.timer.reset": { var t = TimerOf(Q.S(q, "timer")); t.running = false; t.endsAt = 0; t.left = t.ms; End(t.id, "stopped", false); answer = Changed(); return true; }
            case "clock.timer.delete": { var t = TimerOf(Q.S(q, "timer")); d.timers.Remove(t); End(t.id, "stopped", false); answer = Changed(); return true; }
            case "clock.watch": answer = WatchDo(Q.S(q, "action")); return true;
            case "clock.zones": d.zones = List(q, "zones").Select(z => new Zone { id = Q.S(z, "id") == "" ? Id("z") : Q.S(z, "id"), tz = Q.S(z, "tz"), name = Cut(Q.S(z, "name"), 60) }).Where(z => Regex.IsMatch(z.tz, @"^[A-Za-z_]+(/[A-Za-z0-9_+\-]+)*$")).Take(40).ToList(); answer = Changed(); return true;
            case "clock.snooze": { var r = RingOf(Q.S(q, "ring")); var min = q.ContainsKey("min") ? Math.Max(1, Math.Min(60, (int)Q.L(q, "min"))) : r.snooze; r.until = Now + min * 60000L; r.snoozes++; Hide(r.id); Say("clock.done", new { r.id, r.kind, r.label, how = "snoozed", until = r.until }); answer = Changed(); return true; }
            case "clock.stop": { End(Q.S(q, "ring"), "stopped", true); answer = Changed(); return true; }
            case "clock.preview": answer = Preview(Q.S(q, "sound")); return true;
            case "clock.next": { var tz = Q.S(q, "tz") == "" ? TimeZoneInfo.Local : TimeZoneInfo.FindSystemTimeZoneById(Q.S(q, "tz")); var a = new Alarm { time = Q.S(q, "time"), days = Ints(q, "days") }; if (!Time(a.time)) throw new InvalidOperationException("not a time: " + a.time); answer = new { next = Next(a, Q.L(q, "from"), tz) }; return true; }
            case "clock.test.now": if (!ctx.Test) throw new InvalidOperationException("only in test mode"); shift = Q.L(q, "ms") - DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(); Look(); answer = State(); return true;
            case "clock.card.render": if (!ctx.Test) throw new InvalidOperationException("only in test mode"); answer = ClockCard.RenderFile(q); return true;
        }
        throw new InvalidOperationException("unknown request " + what);
    }

    // ---- the schedule
    /// When an alarm rings next after from (ms, UTC), in that time zone. A time that doesn't exist that day (the clocks went forward
    /// past it) rings at the same minute an hour later; a time that happens twice (the clocks went back) rings the first time.
    public static long Next(Alarm a, long from, TimeZoneInfo tz) {
        if (!Time(a.time)) return 0; var p = a.time.Split(':'); int h = int.Parse(p[0]), m = int.Parse(p[1]);
        var now = TimeZoneInfo.ConvertTimeFromUtc(DateTimeOffset.FromUnixTimeMilliseconds(from).UtcDateTime, tz);
        for (int i = 0; i <= 8; i++) {
            var day = now.Date.AddDays(i); if (a.days != null && a.days.Count > 0 && !a.days.Contains((int)day.DayOfWeek)) continue;
            var local = DateTime.SpecifyKind(day.AddHours(h).AddMinutes(m), DateTimeKind.Unspecified);
            if (tz.IsInvalidTime(local)) local = local.AddHours(1);
            DateTime utc;
            if (tz.IsAmbiguousTime(local)) { var offs = tz.GetAmbiguousTimeOffsets(local); var big = offs.Max(); utc = DateTime.SpecifyKind(local - big, DateTimeKind.Utc); }
            else utc = TimeZoneInfo.ConvertTimeToUtc(local, tz);
            var ms = new DateTimeOffset(utc, TimeSpan.Zero).ToUnixTimeMilliseconds();
            if (ms > from) return ms;
        }
        return 0;
    }
    static bool Time(string t) { var m = Regex.Match(t ?? "", @"^(\d{1,2}):(\d{2})$"); return m.Success && int.Parse(m.Groups[1].Value) < 24 && int.Parse(m.Groups[2].Value) < 60; }

    /// Once a second: alarms and timers that came due ring; snoozes that are over ring again; ringing that went on too long stops.
    void Look() {
        var now = Now; bool changed = false;
        foreach (var a in d.alarms.ToList()) {
            if (!a.on || a.next == 0 || a.next > now) continue;
            var late = now - a.next > LATE; var at = a.next;
            if (a.days.Count == 0) { a.on = false; a.next = 0; } else a.next = Next(a, now, TimeZoneInfo.Local);
            if (late) Say("clock.done", new { a.id, kind = "alarm", a.label, how = "missed", at });
            else Begin(new Ring { id = a.id, kind = "alarm", label = a.label, sound = a.sound, time = a.time, since = now, snooze = a.snooze });
            changed = true;
        }
        foreach (var t in d.timers) {
            if (!t.running || t.endsAt > now) continue;
            t.running = false; t.endsAt = 0; t.left = t.ms; changed = true;
            Begin(new Ring { id = t.id, kind = "timer", label = t.label, sound = t.sound, since = now, snooze = 1 });
        }
        foreach (var r in d.ringing.ToList()) {
            if (r.until > 0 && r.until <= now) { r.until = 0; r.since = now; changed = true; Show(r); Say("clock.ringing", r); }
            else if (r.until == 0 && now - r.since > RING_FOR) { End(r.id, "missed", true); changed = true; }
        }
        if (changed) Changed();
    }

    void Begin(Ring r) {
        d.ringing.RemoveAll(x => x.id == r.id); d.ringing.Add(r); Core.Log("clock: " + r.kind + " ringing " + (r.label == "" ? r.id : r.label));
        Show(r); Say("clock.ringing", r);
    }
    /// A ringing alarm or timer ends (stopped, missed). told: say so (deleting one says nothing more).
    void End(string id, string how, bool told) {
        var r = d.ringing.FirstOrDefault(x => x.id == id); if (r == null) return;
        d.ringing.Remove(r); Hide(id); if (told) Say("clock.done", new { r.id, r.kind, r.label, how });
    }

    // ---- ringing: the sound and the card
    void Show(Ring r) {
        Sound(); if (ctx.Test) return; /* test mode: told only, never heard or shown */
        ClockCard k; if (!cards.TryGetValue(r.id, out k) || k.IsDisposed) { k = new ClockCard(r, () => End(r.id, "stopped", true), () => { var x = RingOf(r.id); x.until = Now + x.snooze * 60000L; x.snoozes++; Hide(x.id); Say("clock.done", new { x.id, x.kind, x.label, how = "snoozed", until = x.until }); Changed(); }); cards[r.id] = k; ctx.Mine.Add(k.Handle); }
        Place();
    }
    void Hide(string id) { ClockCard k; if (cards.TryGetValue(id, out k)) { cards.Remove(id); ctx.Mine.Remove(k.Handle); try { k.Close(); k.Dispose(); } catch { } } Place(); Sound(); }
    /// The cards stand one under another at the top middle of the main screen.
    void Place() { int i = 0; foreach (var k in cards.Values.ToList()) k.Stand(i++); }

    /// Plays the newest ringing one's sound, over and over, while anything rings; quiet otherwise.
    void Sound() {
        var r = d.ringing.Where(x => x.until == 0).OrderByDescending(x => x.since).FirstOrDefault();
        if (r == null) { Quiet(); return; }
        if (ctx.Test) return;
        var f = SoundFile(r.sound); if (f == playing) return; Quiet();
        try { if (f != null) { player = new SoundPlayer(f); player.PlayLooping(); playing = f; } else { SystemSounds.Exclamation.Play(); playing = ""; } } catch (Exception x) { Core.Log("clock sound: " + x.Message); }
    }
    void Quiet() { if (player != null) try { player.Stop(); player.Dispose(); } catch { } player = null; playing = null; }
    static string SoundFile(string name) { var f = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Media", (SOUNDS.Contains(name) ? name : "Alarm01") + ".wav"); return File.Exists(f) ? f : null; }
    object Preview(string name) {
        if (ctx.Test) return new { would = name };
        if (d.ringing.Any(x => x.until == 0)) return new { busy = true }; /* something is ringing: that sound wins */
        var f = SoundFile(name); if (f == null) return new { played = false };
        Quiet(); var p = new SoundPlayer(f); p.Play(); var t = new System.Windows.Forms.Timer { Interval = 3500 }; t.Tick += (s, e) => { t.Stop(); t.Dispose(); try { p.Stop(); p.Dispose(); } catch { } }; t.Start();
        return new { played = true };
    }

    // ---- the stopwatch
    object WatchDo(string action) {
        var w = d.watch; var now = Now;
        if (action == "start" && !w.running) { w.running = true; w.since = now; }
        else if (action == "pause" && w.running) { w.banked += now - w.since; w.running = false; w.since = 0; }
        else if (action == "lap" && w.running) { if (w.laps.Count < 999) w.laps.Add(w.banked + now - w.since); }
        else if (action == "reset") { w.running = false; w.since = 0; w.banked = 0; w.laps.Clear(); }
        else if (action != "start" && action != "pause" && action != "lap") throw new InvalidOperationException("unknown stopwatch action " + action);
        return Changed();
    }

    // ---- saving what you made
    Alarm SaveAlarm(Dictionary<string, object> a) {
        if (a == null) throw new InvalidOperationException("no alarm");
        var time = Q.S(a, "time"); var m = Regex.Match(time, @"^(\d{1,2}):(\d{2})$"); if (!m.Success || !Time(time)) throw new InvalidOperationException("That isn't a time of day: " + time);
        var id = Q.S(a, "id"); var x = id == "" ? null : d.alarms.FirstOrDefault(y => y.id == id);
        if (x == null) { if (d.alarms.Count >= 100) throw new InvalidOperationException("That's the most alarms there can be (100)."); x = new Alarm { id = id == "" ? Id("a") : id }; d.alarms.Add(x); }
        x.time = int.Parse(m.Groups[1].Value).ToString("00") + ":" + m.Groups[2].Value; x.label = Cut(Q.S(a, "label"), 80);
        x.days = Ints(a, "days").Where(i => i >= 0 && i <= 6).Distinct().OrderBy(i => i).ToList();
        x.on = !a.ContainsKey("on") || Q.B(a, "on"); var s = Q.S(a, "sound"); x.sound = SOUNDS.Contains(s) ? s : x.sound;
        if (a.ContainsKey("snooze")) x.snooze = Math.Max(1, Math.Min(60, (int)Q.L(a, "snooze")));
        x.next = x.on ? Next(x, Now, TimeZoneInfo.Local) : 0; End(x.id, "stopped", false);
        return x;
    }
    CTimer SaveTimer(Dictionary<string, object> t) {
        if (t == null) throw new InvalidOperationException("no timer");
        var ms = Q.L(t, "ms"); if (ms < 1000 || ms > 100L * 3600000 - 1000) throw new InvalidOperationException("A timer can be from 1 second to 99 hours, 59 minutes and 59 seconds.");
        var id = Q.S(t, "id"); var x = id == "" ? null : d.timers.FirstOrDefault(y => y.id == id);
        if (x == null) { if (d.timers.Count >= 50) throw new InvalidOperationException("That's the most timers there can be (50)."); x = new CTimer { id = id == "" ? Id("t") : id }; d.timers.Add(x); }
        x.label = Cut(Q.S(t, "label"), 80); var s = Q.S(t, "sound"); if (SOUNDS.Contains(s)) x.sound = s;
        if (x.ms != ms) { x.ms = ms; x.left = ms; x.running = false; x.endsAt = 0; }
        return x;
    }

    object Changed(object extra = null) {
        Save(); var s = State(); ctx.Say("clock.changed", s);
        if (extra == null) return s;
        var o = new Dictionary<string, object>(s); foreach (var p in extra.GetType().GetProperties()) o[p.Name] = p.GetValue(extra, null); return o;
    }
    Dictionary<string, object> State() {
        var now = Now; var w = d.watch;
        return new Dictionary<string, object> {
            { "now", now }, { "test", ctx.Test }, { "alarms", d.alarms.Select(Public).ToList() }, { "timers", d.timers.Select(PublicT).ToList() },
            { "watch", new { w.running, elapsed = w.banked + (w.running ? now - w.since : 0), w.since, w.banked, laps = w.laps } },
            { "zones", d.zones }, { "ringing", d.ringing }, { "sounds", SOUNDS.Select((s, i) => new { id = s, name = "Alarm " + (i + 1) }).ToList() },
        };
    }
    static object Public(Alarm a) { return new { a.id, a.time, a.label, a.days, a.on, a.sound, a.snooze, a.next }; }
    object PublicT(CTimer t) { return new { t.id, t.label, t.ms, t.sound, t.running, t.endsAt, left = t.running ? Math.Max(0, t.endsAt - Now) : t.left }; }

    void Load() {
        try { if (File.Exists(File_)) d = Core.Json.Deserialize<ClockData>(File.ReadAllText(File_)) ?? new ClockData(); } catch (Exception x) { Core.Log("clock: could not read " + File_ + ": " + x.Message); try { File.Copy(File_, File_ + ".bad", true); } catch { } d = new ClockData(); }
        if (d.alarms == null) d.alarms = new List<Alarm>(); if (d.timers == null) d.timers = new List<CTimer>(); if (d.watch == null) d.watch = new Watch(); if (d.watch.laps == null) d.watch.laps = new List<long>(); if (d.zones == null) d.zones = new List<Zone>(); if (d.ringing == null) d.ringing = new List<Ring>();
        foreach (var a in d.alarms) if (a.days == null) a.days = new List<int>();
    }
    /// Written whole to a new file first, then swapped in: a crash mid-write never leaves half a file.
    void Save() {
        try { var f = File_; Directory.CreateDirectory(Path.GetDirectoryName(f)); var t = f + ".new"; File.WriteAllText(t, Core.Json.Serialize(d)); if (File.Exists(f)) File.Replace(t, f, null); else File.Move(t, f); }
        catch (Exception x) { Core.Log("clock: could not save: " + x.Message); }
    }

    void Say(string ev, object data) { ctx.Say(ev, data); }
    Alarm AlarmOf(string id) { var a = d.alarms.FirstOrDefault(x => x.id == id); if (a == null) throw new InvalidOperationException("no alarm " + id); return a; }
    CTimer TimerOf(string id) { var t = d.timers.FirstOrDefault(x => x.id == id); if (t == null) throw new InvalidOperationException("no timer " + id); return t; }
    Ring RingOf(string id) { var r = d.ringing.FirstOrDefault(x => x.id == id); if (r == null) throw new InvalidOperationException("nothing is ringing with id " + id); return r; }
    static int n; static string Id(string p) { return p + DateTime.UtcNow.Ticks.ToString("x") + (++n); }
    static string Cut(string s, int max) { s = (s ?? "").Trim(); return s.Length > max ? s.Substring(0, max) : s; }
    static Dictionary<string, object> Dict(Dictionary<string, object> q, string k) { return q.ContainsKey(k) ? q[k] as Dictionary<string, object> : null; }
    static List<Dictionary<string, object>> List(Dictionary<string, object> q, string k) { var l = q.ContainsKey(k) ? q[k] as System.Collections.ArrayList : null; return l == null ? new List<Dictionary<string, object>>() : l.OfType<Dictionary<string, object>>().ToList(); }
    static List<int> Ints(Dictionary<string, object> q, string k) { var l = q.ContainsKey(k) ? q[k] as System.Collections.ArrayList : null; return l == null ? new List<int>() : l.Cast<object>().Select(o => Convert.ToInt32(o)).ToList(); }
}
