// Files: doing things to files with Windows' own copy engine (IFileOperation), the same one Explorer uses. Copy, move, rename, new
// folder, delete to the Recycle Bin (or for good, after Files has asked), restore from it, zip and unzip. Windows shows its own
// progress window for long jobs, its own "replace or skip" question when names clash and its own admin prompt where one is needed.
// Each job runs on a thread of its own, so a big copy never holds up anything else, and tells the screen how it goes:
//   files.job {job, op, state: start | run | done, pct, item, ok, error, errors, made, folders, undo}
// Undo: every finished job leaves a note of what it did (what was made, moved, renamed or binned), and files.undo turns the last one
// back with the same engine: copies go to the Recycle Bin, moves go back, renames go back, binned things come back out of the bin.
//
// Test mode (WorkStationShell.exe --test) never shows a window and only ever touches the temp folder: anything outside it is refused.
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;

class FilesOps {
    const uint FOF_SILENT = 0x4, FOF_RENAMEONCOLLISION = 0x8, FOF_NOCONFIRMATION = 0x10, FOF_ALLOWUNDO = 0x40, FOF_NOCONFIRMMKDIR = 0x200, FOF_NOERRORUI = 0x400, FOF_WANTNUKEWARNING = 0x4000,
        FOFX_SHOWELEVATIONPROMPT = 0x00040000, FOFX_RECYCLEONDELETE = 0x00080000, FOFX_ADDUNDORECORD = 0x20000000, NO_UI = FOF_SILENT | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_NOCONFIRMMKDIR;
    const int CANCELLED = unchecked((int)0x800704C7);
    readonly bool test; readonly Action<string, object> say; int next; readonly object gate = new object();
    readonly Dictionary<int, Job> running = new Dictionary<int, Job>(); readonly List<Step> undo = new List<Step>();

    public FilesOps(bool test, Action<string, object> say) { this.test = test; this.say = say; }

    /// What a finished job did, so it can be turned back.
    class Step { public string op; public List<string> made = new List<string>(); public List<string[]> moved = new List<string[]>(), renamed = new List<string[]>(), binned = new List<string[]>(); public int job; public bool Empty { get { return made.Count + moved.Count + renamed.Count + binned.Count == 0; } } }
    class Job { public int id; public string op; public volatile bool stop; public string item = ""; public int pct; public DateTime said = DateTime.MinValue; public Step step = new Step(); public List<string> errors = new List<string>(); public HashSet<string> folders = new HashSet<string>(StringComparer.OrdinalIgnoreCase); }

    // ---- test mode keeps to the temp folder
    static readonly string Temp = Long(Path.GetTempPath()).TrimEnd('\\') + "\\";
    /// Inside the temp folder itself (never the temp folder as a whole). Short names (C:\Users\ABC~1) count as their long ones.
    public static bool InTemp(string p) { try { if (string.IsNullOrEmpty(p) || p.StartsWith("::")) return false; var f = Long(p).TrimEnd('\\'); return f.IndexOf("\\..", StringComparison.Ordinal) < 0 && Roots.Any(r => f.Length > r.Length - 1 && (f + "\\").StartsWith(r, StringComparison.OrdinalIgnoreCase)); } catch { return false; } }
    /// The temp folder, plus test folders a test names in WS_FILES_TEST_DIRS (only folders called "wsfiles-..."): a drive whose
    /// Recycle Bin is on, when the temp folder's drive has it switched off.
    static readonly List<string> Roots = new[] { Temp }.Concat((Environment.GetEnvironmentVariable("WS_FILES_TEST_DIRS") ?? "").Split(';').Where(d => d.Trim() != "" && Path.GetFileName(d.Trim().TrimEnd('\\')).StartsWith("wsfiles-", StringComparison.OrdinalIgnoreCase) && Directory.Exists(d.Trim())).Select(d => Long(d.Trim()).TrimEnd('\\') + "\\")).ToList();
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern uint GetLongPathName(string s, System.Text.StringBuilder l, int n);
    /// The long form of a path: the part that exists is asked of Windows, the rest is kept as written.
    static string Long(string p) {
        var full = Path.GetFullPath(p); var head = full; var tail = "";
        while (!string.IsNullOrEmpty(head) && !File.Exists(head) && !Directory.Exists(head)) { tail = Path.Combine(Path.GetFileName(head.TrimEnd('\\')), tail); head = Path.GetDirectoryName(head.TrimEnd('\\')); }
        if (string.IsNullOrEmpty(head)) return full;
        var sb = new System.Text.StringBuilder(1024); var n = GetLongPathName(head, sb, sb.Capacity); var l = n > 0 && n < sb.Capacity ? sb.ToString() : head;
        return tail == "" ? l : Path.Combine(l, tail);
    }
    /// A Recycle Bin item counts as in the temp folder when it was deleted from there.
    static bool BinFromTemp(string binPath) {
        var it = Resolve(binPath); if (it == null) return false; var from = FX.Text(it, FX.DeletedFrom); return from != null && InTemp(Path.Combine(from, "x"));
    }
    /// An item by path; a Recycle Bin item is found among the bin's own items (a plain item made from its file inside $RECYCLE.BIN
    /// would not know where it came from, and deleting that file would leave Windows' note about it behind).
    public static IShellItem Resolve(string p) { return IsBinPath(p) ? BinItems(new[] { p }).FirstOrDefault() : FX.Item(p); }
    public static List<IShellItem> BinItems(IEnumerable<string> paths) {
        var want = new HashSet<string>(paths, StringComparer.OrdinalIgnoreCase); var l = new List<IShellItem>(); var bin = FX.Item("shell:" + FilesList.BIN); if (bin == null) return l;
        foreach (var c in FX.Children(bin, 200000)) { var a = FX.Name(c, FX.SIGDN_DESKTOPABSOLUTEPARSING); var b = FX.Name(c, FX.SIGDN_FILESYSPATH); if (a != null && want.Contains(a) || b != null && want.Contains(b)) l.Add(c); }
        return l;
    }
    void Guard(IEnumerable<string> paths) {
        if (!test) return;
        foreach (var p in paths) if (!(InTemp(p) || IsBinPath(p) && BinFromTemp(p))) throw new UnauthorizedAccessException("Test mode only touches the temp folder: " + p);
    }
    static bool IsBinPath(string p) { return p != null && (p.IndexOf("\\$Recycle.Bin\\", StringComparison.OrdinalIgnoreCase) >= 0 || p.StartsWith(FilesList.BIN, StringComparison.OrdinalIgnoreCase)); }

    static List<string> Strings(object o) { var l = new List<string>(); var e = o as System.Collections.IEnumerable; if (e != null && !(o is string)) foreach (var x in e) if (x != null && Convert.ToString(x) != "") l.Add(Convert.ToString(x)); return l; }

    /// Starts a job and answers at once with its number; how it goes arrives as files.job events.
    public object Start(Dictionary<string, object> q, IntPtr owner) {
        var op = Q.S(q, "op"); var items = Strings(q.ContainsKey("items") ? q["items"] : null); var to = Q.S(q, "to"); var name = Q.S(q, "name").Trim(); var path = Q.S(q, "path");
        switch (op) {
            case "copy": case "move": if (items.Count == 0 || to == "") throw new ArgumentException("say items and to"); Guard(items.Concat(new[] { to })); break;
            case "rename": if (path == "" || name == "") throw new ArgumentException("say path and name"); NameOk(name); Guard(new[] { path }); break;
            case "new": if (to == "") throw new ArgumentException("say to"); if (name != "") NameOk(name); Guard(new[] { to }); break;
            case "delete": case "restore": if (items.Count == 0) throw new ArgumentException("say items"); Guard(items); break;
            case "zip": if (items.Count == 0) throw new ArgumentException("say items"); if (name != "") NameOk(name); Guard(items); break;
            case "unzip": if (path == "") throw new ArgumentException("say path"); Guard(new[] { path }.Concat(to == "" ? new string[0] : new[] { to })); break;
            case "empty-bin": if (test) return new { would = "empty the Recycle Bin", refused = "test mode never empties the real Recycle Bin" }; break;
            default: throw new ArgumentException("unknown job " + op);
        }
        var j = new Job(); lock (gate) { j.id = ++next; running[j.id] = j; } j.op = op;
        bool forever = Q.B(q, "forever");
        var t = new Thread(() => Run(j, () => {
            if ((op == "copy" || op == "move") && Q.B(q, "make") && !to.StartsWith("::") && !Directory.Exists(to)) { Directory.CreateDirectory(to); j.step.made.Add(to); } /* "copy into a new folder" (Import photos): the folder first */
            switch (op) {
                case "copy": case "move": Engine(j, owner, fo => { foreach (var a in Group(items)) { if (op == "copy") Check(fo.CopyItems(a.Value, FX.Item(to) ?? Missing(to))); else Check(fo.MoveItems(a.Value, FX.Item(to) ?? Missing(to))); } j.folders.Add(to); foreach (var i in items) j.folders.Add(Parent(i)); }, op == "copy" ? FOF_ALLOWUNDO | (test ? FOF_RENAMEONCOLLISION : 0) : FOF_ALLOWUNDO); break;
                case "rename": Engine(j, owner, fo => { Check(fo.RenameItem(FX.Item(path) ?? Missing(path), name, null)); j.folders.Add(Parent(path)); }, FOF_ALLOWUNDO); break;
                case "new": Engine(j, owner, fo => { Check(fo.NewItem(FX.Item(to) ?? Missing(to), Q.B(q, "file") ? 0x80u : 0x10u /* a file or a folder */, name != "" ? name : Q.B(q, "file") ? "New Text Document.txt" : "New folder", null, null)); j.folders.Add(to); }, FOF_RENAMEONCOLLISION); break;
                case "delete": Delete(j, owner, items, forever); break;
                case "restore": Restore(j, owner, items); break;
                case "zip": Zip(j, items, name); break;
                case "unzip": Unzip(j, owner, path, to); break;
                case "empty-bin": { var hr = FX.SHEmptyRecycleBin(owner, null, 0x1 /* SHERB_NOCONFIRMATION: Files asked first */); if (hr != 0 && hr != 1 && hr != unchecked((int)0x8000FFFF)) throw new COMException(FX.Why(hr), hr); j.folders.Add("recycle-bin"); break; }
            }
        })) { IsBackground = true, Name = "files job " + j.id }; t.SetApartmentState(ApartmentState.STA); t.Start();
        return new { job = j.id, op };
    }

    public object Stop(int id) { Job j; lock (gate) running.TryGetValue(id, out j); if (j != null) j.stop = true; return new { stopping = j != null }; }

    /// files.undo: turns the last job back, as a job of its own.
    public object Undo(IntPtr owner) {
        Step s; lock (gate) { if (undo.Count == 0) return new { nothing = true }; s = undo[undo.Count - 1]; undo.RemoveAt(undo.Count - 1); }
        var j = new Job { op = "undo" }; lock (gate) { j.id = ++next; running[j.id] = j; }
        var t = new Thread(() => Run(j, () => {
            if (s.binned.Count > 0) RestoreBinned(j, owner, s.binned);
            if (s.renamed.Count > 0) Engine(j, owner, fo => { foreach (var r in s.renamed) { Check(fo.RenameItem(FX.Item(r[0]) ?? Missing(r[0]), r[1], null)); j.folders.Add(Parent(r[0])); } }, FOF_ALLOWUNDO);
            if (s.moved.Count > 0) Engine(j, owner, fo => { foreach (var m in s.moved) { var back = Parent(m[0]); Check(fo.MoveItem(FX.Item(m[1]) ?? Missing(m[1]), FX.Item(back) ?? Missing(back), Path.GetFileName(m[0]), null)); j.folders.Add(back); j.folders.Add(Parent(m[1])); } }, FOF_ALLOWUNDO);
            if (s.made.Count > 0) Engine(j, owner, fo => { foreach (var m in s.made) { var it = FX.Item(m); if (it == null) continue; Check(fo.DeleteItem(it, null)); j.folders.Add(Parent(m)); } }, FOF_ALLOWUNDO | FOFX_RECYCLEONDELETE | (test ? 0 : FOF_NOCONFIRMATION));
        }, true)) { IsBackground = true, Name = "files undo" }; t.SetApartmentState(ApartmentState.STA); t.Start();
        return new { job = j.id, op = "undo", what = s.op };
    }
    public int UndoCount { get { lock (gate) return undo.Count; } }
    public string UndoWhat { get { lock (gate) return undo.Count == 0 ? null : undo[undo.Count - 1].op; } }

    void Run(Job j, Action work, bool isUndo = false) {
        say("files.job", new { job = j.id, op = j.op, state = "start" });
        string error = null; bool stopped = false;
        try { work(); } catch (OperationCanceledException) { stopped = true; } catch (Exception x) { var c = x as COMException; error = c != null ? FX.Why(c.ErrorCode) : x.Message; if (c != null && c.ErrorCode == CANCELLED) { stopped = true; error = null; } }
        if (j.stop) stopped = true;
        lock (gate) { running.Remove(j.id); if (!isUndo && !j.step.Empty) { j.step.op = j.op; j.step.job = j.id; undo.Add(j.step); if (undo.Count > 30) undo.RemoveAt(0); } }
        Core.Log("files: job " + j.id + " " + j.op + (error != null ? " failed: " + error : stopped ? " stopped" : " done") + (j.errors.Count > 0 ? " (" + j.errors.Count + " problems)" : ""));
        say("files.job", new { job = j.id, op = j.op, state = "done", ok = error == null && j.errors.Count == 0 && !stopped, stopped, error, errors = j.errors.Take(20).ToList(), made = j.step.made.Concat(j.step.moved.Select(m => m[1])).Concat(j.step.renamed.Select(r => r[0])).ToList(), folders = j.folders.ToList(), undo = !isUndo && !j.step.Empty, binned = j.step.binned.Count, pct = 100 });
    }

    static void Check(int hr) { if (hr < 0) throw new COMException(FX.Why(hr), hr); }
    static IShellItem Missing(string p) { throw new FileNotFoundException("That is no longer there: " + p); }
    /// The folder an item is in. A shell item's name (a phone's ::{20D04FE0-...}\\?\usb#...\Internal storage\DCIM) is not a path
    /// Windows' path rules read (they refuse the "?"), so it is cut at its last step instead.
    static string Parent(string p) {
        var t = (p ?? "").TrimEnd('\\');
        if (t.StartsWith("::") || t.IndexOf("\\\\?\\", StringComparison.Ordinal) >= 0) { var i = t.LastIndexOf('\\'); return i > 0 ? t.Substring(0, i) : t; }
        try { return Path.GetDirectoryName(t) ?? p; } catch { var i = t.LastIndexOf('\\'); return i > 0 ? t.Substring(0, i) : p; }
    }
    static void NameOk(string n) {
        if (n.IndexOfAny(new[] { '\\', '/' }) >= 0) throw new ArgumentException("A name cannot have \\ or / in it.");
        if (n.Length > 255) throw new ArgumentException("That name is too long.");
        if (System.Text.RegularExpressions.Regex.IsMatch(n, "[<>:\"|?*\\x00-\\x1f]|\\.$|^\\.\\.?$|^(con|prn|aux|nul|com\\d|lpt\\d)(\\.|$)", System.Text.RegularExpressions.RegexOptions.IgnoreCase)) throw new ArgumentException("Windows does not allow that name.");
    }

    /// Items grouped by the folder they are in (Windows' engine takes a group from one folder at a time).
    static List<KeyValuePair<string, IShellItemArray>> Group(List<string> items) {
        var l = new List<KeyValuePair<string, IShellItemArray>>();
        foreach (var g in items.GroupBy(i => Parent(i), StringComparer.OrdinalIgnoreCase)) {
            var its = new List<IShellItem>(); foreach (var p in g) { var it = Resolve(p); if (it == null) throw new FileNotFoundException("That is no longer there: " + p); its.Add(it); }
            l.Add(new KeyValuePair<string, IShellItemArray>(g.Key, FX.Array(its)));
        }
        return l;
    }

    /// One run of Windows' copy engine: set up, add the work, go. In test mode: no windows at all.
    void Engine(Job j, IntPtr owner, Action<IFileOperation> add, uint flags) {
        var fo = (IFileOperation)new FXFileOperationClass();
        Check(fo.SetOperationFlags(test ? flags | NO_UI : flags | FOFX_SHOWELEVATIONPROMPT | FOFX_ADDUNDORECORD));
        if (!test && owner != IntPtr.Zero) fo.SetOwnerWindow(owner);
        var sink = new Sink(this, j); uint cookie; Check(fo.Advise(sink, out cookie));
        try {
            add(fo);
            var hr = fo.PerformOperations(); bool aborted; fo.GetAnyOperationsAborted(out aborted);
            if (j.stop) throw new OperationCanceledException();
            if (hr < 0 && hr != CANCELLED) throw new COMException(FX.Why(hr), hr);
            if (hr == CANCELLED || aborted && j.errors.Count == 0) throw new OperationCanceledException(); /* Cancel in Windows' own window */
        } finally { fo.Unadvise(cookie); Marshal.ReleaseComObject(fo); }
    }

    void Progress(Job j, int pct, string item) {
        if (item != null) j.item = item; if (pct >= 0) j.pct = pct;
        if ((DateTime.UtcNow - j.said).TotalMilliseconds < 120) return; j.said = DateTime.UtcNow;
        say("files.job", new { job = j.id, op = j.op, state = "run", pct = j.pct, item = j.item });
    }

    /// Hears Windows' engine as it works: what each item became (for undo), problems, and how far along it is.
    [ComVisible(true)]
    class Sink : IFileOperationProgressSink {
        readonly FilesOps o; readonly Job j;
        public Sink(FilesOps o, Job j) { this.o = o; this.j = j; }
        int Go(IShellItem item) { if (j.stop) return CANCELLED; if (item != null) o.Progress(j, -1, FX.Name(item, FX.SIGDN_NORMALDISPLAY)); return 0; }
        void Bad(IShellItem item, int hr) { if (hr < 0 && hr != CANCELLED) lock (j.errors) j.errors.Add((FX.Name(item, FX.SIGDN_NORMALDISPLAY) ?? "An item") + ": " + FX.Why(hr)); }
        static string P(IShellItem i) { return i == null ? null : FX.Name(i, FX.SIGDN_FILESYSPATH) ?? FX.Name(i, FX.SIGDN_DESKTOPABSOLUTEPARSING); }
        public int StartOperations() { return 0; }
        public int FinishOperations(int hr) { return 0; }
        public int PreRenameItem(uint f, IShellItem i, string n) { return Go(i); }
        public int PostRenameItem(uint f, IShellItem i, string n, int hr, IShellItem made) { Bad(i, hr); var to = P(made); if (hr >= 0 && to != null) j.step.renamed.Add(new[] { to, FX.Name(i, FX.SIGDN_PARENTRELATIVEPARSING) ?? Path.GetFileName(P(i) ?? "") }); return 0; }
        public int PreMoveItem(uint f, IShellItem i, IShellItem to, string n) { return Go(i); }
        public int PostMoveItem(uint f, IShellItem i, IShellItem to, string n, int hr, IShellItem made) { Bad(i, hr); var a = P(i); var b = P(made); if (hr >= 0 && a != null && b != null && TopLevel(to)) j.step.moved.Add(new[] { a, b }); return 0; }
        public int PreCopyItem(uint f, IShellItem i, IShellItem to, string n) { return Go(i); }
        public int PostCopyItem(uint f, IShellItem i, IShellItem to, string n, int hr, IShellItem made) { Bad(i, hr); var b = P(made); if (hr >= 0 && b != null && TopLevel(to)) j.step.made.Add(b); return 0; }
        public int PreDeleteItem(uint f, IShellItem i) { return Go(i); }
        public int PostDeleteItem(uint f, IShellItem i, int hr, IShellItem made) { Bad(i, hr); if (hr >= 0 && made != null) { var orig = P(i); var bin = FX.Name(made, FX.SIGDN_DESKTOPABSOLUTEPARSING); if (orig != null && bin != null) j.step.binned.Add(new[] { orig, bin }); } return 0; }
        public int PreNewItem(uint f, IShellItem folder, string n) { return Go(null); }
        public int PostNewItem(uint f, IShellItem folder, string n, string t, uint a, int hr, IShellItem made) { Bad(folder, hr); var b = P(made); if (hr >= 0 && b != null) j.step.made.Add(b); return 0; }
        public int UpdateProgress(uint total, uint sofar) { if (j.stop) return CANCELLED; o.Progress(j, total == 0 ? 0 : (int)Math.Min(100, sofar * 100L / total), null); return 0; }
        public int ResetTimer() { return 0; }
        public int PauseTimer() { return 0; }
        public int ResumeTimer() { return 0; }
        /// Only what lands in the folder that was asked for counts as "made" (not every file inside a copied folder).
        bool TopLevel(IShellItem to) { var p = P(to); return p == null || j.folders.Contains(p); }
    }

    /// To the Recycle Bin (forever: false), or gone for good (forever: true; Files has already asked). In the Recycle Bin itself,
    /// a delete is always for good.
    void Delete(Job j, IntPtr owner, List<string> items, bool forever) {
        bool inBin = items.All(IsBinPath); foreach (var i in items) j.folders.Add(inBin ? "recycle-bin" : Parent(i));
        uint flags = forever || inBin ? FOF_NOCONFIRMATION : FOF_ALLOWUNDO | FOFX_RECYCLEONDELETE | FOF_NOCONFIRMATION | (test ? 0 : FOF_WANTNUKEWARNING); /* Windows warns if something can't go to the bin and would be gone for good */
        Engine(j, owner, fo => { foreach (var a in Group(items)) Check(fo.DeleteItems(a.Value)); }, flags);
        if (!forever && !inBin) j.folders.Add("recycle-bin");
    }

    /// Out of the Recycle Bin, back where each came from: Windows' own "Restore" (the bin's undelete command).
    void Restore(Job j, IntPtr owner, List<string> items) {
        var froms = new List<string>();
        foreach (var p in items) { var it = Resolve(p); if (it == null) throw new FileNotFoundException("That is no longer in the Recycle Bin."); var from = FX.Text(it, FX.DeletedFrom); var nm = FX.Name(it, FX.SIGDN_NORMALDISPLAY); if (from != null) { j.folders.Add(from); if (nm != null) froms.Add(Path.Combine(from, nm)); } }
        FilesMenu.Verb(items, "undelete", owner, test);
        j.folders.Add("recycle-bin"); j.step.made.AddRange(froms.Where(f => File.Exists(f) || Directory.Exists(f)));
        j.step.op = "restore";
    }
    void RestoreBinned(Job j, IntPtr owner, List<string[]> binned) {
        var there = binned.Where(b => Resolve(b[1]) != null).ToList(); if (there.Count == 0) throw new FileNotFoundException("Those are no longer in the Recycle Bin.");
        FilesMenu.Verb(there.Select(b => b[1]).ToList(), "undelete", owner, test);
        foreach (var b in there) j.folders.Add(Parent(b[0])); j.folders.Add("recycle-bin");
    }

    static string Unique(string dir, string name, string ext) {
        var p = Path.Combine(dir, name + ext); for (int n = 2; File.Exists(p) || Directory.Exists(p); n++) p = Path.Combine(dir, name + " (" + n + ")" + ext); return p;
    }

    /// Compress to a zip next to the first item ("Report.zip", or "Report (2).zip" if that is taken).
    void Zip(Job j, List<string> items, string name) {
        var dir = Parent(items[0]); var zip = Unique(dir, name != "" ? Path.GetFileNameWithoutExtension(name) : items.Count == 1 ? Path.GetFileNameWithoutExtension(items[0].TrimEnd('\\')) : Path.GetFileName(dir.TrimEnd('\\')) ?? "Archive", ".zip");
        Guard(new[] { zip }); j.folders.Add(dir);
        var files = new List<KeyValuePair<string, string>>(); long total = 0;
        foreach (var i in items) {
            if (Directory.Exists(i)) { var root = Parent(i); foreach (var f in Directory.EnumerateFiles(i, "*", SearchOption.AllDirectories)) { files.Add(new KeyValuePair<string, string>(f, f.Substring(root.Length).TrimStart('\\'))); try { total += new FileInfo(f).Length; } catch { } } }
            else if (File.Exists(i)) { files.Add(new KeyValuePair<string, string>(i, Path.GetFileName(i))); try { total += new FileInfo(i).Length; } catch { } }
            else throw new FileNotFoundException("That is no longer there: " + i);
        }
        long done = 0;
        try {
            using (var z = ZipFile.Open(zip, ZipArchiveMode.Create)) {
                foreach (var i in items.Where(Directory.Exists)) if (!Directory.EnumerateFileSystemEntries(i).Any()) z.CreateEntry(Path.GetFileName(i.TrimEnd('\\')) + "/"); /* an empty folder still counts */
                foreach (var f in files) {
                    if (j.stop) throw new OperationCanceledException();
                    Progress(j, total == 0 ? 0 : (int)(done * 100 / total), Path.GetFileName(f.Key));
                    z.CreateEntryFromFile(f.Key, f.Value.Replace('\\', '/'), CompressionLevel.Optimal); try { done += new FileInfo(f.Key).Length; } catch { }
                }
            }
        } catch { try { File.Delete(zip); } catch { } throw; }
        j.step.made.Add(zip);
    }

    /// Extract all: Windows' own zip reader copies everything out into a new folder named after the zip.
    void Unzip(Job j, IntPtr owner, string zip, string to) {
        var it = FX.Item(zip); if (it == null) throw new FileNotFoundException("That zip is no longer there.");
        var dest = to != "" ? to : Unique(Parent(zip), Path.GetFileNameWithoutExtension(zip), ""); Guard(new[] { dest });
        bool made = !Directory.Exists(dest); Directory.CreateDirectory(dest); j.folders.Add(Parent(dest)); j.folders.Add(dest);
        var kids = FX.Children(it, 100000); if (kids.Count == 0) { j.step.made.Add(dest); return; }
        var group = FX.Array(kids);
        try { Engine(j, owner, fo => Check(fo.CopyItems(group, FX.Item(dest) ?? Missing(dest))), 0); }
        catch { if (made) try { if (!Directory.EnumerateFileSystemEntries(dest).Any()) Directory.Delete(dest); } catch { } throw; }
        j.step.made.Clear(); if (made) j.step.made.Add(dest); else j.step.made.AddRange(kids.Select(k => Path.Combine(dest, FX.Name(k, FX.SIGDN_PARENTRELATIVEPARSING) ?? "")));
    }
}
