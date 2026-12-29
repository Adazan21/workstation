// The video studio, engine side: the project (a timeline as JSON), the AI's tools, and every render by ffmpeg on this PC.
// The screen (looks/shared/studio/video.js) draws it and sends the person's edits; the AI's edits arrive through the desktop's MCP door
// (bridge.mjs -> engine.mjs door -> call() here) and are played onto the timeline one step at a time, so the person watches them happen.
// Messages to the screen are all studio.video.*. Projects are saved as JSON in <data>/studio/video/.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { viewer, findFile, kindOf } from '../viewer.mjs'
import { paperMaker, TOOLS as PAPER, who } from './paper.mjs' /* paper edit: the cut-paper look, its renders and its voice (studio/paper.mjs) */

const HERE = path.dirname(fileURLToPath(import.meta.url))
const nap = ms => new Promise(r => setTimeout(r, ms))
const TRACKS = ['video', 'title', 'audio', 'music'] /* top to bottom; titles sit over the picture, music is mixed under everything */
const r3 = n => Math.round(n * 1000) / 1000
const num = (v, d) => Number.isFinite(+v) && v !== null && v !== '' ? +v : d
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const findFfmpeg = () => [process.env.WORKSTATION_FFMPEG, path.join(HERE, '..', '..', 'tools', 'ffmpeg', 'ffmpeg.exe'), 'D:\\Workstation\\tools\\ffmpeg\\ffmpeg.exe'].find(p => p && fs.existsSync(p)) ?? 'ffmpeg'
const FONT = ['C:\\Windows\\Fonts\\bahnschrift.ttf', 'C:\\Windows\\Fonts\\segoeui.ttf', 'C:\\Windows\\Fonts\\arial.ttf'].find(p => fs.existsSync(p))

export const TOOLS = [
  { name: 'video_state', description: "The person's video studio timeline as JSON: the media in the bin, every clip (id, track, at, len, in, vol, fades, title text) and the total length in seconds. Tracks: video, title, audio, music. Call it first, before editing, and opens the studio on their screen.", parameters: { type: 'object', properties: {} } },
  { name: 'video_add', description: 'Adds a video, picture or sound file from this PC to the timeline, gliding into place on the screen as they watch. track is video, audio or music (pictures and videos go on video; sounds on audio or music). at is the time in seconds on the timeline; leave it out to put it at the end of that track. Returns the new clip id.', parameters: { type: 'object', properties: { path: { type: 'string', description: 'Full path of the file' }, track: { type: 'string', enum: ['video', 'audio', 'music'] }, at: { type: 'number', description: 'Seconds from the start of the timeline' }, len: { type: 'number', description: 'Optional: how many seconds of it to use' }, in: { type: 'number', description: 'Optional: where in the file to start, in seconds' } }, required: ['path'] } },
  { name: 'video_edit', description: 'Edits the timeline live on their screen, one operation after another, each animated so they can watch. ops is an array, each one of:\n{op:"move",id,at,track?}\n{op:"trim",id,in?,len?,head?,tail?} (in/len set the source start and length; head/tail cut that many seconds off the start/end)\n{op:"split",id,t} (t = timeline time; returns the new clip id)\n{op:"delete",id,ripple?} (ripple closes the gap)\n{op:"title",text,at,len,pos?:"centre"|"lower"|"top",size?:0.04-0.2 of the height,id?} (adds a title, or changes one when id is given)\n{op:"fade",id,in?,out?,cross?} (fade from/to black in seconds; cross = crossfade from the clip before it on the same track, which slides this clip and the ones after it to overlap)\n{op:"volume",id,vol} (0 silent, 1 as is, up to 2)\n{op:"add",path,track,at?}\n{op:"name",name} (names the project).', parameters: { type: 'object', properties: { ops: { type: 'array', items: { type: 'object' } } }, required: ['ops'] } },
  { name: 'video_preview_frame', description: 'Renders the edit at time t (seconds) as a PNG still, exactly as it will export (titles, fades and crossfades included), shows it in the studio preview, and returns its path so you can look at it with your Read tool.', parameters: { type: 'object', properties: { t: { type: 'number' } }, required: ['t'] } },
  { name: 'video_export', description: 'Renders the whole edit to an MP4 on the graphics card (AMD), with a progress bar on their screen, and waits until it is done. preset: "1080p" (H.264, default), "hevc" (smaller), "av1" (smallest), "720p" or "proxy" (quick, small). path is where to save it (default: their Videos folder).', parameters: { type: 'object', properties: { path: { type: 'string' }, preset: { type: 'string', enum: ['1080p', 'hevc', 'av1', '720p', 'proxy'] } } } },
].map(f => ({ type: 'function', function: f })).concat(PAPER)

/// o: { data, say, toast?, ffmpeg?, track?, link?(path) -> Promise<url>, roots?() -> folders to look in for dropped files, pace? ms between the AI's steps, synth?(text) -> { pcm, rate } (Tiffany's voice, for paper edits),
///      hand?() -> false while Tiffany's hand is switched off, lead? ms her hand gets to reach a spot before the change lands there }
export function videoStudio(o) {
  const say = o.say, toast = o.toast ?? (() => {}), track = o.track ?? (p => p), FF = o.ffmpeg ?? findFfmpeg(), PROBE = FF.replace(/ffmpeg(\.exe)?$/i, m => m.replace('ffmpeg', 'ffprobe'))
  const DIR = path.join(o.data, 'studio', 'video'), CACHE = path.join(DIR, 'cache'), WORK = path.join(DIR, 'work'), PACE = o.pace ?? 420, LEAD = o.lead ?? Math.min(PACE, 380), handOn = () => o.hand?.() !== false
  fs.mkdirSync(CACHE, { recursive: true }); fs.mkdirSync(WORK, { recursive: true })
  const paper = paperMaker({ dir: path.join(DIR, 'paper', 'work'), ff: FF, track, synth: o.synth }), PDIR = () => path.join(DIR, 'paper', P.id)
  // the screen needs addresses for local files: the desktop's file viewer, or a private one of its own (same code, same random keys)
  let own = null, got = null
  const link = o.link ?? (async p => { own ??= viewer({ say: m => { got = m.url } }); for (let i = 0; i < 60; i++) { got = null; if (!own.show(p)) return null; if (got && !/:0\//.test(got)) return got; await nap(50) } return null })
  const urls = new Map() /* path -> url */, url = async p => { if (!p) return null; if (!urls.has(p)) { const u = await link(p); if (u) urls.set(p, u) } return urls.get(p) ?? null }
  const blank = () => ({ v: 1, id: crypto.randomUUID().slice(0, 8), name: 'Untitled edit', w: 1920, h: 1080, fps: 30, media: [], clips: [], made: Date.now(), at: Date.now() })
  const fileOf = p => path.join(DIR, (p.name.replace(/[^\w\- ]+/g, '').trim() || 'edit') + '-' + p.id + '.json')
  let P = (() => { try { const cur = JSON.parse(fs.readFileSync(path.join(DIR, 'current.json'), 'utf8')); return { ...blank(), ...JSON.parse(fs.readFileSync(cur.file, 'utf8')) } } catch { return blank() } })()
  let saving = null, busy = Promise.resolve(), ai = 0, job = null
  const save = () => { clearTimeout(saving); saving = setTimeout(saveNow, 300) }
  function saveNow() { clearTimeout(saving); P.at = Date.now(); const f = fileOf(P); try { fs.writeFileSync(f + '.tmp', JSON.stringify(P, null, 1)); fs.renameSync(f + '.tmp', f); fs.writeFileSync(path.join(DIR, 'current.json'), JSON.stringify({ file: f })) } catch (e) { console.error('studio.video save', e.message) } }
  const serial = f => (busy = busy.then(f, f))

  // ---- the timeline
  const media = id => P.media.find(m => m.id === id), clip = id => P.clips.find(c => c.id === id)
  const nextId = k => { let n = 1; const ids = new Set([...P.clips, ...P.media].map(x => x.id)); while (ids.has(k + n)) n++; return k + n }
  const end = c => c.at + c.len, onTrack = t => P.clips.filter(c => c.track === t).sort((a, b) => a.at - b.at)
  const total = () => r3(Math.max(0, ...P.clips.map(end)))
  const before = c => onTrack(c.track).filter(x => x.id !== c.id && x.at < c.at).pop()
  async function probe(p) {
    const out = await run(PROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', p]).catch(() => null), j = (() => { try { return JSON.parse(out?.out ?? '') } catch { return null } })()
    const k = kindOf(p), v = j?.streams?.find(s => s.codec_type === 'video'), a = j?.streams?.find(s => s.codec_type === 'audio'), still = k === 'image' || (v && !a && !(+j?.format?.duration > 0.2))
    if (!j || (!v && !a)) throw Error(`${path.basename(p)} is not a video, picture or sound ffmpeg can read.`)
    return { kind: still ? 'image' : v ? 'video' : 'audio', dur: still ? 5 : r3(+j.format?.duration || +v?.duration || +a?.duration || 0), w: v?.width ?? 0, h: v?.height ?? 0, audio: !!a && !still }
  }
  async function bring(p) {
    p = path.resolve(String(p ?? '').replace(/^["']|["']$/g, '')); if (!fs.existsSync(p) || !fs.statSync(p).isFile()) throw Error('There is no file at ' + p)
    let m = P.media.find(x => x.path.toLowerCase() === p.toLowerCase()); if (m) return m
    m = { id: nextId('m'), path: p, name: path.basename(p), ...(await probe(p)) }; P.media.push(m); pictures(m); return m
  }
  // a film strip for video clips and a wave for sounds, made once per file in the background
  async function pictures(m) {
    const h = crypto.createHash('sha1').update(m.path + fs.statSync(m.path).mtimeMs).digest('hex').slice(0, 16), strip = path.join(CACHE, h + '-strip.jpg'), wave = path.join(CACHE, h + '-wave.png')
    if (m.kind !== 'audio' && !fs.existsSync(strip)) await run(FF, m.kind === 'image' ? ['-y', '-i', m.path, '-vf', 'scale=-2:72', '-frames:v', '1', strip] : ['-y', '-skip_frame', 'nokey', '-i', m.path, '-vf', `fps=${(10 / Math.max(m.dur, .5)).toFixed(4)},scale=128:72:force_original_aspect_ratio=increase,crop=128:72,tile=10x1`, '-frames:v', '1', '-an', strip]).catch(() => {})
    if ((m.kind === 'audio' || m.audio) && !fs.existsSync(wave)) await run(FF, ['-y', '-i', m.path, '-filter_complex', 'aformat=channel_layouts=mono,showwavespic=s=1200x64:colors=0x7fb4ff', '-frames:v', '1', wave]).catch(() => {})
    if (fs.existsSync(strip)) m.strip = strip; if (fs.existsSync(wave)) m.wave = wave; tell()
  }
  const placeAt = (t, len) => r3(Math.max(0, ...onTrack(t).map(end)))
  async function add({ path: p, track: t, at, len, in: from }) {
    const m = await bring(p); t = TRACKS.includes(t) && t !== 'title' ? t : m.kind === 'audio' ? 'audio' : 'video'
    if (m.kind === 'audio' && t === 'video') t = 'audio'; if (m.kind !== 'audio' && (t === 'audio' || t === 'music') && !m.audio) t = 'video'
    const s = clamp(num(from, 0), 0, Math.max(0, m.dur - .1)), l = clamp(num(len, m.dur - s), .1, m.kind === 'image' ? 3600 : m.dur - s)
    const c = { id: nextId('c'), track: t, src: m.id, at: r3(Math.max(0, num(at, placeAt(t)))), in: r3(s), len: r3(l), vol: 1, fadeIn: 0, fadeOut: 0, xfade: 0 }; P.clips.push(c); return c
  }
  function need(id) { const c = clip(id); if (!c) throw Error(`There is no clip "${id}". Call video_state to see the ids.`); return c }
  const room = c => c.src ? (media(c.src)?.kind === 'image' ? 3600 : media(c.src)?.dur ?? c.len) : 3600
  // one edit; returns what changed, for the screen's animation and the AI's reply
  async function apply(x) {
    const op = String(x?.op ?? '').toLowerCase()
    if (op === 'add') { const c = await add(x); return { id: c.id, did: `added ${media(c.src).name} as ${c.id} on ${c.track} at ${c.at}s` } }
    if (op === 'name') { P.name = String(x.name ?? '').slice(0, 80) || P.name; return { did: 'named it ' + P.name } }
    if (op === 'title') {
      const c = x.id ? need(x.id) : { id: nextId('t'), track: 'title', at: 0, len: 3, in: 0, vol: 1, fadeIn: .4, fadeOut: .4, xfade: 0, pos: 'centre', size: .09 }
      if (c.track !== 'title') throw Error(c.id + ' is not a title.'); if (x.text != null) c.text = String(x.text).slice(0, 300); if (!c.text) throw Error('A title needs text.')
      if (x.at != null) c.at = r3(Math.max(0, num(x.at, 0))); if (x.len != null) c.len = r3(clamp(num(x.len, 3), .2, 600)); if (x.pos) c.pos = ['centre', 'center', 'lower', 'top'].includes(x.pos) ? x.pos.replace('center', 'centre') : 'centre'; if (x.size != null) c.size = clamp(num(x.size, .09), .03, .25)
      if (c.look && (x.text != null || x.key != null)) { if (x.key != null) c.key = String(x.key).slice(0, 40); if (c.look === 'paper-caption') c.words = retimed(c); await paperArt(c) } /* a paper title or caption: its pictures are made again */
      if (!x.id) P.clips.push(c); return { id: c.id, did: `${x.id ? 'changed' : 'added'} title ${c.id} "${c.text}" at ${c.at}s for ${c.len}s` }
    }
    const c = need(x.id)
    if (op === 'move') { if (x.track && TRACKS.includes(x.track) && (x.track === 'title') === (c.track === 'title')) c.track = x.track; c.at = r3(Math.max(0, num(x.at, c.at))); return { did: `moved ${c.id} to ${c.at}s on ${c.track}` } }
    if (op === 'trim') {
      if (x.in != null && c.src) { const s = clamp(num(x.in, c.in), 0, room(c) - .1); c.len = r3(Math.min(c.len, room(c) - s)); c.in = r3(s) }
      if (x.head != null) { const d = clamp(num(x.head, 0), -c.in, c.len - .1); c.in = r3(c.in + (c.src ? d : 0)); c.at = r3(Math.max(0, c.at + d)); c.len = r3(c.len - d); Object.assign(c, shifted(c, d)) }
      if (x.tail != null) c.len = r3(clamp(c.len - num(x.tail, 0), .1, room(c) - c.in))
      if (x.len != null) c.len = r3(clamp(num(x.len, c.len), .1, room(c) - c.in))
      return { did: `trimmed ${c.id} to ${c.len}s from ${c.in}s` }
    }
    if (op === 'split') { const t = num(x.t ?? x.at, NaN); if (!(t > c.at + .05 && t < end(c) - .05)) throw Error(`Split ${c.id} between ${c.at} and ${r3(end(c))}.`)
      const k = r3(t - c.at), b = { ...c, id: nextId(c.track === 'title' ? 't' : 'c'), at: r3(t), in: r3(c.in + (c.src ? k : 0)), len: r3(c.len - k), fadeIn: 0, xfade: 0, ...shifted(c, k) }; c.len = k; c.fadeOut = 0; P.clips.push(b); return { id: b.id, did: `split ${c.id} at ${t}s; the second half is ${b.id}` } }
    if (op === 'delete') { P.clips = P.clips.filter(y => y !== c); if (x.ripple) for (const y of onTrack(c.track)) if (y.at >= c.at) y.at = r3(Math.max(0, y.at - c.len)); return { did: `deleted ${c.id}` + (x.ripple ? ' and closed the gap' : '') } }
    if (op === 'fade') {
      if (x.in != null) c.fadeIn = r3(clamp(num(x.in, 0), 0, c.len / 2)); if (x.out != null) c.fadeOut = r3(clamp(num(x.out, 0), 0, c.len / 2))
      if (x.cross != null) { const p = before(c), d = r3(clamp(num(x.cross, 1), 0, Math.min(c.len, p ? p.len : 0) / 2)); if (!p && d) throw Error(`${c.id} has no clip before it on ${c.track} to crossfade from.`)
        c.xfade = d; if (p) { const shift = r3(end(p) - d - c.at); for (const y of onTrack(c.track)) if (y.at >= c.at) y.at = r3(Math.max(0, y.at + shift)) } return { did: `crossfaded into ${c.id} over ${d}s` } }
      return { did: `${c.id} fades in ${c.fadeIn}s, out ${c.fadeOut}s` }
    }
    if (op === 'volume') { c.vol = r3(clamp(num(x.vol ?? x.volume, 1), 0, 2)); return { did: `${c.id} volume ${c.vol}` } }
    throw Error(`Unknown op "${x?.op}". Use move, trim, split, delete, title, fade, volume, add or name.`)
  }

  // ---- telling the screen
  async function view() {
    const m = await Promise.all(P.media.map(async x => ({ ...x, url: await url(x.path), strip: x.strip ? await url(x.strip) : null, wave: x.wave ? await url(x.wave) : null })))
    return { ...P, media: m, total: total(), file: fileOf(P) }
  }
  let telling = null
  function tell(extra = {}) { const go = async () => say({ t: 'studio.video.state', p: await view(), ...extra }); if (extra.touched) return go(); clearTimeout(telling); telling = setTimeout(go, 60) }
  const aiOn = (on, text) => { ai = Math.max(0, ai + (on ? 1 : -1)); say({ t: 'studio.video.ai', on: ai > 0, text: text ?? 'Tiffany is editing…' }) }
  const open = () => say({ t: 'studio.video.show' })
  const brief = () => ({ name: P.name, size: `${P.w}x${P.h} at ${P.fps} fps`, total: total(), ...(P.paper ? { paper: paperBrief() } : {}), media: P.media.map(m => ({ id: m.id, name: m.name, path: m.path, kind: m.kind, dur: m.dur, audio: m.audio })), clips: [...P.clips].sort((a, b) => TRACKS.indexOf(a.track) - TRACKS.indexOf(b.track) || a.at - b.at).map(c => ({ id: c.id, track: c.track, ...(c.src ? { media: c.src, name: media(c.src)?.name, in: c.in } : { text: c.text, pos: c.pos }), at: c.at, len: c.len, end: r3(end(c)), ...(c.vol !== 1 ? { vol: c.vol } : {}), ...(c.fadeIn ? { fadeIn: c.fadeIn } : {}), ...(c.fadeOut ? { fadeOut: c.fadeOut } : {}), ...(c.xfade ? { crossfade: c.xfade } : {}), ...(c.by != null ? { by: who(c.by) } : {}), ...(c.beat ? { beat: c.beat } : {}) })) })

  // ---- Tiffany's hand (looks/shared/studio/hand.js): before each of her steps the screen is told where it lands and what she is doing, and gets a moment to get there
  const secs = s => (Math.round(num(s, 0) * 10) / 10) + ' s', stem = n => String(n ?? '').replace(/\.[^.]+$/, ''), cut = (s, n = 34) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
  const named = c => !c ? 'it' : c.track === 'title' ? `the title “${cut(c.text, 24)}”` : cut(stem(media(c.src)?.name)) || c.id
  function aim(x) {
    const op = String(x?.op ?? '').toLowerCase(), c = x?.id ? clip(x.id) : null, L = named(c), p = String(x?.path ?? ''), tr = c?.track ?? (op === 'title' ? 'title' : TRACKS.includes(x?.track) && x.track !== 'title' ? x.track : /\.(mp3|wav|m4a|aac|flac|ogg|opus|wma)$/i.test(p) ? 'audio' : 'video')
    const spot = !c ? null : op === 'trim' ? (x.head != null || (x.in != null && x.len == null) ? 0 : 1) : op === 'split' ? clamp((num(x.t ?? x.at, c.at) - c.at) / c.len, 0, 1) : op === 'fade' ? (x.cross != null || (x.in != null && x.out == null) ? 0 : x.out != null && x.in == null ? 1 : .5) : .5
    const say = op === 'add' ? `Adding ${cut(path.basename(p))}` + (x.track ? ' to ' + x.track : '') : op === 'name' ? `Naming it “${cut(x.name)}”` : op === 'title' ? (c ? `Changing ${L}` : `Adding the title “${cut(x.text, 28)}”`) : op === 'move' ? `Moving ${L} to ${secs(x.at)}`
      : op === 'trim' ? (x.len != null ? `Trimming ${L} to ${secs(x.len)}` : x.head != null ? `Cutting ${secs(x.head)} off the start of ${L}` : x.tail != null ? `Cutting ${secs(x.tail)} off the end of ${L}` : `Trimming ${L}`) : op === 'split' ? `Splitting ${L} at ${secs(x.t ?? x.at)}`
      : op === 'delete' ? `Deleting ${L}` + (x.ripple ? ' and closing the gap' : '') : op === 'fade' ? (x.cross != null ? `Crossfading into ${L}` : `Fading ${L} ${x.in != null && x.out != null ? 'in and out' : x.out != null ? 'out' : 'in'}`) : op === 'volume' ? `Setting ${L} to ${Math.round(num(x.vol ?? x.volume, 1) * 100)}%` : 'Editing the timeline'
    return { op, ...(c ? { id: c.id, at: c.at, len: c.len } : { at: x?.at != null ? r3(Math.max(0, num(x.at, 0))) : op === 'add' ? placeAt(tr) : 0, len: num(x?.len, 3) }), track: tr, ...(spot != null ? { spot: r3(spot) } : {}), say }
  }
  /* the hand points first; with lead, the change waits until it has got there */
  const point = async (m, lead = LEAD) => { say({ t: 'studio.video.hand', ...m }); if (lead > 0 && handOn()) await nap(lead) }

  // ---- the AI's edits, one at a time and visibly
  async function edit(ops, who) {
    if (!Array.isArray(ops) || !ops.length) throw Error('ops must be a list of operations.')
    const done = [], bad = []; if (who === 'ai') { open(); aiOn(true) }
    try { for (const x of ops.slice(0, 200)) { try { if (who === 'ai') await point(aim(x)); const r = await apply(x); done.push(r.did); if (who === 'ai') { tell({ touched: [r.id ?? x.id].filter(Boolean), note: r.did, ai: true }); await nap(PACE) } } catch (e) { bad.push(`${x?.op ?? '?'}: ${e.message}`) } } }
    finally { if (who === 'ai') aiOn(false) }
    save(); tell(); return { done, bad }
  }

  // ---- rendering: one ffmpeg graph for exports and the quick cut, and a smaller one for a single still
  const fit = (W, H, fps) => `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${fps}`
  const fadesOf = c => { const next = onTrack(c.track).find(y => y.at > c.at && y.xfade > 0 && y.at < end(c)); return { fi: Math.max(c.fadeIn, c.xfade), fo: Math.max(c.fadeOut, 0), ao: Math.max(c.fadeOut, next ? next.xfade : 0) } }
  /* a paper title or caption: its pictures, one per word as it is said, as one input (a still, or ffmpeg's concat list of them) */
  const artSeq = (c, cut) => { const s = c.art.seq.filter(x => fs.existsSync(x.p)); let k = 0; for (let i = 0; i < s.length; i++) if (s[i].t <= cut + 1e-6) k = i; return s.slice(k).map((x, i) => ({ p: x.p, t: i ? r3(x.t - cut) : 0 })) }
  function artInput(c, i, cut, len, fps, args) { const seq = artSeq(c, cut); if (!seq.length) return false
    if (seq.length === 1) { args.push('-loop', '1', '-framerate', String(fps), '-t', String(len), '-i', seq[0].p); return true }
    const q = p => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`, list = path.join(WORK, `art-${i}.txt`); fs.writeFileSync(list, 'ffconcat version 1.0\n' + seq.map((x, k) => `${q(x.p)}\nduration ${r3(Math.max(.01, (k + 1 < seq.length ? seq[k + 1].t : len) - x.t))}`).join('\n') + `\n${q(seq.at(-1).p)}\n`)
    args.push('-f', 'concat', '-safe', '0', '-i', list); return true }
  function titleFilter(c, W, H, i, alpha) {
    const txt = path.join(WORK, `title-${i}.txt`); fs.writeFileSync(txt, c.text ?? ''); const s = Math.round(H * (c.size ?? .09)), y = c.pos === 'lower' ? `h*0.78-text_h/2` : c.pos === 'top' ? `h*0.14` : `(h-text_h)/2`
    return `drawtext=fontfile=font.ttf:textfile=title-${i}.txt:fontsize=${s}:fontcolor=white:x=(w-text_w)/2:y=${y}:borderw=${Math.max(1, Math.round(s / 30))}:bordercolor=0x5b9bff@0.35:shadowcolor=black@0.6:shadowx=0:shadowy=${Math.round(s / 18)}:` + alpha
  }
  function graph({ W = P.w, H = P.h, fps = P.fps, from = 0, to = total() } = {}) {
    const T = r3(Math.max(.1, to - from)), args = [], f = [], vids = onTrack('video'), titles = onTrack('title'); let n = 0, last = 'base', audio = []
    if (FONT) try { fs.copyFileSync(FONT, path.join(WORK, 'font.ttf')) } catch {}
    f.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${T},format=yuv420p[base]`)
    for (const c of vids) { const m = media(c.src); if (!m || end(c) <= from || c.at >= to) continue; const cut = Math.max(0, from - c.at), len = r3(c.len - cut), at = r3(c.at + cut - from), { fi, fo, ao } = fadesOf(c)
      if (m.kind === 'image') args.push('-loop', '1', '-framerate', String(fps), '-t', String(len), '-i', m.path); else args.push('-ss', String(r3(c.in + cut)), '-t', String(len), '-i', m.path)
      const fades = (fi && !cut ? `,fade=t=in:st=0:d=${fi}:alpha=1` : '') + (fo ? `,fade=t=out:st=${r3(len - fo)}:d=${fo}:alpha=1` : '')
      f.push(`[${n}:v]setpts=PTS-STARTPTS,${fit(W, H, fps)},format=yuva420p${fades},setpts=PTS-STARTPTS+${at}/TB[v${n}]`, `[${last}][v${n}]overlay=eof_action=pass:format=auto[o${n}]`); last = 'o' + n
      if (m.audio && c.vol > 0) audio.push({ i: n, c, len, at, fi: !cut ? Math.max(c.fadeIn, c.xfade) : 0, fo: ao }); n++ }
    for (const t of ['audio', 'music']) for (const c of onTrack(t)) { const m = media(c.src); if (!m || end(c) <= from || c.at >= to || c.vol <= 0) continue; const cut = Math.max(0, from - c.at), len = r3(c.len - cut), at = r3(c.at + cut - from), { ao } = fadesOf(c); args.push('-ss', String(r3(c.in + cut)), '-t', String(len), '-i', m.path); audio.push({ i: n++, c, len, at, fi: !cut ? Math.max(c.fadeIn, c.xfade) : 0, fo: ao }) }
    const arts = new Map(); titles.forEach((c, i) => { if (!c.art || end(c) <= from || c.at >= to) return; const cut = Math.max(0, from - c.at); if (artInput(c, i, cut, r3(c.len - cut), fps, args)) arts.set(c, { n: n++, cut }) })
    const k = W / P.w; let v = `[${last}]`; titles.forEach((c, i) => { if (end(c) <= from || c.at >= to || !c.text) return; const a = r3(c.at - from), b = r3(end(c) - from), fi = Math.max(.01, c.fadeIn || 0), fo = Math.max(.01, c.fadeOut || 0), art = arts.get(c)
      if (art) { const len = r3(c.len - art.cut), at = r3(Math.max(0, a)), j = c.look === 'paper-title' ? r3(3 * k) : 0 /* titles jitter like the paper; captions keep still to be read */
        f.push(`[${art.n}:v]fps=${fps},format=rgba${k !== 1 ? `,scale=round(iw*${r3(k)}/2)*2:-2` : ''},trim=duration=${len}${!art.cut ? `,fade=t=in:st=0:d=${fi}:alpha=1` : ''},fade=t=out:st=${r3(Math.max(0, len - fo))}:d=${fo}:alpha=1,setpts=PTS-STARTPTS+${at}/TB[ar${i}]`, `${v}[ar${i}]overlay=x='${j}*sin(floor(t*12)*12.9898)':y='${r3(c.art.y * k)}+${j}*cos(floor(t*12)*7.233)':eval=frame:eof_action=pass:enable='between(t,${a},${b})'[ti${i}]`); v = `[ti${i}]`; return }
      f.push(`${v}${titleFilter(c, W, H, i, `enable='between(t,${a},${b})':alpha='clip(min((t-${a})/${fi},(${b}-t)/${fo}),0,1)'`)}[ti${i}]`); v = `[ti${i}]` })
    f.push(`${v}format=yuv420p[vout]`, `anullsrc=r=48000:cl=stereo,atrim=0:${T}[a0]`)
    audio.forEach(({ i, c, len, at, fi, fo }, k) => f.push(`[${i}:a]asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${c.vol}` + (fi ? `,afade=t=in:st=0:d=${fi}` : '') + (fo ? `,afade=t=out:st=${r3(len - fo)}:d=${fo}` : '') + `,adelay=${Math.round(at * 1000)}:all=1[a${k + 1}]`))
    f.push(`[a0]${audio.map((_, k) => `[a${k + 1}]`).join('')}amix=inputs=${audio.length + 1}:duration=first:normalize=0:dropout_transition=0[aout]`)
    const script = path.join(WORK, 'graph.txt'); fs.writeFileSync(script, f.join(';\n')); return { args: [...args, '-/filter_complex', 'graph.txt', '-map', '[vout]', '-map', '[aout]', '-t', String(T)], T, script }
  }
  function frameGraph(t) {
    const W = P.w, H = P.h, args = [], f = [`color=c=black:s=${W}x${H}:d=1,format=yuv420p[base]`]; let n = 0, last = 'base'
    if (FONT) try { fs.copyFileSync(FONT, path.join(WORK, 'font.ttf')) } catch {}
    for (const c of onTrack('video')) { const m = media(c.src); if (!m || t < c.at || t >= end(c)) continue; const { fi, fo } = fadesOf(c), k = t - c.at, a = r3(clamp(Math.min(fi ? k / fi : 1, fo ? (c.len - k) / fo : 1), 0, 1))
      if (m.kind === 'image') args.push('-loop', '1', '-i', m.path); else args.push('-ss', String(r3(c.in + k)), '-i', m.path)
      f.push(`[${n}:v]setpts=PTS-STARTPTS,${fit(W, H, P.fps)},format=yuva420p,colorchannelmixer=aa=${a}[v${n}]` /* from 0, so the first frame meets the base even when a seek lands between frames (a 12-pose paper clip) */, `[${last}][v${n}]overlay=format=auto[o${n}]`); last = 'o' + n++ }
    let v = `[${last}]`; onTrack('title').forEach((c, i) => { if (t < c.at || t >= end(c) || !c.text) return; const k = t - c.at, a = r3(clamp(Math.min(c.fadeIn ? k / c.fadeIn : 1, c.fadeOut ? (c.len - k) / c.fadeOut : 1), 0, 1))
      const pic = c.art && artSeq(c, k)[0]; if (pic) { args.push('-i', pic.p); f.push(`[${n}:v]format=rgba,colorchannelmixer=aa=${a}[ar${i}]`, `${v}[ar${i}]overlay=0:${r3(c.art.y)}[ti${i}]`); n++; v = `[ti${i}]`; return } /* a paper title or caption: the picture of that moment */
      f.push(`${v}${titleFilter(c, W, H, i, `alpha=${a}`)}[ti${i}]`); v = `[ti${i}]` })
    f.push(`${v}format=rgb24[vout]`); fs.writeFileSync(path.join(WORK, 'frame.txt'), f.join(';\n')); return [...args, '-/filter_complex', 'frame.txt', '-map', '[vout]', '-frames:v', '1']
  }
  // ffmpeg, with its progress read as it goes; kept track of, so the desktop's own exit stops it
  function run(exe, args, { cwd = WORK, T, progress } = {}) {
    return new Promise((ok, no) => { const p = track(spawn(exe, T ? ['-hide_banner', '-nostdin', '-progress', 'pipe:1', ...args] : args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })); let out = '', err = ''
      p.stdout.on('data', d => { out += d; if (T && progress) { const m = [...String(d).matchAll(/out_time_us=(\d+)/g)].pop(); if (m) progress(clamp(+m[1] / 1e6 / T, 0, 1)) } if (out.length > 4e6) out = out.slice(-1e6) }); p.stderr.on('data', d => { err = (err + d).slice(-8000) })
      p.on('error', no); p.on('close', code => code === 0 ? ok({ out, err, p }) : no(Object.assign(Error((err.trim().split('\n').filter(l => !/^\s*(frame|size)=/.test(l)).slice(-3).join(' ') || 'ffmpeg stopped') + ` (exit ${code})`), { err })))
      if (job && T) job.p = p })
  }
  const PRESETS = { /* H: the short side; a tall edit is turned round */
    '1080p': { W: 1920, H: 1080, v: ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'vbr_peak', '-b:v', '12M', '-maxrate', '20M'], sw: ['-c:v', 'libx264', '-preset', 'medium', '-crf', '19'] },
    '720p': { W: 1280, H: 720, v: ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'vbr_peak', '-b:v', '6M', '-maxrate', '10M'], sw: ['-c:v', 'libx264', '-preset', 'fast', '-crf', '21'] },
    hevc: { W: 1920, H: 1080, v: ['-c:v', 'hevc_amf', '-quality', 'quality', '-rc', 'vbr_peak', '-b:v', '8M', '-maxrate', '14M', '-tag:v', 'hvc1'], sw: ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20'] },
    av1: { W: 1920, H: 1080, v: ['-c:v', 'av1_amf', '-quality', 'quality', '-rc', 'vbr_peak', '-b:v', '6M', '-maxrate', '12M'], sw: ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20'] },
    proxy: { W: 640, H: 360, v: ['-c:v', 'h264_amf', '-quality', 'speed', '-b:v', '1.5M'], sw: ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28'] },
  }
  async function render(to, preset = '1080p', kind = 'export') {
    if (!P.clips.some(c => c.track !== 'title') && !P.clips.length) throw Error('The timeline is empty.')
    if (job?.kind === 'proxy' && kind !== 'proxy') await job.done
    if (job) throw Error('A render is already running. It has to finish (or be stopped) first.')
    const pr = PRESETS[preset] ?? PRESETS['1080p'], sc = Math.min(1, pr.H / Math.min(P.w, P.h)), W = Math.round(P.w * sc / 2) * 2, H = Math.round(P.h * sc / 2) * 2, g = graph({ W, H }), t0 = Date.now()
    let fin; job = { kind, to, p: null, done: new Promise(r => { fin = r }) }; let last = 0; const prog = p => { if (Date.now() - last > 120 || p >= 1) { last = Date.now(); say({ t: 'studio.video.progress', kind, p: r3(p), to }) } }
    prog(0); fs.mkdirSync(path.dirname(to), { recursive: true })
    const go = v => run(FF, ['-y', ...g.args, ...v, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', kind === 'proxy' ? '128k' : '192k', '-movflags', '+faststart', to], { T: g.T, progress: prog })
    try { let how = pr.v[1]; try { await go(pr.v) } catch (e) { if (job?.stopped) throw Error('Stopped.'); if (!/amf|encoder|AMF/i.test(e.message)) throw e; how = pr.sw[1]; await go(pr.sw) }
      const u = await url(to); say({ t: 'studio.video.progress', kind, p: 1, done: true, to, url: u, secs: r3((Date.now() - t0) / 1000) }); return { to, how, secs: r3((Date.now() - t0) / 1000), T: g.T, url: u } }
    catch (e) { say({ t: 'studio.video.progress', kind, p: 0, done: true, err: e.message }); throw e } finally { job = null; fin() }
  }
  async function frame(t) {
    t = clamp(num(t, 0), 0, Math.max(0, total() - .001)); const to = path.join(DIR, 'frames', `frame-${P.id}-${Math.round(t * 1000)}.png`); fs.mkdirSync(path.dirname(to), { recursive: true })
    await run(FF, ['-y', '-hide_banner', ...frameGraph(t), to]); urls.delete(to); const u = await url(to); say({ t: 'studio.video.frame', at: r3(t), url: u, path: to }); return to
  }
  const videos = () => path.join(os.homedir(), 'Videos')
  const exportPath = p => { p = String(p ?? '').trim(); if (!p) p = path.join(videos(), (P.name.replace(/[^\w\- ]+/g, '').trim() || 'edit') + '.mp4'); if (!/\.mp4$/i.test(p)) p += '.mp4'; return path.resolve(p) }

  // ---- files the person drops in: the browser only knows the name and size, so they are found by name in the usual folders and matched by size
  async function dropped(list) {
    const roots = (await o.roots?.()) ?? ['Desktop', 'Downloads', 'Videos', 'Pictures', 'Music', 'Documents', 'OneDrive/Desktop', 'OneDrive/Videos'].map(d => path.join(os.homedir(), d)), found = []
    for (const f of (list ?? []).slice(0, 20)) { const hits = await findFile(String(f.name ?? ''), roots, 2500); const h = hits.find(x => x.size === f.size && path.basename(x.path) === f.name) ?? hits.find(x => path.basename(x.path) === f.name); if (h) found.push(h.path); else toast(`Could not find ${f.name} on this PC. Use Import instead.`) }
    return found
  }
  // a file picker of Windows' own, from the engine, so no change to the desktop program is needed
  function pick() {
    const ps = "Add-Type -AssemblyName System.Windows.Forms; $o = New-Object System.Windows.Forms.Form -Property @{TopMost=$true; ShowInTaskbar=$false; WindowState='Minimized'}; $d = New-Object System.Windows.Forms.OpenFileDialog -Property @{Title='Import into Video'; Multiselect=$true; Filter='Video, pictures and sound|*.mp4;*.mov;*.m4v;*.mkv;*.webm;*.avi;*.png;*.jpg;*.jpeg;*.webp;*.mp3;*.wav;*.m4a;*.flac;*.ogg;*.aac|All files|*.*'}; if ($d.ShowDialog($o) -eq 'OK') { $d.FileNames -join \"`n\" }"
    return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', ps], { cwd: os.homedir() }).then(r => r.out.split(/\r?\n/).map(s => s.trim()).filter(Boolean), () => [])
  }
  async function importAll(paths, at) { const ok = []; for (const p of paths) try { ok.push(await bring(p)) } catch (e) { toast(e.message) } save(); tell(); return ok }

  // ---- the AI's tools, through the desktop's MCP door
  async function call(name, q) {
    try {
      if (name === 'video_state') { open(); tell(); point({ op: 'state', say: cut(q.about, 60) || 'Reading the timeline' }, 0); return { text: JSON.stringify(brief()) } }
      if (name === 'video_add') return await serial(async () => { open(); aiOn(true, 'Tiffany is adding a clip…'); try { await point(aim({ op: 'add', path: q.path, track: q.track, at: q.at, len: q.len })); const c = await add(q); save(); tell({ touched: [c.id], note: `added ${media(c.src).name}`, ai: true }); await nap(PACE); return { text: JSON.stringify({ id: c.id, track: c.track, at: c.at, len: c.len, in: c.in, total: total() }) } } finally { aiOn(false) } })
      if (name === 'video_edit') return await serial(async () => { const ops = typeof q.ops === 'string' ? JSON.parse(q.ops) : q.ops, r = await edit(ops, 'ai'); return { bad: !r.done.length && !!r.bad.length, text: JSON.stringify({ done: r.done, failed: r.bad, total: total() }) } })
      if (name === 'video_preview_frame') { open(); aiOn(true, 'Tiffany is looking at the frame…'); point({ op: 'frame', at: num(q.t, 0), say: 'Looking at ' + secs(q.t) }, 0); try { const f = await serial(() => frame(q.t)); return { text: `The frame at ${num(q.t, 0)}s is ${f} (a PNG; read it to see it).` } } finally { aiOn(false) } }
      if (name === 'video_paper_plan') return await serial(() => paperPlan(q))
      if (name === 'video_paper_scene') return await paperScene(q)
      if (name === 'video_export') { open(); aiOn(true, 'Tiffany is exporting…'); point({ op: 'export', say: 'Exporting the edit' }, 0); try { const r = await render(exportPath(q.path), q.preset); toast('Exported ' + path.basename(r.to)); return { text: `Saved ${r.to} (${r.T}s long, ${r.how}, took ${r.secs}s).` } } finally { aiOn(false) } }
      return { bad: true, text: 'There is no such video tool.' }
    } catch (e) { return { bad: true, text: e.message } }
  }

  // ---- paper edit: Tiffany plans and narrates, then a small team of agents draws the scenes; each piece lands on this one timeline, tagged with who made it
  const proxy = () => render(path.join(DIR, 'proxy', `cut-${P.id}.mp4`), 'proxy', 'proxy').then(r => { urls.delete(r.to); return url(r.to).then(u => say({ t: 'studio.video.progress', kind: 'proxy', p: 1, done: true, to: r.to, url: u })) }).catch(e => toast(e.message))
  const shifted = (c, k) => !c.art ? {} : { art: { ...c.art, seq: artSeqOf(c.art.seq, k) }, ...(c.words ? { words: c.words.map(w => ({ ...w, t: r3(w.t - k), e: r3(w.e - k) })) } : {}) }
  const artSeqOf = (seq, k) => { let j = 0; for (let i = 0; i < seq.length; i++) if (seq[i].t <= k + 1e-6) j = i; return seq.slice(j).map((x, i) => ({ ...x, t: i ? r3(x.t - k) : 0 })) }
  /* new words for a caption: the same count keeps the times she said them at; otherwise they are spread across the clip */
  const retimed = c => { const ws = String(c.text ?? '').split(/\s+/).filter(Boolean), old = c.words ?? []; if (ws.length === old.length) return ws.map((w, i) => ({ ...old[i], w })); const d = Math.max(.1, c.len - .2) / Math.max(1, ws.length); return ws.map((w, i) => ({ w, t: r3(i * d), e: r3((i + 1) * d) })) }
  async function paperArt(c) { const to = path.join(PDIR(), `${c.id}-${Date.now().toString(36)}.png`); c.art = c.look === 'paper-title' ? await paper.title({ W: P.w, H: P.h, text: c.text, key: c.key, to, seed: (c.beat ?? 1) * 31 }) : await paper.caption({ W: P.w, H: P.h, words: c.words ?? [], to }) }
  const crew = (n, doing, state = 'on') => { const m = P.paper?.crew.find(x => x.n === n); if (m) { m.doing = doing; m.state = state } }
  const paperBrief = () => ({ topic: P.paper.topic, beats: P.paper.beats.map(b => ({ beat: b.n, at: b.at, len: b.len, title: b.title, agent: b.agent, scene: b.scene, state: b.state })), missing: P.paper.beats.filter(b => b.state !== 'done').map(b => b.n) })
  const listOf = v => { if (typeof v === 'string') try { v = JSON.parse(v) } catch { return [] } return Array.isArray(v) ? v : [] }
  async function paperPlan(q) {
    const beats = listOf(q.beats).map(b => ({ say: String(b?.say ?? b?.narration ?? '').replace(/\s+/g, ' ').trim().slice(0, 400), title: String(b?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 60), key: String(b?.key ?? '').trim().slice(0, 30), scene: String(b?.scene ?? '').replace(/\s+/g, ' ').trim().slice(0, 240) })).filter(b => b.say && b.title).slice(0, 12)
    if (beats.length < 3) return { bad: true, text: 'A paper edit needs 3 to 12 beats, each with say (the narration), title, key and scene.' }
    const A = clamp(Math.round(num(q.agents, 3)), 1, 4), wide = q.shape === 'wide', topic = String(q.topic ?? '').trim().slice(0, 200) || beats[0].title
    saveNow(); P = blank(); P.w = wide ? 1920 : 1080; P.h = wide ? 1080 : 1920; P.name = String(q.name ?? '').trim().slice(0, 80) || 'Paper edit: ' + topic.slice(0, 60)
    P.paper = { topic, made: Date.now(), beats: [], crew: [{ n: 0, doing: 'writing the narration', state: 'on' }, ...Array.from({ length: A }, (_, i) => ({ n: i + 1, doing: 'waiting for the script', state: 'wait' }))] }
    open(); aiOn(true, 'Tiffany is recording the narration…'); tell()
    try {
      let at = 0
      for (const [i, b] of beats.entries()) { const n = i + 1; crew(0, `recording beat ${n} of ${beats.length}`); tell(); point({ op: 'add', track: 'audio', at, len: 3, say: `Recording beat ${n} of ${beats.length}` }, 0)
        const v = await paper.voice(b.say, path.join(PDIR(), `narration-${n}.wav`)), len = r3(Math.max(2.4, v.dur + .6)), beat = { n, at, len, ...b, agent: (i % A) + 1, state: 'waiting' }; P.paper.beats.push(beat)
        const a = await add({ path: v.path, track: 'audio', at: r3(at + .15) }); a.by = 0; a.beat = n
        const t = { id: nextId('t'), track: 'title', row: 0, look: 'paper-title', at: r3(at + .1), len: r3(len - .2), in: 0, vol: 1, fadeIn: .2, fadeOut: .2, xfade: 0, pos: 'top', size: .09, text: b.title.toUpperCase(), key: b.key, by: 0, beat: n }; await paperArt(t); P.clips.push(t)
        const c = { id: nextId('t'), track: 'title', row: 1, look: 'paper-caption', at: r3(at + .15), len: r3(Math.min(len - .15, v.dur + .25)), in: 0, vol: 1, fadeIn: .1, fadeOut: .15, xfade: 0, pos: 'lower', size: .05, text: b.say, words: v.words, by: 0, beat: n }; await paperArt(c); P.clips.push(c)
        save(); tell({ touched: [a.id, t.id, c.id], ai: true, note: `Tiffany recorded beat ${n}` }); await nap(PACE); at = r3(at + len) }
      crew(0, 'planned it; the team is drawing', 'ok'); for (const m of P.paper.crew) if (m.n) { m.doing = 'starting'; m.state = 'wait' } save(); tell()
    } finally { aiOn(false) }
    const L = P.paper.beats, tasks = Array.from({ length: A }, (_, i) => L.filter(b => b.agent === i + 1))
    const briefOf = (k, mine) => `You are Agent ${k}, one of ${A} drawing agents making a cut-paper history video about "${topic}" in the person's video studio (Workstation), all on one timeline while they watch. Draw your beats, one call each to the mcp__team__video_paper_scene tool (its description has the drawing rules), always with agent: ${k}:\n` + mine.map(b => `- Beat ${b.n} (${b.len}s). Narration: "${b.say}" Title: "${b.title}". Picture: ${b.scene}`).join('\n') + `\nMake each picture simple, bold and readable on a phone, in 3 to 6 layers that come in one after another, and draw what the narration says (true to the period; no invented details such as wrong dates or signs). Draw them in order. After each one you may Read the still it returns once to check it, and draw that beat again only if something is clearly wrong. Use no other tools. When done, answer in one line: which beats you drew.`
    return { text: `Paper edit "${P.name}" is laid out: ${L.length} beats, ${total()}s, ${P.w}x${P.h}. The narration (${paper.how()} voice), titles and captions are on the timeline; the pictures are empty slots for now.\n\nNext, start the drawing team: ${A} agent${A > 1 ? 's' : ''} at the same time, in ONE message with ${A} Agent tool calls (general-purpose; description "Agent N draws ..."), each given its brief below word for word. If you cannot start agents, draw every beat yourself with video_paper_scene, giving each the agent number shown.\nWhen they are done, call video_state: paper.missing lists any beat still without a picture; draw those yourself. Then look at one frame with video_preview_frame. Tell the person in two short lines that it is ready: a preview with sound is being made for them to play, they can change anything on the timeline, and Export saves the MP4. Do not export unless they ask.\n\n` + tasks.map((mine, i) => `--- Brief for Agent ${i + 1} ---\n${briefOf(i + 1, mine)}`).join('\n\n') }
  }
  async function paperScene(q) {
    const pp = P.paper; if (!pp) return { bad: true, text: 'There is no paper edit open. Start one with video_paper_plan.' }
    const b = pp.beats.find(x => x.n === Math.round(num(q.beat, 0))); if (!b) return { bad: true, text: `There is no beat ${q.beat}. The beats are 1 to ${pp.beats.length}.` }
    const n = clamp(Math.round(num(q.agent, b.agent)), 0, 4), what = String(q.what ?? q.about ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || b.scene.split(/[,.;:]/)[0].slice(0, 50).toLowerCase(), id = P.id
    if (!pp.crew.some(m => m.n === n)) pp.crew.push({ n, doing: '', state: 'on' })
    crew(n, `drawing ${what}`); b.state = 'drawing'; b.by = n; open(); aiOn(true, `${who(n)} is drawing ${what}…`); tell(); point({ op: 'scene', beat: b.n, at: b.at, len: b.len, track: 'video', say: cut(`${who(n)} is drawing ${what}`, 60) }, 0)
    try {
      const out = path.join(PDIR(), `beat-${b.n}-${Date.now().toString(36)}.mp4`), r = await paper.scene({ W: P.w, H: P.h, layers: listOf(q.layers), len: b.len, to: out, seed: b.n * 7 + n, still: true })
      if (P.id !== id) return { bad: true, text: 'The person started another edit meanwhile, so this scene was not placed. Stop now.' }
      return await serial(async () => {
        P.clips = P.clips.filter(c => !(c.track === 'video' && c.beat === b.n)); const c = await add({ path: out, track: 'video', at: b.at, len: b.len }); c.by = n; c.beat = b.n; b.state = 'done'
        const mine = pp.beats.filter(x => x.agent === n || x.by === n), left = pp.beats.filter(x => x.state !== 'done').map(x => x.n)
        crew(n, mine.every(x => x.state === 'done') ? 'done' : `drew ${what}`, mine.every(x => x.state === 'done') ? 'ok' : 'on')
        save(); tell({ touched: [c.id], ai: true, note: `${who(n)} put down ${what}` }); await nap(PACE)
        if (!left.length) { for (const m of pp.crew) { m.state = 'ok'; if (m.n) m.doing = 'done' } crew(0, 'all scenes are in; making a preview', 'ok'); tell(); setTimeout(() => { if (P.id === id && !job) proxy() }, 400) } /* all in: a quick render with sound, so they can press Play */
        return { text: JSON.stringify({ placed: c.id, beat: b.n, at: c.at, len: c.len, still: r.still, rendered_in: r.secs + 's', beats_left: left }) + (r.still ? ` The still is ${r.still} (a PNG; Read it to check).` : '') }
      })
    } catch (e) { b.state = 'bad'; crew(n, `could not draw ${what}`, 'bad'); tell(); return { bad: true, text: e.message } } finally { aiOn(false) }
  }

  // ---- the screen's messages
  const act = {
    'studio.video.open': async ({ path: p }) => { open(); if (p) { await serial(async () => { const m = await bring(p).catch(e => { toast(e.message) }); if (m && !P.clips.some(c => c.src === m.id)) await add({ path: m.path }); save() }) } tell() },
    'studio.video.hello': () => tell(),
    'studio.video.edit': ({ ops }) => serial(async () => { const r = await edit(ops, 'you'); if (r.bad.length) toast(r.bad[0]) }),
    'studio.video.import': async ({ paths }) => serial(() => importAll(Array.isArray(paths) ? paths : [])),
    'studio.video.pick': async () => { const l = await pick(); if (l.length) await serial(() => importAll(l)) },
    'studio.video.drop': async ({ files, track: t, at }) => { const l = await dropped(files); if (!l.length) return; await serial(async () => { for (const p of l) try { if (t) await add({ path: p, track: t, at }); else await bring(p) } catch (e) { toast(e.message) } save(); tell() }) },
    'studio.video.frame': ({ at }) => serial(() => frame(at)).catch(e => toast(e.message)),
    'studio.video.proxy': () => proxy(),
    'studio.video.export': ({ path: p, preset }) => render(exportPath(p), preset).then(r => toast('Exported ' + path.basename(r.to))).catch(e => toast(e.message)),
    'studio.video.stop': () => { if (job?.p) { job.stopped = true; try { job.p.kill() } catch {} } },
    'studio.video.new': () => { saveNow(); P = blank(); saveNow(); tell() },
    'studio.video.name': ({ name }) => { P.name = String(name ?? '').slice(0, 80) || P.name; save(); tell() },
  }
  return { TOOLS, call, act, tool: n => /^video_/.test(String(n)), state: () => P, brief, close: () => { saveNow(); own?.close(); paper.close() } }
}
