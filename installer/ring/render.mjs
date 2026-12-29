// Renders Tiffany's ring for Setup.exe on the real graphics card, in headless Edge, and packs each loop into one file Setup.exe embeds.
//   node --experimental-websocket installer/ring/render.mjs [out folder=installer/ring] [kinds=idle,bright,speak] [quality=86] [crop w=600] [crop h=520] [scale=.65] [fps=30]
// A pack is: "RING" , frame count (int32), fps (int32), width, height, then each frame as length (int32) + JPEG bytes.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import os from 'node:os'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..', '..')
const [out = HERE, kinds = 'idle,bright,speak', quality = '86', cw = '640', ch = '560', scale = '.65', fps = '30'] = process.argv.slice(2), w = 1920, h = 1080 /* drawn the size of the desktop, so the glow spreads as it does there, then cut out round the ring */
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' }
const srv = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!path.resolve(f).startsWith(ROOT)) return s.writeHead(403).end(); fs.readFile(f, (e, b) => e ? s.writeHead(404).end() : s.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' }).end(b)) })
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const web = srv.address().port, port = 9600 + Math.floor(Math.random() * 300)
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'ring-edge-'))
/* headless, its own empty profile, no sign-in and no first-run pages; the GPU flags are the film's (film/render.mjs) */
const p = spawn(EDGE, ['--headless=new', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-features=msEdgeSignin,msImplicitSignin,EdgeSignin', '--disable-extensions', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force-device-scale-factor=2', `--window-size=${w},${h}`, '--remote-debugging-port=' + port, 'about:blank'], { stdio: 'ignore' })
const nap = ms => new Promise(r => setTimeout(r, ms)); let v; for (let i = 0; i < 60 && !v; i++) { await nap(300); try { v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json() } catch {} }
if (!v) throw Error('Edge did not start')
let tab; for (let i = 0; i < 20 && !tab; i++) { try { tab = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(`http://127.0.0.1:${web}/installer/ring/index.html?w=${w}&h=${h}${process.env.RINGQ || ''}`)}`, { method: 'PUT' })).json() } catch (e) { await nap(500) } }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
let n = 0; const waits = new Map(), errs = []; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); waits.get(m.id)?.(m.result) }
const cmd = (method, params = {}) => new Promise(r => { waits.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) })
await cmd('Runtime.enable'); await cmd('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 2, mobile: false })
for (let i = 0; i < 60; i++) { await nap(250); const r = await cmd('Runtime.evaluate', { expression: 'window.__ready === true', returnByValue: true }); if (r.result?.value) break }
const gpu = (await cmd('Runtime.evaluate', { expression: `(() => { const g = document.createElement('canvas').getContext('webgl2'), x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : '?' })()`, returnByValue: true })).result?.value
console.log('graphics:', gpu)
const T = (await cmd('Runtime.evaluate', { expression: 'window.T', returnByValue: true })).result.value, count = Math.round(T * +fps)
const CLIP = { x: (w - cw) / 2, y: (h - ch) / 2, width: +cw, height: +ch, scale: scale / 2 } /* the page is drawn at twice the size, so this also smooths every edge */
const shot = async (t, kind, fmt = 'jpeg') => { await cmd('Runtime.evaluate', { expression: `frameAt(${t}, '${kind}')`, awaitPromise: true }); const s = await cmd('Page.captureScreenshot', fmt === 'png' ? { format: 'png', clip: CLIP } : { format: 'jpeg', quality: +quality, clip: CLIP }); return Buffer.from(s.data, 'base64') }
for (const kind of kinds.split(',')) {
  await shot(0, kind) /* warm up: the first picture builds the buffers */
  const frames = []; for (let i = 0; i < count; i++) frames.push(await shot(i * T / count, kind))
  // the loop point: the frame after the last is the first again
  const chk = path.join(os.tmpdir(), 'ring-check'); fs.mkdirSync(chk, { recursive: true }); fs.writeFileSync(path.join(chk, `${kind}-first.png`), await shot(0, kind, 'png')); fs.writeFileSync(path.join(chk, `${kind}-wrap.png`), await shot(T, kind, 'png')); fs.writeFileSync(path.join(chk, `${kind}-last.png`), await shot((count - 1) * T / count, kind, 'png'))
  const head = Buffer.alloc(20); head.write('RING', 0); head.writeInt32LE(count, 4); head.writeInt32LE(+fps, 8); head.writeInt32LE(Math.round(cw * scale), 12); head.writeInt32LE(Math.round(ch * scale), 16)
  const parts = [head]; for (const f of frames) { const l = Buffer.alloc(4); l.writeInt32LE(f.length); parts.push(l, f) }
  const file = path.join(out, `ring-${kind}.pack`); fs.writeFileSync(file, Buffer.concat(parts))
  console.log(kind, count, 'frames,', (fs.statSync(file).size / 1048576).toFixed(2), 'MB')
}
if (errs.length) console.log('page errors:', errs)
ws.close(); p.kill(); srv.close(); await nap(800); try { fs.rmSync(prof, { recursive: true, force: true }) } catch {}
