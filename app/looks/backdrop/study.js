// Looks at a picture once and works out where the camera should go for each part, its colour, how dark to make it, and a rough depth.
const W = 96, H = 54, hex = c => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')
const blur = (a, r) => { const go = (s, dx, dy) => { const o = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let t = 0, n = 0; for (let i = -r; i <= r; i++) { const X = x + i * dx, Y = y + i * dy; if (X >= 0 && Y >= 0 && X < W && Y < H) { t += s[Y * W + X]; n++ } } o[y * W + x] = t / n } return o }; return go(go(a, 1, 0), 0, 1) }
const even = a => { let lo = 1e9, hi = -1e9; for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v) } return a.map(v => (v - lo) / (hi - lo || 1)) }
/// PLACE says which column (0 left, 1 middle, 2 right) and height each part's name sits at, so its subject can stand beside it.
export function study(source, PLACE) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, W, H); const px = g.getImageData(0, 0, W, H).data, n = W * H, lum = new Float32Array(n), sat = new Float32Array(n), hue = Array.from({ length: 24 }, () => [0, 0, 0, 0]); let mean = 0
  for (let i = 0; i < n; i++) { const r = px[i * 4] / 255, G = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255, hi = Math.max(r, G, b), lo = Math.min(r, G, b), d = hi - lo; lum[i] = .3 * r + .59 * G + .11 * b; sat[i] = hi ? d / hi : 0; mean += lum[i] / n; if (d > .08) { const h = ((hi === r ? (G - b) / d : hi === G ? 2 + (b - r) / d : 4 + (r - G) / d) + 6) % 6, w = d * hi, q = hue[Math.floor(h * 4) % 24]; q[0] += w; q[1] += r * w; q[2] += G * w; q[3] += b * w } }
  // what stands out: local contrast and colour, unlike its surroundings
  const near = blur(lum, 2), far = blur(lum, 12), satF = blur(sat, 12), stand = even(blur(lum.map((v, i) => Math.abs(near[i] - far[i]) * 1.4 + Math.abs(v - near[i]) * 1.6 + Math.max(0, sat[i] - satF[i]) * .4), 3))
  // the rim of a picture is rarely its subject
  for (let i = 0; i < n; i++) { const x = (i % W + .5) / W, y = ((i / W | 0) + .5) / H, e = Math.min(x, 1 - x, y, 1 - y); stand[i] *= Math.min(1, Math.max(0, (e - .04) / .16)) }
  const left = stand.slice(), spots = []; for (let k = 0; k < 8; k++) { let best = 0; for (let i = 0; i < n; i++) if (left[i] > left[best]) best = i; const x = best % W, y = best / W | 0; if (left[best] < .02) { spots.push({ x: [.2, .5, .8][k % 3], y: [.25, .5, .75][k / 3 | 0], s: 0 }); continue } /* an even picture: spread the views out */ spots.push({ x: (x + .5) / W, y: (y + .5) / H, s: left[best] }); for (let i = 0; i < n; i++) { const d = Math.hypot(i % W - x, ((i / W | 0) - y) * 1.3); left[i] *= 1 - Math.exp(-d * d / 200) } }
  // each part takes the nearest spot still free
  const views = { core: { x: .5, y: .5, zoom: 1.06 } }, ids = Object.keys(PLACE), pairs = ids.flatMap(id => spots.map((s, i) => ({ id, i, d: Math.hypot([.18, .5, .82][PLACE[id][0]] - s.x, PLACE[id][1] + .1 - s.y) }))).sort((a, b) => a.d - b.d), used = new Set()
  for (const { id, i } of pairs) if (!views[id] && !used.has(i)) { used.add(i); views[id] = { x: +spots[i].x.toFixed(3), y: +spots[i].y.toFixed(3), zoom: +(1.55 + .25 * (1 - spots[i].s)).toFixed(2) } }
  const q = hue.reduce((a, b) => b[0] > a[0] ? b : a); let a = q[0] > n * .004 ? [q[1] / q[0], q[2] / q[0], q[3] / q[0]] : [.36, .61, 1]; const top = Math.max(...a); a = a.map(v => Math.min(1, v / top * .95 + .12))
  return { views, accent: hex(a), dim: +Math.min(.5, Math.max(.04, (mean - .22) * .8)).toFixed(2) }
}
/// A guess, used only when no depth picture is given: lower and more detailed is nearer. Smooth, so nothing tears.
export function guess(source) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(source, 0, 0, W, H); const im = g.getImageData(0, 0, W, H), p = im.data, n = W * H, lum = new Float32Array(n); for (let i = 0; i < n; i++) lum[i] = (.3 * p[i * 4] + .59 * p[i * 4 + 1] + .11 * p[i * 4 + 2]) / 255
  const soft = blur(lum, 2), busy = even(blur(lum.map((v, i) => Math.abs(v - soft[i])), 5)), d = even(blur(lum.map((_, i) => .6 * ((i / W | 0) / H) + .4 * busy[i]), 4)); for (let i = 0; i < n; i++) { p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = d[i] * 255; p[i * 4 + 3] = 255 } g.putImageData(im, 0, 0); return c
}
