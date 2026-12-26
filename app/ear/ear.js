// Turns microphone sound into words while you are still speaking. Runs locked in: it can read this folder and nothing else,
// cannot write files, start programs or reach the internet. Sound comes in on stdin (16 kHz, 16-bit, one channel) and is never kept.
'use strict'
for (const k of ['fetch', 'WebSocket', 'XMLHttpRequest']) { try { delete globalThis[k] } catch {} }
// the package only needs a few constant numbers from here; the lock refuses the rest, and so does this
process.binding = n => { if (n !== 'constants') throw Error('not allowed'); return { fs: require('fs').constants } }
const path = require('path'), M = {}, at = f => path.join(__dirname, 'model', f).replace(/\\/g, '/')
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
const N = 4, STEP = 20480, PAUSE = .28, END = .85, LEAD = 8000, LONG = 45 * 16000
let set = null, text = '', floor = 60, quiet = 0, total = 0, lead = [], leadN = 0, rest = Buffer.alloc(0), spent = 0, flushed = false
const fresh = () => Array.from({ length: N }, (_, i) => { const s = ear.createStream(); if (i) s.acceptWaveform(16000, new Float32Array(STEP * i / N)); return { s, fed: STEP * i / N } })
function feed(c, f) { c.s.acceptWaveform(16000, f); c.fed += f.length; let did = false; while (ear.isReady(c.s)) { ear.decode(c.s); did = true } return did && ear.getResult(c.s).text.trim() }
const timed = fn => { const t = process.hrtime.bigint(); fn(); spent += Number(process.hrtime.bigint() - t) / 1e6 }
const tell = t => { if (t) { text = t; say({ t: 'words', text: t }) } }
// at a short pause the copy closest to its turn is topped up with silence, so the last words come out at once
const flush = () => { let best = set[0], left = 1e9; for (const c of set) { const l = STEP - c.fed % STEP; if (l < left) { left = l; best = c } } let t = ''; for (let i = 0; i < 2 && !t; i++) t = feed(best, new Float32Array(i ? STEP : left + 3200)); return t || text }
function close() { timed(() => { const t = flush(); if (t) say({ t: 'end', text: t }); for (const c of set) c.s.free() }); set = null; text = ''; total = 0 }
function work(f) { total += f.length; timed(() => { for (const c of set) { const t = feed(c, f); if (t) tell(t) } }) }
function take(f, rms) {
  if (rms < floor * 1.5) floor += (Math.max(8, rms) - floor) * .05; else floor = Math.min(floor * 1.004, 400)
  const loud = rms > Math.max(45, floor * 2.2)
  if (set) {
    work(f); if (loud) { quiet = 0; flushed = false } else quiet += f.length / 16000
    if (quiet > PAUSE && !flushed) { flushed = true; timed(() => { const t = flush(); if (t) { text = t; say({ t: 'words', text: t, pause: true }) } }) }
    if (quiet > END || total > LONG) close(); return
  }
  lead.push(f); leadN += f.length; while (leadN - lead[0].length > LEAD) leadN -= lead.shift().length
  if (loud) { set = fresh(); quiet = 0; flushed = false; const all = new Float32Array(leadN); let i = 0; for (const x of lead) { all.set(x, i); i += x.length } lead = []; leadN = 0; work(all) }
}
process.stdin.on('data', d => {
  rest = rest.length ? Buffer.concat([rest, d]) : d; const n = rest.length >> 1; if (n < 640) return
  for (let o = 0; o + 640 <= n; o += 640) { const f = new Float32Array(640); let e = 0; for (let i = 0; i < 640; i++) { const v = rest.readInt16LE((o + i) * 2); f[i] = v / 32768; e += v * v } take(f, Math.sqrt(e / 640)) }
  rest = Buffer.from(rest.subarray((n - n % 640) * 2))
}).on('end', () => { if (set) close(); if (process.env.EAR_STATS) say({ t: 'stats', spent: Math.round(spent) }); process.exit(0) })
// a first dummy run, so the first real word is not the slow one
{ const c = fresh(); for (const x of c) { feed(x, new Float32Array(STEP * 2)); x.s.free() } }
say({ t: 'ready' })
