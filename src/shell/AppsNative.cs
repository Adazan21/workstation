// Windows calls the app list, the Run box and the power menu need: the shell's own Applications folder (what Start lists),
// app pictures, starting Store apps, and the power calls. Kept apart from Apps.cs so that file reads as plain steps.
using System;
using System.Runtime.InteropServices;
using System.Text;

static class AppsNative {
    // ---- the shell namespace: folders and items the way Explorer sees them, including virtual ones like "Applications"
    [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellItem {
        [PreserveSig] int BindToHandler(IntPtr pbc, [In] ref Guid bhid, [In] ref Guid riid, out IntPtr ppv);
        [PreserveSig] int GetParent(out IShellItem parent);
        [PreserveSig] int GetDisplayName(uint sigdn, out IntPtr name);
        [PreserveSig] int GetAttributes(uint mask, out uint attrs);
        [PreserveSig] int Compare(IShellItem other, uint hint, out int order);
    }

    [ComImport, Guid("7e9fb0d3-919f-4307-ab2e-9b1860310c93"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellItem2 {
        [PreserveSig] int BindToHandler(IntPtr pbc, [In] ref Guid bhid, [In] ref Guid riid, out IntPtr ppv);
        [PreserveSig] int GetParent(out IShellItem parent);
        [PreserveSig] int GetDisplayName(uint sigdn, out IntPtr name);
        [PreserveSig] int GetAttributes(uint mask, out uint attrs);
        [PreserveSig] int Compare(IShellItem other, uint hint, out int order);
        [PreserveSig] int GetPropertyStore(int flags, [In] ref Guid riid, out IPropertyStore store);
        [PreserveSig] int GetPropertyStoreWithCreateObject(int flags, IntPtr punk, [In] ref Guid riid, out IntPtr ppv);
        [PreserveSig] int GetPropertyStoreForKeys(IntPtr keys, uint count, int flags, [In] ref Guid riid, out IntPtr ppv);
        [PreserveSig] int GetPropertyDescriptionList([In] ref PROPERTYKEY key, [In] ref Guid riid, out IntPtr ppv);
        [PreserveSig] int Update(IntPtr pbc);
        [PreserveSig] int GetProperty([In] ref PROPERTYKEY key, [Out] PROPVARIANT pv);
        [PreserveSig] int GetCLSID([In] ref PROPERTYKEY key, out Guid clsid);
        [PreserveSig] int GetFileTime([In] ref PROPERTYKEY key, out long ft);
        [PreserveSig] int GetInt32([In] ref PROPERTYKEY key, out int v);
        [PreserveSig] int GetString([In] ref PROPERTYKEY key, out IntPtr v);
        [PreserveSig] int GetUInt32([In] ref PROPERTYKEY key, out uint v);
        [PreserveSig] int GetUInt64([In] ref PROPERTYKEY key, out ulong v);
        [PreserveSig] int GetBool([In] ref PROPERTYKEY key, out int v);
    }

    [ComImport, Guid("70629033-e363-4a28-a567-0db78006e6d7"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IEnumShellItems {
        [PreserveSig] int Next(uint count, out IShellItem item, out uint fetched);
        [PreserveSig] int Skip(uint count);
        [PreserveSig] int Reset();
        [PreserveSig] int Clone(out IEnumShellItems copy);
    }

    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IPropertyStore {
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int GetAt(uint i, out PROPERTYKEY key);
        [PreserveSig] int GetValue([In] ref PROPERTYKEY key, [Out] PROPVARIANT pv);
        [PreserveSig] int SetValue([In] ref PROPERTYKEY key, [In] PROPVARIANT pv);
        [PreserveSig] int Commit();
    }

    [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellItemImageFactory { [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr hbitmap); }

    /// Starts Store apps by their app id. Works with no Explorer: it is the same service Start itself uses.
    [ComImport, Guid("2e941141-7f97-4756-ba1d-9decde894a3d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IApplicationActivationManager {
        [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string aumid, [MarshalAs(UnmanagedType.LPWStr)] string args, int options, out uint pid);
        [PreserveSig] int ActivateForFile([MarshalAs(UnmanagedType.LPWStr)] string aumid, IntPtr items, [MarshalAs(UnmanagedType.LPWStr)] string verb, out uint pid);
        [PreserveSig] int ActivateForProtocol([MarshalAs(UnmanagedType.LPWStr)] string aumid, IntPtr items, out uint pid);
    }
    [ComImport, Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")] public class ApplicationActivationManager { }

    [StructLayout(LayoutKind.Sequential, Pack = 4)] public struct PROPERTYKEY { public Guid fmtid; public uint pid; public PROPERTYKEY(string g, uint p) { fmtid = new Guid(g); pid = p; } }
    [StructLayout(LayoutKind.Sequential)] public struct SIZE { public int cx, cy; }

    /// A property value as Windows hands it over (only read here, then turned into text and freed).
    [StructLayout(LayoutKind.Sequential)]
    public sealed class PROPVARIANT : IDisposable {
        public ushort vt; ushort r1, r2, r3; public IntPtr p1, p2;
        public string Text() { if (vt == 0) return null; IntPtr s; if (PropVariantToStringAlloc(this, out s) != 0 || s == IntPtr.Zero) return null; try { return Marshal.PtrToStringUni(s); } finally { Marshal.FreeCoTaskMem(s); } }
        public void Dispose() { PropVariantClear(this); }
    }

    public static readonly Guid IID_IShellItem = new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), IID_IShellItem2 = new Guid("7e9fb0d3-919f-4307-ab2e-9b1860310c93");
    public static readonly Guid IID_IEnumShellItems = new Guid("70629033-e363-4a28-a567-0db78006e6d7"), IID_IPropertyStore = new Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99");
    public static readonly Guid IID_ImageFactory = new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b");
    public static readonly Guid BHID_EnumItems = new Guid("94f60519-2850-4924-aa5a-d15e84868039");
    public const uint SIGDN_NORMALDISPLAY = 0, SIGDN_PARENTRELATIVEPARSING = 0x80018001, SIGDN_DESKTOPABSOLUTEPARSING = 0x80028000, SIGDN_FILESYSPATH = 0x80058000;
    public const int SIIGBF_RESIZETOFIT = 0, SIIGBF_BIGGERSIZEOK = 1, SIIGBF_ICONONLY = 4;

    // Properties of an item in the Applications folder.
    public static readonly PROPERTYKEY AppId = new PROPERTYKEY("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3", 5);
    public static readonly PROPERTYKEY HostEnvironment = new PROPERTYKEY("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3", 14); /* 1 = a Store (packaged, immersive) app */
    public static readonly PROPERTYKEY PackageInstallPath = new PROPERTYKEY("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3", 15);
    public static readonly PROPERTYKEY PackageFamilyName = new PROPERTYKEY("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3", 17);
    public static readonly PROPERTYKEY PackageFullName = new PROPERTYKEY("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3", 21);
    public static readonly PROPERTYKEY LinkTarget = new PROPERTYKEY("B9B4B3FC-2B51-4A42-B5D8-324146AFCF25", 2);
    public static readonly PROPERTYKEY LinkArguments = new PROPERTYKEY("436F2667-14E2-4FEB-B30A-146C53B5B674", 100);
    public static readonly PROPERTYKEY ParsingPath = new PROPERTYKEY("28636AA6-953D-11D2-B5D6-00C04FD918D0", 30);
    public static readonly PROPERTYKEY BestShortcut = new PROPERTYKEY("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3", 10); /* where the app's shortcut is, as a shell address */
    public static readonly PROPERTYKEY SuiteName = new PROPERTYKEY("86d40b4d-9069-443c-819a-2a54090dccec", 16); /* the folder Start shows it in */

    /// A property that holds a shell address (a list of bytes), turned into a file path.
    public static string PathProp(IShellItem2 i, PROPERTYKEY k) {
        using (var pv = new PROPVARIANT()) {
            if (i.GetProperty(ref k, pv) != 0 || pv.vt != 0x1011 /* VT_VECTOR | VT_UI1 */ || pv.p2 == IntPtr.Zero) return null;
            var s = new StringBuilder(1024); return SHGetPathFromIDListW(pv.p2, s) ? s.ToString() : null;
        }
    }

    [DllImport("shell32", CharSet = CharSet.Unicode, PreserveSig = true)] public static extern int SHCreateItemFromParsingName(string path, IntPtr pbc, [In] ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object item);
    [DllImport("shell32", CharSet = CharSet.Unicode)] public static extern int SHParseDisplayName(string name, IntPtr pbc, out IntPtr pidl, uint want, out uint got);
    [DllImport("shell32", CharSet = CharSet.Unicode)] public static extern bool SHGetPathFromIDListW(IntPtr pidl, StringBuilder path);
    [DllImport("shlwapi", CharSet = CharSet.Unicode)] public static extern int SHLoadIndirectString(string src, StringBuilder outBuf, int size, IntPtr reserved);
    [DllImport("shlwapi", CharSet = CharSet.Unicode)] public static extern int AssocQueryString(int flags, int str, string assoc, string extra, StringBuilder outBuf, ref int size);
    [DllImport("ole32")] public static extern void CoTaskMemFree(IntPtr p);
    [DllImport("advapi32", CharSet = CharSet.Unicode)] public static extern int RegNotifyChangeKeyValue(IntPtr key, bool subtree, uint filter, IntPtr ev, bool async);
    [DllImport("ole32")] public static extern int PropVariantClear([In, Out] PROPVARIANT pv);
    [DllImport("propsys")] public static extern int PropVariantToStringAlloc([In] PROPVARIANT pv, out IntPtr s);
    [DllImport("propsys", CharSet = CharSet.Unicode)] public static extern int PSGetNameFromPropertyKey([In] ref PROPERTYKEY key, out IntPtr name);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct SHELLEXECUTEINFO {
        public int cbSize; public uint fMask; public IntPtr hwnd; public string lpVerb, lpFile, lpParameters, lpDirectory; public int nShow; public IntPtr hInstApp, lpIDList;
        public string lpClass; public IntPtr hkeyClass; public uint dwHotKey; public IntPtr hIcon, hProcess;
    }
    [DllImport("shell32", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool ShellExecuteEx(ref SHELLEXECUTEINFO info);
    public const uint SEE_MASK_NOCLOSEPROCESS = 0x40, SEE_MASK_INVOKEIDLIST = 0xC, SEE_MASK_FLAG_NO_UI = 0x400, SEE_MASK_NOASYNC = 0x100, SEE_MASK_UNICODE = 0x4000;
    [DllImport("kernel32")] public static extern uint GetProcessId(IntPtr process);
    [DllImport("kernel32")] public static extern bool CloseHandle(IntPtr h);

    // ---- pictures
    [StructLayout(LayoutKind.Sequential)] public struct BITMAP { public int bmType, bmWidth, bmHeight, bmWidthBytes; public ushort bmPlanes, bmBitsPixel; public IntPtr bmBits; }
    [StructLayout(LayoutKind.Sequential)] public struct BITMAPINFOHEADER { public int biSize, biWidth, biHeight; public ushort biPlanes, biBitCount; public int biCompression, biSizeImage, biXPelsPerMeter, biYPelsPerMeter, biClrUsed, biClrImportant; }
    [DllImport("gdi32")] public static extern int GetObject(IntPtr h, int size, ref BITMAP bmp);
    [DllImport("gdi32")] public static extern int GetDIBits(IntPtr dc, IntPtr bmp, uint start, uint lines, [Out] byte[] bits, ref BITMAPINFOHEADER info, uint usage);
    [DllImport("gdi32")] public static extern bool DeleteObject(IntPtr h);
    [DllImport("user32")] public static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32")] public static extern int ReleaseDC(IntPtr h, IntPtr dc);

    // ---- power
    [StructLayout(LayoutKind.Sequential)]
    public struct SYSTEM_POWER_CAPABILITIES {
        [MarshalAs(UnmanagedType.U1)] public bool PowerButtonPresent, SleepButtonPresent, LidPresent, SystemS1, SystemS2, SystemS3, SystemS4, SystemS5, HiberFilePresent, FullWake, VideoDimPresent, ApmPresent, UpsPresent, ThermalControl, ProcessorThrottle;
        public byte ProcessorMinThrottle, ProcessorMaxThrottle;
        [MarshalAs(UnmanagedType.U1)] public bool FastSystemS4;
        [MarshalAs(UnmanagedType.U1)] public bool Hiberboot, WakeAlarmPresent, AoAc;
        [MarshalAs(UnmanagedType.U1)] public bool DiskSpinDown;
        public byte HiberFileType; [MarshalAs(UnmanagedType.U1)] public bool AoAcConnectivitySupported;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 6)] public byte[] spare3;
        [MarshalAs(UnmanagedType.U1)] public bool SystemBatteriesPresent, BatteriesAreShortTerm;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 3)] public BATTERY_REPORTING_SCALE[] BatteryScale;
        public int AcOnLineWake, SoftLidWake, RtcWake, MinDeviceWakeState, DefaultLowLatencyWake;
    }
    [StructLayout(LayoutKind.Sequential)] public struct BATTERY_REPORTING_SCALE { public uint Granularity, Capacity; }
    [DllImport("powrprof")] public static extern bool GetPwrCapabilities(out SYSTEM_POWER_CAPABILITIES caps);
    [DllImport("powrprof")] public static extern bool SetSuspendState(bool hibernate, bool force, bool wakeupEventsOff);
    [DllImport("advapi32", CharSet = CharSet.Unicode, SetLastError = true)] public static extern uint InitiateShutdown(string machine, string message, uint grace, uint flags, uint reason);
    [DllImport("user32", SetLastError = true)] public static extern bool ExitWindowsEx(uint flags, uint reason);
    [DllImport("user32", SetLastError = true)] public static extern bool LockWorkStation();
    [DllImport("wtsapi32", SetLastError = true)] public static extern bool WTSDisconnectSession(IntPtr server, int session, bool wait);
    public const uint SHUTDOWN_FORCE_OTHERS = 0x1, SHUTDOWN_RESTART = 0x4, SHUTDOWN_POWEROFF = 0x8, SHUTDOWN_RESTARTAPPS = 0x80, SHUTDOWN_INSTALL_UPDATES = 0x40, SHUTDOWN_HYBRID = 0x200;
    public const uint EWX_LOGOFF = 0, SHTDN_REASON_FLAG_PLANNED = 0x80000000, SHTDN_REASON_MAJOR_OTHER = 0, SHTDN_REASON_MINOR_OTHER = 0;

    [StructLayout(LayoutKind.Sequential)] struct LUID { public uint Low; public int High; }
    [StructLayout(LayoutKind.Sequential)] struct TOKEN_PRIVILEGES { public int Count; public LUID Luid; public int Attr; }
    [DllImport("advapi32", SetLastError = true)] static extern bool OpenProcessToken(IntPtr proc, uint access, out IntPtr token);
    [DllImport("advapi32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool LookupPrivilegeValue(string sys, string name, out LUID luid);
    [DllImport("advapi32", SetLastError = true)] static extern bool AdjustTokenPrivileges(IntPtr token, bool disableAll, ref TOKEN_PRIVILEGES p, int len, IntPtr prev, IntPtr retLen);
    [DllImport("kernel32")] static extern IntPtr GetCurrentProcess();
    /// Restart and shut down need the "shut down the system" right switched on for this program first (every user has it).
    public static bool AllowShutdown() {
        IntPtr t; if (!OpenProcessToken(GetCurrentProcess(), 0x28 /* ADJUST_PRIVILEGES | QUERY */, out t)) return false;
        try { LUID l; if (!LookupPrivilegeValue(null, "SeShutdownPrivilege", out l)) return false; var p = new TOKEN_PRIVILEGES { Count = 1, Luid = l, Attr = 2 }; return AdjustTokenPrivileges(t, false, ref p, 0, IntPtr.Zero, IntPtr.Zero); }
        finally { CloseHandle(t); }
    }

    // ---- small helpers
    public static string Take(IntPtr s) { if (s == IntPtr.Zero) return null; try { return Marshal.PtrToStringUni(s); } finally { CoTaskMemFree(s); } }
    public static string Name(IShellItem i, uint how) { IntPtr s; return i.GetDisplayName(how, out s) == 0 ? Take(s) : null; }
    public static string Str(IShellItem2 i, PROPERTYKEY k) { IntPtr s; return i.GetString(ref k, out s) == 0 ? Take(s) : null; }
    public static int? Int(IShellItem2 i, PROPERTYKEY k) { int v; return i.GetInt32(ref k, out v) == 0 ? v : (int?)null; }
    public static string Prop(IShellItem2 i, PROPERTYKEY k) { using (var pv = new PROPVARIANT()) return i.GetProperty(ref k, pv) == 0 ? pv.Text() : null; }
    public static IShellItem Item(string parsing) { object o; var g = IID_IShellItem; return SHCreateItemFromParsingName(parsing, IntPtr.Zero, ref g, out o) == 0 ? (IShellItem)o : null; }
    public static void Free(object o) { if (o != null && Marshal.IsComObject(o)) try { Marshal.ReleaseComObject(o); } catch { } }
}
