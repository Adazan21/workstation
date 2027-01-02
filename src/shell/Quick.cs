// Quick settings with no Explorer. Explorer owns the volume, network, Bluetooth and battery icons and the Quick Settings panel;
// without it they are gone, so this part gives Workstation's screen everything such a panel needs, and keeps the volume keys
// working. It reads Windows' own settings and changes them only when asked. In test mode (--test) it never changes anything:
// every change answers with what it would do ({dry: true, would: ...}).
//
// Requests (pipe, {do: ...}):
//   quick.state {fresh?}                     everything below in one answer: {test, sound, wifi, net, radios, bluetooth, battery,
//                                            power, brightness, nightLight}. Brightness is the last reading (taken in the background,
//                                            at most 30 s old, else a "brightness" event follows); fresh: read everything now.
//   sound.set {volume?, mute?, device?, mic?, micVolume?}
//                                            volume and micVolume 0-100; mute and mic (the microphone's mute) true/false; device:
//                                            an output id from sound.outputs, which becomes the one that plays sound.
//                                            -> {done: [what changed]}, plus already: true when that device already played
//                                            everything (nothing to switch; Windows can refuse to switch to a device it already uses)
//   wifi.list {scan?}                        networks in range -> {present, on, scanned, why, networks: [{ssid, signal 0-100,
//                                            secured, security: open|owe|personal|enterprise|wep, connected, known, profile,
//                                            canJoin}]}. scan: look again now (a "scanned" event follows); never in test mode.
//   wifi.connect {profile} | {ssid, password?}
//                                            -> {started: true, profile, isNew?} then "quick.changed" wifi events "connected" or
//                                            "failed" (with reason, wrongPassword); or {needs: "password", ssid}; or
//                                            {needs: "settings", open: "ms-settings:network-wifi", why} for work/school and WEP.
//   wifi.disconnect                          -> {done: true} or {already: true}
//   radio.set {kind: wifi|bluetooth|mobile|airplane, on: true/false}
//                                            -> {started: true}; a "radios" event follows (an error comes as radios.error)
//   bluetooth.list                           reads paired devices again now -> the bluetooth section
//   power.mode {mode: efficiency|balanced|performance}
//                                            -> {done: true}; refused (error) when the power plan isn't Balanced
//   brightness.set {screen, value 0-100}     screen: an id from brightness.screens -> {started: true}; a "brightness" event follows
//   quick.nightlight.parse {hex}, wifi.profile.xml {ssid, auth, cipher, password?}   pure helpers for checks
//   quick.open {page}                        opens Windows' own Settings page: sound, wifi, bluetooth, battery, power, display,
//                                            nightlight, location, airplane, network, radios -> {opened: "ms-settings:...", page, pid},
//                                            with pending: true while it is still opening (Launcher.cs; then apps.launched says how it
//                                            went). With no Explorer, Windows can't show Settings, so sound opens its older Sound
//                                            window instead (opened: "mmsys.cpl"); the dry answer in test mode names it (classic).
//                                            Display, night light, location, radios, Wi-Fi, network, airplane, Bluetooth, battery and power
//                                            open Workstation's own Windows settings page ({handled: "winsettings", ownPage}: an apps.handled
//                                            event tells the screen; dry: own, ownPage; winset.js, winset-net.js). A page with none says so at once.
//
// Sections (the same in quick.state and in events):
//   sound      {output: {id, name, volume, muted} | null, input: (the same, the microphone) | null,
//               outputs: [{id, name, default}], inputs: [{id, name, default}]}
//   wifi       {present, on, switchOff, state: connected|disconnected|connecting|..., ssid, profile, signal, secured,
//               why: null|no-adapter|no-service|location (Windows needs location permission to name networks)}
//   net        {kind: wired|wifi|none, internet: true|false|null}
//   radios     {airplane: true|false|null, wifi, bluetooth, mobile: on|off|disabled|none|unknown, access}
//   bluetooth  {present, on, devices: [{name, connected, kind: classic|le|both}] | null, why, open: "ms-settings:bluetooth"}
//   battery    {present, percent, plugged, charging, minutesLeft, saver, open}
//   power      {plan, planId, canChange, mode: efficiency|balanced|performance|other, modeId, effective, open}
//   brightness {screens: [{id, name, kind: builtin|external, supported, value 0-100 | null}], open}
//   nightLight NightLight.cs's section (on, strength, schedule...: the shell applies night light itself, as Windows needs Explorer for it)
//
// Events:
//   quick.changed {what: <section name>, <section name>: <the section, new>, ...extra}
//     extra for what=wifi: event: connecting|connected|failed|disconnected|scanned|scan-failed|adapter-added|adapter-removed,
//       and for failed: profile, reason (Windows' words), wrongPassword, forgot (a profile we had just made was removed again).
//     extra for what=sound: key: up|down|mute|mic when a volume key was pressed (the screen shows its volume popup).
//     extra for what=radios: error, when a radio.set did not work.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.NetworkInformation;
using System.Threading.Tasks;

class Quick : IShellPart {
    public string Name { get { return "quick"; } }
    ShellContext ctx; QuickSound sound; QuickWifi wifi; QuickRadios radios;
    readonly Dictionary<string, string> last = new Dictionary<string, string>(); /* each section as last told, to tell only changes */
    readonly HashSet<string> queued = new HashSet<string>();
    readonly object gate = new object(); Dictionary<string, object> screens; DateTime screensAt; Task screensRead;
    System.Windows.Forms.Timer poll; int ticks; bool stopped; Task firstRead = Task.FromResult(0);
    NetworkAddressChangedEventHandler netChanged; NetworkAvailabilityChangedEventHandler netAvail;

    static readonly Dictionary<string, string> Pages = new Dictionary<string, string> {
        { "sound", "ms-settings:sound" }, { "wifi", "ms-settings:network-wifi" }, { "bluetooth", "ms-settings:bluetooth" }, { "battery", "ms-settings:batterysaver" },
        { "power", "ms-settings:powersleep" }, { "display", "ms-settings:display" }, { "nightlight", "ms-settings:nightlight" }, { "location", "ms-settings:privacy-location" },
        { "airplane", "ms-settings:network-airplanemode" }, { "network", "ms-settings:network-status" }, { "radios", "ms-settings:privacy-radios" },
    };

    public void Start(ShellContext c) {
        ctx = c;
        try { sound = new QuickSound(Soon, Level); } catch (Exception x) { Core.Log("quick: no sound control: " + x.Message); }
        try { wifi = new QuickWifi((what, extra) => ctx.Post(() => { var ev = Ev(extra); Tell("wifi", WifiState(), ev == "signal" || ev == "radio" ? null : extra); Tell("net", Net()); if (ev == "radio") Soon("radios"); })); }
        catch (Exception x) { Core.Log("quick: no Wi-Fi control: " + x.Message); }
        radios = new QuickRadios(Soon);
        firstRead = Task.WhenAll(radios.Refresh(), radios.RefreshBluetooth(), ReadScreens());
        netChanged = (s, e) => Soon("net"); netAvail = (s, e) => Soon("net");
        NetworkChange.NetworkAddressChanged += netChanged; NetworkChange.NetworkAvailabilityChanged += netAvail;
        ctx.ShellHook.Add(Key);
        poll = new System.Windows.Forms.Timer { Interval = 4000 }; poll.Tick += (s, e) => Poll(); poll.Start();
    }
    public void Stop() {
        stopped = true; if (poll != null) poll.Stop();
        NetworkChange.NetworkAddressChanged -= netChanged; NetworkChange.NetworkAvailabilityChanged -= netAvail;
        if (sound != null) sound.Stop(); if (wifi != null) wifi.Stop();
    }
    static string Ev(object extra) { if (extra == null) return null; var p = extra.GetType().GetProperty("event"); return p == null ? null : p.GetValue(extra, null) as string; }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "quick.state": answer = StateAnswer(Q.B(q, "fresh")); return true;
            case "sound.set": answer = SoundSet(q); return true;
            case "wifi.list": answer = wifi == null ? (object)new { present = false, on = false, networks = new object[0], scanned = false, why = "no-service" } : wifi.List(Q.B(q, "scan") && !ctx.Test); return true;
            case "wifi.connect": answer = Wifi().Connect(q, ctx.Test); return true;
            case "wifi.disconnect": answer = Wifi().Disconnect(ctx.Test); return true;
            case "radio.set": answer = RadioSet(q); return true;
            case "bluetooth.list": answer = Task.WhenAny(radios.RefreshBluetooth(), Task.Delay(8000)).ContinueWith(_ => ctx.Desk(() => radios.Bluetooth())).Unwrap(); return true; /* read off the desktop's thread, answered from it */
            case "power.mode": answer = QuickPower.SetMode(Q.S(q, "mode"), ctx.Test); if (!ctx.Test) Tell("power", QuickPower.Power()); return true;
            case "brightness.set": answer = BrightnessSet(q); return true;
            case "quick.open": answer = Open(Q.S(q, "page")); return true;
            /* Pure helpers for checks: they only work something out, never touch the PC. */
            case "quick.nightlight.parse": { long t; var b = Hex(Q.S(q, "hex")); answer = new { on = QuickPower.ReadNight(b, out t), stamp = t }; return true; }
            case "wifi.profile.xml": answer = new { xml = QuickWifi.ProfileXml(Q.S(q, "ssid"), Q.S(q, "auth"), Q.S(q, "cipher"), q.ContainsKey("password") ? Q.S(q, "password") : null), keyOk = QuickWifi.GoodKey(Q.S(q, "password")) }; return true;
        }
        return false;
    }
    static byte[] Hex(string h) { h = new string(h.Where(Uri.IsHexDigit).ToArray()); var b = new byte[h.Length / 2]; for (int i = 0; i < b.Length; i++) b[i] = Convert.ToByte(h.Substring(i * 2, 2), 16); return b; }
    QuickWifi Wifi() { if (wifi == null) throw new InvalidOperationException("This PC has no Wi-Fi (the Wi-Fi service isn't running)."); return wifi; }

    /// quick.state. Only the very first answer waits (radios, Bluetooth and screens are read once at start), and fresh waits for
    /// new readings: both wait off the desktop's thread, then answer from it.
    object StateAnswer(bool fresh) {
        if (firstRead.IsCompleted && !fresh) return State();
        return Task.Run(() => {
            firstRead.Wait(6000);
            if (fresh) { var r = ReadScreens(); var a = radios.Refresh(); var b = radios.RefreshBluetooth(); r.Wait(8000); a.Wait(5000); b.Wait(3000); }
        }).ContinueWith(_ => ctx.Desk(State)).Unwrap();
    }
    object State() {
        Dictionary<string, object> s; DateTime at; lock (gate) { s = screens; at = screensAt; }
        if ((DateTime.UtcNow - at).TotalSeconds > 30) ReadScreens(); /* the answer has the last reading; a "brightness" event follows if it changed */
        var all = new Dictionary<string, object> {
            { "test", ctx.Test }, { "sound", Sound() }, { "wifi", WifiState() }, { "net", Net() }, { "radios", radios.State() }, { "bluetooth", radios.Bluetooth() },
            { "battery", QuickPower.Battery() }, { "power", QuickPower.Power() }, { "brightness", s }, { "nightLight", NightLight.Section() }, { "keyboard", Keyboards.Section() } /* Keyboards.cs: the layout in use, for the key */,
        };
        lock (last) { foreach (var k in all) if (k.Key != "test" && k.Value != null) last[k.Key] = Core.Json.Serialize(k.Value); /* what the screen now has: a change after this is told */ if (all["sound"] != null) soundNow = all["sound"]; }
        return all;
    }
    object Sound() { return sound == null ? null : sound.State(); }
    /// The sound section as last told or answered, so a volume or mute change only changes its level and mute (Level).
    object soundNow;
    /// A volume or mute change, as Windows told it (on its own thread): told at once, with only the level and mute changed in the last
    /// section. Reading the whole section again (the devices, their names, both lists) cost about 10 ms after Windows' own listener heard it.
    void Level(bool output, bool muted, int volume) {
        if (stopped) return;
        lock (last) {
            var s = soundNow as Dictionary<string, object>; var k = output ? "output" : "input"; var d = s == null ? null : s[k] as Dictionary<string, object>;
            if (d == null) { Soon("sound"); return; } /* nothing read yet, or no such device a moment ago: the whole section */
            if (Equals(d["volume"], volume) && Equals(d["muted"], muted)) return;
            var nd = new Dictionary<string, object>(d); nd["volume"] = volume; nd["muted"] = muted;
            var ns = new Dictionary<string, object>(s); ns[k] = nd; Tell("sound", ns);
        }
    }
    Dictionary<string, object> WifiState() { return wifi == null ? new Dictionary<string, object> { { "present", false }, { "on", false }, { "state", "none" }, { "why", "no-service" } } : wifi.State(); }
    object Net() { var w = WifiState(); return QuickWifi.Net_((string)w["state"] == "connected"); }

    /// Something changed somewhere (often from Windows' own threads, often many times in a row): look once, on the desktop's thread.
    void Soon(string what) {
        lock (queued) if (!queued.Add(what)) return;
        ctx.Post(() => { lock (queued) queued.Remove(what); try { Refresh(what); } catch (Exception x) { Core.Log("quick " + what + ": " + x.Message); } });
    }
    void Refresh(string what) {
        switch (what) {
            case "sound": if (sound != null) { if (sound.Changed()) sound.Bind(); Tell("sound", sound.State()); } break;
            case "sound-devices": if (sound != null) { sound.Bind(); Tell("sound", sound.State()); } break;
            case "net": Tell("net", Net()); Tell("wifi", WifiState()); break;
            case "radios": radios.Refresh(); break;
            case "radios-read": Tell("radios", radios.State()); Tell("bluetooth", radios.Bluetooth()); Tell("wifi", WifiState()); break;
            case "bluetooth-read": Tell("bluetooth", radios.Bluetooth()); break;
            case "screens-read": Dictionary<string, object> s; lock (gate) s = screens; Tell("brightness", s); break;
        }
    }
    /// Cheap things Windows sends no message for that we listen to: looked at every 4 seconds, told only when they change.
    void Poll() {
        try {
            Tell("battery", QuickPower.Battery()); Tell("power", QuickPower.Power()); Tell("nightLight", NightLight.Section()); Tell("net", Net());
            if (++ticks % 2 == 0) radios.RefreshBluetooth(); /* connected headphones and mice, every 8 seconds (a quick look at a list) */
        } catch (Exception x) { Core.Log("quick poll: " + x.Message); }
    }

    /// Sends "quick.changed" when a section is different from last time (or always, with extra news like a failed join).
    /// always: tell it even if it looks the same (a change asked for on the pipe: the screen waits to hear it went through).
    /// Called on the desktop's thread, and for volume and mute (Level) on Windows' audio thread: one at a time, in order.
    void Tell(string what, object section, object extra = null, bool always = false) {
        if (section == null || stopped) return;
        lock (last) {
            var json = Core.Json.Serialize(section); string before; bool had = last.TryGetValue(what, out before); last[what] = json; if (what == "sound") soundNow = section;
            if (extra == null && !always && (!had || before == json)) return; /* the first reading is not a change */
            var d = new Dictionary<string, object> { { "what", what }, { what, section } };
            if (extra != null) foreach (var p in extra.GetType().GetProperties()) d[p.Name] = p.GetValue(extra, null);
            ctx.Say("quick.changed", d);
        }
    }

    /// Reads the screens' brightness on a background thread (or joins a reading already under way).
    Task ReadScreens() {
        lock (gate) {
            if (screensRead != null && !screensRead.IsCompleted) return screensRead;
            return screensRead = Task.Run(() => {
                Dictionary<string, object> s = null; try { s = QuickScreens.Read(); } catch (Exception x) { Core.Log("quick screens: " + x.Message); }
                lock (gate) { if (s != null) screens = s; screensAt = DateTime.UtcNow; }
                Soon("screens-read");
            });
        }
    }

    object SoundSet(Dictionary<string, object> q) {
        if (sound == null) throw new InvalidOperationException("Windows' sound system isn't answering.");
        var would = new Dictionary<string, object>();
        if (q.ContainsKey("device")) { var id = Q.S(q, "device"); if (!sound.IsOutput(id)) throw new InvalidOperationException("There is no such output device."); would["device"] = id; }
        if (q.ContainsKey("volume")) would["volume"] = Percent(q, "volume");
        if (q.ContainsKey("mute")) would["mute"] = Bool(q, "mute");
        if (q.ContainsKey("mic")) { if (sound.InId == null) throw new InvalidOperationException("There is no microphone."); would["mic"] = Bool(q, "mic"); }
        if (q.ContainsKey("micVolume")) { if (sound.InId == null) throw new InvalidOperationException("There is no microphone."); would["micVolume"] = Percent(q, "micVolume"); }
        if (would.Count == 0) throw new InvalidOperationException("Say what to change: volume, mute, device, mic or micVolume.");
        if (sound.OutId == null && (would.ContainsKey("volume") || would.ContainsKey("mute")) && !would.ContainsKey("device")) throw new InvalidOperationException("There are no speakers or headphones.");
        if (ctx.Test) return new { dry = true, would };
        bool already = false;
        if (would.ContainsKey("device")) { already = !sound.SetDefault((string)would["device"]); sound.Bind(); } /* the volume below then goes to the new device */
        if (would.ContainsKey("volume")) sound.SetVolume((int)would["volume"]);
        if (would.ContainsKey("mute")) sound.SetMute((bool)would["mute"]);
        if (would.ContainsKey("mic")) sound.SetMic((bool)would["mic"]);
        if (would.ContainsKey("micVolume")) sound.SetMicVolume((int)would["micVolume"]);
        Tell("sound", sound.State(), null, true);
        return already ? (object)new { done = would.Keys.ToList(), already = true } : new { done = would.Keys.ToList() }; /* already: that device was the default for everything: nothing to switch */
    }
    static int Percent(Dictionary<string, object> q, string k) {
        var o = q[k]; if (!(o is int || o is long || o is decimal || o is double)) throw new InvalidOperationException(k + " is a number from 0 to 100.");
        var v = Convert.ToDouble(o);
        if (double.IsNaN(v) || v < 0 || v > 100) throw new InvalidOperationException(k + " is a number from 0 to 100."); return (int)Math.Round(v);
    }
    static bool Bool(Dictionary<string, object> q, string k) { if (!(q[k] is bool)) throw new InvalidOperationException(k + " is true or false."); return (bool)q[k]; }

    object RadioSet(Dictionary<string, object> q) {
        if (!q.ContainsKey("on")) throw new InvalidOperationException("Say on: true or false.");
        var on = Bool(q, "on"); var kind = Q.S(q, "kind");
        var dry = radios.Set(kind, on, true); /* checks the radio exists, changes nothing */
        if (ctx.Test) return dry;
        Task.Run(() => { try { radios.Set(kind, on, false); } catch (Exception x) { ctx.Post(() => Tell("radios", radios.State() ?? new Dictionary<string, object>(), new { error = x.Message })); } });
        return new { started = true };
    }

    object BrightnessSet(Dictionary<string, object> q) {
        var id = Q.S(q, "screen"); if (!q.ContainsKey("value")) throw new InvalidOperationException("Say value: 0 to 100."); var value = Percent(q, "value");
        Dictionary<string, object> s; lock (gate) s = screens;
        var screen = s == null ? null : ((List<Dictionary<string, object>>)s["screens"]).FirstOrDefault(x => (string)x["id"] == id);
        if (screen == null) throw new InvalidOperationException("There is no such screen.");
        if (!(bool)screen["supported"]) throw new InvalidOperationException("This monitor doesn't let the PC change its brightness (not supported); use its own buttons.");
        if (ctx.Test) return new { dry = true, would = "brightness " + value, screen = id };
        Task.Run(() => { try { QuickScreens.Set(id, value, false); } catch (Exception x) { Core.Log("quick brightness: " + x.Message); } lock (gate) screensAt = DateTime.MinValue; ReadScreens(); });
        return new { started = true };
    }

    /// Windows' own older pages that are plain windows, used instead of Settings when Explorer isn't running: without it Windows
    /// can't show Settings at all (Launcher.cs). Only pages with a real equivalent are here; the others open ours (Activate.cs) or say at once that there is none.
    static readonly Dictionary<string, string> Classic = new Dictionary<string, string> { { "sound", "mmsys.cpl" } };

    object Open(string page) {
        string uri; if (!Pages.TryGetValue(page, out uri)) throw new InvalidOperationException("page is one of: " + string.Join(", ", Pages.Keys) + ".");
        string cpl; var classic = Classic.TryGetValue(page, out cpl) && !Core.ExplorerIsDesktop();
        var own = OwnLinks.For(uri); /* Workstation's own page where there is one (Activate.cs) */
        if (ctx.Test) return new { dry = true, would = "open " + uri, classic = Classic.TryGetValue(page, out cpl) ? cpl : null, own = own == null ? null : own.handled, ownPage = own == null ? null : own.page };
        own = classic ? null : Launcher.OwnFor(uri);
        if (own != null && own.handled == "quick") throw new InvalidOperationException("Windows' Settings can't open without Explorer, and Workstation has no page of its own for this yet: what can be changed is here in quick settings."); /* said at once: never 45 seconds of waiting for nothing */
        if (own != null) { Launcher.Own(new LaunchJob { app = uri, from = "quick" }, own); return new { opened = uri, page, pid = 0, handled = own.handled, ownPage = own.page }; }
        /* On a thread of its own (Launcher.cs): with no Explorer, Windows keeps a Settings link waiting for 45 seconds */
        var opening = classic ? cpl : uri;
        var started = classic
            ? Launcher.Run(new LaunchJob { app = opening, from = "quick" }, Launcher.ShellStep("classic", Path.Combine(Environment.SystemDirectory, "rundll32.exe"), "shell32.dll,Control_RunDLL " + cpl))
            : Launcher.Open(uri, "quick");
        return started.ContinueWith(t => {
            var j = t.Result; bool known, ok; int pid; string how, why; j.Snap(out known, out ok, out pid, out how, out why);
            if (known && !ok) throw new InvalidOperationException("Settings could not open: " + why);
            return known ? (object)new { opened = opening, page, pid } : new { opened = opening, page, pid, pending = true };
        });
    }

    /// The volume keys. Without Explorer nobody answers them, so we do: up and down by 2 like Windows, mute, and the
    /// microphone key. If something else answered first (the volume moved by itself), we leave it, so a key never counts twice.
    void Key(IntPtr w, IntPtr l) {
        if (w.ToInt64() != 12 /* HSHELL_APPCOMMAND */ || ctx.Test || sound == null) return;
        int cmd = (int)((l.ToInt64() >> 16) & 0x0FFF); string key = cmd == 8 ? "mute" : cmd == 9 ? "down" : cmd == 10 ? "up" : cmd == 24 ? "mic" : null; if (key == null) return;
        var level = sound.Level(); var muted = sound.Muted();
        var t = new System.Windows.Forms.Timer { Interval = 150 };
        t.Tick += (s, e) => {
            t.Stop(); t.Dispose();
            try {
                if (key != "mic" && (sound.Level() != level || sound.Muted() != muted)) { Tell("sound", sound.State(), new { key }); return; }
                if (key == "mic") { var st = (Dictionary<string, object>)((Dictionary<string, object>)sound.State())["input"]; if (st != null) sound.SetMic(!(bool)st["muted"]); }
                else if (key == "mute") sound.SetMute(!(muted ?? false));
                else if (level.HasValue) { sound.SetVolume(Math.Max(0, Math.Min(100, level.Value + (key == "up" ? 2 : -2)))); if (key == "up" && muted == true) sound.SetMute(false); }
                Tell("sound", sound.State(), new { key });
            } catch (Exception x) { Core.Log("quick volume key: " + x.Message); }
        };
        t.Start();
    }
}
