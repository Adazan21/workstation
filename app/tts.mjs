// Tiffany's own voice, live: Kokoro-82M (Apache-2.0, the voice of the trailer and the setup), run on this PC through kokoro-js (app/tts).
// The model is never shipped: it downloads on request into <data>/voice/<tier>, resumes where it stopped, and every file is checked against the
// hash Hugging Face publishes. Speech is made sentence by sentence in a worker thread (app/tts/worker.mjs), the first sentence first, and each
// sentence is kept in <data>/tts-cache (about 200 MB at most, the oldest go first), so the same words come back at once.
// Messages: voice.install, voice.state, voice.use, tts.say, tts.stop (see the act table at the bottom). Nothing here ever blocks the engine.
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { Worker } from 'node:worker_threads'

/* the exact model, pinned to one revision of onnx-community/Kokoro-82M-v1.0-ONNX; big files carry their sha256 (Git LFS), small ones their Git blob hash */
export const REPO = 'onnx-community/Kokoro-82M-v1.0-ONNX', REV = '1939ad2a8e416c0acfeecc08a694d14ef25f2231'
const COMMON = [['config.json', 44, 'sha1', '790faf216e7e3f490e71e8bc80df79ed8941101c'], ['tokenizer.json', 3497, 'sha1', '4280f55fc1c32211bc9bb4d55545759a00054ecd'], ['tokenizer_config.json', 113, 'sha1', '5c81e9a3a06db9139900d6ee5b60e8bb701ccb0b']]
/* full: the trailer's own model (fp32). light: 8-bit weights, half the download, and on a CPU it is also the quickest (here RTF 0.13 against 0.16;
   the q8 file sounds the same but runs three times slower on a CPU, so it is no help to a slow PC). Their sound differs by under half a decibel. */
export const TIERS = {
  full: { dtype: 'fp32', label: 'Full', files: [...COMMON, ['onnx/model.onnx', 325532232, 'sha256', '8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb']] },
  light: { dtype: 'uint8', label: 'Light', files: [...COMMON, ['onnx/model_uint8.onnx', 177464632, 'sha256', '6607a397d77b8514065420b7c1e7320117f7aabfdb45ce15f0050c5b0fe75aea']] },
}
export const SIZES = Object.fromEntries(Object.entries(TIERS).map(([k, t]) => [k, t.files.reduce((a, f) => a + f[1], 0)]))
/* her voices, chosen by ear and labelled by character; af_heart is Tiffany. Each ships with the runtime (about half a megabyte). */
export const VOICES = [
  { id: 'af_heart', label: 'Tiffany', note: 'Warm and clear. The voice from the trailer.' },
  { id: 'af_bella', label: 'Bright', note: 'Lively and upbeat.' },
  { id: 'af_nicole', label: 'Soft', note: 'Close and quiet, like headphones.' },
  { id: 'bf_emma', label: 'British', note: 'Calm, with an English accent.' },
  { id: 'am_michael', label: 'Deep', note: 'A relaxed, low male voice.' },
  { id: 'bm_george', label: 'Gentleman', note: 'A male voice with an English accent.' },
]
export const PREVIEW = 'Hi, I’m Tiffany. This is how I’d sound.'
const RTF_FULL = .5, RTF_LIGHT = .6, CACHE_MAX = 200 * 2 ** 20, CACHE_KEEP = 160 * 2 ** 20
const BENCH = ['Sure, I can do that for you.', 'I found everything you have installed, and I can connect the ones you use most with a single click.']
/* how a word is said where the spelling would trip Kokoro up (as app/looks/setup/tts.py does for the recordings) */
const SAY = [[/\bOLED\b/g, 'oh-led'], [/\bOpenRGB\b/g, 'Open R G B'], [/\bRGB\b/g, 'R G B'], [/\bGodot\b/g, 'Go-doh'], [/\bLM Studio\b/g, 'L M Studio'], [/\bOllama\b/g, 'Oh-llama'], [/\bGOG\b/g, 'G O G'], [/Battle\.net/g, 'Battle net'], [/\bAIs\b/g, 'A eyes'], [/\bGPU\b/g, 'G P U'], [/\bCPU\b/g, 'C P U'], [/\bPC\b/g, 'P C'], [/\bUI\b/g, 'U I'], [/\bURL\b/g, 'U R L']]
/* words spelt the same but said two ways. Her phonemiser (espeak-ng, inside kokoro-js, which takes no inline phonemes) reads the verb as the noun
   unless a pronoun comes just before: "Music lives in" as the plural of life, "close Chrome" with an s, "use the mic" and "the pace keeper uses" as
   the noun. Where the words around make it a verb, it is spelt as it sounds (checked against her phonemiser); the noun, "their lives", is left alone. */
const OBJ = String.raw`it|them|this|that|these|those|the|a|an|your|my|our|his|her|their|its|any|all|every|each|some|both|one|two|three|four|five|six|seven|eight|nine|ten|\d+|me|us|him|everything|anything|something|whatever|whichever|[A-Z][\w-]*`
const NOUN = String.raw`the|a|an|no|any|its|of|in|for|much|many|good|great|fair|main|daily|heavy|first|own|full|free|regular|personal|everyday|careful|best|better|proper|common|wide|limited|other|different|several`
const any = w => w.split('|').map(x => x.replace(/^[a-z]/, c => `[${c}${c.toUpperCase()}]`)).join('|') /* either case: a guard word may start the sentence */
const not = w => String.raw`(?<!\b(?:${any(w)})\s)`, was = w => String.raw`(?<=\b(?:${any(w)})\s)`, fix = (re, to) => [new RegExp(re, 'g'), (m, c) => (c === c.toUpperCase() ? to[0].toUpperCase() : to[0]) + to.slice(1)]
const WORDS = [
  fix(was('who|that|which|what|it|he|she|one|everything|everyone|everybody|someone|somebody|something|anyone|anything|nothing|nobody|this') + String.raw`(l)ives\b`, 'livz'),
  fix(not(String.raw`their|our|your|my|his|her|its|the|whose|these|those|many|all|both|nine|two|three|four|five|six|seven|eight|ten|hundreds|thousands|millions|of|save|saves|saved|saving|lost|lose|risk|risks|risking|own|real|whole|entire|other|private|daily|busy|human|young|people[’']s|changed|change|changes|touch|touched|ruin|ruined|improve|improves|improved|transform|transformed`) + String.raw`\b(l)ives(?=\s+(?:in|on|at|inside|under|beside|by|with|near|here|there|where|alone|together|just|right|next|nearby|somewhere|abroad|upstairs|downstairs|across|behind|within|outside)\b)`, 'livz'),
  fix(not(String.raw`so|too|very|really|quite|pretty|this|that|how|as|is|are|was|were|be|been|being|am|it[’']s|that[’']s|we[’']re|you[’']re|they[’']re|get|gets|getting|got|stay|stays|stayed|keep|keeps|kept|come|comes|came|coming|sit|sits|stand|stands|fairly|super|rather|more|most|a|the|at|up|draw|draws|drew|drawing`) + String.raw`\b([Cc])lose(?=\s+(?:${OBJ}|down|out|off)\b)`, 'cloze'),
  fix(was(String.raw`to|will|[’']ll|can|could|should|would|might|must|may|please|then|don[’']t|didn[’']t|won[’']t|let[’']s`) + String.raw`(c)lose\b(?!\s+(?:to|by|enough|call|friend|friends|attention|look|eye|eyes|together|range|second|behind)\b)`, 'cloze'),
  fix(not(NOUN) + String.raw`\b([Uu])se(?=\s+(?:${OBJ}|up|less|fewer|more)\b)`, 'yooz'),
  fix(not(NOUN) + String.raw`\b([Uu])ses(?=\s+(?:${OBJ}|up|less|fewer|more)\b)`, 'yoozes'),
  fix(not(String.raw`${NOUN}|new|world|track|my|your|his|her|our|their|criminal|clean|bad|perfect|public|medical|on|off|this|that|police|school|work|service|safety|winning`) + String.raw`\b([Rr])ecord(?=\s+(?:${OBJ}|yourself|myself|what|how|while)\b)`, 'rekord'),
  fix(not(String.raw`the|a|an|no|cold|strong|warm|north|south|east|west|high|light|gentle|of|in|against|second|tail|head|solar|this|that|biting|icy|fierce|bitter|howling|stiff`) + String.raw`\b([Ww])ind(?=\s+(?:it|them|up|down)\b)`, 'wined'),
  fix(not(String.raw`a|the|single|one|first|few|no|each|every|lone|another|and`) + String.raw`\b([Tt])ear(?=\s+(?:it|them|this|that|apart|down|off|open|out|into|through|away)\b)`, 'tair'),
  fix(not(String.raw`an|no|the|good|poor|any`) + String.raw`\b([Ee])xcuse(?=\s+me\b)`, 'excuze'),
]
/** the verbs above spelt as they sound; everything else as it was */
export const homographs = t => WORDS.reduce((t, [a, b]) => t.replace(a, b), t)

/** a quick guess from the PC's size, before anything downloads: the setup shows it as Recommended, and the benchmark confirms it after install */
export function guess(cpus = os.cpus().length, mem = os.totalmem()) {
  const gb = mem / 2 ** 30, threads = cpus
  const tier = threads >= 8 && gb >= 7.5 ? 'full' : threads >= 4 ? 'light' : 'windows'
  const why = tier === 'full' ? `This PC has ${threads} threads and ${Math.round(gb)} GB of memory, plenty for my full voice.` : tier === 'light' ? `This PC has ${threads} threads and ${Math.round(gb)} GB of memory, so my lighter voice will sound smoother.` : `This PC has only ${threads} threads, so my voice would stutter. The Windows voice is the safe choice.`
  return { tier, threads, gb: Math.round(gb * 10) / 10, why }
}
/** what the benchmark means: which tier to use, or the Windows voice, and why in plain words */
export function verdict(b) {
  if (b.full && b.full.rtf <= RTF_FULL) return { use: 'full', why: 'My full voice runs smoothly on this PC.' }
  if (b.light && b.light.rtf <= RTF_LIGHT) return { use: 'light', why: b.full ? 'My full voice is a touch heavy for this PC, so I’m using my lighter one. It sounds almost the same.' : 'My lighter voice runs smoothly on this PC.' }
  if (!b.light && b.full) return { use: null, why: 'My full voice is a touch heavy for this PC, so I’ll try my lighter one.' }
  return { use: 'windows', why: 'Your PC would make my voice stutter, so I’d stick with the Windows voice.' }
}

/** text as she should say it: no Markdown, links or symbols read out, the tricky words spelt as they sound */
export function spoken(t) {
  t = String(t ?? '').replace(/```[\s\S]*?```/g, ' ').replace(/`([^`]*)`/g, '$1').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, 'the link').replace(/[*_#>~|]+/g, ' ')
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/\s*[–—]\s*/g, ', ').replace(/\s+/g, ' ').trim()
  for (const [a, b] of SAY) t = t.replace(a, b); return homographs(t)
}
/** sentences, the first kept short so her first words come quickly; long ones break at a comma or a colon */
export function sentences(t) {
  const out = [], raw = spoken(t).match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)/g) ?? []
  for (let s of raw.map(x => x.trim()).filter(Boolean)) {
    const cap = out.length ? 220 : 110
    while (s.length > cap) { const cut = Math.max(s.lastIndexOf(', ', cap), s.lastIndexOf('; ', cap), s.lastIndexOf(': ', cap)); const at = cut > 24 ? cut + 1 : Math.max(s.lastIndexOf(' ', cap), 24); out.push(s.slice(0, at).trim()); s = s.slice(at).trim() }
    if (s) { if (out.length && out.at(-1).length < 14 && out.length > 1) out[out.length - 1] += ' ' + s; else out.push(s) }
  }
  return out.filter(s => /[\p{L}\p{N}]/u.test(s))
}
/** 16-bit mono WAV from Kokoro's float samples */
export function wav(pcm, rate) {
  const n = pcm.length, b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round((pcm[i] || 0) * 32767))), 44 + i * 2)
  return b
}

/** one file, resumable: what is already on disk is kept and hashed again, the rest is asked for with a Range; a wrong hash starts that file over once */
export async function fetchFile(url, to, size, algo, want, tick = () => {}, signal) {
  if (fs.existsSync(to) && fs.statSync(to).size === size && await hashOf(to, algo, size) === want) { tick(size); return }
  const part = to + '.part'; fs.mkdirSync(path.dirname(to), { recursive: true })
  for (let tries = 0; ; tries++) {
    let have = fs.existsSync(part) ? fs.statSync(part).size : 0; if (have > size) { fs.rmSync(part); have = 0 }
    const h = hasher(algo, size); if (have) await new Promise((ok, no) => fs.createReadStream(part).on('data', d => h.update(d)).on('end', ok).on('error', no)); tick(have)
    try {
      if (have < size) {
        const r = await fetch(url, { headers: have ? { Range: `bytes=${have}-` } : {}, redirect: 'follow', signal })
        if (r.status === 416) { fs.rmSync(part, { force: true }); continue }
        if (!r.ok) throw Error(`The download was refused (${r.status}).`)
        if (have && r.status !== 206) { have = 0; h.reset() } /* the server sent it all again: start the file over */
        const out = fs.createWriteStream(part, { flags: have ? 'a' : 'w' }); let got = have
        try { for await (const c of r.body) { h.update(c); got += c.length; if (!out.write(c)) await new Promise(ok => out.once('drain', ok)); tick(got) } } finally { await new Promise(ok => out.end(ok)) }
      }
      if (fs.statSync(part).size !== size) throw Error('The download stopped early.')
      if (h.digest() !== want) { fs.rmSync(part, { force: true }); if (tries < 1) continue; throw Error('A downloaded file did not match its checksum.') }
      fs.renameSync(part, to); return
    } catch (e) { if (signal?.aborted || tries >= 4 || /checksum|refused/.test(e.message)) throw e; await new Promise(ok => setTimeout(ok, 1500 * (tries + 1))) }
  }
}
/* sha256 of the bytes, or Git's blob sha1 ("blob <size>\0" first) */
function hasher(algo, size) { let h; const reset = () => { h = crypto.createHash(algo); if (algo === 'sha1') h.update(`blob ${size}\0`) }; reset(); return { update: d => h.update(d), digest: () => h.digest('hex'), reset } }
async function hashOf(f, algo, size) { const h = hasher(algo, size); await new Promise((ok, no) => fs.createReadStream(f).on('data', d => h.update(d)).on('end', ok).on('error', no)); return h.digest() }

export function voiceService({ data, here, say, prefs = () => ({}), keep = () => {}, base = process.env.WORKSTATION_VOICE_URL || `https://huggingface.co/${REPO}/resolve/${REV}/` }) {
  const ROOT = path.join(data, 'voice'), CACHE = path.join(data, 'tts-cache')
  const S = { progress: null, ready: false, loaded: null, why: null, benches: {}, verdict: null }
  let worker = null, n = 0, loading = null, cacheSize = -1; const waits = new Map(), jobs = []
  const okFile = t => path.join(ROOT, t, 'ok.json'), mark = t => { try { return JSON.parse(fs.readFileSync(okFile(t), 'utf8')) } catch { return null } }
  const installed = () => Object.keys(TIERS).filter(t => mark(t)?.rev === REV && mark(t)?.dtype === TIERS[t].dtype)
  for (const t of installed()) { const b = mark(t)?.bench; if (b) S.benches[t] = b } if (Object.keys(S.benches).length) S.verdict = verdict(S.benches)
  const P = () => prefs() ?? {}, engineOf = () => P().voiceEngine === 'kokoro' ? 'kokoro' : 'windows'
  const tierOf = () => { const t = P().voiceTier, have = installed(); return have.includes(t) ? t : have.includes('full') && S.verdict?.use !== 'light' ? 'full' : have[0] ?? (TIERS[t] ? t : null) }
  const nameOf = () => VOICES.some(v => v.id === P().voiceName) ? P().voiceName : 'af_heart', speedOf = s => Math.max(.85, Math.min(1.2, +(s ?? P().voiceSpeed ?? 1) || 1))
  const runtime = () => fs.existsSync(path.join(here, 'tts', 'node_modules', 'kokoro-js', 'package.json'))
  /* everything the setup and Settings show. ready: her own voice is what you hear now (chosen, and loaded). progress: 0 to 1 while installing, else null
     (doing has the detail). bench: the tier in use, with ok false when this PC should keep Windows' voice and stutter when a heavier tier was too slow. */
  function view() {
    const g = guess(), tier = tierOf(), v = S.verdict, b0 = (v?.use && S.benches[v.use]) || (tier && S.benches[tier]) || S.bench || null, d = S.progress
    const bench = b0 && { ...b0, ok: v ? v.use !== 'windows' : true, stutter: !!(S.benches.full && S.benches.full.rtf > RTF_FULL) || v?.use === 'windows' }
    return { t: 'voice.state', runtime: runtime(), installed: installed(), tier, engine: engineOf(), name: nameOf(), speed: speedOf(), windowsVoice: P().voiceWindows ?? null, ready: engineOf() === 'kokoro' && S.ready && S.loaded === tier,
      progress: d && d.step !== 'error' ? Math.min(1, (d.pct ?? 0) / 100) : null, doing: d, bench, benches: S.benches, recommend: v?.use ?? null, why: v?.why ?? S.why ?? null,
      guess: g.tier, guessWhy: g.why, specs: { threads: g.threads, gb: g.gb }, sizes: Object.fromEntries(Object.entries(SIZES).map(([k, b]) => [k, Math.round(b / 2 ** 20)])), bytes: SIZES, voices: VOICES, preview: PREVIEW }
  }
  const tell = () => say(view())

  // ---- the worker: made when first needed, made again if it ever stops
  function ask(m, xfer) { const w = spawnWorker(), id = ++n; return new Promise((ok, no) => { waits.set(id, { ok, no }); w.postMessage({ ...m, n: id }, xfer) }) }
  function spawnWorker() {
    if (worker) return worker
    const w = worker = new Worker(path.join(here, 'tts', 'worker.mjs'), { resourceLimits: { maxOldGenerationSizeMb: 1024 } })
    w.on('message', m => { const x = waits.get(m.n); if (!x) return; waits.delete(m.n); m.ok ? x.ok(m) : x.no(Error(m.why)) })
    const gone = e => { if (worker !== w) return; worker = null; S.ready = false; S.loaded = null; loading = null; if (e) S.why = /Cannot find (package|module)/.test(String(e.message)) ? 'The voice runtime is missing from app\\tts.' : String(e.message ?? e).slice(0, 200); for (const [k, x] of waits) { waits.delete(k); x.no(Error(S.why || 'The voice stopped.')) } }
    w.on('error', gone); w.on('exit', () => gone(null)); w.unref(); return w
  }
  function load(tier) {
    if (S.ready && S.loaded === tier) return Promise.resolve()
    if (loading?.tier === tier) return loading.p
    S.ready = false; const p = ask({ do: 'load', root: ROOT, tier, dtype: TIERS[tier].dtype }).then(() => { S.loaded = tier; S.ready = true; S.why = null; loading = null; tell() }, e => { loading = null; S.why = e.message; tell(); throw e })
    loading = { tier, p }; return p
  }
  const make = (text, voice, speed) => ask({ do: 'gen', text, voice, speed })

  // ---- the cache: one WAV per sentence, by a hash of what makes it sound the way it does
  const keyOf = (text, voice, tier, speed) => crypto.createHash('sha256').update(JSON.stringify([text, voice, tier, Math.round(speed * 100) / 100, REV])).digest('hex').slice(0, 40)
  function fromCache(k) { const f = path.join(CACHE, k + '.wav'); try { const b = fs.readFileSync(f); const t = new Date(); fs.utimes(f, t, t, () => {}); return b } catch { return null } }
  async function toCache(k, b) {
    try {
      await fsp.mkdir(CACHE, { recursive: true }); await fsp.writeFile(path.join(CACHE, k + '.wav'), b)
      if (cacheSize < 0) { cacheSize = 0; for (const f of await fsp.readdir(CACHE)) try { cacheSize += (await fsp.stat(path.join(CACHE, f))).size } catch {} } else cacheSize += b.length
      if (cacheSize > CACHE_MAX) { const l = []; for (const f of await fsp.readdir(CACHE)) try { const s = await fsp.stat(path.join(CACHE, f)); l.push([s.mtimeMs, s.size, f]) } catch {} l.sort((a, b) => a[0] - b[0]); cacheSize = l.reduce((a, x) => a + x[1], 0); for (const [, sz, f] of l) { if (cacheSize <= CACHE_KEEP) break; try { await fsp.rm(path.join(CACHE, f)); cacheSize -= sz } catch {} } }
    } catch (e) { console.error('tts cache', e.message) }
  }

  // ---- speaking: one job per tts.say, its sentences made in order; the worker does one at a time across all jobs
  let running = false
  async function run() {
    if (running) return; running = true
    try {
      while (jobs.length) {
        const j = jobs[0]; if (j.stopped || j.i >= j.parts.length) { jobs.shift(); continue }
        const s = j.parts[j.i], seq = j.i++, last = j.i >= j.parts.length, k = keyOf(s, j.voice, j.tier, j.speed); let b = fromCache(k), ms = 0, cached = !!b
        if (!b) { try { await load(j.tier); const r = await make(s, j.voice, j.speed); ms = Math.round(r.ms); b = wav(r.pcm, r.rate); toCache(k, b) } catch (e) { j.stopped = true; say({ t: 'tts.chunk', id: j.id, seq, last: true, error: e.message }); continue } }
        if (j.stopped) continue
        say({ t: 'tts.chunk', id: j.id, seq, b64: b.toString('base64'), rate: b.readUInt32LE(24), last, text: s, cached, ms })
        if (last) jobs.shift()
      }
    } finally { running = false }
  }
  function speak({ id, text, speed, voice, tier }) {
    id = String(id ?? crypto.randomUUID()); tier = TIERS[tier] && installed().includes(tier) ? tier : tierOf()
    if (!tier || !installed().includes(tier)) return say({ t: 'tts.chunk', id, seq: 0, last: true, error: 'Tiffany’s voice is not installed yet.' })
    const parts = sentences(text); if (!parts.length) return say({ t: 'tts.chunk', id, seq: 0, last: true, b64: '', rate: 24000 })
    jobs.push({ id, parts, i: 0, tier, voice: VOICES.some(v => v.id === voice) ? voice : nameOf(), speed: speedOf(speed) }); run()
  }
  const stop = ({ id }) => { for (const j of jobs) if (id == null || j.id === String(id)) j.stopped = true }

  // ---- installing: download, check, then a real benchmark on this PC decides which voice she uses
  let installing = null
  async function bench(tier) {
    S.progress = { tier, step: 'bench', pct: 100 }; tell()
    await load(tier); await make('Hello.', 'af_heart', 1) /* the first run of a model is always slow: warm it, then measure */
    const t0 = performance.now(), a = await make(BENCH[0], 'af_heart', 1), firstAudioMs = Math.round(performance.now() - t0), b = await make(BENCH[1], 'af_heart', 1)
    const secs = (a.pcm.length + b.pcm.length) / a.rate, rtf = Math.round((a.ms + b.ms) / 1000 / secs * 1000) / 1000
    const r = { tier, rtf, firstAudioMs, secs: Math.round(secs * 10) / 10, threads: os.cpus().length, at: Date.now() }
    S.benches[tier] = r; const m = mark(tier); if (m) fs.writeFileSync(okFile(tier), JSON.stringify({ ...m, bench: r })); return r
  }
  async function install1(tier) {
    const T = TIERS[tier], dir = path.join(ROOT, tier), total = SIZES[tier]; let done = 0, shown = 0, told = 0
    if (!runtime()) throw Error('The part that makes her voice is missing from app\\tts. Run get-voice.cmd once.')
    try { const st = await fsp.statfs?.(fs.existsSync(ROOT) ? ROOT : data); if (st && st.bavail * st.bsize < total * 1.1) throw Error(`There is not enough room on this drive: my ${T.label.toLowerCase()} voice needs ${Math.round(total / 2 ** 20)} MB.`) } catch (e) { if (/room/.test(e.message)) throw e }
    for (const [f, size, algo, want] of T.files) {
      await fetchFile(base + f, path.join(dir, ...f.split('/')), size, algo, want, got => { const now = Date.now(), at = done + got; if (now - shown < 200 && got < size) return; shown = now; S.progress = { tier, step: 'download', file: f, got: at, size: total, pct: Math.min(99.9, Math.round(at / total * 1000) / 10) }; say({ t: 'voice.progress', ...S.progress }); if (now - told > 600) { told = now; tell() } })
      done += size
    }
    S.progress = { tier, step: 'check', got: total, size: total, pct: 100 }; say({ t: 'voice.progress', ...S.progress }); tell()
    fs.writeFileSync(okFile(tier), JSON.stringify({ rev: REV, tier, dtype: T.dtype, at: Date.now() }))
    const r = await bench(tier); S.bench = r; say({ t: 'voice.bench', ...r, bench: r })
  }
  function install({ tier }) {
    if (!TIERS[tier]) tier = guess().tier === 'full' ? 'full' : 'light'
    if (installing) return installing
    installing = (async () => {
      try {
        await install1(tier); let v = verdict(S.benches)
        if (v.use === null) { say({ t: 'voice.progress', tier: 'light', step: 'lighter', pct: 0, why: v.why }); await install1('light'); v = verdict(S.benches) } /* full stutters here: the lighter one, then the verdict again */
        S.verdict = v; S.progress = null
        if (v.use === 'windows') keep({ voiceEngine: 'windows' }); else { keep({ voiceEngine: 'kokoro', voiceTier: v.use }); load(v.use).catch(() => {}) }
        say({ t: 'voice.bench', ...S.benches[v.use] ?? S.bench, bench: S.benches[v.use] ?? S.bench, use: v.use, recommend: v.use, why: v.why, benches: S.benches }); tell()
      } catch (e) { S.progress = { tier, step: 'error', error: e.message }; say({ t: 'voice.progress', ...S.progress }); S.why = e.message; tell(); S.progress = null }
      finally { installing = null }
    })(); return installing
  }
  function use({ engine, tier, name, speed, windows }) {
    const p = {}; if (engine === 'kokoro' || engine === 'windows') p.voiceEngine = engine; if (TIERS[tier]) p.voiceTier = tier; if (VOICES.some(v => v.id === name)) p.voiceName = name
    if (speed != null && isFinite(+speed)) p.voiceSpeed = speedOf(+speed); if (windows !== undefined) p.voiceWindows = typeof windows === 'string' && windows ? windows.slice(0, 120) : null
    keep(p); const t = tierOf(); if (engineOf() === 'kokoro' && t && installed().includes(t)) load(t).catch(() => {}); tell()
  }
  /* after the engine starts, quietly: only if her voice is installed and chosen; a short word warms it so the first reply comes quickly */
  function warm() { const t = tierOf(); if (engineOf() !== 'kokoro' || !t || !installed().includes(t)) return; load(t).then(() => make('Hi.', nameOf(), 1)).catch(e => console.error('tts warm', e.message)) }
  function remove({ tier }) { if (!TIERS[tier] || installing) return; if (S.loaded === tier) { worker?.terminate(); worker = null; S.ready = false; S.loaded = null } fs.rmSync(path.join(ROOT, tier), { recursive: true, force: true }); delete S.benches[tier]; S.verdict = Object.keys(S.benches).length ? verdict(S.benches) : null; if (!installed().length && engineOf() === 'kokoro') keep({ voiceEngine: 'windows' }); tell() }
  return {
    act: { 'voice.install': install, 'voice.state': tell, 'voice.use': use, 'voice.remove': remove, 'tts.say': speak, 'tts.stop': stop },
    warm, view, ready: () => engineOf() === 'kokoro' && S.ready && S.loaded === tierOf(), close() { worker?.terminate(); worker = null },
    /** her voice as sound, for the video studio's narration: { pcm, rate }; refuses when Kokoro is not installed, so the caller can use another voice */
    async synth(text, { voice, speed } = {}) { const t = tierOf(); if (!t || !installed().includes(t)) throw Error('Tiffany’s voice is not installed yet.'); await load(t); const r = await make(spoken(text), VOICES.some(v => v.id === voice) ? voice : nameOf(), speedOf(speed)); return { pcm: r.pcm, rate: r.rate } },
  }
}
