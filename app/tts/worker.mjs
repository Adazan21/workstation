// Tiffany's own voice, the heavy part: Kokoro-82M (kokoro-js on onnxruntime-node, on the CPU) in a worker thread, so the engine never waits on it.
// It only reads the model folder it is given and its own voice files; nothing is fetched from the internet here (app/tts.mjs downloads the model).
import { parentPort } from 'node:worker_threads'
import { env } from '@huggingface/transformers'
import { KokoroTTS } from 'kokoro-js'
env.allowRemoteModels = false /* the model is on this PC already, or nothing */
env.allowLocalModels = true
let tts = null, at = ''
async function load({ root, tier, dtype }) {
  const key = root + '|' + tier + '|' + dtype; if (tts && at === key) return
  tts = null; env.localModelPath = root.replace(/\\/g, '/').replace(/\/?$/, '/'); tts = await KokoroTTS.from_pretrained(tier, { dtype, device: 'cpu' }); at = key
}
async function gen({ text, voice, speed }) {
  const t = performance.now(), a = await tts.generate(text, { voice, speed })
  return { pcm: a.audio, rate: a.sampling_rate, ms: performance.now() - t }
}
parentPort.on('message', async m => {
  try {
    if (m.do === 'load') { const t = performance.now(); await load(m); return parentPort.postMessage({ n: m.n, ok: true, ms: performance.now() - t }) }
    if (m.do === 'gen') { if (!tts) throw Error('The voice is not loaded.'); const r = await gen(m); return parentPort.postMessage({ n: m.n, ok: true, ...r }, [r.pcm.buffer]) }
  } catch (e) { parentPort.postMessage({ n: m.n, ok: false, why: String(e?.message ?? e).slice(0, 300) }) }
})
