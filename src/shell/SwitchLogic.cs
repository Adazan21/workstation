// The window switcher's thinking, with no windows in it, so checks can run it all (Switcher.cs uses it for real, SwitcherView.cs
// draws it):
//   SwitchOrder    the order windows were last used in, newest first (Windows' Alt+Tab order), from the shell hook's "activated"
//   SwitchMachine  what each key means while Alt+Tab or Win+Tab is open: step, glide, switch, cancel, close, search as you type
//   SwitchLayout   where each window's tile goes on the screen, at any screen size and scaling, shrinking to fit when there are many
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;

/// One window in the switcher.
class SwitchItem {
    public long hwnd; public string title = "", app = "", exe = ""; public bool minimized, flashing, closing;
    public SwitchItem Copy() { return (SwitchItem)MemberwiseClone(); }
    /// Whether every word typed is in its title or its app's name (any case).
    public bool Matches(string filter) {
        if (string.IsNullOrEmpty(filter)) return true; var hay = (title + " " + app).ToLowerInvariant();
        return filter.ToLowerInvariant().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries).All(w => hay.Contains(w));
    }
}

/// Newest first. A window used is moved to the front; a closed one is forgotten. Windows never seen used keep the order they
/// were given in (the screen's own front-to-back order), after the ones we have seen.
class SwitchOrder {
    readonly List<long> mru = new List<long>();
    public void Touch(long h) { if (h == 0) return; mru.Remove(h); mru.Insert(0, h); if (mru.Count > 400) mru.RemoveAt(mru.Count - 1); }
    public void Drop(long h) { mru.Remove(h); }
    public List<long> All() { return mru.ToList(); }
    public List<T> Sort<T>(IEnumerable<T> items, Func<T, long> key) {
        var list = items.ToList(); var at = new Dictionary<long, int>(); for (int i = 0; i < mru.Count; i++) at[mru[i]] = i;
        return list.Select((x, i) => new { x, i, k = at.ContainsKey(key(x)) ? at[key(x)] : mru.Count + i }).OrderBy(a => a.k).Select(a => a.x).ToList();
    }
}

/// The keys held when a key arrives.
struct SwitchMods { public bool alt, shift, ctrl, win; }

/// What the keys do while the switcher is open. Key() answers whether the key is ours (kept from the app and from Windows) and
/// adds what should happen to fx: "open", "show", "move", "filter", "switch:<hwnd>", "close:<hwnd>", "cancel", "dummy" (a harmless
/// key goes to the app so a lone Alt doesn't open its menu bar).
///   Alt+Tab        steps to the next window (Shift: back); showing the tiles only once Alt has been held a moment (Delay), so a
///                  quick Alt+Tab just goes back to the last window, as in Windows. Arrows step too, Delete closes the one chosen,
///                  Enter or letting go of Alt switches, Esc cancels.
///   Win+Tab        (Overview) the same tiles, larger, staying open: click or Enter switches, typing finds a window, Esc clears what
///                  was typed and then closes. Ctrl+Alt+Tab opens it too.
/// Over a game running full screen on its own (exclusive), the tiles never show (they would knock it out of full screen): Alt+Tab
/// still steps and switches, unseen.
class SwitchMachine {
    public const int DELAY = 45; /* ms Alt is held after the Tab before the tiles are revealed. Measured in Windows Sandbox (tests\bench, alt-sweep and alt-tap, 1 Jan): the switcher is seen about 35-60 ms after it is revealed there (three or four of the screen's frames), so the wait sets both how soon it is seen and which quick taps can flash it. Windows' own is seen at ~90 ms and flashes on most quick taps (Alt let go 60 ms after the Tab: 5 of 8; 75 ms: 8 of 8). 80 (the wait before) never flashed but was seen at ~140 ms; 20 was seen at ~75 ms but flashed on half of all taps. At 45 it is seen as soon as Windows' own, a tap let go within 45 ms never shows it, and a slower one that does is gone again at once (SwForm.Away: no leaving motion) and flashes less often than Windows' does. The wait costs little more: the switcher is already on the screen at nothing from the Tab, its first picture and its windows' own pictures in place (SwitcherView Prime), so revealing it is one change of alpha */
    public int Wait = DELAY; /* the wait this time (switcher.set wait: the benchmark's sweep); DELAY unless told */
    public string Mode; /* null (closed), "alt" or "overview" */
    public bool Shown, Hidden; public int Sel; public string Filter = ""; public long Started; public int Columns = 1;
    public List<SwitchItem> Items = new List<SwitchItem>();
    public bool Open { get { return Mode != null; } }

    public List<SwitchItem> Visible() { var f = Filter; return Items.Where(i => i.Matches(f)).ToList(); }
    public SwitchItem Chosen() { var v = Visible(); return Sel >= 0 && Sel < v.Count ? v[Sel] : null; }

    /// Opens with the windows newest first. front: the window in front now (when it is the first, Alt+Tab starts on the second).
    public bool Begin(string mode, List<SwitchItem> items, long front, bool back, bool game, long now, List<string> fx) {
        if (mode == "overview" && game) return false; /* nothing pops over an exclusive full-screen game */
        Mode = mode; Items = items ?? new List<SwitchItem>(); Filter = ""; Started = now; Hidden = game; Shown = false;
        int n = Items.Count, first = n > 1 && Items[0].hwnd == front ? 1 : 0;
        Sel = mode == "alt" ? (back ? Math.Max(0, n - 1) : first) : 0;
        fx.Add("open"); if (mode == "overview") { Shown = true; fx.Add("show"); }
        return true;
    }

    static bool Modifier(int vk) { return vk == 0x10 || vk == 0x11 || vk == 0x12 || (vk >= 0xA0 && vk <= 0xA5) || vk == 0x5B || vk == 0x5C || vk == 0x14; }
    static bool AltKey(int vk) { return vk == 0x12 || vk == 0xA4 || vk == 0xA5; }

    /// One key, down or up. Returns true when the key is ours.
    public bool Key(int vk, bool down, SwitchMods m, bool ours, Func<List<SwitchItem>> list, long front, bool game, long now, List<string> fx) {
        if (!Open) {
            if (vk != 0x09 || !down || !m.alt || m.win || !ours) return false;
            if (m.ctrl) { if (!Begin("overview", list(), front, false, game, now, fx)) return false; return true; }
            var items = list(); if (items.Count == 0) return true; /* nothing to switch to: the Tab is still kept from Windows' own */
            Begin("alt", items, front, m.shift, game, now, fx); fx.Add("dummy"); return true;
        }
        if (Mode == "alt") {
            if (AltKey(vk)) { if (!down) Commit(fx); return false; } /* letting go of Alt switches; the Alt itself goes on to the app */
            if (Modifier(vk)) return false;
            if (!down) return true;
            switch (vk) {
                case 0x09: Step(m.shift ? -1 : 1, fx); break;
                case 0x25: Step(-1, fx); See(fx); break; case 0x27: Step(1, fx); See(fx); break;
                case 0x26: Jump(-Columns, fx); See(fx); break; case 0x28: Jump(Columns, fx); See(fx); break;
                case 0x1B: Cancel(fx); break;
                case 0x2E: if (Shown) CloseChosen(fx); break;
                case 0x0D: case 0x20: Commit(fx); break;
            }
            return true;
        }
        /* the overview: Ctrl or Win held means the key is someone else's (Win+Tab again closes it, Ctrl+Shift+Win+E must work) */
        if (Modifier(vk)) return false;
        if ((m.ctrl || m.win) && !(vk == 0x09 && m.alt)) return false;
        if (!down) return true;
        switch (vk) {
            case 0x1B: if (Filter != "") SetFilter("", fx); else Cancel(fx); return true;
            case 0x09: Step(m.shift ? -1 : 1, fx); return true;
            case 0x25: Step(-1, fx); return true; case 0x27: Step(1, fx); return true;
            case 0x26: Jump(-Columns, fx); return true; case 0x28: Jump(Columns, fx); return true;
            case 0x24: Sel = 0; fx.Add("move"); return true; case 0x23: Sel = Math.Max(0, Visible().Count - 1); fx.Add("move"); return true;
            case 0x0D: Commit(fx); return true;
            case 0x2E: CloseChosen(fx); return true;
            case 0x08: if (Filter != "") SetFilter(Filter.Substring(0, Filter.Length - 1), fx); return true;
            case 0x20: if (Filter == "") Commit(fx); else SetFilter(Filter + " ", fx); return true;
        }
        var c = Char(vk, m.shift); if (c != '\0' && Filter.Length < 60) SetFilter(Filter + c, fx);
        return true;
    }
    /// The letter a key types for search: letters, digits (top row and keypad), and - . _ (enough to find any window by its title).
    public static char Char(int vk, bool shift) {
        if (vk >= 0x41 && vk <= 0x5A) return (char)('a' + vk - 0x41);
        if (vk >= 0x30 && vk <= 0x39 && !shift) return (char)('0' + vk - 0x30);
        if (vk >= 0x60 && vk <= 0x69) return (char)('0' + vk - 0x60);
        if (vk == 0xBD || vk == 0x6D) return shift ? '_' : '-'; if (vk == 0xBE || vk == 0x6E) return '.';
        return '\0';
    }

    /// Alt is still held (or not) as time passes: the tiles show once it has been held DELAY ms; let go without our seeing it
    /// (a window of an administrator's app took the keyboard) and it switches anyway.
    public void Tick(long now, bool altHeld, List<string> fx) {
        if (Mode != "alt") return;
        if (!altHeld) { Commit(fx); return; }
        if (!Shown && !Hidden && now - Started >= Wait) { Shown = true; fx.Add("show"); }
    }
    void See(List<string> fx) { if (!Shown && !Hidden) { Shown = true; fx.Add("show"); } } /* an arrow means you want to look */

    public void Step(int d, List<string> fx) { var n = Visible().Count; if (n == 0) return; Sel = ((Sel + d) % n + n) % n; fx.Add("move"); }
    /// Up and down a row. Off the top stays put; down onto a short last row lands on its last tile.
    void Jump(int d, List<string> fx) {
        int n = Visible().Count, c = Math.Max(1, Columns); if (n == 0) return; int t = Sel + d;
        if (t < 0) t = Sel; else if (t >= n) t = Sel / c < (n - 1) / c ? n - 1 : Sel;
        if (t != Sel) { Sel = t; fx.Add("move"); }
    }
    void SetFilter(string f, List<string> fx) { Filter = f; Sel = 0; fx.Add("filter"); }

    public void Commit(List<string> fx) { var c = Chosen(); if (c != null) fx.Add("switch:" + c.hwnd); else fx.Add("cancel"); Reset(); }
    public void Cancel(List<string> fx) { fx.Add("cancel"); Reset(); }
    public void CloseChosen(List<string> fx) { var c = Chosen(); if (c == null || c.closing) return; c.closing = true; fx.Add("close:" + c.hwnd); }
    /// A click on a tile.
    public void Pick(long hwnd, List<string> fx) { var v = Visible(); var i = v.FindIndex(x => x.hwnd == hwnd); if (i < 0) return; Sel = i; Commit(fx); }
    public void CloseOne(long hwnd, List<string> fx) { var c = Items.FirstOrDefault(x => x.hwnd == hwnd); if (c == null || c.closing) return; c.closing = true; fx.Add("close:" + c.hwnd); }
    public void Choose(long hwnd, List<string> fx) { var i = Visible().FindIndex(x => x.hwnd == hwnd); if (i >= 0 && i != Sel) { Sel = i; fx.Add("move"); } }

    /// A window went away (closed from the switcher, or by itself): its tile goes, the choice stays on the same place.
    public void Gone(long hwnd, List<string> fx) {
        var i = Items.FindIndex(x => x.hwnd == hwnd); if (i < 0) return;
        var vi = Visible().FindIndex(x => x.hwnd == hwnd); Items.RemoveAt(i);
        var n = Visible().Count; if (vi >= 0 && vi < Sel) Sel--; if (Sel >= n) Sel = Math.Max(0, n - 1);
        fx.Add("move");
        if (Items.Count == 0) Cancel(fx); /* nothing left to switch to */
    }
    void Reset() { Mode = null; Shown = false; Hidden = false; Filter = ""; }
}

/// Where everything goes, in one screen's own pixels (0,0 is its top left). s: the screen's scaling (1 at 100%, 1.5 at 150%).
class SwitchLayout {
    public RectangleF Panel, Search, Footer; public List<RectangleF> Cards = new List<RectangleF>(), Wells = new List<RectangleF>(), Labels = new List<RectangleF>();
    public int Columns = 1, Rows = 1; public float K = 1, S = 1; public bool Overview;

    /// n tiles in area (the screen's work area, so nothing goes under the bar). Alt+Tab: a piece of glass in the middle, tiles in
    /// rows of at most 86% of the screen's width. Win+Tab: bigger tiles across the screen, a search line above them. Either shrinks the
    /// tiles (to a quarter at the least) until every row fits.
    public static SwitchLayout Lay(int n, RectangleF area, float s, bool overview) {
        var L = new SwitchLayout { S = s, Overview = overview };
        float tw0 = overview ? 344 : 236, th0 = overview ? 214 : 148;
        for (float k = 1; ; k *= 0.93f) {
            float u = s * k, tw = tw0 * u, th = th0 * u, pad = (overview ? 10 : 8) * u, lh = (overview ? 40 : 34) * u, gap = (overview ? 26 : 12) * u, pp = 20 * s;
            float cw = tw + pad * 2, ch = pad + th + lh, foot = overview ? 0 : 34 * s, top = overview ? 76 * s : 0;
            float maxW = area.Width * (overview ? 0.92f : 0.86f) - (overview ? 0 : pp * 2), maxH = area.Height * (overview ? 0.9f : 0.82f) - (overview ? top : pp * 2 + foot);
            int cols = Math.Max(1, Math.Min(Math.Max(1, n), (int)((maxW + gap) / (cw + gap)))); int rows = (int)Math.Ceiling(Math.Max(1, n) / (double)cols);
            float gridW = cols * cw + (cols - 1) * gap, gridH = rows * ch + (rows - 1) * gap;
            if (gridH > maxH && k > 0.25f) continue;
            L.K = k; L.Columns = cols; L.Rows = rows;
            if (n == 0) { gridW = 380 * s; gridH = 64 * s; }
            float x0 = area.X + (area.Width - gridW) / 2, y0;
            if (overview) {
                var total = top + gridH; y0 = area.Y + Math.Max(24 * s, (area.Height - total) / 2) + top;
                float sw = Math.Min(560 * s, area.Width * 0.6f); L.Search = new RectangleF(area.X + (area.Width - sw) / 2, y0 - top + 4 * s, sw, 46 * s);
                L.Panel = new RectangleF(x0, y0, gridW, gridH);
            } else {
                L.Panel = new RectangleF(x0 - pp, area.Y + (area.Height - gridH - pp * 2 - foot) / 2, gridW + pp * 2, gridH + pp * 2 + foot); y0 = L.Panel.Y + pp;
                L.Footer = new RectangleF(L.Panel.X + pp, L.Panel.Bottom - pp - foot + 4 * s, gridW, foot - 4 * s);
            }
            for (int i = 0; i < n; i++) {
                int r = i / cols, c = i % cols, inRow = r == rows - 1 ? n - r * cols : cols; float rowX = x0 + (gridW - (inRow * cw + (inRow - 1) * gap)) / 2; /* the last row in the middle */
                var card = new RectangleF(rowX + c * (cw + gap), y0 + r * (ch + gap), cw, ch); L.Cards.Add(card);
                L.Wells.Add(new RectangleF(card.X + pad, card.Y + pad, tw, th)); L.Labels.Add(new RectangleF(card.X + pad, card.Y + pad + th, tw, lh));
            }
            return L;
        }
    }

    /// A window's picture inside its well: as big as fits, its own shape kept, in the middle (never bigger than the window itself).
    public static RectangleF Fit(RectangleF well, float w, float h) {
        if (w <= 0 || h <= 0) return well; var k = Math.Min(well.Width / w, well.Height / h);
        float fw = w * k, fh = h * k; return new RectangleF(well.X + (well.Width - fw) / 2, well.Y + (well.Height - fh) / 2, fw, fh);
    }

    /// The tile under a point, or -1; close: whether it is on that tile's × (shown on the chosen tile and under the hand).
    public int Hit(PointF p, out bool close) {
        close = false;
        for (int i = 0; i < Cards.Count; i++) if (Cards[i].Contains(p)) { close = CloseBox(i).Contains(p); return i; }
        return -1;
    }
    public RectangleF CloseBox(int i) { var c = Cards[i]; float pad = (Overview ? 10 : 8) * S * K, lh = (Overview ? 40 : 34) * S * K, d = Math.Min(22 * S * Math.Max(0.8f, K), lh * 0.8f); return new RectangleF(c.Right - pad - d, c.Bottom - lh / 2 - d / 2, d, d); } /* at the end of its title row, never over the window's picture */
}
