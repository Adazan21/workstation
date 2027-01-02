// Workstation's own Game Bar (the whole-desktop edition, game mode's look). Windows' Game Bar is a Store app that never shows without
// Explorer, so Win+G does nothing there. This part answers it, drawn by the core itself over the game (GameBarView.cs):
//   Win+G           opens or closes it over the game in front: performance (frames a second, processor and graphics use and their
//                   temperatures, memory), capture (a screenshot, a clip), and sound (the speakers and every app playing, each its own
//                   volume and mute). Esc, Win+G or a click beside the cards goes back to the game, which gets the keyboard again.
//   Win+Alt+PrtSc   a screenshot of the game's screen, as Windows' Game Bar's shortcut (Snip.cs saves it with every other snip)
//   Win+Alt+R       starts or stops a clip of the game (up to 3 minutes), saved in Videos\Captures as "<game> <date> <time>.mp4"
// The Steam overlay is untouched: nothing is put into the game, only a window of our own goes over it.
// Never in the game's way while closed: no timer, no thread, no helper program, nothing drawn; only the keyboard watch that was already
// there (Keys.cs) sees Win+G. Everything below starts when it opens and stops when it closes:
//   numbers     Sensors.exe (the same reader the desktop uses: graphics use, temperature and memory from the card maker's own library,
//               else Windows' counters) every 2 s, the processor from Windows every second, the processor's temperature where something
//               can read it (AMD's driver, or LibreHardwareMonitor's local page when it runs).
//   frames      how many new pictures of the game's window reach the screen each second, counted by Windows.Graphics.Capture (ffmpeg's
//               gfxcapture, frames left on the graphics card and dropped, never copied): what you see, up to the screen's refresh. Why
//               not PresentMon's way (Windows' event tracing of every present): that needs an administrator, or the "Performance Log
//               Users" group, for a live trace, and traces the whole PC all the time.
//   clips       ffmpeg's gfxcapture of the game's window (the same Windows.Graphics.Capture, so our own overlay is never in the clip)
//               straight into the graphics card's own encoder (NVIDIA, AMD or Intel, found once by a 0.3 s test; else Windows' own or
//               the processor), frames staying on the card where the encoder allows. Video only for now.
// Over a game that has the screen to itself (exclusive full screen), nothing is shown (it would knock the game out of full screen):
// the screenshot and clip keys still work. Test mode: nothing is ever shown or recorded from the screen; checks draw the overlay into
// pictures and prove the encoders on a made-up picture (gamebar.test.*).
//
// Requests: gamebar.toggle / open / close (test mode: {would}), gamebar.shot, gamebar.record {on?}, gamebar.state, gamebar.get /
//   gamebar.set {on?, calm?}, gamebar.sound, gamebar.volume {pid|master, level?, mute?} (not in test mode)
//   gamebar.test.* (test mode only): render {...}, encoders, clip {seconds, encoder?}, sensors, cycle, parse {line}, nogpu {err}
// Events: gamebar.shown {ms, game, keys, keysMs, tries}  gamebar.keys {keys: false, ms, tries} (Windows would not give it the keyboard)  gamebar.closed  gamebar.refused {why}  gamebar.recording {on, path?, seconds?, error?}
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

/// What the overlay shows at one moment.
class GbSnap {
    public SnipMon Mon; public string Game = "", Clock = ""; public long Hwnd; public bool Calm;
    public double Fps = -1, Cpu = -1, CpuTemp = -1, Gpu = -1, GpuTemp = -1; public long VramUsed = -1, VramTotal = -1, RamUsed, RamTotal; public string GpuName = "", FpsNote = "";
    public List<float> FpsHist = new List<float>(), CpuHist = new List<float>(), GpuHist = new List<float>();
    public float Master = -1; public bool MasterMuted; public List<GbApp> Apps = new List<GbApp>();
    public bool Recording; public double RecSeconds; public string Saved = "", Encoder = ""; public bool Ffmpeg; public long Asked;
    public GbSnap Copy() { var c = (GbSnap)MemberwiseClone(); c.FpsHist = FpsHist.ToList(); c.CpuHist = CpuHist.ToList(); c.GpuHist = GpuHist.ToList(); c.Apps = Apps.Select(a => (GbApp)a.MemberwiseCloneApp()).ToList(); return c; }
}
static class GbAppX { public static GbApp MemberwiseCloneApp(this GbApp a) { return new GbApp { pid = a.pid, name = a.name, exe = a.exe, level = a.level, muted = a.muted, game = a.game, active = a.active }; } }

class GameBar : IShellPart {
    public string Name { get { return "gamebar"; } }
    public static GameBar Current; public static readonly Stopwatch Clock = Stopwatch.StartNew();
    ShellContext ctx; GameBarView view; bool on = true, calm, open; System.Windows.Forms.Timer tick; GbSnap snap; IntPtr game; int gamePid;
    GbSensors sensors; GbFps fps; GbClip clip; long cpuIdle, cpuAll; string encoder; readonly object encLock = new object();
    string SettingsFile { get { return Path.Combine(Core.Dir, ctx.Test ? "gamebar-test" + Core.TestId + ".json" : "gamebar.json"); } }

    public void Start(ShellContext c) {
        ctx = c; Current = this; Load();
        tick = new System.Windows.Forms.Timer { Interval = 1000 }; tick.Tick += (s, e) => Tick();
        if (!c.Test) { view = new GameBarView(this); view.Warm(); }
    }
    public void Stop() { Close(false); if (clip != null) clip.Stop(); if (view != null) view.End(); }
    void Load() { try { var t = File.Exists(SettingsFile) ? File.ReadAllText(SettingsFile) : ""; var d = t == "" ? null : Core.Json.Deserialize<Dictionary<string, object>>(t); if (d != null) { if (d.ContainsKey("on")) on = Q.B(d, "on"); encoder = Q.S(d, "encoder"); if (encoder == "") encoder = null; } } catch { } }
    void Save() { try { Directory.CreateDirectory(Core.Dir); File.WriteAllText(SettingsFile, Core.Json.Serialize(new { on, encoder = encoder ?? "", ffmpeg = Ffmpeg() ?? "" })); } catch (Exception x) { Core.Log("gamebar: could not save: " + x.Message); } }
    public bool Ours { get { return on; } }

    /// Windows' own measure: a game that has the screen to itself (exclusive full screen, Direct3D).
    [DllImport("shell32")] static extern int SHQueryUserNotificationState(out int state);
    static bool Exclusive() { int s; try { return SHQueryUserNotificationState(out s) == 0 && s == 3; } catch { return false; } }

    /// The ffmpeg beside Workstation (tools\ffmpeg), the one Workstation's studios use, or none.
    public static string Ffmpeg() {
        var env = Environment.GetEnvironmentVariable("WORKSTATION_FFMPEG");
        foreach (var p in new[] { env, Path.Combine(Path.GetDirectoryName(Core.Root) ?? "", "tools", "ffmpeg", "ffmpeg.exe"), Path.Combine(Core.Root, "ffmpeg.exe"), @"D:\Workstation\tools\ffmpeg\ffmpeg.exe" }) if (!string.IsNullOrEmpty(p) && File.Exists(p)) return p;
        return null;
    }

    // ---- the keys (Keys.cs, on the desktop's thread)
    public object Toggle(string from) { return open ? (object)Close(true) : Open(from); }
    public object Open(string from) {
        if (ctx.Test) return new { would = "overlay", from };
        if (open) return new { already = true };
        var asked = Clock.ElapsedMilliseconds;
        if (Exclusive()) { ctx.Say("gamebar.refused", new { why = "exclusive full screen" }); Core.Log("gamebar: a game has the screen to itself: nothing shown (the screenshot and clip keys still work)"); return new { refused = "exclusive full screen" }; }
        game = Front(); gamePid = game == IntPtr.Zero ? 0 : (int)N.Pid(game);
        snap = new GbSnap { Mon = MonitorOf(game), Game = game == IntPtr.Zero ? "" : Title(game), Hwnd = game.ToInt64(), Calm = calm || !SwitcherView.WindowsAnimates(), Ffmpeg = Ffmpeg() != null, Asked = asked };
        open = true; session++; CpuNow(); RamNow(); Recording(); snap.Clock = DateTime.Now.ToString("t");
        var ready = Clock.ElapsedMilliseconds - asked;
        /* The overlay goes up now, with what is known at once; everything slower fills in a moment later (it was all gathered first, here on
           the desktop's thread: Windows' sound sessions and starting Sensors.exe and ffmpeg, and the overlay came seconds after Win+G) */
        view.Show(snap.Copy()); tick.Start();
        var ff = Ffmpeg(); var g = game; var pid = gamePid; var my = session; if (ff == null || g == IntPtr.Zero) snap.FpsNote = ff == null ? "needs ffmpeg (tools\\ffmpeg)" : "no game in front";
        Task.Run(() => {
            var t0 = Clock.ElapsedMilliseconds; float lv = -1; bool mu = false; List<GbApp> apps = null;
            try { GbSound.Master(out lv, out mu); apps = GbSound.Apps(pid).Take(8).ToList(); } catch (Exception x) { Core.Log("gamebar sound: " + x.Message); }
            var t1 = Clock.ElapsedMilliseconds;
            var sn = GbSensors.Start(line => ctx.Post(() => { if (open && snap != null && session == my) { GbSensors.Apply(line, snap); Push(); } }));
            var fp = ff != null && g != IntPtr.Zero ? GbFps.Start(ff, g) : null; var t2 = Clock.ElapsedMilliseconds;
            ctx.Post(() => {
                if (!open || session != my) { if (sn != null) sn.Stop(); if (fp != null) fp.Stop(); return; } /* closed meanwhile: nothing of it is left running */
                sensors = sn; fps = fp; if (snap != null) { snap.Master = lv; snap.MasterMuted = mu; if (apps != null) snap.Apps = apps; } Push();
                if (opened++ < 12) Core.Log("gamebar: opened over '" + (snap == null ? "" : snap.Game) + "': overlay asked for " + ready + " ms after Win+G; sound read in " + (t1 - t0) + " ms, helpers started in " + (t2 - t1) + " ms, all there " + (Clock.ElapsedMilliseconds - asked) + " ms after Win+G");
            });
        });
        if (ff != null && encoder == null) Task.Delay(3000).ContinueWith(_ => Encoder()); /* found once, a moment after it opened (its test encodes never compete with the overlay coming up), so a later clip uses the best */
        return new { opened = true, game = snap.Game };
    }
    int session, opened; /* which opening the numbers arriving belong to; how many openings went in the log */
    public bool Close(bool giveBack) {
        if (!open) return false; open = false; tick.Stop();
        if (sensors != null) { sensors.Stop(); sensors = null; } if (fps != null) { fps.Stop(); fps = null; }
        if (view != null) view.Hide(); ctx.Say("gamebar.closed", new { });
        if (giveBack && game != IntPtr.Zero && N.IsWindow(game)) N.Raise(game); /* the game gets the keyboard back */
        if (clip != null && clip.Running && view != null) view.Chip(recMon, clip.Seconds);
        return true;
    }
    public bool IsOpen { get { return open; } }

    /// The window in front, unless it is the desktop or one of ours.
    IntPtr Front() {
        var h = N.GetForegroundWindow(); if (h == IntPtr.Zero || ctx.Mine.Contains(h) || h == N.GetShellWindow()) return IntPtr.Zero;
        var cls = N.Class(h); if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd") return IntPtr.Zero;
        var t = N.Text(h); if (t == "Workstation bar" || t == "Game Bar" || t == "Window previews") return IntPtr.Zero; return h;
    }
    static string Title(IntPtr h) { var t = N.Text(h).Trim(); if (t != "") return t; try { return Path.GetFileNameWithoutExtension(N.ExeOf(N.Pid(h))); } catch { return ""; } }
    static SnipMon MonitorOf(IntPtr h) {
        var all = Dpi.In(() => Frozen.Monitors()); N.RECT f;
        if (h != IntPtr.Zero && K.DwmGetWindowAttribute(h, 9, out f, 16) == 0) { var c = new Point((f.L + f.R) / 2, (f.T + f.B) / 2); var m = all.FirstOrDefault(x => x.Rect.Contains(c)); if (m != null) return m; }
        var p = Dpi.In(() => System.Windows.Forms.Cursor.Position); return all.FirstOrDefault(x => x.Rect.Contains(p)) ?? all.FirstOrDefault(x => x.Primary) ?? all.FirstOrDefault() ?? new SnipMon { Rect = new Rectangle(0, 0, 1920, 1080), Work = new Rectangle(0, 0, 1920, 1040) };
    }

    /// Once a second while open: the processor, memory, frames, the clock, the recording's time.
    void Tick() {
        if (!open || snap == null) { tick.Stop(); return; }
        CpuNow(); RamNow(); Recording(); snap.Clock = DateTime.Now.ToString("t");
        if (fps != null) { snap.Fps = fps.Rate(); if (snap.Fps >= 0) Hist(snap.FpsHist, (float)snap.Fps); snap.FpsNote = fps.Note; }
        Push();
    }
    void Push() { if (view != null && open && snap != null) view.Update(snap.Copy()); }
    static void Hist(List<float> l, float v) { l.Add(v); while (l.Count > 60) l.RemoveAt(0); }

    [StructLayout(LayoutKind.Sequential)] struct FT { public uint lo, hi; public long V { get { return ((long)hi << 32) | lo; } } }
    [DllImport("kernel32")] static extern bool GetSystemTimes(out FT idle, out FT kernel, out FT user);
    [StructLayout(LayoutKind.Sequential)] class MEM { public uint len = 64, load; public ulong total, avail, tp, ap, tv, av, ae; }
    [DllImport("kernel32")] static extern bool GlobalMemoryStatusEx([In, Out] MEM m);
    void CpuNow() {
        FT i, k, u; if (!GetSystemTimes(out i, out k, out u)) return; long idle = i.V, all = k.V + u.V;
        if (cpuAll != 0 && all > cpuAll) { snap.Cpu = Math.Max(0, Math.Min(100, 100.0 * (1 - (idle - cpuIdle) / (double)(all - cpuAll)))); Hist(snap.CpuHist, (float)snap.Cpu); }
        cpuIdle = idle; cpuAll = all;
    }
    void RamNow() { var m = new MEM(); if (GlobalMemoryStatusEx(m)) { snap.RamTotal = (long)m.total; snap.RamUsed = (long)(m.total - m.avail); } }
    void Sound() { try { float l; bool mu; GbSound.Master(out l, out mu); snap.Master = l; snap.MasterMuted = mu; snap.Apps = GbSound.Apps(gamePid).Take(8).ToList(); } catch (Exception x) { Core.Log("gamebar sound: " + x.Message); } }
    void Recording() { if (snap == null) return; snap.Recording = clip != null && clip.Running; snap.RecSeconds = clip != null ? clip.Seconds : 0; snap.Encoder = encoder ?? ""; }

    // ---- what the overlay asks (its thread posts these here)
    public void FromView(string what, int pid, float level) {
        ctx.Post(() => {
            try {
                if (what == "close") { Close(true); return; }
                if (what == "shot") { Shot("gamebar"); return; }
                if (what == "record") { Record(null); Recording(); Push(); return; }
                if (what == "level") { if (pid == -1) GbSound.SetMaster(level, null); else GbSound.Set(pid, level, null); }
                else if (what == "mute") { if (pid == -1) GbSound.SetMaster(null, !snap.MasterMuted); else { var a = snap.Apps.FirstOrDefault(x => x.pid == pid); GbSound.Set(pid, null, a == null || !a.muted); } }
                if (open) { Sound(); Push(); }
            } catch (Exception x) { Core.Log("gamebar " + what + ": " + x.Message); }
        });
    }
    public void Shown(long ms, bool keys, long keysMs, int tries) { ctx.Post(() => { ctx.Say("gamebar.shown", new { ms, game = snap == null ? "" : snap.Game, keys, keysMs, tries }); if (opened <= 12) Core.Log("gamebar: on screen " + ms + " ms after Win+G; " + (keys ? "it has the keyboard (" + keysMs + " ms, " + tries + " tries)" : "Windows has not given it the keyboard yet")); }); }
    public void Keyless(long ms, int tries) { ctx.Post(() => { ctx.Say("gamebar.keys", new { keys = false, ms, tries }); Core.Log("gamebar: Windows would not give it the keyboard (" + tries + " tries in " + ms + " ms); it stays open for the mouse, and Win+G closes it"); }); }

    /// Win+Alt+PrtSc or the overlay's button: the game's screen, saved and copied as every snip is (the overlay is never in it).
    public object Shot(string from) {
        if (Snip.Current == null) return false; var h = open ? game : Front(); var mon = open && snap != null ? snap.Mon : MonitorOf(h);
        var r = Snip.Current.Screen(mon.Rect, from, ctx.Test ? Path.Combine(Path.GetTempPath(), "ws-gamebar-test" + Core.TestId) : "");
        if (open && snap != null) { snap.Saved = "Screenshot saved"; Push(); }
        return r;
    }

    /// Win+Alt+R or the overlay's button: a clip starts, or the one running stops. on: start (true) or stop (false) only.
    public object Record(bool? want) {
        if (clip != null && clip.Running) { if (want == true) return new { recording = true }; var path = clip.Path; var secs = clip.Seconds; clip.Stop(); ctx.Say("gamebar.recording", new { on = false, path, seconds = Math.Round(secs, 1) }); if (view != null) view.Chip(null, 0); if (snap != null) snap.Saved = "Clip saved: " + Path.GetFileName(path); return new { recording = false, path }; }
        if (want == false) return new { recording = false };
        if (ctx.Test) return new { would = "record" };
        var ff = Ffmpeg(); if (ff == null) { ctx.Say("gamebar.recording", new { on = false, error = "Clips need ffmpeg in Workstation's tools\\ffmpeg folder." }); return new { error = "no ffmpeg" }; }
        var h = open ? game : Front(); if (h == IntPtr.Zero) { ctx.Say("gamebar.recording", new { on = false, error = "No game in front to record." }); return new { error = "no game" }; }
        var name = Safe(Title(h)); var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyVideos), "Captures"); Directory.CreateDirectory(dir);
        var file = Path.Combine(dir, (name == "" ? "Clip" : name) + " " + DateTime.Now.ToString("yyyy-MM-dd HH-mm-ss", System.Globalization.CultureInfo.InvariantCulture) + ".mp4");
        var mon = MonitorOf(h); recMon = mon; clip = new GbClip(); var c = clip;
        var enc = EncoderNow(); /* never waits on the encoder test: until it is done, the processor's own encoder */
        Task.Run(() => { var err = c.Start(ff, "gfxcapture=hwnd=" + h.ToInt64() + ":max_framerate=60:capture_cursor=0", file, enc, 180); ctx.Post(() => {
            if (err != null) { ctx.Say("gamebar.recording", new { on = false, error = err }); Core.Log("gamebar clip: " + err); if (view != null) view.Chip(null, 0); }
            else { ctx.Say("gamebar.recording", new { on = true, path = file, encoder = c.Used }); if (!open && view != null) view.Chip(mon, c.Seconds); if (recTick == null) { recTick = new System.Windows.Forms.Timer { Interval = 1000 }; recTick.Tick += (s, e) => RecTick(); } recTick.Start(); }
            Recording(); Push();
        }); });
        if (!open && view != null) view.Chip(mon, 0); /* at once, so the key press is answered while ffmpeg starts */
        return new { recording = true, path = file };
    }
    System.Windows.Forms.Timer recTick; SnipMon recMon; /* the screen of the game being recorded: its little timer goes there */
    /// Once a second only while a clip records: its little timer, and stopping when ffmpeg stopped (the 3 minutes were up).
    void RecTick() {
        if (clip == null || !clip.Running) { recTick.Stop(); if (view != null) view.Chip(null, 0); if (clip != null && clip.Ended) { ctx.Say("gamebar.recording", new { on = false, path = clip.Path, seconds = Math.Round(clip.Seconds, 1) }); clip.Ended = false; } return; }
        if (!open && view != null) view.Chip(recMon, clip.Seconds);
    }
    static string Safe(string s) { foreach (var c in Path.GetInvalidFileNameChars()) s = s.Replace(c.ToString(), ""); s = s.Trim(); return s.Length > 60 ? s.Substring(0, 60).Trim() : s; }

    /// The encoder to use, found once by a 0.3 s test encode of a made-up picture: the graphics card's own first, then Windows' own, then
    /// the processor. Kept, with the ffmpeg it was found with.
    /// The encoder found, or (while it is still being found) the processor's own, with the test started if it hasn't been.
    string EncoderNow() { var e = encoder; if (e != null) return e; if (Monitor.TryEnter(encLock)) { try { if (encoder != null) return encoder; } finally { Monitor.Exit(encLock); } Task.Run(() => Encoder()); } return "libx264"; }
    string Encoder() {
        lock (encLock) {
            if (encoder != null) return encoder; var ff = Ffmpeg(); if (ff == null) return "libx264";
            foreach (var e in GbClip.Candidates) if (GbClip.Works(ff, e)) { encoder = e; break; }
            if (encoder == null) encoder = "libx264"; Save(); return encoder;
        }
    }

    // ---- requests
    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "gamebar.toggle": answer = ctx.Test ? new { would = open ? "close" : "overlay" } : Toggle("pipe"); return true;
            case "gamebar.open": answer = Open(Q.S(q, "from")); return true;
            case "gamebar.close": answer = Close(true); return true;
            case "gamebar.shot": answer = Shot(Q.S(q, "from") == "" ? "pipe" : Q.S(q, "from")); return true;
            case "gamebar.record": answer = Record(q.ContainsKey("on") ? (bool?)Q.B(q, "on") : null); return true;
            case "gamebar.state": answer = new { open, game = snap == null ? "" : snap.Game, recording = clip != null && clip.Running, seconds = clip != null ? Math.Round(clip.Seconds, 1) : 0, encoder = encoder ?? "", ffmpeg = Ffmpeg() ?? "", timers = tick.Enabled, helpers = (sensors != null && sensors.Alive ? 1 : 0) + (fps != null && fps.Alive ? 1 : 0), on, fps = snap == null || !open ? -1 : Math.Round(snap.Fps), fpsNote = snap == null ? "" : snap.FpsNote, noGpu = fps != null && fps.NoGpu, gpu = snap == null || !open ? -1 : snap.Gpu, cpu = snap == null || !open ? -1 : Math.Round(snap.Cpu), apps = snap == null || !open ? 0 : snap.Apps.Count }; return true;
            case "gamebar.get": answer = new { on, calm }; return true;
            case "gamebar.set": if (q.ContainsKey("on")) on = Q.B(q, "on"); if (q.ContainsKey("calm")) calm = Q.B(q, "calm"); Save(); answer = new { on, calm }; return true;
            case "gamebar.sound": { float l; bool m; GbSound.Master(out l, out m); answer = new { master = l, muted = m, apps = GbSound.Apps(0).Select(a => new { a.pid, a.name, a.level, a.muted, a.active }).ToList() }; return true; }
            case "gamebar.volume":
                if (ctx.Test) { answer = new { would = "volume" }; return true; }
                if (Q.B(q, "master")) GbSound.SetMaster(q.ContainsKey("level") ? (float?)Convert.ToSingle(q["level"]) : null, q.ContainsKey("mute") ? (bool?)Q.B(q, "mute") : null);
                else answer = GbSound.Set((int)Q.L(q, "pid"), q.ContainsKey("level") ? (float?)Convert.ToSingle(q["level"]) : null, q.ContainsKey("mute") ? (bool?)Q.B(q, "mute") : null);
                if (answer == null) answer = true; return true;
        }
        if (!what.StartsWith("gamebar.test.")) return false;
        if (!ctx.Test) throw new InvalidOperationException("gamebar checks run in test mode only");
        switch (what) {
            case "gamebar.test.render": answer = OnThread(() => GameBarView.RenderFile(q)); return true;
            case "gamebar.test.nogpu": answer = new { plain = GbClip.NoGpu(Q.S(q, "err")) }; return true;
            case "gamebar.test.parse": { var s = new GbSnap(); GbSensors.Apply(Q.S(q, "line"), s); answer = new { gpu = s.Gpu, gpuTemp = s.GpuTemp, cpuTemp = s.CpuTemp, vramUsed = s.VramUsed, vramTotal = s.VramTotal, name = s.GpuName }; return true; }
            case "gamebar.test.encoders": answer = Task.Run(() => { var ff = Ffmpeg(); if (ff == null) return (object)new { ffmpeg = "" }; var sw = Stopwatch.StartNew(); var l = GbClip.Candidates.Select(e => new { e, ok = GbClip.Works(ff, e) }).ToList(); return (object)new { ffmpeg = ff, chosen = Encoder(), tried = l.Select(x => new { encoder = x.e, x.ok }).ToList(), ms = sw.ElapsedMilliseconds }; }); return true;
            case "gamebar.test.clip": answer = Task.Run(() => TestClip(q)); return true;
            case "gamebar.test.sensors": answer = Task.Run(() => { var s = new GbSnap(); var got = new ManualResetEventSlim(); string line = null; var sw = Stopwatch.StartNew(); var r = GbSensors.Start(l => { line = l; got.Set(); }); got.Wait(8000); var first = sw.ElapsedMilliseconds; var alive = r != null && r.Alive; if (r != null) r.Stop(); Thread.Sleep(500); if (line != null) GbSensors.Apply(line, s); return (object)new { line = line != null, ms = first, alive, stopped = r == null || !r.Alive, gpu = s.Gpu, gpuTemp = s.GpuTemp, name = s.GpuName, vramTotal = s.VramTotal }; }); return true;
            case "gamebar.test.cycle": answer = Task.Run(() => { /* the numbers start when it opens and every helper stops when it closes */ var s = GbSensors.Start(l => { }); Thread.Sleep(1500); var during = s != null && s.Alive; var pid = s == null ? 0 : s.Pid; if (s != null) s.Stop(); Thread.Sleep(700); bool gone = true; try { gone = pid == 0 || Process.GetProcessById(pid).HasExited; } catch { gone = true; } return (object)new { during, gone, pid }; }); return true;
            case "gamebar.test.sound": { var l = GbSound.Apps(0); float lv; bool mu; GbSound.Master(out lv, out mu); answer = new { master = lv, apps = l.Count, names = l.Select(a => a.name).ToList() }; return true; }
        }
        throw new InvalidOperationException("unknown request " + what);
    }
    /// A clip of a made-up moving picture (never the screen) through the same encoder and the same steps as a real one.
    object TestClip(Dictionary<string, object> q) {
        var ff = Ffmpeg(); if (ff == null) return new { ffmpeg = "" }; var dir = Path.Combine(Path.GetTempPath(), "ws-gamebar-test" + Core.TestId); Directory.CreateDirectory(dir);
        var file = Path.Combine(dir, "Test game " + DateTime.Now.Ticks + ".mp4"); var c = new GbClip(); var enc = Q.S(q, "encoder"); if (enc == "") enc = Encoder();
        var secs = q.ContainsKey("seconds") ? Convert.ToDouble(q["seconds"]) : 2; var sw = Stopwatch.StartNew();
        var err = c.Start(ff, "testsrc2=size=1280x720:rate=60", file, enc, 30, true); var started = sw.ElapsedMilliseconds;
        if (err != null) return new { error = err, encoder = enc };
        Thread.Sleep((int)(secs * 1000)); c.Stop(); var bytes = File.Exists(file) ? new FileInfo(file).Length : 0;
        return new { path = file, bytes, encoder = c.Used, startMs = started, seconds = Math.Round(c.Seconds, 2), probe = GbClip.Probe(ff, file) };
    }
    static Task<object> OnThread(Func<object> f) {
        var done = new TaskCompletionSource<object>();
        var t = new Thread(() => { var old = Dpi.Physical(); try { done.SetResult(f()); } catch (Exception x) { done.SetException(x); } finally { Dpi.Back(old); } }) { IsBackground = true, Name = "gamebar check" };
        t.SetApartmentState(ApartmentState.STA); t.Start(); return done.Task;
    }
}

/// Sensors.exe, only while the Game Bar is open: one line every 2 s, read here and turned into the overlay's numbers.
class GbSensors {
    Process p; public bool Alive { get { try { return p != null && !p.HasExited; } catch { return false; } } } public int Pid { get { try { return p.Id; } catch { return 0; } } }
    public static GbSensors Start(Action<string> line) {
        var exe = Path.Combine(Core.Root, "Sensors.exe"); if (!File.Exists(exe)) return null;
        try {
            var s = new GbSensors { p = new Process { StartInfo = new ProcessStartInfo(exe) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, StandardOutputEncoding = new UTF8Encoding(false) }, EnableRaisingEvents = true } };
            s.p.OutputDataReceived += (o, a) => { if (!string.IsNullOrEmpty(a.Data) && a.Data[0] == '{') line(a.Data); };
            s.p.Start(); s.p.BeginOutputReadLine(); try { s.p.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { } /* never ahead of the game */
            s.p.StandardInput.WriteLine("fast"); s.p.StandardInput.Flush(); return s;
        } catch (Exception x) { Core.Log("gamebar: Sensors.exe would not start: " + x.Message); return null; }
    }
    /// Closing its input ends it (it is made that way); ended outright if it lingers.
    public void Stop() { try { p.StandardInput.Close(); } catch { } try { if (!p.WaitForExit(400)) p.Kill(); } catch { } try { p.Dispose(); } catch { } }

    /// One line: the main graphics card's use, temperature and memory (a separate card before a built-in one, the most memory first;
    /// AMD's from its driver's own numbers), and the processor's temperature where AMD's driver knows it.
    public static void Apply(string line, GbSnap s) {
        Dictionary<string, object> d; try { d = Core.Json.Deserialize<Dictionary<string, object>>(line); } catch { return; } if (d == null) return;
        var gpus = (d.ContainsKey("gpus") ? d["gpus"] as System.Collections.ArrayList : null) ?? new System.Collections.ArrayList(); var cards = (d.ContainsKey("cards") ? d["cards"] as System.Collections.ArrayList : null) ?? new System.Collections.ArrayList();
        Func<Dictionary<string, object>, string, double> num = (o, k) => o != null && o.ContainsKey(k) && o[k] != null ? Convert.ToDouble(o[k]) : -1;
        Func<Dictionary<string, object>, bool> builtIn = g => { var v = Q.S(g, "vendor"); var n = Q.S(g, "name"); return v == "intel" ? !System.Text.RegularExpressions.Regex.IsMatch(n, @"Arc(\(TM\))?\s+[AB]\d{3}") : v == "amd" && !System.Text.RegularExpressions.Regex.IsMatch(n, @"\bRX\b|\bPro\b") && System.Text.RegularExpressions.Regex.IsMatch(n, @"Graphics|Vega"); };
        var main = gpus.Cast<Dictionary<string, object>>().Where(g => Q.S(g, "vendor") != "other" || num(g, "ded") > 0).OrderBy(g => builtIn(g) ? 1 : 0).ThenByDescending(g => Math.Max(num(g, "vramTotal"), num(g, "ded"))).FirstOrDefault();
        Dictionary<string, object> card = null; if (main != null && Q.S(main, "vendor") == "amd") card = cards.Cast<Dictionary<string, object>>().FirstOrDefault(c => string.Equals(Q.S(c, "name").Trim(), Q.S(main, "name").Trim(), StringComparison.OrdinalIgnoreCase));
        if (main == null && cards.Count > 0) card = cards[0] as Dictionary<string, object>;
        if (card != null) { var cs = card.ContainsKey("s") ? card["s"] as Dictionary<string, object> : null; s.Gpu = num(cs, "19"); s.GpuTemp = num(cs, "8"); if (s.Gpu < 0 && main != null) s.Gpu = num(main, "pct3d"); s.GpuName = Q.S(card, "name"); }
        else if (main != null) { s.Gpu = num(main, "pct") >= 0 ? num(main, "pct") : num(main, "pct3d"); s.GpuTemp = num(main, "temp"); s.GpuName = Q.S(main, "name"); }
        if (main != null) { var vu = num(main, "vramUsed") >= 0 ? num(main, "vramUsed") : num(main, "dedUsed"); var vt = num(main, "vramTotal") >= 0 ? num(main, "vramTotal") : num(main, "ded"); s.VramUsed = (long)vu; s.VramTotal = (long)vt; }
        s.GpuName = System.Text.RegularExpressions.Regex.Replace(s.GpuName ?? "", @"^\s*(AMD|NVIDIA|Intel(\(R\))?)\s+", "").Trim();
        var chip = cards.Cast<Dictionary<string, object>>().FirstOrDefault(c => c != card && c.ContainsKey("s") && (c["s"] as Dictionary<string, object>) != null && ((Dictionary<string, object>)c["s"]).ContainsKey("29"));
        if (chip != null) s.CpuTemp = num((Dictionary<string, object>)chip["s"], "29");
        if (s.CpuTemp < 0) s.CpuTemp = LhmTemp();
        if (s.Gpu >= 0) { s.GpuHist.Add((float)s.Gpu); while (s.GpuHist.Count > 60) s.GpuHist.RemoveAt(0); }
    }
    /// LibreHardwareMonitor's local page, when it runs (as the desktop's own numbers use it): the processor's hottest reading.
    static double LhmTemp() {
        try {
            var r = (System.Net.HttpWebRequest)System.Net.WebRequest.Create("http://127.0.0.1:8085/data.json"); r.Timeout = 250; r.ReadWriteTimeout = 250; r.Proxy = null;
            using (var w = r.GetResponse()) using (var sr = new StreamReader(w.GetResponseStream())) { var t = sr.ReadToEnd(); double best = -1; foreach (System.Text.RegularExpressions.Match m in System.Text.RegularExpressions.Regex.Matches(t, "\"Text\"\\s*:\\s*\"(Tctl|Tdie|CPU Package|Core \\(T)[^\"]*\"[^}]*?\"Value\"\\s*:\\s*\"(-?[\\d.,]+)\\s*°C\"")) { double v; if (double.TryParse(m.Groups[2].Value.Replace(',', '.'), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out v)) best = Math.Max(best, v); } return best; }
        } catch { return -1; }
    }
}

/// Frames a second: how many new pictures of the game's window Windows.Graphics.Capture hands over each second (ffmpeg's gfxcapture;
/// the frames stay on the graphics card and are dropped at once). Only while the Game Bar is open.
class GbFps {
    Process p; readonly List<KeyValuePair<long, long>> seen = new List<KeyValuePair<long, long>>(); public string Note = ""; public bool NoGpu; DateTime born = DateTime.UtcNow;
    public bool Alive { get { try { return p != null && !p.HasExited; } catch { return false; } } }
    public static GbFps Start(string ff, IntPtr hwnd) {
        var f = new GbFps();
        try {
            f.p = new Process { StartInfo = new ProcessStartInfo(ff, "-hide_banner -loglevel error -nostats -f lavfi -i gfxcapture=hwnd=" + hwnd.ToInt64() + ":max_framerate=1000:capture_cursor=0 -fps_mode passthrough -f null - -progress pipe:1 -stats_period 0.5") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true } };
            f.p.OutputDataReceived += (o, a) => { var l = a.Data; if (l == null || !l.StartsWith("frame=")) return; long n; if (long.TryParse(l.Substring(6).Trim(), out n)) lock (f.seen) { f.seen.Add(new KeyValuePair<long, long>(GameBar.Clock.ElapsedMilliseconds, n)); if (f.seen.Count > 20) f.seen.RemoveAt(0); } };
            f.p.ErrorDataReceived += (o, a) => { if (string.IsNullOrEmpty(a.Data)) return; if (GbClip.NoGpu(a.Data) != null) { f.Note = "no graphics card for capture here (a virtual PC?)"; f.NoGpu = true; } else if (!f.NoGpu) f.Note = "the game's window can't be counted"; };
            f.p.Start(); f.p.BeginOutputReadLine(); f.p.BeginErrorReadLine(); try { f.p.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { }
        } catch (Exception x) { f.Note = "ffmpeg would not start"; Core.Log("gamebar fps: " + x.Message); }
        return f;
    }
    /// Frames over the last second or so; -1 until two counts have come.
    public double Rate() {
        lock (seen) {
            if (seen.Count < 2) { if (!Alive && (DateTime.UtcNow - born).TotalSeconds > 2 && Note == "") Note = "the game's window can't be counted"; return -1; }
            var last = seen[seen.Count - 1]; var first = seen.LastOrDefault(x => last.Key - x.Key >= 900); if (first.Key == 0 && first.Value == 0) first = seen[0];
            var ms = last.Key - first.Key; return ms <= 0 ? -1 : (last.Value - first.Value) * 1000.0 / ms;
        }
    }
    public void Stop() { try { if (p != null && !p.HasExited) p.Kill(); } catch { } try { if (p != null) p.Dispose(); } catch { } }
}

/// One clip: ffmpeg from a source (the game's window, or for checks a made-up picture) into the chosen encoder, stopped by "q" (so the
/// file is finished properly) or at its time limit.
class GbClip {
    /// Graphics cards' own encoders first, then Windows' own (Media Foundation), then the processor.
    public static readonly string[] Candidates = { "h264_nvenc", "h264_amf", "h264_qsv", "h264_mf", "libx264" };
    Process p; readonly Stopwatch watch = new Stopwatch(); public string Path = "", Used = ""; public bool Ended; string err = "";
    public bool Running { get { try { return p != null && !p.HasExited; } catch { return false; } } }
    public double Seconds { get { return watch.Elapsed.TotalSeconds; } }
    /// Whether an encoder really works here: a 0.3 s encode of a made-up picture (a listed encoder can still lack the hardware).
    public static bool Works(string ff, string enc) {
        try { using (var p = Process.Start(new ProcessStartInfo(ff, "-hide_banner -loglevel error -f lavfi -i testsrc2=size=640x360:rate=30 -t 0.3 -pix_fmt yuv420p -c:v " + enc + " -f null -") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardError = true })) { try { p.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { } p.StandardError.ReadToEnd(); if (!p.WaitForExit(8000)) { try { p.Kill(); } catch { } return false; } return p.ExitCode == 0; } }
        catch { return false; }
    }
    /// The encoder's own settings: good quality at a size that suits clips, quick enough never to fall behind.
    static string Opts(string enc) {
        switch (enc) {
            case "h264_nvenc": return "-preset p4 -rc vbr -cq 21 -b:v 0";
            case "h264_amf": return "-quality speed -rc cqp -qp_i 20 -qp_p 22";
            case "h264_qsv": return "-preset veryfast -global_quality 23";
            case "h264_mf": return "-b:v 16M -rate_control quality";
            default: return "-preset veryfast -crf 22";
        }
    }
    /// Starts it; answers why not, or null. The frames stay on the graphics card for NVIDIA's and AMD's encoders; otherwise (or when that
    /// fails) they are brought over first. made: a made-up picture (checks), already in the computer's memory.
    public string Start(string ff, string source, string file, string enc, int limit, bool made = false) {
        Path = file; var tries = new List<KeyValuePair<string, bool>>();
        if (!made && (enc == "h264_nvenc" || enc == "h264_amf")) tries.Add(new KeyValuePair<string, bool>(enc, true));
        tries.Add(new KeyValuePair<string, bool>(enc, false)); if (enc != "libx264") tries.Add(new KeyValuePair<string, bool>("libx264", false));
        foreach (var t in tries) {
            var vf = t.Value ? "" : made ? "-vf \"scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p\"" : "-vf \"hwdownload,format=bgra,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p\"";
            var args = "-hide_banner -loglevel error " + (made ? "-re " /* a made-up picture comes as fast as it can be made: paced like a real one */ : "") + "-f lavfi -i " + source + " -t " + limit + " -fps_mode cfr -r 60 " + vf + " -c:v " + t.Key + " " + Opts(t.Key) + " -movflags +faststart -y \"" + file + "\"";
            try {
                var e = new StringBuilder(); p = new Process { StartInfo = new ProcessStartInfo(ff, args) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardError = true }, EnableRaisingEvents = true };
                p.ErrorDataReceived += (o, a) => { if (a.Data != null) lock (e) e.AppendLine(a.Data); }; p.Exited += (o, a) => { watch.Stop(); Ended = true; };
                p.Start(); p.BeginErrorReadLine(); try { p.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { } watch.Restart(); Ended = false;
                if (!p.WaitForExit(1500)) { Used = t.Key + (t.Value ? " (frames stay on the card)" : ""); return null; } /* still going after a moment: it works */
                lock (e) err = e.ToString().Trim(); try { File.Delete(file); } catch { }
            } catch (Exception x) { err = x.Message; }
        }
        p = null; var plain = NoGpu(err); if (plain != null) return plain;
        return "The clip would not start: " + (err.Length > 200 ? err.Substring(0, 200) : err);
    }
    /// ffmpeg's own words when Windows gives it no graphics card to capture with (Direct3D 11 can't be made: 0x8007000e, "out of memory"),
    /// as on a virtual PC such as Windows Sandbox, whose stand-in graphics can't do it: said plainly, or null when that isn't it.
    public const string NO_GPU = "Clips and frame counts need the graphics card, and Windows would not give one to the capture here (Direct3D could not start). That happens on a virtual PC such as Windows Sandbox; on a PC with its own graphics card it works.";
    public static string NoGpu(string err) { if (string.IsNullOrEmpty(err)) return null; return System.Text.RegularExpressions.Regex.IsMatch(err, @"Failed to create (Direct3D|D3D11VA) device|8007000e|8887a005|887a0004", System.Text.RegularExpressions.RegexOptions.IgnoreCase) ? NO_GPU : null; }
    /// "q" asks ffmpeg to finish the file; ended outright if it doesn't within 6 s.
    public void Stop() {
        if (p == null) return; try { if (!p.HasExited) { p.StandardInput.Write("q"); p.StandardInput.Flush(); if (!p.WaitForExit(6000)) p.Kill(); } } catch { }
        watch.Stop(); Ended = false; try { p.Dispose(); } catch { } p = null;
    }
    /// For checks: what ffprobe (beside ffmpeg) says the clip is.
    public static object Probe(string ff, string file) {
        var fp = System.IO.Path.Combine(System.IO.Path.GetDirectoryName(ff), "ffprobe.exe"); if (!File.Exists(fp) || !File.Exists(file)) return null;
        try { using (var p = Process.Start(new ProcessStartInfo(fp, "-v error -select_streams v:0 -show_entries stream=codec_name,width,height,avg_frame_rate:format=duration -of json \"" + file + "\"") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true })) { var t = p.StandardOutput.ReadToEnd(); p.WaitForExit(5000); return Core.Json.DeserializeObject(t); } }
        catch { return null; }
    }
}
