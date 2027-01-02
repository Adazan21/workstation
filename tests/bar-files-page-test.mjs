// Recent files the chat can take, dragged from the Files key on the app bar into the chat.
// The real page in headless Edge, the real engine with a stand-in.   node tests/bar-files-page-test.mjs  (needs Microsoft Edge)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
if (!EDGE) { console.log('skip  Microsoft Edge is not installed'); process.exit(0) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bar-files-')), data = path.join(tmp, 'data'); fs.mkdirSync(data)
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true, barPins: [{ key: 'files', name: 'Files', special: 'files' }] }))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_GROK: path.join(HERE, 'stand-ins/grok.js'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(EDGE, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin', '--window-size=1920,1080', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' })
const HOME = { kind: 'place', place: 'home', path: 'home', name: 'Home', items: [
  { name: 'notes.txt', path: 'C:\\Users\\me\\notes.txt', dir: false, size: 24, group: 'recent' },
  { name: 'shot.png', path: 'C:\\Users\\me\\shot.png', dir: false, size: 80, group: 'recent' },
  { name: 'setup.exe', path: 'C:\\Users\\me\\setup.exe', dir: false, size: 9000, group: 'recent' },
  { name: 'Documents', path: 'C:\\Users\\me\\Documents', dir: true, size: 0, group: 'folders' },
  { name: 'Desktop', path: 'C:\\Users\\me\\Desktop', dir: true, size: 0, group: 'folders' },
] }
const DOCS = [{ name: 'make tiffany a button that sits wit.txt', path: 'C:\\Users\\me\\Documents\\make tiffany a button that sits wit.txt', dir: false, size: 922, at: Date.now() }]
try {
  let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  let n = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id) } else onEvent(m) }
  const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const asked = [], logs = []
  function onEvent(m) {
    if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') {
      const s = m.params.payload
      if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n')
      else if (s[0] === 'H') {
        const q = JSON.parse(s.slice(1)); asked.push(q)
        if (q.t === 'shell.do' && q.do === 'files.list' && q.place === 'home') toPage({ t: 'shell.re', id: q.id, ok: true, data: HOME })
        else if (q.t === 'shell.do' && q.do === 'files.list') toPage({ t: 'shell.re', id: q.id, ok: true, data: { kind: 'folder', path: q.path, name: 'Documents', items: DOCS } })
        else if (q.t === 'shell.do' && q.do === 'windows') toPage({ t: 'shell.re', id: q.id, ok: true, data: [{ hwnd: 7, title: '*make tiffany a button that sits wit.txt - Notepad', app: 'Notepad', exe: 'C:\\Windows\\notepad.exe' }] })
        else if (q.t === 'shell.do' && q.do === 'files.dragout') toPage({ t: 'shell.re', id: q.id, ok: true, data: { effect: 'copy', moved: false } })
        else if (q.t === 'shell.do') toPage({ t: 'shell.re', id: q.id, ok: true, data: q.do === 'tray' ? [] : {} })
      }
    }
    if (m.method === 'Runtime.exceptionThrown') logs.push((m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) + ' @ ' + (m.params.exceptionDetails.url ?? '') + ':' + (m.params.exceptionDetails.lineNumber ?? ''))
  }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` })
  const until = async (f, ms = 20000) => { for (let i = 0; i < ms / 150; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  check('the page starts', !!(await until('!!(window.__ws && __ws.up && document.querySelector("#say"))', 25000)), logs.join('\n') + errs.slice(-400))
  await toPage({ t: 'shell', on: true, device: '\\\\.\\DISPLAY1' })
  await toPage({ t: 'prefs.sync', prefs: { barPins: [{ key: 'files', name: 'Files', special: 'files' }] } })
  check('the Files key is on the bar', !!(await until(`!!document.querySelector('[data-pin=files]')`, 8000)), JSON.stringify({ page: await js(`({ apps: window.__bar3d?.apps?.(), pins: __ws.prefs?.barPins ?? null, keys: Object.keys(__ws.prefs ?? {}) })`), logs }))
  check('the floating file button is gone', await js(`!document.querySelector('#openfile3d')`))
  check('the open Notepad app is on the bar', !!(await until(`[...document.querySelectorAll('#shelf3d button.app')].some(b => /make tiffany a button that sits wit\\.txt/.test(b.dataset.name || ''))`, 8000)), await js(`[...document.querySelectorAll('#shelf3d button.app')].map(b => b.dataset.name)`))
  await nap(400)
  await js(`(() => {
    const b = [...document.querySelectorAll('#shelf3d button.app')].find(x => /make tiffany a button that sits wit\\.txt/.test(x.dataset.name || '')), r = b.getBoundingClientRect(), a0 = document.querySelector('#ask').getBoundingClientRect(), a = document.body.classList.contains('askshut') ? document.querySelector('#shelf3d').getBoundingClientRect() : a0 /* the typing bar put away: onto the docked pill */
    b.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, clientX: r.left + 12, clientY: r.top + 10, bubbles: true }))
    dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: r.left + 14, clientY: r.top + 28, buttons: 1, bubbles: true }))
    dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: a.left + 48, clientY: a.top + 24, buttons: 1, bubbles: true }))
    dispatchEvent(new PointerEvent('pointerup', { button: 0, pointerId: 1, clientX: a.left + 48, clientY: a.top + 24, bubbles: true }))
  })()`)
  check('dragging the Notepad app onto the chat attaches its file', !!(await until(`__ws.files[0]?.path === 'C:\\\\Users\\\\me\\\\Documents\\\\make tiffany a button that sits wit.txt'`, 5000)), JSON.stringify(await js(`__ws.files`)))
  await js(`document.querySelector('#pics button.file')?.click()`)
  const noteDrag = asked.length
  await js(`(() => {
    const b = [...document.querySelectorAll('#shelf3d button.app')].find(x => /make tiffany a button that sits wit\\.txt/.test(x.dataset.name || '')), r = b.getBoundingClientRect()
    b.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, clientX: r.left + 12, clientY: r.top + 10, bubbles: true }))
    dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: r.left + 14, clientY: r.top - 24, buttons: 1, bubbles: true }))
  })()`)
  await nap(200)
  await js(`document.documentElement.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }))`)
  check('dragging the Notepad app off the bar starts a Windows drag', !!(await (async () => { for (let i = 0; i < 30; i++) { if (asked.slice(noteDrag).some(q => q.t === 'shell.do' && q.do === 'files.dragout' && q.items?.[0] === 'C:\\Users\\me\\Documents\\make tiffany a button that sits wit.txt')) return true; await nap(100) } return false })()), JSON.stringify(asked.slice(noteDrag).filter(q => q.do === 'files.dragout')))
  await js(`document.querySelector('#pics button.file')?.click()`)
  await js(`document.querySelector('[data-pin=files]').dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }))`)
  check('resting on Files opens recent files', !!(await until(`!document.querySelector('#files3d')?.hidden && document.querySelector('#files3d .file3d b')`, 6000)), await js(`document.querySelector('#files3d')?.innerText`))
  const names = await js(`[...document.querySelectorAll('#files3d .file3d b')].map(b => b.textContent)`)
  check('compatible files are listed', names?.includes('notes.txt') && names?.includes('shot.png'), JSON.stringify(names))
  check('a program is left off the bar', !names?.includes('setup.exe'), JSON.stringify(names))
  const shot = await cdp('Page.captureScreenshot', { format: 'png' }); if (shot.result?.data) fs.writeFileSync(path.join(os.tmpdir(), 'bar-files-row.png'), Buffer.from(shot.result.data, 'base64'))
  await js(`(() => {
    const b = [...document.querySelectorAll('#files3d .file3d')].find(x => x.textContent.includes('notes.txt')), r = b.getBoundingClientRect(), a0 = document.querySelector('#ask').getBoundingClientRect(), a = document.body.classList.contains('askshut') ? document.querySelector('#shelf3d').getBoundingClientRect() : a0 /* the typing bar put away: onto the docked pill */
    b.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, clientX: r.left + 12, clientY: r.top + 10, bubbles: true }))
    dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: a.left + 48, clientY: a.top + 24, buttons: 1, bubbles: true }))
    dispatchEvent(new PointerEvent('pointerup', { button: 0, pointerId: 1, clientX: a.left + 48, clientY: a.top + 24, bubbles: true }))
  })()`)
  check('dragging a file onto the chat attaches its path', !!(await until(`__ws.files[0]?.path === 'C:\\\\Users\\\\me\\\\notes.txt' && document.querySelector('#pics button.file b')?.textContent === 'notes.txt'`, 4000)), JSON.stringify(await js(`({ files: __ws.files, pics: document.querySelector('#pics')?.innerText })`)))
  await js(`document.querySelector('#pics button.file')?.click()`)
  await js(`document.querySelector('[data-pin=files]').dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }))`)
  await until(`!document.querySelector('#files3d')?.hidden && document.querySelector('#files3d .file3d')`, 4000)
  const before = asked.length
  await js(`(() => {
    const b = [...document.querySelectorAll('#files3d .file3d')].find(x => x.textContent.includes('shot.png')), r = b.getBoundingClientRect()
    b.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: r.left + 12, clientY: r.top + 10, bubbles: true }))
    dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 40, clientY: 8, buttons: 1, bubbles: true }))
    document.documentElement.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }))
  })()`)
  check('dragging a file off the bar starts a Windows drag', !!(await until(`true`, 1) && await (async () => { for (let i = 0; i < 20; i++) { if (asked.slice(before).some(q => q.t === 'shell.do' && q.do === 'files.dragout' && q.items?.[0] === 'C:\\Users\\me\\shot.png')) return true; await nap(100) } return false })()), JSON.stringify(asked.slice(before).filter(q => q.do === 'files.dragout')))
  check('no page errors', !logs.length, logs.join('\n'))
} catch (e) { check('ran to the end', false, e.stack + '\n' + errs.slice(-600)) }
try { ed.kill() } catch {} E.kill(); web.close(); console.log(`\n${good} passed, ${bad} failed`); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} process.exit(bad ? 1 : 0)
