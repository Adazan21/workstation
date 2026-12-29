// Better recognition: the careful listener's model (app/ear/better.js), fetched on request into <data>/ear-models, as her voice is (app/tts.mjs).
// NVIDIA Parakeet TDT 110M (the transducer half of nvidia/parakeet-tdt_ctc-110m, 36,000 hours of English; CC-BY-4.0, so NVIDIA is credited in Settings), as sherpa-onnx packs it: one archive from its GitHub release, resumed where it stopped and checked against
// the sha256 GitHub publishes; only the four files the listener needs come out of it (Windows' own tar), and each is checked again.
// It also writes what the listener should expect to hear (the answers on screen, the apps you have) to <data>/ear-models/expect.json, which the
// listener reads: it cannot be sent anything else, as its only input is the microphone.
// Messages: ear.state, ear.install, ear.remove, ear.expect. Nothing here ever blocks the engine.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fetchFile } from './tts.mjs'

const NAME = 'sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8'
export const MODEL = {
  id: 'parakeet-110m', label: 'Parakeet TDT 110M', licence: 'CC-BY-4.0, NVIDIA',
  url: `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${NAME}.tar.bz2`, size: 108035095, sha256: 'f628312e9fdf8686374cb01a69425c41732529d540860311f16f37cbc32cfe9b',
  files: [['encoder.int8.onnx', 131113202, '0f35509ddeb9b39002fb077d979a9fe74f06eb0bc4dd5c34f512f82e5111d657'], ['decoder.int8.onnx', 3955863, 'f7c331c5504c2e593c76ed22b728e3f554af6c4a383dde862e719ced08b1da19'],
    ['joiner.int8.onnx', 1411403, 'bf7dff69e9f2cdbe9943d70da358f38b361c115ba0105bae7e908e0d6ec782f6'], ['tokens.txt', 9953, '450e56bd2f036fe5b6aa821865838cc5aa9d8b0106134ce9a9ba0664abe6cd10']],
}
export const DISK = MODEL.files.reduce((a, f) => a + f[1], 0)
const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')

export function earService({ data, here, say, base = process.env.WORKSTATION_EAR_URL || MODEL.url, tar = TAR }) {
  const ROOT = path.join(data, 'ear-models'), DIR = path.join(ROOT, MODEL.id), OK = path.join(DIR, 'ok.json'), EXPECT = path.join(ROOT, 'expect.json')
  const S = { doing: null, active: null }; let abort = null, last = 0, hint = { phrases: [], names: [], until: 0 }
  const installed = () => { try { return JSON.parse(fs.readFileSync(OK, 'utf8')).sha256 === MODEL.sha256 && MODEL.files.every(([f, n]) => fs.statSync(path.join(DIR, f)).size === n) } catch { return false } }
  const runtime = () => fs.existsSync(path.join(here, 'ear', 'node_modules', 'sherpa-onnx-node', 'package.json')) ? 'native' : 'wasm'
  /* installed: on disk and checked. active: what the listener says it is using now ({ on, by: 'native' | 'wasm' }), or null with voice off. */
  const view = () => ({ t: 'ear.state', model: MODEL.label, licence: MODEL.licence, size: MODEL.size, disk: DISK, installed: installed(), runtime: runtime(), active: S.active, doing: S.doing, progress: S.doing && S.doing.step !== 'error' ? Math.min(1, (S.doing.pct ?? 0) / 100) : null })
  const tell = () => { say(view()) }, step = (d, force) => { S.doing = d; const t = Date.now(); if (force || t - last > 250) { last = t; tell() } }
  const run = (exe, args) => new Promise((ok, no) => { const p = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; p.stderr.on('data', d => { err += d }); p.on('error', no); p.on('exit', c => c === 0 ? ok() : no(Error(err.trim().split('\n').pop() || 'tar stopped (' + c + ')'))) })
  async function install() {
    if (abort) return tell(); if (installed()) { S.doing = null; return tell() }
    const ac = abort = new AbortController(), archive = path.join(ROOT, MODEL.id + '.tar.bz2'), tmp = path.join(ROOT, MODEL.id + '.new')
    try {
      fs.mkdirSync(ROOT, { recursive: true }); step({ step: 'download', pct: 0, text: 'Downloading' }, true)
      await fetchFile(base, archive, MODEL.size, 'sha256', MODEL.sha256, got => step({ step: 'download', pct: got / MODEL.size * 96, got, text: 'Downloading' }), ac.signal)
      step({ step: 'unpack', pct: 97, text: 'Unpacking' }, true); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true })
      if (!fs.existsSync(tar)) throw Error('Windows’ tar is missing, so the model cannot be unpacked.')
      await run(tar, ['-xjf', archive, '-C', tmp, ...MODEL.files.map(([f]) => NAME + '/' + f)]) /* only these four come out, whatever else is in it */
      step({ step: 'check', pct: 99, text: 'Checking' }, true)
      const { createHash } = await import('node:crypto')
      for (const [f, n, want] of MODEL.files) { const p = path.join(tmp, NAME, f); if (!fs.existsSync(p) || fs.statSync(p).size !== n) throw Error('The model archive was not as expected.'); const h = createHash('sha256'); await new Promise((ok, no) => fs.createReadStream(p).on('data', d => h.update(d)).on('end', ok).on('error', no)); if (h.digest('hex') !== want) throw Error('A model file did not match its checksum.') }
      fs.mkdirSync(DIR, { recursive: true }); for (const [f] of MODEL.files) fs.renameSync(path.join(tmp, NAME, f), path.join(DIR, f))
      fs.writeFileSync(OK, JSON.stringify({ id: MODEL.id, sha256: MODEL.sha256, at: new Date().toISOString() })) /* last, so a half-done install never counts */
      fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(archive, { force: true }); S.doing = null
    } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); S.doing = ac.signal.aborted ? null : { step: 'error', text: e.message }; if (!ac.signal.aborted) say({ t: 'toast', text: 'Better recognition did not download: ' + e.message }) }
    finally { if (abort === ac) abort = null; tell() }
  }
  function remove() {
    if (S.active && !abort) return say({ t: 'toast', text: 'Better recognition is in use. Turn voice off first, then remove it.' }) /* Windows will not delete a model that is open */
    abort?.abort(); try { fs.rmSync(OK, { force: true }); fs.rmSync(DIR, { recursive: true, force: true }); fs.rmSync(path.join(ROOT, MODEL.id + '.tar.bz2'), { force: true }); fs.rmSync(path.join(ROOT, MODEL.id + '.tar.bz2.part'), { force: true }) } catch (e) { say({ t: 'toast', text: 'Turn voice off first, then remove it again (' + e.code + ').' }) } S.doing = null; tell()
  }
  /* what the listener should expect: phrases for two minutes (the answers on screen), the names for as long as voice is on */
  function write() { try { fs.mkdirSync(ROOT, { recursive: true }); const t = EXPECT + '.tmp'; fs.writeFileSync(t, JSON.stringify(hint)); fs.renameSync(t, EXPECT) } catch {} }
  const clean = l => [...new Set((Array.isArray(l) ? l : []).map(x => String(x ?? '').replace(/\s*\(.*?\)/g, '').replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim()).filter(x => x && x.length <= 40))]
  return {
    view, installed, dir: DIR,
    /** the listener told us what it runs: { w: 'better', on, by } */
    heard(m) { S.active = m.on ? { on: true, by: m.by } : null; tell() }, off() { if (S.active) { S.active = null; tell() } },
    names(list) { hint = { ...hint, names: clean(list).slice(0, 80) }; write() },
    act: { 'ear.state': tell, 'ear.install': () => { install() }, 'ear.remove': remove, 'ear.expect': ({ phrases }) => { hint = { ...hint, phrases: clean(phrases).slice(0, 60), until: Date.now() + 120e3 }; write() } },
  }
}
