// Power and screen for quick settings: the battery (if there is one), power mode, battery or energy saver, screen brightness
// and night light.
//   Power mode is Windows 11's "Best power efficiency / Balanced / Best performance" choice. Windows only offers it with the
//   Balanced power plan; with another plan (High performance, Ultimate) it is shown but can't be changed, as in Settings.
//   Brightness: built-in screens (laptops, tablets) through Windows' own brightness control; separate monitors over their
//   cable (DDC/CI), which most monitors allow, some don't (they say "not supported"; their own buttons still work).
//   Night light: read only. Windows keeps it in an undocumented record we read but never write; changing it is a link to
//   Settings (ms-settings:nightlight).
using System;
using System.Collections.Generic;
using System.Linq;
using System.Management;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

static class QuickPower {
    public static readonly Dictionary<string, Guid> Modes = new Dictionary<string, Guid> {
        { "efficiency", new Guid("961cc777-2547-4f9d-8174-7d86181b8a7a") }, { "balanced", Guid.Empty }, { "performance", new Guid("ded574b5-45a0-4f42-8737-46345c09c238") },
    };
    static readonly Guid BALANCED_PLAN = new Guid("381b4222-f694-41f0-9685-ff5bb260df2e");
    static string ModeName(Guid g) { foreach (var m in Modes) if (m.Value == g) return m.Key; return "other"; }

    /// The battery: present (false on most desktop PCs), percent, plugged in, charging, minutes left, and the saver.
    public static Dictionary<string, object> Battery() {
        QP.STATUS s; if (!QP.GetSystemPowerStatus(out s)) return new Dictionary<string, object> { { "present", null } };
        bool none = (s.BatteryFlag & 128) != 0 || s.BatteryFlag == 255 && s.BatteryLifePercent == 255;
        return new Dictionary<string, object> {
            { "present", !none }, { "percent", none || s.BatteryLifePercent > 100 ? null : (object)(int)s.BatteryLifePercent },
            { "plugged", s.ACLineStatus == 1 ? (object)true : s.ACLineStatus == 0 ? (object)false : null }, { "charging", (s.BatteryFlag & 8) != 0 && !none },
            { "minutesLeft", none || s.BatteryLifeTime < 0 ? null : (object)(s.BatteryLifeTime / 60) },
            { "saver", s.SystemStatusFlag == 1 }, { "open", "ms-settings:batterysaver" },
        };
    }

    /// The power plan and power mode.
    public static Dictionary<string, object> Power() {
        Guid plan = Guid.Empty; IntPtr p; string planName = "";
        if (QP.PowerGetActiveScheme(IntPtr.Zero, out p) == 0) { plan = (Guid)Marshal.PtrToStructure(p, typeof(Guid)); QP.LocalFree(p); planName = Friendly(plan); }
        Guid actual, effective; bool a = QP.PowerGetActualOverlayScheme(out actual) == 0, e = QP.PowerGetEffectiveOverlayScheme(out effective) == 0;
        return new Dictionary<string, object> {
            { "plan", planName }, { "planId", plan.ToString() }, { "canChange", plan == BALANCED_PLAN && a },
            { "mode", a ? ModeName(actual) : null }, { "modeId", a ? actual.ToString() : null }, { "effective", e ? ModeName(effective) : null },
            { "open", "ms-settings:powersleep" },
        };
    }
    static string Friendly(Guid plan) {
        uint size = 0; QP.PowerReadFriendlyName(IntPtr.Zero, ref plan, IntPtr.Zero, IntPtr.Zero, null, ref size); if (size == 0) return "";
        var b = new byte[size]; if (QP.PowerReadFriendlyName(IntPtr.Zero, ref plan, IntPtr.Zero, IntPtr.Zero, b, ref size) != 0) return "";
        return Encoding.Unicode.GetString(b).TrimEnd('\0');
    }

    /// Sets the power mode: efficiency, balanced or performance. dry: only says what it would do.
    public static object SetMode(string mode, bool dry) {
        if (!Modes.ContainsKey(mode)) throw new InvalidOperationException("mode is efficiency, balanced or performance.");
        var now = Power();
        if (!(bool)now["canChange"]) throw new InvalidOperationException("Power mode only works with the Balanced power plan; this PC uses " + ((string)now["plan"] == "" ? "another plan" : (string)now["plan"]) + ".");
        if (dry) return new { dry = true, would = "power mode " + mode, from = now["mode"] };
        var e = QP.PowerSetActiveOverlayScheme(Modes[mode]); if (e != 0) throw new InvalidOperationException("Windows would not change the power mode (error " + e + ").");
        return new { done = true };
    }

    /// Whether night light is on, from Windows' own record of it: true, false, or null when it can't be read.
    /// The record's layout isn't documented; it holds a time stamp, then a small block that starts with 10 00 only while night
    /// light is on. Newer Windows keeps one record per screen as well; the one changed last wins.
    public static Dictionary<string, object> NightLight() {
        const string BASE = @"Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\";
        bool? on = null; long when = -1;
        foreach (var k in new[] { "default$windows.data.bluelightreduction.bluelightreductionstate\\windows.data.bluelightreduction.bluelightreductionstate", "{705ab00a-e023-4bb2-9212-6e71b2be3264}$windows.data.bluelightreduction.bluelightreductionstateperdevice\\windows.data.bluelightreduction.bluelightreductionstateperdevice" }) {
            try {
                using (var key = Registry.CurrentUser.OpenSubKey(BASE + k)) {
                    var b = key == null ? null : key.GetValue("Data") as byte[]; long t; var r = ReadNight(b, out t);
                    if (r != null && t > when) { on = r; when = t; }
                }
            } catch { }
        }
        return new Dictionary<string, object> { { "on", on }, { "open", "ms-settings:nightlight" } };
    }
    public static bool? ReadNight(byte[] b, out long stamp) {
        stamp = -1; if (b == null || b.Length < 24 || b[0] != 0x43 || b[1] != 0x42) return null;
        int i = 0; for (; i + 1 < b.Length; i++) if (b[i] == 0x2A && b[i + 1] == 0x06) break; /* the time stamp */
        if (i + 1 >= b.Length) return null; i += 2; long v = 0; int shift = 0;
        while (i < b.Length && shift < 63) { v |= (long)(b[i] & 0x7F) << shift; shift += 7; if ((b[i++] & 0x80) == 0) break; }
        stamp = v;
        for (; i + 7 < b.Length; i++) if (b[i] == 0x2A && b[i + 1] == 0x2B && b[i + 2] == 0x0E && b[i + 4] == 0x43 && b[i + 5] == 0x42 && b[i + 6] == 0x01 && b[i + 7] == 0x00) {
            return i + 9 < b.Length && b[i + 8] == 0x10 && b[i + 9] == 0x00;
        }
        return null;
    }
}

/// Screen brightness. Reading monitors over their cable takes a moment, so this runs on a background thread and the panel
/// shows the last reading.
static class QuickScreens {
    class Screen { public string id, name, kind, device; public int value, min, max; public bool supported; public string model; }

    /// Every screen: id (what brightness.set takes), name, kind (builtin or external), value 0-100, supported.
    public static Dictionary<string, object> Read() {
        var names = FriendlyNames(); var all = new List<Screen>(); var builtin = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        try {
            using (var s = new ManagementObjectSearcher(new ManagementScope(@"root\wmi"), new SelectQuery("WmiMonitorBrightness")))
                foreach (ManagementObject m in s.Get()) {
                    var inst = (string)m["InstanceName"]; var model = Model(inst, '\\'); builtin.Add(model); string n; names.TryGetValue(model, out n);
                    all.Add(new Screen { id = "builtin:" + inst, name = n ?? "Built-in screen", kind = "builtin", value = Convert.ToInt32(m["CurrentBrightness"]), min = 0, max = 100, supported = true, model = model });
                }
        } catch { } /* "not supported": no built-in screen */
        foreach (var m in Monitors()) {
            var model = Model(Interface(m.device), '#'); if (builtin.Contains(model)) continue; /* the built-in screen, already listed */
            string n; names.TryGetValue(model, out n);
            all.Add(new Screen { id = "ddc:" + m.device + (m.index > 0 ? "#" + m.index : ""), name = n ?? (m.desc == "" || m.desc.StartsWith("Generic") ? "Monitor" : m.desc), kind = "external", device = m.device, supported = m.ok, value = m.ok ? Percent(m.cur, m.min, m.max) : 0, min = (int)m.min, max = (int)m.max, model = model });
        }
        return new Dictionary<string, object> {
            { "screens", all.Select(x => new Dictionary<string, object> { { "id", x.id }, { "name", x.name }, { "kind", x.kind }, { "supported", x.supported }, { "value", x.supported ? (object)x.value : null } }).ToList() },
            { "open", "ms-settings:display" },
        };
    }
    static int Percent(uint cur, uint min, uint max) { return max <= min ? 0 : (int)Math.Round((cur - min) * 100.0 / (max - min)); }

    /// Sets one screen's brightness, 0-100. dry: only says what it would do (after checking the screen exists and allows it).
    public static object Set(string id, int value, bool dry) {
        if (value < 0 || value > 100) throw new InvalidOperationException("Brightness is 0 to 100.");
        if (id.StartsWith("builtin:")) {
            var inst = id.Substring(8);
            using (var s = new ManagementObjectSearcher(new ManagementScope(@"root\wmi"), new SelectQuery("WmiMonitorBrightnessMethods")))
                foreach (ManagementObject m in s.Get()) {
                    if (!string.Equals((string)m["InstanceName"], inst, StringComparison.OrdinalIgnoreCase)) continue;
                    if (dry) return new { dry = true, would = "brightness " + value, screen = id };
                    m.InvokeMethod("WmiSetBrightness", new object[] { (uint)1, (byte)value }); return new { done = true };
                }
            throw new InvalidOperationException("There is no such screen.");
        }
        if (id.StartsWith("ddc:")) {
            var mons = Monitors(keep: true);
            try {
                var m = mons.FirstOrDefault(x => "ddc:" + x.device + (x.index > 0 ? "#" + x.index : "") == id);
                if (m == null) throw new InvalidOperationException("There is no such screen.");
                if (!m.ok) throw new InvalidOperationException("This monitor doesn't let the PC change its brightness (not supported); use its own buttons.");
                if (dry) return new { dry = true, would = "brightness " + value, screen = id };
                var raw = (uint)Math.Round(m.min + (m.max - m.min) * value / 100.0);
                if (!QD.SetMonitorBrightness(m.handle, raw)) throw new InvalidOperationException("The monitor did not take the change."); return new { done = true };
            } finally { foreach (var x in mons) x.Close(); }
        }
        throw new InvalidOperationException("There is no such screen.");
    }

    class Mon { public string device, desc; public int index; public IntPtr handle; public bool ok; public uint min, cur, max; QD.PHYSICAL[] all; uint n;
        public Mon Keep(QD.PHYSICAL[] a, uint count) { all = a; n = count; return this; }
        public void Close() { if (all != null) { QD.DestroyPhysicalMonitors(n, all); all = null; } } }

    /// Each monitor's brightness over its cable. keep: leave the handles open for a change (the caller closes them).
    static List<Mon> Monitors(bool keep = false) {
        var list = new List<Mon>(); var hs = new List<IntPtr>();
        QD.EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr hm, IntPtr dc, ref N.RECT r, IntPtr l) => { hs.Add(hm); return true; }, IntPtr.Zero);
        foreach (var hm in hs) {
            var info = new QD.MONITORINFOEX { cbSize = Marshal.SizeOf(typeof(QD.MONITORINFOEX)) }; QD.GetMonitorInfo(hm, ref info);
            uint n; if (!QD.GetNumberOfPhysicalMonitorsFromHMONITOR(hm, out n) || n == 0) { list.Add(new Mon { device = info.device, desc = "" }); continue; }
            var arr = new QD.PHYSICAL[n]; if (!QD.GetPhysicalMonitorsFromHMONITOR(hm, n, arr)) { list.Add(new Mon { device = info.device, desc = "" }); continue; }
            for (int i = 0; i < n; i++) {
                var m = new Mon { device = info.device, desc = arr[i].desc ?? "", index = i, handle = arr[i].h };
                uint a, b, c; m.ok = QD.GetMonitorBrightness(arr[i].h, out a, out b, out c) && c > a; m.min = a; m.cur = b; m.max = c;
                list.Add(m);
            }
            if (keep) list[list.Count - 1].Keep(arr, n); else QD.DestroyPhysicalMonitors(n, arr);
        }
        return list;
    }
    /// The monitor's model code (like "AUS27B1"), the same in every Windows list, so lists can be matched up.
    static string Model(string id, char sep) { var p = (id ?? "").Split(sep); return p.Length > 1 ? p[1] : ""; }
    static string Interface(string device) {
        var d = new QD.DISPLAY_DEVICE { cb = Marshal.SizeOf(typeof(QD.DISPLAY_DEVICE)) };
        return QD.EnumDisplayDevices(device, 0, ref d, 1 /* EDD_GET_DEVICE_INTERFACE_NAME */) ? d.id : "";
    }
    /// The names monitors give themselves (like "AW2725DF"), by model code.
    static Dictionary<string, string> FriendlyNames() {
        var all = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        try {
            using (var s = new ManagementObjectSearcher(new ManagementScope(@"root\wmi"), new SelectQuery("WmiMonitorID")))
                foreach (ManagementObject m in s.Get()) {
                    var codes = m["UserFriendlyName"] as ushort[]; if (codes == null) continue;
                    var name = new string(codes.TakeWhile(c => c != 0).Select(c => (char)c).ToArray()).Trim(); if (name != "") all[Model((string)m["InstanceName"], '\\')] = name;
                }
        } catch { }
        return all;
    }
}

static class QP {
    [StructLayout(LayoutKind.Sequential)] public struct STATUS { public byte ACLineStatus, BatteryFlag, BatteryLifePercent, SystemStatusFlag; public int BatteryLifeTime, BatteryFullLifeTime; }
    [DllImport("kernel32")] public static extern bool GetSystemPowerStatus(out STATUS s);
    [DllImport("kernel32")] public static extern IntPtr LocalFree(IntPtr p);
    [DllImport("powrprof")] public static extern uint PowerGetActiveScheme(IntPtr root, out IntPtr guid);
    [DllImport("powrprof")] public static extern uint PowerReadFriendlyName(IntPtr root, ref Guid scheme, IntPtr sub, IntPtr setting, byte[] buf, ref uint size);
    /// Power mode. Not in the public docs, but what Settings and the battery flyout call.
    [DllImport("powrprof")] public static extern uint PowerGetActualOverlayScheme(out Guid g);
    [DllImport("powrprof")] public static extern uint PowerGetEffectiveOverlayScheme(out Guid g);
    [DllImport("powrprof")] public static extern uint PowerSetActiveOverlayScheme(Guid g);
}

static class QD {
    public delegate bool MonEnum(IntPtr m, IntPtr dc, ref N.RECT r, IntPtr l);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct PHYSICAL { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string desc; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct MONITORINFOEX { public int cbSize; public N.RECT mon, work; public int flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string device; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct DISPLAY_DEVICE { public int cb; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string text; public int flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string id, key; }
    [DllImport("user32")] public static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonEnum fn, IntPtr l);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFOEX i);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern bool EnumDisplayDevices(string device, uint i, ref DISPLAY_DEVICE d, uint flags);
    [DllImport("dxva2")] public static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr m, out uint n);
    [DllImport("dxva2")] public static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr m, uint n, [Out] PHYSICAL[] all);
    [DllImport("dxva2")] public static extern bool DestroyPhysicalMonitors(uint n, PHYSICAL[] all);
    [DllImport("dxva2")] public static extern bool GetMonitorBrightness(IntPtr h, out uint min, out uint cur, out uint max);
    [DllImport("dxva2")] public static extern bool SetMonitorBrightness(IntPtr h, uint v);
}
