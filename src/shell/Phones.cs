// Phones and cameras plugged in by USB (MTP and PTP: Windows Portable Devices). They are not drives, so Windows never sends the drive
// message (Devices.cs) for them: this part asks Windows for device messages of their own kind (the WPD device interface) on the core's
// hidden window, the way Explorer's AutoPlay did, and names each one through Windows' Portable Devices manager (PortableDeviceApi).
// Without Explorer, then: a phone plugged in shows up at once in Files under This PC, a card asks what should happen with it (Import
// photos, Open in Files), and it goes when it is unplugged.
//   phones                    the phones and cameras plugged in now: [{id, name, maker, kind: phone | camera | device, path}]
//   phones.import {path, name, items?, to?}   copies the photos and videos on a phone (or a folder on it, or only items) into
//                             Pictures\From <name>\<the day each was taken>, never over anything, leaving out what an earlier import
//                             already brought in; answers {job} and tells how it goes as phones.import events (PhonesImport below)
//   phones.stop {job}         phones.status: {watching (Windows took the device watch), manager (Windows' device manager is there), ...}
//   phones.pretend {ev: added | removed, device, name}   checks only (test mode): Windows' own message, built as Windows builds it and
//                             sent to the test core's own window, so everything after the message is the real path
// Events: phone.added {id, name, maker, kind, path, ms}    ms: from Windows' message to this event
//         phone.ready {id, path, storages: [names], locked, found}   a moment later: what is on it (none: the phone is locked, or
//                                                          it is set to charge only, so Windows sees no storage yet); path: This PC's
//                                                          own name for it, if that turned out to be written another way
//         phone.removed {id, name, path}
// USB sticks and memory cards get a portable-device interface too (Windows' "WPD file system volume"): those are drives, told by
// Devices.cs, so they are left out here.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

class Phones : IShellPart {
    public string Name { get { return "phones"; } }
    public static readonly Guid WPD = new Guid("6AC27878-A6FA-4155-BA85-F98F491D4F33");
    const uint WM_DEVICECHANGE = 0x219; const int DBT_DEVICEARRIVAL = 0x8000, DBT_DEVICEREMOVECOMPLETE = 0x8004, DBT_DEVTYP_DEVICEINTERFACE = 5;
    ShellContext ctx; FXThread t; IntPtr note = IntPtr.Zero; PhonesImport imports;
    readonly Dictionary<string, Phone> known = new Dictionary<string, Phone>(StringComparer.OrdinalIgnoreCase); readonly object gate = new object();
    readonly Dictionary<string, string> pretendNames = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

    public class Phone { public string id, name, maker, kind, path; public DateTime at; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Filter { public int size, type, reserved; public Guid guid; public short name; }
    [DllImport("user32", SetLastError = true)] static extern IntPtr RegisterDeviceNotification(IntPtr h, ref Filter f, uint flags);
    [DllImport("user32")] static extern bool UnregisterDeviceNotification(IntPtr h);
    [DllImport("user32")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);

    public void Start(ShellContext c) {
        ctx = c; t = new FXThread("phones"); imports = new PhonesImport(c.Test, c.Say, id => { lock (gate) return known.ContainsKey(id); });
        var f = new Filter { size = Marshal.SizeOf(typeof(Filter)), type = DBT_DEVTYP_DEVICEINTERFACE, guid = WPD };
        note = RegisterDeviceNotification(c.Hook.Handle, ref f, 0 /* DEVICE_NOTIFY_WINDOW_HANDLE */);
        if (note == IntPtr.Zero) Core.Log("phones: Windows did not take the device watch (" + Marshal.GetLastWin32Error() + "): phones will only show when Files is opened");
        c.HookMessage.Add(Message);
        t.Post(() => { /* what is plugged in already: known, not announced */
            try { foreach (var p in Manager.List()) if (!IsVolume(p.id)) lock (gate) known[p.id] = Fill(p); } catch (Exception x) { Core.Log("phones: the list could not be read: " + x.Message); }
        });
    }
    public void Stop() { if (note != IntPtr.Zero) { UnregisterDeviceNotification(note); note = IntPtr.Zero; } imports.StopAll(); }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "phones": answer = t.Async(() => { lock (gate) return (object)known.Values.OrderBy(p => p.at).Select(Shape).ToList(); }, 9000); return true;
            case "phones.import": answer = imports.Start(q); return true;
            case "phones.stop": answer = imports.Stop((int)Q.L(q, "job")); return true;
            case "phones.status": answer = t.Async(() => new { watching = note != IntPtr.Zero, manager = Manager.Here(), windowsSees = ManagerCount(), volumes = VolumeCount() }, 9000); return true; /* windowsSees: every portable device Windows' manager lists, USB sticks' faces too */
            case "phones.pretend": {
                if (!ctx.Test) throw new InvalidOperationException("Pretend phones are for checks only (test mode).");
                var id = Q.S(q, "device"); if (id == "") throw new ArgumentException("say device (its id: the request's own id is \"id\")"); var added = Q.S(q, "ev") != "removed";
                if (Q.S(q, "name") != "") lock (gate) pretendNames[id] = Q.S(q, "name");
                Send(added ? DBT_DEVICEARRIVAL : DBT_DEVICEREMOVECOMPLETE, id, Q.S(q, "guid") == "" ? WPD : new Guid(Q.S(q, "guid")));
                answer = new { sent = true, id }; return true;
            }
        }
        return false;
    }

    /// Windows' message, exactly as Windows lays it out (DEV_BROADCAST_DEVICEINTERFACE_W), to the core's own window. Checks only.
    void Send(int ev, string id, Guid g) {
        var bytes = Encoding.Unicode.GetBytes(id + "\0"); int size = 28 + bytes.Length; var p = Marshal.AllocHGlobal(size);
        try {
            Marshal.WriteInt32(p, 0, size); Marshal.WriteInt32(p, 4, DBT_DEVTYP_DEVICEINTERFACE); Marshal.WriteInt32(p, 8, 0);
            Marshal.Copy(g.ToByteArray(), 0, p + 12, 16); Marshal.Copy(bytes, 0, p + 28, bytes.Length);
            SendMessage(ctx.Hook.Handle, WM_DEVICECHANGE, (IntPtr)ev, p);
        } finally { Marshal.FreeHGlobal(p); }
    }

    IntPtr? Message(uint m, IntPtr w, IntPtr l) {
        if (m != WM_DEVICECHANGE || l == IntPtr.Zero) return null;
        var ev = (int)w.ToInt64(); if (ev != DBT_DEVICEARRIVAL && ev != DBT_DEVICEREMOVECOMPLETE) return null;
        if (Marshal.ReadInt32(l, 4) != DBT_DEVTYP_DEVICEINTERFACE) return null; /* drives are Devices.cs's */
        var g = new byte[16]; Marshal.Copy(l + 12, g, 0, 16); if (new Guid(g) != WPD) return null;
        var id = Marshal.PtrToStringUni(l + 28); if (string.IsNullOrEmpty(id) || IsVolume(id)) return null;
        if (!Proper(id)) { if (odd++ < 20) Core.Log("phones: a device message with no proper device id (\"" + (id.Length > 40 ? id.Substring(0, 40) : id) + "\") left alone"); return null; } /* what Windows carries over from another program is only the message's fixed part: its name cut to one letter */
        var clock = System.Diagnostics.Stopwatch.StartNew();
        if (ev == DBT_DEVICEARRIVAL) t.Post(() => Arrived(id, clock)); else Removed(id);
        return null; /* others may hear it too */
    }

    int odd;
    /// A device's own name for its interface, as Windows writes it ("\\?\usb#vid_18d1&pid_4ee1#serial#{6ac27878-...}"): anything else is
    /// not a phone (and a name that short would match every item under This PC when it is looked for there).
    public static bool Proper(string id) { return id != null && id.Length >= 12 && id.StartsWith(@"\\?\") && id.IndexOf('#') > 0; }
    /// Windows' Portable Devices manager names it, on a thread of its own and for at most LOOKUP ms: a driver that never answers names
    /// nothing, and the phone is announced with a name from its id instead (the phones thread, and every request on it, never waits longer).
    const int LOOKUP = 3000;
    static Phone Lookup(string id, out bool late) {
        Phone got = null; Exception err = null; var done = new ManualResetEventSlim();
        var th = new Thread(() => { try { Manager.Refresh(); got = Manager.One(id); } catch (Exception x) { err = x; } finally { done.Set(); } }) { IsBackground = true, Name = "phone name" };
        th.SetApartmentState(ApartmentState.STA); th.Start();
        late = !done.Wait(LOOKUP); if (late) return null; if (err != null) throw err; return got;
    }
    /// A USB stick or memory card's own portable-device face (SWD\WPDBUSENUM\..USBSTOR..): a drive, not a phone.
    public static bool IsVolume(string id) { var s = id.ToUpperInvariant(); return s.Contains("WPDBUSENUM") || s.Contains("USBSTOR") || s.Contains("SCSI#DISK") || s.Contains("STORAGE#VOLUME"); }

    void Arrived(string id, System.Diagnostics.Stopwatch clock) {
        Phone p; string pretend; lock (gate) pretendNames.TryGetValue(id, out pretend);
        try {
            if (pretend != null) p = new Phone { id = id, name = pretend, maker = "" };
            else { bool late; p = Lookup(id, out late) ?? new Phone { id = id }; if (late) Core.Log("phones: Windows' Portable Devices manager did not name " + id + " within " + LOOKUP + " ms: named from its id"); }
            Fill(p);
        } catch (Exception x) { Core.Log("phones: " + id + " could not be named: " + x.Message); p = Fill(new Phone { id = id }); }
        lock (gate) { if (known.ContainsKey(id)) { p.at = known[id].at; } known[id] = p; }
        var ms = Math.Round(clock.Elapsed.TotalMilliseconds, 1);
        Core.Log("phones: plugged in: " + p.name + " (" + p.kind + ") in " + ms + " ms");
        ctx.Say("phone.added", new { id = p.id, name = p.name, maker = p.maker, kind = p.kind, path = p.path, ms });
        ctx.Say("files.changed", new { path = "this-pc" });
        if (pretend != null) return;
        /* then what is on it: a phone that is locked, or set to charge only, shows no storage until it is unlocked and set to File transfer */
        var look = new Thread(() => {
            try {
                var it = FX.Item(p.path);
                if (it == null) { /* This PC names it some other way: its own item for this device, by the id in its name (Windows may take a moment to list it) */
                    for (int i = 0; i < 10 && it == null; i++) {
                        var pc = FX.Item("shell:" + FilesList.PC);
                        if (pc != null && Proper(p.id)) foreach (var c in FX.Children(pc, 200)) { var parse = FX.Name(c, FX.SIGDN_DESKTOPABSOLUTEPARSING); if (parse != null && parse.IndexOf(p.id, StringComparison.OrdinalIgnoreCase) >= 0) { it = c; lock (gate) p.path = parse; break; } }
                        if (it == null) Thread.Sleep(300);
                    }
                }
                var names = it == null ? new List<string>() : FX.Children(it, 20).Select(c => FX.Name(c, FX.SIGDN_NORMALDISPLAY) ?? "").Where(n => n != "").ToList();
                ctx.Say("phone.ready", new { id = p.id, path = p.path, storages = names, locked = names.Count == 0, found = it != null });
            } catch (Exception x) { Core.Log("phones: " + p.name + " could not be looked into: " + x.Message); }
        }) { IsBackground = true, Name = "phone look" };
        look.SetApartmentState(ApartmentState.STA); look.Start();
    }

    void Removed(string id) {
        Phone p; lock (gate) { if (!known.TryGetValue(id, out p)) p = Fill(new Phone { id = id }); known.Remove(id); pretendNames.Remove(id); }
        Core.Log("phones: unplugged: " + p.name);
        ctx.Say("phone.removed", new { id = p.id, name = p.name, path = p.path });
        ctx.Say("files.changed", new { path = "this-pc" });
    }

    /// Its kind, a name to show and the path Files opens it by (This PC's own item for it: "::{20D04FE0-...}\\\?\usb#vid_...").
    Phone Fill(Phone p) {
        if (p.at == default(DateTime)) p.at = DateTime.UtcNow;
        if (string.IsNullOrEmpty(p.name)) p.name = Plain(p.id);
        p.kind = FilesList.DeviceKind(p.id, (p.name ?? "") + " " + (p.maker ?? ""));
        if (p.path == null) p.path = FilesList.PC + "\\" + p.id;
        return p;
    }
    /// A name from the device's own id when Windows has none yet ("usb#vid_18d1&pid_4ee1": Google's vendor number).
    static string Plain(string id) {
        var m = System.Text.RegularExpressions.Regex.Match(id, "vid_([0-9a-f]{4})", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        string maker; if (m.Success && MAKERS.TryGetValue(m.Groups[1].Value.ToLowerInvariant(), out maker)) return maker + (CAMERAS.Contains(maker) ? " camera" : " phone");
        return "Phone or camera";
    }
    static readonly Dictionary<string, string> MAKERS = new Dictionary<string, string> {
        { "18d1", "Google" }, { "04e8", "Samsung" }, { "05ac", "Apple" }, { "2717", "Xiaomi" }, { "12d1", "Huawei" }, { "22b8", "Motorola" }, { "2a70", "OnePlus" },
        { "0fce", "Sony" }, { "1004", "LG" }, { "0bb4", "HTC" }, { "22d9", "OPPO" }, { "2d95", "vivo" }, { "04a9", "Canon" }, { "04b0", "Nikon" }, { "054c", "Sony" },
        { "04cb", "Fujifilm" }, { "07b4", "Olympus" }, { "2672", "GoPro" }, { "04da", "Panasonic" }, { "0e8d", "MediaTek" }, { "1bbb", "Alcatel" }, { "2916", "Nothing" },
    };

    static readonly HashSet<string> CAMERAS = new HashSet<string> { "Canon", "Nikon", "Fujifilm", "Olympus", "GoPro", "Panasonic" };

    static object Shape(Phone p) { return new { id = p.id, name = p.name, maker = p.maker, kind = p.kind, path = p.path }; }

    /// Windows' Portable Devices manager (PortableDeviceApi): the devices plugged in, with their names and makers.
    static class Manager {
        [ComImport, Guid("a1567595-4c2f-4574-a6fa-ecef917b9a40"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IPortableDeviceManager {
            [PreserveSig] int GetDevices(IntPtr ids, ref uint count);
            [PreserveSig] int RefreshDeviceList();
            [PreserveSig] int GetDeviceFriendlyName([MarshalAs(UnmanagedType.LPWStr)] string id, [Out] StringBuilder name, ref uint count);
            [PreserveSig] int GetDeviceDescription([MarshalAs(UnmanagedType.LPWStr)] string id, [Out] StringBuilder text, ref uint count);
            [PreserveSig] int GetDeviceManufacturer([MarshalAs(UnmanagedType.LPWStr)] string id, [Out] StringBuilder text, ref uint count);
        }
        static IPortableDeviceManager Make() { return (IPortableDeviceManager)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("0af10cec-2ecd-4b92-9581-34f6ae0637f3"))); }
        public static void Refresh() { var m = Make(); try { m.RefreshDeviceList(); } finally { Marshal.ReleaseComObject(m); } }
        public static List<Phone> List() {
            var l = new List<Phone>(); var m = Make();
            try {
                uint n = 0; if (m.GetDevices(IntPtr.Zero, ref n) < 0 || n == 0) return l;
                var buf = Marshal.AllocHGlobal((int)n * IntPtr.Size);
                try {
                    if (m.GetDevices(buf, ref n) < 0) return l;
                    for (int i = 0; i < n; i++) { var s = Marshal.ReadIntPtr(buf, i * IntPtr.Size); var id = FX.Str(s); if (id != null) l.Add(Named(m, id)); }
                } finally { Marshal.FreeHGlobal(buf); }
            } finally { Marshal.ReleaseComObject(m); }
            return l;
        }
        public static Phone One(string id) { var m = Make(); try { return Named(m, id); } finally { Marshal.ReleaseComObject(m); } }
        static Phone Named(IPortableDeviceManager m, string id) {
            Func<Func<string, StringBuilder, uint, int>, string> read = f => { var sb = new StringBuilder(512); return f(id, sb, 512) >= 0 && sb.Length > 0 ? sb.ToString().Trim() : null; };
            var name = read((i, sb, n) => m.GetDeviceFriendlyName(i, sb, ref n)); var maker = read((i, sb, n) => m.GetDeviceManufacturer(i, sb, ref n)); var desc = read((i, sb, n) => m.GetDeviceDescription(i, sb, ref n));
            return new Phone { id = id, name = name ?? desc, maker = maker ?? "" };
        }
        /// Whether Windows' manager is there at all (it is on every Windows since Vista; a trimmed copy might leave it out).
        public static bool Here() { try { var m = Make(); Marshal.ReleaseComObject(m); return true; } catch { return false; } }
    }
    static int ManagerCount() { try { return Manager.List().Count; } catch { return -1; } }
    static int VolumeCount() { try { return Manager.List().Count(p => IsVolume(p.id)); } catch { return -1; } }
}

/// Import photos and videos from a phone or camera: every picture and video on it (or in the folder or items asked for) is read through
/// Windows' own items for it (the same ones Files shows) and copied, stream by stream, into Pictures\From <name>\<day taken>. The day is
/// the one the photo was taken (Windows' "Date taken"; a video's "Media created"), else the day in its name (PXL_20261225_..., IMG_...),
/// else when it was last changed. Nothing is written over: each file is written beside its place as "name.part" and only then given its
/// name, a second file with a taken name gets " (2)", and a file already there with the same size was brought in before and is left
/// out, so importing again copies only what is new. Android's own app folders (Android\data and Android\obb) and thumbnail caches are
/// skipped. The phone itself is never changed.
///   phones.import {job, state: finding, found}  ->  copying {done, total, bytes, all, pct, item}  ->  done {copied, skipped, failed,
///   total, bytes, to, days: [{day, n}], ms, gone?}  or  failed {why, copied, to}
class PhonesImport {
    static readonly System.Text.RegularExpressions.Regex MEDIA = new System.Text.RegularExpressions.Regex(@"\.(jpe?g|png|heic|heif|gif|webp|dng|raw|cr2|cr3|nef|arw|orf|rw2|raf|tiff?|bmp|mp4|mov|m4v|3gp|avi|mkv|webm|mts|m2ts|wmv)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    static readonly System.Text.RegularExpressions.Regex SKIPDIR = new System.Text.RegularExpressions.Regex(@"^(\..*|\$.*|System Volume Information|LOST\.DIR|cache|\.?thumbnails|\.trashed.*)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    static readonly System.Text.RegularExpressions.Regex INNAME = new System.Text.RegularExpressions.Regex(@"(?<![0-9])(20[0-9]{2})-?(0[1-9]|1[0-2])-?(0[1-9]|[12][0-9]|3[01])(?:[_\- T]?([01][0-9]|2[0-3])[\-.]?([0-5][0-9])[\-.]?([0-5][0-9]))?(?![0-9])");
    static readonly FXKey Taken = new FXKey("14B81DA1-0135-4D31-96D9-6CBFC9671A99", 36867), Encoded = new FXKey("2E4B640D-5019-46D8-8881-55414CC5CAA0", 100),
        Created = new FXKey("B725F130-47EF-101A-A5F1-02608C9EEBAC", 15), FileName = new FXKey("41CF5AE0-F75A-4806-BD87-59C7D9248EB9", 100), ItemType = new FXKey("28636AA6-953D-11D2-B5D6-00C04FD918D0", 11);
    static readonly Guid BHID_Stream = new Guid("1CEBB3AB-7C10-499A-A417-92CA16C4CB83"), IID_IStream = new Guid("0000000C-0000-0000-C000-000000000046");
    const int MOST = 60000, DEEP = 12, CHUNK = 1 << 20;
    readonly bool test; readonly Action<string, object> say; readonly Func<string, bool> plugged; int next; readonly object gate = new object();
    readonly Dictionary<int, Job> running = new Dictionary<int, Job>();
    class Job { public int id; public volatile bool stop; public DateTime said = DateTime.MinValue; public System.Diagnostics.Stopwatch open = new System.Diagnostics.Stopwatch(), read = new System.Diagnostics.Stopwatch(), write = new System.Diagnostics.Stopwatch(); }
    class One { public IShellItem it; public string name, day; public long size, at, modified; public bool sure; /* the day came from the photo or its name, not a file time */ }

    public PhonesImport(bool test, Action<string, object> say, Func<string, bool> plugged) { this.test = test; this.say = say; this.plugged = plugged; }

    static List<string> Strings(object o) { var l = new List<string>(); var e = o as System.Collections.IEnumerable; if (e != null && !(o is string)) foreach (var x in e) if (x != null && Convert.ToString(x) != "") l.Add(Convert.ToString(x)); return l; }
    static string Safe(string s) { var c = System.Text.RegularExpressions.Regex.Replace(s ?? "", "[<>:\"/\\\\|?*\\x00-\\x1f]", " "); c = System.Text.RegularExpressions.Regex.Replace(c, "\\s+", " ").Trim().TrimEnd('.'); return c.Length > 60 ? c.Substring(0, 60).Trim() : c; }

    public object Start(Dictionary<string, object> q) {
        var path = Q.S(q, "path"); var items = Strings(q.ContainsKey("items") ? q["items"] : null); var name = Safe(Q.S(q, "name")); var to = Q.S(q, "to");
        if (path == "" && items.Count == 0) throw new ArgumentException("say path (the phone, or a folder on it) or items");
        if (test) { if (to == "" || !FilesOps.InTemp(Path.Combine(to, "x"))) throw new UnauthorizedAccessException("Test mode only imports into the temp folder: say to."); }
        else if (to == "") { var pics = FX.Known("33E28130-4E1E-4676-835A-98395C3BC3BB"); if (pics == null) throw new InvalidOperationException("Files could not find your Pictures folder."); to = Path.Combine(pics, "From " + (name == "" ? "a phone" : name)); }
        var j = new Job(); lock (gate) { j.id = ++next; running[j.id] = j; }
        var th = new Thread(() => Run(j, path, items, to)) { IsBackground = true, Name = "phone import " + j.id }; /* normal priority, as Windows' own copy: over USB it mostly waits on the phone anyway */
        th.SetApartmentState(ApartmentState.STA); th.Start();
        return new { job = j.id, to };
    }
    public object Stop(int id) { Job j; lock (gate) running.TryGetValue(id, out j); if (j != null) j.stop = true; return new { stopping = j != null }; }
    public void StopAll() { lock (gate) foreach (var j in running.Values) j.stop = true; }

    void Tell(Job j, object o, bool always = false) {
        if (!always && (DateTime.UtcNow - j.said).TotalMilliseconds < 100) return; j.said = DateTime.UtcNow; say("phones.import", o);
    }

    void Run(Job j, string path, List<string> items, string to) {
        var clock = System.Diagnostics.Stopwatch.StartNew(); int copied = 0, skipped = 0, failed = 0; long bytes = 0; var days = new Dictionary<string, int>(); string device = DeviceOf(path != "" ? path : items[0]);
        Func<bool> gone = () => device != null && !plugged(device) && !test;
        try {
            say("phones.import", new { job = j.id, state = "finding", found = 0 });
            var found = new List<One>();
            if (items.Count > 0) { foreach (var p in items) { var it = FX.Item(p); if (it == null) continue; if (IsFolder(it)) Walk(j, it, 0, false, found); else Add(it, found, true); } }
            else { var root = FX.Item(path); if (root == null) throw new FileNotFoundException("That phone is not there any more. Is it still plugged in?"); Walk(j, root, 0, false, found); }
            if (j.stop) throw new OperationCanceledException();
            found = found.OrderBy(f => f.at).ToList(); long all = found.Sum(f => f.size);
            Tell(j, new { job = j.id, state = "copying", done = 0, total = found.Count, bytes = 0L, all, pct = 0 }, true);
            if (found.Count == 0) { Finish(j, clock, 0, 0, 0, found.Count, 0, null, days, false); return; }
            /* room enough on the PC for all of it? (what is there already is counted as if it were new: a little room to spare) */
            try { Directory.CreateDirectory(to); ulong free, tot, tf; if (FX.GetDiskFreeSpaceEx(Path.GetPathRoot(Path.GetFullPath(to)), out free, out tot, out tf) && (long)free < all + (64L << 20) && Need(found, to) > (long)free) throw new IOException("Your PC does not have room for them: " + Size(Need(found, to)) + " is needed and " + Size((long)free) + " is free."); }
            catch (UnauthorizedAccessException) { throw new UnauthorizedAccessException("Windows does not let Files make " + to + "."); }
            int done = 0; var buf = new byte[CHUNK];
            foreach (var f in found) {
                if (j.stop) throw new OperationCanceledException();
                /* a JPEG whose day only came from a file time is looked into first (its own "date taken", in the first bytes): a phone's
                   items often leave it out, and a file time is only when it was copied onto the phone */
                bool look = !f.sure && JPEG.IsMatch(f.name);
                if (!look && Spot(Path.Combine(to, f.day), f.name, f.size) == null) skipped++;
                else {
                    try { if (Copy(j, f, to, look, buf, ref bytes, all, done, found.Count)) { copied++; int n; days.TryGetValue(f.day, out n); days[f.day] = n + 1; } else skipped++; }
                    catch (OperationCanceledException) { throw; }
                    catch (Exception x) { if (gone()) throw new IOException("unplugged"); failed++; Core.Log("phones: " + f.name + " could not be copied: " + x.Message); if (x is IOException && (uint)Marshal.GetHRForException(x) == 0x80070070) throw new IOException("Your PC ran out of space."); }
                }
                done++; Tell(j, new { job = j.id, state = "copying", done, total = found.Count, bytes, all, pct = all > 0 ? (int)(bytes * 100 / all) : done * 100 / found.Count, item = f.name }, done == found.Count);
            }
            Finish(j, clock, copied, skipped, failed, found.Count, bytes, to, days, false);
        } catch (OperationCanceledException) { Finish(j, clock, copied, skipped, failed, -1, bytes, copied > 0 ? to : null, days, true); }
        catch (Exception x) {
            var why = x.Message == "unplugged" || gone() ? "The phone was unplugged." : x is COMException ? FX.Why(((COMException)x).ErrorCode) : x.Message;
            if (copied > 0) why += " " + copied + (copied == 1 ? " was" : " were") + " copied first.";
            say("phones.import", new { job = j.id, state = "failed", why, copied, to = copied > 0 ? to : null, ms = clock.ElapsedMilliseconds });
            Core.Log("phones: import " + j.id + " failed: " + why);
        } finally { lock (gate) running.Remove(j.id); }
    }
    void Finish(Job j, System.Diagnostics.Stopwatch clock, int copied, int skipped, int failed, int total, long bytes, string to, Dictionary<string, int> days, bool stopped) {
        var ms = clock.ElapsedMilliseconds;
        say("phones.import", new { job = j.id, state = "done", stopped, copied, skipped, failed, total, bytes, to, days = days.OrderBy(d => d.Key).Select(d => new { day = d.Key, n = d.Value }).ToList(), ms, mbps = ms > 0 ? Math.Round(bytes / 1048576.0 / (ms / 1000.0), 1) : 0, spent = new { open = j.open.ElapsedMilliseconds, read = j.read.ElapsedMilliseconds, write = j.write.ElapsedMilliseconds } });
        Core.Log("phones: import " + j.id + (stopped ? " stopped" : " done") + ": " + copied + " copied, " + skipped + " there already, " + failed + " failed, " + Size(bytes) + " in " + ms + " ms");
    }

    /// The device a phone path names (the \\?\usb#... part), to tell "unplugged" from any other problem.
    static string DeviceOf(string p) { var i = p.IndexOf("\\\\?\\", StringComparison.Ordinal); if (i < 0) return null; var rest = p.Substring(i); var e = rest.IndexOf('\\', 4); return e < 0 ? rest : rest.Substring(0, e); }
    static bool IsFolder(IShellItem it) { var a = FX.Attrs(it, FX.SFGAO_FOLDER | FX.SFGAO_STREAM); return (a & FX.SFGAO_FOLDER) != 0 && (a & FX.SFGAO_STREAM) == 0; }

    void Walk(Job j, IShellItem folder, int depth, bool inAndroid, List<One> found) {
        if (j.stop || found.Count >= MOST) return;
        foreach (var c in FX.Children(folder, 100000)) {
            if (j.stop || found.Count >= MOST) return;
            if (IsFolder(c)) {
                var n = FX.Name(c, FX.SIGDN_NORMALDISPLAY) ?? "";
                if (depth >= DEEP || SKIPDIR.IsMatch(n) || (FX.Attrs(c, FX.SFGAO_HIDDEN) & FX.SFGAO_HIDDEN) != 0) continue;
                if (inAndroid && (n.Equals("data", StringComparison.OrdinalIgnoreCase) || n.Equals("obb", StringComparison.OrdinalIgnoreCase))) continue; /* apps' own files; Android\media (chat apps' photos) is kept */
                Walk(j, c, depth + 1, n.Equals("Android", StringComparison.OrdinalIgnoreCase), found);
            } else if (Add(c, found, false)) Tell(j, new { job = j.id, state = "finding", found = found.Count });
        }
    }

    /// One picture or video, with its name (extension and all), size and the day it was taken.
    static bool Add(IShellItem it, List<One> found, bool any) {
        var name = FX.Text(it, FileName) ?? FX.Name(it, FX.SIGDN_PARENTRELATIVEEDITING) ?? FX.Name(it, FX.SIGDN_NORMALDISPLAY) ?? "";
        if (Path.GetExtension(name) == "") { var ext = FX.Text(it, ItemType); if (ext != null && ext.StartsWith(".")) name += ext; }
        if (name == "" || (!any && !MEDIA.IsMatch(name))) return false;
        var modified = FX.Time(it, FX.Modified); var sure = FX.Time(it, Taken) ?? FX.Time(it, Encoded) ?? FromName(name); var at = sure ?? modified ?? FX.Time(it, Created) ?? Ms(DateTime.UtcNow);
        found.Add(new One { it = it, name = Safe(name) == "" ? "photo" + Path.GetExtension(name) : Safe(name), size = (long)(FX.U64(it, FX.Size) ?? 0), at = at, day = Day(at), modified = modified ?? at, sure = sure != null });
        return true;
    }
    static string Day(long at) { return new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddMilliseconds(at).ToLocalTime().ToString("yyyy-MM-dd"); }
    static long Ms(DateTime utc) { return (long)(utc - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds; }
    /// The moment in a phone's own file name: PXL_20261225_101500123.jpg, IMG_20261225_101500.jpg, VID-20261225-WA0003.mp4,
    /// Screenshot_2026-12-25-10-15-00.png. A date only counts as noon that day (so the day holds in every time zone).
    public static long? FromName(string name) {
        var m = INNAME.Match(name); if (!m.Success) return null;
        try {
            int y = int.Parse(m.Groups[1].Value), mo = int.Parse(m.Groups[2].Value), d = int.Parse(m.Groups[3].Value); if (d > DateTime.DaysInMonth(y, mo) || y > DateTime.Now.Year + 1) return null;
            var t = m.Groups[4].Success ? new DateTime(y, mo, d, int.Parse(m.Groups[4].Value), int.Parse(m.Groups[5].Value), int.Parse(m.Groups[6].Value), DateTimeKind.Local) : new DateTime(y, mo, d, 12, 0, 0, DateTimeKind.Local);
            return Ms(t.ToUniversalTime());
        } catch { return null; }
    }
    /// Where a file goes in its day's folder: its own name, or "name (2)" if another file has it. Null when the very same file (same
    /// name, or a numbered copy of it, of the same size) is there: brought in by an earlier import.
    static string Spot(string dir, string name, long size) {
        var ext = Path.GetExtension(name); var stem = Path.GetFileNameWithoutExtension(name);
        for (int n = 1; n < 1000; n++) {
            var p = Path.Combine(dir, n == 1 ? name : stem + " (" + n + ")" + ext);
            if (!File.Exists(p)) return p; /* a .part left by an import that was cut short is written over */
            try { if (new FileInfo(p).Length == size) return null; } catch { }
        }
        return null;
    }
    static long Need(List<One> found, string to) { long n = 0; foreach (var f in found) if (Spot(Path.Combine(to, f.day), f.name, f.size) != null) n += f.size; return n; }
    static string Size(long b) { return b >= 1L << 30 ? (b / (double)(1L << 30)).ToString("0.0") + " GB" : b >= 1L << 20 ? (b / (double)(1L << 20)).ToString("0") + " MB" : Math.Max(1, b / 1024) + " KB"; }

    /// Reads it off the phone as a stream and writes it beside its place as .part, then gives it its name, with the times it had.
    /// look: read the photo's own date from its first bytes before choosing its day. False when it turned out to be there already.
    bool Copy(Job j, One f, string to, bool look, byte[] buf, ref long bytes, long all, int done, int total) {
        IntPtr p; var bh = BHID_Stream; var id = IID_IStream; j.open.Start(); var hr = f.it.BindToHandler(IntPtr.Zero, ref bh, ref id, out p); j.open.Stop();
        if (hr != 0 || p == IntPtr.Zero) throw new COMException(FX.Why(hr), hr);
        var s = (System.Runtime.InteropServices.ComTypes.IStream)Marshal.GetObjectForIUnknown(p); Marshal.Release(p);
        var got = Marshal.AllocHGlobal(4); string part = null;
        try {
            j.read.Start(); s.Read(buf, buf.Length, got); var n = Marshal.ReadInt32(got); j.read.Stop();
            if (look) { var t = Exif.Taken(buf, n); if (t != null) { f.at = t.Value; f.day = Day(t.Value); f.sure = true; } }
            var dir = Path.Combine(to, f.day); var dest = Spot(dir, f.name, f.size); if (dest == null) return false;
            Directory.CreateDirectory(dir); part = dest + ".part";
            using (var o = new FileStream(part, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16)) {
                while (n > 0) {
                    j.write.Start(); o.Write(buf, 0, n); j.write.Stop(); bytes += n;
                    Tell(j, new { job = j.id, state = "copying", done, total, bytes, all, pct = all > 0 ? (int)(bytes * 100 / all) : done * 100 / Math.Max(1, total), item = f.name });
                    if (j.stop) throw new OperationCanceledException();
                    j.read.Start(); s.Read(buf, buf.Length, got); n = Marshal.ReadInt32(got); j.read.Stop();
                }
            }
            File.Move(part, dest); part = null;
            try { var epoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc); File.SetLastWriteTimeUtc(dest, epoch.AddMilliseconds(f.modified)); File.SetCreationTimeUtc(dest, epoch.AddMilliseconds(f.at)); } catch { }
            return true;
        } catch { if (part != null) try { File.Delete(part); } catch { } throw; }
        finally { Marshal.FreeHGlobal(got); Marshal.ReleaseComObject(s); }
    }
    static readonly System.Text.RegularExpressions.Regex JPEG = new System.Text.RegularExpressions.Regex(@"\.(jpe?g)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
}

/// The moment a JPEG was taken, from its own EXIF block in its first bytes: DateTimeOriginal (or, failing that, DateTime), written by the
/// camera in its own local time. Null when it has none.
static class Exif {
    public static long? Taken(byte[] b, int n) {
        try {
            if (n < 4 || b[0] != 0xFF || b[1] != 0xD8) return null;
            int i = 2;
            while (i + 4 <= n && b[i] == 0xFF) {
                int marker = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
                if (marker == 0xE1 && i + 10 < n && b[i + 4] == 'E' && b[i + 5] == 'x' && b[i + 6] == 'i' && b[i + 7] == 'f') return Tiff(b, i + 10, Math.Min(n, i + 2 + len));
                if (marker == 0xDA) return null; /* the picture itself starts: no EXIF before it */
                i += 2 + len;
            }
        } catch { }
        return null;
    }
    static long? Tiff(byte[] b, int t, int end) {
        bool le = b[t] == 'I'; Func<int, int> u16 = o => le ? b[t + o] | (b[t + o + 1] << 8) : (b[t + o] << 8) | b[t + o + 1];
        Func<int, int> u32 = o => le ? b[t + o] | (b[t + o + 1] << 8) | (b[t + o + 2] << 16) | (b[t + o + 3] << 24) : (b[t + o] << 24) | (b[t + o + 1] << 16) | (b[t + o + 2] << 8) | b[t + o + 3];
        int ifd0 = u32(4); string when = null; int sub = -1;
        Func<int, int, string> find = (ifd, tag) => {
            if (ifd <= 0 || t + ifd + 2 > end) return null; int count = u16(ifd);
            for (int k = 0; k < count && t + ifd + 2 + k * 12 + 12 <= end; k++) {
                int e = ifd + 2 + k * 12; if (u16(e) != tag) continue;
                if (tag == 0x8769) return u32(e + 8).ToString();
                int len = u32(e + 4), at = len <= 4 ? e + 8 : u32(e + 8); if (len < 19 || t + at + 19 > end) return null;
                return System.Text.Encoding.ASCII.GetString(b, t + at, 19);
            }
            return null;
        };
        var p = find(ifd0, 0x8769); if (p != null) sub = int.Parse(p);
        when = find(sub, 0x9003) ?? find(ifd0, 0x0132);
        if (when == null) return null;
        DateTime d; if (!DateTime.TryParseExact(when, "yyyy:MM:dd HH:mm:ss", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeLocal, out d)) return null;
        return (long)(d.ToUniversalTime() - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
    }
}
