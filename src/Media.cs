// Media: what Spotify is playing and its buttons, read from Windows' own media controls (the panel the volume keys show),
// plus Spotify's own volume in the Windows mixer. Nothing is sent anywhere; it only talks to the desktop that started it.
// stdout, one JSON line when something changes (and every few seconds while playing, to keep the time right):
//   {"on":true,"title","artist","album","playing","pos","dur","vol","mute","shuffle","repeat","other","art"?}   or {"on":false}
//   "other" is the id of another app playing media right now (a video, a film), or null.
//   "art" (the cover, as a data: address) comes only when it changes.
// stdin, one word a line: toggle | play | pause | next | prev | seek <seconds> | vol <0-1> | mute | shuffle | repeat
// Media.exe --once prints what is playing now and quits.
using System; using System.Diagnostics; using System.Globalization; using System.Linq; using System.Runtime.InteropServices; using System.Text; using System.Threading;
using Windows.Foundation; using Windows.Media; using Windows.Media.Control; using Windows.Storage.Streams;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDeviceEnumerator { int NotImpl1(); [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDevice { [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioSessionManager2 { int NotImpl1(); int NotImpl2(); [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e); }
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioSessionEnumerator { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
[Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioSessionControl2 {
    int GetState(out int s); int GetDisplayName(out IntPtr p); int SetDisplayName(string s, ref Guid g); int GetIconPath(out IntPtr p); int SetIconPath(string s, ref Guid g); int GetGroupingParam(out Guid g); int SetGroupingParam(ref Guid a, ref Guid b); int Register(IntPtr p); int Unregister(IntPtr p);
    int GetSessionIdentifier(out IntPtr p); int GetSessionInstanceIdentifier(out IntPtr p); [PreserveSig] int GetProcessId(out uint pid); }
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISimpleAudioVolume {
    [PreserveSig] int SetMasterVolume(float level, ref Guid ctx); [PreserveSig] int GetMasterVolume(out float level); [PreserveSig] int SetMute(bool mute, ref Guid ctx); [PreserveSig] int GetMute(out bool mute); }

static class Media {
    static GlobalSystemMediaTransportControlsSessionManager mgr;
    static readonly object gate = new object();
    static T Wait<T>(IAsyncOperation<T> op) { return op.AsTask().Wait(4000) ? op.GetResults() : default(T); }
    static GlobalSystemMediaTransportControlsSession Spot() {
        foreach (var s in mgr.GetSessions()) if ((s.SourceAppUserModelId ?? "").IndexOf("spotify", StringComparison.OrdinalIgnoreCase) >= 0) return s;
        return null;
    }

    // Spotify's volume in the Windows mixer (it can have a few audio sessions: all move together)
    static ISimpleAudioVolume[] vols = new ISimpleAudioVolume[0]; static DateTime volsAt;
    static ISimpleAudioVolume[] Vols() {
        if ((DateTime.Now - volsAt).TotalSeconds < 5 && vols.Length > 0) return vols; volsAt = DateTime.Now;
        try {
            var ids = Process.GetProcessesByName("Spotify").Select(p => (uint)p.Id).ToArray(); if (ids.Length == 0) return vols = new ISimpleAudioVolume[0];
            var en = (IMMDeviceEnumerator)new MMDeviceEnumerator(); IMMDevice dev; if (en.GetDefaultAudioEndpoint(0, 1, out dev) != 0) return vols;
            var iid = typeof(IAudioSessionManager2).GUID; object o; if (dev.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) return vols;
            IAudioSessionEnumerator list; if (((IAudioSessionManager2)o).GetSessionEnumerator(out list) != 0) return vols; int n; list.GetCount(out n);
            var found = new System.Collections.Generic.List<ISimpleAudioVolume>();
            for (int i = 0; i < n; i++) { object s; if (list.GetSession(i, out s) != 0) continue; uint pid; try { if (((IAudioSessionControl2)s).GetProcessId(out pid) == 0 && ids.Contains(pid)) found.Add((ISimpleAudioVolume)s); } catch { } }
            return vols = found.ToArray();
        } catch { return vols; }
    }

    static string Esc(string s) {
        if (s == null) return "null"; var b = new StringBuilder("\"");
        foreach (var c in s) { if (c == '"' || c == '\\') b.Append('\\').Append(c); else if (c < ' ') b.Append("\\u").Append(((int)c).ToString("x4")); else b.Append(c); }
        return b.Append('"').ToString();
    }
    static string Num(double d) { return Math.Round(d, 2).ToString(CultureInfo.InvariantCulture); }

    static string Art(IRandomAccessStreamReference r) {
        if (r == null) return null;
        try {
            using (var s = Wait(r.OpenReadAsync())) {
                if (s == null) return null; var n = (uint)s.Size; if (n == 0 || n > 3000000) return null;
                using (var rd = new DataReader(s.GetInputStreamAt(0))) { Wait(rd.LoadAsync(n)); var b = new byte[n]; rd.ReadBytes(b); return "data:" + (string.IsNullOrEmpty(s.ContentType) ? "image/jpeg" : s.ContentType) + ";base64," + Convert.ToBase64String(b); }
            }
        } catch { return null; }
    }

    // another app playing right now (its id), so the desktop can pause the music for a video and resume after
    static string Other(GlobalSystemMediaTransportControlsSession spot) {
        try { foreach (var o in mgr.GetSessions()) { if (spot != null && o.SourceAppUserModelId == spot.SourceAppUserModelId) continue; if ((o.SourceAppUserModelId ?? "").IndexOf("spotify", StringComparison.OrdinalIgnoreCase) >= 0) continue; var st = o.GetPlaybackInfo().PlaybackStatus; if (st == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing) return o.SourceAppUserModelId ?? "another app"; } } catch { }
        return null;
    }
    static string lastKey = "", lastArt = "", track = ""; static DateTime trackAt, sentAt; static bool wasOn = true;
    static void Look(bool force) {
        GlobalSystemMediaTransportControlsSession s = null; try { s = Spot(); } catch { }
        if (s == null) { if (wasOn || force) { Console.WriteLine("{\"on\":false}"); wasOn = false; lastKey = ""; lastArt = ""; track = ""; } return; }
        GlobalSystemMediaTransportControlsSessionMediaProperties p = null; try { p = Wait(s.TryGetMediaPropertiesAsync()); } catch { }
        var pi = s.GetPlaybackInfo(); var tl = s.GetTimelineProperties();
        bool playing = pi.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
        string title = p != null ? p.Title : "", artist = p != null ? p.Artist : "", album = p != null ? p.AlbumTitle : "";
        double dur = (tl.EndTime - tl.StartTime).TotalSeconds, pos = tl.Position.TotalSeconds;
        if (playing && tl.LastUpdatedTime.Year > 2000) pos += Math.Max(0, (DateTimeOffset.Now - tl.LastUpdatedTime).TotalSeconds);
        if (dur > 0) pos = Math.Min(pos, dur);
        float vol = -1; bool mute = false; var v = Vols(); if (v.Length > 0) { try { v[0].GetMasterVolume(out vol); v[0].GetMute(out mute); } catch { volsAt = DateTime.MinValue; } }
        bool shuffle = pi.IsShuffleActive ?? false; var rep = pi.AutoRepeatMode ?? MediaPlaybackAutoRepeatMode.None;
        string repeat = rep == MediaPlaybackAutoRepeatMode.Track ? "track" : rep == MediaPlaybackAutoRepeatMode.List ? "list" : "off";
        string key = title + "\u0001" + artist + "\u0001" + album;
        // the cover: read when the song changes, and again a moment later, since Spotify sometimes hands over the old one first
        string art = null; if (key != track) { track = key; trackAt = DateTime.Now; }
        double since = (DateTime.Now - trackAt).TotalSeconds; if (p != null && (since < 6 || lastArt == "")) { var a = Art(p.Thumbnail); if (a != null && a != lastArt) { art = a; lastArt = a; } }
        string other = Other(s);
        string state = key + "|" + playing + "|" + Math.Round(vol, 2) + "|" + mute + "|" + shuffle + "|" + repeat + "|" + Math.Round(dur) + "|" + (other ?? "");
        if (!force && state == lastKey && art == null && !(playing && (DateTime.Now - sentAt).TotalSeconds > 5)) return;
        lastKey = state; wasOn = true; sentAt = DateTime.Now;
        var o = new StringBuilder("{\"on\":true");
        o.Append(",\"title\":").Append(Esc(title)).Append(",\"artist\":").Append(Esc(artist)).Append(",\"album\":").Append(Esc(album));
        o.Append(",\"playing\":").Append(playing ? "true" : "false").Append(",\"pos\":").Append(Num(pos)).Append(",\"dur\":").Append(Num(dur));
        o.Append(",\"vol\":").Append(vol < 0 ? "null" : Num(vol)).Append(",\"mute\":").Append(mute ? "true" : "false");
        o.Append(",\"shuffle\":").Append(shuffle ? "true" : "false").Append(",\"repeat\":").Append(Esc(repeat));
        o.Append(",\"other\":").Append(Esc(other));
        o.Append(",\"next\":").Append(pi.Controls.IsNextEnabled ? "true" : "false").Append(",\"prev\":").Append(pi.Controls.IsPreviousEnabled ? "true" : "false");
        if (art != null) o.Append(",\"art\":").Append(Esc(art));
        Console.WriteLine(o.Append('}').ToString());
    }

    static void Do(string line) {
        var w = line.Trim().Split(new[] { ' ' }, 2); var cmd = w[0].ToLowerInvariant(); var arg = w.Length > 1 ? w[1] : "";
        GlobalSystemMediaTransportControlsSession s = null; try { s = Spot(); } catch { }
        try {
            if (cmd == "vol" || cmd == "mute") {
                var g = Guid.Empty; var v = Vols(); if (v.Length == 0) { volsAt = DateTime.MinValue; v = Vols(); }
                if (cmd == "vol") { float x; if (float.TryParse(arg, NumberStyles.Float, CultureInfo.InvariantCulture, out x)) { x = Math.Max(0, Math.Min(1, x)); foreach (var a in v) { a.SetMasterVolume(x, ref g); if (x > 0) a.SetMute(false, ref g); } } }
                else { bool m = false; if (v.Length > 0) v[0].GetMute(out m); foreach (var a in v) a.SetMute(!m, ref g); }
            } else if (s != null) {
                if (cmd == "toggle") Wait(s.TryTogglePlayPauseAsync());
                else if (cmd == "play") Wait(s.TryPlayAsync());
                else if (cmd == "pause") Wait(s.TryPauseAsync());
                else if (cmd == "next") Wait(s.TrySkipNextAsync());
                else if (cmd == "prev") Wait(s.TrySkipPreviousAsync());
                else if (cmd == "seek") { double sec; if (double.TryParse(arg, NumberStyles.Float, CultureInfo.InvariantCulture, out sec)) Wait(s.TryChangePlaybackPositionAsync((long)(Math.Max(0, sec) * 1e7))); }
                else if (cmd == "shuffle") Wait(s.TryChangeShuffleActiveAsync(!(s.GetPlaybackInfo().IsShuffleActive ?? false)));
                else if (cmd == "repeat") { var r = s.GetPlaybackInfo().AutoRepeatMode ?? MediaPlaybackAutoRepeatMode.None; Wait(s.TryChangeAutoRepeatModeAsync(r == MediaPlaybackAutoRepeatMode.None ? MediaPlaybackAutoRepeatMode.List : r == MediaPlaybackAutoRepeatMode.List ? MediaPlaybackAutoRepeatMode.Track : MediaPlaybackAutoRepeatMode.None)); }
            }
        } catch { }
        Thread.Sleep(120); lock (gate) Look(true);
    }

    [MTAThread] static void Main(string[] a) {
        Console.OutputEncoding = new UTF8Encoding(false);
        mgr = Wait(GlobalSystemMediaTransportControlsSessionManager.RequestAsync()); if (mgr == null) { Console.WriteLine("{\"on\":false,\"why\":\"no media controls\"}"); return; }
        if (a.Length > 0 && a[0] == "--once") { Look(true); return; }
        new Thread(() => { string l; while ((l = Console.ReadLine()) != null) if (l.Trim().Length > 0) Do(l); Environment.Exit(0); }) { IsBackground = true }.Start();
        lock (gate) Look(true);
        while (true) { Thread.Sleep(500); lock (gate) Look(false); }
    }
}
