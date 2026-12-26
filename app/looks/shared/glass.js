// The chat box as a piece of glass. It bends what lies behind it, light travels along its rim, and its colour says what is going on:
// where your words will go while you type, and what Claude is doing while you do not.
// It moves in the same frame as the film, so it costs no extra frames. Only where the film sleeps does it keep a slow pace of its own.
import { el } from './link.js'
const TONES = { // two colours each; the light drifts between them
  ready: [[96, 156, 255], [150, 122, 255]], ask: [[255, 138, 98], [255, 104, 150]], run: [[176, 130, 255], [104, 150, 255]], open: [[70, 190, 255], [90, 240, 230]],
  work: [[52, 224, 160], [64, 200, 255]], wait: [[255, 190, 70], [255, 138, 60]], bad: [[255, 104, 96], [255, 80, 140]],
}
const mix = (a, b, k) => a + (b - a) * k
// How far each point of the edge pushes the picture behind it: strong at the rim, nothing in the middle, like a rounded lens.
function lens(w, h, r, edge) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), p = g.createImageData(w, h), D = p.data
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const px = x + .5 - w / 2, py = y + .5 - h / 2, qx = Math.abs(px) - w / 2 + r, qy = Math.abs(py) - h / 2 + r, ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy), d = -(len + Math.min(Math.max(qx, qy), 0) - r)
    let nx, ny; if (len > 0) { nx = ox / len; ny = oy / len } else if (qx > qy) { nx = 1; ny = 0 } else { nx = 0; ny = 1 }
    const t = Math.min(1, Math.max(0, 1 - d / edge)), m = 1 - Math.sqrt(1 - t * t); D[i] = 128 - Math.sign(px) * nx * m * 127; D[i + 1] = 128 - Math.sign(py) * ny * m * 127; D[i + 2] = 128; D[i + 3] = 255
  }
  g.putImageData(p, 0, 0); return c.toDataURL()
}
export function glass(box, { beat, tone, asleep }) {
  const calm = matchMedia('(prefers-reduced-motion:reduce)'), i = c => el('i', { class: c }), A = i('blob'), B = i('blob two'), g1 = i('glint'), g2 = i('glint two'), halo = i('halo'), wave = i('wave'), pane = i('pane'), rim = i('rim')
  rim.append(g1, g2); pane.append(i('lens'), i('tint'), A, B, wave, rim, i('shine')); box.classList.add('glass'); box.prepend(halo, pane)
  const holder = document.createElement('div'); holder.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; document.body.append(holder)
  let w = 0, h = 0, timer = 0
  const fit = () => { const r = box.getBoundingClientRect(), W = Math.round(box.offsetWidth), H = Math.round(box.offsetHeight); if (!W || !H || W === w && H === h) return; w = W; h = H
    holder.innerHTML = `<svg width="0" height="0"><filter id="bend" x="0" y="0" width="${W}" height="${H}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${lens(W, H, 20, 27)}" x="0" y="0" width="${W}" height="${H}" result="m" preserveAspectRatio="none"/><feDisplacementMap in="SourceGraphic" in2="m" scale="96" xChannelSelector="R" yChannelSelector="G"/></filter></svg>` }
  new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(fit, w ? 160 : 0) }).observe(box) // once it has stopped changing size
  const now = { a: [...TONES.ready[0]], b: [...TONES.ready[1]], k: '', drive: 0, push: 0, sway: 0, sv: 0, x: .5, near: 0, t: 0, loud: 0, wave: 1 }; let mouse = -1, over = 0, last = 0, set = ''
  addEventListener('pointermove', e => { const r = w && box.getBoundingClientRect(); if (!r) return; mouse = (e.clientX - r.left) / r.width; const dy = Math.max(r.top - e.clientY, e.clientY - r.bottom, 0), dx = Math.max(r.left - e.clientX, e.clientX - r.right, 0); over = Math.max(0, 1 - Math.hypot(dx, dy) / 130) }, { passive: true })
  const paint = () => { const s = now.a.map(Math.round) + '|' + now.b.map(Math.round); if (s === set) return; set = s; const st = document.body.style; st.setProperty('--ga', `rgb(${now.a.map(Math.round)})`); st.setProperty('--gb', `rgb(${now.b.map(Math.round)})`) }
  paint()
  const lively = () => now.push > .05 || now.near > .02 || over > 0 || now.loud > .05 || now.wave < 1 || k0 !== now.k || TONES[now.k]?.[0].some((v, n) => v !== now.a[n]); let k0 = ''
  const step = at => {
    if (at - last < 30 && !lively()) return // at rest the light creeps along: every second picture is enough
    const dt = Math.min(.1, (at - (last || at - 16)) / 1000); last = at; if (!w) return
    const k = tone(), [a, b] = TONES[k] ?? TONES.ready, q = 1 - Math.exp(-dt * 5); if (k !== now.k) { now.k = k; box.dataset.tone = k }
    for (let n = 0; n < 3; n++) { now.a[n] = Math.abs(now.a[n] - a[n]) < .6 ? a[n] : mix(now.a[n], a[n], q); now.b[n] = Math.abs(now.b[n] - b[n]) < .6 ? b[n] : mix(now.b[n], b[n], q) } paint()
    // livelier while Claude works, and with every word it writes; slow when nothing happens
    now.push *= Math.exp(-dt * 1.6); now.loud *= Math.exp(-dt * 5); now.drive = mix(now.drive, (k === 'work' ? .34 : k === 'wait' ? .2 : k === 'ready' ? .1 : .16) + now.push * .5, q * .5); now.t += calm.matches ? 0 : dt * now.drive; now.near = mix(now.near, over, 1 - Math.exp(-dt * 7)); if (over) now.x = mix(now.x, mouse, 1 - Math.exp(-dt * 10))
    // a spring: the glass gives a little when you send, and settles
    now.sv += (-now.sway * 190 - now.sv * 15) * dt; now.sway += now.sv * dt
    const T = now.t * Math.PI * 2, ax = mix(.5 + .46 * Math.sin(T * .5), now.x, now.near * .85), bx = .5 - .44 * Math.sin(T * .5 + .9), breath = k === 'wait' ? .5 + .5 * Math.sin(at / 1000 * 2.6) : .5 + .5 * Math.sin(T * 1.3), lift = Math.min(1, now.push + now.loud)
    const go = (n, x, s) => { n.style.transform = `translate3d(${(x * w).toFixed(1)}px,0,0) scale(${s.toFixed(3)},1)` }
    go(A, ax, 1 + .25 * breath + lift * .3); go(B, bx, 1.25 - .25 * breath); A.style.opacity = (.42 + .2 * breath + now.near * .22 + lift * .2).toFixed(3); B.style.opacity = (.52 - .2 * breath).toFixed(3)
    go(g1, ax, 1 + now.near * .3); go(g2, 1 - bx, 1); g1.style.opacity = (.75 + .25 * now.near).toFixed(3); g2.style.opacity = (.5 + .3 * breath).toFixed(3)
    halo.style.opacity = ((k === 'ready' ? .2 : .36) + .22 * breath * (k === 'wait' ? 2 : 1) + lift * .3).toFixed(3); halo.style.transform = pane.style.transform = Math.abs(now.sway) > .0004 || Math.abs(now.sv) > .004 ? `scale(${(1 - now.sway * .22).toFixed(4)},${(1 + now.sway).toFixed(4)})` : ''
    if (now.wave < 1) { now.wave = Math.min(1, now.wave + dt / .7); const e = 1 - (1 - now.wave) ** 3; wave.style.transform = `translate3d(${((1 - e) * w).toFixed(1)}px,0,0)`; wave.style.opacity = ((1 - now.wave) * .9).toFixed(3) }
  }
  beat.also(step)
  const alone = () => { const t = performance.now(), busy = lively(); k0 = now.k
    if (document.hidden || asleep()) return setTimeout(alone, 400)
    const gap = 1000 / (busy ? 60 : calm.matches ? 4 : Math.min(30, beat.fps(t, false, 0))); if (t - last > gap + 12) requestAnimationFrame(step); setTimeout(alone, gap) }
  alone()
  return { sent() { now.sv -= 2.6; now.push = 1; now.wave = 0 }, word(n = 1) { now.push = Math.min(1, now.push + Math.min(.25, n * .02)) }, level(v) { now.loud = Math.max(now.loud, v / 100) }, key() { now.push = Math.max(now.push, .22) }, now }
}
