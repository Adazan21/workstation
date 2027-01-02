// Files: the part of the shell core that does what Explorer's windows did, for Workstation's own Files screen. Why here and not in
// Workstation.exe or the engine: these are Windows' own pieces (copy engine, right-click menus and their 64-bit add-ons, thumbnails,
// the Recycle Bin, the clipboard), they need a 64-bit Windows program (Workstation.exe is 32-bit, the engine is node), and in the
// whole-desktop edition this is the program that stands in for Explorer. The screen asks over the pipe (Shell.cs passes it on):
//   files.list {path | place}        what is there (FilesList.cs); places: this-pc, home, recycle-bin, network
//   files.places                     your folders, drives and the Recycle Bin, for the side of the window
//   files.thumbs {paths, size}       thumbnails and icons, sent one by one as files.thumb {path, size, img, thumb}
//   files.peek {paths}               Home's folder cards: for each folder, how many things are in it, the size of its files, and its
//                                    newest few files (for a peek of their pictures); off the Windows thread, never slowing the list
//   files.run {path, verb}           open a file with its app (or "openas": Windows' Open with); a folder or a shortcut to one
//                                    answers {folder} so Files opens it itself
//   files.op {op, items, to, name, path, forever}   a job for Windows' copy engine (FilesOps.cs): copy, move, rename, new,
//                                    delete, restore, zip, unzip, empty-bin; how it goes arrives as files.job events
//   files.stop {job}   files.undo   files.clip {how: copy | cut | paste | peek, items, to}
//   files.menu / files.menu.do       Windows' own right-click menu (FilesMenu.cs)
//   files.props {items}              Windows' own Properties window
//   files.watch {path}               files.changed {path} when something in that folder changes (another app saved a file...)
//   files.preview {path, size}       the preview pane: a picture, the start of a text file, and the details (FilesPreview.cs)
//   files.dragout {items}            a drag out of Files into another app, by Windows' own drag (FilesDrag.cs)
//   files.search / files.index ...   search as you type over our own index of every name (FilesSearch.cs, FilesIndex.cs)
// In test mode nothing opens a window, nothing is run, the real clipboard and the real Recycle Bin are never changed, and jobs only
// touch the temp folder.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Threading.Tasks;

class FilesPart : IShellPart {
    public string Name { get { return "files"; } }
    ShellContext ctx; FXThread t; FilesThumbs thumbs; FilesOps ops; FilesMenu menu; FileSystemWatcher watch; System.Threading.Timer changed; string watched;
    List<string> testClip = new List<string>(); bool testCut; bool clipOurs;

    public void Start(ShellContext c) {
        ctx = c; t = new FXThread("files"); thumbs = new FilesThumbs(c.Say); ops = new FilesOps(c.Test, c.Say); menu = new FilesMenu(t, c.Test);
        index = new FilesIndex(c.Test, c.Say); search = new FXSearch(index, c.Say, c.Test);
        if (!c.Test) { /* the real index: every fixed drive, kept in data\shell\search; started a little after sign-in, when the PC is less busy */
            var store = Path.Combine(Core.Dir, "search"); Directory.CreateDirectory(store);
            System.Threading.ThreadPool.QueueUserWorkItem(_ => search.LoadUsed(Path.Combine(store, "used.tsv"))); /* what you opened lately (Windows' Recent shortcuts are read one by one): off the desktop's thread */
            indexStart = new System.Threading.Timer(_ => { try { index.Start(FilesIndex.FixedDrives(), store, true); } catch (Exception x) { Core.Log("files index could not start: " + x.Message); } }, null, 45000, System.Threading.Timeout.Infinite); /* 45 s after sign-in: the apps that start with Windows go first */
        }
    }
    FilesIndex index; FXSearch search; System.Threading.Timer indexStart;
    /// Checks only: an index of folders a check names, kept in a folder of its own inside the temp folder (never the real one in data\).
    object IndexNow(Dictionary<string, object> q) {
        if (!ctx.Test) return index.Status("running");
        var roots = Strings(q, "roots"); var store = Q.S(q, "store");
        if (roots.Count == 0 || store == "" || !FilesOps.InTemp(store)) throw new ArgumentException("say roots and a store inside the temp folder");
        if (Q.B(q, "used")) search.LoadUsed(Path.Combine(store, "used.tsv"));
        index.Start(roots.Where(r => r != "fixed").Concat(roots.Contains("fixed") ? FilesIndex.FixedDrives() : new List<string>()), store, Q.B(q, "refresh"));
        return index.Status("starting");
    }
    public void Stop() { try { index.StopAll(); } catch { } try { if (watch != null) watch.Dispose(); } catch { } if (!ctx.Test && clipOurs) try { t.Run(() => FX.OleFlushClipboard(), 2000); } catch { } /* what you copied stays copyable after the shell ends */ }

    IntPtr Owner { get { return ctx.Test ? IntPtr.Zero : N.GetForegroundWindow(); } }
    static List<string> Strings(Dictionary<string, object> q, string k) { var l = new List<string>(); object o; if (q.TryGetValue(k, out o) && o is System.Collections.IEnumerable && !(o is string)) foreach (var x in (System.Collections.IEnumerable)o) if (x != null && Convert.ToString(x) != "") l.Add(Convert.ToString(x)); return l; }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "files.list": { var path = Q.S(q, "path"); var place = Q.S(q, "place"); var net = string.Equals(place, "network", StringComparison.OrdinalIgnoreCase) || string.Equals(path, "network", StringComparison.OrdinalIgnoreCase) || path.StartsWith(@"\\") && path.IndexOf("\\\\?\\", StringComparison.Ordinal) < 0; /* Network (or a computer on it): looking round the network can hang for a long time, so it runs on a thread of its own and never holds up the rest of Files */ answer = path.IndexOf("\\\\?\\", StringComparison.Ordinal) >= 0 ? OwnThread(() => FilesList.List(path, place), 60000) : net ? OwnThread(() => FilesList.List(path, place), 12000, "The network is taking too long to answer.") : t.Async(() => FilesList.List(path, place), 9000); return true; } /* a phone's folder: on a thread of its own, with longer to answer (over USB a big Camera folder takes a while), so the rest of Files never waits behind it */ /* every Files request that waits on Windows answers later (a Task): the core's own thread never waits */
            case "files.places": answer = t.Async(() => Sides(), 9000); return true;
            case "files.peek": { var paths = Strings(q, "paths"); answer = Task.Run(() => (object)paths.Take(24).Select(Peek).ToList()); return true; }
            case "files.thumbs": answer = new { queued = thumbs.Ask(Strings(q, "paths"), q.ContainsKey("size") ? (int)Q.L(q, "size") : 96) }; return true;
            case "files.run": answer = Run(Q.S(q, "path"), Q.S(q, "verb")); return true;
            case "files.op": answer = ops.Start(q, Owner); return true;
            case "files.stop": answer = ops.Stop((int)Q.L(q, "job")); return true;
            case "files.undo": answer = ops.Undo(Owner); return true;
            case "files.undo?": answer = new { count = ops.UndoCount, what = ops.UndoWhat }; return true;
            case "files.clip": answer = Clip(Q.S(q, "how"), Strings(q, "items"), Q.S(q, "to")); return true;
            case "files.menu": answer = menu.Build(Strings(q, "items"), Q.S(q, "folder"), Q.B(q, "extended"), Q.B(q, "ownSendTo")); return true;
            case "files.menu.do": answer = menu.Do((int)Q.L(q, "menu"), (uint)Q.L(q, "cmd"), (int)Q.L(q, "x"), (int)Q.L(q, "y"), Owner); return true;
            case "files.props": answer = Props(Strings(q, "items")); return true;
            case "files.watch": answer = Watch(Q.S(q, "path")); return true;
            case "files.preview": { var path = Q.S(q, "path"); var sz = q.ContainsKey("size") ? (int)Q.L(q, "size") : 720; answer = t.Async(() => FilesPreview.Make(path, sz), 15000); return true; }
            case "files.dragout": answer = FilesDrag.Out(t, Strings(q, "items"), ctx.Test); return true;
            case "files.search": answer = search.Ask(q); return true;
            case "files.search.stop": answer = search.Stop(Q.S(q, "search")); return true; /* "search", not "id": the request's own id is "id" */
            case "files.used": search.Used(Q.S(q, "path")); answer = new { ok = true }; return true;
            case "files.index.status": answer = index.Status(); return true;
            case "files.index": answer = IndexNow(q); return true;
            case "files.index.stop": if (!ctx.Test) throw new InvalidOperationException("The index only stops in test mode."); index.StopAll(); answer = index.Status("stopped"); return true;
        }
        return false;
    }

    static System.Threading.Tasks.Task<object> OwnThread(Func<object> f, int ms, string slow = "The phone is taking too long to answer. Is it unlocked, and set to File transfer?") {
        var done = new System.Threading.Tasks.TaskCompletionSource<object>();
        var th = new System.Threading.Thread(() => { try { done.TrySetResult(f()); } catch (Exception x) { done.TrySetException(x); } }) { IsBackground = true, Name = "files phone list" };
        th.SetApartmentState(System.Threading.ApartmentState.STA); th.Start();
        System.Threading.Tasks.Task.Delay(ms).ContinueWith(_ => done.TrySetException(new TimeoutException(slow)));
        return done.Task;
    }

    /// A folder at a glance (Home's cards): how many things are in it (its top level only), the size of its files, and its newest files.
    /// Reads names and dates only, never opens a file, and stops counting at 20,000 (a huge Downloads still answers at once).
    static object Peek(string path) {
        try {
            var d = new DirectoryInfo(path); if (!d.Exists) return new Dictionary<string, object> { { "path", path }, { "missing", true } };
            int n = 0; long bytes = 0; bool more = false; var newest = new List<FileInfo>();
            foreach (var x in d.EnumerateFileSystemInfos()) {
                if ((x.Attributes & (FileAttributes.Hidden | FileAttributes.System)) != 0) continue;
                if (++n > 20000) { more = true; break; }
                var f = x as FileInfo; if (f == null) continue; bytes += f.Length;
                if (newest.Count < 4 || f.LastWriteTimeUtc > newest[newest.Count - 1].LastWriteTimeUtc) { newest.Add(f); newest.Sort((a, b) => b.LastWriteTimeUtc.CompareTo(a.LastWriteTimeUtc)); if (newest.Count > 4) newest.RemoveAt(4); }
            }
            return new Dictionary<string, object> { { "path", path }, { "count", Math.Min(n, 20000) }, { "more", more }, { "bytes", bytes },
                { "newest", newest.Select(f => new Dictionary<string, object> { { "path", f.FullName }, { "name", f.Name }, { "at", FilesList.Ms(f.LastWriteTimeUtc) }, { "size", f.Length }, { "ext", f.Extension.ToLowerInvariant() } }).ToList() } };
        } catch (Exception x) { return new Dictionary<string, object> { { "path", path }, { "error", x.Message } }; }
    }

    object Sides() {
        var info = new FXBinInfo { cbSize = Marshal.SizeOf(typeof(FXBinInfo)) }; FX.SHQueryRecycleBin(null, ref info);
        return new { mine = FilesList.MyFolders(), drives = FilesList.Drives(), devices = FilesList.Devices(), bin = new { items = info.items, size = info.size }, home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) };
    }

    /// Opens a file with its own app, the way a double-click in Explorer does, through the shell's launcher (Launcher.cs: on a thread
    /// of its own, never Windows' error boxes). A file with no app gets Windows' own "Open with" as the next try. Folders stay in Files.
    object Run(string path, string verb) {
        if (path == "") throw new ArgumentException("say path");
        if (verb == "" && Directory.Exists(path)) return new { folder = path };
        if (verb == "" && path.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase)) { var to = FilesList.LinkTarget(path); if (to != null && Directory.Exists(to)) return new { folder = to }; }
        if (ctx.Test) return new { would = verb == "" ? "open" : verb, path, test = true };
        System.Threading.ThreadPool.QueueUserWorkItem(_ => search.Used(path)); /* what you open comes first in searches */
        var steps = new List<LaunchStep>();
        if (verb == "" || verb == "open") { var why = Launcher.CantShow(path); if (why != null) throw new InvalidOperationException("Windows could not open " + Path.GetFileName(path.TrimEnd('\\')) + ": " + why); } /* at once, not 45 s later (Activate.cs) */
        if (File.Exists(path) || Directory.Exists(path)) {
            var dir = Path.GetDirectoryName(path);
            steps.Add(Launcher.ShellStep(verb == "" ? "open" : verb, path, null, verb == "" ? null : verb, dir));
            if (verb == "") steps.Add(Launcher.ShellStep("openas", path, null, "openas", dir));
        } else steps.Add(new LaunchStep("open", s => OpenVirtual(path, verb, s))); /* inside a zip, in the Recycle Bin: by Windows' own item, not a path */
        var name = Path.GetFileName(path.TrimEnd('\\'));
        var job = new LaunchJob { app = path, from = "files", family = verb == "" || verb == "open" ? Launcher.FamilyFor(path) : null }; /* a Store app opens it: its window is watched for, as Windows' own answer can come late (Launcher.cs) */
        return Launcher.Run(job, steps.ToArray()).ContinueWith(done => {
            bool known, ok; int pid; string how, why; done.Result.Snap(out known, out ok, out pid, out how, out why);
            if (known && !ok) throw new InvalidOperationException("Windows could not open " + name + ": " + why);
            return (object)new Dictionary<string, object> { { "started", known }, { "pending", !known }, { "how", how }, { "pid", pid } };
        });
    }
    static bool OpenVirtual(string path, string verb, LaunchStep s) {
        IntPtr pidl; uint a; if (FX.SHParseDisplayName(path, IntPtr.Zero, out pidl, 0, out a) != 0) { s.error = "That is no longer there."; return false; }
        try {
            var e = new FXExec { cbSize = Marshal.SizeOf(typeof(FXExec)), fMask = 0xC /* SEE_MASK_INVOKEIDLIST */ | 0x400 /* SEE_MASK_FLAG_NO_UI */ | 0x100 /* SEE_MASK_NOASYNC */, lpVerb = verb == "" ? null : verb, nShow = 1, lpIDList = pidl };
            if (!FX.ShellExecuteEx(ref e)) { s.error = new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()).Message; return false; }
            return true;
        } finally { FX.CoTaskMemFree(pidl); }
    }

    /// Windows' own Properties window: one item, or several together.
    object Props(List<string> items) {
        if (items.Count == 0) throw new ArgumentException("say items");
        if (ctx.Test) return new { would = "properties", items, test = true };
        var owner = Owner;
        return t.Async(() => {
            if (items.Count == 1 && (File.Exists(items[0]) || Directory.Exists(items[0]))) { if (FX.SHObjectProperties(owner, 2 /* SHOP_FILEPATH */, items[0], null) == 0) throw new InvalidOperationException("Windows could not show its Properties window."); return (object)new { shown = true }; }
            var its = items.Select(p => FX.Item(p)).ToList(); if (its.Any(i => i == null)) throw new FileNotFoundException("That is no longer there.");
            var data = DataOf(its); var hr = FX.SHMultiFileProperties(data, 0); if (hr != 0) throw new COMException(FX.Why(hr), hr);
            return new { shown = true };
        }, 9000);
    }

    // ---- the clipboard, the same way Explorer fills it (files, the shell's own list, and "cut or copy"), so any app can paste
    static readonly short CF_HDROP = 15; static short Fmt(string n) { return (short)FX.RegisterClipboardFormat(n); }

    static IDataObject DataOf(List<IShellItem> its) { return FX.DataOf(its); }
    static void SetEffect(IDataObject d, int effect) {
        var f = new FORMATETC { cfFormat = Fmt("Preferred DropEffect"), dwAspect = DVASPECT.DVASPECT_CONTENT, lindex = -1, tymed = TYMED.TYMED_HGLOBAL };
        var h = FX.GlobalAlloc(0x42 /* GHND */, (UIntPtr)4); var l = FX.GlobalLock(h); Marshal.WriteInt32(l, effect); FX.GlobalUnlock(h);
        var m = new STGMEDIUM { tymed = TYMED.TYMED_HGLOBAL, unionmember = h }; d.SetData(ref f, ref m, true);
    }
    static int Effect(IDataObject d) {
        var f = new FORMATETC { cfFormat = Fmt("Preferred DropEffect"), dwAspect = DVASPECT.DVASPECT_CONTENT, lindex = -1, tymed = TYMED.TYMED_HGLOBAL }; STGMEDIUM m;
        if (d.QueryGetData(ref f) != 0) return 1; try { d.GetData(ref f, out m); } catch { return 1; }
        try { var l = FX.GlobalLock(m.unionmember); var v = Marshal.ReadInt32(l); FX.GlobalUnlock(m.unionmember); return v; } finally { FX.ReleaseStgMedium(ref m); }
    }
    /// The plain list of files any app reads (CF_HDROP).
    public static List<string> Dropped(IDataObject d) {
        var l = new List<string>(); var f = new FORMATETC { cfFormat = CF_HDROP, dwAspect = DVASPECT.DVASPECT_CONTENT, lindex = -1, tymed = TYMED.TYMED_HGLOBAL }; STGMEDIUM m;
        if (d.QueryGetData(ref f) != 0) return l; try { d.GetData(ref f, out m); } catch { return l; }
        try { uint n = FX.DragQueryFile(m.unionmember, 0xFFFFFFFF, null, 0); for (uint i = 0; i < n; i++) { var sb = new StringBuilder(1024); FX.DragQueryFile(m.unionmember, i, sb, sb.Capacity); l.Add(sb.ToString()); } } finally { FX.ReleaseStgMedium(ref m); }
        return l;
    }
    public static List<string> Formats(IDataObject d) {
        var l = new List<string>(); IEnumFORMATETC e = null; try { e = d.EnumFormatEtc(DATADIR.DATADIR_GET); } catch { } if (e == null) return l;
        var one = new FORMATETC[1]; var got = new int[1];
        while (e.Next(1, one, got) == 0 && got[0] == 1) { var id = (ushort)one[0].cfFormat; if (id == 15) l.Add("CF_HDROP"); else { var sb = new StringBuilder(128); l.Add(GetClipboardFormatName(id, sb, 128) > 0 ? sb.ToString() : "#" + id); } }
        return l;
    }
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClipboardFormatName(uint f, StringBuilder s, int n);
    static List<string> Paths(IDataObject d) {
        IShellItemArray a; var id = FX.IID_IShellItemArray; var l = new List<string>();
        if (FX.SHCreateShellItemArrayFromDataObject(d, ref id, out a) == 0 && a != null) { uint n; a.GetCount(out n); for (uint i = 0; i < n; i++) { IShellItem it; if (a.GetItemAt(i, out it) == 0) { var p = FX.Name(it, FX.SIGDN_FILESYSPATH) ?? FX.Name(it, FX.SIGDN_DESKTOPABSOLUTEPARSING); if (p != null) l.Add(p); } } }
        return l.Count > 0 ? l : Dropped(d);
    }

    /// Starts the copy (or, after a cut, the move) of what the clipboard held. A cut is pasted once, as in Explorer.
    object Paste(List<string> what, bool cut, string to) {
        if (what.Count == 0) return new { nothing = true };
        var job = ops.Start(new Dictionary<string, object> { { "op", cut ? "move" : "copy" }, { "items", what.ToArray() }, { "to", to } }, Owner);
        if (cut) { if (ctx.Test) testClip.Clear(); else { t.Post(() => FX.OleSetClipboard(null)); clipOurs = false; } }
        return job;
    }

    object Clip(string how, List<string> items, string to) {
        switch (how) {
            case "copy": case "cut": {
                if (items.Count == 0) throw new ArgumentException("say items");
                bool cut = how == "cut";
                return t.Async(() => {
                    var its = items.Select(p => FX.Item(p)).ToList(); if (its.Any(i => i == null)) throw new FileNotFoundException("That is no longer there.");
                    var d = DataOf(its); SetEffect(d, cut ? 2 : 1); var formats = Formats(d); var files = Dropped(d);
                    if (ctx.Test) { testClip = items.ToList(); testCut = cut; return (object)new { count = items.Count, cut, formats, files, real = false }; } /* the person's own clipboard is left alone in test mode */
                    var hr = FX.OleSetClipboard(d); if (hr != 0) throw new COMException("Windows' clipboard is busy. Try again.", hr); clipOurs = true;
                    return new { count = items.Count, cut, formats, files, real = true };
                }, 9000);
            }
            case "peek": {
                if (ctx.Test) return new { count = testClip.Count, cut = testCut, items = testClip.Take(50).ToList(), real = false };
                return t.Async(() => {
                    object o; if (FX.OleGetClipboard(out o) != 0 || o == null) return (object)new { count = 0 };
                    var d = (IDataObject)o; var p = Paths(d); return new { count = p.Count, cut = p.Count > 0 && Effect(d) == 2, items = p.Take(50).ToList(), real = true };
                }, 9000);
            }
            case "paste": {
                if (to == "") throw new ArgumentException("say to");
                if (ctx.Test) return Paste(testClip.ToList(), testCut, to);
                var owner = Owner;
                return t.Async(() => { object o; if (FX.OleGetClipboard(out o) != 0 || o == null) return null; var d = (IDataObject)o; return new Tuple<List<string>, bool>(Paths(d), Effect(d) == 2); }, 9000)
                    .ContinueWith(got => { var g = got.Result as Tuple<List<string>, bool>; return ctx.Desk(() => Paste(g == null ? new List<string>() : g.Item1, g != null && g.Item2, to)); }).Unwrap(); /* the job starts on the desktop's thread, like every other */
            }
        }
        throw new ArgumentException("files.clip: say how: copy, cut, paste or peek");
    }

    /// Follows one folder at a time (the one on screen): another app saving, adding or removing a file there is shown at once.
    object Watch(string path) {
        if (watch != null) { watch.Dispose(); watch = null; } watched = null;
        if (path == "" || !Directory.Exists(path)) return new { watching = false };
        try {
            watch = new FileSystemWatcher(path) { IncludeSubdirectories = false, NotifyFilter = NotifyFilters.FileName | NotifyFilters.DirectoryName | NotifyFilters.Size | NotifyFilters.LastWrite | NotifyFilters.Attributes };
            FileSystemEventHandler f = (s, e) => Changed(); watch.Created += f; watch.Deleted += f; watch.Changed += f; watch.Renamed += (s, e) => Changed();
            watch.EnableRaisingEvents = true; watched = path;
        } catch (Exception x) { Core.Log("files: cannot follow " + path + ": " + x.Message); return new { watching = false }; }
        return new { watching = true };
    }
    void Changed() {
        var p = watched; if (p == null) return;
        if (changed != null) changed.Dispose();
        changed = new System.Threading.Timer(_ => ctx.Say("files.changed", new { path = p }), null, 300, System.Threading.Timeout.Infinite); /* a burst of changes is told once */
    }
}
