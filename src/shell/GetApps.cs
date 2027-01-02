// Getting apps without the Microsoft Store: Windows' own package manager, winget, does the searching, installing and updating.
// The Store app itself can't show without Explorer, but winget is an ordinary program, and it can install from both the winget
// catalogue and the Microsoft Store's (source "msstore", free apps).
//
// How winget is driven: its command line (winget.exe), hidden, with its output read back. Its programming interface
// (Microsoft.Management.Deployment, the one the Microsoft.WinGet.Client PowerShell module uses) is a Windows Runtime server inside
// the App Installer package: from a .NET Framework program it needs that package's own metadata file at build time and special
// activation, which breaks whenever App Installer updates itself. The command line is the same on every PC that has winget.
// Every call: --disable-interactivity (it never waits for a key), --output-locale en-US (the same words to read on every PC,
// whatever Windows' language) and --accept-source-agreements (the catalogues' terms, or the Store's catalogue asks first and
// waits). Its input is closed at once, so if it ever asked anything it would get "no". Searching, details and the list of
// updates only read; they never add, remove or reset a source.
//
// Reading its tables: winget pads each column to the widest entry, measured in screen cells (a Chinese letter or an emoji takes
// two), so the header line above the "-----" line says where every column starts. Versions can have spaces in them
// ("5.14.7 (15877)", "< 3.21.0"), so splitting on spaces would be wrong; cutting at the header's columns is right.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

static class GetApps {
    /// Where winget is: on the PATH, or its alias in your WindowsApps folder. null when it isn't on this PC.
    public static string Find() {
        var tries = new List<string> { Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Microsoft\WindowsApps\winget.exe") };
        foreach (var d in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')) { try { if (d.Trim().Length > 0) tries.Add(Path.Combine(Environment.ExpandEnvironmentVariables(d.Trim()), "winget.exe")); } catch { } }
        foreach (var f in tries) { try { if (File.Exists(f)) return f; } catch { } }
        return null;
    }

    /// The plain words for "winget isn't here", and how to get it.
    public const string MISSING = "Windows' package manager (winget) isn't on this PC, so apps can't be found or installed here yet.";
    public const string HOW = "It comes with Microsoft's App Installer. \"Get winget\" asks Windows to set it up (it needs the internet), or download it yourself from aka.ms/getwinget and open the file.";

    public static readonly string[] COMMON = { "--disable-interactivity", "--output-locale", "en-US", "--accept-source-agreements" };

    /// An app's id as winget writes it (letters, digits, dots, plus, dashes): anything else is refused before winget is started.
    public static bool GoodId(string id) { return id != null && Regex.IsMatch(id, @"^[A-Za-z0-9][A-Za-z0-9.+_\-]{0,127}$"); }
    public static bool GoodSource(string s) { return s == "winget" || s == "msstore"; }
    /// Words to search for: printable, no quotes, at most 100 letters.
    public static bool GoodQuery(string q) { return q != null && q.Trim().Length > 0 && q.Length <= 100 && !Regex.IsMatch(q, "[\"\\x00-\\x1F\\x7F]"); }

    /// The command line for one install or update, for the answer and for running it.
    public static List<string> InstallArgs(string kind, string id, string source) {
        var a = new List<string> { kind == "update" ? "upgrade" : "install", "--id", id, "--exact", "--source", source, "--accept-package-agreements" };
        a.AddRange(COMMON); return a;
    }

    /// One argument as Windows' command line wants it (quoted when it has a space).
    public static string Quote(string s) { return s.Length > 0 && s.IndexOfAny(new[] { ' ', '\t', '"' }) < 0 ? s : "\"" + s.Replace("\"", "\\\"") + "\""; }
    public static string Line(IEnumerable<string> args) { return string.Join(" ", args.Select(Quote)); }

    public class Ran { public int exit; public string text; public bool timedOut; }

    /// Runs winget hidden and waits (at most ms). piece: called with each line or progress update as it comes (split at line ends and
    /// at the carriage returns winget uses to redraw its progress bar). kill: set it to stop winget early.
    public static Ran Run(string exe, IEnumerable<string> args, int ms, Action<string> piece = null, Func<bool> kill = null) {
        var si = new ProcessStartInfo(exe, Line(args)) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8, WorkingDirectory = Path.GetTempPath() };
        var all = new StringBuilder(); var r = new Ran();
        using (var p = Process.Start(si)) {
            try { p.StandardInput.Close(); } catch { } /* any question gets "no" at once */
            var err = p.StandardError.ReadToEndAsync();
            var buf = new char[4096]; var cur = new StringBuilder(); var until = DateTime.UtcNow.AddMilliseconds(ms);
            var reader = p.StandardOutput;
            while (true) {
                var t = reader.ReadAsync(buf, 0, buf.Length);
                while (!t.Wait(250)) { if (DateTime.UtcNow > until || (kill != null && kill())) { r.timedOut = DateTime.UtcNow > until; try { p.Kill(); } catch { } break; } }
                if (!t.IsCompleted) break;
                int n = t.Result; if (n <= 0) break;
                all.Append(buf, 0, n);
                for (int i = 0; i < n; i++) {
                    var c = buf[i];
                    if (c == '\r' || c == '\n') { if (cur.Length > 0 && piece != null) { try { piece(cur.ToString()); } catch { } } cur.Clear(); } else cur.Append(c);
                }
            }
            if (cur.Length > 0 && piece != null) { try { piece(cur.ToString()); } catch { } }
            try { p.WaitForExit(5000); } catch { }
            try { r.exit = p.HasExited ? p.ExitCode : -1; } catch { r.exit = -1; }
            try { if (err.Wait(2000)) all.Append(err.Result); } catch { }
        }
        r.text = all.ToString(); return r;
    }

    // ---- reading winget's tables

    /// Screen cells a letter takes in a console: two for wide letters (Chinese, Japanese, Korean, full-width, most emoji), else one.
    public static int Cells(int c) {
        if (c < 0x1100) return 1;
        if (c <= 0x115F || (c >= 0x2E80 && c <= 0xA4CF && c != 0x303F) || (c >= 0xAC00 && c <= 0xD7A3) || (c >= 0xF900 && c <= 0xFAFF) || (c >= 0xFE30 && c <= 0xFE4F) || (c >= 0xFF00 && c <= 0xFF60) || (c >= 0xFFE0 && c <= 0xFFE6) || (c >= 0x1F300 && c <= 0x1FAFF) || (c >= 0x20000 && c <= 0x3FFFD)) return 2;
        return 1;
    }

    /// The text from screen cell a up to (not including) cell b; b below 0 means to the end.
    public static string Cut(string line, int a, int b) {
        var s = new StringBuilder(); int col = 0;
        for (int i = 0; i < line.Length; i++) {
            int c = line[i]; int len = 1;
            if (char.IsHighSurrogate(line[i]) && i + 1 < line.Length && char.IsLowSurrogate(line[i + 1])) { c = char.ConvertToUtf32(line[i], line[i + 1]); len = 2; }
            var w = Cells(c);
            if (col >= a && (b < 0 || col < b)) s.Append(line, i, len);
            col += w; i += len - 1;
            if (b >= 0 && col >= b) break;
        }
        return s.ToString().Trim();
    }

    /// The lines of winget's output as they finally look (a progress spinner redrawn with carriage returns leaves only its last state).
    public static List<string> Lines(string text) {
        return (text ?? "").Replace("\r\n", "\n").Split('\n').Select(l => { var i = l.LastIndexOf('\r'); return i >= 0 ? l.Substring(i + 1) : l; }).Select(l => Regex.Replace(l, @"\x1B\[[0-9;?]*[A-Za-z]", "")).ToList();
    }

    public class Table { public List<string> columns = new List<string>(); public List<Dictionary<string, string>> rows = new List<Dictionary<string, string>>(); public bool more; public string title; }

    /// Every table in winget's output: the header line above a line of dashes gives the columns; rows follow until a blank line.
    /// A note winget adds at the end (like "47 upgrades available.") has nothing, or a sentence, where the id should be, and is left out.
    public static List<Table> Tables(string text) {
        var L = Lines(text); var list = new List<Table>();
        for (int i = 1; i < L.Count; i++) {
            if (!Regex.IsMatch(L[i].Trim(), @"^-{10,}$")) continue;
            var head = L[i - 1]; var starts = new List<int>(); var names = new List<string>(); int col = 0; bool prevSpace = true;
            for (int k = 0; k < head.Length; k++) {
                int c = head[k]; int len = 1;
                if (char.IsHighSurrogate(head[k]) && k + 1 < head.Length) { c = char.ConvertToUtf32(head[k], head[k + 1]); len = 2; }
                bool sp = head[k] == ' ';
                if (!sp && prevSpace) starts.Add(col);
                prevSpace = sp; col += Cells(c); k += len - 1;
            }
            for (int s = 0; s < starts.Count; s++) names.Add(Cut(head, starts[s], s + 1 < starts.Count ? starts[s + 1] : -1));
            if (names.Count < 2) continue;
            var t = new Table { columns = names };
            /* a sentence just above the header (like "The following packages have an upgrade available, but require explicit targeting") */
            if (i >= 2 && L[i - 2].Trim().Length > 0 && !Regex.IsMatch(L[i - 2].Trim(), @"^-{10,}$")) t.title = L[i - 2].Trim();
            for (int j = i + 1; j < L.Count; j++) {
                var line = L[j]; if (line.Trim().Length == 0) break;
                if (Regex.IsMatch(line.Trim(), @"^<.*truncated.*>$", RegexOptions.IgnoreCase)) { t.more = true; continue; }
                var row = new Dictionary<string, string>();
                for (int s = 0; s < starts.Count; s++) {
                    /* the last column takes everything to the end; the first column's start is always 0 */
                    row[names[s]] = Cut(line, s == 0 ? 0 : starts[s], s + 1 < starts.Count ? starts[s + 1] : -1);
                }
                /* a note winget adds, not an app: nothing where the id goes, or a sentence running across the columns */
                var last = row[names[names.Count - 1]];
                if (string.IsNullOrEmpty(row[names[1]]) || row[names[1]].Contains(" ") && !System.Text.RegularExpressions.Regex.IsMatch(last, @"^[\w.\-]+$")) continue;
                t.rows.Add(row);
            }
            list.Add(t);
        }
        return list;
    }

    static string Get(Dictionary<string, string> r, string k) { string v; return r.TryGetValue(k, out v) && v.Length > 0 ? v : null; }

    /// One app from a table row, in the shape the page uses. A name or id winget cut short ends in "…": cut tells the page.
    public static Dictionary<string, object> App(Dictionary<string, string> r, string defaultSource = null) {
        var id = Get(r, "Id") ?? r.Values.Skip(1).FirstOrDefault(); var version = Get(r, "Version");
        var src = Get(r, "Source") ?? defaultSource;
        var d = new Dictionary<string, object> {
            { "name", Get(r, "Name") ?? r.Values.FirstOrDefault() }, { "id", id }, { "version", version == null || version == "Unknown" ? null : version },
            { "source", src }, { "cut", (id ?? "").EndsWith("…") || (Get(r, "Name") ?? "").EndsWith("…") },
        };
        var m = Get(r, "Match"); if (m != null) d["match"] = m;
        var av = Get(r, "Available"); if (av != null) d["available"] = av;
        return d;
    }

    // ---- reading "winget show"

    /// "winget show": the first line "Found Name [Id]", then "Key: value" lines; a key with nothing after it holds the indented
    /// lines below it (a description in several paragraphs, a list of tags, or keys of its own like Installer and Agreements).
    public static Dictionary<string, object> Show(string text) {
        var L = Lines(text); var d = new Dictionary<string, object>(); int i = 0;
        for (; i < L.Count; i++) { var m = Regex.Match(L[i], @"^Found (.+) \[(.+)\]\s*$"); if (m.Success) { d["name"] = m.Groups[1].Value.Trim(); d["id"] = m.Groups[2].Value.Trim(); i++; break; } }
        if (!d.ContainsKey("id")) return null;
        string key = null; var under = new List<string>();
        Action end = () => {
            if (key == null) return;
            var lines = under.Select(x => x.Length >= 2 && x.StartsWith("  ") ? x.Substring(2) : x.TrimStart()).ToList();
            while (lines.Count > 0 && lines[lines.Count - 1].Trim().Length == 0) lines.RemoveAt(lines.Count - 1);
            if (lines.Count > 0 && lines.All(x => Regex.IsMatch(x, @"^[A-Za-z][A-Za-z0-9 ]{0,40}: ") || x.StartsWith("  "))) {
                var sub = new Dictionary<string, object>(); foreach (var x in lines) { var m = Regex.Match(x, @"^([A-Za-z][A-Za-z0-9 ]{0,40}): ?(.*)$"); if (m.Success) sub[m.Groups[1].Value] = m.Groups[2].Value.Trim(); }
                d[key] = sub;
            } else if (key == "Tags" || key == "Documentation" || key == "Dependencies") d[key] = lines.Select(x => x.Trim()).Where(x => x.Length > 0).ToList();
            else d[key] = string.Join("\n", lines.Select(x => x.Trim())).Trim();
            key = null; under.Clear();
        };
        for (; i < L.Count; i++) {
            var line = L[i];
            var m = Regex.Match(line, @"^([A-Za-z][A-Za-z0-9 ]{0,40}):(?: (.*))?$");
            if (m.Success && !line.StartsWith(" ")) {
                end();
                var v = m.Groups[2].Value.Trim();
                if (v.Length > 0) d[m.Groups[1].Value] = v; else key = m.Groups[1].Value;
            } else if (key != null) under.Add(line);
        }
        end();
        return d;
    }

    /// The details the page shows, from what "winget show" said.
    public static Dictionary<string, object> Details(Dictionary<string, object> s, string source) {
        Func<string, string> S = k => s.ContainsKey(k) ? s[k] as string : null;
        var inst = s.ContainsKey("Installer") ? s["Installer"] as Dictionary<string, object> : null;
        var agr = s.ContainsKey("Agreements") ? s["Agreements"] as Dictionary<string, object> : null;
        Func<Dictionary<string, object>, string, string> Sub = (x, k) => x != null && x.ContainsKey(k) ? x[k] as string : null;
        var v = S("Version");
        return new Dictionary<string, object> {
            { "id", S("id") }, { "name", S("name") }, { "source", source }, { "version", v == null || v == "Unknown" ? null : v }, { "publisher", S("Publisher") },
            { "description", S("Description") ?? S("Short Description") }, { "homepage", S("Homepage") ?? S("Publisher Url") }, { "license", S("License") },
            { "tags", s.ContainsKey("Tags") ? s["Tags"] : null }, { "installerType", Sub(inst, "Installer Type") }, { "released", Sub(inst, "Release Date") },
            { "pricing", Sub(agr, "Pricing") }, { "category", Sub(agr, "Category") }, { "notes", S("Release Notes") },
        };
    }

    // ---- reading an install's progress

    static readonly Dictionary<string, double> UNIT = new Dictionary<string, double> { { "B", 1 }, { "KB", 1024 }, { "MB", 1024 * 1024 }, { "GB", 1024.0 * 1024 * 1024 } };

    /// What one line (or progress redraw) of "winget install" says: the step, how much is downloaded, or what went wrong.
    /// Answers null when it says nothing useful (a spinner, a licence sentence).
    public static Dictionary<string, object> Progress(string line) {
        var l = Regex.Replace(line ?? "", @"\x1B\[[0-9;?]*[A-Za-z]", "").Trim(); if (l.Length == 0) return null;
        Match m;
        if ((m = Regex.Match(l, @"([\d.]+)\s*(B|KB|MB|GB)\s*/\s*([\d.]+)\s*(B|KB|MB|GB)")).Success) {
            double got = double.Parse(m.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture) * UNIT[m.Groups[2].Value], total = double.Parse(m.Groups[3].Value, System.Globalization.CultureInfo.InvariantCulture) * UNIT[m.Groups[4].Value];
            return new Dictionary<string, object> { { "step", "download" }, { "got", (long)got }, { "total", (long)total }, { "percent", total > 0 ? (int)Math.Min(100, Math.Round(got / total * 100)) : 0 } };
        }
        if ((m = Regex.Match(l, @"^[^A-Za-z]*?(\d{1,3})%$")).Success) return new Dictionary<string, object> { { "step", "busy" }, { "percent", Math.Min(100, int.Parse(m.Groups[1].Value)) } };
        if ((m = Regex.Match(l, @"^Found (.+) \[(.+)\] Version (.+)$")).Success) return new Dictionary<string, object> { { "step", "found" }, { "name", m.Groups[1].Value.Trim() }, { "version", m.Groups[3].Value.Trim() } };
        if (l.StartsWith("Downloading ")) return new Dictionary<string, object> { { "step", "download" } };
        if (l.StartsWith("Successfully verified installer hash")) return new Dictionary<string, object> { { "step", "verify" } };
        if (l.StartsWith("Starting package install") || l.StartsWith("Starting package uninstall")) return new Dictionary<string, object> { { "step", "install" } };
        if (l.StartsWith("Successfully installed") || l.StartsWith("Successfully upgraded")) return new Dictionary<string, object> { { "step", "installed" } };
        var e = Problem(l); if (e != null) return new Dictionary<string, object> { { "step", "problem" }, { "error", e } };
        return null;
    }

    /// winget's own sentence for something that went wrong, in plain words where we know it; null when the line isn't a problem.
    public static string Problem(string l) {
        if (l.StartsWith("No package found matching input criteria")) return "winget couldn't find that app any more.";
        if (l.StartsWith("No available upgrade found") || l.StartsWith("No newer package versions are available")) return "There's no newer version to update to.";
        if (l.StartsWith("Found an existing package already installed")) return "It's already installed.";
        if (l.IndexOf("Installer hash does not match", StringComparison.OrdinalIgnoreCase) >= 0) return "The download didn't match what the catalogue expected, so winget didn't install it (a safety check).";
        if (Regex.IsMatch(l, @"^Installer failed with exit code: ")) return "The app's own installer stopped with an error (" + l.Substring(l.IndexOf(':') + 1).Trim() + ").";
        if (l.IndexOf("Failed when searching source", StringComparison.OrdinalIgnoreCase) >= 0 || l.IndexOf("Failed in attempting to update the source", StringComparison.OrdinalIgnoreCase) >= 0) return "winget couldn't reach its catalogue. Is the PC online?";
        if (l.IndexOf("requires purchase", StringComparison.OrdinalIgnoreCase) >= 0 || l.IndexOf("not free", StringComparison.OrdinalIgnoreCase) >= 0) return "This Store app isn't free: it can't be bought here.";
        if (l.IndexOf("cancelled", StringComparison.OrdinalIgnoreCase) >= 0 && l.IndexOf("user", StringComparison.OrdinalIgnoreCase) >= 0) return "You said no to Windows' question, so it wasn't installed.";
        if (l.StartsWith("An unexpected error occurred")) return "winget ran into a problem it didn't explain.";
        return null;
    }

    /// The last useful thing winget said, for an error with no sentence we know.
    public static string LastWords(string text) {
        var L = Lines(text).Select(x => x.Trim()).Where(x => x.Length > 3 && Regex.IsMatch(x, "[A-Za-z]{3}") && !Regex.IsMatch(x, @"^[\-\\|/█▒ ]+$")).ToList();
        foreach (var x in Enumerable.Reverse(L)) { var p = Problem(x); if (p != null) return p; }
        return L.Count > 0 ? L[L.Count - 1] : null;
    }

    /// The words for winget being offline or failing a search, from what it printed.
    public static string Failed(Ran r) {
        if (r.timedOut) return "winget took too long to answer.";
        var w = LastWords(r.text); return w ?? "winget stopped with code 0x" + r.exit.ToString("X8") + ".";
    }
}
