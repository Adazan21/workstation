// A stand-in tray app for tests/shell-core-test.mjs. It sends tray messages laid out as Windows sends them to a window we name,
// and prints every click the shell passes back. Commands come one per line on stdin.
//   add <id> <tip> | modify <id> <tip> | hide <id> | version4 <id> | delete <id> | short <id> | badsig <id> | guid <tip> | exit
using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

static class Poke {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Data {
        public int signature; public uint message; public int cbSize; public uint hWnd, uID, uFlags, uCallbackMessage, hIcon;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string szTip; public uint dwState, dwStateMask;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string szInfo; public uint uVersion;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string szInfoTitle; public uint dwInfoFlags; public Guid guidItem; public uint hBalloonIcon;
    }
    [StructLayout(LayoutKind.Sequential)] struct COPYDATA { public IntPtr dwData; public int cbData; public IntPtr lpData; }
    [DllImport("user32")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, ref COPYDATA l);
    const uint CALLBACK = 0x8000 + 77; static IntPtr tray; static Owner owner; static readonly Guid G = new Guid("1b7c2f2e-5c51-4a52-9d1e-2b9b8f3a4c11");

    class Owner : NativeWindow {
        public Owner() { CreateHandle(new CreateParams { Caption = "TrayPokeOwner" }); }
        protected override void WndProc(ref Message m) {
            if (m.Msg == CALLBACK) { Console.WriteLine("cb " + m.WParam.ToInt64() + " " + m.LParam.ToInt64()); Console.Out.Flush(); }
            base.WndProc(ref m);
        }
    }

    static int Send(uint msg, uint id, uint flags, string tip, uint state, uint mask, uint version, int signature, int size, Guid guid) {
        var d = new Data { signature = signature, message = msg, cbSize = 0, hWnd = (uint)owner.Handle.ToInt64(), uID = id, uFlags = flags, uCallbackMessage = CALLBACK, hIcon = (uint)SystemIcons.Information.Handle.ToInt64(), szTip = tip ?? "", dwState = state, dwStateMask = mask, szInfo = "", uVersion = version, szInfoTitle = "", guidItem = guid };
        int full = Marshal.SizeOf(typeof(Data)); d.cbSize = full - 8; var p = Marshal.AllocHGlobal(full);
        try { Marshal.StructureToPtr(d, p, false); var cd = new COPYDATA { dwData = (IntPtr)1, cbData = size > 0 ? size : full, lpData = p }; return (int)SendMessage(tray, 0x4A, owner.Handle, ref cd).ToInt64(); }
        finally { Marshal.FreeHGlobal(p); }
    }

    [STAThread] static void Main(string[] a) {
        tray = (IntPtr)long.Parse(a[0]); owner = new Owner(); var ui = new Control(); ui.CreateControl(); var h = ui.Handle;
        Console.WriteLine("owner " + owner.Handle.ToInt64()); Console.Out.Flush();
        new Thread(() => {
            string line;
            while ((line = Console.ReadLine()) != null) {
                var p = line.Split(new[] { ' ' }, 3); var cmd = p[0]; uint id = p.Length > 1 && p[1] != "-" ? uint.Parse(p[1]) : 0; var tip = p.Length > 2 ? p[2] : "";
                ui.Invoke((Action)(() => {
                    int r = -1;
                    if (cmd == "add") r = Send(0, id, 1 | 2 | 4, tip, 0, 0, 0, 0x34753423, 0, Guid.Empty);
                    else if (cmd == "modify") r = Send(1, id, 4, tip, 0, 0, 0, 0x34753423, 0, Guid.Empty);
                    else if (cmd == "hide") r = Send(1, id, 8, "", 1, 1, 0, 0x34753423, 0, Guid.Empty);
                    else if (cmd == "version4") r = Send(4, id, 0, "", 0, 0, 4, 0x34753423, 0, Guid.Empty);
                    else if (cmd == "delete") r = Send(2, id, 0, "", 0, 0, 0, 0x34753423, 0, Guid.Empty);
                    else if (cmd == "short") r = Send(0, id, 1 | 2 | 4, tip, 0, 0, 0, 0x34753423, 8 + 24 + 128, Guid.Empty); /* an old app: ends after the tip */
                    else if (cmd == "badsig") r = Send(0, id, 1 | 2 | 4, tip, 0, 0, 0, 0x12345678, 0, Guid.Empty);
                    else if (cmd == "guid") r = Send(0, 99, 1 | 2 | 4 | 0x20, tip, 0, 0, 0, 0x34753423, 0, G);
                    else if (cmd == "exit") { Application.Exit(); return; }
                    Console.WriteLine("sent " + cmd + " " + r); Console.Out.Flush();
                }));
            }
            ui.BeginInvoke((Action)Application.Exit);
        }) { IsBackground = true }.Start();
        Application.Run(); GC.KeepAlive(h);
    }
}
