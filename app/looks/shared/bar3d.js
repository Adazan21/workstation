// The 3D bar (Settings > Look > 3D bar, experimental; on unless switched off): the ask bar as a thick block of glass. Its buttons are small
// glass keys on the block's top: Resting (Settings > Look > Bar keys; the usual) leans them back gently, all alike, and one lifts and
// straightens a little under the hand or keyboard focus; Floating stands them on the top and one springs up. Its neighbours lift a
// little, and its name shows above it. The plan gauges move into the bar, just left
// of Ask: the ring and its percentage inside, each one's name and time left lying on the top above it. The keys and gauges are the very
// same elements (same ids, same clicks), only moved; switching it off puts each one back where it was, so the flat bar is exactly as before. Nothing moves while nothing happens: the springs run only while they
// settle, at most 60 frames a second, and with Less motion things only light up.
import { el } from './link.js'
const IDS = ['brain', 'mic', 'play', 'chat2', 'web', 'pic', 'gear']
// line drawings on a 24 by 24 grid, drawn in the theme's light (the colour comes from CSS; these are only the shapes)
const ICON = {
  brain: '<path d="M10 3.6c.7 4.5 2.9 6.7 7.4 7.4-4.5.7-6.7 2.9-7.4 7.4-.7-4.5-2.9-6.7-7.4-7.4 4.5-.7 6.7-2.9 7.4-7.4z"/><path d="M18.4 14.3c.3 1.8 1.1 2.6 2.9 2.9-1.8.3-2.6 1.1-2.9 2.9-.3-1.8-1.1-2.6-2.9-2.9 1.8-.3 2.6-1.1 2.9-2.9z"/><circle cx="18.6" cy="5.2" r=".7"/>',
  mic: '<rect x="9" y="2.8" width="6" height="11.4" rx="3"/><path d="M5.6 11.2a6.4 6.4 0 0 0 12.8 0M12 17.6v3.6M8.8 21.2h6.4"/>',
  play: '<path d="M7.2 7.5h9.6a4.6 4.6 0 0 1 4.5 3.7l.95 4.9a2.7 2.7 0 0 1-4.7 2.3L15.3 16H8.7l-2.25 2.4a2.7 2.7 0 0 1-4.7-2.3l.95-4.9A4.6 4.6 0 0 1 7.2 7.5z"/><path d="M7.6 10.4v3.6M5.8 12.2h3.6"/><circle cx="15.7" cy="11.2" r=".5"/><circle cx="17.7" cy="13.2" r=".5"/>',
  chat2: '<path d="M5 5.2h14a2.5 2.5 0 0 1 2.5 2.5v7.6a2.5 2.5 0 0 1-2.5 2.5h-6.4l-4.6 3.4v-3.4H5a2.5 2.5 0 0 1-2.5-2.5V7.7A2.5 2.5 0 0 1 5 5.2z"/><circle cx="9" cy="11.5" r=".6"/><circle cx="15" cy="11.5" r=".6"/>',
  web: '<circle cx="12" cy="12" r="9.2"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z"/><circle cx="12" cy="12" r=".5"/>', /* the desktop's browser: a compass */
  pic: '<rect x="2.8" y="4.8" width="18.4" height="14.4" rx="2.6"/><circle cx="15.8" cy="9.4" r="1.6"/><path d="M3.4 17.4l5.1-5.1 4.3 4.3 2.6-2.6 4.8 4.8"/>',
  gear: '<path d="M10.63 4.83L10.87 2.47A9.6 9.6 0 0 1 13.13 2.47L13.37 4.83A7.3 7.3 0 0 1 16.1 5.96L17.94 4.46A9.6 9.6 0 0 1 19.54 6.06L18.04 7.9A7.3 7.3 0 0 1 19.17 10.63L21.53 10.87A9.6 9.6 0 0 1 21.53 13.13L19.17 13.37A7.3 7.3 0 0 1 18.04 16.1L19.54 17.94A9.6 9.6 0 0 1 17.94 19.54L16.1 18.04A7.3 7.3 0 0 1 13.37 19.17L13.13 21.53A9.6 9.6 0 0 1 10.87 21.53L10.63 19.17A7.3 7.3 0 0 1 7.9 18.04L6.06 19.54A9.6 9.6 0 0 1 4.46 17.94L5.96 16.1A7.3 7.3 0 0 1 4.83 13.37L2.47 13.13A9.6 9.6 0 0 1 2.47 10.87L4.83 10.63A7.3 7.3 0 0 1 5.96 7.9L4.46 6.06A9.6 9.6 0 0 1 6.06 4.46L7.9 5.96A7.3 7.3 0 0 1 10.63 4.83Z"/><circle cx="12" cy="12" r="3.1"/>',
}
// what the label above a key says; the rest say what their button says ("Voice off", "Game mode", "Settings")
const NAME = {
  brain: b => { const n = b.querySelector('span')?.textContent.trim(); return n && n !== 'AI' ? 'AI team: ' + n + ' leads' : 'AI team' },
  pic: () => 'Add photos',
  web: b => { const n = +b.dataset.n || 0; return 'Browser' + (n ? ' · ' + n + (n === 1 ? ' tab' : ' tabs') : '') + (b.getAttribute('aria-pressed') === 'true' ? '' : n ? ' (put away)' : '') },
  chat2: b => { const n = parseInt(b.querySelector('.count')?.textContent) || 0; return 'Discord' + (n ? ' · ' + n + (n === 1 ? ' mention' : ' mentions') : '') },
}
const LIFT = 18, GROW = .32, KEY = 40, NEAR = [1, .36, .1] /* how far each key rises: the one under the hand, then its neighbours */
const RISE = LIFT + KEY * GROW /* how far a key's top rises at full lift */
export function bar3d({ S }) {
  const art = IDS.map(id => `#shelf3d>#${id}{--ico:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON[id]}</svg>`)}")}`).join('\n')
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./bar3d.css', import.meta.url).href }), el('style', { id: 'bar3d-icons' }, art))
  const shelf = el('div', { id: 'shelf3d', role: 'toolbar', 'aria-label': 'Tools' }), tip = el('div', { id: 'tip3d', 'aria-hidden': 'true' })
  const st = new Map(); let keys = [], back = [], hudBack = null, on = false, hover = null, focus = null, raf = 0, last = 0
  const T = { x: 0, to: 0, a: 0, v: 0, for: null } /* the label: where it is across, how visible, and whose */
  const still = () => document.body.classList.contains('still') || matchMedia('(prefers-reduced-motion:reduce)').matches
  const name = b => (NAME[b.id] ?? (n => n.textContent.trim()))(b)
  const centre = b => b.offsetLeft + b.offsetWidth / 2
  const spring = () => ({ m: 0, v: 0, t: 0, u: 0, uv: 0, ut: 0, w: '0', wu: '0' }) /* m: lift and grow; u: stood up, 0 lying and 1 upright */
  const VARS = ['--m', '--u']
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
    shelf.append(...keys, tip); on = true; hover = focus = null; T.a = 0; T.for = null; paintTip(); hudIn()
  }
  function unmount() {
    cancelAnimationFrame(raf); raf = 0; last = 0
    for (const [b, p, n] of back) { if (n && n.parentNode !== p) p.append(b); else p.insertBefore(b, n); for (const k of VARS) b.style.removeProperty(k); if (!b.getAttribute('style')) b.removeAttribute('style'); b.removeAttribute('data-hot'); if (b.dataset.title3d) { b.title = b.dataset.title3d; delete b.dataset.title3d } }
    hudOut(); shelf.remove(); st.clear(); keys = []; back = []; on = false; hover = focus = null
  }
  const sync = () => { const want = document.body.classList.contains('bar3d'); if (want && !on) mount(); else if (!want && on) unmount() }
  // which keys rise: the one pointed at (or focused from the keyboard) stands up all the way; its neighbours lift a little, still lying
  function aim() {
    if (!on) return
    const vis = keys.filter(b => b.offsetParent), act = hover ?? focus, i = vis.indexOf(act)
    for (const b of keys) { const d = i < 0 || !vis.includes(b) ? 9 : Math.abs(vis.indexOf(b) - i), s = st.get(b); s.t = NEAR[d] ?? 0; s.ut = b === act ? 1 : 0; b.toggleAttribute('data-hot', b === act) }
    if (act) { T.to = centre(act); if (!T.a || still()) T.x = T.to; T.for = act; words() }
    if (still()) { calm(); T.a = act ? 1 : 0; paintTip(); return }
    kick()
  }
  const calm = () => { cancelAnimationFrame(raf); raf = 0; last = 0; for (const [n, s] of st) { s.m = s.v = s.u = s.uv = 0; put(n, s) } } /* Less motion: everything lies still at once */
  const put = (n, s) => { const w = Math.max(-.12, s.m).toFixed(3), wu = Math.max(-.2, Math.min(1.2, s.u)).toFixed(3); if (w !== s.w) { s.w = w; n.style.setProperty('--m', w) } if (wu !== s.wu) { s.wu = wu; n.style.setProperty('--u', wu) } }
  const words = () => { if (!T.for) return; const w = name(T.for); if (tip.textContent !== w) tip.textContent = w }
  const paintTip = () => { const m = Math.max(0, Math.min(1.2, st.get(T.for)?.m ?? 0)); tip.style.opacity = Math.max(0, Math.min(1, T.a)).toFixed(3); tip.style.transform = `translate(calc(${T.x.toFixed(1)}px - 50%),${(-RISE * m).toFixed(1)}px) scale(${(.92 + .08 * Math.min(1, T.a)).toFixed(3)})` }
  // one step of every spring. A weighty spring for the keys (it overshoots a little and settles), a quick one for the label
  function step(now) {
    raf = 0
    if (still()) return calm()
    if (last && now - last < 14.5) { raf = requestAnimationFrame(step); return } /* a fast screen: skip refreshes until the next 60-a-second frame is due */
    const dt = last ? Math.min(.034, (now - last) / 1000) : 1 / 60; last = now; let busy = false
    for (const [n, s] of st) {
      for (let k = 0; k < 2; k++) { const h = dt / 2; s.v += (-210 * (s.m - s.t) - 18 * s.v) * h; s.m += s.v * h; s.uv += (-230 * (s.u - s.ut) - 30 * s.uv) * h; s.u += s.uv * h } /* the lift overshoots a touch; the straightening never does, so nothing wobbles */
      if (Math.abs(s.m - s.t) < .002 && Math.abs(s.v) < .02) { s.m = s.t; s.v = 0 } else busy = true
      if (Math.abs(s.u - s.ut) < .002 && Math.abs(s.uv) < .02) { s.u = s.ut; s.uv = 0 } else busy = true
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
  const keyOf = e => { const b = e.target.closest?.('#shelf3d>button'); return b && st.has(b) ? b : null }
  shelf.addEventListener('pointerover', e => { const b = keyOf(e); if (b && b !== hover) { hover = b; aim() } })
  shelf.addEventListener('pointerleave', () => { hover = null; aim() })
  shelf.addEventListener('pointerdown', e => { const b = keyOf(e); if (b && !still()) { st.get(b).v -= 5; kick() } }) /* a press pushes the key down a touch; it springs back */
  shelf.addEventListener('focusin', e => { const b = keyOf(e); focus = b && b.matches(':focus-visible') ? b : null; aim() })
  shelf.addEventListener('focusout', () => { focus = null; aim() })
  new MutationObserver(words).observe(shelf, { childList: true, characterData: true, subtree: true }) /* "Voice off" turns to "Starting…", a Discord count arrives: the label keeps up */
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] })
  document.body.classList.toggle('keysfloat', S.prefs?.barKeys !== 'never' /* always floating */); document.body.classList.toggle('bar3d', S.prefs?.bar3d !== false); sync() /* Settings keeps the classes in step after this */
  window.__bar3d = { get on() { return on }, keys: () => keys.slice(), springs: () => [...st].map(([b, s]) => [b.id, +s.m.toFixed(3), +s.u.toFixed(3)]), running: () => !!raf }
}
