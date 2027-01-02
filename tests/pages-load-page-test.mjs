// Every page the desktop shows loads in headless Edge with no error, and hears the engine: each look, game mode (on its own and inside a
// look's frame), and an app window. node --check cannot see a module that fails as it links (a name declared twice, an import that is not
// there), so this loads each one for real and reads what the page threw.
//   node tests/pages-load-page-test.mjs  (needs Microsoft Edge)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
if (!EDGE) { console.log('skip  Microsoft Edge is not installed'); process.exit(0) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-load-')), data = path.join(tmp, 'data'); fs.mkdirSync(data); fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true }))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_GROK: path.join(HERE, 'stand-ins/grok.js'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(EDGE, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' })
try {
  let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  let n = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id) } else onEvent(m) }
  const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  let logs = [], live = false
  const toPage = m => live && cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  function onEvent(m) {
    if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n') }
    if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; logs.push((d.exception?.description ?? d.text) + (d.url ? ' at ' + d.url.split('/').slice(-2).join('/') + ':' + (d.lineNumber + 1) : '')) }
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && /Content Security Policy|^Refused to/.test(m.params.entry.text) && !/\/beat\b/.test(m.params.entry.text)) logs.push(m.params.entry.text) /* (the music beat's own port is not running here) */
  }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Log.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
  /* the window's webview, as WebView2 gives it: only on the top window; a frame reaches it through its parent, as the real pages do */
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `if (window === window.top) { window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) }, removeEventListener: (t, f) => { if (t === 'message') window.__wvL = (window.__wvL ?? []).filter(x => x !== f) } } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  const until = async (f, ms = 20000) => { for (let i = 0; i < ms / 200; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(200) } return null }
  const base = `http://127.0.0.1:${web.address().port}`
  async function page(name, url, up, settle = 1500, first = []) {
    logs = []; live = false
    await cdp('Page.navigate', { url: base + url })
    await until('!!(window.__wvL && window.__wvL.length)', 15000); live = true
    for (const m of first) await toPage(m) /* what the window says first (the app's arguments) */
    E.stdin.write('{"t":"hello"}\n')
    const ok = await until(up, 25000); await nap(settle)
    check(name + ': loads and hears the engine', !!ok && !logs.length, JSON.stringify({ up: ok }) + ' ' + logs.join(' | ') + errs.slice(-300))
  }
  for (const look of ['jarvis', 'workshop', 'orbit', 'room', 'day', 'columns', 'backdrop']) {
    await page('look ' + look, `/${look}/index.html`, '!!(window.__ws && __ws.up && __ws.snap && window.__look)')
  }
  await page('game mode', '/games/index.html', '!!(window.__g && document.body.classList.contains("in"))')
  /* game mode inside a frame (the room it lies in): it speaks through the window and stops listening when its frame goes */
  await page('game mode in a frame', '/jarvis/index.html', '!!(window.__ws && __ws.up && document.getElementById("games")?.contentWindow?.__g)', 1000) /* the look's own game mode frame is up too */
  logs = []
  const before = await js('window.__wvL.length')
  await js(`(() => { const f = document.createElement('iframe'); f.id = 'gtest'; f.src = '/games/index.html'; f.style.cssText = 'position:fixed;inset:0;opacity:0;pointer-events:none'; document.body.append(f); return true })()`)
  const inFrame = await until(`(() => { const w = document.getElementById('gtest')?.contentWindow; return !!w?.__g })()`, 20000)
  const during = await js('window.__wvL.length')
  await js(`document.getElementById('gtest').remove(); true`); await nap(300)
  const after = await js('window.__wvL.length')
  check('game mode in a frame: loads, listens on the window, and lets go when its frame goes', !!inFrame && during === before + 1 && after === before && !logs.length, JSON.stringify({ inFrame, before, during, after }) + ' ' + logs.join(' | '))
  for (const app of ['files', 'calc']) await page('app window ' + app, `/shared/app.html?app=${app}&look=jarvis&n=1`, `!!(window.__app && __app.loaded)`, 1500, [{ t: 'app.args', args: {} }])
} catch (e) { check(e.message, false, errs.slice(-400)) }
try { ed?.kill() } catch {}; E.stdin.end(); web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) } catch {}
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
