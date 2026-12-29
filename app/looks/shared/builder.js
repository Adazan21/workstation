// Tiffany building the desktop in front of you (setup.js): a stream of small glowing cubes leaves her ring, flies in arcs to a part's real place on
// screen, outlines it, fills it in as a grid of blocks, and dissolves into light as the real part solidifies underneath. One 2D canvas over the
// desktop, drawing only while cubes fly, plus quiet synthesized sound: a whoosh as a stream leaves, glassy ticks as blocks lock, a warm chord as a part settles.
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, rnd = Math.random
/// origin(): where the ring is on screen [x, y]; sound(): { ac, quiet } or null; pulse(): the ring brightens as a stream leaves
export function builder({ origin, sound = () => null, pulse = () => {} }) {
  let cv = null, g = null, raf = 0, dpr = 1, W = 0, H = 0, nextAt = 0, waves = []; const parts = [], stat = { frames: 0, ms: 0, cubes: 0 }
  const now = () => performance.now() / 1000
  function ensure() {
    if (!cv) { cv = document.createElement('canvas'); cv.className = 'su-build'; cv.setAttribute('aria-hidden', 'true'); cv.__stat = stat; g = cv.getContext('2d') }
    if (!cv.isConnected) document.body.append(cv); dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight
    const w = Math.round(W * dpr), h = Math.round(H * dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h } cv.hidden = false
  }
  // ---- sound: one quiet bus through a limiter, ducked under her voice
  let bus = null, noise = null, tickAt = 0
  function out() {
    const s = sound(); if (!s?.ac || s.ac.state === 'closed') return null; const ac = s.ac
    if (!bus || bus.ac !== ac) { const gain = ac.createGain(), lim = ac.createDynamicsCompressor(), master = ac.createGain(); lim.threshold.value = -20; lim.knee.value = 4; lim.ratio.value = 12; lim.attack.value = .003; lim.release.value = .2; master.gain.value = .2; gain.connect(lim); lim.connect(master); master.connect(ac.destination); bus = { ac, gain }
      noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1 }
    bus.gain.gain.setTargetAtTime(s.quiet?.() ? .32 : 1, ac.currentTime, .08); return ac
  }
  const pan = (ac, x) => { const p = ac.createStereoPanner(); p.pan.value = cl((x / W) * 2 - 1, -1, 1) * .6; p.connect(bus.gain); return p }
  function whoosh(x, len = .7) { const ac = out(); if (!ac) return; const t = ac.currentTime, src = ac.createBufferSource(), bp = ac.createBiquadFilter(), v = ac.createGain(); src.buffer = noise; src.loop = true; bp.type = 'bandpass'; bp.Q.value = 1.1; bp.frequency.setValueAtTime(420, t); bp.frequency.exponentialRampToValueAtTime(2600, t + len * .75); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(.55, t + .07); v.gain.exponentialRampToValueAtTime(.001, t + len); src.connect(bp); bp.connect(v); v.connect(pan(ac, x)); src.start(t); src.stop(t + len + .05) }
  function tick(x) { const n = performance.now(); if (n - tickAt < 32 || rnd() < .35) return; tickAt = n; const ac = out(); if (!ac) return; const t = ac.currentTime, o = ac.createOscillator(), v = ac.createGain(); o.type = 'triangle'; o.frequency.value = 2200 + rnd() * 1400; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(.07, t + .004); v.gain.exponentialRampToValueAtTime(.0008, t + .06); o.connect(v); v.connect(pan(ac, x)); o.start(t); o.stop(t + .08) }
  function settle(x, big = 0) { const ac = out(); if (!ac) return; const t = ac.currentTime, lp = ac.createBiquadFilter(), v = ac.createGain(); lp.type = 'lowpass'; lp.frequency.value = 1100; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(.16 + big * .05, t + .06); v.gain.exponentialRampToValueAtTime(.001, t + 1.5); lp.connect(v); v.connect(pan(ac, x))
    for (const f of [130.81, 196, 261.63, 329.63]) { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f * (1 + (rnd() - .5) * .004); o.connect(lp); o.start(t); o.stop(t + 1.6) } }
  /// a connection landed: a rising glassy arpeggio and a warm chord
  function reward(x = W / 2) { const ac = out(); if (!ac) return; const t = ac.currentTime; [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => { const o = ac.createOscillator(), v = ac.createGain(), at = t + i * .075; o.type = 'triangle'; o.frequency.value = f; v.gain.setValueAtTime(0, at); v.gain.linearRampToValueAtTime(.09, at + .008); v.gain.exponentialRampToValueAtTime(.0008, at + .5); o.connect(v); v.connect(pan(ac, x)); o.start(at); o.stop(at + .55) }); setTimeout(() => settle(x, 1), 330) }
  // ---- a part: its rect becomes a grid; the border cells are flown first, then the inside sweeps in
  function part(el, { done, after = 0 } = {}) {
    const r = el?.getBoundingClientRect?.(); if (!r || r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight) { done?.(); return Promise.resolve() }
    ensure(); const t = now(), area = r.width * r.height, big = cl(area / (W * H * .22)), D = .9 + .5 * big, N = Math.round(cl(120 + area / 900, 120, 400))
    let s = Math.sqrt(area / N), cols = Math.max(2, Math.round(r.width / s)), rows = Math.max(1, Math.round(r.height / s)); while (cols * rows > 400) { s *= 1.08; cols = Math.max(2, Math.round(r.width / s)); rows = Math.max(1, Math.round(r.height / s)) }
    const cw = r.width / cols, ch = r.height / rows, o = origin(), start = Math.max(t + after, nextAt), edge = [], inner = []
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) (i === 0 || j === 0 || i === cols - 1 || j === rows - 1 ? edge : inner).push([r.left + (i + .5) * cw, r.top + (j + .5) * ch, i, j])
    const per = ([x, y, i, j]) => j === 0 ? i : i === cols - 1 ? cols + j : j === rows - 1 ? cols + rows + (cols - i) : 2 * cols + rows + (rows - j) /* round the outline */
    const near = edge.reduce((b, c) => Math.hypot(c[0] - o[0], c[1] - o[1]) < Math.hypot(b[0] - o[0], b[1] - o[1]) ? c : b, edge[0]), P = 2 * (cols + rows), p0 = per(near)
    edge.sort((a, b) => ((per(a) - p0 + P) % P) - ((per(b) - p0 + P) % P)); inner.sort((a, b) => Math.hypot(a[0] - near[0], a[1] - near[1]) - Math.hypot(b[0] - near[0], b[1] - near[1]))
    const cubes = [...edge.map((c, k) => [c, k / edge.length * .3 * D]), ...inner.map((c, k) => [c, .2 * D + k / Math.max(1, inner.length) * .36 * D])].map(([[x, y], at]) => { const sx = o[0] + (rnd() - .5) * 30, sy = o[1] + (rnd() - .5) * 30, mx = (sx + x) / 2, my = (sy + y) / 2, dx = x - sx, dy = y - sy, L = Math.hypot(dx, dy) || 1, bend = (rnd() - .5) * .5 * L, lift = -.22 * L
      return { sx, sy, cx: mx - dy / L * bend, cy: my + dx / L * bend + lift, x, y, at: start + at, f: .36 * D + rnd() * .12, locked: false } })
    nextAt = start + D * .55; stat.cubes += cubes.length
    return new Promise(res => { parts.push({ el, r, D, start, cubes, size: Math.min(cw, ch), done, res, solid: false, left: false, big, x: r.left + r.width / 2 }); go() })
  }
  /// the finale: a wave of light out of the ring across the desktop, and every built part's outline shimmers as it passes
  function wave(els) {
    ensure(); const o = origin(), t = now() + .1, rects = els.map(e => e.getBoundingClientRect()).filter(r => r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < H), pts = []
    for (const r of rects) { const L = 2 * (r.width + r.height), n = Math.min(60, Math.max(10, Math.round(L / 26))); for (let k = 0; k < n; k++) { let d = k / n * L, x, y; if (d < r.width) { x = r.left + d; y = r.top } else if ((d -= r.width) < r.height) { x = r.right; y = r.top + d } else if ((d -= r.height) < r.width) { x = r.right - d; y = r.bottom } else { x = r.left; y = r.bottom - (d - r.width) } pts.push([x, y, Math.hypot(x - o[0], y - o[1])]) } }
    waves.push({ o, t, pts, R: Math.hypot(Math.max(o[0], W - o[0]), Math.max(o[1], H - o[1])) }); whoosh(o[0], 1.1); setTimeout(() => settle(o[0], 1), 700); try { pulse() } catch {} go()
  }
  const go = () => { if (!raf) raf = requestAnimationFrame(frame) }
  function face(x, y, s, a, k, tilt) { /* a cube: a glow behind, its face, and a lighter top leaning a little, like seeing it from slightly below */
    g.globalAlpha = a * .16; g.fillRect(x - s, y - s, s * 2, s * 2); g.globalAlpha = a; g.fillRect(x - s / 2, y - s / 2, s, s)
    if (s > 2.5) { g.globalAlpha = a * (.5 + k * .4); g.beginPath(); g.moveTo(x - s / 2, y - s / 2); g.lineTo(x + s / 2, y - s / 2); g.lineTo(x + s / 2 + tilt, y - s / 2 - s * .28); g.lineTo(x - s / 2 + tilt, y - s / 2 - s * .28); g.closePath(); g.fill() } }
  function frame() {
    raf = 0; const p0 = performance.now(), t = now(); if (!cv) return; ensure(); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; let live = false
    for (const p of parts) {
      if (t < p.start) { live = true; continue } if (!p.left) { p.left = true; whoosh(p.x, .55 + p.big * .3); try { pulse() } catch {} }
      const ts = p.start + p.D * .78, gone = cl((t - ts) / .32), S = p.size * .8
      if (!p.solid && t >= ts) { p.solid = true; try { p.done?.() } catch {} settle(p.x, p.big) }
      for (const c of p.cubes) {
        if (t < c.at) continue; const u = cl((t - c.at) / c.f), e = 1 - (1 - u) ** 3, q = 1 - e, bx = q * q * c.sx + 2 * q * e * c.cx + e * e * c.x, by = q * q * c.sy + 2 * q * e * c.cy + e * e * c.y
        if (u >= 1 && !c.locked) { c.locked = true; c.flash = t; tick(c.x) }
        const fl = c.locked ? Math.max(0, 1 - (t - c.flash) / .18) : 0, sz = (u < 1 ? S * (.45 + .25 * e) : S * (1 + gone * .5)) , a = (u < 1 ? .55 + .45 * e : .75) * (1 - gone) + fl * .4
        g.fillStyle = fl > .3 || gone > .2 ? '#d8ecff' : '#5b9bff'
        if (u < 1) for (const [back, ta] of [[.07, .3], [.035, .5]]) { const v = cl(u - back / c.f), w = 1 - (1 - v) ** 3, z = 1 - w; face(z * z * c.sx + 2 * z * w * c.cx + w * w * c.x, z * z * c.sy + 2 * z * w * c.cy + w * w * c.y, sz * .8, a * ta, 0, 0) } /* a trail */
        face(bx, by, sz, a, fl, (c.x - c.sx) > 0 ? sz * .18 : -sz * .18)
      }
      if (gone < 1) live = true; else if (!p.ended) { p.ended = true; p.res() }
    }
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].ended) parts.splice(i, 1)
    for (const w of waves) { const k = (t - w.t) / 1.3; if (k > 1.5) { w.end = true; continue } live = true; if (k < 0) continue; const R = k * w.R; g.fillStyle = '#9cc8ff'
      for (let i = 0; i < 90; i++) { const a = i / 90 * Math.PI * 2; face(w.o[0] + Math.cos(a) * R, w.o[1] + Math.sin(a) * R * .8, 5, cl(1 - k) * .7, 0, 0) }
      g.fillStyle = '#d8ecff'; for (const [x, y, d] of w.pts) { const b = Math.exp(-(((d - R) / 90) ** 2)); if (b > .02) face(x, y, 4, b * .9, b, 0) } }
    waves = waves.filter(w => !w.end); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'
    stat.frames++; stat.ms += performance.now() - p0
    if (live) go(); else { g.clearRect(0, 0, W, H); cv.hidden = true; nextAt = 0 } /* nothing flying: the canvas sleeps */
  }
  return {
    part, wave, reward, stat, busy: () => parts.length > 0 || waves.length > 0,
    /// everything stops: flights end where they are (their parts show), the canvas goes
    stop() { cancelAnimationFrame(raf); raf = 0; for (const p of parts.splice(0)) { try { if (!p.solid) p.done?.() } catch {} p.res() } waves = []; nextAt = 0; cv?.remove(); cv = null; g = null; bus = null },
  }
}

/// the same small celebration outside the setup (Settings, Connections): its own quiet sound, made when first needed
let solo = null
export function cheer() { try { const ac = solo?.ac ?? new (window.AudioContext)(); if (ac.state === 'suspended') ac.resume(); solo ??= builder({ origin: () => [innerWidth / 2, innerHeight / 2], sound: () => ({ ac, quiet: () => false }) }); solo.ac = ac; solo.reward(); window.__look?.pulse?.(); window.__look?.pulse?.() } catch {} }
