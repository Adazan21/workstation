// Panels you can resize: the window's layout (tests/WidePanels.cs, built here with the real sources, never shown) at this PC's scaling and at 100%,
// and the edge you drag (dock.js) with a real mouse in headless Edge against a stand-in window. node tests/wide-test.mjs [host|page]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import { spawn, spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app'), only = process.argv[2]
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + x)) }, nap = ms => new Promise(r => setTimeout(r, ms))
const CSC = ['C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\Roslyn\\csc.exe', 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'].find(f => fs.existsSync(f))
if (only !== 'page') {
  if (!CSC) console.log('skip  no C# compiler'); else {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-wide-')), exe = path.join(dir, 'app', 'wide.exe'); fs.mkdirSync(path.join(dir, 'app')); for (const f of ['Microsoft.Web.WebView2.Core.dll', 'WebView2Loader.dll']) fs.copyFileSync(path.join(APP, f), path.join(dir, 'app', f))
    const c = spawnSync(CSC, ['-nologo', '-target:exe', '-platform:x86', '-main:WidePanels', '-win32manifest:' + path.join(ROOT, 'src', 'app.manifest'), '-out:' + exe, '-r:' + path.join(APP, 'Microsoft.Web.WebView2.Core.dll'), '-r:System.Web.Extensions.dll', '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', '-r:Microsoft.CSharp.dll', '-r:C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\WPF\\System.Speech.dll', ...['Workstation', 'Voice', 'Reels', 'Watch', 'Discord', 'Browser', 'Dock', 'Site', 'Notify'].map(f => path.join(ROOT, 'src', f + '.cs')), path.join(HERE, 'WidePanels.cs')], { encoding: 'utf8' })
    check('it builds', c.status === 0, c.stdout.slice(0, 1500))
    if (c.status === 0) for (const scaled of [true, false]) {
      if (scaled) fs.writeFileSync(exe + '.config', '<?xml version="1.0" encoding="utf-8"?><configuration><appSettings><add key="EnableWindowsFormsHighDpiAutoResizing" value="true"/></appSettings></configuration>'); else fs.rmSync(exe + '.config')
      const r = spawnSync(exe, [], { encoding: 'utf8', timeout: 30000 }); console.log('-- ' + (scaled ? "this PC's scaling" : '100%') + '\n' + r.stdout + r.stderr); good += (r.stdout.match(/^pass/gm) ?? []).length; bad += (r.stdout.match(/^FAIL/gm) ?? []).length; if (r.status !== 0 && !/^FAIL/m.test(r.stdout)) check('it ran to the end', false, String(r.status ?? r.error))
    }
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
if (only !== 'host') {
  if (!EDGE) console.log('skip  Microsoft Edge is not installed'); else {
    const K = 2.25, TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }
    const html = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/shared/app.css"><body><script>
      const sent = window.sent = [], ears = []; let w = {}, live = false; const W = () => Math.round(document.documentElement.clientWidth * devicePixelRatio), H = () => Math.round(innerHeight * devicePixelRatio), px = v => Math.round(v * devicePixelRatio)
      window.can = true; window.tell = (id = 'discord', more = {}) => { const a = { x: W() - px(w[id] || 700), y: 0, w: px(w[id] || 700), h: H() }, r = { x: a.x + px(12), y: px(12), w: a.w - px(24), h: a.h - px(24) }; ears.forEach(f => f({ data: { t: id + '.dock', on: true, mode: 'side', name: id, title: '', veil: false, ms: live ? 0 : 300, ...(can ? { resize: true } : {}), room: 0, foot: 0, rect: r, inner: { x: r.x + px(10), y: r.y + px(54), w: r.w - px(20), h: r.h - px(64) }, area: a, free: a.x, round: 10, ...more } })) }
      const wv = { postMessage(s) { if (s[0] !== 'H') return; const m = JSON.parse(s.slice(1)); sent.push(m); if (m.t === 'dock.wide') { w[m.id] = m.w; live = m.live; if (window.up) tell(m.id) } }, addEventListener(t, f) { ears.push(f) } }
      if (!window.chrome) window.chrome = {}; Object.defineProperty(window.chrome, 'webview', { value: wv, configurable: true })
      window.errs = []; addEventListener('error', e => errs.push(e.message)); addEventListener('unhandledrejection', e => errs.push(String(e.reason)))
    </script><script type="module">import { docks } from '/shared/dock.js'; docks({ prefs: {} }); window.ready = true</script>`
    const server = http.createServer((q, s) => { const p = new URL(q.url, 'http://x').pathname; if (p === '/') return s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html); const f = path.join(APP, 'looks', p); if (!f.startsWith(path.join(APP, 'looks')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return s.writeHead(404).end(); s.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' }).end(fs.readFileSync(f)) })
    await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}/`, prof = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-wide-page-'))
    const edge = spawn(EDGE, ['--headless=new', '--user-data-dir=' + prof, '--no-first-run', '--disable-extensions', '--remote-debugging-port=0', '--force-device-scale-factor=' + K, '--window-size=1820,912', 'about:blank'], { stdio: 'ignore' })
    let port; for (let i = 0; i < 80 && !port; i++) { await nap(150); try { port = +fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
    try {
      const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(), ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r })
      let id = 0; const waits = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { waits.get(m.id)?.(m); waits.delete(m.id) } }; const cdp = (method, params = {}) => new Promise(r => { waits.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
      const js = async s => { const r = await cdp('Runtime.evaluate', { expression: s, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
      const load = async () => { await cdp('Page.navigate', { url: base }); for (let i = 0; i < 60; i++) { await nap(100); if (await js('window.ready === true')) return } throw Error('the page did not start: ' + await js('JSON.stringify(window.errs)')) }
      const mouse = (type, x, y, n = 1) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: n }), wides = () => js("JSON.stringify(sent.filter(m => m.t === 'dock.wide'))").then(JSON.parse)
      const at = s => js(`(() => { const r = document.querySelector('${s} .dgrip').getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width }) })()`).then(JSON.parse), left = s => js(`document.querySelector('${s}').getBoundingClientRect().left`), shot = async f => { const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')) }
      await load(); check('nothing is sent when no width was ever chosen', (await wides()).length === 0); await js('up = true; tell()'); await nap(500)
      let g = await at('#discordpane'); check('the edge can be taken hold of', g.w === 19 && await js(`document.elementFromPoint(${g.x}, ${g.y})?.closest('.dgrip') !== null`), JSON.stringify(g))
      check('it stays out of the window, which draws over it', await js("document.querySelector('#discordpane .dgrip').getBoundingClientRect().right <= document.querySelector('#discordpane .dhole').getBoundingClientRect().left + .01"))
      const from = await left('#discordpane'); await mouse('mousePressed', g.x, g.y); for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', g.x - 15 * i, g.y + i); await nap(16) } await nap(60)
      const during = await wides(), mid = await left('#discordpane'); check('dragging: live widths go out, few enough', during.length > 1 && during.length <= 10 && during.every(m => m.live && m.id === 'discord'), JSON.stringify(during)); check('dragging: the edge is under the mouse', Math.abs(from - 150 - mid) < 2, `${from} ${mid}`)
      if (process.env.WIDE_SHOT) await shot(process.env.WIDE_SHOT)
      await mouse('mouseReleased', g.x - 150, g.y); await nap(400); let l = (await wides()).at(-1); check('let go: one last width, not live, 150 wider', l.live === false && Math.abs(l.w - 850) <= 1, JSON.stringify(l)); check('it is remembered', Math.abs(await js("+localStorage['panelWide.discord']") - 850) <= 1)
      await load(); l = await wides(); check('after a reload the width is sent again', l.length === 1 && l[0].id === 'discord' && Math.abs(l[0].w - 850) <= 1 && !l[0].live, JSON.stringify(l)); await js('up = true; tell()'); await nap(500)
      g = await at('#discordpane'); await mouse('mousePressed', g.x, g.y); await mouse('mouseMoved', g.x + 900, g.y); await nap(60); await mouse('mouseReleased', g.x + 900, g.y); check('never below 360', (await wides()).at(-1).w === 360, JSON.stringify((await wides()).at(-1))); await nap(400)
      g = await at('#discordpane'); for (const n of [1, 2]) { await mouse('mousePressed', g.x, g.y, n); await mouse('mouseReleased', g.x, g.y, n) } await nap(400); check('double-click: the usual width, and it is forgotten', (await wides()).at(-1).w === 0 && await js("localStorage.getItem('panelWide.discord') === null"), JSON.stringify((await wides()).at(-1)))
      await js("document.querySelector('#discordpane .dgrip').focus()"); await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft' }); await nap(100); check('arrow keys work too', Math.abs((await wides()).at(-1).w - 740) <= 1, JSON.stringify((await wides()).at(-1)))
      await js("tell('discord', { mode: 'full' })"); check('no edge while it fills the screen', await js("getComputedStyle(document.querySelector('#discordpane .dgrip')).display") === 'none')
      await js("can = false; tell('browser')"); await nap(400); check('no edge with a window that cannot resize', await js("getComputedStyle(document.querySelector('#browserpane .dgrip')).display") === 'none'); await js("can = true; tell('browser')"); check('the browser has one too', await js("getComputedStyle(document.querySelector('#browserpane .dgrip')).display") === 'block')
      check('no errors in the page', (await js('errs.length')) === 0, await js('JSON.stringify(errs)')); await cdp('Browser.close'); ws.close()
    } catch (e) { check('the page checks ran', false, e.stack) } finally { edge.kill(); server.close(); server.closeAllConnections?.(); await nap(500); try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
  }
}
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)