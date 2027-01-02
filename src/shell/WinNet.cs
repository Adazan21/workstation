// Network & internet, Wi-Fi, Bluetooth & devices, Power & battery: the core's side of Workstation's own pages for them
// (app/looks/shared/winset-net.js). Without Explorer, Windows' Settings can't show at all (Activate.cs), so this part answers
// what those pages need beyond quick settings (Quick.cs already has the live state and the simple switches, and the pages use it
// too: quick.state, wifi.list, wifi.connect, wifi.disconnect, radio.set, power.mode). Bluetooth is WinBluetooth.cs, power
// WinPowerSet.cs. Reads are off the desktop's thread (answered as a Task). In test mode (--test) nothing is changed: every change
// answers {dry: true, would}.
//
// Requests (pipe, {do: ...}):
//   netset.status                 -> {kind: wired|wifi|cellular|none, internet: true|false|null, main: <adapter> | null, adapters: [<adapter>],
//                                     airplane: true|false|null, vpn: [<vpn>], proxy: <proxy>, pc}
//                                     <adapter> {id, index, name, desc, kind: wifi|ethernet|cellular|vpn|virtual|bluetooth|other, up, speed (bit/s),
//                                     mac, ipv4: [{ip, mask}], ipv6: [..], gateway: [..], dns: [..], dhcp, sent, received (bytes since the PC
//                                     started), ssid (Wi-Fi, connected)}
//                                     <vpn> {name, server, kind: windows (Windows' own VPN list) | app (a VPN app's adapter), connected, canSwitch, forAll}
//                                     <proxy> {autoDetect, script: url | "", manual: bool, server, bypass, local (not for local addresses)}
//   netset.usage                  -> {days: 30, networks: [{name, kind, sent, received}]} Windows' own count per network, or {why} when it won't say
//   netset.proxy {autoDetect?, script?, manual?, server?, bypass?, local?}
//                                    the proxy for you (Windows' per-user Internet settings: no administrator needed) -> {done, proxy}
//   netset.vpn {name, on}         a VPN in Windows' own list: joins with its saved sign-in (rasdial), or leaves -> {done} | error in plain words
//   netset.vpn.add                Windows' own "new VPN" dialog (rasphone, a plain window that works with no Explorer) -> {opened}
//   wifiset.saved                 -> {present, profiles: [{name, ssid, auto, security, inRange, connected, forAll, policy, canChange}]}
//   wifiset.forget {profile}      -> {done}; refused in plain words when only an administrator may (a network kept for everyone)
//   wifiset.auto {profile, on}    "connect automatically" -> {done}
//   wifiset.props                 -> {present, connected: false} | {present, connected: true, ssid, profile, bssid, band: "2.4 GHz"|"5 GHz"|"6 GHz",
//                                     channel, frequency (MHz), phy (Wi-Fi 6...), standard (802.11ax...), security, cipher, signal 0-100,
//                                     rssi (dBm) | null, rx, tx (Mbit/s), auto, adapter: <adapter> | null}
//   netset.parse.pbk {text}, netset.band {khz}, netset.phy {phy}, netset.kind {type, desc, name}   pure helpers for checks
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Xml;

partial class WinNet : IShellPart {
    public string Name { get { return "winnet"; } }
    ShellContext ctx; WifiMore wifi; volatile bool stopped;

    public void Start(ShellContext c) {
        ctx = c;
        try { wifi = new WifiMore(); } catch (Exception x) { Core.Log("winnet: no Wi-Fi: " + x.Message); }
        StartPower();
    }
    public void Stop() { stopped = true; if (wifi != null) wifi.Stop(); StopBt(); StopPower(); }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        if (!what.StartsWith("netset.") && !what.StartsWith("wifiset.") && !what.StartsWith("btset.") && !what.StartsWith("powerset.")) return false;
        switch (what) {
            case "netset.status": answer = Task.Run(() => (object)Status(wifi)); return true;
            case "netset.usage": answer = Task.Run(() => Usage()); return true;
            case "netset.proxy": answer = ProxySet(q); return true;
            case "netset.vpn": answer = VpnSet(Q.S(q, "name"), Bo(q, "on") ?? true); return true;
            case "netset.vpn.add": answer = VpnAdd(); return true;
            case "wifiset.saved": answer = Task.Run(() => (object)(wifi == null ? WifiMore.Absent() : wifi.Saved())); return true;
            case "wifiset.forget": answer = Wifi().Forget(Q.S(q, "profile"), ctx.Test); return true;
            case "wifiset.auto": answer = Wifi().Auto(Q.S(q, "profile"), Need(q, "on"), ctx.Test); return true;
            case "wifiset.props": answer = Task.Run(() => (object)(wifi == null ? new Dictionary<string, object> { { "present", false }, { "connected", false } } : wifi.Props())); return true;
            /* pure helpers for checks: they only work something out */
            case "netset.parse.pbk": answer = ParsePbk(Q.S(q, "text"), false); return true;
            case "netset.band": { int ch; answer = new { band = WifiMore.Band((uint)Q.L(q, "khz"), out ch), channel = ch }; return true; }
            case "netset.kind": answer = new { kind = KindOf(Q.S(q, "type"), Q.S(q, "desc"), Q.S(q, "name")) }; return true;
            case "netset.phy": answer = new { phy = WifiMore.Phy((int)Q.L(q, "phy"))[0], standard = WifiMore.Phy((int)Q.L(q, "phy"))[1] }; return true;
        }
        if (DoBt(what, q, out answer)) return true;
        if (DoPower(what, q, out answer)) return true;
        return false;
    }
    WifiMore Wifi() { if (wifi == null) throw new InvalidOperationException("This PC has no Wi-Fi (the Wi-Fi service isn't running)."); return wifi; }
    static bool? Bo(Dictionary<string, object> q, string k) { if (q == null || !q.ContainsKey(k) || q[k] == null) return null; if (!(q[k] is bool)) throw new InvalidOperationException(k + " is true or false."); return (bool)q[k]; }
    static bool Need(Dictionary<string, object> q, string k) { var b = Bo(q, k); if (b == null) throw new InvalidOperationException("Say " + k + ": true or false."); return b.Value; }
    static T Wait<T>(Windows.Foundation.IAsyncOperation<T> op, int ms = 5000) { var t = System.WindowsRuntimeSystemExtensions.AsTask(op); if (!t.Wait(ms)) throw new TimeoutException("Windows took too long to answer."); return t.Result; }

    // ---- Network status

    [DllImport("iphlpapi")] static extern int GetBestInterface(uint dest, out uint index);
    static readonly string[] VPNS = { "hamachi", "vpn", "tap-", "tap ", "wintun", "wireguard", "tailscale", "zerotier", "openvpn", "nordlynx", "proton", "mullvad", "fortinet", "cisco anyconnect", "globalprotect" };
    /* adapters that only join this PC to its own virtual machines; a virtual machine's own network card ("Microsoft Hyper-V Network Adapter",
       VMware's, VirtualBox's) is that machine's real one, so it isn't one of these */
    static readonly string[] VIRTUALS = { "virtual ethernet", "virtual adapter", "vethernet", "host-only", "vmware virtual", "virtualbox host", "wsl", "docker", "loopback", "npcap", "kernel debug", "wan miniport" };

    public static string KindOf(string type, string desc, string name) {
        var d = (desc + " " + name).ToLowerInvariant();
        if (type == "Wireless80211") return "wifi";
        if (type == "Wwanpp" || type == "Wwanpp2") return "cellular";
        if (type == "Ppp" || VPNS.Any(d.Contains)) return "vpn";
        if (d.Contains("bluetooth")) return "bluetooth";
        if (VIRTUALS.Any(d.Contains)) return "virtual";
        if (type == "Ethernet" || type == "GigabitEthernet" || type == "FastEthernetT" || type == "FastEthernetFx" || type == "Ethernet3Megabit") return "ethernet";
        return "other";
    }

    public static Dictionary<string, object> Status(WifiMore wifi) {
        uint best; bool haveBest = GetBestInterface(0x08080808 /* 8.8.8.8: the way out to the internet */, out best) == 0;
        var all = new List<Dictionary<string, object>>(); Dictionary<string, object> main = null;
        NetworkInterface[] nics; try { nics = NetworkInterface.GetAllNetworkInterfaces(); } catch { nics = new NetworkInterface[0]; }
        string ssidGuid = null, ssid = null; if (wifi != null) { try { wifi.Connected(out ssidGuid, out ssid); } catch { } }
        foreach (var n in nics) {
            if (n.NetworkInterfaceType == NetworkInterfaceType.Loopback || n.NetworkInterfaceType == NetworkInterfaceType.Tunnel || n.OperationalStatus == OperationalStatus.NotPresent) continue;
            var d = Adapter(n); if (d == null) continue;
            if (ssidGuid != null && string.Equals((string)d["id"], ssidGuid, StringComparison.OrdinalIgnoreCase) && (bool)d["up"]) d["ssid"] = ssid;
            all.Add(d); if (haveBest && d["index"] is int && (int)d["index"] == (int)best) main = d;
        }
        /* the way out is a VPN: say what it runs over (the real adapter with a gateway), and keep the VPN as the main line */
        var under = main != null && (string)main["kind"] == "vpn" ? all.FirstOrDefault(a => (bool)a["up"] && ((List<string>)a["gateway"]).Count > 0 && ((string)a["kind"] == "wifi" || (string)a["kind"] == "ethernet" || (string)a["kind"] == "cellular")) : main;
        if (main == null) main = all.FirstOrDefault(a => (bool)a["up"] && ((List<string>)a["gateway"]).Count > 0 && (string)a["kind"] != "virtual");
        if (under == null) under = main;
        /* the way out decides: Wi-Fi, mobile data, or else a cable (a Hyper-V host's "vEthernet (External)" carries the PC's own cable too) */
        var kind = under == null ? "none" : (string)under["kind"] == "wifi" ? "wifi" : (string)under["kind"] == "cellular" ? "cellular" : "wired";
        /* physical adapters first, then VPNs, then the rest; the ones in use before those that aren't */
        var order = new[] { "wifi", "ethernet", "cellular", "bluetooth", "vpn", "other", "virtual" };
        all = all.OrderBy(a => Array.IndexOf(order, (string)a["kind"])).ThenByDescending(a => (bool)a["up"]).ThenBy(a => (string)a["name"]).ToList();
        return new Dictionary<string, object> {
            { "kind", kind }, { "internet", Internet() }, { "main", main }, { "over", under != null && under != main ? under["name"] : null }, { "adapters", all },
            { "airplane", QuickRadios.Airplane() }, { "vpn", Vpns(all) }, { "proxy", NetProxy.Read() }, { "pc", Environment.MachineName },
        };
    }
    internal static Dictionary<string, object> Adapter(NetworkInterface n) {
        try {
            var p = n.GetIPProperties(); int? index = null; bool dhcp = false;
            try { var v4 = p.GetIPv4Properties(); if (v4 != null) { index = v4.Index; dhcp = v4.IsDhcpEnabled; } } catch { }
            if (index == null) try { var v6 = p.GetIPv6Properties(); if (v6 != null) index = v6.Index; } catch { }
            long sent = 0, got = 0; try { var s = n.GetIPStatistics(); sent = s.BytesSent; got = s.BytesReceived; } catch { }
            var mac = n.GetPhysicalAddress().GetAddressBytes();
            return new Dictionary<string, object> {
                { "id", n.Id }, { "index", index }, { "name", n.Name }, { "desc", n.Description }, { "kind", KindOf(n.NetworkInterfaceType.ToString(), n.Description, n.Name) },
                { "up", n.OperationalStatus == OperationalStatus.Up }, { "speed", n.Speed > 0 && n.OperationalStatus == OperationalStatus.Up ? (object)n.Speed : null },
                { "mac", mac.Length == 0 ? null : string.Join(":", mac.Select(b => b.ToString("X2"))) },
                { "ipv4", p.UnicastAddresses.Where(a => a.Address.AddressFamily == AddressFamily.InterNetwork).Select(a => new Dictionary<string, object> { { "ip", a.Address.ToString() }, { "mask", a.IPv4Mask == null ? null : a.IPv4Mask.ToString() } }).ToList() },
                { "ipv6", p.UnicastAddresses.Where(a => a.Address.AddressFamily == AddressFamily.InterNetworkV6 && !a.Address.IsIPv6LinkLocal).Select(a => a.Address.ToString()).ToList() },
                { "gateway", p.GatewayAddresses.Where(a => !a.Address.Equals(System.Net.IPAddress.Any) && !a.Address.Equals(System.Net.IPAddress.IPv6Any)).Select(a => a.Address.ToString().Split('%')[0]).ToList() },
                { "dns", p.DnsAddresses.Select(a => a.ToString().Split('%')[0]).Distinct().Take(6).ToList() }, { "dhcp", dhcp }, { "sent", sent }, { "received", got },
            };
        } catch { return null; }
    }
    /// Windows' own answer to "is there internet?" (the one behind its globe icon), or null when it won't say.
    static bool? Internet() {
        try { dynamic nlm = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("DCB00C01-570F-4A9B-8D69-199FDBA5723B"))); try { return (bool)nlm.IsConnectedToInternet; } finally { Marshal.ReleaseComObject(nlm); } }
        catch { return null; }
    }

    /// How much each network carried in the last 30 days, as Windows counts it (the same count as its Data usage page).
    static object Usage() {
        try {
            var list = new List<Dictionary<string, object>>();
            var states = new Windows.Networking.Connectivity.NetworkUsageStates { Roaming = Windows.Networking.Connectivity.TriStates.DoNotCare, Shared = Windows.Networking.Connectivity.TriStates.DoNotCare };
            var to = DateTimeOffset.Now; var from = to.AddDays(-30);
            foreach (var p in Windows.Networking.Connectivity.NetworkInformation.GetConnectionProfiles()) {
                ulong s = 0, r = 0;
                try { foreach (var u in Wait(p.GetNetworkUsageAsync(from, to, Windows.Networking.Connectivity.DataUsageGranularity.Total, states), 4000)) { s += u.BytesSent; r += u.BytesReceived; } } catch { continue; }
                if (s + r == 0) continue;
                var same = list.FirstOrDefault(x => (string)x["name"] == p.ProfileName);
                if (same != null) { same["sent"] = (long)same["sent"] + (long)s; same["received"] = (long)same["received"] + (long)r; continue; }
                list.Add(new Dictionary<string, object> { { "name", p.ProfileName }, { "kind", p.IsWlanConnectionProfile ? "wifi" : p.IsWwanConnectionProfile ? "cellular" : "wired" }, { "sent", (long)s }, { "received", (long)r } });
            }
            return new Dictionary<string, object> { { "days", 30 }, { "networks", list.OrderByDescending(x => (long)x["sent"] + (long)x["received"]).ToList() } };
        } catch (Exception x) { return new Dictionary<string, object> { { "days", 30 }, { "networks", null }, { "why", x.Message } }; }
    }

    // ---- VPN

    /// VPNs in Windows' own list (its phone books: yours and everyone's), connected or not, and VPN apps' own adapters.
    static List<Dictionary<string, object>> Vpns(List<Dictionary<string, object>> adapters) {
        var list = new List<Dictionary<string, object>>();
        foreach (var f in new[] { Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"Microsoft\Network\Connections\Pbk\rasphone.pbk"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), @"Microsoft\Network\Connections\Pbk\rasphone.pbk") }) {
            string text; try { if (!File.Exists(f)) continue; text = File.ReadAllText(f); } catch { continue; }
            foreach (var v in ParsePbk(text, f.StartsWith(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), StringComparison.OrdinalIgnoreCase))) {
                if (list.Any(x => (string)x["name"] == (string)v["name"])) continue;
                v["connected"] = adapters.Any(a => (string)a["name"] == (string)v["name"] && (bool)a["up"]); list.Add(v);
            }
        }
        foreach (var a in adapters.Where(a => (string)a["kind"] == "vpn" && !list.Any(v => (string)v["name"] == (string)a["name"])))
            list.Add(new Dictionary<string, object> { { "name", (string)a["desc"] }, { "server", null }, { "kind", "app" }, { "connected", a["up"] }, { "canSwitch", false }, { "forAll", false } });
        return list;
    }
    /// The VPN entries of a Windows phone book (rasphone.pbk: an ini file; Type=2 is a VPN).
    public static List<Dictionary<string, object>> ParsePbk(string text, bool forAll) {
        var list = new List<Dictionary<string, object>>(); string name = null, server = null, type = null;
        Action flush = () => { if (name != null && type == "2") list.Add(new Dictionary<string, object> { { "name", name }, { "server", server }, { "kind", "windows" }, { "connected", false }, { "canSwitch", true }, { "forAll", forAll } }); };
        foreach (var raw in (text ?? "").Split('\n')) {
            var l = raw.Trim(); if (l.Length == 0 || l[0] == ';') continue;
            if (l[0] == '[' && l.EndsWith("]")) { flush(); name = l.Substring(1, l.Length - 2); server = null; type = null; continue; }
            var eq = l.IndexOf('='); if (eq < 0) continue; var k = l.Substring(0, eq).Trim(); var v = l.Substring(eq + 1).Trim();
            if (k == "Type") type = v; else if (k == "PhoneNumber" && server == null) server = v;
        }
        flush(); return list;
    }
    object VpnSet(string name, bool on) {
        if (name == "") throw new InvalidOperationException("Say which VPN: name.");
        var known = Vpns(new List<Dictionary<string, object>>()).FirstOrDefault(v => (string)v["name"] == name);
        if (known == null) throw new InvalidOperationException("Windows has no VPN called " + name + ".");
        if (ctx.Test) return new { dry = true, would = (on ? "connect " : "disconnect ") + name };
        return Task.Run(() => {
            var rasdial = Path.Combine(Environment.SystemDirectory, "rasdial.exe");
            var psi = new ProcessStartInfo(rasdial, "\"" + name.Replace("\"", "") + "\"" + (on ? "" : " /disconnect")) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.Default };
            using (var p = Process.Start(psi)) {
                var said = p.StandardOutput.ReadToEndAsync(); if (!p.WaitForExit(45000)) { try { p.Kill(); } catch { } throw new InvalidOperationException("The VPN took too long to answer."); }
                if (p.ExitCode == 0) return (object)new { done = true };
                var words = said.Result.Split('\n').Select(s => s.Trim()).FirstOrDefault(s => s.StartsWith("Remote Access error", StringComparison.OrdinalIgnoreCase)) ?? said.Result.Trim();
                if (p.ExitCode == 691 || p.ExitCode == 703) throw new InvalidOperationException("This VPN needs its user name and password. Windows has none saved for it: add them in Windows' own VPN dialog (Add a VPN) once.");
                throw new InvalidOperationException("The VPN did not " + (on ? "connect" : "disconnect") + ": " + (words == "" ? "error " + p.ExitCode : words));
            }
        });
    }
    object VpnAdd() {
        var rasphone = Path.Combine(Environment.SystemDirectory, "rasphone.exe");
        if (ctx.Test) return new { dry = true, would = "open " + rasphone + " -a" };
        var started = Launcher.Run(new LaunchJob { app = "rasphone.exe", from = "winset" }, Launcher.ShellStep("classic", rasphone, "-a"));
        return started.ContinueWith(t => (object)new { opened = "rasphone.exe" });
    }

    // ---- Proxy

    object ProxySet(Dictionary<string, object> q) {
        var now = NetProxy.Read(); var want = new Dictionary<string, object>(now);
        foreach (var k in new[] { "autoDetect", "manual", "local" }) { var b = Bo(q, k); if (b != null) want[k] = b.Value; }
        foreach (var k in new[] { "script", "server", "bypass" }) if (q.ContainsKey(k)) want[k] = (Q.S(q, k) ?? "").Trim();
        var script = (string)want["script"]; var server = (string)want["server"];
        if (script != "" && !Uri.IsWellFormedUriString(script, UriKind.Absolute)) throw new InvalidOperationException("The setup script's address is a web address, like http://proxy.example/proxy.pac.");
        if ((bool)want["manual"] && server == "") throw new InvalidOperationException("Say the proxy server's address, like proxy.example:8080.");
        if (server != "" && server.IndexOfAny(new[] { ' ', '"' }) >= 0) throw new InvalidOperationException("A proxy address has no spaces: like proxy.example:8080.");
        if (ctx.Test) return new { dry = true, would = want };
        NetProxy.Write((bool)want["autoDetect"], script, (bool)want["manual"], server, (string)want["bypass"], (bool)want["local"]);
        return new { done = true, proxy = NetProxy.Read() };
    }
}

/// Internet settings' proxy for this user (WinINet's per-connection options, the same ones Windows' proxy page changes).
static class NetProxy {
    [DllImport("wininet", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool InternetQueryOption(IntPtr h, int option, IntPtr buf, ref int len);
    [DllImport("wininet", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool InternetSetOption(IntPtr h, int option, IntPtr buf, int len);
    [DllImport("kernel32")] static extern IntPtr GlobalFree(IntPtr p);
    const int PER_CONN = 75, SETTINGS_CHANGED = 39, REFRESH = 37, FLAGS = 1, SERVER = 2, BYPASS = 3, SCRIPT = 4, FLAGS_UI = 10;
    const int DIRECT = 1, PROXY = 2, AUTO_URL = 4, AUTO_DETECT = 8;

    public static Dictionary<string, object> Read() {
        var v = Query(new[] { FLAGS_UI, SERVER, BYPASS, SCRIPT }) ?? Query(new[] { FLAGS, SERVER, BYPASS, SCRIPT });
        if (v == null) return new Dictionary<string, object> { { "autoDetect", true }, { "script", "" }, { "manual", false }, { "server", "" }, { "bypass", "" }, { "local", false }, { "why", "Windows' Internet settings did not answer." } };
        int f = (int)v[0]; var bypass = ((string)v[2]).Split(';').Select(s => s.Trim()).Where(s => s != "").ToList(); var local = bypass.Remove("<local>");
        return new Dictionary<string, object> { { "autoDetect", (f & AUTO_DETECT) != 0 }, { "script", (f & AUTO_URL) != 0 ? (string)v[3] : "" }, { "manual", (f & PROXY) != 0 }, { "server", (string)v[1] }, { "bypass", string.Join("; ", bypass) }, { "local", local } };
    }
    public static void Write(bool autoDetect, string script, bool manual, string server, string bypass, bool local) {
        var by = string.Join(";", (bypass ?? "").Split(';', ',').Select(s => s.Trim()).Where(s => s != "" && s != "<local>").Concat(local ? new[] { "<local>" } : new string[0]));
        var flags = DIRECT | (autoDetect ? AUTO_DETECT : 0) | (script != "" ? AUTO_URL : 0) | (manual ? PROXY : 0);
        var strs = new[] { server ?? "", by, script ?? "" }; var ptrs = strs.Select(s => Marshal.StringToHGlobalUni(s)).ToArray();
        IntPtr arr = Marshal.AllocHGlobal(16 * 4), list = Marshal.AllocHGlobal(32);
        try {
            Marshal.WriteInt32(arr, 0, FLAGS); Marshal.WriteInt64(arr, 8, flags);
            Marshal.WriteInt32(arr, 16, SERVER); Marshal.WriteIntPtr(arr, 24, ptrs[0]);
            Marshal.WriteInt32(arr, 32, BYPASS); Marshal.WriteIntPtr(arr, 40, ptrs[1]);
            Marshal.WriteInt32(arr, 48, SCRIPT); Marshal.WriteIntPtr(arr, 56, ptrs[2]);
            Header(list, 4, arr);
            if (!InternetSetOption(IntPtr.Zero, PER_CONN, list, 32)) throw new InvalidOperationException("Windows would not take the proxy setting (error " + Marshal.GetLastWin32Error() + ").");
            InternetSetOption(IntPtr.Zero, SETTINGS_CHANGED, IntPtr.Zero, 0); InternetSetOption(IntPtr.Zero, REFRESH, IntPtr.Zero, 0);
        } finally { foreach (var p in ptrs) Marshal.FreeHGlobal(p); Marshal.FreeHGlobal(arr); Marshal.FreeHGlobal(list); }
    }
    /// INTERNET_PER_CONN_OPTION_LIST (x64): size, the connection (null: the network you use), how many, the first error, the options.
    static void Header(IntPtr list, int n, IntPtr arr) { Marshal.WriteInt32(list, 0, 32); Marshal.WriteIntPtr(list, 8, IntPtr.Zero); Marshal.WriteInt32(list, 16, n); Marshal.WriteInt32(list, 20, 0); Marshal.WriteIntPtr(list, 24, arr); }
    static object[] Query(int[] opts) {
        int n = opts.Length; IntPtr arr = Marshal.AllocHGlobal(16 * n), list = Marshal.AllocHGlobal(32);
        try {
            for (int i = 0; i < n; i++) { Marshal.WriteInt32(arr, i * 16, opts[i]); Marshal.WriteInt32(arr, i * 16 + 4, 0); Marshal.WriteInt64(arr, i * 16 + 8, 0); }
            Header(list, n, arr); int len = 32;
            if (!InternetQueryOption(IntPtr.Zero, PER_CONN, list, ref len)) return null;
            var r = new object[n];
            for (int i = 0; i < n; i++) {
                if (opts[i] == FLAGS || opts[i] == FLAGS_UI) { r[i] = Marshal.ReadInt32(arr, i * 16 + 8); continue; }
                var p = Marshal.ReadIntPtr(arr, i * 16 + 8); r[i] = p == IntPtr.Zero ? "" : Marshal.PtrToStringUni(p); if (p != IntPtr.Zero) GlobalFree(p);
            }
            return r;
        } finally { Marshal.FreeHGlobal(arr); Marshal.FreeHGlobal(list); }
    }
}

/// Wi-Fi beyond quick settings: saved networks, forgetting one, "connect automatically", and the connection's details (band,
/// channel, speed). Its own handle on Windows' Native Wifi service (what netsh wlan uses), so quick settings' is never held up.
class WifiMore {
    IntPtr h;
    [DllImport("wlanapi", CharSet = CharSet.Unicode)] static extern uint WlanGetProfile(IntPtr h, ref Guid g, string name, IntPtr r, out IntPtr xml, ref uint flags, out uint access);
    [DllImport("wlanapi")] static extern uint WlanGetNetworkBssList(IntPtr h, ref Guid g, IntPtr ssid, int bssType, bool secured, IntPtr r, out IntPtr list);

    public WifiMore() { uint v; var e = QW.WlanOpenHandle(2, IntPtr.Zero, out v, out h); if (e != 0) { h = IntPtr.Zero; throw new InvalidOperationException(e == 1062 ? "the Wi-Fi service isn't running" : "error " + e); } }
    public void Stop() { if (h != IntPtr.Zero) { QW.WlanCloseHandle(h, IntPtr.Zero); h = IntPtr.Zero; } }
    public static Dictionary<string, object> Absent() { return new Dictionary<string, object> { { "present", false }, { "profiles", new object[0] } }; }

    /// The Wi-Fi adapter to use: the connected one, or else the first.
    bool Adapter(out Guid g) {
        g = Guid.Empty; if (h == IntPtr.Zero) return false; IntPtr list;
        if (QW.WlanEnumInterfaces(h, IntPtr.Zero, out list) != 0) return false;
        try {
            int n = Marshal.ReadInt32(list, 0); if (n == 0) return false;
            for (int i = 0; i < n; i++) { var item = list + 8 + i * 532; if (Marshal.ReadInt32(item, 528) == 1) { g = (Guid)Marshal.PtrToStructure(item, typeof(Guid)); return true; } }
            g = (Guid)Marshal.PtrToStructure(list + 8, typeof(Guid)); return true;
        } finally { QW.WlanFreeMemory(list); }
    }
    static string Ssid(IntPtr p) { int n = Math.Min(32, Marshal.ReadInt32(p)); var b = new byte[n]; Marshal.Copy(p + 4, b, 0, n); return Encoding.UTF8.GetString(b); }

    /// Which adapter (its id, as NetworkInterface names it) is joined to which network, or nulls.
    public void Connected(out string id, out string ssid) {
        id = null; ssid = null; Guid g; if (!Adapter(out g)) return; int size; IntPtr data, type;
        if (QW.WlanQueryInterface(h, ref g, 7 /* current_connection */, IntPtr.Zero, out size, out data, out type) != 0) return;
        try { if (Marshal.ReadInt32(data, 0) == 1) { id = g.ToString("B").ToUpperInvariant(); ssid = Ssid(data + 520); } } finally { QW.WlanFreeMemory(data); }
    }

    class Profile { public string name; public uint flags; }
    List<Profile> Profiles(Guid g) {
        var all = new List<Profile>(); IntPtr list; if (QW.WlanGetProfileList(h, ref g, IntPtr.Zero, out list) != 0) return all;
        try { int n = Marshal.ReadInt32(list, 0); for (int i = 0; i < n; i++) { var item = list + 8 + i * 516; all.Add(new Profile { name = Marshal.PtrToStringUni(item), flags = (uint)Marshal.ReadInt32(item, 512) }); } } finally { QW.WlanFreeMemory(list); }
        return all;
    }
    string Xml(Guid g, string name, out uint flags, out uint access) {
        flags = 0; IntPtr x; var e = WlanGetProfile(h, ref g, name, IntPtr.Zero, out x, ref flags, out access);
        if (e != 0) throw new InvalidOperationException(e == 1168 ? "Windows doesn't know a network called " + name + "." : "Windows would not read the network " + name + " (error " + e + ").");
        try { return Marshal.PtrToStringUni(x); } finally { QW.WlanFreeMemory(x); }
    }
    static XmlNamespaceManager Ns(XmlDocument d) { var m = new XmlNamespaceManager(d.NameTable); m.AddNamespace("w", "http://www.microsoft.com/networking/WLAN/profile/v1"); return m; }
    static readonly Dictionary<string, string> SECURITY = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
        { "open", "Open" }, { "shared", "WEP" }, { "WPA", "WPA-Enterprise" }, { "WPAPSK", "WPA-Personal" }, { "WPA2", "WPA2-Enterprise" }, { "WPA2PSK", "WPA2-Personal" },
        { "WPA3", "WPA3-Enterprise" }, { "WPA3ENT", "WPA3-Enterprise" }, { "WPA3ENT192", "WPA3-Enterprise 192-bit" }, { "WPA3SAE", "WPA3-Personal" }, { "OWE", "Enhanced Open" },
    };
    /// One profile's XML, read: its network name, "connect automatically", and its security in words.
    public static Dictionary<string, object> ReadXml(string xml) {
        var d = new XmlDocument(); d.LoadXml(xml); var m = Ns(d);
        var mode = d.SelectSingleNode("/w:WLANProfile/w:connectionMode", m); var auth = d.SelectSingleNode("//w:authEncryption/w:authentication", m); var ssid = d.SelectSingleNode("/w:WLANProfile/w:SSIDConfig/w:SSID/w:name", m);
        string sec; SECURITY.TryGetValue(auth == null ? "" : auth.InnerText, out sec);
        return new Dictionary<string, object> { { "ssid", ssid == null ? null : ssid.InnerText }, { "auto", mode == null || mode.InnerText == "auto" }, { "security", sec ?? (auth == null ? "Open" : auth.InnerText) } };
    }
    /// The same profile with "connect automatically" on or off (everything else, the encrypted password too, as it was).
    public static string SetAuto(string xml, bool on) {
        var d = new XmlDocument(); d.LoadXml(xml); var m = Ns(d); var root = d.DocumentElement;
        var mode = d.SelectSingleNode("/w:WLANProfile/w:connectionMode", m);
        if (mode == null) { mode = d.CreateElement("connectionMode", "http://www.microsoft.com/networking/WLAN/profile/v1"); var type = d.SelectSingleNode("/w:WLANProfile/w:connectionType", m); if (type != null) root.InsertAfter(mode, type); else root.AppendChild(mode); }
        mode.InnerText = on ? "auto" : "manual"; return d.OuterXml;
    }

    public Dictionary<string, object> Saved() {
        Guid g; if (!Adapter(out g)) return Absent();
        var near = new Dictionary<string, bool>(); IntPtr list;
        if (QW.WlanGetAvailableNetworkList(h, ref g, 0, IntPtr.Zero, out list) == 0) {
            try { int n = Marshal.ReadInt32(list, 0); for (int i = 0; i < n; i++) { var p = list + 8 + i * 628; var prof = Marshal.PtrToStringUni(p); if (prof == "") continue; bool con = (Marshal.ReadInt32(p, 620) & 1) != 0; bool was; near[prof] = near.TryGetValue(prof, out was) && was || con; } } finally { QW.WlanFreeMemory(list); }
        }
        var all = new List<Dictionary<string, object>>();
        foreach (var p in Profiles(g)) {
            var d = new Dictionary<string, object> { { "name", p.name }, { "ssid", p.name }, { "auto", true }, { "security", null }, { "forAll", (p.flags & 2) == 0 }, { "policy", (p.flags & 1) != 0 } };
            try { uint f, access; var x = Xml(g, p.name, out f, out access); foreach (var kv in ReadXml(x)) d[kv.Key] = kv.Value ?? d[kv.Key]; d["canChange"] = (access & 0x70023) == 0x70023 && (p.flags & 1) == 0; } catch { d["canChange"] = false; }
            bool c; d["inRange"] = near.TryGetValue(p.name, out c); d["connected"] = c;
            all.Add(d);
        }
        return new Dictionary<string, object> { { "present", true }, { "profiles", all } };
    }

    public object Forget(string profile, bool dry) {
        Guid g; if (!Adapter(out g)) throw new InvalidOperationException("This PC has no Wi-Fi.");
        var p = Profiles(g).FirstOrDefault(x => x.name == profile); if (p == null) throw new InvalidOperationException("Windows doesn't know a network called " + profile + ".");
        if ((p.flags & 1) != 0) throw new InvalidOperationException("Your organisation set up " + profile + "; it can't be forgotten here.");
        if (dry) return new { dry = true, would = "forget " + profile, forAll = (p.flags & 2) == 0 };
        var e = QW.WlanDeleteProfile(h, ref g, profile, IntPtr.Zero);
        if (e == 5) throw new InvalidOperationException(profile + " is kept for everyone on this PC, so only an administrator can forget it.");
        if (e != 0) throw new InvalidOperationException("Windows would not forget " + profile + " (error " + e + ").");
        return new { done = true };
    }
    public object Auto(string profile, bool on, bool dry) {
        Guid g; if (!Adapter(out g)) throw new InvalidOperationException("This PC has no Wi-Fi.");
        var p = Profiles(g).FirstOrDefault(x => x.name == profile); if (p == null) throw new InvalidOperationException("Windows doesn't know a network called " + profile + ".");
        if ((p.flags & 1) != 0) throw new InvalidOperationException("Your organisation set up " + profile + "; it can't be changed here.");
        uint f, access; var xml = Xml(g, profile, out f, out access);
        if ((bool)ReadXml(xml)["auto"] == on) return new { done = true, already = true };
        var changed = SetAuto(xml, on);
        if (dry) return new { dry = true, would = (on ? "connect automatically to " : "only connect by hand to ") + profile };
        uint bad; var e = QW.WlanSetProfile(h, ref g, p.flags & 2 /* yours only, or for everyone, as it was */, changed, null, true, IntPtr.Zero, out bad);
        if (e == 5) throw new InvalidOperationException(profile + " is kept for everyone on this PC, so only an administrator can change it.");
        if (e != 0) throw new InvalidOperationException("Windows would not change " + profile + " (error " + e + (bad != 0 ? ", reason " + bad : "") + ").");
        return new { done = true };
    }

    /// Wi-Fi generations by Windows' radio type: [name, standard].
    public static string[] Phy(int t) {
        switch (t) {
            case 4: return new[] { "Wi-Fi 2", "802.11a" }; case 5: return new[] { "Wi-Fi 1", "802.11b" }; case 6: return new[] { "Wi-Fi 3", "802.11g" };
            case 7: return new[] { "Wi-Fi 4", "802.11n" }; case 8: return new[] { "Wi-Fi 5", "802.11ac" }; case 9: return new[] { "WiGig", "802.11ad" };
            case 10: return new[] { "Wi-Fi 6", "802.11ax" }; case 11: return new[] { "Wi-Fi 7", "802.11be" };
        }
        return new string[] { null, null };
    }
    /// The band and channel from a centre frequency in kHz.
    public static string Band(uint khz, out int channel) {
        var mhz = (int)(khz / 1000); channel = 0;
        if (mhz >= 2400 && mhz < 2500) { channel = mhz == 2484 ? 14 : (mhz - 2407) / 5; return "2.4 GHz"; }
        if (mhz >= 5925 && mhz < 7200) { channel = (mhz - 5950) / 5; return "6 GHz"; }
        if (mhz >= 4900 && mhz < 5925) { channel = (mhz - 5000) / 5; return "5 GHz"; }
        if (mhz >= 57000) return "60 GHz";
        return null;
    }
    static readonly Dictionary<int, string> AUTH = new Dictionary<int, string> { { 1, "Open" }, { 2, "WEP" }, { 3, "WPA-Enterprise" }, { 4, "WPA-Personal" }, { 6, "WPA2-Enterprise" }, { 7, "WPA2-Personal" }, { 8, "WPA3-Enterprise 192-bit" }, { 9, "WPA3-Personal" }, { 10, "Enhanced Open" }, { 11, "WPA3-Enterprise" } };
    static readonly Dictionary<int, string> CIPHER = new Dictionary<int, string> { { 0, "None" }, { 1, "WEP" }, { 2, "TKIP" }, { 4, "AES (CCMP)" }, { 5, "WEP" }, { 6, "AES (GCMP)" }, { 8, "AES (GCMP-256)" }, { 9, "AES (CCMP-256)" }, { 0x101, "WEP" } };

    public Dictionary<string, object> Props() {
        Guid g; if (!Adapter(out g)) return new Dictionary<string, object> { { "present", false }, { "connected", false } };
        int size; IntPtr data, type; var r = new Dictionary<string, object> { { "present", true }, { "connected", false } };
        var e = QW.WlanQueryInterface(h, ref g, 7 /* current_connection */, IntPtr.Zero, out size, out data, out type);
        if (e == 5) { r["why"] = "location"; return r; }
        if (e != 0) return r;
        byte[] bssid = new byte[6];
        try {
            if (Marshal.ReadInt32(data, 0) != 1) return r;
            r["connected"] = true; r["profile"] = Marshal.PtrToStringUni(data + 8); r["ssid"] = Ssid(data + 520);
            Marshal.Copy(data + 560, bssid, 0, 6); r["bssid"] = string.Join(":", bssid.Select(b => b.ToString("x2")));
            var phy = Phy(Marshal.ReadInt32(data, 568)); r["phy"] = phy[0]; r["standard"] = phy[1];
            r["signal"] = Marshal.ReadInt32(data, 576); r["rx"] = Marshal.ReadInt32(data, 580) / 1000; r["tx"] = Marshal.ReadInt32(data, 584) / 1000;
            string a, c; r["security"] = Marshal.ReadInt32(data, 588) == 0 ? "Open" : AUTH.TryGetValue(Marshal.ReadInt32(data, 596), out a) ? a : "Secured";
            r["cipher"] = CIPHER.TryGetValue(Marshal.ReadInt32(data, 600), out c) ? c : null;
        } finally { QW.WlanFreeMemory(data); }
        if (QW.WlanQueryInterface(h, ref g, 0x10000102 /* rssi */, IntPtr.Zero, out size, out data, out type) == 0) { r["rssi"] = Marshal.ReadInt32(data); QW.WlanFreeMemory(data); } else r["rssi"] = null;
        if (QW.WlanQueryInterface(h, ref g, 8 /* channel_number */, IntPtr.Zero, out size, out data, out type) == 0) { r["channel"] = Marshal.ReadInt32(data); QW.WlanFreeMemory(data); }
        /* the band: from the access point's own frequency (a channel number alone can't tell 5 GHz from 6 GHz) */
        IntPtr list;
        if (WlanGetNetworkBssList(h, ref g, IntPtr.Zero, 1, false, IntPtr.Zero, out list) == 0) {
            try {
                int n = Marshal.ReadInt32(list, 4);
                for (int i = 0; i < n; i++) {
                    var p = list + 8 + i * 360; var b = new byte[6]; Marshal.Copy(p + 40, b, 0, 6); if (!b.SequenceEqual(bssid)) continue;
                    var khz = (uint)Marshal.ReadInt32(p, 92); int ch; r["band"] = Band(khz, out ch); r["frequency"] = (int)(khz / 1000); if (!r.ContainsKey("channel") || (int)r["channel"] == 0) r["channel"] = ch; break;
                }
            } finally { QW.WlanFreeMemory(list); }
        }
        if (!r.ContainsKey("band")) { int ch = r.ContainsKey("channel") ? (int)r["channel"] : 0; r["band"] = ch >= 1 && ch <= 14 ? "2.4 GHz" : ch >= 32 && ch <= 177 ? "5 GHz" : null; }
        try { uint f, access; r["auto"] = (bool)ReadXml(Xml(g, (string)r["profile"], out f, out access))["auto"]; } catch { r["auto"] = null; }
        var id = g.ToString("B"); NetworkInterface nic = null; try { nic = NetworkInterface.GetAllNetworkInterfaces().FirstOrDefault(x => string.Equals(x.Id, id, StringComparison.OrdinalIgnoreCase)); } catch { }
        r["adapter"] = nic == null ? null : AdapterOf(nic);
        return r;
    }
    static Dictionary<string, object> AdapterOf(NetworkInterface n) { return WinNet.Adapter(n); }
}
