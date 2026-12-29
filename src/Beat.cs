// Beat: what Spotify is playing, as numbers the desktop's shape can dance to. While Spotify makes sound, it listens to the PC's output
// (Windows' loopback, the way music visualisers do), splits it into 24 bands from deep bass to treble about 60 times a second,
// and marks kick drums. Only those numbers leave it: nothing is recorded, saved or sent anywhere.
// stdout, one JSON line per frame while music plays: {"l":loudness,"k":kick 0-1,"f":[24 bands 0-1]}
// Beat.exe --list shows every app's audio session and its level; Beat.exe <app> follows another app instead of Spotify.
using System; using System.Diagnostics; using System.Globalization; using System.Linq; using System.Runtime.InteropServices; using System.Text; using System.Threading;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDeviceEnumerator { int NotImpl1(); [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDevice { [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioSessionManager2 { int NotImpl1(); int NotImpl2(); [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e); }
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioSessionEnumerator { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
[Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioSessionControl2 {
    int GetState(out int s); int GetDisplayName(out IntPtr p); int SetDisplayName(string s, ref Guid g); int GetIconPath(out IntPtr p); int SetIconPath(string s, ref Guid g); int GetGroupingParam(out Guid g); int SetGroupingParam(ref Guid a, ref Guid b); int Register(IntPtr p); int Unregister(IntPtr p);
    int GetSessionIdentifier(out IntPtr p); int GetSessionInstanceIdentifier(out IntPtr p); [PreserveSig] int GetProcessId(out uint pid); }
[Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioMeterInformation { [PreserveSig] int GetPeakValue(out float peak); }
[Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioClient {
    [PreserveSig] int Initialize(int shareMode, uint flags, long bufferDuration, long periodicity, IntPtr format, IntPtr session); [PreserveSig] int GetBufferSize(out uint n); [PreserveSig] int GetStreamLatency(out long l); [PreserveSig] int GetCurrentPadding(out uint n);
    [PreserveSig] int IsFormatSupported(int shareMode, IntPtr format, out IntPtr closest); [PreserveSig] int GetMixFormat(out IntPtr format); [PreserveSig] int GetDevicePeriod(out long def, out long min); [PreserveSig] int Start(); [PreserveSig] int Stop(); [PreserveSig] int Reset(); [PreserveSig] int SetEventHandle(IntPtr h);
    [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioCaptureClient { [PreserveSig] int GetBuffer(out IntPtr data, out uint frames, out uint flags, out ulong pos, out ulong qpc); [PreserveSig] int ReleaseBuffer(uint frames); [PreserveSig] int GetNextPacketSize(out uint frames); }

static class Beat {
    static string App = "Spotify";
    const int N = 2048, BANDS = 24;
    static IMMDevice Speakers() { var en = (IMMDeviceEnumerator)new MMDeviceEnumerator(); IMMDevice dev; return en.GetDefaultAudioEndpoint(0, 1, out dev) == 0 ? dev : null; }
    static IAudioSessionEnumerator Sessions() { var dev = Speakers(); if (dev == null) return null; var iid = typeof(IAudioSessionManager2).GUID; object o; if (dev.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) return null; IAudioSessionEnumerator l; return ((IAudioSessionManager2)o).GetSessionEnumerator(out l) == 0 ? l : null; }
    // the app's own level meter: only used to know whether it is playing right now
    static IAudioMeterInformation Find() {
        var ids = Process.GetProcessesByName(App).Select(p => (uint)p.Id).ToArray(); if (ids.Length == 0) return null;
        var list = Sessions(); if (list == null) return null; int n; list.GetCount(out n);
        for (int i = 0; i < n; i++) { object s; if (list.GetSession(i, out s) != 0) continue; uint pid; try { if (((IAudioSessionControl2)s).GetProcessId(out pid) == 0 && ids.Contains(pid)) return (IAudioMeterInformation)s; } catch { } }
        return null;
    }
    static void List() { var list = Sessions(); int n; list.GetCount(out n); for (int i = 0; i < n; i++) { object s; list.GetSession(i, out s); uint pid; ((IAudioSessionControl2)s).GetProcessId(out pid); float pk; ((IAudioMeterInformation)s).GetPeakValue(out pk); string name = "?"; try { name = Process.GetProcessById((int)pid).ProcessName; } catch { } Console.WriteLine(pid + " " + name + " level " + pk.ToString("0.000", CultureInfo.InvariantCulture)); } }

    // the PC's output, as the speakers get it
    static IAudioClient client; static IAudioCaptureClient cap; static int chans, rate;
    static bool Open() {
        var dev = Speakers(); if (dev == null) return false; var iid = typeof(IAudioClient).GUID; object o; if (dev.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) return false; client = (IAudioClient)o;
        IntPtr fmt; if (client.GetMixFormat(out fmt) != 0) return false; chans = Marshal.ReadInt16(fmt, 2); rate = Marshal.ReadInt32(fmt, 4); int bits = Marshal.ReadInt16(fmt, 14); if (bits != 32) return false; // shared mode is 32-bit float
        if (client.Initialize(0, 0x00020000, 1000000, 0, fmt, IntPtr.Zero) != 0) return false; Marshal.FreeCoTaskMem(fmt);
        var ci = typeof(IAudioCaptureClient).GUID; object c; if (client.GetService(ref ci, out c) != 0) return false; cap = (IAudioCaptureClient)c; return client.Start() == 0;
    }
    static readonly float[] ring = new float[N]; static int at;
    static void Pull() {
        uint size; while (cap.GetNextPacketSize(out size) == 0 && size > 0) {
            IntPtr data; uint frames, flags; ulong a, b; if (cap.GetBuffer(out data, out frames, out flags, out a, out b) != 0) return;
            var buf = new float[frames * chans]; if ((flags & 2) == 0) Marshal.Copy(data, buf, 0, buf.Length);
            for (int f = 0; f < frames; f++) { float m = 0; for (int ch = 0; ch < chans; ch++) m += buf[f * chans + ch]; ring[at] = m / chans; at = (at + 1) % N; }
            cap.ReleaseBuffer(frames);
        }
    }
    // a plain radix-2 FFT over the last 2048 samples, with a Hann window
    static readonly double[] re = new double[N], im = new double[N], win = Enumerable.Range(0, N).Select(i => .5 - .5 * Math.Cos(2 * Math.PI * i / (N - 1))).ToArray();
    static void Fft() {
        for (int i = 0; i < N; i++) { re[i] = ring[(at + i) % N] * win[i]; im[i] = 0; }
        for (int i = 1, j = 0; i < N; i++) { int bit = N >> 1; for (; (j & bit) != 0; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; } }
        for (int len = 2; len <= N; len <<= 1) { double ang = -2 * Math.PI / len, wr = Math.Cos(ang), wi = Math.Sin(ang); for (int i = 0; i < N; i += len) { double cr = 1, ci = 0; for (int j = 0; j < len / 2; j++) { int u = i + j, v = u + len / 2; double tr = re[v] * cr - im[v] * ci, ti = re[v] * ci + im[v] * cr; re[v] = re[u] - tr; im[v] = im[u] - ti; re[u] += tr; im[u] += ti; double nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } } }
    }
    [MTAThread] static void Main(string[] a) {
        if (a.Length > 0 && a[0] == "--list") { List(); return; } if (a.Length > 0) App = a[0];
        var watch = Stopwatch.StartNew(); IAudioMeterInformation meter = null; long looked = -99999, lastKick = 0; bool open = false;
        var band = new float[BANDS]; var top = Enumerable.Repeat(1e-6, BANDS).ToArray(); var prevLow = 0.0; var fluxAvg = 0.0; var edges = new int[BANDS + 1];
        while (true) {
            var now = watch.ElapsedMilliseconds;
            if (meter == null) { if (now - looked > 3000) { looked = now; try { meter = Find(); } catch { meter = null; } } if (meter == null) { Thread.Sleep(400); continue; } }
            float peak; try { if (meter.GetPeakValue(out peak) != 0) throw new Exception(); } catch { meter = null; continue; }
            if (peak < .002) { Thread.Sleep(60); continue; } // Spotify is quiet or paused: nothing to dance to
            if (!open) { try { open = Open(); } catch { open = false; } if (!open) { Thread.Sleep(2000); continue; } for (int i = 0; i <= BANDS; i++) edges[i] = Math.Max(1, (int)Math.Round(60 * Math.Pow(14000.0 / 60, i / (double)BANDS) * N / rate)); }
            try { Pull(); } catch { open = false; continue; }
            Fft();
            // 24 bands, evenly spread over the octaves from 60 Hz to 14 kHz; each is compared with its own recent loudest, so quiet and loud songs both fill the range
            double low = 0; for (int i = 0; i < BANDS; i++) { double s = 0; int lo = edges[i], hi = Math.Max(lo + 1, edges[i + 1]); for (int k = lo; k < hi && k < N / 2; k++) s += Math.Sqrt(re[k] * re[k] + im[k] * im[k]); s /= (hi - lo);
                top[i] = Math.Max(s, top[i] * .997); var v = (float)Math.Pow(Math.Min(1, s / (top[i] + 1e-6)), 1.6); band[i] = v > band[i] ? v : band[i] * .84f + v * .16f; if (i < 4) low += s; }
            // the kick: a sudden rise in the deep bands
            double flux = Math.Max(0, low - prevLow); prevLow = low; fluxAvg = fluxAvg * .96 + flux * .04; float kick = 0;
            if (flux > fluxAvg * 2.2 && flux > 1e-4 && now - lastKick > 200) { lastKick = now; kick = (float)Math.Min(1, flux / (fluxAvg * 6 + 1e-6)); }
            var sb = new StringBuilder("{\"l\":"); sb.Append(peak.ToString("0.000", CultureInfo.InvariantCulture)).Append(",\"k\":").Append(kick.ToString("0.00", CultureInfo.InvariantCulture)).Append(",\"f\":[");
            for (int i = 0; i < BANDS; i++) { if (i > 0) sb.Append(','); sb.Append(band[i].ToString("0.00", CultureInfo.InvariantCulture)); }
            Console.Out.WriteLine(sb.Append("]}").ToString()); Console.Out.Flush();
            if (now - looked > 5000) { looked = now; try { if (!Process.GetProcessesByName(App).Any()) meter = null; } catch { } }
            Thread.Sleep(15);
        }
    }
}
