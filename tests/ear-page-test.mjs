// The setup, heard: the real engine (temp data) and the real page in headless Edge, muted and signed out, as in oneoff-page-test.mjs. Spoken replies come in as
// the listener would send them (heard, partial then final), so no sound is made or needed. Half a sentence chooses nothing; close answers are asked about,
// with both to tap; "the second one" settles it and what was understood is shown; "no, the other one" goes back. node tests/ear-page-test.mjs (needs Microsoft Edge)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ear-page-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data'); fs.mkdirSync(work); fs.mkdirSync(data)
/* a new person: no prefs */ /* a person already set up: the first-run setup (setup.js) would cover the home screen */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_VOICE_URL: 'http://127.0.0.1:9/none/' /* better recognition is asked for; it must not really download here */, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude-ctl.mjs'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
const sent = [], hostSaid = []; let errs = '', ed = null, page = null; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } })); const ed_ = spawn(EDGE, ['--headless=new', '--mute-audio' /* tests never make a sound on the person\'s speakers */, '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin' /* never signs in with your Microsoft account, as the AI browsers (webs.mjs) */, '--window-size=1920,1080', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' }); ed = ed_
try {
  let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  let n = 0; const wait = new Map(), events = []; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id) } else events.push(m), onEvent(m) }
  const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = []; function onEvent(m) { if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') { const o = JSON.parse(s.slice(1)); sent.push(o); E.stdin.write(s.slice(1) + '\n') } else hostSaid.push(JSON.parse(s.slice(1))) } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  const saw = []; readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } saw.push(m.t); toPage(m) })
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` })
  await nap(1500); E.stdin.write('{"t":"hello"}\n'); let up = false; for (let i = 0; i < 150 && !up; i++) { await nap(200); up = await js('!!document.querySelector("#setup")').catch(() => false) }
  check('the setup opens', up, logs.join('\n') + errs.slice(-400))
  const until = async (f, ms = 30000) => { for (let i = 0; i < ms / 200; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(200) } return null }
  await js(`document.querySelector('#setup .su-go')?.click()`)
  const mic = await until(`[...document.querySelectorAll('#setup .su-pick')].find(b => /Use my mic/.test(b.textContent)) ? 1 : 0`, 40000); check('the mic question comes', !!mic)
  await js(`[...document.querySelectorAll('#setup .su-pick')].find(b => /Use my mic/.test(b.textContent)).click()`); await nap(500)
  check('choosing the mic: listening for answers, what to expect, and better recognition fetched', ['ear.setup', 'ear.expect', 'ear.install'].every(t => sent.some(o => o.t === t)), sent.map(o => o.t).join())
  const v = await until(`[...document.querySelectorAll('#setup .su-pick')].some(b => /Windows/.test(b.textContent)) ? 1 : 0`, 40000); check('the voice question comes', !!v)
  const ex = sent.filter(o => o.t === 'ear.expect').at(-1); check('it expects the voice answers', ex?.phrases?.includes('Install my voice'), JSON.stringify(ex))
  await nap(300); const n0 = sent.length
  await toPage({ t: 'heard', text: 'install or', end: false, setup: true }); await nap(1500)
  check('half a sentence that is not clear yet ("install or") is shown, and nothing chosen', !(await js(`!!document.querySelector('#setup .su-pick.picked')`)) && /install/.test(await js(`document.querySelector('#setup .su-ear q')?.textContent`)), await js(`document.querySelector('#setup .su-ear q')?.textContent`))
  await toPage({ t: 'heard', text: 'install or windows', end: true, setup: true }); await nap(300)
  const q = await js(`(() => { const m = document.querySelector('#setup .su-maybe'); return m && !m.hidden ? m.textContent : '' })()`); check('close answers: she asks which', /Did you mean Install my voice or Windows. voice\?/.test(q), q)
  check('both are lit as tap targets', (await js(`document.querySelectorAll('#setup .su-pick.su-maybe-on').length`)) === 2)
  await toPage({ t: 'heard', text: 'the second one', end: true, setup: true }); await nap(400)
  const told = await js(`document.querySelector('#setup .su-ear q')?.innerHTML`); check('"the second one" picks Windows\' voice, and says so', /→ <strong>Windows' voice<\/strong>/.test(told ?? '') && /<b>second<\/b>/.test(told ?? ''), told)
  check('and it is done', sent.slice(n0).some(o => o.t === 'voice.use' && o.engine === 'windows'), JSON.stringify(sent.slice(n0).map(o => o.t)))
  await nap(1200); await toPage({ t: 'heard', text: 'no, the other one', end: true, setup: true })
  const back = await until(`[...document.querySelectorAll('#setup .su-pick')].some(b => /Windows/.test(b.textContent)) && !document.querySelector('#setup .su-pick.picked') ? 1 : 0`, 15000); check('"no, the other one" brings the question back', !!back)
  const pickedNow = () => js(`document.querySelector('#setup .su-pick.picked')?.textContent ?? ''`), n1 = sent.length
  await toPage({ t: 'heard', text: 'windows', end: false, setup: true }); await nap(700)
  check('a clear answer is taken while you are still talking ("windows", not finished)', /Windows/.test(await pickedNow()) && !sent.slice(n1).some(o => o.t === 'voice.use'), await pickedNow() + ' ' + JSON.stringify(sent.slice(n1).map(o => o.t)))
  await toPage({ t: 'heard', text: 'windows, actually the light one', end: false, setup: true }); await nap(700)
  check('"actually" a moment later changes it, and says so', /lighter/.test(await pickedNow()) && /changed to/.test(await js(`document.querySelector('#setup .su-ear q')?.textContent`)), await pickedNow() + ' / ' + await js(`document.querySelector('#setup .su-ear q')?.textContent`))
  await toPage({ t: 'heard', text: 'windows, actually the light one', end: true, setup: true }); await nap(500)
  check('once you finish, the changed answer is the one done', sent.slice(n1).some(o => o.t === 'voice.install' && o.tier === 'light') && !sent.slice(n1).some(o => o.t === 'voice.use' && o.engine === 'windows'), JSON.stringify(sent.slice(n1).map(o => o.t + (o.tier ?? o.engine ?? ''))))
  await toPage({ t: 'heard', text: 'skip the setup', end: true, setup: true }); const gone = await until(`!document.querySelector('#setup') ? 1 : 0`, 15000); check('"skip the setup" leaves it', !!gone)
  await js(`__ws.showSettings?.('Voice')`); const row = await until(`(() => { const b = [...document.querySelectorAll('#settings .set b')].find(b => b.textContent === 'Better recognition'); return b ? b.closest('.set').innerText : '' })()`, 10000)
  check('Settings, Voice shows Better recognition with its size and a way to get it', /103 MB/.test(row ?? '') && /Get it|Downloading/.test(row ?? ''), row)
  check('no page errors', !logs.length, logs.join('\n'))
} finally { try { ed?.close?.() } catch {} ed_.kill(); E.kill(); web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
