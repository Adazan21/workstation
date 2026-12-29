// Motion, engine side: motion graphics built in front of you. The scene (layers with keyframes) is JSON in <data>/studio/motion/; the screen (looks/shared/studio/motion.js)
// draws it live and sends the person's edits; Tiffany's edits arrive through the desktop's MCP door (bridge.mjs -> engine.mjs door -> call() here) and are played
// one step at a time: a layer fades in where it goes, its keyframes drop onto the timeline one by one, then the playhead runs the new bit, with a caption saying what she is doing.
// Stills and exports are drawn by the very same file the stage uses (looks/shared/studio/motion-draw.js), in the studio's hidden Edge (studio/edge.mjs), then made a film by ffmpeg.
// Messages to the screen are all studio.motion.*.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { viewer } from '../viewer.mjs'
import { renderer } from './edge.mjs'
import { encoderPicker, LABEL, LOOKS } from './encoders.mjs' /* which card encodes the MP4: NVIDIA, Intel or AMD, or the processor */

const HERE = path.dirname(fileURLToPath(import.meta.url))
const nap = ms => new Promise(r => setTimeout(r, ms))
const r3 = n => Math.round(n * 1000) / 1000
const num = (v, d) => Number.isFinite(+v) && v !== null && v !== '' && typeof v !== 'boolean' ? +v : d
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const short = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
const findFfmpeg = () => [process.env.WORKSTATION_FFMPEG, path.join(HERE, '..', '..', 'tools', 'ffmpeg', 'ffmpeg.exe'), 'D:\\Workstation\\tools\\ffmpeg\\ffmpeg.exe'].find(p => p && fs.existsSync(p)) ?? 'ffmpeg'
/* the one renderer, as the screen has it; Node reads its numbers (easing, values at a time) from the same text */
export const DRAW_FILE = path.join(HERE, '..', 'looks', 'shared', 'studio', 'motion-draw.js')
const DRAW_SRC = fs.readFileSync(DRAW_FILE, 'utf8')
const D = await import('data:text/javascript;base64,' + Buffer.from(DRAW_SRC).toString('base64'))
export const { valueAt, ANIM, EASES, DEF, ease, isColour } = D

const T = (name, description, properties, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } })
export const PRESETS = ['typewriter', 'slide-up', 'pop-in', 'draw-on', 'counter', 'lower-third', 'logo-reveal', 'word-pop', 'wipe']
export const TEMPLATES = { intro: 'Channel intro', 'lower-third': 'Lower third', title: 'Title card', counter: 'Stat counter', subscribe: 'Subscribe pop', quote: 'Quote card' }
export const TOOLS = [
  T('motion_state', "The person's Motion scene as JSON: its size, length, background and every layer (id, type, values and keyframes), and what the person changed by hand since you last looked. Call it first, and again before changing anything they may have touched; it opens Motion on their screen. Positions are pixels from the top left of the frame; x and y are a layer's centre; times are seconds.", {}),
  T('motion_scene', "Starts a new Motion scene, or changes this one. new: true starts afresh (their last scene is kept). name; shape: wide (1920x1080, default) or tall (1080x1920); dur: length in seconds; bg: a colour, a gradient {type:'linear'|'radial', stops:[[0,'#hex'],[1,'#hex']], angle}, or '' for see-through (for overlays); fps: 30 or 60.", { new: { type: 'boolean' }, name: { type: 'string' }, shape: { type: 'string', enum: ['wide', 'tall'] }, dur: { type: 'number' }, bg: {}, fps: { type: 'number' } }),
  T('motion_layer', "Adds, changes, removes or reorders layers live on their stage; each new layer fades in where it goes. ops: a list, each one of {op:'add', type, ...values} (answers with its id), {op:'edit', id, ...values}, {op:'delete', id} or {op:'order', id, to:'front'|'back'|number}. Types and their own values: text (text with \\n for new lines, font, weight, size, align left|centre|right, spacing, lineHeight, revealBy letter|word|line, revealStyle rise|type, cursor, count {from, to, decimals, prefix, suffix} for a counter), rect (w, h, radius), circle (r), line (x1, y1, x2, y2 around x, y), path (d: SVG path data around 0,0), image or video (src: full path on this PC; w, h), group (layers join it with parent: its id; it moves, scales and fades them together). Every layer: name, x, y, scale, sx, sy, rotation (degrees), opacity, fill (colour or gradient), stroke, strokeW, blur, glow (px), glowColour, shadow {colour, blur, x, y}, mask (id of a layer whose shape shows this one; give that one matte: true to hide it), in and out (seconds it is on).", { ops: { type: 'array', items: { type: 'object' } }, about: { type: 'string', description: 'A few words for the caption, e.g. "Adding the title"' } }, ['ops']),
  T('motion_keys', "Sets keyframes: they drop onto the timeline one by one while the person watches, then the playhead runs that stretch. keys: a list of {id, prop, list: [{t, v, ease}]}; replace: true clears that property's keys first. Animatable: x, y, scale, sx, sy, rotation, opacity, fill, stroke, strokeW, w, h, r, radius, trim (0 to 1: the outline draws itself), trimStart, reveal (0 to 1: text appears by letter or word), blur, glow, glowColour, value (0 to 1: a counter counts), size, spacing. ease is how it arrives at that key: linear, in, out, inOut (default), spring, overshoot, bounce or hold.", { keys: { type: 'array', items: { type: 'object' } }, replace: { type: 'boolean' }, about: { type: 'string' } }, ['keys']),
  T('motion_preset', "Ready-made moves, built on the stage step by step. preset: typewriter (id or text: types on with a cursor), slide-up (ids or lines: each rises and fades in, staggered), pop-in (id or text: springs up from nothing), draw-on (id: its outline draws itself, then its fill), counter (to, from, prefix, suffix, decimals: a number counts up), lower-third (title, subtitle: a name strap slides in, and out at the end), logo-reveal (text: a ring draws on and the name pops in with a glow), word-pop (text: kinetic words one after another), wipe (a colour sweeps across, for a transition). Shared: at (start, seconds), dur, colour, x, y, size, font. Answers with the ids it made.", { preset: { type: 'string', enum: PRESETS }, id: { type: 'string' }, ids: { type: 'array', items: { type: 'string' } }, text: { type: 'string' }, lines: { type: 'array', items: { type: 'string' } }, title: { type: 'string' }, subtitle: { type: 'string' }, at: { type: 'number' }, dur: { type: 'number' }, colour: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, size: { type: 'number' }, font: { type: 'string' }, from: { type: 'number' }, to: { type: 'number' }, prefix: { type: 'string' }, suffix: { type: 'string' }, decimals: { type: 'number' } }, ['preset']),
  T('motion_preview_frame', 'Draws the scene at time t (seconds) as a PNG with the same renderer as the stage and the export, moves their playhead there, and gives its path so you can look at it with your Read tool.', { t: { type: 'number' } }, ['t']),
  T('motion_export', "Renders the scene on the graphics card, with a progress bar on their screen, and waits until it is done. kind: mp4 (default, H.264 on the graphics card: NVIDIA, Intel or AMD), webm (VP9 with a see-through background, for overlays), mov (ProRes 4444 with see-through background) or png (a numbered see-through PNG per frame, in a folder). path: where (default: their Videos folder). fps: 30 or 60.", { kind: { type: 'string', enum: ['mp4', 'webm', 'mov', 'png'] }, path: { type: 'string' }, fps: { type: 'number' } }),
  T('motion_to_video', "Exports the scene as an MP4 and puts it on the video studio's timeline (opening it), so it can be cut into an edit. at: where on the video timeline, in seconds (default: the end).", { at: { type: 'number' } }),
].map(x => (x.function.parameters.properties.about ??= { type: 'string', description: 'A few words for the caption on their screen' }, x))

const LAYER_KEYS = new Set([...Object.keys(DEF), 'name', 'type', 'parent', 'in', 'out', 'text', 'font', 'weight', 'italic', 'align', 'lineHeight', 'revealBy', 'revealStyle', 'cursor', 'count', 'd', 'src', 'mask', 'matte', 'shadow', 'cap', 'from'])
const TYPES = ['text', 'rect', 'circle', 'line', 'path', 'image', 'video', 'group']

/// o: { data, say, toast?, track?, ffmpeg?, link?(path) -> url, video?: the video studio (for motion_to_video), pace? ms between her steps,
///      hand?() -> false while Tiffany's hand is switched off, lead? ms her hand gets to reach a spot before the step lands there }
export function motionStudio(o) {
  const say = o.say, toast = o.toast ?? (() => {}), track = o.track ?? (p => p), FF = o.ffmpeg ?? findFfmpeg(), PROBE = FF.replace(/ffmpeg(\.exe)?$/i, m => m.replace('ffmpeg', 'ffprobe')), PACE = o.pace ?? 520
  const DIR = path.join(o.data, 'studio', 'motion'), WORK = path.join(DIR, 'work'); fs.mkdirSync(WORK, { recursive: true })
  const R = renderer({ dir: WORK, track, most: 2, what: 'motion renderer' }), ENC = o.encoders ?? encoderPicker({ ff: FF, data: o.data })
  let own = null, got = null
  const link = o.link ?? (async p => { own ??= viewer({ say: m => { got = m.url } }); for (let i = 0; i < 60; i++) { got = null; if (!own.show(p)) return null; if (got && !/:0\//.test(got)) return got; await nap(50) } return null })
  const urls = new Map(), url = async p => { if (!p) return null; if (!urls.has(p)) { const u = await link(p); if (u) urls.set(p, u) } return urls.get(p) ?? null }
  const blank = (wide = true) => ({ v: 1, id: crypto.randomUUID().slice(0, 8), name: 'Untitled motion', w: wide ? 1920 : 1080, h: wide ? 1080 : 1920, fps: 30, dur: 6, bg: '#07090f', layers: [], made: Date.now(), at: Date.now() })
  const fileOf = p => path.join(DIR, (p.name.replace(/[^\w\- ]+/g, '').trim() || 'motion') + '-' + p.id + '.json')
  let P = (() => { try { const cur = JSON.parse(fs.readFileSync(path.join(DIR, 'current.json'), 'utf8')); return { ...blank(), ...JSON.parse(fs.readFileSync(cur.file, 'utf8')) } } catch { return blank() } })()
  let saving = null, busy = Promise.resolve(), ai = 0, job = null, undo = [], redo = [], yours = []
  const save = () => { clearTimeout(saving); saving = setTimeout(saveNow, 300) }
  function saveNow() { clearTimeout(saving); P.at = Date.now(); const f = fileOf(P); try { fs.writeFileSync(f + '.tmp', JSON.stringify(P, null, 1)); fs.renameSync(f + '.tmp', f); fs.writeFileSync(path.join(DIR, 'current.json'), JSON.stringify({ file: f })) } catch (e) { console.error('studio.motion save', e.message) } }
  const serial = f => (busy = busy.then(f, f))
  const snap = () => { undo.push(JSON.stringify(P)); if (undo.length > 100) undo.shift(); redo = [] }

  // ---- the scene
  const layer = id => P.layers.find(l => l.id === id), need = id => { const l = layer(id); if (!l) throw Error(`There is no layer "${id}". Call motion_state to see the ids.`); return l }
  const nextId = () => { let n = 1; const ids = new Set(P.layers.map(l => l.id)); while (ids.has('l' + n)) n++; return 'l' + n }
  const k = () => Math.min(P.w, P.h) / 1080 /* sizes are given for a 1080 short side */
  const val = v => typeof v === 'string' ? v.slice(0, 400) : Array.isArray(v) ? v.slice(0, 40) : v && typeof v === 'object' ? JSON.parse(JSON.stringify(v).slice(0, 4000)) : v
  function setValues(L, x) {
    for (const [key, v] of Object.entries(x)) { if (!LAYER_KEYS.has(key) || key === 'type' || v === undefined) continue
      if (key in DEF && typeof DEF[key] === 'number') { const n = num(v, null); if (n != null) L[key] = r3(n) }
      else if (key === 'in' || key === 'out' || key === 'lineHeight' || key === 'weight') { const n = num(v, null); if (n != null) L[key] = key === 'weight' ? clamp(Math.round(n), 100, 900) : r3(n) }
      else if (key === 'parent' || key === 'mask') L[key] = v ? String(v) : undefined
      else L[key] = val(v) }
    if (L.align === 'center') L.align = 'centre'; return L
  }
  async function probe(p) { const out = await run(PROBE, ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', p]).catch(() => null); let j = null; try { j = JSON.parse(out?.out ?? '') } catch {} const v = j?.streams?.find(s => s.codec_type === 'video'); if (!v) throw Error(path.basename(p) + ' is not a picture or video ffmpeg can read.'); return { w: v.width, h: v.height, dur: +j.format?.duration || 0 } }
  async function addLayer(x) {
    const type = TYPES.includes(x.type) ? x.type : x.text != null ? 'text' : x.src ? 'image' : 'rect', L = { id: nextId(), type, name: '', in: 0, out: P.dur, x: P.w / 2, y: P.h / 2, keys: {} }
    if (type === 'text') Object.assign(L, { text: 'Text', size: Math.round(96 * k()), fill: '#ffffff' }); if (type === 'rect') Object.assign(L, { w: Math.round(400 * k()), h: Math.round(220 * k()), fill: '#4cc9ff' }); if (type === 'circle') Object.assign(L, { r: Math.round(120 * k()), fill: '#4cc9ff' }); if (type === 'line' || type === 'path') Object.assign(L, { fill: '', stroke: '#ffffff', strokeW: Math.max(2, Math.round(6 * k())) })
    setValues(L, x); if (x.keys && typeof x.keys === 'object') for (const [p, list] of Object.entries(x.keys)) setKeys(L, p, list, true)
    if (type === 'image' || type === 'video') { const p = path.resolve(String(L.src ?? '').replace(/^["']|["']$/g, '')); if (!fs.existsSync(p)) throw Error('There is no file at ' + p); L.src = p; const m = await probe(p); L.nat = { w: m.w, h: m.h, dur: m.dur }; if (L.w == null || x.w == null) { const f = Math.min(1, P.w * .6 / m.w, P.h * .6 / m.h); L.w = Math.round(m.w * f); L.h = Math.round(m.h * f) } }
    if (L.parent && !layer(L.parent)) L.parent = undefined; L.name = String(x.name ?? '').slice(0, 60) || (type === 'text' ? short(L.count ? 'Counter' : L.text, 30) : type[0].toUpperCase() + type.slice(1)); P.layers.push(L); return L
  }
  function setKeys(L, p, list, replace) {
    if (!ANIM.includes(p)) throw Error(`"${p}" cannot be animated. Use one of: ${ANIM.join(', ')}.`); const ks = (L.keys ??= {})[p] = replace ? [] : (L.keys[p] ?? []), out = []
    for (const x of Array.isArray(list) ? list.slice(0, 60) : []) { const t = r3(clamp(num(x?.t, 0), 0, 3600)), v = typeof DEF[p] === 'number' ? num(x?.v, null) : x?.v; if (v == null || v === '') continue; const key = { t, v: typeof v === 'number' ? r3(v) : val(v), ease: EASES.includes(x?.ease) ? x.ease : 'inOut' }; const i = ks.findIndex(y => Math.abs(y.t - t) < 1 / 240); if (i >= 0) ks[i] = key; else ks.push(key); out.push(key) }
    ks.sort((a, b) => a.t - b.t); if (!ks.length) delete L.keys[p]; return out
  }
  /* one edit, from her tools or the person's hands; returns what changed in words */
  async function apply(x) {
    const op = String(x?.op ?? '').toLowerCase()
    if (op === 'add') { const L = await addLayer(x.layer ?? x); return { id: L.id, did: `added ${L.type} ${L.id} "${L.name}"`, fade: [L.id] } }
    if (op === 'scene') { const s = x.set ?? x; if (s.name != null) P.name = String(s.name).slice(0, 80) || P.name; if (s.dur != null) P.dur = r3(clamp(num(s.dur, P.dur), .5, 600)); if (s.fps != null) P.fps = num(s.fps, 30) >= 45 ? 60 : 30; if (s.bg !== undefined) P.bg = val(s.bg) ?? ''; if (s.shape) { const tall = s.shape === 'tall'; [P.w, P.h] = tall ? [1080, 1920] : [1920, 1080] } return { did: `scene ${P.w}x${P.h}, ${P.dur}s` } }
    const L = need(x.id)
    if (op === 'edit' || op === 'set') { const s = x.set ?? Object.fromEntries(Object.entries(x).filter(([q]) => q !== 'op' && q !== 'id' && q !== 'at')), at = num(x.at, null), keyed = []
      for (const [p, v] of Object.entries(s)) if (at != null && L.keys?.[p]?.length) { setKeys(L, p, [{ t: at, v, ease: L.keys[p].find(q => Math.abs(q.t - at) < 1 / 240)?.ease ?? 'inOut' }]); keyed.push(p) } /* already animated: the change becomes a key at the playhead */
      setValues(L, Object.fromEntries(Object.entries(s).filter(([p]) => !keyed.includes(p)))); return { id: L.id, did: `changed ${L.id} (${Object.keys(s).join(', ')}${keyed.length ? '; keyed at ' + at + 's' : ''})` } }
    if (op === 'delete') { const gone = new Set([L.id, ...P.layers.filter(y => y.parent === L.id).map(y => y.id)]); P.layers = P.layers.filter(y => !gone.has(y.id)); for (const y of P.layers) if (gone.has(y.mask)) y.mask = undefined; return { did: `deleted ${L.id}` } }
    if (op === 'order') { const i = P.layers.indexOf(L); P.layers.splice(i, 1); const to = x.to === 'front' ? P.layers.length : x.to === 'back' ? 0 : clamp(Math.round(num(x.to, i)), 0, P.layers.length); P.layers.splice(to, 0, L); return { did: `moved ${L.id} to ${x.to}` } }
    if (op === 'key') { const [kk] = setKeys(L, String(x.prop), [{ t: x.t, v: x.v, ease: x.ease }]); return { id: L.id, did: `key ${L.id}.${x.prop} at ${kk?.t}s = ${JSON.stringify(kk?.v)}`, drop: kk ? [{ id: L.id, prop: x.prop, t: kk.t }] : [] } }
    if (op === 'unkey') { const ks = L.keys?.[x.prop] ?? [], i = ks.findIndex(q => Math.abs(q.t - num(x.t, -9)) < .02); if (i < 0) throw Error(`${L.id} has no ${x.prop} key at ${x.t}s.`); ks.splice(i, 1); if (!ks.length) delete L.keys[x.prop]; return { did: `removed ${L.id}.${x.prop} key at ${x.t}s` } }
    if (op === 'movekey') { const ks = L.keys?.[x.prop] ?? [], q = ks.find(q => Math.abs(q.t - num(x.from, -9)) < .02); if (!q) throw Error(`${L.id} has no ${x.prop} key at ${x.from}s.`); q.t = r3(clamp(num(x.to, q.t), 0, 3600)); ks.sort((a, b) => a.t - b.t); return { did: `moved ${L.id}.${x.prop} key to ${q.t}s` } }
    throw Error(`Unknown op "${x?.op}". Use add, edit, delete, order, key, unkey, movekey or scene.`)
  }

  // ---- telling the screen
  async function view() { const layers = await Promise.all(P.layers.map(async L => L.src ? { ...L, url: await url(L.src) } : L)); return { ...P, layers, file: fileOf(P), undo: undo.length, redo: redo.length } }
  let telling = null
  function tell(extra = {}) { const go = async () => say({ t: 'studio.motion.state', p: await view(), ...extra }); if (extra.ai || extra.now) return go(); clearTimeout(telling); telling = setTimeout(go, 50) }
  const aiOn = (on, text) => { ai = Math.max(0, ai + (on ? 1 : -1)); say({ t: 'studio.motion.ai', on: ai > 0, text: text ?? 'Tiffany is animating…' }) }
  const caption = text => say({ t: 'studio.motion.ai', on: true, text })
  const open = () => say({ t: 'studio.motion.show' })
  const brief = () => ({ name: P.name, size: `${P.w}x${P.h}`, fps: P.fps, dur: P.dur, bg: P.bg, layers: P.layers.map(L => { const { nat, ...x } = L; if (!Object.keys(x.keys ?? {}).length) delete x.keys; return x }), ...(yours.length ? { changed_by_the_person: yours.slice(-30) } : {}) })

  /* Tiffany's hand (looks/shared/studio/hand.js): before each step the screen is told where it lands (a layer's spot on the stage, or a key's place on its
     timeline row) and what she is doing, and gets a moment to get there. Keys after the first of a run follow on without waiting */
  const LEAD = o.lead ?? Math.min(PACE, 380), handOn = () => o.hand?.() !== false, nameOf = L => L?.name || (L?.text ? `“${short(L.text, 20)}”` : L?.type) || 'a layer'
  const point = async (m, lead) => { say({ t: 'studio.motion.hand', ...m }); if (lead > 0 && handOn()) await nap(lead) }

  /* her work, played: each step shown, keys dropped one by one, then the new stretch run once on their stage */
  async function steps(list, note, pace = PACE) {
    const ids = [], done = [], bad = []; let from = Infinity, to = 0
    const own = note && !/…$/.test(note) ? note : '' /* words she gave for this step herself (the defaults end in …) */
    for (const st of list) { try {
      if (st.note) caption(st.note)
      if (st.add) await point({ x: num(st.add.x, st.add.parent ? 0 : P.w / 2), y: num(st.add.y, st.add.parent ? 0 : P.h / 2), parent: st.add.parent ?? null, say: st.note || own || `Adding ${nameOf(st.add)}` }, Math.min(LEAD, pace))
      if (st.edit) await point({ id: st.edit.id ?? st.as?.id, say: st.note || own || `Changing ${nameOf(P.layers.find(l => l.id === (st.edit.id ?? st.as?.id)))}` }, Math.min(LEAD, pace))
      if (st.add) { const r = await apply({ op: 'add', layer: st.add }); ids.push(r.id); if (st.as) st.as.id = r.id; done.push(r.did); save(); tell({ ai: true, touched: [r.id], fade: [r.id], note: st.note ?? note }); await nap(pace) }
      if (st.edit) { const r = await apply({ op: 'edit', id: st.edit.id ?? st.as?.id, set: st.edit.set }); done.push(r.did); save(); tell({ ai: true, touched: [r.id], note: st.note ?? note }); await nap(pace * .5) }
      if (st.keys) for (const kx of st.keys) { const L = need(kx.id ?? kx.as?.id); if (kx.replace) setKeys(L, kx.prop, [], true)
        for (const [i, q] of (kx.list ?? []).slice(0, 60).entries()) { await point({ id: L.id, key: r3(clamp(num(q?.t, 0), 0, P.dur)), prop: kx.prop, say: st.note || own || `Animating ${nameOf(L)}: ${kx.prop}` }, i ? 0 : Math.min(LEAD, pace)); const [kk] = setKeys(L, kx.prop, [q]); if (!kk) continue; from = Math.min(from, kk.t); to = Math.max(to, kk.t); tell({ ai: true, touched: [L.id], drop: [{ id: L.id, prop: kx.prop, t: kk.t }], note: st.note ?? note }); await nap(Math.max(20, pace * .18)) }
        done.push(`keys on ${L.id}.${kx.prop}`) }
    } catch (e) { bad.push(e.message) } }
    save(); if (to > 0 && from < Infinity) { const a = Math.max(0, from - .15), b = Math.min(P.dur, Math.max(to + .35, a + .6)); tell({ ai: true, play: { from: r3(a), to: r3(b) }, note }); await nap(Math.min(3.2, b - a) * 1000 + pace * .4) } else tell({ ai: true })
    return { ids, done, bad }
  }
  const visible = async (note, f) => { open(); aiOn(true, note); try { return await serial(async () => { snap(); return await f() }) } finally { aiOn(false) } }

  // ---- presets: ready-made moves, as steps
  const C = () => ({ cx: P.w / 2, cy: P.h / 2, s: k() })
  const colourOf = (p, d) => typeof p.colour === 'string' && isColour(p.colour) ? p.colour : d
  function preset(name, p) {
    const at = r3(num(p.at, 0)), { cx, cy, s } = C(), col = colourOf(p, '#4cc9ff'), font = p.font ? { font: String(p.font) } : {}, out = [], ref = id => ({ id }), mk = () => ({})
    const target = (fallback) => { if (p.id) { need(p.id); return ref(p.id) } const as = mk(); out.push({ add: { ...fallback(), ...font }, as, note: 'Adding ' + (fallback().text ? `"${short(fallback().text, 24)}"` : 'a layer') + '…' }); return as }
    if (name === 'typewriter') { const a = target(() => ({ type: 'text', text: p.text ?? 'Type it on', x: num(p.x, cx), y: num(p.y, cy), size: num(p.size, 96 * s), fill: col }))
      const len = (p.id ? String(layer(p.id).text ?? '') : String(p.text ?? 'Type it on')).length, d = num(p.dur, clamp(len * .07, .6, 4)); out.push({ edit: { set: { revealBy: 'letter', revealStyle: 'type', cursor: true } }, as: a, note: 'Getting the letters ready…' }, { keys: [{ as: a, prop: 'reveal', replace: true, list: [{ t: at, v: 0 }, { t: r3(at + d), v: 1, ease: 'linear' }] }], note: 'The title types on…' }) }
    else if (name === 'slide-up') { const as = (p.ids?.length ? p.ids.map(id => (need(id), ref(id))) : (p.lines ?? [p.text ?? 'Slides up']).slice(0, 12).map((ln, i, l) => { const a = mk(); out.push({ add: { type: 'text', text: String(ln), x: num(p.x, cx), y: num(p.y, cy) + (i - (l.length - 1) / 2) * num(p.size, 72 * s) * 1.35, size: num(p.size, 72 * s), fill: i ? '#ffffff' : col, ...font }, as: a, note: 'Adding a line…' }); return a }))
      const st = num(p.stagger, .14), d = num(p.dur, .7); out.push({ keys: as.flatMap((a, i) => { const t0 = r3(at + i * st); return [{ as: a, ref: a, prop: 'y', rel: 70 * s, list: [{ t: t0 }, { t: r3(t0 + d), ease: 'out' }] }, { as: a, prop: 'opacity', replace: true, list: [{ t: t0, v: 0 }, { t: r3(t0 + d * .6), v: 1, ease: 'out' }] }] }), note: 'Each line slides up, one after another…' }) }
    else if (name === 'pop-in') { const a = target(() => ({ type: 'text', text: p.text ?? 'POP', x: num(p.x, cx), y: num(p.y, cy), size: num(p.size, 130 * s), fill: col })), d = num(p.dur, .55)
      out.push({ keys: [{ as: a, prop: 'scale', replace: true, list: [{ t: at, v: 0 }, { t: r3(at + d), v: 1, ease: 'overshoot' }] }, { as: a, prop: 'opacity', replace: true, list: [{ t: at, v: 0 }, { t: r3(at + d * .3), v: 1, ease: 'out' }] }], note: 'It pops in…' }) }
    else if (name === 'draw-on') { if (!p.id) throw Error('draw-on needs id: the shape, line or path to draw.'); const L = need(p.id), d = num(p.dur, 1.2); if (!L.stroke || !L.strokeW) out.push({ edit: { id: L.id, set: { stroke: typeof L.fill === 'string' && L.fill ? L.fill : col, strokeW: Math.max(2, Math.round(6 * s)) } }, note: 'Giving it an outline…' })
      out.push({ keys: [{ id: L.id, prop: 'trim', replace: true, list: [{ t: at, v: 0 }, { t: r3(at + d), v: 1, ease: 'inOut' }] }], note: 'The outline draws itself on…' }) }
    else if (name === 'counter') { const a = mk(), d = num(p.dur, 1.8); out.push({ add: { type: 'text', name: 'Counter', text: '', count: { from: num(p.from, 0), to: num(p.to, 1000), decimals: clamp(num(p.decimals, 0), 0, 4), prefix: String(p.prefix ?? ''), suffix: String(p.suffix ?? '') }, x: num(p.x, cx), y: num(p.y, cy), size: num(p.size, 150 * s), fill: col, ...font }, as: a, note: 'Adding a counter…' })
      out.push({ keys: [{ as: a, prop: 'value', replace: true, list: [{ t: at, v: 0 }, { t: r3(at + d), v: 1, ease: 'out' }] }, { as: a, prop: 'scale', replace: true, list: [{ t: at, v: .7 }, { t: r3(at + .5), v: 1, ease: 'overshoot' }] }, { as: a, prop: 'opacity', replace: true, list: [{ t: at, v: 0 }, { t: r3(at + .2), v: 1 }] }], note: 'The number counts up…' }) }
    else if (name === 'lower-third') { const W = Math.round(660 * s), H = Math.round(124 * s), x0 = num(p.x, P.w * .07), y0 = num(p.y, P.h * .8), end = r3(Math.max(at + 2.5, num(p.dur, P.dur - .2) + at)), g = mk(), bar = mk(), pan = mk(), t1 = mk(), t2 = mk()
      out.push({ add: { type: 'group', name: 'Lower third', x: x0, y: y0 }, as: g, note: 'Starting a lower third…' })
      out.push({ add: { type: 'rect', name: 'Panel', parent: '@g', x: W / 2, y: 0, w: W, h: H, fill: 'rgba(8,12,24,.82)', radius: Math.round(10 * s) }, as: pan, note: 'Laying down its panel…' }, { add: { type: 'rect', name: 'Accent', parent: '@g', x: 0, y: 0, w: Math.round(12 * s), h: H, fill: col, glow: 14 * s }, as: bar }, { add: { type: 'text', name: 'Name', parent: '@g', text: p.title ?? 'Your Name', align: 'left', x: Math.round(34 * s), y: -H * .17, size: Math.round(52 * s), fill: '#ffffff', ...font }, as: t1 }, { add: { type: 'text', name: 'Role', parent: '@g', text: p.subtitle ?? 'What they do', align: 'left', x: Math.round(36 * s), y: H * .25, size: Math.round(30 * s), weight: 500, fill: col, ...font }, as: t2 })
      out.push({ keys: [{ as: pan, prop: 'w', replace: true, list: [{ t: at, v: 0 }, { t: r3(at + .55), v: W, ease: 'out' }] }, { as: pan, prop: 'x', replace: true, list: [{ t: at, v: 0 }, { t: r3(at + .55), v: W / 2, ease: 'out' }] }, { as: bar, prop: 'h', replace: true, list: [{ t: at, v: 0 }, { t: r3(at + .35), v: H, ease: 'overshoot' }] }], note: 'The strap slides in…' })
      out.push({ keys: [{ as: t1, prop: 'reveal', replace: true, list: [{ t: r3(at + .35), v: 0 }, { t: r3(at + .9), v: 1, ease: 'out' }] }, { as: t2, prop: 'opacity', replace: true, list: [{ t: r3(at + .6), v: 0 }, { t: r3(at + 1), v: 1, ease: 'out' }] }, { as: g, prop: 'opacity', replace: true, list: [{ t: r3(end - .45), v: 1 }, { t: end, v: 0, ease: 'in' }] }], note: 'The name and role come in, and the strap leaves at the end…' }) }
    else if (name === 'logo-reveal') { const ring = mk(), word = mk(), line = mk(), R0 = Math.round(num(p.size, 120 * s) * 2.3), x = num(p.x, cx), y = num(p.y, cy)
      out.push({ add: { type: 'circle', name: 'Ring', x, y, r: R0, fill: '', stroke: col, strokeW: Math.round(7 * s), glow: 22 * s }, as: ring, note: 'Drawing a ring…' })
      out.push({ add: { type: 'text', name: 'Logo', text: p.text ?? 'LOGO', x, y, size: num(p.size, 120 * s), fill: '#ffffff', glowColour: col, spacing: Math.round(6 * s), ...font }, as: word, note: 'Placing the name…' }, { add: { type: 'line', name: 'Underline', x, y: y + num(p.size, 120 * s) * .85, x1: -R0 * .6, x2: R0 * .6, y1: 0, y2: 0, stroke: col, strokeW: Math.round(5 * s), glow: 12 * s }, as: line })
      out.push({ keys: [{ as: ring, prop: 'trim', replace: true, list: [{ t: at, v: 0 }, { t: r3(at + 1.1), v: 1, ease: 'inOut' }] }, { as: ring, prop: 'rotation', replace: true, list: [{ t: at, v: -90 }, { t: r3(at + 1.4), v: 0, ease: 'out' }] }], note: 'The ring draws itself on…' })
      out.push({ keys: [{ as: word, prop: 'scale', replace: true, list: [{ t: r3(at + .7), v: .4 }, { t: r3(at + 1.25), v: 1, ease: 'overshoot' }] }, { as: word, prop: 'opacity', replace: true, list: [{ t: r3(at + .7), v: 0 }, { t: r3(at + .9), v: 1 }] }, { as: word, prop: 'glow', replace: true, list: [{ t: r3(at + .8), v: 0 }, { t: r3(at + 1.3), v: 46 * s, ease: 'out' }, { t: r3(at + 2.2), v: 20 * s, ease: 'inOut' }] }, { as: line, prop: 'trim', replace: true, list: [{ t: r3(at + 1.1), v: 0 }, { t: r3(at + 1.8), v: 1, ease: 'out' }] }], note: 'The name pops in and glows…' }) }
    else if (name === 'word-pop') { const words = String(p.text ?? 'Make it move').split(/\s+/).filter(Boolean).slice(0, 16), d = num(p.dur, .42), last = num(p.hold, P.dur)
      words.forEach((w, i) => { const a = mk(), t0 = r3(at + i * d); out.push({ add: { type: 'text', name: w, text: w.toUpperCase(), x: num(p.x, cx), y: num(p.y, cy), size: num(p.size, 170 * s), fill: i % 2 ? '#ffffff' : col, in: t0, out: i < words.length - 1 ? r3(t0 + d) : last, ...font }, as: a, note: `“${w}”…` }, { keys: [{ as: a, prop: 'scale', list: [{ t: t0, v: 1.7 }, { t: r3(t0 + Math.min(.28, d * .7)), v: 1, ease: 'overshoot' }] }, { as: a, prop: 'rotation', list: [{ t: t0, v: i % 2 ? 7 : -7 }, { t: r3(t0 + Math.min(.28, d * .7)), v: 0, ease: 'out' }] }] }) }) }
    else if (name === 'wipe') { const a = mk(), d = num(p.dur, .9); out.push({ add: { type: 'rect', name: 'Wipe', x: -P.w, y: cy, w: P.w * 1.3, h: P.h * 1.6, rotation: 8, fill: col }, as: a, note: 'A colour wipe…' }, { keys: [{ as: a, prop: 'x', replace: true, list: [{ t: at, v: -P.w * .75 }, { t: r3(at + d / 2), v: cx, ease: 'inOut' }, { t: r3(at + d), v: P.w * 1.75, ease: 'inOut' }] }], note: 'It sweeps across…' }) }
    else throw Error(`Unknown preset "${name}". Use one of: ${PRESETS.join(', ')}.`)
    return out
  }
  /* placeholders between steps: "@g" is the group made first; a key with rel moves from that far below to where the layer is */
  async function runPreset(name, p, pace) {
    const list = preset(name, p), group = list.find(x => x.add?.type === 'group')?.as
    for (const st of list) { if (st.add?.parent === '@g') st.add.parent = undefined, st.parentAs = group; if (st.keys) for (const kx of st.keys) if (kx.rel != null) kx.relative = true }
    /* steps runs them; parents and relative keys are filled in as ids appear */
    const ran = { ids: [], done: [], bad: [] }
    for (const st of list) { if (st.parentAs) st.add.parent = st.parentAs.id; if (st.keys) for (const kx of st.keys) if (kx.relative) { const L = need(kx.as?.id ?? kx.id), y = L.keys?.y?.length ? L.keys.y.at(-1).v : L.y; kx.list = [{ ...kx.list[0], v: y + kx.rel }, { ...kx.list[1], v: y }]; kx.replace = true; delete kx.relative }
      const r = await steps([st], st.note ?? 'Tiffany is animating…', pace); ran.ids.push(...r.ids); ran.done.push(...r.done); ran.bad.push(...r.bad) }
    return ran
  }
  /* starter templates: built from the presets, step by step like Tiffany */
  async function template(k0, pace = PACE * .5) {
    if (!TEMPLATES[k0]) throw Error('There is no such template.')
    saveNow(); P = blank(true); P.name = TEMPLATES[k0]; undo = []; redo = []; yours = []; const s = k(), { cx, cy } = C(); tell({ now: true })
    const R2 = (n, p) => runPreset(n, p, pace)
    if (k0 === 'intro') { P.bg = { type: 'radial', stops: [[0, '#10203a'], [1, '#04060c']] }; await R2('logo-reveal', { text: 'YOUR CHANNEL', colour: '#4cc9ff', at: .2 }); await R2('slide-up', { lines: ['New videos every week'], y: cy + 330 * s, size: 44 * s, at: 1.7, colour: '#9fe7ff' }) }
    if (k0 === 'lower-third') { P.bg = ''; await R2('lower-third', { title: 'Alex Morgan', subtitle: 'Host, The Weekly Build', colour: '#ffb02e', at: .3 }) }
    if (k0 === 'title') { P.bg = '#0d1117'; await R2('typewriter', { text: 'THE BIG IDEA', size: 140 * s, colour: '#ffffff', at: .3, y: cy - 30 * s }); const ln = await steps([{ add: { type: 'line', name: 'Rule', x: cx, y: cy + 80 * s, x1: -360 * s, x2: 360 * s, y1: 0, y2: 0, stroke: '#ff5d73', strokeW: 6 * s } }], 'Adding a rule…', pace); await R2('draw-on', { id: ln.ids[0], at: 1.3, dur: .8 }); await R2('slide-up', { lines: ['Chapter one'], y: cy + 160 * s, size: 48 * s, at: 1.8, colour: '#ff5d73' }) }
    if (k0 === 'counter') { P.bg = { type: 'linear', stops: [[0, '#0b132b'], [1, '#1c2541']], angle: 90 }; const ring = await steps([{ add: { type: 'circle', name: 'Ring', x: cx, y: cy - 20 * s, r: 300 * s, fill: '', stroke: '#5bc0be', strokeW: 10 * s, glow: 16 * s } }], 'Adding a ring…', pace); await R2('draw-on', { id: ring.ids[0], at: .2, dur: 1.8 }); await R2('counter', { to: 12500, suffix: '+', colour: '#ffffff', at: .3, dur: 1.8, y: cy - 40 * s }); await R2('slide-up', { lines: ['subscribers this year'], y: cy + 90 * s, size: 46 * s, colour: '#5bc0be', at: 1.4 }) }
    if (k0 === 'subscribe') { P.bg = ''; const g = await steps([{ add: { type: 'group', name: 'Subscribe button', x: cx, y: P.h * .78 } }], 'Starting a subscribe button…', pace); const gid = g.ids[0]
      await steps([{ add: { type: 'rect', name: 'Button', parent: gid, w: 470 * s, h: 120 * s, radius: 60 * s, fill: '#ff2d55', shadow: { colour: 'rgba(0,0,0,.45)', blur: 24 * s, y: 10 * s } } }, { add: { type: 'text', name: 'Subscribe', parent: gid, text: 'SUBSCRIBE', size: 54 * s, fill: '#ffffff', spacing: 3 * s, out: 1.9 } }, { add: { type: 'text', name: 'Subscribed', parent: gid, text: 'SUBSCRIBED ✓', size: 50 * s, fill: '#ffffff', in: 1.9 } }], 'Adding the button…', pace)
      await R2('pop-in', { id: gid, at: .2, dur: .6 }); const btn = P.layers.find(l => l.parent === gid && l.type === 'rect'); await steps([{ keys: [{ id: btn.id, prop: 'fill', replace: true, list: [{ t: 1.75, v: '#ff2d55' }, { t: 1.95, v: '#3a3f4b', ease: 'out' }] }, { id: gid, prop: 'scale', list: [{ t: 1.8, v: .92, ease: 'out' }, { t: 2.05, v: 1, ease: 'spring' }] }] }], 'It is pressed: subscribed…', pace) }
    if (k0 === 'quote') { P.bg = '#101418'; await R2('pop-in', { text: '“', size: 320 * s, colour: '#e9c46a', y: cy - 230 * s, at: .2 }); const q = await steps([{ add: { type: 'text', name: 'Quote', text: 'Your words here,\nsaid simply.', size: 92 * s, fill: '#ffffff', y: cy, revealBy: 'word', reveal: 0 } }], 'Writing the quote…', pace); await steps([{ keys: [{ id: q.ids[0], prop: 'reveal', replace: true, list: [{ t: .6, v: 0 }, { t: 2.2, v: 1, ease: 'linear' }] }] }], 'The words come in one by one…', pace); await R2('slide-up', { lines: ['— Your name'], y: cy + 190 * s, size: 46 * s, colour: '#e9c46a', at: 2.3 }) }
    save(); tell({ ai: true, play: { from: 0, to: Math.min(P.dur, 4) }, note: 'Here it is' }); return P
  }

  // ---- rendering: the render page runs the same drawing file as the stage
  const policy = nonce => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob: file:; media-src file: blob:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">`
  function page(S) {
    const nonce = crypto.randomBytes(9).toString('base64url'), js = v => JSON.stringify(v).replace(/</g, '\\u003c'), media = Object.fromEntries(S.layers.filter(L => L.src && fs.existsSync(L.src)).map(L => [L.id, { u: pathToFileURL(L.src).href, video: L.type === 'video' }]))
    return `<!doctype html><html><head><meta charset="utf-8">${policy(nonce)}</head><body><script nonce="${nonce}">
${DRAW_SRC.replace(/^export /gm, '').replace(/<\/script/gi, '<\\/script')}
const S = ${js(S)}, MEDIA = ${js(media)}, cv = document.createElement('canvas'); cv.width = S.w; cv.height = S.h; const g = cv.getContext('2d'), els = {}, spare = {}
window.ready = (async () => { for (const [id, m] of Object.entries(MEDIA)) { if (m.video) { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = m.u; await new Promise(r => { v.onloadeddata = r; v.onerror = r; setTimeout(r, 8000) }); els[id] = { el: v, w: v.videoWidth, h: v.videoHeight, video: true } } else { const i = new Image(); i.src = m.u; try { await i.decode() } catch {} els[id] = { el: i, w: i.naturalWidth, h: i.naturalHeight } } } await document.fonts.load('700 40px Bahnschrift').catch(() => {}); return true })()
const seek = async t => { for (const L of S.layers) { const m = els[L.id]; if (!m?.video) continue; const want = Math.max(0, Math.min(m.el.duration - .01, t - (L.in ?? 0) + (L.from ?? 0))); if (Math.abs(m.el.currentTime - want) > .001) { m.el.currentTime = want; await new Promise(r => { m.el.onseeked = r; setTimeout(r, 2000) }) } } }
window.frameAt = async (t, kind, alpha, scale = 1) => { await seek(t); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S.w, S.h); if (!alpha && !S.bg) { g.fillStyle = '#000'; g.fillRect(0, 0, S.w, S.h) }
  drawScene(g, S, t, { noBg: !!alpha, media: L => els[L.id] ?? null, canvas: (w, h, n = '') => { const k = w + 'x' + h + n; if (!spare[k]) { spare[k] = document.createElement('canvas'); spare[k].width = w; spare[k].height = h } return spare[k] } })
  let c = cv; if (scale !== 1) { c = document.createElement('canvas'); c.width = Math.round(S.w * scale); c.height = Math.round(S.h * scale); c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height) } return c.toDataURL(kind === 'png' ? 'image/png' : 'image/jpeg', .95).split(',')[1] }
</script></body></html>`
  }
  function run(exe, args, { cwd = WORK, T, progress } = {}) {
    return new Promise((ok, no) => { const p = track(spawn(exe, T ? ['-hide_banner', '-nostdin', '-progress', 'pipe:1', ...args] : args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })); let out = '', err = ''
      p.stdout.on('data', d => { out += d; if (T && progress) { const m = [...String(d).matchAll(/out_time_us=(\d+)/g)].pop(); if (m) progress(clamp(+m[1] / 1e6 / T, 0, 1)) } if (out.length > 4e6) out = out.slice(-1e6) }); p.stderr.on('data', d => { err = (err + d).slice(-6000) })
      p.on('error', no); p.on('close', code => code === 0 ? ok({ out, err }) : no(Error((err.trim().split('\n').slice(-2).join(' ') || 'ffmpeg stopped') + ` (exit ${code})`))); if (job) job.p = p })
  }
  /** a still of time t, as the stage draws it */
  async function frame(t, to) { t = clamp(num(t, 0), 0, P.dur); const S = JSON.parse(JSON.stringify(P)); to ??= path.join(DIR, 'frames', `frame-${P.id}-${Math.round(t * 1000)}.png`); fs.mkdirSync(path.dirname(to), { recursive: true })
    return R.turn(async () => { const tb = await R.tab(S.w, S.h, page(S)); try { fs.writeFileSync(to, Buffer.from(await R.evalv(tb.s, `frameAt(${t}, 'png', false)`), 'base64')); return to } finally { tb.close() } }) }
  const videos = () => path.join(os.homedir(), 'Videos')
  const EXT = { mp4: '.mp4', webm: '.webm', mov: '.mov', png: '' }
  const outPath = (p, kind) => { p = String(p ?? '').trim(); if (!p) p = path.join(videos(), (P.name.replace(/[^\w\- ]+/g, '').trim() || 'motion') + (kind === 'png' ? '-frames' : EXT[kind])); if (kind !== 'png' && !p.toLowerCase().endsWith(EXT[kind])) p += EXT[kind]; return path.resolve(p) }
  /** every frame drawn in the hidden Edge, then made a film by ffmpeg (the graphics card's encoder for MP4, encoders.mjs) */
  async function render(kind = 'mp4', to, fps) {
    if (job) throw Error('An export is already running. It has to finish first.'); kind = EXT[kind] !== undefined ? kind : 'mp4'; to = outPath(to, kind); fps = num(fps, P.fps) >= 45 ? 60 : 30
    const S = JSON.parse(JSON.stringify(P)), n = Math.max(1, Math.round(S.dur * fps)), alpha = kind !== 'mp4', ext = alpha ? 'png' : 'jpg', tmp = path.join(WORK, 'frames-' + crypto.randomUUID().slice(0, 8)), t0 = Date.now(); fs.mkdirSync(tmp, { recursive: true })
    job = { kind, to, p: null }; let last = 0; const prog = p => { if (Date.now() - last > 120 || p >= 1) { last = Date.now(); say({ t: 'studio.motion.progress', p: r3(p), to, kind }) } }
    try {
      prog(0); let drawn = 0
      await R.turn(async () => { const tb = await R.tab(S.w, S.h, page(S)); try { for (let i = 0; i < n; i++) { fs.writeFileSync(path.join(tmp, `f${String(i).padStart(5, '0')}.${ext}`), Buffer.from(await R.evalv(tb.s, `frameAt(${r3(i / fps)}, '${alpha ? 'png' : 'jpeg'}', ${alpha})`), 'base64')); drawn++; prog(drawn / n * (kind === 'png' ? 1 : .8)) } } finally { tb.close() } })
      const frameSecs = r3((Date.now() - t0) / 1000), inp = ['-framerate', String(fps), '-i', path.join(tmp, `f%05d.${ext}`)]; let how = '', by = ''
      fs.mkdirSync(path.dirname(to), { recursive: true })
      if (kind === 'png') { fs.rmSync(to, { recursive: true, force: true }); fs.renameSync(tmp, to); how = 'png' }
      else { const go = v => run(FF, ['-y', ...inp, ...v, '-frames:v', String(n), to], { T: n / fps, progress: p => prog(.8 + p * .2) })
        if (kind === 'mp4') { const e = await ENC.plan('h264', { ...LOOKS.motion, b: S.h * S.w > 2.1e6 ? '20M' : '14M' }), tail = ['-pix_fmt', 'yuv420p', '-movflags', '+faststart'], soft = async () => { await go([...e.sw, ...tail]); how = e.swEnc; by = LABEL.sw }
          if (!e.hw) await soft(); else try { await go([...e.hw, ...tail]); how = e.enc; by = e.label } catch { await soft() } /* the card's encoder gave up: the processor does it */ }
        if (kind === 'webm') { await go(['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '6M', '-auto-alt-ref', '0', '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1']); how = 'vp9 with alpha' }
        if (kind === 'mov') { await go(['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-vendor', 'apl0']); how = 'prores 4444' } }
      const secs = r3((Date.now() - t0) / 1000); say({ t: 'studio.motion.progress', p: 1, done: true, to, kind, secs }); return { to, how, by: by || LABEL.sw, secs, frameSecs, frames: n, fps }
    } catch (e) { say({ t: 'studio.motion.progress', p: 0, done: true, err: e.message, kind }); throw e } finally { job = null; fs.rm(tmp, { recursive: true, force: true }, () => {}) }
  }

  // ---- her tools, through the desktop's MCP door
  const say1 = (q, d) => short(q.about, 80) || d
  async function call(name, q) {
    try {
      if (name === 'motion_state') { open(); tell({ now: true }); const b = brief(); yours = []; return { text: JSON.stringify(b) } }
      if (name === 'motion_scene') return await visible(say1(q, q.new ? 'Setting up a new scene…' : 'Changing the scene…'), async () => { if (q.new) { saveNow(); P = blank(q.shape !== 'tall'); undo = []; redo = []; yours = [] } await apply({ op: 'scene', set: q }); save(); tell({ ai: true }); await nap(PACE); return { text: JSON.stringify({ name: P.name, size: `${P.w}x${P.h}`, dur: P.dur, fps: P.fps, bg: P.bg }) } })
      if (name === 'motion_layer') { const ops = typeof q.ops === 'string' ? JSON.parse(q.ops) : q.ops; if (!Array.isArray(ops) || !ops.length) return { bad: true, text: 'ops must be a list.' }
        return await visible(say1(q, 'Building the scene…'), async () => { const done = [], bad = [], ids = []; for (const x of ops.slice(0, 60)) { try { const st = String(x?.op ?? 'add').toLowerCase(); if (st === 'add') { const r = await steps([{ add: x, note: say1(q, `Adding ${x.type ?? 'a layer'}${x.text ? ` “${short(x.text, 24)}”` : ''}…`) }], ''); if (r.bad.length) throw Error(r.bad[0]); ids.push(...r.ids); done.push(...r.done) } else { const r = await apply({ ...x, op: st }); done.push(r.did); save(); tell({ ai: true, touched: [r.id ?? x.id].filter(Boolean), note: say1(q, 'Changing a layer…') }); await nap(PACE * .5) } } catch (e) { bad.push(`${x?.op ?? 'add'}: ${e.message}`) } }
          return { bad: !done.length && !!bad.length, text: JSON.stringify({ ids, done, failed: bad }) } }) }
      if (name === 'motion_keys') { const ks = typeof q.keys === 'string' ? JSON.parse(q.keys) : q.keys; if (!Array.isArray(ks) || !ks.length) return { bad: true, text: 'keys must be a list of {id, prop, list}.' }
        return await visible(say1(q, 'Setting keyframes…'), async () => { const r = await steps([{ keys: ks.map(x => ({ id: String(x.id), prop: String(x.prop), list: x.list ?? x.keys ?? [], replace: !!(x.replace ?? q.replace) })) }], say1(q, 'Setting keyframes…')); return { bad: !r.done.length, text: JSON.stringify({ done: r.done, failed: r.bad }) } }) }
      if (name === 'motion_preset') return await visible(say1(q, `A ${q.preset} move…`), async () => { const r = await runPreset(String(q.preset), q); return { bad: !r.done.length && !!r.bad.length, text: JSON.stringify({ made: r.ids, done: r.done.length, failed: r.bad }) } })
      if (name === 'motion_preview_frame') { open(); aiOn(true, 'Tiffany is looking at a frame…'); try { const t = clamp(num(q.t, 0), 0, P.dur), f = await frame(t); say({ t: 'studio.motion.frame', at: r3(t), path: f }); return { text: `The frame at ${t}s is ${f} (a PNG; read it to see it).` } } finally { aiOn(false) } }
      if (name === 'motion_export') { open(); aiOn(true, 'Tiffany is exporting…'); try { const r = await render(q.kind, q.path, q.fps); toast('Exported ' + path.basename(r.to) + (r.how === 'png' ? '' : ' with ' + r.by)); return { text: `Saved ${r.to} (${r.frames} frames at ${r.fps} fps, ${r.how}, exported with ${r.by}, took ${r.secs}s).` } } finally { aiOn(false) } }
      if (name === 'motion_to_video') return { text: await toVideo(q.at) }
      return { bad: true, text: 'There is no such motion tool.' }
    } catch (e) { return { bad: true, text: e.message } }
  }
  /* the export, onto the video studio's timeline */
  async function toVideo(at) { if (!o.video) throw Error('The video studio is not here.'); aiOn(true, 'Sending it to Video…'); try { const r = await render('mp4', path.join(DIR, 'exports', (P.name.replace(/[^\w\- ]+/g, '').trim() || 'motion') + '-' + P.id + '-' + Date.now().toString(36) + '.mp4')); const v = await o.video.call('video_add', { path: r.to, track: 'video', ...(at != null ? { at: num(at, 0) } : {}) }); if (v.bad) throw Error(v.text); toast('Sent to Video'); return `Exported ${r.to} and put it on the video timeline: ${v.text}` } finally { aiOn(false) } }

  // ---- the screen's messages: the person's own edits (each one undoable), undo and redo, templates, exports
  const act = {
    'studio.motion.open': () => { open(); tell({ now: true }) },
    'studio.motion.hello': () => tell({ now: true }),
    'studio.motion.edit': ({ ops }) => serial(async () => { if (!Array.isArray(ops) || !ops.length) return; snap(); const did = []; for (const x of ops.slice(0, 100)) try { did.push((await apply(x)).did) } catch (e) { toast(e.message) } if (did.length) yours.push(...did.map(d => d.replace(/^/, ''))); if (!did.length) undo.pop(); save(); tell({ now: true, mine: true }) }),
    'studio.motion.undo': () => serial(async () => { if (!undo.length) return; redo.push(JSON.stringify(P)); P = JSON.parse(undo.pop()); yours.push('undid the last change'); save(); tell({ now: true }) }),
    'studio.motion.redo': () => serial(async () => { if (!redo.length) return; undo.push(JSON.stringify(P)); P = JSON.parse(redo.pop()); yours.push('redid a change'); save(); tell({ now: true }) }),
    'studio.motion.new': ({ shape }) => serial(async () => { saveNow(); P = blank(shape !== 'tall'); undo = []; redo = []; yours = []; saveNow(); tell({ now: true }) }),
    'studio.motion.template': ({ k: k0 }) => visible('Building the ' + (TEMPLATES[k0] ?? 'template').toLowerCase() + '…', () => template(k0)).catch(e => toast(e.message)),
    'studio.motion.export': ({ kind, fps }) => render(kind, null, fps).then(r => toast('Exported ' + path.basename(r.to) + (r.how === 'png' ? '' : ' with ' + r.by))).catch(e => toast(e.message)),
    'studio.motion.to-video': () => toVideo().catch(e => toast(e.message)),
    'studio.motion.stop': () => { if (job?.p) try { job.p.kill() } catch {} },
  }
  return { TOOLS, call, act, tool: n => /^motion_/.test(String(n)), state: () => P, brief, frame, render, template, page, close: () => { saveNow(); own?.close(); R.close() } }
}
