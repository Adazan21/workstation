/* Liquid glass for the apps' bar (asked for: "a liquid glass that flows, reflecting the colours around it in swirls").
   Under the keys lies a small canvas: each app's own colour (read once from its icon) pools under its key as a soft blob of light, and the
   blobs flow, stretch and swirl round each other like coloured oil in a thick pane. When the keys move (the hand sweeping along them, apps
   coming or going) the swirl is stirred: it turns faster, then slows back to a lazy drift. The accent colour and the song playing join in.
   It is drawn small (a quarter size) and blurred up by the GPU, about 30 frames a second, only while the bar is shown; with Less motion it
   is painted once, still. The window cannot see the desktop behind it, so "what is around it" is the bar's own apps and music. */
const calm = () => { const B = document.body.classList; return B.contains('lessmotion') || !!window.__ws?.prefs?.calm || (B.contains('still') && !B.contains('awake3d')) || matchMedia('(prefers-reduced-motion:reduce)').matches }
const colourCache = new Map()

/* an icon's colour: its pixels averaged, the grey and dark ones counting little, so a blue icon on white gives blue */
function colourOf(url) {
  if (colourCache.has(url)) return colourCache.get(url)
  const p = new Promise(ok => {
    const im = new Image(); im.crossOrigin = 'anonymous'
    im.onload = () => { try {
      const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, 16, 16)
      const d = g.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, b = 0, w = 0
      for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255, mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]), s = mx ? (mx - mn) / mx : 0, k = a * (.08 + s * s) * (mx / 255); r += d[i] * k; gg += d[i + 1] * k; b += d[i + 2] * k; w += k }
      if (!w) return ok(null); const m = Math.max(r, gg, b) / w || 1, lift = 235 / m /* as bright as it can be: it is light, not paint */
      ok([Math.min(255, r / w * lift), Math.min(255, gg / w * lift), Math.min(255, b / w * lift)].map(Math.round))
    } catch { ok(null) } }
    im.onerror = () => ok(null); im.src = url
  })
  colourCache.set(url, p); return p
}
const urlOf = k => { const m = /url\("?([^")]+)"?\)/.exec(k.style.getPropertyValue('--img') || getComputedStyle(k).getPropertyValue('--img') || ''); return m ? m[1] : null }
const hex = s => { const m = /^#?([0-9a-f]{6})$/i.exec((s || '').trim()); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null }

export function liquidGlass(shelf) {
  const cv = document.createElement('canvas'); cv.className = 'lqg'; cv.setAttribute('aria-hidden', 'true'); shelf.prepend(cv)
  /* ripples: rings spreading over the glass's face, sharp (half size, not blurred), above the liquid and under the keys */
  const rc = document.createElement('canvas'); rc.className = 'lqr'; rc.setAttribute('aria-hidden', 'true'); cv.after(rc); const rg = rc.getContext('2d'), rings = [] /* { x (0..1), y (0..1), t0, p } */
  let RW = 0, RH = 0
  const g = cv.getContext('2d'), blobs = [] /* { x (0..1 along the bar), c: [r,g,b], ph, sp } */
  let stir = 0, spin = 0, last = 0, raf = 0, t0 = performance.now(), W = 0, H = 0

  async function palette() {
    const keys = [...shelf.querySelectorAll('.k3')].filter(k => k.offsetParent && !k.hidden), r = shelf.getBoundingClientRect(); if (!r.width) return
    const got = await Promise.all(keys.map(async k => { const u = urlOf(k), kr = k.getBoundingClientRect(); return { x: (kr.left + kr.width / 2 - r.left) / r.width, c: u ? await colourOf(u) : null } }))
    const acc = hex(getComputedStyle(document.body).getPropertyValue('--e3')) || [96, 156, 255], song = hex(window.__pill?.colour?.() ?? '')
    const list = got.filter(b => b.c); if (!list.length) list.push({ x: .3, c: acc }, { x: .7, c: [180, 120, 255] })
    list.push({ x: .08, c: acc }, { x: .92, c: song || acc }) /* the ends catch the accent and the song */
    blobs.length = 0; list.forEach((b, i) => blobs.push({ x: b.x, c: b.c, ph: i * 2.399, sp: .55 + (i % 3) * .18 }))
    paint(performance.now())
  }

  function size() { const w = Math.max(8, Math.round(cv.clientWidth / 4)), h = Math.max(4, Math.round(cv.clientHeight / 4)); if (w !== W || h !== H) { W = cv.width = w; H = cv.height = h } }
  function paint(now) {
    size(); if (!W) return; const t = (now - t0) / 1000
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'
    for (const b of blobs) {
      let push = 0; for (const q of rings) { const age = (now - q.t0) / 1000, front = age * .55, d = Math.abs(b.x - q.x); if (age < 1.6) push += Math.sign(b.x - q.x || 1) * q.p * .05 * Math.exp(-((d - front) ** 2) / .004) * (1 - age / 1.6) } /* a ring passing shoves the colour ahead of it, and it drifts back */
      b.dx = ((b.dx ?? 0) + push) * .94
      /* each pool of colour flows round its own place, pulled round the others by the swirl: an orbit that widens and turns with the stir */
      const a = b.ph + t * b.sp * .6 + spin, rad = .06 + .05 * Math.sin(t * .4 + b.ph) + stir * .04
      const x = (b.x + (b.dx ?? 0) + Math.cos(a) * rad + Math.sin(t * .23 + b.ph * 1.7) * .03) * W, y = H * (.5 + Math.sin(a * 1.3) * .55)
      const rx = W * (.09 + .03 * Math.sin(t * .7 + b.ph)), ry = H * (1.1 + .3 * Math.cos(t * .5 + b.ph))
      g.save(); g.translate(x, y); g.rotate(a * .5); g.scale(rx / ry, 1)
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, ry); const [r, gg, bb] = b.c
      gr.addColorStop(0, `rgba(${r},${gg},${bb},.55)`); gr.addColorStop(.5, `rgba(${r},${gg},${bb},.22)`); gr.addColorStop(1, `rgba(${r},${gg},${bb},0)`)
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, ry, 0, Math.PI * 2); g.fill(); g.restore()
    }
    /* a thin bright ribbon curling through it, the light's own swirl on the liquid's face */
    g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = Math.max(1, H * .12); g.beginPath()
    for (let i = 0; i <= 24; i++) { const u = i / 24, y = H * (.5 + .32 * Math.sin(u * 9 + t * .9 + spin * 1.4) * Math.cos(u * 3 - t * .3)); i ? g.lineTo(u * W, y) : g.moveTo(u * W, y) } g.stroke()
  }
  function ripples(now) {
    const w = Math.max(8, Math.round(rc.clientWidth / 2)), h = Math.max(4, Math.round(rc.clientHeight / 2)); if (w !== RW || h !== RH) { RW = rc.width = w; RH = rc.height = h }
    rg.clearRect(0, 0, RW, RH)
    for (let i = rings.length - 1; i >= 0; i--) {
      const q = rings[i], age = (now - q.t0) / 1000; if (age > 1.6) { rings.splice(i, 1); continue }
      const k = 1 - age / 1.6, r = age * .55 * RW, ry = r * (RH / RW) * 3.2 + age * RH * .6 /* flattened: seen across the pane, not from above */
      for (let j = 0; j < 3; j++) { /* a bright crest with a cool shadow just behind it, then two fainter ones following */
        const rr = r - j * RW * .035; if (rr <= 0) continue; const a = q.p * k * k * (j ? .22 / j : .5), ey = Math.max(1, ry - j * RH * .12)
        rg.strokeStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')'; rg.lineWidth = Math.max(1, (1.6 - j * .4) * (1 + q.p * .4)); rg.beginPath(); rg.ellipse(q.x * RW, q.y * RH, rr, ey, 0, 0, Math.PI * 2); rg.stroke()
        rg.strokeStyle = 'rgba(120,170,255,' + (a * .45).toFixed(3) + ')'; rg.lineWidth = 1; rg.beginPath(); rg.ellipse(q.x * RW, q.y * RH + 1, rr + 1.5, ey + 1, 0, 0, Math.PI * 2); rg.stroke()
      }
    }
    return rings.length > 0
  }
  function frame(now) {
    raf = 0; const dt = Math.min(.1, (now - (last || now)) / 1000); last = now
    spin += dt * (.15 + stir * 2.2); stir *= Math.exp(-dt * 1.4) /* stirred, it turns fast, then settles back to a slow drift */
    if (now - (frame.p || 0) > 31) { frame.p = now; paint(now) } ripples(now) /* the rings every frame: they are what the eye follows */
    if (running()) raf = rings.length ? requestAnimationFrame(frame) : setTimeout(() => { raf = requestAnimationFrame(frame) }, 30) /* only the rings need every frame; the slow flow alone wakes about 30 times a second */
  }
  const running = () => !calm() && !document.hidden && !['barhid', 'barslide', 'barfade'].some(c => document.body.classList.contains(c)) /* still while the bar slides: the slide keeps every frame */ && !!shelf.offsetParent
  const go = () => { if (!raf && running()) { last = 0; raf = requestAnimationFrame(frame) } else if (!running()) paint(performance.now()) }

  /* stirred by the keys moving: the hand's sweep, apps coming or going */
  const api = { stir(v = 1) { stir = Math.min(3, stir + Math.abs(v)); go() }, palette, go,
    /* a ring from a point on the glass (x, y: 0..1 across it), p how hard: a click, an app arriving; the hand moving makes small ones */
    ripple(x, y = .55, p = 1) { if (calm()) return; if (rings.length > 14) rings.shift(); rings.push({ x: Math.max(0, Math.min(1, x)), y, t0: performance.now(), p: Math.min(1.6, p) }); stir = Math.min(3, stir + p * .5); go() },
    at(e, p = 1) { const r = shelf.getBoundingClientRect(); if (r.width) api.ripple((e.clientX - r.left) / r.width, Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)), p) } }
  let keysN = -1; new MutationObserver(() => { const n = shelf.querySelectorAll('.k3:not([hidden])').length; if (n === keysN) return; const first = keysN < 0; keysN = n; if (!first) { api.stir(1.5); api.ripple(.5, .55, 1.2) } /* an app came or went */ clearTimeout(api.pt); api.pt = setTimeout(palette, 120) }).observe(shelf, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] })
  document.addEventListener('visibilitychange', go); new MutationObserver(go).observe(document.body, { attributes: true, attributeFilter: ['class'] })
  addEventListener('resize', () => { clearTimeout(api.rt); api.rt = setTimeout(palette, 200) })
  setTimeout(palette, 300); go()
  return api
}
