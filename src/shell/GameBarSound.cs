// The Game Bar's sound: the speakers' own volume and every app playing sound on them, each with its own volume and mute, as Windows'
// volume mixer has them (the same Core Audio "sessions"). Read when the Game Bar opens and after each change; nothing is kept or watched
// while it is closed.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;

/// One app's sound: its process, its name, its volume (0..1) and whether it is muted.
class GbApp { public int pid; public string name = "", exe = ""; public float level = 1; public bool muted, game, active; }

static class GbSound {
    static Guid ctx = new Guid("6d0a3b5e-5b07-4b3c-9a3e-2f1d5a2b8c41"); /* marks our own changes */
    static QA.IMMDevice Speakers() { var en = (QA.IMMDeviceEnumerator)new QA.MMDeviceEnumerator(); QA.IMMDevice d; en.GetDefaultAudioEndpoint(0 /* playback */, 0, out d); return d; }
    static T Activate<T>(QA.IMMDevice d, Guid iid) { object o; d.Activate(ref iid, 23 /* CLSCTX_ALL */, IntPtr.Zero, out o); return (T)o; }

    /// The speakers' volume (0..1) and mute, or level -1 when there are none.
    public static void Master(out float level, out bool muted) {
        level = -1; muted = false;
        try { var v = Activate<QA.IAudioEndpointVolume>(Speakers(), typeof(QA.IAudioEndpointVolume).GUID); v.GetMasterVolumeLevelScalar(out level); v.GetMute(out muted); } catch { level = -1; }
    }
    public static void SetMaster(float? level, bool? mute) {
        var v = Activate<QA.IAudioEndpointVolume>(Speakers(), typeof(QA.IAudioEndpointVolume).GUID);
        if (level.HasValue) v.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(1, level.Value)), ref ctx); if (mute.HasValue) v.SetMute(mute.Value, ref ctx);
    }

    /// Every app with sound on the speakers (one row per app, however many streams it has), the game's first, then the ones playing now.
    public static List<GbApp> Apps(int gamePid) {
        var by = new Dictionary<int, GbApp>();
        foreach (var s in Sessions()) {
            try {
                uint pid; s.c2.GetProcessId(out pid); if (s.c2.IsSystemSoundsSession() == 0) pid = 0; int st; s.c.GetState(out st); if (st == 2 /* expired */) continue;
                float lv; bool mu; s.v.GetMasterVolume(out lv); s.v.GetMute(out mu);
                GbApp a; if (!by.TryGetValue((int)pid, out a)) { a = new GbApp { pid = (int)pid, level = lv, muted = mu }; Name(a); by[(int)pid] = a; }
                a.active |= st == 1; a.muted &= mu; a.level = Math.Max(a.level, lv);
            } catch { }
            finally { s.Free(); }
        }
        foreach (var a in by.Values) a.game = gamePid != 0 && (a.pid == gamePid || Parent(a.pid) == gamePid);
        return by.Values.OrderByDescending(a => a.game).ThenByDescending(a => a.active).ThenBy(a => a.pid == 0).ThenBy(a => a.name, StringComparer.OrdinalIgnoreCase).ToList();
    }
    /// One app's volume or mute, on every stream it has.
    public static bool Set(int pid, float? level, bool? mute) {
        bool any = false;
        foreach (var s in Sessions()) {
            try { uint p; s.c2.GetProcessId(out p); if (s.c2.IsSystemSoundsSession() == 0) p = 0; if ((int)p != pid) continue; if (level.HasValue) s.v.SetMasterVolume(Math.Max(0, Math.Min(1, level.Value)), ref ctx); if (mute.HasValue) s.v.SetMute(mute.Value, ref ctx); any = true; }
            catch { } finally { s.Free(); }
        }
        return any;
    }

    class S { public IAudioSessionControl c; public IAudioSessionControl2 c2; public ISimpleAudioVolume v; public void Free() { foreach (var o in new object[] { v, c2, c }) if (o != null) try { Marshal.ReleaseComObject(o); } catch { } } }
    static List<S> Sessions() {
        var l = new List<S>();
        try {
            var m = Activate<IAudioSessionManager2>(Speakers(), typeof(IAudioSessionManager2).GUID); IAudioSessionEnumerator e; m.GetSessionEnumerator(out e); int n; e.GetCount(out n);
            for (int i = 0; i < n; i++) { IAudioSessionControl c; e.GetSession(i, out c); l.Add(new S { c = c, c2 = (IAudioSessionControl2)c, v = (ISimpleAudioVolume)c }); }
            Marshal.ReleaseComObject(e); Marshal.ReleaseComObject(m);
        } catch { }
        return l;
    }
    static void Name(GbApp a) {
        if (a.pid == 0) { a.name = "System sounds"; return; }
        try { a.exe = N.ExeOf((uint)a.pid); string n = null; if (a.exe != "") try { n = FileVersionInfo.GetVersionInfo(a.exe).FileDescription; } catch { } a.name = string.IsNullOrWhiteSpace(n) ? (a.exe != "" ? System.IO.Path.GetFileNameWithoutExtension(a.exe) : "App " + a.pid) : n.Trim(); }
        catch { a.name = "App " + a.pid; }
    }
    /// A game's sound often comes from a helper process it started: the parent's id, or 0.
    static int Parent(int pid) {
        try { var h = CreateToolhelp32Snapshot(2, 0); if (h == (IntPtr)(-1)) return 0; try { var e = new PE { size = (uint)Marshal.SizeOf(typeof(PE)) }; if (Process32First(h, ref e)) do { if (e.pid == pid) return (int)e.parent; } while (Process32Next(h, ref e)); } finally { N.CloseHandle(h); } } catch { }
        return 0;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PE { public uint size, usage, pid; public IntPtr heap; public uint module, threads, parent; public int pri; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string exe; }
    [DllImport("kernel32")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool Process32First(IntPtr h, ref PE e);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool Process32Next(IntPtr h, ref PE e);

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioSessionManager2 {
        void GetAudioSessionControl(IntPtr group, int flags, out IntPtr c); void GetSimpleAudioVolume(IntPtr group, int flags, out IntPtr v);
        void GetSessionEnumerator(out IAudioSessionEnumerator e);
    }
    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioSessionEnumerator { void GetCount(out int n); void GetSession(int i, out IAudioSessionControl c); }
    [ComImport, Guid("F4B1A599-7266-4319-A8C1-E70ACB11E8CD"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioSessionControl {
        void GetState(out int state); void GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string n); void SetDisplayName(string n, ref Guid c); void GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string p);
        void SetIconPath(string p, ref Guid c); void GetGroupingParam(out Guid g); void SetGroupingParam(ref Guid g, ref Guid c); void RegisterAudioSessionNotification(IntPtr n); void UnregisterAudioSessionNotification(IntPtr n);
    }
    [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioSessionControl2 {
        void GetState(out int state); void GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string n); void SetDisplayName(string n, ref Guid c); void GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string p);
        void SetIconPath(string p, ref Guid c); void GetGroupingParam(out Guid g); void SetGroupingParam(ref Guid g, ref Guid c); void RegisterAudioSessionNotification(IntPtr n); void UnregisterAudioSessionNotification(IntPtr n);
        void GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id); void GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        void GetProcessId(out uint pid); [PreserveSig] int IsSystemSoundsSession(); void SetDuckingPreference(bool optOut);
    }
    [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISimpleAudioVolume {
        void SetMasterVolume(float level, ref Guid c); void GetMasterVolume(out float level); void SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid c); void GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }
}
