// Files: the preview pane's side. One request says what something is and shows it:
//   files.preview {path, size}  → {kind, img, text, lines, cut, details: [{label, value}]}
//     kind     picture, video, music, text, pdf, doc, folder, app or other
//     img      a PNG up to size pixels on its long side, made by Windows' own thumbnail makers (IShellItemImageFactory): the photo itself, a
//              film's first frame, a PDF's or an Office file's first page where a maker for it is installed, otherwise the item's icon
//     text     the start of a text or code file (64 KB, 400 lines at most), read as UTF-8 or UTF-16; null for anything else
//     details  in plain words: Kind, Size, Changed, Made, and where Windows knows them Dimensions, Duration, Pages, Taken, Camera, Title,
//              Album; a folder says how many folders and files are in it
// Why not Windows' own live previews (IPreviewHandler, which draws an Office document or a PDF page by page): a preview handler draws into a
// window it is given, in the process that loads it. Our page lives in another process (the browser behind Workstation.exe), so a handler
// here could only draw into a window of the shell core's own laid over the page, kept in step with every scroll, resize and animation of
// the pane, and many handlers are 32-bit or crash their host. The thumbnail makers are the same providers (Office's, the PDF reader's) and
// draw into a picture instead, so the pane shows the first page and the details, and Open shows the rest in the file's own app.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;

static class FilesPreview {
    static readonly HashSet<string> TEXT = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".txt", ".md", ".csv", ".tsv", ".json", ".xml", ".html", ".htm", ".css", ".scss", ".less", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".cs", ".py", ".java", ".c", ".cpp", ".cc", ".h", ".hpp", ".go", ".rs", ".rb", ".php", ".log", ".ini", ".cfg", ".conf", ".yaml", ".yml", ".toml", ".sql", ".ps1", ".psm1", ".bat", ".cmd", ".sh", ".srt", ".vtt", ".tex", ".gd", ".lua", ".kt", ".swift", ".reg", ".env", ".gitignore", ".properties", ".svg", ".nfo", ".diff", ".patch", ".vb", ".fs", ".dart", ".vue", ".svelte", ".r", ".m", ".pl" };
    static readonly HashSet<string> PICTURE = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp", ".heic", ".heif", ".tif", ".tiff", ".raw", ".cr2", ".cr3", ".nef", ".arw", ".dng", ".ico", ".avif", ".jxl", ".jfif", ".psd" };
    static readonly HashSet<string> VIDEO = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".mp4", ".mkv", ".mov", ".avi", ".wmv", ".webm", ".m4v", ".flv", ".mpg", ".mpeg", ".3gp", ".ts", ".mts", ".m2ts", ".vob" };
    static readonly HashSet<string> MUSIC = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".mp3", ".wav", ".flac", ".aac", ".m4a", ".ogg", ".opus", ".wma", ".aiff", ".aif", ".mid", ".midi" };
    static readonly HashSet<string> DOC = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".doc", ".docx", ".odt", ".rtf", ".xls", ".xlsx", ".xlsm", ".ods", ".ppt", ".pptx", ".odp", ".epub", ".xps", ".one", ".pages", ".numbers", ".key" };
    static readonly HashSet<string> APP = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".exe", ".msi", ".msix", ".appx", ".lnk", ".url", ".bat", ".cmd", ".com", ".scr" };

    // the properties shown, by Windows' own keys
    static FXKey ImageW = new FXKey("6444048F-4C8B-11D1-8B70-080036B11A03", 3), ImageH = new FXKey("6444048F-4C8B-11D1-8B70-080036B11A03", 4),
        VideoW = new FXKey("64440491-4C8B-11D1-8B70-080036B11A03", 3), VideoH = new FXKey("64440491-4C8B-11D1-8B70-080036B11A03", 4),
        Duration = new FXKey("64440490-4C8B-11D1-8B70-080036B11A03", 3), Pages = new FXKey("F29F85E0-4FF9-1068-AB91-08002B27B3D9", 14),
        Title = new FXKey("F29F85E0-4FF9-1068-AB91-08002B27B3D9", 2), Album = new FXKey("56A3372E-CE9C-11D2-9F0E-006097C686F6", 4),
        Taken = new FXKey("14B81DA1-0135-4D31-96D9-6CBFC9671A99", 36867), Camera = new FXKey("14B81DA1-0135-4D31-96D9-6CBFC9671A99", 272),
        Created = new FXKey("B725F130-47EF-101A-A5F1-02608C9EEBAC", 15);

    static string Kind(string ext, bool dir) {
        if (dir) return "folder"; if (PICTURE.Contains(ext)) return "picture"; if (VIDEO.Contains(ext)) return "video"; if (MUSIC.Contains(ext)) return "music";
        if (ext.Equals(".pdf", StringComparison.OrdinalIgnoreCase)) return "pdf"; if (TEXT.Contains(ext)) return "text"; if (DOC.Contains(ext)) return "doc"; if (APP.Contains(ext)) return "app"; return "other";
    }
    static string When(long? ms) { if (ms == null || ms <= 0) return null; return new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddMilliseconds(ms.Value).ToLocalTime().ToString("d MMMM yyyy, HH:mm"); }
    static string Length(ulong hundredNs) { var s = TimeSpan.FromTicks((long)hundredNs); return s.TotalHours >= 1 ? ((int)s.TotalHours) + ":" + s.Minutes.ToString("00") + ":" + s.Seconds.ToString("00") : s.Minutes + ":" + s.Seconds.ToString("00"); }
    static uint? U32(IShellItem i, FXKey k) { var two = i as IShellItem2; uint v; return two != null && two.GetUInt32(ref k, out v) == 0 ? v : (uint?)null; }
    static int? I32(IShellItem i, FXKey k) { var two = i as IShellItem2; int v; return two != null && two.GetInt32(ref k, out v) == 0 ? v : (int?)null; }

    public static object Make(string path, int size) {
        if (string.IsNullOrEmpty(path)) throw new ArgumentException("say path");
        size = Math.Max(64, Math.Min(1600, size <= 0 ? 720 : size));
        var it = FilesOps.Resolve(path); if (it == null) throw new FileNotFoundException("That is no longer there.");
        var a = FX.Attrs(it, FX.SFGAO_FOLDER | FX.SFGAO_STREAM); bool real = File.Exists(path) || Directory.Exists(path);
        bool dir = real ? Directory.Exists(path) : (a & FX.SFGAO_FOLDER) != 0 && (a & FX.SFGAO_STREAM) == 0;
        var name = FX.Name(it, FX.SIGDN_PARENTRELATIVEPARSING) ?? FX.Name(it, FX.SIGDN_NORMALDISPLAY) ?? Path.GetFileName(path); var ext = dir ? "" : Path.GetExtension(name ?? "");
        if (ext.Equals(".zip", StringComparison.OrdinalIgnoreCase)) dir = false;
        var kind = Kind(ext, dir);
        var details = new List<object>(); Action<string, string> add = (l, v) => { if (!string.IsNullOrEmpty(v)) details.Add(new { label = l, value = v }); };
        add("Kind", FX.Text(it, FX.TypeText) ?? FilesList.TypeOf(name ?? "", dir));
        if (!dir) { var sz = real ? (ulong)new FileInfo(path).Length : FX.U64(it, FX.Size) ?? 0; add("Size", Human((long)sz) + (sz >= 1024 ? " (" + sz.ToString("N0") + " bytes)" : "")); }
        add("Changed", When(real ? (long)(File.GetLastWriteTimeUtc(path) - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds : FX.Time(it, FX.Modified)));
        add("Made", When(real ? (long)(File.GetCreationTimeUtc(path) - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds : FX.Time(it, Created)));
        var w = U32(it, ImageW) ?? U32(it, VideoW); var h = U32(it, ImageH) ?? U32(it, VideoH); if (w > 0 && h > 0) add("Dimensions", w + " × " + h);
        var d = FX.U64(it, Duration); if (d > 0) add("Duration", Length(d.Value));
        var pg = I32(it, Pages); if (pg > 0) add("Pages", pg.ToString());
        add("Taken", When(FX.Time(it, Taken))); add("Camera", FX.Text(it, Camera)); add("Title", FX.Text(it, Title)); add("Album", FX.Text(it, Album));
        if (dir) add("Items", Count(path, it));
        string text = null; int lines = 0; bool cut = false;
        if (kind == "text" && real) Text(path, out text, out lines, out cut);
        string img = null; bool thumb = false;
        if (kind != "text") img = Picture(it, size, kind == "folder" || kind == "app" || kind == "other", out thumb);
        return new Dictionary<string, object> { { "kind", kind }, { "name", name }, { "path", path }, { "img", img }, { "imgIs", img == null ? null : thumb ? "thumbnail" : "icon" }, { "text", text }, { "lines", lines }, { "cut", cut }, { "details", details } };
    }

    /// A thumbnail where Windows has a maker for this kind; else (or for folders, apps and the rest) the item's own icon.
    static string Picture(IShellItem it, int size, bool iconFirst, out bool thumb) {
        thumb = false; var f = it as IShellItemImageFactory; if (f == null) return null; IntPtr h;
        if (!iconFirst && f.GetImage(new FXSize { cx = size, cy = size }, 0x8 /* SIIGBF_THUMBNAILONLY */, out h) == 0 && h != IntPtr.Zero) { thumb = true; try { return FX.Png(h); } finally { FX.DeleteObject(h); } }
        var s = Math.Min(256, size);
        if (f.GetImage(new FXSize { cx = s, cy = s }, iconFirst ? 0x0 /* a folder's own picture of its insides where there is one */ : 0x4 /* SIIGBF_ICONONLY */, out h) == 0 && h != IntPtr.Zero) { try { return FX.Png(h); } finally { FX.DeleteObject(h); } }
        return null;
    }

    static void Text(string path, out string text, out int lines, out bool cut) {
        text = null; lines = 0; cut = false; byte[] b;
        using (var s = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) { b = new byte[(int)Math.Min(s.Length, 65536)]; int n = 0; while (n < b.Length) { int r = s.Read(b, n, b.Length - n); if (r <= 0) break; n += r; } cut = s.Length > b.Length; }
        string t;
        if (b.Length >= 2 && b[0] == 0xFF && b[1] == 0xFE) t = Encoding.Unicode.GetString(b, 2, (b.Length - 2) & ~1);
        else if (b.Length >= 2 && b[0] == 0xFE && b[1] == 0xFF) t = Encoding.BigEndianUnicode.GetString(b, 2, (b.Length - 2) & ~1);
        else { if (Array.IndexOf(b, (byte)0, 0, Math.Min(b.Length, 8192)) >= 0) return; /* binary after all */ int skip = b.Length >= 3 && b[0] == 0xEF && b[1] == 0xBB && b[2] == 0xBF ? 3 : 0; t = new UTF8Encoding(false, false).GetString(b, skip, b.Length - skip); }
        if (cut) { int last = t.LastIndexOf('\n'); if (last > 0) t = t.Substring(0, last); } /* never half a line (or half a letter) at the end */
        var all = t.Replace("\r\n", "\n").Split('\n'); lines = all.Length;
        if (all.Length > 400) { all = all.Take(400).ToArray(); cut = true; }
        text = string.Join("\n", all);
    }

    /// "12 folders, 340 files": counted directly for a real folder (stops at 10,000), by Windows' shell items for anything else.
    static string Count(string path, IShellItem it) {
        int dirs = 0, files = 0; bool more = false;
        try {
            if (Directory.Exists(path)) { foreach (var e in new DirectoryInfo(path).EnumerateFileSystemInfos()) { if (dirs + files >= 10000) { more = true; break; } if ((e.Attributes & FileAttributes.Directory) != 0) dirs++; else files++; } }
            else foreach (var c in FX.Children(it, 10001)) { if (dirs + files >= 10000) { more = true; break; } var a = FX.Attrs(c, FX.SFGAO_FOLDER | FX.SFGAO_STREAM); if ((a & FX.SFGAO_FOLDER) != 0 && (a & FX.SFGAO_STREAM) == 0) dirs++; else files++; }
        } catch (UnauthorizedAccessException) { return "Windows does not let you look in here"; } catch { }
        if (dirs + files == 0) return "Empty";
        var p = new List<string>(); if (dirs > 0) p.Add(dirs.ToString("N0") + (dirs == 1 ? " folder" : " folders")); if (files > 0) p.Add(files.ToString("N0") + (files == 1 ? " file" : " files"));
        return string.Join(", ", p) + (more ? " or more" : "");
    }
    static string Human(long b) { string[] u = { "bytes", "KB", "MB", "GB", "TB" }; double v = b; int i = 0; while (v >= 1024 && i < 4) { v /= 1024; i++; } return (i == 0 ? ((long)v).ToString() : v.ToString(v < 10 ? "0.#" : "0")) + " " + u[i]; }
}
