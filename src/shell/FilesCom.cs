// Files: Windows' own pieces that Files uses, in one place. Explorer is built from these same parts of Windows: the shell's items
// (IShellItem: a file, a folder, a drive, a zip, the Recycle Bin), its pictures (IShellItemImageFactory: thumbnails and icons), its
// copy engine (IFileOperation: copy, move, rename, delete, with Windows' own progress, "replace or skip" and admin windows) and its
// right-click menus (IContextMenu: 7-Zip, Git, VS Code and the rest add their entries here). Nothing in this file decides anything;
// FilesList.cs, FilesOps.cs and FilesMenu.cs use it. The shell core is 64-bit, so 64-bit menu add-ons load here (they would not in
// Workstation.exe, which is 32-bit): one reason Files' Windows work lives in the shell core.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[StructLayout(LayoutKind.Sequential)] struct FXKey { public Guid fmtid; public uint pid; public FXKey(string g, uint p) { fmtid = new Guid(g); pid = p; } }
[StructLayout(LayoutKind.Sequential)] struct FXSize { public int cx, cy; }
[StructLayout(LayoutKind.Sequential)] struct FXPoint { public int x, y; }

[ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellItem {
    [PreserveSig] int BindToHandler(IntPtr pbc, [In] ref Guid bhid, [In] ref Guid riid, out IntPtr ppv);
    [PreserveSig] int GetParent(out IShellItem ppsi);
    [PreserveSig] int GetDisplayName(uint sigdn, out IntPtr name);
    [PreserveSig] int GetAttributes(uint mask, out uint attrs);
    [PreserveSig] int Compare(IShellItem psi, uint hint, out int order);
}

[ComImport, Guid("7e9fb0d3-919f-4307-ab2e-9b1860310c93"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellItem2 {
    [PreserveSig] int BindToHandler(IntPtr pbc, [In] ref Guid bhid, [In] ref Guid riid, out IntPtr ppv);
    [PreserveSig] int GetParent(out IShellItem ppsi);
    [PreserveSig] int GetDisplayName(uint sigdn, out IntPtr name);
    [PreserveSig] int GetAttributes(uint mask, out uint attrs);
    [PreserveSig] int Compare(IShellItem psi, uint hint, out int order);
    [PreserveSig] int GetPropertyStore(int flags, [In] ref Guid riid, out IntPtr ppv);
    [PreserveSig] int GetPropertyStoreWithCreateObject(int flags, IntPtr punk, [In] ref Guid riid, out IntPtr ppv);
    [PreserveSig] int GetPropertyStoreForKeys(IntPtr keys, uint count, int flags, [In] ref Guid riid, out IntPtr ppv);
    [PreserveSig] int GetPropertyDescriptionList([In] ref FXKey key, [In] ref Guid riid, out IntPtr ppv);
    [PreserveSig] int Update(IntPtr pbc);
    [PreserveSig] int GetProperty([In] ref FXKey key, IntPtr pv);
    [PreserveSig] int GetCLSID([In] ref FXKey key, out Guid clsid);
    [PreserveSig] int GetFileTime([In] ref FXKey key, out long ft);
    [PreserveSig] int GetInt32([In] ref FXKey key, out int v);
    [PreserveSig] int GetString([In] ref FXKey key, out IntPtr v);
    [PreserveSig] int GetUInt32([In] ref FXKey key, out uint v);
    [PreserveSig] int GetUInt64([In] ref FXKey key, out ulong v);
    [PreserveSig] int GetBool([In] ref FXKey key, out int v);
}

[ComImport, Guid("70629033-e363-4a28-a567-0db78006e6d7"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IEnumShellItems {
    [PreserveSig] int Next(uint celt, [Out, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 0)] IShellItem[] items, out uint fetched);
    [PreserveSig] int Skip(uint celt);
    [PreserveSig] int Reset();
    [PreserveSig] int Clone(out IEnumShellItems e);
}

[ComImport, Guid("b63ea76d-1f85-456f-a19c-48159efa858b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellItemArray {
    [PreserveSig] int BindToHandler(IntPtr pbc, [In] ref Guid bhid, [In] ref Guid riid, out IntPtr ppv);
    [PreserveSig] int GetPropertyStore(int flags, [In] ref Guid riid, out IntPtr ppv);
    [PreserveSig] int GetPropertyDescriptionList([In] ref FXKey key, [In] ref Guid riid, out IntPtr ppv);
    [PreserveSig] int GetAttributes(int how, uint mask, out uint attrs);
    [PreserveSig] int GetCount(out uint n);
    [PreserveSig] int GetItemAt(uint i, out IShellItem item);
    [PreserveSig] int EnumItems(out IEnumShellItems e);
}

[ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellItemImageFactory { [PreserveSig] int GetImage(FXSize size, int flags, out IntPtr bmp); }

[ComImport, Guid("04b0f1a7-9490-44bc-96e1-4296a31252e2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IFileOperationProgressSink {
    [PreserveSig] int StartOperations();
    [PreserveSig] int FinishOperations(int hr);
    [PreserveSig] int PreRenameItem(uint flags, IShellItem item, [MarshalAs(UnmanagedType.LPWStr)] string newName);
    [PreserveSig] int PostRenameItem(uint flags, IShellItem item, [MarshalAs(UnmanagedType.LPWStr)] string newName, int hr, IShellItem made);
    [PreserveSig] int PreMoveItem(uint flags, IShellItem item, IShellItem to, [MarshalAs(UnmanagedType.LPWStr)] string newName);
    [PreserveSig] int PostMoveItem(uint flags, IShellItem item, IShellItem to, [MarshalAs(UnmanagedType.LPWStr)] string newName, int hr, IShellItem made);
    [PreserveSig] int PreCopyItem(uint flags, IShellItem item, IShellItem to, [MarshalAs(UnmanagedType.LPWStr)] string newName);
    [PreserveSig] int PostCopyItem(uint flags, IShellItem item, IShellItem to, [MarshalAs(UnmanagedType.LPWStr)] string newName, int hr, IShellItem made);
    [PreserveSig] int PreDeleteItem(uint flags, IShellItem item);
    [PreserveSig] int PostDeleteItem(uint flags, IShellItem item, int hr, IShellItem made);
    [PreserveSig] int PreNewItem(uint flags, IShellItem folder, [MarshalAs(UnmanagedType.LPWStr)] string newName);
    [PreserveSig] int PostNewItem(uint flags, IShellItem folder, [MarshalAs(UnmanagedType.LPWStr)] string newName, [MarshalAs(UnmanagedType.LPWStr)] string template, uint attrs, int hr, IShellItem made);
    [PreserveSig] int UpdateProgress(uint total, uint sofar);
    [PreserveSig] int ResetTimer();
    [PreserveSig] int PauseTimer();
    [PreserveSig] int ResumeTimer();
}

[ComImport, Guid("947aab5f-0a5c-4c13-b4d6-4bf7836fc9f8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IFileOperation {
    [PreserveSig] int Advise(IFileOperationProgressSink sink, out uint cookie);
    [PreserveSig] int Unadvise(uint cookie);
    [PreserveSig] int SetOperationFlags(uint flags);
    [PreserveSig] int SetProgressMessage([MarshalAs(UnmanagedType.LPWStr)] string message);
    [PreserveSig] int SetProgressDialog(IntPtr dialog);
    [PreserveSig] int SetProperties(IntPtr props);
    [PreserveSig] int SetOwnerWindow(IntPtr owner);
    [PreserveSig] int ApplyPropertiesToItem(IShellItem item);
    [PreserveSig] int ApplyPropertiesToItems([MarshalAs(UnmanagedType.IUnknown)] object items);
    [PreserveSig] int RenameItem(IShellItem item, [MarshalAs(UnmanagedType.LPWStr)] string newName, IFileOperationProgressSink sink);
    [PreserveSig] int RenameItems([MarshalAs(UnmanagedType.IUnknown)] object items, [MarshalAs(UnmanagedType.LPWStr)] string newName);
    [PreserveSig] int MoveItem(IShellItem item, IShellItem to, [MarshalAs(UnmanagedType.LPWStr)] string newName, IFileOperationProgressSink sink);
    [PreserveSig] int MoveItems([MarshalAs(UnmanagedType.IUnknown)] object items, IShellItem to);
    [PreserveSig] int CopyItem(IShellItem item, IShellItem to, [MarshalAs(UnmanagedType.LPWStr)] string newName, IFileOperationProgressSink sink);
    [PreserveSig] int CopyItems([MarshalAs(UnmanagedType.IUnknown)] object items, IShellItem to);
    [PreserveSig] int DeleteItem(IShellItem item, IFileOperationProgressSink sink);
    [PreserveSig] int DeleteItems([MarshalAs(UnmanagedType.IUnknown)] object items);
    [PreserveSig] int NewItem(IShellItem folder, uint attrs, [MarshalAs(UnmanagedType.LPWStr)] string name, [MarshalAs(UnmanagedType.LPWStr)] string template, IFileOperationProgressSink sink);
    [PreserveSig] int PerformOperations();
    [PreserveSig] int GetAnyOperationsAborted([MarshalAs(UnmanagedType.Bool)] out bool aborted);
}

[ComImport, Guid("000214e4-0000-0000-c000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IContextMenu {
    [PreserveSig] int QueryContextMenu(IntPtr menu, uint index, uint first, uint last, uint flags);
    [PreserveSig] int InvokeCommand(ref FXInvoke info);
    [PreserveSig] int GetCommandString(UIntPtr cmd, uint type, IntPtr reserved, IntPtr name, uint max);
}
[ComImport, Guid("000214f4-0000-0000-c000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IContextMenu2 {
    [PreserveSig] int QueryContextMenu(IntPtr menu, uint index, uint first, uint last, uint flags);
    [PreserveSig] int InvokeCommand(ref FXInvoke info);
    [PreserveSig] int GetCommandString(UIntPtr cmd, uint type, IntPtr reserved, IntPtr name, uint max);
    [PreserveSig] int HandleMenuMsg(uint msg, IntPtr w, IntPtr l);
}
[ComImport, Guid("bcfce0a0-ec17-11d0-8d10-00a0c90f2719"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IContextMenu3 {
    [PreserveSig] int QueryContextMenu(IntPtr menu, uint index, uint first, uint last, uint flags);
    [PreserveSig] int InvokeCommand(ref FXInvoke info);
    [PreserveSig] int GetCommandString(UIntPtr cmd, uint type, IntPtr reserved, IntPtr name, uint max);
    [PreserveSig] int HandleMenuMsg(uint msg, IntPtr w, IntPtr l);
    [PreserveSig] int HandleMenuMsg2(uint msg, IntPtr w, IntPtr l, out IntPtr result);
}

[ComImport, Guid("000214E6-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellFolder {
    [PreserveSig] int ParseDisplayName(IntPtr hwnd, IntPtr pbc, [MarshalAs(UnmanagedType.LPWStr)] string name, IntPtr eaten, out IntPtr pidl, IntPtr attrs);
    [PreserveSig] int EnumObjects(IntPtr hwnd, int flags, out IntPtr e);
    [PreserveSig] int BindToObject(IntPtr pidl, IntPtr pbc, [In] ref Guid riid, out IntPtr ppv);
    [PreserveSig] int BindToStorage(IntPtr pidl, IntPtr pbc, [In] ref Guid riid, out IntPtr ppv);
    [PreserveSig] int CompareIDs(IntPtr l, IntPtr a, IntPtr b);
    [PreserveSig] int CreateViewObject(IntPtr hwnd, [In] ref Guid riid, out IntPtr ppv);
    [PreserveSig] int GetAttributesOf(uint n, IntPtr pidls, ref uint attrs);
    [PreserveSig] int GetUIObjectOf(IntPtr hwnd, uint n, IntPtr pidls, [In] ref Guid riid, IntPtr reserved, out IntPtr ppv);
    [PreserveSig] int GetDisplayNameOf(IntPtr pidl, uint flags, IntPtr name);
    [PreserveSig] int SetNameOf(IntPtr hwnd, IntPtr pidl, [MarshalAs(UnmanagedType.LPWStr)] string name, uint flags, out IntPtr pidlOut);
}

/// Something that takes a drop: a folder, a drive, or a "Send to" target (a zip, Desktop, Mail).
[ComImport, Guid("00000122-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDropTarget {
    [PreserveSig] int DragEnter([MarshalAs(UnmanagedType.Interface)] System.Runtime.InteropServices.ComTypes.IDataObject data, uint keys, FXPoint pt, ref uint effect);
    [PreserveSig] int DragOver(uint keys, FXPoint pt, ref uint effect);
    [PreserveSig] int DragLeave();
    [PreserveSig] int Drop([MarshalAs(UnmanagedType.Interface)] System.Runtime.InteropServices.ComTypes.IDataObject data, uint keys, FXPoint pt, ref uint effect);
}

[ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellLinkW {
    [PreserveSig] int GetPath(IntPtr file, int max, IntPtr fd, uint flags);
    [PreserveSig] int GetIDList(out IntPtr pidl);
}
[ComImport, Guid("00021401-0000-0000-C000-000000000046")] class FXShellLink { }
[ComImport, Guid("3ad05575-8857-4850-9277-11b85bdb8e09")] class FXFileOperationClass { }

/// What InvokeCommand is told: which entry, the window it belongs to, where the click was.
[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
struct FXInvoke {
    public int cbSize; public uint fMask; public IntPtr hwnd; public IntPtr lpVerb; public IntPtr lpParameters; public IntPtr lpDirectory; public int nShow;
    public uint dwHotKey; public IntPtr hIcon; public IntPtr lpTitle; public IntPtr lpVerbW; public IntPtr lpParametersW; public IntPtr lpDirectoryW; public IntPtr lpTitleW; public FXPoint ptInvoke;
}

[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
struct FXMenuItem {
    public int cbSize; public uint fMask, fType, fState, wID; public IntPtr hSubMenu, hbmpChecked, hbmpUnchecked, dwItemData, dwTypeData; public uint cch; public IntPtr hbmpItem;
}

[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
struct FXExec {
    public int cbSize; public uint fMask; public IntPtr hwnd; public string lpVerb, lpFile, lpParameters, lpDirectory; public int nShow; public IntPtr hInstApp, lpIDList; public string lpClass; public IntPtr hkeyClass; public uint dwHotKey; public IntPtr hIcon, hProcess;
}

[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
struct FXFileInfo { public IntPtr hIcon; public int iIcon; public uint attrs; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)] public string type; }

[StructLayout(LayoutKind.Sequential)] struct FXBitmap { public int type, width, height, stride; public ushort planes, bpp; public IntPtr bits; }
[StructLayout(LayoutKind.Sequential)] struct FXDibSection { public FXBitmap bm; public int biSize, biWidth, biHeight; public ushort biPlanes, biBitCount; public int biCompression, biSizeImage, biX, biY, biClrUsed, biClrImportant; public uint f0, f1, f2; public IntPtr section; public uint offset; }
[StructLayout(LayoutKind.Sequential)] struct FXBinInfo { public int cbSize; public long size, items; }

static class FX {
    public static readonly Guid BHID_EnumItems = new Guid("94f60519-2850-4924-aa5a-d15e84868039"), BHID_SFObject = new Guid("3981e224-f559-11d3-8e3a-00c04f6837d5"),
        BHID_SFUIObject = new Guid("3981e225-f559-11d3-8e3a-00c04f6837d5"), BHID_DataObject = new Guid("b8c0bd9f-ed24-455c-83e6-d5390c4fe8c4");
    public static readonly Guid IID_IEnumShellItems = typeof(IEnumShellItems).GUID, IID_IContextMenu = typeof(IContextMenu).GUID, IID_IShellFolder = typeof(IShellFolder).GUID,
        IID_IDataObject = new Guid("0000010e-0000-0000-C000-000000000046"), IID_IShellItem = typeof(IShellItem).GUID, IID_IShellItemArray = typeof(IShellItemArray).GUID;
    public const uint SIGDN_NORMALDISPLAY = 0, SIGDN_PARENTRELATIVEPARSING = 0x80018001, SIGDN_DESKTOPABSOLUTEPARSING = 0x80028000, SIGDN_FILESYSPATH = 0x80058000, SIGDN_PARENTRELATIVEEDITING = 0x80031001;
    public const uint SFGAO_FOLDER = 0x20000000, SFGAO_FILESYSTEM = 0x40000000, SFGAO_STREAM = 0x00400000, SFGAO_HIDDEN = 0x00080000, SFGAO_LINK = 0x00010000, SFGAO_FILESYSANCESTOR = 0x10000000, SFGAO_CANRENAME = 0x10, SFGAO_CANDELETE = 0x20;
    // the properties Files shows
    public static FXKey Size = new FXKey("b725f130-47ef-101a-a5f1-02608c9eebac", 12), Modified = new FXKey("b725f130-47ef-101a-a5f1-02608c9eebac", 14), TypeText = new FXKey("b725f130-47ef-101a-a5f1-02608c9eebac", 4),
        DeletedFrom = new FXKey("9b174b33-40ff-11d2-a27e-00c04fc30871", 2), DateDeleted = new FXKey("9b174b33-40ff-11d2-a27e-00c04fc30871", 3);

    [DllImport("shell32", CharSet = CharSet.Unicode)] public static extern int SHCreateItemFromParsingName(string path, IntPtr pbc, [In] ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object item);
    [DllImport("shell32")] public static extern int SHCreateItemFromIDList(IntPtr pidl, [In] ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object item);
    [DllImport("shell32", CharSet = CharSet.Unicode)] public static extern int SHParseDisplayName(string name, IntPtr pbc, out IntPtr pidl, uint sfgaoIn, out uint sfgaoOut);
    [DllImport("shell32")] public static extern int SHGetIDListFromObject([MarshalAs(UnmanagedType.IUnknown)] object o, out IntPtr pidl);
    [DllImport("shell32")] public static extern int SHCreateShellItemArrayFromIDLists(uint n, [MarshalAs(UnmanagedType.LPArray)] IntPtr[] pidls, out IShellItemArray array);
    [DllImport("shell32")] public static extern int SHCreateShellItemArrayFromDataObject([MarshalAs(UnmanagedType.IUnknown)] object data, [In] ref Guid riid, out IShellItemArray array);
    [DllImport("shell32", CharSet = CharSet.Unicode)] public static extern IntPtr SHGetFileInfo(string path, uint attrs, ref FXFileInfo info, uint size, uint flags);
    [DllImport("shell32", CharSet = CharSet.Unicode)] public static extern bool ShellExecuteEx(ref FXExec info);
    [DllImport("shell32", CharSet = CharSet.Unicode)] public static extern int SHObjectProperties(IntPtr hwnd, uint type, string name, string page);
    [DllImport("shell32")] public static extern int SHMultiFileProperties([MarshalAs(UnmanagedType.IUnknown)] object data, uint flags);
    [DllImport("shell32", CharSet = CharSet.Unicode)] public static extern int SHEmptyRecycleBin(IntPtr hwnd, string root, uint flags);
    [DllImport("shell32", CharSet = CharSet.Unicode)] public static extern int SHQueryRecycleBin(string root, ref FXBinInfo info);
    [DllImport("shell32", CharSet = CharSet.Unicode)] public static extern int SHGetKnownFolderPath([In] ref Guid id, uint flags, IntPtr token, out IntPtr path);
    [DllImport("shell32", CharSet = CharSet.Unicode)] public static extern uint DragQueryFile(IntPtr drop, uint i, StringBuilder file, int max);
    [DllImport("ole32")] public static extern int OleSetClipboard([MarshalAs(UnmanagedType.IUnknown)] object data);
    [DllImport("ole32")] public static extern int OleGetClipboard([MarshalAs(UnmanagedType.IUnknown)] out object data);
    [DllImport("ole32")] public static extern int OleFlushClipboard();
    [DllImport("ole32")] public static extern void CoTaskMemFree(IntPtr p);
    [DllImport("ole32")] public static extern void ReleaseStgMedium(ref System.Runtime.InteropServices.ComTypes.STGMEDIUM m);
    [DllImport("user32")] public static extern IntPtr CreatePopupMenu();
    [DllImport("user32")] public static extern bool DestroyMenu(IntPtr m);
    [DllImport("user32")] public static extern int GetMenuItemCount(IntPtr m);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern bool GetMenuItemInfo(IntPtr m, uint item, bool byPos, ref FXMenuItem info);
    [DllImport("user32")] public static extern uint GetMenuDefaultItem(IntPtr m, uint byPos, uint flags);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern uint RegisterClipboardFormat(string name);
    [DllImport("gdi32")] public static extern int GetObject(IntPtr h, int size, out FXDibSection dib);
    [DllImport("gdi32")] public static extern bool DeleteObject(IntPtr h);
    [DllImport("kernel32")] public static extern IntPtr GlobalAlloc(uint flags, UIntPtr size);
    [DllImport("kernel32")] public static extern IntPtr GlobalLock(IntPtr h);
    [DllImport("kernel32")] public static extern bool GlobalUnlock(IntPtr h);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] public static extern bool GetDiskFreeSpaceEx(string root, out ulong free, out ulong total, out ulong totalFree);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] public static extern bool GetVolumeInformation(string root, StringBuilder label, int labelMax, out uint serial, out uint maxName, out uint flags, StringBuilder fs, int fsMax);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] public static extern uint GetDriveType(string root);
    [DllImport("kernel32")] public static extern uint SetErrorMode(uint mode);

    public static string Str(IntPtr p) { if (p == IntPtr.Zero) return null; try { return Marshal.PtrToStringUni(p); } finally { CoTaskMemFree(p); } }

    /// An item from a path or any name Windows understands ("C:\x", "::{645FF040-...}", "C:\a.zip\inside"). Null if it isn't there.
    public static IShellItem Item(string path) {
        object o; var g = IID_IShellItem;
        if (string.IsNullOrEmpty(path) || SHCreateItemFromParsingName(path, IntPtr.Zero, ref g, out o) != 0) return null;
        return o as IShellItem;
    }
    public static string Name(IShellItem i, uint how) { IntPtr p; return i != null && i.GetDisplayName(how, out p) == 0 ? Str(p) : null; }
    public static uint Attrs(IShellItem i, uint mask) { uint a; i.GetAttributes(mask, out a); return a; }
    public static IntPtr Pidl(IShellItem i) { IntPtr p; return SHGetIDListFromObject(i, out p) == 0 ? p : IntPtr.Zero; }

    /// Several items of one folder as one group, the way Windows' menus and copy engine take them.
    public static IShellItemArray Array(IList<IShellItem> items) {
        var pidls = new IntPtr[items.Count];
        try {
            for (int i = 0; i < items.Count; i++) { pidls[i] = Pidl(items[i]); if (pidls[i] == IntPtr.Zero) throw new InvalidOperationException("Windows could not read one of the items."); }
            IShellItemArray a; var hr = SHCreateShellItemArrayFromIDLists((uint)pidls.Length, pidls, out a);
            if (hr != 0) throw new COMException("Windows could not group the items.", hr); return a;
        } finally { foreach (var p in pidls) if (p != IntPtr.Zero) CoTaskMemFree(p); }
    }

    /// Several items as Windows' own "data object" (what the clipboard and drag and drop carry): the file list and the shell's list.
    public static System.Runtime.InteropServices.ComTypes.IDataObject DataOf(IList<IShellItem> its) {
        var a = Array(its); IntPtr p; var bh = BHID_DataObject; var id = IID_IDataObject;
        var hr = a.BindToHandler(IntPtr.Zero, ref bh, ref id, out p); if (hr != 0 || p == IntPtr.Zero) throw new COMException("Windows could not gather these together.", hr);
        var d = (System.Runtime.InteropServices.ComTypes.IDataObject)Marshal.GetObjectForIUnknown(p); Marshal.Release(p); return d;
    }

    /// The children of a folder-like item (a zip, the Recycle Bin, a network place...). Stops at max.
    public static List<IShellItem> Children(IShellItem folder, int max) {
        var list = new List<IShellItem>(); IntPtr p; var bh = BHID_EnumItems; var id = IID_IEnumShellItems;
        if (folder.BindToHandler(IntPtr.Zero, ref bh, ref id, out p) != 0 || p == IntPtr.Zero) return list;
        var e = (IEnumShellItems)Marshal.GetObjectForIUnknown(p); Marshal.Release(p);
        var one = new IShellItem[1]; uint got;
        while (list.Count < max && e.Next(1, one, out got) == 0 && got == 1) list.Add(one[0]);
        return list;
    }

    public static ulong? U64(IShellItem i, FXKey k) { var two = i as IShellItem2; ulong v; return two != null && two.GetUInt64(ref k, out v) == 0 ? v : (ulong?)null; }
    public static string Text(IShellItem i, FXKey k) { var two = i as IShellItem2; IntPtr v; return two != null && two.GetString(ref k, out v) == 0 ? Str(v) : null; }
    public static long? Time(IShellItem i, FXKey k) {
        var two = i as IShellItem2; long ft; if (two == null || two.GetFileTime(ref k, out ft) != 0 || ft <= 0) return null;
        try { return (long)(DateTime.FromFileTimeUtc(ft) - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds; } catch { return null; }
    }

    /// A known folder's path (Downloads and the rest), or null.
    public static string Known(string guid) { var g = new Guid(guid); IntPtr p; return SHGetKnownFolderPath(ref g, 0, IntPtr.Zero, out p) == 0 ? Str(p) : null; }

    /// A Windows picture (HBITMAP) as a PNG the page can show. Windows hands back pictures with see-through edges already
    /// multiplied in, or with no see-through at all (photos): both come out right.
    public static string Png(IntPtr hbm) {
        FXDibSection d; if (GetObject(hbm, Marshal.SizeOf(typeof(FXDibSection)), out d) == 0 || d.bm.bits == IntPtr.Zero || d.bm.bpp != 32) return null;
        int w = d.bm.width, h = d.bm.height, stride = d.bm.stride; bool topDown = d.biHeight < 0;
        var raw = new byte[stride * h]; Marshal.Copy(d.bm.bits, raw, 0, raw.Length);
        bool anyAlpha = false; for (int i = 3; i < raw.Length; i += 4) if (raw[i] != 0) { anyAlpha = true; break; }
        using (var b = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
            var bd = b.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
            var row = new byte[w * 4];
            for (int y = 0; y < h; y++) {
                var src = (topDown ? y : h - 1 - y) * stride;
                for (int x = 0; x < w; x++) {
                    int s = src + x * 4, t = x * 4; byte a = anyAlpha ? raw[s + 3] : (byte)255;
                    if (anyAlpha && a != 0 && a != 255) { row[t] = (byte)Math.Min(255, raw[s] * 255 / a); row[t + 1] = (byte)Math.Min(255, raw[s + 1] * 255 / a); row[t + 2] = (byte)Math.Min(255, raw[s + 2] * 255 / a); }
                    else { row[t] = raw[s]; row[t + 1] = raw[s + 1]; row[t + 2] = raw[s + 2]; }
                    row[t + 3] = a;
                }
                Marshal.Copy(row, 0, bd.Scan0 + y * bd.Stride, row.Length);
            }
            b.UnlockBits(bd);
            using (var m = new MemoryStream()) { b.Save(m, ImageFormat.Png); return "data:image/png;base64," + Convert.ToBase64String(m.ToArray()); }
        }
    }

    /// Windows' plain words for a failure code.
    public static string Why(int hr) {
        switch ((uint)hr) {
            case 0x80070005: return "Windows did not allow that here.";
            case 0x80070020: case 0x80070021: return "Another program is using it.";
            case 0x80070002: case 0x80070003: return "That is no longer there.";
            case 0x800704C7: case 0x80270000: return "Stopped.";
            case 0x80070050: case 0x800700B7: return "Something with that name is already there.";
            case 0x80070070: return "There is not enough space on that drive.";
            case 0x8007007B: return "Windows does not allow that name.";
        }
        var m = new System.ComponentModel.Win32Exception(hr).Message; return string.IsNullOrEmpty(m) ? "Windows said no (" + hr.ToString("X8") + ")." : m;
    }
}

/// A thread of Windows' own kind (single-threaded, with a message loop) that Files' Windows work runs on: right-click menus and
/// their add-ons, Properties windows and the clipboard need one, and a slow or stuck add-on then never holds up the taskbar.
class FXThread {
    readonly Control c; readonly ManualResetEventSlim up = new ManualResetEventSlim();
    public FXThread(string name) {
        Control made = null;
        var t = new Thread(() => { made = new Control(); made.CreateControl(); var h = made.Handle; up.Set(); Application.Run(); }) { IsBackground = true, Name = name };
        t.SetApartmentState(ApartmentState.STA); t.Start(); up.Wait(5000); c = made;
    }
    /// The thread's own hidden window, for Windows calls that want an owner.
    public IntPtr Window { get { return c.Handle; } }
    /// Runs f there and waits up to ms for it. A stuck add-on gives a plain "too long" instead of a frozen desktop.
    public T Run<T>(Func<T> f, int ms) {
        T r = default(T); Exception err = null; var done = new ManualResetEventSlim();
        c.BeginInvoke((Action)(() => { try { r = f(); } catch (Exception x) { err = x; } finally { done.Set(); } }));
        if (!done.Wait(ms)) throw new TimeoutException("Windows is taking too long to answer.");
        if (err != null) throw err; return r;
    }
    /// The same without waiting anywhere: the answer is a Task, finished when f has run there (or failed as "too long").
    public System.Threading.Tasks.Task<object> Async(Func<object> f, int ms) {
        var t = new System.Threading.Tasks.TaskCompletionSource<object>();
        c.BeginInvoke((Action)(() => { try { t.TrySetResult(f()); } catch (Exception x) { t.TrySetException(x); } }));
        System.Threading.Tasks.Task.Delay(ms).ContinueWith(_ => t.TrySetException(new TimeoutException("Windows is taking too long to answer.")));
        return t.Task;
    }
    public void Post(Action f) { c.BeginInvoke(f); }
}
