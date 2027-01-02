// Files: our own index of every file name on your drives, so search answers as you type (Windows' own search waits on its indexer,
// which only covers some folders and takes ages). How it works:
//   - Each fixed drive is read once, in the background, at the PC's lowest priority (background mode: low CPU and disk priority), by
//     Windows' fastest plain folder reader (FindFirstFileEx with large fetches and no short names). It pauses while a game or anything
//     else is full screen. No administrator rights are needed (the NTFS change journal and master file table would need them).
//   - What it read is kept compactly: per entry a parent number, where its name starts in one shared block of UTF-8 bytes, its size,
//     its time (minutes) and a few flags; about 40 bytes for a file on average. It is saved in data\shell\search\ so the next start is
//     instant, and read again in the background a few minutes after that start to catch what changed while the shell was off.
//   - While running, Windows tells us about every change on each drive (one ReadDirectoryChangesW per drive root): new, deleted and
//     renamed files go into a small list beside the big one, and the big one is read again quietly once that list grows long.
//   - Places nobody looks for files in (Windows, Program Files' insides are fine; Windows\WinSxS, AppData, node_modules, .git, the
//     Recycle Bin, System Volume Information...) are marked "system": search leaves them out unless asked (all:) or nothing else matches.
// Searching is in FilesSearch.cs. In test mode nothing starts by itself: a check builds an index of its own temp folder, kept in temp.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

/// One drive (or, in checks, one folder) as read: every entry under it. Never changed once made, so searches read it with no lock.
class FXVol {
    public const byte DIR = 1, HIDDEN = 2, SYSTEM = 4, NOISE = 8, MINE = 16, LINK = 32, PROG = 64;
    public string Root; public int N; public int[] Par, Start; public byte[] Names; public long[] Size; public int[] Time; public byte[] Flag;
    public int Dirs; public long Ms; public DateTime Made;
    public int NameEnd(int i) { return i + 1 < N ? Start[i + 1] : Names.Length; }
    public string Name(int i) { return Encoding.UTF8.GetString(Names, Start[i], NameEnd(i) - Start[i]); }
    /// The full path of entry i, walking up its parents.
    public string PathOf(int i) {
        if (i == 0) return Root;
        var parts = new List<string>(); for (int p = i; p > 0; p = Par[p]) parts.Add(Name(p));
        var sb = new StringBuilder(Root.TrimEnd('\\')); for (int k = parts.Count - 1; k >= 0; k--) sb.Append('\\').Append(parts[k]); return sb.ToString();
    }
    public long Bytes { get { return (long)N * (4 + 4 + 8 + 4 + 1) + Names.Length; } }
}

static class FXFind {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct WFD { public uint attrs; public uint c0, c1, a0, a1, w0, w1; public uint sizeHigh, sizeLow, res0, res1; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 14)] public string alt; }
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr FindFirstFileEx(string name, int level, out WFD data, int op, IntPtr filter, int flags);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] public static extern bool FindNextFile(IntPtr h, out WFD data);
    [DllImport("kernel32")] public static extern bool FindClose(IntPtr h);
    [DllImport("kernel32")] public static extern IntPtr GetCurrentThread();
    [DllImport("kernel32")] public static extern bool SetThreadPriority(IntPtr t, int p);
    [DllImport("shell32")] public static extern int SHQueryUserNotificationState(out int state);
    public static readonly IntPtr BAD = new IntPtr(-1);
    public const int BASIC = 1, LARGE_FETCH = 2;
    /// The long-path form Windows' folder reader needs past 260 characters.
    public static string Long(string p) { return p.StartsWith(@"\\?\") ? p : p.StartsWith(@"\\") ? @"\\?\UNC\" + p.Substring(2) : @"\\?\" + p; }
    public static int Minutes(uint lo, uint hi) { long ft = ((long)hi << 32) | lo; if (ft <= 116444736000000000L) return 0; return (int)Math.Min(int.MaxValue, (ft - 116444736000000000L) / 600000000L); }
    /// A game, a film or a slideshow full screen (or Windows' "busy" state): the index waits.
    public static bool Busy() { int s; try { if (SHQueryUserNotificationState(out s) != 0) return false; } catch { return false; } return s == 2 /* QUNS_BUSY: a full-screen app */ || s == 3 /* QUNS_RUNNING_D3D_FULL_SCREEN */ || s == 4 /* QUNS_PRESENTATION_MODE */; }
    /// The calling thread at background priority (low CPU, low disk and memory priority) until Normal is called.
    public static void Background(bool on) { try { SetThreadPriority(GetCurrentThread(), on ? 0x00010000 /* THREAD_MODE_BACKGROUND_BEGIN */ : 0x00020000 /* THREAD_MODE_BACKGROUND_END */); } catch { } }
}

class FilesIndex {
    readonly bool test; readonly Action<string, object> say; readonly object gate = new object();
    public string Store; public List<string> Roots = new List<string>();
    volatile FXVol[] vols = new FXVol[0];
    public FXVol[] Vols { get { return vols; } }
    /// Changes Windows told us about since each drive was read: new entries (by lower-case path) and gone paths.
    public readonly Dictionary<string, FXExtra> Extras = new Dictionary<string, FXExtra>(StringComparer.OrdinalIgnoreCase);
    public readonly HashSet<string> Gone = new HashSet<string>(StringComparer.OrdinalIgnoreCase);    public int Version; /* goes up with every change, so a search can tell its answers are current */
    readonly List<FileSystemWatcher> watchers = new List<FileSystemWatcher>();
    Thread worker; volatile bool stop; public volatile bool Building; public volatile string BuildingRoot; public volatile int BuildingCount; public volatile bool Paused;
    readonly AutoResetEvent kick = new AutoResetEvent(false); readonly HashSet<string> again = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    public string Home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
    public long LoadMs; public DateTime Started = DateTime.UtcNow; DateTime lastChange = DateTime.MinValue;

    public class FXExtra { public string path, name; public bool dir, hidden; public long size; public int time; public byte flag; }

    public FilesIndex(bool test, Action<string, object> say) { this.test = test; this.say = say; }

    /// The drives the real index covers: every fixed drive (internal disks and USB disks that say they are fixed).
    public static List<string> FixedDrives() { var l = new List<string>(); foreach (var d in Environment.GetLogicalDrives()) if (FX.GetDriveType(d) == 3) l.Add(d); return l; }

    /// Starts: reads what was saved (instant), then keeps every drive current in the background.
    public void Start(IEnumerable<string> roots, string store, bool refreshSoon) {
        StopAll(); stop = false; Store = store; Roots = roots.Select(r => r.TrimEnd('\\') + (r.Length <= 3 ? "\\" : "")).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        Directory.CreateDirectory(store);
        worker = new Thread(() => Work(refreshSoon)) { IsBackground = true, Name = "files index", Priority = ThreadPriority.Lowest }; worker.Start();
    }
    public void StopAll() {
        stop = true; kick.Set();
        lock (gate) { foreach (var w in watchers) try { w.EnableRaisingEvents = false; w.Dispose(); } catch { } watchers.Clear(); }
        var t = worker; if (t != null && t != Thread.CurrentThread) t.Join(3000); worker = null; Building = false;
    }
    public bool Running { get { return worker != null && !stop; } }

    void Work(bool refreshSoon) {
        FXFind.Background(true);
        try {
            var t0 = DateTime.UtcNow; var loaded = new List<FXVol>();
            foreach (var r in Roots) { var v = Load(r); if (v != null) loaded.Add(v); }
            if (loaded.Count > 0) { vols = loaded.ToArray(); LoadMs = (long)(DateTime.UtcNow - t0).TotalMilliseconds; Changed("loaded"); }
            foreach (var r in Roots) Watch(r);
            var missing = Roots.Where(r => !vols.Any(v => Same(v.Root, r))).ToList();
            foreach (var r in missing) { if (stop) return; Build(r); }
            /* what was saved was read last time: after a quiet few minutes, read it again to catch what changed while the shell was off */
            if (refreshSoon && missing.Count < Roots.Count) { if (kick.WaitOne(test ? 0 : 3 * 60 * 1000) && stop) return; foreach (var r in Roots.Except(missing)) { if (stop) return; Build(r); } }
            while (!stop) {
                kick.WaitOne(60 * 1000); if (stop) return;
                if ((DateTime.UtcNow - lastChange).TotalSeconds < 120 || FXFind.Busy()) continue; /* only once the drives have been quiet for two minutes, and never during a game */
                List<string> todo; lock (gate) { todo = again.ToList(); again.Clear(); }
                if (Extras.Count + Gone.Count > 20000) todo = Roots.ToList(); /* the change list grew long: read every drive again */
                foreach (var r in todo) { if (stop) return; Build(r); }
            }
        } catch (Exception x) { Core.Log("files index stopped: " + x); }
        finally { FXFind.Background(false); }
    }
    static bool Same(string a, string b) { return string.Equals(a.TrimEnd('\\'), b.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase); }

    // ---- reading a drive
    static readonly HashSet<string> noiseNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "$recycle.bin", "system volume information", "$winreagent", "$windows.~bt", "$windows.~ws", "$sysreset", "config.msi", "msocache", "winsxs", "node_modules", ".git", ".svn", ".hg", "__pycache__", ".cache", ".gradle", ".nuget", ".vs", ".idea", "appdata", "$getcurrent", "windowsapps", "site-packages", "dist-packages", "venv", ".venv", "bower_components", ".tox", ".mypy_cache", ".pytest_cache" };
    static readonly HashSet<string> progNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "program files", "program files (x86)", "programdata" };

    /// Reads one drive or folder whole and puts the new reading in place of the old one. Background priority; waits while full screen.
    public FXVol Build(string root) {
        Building = true; BuildingRoot = root; BuildingCount = 0; var t0 = DateTime.UtcNow; int sinceStart = Version;
        try {
            int cap = 1 << 16, n = 0, ncap = 1 << 20, nlen = 0, dirs = 0;
            var par = new int[cap]; var start = new int[cap]; var size = new long[cap]; var time = new int[cap]; var flag = new byte[cap]; var names = new byte[ncap];
            Func<string, int, long, int, byte, int> add = (name, p, sz, tm, fl) => {
                if (n == cap) { cap *= 2; Array.Resize(ref par, cap); Array.Resize(ref start, cap); Array.Resize(ref size, cap); Array.Resize(ref time, cap); Array.Resize(ref flag, cap); }
                var need = Encoding.UTF8.GetMaxByteCount(name.Length); if (nlen + need > ncap) { while (nlen + need > ncap) ncap *= 2; Array.Resize(ref names, ncap); }
                start[n] = nlen; nlen += Encoding.UTF8.GetBytes(name, 0, name.Length, names, nlen); par[n] = p; size[n] = sz; time[n] = tm; flag[n] = fl; return n++;
            };
            var rootName = root.TrimEnd('\\'); var rootIsDrive = rootName.Length == 2;
            add(rootName, -1, 0, 0, (byte)(FXVol.DIR | (IsMineRoot(root) ? FXVol.MINE : 0)));
            var stack = new Stack<KeyValuePair<int, string>>(); stack.Push(new KeyValuePair<int, string>(0, rootName));
            var home = Home.TrimEnd('\\'); var homeLow = home.ToLowerInvariant(); int read = 0;
            while (stack.Count > 0) {
                if (stop) return null;
                if ((++read & 255) == 0) { while (FXFind.Busy() && !stop) { Paused = true; Thread.Sleep(2000); } Paused = false; BuildingCount = n; }
                var at = stack.Pop(); var dirIndex = at.Key; var dirPath = at.Value; byte pf = flag[dirIndex];
                FXFind.WFD d; var h = FXFind.FindFirstFileEx(FXFind.Long(dirPath + "\\*"), FXFind.BASIC, out d, 0, IntPtr.Zero, FXFind.LARGE_FETCH);
                if (h == FXFind.BAD) continue;
                try {
                    do {
                        var nm = d.name; if (nm == "." || nm == "..") continue;
                        bool isDir = (d.attrs & 0x10) != 0, link = (d.attrs & 0x400) != 0, hid = (d.attrs & 0x2) != 0, sys = (d.attrs & 0x4) != 0;
                        byte f = (byte)((isDir ? FXVol.DIR : 0) | (hid ? FXVol.HIDDEN : 0) | (sys ? FXVol.SYSTEM : 0) | (link ? FXVol.LINK : 0) | (pf & (FXVol.NOISE | FXVol.MINE | FXVol.PROG)));
                        if (isDir) {
                            bool atRoot = dirIndex == 0 && rootIsDrive;
                            if (noiseNames.Contains(nm) || hid && sys || atRoot && (nm.Equals("Windows", StringComparison.OrdinalIgnoreCase) || nm.Equals("$Recycle.Bin", StringComparison.OrdinalIgnoreCase)) || nm.StartsWith(".") && (pf & FXVol.MINE) != 0 && IsHome(dirPath, homeLow)) f = (byte)((f | FXVol.NOISE) & ~FXVol.MINE);
                            else if (atRoot && progNames.Contains(nm)) f = (byte)((f | FXVol.PROG) & ~FXVol.MINE);
                            else if (atRoot && nm.Equals("Users", StringComparison.OrdinalIgnoreCase) && (f & FXVol.MINE) != 0) f = (byte)(f & ~FXVol.MINE); /* other people's folders: not "yours" */
                            var full = dirPath + "\\" + nm;
                            if ((f & FXVol.NOISE) == 0 && string.Equals(full, home, StringComparison.OrdinalIgnoreCase)) f = (byte)(f | FXVol.MINE);
                            var i = add(nm, dirIndex, 0, FXFind.Minutes(d.w0, d.w1), f); dirs++;
                            if (!link) stack.Push(new KeyValuePair<int, string>(i, full)); /* junctions and links are listed, never followed (no loops, no counting a folder twice) */
                        } else add(nm, dirIndex, ((long)d.sizeHigh << 32) | d.sizeLow, FXFind.Minutes(d.w0, d.w1), f);
                    } while (FXFind.FindNextFile(h, out d));
                } finally { FXFind.FindClose(h); }
            }
            Array.Resize(ref names, nlen);
            var v = new FXVol { Root = root, N = n, Par = Shrink(par, n), Start = Shrink(start, n), Size = Shrink(size, n), Time = Shrink(time, n), Flag = Shrink(flag, n), Names = names, Dirs = dirs, Ms = (long)(DateTime.UtcNow - t0).TotalMilliseconds, Made = DateTime.UtcNow };
            lock (gate) {
                var l = vols.Where(x => !Same(x.Root, root)).ToList(); l.Add(v); vols = l.OrderBy(x => Roots.FindIndex(r => Same(r, x.Root))).ToArray();
                /* the changes Windows told us about while reading are kept (they may be newer than the reading); older ones are now in it */
                if (Version == sinceStart) { foreach (var k in Extras.Keys.Where(k => Under(k, root)).ToList()) Extras.Remove(k); Gone.RemoveWhere(g => Under(g, root)); }
            }
            Core.Log("files index: " + root + " read, " + n + " entries in " + v.Ms + " ms");
            try { Save(v); } catch (Exception x) { Core.Log("files index: could not save " + root + ": " + x.Message); }
            Changed("built"); if (!test) Core.TidyAgain = true; return v;
        } finally { Building = false; BuildingRoot = null; }
    }
    static T[] Shrink<T>(T[] a, int n) { if (a.Length == n) return a; var b = new T[n]; Array.Copy(a, b, n); return b; }
    /// A folder a check names is yours; so is any drive but Windows' own (on that one, only your own folder is).
    static bool IsMineRoot(string root) { var r = root.TrimEnd('\\'); if (r.Length > 2) return true; var sys = (Path.GetPathRoot(Environment.SystemDirectory) ?? "C:\\").TrimEnd('\\'); return !string.Equals(r, sys, StringComparison.OrdinalIgnoreCase); }
    static bool IsHome(string dir, string homeLow) { return dir.ToLowerInvariant() == homeLow; }
    public static bool Under(string path, string root) { var r = root.TrimEnd('\\') + "\\"; return path.StartsWith(r, StringComparison.OrdinalIgnoreCase) || string.Equals(path.TrimEnd('\\'), root.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase); }

    void Changed(string why) { Interlocked.Increment(ref Version); try { say("files.index", Status(why)); } catch { } }

    // ---- saved readings: data\shell\search\<name>.idx, raw arrays (read back in a blink)
    string FileFor(string root) { var safe = new string(root.TrimEnd('\\').Select(c => char.IsLetterOrDigit(c) ? c : '_').ToArray()); return Path.Combine(Store, safe + ".idx"); }
    const int MAGIC = 0x31495357; /* "WSI1" */
    void Save(FXVol v) {
        var f = FileFor(v.Root); var tmp = f + ".new";
        using (var s = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 20)) using (var w = new BinaryWriter(s)) {
            w.Write(MAGIC); w.Write(v.Root); w.Write(v.N); w.Write(v.Names.Length); w.Write(v.Dirs); w.Write(v.Ms); w.Write(v.Made.ToBinary());
            Raw(w, v.Par, v.N * 4); Raw(w, v.Start, v.N * 4); Raw(w, v.Size, v.N * 8); Raw(w, v.Time, v.N * 4); w.Write(v.Flag, 0, v.N); w.Write(v.Names, 0, v.Names.Length);
        }
        if (File.Exists(f)) File.Replace(tmp, f, null); else File.Move(tmp, f);
    }
    static void Raw(BinaryWriter w, Array a, int bytes) { var buf = new byte[Math.Min(bytes, 1 << 22)]; for (int off = 0; off < bytes; off += buf.Length) { int c = Math.Min(buf.Length, bytes - off); Buffer.BlockCopy(a, off, buf, 0, c); w.Write(buf, 0, c); } }
    static void Unraw(BinaryReader r, Array a, int bytes) { var buf = new byte[Math.Min(Math.Max(bytes, 1), 1 << 22)]; for (int off = 0; off < bytes; off += buf.Length) { int c = Math.Min(buf.Length, bytes - off); if (r.Read(buf, 0, c) != c) throw new EndOfStreamException(); Buffer.BlockCopy(buf, 0, a, off, c); } }
    FXVol Load(string root) {
        var f = FileFor(root); if (!File.Exists(f)) return null;
        try {
            using (var s = new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 20)) using (var r = new BinaryReader(s)) {
                if (r.ReadInt32() != MAGIC) return null; var v = new FXVol { Root = r.ReadString() }; if (!Same(v.Root, root)) return null;
                v.N = r.ReadInt32(); var nl = r.ReadInt32(); v.Dirs = r.ReadInt32(); v.Ms = r.ReadInt64(); v.Made = DateTime.FromBinary(r.ReadInt64());
                v.Par = new int[v.N]; v.Start = new int[v.N]; v.Size = new long[v.N]; v.Time = new int[v.N]; v.Flag = new byte[v.N]; v.Names = new byte[nl];
                Unraw(r, v.Par, v.N * 4); Unraw(r, v.Start, v.N * 4); Unraw(r, v.Size, v.N * 8); Unraw(r, v.Time, v.N * 4); Unraw(r, v.Flag, v.N); Unraw(r, v.Names, nl);
                return v;
            }
        } catch (Exception x) { Core.Log("files index: saved " + root + " unreadable, reading again: " + x.Message); return null; }
    }

    // ---- live changes: one watcher per drive root (Windows' ReadDirectoryChangesW underneath)
    static readonly string[] quiet = { "\\appdata\\", "\\$recycle.bin", "\\system volume information", "\\node_modules\\", "\\.git\\", "\\windows\\", "\\programdata\\", "\\$winreagent", "\\winsxs\\" };
    void Watch(string root) {
        try {
            var w = new FileSystemWatcher(root) { IncludeSubdirectories = true, InternalBufferSize = 64 * 1024, NotifyFilter = NotifyFilters.FileName | NotifyFilters.DirectoryName | NotifyFilters.Size | NotifyFilters.LastWrite };
            /* every handler is guarded: Windows' change news runs on its own thread, and a path too long for .NET's checks (e.FullPath
               throws past 260 characters) must never take the shell down */
            w.Created += (s, e) => { try { Seen(root, e.FullPath, null); } catch { } }; w.Deleted += (s, e) => { try { Seen(root, null, e.FullPath); } catch { } }; w.Changed += (s, e) => { try { Touched(root, e.FullPath); } catch { } };
            w.Renamed += (s, e) => { string a = null, b = null; try { a = e.FullPath; } catch { } try { b = e.OldFullPath; } catch { } if (a == null && b == null) { lock (gate) again.Add(root); return; } try { Seen(root, a, b); } catch { } };
            w.Error += (s, e) => { lock (gate) again.Add(root); Core.Log("files index: missed changes on " + root + ", reading it again when the PC is quiet"); }; /* too many at once: Windows' buffer overflowed (an install, a big copy): read again later, never in the middle of it */
            w.EnableRaisingEvents = true; lock (gate) watchers.Add(w);
        } catch (Exception x) { Core.Log("files index: cannot follow " + root + ": " + x.Message); }
    }
    /// Whether a folder is somewhere the index does not follow live (caches, AppData, the temp folder...): a search there walks it instead.
    public bool QuietPath(string p) { foreach (var r in Roots) if (Under(p, r)) return Quiet(r, p.TrimEnd('\\') + "\\"); return false; }
    /// A path is quiet when changes there are constant and nobody searches for them (caches, Windows' own folders, packages).
    static bool Quiet(string root, string p) { var r = root.TrimEnd('\\'); if (r.Length > 2 && p.Length > r.Length) p = p.Substring(r.Length); /* a folder a check names: only what is below it counts */ var l = p.ToLowerInvariant(); foreach (var q in quiet) if (l.IndexOf(q, StringComparison.Ordinal) >= 0) { if (q == "\\windows\\" && !(l.Length > 3 && l.Substring(2).StartsWith("\\windows\\"))) continue; return true; } return false; }
    void Seen(string root, string made, string gone) {
        try {
            if ((made == null || Quiet(root, made)) && (gone == null || Quiet(root, gone))) return;
            lock (gate) {
                if (gone != null) { if (!Extras.Remove(gone)) Gone.Add(gone); foreach (var k in Extras.Keys.Where(k => k.StartsWith(gone + "\\", StringComparison.OrdinalIgnoreCase)).ToList()) Extras.Remove(k); }
            }
            if (made != null && !Quiet(root, made)) {
                var x = Add(made);
                if (x != null && x.dir) { /* a folder moved in: everything in it is new here (read the same long-path-safe way as the index) */
                    int n = 0; var stack = new Stack<string>(); stack.Push(made);
                    while (stack.Count > 0 && n <= 50000) { var dir = stack.Pop(); FXFind.WFD d; var h = FXFind.FindFirstFileEx(FXFind.Long(dir + "\\*"), FXFind.BASIC, out d, 0, IntPtr.Zero, FXFind.LARGE_FETCH); if (h == FXFind.BAD) continue; try { do { if (d.name == "." || d.name == "..") continue; var e = Extra(dir + "\\" + d.name, d); lock (gate) Extras[e.path] = e; n++; if (e.dir && (d.attrs & 0x400) == 0) stack.Push(e.path); } while (FXFind.FindNextFile(h, out d)); } finally { FXFind.FindClose(h); } }
                    if (n > 50000) lock (gate) again.Add(root);
                }
            }
            Interlocked.Increment(ref Version); lastChange = DateTime.UtcNow;
        } catch { }
    }
    /// One entry as Windows' folder reader sees it (works past 260 characters, where .NET's FileInfo refuses).
    FXExtra Extra(string p, FXFind.WFD d) {
        bool dir = (d.attrs & 0x10) != 0;
        return new FXExtra { path = p, name = FXSearch.NameOf(p), dir = dir, hidden = (d.attrs & 0x2) != 0, size = dir ? 0 : ((long)d.sizeHigh << 32) | d.sizeLow, time = FXFind.Minutes(d.w0, d.w1), flag = (byte)((dir ? FXVol.DIR : 0) | (Under(p, Home) || !Under(p, Path.GetPathRoot(Home) ?? "C:\\") ? FXVol.MINE : 0)) };
    }
    FXExtra Stat(string p) { FXFind.WFD d; var h = FXFind.FindFirstFileEx(FXFind.Long(p), FXFind.BASIC, out d, 0, IntPtr.Zero, 0); if (h == FXFind.BAD) return null; FXFind.FindClose(h); return Extra(p, d); }
    FXExtra Add(string p) { try { var x = Stat(p); if (x != null) lock (gate) Extras[p] = x; return x; } catch { return null; } }
    void Touched(string root, string p) {
        if (Quiet(root, p)) return; bool have; lock (gate) have = Extras.ContainsKey(p); if (!have) return;
        try { var x = Stat(p); if (x != null) lock (gate) Extras[p] = x; } catch { }
    }
    public List<FXExtra> ExtrasNow() { lock (gate) return Extras.Values.ToList(); }
    public bool IsGone(string path) {
        lock (gate) {
            if (Gone.Count == 0) return false; if (Gone.Contains(path)) return true;
            for (int i = path.LastIndexOf('\\'); i > 2; i = path.LastIndexOf('\\', i - 1)) if (Gone.Contains(path.Substring(0, i))) return true; /* inside a folder that was deleted or renamed */
            return false;
        }
    }
    /// The folder or file at a path in the index: its drive and number, or null. One pass over the names (a few ms per drive).
    public Tuple<FXVol, int> Find(string path) {
        path = path.TrimEnd('\\'); foreach (var v in vols) {
            if (!Under(path, v.Root)) continue; if (Same(path, v.Root)) return Tuple.Create(v, 0);
            var last = Encoding.UTF8.GetBytes(FXSearch.NameOf(path)); int L = last.Length;
            for (int i = 1; i < v.N; i++) {
                int s = v.Start[i]; if (v.NameEnd(i) - s != L) continue; bool eq = true;
                for (int k = 0; k < L; k++) if (FXMatch.Fold[v.Names[s + k]] != FXMatch.Fold[last[k]]) { eq = false; break; }
                if (eq && string.Equals(v.PathOf(i), path, StringComparison.OrdinalIgnoreCase)) return Tuple.Create(v, i);
            }
        }
        return null;
    }
    /// Whether a path is inside what the index covers (a real drive or folder it reads).
    public bool Covers(string path) { return vols.Any(v => Under(path, v.Root)); }

    public object Status(string why = null) {
        var vs = vols; long files = vs.Sum(v => (long)v.N - v.Dirs), dirs = vs.Sum(v => (long)v.Dirs);
        return new {
            why, ready = vs.Length > 0, building = Building, buildingRoot = BuildingRoot, buildingCount = BuildingCount, paused = Paused, files, folders = dirs, changes = Extras.Count + Gone.Count, loadMs = LoadMs,
            bytes = vs.Sum(v => v.Bytes), store = Store, roots = Roots, drives = vs.Select(v => new { root = v.Root, entries = v.N, folders = v.Dirs, ms = v.Ms, made = v.Made.ToString("o"), bytes = v.Bytes, disk = DiskSize(v.Root) }).ToList()
        };
    }
    long DiskSize(string root) { try { return new FileInfo(FileFor(root)).Length; } catch { return 0; } }
}
