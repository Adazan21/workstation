// Turns microphone sound into words while you are still speaking. Runs locked in: it can read this folder (and the downloaded models) and nothing else,
// cannot write files, start programs or reach the internet. Sound comes in on stdin (16 kHz, 16-bit, one channel) and is never kept.
// Two listeners. The careful one (better.js, in a worker, a far better model) hears what you have said so far every 150 ms while you speak, so the
// words on screen are right and come at once, and its words are the ones that count. The quick one here (Kroko, streaming) runs alongside: its words
// are used until the careful one is there (not downloaded yet, or an older window that does not allow the worker), and it tells words from music.
// A phrase ends when the words stop: no new word for 0.6 s once your voice has gone, and never more than 1.2 s after the last new word, so music or a
// video playing on does not keep it open (it used to wait for quiet, which a room with music never has). Stretches with no words are dropped.
'use strict'
for (const k of ['fetch', 'WebSocket', 'XMLHttpRequest']) { try { delete globalThis[k] } catch {} }
// the package only needs a few constant numbers from here; the lock refuses the rest, and so does this
process.binding = n => { if (n !== 'constants') throw Error('not allowed'); return { fs: require('fs').constants } }
const path = require('path'), fs = require('fs'), M = {}, at = f => path.join(__dirname, 'model', f).replace(/\\/g, '/')
require('./sherpa-onnx-wasm-nodejs.js')(M)
const say = o => process.stdout.write(JSON.stringify(o) + '\n')
const ear = require('./sherpa-onnx-asr.js').createOnlineRecognizer(M, {
  featConfig: { sampleRate: 16000, featureDim: 80 },
  modelConfig: { transducer: { encoder: at('encoder.onnx'), decoder: at('decoder.onnx'), joiner: at('joiner.onnx') }, tokens: at('tokens.txt'), numThreads: 1, provider: 'cpu', debug: 0, modelType: '' },
  decodingMethod: 'greedy_search', maxActivePaths: 4, enableEndpoint: 1,
  rule1MinTrailingSilence: 2.0, rule2MinTrailingSilence: 0.9, rule3MinUtteranceLength: 30,
})
// The recogniser hands out words every 1.28 s. Four copies, each a third of a second behind the last, take turns so new words arrive four times as often.
// While the room is quiet nothing is worked out, so listening costs almost nothing. The last half second is kept so no first word is clipped.
const N = 4, STEP = 20480, PAUSE = .28, END = .85, LEAD = 8000, LONG = 15 * 16000, STILL = 9600, MOST = 19200, IDLE = 40000, VOICE_GONE = 4000
let set = null, text = '', floor = 60, quiet = 0, total = 0, lead = [], leadN = 0, rest = Buffer.alloc(0), spent = 0, flushed = false, clip = [], clipN = 0
/* text: what is shown (careful words when there are some, else quick ones); quick: the quick listener's own; newAt: where in the phrase (samples) the words last changed;
   voiceAt: where a voice above the room's sound was last heard; spoke: the clock when this phrase's words or voice began; uid: which phrase */
let quick = '', newAt = 0, voiceAt = -1e9, spoke = 0, uid = 0, lastNewClock = 0, why = ''
/* the room's sound: the median of the last 6 s of levels, so steady music counts as room and a voice is what stands well above it (about 6 dB) */
const room = [], level = { v: 0 }
let leak = 0, vf = [], leadVF = []
function voiced(rms) { level.v += (rms - level.v) * .35; room.push(rms); if (room.length > 150) room.shift(); const m = [...room].sort((a, b) => a - b)[room.length >> 1] ?? 0; return level.v > Math.max(45, m * 2) }
const fresh = () => Array.from({ length: N }, (_, i) => { const s = ear.createStream(); if (i) s.acceptWaveform(16000, new Float32Array(STEP * i / N)); return { s, fed: STEP * i / N } })
function feed(c, f) { c.s.acceptWaveform(16000, f); c.fed += f.length; let did = false; while (ear.isReady(c.s)) { ear.decode(c.s); did = true } return did && ear.getResult(c.s).text.trim() }
const timed = fn => { const t = process.hrtime.bigint(); fn(); spent += Number(process.hrtime.bigint() - t) / 1e6 }
const key = t => String(t ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const shown = t => { if (!t || key(t) === key(text)) return; text = t; newAt = total; lastNewClock = Date.now(); if (!spoke) spoke = Date.now(); say({ t: 'words', text: t, t0: spoke }) }
const tell = t => { if (!t) return; if (t !== quick) { quick = t; if (!B.ready) shown(t) } } /* with the careful listener there, only its words count: the quick one also writes out songs and videos */
// at a short pause the copy closest to its turn is topped up with silence, so the last words come out at once
const flush = () => { let best = set[0], left = 1e9; for (const c of set) { const l = STEP - c.fed % STEP; if (l < left) { left = l; best = c } } let t = ''; for (let i = 0; i < 2 && !t; i++) t = feed(best, new Float32Array(i ? STEP : left + 3200)); return t || text }
const joined = () => { const all = new Float32Array(clipN); let i = 0; for (const x of clip) { all.set(x, i); i += x.length } return all }
function close() {
  const t0 = process.hrtime.bigint(); let t = ''; timed(() => { t = part.has ? quick : flush(); for (const c of set) c.s.free() }); const all = joined(), shownText = text || t, p = part.done, ready = p && p.uid === uid && p.text && p.upto >= all.length - 4000 ? p.text : null
  const info = { why, t0: spoke || Date.now(), last: lastNewClock || Date.now(), fore: vf }; set = null; text = ''; quick = ''; total = 0; clip = []; clipN = 0; spoke = 0; lastNewClock = 0; part.reset()
  if (ready) return finish(shownText, null, t0, { ...info, ready }) /* the careful words already cover it all: no need to hear it again */
  finish(shownText, all, t0, info)
}
/* a stretch with no words at all (music, a cough) is dropped quietly; the last half second is kept, in case words start in it */
function drop() { for (const c of set) c.s.free(); const all = joined(); leadVF = vf.slice(-13); set = null; text = ''; quick = ''; total = 0; clip = []; clipN = 0; spoke = 0; lastNewClock = 0; part.reset(); lead = [all.subarray(Math.max(0, all.length - LEAD))]; leadN = lead[0].length }
function work(f) { total += f.length; clip.push(f); clipN += f.length; timed(() => { for (const c of set) { const t = feed(c, f); if (t) tell(t) } }); part.maybe() }

// ---- the careful listener. MODELS: <data>/ear-models, given by the window. Its words are told in the order the phrases were said.
const MODELS = process.argv[2] || '', HERE_MODEL = MODELS && path.join(MODELS, 'parakeet-110m'), WAIT = 400 /* the careful words, if slower than this, give way to the quick ones */
const B = { w: null, kind: '', ready: false, tried: 0, failed: 0, n: 0, late: 0 }, queue = [], jobs = new Map()
const have = () => { try { return !!MODELS && fs.existsSync(path.join(HERE_MODEL, 'ok.json')) && fs.existsSync(path.join(HERE_MODEL, 'encoder.int8.onnx')) } catch { return false } }
function wake() {
  if (B.w || B.failed > 1 || !have() || Date.now() - B.tried < 10e3) return; B.tried = Date.now()
  let W; try { W = new (require('worker_threads').Worker)(path.join(__dirname, 'better.js'), { workerData: { dir: HERE_MODEL, native: fs.existsSync(path.join(__dirname, 'node_modules', 'sherpa-onnx-node', 'package.json')) } }) } catch { B.failed = 9; return } /* an older window: no workers allowed, so the quick listener carries on alone */
  B.w = W; B.late = 0; W.on('message', m => { if (m.t === 'ready') { B.ready = true; B.kind = m.kind; say({ t: 'better', on: true, by: m.kind }) } else if (m.t === 'heard') { B.late = 0; if (m.part) return part.got(m); const j = jobs.get(m.id); if (j) settle(j, m.err ? null : m.text, m.ms) } })
  const lost = () => { if (B.w !== W) return; B.w = null; B.ready = false; B.failed++; part.reset(); for (const j of jobs.values()) settle(j, null); say({ t: 'better', on: false }) }
  W.on('error', lost); W.on('exit', lost); W.unref?.()
}
/* what is on screen to answer, and the names the desktop knows (the engine writes them; read again only when they change) */
let hint = { at: 0, list: [] }
function expected() { try { const f = path.join(MODELS, 'expect.json'), t = fs.statSync(f).mtimeMs; if (t !== hint.at) { const j = JSON.parse(fs.readFileSync(f, 'utf8')); hint = { at: t, j } } const j = hint.j ?? {}; return [['Tiffany', 2.5], ...(Date.now() < (j.until ?? 0) ? j.phrases ?? [] : []).map(p => [p, 2]), ...(j.names ?? []).map(p => [p, 1.5])] } catch { return [['Tiffany', 2.5]] } } /* [phrase, boost]: her name most, the answers on screen, then app names a little */
/* the careful words while you speak: what has been said so far, heard again every 150 ms (400 ms for the slower WebAssembly build) while a voice or words are there,
   one at a time, so it never falls behind. Their words replace the quick ones on screen as they come. */
const part = { busy: false, has: false, done: null, sent: 0, n: 0,
  reset() { this.has = false; this.done = null; this.sent = 0; uid++ },
  maybe() { if (!B.ready || this.busy || !set) return; const gap = B.kind === 'native' ? 2400 : 6400; if (total - this.sent < gap || total < 4800) return; if (total - voiceAt > VOICE_GONE * 2 && !text) return /* no voice standing out: music alone, nothing to hear */
    const all = joined(), from = Math.max(0, all.length - 10 * 16000), pcm = all.slice(from); this.busy = true; this.sent = total; B.w.postMessage({ t: 'hear', id: 'p' + (++this.n), part: true, uid, upto: all.length, pcm, fore: Uint8Array.from(vf.slice(Math.floor(from / 640))), hot: expected() }, [pcm.buffer]) },
  got(m) { this.busy = false; if (m.uid !== uid || !set) return; const t = String(m.text ?? '').trim(); if (!t.replace(/[^\p{L}\p{N}]+/gu, '')) return; this.has = true; this.done = { uid: m.uid, text: t, upto: m.upto }; shown(t) },
}
function finish(t, all, t0, info = {}) {
  const j = { id: ++B.n, t, done: false, text: info.ready ?? null, ms: 0, at: t0, info }; queue.push(j)
  if (info.ready) j.done = true; else if (B.ready && all && all.length >= 4000) { jobs.set(j.id, j); j.timer = setTimeout(() => { settle(j, null); if (++B.late >= 2) B.w?.terminate().catch(() => {}) /* stuck twice running: it goes, and is tried again later */ }, WAIT); B.w.postMessage({ t: 'hear', id: j.id, pcm: all, fore: Uint8Array.from(info.fore ?? []), hot: expected() }, [all.buffer]) } else j.done = true
  drain(); wake()
}
function settle(j, text, ms = 0) { if (j.done) return; j.done = true; j.text = text; j.ms = ms; clearTimeout(j.timer); jobs.delete(j.id); drain() }
let drain = function () {
  while (queue.length && queue[0].done) { const j = queue.shift(), better = j.text && j.text.replace(/[^\p{L}\p{N}]+/gu, '') ? j.text : null, out = better ?? j.t /* nothing heard by the careful one: the quick one's words, if any */
    if (out) say({ t: 'end', text: out, ...(better && better !== j.t ? { was: j.t } : {}), by: better ? B.kind : 'quick', why: j.info.why, t0: j.info.t0, last: j.info.last, ...(process.env.EAR_STATS ? { ms: Math.round(Number(process.hrtime.bigint() - j.at) / 1e6), decode: Math.round(j.ms) } : {}) }) }
}
function take(f, rms) {
  if (rms < floor * 1.5) floor += (Math.max(8, rms) - floor) * .05; else floor = Math.min(floor * 1.004, 400)
  const loud = rms > Math.max(45, floor * 2.2), voice = voiced(rms)
  if (set) {
    work(f); vf.push(voice ? 1 : 0); if (voice) { voiceAt = total; if (!spoke) spoke = Date.now() } if (loud) { quiet = 0; flushed = false } else quiet += f.length / 16000
    const still = total - newAt /* samples since the words last changed */
    if (!flushed && (quiet > PAUSE || text && !part.has && still > 4800)) { flushed = true; timed(() => { const t = flush(); if (t && t !== quick) { quick = t; if (!part.has) { text = t; newAt = total; lastNewClock = Date.now(); say({ t: 'words', text: t, pause: true, t0: spoke || Date.now() }) } } }) } /* a pause, or words stopped coming: the last quick words out at once */
    if (text && still > STILL && total - voiceAt > VOICE_GONE) { why = 'words'; return close() } /* the words stopped and so did the voice */
    if (text && still > MOST) { why = 'most'; return close() } /* the words stopped, whatever is still playing */
    if (quiet > END) { why = 'quiet'; return close() }
    if (total > LONG) { why = 'long'; return close() }
    if (!text && (!quick && total > IDLE || total > 4 * IDLE) && total - voiceAt > VOICE_GONE) return drop() /* no words in two and a half seconds: not speech */
    return
  }
  leadVF.push(voice ? 1 : 0); if (leadVF.length > 13) leadVF.shift(); lead.push(f); leadN += f.length; while (leadN - lead[0].length > LEAD) leadN -= lead.shift().length
  if (loud) { set = fresh(); quiet = 0; flushed = false; newAt = 0; voiceAt = voice ? 0 : -1e9; why = ''; vf = [...leadVF.slice(-Math.ceil(leadN / 640)), ]; leadVF = []; const all = new Float32Array(leadN); let i = 0; for (const x of lead) { all.set(x, i); i += x.length } lead = []; leadN = 0; work(all) }
}
process.stdin.on('data', d => {
  rest = rest.length ? Buffer.concat([rest, d]) : d; const n = rest.length >> 1; if (n < 640) return
  for (let o = 0; o + 640 <= n; o += 640) { const f = new Float32Array(640); let e = 0; for (let i = 0; i < 640; i++) { const v = rest.readInt16LE((o + i) * 2); f[i] = v / 32768; e += v * v } take(f, Math.sqrt(e / 640)) }
  rest = Buffer.from(rest.subarray((n - n % 640) * 2))
}).on('end', () => { if (set) close(); const bye = () => { if (process.env.EAR_STATS) say({ t: 'stats', spent: Math.round(spent), by: B.kind || 'quick' }); B.w?.terminate().catch(() => {}); process.exit(0) }
  if (!queue.length) return bye(); const t = setTimeout(bye, 1200) /* the window waits 1.5 s before it stops a listener */; const d = drain; drain = () => { d(); if (!queue.length) { clearTimeout(t); bye() } } }) /* the last words are told before it goes */
// a first dummy run, so the first real word is not the slow one
{ const c = fresh(); for (const x of c) { feed(x, new Float32Array(STEP * 2)); x.s.free() } }
say({ t: 'ready' })
wake()
