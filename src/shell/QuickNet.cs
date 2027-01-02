// Network for quick settings: Wi-Fi (networks in range, connect, disconnect), whether the PC is on a cable, Wi-Fi or nothing,
// the Wi-Fi and Bluetooth radios, airplane mode, and paired Bluetooth devices.
// Wi-Fi uses Windows' Native Wifi service (what netsh wlan uses). Radios and Bluetooth devices use the newer Windows Runtime
// calls (Windows.Devices.Radios), run on a background thread so the desktop never waits on them.
//
// Joining a network:
//   - one you have used before (Windows keeps a "profile" for it): connects straight away.
//   - a new open network, or a new home network with a password (WPA2/WPA3-Personal): we make the profile ourselves from the
//     name and password and connect. If the password is wrong, Windows says so and we remove the profile we just made.
//   - a new secured network without a password given: the answer says it needs one ({needs: "password"}), so the screen asks.
//   - work or school networks (sign-in with a user name, certificates) and old WEP: we hand over to Windows' own Wi-Fi page
//     ({needs: "settings", open: "ms-settings:network-wifi"}); typing those in safely is Windows' job.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Security;
using System.Text;
using System.Threading.Tasks;

class QuickWifi {
    IntPtr h; readonly QW.Notify note; /* kept here so the collector never frees it while Windows still calls it */
    readonly Action<string, object> told; string why; uint openError;
    string fresh; /* a profile we made for a new network, removed again if joining fails */

    /// told("wifi", extra) is called from Windows' threads when something happened (extra: what, for example a failed join).
    public QuickWifi(Action<string, object> told) {
        this.told = told; uint v;
        openError = QW.WlanOpenHandle(2, IntPtr.Zero, out v, out h);
        if (openError != 0) { h = IntPtr.Zero; why = openError == 1062 ? "no-service" : "error " + openError; return; } /* 1062: the Wi-Fi service isn't running (no Wi-Fi in this PC) */
        note = Heard; uint prev; QW.WlanRegisterNotification(h, 0x8 | 0x10 /* ACM and MSM */, true, note, IntPtr.Zero, IntPtr.Zero, out prev);
    }
    public void Stop() { if (h == IntPtr.Zero) return; uint prev; QW.WlanRegisterNotification(h, 0, true, null, IntPtr.Zero, IntPtr.Zero, out prev); QW.WlanCloseHandle(h, IntPtr.Zero); h = IntPtr.Zero; }

    void Heard(IntPtr data, IntPtr ctx) {
        try {
            int source = Marshal.ReadInt32(data, 0), code = Marshal.ReadInt32(data, 4); IntPtr p = Marshal.ReadIntPtr(data, 32);
            if (source == 0x8) {
                switch (code) {
                    case 7: told("wifi", new { @event = "scanned" }); break;
                    case 8: told("wifi", new { @event = "scan-failed" }); break;
                    case 10: { /* joining finished: worked, or not and why */
                        int reason = p == IntPtr.Zero ? 0 : Marshal.ReadInt32(p, 560); string profile = p == IntPtr.Zero ? "" : Marshal.PtrToStringUni(p + 4);
                        if (reason == 0) { if (profile == fresh) fresh = null; told("wifi", new { @event = "connected", profile }); }
                        else { var gone = profile != "" && profile == fresh; if (gone) { fresh = null; Task.Run(() => Forget(profile)); } told("wifi", new { @event = "failed", profile, reason = Reason(reason), wrongPassword = IsKeyProblem(reason), forgot = gone }); }
                        break;
                    }
                    case 11: break; /* one attempt failed; "complete" (10) follows with the final word */
                    case 21: told("wifi", new { @event = "disconnected" }); break;
                    case 13: case 14: told("wifi", new { @event = code == 13 ? "adapter-added" : "adapter-removed" }); break;
                    case 9: told("wifi", new { @event = "connecting" }); break;
                }
            } else if (source == 0x10 && (code == 7 || code == 8)) told("wifi", new { @event = code == 7 ? "radio" : "signal" });
        } catch { }
    }
    /// Removes a profile we made a moment ago for a network that then failed to join (not from Windows' own thread: it says not to).
    void Forget(string profile) { Guid g; if (Adapter(out g)) QW.WlanDeleteProfile(h, ref g, profile, IntPtr.Zero); }
    /// Windows' security reasons (its "MSM security" group): almost always the wrong password.
    static bool IsKeyProblem(int reason) { return reason >= 0x40000 && reason < 0x50000; }
    static string Reason(int code) { var s = new StringBuilder(512); return QW.WlanReasonCodeToString((uint)code, 512, s, IntPtr.Zero) == 0 ? s.ToString().Trim() : "reason " + code; }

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

    static readonly string[] States = { "not-ready", "connected", "ad-hoc", "disconnecting", "disconnected", "connecting", "discovering", "authenticating" };
    /// The Wi-Fi line of the panel: is there Wi-Fi, is it on, which network, how strong.
    public Dictionary<string, object> State() {
        var s = new Dictionary<string, object> { { "present", false }, { "on", false }, { "state", "none" }, { "ssid", null }, { "profile", null }, { "signal", null }, { "secured", null }, { "why", why } };
        Guid g; if (!Adapter(out g)) { if (why == null) s["why"] = "no-adapter"; return s; }
        s["present"] = true; s["why"] = null;
        var radio = Radio(g); s["on"] = radio[0] && radio[1]; s["switchOff"] = !radio[1]; /* switchOff: turned off by a hardware switch or airplane mode */
        int size; IntPtr data; IntPtr type;
        uint e = QW.WlanQueryInterface(h, ref g, 6 /* interface_state */, IntPtr.Zero, out size, out data, out type);
        if (e == 0) { int st = Marshal.ReadInt32(data); QW.WlanFreeMemory(data); s["state"] = st >= 0 && st < States.Length ? States[st] : "unknown"; }
        if ((string)s["state"] == "connected") {
            e = QW.WlanQueryInterface(h, ref g, 7 /* current_connection */, IntPtr.Zero, out size, out data, out type);
            if (e == 0) {
                try { s["profile"] = Marshal.PtrToStringUni(data + 8); s["ssid"] = Ssid(data + 520); s["signal"] = Marshal.ReadInt32(data, 576); s["secured"] = Marshal.ReadInt32(data, 588) != 0; }
                finally { QW.WlanFreeMemory(data); }
            } else if (e == 5) s["why"] = "location"; /* Windows 11 24H2 and later: network names need location permission for apps */
        }
        return s;
    }
    /// [software on, hardware on]: software is the Wi-Fi switch in Settings; hardware a physical switch or airplane mode.
    bool[] Radio(Guid g) {
        int size; IntPtr data, type; var r = new[] { false, false };
        if (QW.WlanQueryInterface(h, ref g, 4 /* radio_state */, IntPtr.Zero, out size, out data, out type) != 0) return r;
        try { int n = Marshal.ReadInt32(data, 0); for (int i = 0; i < n; i++) { if (Marshal.ReadInt32(data, 4 + i * 12 + 4) == 1) r[0] = true; if (Marshal.ReadInt32(data, 4 + i * 12 + 8) == 1) r[1] = true; } }
        finally { QW.WlanFreeMemory(data); }
        return r;
    }
    static string Ssid(IntPtr p) { int n = Math.Min(32, Marshal.ReadInt32(p)); var b = new byte[n]; Marshal.Copy(p + 4, b, 0, n); return Encoding.UTF8.GetString(b); }

    /// Networks in range, strongest first, one line per network name. scan: ask the adapter to look again (results come a few
    /// seconds later as a "scanned" event); without it this is what Windows saw on its last look (it looks every minute or so).
    public Dictionary<string, object> List(bool scan) {
        var none = new List<Dictionary<string, object>>();
        Guid g; if (!Adapter(out g)) return Answer(false, false, none, false, why ?? "no-adapter");
        var radio = Radio(g); bool scanned = false;
        if (scan && radio[0] && radio[1]) scanned = QW.WlanScan(h, ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero) == 0;
        IntPtr list; uint e = QW.WlanGetAvailableNetworkList(h, ref g, 0, IntPtr.Zero, out list);
        if (e == 5) { var a = Answer(true, radio[0] && radio[1], none, scanned, "location"); a["open"] = "ms-settings:privacy-location"; return a; } /* Windows 11 24H2 and later: needs location permission */
        if (e != 0) return Answer(true, radio[0] && radio[1], none, scanned, "error " + e);
        var all = new List<Net>();
        try { int n = Marshal.ReadInt32(list, 0); for (int i = 0; i < n; i++) all.Add(Net.Read(list + 8 + i * 628)); } finally { QW.WlanFreeMemory(list); }
        var merged = all.Where(x => x.ssid != "" && x.bss == 1).GroupBy(x => x.ssid).Select(grp => {
            var best = grp.OrderByDescending(x => x.connected).ThenByDescending(x => x.profile != "").First();
            return new Dictionary<string, object> {
                { "ssid", best.ssid }, { "signal", grp.Max(x => x.signal) }, { "secured", best.secured }, { "security", best.Kind() },
                { "connected", grp.Any(x => x.connected) }, { "known", grp.Any(x => x.profile != "") }, { "profile", grp.Select(x => x.profile).FirstOrDefault(x => x != "") },
                { "canJoin", best.Kind() != "enterprise" && best.Kind() != "wep" },
            };
        }).OrderByDescending(d => (bool)d["connected"]).ThenByDescending(d => (int)d["signal"]).ToList();
        return Answer(true, radio[0] && radio[1], merged, scanned, null);
    }
    static Dictionary<string, object> Answer(bool present, bool on, List<Dictionary<string, object>> networks, bool scanned, string why) {
        return new Dictionary<string, object> { { "present", present }, { "on", on }, { "networks", networks }, { "scanned", scanned }, { "why", why } };
    }

    class Net {
        public string profile, ssid; public int bss, signal, auth, cipher; public bool secured, connected;
        public static Net Read(IntPtr p) {
            int flags = Marshal.ReadInt32(p, 620);
            return new Net { profile = Marshal.PtrToStringUni(p), ssid = Ssid(p + 512), bss = Marshal.ReadInt32(p, 548), signal = Marshal.ReadInt32(p, 604), secured = Marshal.ReadInt32(p, 608) != 0,
                auth = Marshal.ReadInt32(p, 612), cipher = Marshal.ReadInt32(p, 616), connected = (flags & 1) != 0 };
        }
        /// open, owe (open but encrypted), personal (a password: WPA/WPA2/WPA3), enterprise (a work sign-in) or wep (very old).
        public string Kind() {
            if (auth == 1 && (cipher == 0)) return "open";
            if (auth == 10) return "owe";
            if (auth == 4 || auth == 7 || auth == 9) return "personal";
            if (auth == 2 || cipher == 1 || cipher == 5 || cipher == 0x101) return "wep";
            return "enterprise";
        }
        public string ProfileAuth() { return auth == 9 ? "WPA3SAE" : auth == 7 ? "WPA2PSK" : auth == 4 ? "WPAPSK" : auth == 10 ? "OWE" : "open"; }
        public string ProfileCipher() { return auth == 1 ? "none" : cipher == 2 ? "TKIP" : "AES"; }
    }

    /// Joins a network: q.profile (one Windows knows), or q.ssid with q.password for a new one. dry: only says what it would do.
    public object Connect(Dictionary<string, object> q, bool dry) {
        Guid g; if (!Adapter(out g)) throw new InvalidOperationException("This PC has no Wi-Fi.");
        string profile = Q.S(q, "profile"), ssid = Q.S(q, "ssid"), password = Q.S(q, "password");
        if (profile == "" && ssid == "") throw new InvalidOperationException("Say which network: profile (one used before) or ssid.");
        var nets = (List<Dictionary<string, object>>)List(false)["networks"];
        if (profile == "") { var known = nets.FirstOrDefault(n => (string)n["ssid"] == ssid && (bool)n["known"]); if (known != null) profile = (string)known["profile"]; }
        if (profile != "") {
            if (!Profiles(g).Contains(profile)) throw new InvalidOperationException("Windows doesn't know a network called " + profile + ".");
            if (dry) return new { dry = true, would = "connect", profile };
            Join(g, profile); return new { started = true, profile };
        }
        var net = nets.FirstOrDefault(n => (string)n["ssid"] == ssid);
        if (net == null) throw new InvalidOperationException("The network " + ssid + " isn't in range right now.");
        var kind = (string)net["security"];
        if (kind == "enterprise" || kind == "wep") return new { needs = "settings", ssid, security = kind, open = "ms-settings:network-wifi", why = kind == "wep" ? "This network uses very old security (WEP); join it from Windows' Wi-Fi settings." : "This network needs a work or school sign-in; join it from Windows' Wi-Fi settings." };
        if (kind == "personal" && password == "") return new { needs = "password", ssid };
        if (kind == "personal" && !GoodKey(password)) throw new InvalidOperationException("A Wi-Fi password is 8 to 63 characters.");
        if (dry) return new { dry = true, would = "join", ssid, security = kind, withPassword = password != "" };
        var raw = RawNet(g, ssid); var xml = ProfileXml(ssid, raw.ProfileAuth(), raw.ProfileCipher(), kind == "personal" ? password : null); uint bad;
        var e = QW.WlanSetProfile(h, ref g, 0, xml, null, true, IntPtr.Zero, out bad);
        if (e != 0) throw new InvalidOperationException("Windows would not save this network (" + (bad != 0 ? Reason((int)bad) : "error " + e) + ").");
        fresh = ssid; Join(g, ssid); return new { started = true, profile = ssid, isNew = true };
    }
    void Join(Guid g, string profile) {
        var p = new QW.CONNECT { mode = 0 /* use a profile */, profile = profile, bssType = 1 /* infrastructure */ };
        var e = QW.WlanConnect(h, ref g, ref p, IntPtr.Zero); if (e != 0) throw new InvalidOperationException("Windows would not start joining (error " + e + ").");
    }
    public object Disconnect(bool dry) {
        Guid g; if (!Adapter(out g)) throw new InvalidOperationException("This PC has no Wi-Fi.");
        var s = State(); if ((string)s["state"] != "connected") return new { already = true };
        if (dry) return new { dry = true, would = "disconnect", ssid = s["ssid"] };
        var e = QW.WlanDisconnect(h, ref g, IntPtr.Zero); if (e != 0) throw new InvalidOperationException("Windows would not disconnect (error " + e + ")."); return new { done = true };
    }
    HashSet<string> Profiles(Guid g) {
        var all = new HashSet<string>(); IntPtr list; if (QW.WlanGetProfileList(h, ref g, IntPtr.Zero, out list) != 0) return all;
        try { int n = Marshal.ReadInt32(list, 0); for (int i = 0; i < n; i++) all.Add(Marshal.PtrToStringUni(list + 8 + i * 516)); } finally { QW.WlanFreeMemory(list); }
        return all;
    }
    Net RawNet(Guid g, string ssid) {
        IntPtr list; if (QW.WlanGetAvailableNetworkList(h, ref g, 0, IntPtr.Zero, out list) != 0) throw new InvalidOperationException("Could not read the networks in range.");
        try { int n = Marshal.ReadInt32(list, 0); for (int i = 0; i < n; i++) { var x = Net.Read(list + 8 + i * 628); if (x.ssid == ssid) return x; } } finally { QW.WlanFreeMemory(list); }
        throw new InvalidOperationException("The network " + ssid + " isn't in range right now.");
    }
    public static bool GoodKey(string k) { return k.Length >= 8 && k.Length <= 63 || k.Length == 64 && k.All(Uri.IsHexDigit); }
    /// The profile Windows keeps for a network: its name, its security, and the password (Windows encrypts it when it saves it).
    public static string ProfileXml(string ssid, string auth, string cipher, string key) {
        var hex = string.Concat(Encoding.UTF8.GetBytes(ssid).Select(b => b.ToString("X2"))); var name = SecurityElement.Escape(ssid);
        var shared = key == null ? "" : "<sharedKey><keyType>" + (key.Length == 64 ? "networkKey" : "passPhrase") + "</keyType><protected>false</protected><keyMaterial>" + SecurityElement.Escape(key) + "</keyMaterial></sharedKey>";
        return "<?xml version=\"1.0\"?><WLANProfile xmlns=\"http://www.microsoft.com/networking/WLAN/profile/v1\"><name>" + name + "</name><SSIDConfig><SSID><hex>" + hex + "</hex><name>" + name + "</name></SSID></SSIDConfig>"
            + "<connectionType>ESS</connectionType><connectionMode>auto</connectionMode><MSM><security><authEncryption><authentication>" + auth + "</authentication><encryption>" + cipher + "</encryption><useOneX>false</useOneX></authEncryption>"
            + shared + "</security></MSM></WLANProfile>";
    }

    /// How the PC reaches the network: "wired" (a cable), "wifi", or "none". Virtual adapters (VPNs, Hamachi, Hyper-V) don't count.
    public static object Net_(bool wifiConnected) {
        bool wired = false;
        try {
            foreach (var n in NetworkInterface.GetAllNetworkInterfaces()) {
                if (n.OperationalStatus != OperationalStatus.Up || (n.NetworkInterfaceType != NetworkInterfaceType.Ethernet && n.NetworkInterfaceType != NetworkInterfaceType.GigabitEthernet)) continue;
                var d = (n.Description + " " + n.Name).ToLowerInvariant();
                if (new[] { "virtual", "hamachi", "vpn", "hyper-v", "vmware", "virtualbox", "tap-", "wintun", "wireguard", "loopback", "bluetooth" }.Any(d.Contains)) continue;
                if (n.GetIPProperties().GatewayAddresses.Any(a => !a.Address.Equals(System.Net.IPAddress.Any) && !a.Address.Equals(System.Net.IPAddress.IPv6Any))) { wired = true; break; }
            }
        } catch { }
        return new Dictionary<string, object> { { "kind", wired ? "wired" : wifiConnected ? "wifi" : "none" }, { "internet", Internet() } };
    }
    /// Windows' own answer to "is there internet?" (the same one behind the globe icon), or null if it won't say.
    static bool? Internet() {
        try { dynamic nlm = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("DCB00C01-570F-4A9B-8D69-199FDBA5723B"))); try { return (bool)nlm.IsConnectedToInternet; } finally { Marshal.ReleaseComObject(nlm); } }
        catch { return null; }
    }
}

/// The radios (Wi-Fi, Bluetooth, mobile data) and airplane mode, plus paired Bluetooth devices. All the slow work runs
/// on a background thread; the panel reads the last answer, which is kept fresh by Windows' own change messages.
class QuickRadios {
    readonly Action<string> soon; readonly object gate = new object();
    List<Windows.Devices.Radios.Radio> radios = new List<Windows.Devices.Radios.Radio>(); bool asked; string access = "not-asked";
    Dictionary<string, object> radioState, btState;

    public QuickRadios(Action<string> soon) { this.soon = soon; }
    static T Wait<T>(Windows.Foundation.IAsyncOperation<T> op, int ms = 5000) { var t = System.WindowsRuntimeSystemExtensions.AsTask(op); if (!t.Wait(ms)) throw new TimeoutException("Windows took too long to answer."); return t.Result; }

    /// Reads the radios again (on a background thread); calls soon("radios") when done.
    public Task Refresh() {
        return Task.Run(() => {
            try {
                var now = Wait(Windows.Devices.Radios.Radio.GetRadiosAsync()).ToList();
                lock (gate) {
                    /* keep the radios we already listen to (Windows keeps their state up to date); listen to new ones */
                    now = now.Select(r => radios.FirstOrDefault(o => o.Kind == r.Kind && o.Name == r.Name) ?? Listen(r)).ToList();
                    radios = now; string from; var air = Airplane(out from);
                    radioState = new Dictionary<string, object> {
                        { "airplane", air }, { "airplaneFrom", from }, { "wifi", Kind(now, Windows.Devices.Radios.RadioKind.WiFi) }, { "bluetooth", Kind(now, Windows.Devices.Radios.RadioKind.Bluetooth) },
                        { "mobile", Kind(now, Windows.Devices.Radios.RadioKind.MobileBroadband) }, { "access", access },
                    };
                }
            } catch (Exception x) { Core.Log("quick radios: " + x.Message); lock (gate) radioState = new Dictionary<string, object> { { "airplane", Airplane() }, { "wifi", "unknown" }, { "bluetooth", "unknown" }, { "mobile", "unknown" }, { "access", access }, { "why", x.Message } }; }
            soon("radios-read");
        });
    }
    Windows.Devices.Radios.Radio Listen(Windows.Devices.Radios.Radio r) { r.StateChanged += (o, e) => soon("radios"); return r; }
    static string Kind(List<Windows.Devices.Radios.Radio> all, Windows.Devices.Radios.RadioKind k) {
        var r = all.Where(x => x.Kind == k).ToList(); if (r.Count == 0) return "none";
        return r.Any(x => x.State == Windows.Devices.Radios.RadioState.On) ? "on" : r.Any(x => x.State == Windows.Devices.Radios.RadioState.Off) ? "off" : r.Any(x => x.State == Windows.Devices.Radios.RadioState.Disabled) ? "disabled" : "unknown";
    }
    public Dictionary<string, object> State() { lock (gate) return radioState; }

    /// Airplane mode, as Windows keeps it: what Windows' radio manager says, or else its saved setting.
    public static bool? Airplane() { string from; return Airplane(out from); }
    public static bool? Airplane(out string from) {
        from = null;
        try { var m = (QR.IRadioManager)new QR.RadioManagementAPI(); try { int on, b, why; if (m.GetSystemRadioState(out on, out b, out why) == 0) { from = "radio-manager"; return on == 0; } } finally { Marshal.ReleaseComObject(m); } } catch { }
        try { using (var k = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\RadioManagement\SystemRadioState")) { var v = k == null ? null : k.GetValue(""); if (v is int) { from = "saved"; return (int)v == 1; } } } catch { }
        return null;
    }

    /// Turns a radio on or off: kind is wifi, bluetooth, mobile or airplane. dry: only says what it would do.
    public object Set(string kind, bool on, bool dry) {
        if (kind == "airplane") {
            if (Airplane() == null) throw new InvalidOperationException("Windows won't say whether airplane mode is on here.");
            if (dry) return new { dry = true, would = "airplane " + (on ? "on" : "off") };
            var m = (QR.IRadioManager)new QR.RadioManagementAPI();
            try { var e = m.SetSystemRadioState(on ? 0 : 1); if (e != 0) throw new InvalidOperationException("Windows would not change airplane mode (error " + e + ")."); } finally { Marshal.ReleaseComObject(m); }
            soon("radios"); return new { done = true };
        }
        Windows.Devices.Radios.RadioKind k;
        switch (kind) { case "wifi": k = Windows.Devices.Radios.RadioKind.WiFi; break; case "bluetooth": k = Windows.Devices.Radios.RadioKind.Bluetooth; break; case "mobile": k = Windows.Devices.Radios.RadioKind.MobileBroadband; break; default: throw new InvalidOperationException("kind is wifi, bluetooth, mobile or airplane."); }
        List<Windows.Devices.Radios.Radio> mine; lock (gate) mine = radios.Where(r => r.Kind == k).ToList();
        if (mine.Count == 0) throw new InvalidOperationException("This PC has no " + (kind == "wifi" ? "Wi-Fi" : kind == "bluetooth" ? "Bluetooth" : "mobile data") + " radio.");
        if (dry) return new { dry = true, would = kind + " " + (on ? "on" : "off"), radios = mine.Select(r => r.Name).ToList() };
        return Task.Run(() => {
            if (!asked) { access = Wait(Windows.Devices.Radios.Radio.RequestAccessAsync()).ToString(); asked = true; } /* desktop apps are allowed unless "let apps control device radios" is off in Settings */
            var results = mine.Select(r => Wait(r.SetStateAsync(on ? Windows.Devices.Radios.RadioState.On : Windows.Devices.Radios.RadioState.Off)).ToString()).ToList();
            soon("radios");
            if (results.Any(x => x != "Allowed")) throw new InvalidOperationException("Windows did not allow it (" + string.Join(", ", results.Distinct()) + "). Check Settings, Privacy, Radios.");
            return (object)new { done = true };
        }).GetAwaiter().GetResult();
    }

    /// Paired Bluetooth devices and whether each is connected right now (classic and low-energy devices; one line each).
    /// Read from Windows' device list, which keeps both: no searching over the air (a search makes Bluetooth headphones
    /// stutter, and Windows' newer device query does one and takes half a minute). Pairing a new device is Windows' job:
    /// ms-settings:bluetooth.
    public Task RefreshBluetooth() {
        return Task.Run(() => {
            var list = new List<Dictionary<string, object>>(); string why = null; var byDevice = new Dictionary<string, Dictionary<string, object>>();
            try {
                foreach (var e in new[] { "BTHENUM", "BTHLE" })
                    foreach (var d in QB.Paired(e)) {
                        /* one line per device, as Settings shows: a device's classic and low-energy halves share Windows' device
                           container; two devices with the same name (two Xbox controllers) stay two lines */
                        Dictionary<string, object> same; byDevice.TryGetValue(d.device, out same);
                        if (same != null) { same["connected"] = (bool)same["connected"] || d.connected; if ((string)same["kind"] != (e == "BTHLE" ? "le" : "classic")) same["kind"] = "both"; continue; }
                        var line = new Dictionary<string, object> { { "name", d.name }, { "connected", d.connected }, { "kind", e == "BTHLE" ? "le" : "classic" } }; list.Add(line); byDevice[d.device] = line;
                    }
            } catch (Exception x) { why = x.Message; }
            lock (gate) btState = new Dictionary<string, object> { { "devices", list.OrderByDescending(x => (bool)x["connected"]).ThenBy(x => (string)x["name"]).ToList() }, { "why", why }, { "open", "ms-settings:bluetooth" } };
            soon("bluetooth-read");
        });
    }
    public Dictionary<string, object> Bluetooth() {
        Dictionary<string, object> r, b; lock (gate) { r = radioState; b = btState; }
        var s = r == null ? "unknown" : (string)r["bluetooth"];
        return new Dictionary<string, object> { { "present", s != "none" && s != "unknown" ? (object)true : s == "none" ? (object)false : null }, { "on", s == "on" }, { "devices", b == null ? null : b["devices"] }, { "why", b == null ? null : b["why"] }, { "open", "ms-settings:bluetooth" } };
    }
}

/// Windows' device list (SetupAPI): paired Bluetooth devices are entries named BTHENUM\DEV_... (classic) and BTHLE\DEV_...
/// (low energy). Each keeps a "connected" flag, the same one Settings shows.
static class QB {
    [StructLayout(LayoutKind.Sequential)] struct INFO { public uint cbSize; public Guid cls; public uint inst; public IntPtr reserved; }
    [StructLayout(LayoutKind.Sequential)] struct KEY { public Guid fmtid; public uint pid; }
    [DllImport("setupapi", CharSet = CharSet.Unicode)] static extern IntPtr SetupDiGetClassDevs(IntPtr cls, string enumerator, IntPtr parent, uint flags);
    [DllImport("setupapi")] static extern bool SetupDiEnumDeviceInfo(IntPtr set, uint i, ref INFO d);
    [DllImport("setupapi", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceInstanceId(IntPtr set, ref INFO d, StringBuilder id, int size, out int need);
    [DllImport("setupapi", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceProperty(IntPtr set, ref INFO d, ref KEY key, out uint type, byte[] buf, int size, out int need, uint flags);
    [DllImport("setupapi")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr set);
    static readonly KEY NAME = new KEY { fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 }, CONNECTED = new KEY { fmtid = new Guid("83da6326-97a6-4088-9453-a1923f573b29"), pid = 15 },
        CONTAINER = new KEY { fmtid = new Guid("8c7ed206-3f8a-4827-b3ab-ae9e1faefc6c"), pid = 2 };

    /// device: Windows' device container (the same for a device's classic and low-energy entries), else its address.
    public class Dev { public string name, device; public bool connected; }
    /// Paired devices of one kind ("BTHENUM" or "BTHLE").
    public static List<Dev> Paired(string enumerator) {
        var all = new List<Dev>();
        var set = SetupDiGetClassDevs(IntPtr.Zero, enumerator, IntPtr.Zero, 0x4 | 0x2 /* all classes, present */); if (set == (IntPtr)(-1)) return all;
        try {
            var d = new INFO { cbSize = (uint)Marshal.SizeOf(typeof(INFO)) };
            for (uint i = 0; SetupDiEnumDeviceInfo(set, i, ref d); i++) {
                var id = new StringBuilder(512); int need; if (!SetupDiGetDeviceInstanceId(set, ref d, id, 512, out need) || !id.ToString().StartsWith(enumerator + "\\DEV_", StringComparison.OrdinalIgnoreCase)) continue;
                var name = Text(set, ref d, NAME); if (name == "") continue;
                var dev = Container(set, ref d) ?? id.ToString().Substring(enumerator.Length + 1).Split('\\')[0].ToUpperInvariant();
                all.Add(new Dev { name = name, connected = Flag(set, ref d, CONNECTED), device = dev });
            }
        } finally { SetupDiDestroyDeviceInfoList(set); }
        return all;
    }
    static string Text(IntPtr set, ref INFO d, KEY k) { var b = new byte[1024]; uint t; int need; return SetupDiGetDeviceProperty(set, ref d, ref k, out t, b, b.Length, out need, 0) && t == 0x12 ? Encoding.Unicode.GetString(b, 0, Math.Max(0, need - 2)).TrimEnd('\0') : ""; }
    static string Container(IntPtr set, ref INFO d) { var k = CONTAINER; var b = new byte[16]; uint t; int need; return SetupDiGetDeviceProperty(set, ref d, ref k, out t, b, b.Length, out need, 0) && t == 0x0D ? new Guid(b).ToString() : null; }
    static bool Flag(IntPtr set, ref INFO d, KEY k) { var b = new byte[4]; uint t; int need; return SetupDiGetDeviceProperty(set, ref d, ref k, out t, b, b.Length, out need, 0) && t == 0x11 && b[0] != 0; }
}

/// Native Wifi (wlanapi.dll). Structures are read by position, which is how Windows lays them out (x64).
static class QW {
    public delegate void Notify(IntPtr data, IntPtr ctx);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct CONNECT { public int mode; [MarshalAs(UnmanagedType.LPWStr)] public string profile; public IntPtr ssid, bssids; public int bssType; public uint flags; }
    [DllImport("wlanapi")] public static extern uint WlanOpenHandle(uint version, IntPtr r, out uint negotiated, out IntPtr h);
    [DllImport("wlanapi")] public static extern uint WlanCloseHandle(IntPtr h, IntPtr r);
    [DllImport("wlanapi")] public static extern void WlanFreeMemory(IntPtr p);
    [DllImport("wlanapi")] public static extern uint WlanEnumInterfaces(IntPtr h, IntPtr r, out IntPtr list);
    [DllImport("wlanapi")] public static extern uint WlanQueryInterface(IntPtr h, ref Guid g, int op, IntPtr r, out int size, out IntPtr data, out IntPtr type);
    [DllImport("wlanapi")] public static extern uint WlanGetAvailableNetworkList(IntPtr h, ref Guid g, uint flags, IntPtr r, out IntPtr list);
    [DllImport("wlanapi")] public static extern uint WlanGetProfileList(IntPtr h, ref Guid g, IntPtr r, out IntPtr list);
    [DllImport("wlanapi")] public static extern uint WlanScan(IntPtr h, ref Guid g, IntPtr ssid, IntPtr ie, IntPtr r);
    [DllImport("wlanapi")] public static extern uint WlanConnect(IntPtr h, ref Guid g, ref CONNECT p, IntPtr r);
    [DllImport("wlanapi")] public static extern uint WlanDisconnect(IntPtr h, ref Guid g, IntPtr r);
    [DllImport("wlanapi", CharSet = CharSet.Unicode)] public static extern uint WlanSetProfile(IntPtr h, ref Guid g, uint flags, string xml, string security, bool overwrite, IntPtr r, out uint reason);
    [DllImport("wlanapi", CharSet = CharSet.Unicode)] public static extern uint WlanDeleteProfile(IntPtr h, ref Guid g, string name, IntPtr r);
    [DllImport("wlanapi")] public static extern uint WlanRegisterNotification(IntPtr h, uint source, bool ignoreDuplicate, Notify fn, IntPtr ctx, IntPtr r, out uint prev);
    [DllImport("wlanapi", CharSet = CharSet.Unicode)] public static extern uint WlanReasonCodeToString(uint code, uint size, StringBuilder s, IntPtr r);
}

/// Windows' radio manager, which owns airplane mode. Not in the public docs; this is the interface Windows' own airplane
/// switch uses, and what airplane-mode tools call.
static class QR {
    [ComImport, Guid("581333F6-28DB-41BE-BC7A-FF201F12F3F6")] public class RadioManagementAPI { }
    [ComImport, Guid("DB3AFBFB-08E6-46C6-AA70-BF9A34C30AB7"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IRadioManager {
        [PreserveSig] int IsRMSupported(out uint supported);
        [PreserveSig] int GetUIRadioInstances([MarshalAs(UnmanagedType.IUnknown)] out object list);
        [PreserveSig] int GetSystemRadioState(out int radiosOn, out int b, out int reason);
        [PreserveSig] int SetSystemRadioState(int radiosOn);
        [PreserveSig] int Refresh();
        [PreserveSig] int OnHardwareSliderChange(int a, int b);
    }
}
