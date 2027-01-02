// Test helper for tests/shell-pins-test.mjs: writes a shortcut file the way an app's installer would, including the app id
// (AppUserModelID) Windows' own shortcut tool can't set. Only ever writes into the test's temp folder.
//   PinLnk.exe <file.lnk> <target> <args> <working folder> <app id or "">
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;

static class PinLnk {
    [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellLinkW {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder f, int n, IntPtr d, uint fl); void GetIDList(out IntPtr p); void SetIDList(IntPtr p);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetHotkey(out short k); void SetHotkey(short k); void GetShowCmd(out int c); void SetShowCmd(int c);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n, out int i); void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string s, int i);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string s, uint r); void Resolve(IntPtr h, uint f); void SetPath([MarshalAs(UnmanagedType.LPWStr)] string s);
    }
    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore { void GetCount(out uint c); void GetAt(uint i, out PROPERTYKEY k); void GetValue(ref PROPERTYKEY k, [Out] PROPVARIANT v); void SetValue(ref PROPERTYKEY k, [In] PROPVARIANT v); void Commit(); }
    [StructLayout(LayoutKind.Sequential, Pack = 4)] struct PROPERTYKEY { public Guid fmtid; public uint pid; }
    [StructLayout(LayoutKind.Sequential)] class PROPVARIANT { public ushort vt; ushort a, b, c; public IntPtr p1, p2; }
    [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class ShellLink { }
    [STAThread] static int Main(string[] a) {
        var o = new ShellLink(); var l = (IShellLinkW)o;
        l.SetPath(a[1]); l.SetArguments(a[2]); l.SetWorkingDirectory(a[3]);
        if (a.Length > 4 && a[4] != "") {
            var k = new PROPERTYKEY { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 };
            var v = new PROPVARIANT { vt = 31 /* VT_LPWSTR */, p1 = Marshal.StringToCoTaskMemUni(a[4]) };
            var ps = (IPropertyStore)o; ps.SetValue(ref k, v); ps.Commit(); Marshal.FreeCoTaskMem(v.p1);
        }
        ((IPersistFile)o).Save(a[0], true); return 0;
    }
}
