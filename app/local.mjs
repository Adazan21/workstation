// "Set up a local model for me" (the setup's Connecting chapter, setup.js). local.scan reads this PC (graphics memory, memory, cores), the models it already
// has in LM Studio or Ollama, and what the catalogues offer today, then suggests one: the best it already has that fits, Qwen first; otherwise a Qwen sized
// to this PC (Qwen 4 35B, the person's favourite, when it fits). local.install gets it running: Ollama installed for this account if no runtime is here,
// the model downloaded, added to the AI team as the lead, and a short speed check. Nothing is hard-coded: every id and size is looked up when you ask.
// WORKSTATION_LOCAL_DRYRUN (tests only): the runtime install and the download are pretend, on a stand-in Ollama; the scan of this PC is still real.
import { spawn, execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import { slug, nice } from './models.mjs'

const GB = 1e9, DRY = !!process.env.WORKSTATION_LOCAL_DRYRUN, TICK = +process.env.WORKSTATION_LOCAL_DRYRUN > 1 ? +process.env.WORKSTATION_LOCAL_DRYRUN : 120 /* a pretend run's pace: a number above 1 is its step in ms */, OLLAMA = process.env.WORKSTATION_OLLAMA || 'http://127.0.0.1:11434'
const UA = { 'user-agent': 'Workstation (local model setup)' }
const nap = ms => new Promise(r => setTimeout(r, ms))
const gb = b => Math.round(b / GB * 10) / 10
const run = (exe, args, o = {}) => new Promise(ok => execFile(exe, args, { windowsHide: true, timeout: 20000, maxBuffer: 8 << 20, ...o }, (e, out, err) => ok({ ok: !e, code: e?.code ?? 0, out: String(out ?? ''), err: String(err ?? '') })))
const LMS = () => path.join(os.homedir(), '.lmstudio', 'bin', 'lms.exe')
const OLLAMA_DIR = () => path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'Ollama')
// ---- what a model is: its size in billions, whether it is a Qwen (and which), and whether it is a strong, general model worth leading the team
export const paramsOf = s => { const m = /(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)b(?![a-z0-9])/i.exec(String(s)); return m ? +m[1] : 0 }
const qwenOf = s => { const m = /qwen(\d+(?:\.\d+)?)/i.exec(String(s)); return m ? +m[1] : /qwen/i.test(s) ? 1 : 0 }
const STRONG = /gpt-?oss|llama-?[34]|gemma-?[234n]|mistral|ministral|devstral|magistral|phi-?4|deepseek|glm|granite|kimi|olmo|command-?r|nemotron|hermes|seed-?oss/i
const SKIP = /embed|rerank|whisper|mmproj|guard|tts|ocr|clip|-vl\b|vision/i
const tier = s => qwenOf(s) ? 2 : STRONG.test(s) ? 1 : 0
/// does a model file of this size run here? 'fast': in graphics memory (about 85% of it); 'slow': part of it spills into memory; null: too big
export function fit(size, P) { const v = P.vram * .85, r = P.ram * .5; return size <= v ? 'fast' : size <= v + r ? 'slow' : null }

export function localSetup({ data, say, team, look, lead, snap }) {
  let last = null, job = null, fake = null, regGpu = null
  // ---- this PC: the collector's readings (bytes), with Windows' own record of the graphics card when they are not in yet
  async function gpuFromWindows() {
    if (regGpu) return regGpu; const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Get-ItemProperty 'HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' -ErrorAction SilentlyContinue | ForEach-Object { $m = $_.'HardwareInformation.qwMemorySize'; if (-not $m) { $m = $_.'HardwareInformation.MemorySize'; if ($m -is [byte[]]) { $m = [BitConverter]::ToUInt32($m, 0) } }; [string]$m + '|' + $_.DriverDesc }"])
    const best = r.out.split(/\r?\n/).map(l => l.split('|')).map(([b, n]) => ({ vram: +b || 0, name: (n ?? '').trim() })).sort((a, b) => b.vram - a.vram)[0]; return regGpu = best ?? { vram: 0, name: '' }
  }
  async function specs() {
    const over = DRY && process.env.WORKSTATION_LOCAL_SPECS; if (over) { const o = JSON.parse(over); return { vram: o.vramGB * GB, ram: o.ramGB * GB, gpu: o.gpu ?? '', cores: o.cores ?? 0 } }
    const n = snap() ?? {}, w = n.gpu?.vramTotal > 0 ? null : await gpuFromWindows()
    return { vram: n.gpu?.vramTotal > 0 ? n.gpu.vramTotal : w?.vram ?? 0, ram: n.mem?.total || os.totalmem(), gpu: n.gpu?.name || w?.name || '', cores: n.cpu?.cores?.length || os.cpus().length }
  }
  // ---- the runtimes: LM Studio (its own program, with lms) and Ollama (installed for this account, or answering on its port)
  const json = async (url, ms = 1500, o) => { const r = await fetch(url, { signal: AbortSignal.timeout(ms), ...o }); if (!r.ok) throw Error(r.status + ''); return r.json() }
  const ollamaExe = () => { const p = path.join(OLLAMA_DIR(), 'ollama.exe'); if (fs.existsSync(p)) return p; for (const d of (process.env.PATH || '').split(path.delimiter)) { const q = d && path.isAbsolute(d) && path.join(d, 'ollama.exe'); if (q && fs.existsSync(q)) return q } return null }
  const ollamaUp = () => json(OLLAMA + '/api/tags').then(j => j, () => null)
  async function runtime() { if (DRY) return { lmstudio: false, ollama: !!fake?.on || !!(await ollamaUp()) }; /* a pretend run only ever uses the stand-in */ return { lmstudio: fs.existsSync(LMS()), ollama: !!ollamaExe() || !!(await ollamaUp()) } }
  // ---- what this PC already has
  function lmOnDisk() {
    let root = path.join(os.homedir(), '.lmstudio', 'models'); try { root = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.lmstudio', 'settings.json'), 'utf8')).downloadsFolder || root } catch {}
    const out = []; try { for (const pub of fs.readdirSync(root)) try { for (const repo of fs.readdirSync(path.join(root, pub))) try {
      const dir = path.join(root, pub, repo), files = fs.readdirSync(dir).filter(f => /\.gguf$/i.test(f) && !/mmproj/i.test(f)), sets = new Map()
      for (const f of files) { const k = f.replace(/-\d{5}-of-\d{5}(?=\.gguf$)/i, ''); sets.set(k, (sets.get(k) ?? 0) + fs.statSync(path.join(dir, f)).size) } /* a model split in parts counts as one */
      if (!sets.size) continue; const sizes = [...sets.values()].sort((a, b) => a - b); out.push({ id: 'lm-' + slug(repo), name: nice(repo), size: sizes[0], sizes, source: 'lmstudio', key: repo, params: paramsOf(repo) })
    } catch {} } catch {} } catch {} return out
  }
  async function ollamaHas() {
    const j = await ollamaUp(); if (j) return (j.models ?? []).map(m => ({ id: 'ol-' + slug(m.name), name: nice(m.name), size: m.size, source: 'ollama', key: m.name, params: parseFloat(m.details?.parameter_size) || paramsOf(m.name) }))
    const root = path.join(process.env.OLLAMA_MODELS || path.join(os.homedir(), '.ollama', 'models'), 'manifests'), out = [] /* Ollama off: its manifests on disk */
    const walk = (d, parts) => { let list = []; try { list = fs.readdirSync(d, { withFileTypes: true }) } catch { return } for (const f of list) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p, [...parts, f.name]); else try { const m = JSON.parse(fs.readFileSync(p, 'utf8')), size = (m.layers ?? []).filter(l => /model|projector/.test(l.mediaType)).reduce((a, l) => a + l.size, 0), repo = parts.slice(1).filter(x => x !== 'library').join('/'), name = repo + ':' + f.name; if (size) out.push({ id: 'ol-' + slug(name), name: nice(name), size, source: 'ollama', key: name, params: paramsOf(name) }) } catch {} } }
    walk(root, []); return out
  }
  // ---- what the catalogues offer today: the main Qwen line in LM Studio's catalogue and Ollama's library, sizes read from each. Kept for half a day.
  const page = (url, ms = 9000) => fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) }).then(r => r.ok ? r.text() : '', () => '')
  const text = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')
  const newest = (names, n = 4) => [...new Set(names)].filter(x => /^qwen\d+(\.\d+)?$/.test(x)).sort((a, b) => qwenOf(b) - qwenOf(a)).slice(0, n)
  async function lmCatalogue() {
    const fams = newest([...(await page('https://lmstudio.ai/models')).matchAll(/href="\/models\/(qwen[0-9.]*)"/gi)].map(m => m[1].toLowerCase())), out = []
    await Promise.all(fams.map(async f => { for (const m of text(await page('https://lmstudio.ai/models/' + f)).matchAll(/\b(qwen\/qwen[\w.\-]+)\s+([\d.]+)\s*GB\b/gi)) { const key = m[1].toLowerCase(); if (!out.some(x => x.key === key) && /^qwen\/qwen\d+(\.\d+)?-\d/.test(key)) out.push({ source: 'lmstudio', key, family: f, size: +m[2] * GB, params: paramsOf(key) }) } }))
    return out
  }
  async function olCatalogue() {
    const fams = newest([...(await page('https://ollama.com/search?q=qwen')).matchAll(/href="\/library\/(qwen[0-9.]*)"/gi)].map(m => m[1].toLowerCase())), out = []
    await Promise.all(fams.map(async f => { const tags = [...new Set([...(await page(`https://ollama.com/library/${f}/tags`)).matchAll(new RegExp(`href="/library/${f.replace('.', '\\.')}:([^"]+)"`, 'g'))].map(m => m[1]))].filter(t => /^\d+(\.\d+)?b(-a\d+(\.\d+)?b)?$/.test(t)) /* the plain sizes: each one's usual quantisation */
      await Promise.all(tags.map(async t => { try { const m = await json(`https://registry.ollama.ai/v2/library/${f}/manifests/${t}`, 9000, { headers: { ...UA, accept: 'application/vnd.docker.distribution.manifest.v2+json' } }), size = (m.layers ?? []).filter(l => /model|projector/.test(l.mediaType)).reduce((a, l) => a + l.size, 0); if (size) out.push({ source: 'ollama', key: f + ':' + t, family: f, size, params: paramsOf(t) }) } catch {} })) }))
    return out
  }
  async function catalogue() {
    const fix = process.env.WORKSTATION_LOCAL_CATALOGUE; if (fix) return JSON.parse(fs.readFileSync(fix, 'utf8')) /* tests: a fixed catalogue */
    const f = path.join(data, 'local-catalogue.json'); try { const c = JSON.parse(fs.readFileSync(f, 'utf8')); if (Date.now() - c.at < 12 * 3600e3 && (c.lmstudio.length || c.ollama.length)) return c } catch {}
    const [lmstudio, ollama] = await Promise.all([lmCatalogue().catch(() => []), olCatalogue().catch(() => [])]), c = { at: Date.now(), lmstudio, ollama }
    if (lmstudio.length || ollama.length) try { fs.writeFileSync(f, JSON.stringify(c)) } catch {} return c
  }
  const nameOf = x => `Qwen ${qwenOf(x.family ?? x.key)} ${x.params}B`.replace(/ 0B$/, '')
  const isTop = x => qwenOf(x.family ?? x.key) === 4 && Math.round(x.params) === 35 /* Qwen 4 35B: the person's own favourite */
  /// the Qwen download for this PC: their favourite when it fits at all; otherwise the newest, largest one that runs well; failing that, one that runs
  function download(cat, P, rt) {
    const from = rt.lmstudio && cat.lmstudio?.length ? cat.lmstudio : cat.ollama?.length ? cat.ollama : cat.lmstudio ?? [] /* LM Studio when it is here (its files are smaller); else Ollama */
    const all = from.map(x => ({ ...x, fit: fit(x.size, P) })).filter(x => x.fit && x.params >= 1), order = (a, b) => qwenOf(b.family) - qwenOf(a.family) || b.params - a.params
    const top = all.find(isTop), best = top ?? all.filter(x => x.fit === 'fast').sort(order)[0] ?? all.sort(order)[0]
    return best ? { kind: 'get', id: 'get-' + best.source + '-' + slug(best.key), key: best.key, source: best.source, name: nameOf(best), sizeGB: gb(best.size), slow: best.fit === 'slow', top: !!top, install: best.source === 'ollama' && !rt.ollama } : null
  }
  async function scan() {
    const P = await specs(), [rt, lm, ol, cat] = await Promise.all([runtime(), Promise.resolve(lmOnDisk()), ollamaHas().catch(() => []), catalogue().catch(() => ({ lmstudio: [], ollama: [] }))])
    const have = [...lm, ...ol].filter(m => !SKIP.test(m.key)).map(m => { const pickSize = m.sizes?.slice().reverse().find(s => fit(s, P) === 'fast') ?? m.size, f = fit(pickSize, P); return { id: m.id, name: m.name, sizeGB: gb(pickSize), source: m.source, key: m.key, params: m.params, fits: !!f, slow: f === 'slow' } })
    const good = have.filter(m => m.fits && (!m.params || m.params >= 3)).sort((a, b) => tier(b.key) - tier(a.key) || b.params * (b.slow ? .5 : 1) - a.params * (a.slow ? .5 : 1) || qwenOf(b.key) - qwenOf(a.key))
    const mine = good[0] && tier(good[0].key) > 0 ? { kind: 'have', ...good[0] } : null, get = download(cat, P, rt)
    const top = [...(cat.lmstudio ?? []), ...(cat.ollama ?? [])].filter(isTop).map(x => ({ source: x.source, key: x.key, sizeGB: gb(x.size), fits: fit(x.size, P) }))
    const suggest = mine ?? get, alt = mine && get && !(qwenOf(mine.key) === qwenOf(get.key) && Math.round(mine.params) === Math.round(get.params)) ? get : null
    last = { t: 'local.scan', specs: { vramGB: gb(P.vram), ramGB: gb(P.ram), gpu: P.gpu, cores: P.cores }, have, suggest, alt, runtime: rt, top, catalogue: (cat.lmstudio?.length ?? 0) + (cat.ollama?.length ?? 0) > 0 }
    return last
  }
  // ---- getting it running
  const tell = (step, pct, text) => say({ t: 'local.progress', step, pct: Math.max(0, Math.min(100, Math.round(pct))), text })
  async function fetchTo(url, file, step, label) {
    const r = await fetch(url, { headers: UA, redirect: 'follow' }); if (!r.ok || !r.body) throw Error(`The download from ${new URL(url).host} did not start (${r.status}).`)
    const total = +r.headers.get('content-length') || 0, out = fs.createWriteStream(file); let got = 0, said = 0
    for await (const c of r.body) { got += c.length; if (!out.write(c)) await new Promise(k => out.once('drain', k)); if (total && Date.now() - said > 400) { said = Date.now(); tell(step, got / total * 100, label) } }
    await new Promise((k, no) => out.end(e => e ? no(e) : k()))
  }
  async function installOllama() {
    tell('runtime', 0, 'Getting Ollama, to run models on this PC')
    if (DRY) { for (let p = 0; p <= 100; p += 25) { await nap(TICK); tell('runtime', p, 'Getting Ollama, to run models on this PC') } await startFake(); return }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-ollama-')), exe = path.join(dir, 'OllamaSetup.exe')
    try { await fetchTo('https://ollama.com/download/OllamaSetup.exe', exe, 'runtime', 'Getting Ollama, to run models on this PC')
      const sig = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$s = Get-AuthenticodeSignature -LiteralPath $env:WS_FILE; $s.Status.ToString() + "|" + $s.SignerCertificate.Subject'], { env: { ...process.env, WS_FILE: exe } })
      if (!/^Valid\|.*Ollama/i.test(sig.out.trim())) throw Error('The Ollama installer was not signed by Ollama, so it was not run.')
      tell('runtime', 100, 'Installing Ollama for your account')
      const r = await run(exe, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-'], { timeout: 10 * 60e3 }) /* Inno Setup, per user (it asks for no admin rights): no windows, no restart */
      if (!r.ok) throw Error('Ollama did not install (' + (r.code || 'stopped') + ').')
    } finally { setTimeout(() => fs.rm(dir, { recursive: true, force: true }, () => {}), 30e3) }
    await wakeOllama()
  }
  async function wakeOllama() {
    for (let i = 0; i < 20; i++) { if (await ollamaUp()) return; if (i === 4) { const app = path.join(OLLAMA_DIR(), 'ollama app.exe'), exe = ollamaExe(); try { spawn(fs.existsSync(app) ? app : exe, fs.existsSync(app) ? [] : ['serve'], { detached: true, stdio: 'ignore', windowsHide: true }).unref() } catch {} } await nap(1000) }
    if (!(await ollamaUp())) throw Error('Ollama is installed but did not start. Open it from the Start menu, then try again.')
  }
  async function pullOllama(key, name) {
    const r = await fetch(OLLAMA + '/api/pull', { method: 'POST', body: JSON.stringify({ model: key, stream: true }), headers: { 'content-type': 'application/json' } }); if (!r.ok || !r.body) throw Error('Ollama would not download ' + name + '.')
    const parts = new Map(); let buf = '', said = 0, ok = false
    for await (const c of r.body) { buf += Buffer.from(c).toString('utf8'); let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(l) } catch { continue } if (m.error) throw Error('Ollama: ' + m.error); if (m.status === 'success') ok = true
      if (m.digest && m.total) parts.set(m.digest, [m.completed ?? 0, m.total]); const done = [...parts.values()].reduce((a, [c]) => a + c, 0), all = [...parts.values()].reduce((a, [, t]) => a + t, 0)
      if (all && Date.now() - said > 300) { said = Date.now(); tell('download', done / all * 100, `Downloading ${name} · ${gb(done)} of ${gb(all)} GB`) } } }
    if (!ok) throw Error('The download of ' + name + ' stopped before the end.')
  }
  function getLms(key, name, size) {
    return new Promise((ok, no) => { const p = spawn(LMS(), ['get', key, '-y'], { windowsHide: true }); let tail = '', said = 0
      const hear = d => { const s = String(d); tail = (tail + s).slice(-600); const m = [...s.matchAll(/(\d{1,3}(?:\.\d+)?)\s?%/g)].at(-1); if (m && Date.now() - said > 300) { said = Date.now(); const k = +m[1]; tell('download', k, `Downloading ${name} · ${size ? gb(size * GB * k / 100) + ' of ' + size + ' GB' : Math.round(k) + '%'}`) } }
      p.stdout.on('data', hear); p.stderr.on('data', hear); p.on('error', e => no(Error('LM Studio could not download it: ' + e.message)))
      p.on('exit', c => c === 0 ? ok() : no(Error('LM Studio could not download ' + name + '. ' + tail.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').trim().split(/\r?\n/).pop().slice(0, 160)))) })
  }
  async function fakeDownload(key, name, size) { /* the stand-in's own pull, so the real progress code runs */ fake.pulls.set(key, size); return pullOllama(key, name) }
  /// the team sees it, it leads, and a short answer shows how fast it is
  async function join(id, name, source) {
    let m = null; for (let i = 0; i < 12 && !m?.ready; i++) { await look(); m = team.get(id); if (!m?.ready && source === 'lmstudio' && (i === 0 || i === 6)) await team.start(); if (!m?.ready) await nap(1500) }
    if (!m?.ready) throw Error(`${name} is downloaded, but ${source === 'ollama' ? 'Ollama' : 'LM Studio'} is not showing it yet. Try again in a moment.`)
    team.setLead(id); lead(id); if (team.view().lead !== id) throw Error(name + ' could not be made the lead.'); return m
  }
  async function bench(m) {
    await team.warm(m); const t0 = Date.now(); let first = 0, n = 0, usage = null
    const r = await fetch(m.url + '/chat/completions', { method: 'POST', signal: AbortSignal.timeout(180e3), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: m.model, stream: true, stream_options: { include_usage: true }, max_tokens: 64, temperature: 0.3, messages: [{ role: 'user', content: 'In one short sentence, say hello to someone setting up their new PC.' }] }) })
    if (!r.ok || !r.body) throw Error(m.name + ' did not answer (' + r.status + ').'); let buf = ''
    for await (const c of r.body) { buf += Buffer.from(c).toString('utf8'); let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l.startsWith('data:') || l === 'data: [DONE]') continue; let j; try { j = JSON.parse(l.slice(5)) } catch { continue } if (j.usage) usage = j.usage; const d = j.choices?.[0]?.delta; if (d?.content || d?.reasoning_content || d?.reasoning) { n++; if (!first) first = Date.now() } } }
    const secs = (Date.now() - (first || t0)) / 1000, toks = Math.max(n, usage?.completion_tokens ?? 0); return toks > 1 && secs > 0 ? Math.round((toks - 1) / secs * 10) / 10 : 0
  }
  async function install(pick) {
    const all = last ? [last.suggest, last.alt, ...last.have.filter(h => h.fits).map(h => ({ kind: 'have', ...h }))].filter(Boolean) : [], p = all.find(x => x.id === pick?.id)
    if (!p) throw Object.assign(Error('That model is not in the last look at this PC. Look again, then pick it.'), { step: 'start' })
    let step = 'runtime'
    try {
      const rt = await runtime(), ol = p.source === 'ollama'
      if (DRY && !ol) throw Error('A pretend run only sets up Ollama models.')
      if (ol && !rt.ollama) await installOllama(); else if (ol) { if (DRY) await startFake(); else await wakeOllama() }
      let id = p.id; step = 'download'
      if (p.kind === 'get') { tell('download', 0, `Downloading ${p.name} · ${p.sizeGB} GB`); if (DRY) await fakeDownload(p.key, p.name, p.sizeGB * GB); else if (ol) await pullOllama(p.key, p.name); else await getLms(p.key, p.name, p.sizeGB); id = (ol ? 'ol-' : 'lm-') + slug(p.key); tell('download', 100, p.name + ' is downloaded') }
      step = 'team'; tell('team', 50, 'Adding ' + p.name + ' to your AI team'); const m = await join(id, p.name, p.source)
      step = 'bench'; tell('bench', 50, 'Checking how fast ' + p.name + ' runs here'); const tps = await bench(m).catch(e => { console.error('local bench', e.message); return 0 }) /* slow to answer is not a failure: it is set up */
      say({ t: 'local.ready', id, name: p.name, tps, slow: !!p.slow })
    } catch (e) { e.step ??= step; throw e }
  }
  // ---- the stand-in Ollama for a pretend run: the models it "has", a pull that takes a moment, and answers at a steady pace
  async function startFake() {
    if (fake?.on) return; const u = new URL(OLLAMA); fake ??= { on: false, pulls: new Map(), have: JSON.parse(process.env.WORKSTATION_LOCAL_FAKE_HAVE || '[]') }
    const send = (s, o) => { s.writeHead(200, { 'content-type': 'application/json' }); s.end(JSON.stringify(o)) }, body = q => new Promise(k => { let b = ''; q.on('data', d => b += d); q.on('end', () => { try { k(JSON.parse(b || '{}')) } catch { k({}) } }) })
    fake.srv = http.createServer(async (q, s) => {
      if (q.url === '/api/tags') return send(s, { models: fake.have.map(m => ({ name: m.name, size: m.size, details: { parameter_size: paramsOf(m.name) + 'B' } })) })
      if (q.url === '/v1/models') return send(s, { data: fake.have.map(m => ({ id: m.name, object: 'model' })) })
      if (q.url === '/api/pull') { const b = await body(q), size = fake.pulls.get(b.model) ?? 4 * GB; s.writeHead(200, { 'content-type': 'application/x-ndjson' }); if (/fail/.test(b.model)) return s.end(JSON.stringify({ error: 'pretend failure' }) + '\n')
        for (let k = 0; k <= 10; k++) { s.write(JSON.stringify({ status: 'pulling model', digest: 'sha256:x', total: size, completed: size * k / 10 }) + '\n'); await nap(TICK) } fake.have.push({ name: b.model, size }); return s.end(JSON.stringify({ status: 'success' }) + '\n') }
      if (q.url === '/v1/chat/completions') { await body(q); s.writeHead(200, { 'content-type': 'text/event-stream' }); for (let k = 0; k < 12; k++) { s.write('data: ' + JSON.stringify({ choices: [{ delta: { content: 'word ' } }] }) + '\n\n'); await nap(25) } s.write('data: ' + JSON.stringify({ choices: [], usage: { completion_tokens: 12 } }) + '\n\ndata: [DONE]\n\n'); return s.end() }
      s.writeHead(404); s.end()
    })
    await new Promise((k, no) => { fake.srv.once('error', no); fake.srv.listen(+u.port || 11434, u.hostname, k) }); fake.on = true
  }
  if (DRY && process.env.WORKSTATION_LOCAL_FAKE_HAVE) startFake().catch(e => console.error('local stand-in', e.message)) /* a pretend PC that already has Ollama and some models */
  return {
    scan, install,
    act: {
      'local.scan': async () => { try { say(await scan()) } catch (e) { say({ t: 'local.scan', error: 'I could not look at this PC just now: ' + e.message }) } },
      'local.install': ({ pick }) => { if (job) return; job = install(pick).catch(e => say({ t: 'local.error', step: e.step ?? 'start', text: String(e.message || e), retry: true })).finally(() => { job = null }) },
    },
    close() { fake?.srv?.close() },
  }
}
