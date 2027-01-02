// Files: search, as you type, over our own index of every name on your drives (FilesIndex.cs). Answers in a few milliseconds for a
// whole PC, because it never asks the disk: every drive's names sit in memory as one block of bytes, read by every core at once.
//   files.search {q, in, kind, date, all, max, who}   → {id, items, total, ms, parsed, index} (or, where the index does not reach: a
//                                                       network folder, a USB stick, inside a zip, {streaming} and files.found events)
//   files.search.stop {search: id}                     a streamed search (a folder walk, or a look inside files) stops
//   files.index / files.index.status / files.index.stop   (checks) build an index of a folder of their own; how it is going
//   files.used {path}                                  something was opened: it comes first in searches from now on
// How a name matches, best first: the exact name; the name starts with what you typed; every word starts a word of the name ("rep pro"
// finds "Project Report"); initials or a short form ("prj rep" finds "Project Report", "vsc" finds "Visual Studio Code"); anywhere in the
// name; one or two letters wrong ("reciept" finds "receipt"). Among equals: what you opened lately and often, what changed lately, your
// own folders, then the rest; Windows' own folders, AppData, node_modules and the like only when asked (all:) or nothing else matches.
// Filters, typed or tapped: kind:pictures|videos|music|docs|folders|zips|apps|code, ext:pdf (or *.pdf), size:>100MB, size:<1MB, size:big,
// date:today|yesterday|week|lastweek|month|lastmonth|year|2025|2025-03, in:Downloads (or any folder), all: (system folders too),
// inside:"words" (looks inside text files: this folder only, or where asked). Plain sentences work too: "the pdf I downloaded last week
// about taxes" is ext:pdf in:Downloads date:lastweek and the word "taxes" (each part shows as a chip the page can take away).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

/// Matching names as bytes: fast, with no copies.
static class FXMatch {
    public static readonly byte[] Fold = new byte[256];
    static FXMatch() { for (int i = 0; i < 256; i++) Fold[i] = (byte)(i >= 'A' && i <= 'Z' ? i + 32 : i); }
    static bool Sep(byte c) { return c == ' ' || c == '-' || c == '_' || c == '.' || c == '(' || c == ')' || c == '[' || c == ']' || c == ',' || c == '+' || c == '&' || c == '\'' || c == '#' || c == '@' || c == '!' || c == '{' || c == '}' || c == '~'; }
    /// Whether a word of the name starts at p: the start, after a space or mark, a capital after a small letter (camelCase), a digit after a letter.
    public static bool StartAt(byte[] b, int s, int p) {
        if (p == s) return true; byte a = b[p - 1], c = b[p]; if (Sep(a)) return true;
        if (a >= 'a' && a <= 'z' && c >= 'A' && c <= 'Z') return true;
        bool ad = a >= '0' && a <= '9', cd = c >= '0' && c <= '9'; return ad != cd && (ad || cd) && (a < 0x80 && c < 0x80);
    }
    public static int Find(byte[] b, int s, int e, byte[] w, int from) {
        int L = w.Length; if (L == 0) return from; byte f = w[0]; int last = e - L;
        for (int p = from; p <= last; p++) {
            if (Fold[b[p]] != f) continue; int k = 1; while (k < L && Fold[b[p + k]] == w[k]) k++; if (k == L) return p;
        }
        return -1;
    }
    /// Find for a piece of a word (no copy made).
    static int FindPart(byte[] b, int s, int e, byte[] w, int a, int L) {
        byte f = w[a]; int last = e - L;
        for (int p = s; p <= last; p++) { if (Fold[b[p]] != f) continue; int k = 1; while (k < L && Fold[b[p + k]] == w[a + k]) k++; if (k == L) return p; }
        return -1;
    }
    /// Either the word's letters start the name's words one after another (initials), or they are all inside one word of the name, in
    /// order, from its start (a short form of up to 6 letters). Never letters picked from all over a long name.
    public static bool Short(byte[] b, int s, int e, byte[] w) {
        if (w.Length < 2) return false;
        { int k = 0; for (int p = s; p < e && k < w.Length; p++) if (StartAt(b, s, p) && !Sep(b[p]) && Fold[b[p]] == w[k]) k++; if (k == w.Length) return true; }
        if (w.Length > 6) return false;
        for (int p = s; p < e; p++) {
            if (Fold[b[p]] != w[0] || !StartAt(b, s, p)) continue;
            int k = 1; for (int q = p + 1; q < e && k < w.Length && !Sep(b[q]) && !(q > p + 1 && StartAt(b, s, q) && b[q] >= 'A' && b[q] <= 'Z'); q++) if (Fold[b[q]] == w[k]) k++;
            if (k == w.Length) return true;
        }
        return false;
    }
    /// One or two letters wrong, missing or extra (two for long words): Sellers' edit distance against any part of the name. Only names that
    /// hold some piece of the word exactly are tried (if one letter is wrong, the half without it is there whole), so this stays quick.
    public static bool Near(byte[] b, int s, int e, byte[] w, int[] row) {
        int L = w.Length; if (L < 4 || L > 60 || e - s < L - (L >= 8 ? 2 : 1)) return false; bool digits = true; foreach (var x in w) if (x < (byte)'0' || x > (byte)'9') { digits = false; break; } if (digits) return false; /* a number is meant exactly */ int k = L >= 8 ? 2 : 1, piece = L / (k + 1); bool any = false;
        for (int i = 0; i <= k && !any; i++) { int a = i * piece, n = i == k ? L - a : piece; if (n < 2) continue; if (FindPart(b, s, e, w, a, n) >= 0) any = true; }
        if (!any) return false;
        /* three columns of the table, turned round as the name is read: two letters swapped ("ie" for "ei") count as one mistake */
        int a0 = 0, a1 = 64, a2 = 128, prev = -1;
        for (int i = 0; i <= L; i++) { row[a0 + i] = i; row[a1 + i] = i; }
        for (int p = s; p < e; p++) {
            int c = Fold[b[p]]; row[a2] = 0;
            for (int i = 1; i <= L; i++) {
                int v = Math.Min(Math.Min(row[a1 + i] + 1, row[a2 + i - 1] + 1), row[a1 + i - 1] + (w[i - 1] == c ? 0 : 1));
                if (i > 1 && prev >= 0 && w[i - 1] == prev && w[i - 2] == c) v = Math.Min(v, row[a0 + i - 2] + 1);
                row[a2 + i] = v;
            }
            if (row[a2 + L] <= k) return true;
            int t = a0; a0 = a1; a1 = a2; a2 = t; prev = c;
        }
        return false;
    }
}

/// What was asked, read from what was typed (and the page's taps).
class FXQuery {
    public List<string> Words = new List<string>(); public List<byte[]> W = new List<byte[]>(); public byte[] Full = new byte[0];
    public List<byte[]> Exts; public bool DirOnly, FilesOnly, All, Smart; public long MinSize = -1, MaxSize = -1; public int FromMin = int.MinValue, ToMin = int.MaxValue;
    public string In, Inside, Kind, Date, Size, ExtWord; public List<object> Chips = new List<object>();
    public string Raw;

    public static readonly Dictionary<string, string[]> KINDS = new Dictionary<string, string[]> {
        { "pictures", "jpg jpeg png gif bmp webp heic heif tif tiff raw cr2 cr3 nef arw dng orf rw2 svg ico avif jxl psd jfif".Split(' ') },
        { "videos", "mp4 mkv mov avi wmv webm m4v flv mpg mpeg 3gp ts mts m2ts vob".Split(' ') },
        { "music", "mp3 wav flac aac m4a ogg opus wma aiff aif alac mid midi".Split(' ') },
        { "docs", "pdf doc docx odt rtf txt md xls xlsx xlsm ods csv ppt pptx odp pages numbers key epub one xps tex".Split(' ') },
        { "zips", "zip rar 7z tar gz tgz bz2 xz cab iso".Split(' ') },
        { "apps", "exe msi msix msixbundle appx appxbundle lnk bat cmd ps1".Split(' ') },
        { "code", "js mjs cjs ts tsx jsx cs py java c cpp cc h hpp go rs rb php html htm css scss json xml yml yaml toml sh sql kt swift lua gd ipynb".Split(' ') },
    };
    static readonly Dictionary<string, string> KINDWORD = new Dictionary<string, string> {
        { "picture", "pictures" }, { "pictures", "pictures" }, { "photo", "pictures" }, { "photos", "pictures" }, { "image", "pictures" }, { "images", "pictures" }, { "pic", "pictures" }, { "pics", "pictures" }, { "screenshot", "pictures" }, { "screenshots", "pictures" }, { "selfie", "pictures" }, { "selfies", "pictures" },
        { "video", "videos" }, { "videos", "videos" }, { "movie", "videos" }, { "movies", "videos" }, { "clips", "videos" }, { "recordings", "videos" },
        { "song", "music" }, { "songs", "music" }, { "music", "music" }, { "audio", "music" }, { "mp3s", "music" },
        { "document", "docs" }, { "documents", "docs" }, { "docs", "docs" },
        { "folder", "folders" }, { "folders", "folders" }, { "directory", "folders" }, { "directories", "folders" },
        { "zip", "zips" }, { "zips", "zips" }, { "archive", "zips" }, { "archives", "zips" },
        { "apps", "apps" }, { "programs", "apps" }, { "installer", "apps" }, { "installers", "apps" },
        { "scripts", "code" },
    };
    static readonly Dictionary<string, string> EXTWORD = new Dictionary<string, string> {
        { "pdf", "pdf" }, { "pdfs", "pdf" }, { "spreadsheet", "xlsx xls xlsm ods csv" }, { "spreadsheets", "xlsx xls xlsm ods csv" }, { "excel", "xlsx xls xlsm csv" }, { "csv", "csv" },
        { "word", "docx doc" }, { "presentation", "pptx ppt odp key" }, { "presentations", "pptx ppt odp key" }, { "slides", "pptx ppt odp key" }, { "powerpoint", "pptx ppt" },
        { "gif", "gif" }, { "gifs", "gif" }, { "png", "png" }, { "pngs", "png" }, { "jpg", "jpg jpeg" }, { "jpgs", "jpg jpeg" }, { "jpeg", "jpg jpeg" }, { "mp4", "mp4" }, { "mp3", "mp3" }, { "ebook", "epub mobi azw3 pdf" }, { "ebooks", "epub mobi azw3 pdf" },
    };
    static readonly Dictionary<string, string> PLACEWORD = new Dictionary<string, string> { { "downloads", "Downloads" }, { "download", "Downloads" }, { "desktop", "Desktop" }, { "documents", "Documents" }, { "pictures", "Pictures" }, { "photos", "Pictures" }, { "music", "Music" }, { "videos", "Videos" }, { "home", "Home" } };
    static readonly HashSet<string> STOP = new HashSet<string> { "the", "a", "an", "i", "my", "me", "mine", "that", "which", "who", "with", "from", "of", "for", "file", "files", "find", "show", "where", "is", "was", "were", "did", "do", "some", "any", "those", "these", "it", "its", "about", "called", "named", "titled", "and", "or", "on", "in", "to", "at", "by", "had", "have", "has", "got", "get", "saved", "save", "made", "created", "edited", "changed", "modified", "opened", "put", "can", "you", "please", "look", "search", "for", "there", "one", "ones", "thing", "stuff", "last", "this", "type" };

    public static string Known(string name) {
        switch (name.ToLowerInvariant()) {
            case "downloads": return FX.Known("374DE290-123F-4565-9164-39C4925E467B"); case "desktop": return FX.Known("B4BFCC3A-DB2C-424C-B029-7FE99A87C641");
            case "documents": return FX.Known("FDD39AD0-238F-46AF-ADB4-6C85480369C7"); case "pictures": return FX.Known("33E28130-4E1E-4676-835A-98395C3BC3BB");
            case "music": return FX.Known("4BD8D571-6D19-48D3-BE97-422220080E43"); case "videos": return FX.Known("18989B1D-99B5-455B-841C-AB7C74E4DDFC");
            case "home": return Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        }
        return null;
    }

    static List<string> Tokens(string s) {
        var l = new List<string>(); foreach (Match m in Regex.Matches(s ?? "", "(\\S+:)?\"[^\"]*\"?|\\S+")) l.Add(m.Value.Replace("\"", "")); return l;
    }
    static int Minutes(DateTime local) { return (int)((local.ToUniversalTime() - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMinutes); }
    static long Bytes(string n, string unit) {
        double v; if (!double.TryParse(n, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out v)) return -1;
        switch ((unit ?? "").ToLowerInvariant().TrimEnd('s')) { case "k": case "kb": case "kilobyte": return (long)(v * 1024); case "": case "m": case "mb": case "meg": case "megabyte": return (long)(v * 1048576); case "g": case "gb": case "gig": case "gigabyte": return (long)(v * 1073741824); case "t": case "tb": return (long)(v * 1099511627776); case "b": case "byte": return (long)v; }
        return -1;
    }
    void Chip(string key, string label, string token) { Chips.Add(new Dictionary<string, object> { { "key", key }, { "label", label }, { "token", token } }); }

    public bool SetKind(string k) {
        k = (k ?? "").ToLowerInvariant(); if (k == "documents" || k == "doc" || k == "document") k = "docs"; if (k == "photos" || k == "images" || k == "pics") k = "pictures"; if (k == "folder") k = "folders"; if (k == "video") k = "videos"; if (k == "songs" || k == "audio") k = "music";
        if (k == "folders") { DirOnly = true; Kind = k; Chip("kind", "Folders", "kind:folders"); return true; }
        string[] e; if (!KINDS.TryGetValue(k, out e)) return false; AddExts(e); FilesOnly = true; Kind = k; Chip("kind", char.ToUpper(k[0]) + k.Substring(1), "kind:" + k); return true;
    }
    void AddExts(IEnumerable<string> e) { if (Exts == null) Exts = new List<byte[]>(); foreach (var x in e) Exts.Add(Encoding.UTF8.GetBytes(x.ToLowerInvariant().TrimStart('.', '*'))); }
    public bool SetExt(string x) { var l = x.Split(new[] { ',', ';', ' ' }, StringSplitOptions.RemoveEmptyEntries).Select(t => t.TrimStart('*', '.').ToLowerInvariant()).Where(t => Regex.IsMatch(t, "^[a-z0-9_~$-]{1,12}$")).ToList(); if (l.Count == 0) return false; AddExts(l); FilesOnly = true; ExtWord = string.Join(",", l); Chip("ext", "." + string.Join(" .", l), "ext:" + string.Join(",", l)); return true; }
    public bool SetDate(string d, DateTime now) {
        var t = now.Date; var low = (d ?? "").ToLowerInvariant().Replace(" ", "").Replace("-", "").Replace("_", ""); DateTime a, b; string label;
        int dow = ((int)t.DayOfWeek + 6) % 7; /* Monday is the week's first day */
        switch (low) {
            case "today": a = t; b = t.AddDays(1); label = "Today"; break;
            case "yesterday": a = t.AddDays(-1); b = t; label = "Yesterday"; break;
            case "week": case "thisweek": a = t.AddDays(-dow); b = t.AddDays(1); label = "This week"; break;
            case "lastweek": a = t.AddDays(-dow - 7); b = t.AddDays(-dow); label = "Last week"; break;
            case "pastweek": case "7days": a = t.AddDays(-6); b = t.AddDays(1); label = "The past 7 days"; break;
            case "month": case "thismonth": a = new DateTime(t.Year, t.Month, 1); b = t.AddDays(1); label = "This month"; break;
            case "lastmonth": a = new DateTime(t.Year, t.Month, 1).AddMonths(-1); b = new DateTime(t.Year, t.Month, 1); label = "Last month"; break;
            case "year": case "thisyear": a = new DateTime(t.Year, 1, 1); b = t.AddDays(1); label = "This year"; break;
            case "lastyear": a = new DateTime(t.Year - 1, 1, 1); b = new DateTime(t.Year, 1, 1); label = "Last year"; break;
            case "recent": case "recently": case "lately": a = t.AddDays(-13); b = t.AddDays(1); label = "The past 2 weeks"; break;
            default: {
                var m = Regex.Match(low, "^(\\d{4})(\\d{2})?$"); if (m.Success) { int y = int.Parse(m.Groups[1].Value); if (y < 1980 || y > 2100) return false; if (m.Groups[2].Success) { int mo = int.Parse(m.Groups[2].Value); if (mo < 1 || mo > 12) return false; a = new DateTime(y, mo, 1); b = a.AddMonths(1); label = a.ToString("MMMM yyyy"); } else { a = new DateTime(y, 1, 1); b = a.AddYears(1); label = y.ToString(); } break; }
                m = Regex.Match(low, "^(?:last|past)?(\\d{1,3})days?$"); if (m.Success) { int n = int.Parse(m.Groups[1].Value); a = t.AddDays(1 - n); b = t.AddDays(1); label = "The past " + n + " days"; break; }
                int month = Array.FindIndex(System.Globalization.CultureInfo.InvariantCulture.DateTimeFormat.MonthNames, x => x != "" && x.ToLowerInvariant() == low);
                if (month >= 0) { a = new DateTime(t.Year, month + 1, 1); if (a > t) a = a.AddYears(-1); b = a.AddMonths(1); label = a.ToString("MMMM yyyy"); break; }
                return false;
            }
        }
        FromMin = Minutes(a); ToMin = Minutes(b); Date = low; Chip("date", label, "date:" + low); return true;
    }
    public bool SetSize(string s) {
        var low = (s ?? "").ToLowerInvariant().Replace(" ", "");
        switch (low) { case "empty": MinSize = 0; MaxSize = 0; break; case "tiny": MaxSize = 16 * 1024; break; case "small": MaxSize = 1048576; break; case "big": case "large": MinSize = 100L * 1048576; break; case "huge": case "giant": MinSize = 1073741824; break;
            default: { var m = Regex.Match(low, "^([<>]=?)?([\\d.]+)([a-z]*)$"); if (!m.Success) return false; var v = Bytes(m.Groups[2].Value, m.Groups[3].Value == "" ? "mb" : m.Groups[3].Value); if (v < 0) return false; if (m.Groups[1].Value.StartsWith("<")) MaxSize = v; else MinSize = v; break; } }
        FilesOnly = true; Size = low; Chip("size", low == "empty" ? "Empty" : low == "big" || low == "large" ? "Over 100 MB" : low == "huge" || low == "giant" ? "Over 1 GB" : low == "small" ? "Under 1 MB" : low == "tiny" ? "Under 16 KB" : (MaxSize >= 0 && MinSize < 0 ? "Under " : "Over ") + FXSearch.Human(MaxSize >= 0 && MinSize < 0 ? MaxSize : MinSize), "size:" + low); return true;
    }
    public bool SetIn(string where) {
        var w = (where ?? "").Trim(); if (w == "") return false; var k = Known(w); var p = k ?? (Directory.Exists(w) ? w : null);
        if (p == null) { var mine = FilesList.Mine.FirstOrDefault(m => m[0].StartsWith(w, StringComparison.OrdinalIgnoreCase)); if (mine != null) p = FX.Known(mine[1]); }
        if (p == null) return false; In = p; var nm = Path.GetFileName(p.TrimEnd('\\')); Chip("in", nm != "" ? nm : p, "in:\"" + p + "\""); return true;
    }

    /// Reads what was typed. Plain sentences become filters when they say something only a filter can mean; a word or two stay a name.
    public static FXQuery Parse(string text, DateTime now) {
        var q = new FXQuery { Raw = text ?? "" }; var toks = Tokens(text); var rest = new List<string>(); bool explicitAny = false;
        foreach (var t in toks) {
            var m = Regex.Match(t, "^([a-z]+):(.*)$", RegexOptions.IgnoreCase); var key = m.Success ? m.Groups[1].Value.ToLowerInvariant() : null; var val = m.Success ? m.Groups[2].Value : null;
            bool took = false;
            if (key == "kind" || key == "type") took = q.SetKind(val); else if (key == "ext") took = q.SetExt(val); else if (key == "date" || key == "modified" || key == "changed") took = q.SetDate(val, now);
            else if (key == "size") took = q.SetSize(val); else if (key == "in" || key == "folder") took = q.SetIn(val); else if (key == "all" || key == "system") { q.All = true; q.Chip("all", "System folders too", "all:"); took = true; }
            else if (key == "inside" || key == "has" || key == "containing" || key == "content") { if (val.Trim() != "") { q.Inside = val.Trim(); q.Chip("inside", "Has \u201c" + q.Inside + "\u201d", "inside:\"" + q.Inside + "\""); took = true; } }
            else if (Regex.IsMatch(t, "^\\*?\\.[a-z0-9]{1,8}$", RegexOptions.IgnoreCase)) took = q.SetExt(t);
            if (took) explicitAny = true; else rest.Add(t);
        }
        if (!explicitAny && rest.Count >= 2) { var smart = new FXQuery { Raw = q.Raw }; var left = smart.Sentence(rest, now); if (smart.Chips.Count > 0) { smart.Smart = true; smart.SetWords(left); return smart; } }
        q.SetWords(rest); return q;
    }
    public void SetWords(List<string> words) {
        Words = words.Where(w => w.Trim() != "").ToList(); W = Words.Select(w => Encoding.UTF8.GetBytes(w.ToLowerInvariant())).ToList(); Full = Encoding.UTF8.GetBytes(string.Join(" ", Words).ToLowerInvariant());
    }

    /// The words of a sentence that are not filters (a time, a place, a kind, a size, what is inside) are the name.
    List<string> Sentence(List<string> toks, DateTime now) {
        var w = toks.Select(t => t.ToLowerInvariant().Trim('.', ',', '?', '!', ';')).ToList(); var keep = new List<string>(); int n = w.Count;
        Func<int, string> at = i => i >= 0 && i < n ? w[i] : "";
        for (int i = 0; i < n; i++) {
            string a = w[i], b = at(i + 1), c = at(i + 2);
            if (a == "") continue;
            /* what is inside: the rest of the sentence */
            if (a == "containing" || a == "mentions" || a == "mentioning" || a == "saying" || a == "says" && at(i - 1) == "that" || a == "with" && b == "the" && (c == "words" || c == "word" || c == "text")) {
                int from = a == "with" ? i + 3 : i + 1; var s = string.Join(" ", toks.Skip(from)).Trim().Trim('"'); if (s != "") { Inside = s; Chip("inside", "Has \u201c" + s + "\u201d", "inside:\"" + s + "\""); } break;
            }
            /* times */
            if ((a == "this" || a == "last" || a == "past") && (b == "week" || b == "month" || b == "year") && Date == null) { if (SetDate((a == "past" && b == "week") ? "pastweek" : a + b, now)) { i++; continue; } }
            if ((a == "last" || a == "past") && Regex.IsMatch(b, "^\\d{1,3}$") && (c == "days" || c == "day") && Date == null) { if (SetDate(b + "days", now)) { i += 2; continue; } }
            if ((a == "today" || a == "yesterday" || a == "recent" || a == "recently" || a == "lately") && Date == null) { if (SetDate(a, now)) continue; }
            if ((a == "in" || a == "from" || a == "since" || a == "during") && Date == null && (Regex.IsMatch(b, "^(19|20)\\d\\d$") || System.Globalization.CultureInfo.InvariantCulture.DateTimeFormat.MonthNames.Any(x => x != "" && x.ToLowerInvariant() == b))) { if (SetDate(b, now)) { i++; continue; } }
            /* places: "downloaded", "on my desktop", "in my documents" */
            if ((a == "downloaded" || a == "download") && In == null) { if (SetIn("Downloads")) continue; }
            if ((a == "in" || a == "on" || a == "from") && In == null) {
                int j = i + 1; if (at(j) == "my" || at(j) == "the") j++; string p; if (PLACEWORD.TryGetValue(at(j), out p) && at(j) != "home" && SetIn(p)) { i = j; continue; }
                if (Directory.Exists(toks[Math.Min(n - 1, j)]) && SetIn(toks[Math.Min(n - 1, j)])) { i = j; continue; }
            }
            /* sizes */
            if ((a == "big" || a == "large" || a == "huge" || a == "biggest" || a == "largest" || a == "giant") && Size == null) { if (SetSize(a == "huge" || a == "giant" ? "huge" : "big")) continue; }
            if ((a == "small" || a == "tiny" || a == "empty") && Size == null && (KINDWORD.ContainsKey(b) || EXTWORD.ContainsKey(b) || b == "" || b == "files" || b == "file")) { if (SetSize(a)) continue; }
            if ((a == "bigger" || a == "larger" || a == "over" || a == "more" || a == "above" || a == "smaller" || a == "under" || a == "less" || a == "below") && Size == null) {
                int j = i + 1; if (at(j) == "than") j++; var m = Regex.Match(at(j), "^([\\d.]+)([a-z]*)$"); string unit = m.Success && m.Groups[2].Value != "" ? m.Groups[2].Value : at(j + 1);
                if (m.Success && Bytes(m.Groups[1].Value, unit) >= 0 && Regex.IsMatch(unit, "^(k|kb|m|mb|g|gb|t|tb|megs?|gigs?|bytes?|kilobytes?|megabytes?|gigabytes?)$")) {
                    var up = a == "bigger" || a == "larger" || a == "over" || a == "more" || a == "above"; if (SetSize((up ? ">" : "<") + m.Groups[1].Value + (unit.StartsWith("k") ? "kb" : unit.StartsWith("g") ? "gb" : unit.StartsWith("t") ? "tb" : unit.StartsWith("b") ? "b" : "mb"))) { i = m.Groups[2].Value != "" ? j : j + 1; continue; }
                }
            }
            /* kinds */
            string kind, ext;
            if (EXTWORD.TryGetValue(a, out ext) && ExtWord == null && Kind == null) { if (a == "word" && !(b == "doc" || b == "docs" || b == "document" || b == "documents" || b == "file" || b == "files")) { keep.Add(toks[i]); continue; } if (SetExt(ext)) { if (a == "word" || a == "excel" || a == "powerpoint") { if (b == "doc" || b == "docs" || b == "document" || b == "documents" || b == "file" || b == "files" || b == "sheet" || b == "sheets") i++; } continue; } }
            if (KINDWORD.TryGetValue(a, out kind) && Kind == null && ExtWord == null) { if (SetKind(kind)) { if (a.StartsWith("screenshot")) keep.Add("screenshot"); continue; } }
            if (STOP.Contains(a)) continue;
            keep.Add(toks[i].Trim('.', ',', '?', '!', ';'));
        }
        return keep;
    }

    /// The query in filter words again (what the page shows, and sends back with a chip taken away).
    public string Plain() { var l = new List<string>(Words.Select(x => x.Contains(" ") ? "\"" + x + "\"" : x)); foreach (Dictionary<string, object> c in Chips) l.Add((string)c["token"]); return string.Join(" ", l); }
    public object Json() { return new { words = Words, chips = Chips, smart = Smart, plain = Plain(), inside = Inside, @in = In, all = All }; }
    public bool Empty { get { return W.Count == 0 && Exts == null && !DirOnly && MinSize < 0 && MaxSize < 0 && FromMin == int.MinValue && Inside == null; } }
}

/// The search itself.
class FXSearch {
    readonly FilesIndex ix; readonly Action<string, object> say; readonly bool test;
    readonly Dictionary<string, CancellationTokenSource> streaming = new Dictionary<string, CancellationTokenSource>(); int seq;
    public FXSearch(FilesIndex ix, Action<string, object> say, bool test) { this.ix = ix; this.say = say; this.test = test; }
    public static string Human(long b) { string[] u = { "bytes", "KB", "MB", "GB", "TB" }; double v = b; int i = 0; while (v >= 1024 && i < 4) { v /= 1024; i++; } return (i == 0 ? ((long)v).ToString() : v.ToString(v < 10 ? "0.#" : "0")) + " " + u[i]; }

    // ---- what you open comes first: our own record of opens, and Windows' recent files
    readonly Dictionary<string, double> used = new Dictionary<string, double>(StringComparer.OrdinalIgnoreCase); string usedFile; volatile Dictionary<FXVol, Dictionary<int, double>> usedAt = new Dictionary<FXVol, Dictionary<int, double>>(); int usedVersion = -1;
    public void LoadUsed(string file) {
        usedFile = file;
        lock (used) try { if (File.Exists(file)) foreach (var l in File.ReadAllLines(file)) { var p = l.Split('\t'); double w; if (p.Length == 3 && double.TryParse(p[0], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out w)) { long t; long.TryParse(p[1], out t); var age = (DateTime.UtcNow - new DateTime(t, DateTimeKind.Utc)).TotalDays; used[p[2]] = w * Math.Pow(.5, Math.Max(0, age) / 30); } } } catch { }
        if (!test) lock (used) try { var rec = Environment.GetFolderPath(Environment.SpecialFolder.Recent); if (Directory.Exists(rec)) foreach (var f in new DirectoryInfo(rec).EnumerateFiles("*.lnk").OrderByDescending(f => f.LastWriteTimeUtc).Take(150)) { var t = FilesList.LinkTarget(f.FullName); if (t != null) { double w; used.TryGetValue(t, out w); used[t] = w + .6 * Math.Pow(.5, (DateTime.UtcNow - f.LastWriteTimeUtc).TotalDays / 30); } } } catch { }
        usedVersion = -1; /* worked out again at the next search */
    }
    public void Used(string path) {
        if (string.IsNullOrEmpty(path)) return; lock (used) { double w; used.TryGetValue(path, out w); used[path] = w + 1; usedVersion = -1; }
        if (usedFile == null) return; try { lock (used) File.WriteAllLines(usedFile, used.OrderByDescending(x => x.Value).Take(2000).Select(x => x.Value.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) + "\t" + DateTime.UtcNow.Ticks + "\t" + x.Key)); } catch { }
    }
    /// Where each opened file is in the index (one pass over the names, only when the index or the record changed).
    void Resolve() {
        if (usedVersion == ix.Version) return; usedVersion = ix.Version;
        Dictionary<string, double> u; lock (used) u = new Dictionary<string, double>(used, StringComparer.OrdinalIgnoreCase);
        var byName = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase); var lens = new HashSet<int>();
        foreach (var p in u.Keys) { var n = NameOf(p); if (n == "") continue; List<string> l; if (!byName.TryGetValue(n, out l)) byName[n] = l = new List<string>(); l.Add(p); lens.Add(Encoding.UTF8.GetByteCount(n)); }
        var map = new Dictionary<FXVol, Dictionary<int, double>>();
        foreach (var v in ix.Vols) {
            var d = new Dictionary<int, double>(); map[v] = d; if (!u.Keys.Any(p => FilesIndex.Under(p, v.Root))) continue;
            for (int i = 1; i < v.N; i++) { int L = v.NameEnd(i) - v.Start[i]; if (!lens.Contains(L)) continue; List<string> l; if (!byName.TryGetValue(v.Name(i), out l)) continue; var full = v.PathOf(i); foreach (var p in l) if (string.Equals(p, full, StringComparison.OrdinalIgnoreCase)) d[i] = u[p]; }
        }
        usedAt = map;
    }

    /// One match: its rank (lower first), its drive and its number there, or an extra (a change Windows told us about).
    struct Hit { public long key; public FXVol v; public int i; public FilesIndex.FXExtra x; }

    static bool ExtOk(byte[] b, int s, int e, List<byte[]> exts) {
        int dot = -1; for (int p = e - 1; p > s && p >= e - 14; p--) if (b[p] == '.') { dot = p; break; } if (dot < 0) return false; int L = e - dot - 1;
        foreach (var x in exts) { if (x.Length != L) continue; int k = 0; while (k < L && FXMatch.Fold[b[dot + 1 + k]] == x[k]) k++; if (k == L) return true; }
        return false;
    }
    /// How well a name matches (0 exact ... 5 near), or -1. deep: try short forms and near spellings too.
    static int Class(byte[] b, int s, int e, FXQuery q, bool deep, int[] row) {
        if (q.W.Count == 0) return 4;
        bool all = true, starts = true, first = false;
        for (int k = 0; k < q.W.Count; k++) {
            var w = q.W[k]; int p = FXMatch.Find(b, s, e, w, s); if (p < 0) { all = false; break; }
            if (k == 0 && p == s) first = true;
            bool st = FXMatch.StartAt(b, s, p); while (!st) { p = FXMatch.Find(b, s, e, w, p + 1); if (p < 0) break; st = FXMatch.StartAt(b, s, p); }
            if (!st) starts = false;
        }
        if (all) {
            int stem = e; for (int p = e - 1; p > s; p--) if (b[p] == '.') { stem = p; break; }
            var F = q.Full; if (stem - s == F.Length || e - s == F.Length) { int L = F.Length, k = 0; while (k < L && FXMatch.Fold[b[s + k]] == F[k]) k++; if (k == L) return 0; }
            return first ? 1 : starts ? 2 : 4;
        }
        if (!deep) return -1;
        bool near = false;
        foreach (var w in q.W) { if (FXMatch.Find(b, s, e, w, s) >= 0 || FXMatch.Short(b, s, e, w)) continue; if (FXMatch.Near(b, s, e, w, row)) { near = true; continue; } return -1; }
        return near ? 5 : 3;
    }
    static int Rank(int cls, byte flag, int time, int nowMin, int nameLen, double use, bool child, bool filterOnly) {
        int r = filterOnly ? 0 : cls * 1000;
        if ((flag & FXVol.NOISE) != 0) r += 4000; if ((flag & FXVol.PROG) != 0) r += 150; if ((flag & FXVol.MINE) != 0) r -= 150; if ((flag & FXVol.HIDDEN) != 0) r += 200; if ((flag & FXVol.DIR) != 0) r -= 40;
        int age = nowMin - time; if (filterOnly) r += Math.Max(0, Math.Min(900000, age / 2)); else r += age < 1440 ? -220 : age < 10080 ? -150 : age < 43200 ? -90 : age < 525600 ? -40 : 0;
        if (use > 0) r -= (int)(400 * Math.Min(1.5, use)); if (child) r -= 80; if (!filterOnly) r += Math.Min(80, nameLen);
        return r;
    }

    /// The search over the index. max: how many to give back (sorted); the total is how many matched.
    public Dictionary<string, object> Run(FXQuery q, int max) {
        var t0 = DateTime.UtcNow; Resolve(); var vols = ix.Vols; var ua = usedAt; int nowMin = (int)((DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMinutes);
        FXVol inVol = null; int inIdx = -1; if (q.In != null) { var f = FindCached(q.In); if (f != null) { inVol = f.Item1; inIdx = f.Item2; } else vols = new FXVol[0]; /* only the changes since: a folder made since the drive was read */ }
        bool noiseOk = inVol != null && (inVol.Flag[inIdx] & FXVol.NOISE) != 0; /* searching inside node_modules or Windows itself: what is there is what you asked for */
        bool filterOnly = q.W.Count == 0; long total = 0; int K = Math.Max(max * 2, 60);
        Func<bool, bool, List<Hit>> pass = (deep, noise) => {
            var parts = new List<Tuple<FXVol, int, int>>(); foreach (var v in vols) { if (inVol != null && v != inVol) continue; for (int a = 0; a < v.N; a += 1 << 16) parts.Add(Tuple.Create(v, a, Math.Min(v.N, a + (1 << 16)))); }
            var found = new List<Hit>[parts.Count]; long count = 0;
            Parallel.For(0, parts.Count, new ParallelOptions { MaxDegreeOfParallelism = Math.Max(1, Environment.ProcessorCount - 1) }, pi => {
                var v = parts[pi].Item1; int a = parts[pi].Item2, z = parts[pi].Item3; var b = v.Names; var row = new int[192]; var l = new List<Hit>(); long cut = long.MaxValue; long c = 0;
                Dictionary<int, double> us; ua.TryGetValue(v, out us);
                for (int i = Math.Max(1, a); i < z; i++) {
                    byte fl = v.Flag[i]; if (!noise && !q.All && !noiseOk && (fl & FXVol.NOISE) != 0) continue;
                    bool dir = (fl & FXVol.DIR) != 0; if (q.DirOnly && !dir || q.FilesOnly && dir) continue;
                    if (q.MinSize >= 0 && v.Size[i] < q.MinSize || q.MaxSize >= 0 && v.Size[i] > q.MaxSize) continue;
                    int tm = v.Time[i]; if (tm < q.FromMin || tm >= q.ToMin) continue;
                    int s = v.Start[i], e = i + 1 < v.N ? v.Start[i + 1] : b.Length;
                    if (q.Exts != null && !ExtOk(b, s, e, q.Exts)) continue;
                    int cls = Class(b, s, e, q, deep, row); if (cls < 0) continue;
                    bool child = false;
                    if (inVol != null) { int p = v.Par[i]; child = p == inIdx; while (p > inIdx) p = v.Par[p]; if (p != inIdx) continue; } /* parents always come before their children, so the walk up stops early */
                    c++; double use = 0; if (us != null) us.TryGetValue(i, out use);
                    long key = ((long)(Rank(cls, fl, tm, nowMin, e - s, use, child, filterOnly) + 1000000) << 32) | (uint)i;
                    if (key >= cut) continue; l.Add(new Hit { key = key, v = v, i = i });
                    if (l.Count > 4 * K) { l.Sort((x, y) => x.key.CompareTo(y.key)); l.RemoveRange(K, l.Count - K); cut = l[K - 1].key; }
                }
                found[pi] = l; Interlocked.Add(ref count, c);
            });
            total = count; return found.Where(x => x != null).SelectMany(x => x).ToList();
        };
        /* cheapest first: exact words in your own places; then Windows' and the apps' folders too; only then short forms and near spellings */
        var hits = pass(false, false); bool deepUsed = false, noiseUsed = q.All;
        if (hits.Count < 3 && !q.All) { var more = pass(false, true); if (more.Count > hits.Count) { hits = more; noiseUsed = true; } }
        if (hits.Count < 5 && q.W.Count > 0) { var loose = pass(true, noiseUsed); deepUsed = true; if (loose.Count > hits.Count) hits = loose; }
        /* the changes Windows told us about since the drives were read */
        int extraN = 0; var row2 = new int[192];
        foreach (var x in ix.ExtrasNow()) {
            if (inVol != null && !FilesIndex.Under(x.path, q.In)) continue; if (q.In != null && inVol == null && !FilesIndex.Under(x.path, q.In)) continue;
            if (q.DirOnly && !x.dir || q.FilesOnly && x.dir || q.MinSize >= 0 && x.size < q.MinSize || q.MaxSize >= 0 && x.size > q.MaxSize || x.time < q.FromMin || x.time >= q.ToMin) continue;
            var b = Encoding.UTF8.GetBytes(x.name); if (q.Exts != null && !ExtOk(b, 0, b.Length, q.Exts)) continue;
            int cls = Class(b, 0, b.Length, q, deepUsed, row2); if (cls < 0) continue; extraN++;
            hits.Add(new Hit { key = ((long)(Rank(cls, x.flag, x.time, nowMin, b.Length, 0, string.Equals(DirOf(x.path), q.In, StringComparison.OrdinalIgnoreCase), filterOnly) + 1000000) << 32), x = x });
        }
        hits.Sort((a, b) => a.key.CompareTo(b.key));
        var items = new List<object>(); var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var h in hits) {
            if (items.Count >= max) break;
            string path; long size; int time; bool dir, hidden, noise;
            if (h.x != null) { path = h.x.path; size = h.x.size; time = h.x.time; dir = h.x.dir; hidden = h.x.hidden; noise = false; }
            else { path = h.v.PathOf(h.i); var fl = h.v.Flag[h.i]; size = h.v.Size[h.i]; time = h.v.Time[h.i]; dir = (fl & FXVol.DIR) != 0; hidden = (fl & FXVol.HIDDEN) != 0; noise = (fl & FXVol.NOISE) != 0; if (ix.IsGone(path)) continue; }
            if (!seen.Add(path)) continue;
            items.Add(Item(path, dir, size, time, hidden, noise));
        }
        return new Dictionary<string, object> { { "items", items }, { "total", total + extraN }, { "ms", (int)(DateTime.UtcNow - t0).TotalMilliseconds }, { "deep", deepUsed }, { "system", noiseUsed }, { "parsed", q.Json() }, { "indexed", true } };
    }
    /// A path's name, folder and extension by plain string work: .NET's own Path functions refuse paths past 260 characters here.
    public static string NameOf(string p) { var i = p.TrimEnd('\\').LastIndexOf('\\'); return i < 0 ? p : p.TrimEnd('\\').Substring(i + 1); }
    public static string DirOf(string p) { var t = p.TrimEnd('\\'); var i = t.LastIndexOf('\\'); return i < 0 ? null : i == 2 && t[1] == ':' ? t.Substring(0, 3) : t.Substring(0, i); }
    public static string ExtOf(string n) { var i = n.LastIndexOf('.'); return i <= 0 ? "" : n.Substring(i).ToLowerInvariant(); }
    public static Dictionary<string, object> Item(string path, bool dir, long size, int time, bool hidden, bool noise) {
        var name = NameOf(path); var ext = dir ? "" : ExtOf(name);
        return new Dictionary<string, object> { { "name", name }, { "path", path }, { "dir", dir }, { "size", size }, { "at", (long)time * 60000 }, { "type", FilesList.TypeOf(name, dir) }, { "ext", ext }, { "where", DirOf(path) }, { "hidden", hidden }, { "system", noise }, { "zip", ext == ".zip" }, { "link", ext == ".lnk" || ext == ".url" } };
    }

    // ---- the request
    public object Ask(Dictionary<string, object> r) {
        var q = FXQuery.Parse(Q.S(r, "q"), DateTime.Now);
        if (Q.S(r, "kind") != "" && q.Kind == null && !q.DirOnly) q.SetKind(Q.S(r, "kind"));
        if (Q.S(r, "date") != "" && q.Date == null) q.SetDate(Q.S(r, "date"), DateTime.Now);
        if (Q.S(r, "size") != "" && q.Size == null) q.SetSize(Q.S(r, "size"));
        if (Q.B(r, "all")) q.All = true;
        var where = Q.S(r, "in"); if (q.In == null && where != "" && where != "this-pc" && where != "home") q.In = where; /* the folder you are in: it and everything below */
        if (Q.B(r, "inside") && q.Inside == null && q.Words.Count > 0) { q.Inside = string.Join(" ", q.Words); q.SetWords(new List<string>()); }
        if (q.In != null) q.In = Real(q.In); /* Downloads moved to another drive with a link: its real place is what the index has */
        int max = (int)Math.Max(1, Math.Min(2000, Q.L(r, "max") == 0 ? 500 : Q.L(r, "max")));
        var who = Q.S(r, "who"); var id = (who == "" ? "s" : who) + ":" + Interlocked.Increment(ref seq);
        if (who != "") Cancel(who + ":"); /* a newer search from the same place: the older one stops */
        if (q.Empty) return new Dictionary<string, object> { { "id", id }, { "items", new object[0] }, { "total", 0 }, { "parsed", q.Json() }, { "empty", true }, { "index", Brief() } };
        bool indexed = ix.Vols.Length > 0 && (q.In == null || ix.Covers(q.In));
        if (q.Inside != null) return Stream(id, q, max, true);
        if (!indexed && q.In != null) return Stream(id, q, max, false);
        if (!indexed) return new Dictionary<string, object> { { "id", id }, { "items", new object[0] }, { "total", 0 }, { "parsed", q.Json() }, { "waiting", true }, { "index", Brief() } };
        var text = Q.S(r, "q");
        return Task.Run(() => {
            if (q.In != null && (ix.QuietPath(q.In) || FindCached(q.In) == null)) return Stream(id, q, max, false); /* a folder made since the drive was read, or one the index does not follow live (the temp folder, AppData): walked instead */
            var res = Run(q, max);
            if (q.Smart && Convert.ToInt64(res["total"]) == 0) { var lit = FXQuery.Parse("", DateTime.Now); lit.In = q.In; lit.All = q.All; lit.SetWords(text.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries).ToList()); var r2 = Run(lit, max); if (Convert.ToInt64(r2["total"]) > 0) { r2["smartTried"] = q.Json(); res = r2; } } /* the sentence read as filters found nothing: the plain words instead */
            res["id"] = id; res["index"] = Brief(); return (object)res;
        });
    }
    /// Where a folder is in the index, kept until the index changes (a search as you type asks for the same folder at every letter).
    readonly Dictionary<string, Tuple<FXVol, int>> finds = new Dictionary<string, Tuple<FXVol, int>>(StringComparer.OrdinalIgnoreCase); int findsVersion = -1;
    public Tuple<FXVol, int> FindCached(string path) {
        lock (finds) { if (findsVersion != ix.Version) { finds.Clear(); findsVersion = ix.Version; } Tuple<FXVol, int> f; if (finds.TryGetValue(path, out f)) return f; }
        var got = ix.Find(path); lock (finds) finds[path] = got; return got;
    }
    [System.Runtime.InteropServices.DllImport("kernel32", CharSet = System.Runtime.InteropServices.CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateFile(string name, uint access, uint share, IntPtr sec, uint how, uint flags, IntPtr tmpl);
    [System.Runtime.InteropServices.DllImport("kernel32", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] static extern uint GetFinalPathNameByHandle(IntPtr h, StringBuilder s, uint n, uint flags);
    [System.Runtime.InteropServices.DllImport("kernel32")] static extern bool CloseHandle(IntPtr h);
    /// Where a folder really is, through any links and junctions on the way (only reads; the folder's own path if Windows cannot say).
    public static string Real(string p) {
        try {
            var h = CreateFile(FXFind.Long(p.TrimEnd('\\') + (p.TrimEnd('\\').Length == 2 ? "\\" : "")), 0, 7, IntPtr.Zero, 3 /* OPEN_EXISTING */, 0x02000000 /* FILE_FLAG_BACKUP_SEMANTICS: a folder */, IntPtr.Zero); if (h == new IntPtr(-1)) return p;
            try { var sb = new StringBuilder(1024); var n = GetFinalPathNameByHandle(h, sb, 1024, 0); if (n == 0 || n >= 1024) return p; var s = sb.ToString(); if (s.StartsWith(@"\\?\UNC\")) s = @"\\" + s.Substring(8); else if (s.StartsWith(@"\\?\")) s = s.Substring(4); return s.Length == 3 ? s : s.TrimEnd('\\'); } finally { CloseHandle(h); }
        } catch { return p; }
    }
    object Brief() { return new { ready = ix.Vols.Length > 0, building = ix.Building, count = ix.BuildingCount, files = ix.Vols.Sum(v => (long)v.N) }; }
    public void Cancel(string prefix) { lock (streaming) foreach (var k in streaming.Keys.Where(k => k.StartsWith(prefix)).ToList()) { streaming[k].Cancel(); streaming.Remove(k); } }
    public object Stop(string id) { bool had; lock (streaming) { CancellationTokenSource c; had = streaming.TryGetValue(id, out c); if (had) { c.Cancel(); streaming.Remove(id); } } return new { stopped = had }; }

    public static IEnumerable<string> TextKinds { get { return TEXT; } }
    static readonly HashSet<string> TEXT = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".txt", ".md", ".csv", ".tsv", ".json", ".xml", ".html", ".htm", ".css", ".scss", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".cs", ".py", ".java", ".c", ".cpp", ".cc", ".h", ".hpp", ".go", ".rs", ".rb", ".php", ".log", ".ini", ".cfg", ".conf", ".yaml", ".yml", ".toml", ".sql", ".ps1", ".bat", ".cmd", ".sh", ".rtf", ".srt", ".vtt", ".tex", ".gd", ".lua", ".kt", ".swift", ".svg", ".reg", ".env", ".gitignore", ".properties" };

    /// A search that walks the disk itself (a folder the index does not reach) or looks inside files: results come as files.found
    /// {id, items, done, scanned, ms} as they are found, newest batch every tenth of a second; the last one has them all, ranked.
    object Stream(string id, FXQuery q, int max, bool inside) {
        var cts = new CancellationTokenSource(); lock (streaming) streaming[id] = cts; var tok = cts.Token;
        var root = q.In ?? Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var t = new Thread(() => {
            FXFind.Background(true); var t0 = DateTime.UtcNow; var hits = new List<KeyValuePair<long, Dictionary<string, object>>>(); var looseHits = new List<KeyValuePair<long, Dictionary<string, object>>>(); var batch = new List<object>(); var said = DateTime.UtcNow; long scanned = 0; int nowMin = (int)((DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMinutes);
            var row = new int[192]; var needle = q.Inside; bool cut = false;
            Action flush = () => { if (batch.Count == 0) return; say("files.found", new { id, items = batch.ToList(), done = false, scanned }); batch.Clear(); said = DateTime.UtcNow; };
            try {
                IEnumerable<Tuple<string, bool, long, int, bool>> walk;
                if (inside && ix.Vols.Length > 0 && ix.Covers(root) && !ix.QuietPath(root)) { var r = Run(new FXQueryAll(q), 200000); walk = ((List<object>)r["items"]).Cast<Dictionary<string, object>>().Select(d => Tuple.Create((string)d["path"], (bool)d["dir"], (long)d["size"], (int)((long)d["at"] / 60000), (bool)d["hidden"])); } /* the index says which files are there: only their insides are read */
                else walk = Walk(root, tok, q.All);
                foreach (var e in walk) {
                    if (tok.IsCancellationRequested) break; scanned++;
                    var path = e.Item1; bool dir = e.Item2; var name = NameOf(path);
                    if (q.DirOnly && !dir || q.FilesOnly && dir || q.MinSize >= 0 && e.Item3 < q.MinSize || q.MaxSize >= 0 && e.Item3 > q.MaxSize || e.Item4 < q.FromMin || e.Item4 >= q.ToMin) continue;
                    var b = Encoding.UTF8.GetBytes(name); if (q.Exts != null && !ExtOk(b, 0, b.Length, q.Exts)) continue;
                    int cls = Class(b, 0, b.Length, q, false, row); bool loose = false; if (cls < 0) { cls = Class(b, 0, b.Length, q, true, row); if (cls < 0) continue; loose = true; } /* short forms and near spellings wait for the end, and only count if little else matched */
                    string line = null;
                    if (inside) { if (dir || !TEXT.Contains(ExtOf(name)) || e.Item3 > 8 * 1048576) continue; line = Inside(path, needle); if (line == null) continue; }
                    var it = Item(path, dir, e.Item3, e.Item4, e.Item5, false); if (line != null) it["line"] = line;
                    (loose ? looseHits : hits).Add(new KeyValuePair<long, Dictionary<string, object>>(Rank(q.W.Count == 0 ? 4 : cls, (byte)((dir ? FXVol.DIR : 0) | (e.Item5 ? FXVol.HIDDEN : 0)), e.Item4, nowMin, b.Length, 0, string.Equals(DirOf(path), root, StringComparison.OrdinalIgnoreCase), q.W.Count == 0), it));
                    if (loose) continue; batch.Add(it); if (hits.Count >= max * 4) { cut = true; break; }
                    if ((DateTime.UtcNow - said).TotalMilliseconds > 100) flush();
                }
                flush();
            } catch (Exception x) { Core.Log("files search: " + x.Message); }
            finally { lock (streaming) streaming.Remove(id); FXFind.Background(false); }
            if (hits.Count < 12) hits.AddRange(looseHits.Take(200));
            var ranked = hits.OrderBy(h => h.Key).Take(max).Select(h => (object)h.Value).ToList();
            say("files.found", new { id, items = ranked, done = true, stopped = tok.IsCancellationRequested, total = hits.Count, cut, scanned, ms = (int)(DateTime.UtcNow - t0).TotalMilliseconds });
        }) { IsBackground = true, Name = "files search " + id }; t.Start();
        return new Dictionary<string, object> { { "id", id }, { "items", new object[0] }, { "streaming", true }, { "inside", inside }, { "parsed", q.Json() }, { "index", Brief() } };
    }
    /// The words inside a text file: the line they are on (trimmed), or null. Reads UTF-8, UTF-16 and plain Windows text.
    static string Inside(string path, string needle) {
        try {
            var bytes = File.ReadAllBytes(path); string s;
            if (bytes.Length >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE) s = Encoding.Unicode.GetString(bytes, 2, bytes.Length - 2); else if (bytes.Length >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF) s = Encoding.BigEndianUnicode.GetString(bytes, 2, bytes.Length - 2);
            else { if (Array.IndexOf(bytes, (byte)0, 0, Math.Min(bytes.Length, 4096)) >= 0) return null; s = Encoding.UTF8.GetString(bytes); }
            int p = s.IndexOf(needle, StringComparison.OrdinalIgnoreCase); if (p < 0) return null;
            int a = s.LastIndexOf('\n', Math.Max(0, p - 1)) + 1, z = s.IndexOf('\n', p); if (z < 0) z = s.Length; var line = s.Substring(a, z - a).Trim();
            if (line.Length > 160) { int c = Math.Max(0, p - a - 60); line = (c > 0 ? "…" : "") + line.Substring(c, Math.Min(150, line.Length - c)).Trim() + "…"; }
            return line;
        } catch { return null; }
    }
    /// Every entry under a folder, read with Windows' fastest plain folder reader (the same as the index), stopping when told.
    static IEnumerable<Tuple<string, bool, long, int, bool>> Walk(string root, CancellationToken tok, bool all) {
        var stack = new Stack<string>(); stack.Push(root.TrimEnd('\\'));
        while (stack.Count > 0 && !tok.IsCancellationRequested) {
            var dir = stack.Pop(); FXFind.WFD d; var h = FXFind.FindFirstFileEx(FXFind.Long(dir + "\\*"), FXFind.BASIC, out d, 0, IntPtr.Zero, FXFind.LARGE_FETCH); if (h == FXFind.BAD) continue;
            var found = new List<Tuple<string, bool, long, int, bool>>();
            try {
                do {
                    if (d.name == "." || d.name == "..") continue; bool isDir = (d.attrs & 0x10) != 0; var p = dir + "\\" + d.name;
                    found.Add(Tuple.Create(p, isDir, ((long)d.sizeHigh << 32) | d.sizeLow, FXFind.Minutes(d.w0, d.w1), (d.attrs & 0x2) != 0));
                    if (isDir && (d.attrs & 0x400) == 0 && (all || !(d.name.Equals("node_modules", StringComparison.OrdinalIgnoreCase) || d.name == ".git" || (d.attrs & 0x6) == 0x6))) stack.Push(p);
                } while (FXFind.FindNextFile(h, out d));
            } finally { FXFind.FindClose(h); }
            foreach (var f in found) yield return f;
        }
    }
}

/// The same query without its words (for a look inside files: every file under the folder is a candidate, the words are what is inside).
class FXQueryAll : FXQuery {
    public FXQueryAll(FXQuery q) { Exts = q.Exts; if (Exts == null) { Exts = new List<byte[]>(); foreach (var x in FXSearch.TextKinds) Exts.Add(Encoding.UTF8.GetBytes(x.TrimStart('.'))); } DirOnly = q.DirOnly; FilesOnly = true; All = q.All; MinSize = q.MinSize; MaxSize = q.MaxSize; FromMin = q.FromMin; ToMin = q.ToMin; In = q.In; Raw = q.Raw; }
}
