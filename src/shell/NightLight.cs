// Night light with no Explorer: warmer colours in the evening, switched on and off, how warm, and when (sunset to sunrise, or
// hours you pick). Windows' own night light is drawn by a piece of Explorer (Windows.Shell.BlueLightReduction.dll, loaded inside
// explorer.exe: on a PC running the whole-desktop edition no program has it loaded), so with no Explorer nobody applies it, even
// though Windows keeps the choice in its records. So the shell does it itself:
//   - each screen's colour table (its gamma ramp, SetDeviceGammaRamp), multiplied by a warm tint, so a calibrated screen stays
//     calibrated. It fades in and out over a minute (a strength change: a moment), on a thread of its own, and only while fading.
//   - In HDR, Windows ignores colour tables, so with HDR on a screen it uses Windows' colour filter for the whole desktop instead
//     (the Magnification colour effect, the one colour filters use), and says so.
//   - Windows refuses colour tables that are too far from normal on some PCs; then it uses the warmest one Windows allows, and says
//     how warm that is.
// The choice is also written into Windows' own records (the CloudStore settings and state records Settings uses), so after the escape
// key or in the Alongside edition Windows' own night light carries on with the same choice. Anything not ours is never touched.
//
// Requests:
//   nightlight.state                      -> the section below, plus screens: [{device, name, hdr, gamma: ok|readable|refused|ignored|none}]
//   nightlight.set {on?, strength?, schedule?: off|sun|hours, from?: "21:00", to?: "07:00", fade?: ms (checks)}
//                                         -> {done: [what changed], nightLight: section}; test mode: {dry: true, would, nightLight}
//   For Sandbox checks: nightlight.ramp (each screen's colour table, read only), nightlight.try {how: gamma|filter, strength} or
//   {off: true} (one way at once, no fade), nightlight.windows (Windows' own night light class, made in the shell: does it work?).
//   Pure helpers for checks (they never touch the PC): nightlight.tint {strength} -> {kelvin, r, g, b};
//   nightlight.sun {lat, lon, date, offset} -> {sunset, sunrise}; nightlight.plan {schedule, from, to, now, sunset?, sunrise?} ->
//   {on, next, nextOn}; nightlight.blob {kind: settings|state, hex, on?, strength?, schedule?, from?, to?} -> {hex, read}
//   (rebuilds Windows' record the way the shell writes it); nightlight.read {kind, hex} -> what Windows' record says.
// Section (quick.state's nightLight, and quick.changed what=nightLight, told by Quick.cs within 4 seconds of a change):
//   {on, strength 0-100, kelvin, schedule, from, to, sunset, sunrise, next: {at, on}, how: gamma|filter|none, level 0-1 (how warm
//    the screens are right now, mid-fade), fading, limit (the warmest Windows allows here, or null), why (plain words, or null),
//    windows: {on} (what Windows' own record says), open: "ms-settings:nightlight"}
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32;

class NightLight : IShellPart {
    public string Name { get { return "nightlight"; } }
    public static NightLight Current;
    ShellContext ctx; NLChoice want = new NLChoice(); readonly object gate = new object();
    System.Windows.Forms.Timer schedule; Thread fader; volatile bool stopping;
    double level, from, goal; DateTime fadeAt; double fadeMs; /* level: 0 normal colours, 1 the full tint; fading from "from" to "goal" */
    double[] tint = { 1, 1, 1 }; int? limit; string how = "gamma", why; bool hdr, filterOn;
    readonly Dictionary<string, ushort[]> original = new Dictionary<string, ushort[]>(); /* each screen's own table, before we touched it */
    bool touched; /* the screens' colours were ever changed by us */

    public class NLChoice { public bool on; public int strength = 48; public string schedule = "off", from = "21:00", to = "07:00"; public bool fromWindows; }
    string File_ { get { return Path.Combine(Core.Dir, ctx.Test ? "nightlight-test" + Core.TestId + ".json" : "nightlight.json"); } }

    public void Start(ShellContext c) {
        ctx = c; Current = this;
        NLChoice saved = null; try { if (File.Exists(File_)) saved = Core.Json.Deserialize<NLChoice>(File.ReadAllText(File_)); } catch { }
        want = saved ?? FromWindows(); Clean(want);
        var plan = Plan(DateTime.Now); if (want.schedule != "off") want.on = plan.on; /* at sign-in the schedule says, as Windows does */
        lastPlan = plan.on; planKnown = true; /* so the next boundary is seen as one */
        /* the screens are read off the desktop's thread, and only once sign-in has settled (reading every screen's modes takes a moment)
           unless night light is on now: then at once, and it warms quickly (no minute-long surprise at sign-in) */
        System.Threading.Tasks.Task.Delay(want.on ? 0 : 8000).ContinueWith(_ => { if (shownAt == DateTime.MinValue) ReadScreens(); }).ContinueWith(_ => ctx.Post(() => { if (!ctx.Test && want.on) Fade(1, 2500); }));
        schedule = new System.Windows.Forms.Timer(); schedule.Tick += (s, e) => Tick(); Arm();
        c.HookMessage.Add(Message);
    }
    public void Stop() {
        stopping = true; if (schedule != null) schedule.Stop();
        var f = fader; if (f != null) f.Join(500);
        if (!ctx.Test && touched) { lock (gate) { level = goal = from = 0; } ApplyNow(0); Filter(null); } /* handing over: the screens' own colours back at once */
        if (Current == this) Current = null;
    }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "nightlight.state": answer = State(true); return true;
            case "nightlight.set": answer = Set(q); return true;
            case "nightlight.ramp": answer = Ramps(); return true; /* each screen's colour table now, read only (checks) */
            case "nightlight.try": answer = Try(q); return true;
            case "nightlight.windows": answer = HostWindows(); return true;
            case "nightlight.tint": { var k = Kelvin((int)Q.L(q, "strength")); var t = Tint(k); answer = new { kelvin = k, r = Math.Round(t[0], 4), g = Math.Round(t[1], 4), b = Math.Round(t[2], 4) }; return true; }
            case "nightlight.sun": {
                double set, rise; var d = DateTime.Parse(Q.S(q, "date")); var ok = Sun(d, Dbl(q, "lat"), Dbl(q, "lon"), Dbl(q, "offset"), out rise, out set);
                answer = new { sunrise = ok ? Hm(rise) : null, sunset = ok ? Hm(set) : null }; return true;
            }
            case "nightlight.plan": {
                var c = new NLChoice { schedule = Q.S(q, "schedule"), from = Q.S(q, "from") == "" ? "21:00" : Q.S(q, "from"), to = Q.S(q, "to") == "" ? "07:00" : Q.S(q, "to") };
                var p = PlanFor(c, DateTime.Parse(Q.S(q, "now")), Q.S(q, "sunset"), Q.S(q, "sunrise"));
                answer = new { on = p.on, next = p.next.HasValue ? p.next.Value.ToString("s") : null, nextOn = p.nextOn }; return true;
            }
            case "nightlight.read": { var b = Hex(Q.S(q, "hex")); answer = Q.S(q, "kind") == "state" ? (object)new { on = NLBlob.ReadState(b) } : NLBlob.ReadSettings(b); return true; }
            case "nightlight.blob": {
                var b = Hex(Q.S(q, "hex")); var kind = Q.S(q, "kind"); byte[] o;
                if (kind == "state") o = NLBlob.State(b, Q.B(q, "on"), 1700000000);
                else { var s = NLBlob.ReadSettings(b) ?? new NLBlob.Read { strength = 48, schedule = "off", from = "21:00", to = "07:00" }; var c = new NLChoice { strength = q.ContainsKey("strength") ? (int)Q.L(q, "strength") : s.strength, schedule = q.ContainsKey("schedule") ? Q.S(q, "schedule") : s.schedule, from = q.ContainsKey("from") ? Q.S(q, "from") : s.from, to = q.ContainsKey("to") ? Q.S(q, "to") : s.to }; o = NLBlob.Settings(b, c, 1700000000); }
                answer = new { hex = string.Join(" ", o.Select(x => x.ToString("X2"))), read = kind == "state" ? (object)new { on = NLBlob.ReadState(o) } : NLBlob.ReadSettings(o) }; return true;
            }
        }
        return false;
    }
    static double Dbl(Dictionary<string, object> q, string k) { return q.ContainsKey(k) && q[k] != null ? Convert.ToDouble(q[k], System.Globalization.CultureInfo.InvariantCulture) : 0; }
    static byte[] Hex(string h) { h = new string((h ?? "").Where(Uri.IsHexDigit).ToArray()); var b = new byte[h.Length / 2]; for (int i = 0; i < b.Length; i++) b[i] = Convert.ToByte(h.Substring(i * 2, 2), 16); return b; }

    // ---- what the screen is told

    /// The section for quick settings (Quick.cs asks for it every 4 seconds: it must be quick). Before the part has started (or if it
    /// could not), Windows' own record is read instead, as before.
    public static Dictionary<string, object> Section() { var n = Current; return n == null ? QuickPower.NightLight() : n.State(false); }

    Dictionary<string, object> State(bool screens) {
        var p = Plan(DateTime.Now); double lv; bool fading; lock (gate) { lv = level; fading = fader != null && fader.IsAlive; }
        var sun = SunToday(DateTime.Now);
        var d = new Dictionary<string, object> {
            { "on", want.on }, { "strength", want.strength }, { "kelvin", Kelvin(want.strength) }, { "schedule", want.schedule }, { "from", want.from }, { "to", want.to },
            { "sunset", sun == null ? null : sun[1] }, { "sunrise", sun == null ? null : sun[0] }, { "sunFrom", WhereFrom },
            { "next", p.next.HasValue && want.schedule != "off" ? new Dictionary<string, object> { { "at", p.next.Value.ToString("s") }, { "on", p.nextOn } } : null },
            { "how", how }, { "level", Math.Round(lv, 3) }, { "fading", fading }, { "limit", limit }, { "why", why }, { "hdr", hdr },
            { "windows", new Dictionary<string, object> { { "on", QuickPower.NightLight()["on"] } } }, { "test", ctx.Test }, { "open", "ms-settings:nightlight" },
        };
        if (screens) { if (shownAt == DateTime.MinValue) ReadScreens(); d["screens"] = Screens(); d["how"] = how; d["why"] = why; d["hdr"] = hdr; }
        return d;
    }

    object Set(Dictionary<string, object> q) {
        var c = new NLChoice { on = want.on, strength = want.strength, schedule = want.schedule, from = want.from, to = want.to };
        var done = new List<string>();
        if (q.ContainsKey("on")) { if (!(q["on"] is bool)) throw new InvalidOperationException("on is true or false."); if ((bool)q["on"] != c.on) { c.on = (bool)q["on"]; done.Add("on"); } }
        if (q.ContainsKey("strength")) { var o = q["strength"]; if (!(o is int || o is long || o is decimal || o is double)) throw new InvalidOperationException("strength is a number from 0 to 100."); var v = Convert.ToDouble(o); if (double.IsNaN(v) || v < 0 || v > 100) throw new InvalidOperationException("strength is a number from 0 to 100."); var s = (int)Math.Round(v); if (s != c.strength) { c.strength = s; done.Add("strength"); } }
        if (q.ContainsKey("schedule")) { var s = Q.S(q, "schedule"); if (s != "off" && s != "sun" && s != "hours") throw new InvalidOperationException("schedule is off, sun (sunset to sunrise) or hours."); if (s != c.schedule) { c.schedule = s; done.Add("schedule"); } }
        foreach (var k in new[] { "from", "to" }) if (q.ContainsKey(k)) { var t = Q.S(q, k); if (Minutes(t) < 0) throw new InvalidOperationException(k + " is a time like 21:00."); t = Hm(Minutes(t)); if (k == "from" ? t != c.from : t != c.to) { if (k == "from") c.from = t; else c.to = t; done.Add(k); } }
        if (done.Contains("schedule") || (done.Contains("from") || done.Contains("to")) && c.schedule == "hours") if (!done.Contains("on")) c.on = PlanFor(c, DateTime.Now, null, null).on; /* a new schedule takes over now, as in Settings */
        if (ctx.Test) {
            var would = new Dictionary<string, object> { { "on", c.on }, { "strength", c.strength }, { "kelvin", Kelvin(c.strength) }, { "schedule", c.schedule }, { "from", c.from }, { "to", c.to } };
            return new { dry = true, would, changes = done, nightLight = State(false) };
        }
        var wasOn = want.on; var wasStrength = want.strength; want = c; want.fromWindows = false; lastPlan = Plan(DateTime.Now).on; planKnown = true; Save(); Arm();
        var ms = q.ContainsKey("fade") ? Math.Max(0, Math.Min(60000, (double)Q.L(q, "fade"))) : 60000; /* fade: shorter, for checks */
        if (want.on != wasOn) Fade(want.on ? 1 : 0, ms); /* a minute, as Windows does */
        else if (want.on && want.strength != wasStrength) Retint(350);
        ToWindows();
        return new { done, nightLight = State(false) };
    }

    void Save() { try { Directory.CreateDirectory(Core.Dir); File.WriteAllText(File_, Core.Json.Serialize(want)); } catch (Exception x) { Core.Log("night light: could not save: " + x.Message); } }
    static void Clean(NLChoice c) {
        c.strength = Math.Max(0, Math.Min(100, c.strength)); if (c.schedule != "sun" && c.schedule != "hours") c.schedule = "off";
        if (Minutes(c.from) < 0) c.from = "21:00"; if (Minutes(c.to) < 0) c.to = "07:00";
    }

    // ---- the schedule: one timer, set for the next change (at most 10 minutes ahead, so a clock change is seen soon)

    void Arm() {
        if (schedule == null || stopping) return; schedule.Stop();
        if (want.schedule == "off") return;
        var p = Plan(DateTime.Now); var ms = p.next.HasValue ? (p.next.Value - DateTime.Now).TotalMilliseconds + 500 : 600000;
        schedule.Interval = (int)Math.Max(1000, Math.Min(600000, ms)); schedule.Start();
    }
    bool lastPlan; bool planKnown;
    void Tick() {
        if (stopping) return;
        var p = Plan(DateTime.Now);
        if (!planKnown || p.on != lastPlan) { /* a boundary passed: the schedule turns it on or off, as Windows does */
            if (planKnown && want.schedule != "off" && want.on != p.on) {
                want.on = p.on; Save();
                if (!ctx.Test) { Fade(want.on ? 1 : 0, 60000); ToWindows(); }
            }
            lastPlan = p.on; planKnown = true;
        }
        Arm();
    }

    public class PlanAt { public bool on; public DateTime? next; public bool nextOn; }
    PlanAt Plan(DateTime now) { return PlanFor(want, now, null, null); }

    /// Whether the schedule says night light is on at "now", and when it next changes. sunset/sunrise: given (checks), or worked out.
    public static PlanAt PlanFor(NLChoice c, DateTime now, string sunset, string sunrise) {
        var r = new PlanAt(); if (c.schedule != "sun" && c.schedule != "hours") return r;
        var spans = new List<DateTime[]>();
        for (int d = -1; d <= 1; d++) {
            var day = now.Date.AddDays(d); int start, end;
            if (c.schedule == "hours") { start = Minutes(c.from); end = Minutes(c.to); }
            else if (!string.IsNullOrEmpty(sunset)) { start = Minutes(sunset); end = Minutes(sunrise); }
            else { var a = SunFor(day); var b = SunFor(day.AddDays(1)); if (a == null || b == null) { start = Minutes(c.from); end = Minutes(c.to); } else { start = Minutes(a[1]); end = Minutes(b[0]); } }
            if (start < 0 || end < 0 || start == end) continue;
            var on = day.AddMinutes(start); var off = (end > start ? day : day.AddDays(1)).AddMinutes(end);
            spans.Add(new[] { on, off });
        }
        r.on = spans.Any(s => now >= s[0] && now < s[1]);
        var edges = spans.SelectMany(s => new[] { new { at = s[0], on = true }, new { at = s[1], on = false } }).Where(e => e.at > now).OrderBy(e => e.at).FirstOrDefault();
        if (edges != null) { r.next = edges.at; r.nextOn = edges.on; }
        return r;
    }

    // ---- sunset and sunrise, from your region (Windows' country setting: no location permission needed) and your time zone

    static string[] SunToday(DateTime now) { return SunFor(now.Date); }
    static readonly Dictionary<DateTime, string[]> sunDays = new Dictionary<DateTime, string[]>();
    /// {sunrise, sunset} for that day, as "HH:mm" local time, or null where the sun doesn't rise or set that day.
    static string[] SunFor(DateTime day) {
        lock (sunDays) {
            string[] v; if (sunDays.TryGetValue(day, out v)) return v;
            double lat, lon; Where(out lat, out lon); double rise, set;
            var off = TimeZoneInfo.Local.GetUtcOffset(day.AddHours(12)).TotalHours;
            v = Sun(day, lat, lon, off, out rise, out set) ? new[] { Hm(rise), Hm(set) } : null;
            if (sunDays.Count > 8) sunDays.Clear(); sunDays[day] = v; return v;
        }
    }
    static double wLat = double.NaN, wLon; public static string WhereFrom = "";
    /// Roughly where you are, with no location permission: your time zone's main city (a zone says a lot about when the sun sets on
    /// your clock: "Canada Central" is Regina, not the middle of Canada), else your country's middle (Windows' region setting), else
    /// your time zone's own longitude.
    static void Where(out double lat, out double lon) {
        if (double.IsNaN(wLat)) {
            double a = double.NaN, o = double.NaN; var zone = TimeZoneInfo.Local;
            foreach (var e in ZONES.Split(';')) { var kv = e.Split('='); if (kv.Length == 2 && kv[0] == zone.Id) { var ll = kv[1].Split(','); a = double.Parse(ll[0], System.Globalization.CultureInfo.InvariantCulture); o = double.Parse(ll[1], System.Globalization.CultureInfo.InvariantCulture); WhereFrom = "time zone"; } }
            if (double.IsNaN(a)) try { var id = GetUserGeoID(16 /* GEOCLASS_NATION */); a = Geo(id, 2); o = Geo(id, 3); WhereFrom = "region"; if (Math.Abs(o - zone.BaseUtcOffset.TotalHours * 15) > 15) o = zone.BaseUtcOffset.TotalHours * 15; } catch { }
            if (double.IsNaN(a) || double.IsNaN(o)) { a = 45; o = zone.BaseUtcOffset.TotalHours * 15; WhereFrom = "guess"; }
            wLat = a; wLon = o;
        }
        lat = wLat; lon = wLon;
    }
    /// Each Windows time zone's main city (latitude, longitude).
    const string ZONES = "UTC-11=-14.3,-170.7;Aleutian Standard Time=51.9,-176.6;Hawaiian Standard Time=21.3,-157.9;Marquesas Standard Time=-9,-139.5;Alaskan Standard Time=61.2,-149.9;UTC-09=-23.1,-134.9;" +
        "British Columbia Standard Time=55.8,-120.2;Pacific Standard Time (Mexico)=32.5,-117;UTC-08=-25.1,-130.1;Pacific Standard Time=34.05,-118.24;Alberta Standard Time=53.5,-113.5;US Mountain Standard Time=33.45,-112.07;" +
        "Mountain Standard Time (Mexico)=23.2,-106.4;Mountain Standard Time=39.74,-104.99;Yukon Standard Time=60.7,-135.1;Manitoba Standard Time=49.9,-97.1;Central America Standard Time=14.6,-90.5;Central Standard Time=41.88,-87.63;" +
        "Easter Island Standard Time=-27.1,-109.4;Central Standard Time (Mexico)=19.43,-99.13;Canada Central Standard Time=50.45,-104.6;SA Pacific Standard Time=4.71,-74.07;Eastern Standard Time (Mexico)=21.16,-86.85;" +
        "Eastern Standard Time=40.71,-74;Haiti Standard Time=18.54,-72.34;Cuba Standard Time=23.11,-82.37;US Eastern Standard Time=39.77,-86.16;Turks And Caicos Standard Time=21.46,-71.14;Atlantic Standard Time=44.65,-63.57;" +
        "Venezuela Standard Time=10.48,-66.9;Central Brazilian Standard Time=-15.6,-56.1;SA Western Standard Time=-16.5,-68.15;Pacific SA Standard Time=-33.45,-70.67;Newfoundland Standard Time=47.56,-52.71;" +
        "Tocantins Standard Time=-10.2,-48.3;Paraguay Standard Time=-25.26,-57.58;E. South America Standard Time=-23.55,-46.63;SA Eastern Standard Time=4.92,-52.3;Argentina Standard Time=-34.6,-58.38;" +
        "Montevideo Standard Time=-34.9,-56.16;Magallanes Standard Time=-53.16,-70.9;Saint Pierre Standard Time=46.78,-56.18;Bahia Standard Time=-12.97,-38.5;UTC-02=-54.3,-36.5;Greenland Standard Time=64.18,-51.7;" +
        "Azores Standard Time=37.74,-25.67;Cape Verde Standard Time=14.93,-23.51;Morocco Standard Time=33.57,-7.59;GMT Standard Time=51.5,-0.13;Greenwich Standard Time=64.15,-21.94;Sao Tome Standard Time=0.34,6.73;" +
        "W. Europe Standard Time=52.52,13.4;Central Europe Standard Time=47.5,19.04;Romance Standard Time=48.86,2.35;Central European Standard Time=52.23,21.01;W. Central Africa Standard Time=6.52,3.38;" +
        "GTB Standard Time=44.43,26.1;Middle East Standard Time=33.89,35.5;Egypt Standard Time=30.04,31.24;E. Europe Standard Time=47,28.86;West Bank Standard Time=31.53,35.1;South Africa Standard Time=-26.2,28.05;" +
        "FLE Standard Time=50.45,30.52;Israel Standard Time=31.77,35.21;South Sudan Standard Time=4.86,31.57;Kaliningrad Standard Time=54.71,20.51;Sudan Standard Time=15.5,32.56;Libya Standard Time=32.89,13.19;" +
        "Namibia Standard Time=-22.56,17.08;Jordan Standard Time=31.95,35.93;Arabic Standard Time=33.31,44.36;Syria Standard Time=33.51,36.29;Turkey Standard Time=41,28.98;Arab Standard Time=24.71,46.68;" +
        "Belarus Standard Time=53.9,27.56;Russian Standard Time=55.76,37.62;E. Africa Standard Time=-1.29,36.82;Volgograd Standard Time=48.7,44.5;Iran Standard Time=35.69,51.39;Arabian Standard Time=25.2,55.27;" +
        "Astrakhan Standard Time=46.35,48.04;Azerbaijan Standard Time=40.41,49.87;Russia Time Zone 3=53.2,50.15;Mauritius Standard Time=-20.16,57.5;Saratov Standard Time=51.53,46.03;Georgian Standard Time=41.72,44.79;" +
        "Caucasus Standard Time=40.18,44.51;Afghanistan Standard Time=34.56,69.21;West Asia Standard Time=41.3,69.24;Qyzylorda Standard Time=44.85,65.5;Ekaterinburg Standard Time=56.84,60.6;Pakistan Standard Time=31.55,74.34;" +
        "India Standard Time=28.61,77.21;Sri Lanka Standard Time=6.93,79.86;Nepal Standard Time=27.72,85.32;Central Asia Standard Time=43.24,76.9;Bangladesh Standard Time=23.81,90.41;Omsk Standard Time=54.99,73.37;" +
        "Myanmar Standard Time=16.87,96.2;SE Asia Standard Time=13.76,100.5;Altai Standard Time=53.35,83.78;W. Mongolia Standard Time=48,91.64;North Asia Standard Time=56.01,92.89;N. Central Asia Standard Time=55.03,82.92;" +
        "Tomsk Standard Time=56.5,84.97;China Standard Time=39.9,116.4;North Asia East Standard Time=52.29,104.3;Singapore Standard Time=1.35,103.82;W. Australia Standard Time=-31.95,115.86;Taipei Standard Time=25.03,121.56;" +
        "Ulaanbaatar Standard Time=47.89,106.9;Aus Central W. Standard Time=-31.7,128.9;Transbaikal Standard Time=52.03,113.5;Tokyo Standard Time=35.68,139.69;North Korea Standard Time=39.04,125.76;Korea Standard Time=37.57,126.98;" +
        "Yakutsk Standard Time=62.03,129.73;Cen. Australia Standard Time=-34.93,138.6;AUS Central Standard Time=-12.46,130.84;E. Australia Standard Time=-27.47,153.03;AUS Eastern Standard Time=-33.87,151.21;" +
        "West Pacific Standard Time=-9.44,147.18;Tasmania Standard Time=-42.88,147.33;Vladivostok Standard Time=43.12,131.89;Lord Howe Standard Time=-31.55,159.08;Bougainville Standard Time=-6.23,155.57;" +
        "Russia Time Zone 10=67.45,153.7;Magadan Standard Time=59.56,150.8;Norfolk Standard Time=-29.04,167.95;Sakhalin Standard Time=46.96,142.73;Central Pacific Standard Time=-9.43,159.95;Russia Time Zone 11=53.02,158.65;" +
        "New Zealand Standard Time=-36.85,174.76;UTC+12=1.45,173;Fiji Standard Time=-18.14,178.44;Kamchatka Standard Time=53.02,158.65;Chatham Islands Standard Time=-43.95,-176.56;Tonga Standard Time=-21.14,-175.2;" +
        "Samoa Standard Time=-13.83,-171.76;Line Islands Standard Time=1.87,-157.4";
    static double Geo(int id, int type) { var sb = new StringBuilder(64); return GetGeoInfo(id, type, sb, 64, 0) > 0 ? double.Parse(sb.ToString(), System.Globalization.CultureInfo.InvariantCulture) : double.NaN; }
    [DllImport("kernel32")] static extern int GetUserGeoID(int cls);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern int GetGeoInfo(int id, int type, StringBuilder data, int len, ushort lang);

    /// The sunrise equation (the US Naval Observatory's, as the NOAA gives it): minutes after midnight on that day's local clock.
    public static bool Sun(DateTime day, double lat, double lon, double offset, out double rise, out double set) {
        rise = set = -1; const double Z = 90.833, D = Math.PI / 180; int n = day.DayOfYear; double lh = lon / 15;
        Func<bool, double> at = up => {
            double t = n + ((up ? 6 : 18) - lh) / 24, M = 0.9856 * t - 3.289;
            double L = Norm(M + 1.916 * Math.Sin(M * D) + 0.020 * Math.Sin(2 * M * D) + 282.634, 360);
            double RA = Norm(Math.Atan(0.91764 * Math.Tan(L * D)) / D, 360); RA += Math.Floor(L / 90) * 90 - Math.Floor(RA / 90) * 90; RA /= 15;
            double sd = 0.39782 * Math.Sin(L * D), cd = Math.Cos(Math.Asin(sd));
            double ch = (Math.Cos(Z * D) - sd * Math.Sin(lat * D)) / (cd * Math.Cos(lat * D)); if (ch > 1 || ch < -1) return double.NaN;
            double H = (up ? 360 - Math.Acos(ch) / D : Math.Acos(ch) / D) / 15, T = H + RA - 0.06571 * t - 6.622;
            return Norm(Norm(T - lh, 24) + offset, 24) * 60;
        };
        var r = at(true); var s = at(false); if (double.IsNaN(r) || double.IsNaN(s)) return false; rise = r; set = s; return true;
    }
    static double Norm(double v, double m) { v %= m; return v < 0 ? v + m : v; }
    public static int Minutes(string hm) { if (string.IsNullOrEmpty(hm)) return -1; var p = hm.Split(':'); int h, m; if (p.Length != 2 || !int.TryParse(p[0], out h) || !int.TryParse(p[1], out m) || h < 0 || h > 23 || m < 0 || m > 59) return -1; return h * 60 + m; }
    static string Hm(double minutes) { var m = ((int)Math.Round(minutes) % 1440 + 1440) % 1440; return (m / 60).ToString("00") + ":" + (m % 60).ToString("00"); }

    // ---- the colour: strength to warmth to a tint for red, green and blue

    /// Settings' slider: 0 is no change (6500 K, daylight), 100 the warmest (1200 K), as Windows' own.
    public static int Kelvin(int strength) { return 6500 - Math.Max(0, Math.Min(100, strength)) * 53; }
    /// How much of red, green and blue a light of that colour has, next to daylight (6500 K is 1, 1, 1). Tanner Helland's fit to the
    /// black-body colours.
    public static double[] Tint(int kelvin) {
        Func<double, double[]> rgb = k => {
            double t = k / 100.0, r, g, b;
            r = t <= 66 ? 255 : 329.698727446 * Math.Pow(t - 60, -0.1332047592);
            g = t <= 66 ? 99.4708025861 * Math.Log(t) - 161.1195681661 : 288.1221695283 * Math.Pow(t - 60, -0.0755148492);
            b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.Log(t - 10) - 305.0447927307;
            return new[] { Clamp(r / 255), Clamp(g / 255), Clamp(b / 255) };
        };
        var day = rgb(6500); var c = rgb(kelvin);
        return new[] { Clamp(c[0] / day[0]), Clamp(c[1] / day[1]), Clamp(c[2] / day[2]) };
    }
    static double Clamp(double v) { return double.IsNaN(v) ? 0 : Math.Max(0, Math.Min(1, v)); }

    // ---- fading: a thread of its own that runs only while the colour is moving

    void Fade(double to, double ms) {
        if (ctx.Test) return; if (shownAt == DateTime.MinValue) ReadScreens();
        tint = Tint(Kelvin(limit.HasValue ? Math.Min(want.strength, limit.Value) : want.strength));
        lock (gate) { from = level; goal = to; fadeAt = DateTime.UtcNow; fadeMs = Math.Max(1, ms * Math.Abs(to - level)); } /* part of the way: part of the time */
        Run();
    }
    /// A new strength while on: the tint glides to it (the level stays full).
    double[] tintFrom; DateTime tintAt; double tintMs; double[] tintTo;
    void Retint(double ms) {
        if (ctx.Test) return;
        lock (gate) { tintFrom = tint; tintTo = Tint(Kelvin(limit.HasValue ? Math.Min(want.strength, limit.Value) : want.strength)); tintAt = DateTime.UtcNow; tintMs = ms; }
        Run();
    }
    void Run() {
        lock (gate) { if (fader != null && fader.IsAlive) return; fader = new Thread(Loop) { IsBackground = true, Name = "night light" }; fader.Start(); }
    }
    void Loop() {
        try {
            while (!stopping) {
                double[] m; bool more; double lv;
                lock (gate) {
                    var t = Math.Min(1, (DateTime.UtcNow - fadeAt).TotalMilliseconds / fadeMs); var e = t * t * (3 - 2 * t); /* eases in and out */
                    level = from + (goal - from) * e; more = t < 1;
                    if (tintTo != null) {
                        var u = Math.Min(1, (DateTime.UtcNow - tintAt).TotalMilliseconds / tintMs); var f = u * u * (3 - 2 * u); var a = tintFrom;
                        tint = new[] { a[0] + (tintTo[0] - a[0]) * f, a[1] + (tintTo[1] - a[1]) * f, a[2] + (tintTo[2] - a[2]) * f };
                        if (u >= 1) tintTo = null; else more = true;
                    }
                    m = Mix(level); lv = level; touched = true;
                }
                ApplyMix(m);
                if (!more) break;
                Thread.Sleep(fadeMs > 5000 && lv > 0 && lv < 1 ? 50 : 16); /* 20 steps a second over a minute (each far too small to see), smoother for quick ones */
            }
        } catch (Exception x) { Core.Log("night light fade: " + x.Message); }
    }
    /// The multipliers at a level: 1 (no change) at 0, the tint at 1.
    double[] Mix(double lv) { return new[] { 1 - lv * (1 - tint[0]), 1 - lv * (1 - tint[1]), 1 - lv * (1 - tint[2]) }; }
    void ApplyNow(double lv) { ApplyMix(Mix(lv)); }

    // ---- the screens

    class Shown { public string device, name; public bool hdr; public string gamma; }
    List<Shown> shown = new List<Shown>(); DateTime shownAt = DateTime.MinValue;
    void ReadScreens() {
        var list = new List<Shown>();
        try {
            var hd = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase); var names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            try { foreach (var s in WinDisplay.Read()) { if (s.gdi == null) continue; hd[s.gdi] = hd.ContainsKey(s.gdi) && hd[s.gdi] || s.hdrOn; names[s.gdi] = s.name; } } catch { }
            foreach (var s in System.Windows.Forms.Screen.AllScreens) {
                bool h; hd.TryGetValue(s.DeviceName, out h); string n; names.TryGetValue(s.DeviceName, out n);
                var r = new ushort[768]; var dc = CreateDC(null, s.DeviceName, null, IntPtr.Zero); bool ok = false;
                if (dc != IntPtr.Zero) { try { ok = GetDeviceGammaRamp(dc, r); } finally { DeleteDC(dc); } }
                if (ok && !original.ContainsKey(s.DeviceName)) original[s.DeviceName] = Warm(r) ? Identity() : r; /* a table we left warm (a crash) is never kept as "its own" */
                list.Add(new Shown { device = s.DeviceName, name = n ?? s.DeviceName, hdr = h, gamma = h ? "ignored" : ok ? "readable" : "none" });
            }
        } catch (Exception x) { Core.Log("night light screens: " + x.Message); }
        shown = list; hdr = list.Any(x => x.hdr); shownAt = DateTime.UtcNow;
        how = hdr ? "filter" : list.Any(x => x.gamma != "none") ? "gamma" : "filter";
        why = hdr ? "HDR is on" + (list.Count > 1 ? " for a screen" : "") + ", and Windows ignores colour tables in HDR, so night light uses Windows' colour filter instead (the whole desktop)." : how == "filter" ? "This screen's driver has no colour table, so night light uses Windows' colour filter instead." : null;
    }
    /// A table that is already warm (blue lower than red at the top): ours from before, or Windows' own night light.
    static bool Warm(ushort[] r) { return r[512 + 255] + 2000 < r[255]; }
    static ushort[] Identity() { var r = new ushort[768]; for (int i = 0; i < 256; i++) r[i] = r[256 + i] = r[512 + i] = (ushort)(i * 257); return r; }
    List<object> Screens() { return shown.Select(s => (object)new Dictionary<string, object> { { "device", s.device }, { "name", s.name }, { "hdr", s.hdr }, { "gamma", s.gamma } }).ToList(); }

    void ApplyMix(double[] m) {
        if (ctx.Test) return;
        if (how == "filter") { var none = m[0] > 0.999 && m[1] > 0.999 && m[2] > 0.999; ctx.Post(() => Filter(none ? null : m)); return; }
        foreach (var s in shown) {
            if (s.gamma == "none") continue;
            ushort[] o; if (!original.TryGetValue(s.device, out o)) o = Identity();
            var r = new ushort[768]; for (int c = 0; c < 3; c++) for (int i = 0; i < 256; i++) r[c * 256 + i] = (ushort)Math.Round(o[c * 256 + i] * m[c]);
            var dc = CreateDC(null, s.device, null, IntPtr.Zero); if (dc == IntPtr.Zero) continue;
            try {
                if (SetDeviceGammaRamp(dc, r)) { s.gamma = "ok"; continue; }
                s.gamma = "refused";
                /* too far from normal for this PC: the warmest Windows allows, found once, then kept */
                for (int lim = want.strength - 5; lim >= 0; lim -= 5) {
                    var t = Tint(Kelvin(lim)); var lv = level; var mm = new[] { 1 - lv * (1 - t[0]), 1 - lv * (1 - t[1]), 1 - lv * (1 - t[2]) };
                    for (int c = 0; c < 3; c++) for (int i = 0; i < 256; i++) r[c * 256 + i] = (ushort)Math.Round(o[c * 256 + i] * mm[c]);
                    if (SetDeviceGammaRamp(dc, r)) { s.gamma = "ok"; limit = lim; tint = t; why = "Windows allows night light up to " + lim + "% strength on this PC."; break; }
                }
            } finally { DeleteDC(dc); }
        }
    }

    /// Windows' colour filter for the whole desktop (the Magnification API's colour effect): used in HDR.
    void Filter(double[] m) {
        try {
            if (m == null) { if (filterOn) { MagUninitialize(); filterOn = false; } return; }
            if (!filterOn) { if (!MagInitialize()) { why = "Windows' colour filter would not start."; return; } filterOn = true; }
            var e = new float[25]; e[0] = (float)m[0]; e[6] = (float)m[1]; e[12] = (float)m[2]; e[18] = 1; e[24] = 1;
            if (!MagSetFullscreenColorEffect(e)) why = "Windows' colour filter would not take the change.";
        } catch (Exception x) { Core.Log("night light filter: " + x.Message); }
    }

    IntPtr? Message(uint m, IntPtr w, IntPtr l) {
        if (m == 0x7E /* WM_DISPLAYCHANGE */ || m == 0x218 /* WM_POWERBROADCAST */ && (w.ToInt64() == 0x12 || w.ToInt64() == 7) /* resumed */) {
            ctx.Post(() => { ReadScreens(); if (!ctx.Test && level > 0) ApplyNow(level); Tick(); });
        }
        if (m == 0x1A /* WM_SETTINGCHANGE */ && l != IntPtr.Zero && Marshal.PtrToStringUni(l) == "intl") { lock (sunDays) sunDays.Clear(); wLat = double.NaN; }
        return null;
    }

    // ---- for checks in Windows Sandbox: what each way really does there

    List<object> Ramps() {
        var l = new List<object>();
        foreach (var sc in System.Windows.Forms.Screen.AllScreens) {
            var r = new ushort[768]; var dc = CreateDC(null, sc.DeviceName, null, IntPtr.Zero); bool ok = false;
            if (dc != IntPtr.Zero) try { ok = GetDeviceGammaRamp(dc, r); } finally { DeleteDC(dc); }
            l.Add(new Dictionary<string, object> { { "device", sc.DeviceName }, { "read", ok }, { "r", ok ? (object)(int)r[255] : null }, { "g", ok ? (object)(int)r[511] : null }, { "b", ok ? (object)(int)r[767] : null }, { "mid", ok ? (object)(int)r[128] : null } });
        }
        return l;
    }
    /// Applies one way at once (no fade): gamma (the colour tables) or filter (Windows' colour filter), or off. Says what Windows did.
    object Try(Dictionary<string, object> q) {
        var way = Q.S(q, "how"); var off = Q.B(q, "off"); var t = Tint(Kelvin(q.ContainsKey("strength") ? (int)Q.L(q, "strength") : 60)); var m = off ? new double[] { 1, 1, 1 } : t;
        if (ctx.Test) return new { dry = true, would = off ? "off" : way };
        touched = true;
        if (way == "filter" || off) { Filter(off ? null : m); }
        var set = new List<object>();
        if (way == "gamma" || off) foreach (var sc in shown) {
            ushort[] o; if (!original.TryGetValue(sc.device, out o)) o = Identity();
            var r = new ushort[768]; for (int c = 0; c < 3; c++) for (int i = 0; i < 256; i++) r[c * 256 + i] = (ushort)Math.Round(o[c * 256 + i] * m[c]);
            var dc = CreateDC(null, sc.device, null, IntPtr.Zero); bool ok = false; int err = 0;
            if (dc != IntPtr.Zero) try { ok = SetDeviceGammaRamp(dc, r); if (!ok) err = Marshal.GetLastWin32Error(); } finally { DeleteDC(dc); }
            set.Add(new { device = sc.device, ok, err, wantB = (int)r[767] });
        }
        float[] e = null; if (filterOn) { e = new float[25]; if (!MagGetFullscreenColorEffect(e)) e = null; }
        return new { how = off ? "off" : way, set, ramps = Ramps(), filter = filterOn, effect = e == null ? null : new[] { e[0], e[6], e[12] }, why };
    }
    /// Windows' own night light runs inside Explorer (an in-process Windows class). Try making it here, in the shell, instead:
    /// if Windows' class works without Explorer, its own night light would follow Windows' records. Only ever tried in Sandbox checks.
    object hosted;
    object HostWindows() {
        if (ctx.Test) return new { dry = true, would = "activate Windows.Internal.Shell.BlueLightReduction.BlueLightReductionManager" };
        const string cls = "Windows.Internal.Shell.BlueLightReduction.BlueLightReductionManager"; IntPtr hs, inst; int hr;
        hr = WindowsCreateString(cls, cls.Length, out hs); if (hr != 0) return new { ok = false, hr, step = "string" };
        try { hr = RoActivateInstance(hs, out inst); } finally { WindowsDeleteString(hs); }
        if (hr == 0 && inst != IntPtr.Zero) hosted = Marshal.GetObjectForIUnknown(inst);
        return new { ok = hr == 0, hr = "0x" + hr.ToString("X8") };
    }
    [DllImport("combase", CharSet = CharSet.Unicode)] static extern int WindowsCreateString(string s, int len, out IntPtr h);
    [DllImport("combase")] static extern int WindowsDeleteString(IntPtr h);
    [DllImport("combase")] static extern int RoActivateInstance(IntPtr cls, out IntPtr inst);
    [DllImport("magnification")] static extern bool MagGetFullscreenColorEffect([Out] float[] effect);

    // ---- Windows' own record of the choice

    NLChoice FromWindows() {
        var c = new NLChoice { fromWindows = true };
        try {
            var s = NLBlob.ReadSettings(NLBlob.Get(NLBlob.SETTINGS)); if (s != null) { c.strength = s.strength; c.schedule = s.schedule; c.from = s.from; c.to = s.to; }
            var on = QuickPower.NightLight()["on"] as bool?; c.on = on == true;
        } catch { }
        return c;
    }
    /// Writes the choice into Windows' records (never in test mode), so Windows' own night light agrees when Explorer is back.
    void ToWindows() {
        if (ctx.Test) return;
        try {
            var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            foreach (var k in NLBlob.Keys(NLBlob.SETTINGS)) { var b = NLBlob.Get(k); if (b != null && (NLBlob.ReadSettings(b) != null || NLBlob.Empty(b))) NLBlob.Put(k, NLBlob.Settings(b, want, now)); }
            foreach (var k in NLBlob.Keys(NLBlob.STATE)) { var b = NLBlob.Get(k); if (b != null && (NLBlob.ReadState(b) != null || NLBlob.Empty(b))) NLBlob.Put(k, NLBlob.State(b, want.on, now)); }
        } catch (Exception x) { Core.Log("night light: Windows' record not written: " + x.Message); }
    }

    [DllImport("gdi32", CharSet = CharSet.Unicode)] static extern IntPtr CreateDC(string driver, string device, string output, IntPtr mode);
    [DllImport("gdi32")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32")] static extern bool GetDeviceGammaRamp(IntPtr dc, [Out] ushort[] ramp);
    [DllImport("gdi32", SetLastError = true)] static extern bool SetDeviceGammaRamp(IntPtr dc, ushort[] ramp);
    [DllImport("magnification")] static extern bool MagInitialize();
    [DllImport("magnification")] static extern bool MagUninitialize();
    [DllImport("magnification")] static extern bool MagSetFullscreenColorEffect(float[] effect);
}

/// Windows' records of night light (not documented; read the same way by Settings for years): a small tagged binary record in the
/// registry, one for the choice ("settings": the schedule, its hours, the warmth) and one for whether it is on ("state"), each with a
/// time stamp so the newest wins. Writing keeps every part we don't know exactly as it was.
static class NLBlob {
    const string BASE = @"Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\";
    public const string SETTINGS = "windows.data.bluelightreduction.settings", STATE = "windows.data.bluelightreduction.bluelightreductionstate";
    /// Every record of that kind: the account's ("default$") and one per screen in newer Windows ("{id}$...perdevice").
    public static List<string> Keys(string kind) {
        var l = new List<string>();
        try { using (var k = Registry.CurrentUser.OpenSubKey(BASE)) if (k != null) foreach (var n in k.GetSubKeyNames()) { if (n == "default$" + kind) l.Add(n + "\\" + kind); else if (n.EndsWith("$" + kind + "perdevice", StringComparison.OrdinalIgnoreCase)) l.Add(n + "\\" + kind + "perdevice"); } } catch { }
        return l;
    }
    public static byte[] Get(string kind) {
        var key = kind.Contains("\\") ? kind : "default$" + kind + "\\" + kind;
        try { using (var k = Registry.CurrentUser.OpenSubKey(BASE + key)) return k == null ? null : k.GetValue("Data") as byte[]; } catch { return null; }
    }
    public static void Put(string key, byte[] b) { using (var k = Registry.CurrentUser.OpenSubKey(BASE + key, true)) if (k != null) k.SetValue("Data", b, RegistryValueKind.Binary); }

    /// The record is: 43 42 01 00 | 0A 02 01 00 | 2A 06 <time, varint> | 2A 2B 0E <length> | <inner record> | 00 00 00 00.
    class Parts { public byte[] head; public byte[] inner; public byte[] tail; }
    static Parts Split(byte[] b) {
        if (b == null || b.Length < 20 || b[0] != 0x43 || b[1] != 0x42) return null;
        int i = 4; if (b[i] != 0x0A) return null; i += 4; if (b[i] != 0x2A || b[i + 1] != 0x06) return null; i += 2;
        while (i < b.Length && (b[i] & 0x80) != 0) i++; i++;
        if (i + 4 > b.Length || b[i] != 0x2A || b[i + 1] != 0x2B || b[i + 2] != 0x0E) return null; i += 3;
        int len = 0, sh = 0, at = i; while (i < b.Length) { len |= (b[i] & 0x7F) << sh; sh += 7; if ((b[i++] & 0x80) == 0) break; }
        if (i + len > b.Length) return null;
        return new Parts { head = b.Take(at - 3).ToArray(), inner = b.Skip(i).Take(len).ToArray(), tail = b.Skip(i + len).ToArray() };
    }
    /// Windows' record before night light was ever set: just its header (43 42 01 00 0A 02 01 00) and an empty end. A full one is made.
    public static bool Empty(byte[] b) { return b != null && b.Length >= 8 && b.Length < 20 && b[0] == 0x43 && b[1] == 0x42 && b[2] == 0x01 && b[4] == 0x0A && Split(b) == null; }
    static Parts Fresh(bool state) {
        var head = new byte[] { 0x43, 0x42, 0x01, 0x00, 0x0A, 0x02, 0x01, 0x00 };
        var inner = state ? new List<byte> { 0x43, 0x42, 0x01, 0x00, 0xD0, 0x0A, 0x02, 0xC6, 0x14 }.Concat(Var((ulong)DateTime.UtcNow.ToFileTimeUtc())).Concat(new byte[] { 0x00 }).ToArray()
            : new byte[] { 0x43, 0x42, 0x01, 0x00, 0xCA, 0x14, 0x0E, 0x15, 0x00, 0xCA, 0x1E, 0x0E, 0x07, 0x00, 0xCA, 0x32, 0x00, 0xCA, 0x3C, 0x00, 0x00 };
        return new Parts { head = head, inner = inner, tail = new byte[] { 0x00, 0x00, 0x00 } };
    }
    static byte[] Join(Parts p, long unix) {
        var o = new List<byte>(); o.AddRange(p.head.Take(8)); o.Add(0x2A); o.Add(0x06); o.AddRange(Var((ulong)unix));
        o.Add(0x2A); o.Add(0x2B); o.Add(0x0E); o.AddRange(Var((ulong)p.inner.Length)); o.AddRange(p.inner); o.AddRange(p.tail); return o.ToArray();
    }
    static IEnumerable<byte> Var(ulong v) { var l = new List<byte>(); do { var b = (byte)(v & 0x7F); v >>= 7; if (v != 0) b |= 0x80; l.Add(b); } while (v != 0); return l; }
    static ulong ReadVar(byte[] b, ref int i) { ulong v = 0; int sh = 0; while (i < b.Length) { v |= (ulong)(b[i] & 0x7F) << sh; sh += 7; if ((b[i++] & 0x80) == 0) break; } return v; }

    public class Read { public int strength; public string schedule, from, to; public int kelvin; public bool kelvinSet; }
    /// The choice: schedule (02 01 = on, then C2 0A 00 = sunset to sunrise), from (CA 14), to (CA 1E): 0E <hour> 2E <minute> 00, the
    /// parts left out when 0; the warmth (CF 28 <kelvin, varint>, left out at Windows' default).
    public static Read ReadSettings(byte[] b) {
        var p = Split(b); if (p == null) return null; var x = p.inner; if (x.Length < 4 || x[0] != 0x43 || x[1] != 0x42) return null;
        var r = new Read { schedule = "off", from = "21:00", to = "07:00", kelvin = NightLight.Kelvin(48), strength = 48 }; int i = 4; bool sched = false, sun = false;
        while (i < x.Length) {
            if (x[i] == 0x02 && i + 1 < x.Length && x[i + 1] == 0x01) { sched = true; i += 2; }
            else if (x[i] == 0xC2 && i + 2 < x.Length && x[i + 1] == 0x0A && x[i + 2] == 0x00) { sun = true; i += 3; }
            else if (x[i] == 0xCA && i + 1 < x.Length && (x[i + 1] == 0x14 || x[i + 1] == 0x1E)) { var which = x[i + 1]; i += 2; var t = Time(x, ref i); if (which == 0x14) r.from = t; else r.to = t; }
            else if (x[i] == 0xCF && i + 1 < x.Length && x[i + 1] == 0x28) { i += 2; r.kelvin = (int)ReadVar(x, ref i); r.kelvinSet = true; r.strength = (int)Math.Round((6500 - r.kelvin) / 53.0); }
            else break; /* the rest (Windows' own sunset and sunrise times, and what comes after) is kept as it is */
        }
        r.strength = Math.Max(0, Math.Min(100, r.strength)); r.schedule = !sched ? "off" : sun ? "sun" : "hours"; return r;
    }
    static string Time(byte[] x, ref int i) { int h = 0, m = 0; if (i < x.Length && x[i] == 0x0E) { i++; h = (int)ReadVar(x, ref i); } if (i < x.Length && x[i] == 0x2E) { i++; m = (int)ReadVar(x, ref i); } if (i < x.Length && x[i] == 0x00) i++; return h.ToString("00") + ":" + m.ToString("00"); }
    static IEnumerable<byte> TimeBytes(string hm) { var mins = NightLight.Minutes(hm); int h = mins / 60, m = mins % 60; var l = new List<byte>(); if (h > 0) { l.Add(0x0E); l.AddRange(Var((ulong)h)); } if (m > 0) { l.Add(0x2E); l.AddRange(Var((ulong)m)); } l.Add(0x00); return l; }

    /// Windows' settings record with this choice, everything else kept as it was.
    public static byte[] Settings(byte[] b, NightLight.NLChoice c, long unix) {
        var p = Split(b) ?? (Empty(b) ? Fresh(false) : null); if (p == null) throw new InvalidOperationException("Windows' night light record isn't one we know.");
        var x = p.inner; int i = 4; bool hadKelvin = false; int keepKelvin = 0;
        while (i < x.Length) { /* the known parts, then the rest as it is */
            if (x[i] == 0x02 && x[i + 1] == 0x01) i += 2;
            else if (x[i] == 0xC2 && x[i + 1] == 0x0A && x[i + 2] == 0x00) i += 3;
            else if (x[i] == 0xCA && (x[i + 1] == 0x14 || x[i + 1] == 0x1E)) { i += 2; Time(x, ref i); }
            else if (x[i] == 0xCF && x[i + 1] == 0x28) { i += 2; keepKelvin = (int)ReadVar(x, ref i); hadKelvin = true; }
            else break;
        }
        var rest = x.Skip(i).ToArray(); var n = new List<byte> { 0x43, 0x42, 0x01, 0x00 };
        if (c.schedule != "off") { n.Add(0x02); n.Add(0x01); } if (c.schedule == "sun") { n.Add(0xC2); n.Add(0x0A); n.Add(0x00); }
        n.Add(0xCA); n.Add(0x14); n.AddRange(TimeBytes(c.from)); n.Add(0xCA); n.Add(0x1E); n.AddRange(TimeBytes(c.to));
        var k = hadKelvin && (int)Math.Round((6500 - keepKelvin) / 53.0) == c.strength ? keepKelvin : NightLight.Kelvin(c.strength); /* the same strength keeps Windows' exact warmth */
        if (hadKelvin || k != NightLight.Kelvin(48)) { n.Add(0xCF); n.Add(0x28); n.AddRange(Var((ulong)k)); }
        n.AddRange(rest); p.inner = n.ToArray(); return Join(p, unix);
    }
    /// On (10 00 right after the inner record's start) or off; the rest kept, its own change time (C6 14 <Windows time>) set to now.
    public static bool? ReadState(byte[] b) { var p = Split(b); if (p == null || p.inner.Length < 6) return null; return p.inner[4] == 0x10 && p.inner[5] == 0x00; }
    public static byte[] State(byte[] b, bool on, long unix) {
        var p = Split(b) ?? (Empty(b) ? Fresh(true) : null); if (p == null) throw new InvalidOperationException("Windows' night light record isn't one we know.");
        var x = p.inner.ToList(); var was = x.Count >= 6 && x[4] == 0x10 && x[5] == 0x00;
        if (was && !on) x.RemoveRange(4, 2); else if (!was && on) x.InsertRange(4, new byte[] { 0x10, 0x00 });
        for (int i = 4; i + 2 < x.Count; i++) if (x[i] == 0xC6 && x[i + 1] == 0x14) { /* when it last changed, in Windows' 100-nanosecond time */
            var arr = x.ToArray(); int j = i + 2; ReadVar(arr, ref j); var ft = (ulong)DateTimeOffset.FromUnixTimeSeconds(unix).UtcDateTime.ToFileTimeUtc();
            x.RemoveRange(i + 2, j - (i + 2)); x.InsertRange(i + 2, Var(ft)); break;
        }
        p.inner = x.ToArray(); return Join(p, unix);
    }
}
