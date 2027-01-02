// The whole-desktop edition's own tray corner. With no Explorer there is no clock, no volume or network icon and no Quick Settings
// panel, so the 3D bar gets two more keys of its own glass at the end of its row (they lift, light and show their name like every key):
//   - Quick settings (also Win+A): volume and mute, which speakers or headphones play, the microphone's mute; Wi-Fi on or off, the
//     networks in range and joining one (with a password box when it needs one, or a plain word and a Settings button when only Windows'
//     own Settings can join it); Bluetooth on or off and the paired devices; airplane mode; brightness for each screen that allows it;
//     the power mode when the power plan allows it; the battery, only when there is one; night light, switched here (the shell warms the
//     screens itself: Windows' own night light needs Explorer); Safely remove for USB drives (quickmore.js).
//     Every choice is a button to tap.
//   - The clock and date (also Win+N): apps' notifications (notes.js), a month to look through, today marked, and what is coming up
//     (the home screen's "Coming up").
// And three things that come by themselves: a small volume pop-up when a volume key is pressed, a short note when Wi-Fi joins or drops,
// and AutoPlay: a drive plugged in asks what should happen with it (open it in Files, copy its photos into Pictures, or nothing), and
// so does a phone or camera (Import photos by the day they were taken, Open in Files, Nothing: 'phone.added' from src/shell/Phones.cs).
// Nothing here runs in the Alongside edition: it all waits for {t:'shell'} from Workstation.exe, which only the whole-desktop edition
// sends. Requests go to the shell core as {t:'shell.do', id, do, ...} (Shell.cs) and its answers come back as {t:'shell.re', id};
// what changes comes as {t:'shell.ev', ev:'quick.changed', data:{what, <what>: section, key?, event?}} (src/shell/Quick.cs says it all),
// and drives as 'drive.added' and 'drive.removed' (src/shell/Devices.cs).
import { el, host, engine, on as hear, emit, clock, away, rest } from './link.js' /* rest: where the bar stands in its place, even while it is hidden (bar3d.js) */
import { quickMore } from './quickmore.js' /* night light's switch, the keyboard layout on the key, Safely remove, the update restart reminder */
import { calm, go as spring, next, press, keep, placesBy, flip, grow, Spring, loop, now } from './motion.js' /* springs: everything here moves with weight (refinement pass 2) */
import { glassLayer } from './glassart.js' /* the motifs inside their clear glass: quick settings' ripples, the calendar's constellation */

// line drawings on a 24 by 24 grid, drawn in the theme's light (CSS colours them; these are only the shapes)
const G = {
  restart: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.8 4.2v3.6h-3.6"/>',
  wifi: l => `<circle cx="12" cy="18.6" r="1.25" fill="#000" stroke="none"/><path d="M8.6 15.2a4.8 4.8 0 0 1 6.8 0" stroke-opacity="${l > 0 ? 1 : .32}"/><path d="M5.5 12.1a9.2 9.2 0 0 1 13 0" stroke-opacity="${l > 1 ? 1 : .32}"/><path d="M2.5 9a13.5 13.5 0 0 1 19 0" stroke-opacity="${l > 2 ? 1 : .32}"/>`,
  wifiOff: '<circle cx="12" cy="18.6" r="1.25" fill="#000" stroke="none"/><path d="M8.6 15.2a4.8 4.8 0 0 1 6.8 0M5.5 12.1a9.2 9.2 0 0 1 13 0M2.5 9a13.5 13.5 0 0 1 19 0" stroke-opacity=".32"/><path d="M4 3.5l16 17"/>',
  wired: '<rect x="3" y="4" width="18" height="12.5" rx="2.2"/><path d="M8.5 20.5h7M12 16.5v4"/>',
  noNet: '<circle cx="12" cy="12" r="8.6"/><path d="M3.6 12h16.8M12 3.4c2.7 2.7 2.7 14.5 0 17.2M12 3.4c-2.7 2.7-2.7 14.5 0 17.2" stroke-opacity=".45"/><path d="M4.5 19.5l15-15"/>',
  speaker: l => `<path d="M3.8 9.4h3.4L12 5.4v13.2l-4.8-4H3.8z"/>${l > 0 ? '<path d="M15.4 9.3a3.9 3.9 0 0 1 0 5.4"/>' : ''}${l > 1 ? '<path d="M18 6.7a7.6 7.6 0 0 1 0 10.6"/>' : ''}`,
  mute: '<path d="M3.8 9.4h3.4L12 5.4v13.2l-4.8-4H3.8z"/><path d="M15.6 9.6l4.8 4.8M20.4 9.6l-4.8 4.8"/>',
  battery: (p, charging) => `<rect x="2.5" y="7.3" width="17" height="9.4" rx="2.3"/><path d="M21.6 10.6v2.8"/>${charging ? '<path d="M11.9 8.9l-2.7 3.5h3.6l-2.6 3.4" stroke-width="1.5"/>' : `<rect x="4.4" y="9.2" width="${Math.max(1, 13.2 * Math.max(0, Math.min(1, p / 100))).toFixed(1)}" height="5.6" rx="1.1" fill="#000" stroke="none"/>`}`,
  bluetooth: '<path d="M7 7.6l10 8.9-5 4.5V3l5 4.5-10 8.9"/>',
  airplane: '<path d="M21.5 15.6v-2l-8-5V3.9a1.5 1.5 0 0 0-3 0v4.7l-8 5v2l8-2.5v5l-2 1.5V21l3.5-1 3.5 1v-1.4l-2-1.5v-5z"/>',
  moon: '<path d="M19.6 14.7A8 8 0 0 1 9.3 4.4a8 8 0 1 0 10.3 10.3z"/>',
  sun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.8v2.2M12 19v2.2M2.8 12h2.2M19 12h2.2M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M5.5 18.5l1.6-1.6M16.9 7.1l1.6-1.6"/>',
  gauge: '<path d="M4.3 17.6a8.6 8.6 0 1 1 15.4 0"/><path d="M12 14l4.2-4.6"/><circle cx="12" cy="14.2" r="1.3"/>',
  mic: '<rect x="9" y="2.8" width="6" height="11.4" rx="3"/><path d="M5.6 11.2a6.4 6.4 0 0 0 12.8 0M12 17.6v3.6M8.8 21.2h6.4"/>',
  micOff: '<rect x="9" y="2.8" width="6" height="11.4" rx="3"/><path d="M5.6 11.2a6.4 6.4 0 0 0 12.8 0M12 17.6v3.6M8.8 21.2h6.4"/><path d="M4 3.5l16 17"/>',
  phones: '<path d="M4 15.5v-3.3a8 8 0 0 1 16 0v3.3"/><rect x="3.4" y="14" width="4.2" height="6.6" rx="1.7"/><rect x="16.4" y="14" width="4.2" height="6.6" rx="1.7"/>',
  sliders: '<path d="M4 7h9.2M17.8 7H20M4 17h2.2M10.8 17H20"/><circle cx="15.5" cy="7" r="2.3"/><circle cx="8.5" cy="17" r="2.3"/>',
  next: '<path d="M9.5 5.8l6.2 6.2-6.2 6.2"/>',
  back: '<path d="M14.5 5.8L8.3 12l6.2 6.2"/>',
  lock: '<rect x="5.5" y="10.6" width="13" height="9.6" rx="2.1"/><path d="M8.6 10.6V8.1a3.4 3.4 0 0 1 6.8 0v2.5"/>',
  check: '<path d="M5 12.6l4.4 4.4L19 7.4"/>',
  phone: '<rect x="6.6" y="2.6" width="10.8" height="18.8" rx="2.4"/><path d="M10.6 5.2h2.8"/><path d="M10.8 18.4h2.4" stroke-width="2"/>',
  camera: '<path d="M3.2 8.2h3.6l1.6-2.4h7.2l1.6 2.4h3.6v11H3.2z"/><circle cx="12" cy="13.4" r="3.4"/><path d="M17.6 10.6h.01" stroke-width="2"/>',
  drive: '<rect x="6.8" y="8.4" width="10.4" height="12.8" rx="2.2"/><path d="M9 8.4V3.4h6v5"/><path d="M10.6 5.6h.01M13.4 5.6h.01" stroke-width="2"/>',
  again: '<path d="M19.4 12a7.4 7.4 0 1 1-2.2-5.3"/><path d="M19.6 3.8v3.9h-3.9"/>',
  calendar: '<rect x="3.4" y="5" width="17.2" height="15.4" rx="2.4"/><path d="M3.4 9.6h17.2M8 3v4M16 3v4"/>',
}
const svgOf = (inner, w = 24) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 24" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`)}")`
const ic = (inner, cls = '') => el('i', { class: 'qi ' + cls, 'aria-hidden': 'true', style: `--ico:${svgOf(inner)}` })
const PAGES = { 'ms-settings:sound': 'sound', 'ms-settings:network-wifi': 'wifi', 'ms-settings:bluetooth': 'bluetooth', 'ms-settings:batterysaver': 'battery', 'ms-settings:powersleep': 'power', 'ms-settings:display': 'display', 'ms-settings:nightlight': 'nightlight', 'ms-settings:privacy-location': 'location', 'ms-settings:network-airplanemode': 'airplane', 'ms-settings:network-status': 'network', 'ms-settings:privacy-radios': 'radios' }
const MODES = [['efficiency', 'Best battery', 'Quieter and cooler, longer on battery'], ['balanced', 'Balanced', 'What Windows picks'], ['performance', 'Best performance', 'Faster, louder fans, more power']]
const bars = s => s >= 75 ? 3 : s >= 50 ? 2 : s >= 25 ? 1 : 0
const pct = v => Math.round(Math.max(0, Math.min(100, +v || 0)))

export function trayCorner({ S, bar, browse, focus }) {
  let shell = false, linked = false, made = false, seq = 0
  const waiting = new Map(), Q = {} /* the sections, as the core last told them */, ears = new Set() /* the island's Quick settings tab (island-quick.js): told whenever Q changes */
  let more = null /* quickmore.js, made with the panel */, view = 'main', nets = null, netsWhy = null, scanning = false, join = null, pick = null, drag = null, pw = '', showPw = false
  const ask = (what, o = {}) => new Promise(ok => { const id = 'q' + ++seq; waiting.set(id, ok); host({ t: 'shell.do', id, do: what, ...o }); setTimeout(() => { if (waiting.delete(id)) ok({ ok: false, error: 'The shell did not answer.' }) }, 15000) }) /* ids of their own ('q1'...), never the bar's numbers */
  const say = t => emit({ t: 'toast', text: t })
  const open = page => { if (window.__winset?.quick(page)) return close() /* Display, Night light: Workstation's own Windows settings (winset.js) */; ask('quick.open', { page }).then(r => { if (!r.ok) say(r.error || 'Settings could not open.') }); close() }
  const tried = async (what, o) => { const r = await ask(what, o); if (!r.ok) say(r.error || 'That did not work.'); return r }

  // ---- the two keys at the end of the bar
  const qKey = el('button', { id: 'quick3dkey', class: 'k3 sys3d', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => toggle('quick') })
  const cKey = el('button', { id: 'clock3dkey', class: 'k3 sys3d', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => toggle('cal') }, el('span', { class: 'face3d', 'aria-hidden': 'true' }, el('b'), el('small')))
  // the quick key's drawing: the network, the sound, and the battery when there is one, side by side as on Windows' own taskbar
  function paintKey() {
    const w = Q.wifi, n = Q.net, s = Q.sound?.output, b = Q.battery, parts = []
    const net = n?.kind === 'wired' ? G.wired : n?.kind === 'wifi' || w?.state === 'connected' ? G.wifi(bars(w?.signal ?? 100)) : w?.present && w.on ? G.wifiOff : G.noNet
    const kb = more?.keyPart(); if (kb) parts.push(kb) /* the keyboard layout ("ENG"), when there is more than one */
    parts.push(net); parts.push(!s ? G.mute : s.muted ? G.mute : G.speaker(s.volume > 60 ? 2 : s.volume > 0 ? 1 : 0)); if (b?.present) parts.push(G.battery(b.percent ?? 0, b.charging))
    const inner = parts.map((p, i) => `<g transform="translate(${i * 27} 0)">${p}</g>`).join(''), W = parts.length * 27 - 3
    const k = svgOf(inner, W); if (qKey.dataset.ico !== k) { qKey.dataset.ico = k; qKey.style.setProperty('--ico', k); qKey.style.setProperty('--icw', Math.round(W * 22 / 24) + 'px') }
    size(qKey, parts.length * 25 + 22, Math.round(W * 17 / 24) + 14) /* tight: smaller drawings, so a full bar keeps room for its apps */
    const words = [n?.kind === 'wired' ? 'Wired network' : w?.state === 'connected' ? 'Wi-Fi: ' + (w.ssid || 'connected') : n?.kind === 'none' || !n ? 'No network' : 'Network', !s ? 'No sound device' : s.muted ? 'Sound muted' : 'Volume ' + pct(s.volume) + '%', b?.present ? 'Battery ' + pct(b.percent) + '%' + (b.charging ? ', charging' : '') : null, more?.keyWords()]
    qKey.dataset.name = words.filter(Boolean).join(' · '); qKey.setAttribute('aria-label', 'Quick settings: ' + qKey.dataset.name)
    bar?.relay?.()
  }
  function paintClock() {
    const d = new Date(), [t, s] = cKey.querySelector('.face3d').children
    t.textContent = clock(d); s.textContent = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })
    const nw = S.notesWord?.() /* notes.js: how many notifications are new */; cKey.dataset.name = d.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) + (nw ? ' · ' + nw : ''); cKey.setAttribute('aria-label', 'Clock, calendar and notifications: ' + cKey.dataset.name + ', ' + t.textContent)
    if (shown === 'cal') paintCal(true)
    clearTimeout(paintClock.t); paintClock.t = setTimeout(paintClock, 60500 - Date.now() % 60000) /* just after the next minute starts */
  }
  /* each key's width, normal and in a full (tight) row, for the bar's sums (bar3d.js lay) and for CSS */
  function size(b, w, wt) { if (b.dataset.w === String(w) && b.dataset.wt === String(wt)) return; b.dataset.w = w; b.dataset.wt = wt; b.style.setProperty('--w', w + 'px'); b.style.setProperty('--wt', wt + 'px') }
  size(cKey, 92, 58) /* tight: the time only */

  // ---- the panels: quick settings and the calendar, glass standing above their key
  const qs = el('div', { id: 'qs3d', class: 'glass3d', role: 'dialog', 'aria-label': 'Quick settings', tabindex: '-1', hidden: true })
  const cal = el('div', { id: 'cal3d', class: 'glass3d', role: 'dialog', 'aria-label': 'Calendar', tabindex: '-1', hidden: true })
  const vol = el('div', { id: 'vol3d', class: 'glass3d', role: 'status', 'aria-live': 'polite', hidden: true })
  const cards = el('div', { id: 'ap3d', 'aria-live': 'polite' })
  // their glass (glassart.js): clear, a slight tint, and inside it quick settings' soft ripples going out like a signal, the calendar's
  // constellation, the volume's ripples; each painted once before it is first opened, put back first whenever the panel is drawn again
  const qsArt = glassLayer(qs, 'ripples', { radius: 32, size: () => [Math.min(408, innerWidth - 24), 470] }), calArt = glassLayer(cal, 'constellation', { radius: 32, size: () => [Math.min(352, innerWidth - 24), 640] }), volArt = glassLayer(vol, 'ripples', { seed: 3, edge: 12, opacity: .7 })
  const unart = l => [...l].filter(n => !n.classList.contains('gxa'))
  const after = el('div', { class: 'qfx', 'aria-hidden': 'true' }) /* where closing panels' afterimages fade: inside AutoPlay's corner, which the bar's own window shows (app.css: body.barwin shows only its parts) */
  let shown = null, by = null
  function toggle(which, how) { if (shown === which) return close(); show(which, how) }
  function show(which, how) {
    close(true); shown = which; const ready = which === 'quick' && !!twin /* parked: its insides are drawn already, as they are now (park) */; if (ready) unpark(true)
    const p = which === 'quick' ? qs : cal; by = document.activeElement; document.body.classList.add('qopen3d') /* the bar's label steps aside while a panel stands over it */
    ;(which === 'quick' ? qKey : cKey).setAttribute('aria-expanded', 'true')
    if (which === 'quick') { view = 'main'; join = null; pick = null; if (!ready) paint(); refresh(); more?.opened() } else { month = null; chosen = null; paintCal() }
    p.hidden = false; place(p, which === 'quick' ? qKey : cKey); window.__barwin?.now?.(); window.__barwin?.remember?.(which, p) /* the bar's window takes the panel's shape now, measured in place, and keeps where it stands for the next Win+A or Win+N (barwin.js, BarWindow.Pregrow) */; arrive(p, which === 'quick' ? qKey : cKey); if (ready) unclip(p)
    if (which === 'cal') next(() => { pulseToday(240); lightDots(320) })
    if (how === 'key') (p.querySelector('button:not([disabled]),input') ?? p).focus({ preventScroll: true }); else p.focus({ preventScroll: true })
  }
  function close(quiet) {
    if (!shown) return; const was = shown; shown = null; fade(was === 'quick' ? qs : cal); qs.hidden = cal.hidden = true; document.body.classList.remove('qopen3d'); qKey.setAttribute('aria-expanded', 'false'); cKey.setAttribute('aria-expanded', 'false'); drag = null; if (was === 'quick') window.__barwin?.used?.('quick') /* put away last: kept ready where its place and the launcher's overlap (barwin.js) */; parkSoon(300) /* drawn ready again once its afterimage has gone */
    if (!quiet && document.activeElement && (qs.contains(document.activeElement) || cal.contains(document.activeElement) || document.activeElement === document.body)) (was === 'quick' ? qKey : cKey).focus({ preventScroll: true })
  }
  // a panel rises out of its key with weight: it starts a little small and low, pinned at the key, overshoots a hair and settles, and its
  // rows follow one after another. Its window already has its shape (measured in place, just before: show), so it moves from its very
  // first frame: nothing waits a frame of nothing first
  function arrive(p, key) {
    if (calm()) return
    const s = pose(p, key); p.style.transformOrigin = s.origin
    spring(p, [{ transform: s.from }, { transform: 'none' }], 'pane', { id: 'arrive' }); p.animate([{ opacity: .2 }, { opacity: 1 }], { duration: 160, easing: 'cubic-bezier(.2,.7,.3,1)' }) /* the pill grows out of its own key */
    flip(new Map(), p === qs ? qs.querySelectorAll(ROWS) : unart(p.children), { stagger: 15, rise: 12 })
  }
  // where that rise starts: small and pinned at the key (measured untransformed). The parked copy of quick settings waits drawn in this very
  // pose (park, below), so the first frame on the screen is the rise's own first frame
  function pose(p, key) {
    const a = anchor(key), k = a.box, r = p.getBoundingClientRect(), up = a.fromIsland ? false : low()
    const ox = Math.round(Math.max(16, Math.min(r.width - 16, k.left + k.width / 2 - r.left))), sx = Math.max(.18, k.width / Math.max(1, r.width)), sy = Math.max(.12, k.height / Math.max(1, r.height))
    return { origin: ox + 'px ' + (up ? '100%' : '0%'), from: `translateY(${up ? 10 : -10}px) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})` }
  }
  // and closing, it is put away at once (the keyboard and the state are back where they were); what you see is its afterimage sinking
  // back toward the key, quick and light, a copy with no buttons in it
  function fade(p) {
    if (calm() || p.hidden) return
    const g = p.cloneNode(true); g.removeAttribute('id'); g.classList.add(p.id === 'qs3d' ? 'qs3dx' : 'cal3dx'); g.setAttribute('aria-hidden', 'true'); g.inert = true; g.style.pointerEvents = 'none'
    const art = p === qs ? qsArt : calArt; art.clone(g) /* its glass's motif, as painted (a canvas copied is blank) */
    if (!after.isConnected) cards.append(after); after.append(g); g.scrollTop = p.scrollTop
    const a = [...p.querySelectorAll('.qnets,.ngroups')], b = [...g.querySelectorAll('.qnets,.ngroups')]; a.forEach((x, i) => { if (b[i]) b[i].scrollTop = x.scrollTop })
    g.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${low() ? 10 : -10}px) scale(.965)` }], { duration: 170, easing: 'cubic-bezier(.4,0,.9,.6)', fill: 'forwards' }).finished.then(() => g.remove(), () => g.remove())
  }
  // above its key, its right edge near the key's, kept on the screen and clear of the keys when they lift
  // (a look with the bar at the top of the screen, as Day has: below the bar instead)
  const barBox = () => rest(document.getElementById('ask')) ?? { top: innerHeight - 80, bottom: innerHeight - 20, left: 0, right: innerWidth, width: innerWidth }
  const low = () => barBox().top > innerHeight / 2
  function anchor(key) {
    const k = rest(key)
    if (k && k.width > 8 && !key.hidden) return { box: k, fromIsland: false }
    const id = key === cKey ? 'time' : 'wifi'
    const chip = document.querySelector(`#island [data-id="${id}"]`) ?? (id === 'wifi' ? document.querySelector('#island [data-id="vol"]') : null) /* the clock's own chip for the calendar (a list of both found the volume first when it came earlier) */
    if (chip) return { box: chip.getBoundingClientRect(), fromIsland: true }
    return { box: k, fromIsland: false }
  }
  function place(p, key) {
    const got = anchor(key), k = got.box, shelf = rest(document.getElementById('shelf3d')) ?? k, w = p.offsetWidth
    p.style.left = Math.round(Math.max(12, Math.min(innerWidth - w - 12, k.right - w + 20))) + 'px'
    if (got.fromIsland) { const top = k.bottom + 14; p.style.bottom = ''; p.style.top = Math.round(top) + 'px'; p.style.maxHeight = Math.max(240, Math.round(innerHeight - top - 16)) + 'px' }
    else if (low()) { const top = Math.min(k.top, shelf.top) - 34; p.style.top = ''; p.style.bottom = Math.round(innerHeight - top) + 'px'; p.style.maxHeight = Math.max(240, Math.round(top - 16)) + 'px' }
    else { const top = barBox().bottom + 14; p.style.bottom = ''; p.style.top = Math.round(top) + 'px'; p.style.maxHeight = Math.max(240, Math.round(innerHeight - top - 16)) + 'px' }
  }
  addEventListener('pointerdown', e => { if (shown && !qs.contains(e.target) && !cal.contains(e.target) && !e.target.closest?.('#quick3dkey,#clock3dkey,#island,#discordpill')) close(true) }, true)
  addEventListener('keydown', e => { if (e.key !== 'Escape' || !shown) return; e.stopImmediatePropagation(); if (shown === 'quick' && view !== 'main') { view = 'main'; join = null; pick = null; paint(); return } close() }, true)
  away(() => close(true)) /* Settings or another window came forward */
  addEventListener('pointerup', () => { for (const x of SL.values()) x.hold(false); if (drag && !drag.keys) { drag = null; setTimeout(paint, 250) } }, true) /* a slider pressed and let go without moving */
  addEventListener('resize', () => { if (shown) place(shown === 'quick' ? qs : cal, shown === 'quick' ? qKey : cKey); if (twin) { window.__barwin?.leave?.('the screen changed', 'quick'); parkSoon(1200) } })

  // ---- parked: while quick settings is closed, a copy of it (the twin) stays drawn in its place on the bar's page, out of sight: the bar's
  // window leaves that place out of its shape (barwin.js park, BarWindow.Park). Win+A then only has to put the place into the window's shape
  // (the host does it the moment the key comes, BarWindow.Pregrow) and the panel is on the screen at once: no page frame to wait for, no
  // state to ask for first (the twin shows what the core last said; anything newer follows). In the same moment the page swaps in the real
  // panel, drawn the same. With motion, the twin waits in the rise's first pose, so the springs carry on from the very frame that showed;
  // with Less motion it waits as it will stand. It goes away (and comes back later) whenever anything else needs its place: the calendar,
  // a card, a label over the keys, the pointer on the keys below it, the bar moving or the screen changing.
  let twin = null, parkT = 0, parkKey = null, noPark = false
  const parkSoon = (ms = 1500) => { clearTimeout(parkT); if (S.barwin && linked) parkT = setTimeout(tryPark, ms) }
  function tryPark() {
    parkT = 0; const B = window.__barwin
    if (twin || noPark || !B?.park || !made || !linked || !S.barwin || shown || document.hidden || calmNow() == null) return
    if (B.parked?.('quick') || performance.now() - (B.near?.() ?? 0) < 1500) return parkSoon(1500) /* the pointer is at the keys below, or the last one is still going: nothing drawn for nothing */
    if (!(B.free?.('quick', parkKey?.rect) ?? true)) return parkSoon(3000) /* the launcher is kept ready where this would stand (it was put away last): it waits for the place to be free */
    const a = anchor(qKey); if (a.fromIsland || !a.box || a.box.width < 8 || document.body.classList.contains('barhid') || document.body.classList.contains('barslide') || document.body.classList.contains('barfade')) return parkSoon(2500)
    view = 'main'; join = null; pick = null; paint(true) /* closed, it opens on its main page */
    const t = twinOf(); document.body.append(t); place(t, qKey)
    const r = t.getBoundingClientRect(), up = low(), W = innerWidth, H = innerHeight
    const rect = [Math.max(0, Math.floor(r.left - ROOMQ[0])), Math.max(0, Math.floor(up ? r.top - ROOMQ[1] : r.top)), Math.min(W, Math.ceil(r.right + ROOMQ[2])), Math.min(H, Math.ceil(up ? r.bottom : r.bottom + ROOMQ[3]))]
    t.style.clipPath = up ? `inset(-${ROOMQ[1]}px -${ROOMQ[0]}px 0 -${ROOMQ[2]}px)` : `inset(0 -${ROOMQ[0]}px -${ROOMQ[3]}px -${ROOMQ[2]}px)` /* its shadow toward the bar is cut: that side of its place stays the bar's */
    const still = calm(), s = still ? null : pose(t, qKey)
    if (s) { t.style.transformOrigin = s.origin; t.style.transform = s.from; t.style.opacity = '.2'; t.classList.add('qs3drise') } /* the rise's first frame: small at the key, faint, its rows not yet in */
    t.dataset.calm = String(still); twin = t; parkKey = { right: a.box.right, top: a.box.top, w: r.width, h: r.height, rect }
    const check = () => { const k = anchor(qKey).box; return !!twin && twin === t && !!k && Math.abs(k.right - parkKey.right) < 1 && Math.abs(k.top - parkKey.top) < 1 && calm() === still }
    if (!B.park('quick', rect, () => { if (twin === t) t.style.visibility = '' }, () => { t.remove(); if (twin === t) { twin = null; if (!shown) parkSoon(1500) } }, check)) { t.remove(); twin = null; parkSoon(B.last?.() === 'quick' ? 300 : 1500) /* put away last: the other is stepping aside, so again soon */ }
  }
  const ROOMQ = [64, 56, 64, 96] /* barwin.js ROOM: round the panel for its shadow */
  /* the hand-over, seamless (refinement pass 5). The copy waits with its shadow toward the bar cut (that side of its place is the bar's);
     the real panel starts with the same cut and lets its shadow down onto the bar over a moment, instead of it appearing all at once. And
     the copy already shows the keyboard's ring on what the real panel gives the keyboard to (show: the first button), so no ring pops in */
  function unclip(p) { /* with Less motion too: a shadow settling in is not something moving */
    const from = low() ? `inset(-${ROOMQ[1]}px -${ROOMQ[0]}px 0px -${ROOMQ[2]}px)` : `inset(0px -${ROOMQ[0]}px -${ROOMQ[3]}px -${ROOMQ[2]}px)`, to = `inset(-${ROOMQ[1]}px -${ROOMQ[0]}px -${ROOMQ[3]}px -${ROOMQ[2]}px)`
    p.animate([{ clipPath: from }, { clipPath: to }], { duration: calm() ? 160 : 220, easing: 'cubic-bezier(.3,.6,.3,1)', id: 'unclip' })
  }
  const ring = t => t.querySelector('button:not([disabled]),input')?.classList.add('pkring')
  const calmNow = () => { try { return calm() } catch { return null } }
  // a copy of the panel with no buttons to press, drawn exactly as the panel is (the same classes; what a slider holds copied across)
  function twinOf() {
    const t = qs.cloneNode(true); t.id = 'qs3dpk'; t.hidden = false; t.inert = true; t.setAttribute('aria-hidden', 'true'); t.removeAttribute('role'); t.removeAttribute('aria-label'); t.classList.add('qs3dx', 'qs3dpk'); t.style.visibility = 'hidden'
    copyValues(qs, t); ring(t); qsArt.clone(t); return t
  }
  const copyValues = (a, b) => { const x = a.querySelectorAll('input'), y = b.querySelectorAll('input'); x.forEach((n, i) => { if (y[i]) { y[i].value = n.value; y[i].checked = n.checked } }) }
  // the state changed while parked: the twin is drawn again from the panel; if that changes its size, it is parked again where it now stands
  function retwin() {
    if (!twin) return; const t = twin, h = t.offsetHeight
    t.replaceChildren(...[...qs.childNodes].map(n => n.cloneNode(true))); copyValues(qs, t); ring(t); qsArt.clone(t)
    if (Math.abs(t.offsetHeight - h) >= 1 || Math.abs(t.offsetWidth - parkKey.w) >= 1) { window.__barwin?.leave?.('its size changed', 'quick'); parkSoon(600) }
  }
  function unpark(open) { const t = twin; if (!t) return false; const on = open ? window.__barwin?.opened?.('quick') : (window.__barwin?.leave?.('asked', 'quick'), false); if (twin === t) { t.remove(); twin = null } return on }
  setInterval(() => { if (!twin && !parkT && !shown && S.barwin && linked && made) tryPark() }, 4000) /* in case something kept it from parking earlier */

  // ---- quick settings: what is drawn, from Q. Drawn again whenever something changes; the slider under the hand and the focused
  // control are kept, so a reading that arrives mid-drag never pulls the slider away or loses your place
  const btn = (k, words, fn, cls = '', more = {}) => el('button', { class: 'btn ' + cls, type: 'button', 'data-k': k, onclick: fn, ...more }, words)
  const head = (title, extra) => el('div', { class: 'qhead' }, el('button', { class: 'qback', type: 'button', 'data-k': 'back', 'aria-label': 'Back', onclick: () => { view = 'main'; join = null; pick = null; paint() } }, ic(G.back)), el('h3', {}, title), extra)
  function tile(k, icon, name, sub, on, fn, more, dis, door) { /* door: it opens something (Settings, a list) rather than switching */
    return el('div', { class: 'qtile' + (on ? ' on' : '') + (dis ? ' dis' : '') + (more ? ' two' : '') },
      el('button', { class: 'qt', type: 'button', 'data-k': k, 'aria-pressed': fn && !dis && !door ? String(!!on) : null, disabled: dis || !fn, onclick: fn }, ic(icon), el('span', {}, el('b', {}, name), el('small', {}, sub))),
      more && el('button', { class: 'qmore', type: 'button', 'data-k': k + '>', 'aria-label': name + ': more', disabled: !!dis && !more.always, onclick: more.fn }, ic(G.next)))
  }
  // a slider: the browser's own range input takes the hand and the keyboard (it is what is read and set), and a thumb of glass drawn over it
  // follows on a spring: it has a little mass, so it trails a fast hand and overshoots a hair when the hand stops, stretches along the track
  // with its speed, and swells under the finger. A value that changes by itself (a volume key) glides there and its number counts
  const SL = new Map() /* each slider's moving parts, by its key, kept from one drawing to the next */
  function slideParts() {
    const sp = new Spring([0, 0], 700, 34) /* [where the thumb is, 0 to 100; how pressed it is, 0 to 100] */
    let wrap = null, num = null, held = false, want = 0
    const draw = vel => { if (!wrap) return; const x = sp.x[0]; wrap.style.setProperty('--vs', x.toFixed(2) + '%'); wrap.style.setProperty('--vn', (x / 100).toFixed(4)); wrap.style.setProperty('--st', Math.min(.3, Math.abs(vel) / 1100).toFixed(3)); wrap.style.setProperty('--pr', (sp.x[1] / 100).toFixed(3)); if (num && !held) num.textContent = String(Math.round(x)) }
    const l = loop(dt => { const x = sp.x[0], b = sp.step(dt); draw(b ? (sp.x[0] - x) / dt : 0); return b })
    return {
      bind(w, n, v, jump) { wrap = w; num = n; want = v; if (jump || calm()) { sp.set([v, held ? 100 : 0], true); l.stop(); draw(0); if (num) num.textContent = String(v) } else { sp.set([v, held ? 100 : 0]); draw(0); l.go() } },
      to(v) { want = v; if (calm()) { sp.set([v, 0], true); draw(0) } else { sp.set([v, held ? 100 : 0]); l.go() } if (num) num.textContent = String(v) },
      hold(on) { if (held === on) return; held = on; if (calm()) return; sp.set([want, on ? 100 : 0]); l.go(); if (!on && num) num.textContent = String(want) },
      get busy() { return l.on },
    }
  }
  function slider(k, label, value, send, dis) {
    const v = drag?.k === k ? drag.v : pct(value)
    const r = el('input', { type: 'range', min: '0', max: '100', step: '1', value: String(v), 'data-k': k, 'aria-label': label, disabled: !!dis, style: `--v:${v}%` })
    const num = el('span', { class: 'qnum' }, String(v)), wrap = el('span', { class: 'qslide' + (dis ? ' dis' : '') }, r, el('i', { class: 'qthumb', 'aria-hidden': 'true' }))
    const s = SL.get(k) ?? SL.set(k, slideParts()).get(k); s.bind(wrap, num, v, qs.hidden)
    let t = 0, last = -1
    const go = () => { t = 0; const n = +r.value; if (n !== last) { last = n; send(n) } }
    r.addEventListener('pointerdown', () => { drag = { k, v: +r.value }; s.hold(true) })
    r.addEventListener('input', () => { r.style.setProperty('--v', r.value + '%'); s.to(+r.value); if (drag?.k === k) drag.v = +r.value; else drag = { k, v: +r.value, keys: true }; if (!t) t = setTimeout(go, 90) }) /* at most about ten changes a second while dragging */
    r.addEventListener('change', () => { clearTimeout(t); go(); s.hold(false); const was = drag; drag = null; if (was) setTimeout(paint, 250) })
    return [wrap, num]
  }
  function main() {
    const w = Q.wifi ?? {}, rd = Q.radios ?? {}, bt = Q.bluetooth ?? {}, s = Q.sound ?? {}, out = s.output, inp = s.input, b = Q.battery, pw0 = Q.power, nl = Q.nightLight, br = Q.brightness?.screens ?? []
    const air = rd.airplane === true, net = Q.net ?? {}
    const wifiSub = !w.present ? (net.kind === 'wired' ? 'Wired network' : 'No Wi-Fi here') : !w.on ? (w.switchOff ? 'Switched off' : 'Off') : w.state === 'connected' ? (w.ssid || 'Connected') : w.state === 'connecting' ? 'Joining…' : w.why === 'location' ? 'Needs location' : 'Not connected'
    const btSub = !bt.present ? 'No Bluetooth here' : !bt.on ? 'Off' : (n => n ? n + ' connected' : 'On')((bt.devices ?? []).filter(d => d.connected).length)
    const tiles = [
      tile('wifi', w.on ? G.wifi(w.state === 'connected' ? bars(w.signal ?? 100) : 0) : G.wifiOff, 'Wi-Fi', wifiSub, w.present && w.on, w.present ? () => radio('wifi', !w.on) : null, { fn: () => go('wifi'), always: true }, !w.present),
      tile('bt', G.bluetooth, 'Bluetooth', btSub, bt.present && bt.on, bt.present ? () => radio('bluetooth', !bt.on) : null, { fn: () => go('bt'), always: true }, !bt.present),
      rd.airplane != null && tile('air', G.airplane, 'Airplane mode', air ? 'On' : 'Off', air, () => radio('airplane', !air)),
      tile(...more.night()) /* a real switch: the shell warms the screens itself (quickmore.js, src/shell/NightLight.cs) */,
      pw0?.canChange && tile('power', G.gauge, 'Power mode', MODES.find(m => m[0] === pw0.mode)?.[1] ?? 'Custom', pw0.mode !== 'balanced', () => go('power'), null, false, true),
    ].filter(Boolean)
    const rows = [el('div', { class: 'qtiles' }, tiles)]
    // the sound: mute, how loud, and which device plays it
    if (out) rows.push(el('div', { class: 'qrow' },
      el('button', { class: 'qicon', type: 'button', 'data-k': 'mute', 'aria-pressed': String(!!out.muted), 'aria-label': out.muted ? 'Sound is muted: unmute' : 'Mute the sound', onclick: () => tried('sound.set', { mute: !out.muted }) }, ic(out.muted ? G.mute : G.speaker(out.volume > 60 ? 2 : out.volume > 0 ? 1 : 0))),
      slider('vol', 'Volume', out.volume, v => tried('sound.set', { volume: v, ...(out.muted && v > 0 ? { mute: false } : {}) })),
      el('button', { class: 'qmore', type: 'button', 'data-k': 'out', 'aria-label': 'Choose speakers or headphones', onclick: () => go('out') }, ic(G.next))))
    else rows.push(el('div', { class: 'qrow note' }, ic(G.mute), el('span', {}, 'No speakers or headphones are plugged in.'), btn('sound-set', 'Sound settings', () => open('sound'))))
    if (out) rows.push(el('div', { class: 'qsub' }, ic(G.phones), el('span', { class: 'qcut' }, out.name || 'Speakers')))
    if (inp) rows.push(el('div', { class: 'qrow mic' },
      el('button', { class: 'qicon', type: 'button', 'data-k': 'mic', 'aria-pressed': String(!!inp.muted), 'aria-label': inp.muted ? 'Microphone is off: turn it on' : 'Turn the microphone off', onclick: () => tried('sound.set', { mic: !inp.muted }) }, ic(inp.muted ? G.micOff : G.mic)),
      el('span', { class: 'qcut' }, el('b', {}, inp.muted ? 'Microphone off' : 'Microphone on'), el('small', {}, inp.name || ''))))
    // brightness: one slider for each screen that lets the PC set it; the others say so once
    const can = br.filter(x => x.supported && x.value != null), cant = br.filter(x => !x.supported)
    for (const x of can) rows.push(el('div', { class: 'qrow' }, el('span', { class: 'qicon still' }, ic(G.sun)), slider('br:' + x.id, 'Brightness of ' + (x.name || 'this screen'), x.value, v => tried('brightness.set', { screen: x.id, value: v })), can.length > 1 ? el('small', { class: 'qtag qcut', title: x.name }, x.name || '') : el('span', { class: 'qpad' })))
    if (!can.length && br.length) rows.push(el('div', { class: 'qrow note' }, ic(G.sun), el('span', {}, (br.length > 1 ? 'These screens set' : 'This screen sets') + ' brightness on their own buttons.'), btn('disp', 'Display settings', () => open('display'))))
    else if (cant.length) rows.push(el('div', { class: 'qsub' }, el('span', { class: 'qcut' }, cant.map(x => x.name || 'A screen').join(', ') + ': on its own buttons')))
    rows.push(...more.rows()) /* Safely remove, for each USB drive plugged in */
    // the foot: the battery when there is one, and the doors to Windows' own Settings
    const foot = el('div', { class: 'qfoot' })
    if (b?.present) foot.append(el('button', { class: 'qbat', type: 'button', 'data-k': 'bat', title: 'Battery settings', onclick: () => open('battery') }, ic(G.battery(b.percent ?? 0, b.charging)), el('b', {}, pct(b.percent) + '%'), el('small', {}, b.charging ? 'Charging' : b.plugged ? 'Plugged in' : b.minutesLeft > 0 ? Math.floor(b.minutesLeft / 60) + ' h ' + (b.minutesLeft % 60) + ' min left' : 'On battery', b.saver ? ' · Saver on' : '')))
    foot.append(el('small', { class: 'qlabel' }, 'Open in Windows Settings'), el('div', { class: 'qdoors' }, [['sound', 'Sound'], ['network', 'Network'], ['bluetooth', 'Bluetooth'], ['display', 'Display'], [b?.present ? 'battery' : 'power', b?.present ? 'Battery' : 'Power']].map(([p, t]) => btn('open:' + p, t, () => open(p), 'qchip'))))
    foot.append(el('button', { class: 'qrestart', type: 'button', 'data-k': 'restart', title: 'Restart Workstation (your chats stay)', onclick: e => { const b = e.currentTarget; b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin'); setTimeout(() => { close(); (window.__restart ?? (() => host({ t: 'restart' })))() }, matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.classList.contains('lessmotion') ? 0 : 260) } }, ic(G.restart), el('span', {}, 'Restart Workstation'))) /* one press: Workstation starts again; busy chats are asked about first (restart.js) */
    rows.push(foot)
    if (Q.test) rows.push(el('p', { class: 'qtest' }, 'Test copy of the shell: nothing is really changed.'))
    if (!linked && !Q.sound && !Q.wifi) return [el('div', { class: 'qrow note' }, el('span', {}, 'Waiting for the desktop\'s shell…'))]
    return rows
  }
  // Wi-Fi: on or off, the networks in range (strongest first), and joining one
  function wifiView() {
    const w = Q.wifi ?? {}, net = Q.net ?? {}
    const top = head('Wi-Fi', w.present && el('button', { class: 'qswitch', type: 'button', role: 'switch', 'data-k': 'wifi-sw', 'aria-checked': String(!!w.on), 'aria-label': 'Wi-Fi', disabled: !!w.switchOff && !w.on, onclick: () => radio('wifi', !w.on) }, el('i')))
    if (!w.present) return [top, el('div', { class: 'qempty' }, ic(net.kind === 'wired' ? G.wired : G.noNet, 'big'), el('b', {}, 'This PC has no Wi-Fi'), el('p', {}, net.kind === 'wired' ? 'It is on a wired network' + (net.internet === false ? ', with no internet right now.' : '.') : 'Plug in a network cable, or a Wi-Fi adapter.'), el('div', { class: 'btns' }, btn('open:network', 'Network settings', () => open('network'))))]
    if (!w.on) return [top, el('div', { class: 'qempty' }, ic(G.wifiOff, 'big'), el('b', {}, w.switchOff ? 'Wi-Fi is switched off' : 'Wi-Fi is off'), el('p', {}, w.switchOff ? 'Airplane mode or a switch on the PC turned it off.' : 'Turn it on to see the networks around you.'), el('div', { class: 'btns' }, !w.switchOff && btn('wifi-on', 'Turn Wi-Fi on', () => radio('wifi', true), 'main'), btn('open:wifi', 'Wi-Fi settings', () => open('wifi'))))]
    const why = netsWhy ?? w.why
    if (why === 'location') return [top, el('div', { class: 'qempty' }, ic(G.wifi(0), 'big'), el('b', {}, 'Windows needs location to name networks'), el('p', {}, 'Windows only says which Wi-Fi networks are near when apps may use your location.'), el('div', { class: 'btns' }, btn('open:location', 'Location settings', () => open('location'), 'main'), btn('open:wifi', 'Wi-Fi settings', () => open('wifi'))))]
    const list = (nets ?? []).slice().sort((a, b) => (b.connected - a.connected) || (b.signal - a.signal))
    const rows = list.map((n, i) => {
      const k = 'net:' + (n.ssid || '#' + i), me = pick === k, j = join && join.ssid === n.ssid ? join : null
      const row = el('div', { class: 'qnet' + (me ? ' open' : '') + (n.connected ? ' on' : '') },
        el('button', { class: 'qnrow', type: 'button', 'data-k': k, 'aria-expanded': String(me), onclick: () => { pick = me ? null : k; if (!me && join?.ssid !== n.ssid) join = null; paint() } },
          ic(G.wifi(bars(n.signal))), el('span', { class: 'qcut' }, el('b', { title: n.ssid || 'Hidden network' }, n.ssid || 'Hidden network'), el('small', {}, n.connected ? 'Connected' + (net.internet === false ? ', no internet' : '') : j?.stage === 'connecting' ? 'Joining…' : n.known ? 'Saved' : n.secured ? 'Needs a password' : 'Open network')), n.secured && ic(G.lock, 'small')))
      if (me) row.append(joinBox(n, j))
      return row
    })
    const more = el('div', { class: 'qfoot' }, el('div', { class: 'qdoors' }, btn('scan', scanning ? 'Looking…' : 'Look again', scan, 'qchip', { disabled: scanning }), btn('open:wifi', 'Wi-Fi settings', () => open('wifi'), 'qchip')))
    return [top, el('div', { class: 'qnets' }, rows.length ? rows : el('p', { class: 'muted qpadp' }, nets ? 'No networks in range.' : 'Looking for networks…')), more]
  }
  // the box under a network you tapped: Connect or Disconnect, and the password or Settings question when one comes
  function joinBox(n, j) {
    const box = el('div', { class: 'qjoin' })
    if (n.connected) { box.append(el('div', { class: 'btns' }, btn('disc', 'Disconnect', () => tried('wifi.disconnect').then(r => { if (r.ok) { pick = null; paint() } })))); return box }
    if (!n.ssid || (n.canJoin === false && !n.known) || j?.stage === 'settings') { box.append(el('p', {}, j?.why || (n.ssid ? 'This network can only be joined from Windows\' own Wi-Fi settings (it uses work or school sign-in, or very old security).' : 'A hidden network is joined from Windows\' own Wi-Fi settings, with its name.')), el('div', { class: 'btns' }, btn('open:wifi', 'Open Wi-Fi settings', () => open('wifi'), 'main'), btn('cancel', 'Cancel', () => { pick = null; join = null; paint() }))); return box }
    if (j?.stage === 'password') {
      const f = el('input', { class: 'dlg-in qpw', type: showPw ? 'text' : 'password', value: pw, 'data-k': 'pw', autocomplete: 'off', spellcheck: false, 'aria-label': 'Password for ' + n.ssid, placeholder: 'Password', oninput: e => { pw = e.target.value } })
      const send = () => { if (!pw) return f.focus(); connect(n, pw) }
      f.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send() } })
      box.append(j.why ? el('p', { class: 'qwarn' }, j.why) : el('p', {}, 'The password for ' + n.ssid + ':'), f, el('div', { class: 'btns' }, btn('show', showPw ? 'Hide password' : 'Show password', () => { showPw = !showPw; paint() }), btn('cancel', 'Cancel', () => { pick = null; join = null; pw = ''; paint() }), btn('join', 'Connect', send, 'main')))
      if (!j.asked) { j.asked = true; setTimeout(() => { if (box.isConnected) box.querySelector('.qpw')?.focus({ preventScroll: true }) }, 0) } /* the box takes the keyboard once, when it first shows */
      return box
    }
    if (j?.stage === 'connecting') { box.append(el('p', {}, 'Joining ' + n.ssid + '…'), el('div', { class: 'btns' }, btn('cancel', 'Stop waiting', () => { join = null; paint() }))); return box }
    if (j?.stage === 'failed') { box.append(el('p', { class: 'qwarn' }, j.why || 'It could not join.'), el('div', { class: 'btns' }, btn('again', 'Try again', () => connect(n), 'main'), btn('open:wifi', 'Wi-Fi settings', () => open('wifi')), btn('cancel', 'Cancel', () => { pick = null; join = null; paint() }))); return box }
    box.append(el('div', { class: 'btns' }, btn('join', 'Connect', () => connect(n), 'main'), btn('cancel', 'Cancel', () => { pick = null; paint() })))
    return box
  }
  async function connect(n, password) {
    join = { ssid: n.ssid, stage: 'connecting' }; paint()
    const r = await ask('wifi.connect', n.known && n.profile && !password ? { profile: n.profile } : password ? { ssid: n.ssid, password } : { ssid: n.ssid })
    if (join?.ssid !== n.ssid) return
    const d = r.data ?? {}
    if (!r.ok) join = { ssid: n.ssid, stage: 'failed', why: r.error }
    else if (d.needs === 'password') join = { ssid: n.ssid, stage: 'password' }
    else if (d.needs === 'settings') join = { ssid: n.ssid, stage: 'settings', why: d.why }
    else { join = { ssid: n.ssid, stage: 'connecting', profile: d.profile }; pw = '' }
    paint()
  }
  async function scan() { scanning = true; paint(); const r = await ask('wifi.list', { scan: true }); took(r); if (!r.ok || !r.data?.scanned) scanning = false; paint(); setTimeout(() => { if (scanning) { scanning = false; paint() } }, 8000) }
  const took = r => { if (r.ok && r.data) { nets = r.data.networks ?? []; netsWhy = r.data.why ?? null } }
  async function listNets(fresh) { const r = await ask('wifi.list'); took(r); paint(); if (fresh && r.ok && r.data?.on) scan() }
  // Bluetooth: on or off, and the paired devices
  function btView() {
    const bt = Q.bluetooth ?? {}
    const top = head('Bluetooth', bt.present && el('button', { class: 'qswitch', type: 'button', role: 'switch', 'data-k': 'bt-sw', 'aria-checked': String(!!bt.on), 'aria-label': 'Bluetooth', onclick: () => radio('bluetooth', !bt.on) }, el('i')))
    if (!bt.present) return [top, el('div', { class: 'qempty' }, ic(G.bluetooth, 'big'), el('b', {}, 'This PC has no Bluetooth'), el('p', {}, 'A small Bluetooth adapter in a USB port adds it.'), el('div', { class: 'btns' }, btn('open:bluetooth', 'Bluetooth settings', () => open('bluetooth'))))]
    if (!bt.on) return [top, el('div', { class: 'qempty' }, ic(G.bluetooth, 'big'), el('b', {}, 'Bluetooth is off'), el('p', {}, 'Turn it on to use your headphones, mouse or controller.'), el('div', { class: 'btns' }, btn('bt-on', 'Turn Bluetooth on', () => radio('bluetooth', true), 'main'), btn('open:bluetooth', 'Bluetooth settings', () => open('bluetooth'))))]
    const ds = (bt.devices ?? []).slice().sort((a, b) => b.connected - a.connected || String(a.name).localeCompare(b.name))
    return [top, el('div', { class: 'qnets' }, ds.length ? ds.map(d => el('div', { class: 'qnet' + (d.connected ? ' on' : '') }, el('div', { class: 'qnrow still' }, ic(G.bluetooth), el('span', { class: 'qcut' }, el('b', { title: d.name }, d.name || 'A device'), el('small', {}, d.connected ? 'Connected' : 'Paired, not connected'))))) : el('p', { class: 'muted qpadp' }, bt.devices ? 'Nothing is paired yet.' : 'Reading the paired devices…')),
      el('div', { class: 'qfoot' }, el('div', { class: 'qdoors' }, btn('open:bluetooth', 'Add or connect a device', () => open('bluetooth'), 'qchip main')))]
  }
  // which speakers or headphones play the sound
  function outView() {
    const s = Q.sound ?? {}, list = s.outputs ?? []
    return [head('Sound output'), el('div', { class: 'qnets' }, list.length ? list.map(o => el('div', { class: 'qnet' + (o.default ? ' on' : '') }, el('button', { class: 'qnrow', type: 'button', 'data-k': 'dev:' + o.id, 'aria-pressed': String(!!o.default), onclick: () => { if (!o.default) tried('sound.set', { device: o.id }) } }, ic(G.phones), el('span', { class: 'qcut' }, el('b', { title: o.name }, o.name || 'A device'), el('small', {}, o.default ? 'Playing the sound' : 'Tap to play the sound here')), o.default && ic(G.check, 'small')))) : el('p', { class: 'muted qpadp' }, 'No speakers or headphones are plugged in.')),
      el('div', { class: 'qfoot' }, el('div', { class: 'qdoors' }, btn('open:sound', 'Sound settings', () => open('sound'), 'qchip')))]
  }
  function powerView() {
    const p = Q.power ?? {}
    return [head('Power mode'), el('div', { class: 'qnets' }, MODES.map(([m, t, sub]) => el('div', { class: 'qnet' + (p.mode === m ? ' on' : '') }, el('button', { class: 'qnrow', type: 'button', 'data-k': 'mode:' + m, 'aria-pressed': String(p.mode === m), onclick: () => { if (p.mode !== m) tried('power.mode', { mode: m }).then(r => { if (r.ok) { Q.power = { ...Q.power, mode: m }; paint(); paintKey() } }) } }, ic(G.gauge), el('span', { class: 'qcut' }, el('b', {}, t), el('small', {}, sub)), p.mode === m && ic(G.check, 'small'))))),
      el('div', { class: 'qfoot' }, el('div', { class: 'qdoors' }, btn('open:power', 'Power settings', () => open('power'), 'qchip')))]
  }
  const go = v => { view = v; pick = null; join = null; paint(); if (v === 'wifi') listNets(true); if (v === 'bt') ask('bluetooth.list').then(r => { if (r.ok && r.data) { Q.bluetooth = r.data; paint() } }) }
  const radio = (kind, on) => tried('radio.set', { kind, on })
  // drawn again from scratch each time, but it moves as if it were the same: what was moving carries on (keep), rows that stay glide to their
  // new places and new ones rise in (flip, by key), a tile or switch that changed lights or slides over, the panel's height follows on a
  // spring, and a new view (a list) slides in from the side it was opened toward
  const DEEP = { main: 0, wifi: 1, bt: 1, out: 1, power: 1 }
  const ROWS = '.qtiles>.qtile,#qs3d>.qrow,#qs3d>.qsub,#qs3d>.qfoot,#qs3d>.qempty,#qs3d>.qhead,.qnets>.qnet,.qnets>p,#qs3d>.qtest'
  const rowKey = n => (n.classList.contains('qnet') ? 'net' : n.className.split(' ')[0]) + ':' + (n.querySelector('[data-k]')?.dataset.k ?? n.textContent.slice(0, 40))
  const tileKey = n => n.dataset.k ?? (n.classList.contains('qtile') ? 'tile:' + n.querySelector('[data-k]')?.dataset.k : null)
  const anyKey = n => n.matches(ROWS) ? 'r:' + rowKey(n) : n.classList.contains('qnets') ? 'r:qnets' : n.dataset.k /* a row's rise or glide, a tile's press and light, a button's press */
  let pressAt = null /* where the last press landed on a tile, so its light spreads from under the finger */
  function paint(force) {
    if (!made || qs.hidden && shown !== 'quick' && !force && !twin) return /* closed, it is still drawn while it is parked (its twin follows) */
    if (drag) return /* a slider under the hand: drawn again when it is let go */
    const f = document.activeElement, k = qs.contains(f) ? f.dataset?.k : null, scroll = qs.querySelector('.qnets')?.scrollTop ?? 0
    const live = !qs.hidden && qs.childElementCount > 1 /* more than its glass */, turn = live && qs.dataset.view !== view ? Math.sign((DEEP[view] ?? 1) - (DEEP[qs.dataset.view] ?? 1)) || 1 : 0
    const h0 = live ? qs.offsetHeight : null, was = live && !turn ? placesBy(qs.querySelectorAll(ROWS), rowKey) : null, carry = live ? keep(qs, ROWS + ',#qs3d>.qnets,[data-k]', anyKey) : null
    const before = live ? new Map([...qs.querySelectorAll('.qtile,.qswitch,.qnet')].map(n => [n.matches('.qnet') ? rowKey(n) : tileKey(n), { on: n.matches('.on,[aria-checked=true]'), open: n.matches('.open'), bg: n.matches('.qswitch') ? getComputedStyle(n).backgroundColor : null }])) : null
    qs.dataset.view = view
    qs.replaceChildren(qsArt.el, ...(view === 'wifi' ? wifiView() : view === 'bt' ? btView() : view === 'out' ? outView() : view === 'power' ? powerView() : main()).filter(Boolean))
    const l = qs.querySelector('.qnets'); if (l) l.scrollTop = scroll
    if (k) { const n = [...qs.querySelectorAll('[data-k]')].find(x => x.dataset.k === k); (n ?? qs).focus({ preventScroll: true }) }
    if (shown === 'quick') place(qs, qKey)
    if (shown !== 'quick' && twin) retwin()
    if (!live) return
    carry()
    if (turn) unart(qs.children).forEach((n, i) => spring(n, [{ opacity: 0, transform: `translateX(${turn * 34}px)` }, { opacity: 1, transform: 'none' }], 'pane', { delay: Math.min(8, i) * 18, fill: 'backwards' }))
    else if (![...qs.querySelectorAll('.qnet.open')].some(n => before.has(rowKey(n)) && !before.get(rowKey(n)).open)) flip(was, qs.querySelectorAll(ROWS), { key: rowKey, stagger: 16, rise: 8 }) /* a network's box opening pushes the rows below by itself */
    if (!turn) changedLooks(before)
    grow(qs, h0)
  }
  // what switched since the last drawing: a tile that came on floods with light from where it was pressed (or its middle) and settles lit;
  // one that went off lets its light drain; a switch's thumb travels over with a little overshoot, stretching as it goes; a network's
  // box opens downward on a spring
  function changedLooks(before) {
    if (calm()) return
    for (const t of qs.querySelectorAll('.qtile')) {
      const b = before.get(tileKey(t)), on = t.classList.contains('on'); if (!b || b.on === on) continue
      const r = t.getBoundingClientRect(), p = pressAt?.k === tileKey(t) && performance.now() - pressAt.t < 4000 ? pressAt : null
      t.style.setProperty('--px', Math.round(p ? p.x : r.width / 2) + 'px'); t.style.setProperty('--py', Math.round(p ? p.y : r.height / 2) + 'px')
      if (on) t.animate([{ opacity: .95, transform: 'scale(.2)' }, { opacity: .55, transform: 'scale(1.1)', offset: .45 }, { opacity: 0, transform: 'scale(1.6)' }], { pseudoElement: '::before', duration: 620, easing: 'cubic-bezier(.2,.7,.3,1)' })
      else t.animate([{ opacity: .45, transform: 'scale(1.2)' }, { opacity: 0, transform: 'scale(.6)' }], { pseudoElement: '::before', duration: 380, easing: 'cubic-bezier(.4,0,.6,1)' })
      spring(t.querySelector('.qt .qi'), [{ scale: on ? '.7' : '1.15' }, { scale: '1' }], 'pop')
    }
    for (const sw of qs.querySelectorAll('.qswitch')) {
      const b = before.get(tileKey(sw)), on = sw.getAttribute('aria-checked') === 'true'; if (!b || b.on === on) continue
      const i = sw.firstElementChild
      spring(i, [{ translate: on ? '0px 0px' : '20px 0px' }, { translate: on ? '20px 0px' : '0px 0px' }], 'snap', { v0: 2 })
      i.animate([{ scale: '1 1' }, { scale: '1.4 .82', offset: .3 }, { scale: '1 1' }], { duration: 320, easing: 'cubic-bezier(.3,.6,.3,1)' })
      if (b.bg) sw.animate([{ backgroundColor: b.bg }, { backgroundColor: getComputedStyle(sw).backgroundColor }], { duration: 240, easing: 'ease-out' })
    }
    for (const n of qs.querySelectorAll('.qnet.open')) {
      const b = before.get(rowKey(n)), j = n.querySelector('.qjoin'); if (!j || b?.open) continue
      const h = j.offsetHeight; spring(j, [{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }], 'glide') /* the panel's height follows on the same spring */; j.style.overflow = 'hidden'; setTimeout(() => { j.style.overflow = '' }, 700)
    }
  }
  async function refresh() { const r = await ask('quick.state'); if (r.ok && r.data) { const was = JSON.stringify(Q); Object.assign(Q, r.data); paintKey(); if (JSON.stringify(Q) !== was || !qs.childElementCount) paint(); told() } } /* drawn again only if something changed: opening shows what was last told at once (it is drawn already when parked), and this only catches up */

  // ---- the calendar: a month, today marked, and what is coming up (the home screen's "Coming up": S.snap.jobs)
  let month = null, chosen = null
  const dayKey = d => d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate()
  const jobs = () => (S.snap?.jobs ?? []).filter(j => j.at).map(j => ({ ...j, d: new Date(j.at) })).sort((a, b) => a.at - b.at)
  const firstDay = () => { try { const l = new Intl.Locale(navigator.language), w = l.getWeekInfo?.() ?? l.weekInfo; return (w?.firstDay ?? 7) % 7 } catch { return 0 } }
  function paintCal(keep) {
    const now = new Date(); month ??= new Date(now.getFullYear(), now.getMonth(), 1); const f = document.activeElement, k = cal.contains(f) ? f.dataset?.k : null
    const js = jobs(), has = new Set(js.map(j => dayKey(j.d))), start = firstDay(), lead = (month.getDay() - start + 7) % 7, from = new Date(month.getFullYear(), month.getMonth(), 1 - lead)
    const names = Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + ((start + i) % 7)).toLocaleDateString([], { weekday: 'narrow' })) /* 1 Jan 2023 was a Sunday */
    const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i), today = dayKey(d) === dayKey(now), sel = chosen && dayKey(d) === dayKey(chosen)
      return el('button', { type: 'button', class: 'cday' + (d.getMonth() !== month.getMonth() ? ' out' : '') + (today ? ' today' : '') + (sel ? ' sel' : '') + (has.has(dayKey(d)) ? ' has' : ''), 'data-k': 'd:' + dayKey(d), 'aria-label': d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) + (today ? ', today' : '') + (has.has(dayKey(d)) ? ', something planned' : ''), 'aria-pressed': String(!!sel), onclick: () => { const other = d.getMonth() !== month.getMonth(), dir = d < month ? -1 : 1; chosen = sel ? null : d; if (other) { step(dir, d) } else paintCal(); if (!sel) spring(cal.querySelector('.cday.sel'), [{ scale: '.72' }, { scale: '1' }], 'pop') } }, String(d.getDate())) })
    const step = (n, to) => { const g = shelve(); month = to ? new Date(to.getFullYear(), to.getMonth(), 1) : new Date(month.getFullYear(), month.getMonth() + n, 1); paintCal(); turnMonth(g, n) }
    const pickDay = chosen && dayKey(chosen) !== dayKey(now) ? chosen : null, list = pickDay ? js.filter(j => dayKey(j.d) === dayKey(pickDay)) : js.filter(j => j.at > Date.now()).slice(0, 4)
    const title = pickDay ? pickDay.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) : 'Coming up'
    const isNow = month.getFullYear() === now.getFullYear() && month.getMonth() === now.getMonth()
    cal.replaceChildren(calArt.el, ...[S.notesPanel?.(() => close(true))].filter(Boolean) /* the notifications, above the calendar (notes.js) */,
      el('div', { class: 'chead' }, el('b', {}, ...(t => { const m = /^(.*\d)(\s*)(\D+)$/.exec(t); return m ? [m[1], el('small', {}, m[2] + m[3])] : [t] })(clock(now))) /* the time large and light, AM or PM small beside it */, el('span', {}, now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }))),
      el('div', { class: 'cnav' }, el('button', { class: 'qback', type: 'button', 'data-k': 'prev', 'aria-label': 'Month before', onclick: () => step(-1) }, ic(G.back)), el('b', { 'aria-live': 'polite' }, month.toLocaleDateString([], { month: 'long', year: 'numeric' })), el('button', { class: 'qback', type: 'button', 'data-k': 'next', 'aria-label': 'Month after', onclick: () => step(1) }, ic(G.next)), el('button', { class: 'btn qchip', type: 'button', 'data-k': 'today', disabled: isNow && !chosen, onclick: () => { const back = new Date(now.getFullYear(), now.getMonth(), 1), dir = Math.sign(back - month); chosen = null; if (dir) step(dir, back); else paintCal(); next(() => pulseToday(dir ? 260 : 0)) } }, 'Today')),
      el('div', { class: 'cgrid', role: 'group', 'aria-label': 'Days', onwheel: wheel }, names.map(n => el('span', { class: 'cwk', 'aria-hidden': 'true' }, n)), el('div', { class: 'cwin' }, el('div', { class: 'cmonth' }, days))),
      el('div', { class: 'cup' }, el('h4', {}, title), list.length ? list.map(j => el('button', { class: 'crow', type: 'button', 'data-k': 'job:' + j.at + j.name, onclick: () => { close(true); focus?.('runs') } }, el('b', {}, pickDay ? clock(j.at) : (dayKey(j.d) === dayKey(now) ? clock(j.at) : j.d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' + clock(j.at))), el('span', { class: 'qcut' }, j.name || j.title || 'A job', j.project && el('small', {}, ' · ' + j.project)))) : el('p', { class: 'muted' }, pickDay ? 'Nothing planned that day.' : 'Nothing scheduled.')), ...[S.clockLine?.(() => close(true))].filter(Boolean)) /* the next alarm and a button to the Clock (tools.js) */
    if (k) { const n = [...cal.querySelectorAll('[data-k]')].find(x => x.dataset.k === k); (n ?? cal).focus({ preventScroll: true }) }
    if (shown === 'cal' && !keep) place(cal, cKey)
  }

  // a month turning: the old one is lifted off as a copy (with no buttons in it) and slides out one way while the new one slides in from the
  // other, both on one spring; turning again before it lands carries on from where they are, with the speed they had, like a wheel
  let turned = 0, spun = 0
  function shelve() { const m = cal.querySelector('.cmonth'); if (!m || calm() || cal.hidden) return null; const w = m.parentNode, g = m.cloneNode(true); g.style.transform = ''; return { g, off: m.getBoundingClientRect().left - w.getBoundingClientRect().left } }
  function turnMonth(s, dir) {
    if (!s) return
    const w = cal.querySelector('.cwin'), m = w?.querySelector('.cmonth'); if (!m) return
    const W = w.offsetWidth + 18, quick = performance.now() - turned < 500, v0 = quick ? 2.5 : 0; turned = performance.now()
    s.g.className = 'cmonth cghost'; s.g.setAttribute('aria-hidden', 'true'); s.g.inert = true
    for (const b of s.g.querySelectorAll('.cday')) { b.className = b.className.replace(/\bcday\b/, 'cdg'); b.removeAttribute('data-k') }
    w.append(s.g)
    const a = spring(s.g, [{ transform: `translateX(${s.off.toFixed(1)}px)`, opacity: 1 }, { transform: `translateX(${-dir * W}px)`, opacity: .2 }], 'glide', { v0 }); if (a) a.finished.then(() => s.g.remove(), () => s.g.remove()); else s.g.remove()
    spring(m, [{ transform: `translateX(${(s.off + dir * W).toFixed(1)}px)` }, { transform: 'none' }], 'glide', { v0 })
    spring(cal.querySelector('.cnav b'), [{ opacity: 0, transform: `translateX(${dir * 16}px)` }, { opacity: 1, transform: 'none' }], 'pane')
    lightDots(200)
  }
  // the wheel turns months too (as on Windows' own calendar), one a notch; a fast spin turns them quickly
  function wheel(e) { e.preventDefault(); spun += e.deltaY; const t = performance.now(); if (Math.abs(spun) < 50 || t - wheel.t < 110) return; wheel.t = t; const n = Math.sign(spun); spun = 0; chosen = null; const g = shelve(); month = new Date(month.getFullYear(), month.getMonth() + n, 1); paintCal(); turnMonth(g, n) }
  // today's circle lands with a small bounce and sends out one ring of light, once; the days with something planned light their dots
  function pulseToday(delay = 0) { const t = cal.querySelector('.cday.today'); if (!t || calm()) return; spring(t, [{ scale: '.6' }, { scale: '1' }], 'pop', { delay, fill: 'backwards' }); t.animate([{ opacity: .9, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.9)' }], { pseudoElement: '::before', duration: 900, delay: delay + 140, easing: 'cubic-bezier(.2,.6,.3,1)', fill: 'backwards' }) }
  function lightDots(delay = 0) { if (calm()) return; [...cal.querySelectorAll('.cmonth:not(.cghost) .cday.has')].forEach((d, i) => d.animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1.6)', opacity: 1, offset: .5 }, { transform: 'scale(1)', opacity: 1 }], { pseudoElement: '::after', duration: 520, delay: delay + Math.min(10, i) * 45, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'backwards' })) }

  // ---- the volume pop-up: a small piece of glass over the middle of the bar for a moment after a volume key
  // it rises with weight (a small bounce as it lands), and its level has mass: a change slides the bar there with a little overshoot and the
  // number counts along. The first time it shows, it simply shows the level
  const lvl = { sp: new Spring(0, 260, 19), bar: null, num: null }
  lvl.l = loop(dt => { const b = lvl.sp.step(dt), x = Math.max(0, Math.min(100, lvl.sp.x[0])); if (lvl.bar) lvl.bar.style.width = x.toFixed(2) + '%'; if (lvl.num) lvl.num.textContent = String(Math.round(x)); return b })
  function popVolume(key) {
    const s = Q.sound ?? {}, o = s.output, i = s.input, mic = key === 'mic'
    if (mic ? !i : !o) return
    const v = mic ? null : pct(o.volume), muted = mic ? i.muted : o.muted, fresh = vol.hidden || vol.classList.contains('out')
    vol.replaceChildren(...[volArt.el, ic(mic ? (muted ? G.micOff : G.mic) : muted ? G.mute : G.speaker(v > 60 ? 2 : v > 0 ? 1 : 0)), mic ? el('b', {}, muted ? 'Microphone off' : 'Microphone on') : el('span', { class: 'vbar' + (muted ? ' muted' : ''), style: `--v:${v}%` }, el('i')), !mic && el('b', { class: 'qnum' }, muted ? 'Muted' : String(v))].filter(Boolean)) /* replaceChildren would write a false as text */
    vol.setAttribute('aria-label', mic ? (muted ? 'Microphone off' : 'Microphone on') : muted ? 'Sound muted' : 'Volume ' + v)
    const A = rest(document.getElementById('ask')), shelf = rest(document.getElementById('shelf3d'))
    vol.hidden = false; const w = vol.offsetWidth, mid = A ? A.left + A.width / 2 : innerWidth / 2
    vol.style.left = Math.round(Math.max(12, Math.min(innerWidth - w - 12, mid - w / 2))) + 'px'; if (low()) { vol.style.top = ''; vol.style.bottom = Math.round(innerHeight - (shelf ? shelf.top : innerHeight - 160) + 34) + 'px' } else { vol.style.bottom = ''; vol.style.top = Math.round(barBox().bottom + 16) + 'px' }
    lvl.bar = vol.querySelector('.vbar i'); lvl.num = muted || mic ? null : vol.querySelector('.qnum')
    if (lvl.bar) { lvl.bar.style.width = Math.max(0, Math.min(100, lvl.sp.x[0])).toFixed(2) + '%'; if (fresh || calm()) { lvl.sp.set(v, true); lvl.l.stop(); lvl.bar.style.width = v + '%' } else { lvl.sp.set(v); lvl.l.go() } if (lvl.num && !lvl.l.on) lvl.num.textContent = String(v) }
    for (const a of vol.getAnimations()) if (a.id === 'vout') a.cancel()
    if (fresh) { vol.classList.remove('out'); vol.classList.add('in'); if (!calm()) { vol.style.opacity = '0'; next(() => { vol.style.opacity = ''; spring(vol, [{ transform: 'translateY(22px) scale(.9)' }, { transform: 'none' }], 'drop', { id: 'vin' }); vol.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110 }) }) } }
    else spring(vol.querySelector('.qi'), [{ scale: key === 'down' ? '.82' : '1.2' }, { scale: '1' }], 'pop') /* another press: the speaker nods */
    clearTimeout(popVolume.t); popVolume.t = setTimeout(() => {
      vol.classList.remove('in'); vol.classList.add('out'); const end = () => { if (vol.classList.contains('out')) { vol.hidden = true; vol.classList.remove('out') } }
      if (calm()) return end(); vol.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(12px) scale(.95)' }], { duration: 220, easing: 'cubic-bezier(.4,0,1,.6)', fill: 'forwards', id: 'vout' }).finished.then(a => { end(); a.cancel() }, () => {})
    }, 1600)
  }

  // ---- AutoPlay: a drive was plugged in. A question card with its answers to tap; it goes when answered or when the drive is taken out
  const asking = new Map() /* drive letter -> its card */
  const driveName = d => (d.label || (d.kind === 'cdrom' ? 'Disc' : d.kind === 'removable' ? 'USB drive' : 'Drive')) + ' (' + d.letter + ':)'
  const gbs = b => b >= 1e12 ? (b / 1e12).toFixed(1) + ' TB' : b >= 1e9 ? Math.round(b / 1e9) + ' GB' : b > 0 ? Math.round(b / 1e6) + ' MB' : ''
  const HAS = { pictures: 'photos', videos: 'videos', music: 'music', installer: 'a program to install' }
  function placeCards() {
    const A = rest(document.getElementById('ask')), shelf = rest(document.getElementById('shelf3d')); if (!A) return
    const room = innerWidth - A.right - 40
    cards.style.right = '24px'; cards.style.width = room >= 300 ? Math.min(380, room) + 'px' : ''
    if (!low()) { cards.style.bottom = ''; cards.style.top = Math.round(A.bottom + 16) + 'px'; cards.style.flexDirection = 'column' } /* the bar at the top: under it */
    else { cards.style.top = ''; cards.style.bottom = Math.round(room >= 300 ? innerHeight - A.top + 14 : innerHeight - Math.min(A.top, shelf?.top ?? A.top) + 46) + 'px' }
  }
  addEventListener('resize', placeCards)
  /* AutoPlay's cards stand in a pile (refinement pass 4): one put on it lands and the ones already there take its weight, each knocked a little
     after the one before, overshooting and settling; one taken out lets the rest fall into its room and bounce once as they land. With the bar
     at the top the pile hangs down, so the new one pushes the others along and they glide there. Less motion: they are just there */
  const pile = () => [...cards.querySelectorAll(':scope>.ap')].filter(n => !n.classList.contains('gone') && !n.ending)
  function stack(card, hit = 130) {
    const was = calm() ? null : new Map(pile().map(n => [n, n.getBoundingClientRect().top]))
    cards.prepend(card); for (const c of [...cards.querySelectorAll(':scope>.ap')].slice(3)) c.remove()
    placeCards(); if (!was) return
    let i = 0; for (const n of pile()) {
      if (n === card || !was.has(n)) continue; const dy = was.get(n) - n.getBoundingClientRect().top
      if (Math.abs(dy) > .5) spring(n, [{ translate: `0 ${dy.toFixed(1)}px` }, { translate: '0 0' }], 'land', { id: 'ap:shove' }) /* pushed along: it glides there */
      spring(n, [{ translate: '0 0', scale: '1' }, { translate: `0 ${(4.5 - i * 1.2).toFixed(1)}px`, scale: '1.01 .985', offset: .22 }, { translate: '0 0', scale: '1' }], 'drop', { delay: hit + i * 40, composite: 'add', id: 'ap:bump' }); i++ /* and knocked by the one landing */
    }
  }
  function unstack(card) {
    const rest = pile().filter(n => n !== card), was = calm() ? null : new Map(rest.map(n => [n, n.getBoundingClientRect().top]))
    card.remove(); if (!was) return
    for (const n of rest) { const dy = was.get(n) - n.getBoundingClientRect().top; if (Math.abs(dy) > .5) spring(n, [{ translate: `0 ${dy.toFixed(1)}px` }, { translate: '0 0' }], 'drop', { id: 'ap:fall' }) } /* they fall into its room and bounce once */
  }
  function driveAdded(d) {
    if (!d?.letter || d.ready === false) return
    asking.get(d.letter)?.remove()
    const root = d.letter + ':\\', nm = driveName(d), on = (d.has ?? []).map(h => HAS[h]).filter(Boolean)
    const card = el('div', { class: 'ap glass3d', role: 'alertdialog', 'aria-label': 'What should happen with ' + nm + '?', 'data-letter': d.letter })
    const answer = (k, t, fn, cls) => btn(k, t, () => fn(), cls)
    const end = () => { card.classList.add('gone'); asking.delete(d.letter); setTimeout(() => unstack(card), 260) }
    const ask1 = () => card.replaceChildren(
      el('div', { class: 'aphead' }, ic(G.drive, 'big'), el('span', {}, el('b', {}, 'What should happen with ' + nm + '?'), el('small', {}, [gbs(d.size), on.length ? 'has ' + on.join(', ') : ''].filter(Boolean).join(' · ') || 'Just plugged in'))),
      el('div', { class: 'btns' }, answer('files', 'Open in Files', () => { end(); browse?.(root) }, 'main'), (d.has ?? []).includes('pictures') && answer('import', 'Import photos', () => importPics(card, d, nm, end)), answer('nothing', 'Nothing', end), more?.autoplay(d, end)))
    ask1(); card.end = end; asking.set(d.letter, card); cards.prepend(card)
    for (const c of [...cards.querySelectorAll(':scope>.ap')].slice(3)) c.remove()
    placeCards()
    if (!calm()) { card.style.opacity = '0'; next(() => { card.style.opacity = ''; spring(card, [{ transform: 'translateX(56px) scale(.95)' }, { transform: 'none' }], 'drop'); card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 }) }) } /* slides in with momentum and lands */
  }
  function importPics(card, d, nm, end) {
    const root = d.letter + ':\\'
    card.replaceChildren(el('div', { class: 'aphead' }, ic(G.drive, 'big'), el('span', {}, el('b', {}, 'Copying the photos from ' + nm + '…'), el('small', { class: 'apnow' }, 'Into your Pictures folder. The drive itself is not changed.'))), el('div', { class: 'vbar wide', style: '--v:0%' }, el('i')))
    card.importing = root; engine({ t: 'drive.import', root, name: d.label || d.letter })
    card.done = m => {
      if (m.state === 'copying') { card.querySelector('.vbar')?.style.setProperty('--v', Math.round(100 * m.done / Math.max(1, m.total)) + '%'); const s = card.querySelector('.apnow'); if (s) s.textContent = m.done + ' of ' + m.total; return }
      card.importing = null
      const head = m.state === 'done' ? (m.copied ? 'Copied ' + m.copied + (m.copied === 1 ? ' photo or video' : ' photos and videos') + ' from ' + nm : m.total ? 'Everything on ' + nm + ' was already in Pictures' : 'No photos or videos were found on ' + nm) : 'The photos could not all be copied'
      const sub = m.state === 'done' ? (m.to ? 'Into ' + m.to.split('\\').slice(-2).join(' › ') + (m.skipped ? ' · ' + m.skipped + ' already there' : '') : '') : m.why
      card.replaceChildren(el('div', { class: 'aphead' }, ic(m.state === 'done' ? G.check : G.drive, 'big'), el('span', {}, el('b', {}, head), sub && el('small', {}, sub))), el('div', { class: 'btns' }, m.to && btn('see', 'Open in Files', () => { end(); browse?.(m.to) }, 'main'), btn('ok', 'OK', end)))
    }
  }
  hear('drive.import', m => { for (const c of cards.querySelectorAll(':scope>.ap')) if (c.importing === m.root) c.done(m) })

  // ---- a phone or camera plugged in (Phones.cs): not a drive, so a card of its own. Import photos copies every photo and video on it
  // into Pictures\From <name>\<the day each was taken> (never over anything, only what is new); Open in Files shows it under This PC.
  // The card slides in with momentum and lands; the phone in it gives a small nod as if set down; while it imports, the bar's fill has
  // mass (a spring chases the real amount, so a burst of small photos never makes it jerk). Unplugged, the
  // card drops away (unless it is importing: then it says the phone went, and how many came first). Less motion: it simply shows.
  const phoneCards = new Map() /* device id -> its card */
  const bytes = b => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : b > 0 ? Math.max(1, Math.round(b / 1e3)) + ' KB' : '0 KB'
  const KIND = { phone: 'Phone', camera: 'Camera', device: 'Portable device' }
  function phoneAdded(d) {
    if (!d?.id) return
    phoneCards.get(d.id)?.remove()
    const nm = d.name || 'Your phone', glyph = d.kind === 'camera' ? G.camera : G.phone
    const card = el('div', { class: 'ap glass3d phone', role: 'alertdialog', 'aria-label': 'What should happen with ' + nm + '?', 'data-device': d.id })
    const end = (how = 'gone') => { if (!card.isConnected || card.ending) return; card.ending = true; phoneCards.delete(d.id); card.bar?.l.stop()
      if (calm() || how === 'answered') { card.classList.add('gone'); setTimeout(() => unstack(card), 260); return }
      card.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(34px) rotate(-2.5deg) scale(.95)', opacity: 0 }], { duration: 340, easing: 'cubic-bezier(.55,0,.9,.45)', fill: 'forwards' }).finished.then(() => unstack(card), () => unstack(card)) } /* answered or unplugged: it falls away, speeding up as a dropped thing does, and the pile closes up */
    const lead = () => d.locked ? 'Unlock it and pick File transfer on its screen to see its photos.' : (KIND[d.kind] ?? 'Phone') + ' · Import its photos and videos by the day they were taken, or look through it.'
    const ask1 = () => card.replaceChildren(
      el('div', { class: 'aphead' }, ic(glyph, 'big dev'), el('span', {}, el('b', {}, nm + ' is plugged in'), el('small', { class: 'aplead' }, lead()))),
      el('div', { class: 'btns' }, btn('import', 'Import photos', () => importPhone(card, d, nm, end), 'main'), btn('files', 'Open in Files', () => { end('answered'); browse?.(d.path) }), btn('nothing', 'Nothing', () => end('answered'))))
    ask1(); card.end = end; card.lead = () => { const s = card.querySelector('.aplead'); if (s) s.textContent = lead() }; card.device = d
    phoneCards.set(d.id, card); stack(card)
    if (!calm()) { card.style.opacity = '0'; next(() => { card.style.opacity = ''; spring(card, [{ transform: 'translateX(56px) scale(.95)' }, { transform: 'none' }], 'drop'); card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 }); const i = card.querySelector('.qi'); if (i) spring(i, [{ transform: 'translateY(-7px) rotate(-9deg)' }, { transform: 'none' }], 'drop', { delay: 90 }) }) } /* the card lands, then the phone in it is set down */
  }
  function importPhone(card, d, nm, end) {
    const bar = el('div', { class: 'vbar wide apbar', role: 'progressbar', 'aria-label': 'How far the import is' }, el('i')), now = el('small', { class: 'apnow' }, 'Looking for photos and videos…'), what = el('small', { class: 'apwhat' })
    const stop = btn('stop', 'Stop', () => { if (card.job) ask('phones.stop', { job: card.job }); stop.disabled = true }), h0 = card.offsetHeight
    card.replaceChildren(el('div', { class: 'aphead' }, ic(d.kind === 'camera' ? G.camera : G.phone, 'big dev'), el('span', {}, el('b', {}, 'Importing from ' + nm + '…'), now, what)), bar, el('div', { class: 'btns one' }, stop))
    card.classList.add('finding'); card.importing = true; grow(card, h0, 'land') /* the card's height follows what it holds on a spring, never a jump */
    if (!calm()) { const i = card.querySelector('.qi'); if (i) spring(i, [{ transform: 'translateY(-5px) rotate(8deg)' }, { transform: 'none' }], 'drop') } /* the phone is picked up to be read */
    /* the fill: a spring toward the real amount (mass, no jerks); Less motion: the amount itself */
    const fill = bar.firstChild, sp = new Spring(0, 160, 24); let last = 0 /* on the real clock, in small steps: a slow frame never lets the fill fall behind */
    card.bar = { l: loop(() => { const t = performance.now(); let left = last ? Math.min(.25, (t - last) / 1000) : 1 / 60, b = true; last = t; while (left > 1e-4) { const h = Math.min(1 / 60, left); b = sp.step(h); left -= h } fill.style.width = Math.max(0, Math.min(100, sp.x[0])).toFixed(2) + '%'; if (!b) last = 0; return b }) }
    const to = v => { if (calm()) { sp.set(v, true); fill.style.width = v + '%' } else { sp.set(v); card.bar.l.go() } }
    ask('phones.import', { path: d.path, name: nm }).then(r => { if (!r.ok) return card.done({ state: 'failed', why: r.error }); card.job = r.data.job; for (const m of card.early ?? []) if (m.job === card.job) card.done(m); card.early = null })
    card.done = m => {
      if (m.state === 'finding') { now.textContent = m.found ? 'Looking… ' + m.found.toLocaleString() + ' found so far' : 'Looking for photos and videos…'; return }
      if (m.state === 'copying') {
        if (card.classList.contains('finding')) { card.classList.remove('finding'); fill.style.width = '0%' }
        to(Math.max(2, m.pct ?? 0)); now.textContent = m.done.toLocaleString() + ' of ' + m.total.toLocaleString() + (m.all ? ' · ' + bytes(m.bytes) + ' of ' + bytes(m.all) : ''); what.textContent = m.item ?? ''; return
      }
      card.importing = false; card.job = null; card.classList.remove('finding'); card.bar.l.stop(); const h1 = card.offsetHeight
      const ok = m.state === 'done', got = m.copied ?? 0, days = m.days?.length ?? 0
      const head = ok ? (m.stopped ? 'Stopped. ' + got.toLocaleString() + ' came in first' : got ? 'Imported ' + got.toLocaleString() + (got === 1 ? ' photo or video' : ' photos and videos') + ' from ' + nm : m.total ? 'Everything on ' + nm + ' was already in Pictures' : 'No photos or videos on ' + nm) : 'The import stopped'
      const sub = ok ? [m.to && got ? 'Into Pictures › ' + m.to.split('\\').pop() + (days > 1 ? ', in ' + days + ' days' : days === 1 ? ', ' + m.days[0].day : '') : '', m.skipped ? m.skipped.toLocaleString() + ' there already' : '', !m.total && !m.stopped ? 'Unlock it and pick File transfer on its screen, then try again.' : '', m.failed ? m.failed + ' could not be read' : ''].filter(Boolean).join(' · ') : m.why
      card.replaceChildren(el('div', { class: 'aphead' }, ic(ok && !m.stopped && (got || m.total) ? G.check : d.kind === 'camera' ? G.camera : G.phone, 'big'), el('span', {}, el('b', {}, head), sub && el('small', {}, sub))),
        el('div', { class: 'btns' }, m.to && got ? btn('see', 'Open in Files', () => { end('answered'); browse?.(m.to) }, 'main') : !m.total && ok && !m.stopped ? btn('again', 'Try again', () => importPhone(card, d, nm, end), 'main') : null, btn('ok', 'OK', () => end('answered'))))
      grow(card, h1, 'land')
      if (!calm()) { const i = card.querySelector('.qi'); if (i) spring(i, [{ transform: 'scale(.4) rotate(-20deg)' }, { transform: 'none' }], 'drop') /* the tick pops in with a bounce */
        spring(card, [{ scale: '1' }, { scale: '1.018 .975', offset: .2 }, { scale: '1' }], 'snap', { composite: 'add' }) /* and the card gives a small thump as the last one lands */
        if (ok && got) spring(card, [{ boxShadow: 'inset 0 0 0 1px rgba(126,226,168,.75),0 0 26px -6px rgba(126,226,168,.7)' }, {}], 'glide', { duration: 900, easing: 'ease-out' }) } /* its edge lights green once */
    }
  }
  hear('shell.ev', m => {
    if (!shell) return; const d = m.data ?? {}
    if (m.ev === 'phone.added') phoneAdded(d)
    else if (m.ev === 'phone.ready') { const c = phoneCards.get(d.id); if (c && c.device) { c.device.locked = !!d.locked; if (d.path) c.device.path = d.path; c.lead() } } /* path: This PC's own name for it */
    else if (m.ev === 'phone.removed') { const c = phoneCards.get(d.id); if (c && !c.importing) c.end(); else if (c) phoneCards.delete(d.id) }
    else if (m.ev === 'phones.import') for (const c of cards.querySelectorAll(':scope>.ap.phone')) { if (c.job === d.job) c.done(d); else if (c.importing && c.job == null) (c.early ??= []).push(d) }
  })

  // ---- the shell core's news
  const WIFI = {
    connected: (w, d) => { if (join && (!join.ssid || join.ssid === w.ssid || join.ssid === d.profile)) { join = null; pick = null } say('Wi-Fi: connected to ' + (w.ssid || 'the network') + '.') },
    failed: (w, d) => { const ss = join?.ssid ?? d.profile; if (join) join = d.wrongPassword ? { ssid: join.ssid, stage: 'password', why: 'That password did not work. Try it again.' } : { ssid: join.ssid, stage: 'failed', why: 'It could not join' + (d.reason ? ': ' + d.reason : '.') }; say('Wi-Fi: could not join ' + (ss || 'the network') + (d.wrongPassword ? ' (the password was not right).' : d.reason ? ': ' + d.reason : '.')) },
    disconnected: () => say('Wi-Fi: disconnected.'),
    'adapter-added': () => say('A Wi-Fi adapter was plugged in.'),
    'adapter-removed': () => say('The Wi-Fi adapter was taken out.'),
    scanned: () => { scanning = false; if (shown === 'quick' && view === 'wifi') listNets() },
    'scan-failed': () => { scanning = false },
  }
  function changed(d) {
    const what = d.what; if (what && d[what] !== undefined) Q[what] = d[what]
    if (what === 'wifi' && d.event) WIFI[d.event]?.(Q.wifi ?? {}, d)
    if (what === 'radios' && d.error) say('That could not be switched: ' + d.error)
    if (what === 'sound' && d.key) popVolume(d.key)
    if (what === 'wifi' && shown === 'quick' && view === 'wifi' && !d.event && (Q.wifi?.on && !nets)) listNets()
    paintKey(); if (shown === 'quick' || twin) paint(); told()
  }
  function make() {
    if (made) return; made = true
    document.head.append(el('link', { rel: 'stylesheet', href: new URL('./quick.css', import.meta.url).href }))
    document.body.append(qs, cal, vol, cards)
    more = quickMore({ Q, ask, say, el, btn, ic, paint, paintKey, cards, placeCards, open, stack, unstack })
    press(qs, '.qtile,.qicon:not(.still),.qback,.qswitch,.btn,button.qnrow,.qbat,.qrow>.qmore'); press(cal, '.cday,.qback,.btn,.crow,.nmore,.ntx'); press(cards, '.btn')
    qs.addEventListener('pointerdown', e => { const t = e.target.closest('.qtile'); if (!t) return; const r = t.getBoundingClientRect(); pressAt = { k: tileKey(t), x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() } })
    bar?.extra?.(qKey); bar?.extra?.(cKey); paintKey(); paintClock()
    S.paintClockKey = () => paintClock(); S.placeCal = h0 => { if (shown === 'cal') { place(cal, cKey); grow(cal, h0) } } /* for notes.js: its count on the key, and the list growing */
  }
  hear('shell', m => { if (S.screen || m.barwin && !S.barwin) return; /* the taskbar, and so this, is on the main screen only, and on the bar's own window when it has one (barwin.js) */ shell = true; linked = !!m.on; make(); if (linked) { refresh().then(() => parkSoon(600)) } else if (twin) unpark() })
  hear('shell.re', m => { const f = waiting.get(m.id); if (f) { waiting.delete(m.id); f(m) } })
  hear('shell.ev', m => { if (!shell) return; const d = m.data ?? {}; if (m.ev === 'quick.changed') changed(d); else if (m.ev === 'drive.added') driveAdded(d); else if (m.ev === 'drive.removed') { const c = asking.get(d.letter); if (c && !c.importing) c.end() } })
  hear('shell.key', m => { if (!shell) return; const k = window.__keysIn, t0 = stamp(), had = !!twin; if (m.action === 'quick') { toggle('quick', 'key'); mark('quick', k, t0, had ? 'twin' : 'drawn') } else if (m.action === 'notifications') { toggle('cal', 'key'); mark('cal', k, t0, had ? 'twin sent away' : 'drawn') } }) /* Win+A, and Win+N (Windows shows its calendar there) */
  // each Win+A and Win+N timed hop by hop, on one clock (ms since 1970): the key going down in the core (at), the line reaching this page
  // (page), this code (js, done), the next two frames' starts (raf1, raf2); the host's hops come after ({t:'bar.trace'}: off the pipe, on its
  // thread, the window's shape taken, the page told). Read by tests\bench (window.__qsTrace); nothing else uses it
  const T = window.__qsTrace = [], stamp = () => performance.timeOrigin + performance.now()
  function mark(what, k, js, how) {
    const e = { what, at: k?.action === (what === 'cal' ? 'notifications' : 'quick') ? k.at : null, page: k?.page, js, done: stamp(), how, open: shown }
    T.push(e); if (T.length > 40) T.shift(); requestAnimationFrame(a => { e.raf1 = performance.timeOrigin + a; requestAnimationFrame(b => { e.raf2 = performance.timeOrigin + b }) })
  }
  hear('bar.trace', m => { if (m.key && m.key !== 'quick' && m.key !== 'cal') return; const e = T.findLast(x => !x.host); if (e) e.host = { recv: m.recv, ui: m.ui, grown: m.grown, posted: m.posted, how: m.how } })
  window.__quick = { parked: () => !!twin, park: on => { noPark = !on; if (noPark) unpark(); else parkSoon(50); return !!on } /* checks and the bench: parking off, to time the drawn way */, moving: () => lvl.l.on || [...SL.values()].some(x => x.busy), get shown() { return shown }, get view() { return view }, state: () => Q, nets: () => nets, join: () => join, show, close, cards: () => [...cards.querySelectorAll(':scope>.ap')].map(c => ({ letter: c.dataset.letter, text: c.textContent })) }
  // the island's own Quick settings tab (island-quick.js) draws these same sections and sends these same requests: nothing is worked out
  // twice. Its arrows open this panel on the page they name (the Wi-Fi networks, Bluetooth devices, speakers, power mode)
  function told() { for (const f of ears) { try { f() } catch {} } }
  window.__quick.island = {
    state: () => Q, ready: () => made && (linked || !!Q.sound || !!Q.wifi), refresh: () => refresh(),
    radio: (kind, on) => radio(kind, on), sound: o => tried('sound.set', o), brightness: (screen, value) => tried('brightness.set', { screen, value }),
    night: () => { const t = more?.night(); return t ? { sub: t[3], on: !!t[4], toggle: async () => { await t[5](); told() }, open: t[6].fn } : null },
    settings: page => open(page), panel: v => { show('quick'); if (v && v !== 'main') go(v) },
    hear: f => { ears.add(f); return () => ears.delete(f) },
  }
}
