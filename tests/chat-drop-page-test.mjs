// Dropping files into the chat: a text file and a picture land above the box, the message carries the file, and a picture still goes as a picture.
// The real page in headless Edge, the real engine with a stand-in.   node tests/chat-drop-page-test.mjs  (needs Microsoft Edge)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
if (!EDGE) { console.log('skip  Microsoft Edge is not installed'); process.exit(0) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-drop-')), data = path.join(tmp, 'data'); fs.mkdirSync(data); fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true }))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_GROK: path.join(HERE, 'stand-ins/grok.js'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
const sent = []; let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(EDGE, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin', '--window-size=1920,1080', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' })
try {
  let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  let n = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id) } else onEvent(m) }
  const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = []; function onEvent(m) { if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') { const o = JSON.parse(s.slice(1)); sent.push(o); E.stdin.write(s.slice(1) + '\n') } else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); if (q.t === 'drop.paths') toPage({ t: 'drop.paths', id: q.id, paths: (q.__files || []).map(name => 'C:\\drops\\' + name) }) } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), postMessageWithAdditionalObjects: (m, o) => { const j = JSON.parse(String(m).slice(1)); j.__files = [...o].map(f => f.name); wsOut('H' + JSON.stringify(j)) }, addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` })
  const until = async (f, ms = 20000) => { for (let i = 0; i < ms / 150; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  check('the page starts', !!(await until('!!(window.__ws && __ws.up && document.querySelector("#say"))', 25000)), logs.join('\n') + errs.slice(-400))
  await js(`(() => { const b = [...document.querySelectorAll('button')].find(b => /^Conversations$/.test(b.textContent.trim())); b?.click() })()`); await nap(300)
  const drop = (name, body, type) => js(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(body)}], ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} })); const o = { dataTransfer: dt, bubbles: true, cancelable: true }; window.dispatchEvent(new DragEvent('dragover', o)); window.dispatchEvent(new DragEvent('drop', o)); return true })()`)
  await drop('notes.txt', 'hello from the dropped file', 'text/plain')
  check('a dropped text file shows above the box', !!(await until(`document.querySelector('#pics:not([hidden]) button.file b')?.textContent === 'notes.txt'`)), await js(`document.querySelector('#pics')?.innerText`))
  const chip = await cdp('Page.captureScreenshot', { format: 'png' }); if (chip.result?.data) fs.writeFileSync(path.join(os.tmpdir(), 'chat-drop-chip.png'), Buffer.from(chip.result.data, 'base64'))
  check('the old pictures-only message does not show', !/Only pictures/.test(await js(`document.querySelector('#toast')?.textContent ?? ''`)))
  check('the window is asked where the file is', !!(await until(`__ws.files[0]?.path === 'C:\\\\drops\\\\notes.txt'`, 4000)), JSON.stringify(await js('__ws.files')))
  await js(`document.querySelector('#pics button.file').click()`)
  check('the file can be left out', await js(`document.querySelector('#pics').hidden && !__ws.files.length`))
  await drop('notes.txt', 'hello from the dropped file', 'text/plain')
  await until(`__ws.files[0]?.path === 'C:\\\\drops\\\\notes.txt'`, 4000)
  await js(`(() => { const raw = atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='); const b = Uint8Array.from(raw, c => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([b], 'dot.png', { type: 'image/png' })); const o = { dataTransfer: dt, bubbles: true, cancelable: true }; window.dispatchEvent(new DragEvent('drop', o)) })()`)
  check('a dropped picture still shows as a picture', !!(await until(`document.querySelector('#pics img') && __ws.pics.length === 1`)), await js(`({ pics: __ws.pics.length, files: __ws.files.length, html: document.querySelector('#pics')?.innerHTML })`))
  const before = sent.length
  await js(`(() => { const s = document.querySelector('#say'); s.value = 'read the file I dropped'; s.oninput(); document.querySelector('#ask').onsubmit(new Event('submit')) })()`)
  const msg = await until(`true`, 1) && await (async () => { for (let i = 0; i < 40; i++) { const s = sent.slice(before).find(o => o.t === 'chat.send'); if (s) return s; await nap(150) } return null })()
  check('the message goes with the file path and the picture', !!msg && /read the file I dropped/.test(msg.text) && /C:\\drops\\notes\.txt/.test(msg.text) && msg.pics?.length === 1, JSON.stringify(msg)?.slice(0, 400))
  check('the box is clear after sending', await until(`document.querySelector('#pics').hidden && !document.querySelector('#say').value`))
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome.webview.postMessageWithAdditionalObjects = null` })
  await js(`window.chrome.webview.postMessageWithAdditionalObjects = null`)
  await drop('plain.txt', 'contents without a path', 'text/plain')
  await until(`__ws.files[0]?.text === 'contents without a path'`, 6000)
  const before2 = sent.length
  await js(`(() => { const s = document.querySelector('#say'); s.value = 'read this too'; s.oninput(); document.querySelector('#ask').onsubmit(new Event('submit')) })()`)
  const msg2 = await (async () => { for (let i = 0; i < 40; i++) { const s = sent.slice(before2).find(o => o.t === 'chat.send'); if (s) return s; await nap(150) } return null })()
  check('without a path, the file text goes with the message', !!msg2 && /read this too/.test(msg2.text) && /contents without a path/.test(msg2.text), JSON.stringify(msg2)?.slice(0, 400))
  const shot = await cdp('Page.captureScreenshot', { format: 'png' }); if (shot.result?.data) fs.writeFileSync(path.join(os.tmpdir(), 'chat-drop-page.png'), Buffer.from(shot.result.data, 'base64'))
  check('no page errors', !logs.length, logs.join('\n'))
} catch (e) { check('ran to the end', false, e.stack + '\n' + errs.slice(-600)) }
try { ed.kill() } catch {} E.kill(); web.close(); console.log(`\n${good} passed, ${bad} failed`); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} process.exit(bad ? 1 : 0)
