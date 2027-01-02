// The 3D bar (Settings > Look > 3D bar, experimental; on unless switched off). The ask bar as a thick block of glass. Its buttons are small
// glass keys on the block's top: Resting (Settings > Look > Bar keys; the usual) leans them back gently, all alike, and one lifts and
// straightens a little under the hand or keyboard focus; Floating stands them on the top and one springs up. Its neighbours lift a
// little, and its name shows above it. The plan gauges move into the bar, just left
// of Ask: the ring and its percentage inside, each one's name and time left lying on the top above it. The keys and gauges are the very
// same elements (same ids, same clicks), only moved; switching it off puts each one back where it was, so the flat bar is exactly as before. Nothing moves while nothing happens: the springs run only while they
// settle, at most 60 frames a second, and with Less motion things only light up.
// In the whole-desktop edition (Workstation started by the shell core, so no Windows taskbar) the bar is the taskbar: open apps stand beside
// its own keys as keys of the same glass, with the app's icon on them, and one more key opens a glass row of the tray's icons. They lift,
// light, show their name and take a press exactly as the bar's own keys do. See "open apps and tray icons" below. Apps you pin stand first,
// open or not, and an open pinned app is its pinned key: see "pinned apps" below. Several windows of one app share one key, as Windows groups
// them: see "several windows of one app" below.
import { el, host, engine, on as hear, emit, away, rest, size } from './link.js'
import { openApp, appDef } from './appwin.js'
import { feel, calm } from './motion.js'
import { liquidGlass } from './liquidglass.js' /* the apps' bar as liquid glass: their colours flowing in swirls under the keys */
const IDS = ['brain', 'mic', 'play', 'chat2', 'web', 'pic', 'gear']
// line drawings on a 24 by 24 grid, drawn in the theme's light (the colour comes from CSS; these are only the shapes)
const ICON = {
  brain: '<path d="M10 3.6c.7 4.5 2.9 6.7 7.4 7.4-4.5.7-6.7 2.9-7.4 7.4-.7-4.5-2.9-6.7-7.4-7.4 4.5-.7 6.7-2.9 7.4-7.4z"/><path d="M18.4 14.3c.3 1.8 1.1 2.6 2.9 2.9-1.8.3-2.6 1.1-2.9 2.9-.3-1.8-1.1-2.6-2.9-2.9 1.8-.3 2.6-1.1 2.9-2.9z"/><circle cx="18.6" cy="5.2" r=".7"/>',
  mic: '<rect x="9" y="2.8" width="6" height="11.4" rx="3"/><path d="M5.6 11.2a6.4 6.4 0 0 0 12.8 0M12 17.6v3.6M8.8 21.2h6.4"/>',
  play: '<path d="M7.2 7.5h9.6a4.6 4.6 0 0 1 4.5 3.7l.95 4.9a2.7 2.7 0 0 1-4.7 2.3L15.3 16H8.7l-2.25 2.4a2.7 2.7 0 0 1-4.7-2.3l.95-4.9A4.6 4.6 0 0 1 7.2 7.5z"/><path d="M7.6 10.4v3.6M5.8 12.2h3.6"/><circle cx="15.7" cy="11.2" r=".5"/><circle cx="17.7" cy="13.2" r=".5"/>',
  chat2: '<path d="M5 5.2h14a2.5 2.5 0 0 1 2.5 2.5v7.6a2.5 2.5 0 0 1-2.5 2.5h-6.4l-4.6 3.4v-3.4H5a2.5 2.5 0 0 1-2.5-2.5V7.7A2.5 2.5 0 0 1 5 5.2z"/><circle cx="9" cy="11.5" r=".6"/><circle cx="15" cy="11.5" r=".6"/>',
  web: '<circle cx="12" cy="12" r="9.2"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z"/><circle cx="12" cy="12" r=".5"/>', /* the desktop's browser: a compass */
  pic: '<rect x="2.8" y="4.8" width="18.4" height="14.4" rx="2.6"/><circle cx="15.8" cy="9.4" r="1.6"/><path d="M3.4 17.4l5.1-5.1 4.3 4.3 2.6-2.6 4.8 4.8"/>',
  win: '<rect x="3" y="4.5" width="18" height="15" rx="2.6"/><path d="M3 8.6h18"/><circle cx="5.9" cy="6.6" r=".45"/><circle cx="7.7" cy="6.6" r=".45"/>', /* an open app with no icon of its own */
  tray: '<path d="M7.5 10.2L12 5.7l4.5 4.5"/><path d="M3.4 14.2v3.3a2.2 2.2 0 0 0 2.2 2.2h12.8a2.2 2.2 0 0 0 2.2-2.2v-3.3"/><path d="M8.4 15.4h7.2"/>', /* the tray: icons waiting below the edge */
  apps: '<rect x="3.6" y="3.6" width="7" height="7" rx="2"/><rect x="13.4" y="3.6" width="7" height="7" rx="2"/><rect x="3.6" y="13.4" width="7" height="7" rx="2"/><rect x="13.4" y="13.4" width="7" height="7" rx="2"/>', /* the launcher: your apps */
  hide: '<path d="M6.5 8.6l5.5 5.5 5.5-5.5"/><path d="M5 18.6h14"/>', /* hide the bar: down to the edge */
  keep: '<path d="M6.5 15.4l5.5-5.5 5.5 5.5"/><path d="M5 5.4h14"/>', /* brought up while hidden: keep it up */
  more: '<rect x="3.2" y="7.4" width="11.6" height="11.6" rx="2.4"/><path d="M7.6 4.9h8.9a2.6 2.6 0 0 1 2.6 2.6v8.9"/><path d="M10.6 2.6h8.1a2.7 2.7 0 0 1 2.7 2.7v8.1"/>', /* more open apps than fit: a stack */
  gear: '<path d="M10.63 4.83L10.87 2.47A9.6 9.6 0 0 1 13.13 2.47L13.37 4.83A7.3 7.3 0 0 1 16.1 5.96L17.94 4.46A9.6 9.6 0 0 1 19.54 6.06L18.04 7.9A7.3 7.3 0 0 1 19.17 10.63L21.53 10.87A9.6 9.6 0 0 1 21.53 13.13L19.17 13.37A7.3 7.3 0 0 1 18.04 16.1L19.54 17.94A9.6 9.6 0 0 1 17.94 19.54L16.1 18.04A7.3 7.3 0 0 1 13.37 19.17L13.13 21.53A9.6 9.6 0 0 1 10.87 21.53L10.63 19.17A7.3 7.3 0 0 1 7.9 18.04L6.06 19.54A9.6 9.6 0 0 1 4.46 17.94L5.96 16.1A7.3 7.3 0 0 1 4.83 13.37L2.47 13.13A9.6 9.6 0 0 1 2.47 10.87L4.83 10.63A7.3 7.3 0 0 1 5.96 7.9L4.46 6.06A9.6 9.6 0 0 1 6.06 4.46L7.9 5.96A7.3 7.3 0 0 1 10.63 4.83Z"/><circle cx="12" cy="12" r="3.1"/>',
  tiffany: '<circle cx="12" cy="12" r="7.6" stroke-width="2.7" stroke-dasharray="2.45 1.53" stroke-linecap="butt" transform="rotate(-8 12 12)"/>', /* Tiffany is the home screen's ring of cubes */
}
// what the label above a key says; the rest say what their button says ("Voice off", "Game mode", "Settings")
const NAME = {
  brain: b => { const n = b.querySelector('span')?.textContent.trim(); return n && n !== 'AI' ? 'AI team: ' + n + ' leads' : 'AI team' },
  pic: () => 'Add photos',
  web: b => { const n = +b.dataset.n || 0; return 'Browser' + (n ? ' · ' + n + (n === 1 ? ' tab' : ' tabs') : '') + (b.getAttribute('aria-pressed') === 'true' ? '' : n ? ' (put away)' : '') },
  chat2: () => 'Discord',
}
const LIFT = 18, GROW = .32, KEY = 40, NEAR = [1, .36, .1] /* how far each key rises: the one under the hand, then its neighbours */
const RISE = LIFT + KEY * GROW /* how far a key's top rises at full lift */
const PRESS = -.22 /* held down: the key sinks a little below where it rests */
export function bar3d({ S }) {
  const art = [...IDS.map(id => [`#shelf3d>#${id}`, id]), ['#shelf3d .k3.app.noimg', 'win'], ['#tray3dkey', 'tray'], ['#more3dkey', 'more'], ['#start3dkey', 'apps'], ['#hide3dkey', 'hide'], ['#hide3dkey.up', 'keep'], ['#tiffany3d', 'tiffany']].map(([sel, id]) => `${sel}{--ico:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON[id]}</svg>`)}")}`).join('\n')
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./bar3d.css', import.meta.url).href }), el('style', { id: 'bar3d-icons' }, art))
  const shelf = el('div', { id: 'shelf3d', role: 'toolbar', 'aria-label': 'Tools' }), tip = el('div', { id: 'tip3d', 'aria-hidden': 'true' })
  let LQ = null /* made when the shelf first mounts (liquidglass.js) */
  const st = new Map(); let keys = [], back = [], hudBack = null, on = false, hover = null, focus = null, pressed = null, raf = 0, last = 0, held3d = () => null /* the key whose window previews show (see "window previews") */
  let pvNow = { open() {}, select() {}, sync() {}, showing: () => false } /* the window previews (set once they are made, below) */
  const T = { x: 0, to: 0, y: 0, a: 0, v: 0, for: null } /* the label: where it is across and up, how visible, and whose */
  const still = () => (document.body.classList.contains('still') && !awake()) || document.body.classList.contains('full3d') || matchMedia('(prefers-reduced-motion:reduce)').matches
  const name = b => b.dataset.name ?? (NAME[b.id] ?? (n => n.textContent.trim()))(b)
  const centre = b => b.parentNode === shelf ? b.offsetLeft + b.offsetWidth / 2 : b.getBoundingClientRect().left + b.offsetWidth / 2 - shelf.getBoundingClientRect().left /* a key in a row above the bar (the tray's): measured on screen */
  const above = b => b.parentNode === shelf ? 0 : b.getBoundingClientRect().bottom - shelf.getBoundingClientRect().bottom /* how much higher than the bar's keys it stands */
  const spring = () => ({ m: 0, v: 0, t: 0, u: 0, uv: 0, ut: 0, q: 0, qv: 0, r: 0, rv: 0, w: '0', wu: '0', wq: '0', wr: '0' }) /* m: lift and grow; u: stood up, 0 lying and 1 upright; q: squashed by a press (1) or stretched as it pops back (below 0); r: how far it leans, in degrees, swung by the hand passing over it */
  const VARS = ['--m', '--u', '--q', '--r']
  // the plan gauges (use.js keeps drawing them; this only moves their box): into the bar just before Ask, and back to where they were
  const ask = () => document.getElementById('ask'), hud = () => document.getElementById('lims')
  const hudIn = () => { const L = hud(), b = document.getElementById('send'); if (!L || !b || L.parentNode === b.parentNode) return; hudBack = [L.parentNode, L.nextSibling]; b.before(L) }
  const hudOut = () => { const L = hud(); if (L && hudBack) { const [p, n] = hudBack; if (n && n.parentNode === p) p.insertBefore(L, n); else p.prepend(L) } hudBack = null }
  function mount() {
    keys = IDS.map(id => document.getElementById(id)).filter(b => b?.closest('#ask'))
    if (!keys.length) return
    back = keys.map(b => { let n = b.nextSibling; while (n && keys.includes(n)) n = n.nextSibling; return [b, b.parentNode, n] }) /* where each one goes back to */
    ;(document.querySelector('#ask .sayw') ?? document.getElementById('say')).after(shelf) /* in the same place in the tab order as before */
    for (const b of keys) { if (b.title) { b.dataset.title3d = b.title; b.removeAttribute('title') } /* the label above the key says it; no second tooltip a moment later */ b.style.setProperty('--m', '0'); b.style.setProperty('--u', '0'); st.set(b, spring()) }
    shelf.append(...keys, tip); (LQ ??= liquidGlass(shelf)).palette(); on = true; hover = focus = null; T.a = 0; T.for = null; paintTip(); hudIn(); apps.mount(); window.__askOpen?.(window.__askWant?.() ?? false) /* the whole-desktop edition: the typing bar starts put away unless the page wants it (app.js askWant); the Alongside edition keeps it */
  }
  function unmount() {
    cancelAnimationFrame(raf); raf = 0; last = 0
    for (const [b, p, n] of back) { if (n && n.parentNode !== p) p.append(b); else p.insertBefore(b, n); for (const k of VARS) b.style.removeProperty(k); if (!b.getAttribute('style')) b.removeAttribute('style'); b.removeAttribute('data-hot'); if (b.dataset.title3d) { b.title = b.dataset.title3d; delete b.dataset.title3d } }
    apps.unmount(); hudOut(); shelf.remove(); st.clear(); keys = []; back = []; on = false; hover = focus = null
  }
  const sync = () => {
    const B = document.body.classList; if (B.contains('desk3d') && !B.contains('bar3d')) { B.add('bar3d'); return } /* the whole-desktop edition: the bar is the taskbar, so it stays. desk3d, not apps.shell: a shell message can arrive while this file is still starting */
    B.toggle('awake3d', awake()); const want = B.contains('bar3d'); if (want && !on) mount(); else if (!want && on) unmount()
  }
  // which keys rise: the one pointed at (or focused from the keyboard) stands up all the way; its neighbours lift a little, still lying
  function aim() {
    if (!on) return
    const act = hover ?? focus ?? held3d() /* a key whose previews show stays up while the hand is on them */, vis = act ? [...act.parentNode.children].filter(b => st.has(b) && b.offsetParent) : [], i = vis.indexOf(act) /* neighbours are the keys in the same row */
    for (const [b, s] of st) { const d = i < 0 || !vis.includes(b) ? 9 : Math.abs(vis.indexOf(b) - i); s.t = b === pressed ? PRESS : NEAR[d] ?? 0; s.ut = b === act ? 1 : 0; b.toggleAttribute('data-hot', b === act) }
    if (act) { T.to = centre(act); const y = above(act); if (!T.a || still() || T.for?.parentNode !== act.parentNode) { T.x = T.to; T.y = y } T.for = act; words() }
    if (still()) { calm(); T.a = act ? 1 : 0; paintTip(); return }
    kick()
  }
  const calm = () => { cancelAnimationFrame(raf); raf = 0; last = 0; for (const [n, s] of st) { s.m = s.v = s.u = s.uv = s.q = s.qv = s.r = s.rv = 0; put(n, s) } } /* Less motion: everything lies still at once */
  const put = (n, s) => { const w = Math.max(-.3, s.m).toFixed(3), wu = Math.max(-.2, Math.min(1.2, s.u)).toFixed(3), wq = Math.max(-.6, Math.min(1.2, s.q)).toFixed(3), wr = Math.max(-7, Math.min(7, s.r)).toFixed(2); if (w !== s.w) { s.w = w; n.style.setProperty('--m', w) } if (wu !== s.wu) { s.wu = wu; n.style.setProperty('--u', wu) } if (wq !== s.wq) { s.wq = wq; n.style.setProperty('--q', wq) } if (wr !== s.wr) { s.wr = wr; n.style.setProperty('--r', wr) } }
  const words = () => { if (!T.for) return; const w = name(T.for); if (tip.textContent !== w) tip.textContent = w }
  const paintTip = () => { const m = Math.max(0, Math.min(1.2, st.get(T.for)?.m ?? 0)); tip.style.opacity = Math.max(0, Math.min(1, T.a)).toFixed(3); tip.style.transform = `translate(calc(${T.x.toFixed(1)}px - 50%),${(T.y - RISE * m).toFixed(1)}px) scale(${(.92 + .08 * Math.min(1, T.a)).toFixed(3)})` }
  // one step of every spring. A weighty spring for the keys (it overshoots a little and settles), a quick one for the label
  function step(now) {
    raf = 0
    if (still()) return calm()
    if (last && now - last < 14.5) { raf = requestAnimationFrame(step); return } /* a fast screen: skip refreshes until the next 60-a-second frame is due */
    const dt = last ? Math.min(.034, (now - last) / 1000) : 1 / 60; last = now; let busy = false
    for (const [n, s] of st) {
      const qt = s === st.get(pressed) ? 1 : 0
      for (let k = 0; k < 2; k++) { const h = dt / 2; s.v += (-210 * (s.m - s.t) - 18 * s.v) * h; s.m += s.v * h; s.uv += (-230 * (s.u - s.ut) - 30 * s.uv) * h; s.u += s.uv * h; s.qv += (-900 * (s.q - qt) - 34 * s.qv) * h; s.q += s.qv * h; s.rv += (-240 * s.r - 13 * s.rv) * h; s.r += s.rv * h } /* the lift overshoots a touch; the straightening never does, so nothing wobbles; the squash is stiff and quick (glass, not rubber); the lean swings back once or twice like a weight on a stalk */
      if (Math.abs(s.m - s.t) < .002 && Math.abs(s.v) < .02) { s.m = s.t; s.v = 0 } else busy = true
      if (Math.abs(s.u - s.ut) < .002 && Math.abs(s.uv) < .02) { s.u = s.ut; s.uv = 0 } else busy = true
      if (Math.abs(s.q - qt) < .003 && Math.abs(s.qv) < .03) { s.q = qt; s.qv = 0 } else busy = true
      if (Math.abs(s.r) < .03 && Math.abs(s.rv) < .3) { s.r = 0; s.rv = 0 } else busy = true
      put(n, s)
    }
    const act = hover ?? focus, want = act ? 1 : 0
    if (act) { const d = T.to - T.x; T.x = Math.abs(d) < .3 ? T.to : T.x + d * (1 - Math.exp(-dt * 22)); if (T.x !== T.to) busy = true }
    for (let k = 0; k < 2; k++) { const h = dt / 2; T.v += (-420 * (T.a - want) - 40 * T.v) * h; T.a += T.v * h }
    if (Math.abs(T.a - want) < .004 && Math.abs(T.v) < .02) { T.a = want; T.v = 0 } else busy = true
    paintTip()
    if (busy) raf = requestAnimationFrame(step); else last = 0
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(step) }
  const keyOf = e => { const b = e.target.closest?.('#shelf3d button'); return b && st.has(b) ? b : null }
  // the hand: a key leans the way the pointer sweeps over it, more the faster it goes, and swings back upright; a fast sweep gives each key it
  // reaches a little extra kick upward. A press pushes the key down into the glass and squashes it (its neighbours dip in sympathy); let go and
  // it pops back up past its place, stretched for a moment, and settles. Less motion: none of this, the key only lights
  const P = { x: 0, t: 0, vx: 0 } /* where the pointer was, when, and how fast it moves across (px a second, smoothed) */
  shelf.addEventListener('pointerover', e => { const b = keyOf(e); if (b && b !== hover) { hover = b; if (!still() && st.has(b)) st.get(b).v += Math.min(2.4, Math.abs(P.vx) / 1400); aim() } })
  shelf.addEventListener('pointerleave', () => { shelf.style.removeProperty('--lx'); hover = null; if (pressed) { pressed = null } aim() })
  /* the glass's reflection swirls as the keys move: turned by the hand's sweep along them, and a bigger turn when apps come or go (the keys reflow) */
  const swirl = d => { if (still() || !d) return; (LQ ??= liquidGlass(shelf)).stir(Math.min(2, Math.abs(d) / 40)) }
  shelf.addEventListener('pointerdown', e => { if (e.button === 0 && !still()) (LQ ??= liquidGlass(shelf)).at(e, 1.3) }) /* a press sends a ring across the glass */
  shelf.addEventListener('pointermove', e => {
    const now = e.timeStamp, dt = P.t ? Math.max(4, now - P.t) : 16, dx = P.t ? e.clientX - P.x : 0; P.x = e.clientX; P.t = now; P.vx = P.vx * .5 + (dx / dt * 1000) * .5
    if (!still()) { const r = shelf.getBoundingClientRect(); if (r.width) shelf.style.setProperty('--lx', ((e.clientX - r.left) / r.width).toFixed(3)); swirl(dx * .9); if (e.timeStamp - (P.rip || 0) > 220 && Math.abs(P.vx) > 250) { P.rip = e.timeStamp; (LQ ??= liquidGlass(shelf)).at(e, Math.min(.8, Math.abs(P.vx) / 2500)) } } /* the liquid glass's reflection slides with the hand (bar3d.css) */
    if (still() || !dx || !hover || !st.has(hover)) return
    const vis = [...hover.parentNode.children].filter(b => st.has(b) && b.offsetParent), i = vis.indexOf(hover), push = Math.max(-30, Math.min(30, dx * 1.6))
    for (const [d, f] of [[0, 1], [-1, .35], [1, .35]]) { const b = vis[i + d]; if (b) st.get(b).rv += push * f }
    kick()
  }, { passive: true })
  shelf.addEventListener('pointerdown', e => { const b = keyOf(e); if (!b || e.button !== 0) return; if (still()) return; pressed = b; const vis = [...b.parentNode.children].filter(k => st.has(k) && k.offsetParent), i = vis.indexOf(b); st.get(b).v -= 3; for (const d of [-1, 1]) { const n = vis[i + d]; if (n) st.get(n).v -= 1.1 } aim() })
  addEventListener('pointerup', () => { if (!pressed) return; const b = pressed; pressed = null; const s = st.get(b); if (s) { s.v += 4.2; s.qv -= 9 } aim() }, true) /* let go: it pops back up past its place, stretched for a moment */
  addEventListener('pointercancel', () => { if (pressed) { pressed = null; aim() } }, true)
  shelf.addEventListener('focusin', e => { const b = keyOf(e); focus = b && b.matches(':focus-visible') ? b : null; aim() })
  shelf.addEventListener('focusout', () => { focus = null; aim() })
  new MutationObserver(words).observe(shelf, { childList: true, characterData: true, subtree: true }) /* "Voice off" turns to "Starting…", the browser's tab count changes: the label keeps up */
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] })

  // ---- open apps and tray icons (the whole-desktop edition only). Workstation.exe passes the shell core's news as {t:'shell'} (linked or not),
  // {t:'shell.ev', ev, data} and answers {t:'shell.re', id}; requests go as {t:'shell.do', id, do, ...} (Shell.cs). An app key: its icon; a click
  // brings it forward, or puts it down if it is already in front (the core decides, from the real order of windows); the app in front has a pool
  // of light under it; one asking for attention glows until it is looked at; right-click gives a small menu with its name and Close. The tray key
  // opens a glass row of tray keys above the bar; their clicks go to the app at the key, so its own menu opens there. When the apps don't fit,
  // every key in the row gets a little smaller; when even that is not enough, the rest wait behind a "more" key, in a row like the tray's.
  // The Apps key, first after the line, opens the launcher as the Win key does (launcher.js).
  const FULL = 52, TIGHT = 43, SEP = 18 /* a key's room in the row (key and gap), normal and smaller, and the line between the bar's keys and the apps */
  const apps = (() => {
    const list = new Map() /* every open window: {w: as the core tells it, at: when it opened (its order), g: its app's key, pin: its pinned key} */, groups = new Map() /* one key for each app: {k, wins, b} */, trays = new Map(), waiting = new Map(), extras = [] /* keys other parts add at the end of the row (quick.js: quick settings and the clock) */; let shell = false, linked = false, device = '', front = 0, seq = 0, menu = null, open = null, sent = '', spots = '', laid = 0, filled = null, cyc = null
    const sep = el('span', { class: 'sep3d', 'aria-hidden': 'true' })
    const moreKey = el('button', { id: 'more3dkey', class: 'k3', type: 'button', 'aria-haspopup': 'true', 'aria-expanded': 'false', onclick: () => row(moreRow) })
    const startKey = el('button', { id: 'start3dkey', class: 'k3', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'data-name': 'Apps · search, pinned, power', onclick: () => emit({ t: 'shell.key', action: 'launcher', from: 'bar' }) }) /* the launcher (launcher.js), as the Win key opens it: first after the line, where Start was */
    const trayKey = el('button', { id: 'tray3dkey', class: 'k3', type: 'button', 'aria-haspopup': 'true', 'aria-expanded': 'false', onclick: () => row(trayRow) })
    const moreRow = el('div', { class: 'row3d', id: 'more3d', role: 'toolbar', 'aria-label': 'More open apps', hidden: true }), trayRow = el('div', { class: 'row3d', id: 'tray3d', role: 'toolbar', 'aria-label': 'Tray icons', hidden: true })
    const filesRow = el('div', { class: 'row3d', id: 'files3d', role: 'toolbar', 'aria-label': 'Recent files for the chat', hidden: true })
    const CAN = /\.(png|jpe?g|webp|gif|bmp|svg|txt|md|markdown|csv|tsv|json|xml|yml|yaml|js|mjs|cjs|ts|tsx|jsx|css|html|htm|py|rb|go|rs|java|c|h|cpp|hpp|cs|sh|ps1|bat|cmd|toml|ini|log|pdf|rtf|doc|docx|xls|xlsx|ppt|pptx|odt|ods|odp)$/i /* what the chat can take: pictures, text and code, and the usual documents. Programs and shortcuts stay off the bar */
    let filesT = 0, filesHide = 0, filesAt = 0, filesGot = [], filePull = null, pinMoved = false, fileDragged = false, openGot = null, openT = 0, homeGot = null
    const ask = (what, o = {}) => new Promise(ok => { const id = ++seq; waiting.set(id, ok); host({ t: 'shell.do', id, do: what, ...o }); setTimeout(() => { if (waiting.delete(id)) ok({ ok: false, error: 'no answer' }) }, 10000) })
    const at = b => { const r = b.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top)] } /* where an app's own menu should open: the top of its key */
    const keep = b => { b.style.setProperty('--m', '0'); b.style.setProperty('--u', '0'); st.set(b, spring()) }
    const drop = b => { st.delete(b); if (hover === b) hover = null; if (pressed === b) pressed = null; if (focus === b) focus = null; if (T.for === b) T.for = null; b.remove() }
    // an app's key: one for each app (several windows of one app share it, as Windows groups them: the same app id, else the same program,
    // else, for Workstation's own windows, the same page), made when its first window opens and kept while any of them is open. With one
    // window it is that window's key, exactly as before; with several, see "several windows of one app" below
    const gkOf = w => w.aumid ? 'id:' + low(w.aumid) : w.exe ? 'exe:' + low(w.exe) : w.app ? 'app:' + low(w.app) : 'w:' + w.hwnd
    const tail = t => { const m = /\s[-\u2014|]\s([^-\u2014|]+)$/.exec(String(t || '').trim()); return m ? m[1].trim() : '' } /* "Shopping list - Notepad": Notepad */
    const appName = o => { if (o.p) return o.p.name; const t = o.wins.map(a => tail(a.w.title) || String(a.w.title || '').trim()); return t[0] && t.every(x => x === t[0]) ? t[0] : (o.wins[0]?.w.app || 'App') } /* the app's name: what all its windows' titles end with (a title with nothing before it is the name itself), else its program's */
    const last1 = o => o.wins.reduce((b, a) => (recent.get(a.w.hwnd) ?? 0) > (recent.get(b.w.hwnd) ?? 0) ? a : b, o.wins[0]) /* the window of them used last */
    const hwndsOf = o => o.wins.slice().sort((x, y) => x.at - y.at).map(a => a.w.hwnd) /* in the order they opened: the previews' tiles and the clicks go round in it, so nothing reshuffles as they come forward */
    const inFront = o => o.wins.some(a => a.w.hwnd === front && !a.w.minimized) ? front : 0
    function paintGroup(g) {
      const b = g.b ??= el('button', { class: 'k3 app', type: 'button', onclick: e => keyClick(g, e), onauxclick: e => { if (e.button === 1) { e.preventDefault(); another(g) } }, onmousedown: e => { if (e.button === 1) e.preventDefault() /* no scrolling with the wheel held */ }, oncontextmenu: e => { e.preventDefault(); e.stopPropagation(); appMenu(g) }, onpointerdown: e => pullApp(e, () => titleFile(last1(g)?.w.title), false) }, el('span', { class: 'stk3d', 'aria-hidden': 'true' }, el('i'), el('i')), el('span', { class: 'glow3d', 'aria-hidden': 'true' }), el('span', { class: 'halo3d', 'aria-hidden': 'true' }), el('span', { class: 'run3d', 'aria-hidden': 'true' }), el('b', { class: 'n3', 'aria-hidden': 'true' }))
      const n = g.wins.length, top = last1(g)?.w ?? {}, fl = g.wins.some(a => a.w.flashing), lit = !!inFront(g), mn = n > 0 && g.wins.every(a => a.w.minimized)
      if (g.starting && (n > (g.n ?? n) || Date.now() - g.starting > 8000)) g.starting = 0 /* the new window came (or it never will) */
      const going = !!g.starting, nm = (n > 1 ? appName(g) + ' · ' + n + ' windows' : (top.title || '').trim() || top.app || 'App') + (going ? ' · opening another…' : '') + (fl ? ' · wants you' : '')
      b.dataset.hwnd = hwndsOf(g)[0] ?? ''; b.dataset.group = g.k; b.dataset.name = nm; b.setAttribute('aria-label', nm + (lit ? ', in front' : mn ? ', minimised' : ''))
      const ic = top.icon || g.wins.find(a => a.w.icon)?.w.icon; if (ic && b.dataset.icon !== ic) { b.dataset.icon = ic; b.style.setProperty('--img', `url("${ic}")`) } b.classList.toggle('noimg', !ic)
      b.toggleAttribute('data-on', lit); b.classList.toggle('flash', fl); b.classList.toggle('min', mn); b.classList.toggle('going', going)
      stack(g, b, n); if (!st.has(b)) keep(b)
      if (T.for === b) words()
    }
    // ---- several windows of one app: one key, a badge on its lower corner saying how many, and the edges of the windows behind standing out
    // above its top (bar3d.css .stk3d, .n3). A click shows its windows at once (the previews, no rest first); with them showing, each click
    // brings the next one forward and picks out its tile, round and round, as Windows' grouped buttons do; Win+number does the same from the
    // keyboard. Middle-click (or Shift+click) opens another window; right-click adds "Open another" and "Close all" to the menu. A pinned app
    // with several windows is the same, on its pinned key. Motion: a window joining slides down onto the stack with weight, the key dips under
    // it and springs back, the badge pops to the new count; one closing drops the count with a small settle and its edge sinks away. Less
    // motion: they just change. Nothing runs at rest: each is a short animation of the browser's own, started by the change
    const IMPACT = 190 /* ms: the new edge lands on the stack */
    function stack(o, b, n) {
      const was = o.n ?? n; o.n = n
      const apply = () => { const m = o.n, t = m > 99 ? '99+' : String(m), badge = b.querySelector('.n3'); b.dataset.stack = m >= 3 ? 2 : m === 2 ? 1 : 0; b.toggleAttribute('data-many', m > 1); b.classList.toggle('stack3d', m > 1); if (m > 1 && badge.textContent !== t) badge.textContent = t }
      if (performance.now() < (o.hold ?? 0)) { if (n < was) { clearTimeout(o.holdT); o.hold = 0; apply() } return } /* a window is landing on it: the count changes as it lands */
      const moving = n !== was && on && b.isConnected && !!b.offsetParent && !still()
      if (!moving || n < was || was < 1) { apply(); if (moving && n < was && n >= 1) left(b, n); return }
      joined(o, b, n, apply)
    }
    function joined(o, b, n, apply) {
      const slabs = [...b.querySelectorAll('.stk3d i')], had = +(b.dataset.stack ?? 0), edge = slabs[n >= 3 ? 1 : 0], rest = slabs.filter((i, k) => i !== edge && k < had)
      edge.classList.add('fall'); const f = edge.animate([{ translate: '0 -20px', scale: '.9 1', easing: 'cubic-bezier(.55,0,.85,.5)' }, { translate: '0 1.6px', scale: '1.06 .86', offset: .52, easing: 'cubic-bezier(.2,.8,.35,1)' }, { translate: '0 -.8px', scale: '.98 1.03', offset: .76 }, { translate: '0 0', scale: '1 1' }], { duration: 360 }) /* falls faster and faster, squashes as it lands, springs up a hair and settles */
      edge.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, easing: 'ease-out' })
      for (const i of rest) i.animate([{ translate: '0 0' }, { translate: '0 0', offset: .5 }, { translate: '0 1.8px', offset: .6 }, { translate: '0 -.5px', offset: .8 }, { translate: '0 0' }], { duration: 360 }) /* the edge already there takes the knock */
      const done = () => edge.classList.remove('fall'); f.finished.then(done, done)
      o.hold = performance.now() + IMPACT; clearTimeout(o.holdT)
      o.holdT = setTimeout(() => {
        o.hold = 0; apply(); if (still()) return
        const s = st.get(b); if (s) { s.v -= 2.4; s.qv += 7; kick() } /* the key dips under the weight and springs back */
        b.querySelector('.n3')?.animate([{ scale: '1.5' }, { scale: '.88', offset: .42 }, { scale: '1.05', offset: .7 }, { scale: '1' }], { duration: 380, easing: 'ease-out' }) /* the new count pops */
      }, IMPACT)
    }
    function left(b, n) {
      const s = st.get(b); if (s) { s.v += 1.3; kick() } /* lighter: it rises a touch and settles */
      if (n > 1) b.querySelector('.n3')?.animate([{ transform: 'translateY(-5px)', opacity: .2 }, { transform: 'translateY(1.2px)', opacity: 1, offset: .55 }, { transform: 'translateY(0)' }], { duration: 320, easing: 'cubic-bezier(.3,.7,.4,1)' }) /* the count drops in and settles */
    }
    // a click on an app's key (o: an open app's key, or a pinned key). One window: it comes forward, or goes down if it is in front, as
    // before. Several: see above. Not running (a pinned key): it starts. Shift+click: another window, as Windows' own
    function keyClick(o, e) {
      if (fileDragged || dragged) return; if (e.shiftKey) return another(o)
      const n = o.wins.length, inRow = o.b.parentNode !== shelf
      if (n > 1 && !inRow) { if (pvNow.showing(o.b)) cycle(o); else if (e.detail <= 1) pvNow.open(o.b, hwndsOf(o), inFront(o)); if (open === filesRow) row(null); return }
      if (e.detail > 1) return
      if (open === moreRow || open === filesRow) row(null)
      if (n > 1) cycle(o) /* behind "more": no room for the previews there, so straight to the next window */; else if (n === 1) ask('window.toggle', { hwnd: o.wins[0].w.hwnd }); else if (o.p) start(o)
    }
    // the next of an app's windows forward: the one after the one in front, in the order they opened, round to the first; none in front,
    // the one used last. Quick clicks (or Win+number presses) go on from the last one asked for, before Windows has said it is in front
    function cycle(o) {
      const l = hwndsOf(o); if (!l.length) return
      const cur = cyc && cyc.o === o && performance.now() - cyc.t < 1600 && l.includes(cyc.h) ? cyc.h : inFront(o), h = cur ? l[(l.indexOf(cur) + 1) % l.length] : last1(o).w.hwnd
      cyc = { o, h, t: performance.now() }; ask('window.focus', { hwnd: h }); pvNow.select(h); riffle(o.b)
    }
    // the next window coming forward, felt on the key (refinement pass 5): the edges of the windows behind riffle, the front one flicking up
    // first and the back one a moment after, as if the one in front went to the back of the pile; the key gives a little under the hand
    // and the badge ticks. Each edge keeps whatever the hand gave it (no first or last frame of its own), so nothing jumps as they settle
    function riffle(b) {
      if (!b?.offsetParent || still()) return
      const s = st.get(b); if (s) { s.v -= 1.1; s.qv += 3; kick() }
      ;[...b.querySelectorAll('.stk3d i')].filter(i => +getComputedStyle(i).opacity > .5).forEach((i, k) => { for (const a of i.getAnimations()) if (a.id === 'riffle') a.cancel(); i.animate([{ transform: 'translateY(-3px) scaleX(1.05)', offset: .28, easing: 'cubic-bezier(.3,.7,.4,1)' }, { transform: 'translateY(.7px) scaleX(.985)', offset: .62 }], { duration: 400, delay: k * 50, easing: 'ease-out', id: 'riffle' }) })
      b.querySelector('.n3')?.animate([{ scale: '.86' }, { scale: '1.06', offset: .5 }, { scale: '1' }], { duration: 300, easing: 'ease-out', id: 'riffle' })
    }
    // Win+number: that key. One window: forward or down, as a click. Several: the next one forward each time. The key hops to say which
    function keyNum(o) {
      const b = o.b, s = st.get(b); if (s && !still() && b.offsetParent) { s.v += 3.4; kick() }
      if (open === moreRow || open === filesRow) row(null)
      const n = o.wins.length; if (n > 1) cycle(o); else if (n === 1) ask('window.toggle', { hwnd: o.wins[0].w.hwnd }); else if (o.p) start(o)
    }
    // another window of the app (middle-click, Shift+click, its menu): started again as its shortcut would. Its key pulses until it comes
    async function another(o) {
      if (o.p) return start(o)
      const w = last1(o)?.w; if (!w) return
      o.starting = Date.now(); paintGroup(o); setTimeout(later, 8100)
      if (!w.exe) { const id = low(w.app); if (id === 'files') { if (window.__files) window.__files.open('home'); else openApp('files') } else if (appDef(id)) openApp(id); return } /* Workstation's own windows */
      const r = await ask('apps.launch', w.aumid && w.aumid.includes('!') ? { app: w.aumid } : { path: w.exe })
      if (r.ok) return
      o.starting = 0; paintGroup(o); emit({ t: 'toast', text: `${appName(o)} would not open another window: ${r.error ?? 'no answer'}` })
    }
    function paintTray(t) {
      const d = t.d, b = t.b ??= el('button', { class: 'k3 app tray', type: 'button', onclick: e => { if (e.detail <= 1) trayClick(t, 'left') }, ondblclick: () => trayClick(t, 'double'), oncontextmenu: e => { e.preventDefault(); e.stopPropagation(); trayClick(t, 'right') } })
      const nm = (d.tip || '').split('\n')[0].trim() || d.app || 'Tray icon'; b.dataset.name = nm; b.setAttribute('aria-label', nm)
      if (d.png && b.dataset.icon !== d.png) { b.dataset.icon = d.png; b.style.setProperty('--img', `url("${d.png}")`) } b.classList.toggle('noimg', !d.png); b.hidden = !!d.hidden
      if (T.for === b) words()
    }
    const trayClick = (t, button) => ask('tray.click', { key: t.d.key, button, at: at(t.b) }) /* the row stays until the app's own menu or window takes the front (blur) */
    // the row: the bar's keys, a line, the apps that fit, the "more" key, the tray key. Decides normal or smaller keys, what waits behind
    // "more", and slides the whole row sideways if it would stand on the plan gauges' names
    function lay() {
      laid = 0; if (!on || !shell) return
      const was = where3(); group(); const all = slots(), tv = [...trays.values()].filter(t => !t.d.hidden), A = ask0(), L = hud()
      const own = keys.filter(b => b.offsetParent).length + (tv.length ? 1 : 0) + 1 /* the Apps key */ + (tiffanyKey.offsetParent ? 1 : 0) /* Tiffany's key */, room = document.body.classList.contains('askshut') ? A.offsetWidth - 20 /* docked: the pill has no slanted glass ends to keep clear */ : (L && L.parentNode === A && L.offsetWidth ? L.getBoundingClientRect().left - A.getBoundingClientRect().left - 16 : A.offsetWidth - 36) - 36
      const ex = k => [...extras, ...(k === TIGHT && !document.body.classList.contains('askshut') ? [] : [hideKey]) /* a full row: the slim hide key takes a little of the room kept at the bar's end */].filter(b => !b.hidden).reduce((s, b) => s + (+(k === TIGHT && b.dataset.wt || b.dataset.w) || b.offsetWidth) + 4, 0), need = (n, k) => (own + n + (all.length > n ? 1 : 0)) * k + (all.length ? SEP : 0) + (document.body.classList.contains('askshut') ? 24 : 12) /* the shelf's padding: wider as the docked pill */ + ex(k)
      const tight = need(all.length, FULL) > room, fit = !tight ? all.length : need(all.length, TIGHT) <= room ? all.length : Math.max(0, Math.floor((room - need(0, TIGHT)) / TIGHT))
      shelf.classList.toggle('tight', tight)
      const same = (x, y) => x.length === y.length && x.every((b, i) => b === y[i]), want = all.slice(0, fit).map(a => a.b), rest = all.slice(fit).map(a => a.b)
      if (!same([...shelf.children].filter(b => b.classList.contains('app')), want)) moreKey.before(...want); if (!same([...moreRow.children], rest)) moreRow.append(...rest) /* moved only when the order changed, so a key under the hand or keyboard stays put */
      sep.hidden = false /* the Apps key stands after it */; moreKey.hidden = fit >= all.length; trayKey.hidden = !tv.length
      const many = all.length - fit, flash = all.slice(fit).some(a => a.wins.some(w => w.w.flashing))
      moreKey.dataset.name = many + (many === 1 ? ' more open app' : ' more open apps') + (flash ? ' · one wants you' : ''); moreKey.classList.toggle('flash', flash); if (!moreKey.querySelector('.glow3d')) moreKey.append(el('span', { class: 'glow3d', 'aria-hidden': 'true' }))
      trayKey.dataset.name = 'Tray icons · ' + tv.length
      if (moreKey.hidden && open === moreRow) row(null); if (trayKey.hidden && open === trayRow) row(null)
      shelf.style.translate = ''; const W = shelf.offsetWidth, mid = A.offsetWidth / 2, right = Math.min(A.offsetWidth - 36, room + 36), x = Math.max(36 - (mid - W / 2), Math.min(0, right - (mid + W / 2)))
      if (x) shelf.style.translate = `calc(-50% + ${Math.round(x)}px) 0`
      glide(was); if (open) place(open); words(); aim(); slide(); tell(); pvNow.sync()
    }
    const ask0 = () => document.getElementById('ask')
    const later = () => { if (!laid) laid = requestAnimationFrame(lay) }
    // the strip at the bottom of the screen the bar stands in, up to where its keys reach when lifted (bar.set; the core answers apps' "where
    // is the taskbar?" with it). On the bar's own window (S.barwin) the bar lies over apps, so it keeps no room (reserve:false) and maximised
    // windows fill the whole screen under it; drawn on the desktop instead, its room is kept free, or apps would cover it. Measured where the
    // bar stands in its place, even while it is hidden (rest). And where each tray icon is on screen, so an app can open its pop-up by its icon
    // (tray.rects): its own key while the tray row is open, the tray key while it is closed. And "Open apps full screen" (windows.fill)
    function tell() {
      if (!linked) return; const A = rest(ask0()), high = A.height > 0 && A.top + A.height / 2 < innerHeight / 2 /* a look with the bar at the top of the screen (Day): the strip from the top down to the bar's floor glow */
      const top = Math.round(rest(shelf).top - RISE), bar = high ? { L: 0, T: 0, R: innerWidth, B: Math.round(A.bottom + 24) } : { L: 0, T: top, R: innerWidth, B: innerHeight }, room = S.barwin ? { reserve: false } : {}, k = JSON.stringify([bar, room])
      if ((high || top > 0) && k !== sent) { sent = k; ask('bar.set', high ? { bar, edge: 'top', ...room } : { bar, ...room }) }
      const box = b => { const r = rest(b); return { L: Math.round(r.left), T: Math.round(r.top), R: Math.round(r.right), B: Math.round(r.bottom) } }, rects = {}
      if (!trayKey.hidden && trayKey.offsetParent) for (const t of trays.values()) rects[t.d.key] = box(open === trayRow && t.b.offsetParent ? t.b : trayKey)
      const r = JSON.stringify(rects); if (r !== spots) { spots = r; ask('tray.rects', { rects }) }
      const fill = S.prefs?.appsFull !== false; if (fill !== filled) { filled = fill; ask('windows.fill', { on: fill }) }
    }
    // ---- hiding the bar: the drop-down key at the end of the row slides the whole bar, and the Spotify pill beside it, down off the screen (a
    // quick fade with Less motion); a slim tab of the same glass stays at the bottom in the middle, and a click on it slides the bar back up.
    // Remembered (prefs.barHidden; also Settings > System). While a panel that takes the keyboard is open (the Win key's launcher, Win+A,
    // Win+N, the power menu...) the bar comes up under it, and goes away again when it closes (peek, from barwin.js). The bar's window is
    // shaped to follow it (barwin.js). Body classes: barhide (away, or on its way), barslide and barfade (moving), barhid (gone: the tab shows).
    // --barhide: how far it moves (down, or up for a bar at the top of the screen), just enough to clear the screen's edge.
    const hideKey = el('button', { id: 'hide3dkey', class: 'k3', type: 'button', 'aria-label': 'Hide the bar', 'data-name': 'Hide the bar · the tab at the bottom brings it back', 'data-w': 38, 'data-wt': 26, onclick: () => hideBar(!S.prefs?.barHidden, true) }) /* brought up while hidden (the tab, a panel), it keeps the bar up for good */ /* data-w, data-wt: its width, normal and in a full row (bar3d.css) */
    const tab = el('button', { id: 'bartab', type: 'button', 'aria-label': 'Show the bar', onclick: () => hideBar(false, true) }, el('i', { 'aria-hidden': 'true' }), el('span', {}, 'Show the bar'))
    let peeking = false, slideT = 0, primed = false, near = false, nearT = 0, farT = 0, far = false
    // the pointer resting on the tab a moment (REST ms) brings the bar up too, for as long as the pointer stays on it or near it; FAR ms after
    // it leaves, the bar slides away again. A click on the tab brings it back for good. The tab is small and in the middle, so an app's own
    // scroll bar or status line at the screen's edge never brings the bar up by accident (Windows' auto-hide taskbar comes up at any touch of
    // the edge)
    const REST = 250, FAR = 700
    const inside = (x, y) => { const l = [rest(ask0()), rest(shelf), rest(document.querySelector('#pill .pcard'))].filter(r => r && r.width), H = innerHeight; if (!l.length) return false; const up = parseFloat(document.body.style.getPropertyValue('--barhide')) < 0; return x >= Math.min(...l.map(r => r.left)) - 40 && x <= Math.max(...l.map(r => r.right)) + 40 && (up ? y <= Math.max(...l.map(r => r.bottom)) + 60 : y >= Math.min(...l.map(r => r.top)) - RISE - 60) || !!document.elementFromPoint(x, y)?.closest?.('#bartab,.row3d,.menu3d') }
    const leave = () => { clearTimeout(farT); far = true; farT = setTimeout(() => { far = false; if (!near) return; near = false; slide() }, FAR) }
    tab.addEventListener('pointerenter', () => { clearTimeout(nearT); nearT = setTimeout(() => { if (!S.prefs?.barHidden || near) return; near = true; slide() }, REST) })
    tab.addEventListener('pointerleave', () => clearTimeout(nearT))
    addEventListener('pointermove', e => { if (!near) return; if (inside(e.clientX, e.clientY)) { clearTimeout(farT); far = false } else if (!far) leave() }, { passive: true })
    document.documentElement.addEventListener('pointerleave', () => { if (near) leave() }) /* off the bar's window altogether: onto an app */
    function hideBar(to, key = false) { /* key: from the drop-down key itself */
      near = false; far = false; clearTimeout(nearT); clearTimeout(farT)
      if (!!S.prefs?.barHidden !== to) { S.prefs = { ...S.prefs, barHidden: to }; engine({ t: 'prefs', prefs: { barHidden: to } }) }
      if (to) { row(null); shut(); hover = null; aim() } slide()
      if (key && S.barwin) host({ t: 'bar.back' }) /* the click on the key or the tab took the keyboard to the bar's window: back to the app you were in */
    }
    function slide() {
      const B = document.body.classList, want = shell && on && !!S.prefs?.barHidden && !peeking && !near, first = !primed; if (S.prefs) primed = true
      if (want) { const A = rest(ask0()), K = rest(shelf), H = innerHeight, up = !!A && A.height > 0 && A.top + A.height / 2 < H / 2, top = Math.min(A?.top ?? H, K?.top ?? H) - RISE - 80; document.body.style.setProperty('--barhide', (up ? -Math.ceil((A?.bottom ?? 0) + 110) : Math.ceil(H - top)) + 'px'); tab.classList.toggle('top', up) }
      const pinned = !!S.prefs?.barHidden && (near || peeking) /* up only for now: the key keeps it up */, nm = pinned ? 'Keep the bar shown · it stops hiding' : 'Hide the bar · the tab at the bottom brings it back'; if (hideKey.dataset.name !== nm) { hideKey.dataset.name = nm; hideKey.setAttribute('aria-label', nm.split(' · ')[0]); hideKey.classList.toggle('up', pinned); if (T.for === hideKey) words() }
      const lone = want && B.contains('askopen') /* hidden, but the typing bar is wanted (Conversations): it stays, or springs back up, and only the keys and the pills beside them go (bar3d.css barlone) */, away = want && !lone
      if (away === B.contains('barhide') && lone === B.contains('barlone')) return
      clearTimeout(slideT); B.remove('barhid')
      if (first) { B.remove('barslide', 'barfade'); B.toggle('barhide', away); B.toggle('barlone', lone); B.toggle('barhid', away); dispatchEvent(new Event('barroom')); return } /* as it was last time, from the start: no slide */
      const fade = !!S.prefs?.calm || matchMedia('(prefers-reduced-motion:reduce)').matches
      B.toggle('barfade', fade); B.toggle('barslide', !fade); void document.body.offsetWidth; B.toggle('barhide', away); B.toggle('barlone', lone); dispatchEvent(new Event('barroom')) /* the desktop's page lays the open part out round what the bar takes now (app.js) */
      slideT = setTimeout(() => { B.remove('barslide', 'barfade'); B.toggle('barhid', B.contains('barhide')); later() }, fade ? 200 : away ? 380 : 580) /* bar3d.css: going .34 s, coming back a .5 s spring with the keys a beat behind */
    }
    // a glass row above the bar (the tray's icons, or the apps that didn't fit), standing over the key that opened it
    const filesKey = () => pins.find(x => x.p.special === 'files')?.b
    function row(r) {
      if (open && open !== r) { open.hidden = true; for (const b of open.children) if (st.has(b)) { const s = st.get(b); s.m = s.v = s.u = s.uv = s.t = s.ut = 0; put(b, s) } }
      const was = open === r; open = was ? null : r; moreKey.setAttribute('aria-expanded', String(open === moreRow)); trayKey.setAttribute('aria-expanded', String(open === trayRow)); filesKey()?.setAttribute('aria-expanded', String(open === filesRow))
      if (was && r) { r.hidden = true; if (hover?.parentNode === r) hover = null; aim(); return }
      if (open) { open.hidden = false; place(open) } aim(); tell()
    }
    function place(r) { /* over its key, kept inside the bar's width */
      const by = r === trayRow ? trayKey : r === filesRow ? (filesKey() ?? moreKey) : moreKey, n = r === filesRow ? 1 : [...r.children].filter(b => !b.hidden).length; if (r !== filesRow) r.style.setProperty('--cols', Math.max(1, Math.min(8, n)))
      const w = r.offsetWidth, A = ask0().getBoundingClientRect(), s0 = shelf.getBoundingClientRect().left - A.left, mid = (by.offsetParent === shelf ? by.offsetLeft : by.getBoundingClientRect().left - shelf.getBoundingClientRect().left) + by.offsetWidth / 2; r.style.left = Math.round(Math.max(12 - s0, Math.min(A.width - 12 - s0 - w, mid - w / 2))) + 'px'
    }
    function hideFiles() { clearTimeout(filesT); clearTimeout(filesHide); if (open === filesRow) row(null) }
    function showFiles() {
      if (!shell || pinMoved || filePull) return; const key = filesKey(); if (!key) return
      if (open && open !== filesRow) row(null)
      open = filesRow; filesRow.hidden = false; key.setAttribute('aria-expanded', 'true'); paintFiles(); place(filesRow); aim(); tell(); loadOpen(); loadFiles()
    }
    function paintFiles() {
      if (filePull) return
      const head = el('div', { class: 'files3d-h' }, 'Drag into the chat')
      if (!filesGot.length) return filesRow.replaceChildren(head, el('div', { class: 'files3d-empty' }, filesAt ? 'No recent files the chat can take' : 'Looking…'))
      filesRow.replaceChildren(head, ...filesGot.map(f => { const b = el('button', { class: 'file3d', type: 'button', title: f.path }, el('b', {}, f.name), el('small', {}, size(f.size || 0))); b.addEventListener('pointerdown', e => pullFile(e, f)); return b }))
    }
    const titleFile = title => { const m = /^(.+?\.[A-Za-z0-9]{1,8})(?:\s+[-—]\s+.*)?$/.exec(String(title || '').replace(/^\*+/, '').trim()); return m && CAN.test(m[1]) ? m[1] : '' }
    const openName = () => { for (const a of list.values()) { const n = titleFile(a.w?.title); if (n) return n } return '' }
    const takeFile = (bag, x) => { if (x?.path && !x.dir && CAN.test(x.name || x.path) && !bag.some(y => y.path.toLowerCase() === x.path.toLowerCase())) bag.push(x) }
    async function homeList() { if (homeGot && Date.now() - homeGot.at < 8000) return homeGot.items; const r = await ask('files.list', { place: 'home' }); homeGot = { at: Date.now(), items: r.ok ? r.data?.items ?? [] : [] }; return homeGot.items }
    async function folderFiles() {
      const items = await homeList(), out = []
      for (const folder of items.filter(x => x.dir && /^(Documents|Desktop|Downloads)$/i.test(x.name) && x.path)) {
        const r = await ask('files.list', { path: folder.path })
        for (const x of r.ok ? r.data?.items ?? [] : []) if (!x.dir && !x.hidden) out.push(x)
      }
      return out
    }
    async function findNamed(name) {
      const bag = [], add = x => { if (x?.path && !x.dir && x.name === name && !bag.some(y => y.path.toLowerCase() === x.path.toLowerCase())) bag.push(x) }
      for (const x of await homeList()) add(x)
      for (const x of await folderFiles()) add(x)
      const s = await ask('files.search', { q: name, max: 20, all: true })
      for (const x of s.ok ? s.data?.items ?? [] : []) add(x)
      return bag.sort((a, b) => (b.at || 0) - (a.at || 0))[0] || null
    }
    async function loadOpen() {
      const name = openName(); if (!name) { openGot = null; return }
      if (openGot?.name === name && openGot.path) return
      const hit = await findNamed(name)
      if (openName() !== name) return
      openGot = hit
      if (openGot) { const bag = []; takeFile(bag, openGot); for (const x of filesGot) takeFile(bag, x); filesGot = bag.slice(0, 8); if (open === filesRow) { paintFiles(); place(filesRow) } }
      else setTimeout(() => { if (!openGot && openName() === name) loadOpen() }, 1600)
    }
    function noteOpen() { clearTimeout(openT); openT = setTimeout(loadOpen, 180) }
    async function loadFiles() {
      if (filesAt && Date.now() - filesAt < 8000 && filesGot.length) return
      const items = await homeList(); filesAt = Date.now()
      const bag = []; if (openGot) takeFile(bag, openGot)
      for (const x of items.filter(x => x.group === 'recent')) takeFile(bag, x)
      const loose = (await folderFiles()).filter(x => CAN.test(x.name || '')).sort((a, b) => (b.at || 0) - (a.at || 0))
      for (const x of loose) takeFile(bag, x)
      filesGot = bag.slice(0, 8)
      if (open === filesRow) { paintFiles(); place(filesRow); tell() }
    }
    function giveFile(f) { if (!f?.path) return; if (!document.body.classList.contains('askopen')) window.__askOpen?.(true, { hand: true }) /* dropped on the docked pill: the typing bar opens with the file on it */; window.__attachFiles?.([{ name: f.name, path: f.path, size: f.size || 0 }]); hideFiles() }
    const onBar = (x, y) => { const hit = document.elementFromPoint(x, y); return !!hit?.closest?.('#ask,#shelf3d,#pics,#bar,#say,#files3d,#hints,#filedrag3d') }
    function pullFile(e, f, tap = true) {
      if (!f?.path || (e.type === 'pointerdown' && e.button !== 0)) return; if (tap) { e.preventDefault(); e.stopPropagation() }
      const x0 = e.clientX, y0 = e.clientY, hold = e.currentTarget, pid = e.pointerId; let moved = !tap, out = false
      const ghost = el('div', { id: 'filedrag3d' }, f.name)
      try { hold?.setPointerCapture?.(pid) } catch {}
      const stop = () => { removeEventListener('pointermove', mv, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); document.documentElement.removeEventListener('pointerleave', leave); try { hold?.releasePointerCapture?.(pid) } catch {} ghost.remove(); filePull = null; setTimeout(() => { fileDragged = false }, 0) }
      const leave = () => { if (!moved || out) return; out = true; stop(); hideFiles(); ask('files.dragout', { items: [f.path] }).then(r => { if (!r.ok) emit({ t: 'toast', text: r.error || 'That file could not be dragged.' }) }) }
      const mv = ev => {
        if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return
        if (!moved) { moved = true; filePull = f; document.body.append(ghost) }
        ghost.style.transform = `translate(${ev.clientX + 14}px,${ev.clientY + 16}px)`
        if (ev.clientX < 2 || ev.clientY < 2 || ev.clientX > innerWidth - 2 || ev.clientY > innerHeight - 2 || !onBar(ev.clientX, ev.clientY)) leave()
      }
      const up = ev => {
        if (out) return; stop()
        if (!moved) { if (tap) giveFile(f); return }
        const hit = document.elementFromPoint(ev.clientX, ev.clientY)
        if (hit?.closest?.('#files3d')) return hideFiles()
        giveFile(f)
      }
      filePull = f; if (moved) { fileDragged = true; document.body.append(ghost); ghost.style.transform = `translate(${e.clientX + 14}px,${e.clientY + 16}px)` }
      addEventListener('pointermove', mv, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true); document.documentElement.addEventListener('pointerleave', leave)
    }
    function beginFile(e, name, key) {
      let held = true; const done = () => { held = false }; addEventListener('pointerup', done, true)
      const start = f => {
        removeEventListener('pointerup', done, true)
        if (!f?.path) return
        openGot = f; fileDragged = true
        if (!held) return giveFile(f)
        pullFile({ type: 'pointermove', button: 0, buttons: 1, clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId, currentTarget: key, preventDefault() {}, stopPropagation() {} }, f, false)
      }
      if (openGot?.name === name && openGot.path) return start(openGot)
      findNamed(name).then(start)
    }
    function pullApp(e, nameOf, pinned) {
      if (e.button !== 0) return
      const name = nameOf(); if (!name) return
      const key = e.currentTarget, x0 = e.clientX, y0 = e.clientY
      const stop = () => { removeEventListener('pointermove', mv, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true) }
      const up = () => stop()
      const mv = ev => {
        const dx = ev.clientX - x0, dy = ev.clientY - y0
        if (Math.hypot(dx, dy) < 8) return
        if (pinned && Math.abs(dx) >= Math.abs(dy)) return /* a pinned key dragged along the bar is being moved, not handed to the chat */
        stop(); beginFile(ev, name, key)
      }
      addEventListener('pointermove', mv, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true)
    }
    function wireFiles(x) {
      if (x.p.special !== 'files' || x.b.dataset.files) return; x.b.dataset.files = '1'; x.b.setAttribute('aria-haspopup', 'true'); x.b.setAttribute('aria-expanded', 'false')
      x.b.addEventListener('pointerenter', () => { clearTimeout(filesHide); filesT = setTimeout(showFiles, 260) })
      x.b.addEventListener('pointerleave', e => { clearTimeout(filesT); if (filesRow.contains(e.relatedTarget) || filePull) return; filesHide = setTimeout(hideFiles, 320) })
    }
    filesRow.addEventListener('pointerenter', () => clearTimeout(filesHide))
    filesRow.addEventListener('pointerleave', e => { if (filePull || filesKey()?.contains(e.relatedTarget)) return; filesHide = setTimeout(hideFiles, 320) })
    // right-click on an app's key: its name, and what can be done with it. Every choice is a button to tap; a click elsewhere or Escape
    // closes it. Several windows: the same for the one used last, with "Open another" and "Close all" too
    function appMenu(g) {
      shut(); const n = g.wins.length, a = last1(g); if (!a) return; const w = a.w, b = g.b, up = front === w.hwnd && !w.minimized, ic = b.dataset.icon
      const pick = (t, sub, fn) => el('button', { class: 'pick1', type: 'button', role: 'menuitem', onclick: () => { shut(); fn() } }, el('b', {}, t), sub && el('small', {}, sub))
      menu = el('div', { class: 'pop menu3d', role: 'menu', 'aria-label': b.dataset.name },
        n > 1 ? el('div', { class: 'mhead3d' }, el('i', { class: 'mico3d' + (ic ? '' : ' noimg'), style: ic ? `--img:url("${ic}")` : '' }), el('span', {}, el('b', {}, appName(g)), el('small', {}, n + ' windows open')))
          : el('div', { class: 'mhead3d' }, el('i', { class: 'mico3d' + (w.icon ? '' : ' noimg'), style: w.icon ? `--img:url("${w.icon}")` : '' }), el('span', {}, el('b', {}, (w.title || '').trim() || w.app || 'App'), w.app && el('small', {}, w.app))),
        up ? pick('Minimise', n > 1 ? 'The one in front; its key stays' : 'Down to the bar; its key stays', () => ask('window.minimize', { hwnd: w.hwnd })) : pick('Bring it forward', n > 1 ? 'The one you used last' + (w.minimized ? ' (minimised)' : '') : w.minimized ? 'It is minimised' : 'In front of the other windows', () => ask('window.focus', { hwnd: w.hwnd })),
        n > 1 && pick('Open another', 'A new window, as its shortcut starts it', () => another(g)),
        pick('Close', n > 1 ? ((w.title || '').trim() || 'The one you used last') : 'As its own X button does: it can still ask to save first', () => ask('window.close', { hwnd: w.hwnd })),
        n > 1 && pick(`Close all ${n} windows`, 'As each one\'s own X button does: they can still ask to save first', () => { for (const x of g.wins) ask('window.close', { hwnd: x.w.hwnd }) }),
        (w.exe || w.app === 'Files') && pick('Pin to bar', 'Its key stays on the bar, open or not', () => pinWin(a)),
        pick('Cancel', '', () => {}))
      menu.by = b; document.body.append(menu); const r = b.getBoundingClientRect(), mw = menu.offsetWidth, mh = menu.offsetHeight
      menu.style.left = Math.round(Math.max(10, Math.min(innerWidth - mw - 10, r.left + r.width / 2 - mw / 2))) + 'px'; menu.style.top = Math.round(Math.max(10, r.top - mh - RISE - 14)) + 'px'
      menu.querySelector('.pick1')?.focus({ preventScroll: true })
    }
    const shut = () => { menu?.remove(); menu = null }
    addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target)) shut(); if (open && !open.contains(e.target) && !e.target.closest?.('#more3dkey,#tray3dkey,[data-pin=files]')) row(null) }, true)
    addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (menu) { e.stopImmediatePropagation(); const b = menu.by; shut(); b?.focus?.() } else if (open) { e.stopImmediatePropagation(); const k = open === trayRow ? trayKey : open === filesRow ? (filesKey() ?? moreKey) : moreKey; row(null); k.focus() } }, true)
    away(() => { shut(); if (open) row(null) }) /* an app's own menu opened, or another window came forward */
    addEventListener('resize', later)
    // the shell core's news
    let opens = 0; const win = w => ({ w, at: ++opens }) /* a window as the bar keeps it; at: its place in the order windows opened */
    function windows(l) { const seen = new Set(); for (const w of Array.isArray(l) ? l : []) { seen.add(w.hwnd); const a = list.get(w.hwnd) ?? win(w); a.w = { ...a.w, ...w }; list.set(w.hwnd, a); if (w.active) front = w.hwnd } for (const h of [...list.keys()]) if (!seen.has(h)) list.delete(h); noteOpen(); later() }
    function icons(l) { const seen = new Set(); for (const d of Array.isArray(l) ? l : []) { seen.add(d.key); const t = trays.get(d.key) ?? { d }; t.d = d; trays.set(d.key, t); if (!t.b) { paintTray(t); keep(t.b); trayRow.append(t.b) } else paintTray(t) } for (const [k, t] of trays) if (!seen.has(k)) { drop(t.b); trays.delete(k) } later() }
    async function fetchAll() { const [w, t] = await Promise.all([ask('windows'), ask('tray')]); if (w.ok) windows(w.data); if (t.ok) icons(t.data) }
    const EV = {
      'win.add': w => { const a = list.get(w.hwnd); if (a) a.w = { ...a.w, ...w }; else list.set(w.hwnd, win(w)); noteOpen(); later() },
      'win.change': w => { const a = list.get(w.hwnd); if (a) { a.w = { ...a.w, ...w }; noteOpen(); later() } },
      'win.flash': w => { const a = list.get(w.hwnd); if (a) { a.w = { ...a.w, ...w, flashing: true }; later() } else EV['win.add']({ ...w, flashing: true }) },
      'win.icon': d => { for (const a of list.values()) if (a.w.exe && a.w.exe.toLowerCase() === d.exe?.toLowerCase()) a.w.icon = d.icon; later() },
      'win.remove': w => { if (list.delete(w.hwnd)) { if (front === w.hwnd) front = 0; noteOpen(); later() } },
      'win.active': w => { if (w.desk) return; /* the desktop itself took the keyboard (a click on the bar): the app in front stays lit */ const h = list.has(w.hwnd) ? w.hwnd : list.has(w.owner) ? w.owner : 0; front = h; const a = list.get(h); if (a?.w.flashing) a.w.flashing = false; later() },
      'tray.add': d => icons([...[...trays.values()].map(t => t.d).filter(x => x.key !== d.key), d]),
      'tray.change': d => { const t = trays.get(d.key); if (t) { t.d = { ...t.d, ...d }; paintTray(t); later() } else EV['tray.add'](d) },
      'tray.remove': d => { const t = trays.get(d.key); if (t) { drop(t.b); trays.delete(d.key); later() } },
      'tray.balloon': d => emit({ t: 'toast', text: [d.app, d.title, d.text].filter(Boolean).join(': ').slice(0, 300) }),
      'screens.changed': () => { sent = ''; spots = ''; later() }, /* screens or scaling changed: measure again and say so */
      'fullscreen': d => { if (!d.device || d.device === device) document.body.classList.toggle('full3d', !!d.on) }, /* a game or film fills this screen: the bar rests (nothing lifts) until it ends */
      'keys': d => { const m = /^app:(\d+)$/.exec(d.action ?? ''); if (!m) return emit({ t: 'shell.key', action: d.action }) /* the launcher, Files, Run box, power, quick settings...: for the screens that will show them */; const a = slots()[+m[1] - 1]; if (a) keyNum(a) }, /* Win+1..9, Win+0: the Nth key, counted as the bar shows them: pinned apps first, then the other open apps (those behind "more" come after); pressed again and again, an app's windows one after another */
      'files.open': d => emit({ t: 'files.open', ...d }), /* a folder something asked Windows to open: for Files */
    }
    hear('shell', m => { if (S.screen || m.barwin && !S.barwin) return; /* the other monitors keep their own parts; the taskbar is on the main one, and on its own window when it has one (barwin.js) */ const first = !shell; shell = true; linked = !!m.on; device = m.device ?? device; document.body.classList.add('desk3d'); if (first) { sync(); if (on) mount2() } if (linked) { sent = ''; spots = ''; filled = null; fetchAll() } })
    hear('shell.ev', m => { if (shell) EV[m.ev]?.(m.data ?? {}) })
    hear('shell.re', m => { const f = waiting.get(m.id); if (f) { waiting.delete(m.id); f(m) } })
    // ---- pinned apps (prefs.barPins; the core's BarPins.cs reads shortcuts and pictures). A pinned key stands after the Apps key, before the
    // open apps, as the same glass key with the app's picture. Not running, a click starts it (its own shortcut, else as the launcher does;
    // File Explorer opens Workstation's Files). Running, it is that app's key: its windows show no keys of their own, a click brings its window
    // forward (or puts it down if it is in front; several windows: as any key with several), it is lit while in front and glows when one of its windows asks for you, and a
    // small light under it says it is running (open apps have it too). Which windows are a pin's: the same app id, the same program, or a
    // program inside the app's own folder (see BarPins.cs). The first time the bar is the taskbar it takes Windows' own taskbar pins, in
    // Windows' order. Right-click an app key: "Pin to bar"; a pinned key: "Unpin from bar". Drag a pinned key along the bar to move it.
    const pins = [] /* {p: the pin as kept, b: its key, wins: its open windows, most recent first} */, pics = new Map(), recent = new Map(); let tick = 0, importing = false, dragged = false
    const low = v => String(v ?? '').toLowerCase()
    const fit3 = (p, w) => { /* how surely window w is pin p's: 0 not at all, 4 the same app id */
      if (p.special === 'files') return !w.exe && w.app === 'Files' ? 3 : 0
      const e = low(w.exe); if (!e) return 0 /* Workstation's own windows (Settings, Calculator...) are never another app's */
      if (p.aumid && w.aumid && low(p.aumid) === low(w.aumid)) return 4
      if (p.aumid && w.aumid && /_crx_/i.test(w.aumid)) return 0 /* a web app the browser opened as an app of its own */
      if (p.exe && low(p.exe) === e) return 3
      if (p.exeName && e.split('\\').pop() === low(p.exeName) && (!p.under || e.startsWith(low(p.under)))) return 2
      return p.under && e.startsWith(low(p.under)) ? 1 : 0
    }
    // keys making room: where every key on the bar stood, and after a change each one slides from there on a real spring (motion.js: it carries
    // its speed past its place a touch and settles, run by the browser's own animations, so nothing runs once they land). A key that has further
    // to go sets off faster; a new app key drops in from above with weight, squashes as it
    // lands and its neighbours give way. Less motion: they just move
    const where3 = () => { const m = new Map(); if (on && !still()) for (const b of shelf.children) if (b.tagName === 'BUTTON' && b.offsetParent) m.set(b, b.getBoundingClientRect().left); return m }
    function glide(was, skip) {
      if (!was.size || still()) return
      for (const b of shelf.children) {
        if (b.tagName !== 'BUTTON' || !b.offsetParent || b === skip) continue; const x0 = was.get(b)
        if (x0 == null) { if (b.classList.contains('app')) { const f = feel('drop'); b.animate([{ translate: '0 -34px', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: f.duration, easing: f.easing }); b.animate([{ scale: '1 1' }, { scale: '1 1', offset: .16 }, { scale: '1.12 .84', offset: .24 }, { scale: '.97 1.04', offset: .4 }, { scale: '1 1' }], { duration: 520, easing: 'ease-out' }) /* falls in, squashes as it hits the bar, springs back */ } continue }
        const d = x0 - b.getBoundingClientRect().left; if (Math.abs(d) > 1) { const f = feel('key', Math.min(6, Math.abs(d) / 40)); b.animate([{ translate: `${d.toFixed(1)}px 0` }, { translate: '0 0' }], { duration: f.duration, easing: f.easing, composite: 'add' }) }
      }
    }
    function group() {
      for (const x of pins) x.wins = []
      for (const a of list.values()) { let best = null, s = 0; for (const x of pins) { const v = fit3(x.p, a.w); if (v > s) { s = v; best = x } } a.pin = best; if (best) best.wins.push(a) }
      for (const x of pins) { x.wins.sort((a, b) => (recent.get(b.w.hwnd) ?? 0) - (recent.get(a.w.hwnd) ?? 0)); paintPin(x) } /* an open pinned app shows only its pinned key (loose() leaves its windows out) */
    }
    // the open apps that aren't pinned: one key each, in the order each app's first window opened (a key keeps its place as its windows come
    // and go); a key whose windows have all closed (or been pinned) goes
    function loose() {
      const want = new Map()
      for (const a of list.values()) { if (a.pin) { a.g = null; continue } const k = gkOf(a.w); if (!want.has(k)) want.set(k, []); want.get(k).push(a) }
      for (const [k, g] of groups) if (!want.has(k)) { clearTimeout(g.holdT); if (g.b) drop(g.b); groups.delete(k) }
      for (const [k, wins] of want) { let g = groups.get(k); if (!g) groups.set(k, g = { k, wins: [], b: null }); g.wins = wins.sort((x, y) => x.at - y.at); for (const a of wins) a.g = g; paintGroup(g) }
      return [...groups.values()]
    }
    const slots = () => [...pins, ...loose()] /* pinned apps, then the other open apps, one key for each app */
    const FILES = () => { const s = appDef('files')?.icon; return s ? 'data:image/svg+xml,' + encodeURIComponent(s) : '' }
    function picOf(x) {
      const p = x.p; if (p.special === 'files') return FILES()
      if (pics.get(p.key)) return pics.get(p.key)
      if (!pics.has(p.key) && linked) { pics.set(p.key, null); (p.app ? ask('apps.icon', { app: p.app }) : Promise.resolve({})).then(r => r.ok && r.data?.png ? r : p.link || p.target ? ask('pins.icon', { path: p.link || p.target }) : r).then(r => { if (r.ok && r.data?.png) { pics.set(p.key, r.data.png); paintPin(x) } else pics.delete(p.key) }) }
      return x.wins.find(a => a.w.icon)?.w.icon ?? '' /* until its own picture comes: its window's */
    }
    function paintPin(x) {
      const p = x.p, b = x.b ??= el('button', { class: 'k3 app pin3d', type: 'button', 'data-pin': p.key, onclick: e => keyClick(x, e), onauxclick: e => { if (e.button === 1) { e.preventDefault(); start(x) } }, onmousedown: e => { if (e.button === 1) e.preventDefault() }, oncontextmenu: e => { e.preventDefault(); e.stopPropagation(); pinMenu(x) }, onpointerdown: e => drag(e, x) }, el('span', { class: 'stk3d', 'aria-hidden': 'true' }, el('i'), el('i')), el('span', { class: 'glow3d', 'aria-hidden': 'true' }), el('span', { class: 'halo3d', 'aria-hidden': 'true' }), el('span', { class: 'run3d', 'aria-hidden': 'true' }), el('b', { class: 'n3', 'aria-hidden': 'true' }))
      const n = x.wins.length, top = x.wins[0]?.w, fl = x.wins.some(a => a.w.flashing), lit = x.wins.some(a => a.w.hwnd === front && !a.w.minimized), going = !n && x.starting && Date.now() - x.starting < 8000
      const nm = (n > 1 ? p.name + ' · ' + n + ' windows' : n ? (top.title || '').trim() || p.name : p.name + (going ? ' · starting…' : '')) + (fl ? ' · wants you' : '')
      b.dataset.name = nm; b.setAttribute('aria-label', nm + (lit ? ', in front' : n ? ', open' : ', pinned') + (p.special === 'files' ? '; rest on it for recent files to drag into the chat' : '')) /* the label stays short; the recent files row says the rest */; if (p.special === 'files') wireFiles(x)
      const ic = picOf(x); if (ic && b.dataset.icon !== ic) { b.dataset.icon = ic; b.style.setProperty('--img', `url("${ic}")`) } b.classList.toggle('noimg', !ic)
      b.toggleAttribute('data-on', lit); b.classList.toggle('flash', fl); b.classList.toggle('run', n > 0); b.classList.toggle('min', n > 0 && x.wins.every(a => a.w.minimized)); b.classList.toggle('going', !!going)
      stack(x, b, n)
      if (T.for === b) words()
    }
    async function start(x) {
      const p = x.p; x.starting = Date.now(); paintPin(x); setTimeout(later, 8100)
      if (p.special === 'files') { if (window.__files) window.__files.open('home'); else openApp('files'); return }
      const viaLauncher = () => emit({ t: 'shell.launch', app: p.app, name: p.name }) /* the launcher's way (launcher.js): Store apps, Workstation's own Calculator and Clock, a toast if it fails */
      if (p.app && (p.special || !p.link)) return viaLauncher()
      const r = await ask('apps.launch', p.link ? { path: p.link } : { path: p.target, args: p.args ?? '' })
      if (r.ok) { if (r.data?.handled === 'files') { if (window.__files) window.__files.open(r.data.path || 'home'); else openApp('files') } return }
      if (p.app) return viaLauncher() /* its shortcut is gone: the launcher's own way */
      x.starting = 0; paintPin(x); emit({ t: 'toast', text: `${p.name} would not open: ${r.error ?? 'no answer'}` })
    }
    // pinning and unpinning, kept with the settings (without pictures: those are made again)
    const keepPin = p => Object.fromEntries(Object.entries(p).filter(([k, v]) => k !== 'icon' && v != null && v !== ''))
    function save() { const l = pins.map(x => keepPin(x.p)); S.prefs = { ...S.prefs, barPins: l }; engine({ t: 'prefs', prefs: { barPins: l } }) }
    function load(l) { /* the kept list (at start, or changed on the desktop's page): keys kept for pins that stay, so nothing jumps */
      const want = (Array.isArray(l) ? l : []).filter(p => p && p.key && p.name), ks = new Set(want.map(p => p.key))
      for (const x of [...pins]) if (!ks.has(x.p.key)) { pins.splice(pins.indexOf(x), 1); if (x.b) drop(x.b) }
      const by = new Map(pins.map(x => [x.p.key, x])); pins.length = 0
      for (const p of want) { if (pins.some(x => x.p.key === p.key)) continue; const x = by.get(p.key) ?? { p, wins: [] }; x.p = p; pins.push(x); if (!x.b) { paintPin(x); keep(x.b) } }
      if (on && sep.parentNode === shelf) later()
    }
    function add(p) {
      if (!p?.key || !p.name || pins.some(x => x.p.key === p.key || p.app && x.p.app === p.app)) return
      if (p.icon) pics.set(p.key, p.icon); const x = { p: keepPin(p), wins: [] }; pins.push(x); paintPin(x); keep(x.b); save(); later()
    }
    function unpin(x) { /* its key sinks into the bar, then the others close the gap */
      const i = pins.indexOf(x); if (i < 0) return; pins.splice(i, 1); pics.delete(x.p.key); save(); const b = x.b, gone = () => { drop(b); later() }
      if (still() || !b.isConnected || !b.offsetParent) return gone(); b.style.pointerEvents = 'none'; b.animate([{ scale: '1', opacity: 1 }, { scale: '1.08', opacity: 1, offset: .25 }, { scale: '.35', opacity: 0 }], { duration: 230, easing: 'cubic-bezier(.5,0,.75,.2)', fill: 'forwards' }).finished.then(gone, gone)
    }
    const pinOf = o => o?.special === 'files' ? pins.find(x => x.p.key === 'files') : pins.find(x => x.p.app === o?.app || x.p.key === 'app:' + o?.app)
    async function pinApp(o) { /* from the launcher: {app, name, special} */
      if (!o?.app) return; const r = await ask('pins.make', { app: o.app })
      add(r.ok && r.data ? r.data : { key: o.special === 'files' ? 'files' : 'app:' + o.app, app: o.app, name: o.special === 'files' ? 'Files' : o.name || o.app, special: o.special ?? undefined })
    }
    async function pinWin(a) { /* from an open app's key */
      const w = a.w; if (!w.exe) return w.app === 'Files' && add({ key: 'files', name: 'Files', special: 'files' })
      const r = await ask('pins.make', { exe: w.exe, aumid: w.aumid ?? '', name: w.app ?? '' })
      add(r.ok && r.data ? r.data : { key: 'exe:' + low(w.exe), name: w.app || 'App', target: w.exe, exe: w.exe, aumid: w.aumid ?? undefined })
    }
    // the first time the bar is the taskbar: Windows' own taskbar pins. Asked again only if that failed (an older shell core, say)
    function first() {
      if (importing || !linked || !S.prefs || Array.isArray(S.prefs.barPins)) return; importing = true
      ask('pins.windows').then(r => { importing = false; if (!r.ok || Array.isArray(S.prefs?.barPins)) return; const l = (r.data?.pins ?? []).filter(p => p && p.key && p.name); for (const p of l) if (p.icon) pics.set(p.key, p.icon); load(l.map(keepPin)); save() })
    }
    hear('engine', m => { if (!shell || !m.prefs) return; if (Array.isArray(S.prefs?.barPins)) load(S.prefs.barPins); else first() })
    hear('prefs.sync', m => { if (shell && Array.isArray(m.prefs?.barPins)) load(m.prefs.barPins) })
    hear('shell', () => { if (!shell) return; if (Array.isArray(S.prefs?.barPins) && !pins.length) load(S.prefs.barPins); first() })
    hear('shell.ev', m => { if (!shell) return; const d = m.data ?? {}; if (m.ev === 'win.active' && !d.desk) recent.set(list.has(d.owner) && !list.has(d.hwnd) ? d.owner : d.hwnd, ++tick); else if (m.ev === 'win.add') recent.set(d.hwnd, ++tick); else if (m.ev === 'win.icon') later() }) /* which of a pinned app's windows was in front last */
    // right-click on a pinned key: what can be done with it, every choice a button to tap
    function pinMenu(x) {
      shut(); const p = x.p, b = x.b, a = x.wins[0], n = x.wins.length, up = a && front === a.w.hwnd && !a.w.minimized, ic = b.dataset.icon
      const pick = (t, sub, fn) => el('button', { class: 'pick1', type: 'button', role: 'menuitem', onclick: () => { shut(); fn() } }, el('b', {}, t), sub && el('small', {}, sub))
      menu = el('div', { class: 'pop menu3d', role: 'menu', 'aria-label': b.dataset.name },
        el('div', { class: 'mhead3d' }, el('i', { class: 'mico3d' + (ic ? '' : ' noimg'), style: ic ? `--img:url("${ic}")` : '' }), el('span', {}, el('b', {}, p.name), el('small', {}, n ? (n === 1 ? 'Open' : n + ' windows open') : 'Pinned to the bar'))),
        ...(a ? [up ? pick('Minimise', 'Down to the bar; its key stays', () => ask('window.minimize', { hwnd: a.w.hwnd })) : pick('Bring it forward', a.w.minimized ? 'It is minimised' : 'In front of the other windows', () => ask('window.focus', { hwnd: a.w.hwnd })),
          pick('Open another', p.special === 'files' ? 'A new Files window' : 'Starts it again, as its shortcut does', () => start(x)),
          pick(n === 1 ? 'Close' : `Close all ${n} windows`, 'As its own X button does: it can still ask to save first', () => { for (const w of x.wins) ask('window.close', { hwnd: w.w.hwnd }) })] : [pick('Open', p.special === 'files' ? 'Workstation\'s Files' : '', () => start(x))]),
        pick('Unpin from bar', n ? 'Its key goes when it closes' : 'Its key goes from the bar', () => unpin(x)),
        pick('Cancel', '', () => {}))
      menu.by = b; document.body.append(menu); const r = b.getBoundingClientRect(), mw = menu.offsetWidth, mh = menu.offsetHeight
      menu.style.left = Math.round(Math.max(10, Math.min(innerWidth - mw - 10, r.left + r.width / 2 - mw / 2))) + 'px'; menu.style.top = Math.round(Math.max(10, r.top - mh - RISE - 14)) + 'px'
      menu.querySelector('.pick1')?.focus({ preventScroll: true })
    }
    // dragging a pinned key along the bar moves it among the pinned keys; let go and the new order is kept
    function drag(e, x) {
      if (e.button !== 0 || x.b.parentNode !== shelf) return; const x0 = e.clientX, y0 = e.clientY; let moved = false, handed = false
      const mid = b => { const r = b.getBoundingClientRect(); return r.left + r.width / 2 }, fileName = titleFile(x.wins[0]?.w?.title)
      const mv = ev => {
        if (handed) return
        if (fileName && Math.hypot(ev.clientX - x0, ev.clientY - y0) >= 8 && Math.abs(ev.clientY - y0) > Math.abs(ev.clientX - x0)) {
          handed = true; removeEventListener('pointermove', mv, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true)
          if (moved) { x.b.classList.remove('drag3d'); pinMoved = false }
          beginFile(ev, fileName, x.b); return
        }
        if (!moved && Math.abs(ev.clientX - x0) < 8) return; if (!moved) { moved = true; pinMoved = true; clearTimeout(filesT); hideFiles(); x.b.classList.add('drag3d') }
        const lane = pins.filter(y => y.b.parentNode === shelf), i = lane.indexOf(x), next = lane[i + 1], prev = lane[i - 1]
        const to = next && ev.clientX > mid(next.b) ? next : prev && ev.clientX < mid(prev.b) ? prev : null; if (!to) return
        const was = where3(); if (to === next) to.b.after(x.b); else to.b.before(x.b); glide(was, x.b); pins.splice(pins.indexOf(x), 1); pins.splice(pins.indexOf(to) + (to === next ? 1 : 0), 0, x); aim()
      }
      const up = () => { removeEventListener('pointermove', mv, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); pinMoved = false; if (!moved) return; x.b.classList.remove('drag3d'); dragged = true; setTimeout(() => { dragged = false }); save(); later() }
      addEventListener('pointermove', mv, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true)
    }
    hear('engine', m => { if (m.prefs && shell) later() }); hear('prefs.sync', m => { if (shell && m.prefs && ('barHidden' in m.prefs || 'appsFull' in m.prefs)) later() }) /* the saved settings arrive, or change on the desktop's page */
    const tiffanyKey = el('button', { id: 'tiffany3d', class: 'k3', type: 'button', 'data-name': 'Tiffany · open the typing bar', 'aria-label': 'Tiffany, open the typing bar', 'aria-pressed': 'false', onclick: () => askOpen(!document.body.classList.contains('askopen'), { hand: true, type: true }) })
    /* The typing bar in the whole-desktop edition. Put away, the app pill docks at the bottom middle of the screen (bar3d.css); open, the keys
       stand on its glass again. The desktop's page decides (app.js askWant: open while Conversations is open, unless Tiffany's key said
       otherwise) and the bar's page follows it; a press here is sent there as your choice (hand). The Alongside edition never puts it away.
       The pill, the Spotify and Discord pills and the box glide between their places on the panels' spring; Less motion just puts them there. */
    const shellBar = () => { const B = document.body.classList; return B.contains('desk3d') || B.contains('barwin') || B.contains('nobar') }
    function askOpen(to, { hand = false, type = false } = {}) {
      to = !!to; const B = document.body.classList
      if (!shellBar()) { if (B.contains('askopen') || B.contains('askshut')) { B.remove('askopen', 'askshut'); window.__bar3d?.relay?.() } return }
      if (hand) window.__askHand?.(to)
      tiffanyKey.setAttribute('aria-pressed', String(to)); tiffanyKey.setAttribute('aria-label', to ? 'Tiffany, put the typing bar away' : 'Tiffany, open the typing bar'); tiffanyKey.dataset.name = to ? 'Tiffany · put the typing bar away' : 'Tiffany · open the typing bar'; if (T.for === tiffanyKey) words()
      const say = document.getElementById('say')
      if (B.contains('askopen') !== to || B.contains('askshut') === to) { askGlide(() => { B.toggle('askopen', to); B.toggle('askshut', !to) }, to); if (shell) later() /* docked or on the glass, a different room for the keys */; else window.__bar3d?.relay?.() } /* nothing changed: nothing to lay out again (idle stays idle) */
      if (to && type) say?.focus({ preventScroll: true }); else if (!to && document.activeElement === say) say.blur()
    }
    /* FLIP: where the pill and its neighbours stood, the change, where they stand now; each glides from the old place to the new on the spring.
       #bar's own slide is held for the change, or the pill would ride both at once. Interrupted, a glide starts from where it is seen. */
    /* The rim: switching the typing bar, one glass border lets go of the app pill and springs into the typing bar's shape (and back). The
       typing bar's words and buttons come in only once it has landed. Both are the same pill of glass (bar3d.css), so the border that lands
       is the typing bar's own edge. Less motion: no rim, they just change. outline(): the glass edge that shows now */
    const outline = () => { const B = document.body.classList; if (B.contains('nobar')) return null
      if (B.contains('askshut')) { const r = shelf.getBoundingClientRect(), d = parseFloat(getComputedStyle(shelf).getPropertyValue('--dockin')) || 0; return r.width ? { x: r.left, y: r.top + d, w: r.width, h: r.height - d } : null }
      const a = ask0()?.getBoundingClientRect(); return a?.width ? { x: a.left, y: a.top, w: a.width, h: a.height } : null }
    let rim = null
    function rimGo(a, b, up) {
      const B = document.body.classList; rim?.remove(); rim = null; if (!a || !b) { B.remove('rimgo'); return }
      const n = rim = el('div', { id: 'rim3d', 'aria-hidden': 'true' }), box = o => ({ left: o.x + 'px', top: o.y + 'px', width: o.w + 'px', height: o.h + 'px', borderRadius: Math.min(28, o.h / 2) + 'px' })
      Object.assign(n.style, box(a)); document.body.append(n); B.add('rimgo')
      const f = feel('pane'), m = n.animate([box(a), box(b)], { duration: f.duration, easing: f.easing, fill: 'forwards' })
      const land = () => { if (rim !== n) return; B.remove('rimgo'); n.remove(); rim = null
        if (up) for (const k of document.querySelectorAll('#ask>:not(#shelf3d)')) if (k.getClientRects().length) k.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.3,1)' }) /* landed: the typing bar's words and buttons come in */ }
      setTimeout(land, Math.round(f.duration * .5)) /* it has arrived (the spring's last settle is a pixel or two): hand over to the real edge */
    }
    function askGlide(change, up) {
      const B = document.body.classList, list = () => [shelf, document.querySelector('#pill .pcard') && document.getElementById('pill')].filter(n => n && n.isConnected && !n.hidden)
      const box = n => (n.id === 'pill' ? n.querySelector('.pcard') : n).getBoundingClientRect(), was = new Map(list().map(n => [n, box(n)]))
      const from = outline(); window.__askGlideTo = 0; B.add('askmove'); change(); window.__pill?.place?.(); window.__island?.place?.(); const to = outline()
      requestAnimationFrame(() => requestAnimationFrame(() => B.remove('askmove')))
      if (calm() || !on) { B.remove('rimgo'); return }
      rimGo(from, to, up)
      const f = feel('pane')
      for (const n of list()) { const a = was.get(n), b = box(n); if (!a?.width || !b.width) continue; const dx = (a.left + a.right - b.left - b.right) / 2, dy = a.bottom - b.bottom; if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
        for (const x of n.getAnimations()) if (x.id === 'askglide') x.cancel()
        n.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'translate(0,0)' }], { duration: f.duration, easing: f.easing, composite: 'add', id: 'askglide' }) }
      window.__askGlideTo = performance.now() + f.duration; clearTimeout(askGlide.t); askGlide.t = setTimeout(() => { window.__askGlideTo = 0; window.__pill?.place?.(); window.__island?.place?.(); tell() /* landed: the bar's place told once more, measured at rest (no layout, no frame) */ }, f.duration + 30) /* the pills hold their new places while they glide (a look at the pill mid-flight would put them where it is seen), then check once they land */

    }
    window.__askOpen = askOpen
    addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('askopen') && shellBar() && !e.defaultPrevented && !document.querySelector('.lpane:not([hidden]),#qs3d:not([hidden]),#cal3d:not([hidden]),#settings:not([hidden]),#convs:not([hidden]),#hints:not([hidden]),.menu3d,.dlg-wrap')) askOpen(false, { hand: true }) }) /* Escape puts the typing bar away, once nothing smaller is open to close first */
    function mount2() { if (sep.parentNode === shelf) return; tip.before(tiffanyKey, ...extras.filter(x => x.dataset.lead), sep, startKey, ...pins.map(x => x.b), ...[...groups.values()].map(g => g.b).filter(Boolean), moreKey, trayKey, ...extras.filter(x => !x.dataset.lead), hideKey, moreRow, trayRow, filesRow); document.body.append(tab); for (const b of [tiffanyKey, startKey, moreKey, trayKey, hideKey, ...extras, ...pins.map(x => x.b), ...[...groups.values()].map(g => g.b).filter(Boolean), ...[...trays.values()].map(t => t.b)]) if (!st.has(b)) keep(b); noteOpen(); later() }
    return {
      get shell() { return shell },
      mount() { if (shell) mount2() },
      extra(b) { if (extras.includes(b)) return; extras.push(b); if (on && sep.parentNode === shelf) { if (b.dataset.lead) sep.before(b); else (extras.filter(x => x !== b && !x.dataset.lead).at(-1) ?? trayKey).after(b); keep(b); later() } }, /* data-lead: with the bar's own keys, after Tiffany's (Widgets); the tray, quick settings and the clock stay at the end */ /* a key added at the end of the row, with the same springs and label; data-w and data-wt: its width, normal and in a full row */
      relay: later,
      pinned: o => !!pinOf(o), pin: o => pinApp(o), unpin: o => { const x = pinOf(o); if (x) unpin(x) }, /* the launcher's "Pin to bar" (launcher.js): o is {app, name, special} */
      unmount() { row(null); shut(); for (const n of [tiffanyKey, sep, startKey, moreKey, trayKey, ...extras, hideKey, moreRow, trayRow, filesRow, tab, ...pins.map(x => x.b), ...[...groups.values()].map(g => g.b)]) n?.remove(); shelf.classList.remove('tight'); shelf.style.translate = ''; clearTimeout(slideT); document.body.classList.remove('barhide', 'barhid', 'barlone', 'barslide', 'barfade', 'askopen', 'askshut') },
      hide: to => hideBar(!!to), /* checks, Settings > System */
      peek2: k => { if (peeking === !!k) return; peeking = !!k; slide() }, /* barwin.js: a panel that takes the keyboard is open (or closed) */
      fill: to => { S.prefs = { ...S.prefs, appsFull: !!to }; engine({ t: 'prefs', prefs: { appsFull: !!to } }); later() }, /* Settings > System: Open apps full screen */
      keyWins: b => { const o = b.dataset.pin ? pins.find(x => x.b === b) : groups.get(b.dataset.group ?? ''); return o && o.b === b ? hwndsOf(o) : null }, /* a key's windows for its previews, in the order they opened (null: not an app's key) */
      keySel: b => { const o = b.dataset.pin ? pins.find(x => x.b === b) : groups.get(b.dataset.group ?? ''); return o ? inFront(o) : 0 }, /* which of them is in front (0: none) */
      get linked() { return linked },
      hidden: () => ({ pref: !!S.prefs?.barHidden, peeking, near, away: document.body.classList.contains('barhide'), lone: document.body.classList.contains('barlone'), gone: document.body.classList.contains('barhid'), moving: ['barslide', 'barfade'].some(c => document.body.classList.contains(c)) }),
      peek: () => ({ shell, linked, front, apps: [...list.values()].map(a => { const b = a.pin?.b ?? a.g?.b; return { hwnd: a.w.hwnd, name: b?.dataset.name ?? '', where: a.pin ? 'pin' : b?.parentNode === shelf ? 'bar' : b?.parentNode === moreRow ? 'more' : 'none', on: !!b?.hasAttribute('data-on'), flash: !!b?.classList.contains('flash') } }),
        groups: [...groups.values()].map(g => ({ key: g.k, n: g.wins.length, hwnds: hwndsOf(g), name: g.b?.dataset.name, where: g.b?.parentNode === shelf ? 'bar' : g.b?.parentNode === moreRow ? 'more' : 'none', on: !!g.b?.hasAttribute('data-on'), badge: g.b?.hasAttribute('data-many') ? g.b.querySelector('.n3').textContent : '', stack: +(g.b?.dataset.stack ?? 0), going: !!g.b?.classList.contains('going') })), pins: pins.map(x => ({ key: x.p.key, name: x.b.dataset.name, where: x.b.parentNode === shelf ? 'bar' : x.b.parentNode === moreRow ? 'more' : 'none', on: x.b.hasAttribute('data-on'), run: x.wins.length, wins: x.wins.map(a => a.w.hwnd), flash: x.b.classList.contains('flash'), badge: x.b.hasAttribute('data-many') ? x.b.querySelector('.n3').textContent : '', stack: +(x.b.dataset.stack ?? 0) })), tray: [...trays.keys()], tight: shelf.classList.contains('tight'), open: open?.id ?? null, more: moreKey.hidden ? 0 : moreRow.children.length }),
    }
  })()
  // ---- window previews (the whole-desktop edition): resting on an open app's key, or a pinned key with windows open, shows its windows
  // above it, live, as Windows' taskbar thumbnails do. A page can't show Windows' live window pictures, so the shell core draws them itself
  // (Previews.cs); this only says which key the pointer is on and where its face is when lifted (page pixels: Workstation.exe turns them
  // into the screen's). The core waits a moment of rest, shows them, swaps at once to another key, and hides them when the pointer has gone
  // from both. While they show, the key stays lifted (Windows keeps its button lit the same way) and its name steps aside: the tiles carry
  // the titles. A click on the key, its menu, the bar going away or a game taking the screen hides them at once
  const pv = (() => {
    let on = null, shown = false, n = 0, asked = false, sent = '', picked = 0, holdT = 0
    const send = (what, o = {}) => host({ t: 'shell.do', id: 'pv' + (++n), do: what, ...o })
    const keyOf = e => { const b = e.target.closest?.('#shelf3d .k3.app'); return b && !b.classList.contains('tray') && st.has(b) ? b : null }
    const wins = b => apps.shell && apps.linked ? apps.keyWins(b) : null /* its windows, in the order they opened (null: no previews for it) */
    const face = b => { const P = b.offsetParent && rest(b.offsetParent), r = P ? { left: P.left + b.offsetLeft, top: P.top + b.offsetTop, right: P.left + b.offsetLeft + b.offsetWidth, bottom: P.top + b.offsetTop + b.offsetHeight } : rest(b); return { L: Math.round(r.left), T: Math.round(r.top - RISE), R: Math.round(r.right), B: Math.round(r.bottom) } } /* its box as laid out, whatever lift or lean it has right now, then as high as it lifts */
    const busy = () => { const B = document.body.classList; return B.contains('full3d') || B.contains('barhide') || !!document.querySelector('.menu3d') }
    const quiet = () => !!S.prefs?.calm || matchMedia('(prefers-reduced-motion:reduce)').matches
    const hold = () => { holdT = performance.now() + 900 } /* a click on the key is bringing one of its windows forward: that is no reason for them to go */
    function hide() { const was = on || shown; on = null; asked = false; sent = ''; picked = 0; if (was) { send('previews.hide'); calm() } }
    function calm() { shown = false; asked = false; tip.classList.remove('pv3d'); aim() } /* they went: the key settles, its name may show again */
    function ask1(b, h, o = {}) { const k = face(b); sent = JSON.stringify([k, h]); const sel = h.length > 1 ? apps.keySel(b) : 0; picked = sel; send('previews.hover', { key: k, hwnds: h, calm: quiet(), ...(sel ? { sel } : {}), ...o }) }
    shelf.addEventListener('pointerover', e => { const b = keyOf(e); if (!b || b === on) return; const h = wins(b); if (!h || busy()) return; on = b; asked = false; ask1(b, h) })
    shelf.addEventListener('pointerout', e => { const b = keyOf(e); if (b && b === on && !b.contains(e.relatedTarget)) { send('previews.leave'); if (!shown && !asked) on = null /* left before they showed: the core's wait ends, so coming back asks again */ } })
    shelf.addEventListener('pointerdown', e => { const b = keyOf(e); if (b && !(e.button === 0 && !e.shiftKey && b.parentNode === shelf && (wins(b)?.length ?? 0) > 1)) hide() }, true) /* a key with several windows keeps them: its click shows them, or goes to the next */
    shelf.addEventListener('contextmenu', e => { if (keyOf(e)) hide() }, true)
    new MutationObserver(() => { if ((on || shown) && busy()) hide() }).observe(document.body, { attributes: true, attributeFilter: ['class'] })
    away(() => { if ((on || shown) && performance.now() > holdT) hide() }) /* another window came forward (a tile was clicked), or an app's own menu opened */
    hear('shell.ev', m => { if (m.ev === 'previews.shown') { shown = true; if (on) tip.classList.add('pv3d'); aim() } else if (m.ev === 'previews.closed') { on = null; asked = false; sent = ''; picked = 0; calm() } })
    held3d = () => shown ? on : null
    pvNow = {
      /* a click on a key with several windows: its windows at once, the one in front picked out */
      open(b, h) { if (busy() || !wins(b)) return; on = b; asked = true; hold(); ask1(b, h, { now: true }) },
      /* the key clicked again brought this one forward: its tile is picked out */
      select(h) { if (!on || !(shown || asked)) return; hold(); if (h === picked) return; picked = h; send('previews.select', { hwnd: h }) },
      showing: b => on === b && (shown || asked),
      /* after every change on the bar: the key's windows (one opened or closed), its place and which is in front, told again if they changed */
      sync() {
        if (!on || !(shown || asked)) return; if (!on.isConnected || !on.offsetParent) return hide()
        const h = wins(on); if (!h || !h.length) return hide()
        if (JSON.stringify([face(on), h]) !== sent) return ask1(on, h)
        const s = h.length > 1 ? apps.keySel(on) : 0; if (s && s !== picked) { picked = s; send('previews.select', { hwnd: s }) }
      },
    }
    return { state: () => ({ on: on?.dataset.hwnd ?? on?.dataset.pin ?? null, shown, asked, picked }), hide }
  })()
  function awake() { return apps.shell && !!S.covered && !S.prefs?.calm } /* the whole-desktop edition: a window over the scene rests the scene, but the bar stays in view (above maximised windows) and keeps moving; Less motion still stills it */
  document.body.classList.toggle('keysfloat', S.prefs?.barKeys !== 'never' /* always floating */); document.body.classList.toggle('bar3d', S.prefs?.bar3d !== false); sync() /* Settings keeps the classes in step after this */
  window.__bar3d = { get on() { return on }, keys: () => keys.slice(), springs: () => [...st].map(([b, s]) => [b.id || b.dataset.hwnd || (b.dataset.pin ? 'pin:' + b.dataset.pin : ''), +s.m.toFixed(3), +s.u.toFixed(3)]), running: () => !!raf, apps: () => apps.peek(), extra: b => apps.extra(b), relay: () => apps.relay(), hide: to => apps.hide(to), peek: k => apps.peek2(k), fill: to => apps.fill(to), hidden: () => apps.hidden(), pinned: o => apps.pinned(o), pin: o => apps.pin(o), unpin: o => apps.unpin(o), previews: () => pv.state() }
}
