// "Safely remove" for USB drives, cards and discs, with no Explorer (its tray icon for this was Explorer's). The drive letter leads
// to its disk (the volume's device number, IOCTL_STORAGE_GET_DEVICE_NUMBER, matched against Windows' list of disks), then up to the
// device that can come out (a USB stick, a card reader; the first one Windows marks removable), and Windows is asked to let it go
// (CM_Request_Device_Eject), exactly what the tray icon did. Windows first asks every program and driver; if one still has a file
// open, it says no. Then Windows writes down which program stopped it (the Kernel-PnP event 225 in the System log: "The application
// ... with process id ... stopped the removal"), so the answer can say "In use by Notepad" rather than "in use".
//
// Requests:
//   drive.removable                 -> [{letter, label, name (the device's own), kind, size, system}] drives that can come out
//   drive.eject {letter}            -> {done: true, safe: true, name} or {done: false, inUse: true, by: "Notepad" | null, pid, why};
//                                      test mode: {dry: true, would, name, instance}. A drive that can't come out is refused.
//   eject.explain {veto, vetoName, by?} -> the plain words for a refusal (checks)
// Events: drive.ejected {letter, name} (then Windows' own drive.removed follows, Devices.cs)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Diagnostics.Eventing.Reader;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

class Eject : IShellPart {
    public string Name { get { return "eject"; } }
    ShellContext ctx;
    public void Start(ShellContext c) { ctx = c; }
    public void Stop() { }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "drive.removable": answer = Task.Run(() => (object)Removable()); return true;
            case "drive.eject": { var l = Letter(Q.S(q, "letter")); answer = Task.Run(() => Out(l)); return true; }
            case "eject.explain": answer = new { why = Why((int)Q.L(q, "veto"), Q.S(q, "vetoName"), Q.S(q, "by")) }; return true;
        }
        return false;
    }
    static string Letter(string s) { s = (s ?? "").Trim().TrimEnd('\\', ':').ToUpperInvariant(); if (s.Length != 1 || s[0] < 'A' || s[0] > 'Z') throw new InvalidOperationException("Say which drive, like E."); return s; }

    public class Found { public uint inst; public string name, instance, kind; public bool system; }

    /// The device to take out for a drive letter, or null when it can't come out (a drive inside the PC, a network drive...).
    public static Found Find(string letter) {
        var root = letter + ":\\"; var type = GetDriveType(root); if (type != 2 && type != 3 && type != 5) return null; /* removable, fixed (USB disks say fixed), disc */
        var sys = Path.GetPathRoot(Environment.SystemDirectory).StartsWith(letter, StringComparison.OrdinalIgnoreCase);
        int devType, devNum; if (!Number(@"\\.\" + letter + ":", out devType, out devNum)) return null;
        var guid = type == 5 ? CDROM : DISK; uint disk = 0;
        var set = SetupDiGetClassDevs(ref guid, null, IntPtr.Zero, 0x12 /* present | interfaces */); if (set == (IntPtr)(-1)) return null;
        try {
            for (uint i = 0; ; i++) {
                var ifd = new IFDATA { size = Marshal.SizeOf(typeof(IFDATA)) }; if (!SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref guid, i, ref ifd)) break;
                var dev = new DEVINFO { size = Marshal.SizeOf(typeof(DEVINFO)) }; uint need;
                SetupDiGetDeviceInterfaceDetail(set, ref ifd, IntPtr.Zero, 0, out need, ref dev); if (need == 0) continue;
                var buf = Marshal.AllocHGlobal((int)need);
                try {
                    Marshal.WriteInt32(buf, IntPtr.Size == 8 ? 8 : 6);
                    if (!SetupDiGetDeviceInterfaceDetail(set, ref ifd, buf, need, out need, ref dev)) continue;
                    var path = Marshal.PtrToStringUni(buf + 4); int t2, n2;
                    if (Number(path, out t2, out n2) && t2 == devType && n2 == devNum) { disk = dev.inst; break; }
                } finally { Marshal.FreeHGlobal(buf); }
            }
        } finally { SetupDiDestroyDeviceInfoList(set); }
        if (disk == 0) return null;
        /* up from the disk to the first device Windows says can be removed: the stick, the card reader, the USB disk's case */
        uint at = disk;
        for (int up = 0; up < 5 && at != 0; up++) {
            uint status, problem; if (CM_Get_DevNode_Status(out status, out problem, at, 0) == 0 && (status & 0x4000 /* DN_REMOVABLE */) != 0)
                return new Found { inst = at, name = Prop(at, 0x0D /* friendly name */) ?? Prop(at, 0x01 /* description */) ?? "USB device", instance = Id(at), kind = type == 5 ? "disc" : type == 2 ? "removable" : "disk", system = sys };
            uint parent; if (CM_Get_Parent(out parent, at, 0) != 0) break; at = parent;
        }
        return null;
    }
    static bool Number(string path, out int type, out int num) {
        type = num = -1;
        using (var h = CreateFile(path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero)) {
            if (h.IsInvalid) return false; var n = new byte[12]; uint got;
            if (!DeviceIoControl(h, 0x2D1080 /* IOCTL_STORAGE_GET_DEVICE_NUMBER */, IntPtr.Zero, 0, n, 12, out got, IntPtr.Zero)) return false;
            type = BitConverter.ToInt32(n, 0); num = BitConverter.ToInt32(n, 4); return true;
        }
    }
    static string Prop(uint inst, int prop) {
        var b = new byte[1024]; uint len = (uint)b.Length, kind;
        if (CM_Get_DevNode_Registry_Property(inst, prop, out kind, b, ref len, 0) != 0 || len < 2) return null;
        var s = Encoding.Unicode.GetString(b, 0, (int)len).TrimEnd('\0'); return s == "" ? null : s;
    }
    static string Id(uint inst) { var sb = new StringBuilder(400); return CM_Get_Device_ID(inst, sb, 400, 0) == 0 ? sb.ToString() : ""; }

    List<object> Removable() {
        var l = new List<object>();
        foreach (var d in DriveInfo.GetDrives()) {
            try {
                var letter = d.Name.Substring(0, 1); var f = Find(letter); if (f == null || f.system) continue;
                bool ready = d.IsReady; l.Add(new Dictionary<string, object> { { "letter", letter }, { "label", ready ? d.VolumeLabel : "" }, { "name", f.name }, { "kind", f.kind }, { "size", ready ? d.TotalSize : 0 }, { "ready", ready } });
            } catch { }
        }
        return l;
    }

    object Out(string letter) {
        var f = Find(letter);
        if (f == null) throw new InvalidOperationException(letter + ": can't be taken out safely: it isn't a USB drive, card or disc.");
        if (f.system) throw new InvalidOperationException(letter + ": is where Windows is, so it can't be taken out while the PC is on.");
        if (ctx.Test) return new { dry = true, would = "eject", name = f.name, instance = f.instance, kind = f.kind };
        var asked = DateTime.UtcNow; int veto; var vn = new StringBuilder(400);
        var r = CM_Request_Device_Eject(f.inst, out veto, vn, vn.Capacity, 0);
        Core.Log("eject " + letter + ": " + f.instance + " -> cr " + r + ", veto " + veto + " " + vn);
        if (r == 0 && veto == 0) { ctx.Post(() => ctx.Say("drive.ejected", new { letter, name = f.name })); return new { done = true, safe = true, name = f.name, letter }; }
        int pid; string by = WhoStopped(asked, out pid);
        if (by == null && (veto == 3 /* a Windows app */ || veto == 4 /* a service */) && vn.Length > 0) by = Path.GetFileNameWithoutExtension(vn.ToString());
        if (by == null) by = RunningFrom(letter, out pid);
        return new { done = false, inUse = veto == 5 || veto == 2 || veto == 3 || veto == 4 || by != null, by, pid = pid > 0 ? (object)pid : null, veto, why = Why(veto, vn.ToString(), by), name = f.name, letter };
    }

    /// The plain words for Windows' reason.
    public static string Why(int veto, string vetoName, string by) {
        if (!string.IsNullOrEmpty(by)) return "In use by " + by + ". Close it (or what it has open from the drive), then try again.";
        switch (veto) {
            case 2: case 5: return "A program still has a file open on it. Close what you were using from the drive, then try again.";
            case 3: return "In use by " + (string.IsNullOrEmpty(vetoName) ? "a program" : Path.GetFileNameWithoutExtension(vetoName)) + ".";
            case 4: return "A Windows service is using it" + (string.IsNullOrEmpty(vetoName) ? "" : " (" + vetoName + ")") + ". Try again in a moment.";
            case 6: case 7: case 11: return "Its driver won't let it go right now. Try again in a moment.";
            case 9: return "It needs power to come out cleanly; try again.";
            case 10: return "Windows needs this device, so it can't be taken out.";
            case 12: return "Windows says only an administrator may take this device out.";
            case 13: return "It is already out: safe to remove.";
        }
        return "Windows would not let it go just now. Try again in a moment.";
    }

    /// Who Windows says stopped it: the newest Kernel-PnP event 225 since we asked, and its program's own name ("Notepad").
    static string WhoStopped(DateTime since, out int pid) {
        pid = 0;
        try {
            var ms = (long)Math.Max(5000, (DateTime.UtcNow - since).TotalMilliseconds + 5000);
            var q = new EventLogQuery("System", PathType.LogName, "*[System[Provider[@Name='Microsoft-Windows-Kernel-PnP'] and (EventID=225) and TimeCreated[timediff(@SystemTime) <= " + ms + "]]]") { ReverseDirection = true };
            using (var r = new EventLogReader(q)) {
                var e = r.ReadEvent(); if (e == null) return null;
                using (e) {
                    string image = null;
                    foreach (var p in e.Properties) { var v = p.Value; if (v is uint || v is int || v is long || v is ulong) { if (pid == 0) pid = Convert.ToInt32(v); } else if (v is string && ((string)v).EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) image = (string)v; }
                    if (image == null) { var m = Regex.Match(e.FormatDescription() ?? "", @"application (.+?\.exe) with process id (\d+)", RegexOptions.IgnoreCase); if (m.Success) { image = m.Groups[1].Value; pid = int.Parse(m.Groups[2].Value); } }
                    return AppName(pid, image);
                }
            }
        } catch (Exception x) { Core.Log("eject: the event log: " + x.Message); return null; }
    }
    /// A program's own name: its description ("Notepad", "Microsoft Word"), else its file name.
    public static string AppName(int pid, string image) {
        try { if (pid > 0) using (var p = Process.GetProcessById(pid)) { try { var d = p.MainModule.FileVersionInfo.FileDescription; if (!string.IsNullOrWhiteSpace(d)) return d.Trim(); } catch { } if (!string.IsNullOrEmpty(p.MainWindowTitle)) return p.ProcessName; return p.ProcessName; } } catch { }
        return string.IsNullOrEmpty(image) ? null : Path.GetFileNameWithoutExtension(image.Replace('/', '\\').Split('\\').Last());
    }
    /// The last guess: a program started from the drive itself.
    static string RunningFrom(string letter, out int pid) {
        pid = 0;
        foreach (var p in Process.GetProcesses()) using (p) { try { var f = p.MainModule.FileName; if (f.StartsWith(letter + ":\\", StringComparison.OrdinalIgnoreCase)) { pid = p.Id; return AppName(p.Id, f); } } catch { } }
        return null;
    }

    static readonly Guid DISK = new Guid("53f56307-b6bf-11d0-94f2-00a0c91efb8b"), CDROM = new Guid("53f56308-b6bf-11d0-94f2-00a0c91efb8b");
    [StructLayout(LayoutKind.Sequential)] struct IFDATA { public int size; public Guid cls; public uint flags; public IntPtr reserved; }
    [StructLayout(LayoutKind.Sequential)] struct DEVINFO { public int size; public Guid cls; public uint inst; public IntPtr reserved; }
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern uint GetDriveType(string root);
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr sec, uint how, uint flags, IntPtr tmpl);
    [DllImport("kernel32", SetLastError = true)] static extern bool DeviceIoControl(Microsoft.Win32.SafeHandles.SafeFileHandle h, uint code, IntPtr inb, uint inl, byte[] outb, uint outl, out uint got, IntPtr ov);
    [DllImport("setupapi", CharSet = CharSet.Unicode)] static extern IntPtr SetupDiGetClassDevs(ref Guid cls, string enumerator, IntPtr parent, uint flags);
    [DllImport("setupapi")] static extern bool SetupDiEnumDeviceInterfaces(IntPtr set, IntPtr dev, ref Guid cls, uint i, ref IFDATA d);
    [DllImport("setupapi", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr set, ref IFDATA d, IntPtr detail, uint size, out uint need, ref DEVINFO dev);
    [DllImport("setupapi")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr set);
    [DllImport("cfgmgr32")] static extern int CM_Get_DevNode_Status(out uint status, out uint problem, uint inst, uint flags);
    [DllImport("cfgmgr32")] static extern int CM_Get_Parent(out uint parent, uint inst, uint flags);
    [DllImport("cfgmgr32", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_ID(uint inst, StringBuilder buf, int len, uint flags);
    [DllImport("cfgmgr32", CharSet = CharSet.Unicode)] static extern int CM_Get_DevNode_Registry_Property(uint inst, int prop, out uint kind, byte[] buf, ref uint len, uint flags);
    [DllImport("cfgmgr32", CharSet = CharSet.Unicode)] static extern int CM_Request_Device_Eject(uint inst, out int veto, StringBuilder name, int len, uint flags);
}
