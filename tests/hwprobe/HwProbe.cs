// Windows' own readings of the hardware, for tests\shell-hw-proof.mjs: a separate program that reads each thing the way Windows'
// own flyouts and Settings do (Core Audio, the Windows Runtime radio, Wi-Fi, Bluetooth and battery calls, the power mode calls,
// the monitor's own brightness code over its cable), so the shell core's answers can be checked against something that is not
// the core. It only reads, except for two changes it puts back at once: the volume nudged by 1 for under a second, and the
// monitor's brightness written back with the value it already has. One JSON request per line in, one JSON answer per line out.
// Built by the check itself (csc, like build-shell.cmd) into the temp folder; never part of the app.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

static class HwProbe {
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
    [DllImport("kernel32")] static extern void GetSystemTimePreciseAsFileTime(out long ft);
    /// Milliseconds since 1970, to a microsecond: the same clock node's Date.now() and performance.timeOrigin use.
    static double Now() { long ft; GetSystemTimePreciseAsFileTime(out ft); return (ft - 116444736000000000L) / 10000.0; }
    static T Wait<T>(Windows.Foundation.IAsyncOperation<T> op, int ms = 8000) { var t = System.WindowsRuntimeSystemExtensions.AsTask(op); if (!t.Wait(ms)) throw new TimeoutException("Windows took over " + ms + " ms"); return t.Result; }

    [MTAThread] static void Main(string[] args) {
        if (args.Length > 0 && args[0] == "listen") { Listen(); return; }
        string line;
        while ((line = Console.ReadLine()) != null) {
            object answer; var sw = Stopwatch.StartNew();
            try {
                var q = Json.Deserialize<Dictionary<string, object>>(line); var what = (string)q["do"];
                switch (what) {
                    case "sound": answer = Sound(); break;
                    case "nudge": answer = Nudge(q.ContainsKey("hold") ? Convert.ToInt32(q["hold"]) : 400); break;
                    case "radios": answer = Radios(); break;
                    case "wifi": answer = Wifi(); break;
                    case "bluetooth": answer = Bluetooth(); break;
                    case "battery": answer = Battery(); break;
                    case "power": answer = Power(); break;
                    case "ddc": answer = Ddc(false); break;
                    case "ddc-rewrite": answer = Ddc(true); break;
                    case "quit": return;
                    default: throw new Exception("unknown " + what);
                }
            } catch (Exception x) { answer = new Dictionary<string, object> { { "error", x.GetType().Name + ": " + x.Message } }; }
            var d = answer as Dictionary<string, object>; if (d != null && !d.ContainsKey("ms")) d["ms"] = sw.Elapsed.TotalMilliseconds;
            Console.WriteLine(Json.Serialize(answer)); Console.Out.Flush();
        }
    }

    /* ---------- Sound: Core Audio, what the volume flyout and mixer use ---------- */
    static IMMDeviceEnumerator En() { return (IMMDeviceEnumerator)new MMDeviceEnumerator(); }
    static Dictionary<string, object> Sound() {
        var sw = Stopwatch.StartNew(); var en = En();
        var d = new Dictionary<string, object> { { "output", Endpoint(en, 0) }, { "input", Endpoint(en, 1) }, { "outputs", Endpoints(en, 0) }, { "inputs", Endpoints(en, 1) } };
        d["ms"] = sw.Elapsed.TotalMilliseconds; Marshal.ReleaseComObject(en); return d;
    }
    static Dictionary<string, object> Endpoint(IMMDeviceEnumerator en, int flow) {
        IMMDevice dev; if (en.GetDefaultAudioEndpoint(flow, 0, out dev) != 0 || dev == null) return null;
        string id; dev.GetId(out id); var v = Vol(dev); float level; bool muted; v.GetMasterVolumeLevelScalar(out level); v.GetMute(out muted);
        return new Dictionary<string, object> { { "id", id }, { "name", Name(dev) }, { "scalar", level }, { "volume", (int)Math.Round(level * 100) }, { "muted", muted } };
    }
    static List<object> Endpoints(IMMDeviceEnumerator en, int flow) {
        var l = new List<object>(); IMMDeviceCollection c; en.EnumAudioEndpoints(flow, 1, out c); uint n; c.GetCount(out n);
        for (uint i = 0; i < n; i++) { IMMDevice d; c.Item(i, out d); string id; d.GetId(out id); l.Add(new Dictionary<string, object> { { "id", id }, { "name", Name(d) } }); }
        return l;
    }
    static IAudioEndpointVolume Vol(IMMDevice d) { var iid = typeof(IAudioEndpointVolume).GUID; object o; d.Activate(ref iid, 23, IntPtr.Zero, out o); return (IAudioEndpointVolume)o; }
    static string Name(IMMDevice d) {
        IPropertyStore ps; d.OpenPropertyStore(0, out ps); var key = new PKEY { fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 }; PV v; ps.GetValue(ref key, out v);
        try { return v.vt == 31 ? Marshal.PtrToStringUni(v.p) : ""; } finally { PropVariantClear(ref v); }
    }
    /// The default output's volume moved by one step (down, or up from 0) and put back exactly (the same float) after hold ms.
    static Dictionary<string, object> Nudge(int hold) {
        hold = Math.Max(50, Math.Min(900, hold)); var en = En(); IMMDevice dev; if (en.GetDefaultAudioEndpoint(0, 0, out dev) != 0) throw new Exception("no output");
        var v = Vol(dev); float was; v.GetMasterVolumeLevelScalar(out was); bool muted; v.GetMute(out muted);
        int pct = (int)Math.Round(was * 100), to = pct >= 1 ? pct - 1 : pct + 1; var ctx = new Guid("3e0a5c1e-6b55-4f0e-9a4f-6e7770726f6f"); /* ours */
        double setStart, setAt, backStart = 0, backAt; float mid, after;
        try { setStart = Now(); v.SetMasterVolumeLevelScalar(to / 100f, ref ctx); setAt = Now(); v.GetMasterVolumeLevelScalar(out mid); Thread.Sleep(hold); }
        finally { backStart = Now(); v.SetMasterVolumeLevelScalar(was, ref ctx); backAt = Now(); }
        v.GetMasterVolumeLevelScalar(out after); bool mutedAfter; v.GetMute(out mutedAfter);
        return new Dictionary<string, object> { { "from", pct }, { "fromScalar", was }, { "to", to }, { "midScalar", mid }, { "setStart", setStart }, { "setAt", setAt }, { "backStart", backStart }, { "backAt", backAt }, { "afterScalar", after }, { "restored", after == was && mutedAfter == muted }, { "muted", muted } };
    }
    /// A second copy of this program listens to the volume like Explorer's flyout does (its own Core Audio callback) and prints
    /// the moment each change is heard, so the core can be timed against Windows' own way of hearing it.
    static void Listen() {
        var en = En(); IMMDevice dev; en.GetDefaultAudioEndpoint(0, 0, out dev); var v = Vol(dev); var cb = new Heard();
        v.RegisterControlChangeNotify(cb); Console.WriteLine(Json.Serialize(new { ready = true })); Console.Out.Flush();
        Console.ReadLine(); v.UnregisterControlChangeNotify(cb); GC.KeepAlive(cb);
    }
    class Heard : IAudioEndpointVolumeCallback {
        public int OnNotify(IntPtr data) {
            var at = Now(); var muted = Marshal.ReadInt32(data, 16) != 0; var level = BitConverter.ToSingle(BitConverter.GetBytes(Marshal.ReadInt32(data, 20)), 0);
            lock (this) { Console.WriteLine(Json.Serialize(new { heard = at, volume = (int)Math.Round(level * 100), muted })); Console.Out.Flush(); }
            return 0;
        }
    }

    /* ---------- Radios, Wi-Fi, Bluetooth, battery: the Windows Runtime calls Settings and the flyouts use ---------- */
    static Dictionary<string, object> Radios() {
        var sw = Stopwatch.StartNew(); var all = Wait(Windows.Devices.Radios.Radio.GetRadiosAsync());
        var l = all.Select(r => (object)new Dictionary<string, object> { { "kind", r.Kind.ToString() }, { "name", r.Name }, { "state", r.State.ToString() } }).ToList();
        return new Dictionary<string, object> { { "radios", l }, { "ms", sw.Elapsed.TotalMilliseconds } };
    }
    static Dictionary<string, object> Wifi() {
        var sw = Stopwatch.StartNew(); var access = Wait(Windows.Devices.WiFi.WiFiAdapter.RequestAccessAsync()).ToString();
        var ads = Wait(Windows.Devices.WiFi.WiFiAdapter.FindAllAdaptersAsync()); var l = new List<object>(); string connected = null;
        foreach (var a in ads) {
            foreach (var n in a.NetworkReport.AvailableNetworks)
                l.Add(new Dictionary<string, object> { { "ssid", n.Ssid }, { "bssid", n.Bssid }, { "rssi", n.NetworkRssiInDecibelMilliwatts }, { "bars", (int)n.SignalBars }, { "auth", n.SecuritySettings.NetworkAuthenticationType.ToString() } });
            try { var p = Wait(a.NetworkAdapter.GetConnectedProfileAsync(), 3000); if (p != null && p.IsWlanConnectionProfile) connected = p.WlanConnectionProfileDetails.GetConnectedSsid(); } catch { }
        }
        return new Dictionary<string, object> { { "access", access }, { "adapters", ads.Count }, { "networks", l }, { "connected", connected }, { "ms", sw.Elapsed.TotalMilliseconds } };
    }
    static Dictionary<string, object> Bluetooth() {
        var sw = Stopwatch.StartNew(); var props = new[] { "System.Devices.Aep.IsConnected", "System.Devices.Aep.DeviceAddress" }; var l = new List<object>();
        foreach (var kind in new[] { "classic", "le" }) {
            var aqs = kind == "classic" ? Windows.Devices.Bluetooth.BluetoothDevice.GetDeviceSelectorFromPairingState(true) : Windows.Devices.Bluetooth.BluetoothLEDevice.GetDeviceSelectorFromPairingState(true);
            foreach (var d in Wait(Windows.Devices.Enumeration.DeviceInformation.FindAllAsync(aqs, props), 15000)) {
                object c, addr; d.Properties.TryGetValue(props[0], out c); d.Properties.TryGetValue(props[1], out addr);
                l.Add(new Dictionary<string, object> { { "name", d.Name }, { "kind", kind }, { "connected", c is bool && (bool)c }, { "address", addr == null ? null : addr.ToString().ToUpperInvariant().Replace(":", "") } });
            }
        }
        return new Dictionary<string, object> { { "devices", l }, { "ms", sw.Elapsed.TotalMilliseconds } };
    }
    [StructLayout(LayoutKind.Sequential)] struct SPS { public byte ac, flag, percent, saver; public int life, full; }
    [DllImport("kernel32")] static extern bool GetSystemPowerStatus(out SPS s);
    static Dictionary<string, object> Battery() {
        var sw = Stopwatch.StartNew(); var r = Windows.Devices.Power.Battery.AggregateBattery.GetReport(); var winrt = sw.Elapsed.TotalMilliseconds;
        SPS s; GetSystemPowerStatus(out s);
        return new Dictionary<string, object> { { "status", r.Status.ToString() }, { "full", r.FullChargeCapacityInMilliwattHours }, { "remaining", r.RemainingCapacityInMilliwattHours },
            { "ac", (int)s.ac }, { "flag", (int)s.flag }, { "percent", (int)s.percent }, { "saver", (int)s.saver }, { "winrtMs", winrt }, { "ms", sw.Elapsed.TotalMilliseconds } };
    }

    /* ---------- Power plan and power mode: the calls Settings' power mode list makes ---------- */
    [DllImport("powrprof")] static extern uint PowerGetActiveScheme(IntPtr root, out IntPtr guid);
    [DllImport("powrprof")] static extern uint PowerGetActualOverlayScheme(out Guid g);
    [DllImport("powrprof")] static extern uint PowerGetEffectiveOverlayScheme(out Guid g);
    [DllImport("kernel32")] static extern IntPtr LocalFree(IntPtr p);
    static Dictionary<string, object> Power() {
        var sw = Stopwatch.StartNew(); IntPtr p; Guid plan = Guid.Empty; if (PowerGetActiveScheme(IntPtr.Zero, out p) == 0) { plan = (Guid)Marshal.PtrToStructure(p, typeof(Guid)); LocalFree(p); }
        Guid a, e; var ha = PowerGetActualOverlayScheme(out a); var he = PowerGetEffectiveOverlayScheme(out e);
        return new Dictionary<string, object> { { "plan", plan.ToString() }, { "actual", ha == 0 ? a.ToString() : null }, { "effective", he == 0 ? e.ToString() : null }, { "ms", sw.Elapsed.TotalMilliseconds } };
    }

    /* ---------- Monitor brightness over the cable: the monitor's own VCP code 0x10, asked directly ---------- */
    delegate bool MonEnum(IntPtr m, IntPtr dc, IntPtr r, IntPtr l);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PHYS { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string desc; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct MI { public int cb; public int l, t, r, b, wl, wt, wr, wb, flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dev; }
    [DllImport("user32")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonEnum fn, IntPtr l);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr m, ref MI i);
    [DllImport("dxva2")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr m, out uint n);
    [DllImport("dxva2")] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr m, uint n, [Out] PHYS[] a);
    [DllImport("dxva2")] static extern bool DestroyPhysicalMonitors(uint n, PHYS[] a);
    [DllImport("dxva2")] static extern bool GetVCPFeatureAndVCPFeatureReply(IntPtr h, byte code, out uint type, out uint cur, out uint max);
    [DllImport("dxva2")] static extern bool GetMonitorBrightness(IntPtr h, out uint min, out uint cur, out uint max);
    [DllImport("dxva2")] static extern bool SetMonitorBrightness(IntPtr h, uint v);
    static Dictionary<string, object> Ddc(bool rewrite) {
        var sw = Stopwatch.StartNew(); var hs = new List<IntPtr>(); var l = new List<object>();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (m, dc, r, x) => { hs.Add(m); return true; }, IntPtr.Zero);
        foreach (var hm in hs) {
            var mi = new MI { cb = Marshal.SizeOf(typeof(MI)) }; GetMonitorInfo(hm, ref mi); uint n;
            if (!GetNumberOfPhysicalMonitorsFromHMONITOR(hm, out n) || n == 0) { l.Add(new Dictionary<string, object> { { "device", mi.dev }, { "ok", false } }); continue; }
            var a = new PHYS[n]; if (!GetPhysicalMonitorsFromHMONITOR(hm, n, a)) continue;
            try {
                for (int i = 0; i < n; i++) {
                    var one = Stopwatch.StartNew(); uint t, cur, max; var ok = GetVCPFeatureAndVCPFeatureReply(a[i].h, 0x10, out t, out cur, out max);
                    var d = new Dictionary<string, object> { { "device", mi.dev }, { "index", i }, { "desc", a[i].desc }, { "ok", ok }, { "cur", cur }, { "max", max }, { "readMs", one.Elapsed.TotalMilliseconds } };
                    if (ok && rewrite) { /* the very call the core makes for a change (SetMonitorBrightness), with the value it already has */
                        uint bmin, bcur, bmax; if (!GetMonitorBrightness(a[i].h, out bmin, out bcur, out bmax)) { d["wrote"] = false; l.Add(d); continue; }
                        d["same"] = bcur == cur;
                        var w = Stopwatch.StartNew(); d["wrote"] = bcur == cur && SetMonitorBrightness(a[i].h, bcur); d["writeMs"] = w.Elapsed.TotalMilliseconds;
                        Thread.Sleep(120); uint t2, cur2, max2; d["reread"] = GetVCPFeatureAndVCPFeatureReply(a[i].h, 0x10, out t2, out cur2, out max2) ? (object)cur2 : null;
                    }
                    l.Add(d);
                }
            } finally { DestroyPhysicalMonitors(n, a); }
        }
        return new Dictionary<string, object> { { "monitors", l }, { "ms", sw.Elapsed.TotalMilliseconds } };
    }

    /* ---------- Core Audio, written out here on its own (not shared with the core) ---------- */
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
    [StructLayout(LayoutKind.Sequential)] struct PKEY { public Guid fmtid; public int pid; }
    [StructLayout(LayoutKind.Sequential)] struct PV { public ushort vt, r1, r2, r3; public IntPtr p, p2; }
    [DllImport("ole32")] static extern int PropVariantClear(ref PV v);
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDeviceEnumerator {
        [PreserveSig] int EnumAudioEndpoints(int flow, int mask, out IMMDeviceCollection c);
        [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d);
    }
    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDeviceCollection { void GetCount(out uint n); void Item(uint i, out IMMDevice d); }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDevice {
        void Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
        void OpenPropertyStore(int access, out IPropertyStore s);
        void GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    }
    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IPropertyStore { void GetCount(out uint n); void GetAt(uint i, out PKEY k); void GetValue(ref PKEY k, out PV v); }
    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioEndpointVolume {
        void RegisterControlChangeNotify(IAudioEndpointVolumeCallback cb); void UnregisterControlChangeNotify(IAudioEndpointVolumeCallback cb);
        void GetChannelCount(out uint n); void SetMasterVolumeLevel(float db, ref Guid c); void SetMasterVolumeLevelScalar(float v, ref Guid c);
        void GetMasterVolumeLevel(out float db); void GetMasterVolumeLevelScalar(out float v);
        void SetChannelVolumeLevel(uint ch, float db, ref Guid c); void SetChannelVolumeLevelScalar(uint ch, float v, ref Guid c);
        void GetChannelVolumeLevel(uint ch, out float db); void GetChannelVolumeLevelScalar(uint ch, out float v);
        void SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid c); void GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
    }
    [ComImport, Guid("657804FA-D6AD-4496-8A60-352752AF4F89"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IAudioEndpointVolumeCallback { [PreserveSig] int OnNotify(IntPtr data); }
}
