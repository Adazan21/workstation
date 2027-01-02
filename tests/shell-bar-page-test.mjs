// The 3D bar as the Windows taskbar (whole-desktop edition), on the real screen: the real engine (temp data) and the real page (jarvis look)
// in headless Edge with the real graphics card, muted, on a fresh profile; nothing opens on the person's screen. A stand-in host plays the
// shell core's side: it says the desktop is the whole desktop, answers the open-windows and tray lists, and sends opens, closes, focus and
// flashing as the core would. Checks: app keys and the tray key appear beside the bar's own keys only in the whole-desktop edition, clicks
// send the right requests, keys go away with their window, a flashing app glows until it is looked at, and 15+ apps still fit.
//   node tests/shell-bar-page-test.mjs           (temp folders only)
//   node tests/shell-bar-page-test.mjs --shots   (also saves pictures of each case in shots\)
//   node tests/shell-bar-page-test.mjs --link    (only the host's side of the pipe, against a test copy of the shell core)
// Set WS_SHELL_TEST_ID (as for tests/shell-core-test.mjs) so the test copy of the core has names of its own.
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
if (!LINK) try {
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

  // ---- the Alongside edition: nothing new at all
  check('without the whole-desktop edition there are no app or tray keys', await js(`!document.querySelector('#shelf3d .k3, #shelf3d .sep3d') && !window.__bar3d.apps().shell`))
  check('and the page asks the shell for nothing', !asked.some(q => q.t === 'shell.do'))

  // ---- the whole-desktop edition: linked, three apps and the tray
  await toPage({ t: 'shell', on: true, barwin: SPLIT }); await nap(300)
  check('linked, the page asks for the open windows and the tray icons', asks('windows').length === 1 && asks('tray').length === 1, JSON.stringify(asked.slice(-4)))
  answer('windows', [win(0, { active: true }), win(1), win(2)]); answer('tray', trays); await nap(900)
  let p = await peek(), k = await keysNow()
  check('three app keys appear on the bar beside its own keys', p.apps.length === 3 && p.apps.every(a => a.where === 'bar') && k.filter(x => x.app && x.row === 'shelf3d').length === 3, JSON.stringify(p))
  check('after the bar\'s own keys, with a line between', await js(`(() => { const c = [...document.querySelector('#shelf3d').children]; const s = c.findIndex(n => n.classList.contains('sep3d')); return s > c.indexOf(document.querySelector('#gear')) && c.findIndex(n => n.classList?.contains('app')) > s && !c[s].hidden })()`))
  check('the app that was active is lit', p.apps.find(a => a.hwnd === 1000).on && !p.apps.find(a => a.hwnd === 1008).on)
  check('the tray key shows, and hidden tray icons are left out of it', await js(`!document.querySelector('#tray3dkey').hidden && document.querySelector('#tray3dkey').dataset.name === 'Tray icons · 8'`))
  check('each app key shows the app\'s own icon', await js(`[...document.querySelectorAll('#shelf3d .k3.app')].every(b => getComputedStyle(b, '::after').backgroundImage.startsWith('url('))`))
  check('every key stands inside the bar, none on another', k.every(x => x.inAsk) && !overlaps(k), JSON.stringify(k))
  const room = last('bar.set'); check('the bar tells the shell the strip it stands in (maximised windows stop above it)', room && room.bar.L === 0 && room.bar.R === 1920 && room.bar.B === 1080 && 1080 - room.bar.T > 100 && 1080 - room.bar.T < 260, JSON.stringify(room))
  let rects = last('tray.rects'); const tk = k.find(x => x.id === 'tray3dkey')
  check('and where each tray icon is: at the tray key while the row is closed', rects && Object.keys(rects.rects).length === 9 && Object.values(rects.rects).every(r => r.L === tk.l && r.T === tk.t), JSON.stringify(rects)?.slice(0, 300))
  await shot('01-three-apps')

  // ---- the same feel as the bar's own keys
  await hoverOn('#shelf3d .k3.app[data-hwnd="1008"]'); let sp = await js('window.__bar3d.springs()'), tipText = await js(`document.querySelector('#tip3d').textContent`)
  const lift = id => sp.find(x => x[0] === id)?.[1] ?? 0
  check('under the hand an app key lifts and stands up, like the bar\'s own keys', lift('1008') > .8 && sp.find(x => x[0] === '1008')[2] > .8, JSON.stringify(sp))
  check('its neighbours lift a little', lift('1000') > .2 && lift('1016') > .2 && lift('1000') < .6, JSON.stringify(sp))
  check('and its name shows above it', tipText === 'Visual Studio Code' && await js(`+getComputedStyle(document.querySelector('#tip3d')).opacity > .9`), tipText)
  await shot('02-hover-app')
  await hoverOn('#wshopkey'); sp = await js('window.__bar3d.springs()'); check('the line between them does not stop the bar\'s last key (Widgets, after Tiffany\'s; the gear is off the bar) lifting its neighbours past it: the Apps key, then the first app a touch', lift('start3dkey') > .2 && lift('1000') > .05, JSON.stringify(sp))
  await away(); await nap(900); check('away from the bar, every key settles and nothing keeps moving', !(await js('window.__bar3d.running()')))
  await js(`document.querySelector('#shelf3d .k3.app[data-hwnd="1016"]').focus({ focusVisible: true })`); await nap(100); await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await nap(700)
  const focused = await js(`document.activeElement.id`); sp = await js('window.__bar3d.springs()')
  check('keyboard focus moves on from the apps to the tray key and lifts it, as with the bar\'s keys', focused === 'tray3dkey' && lift('tray3dkey') > .8, focused + ' ' + JSON.stringify(sp))
  await js('document.activeElement.blur()')

  // ---- clicks
  let n0 = asks('window.toggle').length; await click('#shelf3d .k3.app[data-hwnd="1008"]'); await nap(200)
  check('a click on an app key asks to bring it forward (or down, if it is in front)', asks('window.toggle').length === n0 + 1 && last('window.toggle').hwnd === 1008, JSON.stringify(asked.slice(-3)))
  n0 = asks('window.toggle').length; await click('#shelf3d .k3.app[data-hwnd="1008"]', 'left', 2); await nap(200)
  check('a double-click counts once', asks('window.toggle').length === n0 + 1)
  ev('win.active', { hwnd: 1008, desk: false, owner: 1008 }); await nap(200); p = await peek()
  check('the app that comes forward is lit, the other goes dark', p.apps.find(a => a.hwnd === 1008).on && !p.apps.find(a => a.hwnd === 1000).on)
  ev('win.active', { hwnd: 4242, desk: true, owner: 4242 }); await nap(200); p = await peek()
  check('a click on the desktop itself (the bar) keeps the app in front lit', p.front === 1008 && p.apps.find(a => a.hwnd === 1008).on)
  ev('win.active', { hwnd: 5555, desk: false, owner: 1016 }); await nap(200); p = await peek()
  check('a dialog of an app lights that app\'s key', p.front === 1016)
  ev('win.change', { hwnd: 1016, minimized: true }); await nap(200); p = await peek()
  check('a minimised app is not lit, and is dimmer', !p.apps.find(a => a.hwnd === 1016).on && await js(`document.querySelector('#shelf3d .k3.app[data-hwnd="1016"]').classList.contains('min')`))
  ev('win.change', { hwnd: 1016, minimized: false }); ev('win.active', { hwnd: 1000, desk: false, owner: 1000 }); await nap(200)

  // ---- right-click: its name, Close
  await click('#shelf3d .k3.app[data-hwnd="1000"]', 'right'); await nap(300)
  const m1 = await js(`(() => { const m = document.querySelector('.menu3d'); if (!m) return null; const r = m.getBoundingClientRect(); return { name: m.querySelector('.mhead3d b')?.textContent, items: [...m.querySelectorAll('.pick1 b')].map(b => b.textContent), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0, focus: document.activeElement?.classList.contains('pick1') } })()`)
  check('right-click opens a small menu with the app\'s name', m1?.name === 'Google Chrome', JSON.stringify(m1))
  check('every choice in it is a button to tap: put it down (it is in front), Close, Pin to bar (tests/shell-pins-page-test.mjs), Cancel', JSON.stringify(m1?.items) === JSON.stringify(['Minimise', 'Close', 'Pin to bar', 'Cancel']) && m1.inside && m1.focus, JSON.stringify(m1))
  check('a right-click sends nothing by itself', !asks('window.close').length)
  await shot('03-app-menu')
  await js(`[...document.querySelectorAll('.menu3d .pick1')].find(b => b.querySelector('b').textContent === 'Close').click()`); await nap(200)
  check('Close asks the window to close (as its own X would)', last('window.close')?.hwnd === 1000 && !(await js(`!!document.querySelector('.menu3d')`)))
  await click('#shelf3d .k3.app[data-hwnd="1008"]', 'right'); await nap(200); await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await nap(200)
  check('Escape closes the menu without doing anything', !(await js(`!!document.querySelector('.menu3d')`)) && asks('window.close').length === 1)
  await click('#shelf3d .k3.app[data-hwnd="1008"]', 'right'); await nap(200); await js(`[...document.querySelectorAll('.menu3d .pick1')].find(b => b.querySelector('b').textContent === 'Bring it forward').click()`); await nap(200)
  check('an app not in front offers Bring it forward instead', last('window.focus')?.hwnd === 1008)

  // ---- closing and opening
  ev('win.remove', { hwnd: 1000 }); await nap(300); p = await peek()
  check('a window that closes takes its key with it', !p.apps.some(a => a.hwnd === 1000) && !(await js(`!!document.querySelector('#shelf3d [data-hwnd="1000"]')`)))
  ev('win.add', win(3)); await nap(300); p = await peek()
  check('a window that opens gets a key at the end', p.apps.at(-1).hwnd === 1024 && p.apps.length === 3)
  ev('win.change', { hwnd: 1024, title: 'Steam - Library' }); await nap(200); p = await peek()
  check('a new title reaches its key', p.apps.at(-1).name === 'Steam - Library')

  // ---- asking for attention
  ev('win.flash', win(2, { title: 'Spotify Premium' })); await nap(300); p = await peek()
  check('an app asking for attention glows', p.apps.find(a => a.hwnd === 1016).flash && await js(`getComputedStyle(document.querySelector('#shelf3d [data-hwnd="1016"] .glow3d')).display === 'block'`))
  check('and its label says so', p.apps.find(a => a.hwnd === 1016).name === 'Spotify Premium · wants you')
  await nap(700); await shot('04-flashing')
  ev('win.active', { hwnd: 1024, desk: false, owner: 1024 }); await nap(200); p = await peek()
  check('it keeps glowing while you look at something else', p.apps.find(a => a.hwnd === 1016).flash)
  ev('win.active', { hwnd: 1016, desk: false, owner: 1016 }); await nap(200); p = await peek()
  check('until it is looked at', !p.apps.find(a => a.hwnd === 1016).flash && p.apps.find(a => a.hwnd === 1016).on)
  await shot('05-active')

  // ---- the tray
  await click('#tray3dkey'); await nap(500); p = await peek()
  const tr = await keysNow(), trayKeys = tr.filter(x => x.row === 'tray3d')
  check('the tray key opens a glass row of the tray\'s icons above the bar', p.open === 'tray3d' && trayKeys.length === 8 && trayKeys.every(x => x.b < tr.find(y => y.id === 'tray3dkey').t), JSON.stringify(trayKeys.slice(0, 2)))
  rects = last('tray.rects'); check('opened, each tray icon\'s place is its own key', rects && rects.rects['w:79:1'].T < tr.find(y => y.id === 'tray3dkey').t && rects.rects['w:79:1'].L !== rects.rects['w:80:1'].L, JSON.stringify(rects)?.slice(0, 300))
  check('the row stays on the screen', await js(`(() => { const r = document.querySelector('#tray3d').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 })()`))
  await hoverOn('#tray3d .k3:nth-child(3)'); sp = await js('window.__bar3d.springs()'); tipText = await js(`document.querySelector('#tip3d').textContent`)
  check('its keys lift under the hand and show their name, too', tipText === 'OneDrive - Personal' && await js(`document.querySelector('#tray3d .k3:nth-child(3)').hasAttribute('data-hot')`), tipText)
  check('the label stands above the row\'s key, not down on the bar', await js(`document.querySelector('#tip3d').getBoundingClientRect().bottom < document.querySelector('#tray3d .k3:nth-child(3)').getBoundingClientRect().top + 30`))
  await shot('06-tray-open')
  await click('#tray3d .k3:nth-child(2)'); await nap(200); let tc = last('tray.click')
  check('a click on a tray key goes to its app, with where the key is on screen', tc?.key === 'w:78:1' && tc.button === 'left' && Array.isArray(tc.at) && tc.at[0] > 0 && tc.at[1] > 0, JSON.stringify(tc))
  await click('#tray3d .k3:nth-child(2)', 'right'); await nap(200); tc = last('tray.click')
  check('a right-click asks the app for its own menu', tc?.button === 'right' && tc.key === 'w:78:1')
  await click('#tray3d .k3:nth-child(1)', 'left', 2); await nap(200); tc = last('tray.click')
  check('a double-click is passed on as one', tc?.button === 'double' && tc.key === 'w:77:1')
  ev('tray.remove', { key: 'w:78:1' }); ev('tray.change', { ...trays[0], tip: 'Steam - 2 friends online' }); await nap(300)
  check('tray icons follow their apps: one goes, one changes', !(await js(`[...document.querySelectorAll('#tray3d .k3')].some(b => b.dataset.name === 'Discord')`)) && await js(`[...document.querySelectorAll('#tray3d .k3')].some(b => b.dataset.name === 'Steam - 2 friends online')`))
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await nap(200)
  check('Escape closes the row', (await peek()).open === null)
  ev('tray.balloon', { key: trays[0].key, app: 'steam', title: 'Download complete', text: 'Hollow Knight is ready to play' }); await nap(200)
  check('an app\'s balloon note shows on the desktop', /Download complete: Hollow Knight/.test(await js(`document.querySelector('#toast').textContent`)))

  // ---- what else the core says: Win+number, other shortcuts, folders, screens, full screen
  await js('window.__heard = []')
  await js(`(async () => { const { on } = await import('/shared/link.js'); on('shell.key', m => window.__heard.push(m)); on('files.open', m => window.__heard.push(m)) })()`)
  n0 = asks('window.toggle').length; ev('keys', { action: 'app:2' }); await nap(200); p = await peek()
  check('Win+2 switches to the second app key, counted as the bar shows them', asks('window.toggle').length === n0 + 1 && last('window.toggle').hwnd === p.apps[1].hwnd, JSON.stringify(last('window.toggle')))
  ev('keys', { action: 'app:9' }); await nap(200); check('a number with no app key does nothing', asks('window.toggle').length === n0 + 1)
  ev('keys', { action: 'launcher' }); ev('files.open', { path: 'C:\\Users', kind: 'folder', name: 'Users', from: 'shell' }); await nap(200)
  const heard = await js('window.__heard'); check('other shortcuts and folders to open reach the page as messages, for the screens that will show them', heard.some(m => m.t === 'shell.key' && m.action === 'launcher') && heard.some(m => m.t === 'files.open' && m.path === 'C:\\Users'), JSON.stringify(heard))
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await nap(200) /* the Win key opened the launcher (launcher.js, tests/shell-launcher-page-test.mjs): closed again for the checks below */
  if (SPLIT) check('the folder goes to Files on the desktop\'s page (the bar\'s see-through page never draws Files: it could not be seen or clicked there)', !(await js(`!!window.__files?.state.open`)) && asked.some(q => q.t === 'bar.relay' && q.to === 'desk' && q.fn === 'emit' && q.args?.[0]?.t === 'files.open' && q.args[0].path === 'C:\\Users'), JSON.stringify(asked.filter(q => q.t === 'bar.relay').slice(-3)))
  else check('the folder opens in Files (fileswin.js), which is then put away for the checks below', await js(`!!window.__files?.state.open`)); await js(`window.__files?.close()`); await nap(300)
  const sets = asks('bar.set').length; ev('screens.changed', { why: 'display', screens: [] }); await nap(400)
  check('when the screens change, the bar says again where it stands', asks('bar.set').length === sets + 1)
  ev('fullscreen', { device: '', on: true, hwnd: 1, app: 'game' }); await hoverOn('#shelf3d .k3.app[data-hwnd="1016"]'); sp = await js('window.__bar3d.springs()')
  check('while a game fills the screen the bar rests: nothing lifts', sp.every(x => x[1] === 0) && await js(`document.body.classList.contains('full3d')`))
  ev('fullscreen', { device: '', on: false, hwnd: 0 }); await away(); await nap(200); check('and wakes when it ends', !(await js(`document.body.classList.contains('full3d')`)))

  // ---- long names
  ev('win.add', win(4, { title: 'final_scene_v12_really_final_render_settings_with_new_lighting_and_the_long_name.blend - Blender 4.2 - D:\\Projects\\Film\\Scenes' })); await nap(300)
  await hoverOn('#shelf3d .k3.app[data-hwnd="1032"]')
  const tipBox = await js(`(() => { const t = document.querySelector('#tip3d'), r = t.getBoundingClientRect(); return { w: r.width, l: r.left, r: r.right, cut: t.scrollWidth > t.clientWidth } })()`)
  check('a very long window name is cut short with "…" and stays on the screen', tipBox.w <= 470 && tipBox.cut && tipBox.l >= 0 && tipBox.r <= 1920, JSON.stringify(tipBox))
  await shot('07-long-name'); await away()

  // ---- many apps
  const many = n => Array.from({ length: n }, (_, i) => win(i, i === 4 ? { active: true } : i === 9 ? { flashing: true } : {}))
  await toPage({ t: 'shell', on: true, barwin: SPLIT }); await nap(200); answer('windows', many(15)); answer('tray', trays); await nap(900)
  p = await peek(); k = await keysNow()
  check('15 apps all fit on the bar beside the clock and quick settings keys (quick.js), every key a little smaller', p.apps.length === 15 && p.apps.every(a => a.where === 'bar') && p.tight, p.apps.filter(a => a.where === 'bar').length + ' on the bar, tight ' + p.tight + ' ' + await js(`(() => { const A = document.getElementById('ask').getBoundingClientRect(), L = document.getElementById('lims')?.getBoundingClientRect(), K = document.getElementById('shelf3d').getBoundingClientRect(); return JSON.stringify({ A: [A.left, A.width], L: L && [L.left, L.width], K: [K.left, K.width] }) })()`))
  check('still inside the bar, none on another', k.every(x => x.inAsk) && !overlaps(k), JSON.stringify(k.filter(x => !x.inAsk)))
  await hoverOn('#shelf3d .k3.app[data-hwnd="1056"]'); await shot('08-sixteen-apps'); await away()
  await toPage({ t: 'shell', on: true, barwin: SPLIT }); await nap(200); answer('windows', many(30)); answer('tray', trays); await nap(900)
  p = await peek(); k = await keysNow()
  check('30 apps: as many as fit stand on the bar, the rest wait behind a "more" key', p.more > 0 && p.apps.filter(a => a.where === 'bar').length + p.more === 30 && await js(`!document.querySelector('#more3dkey').hidden`), JSON.stringify({ more: p.more, bar: p.apps.filter(a => a.where === 'bar').length }))
  check('still inside the bar, none on another', k.every(x => x.inAsk) && !overlaps(k), JSON.stringify(k.filter(x => !x.inAsk)))
  check('the "more" key says how many', await js(`document.querySelector('#more3dkey').dataset.name`) === p.more + ' more open apps')
  await click('#more3dkey'); await nap(500)
  check('it opens them in a glass row, and they work as keys there', (await peek()).open === 'more3d' && await click('#more3d .k3.app:last-child') && last('window.toggle').hwnd === 1000 + 29 * 8)
  check('and a click there closes the row, as the window comes forward', (await peek()).open === null)
  await click('#more3dkey'); await nap(400); await hoverOn('#more3d .k3.app:nth-child(2)'); await shot('09-thirty-apps-more-open'); await away(); await click('#more3dkey'); await nap(300)
  ev('win.flash', win(29)); await nap(300)
  check('an app behind "more" asking for attention makes the "more" key glow', await js(`document.querySelector('#more3dkey').classList.contains('flash') && /one wants you/.test(document.querySelector('#more3dkey').dataset.name)`))
  await toPage({ t: 'shell', on: true, barwin: SPLIT }); await nap(200); answer('windows', many(8)); answer('tray', trays); await nap(900)
  p = await peek(); check('fewer apps again: back to full-size keys, nothing behind "more"', !p.tight && p.more === 0 && p.apps.length === 8)

  // ---- Resting, Floating, Less motion
  await js(`(() => { const o = DOMTokenList.prototype.toggle; DOMTokenList.prototype.toggle = function (c, f) { if (c === 'keysfloat' && window.__resting) f = false; return o.call(this, c, f) }; window.__resting = true; document.body.classList.remove('keysfloat') })()`) /* Settings retired the Resting choice and keeps Floating on; the bar still draws Resting, so it is held here */
  await nap(400); k = await keysNow()
  const rest = await js(`getComputedStyle(document.querySelector('#shelf3d .k3.app')).height`)
  check('Resting keys: the apps lean back with the bar\'s keys, all inside the bar', k.every(x => x.inAsk) && !overlaps(k) && rest === '50px', rest + ' ' + overlaps(k) + JSON.stringify(k.filter(x => !x.inAsk)))
  await hoverOn('#shelf3d .k3.app[data-hwnd="1016"]'); await shot('10-resting'); await away()
  await js(`window.__resting = false; document.body.classList.add('keysfloat')`); await nap(400); await hoverOn('#shelf3d .k3.app[data-hwnd="1016"]'); await shot('11-floating'); await away()
  const flipCalm = () => js(`(() => { const g = document.querySelector('#gear'); if (document.querySelector('#settings').hidden) g.click(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'Look')?.click(); const l = [...document.querySelectorAll('#settings label.set')].find(x => x.querySelector('b')?.textContent === 'Less motion'); if (!l) return null; l.querySelector('input').click(); const on = l.querySelector('input').checked; g.click(); return on })()`) /* Settings, Look, Comfort: Less motion, pressed as a person would */
  check('Less motion switched on in Settings reaches the page', await flipCalm() === true && await until(`document.body.classList.contains('still')`, 3000)); await away(); await hoverOn('#shelf3d .k3.app[data-hwnd="1016"]'); sp = await js('window.__bar3d.springs()')
  check('Less motion: nothing lifts, the key only lights and shows its name', sp.every(x => x[1] === 0) && await js(`document.querySelector('#shelf3d .k3.app[data-hwnd="1016"]').hasAttribute('data-hot') && document.querySelector('#tip3d').textContent === 'Spotify'`) && !(await js('window.__bar3d.running()')))
  ev('win.flash', win(5)); await nap(300)
  const breath = await js(`getComputedStyle(document.querySelector('#shelf3d [data-hwnd="1040"] .glow3d')).animationName + ' ' + document.body.className`)
  check('and an app asking for attention glows steadily, without breathing', breath.startsWith('none '), breath)
  await shot('12-less-motion'); await away(); check('and switched off again', await flipCalm() === false)

  // ---- the link drops and comes back
  const w0 = asks('windows').length; await toPage({ t: 'shell', on: false, barwin: SPLIT }); await nap(200)
  check('when the shell core goes away the keys stay put', (await peek()).apps.length === 8 && asks('windows').length === w0)
  await toPage({ t: 'shell', on: true, barwin: SPLIT }); await nap(200)
  check('when it comes back the page asks for the lists again', asks('windows').length === w0 + 1)
  answer('windows', many(3)); answer('tray', trays); await nap(500); check('and follows them', (await peek()).apps.length === 3)
  check('3D bar switched off in Settings: in the whole-desktop edition it stays on, because it is the taskbar', await js(`(() => { document.body.classList.remove('bar3d'); return new Promise(r => setTimeout(() => r(document.body.classList.contains('bar3d') && window.__bar3d.on), 100)) })()`))
  check('the game mode look has no bar, so nothing of this shows there', !fs.readFileSync(path.join(LOOKS, 'games', 'index.html'), 'utf8').includes('app.js'))
  check('no errors on the page', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch {} E.stdin.end(); web.close(); await nap(800) }
else { ed.kill(); E.stdin.end(); web.close() }

// ---- the host's side of the pipe (src/Shell.cs), against a test copy of the real shell core beside Explorer. Workstation.exe itself is never
// started (its running copy must not be touched): a stand-in (tests/shell/LinkPoke.cs) runs the very same ShellLink and prints what the page would get
{
  const root = path.join(HERE, '..'), core = path.join(APP, 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID ?? 'bar', kids = []
  const CSC = ['C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\Roslyn\\csc.exe', 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'].find(f => fs.existsSync(f))
  const lines = p => { const seen = [], waiters = []; readline.createInterface({ input: p.stdout }).on('line', l => { seen.push(l); for (const w of [...waiters]) if (w.f(l)) { waiters.splice(waiters.indexOf(w), 1); w.r(l) } })
    return { next: (f, ms = 6000) => new Promise(r => { const old = seen.find(f); if (old) { seen.splice(seen.indexOf(old), 1); return r(old) } const w = { f: l => { if (!f(l)) return false; seen.splice(seen.indexOf(l), 1); return true }, r }; waiters.push(w); setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); r(null) } }, ms) }) } }
  try {
    check('the shell core is built (build-shell.cmd)', fs.existsSync(core))
    const { execFileSync } = await import('node:child_process')
    execFileSync(CSC, ['-nologo', '-target:exe', '-platform:x86', '-out:' + path.join(tmp, 'LinkPoke.exe'), '-r:System.Web.Extensions.dll', path.join(HERE, 'shell', 'LinkPoke.cs'), path.join(root, 'src', 'Shell.cs')])
    execFileSync(CSC, ['-nologo', '-target:winexe', '-platform:x64', '-out:' + path.join(tmp, 'WinPoke.exe'), '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', path.join(HERE, 'shell', 'WinPoke.cs')])
    const env = { ...process.env, WS_SHELL_TEST_ID: id, WS_SHELL_PIPE: 'workstation-shell-test' + id }
    const lp = spawn(path.join(tmp, 'LinkPoke.exe'), [], { env, windowsHide: true }); kids.push(lp); const lo = lines(lp)
    const pg = async (f, ms) => { const l = await lo.next(l => { if (!l.startsWith('page ')) return false; try { return f(JSON.parse(l.slice(5))) } catch { return false } }, ms); return l ? JSON.parse(l.slice(5)) : null }
    let q = 0; const ask = async (what, o = {}, ms) => { const n = ++q; lp.stdin.write(JSON.stringify({ t: 'shell.do', id: n, do: what, ...o }) + '\n'); return pg(m => m.t === 'shell.re' && m.id === n, ms) }
    const poke = await pg(m => m.t === 'poke'); check('WS_SHELL_PIPE points the link at a test copy of the core', poke?.pipe === 'workstation-shell-test' + id, JSON.stringify(poke))
    let r = await ask('windows'); check('with no core, a request is answered plainly: not connected', r && r.ok === false && /not connected/.test(r.error), JSON.stringify(r))
    const startCore = () => { const c = spawn(core, ['--test'], { env, windowsHide: true }); kids.push(c); return c }
    let c = startCore(); check('when the core starts, the link connects and tells the page', !!(await pg(m => m.t === 'shell' && m.on === true, 9000)))
    r = await ask('hello'); check('requests reach the core and its answers come back to the asking page', r?.ok === true && r.data.test === true, JSON.stringify(r))
    const wp = spawn(path.join(tmp, 'WinPoke.exe'), ['WS-SHELL-BAR'], { windowsHide: false }); kids.push(wp); const wo = lines(wp)
    const hw = Number(((await wo.next(l => l.startsWith('hwnd'), 8000)) || 'hwnd 0').split(' ')[1])
    const add = await pg(m => m.t === 'shell.ev' && m.ev === 'win.add' && m.data.hwnd === hw, 6000)
    const ico = add && !add.data.icon ? await pg(m => m.t === 'shell.ev' && m.ev === 'win.icon' && /WinPoke\.exe$/.test(m.data.exe), 4000) : add
    check('a window that opens reaches the page at once, and its program\'s icon follows (made off the pipe\'s thread)', add?.data.title === 'WS-SHELL-BAR-WIN' && (ico?.data.icon === 'data:image/png;base64,ICON-WinPoke.exe'), JSON.stringify(add))
    r = await ask('windows'); const mine = r?.data?.find(w => w.hwnd === hw)
    check('the open-windows list answers, and a program whose icon is made comes with it', r?.ok && mine?.icon === 'data:image/png;base64,ICON-WinPoke.exe', JSON.stringify(r)?.slice(0, 300))
    r = await ask('window.minimize', { hwnd: hw }); const mn = await pg(m => m.t === 'shell.ev' && m.ev === 'win.change' && m.data.hwnd === hw && m.data.minimized === true, 6000)
    check('minimising is passed on, and the core now says so (win.change, minimised)', r?.data === true && !!mn, JSON.stringify(r))
    r = await ask('window.toggle', { hwnd: 12345 }); check('a click on the key of a window that is gone does nothing', r?.ok && r.data === 'gone', JSON.stringify(r))
    r = await ask('bar.set', { screens: [] }); check('the bar\'s strip goes to the core\'s app bars part (test mode changes nothing)', r?.ok === true, JSON.stringify(r)?.slice(0, 300))
    r = await ask('window.close', { hwnd: hw }); check('Close asks the window, and its going reaches the page', r?.data === true && !!(await pg(m => m.t === 'shell.ev' && m.ev === 'win.remove' && m.data.hwnd === hw, 6000)))
    r = await ask('quit'); check('when the core goes, the page is told', !!(await pg(m => m.t === 'shell' && m.on === false, 6000)))
    await new Promise(ok => c.exitCode !== null ? ok() : c.once('exit', ok)); c = startCore()
    check('and when it comes back, the link connects again by itself', !!(await pg(m => m.t === 'shell' && m.on === true, 9000)))
    r = await ask('hello'); check('and works as before', r?.ok === true)
    await ask('quit'); await new Promise(ok => c.exitCode !== null ? ok() : c.once('exit', ok)); lp.stdin.write('exit\n')
  } catch (e) { check('the link checks ran without an error', false, e.stack) }
  finally { for (const k of kids) try { k.kill() } catch {} await nap(300); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
}
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
