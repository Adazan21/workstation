// A notification's own text (its XML, as the app sent it), which the listener doesn't give: its pictures (hero, inline, the round
// one that stands in for the app's logo), its buttons and boxes (Reply, Snooze), what clicking it sends back to the app (launch,
// activationType), its kind (reminder, alarm, incoming call) and its progress bar. Windows keeps all of it in its own notification
// database (%LOCALAPPDATA%\Microsoft\Windows\Notifications\wpndatabase.db, an SQLite file), read here with Windows' own copy of
// SQLite (winsqlite3.dll, part of Windows 10 and 11) and only ever opened read-only: Windows' notification service owns it.
// A notification's number there (Notification.Id) is the same as the listener's (seen on this PC: the same three numbers).
// When the listener can't be used at all, the database alone is the list (DbSource): read again whenever its files change.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Xml;

static class NoteToast {
    const int MAX_LINES = 8, MAX_BUTTONS = 5;

    /// Fills in what the notification's XML says. pfn: the app's package family (Store apps), for its ms-appdata pictures.
    public static void Fill(Note x, string xml, string pfn) {
        if (string.IsNullOrWhiteSpace(xml)) return;
        var doc = new XmlDocument { XmlResolver = null };
        using (var r = XmlReader.Create(new StringReader(xml), new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null })) doc.Load(r);
        var toast = doc.DocumentElement; if (toast == null || toast.LocalName != "toast") return;
        x.launch = Attr(toast, "launch"); x.how = Attr(toast, "activationType") ?? "foreground"; x.scenario = Attr(toast, "scenario");
        var bindings = toast.SelectNodes("visual/binding").OfType<XmlElement>().ToList();
        var b = bindings.FirstOrDefault(e => Attr(e, "template") == "ToastGeneric") ?? bindings.FirstOrDefault();
        if (b != null) {
            var texts = new List<string>();
            foreach (var t in b.GetElementsByTagName("text").OfType<XmlElement>()) {
                var s = Clean(t.InnerText); if (s.Length == 0) continue;
                if (Attr(t, "placement") == "attribution") x.attribution = Cut(s, 120); else texts.Add(s);
            }
            if (texts.Count > 0) { x.title = Cut(texts[0], 200); x.lines = texts.Skip(1).Take(MAX_LINES).Select(s => Cut(s, 1200)).ToList(); }
            foreach (var i in b.GetElementsByTagName("image").OfType<XmlElement>()) {
                var place = Attr(i, "placement"); var src = Attr(i, "src");
                if (place == "appLogoOverride") { var p = Picture(src, pfn, 96, 96); if (p != null) { x.avatar = p; x.round = Attr(i, "hint-crop") == "circle"; } }
                else if (place == "hero") { if (x.heroImage == null) x.heroImage = Picture(src, pfn, 728, 360); }
                else if (x.image == null && i.ParentNode != null && i.ParentNode.LocalName != "subgroup") x.image = Picture(src, pfn, 728, 728);
            }
            var pr = b.GetElementsByTagName("progress").OfType<XmlElement>().FirstOrDefault();
            if (pr != null) {
                var v = Attr(pr, "value"); double d;
                x.progressValue = v != null && double.TryParse(v, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out d) ? Math.Max(0, Math.Min(1, d)) : -1;
                x.progress = Cut(string.Join(" · ", new[] { Attr(pr, "title"), Attr(pr, "status"), Attr(pr, "valueStringOverride") }.Where(s => !string.IsNullOrEmpty(s) && !s.StartsWith("{"))), 160);
            }
        }
        var actions = toast.SelectSingleNode("actions") as XmlElement;
        if (actions != null) {
            foreach (var i in actions.SelectNodes("input").OfType<XmlElement>()) {
                var n = new NoteInput { id = Attr(i, "id"), type = Attr(i, "type") ?? "text", title = Attr(i, "title"), placeholder = Attr(i, "placeHolderContent"), value = Attr(i, "defaultInput") };
                foreach (var c in i.SelectNodes("selection").OfType<XmlElement>()) n.choices.Add(new NoteChoice { id = Attr(c, "id"), content = Cut(Attr(c, "content") ?? "", 80) });
                if (!string.IsNullOrEmpty(n.id)) x.inputs.Add(n);
            }
            foreach (var a in actions.SelectNodes("action").OfType<XmlElement>()) {
                var btn = new NoteButton { content = Cut(Attr(a, "content") ?? "", 60), args = Attr(a, "arguments") ?? "", how = Attr(a, "activationType") ?? "foreground", input = Attr(a, "hint-inputId"), context = Attr(a, "placement") == "contextMenu" };
                if (btn.how == "system" && btn.content.Length == 0) btn.content = btn.args == "snooze" ? "Snooze" : btn.args == "dismiss" ? "Dismiss" : "";
                var img = Attr(a, "imageUri"); if (!string.IsNullOrEmpty(img)) btn.image = Picture(img, pfn, 32, 32);
                if (btn.content.Length == 0 && btn.image == null) continue;
                btn.id = "b" + x.buttons.Count; x.buttons.Add(btn); if (x.buttons.Count(y => !y.context) >= MAX_BUTTONS) break;
            }
            if (Attr(actions, "hint-systemCommands") == "SnoozeAndDismiss" && !x.buttons.Any(y => y.how == "system")) {
                x.buttons.Add(new NoteButton { id = "b" + x.buttons.Count, content = "Snooze", args = "snooze", how = "system" });
                x.buttons.Add(new NoteButton { id = "b" + x.buttons.Count, content = "Dismiss", args = "dismiss", how = "system" });
            }
        }
    }

    static string Attr(XmlElement e, string name) { var a = e.GetAttribute(name); return string.IsNullOrEmpty(a) ? null : a; }
    static string Clean(string s) { return System.Text.RegularExpressions.Regex.Replace((s ?? "").Replace("\r\n", "\n"), @"[ \t]+", " ").Trim(); }
    static string Cut(string s, int n) { s = s ?? ""; return s.Length > n ? s.Substring(0, n - 1).TrimEnd() + "\u2026" : s; }

    // ---- pictures: from the app's files, made small enough for the screen's message, as data: addresses
    /// Where a notification picture's address points on this PC, or null (web pictures are left out: Windows only fetches them
    /// for some apps, and the shell never reaches out to the internet for a notification).
    public static string FileOf(string src, string pfn) {
        if (string.IsNullOrEmpty(src)) return null;
        try {
            if (src.StartsWith("file:", StringComparison.OrdinalIgnoreCase)) return new Uri(src).LocalPath;
            if (src.StartsWith("ms-appx:///", StringComparison.OrdinalIgnoreCase)) { var root = PackagePath(pfn); return root == null ? null : Near(Path.Combine(root, Uri.UnescapeDataString(src.Substring(11)).Replace('/', '\\'))); }
            if (src.StartsWith("ms-appdata:///", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrEmpty(pfn)) {
                var rest = Uri.UnescapeDataString(src.Substring(14)); var cut = rest.IndexOf('/'); if (cut < 0) return null;
                var kind = rest.Substring(0, cut).ToLowerInvariant(); var where = kind == "local" ? "LocalState" : kind == "roaming" ? "RoamingState" : kind == "temp" ? "TempState" : null; if (where == null) return null;
                return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Packages", pfn, where, rest.Substring(cut + 1).Replace('/', '\\'));
            }
            if (src.Length > 2 && src[1] == ':' && (src[2] == '\\' || src[2] == '/')) return src;
        } catch { }
        return null;
    }
    /// Store apps name a picture without its size ("logo.png"); the file on disk has one ("logo.scale-200.png").
    static string Near(string f) {
        if (File.Exists(f)) return f;
        try { var dir = Path.GetDirectoryName(f); var stem = Path.GetFileNameWithoutExtension(f); var ext = Path.GetExtension(f); if (!Directory.Exists(dir)) return null; return Directory.GetFiles(dir, stem + ".*" + ext).OrderByDescending(p => p.Contains("scale-200") ? 2 : p.Contains("scale-100") ? 1 : 0).FirstOrDefault(); } catch { return null; }
    }
    static readonly Dictionary<string, string> packagePaths = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    public static string PackagePath(string pfn) {
        if (string.IsNullOrEmpty(pfn)) return null;
        lock (packagePaths) { string p; if (packagePaths.TryGetValue(pfn, out p)) return p; }
        string found = null;
        try { var pkg = new Windows.Management.Deployment.PackageManager().FindPackagesForUser("", pfn).FirstOrDefault(); if (pkg != null) found = pkg.InstalledLocation.Path; } catch { }
        lock (packagePaths) packagePaths[pfn] = found; return found;
    }

    /// A picture file as a data: address, no bigger than w by h (kept in proportion), or null.
    public static string Picture(string src, string pfn, int w, int h) {
        var f = FileOf(src, pfn); if (f == null) return null;
        try {
            var info = new FileInfo(f); if (!info.Exists || info.Length == 0 || info.Length > 16 << 20) return null;
            using (var s = File.OpenRead(f)) using (var img = Image.FromStream(s, false, false)) {
                double k = Math.Min(1.0, Math.Min((double)w / img.Width, (double)h / img.Height)); int W = Math.Max(1, (int)Math.Round(img.Width * k)), H = Math.Max(1, (int)Math.Round(img.Height * k));
                var alpha = (img.PixelFormat & PixelFormat.Alpha) != 0 || (img.PixelFormat & PixelFormat.PAlpha) != 0 || img.RawFormat.Equals(ImageFormat.Png) || img.RawFormat.Equals(ImageFormat.Gif);
                using (var b = new Bitmap(W, H, PixelFormat.Format32bppArgb)) {
                    using (var g = Graphics.FromImage(b)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.DrawImage(img, 0, 0, W, H); }
                    using (var m = new MemoryStream()) {
                        if (alpha) b.Save(m, ImageFormat.Png);
                        else { var jpg = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid); var p = new EncoderParameters(1); p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 86L); b.Save(m, jpg, p); }
                        if (m.Length > 400 * 1024) return null;
                        return "data:image/" + (alpha ? "png" : "jpeg") + ";base64," + Convert.ToBase64String(m.ToArray());
                    }
                }
            }
        } catch (Exception x) { NoteLog.Say("notes: picture " + f + ": " + x.Message); return null; }
    }
}

/// Windows' notification database, read-only. Test mode can point it at a stand-in file and write that one (Put).
static class WpnDb {
    public static string Real { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "Windows", "Notifications", "wpndatabase.db"); } }
    public class Row { public long id, arrival, expiry; public string aumid, xml, tag, group; public bool suppress; }

    [DllImport("winsqlite3")] static extern int sqlite3_open_v2(byte[] file, out IntPtr db, int flags, IntPtr vfs);
    [DllImport("winsqlite3")] static extern int sqlite3_close(IntPtr db);
    [DllImport("winsqlite3")] static extern int sqlite3_busy_timeout(IntPtr db, int ms);
    [DllImport("winsqlite3")] static extern int sqlite3_prepare_v2(IntPtr db, byte[] sql, int n, out IntPtr st, IntPtr tail);
    [DllImport("winsqlite3")] static extern int sqlite3_step(IntPtr st);
    [DllImport("winsqlite3")] static extern int sqlite3_finalize(IntPtr st);
    [DllImport("winsqlite3")] static extern int sqlite3_bind_int64(IntPtr st, int i, long v);
    [DllImport("winsqlite3")] static extern int sqlite3_bind_text(IntPtr st, int i, byte[] v, int n, IntPtr destructor);
    [DllImport("winsqlite3")] static extern int sqlite3_bind_blob(IntPtr st, int i, byte[] v, int n, IntPtr destructor);
    [DllImport("winsqlite3")] static extern long sqlite3_column_int64(IntPtr st, int i);
    [DllImport("winsqlite3")] static extern IntPtr sqlite3_column_blob(IntPtr st, int i);
    [DllImport("winsqlite3")] static extern int sqlite3_column_bytes(IntPtr st, int i);
    [DllImport("winsqlite3")] static extern int sqlite3_column_type(IntPtr st, int i);
    [DllImport("winsqlite3")] static extern IntPtr sqlite3_errmsg(IntPtr db);
    const int ROW = 100, READONLY = 1, READWRITE = 2, CREATE = 4;
    static readonly IntPtr TRANSIENT = new IntPtr(-1);
    static byte[] Z(string s) { return Encoding.UTF8.GetBytes(s + "\0"); }

    const string SELECT = "select n.Id, n.Payload, n.ArrivalTime, n.ExpiryTime, n.Tag, n.[Group], h.PrimaryId, coalesce(t.SuppressPopup, 0) from Notification n join NotificationHandler h on n.HandlerId = h.RecordId left join TransientTable t on t.NotificationId = n.Id where n.Type = 'toast'";
    public static Row One(string file, long id) { return Read(file, SELECT + " and n.Id = ?", id).FirstOrDefault(); }
    public static List<Row> Toasts(string file) { return Read(file, SELECT + " order by n.ArrivalTime", null); }

    static List<Row> Read(string file, string sql, long? id) {
        var rows = new List<Row>(); if (!File.Exists(file)) return rows;
        IntPtr db; if (sqlite3_open_v2(Z(file), out db, READONLY, IntPtr.Zero) != 0) { sqlite3_close(db); throw new IOException("could not open Windows' notification list"); }
        try {
            sqlite3_busy_timeout(db, 600); IntPtr st;
            if (sqlite3_prepare_v2(db, Z(sql), -1, out st, IntPtr.Zero) != 0) throw new IOException("Windows' notification list: " + Marshal.PtrToStringAnsi(sqlite3_errmsg(db)));
            try {
                if (id.HasValue) sqlite3_bind_int64(st, 1, id.Value);
                while (sqlite3_step(st) == ROW) rows.Add(new Row { id = sqlite3_column_int64(st, 0), xml = Text(st, 1), arrival = Ms(sqlite3_column_int64(st, 2)), expiry = Ms(sqlite3_column_int64(st, 3)), tag = Text(st, 4), group = Text(st, 5), aumid = Text(st, 6), suppress = sqlite3_column_int64(st, 7) != 0 });
            } finally { sqlite3_finalize(st); }
        } finally { sqlite3_close(db); }
        return rows;
    }
    static string Text(IntPtr st, int i) { if (sqlite3_column_type(st, i) == 5 /* NULL */) return null; var p = sqlite3_column_blob(st, i); var n = sqlite3_column_bytes(st, i); if (p == IntPtr.Zero || n <= 0) return ""; var b = new byte[n]; Marshal.Copy(p, b, 0, n); return Encoding.UTF8.GetString(b).TrimEnd('\0'); }
    /// Windows' times there are FILETIMEs (100 ns steps since 1601).
    static long Ms(long ft) { try { return ft <= 0 ? 0 : new DateTimeOffset(DateTime.FromFileTimeUtc(ft)).ToUnixTimeMilliseconds(); } catch { return 0; } }

    /// Test mode only: a stand-in database with Windows' own tables (the ones read here), to read back as Windows' would be.
    public static void Put(string file, IEnumerable<Dictionary<string, object>> add, IEnumerable<long> drop) {
        Directory.CreateDirectory(Path.GetDirectoryName(file));
        IntPtr db; if (sqlite3_open_v2(Z(file), out db, READWRITE | CREATE, IntPtr.Zero) != 0) { sqlite3_close(db); throw new IOException("could not make the stand-in database"); }
        try {
            Run(db, "create table if not exists [NotificationHandler] ([RecordId] INTEGER PRIMARY KEY, [PrimaryId] TEXT NOT NULL COLLATE NOCASE, [HandlerType] TEXT)", null);
            Run(db, "create table if not exists [Notification] ([Order] INTEGER NOT NULL PRIMARY KEY, [Id] INTEGER NOT NULL, [HandlerId] INTEGER, [Type] TEXT NOT NULL, [Payload] BLOB, [Tag] TEXT, [Group] TEXT, [ExpiryTime] INT64, [ArrivalTime] INT64, [PayloadType] TEXT NOT NULL, UNIQUE([Id]) ON CONFLICT REPLACE)", null);
            Run(db, "create table if not exists [TransientTable] ([NotificationId] INTEGER, [SuppressPopup] BOOLEAN DEFAULT 'FALSE', [Priority] INTEGER NOT NULL)", null);
            foreach (var r in add ?? new Dictionary<string, object>[0]) {
                var aumid = Q.S(r, "aumid"); var id = Q.L(r, "id");
                Run(db, "insert into NotificationHandler (PrimaryId, HandlerType) select ?, 'app:desktop' where not exists (select 1 from NotificationHandler where PrimaryId = ?)", new object[] { aumid, aumid });
                var t = r.ContainsKey("time") ? Q.L(r, "time") : DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                Run(db, "insert into Notification (Id, HandlerId, Type, Payload, Tag, [Group], ExpiryTime, ArrivalTime, PayloadType) values (?, (select RecordId from NotificationHandler where PrimaryId = ?), 'toast', ?, ?, ?, 0, ?, 'Xml')", new object[] { id, aumid, Encoding.UTF8.GetBytes(Q.S(r, "xml")), Q.S(r, "tag"), Q.S(r, "group"), DateTimeOffset.FromUnixTimeMilliseconds(t).UtcDateTime.ToFileTimeUtc() });
                if (Q.B(r, "silent")) Run(db, "insert into TransientTable (NotificationId, SuppressPopup, Priority) values (?, 1, 0)", new object[] { id });
            }
            foreach (var id in drop ?? new long[0]) Run(db, "delete from Notification where Id = ?", new object[] { id });
        } finally { sqlite3_close(db); }
    }
    static void Run(IntPtr db, string sql, object[] args) {
        IntPtr st; if (sqlite3_prepare_v2(db, Z(sql), -1, out st, IntPtr.Zero) != 0) throw new IOException(Marshal.PtrToStringAnsi(sqlite3_errmsg(db)));
        try {
            for (int i = 0; args != null && i < args.Length; i++) {
                var v = args[i];
                if (v is long) sqlite3_bind_int64(st, i + 1, (long)v);
                else if (v is byte[]) { var b = (byte[])v; sqlite3_bind_blob(st, i + 1, b, b.Length, TRANSIENT); }
                else { var b = Encoding.UTF8.GetBytes(Convert.ToString(v) ?? ""); sqlite3_bind_text(st, i + 1, b, b.Length, TRANSIENT); }
            }
            var rc = sqlite3_step(st); if (rc != 101 /* DONE */ && rc != ROW) throw new IOException(Marshal.PtrToStringAnsi(sqlite3_errmsg(db)));
        } finally { sqlite3_finalize(st); }
    }
}

/// When the listener can't be used at all: Windows' database is the list, read again whenever its files change (at most every
/// 2 seconds). Nothing can be removed from it (it is Windows' own): Dismiss hides a notification here instead (Notify.cs keeps them).
class DbSource : INoteSource {
    readonly string file; Thread t; volatile bool stop; readonly HashSet<long> known = new HashSet<long>(); string stamp;
    public DbSource(string file) { this.file = file; }
    public string Kind { get { return "database"; } }
    public bool Start(Action<Note> added, Action<long> removed) {
        if (!File.Exists(file)) return false;
        Look(added, removed, true);
        t = new Thread(() => { while (!stop) { Thread.Sleep(2000); if (!stop) try { Look(added, removed, false); } catch (Exception x) { NoteLog.Say("notes: database: " + x.Message); } } }) { IsBackground = true, Name = "notes: database" };
        t.Start(); return true;
    }
    string Stamp() { Func<string, string> s = f => { var i = new FileInfo(f); return i.Exists ? i.LastWriteTimeUtc.Ticks + ":" + i.Length : "-"; }; return s(file) + "|" + s(file + "-wal"); }
    void Look(Action<Note> added, Action<long> removed, bool first) {
        var now = Stamp(); if (!first && now == stamp) return; stamp = now;
        var rows = WpnDb.Toasts(file); var ids = new HashSet<long>(rows.Select(r => r.id));
        foreach (var r in rows) { if (known.Contains(r.id)) continue; known.Add(r.id); var n = FromRow(r); n.old = first; added(n); }
        foreach (var id in known.Where(i => !ids.Contains(i)).ToList()) { known.Remove(id); removed(id); }
    }
    public static Note FromRow(WpnDb.Row r) {
        var n = new Note { id = r.id, aumid = r.aumid, time = r.arrival, tag = r.tag, group = r.group, silent = r.suppress, source = "database" };
        try { NoteToast.Fill(n, r.xml, Pfn(r.aumid)); } catch (Exception x) { NoteLog.Say("notes: notification " + r.id + " could not be read: " + x.Message); }
        return n;
    }
    public static string Pfn(string aumid) { var i = (aumid ?? "").IndexOf('!'); return i > 0 && aumid.IndexOfAny(new[] { '\\', '/' }) < 0 ? aumid.Substring(0, i) : null; }
    public bool Remove(long id) { return false; }
    public void Stop() { stop = true; }
}
