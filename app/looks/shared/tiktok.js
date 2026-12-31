// TikTok beside the desktop while Claude works: the same idea as the reels column (settings.js), in the desktop's own browser panel, because the
// reels column itself only opens Instagram (Reels.cs). It never takes the keyboard, never replaces a page you are using, and only puts away what it opened.
const HOME = 'https://www.tiktok.com/foryou'
const hostOf = u => { try { return new URL(u).hostname } catch { return '' } }
const isTik = u => /(^|\.)tiktok\.com$/.test(hostOf(u))
const signingIn = u => isTik(u) && /^\/(login|signup)/.test(new URL(u).pathname)
export function tiktok({ on, host, store = globalThis.sessionStorage, now = () => performance.now() }) {
  let want = null, up = false, full = false, tabs = { tabs: [], active: 0 }, id = 0, mute = null, asked = -1e9
  let ours = store?.tiktok === '1' /* kept over a reload of the screen */
  const own = v => { ours = v; try { if (v) store.tiktok = '1'; else delete store.tiktok } catch {} }
  const front = () => tabs.tabs.find(t => t.id === tabs.active)
  function settle() {
    const f = front(); if (f && isTik(f.url) && (ours || mute !== null)) id = f.id
    if (ours && up && f?.id === id) for (const t of tabs.tabs) if (t.id !== id && t.asleep && t.url?.startsWith(HOME)) host({ t: 'browser', close: t.id }) /* one left over from last time */
    const t = tabs.tabs.find(t => t.id === id); if (mute === null || !t || t.asleep) return
    if (!!t.muted === mute) mute = null; else if (now() - asked > 600) { asked = now(); host({ t: 'browser', mute: id }) } /* mute is a switch: once, then wait for its answer. After that the tab's own speaker button is yours */
  }
  on('browser', m => { up = !!m.on; if (!up) { if (!m.n) full = false; if (want) own(false) } }) /* you closed it yourself: it stays closed until Claude's next piece of work */
  on('browser.dock', m => { if (m.on) full = m.mode === 'full' })
  on('browser.tabs', m => { tabs = m; settle() })
  function show(sound) {
    if (up) return /* you are using the browser: leave it alone */
    if (full) host({ t: 'browser', mode: 'side' })
    own(true); mute = !sound; host({ t: 'browser', on: true, quiet: true, ...isTik(front()?.url) ? {} : { url: HOME } })
  }
  function hide() {
    if (!ours) return; const f = front()
    if (up && signingIn(f?.url)) return /* halfway through signing in: it stays */
    own(false); mute = true; if (up && f && isTik(f.url)) host({ t: 'browser', on: false }); settle()
  }
  /// Called often with whether it should show now; acts only when that changes.
  return (v, sound) => { if (v !== want) { want = v; if (v) show(sound); else hide() } else if (mute !== null) settle() }
}
