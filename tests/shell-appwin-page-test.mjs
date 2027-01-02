// The app windows on the real screen (whole-desktop edition): Files in windows of its own (src/AppWindow.cs, app/looks/shared/app.html,
// apppage.js, appwin.js), not on the desktop under your apps. The real engine (temp data), the desktop's page, the bar's page (&bar=1) and
// each app window's page, in headless Edge with the real graphics card, muted, on a fresh profile; nothing opens on the person's screen.
// A stand-in host plays Workstation.exe's part as Workstation.cs does it (OpenApp, FromApp): an {t:'app.open'} from any page opens a new
// app page; its requests for the shell core go to a test copy of the core (real folders in a temp folder) and the answers to it alone; it
// hears only the news it wants; settings changed anywhere reach every page. Checks: every way Files opens (Win+E, a folder something opens,
// the launcher's Files, a place from the Run box, AutoPlay's Open in Files, the home screen's Browse in Files) asks for a window and draws
// nothing on the desktop or the bar's see-through page; an older host (no app windows) still shows Files on the desktop's page, and the
// bar's page never draws it; the window's page opens what it was given, names its window, draws its icon, fills the window at any size
// (normal, small, maximised, two side by side) with nothing cut off, closes with Ctrl+W but not Escape, follows settings, shows its own
// notes; a reused window takes new args; a tiny test app proves the hook is general; Windows settings, Calculator, Clock and the snip's
// picture open in windows of their own from their entry points and work there; the bar shows a Files window as an app key with its
// icon; and what the bar opens on the desktop (a chat) brings the desktop into view.
//   node tests/shell-appwin-page-test.mjs           (temp folders only)
//   node tests/shell-appwin-page-test.mjs --shots   (also saves pictures in shots\: Files in a window at each size, two side by side, the bar)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import net from 'node:net'; import readline from 'node:readline'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(ROOT, 'shots') : null
const TID = process.env.WS_SHELL_TEST_ID || 'appwin'
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 700))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-appwin-page-'))), data = path.join(tmp, 'data'), shots = []
for (const d of [data, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local'), path.join(tmp, 'home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))
const T = (...p) => path.join(tmp, 'files', ...p)
const SNIPPNG = (() => { const w = 640, h = 400, raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([30 + x * 180 / w | 0, 60 + y * 150 / h | 0, 160, 255], y * (w * 4 + 1) + 1 + x * 4)
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([l, td, c]) }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64') })()
fs.mkdirSync(T('Holiday', 'Day one'), { recursive: true }); fs.mkdirSync(T('Holiday', 'Day two')); fs.mkdirSync(T('Work', 'Reports'), { recursive: true })
for (const n of ['beach.txt', 'plan for the trip.md', 'budget.csv', 'tickets.txt', 'packing list.txt', 'hotel booking.txt', 'A very long name for a file about the boat trip on the third day.txt']) fs.writeFileSync(T('Holiday', n), n.repeat(30))
for (const n of ['quarter one.csv', 'notes.txt', 'letter.md']) fs.writeFileSync(T('Work', n), n)

// ---- the test copy of the shell core, and its pipe
const exe = path.join(APP, 'WorkstationShell.exe'); check('the shell core is built', fs.existsSync(exe))
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: TID } })
await new Promise(r => { const t = setTimeout(r, 8000); readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); r() } }) })
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + TID); await new Promise((r, j) => { sock.once('connect', r); sock.once('error', j) })
const pend = new Map(); let cseq = 0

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

// ---- the stand-in host: Workstation.cs's rules for the main page, its bar's page and the app windows
const SHARED = l => !/^\{"t":"(shell\.re|bar\.|prefs\.sync|bgfile|folder)/.test(l) /* Workstation.cs Shared() */
const USUAL = ['engine', 'prefs.sync', 'shell', 'shell.ev', 'power'] /* AppWindow.cs: what every app window hears */
const pages = {}, deskAsked = [], barAsked = [], opens = [], fronts = [], logs = [], wins = []; let APPS = false, wseq = 0
async function page(name, w = 1920, h = 1080, transparent = false) {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank', newWindow: true }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const own = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const P = pages[name] = { name, S, cdp, js, own, targetId, w, h }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
  if (transparent) await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), postMessageWithAdditionalObjects: (m, o) => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  return P
}
const toDesk = m => pages.desk?.own(m), toBar = m => pages.bar?.own(m)
const wanted = (W, l) => { const m = /^\{"t":"([^"]+)"/.exec(l); return !!m && W.hear.has(m[1]) }
const say = m => { const l = JSON.stringify(m); toDesk(m); if (SHARED(l)) toBar(m); for (const W of wins) if (!W.closed && wanted(W, l)) W.P.own(m) } /* Workstation.cs Own on the main window */
const prefsSync = (from, s) => { const m = JSON.parse(s); if (m.t !== 'prefs') return; const p = { t: 'prefs.sync', prefs: m.prefs }; if (from !== 'desk') toDesk(p); if (from !== 'bar') toBar(p); for (const W of wins) if (!W.closed && W.P.name !== from) W.P.own(p) }
const shellLine = extra => ({ t: 'shell', on: true, device: '\\\\.\\DISPLAY1', barwin: true, apps: APPS, ...extra })
function toCore(q, P) {
  if (q.do === 'windows' || q.do === 'tray') return P.own({ t: 'shell.re', id: q.id, ok: true, data: [] })
  if (q.do === 'bar.set' || q.do === 'tray.rects') return P.own({ t: 'shell.re', id: q.id, ok: true, data: true })
  if (q.do === 'snip.picture') return P.own({ t: 'shell.re', id: q.id, ok: true, data: { png: SNIPPNG, w: 640, h: 400, path: q.path } }) /* the core shows only its own snips folder: a picture of the test's own */
  const m = ++cseq; pend.set(m, { P, id: q.id }); const s = { ...q }; delete s.t; s.id = m; if (s.at) { s.x = s.at[0]; s.y = s.at[1]; delete s.at } sock.write(JSON.stringify(s) + '\n')
}
readline.createInterface({ input: sock }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.ev) { if (m.ev.startsWith('files.')) say({ t: 'shell.ev', ev: m.ev, data: m.data }); return } const p = pend.get(m.id); if (p) { pend.delete(m.id); p.P.own({ t: 'shell.re', id: p.id, ok: m.ok, data: m.data, error: m.error }) } })
/* an app window, as OpenApp makes one: its own page, the args it opens first, the news it hears */
async function openWin(o, w = 1164, h = 692) {
  const k = ++wseq, P = await page('win' + k, w, h), W = { k, P, app: o.app, args: o.args ?? {}, hear: new Set(USUAL), titles: [], icons: [], sizes: [], closed: 0, ready: false }; wins.push(W)
  await P.cdp('Page.navigate', { url: `${BASE()}/shared/app.html?app=${encodeURIComponent(o.app)}&look=jarvis&n=${k}` }); return W
}
cdpEars.add(m => {
  const who = Object.keys(pages).find(k => pages[k].S === m.sessionId); if (!who) return
  if (m.method === 'Runtime.exceptionThrown') logs.push(who + ': ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text))
  if (m.method !== 'Runtime.bindingCalled' || m.params.name !== 'wsOut') return
  const s = m.params.payload, P = pages[who]
  if (s[0] === 'E') { const q = JSON.parse(s.slice(1)); engine(q); prefsSync(who, s.slice(1)); return }
  const q = JSON.parse(s.slice(1))
  if (q.t === 'app.open') return opens.push({ from: who, ...q })
  if (who === 'desk') {
    deskAsked.push(q)
    if (q.t === 'ready') { say({ t: 'covered', on: false }); toDesk(shellLine()); engine({ t: 'hello' }) }
    else if (q.t === 'bar.relay') toBar(q); else if (q.t === 'desk.front') fronts.push(q); else if (q.t === 'shell.do') toCore(q, P)
  } else if (who === 'bar') {
    if (q.t === 'ready') { toBar({ t: 'covered', on: false }); toBar(shellLine()); engine({ t: 'hello' }); return }
    if (q.t === 'bar.zone') return
    barAsked.push(q)
    if (q.t === 'bar.relay') toDesk(q); else if (q.t === 'shell.do') toCore(q, P)
  } else {
    const W = wins.find(x => x.P === P); if (!W) return
    if (q.t === 'ready') { for (const h of q.hear ?? []) if (h !== 'toast' && h !== 'shell.re') W.hear.add(h); W.ready = true; P.own({ t: 'shell', on: true, device: '\\\\.\\DISPLAY1', apps: true, appwin: W.app }); P.own({ t: 'power' }); P.own({ t: 'app.args', args: W.args }); P.own({ t: 'app.state', max: false, active: true }); engine({ t: 'hello' }) }
    else if (q.t === 'shell.do') toCore(q, P); else if (q.t === 'app.title') W.titles.push(q.text); else if (q.t === 'app.icon') W.icons.push(q.png); else if (q.t === 'app.close') W.closed++; else if (q.t === 'app.size') W.sizes.push([q.w, q.h])
  }
})
readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } say(m) })

try {
  const desk = await page('desk'), bar = await page('bar', 1920, 1080, true), comp = await page('comp')
  const until = async (P, f, ms = 30000) => { for (let i = 0; i < ms / 150; i++) { const v = await P.js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  await desk.cdp('Page.navigate', { url: BASE() + '/jarvis/index.html' }); await bar.cdp('Page.navigate', { url: BASE() + '/jarvis/index.html?s=0&n=1&bar=1' })
  check('the desktop\'s page loads', await until(desk, 'window.__bar3d?.on && window.__ws?.up && !!window.__files', 40000), logs.join('\n') + errs.slice(-500))
  check('the bar\'s page loads', await until(bar, 'window.__bar3d?.on && window.__ws?.up && window.__barwin && !!window.__files', 40000), logs.join('\n') + errs.slice(-500))
  await nap(2000)
  const ev = (e, d) => say({ t: 'shell.ev', ev: e, data: d })
  const mouse = async (P, type, x, y, button = 'none', clickCount = 0) => P.cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'left' ? 1 : 0 })
  const click = async (P, sel) => { const p = await P.js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`); if (!p) return false; await mouse(P, 'mouseMoved', p.x, p.y); await mouse(P, 'mousePressed', p.x, p.y, 'left', 1); await mouse(P, 'mouseReleased', p.x, p.y, 'left', 1); return true }
  const key = async (P, k, code = k, vk = 0, mods = 0, text) => { await P.cdp('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods, text }); await P.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods }) }
  const filesOpen = P => P.js('!!window.__files?.state?.open')
  const capture = async (P, clip) => (await P.cdp('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })).result.data
  const save = (name, b64, what) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, name), Buffer.from(b64, 'base64')); shots.push(name + '  ' + what) }

  // ---- an older host (no app windows): Files on the desktop's page, as before; the bar's see-through page never draws it
  ev('keys', { action: 'files' })
  check('no app windows: Win+E opens Files on the desktop\'s page (the bar\'s page passes it on)', !!(await until(desk, `window.__files.state.open && window.__files.state.cur?.place === 'home'`, 8000)), JSON.stringify(await desk.js('window.__files.state')))
  check('and the bar\'s see-through page draws no Files of its own (it could not be seen or clicked there)', !(await filesOpen(bar)) && !opens.length)
  await desk.js('window.__files.close(); true'); await nap(300)
  ev('files.open', { path: T('Work'), kind: 'folder', from: 'test' })
  check('a folder something opened: on the desktop\'s page too', !!(await until(desk, `window.__files.state.open && window.__files.state.cur?.path === ${JSON.stringify(T('Work'))}`, 8000)) && !(await filesOpen(bar)))
  check('passed on once (never twice)', barAsked.filter(q => q.t === 'bar.relay' && q.fn === 'emit' && q.args?.[0]?.path === T('Work')).length === 1, JSON.stringify(barAsked.filter(q => q.t === 'bar.relay')))
  await desk.js('window.__files.close(); true'); await nap(300)

  // ---- this host: apps in windows of their own
  APPS = true; toDesk(shellLine()); toBar(shellLine()); await nap(400); const asked0 = [deskAsked.length, barAsked.length]
  const last = () => opens.at(-1), count0 = () => opens.length
  let o0 = count0(); ev('keys', { action: 'files' }); await nap(500)
  let o = last(); check('Win+E asks for a new Files window at Home (from the bar\'s page, where the taskbar is)', opens.length === o0 + 1 && o.from === 'bar' && o.app === 'files' && o.args.target === null && o.reuse === false, JSON.stringify(opens.slice(o0)))
  check('with its name, size and smallest size for the window', o?.name === 'Files' && o.size?.length === 2 && o.min?.length === 2 && o.size[0] > o.min[0])
  check('and draws Files on neither the desktop nor the bar\'s page', !(await filesOpen(desk)) && !(await filesOpen(bar)))
  o0 = count0(); ev('files.open', { path: T('Holiday'), select: T('Holiday', 'budget.csv'), kind: 'folder', from: 'reveal' }); await nap(500)
  o = last(); check('a folder something opened (a file picked in it): a new window there, with the file picked', opens.length === o0 + 1 && o.args.target?.path === T('Holiday') && o.args.select === T('Holiday', 'budget.csv'), JSON.stringify(opens.slice(o0)))
  ev('files.open', { kind: 'place', place: 'recycle-bin' }); await nap(300); o = last(); check('a named place (the Recycle Bin)', o.args.target?.place === 'recycle-bin', JSON.stringify(o))
  ev('files.open', { kind: 'shell', path: '::{20D04FE0-3AEA-1069-A2D8-08002B30309D}', name: 'This PC' }); await nap(300); o = last(); check('a shell place by its name (This PC)', o.args.target?.place === 'this-pc', JSON.stringify(o))
  ev('files.open', { kind: 'missing', path: 'Z:\\Gone', name: 'Gone', near: 'Z:\\' }); await nap(300); o = last(); check('one that is not there (the window says so)', o.args.target?.missing?.path === 'Z:\\Gone', JSON.stringify(o))
  o0 = count0(); await bar.js(`window.__launcher.show('launcher'); true`); await nap(500); await click(bar, '#lfiles, .lfiles, [data-k=files]'); await nap(500)
  o = last(); check('the launcher\'s Files button', opens.length === o0 + 1 && o.args.target?.place === 'home', JSON.stringify(opens.slice(o0)) + ' ' + await bar.js(`[...document.querySelectorAll('.lpane button')].map(b => b.id || b.className).slice(-6).join()`))
  o0 = count0(); await bar.js(`window.__launcher.show('run'); true`); await nap(400)
  await bar.js(`(() => { const i = document.querySelector('#runin'); i.focus(); i.value = ${JSON.stringify(T('Work'))}; i.dispatchEvent(new Event('input')); return true })()`); await nap(500); await bar.js(`document.querySelector('#runbox').requestSubmit(); true`); await nap(1500)
  o = last(); check('a folder typed in the Run box', opens.length > o0 && o.args.target?.path?.toLowerCase() === T('Work').toLowerCase(), JSON.stringify(opens.slice(o0)) + ' ' + JSON.stringify(barAsked.filter(q => q.t === 'shell.do').slice(-2)))
  await bar.js(`window.__launcher.close?.(); true`); await nap(300)
  o0 = count0(); ev('drive.added', { letter: 'Q', media: false, kind: 'removable', ready: true, label: 'KINGSTON', format: 'FAT32', size: 32e9, free: 1e9, has: ['pictures'] }); await nap(600)
  await bar.js(`(() => { const b = [...document.querySelectorAll('#ap3d [data-k]')].find(x => x.dataset.k === 'files'); b?.click(); return !!b })()`); await nap(400)
  o = last(); check('AutoPlay\'s Open in Files (a drive plugged in)', opens.length === o0 + 1 && /^Q:\\?$/i.test(o.args.target?.path ?? ''), JSON.stringify(opens.slice(o0)))
  o0 = count0(); await desk.js(`window.__ws.dir = { path: ${JSON.stringify(T('Work'))}, rows: [], up: null }; window.__go('files'); true`); await nap(900)
  const browsed = await desk.js(`(() => { const b = [...document.querySelectorAll('#desk .btn')].find(x => x.textContent === 'Browse in Files'); b?.click(); return !!b })()`); await nap(400)
  o = last(); check('the home screen\'s Browse in Files (from the desktop\'s page)', browsed && opens.length === o0 + 1 && o.from === 'desk' && o.args.target?.path === T('Work'), browsed + ' ' + JSON.stringify(opens.slice(o0)))
  await desk.js(`window.__go('core'); true`)
  check('none of them drew Files on the desktop or the bar\'s page', !(await filesOpen(desk)) && !(await filesOpen(bar)))

  // ---- a Files window's page
  const W1 = await openWin(opens.find(x => x.args.target?.path === T('Holiday')))
  check('the window\'s page loads and says it is ready', !!(await until(W1.P, `window.__app?.loaded && !!window.__files`, 30000)) && W1.ready, logs.join('\n'))
  check('Files opens the folder it was given, with the file picked', !!(await until(W1.P, `window.__files.state.cur?.path === ${JSON.stringify(T('Holiday'))} && window.__files.state.shown === 9 && window.__files.state.sel.length === 1`, 15000)), JSON.stringify(await W1.P.js('window.__files.state')))
  await nap(500)
  check('and names its window by the place: "Holiday - Files" (Alt+Tab, the bar\'s key, the title bar)', W1.titles.at(-1) === 'Holiday - Files' && await W1.P.js('document.title') === 'Holiday - Files', W1.titles.join(' | '))
  check('it drew its icon for the window (a PNG: title bar, Alt+Tab, the bar\'s key)', /^data:image\/png;base64,.{200,}/.test(W1.icons[0] ?? ''), (W1.icons[0] ?? '').slice(0, 60))
  const fills = P => P.js(`(() => { const w = document.querySelector('#fileswin').getBoundingClientRect(), bad = []
    if (Math.round(w.left) !== 0 || Math.round(w.top) !== 0 || Math.round(w.width) !== innerWidth || Math.round(w.height) !== innerHeight) bad.push('not filling: ' + [w.left, w.top, w.width, w.height].map(Math.round))
    for (const sel of ['.fw-top > *:not([hidden])', '.fw-tools > *', '.fw-foot > *']) for (const b of document.querySelectorAll('#fileswin ' + sel)) { const r = b.getBoundingClientRect(); if (r.width && (r.right > innerWidth - 4 || r.left < 0)) bad.push('cut off: ' + (b.getAttribute('aria-label') || b.className)) }
    for (const e of [...document.querySelectorAll('#fileswin .fw-it')].filter(e => e.offsetParent)) { const kids = [...e.children].filter(k => k.offsetWidth).map(k => k.getBoundingClientRect()); for (let i = 1; i < kids.length; i++) if (!document.querySelector('#fileswin').classList.contains('fw-icons') && kids[i].left < kids[i - 1].right - 1) bad.push('overlap in ' + e.dataset.path) }
    if (document.querySelector('.fw-scrim:not([hidden])')) bad.push('a scrim'); if (document.querySelector('#fileswin .fw-x')?.offsetParent) bad.push('its own close button (the title bar has one)')
    return bad.length ? bad.slice(0, 5).join('; ') : true })()`)
  check('it fills the window under the title bar: no scrim, no close button of its own, nothing cut off or overlapping (normal size)', await fills(W1.P) === true, await fills(W1.P))
  save('appwin-files-normal.png', await capture(W1.P), 'Files in a window, normal size (the page under the title bar, 1164 by 692)')
  /* true glass (AppWindow.cs Glass): the window says so, the page goes clear and Files' panels turn to thin glass */
  W1.P.own({ t: 'app.state', glass: true }); await nap(300)
  const see = await W1.P.js(`(() => { const a = e => { const m = /rgba?\\(([^)]+)\\)/.exec(getComputedStyle(e).backgroundColor); return m ? +(m[1].split(',')[3] ?? 1) : 1 }, img = e => getComputedStyle(e).backgroundImage, alphas = t => [...t.matchAll(/rgba\\([^)]*,\\s*([\\d.]+)\\)/g)].map(m => +m[1]), v = document.querySelector('#fileswin .fw-view')
    return { page: a(document.documentElement) + a(document.body), fw: Math.max(0, ...alphas(img(document.querySelector('#fileswin')))), view: Math.max(a(v), ...alphas(img(v))), blur: getComputedStyle(v).backdropFilter, swirl: !!document.querySelector('#fileswin .fw-swirl') } })()`)
  check('told it is glass, the page is clear and Files\' own panels are clear glass: slight tints only (no slab), nothing blurred (true glass), the marble kept', see.page === 0 && see.fw <= .45 && see.view > 0 && see.view <= .6 && !/blur/.test(see.blur) && see.swirl, JSON.stringify(see))
  /* Settings > Look > Glass tint: one multiplier (--glass-k) on every glass tint, from the desktop's Settings to the bar's quick settings and the open app windows */
  const alpha = `(e => { const m = /rgba?\\(([^)]+)\\)/.exec(getComputedStyle(e).backgroundColor); return m ? +(+(m[1].split(',')[3] ?? 1)).toFixed(3) : 1 })`
  const fwA = () => W1.P.js(`${alpha}(document.querySelector('#fileswin .fw-view'))`)
  await bar.js(`(() => { if (!document.querySelector('link[href$="quick.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/shared/quick.css'; document.head.append(l) } const q = document.createElement('div'); q.id = 'qs3d'; q.className = 'glass3d gx'; q.style.cssText = 'position:fixed;left:-999px'; q.innerHTML = '<div class="qtile" id="gk-tile">x</div>'; document.body.append(q); return true })()`); await nap(600)
  const qsA = () => bar.js(`${alpha}(document.getElementById('gk-tile'))`)
  const d0 = { fw: await fwA(), qs: await qsA() }
  check('glass tint: by default the usual look (Files pane .48, a quick settings tile .78)', d0.fw === .48 && d0.qs === .78, JSON.stringify(d0))
  await desk.js(`(window.__ws.showSettings?.('Look'), true)`); await nap(500)
  const sl = await desk.js(`(() => { const i = document.querySelector('input[type=range][aria-label="Glass tint"]'); return i ? { v: +i.value, min: +i.min, max: +i.max, txt: i.previousSibling?.textContent } : null })()`)
  check('Settings > Look has a Glass tint slider, 0% to 200%, at 100%', sl && sl.v === 100 && sl.min === 0 && sl.max === 200 && /100%/.test(sl.txt), JSON.stringify(sl))
  const tint = {}
  for (const v of [0, 200, 100]) {
    const live = await desk.js(`(() => { const i = document.querySelector('input[type=range][aria-label="Glass tint"]'); i.value = ${v}; i.dispatchEvent(new Event('input', { bubbles: true })); const k = getComputedStyle(document.documentElement).getPropertyValue('--glass-k').trim(); i.dispatchEvent(new Event('change', { bubbles: true })); return k })()`)
    await nap(1400); tint[v] = { live, fw: await fwA(), qs: await qsA(), saved: await desk.js(`window.__ws.prefs.glassTint`), win: await W1.P.js(`getComputedStyle(document.documentElement).getPropertyValue('--glass-k').trim()`) }
  }
  check('glass tint 0%: fully clear everywhere (the desktop previews while dragging; Files in its window and the bar\'s quick settings follow)', tint[0].live === '0' && tint[0].saved === 0 && tint[0].fw === 0 && tint[0].qs === 0 && tint[0].win === '0', JSON.stringify(tint[0]))
  check('glass tint 200%: twice as dark, capped short of solid', tint[200].saved === 2 && tint[200].fw === .92 && tint[200].qs === .92 && tint[200].win === '2', JSON.stringify(tint[200]))
  check('glass tint back to 100%: the usual look again', tint[100].saved === 1 && tint[100].fw === .48 && tint[100].qs === .78, JSON.stringify(tint[100]))
  if (SHOTS) for (const [name, back] of [['bright', 'radial-gradient(40% 50% at 20% 30%,#ff5a5a,transparent),radial-gradient(40% 50% at 70% 60%,#3aa8ff,transparent),radial-gradient(30% 40% at 50% 90%,#4ade80,transparent),linear-gradient(135deg,#fffdf5,#ffd67a)'], ['dark', 'radial-gradient(40% 40% at 60% 40%,#1d3a66,transparent),#0e1016'], ['busy', 'repeating-linear-gradient(180deg,#fff 0 14px,#333 14px 16px,#fff 16px 24px),linear-gradient(90deg,#2070dc 0 100%)']]) {
    /* a stand-in for Windows' Acrylic behind the clear page (headless Edge has no desktop behind it): what is behind, blurred and darkened as dark Acrylic does */
    await W1.P.js(`(() => { let s = document.getElementById('acrylic'); if (!s) { s = document.createElement('style'); s.id = 'acrylic'; document.head.append(s) } s.textContent = 'html.glass::before{content:"";position:fixed;inset:-60px;z-index:-1;background:${back};filter:blur(30px) saturate(1.2) brightness(.62)}html.glass{background:#202020}'; return true })()`); await nap(300)
    save(`appwin-files-glass-${name}.png`, await capture(W1.P), `Files in a window as true glass, over a ${name} background (a stand-in for the Acrylic; the real one is in the Sandbox pictures)`)
  }
  await W1.P.js(`document.getElementById('acrylic')?.remove(); true`)
  await W1.P.cdp('Emulation.setDeviceMetricsOverride', { width: 584, height: 372, deviceScaleFactor: 1, mobile: false }); await nap(700)
  check('small (a 600 by 420 window): still nothing cut off; the side list steps aside, tools keep their icons', await fills(W1.P) === true && await W1.P.js(`getComputedStyle(document.querySelector('#fileswin .fw-side')).display === 'none'`), await fills(W1.P))
  save('appwin-files-small.png', await capture(W1.P), 'Files in a small window (584 by 372)')
  await W1.P.cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 852, deviceScaleFactor: 1, mobile: false }); await W1.P.own({ t: 'app.state', max: true }); await nap(700)
  check('maximised (the work area above the 3D bar): fills it, nothing cut off', await fills(W1.P) === true && await W1.P.js(`window.__app.state.max && document.body.classList.contains('max')`), await fills(W1.P))
  save('appwin-files-max.png', await capture(W1.P), 'Files in a maximised window (1920 by 852: the work area above the bar, less the title bar)')
  await W1.P.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 852, deviceScaleFactor: 1, mobile: false }); await W1.P.own({ t: 'app.state', max: false }); await nap(400)
  const W2 = await openWin({ app: 'files', args: { target: { path: T('Work') }, select: null } }, 960, 852)
  check('a second Files window at the same time, in another folder', !!(await until(W2.P, `window.__files?.state?.cur?.path === ${JSON.stringify(T('Work'))}`, 20000)) && await W1.P.js(`window.__files.state.cur.path`) === T('Holiday'))
  await nap(600)
  check('two side by side (Win+Left, Win+Right): each fills its half, nothing cut off', await fills(W1.P) === true && await fills(W2.P) === true, (await fills(W1.P)) + ' / ' + (await fills(W2.P)))
  if (SHOTS) { /* the two halves with title bars drawn as AppWindow.cs draws them, as the screen will show them */
    const [a, b] = [await capture(W1.P), await capture(W2.P)], icon = W1.icons[0]
    const out = await comp.js(`(async () => { const ld = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = s }); const [a, b, ic] = await Promise.all([ld('data:image/png;base64,${a}'), ld('data:image/png;base64,${b}'), ld(${JSON.stringify(icon)})]); const c = document.createElement('canvas'); c.width = 1920; c.height = 892; const g = c.getContext('2d')
      const bar = (x, t, on) => { g.fillStyle = '#0a0e16'; g.fillRect(x, 0, 960, 40); g.drawImage(ic, x + 14, 11, 18, 18); g.font = '12.6px Segoe UI'; g.fillStyle = on ? '#eef1f7' : '#8790a3'; g.textBaseline = 'middle'; g.fillText(t, x + 42, 20); g.strokeStyle = on ? '#eef1f7' : '#8790a3'; g.lineWidth = 1; const bx = x + 960 - 138; g.beginPath(); g.moveTo(bx + 18, 20.5); g.lineTo(bx + 28, 20.5); g.stroke(); g.strokeRect(bx + 46 + 18.5, 15.5, 10, 10); g.beginPath(); g.moveTo(bx + 92 + 18, 15); g.lineTo(bx + 92 + 28, 25); g.moveTo(bx + 92 + 28, 15); g.lineTo(bx + 92 + 18, 25); g.stroke() }
      bar(0, 'Holiday - Files', false); bar(960, 'Work - Files', true); g.drawImage(a, 0, 40); g.drawImage(b, 960, 40); g.fillStyle = '#242b33'; g.fillRect(959, 0, 2, 892); return c.toDataURL('image/png').split(',')[1] })()`)
    save('appwin-files-side-by-side.png', out, 'two Files windows side by side, each 960 wide (pages as drawn, with title bars drawn as AppWindow.cs draws them)')
  }

  // ---- the window's behaviour
  await W1.P.cdp('Emulation.setDeviceMetricsOverride', { width: 1164, height: 692, deviceScaleFactor: 1, mobile: false }); await nap(300)
  await W1.P.js(`document.querySelector('#fileswin .fw-list').focus(); true`)
  let c0 = W1.closed; await key(W1.P, 'Escape', 'Escape', 27); await key(W1.P, 'Escape', 'Escape', 27); await nap(300)
  check('Escape never closes the window (Explorer\'s stay too)', W1.closed === c0 && await filesOpen(W1.P))
  const noBrowserMenu = await W1.P.js(`(() => { const at = q => { const e = document.querySelector(q); if (!e) return 'none'; const v = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }); e.dispatchEvent(v); return v.defaultPrevented } ; return { side: at('#fileswin .fw-side .fw-p'), top: at('#fileswin .fw-crumbs'), foot: at('#fileswin .fw-foot'), search: at('#fileswin .fw-find') } })()`)
  check('a right-click anywhere in Files\' window never brings up the browser\'s own menu (Back, Refresh, Print...): the side, the address, the status line; only the search box keeps cut, copy and paste', noBrowserMenu?.side === true && noBrowserMenu.top === true && noBrowserMenu.foot === true && noBrowserMenu.search === false, JSON.stringify(noBrowserMenu))
  await key(W1.P, 'w', 'KeyW', 87, 2); await nap(300); check('Ctrl+W closes it, as in Explorer', W1.closed === c0 + 1, W1.closed); W1.closed = 0 /* the stand-in keeps its page for the checks below */
  await W1.P.own({ t: 'app.args', args: { target: { path: T('Holiday', 'Day one') } } }); await nap(1200)
  check('a window opened again (reused) goes where it is asked, with Back to where it was', await W1.P.js(`window.__files.state.cur.path`) === T('Holiday', 'Day one') && await W1.P.js(`window.__files.state.back`) >= 1 && W1.titles.at(-1) === 'Day one - Files', W1.titles.at(-1))
  await bar.js(`window.chrome.webview.postMessage('E' + JSON.stringify({ t: 'prefs', prefs: { big: true, calm: true } }))`); await nap(500)
  check('settings changed elsewhere reach it: larger text and Less motion', await W1.P.js(`document.body.classList.contains('big') && document.body.classList.contains('still') && getComputedStyle(document.body).getPropertyValue('--z').trim() === '1.2'`) && await W2.P.js(`document.body.classList.contains('big')`))
  await W1.P.js(`window.chrome.webview.postMessage('E' + JSON.stringify({ t: 'prefs', prefs: { big: false, calm: false } }))`); await nap(500)
  check('and settings changed in it reach the desktop, the bar and the other window', !(await W2.P.js(`document.body.classList.contains('big')`)) && await desk.js(`window.__ws.prefs.big === false`) && await bar.js(`window.__ws.prefs.calm === false`))
  say({ t: 'toast', text: 'A note for the desktop' }); await nap(300)
  check('the desktop\'s own notes never show in it', await W1.P.js(`document.querySelector('#toast').hidden`))
  await W1.P.js(`(async () => { const { emit } = await import('/shared/link.js'); emit({ t: 'toast', text: 'Copied 3 items' }) })()`); await nap(300)
  check('its own do', await W1.P.js(`!document.querySelector('#toast').hidden && document.querySelector('#toast').textContent === 'Copied 3 items'`))
  check('its shell core requests were answered to it alone (the other pages asked for no folders)', !deskAsked.slice(asked0[0]).some(q => q.t === 'shell.do' && /^files\./.test(q.do)) && !barAsked.slice(asked0[1]).some(q => q.t === 'shell.do' && /^files\./.test(q.do)), JSON.stringify([...deskAsked.slice(asked0[0]), ...barAsked.slice(asked0[1])].filter(q => q.t === 'shell.do' && /^files\./.test(q.do))).slice(0, 300))
  const before = wins.length; await W1.P.js(`window.__openApp('files', { target: { path: ${JSON.stringify(T('Work', 'Reports'))} } })`); await nap(300)
  check('a window\'s own page can open another window (Files opening Settings, say)', opens.at(-1)?.from === 'win1' && opens.at(-1).args.target.path === T('Work', 'Reports'), JSON.stringify(opens.at(-1)))

  // ---- the hook is general: a tiny app of the test's own
  const PROBE = `window.__wsApps = { probe: { name: 'Probe', icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#35d399"/></svg>', size: [400, 300], min: [300, 200], reuse: true, hear: ['apps', 'toast', 'shell.re'], load: async () => ({ root, args, S, title, close, toast, state }) => { window.__probe = { args: [args], S, state }; root.append(Object.assign(document.createElement('p'), { id: 'probe', textContent: 'Probe ' + JSON.stringify(args) })); title('First'); return { again: a => { window.__probe.args.push(a); title('Again') } } } } }`
  await desk.js(PROBE); await bar.js(PROBE)
  o0 = count0(); check('an app not in the list is never opened', await desk.js(`window.__openApp('nothing-here', {})`) === false && opens.length === o0)
  check('a page module opens an app with openApp(name, args): the window gets its name, size and reuse', await desk.js(`window.__openApp('probe', { page: 'display' })`) === true && last().app === 'probe' && last().reuse === true && last().name === 'Probe' && last().size.join() === '400,300' && last().args.page === 'display', JSON.stringify(last()))
  check('reuse can be turned off for one open', await desk.js(`window.__openApp('probe', {}, { reuse: false })`) === true && last().reuse === false)
  const pr = await page('probe', 400, 260); await pr.cdp('Page.addScriptToEvaluateOnNewDocument', { source: PROBE.replace('window.__wsApps =', 'window.__wsApps = window.__wsApps ||') }); const W3 = { k: 99, P: pr, app: 'probe', args: { page: 'display' }, hear: new Set(USUAL), titles: [], icons: [], closed: 0 }; wins.push(W3)
  await pr.cdp('Page.navigate', { url: `${BASE()}/shared/app.html?app=probe&look=jarvis&n=99` })
  check('its window\'s page mounts it with the args, and its title names the window ("First - Probe")', !!(await until(pr, `window.__probe?.args?.[0]?.page === 'display' && !!document.querySelector('#probe')`, 15000)) && W3.titles.at(-1) === 'First - Probe', W3.titles.join(' | '))
  check('the module gets the person\'s settings and its window\'s state', await pr.js(`typeof window.__probe.S.prefs === 'object' && window.__probe.state.active === true`))
  check('it asked to hear more (apps), but never another page\'s answers or the desktop\'s notes', W3.hear.has('apps') && !W3.hear.has('toast') && !W3.hear.has('shell.re'))
  await pr.own({ t: 'app.args', args: { page: 'sound' } }); await nap(300)
  check('opened again: its again() gets the new args', await pr.js(`window.__probe.args[1]?.page === 'sound'`) && W3.titles.at(-1) === 'Again - Probe')
  check('its icon is drawn from its SVG', /^data:image\/png;base64,/.test(W3.icons[0] ?? ''))
  const nope = await page('nope', 400, 260); await nope.cdp('Page.navigate', { url: `${BASE()}/shared/app.html?app=nope&look=jarvis` }); await nap(1500)
  check('a window for an app this Workstation does not have says so plainly, never a blank window', await nope.js(`document.querySelector('.appfail b')?.textContent`) === 'This app is not part of this Workstation')

  // ---- Windows settings, Calculator, Clock and the snip's picture: every way they open asks for a window of its own
  o0 = count0(); await bar.js(`window.__winset.open('display'); true`); await nap(300)
  o = last(); check('Windows settings (the Settings row in System) opens in a window of its own, the open one reused, on Display', opens.length === o0 + 1 && o.app === 'settings' && o.reuse === true && o.args.page === 'display' && o.name === 'Windows settings' && !(await bar.js(`window.__winset.shown`)), JSON.stringify(opens.slice(o0)))
  o0 = count0(); await bar.js(`window.__winset.quick('nightlight'); true`); await nap(300)
  check('quick settings\' Night light arrow: the same window, on its own Night light page', opens.length === o0 + 1 && last().app === 'settings' && last().args.page === 'nightlight', JSON.stringify(opens.slice(o0)))
  o0 = count0(); await bar.js(`window.__launcher.show('launcher'); true`); await nap(600)
  await bar.js(`(() => { const i = document.querySelector('#lfind'); i.focus(); i.value = 'Calculator'; i.dispatchEvent(new Event('input')); return true })()`); await nap(700); await key(bar, 'Enter', 'Enter', 13, 0, '\r'); await nap(1500)
  check('Calculator from the launcher (the shell core answers "handled: calc"): a window of its own', opens.slice(o0).some(x => x.app === 'calc' && x.reuse === true), JSON.stringify(opens.slice(o0)) + ' ' + JSON.stringify(barAsked.filter(q => q.do === 'apps.launch').slice(-1)))
  await bar.js(`window.__launcher.close?.(); true`); await nap(300)
  o0 = count0(); await bar.js(`window.__tools.open('clock', { tab: 'alarms' }); true`); await nap(300)
  check('Clock (the clock key\'s "Alarms & timers"): a window of its own, on Alarms', opens.length === o0 + 1 && last().app === 'clock' && last().args.tab === 'alarms', JSON.stringify(opens.slice(o0)))
  check('and nothing of theirs drawn on the bar\'s see-through page', !(await bar.js(`window.__tools.wins().length`)))
  const SNIP = T('Holiday', 'Screenshot 2026-12-29.png')
  o0 = count0(); await desk.js(`window.__tools.view(${JSON.stringify({ path: SNIP, name: 'Screenshot 2026-12-29.png', folder: T('Holiday') })}); true`); await nap(300)
  check('the snip note\'s Open: the picture in a window of its own (not under your apps)', opens.length === o0 + 1 && last().app === 'snip' && last().args.pic?.path === SNIP && !(await desk.js(`!!window.__tools.viewer()`)), JSON.stringify(opens.slice(o0)))
  const WS = await openWin({ app: 'settings', args: { page: 'display' } }, 1084, 680)
  check('the Windows settings window shows its pages, on Display, and names itself', !!(await until(WS.P, `!!document.querySelector('#approot.winset .ws-tab[aria-current=page]')`, 20000)) && WS.titles.at(-1) === 'Display - Windows settings', WS.titles.join(' | ') + ' ' + logs.join(' '))
  await nap(1500); save('appwin-settings.png', await capture(WS.P), 'Windows settings in a window of its own (Display)')
  await WS.P.own({ t: 'app.args', args: { page: 'update' } }); await nap(900)
  check('opened again on another page (Windows Update): it goes there, and its title follows', await WS.P.js(`document.querySelector('.ws-tab[aria-current=page]')?.dataset.page`) === 'update' && WS.titles.at(-1) === 'Windows Update - Windows settings', WS.titles.at(-1))
  const WC = await openWin({ app: 'calc', args: {} }, 344, 560)
  check('Calculator in a window of its own', !!(await until(WC.P, `!!document.querySelector('#approot .twin.solo')`, 15000)) && WC.titles.at(-1) === 'Calculator', WC.titles.join(' | '))
  await WC.P.js(`(() => { for (const k of ['7', '*', '6', '=']) document.querySelector('#approot .twin.solo').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); return true })()`); await nap(300)
  save('appwin-calc.png', await capture(WC.P), 'Calculator in a window of its own (7 x 6 typed)')
  check('it works there (7 x 6 typed on the keyboard)', /42/.test(await WC.P.js(`document.querySelector('#approot').textContent`)), await WC.P.js(`document.querySelector('#approot').textContent.slice(0, 120)`))
  const sized = WC.sizes.length; await WC.P.js(`document.querySelector('#approot .twin.solo .tbody > *').dispatchEvent(new CustomEvent('twinsize', { bubbles: true, detail: { w: 620, h: 560 } })); true`); await nap(200)
  check('a mode of another size (Scientific) asks its window to follow', WC.sizes.length === sized + 1 && WC.sizes.at(-1).join() === '620,560', JSON.stringify(WC.sizes))
  const WK = await openWin({ app: 'clock', args: { tab: 'alarms' } }, 480, 640)
  check('Clock in a window of its own', !!(await until(WK.P, `!!document.querySelector('#approot .twin.solo')`, 15000)) && WK.titles.at(-1) === 'Clock', WK.titles.join(' | '))
  await nap(1200); save('appwin-clock.png', await capture(WK.P), 'Clock in a window of its own (Alarms)')
  const WP = await openWin({ app: 'snip', args: { pic: { path: SNIP, name: 'Screenshot 2026-12-29.png', folder: T('Holiday') } } }, 1084, 700)
  check('the snip\'s picture in a window of its own, named after it', !!(await until(WP.P, `!!document.querySelector('#approot .snipview .snipimg')`, 15000)) && WP.titles.at(-1) === 'Screenshot 2026-12-29.png - Snip', WP.titles.join(' | ') + ' ' + logs.join(' '))
  await nap(500); save('appwin-snip.png', await capture(WP.P), 'the snip\'s picture in a window of its own')
  const c1 = WP.closed; await WP.P.js(`document.querySelector('#approot .snipview [data-k=close]').click(); true`); await nap(200)
  check('its × closes its window', WP.closed === c1 + 1)

  // ---- the bar: a Files window is an app key with its icon
  const hw = 7001, icon = W1.icons[0]
  ev('win.add', { hwnd: hw, title: 'Day one - Files', app: 'Files', exe: '', cls: 'WindowsForms10.Window.8.app.0.1', pid: 1, minimized: false, active: true, icon }); ev('win.active', { hwnd: hw, desk: false }); await nap(1200)
  const key0 = await bar.js(`(() => { const b = document.querySelector('#shelf3d .k3.app[data-hwnd="${hw}"]'); return b && { name: b.dataset.name, img: getComputedStyle(b).getPropertyValue('--img').includes('data:image/png'), on: b.hasAttribute('data-on') } })()`)
  check('the bar shows the Files window as an app key beside its own keys: its icon, its title, lit while in front', key0?.name === 'Day one - Files' && key0.img && key0.on, JSON.stringify(key0))
  if (SHOTS) {
    const r = await bar.js(`(() => { const b = document.querySelector('#shelf3d .k3.app[data-hwnd="${hw}"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height - 22 } })()`); await mouse(bar, 'mouseMoved', r.x, r.y); await nap(900)
    const a = await bar.js(`(() => { const r = document.querySelector('#ask').getBoundingClientRect(); return { x: Math.max(0, r.left - 60), y: Math.max(0, r.top - 150), width: Math.min(1920, r.width + 120), height: 1080 - Math.max(0, r.top - 150) } })()`)
    const top = await capture(bar, a), back = await capture(desk, a)
    const out = await comp.js(`(async () => { const ld = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = s }); const [d, t] = await Promise.all([ld('data:image/png;base64,${back}'), ld('data:image/png;base64,${top}')]); const c = document.createElement('canvas'); c.width = d.width; c.height = d.height; const g = c.getContext('2d'); g.drawImage(d, 0, 0); g.drawImage(t, 0, 0); return c.toDataURL('image/png').split(',')[1] })()`)
    save('appwin-bar-files-key.png', out, 'the 3D bar with the Files window\'s key (its folder icon, lifted under the hand, its name above), over the desktop')
    await mouse(bar, 'mouseMoved', 960, 300); await nap(500)
  }

  // ---- what the bar opens on the desktop (a chat): the desktop comes into view
  let f0 = fronts.length; await bar.js(`(() => { window.__askOpen?.(true, { hand: true }) /* the typing bar is put away by default: the Tiffany key opens it */; const s = document.querySelector('#say'); s.focus(); s.value = 'hello from the bar'; s.dispatchEvent(new Event('input')) })()`); await nap(300)
  await key(bar, 'Enter', 'Enter', 13, 0, '\r'); await nap(1500)
  check('a message to Tiffany typed on the bar: the desktop asks for what covers it to go down to the bar, to show the answer', fronts.length === f0 + 1 && toEngine.some(m => m.t === 'chat.send' && m.text === 'hello from the bar'), fronts.length - f0)
  f0 = fronts.length; await bar.js(`window.__ws.desk('fresh'); true`); await nap(400)
  check('a new chat started on the bar does the same', fronts.length === f0 + 1)
  f0 = fronts.length; await bar.js(`window.__ws.desk('gaming'); true`); await nap(400)
  check('but not game mode (it comes to the front by itself)', fronts.length === f0)
  check('no page threw an error', !logs.length, logs.join('\n').slice(0, 900))
} catch (e) { check('the checks ran without an error', false, e.stack) }
finally { try { ed.kill() } catch {} try { E.kill() } catch {} try { sock.end(); core.kill() } catch {} web.close(); await nap(500); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
if (shots.length) console.log('\nshots:\n  ' + shots.join('\n  '))
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
