// The careful listener: once you stop speaking, ear.js hands it the whole of what you said, and it writes it out again with a much better model
// (NVIDIA Parakeet TDT 110M, run by sherpa-onnx). A worker thread, so the quick listener never waits for it. Locked in as ear.js is: no network,
// and it reads only this folder and the model's. It uses sherpa-onnx's own Windows build (node_modules, from get-ear.cmd) when the window allows it,
// as that is four times quicker and can be steered towards the words on screen; otherwise the WebAssembly build that ships here.
'use strict'
for (const k of ['fetch', 'WebSocket', 'XMLHttpRequest']) { try { delete globalThis[k] } catch {} }
process.binding = n => { if (n !== 'constants') throw Error('not allowed'); return { fs: require('fs').constants } }
const { parentPort, workerData } = require('worker_threads'), path = require('path'), fs = require('fs'), os = require('os')
const { dir, native } = workerData, at = f => path.join(dir, f).replace(/\\/g, '/')
const base = { featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { transducer: { encoder: at('encoder.int8.onnx'), decoder: at('decoder.int8.onnx'), joiner: at('joiner.int8.onnx') }, tokens: at('tokens.txt'), modelType: 'nemo_transducer', provider: 'cpu', debug: 0 }, maxActivePaths: 4, hotwordsScore: 2 }
let rec = null, kind = '', M = null
if (native) try {
  const so = require(path.join(__dirname, 'node_modules', 'sherpa-onnx-node'))
  rec = new so.OfflineRecognizer({ ...base, modelConfig: { ...base.modelConfig, numThreads: Math.max(2, Math.min(4, Math.floor(os.cpus().length / 3))) }, decodingMethod: 'modified_beam_search' }); kind = 'native'
} catch (e) { rec = null }
if (!rec) { M = {}; require('./sherpa-onnx-wasm-nodejs.js')(M); rec = new (require('./sherpa-onnx-asr.js').OfflineRecognizer)({ ...base, modelConfig: { ...base.modelConfig, numThreads: 1 }, decodingMethod: 'greedy_search' }, M); kind = 'wasm' }

/* hotwords: the model spells in pieces of words, with capitals (" T", "iff", "any"); each phrase is written in its pieces, a few ways, as it might be said */
const pieces = new Set(fs.readFileSync(at('tokens.txt'), 'utf8').split(/\r?\n/).map(l => l.split(' ')[0]).filter(Boolean)), made = new Map()
const fewest = s => { const n = s.length, best = new Array(n + 1).fill(null); best[0] = []; for (let i = 0; i < n; i++) if (best[i]) for (let j = Math.min(n, i + 16); j > i; j--) { const p = s.slice(i, j); if (pieces.has(p) && (!best[j] || best[j].length > best[i].length + 1)) best[j] = [...best[i], p] } return best[n] }
const greedy = s => { const out = []; let i = 0; while (i < s.length) { let j = s.length; while (j > i && !pieces.has(s.slice(i, j))) j--; if (j === i) return null; out.push(s.slice(i, j)); i = j } return out }
function spelt(phrase) {
  if (made.has(phrase)) return made.get(phrase); const ws = phrase.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').trim().split(/\s+/).filter(Boolean), out = new Set()
  if (ws.length && ws.length <= 5) for (const cap of [0, 1, 2]) for (const f of [fewest, greedy]) { const ps = ws.map((w, k) => f('▁' + (cap === 1 || cap === 2 && k === 0 ? w[0].toUpperCase() + w.slice(1) : w))); if (ps.every(Boolean)) out.add(ps.flat().join(' ')) }
  const r = [...out]; if (made.size > 2000) made.clear(); made.set(phrase, r); return r
}
const hotwords = list => { const seen = new Set(), out = []; for (const [p, s] of list ?? []) { const k = String(p).toLowerCase(); if (seen.has(k) || seen.size >= 120) continue; seen.add(k); for (const x of spelt(String(p))) out.push(x + ' :' + (+s || 2)) } return out.join('/') } /* [phrase, boost] pairs */

/* only the words said where a voice stood out from the room (ear.js marks each 40 ms): not a song's words, nor a video's, playing behind you.
   No voice at all: no words. A voice but no word lined up with it (timings off): every word, as before. */
function fore(r, flags) {
  const all = String(r.text ?? '').trim(), toks = r.tokens, ts = r.timestamps; if (!flags || !flags.length || !Array.isArray(toks) || !Array.isArray(ts) || toks.length !== ts.length) return all
  if (!flags.some(Boolean)) return ''; const near = t => { const a = Math.max(0, Math.floor((t - .2) / .04)), b = Math.min(flags.length - 1, Math.ceil((t + .5) / .04)); for (let k = a; k <= b; k++) if (flags[k]) return true; return false }
  let out = '', keep = false, any = false; toks.forEach((p, i) => { if (/^\s/.test(p) || i === 0) keep = near(ts[i]); if (keep) { out += p; any = true } })
  return any ? out.trim() : all
}
parentPort.on('message', m => {
  if (m?.t !== 'hear') return; const t0 = process.hrtime.bigint(); let text = null, err = null, s = null
  try {
    const hw = kind === 'native' ? hotwords(m.hot) : ''
    if (kind === 'native') { s = hw ? rec.createStream(hw) : rec.createStream(); s.acceptWaveform({ sampleRate: 16000, samples: m.pcm }) } else { s = rec.createStream(); s.acceptWaveform(16000, m.pcm) }
    rec.decode(s); const r = rec.getResult(s); text = fore(r, m.fore)
  } catch (e) { err = String(e?.message ?? e) } finally { try { s?.free?.() } catch {} }
  parentPort.postMessage({ t: 'heard', id: m.id, text, err, ms: Number(process.hrtime.bigint() - t0) / 1e6, part: m.part, uid: m.uid, upto: m.upto })
})
/* a first dummy run, so the first real answer is not the slow one */
try { const s = rec.createStream(), z = new Float32Array(16000); if (kind === 'native') s.acceptWaveform({ sampleRate: 16000, samples: z }); else s.acceptWaveform(16000, z); rec.decode(s); s.free?.() } catch {}
parentPort.postMessage({ t: 'ready', kind })
