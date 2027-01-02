// "Open file location" (Windows' SHOpenFolderAndSelectItems, used by most apps, Task Manager and the Start menu) works like this:
// it opens the folder the normal way (which now reaches us through --open), then looks in Windows' list of open folder windows
// (ShellWindows) for a window showing that folder, asks it for its browser (IWebBrowserApp), the browser for its view
// (Document, IShellFolderViewDual), and the view to pick the file (SelectItem). With no Explorer window there it gives up,
// and the file is never picked.
// So when a folder is opened through --open, we put a stand-in "window" for it on that list for a few seconds. If Windows then
// asks it to pick a file, Files is told (files.open with select). It has no window on screen, is never shown, and is taken off
// the list again after a few seconds. Only in real mode.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

class FolderReveal {
    readonly ShellContext ctx; readonly Action<string, string, string> open;
    RawWindow window; IShellWindows list; FakeBrowser fake; int cookie, cookie2; readonly List<int> pending = new List<int>(); string folder; IntPtr folderPidl; bool checkedOnce;
    readonly System.Windows.Forms.Timer gone = new System.Windows.Forms.Timer { Interval = 6000 }, again = new System.Windows.Forms.Timer { Interval = 600 }; int againLeft;

    public FolderReveal(ShellContext ctx, Action<string, string, string> open) {
        this.ctx = ctx; this.open = open; gone.Tick += (s, e) => Off();
        again.Tick += (s, e) => { if (--againLeft <= 0) again.Stop(); if (folder != null) try { Announce(); } catch (Exception x) { Core.Log("folders: stand-in again: " + x.Message); } };
    }

    /// A folder was just opened through --open: stand in for it on the list for a few seconds.
    public void Opened(string path) {
        try {
            if (!Directory.Exists(path)) return;
            var pidl = Places.Pidl(path); if (pidl == IntPtr.Zero) return;
            if (window == null) { window = new RawWindow("WorkstationShellFolderStandIn", "", N.WS_POPUP, N.WS_EX_TOOLWINDOW); ctx.Mine.Add(window.Handle); }
            if (list == null) list = (IShellWindows)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("9BA05972-F6A8-11CF-A442-00A0C90A8F39")));
            if (fake == null) fake = new FakeBrowser(this);
            if (folderPidl != IntPtr.Zero) Marshal.FreeCoTaskMem(folderPidl);
            folder = path; folderPidl = pidl; Announce();
            /* Windows may only start waiting for the new window after it has handed us the folder: come up again a little later. */
            again.Stop(); againLeft = 2; again.Start(); gone.Stop(); gone.Start();
            if (!checkedOnce) { checkedOnce = true; foreach (var sw in new[] { 0, 1 }) { try { object l2 = Bytes(pidl), root = null; int h; var d = list.FindWindowSW(ref l2, ref root, sw, out h, 1); Core.Log("folders: stand-in findable as kind " + sw + ": " + (d != null)); } catch (Exception x) { Core.Log("folders: stand-in find as kind " + sw + ": " + x.Message); } } }
        } catch (Exception x) { Core.Log("folders: could not stand in on Windows' window list: " + x.Message); Off(); }
    }

    /// Joins the list as a new window showing the folder, the way Explorer does: first as "about to show" (that is what "open
    /// file location" waits for), then for real. Both entries are taken off again later: a leftover "about to show" would make
    /// Windows wait for a window that never comes the next time it opens that folder itself.
    /// Both as an Explorer window and as a "browser" window: Windows looks for one or the other, depending on who asks
    /// (Explorer's own folder windows are "browser" ones, and that is what "open file location" looks for).
    void Announce() {
        Revoke();
        cookie = Join(0 /* SWC_EXPLORER */); cookie2 = Join(1 /* SWC_BROWSER */);
    }
    int Join(int kind) {
        object loc = Bytes(folderPidl), root = null;
        try { pending.Add(list.RegisterPending((int)N.GetCurrentThreadId(), ref loc, ref root, kind)); } catch (Exception x) { Core.Log("folders: stand-in pending: " + x.Message); }
        var c = list.Register(fake, (int)window.Handle.ToInt64(), kind);
        loc = Bytes(folderPidl); list.OnNavigate(c, ref loc); return c;
    }
    void Revoke() {
        foreach (var c in new[] { cookie, cookie2 }.Concat(pending).Distinct()) if (c != 0 && list != null) try { list.Revoke(c); } catch { }
        cookie = cookie2 = 0; pending.Clear();
    }

    public void Off() {
        gone.Stop(); again.Stop(); Revoke(); folder = null;
        if (folderPidl != IntPtr.Zero) { Marshal.FreeCoTaskMem(folderPidl); folderPidl = IntPtr.Zero; }
    }

    /// Windows asked the stand-in to pick this item (relative to the folder, or a full one).
    internal void Pick(IntPtr child) {
        if (folder == null || child == IntPtr.Zero) return;
        string path = null; var full = FN.ILCombine(folderPidl, child);
        if (full != IntPtr.Zero) try { path = Places.PathOf(full); } finally { Marshal.FreeCoTaskMem(full); }
        if (string.IsNullOrEmpty(path) || !(File.Exists(path) || Directory.Exists(path))) { var whole = Places.PathOf(child); if (!string.IsNullOrEmpty(whole)) path = whole; }
        Picked(path);
    }
    internal void Picked(string path) {
        if (folder == null || string.IsNullOrEmpty(path)) return;
        Core.Log("folders: \"open file location\" picks " + path);
        var f = folder; gone.Stop(); gone.Start();
        ctx.Post(() => open(f, path, "select"));
    }
    internal IntPtr Window { get { return window == null ? IntPtr.Zero : window.Handle; } }
    internal IntPtr FolderPidl { get { return folderPidl; } }
    internal string Folder { get { return folder; } }

    static byte[] Bytes(IntPtr pidl) { var n = (int)FN.ILGetSize(pidl); var b = new byte[n]; Marshal.Copy(pidl, b, 0, n); return b; }
}

/// The stand-in Windows talks to: it answers as a folder window's browser and view, and only listens for "pick this".
[ComVisible(true), ClassInterface(ClassInterfaceType.AutoDispatch)]
public class FakeBrowser : IServiceProviderShell, IShellBrowser, IShellView, IFolderView, IWebBrowserApp, IShellFolderViewDual {
    readonly FolderReveal owner;
    internal FakeBrowser(FolderReveal owner) { this.owner = owner; }
    const int S_OK = 0, E_NOTIMPL = unchecked((int)0x80004001), E_NOINTERFACE = unchecked((int)0x80004002);
    static readonly Guid IID_IShellBrowser = typeof(IShellBrowser).GUID, IID_IShellView = typeof(IShellView).GUID, IID_IFolderView = typeof(IFolderView).GUID;

    // IWebBrowserApp: the folder window itself. Only Document, HWND and where it is matter.
    public int GoBack() { return E_NOTIMPL; } public int GoForward() { return E_NOTIMPL; } public int GoHome() { return E_NOTIMPL; } public int GoSearch() { return E_NOTIMPL; }
    public int Navigate(string url, ref object a, ref object b, ref object c, ref object d) { return E_NOTIMPL; }
    public int Refresh_() { return S_OK; } public int Refresh2(ref object level) { return S_OK; } public int Stop() { return S_OK; }
    public int get_Application(out object o) { o = this; return S_OK; } public int get_Parent(out object o) { o = this; return S_OK; } public int get_Container(out object o) { o = null; return S_OK; }
    public int get_Document(out object o) { o = this; return S_OK; }
    public int get_TopLevelContainer(out short v) { v = -1; return S_OK; } public int get_Type(out string t) { t = "Workstation"; return S_OK; }
    public int get_Left(out int v) { v = -32000; return S_OK; } public int put_Left(int v) { return S_OK; } public int get_Top(out int v) { v = -32000; return S_OK; } public int put_Top(int v) { return S_OK; }
    public int get_Width(out int v) { v = 0; return S_OK; } public int put_Width(int v) { return S_OK; } public int get_Height(out int v) { v = 0; return S_OK; } public int put_Height(int v) { return S_OK; }
    public int get_LocationName(out string v) { v = Path.GetFileName(owner.Folder ?? "") ?? ""; return S_OK; }
    public int get_LocationURL(out string v) { try { v = new Uri(owner.Folder ?? "C:\\").AbsoluteUri; } catch { v = ""; } return S_OK; }
    public int get_Busy(out short v) { v = 0; return S_OK; }
    public int Quit() { return S_OK; } public int ClientToWindow(ref int cx, ref int cy) { return S_OK; } public int PutProperty(string n, object v) { return S_OK; } public int GetProperty(string n, out object v) { v = null; return S_OK; }
    public int get_Name(out string v) { v = "Workstation"; return S_OK; } public int get_HWND(out IntPtr h) { h = owner.Window; return S_OK; }
    public int get_FullName(out string v) { v = Core.Exe; return S_OK; } public int get_Path(out string v) { v = Core.Root; return S_OK; }
    public int get_Visible(out short v) { v = -1; return S_OK; } public int put_Visible(short v) { return S_OK; }
    public int get_StatusBar(out short v) { v = 0; return S_OK; } public int put_StatusBar(short v) { return S_OK; } public int get_StatusText(out string v) { v = ""; return S_OK; } public int put_StatusText(string v) { return S_OK; }
    public int get_ToolBar(out int v) { v = 0; return S_OK; } public int put_ToolBar(int v) { return S_OK; } public int get_MenuBar(out short v) { v = 0; return S_OK; } public int put_MenuBar(short v) { return S_OK; }
    public int get_FullScreen(out short v) { v = 0; return S_OK; } public int put_FullScreen(short v) { return S_OK; }

    // IShellFolderViewDual: the folder view, as scripts see it. SelectItem is what "open file location" calls.
    object shellFolder;
    public int get_Folder(out object f) {
        f = null;
        try { if (shellFolder == null) { dynamic sh = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application")); shellFolder = sh.NameSpace(owner.Folder); } f = shellFolder; return S_OK; }
        catch { return E_NOTIMPL; }
    }
    public int SelectedItems(out object items) { items = null; return E_NOTIMPL; }
    public int get_FocusedItem(out object item) { item = null; return S_OK; }
    public int SelectItem(ref object item, int flags) {
        if (item == null || flags == 0) return S_OK;
        var bytes = item as byte[];
        if (bytes != null) { var p = Marshal.AllocCoTaskMem(bytes.Length + 2); try { Marshal.Copy(bytes, 0, p, bytes.Length); Marshal.WriteInt16(p, bytes.Length, 0); owner.Pick(p); } finally { Marshal.FreeCoTaskMem(p); } return S_OK; }
        if (item is string) { owner.Picked((string)item); return S_OK; }
        try { dynamic fi = item; owner.Picked(Convert.ToString(fi.Path)); } catch { }
        return S_OK;
    }
    public int PopupItemMenu(object item, object x, object y, out string s) { s = ""; return E_NOTIMPL; }
    public int get_Script(out object s) { s = null; return E_NOTIMPL; }
    public int get_ViewOptions(out int v) { v = 0; return S_OK; }

    public int QueryService(ref Guid service, ref Guid riid, out IntPtr obj) {
        obj = IntPtr.Zero;
        Type t = riid == IID_IShellBrowser ? typeof(IShellBrowser) : riid == IID_IShellView ? typeof(IShellView) : riid == IID_IFolderView ? typeof(IFolderView) : null;
        if (t == null) { Core.Log("folders: stand-in was asked for " + riid + " (service " + service + "): not here"); return E_NOINTERFACE; }
        obj = Marshal.GetComInterfaceForObject(this, t); return S_OK;
    }

    // IOleWindow, shared by the browser and the view.
    public int GetWindow(out IntPtr h) { h = owner.Window; return S_OK; }
    public int ContextSensitiveHelp(int enter) { return E_NOTIMPL; }

    // IShellBrowser: only "which view is showing" matters.
    public int InsertMenusSB(IntPtr m, IntPtr w) { return E_NOTIMPL; }
    public int SetMenuSB(IntPtr m, IntPtr o, IntPtr w) { return E_NOTIMPL; }
    public int RemoveMenusSB(IntPtr m) { return E_NOTIMPL; }
    public int SetStatusTextSB(IntPtr s) { return E_NOTIMPL; }
    public int EnableModelessSB(int on) { return E_NOTIMPL; }
    public int TranslateAcceleratorSB(IntPtr m, short id) { return E_NOTIMPL; }
    public int BrowseObject(IntPtr pidl, uint flags) { return E_NOTIMPL; }
    public int GetViewStateStream(uint mode, out IntPtr s) { s = IntPtr.Zero; return E_NOTIMPL; }
    public int GetControlWindow(uint id, out IntPtr h) { h = IntPtr.Zero; return E_NOTIMPL; }
    public int SendControlMsg(uint id, uint m, IntPtr w, IntPtr l, out IntPtr r) { r = IntPtr.Zero; return E_NOTIMPL; }
    public int QueryActiveShellView(out IntPtr view) { view = Marshal.GetComInterfaceForObject(this, typeof(IShellView)); return S_OK; }
    public int OnViewWindowActive(IntPtr v) { return S_OK; }
    public int SetToolbarItems(IntPtr b, uint n, uint f) { return E_NOTIMPL; }

    // IShellView: "pick this item".
    public int TranslateAccelerator(IntPtr m) { return 1 /* S_FALSE */; }
    public int EnableModeless(int on) { return E_NOTIMPL; }
    public int UIActivate(uint state) { return S_OK; }
    public int Refresh() { return S_OK; }
    public int CreateViewWindow(IntPtr prev, IntPtr fs, IntPtr sb, IntPtr rc, out IntPtr h) { h = IntPtr.Zero; return E_NOTIMPL; }
    public int DestroyViewWindow() { return E_NOTIMPL; }
    public int GetCurrentInfo(IntPtr fs) { return E_NOTIMPL; }
    public int AddPropertySheetPages(uint r, IntPtr f, IntPtr l) { return E_NOTIMPL; }
    public int SaveViewState() { return E_NOTIMPL; }
    public int SelectItem(IntPtr child, uint flags) { if ((flags & 1 /* SVSI_SELECT */) != 0) owner.Pick(child); return S_OK; }
    public int GetItemObject(uint what, ref Guid riid, out IntPtr obj) { obj = IntPtr.Zero; return E_NOTIMPL; }

    // IFolderView: the other way to pick items.
    public int GetCurrentViewMode(out uint mode) { mode = 1; return S_OK; }
    public int SetCurrentViewMode(uint mode) { return S_OK; }
    public int GetFolder(ref Guid riid, out IntPtr obj) { return FN.SHBindToObject(IntPtr.Zero, owner.FolderPidl, IntPtr.Zero, ref riid, out obj); }
    public int Item(int i, out IntPtr pidl) { pidl = IntPtr.Zero; return E_NOTIMPL; }
    public int ItemCount(uint flags, out int n) { n = 0; return S_OK; }
    public int Items(uint flags, ref Guid riid, out IntPtr obj) { obj = IntPtr.Zero; return E_NOTIMPL; }
    public int GetSelectionMarkedItem(out int i) { i = -1; return S_OK; }
    public int GetFocusedItem(out int i) { i = -1; return S_OK; }
    public int GetItemPosition(IntPtr pidl, out long pt) { pt = 0; return E_NOTIMPL; }
    public int GetSpacing(IntPtr pt) { return E_NOTIMPL; }
    public int GetDefaultSpacing(IntPtr pt) { return E_NOTIMPL; }
    public int GetAutoArrange() { return 1; }
    public int SelectItem(int i, uint flags) { return E_NOTIMPL; }
    public int SelectAndPositionItems(uint n, IntPtr items, IntPtr points, uint flags) {
        if ((flags & 1) != 0) for (int i = 0; i < n; i++) owner.Pick(Marshal.ReadIntPtr(items, i * IntPtr.Size));
        return S_OK;
    }
}

// Windows' interfaces, written out by hand (their numbers and order come from Windows' own headers).
[ComImport, Guid("85CB6900-4D95-11CF-960C-0080C7F4EE85"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
interface IShellWindows {
    int Count { get; }
    [return: MarshalAs(UnmanagedType.IDispatch)] object Item(object index);
    [return: MarshalAs(UnmanagedType.IUnknown)] object _NewEnum();
    int Register([MarshalAs(UnmanagedType.IDispatch)] object disp, int hwnd, int swClass);
    int RegisterPending(int thread, ref object loc, ref object root, int swClass);
    void Revoke(int cookie);
    void OnNavigate(int cookie, ref object loc);
    void OnActivated(int cookie, [MarshalAs(UnmanagedType.VariantBool)] bool active);
    [return: MarshalAs(UnmanagedType.IDispatch)] object FindWindowSW(ref object loc, ref object root, int swClass, out int hwnd, int options);
    void OnCreated(int cookie, [MarshalAs(UnmanagedType.IUnknown)] object unk);
    void ProcessAttachDetach([MarshalAs(UnmanagedType.VariantBool)] bool attach);
}
[ComImport, Guid("6D5140C1-7436-11CE-8034-00AA006009FA"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IServiceProviderShell { [PreserveSig] int QueryService(ref Guid service, ref Guid riid, out IntPtr obj); }
[ComImport, Guid("000214E2-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IShellBrowser {
    [PreserveSig] int GetWindow(out IntPtr h); [PreserveSig] int ContextSensitiveHelp(int enter);
    [PreserveSig] int InsertMenusSB(IntPtr m, IntPtr w); [PreserveSig] int SetMenuSB(IntPtr m, IntPtr o, IntPtr w); [PreserveSig] int RemoveMenusSB(IntPtr m);
    [PreserveSig] int SetStatusTextSB(IntPtr s); [PreserveSig] int EnableModelessSB(int on); [PreserveSig] int TranslateAcceleratorSB(IntPtr m, short id);
    [PreserveSig] int BrowseObject(IntPtr pidl, uint flags); [PreserveSig] int GetViewStateStream(uint mode, out IntPtr s); [PreserveSig] int GetControlWindow(uint id, out IntPtr h);
    [PreserveSig] int SendControlMsg(uint id, uint m, IntPtr w, IntPtr l, out IntPtr r); [PreserveSig] int QueryActiveShellView(out IntPtr view);
    [PreserveSig] int OnViewWindowActive(IntPtr v); [PreserveSig] int SetToolbarItems(IntPtr b, uint n, uint f);
}
[ComImport, Guid("000214E3-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IShellView {
    [PreserveSig] int GetWindow(out IntPtr h); [PreserveSig] int ContextSensitiveHelp(int enter);
    [PreserveSig] int TranslateAccelerator(IntPtr m); [PreserveSig] int EnableModeless(int on); [PreserveSig] int UIActivate(uint state); [PreserveSig] int Refresh();
    [PreserveSig] int CreateViewWindow(IntPtr prev, IntPtr fs, IntPtr sb, IntPtr rc, out IntPtr h); [PreserveSig] int DestroyViewWindow(); [PreserveSig] int GetCurrentInfo(IntPtr fs);
    [PreserveSig] int AddPropertySheetPages(uint r, IntPtr f, IntPtr l); [PreserveSig] int SaveViewState(); [PreserveSig] int SelectItem(IntPtr child, uint flags);
    [PreserveSig] int GetItemObject(uint what, ref Guid riid, out IntPtr obj);
}
[ComImport, Guid("CDE725B0-CCC9-4519-917E-325D72FAB4CE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IFolderView {
    [PreserveSig] int GetCurrentViewMode(out uint mode); [PreserveSig] int SetCurrentViewMode(uint mode); [PreserveSig] int GetFolder(ref Guid riid, out IntPtr obj);
    [PreserveSig] int Item(int i, out IntPtr pidl); [PreserveSig] int ItemCount(uint flags, out int n); [PreserveSig] int Items(uint flags, ref Guid riid, out IntPtr obj);
    [PreserveSig] int GetSelectionMarkedItem(out int i); [PreserveSig] int GetFocusedItem(out int i); [PreserveSig] int GetItemPosition(IntPtr pidl, out long pt);
    [PreserveSig] int GetSpacing(IntPtr pt); [PreserveSig] int GetDefaultSpacing(IntPtr pt); [PreserveSig] int GetAutoArrange();
    [PreserveSig] int SelectItem(int i, uint flags); [PreserveSig] int SelectAndPositionItems(uint n, IntPtr items, IntPtr points, uint flags);
}
[ComImport, Guid("0002DF05-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
public interface IWebBrowserApp {
    [PreserveSig] int GoBack(); [PreserveSig] int GoForward(); [PreserveSig] int GoHome(); [PreserveSig] int GoSearch();
    [PreserveSig] int Navigate([MarshalAs(UnmanagedType.BStr)] string url, ref object flags, ref object frame, ref object post, ref object headers);
    [PreserveSig] int Refresh_(); [PreserveSig] int Refresh2(ref object level); [PreserveSig] int Stop();
    [PreserveSig] int get_Application([MarshalAs(UnmanagedType.IDispatch)] out object o); [PreserveSig] int get_Parent([MarshalAs(UnmanagedType.IDispatch)] out object o);
    [PreserveSig] int get_Container([MarshalAs(UnmanagedType.IDispatch)] out object o); [PreserveSig] int get_Document([MarshalAs(UnmanagedType.IDispatch)] out object o);
    [PreserveSig] int get_TopLevelContainer(out short v); [PreserveSig] int get_Type([MarshalAs(UnmanagedType.BStr)] out string t);
    [PreserveSig] int get_Left(out int v); [PreserveSig] int put_Left(int v); [PreserveSig] int get_Top(out int v); [PreserveSig] int put_Top(int v);
    [PreserveSig] int get_Width(out int v); [PreserveSig] int put_Width(int v); [PreserveSig] int get_Height(out int v); [PreserveSig] int put_Height(int v);
    [PreserveSig] int get_LocationName([MarshalAs(UnmanagedType.BStr)] out string v); [PreserveSig] int get_LocationURL([MarshalAs(UnmanagedType.BStr)] out string v); [PreserveSig] int get_Busy(out short v);
    [PreserveSig] int Quit(); [PreserveSig] int ClientToWindow(ref int cx, ref int cy);
    [PreserveSig] int PutProperty([MarshalAs(UnmanagedType.BStr)] string n, object v); [PreserveSig] int GetProperty([MarshalAs(UnmanagedType.BStr)] string n, out object v);
    [PreserveSig] int get_Name([MarshalAs(UnmanagedType.BStr)] out string v); [PreserveSig] int get_HWND(out IntPtr h);
    [PreserveSig] int get_FullName([MarshalAs(UnmanagedType.BStr)] out string v); [PreserveSig] int get_Path([MarshalAs(UnmanagedType.BStr)] out string v);
    [PreserveSig] int get_Visible(out short v); [PreserveSig] int put_Visible(short v); [PreserveSig] int get_StatusBar(out short v); [PreserveSig] int put_StatusBar(short v);
    [PreserveSig] int get_StatusText([MarshalAs(UnmanagedType.BStr)] out string v); [PreserveSig] int put_StatusText([MarshalAs(UnmanagedType.BStr)] string v);
    [PreserveSig] int get_ToolBar(out int v); [PreserveSig] int put_ToolBar(int v); [PreserveSig] int get_MenuBar(out short v); [PreserveSig] int put_MenuBar(short v);
    [PreserveSig] int get_FullScreen(out short v); [PreserveSig] int put_FullScreen(short v);
}
[ComImport, Guid("E7A1AF80-4D96-11CF-960C-0080C7F4EE85"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
public interface IShellFolderViewDual {
    [PreserveSig] int get_Application([MarshalAs(UnmanagedType.IDispatch)] out object o); [PreserveSig] int get_Parent([MarshalAs(UnmanagedType.IDispatch)] out object o);
    [PreserveSig] int get_Folder([MarshalAs(UnmanagedType.IDispatch)] out object f); [PreserveSig] int SelectedItems([MarshalAs(UnmanagedType.IDispatch)] out object items);
    [PreserveSig] int get_FocusedItem([MarshalAs(UnmanagedType.IDispatch)] out object item); [PreserveSig] int SelectItem(ref object item, int flags);
    [PreserveSig] int PopupItemMenu([MarshalAs(UnmanagedType.IDispatch)] object item, object x, object y, [MarshalAs(UnmanagedType.BStr)] out string s);
    [PreserveSig] int get_Script([MarshalAs(UnmanagedType.IDispatch)] out object s); [PreserveSig] int get_ViewOptions(out int v);
}
