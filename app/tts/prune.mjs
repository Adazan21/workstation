// Trims app\tts\node_modules after npm ci to what Tiffany's voice needs on 64-bit Windows: no other platforms' ONNX Runtime, no browser builds,
// no source maps, and only the voices Settings offers (app/tts.mjs VOICES). Run by get-voice.cmd; safe to run again.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), NM = path.join(HERE, 'node_modules'), { VOICES } = await import('../tts.mjs')
const gone = [], rm = p => { const f = path.join(NM, p); if (fs.existsSync(f)) { fs.rmSync(f, { recursive: true, force: true }); gone.push(p) } }
for (const d of ['darwin', 'linux', 'win32/arm64']) rm('onnxruntime-node/bin/napi-v3/' + d)
rm('onnxruntime-web'); rm('@types'); rm('@protobufjs'); rm('protobufjs'); rm('long'); rm('flatbuffers'); rm('guid-typescript'); rm('platform')
const dist = path.join(NM, '@huggingface/transformers/dist'); if (fs.existsSync(dist)) for (const f of fs.readdirSync(dist)) if (f !== 'transformers.node.mjs' && f !== 'transformers.node.cjs') rm('@huggingface/transformers/dist/' + f)
const keep = new Set(VOICES.map(v => v.id + '.bin')), vd = path.join(NM, 'kokoro-js/voices'); if (fs.existsSync(vd)) for (const f of fs.readdirSync(vd)) if (!keep.has(f)) rm('kokoro-js/voices/' + f)
rm('kokoro-js/dist/kokoro.web.js')
const size = d => fs.readdirSync(d, { withFileTypes: true }).reduce((a, e) => a + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0)
console.log(`Trimmed ${gone.length} parts; the voice runtime is now ${Math.round(size(NM) / 2 ** 20)} MB.`)
