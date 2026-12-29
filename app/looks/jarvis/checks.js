// While a chat is open, its checklist is built from cubes inside the shape: one line a step, a status cube before it.
// New lines are pulled together out of the shell, old ones lift away, and the shell opens a window in front of them.
import { cells } from './font.js'
const P = .058, ROWS = 7, LH = ROWS * P + .36, R = 6.2
const LOOK = { ok: { c: [.2, .86, .62], t: [.84, .97, .91], l: .5 }, end: { c: [.5, 1, .8], t: [.6, 1, .82], l: .66 }, run: { c: [1, .78, .3], t: [1, .8, .38], l: .85 }, todo: { c: [.45, .55, .9], t: [.74, .82, 1], l: .4 }, bad: { c: [1, .32, .26], t: [1, .56, .5], l: .66 }, ask: { c: [1, .6, .2], t: [1, .68, .3], l: .75 } } // the step it is on is gold; done is bright mint-white, next is bright sky: all light, so they read against the dark
const mix = (a, b, k) => a + (b - a) * k
export function checks() {
  const bits = t => cells(t, 2)
  const lines = new Map(), C = { show: 0, k: 0, wide: 0, high: 0, fit: 1, fitTo: 1 }
  function set(list) {
    const now = performance.now(), keep = new Set(list.map(x => x.key)); for (const [k, L] of lines) if (!keep.has(k) && !L.gone) L.gone = now
    list.forEach((x, slot) => { let L = lines.get(x.key); if (L && L.gone) { lines.delete(x.key); L = null }
      if (!L) { L = { born: now, gone: 0, slot, y: null, s: x.s, col: [...LOOK[x.s].t], cube: [...LOOK[x.s].c], text: '' }; lines.set(x.key, L) }
      L.slot = slot; L.s = x.s; if (L.text !== x.text) { L.text = x.text; const b = bits(x.text); L.px = b.out; L.ring = b.ring; L.w = b.w * P; L.from = new Float32Array(b.out.length / 2 * 3); L.wait = new Float32Array(b.out.length / 2)
        for (let j = 0; j < L.wait.length; j++) { const a = Math.random() * Math.PI * 2, v = Math.random() * 1.6 - .8, h = Math.sqrt(1 - v * v * .5) * R; L.from.set([Math.cos(a) * h, v * R, Math.abs(Math.sin(a)) * h], j * 3); L.wait[j] = b.out[j * 2] * 5 + Math.random() * 140 } L.born = now } })
    C.n = list.length; C.wideTo = Math.max(0, ...list.map(x => lines.get(x.key).w)) + .75
  }
  /// adds the cubes after the scene's own; carves the window into the scene's first `scene` cubes
  // the words take the colour opposite the shape's on the colour wheel, so they always stand out from it
  const comp = [1, .8, .4], tgt = (s, lk) => s === 'run' ? comp : s === 'ok' ? comp.map(v => mix(v, 1, .35)) : s === 'end' ? comp.map(v => mix(v, 1, .3)) : s === 'todo' ? comp.map(v => mix(v, 1, .25) * .85) : lk.t
  function add(D, n, max, scene, show, t, dt, base) {
    if (base) { const [r, g, b] = base, c = [-.574 * r + 1.43 * g + .144 * b, .426 * r + .43 * g + .144 * b, .426 * r + 1.43 * g - .856 * b].map(v => Math.max(0, v)), top = Math.max(.001, ...c); for (let j = 0; j < 3; j++) comp[j] = mix(comp[j], c[j] / top, 1 - Math.exp(-dt * 2)) }
    const now = performance.now(), k = 1 - Math.exp(-dt * 7), ks = 1 - Math.exp(-dt * 3); C.k = mix(C.k, show && C.n ? 1 : 0, ks)
    if (C.k < .01 && !lines.size) return n
    C.wide = mix(C.wide || C.wideTo || 0, C.wideTo || 0, ks); C.high = mix(C.high, (C.n || 0) * LH, ks); C.fit = mix(C.fit, C.fitTo, ks); const F = C.fit /* shrinks the list to fit beside an open panel */
    // the window: front cubes in it shrink away, those behind it dim into a backdrop
    const hw = C.wide * F / 2 + .9, hh = C.high * F / 2 + .8
    if (C.k > .01) for (let i = 0; i < scene; i++) { const o = i * 12, dx = Math.max(0, Math.abs(D[o]) - hw), dy = Math.max(0, Math.abs(D[o + 1]) - hh), e = Math.min(1, Math.hypot(dx, dy) / 1.3), f = e * e * (3 - 2 * e); if (f >= 1) continue
      const front = D[o + 2] > -.5, s = mix(1, front ? f : .12 + f * .88, C.k); D[o + 4] *= s; D[o + 5] *= s; D[o + 6] *= s; D[o + 11] *= mix(1, front ? f : .05 + f * .95, C.k) } // behind the words: nearly empty dark, so they stand out
    const put = (x, y, z, s, roll, c, l) => { if (n >= max) return; const o = n++ * 12; D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = 0; D[o + 4] = D[o + 5] = D[o + 6] = s; D[o + 7] = roll; D[o + 8] = c[0]; D[o + 9] = c[1]; D[o + 10] = c[2]; D[o + 11] = l }
    const left = -C.wide * F / 2, top = (C.n - 1) / 2 * LH * F, lead = [...lines.values()].some(L => !L.gone && (L.s === 'run' || L.s === 'ask'))
    for (const [key, L] of lines) {
      const out = L.gone ? Math.min(1, (now - L.gone) / 450) : 0; if (out >= 1 || !show && C.k < .02) { lines.delete(key); continue }
      const aim = top - L.slot * LH * F; L.y = L.y == null ? aim : mix(L.y, aim, k); const lk = LOOK[L.s]; for (let j = 0; j < 3; j++) { L.col[j] = mix(L.col[j], tgt(L.s, lk)[j], k); L.cube[j] = mix(L.cube[j], lk.c[j], k) }
      L.f = mix(L.f ?? 0, !L.gone && (L.s === 'run' || L.s === 'ask') ? 1 : 0, ks); const sc = 1 + .16 * L.f, zf = .35 + .35 * L.f, dim = lead ? mix(.78, 1, L.f) : 1
      const a = C.k * (1 - out), lift = out * out * 1.6, cy = L.y + lift
      // the status cube
      const run = L.s === 'run', beat = run || L.s === 'ask' ? .5 + .5 * Math.sin(t * (run ? 5 : 3)) : 0, born = Math.min(1, (now - L.born) / 500)
      put(left + .22 * F, cy, zf, (L.s === 'todo' ? .2 : .34 + beat * .05) * sc * F * a * born, run ? t * 3 : L.s === 'todo' ? 0 : .785, L.cube, (lk.l + .25 + beat * .35) * dim * a)
      // the words
      const sweep = run ? (t * 60) % (L.w / P + 40) - 20 : -99, sz = P * .94
      for (let j = 0, m = L.px.length / 2; j < m; j++) { const px = L.px[j * 2], py = L.px[j * 2 + 1], tx = left + (.75 + px * P * sc) * F, ty = cy + (3 - py) * P * sc * F, p = Math.min(1, Math.max(0, (now - L.born - L.wait[j]) / 620)); if (p <= 0) continue
        const e = p * p * (3 - 2 * p), f = L.from, x = mix(f[j * 3], tx, e), y = mix(f[j * 3 + 1], ty, e) + Math.sin(Math.PI * e) * .5, z = mix(f[j * 3 + 2], zf, e), glow = Math.max(0, 1 - Math.abs(px - sweep) / 7) * .45
        put(x, y, z, sz * sc * F * (p < 1 ? .7 + .6 * Math.sin(Math.PI * e) : 1) * a, (1 - e) * 4, L.col, ((lk.l + .25 + glow) * dim + (1 - e) * .4) * a) }
    }
    return n
  }
  // how wide the list is now, in scene units, and how much it may be shrunk (1 = full size)
  const fit = f => { C.fitTo = Math.max(.4, Math.min(1, f)) }, wide = () => C.wide
  return { set, add, fit, wide }
}
