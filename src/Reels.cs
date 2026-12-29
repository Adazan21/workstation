// The reels column: Instagram in a browser of its own beside the desktop, shown only while Claude works.
// It has a separate profile and no way to reach the workstation: no messages, no files, no permissions. The user signs in themselves.
using System; using System.Drawing; using System.IO; using System.Linq; using System.Threading.Tasks; using System.Windows.Forms; using Microsoft.Web.WebView2.Core;
class Reels : IDisposable {
    readonly Panel box = new Panel { Visible = false, BackColor = Color.Black }; readonly Action<string> web; readonly string home; CoreWebView2Controller view; bool on, making, sound, gone;
    public Reels(Form owner, Action<string> web, string home) { this.web = web; this.home = home; owner.Controls.Add(box); box.BringToFront(); box.Resize += (s, a) => { if (view != null) view.Bounds = box.ClientRectangle; }; }
    public bool On { get { return on; } }
    public void Place(Rectangle r) { if (box.Bounds != r) box.Bounds = r; }
    bool Allowed(string u) { Uri x; if (u == "about:blank" || u.StartsWith(home)) return true; if (!Uri.TryCreate(u, UriKind.Absolute, out x) || x.Scheme != "https") return false; return new[] { "instagram.com", "facebook.com", "fbsbx.com" }.Any(d => x.Host == d || x.Host.EndsWith("." + d)); }
    public async Task Show(CoreWebView2Environment env, bool want, bool sound) {
        on = want; this.sound = sound; box.Visible = on; if (on) box.BringToFront();
        if (on && view == null && !making) { making = true; try {
            var o = env.CreateCoreWebView2ControllerOptions(); o.ProfileName = "reels"; var v = await env.CreateCoreWebView2ControllerAsync(box.Handle, o); if (gone) { v.Close(); return; }
            var w = v.CoreWebView2; var s = w.Settings; s.AreDevToolsEnabled = false; s.IsWebMessageEnabled = false; s.AreHostObjectsAllowed = false; s.IsPasswordAutosaveEnabled = false; s.IsGeneralAutofillEnabled = false; s.IsStatusBarEnabled = false;
            w.PermissionRequested += (a, b) => b.State = CoreWebView2PermissionState.Deny; w.DownloadStarting += (a, b) => b.Cancel = true;
            w.NavigationStarting += (a, b) => { if (!Allowed(b.Uri)) b.Cancel = true; }; w.NewWindowRequested += (a, b) => { b.Handled = true; if (Allowed(b.Uri)) w.Navigate(b.Uri); else web(b.Uri); };
            await w.AddScriptToExecuteOnDocumentCreatedAsync(Next); v.DefaultBackgroundColor = Color.Black; v.Bounds = box.ClientRectangle; view = v; w.Navigate(home);
        } finally { making = false; } }
        if (view == null) return; var c = view.CoreWebView2; c.IsMuted = !on || !this.sound;
        if (on) { if (c.IsSuspended) c.Resume(); view.IsVisible = true; await c.ExecuteScriptAsync("window.__reels&&__reels(true)"); }
        else { await c.ExecuteScriptAsync("window.__reels&&__reels(false)"); view.IsVisible = false; try { await c.TrySuspendAsync(); } catch { } } // asleep: no processor or graphics use
    }
    public async Task<string> Test(string js, string png) { if (view == null) return "closed"; var state = (view.IsVisible ? "shown " : "hidden ") + (view.CoreWebView2.IsSuspended ? "asleep " : "awake ") + (view.CoreWebView2.IsMuted ? "muted " : "sound ") + box.Bounds + " "; if (view.CoreWebView2.IsSuspended) return state; var r = await view.CoreWebView2.ExecuteScriptAsync(js); if (view.IsVisible) using (var s = File.Create(png)) await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, s); return state + r; }
    public void Dispose() { gone = true; try { if (view != null) view.Close(); } catch { } view = null; box.Dispose(); } /* also after its browser has gone */
    // Watches the reel that fills the column; when it has played through, moves to the next. Touching the page yourself pauses that for a while.
    const string Next = @"(()=>{ if (top !== self) return; let on = true, cur = null, was = 0, since = 0, hold = 0;
      const main = () => { let best = null, m = 0; for (const v of document.querySelectorAll('video')) { const r = v.getBoundingClientRect(), a = Math.max(0, Math.min(innerHeight, r.bottom) - Math.max(0, r.top)) * Math.max(0, Math.min(innerWidth, r.right) - Math.max(0, r.left)); if (a > m) { m = a; best = v } } return m > innerWidth * innerHeight * .2 ? best : null };
      const next = v => { for (let p = v.parentElement; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(p).overflowY)) { p.scrollBy({ top: p.clientHeight, behavior: 'smooth' }); return } scrollBy({ top: innerHeight, behavior: 'smooth' }) };
      for (const e of ['wheel', 'pointerdown', 'keydown']) addEventListener(e, x => { if (x.isTrusted) hold = performance.now() + 6000 }, { capture: true, passive: true });
      window.__reels = v => { on = v; const m = main(); if (m) v ? m.play().catch(() => {}) : m.pause() };
      setInterval(() => { if (!on) return; const v = main(), t = performance.now(); if (v !== cur) { cur = v; was = 0; since = t; return } if (!v || !v.duration || t < hold) { if (v) was = v.currentTime; return }
        const looped = was > v.duration * .75 && v.currentTime < v.duration * .25, done = v.ended || looped || t - since > 90000; was = v.currentTime; if (done) { since = t; was = 0; next(v) } }, 250) })()";
}
