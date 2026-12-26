// The hands: opens and moves windows, presses keys, sets the volume, and reads and uses what is on screen through the same
// Windows interface that screen readers use. Takes one JSON request per line, answers each. Decides nothing itself, but refuses
// password boxes, terminals, password managers, Windows security screens and Claude itself when an AI is asking ("ai").
using System; using System.Collections.Generic; using System.Diagnostics; using System.Linq; using System.Runtime.InteropServices; using System.Text; using System.Text.RegularExpressions; using System.Threading; using System.Threading.Tasks; using System.Web.Script.Serialization; using System.Windows.Automation;

static class Hands {
    delegate bool Each(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint f);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] static extern bool LockWorkStation();
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITOR i);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT v, int n);
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] i, int size);
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int l, t, r, b; }
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct MONITOR { public int size; public RECT all, work; public uint flags; }
    [StructLayout(LayoutKind.Sequential)] struct MOUSE { public int dx, dy; public uint data, flags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct KEY { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSE m; [FieldOffset(0)] public KEY k; }
    [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION u; }

    // volume, set exactly rather than by pressing the volume key
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Devices { }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDevices { int no1(); int GetDefaultAudioEndpoint(int flow, int role, out IDevice d); }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDevice { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IVolume { int n1(); int n2(); int n3(); int n4(); int SetMasterVolumeLevelScalar(float v, ref Guid c); int n6(); int GetMasterVolumeLevelScalar(out float v); int n8(); int n9(); int n10(); int n11(); int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid c); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
    static IVolume Sound() { IDevice d; ((IDevices)new Devices()).GetDefaultAudioEndpoint(0, 1, out d); var id = typeof(IVolume).GUID; object o; d.Activate(ref id, 23, IntPtr.Zero, out o); return (IVolume)o; }

    static readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue }; static readonly object door = new object();
    static void Say(object o) { lock (door) { Console.Out.WriteLine(json.Serialize(o)); Console.Out.Flush(); } }
    class No : Exception { public No(string m) : base(m) { } }

    static readonly Dictionary<string, ushort> Vk = new Dictionary<string, ushort> { { "win", 0x5B }, { "alt", 0x12 }, { "ctrl", 0x11 }, { "shift", 0x10 }, { "left", 0x25 }, { "up", 0x26 }, { "right", 0x27 }, { "down", 0x28 }, { "home", 0x24 }, { "end", 0x23 }, { "tab", 9 }, { "enter", 13 }, { "esc", 27 }, { "space", 32 }, { "backspace", 8 }, { "delete", 0x2E }, { "pgup", 0x21 }, { "pgdn", 0x22 }, { "f4", 0x73 }, { "f5", 0x74 }, { "f11", 0x7A }, { "next", 0xB0 }, { "prev", 0xB1 }, { "play", 0xB3 } };
    static INPUT Key(ushort vk, ushort scan, uint flags) { var k = new INPUT { type = 1 }; k.u.k.vk = vk; k.u.k.scan = scan; k.u.k.flags = flags; return k; }
    static void Send(params INPUT[] l) { if (SendInput((uint)l.Length, l, Marshal.SizeOf(typeof(INPUT))) != l.Length) throw new No("Windows did not let that through."); }
    static void Press(string combo) {
        var v = combo.Split('+').Select(k => { if (Vk.ContainsKey(k)) return Vk[k]; if (k.Length == 1 && char.IsLetterOrDigit(k[0])) return (ushort)char.ToUpper(k[0]); throw new No("There is no key called " + k); }).ToArray();
        Func<ushort, uint> ext = k => k >= 0x21 && k <= 0x2E || k == 0x5B || k >= 0xAD ? 1u : 0u; Send(v.Select(k => Key(k, 0, ext(k))).Concat(v.Reverse().Select(k => Key(k, 0, ext(k) | 2))).ToArray());
    }
    static void Type(string t) { foreach (var ch in t) { if (ch == '\r') continue; if (ch == '\n') { Send(Key(0x10, 0, 0), Key(13, 0, 0), Key(13, 0, 2), Key(0x10, 0, 2)); continue; } Send(Key(0, ch, 4), Key(0, ch, 6)); } }
    static void Mouse(uint flags, int data) { var m = new INPUT { type = 0 }; m.u.m.flags = flags; m.u.m.data = unchecked((uint)data); Send(m); }

    // ---- windows
    static string Title(IntPtr h) { var s = new StringBuilder(300); GetWindowText(h, s, 300); return s.ToString(); }
    static string Class(IntPtr h) { var s = new StringBuilder(80); GetClassName(h, s, 80); return s.ToString(); }
    static string Prog(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); try { return Process.GetProcessById((int)p).ProcessName; } catch { return ""; } }
    static bool Real(IntPtr h) { int c; if (!IsWindowVisible(h) || Title(h).Length == 0 || DwmGetWindowAttribute(h, 14, out c, 4) == 0 && c != 0) return false; var k = Class(h); return k != "Progman" && k != "WorkerW" && k != "Shell_TrayWnd" && k != "Shell_SecondaryTrayWnd" && Prog(h) != "Workstation" && Prog(h) != "TextInputHost"; }
    static List<IntPtr> All() { var l = new List<IntPtr>(); EnumWindows((h, x) => { if (Real(h)) l.Add(h); return true; }, IntPtr.Zero); return l; }
    static readonly Regex Private = new Regex("^(WindowsTerminal|OpenConsole|cmd|powershell|powershell_ise|pwsh|conhost|wsl|mintty|regedit|mmc|gpedit|claude|LM Studio|consent|SecHealthUI|SecurityHealth.*|CredentialUIBroker|LogonUI|1Password|Bitwarden|KeePass.*|Dashlane|LastPass)$", RegexOptions.IgnoreCase);
    static void Fit(IntPtr h) { var p = Prog(h); if (p == "" || Private.IsMatch(p)) throw new No("That window (" + (p == "" ? "protected" : p) + ") is off limits to an AI. The person has to do it."); }
    static IntPtr Find(string name) {
        var want = Regex.Replace(name.ToLower(), @"[^\p{L}\p{N}]+", " ").Trim(); if (want == "") return IntPtr.Zero; IntPtr best = IntPtr.Zero; int top = 0;
        foreach (var h in All()) { var t = Regex.Replace(Title(h).ToLower(), @"[^\p{L}\p{N}]+", " ").Trim(); var p = Prog(h).ToLower(); var s = t == want || p == want ? 5 : t.EndsWith(want) || t.StartsWith(want) ? 4 : want.Split(' ').Contains(p) ? 3 : t.Contains(want) ? 2 : 0; if (s > top) { top = s; best = h; } } return best;
    }
    static void Front(IntPtr h) {
        if (IsIconic(h)) ShowWindow(h, 9); uint x; uint a = GetWindowThreadProcessId(GetForegroundWindow(), out x), me = GetCurrentThreadId(); AttachThreadInput(me, a, true); BringWindowToTop(h); SetForegroundWindow(h); AttachThreadInput(me, a, false);
        for (int i = 0; i < 20 && GetForegroundWindow() != h; i++) Thread.Sleep(20); if (GetForegroundWindow() != h) { Send(Key(0x12, 0, 0), Key(0x12, 0, 2)); SetForegroundWindow(h); Thread.Sleep(80); }
    }
    // "it" is whatever is being opened, once it is there, or the window in front
    static HashSet<IntPtr> before; static DateTime opened = DateTime.MinValue; static IntPtr ours;
    static IntPtr It() {
        while (before != null && (DateTime.UtcNow - opened).TotalSeconds < limit) { var f = GetForegroundWindow(); var fresh = All().Where(h => !before.Contains(h)).ToList(); if (fresh.Count > 0) { ours = fresh.Contains(f) ? f : fresh[0]; before = null; Thread.Sleep(250); return ours; } if (f != front0 && Real(f)) { ours = f; before = null; return f; } Thread.Sleep(60); }
        before = null; var w = GetForegroundWindow(); if (Real(w)) return w; if (ours != IntPtr.Zero && Real(ours)) return ours; throw new No("No window is in front to do that to.");
    }
    static IntPtr front0; static int limit = 9; static void Opening(bool site) { limit = site ? 3 : 9; before = new HashSet<IntPtr>(All()); front0 = GetForegroundWindow(); opened = DateTime.UtcNow; }
    static void Win(string what, IntPtr h) {
        if (what == "close") { PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); return; } // a polite close: the program can still ask to save
        if (what == "min") { ShowWindow(h, 6); return; } if (what == "max") { ShowWindow(h, 3); return; } ShowWindow(h, 9); if (what == "restore") return;
        var m = new MONITOR { size = Marshal.SizeOf(typeof(MONITOR)) }; GetMonitorInfo(MonitorFromWindow(h, 2), ref m); int w = (m.work.r - m.work.l) / 2, x = what == "left" ? m.work.l : m.work.l + w; RECT o, i; GetWindowRect(h, out o); if (DwmGetWindowAttribute(h, 9, out i, 16) != 0) i = o;
        SetWindowPos(h, IntPtr.Zero, x - (i.l - o.l), m.work.t - (i.t - o.t), w + (i.l - o.l) + (o.r - i.r), m.work.b - m.work.t + (i.t - o.t) + (o.b - i.b), 0x14); Front(h);
    }

    // ---- reading the screen: a numbered list of what can be used, and the words around it
    class Thing { public AutomationElement e; public string kind, name; public bool secret; }
    static List<Thing> seen = new List<Thing>(); static IntPtr seenIn;
    static readonly Dictionary<int, string> Kinds = new Dictionary<int, string> { { 50000, "button" }, { 50002, "checkbox" }, { 50003, "dropdown" }, { 50004, "box" }, { 50005, "link" }, { 50007, "item" }, { 50011, "menu item" }, { 50013, "radio button" }, { 50015, "slider" }, { 50019, "tab" }, { 50020, "text" }, { 50024, "tree item" }, { 50029, "row" }, { 50030, "document" }, { 50031, "split button" }, { 50035, "column" } };
    static Dictionary<string, object> Look(string name) {
        var h = string.IsNullOrEmpty(name) ? It() : Find(name); if (h == IntPtr.Zero) throw new No("No window is called that. Open: " + string.Join("; ", All().Select(Title).Take(20))); Fit(h); if (GetForegroundWindow() != h) Front(h);
        var c = new CacheRequest { TreeScope = TreeScope.Element, AutomationElementMode = AutomationElementMode.Full }; foreach (var p in new[] { AutomationElement.NameProperty, AutomationElement.ControlTypeProperty, AutomationElement.BoundingRectangleProperty, AutomationElement.IsEnabledProperty, AutomationElement.IsPasswordProperty, AutomationElement.HasKeyboardFocusProperty, AutomationElement.HelpTextProperty, ValuePattern.ValueProperty, TogglePattern.ToggleStateProperty }) c.Add(p);
        var kinds = new OrCondition(Kinds.Keys.Select(k => (Condition)new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.LookupById(k))).ToArray()); var cond = new AndCondition(kinds, new PropertyCondition(AutomationElement.IsOffscreenProperty, false));
        AutomationElementCollection l = null; Exception bad = null; for (int tries = 0; tries < 2; tries++) { var t = Task.Run(() => { try { using (c.Activate()) l = AutomationElement.FromHandle(h).FindAll(TreeScope.Descendants, cond); } catch (Exception x) { bad = x; } }); if (!t.Wait(7000)) throw new No("That window took too long to read."); if (l != null && l.Count > 12) break; if (tries == 0) Thread.Sleep(700); /* browsers only describe a page once somebody asks */ }
        if (l == null) throw new No("That window could not be read. " + (bad == null ? "" : bad.Message));
        var things = new List<Thing>(); var o = new StringBuilder(); var lastText = ""; int used = 0; RECT wr; GetWindowRect(h, out wr);
        foreach (AutomationElement e in l) {
            var k = Kinds[e.Cached.ControlType.Id]; var r = e.Cached.BoundingRectangle; if (r.IsEmpty || r.Width < 2 || r.Height < 2 || r.Right < wr.l || r.Left > wr.r || r.Bottom < wr.t || r.Top > wr.b) continue; var n = Regex.Replace(e.Cached.Name ?? "", @"\s+", " ").Trim(); if (n == "") n = (e.Cached.HelpText ?? "").Trim(); if (n.Length > 140) n = n.Substring(0, 140) + "…";
            if (k == "text") { if (n.Length < 2 || lastText.Contains(n) || o.Length > 9000) continue; lastText = n; o.Append("    " + n + "\n"); continue; } if (used >= 170 || o.Length > 13000) continue; if (n == "" && k != "box" && k != "button" && k != "checkbox" && k != "document" && k != "dropdown" && k != "slider") continue;
            var secret = e.Cached.IsPassword; object v = secret ? null : e.GetCachedPropertyValue(ValuePattern.ValueProperty, true); object g = e.GetCachedPropertyValue(TogglePattern.ToggleStateProperty, true); used++; things.Add(new Thing { e = e, kind = k, name = n, secret = secret }); lastText = n;
            var val = v as string; o.Append("[" + things.Count + "] " + k + (n == "" ? " (no name)" : " \"" + n + "\"") + (secret ? things[things.Count - 1].kind == "box" && Filled(things[things.Count - 1]) ? " (password, already filled in; use sign_in)" : " (password; use sign_in)" : "") + (!string.IsNullOrWhiteSpace(val) && val != n && (k == "box" || k == "dropdown") ? " contains \"" + (val.Length > 160 ? val.Substring(0, 160) + "…" : val).Replace("\n", " ") + "\"" : "") + (g is ToggleState ? " " + g.ToString().ToLower() : "") + (e.Cached.HasKeyboardFocus ? " (typing goes here)" : "") + (e.Cached.IsEnabled ? "" : " (greyed out)") + "\n");
        }
        seen = things; seenIn = h; return new Dictionary<string, object> { { "text", "Window: " + Title(h) + " (" + Prog(h) + ")\n" + o }, { "prog", Prog(h) }, { "title", Title(h) }, { "site", Browser.IsMatch(Prog(h)) ? Site(things) : "" }, { "things", things.Select(t => new { t.kind, t.name, t.secret }).ToArray() } };
    }
    // The site in the browser's own address bar. A box with the same name inside a page does not count, so a page cannot pose as another site.
    static readonly Regex Browser = new Regex("^(brave|chrome|msedge|vivaldi|opera|firefox)$", RegexOptions.IgnoreCase);
    static string Site(IEnumerable<Thing> l) {
        foreach (var t in l) { if (t.kind != "box" || !Regex.IsMatch(t.name, "address and search bar|search with .* or enter address|address (bar|field)", RegexOptions.IgnoreCase)) continue; try { var up = t.e; var page = false; for (int i = 0; i < 40 && up != null; i++) { if (up.Current.ControlType == ControlType.Document) { page = true; break; } up = TreeWalker.RawViewWalker.GetParent(up); } if (page) continue; object v; if (!t.e.TryGetCurrentPattern(ValuePattern.Pattern, out v)) continue; var a = ((ValuePattern)v).Current.Value.Trim(); Uri u; if (Uri.TryCreate(a.Contains("://") ? a : "https://" + a, UriKind.Absolute, out u) && (u.Scheme == "https" || u.Scheme == "http") && u.UserInfo == "") return u.IsDefaultPort ? u.Host : u.Host + ":" + u.Port; } catch { } } return "";
    }
    // whether a password box holds something. Only yes or no ever leaves here.
    static bool Filled(Thing t) { try { object v; return t.e.TryGetCurrentPattern(ValuePattern.Pattern, out v) && ((ValuePattern)v).Current.Value.Length > 0; } catch { return false; } }
    /// Signs in with what the browser has saved for this very site. The browser decides whether it has one and asks for Windows Hello if you set that.
    static string SignIn(string site) {
        if (!Browser.IsMatch(Prog(seenIn))) throw new No("Saved passwords only work in a browser."); Look(Title(seenIn)); if (site == "" || Site(seen) != site) throw new No("The page changed. Look again.");
        var pass = seen.FirstOrDefault(t => t.secret && t.kind == "box"); var upTo = pass == null ? seen.Count : seen.IndexOf(pass); var user = seen.Take(upTo).LastOrDefault(t => t.kind == "box" && !t.secret && Regex.IsMatch(t.name, "mail|user|phone|login|log in|sign in|account|\\bid\\b", RegexOptions.IgnoreCase) && !Regex.IsMatch(t.name, "address and search bar|search", RegexOptions.IgnoreCase)); if (pass == null && user == null) throw new No("There is no sign-in form on screen.");
        Func<bool> done = () => pass != null ? Filled(pass) : Filled(user);
        if (!done()) {
            var box = user ?? pass; box.e.SetFocus(); Thread.Sleep(350);
            // the browser's own list of saved logins, a small window of its own next to the box
            var was = Popups(); Safe(site, box); Tap(box); List<string> names = null; for (int tries = 0; tries < 3 && names == null; tries++) { for (int i = 0; i < 10 && names == null; i++) { Thread.Sleep(80); names = Offers(was); } if (names == null) { Safe(site, box); Press("down"); } }
            var pick = names == null ? -1 : names.FindIndex(x => !Regex.IsMatch(x, "manage|passkey|another device|generate|suggest strong|strong password|other password|sign in with|use a different|settings", RegexOptions.IgnoreCase)); if (pick < 0) { Press("esc"); throw new No("The browser has no saved password for " + site + ". The person has to sign in once and save it." + (Environment.GetEnvironmentVariable("HANDS_DEBUG") == null ? "" : " Offers: " + (names == null ? "none" : string.Join(" | ", names)))); }
            Thread.Sleep(650); /* browsers ignore a choice made too soon after the list appears */ for (int i = 0; i <= pick; i++) { Press("down"); Thread.Sleep(90); } Safe(site, null); if (Offers(was) == null) throw new No("The list of saved passwords closed. Try again."); Press("enter"); for (int i = 0; i < 12 && !done(); i++) Thread.Sleep(100);
            for (int i = 0; i < 200 && !done() && GetForegroundWindow() != seenIn; i++) Thread.Sleep(100); // Windows Hello is asking the person
            if (!done()) throw new No("The browser has no saved password for " + site + ", or it stayed locked. The person has to sign in once and save it.");
        }
        Safe(site, null); (pass ?? user).e.SetFocus(); Thread.Sleep(80); Press("enter"); return pass != null ? "Signed in with the saved password. Check that it worked." : "The saved name is in. If a password page comes next, use sign_in again.";
    }
    static HashSet<IntPtr> Popups() { uint mine; GetWindowThreadProcessId(seenIn, out mine); var l = new HashSet<IntPtr>(); EnumWindows((h, x) => { uint p; GetWindowThreadProcessId(h, out p); if (p == mine && h != seenIn && IsWindowVisible(h)) l.Add(h); return true; }, IntPtr.Zero); return l; }
    static List<string> Offers(HashSet<IntPtr> was) {
        foreach (var h in Popups().Where(h => !was.Contains(h))) try { var l = AutomationElement.FromHandle(h).FindAll(TreeScope.Descendants, new OrCondition(new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem), new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem))); var n = l.Cast<AutomationElement>().Select(e => e.Current.Name ?? "").Where(x => x != "").ToList(); if (n.Count > 0) return n; if (Environment.GetEnvironmentVariable("HANDS_DEBUG") != null) Say(new { id = -1, ok = true, @out = "popup " + Class(h) + " " + string.Join(" | ", AutomationElement.FromHandle(h).FindAll(TreeScope.Descendants, Condition.TrueCondition).Cast<AutomationElement>().Select(e => e.Current.ControlType.ProgrammaticName + ":" + e.Current.Name).Take(20)) }); } catch { } return null;
    }
    static void Tap(Thing t) { var r = t.e.Current.BoundingRectangle; var at = new POINT { x = (int)(r.Left + r.Width / 2), y = (int)(r.Top + r.Height / 2) }; if (GetAncestor(WindowFromPoint(at), 2) != seenIn) return; POINT was; GetCursorPos(out was); SetCursorPos(at.x, at.y); Thread.Sleep(30); Mouse(2, 0); Mouse(4, 0); Thread.Sleep(40); SetCursorPos(was.x, was.y); }
    static void Safe(string site, Thing box) { if (GetForegroundWindow() != seenIn && box != null) Front(seenIn); if (Site(seen) != site) throw new No("The page changed, so nothing was filled in."); }
    static Thing Get(int n) { if (n < 1 || n > seen.Count) throw new No("There is no number " + n + " on screen. Look again."); if (!Real(seenIn)) throw new No("That window is gone. Look again."); Fit(seenIn); if (GetForegroundWindow() != seenIn) Front(seenIn); return seen[n - 1]; }
    static bool Quick(Action a) { var ok = false; var t = Task.Run(() => { try { a(); ok = true; } catch { } }); return t.Wait(1500) ? ok : true; } // a press that opens a dialog may not return until it closes
    static void Click(Thing t) {
        if (t.secret) throw new No("Password boxes are for the person only."); object p; bool now; try { now = t.e.Current.IsEnabled && Regex.Replace(t.e.Current.Name ?? "", @"\s+", " ").Trim().StartsWith(t.name.TrimEnd('…')) || t.name == "" || t.e.Current.HelpText == t.name; } catch { throw new No("That is no longer on screen. Look again."); } if (!now) throw new No("That has changed or is greyed out. Look again.");
        if (t.kind == "box" || t.kind == "document") { try { t.e.SetFocus(); return; } catch { } }
        if (t.e.TryGetCurrentPattern(InvokePattern.Pattern, out p) && Quick(((InvokePattern)p).Invoke)) return; if (t.e.TryGetCurrentPattern(TogglePattern.Pattern, out p) && Quick(((TogglePattern)p).Toggle)) return; if (t.e.TryGetCurrentPattern(SelectionItemPattern.Pattern, out p) && Quick(((SelectionItemPattern)p).Select)) return; if (t.e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out p) && Quick(() => { var x = (ExpandCollapsePattern)p; if (x.Current.ExpandCollapseState == ExpandCollapseState.Expanded) x.Collapse(); else x.Expand(); })) return;
        var r = t.e.Current.BoundingRectangle; if (r.IsEmpty) throw new No("That cannot be clicked."); var at = new POINT { x = (int)(r.Left + r.Width / 2), y = (int)(r.Top + Math.Min(r.Height / 2, 40)) }; if (GetAncestor(WindowFromPoint(at), 2) != seenIn) throw new No("Something is covering that."); POINT was; GetCursorPos(out was); SetCursorPos(at.x, at.y); Thread.Sleep(30); Mouse(2, 0); Mouse(4, 0); Thread.Sleep(40); SetCursorPos(was.x, was.y);
    }
    static void Focused(bool ai) { try { var f = AutomationElement.FocusedElement; if (f != null && f.Current.IsPassword && ai) throw new No("Password boxes are for the person only."); } catch (No) { throw; } catch { } }

    static object Do(Dictionary<string, object> q) {
        Func<string, string> s = k => q.ContainsKey(k) && q[k] != null ? q[k].ToString() : ""; var ai = q.ContainsKey("ai") && (bool)q["ai"]; Action guard = () => { if (!ai) return; var h = GetForegroundWindow(); if (!Real(h)) throw new No("No window is in front."); Fit(h); Focused(true); };
        switch (s("do")) {
            case "opening": Opening(s("site") == "True"); return "ok";
            case "opened": { var h = It(); return Title(h); }
            case "win": { var h = s("name") == "" ? It() : Find(s("name")); if (h == IntPtr.Zero) throw new No(s("name") + " has no window open."); if (ai) Fit(h); Win(s("what"), h); return Title(h); }
            case "focus": { var h = Find(s("name")); if (h == IntPtr.Zero) throw new No("no window"); Front(h); return Title(h); }
            case "windows": return string.Join("\n", All().Select(h => Title(h) + " (" + Prog(h) + ")" + (h == GetForegroundWindow() ? " - in front" : "") + (IsIconic(h) ? " - minimized" : "")));
            case "keys": guard(); if (before != null && !ai) It(); Press(s("keys").ToLower()); return "ok";
            case "type": guard(); if (before != null) { It(); Thread.Sleep(500); } Type(s("text")); return "ok";
            case "write": { var t = Get(int.Parse(s("n"))); if (t.secret) throw new No("Password boxes are for the person only."); Click(t); Thread.Sleep(80); Focused(true); if (GetForegroundWindow() != seenIn) throw new No("Another window came in front. Look again."); if (t.kind != "document" && s("keep") != "True") { Press("ctrl+a"); Thread.Sleep(30); } Type(s("text")); return "ok"; }
            case "click": Click(Get(int.Parse(s("n")))); return "ok";
            case "signin": return SignIn(s("site"));
            case "look": return Look(s("name"));
            case "scroll": { if (ai) guard(); Mouse(0x800, int.Parse(s("by")) * 120); return "ok"; }
            case "vol": { var v = Sound(); var none = Guid.Empty; var t = s("to"); float now; v.GetMasterVolumeLevelScalar(out now); var to = t[0] == '+' || t[0] == '-' ? now + int.Parse(t) / 100f : int.Parse(t) / 100f; v.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(1, to)), ref none); if (to > now) v.SetMute(false, ref none); return (int)Math.Round(Math.Max(0, Math.Min(1, to)) * 100); }
            case "volume": { float now; Sound().GetMasterVolumeLevelScalar(out now); return (int)Math.Round(now * 100); }
            case "mute": { var none = Guid.Empty; Sound().SetMute(s("on") == "True", ref none); return "ok"; }
            case "lock": LockWorkStation(); return "ok";
        }
        throw new No("Unknown request");
    }
    [STAThread] static void Main() {
        SetProcessDPIAware(); Console.InputEncoding = new UTF8Encoding(false); Console.OutputEncoding = new UTF8Encoding(false); var work = new System.Collections.Concurrent.BlockingCollection<Dictionary<string, object>>();
        // one at a time and in order: "open Chrome, put it on the left" has to wait for Chrome
        new Thread(() => { foreach (var q in work.GetConsumingEnumerable()) { var id = q.ContainsKey("id") ? q["id"] : null; try { Say(new { id, ok = true, @out = Do(q) }); } catch (No x) { Say(new { id, ok = false, @out = x.Message }); } catch (Exception x) { Say(new { id, ok = false, @out = "That did not work: " + x.Message }); } } }) { IsBackground = true }.Start();
        string l; while ((l = Console.In.ReadLine()) != null) try { work.Add(json.Deserialize<Dictionary<string, object>>(l)); } catch { }
    }
}
