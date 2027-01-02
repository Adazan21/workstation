// Typing into the app you were in, for the whole-desktop edition's own emoji picker (Win+.), clipboard history (Win+V) and voice typing
// (Win+H). Windows' own panels for those are started by Explorer, so with no Explorer the keys do nothing (tests\sandbox\checks\inputs.ps1);
// Workstation's screen shows its own instead (typing.js, on the bar's window, in front of apps). A panel there takes the keyboard while you
// search it, and gives it back to the app when it closes (src/BarWindow.cs). This part then waits for that app to have the keyboard again
// (bringing it forward itself if it has not), lets go of any Shift, Ctrl, Alt or Win key still held, and types: each character as itself
// (Windows' "unicode" key presses, so any emoji, with its skin tone, arrives whole), Enter and Tab as their keys. Nothing is typed into a
// window that has gone, or when the app never takes the keyboard back.
//   type.text {text, target}     types text into the window target (a window handle; its top-level window must have the keyboard)
//                                -> {typed, ms, keys} or {typed: false, why}. Test mode: {would: "type", target, keys, plan}, nothing typed
//   type.plan {text}             the key presses text becomes, without typing: [{u: code unit} | {vk}] (for checks)
// Clipboard history pastes through Paste (Ctrl+V, the same way), ClipHistory.cs.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

class Typing : IShellPart {
    public string Name { get { return "typing"; } }
    ShellContext ctx;
    public const int MAX = 4000; /* longer text is cut: one pick or one sentence is never this long */
    public void Start(ShellContext c) { ctx = c; }
    public void Stop() { }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        switch (what) {
            case "type.plan": answer = Plan(Q.S(q, "text")).Select(k => k.unicode ? (object)new { u = (int)k.code } : new { vk = (int)k.code }).ToList(); return true;
            case "type.text": {
                var text = Q.S(q, "text"); var target = (IntPtr)Q.L(q, "target"); var plan = Plan(text);
                if (ctx.Test) { answer = new { would = "type", target = target.ToInt64(), keys = plan.Count }; return true; }
                if (plan.Count == 0) { answer = new { typed = false, why = "There was nothing to type." }; return true; }
                answer = Task.Run(() => Into(target, Presses(plan), "type")); return true;
            }
        }
        return false;
    }

    /// One key press to make: a character as itself (unicode), or a key (Enter, Tab).
    public struct Press { public bool unicode; public ushort code; }
    /// What text becomes: every UTF-16 unit as itself (an emoji is two, sent one after the other, which apps join back into one), line
    /// breaks as Enter (\r\n once), tabs as Tab. Other control characters are left out.
    public static List<Press> Plan(string text) {
        var l = new List<Press>(); if (string.IsNullOrEmpty(text)) return l; if (text.Length > MAX) text = text.Substring(0, MAX);
        for (int i = 0; i < text.Length; i++) {
            var c = text[i];
            if (c == '\r') { if (i + 1 < text.Length && text[i + 1] == '\n') i++; l.Add(new Press { code = 0x0D }); }
            else if (c == '\n') l.Add(new Press { code = 0x0D });
            else if (c == '\t') l.Add(new Press { code = 0x09 });
            else if (c < 0x20 || c == 0x7F) continue;
            else l.Add(new Press { unicode = true, code = c });
        }
        return l;
    }

    [StructLayout(LayoutKind.Explicit, Size = 40)] public struct KEYIN { [FieldOffset(0)] public uint type; [FieldOffset(8)] public ushort vk; [FieldOffset(10)] public ushort scan; [FieldOffset(12)] public uint flags; [FieldOffset(16)] public uint time; [FieldOffset(24)] public IntPtr extra; }
    [DllImport("user32")] static extern uint SendInput(uint n, KEYIN[] i, int size);
    [DllImport("user32")] static extern IntPtr GetAncestor(IntPtr h, uint how);
    [DllImport("user32")] static extern short GetAsyncKeyState(int vk);
    const uint MARK = 0x57535459; /* on every key we send, so they can be told from yours */
    static KEYIN Key(ushort vk, bool up) { return new KEYIN { type = 1, vk = vk, flags = up ? 2u : 0u, extra = (IntPtr)(long)MARK }; }
    static KEYIN Unit(ushort u, bool up) { return new KEYIN { type = 1, scan = u, flags = 4u /* KEYEVENTF_UNICODE */ | (up ? 2u : 0u), extra = (IntPtr)(long)MARK }; }
    public static List<KEYIN> Presses(List<Press> plan) { var l = new List<KEYIN>(); foreach (var p in plan) { l.Add(p.unicode ? Unit(p.code, false) : Key(p.code, false)); l.Add(p.unicode ? Unit(p.code, true) : Key(p.code, true)); } return l; }
    public static List<KEYIN> Chord(params ushort[] vks) { var l = vks.Select(v => Key(v, false)).ToList(); l.AddRange(vks.Reverse().Select(v => Key(v, true))); return l; }

    static IntPtr Top(IntPtr h) { if (h == IntPtr.Zero) return h; var t = GetAncestor(h, 2 /* GA_ROOT */); return t == IntPtr.Zero ? h : t; }
    /// Waits (off the desktop's thread) for target's window to have the keyboard, then sends the key presses. A panel on the bar's window
    /// gives the keyboard back as it closes, a moment after it asked for this; if it hasn't by then, the app is brought forward here.
    public static object Into(IntPtr target, List<KEYIN> keys, string what) {
        var top = Top(target); var sw = Stopwatch.StartNew();
        if (top == IntPtr.Zero || !N.IsWindow(top)) return new { typed = false, why = "The app you were in has closed." };
        while (sw.ElapsedMilliseconds < 400 && Top(N.GetForegroundWindow()) != top) Thread.Sleep(10);
        if (Top(N.GetForegroundWindow()) != top) { N.Raise(top); var t = Stopwatch.StartNew(); while (t.ElapsedMilliseconds < 500 && Top(N.GetForegroundWindow()) != top) Thread.Sleep(10); }
        if (Top(N.GetForegroundWindow()) != top) { Core.Log(what + ": the app did not take the keyboard back, nothing typed"); return new { typed = false, why = "The app you were in did not take the keyboard back." }; }
        var all = new List<KEYIN>();
        foreach (var m in new ushort[] { 0xA0, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5, 0x5B, 0x5C }) if ((GetAsyncKeyState(m) & 0x8000) != 0) all.Add(Key(m, true)); /* Shift, Ctrl, Alt or Win still held would change what arrives */
        all.AddRange(keys);
        uint sent = 0; for (int i = 0; i < all.Count; i += 200) { var part = all.Skip(i).Take(200).ToArray(); sent += SendInput((uint)part.Length, part, Marshal.SizeOf(typeof(KEYIN))); } /* in batches: Windows takes a few hundred at once */
        return new { typed = sent == all.Count, ms = sw.ElapsedMilliseconds, keys = keys.Count, why = sent == all.Count ? null : "Windows took only some of the keys (another program may be blocking them)." };
    }
}
