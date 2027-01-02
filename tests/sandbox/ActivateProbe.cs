// Windows Sandbox only (tests/sandbox/activate-run.ps1): tries every way Windows offers to open an app, a link, a file and "Open with",
// with Explorer and then without it, and writes down exactly what Windows answered, how long its call took, when a window of the app
// showed, and every other window that showed (Windows' own error boxes too), with a picture of the screen when one did.
//   ActivateProbe <cases file> <results file> <pictures folder> <label>
// Each line of the cases file: kind|target|methods|label[|long]   kind: aumid, protocol, file, openwith; methods: comma separated (see Run);
// long: the first way waits up to 50 s for Windows' own answer (the others, and every way without it, give up after 20 s).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

static class ActivateProbe {
    [ComImport, Guid("2e941141-7f97-4756-ba1d-9decde894a3d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IApplicationActivationManager {
        [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string aumid, [MarshalAs(UnmanagedType.LPWStr)] string args, int options, out uint pid);
        [PreserveSig] int ActivateForFile([MarshalAs(UnmanagedType.LPWStr)] string aumid, IntPtr items, [MarshalAs(UnmanagedType.LPWStr)] string verb, out uint pid);
        [PreserveSig] int ActivateForProtocol([MarshalAs(UnmanagedType.LPWStr)] string aumid, IntPtr items, out uint pid);
    }
    [ComImport, Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")] class ApplicationActivationManager { }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct SHELLEXECUTEINFO {
        public int cbSize; public uint fMask; public IntPtr hwnd; public string lpVerb, lpFile, lpParameters, lpDirectory; public int nShow; public IntPtr hInstApp, lpIDList;
        public string lpClass; public IntPtr hkeyClass; public uint dwHotKey; public IntPtr hIcon, hProcess;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct OPENASINFO { public string pcszFile, pcszClass; public int oaifInFlags; }
    [DllImport("shell32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool ShellExecuteEx(ref SHELLEXECUTEINFO info);
    [DllImport("shell32")] static extern int SHOpenWithDialog(IntPtr hwnd, ref OPENASINFO info);
    [DllImport("shell32", CharSet = CharSet.Unicode)] static extern int SHCreateItemFromParsingName(string path, IntPtr pbc, [In] ref Guid riid, out IntPtr item);
    [DllImport("shell32")] static extern int SHCreateShellItemArrayFromShellItem(IntPtr item, [In] ref Guid riid, out IntPtr array);
    [DllImport("shlwapi", CharSet = CharSet.Unicode)] static extern int AssocQueryString(int flags, int str, string assoc, string extra, StringBuilder outBuf, ref int size);
    [DllImport("kernel32")] static extern uint GetProcessId(IntPtr process);
    [DllImport("kernel32")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern int GetPackageFamilyName(IntPtr process, ref uint length, StringBuilder name);
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32")] static extern bool AllowSetForegroundWindow(int pid);
    [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out RECT r);

    static readonly Guid IID_IShellItem = new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), IID_IShellItemArray = new Guid("b63ea76d-1f85-456f-a19c-48159efa858b");
    static StreamWriter log; static string pics; static string label; static IntPtr owner;
    static readonly HashSet<string> KEEP = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "svchost", "csrss", "wininit", "services", "lsass", "smss", "conhost", "WmiPrvSE", "dwm", "fontdrvhost", "powershell", "ActivateProbe", "sihost", "ctfmon", "taskhostw", "winlogon", "audiodg", "TrustedInstaller", "TiWorker", "MsMpEng", "SearchIndexer", "WorkstationShell", "Workstation", "DeskStandIn" };

    [STAThread] static int Main(string[] a) {
        var cases = File.ReadAllLines(a[0]); log = new StreamWriter(a[1], true, new UTF8Encoding(false)) { AutoFlush = true }; pics = a[2]; label = a[3];
        Directory.CreateDirectory(pics);
        /* an owner window, for the methods that give Windows one (as a real app's window would) */
        var ready = new ManualResetEvent(false);
        new Thread(() => { var f = new System.Windows.Forms.Form { Text = "WS-PROBE-OWNER", ShowInTaskbar = false, StartPosition = System.Windows.Forms.FormStartPosition.Manual, Left = -4000, Top = -4000, Width = 200, Height = 100 }; f.Load += (s, e) => { owner = f.Handle; ready.Set(); }; System.Windows.Forms.Application.Run(f); }) { IsBackground = true }.Start();
        ready.WaitOne(5000);
        Say("start", "", "", "", "explorer " + (Process.GetProcessesByName("explorer").Length > 0));
        foreach (var line in cases) {
            if (string.IsNullOrWhiteSpace(line) || line.StartsWith("#")) continue;
            var p = line.Split('|'); var kind = p[0]; var target = p[1]; var methods = p[2].Split(','); var name = p.Length > 3 ? p[3] : target; var longWait = p.Length > 4 && p[4] == "long";
            var firstM = true; foreach (var m in methods) { try { Try(kind, target, m.Trim(), name, firstM && longWait ? 50000 : 20000); } catch (Exception x) { Say("crash", kind, m, name, x.ToString().Replace("\r", " ").Replace("\n", " ")); } firstM = false; } /* "long": the first way waits for Windows' own answer however long it takes (up to 50 s); the rest give up after 20 s */
        }
        Say("done", "", "", "", ""); return 0;
    }

    static void Say(string what, string kind, string method, string name, string rest) {
        var s = label + "\t" + what + "\t" + kind + "\t" + method + "\t" + name + "\t" + rest; log.WriteLine(s); Console.WriteLine(s);
    }

    class Win { public IntPtr h; public uint pid; public string cls, title, proc; public bool cloaked; public int w, hh; }
    static List<Win> Windows() {
        var all = new List<Win>();
        EnumWindows((h, l) => {
            if (!IsWindowVisible(h)) return true;
            uint p; GetWindowThreadProcessId(h, out p); var c = new StringBuilder(256); GetClassName(h, c, 256); var t = new StringBuilder(256); GetWindowText(h, t, 256);
            int v; DwmGetWindowAttribute(h, 14, out v, 4); RECT r; GetWindowRect(h, out r);
            all.Add(new Win { h = h, pid = p, cls = c.ToString(), title = t.ToString(), cloaked = v != 0, w = r.R - r.L, hh = r.B - r.T }); return true;
        }, IntPtr.Zero);
        foreach (var w in all) { try { w.proc = Process.GetProcessById((int)w.pid).ProcessName; } catch { w.proc = "?"; } }
        return all;
    }
    static string Family(int pid) {
        var h = OpenProcess(0x1000, false, (uint)pid); if (h == IntPtr.Zero) return null;
        try { uint n = 256; var s = new StringBuilder(256); return GetPackageFamilyName(h, ref n, s) == 0 ? s.ToString() : null; } finally { CloseHandle(h); }
    }

    static string AppIdFor(string assoc) {
        var b = new StringBuilder(512); int size = b.Capacity;
        return AssocQueryString(0x20 | 0x400, 21 /* ASSOCSTR_APPID */, assoc, null, b, ref size) == 0 ? b.ToString() : null;
    }
    static string Assoc(string assoc, int str) { var b = new StringBuilder(1024); int size = b.Capacity; return AssocQueryString(0x20 | 0x400, str, assoc, null, b, ref size) == 0 ? b.ToString() : null; }

    static IntPtr Items(string what) {
        var g = IID_IShellItem; IntPtr item; var hr = SHCreateItemFromParsingName(what, IntPtr.Zero, ref g, out item); if (hr != 0) throw new Exception("item 0x" + hr.ToString("X8"));
        var g2 = IID_IShellItemArray; IntPtr arr; hr = SHCreateShellItemArrayFromShellItem(item, ref g2, out arr); Marshal.Release(item); if (hr != 0) throw new Exception("array 0x" + hr.ToString("X8"));
        return arr;
    }

    static int Shell(string file, string verb, uint mask, IntPtr hwnd, out int pid) {
        pid = 0;
        var i = new SHELLEXECUTEINFO { cbSize = Marshal.SizeOf(typeof(SHELLEXECUTEINFO)), fMask = mask, hwnd = hwnd, lpVerb = verb, lpFile = file, nShow = 1, lpDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) };
        if (!ShellExecuteEx(ref i)) return Marshal.GetLastWin32Error() | unchecked((int)0x80070000);
        if (i.hProcess != IntPtr.Zero) { pid = (int)GetProcessId(i.hProcess); CloseHandle(i.hProcess); }
        return 0;
    }

    const uint NOCLOSE = 0x40, NO_UI = 0x400, NOASYNC = 0x100, UNICODE = 0x4000;
    /// One way of opening one thing. Answers Windows' HRESULT (0 = it said yes) and the process id if it gave one.
    static int Run(string kind, string target, string m, out int pid, out string note) {
        pid = 0; note = null; uint upid;
        switch (m) {
            case "se": return Shell(target, null, NOCLOSE | NO_UI | NOASYNC | UNICODE, IntPtr.Zero, out pid); /* the shell core today (Launcher.Shell) */
            case "se-ui": return Shell(target, null, NOCLOSE | NOASYNC | UNICODE, IntPtr.Zero, out pid); /* what most apps do: Windows may show its own error box */
            case "se-hwnd": return Shell(target, null, NOCLOSE | NO_UI | NOASYNC | UNICODE, owner, out pid);
            case "se-async": return Shell(target, null, NOCLOSE | NO_UI | UNICODE, IntPtr.Zero, out pid);
            case "se-openas": return Shell(target, "openas", NOCLOSE | NO_UI | NOASYNC | UNICODE, IntPtr.Zero, out pid);
            case "se-appsfolder": return Shell("shell:AppsFolder\\" + target, null, NOCLOSE | NO_UI | NOASYNC | UNICODE, IntPtr.Zero, out pid);
            case "openwith": { var o = new OPENASINFO { pcszFile = target, oaifInFlags = 0x1 | 0x4 | 0x20 /* ALLOW_REGISTRATION | EXEC | HIDE_REGISTRATION */ }; return SHOpenWithDialog(owner, ref o); }
            case "aam": case "aam-quiet": {
                var aum = (IApplicationActivationManager)new ApplicationActivationManager();
                try { var hr = aum.ActivateApplication(target, null, m == "aam-quiet" ? 0x2 | 0x4 : 0, out upid); pid = (int)upid; return hr; } finally { Marshal.ReleaseComObject(aum); }
            }
            case "aam-protocol": case "aam-file": {
                var assoc = kind == "file" ? Path.GetExtension(target) : target.Substring(0, target.IndexOf(':'));
                var id = AppIdFor(assoc); note = "appid " + id; if (id == null || !id.Contains("!")) return unchecked((int)0x80070490); /* not a packaged app */
                var arr = Items(target); var aum = (IApplicationActivationManager)new ApplicationActivationManager();
                try { var hr = m == "aam-file" ? aum.ActivateForFile(id, arr, "open", out upid) : aum.ActivateForProtocol(id, arr, out upid); pid = (int)upid; return hr; }
                finally { Marshal.ReleaseComObject(aum); Marshal.Release(arr); }
            }
            case "winrt": {
                var op = global::Windows.System.Launcher.LaunchUriAsync(new Uri(target));
                var t = System.WindowsRuntimeSystemExtensions.AsTask(op); if (!t.Wait(60000)) return unchecked((int)0x800705B4);
                return t.Result ? 0 : 1;
            }
            case "winrt-file": {
                var f = System.WindowsRuntimeSystemExtensions.AsTask(global::Windows.Storage.StorageFile.GetFileFromPathAsync(target)); f.Wait(10000);
                var t = System.WindowsRuntimeSystemExtensions.AsTask(global::Windows.System.Launcher.LaunchFileAsync(f.Result)); if (!t.Wait(60000)) return unchecked((int)0x800705B4);
                return t.Result ? 0 : 1;
            }
        }
        throw new Exception("no method " + m);
    }

    static void Try(string kind, string target, string m, string name, int cap) {
        var beforeWins = new HashSet<IntPtr>(Windows().Select(w => w.h));
        var beforeProcs = new HashSet<int>(Process.GetProcesses().Select(p => { var id = p.Id; p.Dispose(); return id; }));
        string family = null;
        if (kind == "aumid") family = target.Split('!')[0];
        else { var assoc = kind == "protocol" ? target.Substring(0, target.IndexOf(':')) : Path.GetExtension(target); var id = AppIdFor(assoc); if (id != null && id.Contains("!")) family = id.Split('!')[0]; if (kind != "openwith") Say("assoc", kind, m, name, "appid " + id + " | command " + Assoc(assoc, 1) + " | exe " + Assoc(assoc, 2) + " | delegate " + Assoc(assoc, 18)); }
        AllowSetForegroundWindow(-1);
        int hr = 0, pid = 0; string note = null, err = null; long retMs = -1; var sw = Stopwatch.StartNew();
        var th = new Thread(() => { try { int p; string n; hr = Run(kind, target, m, out p, out n); pid = p; note = n; } catch (Exception x) { err = x.GetType().Name + ": " + x.Message; hr = x.HResult; } retMs = sw.ElapsedMilliseconds; });
        th.SetApartmentState(ApartmentState.STA); th.IsBackground = true; th.Start();
        var seen = new Dictionary<IntPtr, string>(); long firstMs = -1, appMs = -1; string first = null, app = null;
        while (sw.ElapsedMilliseconds < cap) {
            foreach (var w in Windows()) {
                if (beforeWins.Contains(w.h)) continue;
                if (w.proc == "ActivateProbe" && w.title == "WS-PROBE-OWNER") continue;
                var fam = Family((int)w.pid);
                if (!seen.ContainsKey(w.h)) {
                    var d = w.proc + " pid " + w.pid + " class " + w.cls + " '" + w.title + "' " + w.w + "x" + w.hh + (w.cloaked ? " CLOAKED" : "") + (fam != null ? " family " + fam : "") + " at " + sw.ElapsedMilliseconds + " ms";
                    seen[w.h] = d; if (firstMs < 0) { firstMs = sw.ElapsedMilliseconds; first = d; }
                } else if (!w.cloaked && seen[w.h].Contains(" CLOAKED") && !seen[w.h].Contains("uncloaked")) seen[w.h] += ", uncloaked at " + sw.ElapsedMilliseconds + " ms";
                if (appMs < 0 && !w.cloaked && (family != null && string.Equals(fam, family, StringComparison.OrdinalIgnoreCase) || pid > 0 && w.pid == pid || w.cls == "ApplicationFrameWindow" || w.proc == "WinPoke" || kind == "openwith" || m == "se-openas")) { appMs = sw.ElapsedMilliseconds; app = seen[w.h]; }
            }
            if (retMs >= 0 && (appMs >= 0 || hr != 0) && sw.ElapsedMilliseconds > Math.Max(retMs, appMs) + 2500) break; /* answered, and settled */
            if (appMs >= 0 && sw.ElapsedMilliseconds > appMs + 8000) break; /* the app showed: Windows' call may still be waiting */
            if (retMs >= 0 && hr == 0 && appMs < 0 && sw.ElapsedMilliseconds > retMs + 15000) break; /* "yes", and nothing in 15 s */
            Thread.Sleep(40);
        }
        var newProcs = new List<string>();
        foreach (var p in Process.GetProcesses()) { using (p) { if (beforeProcs.Contains(p.Id)) continue; var f = Family(p.Id); newProcs.Add(p.ProcessName + " " + p.Id + (f != null ? " (" + f + ")" : "")); } }
        string pic = null;
        if (seen.Count > 0) { try { pic = Path.Combine(pics, (label + "-" + kind + "-" + m + "-" + Clean(name)) + ".png"); Shot(pic); } catch (Exception x) { pic = "shot failed " + x.Message; } }
        Say("result", kind, m, name, "hr 0x" + hr.ToString("X8") + (err != null ? " (" + err + ")" : "") + " | returned " + (retMs < 0 ? "STILL WAITING at " + sw.ElapsedMilliseconds : retMs.ToString()) + " ms | pid " + pid + " | app window " + (appMs < 0 ? "none" : appMs + " ms: " + app) + " | first window " + (firstMs < 0 ? "none" : firstMs + " ms") + (note != null ? " | " + note : ""));
        foreach (var kv in seen) Say("window", kind, m, name, kv.Value);
        Say("procs", kind, m, name, string.Join(", ", newProcs));
        if (pic != null) Say("picture", kind, m, name, pic);
        /* put it all away again: close the new windows, then end the new processes (never Windows' own services) */
        foreach (var h in seen.Keys) PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero);
        Thread.Sleep(800);
        foreach (var p in Process.GetProcesses()) { using (p) { if (beforeProcs.Contains(p.Id) || KEEP.Contains(p.ProcessName)) continue; try { p.Kill(); } catch { } } }
        if (retMs < 0) { th.Join(20000); Say("late", kind, m, name, "hr 0x" + hr.ToString("X8") + " returned " + (retMs < 0 ? "still waiting" : retMs + " ms")); }
        Thread.Sleep(1500);
    }
    static string Clean(string s) { var b = new StringBuilder(); foreach (var c in s) b.Append(char.IsLetterOrDigit(c) ? c : '_'); return b.Length > 40 ? b.ToString(0, 40) : b.ToString(); }
    static void Shot(string file) {
        var r = System.Windows.Forms.SystemInformation.VirtualScreen;
        using (var b = new Bitmap(r.Width, r.Height)) { using (var g = Graphics.FromImage(b)) g.CopyFromScreen(r.Left, r.Top, 0, 0, r.Size); b.Save(file, ImageFormat.Png); }
    }
}
