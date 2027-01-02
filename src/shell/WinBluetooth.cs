// Bluetooth & devices for Workstation's own page (winset-net.js; the part is WinNet.cs): paired devices with their battery where
// Windows knows it, connecting and disconnecting (headphones and speakers, as Windows' own page offers), removing, and adding a new
// device: looking for devices near by and pairing with one, with its PIN shown or asked for. All of it works with no Explorer:
// Windows' device list (SetupAPI) for the paired devices, its audio interfaces for connect/disconnect (the same "one-shot" calls its
// own Bluetooth audio uses), and Windows.Devices.Enumeration's own pairing (DeviceInformationCustomPairing: no Windows window).
//
// Requests (pipe, {do: ...}):
//   btset.devices                 -> {pc, devices: [{id (the address, 12 hex), name, kind: audio|input|controller|phone|computer|wearable|other,
//                                     connected, battery 0-100 | null, canConnect, le}]}
//   btset.connect {device, on}    headphones and speakers: connect or disconnect -> {done} | error in plain words for other kinds
//   btset.remove {device}         unpairs it -> {done}
//   btset.find {on}               starts (or stops) looking for devices that aren't paired, for up to 60 seconds -> {looking}
//                                 events btset.found {id, name, kind, le, canPair}, btset.lost {id}, btset.finding {looking: false} (the minute is up)
//   btset.pair {device}           pairs with a found one (device: its id from btset.found; "id" is the pipe's own) -> {started}; events btset.pair {id, step: confirm|pin-show|pin-match|pin-enter|pairing|done|failed,
//                                 pin?, why?}. confirm and pin-match wait for btset.pair.answer {device, accept}; pin-enter for {device, accept, pin}
//   btset.kind {cod, name}        pure helper for checks: the kind from Bluetooth's class of device and the name
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

partial class WinNet {
    BtFinder finder;
    void StopBt() { if (finder != null) finder.Stop(false); }

    bool DoBt(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "btset.devices": answer = Task.Run(() => (object)new Dictionary<string, object> { { "pc", Environment.MachineName }, { "devices", BtDevices.Read() } }); return true;
            case "btset.connect": answer = BtConnect(Q.S(q, "device"), Need(q, "on")); return true;
            case "btset.remove": answer = BtRemove(Q.S(q, "device")); return true;
            case "btset.find": { var on = Bo(q, "on") ?? true; if (finder == null) finder = new BtFinder((e, d) => ctx.Post(() => { if (!stopped) ctx.Say(e, d); }), ctx.Test); answer = on ? finder.Start() : finder.Stop(true); return true; }
            case "btset.pair": if (finder == null) throw new InvalidOperationException("Look for devices first (btset.find)."); answer = finder.Pair(Q.S(q, "device")); return true;
            case "btset.pair.answer": if (finder == null) throw new InvalidOperationException("Nothing is pairing."); answer = finder.Answer(Q.S(q, "device"), Bo(q, "accept") ?? false, Q.S(q, "pin")); return true;
            case "btset.kind": answer = new { kind = BtDevices.KindOf((uint)Q.L(q, "cod"), Q.S(q, "name"), new Guid[0]) }; return true;
        }
        return false;
    }

    object BtConnect(string id, bool on) {
        var dev = BtDevices.Read().FirstOrDefault(d => (string)d["id"] == id); if (dev == null) throw new InvalidOperationException("There is no paired Bluetooth device " + id + ".");
        if (!(bool)dev["canConnect"]) throw new InvalidOperationException("Windows connects " + dev["name"] + " by itself when you use it; only headphones and speakers can be connected or disconnected by hand.");
        return Task.Run(() => {
            var hits = BtAudio.OneShot(id, on, ctx.Test);
            if (hits.Count == 0) throw new InvalidOperationException("Windows has no sound device for " + dev["name"] + " right now, so it can't be " + (on ? "connected" : "disconnected") + " from here.");
            if (ctx.Test) return (object)new { dry = true, would = (on ? "connect " : "disconnect ") + dev["name"], through = hits };
            return new { done = true, through = hits };
        });
    }
    object BtRemove(string id) {
        var dev = BtDevices.Read().FirstOrDefault(d => (string)d["id"] == id); if (dev == null) throw new InvalidOperationException("There is no paired Bluetooth device " + id + ".");
        if (ctx.Test) return new { dry = true, would = "remove " + dev["name"] };
        return Task.Run(() => {
            ulong a = Convert.ToUInt64(id, 16); string why = null;
            foreach (var le in new[] { (bool)dev["le"], !(bool)dev["le"] }) {
                try {
                    var info = le ? (Wait(Windows.Devices.Bluetooth.BluetoothLEDevice.FromBluetoothAddressAsync(a)) is Windows.Devices.Bluetooth.BluetoothLEDevice l ? l.DeviceInformation : null)
                                  : (Wait(Windows.Devices.Bluetooth.BluetoothDevice.FromBluetoothAddressAsync(a)) is Windows.Devices.Bluetooth.BluetoothDevice c ? c.DeviceInformation : null);
                    if (info == null) continue;
                    var r = Wait(info.Pairing.UnpairAsync(), 15000);
                    if (r.Status == Windows.Devices.Enumeration.DeviceUnpairingResultStatus.Unpaired || r.Status == Windows.Devices.Enumeration.DeviceUnpairingResultStatus.AlreadyUnpaired) return (object)new { done = true };
                    why = r.Status.ToString();
                } catch (Exception x) { why = x.Message; }
            }
            var e = BtDevices.BluetoothRemoveDevice(ref a); /* the classic way, for what the newer one couldn't find */
            if (e == 0) return (object)new { done = true };
            throw new InvalidOperationException("Windows would not remove " + dev["name"] + " (" + (why ?? "error " + e) + ").");
        });
    }
}

/// Paired Bluetooth devices from Windows' device list: each device has a node named BTHENUM\DEV_<address> (classic) or
/// BTHLE\DEV_<address> (low energy), with its services and their own children below (headset audio, HID, the battery service).
/// Windows keeps the battery level it shows in Settings as a property on one of those nodes; they are matched up by address.
static class BtDevices {
    [StructLayout(LayoutKind.Sequential)] struct INFO { public uint cbSize; public Guid cls; public uint inst; public IntPtr reserved; }
    [StructLayout(LayoutKind.Sequential)] struct KEY { public Guid fmtid; public uint pid; public KEY(string g, uint p) { fmtid = new Guid(g); pid = p; } }
    [DllImport("setupapi", CharSet = CharSet.Unicode)] static extern IntPtr SetupDiGetClassDevs(IntPtr cls, string enumerator, IntPtr parent, uint flags);
    [DllImport("setupapi")] static extern bool SetupDiEnumDeviceInfo(IntPtr set, uint i, ref INFO d);
    [DllImport("setupapi", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceInstanceId(IntPtr set, ref INFO d, StringBuilder id, int size, out int need);
    [DllImport("setupapi", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceProperty(IntPtr set, ref INFO d, ref KEY key, out uint type, byte[] buf, int size, out int need, uint flags);
    [DllImport("setupapi")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr set);
    [DllImport("cfgmgr32")] static extern int CM_Get_Parent(out uint parent, uint inst, uint flags);
    [DllImport("cfgmgr32", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_ID(uint inst, StringBuilder id, int len, uint flags);
    [DllImport("bthprops.cpl")] public static extern int BluetoothRemoveDevice(ref ulong address);

    static readonly KEY FRIENDLY = new KEY("a45c254e-df1c-4efd-8020-67d146a850e0", 14), DESC = new KEY("a45c254e-df1c-4efd-8020-67d146a850e0", 2), NAME = new KEY("b725f130-47ef-101a-a5f1-02608c9eebac", 10);
    static readonly KEY CONNECTED = new KEY("83da6326-97a6-4088-9453-a1923f573b29", 15), BATTERY = new KEY("104ea319-6ee2-4701-bd47-8ddbf425bbe5", 2), COD = new KEY("2bd67d8b-8beb-48d5-87e0-6cda3428040a", 10);
    static readonly Guid MEDIA = new Guid("4d36e96c-e325-11ce-bfc1-08002be10318"), ENDPOINT = new Guid("c166523c-fe0c-4a94-a586-f1a80cfbbf3e"), HID = new Guid("745a17a0-74d3-11d0-b6fe-00a0c91efb8b"),
        KEYBOARD = new Guid("4d36e96b-e325-11ce-bfc1-08002be10318"), MOUSE = new Guid("4d36e96f-e325-11ce-bfc1-08002be10318"), XBOX = new Guid("d61ca365-5af4-4486-998b-9db4734c6ca3");
    static readonly Regex ADDRESS = new Regex(@"(?<![0-9A-F-])([0-9A-F]{12})(?![0-9A-F])", RegexOptions.IgnoreCase);

    class Node { public string id, address, name; public bool dev, le, connected; public int? battery; public uint cod; public Guid cls; }

    /// The Bluetooth address in a device's id (not the tail of a service's GUID, which is also 12 hex digits but follows a "-").
    public static string AddressIn(string id) { var m = ADDRESS.Match(id ?? ""); return m.Success ? m.Groups[1].Value.ToUpperInvariant() : null; }

    public static List<Dictionary<string, object>> Read() {
        var nodes = new List<Node>();
        foreach (var e in new[] { "BTHENUM", "BTHLE", "BTHLEDEVICE", "BTHHFENUM", "BTHLEHID", "HID" }) nodes.AddRange(Nodes(e));
        var devs = nodes.Where(n => n.dev && n.address != null).GroupBy(n => n.address).Select(g => g.First()).ToList();
        var list = new List<Dictionary<string, object>>();
        foreach (var d in devs) {
            var mine = nodes.Where(n => n.address == d.address).ToList();
            var battery = mine.Select(n => n.battery).FirstOrDefault(b => b != null);
            var kind = KindOf(mine.Select(n => n.cod).FirstOrDefault(c => c != 0), d.name, mine.Select(n => n.cls).ToArray());
            list.Add(new Dictionary<string, object> {
                { "id", d.address }, { "name", d.name }, { "kind", kind }, { "connected", mine.Any(n => n.dev && n.connected) }, { "battery", battery },
                { "canConnect", kind == "audio" && !d.le }, { "le", mine.All(n => !n.dev || n.le) },
            });
        }
        return list.OrderByDescending(x => (bool)x["connected"]).ThenBy(x => (string)x["name"], StringComparer.CurrentCultureIgnoreCase).ToList();
    }

    /// Bluetooth's class of device (major and minor classes), the name, and the classes of its parts: what kind of thing it is.
    public static string KindOf(uint cod, string name, Guid[] classes) {
        var n = (name ?? "").ToLowerInvariant();
        if (Regex.IsMatch(n, @"controller|gamepad|dualsense|dualshock|joy-?con|8bitdo|\bxbox\b|\bpad\b")) return "controller";
        int major = (int)(cod >> 8) & 0x1F, minor = (int)(cod >> 2) & 0x3F;
        if (major == 4) return "audio";
        if (major == 5) return (minor & 0x0F) == 1 || (minor & 0x0F) == 2 ? "controller" : "input";
        if (major == 2) return "phone"; if (major == 1) return "computer"; if (major == 7) return "wearable";
        if (classes.Contains(XBOX)) return "controller";
        if (classes.Contains(MEDIA) || classes.Contains(ENDPOINT)) return "audio";
        if (classes.Contains(KEYBOARD) || classes.Contains(MOUSE) || classes.Contains(HID)) return "input";
        if (Regex.IsMatch(n, @"buds|headphone|headset|earbud|airpods|speaker|soundbar|\bwh-|\bwf-")) return "audio";
        if (Regex.IsMatch(n, @"mouse|keyboard|trackpad|pen\b|stylus")) return "input";
        if (Regex.IsMatch(n, @"phone|galaxy|pixel|iphone")) return "phone";
        if (Regex.IsMatch(n, @"watch|band\b|fitbit")) return "wearable";
        return "other";
    }

    static List<Node> Nodes(string enumerator) {
        var all = new List<Node>();
        var set = SetupDiGetClassDevs(IntPtr.Zero, enumerator, IntPtr.Zero, 0x4 | 0x2 /* all classes, present */); if (set == (IntPtr)(-1)) return all;
        try {
            var d = new INFO { cbSize = (uint)Marshal.SizeOf(typeof(INFO)) };
            for (uint i = 0; SetupDiEnumDeviceInfo(set, i, ref d); i++) {
                var sb = new StringBuilder(512); int need; if (!SetupDiGetDeviceInstanceId(set, ref d, sb, 512, out need)) continue;
                var id = sb.ToString(); var up = id.ToUpperInvariant();
                if (enumerator == "HID" && !up.Contains("{00001812-0000-1000-8000-00805F9B34FB}") && !up.Contains("BTHLEDEVICE") && !up.Contains("BTHENUM")) continue; /* only Bluetooth's own HID children */
                var n = new Node { id = id, dev = up.StartsWith("BTHENUM\\DEV_") || up.StartsWith("BTHLE\\DEV_"), le = up.StartsWith("BTHLE"), cls = d.cls };
                n.address = AddressIn(id) ?? ParentAddress(d.inst);
                if (n.dev) { n.name = Text(set, ref d, FRIENDLY); if (n.name == "") n.name = Text(set, ref d, NAME); if (n.name == "") n.name = Text(set, ref d, DESC); if (n.name == "") continue; n.connected = Flag(set, ref d, CONNECTED); }
                n.battery = Byte(set, ref d, BATTERY); n.cod = UInt(set, ref d, COD);
                all.Add(n);
            }
        } finally { SetupDiDestroyDeviceInfoList(set); }
        return all;
    }
    /// For parts whose own id has no address (the headset's audio part): the address in a parent's id, up to three levels up.
    static string ParentAddress(uint inst) {
        for (int up = 0; up < 3; up++) { uint p; if (CM_Get_Parent(out p, inst, 0) != 0) return null; var sb = new StringBuilder(512); if (CM_Get_Device_ID(p, sb, 512, 0) != 0) return null; var a = AddressIn(sb.ToString()); if (a != null) return a; inst = p; }
        return null;
    }
    static string Text(IntPtr set, ref INFO d, KEY k) { var b = new byte[1024]; uint t; int need; return SetupDiGetDeviceProperty(set, ref d, ref k, out t, b, b.Length, out need, 0) && t == 0x12 ? Encoding.Unicode.GetString(b, 0, Math.Max(0, need - 2)).TrimEnd('\0') : ""; }
    static bool Flag(IntPtr set, ref INFO d, KEY k) { var b = new byte[4]; uint t; int need; return SetupDiGetDeviceProperty(set, ref d, ref k, out t, b, b.Length, out need, 0) && t == 0x11 && b[0] != 0; }
    static int? Byte(IntPtr set, ref INFO d, KEY k) { var b = new byte[4]; uint t; int need; return SetupDiGetDeviceProperty(set, ref d, ref k, out t, b, b.Length, out need, 0) && (t == 0x3 || t == 0x2) && b[0] <= 100 ? (int?)b[0] : null; }
    static uint UInt(IntPtr set, ref INFO d, KEY k) { var b = new byte[4]; uint t; int need; return SetupDiGetDeviceProperty(set, ref d, ref k, out t, b, b.Length, out need, 0) && t == 0x7 ? BitConverter.ToUInt32(b, 0) : 0; }
}

/// Connecting and disconnecting Bluetooth headphones and speakers. Windows' sound system keeps an endpoint for each paired one,
/// connected or not; behind it is the Bluetooth audio driver, which takes two "one-shot" requests: connect now, disconnect now.
/// Windows' own Connect and Disconnect buttons do the same. The driver's device path holds the device's address.
static class BtAudio {
    static readonly Guid BTAUDIO = new Guid("7FA06C40-B8F6-4C7E-8556-E8C33A12E54D");
    [StructLayout(LayoutKind.Sequential)] struct KSPROPERTY { public Guid Set; public uint Id, Flags; }
    [ComImport, Guid("2A07407E-6497-4A18-9787-32F79BD0D98F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDeviceTopology {
        void GetConnectorCount(out uint n); void GetConnector(uint i, out IConnector c); void GetSubunitCount(out uint n); void GetSubunit(uint i, out IntPtr s);
        void GetPartById(uint id, out IntPtr p); void GetDeviceId([MarshalAs(UnmanagedType.LPWStr)] out string id); void GetSignalPath(IntPtr a, IntPtr b, bool c, out IntPtr d);
    }
    [ComImport, Guid("9c2c4058-23f5-41de-877a-df3af236a09e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IConnector {
        void GetType(out int t); void GetDataFlow(out int f); void ConnectTo(IConnector c); void Disconnect(); void IsConnected(out bool b);
        void GetConnectedTo(out IConnector c); void GetConnectorIdConnectedTo([MarshalAs(UnmanagedType.LPWStr)] out string s); void GetDeviceIdConnectedTo([MarshalAs(UnmanagedType.LPWStr)] out string s);
    }
    [ComImport, Guid("AE2DE0E4-5BCA-4F2D-AA46-5D13F8FDB3A9"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IPart {
        void GetName(out IntPtr s); void GetLocalId(out uint id); void GetGlobalId(out IntPtr s); void GetPartType(out int t); void GetSubType(out Guid g);
        void GetControlInterfaceCount(out uint n); void GetControlInterface(uint i, out IntPtr c); void EnumPartsIncoming(out IntPtr p); void EnumPartsOutgoing(out IntPtr p);
        void GetTopologyObject(out IDeviceTopology t); void Activate(uint ctx, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    }
    [ComImport, Guid("28F54685-06FD-11D2-B27A-00A0C9223196"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IKsControl {
        [PreserveSig] int KsProperty(ref KSPROPERTY p, uint len, IntPtr data, uint dataLen, out uint got);
    }

    /// Sends connect (or disconnect) to every Bluetooth audio driver of the device with this address; dry: only finds them.
    /// Answers the driver paths it reached (none: Windows has no sound device for it).
    public static List<string> OneShot(string address, bool connect, bool dry) {
        var hits = new List<string>(); var a = address.ToLowerInvariant();
        var en = (QA.IMMDeviceEnumerator)new QA.MMDeviceEnumerator(); QA.IMMDeviceCollection c; en.EnumAudioEndpoints(2 /* both ways */, 0xF /* every state */, out c); uint n; c.GetCount(out n);
        var iid = typeof(IDeviceTopology).GUID; var seen = new HashSet<string>();
        for (uint i = 0; i < n; i++) {
            try {
                QA.IMMDevice d; c.Item(i, out d); object o; d.Activate(ref iid, 23, IntPtr.Zero, out o); var topo = (IDeviceTopology)o; uint k; topo.GetConnectorCount(out k);
                for (uint j = 0; j < k; j++) {
                    IConnector con, to; topo.GetConnector(j, out con); try { con.GetConnectedTo(out to); } catch { continue; }
                    var part = (IPart)to; IDeviceTopology filter; part.GetTopologyObject(out filter); string path; filter.GetDeviceId(out path);
                    if (path == null || path.ToLowerInvariant().IndexOf(a, StringComparison.Ordinal) < 0 || !seen.Add(path)) continue;
                    if (!dry) {
                        var kiid = typeof(IKsControl).GUID; object ko; part.Activate(1 /* in process */, ref kiid, out ko);
                        var p = new KSPROPERTY { Set = BTAUDIO, Id = connect ? 0u : 1u, Flags = 1 /* get */ }; uint got; ((IKsControl)ko).KsProperty(ref p, (uint)Marshal.SizeOf(typeof(KSPROPERTY)), IntPtr.Zero, 0, out got);
                    }
                    hits.Add(path);
                }
            } catch { }
        }
        return hits;
    }
}

/// Looking for Bluetooth devices that aren't paired, and pairing with one, with Windows' own device enumeration. Its custom pairing
/// asks us (not a Windows window) to confirm, show or take a PIN; those questions go to the screen as events and wait for its answer.
class BtFinder {
    readonly Action<string, object> say; readonly bool test; readonly object gate = new object();
    List<Windows.Devices.Enumeration.DeviceWatcher> watchers = new List<Windows.Devices.Enumeration.DeviceWatcher>();
    readonly Dictionary<string, Windows.Devices.Enumeration.DeviceInformation> found = new Dictionary<string, Windows.Devices.Enumeration.DeviceInformation>();
    readonly Dictionary<string, TaskCompletionSource<string>> asking = new Dictionary<string, TaskCompletionSource<string>>();
    System.Threading.Timer stopAt; int round;
    public BtFinder(Action<string, object> say, bool test) { this.say = say; this.test = test; }

    public object Start() {
        lock (gate) {
            if (stopAt != null) stopAt.Dispose(); var me = ++round; stopAt = new System.Threading.Timer(_ => { if (round == me) Stop(true, true); }, null, 60000, System.Threading.Timeout.Infinite);
            if (watchers.Count > 0) return new { looking = true, already = true };
            var props = new[] { "System.Devices.Aep.DeviceAddress", "System.Devices.Aep.IsConnected", "System.Devices.Aep.Bluetooth.Le.IsConnectable", "System.Devices.Aep.SignalStrength", "System.Devices.Aep.Category" };
            foreach (var le in new[] { false, true }) {
                var sel = le ? Windows.Devices.Bluetooth.BluetoothLEDevice.GetDeviceSelectorFromPairingState(false) : Windows.Devices.Bluetooth.BluetoothDevice.GetDeviceSelectorFromPairingState(false);
                var w = Windows.Devices.Enumeration.DeviceInformation.CreateWatcher(sel, props, Windows.Devices.Enumeration.DeviceInformationKind.AssociationEndpoint);
                var isLe = le;
                w.Added += (s, d) => { if (string.IsNullOrWhiteSpace(d.Name)) return; lock (gate) found[d.Id] = d; say("btset.found", Public(d, isLe)); };
                w.Updated += (s, u) => { Windows.Devices.Enumeration.DeviceInformation d; lock (gate) if (!found.TryGetValue(u.Id, out d)) return; try { d.Update(u); } catch { } };
                w.Removed += (s, u) => { bool had; lock (gate) had = found.Remove(u.Id); if (had) say("btset.lost", new { id = u.Id }); };
                try { w.Start(); watchers.Add(w); } catch (Exception x) { Core.Log("bluetooth find: " + x.Message); }
            }
            if (watchers.Count == 0) throw new InvalidOperationException("Windows would not look for Bluetooth devices (is Bluetooth on?).");
            return new { looking = true };
        }
    }
    public object Stop(bool tell, bool timedOut = false) {
        lock (gate) {
            foreach (var w in watchers) try { if (w.Status == Windows.Devices.Enumeration.DeviceWatcherStatus.Started || w.Status == Windows.Devices.Enumeration.DeviceWatcherStatus.EnumerationCompleted) w.Stop(); } catch { }
            watchers.Clear(); if (stopAt != null) { stopAt.Dispose(); stopAt = null; }
        }
        if (timedOut) say("btset.finding", new { looking = false });
        return new { looking = false };
    }
    static Dictionary<string, object> Public(Windows.Devices.Enumeration.DeviceInformation d, bool le) {
        object addr; d.Properties.TryGetValue("System.Devices.Aep.DeviceAddress", out addr); object rssi; d.Properties.TryGetValue("System.Devices.Aep.SignalStrength", out rssi);
        var id = addr == null ? null : BtDevices.AddressIn(addr.ToString().Replace(":", ""));
        return new Dictionary<string, object> { { "id", d.Id }, { "address", id }, { "name", d.Name }, { "kind", BtDevices.KindOf(0, d.Name, new Guid[0]) }, { "le", le }, { "canPair", d.Pairing.CanPair }, { "signal", rssi } };
    }

    public object Pair(string id) {
        Windows.Devices.Enumeration.DeviceInformation d; lock (gate) if (!found.TryGetValue(id, out d)) throw new InvalidOperationException("That device isn't near by any more: look again.");
        if (test) return new { dry = true, would = "pair with " + d.Name };
        var custom = d.Pairing.Custom; var name = d.Name;
        custom.PairingRequested += (s, a) => {
            var wait = a.GetDeferral();
            Task.Run(() => {
                try {
                    var kind = a.PairingKind;
                    if (kind == Windows.Devices.Enumeration.DevicePairingKinds.ConfirmOnly) { a.Accept(); return; } /* the press on Pair was the yes */
                    if (kind == Windows.Devices.Enumeration.DevicePairingKinds.DisplayPin) { say("btset.pair", new { id, name, step = "pin-show", pin = a.Pin }); a.Accept(); return; }
                    var step = kind == Windows.Devices.Enumeration.DevicePairingKinds.ConfirmPinMatch ? "pin-match" : kind == Windows.Devices.Enumeration.DevicePairingKinds.ProvidePin ? "pin-enter" : "confirm";
                    var t = new TaskCompletionSource<string>(); lock (gate) asking[id] = t;
                    say("btset.pair", new { id, name, step, pin = step == "pin-match" ? a.Pin : null });
                    if (!t.Task.Wait(60000)) return; var said = t.Task.Result; if (said == null) return; /* no: pairing fails, as asked */
                    if (step == "pin-enter") a.Accept(said); else a.Accept();
                } catch (Exception x) { Core.Log("bluetooth pair: " + x.Message); }
                finally { lock (gate) asking.Remove(id); wait.Complete(); }
            });
        };
        say("btset.pair", new { id, name, step = "pairing" });
        var kinds = Windows.Devices.Enumeration.DevicePairingKinds.ConfirmOnly | Windows.Devices.Enumeration.DevicePairingKinds.DisplayPin | Windows.Devices.Enumeration.DevicePairingKinds.ProvidePin | Windows.Devices.Enumeration.DevicePairingKinds.ConfirmPinMatch;
        var op = System.WindowsRuntimeSystemExtensions.AsTask(custom.PairAsync(kinds, Windows.Devices.Enumeration.DevicePairingProtectionLevel.Default));
        op.ContinueWith(t => {
            var ok = !t.IsFaulted && (t.Result.Status == Windows.Devices.Enumeration.DevicePairingResultStatus.Paired || t.Result.Status == Windows.Devices.Enumeration.DevicePairingResultStatus.AlreadyPaired);
            if (ok) { lock (gate) found.Remove(id); }
            say("btset.pair", new { id, name, step = ok ? "done" : "failed", why = ok ? null : t.IsFaulted ? t.Exception.GetBaseException().Message : Why(t.Result.Status) });
        });
        return new { started = true };
    }
    static string Why(Windows.Devices.Enumeration.DevicePairingResultStatus s) {
        switch (s) {
            case Windows.Devices.Enumeration.DevicePairingResultStatus.AuthenticationFailure: return "The PIN didn't match.";
            case Windows.Devices.Enumeration.DevicePairingResultStatus.AuthenticationTimeout: case Windows.Devices.Enumeration.DevicePairingResultStatus.ConnectionRejected: return "The device didn't answer in time: put it in pairing mode and try again.";
            case Windows.Devices.Enumeration.DevicePairingResultStatus.PairingCanceled: case Windows.Devices.Enumeration.DevicePairingResultStatus.RejectedByHandler: return "Pairing was cancelled.";
            case Windows.Devices.Enumeration.DevicePairingResultStatus.NoSupportedProfiles: return "Windows has nothing that works with this device.";
            case Windows.Devices.Enumeration.DevicePairingResultStatus.HardwareFailure: return "Bluetooth on this PC didn't answer.";
        }
        return "It didn't pair (" + s + ").";
    }
    public object Answer(string id, bool accept, string pin) {
        TaskCompletionSource<string> t; lock (gate) if (!asking.TryGetValue(id, out t)) throw new InvalidOperationException("That device isn't waiting for an answer.");
        t.TrySetResult(accept ? (pin ?? "") : null); return new { done = true };
    }
}
