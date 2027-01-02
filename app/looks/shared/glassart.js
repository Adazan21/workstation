// The art inside the glass, for every panel and window of the whole-desktop edition. Each has its own motif painted into its glass: Files'
// marble (twisted ribbons of colour, as inside a cat's-eye marble), the launcher's aurora, quick settings' ripples, the calendar's
// constellation, Windows settings' crystal facets, the typing panels' ink, and one for each small app. All of it follows Files' rules:
//   - painted once onto a canvas for the panel's size and colours (a few ms), and again only when either changes;
//   - a soft glow of the same shapes round them for nothing (the shapes drawn a tenth of the size and stretched back up: no filter, no blur);
//   - clear at the edges, so a square clip never shows past round corners;
//   - turned slightly under the pointer only while it moves over the panel (a GPU transform of the canvas's own layer, on a spring), still
//     the rest of the time and always with Less motion: nothing runs while nothing is being used.
// glassLayer(host, motif) puts a layer of it behind everything in a panel; paintGlass(canvas, w, h, motif) paints one directly.

// ---- colours
const hsl = hex => { const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0; if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60 } return [h, s, l] }
const hsla = ([h, s, l], a = 1) => `hsl(${(((h % 360) + 360) % 360).toFixed(1)} ${Math.round(s * 100)}% ${Math.round(l * 100)}% / ${a.toFixed(3)})`
const rnd = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
const okHex = a => /^#[0-9a-f]{6}$/i.test(String(a ?? '').trim()) ? String(a).trim() : '#609cff'
/** a colour as CSS gives it (#rrggbb, rgb(r g b), rgb(r, g, b)) as #rrggbb; '' if it is neither */
export function toHex(c) {
  const s = String(c ?? '').trim(); if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase(); if (/^#[0-9a-f]{3}$/i.test(s)) return '#' + [...s.slice(1)].map(x => x + x).join('').toLowerCase()
  const m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i); return m ? '#' + m.slice(1, 4).map(x => Math.max(0, Math.min(255, Math.round(+x))).toString(16).padStart(2, '0')).join('') : ''
}

// ---- Files' marble (moved here from filesart.js, unchanged): twisted ribbons of colour inside the glass, the way they sit inside a cat's-eye
// marble. Each ribbon runs along a curve and turns as it goes: its two edges cross where it shows its edge to you, so it reads as a twisted
// band, brighter on the side facing you, deeper on the side turned away, with light catching its front edge. Drawn once per size and colour.
const memo = new Map(), kept = (k, f) => { let v = memo.get(k); if (v === undefined) { v = f(); memo.set(k, v) } return v }
/** the accent and two colours that sit well with it, for the ribbons */
export function marbleHues(accent = '#609cff') {
  const a = okHex(accent), [h, s] = hsl(a), S = Math.max(.55, Math.min(.9, s))
  return [[h, S], [h - 34, S * .95], [h + 176, Math.min(.95, S + .1)]] /* the accent, its cooler neighbour, and a warm thread from across the wheel */
}
/* one ribbon: a cubic curve p0..p3, its width w, how many half-turns it makes (turns), where its first turn sits (ph), its colour */
function ribbon(p, w, turns, ph, [h, s], o = {}) {
  const N = 44, pt = t => { const u = 1 - t; return [u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0], u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1]] }
  const S = []; for (let i = 0; i <= N; i++) { const t = i / N, a = pt(Math.max(0, t - .01)), b = pt(Math.min(1, t + .01)), c = pt(t), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, taper = Math.sin(Math.PI * t) ** .7, tw = Math.cos(Math.PI * turns * t + ph); S.push({ c, n: [-dy / L, dx / L], k: w * taper * tw }) }
  const lobes = []; let cur = [S[0]]
  for (let i = 1; i < S.length; i++) { const a = S[i - 1], b = S[i]; if (Math.sign(a.k) !== Math.sign(b.k) && a.k && b.k) { const f = a.k / (a.k - b.k), z = { c: [a.c[0] + (b.c[0] - a.c[0]) * f, a.c[1] + (b.c[1] - a.c[1]) * f], n: a.n, k: 0 }; cur.push(z); lobes.push(cur); cur = [z] } cur.push(b) }
  lobes.push(cur)
  const f = v => v.toFixed(1), edge = (l, sg) => l.map(q => f(q.c[0] + q.n[0] * q.k * sg) + ' ' + f(q.c[1] + q.n[1] * q.k * sg)), parts = []
  for (const l of lobes) {
    if (l.length < 2) continue; const front = (l[Math.floor(l.length / 2)].k ?? 0) > 0, A = edge(l, 1), B = edge(l, -1).reverse()
    const lit = front ? [h, s, .68] : [h, s * .8, .38], deep = front ? [h, s, .5] : [h, s * .7, .26], m = l[0].c, e = l[l.length - 1].c
    parts.push({ d: `M${A.join('L')}L${B.join('L')}Z`, g: [m[0], m[1], e[0], e[1]], stops: [[0, deep, front ? .35 : .2], [.5, lit, front ? .9 : .5], [1, deep, front ? .35 : .2]] })
    if (front) parts.push({ line: `M${A.join('L')}`, color: [h, s * .6, .9], a: o.edge ?? .75, width: o.ew ?? 1.3 }) /* light catching its front edge */
  }
  return parts
}
const hslaM = ([h, s, l], a = 1) => `hsl(${((h % 360) + 360) % 360} ${Math.round(s * 100)}% ${Math.round(l * 100)}% / ${a})` /* the marble's own, exactly as it was */
/* the ribbons painted on a canvas: no picture to decode, no filter, a few ms */
function partsPaint(g, parts) {
  for (const q of parts) {
    if (q.line) { g.strokeStyle = hslaM(q.color, q.a); g.lineWidth = q.width; g.lineCap = 'round'; g.stroke(new Path2D(q.line)); continue }
    const gr = g.createLinearGradient(...q.g); for (const [o, c, a] of q.stops) gr.addColorStop(o, hslaM(c, a)); g.fillStyle = gr; g.fill(new Path2D(q.d))
  }
}
function marbleParts(w, h, hues, seed) {
  const r = rnd(seed), R = (a, b) => a + (b - a) * r(), [A, B, C] = hues, s = Math.min(w, h) / 700
  return [
    /* along the side, from the top-left corner down */ ribbon([[-40, h * R(.05, .15)], [w * .16, h * R(.1, .25)], [w * .05, h * R(.55, .7)], [w * R(.2, .28), h + 40]], 58 * s, 3.2, R(0, 3), A),
    /* a thinner thread wound round it */ ribbon([[-30, h * R(.3, .4)], [w * .2, h * R(.2, .3)], [w * .1, h * .8], [w * R(.3, .36), h + 30]], 22 * s, 4.4, R(0, 3), B, { edge: .6, ew: 1 }),
    /* across the bottom-right corner */ ribbon([[w * R(.62, .72), h + 50], [w * .78, h * R(.62, .72)], [w * .95, h * R(.75, .85)], [w + 50, h * R(.42, .52)]], 70 * s, 2.6, R(0, 3), A),
    /* the warm thread through that corner */ ribbon([[w * R(.74, .8), h + 30], [w * .86, h * .72], [w * .9, h * .62], [w + 40, h * R(.6, .7)]], 18 * s, 3.6, R(0, 3), C, { edge: .55, ew: 1 }),
    /* along the top, under the address */ ribbon([[w * R(.3, .4), -30], [w * .55, h * R(.1, .16)], [w * .75, -h * .02], [w + 40, h * R(.1, .18)]], 30 * s, 3.4, R(0, 3), B, { edge: .65, ew: 1.1 }),
  ].flat()
}
/** the window's marble, painted straight onto its canvas (the layer the hand turns): ribbons gathered at the corners and along the top, a glow
    of their colour in the glass round them (the same ribbons drawn small and stretched back up: a blur for nothing), clear at the window's
    edges so a square clip never shows past its round corners (and at the top too in a window of its own, under its title bar).
    Returns how long it took, in ms */
export function paintMarble(cv, w, h, hues, { seed = 7, top = 40 } = {}) {
  const t0 = performance.now(), d = Math.min(1.5, Math.max(1, devicePixelRatio || 1)), W = Math.round(w * d), H = Math.round(h * d)
  if (cv.width !== W) cv.width = W; if (cv.height !== H) cv.height = H
  const g = cv.getContext('2d'), parts = marbleParts(w, h, hues, seed); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H)
  const k = 1 / 10, sm = document.createElement('canvas'); sm.width = Math.max(1, Math.round(w * k)); sm.height = Math.max(1, Math.round(h * k)); const sg = sm.getContext('2d'); sg.scale(k, k); partsPaint(sg, parts)
  g.globalAlpha = .6; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(sm, 0, 0, W, H); g.globalAlpha = 1
  g.setTransform(d, 0, 0, d, 0, 0); partsPaint(g, parts); g.setTransform(1, 0, 0, 1, 0, 0)
  const cut = (x0, y0, x1, y1) => { const f = g.createLinearGradient(x0, y0, x1, y1); f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(1, '#000'); g.globalCompositeOperation = 'destination-in'; g.fillStyle = f; g.fillRect(0, 0, W, H) }
  const e = 40 * d; cut(0, 0, e, 0); cut(W, 0, W - e, 0); cut(0, H, 0, H - e); cut(0, 0, 0, top * d); g.globalCompositeOperation = 'source-over'
  return performance.now() - t0
}
/** a small swirl for a folder card or a picked row, painted on a canvas and kept as a WebP in a data URL (the pages' rules allow those): one or
    two ribbons through its right-hand corner, each card its own (seed); fade: 'left' or 'top' (it fades in from that side). A bitmap, so a
    card swelling under the hand or a row squashed by a slam only ever scales it */
export function swirl(hues, seed = 1, w = 300, h = 140, fade = '') {
  return kept('s|' + hues.flat().map(x => x.toFixed(2)).join() + '|' + seed + '|' + w + 'x' + h + fade, () => {
    const r = rnd(seed * 97 + 13), R = (a, b) => a + (b - a) * r(), c1 = hues[Math.floor(r() * 2)], c2 = hues[2]
    const parts = [...ribbon([[w * R(.45, .6), h + 20], [w * R(.6, .75), h * R(.3, .6)], [w * R(.8, .95), h * R(.3, .6)], [w + 30, h * R(-.1, .2)]], h * R(.16, .22), R(2.2, 3.4), R(0, 3), c1), ...ribbon([[w * R(.6, .7), h + 14], [w * .78, h * .7], [w * .9, h * .3], [w + 20, h * R(.2, .4)]], h * .06, R(3, 4.5), R(0, 3), c2, { edge: .5, ew: .8 })]
    const d = Math.min(2, Math.max(1, devicePixelRatio || 1)), cv = document.createElement('canvas'); cv.width = Math.round(w * d); cv.height = Math.round(h * d); const g = cv.getContext('2d')
    const k = 1 / 8, sm = document.createElement('canvas'); sm.width = Math.max(1, Math.round(w * k)); sm.height = Math.max(1, Math.round(h * k)); const sg = sm.getContext('2d'); sg.scale(k, k); partsPaint(sg, parts)
    g.globalAlpha = .5; g.imageSmoothingQuality = 'high'; g.drawImage(sm, 0, 0, cv.width, cv.height); g.globalAlpha = 1; g.setTransform(d, 0, 0, d, 0, 0); partsPaint(g, parts); g.setTransform(1, 0, 0, 1, 0, 0)
    if (fade) { const f = fade === 'left' ? g.createLinearGradient(0, 0, cv.width * .45, 0) : g.createLinearGradient(0, 0, 0, cv.height * .6); f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(1, '#000'); g.globalCompositeOperation = 'destination-in'; g.fillStyle = f; g.fillRect(0, 0, cv.width, cv.height) }
    return cv.toDataURL('image/webp', .86)
  })
}

// ---- the other motifs. Each draws in page pixels on a context already scaled, twice: once small for the glow (soft: fine detail left
// out) and once at full size, from the same seed so both passes put everything in the same place. They gather at the corners and edges
// and stay thin in the middle, where the words are. P: its colours as [hue, saturation]
const TAU = Math.PI * 2
const lin = (g, x0, y0, x1, y1, stops) => { const f = g.createLinearGradient(x0, y0, x1, y1); for (const [o, c, a] of stops) f.addColorStop(o, hsla(c, a)); return f }
const rad = (g, x, y, r0, r1, stops) => { const f = g.createRadialGradient(x, y, r0, x, y, r1); for (const [o, c, a] of stops) f.addColorStop(o, hsla(c, a)); return f }
const L = ([h, s], l) => [h, s, l]
/* how near the edges a point is, 0 in the middle to 1 at the rim: where the motifs like to sit */
const edgeness = (x, y, w, h) => Math.max(Math.abs(x / w - .5), Math.abs(y / h - .5)) * 2
/* a point more likely near the edges and corners */
const nearEdge = (r, w, h, k = 1.6) => { for (let i = 0; i < 12; i++) { const x = r() * w, y = r() * h; if (r() < edgeness(x, y, w, h) ** k) return [x, y] } return [r() * w, r() * h] }

const MOTIFS = {
  // the launcher: curtains of an aurora across the top and into a lower corner, each brightest at its lower hem and fading up into rays
  aurora: { hues: a => [[152, .82], [176, .78], [282, .7], a], draw(g, w, h, P, r, soft) {
    const curtains = [
      { x0: -.08, x1: .74, base: .3, amp: .06, len: .26, c: P[0] }, { x0: .28, x1: 1.08, base: .22, amp: .05, len: .2, c: P[1] },
      { x0: .5, x1: 1.1, base: .4, amp: .05, len: .18, c: P[2] }, { x0: -.1, x1: .5, base: .97, amp: .035, len: .22, c: P[3] ?? P[1] },
    ]
    for (const k of curtains) {
      const f1 = .004 + r() * .004, f2 = .011 + r() * .008, p1 = r() * TAU, p2 = r() * TAU, f3 = .02 + r() * .03, p3 = r() * TAU, x0 = k.x0 * w, x1 = k.x1 * w, step = soft ? 8 : 3
      const hem = x => h * k.base + h * k.amp * Math.sin(x * f1 + p1) + h * k.amp * .45 * Math.sin(x * f2 + p2)
      for (let x = x0; x < x1; x += step) {
        const t = (x - x0) / (x1 - x0), env = Math.sin(Math.PI * t) ** .8, y = hem(x), ray = .55 + .45 * Math.sin(x * f3 + p3) * Math.sin(x * f3 * 2.7 + p1), len = h * k.len * (.6 + .5 * ray) * env
        const a = env * (.42 + .5 * ray) * (soft ? 1.4 : 1)
        g.fillStyle = lin(g, 0, y - len, 0, y + 3, [[0, L(k.c, .6), 0], [.45, L(k.c, .56), a * .3], [.88, L(k.c, .64), a * .85], [.96, L(k.c, .76), Math.min(1, a * 1.25)], [1, L(k.c, .8), 0]]); g.fillRect(x, y - len, step + .6, len + 3)
      }
      if (soft) continue
      g.beginPath(); for (let x = x0; x <= x1; x += 6) { const y = hem(x); x === x0 ? g.moveTo(x, y) : g.lineTo(x, y) }
      g.strokeStyle = lin(g, x0, 0, x1, 0, [[0, L(k.c, .85), 0], [.5, L(k.c, .86), .5], [1, L(k.c, .85), 0]]); g.lineWidth = 1.1; g.stroke() /* the hem, where the light is brightest */
    }
  } },
  // quick settings: soft concentric ripples spreading from two points, like sound or a signal going out, brighter where they cross
  ripples: { hues: a => [a, [a[0] + 26, a[1]], [192, .8]], draw(g, w, h, P, r, soft) {
    const src = [{ x: w * .94, y: h * 1.04, n: 11, gap: 34, c0: P[0], c1: P[2] }, { x: -w * .04, y: -h * .03, n: 7, gap: 30, c0: P[1], c1: P[0] }]
    for (const s of src) {
      const max = Math.hypot(w, h) * .78; let R = 26 + r() * 10
      for (let i = 0; i < s.n && R < max; i++) {
        const t = i / s.n, fall = (1 - R / max) ** 1.4, c = [s.c0[0] + (s.c1[0] - s.c0[0]) * t, s.c0[1]], band = 5 + 9 * (1 - t) + r() * 4
        g.beginPath(); g.arc(s.x, s.y, R, 0, TAU); g.lineWidth = band; g.strokeStyle = hsla(L(c, .6), fall * (soft ? .5 : .16)); g.stroke()
        if (!soft) { g.beginPath(); g.arc(s.x, s.y, R - band / 2, 0, TAU); g.lineWidth = 1; g.strokeStyle = hsla(L(c, .84), fall * .62); g.stroke() } /* the lit crest of each ripple */
        R += s.gap * (1 + i * .12) + r() * 6
      }
    }
  } },
  // the calendar and notifications: a constellation, fine stars gathered toward the edges, a few joined by hairlines, in a faint nebula
  constellation: { hues: a => [[44, .9], [206, .7], a], draw(g, w, h, P, r, soft) {
    if (soft) { for (const [x, y, c, s] of [[w * .9, h * .1, P[2], .5], [w * .08, h * .88, P[1], .45], [w * .7, h * .95, P[0], .3]]) { g.fillStyle = rad(g, x, y, 0, Math.max(w, h) * s, [[0, L(c, .6), .75], [1, L(c, .5), 0]]); g.fillRect(0, 0, w, h) } }
    const n = Math.round(w * h / 3000), stars = []
    for (let i = 0; i < n; i++) { const [x, y] = nearEdge(r, w, h, 1.3), big = r() < .08, z = big ? 1.5 + r() * 1.3 : .6 + r() * .9, c = P[Math.floor(r() * 3)]; stars.push({ x, y, z, c, big }) }
    if (soft) { for (const s of stars) if (s.big) { g.fillStyle = hsla(L(s.c, .8), .9); g.beginPath(); g.arc(s.x, s.y, s.z * 5, 0, TAU); g.fill() } return }
    const groups = [[w * .84, h * .16], [w * .14, h * .8], [w * .62, h * .9]].map(([cx, cy]) => stars.filter(s => Math.hypot(s.x - cx, s.y - cy) < Math.min(w, h) * .26).slice(0, 7))
    g.lineWidth = .7
    for (const grp of groups) { /* joined like a figure in the sky: each star to its nearest not yet joined */
      const left = grp.slice(1), on = [grp[0]].filter(Boolean)
      while (left.length && on.length) { let best = null; for (const a of on) for (const b of left) { const d = Math.hypot(a.x - b.x, a.y - b.y); if (!best || d < best.d) best = { a, b, d } } left.splice(left.indexOf(best.b), 1); on.push(best.b); g.strokeStyle = hsla(L(P[1], .84), .46); g.beginPath(); g.moveTo(best.a.x, best.a.y); g.lineTo(best.b.x, best.b.y); g.stroke() }
      for (const s of on) { s.big = true; s.z = Math.max(s.z, 1.3) }
    }
    for (const s of stars) {
      g.fillStyle = hsla(L(s.c, .88), s.big ? .95 : .55 + r() * .35); g.beginPath(); g.arc(s.x, s.y, s.z, 0, TAU); g.fill()
      if (s.big) { g.fillStyle = rad(g, s.x, s.y, 0, s.z * 4, [[0, L(s.c, .85), .45], [1, L(s.c, .7), 0]]); g.beginPath(); g.arc(s.x, s.y, s.z * 4, 0, TAU); g.fill(); g.strokeStyle = hsla(L(s.c, .92), .5); g.lineWidth = .6; g.beginPath(); g.moveTo(s.x - s.z * 5, s.y); g.lineTo(s.x + s.z * 5, s.y); g.moveTo(s.x, s.y - s.z * 5); g.lineTo(s.x, s.y + s.z * 5); g.stroke() } /* a brighter star's glint */
    }
  } },
  // Windows settings: crystal facets fanned out of two corners, each lit on one side and deep on the other, and fine refractions crossing them
  facets: { hues: a => [[198, .78], [262, .62], [328, .55], a], draw(g, w, h, P, r, soft) {
    const s = Math.min(w, h) / 700
    for (const [cx, cy, a0, a1, n, R] of [[w + 20, -20, Math.PI * .5, Math.PI * 1.02, 9, 380], [-20, h + 20, -Math.PI * .5, Math.PI * .02, 8, 330], [w + 10, h + 10, Math.PI, Math.PI * 1.5, 5, 220]]) {
      let a = a0
      for (let i = 0; i < n; i++) {
        const da = (a1 - a0) / n * (.7 + r() * .6), b = a + da, r1 = R * s * (.5 + r() * .7), r2 = R * s * (.4 + r() * .8), c = P[Math.floor(r() * P.length)], j = 18 * s * r()
        const p0 = [cx + Math.cos(a + da / 2) * j, cy + Math.sin(a + da / 2) * j], p1 = [cx + Math.cos(a) * r1, cy + Math.sin(a) * r1], p2 = [cx + Math.cos(b) * r2, cy + Math.sin(b) * r2], pm = [cx + Math.cos(a + da * .5) * Math.max(r1, r2) * (1.05 + r() * .2), cy + Math.sin(a + da * .5) * Math.max(r1, r2) * (1.05 + r() * .2)]
        g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.lineTo(...pm); g.lineTo(...p2); g.closePath()
        g.fillStyle = lin(g, p1[0], p1[1], p2[0], p2[1], [[0, L(c, .74), soft ? .4 : .34], [.5, L(c, .55), soft ? .2 : .14], [1, L(c, .34), soft ? .3 : .26]]); g.fill()
        if (!soft) { g.strokeStyle = hsla(L(c, .9), .6); g.lineWidth = 1; g.beginPath(); g.moveTo(...p1); g.lineTo(...pm); g.stroke(); g.strokeStyle = hsla(L(c, .8), .2); g.lineWidth = .7; g.beginPath(); g.moveTo(...pm); g.lineTo(...p2); g.lineTo(...p0); g.stroke() } /* the lit edge, and the fainter ones */
        a = b
      }
    }
    if (soft) return
    for (let i = 0; i < 4; i++) { /* refractions: a thin beam split into its colours, crossing the facets */
      const y0 = h * (.05 + r() * .25), x0 = w * (.5 + r() * .3), ang = Math.PI * (.62 + r() * .12), len = Math.min(w, h) * (.35 + r() * .3)
      for (let k = 0; k < 3; k++) { const c = [[200, .9], [285, .8], [330, .8]][k], o = k * 1.6; g.strokeStyle = lin(g, x0, y0, x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len, [[0, L(c, .8), 0], [.4, L(c, .8), .42], [1, L(c, .8), 0]]); g.lineWidth = .9; g.beginPath(); g.moveTo(x0 + o, y0); g.lineTo(x0 + o + Math.cos(ang) * len, y0 + Math.sin(ang) * len); g.stroke() }
    }
  } },
  // the typing panels: drops of ink blooming in water, each deeper at its rim, with fine tendrils trailing out of them
  ink: { hues: a => [[236, .72], [312, .66], [182, .74], a], draw(g, w, h, P, r, soft) {
    const s = Math.min(w, h) / 450
    for (const [fx, fy, R] of [[.88, .1, 92], [.06, .9, 78], [.97, .78, 52], [.2, -.02, 40], [.7, 1.02, 46], [.02, .35, 26]]) {
      const x = fx * w, y = fy * h, rr = R * s * (.85 + r() * .3), c = P[Math.floor(r() * 3)], ph = [r() * TAU, r() * TAU, r() * TAU]
      const rim = t => rr * (1 + .07 * Math.sin(3 * t + ph[0]) + .05 * Math.sin(5 * t + ph[1]) + .03 * Math.sin(9 * t + ph[2]))
      g.beginPath(); for (let i = 0; i <= 64; i++) { const t = i / 64 * TAU, q = rim(t); i ? g.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q) : g.moveTo(x + Math.cos(t) * q, y + Math.sin(t) * q) } g.closePath()
      g.fillStyle = rad(g, x - rr * .15, y - rr * .2, 0, rr * 1.1, [[0, L(c, .66), soft ? .3 : .1], [.7, L(c, .5), soft ? .4 : .24], [.92, L(c, .36), soft ? .5 : .46], [1, L(c, .3), 0]]); g.fill()
      if (!soft) { g.strokeStyle = hsla(L(c, .84), .42); g.lineWidth = 1; g.stroke() } /* light along its rim */
      for (let k = 0; k < (soft ? 0 : 3); k++) { /* tendrils */
        const t = r() * TAU, q = rim(t), sx = x + Math.cos(t) * q, sy = y + Math.sin(t) * q, l = rr * (.8 + r() * 1.2), bend = (r() - .5) * 1.6
        const p = [[sx, sy], [sx + Math.cos(t + bend) * l * .4, sy + Math.sin(t + bend) * l * .4], [sx + Math.cos(t - bend) * l * .75, sy + Math.sin(t - bend) * l * .75], [sx + Math.cos(t + bend * .5) * l, sy + Math.sin(t + bend * .5) * l]]
        partsPaint(g, ribbon(p, 3.2 * s + r() * 2, 0, 0, c, { edge: .5, ew: .6 }))
      }
      for (let k = 0; k < (soft ? 0 : 4); k++) { const t = r() * TAU, d = rr * (1.2 + r() * .6), z = 1 + r() * 2.4; g.fillStyle = hsla(L(c, .55), .5); g.beginPath(); g.arc(x + Math.cos(t) * d, y + Math.sin(t) * d, z, 0, TAU); g.fill() } /* the droplets thrown off */
    }
  } },
  // Calculator: a prism grid, cells of glass in the colours a prism splits light into, thickest in two corners
  prism: { hues: a => [a, [190, .85], [330, .8]], draw(g, w, h, P, r, soft) {
    const cell = 18, gap = 4, st = cell + gap
    for (let y = 0; y < h; y += st) for (let x = 0; x < w; x += st) {
      const cx = x + cell / 2, cy = y + cell / 2, e1 = 1 - Math.hypot((cx - w) / (w * .8), cy / (h * .45)), e2 = 1 - Math.hypot(cx / (w * .8), (cy - h) / (h * .42)), e = Math.max(e1, e2)
      if (e <= 0) continue; const k = (cx / w + (1 - cy / h)) / 2, hue = 190 + 150 * k + (e2 > e1 ? 60 : 0), a = e ** 1.3 * (soft ? .8 : .42) * (.55 + .45 * r())
      g.fillStyle = hsla([hue, .82, .62], a); g.beginPath(); g.roundRect(x + 1, y + 1, cell, cell, 4); g.fill()
      if (!soft && a > .12) { g.strokeStyle = hsla([hue, .6, .88], a * 1.4); g.lineWidth = .8; g.beginPath(); g.moveTo(x + 3, y + 1.5); g.lineTo(x + cell - 1, y + 1.5); g.stroke() } /* each cell's lit top edge */
    }
    if (soft) return
    const bx = w * .62, by = -6, spread = .26; for (let k = 0; k < 6; k++) { const a = Math.PI * (.66 + k * spread / 6), hue = 0 + k * 52; g.strokeStyle = lin(g, bx, by, bx + Math.cos(a) * w * .6, by + Math.sin(a) * w * .6, [[0, [hue, .9, .72], .75], [1, [hue, .9, .7], 0]]); g.lineWidth = 2.6; g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.cos(a) * w * .6, by + Math.sin(a) * w * .6); g.stroke() } /* the light split into its colours */
  } },
  // Clock: rings round a dial in a corner, broken into arcs, one of them ticked like a clock's face
  rings: { hues: a => [a, [36, .9], [200, .75]], draw(g, w, h, P, r, soft) {
    for (const [cx, cy, n, R0] of [[w * .96, h * .04, 8, 40], [w * .02, h * .98, 5, 30]]) {
      let R = R0
      for (let i = 0; i < n; i++) {
        const c = P[i % 3], fall = 1 - i / (n + 1), wdt = i % 3 === 1 ? 7 : 2.2, segs = 1 + Math.floor(r() * 3)
        for (let sgm = 0; sgm < segs; sgm++) { const a0 = r() * TAU, len = TAU * (.2 + r() * .5); g.beginPath(); g.arc(cx, cy, R, a0, a0 + len); g.lineCap = 'round'; g.lineWidth = wdt * (soft ? 2 : 1); g.strokeStyle = hsla(L(c, .66), fall * (soft ? .7 : .58)); g.stroke() }
        if (!soft && i === 2) for (let t = 0; t < 60; t++) { const a = t / 60 * TAU, l = t % 5 ? 4 : 9; g.strokeStyle = hsla(L(P[1], .84), fall * (t % 5 ? .35 : .7)); g.lineWidth = t % 5 ? .8 : 1.4; g.beginPath(); g.moveTo(cx + Math.cos(a) * (R + 6), cy + Math.sin(a) * (R + 6)); g.lineTo(cx + Math.cos(a) * (R + 6 + l), cy + Math.sin(a) * (R + 6 + l)); g.stroke() } /* the minutes */
        R += 18 + i * 7 + r() * 10
      }
      g.lineCap = 'butt'
    }
  } },
  // Sticky notes: paper fibres, fine curled strands in warm paper colours, thicker toward the edges, over a soft wash
  fibres: { hues: a => [[44, .9], [30, .75], [52, .55], a], draw(g, w, h, P, r, soft) {
    if (soft) { for (const [x, y, c, s] of [[w, 0, P[0], .6], [0, h, P[1], .55], [w * .1, 0, P[2], .3]]) { g.fillStyle = rad(g, x, y, 0, Math.max(w, h) * s, [[0, L(c, .6), .8], [1, L(c, .6), 0]]); g.fillRect(0, 0, w, h) } return }
    const n = Math.round(w * h / 1000); g.lineCap = 'round'
    for (let i = 0; i < n; i++) {
      const [x, y] = nearEdge(r, w, h, 2), e = edgeness(x, y, w, h), a = r() * TAU, l = 10 + r() * 34, bend = (r() - .5) * 1.4, c = P[Math.floor(r() * 3)]
      g.strokeStyle = hsla(L(c, .62 + r() * .24), (.24 + r() * .4) * (.35 + .65 * e)); g.lineWidth = .6 + r() * .9
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + bend) * l * .6, y + Math.sin(a + bend) * l * .6, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke()
    }
    g.lineCap = 'butt'
  } },
  // Camera: a lens's iris in a corner, its blades turned into a many-sided opening, and the flare a lens throws across the glass
  iris: { hues: a => [[212, .5], [32, .92], [178, .72], a], draw(g, w, h, P, r, soft) {
    const cx = w * .9, cy = h * .86, R = Math.min(w, h) * .34, n = 9, open = R * .42, turn = r() * TAU
    for (let i = 0; i < n; i++) {
      const a = turn + i / n * TAU, b = a + TAU / n, p0 = [cx + Math.cos(a) * open, cy + Math.sin(a) * open], p1 = [cx + Math.cos(b) * open, cy + Math.sin(b) * open], p2 = [cx + Math.cos(b + .5) * R, cy + Math.sin(b + .5) * R], p3 = [cx + Math.cos(a + .35) * R, cy + Math.sin(a + .35) * R]
      g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.quadraticCurveTo(cx + Math.cos(b + .2) * R * .8, cy + Math.sin(b + .2) * R * .8, ...p2); g.arc(cx, cy, R, b + .5, a + .35, true); g.closePath()
      g.fillStyle = lin(g, p0[0], p0[1], p2[0], p2[1], [[0, L(P[0], .72), soft ? .35 : .3], [1, L(P[0], .3), soft ? .25 : .16]]); g.fill()
      if (!soft) { g.strokeStyle = hsla(L(P[0], .9), .55); g.lineWidth = 1; g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.stroke(); g.strokeStyle = hsla(L(P[0], .8), .18); g.beginPath(); g.moveTo(...p1); g.quadraticCurveTo(cx + Math.cos(b + .2) * R * .8, cy + Math.sin(b + .2) * R * .8, ...p2); g.stroke() }
    }
    if (!soft) { g.strokeStyle = hsla(L(P[0], .86), .35); g.lineWidth = 1.2; g.beginPath(); g.arc(cx, cy, R + 8, 0, TAU); g.stroke(); for (let t = 0; t < 48; t++) { const a = t / 48 * TAU; g.strokeStyle = hsla(L(P[0], .86), t % 4 ? .18 : .4); g.lineWidth = .8; g.beginPath(); g.moveTo(cx + Math.cos(a) * (R + 12), cy + Math.sin(a) * (R + 12)); g.lineTo(cx + Math.cos(a) * (R + (t % 4 ? 16 : 20)), cy + Math.sin(a) * (R + (t % 4 ? 16 : 20))); g.stroke() } } /* the barrel's ring and its marks */
    for (const [t, z, c] of [[.34, .09, P[1]], [.52, .05, P[2]], [.66, .13, P[1]], [.8, .035, P[3] ?? P[2]], [.9, .07, P[2]]]) { /* the flare, along the line from the lens through the middle */
      const x = cx + (w * .5 - cx) * t * 2, y = cy + (h * .5 - cy) * t * 2, rr = Math.min(w, h) * z
      g.fillStyle = rad(g, x, y, rr * .2, rr, [[0, L(c, .7), soft ? .25 : .06], [.85, L(c, .66), soft ? .3 : .16], [1, L(c, .7), 0]]); g.beginPath(); for (let k = 0; k <= 6; k++) { const a = k / 6 * TAU + turn; k ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) } g.fill()
    }
  } },
  // Photos: bokeh, soft discs of out-of-focus light, brighter at their rims, gathered at the corners
  bokeh: { hues: a => [[332, .72], [36, .9], [192, .72], [268, .6], a], draw(g, w, h, P, r, soft) {
    const n = Math.round(12 + w * h / 26000)
    for (let i = 0; i < n; i++) {
      const [x, y] = nearEdge(r, w, h, 1.4), e = edgeness(x, y, w, h), z = (8 + r() ** 2 * 60) * (.5 + e * .7), c = P[Math.floor(r() * P.length)], a = (.1 + r() * .14) * (.35 + e * .65)
      g.fillStyle = rad(g, x, y, 0, z, [[0, L(c, .66), soft ? a * 2 : a * .7], [.82, L(c, .64), soft ? a * 2 : a], [.97, L(c, .76), soft ? a * 2.2 : a * 1.9], [1, L(c, .7), 0]]); g.beginPath(); g.arc(x, y, z, 0, TAU); g.fill()
    }
  } },
  // Music: waveform ribbons, bands that swell and pinch the way a song's waveform does, with light along their crests and a few fine traces
  waves: { hues: a => [[322, .82], [266, .72], [190, .84], a], draw(g, w, h, P, r, soft) {
    for (const [base, amp, c, top] of [[.86, .07, P[0], false], [.9, .05, P[1], false], [.8, .035, P[2], false], [.1, .04, P[1], true]]) {
      const f = .018 + r() * .02, fe = .004 + r() * .004, p1 = r() * TAU, p2 = r() * TAU, y0 = x => h * base + h * .02 * Math.sin(x * .006 + p2), A = x => h * amp * (.25 + .75 * Math.abs(Math.sin(x * fe + p1))) * (.6 + .4 * Math.sin(x * f * 3.1 + p2) ** 2)
      const up = [], dn = []; for (let x = -10; x <= w + 10; x += soft ? 8 : 3) { const s = Math.sin(x * f + p1) * .25 + .75; up.push([x, y0(x) - A(x) * s]); dn.push([x, y0(x) + A(x) * s * (top ? .6 : 1)]) }
      g.beginPath(); up.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); for (const p of dn.reverse()) g.lineTo(...p); g.closePath()
      g.fillStyle = lin(g, 0, 0, w, 0, [[0, L(c, .5), 0], [.25, L(c, .58), soft ? .45 : .3], [.6, L(c, .66), soft ? .5 : .36], [1, L(c, .5), .05]]); g.fill()
      if (!soft) { g.beginPath(); up.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.strokeStyle = lin(g, 0, 0, w, 0, [[0, L(c, .88), 0], [.5, L(c, .88), .6], [1, L(c, .88), .1]]); g.lineWidth = 1; g.stroke() } /* light along the crest */
    }
    if (soft) return
    for (let k = 0; k < 3; k++) { const c = P[k], f = .02 + k * .011, ph = r() * TAU, yb = h * (.7 + k * .04); g.beginPath(); for (let x = 0; x <= w; x += 3) { const y = yb + Math.sin(x * f + ph) * h * .03 * Math.sin(x / w * Math.PI); x ? g.lineTo(x, y) : g.moveTo(x, y) } g.strokeStyle = lin(g, 0, 0, w, 0, [[0, L(c, .8), 0], [.5, L(c, .8), .34], [1, L(c, .8), 0]]); g.lineWidth = .8; g.stroke() } /* fine traces, as on a scope */
  } },
  // Videos: film grain through the glass, warm light leaks in two corners, and a strip of film with its sprocket holes down one side
  grain: { hues: a => [[24, .92], [6, .82], [44, .9], a], draw(g, w, h, P, r, soft) {
    for (const [x, y, c, s] of [[w * 1.02, -h * .04, P[0], .55], [w * .98, h * .1, P[2], .3], [-w * .02, h * 1.04, P[1], .5]]) { g.fillStyle = rad(g, x, y, 0, Math.max(w, h) * s, [[0, L(c, .62), soft ? .7 : .22], [.5, L(c, .55), soft ? .3 : .08], [1, L(c, .5), 0]]); g.fillRect(0, 0, w, h) }
    if (soft) return
    const sx = 10, hw = 9, hh = 6, gap = 16; g.fillStyle = hsla(L(P[0], .5), .1); g.fillRect(sx - 4, 0, hw + 8, h) /* the strip, and its holes lit at their edges */
    for (let y = 6; y < h; y += gap) { const a = .35 * (1 - Math.abs(y / h - .5) * 1.2); if (a <= 0) continue; g.strokeStyle = hsla(L(P[2], .85), a); g.lineWidth = .9; g.beginPath(); g.roundRect(sx, y, hw, hh, 1.6); g.stroke() }
    const t = document.createElement('canvas'); t.width = t.height = 128; const tg = t.getContext('2d'), im = tg.createImageData(128, 128), D = im.data /* the grain: a small tile of it, repeated */
    for (let i = 0; i < D.length; i += 4) { const on = r() > .93, l = r() > .25 ? 255 : 0; D[i] = D[i + 1] = D[i + 2] = l; D[i + 3] = on ? Math.round((l ? 18 : 10) + r() * (l ? 40 : 18)) : 0 }
    tg.putImageData(im, 0, 0); g.fillStyle = g.createPattern(t, 'repeat'); g.fillRect(0, 0, w, h)
  } },
  // Sound recorder: a level meter, rounded bars rising along the foot, lit at their tops, and a fainter row in the top corner
  bars: { hues: a => [[4, .84], [28, .9], [346, .72], a], draw(g, w, h, P, r, soft) {
    for (const [y0, x0, x1, H, up] of [[h - 10, 0, w, h * .22, true], [10, w * .55, w, h * .1, false]]) {
      const bw = 6, gap = 4, n = Math.floor((x1 - x0) / (bw + gap)), p = r() * TAU
      for (let i = 0; i < n; i++) {
        const x = x0 + i * (bw + gap), t = i / n, env = Math.sin(Math.PI * t) ** .6 * (.35 + .65 * Math.abs(Math.sin(t * 7 + p) * Math.sin(t * 3.3 + p * 2))), hh = Math.max(3, H * env * (.5 + .5 * r())), c = t < .5 ? P[0] : P[1]
        const yT = up ? y0 - hh : y0, a = .2 + .3 * env
        g.fillStyle = lin(g, 0, up ? y0 : y0, 0, up ? y0 - hh : y0 + hh, [[0, L(c, .45), soft ? a * 1.6 : a * .6], [1, L(c, .64), soft ? a * 1.8 : a * 1.2]]); g.beginPath(); g.roundRect(x, yT, bw, hh, 3); g.fill()
        if (!soft) { g.fillStyle = hsla(L(c, .86), a * 1.4); g.fillRect(x + 1, up ? yT : yT + hh - 1.2, bw - 2, 1.2) } /* the level's lit top */
      }
    }
  } },
}
export const motifs = () => ['marble', ...Object.keys(MOTIFS)]
/** a motif's colours for an accent (#rrggbb): the look's own accent, or an app's */
export function motifHues(motif, accent = '#609cff') {
  if (motif === 'marble') return marbleHues(accent)
  const [h, s] = hsl(okHex(accent)), a = [h, Math.max(.55, Math.min(.9, s))]; return (MOTIFS[motif] ?? MOTIFS.ripples).hues(a)
}

/** a motif painted onto a canvas for a w x h panel (page pixels), in its colours (hues, or accent), clear at its edges (edge px; top: more
    room clear at the top, under a title bar) and, for a round panel, inside its corners (radius). Returns how long it took, in ms */
export function paintGlass(cv, w, h, motif, { accent, hues, seed = 7, edge = 22, top = 0, radius = 0 } = {}) {
  if (motif === 'marble') return paintMarble(cv, w, h, hues ?? marbleHues(accent), { seed, top: top || 40 })
  const t0 = performance.now(), d = Math.min(1.5, Math.max(1, devicePixelRatio || 1)), W = Math.max(1, Math.round(w * d)), H = Math.max(1, Math.round(h * d)), M = MOTIFS[motif] ?? MOTIFS.ripples, P = hues ?? motifHues(motif, accent)
  if (cv.width !== W) cv.width = W; if (cv.height !== H) cv.height = H
  const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, W, H)
  const k = 1 / 10, sm = document.createElement('canvas'); sm.width = Math.max(1, Math.round(w * k)); sm.height = Math.max(1, Math.round(h * k)); const sg = sm.getContext('2d'); sg.scale(k, k); M.draw(sg, w, h, P, rnd(seed), true) /* the glow: drawn small, stretched back up */
  g.globalAlpha = .6; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(sm, 0, 0, W, H); g.globalAlpha = 1
  g.setTransform(d, 0, 0, d, 0, 0); M.draw(g, w, h, P, rnd(seed), false); g.setTransform(1, 0, 0, 1, 0, 0)
  const cut = (x0, y0, x1, y1) => { const f = g.createLinearGradient(x0, y0, x1, y1); f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(1, '#000'); g.fillStyle = f; g.fillRect(0, 0, W, H) }
  g.globalCompositeOperation = 'destination-in'; const e = edge * d; if (e > 0) { cut(0, 0, e, 0); cut(W, 0, W - e, 0); cut(0, H, 0, H - e); cut(0, 0, 0, Math.max(e, top * d)) }
  if (radius > 0) { g.fillStyle = '#000'; g.beginPath(); g.roundRect(0, 0, W, H, radius * d); g.fill() } /* inside its round corners */
  g.globalCompositeOperation = 'source-over'
  return performance.now() - t0
}

// ---- the layer: glassLayer(host, motif, o) puts the motif behind everything in host (a panel that stands on its own: fixed or absolute,
// with a z-index, so the layer's z-index of -1 sits above its tint and under its contents without touching them). It paints when the
// panel first has a size, and again (a moment after it settles) when its size or the accent changes; never while hidden. o:
//   accent()  the accent as #rrggbb (default: the host's --e3, else --ga); hues: fixed colours instead
//   size()    [w, h] to paint before the panel is ever shown (so the first opening has it ready); default: none, painted on first show
//   seed, edge, top, radius: as paintGlass; opacity: how strong it shows (default .62, Files' own); tilt: false to never turn it;
//   pointer: where to hear the hand (default the host; a window's glass that lies under its app hears the whole page)
// Returns { el, paint(force), clone(to), ms }: clone(to) copies what is painted into a copy of the panel (a parked twin, an afterimage:
// a canvas copied with cloneNode is blank)
const calm = () => { const B = document.body.classList; return B.contains('lessmotion') || !!window.__ws?.prefs?.calm || (B.contains('still') && !B.contains('awake3d')) || matchMedia('(prefers-reduced-motion:reduce)').matches }
let sheetIn = false
const sheet = () => { if (sheetIn || typeof document === 'undefined') return; sheetIn = true; const href = new URL('./glassart.css', import.meta.url).href; if (!document.querySelector(`link[href="${href}"]`)) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.append(l) } }
export function glassLayer(host, motif, o = {}) {
  sheet()
  const cv = document.createElement('canvas'), sheen = document.createElement('i'), layer = document.createElement('div')
  cv.className = 'gxa-art'; sheen.className = 'gxa-sheen'; layer.className = 'gxa gxa-' + motif; layer.setAttribute('aria-hidden', 'true'); layer.append(cv, sheen)
  if (o.opacity != null) layer.style.setProperty('--gxa-o', String(o.opacity))
  host.classList.add('gx', 'gx-' + motif); host.prepend(layer)
  const L = { el: layer, ms: 0, key: '', painted: false }
  const accent = () => { if (o.accent) return toHex(o.accent()) || '#609cff'; const cs = getComputedStyle(host); return toHex(cs.getPropertyValue('--e3')) || toHex(cs.getPropertyValue('--ga')) || '#609cff' }
  function paintAt(w, h, a) { const key = Math.round(w) + 'x' + Math.round(h) + '|' + a; if (key === L.key) return false; L.key = key; L.ms = paintGlass(cv, w, h, motif, { accent: a, hues: o.hues, seed: o.seed ?? 7, edge: o.edge ?? 22, top: o.top ?? 0, radius: o.radius ?? 0 }); L.painted = true; (window.__glass ??= {})[motif] = +L.ms.toFixed(2) /* for checks: each motif's last paint, in ms */; return true }
  let t = 0
  L.paint = force => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return false; if (force) L.key = ''; return paintAt(w, h, accent()) }
  const ro = new ResizeObserver(() => {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return
    if (!L.painted) { paintAt(w, h, accent()); return } /* the first time it shows with nothing painted: now, before the frame is drawn */
    clearTimeout(t); t = setTimeout(() => { if (host.clientWidth) paintAt(host.clientWidth, host.clientHeight, accent()) }, 180) /* a new size: stretched for a moment (the GPU scales it), then painted for it once it settles */
  })
  ro.observe(host)
  if (o.size) (window.requestIdleCallback ?? (f => setTimeout(f, 60)))(() => { if (L.painted) return; const [w, h] = o.size(); if (w > 0 && h > 0) paintAt(w, h, accent()) }, { timeout: 1500 }) /* ready before it is first opened */
  L.clone = to => { const c = to?.querySelector?.(':scope > .gxa > .gxa-art'); if (!c || !L.painted) return; c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0) }
  // turned in the light by the hand: while the pointer moves over the panel the motif shifts and turns a little, on a spring, then stops
  // (never while a button is held: a drag has the frames; never with Less motion). The spring is the compositor's (a CSS transition with a
  // spring's curve, glassart.css .gxa-art): the page only says where to go, at most every 70 ms, and never runs a frame loop of its own,
  // so a busy panel (rows lighting under the hand) keeps its frames
  if (o.tilt !== false) {
    const T = { x: 0, y: 0, t: 0, r: null, set: false }
    const apply = () => { T.t = 0; cv.style.transform = T.x || T.y ? `translate3d(${(T.x * 9).toFixed(1)}px,${(T.y * 6).toFixed(1)}px,0) rotate(${(T.x * .9).toFixed(2)}deg)` : '' }
    const to = (x, y) => { if (calm()) return; T.x = x; T.y = y; if (!T.t) T.t = setTimeout(apply, 70) }
    const over = o.pointer ?? host /* where the hand is heard: the panel, or (a window's glass, under the app) the whole page */
    over.addEventListener('pointerenter', () => { T.r = null }, { passive: true })
    over.addEventListener('pointermove', e => { if (e.buttons || calm()) return; const r = T.r ??= host.getBoundingClientRect(); if (!r.width) return; to(Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width * 2 - 1)), Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height * 2 - 1))) }, { passive: true }) /* its box read once as the pointer comes in, never on every move */
    over.addEventListener('pointerleave', () => { T.r = null; to(0, 0) }, { passive: true })
    L.rest = () => { clearTimeout(T.t); T.t = 0; T.x = T.y = 0; cv.style.transform = '' }
  } else L.rest = () => {}
  host.addEventListener('scroll', () => { layer.style.translate = `0 ${host.scrollTop}px` }, { passive: true }) /* a panel that scrolls keeps its glass where it is */
  return L
}
