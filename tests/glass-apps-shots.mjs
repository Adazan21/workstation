// The small apps' windows in their glass (apppage.js ART, glassart.js), as Windows 11 shows them (src/AppWindow.cs Glassy: a see-through
// page): each page is drawn on a transparent background in headless Edge with the real graphics card (nothing opens on the person's screen),
// the real engine behind it (temp data), told it is glass ({t:'app.state', glass:true}); each picture is then laid over a bright page and a
// dark desktop, the way the window is laid over what is behind it. Writes shots\glass-app-<app>-<bright|dark>.png and prints each app's
// glass paint time.
//   node tests/glass-apps-shots.mjs [calc,clock,...]
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = path.join(ROOT, 'shots')
const LIST = (process.argv[2] ?? 'calc,clock,stickies,recorder,camera,photos,music,video,settings').split(',')
const SIZE = { calc: [344, 560], clock: [480, 640], stickies: [940, 640], recorder: [860, 620], camera: [1040, 700], photos: [1180, 780], music: [1040, 700], video: [1180, 720], settings: [1100, 720] }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'glass-apps-'))), data = path.join(tmp, 'data'), home = path.join(tmp, 'home')
for (const d of [data, path.join(home, 'Documents'), path.join(home, 'Pictures'), path.join(home, 'Music'), path.join(home, 'Videos'), path.join(home, 'AppData', 'Local')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, setupDone: true, phone: false, buying: false, updateCheck: false }))
const BG = `<!doctype html><html><body style="margin:0"><div id="b" style="position:fixed;inset:0;overflow:hidden;font:15px/1.55 Georgia,serif;padding:30px 60px"></div><script>
const k = new URLSearchParams(location.search).get("k"), d = document.getElementById('b'); d.style.background = k === 'bright' ? 'linear-gradient(180deg,#fff,#f4f6f9)' : 'radial-gradient(120% 90% at 20% 10%,#1d2a4a,#05070c 70%)'; d.style.color = k === 'bright' ? '#1b1b1b' : '#8d97ad'
d.innerHTML = ('<h1 style="font:600 30px Segoe UI">Quarterly report</h1><p>' + 'The quarterly numbers came in higher than last year, and the team is planning the next release around the new design. Black words on a white page are the hardest case for clear glass. '.repeat(10) + '</p><div style="height:140px;margin:20px 0;border-radius:12px;background:linear-gradient(90deg,#ffcf5c,#ff6f91,#845ec2,#2c73d2,#00c9a7)"></div><p>' + 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. '.repeat(30) + '</p>').repeat(2)
</script></body></html>`
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const web = http.createServer((q, s) => { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (u === '/__bg.html' && true) { s.writeHead(200, { 'Content-Type': 'text/html' }); return s.end(BG) } const f = path.join(LOOKS, u); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
await new Promise(r => web.once('listening', r))
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: home }, stdio: ['pipe', 'pipe', 'pipe'] })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(prof, { recursive: true })
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-fake-ui-for-media-stream', '--window-size=1400,900', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), ears = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of ears) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })
const out = {}
try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => (await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.result?.value
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  let app = ''
  ears.add(m => { if (m.sessionId !== S || m.method !== 'Runtime.bindingCalled' || m.params.name !== 'wsOut') return; const s = m.params.payload; if (s[0] === 'E') { E.stdin.write(s.slice(1) + '\n'); return } if (s[0] !== 'H') return; const q = JSON.parse(s.slice(1))
    if (q.t === 'ready') { toPage({ t: 'app.state', glass: true, active: true, max: false }); toPage({ t: 'app.args', args: {} }) }
    else if (q.t === 'shell.do') toPage({ t: 'shell.re', id: q.id, ok: true, data: q.do === 'files.places' ? { home, mine: ['Documents', 'Pictures', 'Music', 'Videos'].map(x => ({ mine: x.toLowerCase(), name: x, path: path.join(home, x) })) } : {} }) })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  E.stdin.write('{"t":"hello"}\n')
  const bgs = {}
  for (const k of ['bright', 'dark']) { await cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }); await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/__bg.html?k=${k}` }); await nap(700); const r = await cdp('Page.captureScreenshot', { format: 'png' }); bgs[k] = path.join(tmp, k + '.png'); fs.writeFileSync(bgs[k], Buffer.from(r.result.data, 'base64')) }
  await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
  for (app of LIST) {
    const [w, h] = SIZE[app] ?? [1000, 700]; await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
    await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/shared/app.html?app=${app}&look=jarvis` })
    for (let i = 0; i < 60 && !(await js('!!(window.__app && __app.loaded)')); i++) await nap(150)
    await nap(2200)
    out[app] = await js(`(() => { const c = document.querySelector('.gxa-art'); return { glass: document.body.classList.contains('glass'), art: !!c, w: c?.width, motif: document.querySelector('.gxa')?.className } })()`)
    const r = await cdp('Page.captureScreenshot', { format: 'png' }); const f = path.join(tmp, app + '.png'); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64'))
    for (const k of ['bright', 'dark']) { const o = path.join(SHOTS, `glass-app-${app}-${k}.png`); const py = spawnSync('python', ['-c', 'import sys\nfrom PIL import Image\nb=Image.open(sys.argv[1]).convert("RGBA"); a=Image.open(sys.argv[2]).convert("RGBA"); b=b.crop((60,40,60+a.width,40+a.height)); b.alpha_composite(a); b.convert("RGB").save(sys.argv[3])', bgs[k], f, o]); if (py.status) console.log(String(py.stderr)) }
    console.log(app, JSON.stringify(out[app]))
  }
} finally { ed.kill(); E.kill(); web.close() }
