// Window previews, the bar's side (whole-desktop edition), on the real screen: the real engine (temp data) and the real page (jarvis look,
// the bar's own window page) in headless Edge with the real graphics card, muted, on a fresh profile; nothing opens on the person's screen.
// A stand-in host plays the shell core: it links the page, answers the open windows, tray and Windows' pins, and sends the core's
// previews events. Checks: resting on an app key (or a pinned key with windows) asks the core for previews with that key's place and
// windows at once (the core does the waiting), another key asks again, a tray key or the Alongside edition never asks, leaving says so,
// a click, a right-click or a game taking the screen hides them, and while they show the key stays lifted and its name steps aside.
//   node tests/shell-previews-page-test.mjs           (temp folders only)
//   node tests/shell-previews-page-test.mjs --shots   (also saves pictures in shots\)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const SPLIT = !process.argv.includes('--desk') /* the whole-desktop edition's bar has a window of its own (BarWindow.cs): checked on its page (&bar=1), as the host tells it ({t:'shell', barwin:true}). --desk: the bar drawn on the desktop's page, as with --bar-on-desk */, BARQ = SPLIT ? '?s=0&n=1&bar=1' : ''
const LINK = process.argv.includes('--link'), HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-bar-'))), data = path.join(tmp, 'data')
for (const d of [data, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local'), path.join(tmp, 'home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: path.join(tmp, 'home') }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), cdpEars = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of cdpEars) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })
try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = [], asked = []; cdpEars.add(m => { if (m.sessionId !== S) return; if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n'); else if (s[0] === 'H') asked.push(JSON.parse(s.slice(1))) } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  const until = async (f, ms = 30000) => { for (let i = 0; i < ms / 150; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  const shot = async name => { if (!SHOTS) return; const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64'))
    const z = await cdp('Page.captureScreenshot', { format: 'png', clip: { x: 340, y: 720, width: 1240, height: 360, scale: 1.5 } }); fs.writeFileSync(path.join(SHOTS, name + '-bar.png'), Buffer.from(z.result.data, 'base64')) } /* the whole screen, and the bar up close */

  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html${BARQ}` }); if (SPLIT) await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 11, g: 13, b: 18, a: 1 } }) /* the bar's page is see-through: pictured over the desktop's own dark */; await nap(1200); E.stdin.write('{"t":"hello"}\n')
  check('the desktop page loads with the 3D bar on', await until('window.__bar3d?.on', 30000), logs.join('\n') + errs.slice(-500))
  await nap(3000)
  /* the stand-in host's side of the pipe: what the page asked for, and answers */
  const asks = what => asked.filter(q => q.t === 'shell.do' && q.do === what), last = what => asks(what).at(-1)
  const answer = (what, data) => { for (const q of asks(what).filter(q => !q.answered)) { q.answered = true; toPage({ t: 'shell.re', id: q.id, ok: true, data }) } }
  const ev = (e, data) => toPage({ t: 'shell.ev', ev: e, data })
  const pic = (c, l) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="14" fill="${c}"/><text x="32" y="43" font-family="Segoe UI,Arial" font-weight="700" font-size="30" text-anchor="middle" fill="#fff">${l}</text></svg>`)
  const APPS = [['Google Chrome', 'chrome', '#1a73e8', 'C'], ['Visual Studio Code', 'Code', '#0078d4', '{}'], ['Spotify', 'Spotify', '#1db954', 'S'], ['Steam', 'steam', '#1b2838', 'St'], ['Blender', 'blender', '#e87d0d', 'B'], ['Notepad', 'notepad', '#3a7bd5', 'N'], ['File manager', 'files', '#e0a526', 'F'], ['OBS Studio', 'obs64', '#302e31', 'O'], ['Discord', 'Discord', '#5865f2', 'D'], ['Photoshop', 'Photoshop', '#31a8ff', 'Ps'], ['Terminal', 'WindowsTerminal', '#2b2b2b', '$_'], ['Calculator', 'CalculatorApp', '#6b69d6', '='], ['Word', 'WINWORD', '#2b579a', 'W'], ['Excel', 'EXCEL', '#217346', 'X'], ['Godot', 'godot', '#478cbf', 'G'], ['Unreal Editor', 'UnrealEditor', '#111', 'U'], ['Paint', 'mspaint', '#d83b01', 'P'], ['Settings', 'SystemSettings', '#555', '⚙'], ['Teams', 'ms-teams', '#5059c9', 'T'], ['Outlook', 'OUTLOOK', '#0078d4', 'O'], ['Slack', 'slack', '#4a154b', 'Sl'], ['Zoom', 'Zoom', '#2d8cff', 'Z'], ['Firefox', 'firefox', '#ff7139', 'Fx'], ['GIMP', 'gimp', '#5c5543', 'Gi'], ['Krita', 'krita', '#3babff', 'K'], ['Audacity', 'audacity', '#0000cc', 'A'], ['VLC', 'vlc', '#ff8800', 'V'], ['7-Zip', '7zFM', '#333', '7'], ['Postman', 'Postman', '#ff6c37', 'Pm'], ['Figma', 'Figma', '#a259ff', 'Fi']]
  const win = (i, o = {}) => ({ hwnd: 1000 + i * 8, title: APPS[i][0], app: APPS[i][1], exe: `C:\\Apps\\${APPS[i][1]}.exe`, cls: 'Window', pid: 500 + i, minimized: false, active: false, flashing: false, icon: pic(APPS[i][2], APPS[i][3]), ...o })
  const TRAY = [['Steam', '#1b2838', 'St'], ['Discord', '#5865f2', 'D'], ['OneDrive - Personal\nUp to date', '#0364b8', '☁'], ['NVIDIA settings', '#76b900', 'N'], ['Volume: 42%', '#444', '♪'], ['Network\nConnected', '#2a6', '≋'], ['Bluetooth devices', '#0a5fd8', 'B'], ['Workstation', '#2eb886', 'W'], ['Hidden helper', '#900', 'H']]
  const trays = TRAY.map(([tip, c, l], i) => ({ key: 'w:' + (77 + i) + ':1', tip, png: pic(c, l), app: tip.split(/[ \n]/)[0], hidden: i === 8, pid: 900 + i }))
  const keysNow = () => js(`(() => { const A = document.querySelector('#ask').getBoundingClientRect(); return [...document.querySelectorAll('#shelf3d button')].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return { id: b.id || b.dataset.hwnd || '', app: b.classList.contains('app'), tray: b.classList.contains('tray'), row: b.parentNode.id, l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), inAsk: r.left >= A.left - 1 && r.right <= A.right + 1 } }) })()`)
  const keyAt = async sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height - 22 } })()`) /* the middle of the key's face */
  const mouse = async (type, x, y, button = 'none', clickCount = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'left' ? 1 : button === 'right' ? 2 : 0 })
  const click = async (sel, button = 'left', count = 1) => { const p = await keyAt(sel); if (!p) return false; await mouse('mouseMoved', p.x, p.y); for (let c = 1; c <= count; c++) { await mouse('mousePressed', p.x, p.y, button, c); await mouse('mouseReleased', p.x, p.y, button, c) } return true }
  const hoverOn = async sel => { const p = await keyAt(sel); await mouse('mouseMoved', p.x, p.y); await nap(700) }
  const away = async () => { await mouse('mouseMoved', 960, 300); await nap(500) }
  const overlaps = l => { const bar = l.filter(k => k.row === 'shelf3d'); for (let i = 1; i < bar.length; i++) if (bar[i].l < bar[i - 1].r - 1) return bar[i - 1].id + ' / ' + bar[i].id; return null }
  const peek = () => js('window.__bar3d.apps()')

  const askedPv = what => asked.filter(q => q.t === 'shell.do' && q.do === what), lastPv = what => askedPv(what).at(-1)
  const keyBox = sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom } })()`)
  const springOf = async id => (await js('window.__bar3d.springs()')).find(x => x[0] === id)
  const tipNow = () => js(`(() => { const t = document.querySelector('#tip3d'); return { pv: t.classList.contains('pv3d'), op: +getComputedStyle(t).opacity } })()`)

  // ---- the Alongside edition: never asks
  await hoverOn('#shelf3d #gear'); check('without the whole-desktop edition, resting on a key asks for no previews', !askedPv('previews.hover').length)
  await away()

  // ---- linked: four apps (two of them Notepad, which is pinned) and the tray
  await toPage({ t: 'shell', on: true, barwin: SPLIT }); await nap(300)
  const NOTE = { hwnd: 2000, title: 'Shopping list - Notepad', app: 'notepad', exe: 'C:\\Apps\\notepad.exe', cls: 'Notepad', pid: 777, minimized: false, active: false, flashing: false, icon: pic('#3a7bd5', 'N') }
  answer('windows', [win(0, { active: true }), win(1), win(2), win(5), NOTE]); answer('tray', trays); answer('pins.windows', { folder: 'C:\\Pins', pins: [{ key: 'exe:c:\\apps\\notepad.exe', name: 'Notepad', exe: 'C:\\Apps\\notepad.exe', target: 'C:\\Apps\\notepad.exe' }] }); await nap(1500)
  const p0 = await peek(); check('the pinned Notepad key holds both Notepad windows', p0.pins.length === 1 && p0.pins[0].run === 2, JSON.stringify(p0.pins))
  await shot('previews-page-linked')

  // ---- resting on an app key
  const n0 = askedPv('previews.hover').length; const t0 = Date.now()
  const kb = await keyBox('#shelf3d .k3.app[data-hwnd="1008"]'); const pK = await keyAt('#shelf3d .k3.app[data-hwnd="1008"]'); await mouse('mouseMoved', pK.x, pK.y); await nap(120)
  let h = lastPv('previews.hover')
  check('resting on an app key asks the core for its previews at once (the core does the waiting)', askedPv('previews.hover').length === n0 + 1 && h && JSON.stringify(h.hwnds) === '[1008]', JSON.stringify(h))
  check('  with the key\'s place: its width, and its face as high as it lifts', h && Math.abs(h.key.L - kb.l) < 3 && Math.abs(h.key.R - kb.r) < 3 && h.key.T < kb.t - 20 && h.key.B > h.key.T + 30, JSON.stringify({ key: h?.key, kb }))
  check('  and Less motion off', h && h.calm === false, JSON.stringify(h))
  await mouse('mouseMoved', pK.x + 3, pK.y - 4); await nap(120); check('moving over the same key asks nothing more', askedPv('previews.hover').length === n0 + 1)
  // ---- another key at once
  await hoverOn('#shelf3d .k3.app[data-hwnd="1016"]'); h = lastPv('previews.hover')
  check('another app key asks again, with its own window', askedPv('previews.hover').length === n0 + 2 && JSON.stringify(h.hwnds) === '[1016]', JSON.stringify(h))
  check('  leaving the first key said so', askedPv('previews.leave').length >= 1)
  await hoverOn('#shelf3d .k3.pin3d'); h = lastPv('previews.hover')
  check('a pinned key with two windows open asks for both', h && h.hwnds.length === 2 && h.hwnds.includes(1040) && h.hwnds.includes(2000), JSON.stringify(h))
  // ---- keys that have no previews
  const n1 = askedPv('previews.hover').length
  await hoverOn('#shelf3d #start3dkey'); await hoverOn('#shelf3d #gear')
  check('the Apps key and the bar\'s own keys ask for no previews', askedPv('previews.hover').length === n1)
  await click('#tray3dkey'); await nap(500); await hoverOn('#tray3d .k3.tray'); check('nor do tray icons', askedPv('previews.hover').length === n1)
  await click('#tray3dkey'); await nap(400); await away()

  // ---- while they show: the key stays up, its name steps aside
  await hoverOn('#shelf3d .k3.app[data-hwnd="1008"]'); await toPage({ t: 'shell.ev', ev: 'previews.shown', data: { windows: 1, ms: 352, frame: 1.2 } }); await nap(300)
  let tp = await tipNow(); check('when the core says they show, the key\'s name steps aside (the tiles carry the titles)', tp.pv && tp.op < 0.05, JSON.stringify(tp))
  await mouse('mouseMoved', pK.x, pK.y - 150); await nap(700) /* onto the previews, which are another window: the page sees the pointer leave */
  let sp = await springOf('1008'); check('the hand on the previews: the key stays lifted, as Windows keeps its button lit', sp && sp[1] > 0.7, JSON.stringify(sp))
  await shot('previews-page-held')
  await toPage({ t: 'shell.ev', ev: 'previews.closed', data: {} }); await nap(900)
  sp = await springOf('1008'); tp = await tipNow(); check('when they go, the key settles back', sp && Math.abs(sp[1]) < 0.05, JSON.stringify(sp)); check('  and the label is free to show again', !tp.pv, JSON.stringify(tp))
  // ---- hidden at once
  const hidden = () => askedPv('previews.hide').length
  let x = hidden(); await hoverOn('#shelf3d .k3.app[data-hwnd="1008"]'); await click('#shelf3d .k3.app[data-hwnd="1008"]'); await nap(200)
  check('a click on the key hides them at once (as Windows\')', hidden() === x + 1, String(hidden()))
  x = hidden(); await away(); await hoverOn('#shelf3d .k3.app[data-hwnd="1016"]'); await toPage({ t: 'shell.ev', ev: 'previews.shown', data: { windows: 1 } }); await nap(100)
  const pR = await keyAt('#shelf3d .k3.app[data-hwnd="1016"]'); await mouse('mousePressed', pR.x, pR.y, 'right', 1); await mouse('mouseReleased', pR.x, pR.y, 'right', 1); await nap(300)
  check('a right-click (the key\'s menu) hides them too', hidden() === x + 1, String(hidden()))
  await js(`document.querySelector('.menu3d .pick1:last-child')?.click()`); await nap(200); await away()
  x = hidden(); await hoverOn('#shelf3d .k3.app[data-hwnd="1000"]'); await toPage({ t: 'shell.ev', ev: 'previews.shown', data: { windows: 1 } }); await nap(100)
  await toPage({ t: 'shell.ev', ev: 'fullscreen', data: { on: true } }); await nap(300)
  check('a game taking the screen hides them', hidden() === x + 1, String(hidden()))
  const n2 = askedPv('previews.hover').length; await away(); await hoverOn('#shelf3d .k3.app[data-hwnd="1008"]')
  check('  and while it has the screen, resting on a key asks for none', askedPv('previews.hover').length === n2)
  await toPage({ t: 'shell.ev', ev: 'fullscreen', data: { on: false } }); await toPage({ t: 'shell.ev', ev: 'previews.closed', data: {} }); await nap(300); await away()
  // ---- Less motion is passed on
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await hoverOn('#shelf3d .k3.app[data-hwnd="1016"]'); h = lastPv('previews.hover')
  check('with Less motion (Windows\' reduce motion), the core is told to keep them calm', h && h.calm === true, JSON.stringify(h))
  await cdp('Emulation.setEmulatedMedia', { features: [] }); await away()

  // ---- several windows of one app share one key (Visual Studio Code: 1008, then more of its windows)
  const CODE = (i, o = {}) => win(1, { hwnd: i ? 5000 + i : 1008, title: ['Visual Studio Code', 'app.js - Workstation - Visual Studio Code', 'bar3d.css - Workstation - Visual Studio Code', 'README.md - Notes - Visual Studio Code'][i] ?? `file${i}.txt - Visual Studio Code`, ...o })
  const gsel = '#shelf3d .k3.app[data-group="exe:c:\\\\apps\\\\code.exe"]', gpeek = async () => (await peek()).groups.find(g => g.key === 'exe:c:\\apps\\code.exe')
  const keysOf = () => js(`[...document.querySelectorAll('#shelf3d>.k3.app:not(.pin3d)')].map(b => b.dataset.group)`)
  const anims = sel => js(`[...document.querySelectorAll(${JSON.stringify(sel)})].flatMap(n => n.getAnimations()).map(a => ({ kf: a.effect.getKeyframes().map(k => k.translate ?? k.scale ?? k.transform ?? k.opacity), state: a.playState }))`)
  const strip = async (name, sel, times, act) => { /* pictures of the key at these ms after act() (as near as the screen can be read): frames saved for a strip */
    const b = await keyBox(sel); const clip = { x: Math.round(b.l - 36), y: Math.round(b.t - 60), width: Math.round(b.r - b.l + 72), height: Math.round(b.b - b.t + 70), scale: 3 }, got = []; const t0 = Date.now(); await act()
    for (const t of times) { const w = t - (Date.now() - t0); if (w > 0) await nap(w); const r = await cdp('Page.captureScreenshot', { format: 'png', clip }); got.push({ at: Date.now() - t0, data: r.result.data }) }
    if (SHOTS) { fs.mkdirSync(path.join(SHOTS, 'strips'), { recursive: true }); got.forEach((g, i) => fs.writeFileSync(path.join(SHOTS, 'strips', `${name}-${String(i).padStart(2, '0')}-${g.at}ms.png`), Buffer.from(g.data, 'base64'))) }
    return got.map(g => g.at)
  }
  await away(); const before = (await keysOf()).length
  let sp0 = null; const spy = `(() => { window.__sp = []; const t0 = performance.now(); const f = () => { const s = window.__bar3d.springs().find(x => x[0] === '1008'); if (s) window.__sp.push(s[1]); if (performance.now() - t0 < 1000) requestAnimationFrame(f) }; requestAnimationFrame(f) })()`
  await js(spy)
  const at = await strip('group-join', gsel, [0, 40, 80, 120, 160, 200, 240, 300, 380, 500, 700], () => ev('win.add', CODE(1)))
  let g = await gpeek(), ks = await keysOf()
  check('a second window of an app joins its key: still one key for the app, no second one', ks.length === before && !(await js(`!!document.querySelector('#shelf3d [data-hwnd="5001"]')`)) && g?.n === 2 && JSON.stringify(g.hwnds) === '[1008,5001]', JSON.stringify({ ks, g }))
  check('  a badge says 2, one stacked edge stands out above the key', g.badge === '2' && g.stack === 1 && await js(`(() => { const b = document.querySelector(${JSON.stringify(gsel)}), i = b.querySelector('.stk3d i'), n = b.querySelector('.n3'); return +getComputedStyle(i).opacity > .99 && +getComputedStyle(n).opacity > .99 && i.getBoundingClientRect().top < b.querySelector('.stk3d').getBoundingClientRect().top - 2 })()`), JSON.stringify(g))
  check('  named for the app and how many: "Visual Studio Code · 2 windows"', g.name === 'Visual Studio Code · 2 windows', g.name)
  sp0 = await js('window.__sp'); const dip = Math.min(...sp0)
  check(`  it slid in with weight: the key dipped under it (${dip.toFixed(2)}) and sprang back`, dip < -0.05 && Math.abs(sp0.at(-1)) < 0.02, JSON.stringify(sp0.map(x => +x.toFixed(2))))
  console.log(`  frames of a window joining taken at ${at.join(', ')} ms`)
  await nap(300); check('  then nothing moves: no animation left running, no spring', !(await js(`document.getAnimations().some(a => a.playState === 'running' && a.effect?.target?.closest?.('#shelf3d'))`)) && !(await js('window.__bar3d.running()')))
  await js(`window.__an = []; const o = Element.prototype.animate; Element.prototype.animate = function (k, t) { window.__an.push({ c: this.className || this.tagName, k: JSON.stringify(k).slice(0, 160) }); return o.call(this, k, t) }`)
  ev('win.add', CODE(2)); await nap(150); let an = await js('window.__an')
  check('a third: the new edge falls onto the stack (from above, squashing as it lands) and the first edge takes the knock', an.some(a => a.c === 'fall' && /-20px/.test(a.k)) && an.filter(a => a.c === 'I' && /1.8px/.test(a.k)).length === 1, JSON.stringify(an))
  await nap(150); an = await js('window.__an'); g = await gpeek()
  check('  as it lands the count pops to 3, and two edges show', an.some(a => a.c === 'n3' && /1\.5/.test(a.k)) && g.badge === '3' && g.stack === 2, JSON.stringify({ an, g }))
  await nap(500); await shot('group-three')
  // ---- a click: its windows at once; again: the next, round and round
  const hov0 = askedPv('previews.hover').length, hid0 = askedPv('previews.hide').length, tog0 = asks('window.toggle').length
  ev('win.active', { hwnd: 5001, desk: false, owner: 5001 }); await nap(200)
  const tm = what => js(`(() => { window.__t = {}; const w = window.chrome.webview, o = w.__o ??= w.postMessage; w.postMessage = m => { if (!window.__t.sent && String(m).includes('"do":"${what}"') && (${what === 'previews.hover'} ? String(m).includes('"now":true') : true)) window.__t.sent = performance.now(); o(m) }; addEventListener('pointerup', () => { window.__t.up ??= performance.now() }, { capture: true, once: true }); return 1 })()`)
  await tm('previews.hover'); await click(gsel); await nap(200); h = lastPv('previews.hover'); const T1 = await js('window.__t')
  console.log(`  measured: release to the previews asked for ${(T1.sent - T1.up).toFixed(1)} ms`); check('  the click asks within the same frame (under 16 ms after the release)', T1.sent - T1.up < 16, JSON.stringify(T1))
  check('a click on the key with three windows shows them at once (no rest first), in the order they opened', askedPv('previews.hover').length > hov0 && h.now === true && JSON.stringify(h.hwnds) === '[1008,5001,5002]', JSON.stringify(h))
  check('  the one in front picked out on its tile', h.sel === 5001, JSON.stringify(h))
  check('  and nothing else happens: no window switched, the previews not hidden', asks('window.toggle').length === tog0 && askedPv('previews.hide').length === hid0)
  await toPage({ t: 'shell.ev', ev: 'previews.shown', data: { windows: 3, ms: 21 } }); await nap(200)
  const foc = () => asks('window.focus').map(q => q.hwnd), sels = () => askedPv('previews.select').map(q => q.hwnd), f0 = foc().length, s0 = sels().length
  await tm('window.focus'); await click(gsel); await nap(120); const T2 = await js('window.__t')
  console.log(`  measured: release to the next window asked for ${(T2.sent - T2.up).toFixed(1)} ms`); check('  clicked again, it asks within the same frame', T2.sent - T2.up < 16, JSON.stringify(T2))
  check('clicked again: the next window comes forward (after the one in front) and its tile is picked out', foc().length === f0 + 1 && foc().at(-1) === 5002 && sels().at(-1) === 5002, JSON.stringify({ f: foc(), s: sels() }))
  check('  the previews stay (the window coming forward is no reason for them to go)', askedPv('previews.hide').length === hid0 && (await js('window.__bar3d.previews()')).shown)
  await click(gsel); await nap(120); check('  again: round to the first', foc().at(-1) === 1008 && sels().at(-1) === 1008, JSON.stringify(foc()))
  await click(gsel, 'left', 2); await nap(120); check('  a quick double click goes on two (each click counts, as on Windows)', JSON.stringify(foc().slice(-2)) === '[5001,5002]', JSON.stringify(foc()))
  ev('win.active', { hwnd: 5002, desk: false, owner: 5002 }); await nap(1800)
  await click(gsel); await nap(120); check('  once Windows says which is in front, it goes on from that one', foc().at(-1) === 1008, JSON.stringify(foc()))
  await toPage({ t: 'shell.ev', ev: 'previews.closed', data: {} }); await away()
  // a window opening while they show: told at once
  await click(gsel); await nap(150); await toPage({ t: 'shell.ev', ev: 'previews.shown', data: { windows: 3 } }); await nap(100); const hv = askedPv('previews.hover').length
  ev('win.add', CODE(3)); await nap(300); h = lastPv('previews.hover')
  check('a window of the app opening while its previews show: the core is told its windows again (its tile rises in)', askedPv('previews.hover').length === hv + 1 && h.hwnds.length === 4 && h.hwnds[3] === 5003, JSON.stringify(h))
  await toPage({ t: 'shell.ev', ev: 'previews.closed', data: {} }); await away()
  // ---- middle-click: another window; right-click: Close all
  const l0 = asks('apps.launch').length; const pM = await keyAt(gsel); await mouse('mouseMoved', pM.x, pM.y); await mouse('mousePressed', pM.x, pM.y, 'middle', 1); await mouse('mouseReleased', pM.x, pM.y, 'middle', 1); await nap(200)
  check('a middle-click opens another window of the app, as its program', asks('apps.launch').length === l0 + 1 && asks('apps.launch').at(-1).path === 'C:\\Apps\\Code.exe', JSON.stringify(asks('apps.launch').at(-1)))
  g = await gpeek(); check('  and its key pulses until it comes', g.going && /opening another/.test(g.name), JSON.stringify(g))
  answer('apps.launch', { id: 'x', how: 'program', pid: 9 }); ev('win.add', CODE(4)); await nap(500); g = await gpeek()
  check('  it came: the pulse stops, the count is 5', !g.going && g.badge === '5', JSON.stringify(g))
  await away(); await click(gsel, 'right'); await nap(300)
  const mi = await js(`[...document.querySelectorAll('.menu3d .pick1 b')].map(b => b.textContent)`), mh = await js(`document.querySelector('.menu3d .mhead3d')?.textContent`)
  check('right-click: the app\'s menu with "Open another" and "Close all 5 windows" added', JSON.stringify(mi) === JSON.stringify(['Bring it forward', 'Open another', 'Close', 'Close all 5 windows', 'Pin to bar', 'Cancel']) && /Visual Studio Code/.test(mh) && /5 windows open/.test(mh), JSON.stringify({ mi, mh }))
  await shot('group-menu')
  const c0 = asks('window.close').length; await js(`[...document.querySelectorAll('.menu3d .pick1')].find(b => b.querySelector('b').textContent.startsWith('Close all')).click()`); await nap(200)
  check('  Close all asks each of its windows to close (each can still ask to save)', asks('window.close').length === c0 + 5 && JSON.stringify(asks('window.close').slice(-5).map(q => q.hwnd).sort()) === '[1008,5001,5002,5003,5004]')
  // ---- closing one at a time: the count drops with a small settle
  await js('window.__an = []'); const atc = await strip('group-close', gsel, [0, 40, 90, 150, 220, 320, 500], () => ev('win.remove', { hwnd: 5004 })); an = await js('window.__an'); g = await gpeek()
  check('one closes: the count drops to 4 with a small settle (it drops in and settles)', g.badge === '4' && an.some(a => a.c === 'n3' && /translateY\(-5px\)/.test(a.k)), JSON.stringify({ g, an }))
  for (const hw of [5003, 5002]) { ev('win.remove', { hwnd: hw }); await nap(250) } g = await gpeek()
  check('  down to 2: one edge, badge 2', g.badge === '2' && g.stack === 1, JSON.stringify(g))
  ev('win.remove', { hwnd: 5001 }); await nap(450); g = await gpeek()
  check('  down to 1: it is that window\'s key again, no badge, no edges', g.n === 1 && g.badge === '' && g.stack === 0 && g.name === 'Visual Studio Code' && await js(`(() => { const b = document.querySelector(${JSON.stringify(gsel)}); return b.dataset.hwnd === '1008' && +getComputedStyle(b.querySelector('.n3')).opacity < .05 && +getComputedStyle(b.querySelector('.stk3d i')).opacity < .05 })()`), JSON.stringify(g))
  const tg = asks('window.toggle').length; await click(gsel); await nap(150)
  check('  and a click on it acts as before (forward, or down if in front)', asks('window.toggle').length === tg + 1 && last('window.toggle').hwnd === 1008)
  console.log(`  frames of one closing taken at ${atc.join(', ')} ms`)
  // ---- how Windows groups them: the app id first, then the program
  ev('win.add', win(2, { hwnd: 1017, title: 'Spotify mini player' })); ev('win.add', { ...win(0, { hwnd: 1001, title: 'Gmail', aumid: 'Chrome._crx_gmail' }) }); ev('win.add', { hwnd: 1090, title: 'Calculator', app: 'ApplicationFrameHost', exe: 'C:\\Windows\\System32\\ApplicationFrameHost.exe', aumid: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', icon: pic('#6b69d6', '=') }); ev('win.add', { hwnd: 1098, title: 'Photos', app: 'ApplicationFrameHost', exe: 'C:\\Windows\\System32\\ApplicationFrameHost.exe', aumid: 'Microsoft.Windows.Photos_8wekyb3d8bbwe!App', icon: pic('#0078d4', 'P') }); await nap(600)
  let P = await peek(); const gOf = hw => P.groups.find(x => x.hwnds.includes(hw))
  check('two windows of one program share a key (Spotify)', gOf(1016) === gOf(1017) && gOf(1016).n === 2, JSON.stringify(P.groups))
  check('a window with an app id of its own keeps its own key (a web app of Chrome)', gOf(1001) !== gOf(1000) && gOf(1001).n === 1)
  check('two Store apps in the same frame program, with their own app ids: two keys', gOf(1090) !== gOf(1098))
  for (const hw of [1017, 1001, 1090, 1098]) ev('win.remove', { hwnd: hw }); await nap(400)
  // ---- Win+number: that key, and its windows one after another
  for (const i of [1, 2]) ev('win.add', CODE(i)); ev('win.active', { hwnd: 1000, desk: false, owner: 1000 }); await nap(700)
  P = await peek(); const slot = 1 + 1 + P.groups.findIndex(x => x.key === 'exe:c:\\apps\\code.exe') /* the Notepad pin first */
  await js(`(() => { window.__hop = []; const f = () => { const s = window.__bar3d.springs().find(x => x[0] === '1008'); if (s) window.__hop.push(s[1]); if (performance.now() - t0 < 700) requestAnimationFrame(f) }; const t0 = performance.now(); requestAnimationFrame(f) })()`)
  const fk = foc().length; ev('keys', { action: 'app:' + slot }); await nap(100); ev('keys', { action: 'app:' + slot }); await nap(100); ev('keys', { action: 'app:' + slot }); await nap(100); ev('keys', { action: 'app:' + slot }); await nap(500)
  check(`Win+${slot} goes to the app's key: the one used last first, then each press the next, round and round`, JSON.stringify(foc().slice(fk)) === JSON.stringify([5002, 1008, 5001, 5002]), JSON.stringify(foc().slice(fk)))
  check('  the key hops to say which it was', Math.max(...(await js('window.__hop'))) > 0.05, JSON.stringify(await js('window.__hop')))
  // ---- twelve windows of one app
  for (let i = 3; i < 12; i++) ev('win.add', CODE(i)); await nap(900); P = await peek(); g = P.groups.find(x => x.key === 'exe:c:\\apps\\code.exe'); const kk = await keysNow()
  check('twelve windows of one app: one key with 12 on it, two edges, the bar as before', g.n === 12 && g.badge === '12' && g.stack === 2 && (await keysOf()).length === before && !overlaps(kk), JSON.stringify({ g, n: (await keysOf()).length }))
  await away(); await nap(400); const bd = await js(`(() => { const b = document.querySelector(${JSON.stringify(gsel)}), n = b.querySelector('.n3').getBoundingClientRect(), nx = [...b.parentNode.children].slice([...b.parentNode.children].indexOf(b) + 1).find(x => x.tagName === 'BUTTON' && x.offsetParent)?.getBoundingClientRect(), f = b.querySelector('.stk3d').getBoundingClientRect(); return { w: n.width, l: n.left, r: n.right, face: f.left, faceR: f.right, next: nx?.left ?? null, nextFace: nx ? nx.left + (nx.width - f.width) / 2 : null } })()`)
  check('  the badge stays on its key, readable (not cut, not over the next key\'s face)', bd.w >= 17 && bd.w < 26 && bd.l > bd.face && bd.r > bd.faceR && (bd.nextFace == null || bd.r <= bd.nextFace + 1), JSON.stringify(bd))
  await away(); await hoverOn(gsel); h = lastPv('previews.hover'); check('  resting on it asks for all twelve', h.hwnds.length === 12, JSON.stringify(h))
  await shot('group-twelve'); await away()
  for (let i = 12; i < 100; i++) ev('win.add', CODE(i)); await nap(1200); g = (await peek()).groups.find(x => x.key === 'exe:c:\\apps\\code.exe')
  check('a hundred windows: the badge says 99+ and keeps its size', g.n === 100 && g.badge === '99+' && await js(`document.querySelector(${JSON.stringify(gsel)} + ' .n3').getBoundingClientRect().width < 30`), JSON.stringify(g))
  for (let i = 3; i < 100; i++) ev('win.remove', { hwnd: 5000 + i }); await nap(900)
  // ---- Less motion: they just change
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await nap(200); await js('window.__an = []')
  ev('win.add', CODE(3)); await nap(60); g = await gpeek(); an = await js('window.__an')
  check('Less motion: a window joining just changes the count, nothing falls or pops', g.badge === '4' && !an.length, JSON.stringify({ g, an }))
  ev('win.remove', { hwnd: 5003 }); await nap(60); g = await gpeek(); an = await js('window.__an')
  check('  nor does one closing', g.badge === '3' && !an.length, JSON.stringify({ g, an }))
  await cdp('Emulation.setEmulatedMedia', { features: [] }); await nap(200)
  for (const hw of [5001, 5002]) ev('win.remove', { hwnd: hw }); await nap(500)
  check('no errors on the page', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch {} E.stdin.end(); web.close(); await nap(800); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
