// Windows' Settings app, as Workstation's own pages. Without Explorer, Windows can't show its Settings app at all (it starts and
// never shows a window), so this part answers everything those pages need, and the screen draws them inside its own Settings sheet
// (app/looks/shared/winset.js, the "Windows" tab). It reads Windows' own settings and changes them only when asked.
// In test mode (--test) it never changes anything: every change answers with what it would do ({dry: true, would}).
//
// Requests (pipe, {do: ...}):
//   Display (WinDisplay.cs)
//   win.display                         -> {screens: [{id, number, name, main, builtin, device, x, y, width, height, hz, orientation
//                                          0|90|180|270, scale %, recommendedScale, scales: [%], nativeWidth, nativeHeight,
//                                          hdr: {supported, on}, sizes: [{width, height, hz: [..], native}]}], topology:
//                                          extend|clone|internal|external|unknown, nightLight: {on}, keep: {token, left} | null}
//   win.display.set {screen, width?, height?, hz?, orientation?, scale?, hdr?, main?, place?: left|right|above|below, beside?,
//                    topology?}         -> {done: true, would, keep: {token, seconds} | null}, or in test mode {dry: true, would, works,
//                                          keep}. keep: the screen must ask "keep these changes?"; with no answer in 15 seconds
//                                          everything goes back by itself, as Windows does. seconds (test mode only): a shorter wait.
//   win.display.keep {token, keep}      keep: true keeps the change, false puts it back now -> {kept: true} | {undone: true}
//   events win.display.keep {token, seconds}, win.display.kept {token}, win.display.undone {token, why: asked|no-answer, error?}
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

partial class WinSettings : IShellPart {
    public string Name { get { return "winsettings"; } }
    ShellContext ctx; bool stopped;
    public void Start(ShellContext c) { ctx = c; StartMore(); }
    public void Stop() { stopped = true; if (keepTimer != null) keepTimer.Stop(); StopMore(); }

    public bool Do(string what, Dictionary<string, object> q, out object answer) {
        answer = null;
        if (!what.StartsWith("win.")) return false;
        switch (what) {
            case "win.display": answer = Off(() => DisplayState()); return true;
            case "win.display.set": answer = DisplaySet(q); return true;
            case "win.display.keep": answer = DisplayKeep(Q.S(q, "token"), Q.B(q, "keep")); return true;
        }
        return DoMore(what, q, out answer);
    }

    /// Runs a reading off the desktop's thread (some take a moment), answered when it finishes.
    static Task<object> Off(Func<object> f) { return Task.Run(f); }

    static int? I(Dictionary<string, object> q, string k) {
        if (q == null || !q.ContainsKey(k) || q[k] == null) return null; var o = q[k];
        if (!(o is int || o is long || o is decimal || o is double)) throw new InvalidOperationException(k + " is a number.");
        return (int)Math.Round(Convert.ToDouble(o));
    }
    static bool? Bo(Dictionary<string, object> q, string k) { if (q == null || !q.ContainsKey(k) || q[k] == null) return null; if (!(q[k] is bool)) throw new InvalidOperationException(k + " is true or false."); return (bool)q[k]; }
    static string St(Dictionary<string, object> q, string k) { return q != null && q.ContainsKey(k) && q[k] != null ? Convert.ToString(q[k]) : null; }

    // ---- Display, with "keep these changes?"

    class Pending { public string token; public WinDisplay.Saved before; public DateTime until; }
    Pending pending; System.Windows.Forms.Timer keepTimer; int tokens;

    object DisplayState() {
        var list = WinDisplay.Read(); int i = 0;
        Pending p = pending;
        return new Dictionary<string, object> {
            { "test", ctx.Test }, { "screens", list.Select(s => WinDisplay.Public(s, ++i)).ToList() }, { "topology", WinDisplay.Topology() },
            { "nightLight", NightLight.Section() }, /* the shell's own night light (NightLight.cs) */
            { "keep", p == null ? null : new Dictionary<string, object> { { "token", p.token }, { "left", Math.Max(0, (int)Math.Ceiling((p.until - DateTime.UtcNow).TotalSeconds)) } } },
        };
    }

    object DisplaySet(Dictionary<string, object> q) {
        var c = new WinDisplay.Change {
            screen = St(q, "screen"), width = I(q, "width"), height = I(q, "height"), hz = I(q, "hz"), orientation = I(q, "orientation"), scale = I(q, "scale"),
            main = Bo(q, "main"), hdr = Bo(q, "hdr"), place = St(q, "place"), beside = St(q, "beside"), topology = St(q, "topology"), x = I(q, "x"), y = I(q, "y"),
        };
        var seconds = ctx.Test && I(q, "seconds").HasValue ? Math.Max(1, I(q, "seconds").Value) : 15;
        return Task.Run(() => {
            var all = WinDisplay.Read(); bool needsKeep; var would = WinDisplay.Plan(c, all, out needsKeep);
            if (would.ContainsKey("nothing")) return (object)new Dictionary<string, object> { { "nothing", true }, { "would", would } };
            var before = needsKeep ? WinDisplay.Save() : null;
            if (ctx.Test) {
                string why; var works = WinDisplay.Testable(would, all, out why); /* the driver is asked, nothing changes */
                var d = new Dictionary<string, object> { { "dry", true }, { "would", would }, { "works", works }, { "why", why } };
                if (needsKeep) d["keep"] = ctx.Desk(() => Ask(before, seconds)).Result;
                return d;
            }
            WinDisplay.Apply(would, all);
            var r = new Dictionary<string, object> { { "done", true }, { "would", would } };
            r["keep"] = needsKeep ? ctx.Desk(() => Ask(before, seconds)).Result : null;
            return r;
        });
    }

    /// Starts "keep these changes?". If one is already waiting, its "before" is kept: no answer still goes back to how it all was.
    object Ask(WinDisplay.Saved before, int seconds) {
        if (pending != null) before = pending.before;
        pending = new Pending { token = "k" + (++tokens), before = before, until = DateTime.UtcNow.AddSeconds(seconds) };
        if (keepTimer == null) { keepTimer = new System.Windows.Forms.Timer { Interval = 250 }; keepTimer.Tick += (s, e) => { if (pending != null && DateTime.UtcNow >= pending.until) Undo(pending.token, "no-answer"); }; }
        keepTimer.Start();
        var k = new Dictionary<string, object> { { "token", pending.token }, { "seconds", seconds } };
        ctx.Say("win.display.keep", k); return k;
    }

    object DisplayKeep(string token, bool keep) {
        if (pending == null || pending.token != token) throw new InvalidOperationException("That question has already been answered (or the time ran out).");
        if (keep) { pending = null; keepTimer.Stop(); ctx.Say("win.display.kept", new { token }); return new { kept = true }; }
        return Undo(token, "asked");
    }

    /// Puts the screens back as they were before the unanswered change.
    object Undo(string token, string why) {
        var p = pending; if (p == null || p.token != token) return new { undone = false };
        pending = null; keepTimer.Stop();
        if (ctx.Test) { ctx.Say("win.display.undone", new { token, why, dry = true }); return new { undone = true, dry = true }; }
        return Task.Run(() => {
            string error = null; try { WinDisplay.Restore(p.before); } catch (Exception x) { error = x.Message; Core.Log("display: putting back: " + x); }
            ctx.Post(() => ctx.Say("win.display.undone", new { token, why, error }));
            return (object)new { undone = error == null, error };
        });
    }
}
