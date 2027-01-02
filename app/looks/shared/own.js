// Workstation's own Sticky notes, Sound recorder, Camera, Photos, Music and Videos: the whole-desktop edition's stand-ins for Windows apps
// that can't show without Explorer (Sticky Notes, Sound Recorder, Camera, Photos, Media Player / Groove, Movies & TV). Each opens in a
// window of its own (appwin.js: the entries below) from the launcher (the shell core answers "handled: stickies" and so on for Windows'
// own, src/shell/OwnApps.cs), and Photos, Music and Videos also from a double-click in Files (openOwn below).
// This file is what the six share: the engine's side (app/ownapps.mjs, asked as {t:'own.<what>'}), your folders, the app entries.
import { engine, on, el, ico } from './link.js'
import { feel } from './motion.js'

// ---- the engine: own(what, {...}) -> { ok, data | error }; news(f) hears {t:'own', ev} (another window changed the notes)
let seq = 0; const me = Math.random().toString(36).slice(2, 8), waiting = new Map(), ears = new Set()
on('own', m => { if (m.id) { const f = waiting.get(m.id); if (f) { waiting.delete(m.id); f(m) } } else if (m.ev) for (const f of ears) f(m) })
export const own = (what, o = {}, ms = 20000) => new Promise(ok => { const id = 'own' + me + ++seq; waiting.set(id, ok); engine({ t: 'own.' + what, id, ...o }); setTimeout(() => { if (waiting.delete(id)) ok({ ok: false, error: 'Workstation did not answer in time.' }) }, ms) })
export const news = f => { ears.add(f); return () => ears.delete(f) }

// ---- your folders (Documents, Pictures, Music, Videos), where Windows really keeps them (moved to OneDrive or another drive, say): the
// shell core knows (files.places); the usual place under your user folder only if it doesn't answer
let places = null
export async function folderOf(ask, mine) {
  if (!places) { const r = ask ? await ask('files.places') : { ok: false }; places = r.ok ? Object.fromEntries((r.data?.mine ?? []).map(m => [String(m.mine ?? m.name).toLowerCase(), m.path])) : {}; places.home = r.data?.home ?? '' }
  return places[mine] ?? null
}
export const join = (a, b) => a.replace(/[\\/]+$/, '') + '\\' + b
export const dirOf = p => String(p ?? '').replace(/[\\/][^\\/]*$/, '')
export const nameOf = p => String(p ?? '').split(/[\\/]/).pop()
export const stem = n => String(n ?? '').replace(/\.[^.]+$/, '')

// ---- small things every one of them draws
export const sheet = () => { const href = new URL('./own.css', import.meta.url).href; if (!document.querySelector(`link[href="${href}"]`)) document.head.append(el('link', { rel: 'stylesheet', href })) }
/// a round glass button with an icon (16-unit paths) and its name for screen readers and the tooltip. A mouse press never takes the
/// keyboard to it (Tab still does): Space keeps playing, recording or taking photos, and a note keeps its selection for Bold
export const btn = (label, paths, onclick, cls = '') => el('button', { type: 'button', class: 'o3b ' + cls, title: label, 'aria-label': label, onclick, onmousedown: e => e.preventDefault() }, ico(...[].concat(paths)))
export const tbtn = (text, onclick, cls = '') => el('button', { type: 'button', class: 'o3t ' + cls, onclick, onmousedown: e => e.preventDefault() }, text)
export const mmss = s => { if (!isFinite(s) || s < 0) return '--:--'; s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}` }
export const stamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}.${String(d.getSeconds()).padStart(2, '0')}`
export const day = t => { const d = new Date(t), n = new Date(); if (d.toDateString() === n.toDateString()) return 'Today, ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); const y = new Date(+n - 864e5); if (d.toDateString() === y.toDateString()) return 'Yesterday, ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }) }
export const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => { const u = String(r.result), i = u.indexOf(';base64,'); ok(i >= 0 ? u.slice(i + 8) : u.slice(u.indexOf(',') + 1)) } /* the type may hold a comma (video/mp4;codecs=avc1,mp4a.40.2) */; r.onerror = () => no(r.error); r.readAsDataURL(blob) })
export const calm = () => document.body.classList.contains('still') || matchMedia('(prefers-reduced-motion: reduce)').matches

// ---- weight: the small motions these apps share with Windows settings, the Calculator and the Clock, built on motion.js's springs.
// A switch's knob has mass (it stretches as it travels, squashes as it brakes, overshoots a little and settles); a page that is drawn
// again carries a movement on instead of cutting it off (carry); a number that changes pops; a mistake shakes and dies away; play and
// pause turn into each other. Every one of these is the browser's own animation, so it ends by itself: nothing runs once it has landed.
// Less motion: none of them play, things simply stand where they end.
/* the springs as CSS easings, for the stylesheets' own press-and-release (a button sinks quickly and comes back up with a small pop):
   --w-key / --w-key-t (quick, one small overshoot), --w-pane (heavier, a soft landing), --w-glide (firm, no wobble) */
{ const R = document.documentElement.style; for (const n of ['key', 'pane', 'glide', 'drop']) { const f = feel(n); R.setProperty('--w-' + n, f.easing); R.setProperty('--w-' + n + '-t', f.duration + 'ms') } }
const knobs = new Map()
/* a knob's way from a to b (px): a mass on a spring stepped 240 times a second, a frame kept every 1/60 s, stretched along the way it
   moves by its speed and squashed as it brakes, so it looks heavy without anything being drawn by hand */
function knobWay(a, b) {
  const key = a + '>' + b; let f = knobs.get(key); if (f) return f
  const K = 400, C = 23, dt = 1 / 240, out = []; let x = 0, v = 0, t = 0
  for (let i = 0; t < 1.6; i++) {
    const acc = K * (1 - x) - C * v
    if (i % 4 === 0) {
      const brake = v * acc < 0 ? Math.abs(acc) : 0, sx = Math.max(.84, Math.min(1.34, 1 + Math.abs(v) * .028 - brake * .0016)), sy = 1 - (sx - 1) * .55
      out.push([t, a + (b - a) * x, sx, sy]); if (t > .05 && Math.abs(1 - x) < .003 && Math.abs(v) < .03) break
    }
    v += acc * dt; x += v * dt; t += dt
  }
  const T = out.at(-1)[0]
  f = { duration: Math.round(T * 1000), frames: out.map(([s, x, sx, sy], i) => i === out.length - 1 ? { offset: 1, transform: `translateX(${b}px) scale(1,1)` } : { offset: s / T, transform: `translateX(${x.toFixed(2)}px) scale(${sx.toFixed(3)},${sy.toFixed(3)})` }) }
  knobs.set(key, f); return f
}
const nowX = (t, ps) => { const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(t, ps ?? null).transform); return m ? +m[1].split(',')[4] : null }
const mine = (t, id, ps) => t.getAnimations({ subtree: !!ps }).find(a => a.id === id && a.effect.target === t && (a.effect.pseudoElement ?? null) === (ps ?? null))
/** A switch's knob travels to on or off with weight. host: the switch (an <input> or a role=switch button); its knob is its ::after,
 *  or part (an element inside it). The knob's resting places come from the stylesheet (translateX(0) off, the far end on); a knob
 *  already on its way starts from where it is. from: where to start (px), when the switch was drawn again in between. */
export function knob(host, on, { part = null, from = null } = {}) {
  if (calm() || !host?.isConnected) return null
  const t = part ?? host, ps = part ? null : '::after', cs = getComputedStyle(t, ps), dist = host.clientWidth - parseFloat(cs.width) - 2 * parseFloat(cs.left)
  if (!(dist > 0)) return null
  let a = from ?? (on ? 0 : dist); const old = mine(t, 'w:knob', ps); if (old) { a = nowX(t, ps) ?? a; old.cancel() }
  const f = knobWay(Math.round(a * 2) / 2, on ? dist : 0)
  return t.animate(f.frames, { duration: f.duration, easing: 'linear', id: 'w:knob', ...(ps ? { pseudoElement: ps } : {}) })
}
const stateOf = n => n.matches('input') ? String(n.checked) : n.getAttribute('aria-checked') ?? n.getAttribute('aria-pressed') ?? ''
const keyOf = n => n.dataset.k ?? n.getAttribute('aria-label')
const findKey = (root, k) => root.querySelector(`[data-k="${CSS.escape(k)}"]`) ?? [...root.querySelectorAll('[aria-label]')].find(n => n.dataset.k == null && n.getAttribute('aria-label') === k)
/** Draws root again (redraw) without cutting off what is moving in it: each of our animations (id 'w:...') still on its way, on an
 *  element known by its data-k (or its name), goes on from the same moment on the element that replaces it. A switch the shell
 *  refused (drawn back the other way) has its knob go back from where it had got to. */
export function carry(root, redraw) {
  const live = []
  if (!calm()) for (const a of root.getAnimations({ subtree: true })) {
    if (!String(a.id).startsWith('w:') || a.playState !== 'running') continue
    const t = a.effect?.target; if (!t || t === root || !root.contains(t)) continue
    /* known by the nearest data-k (or name) inside root, else by where it stands in root (a row: the same row once drawn again) */
    let host = t.closest('[data-k],[aria-label]'); if (host && (host === root || !root.contains(host))) host = null
    const top = host ?? root, path = []; for (let n = t; n !== top; n = n.parentElement) path.unshift([...n.parentElement.children].indexOf(n))
    live.push({ a, t, key: host ? keyOf(host) : null, path, state: host ? stateOf(host) : '', x: a.id === 'w:knob' ? nowX(t, a.effect.pseudoElement) : null, kf: a.effect.getKeyframes(), timing: a.effect.getTiming(), ps: a.effect.pseudoElement ?? null, at: a.currentTime })
  }
  redraw()
  for (const l of live) {
    const host = l.key == null ? root : findKey(root, l.key); if (!host) continue
    let t = host; for (const i of l.path) t = t?.children[i]; if (!t || t === l.t) continue
    if (l.a.id === 'w:knob' && l.key != null && stateOf(host) !== l.state) { knob(host, stateOf(host) === 'true', { part: l.ps ? null : t, from: l.x }); continue }
    const n = t.animate(l.kf, { ...l.timing, id: l.a.id, ...(l.ps ? { pseudoElement: l.ps } : {}) }); n.currentTime = l.at
  }
}
/** rows arriving: each rises a few px and fades in, a little after the one above (only those on screen; up to 12 rows of 40 px) */
export function rise(nodes, { stagger = 16, by = 10, name = 'pane' } = {}) {
  if (calm()) return; const d = feel(name); let top = null
  for (const n of nodes) { const r = n.getBoundingClientRect(); if (!r.height || r.bottom < 0 || r.top > innerHeight) continue; top ??= r.top; n.animate([{ opacity: 0, transform: `translateY(${by}px)` }, { opacity: 1, transform: 'none' }], { ...d, delay: Math.round(Math.min(12, (r.top - top) / 40) * stagger), fill: 'backwards', id: 'w:rise' }) }
}
/** a slider with weight (any input type=range inside root): the thumb grows while held, a bubble above it says the value (its
 *  aria-valuetext, or the value and data-unit), and the filled part follows the thumb on a spring, a moment behind (--vf, 0-100%) */
export function sliders(root) {
  let bub = null, hold = null; const fills = new Map()
  const frac = i => { const lo = +i.min || 0, hi = i.max === '' ? 100 : +i.max; return hi > lo ? (+i.value - lo) / (hi - lo) : 0 }
  const place = i => { if (!bub || hold !== i) return; const r = i.getBoundingClientRect(), tw = 18; bub.textContent = i.getAttribute('aria-valuetext') || (+i.value).toLocaleString() + (i.dataset.unit ?? ''); bub.style.left = (r.left + tw / 2 + (r.width - tw) * frac(i)).toFixed(1) + 'px'; bub.style.top = (r.top - 8).toFixed(1) + 'px' }
  const follow = i => { let s = fills.get(i); const to = frac(i) * 100; if (calm()) { i.style.setProperty('--vf', to + '%'); return } if (!s) { s = { x: to, v: 0, raf: 0 }; fills.set(i, s) } s.to = to
    if (!s.raf) { let last = 0; const f = now => { const dt = last ? Math.min(.034, (now - last) / 1000) : 1 / 60; last = now; for (let h = 0; h < 2; h++) { s.v += (380 * (s.to - s.x) - 30 * s.v) * dt / 2; s.x += s.v * dt / 2 } const done = Math.abs(s.to - s.x) < .05 && Math.abs(s.v) < .5; if (done) s.x = s.to; i.style.setProperty('--vf', s.x.toFixed(2) + '%'); s.raf = done ? 0 : requestAnimationFrame(f) }; s.raf = requestAnimationFrame(f) } }
  root.addEventListener('pointerdown', e => { const i = e.target.closest?.('input[type=range]'); if (!i || i.disabled) return; hold = i; i.classList.add('held'); bub ??= document.body.appendChild(el('output', { class: 'w-bubble', 'aria-hidden': 'true' })); bub.classList.add('on'); place(i); if (!calm()) pop(bub, .7) })
  root.addEventListener('input', e => { const i = e.target; if (i.matches?.('input[type=range]')) { follow(i); place(i) } })
  addEventListener('pointerup', () => { if (!hold) return; hold.classList.remove('held'); hold = null; bub?.classList.remove('on') })
}
/** a number or a word that just changed: a small pop from a little bigger (or s below 1: from a little smaller), settling on a spring */
export function pop(n, s = 1.14, name = 'key') { if (calm() || !n?.animate) return null; return n.animate([{ transform: `scale(${s})` }, { transform: 'none' }], { ...feel(name), id: 'w:pop' }) }
/** a mistake: a shake side to side that dies away (a damped spring, about half a second) */
export function shake(n, px = 9) {
  if (calm() || !n?.animate) return null
  const T = .52, frames = []; for (let i = 0; i <= 32; i++) { const t = i / 32 * T; frames.push({ transform: `translateX(${i === 32 ? 0 : (px * Math.exp(-t * 7) * Math.sin(t * 2 * Math.PI * 6.5)).toFixed(2)}px)` }) }
  return n.animate(frames, { duration: T * 1000, id: 'w:shake' })
}
/** a soft light under the finger: a press on any of sel inside root marks where (--lx, --ly), for the stylesheet's glow */
export function lightUnder(root, sel) { root.addEventListener('pointerdown', e => { const b = e.target.closest?.(sel); if (!b || !root.contains(b)) return; const r = b.getBoundingClientRect(); b.style.setProperty('--lx', (e.clientX - r.left).toFixed(0) + 'px'); b.style.setProperty('--ly', (e.clientY - r.top).toFixed(0) + 'px') }, { passive: true }) }
/* play and pause as two shapes each, made of the same points, so one turns into the other: the triangle splits into the two bars */
const PP = { play: ['M5 2.8L9 5.3L9 10.7L5 13.2Z', 'M9 5.3L13.2 8L13.2 8L9 10.7Z'], pause: ['M4.3 3L7 3L7 13L4.3 13Z', 'M9 3L11.7 3L11.7 13L9 13Z'] }
/** a play/pause button's picture: playing shows pause. The first time it is simply drawn; after that the shapes flow into each other */
export function playPause(b, playing) {
  const to = PP[playing ? 'pause' : 'play']; let s = b.querySelector('svg.w-pp')
  if (!s) { s = ico(...to); s.classList.add('w-pp'); s.dataset.on = String(playing); b.replaceChildren(s); return }
  if (s.dataset.on === String(playing)) return
  s.dataset.on = String(playing); const g = feel('glide')
  ;[...s.children].forEach((p, i) => { const was = getComputedStyle(p).d, d = to[i]; p.setAttribute('d', d); if (!calm() && was && was !== 'none') p.animate([{ d: was }, { d: `path("${d}")` }], { ...g, id: 'w:pp' }) })
  if (!calm()) s.animate([{ transform: `scale(.8) rotate(${playing ? -12 : 12}deg)` }, { transform: 'none' }], { ...feel('key'), id: 'w:pp' })
}
/// icons used across the apps (16 units)
export const I = {
  play: 'M5 3.2v9.6c0 .5.5.8.9.5l7.4-4.8c.4-.3.4-.8 0-1L5.9 2.7c-.4-.3-.9 0-.9.5z', pause: ['M5 3h1.8v10H5z', 'M9.2 3H11v10H9.2z'], stop: 'M4 4h8v8H4z',
  next: ['M3.5 3.5v9l6-4.5z', 'M11 3.5h1.5v9H11z'], prev: ['M12.5 3.5v9l-6-4.5z', 'M3.5 3.5H5v9H3.5z'], back10: ['M3 8a5 5 0 1 0 1.5-3.6', 'M3 2.5v2.5h2.5'], fwd10: ['M13 8a5 5 0 1 1-1.5-3.6', 'M13 2.5v2.5h-2.5'],
  folder: 'M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.5 1.5h4.5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z', trash: ['M3 4.5h10', 'M6.5 4.5V3h3v1.5', 'M4.5 4.5l.6 8.5h5.8l.6-8.5'], pen: ['M10.5 2.5l3 3-7.5 7.5H3v-3z'],
  plus: ['M8 3v10', 'M3 8h10'], search: ['M7 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z', 'M10.3 10.3L13.5 13.5'], x: ['M4 4l8 8', 'M12 4l-8 8'], left: 'M10 3L5 8l5 5', right: 'M6 3l5 5-5 5',
  shuffle: ['M2 4.5h2.5c2.5 0 3.5 7 6 7H14', 'M2 11.5h2.5c1.2 0 2-1.6 2.7-3.3', 'M9 6.2c.6-1 1.4-1.7 2.5-1.7H14', 'M12 2.5l2 2-2 2', 'M12 9.5l2 2-2 2'], repeat: ['M3 7V6a2 2 0 0 1 2-2h7.5', 'M10.5 2l2 2-2 2', 'M13 9v1a2 2 0 0 1-2 2H3.5', 'M5.5 14l-2-2 2-2'],
  vol: ['M2.5 6h2.5l3-2.5v9L5 10H2.5z', 'M10.5 5.5a3.5 3.5 0 0 1 0 5', 'M12 3.5a6 6 0 0 1 0 9'], mute: ['M2.5 6h2.5l3-2.5v9L5 10H2.5z', 'M10.5 6l3.5 4', 'M14 6l-3.5 4'],
  rotate: ['M13 8a5 5 0 1 1-1.5-3.6', 'M13 2.5v2.5h-2.5'], zoomin: ['M7 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z', 'M10.3 10.3L13.5 13.5', 'M5 7h4', 'M7 5v4'], zoomout: ['M7 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z', 'M10.3 10.3L13.5 13.5', 'M5 7h4'],
  show: ['M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.5 1.5h4.5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z', 'M8 7v4', 'M6.3 9.3L8 11l1.7-1.7'], full: ['M2.5 6V2.5H6', 'M10 2.5h3.5V6', 'M13.5 10v3.5H10', 'M6 13.5H2.5V10'],
  cc: ['M2.5 4h11v8h-11z', 'M7 6.6a1.6 1.6 0 1 0 0 2.8', 'M11 6.6a1.6 1.6 0 1 0 0 2.8'], flag: ['M4 14V2.5', 'M4 3h7.5l-1.8 2.7L11.5 8.5H4'], mic: ['M8 2a2 2 0 0 1 2 2v4a2 2 0 0 1-4 0V4a2 2 0 0 1 2-2z', 'M4.5 7.5a3.5 3.5 0 0 0 7 0', 'M8 11v2.5'],
  timer: ['M8 3.5a5 5 0 1 1 0 10 5 5 0 0 1 0-10z', 'M8 6v3l2 1', 'M6.5 1.5h3'], mirror: ['M8 2v12', 'M6 4.5L2.5 8 6 11.5z', 'M10 4.5L13.5 8 10 11.5z'], grid: ['M2.5 2.5h11v11h-11z', 'M6.2 2.5v11', 'M9.8 2.5v11', 'M2.5 6.2h11', 'M2.5 9.8h11'],
  cam: ['M2 5.5A1.5 1.5 0 0 1 3.5 4h1.8l1-1.5h3.4l1 1.5h1.8A1.5 1.5 0 0 1 14 5.5v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z', 'M8 6.2a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2z'], info: ['M8 2a6 6 0 1 1 0 12A6 6 0 0 1 8 2z', 'M8 7.2V11', 'M8 5h.01'],
  pin: ['M6 2.5h4l-.5 4 2 2H4.5l2-2z', 'M8 8.5V14'], lock: ['M4 7.5h8v6H4z', 'M5.5 7.5V5.5a2.5 2.5 0 0 1 5 0v2'], open: ['M9 2.5h4.5V7', 'M13.5 2.5L7.5 8.5', 'M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3'],
  list: ['M6 4h7.5', 'M6 8h7.5', 'M6 12h7.5', 'M2.8 4h.01', 'M2.8 8h.01', 'M2.8 12h.01'], check: ['M2.5 3h3v3h-3z', 'M2.5 10h3v3h-3z', 'M7.5 4.5h6', 'M7.5 11.5h6', 'M3.2 11.4l.8.8 1.4-1.6'], undo: ['M5 6.5H10a3 3 0 0 1 0 6H6', 'M7.5 4L5 6.5 7.5 9'],
  play2: 'M5.5 3.5v9l7-4.5z', slides: ['M2.5 3.5h11v8h-11z', 'M6.8 6v3.5l3-1.75z', 'M5 13.5h6'], up: 'M3 10l5-5 5 5',
}

// ---- the apps' pictures: the title bar, the bar's key, Alt+Tab (64 units, the same family as appwin.js's)
const tile = (inner, a = '#2a3550', b = '#121826') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect x="4" y="4" width="56" height="56" rx="15" fill="url(#t)"/><rect x="4.5" y="4.5" width="55" height="55" rx="14.5" fill="none" stroke="#fff" stroke-opacity=".12"/>${inner}</svg>`
const NOTE = tile('<path d="M16 14h32a3 3 0 0 1 3 3v20L37 51H16a3 3 0 0 1-3-3V17a3 3 0 0 1 3-3z" fill="#ffd96a"/><path d="M37 51V40a3 3 0 0 1 3-3h11z" fill="#e0a92a"/><g stroke="#7a5a10" stroke-width="2.6" stroke-linecap="round" opacity=".55"><path d="M20 24h22"/><path d="M20 31h16"/></g>')
const REC = tile('<circle cx="32" cy="32" r="17" fill="none" stroke="#ff6b6b" stroke-opacity=".35" stroke-width="3"/><circle cx="32" cy="32" r="11" fill="#ff4f5e"/><circle cx="28.5" cy="28.5" r="3.4" fill="#fff" fill-opacity=".35"/>')
const CAMERA = tile('<path d="M14 24a4 4 0 0 1 4-4h6l3-4h10l3 4h6a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4z" fill="#dfe6f3"/><circle cx="32" cy="33" r="9" fill="#1b2336"/><circle cx="32" cy="33" r="5.5" fill="#5b9bff"/><circle cx="30" cy="31" r="1.8" fill="#fff" fill-opacity=".7"/>')
const PHOTOS = tile('<rect x="12" y="15" width="40" height="34" rx="6" fill="#3f6fd8"/><path d="M12 42l11-12 9 9 6-5 14 11v-1a6 6 0 0 1-6 6H18a6 6 0 0 1-6-6z" fill="#9fd2ff"/><circle cx="41" cy="25" r="4.5" fill="#ffd23f"/>', '#22304f', '#10172a')
const MUSIC = tile('<path d="M26 18l20-4v24" fill="none" stroke="#ff8fb1" stroke-width="4" stroke-linejoin="round"/><path d="M26 18v26" stroke="#ff8fb1" stroke-width="4"/><ellipse cx="21" cy="44.5" rx="6.5" ry="5" fill="#ff8fb1"/><ellipse cx="41" cy="38.5" rx="6.5" ry="5" fill="#ff8fb1"/>', '#3a2540', '#171021')
const VIDEO = tile('<rect x="11" y="17" width="42" height="30" rx="6" fill="#1b2336" stroke="#8fd0ff" stroke-opacity=".6" stroke-width="2"/><path d="M28 25.5v13l11-6.5z" fill="#8fd0ff"/>', '#1d3343', '#0e1820')
export const ICONS = { stickies: NOTE, recorder: REC, camera: CAMERA, photos: PHOTOS, music: MUSIC, video: VIDEO }

const mod = (file, fn) => async () => (await import(file))[fn]
/// appwin.js's entries for these six
export const OWN_APPS = {
  stickies: { name: 'Sticky notes', icon: NOTE, size: [940, 640], min: [320, 360], reuse: true, hear: ['own'], load: mod('./stickies.js', 'stickiesApp') },
  recorder: { name: 'Sound recorder', icon: REC, size: [860, 620], min: [380, 460], reuse: true, hear: ['own'], load: mod('./recorder.js', 'recorderApp') },
  camera: { name: 'Camera', icon: CAMERA, size: [1040, 700], min: [420, 360], reuse: true, hear: ['own'], load: mod('./camera.js', 'cameraApp') },
  photos: { name: 'Photos', icon: PHOTOS, size: [1180, 780], min: [420, 340], reuse: true, hear: ['own'], load: mod('./media.js', 'photosApp') },
  music: { name: 'Music', icon: MUSIC, size: [1040, 700], min: [400, 420], reuse: true, hear: ['own'], load: mod('./media.js', 'musicApp') },
  video: { name: 'Videos', icon: VIDEO, size: [1180, 720], min: [420, 300], reuse: true, hear: ['own'], load: mod('./media.js', 'videoApp') },
}
/// the launcher's "handled" answers for these (the shell core's names: OwnApps.cs) -> the app here
export const HANDLED = { stickies: 'stickies', recorder: 'recorder', camera: 'camera', photos: 'photos', music: 'music', video: 'video' }

// ---- a double-click in Files: pictures, songs and videos open in ours, unless Windows' choice for that kind of file is a real app of
// your own that works without Explorer (VLC, IrfanView...): then that one opens, as before. Windows' own choices are never changed.
export const MEDIA = { photos: /\.(png|jpe?g|jfif|gif|webp|bmp|avif|ico)$/i, music: /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|weba)$/i, video: /\.(mp4|m4v|webm|mov|mkv|ogv)$/i }
/// apps Windows may name as the default that need Explorer to show (so ours stands in)
export const NEEDS_EXPLORER = /^(microsoft |windows )?(photos|photos legacy|media player|groove music|films & tv|movies & tv|camera|sound recorder|video editor|clipchamp)$/i
const chosen = new Map()
export async function openOwn(path, ask, openApp) {
  const ext = (/\.[^.\\/]+$/.exec(path ?? '')?.[0] ?? '').toLowerCase(), app = Object.keys(MEDIA).find(k => MEDIA[k].test(ext)); if (!app || typeof openApp !== 'function') return false
  if (!chosen.has(ext)) { const r = ask ? await ask('win.defaults', { types: [ext] }) : { ok: false }; const t = r.ok ? (r.data?.kinds ?? []).flatMap(k => k.types ?? []).find(x => x.type === ext) : null; chosen.set(ext, r.ok ? (t?.app ?? null) : null) }
  const by = chosen.get(ext); if (by && !NEEDS_EXPLORER.test(by.trim())) return false
  return openApp(app, { path })
}
