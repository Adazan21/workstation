// The whole-desktop edition's typing helpers on the real screen (app/looks/shared/typing.js): Win+V's clipboard history, Win+.'s emoji, symbols
// and kaomoji, Win+H's voice typing, and the snip's note, all on the bar's own window in front of apps (barwin.js). The same stand-in host as
// shell-barwin-page-test.mjs (Workstation.cs's rules for the desktop's page and the bar's), the real engine with temp data, both real pages in
// headless Edge with the real graphics card, muted, on a fresh profile; the shell core's side is answered by hand, so nothing watches the
// clipboard or types anywhere and nothing opens on the person's screen.
//   node tests/shell-typing-page-test.mjs           (temp folders only)
//   node tests/shell-typing-page-test.mjs --shots   (also saves pictures in shots\: each tab over a stand-in app, the tones, voice typing, the snip's note)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-typing-'))), data = path.join(tmp, 'data')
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
  async function picture(name, under = 'app', outline = false) {
    if (!SHOTS) return; const top = await capture(bar), back = under === 'desk' ? 'data:image/png;base64,' + await capture(desk) : under === 'max' ? maxPic : appPic, z = zones.at(-1) ?? { rects: [] }
    const out = await comp.js(`(async () => { const ld = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = s }); const [a, b] = await Promise.all([ld(${JSON.stringify(back)}), ld('data:image/png;base64,${top}')]); const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const g = c.getContext('2d'); g.drawImage(a, 0, 0); g.drawImage(b, 0, 0); if (${outline}) { g.strokeStyle = '#ff2bd6'; g.lineWidth = 2; g.setLineDash([8, 5]); for (const r of ${JSON.stringify(z.rects)}) g.strokeRect(r[0] + 1, r[1] + 1, r[2] - r[0] - 2, r[3] - r[1] - 2) } return c.toDataURL('image/png').split(',')[1] })()`)
    fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'typing-' + name + '.png'), Buffer.from(out, 'base64'))
    const near = await comp.js(`(async () => { const i = new Image(); await new Promise(r => { i.onload = r; i.src = 'data:image/png;base64,${out}' }); const c = document.createElement('canvas'); c.width = 1860; c.height = 600; c.getContext('2d').drawImage(i, 340, 600, 1240, 400, 0, 0, 1860, 600); return c.toDataURL('image/png').split(',')[1] })()`)
    fs.writeFileSync(path.join(SHOTS, 'typing-' + name + '-near.png'), Buffer.from(near, 'base64'))
  }
  /* what the bar's page draws outside its zone: nothing at all (or it would show where a click does not reach it) */
  async function outside() {
    const top = await capture(bar), z = zones.at(-1) ?? { rects: [] }
    return comp.js(`(async () => { const i = new Image(); await new Promise(r => { i.onload = r; i.src = 'data:image/png;base64,${top}' }); const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, 1920, 1080).data, R = ${JSON.stringify(z.rects)}; let n = 0, all = 0, first = null; for (let y = 0; y < 1080; y += 2) for (let x = 0; x < 1920; x += 2) { const a = d[(y * 1920 + x) * 4 + 3]; if (a > 0) all++; if (a > 10 && !R.some(r => x >= r[0] && x < r[2] && y >= r[1] && y < r[3])) { n++; first ??= [x, y, a] } } return { n, all, first } })()`)
  }

  // ==== the typing helpers
  check('the bar\'s page has the typing helpers, the desktop\'s page shows none of them', await bar.js('!!window.__typing') && await desk.js('!window.__typing || !window.__typing.open()'))
  const TGT = win(3).hwnd /* Notepad, the app you were in */
  await bar.js(`import('/shared/link.js').then(l => { window.__tt = []; for (const t of ['typing.open', 'typing.closed', 'typing.sent', 'typing.pasted', 'typing.tab']) l.on(t, m => { const x = { ...m, at: performance.now() }; window.__tt.push(x); if (t === 'typing.open') requestAnimationFrame(() => requestAnimationFrame(() => { x.drawn = performance.now() })) }) }); window.__wvL.unshift(e => { if (e.data?.ev === 'keys') window.__k0 = performance.now() }); true`)
  /* from the key's message arriving to the panel drawn: the panel says it opened, then two frames (the first one with it on screen) */
  const opened = async () => { await until(bar, `window.__tt.some(x => x.t === 'typing.open' && x.at >= window.__k0 && x.drawn)`, 5000); return bar.js(`Math.round((window.__tt.filter(x => x.t === 'typing.open' && x.at >= window.__k0).at(-1).drawn - window.__k0) * 10) / 10`) }
  const CLIP = [
    { key: 't1', kind: 'text', text: 'Meet at the station at 6:15, platform 4. Bring the tickets!', at: Date.now() - 40e3, pinned: false, from: 'notepad' },
    { key: 'i1', kind: 'image', thumb: pic('#e8743b', '📷'), w: 1280, h: 720, text: '', at: Date.now() - 5 * 60e3, pinned: false, from: 'WorkstationShell' },
    { key: 'f1', kind: 'files', files: ['C:\\Users\\me\\Documents\\Quarterly report.docx', 'C:\\Users\\me\\Pictures\\cat.jpg'], text: 'Quarterly report.docx, cat.jpg', at: Date.now() - 2 * 3600e3, pinned: false, from: 'WorkstationShell' },
    { key: 't2', kind: 'text', text: 'git commit -m "Fix the login page"\nnpm test', at: Date.now() - 26 * 3600e3, pinned: true, from: 'Code' },
    { key: 't3', kind: 'text', text: 'hello@example.com', at: Date.now() - 3 * 86400e3, pinned: false },
  ]
  let z, p, r
  // ---- Win+V: the clipboard history
  await bar.js('window.__tt.length = 0; true'); ev('keys', { action: 'clipboard', target: TGT }); const coldClip = await opened()
  await until(bar, `true`, 300); answer('clip.list', { on: true, items: CLIP }); await nap(500)
  p = await box(bar, '#type3d'); z = await zone()
  check('Win+V opens the clipboard history on the bar\'s window, in front of apps', !!p && await bar.js(`window.__typing.open() === 'clip'`) && covers(z, p), JSON.stringify(p))
  check('it takes the keyboard (so you can search it), and only there', z.keys === true && await desk.js(`!document.querySelector('#type3d:not([hidden])')`))
  check('the search line has the keyboard', await bar.js(`document.activeElement?.id === 'tfind'`))
  check('every item is a card: text, a picture, files, a pinned one', await bar.js(`document.querySelectorAll('#type3d .tycard').length === 5 && !!document.querySelector('#type3d .tycard img.typic') && !!document.querySelector('#type3d .tyfiles') && document.querySelectorAll('#type3d .tycard.pinned').length === 1`))
  check('the foot says where Enter pastes it: the app you were in', await bar.js(`document.querySelector('#type3d .tyfoot').textContent.includes('into Notepad')`), await bar.js(`document.querySelector('#type3d .tyfoot').textContent`))
  check('with Clear all (only when something is unpinned)', await bar.js(`!!document.querySelector('#type3d [data-k=clear]')`))
  console.log(`note  Win+V to the panel on screen: ${coldClip} ms (the message's arrival to the second frame after)`)
  await picture('01-clipboard')
  await key(bar, 'ArrowDown', 'ArrowDown', 40); await nap(400); await picture('02-clipboard-selected')
  check('the arrows move the lit glass to the next card', await bar.js(`window.__typing.sel() === 1 && document.querySelector('#type3d .tysel').classList.contains('on')`))
  await bar.js(`(() => { const f = document.getElementById('tfind'); f.value = 'station'; f.dispatchEvent(new Event('input')); return 1 })()`); await nap(200)
  check('typing searches what you copied', await bar.js(`document.querySelectorAll('#type3d .tycard').length === 1 && document.querySelector('#type3d .tycard').dataset.key === 't1'`))
  await key(bar, 'Enter', 'Enter', 13); await nap(300)
  r = last('clip.paste'); check('Enter pastes it into the app you were in', r && r.key === 't1' && +r.target === TGT, JSON.stringify(r))
  z = await zone(); check('and the panel goes, giving the keyboard back (the core then presses Ctrl+V there)', !(await box(bar, '#type3d')) && z.keys === false)
  answer('clip.paste', { pasted: true, typed: true, ms: 120 })
  ev('keys', { action: 'clipboard', target: TGT }); const warmClip = await opened(); answer('clip.list', { on: true, items: CLIP }); await nap(500)
  console.log(`note  Win+V again: ${warmClip} ms`)
  await bar.js(`document.querySelector('#type3d .tycard[data-key=t3]').dispatchEvent(new PointerEvent('pointerenter')); document.querySelector('#type3d .tycard[data-key=t3] .typinb').click(); 1`); await nap(200)
  r = last('clip.pin'); check('the pin on a card pins it', r && r.key === 't3' && r.on === true, JSON.stringify(r)); answer('clip.pin', { pinned: true }); await nap(700)
  check('and it shows pinned', await bar.js(`document.querySelector('#type3d .tycard[data-key=t3]').classList.contains('pinned') && document.querySelector('#type3d .tycard[data-key=t3] .typinb').getAttribute('aria-pressed') === 'true'`))
  await bar.js(`document.querySelector('#type3d .tycard[data-key=t1] .tyact:not(.typinb)').click(); 1`); await nap(200); r = last('clip.remove'); check('the × removes one', r && r.key === 't1', JSON.stringify(r))
  answer('clip.remove', true); await nap(600); check('and its card goes', await bar.js(`!document.querySelector('#type3d .tycard[data-key=t1]') && document.querySelectorAll('#type3d .tycard').length === 4`))
  await bar.js(`document.querySelector('#type3d [data-k=clear]').click(); 1`); await nap(200); check('Clear all asks the core to clear (it keeps the pinned)', !!last('clip.clear'))
  answer('clip.clear', { removed: 2 }); await nap(100); answer('clip.list', { on: true, items: CLIP.filter(x => x.key === 't2' || x.key === 't3').map(x => ({ ...x, pinned: true })) }); await nap(600)
  check('then only the pinned ones are left, and no Clear all', await bar.js(`document.querySelectorAll('#type3d .tycard').length === 2 && !document.querySelector('#type3d [data-k=clear]')`))
  ev('clip.changed', { count: 2 }); await nap(300); check('the list is read again when the clipboard changes', asks('clip.list').filter(q => !q.answered).length === 1); answer('clip.list', { on: true, items: [] }); await nap(500)
  check('nothing copied: it says how to fill it', await bar.js(`document.querySelector('#type3d .tynone')?.textContent.includes('Ctrl+C')`)); await picture('03-clipboard-empty')
  await key(bar, 'Escape', 'Escape', 27); await nap(300); z = await zone(); check('Escape closes it and gives the keyboard back', !(await box(bar, '#type3d')) && z.keys === false)
  ev('keys', { action: 'clipboard', target: TGT }); await opened(); answer('clip.list', { on: false, items: [] }); await nap(500)
  check('with Windows\' clipboard history off, it says so, with Turn on and Not now to tap', await bar.js(`(() => { const n = document.querySelector('#type3d .tynone'); return !!n && n.textContent.includes('off') && !!n.querySelector('[data-k=clip-on]') && [...n.querySelectorAll('button')].some(b => b.textContent === 'Not now') })()`))
  await picture('04-clipboard-off'); await bar.js(`document.querySelector('#type3d [data-k=clip-on]').click(); 1`); await nap(200); r = last('clip.on'); check('Turn on asks the core to switch it on', r && r.on === true, JSON.stringify(r))
  answer('clip.on', { on: true }); await nap(100); answer('clip.list', { on: true, items: CLIP }); await nap(500); check('and the list shows', await bar.js(`document.querySelectorAll('#type3d .tycard').length === 5`))
  ev('keys', { action: 'clipboard', target: TGT }); await nap(400); check('Win+V again closes it', !(await box(bar, '#type3d')))

  // ---- Win+.: emoji
  await nap(700) /* a moment after the last panel closed, as a person would be (the emoji are made unseen then) */
  if (process.env.PROBE) { console.log('probe', JSON.stringify(await bar.js(`new Promise(r => { const t = performance.now(); window.__typing.show('emoji', 1); const a = performance.now(); void document.querySelector('#type3d').offsetHeight; const b = performance.now(); requestAnimationFrame(() => { const c = performance.now(); requestAnimationFrame(() => r([a - t, b - a, c - b, performance.now() - c].map(Math.round))) }) })`))); await key(bar, 'Escape', 'Escape', 27); await nap(700) }
  ev('keys', { action: 'emoji', target: TGT }); const coldEmoji = await opened(); await nap(600)
  check('Win+. opens the emoji tab, with groups to jump to and every emoji', await bar.js(`window.__typing.open() === 'emoji' && document.querySelectorAll('#type3d .tyj').length === 9 && document.querySelectorAll('#type3d .tych').length > 1800`), await bar.js(`document.querySelectorAll('#type3d .tych').length`))
  console.log(`note  Win+. to the emoji panel on screen, the first time (the emoji list loads): ${coldEmoji} ms`)
  await picture('05-emoji')
  const searchMs = await bar.js(`(() => { const f = document.getElementById('tfind'), t = performance.now(); f.value = 'thumbs'; f.dispatchEvent(new Event('input')); return Math.round((performance.now() - t) * 10) / 10 })()`)
  const allMs = await bar.js(`(() => { const f = document.getElementById('tfind'), t = performance.now(); f.value = ''; f.dispatchEvent(new Event('input')); const a = performance.now(); void document.querySelector('#type3d .tybody').offsetHeight; return [Math.round((a - t) * 10) / 10, Math.round((performance.now() - a) * 10) / 10] })()`)
  console.log(`note  every emoji drawn again: ${allMs[0]} ms to make, ${allMs[1]} ms to lay out`)
  await bar.js(`(() => { const f = document.getElementById('tfind'); f.value = 'thumbs'; f.dispatchEvent(new Event('input')); return 1 })()`)
  console.log(`note  a search over all ${await bar.js(`window.__typing ? 1906 : 0`)} emoji drawn in ${searchMs} ms`)
  check('searching finds by name and by word ("thumbs")', await bar.js(`[...document.querySelectorAll('#type3d .tych')].some(b => b.textContent === '👍') && document.querySelectorAll('#type3d .tych').length < 10`))
  await bar.js(`(() => { const f = document.getElementById('tfind'); f.value = 'happy'; f.dispatchEvent(new Event('input')); return 1 })()`); await nap(100)
  check('and by what it means ("happy" finds smiling faces)', await bar.js(`[...document.querySelectorAll('#type3d .tych')].filter(b => ['😀', '😃', '😄', '😊'].includes(b.textContent)).length >= 3`))
  await bar.js(`(() => { const f = document.getElementById('tfind'); f.value = 'thumbs up'; f.dispatchEvent(new Event('input')); return 1 })()`); await nap(100)
  await bar.js(`document.querySelector('#type3d .tytone').click(); 1`); await nap(500)
  check('the skin tone button shows six tones to tap', await bar.js(`document.querySelectorAll('#type3d .tytn').length === 6`)); await picture('06-emoji-tones')
  await bar.js(`document.querySelectorAll('#type3d .tytn')[3].click(); 1`); await nap(400)
  check('a tone picked is kept with your settings', toEngine.some(m => m.t === 'prefs' && m.prefs?.emojiTone === 3))
  check('and the emoji that take one show it', await bar.js(`document.querySelector('#type3d .tych').textContent === '👍🏽' && document.querySelector('#type3d .tytone').textContent === '✋🏽'`), await bar.js(`document.querySelector('#type3d .tych')?.textContent`))
  await picture('07-emoji-search-tone'); await key(bar, 'Enter', 'Enter', 13); await nap(300)
  r = last('type.text'); check('Enter types it into the app you were in, whole, with its tone', r && r.text === '👍🏽' && +r.target === TGT, JSON.stringify(r))
  check('the panel closes for it (the core types once the app has the keyboard again)', !(await bar.js('window.__typing.open()')) && (await zone()).keys === false); answer('type.text', { typed: true, ms: 40, keys: 4 })
  check('and it is kept as recently used', toEngine.some(m => m.t === 'prefs' && m.prefs?.recentEmoji?.[0] === '👍🏽'))
  ev('keys', { action: 'emoji', target: TGT }); const warmEmoji = await opened(); await nap(500); console.log(`note  Win+. again: ${warmEmoji} ms`)
  { const t = []; for (let i = 0; i < 12; i++) { await key(bar, 'Escape', 'Escape', 27); await nap(250); await bar.js('window.__tt.length = 0; true'); ev('keys', { action: i % 2 ? 'clipboard' : 'emoji', target: TGT }); t.push([i % 2, await opened()]); if (i % 2) answer('clip.list', { on: true, items: CLIP }); await nap(300) }
    const med = l => l.sort((a, b) => a - b)[l.length >> 1]; console.log(`note  opening, 6 times each: emoji median ${med(t.filter(x => !x[0]).map(x => x[1]))} ms, clipboard median ${med(t.filter(x => x[0]).map(x => x[1]))} ms (all: ${t.map(x => x[1]).join(', ')})`)
    await key(bar, 'Escape', 'Escape', 27); await nap(250); ev('keys', { action: 'emoji', target: TGT }); await opened(); await nap(500) }
  check('next time it is first under Recently used', await bar.js(`document.querySelector('#type3d .tyhead')?.textContent === 'Recently used' && document.querySelector('#type3d .tygrid .tych').textContent === '👍🏽'`))
  await key(bar, 'ArrowRight', 'ArrowRight', 39); await key(bar, 'ArrowRight', 'ArrowRight', 39); await key(bar, 'ArrowDown', 'ArrowDown', 40); await nap(500)
  check('the arrows move by one, and by a row', await bar.js(`window.__typing.sel() === 9`), await bar.js(`window.__typing.sel()`)); await picture('08-emoji-arrows')
  const flags = await bar.js(`(() => { const c = document.createElement('canvas').getContext('2d'); c.font = '40px "Segoe UI Emoji"'; const all = [...document.querySelectorAll('#type3d .tych')].map(b => b.textContent); const wide = all.filter(e => c.measureText(e).width > 58); return { n: all.length, wide: wide.length, some: wide.slice(0, 30).join(' ') } })()`)
  console.log(`note  emoji drawn as one picture by Windows' emoji font: ${flags.n - flags.wide} of ${flags.n}${flags.wide ? '; not: ' + flags.some : ''}`)
  check('Windows\' emoji font draws nearly every one as a single picture', flags.wide / flags.n < .02, JSON.stringify(flags))
  // ---- Symbols and Kaomoji, by Tab
  await key(bar, 'Tab', 'Tab', 9); await nap(500); check('Tab goes to Symbols', await bar.js(`window.__typing.open() === 'symbols' && document.querySelectorAll('#type3d .tych').length > 150`))
  await bar.js(`(() => { const f = document.getElementById('tfind'); f.value = 'euro'; f.dispatchEvent(new Event('input')); return 1 })()`); await nap(100)
  check('a symbol is found by its name', await bar.js(`document.querySelector('#type3d .tych')?.textContent === '€'`)); await picture('09-symbols')
  await key(bar, 'Tab', 'Tab', 9); await nap(500); await bar.js(`(() => { const f = document.getElementById('tfind'); f.value = 'shrug'; f.dispatchEvent(new Event('input')); return 1 })()`); await nap(100)
  check('Kaomoji next, found by what they mean', await bar.js(`window.__typing.open() === 'kaomoji' && document.querySelector('#type3d .tych')?.textContent.includes('(ツ)')`), await bar.js(`document.querySelector('#type3d .tych')?.textContent`))
  await bar.js(`(() => { const f = document.getElementById('tfind'); f.value = ''; f.dispatchEvent(new Event('input')); return 1 })()`); await nap(300); await picture('10-kaomoji')
  await bar.js(`(() => { const f = document.getElementById('tfind'); f.value = 'zzqx'; f.dispatchEvent(new Event('input')); return 1 })()`); await nap(100)
  check('nothing found: the other tabs to try, as buttons', await bar.js(`document.querySelectorAll('#type3d .tynone .tychoices button').length === 3`)); await picture('11-nothing-found')
  await key(bar, 'Escape', 'Escape', 27); await nap(300)
  // ---- by the text cursor
  ev('keys', { action: 'emoji', target: TGT, caret: { x: 420, y: 360, h: 22 } }); await opened(); await nap(600); p = await box(bar, '#type3d')
  check('when the app says where its text cursor is, the panel opens just under it', p && Math.abs(p[1] - 392) <= 2 && Math.abs(p[0] - 392) <= 2, JSON.stringify(p)); await picture('12-emoji-at-cursor')
  await key(bar, 'Escape', 'Escape', 27); await nap(300)
  ev('keys', { action: 'emoji', target: TGT, caret: { x: 1500, y: 880, h: 22 } }); await opened(); await nap(600); p = await box(bar, '#type3d'); const ab = await box(bar, '#ask')
  check('near the bottom it opens above the cursor instead, clear of the bar', p && p[3] <= 880 - 8 && p[2] <= 1920 - 12, JSON.stringify([p, ab])); await key(bar, 'Escape', 'Escape', 27); await nap(300)
  // ---- calm: nothing moves while nothing happens; Less motion: nothing moves at all
  ev('keys', { action: 'emoji', target: TGT }); await opened(); await nap(1600)
  check('open and left alone, nothing animates', await bar.js(`document.getAnimations().filter(a => a.playState === 'running' && (a.effect?.target?.closest?.('#type3d,#dict3d'))).length === 0`))
  await key(bar, 'Escape', 'Escape', 27); await nap(300)
  await bar.js(`document.body.classList.add('still'); true`); ev('keys', { action: 'emoji', target: TGT }); await opened()
  check('Less motion: it is just there (no rise, no glide)', await bar.js(`document.getAnimations().filter(a => a.effect?.target?.closest?.('#type3d')).length === 0`)); await key(bar, 'Escape', 'Escape', 27); await nap(200); await bar.js(`document.body.classList.remove('still'); true`)

  // ---- Win+H: voice typing
  toEngine.length = 0; ev('keys', { action: 'dictate', target: TGT }); await nap(900); z = await zone(); p = await box(bar, '#dict3d')
  check('Win+H shows the voice typing pill on the bar\'s window', !!p && covers(z, p), JSON.stringify(p))
  check('it never takes the keyboard: the app keeps it, and what you say is typed there', z.keys === false)
  check('her ears are started for it (they were off), and the engine is in voice typing', toEngine.some(m => m.t === 'ear.on' && m.on) && toEngine.some(m => m.t === 'dictate' && m.on === true), JSON.stringify(toEngine.map(m => m.t)))
  check('while her ears start, the pill says so', await until(bar, `document.querySelector('#dict3d .tysay').textContent.startsWith('Starting Tiffany')`, 5000))
  say({ t: 'ears' }); check('once they listen (and the engine is in voice typing), the pill says so', await until(bar, `document.querySelector('#dict3d .tysay').textContent.startsWith('Listening')`, 5000)); await picture('13-voice-typing')
  say({ t: 'heard', text: 'Dear Sam, thanks for the note', end: false }); await nap(150)
  check('what is heard shows in the pill, and its bars jump once', await bar.js(`document.querySelector('#dict3d .tysay').textContent.includes('thanks for the note') && document.querySelector('#dict3d').classList.contains('heard')`)); await picture('14-voice-typing-heard')
  await nap(1200); check('then they rest', await bar.js(`document.getAnimations().filter(a => a.playState === 'running' && a.effect?.target?.closest?.('#dict3d')).length === 0`))
  ev('keys', { action: 'dictate', target: TGT }); await nap(700)
  check('Win+H again ends it: the engine stops, her ears go off again, the pill goes', toEngine.some(m => m.t === 'dictate' && m.on === false) && deskAsked.some(q => q.t === 'voice' && q.on === false) && !(await box(bar, '#dict3d')), JSON.stringify(toEngine.map(m => m.t + ':' + m.on)))
  ev('keys', { action: 'dictate', target: TGT }); await nap(600); say({ t: 'dictate', on: false }); await nap(600)
  check('"stop typing" (the engine says it ended) closes the pill too', !(await box(bar, '#dict3d')))

  // ---- the snip's note: on the bar's window now, in front of apps
  ev('snip.done', { path: 'C:\\Users\\me\\Pictures\\Screenshots\\Screenshot 2026-12-30 101500.png', folder: 'C:\\Users\\me\\Pictures\\Screenshots', name: 'Screenshot 2026-12-30 101500.png', w: 1280, h: 720, kind: 'area', clipboard: true, thumb: pic('#3f6fd8', '✂') }); await nap(700)
  p = await box(bar, '.snipcard'); z = await zone()
  check('after a snip, its note shows on the bar\'s window, in front of apps', !!p && covers(z, p), JSON.stringify(p))
  check('and not on the desktop\'s page, under the apps', await desk.js(`!document.querySelector('.snipcard')`)); await picture('15-snip-note')
  await bar.js(`document.querySelector('.snipcard [data-k=open]').click(); 1`); await nap(400)
  check('Open is passed to the desktop\'s page, which opens the picture\'s window', barAsked.some(q => q.t === 'bar.relay' && q.to === 'desk' && q.fn === 'emit' && q.args?.[0]?.t === 'tool.view' && q.args[0].d.name.startsWith('Screenshot')))
  check('and the note goes', !(await box(bar, '.snipcard')))
  ev('snip.failed', { error: 'the screens could not be read' }); await nap(400)
  check('a snip that failed says so on the bar\'s window', await bar.js(`!document.querySelector('#toast').hidden && document.querySelector('#toast').textContent.includes('could not be read')`))
  check('the pages had no errors', !logs.length, logs.join('\n'))
} catch (e) { check('the checks ran without an error', false, e.stack) }
finally { try { ed.kill() } catch {} try { E.kill() } catch {} web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
