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

    readonly Action<object> say; readonly Action<string> words; readonly string folder, sample;
    readonly SpeechSynthesizer mouth = new SpeechSynthesizer(); Process ear; Thread hear; volatile bool done, speaking, told; long quietUntil;
    /// say: to the screen. words: what the listener heard, on to the engine. sample: a sound file to use instead of the microphone (tests).
    public Voice(Action<object> say, Action<string> words, string folder, string sample) { this.say = say; this.words = words; this.folder = folder; this.sample = sample; mouth.Rate = 1; mouth.SpeakCompleted += (s, a) => { if (a.Cancelled && mouth.State == SynthesizerState.Speaking) return; quietUntil = DateTime.UtcNow.AddMilliseconds(300).Ticks; speaking = false; }; }

    public void Start() {
        if (!File.Exists(Path.Combine(folder, "model", "encoder.onnx"))) throw new FileNotFoundException("The speech model is missing from " + folder);
        // The listener is locked in: it may read its own folder, and may not write files, start programs or use the network code it came with.
        var i = new ProcessStartInfo("node", "--experimental-permission --no-warnings \"--allow-fs-read=" + folder + "\\*\" \"" + Path.Combine(folder, "ear.js") + "\"") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, StandardOutputEncoding = new UTF8Encoding(false) };
        ear = new Process { StartInfo = i, EnableRaisingEvents = true };
        ear.OutputDataReceived += (s, a) => { if (string.IsNullOrEmpty(a.Data) || done) return; if (a.Data.Contains("\"ready\"")) { say(new { t = "ears", ready = true }); return; } if (a.Data.StartsWith("{\"t\":\"")) words("{\"t\":\"ear\",\"w\":\"" + a.Data.Substring(6)); };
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
            var r = waveInOpen(out h, 0xFFFFFFFF, ref f, got.SafeWaitHandle.DangerousGetHandle(), IntPtr.Zero, 0x50000); if (r != 0) { Fail(r == 2 || r == 6 ? "No microphone was found. Plug one in or choose it in Windows sound settings." : "The microphone could not be used (" + r + "). Check Settings, Privacy, Microphone."); return; }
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

    public void Speak(string text) { if (string.IsNullOrWhiteSpace(text)) return; mouth.SpeakAsyncCancelAll(); speaking = true; mouth.SpeakAsync(text.Length > 300 ? text.Substring(0, 300) : text); }
    public void Hush() { mouth.SpeakAsyncCancelAll(); speaking = false; }
    public void Dispose() { done = true; try { mouth.SpeakAsyncCancelAll(); mouth.Dispose(); } catch { } try { if (hear != null && hear != Thread.CurrentThread) hear.Join(1500); } catch { } try { if (ear != null) { ear.StandardInput.Close(); if (!ear.WaitForExit(1500)) ear.Kill(); ear.Dispose(); } } catch { } }
}
