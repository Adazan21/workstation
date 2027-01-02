// Windows notes for chats. When one is done or needs you while you are somewhere else (another app in front, a game, the desktop covered), the tray icon shows
// "Tiffany: <chat> is done" or "needs you", and a taskbar button flashes until you look. Clicking either brings the desktop forward with that chat open.
// The engine decides when (app/controls.mjs): at most one per chat per run, and only while Settings > Chats > Notify me when chats finish is on.
// This side only checks that you are not already looking at the desktop.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Windows.Forms;

class Nudge : IDisposable {
    [DllImport("user32")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32")] static extern bool ShowWindowAsync(IntPtr h, int c);
    readonly NotifyIcon tray; readonly Func<bool> looking; readonly Action<string> open; readonly Flasher flash; string chat;
    public Nudge(NotifyIcon tray, Icon icon, Func<bool> looking, Action<string> open) {
        this.tray = tray; this.looking = looking; this.open = open; flash = new Flasher(icon, Go);
        tray.BalloonTipClicked += (s, a) => Go();
    }
    /// {"t":"notify","id","kind":"done"|"needs"|"stuck","title","text"} from the engine
    public void Heard(string line) {
        Dictionary<string, object> q; try { q = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(line); } catch { return; }
        Func<string, string> str = k => q.ContainsKey(k) ? q[k] as string : null; var id = str("id"); if (string.IsNullOrEmpty(id) || looking()) return;
        var title = Cut("Tiffany: " + Cut(str("title") ?? "A chat", 40) + (str("kind") == "done" ? " is done" : " needs you"), 63);
        chat = id; try { tray.ShowBalloonTip(10000, title, Cut(str("text") ?? "Click to open it.", 200), ToolTipIcon.None); } catch { } flash.Start(title);
    }
    /// back at the desktop by yourself: the taskbar stops asking
    public void Tick() { if (flash.On && looking()) { flash.Stop(); chat = null; } }
    void Go() { var id = chat; chat = null; flash.Stop(); if (id != null) open(id); }
    static string Cut(string s, int n) { s = (s ?? "").Replace('\r', ' ').Replace('\n', ' ').Trim(); return s.Length > n ? s.Substring(0, n - 1).TrimEnd() + "…" : s.Length > 0 ? s : " "; }
    public void Dispose() { flash.Dispose(); }

    public static IntPtr Front() { return GetForegroundWindow(); }
    public static uint PidOf(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
    /// "Show desktop" for one screen: every window over it goes down to the taskbar, as Windows+D would, except this program's own,
    /// windows that belong to another (they go with it), tool windows and overlays you click through. Nothing is closed.
    /// apps: this program's windows that are apps of their own (the whole-desktop edition's Files...): they go down like any app's.
    public static void Clear(Rectangle area, IntPtr stop, uint me, Func<IntPtr, bool> apps = null) {
        for (var h = Win.GetTopWindow(IntPtr.Zero); h != IntPtr.Zero && h != stop; h = Win.GetWindow(h, 2)) {
            if (!Win.IsWindowVisible(h) || Win.IsIconic(h) || Win.IsDesktop(h) || Win.GetWindow(h, 4) != IntPtr.Zero || PidOf(h) == me && (apps == null || !apps(h))) continue;
            int ex = Win.GetWindowLong(h, -20), cloaked; if ((ex & (0x80 | 0x20 | 0x08000000)) != 0) continue; // tool, click-through and no-activate windows
            if (Win.DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) continue;
            var c = Win.ClassOf(h); if (c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd") continue;
            Win.RECT r; Win.GetWindowRect(h, out r); if (!area.IntersectsWith(Rectangle.FromLTRB(r.L, r.T, r.R, r.B))) continue;
            ShowWindowAsync(h, 7); // minimised, without handing the keyboard to the next window
        }
    }
}

/// A taskbar button that flashes while a chat waits for you to look. It never shows a window: clicking the button opens the chat on the desktop.
class Flasher : Form {
    [StructLayout(LayoutKind.Sequential)] struct FLASHWINFO { public uint size; public IntPtr hwnd; public uint flags, count, timeout; }
    [DllImport("user32")] static extern bool FlashWindowEx(ref FLASHWINFO f);
    [DllImport("user32")] static extern bool ShowWindow(IntPtr h, int c);
    readonly Action click; bool on;
    public Flasher(Icon icon, Action click) {
        this.click = click; Icon = icon; Text = "Tiffany"; ShowInTaskbar = true; FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false;
        StartPosition = FormStartPosition.Manual; Location = new Point(-32000, -32000); Size = new Size(200, 60); Opacity = 0;
    }
    public bool On { get { return on; } }
    protected override bool ShowWithoutActivation { get { return true; } }
    void Flash(uint flags) { var f = new FLASHWINFO { hwnd = Handle, flags = flags }; f.size = (uint)Marshal.SizeOf(f); FlashWindowEx(ref f); }
    public void Start(string title) { Text = title; ShowWindow(Handle, 7); on = true; Flash(2 | 12); } // its taskbar button only, flashing until clicked
    public void Stop() { if (!on) return; on = false; Flash(0); ShowWindow(Handle, 0); }
    void Fire() { if (on) BeginInvoke(click); }
    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x112 && ((int)m.WParam & 0xFFF0) == 0xF120) { Fire(); return; } // restore: its taskbar button was clicked
        if (m.Msg == 0x06 && ((int)m.WParam & 0xFFFF) != 0) Fire(); // brought forward another way
        if (m.Msg == 0x112 && ((int)m.WParam & 0xFFF0) == 0xF060) { Stop(); return; } // closed from the taskbar: just stop asking
        base.WndProc(ref m);
    }
}
