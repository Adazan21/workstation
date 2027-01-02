// Clipboard history (Win+V) for the whole-desktop edition. Windows' own history panel is started by Explorer, so with no Explorer Win+V
// shows nothing (tests\sandbox\checks\inputs.ps1). The core watches the clipboard itself (AddClipboardFormatListener on its hidden window)
// and keeps what you copy: text, pictures and files, newest first, the last 25 (as Windows keeps), plus everything you pin (kept across
// restarts, in data\shell\clip). It follows Windows' own switch for clipboard history (Settings, System, Clipboard; off at first, as on
// Windows), and keeps nothing an app marks as private (password managers do) or bigger than 4 MB (Windows' limit too).
// The screen's panel (typing.js, on the bar's window) lists it; picking one puts it back on the clipboard and pastes it into the app you were
// in (Typing.cs gives that app the keyboard back and presses Ctrl+V).
//   clip.state                      {on, watching, policy, count, pinned}
//   clip.list {q?}                  {on, items: [{key, kind: text|image|files, text, long, files, thumb, w, h, at, pinned, from}]}: newest
//                                   first; q finds words in the text and the file names
//   clip.pin {key, on}   clip.remove {key}   clip.clear (all but the pinned)
//   clip.copy {key}                 back on the clipboard, newest again -> {copied}
//   clip.paste {key, target}        the same, then Ctrl+V into target's window -> {pasted, ms} or {pasted: false, why}
//   clip.on {on}                    Windows' clipboard history switch (HKCU\Software\Microsoft\Clipboard, as Settings sets it)
//   clip.test.add {kind, text?, files?, w?, h?, from?} (test mode only): a stand-in item, as if copied; nothing touches the real clipboard
// Event: clip.changed {count, key}   Test mode never watches or changes the real clipboard, and keeps pins in a temp folder.
using System;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

class ClipItem {
    public string key, kind, text, from, thumb; public List<string> files; public int w, h; public long at; public bool pinned;
    public byte[] png; /* a picture, whole (kept in memory; a pinned one on disk too) */
}

class ClipHistory : IShellPart {
    public string Name { get { return "clip"; } }
    public const int KEEP = 25, PINS = 100, BIG = 4 << 20, SHOW = 600; /* Windows keeps 25 and refuses more than 4 MB an item; the list shows 600 characters of a text */
    ShellContext ctx; FXThread fx; bool watching, testOn = true; readonly List<ClipItem> items = new List<ClipItem>(); System.Windows.Forms.Timer later;
    const string KEY = @"Software\Microsoft\Clipboard";

    string Dir { get {
        if (!ctx.Test) return Path.Combine(Core.Dir, "clip");
        var d = Environment.GetEnvironmentVariable("WS_CLIP_DIR"); return string.IsNullOrEmpty(d) ? Path.Combine(Path.GetTempPath(), "ws-clip-test" + Core.TestId) : d;
    } }

    public void Start(ShellContext c) {
        ctx = c; LoadPins();
        if (c.Test) return; /* test mode never watches the real clipboard */
        fx = new FXThread("clipboard");
        later = new System.Windows.Forms.Timer { Interval = 90 }; later.Tick += (s, e) => { later.Stop(); Read(); }; /* apps put several kinds on the clipboard one after the other: read once they are done */
        c.HookMessage.Add((m, w, l) => { if (m != 0x031D /* WM_CLIPBOARDUPDATE */) return null; if (On()) { later.Stop(); later.Start(); } return IntPtr.Zero; });
        watching = AddClipboardFormatListener(c.Hook.Handle); if (!watching) Core.Log("clip: Windows would not let us watch the clipboard");
    }
    public void Stop() { if (watching) { RemoveClipboardFormatListener(ctx.Hook.Handle); watching = false; } }

    /// Windows' own switch for clipboard history, and its policy (a work PC may turn it off for good).
    static bool Policy() { try { using (var k = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Policies\Microsoft\Windows\System")) { var v = k == null ? null : k.GetValue("AllowClipboardHistory"); return v == null || Convert.ToInt32(v) != 0; } } catch { return true; } }
    bool On() {
        if (ctx.Test) return testOn; if (!Policy()) return false;
        try { using (var k = Registry.CurrentUser.OpenSubKey(KEY)) { var v = k == null ? null : k.GetValue("EnableClipboardHistory"); return v != null && Convert.ToInt32(v) != 0; } } catch { return false; }
    }
    object SetOn(bool on) {
        if (ctx.Test) { testOn = on; } else { if (!Policy()) return new { on = false, why = "Your organisation has turned clipboard history off on this PC." }; using (var k = Registry.CurrentUser.CreateSubKey(KEY)) k.SetValue("EnableClipboardHistory", on ? 1 : 0, RegistryValueKind.DWord); }
        if (!on) { items.RemoveAll(i => !i.pinned); Changed(null); } /* off: what was kept goes, as on Windows; pins stay */
        return new { on = On() };
    }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "clip.state": answer = new { on = On(), watching, policy = Policy(), count = items.Count, pinned = items.Count(i => i.pinned) }; return true;
            case "clip.list": answer = new { on = On(), items = Find(Q.S(q, "q")).Select(Show).ToList() }; return true;
            case "clip.pin": { var it = Get(Q.S(q, "key")); if (it == null) { answer = new { pinned = false, why = "That is no longer in the history." }; return true; }
                if (Q.B(q, "on") && !it.pinned && items.Count(i => i.pinned) >= PINS) { answer = new { pinned = false, why = "You have pinned " + PINS + " already. Unpin one first." }; return true; }
                it.pinned = Q.B(q, "on"); SavePins(); Changed(it.key); answer = new { pinned = it.pinned }; return true; }
            case "clip.remove": { var it = Get(Q.S(q, "key")); if (it != null) { items.Remove(it); if (it.pinned) SavePins(); Changed(null); } answer = it != null; return true; }
            case "clip.clear": { var n = items.RemoveAll(i => !i.pinned); Changed(null); answer = new { removed = n }; return true; }
            case "clip.on": answer = SetOn(Q.B(q, "on")); return true;
            case "clip.copy": case "clip.paste": {
                var it = Get(Q.S(q, "key")); var paste = what == "clip.paste"; var target = (IntPtr)Q.L(q, "target");
                if (it == null) { answer = new { copied = false, pasted = false, why = "That is no longer in the history." }; return true; }
                it.at = Now(); items.Remove(it); items.Insert(0, it); Changed(it.key); /* picked: the newest again, as on Windows */
                if (ctx.Test) { answer = new { would = paste ? "paste" : "copy", key = it.key, kind = it.kind, target = target.ToInt64() }; return true; }
                answer = Task.Run(() => {
                    var put = fx.Run(() => Put(it), 3000);
                    if (!put) return (object)new { copied = false, pasted = false, why = "Windows' clipboard is busy. Try again." };
                    if (!paste) return new { copied = true };
                    return Typing.Into(target, Typing.Chord(0x11, 0x56) /* Ctrl+V */, "clip");
                }); return true;
            }
            case "clip.test.add": {
                if (!ctx.Test) throw new InvalidOperationException("clip.test.add is for test mode only");
                var kind = Q.S(q, "kind"); ClipItem it;
                if (kind == "image") { int w = Math.Max(1, (int)Q.L(q, "w")), h = Math.Max(1, (int)Q.L(q, "h")); using (var b = new Bitmap(w, h)) { using (var g = Graphics.FromImage(b)) g.Clear(Color.FromArgb(255, 70, 120, 220)); it = Picture(b); } }
                else if (kind == "files") it = Files(((q.ContainsKey("files") ? q["files"] as System.Collections.ArrayList : null) ?? new System.Collections.ArrayList()).Cast<object>().Select(Convert.ToString).ToList());
                else it = Text(Q.S(q, "text"));
                if (it == null) { answer = new { added = false }; return true; }
                it.from = Q.S(q, "from"); var kept = Add(it); answer = new { added = kept != null, key = kept != null ? kept.key : null }; return true;
            }
            case "clip.test.read": { /* what would be kept from these clipboard contents (made here in memory, never the real clipboard) */
                if (!ctx.Test) throw new InvalidOperationException("clip.test.read is for test mode only");
                var d = new DataObject(); var t = Q.S(q, "text"); if (t != "") d.SetData(DataFormats.UnicodeText, t);
                var fl = q.ContainsKey("files") ? q["files"] as System.Collections.ArrayList : null; if (fl != null) d.SetData(DataFormats.FileDrop, fl.Cast<object>().Select(Convert.ToString).ToArray());
                if (Q.L(q, "w") > 0) d.SetData(DataFormats.Bitmap, new Bitmap((int)Q.L(q, "w"), (int)Q.L(q, "h")));
                foreach (var m in Q.S(q, "marks").Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries)) d.SetData(m, false, new MemoryStream(BitConverter.GetBytes(m == "CanIncludeInClipboardHistory" ? (int)Q.L(q, "include") : 1)));
                var it = From(d); answer = it == null ? null : new { it.kind, it.w, it.h, it.files, text = it.text }; return true;
            }
        }
        return false;
    }

    static long Now() { return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(); }
    ClipItem Get(string key) { return items.FirstOrDefault(i => i.key == key); }
    void Changed(string key) { ctx.Say("clip.changed", new { count = items.Count, key }); }
    object Show(ClipItem i) {
        var t = i.text ?? ""; return new { i.key, i.kind, text = t.Length > SHOW ? t.Substring(0, SHOW) : t, @long = t.Length > SHOW, i.files, i.thumb, i.w, i.h, i.at, i.pinned, i.from };
    }
    /// Words in any order, each found in the text or a file's name.
    IEnumerable<ClipItem> Find(string q) {
        var words = (q ?? "").ToLowerInvariant().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries); if (words.Length == 0) return items;
        return items.Where(i => { var s = ((i.text ?? "") + " " + string.Join(" ", (i.files ?? new List<string>()).Select(Path.GetFileName)) + " " + (i.kind == "image" ? "picture image" : "")).ToLowerInvariant(); return words.All(w => s.Contains(w)); });
    }

    /// A new item at the top. The same thing copied again moves up instead (and stays pinned if it was); past 25, the oldest unpinned goes.
    public ClipItem Add(ClipItem it) {
        var same = Get(it.key); if (same != null) { items.Remove(same); same.at = it.at; if (it.from != null) same.from = it.from; it = same; }
        items.Insert(0, it); var loose = items.Where(i => !i.pinned).ToList(); foreach (var old in loose.Skip(KEEP)) items.Remove(old);
        Changed(it.key); return it;
    }

    static string Hash(string kind, byte[] b) { using (var s = SHA1.Create()) return kind[0] + string.Concat(s.ComputeHash(b).Take(8).Select(x => x.ToString("x2"))); }
    static ClipItem Text(string t) {
        if (string.IsNullOrEmpty(t) || t.Trim().Length == 0 || t.Length * 2 > BIG) return null;
        return new ClipItem { kind = "text", text = t, key = Hash("text", Encoding.UTF8.GetBytes(t)), at = Now() };
    }
    static ClipItem Files(List<string> f) {
        if (f == null || f.Count == 0) return null;
        return new ClipItem { kind = "files", files = f, text = string.Join(", ", f.Select(Path.GetFileName)), key = Hash("files", Encoding.UTF8.GetBytes(string.Join("\n", f).ToLowerInvariant())), at = Now() };
    }
    static ClipItem Picture(Image b) {
        var ms = new MemoryStream(); b.Save(ms, ImageFormat.Png); var png = ms.ToArray(); if (png.Length > BIG) return null;
        return new ClipItem { kind = "image", png = png, w = b.Width, h = b.Height, thumb = Thumb(b), key = Hash("image", png), at = Now() };
    }
    static string Thumb(Image b) {
        var k = Math.Min(1.0, Math.Min(320.0 / b.Width, 180.0 / b.Height)); int w = Math.Max(1, (int)(b.Width * k)), h = Math.Max(1, (int)(b.Height * k));
        using (var t = new Bitmap(w, h)) { using (var g = Graphics.FromImage(t)) { g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.DrawImage(b, 0, 0, w, h); } var ms = new MemoryStream(); t.Save(ms, ImageFormat.Png); return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray()); }
    }

    // ---- the real clipboard (never in test mode)
    [DllImport("user32", SetLastError = true)] static extern bool AddClipboardFormatListener(IntPtr h);
    [DllImport("user32")] static extern bool RemoveClipboardFormatListener(IntPtr h);
    [DllImport("user32")] static extern IntPtr GetClipboardOwner();
    /// What is on the clipboard now, read on the clipboard's own thread, then kept here (on the desktop's thread).
    void Read() {
        var owner = GetClipboardOwner(); string from = null;
        try { if (owner != IntPtr.Zero) { from = Path.GetFileNameWithoutExtension(N.ExeOf(N.Pid(owner))); if (from.StartsWith("Workstation", StringComparison.OrdinalIgnoreCase)) from = "Workstation"; /* a snip, or Files */ } } catch { }
        Task.Run(() => {
            ClipItem it = null;
            try { it = fx.Run(() => Take(), 3000); } catch (Exception x) { Core.Log("clip: could not read the clipboard: " + x.Message); }
            if (it != null) { it.from = from; ctx.Post(() => Add(it)); }
        });
    }
    static ClipItem Take() {
        IDataObject d = null; for (int i = 0; i < 5 && d == null; i++) try { d = Clipboard.GetDataObject(); } catch (ExternalException) { System.Threading.Thread.Sleep(60); }
        return From(d);
    }
    /// What an item from the clipboard's contents would be (null: nothing to keep).
    static ClipItem From(IDataObject d) {
        if (d == null) return null;
        var f = d.GetFormats(false) ?? new string[0];
        if (f.Contains("ExcludeClipboardContentFromMonitorProcessing") || f.Contains("Clipboard Viewer Ignore")) return null; /* an app says: not for history */
        if (f.Contains("CanIncludeInClipboardHistory")) try { var s = d.GetData("CanIncludeInClipboardHistory") as MemoryStream; if (s != null && s.Length >= 4 && BitConverter.ToInt32(s.ToArray(), 0) == 0) return null; } catch { }
        if (d.GetDataPresent(DataFormats.FileDrop)) { var l = d.GetData(DataFormats.FileDrop) as string[]; if (l != null && l.Length > 0) return Files(l.ToList()); }
        if (d.GetDataPresent("PNG")) try { var s = d.GetData("PNG") as MemoryStream; if (s != null) using (var b = Image.FromStream(s)) return Picture(b); } catch { }
        if (d.GetDataPresent(DataFormats.Bitmap)) try { using (var b = d.GetData(DataFormats.Bitmap) as Image) if (b != null) return Picture(b); } catch { }
        if (d.GetDataPresent(DataFormats.UnicodeText)) return Text(d.GetData(DataFormats.UnicodeText) as string);
        if (d.GetDataPresent(DataFormats.Text)) return Text(d.GetData(DataFormats.Text) as string);
        return null;
    }
    /// Puts an item back on the clipboard as its app would: text as text, a picture as a bitmap and as PNG, files as a list to paste.
    static bool Put(ClipItem it) {
        var d = new DataObject();
        if (it.kind == "image") { var b = new Bitmap(new MemoryStream(it.png)); d.SetData(DataFormats.Bitmap, true, b); d.SetData("PNG", false, new MemoryStream(it.png)); }
        else if (it.kind == "files") { var sc = new StringCollection(); sc.AddRange(it.files.ToArray()); d.SetFileDropList(sc); d.SetData("Preferred DropEffect", new MemoryStream(BitConverter.GetBytes(5 /* copy */))); }
        else d.SetText(it.text, TextDataFormat.UnicodeText);
        for (int i = 0; i < 6; i++) { try { Clipboard.SetDataObject(d, true); return true; } catch (ExternalException) { System.Threading.Thread.Sleep(80); } }
        return false;
    }

    // ---- pins, kept across restarts: data\shell\clip\pins.json and a picture file for each pinned picture
    class Kept { public string key, kind, text, from; public List<string> files; public int w, h; public long at; }
    void LoadPins() {
        try {
            var f = Path.Combine(Dir, "pins.json"); if (!File.Exists(f)) return;
            foreach (var k in Core.Json.Deserialize<List<Kept>>(File.ReadAllText(f)) ?? new List<Kept>()) {
                var it = new ClipItem { key = k.key, kind = k.kind, text = k.text, from = k.from, files = k.files, w = k.w, h = k.h, at = k.at, pinned = true };
                if (it.kind == "image") { var p = Path.Combine(Dir, it.key + ".png"); if (!File.Exists(p)) continue; it.png = File.ReadAllBytes(p); using (var b = Image.FromStream(new MemoryStream(it.png))) it.thumb = Thumb(b); }
                items.Add(it);
            }
        } catch (Exception x) { Core.Log("clip: the pinned items could not be read: " + x.Message); }
    }
    void SavePins() {
        try {
            Directory.CreateDirectory(Dir); var pins = items.Where(i => i.pinned).ToList();
            foreach (var i in pins.Where(i => i.kind == "image")) { var p = Path.Combine(Dir, i.key + ".png"); if (!File.Exists(p)) File.WriteAllBytes(p, i.png); }
            foreach (var p in Directory.GetFiles(Dir, "*.png")) if (!pins.Any(i => i.key + ".png" == Path.GetFileName(p))) File.Delete(p);
            File.WriteAllText(Path.Combine(Dir, "pins.json"), Core.Json.Serialize(pins.Select(i => new Kept { key = i.key, kind = i.kind, text = i.text, from = i.from, files = i.files, w = i.w, h = i.h, at = i.at }).ToList()));
        } catch (Exception x) { Core.Log("clip: the pinned items could not be saved: " + x.Message); }
    }
}
