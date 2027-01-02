// Keyboard layouts with no Explorer: which ones you have, adding and removing one, switching, and Windows + Space. Windows keeps the
// list itself (the same list Settings shows), through its documented input profile calls in input.dll (EnumEnabledLayoutOrTip,
// InstallLayoutOrTip, SetDefaultLayoutOrTip), so these work as you, with no Settings and no administrator. Switching goes through
// Windows' text services (ITfInputProcessorProfileMgr.ActivateProfile, for the whole sign-in, as Windows + Space does), with the
// older "change the language" message to the window in front as a fallback.
// Windows + Space was Explorer's: its little list of layouts is drawn by Explorer, so with no Explorer the shell shows its own (a
// piece of the desktop's glass at the bottom right; press Space again while holding Windows to move down it, Shift to move up; let go
// of Windows to switch). It only shows with more than one layout. The layout in use is told to the screen for the bar's quick
// settings key ("ENG", "DEU"...), whenever it changes.
//
// Requests:
//   keyboard.list                   -> {layouts: [{id, lang, tag, name, layout, kind: layout|ime, default, current}], current: id,
//                                      own: true|false (our Windows + Space list), many}
//   keyboard.available {q?}         -> {layouts: [{id, lang, tag, name, layout, kind, added}]} every layout Windows has, matching q
//   keyboard.add {layout} / keyboard.remove {layout} / keyboard.default {layout} / keyboard.switch {layout | next: true}  (layout: an id;
//                                   "id" itself is the pipe's own request number)
//                                   -> {done: true, ...}; test mode: {dry: true, would}. The last one can't be removed.
//   keyboard.own {own}              Windows + Space: our list (true, the default) or left to Windows (false: for checks)
//   keyboard.picker.render {out, sel?, scale?}   the list drawn into a picture (checks; never shown)
//   keyboard.picker.sim {keys: ["space", "space", "shift+space", "up"], count}  what the list would do (checks): {sel, done}
// Events: quick.changed {what: "keyboard", keyboard: section} with section {many, current: {id, tag, sub, name}}
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

class Keyboards : IShellPart {
    public string Name { get { return "keyboards"; } }
    public static Keyboards Current;
    ShellContext ctx; List<KLayout> list = new List<KLayout>(); string lastTold; bool own = true;
    KeyboardPicker picker;

    public class KLayout { public string id, lang, tag, sub, name, layout, kind, klid; public ushort langid; public bool def; public Guid clsid, profile; }
    string File_ { get { return System.IO.Path.Combine(Core.Dir, ctx.Test ? "keyboards-test" + Core.TestId + ".json" : "keyboards.json"); } }

    public void Start(ShellContext c) {
        ctx = c; Current = this;
        try { var d = Core.Json.Deserialize<Dictionary<string, object>>(System.IO.File.ReadAllText(File_)); if (d != null && d.ContainsKey("own")) own = Q.B(d, "own"); } catch { }
        Read();
        c.ShellHook.Add((w, l) => { var code = w.ToInt64() & 0x7FFF; if (code == 8 /* HSHELL_LANGUAGE */ || code == 4 /* activated */) Tell(code == 8); });
        Watch();
        if (!c.Test) { picker = new KeyboardPicker(this); KeyboardPicker.Current = picker; }
    }
    public void Stop() { stopping = true; if (picker != null) { picker.End(); KeyboardPicker.Current = null; } if (Current == this) Current = null; }
    volatile bool stopping;
    /// Windows writes your list of layouts under Control Panel\International\User Profile (Settings, PowerShell and input.dll all do):
    /// a thread waits for that key to change and reads the list again, so it is never stale, without looking every few seconds.
    void Watch() {
        new Thread(() => {
            try {
                using (var k = Registry.CurrentUser.OpenSubKey(PROFILE_KEY)) {
                    if (k == null) return;
                    while (!stopping) {
                        if (RegNotifyChangeKeyValue(k.Handle.DangerousGetHandle(), true, 1 | 4 /* names | values */, IntPtr.Zero, false) != 0) return;
                        if (stopping) return; Thread.Sleep(150); /* a change comes as several writes: read once they are done */
                        ctx.Post(() => Tell(true));
                    }
                }
            } catch (Exception x) { Core.Log("keyboards watch: " + x.Message); }
        }) { IsBackground = true, Name = "keyboards watch" }.Start();
    }
    const string PROFILE_KEY = @"Control Panel\International\User Profile";
    [DllImport("advapi32")] static extern int RegNotifyChangeKeyValue(IntPtr key, bool subtree, uint filter, IntPtr ev, bool async);

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "keyboard.list": Read(); answer = List(); return true;
            case "keyboard.available": answer = new { layouts = Available(Q.S(q, "q")) }; return true;
            case "keyboard.add": answer = Change("add", Q.S(q, "layout")); return true;
            case "keyboard.remove": answer = Change("remove", Q.S(q, "layout")); return true;
            case "keyboard.default": answer = Change("default", Q.S(q, "layout")); return true;
            case "keyboard.switch": answer = Switch(Q.B(q, "next") ? Next(1).id : Q.S(q, "layout")); return true;
            case "keyboard.own": own = Q.B(q, "own"); try { System.IO.Directory.CreateDirectory(Core.Dir); System.IO.File.WriteAllText(File_, Core.Json.Serialize(new { own })); } catch { } answer = new { own }; return true;
            case "keyboard.picker.render": answer = KeyboardPicker.RenderFile(q, Items()); return true;
            case "keyboard.picker.sim": answer = KeyboardPicker.Sim(q); return true;
        }
        return false;
    }

    // ---- reading

    /// Windows' list of your layouts and input methods, in its order (the first is the one used first).
    DateTime readAt;
    void Read() {
        readAt = DateTime.UtcNow; var l = new List<KLayout>();
        /* Windows' user profile: what Settings and Get-WinUserLanguageList show, written at once, read in a millisecond or two */
        var ids = Profile(); if (ids.Count > 0) l = ids.Select((x, i) => MakeId(x, i == 0)).Where(x => x != null).ToList();
        if (l.Count == 0) try { /* no profile written yet: ask input.dll (about 45 ms) */
            uint n = EnumEnabledLayoutOrTip(null, null, null, IntPtr.Zero, 0); var size = Marshal.SizeOf(typeof(PROFILE));
            if (n > 0) {
                var buf = Marshal.AllocHGlobal((int)(size * n));
                try {
                    n = EnumEnabledLayoutOrTip(null, null, null, buf, n);
                    for (int i = 0; i < n; i++) {
                        var p = (PROFILE)Marshal.PtrToStructure(buf + i * size, typeof(PROFILE)); if ((p.flags & 2 /* LOT_DISABLED */) != 0) continue;
                        if (p.type == 1 /* a text service */ && p.catid != KEYBOARD_TIP) continue; /* speech, handwriting: not keyboards */
                        l.Add(Make(p.id, p.langid, p.type == 1, p.clsid, p.profile, (p.flags & 1) != 0));
                    }
                } finally { Marshal.FreeHGlobal(buf); }
            }
        } catch (Exception x) { Core.Log("keyboards: " + x.Message); }
        if (l.Count == 0) /* input.dll missing (very old Windows): the layouts loaded now */
            try { foreach (InputLanguage x in InputLanguage.InstalledInputLanguages) { var hi = (int)((x.Handle.ToInt64() >> 16) & 0xFFFF); var lang = (ushort)(x.Handle.ToInt64() & 0xFFFF); var k = Klid(hi, lang); l.Add(Make(lang.ToString("X4") + ":" + k, lang, false, Guid.Empty, Guid.Empty, x.Equals(InputLanguage.DefaultInputLanguage))); } } catch { }
        list = l;
    }
    static readonly Guid KEYBOARD_TIP = new Guid("34745C63-B2F0-4784-8B67-5E12C8701A31");
    /// The layouts in your user profile, in Windows' order: languages in turn, each one's layouts by their number.
    static List<string> Profile() {
        var ids = new List<string>();
        try {
            using (var k = Registry.CurrentUser.OpenSubKey(PROFILE_KEY)) {
                var langs = k == null ? null : k.GetValue("Languages") as string[]; if (langs == null) return ids;
                foreach (var lang in langs) using (var lk = k.OpenSubKey(lang)) {
                    if (lk == null) continue;
                    foreach (var n in lk.GetValueNames().Where(n => System.Text.RegularExpressions.Regex.IsMatch(n, ID_RX)).OrderBy(n => Convert.ToInt64(lk.GetValue(n) ?? 0))) if (!ids.Contains(n, StringComparer.OrdinalIgnoreCase)) ids.Add(n.ToUpperInvariant());
                }
            }
        } catch { }
        return ids;
    }
    const string ID_RX = @"^[0-9A-Fa-f]{4}:([0-9A-Fa-f]{8}|\{[0-9A-Fa-f-]{36}\}\{[0-9A-Fa-f-]{36}\})$";
    static KLayout MakeId(string id, bool def) {
        ushort lang; if (!ushort.TryParse(id.Substring(0, 4), NumberStyles.HexNumber, null, out lang)) return null;
        if (id.Contains("{")) { Guid c, p; var parts = id.Substring(5).Split(new[] { '}' }, StringSplitOptions.RemoveEmptyEntries); if (parts.Length < 2 || !Guid.TryParse(parts[0] + "}", out c) || !Guid.TryParse(parts[1] + "}", out p)) return null; return Make(id, lang, true, c, p, def); }
        return Make(id, lang, false, Guid.Empty, Guid.Empty, def);
    }

    static KLayout Make(string id, ushort langid, bool ime, Guid clsid, Guid profile, bool def) {
        CultureInfo ci = null; try { ci = new CultureInfo(langid); } catch { }
        var k = new KLayout { id = id, langid = langid, lang = ci != null ? ci.Name : langid.ToString("X4"), kind = ime ? "ime" : "layout", def = def, clsid = clsid, profile = profile };
        k.name = ci != null ? ci.DisplayName : "Language " + langid.ToString("X4");
        k.tag = Tag(ci, langid);
        if (ime) { k.layout = TipName(clsid, profile, langid) ?? "Input method"; k.sub = ""; }
        else { k.klid = id.Contains(":") ? id.Substring(id.IndexOf(':') + 1) : id; k.layout = LayoutName(k.klid) ?? k.klid; k.sub = Short(k.layout, ci); }
        return k;
    }
    /// What the bar's key shows: three letters, as Windows does ("ENG", "DEU", "FRA").
    static string Tag(CultureInfo ci, ushort langid) { try { var t = ci == null ? null : ci.ThreeLetterISOLanguageName; return string.IsNullOrEmpty(t) ? langid.ToString("X4") : t.ToUpperInvariant().Substring(0, Math.Min(3, t.Length)); } catch { return langid.ToString("X4"); } }
    /// A layout's short name under the letters: "US", "UK", "Dvorak"... (its own name, without the language).
    static string Short(string layout, CultureInfo ci) {
        if (string.IsNullOrEmpty(layout)) return ""; var s = layout;
        if (s == "United Kingdom") return "UK"; if (s == "US" || s == "United States") return "US";
        if (ci != null) { var lang = ci.Parent != null && ci.Parent.EnglishName != "" ? ci.Parent.EnglishName : ci.EnglishName; if (s.StartsWith(lang + " ", StringComparison.OrdinalIgnoreCase)) s = s.Substring(lang.Length + 1); }
        s = s.Trim('(', ')', ' '); return s.Length > 18 ? s.Substring(0, 17) + "…" : s;
    }
    static string LayoutName(string klid) {
        try {
            using (var k = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Keyboard Layouts\" + klid)) {
                if (k == null) return null; var disp = k.GetValue("Layout Display Name") as string;
                if (!string.IsNullOrEmpty(disp) && disp.StartsWith("@")) { var sb = new StringBuilder(260); if (SHLoadIndirectString(disp, sb, 260, IntPtr.Zero) == 0) return sb.ToString(); }
                return k.GetValue("Layout Text") as string;
            }
        } catch { return null; }
    }
    static string TipName(Guid clsid, Guid profile, ushort langid) {
        try {
            using (var k = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\CTF\TIP\" + clsid.ToString("B") + @"\LanguageProfile\0x" + ((int)langid).ToString("x8") + @"\" + profile.ToString("B"))) {
                if (k == null) return null; var d = k.GetValue("Display Description") as string;
                if (!string.IsNullOrEmpty(d) && d.StartsWith("@")) { var sb = new StringBuilder(260); if (SHLoadIndirectString(d, sb, 260, IntPtr.Zero) == 0) return sb.ToString(); }
                return k.GetValue("Description") as string;
            }
        } catch { return null; }
    }
    /// The layout code (KLID, like 00000409) behind a loaded layout's handle: its high word, or a "Layout Id" for variants.
    static string Klid(int hi, ushort lang) {
        if ((hi & 0xF000) == 0xF000) {
            var want = (hi & 0x0FFF).ToString("x4");
            try { using (var root = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Keyboard Layouts")) foreach (var n in root.GetSubKeyNames()) using (var k = root.OpenSubKey(n)) { var id = k.GetValue("Layout Id") as string; if (id != null && id.Equals(want, StringComparison.OrdinalIgnoreCase)) return n.ToUpperInvariant(); } } catch { }
        }
        return hi.ToString("X8");
    }

    /// The layout in use in the window in front.
    KLayout Now() {
        var fg = N.GetForegroundWindow(); uint pid; var tid = GetWindowThreadProcessId(fg, out pid); var hkl = GetKeyboardLayout(tid).ToInt64();
        var lang = (ushort)(hkl & 0xFFFF); var hi = (int)((hkl >> 16) & 0xFFFF);
        if (hkl == 0) return list.FirstOrDefault(x => x.def) ?? list.FirstOrDefault();
        var klid = Klid(hi, lang);
        return list.FirstOrDefault(x => x.langid == lang && x.kind == "layout" && string.Equals(x.klid, klid, StringComparison.OrdinalIgnoreCase))
            ?? list.FirstOrDefault(x => x.langid == lang && x.kind == "ime") ?? list.FirstOrDefault(x => x.langid == lang) ?? list.FirstOrDefault(x => x.def) ?? list.FirstOrDefault();
    }

    Dictionary<string, object> List() {
        var cur = Now();
        return new Dictionary<string, object> {
            { "layouts", list.Select(x => (object)new Dictionary<string, object> { { "id", x.id }, { "lang", x.lang }, { "tag", x.tag }, { "sub", x.sub }, { "name", x.name }, { "layout", x.layout }, { "kind", x.kind }, { "default", x.def }, { "current", cur != null && cur.id == x.id } }).ToList() },
            { "current", cur == null ? null : cur.id }, { "own", own }, { "many", list.Count > 1 }, { "test", ctx.Test },
        };
    }
    /// For quick settings: is there more than one, and which is in use.
    public static Dictionary<string, object> Section() { var k = Current; return k == null ? null : k.Small(); }
    Dictionary<string, object> Small() {
        var c = Now();
        return new Dictionary<string, object> { { "many", list.Count > 1 }, { "current", c == null ? null : new Dictionary<string, object> { { "id", c.id }, { "tag", c.tag }, { "sub", c.sub }, { "name", c.name + (c.layout != "" ? " · " + c.layout : "") } } } };
    }
    void Tell(bool reread) {
        try {
            if (reread) Read(); var s = Small(); var j = Core.Json.Serialize(s); if (j == lastTold) return; var first = lastTold == null; lastTold = j;
            if (!first) ctx.Say("quick.changed", new Dictionary<string, object> { { "what", "keyboard" }, { "keyboard", s } });
        } catch (Exception x) { Core.Log("keyboards tell: " + x.Message); }
    }

    /// Every keyboard layout Windows has (about 200), and the input methods (Japanese, Chinese, Korean...) that are set up on this PC.
    List<object> Available(string q) {
        var all = new List<KLayout>();
        try {
            using (var root = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Keyboard Layouts"))
                foreach (var n in root.GetSubKeyNames()) {
                    if (n.Length != 8) continue; ushort lang; if (!ushort.TryParse(n.Substring(4), NumberStyles.HexNumber, null, out lang)) continue;
                    if (n.StartsWith("E", StringComparison.OrdinalIgnoreCase)) continue; /* the very old input methods: never offered */
                    all.Add(Make(lang.ToString("X4") + ":" + n.ToUpperInvariant(), lang, false, Guid.Empty, Guid.Empty, false));
                }
        } catch { }
        try {
            using (var tips = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\CTF\TIP"))
                foreach (var c in tips.GetSubKeyNames()) {
                    Guid clsid; if (!Guid.TryParse(c, out clsid)) continue;
                    using (var cat = tips.OpenSubKey(c + @"\Category\Item\" + KEYBOARD_TIP.ToString("B"))) if (cat == null) continue;
                    using (var lp = tips.OpenSubKey(c + @"\LanguageProfile")) if (lp != null) foreach (var ln in lp.GetSubKeyNames()) {
                        ushort lang; if (!ln.StartsWith("0x") || !ushort.TryParse(ln.Substring(ln.Length - 4), NumberStyles.HexNumber, null, out lang)) continue;
                        using (var lk = lp.OpenSubKey(ln)) foreach (var pn in lk.GetSubKeyNames()) { Guid prof; if (Guid.TryParse(pn, out prof)) all.Add(Make(lang.ToString("X4") + ":" + clsid.ToString("B").ToUpperInvariant() + prof.ToString("B").ToUpperInvariant(), lang, true, clsid, prof, false)); }
                    }
                }
        } catch { }
        var have = new HashSet<string>(list.Select(x => x.id), StringComparer.OrdinalIgnoreCase);
        var words = (q ?? "").ToLowerInvariant().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
        return all.Where(x => words.All(w => (x.name + " " + x.layout + " " + x.lang + " " + x.tag).ToLowerInvariant().Contains(w)))
            .GroupBy(x => x.id.ToUpperInvariant()).Select(g => g.First())
            .OrderBy(x => x.name).ThenBy(x => x.kind).ThenBy(x => x.layout)
            .Select(x => (object)new Dictionary<string, object> { { "id", x.id }, { "lang", x.lang }, { "tag", x.tag }, { "sub", x.sub }, { "name", x.name }, { "layout", x.layout }, { "kind", x.kind }, { "added", have.Contains(x.id) } }).ToList();
    }

    // ---- changing

    object Change(string how, string id) {
        Read(); id = (id ?? "").Trim();
        if (!System.Text.RegularExpressions.Regex.IsMatch(id, ID_RX)) throw new InvalidOperationException("That isn't a keyboard layout (like 0409:00000409).");
        var had = list.FirstOrDefault(x => string.Equals(x.id, id, StringComparison.OrdinalIgnoreCase));
        if (how == "add") {
            if (had != null) return new { already = true, id = had.id };
            var known = Available("").Cast<Dictionary<string, object>>().FirstOrDefault(x => string.Equals((string)x["id"], id, StringComparison.OrdinalIgnoreCase));
            if (known == null) throw new InvalidOperationException("Windows doesn't have that keyboard layout.");
            if (ctx.Test) return new { dry = true, would = "add " + id, name = known["name"] + " · " + known["layout"] };
            if (!InstallLayoutOrTip(id, 0)) throw new InvalidOperationException("Windows would not add that keyboard layout.");
        } else {
            if (had == null && how == "remove" && Profile().Contains(id.ToUpperInvariant())) had = MakeId(id.ToUpperInvariant(), false); /* in Windows' own list, not read here yet */
            if (had == null) throw new InvalidOperationException("That keyboard layout isn't in your list.");
            if (how == "remove" && list.Count <= 1) throw new InvalidOperationException("This is your only keyboard layout, so it stays.");
            if (ctx.Test) return new { dry = true, would = how + " " + had.id, name = had.name + " · " + had.layout };
            if (how == "remove") { if (!InstallLayoutOrTip(had.id, 1 /* ILOT_UNINSTALL */)) throw new InvalidOperationException("Windows would not remove that keyboard layout."); }
            else if (!SetDefaultLayoutOrTip(had.id, 0)) throw new InvalidOperationException("Windows would not make that the one used first.");
        }
        Read(); Tell(false); Again(); return new { done = true, list = List() };
    }

    /// Windows finishes some changes a moment later: read again then, and tell the key.
    void Again() { foreach (var ms in new[] { 400, 1500 }) { var t = new System.Windows.Forms.Timer { Interval = ms }; t.Tick += (s, e) => { t.Stop(); t.Dispose(); Tell(true); }; t.Start(); } }

    KLayout Next(int step) {
        Read(); if (list.Count == 0) throw new InvalidOperationException("There are no keyboard layouts.");
        var c = Now(); var i = c == null ? 0 : list.FindIndex(x => x.id == c.id); return list[((i + step) % list.Count + list.Count) % list.Count];
    }

    object Switch(string id) {
        Read(); var to = list.FirstOrDefault(x => string.Equals(x.id, id, StringComparison.OrdinalIgnoreCase));
        if (to == null) throw new InvalidOperationException("That keyboard layout isn't in your list.");
        if (ctx.Test) return new { dry = true, would = "switch to " + to.id, name = to.name + " · " + to.layout };
        var how = Activate(to); var fg = N.GetForegroundWindow(); uint pid; var tid = GetWindowThreadProcessId(fg, out pid);
        return System.Threading.Tasks.Task.Delay(300).ContinueWith(_ => { var now = GetKeyboardLayout(tid).ToInt64() & 0xFFFF; ctx.Post(() => Tell(false)); return (object)new { done = true, id = to.id, how, front = "0x" + now.ToString("X4"), took = now == to.langid }; });
    }
    /// Switches the whole sign-in to that layout, as Windows + Space does.
    public string Activate(KLayout to) {
        IntPtr hkl = IntPtr.Zero; int hr = -1;
        if (to.kind == "layout") hkl = LoadKeyboardLayout(to.klid, 0x80 /* KLF_NOTELLSHELL: loaded for the sign-in if it isn't yet, not switched here */);
        bool ok = false;
        try {
            var mgr = (IProfileMgr)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("33C53A50-F456-4884-B049-85FD643ECFED")));
            var clsid = to.clsid; var prof = to.profile;
            hr = mgr.ActivateProfile(to.kind == "ime" ? 1u : 2u, to.langid, ref clsid, ref prof, to.kind == "ime" ? IntPtr.Zero : hkl, 0x20000000 /* TF_IPPMF_FORSESSION */ | 0x4 /* don't care about the current language */); ok = hr == 0;
            Marshal.ReleaseComObject(mgr);
        } catch (Exception x) { Core.Log("keyboards: text services: " + x.Message); }
        var fg = N.GetForegroundWindow();
        if (hkl == IntPtr.Zero) hkl = (IntPtr)(long)(to.langid | ((long)to.langid << 16));
        var posted = fg != IntPtr.Zero && N.PostMessage(fg, 0x50 /* WM_INPUTLANGCHANGEREQUEST */, IntPtr.Zero, hkl); /* the window in front, at once, whatever the text services did */
        var how = "text services 0x" + hr.ToString("X8") + ", hkl 0x" + hkl.ToInt64().ToString("X8") + (posted ? ", told the window in front" : "");
        Core.Log("keyboards: switch to " + to.id + ": " + how); return how;
    }

    // ---- Windows + Space (KeyboardPicker draws it; Keys.cs passes the keys)
    public bool OwnPicker { get { return own && list.Count > 1; } }
    public List<KeyboardPicker.Item> Items() { var c = Now(); /* the list as last read (kept fresh by Windows' language news): never read inside a key press */ return list.Select(x => new KeyboardPicker.Item { id = x.id, tag = x.tag, name = x.name, layout = x.layout, current = c != null && c.id == x.id }).ToList(); }
    public void Picked(string id) { ctx.Post(() => { try { var to = list.FirstOrDefault(x => x.id == id); if (to != null) { Activate(to); Tell(false); } } catch (Exception x) { Core.Log("keyboards pick: " + x.Message); } }); }
    public void Post(Action a) { ctx.Post(a); }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct PROFILE { public uint type; public ushort langid; public Guid clsid, profile, catid; public uint substitute, flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string id; }
    [DllImport("input.dll", CharSet = CharSet.Unicode)] static extern uint EnumEnabledLayoutOrTip(string user, string system, string software, IntPtr buf, uint n);
    [DllImport("input.dll", CharSet = CharSet.Unicode)] static extern bool InstallLayoutOrTip(string id, uint flags);
    [DllImport("input.dll", CharSet = CharSet.Unicode)] static extern bool SetDefaultLayoutOrTip(string id, uint flags);
    [DllImport("shlwapi", CharSet = CharSet.Unicode)] static extern int SHLoadIndirectString(string src, StringBuilder buf, int n, IntPtr reserved);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32")] static extern IntPtr GetKeyboardLayout(uint tid);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern IntPtr LoadKeyboardLayout(string klid, uint flags);

    [ComImport, Guid("71C6E74C-0F28-11D8-A82A-00065B84435C"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IProfileMgr { [PreserveSig] int ActivateProfile(uint type, ushort langid, ref Guid clsid, ref Guid profile, IntPtr hkl, uint flags); }
}

/// Windows + Space's list: what it does with each key (KeyboardPicker keeps it; checks run it with Sim), and how it looks.
class KeyboardPicker {
    public static KeyboardPicker Current;
    public class Item { public string id, tag, name, layout; public bool current; }
    readonly Keyboards owner; PickerForm form; Thread thread; readonly ManualResetEventSlim made = new ManualResetEventSlim();
    volatile bool open; int sel; List<Item> items = new List<Item>();

    public KeyboardPicker(Keyboards owner) {
        this.owner = owner;
        thread = new Thread(() => { var old = Dpi.Physical(); try { form = new PickerForm(); var h = form.Handle; made.Set(); Application.Run(new ApplicationContext()); } catch (Exception x) { Core.Log("keyboard picker: " + x); made.Set(); } finally { Dpi.Back(old); } }) { IsBackground = true, Name = "keyboard picker" };
        thread.SetApartmentState(ApartmentState.STA); thread.Start(); made.Wait(3000);
    }
    public void End() { var f = form; if (f != null && f.IsHandleCreated) try { f.BeginInvoke((Action)(() => { f.Close(); Application.ExitThread(); })); } catch { } }

    /// Every key, from the keyboard watcher (Keys.cs), on the desktop's thread: true when it was ours (Windows and the app never see it).
    /// Windows + Space opens the list on the next layout; Space again moves down, Shift+Space up; letting go of Windows switches;
    /// Escape (Windows still held) closes it with nothing changed.
    public bool Key(int vk, bool down, bool up, bool win) {
        if (!open) {
            if (!(down && win && vk == 0x20 /* Space */) || !owner.OwnPicker || Held(0x11) || Held(0x12)) return false;
            items = owner.Items(); if (items.Count < 2) return false;
            var cur = Math.Max(0, items.FindIndex(x => x.current)); sel = Step(cur, Held(0x10) ? -1 : 1, items.Count); open = true; Show(); return true;
        }
        if (vk == 0x20) { if (down) { sel = Step(sel, Held(0x10) ? -1 : 1, items.Count); Show(); } return true; }
        if (vk == 0x26 || vk == 0x28) { if (down) { sel = Step(sel, vk == 0x26 ? -1 : 1, items.Count); Show(); } return true; }
        if (vk == 0x1B) { if (down) { open = false; Hide(); } return true; }
        if ((vk == 0x5B || vk == 0x5C) && up) { open = false; var pick = items[sel]; Hide(); if (!pick.current) owner.Picked(pick.id); return false; } /* Keys.cs still sees Windows let go (no launcher: it was a combination) */
        if (vk == 0x10 || vk == 0xA0 || vk == 0xA1) return false;
        if (down) { open = false; Hide(); } /* any other key: the list goes, nothing changes */
        return false;
    }
    static int Step(int i, int by, int n) { return ((i + by) % n + n) % n; }
    static bool Held(int vk) { return (K.GetAsyncKeyState(vk) & 0x8000) != 0; }
    void Show() { var f = form; var its = items; var s = sel; if (f != null && f.IsHandleCreated) f.BeginInvoke((Action)(() => f.Set(its, s, Calm()))); }
    void Hide() { var f = form; if (f != null && f.IsHandleCreated) f.BeginInvoke((Action)(() => f.Out())); }
    static bool Calm() {
        try { var t = System.IO.File.ReadAllText(System.IO.Path.Combine(Core.Dir, "switcher.json")); if (t.Contains("\"calm\":true")) return true; } catch { }
        return !SwitcherView.WindowsAnimates();
    }

    /// For checks: the keys pressed in turn (with Windows held), from the layout in use (count layouts, the first in use).
    public static object Sim(Dictionary<string, object> q) {
        int n = Math.Max(1, (int)Q.L(q, "count")), sel = 0; bool open = false, done = false; var log = new List<int>();
        var keys = q.ContainsKey("keys") && q["keys"] is System.Collections.IEnumerable ? ((System.Collections.IEnumerable)q["keys"]).Cast<object>().Select(Convert.ToString).ToList() : new List<string>();
        foreach (var k in keys) {
            if (done) break;
            if (k == "space" || k == "shift+space") { var by = k == "space" ? 1 : -1; if (!open) { if (n < 2) continue; open = true; sel = Step(0, by, n); } else sel = Step(sel, by, n); log.Add(sel); }
            else if (k == "down" || k == "up") { if (open) { sel = Step(sel, k == "down" ? 1 : -1, n); log.Add(sel); } }
            else if (k == "escape") { if (open) { open = false; sel = 0; done = true; } }
            else if (k == "win-up") { if (open) { open = false; done = true; } }
            else if (open) { open = false; sel = 0; done = true; } /* any other key */
        }
        return new { sel, open, done, path = log, switched = done && sel != 0 };
    }

    // ---- how it looks: one piece of glass, a row per layout, the chosen one lit; drawn at the screen's scale
    public const int W = 330, Row = 44, Pad = 10, M = 18;
    public static Size SizeFor(int count, float k) { return new Size((int)((W + M * 2) * k), (int)((Pad * 2 + Row * count + 32 + M * 2) * k)); }
    /// The picture: sel the chosen row; at (0-1) where the light stands between rows (it glides); a 0-1 how far in it has come.
    public static Bitmap Render(List<Item> items, int sel, double at, double a, float k) {
        var sz = SizeFor(items.Count, k); var b = new Bitmap(sz.Width, sz.Height, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(b)) {
            g.Clear(Color.Transparent); Glass.Smooth(g);
            var card = new RectangleF(M * k, M * k, W * k, (Pad * 2 + Row * items.Count + 32) * k); Glass.Panel(g, card, 16 * k, k, 246);
            using (var f = Glass.Font(12 * k, true)) Glass.Words(g, "Keyboard layout", f, Glass.Dim, new RectangleF(card.X + 18 * k, card.Y + 8 * k, card.Width - 36 * k, 24 * k));
            float top = card.Y + (Pad + 30) * k;
            /* the light: a soft lit row that glides to the chosen one */
            var ly = top + (float)at * Row * k; var lr = new RectangleF(card.X + 8 * k, ly + 2 * k, card.Width - 16 * k, (Row - 4) * k);
            using (var p = Glass.Round(lr, 10 * k)) { using (var br = new SolidBrush(Color.FromArgb(64, Glass.Accent))) g.FillPath(br, p); using (var pen = new Pen(Color.FromArgb(150, Glass.Accent), Math.Max(1f, k))) g.DrawPath(pen, p); }
            for (int i = 0; i < items.Count; i++) {
                var it = items[i]; var y = top + i * Row * k; var chip = new RectangleF(card.X + 18 * k, y + 9 * k, 46 * k, 26 * k);
                using (var p = Glass.Round(chip, 7 * k)) { using (var br = new SolidBrush(Color.FromArgb(i == sel ? 235 : 26, i == sel ? Glass.Accent : Color.White))) g.FillPath(br, p); using (var pen = new Pen(Color.FromArgb(i == sel ? 0 : 60, 255, 255, 255), Math.Max(1f, k))) g.DrawPath(pen, p); }
                using (var f = Glass.Font(12.5f * k, true)) Glass.Words(g, it.tag, f, i == sel ? Color.FromArgb(10, 16, 30) : Glass.Text, chip, StringAlignment.Center);
                var tx = chip.Right + 12 * k; var tw = card.Right - 16 * k - tx;
                using (var f = Glass.Font(14 * k, i == sel)) Glass.Words(g, it.name, f, Glass.Text, new RectangleF(tx, y + 4 * k, tw, 20 * k));
                using (var f = Glass.Font(12 * k)) Glass.Words(g, it.layout + (it.current ? " · in use" : ""), f, i == sel ? Glass.Soft : Glass.Dim, new RectangleF(tx, y + 22 * k, tw, 18 * k));
            }
        }
        if (a < 1) { /* coming in or going: the whole picture fades (its glass and words together) */
            var cm = new ColorMatrix { Matrix33 = (float)Math.Max(0, a) }; var faded = new Bitmap(b.Width, b.Height, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(faded)) using (var ia = new ImageAttributes()) { ia.SetColorMatrix(cm); g.DrawImage(b, new Rectangle(0, 0, b.Width, b.Height), 0, 0, b.Width, b.Height, GraphicsUnit.Pixel, ia); }
            b.Dispose(); return faded;
        }
        return b;
    }
    public static object RenderFile(Dictionary<string, object> q, List<Item> items) {
        if (q.ContainsKey("items") && q["items"] is System.Collections.IEnumerable) items = ((System.Collections.IEnumerable)q["items"]).Cast<Dictionary<string, object>>().Select(x => new Item { id = Q.S(x, "id"), tag = Q.S(x, "tag"), name = Q.S(x, "name"), layout = Q.S(x, "layout"), current = Q.B(x, "current") }).ToList();
        if (items.Count == 0) throw new InvalidOperationException("No layouts to draw.");
        var k = (float)(q.ContainsKey("scale") ? Convert.ToDouble(q["scale"]) : 1.0); var sel = Math.Max(0, Math.Min(items.Count - 1, (int)Q.L(q, "sel")));
        var at = q.ContainsKey("at") ? Convert.ToDouble(q["at"]) : sel;
        using (var card = Render(items, sel, at, 1, k)) using (var b = new Bitmap(card.Width + 120, card.Height + 80)) using (var g = Graphics.FromImage(b)) {
            using (var w = new System.Drawing.Drawing2D.LinearGradientBrush(new Rectangle(0, 0, b.Width, b.Height), Color.FromArgb(214, 222, 236), Color.FromArgb(60, 90, 140), 30f)) g.FillRectangle(w, 0, 0, b.Width, b.Height);
            using (var f = Glass.Font(22)) using (var br = new SolidBrush(Color.FromArgb(30, 34, 44))) for (int i = 0; i < 8; i++) g.DrawString("Typing in an app behind it", f, br, 10, 8 + i * 34);
            g.DrawImage(card, 60, 40); var o = Q.S(q, "out"); if (o != "") Glass.Png(b, o);
            return new { w = card.Width, h = card.Height, rows = items.Count };
        }
    }
}

/// The list's own window: never takes the keyboard (what you type goes on into your app), over everything, bottom right of the main
/// screen above the bar. It comes up with a small spring and fades; the light glides between rows on a spring; nothing moves when idle.
class PickerForm : Form {
    List<KeyboardPicker.Item> items = new List<KeyboardPicker.Item>(); int sel; bool calm, leaving; float k = 1; Rectangle where;
    double at, vel, a, lift; readonly System.Windows.Forms.Timer frame = new System.Windows.Forms.Timer { Interval = 8 }; DateTime last;
    public PickerForm() { FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; Text = "Keyboard layout"; frame.Tick += (s, e) => Step(); }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80000 | 0x80 | 0x8 | 0x08000000 | 0x20 /* clicks pass through */; return p; } }
    protected override void WndProc(ref Message m) { if (m.Msg == 0x02E0) return; if (m.Msg == 0x21) { m.Result = (IntPtr)3; return; } base.WndProc(ref m); }

    public void Set(List<KeyboardPicker.Item> its, int s, bool calmNow) {
        var fresh = !Visible || leaving; items = its; sel = s; calm = calmNow; leaving = false;
        if (fresh) {
            var mon = Frozen.Monitors(); var main = mon.FirstOrDefault(x => x.Primary) ?? mon.FirstOrDefault(); if (main == null) return;
            k = Math.Max(1, main.Scale); var sz = KeyboardPicker.SizeFor(items.Count, k);
            where = new Rectangle(main.Work.Right - sz.Width - (int)(10 * k), main.Work.Bottom - sz.Height - (int)(96 * k), sz.Width, sz.Height);
            at = Math.Max(0, items.FindIndex(x => x.current)); vel = 0; a = 0; lift = calm ? 0 : 12;
            SetWindowPos(Handle, (IntPtr)(-1), where.X, where.Y, sz.Width, sz.Height, 0x10 | 0x40);
        }
        Kick();
    }
    public void Out() { leaving = true; Kick(); }
    void Kick() { last = DateTime.UtcNow; if (!frame.Enabled) frame.Start(); Step(); }

    /// One frame: a spring pulls the light to its row (a little overshoot, then still), and the card in or out.
    void Step() {
        var now = DateTime.UtcNow; var dt = Math.Min(0.05, Math.Max(0.001, (now - last).TotalSeconds)); last = now;
        if (calm) { at = sel; vel = 0; } else { const double K = 420, D = 34; var f = -K * (at - sel) - D * vel; vel += f * dt; at += vel * dt; }
        var goal = leaving ? 0 : 1; a += (goal - a) * Math.Min(1, dt * (leaving ? 22 : 18)); if (Math.Abs(goal - a) < 0.01) a = goal;
        if (!calm) { var lg = leaving ? 6 : 0; lift += (lg - lift) * Math.Min(1, dt * 16); if (Math.Abs(lift - lg) < 0.05) lift = lg; }
        var still = Math.Abs(at - sel) < 0.002 && Math.Abs(vel) < 0.01 && a == goal && (calm || Math.Abs(lift - (leaving ? 6 : 0)) < 0.06);
        if (still) at = sel;
        if (leaving && a <= 0) { frame.Stop(); Hide(); return; }
        using (var b = KeyboardPicker.Render(items, sel, at, a, k)) Blit(b, (int)Math.Round(lift * k));
        if (still) frame.Stop(); /* nothing moves when idle */
    }

    [StructLayout(LayoutKind.Sequential)] struct PT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct SZ { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] struct BLEND { public byte op, flags, alpha, format; }
    [DllImport("user32")] static extern bool UpdateLayeredWindow(IntPtr h, IntPtr dst, ref PT pos, ref SZ size, IntPtr src, ref PT at, int key, ref BLEND b, int flags);
    [DllImport("user32")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
    [DllImport("gdi32")] static extern bool DeleteObject(IntPtr o);
    [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
    void Blit(Bitmap b, int dy) {
        IntPtr screen = GetDC(IntPtr.Zero), mem = CreateCompatibleDC(screen), hb = b.GetHbitmap(Color.FromArgb(0)), old = SelectObject(mem, hb);
        try { var pos = new PT { x = where.X, y = where.Y + dy }; var size = new SZ { cx = b.Width, cy = b.Height }; var src = new PT(); var bl = new BLEND { alpha = 255, format = 1 }; UpdateLayeredWindow(Handle, screen, ref pos, ref size, mem, ref src, 0, ref bl, 2 /* ULW_ALPHA */); }
        finally { SelectObject(mem, old); DeleteObject(hb); DeleteDC(mem); ReleaseDC(IntPtr.Zero, screen); }
    }
}
