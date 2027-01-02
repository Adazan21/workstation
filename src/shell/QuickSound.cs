// Sound for quick settings: the speakers or headphones in use, their volume and mute, the microphone's mute, and switching
// which device plays sound. It talks to Windows' own audio system (Core Audio), the same one the volume mixer uses, and
// Windows tells it the moment anything changes (another app, the volume keys, a headset plugged in).
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;

class QuickSound {
    const int OUT = 0, IN = 1; /* Windows' words: eRender, eCapture */
    readonly QA.IMMDeviceEnumerator en; readonly DeviceWatch devices; readonly VolumeWatch outWatch, inWatch;
    QA.IAudioEndpointVolume outVol, inVol; string outId, inId;

    /// soon("sound") is called (from Windows' own threads) whenever something changed; soon("sound-devices") when the devices did.
    /// level(output?, muted, volume 0-100): a volume or mute change as Windows told it (from its own thread), nothing read again.
    public QuickSound(Action<string> soon, Action<bool, bool, int> level = null) {
        en = (QA.IMMDeviceEnumerator)new QA.MMDeviceEnumerator();
        devices = new DeviceWatch { On = () => soon("sound-devices") }; en.RegisterEndpointNotificationCallback(devices);
        outWatch = new VolumeWatch { On = () => soon("sound"), Level = level == null ? null : (Action<bool, int>)((m, v) => level(true, m, v)) };
        inWatch = new VolumeWatch { On = () => soon("sound"), Level = level == null ? null : (Action<bool, int>)((m, v) => level(false, m, v)) };
        Bind();
    }

    /// Listens to the default speakers and microphone (again, after the default changed).
    public void Bind() {
        Unbind();
        outId = DefaultId(OUT); outVol = Volume(outId); if (outVol != null) try { outVol.RegisterControlChangeNotify(outWatch); } catch { }
        inId = DefaultId(IN); inVol = Volume(inId); if (inVol != null) try { inVol.RegisterControlChangeNotify(inWatch); } catch { }
    }
    void Unbind() {
        if (outVol != null) try { outVol.UnregisterControlChangeNotify(outWatch); } catch { }
        if (inVol != null) try { inVol.UnregisterControlChangeNotify(inWatch); } catch { }
        outVol = inVol = null;
    }
    public void Stop() { Unbind(); try { en.UnregisterEndpointNotificationCallback(devices); } catch { } }

    /// Everything the sound part of the panel shows.
    public object State() {
        return new Dictionary<string, object> {
            { "output", Now(outId, outVol) }, { "input", Now(inId, inVol) },
            { "outputs", List(OUT) }, { "inputs", List(IN) },
        };
    }
    public bool Changed() { return DefaultId(OUT) != outId || DefaultId(IN) != inId; }

    object Now(string id, QA.IAudioEndpointVolume v) {
        if (id == null || v == null) return null;
        float level = 0; bool muted = false; try { v.GetMasterVolumeLevelScalar(out level); v.GetMute(out muted); } catch { return null; }
        return new Dictionary<string, object> { { "id", id }, { "name", NameOf(id) }, { "volume", (int)Math.Round(level * 100) }, { "muted", muted } };
    }
    public int? Level() { if (outVol == null) return null; float f; try { outVol.GetMasterVolumeLevelScalar(out f); return (int)Math.Round(f * 100); } catch { return null; } }
    public bool? Muted() { if (outVol == null) return null; bool m; try { outVol.GetMute(out m); return m; } catch { return null; } }

    List<object> List(int flow) {
        var all = new List<object>(); var def = flow == OUT ? outId : inId;
        try {
            QA.IMMDeviceCollection c; en.EnumAudioEndpoints(flow, 1 /* active only */, out c); uint n; c.GetCount(out n);
            for (uint i = 0; i < n; i++) { QA.IMMDevice d; c.Item(i, out d); string id; d.GetId(out id); all.Add(new Dictionary<string, object> { { "id", id }, { "name", NameOf(d) }, { "default", id == def } }); }
        } catch { }
        return all;
    }
    public bool IsOutput(string id) { return List(OUT).Cast<Dictionary<string, object>>().Any(d => (string)d["id"] == id); }
    public string OutId { get { return outId; } }
    public string InId { get { return inId; } }

    /// role: 0 normal sound (eConsole), 1 media, 2 calls.
    string DefaultId(int flow, int role = 0) { try { QA.IMMDevice d; en.GetDefaultAudioEndpoint(flow, role, out d); string id; d.GetId(out id); return id; } catch { return null; } }
    QA.IAudioEndpointVolume Volume(string id) {
        if (id == null) return null;
        try { QA.IMMDevice d; en.GetDevice(id, out d); var iid = typeof(QA.IAudioEndpointVolume).GUID; object o; d.Activate(ref iid, 23 /* CLSCTX_ALL */, IntPtr.Zero, out o); return (QA.IAudioEndpointVolume)o; } catch { return null; }
    }
    string NameOf(string id) { try { QA.IMMDevice d; en.GetDevice(id, out d); return NameOf(d); } catch { return ""; } }
    static string NameOf(QA.IMMDevice d) {
        try {
            QA.IPropertyStore ps; d.OpenPropertyStore(0 /* read */, out ps); var key = QA.FriendlyName; QA.PV v; ps.GetValue(ref key, out v);
            try { return v.vt == 31 /* text */ ? Marshal.PtrToStringUni(v.p) : ""; } finally { QA.PropVariantClear(ref v); }
        } catch { return ""; }
    }

    /// The changes. Each is only called outside test mode (the part answers "would" instead).
    static Guid ours = new Guid("9b6c4b5e-6f1a-4a43-9b9e-2b1c51c7a0d1"); /* marks changes we made, in Windows' own change messages */
    public void SetVolume(int pct) { if (outVol == null) throw new InvalidOperationException("There are no speakers or headphones to set."); outVol.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, pct)) / 100f, ref ours); }
    public void SetMute(bool m) { if (outVol == null) throw new InvalidOperationException("There are no speakers or headphones to mute."); outVol.SetMute(m, ref ours); }
    public void SetMic(bool m) { if (inVol == null) throw new InvalidOperationException("There is no microphone."); inVol.SetMute(m, ref ours); }
    public void SetMicVolume(int pct) { if (inVol == null) throw new InvalidOperationException("There is no microphone."); inVol.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, pct)) / 100f, ref ours); }
    /// Makes a device the one that plays sound, for everything (normal, media and calls), like Settings does. Windows has no
    /// documented way to do this; every sound tool uses the same hidden "policy config" interface, which has stayed the same
    /// from Windows 7 to Windows 11.
    /// Only the roles it doesn't have yet are switched: Windows can refuse to switch a device it already uses (a remote session's
    /// "Remote Audio" says "Element not found"). Answers false when it already was the default for all three (nothing to switch).
    public bool SetDefault(string id) {
        var roles = Enumerable.Range(0, 3).Where(role => DefaultId(OUT, role) != id).ToList();
        if (roles.Count == 0) return false;
        var p = (QA.IPolicyConfig)new QA.PolicyConfigClient();
        try {
            foreach (var role in roles) {
                var hr = p.SetDefaultEndpoint(id, role);
                if (hr != 0 && DefaultId(OUT, role) != id) throw new InvalidOperationException("Windows would not switch to that device for " + new[] { "normal sound", "media", "calls" }[role] + " (" + Marshal.GetExceptionForHR(hr).Message + ").");
            }
        } finally { Marshal.ReleaseComObject(p); }
        return true;
    }

    /// Windows calls these from its own threads.
    class DeviceWatch : QA.IMMNotificationClient {
        public Action On;
        public void OnDeviceStateChanged(string id, int state) { On(); }
        public void OnDeviceAdded(string id) { On(); }
        public void OnDeviceRemoved(string id) { On(); }
        public void OnDefaultDeviceChanged(int flow, int role, string id) { On(); }
        public void OnPropertyValueChanged(string id, QA.PKEY key) { if (key.fmtid == QA.FriendlyName.fmtid && key.pid == QA.FriendlyName.pid) On(); } /* only a renamed device matters */
    }
    /// A volume or mute change: Windows hands the new level and mute along with it (AUDIO_VOLUME_NOTIFICATION_DATA: the change's
    /// context, a GUID, then bMuted and fMasterVolume), so nothing has to be read back. Without them (never seen), the whole section is read.
    class VolumeWatch : QA.IAudioEndpointVolumeCallback {
        public Action On; public Action<bool, int> Level;
        public int OnNotify(IntPtr data) {
            if (data == IntPtr.Zero || Level == null) { On(); return 0; }
            try { var muted = Marshal.ReadInt32(data, 16) != 0; var f = BitConverter.ToSingle(BitConverter.GetBytes(Marshal.ReadInt32(data, 20)), 0); Level(muted, (int)Math.Round(Math.Max(0, Math.Min(1, f)) * 100)); }
            catch { On(); }
            return 0;
        }
    }
}

/// Windows' audio interfaces, written out by hand (in the order Windows lists their functions, which is what matters).
static class QA {
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] public class MMDeviceEnumerator { }
    [ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] public class PolicyConfigClient { }
    [StructLayout(LayoutKind.Sequential)] public struct PKEY { public Guid fmtid; public int pid; }
    [StructLayout(LayoutKind.Sequential)] public struct PV { public ushort vt, r1, r2, r3; public IntPtr p, p2; }
    public static readonly PKEY FriendlyName = new PKEY { fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 };
    [DllImport("ole32")] public static extern int PropVariantClear(ref PV v);

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IMMDeviceEnumerator {
        void EnumAudioEndpoints(int flow, int stateMask, out IMMDeviceCollection devices);
        void GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
        void GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
        void RegisterEndpointNotificationCallback(IMMNotificationClient client);
        void UnregisterEndpointNotificationCallback(IMMNotificationClient client);
    }
    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IMMDeviceCollection {
        void GetCount(out uint n); void Item(uint i, out IMMDevice device);
    }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IMMDevice {
        void Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
        void OpenPropertyStore(int access, out IPropertyStore store);
        void GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        void GetState(out int state);
    }
    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IPropertyStore {
        void GetCount(out uint n); void GetAt(uint i, out PKEY key); void GetValue(ref PKEY key, out PV v);
    }
    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IAudioEndpointVolume {
        void RegisterControlChangeNotify(IAudioEndpointVolumeCallback cb);
        void UnregisterControlChangeNotify(IAudioEndpointVolumeCallback cb);
        void GetChannelCount(out uint n);
        void SetMasterVolumeLevel(float db, ref Guid ctx);
        void SetMasterVolumeLevelScalar(float level, ref Guid ctx);
        void GetMasterVolumeLevel(out float db);
        void GetMasterVolumeLevelScalar(out float level);
        void SetChannelVolumeLevel(uint ch, float db, ref Guid ctx);
        void SetChannelVolumeLevelScalar(uint ch, float level, ref Guid ctx);
        void GetChannelVolumeLevel(uint ch, out float db);
        void GetChannelVolumeLevelScalar(uint ch, out float level);
        void SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
        void GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }
    [ComImport, Guid("657804FA-D6AD-4496-8A60-352752AF4F89"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IAudioEndpointVolumeCallback {
        [PreserveSig] int OnNotify(IntPtr data);
    }
    [ComImport, Guid("7991EEC9-7E89-4D85-8390-6C703CEC60C0"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IMMNotificationClient {
        void OnDeviceStateChanged([MarshalAs(UnmanagedType.LPWStr)] string id, int state);
        void OnDeviceAdded([MarshalAs(UnmanagedType.LPWStr)] string id);
        void OnDeviceRemoved([MarshalAs(UnmanagedType.LPWStr)] string id);
        void OnDefaultDeviceChanged(int flow, int role, [MarshalAs(UnmanagedType.LPWStr)] string id);
        void OnPropertyValueChanged([MarshalAs(UnmanagedType.LPWStr)] string id, PKEY key);
    }
    /// The hidden one (Windows 7 to 11). Only SetDefaultEndpoint is used; the rest are listed to keep it in the right place.
    [ComImport, Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IPolicyConfig {
        [PreserveSig] int GetMixFormat(IntPtr a, IntPtr b);
        [PreserveSig] int GetDeviceFormat(IntPtr a, int b, IntPtr c);
        [PreserveSig] int ResetDeviceFormat(IntPtr a);
        [PreserveSig] int SetDeviceFormat(IntPtr a, IntPtr b, IntPtr c);
        [PreserveSig] int GetProcessingPeriod(IntPtr a, int b, IntPtr c, IntPtr d);
        [PreserveSig] int SetProcessingPeriod(IntPtr a, IntPtr b);
        [PreserveSig] int GetShareMode(IntPtr a, IntPtr b);
        [PreserveSig] int SetShareMode(IntPtr a, IntPtr b);
        [PreserveSig] int GetPropertyValue(IntPtr a, int b, IntPtr c, IntPtr d);
        [PreserveSig] int SetPropertyValue(IntPtr a, int b, IntPtr c, IntPtr d);
        [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
        [PreserveSig] int SetEndpointVisibility(IntPtr a, int b);
    }
}
