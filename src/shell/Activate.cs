// Links and apps that Windows can only show with Explorer, opened as Workstation's own instead (the whole-desktop edition), so that
// nothing the shell starts waits on Windows' app activation for an answer that never comes.
//
// Why: without Explorer, Windows starts a Store app of the older kind (Settings, the Store, Alarms, the screen clip tool...) but nothing
// shows it: their windows are framed and shown by the part of Windows that lives inside Explorer. Windows' call then waits until it gives
// up (0x80040905 after about 45 seconds; tests/sandbox/activate-run.ps1 shows every way of asking), while the app's process stays on,
// hidden. Links to these apps (ms-settings:display, ms-windows-store:, ms-screenclip:...) go the same way. So they never go to Windows:
//
//   OwnLinks.For(what)   what: a link (ms-settings:display), an app id or shell:AppsFolder\<id>. Answers Workstation's own stand-in
//                        {handled, page, name} or null (Windows opens it: plain programs, and Store apps that are ordinary windows).
//   handled:  "winsettings" (page: display, look, apps, startup, defaults, update, storage, time, input, account, privacy, security,
//             backup, getapps: winset.js; network, wifi, bluetooth, power: winset-net.js), "quick" (quick settings: mobile hotspot...), "notifications" (the clock
//             key's list, Win+N), "snip", "calc", "clock", "store", "security", "backup", "photos", "music", "video", "stickies",
//             "recorder", "camera" (OwnApps.cs), or "sound" (Windows' older Sound window, mmsys.cpl: a plain window that works).
//   event apps.handled {app, from, handled, page}   the screen opens it (launcher.js), once per start; Launcher.Open and the Run box say it.
using System;
using System.Collections.Generic;

class OwnLink {
    public string handled, page, name;
    public OwnLink(string handled, string page, string name) { this.handled = handled; this.page = page; this.name = name; }
    public Dictionary<string, object> Event(string app, string from) { var d = new Dictionary<string, object> { { "app", app }, { "from", from }, { "handled", handled }, { "page", page }, { "name", name } }; if (handled == "files") d["path"] = page; return d; } /* files: page is the folder Files opens */
}

static class OwnLinks {
    /// ms-settings: pages (the part after the colon, before any ?, lower case), longest first wins: page -> [handled, page, name].
    static readonly string[][] SETTINGS = {
        new[] { "display", "winsettings", "display", "Display" }, new[] { "nightlight", "winsettings", "display", "Display" }, new[] { "screenrotation", "winsettings", "display", "Display" },
        new[] { "personalization", "winsettings", "look", "Personalisation" }, new[] { "colors", "winsettings", "look", "Personalisation" }, new[] { "lockscreen", "winsettings", "look", "Personalisation" },
        new[] { "themes", "winsettings", "look", "Personalisation" }, new[] { "taskbar", "winsettings", "look", "Personalisation" }, new[] { "fonts", "winsettings", "look", "Personalisation" },
        new[] { "appsfeatures", "winsettings", "apps", "Apps" }, new[] { "installed-apps", "winsettings", "apps", "Apps" }, new[] { "optionalfeatures", "winsettings", "apps", "Apps" },
        new[] { "appsforwebsites", "winsettings", "apps", "Apps" }, new[] { "apps-advanced", "winsettings", "apps", "Apps" }, new[] { "startupapps", "winsettings", "startup", "Startup apps" },
        new[] { "defaultapps", "winsettings", "defaults", "Default apps" }, new[] { "defaultbrowsersettings", "winsettings", "defaults", "Default apps" },
        new[] { "windowsupdate", "winsettings", "update", "Windows Update" }, new[] { "delivery-optimization", "winsettings", "update", "Windows Update" },
        new[] { "storagesense", "winsettings", "storage", "Storage" }, new[] { "storagepolicies", "winsettings", "storage", "Storage" }, new[] { "savelocations", "winsettings", "storage", "Storage" },
        new[] { "disksandvolumes", "winsettings", "storage", "Storage" }, new[] { "storage", "winsettings", "storage", "Storage" },
        new[] { "dateandtime", "winsettings", "time", "Time and language" }, new[] { "regionformatting", "winsettings", "time", "Time and language" }, new[] { "regionlanguage", "winsettings", "time", "Time and language" },
        new[] { "region", "winsettings", "time", "Time and language" }, new[] { "keyboard", "winsettings", "time", "Time and language" }, new[] { "typing", "winsettings", "input", "Mouse and keyboard" },
        new[] { "mousetouchpad", "winsettings", "input", "Mouse and keyboard" }, new[] { "devices-touchpad", "winsettings", "input", "Mouse and keyboard" }, new[] { "easeofaccess-mouse", "winsettings", "input", "Mouse and keyboard" },
        new[] { "yourinfo", "winsettings", "account", "Accounts" }, new[] { "accounts", "winsettings", "account", "Accounts" }, new[] { "signinoptions", "winsettings", "account", "Accounts" },
        new[] { "emailandaccounts", "winsettings", "account", "Accounts" }, new[] { "otherusers", "winsettings", "account", "Accounts" }, new[] { "family-group", "winsettings", "account", "Accounts" },
        new[] { "sync", "winsettings", "account", "Accounts" }, new[] { "workplace", "winsettings", "account", "Accounts" },
        new[] { "privacy", "winsettings", "privacy", "Privacy" }, new[] { "location", "winsettings", "privacy", "Privacy" },
        new[] { "windowsdefender", "winsettings", "security", "Windows Security" }, new[] { "backup", "winsettings", "backup", "Windows Backup" },
        /* Network & internet, Wi-Fi, Bluetooth & devices, Power & battery (winset-net.js); what has no page of ours yet goes to quick settings */
        new[] { "network", "winsettings", "network", "Network & internet" }, new[] { "network-wifi", "winsettings", "wifi", "Wi-Fi" }, new[] { "wifi", "winsettings", "wifi", "Wi-Fi" },
        new[] { "network-mobilehotspot", "quick", null, "Quick settings" }, new[] { "airplanemode", "winsettings", "network", "Network & internet" },
        new[] { "bluetooth", "winsettings", "bluetooth", "Bluetooth & devices" }, new[] { "connecteddevices", "winsettings", "bluetooth", "Bluetooth & devices" }, new[] { "devices", "winsettings", "bluetooth", "Bluetooth & devices" },
        new[] { "batterysaver", "winsettings", "power", "Power & battery" }, new[] { "powersleep", "winsettings", "power", "Power & battery" }, new[] { "mobile-hotspot", "quick", null, "Quick settings" },
        new[] { "proximity", "quick", null, "Quick settings" },
        /* Windows' older Sound window: a plain window that opens with no Explorer */
        new[] { "sound", "sound", null, "Sound" }, new[] { "apps-volume", "sound", null, "Sound" },
        new[] { "notifications", "notifications", null, "Notifications" }, new[] { "quiethours", "notifications", null, "Notifications" }, new[] { "quietmomentshome", "notifications", null, "Notifications" },
    };
    /// Other links to Windows' own apps that can't show without Explorer: scheme -> [handled, page, name].
    static readonly Dictionary<string, string[]> SCHEMES = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase) {
        { "ms-windows-store", new[] { "store", null, "Get apps" } }, { "ms-screenclip", new[] { "snip", null, "Screen snip" } }, { "ms-screensketch", new[] { "snip", null, "Screen snip" } },
        { "ms-clock", new[] { "clock", null, "Clock" } }, { "calculator", new[] { "calc", null, "Calculator" } }, { "ms-calculator", new[] { "calc", null, "Calculator" } },
        { "windowsdefender", new[] { "security", null, "Windows Security" } }, { "ms-actioncenter", new[] { "notifications", null, "Notifications" } },
        { "ms-availablenetworks", new[] { "quick", null, "Quick settings" } }, { "ms-settings-connectabledevices", new[] { "winsettings", "bluetooth", "Bluetooth & devices" } },
        { "ms-settings-airplanemode", new[] { "winsettings", "network", "Network & internet" } }, { "ms-settings-bluetooth", new[] { "winsettings", "bluetooth", "Bluetooth & devices" } }, { "ms-settings-wifi", new[] { "winsettings", "wifi", "Wi-Fi" } },
        { "ms-photos", new[] { "photos", null, "Photos" } }, { "mswindowsmusic", new[] { "music", null, "Music" } }, { "mswindowsvideo", new[] { "video", null, "Videos" } },
        { "ms-stickynotes", new[] { "stickies", null, "Sticky notes" } }, { "ms-callrecording", new[] { "recorder", null, "Sound recorder" } }, { "microsoft.windows.camera", new[] { "camera", null, "Camera" } },
    };

    /// Workstation's own stand-in for this link or app, or null when Windows opens it itself.
    public static OwnLink For(string what) {
        if (string.IsNullOrWhiteSpace(what)) return null;
        var w = what.Trim();
        if (w.StartsWith("shell:AppsFolder\\", StringComparison.OrdinalIgnoreCase)) w = w.Substring(17);
        if (w.StartsWith("windows.immersivecontrolpanel_cw5n1h2txyewy!", StringComparison.OrdinalIgnoreCase)) return new OwnLink("winsettings", "display", "Windows settings"); /* Windows' Settings app itself */
        var place = Place(w); if (place != null) return place; /* Control Panel, Windows Tools: Explorer's own windows */
        var colon = w.IndexOf(':'); if (colon < 2) return null;
        var scheme = w.Substring(0, colon); var rest = w.Substring(colon + 1);
        if (scheme.Equals("ms-settings", StringComparison.OrdinalIgnoreCase)) return Settings(rest);
        string[] s; return SCHEMES.TryGetValue(scheme, out s) ? new OwnLink(s[0], s[1], s[2]) : null;
    }

    /// Control Panel and Windows Tools are windows of Explorer itself (control.exe and the shortcuts only ask Explorer to show them): with no
    /// Explorer, Windows starts explorer.exe for them, which shows an Explorer window until it is caught and closed (the Sandbox proof run).
    /// Ours open instead, and explorer.exe is never started: Control Panel opens our Windows settings; Windows Tools opens its own folder
    /// (the tools' shortcuts, Start menu\Programs\Administrative Tools) in Workstation's Files, where each opens as any app does.
    /// what: an app id, a shortcut's target (and its arguments), a ::{...} place or shell: name, or what is typed in Run. Else null.
    public static OwnLink Place(string what) {
        if (string.IsNullOrWhiteSpace(what)) return null; var l = what.Trim().Trim('"').ToLowerInvariant();
        var file = l; try { var sp = l.IndexOf(".exe"); if (sp > 0) file = System.IO.Path.GetFileName(l.Substring(0, sp + 4)); } catch { }
        var args = l.IndexOf(".exe") > 0 ? l.Substring(l.IndexOf(".exe") + 4).Trim().Trim('"') : (l.StartsWith("control ") ? l.Substring(8).Trim() : "");
        if (l == "microsoft.windows.administrativetools" || l.Contains("d20ea4e1-3957-11d2-a40b-0c5020524153") || l == "shell:common administrative tools" || l == "shell:administrative tools"
            || (file == "control.exe" || l.StartsWith("control ")) && args == "admintools") return new OwnLink("files", TOOLS, "Windows Tools");
        foreach (var c in CONTROL) if (l.Contains(c)) return new OwnLink("winsettings", "display", "Windows settings");
        if (l == "microsoft.windows.controlpanel" || l == "control" || l == "control panel" || l == "shell:controlpanelfolder" || file == "control.exe" && (args == "" || args == "/name microsoft.controlpanel")) return new OwnLink("winsettings", "display", "Windows settings");
        return null;
    }
    static readonly string[] CONTROL = { "26ee0668-a00a-44d7-9371-beb064c98683", "21ec2020-3aea-1069-a2dd-08002b30309d", "5399e694-6ce5-4d6c-8fce-1d8870fdcba0", "ed7ba470-8e54-465e-825c-99712043e01c" };
    /// Windows Tools' own folder: the shortcuts Windows Tools shows.
    public static readonly string TOOLS = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonStartMenu), "Programs", "Administrative Tools");

    /// ms-settings:<page>[?...]: the page of ours that does the same, or our Windows settings' first page for the rest (Windows'
    /// own Settings can't show at all without Explorer, so that is never better).
    static OwnLink Settings(string rest) {
        var page = rest; var q = page.IndexOfAny(new[] { '?', '&', '#' }); if (q >= 0) page = page.Substring(0, q);
        page = page.Trim().Trim('/').ToLowerInvariant();
        string[] best = null;
        foreach (var e in SETTINGS) if ((page == e[0] || page.StartsWith(e[0] + "-") || page.StartsWith(e[0])) && (best == null || e[0].Length > best[0].Length)) best = e;
        return best != null ? new OwnLink(best[1], best[2], best[3]) : new OwnLink("winsettings", "display", "Windows settings");
    }
}

/// Which Store apps Windows can only show with Explorer: the older kind, whose window is a CoreWindow that Explorer frames (Settings,
/// the screen clip tool, Calculator, Alarms...). Read from the app's own manifest: an app whose EntryPoint isn't
/// Windows.FullTrustApplication (and isn't marked as a plain win32 app) is that kind. Measured in Windows Sandbox with no Explorer
/// (tests/sandbox/activate-run.ps1): those start a hidden process and fail after about 45 s (0x80040900 / 0x80040905); a packaged
/// plain-window app opens in about 0.4 s by its app id, its links and its file types alike.
static class StoreKind {
    static readonly Dictionary<string, bool> known = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
    /// App extensions that make an app part of Explorer's own shell: Explorer hosts and shows it (its ShellUIHost). Click to Do is one: with
    /// no Explorer its process starts and never shows a window (the Sandbox proof run: reported working, nothing on the screen).
    static readonly HashSet<string> HOSTED = new HashSet<string> { "com.microsoft.windows.extension.shelluihost", "com.microsoft.windows.extension.shellhost.component" };
    [System.Runtime.InteropServices.DllImport("kernel32", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] static extern int GetPackagesByPackageFamily(string family, ref uint count, IntPtr names, ref uint length, IntPtr buffer);
    [System.Runtime.InteropServices.DllImport("kernel32", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] static extern int GetPackagePathByFullName(string fullName, ref uint length, System.Text.StringBuilder path);

    /// True when this Store app (family!appId) can't show its window without Explorer; false for plain-window apps, desktop apps and
    /// anything whose manifest can't be read (then Windows is asked, and the launcher watches for its window as before).
    public static bool NeedsExplorer(string aumid) {
        if (string.IsNullOrEmpty(aumid)) return false; var bang = aumid.IndexOf('!'); if (bang <= 0) return false;
        lock (known) { bool v; if (known.TryGetValue(aumid, out v)) return v; }
        bool r = false;
        bool h = false; try { var dir = PackagePath(aumid.Substring(0, bang)); if (dir != null) r = FromManifest(System.IO.Path.Combine(dir, "AppxManifest.xml"), aumid.Substring(bang + 1), out h); } catch { }
        lock (known) { known[aumid] = r; if (h) hosted.Add(aumid); } return r;
    }
    static readonly HashSet<string> hosted = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    /// True when it can't show because Explorer's own host shows it (not the older kind).
    public static bool Hosted(string aumid) { if (!NeedsExplorer(aumid)) return false; lock (known) return hosted.Contains(aumid); }
    public static bool FromManifest(string file, string appId) { bool h; return FromManifest(file, appId, out h); }
    /// What the manifest says about one app: true for the older kind.
    public static bool FromManifest(string file, string appId, out bool byHost) {
        byHost = false; if (!System.IO.File.Exists(file)) return false;
        var x = new System.Xml.XmlDocument(); x.Load(file);
        foreach (System.Xml.XmlElement a in x.GetElementsByTagName("Application")) {
            if (!string.Equals(a.GetAttribute("Id"), appId, StringComparison.OrdinalIgnoreCase)) continue;
            var entry = a.GetAttribute("EntryPoint"); var behavior = a.GetAttribute("RuntimeBehavior", "http://schemas.microsoft.com/appx/manifest/uap/windows10/10");
            foreach (System.Xml.XmlElement e in a.GetElementsByTagName("*")) { if (e.LocalName != "AppExtension") continue; var n = e.GetAttribute("Name"); if (HOSTED.Contains(n.ToLowerInvariant())) { byHost = true; return true; } } /* shown by Explorer's own host (Click to Do): never without it */
            if (behavior == "win32App" || behavior == "packagedClassicApp") return false;
            if (entry == "Windows.FullTrustApplication") return false;
            return entry != "" || a.GetAttribute("StartPage") != ""; /* a CoreApplication entry point, or a web app (WWAHost): both framed by Explorer */
        }
        return false;
    }
    /// Where a package family's installed package lives, or null.
    static string PackagePath(string family) {
        uint count = 0, length = 0;
        if (GetPackagesByPackageFamily(family, ref count, IntPtr.Zero, ref length, IntPtr.Zero) != 122 /* ERROR_INSUFFICIENT_BUFFER */ || count == 0) return null;
        var names = System.Runtime.InteropServices.Marshal.AllocHGlobal((int)count * IntPtr.Size); var buf = System.Runtime.InteropServices.Marshal.AllocHGlobal((int)length * 2);
        try {
            if (GetPackagesByPackageFamily(family, ref count, names, ref length, buf) != 0) return null;
            var full = System.Runtime.InteropServices.Marshal.PtrToStringUni(System.Runtime.InteropServices.Marshal.ReadIntPtr(names));
            uint n = 1024; var p = new System.Text.StringBuilder((int)n);
            return GetPackagePathByFullName(full, ref n, p) == 0 ? p.ToString() : null;
        } finally { System.Runtime.InteropServices.Marshal.FreeHGlobal(names); System.Runtime.InteropServices.Marshal.FreeHGlobal(buf); }
    }
}
