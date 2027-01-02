// Clicking a notification, or one of its buttons: the app is started the way Windows' own pop-up would start it, with what the
// notification says to send back (its launch text, or the button's arguments) and what you typed in its box.
//   protocol      the address is opened (Launcher.Open), as Windows does: a link, or an app's own address (spotify:...)
//   an activator  desktop apps that take notification clicks themselves (Chrome, Teams, Discord, apps made with the Windows App SDK)
//                 name a COM class for it: on their Start menu shortcut (System.AppUserModel.ToastActivatorCLSID), in the registry
//                 (Software\Classes\AppUserModelId\<app>\CustomActivator), or in a Store package's manifest (ToastActivatorCLSID).
//                 That class is started in the app's own process (never inside the shell: CLSCTX_LOCAL_SERVER only) and handed the
//                 click with INotificationActivationCallback::Activate, exactly as Explorer's pop-up does.
//   a Store app   with no activator: started with its launch text as its arguments (IApplicationActivationManager). Windows itself
//                 would hand it a "toast" start instead, which only Explorer can make; apps that read their launch text the same
//                 way (most do) open at the right place, others just open.
//   anything else the app is started from its Start menu entry, without arguments (a desktop app's launch text isn't a command line).
// "background" buttons (Mark as read) go the same way: a desktop app's activator gets them as Windows would send them; a Store app
// with no activator is opened instead (its background task can only be started by Windows' own pop-up).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Xml;
using Microsoft.Win32;
using A = AppsNative;

static class NoteOpen {
    [ComImport, Guid("53E31837-6600-4A81-9395-75CFFE746F94"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface INotificationActivationCallback {
        [PreserveSig] int Activate([MarshalAs(UnmanagedType.LPWStr)] string aumid, [MarshalAs(UnmanagedType.LPWStr)] string args, [In, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 3)] INPUT[] data, uint count);
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct INPUT { [MarshalAs(UnmanagedType.LPWStr)] public string Key, Value; }
    [DllImport("ole32")] static extern int CoCreateInstance([In] ref Guid clsid, IntPtr outer, uint ctx, [In] ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    [DllImport("ole32")] static extern int CoAllowSetForegroundWindow([MarshalAs(UnmanagedType.IUnknown)] object o, IntPtr reserved);
    const uint CLSCTX_LOCAL_SERVER = 4;
    static readonly A.PROPERTYKEY ToastActivator = new A.PROPERTYKEY("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3", 26);

    /// What a click would do (test mode answers this and does nothing): the way, and what it sends.
    public class Plan { public string way, aumid, args, clsid, address; public Dictionary<string, string> inputs; }

    public static Plan Plan_(Note n, NoteButton b, Dictionary<string, string> inputs) {
        var how = (b != null ? b.how : n.how) ?? "foreground"; var args = (b != null ? b.args : n.launch) ?? "";
        var p = new Plan { aumid = n.aumid, args = args, inputs = inputs ?? new Dictionary<string, string>() };
        if (how == "protocol" && Address(args)) { p.way = "protocol"; p.address = args; return p; }
        var clsid = Activator(n.aumid); if (clsid != null) { p.way = "activator"; p.clsid = clsid; return p; }
        p.way = DbSource.Pfn(n.aumid) != null ? "store" : string.IsNullOrEmpty(n.aumid) ? "none" : "app";
        return p;
    }
    /// Only real addresses are opened (a scheme, then something): never a program path or a command.
    static bool Address(string s) { return !string.IsNullOrEmpty(s) && System.Text.RegularExpressions.Regex.IsMatch(s, @"^[a-zA-Z][a-zA-Z0-9+.\-]{1,30}:\S") && !System.Text.RegularExpressions.Regex.IsMatch(s, @"^[a-zA-Z]:[\\/]") && !s.StartsWith("file:", StringComparison.OrdinalIgnoreCase); }

    /// Does it. Answers {way, ok} (a Store or desktop app's start answers like apps.launch does).
    public static Task<object> Go(Plan p) {
        if (p.way == "protocol") return Launcher.Open(p.address, "notes").ContinueWith(t => (object)new { way = p.way, ok = true });
        if (p.way == "activator") {
            var done = new TaskCompletionSource<object>();
            var th = new Thread(() => {
                string why = null;
                try {
                    var clsid = new Guid(p.clsid); var iid = typeof(INotificationActivationCallback).GUID; object o;
                    var hr = CoCreateInstance(ref clsid, IntPtr.Zero, CLSCTX_LOCAL_SERVER, ref iid, out o);
                    if (hr != 0) why = "the app did not answer (0x" + hr.ToString("X8") + ")";
                    else try {
                        CoAllowSetForegroundWindow(o, IntPtr.Zero); N.AllowSetForegroundWindow(-1); /* its window may come to the front: we are the shell */
                        var data = p.inputs.Select(kv => new INPUT { Key = kv.Key, Value = kv.Value ?? "" }).ToArray();
                        hr = ((INotificationActivationCallback)o).Activate(p.aumid, p.args, data, (uint)data.Length);
                        if (hr != 0) why = "the app said 0x" + hr.ToString("X8");
                    } finally { A.Free(o); }
                } catch (Exception x) { why = x.Message; }
                if (why == null) { done.TrySetResult(new { way = p.way, ok = true }); return; }
                Core.Log("notes: the app's own click handler failed (" + why + "): starting it instead");
                Start(p).ContinueWith(t => { if (t.IsFaulted) done.TrySetException(t.Exception.InnerExceptions); else done.TrySetResult(t.Result); });
            }) { IsBackground = true, Name = "notes: activate" };
            th.SetApartmentState(ApartmentState.STA); th.Start();
            return done.Task;
        }
        return Start(p);
    }
    static Task<object> Start(Plan p) {
        if (string.IsNullOrEmpty(p.aumid)) throw new InvalidOperationException("Windows did not say which app sent it.");
        var own = Launcher.OwnFor(p.aumid); /* Windows' Settings sent it: ours opens (Activate.cs) */
        if (own != null) return Launcher.Own(new LaunchJob { app = p.aumid, from = "notes" }, own).ContinueWith(t => Apps.Answer(t.Result, p.aumid));
        if (DbSource.Pfn(p.aumid) != null) {
            var j = new LaunchJob { app = p.aumid, from = "notes", family = DbSource.Pfn(p.aumid) };
            var why = Launcher.CantShow(p.aumid); if (why != null) throw new InvalidOperationException(why);
            return Launcher.RunSome(j, Launcher.StoreStep(p.aumid, p.args), Launcher.AppsFolderStep(p.aumid, null)).ContinueWith(t => Apps.Answer(t.Result, p.aumid));
        }
        if (Apps.Current != null && Apps.Current.Find(p.aumid) != null) { var r = Apps.Current.Launch(p.aumid, null, null, "notes"); var t = r as Task<object>; return t ?? Task.FromResult(r); }
        return Launcher.Run(new LaunchJob { app = p.aumid, from = "notes" }, Launcher.ShellStep("shell", "shell:AppsFolder\\" + p.aumid, null)).ContinueWith(t => Apps.Answer(t.Result, p.aumid));
    }

    // ---- finding an app's notification click handler (read-only: the registry, its shortcut, its package's manifest)
    static readonly Dictionary<string, string> found = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    public static string Activator(string aumid) {
        if (string.IsNullOrEmpty(aumid)) return null;
        lock (found) { string c; if (found.TryGetValue(aumid, out c)) return c; }
        string clsid = Registered(aumid);
        if (clsid == null) {
            var t = new Thread(() => { try { clsid = FromShell(aumid); } catch { } }) { IsBackground = true }; t.SetApartmentState(ApartmentState.STA); t.Start(); t.Join(5000);
        }
        lock (found) found[aumid] = clsid; return clsid;
    }
    static string Registered(string aumid) {
        foreach (var root in new[] { Registry.CurrentUser, Registry.LocalMachine })
            try { using (var k = root.OpenSubKey(@"Software\Classes\AppUserModelId\" + aumid)) { var v = k == null ? null : k.GetValue("CustomActivator") as string; Guid g; if (v != null && Guid.TryParse(v, out g) && g != Guid.Empty) return g.ToString("B"); } } catch { }
        return null;
    }
    /// The app's entry in Start (shell:AppsFolder), then its shortcut, then (a Store app) its manifest.
    static string FromShell(string aumid) {
        var app = Apps.Current != null ? Apps.Current.Find(aumid) : null;
        foreach (var where in new[] { "shell:AppsFolder\\" + aumid, app != null ? app.link : null }) {
            if (string.IsNullOrEmpty(where)) continue;
            var it = A.Item(where) as A.IShellItem2; if (it == null) continue;
            try { var k = ToastActivator; Guid g; if (it.GetCLSID(ref k, out g) == 0 && g != Guid.Empty) return g.ToString("B"); } finally { A.Free(it); }
        }
        var pfn = DbSource.Pfn(aumid); var root = NoteToast.PackagePath(pfn); if (root == null) return null;
        try {
            var doc = new XmlDocument { XmlResolver = null }; using (var r = XmlReader.Create(Path.Combine(root, "AppxManifest.xml"), new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null })) doc.Load(r);
            var appId = aumid.Substring(aumid.IndexOf('!') + 1);
            foreach (XmlElement a in doc.GetElementsByTagName("Application")) {
                if (a.GetAttribute("Id") != appId) continue;
                foreach (XmlElement e in a.GetElementsByTagName("*")) { var v = e.LocalName == "ToastNotificationActivation" ? e.GetAttribute("ToastActivatorCLSID") : null; Guid g; if (!string.IsNullOrEmpty(v) && Guid.TryParse(v, out g)) return g.ToString("B"); }
            }
        } catch { }
        return null;
    }
}
