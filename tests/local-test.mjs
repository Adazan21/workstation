// "Set up a local model for me" (app/local.mjs), end to end on the real engine, as a pretend run (WORKSTATION_LOCAL_DRYRUN): no runtime is installed and
// nothing is downloaded; a stand-in Ollama answers instead. Checks: the scan suggests a model the PC already has first (a Qwen over a bigger other model),
// sizes a Qwen download to the PC (Qwen 4 35B when it fits), installs with progress, makes it the lead of the AI team, measures its speed, and says it is ready.
//   node tests/local-test.mjs
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { fit, paramsOf } from '../app/local.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ENGINE = path.join(HERE, '../app/engine.mjs')
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 600))) }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'local-')), nap = ms => new Promise(r => setTimeout(r, ms)), G = 1e9
const free = () => new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)) }) })
// a fixed catalogue in the shape the scan reads from LM Studio's catalogue and Ollama's library
const CAT = path.join(tmp, 'catalogue.json'); fs.writeFileSync(CAT, JSON.stringify({ lmstudio: [], ollama: [['qwen4', '35b-a3b', 22], ['qwen3.8', '27b', 17.7], ['qwen3.5', '9b', 6.6], ['qwen3.5', '4b', 3.3], ['qwen3.5', '2b', 2.7]].map(([family, t, s]) => ({ source: 'ollama', key: family + ':' + t, family, size: s * G, params: paramsOf(t) })) }))
async function start(name, specs, have) {
  const home = path.join(tmp, name); fs.mkdirSync(path.join(home, 'data'), { recursive: true }); const port = await free()
  const env = { ...process.env, WORKSTATION_DATA: path.join(home, 'data'), WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_BRAIN: path.join(home, 'brain'), APPDATA: home, LOCALAPPDATA: home, USERPROFILE: home, HOME: home, HOMEPATH: home,
    WORKSTATION_LOCAL_DRYRUN: '1', WORKSTATION_OLLAMA: 'http://127.0.0.1:' + port, WORKSTATION_LOCAL_SPECS: JSON.stringify(specs), WORKSTATION_LOCAL_CATALOGUE: CAT }
  if (have) env.WORKSTATION_LOCAL_FAKE_HAVE = JSON.stringify(have)
  const E = spawn(process.execPath, [ENGINE], { env, stdio: ['pipe', 'pipe', 'pipe'] }), got = [], waits = []; let errs = ''; E.stderr.on('data', d => { errs += d })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } got.push(m); for (const w of [...waits]) if (w.f(m)) { waits.splice(waits.indexOf(w), 1); w.ok(m) } })
  const wait = (f, ms = 20000) => { const had = got.find(f); if (had) return Promise.resolve(had); return new Promise((ok, no) => { const w = { f, ok }; waits.push(w); setTimeout(() => no(Error('waited too long; stderr: ' + errs.slice(-400))), ms) }) }
  const tell = o => E.stdin.write(JSON.stringify(o) + '\n')
  await nap(600); tell({ t: 'hello' }); await wait(m => m.t === 'engine')
  return { got, wait, tell, errs: () => errs, data: path.join(home, 'data'), stop: async () => { E.kill(); await nap(300) } }
}
const after = (got, i) => got.slice(i)
try {
  check('a model in graphics memory runs fast, one that spills runs slower, a huge one not at all', fit(10 * G, { vram: 16 * G, ram: 32 * G }) === 'fast' && fit(20 * G, { vram: 16 * G, ram: 32 * G }) === 'slow' && fit(40 * G, { vram: 16 * G, ram: 32 * G }) === null)
  check('sizes are read from names', paramsOf('qwen4:35b-a3b') === 35 && paramsOf('Qwen3.5-4B-GGUF') === 4 && paramsOf('gpt-oss-20b') === 20)
  // 1. a PC that already has models: the best one it has, a Qwen before a bigger other model; the download stays as the other choice
  let e = await start('has', { vramGB: 16, ramGB: 32, gpu: 'Test GPU', cores: 12 }, [{ name: 'qwen3.5:9b', size: 6.6 * G }, { name: 'gemma3:12b', size: 8.1 * G }, { name: 'llama3.2:3b', size: 2 * G }, { name: 'nomic-embed-text:latest', size: .27 * G }])
  e.tell({ t: 'local.scan' }); let s = await e.wait(m => m.t === 'local.scan')
  check('the scan reads the PC', s.specs?.vramGB === 16 && s.specs.ramGB === 32 && s.specs.cores === 12, JSON.stringify(s.specs))
  check('it sees Ollama is here', s.runtime?.ollama === true, JSON.stringify(s.runtime))
  check('it lists what the PC has, with sizes, and leaves embedding models out', s.have?.length === 3 && s.have.every(h => h.source === 'ollama' && h.sizeGB > 0 && h.fits === true) && !s.have.some(h => /embed/.test(h.key)), JSON.stringify(s.have))
  check('it suggests one it already has first, a Qwen before a bigger other model', s.suggest?.kind === 'have' && s.suggest.id === 'ol-qwen3.5-9b', JSON.stringify(s.suggest))
  check('the Qwen 4 35B download is the other choice, and fits (slower)', s.alt?.kind === 'get' && s.alt.name === 'Qwen 4 35B' && s.alt.top === true && s.alt.slow === true, JSON.stringify(s.alt))
  let i = e.got.length; e.tell({ t: 'local.install', pick: { id: s.suggest.id } }); let r = await e.wait(m => m.t === 'local.ready' || m.t === 'local.error', 40000)
  check('using one it has: ready', r.t === 'local.ready' && r.id === 'ol-qwen3.5-9b', JSON.stringify(r) + e.errs().slice(-300))
  check('no runtime install and no download for one it has', !after(e.got, i).some(m => m.t === 'local.progress' && /runtime|download/.test(m.step)), JSON.stringify(after(e.got, i).filter(m => m.t === 'local.progress')))
  check('it leads the AI team now', JSON.parse(fs.readFileSync(path.join(e.data, 'models.json'), 'utf8')).lead === 'ol-qwen3.5-9b' && after(e.got, i).some(m => m.t === 'team' && m.lead === 'ol-qwen3.5-9b'))
  check('its speed was measured', r.tps > 0, JSON.stringify(r))
  i = e.got.length; e.tell({ t: 'local.install', pick: { id: 'nothing-like-this' } }); r = await e.wait(m => m.t === 'local.error' && e.got.indexOf(m) >= i)
  check('a pick that was not suggested fails plainly, with try again', r.retry === true && /look again/i.test(r.text), JSON.stringify(r))
  await e.stop()
  // 2. a smaller PC with nothing installed: the largest Qwen that runs well, Ollama installed for it, downloaded with progress, leading, ready
  e = await start('small', { vramGB: 8, ramGB: 16, gpu: 'Small GPU', cores: 8 })
  e.tell({ t: 'local.scan' }); s = await e.wait(m => m.t === 'local.scan')
  check('no runtime and nothing on it', s.runtime?.ollama === false && s.runtime.lmstudio === false && s.have?.length === 0, JSON.stringify(s))
  check('it suggests the largest Qwen that runs well here, not the favourite that does not fit', s.suggest?.kind === 'get' && s.suggest.key === 'qwen3.5:9b' && s.suggest.slow === false && s.suggest.top === false, JSON.stringify(s.suggest))
  check('and says Ollama comes with it', s.suggest?.install === true && s.alt === null, JSON.stringify(s.suggest))
  i = e.got.length; e.tell({ t: 'local.install', pick: { id: s.suggest.id } }); r = await e.wait(m => m.t === 'local.ready' || m.t === 'local.error', 60000)
  const P = after(e.got, i).filter(m => m.t === 'local.progress'), steps = [...new Set(P.map(m => m.step))], dl = P.filter(m => m.step === 'download').map(m => m.pct)
  check('progress goes runtime, download, team, speed', steps.join() === 'runtime,download,team,bench', steps.join())
  check('the runtime install says what it is doing', P.some(m => m.step === 'runtime' && /Ollama/.test(m.text)), JSON.stringify(P[0]))
  check('the download climbs to the end, with sizes', dl.length >= 3 && dl.every((p, k) => !k || p >= dl[k - 1]) && dl.at(-1) === 100 && P.some(m => m.step === 'download' && /of 6\.6 GB/.test(m.text)), JSON.stringify(dl))
  check('ready, with its name and speed', r.t === 'local.ready' && r.id === 'ol-qwen3.5-9b' && r.name === 'Qwen 3.5 9B' && r.tps > 0, JSON.stringify(r) + e.errs().slice(-300))
  check('the new model leads the AI team', JSON.parse(fs.readFileSync(path.join(e.data, 'models.json'), 'utf8')).lead === 'ol-qwen3.5-9b')
  await e.stop()
  // 3. a big PC: the favourite, Qwen 4 35B
  e = await start('big', { vramGB: 32, ramGB: 64, gpu: 'Big GPU', cores: 24 })
  e.tell({ t: 'local.scan' }); s = await e.wait(m => m.t === 'local.scan')
  check('a PC that can run it gets Qwen 4 35B', s.suggest?.name === 'Qwen 4 35B' && s.suggest.top === true && s.suggest.slow === false, JSON.stringify(s.suggest))
  check('the scan says where Qwen 4 35B is in the catalogues', s.top?.some(t => t.key === 'qwen4:35b-a3b' && t.sizeGB === 22), JSON.stringify(s.top))
  await e.stop()
} catch (x) { check('the test ran to the end', false, x.stack) }
console.log(`\n${good} passed, ${bad} failed`); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(bad ? 1 : 0)
