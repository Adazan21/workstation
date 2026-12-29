// Tunes.exe: Windows' media controls for Spotify and Apple Music. The same lines in and out as Media.exe (Spotify only), plus which app it is.
// Tunes.exe [auto|spotify|apple] [--once]. auto: whichever is playing, else the last one that was.
// Built by build.cmd
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Windows.Foundation;
using Windows.Media;
using Windows.Media.Control;
using Windows.Storage.Streams;
using Session = Windows.Media.Control.GlobalSystemMediaTransportControlsSession;
using Manager = Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager;
using Status = Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { [PreserveSig] int NotImpl1(); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d); }
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 { [PreserveSig] int NotImpl1(); [PreserveSig] int NotImpl2(); [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e); }
[ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
[ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 {
  [PreserveSig] int GetState(out int s); [PreserveSig] int GetDisplayName(out IntPtr p); [PreserveSig] int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string s, ref Guid g);
  [PreserveSig] int GetIconPath(out IntPtr p); [PreserveSig] int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string s, ref Guid g);
  [PreserveSig] int GetGroupingParam(out Guid g); [PreserveSig] int SetGroupingParam(ref Guid g, ref Guid c); [PreserveSig] int Register(IntPtr p); [PreserveSig] int Unregister(IntPtr p);
  [PreserveSig] int GetSessionIdentifier(out IntPtr p); [PreserveSig] int GetSessionInstanceIdentifier(out IntPtr p); [PreserveSig] int GetProcessId(out uint pid); }
[ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISimpleAudioVolume { [PreserveSig] int SetMasterVolume(float v, ref Guid c); [PreserveSig] int GetMasterVolume(out float v); [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid c); [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }

static class Tunes {
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder s, ref int n);

  static Manager mgr; static readonly object gate = new object();
  static string pin = "auto", app = "", last = "";
  static ISimpleAudioVolume[] vols = new ISimpleAudioVolume[0]; static DateTime volsAt = DateTime.MinValue; static string volsApp = "", proc = null;
  static string lastKey = "", lastArt = "", track = ""; static DateTime trackAt, sentAt; static bool wasOn;

  static T Wait<T>(IAsyncOperation<T> op) { var t = Stopwatch.StartNew(); while (op.Status == AsyncStatus.Started && t.ElapsedMilliseconds < 4000) Thread.Sleep(4); if (op.Status != AsyncStatus.Completed) throw new Exception("no answer"); return op.GetResults(); }
  static string Id(Session s) { return s.SourceAppUserModelId ?? ""; }
  static bool Has(string s, string what) { return s.IndexOf(what, StringComparison.OrdinalIgnoreCase) >= 0; }
  static string Which(string id) { return Has(id, "spotify") ? "spotify" : Has(id, "AppleMusic") ? "apple" : null; }
  static bool Playing(Session s) { return s.GetPlaybackInfo().PlaybackStatus == Status.Playing; }

  static Session Spot() {
    Session on = null, was = null, any = null;
    foreach (var s in mgr.GetSessions()) { var w = Which(Id(s)); if (w == null || pin != "auto" && w != pin) continue;
      if (Playing(s) && (on == null || w == last)) on = s; if (w == last) was = s; if (any == null) any = s; }
    var r = on ?? was ?? any; if (r != null) { app = Which(Id(r)); last = app; } return r;
  }

  static bool Mine(uint pid) {
    if (pid == 0) return false; var h = OpenProcess(0x1000, false, pid); if (h == IntPtr.Zero) return false;
    try { var b = new StringBuilder(1024); int n = b.Capacity; if (!QueryFullProcessImageName(h, 0, b, ref n)) return false; var f = b.ToString();
      var name = System.IO.Path.GetFileNameWithoutExtension(f);
      if (!(app == "apple" ? Has(f, "\\AppleInc.AppleMusicWin_") || name.Equals("AppleMusic", StringComparison.OrdinalIgnoreCase) : name.Equals("Spotify", StringComparison.OrdinalIgnoreCase))) return false;
      proc = name; return true; }
    finally { CloseHandle(h); }
  }
  static ISimpleAudioVolume[] Vols() {
    if (volsApp == app && (DateTime.Now - volsAt).TotalSeconds < (vols.Length > 0 ? 5 : 2)) return vols; /* none yet (paused, or just started): looked again every 2 s, not every tick */
    if (volsApp != app) { vols = new ISimpleAudioVolume[0]; proc = null; } volsAt = DateTime.Now; volsApp = app;
    try {
      IMMDevice d; if (((IMMDeviceEnumerator)new MMDeviceEnumerator()).GetDefaultAudioEndpoint(0, 1, out d) != 0) return vols;
      var iid = typeof(IAudioSessionManager2).GUID; object o; if (d.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) return vols;
      IAudioSessionEnumerator e; if (((IAudioSessionManager2)o).GetSessionEnumerator(out e) != 0) return vols;
      int n; e.GetCount(out n); var l = new List<ISimpleAudioVolume>();
      for (int i = 0; i < n; i++) try { object s; uint pid; if (e.GetSession(i, out s) != 0) continue; if (((IAudioSessionControl2)s).GetProcessId(out pid) == 0 && Mine(pid)) l.Add((ISimpleAudioVolume)s); } catch { }
      return vols = l.ToArray();
    } catch { return vols; }
  }

  static string Esc(string s) { if (s == null) return "null"; var b = new StringBuilder("\""); foreach (var c in s) if (c == '"' || c == '\\') b.Append('\\').Append(c); else if (c < 32) b.Append("\\u").Append(((int)c).ToString("x4")); else b.Append(c); return b.Append('"').ToString(); }
  static string Num(double v) { return Math.Round(v, 3).ToString(CultureInfo.InvariantCulture); }
  static string B(bool v) { return v ? "true" : "false"; }
  /// the picture's real kind, from its first bytes: Apple Music says "image/jpeg,image/jpe,image/jpg", which is no kind at all
  static string Type(byte[] b, string said) {
    if (b.Length > 11) { if (b[0] == 0xFF && b[1] == 0xD8) return "image/jpeg"; if (b[0] == 0x89 && b[1] == 0x50) return "image/png"; if (b[0] == 0x47 && b[1] == 0x49) return "image/gif"; if (b[0] == 0x42 && b[1] == 0x4D) return "image/bmp"; if (b[0] == 0x52 && b[8] == 0x57) return "image/webp"; }
    said = (said ?? "").Split(',')[0].Trim(); return said == "" ? "image/jpeg" : said;
  }

  // ---- Apple Music's window: out of sight while it plays on. guard brings it back (minimised) once Workstation is gone, so it is never lost
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  /// Apple Music's process ids, looked up at most every 3 s (listing every process is the slow part)
  static HashSet<uint> appleIds = new HashSet<uint>(); static DateTime appleAt = DateTime.MinValue;
  static HashSet<uint> AppleIds(bool fresh = false) {
    if (!fresh && (DateTime.Now - appleAt).TotalSeconds < 3) return appleIds; appleAt = DateTime.Now; var s = new HashSet<uint>();
    foreach (var x in Process.GetProcessesByName("AppleMusic")) using (x) s.Add((uint)x.Id); return appleIds = s;
  }
  static List<IntPtr> Windows_(bool fresh = false) {
    var ids = AppleIds(fresh); var l = new List<IntPtr>(); if (ids.Count == 0) return l;
    EnumWindows((h, _) => { uint pid; GetWindowThreadProcessId(h, out pid); if (ids.Contains(pid)) { var s = new StringBuilder(64); GetClassName(h, s, 64); if (s.ToString() == "WinUIDesktopWin32WindowClass") l.Add(h); } return true; }, IntPtr.Zero); return l;
  }
  static bool hiddenWas; static DateTime hiddenAt = DateTime.MinValue;
  static bool Hidden() { if (app != "apple") return false; if ((DateTime.Now - hiddenAt).TotalSeconds < 1.5) return hiddenWas; hiddenAt = DateTime.Now; var l = Windows_(); return hiddenWas = l.Count > 0 && !l.Any(IsWindowVisible); }
  static void Window(bool show) {
    if (show) try { using (var e = EventWaitHandle.OpenExisting("Workstation.Tunes.Show")) e.Set(); } catch { } /* a quiet start still hiding it: it stops */
    foreach (var h in Windows_(true)) if (show) { ShowWindow(h, 5); ShowWindow(h, 9); SetForegroundWindow(h); } else ShowWindow(h, 0); hiddenAt = DateTime.MinValue;
  }

  // ---- a quiet start: Apple Music has no "start minimised", so it starts through Windows' own activation, and every window it shows
  // in the first 25 s is hidden the moment Windows says it appeared (a system event hook, with a 40 ms look as a backup); it never takes
  // the focus. Then the guard takes over. "Open Apple Music" ends it at once. Already open on screen: it is left as it is.
  [ComImport, Guid("2e941141-7f97-4756-ba1d-9decde894a3d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IApplicationActivationManager { [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string id, [MarshalAs(UnmanagedType.LPWStr)] string args, int options, out uint pid); }
  [ComImport, Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")] class ApplicationActivationManager { }
  delegate void WinEvent(IntPtr hook, uint ev, IntPtr h, int obj, int child, uint thread, uint time);
  [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr h; public uint m; public IntPtr w, l; public uint t; public int x, y; }
  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEvent f, uint pid, uint thread, uint flags);
  [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr h);
  [DllImport("user32.dll")] static extern bool PeekMessage(out MSG m, IntPtr h, uint a, uint b, uint remove);
  [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG m);
  [DllImport("user32.dll")] static extern uint MsgWaitForMultipleObjects(uint n, IntPtr[] h, bool all, uint ms, uint mask);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
  /// a process that started after the last look: Apple Music's, by its program's name
  static bool IsApple(uint pid) {
    var h = OpenProcess(0x1000, false, pid); if (h == IntPtr.Zero) return false;
    try { var b = new StringBuilder(1024); int n = b.Capacity; return QueryFullProcessImageName(h, 0, b, ref n) && System.IO.Path.GetFileNameWithoutExtension(b.ToString()).Equals("AppleMusic", StringComparison.OrdinalIgnoreCase); }
    finally { CloseHandle(h); }
  }
  static void Quiet(string id, bool watchOnly = false) { /* watchOnly: hides but starts nothing (tests/tunes-quiet-test.ps1) */
    var ids = AppleIds(true); bool open = Windows_(true).Any(IsWindowVisible);
    var not = new HashSet<uint>(); var back = GetForegroundWindow(); var stop = new EventWaitHandle(false, EventResetMode.ManualReset, "Workstation.Tunes.Show");
    Action<IntPtr> hush = h => { if (h == IntPtr.Zero || !IsWindowVisible(h) || GetAncestor(h, 2) != h) return; uint pid; GetWindowThreadProcessId(h, out pid); if (!ids.Contains(pid)) { if (not.Contains(pid)) return; if (IsApple(pid)) ids.Add(pid); else { not.Add(pid); return; } }
      ShowWindow(h, 0); if (GetForegroundWindow() == h || GetForegroundWindow() == IntPtr.Zero) SetForegroundWindow(back); };
    WinEvent seen = (k, ev, h, obj, child, t, w) => { if (obj == 0 && child == 0 && !stop.WaitOne(0)) hush(h); };
    var hk1 = open ? IntPtr.Zero : SetWinEventHook(0x8002, 0x8002, IntPtr.Zero, seen, 0, 0, 2); /* a window shown */
    var hk2 = open ? IntPtr.Zero : SetWinEventHook(0x0003, 0x0003, IntPtr.Zero, seen, 0, 0, 2); /* a window brought forward */
    uint got = 0; int hr = -1;
    if (watchOnly) hr = 0; else try { hr = ((IApplicationActivationManager)new ApplicationActivationManager()).ActivateApplication(id, null, 0x4 /* no splash */, out got); } catch { }
    if (hr != 0) try { Process.Start(new ProcessStartInfo("explorer.exe", "shell:AppsFolder\\" + id) { UseShellExecute = false }); } catch { }
    if (got != 0) ids.Add(got);
    var t0 = Stopwatch.StartNew(); long looked = 0;
    while (!open && t0.ElapsedMilliseconds < 25000 && !stop.WaitOne(0)) {
      MSG m; while (PeekMessage(out m, IntPtr.Zero, 0, 0, 1)) DispatchMessage(ref m);
      MsgWaitForMultipleObjects(0, null, false, 40, 0x4FF);
      if (t0.ElapsedMilliseconds - looked > 500) { looked = t0.ElapsedMilliseconds; foreach (var x in AppleIds(true)) ids.Add(x); }
      EnumWindows((h, _) => { hush(h); return true; }, IntPtr.Zero);
    }
    if (hk1 != IntPtr.Zero) UnhookWinEvent(hk1); if (hk2 != IntPtr.Zero) UnhookWinEvent(hk2); GC.KeepAlive(seen); stop.Dispose();
    if (!open) Guard();
  }
  static void Guard() {
    bool first; using (var m = new Mutex(true, "Workstation.Tunes.Guard", out first)) { if (!first) return; int gone = 0;
      while (gone < 5) { Thread.Sleep(2000); if (Process.GetProcessesByName("AppleMusic").Length == 0) return; gone = Process.GetProcessesByName("Workstation").Length == 0 ? gone + 1 : 0; }
      foreach (var h in Windows_()) if (!IsWindowVisible(h)) ShowWindow(h, 7); }
  }
  static string Art(IRandomAccessStreamReference r) {
    if (r == null) return null;
    try { using (var s = Wait(r.OpenReadAsync())) { var n = (uint)s.Size; if (n == 0 || n > 3000000) return null;
      using (var d = new DataReader(s.GetInputStreamAt(0))) { var op = d.LoadAsync(n); var t = Stopwatch.StartNew(); while (op.Status == AsyncStatus.Started && t.ElapsedMilliseconds < 4000) Thread.Sleep(4); if (op.Status != AsyncStatus.Completed) return null;
        var b = new byte[n]; d.ReadBytes(b); return "data:" + Type(b, s.ContentType) + ";base64," + Convert.ToBase64String(b); } } }
    catch { return null; }
  }
  /// something else that is playing (a video): with one app chosen, the other music app counts as something else too
  static string Other(Session me) {
    try { foreach (var s in mgr.GetSessions()) { var id = Id(s); if (me != null && id == Id(me)) continue; var w = Which(id); if (w != null && (pin == "auto" || w == pin)) continue; if (Playing(s)) return id == "" ? "another app" : id; } } catch { }
    return null;
  }

  static void Look(bool force) {
    Session s = null; try { s = Spot(); } catch { }
    if (s == null) { if (wasOn || force) Console.WriteLine("{\"on\":false}"); wasOn = false; lastKey = lastArt = track = ""; return; }
    GlobalSystemMediaTransportControlsSessionMediaProperties p = null; try { p = Wait(s.TryGetMediaPropertiesAsync()); } catch { }
    var i = s.GetPlaybackInfo(); var t = s.GetTimelineProperties(); var c = i.Controls; bool playing = i.PlaybackStatus == Status.Playing;
    string title = p == null ? "" : p.Title, artist = p == null ? "" : p.Artist, album = p == null ? "" : p.AlbumTitle;
    double dur = (t.EndTime - t.StartTime).TotalSeconds, pos = t.Position.TotalSeconds;
    if (playing && t.LastUpdatedTime.Year > 2000) pos += Math.Max(0, (DateTimeOffset.Now - t.LastUpdatedTime).TotalSeconds); if (dur > 0) pos = Math.Min(pos, dur);
    float vol = -1; bool mute = false; try { var v = Vols(); if (v.Length > 0) { v[0].GetMasterVolume(out vol); v[0].GetMute(out mute); } } catch { volsAt = DateTime.MinValue; }
    bool shuffle = i.IsShuffleActive.GetValueOrDefault(); var rep = i.AutoRepeatMode.GetValueOrDefault(); var repeat = rep == MediaPlaybackAutoRepeatMode.Track ? "track" : rep == MediaPlaybackAutoRepeatMode.List ? "list" : "off";
    var song = app + "\u0001" + title + "\u0001" + artist + "\u0001" + album; string art = null;
    if (song != track) { track = song; trackAt = DateTime.Now; }
    if (p != null && ((DateTime.Now - trackAt).TotalSeconds < 6 || lastArt == "")) { var a = Art(p.Thumbnail); if (a != null && a != lastArt) art = lastArt = a; }
    var other = Other(s); bool hidden = Hidden();
    var key = string.Join("|", song, playing, Math.Round((double)vol, 2), mute, shuffle, repeat, Math.Round(dur), hidden, other, proc, c.IsShuffleEnabled, c.IsRepeatEnabled, c.IsPlaybackPositionEnabled, c.IsNextEnabled, c.IsPreviousEnabled);
    if (!force && key == lastKey && art == null && !(playing && (DateTime.Now - sentAt).TotalSeconds > 5)) return;
    lastKey = key; wasOn = true; sentAt = DateTime.Now;
    var b = new StringBuilder("{\"on\":true,\"app\":" + Esc(app) + ",\"proc\":" + Esc(proc));
    b.Append(",\"title\":").Append(Esc(title)).Append(",\"artist\":").Append(Esc(artist)).Append(",\"album\":").Append(Esc(album)).Append(",\"playing\":").Append(B(playing)).Append(",\"pos\":").Append(Num(pos)).Append(",\"dur\":").Append(Num(dur));
    b.Append(",\"vol\":").Append(vol < 0 ? "null" : Num(vol)).Append(",\"mute\":").Append(B(mute)).Append(",\"shuffle\":").Append(B(shuffle)).Append(",\"repeat\":").Append(Esc(repeat)).Append(",\"other\":").Append(Esc(other));
    b.Append(",\"next\":").Append(B(c.IsNextEnabled)).Append(",\"prev\":").Append(B(c.IsPreviousEnabled)).Append(",\"canShuffle\":").Append(B(c.IsShuffleEnabled)).Append(",\"canRepeat\":").Append(B(c.IsRepeatEnabled)).Append(",\"canSeek\":").Append(B(c.IsPlaybackPositionEnabled)).Append(",\"hidden\":").Append(B(hidden));
    if (art != null) b.Append(",\"art\":").Append(Esc(art));
    Console.WriteLine(b.Append('}').ToString());
  }

  static void Do(string line) {
    var w = line.Trim().Split(new[] { ' ' }, 2); var what = w[0].ToLowerInvariant(); var arg = w.Length > 1 ? w[1] : "";
    lock (gate) {
      Session s = null; try { s = Spot(); } catch { }
      try {
        if (what == "vol" || what == "mute") { var g = Guid.Empty; var v = Vols(); if (v.Length == 0) { volsAt = DateTime.MinValue; v = Vols(); }
          if (what == "vol") { float f; if (float.TryParse(arg, NumberStyles.Float, CultureInfo.InvariantCulture, out f)) { f = Math.Max(0, Math.Min(1, f)); foreach (var x in v) { x.SetMasterVolume(f, ref g); if (f > 0) x.SetMute(false, ref g); } } }
          else { bool m = false; if (v.Length > 0) v[0].GetMute(out m); foreach (var x in v) x.SetMute(!m, ref g); } }
        else if (what == "hide" || what == "show") Window(what == "show");
        else if (s == null) { }
        else if (what == "toggle") Wait(s.TryTogglePlayPauseAsync());
        else if (what == "play") Wait(s.TryPlayAsync());
        else if (what == "pause") Wait(s.TryPauseAsync());
        else if (what == "next") Wait(s.TrySkipNextAsync());
        else if (what == "prev") Wait(s.TrySkipPreviousAsync());
        else if (what == "seek") { double d; if (double.TryParse(arg, NumberStyles.Float, CultureInfo.InvariantCulture, out d)) Wait(s.TryChangePlaybackPositionAsync((long)(Math.Max(0, d) * 1e7))); }
        else if (what == "shuffle") Wait(s.TryChangeShuffleActiveAsync(!s.GetPlaybackInfo().IsShuffleActive.GetValueOrDefault()));
        else if (what == "repeat") { var r = s.GetPlaybackInfo().AutoRepeatMode.GetValueOrDefault(); Wait(s.TryChangeAutoRepeatModeAsync(r == MediaPlaybackAutoRepeatMode.None ? MediaPlaybackAutoRepeatMode.List : r == MediaPlaybackAutoRepeatMode.List ? MediaPlaybackAutoRepeatMode.Track : MediaPlaybackAutoRepeatMode.None)); }
      } catch { }
    }
    Thread.Sleep(120); lock (gate) SafeLook(true);
  }
  static void SafeLook(bool force) { try { Look(force); } catch { } }

  static void Main(string[] a) {
    Console.OutputEncoding = new UTF8Encoding(false); Console.InputEncoding = new UTF8Encoding(false);
    if (a.Contains("guard")) { Guard(); return; }
    if (a.Length > 1 && a[0] == "launch") { Quiet(a[1], a.Contains("--watch")); return; } /* Tunes.exe launch <Apple Music's app id> */
    foreach (var x in a) if (x == "spotify" || x == "apple" || x == "auto") pin = x;
    try { mgr = Wait(Manager.RequestAsync()); } catch { }
    if (mgr == null) { Console.WriteLine("{\"on\":false,\"why\":\"no media controls\"}"); return; }
    if (a.Contains("--once")) { Look(true); return; }
    new Thread(() => { string l; while ((l = Console.ReadLine()) != null) if (l.Trim() != "") Do(l); Environment.Exit(0); }) { IsBackground = true }.Start();
    if (pin == "spotify" && a.Contains("back")) foreach (var h in Windows_()) if (!IsWindowVisible(h)) ShowWindow(h, 7); /* switched away from Apple Music: a window hidden from the player comes back, minimised */
    lock (gate) SafeLook(true);
    while (true) { Thread.Sleep(wasOn ? 500 : 1000); lock (gate) SafeLook(false); } /* nothing there: looks half as often */
  }
}
