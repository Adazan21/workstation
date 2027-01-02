// Files: what is in a folder or place. Real folders are read directly (fast: 2,000 files in a blink); everything else (inside a zip,
// the Recycle Bin, a network place) is read through Windows' own shell items, the way Explorer reads them. Named places:
//   this-pc       drives with their space, and your own folders
//   home          your own folders, pinned and frequent folders (Quick access) and recent files
//   recycle-bin   what was deleted: its name, where it came from, when
//   network       computers and shares on the network
// Thumbnails come one by one on a thread of their own, as files.thumb events, so a folder of photos never waits for its pictures.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

static class FilesList {
    const int MAX = 50000;
    public const string BIN = "::{645FF040-5081-101B-9F08-00AA002F954E}", NETWORK = "::{F02C1A0D-BE21-4350-88B0-7367FC96EF3C}", QUICK = "::{679f85cb-0220-4080-b29b-5540cc05aab6}";
    static readonly FXKey FileName = new FXKey("41CF5AE0-F75A-4806-BD87-59C7D9248EB9", 100); /* System.FileName: on a phone, the name with its extension even when the shown name hides it */
    static readonly Dictionary<string, string> types = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

    /// Your own folders, in the order Explorer shows them.
    public static readonly string[][] Mine = {
        new[] { "Desktop", "B4BFCC3A-DB2C-424C-B029-7FE99A87C641" }, new[] { "Downloads", "374DE290-123F-4565-9164-39C4925E467B" },
        new[] { "Documents", "FDD39AD0-238F-46AF-ADB4-6C85480369C7" }, new[] { "Pictures", "33E28130-4E1E-4676-835A-98395C3BC3BB" },
        new[] { "Music", "4BD8D571-6D19-48D3-BE97-422220080E43" }, new[] { "Videos", "18989B1D-99B5-455B-841C-AB7C74E4DDFC" },
    };

    /// What is at a place. q: path (a folder, file, shell: name...) or place (this-pc, home, recycle-bin, network).
    public static Dictionary<string, object> List(string path, string place) {
        if (place == "" && path != "") {
            var low = path.Trim().ToLowerInvariant(); if (low == "this-pc" || low == "home" || low == "recycle-bin" || low == "network") { place = low; path = ""; }
        }
        if (place == "") {
            var inner = InsideZip(path);
            if (inner != null) return Shell(inner, "zip", Path.GetFileName(inner.TrimEnd('\\')));
            var p = Places.Resolve(path);
            if (p.kind == "file") { var r = List(Path.GetDirectoryName(p.path) ?? p.path, ""); r["select"] = p.path; return r; }
            if (p.kind == "missing") return new Dictionary<string, object> { { "kind", "missing" }, { "path", p.path }, { "name", p.name }, { "near", Nearest(p.path) } };
            if (p.kind == "zip") return Shell(p.path, "zip", p.name);
            if (p.kind == "place") {
                if (p.place == "device") return Device(p.path, p.name); /* a phone or camera, or a folder on one */
                if (p.files && p.place != "other") { place = p.place; }
                else return new Dictionary<string, object> { { "kind", "place" }, { "place", p.place }, { "path", p.path }, { "name", p.name }, { "files", false } };
            } else return Folder(p.path);
        }
        switch (place) {
            case "this-pc": return ThisPC();
            case "home": return Home();
            case "recycle-bin": return Bin();
            case "network": { var r = Shell(NETWORK, "place", "Network"); r["place"] = "network"; return r; }
        }
        throw new ArgumentException("Files does not know the place " + place);
    }

    /// "C:\a.zip\inside\deeper" (or the zip itself): the path inside a zip, when its zip file is really there.
    static string InsideZip(string path) {
        var s = Places.Clean(path); var i = s.IndexOf(".zip\\", StringComparison.OrdinalIgnoreCase);
        while (i > 0) { var zip = s.Substring(0, i + 4); if (File.Exists(zip)) return s.TrimEnd('\\'); i = s.IndexOf(".zip\\", i + 5, StringComparison.OrdinalIgnoreCase); }
        return null;
    }

    /// The closest folder above a missing one that is still there: where "go up" leads.
    static string Nearest(string p) {
        try { var d = Path.GetDirectoryName(p.TrimEnd('\\')); while (!string.IsNullOrEmpty(d)) { if (Directory.Exists(d)) return d; d = Path.GetDirectoryName(d); } } catch { }
        return null;
    }

    public static long Ms(DateTime utc) { return (long)(utc - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds; }

    /// Windows' name for a kind of file ("Text Document"), once per extension.
    public static string TypeOf(string name, bool dir) {
        if (dir) return "File folder";
        var ext = Path.GetExtension(name); var key = ext == "" ? "." : ext; string t;
        lock (types) if (types.TryGetValue(key, out t)) return t;
        var fi = new FXFileInfo(); FX.SHGetFileInfo(ext == "" ? "file" : "file" + ext, 0x80 /* FILE_ATTRIBUTE_NORMAL */, ref fi, (uint)Marshal.SizeOf(fi), 0x400 | 0x10 /* SHGFI_TYPENAME | SHGFI_USEFILEATTRIBUTES */);
        t = string.IsNullOrEmpty(fi.type) ? (ext == "" ? "File" : ext.TrimStart('.').ToUpperInvariant() + " File") : fi.type;
        lock (types) types[key] = t; return t;
    }

    /// A real folder: read directly. Hidden and system items are marked (the page shows them when asked).
    static Dictionary<string, object> Folder(string dir) {
        var items = new List<object>(); bool cut = false;
        try {
            foreach (var f in new DirectoryInfo(dir).EnumerateFileSystemInfos()) {
                if (items.Count >= MAX) { cut = true; break; }
                FileAttributes a; try { a = f.Attributes; } catch { continue; }
                bool isDir = (a & FileAttributes.Directory) != 0; long size = 0; try { if (!isDir) size = ((FileInfo)f).Length; } catch { }
                long at = 0; try { at = Ms(f.LastWriteTimeUtc); } catch { }
                var ext = isDir ? "" : Path.GetExtension(f.Name).ToLowerInvariant();
                items.Add(new Dictionary<string, object> {
                    { "name", f.Name }, { "path", f.FullName }, { "dir", isDir }, { "size", size }, { "at", at }, { "type", TypeOf(f.Name, isDir) }, { "ext", ext },
                    { "hidden", (a & FileAttributes.Hidden) != 0 }, { "system", (a & FileAttributes.System) != 0 && (a & FileAttributes.Hidden) != 0 },
                    { "link", ext == ".lnk" || ext == ".url" }, { "zip", ext == ".zip" },
                });
            }
        } catch (UnauthorizedAccessException) { return Refused(dir, "Windows does not let you look in this folder."); }
        catch (DirectoryNotFoundException) { return new Dictionary<string, object> { { "kind", "missing" }, { "path", dir }, { "name", Path.GetFileName(dir.TrimEnd('\\')) }, { "near", Nearest(dir) } }; }
        catch (IOException x) { return Refused(dir, x.Message.Trim()); }
        var r = new Dictionary<string, object> { { "kind", "folder" }, { "path", dir }, { "name", Display(dir) }, { "items", items }, { "up", Up(dir) }, { "cut", cut } };
        r["crumbs"] = Crumbs(dir); return r;
    }

    static Dictionary<string, object> Refused(string dir, string why) {
        return new Dictionary<string, object> { { "kind", "folder" }, { "path", dir }, { "name", Display(dir) }, { "items", new object[0] }, { "up", Up(dir) }, { "crumbs", Crumbs(dir) }, { "error", why } };
    }

    static string Display(string dir) { var n = Path.GetFileName(dir.TrimEnd('\\')); return string.IsNullOrEmpty(n) ? Drive(dir) : n; }
    static string Up(string dir) {
        if (dir.StartsWith(@"\\")) { var parts = dir.TrimEnd('\\').Substring(2).Split('\\'); return parts.Length <= 1 ? "network" : parts.Length == 2 ? @"\\" + parts[0] : Path.GetDirectoryName(dir.TrimEnd('\\')); }
        var p = Path.GetDirectoryName(dir.TrimEnd('\\') + (dir.Length <= 3 ? "\\" : "")); return string.IsNullOrEmpty(p) || p == dir ? "this-pc" : p;
    }

    /// The steps of the address: This PC > Local Disk (C:) > Users > ... (a network path starts at Network).
    static List<object> Crumbs(string dir) {
        var l = new List<object>();
        if (dir.StartsWith(@"\\")) {
            l.Add(new { name = "Network", path = "network" }); var parts = dir.TrimEnd('\\').Substring(2).Split('\\'); var at = @"\\";
            for (int i = 0; i < parts.Length; i++) { at += (i == 0 ? "" : "\\") + parts[i]; l.Add(new { name = parts[i], path = at }); }
            return l;
        }
        l.Add(new { name = "This PC", path = "this-pc" });
        var root = Path.GetPathRoot(dir) ?? dir; l.Add(new { name = Drive(root), path = root });
        var rest = dir.Substring(root.Length).Split(new[] { '\\' }, StringSplitOptions.RemoveEmptyEntries); var cur = root;
        foreach (var s in rest) { cur = Path.Combine(cur, s); l.Add(new { name = s, path = cur }); }
        return l;
    }

    /// "Local Disk (C:)", "USB stick (E:)": the name Windows shows for a drive.
    public static string Drive(string root) {
        var fi = new FXFileInfo(); FX.SHGetFileInfo(root, 0, ref fi, (uint)Marshal.SizeOf(fi), 0x200 /* SHGFI_DISPLAYNAME */);
        return string.IsNullOrEmpty(fi.name) ? root.TrimEnd('\\') : fi.name;
    }

    /// One drive: its name, kind and space. A drive that is slow to answer (a sleeping network drive) is shown without space.
    static object DriveRow(string root) {
        uint kind = FX.GetDriveType(root); string k = kind == 2 ? "removable" : kind == 3 ? "fixed" : kind == 4 ? "network" : kind == 5 ? "cd" : kind == 6 ? "ram" : "other";
        ulong free = 0, total = 0; bool ready = false;
        var t = new Thread(() => { ulong f, tt, tf; var old = FX.SetErrorMode(1); try { if (FX.GetDiskFreeSpaceEx(root, out f, out tt, out tf)) { free = f; total = tt; ready = true; } } finally { FX.SetErrorMode(old); } }) { IsBackground = true };
        t.Start(); t.Join(1500);
        return new Dictionary<string, object> { { "name", Drive(root) }, { "path", root }, { "dir", true }, { "drive", new { kind = k, free, total, ready } }, { "type", kind == 3 ? "Local Disk" : kind == 2 ? "Removable Disk" : kind == 4 ? "Network Drive" : kind == 5 ? "CD Drive" : "Drive" }, { "size", 0L }, { "at", 0L } };
    }

    public static List<object> Drives() {
        var l = new List<object>(); foreach (var d in Environment.GetLogicalDrives()) l.Add(DriveRow(d)); return l;
    }

    public static List<object> MyFolders() {
        var l = new List<object>();
        foreach (var m in Mine) { var p = FX.Known(m[1]); if (p != null && Directory.Exists(p)) l.Add(new Dictionary<string, object> { { "name", m[0] }, { "path", p }, { "dir", true }, { "mine", m[0].ToLowerInvariant() }, { "type", "Your folder" }, { "size", 0L }, { "at", 0L } }); }
        return l;
    }

    public const string PC = "::{20D04FE0-3AEA-1069-A2D8-08002B30309D}";
    /// Phones, cameras and other portable devices: This PC's own items with no drive letter and no folder on disk (MTP/WPD devices, and
    /// cameras Windows reads through its still-image service). Each is a shell item Files browses like a folder.
    public static List<object> Devices() {
        var l = new List<object>();
        try {
            var pc = FX.Item("shell:" + PC); if (pc == null) return l;
            foreach (var c in FX.Children(pc, 200)) {
                if (FX.Name(c, FX.SIGDN_FILESYSPATH) != null) continue; /* drives and your folders: listed already */
                var parse = FX.Name(c, FX.SIGDN_DESKTOPABSOLUTEPARSING); if (parse == null || parse.IndexOf("\\\\?\\", StringComparison.Ordinal) < 0) continue; /* only devices have a device path in their name */
                var name = FX.Name(c, FX.SIGDN_NORMALDISPLAY) ?? "Device"; var kind = DeviceKind(parse, name);
                l.Add(new Dictionary<string, object> { { "name", name }, { "path", parse }, { "dir", true }, { "device", new { kind } }, { "type", kind == "phone" ? "Phone" : kind == "camera" ? "Camera" : "Portable device" }, { "virtual", true }, { "size", 0L }, { "at", 0L } });
            }
        } catch (Exception x) { Core.Log("files: devices could not be read: " + x.Message); }
        return l;
    }
    /// What kind of device a device path names: a camera (Windows' still-image class), a phone (a media device that sounds like one, or
    /// any MTP device: nowadays nearly always a phone), or just a device.
    public static string DeviceKind(string parse, string name) {
        var p = parse.ToLowerInvariant();
        if (p.Contains("{6bdd1fc6-810f-11d0-bec7-08002be2092f}") || System.Text.RegularExpressions.Regex.IsMatch(name, "camera|canon|nikon|sony a|eos|gopro|fujifilm|olympus|lumix", System.Text.RegularExpressions.RegexOptions.IgnoreCase)) return "camera";
        if (System.Text.RegularExpressions.Regex.IsMatch(name, "phone|android|galaxy|pixel|xiaomi|redmi|oneplus|huawei|motorola|moto |nokia|oppo|vivo|realme|ipad|tablet", System.Text.RegularExpressions.RegexOptions.IgnoreCase) || p.Contains("{6ac27878-a6fa-4155-ba85-f98f491d4f33}") || p.Contains("mtp")) return "phone";
        return "device";
    }

    /// A phone, a camera, or a folder on one: read through Windows' shell items. Its address steps go from This PC through the device.
    static Dictionary<string, object> Device(string path, string name) {
        var r = Shell(path, "device", name); if ((string)r["kind"] != "device") return r;
        var chain = new List<object>(); var it = FX.Item(path); string up = "this-pc";
        for (int i = 0; it != null && i < 40; i++) {
            var parse = FX.Name(it, FX.SIGDN_DESKTOPABSOLUTEPARSING); if (parse == null || parse.Equals(PC, StringComparison.OrdinalIgnoreCase) || parse.IndexOf("\\\\?\\", StringComparison.Ordinal) < 0) break;
            chain.Insert(0, new { name = FX.Name(it, FX.SIGDN_NORMALDISPLAY) ?? parse, path = parse }); if (i == 1) up = parse;
            IShellItem p; if (it.GetParent(out p) != 0) break; it = p;
        }
        chain.Insert(0, new { name = "This PC", path = "this-pc" }); r["crumbs"] = chain; r["up"] = up;
        return r;
    }

    static Dictionary<string, object> ThisPC() {
        var items = new List<object>(); items.AddRange(MyFolders()); items.AddRange(Drives()); items.AddRange(Devices());
        return new Dictionary<string, object> { { "kind", "place" }, { "place", "this-pc" }, { "path", "this-pc" }, { "name", "This PC" }, { "items", items }, { "crumbs", new object[] { new { name = "This PC", path = "this-pc" } } } };
    }

    /// Home: your own folders, then Quick access (pinned and frequent folders, read from Windows), then recent files.
    static Dictionary<string, object> Home() {
        var items = new List<object>(); var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (Dictionary<string, object> m in MyFolders()) { m["group"] = "folders"; items.Add(m); seen.Add((string)m["path"]); }
        try {
            var q = FX.Item("shell:" + QUICK);
            if (q != null) foreach (var c in FX.Children(q, 60)) {
                var fs = FX.Name(c, FX.SIGDN_FILESYSPATH); if (fs == null || !Directory.Exists(fs) || !seen.Add(fs)) continue;
                items.Add(new Dictionary<string, object> { { "name", FX.Name(c, FX.SIGDN_NORMALDISPLAY) ?? Path.GetFileName(fs) }, { "path", fs }, { "dir", true }, { "group", "quick" }, { "type", "File folder" }, { "size", 0L }, { "at", 0L } });
            }
        } catch (Exception x) { Core.Log("files: Quick access could not be read: " + x.Message); }
        foreach (var r in Recent(30)) items.Add(r);
        return new Dictionary<string, object> { { "kind", "place" }, { "place", "home" }, { "path", "home" }, { "name", "Home" }, { "items", items }, { "crumbs", new object[] { new { name = "Home", path = "home" } } } };
    }

    /// Recent files, newest first, from Windows' own Recent folder (its shortcuts lead to the files). Missing ones are left out.
    static List<object> Recent(int max) {
        var l = new List<object>(); var dir = Environment.GetFolderPath(Environment.SpecialFolder.Recent); if (!Directory.Exists(dir)) return l;
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var f in new DirectoryInfo(dir).EnumerateFiles("*.lnk").OrderByDescending(f => f.LastWriteTimeUtc).Take(max * 3)) {
            if (l.Count >= max) break;
            var t = LinkTarget(f.FullName); if (t == null || !File.Exists(t) || !seen.Add(t)) continue;
            long size = 0; try { size = new FileInfo(t).Length; } catch { }
            l.Add(new Dictionary<string, object> { { "name", Path.GetFileName(t) }, { "path", t }, { "dir", false }, { "size", size }, { "at", Ms(f.LastWriteTimeUtc) }, { "type", TypeOf(t, false) }, { "ext", Path.GetExtension(t).ToLowerInvariant() }, { "group", "recent" }, { "where", Path.GetDirectoryName(t) } });
        }
        return l;
    }

    /// Where a shortcut (.lnk) leads, read by Windows' own shortcut reader. Null if it leads nowhere on disk.
    public static string LinkTarget(string lnk) {
        try {
            var l = (IShellLinkW)new FXShellLink(); ((System.Runtime.InteropServices.ComTypes.IPersistFile)l).Load(lnk, 0);
            var buf = Marshal.AllocCoTaskMem(2 * 1024); try { if (l.GetPath(buf, 1024, IntPtr.Zero, 0) != 0) return null; var s = Marshal.PtrToStringUni(buf); return string.IsNullOrEmpty(s) ? null : s; } finally { Marshal.FreeCoTaskMem(buf); }
        } catch { return null; }
    }

    /// The Recycle Bin: each item's name, where it was, when it was deleted. Its path is the bin's own, for restore and delete.
    static Dictionary<string, object> Bin() {
        var items = new List<object>(); var bin = FX.Item("shell:" + BIN);
        if (bin != null) foreach (var c in FX.Children(bin, MAX)) {
            var name = FX.Name(c, FX.SIGDN_NORMALDISPLAY); var at = FX.Name(c, FX.SIGDN_DESKTOPABSOLUTEPARSING); var fs = FX.Name(c, FX.SIGDN_FILESYSPATH);
            bool dir = (FX.Attrs(c, FX.SFGAO_FOLDER | FX.SFGAO_STREAM) & (FX.SFGAO_FOLDER | FX.SFGAO_STREAM)) == FX.SFGAO_FOLDER;
            var from = FX.Text(c, FX.DeletedFrom); var was = Original(fs); if (was != null) { name = Path.GetFileName(was); from = Path.GetDirectoryName(was) ?? from; } /* its full name, with the extension Windows may hide */
            items.Add(new Dictionary<string, object> { { "name", name }, { "path", at }, { "file", fs }, { "dir", dir }, { "size", (long)(FX.U64(c, FX.Size) ?? 0) }, { "at", FX.Time(c, FX.DateDeleted) ?? 0 }, { "from", from }, { "type", FX.Text(c, FX.TypeText) ?? TypeOf(name ?? "", dir) }, { "ext", dir ? "" : Path.GetExtension(name ?? "").ToLowerInvariant() }, { "binned", true } });
        }
        var info = new FXBinInfo { cbSize = Marshal.SizeOf(typeof(FXBinInfo)) }; FX.SHQueryRecycleBin(null, ref info);
        return new Dictionary<string, object> { { "kind", "place" }, { "place", "recycle-bin" }, { "path", "recycle-bin" }, { "name", "Recycle Bin" }, { "items", items }, { "total", info.size }, { "crumbs", new object[] { new { name = "Recycle Bin", path = "recycle-bin" } } } };
    }

    /// Where a Recycle Bin item was, from Windows' own note about it (the $I file beside its $R file): the full original path.
    static string Original(string r) {
        try {
            if (r == null) return null; var n = Path.GetFileName(r); if (!n.StartsWith("$R", StringComparison.OrdinalIgnoreCase)) return null;
            var i = Path.Combine(Path.GetDirectoryName(r), "$I" + n.Substring(2)); if (!File.Exists(i)) return null; var b = File.ReadAllBytes(i); if (b.Length < 28) return null;
            var v = BitConverter.ToInt64(b, 0); string s;
            if (v == 2) { var len = BitConverter.ToInt32(b, 24); s = Encoding.Unicode.GetString(b, 28, Math.Min(len * 2, b.Length - 28)); } else s = Encoding.Unicode.GetString(b, 24, Math.Min(520, b.Length - 24));
            s = s.TrimEnd('\0'); return s.Length > 2 ? s : null;
        } catch { return null; }
    }

    /// Any folder-like place, through Windows' shell items: inside a zip, the network, a computer's shares.
    static Dictionary<string, object> Shell(string path, string kind, string name) {
        var it = FX.Item(path); if (it == null) return new Dictionary<string, object> { { "kind", "missing" }, { "path", path }, { "name", name }, { "near", Nearest(path) } };
        var items = new List<object>();
        foreach (var c in FX.Children(it, MAX)) {
            var a = FX.Attrs(c, FX.SFGAO_FOLDER | FX.SFGAO_STREAM | FX.SFGAO_HIDDEN); var n = FX.Name(c, FX.SIGDN_NORMALDISPLAY) ?? "";
            var parse = FX.Name(c, FX.SIGDN_DESKTOPABSOLUTEPARSING); bool dir = (a & FX.SFGAO_FOLDER) != 0 && (a & FX.SFGAO_STREAM) == 0;
            var file = kind == "device" ? (dir ? n : FX.Text(c, FileName) ?? n) : FX.Name(c, FX.SIGDN_PARENTRELATIVEPARSING) ?? n; if (kind == "zip" && !file.StartsWith("::")) n = file; /* inside a zip: its real name, extension and all (on a phone the parsing name is only a number: its shown name has the extension) */
            items.Add(new Dictionary<string, object> { { "name", n }, { "path", parse }, { "dir", dir }, { "size", (long)(FX.U64(c, FX.Size) ?? 0) }, { "at", FX.Time(c, FX.Modified) ?? 0 }, { "type", FX.Text(c, FX.TypeText) ?? TypeOf(file, dir) }, { "ext", dir ? "" : Path.GetExtension(file).ToLowerInvariant() }, { "hidden", (a & FX.SFGAO_HIDDEN) != 0 }, { "virtual", true } });
        }
        var r = new Dictionary<string, object> { { "kind", kind }, { "path", path }, { "name", name ?? FX.Name(it, FX.SIGDN_NORMALDISPLAY) }, { "items", items } };
        if (kind == "zip") {
            var zipAt = path.IndexOf(".zip", StringComparison.OrdinalIgnoreCase) + 4; var zip = path.Substring(0, zipAt);
            var cr = Crumbs(Path.GetDirectoryName(zip) ?? zip); var cur = zip; cr.Add(new { name = Path.GetFileName(zip), path = zip });
            foreach (var s in path.Substring(zipAt).Split(new[] { '\\' }, StringSplitOptions.RemoveEmptyEntries)) { cur += "\\" + s; cr.Add(new { name = s, path = cur }); }
            r["crumbs"] = cr; r["up"] = path.Length > zipAt ? Path.GetDirectoryName(path) : Path.GetDirectoryName(zip);
        } else r["crumbs"] = new object[] { new { name = r["name"], path } };
        return r;
    }
}

/// Thumbnails and icons, made one at a time on their own thread, newest request first (what you scrolled to comes before what you
/// scrolled past). Each is sent as files.thumb {path, size, img}. Plain kinds of file (text, code...) share one icon per extension.
class FilesThumbs {
    readonly Action<string, object> say; readonly List<KeyValuePair<string, int>> todo = new List<KeyValuePair<string, int>>(); readonly object gate = new object();
    readonly Dictionary<string, string> byExt = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    static readonly HashSet<string> own = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".exe", ".lnk", ".ico", ".url", ".msi", ".cur", ".ani", ".appref-ms", ".cpl", ".scr", ".dll", ".zip" };
    public int Made { get; private set; }

    public FilesThumbs(Action<string, object> say) {
        this.say = say;
        var t = new Thread(Work) { IsBackground = true, Name = "files thumbnails" }; t.SetApartmentState(ApartmentState.STA); t.Start();
    }

    public int Ask(IEnumerable<string> paths, int size) {
        int n = 0; size = Math.Max(16, Math.Min(256, size));
        lock (gate) { foreach (var p in paths.Reverse()) { if (string.IsNullOrEmpty(p)) continue; todo.RemoveAll(x => x.Key == p && x.Value == size); todo.Add(new KeyValuePair<string, int>(p, size)); n++; } if (todo.Count > 2000) todo.RemoveRange(0, todo.Count - 2000); Monitor.Pulse(gate); }
        return n;
    }

    void Work() {
        while (true) {
            KeyValuePair<string, int> next;
            lock (gate) { while (todo.Count == 0) Monitor.Wait(gate); next = todo[todo.Count - 1]; todo.RemoveAt(todo.Count - 1); }
            string img = null; bool thumb = false; try { img = Make(next.Key, next.Value, out thumb); } catch { }
            Made++; say("files.thumb", new { path = next.Key, size = next.Value, img, thumb }); /* thumb: the file's own picture (a photo, a video's frame, a page); else the icon Windows shows for it, which Files only uses where it has no drawing of its own */
        }
    }

    /// A photo, video or document gets its own thumbnail; anything else the icon Windows shows for it.
    string Make(string path, int size, out bool thumb) {
        thumb = false; bool dir = Directory.Exists(path), drive = dir && path.TrimEnd('\\').Length <= 2; var ext = dir ? "" : Path.GetExtension(path); var shared = !dir && File.Exists(path) && !own.Contains(ext);
        var it = FX.Item(path) as IShellItemImageFactory; if (it == null) return null;
        IntPtr h;
        if (!dir && it.GetImage(new FXSize { cx = size, cy = size }, 0x8 /* SIIGBF_THUMBNAILONLY */, out h) == 0 && h != IntPtr.Zero) { thumb = true; try { return FX.Png(h); } finally { FX.DeleteObject(h); } }
        var key = (dir ? "<folder>" : ext) + "|" + size; string got;
        if ((shared || dir && !drive) && byExt.TryGetValue(key, out got)) return got; /* a drive has its own picture, not the folder one */
        if (it.GetImage(new FXSize { cx = size, cy = size }, 0x4 /* SIIGBF_ICONONLY */, out h) != 0 || h == IntPtr.Zero) return null;
        try { var png = FX.Png(h); if ((shared || dir && !drive && !File.Exists(Path.Combine(path, "desktop.ini"))) && png != null) byExt[key] = png; return png; } finally { FX.DeleteObject(h); }
    }
}
