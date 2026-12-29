// Tiffany's own voice (app/tts.mjs, Kokoro on this PC), end to end: the real engine on temp data installs the light tier from a local copy of the
// model that breaks off part way (so the download has to resume), benchmarks it, streams sentences of real audio in order, answers a repeat from
// the cache, switches voice and speed, stops, and goes back to Windows' voice. Then the real page in headless Edge: her replies go through her
// own voice (not the window's), the microphone is told to hear silence while she talks, and Settings, Voice shows Her voice with working previews.
//   node tests/tts-test.mjs   (the first run downloads the light model, 169 MB, from Hugging Face into %TEMP%\ws-voice-mirror; later runs reuse it)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath, pathToFileURL } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const T = await import(pathToFileURL(path.join(APP, 'tts.mjs')).href)
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }, info = t => console.log('info  ' + t)
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-')), data = path.join(tmp, 'data'); fs.mkdirSync(data)
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true }))

// ---- the small parts on their own
{ const s = T.sentences('**Hello** there! I found `12` apps on your PC. Would you like to connect them? See https://example.com.')
  check('sentences: Markdown and links are not read out, PC is spelt as said', s.length === 4 && !/[*`]|https/.test(s.join(' ')) && s[1].includes('P C') && s[3].includes('the link'), JSON.stringify(s))
  const long = T.sentences('This first sentence is rather long, because it goes on and on about the many things on your desktop, and then it keeps going for a while longer still. Short.')
  check('sentences: a long first sentence is cut short at a comma so she starts quickly', long[0].length <= 110 && long.join(' ').replace(/\s+/g, ' ').includes('a while longer still. Short.'), JSON.stringify(long))
  check('the spec guess: 12 threads and 16 GB is full, 4 threads is light, 2 is Windows', T.guess(12, 16 * 2 ** 30).tier === 'full' && T.guess(4, 8 * 2 ** 30).tier === 'light' && T.guess(6, 4 * 2 ** 30).tier === 'light' && T.guess(2, 4 * 2 ** 30).tier === 'windows')
  check('the verdict: full at RTF 0.5 or less, else light at 0.6 or less, else Windows, said plainly', T.verdict({ full: { rtf: .3 } }).use === 'full' && T.verdict({ full: { rtf: .9 } }).use === null && T.verdict({ full: { rtf: .9 }, light: { rtf: .55 } }).use === 'light' && T.verdict({ light: { rtf: .8 } }).use === 'windows' && /stutter/.test(T.verdict({ light: { rtf: .8 } }).why))
  const w = T.wav(new Float32Array([0, .5, -.5, 1]), 24000); check('a WAV is a real 16-bit mono RIFF file', w.toString('ascii', 0, 4) === 'RIFF' && w.toString('ascii', 8, 12) === 'WAVE' && w.readUInt32LE(24) === 24000 && w.readUInt16LE(34) === 16 && w.readInt16LE(46) === 16384)
  check('her voices: Tiffany first, six in all, with a British and a male voice', T.VOICES[0].id === 'af_heart' && T.VOICES[0].label === 'Tiffany' && T.VOICES.length === 6 && T.VOICES.some(v => v.id.startsWith('b')) && T.VOICES.some(v => v.id[1] === 'm'))
  check('every voice file ships with the runtime', T.VOICES.every(v => fs.existsSync(path.join(APP, 'tts', 'node_modules', 'kokoro-js', 'voices', v.id + '.bin')))) }

// ---- a local copy of the model, served with Range support; the first request for the big file breaks off part way
const MIRROR = process.env.TTS_MIRROR || path.join(os.tmpdir(), 'ws-voice-mirror')
for (const [f, size, algo, want] of T.TIERS.light.files) { const to = path.join(MIRROR, ...f.split('/')); if (!fs.existsSync(to) || fs.statSync(to).size !== size) { info('fetching ' + f + ' from Hugging Face for the mirror'); await T.fetchFile(`https://huggingface.co/${T.REPO}/resolve/${T.REV}/${f}`, to, size, algo, want) } }
const ranges = []; let broke = false
const mirror = http.createServer((q, s) => { const f = path.join(MIRROR, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(MIRROR) || !fs.existsSync(f)) { s.writeHead(404); return s.end() }
  const size = fs.statSync(f).size, r = /bytes=(\d+)-/.exec(q.headers.range ?? ''), from = r ? +r[1] : 0; if (r) ranges.push(from)
  s.writeHead(r ? 206 : 200, { 'Content-Length': size - from, ...(r ? { 'Content-Range': `bytes ${from}-${size - 1}/${size}` } : {}) })
  const big = size > 1e6 && !broke, src = fs.createReadStream(f, { start: from, ...(big ? { end: from + Math.floor(size * .3) } : {}) }); if (big) { broke = true; src.on('end', () => s.destroy()) } src.pipe(s, { end: !big }) }).listen(0, '127.0.0.1')
await new Promise(r => mirror.once('listening', r))

// ---- the real engine
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude-ctl.mjs'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), WORKSTATION_VOICE_URL: `http://127.0.0.1:${mirror.address().port}/`, APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
const log = [], toPage = []; let errs = '', from = 0; E.stderr.on('data', d => { errs += d })
readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t === 'snap' || m.t === 'tok') return; log.push(m); toPage.forEach(f => f(m)) })
const tell = o => E.stdin.write(JSON.stringify(o) + '\n')
const until = async (f, ms = 20000) => { const end = Date.now() + ms; for (;;) { const x = log.slice(from).find(f); if (x || Date.now() > end) return x; await nap(25) } }
const state = async () => { from = log.length; tell({ t: 'voice.state' }); return until(m => m.t === 'voice.state', 5000) }
const pcm = b64 => { const b = Buffer.from(b64, 'base64'); const n = (b.length - 44) >> 1, a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = b.readInt16LE(44 + i * 2) / 32768; return { b, a, rate: b.readUInt32LE(24) } }
const clean = a => { let e = 0, peak = 0, clip = 0, bad = 0; for (const v of a) { if (!isFinite(v)) bad++; e += v * v; const x = Math.abs(v); if (x > peak) peak = x; if (x > .99) clip++ } const rms = Math.sqrt(e / a.length); return { ok: !bad && rms > .02 && rms < .4 && clip / a.length < .001, rms: +rms.toFixed(3), peak: +peak.toFixed(2), clip } }
async function say(text, more = {}) { from = log.length; const id = 'x' + Math.random().toString(36).slice(2), t0 = Date.now(); tell({ t: 'tts.say', id, text, ...more }); const got = []; let first = 0
  for (const end = Date.now() + 60000; Date.now() < end;) { const l = log.slice(from).filter(m => m.t === 'tts.chunk' && m.id === id); if (l.length > got.length) { if (!first) first = Date.now() - t0; got.push(...l.slice(got.length)) } if (got.at(-1)?.last) break; await nap(15) }
  return { id, got, first, ms: Date.now() - t0, secs: got.reduce((s, c) => s + (c.b64 ? pcm(c.b64).a.length / pcm(c.b64).rate : 0), 0) } }
const LINE = 'Hello there! I have already found the apps on your PC. Would you like to connect them?'
try {
  tell({ t: 'hello' }); await until(m => m.t === 'engine', 15000)
  let V = await state(); check('before installing: nothing installed, Windows voice, a spec guess and the download sizes', V && !V.installed.length && V.engine === 'windows' && ['full', 'light', 'windows'].includes(V.guess) && V.sizes.light === 169 && V.sizes.full === 310 && V.bytes.light === T.SIZES.light && V.runtime === true && V.progress === null && V.ready === false, JSON.stringify(V))
  info(`spec guess: ${V?.guess} (${V?.specs?.threads} threads, ${V?.specs?.gb} GB); light ${(V?.bytes.light / 2 ** 20).toFixed(1)} MB, full ${(V?.bytes.full / 2 ** 20).toFixed(1)} MB`)
  from = log.length; tell({ t: 'tts.say', id: 'early', text: 'Hi.' }); check('speaking before installing says why, so the page can use Windows instead', (await until(m => m.t === 'tts.chunk' && m.id === 'early', 5000))?.error?.includes('not installed'))
  from = log.length; const t0 = Date.now(); tell({ t: 'voice.install', tier: 'light' })
  const bench = await until(m => m.t === 'voice.bench' && m.use !== undefined, 240000), prog = log.filter(m => m.t === 'voice.progress' && m.step === 'download')
  info(`install took ${((Date.now() - t0) / 1000).toFixed(1)} s, ${prog.length} progress messages`)
  check('the download reports progress, rising to the full size', prog.length > 3 && prog.every((p, i) => !i || p.got >= prog[i - 1].got) && prog.at(-1).size === T.SIZES.light, JSON.stringify(prog.slice(-2)))
  check('a download that broke off resumed where it stopped (a Range request)', broke && ranges.some(r => r > 0), JSON.stringify(ranges))
  check('the benchmark measured a real-time factor and the time to first audio', bench && bench.tier === 'light' && bench.rtf > 0 && bench.rtf < 5 && bench.firstAudioMs > 0, JSON.stringify(bench) + errs.slice(-400))
  info(`light: RTF ${bench?.rtf}, first audio ${bench?.firstAudioMs} ms -> ${bench?.use} (${bench?.why})`)
  check('the verdict follows the rule (light at RTF 0.6 or less, else Windows)', bench && bench.use === (bench.rtf <= .6 ? 'light' : 'windows'), JSON.stringify(bench))
  const mid = log.filter(m => m.t === 'voice.state' && typeof m.progress === 'number'); check('voice.state carries the progress (0 to 1) while it installs', mid.length >= 1 && mid.every(m => m.progress >= 0 && m.progress <= 1), mid.length)
  V = await state(); check('once installed: ready, with the bench (ok, not stuttering) and no progress', V.ready === (bench?.use === 'light') && V.progress === null && V.bench?.tier === 'light' && V.bench.ok === (bench?.use !== 'windows') && typeof V.bench.stutter === 'boolean', JSON.stringify(V).slice(0, 500)); const prefs = JSON.parse(fs.readFileSync(path.join(data, 'prefs.json'), 'utf8'))
  check('installed, chosen and saved in prefs (voiceEngine, voiceTier)', V.installed.includes('light') && prefs.voiceEngine === (bench?.use === 'light' ? 'kokoro' : 'windows') && (bench?.use !== 'light' || prefs.voiceTier === 'light'), JSON.stringify(prefs))
  check('the files sit in <data>/voice/light, checked', fs.statSync(path.join(data, 'voice', 'light', 'onnx', 'model_uint8.onnx')).size === T.SIZES.light - 3654 && fs.existsSync(path.join(data, 'voice', 'light', 'ok.json')) && !fs.existsSync(path.join(data, 'voice', 'light', 'onnx', 'model_uint8.onnx.part')))
  tell({ t: 'voice.use', engine: 'kokoro', tier: 'light' }); await nap(300)

  const a = await say(LINE); const seqs = a.got.map(c => c.seq), waves = a.got.map(c => pcm(c.b64))
  check('say() streams one chunk per sentence, in order, the last marked last', a.got.length === 3 && seqs.join() === '0,1,2' && a.got.map(c => !!c.last).join() === 'false,false,true', JSON.stringify(a.got.map(c => ({ seq: c.seq, last: c.last, error: c.error }))))
  check('every chunk is valid audio: a 24 kHz WAV of clean speech', waves.every(w => w.b.toString('ascii', 0, 4) === 'RIFF' && w.rate === 24000 && w.a.length > 2400 && clean(w.a).ok), JSON.stringify(waves.map(w => clean(w.a))))
  info(`fresh: first audio after ${a.first} ms, all ${a.got.length} sentences in ${a.ms} ms for ${a.secs.toFixed(1)} s of speech`)
  const b = await say(LINE); check('the same words again come from the cache, at once', b.got.length === 3 && b.got.every(c => c.cached) && b.got.map(c => c.b64).join() === a.got.map(c => c.b64).join() && b.ms < Math.max(400, a.ms / 3), `${b.ms} ms vs ${a.ms} ms, cached: ${b.got.map(c => c.cached)}`)
  check('the cache is on disk in <data>/tts-cache', fs.readdirSync(path.join(data, 'tts-cache')).filter(f => f.endsWith('.wav')).length >= 3)

  from = log.length; tell({ t: 'voice.use', name: 'bf_emma' }); V = await until(m => m.t === 'voice.state', 5000)
  const c = await say(LINE); check('switching voice: saved, and the next words are new audio in the new voice', V?.name === 'bf_emma' && JSON.parse(fs.readFileSync(path.join(data, 'prefs.json'), 'utf8')).voiceName === 'bf_emma' && c.got.length === 3 && !c.got.some(x => x.cached) && c.got[0].b64 !== a.got[0].b64 && c.got.every(x => clean(pcm(x.b64).a).ok), JSON.stringify(V))
  from = log.length; tell({ t: 'voice.use', name: 'af_heart', speed: 1.2 }); V = await until(m => m.t === 'voice.state', 5000)
  const d = await say(LINE); check('speed applies: 1.2× is shorter by about a sixth', V?.speed === 1.2 && d.secs < a.secs * .92 && d.secs > a.secs * .7, `${d.secs.toFixed(2)} s vs ${a.secs.toFixed(2)} s`)
  from = log.length; tell({ t: 'voice.use', speed: 3 }); V = await until(m => m.t === 'voice.state', 5000); check('speed is kept between 0.85× and 1.2×', V?.speed === 1.2)
  tell({ t: 'voice.use', speed: 1 })

  const voices = []; for (const v of T.VOICES) { const p = await say(T.PREVIEW, { voice: v.id }); const all = p.got.flatMap(x => [...pcm(x.b64).a]), q = clean(all); voices.push(`${v.label} (${v.id}): ${p.secs.toFixed(1)} s, rms ${q.rms}, peak ${q.peak}`); if (!(p.got.length && !p.got.some(x => x.error) && q.ok && p.secs > 1.5 && p.secs < 6)) voices.push('  ^ not clean') }
  check('a preview of every voice is clean speech of a sensible length', !voices.some(l => l.includes('not clean')), voices.join('\n')); voices.forEach(info)

  from = log.length; const id = 'stopme'; tell({ t: 'tts.say', id, text: 'One. ' + 'This sentence is here to be cut off before it is said. '.repeat(6) }); await until(m => m.t === 'tts.chunk' && m.id === id, 20000); tell({ t: 'tts.stop', id }); await nap(2500)
  check('stop: nothing more comes after it', log.slice(from).filter(m => m.t === 'tts.chunk' && m.id === id).length <= 2, log.slice(from).filter(m => m.t === 'tts.chunk' && m.id === id).length)

  // ---- the page: her replies in her own voice, and Settings
  const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
  if (!EDGE) info('no Edge here: the page part is skipped'); else {
    const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
    const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
    const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
    const ed = spawn(EDGE, ['--headless=new', '--mute-audio' /* tests never make a sound on the person\'s speakers */, '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin', '--autoplay-policy=no-user-gesture-required', '--window-size=1600,1000', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' })
    try {
      let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
      const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
      let n = 0; const wait = new Map(), hostSaid = [], logs = []; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id) } else onEvent(m) }
      const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
      const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
      const post = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
      function onEvent(m) { if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n'); else { const h = JSON.parse(s.slice(1)); hostSaid.push(h); if (h.t === 'ready') E.stdin.write('{"t":"hello"}\n') /* as the window does */ } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) }
      await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
      await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
      toPage.push(m => post(m))
      await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` })
      let up = false; for (let i = 0; i < 150 && !up; i++) { await nap(200); up = await js('!!(window.__ws && __ws.up)').catch(() => false) }
      check('the page starts against the real engine', up, logs.join('\n'))
      for (let i = 0; i < 60 && !(await js("!!document.querySelector('#gear')")); i++) await nap(200)
      await nap(800); hostSaid.length = 0; from = log.length
      await post({ t: 'speak', text: 'Your files are on the left.' }); await nap(4000)
      const asked = log.slice(from).filter(m => m.t === 'tts.chunk'), sp = hostSaid.filter(m => m.t === 'speaking')
      check('her reply goes through her own voice, not Windows', asked.length >= 1 && !hostSaid.some(m => m.t === 'speak'), JSON.stringify(hostSaid).slice(0, 300))
      check('while she talks the microphone hears silence, then listens again', sp.length >= 2 && sp[0].on === true && sp.at(-1).on === false, JSON.stringify(sp))
      tell({ t: 'voice.use', engine: 'windows' }); await nap(600); hostSaid.length = 0
      await post({ t: 'speak', text: 'Windows voice now.' }); await nap(600)
      check('with Windows chosen, the window speaks, at her speed', hostSaid.some(m => m.t === 'speak' && m.text === 'Windows voice now.' && m.rate === 1), JSON.stringify(hostSaid))
      await js("document.querySelector('#gear').click()"); await nap(300); await js("[...document.querySelectorAll('#settings .tabs button')].find(b => b.textContent === 'Voice').click()"); await nap(500)
      const txt = await js("document.querySelector('#settings .pane').innerText")
      check('Settings, Voice shows Her voice: both tiers, Windows, her voices and the speed', /Her voice/.test(txt) && /Tiffany’s own voice/.test(txt) && /Her lighter voice/.test(txt) && /Windows voice/.test(txt) && /British/.test(txt) && /Speed 1\.00×/.test(txt), txt.slice(0, 900))
      check('Settings asks the window for Windows’ voices while Windows is chosen', hostSaid.some(m => m.t === 'voices'))
      await post({ t: 'voices', list: ['Microsoft David Desktop', 'Microsoft Zira Desktop'] }); await nap(300)
      await js("[...document.querySelectorAll('#settings .set')].find(r => r.textContent.includes('Zira')).querySelector('button').click()"); await nap(300)
      check('Preview on a Windows voice plays that voice through the window', hostSaid.some(m => m.t === 'speak' && m.preview && m.voice === 'Microsoft Zira Desktop'), JSON.stringify(hostSaid.slice(-3)))
      await js("[...document.querySelectorAll('#settings .set')].find(r => r.textContent.includes('Zira')).querySelectorAll('button')[1].click()"); await nap(600)
      check('Use on a Windows voice saves it', JSON.parse(fs.readFileSync(path.join(data, 'prefs.json'), 'utf8')).voiceWindows === 'Microsoft Zira Desktop')
      from = log.length; await js("[...document.querySelectorAll('#settings .set')].find(r => r.querySelector('b')?.textContent === 'Deep').querySelector('button').click()"); await nap(5000)
      check('Preview on another voice plays live and never claims to be Tiffany', log.slice(from).some(m => m.t === 'tts.chunk' && m.b64 && /in this voice/.test(m.text)) && !log.slice(from).some(m => m.t === 'tts.chunk' && /Tiffany/.test(m.text ?? '')) && hostSaid.some(m => m.t === 'speaking' && m.on), JSON.stringify(log.slice(from).filter(m => m.t === 'tts.chunk').map(m => m.text)))
      await js("[...document.querySelectorAll('#settings .set')].find(r => r.textContent.includes('Her lighter voice')).querySelector('button').click()"); await nap(800)
      check('Use on her lighter voice switches back to her own voice', JSON.parse(fs.readFileSync(path.join(data, 'prefs.json'), 'utf8')).voiceEngine === 'kokoro')
      check('no page errors', !logs.length, logs.join('\n'))
    } finally { try { ed.kill() } catch {} web.close() }
  }
  from = log.length; tell({ t: 'voice.use', engine: 'windows' }); V = await until(m => m.t === 'voice.state', 5000)
  check('back to the Windows voice: saved, and her own voice stays installed for later', V?.engine === 'windows' && V.installed.includes('light') && JSON.parse(fs.readFileSync(path.join(data, 'prefs.json'), 'utf8')).voiceEngine === 'windows')
} catch (e) { check('ran to the end', false, e.stack + '\n' + errs.slice(-600)) }
E.kill(); mirror.close(); mirror.closeAllConnections?.(); console.log(`\n${good} passed, ${bad} failed`); await nap(600); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} process.exit(bad ? 1 : 0)
