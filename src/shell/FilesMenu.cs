// Files: Windows' own right-click menu, item for item. Windows builds the menu exactly as it does for Explorer (with every add-on's
// entries: 7-Zip, Git, VS Code, Open with, Send to...), and Files lists those entries in the desktop's own glass menu instead of
// Windows' grey one, so it looks like the rest of Workstation. Picking an entry runs Windows' own command for it.
//   files.menu {items: [paths]} or {folder} (the empty part of a folder)   → {menu, items: [{id, text, verb, keys, sub, sep, off, on, main, icon}]}
//   files.menu.do {menu, cmd (an entry's id), x, y}                         → {done, verb} or {own: verb}
// Without Explorer, Windows leaves "Send to" out of the menu (seen in Windows Sandbox), so Files adds its own: the same list from
// your SendTo folder (Compressed (zipped) folder, Desktop, Documents, Mail...), each one dropped on the way Explorer's does.
// A few entries are Files' own business, because they work in Files' window (rename in place, the clipboard, delete with undo,
// open a folder in Files rather than Explorer): those come back as {own: verb} for the screen to do. The menu stays alive until
// the next one is built, so commands that finish later (Properties, Send to) still have it.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;

class FilesMenu {
    const uint FIRST = 1, LAST = 0x7FFF, MIIM_STATE = 1, MIIM_ID = 2, MIIM_SUBMENU = 4, MIIM_STRING = 0x40, MIIM_BITMAP = 0x80, MIIM_FTYPE = 0x100, MFT_SEPARATOR = 0x800, MFT_OWNERDRAW = 0x100;
    const uint CMF_NORMAL = 0, CMF_EXPLORE = 4, CMF_CANRENAME = 0x10, CMF_ITEMMENU = 0x80, CMF_EXTENDEDVERBS = 0x100, GCS_VERBW = 4, WM_INITMENUPOPUP = 0x117;
    const uint CMIC_MASK_FLAG_NO_UI = 0x400, CMIC_MASK_UNICODE = 0x4000, CMIC_MASK_ASYNCOK = 0x100000, CMIC_MASK_PTINVOKE = 0x20000000;
    /// Entries Files does itself (see above).
    static readonly HashSet<string> own = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "rename", "delete", "cut", "copy", "paste", "explore", "opennewwindow", "opennewtab", "opennewprocess", "open" };
    readonly FXThread t; readonly bool test;
    IContextMenu cm; IntPtr menu; int token; List<string> paths = new List<string>(); string folder; bool folders; readonly Dictionary<uint, string> verbs = new Dictionary<uint, string>();
    /// Files' own Send to entries: their ids (from OWN up) and the SendTo item each one drops on.
    const uint OWN = 0x8000; readonly Dictionary<uint, string> sendTo = new Dictionary<uint, string>();

    public FilesMenu(FXThread t, bool test) { this.t = t; this.test = test; }

    /// ownSendTo: add Files' own Send to even when Windows gave one (for checks on a PC where Explorer runs).
    public System.Threading.Tasks.Task<object> Build(List<string> items, string dir, bool extended, bool ownSendTo = false) {
        return t.Async(() => {
            Free(); paths = items; folder = dir; verbs.Clear(); sendTo.Clear();
            if (items.Count > 0) {
                var its = items.Select(p => FilesOps.Resolve(p)).ToList(); if (its.Any(i => i == null)) throw new FileNotFoundException("That is no longer there.");
                folders = its.All(i => (FX.Attrs(i, FX.SFGAO_FOLDER | FX.SFGAO_STREAM) & (FX.SFGAO_FOLDER | FX.SFGAO_STREAM)) == FX.SFGAO_FOLDER);
                var a = FX.Array(its); IntPtr p; var bh = FX.BHID_SFUIObject; var id = FX.IID_IContextMenu;
                var hr = a.BindToHandler(IntPtr.Zero, ref bh, ref id, out p); if (hr != 0 || p == IntPtr.Zero) throw new COMException("Windows has no menu for these.", hr);
                cm = (IContextMenu)Marshal.GetObjectForIUnknown(p); Marshal.Release(p);
            } else {
                var f = FX.Item(dir); if (f == null) throw new FileNotFoundException("That folder is no longer there.");
                IntPtr p; var bh = FX.BHID_SFObject; var id = FX.IID_IShellFolder;
                if (f.BindToHandler(IntPtr.Zero, ref bh, ref id, out p) != 0 || p == IntPtr.Zero) throw new InvalidOperationException("Windows has no menu for this folder.");
                var sf = (IShellFolder)Marshal.GetObjectForIUnknown(p); Marshal.Release(p); var cid = FX.IID_IContextMenu; IntPtr m;
                var hr = sf.CreateViewObject(t.Window, ref cid, out m); if (hr != 0 || m == IntPtr.Zero) throw new COMException("Windows has no menu for this folder.", hr);
                cm = (IContextMenu)Marshal.GetObjectForIUnknown(m); Marshal.Release(m); folders = true;
            }
            menu = FX.CreatePopupMenu();
            var qh = cm.QueryContextMenu(menu, 0, FIRST, LAST, CMF_NORMAL | CMF_EXPLORE | (items.Count > 0 ? CMF_CANRENAME | CMF_ITEMMENU : 0) | (extended ? CMF_EXTENDEDVERBS : 0));
            if (qh < 0) throw new COMException("Windows could not build the menu.", qh);
            var list = Walk(menu, 0);
            if (items.Count > 0 && (ownSendTo || !list.Any(e => Text(e) == "Send to"))) AddSendTo(list, ownSendTo);
            return (object)new { menu = ++token, items = list };
        }, 9000);
    }

    /// Reads one level of the menu; a sub-menu is opened first (Windows fills "Send to" and "Open with" only then).
    List<object> Walk(IntPtr m, int depth) {
        var l = new List<object>(); int n = FX.GetMenuItemCount(m); uint def = FX.GetMenuDefaultItem(m, 1 /* by position */, 0);
        for (uint i = 0; i < n; i++) {
            var mi = new FXMenuItem { cbSize = Marshal.SizeOf(typeof(FXMenuItem)), fMask = MIIM_FTYPE | MIIM_STATE | MIIM_ID | MIIM_SUBMENU | MIIM_STRING | MIIM_BITMAP };
            if (!FX.GetMenuItemInfo(m, i, true, ref mi)) continue;
            if ((mi.fType & MFT_SEPARATOR) != 0) { if (l.Count > 0 && !IsSep(l[l.Count - 1])) l.Add(new Dictionary<string, object> { { "sep", true } }); continue; }
            string text = null;
            if (mi.cch > 0) { var buf = Marshal.AllocHGlobal(((int)mi.cch + 1) * 2); try { mi.dwTypeData = buf; mi.cch++; mi.fMask = MIIM_STRING; if (FX.GetMenuItemInfo(m, i, true, ref mi)) text = Marshal.PtrToStringUni(buf); } finally { Marshal.FreeHGlobal(buf); } }
            mi.fMask = MIIM_FTYPE | MIIM_STATE | MIIM_ID | MIIM_SUBMENU | MIIM_BITMAP; mi.dwTypeData = IntPtr.Zero; mi.cch = 0; FX.GetMenuItemInfo(m, i, true, ref mi);
            if (string.IsNullOrEmpty(text)) continue; /* drawn by its add-on with no words: nothing to show */
            var tab = text.IndexOf('\t'); string keys = tab >= 0 ? text.Substring(tab + 1) : null; if (tab >= 0) text = text.Substring(0, tab);
            text = text.Replace("&&", "\u0001").Replace("&", "").Replace("\u0001", "&").Trim();
            var e = new Dictionary<string, object> { { "id", mi.wID }, { "text", text } };
            if (keys != null) e["keys"] = keys;
            if ((mi.fState & 3) != 0) e["off"] = true; if ((mi.fState & 8) != 0) e["on"] = true; if ((mi.fState & 0x1000) != 0 || def == i) e["main"] = true;
            var icon = Icon(mi.hbmpItem); if (icon != null) e["icon"] = icon;
            if (mi.hSubMenu != IntPtr.Zero) {
                if (depth < 3) {
                    Open(mi.hSubMenu, i);
                    for (int t = 0; t < 6 && FX.GetMenuItemCount(mi.hSubMenu) == 0; t++) { System.Threading.Thread.Sleep(50); System.Windows.Forms.Application.DoEvents(); Open(mi.hSubMenu, i); } /* "Send to" and the like are sometimes filled a moment later */
                    e["sub"] = Walk(mi.hSubMenu, depth + 1);
                }
                if (((List<object>)(e.ContainsKey("sub") ? e["sub"] : new List<object>())).Count == 0) continue;
            } else if (mi.wID >= FIRST && mi.wID <= LAST) {
                var v = Verb(mi.wID - FIRST); if (v != null) { e["verb"] = v; verbs[mi.wID] = v; }
            }
            l.Add(e);
        }
        while (l.Count > 0 && IsSep(l[l.Count - 1])) l.RemoveAt(l.Count - 1);
        return l;
    }
    static string Text(object o) { var d = o as Dictionary<string, object>; return d != null && d.ContainsKey("text") ? d["text"] as string : null; }

    /// Files' own Send to, from the SendTo folder, placed where Windows puts it (before Cut).
    void AddSendTo(List<object> list, bool replace) {
        if (replace) list.RemoveAll(e => Text(e) == "Send to");
        var folderPath = Environment.GetFolderPath(Environment.SpecialFolder.SendTo); var f = FX.Item(folderPath); if (f == null) return;
        var sub = new List<object>(); uint n = OWN;
        foreach (var c in FX.Children(f, 100)) {
            var p = FX.Name(c, FX.SIGDN_FILESYSPATH); var name = FX.Name(c, FX.SIGDN_NORMALDISPLAY); if (p == null || string.IsNullOrEmpty(name)) continue;
            var e = new Dictionary<string, object> { { "id", n }, { "text", name }, { "verb", "sendto" } }; var icon = SmallIcon(c); if (icon != null) e["icon"] = icon;
            sendTo[n++] = p; sub.Add(e);
        }
        if (sub.Count == 0) return;
        var at = list.FindIndex(e => { var d = e as Dictionary<string, object>; return d != null && d.ContainsKey("verb") && string.Equals(d["verb"] as string, "cut", StringComparison.OrdinalIgnoreCase); });
        var entry = new Dictionary<string, object> { { "id", 0 }, { "text", "Send to" }, { "sub", sub } };
        if (at < 0) { list.Add(new Dictionary<string, object> { { "sep", true } }); list.Add(entry); }
        else { list.Insert(at, new Dictionary<string, object> { { "sep", true } }); list.Insert(at, entry); }
    }
    static string SmallIcon(IShellItem i) {
        var f = i as IShellItemImageFactory; IntPtr h; if (f == null || f.GetImage(new FXSize { cx = 16, cy = 16 }, 0x4 /* SIIGBF_ICONONLY */, out h) != 0 || h == IntPtr.Zero) return null;
        try { return FX.Png(h); } catch { return null; } finally { FX.DeleteObject(h); }
    }

    /// One Send to: the picked items are dropped on the SendTo item as Explorer does (copy or shortcut, never a move).
    void SendTo(string target, IntPtr owner) {
        var its = paths.Select(p => FilesOps.Resolve(p)).ToList(); if (its.Any(i => i == null)) throw new FileNotFoundException("That is no longer there.");
        var data = FX.DataOf(its); var to = FX.Item(target); if (to == null) throw new FileNotFoundException("That Send to entry is no longer there.");
        IntPtr p; var bh = FX.BHID_SFUIObject; var id = typeof(IDropTarget).GUID;
        if (to.BindToHandler(IntPtr.Zero, ref bh, ref id, out p) != 0 || p == IntPtr.Zero) throw new InvalidOperationException("Windows cannot send things there.");
        var drop = (IDropTarget)Marshal.GetObjectForIUnknown(p); Marshal.Release(p);
        try {
            uint effect = 1 | 4 /* DROPEFFECT_COPY | DROPEFFECT_LINK */; var pt = new FXPoint();
            if (drop.DragEnter(data, 1 /* MK_LBUTTON */, pt, ref effect) != 0 || effect == 0) { drop.DragLeave(); throw new InvalidOperationException("Windows cannot send these there."); }
            var hr = drop.Drop(data, 0, pt, ref effect); if (hr < 0) throw new COMException(FX.Why(hr), hr);
        } finally { Marshal.ReleaseComObject(drop); }
    }

    static bool IsSep(object o) { var d = o as Dictionary<string, object>; return d != null && d.ContainsKey("sep"); }

    void Open(IntPtr sub, uint index) {
        try {
            var c3 = cm as IContextMenu3; var c2 = cm as IContextMenu2; IntPtr r;
            if (c3 != null) c3.HandleMenuMsg2(WM_INITMENUPOPUP, sub, (IntPtr)index, out r); else if (c2 != null) c2.HandleMenuMsg(WM_INITMENUPOPUP, sub, (IntPtr)index);
        } catch { }
    }

    /// Windows' own name for an entry ("open", "properties", "7-Zip.Extract"...), when its add-on gives one.
    string Verb(uint offset) {
        var buf = Marshal.AllocHGlobal(520); try { Marshal.WriteInt16(buf, 0); if (cm.GetCommandString((UIntPtr)offset, GCS_VERBW, IntPtr.Zero, buf, 260) != 0) return null; var s = Marshal.PtrToStringUni(buf); return string.IsNullOrEmpty(s) ? null : s; }
        catch { return null; } finally { Marshal.FreeHGlobal(buf); }
    }

    static string Icon(IntPtr h) {
        var v = h.ToInt64(); if (v == 0 || v == -1 || (v > 0 && v <= 11)) return null; /* none, or one of Windows' little built-in marks */
        try { return FX.Png(h); } catch { return null; }
    }

    /// Runs the entry picked in the glass menu. x, y: where the click was, in screen pixels (for commands that open a window there).
    public System.Threading.Tasks.Task<object> Do(int which, uint id, int x, int y, IntPtr owner) {
        return t.Async(() => {
            if (cm == null || which != token) throw new InvalidOperationException("That menu has closed. Right-click again.");
            string target; if (sendTo.TryGetValue(id, out target)) {
                if (test && !(target.EndsWith(".ZFSendToTarget", StringComparison.OrdinalIgnoreCase) && paths.All(FilesOps.InTemp))) return (object)new { would = "send to " + Path.GetFileName(target), test = true }; /* test mode: only a zip of its own temp files */
                SendTo(target, owner); return new { done = true, verb = "sendto", to = Path.GetFileNameWithoutExtension(target) };
            }
            string verb; verbs.TryGetValue(id, out verb);
            if (verb != null && own.Contains(verb) && (verb != "open" || folders)) return (object)new { own = verb.ToLowerInvariant() == "explore" || verb.StartsWith("opennew", StringComparison.OrdinalIgnoreCase) ? "open" : verb.ToLowerInvariant() };
            if (test && !(verb == "delete" && paths.Count > 0 && paths.All(FilesOps.InTemp))) return new { would = verb ?? ("entry " + id), test = true }; /* test mode runs nothing that could open a window */
            Invoke(cm, (IntPtr)(id - FIRST), null, owner, x, y, folder, test);
            return new { done = true, verb };
        }, 9000);
    }

    static void Invoke(IContextMenu c, IntPtr idOrNull, string verb, IntPtr owner, int x, int y, string dir, bool quiet, bool async = true) {
        var info = new FXInvoke { cbSize = Marshal.SizeOf(typeof(FXInvoke)), fMask = CMIC_MASK_UNICODE | CMIC_MASK_PTINVOKE | (async ? CMIC_MASK_ASYNCOK : 0) | (quiet ? CMIC_MASK_FLAG_NO_UI : 0), hwnd = owner, nShow = 1, ptInvoke = new FXPoint { x = x, y = y } };
        IntPtr a = IntPtr.Zero, w = IntPtr.Zero, d = IntPtr.Zero;
        try {
            if (verb != null) { a = Marshal.StringToHGlobalAnsi(verb); w = Marshal.StringToHGlobalUni(verb); info.lpVerb = a; info.lpVerbW = w; } else { info.lpVerb = idOrNull; info.lpVerbW = idOrNull; }
            if (!string.IsNullOrEmpty(dir) && Directory.Exists(dir)) { d = Marshal.StringToHGlobalUni(dir); info.lpDirectoryW = d; }
            var hr = c.InvokeCommand(ref info); if (hr < 0 && hr != unchecked((int)0x800704C7)) throw new COMException(FX.Why(hr), hr);
        } finally { if (a != IntPtr.Zero) Marshal.FreeHGlobal(a); if (w != IntPtr.Zero) Marshal.FreeHGlobal(w); if (d != IntPtr.Zero) Marshal.FreeHGlobal(d); }
    }

    /// Runs one named command of Windows' menu on some items, with no menu shown: the Recycle Bin's "undelete" (Restore), and
    /// the like. Called on a job's own thread.
    public static void Verb(List<string> items, string verb, IntPtr owner, bool quiet) {
        var its = items.Select(p => FilesOps.Resolve(p)).ToList(); if (its.Any(i => i == null)) throw new FileNotFoundException("That is no longer there.");
        var a = FX.Array(its); IntPtr p2; var bh = FX.BHID_SFUIObject; var id = FX.IID_IContextMenu;
        var hr = a.BindToHandler(IntPtr.Zero, ref bh, ref id, out p2); if (hr != 0 || p2 == IntPtr.Zero) throw new COMException("Windows has no menu for these.", hr);
        var c = (IContextMenu)Marshal.GetObjectForIUnknown(p2); Marshal.Release(p2); var m = FX.CreatePopupMenu();
        try {
            c.QueryContextMenu(m, 0, FIRST, LAST, CMF_NORMAL);
            uint? at = null; for (uint i = 0; i <= 400 && at == null; i++) { var buf = Marshal.AllocHGlobal(520); try { Marshal.WriteInt16(buf, 0); if (c.GetCommandString((UIntPtr)i, GCS_VERBW, IntPtr.Zero, buf, 260) == 0 && string.Equals(Marshal.PtrToStringUni(buf), verb, StringComparison.OrdinalIgnoreCase)) at = i; } catch { } finally { Marshal.FreeHGlobal(buf); } }
            if (at == null) throw new InvalidOperationException("Windows does not offer \"" + verb + "\" here.");
            Invoke(c, (IntPtr)at.Value, null, quiet ? IntPtr.Zero : owner, 0, 0, null, quiet, false); /* by its entry, and waiting for it: the job ends when Windows has really done it */
        } finally { FX.DestroyMenu(m); Marshal.ReleaseComObject(c); }
    }

    void Free() {
        if (menu != IntPtr.Zero) { FX.DestroyMenu(menu); menu = IntPtr.Zero; }
        if (cm != null) { try { Marshal.ReleaseComObject(cm); } catch { } cm = null; }
    }
}
