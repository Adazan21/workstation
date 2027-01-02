// Pinned apps on the 3D bar (the whole-desktop edition's taskbar; bar3d.js "pinned apps"), on the real screen: the real engine (temp data) and
// the real bar page (jarvis look, the bar's own window: &bar=1) in headless Edge with the real graphics card, muted, on a fresh profile; nothing
// opens on the person's screen. A stand-in host plays the shell core: it answers Windows' taskbar pins (pins.windows, as BarPins.cs would),
// the open windows and the tray, and sends opens, focus and flashing. Checks: the first run takes Windows' pins in their order and keeps them
// (prefs.barPins, without pictures); pinned keys stand after the Apps key; a click starts an app that isn't running and switches to one that
// is; a running pinned app has one key (lit in front, glowing when it wants you, its windows grouped); Pin to bar and Unpin from bar (the
// app key's menu, the launcher's menu) are kept; dragging moves a pin; Win+number counts pins first; many apps still fit; Less motion.
//   node tests/shell-pins-page-test.mjs           (temp folders only)
//   node tests/shell-pins-page-test.mjs --shots   (also saves pictures of each case in shots\pins-*.png)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-pins-'))), data = path.join(tmp, 'data')
for (const d of [data, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local'), path.join(tmp, 'home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' })) /* no barPins yet: the first run in the whole-desktop edition */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: path.join(tmp, 'home') }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), cdpEars = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of cdpEars) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })
const savedPins = () => { try { return JSON.parse(fs.readFileSync(path.join(data, 'prefs.json'), 'utf8')).barPins } catch { return undefined } }
try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = [], asked = []; cdpEars.add(m => { if (m.sessionId !== S) return; if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n'); else if (s[0] === 'H') asked.push(JSON.parse(s.slice(1))) } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  const until = async (f, ms = 30000) => { for (let i = 0; i < ms / 150; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  const shot = async name => { if (!SHOTS) return; const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'pins-' + name + '.png'), Buffer.from(r.result.data, 'base64'))
    const z = await cdp('Page.captureScreenshot', { format: 'png', clip: { x: 340, y: 720, width: 1240, height: 360, scale: 1.5 } }); fs.writeFileSync(path.join(SHOTS, 'pins-' + name + '-bar.png'), Buffer.from(z.result.data, 'base64')) } /* the whole screen, and the bar up close */
  const open = async () => { await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html?s=0&n=1&bar=1` }); await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 11, g: 13, b: 18, a: 1 } }); await nap(1200); E.stdin.write('{"t":"hello"}\n') }
  await open()
  check('the bar page loads with the 3D bar on', await until('window.__bar3d?.on', 30000), logs.join('\n') + errs.slice(-500))
  await nap(2500)
  /* the stand-in host's side of the pipe */
  const asks = what => asked.filter(q => q.t === 'shell.do' && q.do === what), last = what => asks(what).at(-1)
  const answer = (what, data, ok = true) => { for (const q of asks(what).filter(q => !q.answered)) { q.answered = true; toPage(ok ? { t: 'shell.re', id: q.id, ok: true, data } : { t: 'shell.re', id: q.id, ok: false, error: data }) } }
  const ev = (e, data) => toPage({ t: 'shell.ev', ev: e, data })
  const pic = (c, l) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="14" fill="${c}"/><text x="32" y="43" font-family="Segoe UI,Arial" font-weight="700" font-size="30" text-anchor="middle" fill="#fff">${l}</text></svg>`)
  const PF = 'C:\\Users\\you\\AppData\\Roaming\\Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar\\', LOCAL = 'C:\\Users\\you\\AppData\\Local\\'
  /* what BarPins.cs answers for the pins on this PC's own taskbar (the same shapes, made-up paths), in Windows' order */
  const WPINS = [
    { key: 'app:MSEdge', name: 'Microsoft Edge', app: 'MSEdge', link: PF + 'Microsoft Edge.lnk', target: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', args: '--profile-directory=Default', aumid: 'MSEdge', exe: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', under: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\', icon: pic('#0f7bd8', 'e') },
    { key: 'files', name: 'Files', app: 'Microsoft.Windows.Explorer', link: PF + 'File Explorer.lnk', target: '::{52205FD8-5DFB-447D-801A-D0B52F2E83E1}', aumid: 'Microsoft.Windows.Explorer', special: 'files' },
    { key: 'app:steam', name: 'Steam', app: 'steam', link: PF + 'Steam Client Bootstrapper.lnk', target: 'C:\\Program Files (x86)\\Steam\\steam.exe', aumid: 'Valve.Steam.Client', exe: 'C:\\Program Files (x86)\\Steam\\steam.exe', under: 'C:\\Program Files (x86)\\Steam\\', icon: pic('#1b2838', 'St') },
    { key: 'app:com.squirrel.Discord.Discord', name: 'Discord', app: 'com.squirrel.Discord.Discord', link: PF + 'Discord.lnk', target: LOCAL + 'Discord\\Update.exe', args: '--processStart Discord.exe', aumid: 'com.squirrel.Discord.Discord', exe: LOCAL + 'Discord\\Update.exe', exeName: 'Discord.exe', under: LOCAL + 'Discord\\', icon: pic('#5865f2', 'D') },
    { key: 'app:Brave', name: 'Brave', app: 'Brave', link: PF + 'Brave.lnk', target: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', aumid: 'Brave', exe: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', under: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\', icon: pic('#fb542b', 'B') },
    { key: 'app:taskmgr', name: 'Task Manager', app: 'taskmgr', link: PF + 'Windows Task Manager.lnk', target: 'C:\\Windows\\System32\\taskmgr.exe', exe: 'C:\\Windows\\System32\\taskmgr.exe', icon: pic('#2a7d4f', 'TM') },
  ]
  const W = (hwnd, title, exe, o = {}) => ({ hwnd, title, app: exe ? exe.split('\\').pop().replace(/\.exe$/i, '') : 'Files', exe, cls: 'Window', pid: hwnd / 8, minimized: false, active: false, flashing: false, icon: pic('#444', title[0]), ...o })
  const EDGE = W(2000, 'New tab - Microsoft Edge', WPINS[0].exe, { aumid: 'MSEdge', active: true }), DISC = W(2008, '#general - Discord', LOCAL + 'Discord\\app-1.0.9175\\Discord.exe', { aumid: 'com.squirrel.Discord.Discord' })
  const BR1 = W(2016, 'Brave - Search', WPINS[4].exe), BR2 = W(2024, 'YouTube - Brave', WPINS[4].exe), NOTE = W(2032, 'notes.txt - Notepad', 'C:\\Windows\\System32\\notepad.exe', { icon: pic('#3a7bd5', 'N') })
  const EDGEAPP = W(2040, 'Outlook (PWA)', WPINS[0].exe, { aumid: 'MSEdge._crx_pkooggnaalmfkidjmlhoelhdllpphaga' }), FILESW = W(2048, 'Downloads - Files', '', { app: 'Files' })
  const keysNow = () => js(`(() => { const A = document.querySelector('#ask').getBoundingClientRect(); return [...document.querySelectorAll('#shelf3d button')].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return { id: b.id || (b.dataset.pin ? 'pin:' + b.dataset.pin : b.dataset.hwnd || ''), row: b.parentNode.id, l: Math.round(r.left), r: Math.round(r.right), inAsk: r.left >= A.left - 1 && r.right <= A.right + 1 } }) })()`)
  const overlaps = l => { const bar = l.filter(k => k.row === 'shelf3d'); for (let i = 1; i < bar.length; i++) if (bar[i].l < bar[i - 1].r - 1) return bar[i - 1].id + ' / ' + bar[i].id; return null }
  const sel = key => `#shelf3d .k3.pin3d[data-pin=${JSON.stringify(key)}]`
  const keyAt = async s => js(`(() => { const b = document.querySelector(${JSON.stringify(s)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height - 22 } })()`)
  const mouse = async (type, x, y, button = 'none', clickCount = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'left' ? 1 : button === 'right' ? 2 : 0 })
  const click = async (s, button = 'left') => { const p = await keyAt(s); if (!p) return false; await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, button, 1); await mouse('mouseReleased', p.x, p.y, button, 1); return true }
  const hoverOn = async s => { const p = await keyAt(s); await mouse('mouseMoved', p.x, p.y); await nap(700) }
  const away = async () => { await mouse('mouseMoved', 960, 300); await nap(500) }
  const peek = () => js('window.__bar3d.apps()')
  const menuItems = () => js(`(() => { const m = document.querySelector('.menu3d'); return m ? { name: m.querySelector('.mhead3d b')?.textContent, items: [...m.querySelectorAll('.pick1 b')].map(b => b.textContent), inside: (r => r.left >= 0 && r.right <= innerWidth && r.top >= 0)(m.getBoundingClientRect()) } : null })()`)
  const pickMenu = t => js(`(() => { const b = [...document.querySelectorAll('.menu3d .pick1')].find(b => b.querySelector('b').textContent === ${JSON.stringify(t)}); if (b) b.click(); return !!b })()`)
  const esc = () => cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  const order = async () => (await peek()).pins.map(p => p.key)

  // ---- first run: Windows' own taskbar pins
  check('before the whole-desktop edition, nothing about pins is asked', !asks('pins.windows').length)
  await toPage({ t: 'shell', on: true, barwin: true, apps: true }); await nap(400)
  check('linked for the first time, the bar asks for Windows\' taskbar pins (once)', asks('pins.windows').length === 1, JSON.stringify(asked.slice(-5)))
  answer('windows', []); answer('tray', []); answer('pins.windows', { folder: PF, pins: WPINS }); await nap(1200)
  let p = await peek(), k = await keysNow()
  check('the six pinned apps stand on the bar, in Windows\' order', JSON.stringify(p.pins.map(x => x.name)) === JSON.stringify(['Microsoft Edge', 'Files', 'Steam', 'Discord', 'Brave', 'Task Manager']) && p.pins.every(x => x.where === 'bar' && !x.run), JSON.stringify(p.pins))
  check('first after the Apps key, before any open app, in the same key style', await js(`(() => { const c = [...document.querySelector('#shelf3d').children], s = c.indexOf(document.querySelector('#start3dkey')), f = c.findIndex(n => n.classList?.contains('pin3d')); return f === s + 1 && c.filter(n => n.classList?.contains('pin3d')).every(b => b.classList.contains('k3') && b.classList.contains('app')) })()`))
  check('each is drawn, with its app\'s picture (Files its own folder)', await js(`[...document.querySelectorAll('#shelf3d .k3.pin3d')].every(b => !b.classList.contains('noimg') && getComputedStyle(b, '::after').backgroundImage.startsWith('url(') && getComputedStyle(b).opacity === '1' && getComputedStyle(b).visibility === 'visible')`))
  check('none is lit or shows the running light while nothing runs', await js(`[...document.querySelectorAll('#shelf3d .k3.pin3d')].every(b => !b.hasAttribute('data-on') && +getComputedStyle(b.querySelector('.run3d')).opacity === 0)`))
  check('every key stands inside the bar, none on another', k.every(x => x.inAsk) && !overlaps(k), JSON.stringify(k))
  await nap(600); let kept = savedPins()
  check('they are kept with the settings (prefs.barPins), in order, without pictures', Array.isArray(kept) && kept.length === 6 && kept[3].key === 'app:com.squirrel.Discord.Discord' && kept[3].exeName === 'Discord.exe' && !JSON.stringify(kept).includes('data:image'), JSON.stringify(kept)?.slice(0, 300))
  await shot('01-six-pins')

  // ---- the same feel as the bar's own keys
  await hoverOn(sel('app:com.squirrel.Discord.Discord')); let sp = await js('window.__bar3d.springs()'), tip = await js(`document.querySelector('#tip3d').textContent`)
  const lift = id => sp.find(x => x[0] === id)?.[1] ?? 0
  check('under the hand a pinned key lifts and stands up, its neighbours a little', lift('pin:app:com.squirrel.Discord.Discord') > .8 && lift('pin:app:steam') > .2 && lift('pin:app:Brave') > .2, JSON.stringify(sp))
  check('and its name shows above it', tip === 'Discord' && await js(`+getComputedStyle(document.querySelector('#tip3d')).opacity > .9`), tip)
  await shot('02-hover-pin'); await away()

  // ---- not running: a click starts it
  await js(`(() => { window.__t = {}; const w = window.chrome.webview, o = w.postMessage; w.postMessage = m => { if (!window.__t.sent && String(m).includes('"apps.launch"')) window.__t.sent = performance.now(); o(m) }; addEventListener('pointerup', () => { window.__t.up ??= performance.now() }, true); const b = document.querySelector(${JSON.stringify(sel('app:steam'))}); new MutationObserver(() => { if (b.classList.contains('going')) window.__t.lit ??= performance.now() }).observe(b, { attributes: true, attributeFilter: ['class'] }) })()`)
  let n0 = asks('apps.launch').length; await click(sel('app:steam')); await nap(300)
  const T = await js('window.__t'); console.log(`  measured: release to start request ${(T.sent - T.up).toFixed(1)} ms, release to the starting pulse ${(T.lit - T.up).toFixed(1)} ms`)
  check('a click starts it within one frame (the request and the starting pulse under 16 ms after the release)', T.sent - T.up < 16 && T.lit - T.up < 16, JSON.stringify(T))
  check('a click on a pinned app that isn\'t running starts it from its own shortcut', asks('apps.launch').length === n0 + 1 && last('apps.launch').path === WPINS[2].link && !asks('window.toggle').length, JSON.stringify(last('apps.launch')))
  check('while it starts, its name says so', /starting/.test((await peek()).pins[2].name))
  check('and it pulses: a ring of light leaves its rim and the floor light breathes, until its window shows', await js(`(() => { const b = document.querySelector(${JSON.stringify(sel('app:steam'))}); return getComputedStyle(b.querySelector('.halo3d')).animationName === 'halo3d' && getComputedStyle(b.querySelector('.run3d')).animationName === 'run3dgo' })()`))
  answer('apps.launch', { id: 'steam', how: 'shortcut', pid: 4242 })
  await click(sel('files')); await nap(300)
  check('the File Explorer pin opens Workstation\'s Files, never Explorer', asked.some(q => q.t === 'app.open' && q.app === 'files') && asks('apps.launch').length === n0 + 1, JSON.stringify(asked.slice(-3)))

  // ---- running: one key, lit, grouped
  ev('win.add', DISC); ev('win.add', BR1); ev('win.add', BR2); ev('win.add', NOTE); ev('win.add', EDGE); ev('win.active', { hwnd: EDGE.hwnd, desk: false, owner: EDGE.hwnd }); await nap(700)
  p = await peek(); k = await keysNow(); const pin = key => p.pins.find(x => x.key === key)
  check('three pinned apps running: each has its one pinned key, no extra open-app key', pin('app:MSEdge').run === 1 && pin('app:com.squirrel.Discord.Discord').run === 1 && pin('app:Brave').run === 2 && p.apps.filter(a => a.where === 'pin').length === 4 && !(await js(`[...document.querySelectorAll('#shelf3d .k3.app[data-hwnd]')].some(b => ['2000', '2008', '2016', '2024'].includes(b.dataset.hwnd))`)), JSON.stringify(p))
  check('Discord\'s real program (in its version folder, started by its launcher) is known as the Discord pin', pin('app:com.squirrel.Discord.Discord').wins[0] === DISC.hwnd)
  check('an app that isn\'t pinned keeps its own key, after the pinned ones', p.apps.find(a => a.hwnd === NOTE.hwnd).where === 'bar' && await js(`(() => { const c = [...document.querySelector('#shelf3d').children]; return c.indexOf(document.querySelector('#shelf3d [data-hwnd="2032"]')) > c.indexOf(document.querySelector(${JSON.stringify(sel('app:taskmgr'))})) })()`))
  check('the app in front is lit; the others show the running light', pin('app:MSEdge').on && !pin('app:Brave').on && await js(`+getComputedStyle(document.querySelector(${JSON.stringify(sel('app:Brave') + ' .run3d')})).opacity > .6 && +getComputedStyle(document.querySelector(${JSON.stringify(sel('app:taskmgr') + ' .run3d')})).opacity === 0`))
  check('a running pinned app is named as its window, and says how many', pin('app:MSEdge').name === 'New tab - Microsoft Edge' && /· 2 windows$/.test(pin('app:Brave').name), JSON.stringify(p.pins.map(x => x.name)))
  check('still inside the bar, none on another', k.every(x => x.inAsk) && !overlaps(k), JSON.stringify(k))
  await hoverOn(sel('app:Brave')); await shot('03-three-running'); await away()

  // ---- running: a click switches
  n0 = asks('window.toggle').length; await click(sel('app:MSEdge')); await nap(200)
  check('a click on the running pinned app in front asks the core to put it down (window.toggle decides)', asks('window.toggle').length === n0 + 1 && last('window.toggle').hwnd === EDGE.hwnd, JSON.stringify(last('window.toggle')))
  ev('win.active', { hwnd: BR2.hwnd, desk: false, owner: BR2.hwnd }); ev('win.active', { hwnd: EDGE.hwnd, desk: false, owner: EDGE.hwnd }); await nap(300)
  p = await peek(); check('a pinned key with two windows: a badge says 2, one stacked edge', pin('app:Brave').badge === '2' && pin('app:Brave').stack === 1, JSON.stringify(pin('app:Brave')))
  n0 = asks('apps.launch').length; let t0 = asks('window.toggle').length, f0 = asks('window.focus').length; await click(sel('app:Brave')); await nap(200); let hv = asks('previews.hover').at(-1)
  check('with several windows, a click shows them at once (the previews), switches nothing and starts nothing', hv?.now === true && JSON.stringify(hv.hwnds) === JSON.stringify([BR1.hwnd, BR2.hwnd]) && asks('window.toggle').length === t0 && asks('window.focus').length === f0 && asks('apps.launch').length === n0, JSON.stringify(hv))
  toPage({ t: 'shell.ev', ev: 'previews.shown', data: { windows: 2 } }); await nap(150); await click(sel('app:Brave')); await nap(200)
  check('  clicked again, none of them in front: the one used last comes forward, its tile picked out', asks('window.focus').length === f0 + 1 && asks('window.focus').at(-1).hwnd === BR2.hwnd && asks('previews.select').at(-1)?.hwnd === BR2.hwnd, JSON.stringify(asks('window.focus').at(-1)))
  await click(sel('app:Brave')); await nap(200); check('  and again: the other', asks('window.focus').at(-1).hwnd === BR1.hwnd, JSON.stringify(asks('window.focus').at(-1)))
  toPage({ t: 'shell.ev', ev: 'previews.closed', data: {} }); await away()
  const pMid = await keyAt(sel('app:Brave')); await mouse('mouseMoved', pMid.x, pMid.y); await mouse('mousePressed', pMid.x, pMid.y, 'middle', 1); await mouse('mouseReleased', pMid.x, pMid.y, 'middle', 1); await nap(200)
  check('a middle-click on a pinned key opens another window, from its shortcut', asks('apps.launch').length === n0 + 1 && asks('apps.launch').at(-1).path === WPINS[4].link, JSON.stringify(asks('apps.launch').at(-1)))
  answer('apps.launch', { id: 'brave', how: 'shortcut', pid: 4343 }); await away()
  ev('win.active', { hwnd: BR2.hwnd, desk: false, owner: BR2.hwnd }); await nap(300); p = await peek()
  check('it is lit once in front, and the other goes dark', pin('app:Brave').on && !pin('app:MSEdge').on)
  ev('win.add', EDGEAPP); ev('win.add', FILESW); await nap(400); p = await peek()
  check('a web app the browser opened as its own app keeps its own key; a Files window joins the Files pin', p.apps.find(a => a.hwnd === EDGEAPP.hwnd).where === 'bar' && pin('files').run === 1, JSON.stringify(p.apps))
  ev('win.remove', { hwnd: EDGEAPP.hwnd }); ev('win.remove', { hwnd: FILESW.hwnd }); await nap(300)
  ev('win.flash', { ...DISC, flashing: true }); await nap(400); p = await peek()
  check('a pinned app\'s window asking for attention makes its pinned key glow, and its label says so', pin('app:com.squirrel.Discord.Discord').flash && / · wants you$/.test(pin('app:com.squirrel.Discord.Discord').name) && await js(`getComputedStyle(document.querySelector(${JSON.stringify(sel('app:com.squirrel.Discord.Discord') + ' .glow3d')})).display === 'block'`))
  await nap(500); await shot('04-flashing-pin')
  ev('win.active', { hwnd: DISC.hwnd, desk: false, owner: DISC.hwnd }); await nap(300); p = await peek()
  check('until it is looked at', !pin('app:com.squirrel.Discord.Discord').flash && pin('app:com.squirrel.Discord.Discord').on)
  ev('win.remove', { hwnd: BR1.hwnd }); await nap(300); p = await peek()
  check('a window closing leaves the pinned key with its others', pin('app:Brave').run === 1 && pin('app:Brave').where === 'bar')

  // ---- right-click: Unpin from bar; Pin to bar
  await click(sel('app:com.squirrel.Discord.Discord'), 'right'); await nap(300); let m = await menuItems()
  check('right-click on a running pinned app: its name and every choice as a button, Unpin from bar among them', m?.name === 'Discord' && JSON.stringify(m.items) === JSON.stringify(['Minimise', 'Open another', 'Close', 'Unpin from bar', 'Cancel']) && m.inside, JSON.stringify(m))
  await shot('05-pin-menu')
  await pickMenu('Unpin from bar'); await nap(60)
  check('unpinned, its key sinks into the bar (an animation, not a jump)', await js(`document.getAnimations().some(a => a.effect?.target?.dataset?.pin === 'app:com.squirrel.Discord.Discord')`))
  await nap(330); check('then the keys after it slide over to close the gap', await js(`document.getAnimations().some(a => a.effect?.target?.closest?.('#shelf3d') && a.effect.getKeyframes().some(k => k.translate && k.translate !== '0px 0px' && k.translate !== '0px'))`)); await nap(400); p = await peek(); kept = savedPins()
  check('Unpin from bar takes its key off, and its open window gets its own key back', !p.pins.some(x => x.key === 'app:com.squirrel.Discord.Discord') && p.apps.find(a => a.hwnd === DISC.hwnd).where === 'bar', JSON.stringify(p))
  check('and the bar\'s pins are kept without it', kept?.length === 5 && !kept.some(x => x.key === 'app:com.squirrel.Discord.Discord'), JSON.stringify(kept?.map(x => x.key)))
  await click('#shelf3d .k3.app[data-hwnd="2008"]', 'right'); await nap(300); m = await menuItems()
  check('an open app\'s menu offers Pin to bar', m?.items.includes('Pin to bar'), JSON.stringify(m))
  await pickMenu('Pin to bar'); await nap(300)
  check('Pin to bar asks the core for the app\'s pin by its program and app id', last('pins.make')?.exe === DISC.exe && last('pins.make').aumid === DISC.aumid, JSON.stringify(last('pins.make')))
  await js(`(() => { const d = []; let l = performance.now(); const f = t => { d.push(t - l); l = t; if (d.length < 40) requestAnimationFrame(f); else window.__fr = d }; window.__fr = null; requestAnimationFrame(f) })()`)
  answer('pins.make', WPINS[3]); await nap(60)
  check('pinned, its key grows up from the bar', await js(`document.getAnimations().some(a => a.effect?.target?.dataset?.pin === 'app:com.squirrel.Discord.Discord' && +a.effect.getKeyframes()[0].opacity === 0)`)); await nap(640); const fr = (await until('window.__fr', 3000)).slice(1).sort((x, y) => x - y), p95 = fr[Math.floor(fr.length * .95)]
  console.log(`  measured: frames while the keys make room: median ${fr[fr.length >> 1].toFixed(1)} ms, 95th ${p95.toFixed(1)} ms`)
  check('the keys make room smoothly (95% of frames under 20 ms: 50+ frames a second, headless)', p95 < 20, JSON.stringify(fr.map(x => +x.toFixed(1))))
  p = await peek(); kept = savedPins()
  check('it is pinned again, at the end, as the running app\'s one key', p.pins.at(-1).key === 'app:com.squirrel.Discord.Discord' && p.pins.at(-1).run === 1 && p.apps.find(a => a.hwnd === DISC.hwnd).where === 'pin' && kept?.length === 6 && kept.at(-1).key === 'app:com.squirrel.Discord.Discord', JSON.stringify(p.pins.map(x => x.key)))
  await click(sel('app:taskmgr'), 'right'); await nap(300); m = await menuItems()
  check('a pinned app that isn\'t running: Open, Unpin from bar, Cancel', JSON.stringify(m?.items) === JSON.stringify(['Open', 'Unpin from bar', 'Cancel']), JSON.stringify(m))
  await esc(); await nap(200); check('Escape closes it without doing anything', !(await menuItems()) && (await peek()).pins.length === 6)

  // ---- Win+number: pinned keys first, then the open apps
  n0 = asks('window.toggle').length; ev('keys', { action: 'app:1' }); await nap(200)
  check('Win+1 is the first pinned key (Edge, running: switches to it)', last('window.toggle').hwnd === EDGE.hwnd && asks('window.toggle').length === n0 + 1)
  const opens = asked.filter(q => q.t === 'app.open').length; ev('keys', { action: 'app:2' }); await nap(200)
  check('Win+2 is the second (Files, not running: it opens)', asked.filter(q => q.t === 'app.open').length === opens + 1)
  ev('keys', { action: 'app:7' }); await nap(200)
  check('Win+7 is the first open app that isn\'t pinned, after the six pins', last('window.toggle').hwnd === NOTE.hwnd, JSON.stringify(last('window.toggle')))

  // ---- the launcher's Pin to bar
  ev('keys', { action: 'launcher' }); await nap(400)
  const CALC = { id: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', name: 'Calculator', kind: 'store', special: 'calc', folder: '' }, VLC = { id: '{6D809377-6AF0-444B-8957-A3773F02200E}\\VideoLAN\\VLC\\vlc.exe', name: 'VLC media player', kind: 'desktop', target: 'C:\\Program Files\\VideoLAN\\VLC\\vlc.exe', folder: 'VideoLAN' }
  answer('apps.list', { ready: true, apps: [CALC, VLC, { id: 'Microsoft.Windows.Explorer', name: 'File Explorer', kind: 'desktop', special: 'files', folder: '' }] }); await nap(500)
  check('the launcher is open with its apps', await until(`window.__launcher?.open === 'launcher' && window.__launcher.apps() === 3`, 4000))
  await js(`[...document.querySelectorAll('#launcher .lrow')].find(r => r.querySelector('b').textContent === 'VLC media player').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 900, clientY: 500 }))`); await nap(300)
  m = await js(`[...document.querySelectorAll('.lmenu .pick1 b')].map(b => b.textContent)`)
  check('the launcher\'s menu for an app: Open, its home-screen Pin, and Pin to bar', JSON.stringify(m) === JSON.stringify(['Open', 'Pin', 'Pin to bar', 'Cancel']), JSON.stringify(m))
  await js(`[...document.querySelectorAll('.lmenu .pick1')].find(b => b.querySelector('b').textContent === 'Pin to bar').click()`); await nap(300)
  check('Pin to bar there asks the core for that app\'s pin', last('pins.make')?.app === VLC.id, JSON.stringify(last('pins.make')))
  answer('pins.make', { key: 'app:' + VLC.id, name: 'VLC media player', app: VLC.id, target: VLC.target, exe: VLC.target, under: 'C:\\Program Files\\VideoLAN\\VLC\\', icon: pic('#ff8800', 'V') }); await nap(600); p = await peek()
  check('and it stands on the bar as the last pin, and is kept', p.pins.at(-1).key === 'app:' + VLC.id && savedPins()?.length === 7)
  await js(`[...document.querySelectorAll('#launcher .lrow')].find(r => r.querySelector('b').textContent === 'VLC media player').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 900, clientY: 500 }))`); await nap(300)
  check('the launcher\'s menu then says Unpin from bar', (await js(`[...document.querySelectorAll('.lmenu .pick1 b')].map(b => b.textContent)`)).includes('Unpin from bar'))
  await esc(); await nap(150); await esc(); await nap(300)
  n0 = asks('apps.launch').length; await click(sel('app:' + VLC.id)); await nap(400)
  check('a pin made from the launcher (no shortcut of its own) starts the launcher\'s way, by its app id', asks('apps.launch').length === n0 + 1 && last('apps.launch').app === VLC.id, JSON.stringify(last('apps.launch')))
  answer('apps.launch', { id: VLC.id, how: 'shortcut', pid: 99 })

  // ---- dragging a pin along the bar
  const before = await order(), a0 = await keyAt(sel(before[2])), a1 = await keyAt(sel(before[3])); n0 = asks('apps.launch').length + asks('window.toggle').length
  await mouse('mouseMoved', a0.x, a0.y); await mouse('mousePressed', a0.x, a0.y, 'left', 1); for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', a0.x + (a1.x - a0.x + 16) * i / 8, a0.y, 'left'); await nap(30) } await mouse('mouseReleased', a1.x + 16, a0.y, 'left', 1); await nap(500)
  const after = await order(); kept = savedPins()
  check('dragging a pinned key past its neighbour moves it there, and the new order is kept', after[2] === before[3] && after[3] === before[2] && kept?.[3]?.key === before[2], JSON.stringify({ before, after }))
  check('a drag is not a click', asks('apps.launch').length + asks('window.toggle').length === n0)

  // ---- many apps: pins count toward what fits
  const APPS = Array.from({ length: 30 }, (_, i) => W(3000 + i * 8, 'App number ' + (i + 1), `C:\\Apps\\app${i}.exe`, { icon: pic(`hsl(${i * 37} 60% 45%)`, String(i + 1)) }))
  const many = async l => { await toPage({ t: 'shell', on: true, barwin: true, apps: true }); await nap(300); answer('windows', l); answer('tray', []); await nap(1000); return [await peek(), await keysNow()] }
  ;[p, k] = await many([EDGE, DISC, BR2, NOTE, ...APPS.slice(0, 14)])
  check('7 pins and 15 open apps that aren\'t pinned: the pins stay on the bar, the keys get smaller, what doesn\'t fit waits behind "more"', p.pins.every(x => x.where === 'bar') && p.tight && p.apps.filter(a => a.where === 'bar').length + p.more === 15 && p.apps.filter(a => a.where === 'pin').length === 3, JSON.stringify({ tight: p.tight, more: p.more, bar: p.apps.filter(a => a.where === 'bar').length }))
  check('still inside the bar, none on another', k.every(x => x.inAsk) && !overlaps(k), JSON.stringify(k.filter(x => !x.inAsk)))
  await hoverOn(sel('app:Brave')); await shot('06-fifteen-open-apps'); await away()
  if (p.more) { await click('#more3dkey'); await nap(500); await shot('06b-fifteen-open-apps-more'); await click('#more3dkey'); await nap(300) }
  ;[p, k] = await many([EDGE, DISC, BR2, NOTE, ...APPS])
  check('with 31, the pins still stay on the bar, the rest wait behind "more"', p.pins.every(x => x.where === 'bar') && p.more > 0 && p.apps.filter(a => a.where === 'bar').length + p.more === 31, JSON.stringify({ more: p.more, bar: p.apps.filter(a => a.where === 'bar').length }))
  check('still inside the bar, none on another', k.every(x => x.inAsk) && !overlaps(k), JSON.stringify(k.filter(x => !x.inAsk)))
  ev('keys', { action: 'app:8' }); await nap(200)
  check('Win+8 (after the seven pins) is the first open app that isn\'t pinned', last('window.toggle').hwnd === NOTE.hwnd, JSON.stringify(last('window.toggle')))
  await shot('07-thirty-open-apps')
  await many([EDGE, DISC, BR2, NOTE])

  // ---- Less motion
  const flipCalm = () => js(`(() => { const g = document.querySelector('#gear'); if (document.querySelector('#settings').hidden) g.click(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'Look')?.click(); const l = [...document.querySelectorAll('#settings label.set')].find(x => x.querySelector('b')?.textContent === 'Less motion'); if (!l) return null; l.querySelector('input').click(); const on = l.querySelector('input').checked; g.click(); return on })()`)
  check('Less motion switched on in Settings reaches the page', await flipCalm() === true && await until(`document.body.classList.contains('still')`, 3000)); await away(); await hoverOn(sel('app:steam')); sp = await js('window.__bar3d.springs()')
  check('Less motion: a pinned key doesn\'t lift; it only lights and shows its name', sp.every(x => x[1] === 0) && await js(`document.querySelector(${JSON.stringify(sel('app:steam'))}).hasAttribute('data-hot') && document.querySelector('#tip3d').textContent === 'Steam'`) && !(await js('window.__bar3d.running()')))
  await click(sel('app:taskmgr')); await nap(100)
  check('Less motion: a starting pinned app only lights its floor light, with no ring or breathing', await js(`(() => { const b = document.querySelector(${JSON.stringify(sel('app:taskmgr'))}); return b.classList.contains('going') && getComputedStyle(b.querySelector('.halo3d')).display === 'none' && getComputedStyle(b.querySelector('.run3d')).animationName === 'none' && +getComputedStyle(b.querySelector('.run3d')).opacity > .5 })()`))
  check('and nothing slides or grows: no animations on the bar at all', !(await js(`document.getAnimations().some(a => a.effect?.target?.closest?.('#shelf3d'))`)))
  answer('apps.launch', { id: 'taskmgr', how: 'shortcut', pid: 7 })
  await shot('08-less-motion'); await away(); check('and switched off again', await flipCalm() === false)

  // ---- the desktop's page changed them; then a fresh start keeps them
  const five = savedPins().slice(0, 5); await toPage({ t: 'prefs.sync', prefs: { barPins: five } }); await nap(500)
  check('pins changed on the desktop\'s page reach the bar', (await peek()).pins.length === 5)
  E.stdin.write(JSON.stringify({ t: 'prefs', prefs: { barPins: five } }) + '\n'); await nap(400)
  asked.length = 0; await open(); await until('window.__bar3d?.on', 30000); await nap(2000)
  await toPage({ t: 'shell', on: true, barwin: true, apps: true }); await nap(600); answer('windows', []); answer('tray', []); await nap(800)
  p = await peek()
  check('started again, the kept pins are there at once and Windows\' pins are not asked for again', p.pins.length === 5 && !asks('pins.windows').length, JSON.stringify({ pins: p.pins.length, asked: asks('pins.windows').length }))
  check('their pictures are asked for (the launcher\'s for its apps, the shortcut\'s otherwise)', asks('apps.icon').length >= 4, JSON.stringify(asked.filter(q => q.do).map(q => q.do)))
  answer('apps.icon', { png: pic('#777', '?') }); await nap(500)
  await js('window.__bar3d.hide(true)'); await nap(1000)
  check('hiding the bar (its drop-down key) takes the pinned keys away with it', await js(`document.body.classList.contains('barhide') && [...document.querySelectorAll('#shelf3d .k3.pin3d')].every(b => b.getBoundingClientRect().top > innerHeight - 4 || +getComputedStyle(document.querySelector('#bar')).opacity === 0)`))
  await js('window.__bar3d.hide(false)'); await nap(1000)
  check('and brings them back with it', await js(`!document.body.classList.contains('barhide') && [...document.querySelectorAll('#shelf3d .k3.pin3d')].every(b => b.getBoundingClientRect().bottom < innerHeight)`))
  await shot('09-after-merge-with-hide-key')
  check('no errors on the page', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch {} E.stdin.end(); web.close(); await nap(800); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
