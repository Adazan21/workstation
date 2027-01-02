// Dragging an item off the island with the hand, with weight (Spotify, Discord, Wi-Fi, volume, the clock, anything in the notch's row):
//   - pulled, it first stretches the notch: the item leans after the hand on a rubber band and the notch's black surface bulges down after it
//   - past a short distance it tears away: the notch snaps back (a spring) and closes the gap it leaves, and the item rides exactly under the
//     hand, held at the point it was grabbed by (the band's slack taken up in a few frames), lifted, leaning with the hand's speed
//   - let go: back on the island it flies home into its gap and lands with a squash; anywhere else the caller decides (the bar, or a free pill
//     where it was let go), and the lifted copy turns into the real thing in place: same spot, a squash, no jump
//   - a press with no movement is a click
// Less motion: no stretch, tilt or squash; it just moves with the hand and goes there. Nothing runs before a press or after a landing.
import { Spring, loop, ease, calm } from './motion.js'

const TEAR = 54 /* px the hand pulls before the item tears out of the notch */, START = 6

// node: the item in the notch. box: #island. face: island-face.js. tap(): a click. drop(hit, ev, at) where at is the lifted copy's centre and
// size ({x, y, w, h}) → an element (the real one it became there: the copy morphs into it), true (it lands somewhere new; the copy fades),
// false or nothing: it flies home.
export function grab(e, { node, box, face, tap, drop, lift = () => { }, spots }) {
  if (e.button !== 0) return
  settle() /* a drag whose release never came ends first, where the hand last had it */
  const x0 = e.clientX, y0 = e.clientY, r0 = node.getBoundingClientRect(), still = calm(), fx = (x0 - r0.left) / (r0.width || 1), fy = (y0 - r0.top) / (r0.height || 1) /* the grip: where on it the hand took it, as a share of its size */
  let fold = null, phase = 'press', ghost = null, gw = r0.width, gh = r0.height, gx = fx * gw, gy = fy * gh, px = x0, py = y0, vx = 0, lastX = x0, lastT = performance.now(), home = false, lag = [0, 0], torn = false, D = null
  /* #island.tearing (the whole screen the window's) is held by each drag that tore until its copy is gone: one still flying home never drops it under the next */
  const untear = () => { if (!torn) return; torn = false; box.__tears = Math.max(0, (box.__tears || 1) - 1); if (!box.__tears) box.classList.remove('tearing') }
  const S = new Spring([r0.left, r0.top], 1100, 52)
  const paint = () => {
    if (!ghost) return
    const B = box.getBoundingClientRect(), x = home ? S.x[0] : px - gx + lag[0], y = home ? S.x[1] : py - gy + lag[1], tilt = still || home ? 0 : Math.max(-9, Math.min(9, vx * .012))
    ghost.style.transform = `translate3d(${x - B.left}px,${y - B.top}px,0) rotate(${tilt}deg) scale(${still || home ? 1 : 1.06})`
  }
  const run = loop(dt => {
    const busy = home && S.step(dt), f = Math.exp(-dt / .045); lag = [lag[0] * f, lag[1] * f]; vx *= .86
    paint()
    return busy || Math.abs(vx) > 2 || Math.hypot(lag[0], lag[1]) > .3
  })
  const mv = ev => {
    px = ev.clientX; py = ev.clientY
    const now = performance.now(), dt = Math.max(1, now - lastT); vx = vx * .6 + ((px - lastX) / dt * 1000) * .4; lastX = px; lastT = now
    const dx = px - x0, dy = py - y0, d = Math.hypot(dx, dy)
    if (phase === 'press') { if (d < START) return; phase = still ? 'free' : 'pull'; node.classList.add('dragging'); lift(true); if (still) tear() }
    if (phase === 'pull') {
      if (d < TEAR) { const k = 1 - d / TEAR * .45; node.style.transform = `translate(${dx * .42 * k}px,${dy * .42 * k}px)`; face.pull?.(Math.max(0, dy) * .32, dx * .12); return }
      tear()
    }
    D?.near(px, py); paint(); if (!still) run.go() /* drawn at once, under the hand: no frame of lag */
  }
  function tear() {
    phase = 'free'
    const B = box.getBoundingClientRect(), nr = node.getBoundingClientRect(); gw = nr.width; gh = nr.height; gx = fx * gw; gy = fy * gh
    ghost = node.cloneNode(true); ghost.classList.add('ighost'); ghost.classList.remove('dragging'); ghost.removeAttribute('id'); ghost.setAttribute('aria-hidden', 'true')
    ghost.style.cssText = `position:absolute;left:0;top:0;width:${nr.width}px;height:${nr.height}px;margin:0;transform:translate3d(${nr.left - B.left}px,${nr.top - B.top}px,0)`
    box.append(ghost); torn = true; box.__tears = (box.__tears || 0) + 1; box.classList.add('tearing'); D = spots ? docks(spots()) : null /* where it can go lights up */
    lag = still ? [0, 0] : [nr.left - (px - gx), nr.top - (py - gy)] /* the band's slack: taken up in a few frames, then it is exactly under the hand */
    node.style.transform = ''
    face.pull?.(0, 0, true) /* the notch snaps back */
    /* the gap it leaves closes: the item's own place in the row folds away */
    const w = node.offsetWidth; node.style.overflow = 'hidden'
    if (still) { node.style.width = '0px'; node.style.opacity = '0'; node.style.padding = '0'; node.style.margin = '0' }
    else { const e2 = ease(520, 34); fold = node.animate([{ width: w + 'px', opacity: 1 }, { width: '0px', opacity: 0, paddingLeft: '0px', paddingRight: '0px' }], { duration: e2.duration, easing: e2.easing, fill: 'forwards' }) }
    window.__barwin?.now?.()
    paint(); run.go()
  }
  const whole = () => { fold?.cancel(); node.style.width = node.style.opacity = node.style.padding = node.style.margin = node.style.overflow = node.style.transform = '' }
  const up = ev => {
    node.classList.remove('dragging'); lift(false); D?.off()
    if (phase === 'press') { if (ev.type === 'pointerup') tap?.(ev); return }
    eatClick()
    if (phase === 'pull') { /* let go before it tore: the band pulls it home */ node.style.transform = ''; face.pull?.(0, 0, true); if (!still) { const e2 = ease(600, 18); node.animate([{ transform: `translate(${(px - x0) * .3}px,${(py - y0) * .3}px)` }, { transform: 'none' }], { duration: e2.duration, easing: e2.easing }) } untear(); return }
    px = ev.clientX; py = ev.clientY
    const hit = document.elementFromPoint(px, py), at = { x: px - gx + gw / 2, y: py - gy + gh / 2, w: gw, h: gh }
    const isle = !!hit?.closest?.('#island') || (() => { const B = face.bg.getBoundingClientRect(); return py < B.bottom + 24 && px > B.left - 24 && px < B.right + 24 })()
    const landed = !isle && drop?.(hit, ev, at)
    if (landed) { whole(); land(ghost, landed, at); return } /* it lives elsewhere now; should it come back, it comes back whole */
    /* home: the gap opens again and it flies into it */
    whole()
    if (still || !ghost || !node.isConnected) { ghost?.remove(); untear(); run.stop(); window.__barwin?.now?.(); return }
    requestAnimationFrame(() => {
      const to = node.getBoundingClientRect(), end = performance.now() + 1500; S.set([px - gx + lag[0], py - gy + lag[1]], true); S.k = 520; S.c = 30; S.set([to.left, to.top]); home = true; vx = 0; run.go()
      const done = () => { if (Math.hypot(S.x[0] - to.left, S.x[1] - to.top) > 1.5 && performance.now() < end) return requestAnimationFrame(done); run.stop(); ghost.remove(); untear(); squash(node); window.__barwin?.now?.() } /* home, or given up on after 1.5 s: never left hanging */
      requestAnimationFrame(done)
    })
  }
  function land(g, real, at) {
    untear(); run.stop()
    if (g && real instanceof Element) { g.remove(); morph(real, at); window.__barwin?.now?.(); return } /* the copy becomes the pill where it was let go */
    if (!g) return
    if (still) { g.remove(); window.__barwin?.now?.(); return }
    const B = box.getBoundingClientRect(), x = at.x - at.w / 2 - B.left, y = at.y - at.h / 2 - B.top
    const a = g.animate([{ transform: `translate3d(${x}px,${y}px,0) scale(1.06)`, opacity: 1 }, { transform: `translate3d(${x}px,${y + 3}px,0) scale(1.1,.9)`, opacity: 1, offset: .35 }, { transform: `translate3d(${x}px,${y}px,0) scale(.96,1.04)`, opacity: .8, offset: .6 }, { transform: `translate3d(${x}px,${y}px,0) scale(.9)`, opacity: 0 }], { duration: 340, easing: 'ease-out', fill: 'forwards' })
    const gone = () => { g.remove(); window.__barwin?.now?.() }; a.onfinish = a.oncancel = gone; setTimeout(gone, 700) /* the copy never outlives its fade */
  }
  follow(e, mv, up)
}

/* the one drag in hand (grab, carry): its window listeners, and how it ends. Let go is a pointerup; a pointercancel, a move with no button held
   (the release went where this window could not hear it) or a new press ends it where the hand last had it, so nothing is left tilted in mid-air */
let held = null
export const settle = () => held?.()
export function follow(e, mv, up) {
  settle()
  let x = e.clientX, y = e.clientY
  const at = type => ({ clientX: x, clientY: y, type, button: 0 })
  const m = ev => { if (ev.buttons === 0) return end(at('lost')); x = ev.clientX; y = ev.clientY; mv(ev) }
  const u = ev => end(ev.type === 'pointerup' ? ev : at(ev.type))
  const me = () => end(at('lost'))
  function end(ev) { if (held !== me) return; held = null; removeEventListener('pointermove', m, true); removeEventListener('pointerup', u, true); removeEventListener('pointercancel', u, true); up(ev) }
  held = me
  addEventListener('pointermove', m, true); addEventListener('pointerup', u, true); addEventListener('pointercancel', u, true)
}

/* after a drag, the click its release would make is not a click */
export function eatClick() { const f = e => { e.stopPropagation(); e.preventDefault() }; addEventListener('click', f, { capture: true, once: true }); setTimeout(() => removeEventListener('click', f, true), 0) }

/* while a pill is carried, every place it can go lights up (list: {l, t, w, h, r, kind}); near(x, y) brightens the nearest as the pill comes
   near and returns it with its distance (dist, 0 inside) and closeness (k, 0 to 1); off() puts the lights out */
export function docks(list) {
  let dead = false
  const els = list.filter(d => d && d.w > 0 && d.h > 0).map(d => { const n = document.createElement('div'); n.className = 'idock idock-' + (d.kind || 'spot'); n.setAttribute('aria-hidden', 'true')
    Object.assign(n.style, { left: d.l + 'px', top: d.t + 'px', width: d.w + 'px', height: d.h + 'px', borderRadius: (d.r ?? Math.min(d.w, d.h) / 2) + 'px' }); document.body.append(n); return { n, d } })
  requestAnimationFrame(() => { if (!dead) for (const e of els) e.n.classList.add('on') })
  return {
    near(x, y) { let best = null; for (const { n, d } of els) { const nx = Math.max(d.l, Math.min(d.l + d.w, x)), ny = Math.max(d.t, Math.min(d.t + d.h, y)), dist = Math.hypot(x - nx, y - ny), k = Math.max(0, 1 - dist / 160)
      n.style.setProperty('--n', k.toFixed(3)); if (!best || dist < best.dist) best = { ...d, dist, k, nx, ny } } return best },
    off() { dead = true; for (const { n } of els) { n.classList.remove('on'); setTimeout(() => n.remove(), 320) } }
  }
}

/* a landing: squashed a little, then springs back past its shape and settles */
export function squash(n) { if (calm() || !n?.animate) return; const e = ease(520, 16); n.animate([{ transform: 'scale(1.12,.86)' }, { transform: 'none' }], { duration: e.duration, easing: e.easing }) }

/* the lifted copy (at: its centre and size) turning into the real pill n, in place: from the copy's size to its own, with a squash as it lands */
export function morph(n, at) {
  if (calm() || !n?.animate) return
  const r = n.getBoundingClientRect(); if (!r.width || !r.height) return
  const dx = at.x - (r.left + r.width / 2), dy = at.y - (r.top + r.height / 2), sx = at.w / r.width, sy = at.h / r.height, o = '50% 50%'
  n.animate([{ transformOrigin: o, transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})` }, { transformOrigin: o, transform: 'translate(0,2px) scale(1.07,.9)', offset: .45 }, { transformOrigin: o, transform: 'scale(.98,1.03)', offset: .72 }, { transformOrigin: o, transform: 'none' }], { duration: 440, easing: 'cubic-bezier(.2,.8,.3,1)' }).onfinish = () => window.__barwin?.now?.() /* its full size in the window's zone */
}

/* a pill that is already a pill, picked up and carried (the free Spotify and Discord pills): exactly under the hand, held where it was grabbed,
   leaning with the hand's speed. card: what is seen (it leans about the grip). move(dx, dy): puts it. Returns a handle: .up() when let go. */
export function carry(card, x0, y0, move) {
  const still = calm(), r0 = card.getBoundingClientRect()
  let vx = 0, lx = x0, lt = performance.now()
  card.style.transformOrigin = `${x0 - r0.left}px ${y0 - r0.top}px`
  const run = loop(() => { vx *= .86; card.style.rotate = still ? '' : Math.max(-8, Math.min(8, vx * .012)).toFixed(2) + 'deg'; return Math.abs(vx) > 2 })
  return {
    r0,
    to(x, y) { const now = performance.now(); vx = vx * .6 + (x - lx) / Math.max(1, now - lt) * 1000 * .4; lx = x; lt = now; move(x - x0, y - y0); if (!still) run.go() },
    up() { run.stop(); card.style.rotate = ''; card.style.transformOrigin = '' }
  }
}
