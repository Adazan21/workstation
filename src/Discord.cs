// Discord is the person's own Discord app. The desktop never shows Discord itself any more: there is no web Discord inside it, no Discord
// sign-in of its own, and Tiffany neither reads nor drafts Discord messages. Every way in (the bar's Discord key, game mode's Discord button,
// "Tiffany, open Discord", Settings, the setup, the island's pill) asks the window ({t:'discord', on}), and the window brings the Discord app's
// own window forward, or starts the app if it is not running (Workstation.cs, UseDiscord). In the whole-desktop edition the shell core starts it,
// as it starts every app (apps.launch, Apps.cs), by its Start menu entry; alongside Explorer, Windows does.
// The Discord desktop app installs for the one person, under %LOCALAPPDATA%\Discord: Update.exe is its launcher ("Update.exe --processStart
// Discord.exe" is what its Start menu entry runs), and the real Discord.exe sits in a folder of its version beside it. PTB and Canary live in
// DiscordPTB and DiscordCanary the same way, and count when the usual one is not there.
// Not installed: the page is told ({t:'discord.missing', url}) and offers Discord's download page in the desktop's browser.
// The island's call card reads Discord through Discord's own official local connection to the app; that is the island's, not here.
// What the old web Discord kept (its sign-in and storage, in the "discord" profile under data\browser) is left on disk as it is: it is the person's.
using System; using System.Collections.Generic; using System.Diagnostics; using System.IO;
static class DiscordApp {
    public const string Download = "https://discord.com/download";
    /// each kind: its folder under %LOCALAPPDATA%, its program, and its Start menu entry (under Programs\Discord Inc)
    static readonly string[][] Kinds = { new[] { "Discord", "Discord.exe", "Discord" }, new[] { "DiscordPTB", "DiscordPTB.exe", "Discord PTB" }, new[] { "DiscordCanary", "DiscordCanary.exe", "Discord Canary" } };
    /// How to start it: { what to run, its arguments }. The Start menu entry when it is there (what the launcher itself starts), else Discord's own
    /// launcher with --processStart. null: Discord is not installed for this person. local and roaming: %LOCALAPPDATA% and %APPDATA%.
    public static string[] Start(string local, string roaming) {
        if (string.IsNullOrEmpty(local)) return null;
        foreach (var k in Kinds) {
            var update = Path.Combine(local, k[0], "Update.exe"); if (!File.Exists(update)) continue;
            var entry = string.IsNullOrEmpty(roaming) ? null : Path.Combine(roaming, "Microsoft", "Windows", "Start Menu", "Programs", "Discord Inc", k[2] + ".lnk");
            return entry != null && File.Exists(entry) ? new[] { entry, "" } : new[] { update, "--processStart " + k[1] };
        }
        return null;
    }
    public static string[] Start() { return Start(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData)); }
    /// What the whole-desktop edition asks the shell core: start it by its Start menu entry (or by its launcher and arguments), as the launcher does.
    public static Dictionary<string, object> Ask(string[] how) {
        var q = new Dictionary<string, object> { { "id", "discord.open" }, { "do", "apps.launch" }, { "path", how[0] } }; if (!string.IsNullOrEmpty(how[1])) q["args"] = how[1]; return q;
    }
    /// Discord's programs that are running now (the app runs several; only one has the window).
    static List<Process> Running() {
        var l = new List<Process>(); foreach (var k in Kinds) try { l.AddRange(Process.GetProcessesByName(Path.GetFileNameWithoutExtension(k[1]))); } catch { } return l;
    }
    public static bool IsRunning() { var l = Running(); var any = l.Count > 0; foreach (var p in l) p.Dispose(); return any; }
    /// Its main window if it shows one (minimised counts), else zero: closed to the tray, still starting, or not running.
    public static IntPtr Window() {
        var h = IntPtr.Zero; foreach (var p in Running()) { try { if (h == IntPtr.Zero && p.MainWindowHandle != IntPtr.Zero) h = p.MainWindowHandle; } catch { } p.Dispose(); } return h;
    }
}
