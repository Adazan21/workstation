// The whole-desktop edition's split, on the real screen: the bar and its panels in a window of their own in front of apps (src/BarWindow.cs,
// app/looks/shared/barwin.js), the rest of the home screen on the desktop below. The real engine (temp data) and both real pages (the
// desktop's, and the bar's with &bar=1) in headless Edge with the real graphics card, muted, on a fresh profile; nothing opens on the
// person's screen. A stand-in host plays Workstation.exe's part exactly as Workstation.cs does it: the bar's page hears everything the main
// page hears except answers meant for one page, notes between the pages are passed on, settings sent to the engine by one reach the other,
// and the shell core's side is answered by hand. Checks: only the bar's page draws the bar and its panels, the desktop's page keeps its
// place without drawing it, the bar's page is see-through and says what it draws (everything it draws is inside that zone, so clicks
// elsewhere reach the apps), panels opened by the Win key and friends take the keyboard and give it back, a full-screen game makes the
// bar step aside, and the two pages keep in step (what the box talks to, where the bar stands, Enter, settings, toasts, typing).
//   node tests/shell-barwin-page-test.mjs           (temp folders only)
//   node tests/shell-barwin-page-test.mjs --shots   (also saves pictures in shots\: the bar's see-through page over a stand-in app and over
//                                                    the desktop's page, with each panel open, Less motion, the Day look, and its zone)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-barwin-'))), data = path.join(tmp, 'data')
for (const d of [data, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local'), path.join(tmp, 'home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: path.join(tmp, 'home') }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const toEngine = []; const engine = m => { toEngine.push(m); E.stdin.write(JSON.stringify(m) + '\n') }
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), cdpEars = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of cdpEars) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })
const BASE = () => `http://127.0.0.1:${web.address().port}`

// ---- the stand-in host: Workstation.cs's rules for the main page and its bar's page
const SHARED = l => !/^\{"t":"(shell\.re|bar\.|prefs\.sync|bgfile|folder)/.test(l) /* Workstation.cs Shared() */
const pages = {}, deskAsked = [], barAsked = [], zones = [], logs = []; let raised = 0, linked = true
async function page(name) {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank', newWindow: true }) /* a window each, so every page draws (a tab behind another would not run its animation frames) */, { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const own = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const P = pages[name] = { S, cdp, js, own, targetId }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  return P
}
const toDesk = m => pages.desk?.own(m), toBar = m => pages.bar?.own(m)
const say = m => { const l = JSON.stringify(m); toDesk(m); if (SHARED(l)) toBar(m) } /* the host (or the engine) to the main page: its bar's page hears it too */
const prefsSync = s => { const m = JSON.parse(s); return m.t === 'prefs' ? { t: 'prefs.sync', prefs: m.prefs } : null }
cdpEars.add(m => {
  const who = Object.keys(pages).find(k => pages[k].S === m.sessionId); if (!who) return
  if (m.method === 'Runtime.exceptionThrown') logs.push(who + ': ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text))
  if (m.method !== 'Runtime.bindingCalled' || m.params.name !== 'wsOut') return
  const s = m.params.payload
  if (s[0] === 'E') { const q = JSON.parse(s.slice(1)); engine(q); const p = prefsSync(s.slice(1)); if (p) (who === 'bar' ? toDesk : toBar)(p); return }
  const q = JSON.parse(s.slice(1))
  if (who === 'desk') {
    deskAsked.push(q)
    if (q.t === 'ready') { say({ t: 'covered', on: false }); say({ t: 'shell', on: linked, device: '\\\\.\\DISPLAY1', barwin: true }); engine({ t: 'hello' }) }
    else if (q.t === 'bar.relay') toBar(q); else if (q.t === 'bar.type') { toBar(q); raised++ } else if (q.t === 'show') { say({ t: 'show', part: q.part }) }
  } else if (who === 'bar') {
    if (q.t === 'ready') { toBar({ t: 'covered', on: false }); toBar({ t: 'shell', on: linked, device: '\\\\.\\DISPLAY1', barwin: true }); engine({ t: 'hello' }); return }
    if (q.t === 'bar.zone') { zones.push(q); return }
    barAsked.push(q)
    if (q.t === 'bar.relay') toDesk(q); else if (q.t === 'show') say({ t: 'show', part: q.part })
  }
})
readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } say(m) })

try {
  const desk = await page('desk'), bar = await page('bar'), comp = await page('comp')
  const until = async (P, f, ms = 30000) => { for (let i = 0; i < ms / 150; i++) { const v = await P.js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  await desk.cdp('Page.navigate', { url: BASE() + '/jarvis/index.html' }); await bar.cdp('Page.navigate', { url: BASE() + '/jarvis/index.html?s=0&n=1&bar=1' })
  await bar.cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }) /* as WebView2's transparent background: what the window shows over the apps */
  check('the desktop\'s page loads', await until(desk, 'window.__bar3d?.on && window.__ws?.up', 40000), logs.join('\n') + errs.slice(-500))
  check('the bar\'s page loads, with the 3D bar on', await until(bar, 'window.__bar3d?.on && window.__ws?.up && window.__barwin', 40000), logs.join('\n') + errs.slice(-500))
  await nap(2500)

  // ---- the shell core's side, answered by hand (only the bar's page asks)
  const asks = (what, l = barAsked) => l.filter(q => q.t === 'shell.do' && q.do === what), last = (what, l) => asks(what, l).at(-1)
  const answer = (what, data) => { for (const q of asks(what).filter(q => !q.answered)) { q.answered = true; toBar({ t: 'shell.re', id: q.id, ok: true, data }) } }
  const ev = (e, d) => say({ t: 'shell.ev', ev: e, data: d })
  const pic = (c, l) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="14" fill="${c}"/><text x="32" y="43" font-family="Segoe UI,Arial" font-weight="700" font-size="30" text-anchor="middle" fill="#fff">${l}</text></svg>`)
  const APPS = [['Google Chrome', 'chrome', '#1a73e8', 'C'], ['Visual Studio Code', 'Code', '#0078d4', '{}'], ['Spotify', 'Spotify', '#1db954', 'S'], ['Notepad', 'notepad', '#3a7bd5', 'N']]
  const win = (i, o = {}) => ({ hwnd: 1000 + i * 8, title: APPS[i][0], app: APPS[i][1], exe: `C:\\Apps\\${APPS[i][1]}.exe`, cls: 'Window', pid: 500 + i, minimized: false, active: false, flashing: false, icon: pic(APPS[i][2], APPS[i][3]), ...o })
  const trays = [['Steam', '#1b2838', 'St'], ['Discord', '#5865f2', 'D'], ['Volume: 42%', '#444', '♪']].map(([tip, c, l], i) => ({ key: 'w:' + (77 + i) + ':1', tip, png: pic(c, l), app: tip.split(' ')[0], hidden: false, pid: 900 + i }))
  answer('windows', [win(0, { active: true }), win(1), win(2), win(3)]); answer('tray', trays)
  await until(bar, `document.querySelectorAll('#shelf3d > .k3.app').length >= 4`, 8000); await nap(900)
  const zone = async () => { await nap(650); return zones.at(-1) ?? { rects: [], keys: false } } /* a zone that shrinks is sent a moment later */
  const box = (P, sel) => P.js(`(() => { const n = document.querySelector(${JSON.stringify(sel)}); if (!n || n.hidden || !n.getClientRects().length) return null; const r = n.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round) })()`)
  const covers = (z, b) => !!b && z.rects.some(r => r[0] <= b[0] + 1 && r[1] <= b[1] + 1 && r[2] >= b[2] - 1 && r[3] >= b[3] - 1)
  const area = z => z.rects.reduce((s, r) => s + (r[2] - r[0]) * (r[3] - r[1]), 0)
  const mouse = async (P, type, x, y, button = 'none', clickCount = 0) => P.cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'left' ? 1 : button === 'right' ? 2 : 0 })
  const keyAt = (P, sel) => P.js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height - 22 } })()`)
  const click = async (P, sel, button = 'left') => { const p = await keyAt(P, sel); if (!p) return false; await mouse(P, 'mouseMoved', p.x, p.y); await mouse(P, 'mousePressed', p.x, p.y, button, 1); await mouse(P, 'mouseReleased', p.x, p.y, button, 1); return true }
  const hoverOn = async (P, sel) => { const p = await keyAt(P, sel); await mouse(P, 'mouseMoved', p.x, p.y); await nap(800) }
  const away = async P => { await mouse(P, 'mouseMoved', 960, 300); await nap(600) }
  const key = async (P, k, code = k, vk = 0, text) => { await P.cdp('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, text }); await P.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }) }
  const winKey = action => ev('keys', { action })

  // ---- pictures: the bar's page, see-through, over a stand-in app (or the desktop's page), as the screen will show it
  const capture = async P => (await P.cdp('Page.captureScreenshot', { format: 'png' })).result.data
  await comp.js(`document.body.style.margin = 0; true`)
  /* the stand-in app: a light text editor window over the lower part of the screen, as if dragged over where the bar is */
  const APPPIC = `(() => { const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const g = c.getContext('2d'); g.fillStyle = '#20232b'; g.fillRect(0, 0, 1920, 1080); g.fillStyle = '#fafafa'; g.fillRect(160, 300, 1600, 780); g.fillStyle = '#e9e9ec'; g.fillRect(160, 300, 1600, 40); g.fillStyle = '#222'; g.font = '15px Segoe UI'; g.fillText('notes.txt - Notepad', 176, 326); g.font = '17px Consolas'; for (let i = 0; i < 34; i++) { g.fillStyle = i % 7 === 3 ? '#b03030' : '#30343c'; g.fillText((i + 1 + '').padStart(3) + '  ' + 'The bar stays in front of this window, and clicks beside it reach the window. '.slice(0, 40 + (i * 13) % 40), 180, 370 + i * 21) } g.fillStyle = '#3a7bd5'; g.fillRect(1500, 980, 220, 64); g.fillStyle = '#fff'; g.font = '600 20px Segoe UI'; g.fillText('A button here', 1540, 1020); return c.toDataURL() })()`
  const appPic = await comp.js(APPPIC)
  /* a maximised stand-in app: its title bar at the top, its words, scroll bar and status line all the way down to the screen's bottom edge */
  const maxPic = await comp.js(`(() => { const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const g = c.getContext('2d'); g.fillStyle = '#fafafa'; g.fillRect(0, 0, 1920, 1080); g.fillStyle = '#e9e9ec'; g.fillRect(0, 0, 1920, 40); g.fillStyle = '#222'; g.font = '15px Segoe UI'; g.fillText('notes.txt - Notepad (maximised: the whole screen, under the 3D bar)', 16, 26); g.fillText('\u2014   \u2610   \u2715', 1830, 26); g.font = '17px Consolas'; for (let i = 0; i < 48; i++) { g.fillStyle = i % 9 === 4 ? '#b03030' : '#30343c'; g.fillText((i + 1 + '').padStart(3) + '  ' + 'A maximised app fills the screen; the bar lies over its lower part, and slides away when you hide it. '.slice(0, 50 + (i * 17) % 50), 20, 70 + i * 21) } g.fillStyle = '#dcdce0'; g.fillRect(1900, 40, 20, 1016); g.fillStyle = '#b8b8c0'; g.fillRect(1903, 60, 14, 220); g.fillStyle = '#eeeef1'; g.fillRect(0, 1056, 1900, 24); g.fillStyle = '#444'; g.font = '13px Segoe UI'; g.fillText('Ln 48, Col 1      100%      Windows (CRLF)      UTF-8', 16, 1073); return c.toDataURL() })()`)
  async function picture(name, under = 'app', outline = false, force = false) { const SHOTS_ = SHOTS ?? path.join(HERE, '..', 'shots') /* force: this one picture even without --shots */
    if (!SHOTS && !force) return; const top = await capture(bar), back = under === 'desk' ? 'data:image/png;base64,' + await capture(desk) : under === 'max' ? maxPic : appPic, z = zones.at(-1) ?? { rects: [] }
    const out = await comp.js(`(async () => { const ld = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = s }); const [a, b] = await Promise.all([ld(${JSON.stringify(back)}), ld('data:image/png;base64,${top}')]); const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const g = c.getContext('2d'); g.drawImage(a, 0, 0); g.drawImage(b, 0, 0); if (${outline}) { g.strokeStyle = '#ff2bd6'; g.lineWidth = 2; g.setLineDash([8, 5]); for (const r of ${JSON.stringify(z.rects)}) g.strokeRect(r[0] + 1, r[1] + 1, r[2] - r[0] - 2, r[3] - r[1] - 2) } return c.toDataURL('image/png').split(',')[1] })()`)
    fs.mkdirSync(SHOTS_, { recursive: true }); fs.writeFileSync(path.join(SHOTS_, 'barwin-' + name + '.png'), Buffer.from(out, 'base64'))
    const near = await comp.js(`(async () => { const i = new Image(); await new Promise(r => { i.onload = r; i.src = 'data:image/png;base64,${out}' }); const c = document.createElement('canvas'); c.width = 1860; c.height = 600; c.getContext('2d').drawImage(i, 340, 600, 1240, 400, 0, 0, 1860, 600); return c.toDataURL('image/png').split(',')[1] })()`)
    fs.writeFileSync(path.join(SHOTS_, 'barwin-' + name + '-near.png'), Buffer.from(near, 'base64'))
  }
  /* what the bar's page draws outside its zone: nothing at all (or it would show where a click does not reach it), except quick settings
     parked: drawn ready in its place on purpose, with that place left out of the window's shape, so it is not seen until Win+A (quick.js park) */
  async function outside() {
    const top = await capture(bar), z = zones.at(-1) ?? { rects: [] }, pk = await bar.js(`window.__barwin.parked?.() ?? null`), P = pk && pk.state !== 'leaving' ? [pk.rect] : []
    return comp.js(`(async () => { const i = new Image(); await new Promise(r => { i.onload = r; i.src = 'data:image/png;base64,${top}' }); const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, 1920, 1080).data, R = ${JSON.stringify(z.rects)}, P = ${JSON.stringify(P)}, inside = (l, x, y) => l.some(r => x >= r[0] && x < r[2] && y >= r[1] && y < r[3]); let n = 0, all = 0, first = null; for (let y = 0; y < 1080; y += 2) for (let x = 0; x < 1920; x += 2) { const a = d[(y * 1920 + x) * 4 + 3]; if (a > 0) all++; if (a > 10 && !inside(R, x, y) && !inside(P, x, y)) { n++; first ??= [x, y, a] } } return { n, all, first, parked: P.length > 0 } })()`)
  }

  // ---- who draws what
  check('the desktop\'s page is told the bar has a window of its own, and does not draw it (its place is kept)', await desk.js(`document.body.classList.contains('nobar') && getComputedStyle(document.querySelector('#bar')).visibility === 'hidden' && (document.body.classList.contains('askshut') || document.querySelector('#bar').getBoundingClientRect().height > 30)`)) /* its place is the typing bar's, or nothing while it is put away */
  check('the desktop\'s page has no app keys, no Apps key, no tray, no quick settings or clock keys: no double bar', await desk.js(`!document.querySelector('#shelf3d .k3.app, #start3dkey, #tray3dkey, #quick3dkey, #clock3dkey, #qs3d') && !window.__bar3d.apps().shell && !window.__launcher.open`))
  const deskOwn = q => /^(tools:|f)\d+$/.test(String(q.id)) /* the desktop's own apps (Clock, Calculator, Files) live on its page and may ask for their data */
  check('and it asks the shell core for no taskbar things: the bar\'s page is the taskbar', !deskAsked.some(q => q.t === 'shell.do' && !deskOwn(q)), JSON.stringify(deskAsked.filter(q => q.t === 'shell.do' && !deskOwn(q))).slice(0, 300))
  check('the desktop\'s page still has its home screen', await desk.js(`getComputedStyle(document.querySelector('#scene')).display !== 'none' && !!document.querySelector('#desk section.panel')`))
  check('the bar\'s page is see-through: no background, no scene, no parts', await bar.js(`getComputedStyle(document.body).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(document.documentElement).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(document.querySelector('#scene')).display === 'none' && getComputedStyle(document.querySelector('#desk')).display === 'none'`))
  const drawn = await bar.js(`[getComputedStyle(document.querySelector('#bar')).visibility, ...['#tiffany3d', '#start3dkey', '#tray3dkey', '#quick3dkey', '#clock3dkey', '#wshopkey'].filter(s => !document.querySelector(s)?.offsetParent), document.querySelectorAll('#shelf3d > .k3.app').length].join()`)
  check('and draws the bar: Tiffany\'s key, the bar\'s keys, the apps, the Apps key, the tray, quick settings, the clock and Widgets (the gear is off the bar: Settings lives in Windows Settings > Workstation)', drawn === 'visible,4', drawn)
  const dock = await bar.js(`(() => { const K = document.querySelector('#shelf3d'), k = K.getBoundingClientRect(), d = parseFloat(getComputedStyle(K).getPropertyValue('--dockin')) || 0, p = document.querySelector('#pill .pcard')?.getBoundingClientRect(), c = document.querySelector('#discordpill')?.getBoundingClientRect(), mid = r => r && Math.round((r.top + r.bottom) / 2); return { put: document.body.classList.contains('askshut') && !document.querySelector('#say').offsetParent, cx: Math.round((k.left + k.right) / 2), gap: Math.round(innerHeight - k.bottom), glass: Math.round((k.top + d + k.bottom) / 2), pill: mid(p), pillR: p && Math.round(k.left - p.right), disc: mid(c), discL: c && Math.round(c.left - document.querySelector('#bar').getBoundingClientRect().right) } })()`) /* Discord: still, at the bar's bottom-right */
  check('at home the typing bar is put away and the app pill docks at the bottom middle of the screen', dock.put && Math.abs(dock.cx - 960) <= 1 && dock.gap >= 8 && dock.gap <= 16, JSON.stringify(dock))
  check('Spotify sits beside it and Discord at the bar\'s bottom-right, both on its middle line', Math.abs(dock.pill - dock.glass) <= 2 && Math.abs(dock.disc - dock.glass) <= 2 && dock.pillR > 0 && dock.pillR < 40 && dock.discL > 0 && dock.discL < 40, JSON.stringify(dock))
  check('the bar\'s page draws no scene (its film rests)', await bar.js(`window.__look?.__lean === true || getComputedStyle(document.querySelector('#scene')).display === 'none'`))
  const same = await Promise.all([desk, bar].map(P => P.js(`(() => { const r = document.querySelector('#ask').getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join() })()`)))
  check('the bar stands exactly where it stood on the desktop\'s page', same[0] === same[1], same.join(' / '))
  const room = last('bar.set'); check('bar.set comes from the bar\'s page, in its pixels (the window covers the screen, so they are the screen\'s)', room && room.bar.L === 0 && room.bar.R === 1920 && room.bar.B === 1080 && 1080 - room.bar.T > 100 && 1080 - room.bar.T < 260, JSON.stringify(room))
  check('and tray.rects too', !!last('tray.rects') && Object.keys(last('tray.rects').rects).length === 3)

  // ---- the zone: what the window is shaped to
  await away(bar); let z = await zone(), a = await box(bar, '#ask'), k = await box(bar, '#shelf3d'); const idle = JSON.stringify(z.rects), idleZ = z.rects, idleP = (await bar.js(`window.__barwin.parked?.() ?? null`))?.rect
  /* the same shape as at rest: quick settings parked beside the keys cuts its place out of the bar's (barwin.js park), and may be parked a pixel
     over from last time (the keys settle to a fraction of a pixel), so the two are compared point by point, away from where it waits */
  const sameShape = async rects => { const P = [idleP, (await bar.js(`window.__barwin.parked?.() ?? null`))?.rect].filter(Boolean).map(r => [r[0] - 3, r[1] - 3, r[2] + 3, r[3] + 3]), in_ = (l, x, y) => l.some(r => x >= r[0] && x < r[2] && y >= r[1] && y < r[3]); let bad = 0; for (let y = 0; y < 1080; y += 3) for (let x = 0; x < 1920; x += 3) if (!in_(P, x, y) && in_(rects, x, y) !== in_(idleZ, x, y)) bad++; return bad === 0 }
  check('the bar\'s page says what it draws: the bar and its keys', zones.length > 0 && (await bar.js(`document.body.classList.contains('askshut')`) || covers(z, a)) && covers(z, k) && z.keys === false /* put away, the typing box draws nothing: the docked pill is what shows */, JSON.stringify(z))
  check('with room above the keys for a key lifted all the way', z.rects.some(r => r[1] <= k[1] - 30 && r[0] <= k[0] && r[2] >= k[2]), JSON.stringify(z.rects) + ' ' + k)
  check('and nothing else: the rest of the screen is the apps\'', area(z) < 1920 * 1080 * .22 && z.rects.every(r => r[1] > 600), JSON.stringify(z.rects))
  check('the Spotify pill shows on the bar\'s window, beside the bar', await bar.js(`(() => { const p = document.querySelector('#pill'); return !!p && !p.hidden && !p.classList.contains('gone') && getComputedStyle(p).display !== 'none' && p.querySelector('.pcard').getBoundingClientRect().width > 20 })()`))
  check('and not on the desktop\'s page too (no second pill under the apps)', await desk.js(`(() => { const p = document.querySelector('#pill'); return !p || p.hidden || p.classList.contains('gone') })()`))
  check('its card is inside the zone, so it can be clicked', covers(z, await box(bar, '#pill .pcard')), JSON.stringify(z.rects))
  await bar.js(`(() => { const b = document.querySelector('#pill'); b.dispatchEvent(new PointerEvent('pointerenter')); window.__pill.hover(true); return 1 })()`); await new Promise(r => setTimeout(r, 400))
  const opened = await bar.js(`document.querySelector('#pill').classList.contains('s-medium')`); await new Promise(r => setTimeout(r, 3400))
  check('the pill opens under the mouse and shrinks back by itself 3 s later, even when "the mouse left" never comes', opened && await bar.js(`!document.querySelector('#pill').classList.contains('s-medium') && !document.querySelector('#pill').classList.contains('s-large')`))
  await bar.js(`(() => { window.__pill.sheet ? window.__pill.sheet(true) : document.querySelector('#pill').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); return 1 })()`); await new Promise(r => setTimeout(r, 500))
  const big = await bar.js(`document.querySelector('#pill').classList.contains('s-large')`)
  check('with the full player open, the bar\'s window takes the keyboard, so a click in an app reaches it as "the window lost focus"', big && (await zone()).keys === true, JSON.stringify(await zone()))
  await bar.js(`dispatchEvent(new Event('blur')); 1`); await new Promise(r => setTimeout(r, 300))
  check('the full player closes when you click outside it, in another window', big && await bar.js(`!document.querySelector('#pill').classList.contains('s-large')`), big)
  check('Restart works from Settings on the bar\'s window (it used to call nothing there)', await bar.js(`typeof window.__restart === 'function'`))
  let o = await outside(); check('everything it draws is inside its zone (nothing shows where a click would not reach it)', o.n === 0 && o.all > 1000, JSON.stringify(o))
  { const pk = await until(bar, `window.__barwin.parked?.()?.state === 'on' && window.__barwin.parked()`, 6000), meet = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], told = barAsked.filter(q => q.t === 'bar.park').at(-1)
    const hits = (zones.at(-1)?.rects ?? []).filter(r => pk && meet(r, pk.rect))
    check('quick settings waits drawn in its place, out of sight: the window\'s shape leaves that place out, and the host knows where it is', !!pk && !hits.length && told?.key === 'quick' && JSON.stringify(told.rect) === JSON.stringify(pk.rect) && await bar.js(`(() => { const t = document.querySelector('#qs3dpk'), r = t?.getBoundingClientRect(); return !!t && getComputedStyle(t).visibility === 'visible' && t.inert && document.querySelector('#qs3d').hidden && t.offsetWidth > 200 && r.width > 20 })()`), JSON.stringify({ pk, told, hits }))
    check('  its place is beside the bar\'s keys, above them, where it opens', !!pk && pk.rect[3] <= k[1] && pk.rect[2] > k[2] - 400, JSON.stringify({ pk, k })) }
  await picture('01-idle-over-app'); await picture('02-idle-over-desktop', 'desk'); await picture('03-idle-zone', 'app', true)
  await hoverOn(bar, '#shelf3d .k3.app[data-hwnd="1008"]'); z = await zone(); const tip = await box(bar, '#tip3d')
  check('a key under the hand lifts and its name shows above it, inside the zone', await bar.js(`document.querySelector('#tip3d').textContent`) === 'Visual Studio Code' && covers(z, tip), JSON.stringify(tip) + ' ' + JSON.stringify(z.rects))
  o = await outside(); check('the lifted key and its label are not cut off by the window\'s shape', o.n === 0, JSON.stringify(o))
  await picture('04-hover-app-key', 'app', false); await picture('05-hover-zone', 'app', true)
  await hoverOn(bar, '#shelf3d .k3.app[data-hwnd="1016"]'); const z2 = zones.length; await hoverOn(bar, '#shelf3d .k3.app[data-hwnd="1024"]')
  check('moving along the keys does not reshape the window at every key', zones.length - z2 <= 1, zones.length - z2)
  await away(bar); await nap(900); z = await zone(); check('away from the bar, the label\'s room is given back', await sameShape(z.rects), JSON.stringify(z.rects) + ' / ' + idle)

  // ---- several windows of one app share one key, on the bar's own window: its badge and stacked edges inside the window's shape
  const gk = '#shelf3d .k3.app[data-group="exe:c:\\\\apps\\\\code.exe"]', CW = (h, t) => win(1, { hwnd: h, title: t + ' - Visual Studio Code' })
  ev('win.add', CW(1009, 'app.js - Workstation')); ev('win.add', CW(1010, 'bar3d.css - Workstation')); await nap(1000)
  check('on the bar\'s own window, three windows of one app share one key, with a badge of 3 and two stacked edges', await bar.js(`(() => { const b = document.querySelectorAll(${JSON.stringify(gk)}); return b.length === 1 && b[0].querySelector('.n3').textContent === '3' && b[0].dataset.stack === '2' && !document.querySelector('#shelf3d [data-hwnd="1009"]') })()`))
  o = await outside(); check('  its badge and edges are drawn inside the window\'s shape', o.n === 0, JSON.stringify(o)); await picture('group-key')
  await hoverOn(bar, gk); o = await outside(); check('  lifted under the hand too: nothing cut off', o.n === 0, JSON.stringify(o)); await picture('group-key-lifted', 'app', false); await picture('group-key-lifted-zone', 'app', true)
  await bar.js(`(() => { window.__fall = []; const t0 = performance.now(), f = () => { for (const i of document.querySelectorAll(${JSON.stringify(gk + ' .stk3d i')})) if (+getComputedStyle(i).opacity > .05) { const r = i.getBoundingClientRect(); window.__fall.push([r.left, r.top, r.right, r.bottom].map(Math.round)) } if (performance.now() - t0 < 500) requestAnimationFrame(f) }; requestAnimationFrame(f) })()`)
  ev('win.add', CW(1011, 'README.md - Notes')); await nap(700); const fall = await bar.js('window.__fall'), zf = zones.at(-1)
  check(`  a window joining while it is lifted: the edge falling onto the stack stays inside the shape all the way (${fall.length} frames)`, fall.length > 10 && fall.every(r => covers(zf, r)), JSON.stringify({ miss: fall.filter(r => !covers(zf, r)).slice(0, 3), rects: zf.rects }))
  for (const h of [1009, 1010, 1011]) ev('win.remove', { hwnd: h }); await away(bar); await nap(900)
  check('  closed again: its own key as before, the window\'s shape as before', await bar.js(`document.querySelector(${JSON.stringify(gk)})?.dataset.stack === '0'`) && await sameShape((await zone()).rects), JSON.stringify(zones.at(-1).rects))

  // ---- panels in front of apps, with the keyboard
  const nKeys = () => zones.filter(q => q.keys).length
  winKey('launcher'); await nap(900); z = await zone(); let p = await box(bar, '#launcher')
  check('the Win key opens the launcher on the bar\'s window', !!p && await bar.js(`window.__launcher.open === 'launcher'`))
  check('the window grows to it and takes the keyboard (keys: true)', covers(z, p) && z.keys === true, JSON.stringify(z))
  check('the launcher\'s search has the keyboard inside the page', await bar.js(`document.activeElement?.closest('#launcher') !== null`))
  o = await outside(); check('the launcher is drawn inside the zone', o.n === 0, JSON.stringify(o)); await picture('06-launcher')
  await key(bar, 'Escape', 'Escape', 27); await nap(300); z = await zone()
  check('Escape closes it and gives the keyboard back (keys: false), and the window shrinks again', z.keys === false && !covers(z, p) && await bar.js(`!window.__launcher.open`), JSON.stringify(z))
  winKey('run'); await nap(700); z = await zone(); p = await box(bar, '#launcher ~ .lpane:not([hidden]), .lpane:not([hidden])')
  check('Win+R: the Run box, in front, with the keyboard', z.keys && covers(z, p) && await bar.js(`window.__launcher.open === 'run'`)); await picture('07-run-box'); await key(bar, 'Escape', 'Escape', 27); await nap(300)
  winKey('power'); await nap(700); z = await zone(); p = await box(bar, '#power')
  check('Win+X: the power menu, in front, with the keyboard', z.keys && covers(z, p)); await picture('08-power'); await key(bar, 'Escape', 'Escape', 27); await nap(300)
  winKey('quick'); await nap(900); z = await zone(); p = await box(bar, '#qs3d')
  check('Win+A: quick settings, in front, with the keyboard', z.keys && covers(z, p) && await bar.js(`window.__quick.shown === 'quick'`), JSON.stringify(z.rects) + JSON.stringify(p))
  o = await outside(); check('drawn inside the zone', o.n === 0, JSON.stringify(o)); await picture('09-quick-settings'); await key(bar, 'Escape', 'Escape', 27); await nap(300)
  winKey('notifications'); await nap(800); z = await zone(); p = await box(bar, '#cal3d')
  check('Win+N: the calendar, in front, with the keyboard', z.keys && covers(z, p)); await picture('10-calendar'); await key(bar, 'Escape', 'Escape', 27); await nap(400)
  check('after the last panel closes the window gives the keyboard back', (await zone()).keys === false)
  await click(bar, '#tray3dkey'); await nap(700); z = await zone(); p = await box(bar, '#tray3d')
  check('the tray row opens in front, inside the zone', !!p && covers(z, p) && z.keys === true, JSON.stringify(z)); o = await outside(); check('and drawn inside it', o.n === 0, JSON.stringify(o)); await picture('11-tray-row')
  await bar.js(`window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); true`); await nap(400)
  check('the bar\'s window blinking blur and focus as it comes forward (BarWindow.cs) leaves it open', !!(await box(bar, '#tray3d')))
  await bar.js(`window.dispatchEvent(new Event('blur'))`); await nap(500); check('another window coming forward closes it (the page loses focus)', !(await box(bar, '#tray3d')) && (await zone()).keys === false)
  await click(bar, '#shelf3d .k3.app[data-hwnd="1000"]', 'right'); await nap(500); z = await zone(); p = await box(bar, '.menu3d')
  check('an app\'s right-click menu, in front, with the keyboard', !!p && covers(z, p) && z.keys); await picture('12-app-menu'); await key(bar, 'Escape', 'Escape', 27); await nap(300)
  ev('quick.changed', { what: 'sound', sound: { volume: 40, muted: false, devices: [] }, key: 'up' }); await nap(500); p = await box(bar, '#vol3d'); z = await zone()
  check('the volume pop-up shows in front, inside the zone, without taking the keyboard', !p || (covers(z, p) && !z.keys), JSON.stringify(p) + JSON.stringify(z)); if (p) await picture('13-volume')
  ev('drive.added', { letter: 'Q', label: 'KINGSTON', kind: 'usb', photos: true, videos: false, music: false, installer: false }); await nap(700); p = await box(bar, '#ap3d .ap'); z = await zone()
  check('the AutoPlay card shows in front, inside the zone, without taking the keyboard', !!p && covers(z, p) && !z.keys, JSON.stringify(p) + JSON.stringify(z)); if (p) await picture('14-autoplay')
  await bar.js(`document.querySelector('#ap3d .ap .btn:last-child')?.click()`); await nap(400)
  await bar.js(`window.__ws.showSettings(); 1`); await nap(900); z = await zone(); p = await box(bar, '#settings')
  check('Settings (opened from Windows Settings > Workstation) shows in front with the keyboard', !!p && covers(z, p) && z.keys, JSON.stringify(z)); await picture('15-settings'); await bar.js(`document.querySelector('#settings .btn')?.click(); 1`); await nap(500)

  // ---- a full-screen game: the bar steps aside
  ev('fullscreen', { device: '\\\\.\\DISPLAY1', on: true, hwnd: 777, app: 'game' }); await nap(300); z = await zone()
  check('a full-screen app on this screen: nothing left to show, so the window has no shape (the bar steps aside)', z.rects.length === 0, JSON.stringify(z))
  winKey('launcher'); await nap(800); z = await zone(); p = await box(bar, '#launcher')
  check('the Win key still opens the launcher over it, and only the launcher', z.keys && covers(z, p) && !covers(z, await box(bar, '#ask')), JSON.stringify(z)); await key(bar, 'Escape', 'Escape', 27); await nap(300)
  ev('fullscreen', { device: '\\\\.\\DISPLAY2', on: false }); await nap(300); check('a full-screen app ending on another screen changes nothing here', (await zone()).rects.length === 0)
  ev('fullscreen', { device: '\\\\.\\DISPLAY1', on: false }); await nap(300); z = await zone(); check('when it ends, the bar comes back', covers(z, await box(bar, '#shelf3d')))

  // ---- the two pages in step
  await desk.js(`window.__go('chat')`); await nap(1100)
  { const st = await bar.js(`(() => { const k = document.querySelector('#shelf3d').getBoundingClientRect(); return { open: document.body.classList.contains('askopen') && !!document.querySelector('#say').offsetParent, keysTop: Math.round(k.top) } })()`), pb = await desk.js(`Math.round(document.querySelector('section.panel[data-id=chat]').getBoundingClientRect().bottom)`)
    check('opening Conversations opens the typing bar by itself, with the keys on its glass', st.open, JSON.stringify(st))
    check('and the open chat ends above the keys, never under them', pb <= st.keysTop - 4, pb + ' / ' + JSON.stringify(st)) }
  check('a part opened on the desktop: the bar\'s page knows (what the ask box talks to)', await bar.js(`window.__ws.focus === 'chat' && document.querySelector('#say').placeholder !== 'Give Tiffany a task, or type an app, folder or > command'`), await bar.js(`window.__ws.focus + ' ' + document.querySelector('#say').placeholder`))
  const geo = await Promise.all([desk, bar].map(P => P.js(`(() => { const r = document.querySelector('#bar').getBoundingClientRect(); return [r.left, r.top, r.width].map(Math.round).join() })()`)))
  check('and the bar moves with the layout, to the very same place', geo[0] === geo[1], geo.join(' / ')); await picture('16-chat-open-over-desktop', 'desk')
  await desk.js(`window.__go('core')`); await nap(1100)
  check('back home, the typing bar is put away again', await bar.js(`document.body.classList.contains('askshut')`) && await desk.js(`document.body.classList.contains('askshut')`))
  await bar.js(`document.getElementById('tiffany3d').click(); 1`); await nap(1000)
  check('Tiffany\'s key opens it at home, and the desktop\'s page lays out round it', await bar.js(`document.body.classList.contains('askopen') && !!document.querySelector('#say').offsetParent`) && !!(await until(desk, `document.body.classList.contains('askopen')`, 2000)))
  await bar.js(`(() => { const s = document.querySelector('#say'); s.focus(); s.value = 'hello from the bar'; s.dispatchEvent(new Event('input')) })()`); await nap(300)
  const e0 = toEngine.length; await key(bar, 'Enter', 'Enter', 13, '\r'); await nap(1500)
  const sent = toEngine.slice(e0).find(m => m.t === 'chat.send')
  check('Enter on the bar\'s ask box: the desktop\'s page does it, with the words typed on the bar', !!sent && sent.text === 'hello from the bar' && barAsked.some(q => q.t === 'bar.relay' && q.fn === 'enter'), JSON.stringify(toEngine.slice(e0)).slice(0, 400))
  check('and the bar\'s box empties', await bar.js(`document.querySelector('#say').value === ''`))
  check('a task for Tiffany from the home screen is a one-off; its answer shows above the bar, on the bar\'s window', sent?.quick === true || await desk.js(`window.__ws.focus === 'chat'`), JSON.stringify(sent))
  const flipCalm = P => P.js(`(() => { const done = () => document.querySelector('#settings .btn')?.click(); if (document.querySelector('#settings').hidden) window.__ws.showSettings(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'Look')?.click(); const l = [...document.querySelectorAll('#settings label.set')].find(x => x.querySelector('b')?.textContent === 'Less motion'); if (!l) return null; l.querySelector('input').click(); const on = l.querySelector('input').checked; done(); return on })()`) /* Settings, Look, Comfort: Less motion, pressed as a person would */
  check('Less motion switched on in Settings on the bar\'s window (its gear)', await flipCalm(bar) === true && !!(await until(bar, `document.body.classList.contains('still')`, 3000)))
  check('reaches the desktop\'s page', !!(await until(desk, `document.body.classList.contains('still') && window.__ws.prefs.calm === true`, 3000)))
  await hoverOn(bar, '#shelf3d .k3.app[data-hwnd="1016"]'); const sp = await bar.js('window.__bar3d.springs()')
  check('Less motion on the bar: nothing lifts, the key lights and shows its name', sp.every(x => x[1] === 0) && await bar.js(`document.querySelector('#tip3d').textContent === 'Spotify'`), JSON.stringify(sp)); await picture('17-less-motion'); await away(bar)
  check('Less motion switched off in Settings on the desktop\'s page (opened there some other way)', await flipCalm(desk) === false)
  check('and the bar\'s window follows', !!(await until(bar, `!document.body.classList.contains('still') && window.__ws.prefs.calm === false`, 3000)))
  await desk.js(`window.__ws.pins = []; true`); await bar.js(`window.chrome.webview.postMessage('E' + JSON.stringify({ t: 'prefs', prefs: { pins: ['Spotify', 'Steam'] } }))`); await nap(400)
  check('pins changed on the bar (the launcher) reach the home screen', await desk.js(`JSON.stringify(window.__ws.pins) === '["Spotify","Steam"]'`))
  await desk.own({ t: 'folder', path: 'C:\\Work' }); await nap(500) /* a folder chosen for the desktop's page: it says "Working in Work" */
  check('a note from the desktop\'s page shows on the bar\'s window, in front of apps, not under them', await bar.js(`!document.querySelector('#toast').hidden && document.querySelector('#toast').textContent.includes('Work')`) && await desk.js(`getComputedStyle(document.querySelector('#toast')).display === 'none'`), await bar.js(`document.querySelector('#toast').textContent`))
  say({ t: 'toast', text: 'One note for both' }); await nap(300)
  check('a note for every page shows once, on the bar\'s window', await bar.js(`document.querySelector('#toast').textContent === 'One note for both'`) && deskAsked.filter(q => q.t === 'bar.relay' && q.fn === 'toast' && q.args[0] === 'One note for both').length === 0)
  await desk.js(`document.activeElement?.blur?.(); true`); const r0 = raised; await key(desk, 'h', 'KeyH', 72, 'h'); await nap(400)
  check('typing on the desktop goes to the ask box on the bar\'s window (and brings it forward)', raised === r0 + 1 && await bar.js(`document.querySelector('#say').value === 'h' && document.activeElement === document.querySelector('#say')`), await bar.js(`document.querySelector('#say').value`))
  await bar.js(`(() => { const s = document.querySelector('#say'); s.value = ''; s.dispatchEvent(new Event('input')); s.blur() })()`)
  await click(bar, '#play'); await nap(400)
  check('Game mode on the bar is done by the desktop\'s page (its look changes, not the bar\'s)', barAsked.some(q => q.t === 'bar.relay' && q.fn === 'gaming') && deskAsked.some(q => q.t === 'look' && q.name === 'games') || await desk.js(`!!window.__stage`), JSON.stringify(deskAsked.slice(-3)))
  await bar.js(`window.__launcher.show('launcher'); true`); await nap(400); const n0 = barAsked.length
  await bar.js(`(async () => { const { emit } = await import('/shared/link.js'); emit({ t: 'files.open', path: 'C:\\\\Users', kind: 'folder' }) })()`); await nap(300); await key(bar, 'Escape', 'Escape', 27)
  check('a folder to open in Files is passed to the desktop\'s page, where Files is', barAsked.slice(n0).some(q => q.t === 'bar.relay' && q.fn === 'emit' && q.args[0].path === 'C:\\Users'))
  await desk.js(`window.__files?.close(); true`); await nap(300); winKey('files'); await nap(600)
  check('Win+E: Files opens on the desktop\'s page (the bar\'s page hears the key and passes it on), not unseen on the bar\'s', await desk.js(`!!window.__files?.state.open`) && await bar.js(`!window.__files?.state.open`), JSON.stringify(barAsked.slice(-2)))
  await desk.js(`window.__files?.close(); true`); await nap(300)
  check('neither page threw an error', !logs.length, logs.join('\n').slice(0, 800))

  // ---- apps full screen, the bar lying over them, and hiding the bar (bar3d.js "hiding the bar")
  check('on its own window the bar keeps no strip (bar.set reserve: false): maximised apps fill the screen under it', last('bar.set')?.reserve === false && last('bar.set').bar.B === 1080, JSON.stringify(last('bar.set')))
  check('"Open apps full screen" (on unless switched off) is told to the shell core', last('windows.fill')?.on === true, JSON.stringify(asks('windows.fill')))
  await away(bar); await nap(600); await picture('21-over-maximised-app', 'max')
  if (await bar.js(`document.body.classList.contains('askopen')`)) { await bar.js(`document.getElementById('tiffany3d').click(); 1`); await nap(1000) } /* the typing bar put away first: hidden while it is open, it would stay (checked below) */
  const pillWhy0 = await bar.js('JSON.stringify(window.__pill?.why?.())'); const hk = await box(bar, '#hide3dkey'), ck = await box(bar, '#clock3dkey'), restAsk = await (async () => { const a = await box(bar, '#ask'); return a && a[3] - a[1] > 2 ? a : box(bar, '#shelf3d') })() /* the typing bar, or the docked pill while it is put away */, restCard = await box(bar, '#pill .pcard'), barSet = JSON.stringify(last('bar.set')?.bar)
  check('the drop-down key stands at the very end of the row, after the clock', !!hk && !!ck && hk[0] >= ck[2] - 4, JSON.stringify([hk, ck]))
  await hoverOn(bar, '#hide3dkey'); check('it has a label like the other keys', /^Hide the bar/.test(await bar.js(`document.querySelector('#tip3d').textContent`))); await picture('22-hide-key', 'max'); await picture('22-hide-key-zone', 'max', true)
  await bar.js(`(() => { const t = window.__fps = []; const f = n => { t.push(n); if (t.length < 400 && n - t[0] < 1400) requestAnimationFrame(f) }; requestAnimationFrame(f); return 1 })()`)
  const b0 = barAsked.length; await click(bar, '#hide3dkey'); await nap(190)
  const mid = await bar.js(`(() => { const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#bar')).transform); return { y: m.m42, to: parseFloat(document.body.style.getPropertyValue('--barhide')), ...window.__bar3d.hidden() } })()`); z = zones.at(-1)
  check('a click on it slides the bar down: half way after a moment, not jumped', mid.moving && mid.away && mid.y > 4 && mid.y < mid.to - 4, JSON.stringify(mid))
  check('while it slides, the window\'s shape reaches from the bar\'s place to the bottom edge (never cut off on its way)', z.rects.some(r => r[1] <= restAsk[1] - 40 && r[3] === 1080 && r[0] <= restAsk[0] && r[2] >= restAsk[2]), JSON.stringify(z.rects))
  await picture('23-hiding-midway', 'max')
  check('and the keyboard goes back to the app you were in (bar.back)', barAsked.slice(b0).some(q => q.t === 'bar.back'))
  await nap(700); z = await zone(); const tb = await box(bar, '#bartab'), hs = await bar.js('window.__bar3d.hidden()')
  const fps = await bar.js(`(() => { const t = window.__fps, g = t.slice(1).map((v, i) => v - t[i]); return { frames: t.length, fps: Math.round((t.length - 1) / ((t.at(-1) - t[0]) / 1000)), longest: Math.round(Math.max(...g)) } })()`)
  console.log('note  the slide drew ' + fps.fps + ' frames a second (' + fps.frames + ' frames, the longest gap ' + fps.longest + ' ms)')
  check('the slide runs smoothly: about 60 frames a second or more, no frame held long', fps.fps >= 50 && fps.longest < 50, JSON.stringify(fps))
  check('then it is gone: only the slim tab shows, at the bottom in the middle', hs.gone && !hs.moving && !!tb && tb[3] === 1080 && Math.abs((tb[0] + tb[2]) / 2 - 960) < 2 && tb[3] - tb[1] <= 30, JSON.stringify([hs, tb]))
  check('the window is shaped to the tab alone: a click where the bar was reaches the app', z.rects.length === 1 && covers(z, tb) && area(z) < 200 * 40 && !z.rects.some(r => r[1] < restAsk[3] && r[3] > restAsk[1] && r[2] > restAsk[0] && r[0] < restAsk[2] && r[1] < 1040), JSON.stringify(z.rects))
  check('the Spotify pill slid away with the bar', !restCard || await bar.js(`document.querySelector('#pill .pcard').getBoundingClientRect().top >= 1080 || getComputedStyle(document.querySelector('#pill')).opacity === '0'`), restCard)
  o = await outside(); check('nothing is drawn outside the tab', o.n === 0, JSON.stringify(o) + (o.n ? await bar.js(`(() => { const q = document.getElementById('quickout'), b = document.getElementById('bar'); return JSON.stringify({ body: document.body.className, bar: getComputedStyle(b).opacity, bt: getComputedStyle(b).transform, par: q.parentElement.id, qh: q.hidden, anims: document.getAnimations().map(a => (a.effect?.target?.id || '?') + ':' + a.playState + ':' + (a.id || a.animationName || a.transitionProperty)) }) })()`) : ''))
  /* the bar hidden, with the Spotify and Discord pills, the limits pill and a notification there: the window holds the tab and what is
     really on the screen, and nothing over empty screen (seen: each rect stands round something drawn, within a panel's shadow room) */
  const drawnBoxes = () => bar.js(`(() => { const o = [], op = n => { let v = 1; for (let e = n; e && e.nodeType === 1; e = e.parentElement) v *= +getComputedStyle(e).opacity; return v }
    for (const n of document.querySelectorAll('#bartab, #note3d > *, .quotaPill:not([hidden]) .quotaCard, .quotaPill[aria-expanded=true] .quotaDetails, #pill .pcard, #discordpill, #island, #ask, #convs')) { const r = n.getBoundingClientRect(), cs = getComputedStyle(n)
      if (n.hidden || !n.getClientRects().length || r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || op(n) < .05 || r.top >= innerHeight || r.bottom <= 0 || r.left >= innerWidth || r.right <= 0) continue
      if (n.id === 'ask' && document.body.classList.contains('askshut')) continue; o.push([r.left, r.top, r.right, r.bottom].map(Math.round)) } return o })()`)
  const onlyDrawn = (z, d) => z.rects.every(r => d.some(b => r[0] >= b[0] - 110 && r[1] >= b[1] - 110 && r[2] <= b[2] + 110 && r[3] <= b[3] + 110))
  toBar({ t: 'limits', at: Date.now(), plan: 'max', list: [{ key: 'five_hour', name: 'Five hours', pct: 38, resets: Date.now() + 7.2e6, span: 1.8e7 }, { key: 'seven_day', name: 'This week', pct: 61, resets: Date.now() + 2.6e8, span: 6.048e8 }, { key: 'seven_day_opus', name: 'Fable week', pct: 12, resets: Date.now() + 2.6e8, span: 6.048e8 }] }); await nap(500)
  { z = await zone(); const d = await drawnBoxes(); check('hidden, with the Spotify and Discord pills and the limits pill there: the window holds only the tab', z.rects.length === 1 && covers(z, tb) && area(z) < 200 * 40 && onlyDrawn(z, d), JSON.stringify([z.rects, d])) }
  ev('note.added', { note: { id: 91, app: 'Mail', title: 'Hello', body: 'A new message', time: Date.now() }, pop: true, unread: 1 }); await nap(900)
  { z = await zone(); const d = await drawnBoxes(), nb = await box(bar, '#note3d > *'); check('and with a notification up: the tab and the notification, nothing over empty screen', covers(z, tb) && (!nb || covers(z, nb)) && onlyDrawn(z, d), JSON.stringify([z.rects, d])) }
  ev('note.removed', { note: 91, unread: 0 }); await bar.js(`document.querySelectorAll('#note3d > *').forEach(n => n.remove()); 1`); await nap(600)
  /* the limits pill opened: the window holds the whole opened card at once (before its glass springs open), and at the end */
  const limOpen = async tag => {
    const r = await bar.js(`(async () => { const p = document.querySelector('.quotaPill'); if (!p || p.hidden || !p.getClientRects().length) return null; p.dispatchEvent(new PointerEvent('pointerenter')); const c = p.querySelector('.quotaCard').getBoundingClientRect(), d = p.querySelector('.quotaDetails').getBoundingClientRect(), goal = [Math.min(c.left, d.left), Math.min(c.top, d.top), Math.max(c.right, d.right), Math.max(c.bottom, d.bottom)].map(Math.round), first = window.__barwin.sent().rects; await new Promise(f => requestAnimationFrame(() => f())); const c1 = p.querySelector('.quotaCard').getBoundingClientRect(); return { goal, first, c1: [c1.left, c1.top, c1.right, c1.bottom].map(Math.round) } })()`)
    const inZ = (rs, b) => rs.some(q => q[0] <= b[0] + 1 && q[1] <= b[1] + 1 && q[2] >= b[2] - 1 && q[3] >= b[3] - 1)
    check(tag + ': the limits pill opening is inside the window from its first frame', !!r && r.goal[3] - r.goal[1] > 100 && inZ(r.first, r.goal) && inZ(r.first, r.c1), JSON.stringify(r))
    await nap(1200); const zz = await zone(), end = await box(bar, '.quotaPill .quotaCard')
    check(tag + ': and opened all the way, still all inside it', !!end && !!r && end[3] - end[1] > 100 && Math.abs(end[1] - r.goal[1]) <= 3 && covers(zz, end), JSON.stringify([end, r?.goal, zz.rects]))
    await bar.js(`document.querySelector('.quotaPill')?.dispatchEvent(new PointerEvent('pointerleave')); 1`); await nap(900) }
  check('"where is the taskbar?" keeps its answer: bar.set is the bar\'s own place, not where it slid', JSON.stringify(last('bar.set')?.bar) === barSet, JSON.stringify(last('bar.set')))
  check('hidden is remembered (prefs.barHidden)', toEngine.some(m => m.t === 'prefs' && m.prefs?.barHidden === true))
  await picture('24-hidden-tab', 'max'); await picture('24-hidden-tab-zone', 'max', true)
  { const t = await keyAt(bar, '#bartab'); await mouse(bar, 'mouseMoved', t.x, 1076); await nap(170) }
  check('under the mouse the tab opens into "Show the bar" at once', await bar.js(`getComputedStyle(document.querySelector('#bartab>span')).opacity === '1'`)); await picture('25-tab-hover', 'max')
  await nap(850); const nr = await bar.js('window.__bar3d.hidden()')
  check('resting on the tab a quarter of a second brings the bar up (still hidden by choice: it goes again when the pointer leaves)', nr.near && nr.pref && !nr.away && !nr.moving, JSON.stringify(nr)); await picture('25b-tab-rest-reveal', 'max')
  check('brought up so, the drop-down key offers to keep it shown', /^Keep the bar shown/.test(await bar.js(`document.querySelector('#hide3dkey').dataset.name`)))
  await mouse(bar, 'mouseMoved', 960, 980); await nap(1000); check('while the pointer stays near the bar, it stays', !(await bar.js('window.__bar3d.hidden()')).away)
  await mouse(bar, 'mouseMoved', 960, 300); await nap(1300); const gn = await bar.js('window.__bar3d.hidden()')
  check('the pointer away from it: it slides away again by itself', gn.gone && !gn.near, JSON.stringify(gn))
  winKey('launcher'); await nap(900); z = await zone(); p = await box(bar, '#launcher'); const peekA = await box(bar, '#ask')
  check('the Win key while it is hidden: the launcher opens, and the bar comes up under it', !!p && await bar.js(`window.__launcher.open === 'launcher' && !window.__bar3d.hidden().away`) && covers(z, p) && z.keys && JSON.stringify(peekA) === JSON.stringify(restAsk), JSON.stringify([p, peekA, restAsk]))
  check('the launcher stands just where it stands with the bar shown (placed by the bar\'s own place)', !!p && p[3] <= restAsk[1] && p[3] > restAsk[1] - 200, JSON.stringify([p, restAsk])); await picture('26-launcher-while-hidden', 'max')
  await key(bar, 'Escape', 'Escape', 27); await nap(900)
  check('closing it slides the bar away again', (await bar.js('window.__bar3d.hidden()')).gone && (await zone()).rects.length === 1)
  await click(bar, '#bartab'); await nap(140); const up = await bar.js(`(() => { const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#bar')).transform); return { y: m.m42, ...window.__bar3d.hidden() } })()`)
  check('a click on the tab slides the bar back up', up.moving && !up.away && !up.pref && up.y > 2, JSON.stringify(up)); await picture('27-showing-midway', 'max')
  await nap(700); z = await zone(); check('and it is back in its place, the window shaped to it again, the pill too', !(await bar.js('window.__bar3d.hidden()')).moving && JSON.stringify(await box(bar, '#ask')) === JSON.stringify(restAsk) && covers(z, await bar.js(`document.body.classList.contains('askshut')`) ? await box(bar, '#shelf3d') : restAsk) /* put away, the docked pill is what shows (its #ask box is wider than it) */ && (!restCard || (await box(bar, '#pill .pcard')).every((v, i) => Math.abs(v - restCard[i]) <= 10)) /* same place beside the bar (its why() is the same); its card's own shape spring settles a few pixels either way */, JSON.stringify([z.rects, await box(bar, '#pill .pcard'), restCard, await box(bar, '#ask'), restAsk, await bar.js('window.__bar3d.hidden()')]) + ' ' + pillWhy0 + ' / ' + await bar.js('JSON.stringify(window.__pill?.why?.())'))
  check('shown is remembered too', toEngine.filter(m => m.t === 'prefs' && 'barHidden' in (m.prefs ?? {})).at(-1)?.prefs.barHidden === false)
  await bar.js(`window.__askOpen?.(true); 1`); await nap(1200); await limOpen('the bar shown, the typing bar open'); await bar.js(`window.__askOpen?.(false); 1`); await nap(1200)
  { /* hidden, with Conversations open: the typing bar alone, no keys or pills over it; the open chat reaches down to just above it */
    await mouse(bar, 'mouseMoved', 960, 300); await bar.js(`window.__bar3d.hide(true); 1`); await nap(1000); await desk.js(`window.__go('chat')`); await nap(1400); z = await zone()
    const st = await bar.js(`(() => { const a = document.querySelector('#ask').getBoundingClientRect(), s = document.querySelector('#say'), P = document.querySelector('#pill .pcard'); return { ...window.__bar3d.hidden(), typing: document.body.classList.contains('askopen') && !!s.offsetParent && a.height > 20 && a.bottom <= 1080, keys: getComputedStyle(document.querySelector('#shelf3d')).visibility, pill: !P || P.getBoundingClientRect().top >= 1080 || getComputedStyle(document.querySelector('#pill')).opacity === '0', ask: [a.left, a.top, a.right, a.bottom].map(Math.round) } })()`), tb2 = await box(bar, '#bartab'), pb = await desk.js(`Math.round(document.querySelector('section.panel[data-id=chat]').getBoundingClientRect().bottom)`)
    check('hidden, then Conversations: the typing bar comes up by itself, the keys and the pills stay away', st.pref && st.lone && !st.away && !st.gone && st.typing && st.keys === 'hidden' && st.pill, JSON.stringify(st))
    check('and the slim tab still shows, to bring the keys back', !!tb2 && tb2[3] === 1080, JSON.stringify(tb2))
    check('the window is shaped to the typing bar alone (and the tab): nothing where the keys stood', z.rects.length >= 1 && z.rects.every(r => (r[1] >= st.ask[1] - 90 && r[0] >= st.ask[0] - 40 && r[2] <= st.ask[2] + 40) || (tb2 && r[1] >= tb2[1] - 10)) && z.rects.some(r => r[1] <= st.ask[1] && r[3] >= st.ask[3]), JSON.stringify([z.rects, st.ask]))
    { const d = await drawnBoxes(); check('  and nothing of it stands over empty screen (the typing bar\'s glass and the limits pill only)', onlyDrawn(z, d) && !z.rects.some(r => r[1] < st.ask[1] - 60), JSON.stringify([z.rects, d])) }
    await limOpen('hidden, the typing bar alone')
    check('the open chat reaches down to just above the typing bar: no gap left where the keys were', pb <= st.ask[1] - 4 && pb >= st.ask[1] - 30, pb + ' / ' + st.ask[1])
    await picture('29-hidden-typing-bar-alone', 'desk', true, true)
    await desk.js(`window.__go('core')`); await nap(1400); z = await zone(); const lf = await bar.js('window.__bar3d.hidden()')
    check('leaving Conversations slides the typing bar away again: only the tab is left', lf.gone && !lf.lone && z.rects.length === 1, JSON.stringify([lf, z.rects]))
    await desk.js(`window.__go('chat')`); await nap(1400); await key(bar, 'Escape', 'Escape', 27); await nap(1400); const pf = await desk.js(`Math.round(document.querySelector('section.panel[data-id=chat]').getBoundingClientRect().bottom)`), gf = await bar.js('window.__bar3d.hidden()')
    check('the typing bar put away too (Escape): it is all gone and the chat takes the whole height', gf.gone && !gf.lone && pf >= 1040, pf + ' ' + JSON.stringify(gf))
    await desk.js(`window.__go('core')`); await nap(900); await bar.js(`window.__bar3d.hide(false); 1`); await nap(1000) }
  if (SHOTS) { /* a frame sequence of the slide, both ways: the bottom of the screen every few dozen milliseconds, stacked in one picture */
    const strip = async (name, go, n, gap) => { const shots = []; const t0 = Date.now(); await go(); for (let i = 0; i < n; i++) { const st = Date.now(); shots.push([Date.now() - t0, await capture(bar)]); const w = gap - (Date.now() - st); if (w > 0) await nap(w) }
      const out = await comp.js(`(async () => { const L = ${JSON.stringify(shots.map(x => x[1]))}, T = ${JSON.stringify(shots.map(x => x[0]))}; const ld = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = s }); const back = await ld(${JSON.stringify(maxPic)}); const c = document.createElement('canvas'); c.width = 1300; c.height = 250 * L.length; const g = c.getContext('2d'); for (let k = 0; k < L.length; k++) { const im = await ld('data:image/png;base64,' + L[k]); g.drawImage(back, 300, 830, 1300, 250, 0, k * 250, 1300, 250); g.drawImage(im, 300, 830, 1300, 250, 0, k * 250, 1300, 250); g.fillStyle = '#ff2bd6'; g.font = '600 22px Segoe UI'; g.fillText(T[k] + ' ms', 12, k * 250 + 30); g.fillRect(0, k * 250 + 248, 1300, 2) } return c.toDataURL('image/png').split(',')[1] })()`)
      fs.writeFileSync(path.join(SHOTS, 'barwin-' + name + '.png'), Buffer.from(out, 'base64')) }
    await strip('28-frames-hiding', () => bar.js(`window.__bar3d.hide(true); 1`), 9, 45); await nap(500)
    await strip('29-frames-showing', () => bar.js(`window.__bar3d.hide(false); 1`), 12, 45); await nap(500)
  }
  await bar.js(`window.__ws.prefs = { ...window.__ws.prefs, calm: true }; true`); await click(bar, '#hide3dkey'); await nap(60)
  const fd = await bar.js('window.__bar3d.hidden()'); check('with Less motion it fades instead of sliding', fd.moving && await bar.js(`document.body.classList.contains('barfade') && !document.body.classList.contains('barslide')`), JSON.stringify(fd))
  await nap(500); check('and is gone just as quickly', (await bar.js('window.__bar3d.hidden()')).gone)
  await bar.js(`window.__ws.prefs = { ...window.__ws.prefs, calm: false }; true`)
  await bar.cdp('Page.reload'); await until(bar, 'window.__bar3d?.on && window.__barwin && window.__ws?.up', 30000); answer('windows', [win(0, { active: true }), win(1)]); answer('tray', trays); await nap(1500)
  const again = await bar.js('window.__bar3d.hidden()'); check('remembered across a restart: the bar\'s page starts with the bar hidden, no slide', again.pref && again.gone && !again.moving, JSON.stringify(again))
  await bar.js(`window.__bar3d.hide(false); true`); await nap(700); check('and Settings can bring it back', !(await bar.js('window.__bar3d.hidden()')).away)
  ev('fullscreen', { device: '\\\\.\\DISPLAY1', on: true, hwnd: 777, app: 'game' }); await nap(300); z = await zone(); check('a full-screen game still makes the bar step aside (only a note may show over it)', !z.rects.some(r => r[3] > restAsk[1] && r[1] < restAsk[3] && r[2] > restAsk[0] && r[0] < restAsk[2]), JSON.stringify(z.rects))
  ev('fullscreen', { device: '\\\\.\\DISPLAY1', on: false }); await nap(300)
  check('Settings > System has "Open apps full screen" and "Hide the 3D bar" in this edition', await bar.js(`(() => { document.querySelector('#gear').click(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'System')?.click(); const t = [...document.querySelectorAll('#settings label.set b')].map(b => b.textContent); document.querySelector('#gear').click(); return t.includes('Open apps full screen') && t.includes('Hide the 3D bar') })()`))
  await desk.js(`(() => { document.querySelector('#gear').click(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'System')?.click(); return 1 })()`); await nap(300)
  check('and not on the desktop\'s page of the split (it has no bar to hide there)', await desk.js(`(() => { const t = [...document.querySelectorAll('#settings label.set b')].map(b => b.textContent); document.querySelector('#gear').click(); return !t.includes('Hide the 3D bar') })()`))
  const f0 = asks('windows.fill').length; await bar.js(`window.__bar3d.fill(false); true`); await nap(300)
  check('switching "Open apps full screen" off tells the core and is remembered', asks('windows.fill').length > f0 && last('windows.fill').on === false && toEngine.some(m => m.t === 'prefs' && m.prefs?.appsFull === false)); await bar.js(`window.__bar3d.fill(true); true`)
  check('neither page threw an error while hiding and showing', !logs.length, logs.join('\n').slice(0, 800))

  await bar.js(`document.querySelector('#brain')?.click(); 1`); await new Promise(r => setTimeout(r, 900))
  check('the AI team opens on the bar\'s window with its AIs drawn on its own canvas (the scene isn\'t drawn there)', await bar.js(`(() => { const t = document.querySelector('#team'); return !!t && !t.classList.contains('stage') && !!t.querySelector('canvas') && !S?.teamError })()`.replace('S?.teamError', 'window.__S?.teamError')), await bar.js(`(() => { const t = document.querySelector('#team'); return t ? t.className + ' canvas:' + !!t.querySelector('canvas') : 'no #team' })()`))
  check('and it is inside the window\'s clickable area', (await zone()).rects.some(r => r[2] - r[0] > 600 && r[3] - r[1] > 400))
  await bar.js(`document.querySelector('#team .foot .btn:last-child')?.click(); 1`); await new Promise(r => setTimeout(r, 500))
  // ---- the Day look: the bar at the top of the screen
  zones.length = 0; barAsked.length = 0
  await desk.cdp('Page.navigate', { url: BASE() + '/day/index.html' }); await bar.cdp('Page.navigate', { url: BASE() + '/day/index.html?s=0&n=1&bar=1' })
  await until(bar, 'window.__bar3d?.on && window.__barwin', 30000); await until(desk, 'window.__bar3d?.on', 30000); await nap(2500)
  answer('windows', [win(0, { active: true }), win(1), win(2)]); answer('tray', trays); await nap(1200); await away(bar)
  { const k = await box(bar, '#shelf3d'), d = await bar.js(`parseFloat(getComputedStyle(document.querySelector('#shelf3d')).getPropertyValue('--dockin')) || 0`); check('Day: put away, the app pill docks at the top edge, in the middle (its glass 8-16 px down)', !!k && k[1] + d >= 8 && k[1] + d <= 16 && Math.abs((k[0] + k[2]) / 2 - 960) <= 1, JSON.stringify(k) + ' dockin ' + d) }
  await bar.js(`document.getElementById('tiffany3d').click(); 1`); await nap(1100); z = await zone(); a = await box(bar, '#ask')
  check('Day: the bar stands at the top, on the bar\'s window, where the desktop\'s page keeps its place', a && a[1] < 200 && covers(z, a) && (await desk.js(`Math.round(document.querySelector('#ask').getBoundingClientRect().top)`)) === a[1], JSON.stringify(a))
  const dr = last('bar.set'); check('Day: the strip at the top is what the core keeps free (edge: top)', dr?.edge === 'top' && dr.bar.T === 0 && dr.bar.B > a[3] && dr.bar.B < 400, JSON.stringify(dr))
  o = await outside(); check('Day: everything drawn is inside the zone', o.n === 0, JSON.stringify(o)); await picture('18-day-over-app'); await picture('19-day-over-desktop', 'desk')
  winKey('quick'); await nap(900); z = await zone(); p = await box(bar, '#qs3d')
  check('Day: quick settings open below the bar, in front, inside the zone', !!p && p[1] > a[3] && covers(z, p) && z.keys, JSON.stringify(p)); await picture('20-day-quick-settings'); await key(bar, 'Escape', 'Escape', 27)
} catch (e) { check('the checks ran without an error', false, e.stack) }
finally { try { ed.kill() } catch {} try { E.kill() } catch {} web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
