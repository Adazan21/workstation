// Every motif of the glass (glassart.js) side by side, on a sample panel of the shared clear glass (glassart.css: the slight tint, a card, a
// pill, words with their halo), over a bright page and a dark one, in headless Edge with the real graphics card; nothing opens on the
// person's screen. Writes shots\glass-sheet.png (the contact sheet) and prints each motif's paint time.
//   node tests/glass-sheet.mjs
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), LOOKS = path.join(ROOT, 'app', 'looks'), SHOTS = path.join(ROOT, 'shots')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/shared/glassart.css"><style>
body{margin:0;font:14px 'Segoe UI Variable Text','Segoe UI',sans-serif;color:#eef1f7;background:#888}
.row{display:flex;gap:18px;padding:18px;flex-wrap:wrap}.bright{background:linear-gradient(135deg,#fff,#f3f5f8 40%,#ffe9c4)}.dark{background:radial-gradient(120% 90% at 20% 10%,#1d2a4a,#05070c 70%)}
.doc{position:absolute;inset:0;padding:22px;color:#222;font:13px/1.5 Georgia,serif;overflow:hidden}.dark .doc{color:#9aa3b8}
.cell{position:relative;width:440px;height:440px}
.p{position:absolute;inset:14px;border-radius:26px;background:var(--gx-win);box-shadow:var(--gx-rim),0 20px 50px -20px rgba(0,0,0,.5);padding:16px;display:flex;flex-direction:column;gap:10px;z-index:1;isolation:isolate}
.p h3{margin:0;font-size:15px}.card{padding:10px 12px;border-radius:16px;background:var(--gx-pane);box-shadow:var(--gx-rim)}.pill{align-self:flex-start;padding:6px 14px;border-radius:999px;background:var(--gx-pill);box-shadow:var(--gx-rim)}
small{color:#dfe4ee}</style></head><body><script type="module">
import { glassLayer, motifs } from '/shared/glassart.js'
const accent = { prism: '#4fc3ff', rings: '#ffb347', fibres: '#ffd257', bars: '#ff6b6b', iris: '#8fb8ff', bokeh: '#ff8fb1', waves: '#d07bff', grain: '#ff7a45' }
const out = {}
for (const bg of ['bright', 'dark']) {
  const row = document.createElement('div'); row.className = 'row ' + bg; document.body.append(row)
  for (const m of motifs()) {
    const c = document.createElement('div'); c.className = 'cell'; c.innerHTML = '<div class="doc">The quarterly numbers came in higher than last year, and the team is planning the next release around the new design. Black words on a white page, the hardest case for clear glass. '.repeat(1) + 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.</div>'
    const p = document.createElement('div'); p.className = 'p'; p.innerHTML = '<h3>' + m + '</h3><div class="card"><b>Wi-Fi</b><br><small>Connected, secure</small></div><span class="pill">A pill button</span><small>Fine print under it</small>'
    c.append(p); row.append(c)
    { const l = glassLayer(p, m, { accent: () => accent[m] ?? '#609cff', radius: 26 }); await new Promise(r => requestAnimationFrame(r)); out[m] = Math.max(out[m] ?? 0, l.ms) }
  }
}
window.__done = out
</script></body></html>`
const web = http.createServer((q, s) => { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (u === '/__glass.html') { s.writeHead(200, { 'Content-Type': 'text/html' }); return s.end(PAGE) } const f = path.join(LOOKS, u); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
await new Promise(r => web.once('listening', r))
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'glass-sheet-'))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=3300,1400', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })
try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => (await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.result?.value
  await cdp('Emulation.setDeviceMetricsOverride', { width: 3300, height: 700, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/__glass.html` })
  let ms = null; for (let i = 0; i < 100 && !ms; i++) { await new Promise(r => setTimeout(r, 150)); ms = await js('window.__done') }
  console.log('paint ms (440x440 panel):', JSON.stringify(ms))
  const h = await js('document.documentElement.scrollHeight'); await cdp('Emulation.setDeviceMetricsOverride', { width: 3300, height: h, deviceScaleFactor: 1, mobile: false }); await new Promise(r => setTimeout(r, 400))
  const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'glass-sheet.png'), Buffer.from(r.result.data, 'base64')); console.log('wrote shots\\glass-sheet.png')
} finally { ed.kill(); web.close() }
