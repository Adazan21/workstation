// Hands-free control, the sound part: takes the microphone, passes it to the listener (app/ear), and speaks the answers.
// Sound never touches the disk and never leaves this PC. What the words mean is worked out in app/live.mjs.
using System; using System.Diagnostics; using System.IO; using System.Runtime.InteropServices; using System.Speech.Synthesis; using System.Text; using System.Threading;

class Voice : IDisposable {
    delegate void WaveProc(IntPtr h, uint m, IntPtr i, IntPtr a, IntPtr b);
    [StructLayout(LayoutKind.Sequential, Pack = 2)] struct FORMAT { public ushort tag, channels; public uint rate, bytes; public ushort align, bits, extra; }
    [StructLayout(LayoutKind.Sequential)] struct HEADER { public IntPtr data; public uint size, got; public IntPtr user; public uint flags, loops; public IntPtr next, more; }
    [DllImport("winmm.dll")] static extern int waveInOpen(out IntPtr h, uint id, ref FORMAT f, IntPtr ready, IntPtr user, uint flags);
    [DllImport("winmm.dll")] static extern int waveInPrepareHeader(IntPtr h, IntPtr b, int n);
    [DllImport("winmm.dll")] static extern int waveInUnprepareHeader(IntPtr h, IntPtr b, int n);
    [DllImport("winmm.dll")] static extern int waveInAddBuffer(IntPtr h, IntPtr b, int n);
    [DllImport("winmm.dll")] static extern int waveInStart(IntPtr h);
    [DllImport("winmm.dll")] static extern int waveInReset(IntPtr h);
    [DllImport("winmm.dll")] static extern int waveInClose(IntPtr h);
    [DllImport("winmm.dll")] static extern uint waveInGetNumDevs();
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct CAPS { public ushort mid, pid; public uint driver; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string name; public uint formats; public ushort channels, reserved; }
    [DllImport("winmm.dll", CharSet = CharSet.Unicode)] static extern int waveInGetDevCapsW(UIntPtr id, ref CAPS c, uint size);
    /// the microphones Windows has, by name (as the setup and Settings show them)
    public static string[] Mics() { var n = waveInGetNumDevs(); var l = new System.Collections.Generic.List<string>(); for (uint i = 0; i < n; i++) { var c = new CAPS(); if (waveInGetDevCapsW((UIntPtr)i, ref c, (uint)Marshal.SizeOf(typeof(CAPS))) == 0 && !string.IsNullOrEmpty(c.name)) l.Add(c.name); } return l.ToArray(); }
    /// the microphone chosen by name; none (or one no longer there) means Windows' default
    public static string Chosen;
    static uint MicId() { if (string.IsNullOrEmpty(Chosen)) return 0xFFFFFFFF; var l = Mics(); for (int i = 0; i < l.Length; i++) if (l[i] == Chosen) return (uint)i; for (int i = 0; i < l.Length; i++) if (l[i].StartsWith(Chosen) || Chosen.StartsWith(l[i])) return (uint)i; return 0xFFFFFFFF; }

    readonly Action<object> say; readonly Action<string> words; readonly string folder, sample;
    readonly SpeechSynthesizer mouth = new SpeechSynthesizer(); Process ear; Thread hear; volatile bool done, speaking, told; long quietUntil;
    /// say: to the screen. words: what the listener heard, on to the engine. sample: a sound file to use instead of the microphone (tests).
    public Voice(Action<object> say, Action<string> words, string folder, string sample) { this.say = say; this.words = words; this.folder = folder; this.sample = sample; mouth.Rate = 1; mouth.SpeakCompleted += (s, a) => { if (a.Cancelled && mouth.State == SynthesizerState.Speaking) return; quietUntil = DateTime.UtcNow.AddMilliseconds(300).Ticks; speaking = false; }; }

    public void Start() {
        if (!File.Exists(Path.Combine(folder, "model", "encoder.onnx"))) throw new FileNotFoundException("The speech model is missing from " + folder);
        // The listener is locked in: it may read its own folder and the downloaded models (data\ear-models), and may not write files, start programs or use
        // the network code it came with. Its careful half runs in a worker thread; sherpa-onnx's own Windows build is allowed only once get-ear.cmd put it there.
        var models = Path.Combine(Directory.GetParent(Path.GetDirectoryName(folder.TrimEnd('\\'))).FullName, "data", "ear-models");
        var native = File.Exists(Path.Combine(folder, "node_modules", "sherpa-onnx-node", "package.json")) ? "--allow-addons " : "";
        var i = new ProcessStartInfo("node", "--experimental-permission --no-warnings --allow-worker " + native + "\"--allow-fs-read=" + folder + "\\*\" \"--allow-fs-read=" + models + "\\*\" \"" + Path.Combine(folder, "ear.js") + "\" \"" + models + "\"") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, StandardOutputEncoding = new UTF8Encoding(false) };
        ear = new Process { StartInfo = i, EnableRaisingEvents = true };
        ear.OutputDataReceived += (s, a) => { if (string.IsNullOrEmpty(a.Data) || done) return; if (a.Data.StartsWith("{\"t\":\"ready\"")) { /* only its own ready, not you saying "ready" */ say(new { t = "ears", ready = true }); return; } if (a.Data.StartsWith("{\"t\":\"")) words("{\"t\":\"ear\",\"w\":\"" + a.Data.Substring(6)); };
        ear.Exited += (s, a) => { if (!done) Fail("Listening stopped. Turn voice on again."); };
        ear.Start(); ear.BeginOutputReadLine(); hear = new Thread(sample == null ? (ThreadStart)Mic : Sample) { IsBackground = true, Priority = ThreadPriority.AboveNormal }; hear.Start();
    }
    void Fail(string why) { if (told || done) return; told = true; say(new { t = "toast", text = why }); say(new { t = "voicedo", kind = "off", text = "" }); }

    const int SIZE = 1280, COUNT = 12; long levelAt;
    void Give(byte[] b, int n) {
        // while it speaks it hears silence, so it never answers itself
        if (speaking || DateTime.UtcNow.Ticks < quietUntil) Array.Clear(b, 0, n); else { double e = 0; for (int k = 0; k + 1 < n; k += 8) { double v = BitConverter.ToInt16(b, k); e += v * v; } var now = DateTime.UtcNow.Ticks; if (now - levelAt > 900000) { levelAt = now; var l = (int)Math.Min(100, Math.Sqrt(e / (n / 8)) / 40); if (l > 2) say(new { t = "level", v = l }); } }
        ear.StandardInput.BaseStream.Write(b, 0, n); ear.StandardInput.BaseStream.Flush();
    }
    void Mic() {
        IntPtr h = IntPtr.Zero; var bufs = new IntPtr[COUNT]; int head = Marshal.SizeOf(typeof(HEADER)); var got = new AutoResetEvent(false);
        try {
            var f = new FORMAT { tag = 1, channels = 1, rate = 16000, bytes = 32000, align = 2, bits = 16 };
            var r = waveInOpen(out h, MicId(), ref f, got.SafeWaitHandle.DangerousGetHandle(), IntPtr.Zero, 0x50000); if (r != 0) { Fail(r == 2 || r == 6 ? "No microphone was found. Plug one in or choose it in Windows sound settings." : "The microphone could not be used (" + r + "). Check Settings, Privacy, Microphone."); return; }
            for (int k = 0; k < COUNT; k++) { bufs[k] = Marshal.AllocHGlobal(head + SIZE); Marshal.StructureToPtr(new HEADER { data = bufs[k] + head, size = SIZE }, bufs[k], false); waveInPrepareHeader(h, bufs[k], head); waveInAddBuffer(h, bufs[k], head); }
            waveInStart(h); var b = new byte[SIZE]; int next = 0, idle = 0;
            while (!done) {
                if (!got.WaitOne(1000)) { if (++idle >= 4) { Fail("The microphone went quiet. It may have been unplugged."); return; } continue; } idle = 0;
                while (!done) { var d = (HEADER)Marshal.PtrToStructure(bufs[next], typeof(HEADER)); if ((d.flags & 1) == 0) break; Marshal.Copy(d.data, b, 0, SIZE); if (d.got > 0) Give(b, (int)d.got); if (waveInAddBuffer(h, bufs[next], head) != 0) { Fail("The microphone was unplugged."); return; } next = (next + 1) % COUNT; }
            }
        } catch (Exception x) { Fail("Listening stopped: " + x.Message); }
        finally { if (h != IntPtr.Zero) { waveInReset(h); foreach (var p in bufs) if (p != IntPtr.Zero) { waveInUnprepareHeader(h, p, head); Marshal.FreeHGlobal(p); } waveInClose(h); } }
    }
    void Sample() { try { var a = File.ReadAllBytes(sample); var b = new byte[SIZE]; var w = Stopwatch.StartNew(); long n = 0; Thread.Sleep(2500); w.Restart(); while (!done) { int at = 44 + (int)Math.Min(int.MaxValue - 9999, n * SIZE), len = Math.Min(SIZE, a.Length - at); Array.Clear(b, 0, SIZE); if (len > 0) Array.Copy(a, at, b, 0, len); Give(b, SIZE); n++; var due = n * 40 - w.ElapsedMilliseconds; if (due > 0) Thread.Sleep((int)due); } } catch (Exception x) { Fail(x.Message); } }

    /// name: one of Windows' voices (Settings, Her voice), or null for the usual one. rate: -10 to 10, from her speed.
    public void Speak(string text, string name = null, int rate = 1) { if (string.IsNullOrWhiteSpace(text)) return; mouth.SpeakAsyncCancelAll(); Pick(mouth, name, rate); speaking = true; mouth.SpeakAsync(text.Length > 300 ? text.Substring(0, 300) : text); }
    public void Hush() { mouth.SpeakAsyncCancelAll(); speaking = false; }
    /// her own voice (Kokoro) plays in the page: while it does, the microphone hears silence, as it does for Windows' voice
    public void Quiet(bool on) { speaking = on; if (!on) quietUntil = DateTime.UtcNow.AddMilliseconds(300).Ticks; }
    /// the voices Windows has, by name, for Settings
    public static string[] Voices() { var l = new System.Collections.Generic.List<string>(); try { using (var s = new SpeechSynthesizer()) foreach (var v in s.GetInstalledVoices()) if (v.Enabled) l.Add(v.VoiceInfo.Name); } catch { } return l.ToArray(); }
    static void Pick(SpeechSynthesizer s, string name, int rate) { s.Rate = Math.Max(-10, Math.Min(10, rate)); if (string.IsNullOrEmpty(name)) return; try { if (s.Voice == null || s.Voice.Name != name) s.SelectVoice(name); } catch { } }
    /// with voice control off there is no listener, but Settings can still play a voice to hear it (Preview)
    static SpeechSynthesizer lone;
    public static void Alone(string text, string name, int rate) { if (string.IsNullOrWhiteSpace(text)) return; if (lone == null) lone = new SpeechSynthesizer(); lone.SpeakAsyncCancelAll(); Pick(lone, name, rate); lone.SpeakAsync(text.Length > 300 ? text.Substring(0, 300) : text); }
    public static void HushAlone() { if (lone != null) lone.SpeakAsyncCancelAll(); }
    public void Dispose() { done = true; try { mouth.SpeakAsyncCancelAll(); mouth.Dispose(); } catch { } try { if (hear != null && hear != Thread.CurrentThread) hear.Join(1500); } catch { } try { if (ear != null) { ear.StandardInput.Close(); if (!ear.WaitForExit(1500)) ear.Kill(); ear.Dispose(); } } catch { } }
}
