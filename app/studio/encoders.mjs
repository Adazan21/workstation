// One picker for every video encode (studio/video.mjs, studio/motion.mjs): which graphics card's encoder this PC really has, NVIDIA (NVENC), Intel (Quick Sync) or AMD (AMF),
// with the processor (libx264, libx265, libsvtav1, whichever this ffmpeg has) when none works. The cards come from Windows (Win32_VideoController), the encoders from this
// ffmpeg's own list, and each candidate is proved by a 0.2 s test encode, because a listed encoder can still lack the hardware. A separate card's encoder beats the built-in one.
// Kept in <data>/encoders.json, keyed by the cards' names and drivers (and this ffmpeg), so a new card or driver looks again. Each codec is proved only when first asked for.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFile } from 'node:child_process'
import { vendorOf, builtIn } from '../gpus.mjs' /* the one rule for who made a card and whether it is built in */

export const ORDER = ['nvidia', 'intel', 'amd'], FAM = { nvidia: 'nvenc', intel: 'qsv', amd: 'amf' }
export const LABEL = { nvenc: 'NVIDIA NVENC', qsv: 'Intel Quick Sync', amf: 'AMD AMF', sw: 'the processor' }
const SW = { h264: ['libx264'], hevc: ['libx265', 'libx264'], av1: ['libsvtav1', 'libx264'] } /* the processor's, best first; libx264 is in every build */
export { vendorOf, builtIn }
/// the real cards, the encoder to try first first: a separate card before the built-in one, then NVIDIA, Intel, AMD
export const ranked = gpus => gpus.map(g => ({ ...g, vendor: vendorOf(g) })).filter(g => FAM[g.vendor]).map(g => ({ ...g, igpu: g.igpu ?? builtIn(g) })).sort((a, b) => (a.igpu - b.igpu) || ORDER.indexOf(a.vendor) - ORDER.indexOf(b.vendor))
export const famOf = enc => /_nvenc$/.test(enc) ? 'nvenc' : /_qsv$/.test(enc) ? 'qsv' : /_amf$/.test(enc) ? 'amf' : 'sw'

/// how an export should look, whatever encodes it. speed: quality | balanced | speed (AMF's own words); b, max: the average and peak bitrate AMF has always been given; crf: the processor's quality; x: libx264's preset
export const LOOKS = {
  '1080p': { speed: 'quality', b: '12M', max: '20M', crf: 19, x: 'medium' }, '720p': { speed: 'balanced', b: '6M', max: '10M', crf: 21, x: 'fast' },
  hevc: { speed: 'quality', b: '8M', max: '14M', crf: 20, x: 'medium' }, av1: { speed: 'quality', b: '6M', max: '12M', crf: 20, x: 'medium' },
  proxy: { speed: 'speed', b: '1.5M', crf: 28, x: 'ultrafast' }, motion: { speed: 'quality', b: '14M', max: '30M', crf: 17, x: 'medium' },
}
/* each card's quality knob, set near the bitrates above: NVENC's -cq and Quick Sync's -global_quality are lower-is-better, like -crf */
const UP = { h264: 0, hevc: 2, av1: 10 }
/// the ffmpeg video arguments for one encoder, codec and look (the caller adds -pix_fmt and the rest)
export function argsFor(enc, codec, look) {
  const L = typeof look === 'string' ? LOOKS[look] ?? LOOKS['1080p'] : { ...LOOKS['1080p'], ...look }, tag = codec === 'hevc' ? ['-tag:v', 'hvc1'] : [], cap = L.max ? ['-maxrate', L.max] : [], f = famOf(enc)
  if (f === 'amf') return ['-c:v', enc, '-quality', L.speed, ...(L.max ? ['-rc', 'vbr_peak'] : []), '-b:v', L.b, ...cap, ...tag] /* as it always was on the AMD card */
  if (f === 'nvenc') return ['-c:v', enc, '-preset', { quality: 'p5', balanced: 'p4', speed: 'p1' }[L.speed] ?? 'p5', '-rc', 'vbr', '-cq', String(L.crf + 2 + UP[codec]), '-b:v', L.b, ...cap, ...(L.max ? ['-bufsize', L.max] : []), ...tag]
  if (f === 'qsv') return ['-c:v', enc, '-preset', { quality: 'medium', balanced: 'fast', speed: 'veryfast' }[L.speed] ?? 'medium', ...(codec === 'av1' ? ['-b:v', L.b, ...cap] /* plain VBR: AV1's quality scale differs */ : ['-global_quality', String(L.crf + 3 + UP[codec])]), ...tag]
  if (enc === 'libx265') return ['-c:v', 'libx265', '-preset', L.x === 'medium' ? 'fast' : L.x, '-crf', String(L.crf + 4), '-x265-params', 'log-level=error', ...tag]
  if (enc === 'libsvtav1') return ['-c:v', 'libsvtav1', '-preset', L.x === 'ultrafast' ? '12' : '8', '-crf', String(L.crf + 12)]
  return ['-c:v', 'libx264', '-preset', L.x, '-crf', String(L.crf)]
}

const run = (exe, args, ms = 20000) => new Promise(ok => execFile(exe, args, { windowsHide: true, timeout: ms, maxBuffer: 4 << 20 }, (e, out, err) => ok({ ok: !e, out: String(out ?? ''), err: String(err ?? '') })))
/// this PC's graphics cards, as Windows lists them
export async function windowsGpus() {
  if (process.platform !== 'win32') return []
  const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Get-CimInstance Win32_VideoController | ForEach-Object { [string]$_.Name + '|' + $_.AdapterCompatibility + '|' + $_.DriverVersion + '|' + $_.PNPDeviceID }"], 15000)
  return r.out.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => { const [name, maker, driver, pnp] = l.split('|'); return { name: (name ?? '').trim(), maker: (maker ?? '').trim(), driver: (driver ?? '').trim(), pnp: (pnp ?? '').trim() } }).filter(g => g.name)
}
const shared = new Map() /* one picker per cache file, so the video studio and Motion share their findings */
/// o: { ff (ffmpeg), data (folder for encoders.json), gpus?() -> [{ name, maker, driver, pnp }] (tests), ffmpeg?(args) -> { ok, out, err } (tests), fresh? (no sharing) }
export function encoderPicker(o) {
  const file = path.join(o.data, 'encoders.json'), id = file + '|' + o.ff; if (!o.fresh && !o.gpus && !o.ffmpeg && shared.has(id)) return shared.get(id)
  const ffmpeg = o.ffmpeg ?? (args => run(o.ff, args)), gpusOf = o.gpus ?? windowsGpus
  let st = null, loading = null; const busy = new Map()
  const ffId = () => { try { const s = fs.statSync(o.ff); return `${o.ff}|${s.size}|${s.mtimeMs}` } catch { return String(o.ff) } }
  const save = () => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(st, null, 1)) } catch {} }
  /* the cards and the encoder list: once per run; the cache only if the same cards, drivers and ffmpeg */
  async function load() {
    const gpus = await gpusOf().catch(() => []), key = crypto.createHash('sha1').update(JSON.stringify([gpus.map(g => [g.name, g.driver]).sort(), ffId()])).digest('hex').slice(0, 16)
    let old = null; try { old = JSON.parse(fs.readFileSync(file, 'utf8')) } catch {}
    if (old?.v === 1 && old.key === key) return st = old
    const r = await ffmpeg(['-hide_banner', '-encoders']), listed = [...(r.out + '\n' + r.err).matchAll(/^\s*V\S*\s+(\S+)/gm)].map(m => m[1]).filter(e => /^(h264|hevc|av1)_(nvenc|qsv|amf)$|^lib(x264|x265|svtav1)$/.test(e))
    st = { v: 1, key, at: Date.now(), gpus: ranked(gpus).map(g => ({ name: g.name, vendor: g.vendor, driver: g.driver, igpu: g.igpu })), listed, proved: {}, why: {} }; save(); return st
  }
  const ready = () => st ? Promise.resolve(st) : loading ?? (loading = load().finally(() => { loading = null }))
  /* a 0.2 s encode of a black frame, with the very settings an export uses: a card that is listed but absent fails here */
  async function prove(enc, codec) {
    if (enc in st.proved) return st.proved[enc]; if (busy.has(enc)) return busy.get(enc)
    const p = ffmpeg(['-hide_banner', '-nostdin', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=640x360:r=30:d=0.2', ...argsFor(enc, codec, codec === 'h264' ? '1080p' : codec), '-pix_fmt', 'yuv420p', '-f', 'null', '-']).then(r => {
      st.proved[enc] = !!r.ok; if (!r.ok) st.why[enc] = (r.err.trim().split('\n').slice(-2).join(' ') || 'failed').slice(0, 200); save(); return st.proved[enc] }).finally(() => busy.delete(enc))
    busy.set(enc, p); return p
  }
  /// the encoder for a codec (h264, hevc, av1): { enc, fam, label, hw, sw (the processor's encoder for the same codec) }
  async function pick(codec = 'h264') {
    await ready(); if (!SW[codec]) codec = 'h264'; const sw = SW[codec].find(e => st.listed.includes(e)) ?? 'libx264'
    const fams = st.gpus.length ? [...new Set(st.gpus.map(g => FAM[g.vendor]))] : ['nvenc', 'qsv', 'amf'] /* cards unknown: try each maker's in turn */
    for (const f of fams) { const enc = `${codec}_${f}`; if (st.listed.includes(enc) && await prove(enc, codec)) return { enc, fam: f, label: LABEL[f], hw: true, sw } }
    return { enc: sw, fam: 'sw', label: LABEL.sw, hw: false, sw }
  }
  /// everything an export needs: { hw: args | null, sw: args, enc, swEnc, label }; the caller tries hw, and sw if hw fails part-way
  async function plan(codec, look) { const p = await pick(codec); return { hw: p.hw ? argsFor(p.enc, codec, look) : null, sw: argsFor(p.sw, codec, look), enc: p.enc, swEnc: p.sw, label: p.label, fam: p.fam } }
  const me = { pick, plan, ready, view: () => st, forget: () => { st = null; try { fs.rmSync(file, { force: true }) } catch {} } }
  if (!o.fresh && !o.gpus && !o.ffmpeg) shared.set(id, me); return me
}
