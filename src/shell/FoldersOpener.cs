// Folders open in Workstation: makes WorkstationShell.exe the program Windows runs to open a folder or a drive, for this
// account only, the way other file managers (Files, XYplorer) do it. Windows looks under HKCU\Software\Classes before the
// PC-wide settings, so we only add our own lines there:
//
//   Folder\shell\open\command      (Default) = "...\WorkstationShell.exe" --open "%1"     DelegateExecute = ""
//   Folder\shell\explore\command   (Default) = the same                                  DelegateExecute = ""
//   CLSID\{52205fd8-5dfb-447d-801a-d0b52f2e83e1}\shell\opennewwindow\command   ("File Explorer" itself) = ... --open
//
// The empty DelegateExecute hides Windows' own "open in Explorer" handler, which would win otherwise. Folders and drives
// both use Folder's verbs (Directory and Drive add none of their own). Nothing else is touched: file-open dialogs browse by
// themselves, Control Panel and zip files keep their own verbs, and shell: links reach us through Folder like any folder.
//
// Before writing, exactly what was there is saved in data\shell\folders-undo.json (written first, so even a crash can be
// undone). Handing back puts each value back as it was, deletes the ones that weren't there, and removes keys we made only
// if they are empty again. Values someone else changed in between are left alone.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using Microsoft.Win32;

class FolderOpener {
    public const string REAL = @"Software\Classes", TEST = @"Software\WorkstationShellTest\Classes";
    const string WIN_E = @"CLSID\{52205fd8-5dfb-447d-801a-d0b52f2e83e1}\shell\opennewwindow\command";
    static readonly string[] keys = { @"Folder\shell\open\command", @"Folder\shell\explore\command", WIN_E };
    static readonly string[] names = { "", "DelegateExecute" };

    /// Where the lines go: your account's real settings, or in test mode a test key nothing in Windows reads.
    public readonly string Root; readonly bool test;
    public FolderOpener(bool test) { this.test = test; Root = test ? TEST : REAL; }
    public string UndoFile { get { return Path.Combine(Core.Dir, test ? "folders-undo-test" + Core.TestId + ".json" : "folders-undo.json"); } }

    public class Value { public string kind; public object data; }
    public class Entry { public string key; public Dictionary<string, Value> before = new Dictionary<string, Value>(); }
    public class Undo { public string root, made; public List<Entry> entries = new List<Entry>(); public List<string> created = new List<string>(); }

    public static string Command(string key) { return "\"" + Core.Exe + "\" --open" + (key == WIN_E ? "" : " \"%1\""); }
    static bool Ours(object v) { var s = v as string; return s != null && s.IndexOf("WorkstationShell.exe", StringComparison.OrdinalIgnoreCase) >= 0 && s.IndexOf("--open", StringComparison.OrdinalIgnoreCase) >= 0; }

    /// Whether our lines are in place right now.
    public bool On { get { using (var k = Registry.CurrentUser.OpenSubKey(Root + "\\" + keys[0])) return k != null && Ours(k.GetValue("")); } }

    public void Apply() {
        var old = ReadUndo();
        /* A saved record from a run that never handed back (a crash, the PC switched off) is still the true "before" while our
           lines are in place; if they aren't, the record is out of date and a fresh one is taken. */
        if (old == null || old.root != Root || !On) old = Snapshot();
        WriteUndo(old);
        try {
            foreach (var key in keys) using (var k = Registry.CurrentUser.CreateSubKey(Root + "\\" + key)) { k.SetValue("", Command(key), RegistryValueKind.String); k.SetValue("DelegateExecute", "", RegistryValueKind.String); }
        } catch (Exception x) { Core.Log("folders: could not register, undoing: " + x.Message); Restore(); throw; }
        Changed(); Core.Log("folders: Workstation opens folders" + (test ? " (test key)" : ""));
    }

    /// Exactly what is there now, for every value we are about to write, and which keys don't exist yet.
    Undo Snapshot() {
        var u = new Undo { root = Root, made = DateTime.Now.ToString("s") };
        foreach (var key in keys) {
            var e = new Entry { key = key };
            using (var k = Registry.CurrentUser.OpenSubKey(Root + "\\" + key)) if (k != null) foreach (var n in names) { var v = Read(k, n); if (v != null) e.before[n] = v; }
            u.entries.Add(e);
            var parts = key.Split('\\'); for (int i = 1; i <= parts.Length; i++) { var sub = string.Join("\\", parts.Take(i)); if (!u.created.Contains(sub) && !Exists(Root + "\\" + sub)) u.created.Add(sub); }
        }
        return u;
    }

    /// Puts everything back as the record says, then forgets the record. Safe to call when nothing was applied.
    public bool Restore() {
        var u = ReadUndo(); if (u == null || u.root != Root) return false;
        foreach (var e in u.entries) using (var k = Registry.CurrentUser.OpenSubKey(Root + "\\" + e.key, true)) {
            if (k == null || !Ours(k.GetValue(""))) continue; /* gone, or someone else's now: leave it */
            foreach (var n in names) {
                Value v; if (e.before.TryGetValue(n, out v)) Write(k, n, v);
                else k.DeleteValue(n, false);
            }
        }
        foreach (var sub in u.created.OrderByDescending(s => s.Count(c => c == '\\'))) {
            try { using (var k = Registry.CurrentUser.OpenSubKey(Root + "\\" + sub)) { if (k == null || k.ValueCount > 0 || k.SubKeyCount > 0) continue; } Registry.CurrentUser.DeleteSubKey(Root + "\\" + sub, false); }
            catch (Exception x) { Core.Log("folders: could not remove " + sub + ": " + x.Message); }
        }
        try { File.Delete(UndoFile); } catch { }
        Changed(); Core.Log("folders: handed back to Explorer" + (test ? " (test key)" : "")); return true;
    }

    /// For hand-backs that happen without the part running (the safety net, --remove): the real settings only.
    public static void HandBack() { if (Core.Test) return; try { new FolderOpener(false).Restore(); } catch (Exception x) { Core.Log("folders: hand-back failed: " + x.Message); } }

    static bool Exists(string path) { using (var k = Registry.CurrentUser.OpenSubKey(path)) return k != null; }
    static Value Read(RegistryKey k, string n) {
        if (!k.GetValueNames().Contains(n, StringComparer.OrdinalIgnoreCase)) return null;
        var kind = k.GetValueKind(n); var d = k.GetValue(n, null, RegistryValueOptions.DoNotExpandEnvironmentNames);
        if (d is byte[]) d = Convert.ToBase64String((byte[])d);
        return new Value { kind = kind.ToString(), data = d };
    }
    static void Write(RegistryKey k, string n, Value v) {
        var kind = (RegistryValueKind)Enum.Parse(typeof(RegistryValueKind), v.kind); object d = v.data;
        switch (kind) {
            case RegistryValueKind.Binary: case RegistryValueKind.None: d = Convert.FromBase64String((string)d ?? ""); break;
            case RegistryValueKind.DWord: d = Convert.ToInt32(d); break;
            case RegistryValueKind.QWord: d = Convert.ToInt64(d); break;
            case RegistryValueKind.MultiString: d = ((System.Collections.IEnumerable)d).Cast<object>().Select(o => Convert.ToString(o)).ToArray(); break;
            default: d = Convert.ToString(d); break;
        }
        k.SetValue(n, d, kind);
    }

    Undo ReadUndo() { try { return File.Exists(UndoFile) ? Core.Json.Deserialize<Undo>(File.ReadAllText(UndoFile)) : null; } catch { return null; } }
    void WriteUndo(Undo u) {
        Directory.CreateDirectory(Core.Dir); var tmp = UndoFile + ".new";
        File.WriteAllText(tmp, Core.Json.Serialize(u)); if (File.Exists(UndoFile)) File.Delete(UndoFile); File.Move(tmp, UndoFile);
    }

    /// Tells running programs that file associations changed, so the next folder they open asks again. Not for the test key.
    void Changed() { if (!test) try { SHChangeNotify(0x08000000 /* SHCNE_ASSOCCHANGED */, 0, IntPtr.Zero, IntPtr.Zero); } catch { } }
    [DllImport("shell32")] static extern void SHChangeNotify(int ev, uint flags, IntPtr a, IntPtr b);
}
