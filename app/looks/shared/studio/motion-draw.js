// Motion's one renderer: draws a motion scene at a moment on a 2D canvas. The stage on the screen (motion.js) and every export and still (headless Edge, driven by
// app/studio/motion.mjs) run this same file, so what you see is what you get. It has no imports and touches nothing but the canvas it is given (and, for the length
// of a path, a detached SVG path element), so the engine can put it into its render page as it is, with the word export taken off, and Node can read its numbers.
// A scene: { w, h, dur, bg, layers: [layer] }. A layer: { id, type: text|rect|circle|line|path|image|video|group, parent?, in, out, the values below, keys: { value: [{ t, v, ease }] } }.
export const EASES = ['linear', 'in', 'out', 'inOut', 'spring', 'overshoot', 'bounce', 'hold']
/* every value a layer can have, with its default; the ones in ANIM can have keyframes */
export const DEF = { x: 0, y: 0, scale: 1, sx: 1, sy: 1, rotation: 0, opacity: 1, fill: '#ffffff', stroke: '', strokeW: 0, w: 200, h: 120, r: 60, radius: 0, trim: 1, trimStart: 0, reveal: 1, blur: 0, glow: 0, glowColour: '', value: 1, size: 96, x1: -100, y1: 0, x2: 100, y2: 0, spacing: 0 }
export const ANIM = ['x', 'y', 'scale', 'sx', 'sy', 'rotation', 'opacity', 'fill', 'stroke', 'strokeW', 'w', 'h', 'r', 'radius', 'trim', 'trimStart', 'reveal', 'blur', 'glow', 'glowColour', 'value', 'size', 'spacing']
const PI = Math.PI, clamp = (v, a, b) => Math.min(b, Math.max(a, v))
/** how far along a move is, 0 to 1, for each easing */
export function ease(name, k) {
  k = clamp(k, 0, 1)
  switch (name) {
    case 'linear': return k
    case 'in': return k * k * k
    case 'out': return 1 - Math.pow(1 - k, 3)
    case 'hold': return k < 1 ? 0 : 1
    case 'overshoot': { const c = 1.70158; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2) }
    case 'spring': return k >= 1 ? 1 : 1 - Math.exp(-6.5 * k) * Math.cos(14 * k)
    case 'bounce': { const n = 7.5625, d = 2.75; if (k < 1 / d) return n * k * k; if (k < 2 / d) return n * (k -= 1.5 / d) * k + .75; if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + .9375; return n * (k -= 2.625 / d) * k + .984375 }
    default: return k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
  }
}
/* colours: #rgb, #rrggbb, #rrggbbaa and rgb()/rgba(), mixed in RGB */
const rgba = c => { c = String(c ?? '').trim(); let m; if ((m = /^#([0-9a-f]{3,8})$/i.exec(c))) { let h = m[1]; if (h.length <= 4) h = h.replace(/./g, x => x + x); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1] } if ((m = /^rgba?\(([^)]+)\)/i.exec(c))) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0] || 0, p[1] || 0, p[2] || 0, p[3] ?? 1] } return null }
export const isColour = c => !!rgba(c)
export function mix(a, b, k) { const x = rgba(a), y = rgba(b); if (!x || !y) return k < .5 ? a : b; const v = x.map((n, i) => n + (y[i] - n) * k); return `rgba(${Math.round(v[0])},${Math.round(v[1])},${Math.round(v[2])},${Math.round(v[3] * 1000) / 1000})` }
/** a layer's value at time t: between its keyframes (each key's ease says how it arrives there), else its own value, else the default */
export function valueAt(L, p, t) {
  const ks = L.keys?.[p]; if (!ks?.length) return L[p] ?? DEF[p]
  if (t <= ks[0].t) return ks[0].v; const last = ks[ks.length - 1]; if (t >= last.t) return last.v
  let i = 1; while (i < ks.length && ks[i].t < t) i++; const a = ks[i - 1], b = ks[i], e = ease(b.ease ?? 'inOut', (t - a.t) / Math.max(1e-6, b.t - a.t))
  return typeof a.v === 'number' && typeof b.v === 'number' ? a.v + (b.v - a.v) * e : mix(a.v, b.v, e)
}
export const sorted = L => { for (const p in L.keys ?? {}) L.keys[p].sort((a, b) => a.t - b.t); return L }
/** the last moment anything happens */
export const lastKey = S => Math.max(0, ...S.layers.flatMap(L => Object.values(L.keys ?? {}).flatMap(k => k.map(x => x.t))))
const lens = new Map()
function pathLen(d) { if (lens.has(d)) return lens.get(d); let n = 1000; try { const e = document.createElementNS('http://www.w3.org/2000/svg', 'path'); e.setAttribute('d', d); n = e.getTotalLength() || 1000 } catch {} lens.set(d, n); return n }
const fontOf = (L, size) => `${L.italic ? 'italic ' : ''}${L.weight ?? 700} ${size}px ${L.font ?? 'Bahnschrift, "Segoe UI", sans-serif'}`
const counted = (L, v) => { const c = L.count; if (!c) return String(L.text ?? ''); const n = (+c.from || 0) + ((+c.to || 0) - (+c.from || 0)) * clamp(v, 0, 1), d = clamp(+c.decimals || 0, 0, 4); let s = n.toFixed(d); if (c.commas !== false) { const [i, f] = s.split('.'); s = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f ? '.' + f : '') } return (c.prefix ?? '') + s + (c.suffix ?? '') }
/* text: lines, and each unit (letter or word) placed, so a reveal can bring them in one by one */
function textLayout(g, L, t) {
  const size = valueAt(L, 'size', t), sp = valueAt(L, 'spacing', t); g.font = fontOf(L, size); g.letterSpacing = sp + 'px'
  const text = L.count ? counted(L, valueAt(L, 'value', t)) : String(L.text ?? ''), lines = text.split('\n'), lh = size * (L.lineHeight ?? 1.12), by = L.revealBy === 'word' ? 'word' : L.revealBy === 'line' ? 'line' : 'letter', units = []
  let wmax = 0; lines.forEach((ln, li) => { const w = g.measureText(ln).width; wmax = Math.max(wmax, w); const x0 = L.align === 'left' ? 0 : L.align === 'right' ? -w : -w / 2, y = (li - (lines.length - 1) / 2) * lh
    if (by === 'line') return units.push({ s: ln, x: x0, y, w })
    const parts = by === 'word' ? ln.split(/(\s+)/) : [...ln]; let x = x0; for (const p of parts) { const pw = g.measureText(p).width; if (!/^\s+$/.test(p)) units.push({ s: p, x, y, w: pw }); x += pw } })
  return { size, lines, lh, units, w: L.align === 'left' || L.align === 'right' ? wmax : wmax, h: lines.length * lh, text }
}
/** where a layer is on the stage, for picking it with the mouse and drawing its outline: centre, size, turn and scale at time t */
export function box(g, L, t) {
  const x = valueAt(L, 'x', t), y = valueAt(L, 'y', t), s = valueAt(L, 'scale', t), rot = valueAt(L, 'rotation', t); let w = 0, h = 0, ox = 0
  if (L.type === 'text') { const T = textLayout(g, L, t); w = T.w; h = T.h; ox = L.align === 'left' ? T.w / 2 : L.align === 'right' ? -T.w / 2 : 0 }
  else if (L.type === 'circle') w = h = 2 * valueAt(L, 'r', t)
  else if (L.type === 'line') { const a = valueAt(L, 'x1', t), b = valueAt(L, 'y1', t), c = valueAt(L, 'x2', t), d = valueAt(L, 'y2', t); w = Math.abs(c - a) + 10; h = Math.abs(d - b) + 10; ox = (a + c) / 2 }
  else { w = valueAt(L, 'w', t); h = valueAt(L, 'h', t) }
  return { x, y, w: w * s * valueAt(L, 'sx', t), h: h * s * valueAt(L, 'sy', t), rot, ox: ox * s }
}
/* a fill: a colour, or a gradient { type: linear|radial, stops: [[0, colour], [1, colour]], angle } across the layer's own box */
function paint(g, f, w, h) {
  if (!f || typeof f === 'string') return f || 'transparent'
  const st = Array.isArray(f.stops) && f.stops.length ? f.stops : [[0, '#fff'], [1, '#000']]; let gr
  if (f.type === 'radial') gr = g.createRadialGradient(0, 0, 0, 0, 0, Math.max(w, h) / 2 || 1); else { const a = (f.angle ?? 0) * PI / 180, r = Math.abs(w / 2 * Math.cos(a)) + Math.abs(h / 2 * Math.sin(a)); gr = g.createLinearGradient(-Math.cos(a) * r, -Math.sin(a) * r, Math.cos(a) * r, Math.sin(a) * r) }
  for (const [o, c] of st) try { gr.addColorStop(clamp(+o, 0, 1), c) } catch {} return gr
}
/* the outline of a shape, as a Path2D, and how long it is (for draw-on) */
function shape(L, t) {
  const p = new Path2D(); let len = 0
  if (L.type === 'rect') { const w = valueAt(L, 'w', t), h = valueAt(L, 'h', t), r = clamp(valueAt(L, 'radius', t), 0, Math.min(w, h) / 2); if (r > 0 && p.roundRect) p.roundRect(-w / 2, -h / 2, w, h, r); else p.rect(-w / 2, -h / 2, w, h); len = 2 * (w + h) - r * (8 - 2 * PI) }
  else if (L.type === 'circle') { const r = Math.max(0, valueAt(L, 'r', t)); p.arc(0, 0, r, -PI / 2, PI * 1.5); len = 2 * PI * r }
  else if (L.type === 'line') { const a = valueAt(L, 'x1', t), b = valueAt(L, 'y1', t), c = valueAt(L, 'x2', t), d = valueAt(L, 'y2', t); p.moveTo(a, b); p.lineTo(c, d); len = Math.hypot(c - a, d - b) }
  else if (L.type === 'path' && L.d) { try { p.addPath(new Path2D(L.d)) } catch {} len = pathLen(L.d) }
  return { p, len }
}
/* one layer's own picture, in its own coordinates (already moved, turned and scaled) */
function own(g, L, t, o) {
  const trim = clamp(valueAt(L, 'trim', t), 0, 1), t0 = clamp(valueAt(L, 'trimStart', t), 0, 1), fill = L.keys?.fill ? valueAt(L, 'fill', t) : L.fill ?? (L.type === 'line' ? '' : DEF.fill), stroke = valueAt(L, 'stroke', t), sw = valueAt(L, 'strokeW', t)
  if (L.type === 'text') {
    const T = textLayout(g, L, t), rv = clamp(valueAt(L, 'reveal', t), 0, 1), n = T.units.length, shown = rv * n; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = paint(g, fill, T.w, T.h)
    if (stroke && sw > 0) { g.strokeStyle = stroke; g.lineWidth = sw; g.lineJoin = 'round' }
    T.units.forEach((u, i) => { const k = clamp(shown - i, 0, 1); if (k <= 0) return; g.save(); if (k < 1) { if (L.revealStyle === 'type') { g.restore(); return } g.globalAlpha *= k; g.translate(0, (1 - ease('out', k)) * T.size * .35) } if (stroke && sw > 0) g.strokeText(u.s, u.x, u.y); g.fillText(u.s, u.x, u.y); g.restore() })
    if (L.cursor && rv < 1 + 1e-6) { const u = T.units[Math.min(n - 1, Math.floor(shown))] ?? { x: 0, y: 0, w: 0 }, at = Math.floor(shown) >= n ? u.x + u.w : u.x; if (Math.floor(t * 2.2) % 2 === 0 || rv < 1) { g.fillRect(at + T.size * .06, u.y - T.size * .42, Math.max(2, T.size * .07), T.size * .84) } }
    return
  }
  if (L.type === 'image' || L.type === 'video') { const m = o.media?.(L, t); if (!m) return; const w = L.w ?? m.w, h = L.h ?? m.h; try { g.drawImage(m.el, -w / 2, -h / 2, w, h) } catch {} return }
  const { p, len } = shape(L, t), w = L.type === 'circle' ? 2 * valueAt(L, 'r', t) : valueAt(L, 'w', t), h = L.type === 'circle' ? 2 * valueAt(L, 'r', t) : valueAt(L, 'h', t)
  if (fill && L.type !== 'line') { const a = trim < 1 ? clamp((trim - .82) / .18, 0, 1) : 1; if (a > 0) { g.save(); g.globalAlpha *= a; g.fillStyle = paint(g, fill, w, h); g.fill(p); g.restore() } } /* drawn on: the fill comes in at the end */
  if (stroke && sw > 0 && trim > t0) { g.save(); g.strokeStyle = paint(g, stroke, w, h); g.lineWidth = sw; g.lineCap = L.cap ?? 'round'; g.lineJoin = 'round'; if (trim < 1 || t0 > 0) { g.setLineDash([Math.max(.01, (trim - t0) * len), len * 2 + 10]); g.lineDashOffset = -t0 * len } g.stroke(p); g.restore() }
}
/* one layer with its children, its effects and its mask */
function layer(g, S, L, t, o, kids) {
  if (L.matte || t < (L.in ?? 0) || t >= (L.out ?? Infinity)) return
  const a = clamp(valueAt(L, 'opacity', t), 0, 1) * (o.fade?.(L.id) ?? 1); if (a <= 0.001) return
  const mask = L.mask && S.layers.find(m => m.id === L.mask)
  if (mask && o.canvas) { const c = o.canvas(g.canvas.width, g.canvas.height, 'layer'), m = o.canvas(g.canvas.width, g.canvas.height, 'mask'), x = c.getContext('2d'), y = m.getContext('2d'); for (const q of [x, y]) { q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-over'; q.globalAlpha = 1; q.clearRect(0, 0, c.width, c.height); q.setTransform(g.getTransform()) }
    layer(x, S, { ...L, mask: null }, t, o, kids); layer(y, S, { ...mask, matte: false, in: 0, out: Infinity }, t, o, kids); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(m, 0, 0); x.globalCompositeOperation = 'source-over' /* the mask on a canvas of its own, laid over whole: where it has nothing, the layer shows nothing */
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.drawImage(c, 0, 0); g.restore(); return }
  g.save(); g.globalAlpha *= a; g.translate(valueAt(L, 'x', t), valueAt(L, 'y', t)); g.rotate(valueAt(L, 'rotation', t) * PI / 180); const s = valueAt(L, 'scale', t); g.scale(s * valueAt(L, 'sx', t), s * valueAt(L, 'sy', t))
  const b = valueAt(L, 'blur', t), gl = valueAt(L, 'glow', t), sh = L.shadow; if (b > .2) g.filter = `blur(${b.toFixed(2)}px)`
  if (L.type === 'group') { for (const k of kids.get(L.id) ?? []) layer(g, S, k, t, o, kids); g.restore(); return }
  if (gl > .5) { const c = valueAt(L, 'glowColour', t) || (typeof L.fill === 'string' ? valueAt(L, 'fill', t) : '') || valueAt(L, 'stroke', t) || '#fff'; g.save(); g.shadowColor = c; g.shadowBlur = gl; own(g, L, t, o); g.shadowBlur = gl * .45; own(g, L, t, o); g.restore() } /* glow: the layer twice, softly lit in its own colour */
  if (sh) { g.shadowColor = sh.colour ?? 'rgba(0,0,0,.5)'; g.shadowBlur = sh.blur ?? 20; g.shadowOffsetX = sh.x ?? 0; g.shadowOffsetY = sh.y ?? 8 }
  own(g, L, t, o); g.restore()
}
/** draws the scene at time t. o: { noBg, fade(id) -> 0..1 (the screen's fade-in), media(layer, t) -> { el, w, h }, canvas(w, h) -> a spare canvas for masks }.
    The canvas's own transform is kept: the stage scales the scene to fit before calling. */
export function drawScene(g, S, t, o = {}) {
  const kids = new Map(); for (const L of S.layers) if (L.parent) { if (!kids.has(L.parent)) kids.set(L.parent, []); kids.get(L.parent).push(L) }
  g.save(); if (!o.noBg && S.bg) { g.fillStyle = paint(g, S.bg, S.w, S.h); if (typeof S.bg === 'string') g.fillRect(0, 0, S.w, S.h); else { g.translate(S.w / 2, S.h / 2); g.fillRect(-S.w / 2, -S.h / 2, S.w, S.h); g.translate(-S.w / 2, -S.h / 2) } }
  for (const L of S.layers) if (!L.parent) layer(g, S, L, t, o, kids)
  g.restore()
}
