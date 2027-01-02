// Pins on the 3D bar (bar3d.js), the whole-desktop edition's taskbar: apps you keep on it whether they are open or not, as on Explorer's
// taskbar. The pins themselves are kept with Workstation's settings (prefs.barPins); this part only reads what the screen can't:
//   pins.windows               the apps pinned on Windows' own taskbar, in Windows' order, so the bar starts with the same ones (the screen
//                              asks once, the first time the bar is the taskbar): {folder, pins: [pin...]}. Only read: Windows' pins folder
//                              and its order are never changed. Store apps pinned without a shortcut file are not in the folder, so not here.
//   pins.make {app}            one pin for an app in the launcher's list (its id)
//   pins.make {path}           one pin for a shortcut file
//   pins.make {exe, aumid?}    one pin for an open window's program (the launcher's entry for it when there is one)
//   pins.icon {path}           the picture of a shortcut or program, as a data: address
// A pin: {key, name, app?, link?, target?, args?, dir?, aumid?, special?, exe?, exeName?, under?, icon?}. How the bar tells an open window
// is a pinned app's: the same app id (aumid, Windows' AppUserModelID), the same program (exe), a program of that name inside the folder of
// an app that starts through a launcher of its own (Discord's shortcut runs its launcher with --processStart Discord.exe: exeName and under), or
// any program inside the app's own folder (under: Steam's windows belong to steamwebhelper.exe). File Explorer is Workstation's Files
// (special "files"). Windows' own folders (System32, Program Files...) are never an app's folder.
// In test mode WS_SHELL_TEST_PINS names a folder standing in for Windows' pins folder, with Windows' order in favorites.bin there if any;
// without it a test copy has no Windows pins at all (your own are never taken into a test).
//   WorkstationShell.exe --pins   prints what pins.windows would answer, without pictures (read-only)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;
using A = AppsNative;

class BarPins : IShellPart {
    public string Name { get { return "pins"; } }
    public void Start(ShellContext c) { }
    public void Stop() { }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "pins.windows": answer = Sta(() => new Dictionary<string, object> { { "folder", Folder }, { "pins", Windows(true) } }); return true;
            case "pins.make": {
                string app = Q.S(q, "app"), path = Q.S(q, "path"), exe = Q.S(q, "exe"), aumid = Q.S(q, "aumid"), name = Q.S(q, "name");
                answer = Sta(() => {
                    Dictionary<string, object> p;
                    if (app != "") { var a = Apps.Current == null ? null : Apps.Current.Find(app); if (a == null) throw new InvalidOperationException("no app " + app); p = FromApp(a); }
                    else if (path != "") { if (!File.Exists(path)) throw new InvalidOperationException("not found: " + path); p = FromLink(path, Known()); }
                    else if (exe != "" || aumid != "") p = FromWindow(exe, aumid, name, Known());
                    else throw new InvalidOperationException("pins.make needs an app, a shortcut or a program");
                    if (p != null) Picture(p);
                    return p;
                });
                return true;
            }
            case "pins.icon": { var path = Q.S(q, "path"); answer = Sta(() => new { path, png = Icon(path) }); return true; }
        }
        return false;
    }

    /// Windows' taskbar pins folder (or, in test mode, the folder standing in for it).
    public static string Folder {
        get {
            var t = Environment.GetEnvironmentVariable("WS_SHELL_TEST_PINS");
            if (Core.Test && !string.IsNullOrEmpty(t)) return Path.GetFullPath(t).TrimEnd('\\');
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar");
        }
    }
    static bool TestFolder { get { return Core.Test && !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("WS_SHELL_TEST_PINS")); } }

    /// Every pin in the folder, in Windows' order. Shortcuts Windows keeps for pins you took off (the Tombstones folder) are left out,
    /// as are hidden files (desktop.ini).
    public static List<Dictionary<string, object>> Windows(bool pictures) {
        var dir = Folder; var all = new List<Dictionary<string, object>>(); if (!Directory.Exists(dir)) return all;
        if (Core.Test && !TestFolder) return all; /* checks never take your own pins (only a folder they name: WS_SHELL_TEST_PINS) */
        var files = new List<string>();
        try { foreach (var f in Directory.GetFiles(dir, "*.lnk", SearchOption.TopDirectoryOnly)) { try { if ((File.GetAttributes(f) & (FileAttributes.Hidden | FileAttributes.System)) != 0) continue; } catch { continue; } files.Add(f); } }
        catch (Exception x) { Core.Log("pins: " + dir + ": " + x.Message); return all; }
        var order = Order(files);
        var known = Known(); var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var f in order) {
            Dictionary<string, object> p = null; try { p = FromLink(f, known); } catch (Exception x) { Core.Log("pins: " + f + ": " + x.Message); }
            if (p == null || !seen.Add((string)p["key"])) continue;
            if (pictures) Picture(p);
            all.Add(p);
        }
        return all;
    }

    /// Windows keeps its taskbar's order in its own setting (Taskband\Favorites: a list of the pinned items, each with its file name inside):
    /// the files in the order their names first appear there; any it doesn't name come after, oldest first. Only read.
    static List<string> Order(List<string> files) {
        byte[] blob = null;
        try {
            if (TestFolder) { var b = Path.Combine(Folder, "favorites.bin"); if (File.Exists(b)) blob = File.ReadAllBytes(b); }
            else using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\Taskband")) blob = k == null ? null : k.GetValue("Favorites") as byte[];
        } catch { }
        string even = "", odd = "";
        if (blob != null && blob.Length > 2) { even = Encoding.Unicode.GetString(blob).ToLowerInvariant(); odd = Encoding.Unicode.GetString(blob, 1, blob.Length - 1).ToLowerInvariant(); }
        Func<string, long> at = f => {
            var n = Path.GetFileName(f).ToLowerInvariant(); int e = even.IndexOf(n, StringComparison.Ordinal), o = odd.IndexOf(n, StringComparison.Ordinal);
            long best = long.MaxValue; if (e >= 0) best = 2L * e; if (o >= 0) best = Math.Min(best, 2L * o + 1); return best;
        };
        Func<string, long> born = f => { try { return File.GetCreationTimeUtc(f).Ticks; } catch { return 0; } };
        return files.OrderBy(at).ThenBy(born).ThenBy(f => f, StringComparer.OrdinalIgnoreCase).ToList();
    }

    // ---- reading a shortcut: where it points, with what, from where, its picture and its app id
    [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellLinkW {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int n, IntPtr data, uint flags);
        void GetIDList(out IntPtr pidl);
        void SetIDList(IntPtr pidl);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetHotkey(out short k);
        void SetHotkey(short k);
        void GetShowCmd(out int c);
        void SetShowCmd(int c);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n, out int i);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string s, int i);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string s, uint r);
        void Resolve(IntPtr h, uint flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string s);
    }
    [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class ShellLinkObject { }
    [DllImport("shell32", CharSet = CharSet.Unicode)] static extern int SHGetNameFromIDList(IntPtr pidl, uint how, out IntPtr name);

    public class Link { public string file, name, target, args, dir, icon, aumid; public int iconIndex; }
    /// One shortcut, read with Windows' own shortcut object (nothing in it is changed or saved).
    public static Link Read(string f) {
        object o = null;
        try {
            o = new ShellLinkObject(); ((IPersistFile)o).Load(f, 0 /* STGM_READ */); var l = (IShellLinkW)o;
            var s = new StringBuilder(1024); var k = new Link { file = f };
            l.GetPath(s, s.Capacity, IntPtr.Zero, 0); k.target = Clean(s.ToString());
            if (k.target == null) { IntPtr pidl; l.GetIDList(out pidl); if (pidl != IntPtr.Zero) try { IntPtr n; if (SHGetNameFromIDList(pidl, A.SIGDN_DESKTOPABSOLUTEPARSING, out n) == 0) k.target = A.Take(n); } finally { A.CoTaskMemFree(pidl); } } /* a place, not a file: "::{...}" */
            s.Clear(); l.GetArguments(s, s.Capacity); k.args = s.Length > 0 ? s.ToString() : null;
            s.Clear(); l.GetWorkingDirectory(s, s.Capacity); k.dir = Clean(s.ToString());
            s.Clear(); int ii; l.GetIconLocation(s, s.Capacity, out ii); k.icon = Clean(s.ToString()); k.iconIndex = ii;
            var ps = o as A.IPropertyStore; if (ps != null) { var key = A.AppId; using (var pv = new A.PROPVARIANT()) if (ps.GetValue(ref key, pv) == 0) { var id = pv.Text(); if (!string.IsNullOrEmpty(id)) k.aumid = id; } }
            k.name = Path.GetFileNameWithoutExtension(f);
            return k;
        } finally { A.Free(o); }
    }
    static string Clean(string p) { if (string.IsNullOrWhiteSpace(p)) return null; p = Environment.ExpandEnvironmentVariables(p.Trim().Trim('"')); return p; }

    /// The launcher's list, to name pins and start them the way the launcher does.
    static List<App> Known() { var c = Apps.Current; if (c == null) { try { string src; return new Apps().Read(out src); } catch { return new List<App>(); } } c.Ready(8000); return c.All ?? new List<App>(); }

    static bool Same(string a, string b) { return !string.IsNullOrEmpty(a) && !string.IsNullOrEmpty(b) && string.Equals(Full(a), Full(b), StringComparison.OrdinalIgnoreCase); }
    static string Full(string p) { try { return Path.IsPathRooted(p) ? Path.GetFullPath(p) : p; } catch { return p; } }

    /// The launcher's entry for a shortcut: the same app id, else the same program with the same arguments, else the same program.
    static App Match(List<App> known, string aumid, string target, string args) {
        App a = null;
        if (!string.IsNullOrEmpty(aumid)) a = known.FirstOrDefault(x => string.Equals(x.aumid, aumid, StringComparison.OrdinalIgnoreCase) || string.Equals(x.id, aumid, StringComparison.OrdinalIgnoreCase));
        if (a == null && !string.IsNullOrEmpty(target)) a = known.FirstOrDefault(x => Same(x.target, target) && string.Equals(x.args ?? "", args ?? "", StringComparison.OrdinalIgnoreCase))
            ?? (string.IsNullOrEmpty(args) ? known.FirstOrDefault(x => Same(x.target, target) && string.IsNullOrEmpty(x.args) && !x.minor) : null)
            ?? known.FirstOrDefault(x => Same(x.target, target) && !x.minor); /* Task Manager's own shortcut on Start has "/7" after it */
        return a;
    }

    public static Dictionary<string, object> FromLink(string f, List<App> known) {
        var k = Read(f); if (k == null) return null;
        var a = Match(known, k.aumid, k.target, k.args);
        var special = Apps.Special(new App { id = k.aumid ?? (a == null ? "" : a.id), target = k.target, args = k.args }) ?? (a == null ? null : a.special);
        var p = new Dictionary<string, object> { { "name", special == "files" ? "Files" : a != null ? a.name : k.name }, { "link", f } };
        Put(p, "app", a == null ? null : a.id); Put(p, "target", k.target); Put(p, "args", k.args); Put(p, "dir", k.dir); Put(p, "aumid", k.aumid ?? (a == null ? null : a.aumid)); Put(p, "special", special);
        if (special != "files") Programs(p, k.target, k.args); /* Files' windows are Workstation's own, never explorer.exe */
        p["key"] = special == "files" ? "files" : a != null ? "app:" + a.id : "link:" + f.ToLowerInvariant();
        return p;
    }

    public static Dictionary<string, object> FromApp(App a) {
        var p = new Dictionary<string, object> { { "name", a.special == "files" ? "Files" : a.name }, { "app", a.id }, { "key", a.special == "files" ? "files" : "app:" + a.id } };
        Put(p, "target", a.kind == "store" ? null : a.target); Put(p, "args", a.args); Put(p, "aumid", a.aumid); Put(p, "special", a.special);
        if (a.kind != "store" && a.special != "files") Programs(p, a.target, a.args);
        return p;
    }

    /// An open window's program: the launcher's entry for it when there is one (by app id, then by program), else the program itself,
    /// named as its file says ("Brave Browser"), or as the bar named it.
    public static Dictionary<string, object> FromWindow(string exe, string aumid, string name, List<App> known) {
        var a = Match(known, aumid, exe, null);
        if (a != null) { var p = FromApp(a); if (!p.ContainsKey("exe") && !string.IsNullOrEmpty(exe)) p["exe"] = exe; if (!p.ContainsKey("aumid") && !string.IsNullOrEmpty(aumid)) p["aumid"] = aumid; return p; }
        if (string.IsNullOrEmpty(exe)) throw new InvalidOperationException("that window's program is not known");
        string said = null; try { said = FileVersionInfo.GetVersionInfo(exe).FileDescription; } catch { }
        var q = new Dictionary<string, object> { { "name", !string.IsNullOrWhiteSpace(said) ? said.Trim() : !string.IsNullOrWhiteSpace(name) ? name.Trim() : Path.GetFileNameWithoutExtension(exe) }, { "key", "exe:" + exe.ToLowerInvariant() }, { "target", exe } };
        Put(q, "aumid", aumid); Programs(q, exe, null);
        return q;
    }

    /// Which program the windows will belong to, and the app's own folder. A launcher that starts the real program (Squirrel's
    /// --processStart, as Discord uses: the real Discord.exe is in a folder of its version inside) also gives the real program's name.
    static readonly Regex PROCESS_START = new Regex(@"--processStart(?:AndWait)?\s+(""[^""]+""|\S+)", RegexOptions.IgnoreCase);
    static void Programs(Dictionary<string, object> p, string target, string args) {
        if (string.IsNullOrEmpty(target) || !Path.IsPathRooted(target) || !target.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) return;
        var full = Full(target); var m = PROCESS_START.Match(args ?? "");
        p["exe"] = full; if (m.Success) p["exeName"] = Path.GetFileName(m.Groups[1].Value.Trim('"')); /* the launcher's own program, and the real one's name */
        var dir = Path.GetDirectoryName(full); if (!Shared(dir)) p["under"] = dir.TrimEnd('\\') + "\\";
    }

    /// Folders many programs share, which are never one app's own: Windows' folder and everything in it, the Program Files folders,
    /// ProgramData, your profile and its AppData folders themselves, a drive's top.
    static bool Shared(string dir) {
        if (string.IsNullOrEmpty(dir)) return true; dir = dir.TrimEnd('\\');
        if (dir.Length <= 3) return true;
        var win = Environment.GetFolderPath(Environment.SpecialFolder.Windows).TrimEnd('\\');
        if (dir.Equals(win, StringComparison.OrdinalIgnoreCase) || dir.StartsWith(win + "\\", StringComparison.OrdinalIgnoreCase)) return true;
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        foreach (var s in new[] { Environment.GetEnvironmentVariable("ProgramW6432"), Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
            Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
            local, string.IsNullOrEmpty(local) ? null : Path.Combine(local, "Programs"), string.IsNullOrEmpty(local) ? null : Path.Combine(local, "Microsoft", "WindowsApps"), Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory) })
            if (!string.IsNullOrEmpty(s) && dir.Equals(s.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    static void Put(Dictionary<string, object> d, string k, string v) { if (!string.IsNullOrEmpty(v)) d[k] = v; }

    // ---- pictures
    static void Picture(Dictionary<string, object> p) {
        string png = null; object v;
        if (p.TryGetValue("app", out v) && Apps.Current != null) { var a = Apps.Current.Find((string)v); if (a != null) { var f = a.icon != null && File.Exists(a.icon) ? a.icon : AppIcons.Make(a, true); if (f != null) png = AppIcons.DataUrl(f); } }
        if (png == null && p.TryGetValue("link", out v)) png = Icon((string)v);
        if (png == null && p.TryGetValue("target", out v)) png = Icon((string)v);
        if (png != null) p["icon"] = png;
    }
    /// A shortcut's or program's picture, made with Windows' own picture maker and kept with the launcher's (made again when the file changes).
    public static string Icon(string path) {
        if (string.IsNullOrEmpty(path) || !Path.IsPathRooted(path) || !File.Exists(path)) return null;
        string stamp = ""; try { stamp = File.GetLastWriteTimeUtc(path).Ticks.ToString(); } catch { }
        var lnk = path.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase);
        var a = new App { id = path, kind = "desktop", link = lnk ? path : null, target = lnk ? null : path, stamp = "pin" + stamp };
        var f = AppIcons.FileFor(a); a.icon = f;
        if (!File.Exists(f)) f = AppIcons.Make(a, true);
        return f == null ? null : AppIcons.DataUrl(f);
    }

    /// Runs f on a thread of its own with a single-threaded apartment (Windows' shortcut and picture objects want one), off the desktop's.
    static Task<object> Sta(Func<object> f) {
        var t = new TaskCompletionSource<object>();
        var th = new Thread(() => { try { t.SetResult(f()); } catch (Exception x) { t.SetException(x); } }) { IsBackground = true, Name = "pins" };
        th.SetApartmentState(ApartmentState.STA); th.Start(); return t.Task;
    }
}

/// A window's app id (Windows' AppUserModelID): the one the window carries (Chrome, Edge, Electron apps such as Discord set it), else the
/// Store app its process is. null when it has none, as most older programs.
static class WinAumid {
    [DllImport("shell32")] static extern int SHGetPropertyStoreForWindow(IntPtr h, [In] ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out object store);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern int GetApplicationUserModelId(IntPtr process, ref uint length, StringBuilder id);
    public static string Of(IntPtr h, uint pid) {
        object o = null;
        try {
            var g = A.IID_IPropertyStore;
            if (SHGetPropertyStoreForWindow(h, ref g, out o) == 0 && o != null) { var k = A.AppId; using (var pv = new A.PROPVARIANT()) if (((A.IPropertyStore)o).GetValue(ref k, pv) == 0) { var s = pv.Text(); if (!string.IsNullOrEmpty(s)) return s; } }
        } catch { } finally { A.Free(o); }
        if (pid == 0) return null;
        var p = N.OpenProcess(0x1000 /* QUERY_LIMITED_INFORMATION */, false, pid); if (p == IntPtr.Zero) return null;
        try { uint n = 256; var s = new StringBuilder(256); return GetApplicationUserModelId(p, ref n, s) == 0 && s.Length > 0 ? s.ToString() : null; } catch { return null; } finally { N.CloseHandle(p); }
    }
}
