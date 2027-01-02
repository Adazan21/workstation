// Motion with weight, shared by the whole-desktop edition's parts (the 3D bar, the launcher, quick settings, notifications). Everything here is
// a real damped spring (a mass on a spring, with friction), so things overshoot a little and settle the way objects do, and a movement that
// is interrupted carries its speed on instead of starting again. Two ways to use one:
//   ease(k, c, v0): a spring baked into a CSS easing (linear() with enough points to be smooth) and how long it takes to settle; for the
//     browser's own animations (element.animate, transitions), which run on the graphics card and stop by themselves when they land.
//   new Spring(...): a spring stepped by hand each frame, for things that follow the hand or a moving target (the launcher's selection, a
//     slider's thumb). loop(fn) runs fn once a frame while it says it is still moving, and not at all once everything has settled.
// Less motion (Settings > Look, or Windows' own "show animations" off): calm() is true; callers then just put things in place, or fade.
// body.still means Less motion OR the desktop covered by a window (app.js coverNow); in the whole-desktop edition the bar stays in view
// over windows, so covered alone is not calm there (body.awake3d, bar3d.js). Less motion itself (body.lessmotion, the setting) always wins.
// Nothing here runs while nothing moves.

export const calm = () => { const B = document.body.classList; return B.contains('lessmotion') || !!window.__ws?.prefs?.calm || (B.contains('still') && !B.contains('awake3d')) || matchMedia('(prefers-reduced-motion:reduce)').matches }

const eased = new Map()
// k: stiffness, c: damping (for a mass of 1), v0: speed at the start, in "whole distances a second" (a flick carried on). Returns
// { easing, duration } for element.animate. Overshoot comes from c: 2*sqrt(k) is the critical damping (no overshoot); less overshoots
export function ease(k = 260, c = 22, v0 = 0) {
  const key = k + ',' + c + ',' + v0; if (eased.has(key)) return eased.get(key)
  let x = 0, v = v0, t = 0; const dt = 1 / 240, pts = [0]
  while (t < 3) { /* step the spring from 0 to 1, keeping a point every 1/60 s, until it rests */
    for (let i = 0; i < 4; i++) { v += (k * (1 - x) - c * v) * dt; x += v * dt; t += dt }
    pts.push(x); if (Math.abs(1 - x) < .001 && Math.abs(v) < .01) break
  }
  pts[pts.length - 1] = 1
  const r = { easing: `linear(${pts.map(p => +p.toFixed(4)).join(', ')})`, duration: Math.round(t * 1000) }
  eased.set(key, r); return r
}
// a few named feels, so the parts agree with each other
export const FEEL = {
  key: [420, 24], /* a key or a small thing: quick, one small overshoot */
  pane: [300, 25], /* a panel: heavier, a soft landing with a hint of overshoot */
  glide: [520, 40], /* a highlight moving between rows: firm, no wobble */
  drop: [360, 17], /* something dropped with momentum: lands, bounces once, settles */
}
export const feel = (name, v0 = 0) => ease(...FEEL[name], v0)

// a spring stepped by hand: x moves toward to; v is its speed. Several numbers at once (x, y, width...) as arrays
export class Spring {
  constructor(x, k = 520, c = 40) { this.x = [].concat(x); this.v = this.x.map(() => 0); this.to = this.x.slice(); this.k = k; this.c = c }
  set(to, jump = false) { this.to = [].concat(to); if (jump) { this.x = this.to.slice(); this.v = this.x.map(() => 0) } }
  step(dt) { /* two half steps per frame keep a stiff spring steady at 60 frames a second */
    let busy = false
    for (let i = 0; i < this.x.length; i++) {
      for (let h = 0; h < 2; h++) { this.v[i] += (this.k * (this.to[i] - this.x[i]) - this.c * this.v[i]) * dt / 2; this.x[i] += this.v[i] * dt / 2 }
      if (Math.abs(this.to[i] - this.x[i]) < .05 && Math.abs(this.v[i]) < .5) { this.x[i] = this.to[i]; this.v[i] = 0 } else busy = true
    }
    return busy
  }
}
// runs fn(dt) once a frame until it returns false; asking again while it runs changes nothing
export function loop(fn) {
  let raf = 0, last = 0
  const tick = now => { const dt = last ? Math.min(.034, (now - last) / 1000) : 1 / 60; last = now; if (fn(dt)) raf = requestAnimationFrame(tick); else { raf = 0; last = 0 } }
  return { go() { if (!raf) raf = requestAnimationFrame(tick) }, stop() { cancelAnimationFrame(raf); raf = 0; last = 0 }, get on() { return !!raf } }
}

// FLIP: where each node stood (before a change), then after the change each one glides from there to its new place on a spring; new ones
// rise in from top to bottom, each a little after the one above (stagger: ms per row of about 40 px, up to 12 rows). Only nodes on screen
// are moved, so a long list costs nothing
export const places = nodes => { const m = new Map(); for (const n of nodes) { const r = n.getBoundingClientRect(); if (r.height) m.set(n, r) } return m }
export function flip(was, nodes, { stagger = 14, rise = 10, limit = innerHeight, key = null } = {}) { /* key: was is by key (placesBy), for nodes drawn new */
  if (calm()) return
  const e = feel('glide'), d = feel('pane'); let top = null
  for (const n of nodes) {
    const r = n.getBoundingClientRect(); if (!r.height || r.bottom < 0 || r.top > limit) continue
    const o = was.get(key ? key(n) : n)
    if (!o) { top ??= r.top; n.animate([{ opacity: 0, transform: `translateY(${rise}px) scale(.985)` }, { opacity: 1, transform: 'none' }], { duration: d.duration, easing: d.easing, delay: Math.round(Math.min(12, (r.top - top) / 40) * stagger), fill: 'backwards' }); continue }
    const dx = o.left - r.left, dy = o.top - r.top; if (Math.abs(dx) < .5 && Math.abs(dy) < .5) continue
    n.animate([{ transform: `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px)` }, { transform: 'none' }], { duration: e.duration, easing: e.easing })
  }
}

// ---- more for the tray corner (quick settings, the calendar, the volume pop-up, notifications): refinement pass 2

// a few more feels: a press let go (pops back past its place), a dot or a badge that lights (one lively bounce), a number counting
FEEL.snap = [600, 20]; FEEL.pop = [520, 15]; FEEL.count = [300, 30]; FEEL.land = [380, 26] /* land: something heavy arriving from afar, a small overshoot */
// at the start of the next frame, after the bar's own window has measured what it draws (barwin.js measures in a frame callback it asks
// for as soon as the page changes, and that one was asked for first). A movement started here begins small or away from its place, but
// the window's shape was already taken from where it will end, so no part of it is ever cut off. Nothing shows in between: the frame is
// drawn after both
export const next = fn => queueMicrotask(() => requestAnimationFrame(fn))
// element.animate with a named feel; nothing (null) with Less motion
export function go(n, frames, name = 'pane', { v0 = 0, ...o } = {}) {
  if (!n?.animate || calm()) return null
  const e = feel(name, Math.max(-12, Math.min(12, v0))); return n.animate(frames, { duration: e.duration, easing: e.easing, ...o })
}
// how far along a property's value is right now (scale, translate...), so a new movement starts from there instead of jumping
export const now = (n, prop) => { const v = getComputedStyle(n)[prop]; return !v || v === 'none' ? null : v }

// a press with weight: what is under the hand sinks a little (quickly, as a key gives) and, let go, springs back past its place and settles.
// One listener for a whole panel (sel: what can be pressed); the keyboard's Space and Enter press too. Uses the scale property, so it adds
// to any transform the thing already has
export function press(root, sel, deep = .955) {
  let held = null
  const sink = n => { const s = now(n, 'scale') ?? '1'; for (const a of n.getAnimations()) if (a.id === 'press') a.cancel(); n.animate([{ scale: s }, { scale: String(deep) }], { duration: 90, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'forwards', id: 'press' }); held = n }
  const lift = () => { const n = held; held = null; if (!n) return; const s = now(n, 'scale') ?? String(deep); for (const a of n.getAnimations()) if (a.id === 'press') a.cancel(); if (n.isConnected) go(n, [{ scale: s }, { scale: '1' }], 'snap', { v0: 3, id: 'press' }) }
  const ok = e => { const n = e.target.closest?.(sel); return n && root.contains(n) && !n.matches(':disabled,[aria-disabled=true],.dis') && !calm() ? n : null }
  root.addEventListener('pointerdown', e => { if (e.button) return; const n = ok(e); if (n) sink(n) })
  addEventListener('pointerup', lift); addEventListener('pointercancel', lift)
  root.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !held) { const n = ok(e); if (n && n === e.target.closest(sel)) sink(n) } })
  root.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') lift() })
  root.addEventListener('focusout', () => { if (held && !held.matches(':active')) lift() })
}

// a part drawn again from scratch (new nodes): keep(root) notes the movements running on each node with a key (data-k), and the function
// it returns, called after the drawing, starts them again on the new nodes with those keys, exactly where they had got to. So a press, a
// glide or a light carries on through an answer that arrives mid-movement
export function keep(root, sel = '[data-k]', key = n => n.dataset.k) {
  const m = new Map()
  for (const n of root.querySelectorAll(sel)) {
    const k = key(n); if (!k) continue
    const l = n.getAnimations({ subtree: true }).filter(a => a.effect?.target === n && a.constructor === Animation && a.playState !== 'finished' && a.playState !== 'idle' && !(a.id === 'press' && a.effect.getTiming().fill === 'forwards')) /* not a press still held down: the new node would stay sunk */
    if (l.length) m.set(k, l.map(a => ({ f: a.effect.getKeyframes(), t: a.effect.getTiming(), at: a.currentTime, id: a.id, pe: a.effect.pseudoElement })))
  }
  return () => { if (!m.size) return; for (const n of root.querySelectorAll(sel)) { const l = m.get(key(n)); if (!l) continue; m.delete(key(n)); for (const a of l) { const b = n.animate(a.f.map(({ computedOffset, ...f }) => f), { ...a.t, id: a.id, ...(a.pe ? { pseudoElement: a.pe } : {}) }); b.currentTime = a.at } } }
}
// where nodes stand, by a key of their own instead of the node itself (for parts drawn again from scratch); flip(was, nodes, { key }) then
// finds each new node's old place by its key
export const placesBy = (nodes, key) => { const m = new Map(); for (const n of nodes) { const k = key(n), r = n.getBoundingClientRect(); if (k != null && r.height && !m.has(k)) m.set(k, r) } return m }

// a panel's height following its contents on a spring (h0: its height before the change). Growing waits for next() so the bar's window
// is shaped for the full size first; the panel's insides are clipped while it moves, never scrolled
export function grow(p, h0, name = 'glide') {
  if (calm() || h0 == null) return
  next(() => {
    for (const a of p.getAnimations()) if (a.id === 'grow') a.cancel()
    const h1 = p.offsetHeight; if (Math.abs(h1 - h0) < 2 || !p.offsetParent && getComputedStyle(p).position !== 'fixed') return
    p.classList.add('growing'); const a = go(p, [{ height: h0 + 'px' }, { height: h1 + 'px' }], name, { id: 'grow' })
    if (a) a.onfinish = a.oncancel = () => { if (!p.getAnimations().some(b => b.id === 'grow' && b !== a && b.playState === 'running')) p.classList.remove('growing') }; else p.classList.remove('growing')
  })
}

// a number that counts to its new value instead of jumping (the volume, brightness): one per number; node can be a new one each time
export class Count {
  constructor(v = 0, show = x => String(Math.round(x))) { this.s = new Spring(v, ...FEEL.count); this.show = show; this.node = null; this.l = loop(dt => { const b = this.s.step(dt); if (this.node) this.node.textContent = this.show(this.s.x[0]); return b }) }
  to(v, node, jump) { if (node) this.node = node; jump = jump || calm(); this.s.set(v, jump); if (jump) { this.l.stop(); if (this.node) this.node.textContent = this.show(v) } else this.l.go() }
  get busy() { return this.l.on }
}

// swipe to throw away: the node follows the hand sideways (a little resistance the wrong way, tilting slightly like a card held at one
// corner), and let go it is thrown off with the speed it had (done() is called) if it was moving fast enough or is most of the way out;
// otherwise it springs back with that speed. A press that never moved far stays a click. With Less motion it still follows the hand
// (that is the hand, not an animation), it just leaves or snaps back without moving on by itself
export function swipe(n, { done, start = 8, held, early = false } = {}) { /* early: done(flight) is called as it is let go, with the throw still flying (a promise) */
  let x0 = 0, y0 = 0, id = null, on = false, dx = 0, track = [], w = 0
  const set = x => { dx = x; const r = x < 0 ? -Math.sqrt(-x) * 3 : x; n.style.translate = r.toFixed(1) + 'px 0'; n.style.rotate = (r / Math.max(1, w) * 3).toFixed(2) + 'deg'; n.style.opacity = String(Math.max(.15, 1 - Math.max(0, r) / w * .8)) }
  const clear = () => { n.style.translate = n.style.rotate = n.style.opacity = '' }
  n.addEventListener('pointerdown', e => { if (e.button || id != null || e.target.closest('input,textarea,select,[contenteditable]')) return; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; on = false; track = [[e.timeStamp, 0]]; w = n.offsetWidth })
  n.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return; const x = e.clientX - x0, y = e.clientY - y0
    if (!on) { if (Math.abs(x) < start || Math.abs(x) < Math.abs(y) * 1.2) { if (Math.abs(y) > start * 2) id = null; return } on = true; n.setPointerCapture(id); for (const a of n.getAnimations()) if (a.id === 'swipe' || a.id === 'press') a.cancel(); n.classList.add('swiping'); held?.(true) }
    set(x); track.push([e.timeStamp, x]); while (track.length > 2 && e.timeStamp - track[0][0] > 90) track.shift()
  })
  const up = e => {
    if (e.pointerId !== id) return; id = null; if (!on) return; on = false; n.classList.remove('swiping')
    const eat = s => { s.stopPropagation(); s.preventDefault() }; n.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => n.removeEventListener('click', eat, { capture: true }), 0) /* the click that ends a swipe is not a tap */
    const [t0, a] = track[0], [t1, b] = track.at(-1), v = t1 > t0 ? (b - a) / (t1 - t0) * 1000 : 0 /* px a second */
    if (e.type !== 'pointercancel' && (v > 500 || dx > w * .45 && v > -200)) { const t = throwOff(n, dx, Math.max(v, 0), w); if (early) done?.(t); else t.then(() => done?.()); return }
    const from = n.style.translate || '0px 0px', rot = n.style.rotate || '0deg', op = n.style.opacity || '1'; clear(); held?.(false)
    go(n, [{ translate: from, rotate: rot, opacity: op }, { translate: '0px 0px', rotate: '0deg', opacity: 1 }], 'snap', { v0: dx ? -v / Math.max(30, Math.abs(dx)) : 0, id: 'swipe' })
  }
  n.addEventListener('pointerup', up); n.addEventListener('pointercancel', up)
}
// thrown off to the right from dx with speed v (px a second): it starts at exactly that speed and slows a little as it goes
export function throwOff(n, dx, v, w = n.offsetWidth) {
  const far = w + 60, left = Math.max(20, far - dx), from = n.style.translate || dx + 'px 0px', rot = n.style.rotate || '0deg', op = n.style.opacity || '1'
  n.style.translate = far + 'px 0'; n.style.opacity = '0'; n.style.pointerEvents = 'none'
  if (calm()) return Promise.resolve()
  const T = Math.max(140, Math.min(380, 2.4 * left / Math.max(v, 700) * 1000)) /* cubic-bezier(.25,.6,...) starts at 2.4 times its average speed */
  return n.animate([{ translate: from, rotate: rot, opacity: op }, { translate: far + 'px 0px', rotate: (parseFloat(rot) + 4) + 'deg', opacity: 0 }], { duration: T, easing: 'cubic-bezier(.25,.6,.45,1)', id: 'swipe' }).finished.catch(() => {})
}
