// The power menu without Start: sleep, hibernate, shut down, restart, sign out, lock, switch user, and "Update and restart" /
// "Update and shut down" when Windows Update is waiting for one.
//
//   power.options               -> what can be done here now, in Start's order (menu: power button; account: your picture's menu)
//   power.do {action, dry?}     action: sleep, hibernate, shutdown, restart, update-shutdown, update-restart, signout, lock, switchuser
//                               dry: true only says what it would do. In test mode it is always dry: checks never power anything.
//
// Whether an update waits: Windows Update's own "restart needed" answer (the documented Microsoft.Update.SystemInfo
// RebootRequired), its RebootRequired registry key, and the update orchestrator's ShutdownFlyoutOptions value, which is what
// Start's power button reads to decide whether to show the update items. Any one of them is enough. The update items do
// what Start does: a restart or shut down that asks Windows to install the waiting updates first (InitiateShutdown with
// SHUTDOWN_INSTALL_UPDATES).
using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Win32;
using A = AppsNative;

class PowerMenu : IShellPart {
    public string Name { get { return "power"; } }
    ShellContext ctx;
    public void Start(ShellContext c) { ctx = c; Me = this; }
    /// For other parts (UpdateNag.cs: "Restart tonight"): the same as power.do, on the desktop's thread.
    public static PowerMenu Me;
    public object Run(string action, bool dry) { return Act(action, ctx.Test || dry); }
    public void Stop() { }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        if (what == "power.options") { answer = Options(); return true; }
        if (what == "power.do") { answer = Act(Q.S(q, "action"), ctx.Test || Q.B(q, "dry")); return true; }
        return false;
    }

    static int Reg(RegistryHive hive, string key, string name, int otherwise) {
        try { using (var b = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64)) using (var k = b.OpenSubKey(key)) { var v = k == null ? null : k.GetValue(name); return v is int ? (int)v : otherwise; } } catch { return otherwise; }
    }
    static bool Policy(string where, string name) { var k = @"Software\Microsoft\Windows\CurrentVersion\Policies\" + where; return Reg(RegistryHive.CurrentUser, k, name, 0) == 1 || Reg(RegistryHive.LocalMachine, k, name, 0) == 1; }
    static bool HasKey(string key) { try { using (var b = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)) using (var k = b.OpenSubKey(key)) return k != null; } catch { return false; } }

    public class Update { public bool pending, wua, rebootKey; public int flyout; public bool servicing; public List<string> from = new List<string>(); }

    /// Is Windows Update waiting for a restart? Reads only.
    public static Update Updates() {
        var u = new Update();
        u.flyout = Reg(RegistryHive.LocalMachine, @"SOFTWARE\Microsoft\WindowsUpdate\Orchestrator", "ShutdownFlyoutOptions", 0);
        if (u.flyout != 0) u.from.Add("orchestrator ShutdownFlyoutOptions=" + u.flyout);
        u.rebootKey = HasKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired"); if (u.rebootKey) u.from.Add("Auto Update\\RebootRequired");
        try { dynamic si = Activator.CreateInstance(Type.GetTypeFromProgID("Microsoft.Update.SystemInfo")); u.wua = (bool)si.RebootRequired; if (u.wua) u.from.Add("Windows Update RebootRequired"); } catch { }
        u.servicing = HasKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending"); /* a restart finishes some Windows change; Start shows no update item for it */
        u.pending = u.flyout != 0 || u.rebootKey || u.wua;
        return u;
    }

    public static Dictionary<string, object> Options() {
        A.SYSTEM_POWER_CAPABILITIES caps; var known = A.GetPwrCapabilities(out caps);
        var noClose = Policy("Explorer", "NoClose");
        const string FLY = @"SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\FlyoutMenuSettings";
        var modern = known && caps.AoAc;
        var sleepCan = !noClose && known && (caps.SystemS1 || caps.SystemS2 || caps.SystemS3 || caps.AoAc);
        var hibCan = !noClose && known && caps.SystemS4 && caps.HiberFilePresent;
        var sleepShown = sleepCan && Reg(RegistryHive.LocalMachine, FLY, "ShowSleepOption", 1) != 0;
        var hibShown = hibCan && Reg(RegistryHive.LocalMachine, FLY, "ShowHibernateOption", 0) != 0;
        var lockCan = !Policy("System", "DisableLockWorkstation"); var lockShown = lockCan && Reg(RegistryHive.LocalMachine, FLY, "ShowLockOption", 1) != 0;
        var switchCan = Reg(RegistryHive.LocalMachine, @"SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System", "HideFastUserSwitching", 0) != 1;
        var signoutCan = !Policy("Explorer", "StartMenuLogOff");
        var fast = hibCan && Reg(RegistryHive.LocalMachine, @"SYSTEM\CurrentControlSet\Control\Session Manager\Power", "HiberbootEnabled", 0) == 1;
        var restartApps = Reg(RegistryHive.CurrentUser, @"Software\Microsoft\Windows NT\CurrentVersion\Winlogon", "RestartApps", 0) == 1;
        var u = Updates();

        var menu = new List<object>();
        if (sleepShown) menu.Add(new { action = "sleep", label = "Sleep" });
        if (hibShown) menu.Add(new { action = "hibernate", label = "Hibernate" });
        if (!noClose && u.pending) menu.Add(new { action = "update-shutdown", label = "Update and shut down" });
        if (!noClose) menu.Add(new { action = "shutdown", label = "Shut down" });
        if (!noClose && u.pending) menu.Add(new { action = "update-restart", label = "Update and restart" });
        if (!noClose) menu.Add(new { action = "restart", label = "Restart" });
        var account = new List<object>();
        if (lockShown) account.Add(new { action = "lock", label = "Lock" });
        if (signoutCan) account.Add(new { action = "signout", label = "Sign out" });
        if (switchCan) account.Add(new { action = "switchuser", label = "Switch user" });

        return new Dictionary<string, object> {
            { "menu", menu }, { "account", account },
            { "sleep", new { can = sleepCan, shown = sleepShown, how = modern ? "modern standby" : "sleep" } },
            { "hibernate", new { can = hibCan, shown = hibShown } },
            { "shutdown", new { can = !noClose, fastStartup = fast } }, { "restart", new { can = !noClose, restartApps } },
            { "lock", new { can = lockCan, shown = lockShown } }, { "signout", new { can = signoutCan } }, { "switchuser", new { can = switchCan } },
            { "update", new { u.pending, restart = u.pending && !noClose, shutdown = u.pending && !noClose, u.from, u.servicing, how = "Windows Update RebootRequired, its registry key, and the orchestrator's ShutdownFlyoutOptions (what Start reads)" } },
        };
    }

    static readonly string[] ACTIONS = { "sleep", "hibernate", "shutdown", "restart", "update-shutdown", "update-restart", "signout", "lock", "switchuser" };
    const uint REASON = A.SHTDN_REASON_FLAG_PLANNED | A.SHTDN_REASON_MAJOR_OTHER | A.SHTDN_REASON_MINOR_OTHER;

    /// Works out the Windows call for an action and, unless dry, makes it.
    object Act(string action, bool dry) {
        action = (action ?? "").Trim().ToLowerInvariant();
        if (!ACTIONS.Contains(action)) throw new InvalidOperationException("unknown power action \"" + action + "\" (one of: " + string.Join(", ", ACTIONS) + ")");
        var o = Options(); Func<string, bool> can = k => (bool)o[k].GetType().GetProperty("can").GetValue(o[k]);
        var key = action.StartsWith("update-") ? action.Substring(7) : action;
        if (!can(key)) throw new InvalidOperationException(action == "hibernate" ? "Hibernate is not switched on for this PC." : action == "sleep" && !Policy("Explorer", "NoClose") ? "This PC can't sleep (Windows has no sleep state for it)." : "\"" + action + "\" is not allowed on this PC.");
        var sd = (dynamic)o["shutdown"]; var rs = (dynamic)o["restart"]; var up = (dynamic)o["update"];
        uint flags = 0; string call;
        switch (action) {
            case "sleep": call = (string)((dynamic)o["sleep"]).how == "modern standby" ? "screen off (modern standby sleeps)" : "SetSuspendState(sleep)"; break;
            case "hibernate": call = "SetSuspendState(hibernate)"; break;
            case "shutdown": flags = A.SHUTDOWN_POWEROFF | ((bool)sd.fastStartup ? A.SHUTDOWN_HYBRID : 0) | ((bool)rs.restartApps ? A.SHUTDOWN_RESTARTAPPS : 0); call = "InitiateShutdown"; break;
            case "restart": flags = A.SHUTDOWN_RESTART | ((bool)rs.restartApps ? A.SHUTDOWN_RESTARTAPPS : 0); call = "InitiateShutdown"; break;
            case "update-shutdown": flags = A.SHUTDOWN_POWEROFF | A.SHUTDOWN_INSTALL_UPDATES | ((bool)rs.restartApps ? A.SHUTDOWN_RESTARTAPPS : 0); call = "InitiateShutdown"; break; /* never the fast-startup kind: updates need a full shut down */
            case "update-restart": flags = A.SHUTDOWN_RESTART | A.SHUTDOWN_INSTALL_UPDATES | ((bool)rs.restartApps ? A.SHUTDOWN_RESTARTAPPS : 0); call = "InitiateShutdown"; break;
            case "signout": call = "ExitWindowsEx(sign out)"; break;
            case "lock": call = "LockWorkStation"; break;
            default: call = "WTSDisconnectSession(this session)"; break; /* switch user: this session stays signed in, the sign-in screen shows */
        }
        var would = new Dictionary<string, object> { { "action", action }, { "call", call }, { "flags", flags == 0 ? null : "0x" + flags.ToString("X") }, { "updates", action.StartsWith("update-") ? (bool)up.pending : (bool?)null } };
        if (dry) { would["dry"] = true; would["done"] = false; return would; }

        Core.Log("power: " + action + " (" + call + (flags != 0 ? " 0x" + flags.ToString("X") : "") + ")");
        bool ok; int err = 0;
        switch (action) {
            case "sleep":
                if ((string)((dynamic)o["sleep"]).how == "modern standby") ok = N.PostMessage(ctx.Hook.Handle, N.WM_SYSCOMMAND, (IntPtr)0xF170 /* SC_MONITORPOWER */, (IntPtr)2);
                else ok = A.SetSuspendState(false, false, false);
                break;
            case "hibernate": ok = A.SetSuspendState(true, false, false); break;
            case "signout": ok = A.ExitWindowsEx(A.EWX_LOGOFF, REASON); break;
            case "lock": ok = A.LockWorkStation(); break;
            case "switchuser": ok = A.WTSDisconnectSession(IntPtr.Zero, -1, false); break;
            default: A.AllowShutdown(); var r = A.InitiateShutdown(null, null, 0, flags, REASON); ok = r == 0; err = (int)r; break;
        }
        if (!ok && err == 0) err = System.Runtime.InteropServices.Marshal.GetLastWin32Error();
        would["dry"] = false; would["done"] = ok; if (!ok) would["error"] = new System.ComponentModel.Win32Exception(err).Message;
        return would;
    }
}
