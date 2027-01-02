// Power & battery for Workstation's own page (winset-net.js; the part is WinNet.cs): when the screen goes off and the PC sleeps,
// the power button and the lid, battery saver, and the battery: its health and a graph of the last day. Power mode itself is quick
// settings' (Quick.cs power.mode). These are the active power plan's own settings (the ones Windows' Power page and powercfg change:
// no administrator needed), so the normal Windows desktop carries on with them.
//
// Requests (pipe, {do: ...}):
//   powerset.state                -> {plan, planId, balanced, battery: {present, percent, plugged, charging, minutesLeft, saver} , lid,
//                                     screen: {ac, dc}, sleep: {ac, dc}, hibernate: {ac, dc} | null (seconds; 0 = never),
//                                     button: {ac, dc}, lidAction: {ac, dc} | null (nothing|sleep|hibernate|shutdown|display),
//                                     saver: {at (percent it turns on at; 0 never, 100 always), dim}, health: {design, full, cycles} | null,
//                                     history: [[unix seconds, percent, charging 0|1]] (the last 24 hours, one a minute while there is a battery)}
//   powerset.set {screenAc?, screenDc?, sleepAc?, sleepDc?, hibernateAc?, hibernateDc?, buttonAc?, buttonDc?, lidAc?, lidDc?, saverAt?, saverDim?}
//                                    seconds for the times (0 never); actions by name; saverAt 0-100 -> {done, state}
//   powerset.plan {plan: balanced}   switches to Windows' Balanced plan (power mode only works with it) -> {done}
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Management;
using System.Runtime.InteropServices;
using System.Threading.Tasks;

partial class WinNet {
    static readonly Guid SUB_VIDEO = new Guid("7516b95f-f776-4464-8c53-06167f40cc99"), VIDEOIDLE = new Guid("3c0bc021-c8a8-4e07-a973-6b14cbcb2b7e");
    static readonly Guid SUB_SLEEP = new Guid("238c9fa8-0aad-41ed-83f4-97be242c8f20"), STANDBYIDLE = new Guid("29f6c1db-86da-48c5-9fdb-f2b67b1f44da"), HIBERNATEIDLE = new Guid("9d7815a6-7ee4-497e-8888-515a05f02364");
    static readonly Guid SUB_BUTTONS = new Guid("4f971e89-eebd-4455-a8de-9e59040e7347"), PBUTTON = new Guid("7648efa3-dd9c-4e3e-b566-50f929386280"), LID = new Guid("5ca83367-6e45-459f-a27b-476b1d01c936");
    static readonly Guid SUB_SAVER = new Guid("de830923-a562-41af-a086-e3a2c6bad2da"), SAVERAT = new Guid("e69653ca-cf7f-4f05-aa73-cb833fa90ad4"), SAVERDIM = new Guid("13d09884-f74e-474a-a852-b6bde8ad03a8");
    static readonly Guid BALANCED = new Guid("381b4222-f694-41f0-9685-ff5bb260df2e");
    public static readonly string[] ACTIONS = { "nothing", "sleep", "hibernate", "shutdown", "display" };

    [DllImport("powrprof")] static extern uint PowerGetActiveScheme(IntPtr root, out IntPtr guid);
    [DllImport("powrprof")] static extern uint PowerSetActiveScheme(IntPtr root, ref Guid scheme);
    [DllImport("powrprof")] static extern uint PowerReadACValueIndex(IntPtr root, ref Guid scheme, ref Guid sub, ref Guid setting, out uint v);
    [DllImport("powrprof")] static extern uint PowerReadDCValueIndex(IntPtr root, ref Guid scheme, ref Guid sub, ref Guid setting, out uint v);
    [DllImport("powrprof")] static extern uint PowerWriteACValueIndex(IntPtr root, ref Guid scheme, ref Guid sub, ref Guid setting, uint v);
    [DllImport("powrprof")] static extern uint PowerWriteDCValueIndex(IntPtr root, ref Guid scheme, ref Guid sub, ref Guid setting, uint v);
    [DllImport("powrprof")] static extern bool GetPwrCapabilities(byte[] caps);
    [DllImport("kernel32")] static extern IntPtr LocalFree(IntPtr p);

    // ---- the battery's last day: one reading a minute, kept in the shell's own folder (never in test mode)
    System.Threading.Timer sampler; readonly List<long[]> history = new List<long[]>(); readonly object hgate = new object(); int unsaved;
    string HistoryFile { get { return Path.Combine(Core.Dir, "battery-day.json"); } }
    void StartPower() {
        try { if (!ctx.Test && File.Exists(HistoryFile)) { var l = Core.Json.Deserialize<List<long[]>>(File.ReadAllText(HistoryFile)); if (l != null) lock (hgate) history.AddRange(l.Where(x => x != null && x.Length == 3)); } } catch { }
        sampler = new System.Threading.Timer(_ => Sample(), null, 5000, 60000);
    }
    void StopPower() { if (sampler != null) sampler.Dispose(); Save(); }
    void Sample() {
        try {
            var b = QuickPower.Battery(); if (!(b["present"] is bool) || !(bool)b["present"] || b["percent"] == null) return;
            var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            lock (hgate) { history.Add(new[] { now, Convert.ToInt64(b["percent"]), (bool)b["charging"] || (b["plugged"] is bool && (bool)b["plugged"]) ? 1L : 0L }); history.RemoveAll(x => x[0] < now - 86400); }
            if (++unsaved >= 10) Save();
        } catch { }
    }
    void Save() { if (ctx == null || ctx.Test || unsaved == 0) return; try { string j; lock (hgate) j = Core.Json.Serialize(history); Directory.CreateDirectory(Core.Dir); File.WriteAllText(HistoryFile, j); unsaved = 0; } catch { } }

    bool DoPower(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "powerset.state": answer = Task.Run(() => (object)PowerState()); return true;
            case "powerset.set": answer = PowerSet(q); return true;
            case "powerset.plan": answer = PlanSet(Q.S(q, "plan")); return true;
        }
        return false;
    }

    static Guid Active() { IntPtr p; if (PowerGetActiveScheme(IntPtr.Zero, out p) != 0) throw new InvalidOperationException("Windows would not say which power plan is in use."); try { return (Guid)Marshal.PtrToStructure(p, typeof(Guid)); } finally { LocalFree(p); } }
    static Dictionary<string, object> Pair(Guid scheme, Guid sub, Guid setting, bool action) {
        uint ac, dc; if (PowerReadACValueIndex(IntPtr.Zero, ref scheme, ref sub, ref setting, out ac) != 0 || PowerReadDCValueIndex(IntPtr.Zero, ref scheme, ref sub, ref setting, out dc) != 0) return null;
        return action ? new Dictionary<string, object> { { "ac", ac < ACTIONS.Length ? ACTIONS[ac] : "other" }, { "dc", dc < ACTIONS.Length ? ACTIONS[dc] : "other" } } : new Dictionary<string, object> { { "ac", (long)ac }, { "dc", (long)dc } };
    }
    /// What the PC can do: [lid, sleep (S1-S3), hibernate] from Windows' power capabilities.
    static bool[] Can() {
        var c = new byte[76]; if (!GetPwrCapabilities(c)) return new[] { false, true, true };
        /* SYSTEM_POWER_CAPABILITIES, one byte each: PowerButtonPresent, SleepButtonPresent, LidPresent (2), SystemS1-S3 (3-5), S4 (6: hibernate), S5,
           HiberFilePresent (8) ... AoAc (20: modern standby, which sleeps without S3) */
        return new[] { c[2] != 0, c[3] != 0 || c[4] != 0 || c[5] != 0 || c[20] != 0, c[6] != 0 && c[8] != 0 };
    }

    Dictionary<string, object> PowerState() {
        var s = Active(); var power = QuickPower.Power(); var battery = QuickPower.Battery(); var can = Can();
        bool has = battery["present"] is bool && (bool)battery["present"];
        var d = new Dictionary<string, object> {
            { "test", ctx.Test }, { "plan", power["plan"] }, { "planId", s.ToString() }, { "balanced", s == BALANCED }, { "battery", battery }, { "lid", can[0] },
            { "screen", Pair(s, SUB_VIDEO, VIDEOIDLE, false) }, { "sleep", can[1] ? Pair(s, SUB_SLEEP, STANDBYIDLE, false) : null }, { "hibernate", can[2] ? Pair(s, SUB_SLEEP, HIBERNATEIDLE, false) : null },
            { "button", Pair(s, SUB_BUTTONS, PBUTTON, true) }, { "lidAction", can[0] ? Pair(s, SUB_BUTTONS, LID, true) : null },
        };
        var at = Pair(s, SUB_SAVER, SAVERAT, false); var dim = Pair(s, SUB_SAVER, SAVERDIM, false);
        d["saver"] = at == null ? null : new Dictionary<string, object> { { "at", at["dc"] }, { "dim", dim != null && (long)dim["dc"] < 100 }, { "on", battery["saver"] } };
        d["health"] = has ? Health() : null;
        lock (hgate) d["history"] = has ? history.ToList() : new List<long[]>();
        return d;
    }
    static Dictionary<string, object> Health() {
        long design = 0, full = 0, cycles = -1;
        try {
            var scope = new ManagementScope(@"root\wmi");
            using (var s = new ManagementObjectSearcher(scope, new SelectQuery("BatteryStaticData"))) foreach (ManagementObject m in s.Get()) design += Convert.ToInt64(m["DesignedCapacity"]);
            using (var s = new ManagementObjectSearcher(scope, new SelectQuery("BatteryFullChargedCapacity"))) foreach (ManagementObject m in s.Get()) full += Convert.ToInt64(m["FullChargedCapacity"]);
            try { using (var s = new ManagementObjectSearcher(scope, new SelectQuery("BatteryCycleCount"))) foreach (ManagementObject m in s.Get()) cycles = Math.Max(cycles, Convert.ToInt64(m["CycleCount"])); } catch { }
        } catch { }
        return design > 0 && full > 0 ? new Dictionary<string, object> { { "design", design }, { "full", full }, { "cycles", cycles >= 0 ? (object)cycles : null } } : null;
    }

    static readonly string[][] WRITES = {
        new[] { "screenAc", "video", "ac" }, new[] { "screenDc", "video", "dc" }, new[] { "sleepAc", "sleep", "ac" }, new[] { "sleepDc", "sleep", "dc" },
        new[] { "hibernateAc", "hibernate", "ac" }, new[] { "hibernateDc", "hibernate", "dc" }, new[] { "buttonAc", "button", "ac" }, new[] { "buttonDc", "button", "dc" },
        new[] { "lidAc", "lid", "ac" }, new[] { "lidDc", "lid", "dc" }, new[] { "saverAt", "saverat", "dc" }, new[] { "saverDim", "saverdim", "dc" },
    };
    object PowerSet(Dictionary<string, object> q) {
        var plan = new List<Tuple<Guid, Guid, bool, uint, string>>();
        foreach (var w in WRITES) {
            if (!q.ContainsKey(w[0]) || q[w[0]] == null) continue; var o = q[w[0]]; uint v;
            Guid sub, set;
            switch (w[1]) {
                case "video": sub = SUB_VIDEO; set = VIDEOIDLE; break; case "sleep": sub = SUB_SLEEP; set = STANDBYIDLE; break; case "hibernate": sub = SUB_SLEEP; set = HIBERNATEIDLE; break;
                case "button": sub = SUB_BUTTONS; set = PBUTTON; break; case "lid": sub = SUB_BUTTONS; set = LID; break; case "saverat": sub = SUB_SAVER; set = SAVERAT; break; default: sub = SUB_SAVER; set = SAVERDIM; break;
            }
            if (w[1] == "button" || w[1] == "lid") { var i = Array.IndexOf(ACTIONS, Convert.ToString(o)); if (i < 0) throw new InvalidOperationException(w[0] + " is one of: " + string.Join(", ", ACTIONS) + "."); if (w[1] == "button" && i == 4) throw new InvalidOperationException("The power button can't just turn off the screen; pick nothing, sleep, hibernate or shutdown."); v = (uint)i; }
            else if (w[1] == "saverdim") { if (!(o is bool)) throw new InvalidOperationException("saverDim is true or false."); v = (bool)o ? 70u : 100u; }
            else {
                if (!(o is int || o is long || o is decimal || o is double)) throw new InvalidOperationException(w[0] + " is a number."); var n = Convert.ToDouble(o);
                if (w[1] == "saverat") { if (n < 0 || n > 100) throw new InvalidOperationException("saverAt is a percent, 0 to 100."); }
                else if (n < 0 || n > 18000 * 4) throw new InvalidOperationException(w[0] + " is seconds, 0 (never) to 20 hours.");
                v = (uint)Math.Round(n);
            }
            plan.Add(Tuple.Create(sub, set, w[2] == "ac", v, w[0]));
        }
        if (plan.Count == 0) throw new InvalidOperationException("Say what to change: screenAc, sleepAc, buttonAc, saverAt...");
        if (ctx.Test) return new { dry = true, would = plan.ToDictionary(p => p.Item5, p => (object)p.Item4) };
        return Task.Run(() => {
            var s = Active();
            foreach (var p in plan) {
                var sub = p.Item1; var set = p.Item2;
                var e = p.Item3 ? PowerWriteACValueIndex(IntPtr.Zero, ref s, ref sub, ref set, p.Item4) : PowerWriteDCValueIndex(IntPtr.Zero, ref s, ref sub, ref set, p.Item4);
                if (e == 5) throw new InvalidOperationException("Windows only lets an administrator change this power plan.");
                if (e != 0) throw new InvalidOperationException("Windows would not change " + p.Item5 + " (error " + e + ").");
            }
            PowerSetActiveScheme(IntPtr.Zero, ref s); /* takes effect now */
            return (object)new { done = true, state = PowerState() };
        });
    }
    object PlanSet(string plan) {
        if (plan != "balanced") throw new InvalidOperationException("plan is balanced (the plan Windows' power modes work with).");
        if (ctx.Test) return new { dry = true, would = "use the Balanced plan" };
        var g = BALANCED; var e = PowerSetActiveScheme(IntPtr.Zero, ref g); if (e != 0) throw new InvalidOperationException("Windows would not switch to the Balanced plan (error " + e + ").");
        return new { done = true };
    }
}
