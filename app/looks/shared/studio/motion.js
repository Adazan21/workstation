// Motion, screen side: the stage, the layers, the chosen layer's values and the timeline of keyframes, with Tiffany building in front of you.
// The engine (app/studio/motion.mjs) owns the scene; this draws it with motion-draw.js (the very file the exports use) and sends your edits as studio.motion.edit ops.
// Nothing loops while it rests: the stage is drawn when something changes, and frames run only while it plays or a layer fades in, never more than once per screen refresh.
import { aiPanel } from './ai.js' /* Tiffany inside Motion: its own conversation (ai.js, app/studio/ai.mjs) */
import { drawScene, valueAt, box as boxOf } from './motion-draw.js'
import { hand } from './hand.js' /* Tiffany's hand: it goes to the layer or the key she works on, just before the step lands (hand.js) */
const fmt = s => { s = Math.max(0, s || 0); const m = Math.floor(s / 60), x = s - m * 60; return `${m}:${x < 10 ? '0' : ''}${x.toFixed(2)}` }
const r3 = n => Math.round(n * 1000) / 1000
const KINDS = [['mp4', 'MP4 (H.264)'], ['webm', 'WebM, see-through'], ['mov', 'ProRes 4444, see-through'], ['png', 'PNG frames, see-through']]
const TEMPLATES = [['intro', 'Channel intro'], ['lower-third', 'Lower third'], ['title', 'Title card'], ['counter', 'Stat counter'], ['subscribe', 'Subscribe pop'], ['quote', 'Quote card']]
export function motionStudio({ el, engine, on, toast = () => {}, S }) {
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('./motion.css', import.meta.url).href; document.head.append(css)
  let P = null, sel = null, T = 0, playing = null, raf = 0, pps = 120, lastFrame = 0, drag = null
  const fades = new Map(), stats = { frames: 0, ms: 0, total: 0 }; window.__motionStats = stats
  const btn = (label, fn, cls = '', title) => el('button', { type: 'button', class: 'msb ' + cls, title, onclick: e => { e.stopPropagation(); fn(e) } }, label)
  const edit = ops => engine({ t: 'studio.motion.edit', ops })
  // ---- the frame of the panel
  const name = el('b', { class: 'msname' }, 'Motion'), chip = el('div', { class: 'mschip', hidden: true }, el('i'), el('span', {}, 'Tiffany is animating…'))
  const bar = el('div', { class: 'msprog', hidden: true }, el('i'), el('span', {}, ''))
  const tpl = el('select', { class: 'mssel', 'aria-label': 'Start from a template', onchange: () => { if (tpl.value) engine({ t: 'studio.motion.template', k: tpl.value }); tpl.value = '' } }, el('option', { value: '' }, 'Templates…'), TEMPLATES.map(([k, n]) => el('option', { value: k }, n)))
  const nw = el('select', { class: 'mssel', 'aria-label': 'New scene', onchange: () => { if (nw.value) engine({ t: 'studio.motion.new', shape: nw.value }); nw.value = '' } }, el('option', { value: '' }, 'New…'), el('option', { value: 'wide' }, 'Wide 16:9'), el('option', { value: 'tall' }, 'Tall 9:16'))
  const kind = el('select', { class: 'mssel', 'aria-label': 'Export as' }, KINDS.map(([k, n]) => el('option', { value: k }, n)))
  const undoB = btn('Undo', () => engine({ t: 'studio.motion.undo' }), '', 'Undo (Ctrl+Z)'), redoB = btn('Redo', () => engine({ t: 'studio.motion.redo' }), '', 'Redo (Ctrl+Y)')
  const full = btn('Full screen', () => { box.classList.toggle('full'); fit() }, '', 'Full screen (F)')
  const head = el('header', {}, el('i', { class: 'mscube' }), name, chip, el('div', { class: 'msgap' }), bar, tpl, nw, undoB, redoB, kind, btn('Export', () => engine({ t: 'studio.motion.export', kind: kind.value }), 'main'), btn('Send to Video', () => engine({ t: 'studio.motion.to-video' }), '', 'Export it and put it on the video timeline'), full, btn('Close', () => close(), 'x', 'Close (Esc)'))
  // ---- layers, stage, values
  const list = el('div', { class: 'mslist' }), side = el('aside', { class: 'msside' }, el('h3', {}, 'Layers'), list, el('div', { class: 'msrow' }, btn('+ Text', () => add({ type: 'text', text: 'Your words' })), btn('+ Box', () => add({ type: 'rect' })), btn('+ Circle', () => add({ type: 'circle' }))))
  const cv = el('canvas', { class: 'mscanvas' }), g = cv.getContext('2d'), stage = el('div', { class: 'msstage' }, cv)
  const play = btn('Play', () => playing ? stop() : start(), 'msplay main'), time = el('span', { class: 'mstime' }, '0:00.00')
  const mid = el('div', { class: 'msview' }, stage, el('div', { class: 'mstrans' }, play, time, el('small', {}, 'Drag a layer to move it; with keys, the move is a key at the playhead.')))
  const insp = el('div', { class: 'msinsp' })
  // ---- the timeline: one row per layer, its keys as diamonds
  const ruler = el('div', { class: 'msruler' }), rows = el('div', { class: 'msrows' }), headL = el('div', { class: 'mshead' }), names = el('div', { class: 'msnames' })
  const scroll = el('div', { class: 'msscroll' }, ruler, rows, headL), tl = el('div', { class: 'mstl' }, el('div', { class: 'mstltop' }, el('span', {}, 'Timeline'), el('small', {}, 'Space play · Del delete · Ctrl+Z undo · double-click a key to remove it')), el('div', { class: 'mstlbody' }, names, scroll))
  const sai = aiPanel({ el, engine, on, app: 'motion' })
  const box = el('section', { id: 'mstudio', hidden: true, tabindex: -1, 'aria-label': 'Motion studio' }, head, el('div', { class: 'msmid' }, side, mid, insp), tl, sai.node)
  document.body.append(box)
  const layer = id => P?.layers.find(l => l.id === id)

  // ---- the stage: drawn by the shared renderer, scaled to fit
  let view = { s: 1, ox: 0, oy: 0, dpr: 1 }
  function fit() { if (!P || box.hidden) return; const r = stage.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), s = Math.min(r.width / P.w, r.height / P.h) || .1, w = Math.round(P.w * s), h = Math.round(P.h * s); cv.style.width = w + 'px'; cv.style.height = h + 'px'; if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) } view = { s, dpr }; cv.classList.toggle('clear', !P.bg); paint() }
  const imgs = new Map()
  const media = L => { if (!L.url) return null; let m = imgs.get(L.url); if (!m) { if (L.type === 'video') { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = L.url; v.onloadeddata = v.onseeked = () => paint(); m = { el: v, w: L.nat?.w ?? 640, h: L.nat?.h ?? 360, video: true } } else { const i = new Image(); i.onload = () => paint(); i.src = L.url; m = { el: i, w: L.nat?.w ?? 640, h: L.nat?.h ?? 360 } } imgs.set(L.url, m) }
    if (m.video && !playing) { const want = Math.max(0, T - (L.in ?? 0) + (L.from ?? 0)); if (Math.abs(m.el.currentTime - want) > .04) m.el.currentTime = want } else if (m.video && playing && m.el.paused) { m.el.currentTime = Math.max(0, T - (L.in ?? 0)); m.el.play().catch(() => {}) } return m }
  const spare = {}, canvas = (w, h, n = '') => { const k = w + 'x' + h + n; if (!spare[k]) { spare[k] = document.createElement('canvas'); spare[k].width = w; spare[k].height = h } return spare[k] }
  const fadeOf = id => { const t0 = fades.get(id); if (t0 == null) return 1; const k = (performance.now() - t0) / 450; if (k >= 1) { fades.delete(id); return 1 } return Math.max(0, k * k * (3 - 2 * k)) }
  function draw() {
    if (!P) return; const t0 = performance.now(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(view.s * view.dpr, 0, 0, view.s * view.dpr, 0, 0)
    drawScene(g, P, T, { fade: fadeOf, media, canvas })
    const L = layer(sel); if (L && !playing) { const b = boxOf(g, L, T), par = L.parent && layer(L.parent); g.save(); if (par) g.translate(valueAt(par, 'x', T), valueAt(par, 'y', T)); g.translate(b.x + b.ox, b.y); g.rotate(b.rot * Math.PI / 180); g.strokeStyle = '#7fd3ff'; g.lineWidth = 1.5 / view.s; g.setLineDash([6 / view.s, 4 / view.s]); g.strokeRect(-b.w / 2 - 6 / view.s, -b.h / 2 - 6 / view.s, b.w + 12 / view.s, b.h + 12 / view.s); g.restore() }
    stats.frames++; stats.ms = performance.now() - t0; stats.total += stats.ms
  }
  /* a frame when something changed; frames in a row only while playing or fading in */
  let asked = false; const paint = () => { if (asked || raf) return; asked = true; requestAnimationFrame(() => { asked = false; draw(); drawHead() }) }
  function tick(now) { raf = 0; if (playing) { T = playing.T0 + (now - playing.t0) / 1000; if (T >= playing.to) { T = playing.to; stop() } } draw(); drawHead(); if (playing || fades.size) raf = requestAnimationFrame(tick) }
  const run = () => { if (!raf) raf = requestAnimationFrame(tick) }
  function start(from = T >= (P?.dur ?? 0) - .02 ? 0 : T, to = P?.dur ?? 0) { if (!P) return; T = from; playing = { t0: performance.now(), T0: from, to }; play.textContent = 'Pause'; run() }
  function stop() { playing = null; play.textContent = 'Play'; for (const m of imgs.values()) if (m.video) m.el.pause(); paint() }

  // ---- the layer list, the values, the timeline
  function drawList() { list.replaceChildren(...[...(P?.layers ?? [])].reverse().map(L => el('button', { type: 'button', class: 'msitem' + (L.id === sel ? ' on' : '') + (L.parent ? ' kid' : ''), onclick: () => pick(L.id) }, el('i', { class: 'msk ' + L.type }), el('b', {}, L.name || L.id), el('small', {}, L.id)))); if (!P?.layers.length) list.append(el('p', { class: 'mshint' }, 'Empty. Start from a template, add a layer, or ask Tiffany for an animation.')) }
  const numIn = (label, p, step = 1) => { const L = layer(sel), v = valueAt(L, p, T), keyed = !!L.keys?.[p]?.length, here = keyed && L.keys[p].some(k => Math.abs(k.t - T) < 1 / 120)
    return el('label', { class: 'msnum' }, el('span', {}, label), el('input', { type: 'number', step, value: typeof v === 'number' ? r3(v) : v, onchange: e => edit([{ op: 'edit', id: sel, set: { [p]: +e.target.value }, at: r3(T) }]) }), el('button', { type: 'button', class: 'mskey' + (keyed ? ' keyed' : '') + (here ? ' here' : ''), title: here ? 'Remove the key here' : 'Add a key here', onclick: () => edit([here ? { op: 'unkey', id: sel, prop: p, t: L.keys[p].find(k => Math.abs(k.t - T) < 1 / 120).t } : { op: 'key', id: sel, prop: p, t: r3(T), v: valueAt(L, p, T) }]) }, '◆')) }
  function drawInsp() {
    const L = layer(sel); if (!L) return insp.replaceChildren(el('h3', {}, 'Layer'), el('p', { class: 'mshint' }, 'Choose a layer on the stage or in the list to change it. A ◆ beside a value adds a keyframe at the playhead.'), el('h3', {}, 'Scene'), el('p', { class: 'mshint' }, P ? `${P.w}×${P.h} · ${P.dur}s · ${P.fps} fps` : ''), P && el('label', { class: 'msnum' }, el('span', {}, 'Length'), el('input', { type: 'number', step: .5, value: P.dur, onchange: e => edit([{ op: 'scene', set: { dur: +e.target.value } }]) })))
    const fill = valueAt(L, 'fill', T), hex = typeof fill === 'string' && /^#[0-9a-f]{6}$/i.test(fill) ? fill : null
    insp.replaceChildren(...[el('h3', {}, L.name || L.id), el('p', { class: 'mshint' }, `${L.type} · ${L.id} · on ${fmt(L.in ?? 0)} to ${fmt(Math.min(L.out ?? P.dur, P.dur))}`),
      L.type === 'text' && !L.count && el('textarea', { class: 'mstext', rows: 2, value: L.text ?? '', 'aria-label': 'Words', onchange: e => edit([{ op: 'edit', id: sel, set: { text: e.target.value } }]) }),
      el('div', { class: 'msgrid' }, numIn('X', 'x'), numIn('Y', 'y'), numIn('Scale', 'scale', .05), numIn('Turn', 'rotation'), numIn('Opacity', 'opacity', .05), L.type === 'text' ? numIn('Size', 'size') : L.type === 'circle' ? numIn('Radius', 'r') : numIn('Width', 'w'), numIn('Blur', 'blur', .5), numIn('Glow', 'glow'), (L.stroke ? numIn('Draw on', 'trim', .05) : L.type === 'text' ? numIn('Reveal', 'reveal', .05) : null)),
      hex && el('label', { class: 'mscol' }, el('span', {}, 'Colour'), el('input', { type: 'color', value: hex, onchange: e => edit([{ op: 'edit', id: sel, set: { fill: e.target.value }, at: r3(T) }]) })),
      el('div', { class: 'msrow' }, btn('To front', () => edit([{ op: 'order', id: sel, to: 'front' }])), btn('To back', () => edit([{ op: 'order', id: sel, to: 'back' }])), btn('Delete', () => edit([{ op: 'delete', id: sel }]), 'bad'))].filter(Boolean)) /* a part that is not needed is false: never shown as the word */
  }
  /* keys of one layer at the same moment share a diamond; it shows which values they are */
  const keysOf = L => { const m = new Map(); for (const [p, ks] of Object.entries(L.keys ?? {})) for (const k of ks) { const t = r3(k.t), x = m.get(t) ?? { t, props: [], ease: k.ease }; x.props.push(p); m.set(t, x) } return [...m.values()].sort((a, b) => a.t - b.t) }
  let born = new Set()
  function drawTimeline() {
    if (!P) return; const W = Math.max(P.dur + 1, (scroll.clientWidth || 800) / pps) * pps; ruler.style.width = rows.style.width = W + 'px'
    const step = [.25, .5, 1, 2, 5, 10, 30].find(s => s * pps >= 60) ?? 60; ruler.replaceChildren(...Array.from({ length: Math.ceil(P.dur / step) + 1 }, (_, i) => el('span', { style: `left:${i * step * pps}px` }, fmt(i * step).replace(/\.00$/, ''))), el('i', { class: 'msend', style: `left:${P.dur * pps}px` }))
    const ls = [...P.layers].reverse(); names.replaceChildren(el('div', { class: 'msnh' }), ...ls.map(L => el('div', { class: 'msname2' + (L.id === sel ? ' on' : '') + (L.parent ? ' kid' : ''), onclick: () => pick(L.id) }, L.name || L.id)))
    rows.replaceChildren(...ls.map(L => { const a = Math.max(0, L.in ?? 0), b = Math.min(P.dur, L.out ?? P.dur)
      return el('div', { class: 'msrowt' + (L.id === sel ? ' on' : ''), 'data-id': L.id, onpointerdown: e => { if (e.target === e.currentTarget) pick(L.id) } }, el('div', { class: 'msbar ' + L.type, style: `left:${a * pps}px;width:${Math.max(4, (b - a) * pps)}px` }),
        ...keysOf(L).map(k => { const key = `${L.id}:${k.t}`, n = el('i', { class: 'msdia ' + (k.ease ?? '') + (born.has(key) ? ' born' : ''), style: `left:${k.t * pps}px`, title: `${k.props.join(', ')} at ${fmt(k.t)} (${k.ease ?? 'inOut'})`, ondblclick: e => { e.stopPropagation(); edit(k.props.map(p => ({ op: 'unkey', id: L.id, prop: p, t: k.t }))) } }); n.onpointerdown = e => grabKey(e, L, k, n); return n })) })); born = new Set(); drawHead()
  }
  function drawHead() { headL.style.transform = `translateX(${T * pps}px)`; time.textContent = `${fmt(T)} / ${fmt(P?.dur ?? 0)}` }
  const drawAll = () => { drawList(); drawInsp(); drawTimeline(); paint() }
  const pick = id => { sel = id; drawAll(); box.focus({ preventScroll: true }) }
  const add = x => edit([{ op: 'add', layer: x }])
  /* a key dragged along its row moves every value keyed at that moment */
  function grabKey(e, L, k, n) { e.stopPropagation(); pick(L.id); const x0 = e.clientX; let t = k.t; try { n.setPointerCapture(e.pointerId) } catch {} n.onpointermove = f => { t = Math.max(0, Math.min(P.dur, r3(k.t + (f.clientX - x0) / pps))); n.style.left = t * pps + 'px' }; n.onpointerup = () => { n.onpointermove = n.onpointerup = null; if (Math.abs(t - k.t) > .005) edit(k.props.map(p => ({ op: 'movekey', id: L.id, prop: p, from: k.t, to: t }))); else { T = k.t; drawHead(); paint() } } }
  // the playhead: click or drag on the ruler or the rows
  const seek = x => { T = Math.max(0, Math.min(P?.dur ?? 0, (x - rows.getBoundingClientRect().left) / pps)); if (playing) stop(); drawHead(); paint(); drawInsp() }
  for (const n of [ruler, rows]) n.addEventListener('pointerdown', e => { if (e.target.closest('.msdia')) return; n.setPointerCapture(e.pointerId); seek(e.clientX); n.onpointermove = f => seek(f.clientX); n.onpointerup = () => { n.onpointermove = n.onpointerup = null } })
  scroll.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); pps = Math.max(30, Math.min(600, pps * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); drawTimeline() }, { passive: false })
  // ---- dragging a layer on the stage: it follows the mouse here, and the engine gets one edit when you let go
  const at = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / view.s, y: (e.clientY - r.top) / view.s } }
  const hit = p => [...P.layers].reverse().find(L => { if (L.type === 'group' || L.matte || T < (L.in ?? 0) || T >= (L.out ?? 1e9) || valueAt(L, 'opacity', T) < .05) return false; const par = L.parent && layer(L.parent), b = boxOf(g, L, T), px = par ? valueAt(par, 'x', T) : 0, py = par ? valueAt(par, 'y', T) : 0, a = -b.rot * Math.PI / 180, dx = p.x - px - b.x - b.ox, dy = p.y - py - b.y; const u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a); return Math.abs(u) <= b.w / 2 + 8 && Math.abs(v) <= b.h / 2 + 8 })
  cv.addEventListener('pointerdown', e => { if (!P) return; if (playing) stop(); const p = at(e), L = hit(p); if (!L) { sel = null; drawAll(); return } sel = L.id; drawAll(); const L0 = JSON.parse(JSON.stringify(L)), x0 = valueAt(L, 'x', T), y0 = valueAt(L, 'y', T); drag = { id: L.id, moved: false }; cv.setPointerCapture(e.pointerId)
    cv.onpointermove = f => { const q = at(f), nx = r3(x0 + q.x - p.x), ny = r3(y0 + q.y - p.y); drag.moved = true; for (const [k, v] of [['x', nx], ['y', ny]]) { if (L.keys?.[k]?.length) { const ks = L.keys[k], i = ks.findIndex(z => Math.abs(z.t - T) < 1 / 120); if (i >= 0) ks[i] = { ...ks[i], v }; else { ks.push({ t: r3(T), v, ease: 'inOut' }); ks.sort((a, b) => a.t - b.t) } } else L[k] = v } drag.x = nx; drag.y = ny; paint() }
    cv.onpointerup = () => { cv.onpointermove = cv.onpointerup = null; if (drag?.moved) { Object.assign(L, L0); edit([{ op: 'edit', id: L.id, set: { x: drag.x, y: drag.y }, at: r3(T) }]) } drag = null } })
  // ---- keys
  box.addEventListener('keydown', e => { if (e.target.closest('input,select,textarea')) return; const k = e.key
    if (k === ' ') { e.preventDefault(); playing ? stop() : start() } else if ((k === 'z' || k === 'Z') && e.ctrlKey) { e.preventDefault(); engine({ t: e.shiftKey ? 'studio.motion.redo' : 'studio.motion.undo' }) } else if ((k === 'y' || k === 'Y') && e.ctrlKey) { e.preventDefault(); engine({ t: 'studio.motion.redo' }) }
    else if ((k === 'Delete' || k === 'Backspace') && sel) edit([{ op: 'delete', id: sel }]); else if (k === 'f' || k === 'F') full.click(); else if (k === 'Escape') { e.stopPropagation(); box.classList.contains('full') ? (box.classList.remove('full'), fit()) : close() }
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { T = Math.max(0, Math.min(P?.dur ?? 0, T + (k === 'ArrowLeft' ? -1 : 1) / (P?.fps ?? 30) * (e.shiftKey ? 10 : 1))); drawHead(); paint(); drawInsp() } })
  // ---- the engine's messages
  on('studio.motion.state', m => { const first = !P, shape = P && (P.w !== m.p.w || P.h !== m.p.h); P = m.p; if (sel && !layer(sel)) sel = null; name.textContent = P.name; undoB.disabled = !P.undo; redoB.disabled = !P.redo
    if (m.ai && m.touched?.length) sel = m.touched[0]; for (const id of m.fade ?? []) fades.set(id, performance.now()); for (const d of m.drop ?? []) born.add(`${d.id}:${r3(d.t)}`); if (m.drop?.length) { T = m.drop.at(-1).t }
    if (m.play) start(m.play.from, m.play.to); if (first || shape) requestAnimationFrame(fit); drawAll(); if (fades.size) run() })
  on('studio.motion.ai', m => { chip.hidden = !m.on; chip.lastChild.textContent = m.text || 'Tiffany is animating…'; box.classList.toggle('ai', !!m.on) })
  /* Tiffany's hand: a key's place on its layer's timeline row (brought into view), else the layer's middle on the stage, else the spot a new layer goes */
  on('studio.motion.hand', m => { if (box.hidden || !P) return; const c = cv.getBoundingClientRect(), L = m.id && layer(m.id), par = layer(L ? L.parent : m.parent), px = par ? valueAt(par, 'x', T) : 0, py = par ? valueAt(par, 'y', T) : 0, row = m.key != null && rows.querySelector(`[data-id="${m.id}"]`)
    if (row) { const x = m.key * pps; if (x + 20 > scroll.scrollLeft + scroll.clientWidth || x - 20 < scroll.scrollLeft) scroll.scrollTo({ left: Math.max(0, x - scroll.clientWidth / 3), behavior: 'auto' }); const r = row.getBoundingClientRect(); return hand.point({ x: r.left + x, y: r.top + r.height / 2 }, m.say, { home: box }) }
    const b = L && boxOf(g, L, T), x = b ? px + b.x + b.ox : px + (+m.x || 0), y = b ? py + b.y : py + (+m.y || 0); hand.point({ x: c.left + x * view.s, y: c.top + y * view.s }, m.say, { home: box }) })
  on('studio.motion.show', () => open())
  on('studio.motion.frame', m => { if (playing) stop(); T = m.at; drawHead(); paint() })
  on('studio.motion.progress', m => { bar.hidden = false; bar.style.setProperty('--p', m.p ?? 0); bar.lastChild.textContent = m.err ? 'Did not finish' : m.done ? 'Saved' : 'Exporting ' + Math.round((m.p ?? 0) * 100) + '%'; bar.classList.toggle('bad', !!m.err); bar.classList.toggle('done', !!m.done && !m.err); if (m.done) { setTimeout(() => { if (bar.classList.contains('done') || bar.classList.contains('bad')) bar.hidden = true }, 4000); if (m.to && !m.err) toast('Saved ' + m.to) } })
  function open() { const was = box.hidden; box.hidden = false; sai.recall(); if (was) { engine({ t: 'studio.motion.open' }); box.focus({ preventScroll: true }) } requestAnimationFrame(fit) }
  function close() { stop(); hand.hide(); if (!box.hidden) engine({ t: 'studio.stop', app: 'motion', closed: true }) /* closed: its Tiffany stops too */; box.hidden = true; box.classList.remove('full') }
  addEventListener('resize', () => { if (!box.hidden) fit() })
  sai.node.addEventListener('fold', () => requestAnimationFrame(fit))
  if (S) (S.studios ??= []).push({ t: 'Motion', s: 'Motion graphics, built in front of you', i: '◈', fits: l => l.length > 2 && ['motion', 'motion graphics', 'animate', 'animation', 'intro', 'lower third'].some(w => w.startsWith(l) || l === w), go: () => open() })
  const api = { open, close, ask: () => { open(); sai.focus() }, get open_() { return !box.hidden }, get scene() { return P } }
  window.__studio = { ...(window.__studio ?? {}), motion: api }
  return api
}
