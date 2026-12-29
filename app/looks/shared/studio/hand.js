// Tiffany's hand: a small glowing copy of her ring of cubes (the home screen's Ring, at cursor size) that goes where she works, so you see her do
// each step. Before a change lands it glides on a gentle curve to the exact spot (the clip, the layer, the button), presses with a ripple, says
// what it is doing in a short bubble beside it, lingers while the change animates in, then moves on. While she thinks it breathes beside the last
// spot a few times and goes still; after a while it rests small in the corner.
// It never takes the real cursor or a click: nothing in it takes pointer events, and it steps aside when your own mouse works in the same spot.
// Idle costs nothing: there is no requestAnimationFrame here at all. Moves are Web Animations of transform only, will-change is set only while
// moving, and every animation is finite, so once she rests nothing runs. Less motion makes it jump; Settings, Comfort, Tiffany's hand switches it off.
//
// The API (one hand for the whole page):  import { hand } from './hand.js'   (from looks/studio: '../shared/studio/hand.js')
//   hand.to(target, say?, o?) -> Promise<bool>   glide to target: an Element, a rect {left, top, width, height} or {x, y, w, h}, or a point {x, y}.
//                                                say: the caption. o.spot: [fx, fy], the point inside the rect (default the middle, [.5, .5]);
//                                                o.home: the element it rests in (its bottom-right corner). Resolves on arrival (false if off or no target).
//   hand.press() -> Promise                      the ripple of a press, where it is
//   hand.point(target, say?, o?) -> Promise      to() then press(): one step
//   hand.say(text)                               a new caption ('' hides it)
//   hand.idle(say?)                              she is thinking: a soft breath beside the last spot, a few times, then still
//   hand.dock(home?)                             rests small in the bottom-right corner of home (or the window)
//   hand.hide()                                  gone, e.g. when the studio closes
//   hand.on                                      false while switched off (then every call does nothing and resolves at once)
// After each step it idles by itself after 1.5 s and docks after 8 s, so a studio only needs point() (or to() and press()) and hide() on close.
const N = 14, REST = 1500, DOCK = 8000, ASIDE = 64
const css = () => { if (document.querySelector('link[data-tiffhand]')) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./hand.css', import.meta.url).href; l.dataset.tiffhand = '1'; document.head.append(l) }
const calm = () => document.body.classList.contains('still') || matchMedia('(prefers-reduced-motion: reduce)').matches /* Less motion */
const off = () => document.body.classList.contains('nohand') /* Settings, Comfort, Tiffany's hand */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const div = (c, ...k) => { const n = document.createElement('div'); n.className = c; n.append(...k); return n }
let root = null, ring, spin, ripple, bub, cur = { x: 0, y: 0 }, home = null, shown = false, anim = null, breath = null, rest = [], me = { x: -1e4, y: -1e4, at: 0 }, aside = false

function build() {
  if (root) return; css()
  const cubes = Array.from({ length: N }, (_, k) => { const a = k / N * Math.PI * 2, d = (1 + Math.sin(a)) / 2, i = document.createElement('i'); i.style.cssText = `--a:${(a * 180 / Math.PI).toFixed(1)}deg;--o:${(.34 + .66 * d).toFixed(2)};--s:${(3.2 + 1.9 * d).toFixed(2)}px`; return i }) /* front cubes (the lower half) bigger and brighter, as the ring leans back */
  spin = div('thspin', ...cubes); ring = div('thring', div('thtilt', div('thcore'), spin)); ripple = div('thpress'); bub = div('thsay')
  root = div('tiffhand', ripple, ring, bub); root.setAttribute('aria-hidden', 'true'); root.hidden = true; document.body.append(root)
}
/* your own mouse: where it is and when it last did something, so the hand keeps out of your way (listened to only while the hand shows) */
const mine = e => { me = { x: e.clientX, y: e.clientY, at: Date.now() }; if (!anim) { const near = Math.hypot(me.x - cur.x, me.y - cur.y) < ASIDE * .7; if (near !== aside) { aside = near; root.classList.toggle('aside', near) } } }
const listen = on => { for (const k of ['pointermove', 'pointerdown', 'wheel']) (on ? addEventListener : removeEventListener)(k, mine, { capture: true, passive: true }) }
const place = (x, y) => { cur = { x, y }; root.style.transform = `translate(${x}px,${y}px)` }
const dockAt = () => { const r = home?.isConnected && home.getClientRects().length ? home.getBoundingClientRect() : { right: innerWidth, bottom: innerHeight }; return { x: r.right - 30, y: r.bottom - 30 } }
function show() {
  if (shown) return; build(); const d = dockAt(); place(d.x, d.y); root.hidden = false; root.classList.remove('docked', 'aside'); aside = false; shown = true; listen(true)
  if (!calm()) root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' })
}
/* where on screen a target is: the chosen point of its box, kept inside whatever scrolls round it and inside the window */
function pointOf(t, spot = [.5, .5]) {
  let r = null; if (t instanceof Element) { if (!t.isConnected || !t.getClientRects().length) return null; r = t.getBoundingClientRect() } else if (t && 'left' in t) r = t; else if (t && 'w' in t) r = { left: t.x, top: t.y, width: t.w, height: t.h }; else if (t && 'x' in t) r = { left: t.x, top: t.y, width: 0, height: 0 }
  if (!r) return null; let x = r.left + (r.width ?? 0) * spot[0], y = r.top + (r.height ?? 0) * spot[1]
  if (t instanceof Element) for (let a = t.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (/auto|scroll|hidden/.test(s.overflowX + s.overflowY)) { const b = a.getBoundingClientRect(); if (b.width > 20 && b.height > 20) { x = clamp(x, b.left + 10, b.right - 10); y = clamp(y, b.top + 10, b.bottom - 10) } } }
  return { x: clamp(x, 14, innerWidth - 14), y: clamp(y, 14, innerHeight - 14) }
}
/* a smooth curved path: a quadratic curve that bows upwards, eased in and out, as transform keyframes (composited; no frame loop) */
function glide(x1, y1) {
  let x0 = cur.x, y0 = cur.y
  if (anim) { const m = new DOMMatrixReadOnly(getComputedStyle(root).transform); x0 = m.m41; y0 = m.m42; anim.cancel(); anim = null }
  const d = Math.hypot(x1 - x0, y1 - y0); place(x1, y1)
  if (calm() || d < 2) { root.style.willChange = ''; return Promise.resolve() } /* Less motion: it jumps */
  let nx = -(y1 - y0) / d, ny = (x1 - x0) / d; if (ny > 0) { nx = -nx; ny = -ny } const bow = Math.min(90, d * .22), cx = (x0 + x1) / 2 + nx * bow, cy = (y0 + y1) / 2 + ny * bow, D = Math.round(Math.min(560, 240 + d * .3))
  const frames = Array.from({ length: 17 }, (_, i) => { const u = i / 16, e = u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2, a = (1 - e) * (1 - e), b = 2 * (1 - e) * e, c = e * e; return { transform: `translate(${(a * x0 + b * cx + c * x1).toFixed(1)}px,${(a * y0 + b * cy + c * y1).toFixed(1)}px)` } })
  root.style.willChange = 'transform'; root.classList.remove('aside'); aside = false
  const me1 = anim = root.animate(frames, { duration: D, easing: 'linear' }); spin.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${x1 < x0 ? -154.29 : 154.29}deg)` } /* six cube spacings, so it ends as it began */], { duration: D, easing: 'cubic-bezier(.3,0,.2,1)' })
  return me1.finished.catch(() => {}).then(() => { if (anim === me1) { anim = null; root.style.willChange = '' } })
}
function caption(text, x = cur.x) {
  if (!root) return; text = String(text ?? '').replace(/\s+/g, ' ').trim(); if (text.length > 64) text = text.slice(0, 63) + '…'
  if (!text) { bub.classList.remove('on'); return } bub.textContent = text; bub.classList.add('on'); bub.classList.toggle('left', x + 30 + bub.offsetWidth > innerWidth - 10)
}
const stopRest = () => { for (const t of rest) clearTimeout(t); rest = []; breath?.cancel(); breath = null } /* a new step: no more waiting, and no breath under it */
const resting = () => { stopRest(); rest = [setTimeout(() => idle(), REST), setTimeout(() => dock(), DOCK)] }

function to(t, say, o = {}) {
  if (off()) { hide(); return Promise.resolve(false) }
  build(); if (o.home) home = o.home; const p = pointOf(t, o.spot); if (!p) return Promise.resolve(false)
  stopRest(); let { x, y } = p, yielded = false
  if (Date.now() - me.at < 2500 && Math.hypot(me.x - x, me.y - y) < ASIDE) { const dx = x - me.x, dy = y - me.y, L = Math.hypot(dx, dy); yielded = true; x = clamp(me.x + (L > 4 ? dx / L : -.7) * ASIDE, 14, innerWidth - 14); y = clamp(me.y + (L > 4 ? dy / L : -.7) * ASIDE, 14, innerHeight - 14) } /* you are working right there: it points from beside your mouse, never under it */
  show(); root.classList.remove('docked'); caption(say, x)
  return glide(x, y).then(() => { root.classList.toggle('aside', yielded); aside = yielded; resting(); return true })
}
function press() {
  if (!shown || off()) return Promise.resolve(); stopRest(); resting()
  if (calm()) { root.classList.add('down'); return new Promise(r => setTimeout(() => { root.classList.remove('down'); r() }, 240)) }
  const a = ripple.animate([{ transform: 'scale(.35)', opacity: .95 }, { transform: 'scale(2.2)', opacity: 0 }], { duration: 480, easing: 'cubic-bezier(.2,.7,.3,1)' }), b = ring.animate([{ transform: 'scale(1)' }, { transform: 'scale(.76)', offset: .35 }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' })
  return Promise.all([a.finished, b.finished]).catch(() => {}).then(() => {})
}
function idle(say) { if (!shown) return; caption(say ?? ''); if (!calm() && !anim) breath = ring.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: .6, transform: 'scale(.9)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 2400, iterations: 2, easing: 'ease-in-out' }) }
function dock(h) { if (h) home = h; if (!shown) return; stopRest(); caption(''); root.classList.add('docked'); const d = dockAt(); return glide(d.x, d.y) }
function hide() { stopRest(); if (!root) return; anim?.cancel(); anim = null; for (const a of root.getAnimations({ subtree: true })) a.cancel(); root.style.willChange = ''; root.hidden = true; caption(''); shown = false; listen(false) }

export const hand = { to, press, point: (t, say, o) => to(t, say, o).then(ok => ok ? press().then(() => true) : false), say: t => caption(t), idle, dock, hide, get on() { return !off() }, get at() { return shown ? { ...cur } : null } }
