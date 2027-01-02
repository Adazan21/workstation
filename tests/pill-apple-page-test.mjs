// The music pill with Apple Music and Spotify, on the real page in headless Edge (muted, signed out), against the real engine with temp data and a stand-in
// Claude, so no player starts. What the media helper would say is played to the page by hand. Checks the look of each app, the controls Apple Music does
// not allow, the one-tap switch both ways, and no page errors. Screenshots of each state go to WS_SHOTS if set.   node tests/pill-apple-page-test.mjs  (needs Microsoft Edge)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
if (!EDGE) { console.log('skip  Microsoft Edge is not installed'); process.exit(0) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pill-apple-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data'); fs.mkdirSync(work); fs.mkdirSync(data)
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true }))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude-ctl.mjs'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
const sent = []; let errs = '', ed = null; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
ed = spawn(EDGE, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin', '--window-size=1920,1080', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' })
try {
  let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  let n = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id) } else onEvent(m) }
  const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const HELD = new Set(['music.app', 'spotify.start', 'apple.open', 'apple.hide', 'media.do']) /* the player's side is played here: nothing real starts */
  const logs = []; function onEvent(m) { if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') { const o = JSON.parse(s.slice(1)); sent.push(o); if (!HELD.has(o.t)) E.stdin.write(s.slice(1) + '\n') } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t !== 'media') toPage(m) })
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` })
  let up = false; for (let i = 0; i < 150 && !up; i++) { await nap(200); up = await js('!!(window.__ws && __ws.up && window.__pill)').catch(() => false) }
  check('the page starts with the pill', up, logs.join('\n') + errs.slice(-500))
  const shot = async name => { if (!process.env.WS_SHOTS) return; const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.WS_SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64')) }
  const pill = () => js(`(() => { const b = document.querySelector('#pill'), v = s => { const e = b.querySelector(s); return !!e && e.offsetParent !== null && getComputedStyle(e).display !== 'none' };
    return { apple: b.classList.contains('apple'), noseek: b.classList.contains('noseek'), label: b.getAttribute('aria-label'), swap: [...b.querySelectorAll('.swap')].map(x => x.title),
      like: v('.like'), dj: v('.dj'), open: v('.opn:not(.hid)'), tabs: [...b.querySelectorAll('[data-k]')].filter(x => !x.hidden).map(x => x.dataset.k), shuffle: [...b.querySelectorAll('.smode')].map(x => x.disabled) } })()`)
  const base = { t: 'media', linked: false, full: false, liked: null, has: { spotify: true, apple: true }, vol: .6, mute: false, shuffle: false, repeat: 'off', next: true, prev: true, other: null }

  /* Apple Music playing, its window hidden */
  await toPage({ ...base, on: true, app: 'apple', proc: 'AppleMusic', title: 'Night Drive', artist: 'The Stand-ins', album: 'Tests', playing: true, pos: 30, dur: 200, canSeek: false, canShuffle: false, canRepeat: false, hidden: true }); await nap(400)
  await js('__pill.hover(true)'); await nap(700); await shot('pill-apple-hover')
  let p = await pill()
  check('Apple Music: the pill wears its colour and name', p.apple && p.label === 'Apple Music', JSON.stringify(p))
  check('Apple Music: Like and DJ are hidden', !p.like && !p.dj, JSON.stringify(p))
  check('Apple Music: seeking is off where the app does not allow it', p.noseek, JSON.stringify(p))
  check('Apple Music: the switch offers Spotify', p.swap.length > 0 && p.swap.every(x => x === 'Switch to Spotify'), JSON.stringify(p.swap))
  await js('__pill.sheet(true)'); await nap(1500); await shot('pill-apple-player'); p = await pill()
  check('Apple Music player: only the Search tab', p.tabs.join() === 'search', JSON.stringify(p.tabs))
  check('Apple Music player: shuffle and repeat greyed out', p.shuffle.length > 0 && p.shuffle.every(Boolean), JSON.stringify(p.shuffle))
  /* Hide shows whenever the Apple Music window is on screen, also with nothing loaded */
  const hide = () => js("document.querySelector('#pill .opn.hid').offsetParent !== null"), quiet = { ...base, on: false, app: 'apple' }
  await toPage({ ...quiet, window: true }); await nap(300); check('nothing loaded, window open: Hide shows', await hide()); await toPage(quiet); await nap(300); check('nothing loaded, no window: no Hide', !await hide())
  /* one tap to Spotify */
  await js(`document.querySelector('#pill .swap').click()`); await nap(500)
  check('the switch asks for Spotify and keeps the choice', sent.some(o => o.t === 'music.app' && o.to === 'spotify') && sent.some(o => o.t === 'prefs' && o.prefs?.musicApp === 'spotify'), JSON.stringify(sent.filter(o => /music|prefs/.test(o.t))))
  await toPage({ ...base, on: true, app: 'spotify', proc: 'Spotify', title: 'Blue', artist: 'Someone', album: 'X', playing: false, pos: 10, dur: 180, canSeek: true, canShuffle: true, canRepeat: true, hidden: false }); await nap(700); await shot('pill-spotify-player'); p = await pill()
  check('Spotify: its own look again, every tab back, the switch offers Apple Music', !p.apple && p.label === 'Spotify' && p.tabs.length > 1 && p.swap.every(x => x === 'Switch to Apple Music'), JSON.stringify(p))
  check('Spotify: seeking works', !p.noseek)
  await js(`document.querySelector('#pill .swap').click()`); await nap(400)
  check('and back to Apple Music in one tap', sent.filter(o => o.t === 'music.app').at(-1)?.to === 'apple')
  /* only Spotify on this PC: nothing of Apple Music shows, in the pill or in Settings */
  await toPage({ ...base, has: { spotify: true, apple: false }, on: true, app: 'spotify', proc: 'Spotify', title: 'Blue', artist: 'Someone', album: 'X', playing: false, pos: 10, dur: 180, canSeek: true, canShuffle: true, canRepeat: true, hidden: false }); await nap(600)
  await shot('pill-spotify-only'); const swapSeen = await js(`[...document.querySelectorAll('#pill .swap')].some(b => b.offsetParent !== null && getComputedStyle(b).display !== 'none')`)
  check('only Spotify: the pill has no switch', !swapSeen)
  const allSettings = async () => { const shown = await js(`[...document.querySelectorAll('#settings .tabs button, #sheet .tabs button, .settabs button')].some(b => b.offsetParent !== null)`); if (!shown) await js(`document.getElementById('gear')?.click()`); await nap(500); let text = ''
    const tabs = await js(`[...document.querySelectorAll('#settings .tabs button, #sheet .tabs button, .settabs button')].map(b => b.textContent.trim())`).catch(() => [])
    for (const t of tabs) { await js(`[...document.querySelectorAll('#settings .tabs button, #sheet .tabs button, .settabs button')].find(b => b.textContent.trim() === ${JSON.stringify(t)})?.click()`); await nap(250); text += await js(`(document.querySelector('#settings') ?? document.querySelector('#sheet'))?.innerText ?? ''`) }
    return { tabs, text } }
  let st = await allSettings(); check('Settings opens with its tabs (for the checks below)', st.tabs.length > 2, JSON.stringify(st.tabs))
  check('only Spotify: Settings never says Apple Music', st.tabs.length > 2 && !/Apple Music/.test(st.text), (st.text.match(/.{0,80}Apple Music.{0,40}/) ?? [''])[0])
  await toPage({ ...base, has: { spotify: false, apple: false }, on: false }); await nap(500); st = await allSettings()
  check('neither installed: Settings shows both', /Apple Music/.test(st.text) && /Spotify/.test(st.text))
  check('no page errors', !logs.length, logs.join('\n'))
} catch (e) { check('ran to the end', false, e.stack + '\n' + errs.slice(-600)) }
try { ed.kill() } catch {} E.kill(); web.close(); console.log(`\n${good} passed, ${bad} failed`); await nap(500); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} process.exit(bad ? 1 : 0)
