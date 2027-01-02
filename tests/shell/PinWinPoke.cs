// A stand-in app window for tests/shell-pins-test.mjs: one normal window, off-screen and shown without taking the keyboard, carrying the
// app id (AppUserModelID) given, as Chrome, Edge and Electron apps such as Discord set on their windows. It closes when asked.
//   PinWinPoke.exe <title> <app id>
using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;

static class PinWinPoke {
    [DllImport("user32")] static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("shell32")] static extern int SHGetPropertyStoreForWindow(IntPtr h, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore s);
    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore { void GetCount(out uint c); void GetAt(uint i, out PROPERTYKEY k); void GetValue(ref PROPERTYKEY k, [Out] PROPVARIANT v); void SetValue(ref PROPERTYKEY k, [In] PROPVARIANT v); void Commit(); }
    [StructLayout(LayoutKind.Sequential, Pack = 4)] struct PROPERTYKEY { public Guid fmtid; public uint pid; }
    [StructLayout(LayoutKind.Sequential)] class PROPVARIANT { public ushort vt; ushort a, b, c; public IntPtr p1, p2; }
    class W : NativeWindow {
        public W(string title, string id) {
            CreateHandle(new CreateParams { Caption = title, Style = unchecked((int)0x00CF0000), X = -3000, Y = -3000, Width = 300, Height = 120 });
            var g = new Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"); IPropertyStore s;
            if (SHGetPropertyStoreForWindow(Handle, ref g, out s) == 0) { var k = new PROPERTYKEY { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 }; var v = new PROPVARIANT { vt = 31, p1 = Marshal.StringToCoTaskMemUni(id) }; s.SetValue(ref k, v); s.Commit(); }
            ShowWindow(Handle, 4 /* SW_SHOWNOACTIVATE */);
        }
        protected override void WndProc(ref Message m) { if (m.Msg == 0x10) { DestroyHandle(); Application.Exit(); return; } base.WndProc(ref m); }
    }
    [STAThread] static void Main(string[] a) { var w = new W(a[0], a[1]); Console.WriteLine("hwnd " + w.Handle.ToInt64()); Console.Out.Flush(); Application.Run(); }
}
