// Places: turns anything Windows may ask us to open (a folder path, "shell:Downloads", "::{20D04FE0-...}", a file:// address)
// into either a real folder or a named place such as "this-pc" or "recycle-bin". Windows' own name reader does the work
// (the same one the Run box uses), so every shell: name Windows knows is understood, and nothing on the PC is changed.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

class Place {
    /// "folder" (a real folder or drive), "file" (a file: open its folder with it picked), "place" (a named place with no
    /// folder of its own), "zip" (a zip file shown as a folder), "missing" (a path that isn't there).
    public string kind;
    /// The real folder or file, or Windows' own name for a place ("::{645FF040-...}").
    public string path;
    /// For kind "place": this-pc, home, recycle-bin, network, control-panel, apps, printers, libraries, device, other...
    public string place;
    /// The name people see ("Downloads", "Recycle Bin").
    public string name;
    /// Whether Workstation's Files shows it. When false, it's something only Windows' own window can show (Control Panel,
    /// printers, a phone), so it is left to Explorer.
    public bool files;
}

static class Places {
    /// The named places Files shows itself. Everything else that isn't a real folder is left to Explorer's own window.
    public static readonly HashSet<string> ForFiles = new HashSet<string> { "this-pc", "home", "recycle-bin", "network" };

    /// Windows' fixed names for its places (the CLSIDs in "::{...}").
    static readonly Dictionary<string, string> named = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
        { "20D04FE0-3AEA-1069-A2D8-08002B30309D", "this-pc" },
        { "645FF040-5081-101B-9F08-00AA002F954E", "recycle-bin" },
        { "F874310E-B6B7-47DC-BC84-B9E6B38F5903", "home" },            /* Windows 11's Home */
        { "679F85CB-0220-4080-B29B-5540CC05AAB6", "home" },            /* Windows 10's Quick access */
        { "52205FD8-5DFB-447D-801A-D0B52F2E83E1", "home" },            /* "File Explorer" itself: opens where you start */
        { "F02C1A0D-BE21-4350-88B0-7367FC96EF3C", "network" },
        { "208D2C60-3AEA-1069-A2D7-08002B30309D", "network" },         /* the old "My Network Places" */
        { "26EE0668-A00A-44D7-9371-BEB064C98683", "control-panel" },
        { "21EC2020-3AEA-1069-A2DD-08002B30309D", "control-panel" },   /* Control Panel's full list */
        { "5399E694-6CE5-4D6C-8FCE-1D8870FDCBA0", "control-panel" },   /* Control Panel, the newer name */
        { "ED7BA470-8E54-465E-825C-99712043E01C", "control-panel" },   /* "All Tasks" ("God mode") */
        { "4234D49B-0245-4DF3-B780-3893943456E1", "apps" },            /* shell:AppsFolder: every app, Store apps too */
        { "2227A280-3AEA-1069-A2DE-08002B30309D", "printers" },
        { "A8A91A66-3A7D-4424-8D24-04E180695C7A", "printers" },        /* Devices and Printers */
        { "7007ACC7-3202-11D1-AAD2-00805FC1270E", "network-connections" },
        { "031E4825-7B94-4DC3-B131-E946B44C8DD5", "libraries" },
        { "35786D3C-B075-49B9-88DD-029876E11C01", "device" },          /* phones and cameras */
        { "9343812E-1C37-4A49-A12E-4B2D810D956B", "search" },
        { "B4FB3F98-C1EA-428D-A78A-D1F5659CBA93", "network" },         /* the old Homegroup */
    };

    /// The four standard libraries open as the folder they stand for.
    static readonly Dictionary<string, Environment.SpecialFolder> libraries = new Dictionary<string, Environment.SpecialFolder>(StringComparer.OrdinalIgnoreCase) {
        { "Documents.library-ms", Environment.SpecialFolder.MyDocuments }, { "Music.library-ms", Environment.SpecialFolder.MyMusic },
        { "Pictures.library-ms", Environment.SpecialFolder.MyPictures }, { "Videos.library-ms", Environment.SpecialFolder.MyVideos },
    };

    public static Place Resolve(string what) {
        var s = Clean(what);
        if (s == "") return Named("home", "::{F874310E-B6B7-47DC-BC84-B9E6B38F5903}", "Home");
        if (s.StartsWith("file:", StringComparison.OrdinalIgnoreCase)) { try { s = new Uri(s).LocalPath; } catch { } }

        uint attrs; var pidl = Parse(s, out attrs);
        if (pidl != IntPtr.Zero) {
            try {
                var fs = Name(pidl, SIGDN_FILESYSPATH); var parsing = Name(pidl, SIGDN_DESKTOPABSOLUTEPARSING) ?? ""; var shown = Name(pidl, SIGDN_NORMALDISPLAY);
                if (!string.IsNullOrEmpty(fs)) {
                    bool folder = (attrs & SFGAO_FOLDER) != 0, stream = (attrs & SFGAO_STREAM) != 0;
                    if (Directory.Exists(fs)) folder = true; else if (File.Exists(fs)) folder = folder && stream;
                    string kind = folder && stream ? "zip" : folder ? "folder" : "file";
                    return new Place { kind = kind, path = fs, name = shown ?? Path.GetFileName(fs), files = true }; /* zips open inside Files too (it shows them as folders) */
                }
                return FromParsing(parsing, shown);
            } finally { Marshal.FreeCoTaskMem(pidl); }
        }
        /* Windows doesn't know it: a CLSID of something not installed, or a path that isn't there (yet). */
        var m = Regex.Match(s, @"^(?:shell:)?::\{([0-9A-Fa-f\-]{36})\}"); if (m.Success) return FromParsing(s.StartsWith("shell:", StringComparison.OrdinalIgnoreCase) ? s.Substring(6) : s, null);
        if (s.StartsWith("shell:", StringComparison.OrdinalIgnoreCase)) return new Place { kind = "place", place = "other", path = s, name = s.Substring(6), files = false };
        if (IsPathLike(s)) return new Place { kind = "missing", path = s, name = Path.GetFileName(s.TrimEnd('\\')), files = true };
        return new Place { kind = "place", place = "other", path = s, name = s, files = false };
    }

    /// A place Windows names by its parsing name, such as "::{645FF040-...}" or "\\SERVER".
    static Place FromParsing(string parsing, string shown) {
        if (parsing.StartsWith(@"\\")) return Named("network", parsing, shown ?? parsing.TrimStart('\\'));
        var m = Regex.Match(parsing, @"^::\{([0-9A-Fa-f\-]{36})\}(.*)$");
        if (!m.Success) return new Place { kind = "place", place = "other", path = parsing, name = shown ?? parsing, files = false };
        string place; if (!named.TryGetValue(m.Groups[1].Value, out place)) place = "other";
        var rest = m.Groups[2].Value.TrimStart('\\');
        var last = Regex.Match(rest, @"(?:^|\\)::\{([0-9A-Fa-f\-]{36})\}$"); /* a place inside a place, like Printers in Control Panel: the inner one counts */
        if (last.Success && named.ContainsKey(last.Groups[1].Value)) return FromParsing("::{" + last.Groups[1].Value + "}", shown);
        if (place == "libraries" && rest != "") {
            Environment.SpecialFolder f; var lib = rest.Split('\\')[0];
            if (libraries.TryGetValue(lib, out f)) { var dir = Environment.GetFolderPath(f); if (dir != "") return new Place { kind = "folder", path = dir, name = shown ?? Path.GetFileName(dir), files = true }; }
        }
        if (rest != "") { /* something inside a place that has no folder of its own */
            if (place == "apps") return new Place { kind = "place", place = "app", path = parsing, name = shown ?? rest, files = false }; /* one app: Windows starts it */
            if (place == "this-pc" || place == "device") place = "device"; /* a phone or camera under This PC */
            else if (place != "control-panel" && place != "network") place = "other";
        }
        return Named(place, parsing, shown ?? place);
    }

    static Place Named(string place, string path, string name) { return new Place { kind = "place", place = place, path = path, name = name, files = ForFiles.Contains(place) }; }

    /// Quotes and stray marks Windows' command lines leave: `C:\"` (a drive root in quotes), trailing spaces, %WINDIR%.
    public static string Clean(string s) {
        s = (s ?? "").Trim().Trim('"').Trim();
        if (s.StartsWith("shell:", StringComparison.OrdinalIgnoreCase) && s.Length > 6 && s[6] == ':' && !s.StartsWith("shell:::")) s = "shell:" + s.Substring(6);
        s = Environment.ExpandEnvironmentVariables(s);
        if (Regex.IsMatch(s, @"^[A-Za-z]:$")) s += "\\";
        if (Regex.IsMatch(s, @"^[A-Za-z]:/")) s = s.Replace('/', '\\');
        return s;
    }

    static bool IsPathLike(string s) { return Regex.IsMatch(s, @"^([A-Za-z]:\\|\\\\)"); }

    /// What explorer.exe was told on its command line: the folder and the file to pick (/select). Explorer's own rules:
    /// commas separate switches, /e /n /separate only change the window, /root,X opens X, /select,X opens X's folder with X picked.
    public static void ExplorerArgs(string args, out string path, out string select) {
        path = ""; select = "";
        var parts = new List<string>(); var cur = new System.Text.StringBuilder(); bool q = false;
        foreach (var c in args ?? "") {
            if (c == '"') { q = !q; continue; }
            if (c == ',' && !q) { parts.Add(cur.ToString()); cur.Clear(); continue; }
            cur.Append(c);
        }
        parts.Add(cur.ToString());
        for (int i = 0; i < parts.Count; i++) {
            var p = parts[i].Trim(); if (p == "") continue; var low = p.ToLowerInvariant();
            if (low == "/select") { if (i + 1 < parts.Count) select = Clean(parts[++i]); continue; }
            if (low == "/root") { if (i + 1 < parts.Count) path = Clean(parts[++i]); continue; }
            if (low == "/factory" || low == "/idlist") { i++; continue; } /* COM-started window, or a pointer we can't read: no path in it */
            if (low.StartsWith("/") || low.StartsWith("-")) continue; /* /e /n /separate -Embedding */
            if (Regex.IsMatch(p, @"^\{[0-9A-Fa-f\-]{36}\}( -Embedding)?$", RegexOptions.IgnoreCase)) continue;
            path = Clean(p);
        }
        if (select != "" && path == "") { try { path = Path.GetDirectoryName(select.TrimEnd('\\')) ?? ""; } catch { } }
    }

    // Windows' name reader. SHParseDisplayName understands paths, shell: names and ::{CLSID} names, and only reads.
    const uint SFGAO_FOLDER = 0x20000000, SFGAO_FILESYSTEM = 0x40000000, SFGAO_STREAM = 0x00400000;
    const uint SIGDN_NORMALDISPLAY = 0, SIGDN_DESKTOPABSOLUTEPARSING = 0x80028000, SIGDN_FILESYSPATH = 0x80058000;
    [DllImport("shell32", CharSet = CharSet.Unicode)] static extern int SHParseDisplayName(string name, IntPtr bindCtx, out IntPtr pidl, uint sfgaoIn, out uint sfgaoOut);
    [DllImport("shell32", CharSet = CharSet.Unicode)] static extern int SHGetNameFromIDList(IntPtr pidl, uint sigdn, out IntPtr name);
    static IntPtr Parse(string s, out uint attrs) {
        IntPtr p; attrs = 0;
        try { return SHParseDisplayName(s, IntPtr.Zero, out p, SFGAO_FOLDER | SFGAO_FILESYSTEM | SFGAO_STREAM, out attrs) == 0 ? p : IntPtr.Zero; } catch { return IntPtr.Zero; }
    }
    static string Name(IntPtr pidl, uint how) {
        IntPtr n; if (SHGetNameFromIDList(pidl, how, out n) != 0 || n == IntPtr.Zero) return null;
        try { return Marshal.PtrToStringUni(n); } finally { Marshal.FreeCoTaskMem(n); }
    }

    /// Windows' own pointer to a place (free it with Marshal.FreeCoTaskMem), and back to a path.
    public static IntPtr Pidl(string s) { uint a; return Parse(Clean(s), out a); }
    public static string PathOf(IntPtr pidl) { return Name(pidl, SIGDN_FILESYSPATH); }

    public static object Json(Place p) { return new { p.kind, p.path, p.place, p.name, p.files }; }
}
