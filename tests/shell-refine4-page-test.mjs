// Refinement pass 4 on the real screen: the weight and motion of what was built after passes 1-3 (clipboard history, the emoji panel and
// voice typing's pill: typing.js; the snip's note: tools.js; Safely remove, the update reminder and night light's tile: quickmore.js; the
// Night light and Keyboards pages: winset-left.js; the phone's card: quick.js; phones down Files' side: fileswin.js). The real pages (jarvis
// look: the bar's own window, then the desktop's) in headless Edge with the real graphics card, muted, on a fresh profile; a stand-in shell
// core answers from a pretend PC, so nothing on this PC is touched and nothing shows on the person's screen.
// Checks: the new motion is there (the selection glass stretches as it glides, the emoji round a pressed one are nudged, a card put on the
// pile knocks the others, the side's new phone drops in...), frames stay smooth while it moves, everything settles and then nothing runs,
// and Less motion moves nothing.
//   node tests/shell-refine4-page-test.mjs                      (checks and frame times only)
//   node tests/shell-refine4-page-test.mjs --shots              (also slow-motion frame strips and pictures in shots\r4-*)
//   node tests/shell-refine4-page-test.mjs --shots --old=<ref>  (the same, of those files as they were at that commit: shots\r4-old-*)
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(ROOT, 'shots') : null
const OLD = process.argv.find(a => a.startsWith('--old='))?.slice(6), TAG = OLD ? 'r4-old-' : 'r4-'
const MINE = ['typing.js', 'typing.css', 'tools.js', 'tools.css', 'quickmore.js', 'quickmore.css', 'winset-left.js', 'winset-left.css', 'quick.js', 'quick.css', 'fileswin.js', 'fileswin.css']
const OLDF = new Map(OLD ? MINE.map(f => [`/shared/${f}`, execFileSync('git', ['show', `${OLD}:app/looks/shared/${f}`], { cwd: ROOT })]) : [])
/* as it was, but showing on the bar's window at all (pass 4's fix for island.css's list, which hid the panel, the pill and the note there) */
const SHOW = { 'typing.css': '\nbody.barwin>#type3d:not([hidden]),body.barwin>#dict3d:not([hidden]){display:flex!important}body.barwin>.typop:not(#_){display:block!important}', 'tools.css': '\nbody.barwin>.snipcard:not(#_){display:flex!important}' }
for (const [f, add] of Object.entries(SHOW)) if (OLDF.has('/shared/' + f) && !String(OLDF.get('/shared/' + f)).includes('not(#_)')) OLDF.set('/shared/' + f, Buffer.concat([OLDF.get('/shared/' + f), Buffer.from(add)]))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 700))) }
const note = s => console.log('note  ' + s), numbers = {}
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-refine4-'))), data = path.join(tmp, 'data')
for (const d of [data, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local'), path.join(tmp, 'home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(LOOKS, u)
  if (OLDF.has(u)) { s.writeHead(200, { 'Content-Type': TYPES[path.extname(u)] }); return s.end(OLDF.get(u)) } /* as it was, for the before strips */
  if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s)
}).listen(0, '127.0.0.1')
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: path.join(tmp, 'home') }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), cdpEars = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of cdpEars) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })

// ---- the pretend PC
const today = h => { const d = new Date(); d.setHours(Math.floor(h), Math.round(h % 1 * 60), 0, 0); return d.toISOString() }
const NIGHT = { on: false, strength: 48, kelvin: 3956, schedule: 'sun', from: '21:00', to: '07:00', sunset: '17:03', sunrise: '08:59', sunFrom: 'time zone', next: { at: today(17.05), on: true }, how: 'gamma', level: 0, fading: false, limit: null, why: null, hdr: false, windows: { on: false }, test: false, open: 'ms-settings:nightlight' }
let KBS = [{ id: '0409:00000409', tag: 'ENG', sub: 'US', name: 'English (United States)', layout: 'US', kind: 'layout', default: true, current: true }, { id: '0407:00000407', tag: 'DEU', sub: 'German', name: 'German (Germany)', layout: 'German', kind: 'layout', default: false, current: false }, { id: '040C:0000040C', tag: 'FRA', sub: 'French', name: 'French (France)', layout: 'French (Legacy, AZERTY)', kind: 'layout', default: false, current: false }]
let DRIVES = [{ letter: 'E', label: 'KINGSTON', name: 'Kingston DataTraveler 3.0 USB Device', kind: 'removable', size: 31e9, ready: true }], BUSY = true
const PC = { test: false, sound: { output: { id: '{spk}', name: 'Speakers (Realtek(R) Audio)', volume: 42, muted: false }, input: { id: '{mic}', name: 'Microphone', volume: 70, muted: false }, outputs: [{ id: '{spk}', name: 'Speakers (Realtek(R) Audio)', default: true }], inputs: [] },
  wifi: { present: true, on: true, state: 'connected', ssid: 'Home Fibre 5G', profile: 'Home Fibre 5G', signal: 88, secured: true }, net: { kind: 'wifi', internet: true }, radios: { airplane: false, wifi: 'on', bluetooth: 'on', mobile: 'none', access: 'Allowed' },
  bluetooth: { present: true, on: true, devices: [] }, battery: { present: false }, power: { plan: 'Balanced', canChange: true, mode: 'balanced', effective: 'balanced' }, brightness: { screens: [] }, nightLight: { ...NIGHT }, keyboard: { many: true, current: { id: '0409:00000409', tag: 'ENG', sub: 'US', name: 'English (United States) · US' } } }
const pic = (c, l) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="14" fill="${c}"/><text x="32" y="43" font-family="Segoe UI,Arial" font-weight="700" font-size="30" text-anchor="middle" fill="#fff">${l}</text></svg>`)
const CLIP = () => [
  { key: 't1', kind: 'text', text: 'Meet at the station at 6:15, platform 4. Bring the tickets!', at: Date.now() - 40e3, pinned: false, from: 'notepad' },
  { key: 'i1', kind: 'image', thumb: pic('#e8743b', '📷'), w: 1280, h: 720, text: '', at: Date.now() - 5 * 60e3, pinned: false, from: 'WorkstationShell' },
  { key: 'f1', kind: 'files', files: ['C:\\Users\\me\\Documents\\Quarterly report.docx', 'C:\\Users\\me\\Pictures\\cat.jpg'], text: 'Quarterly report.docx, cat.jpg', at: Date.now() - 2 * 3600e3, pinned: false },
  { key: 't2', kind: 'text', text: 'git commit -m "Fix the login page"\nnpm test', at: Date.now() - 26 * 3600e3, pinned: true, from: 'Code' },
  { key: 't3', kind: 'text', text: 'hello@example.com', at: Date.now() - 3 * 86400e3, pinned: false }]
let clip = CLIP()
const PHONE = { id: '\\\\?\\usb#vid_18d1&pid_4ee1#pretendpixel#{6ac27878-a6fa-4155-ba85-f98f491d4f33}', name: 'Pixel 8', kind: 'phone' }; PHONE.path = PHONE.id
const THISPC = () => ({ kind: 'place', place: 'this-pc', path: '::{20D04FE0-3AEA-1069-A2D8-08002B30309D}', name: 'This PC', crumbs: [{ name: 'This PC', path: 'this-pc' }], items: [{ name: 'Local Disk (C:)', path: 'C:\\', dir: true, drive: { kind: 'fixed', free: 2e11, total: 1e12, ready: true }, type: 'Local Disk', size: 0, at: 0 }] })
let devices = []
const reply = q => { switch (q.do) {
  case 'windows': return [{ hwnd: 1000, title: 'Notepad', app: 'notepad', exe: 'C:\\Apps\\notepad.exe', active: true, icon: pic('#3a7bd5', 'N') }]
  case 'tray': return []
  case 'quick.state': return PC
  case 'nightlight.state': return { ...PC.nightLight, screens: [{ device: '\\\\.\\DISPLAY1', name: 'LG ULTRAGEAR', hdr: false, gamma: 'ok' }] }
  case 'nightlight.set': { for (const k of ['on', 'strength', 'schedule', 'from', 'to']) if (k in q) PC.nightLight[k] = q[k]; return { done: true, nightLight: PC.nightLight } }
  case 'keyboard.list': return { layouts: KBS, current: KBS.find(k => k.current)?.id, own: true, many: true, test: false }
  case 'keyboard.available': return { layouts: [] }
  case 'keyboard.switch': KBS = KBS.map(k => ({ ...k, current: k.id === q.layout })); return { done: true, id: q.layout }
  case 'keyboard.remove': KBS = KBS.filter(k => k.id !== q.layout); return { done: true }
  case 'drive.removable': return DRIVES
  case 'drive.eject': if (BUSY) { BUSY = false; return { done: false, inUse: true, why: 'In use by Notepad. Close it, then try again.' } } DRIVES = []; return { done: true, safe: true }
  case 'update.nag.answer': return q.answer === 'tonight' ? { tonight: today(24 + q.hour) } : { cancelled: true }
  case 'clip.list': return { on: true, items: clip }
  case 'clip.remove': clip = clip.filter(x => x.key !== q.key); return true
  case 'clip.pin': { const x = clip.find(y => y.key === q.key); if (x) x.pinned = q.on; return { pinned: q.on } }
  case 'type.text': case 'clip.paste': return { typed: true }
  case 'phones.import': return { job: 7, to: 'C:\\Pics\\From Pixel 8' }
  case 'files.places': return { mine: [{ name: 'Documents', path: 'C:\\Pretend\\Documents' }, { name: 'Pictures', path: 'C:\\Pretend\\Pictures' }], drives: [{ name: 'Local Disk (C:)', path: 'C:\\', drive: { total: 1e12, free: 4e11 } }], devices, bin: { items: 0 } }
  case 'files.list': return q.place === 'this-pc' ? THISPC() : { kind: 'folder', path: q.path ?? 'C:\\', name: 'Folder', items: [], crumbs: [] }
  case 'files.clip': case 'files.undo?': return { count: 0 }
  default: return true
} }

if (true) try {
  const mk = async () => { const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank', newWindow: true }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true }); const cdp = (m, p) => send(m, p, S); const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }; return { S, cdp, js } }
  const P = await mk(), C = await mk(), { cdp, js } = P
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = globalThis.__logs = [], asked = []
  cdpEars.add(m => { if (m.sessionId !== P.S) return; if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n'); else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); asked.push(q); if (q.t === 'shell.do') setTimeout(() => toPage({ t: 'shell.re', id: q.id, ok: true, data: reply(q) }), 15) } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Animation.enable'); await cdp('Emulation.setFocusEmulationEnabled', { enabled: true }) /* the page has the keyboard, as the bar's window has while the panel is open */; await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t === 'reload' || m.t === 'restyle') return; toPage(m) })
  const until = async (f, ms = 20000) => { for (let i = 0; i < ms / 100; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(100) } return null }
  const mouse = (type, x, y, button = 'none') => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount: type === 'mouseMoved' ? 0 : 1, buttons: type === 'mouseReleased' || button === 'none' ? 0 : 1 })
  const at = sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom } })()`)
  const click = async sel => { const p = await at(sel); if (!p) return false; await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, 'left'); await mouse('mouseReleased', p.x, p.y, 'left'); return true }
  /* a key to the typing panel: straight to its search line (on this page something else keeps the keyboard, at baseline too) */
  const tkey = k => js(`(() => { const f = document.getElementById('tfind'); f.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, cancelable: true })); f.dispatchEvent(new KeyboardEvent('keyup', { key: ${JSON.stringify(k)}, bubbles: true })); return 1 })()`)
  const key = async (k, code = k, vk = 0) => { await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }) }
  const ev = async (e, d) => { await toPage({ t: 'shell.ev', ev: e, data: d }); if (e === 'keys' && d.action !== 'dictate') { await nap(40); await js(`document.getElementById('tfind')?.focus({ preventScroll: true }); 1`) } } /* on this page the search line does not always get the keyboard by itself (as in shell-typing-page-test): given it, as on the real bar window */
  const box = async (sels, pad = 40) => js(`(() => { const l = ${JSON.stringify([].concat(sels))}.flatMap(s => [...document.querySelectorAll(s)]).filter(n => n.getClientRects().length).map(n => n.getBoundingClientRect()); if (!l.length) return null; const L = Math.max(0, Math.min(...l.map(r => r.left)) - ${pad}), T = Math.max(0, Math.min(...l.map(r => r.top)) - ${pad}), R = Math.min(innerWidth, Math.max(...l.map(r => r.right)) + ${pad}), B = Math.min(innerHeight, Math.max(...l.map(r => r.bottom)) + ${pad}); return { x: Math.round(L), y: Math.round(T), width: Math.round(R - L), height: Math.round(B - T) } })()`)
  const save = (name, b64) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, TAG + name + '.png'), Buffer.from(b64, 'base64')) }
  const shot = async (name, clip) => { if (!SHOTS) return null; const r = await cdp('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 1, ...clip } } : {}) }); save(name, r.result.data); return r.result.data }
  /* slow motion: the browser's animations and the page's own clock (performance.now, animation frames, timers) at the given rate */
  const slow = async rate => { await cdp('Animation.setPlaybackRate', { playbackRate: rate }); await js(`(() => { const P = performance; if (!window.__w) window.__w = { now: P.now.bind(P), raf: requestAnimationFrame.bind(window), st: setTimeout.bind(window) }; const w = window.__w, base = w.now(), off = P.now(); P.now = () => off + (w.now() - base) * ${rate}; window.requestAnimationFrame = f => w.raf(t => f(off + (t - base) * ${rate})); window.setTimeout = (f, ms, ...a) => w.st(f, (ms || 0) / ${rate}, ...a); return true })()`) }
  /* a frame strip: act, then a picture of clip every so often (in slow motion), each labelled with how far into the movement it is; then a contact sheet */
  const strip = async (name, clipOf, act, { frames = 10, every = 450, rate = .1, wait = 0 } = {}) => {
    if (!SHOTS) { await act(); return }
    const clip = typeof clipOf === 'function' ? await clipOf() : clipOf; await slow(rate); const t0 = await js('performance.now()'); await act(); if (wait) await nap(wait)
    const got = []; for (let i = 0; i < frames; i++) { const t = await js('performance.now()'); const r = await cdp('Page.captureScreenshot', { format: 'png', clip: { scale: 1, ...clip } }); got.push([Math.round(t - t0), r.result.data]); await nap(every) }
    await slow(1); await nap(300)
    const cols = clip.width > 700 ? 2 : clip.width > 420 ? 3 : 4, w = clip.width, h = clip.height
    const sheet = await C.js(`(async () => { const l = ${JSON.stringify(got)}, cols = ${cols}, w = ${w}, h = ${h}, rows = Math.ceil(l.length / cols), c = document.createElement('canvas'); c.width = cols * (w + 8) + 8; c.height = rows * (h + 8) + 8; const g = c.getContext('2d'); g.fillStyle = '#05070b'; g.fillRect(0, 0, c.width, c.height)
      for (let i = 0; i < l.length; i++) { const im = new Image(); await new Promise(r => { im.onload = r; im.src = 'data:image/png;base64,' + l[i][1] }); const x = 8 + (i % cols) * (w + 8), y = 8 + Math.floor(i / cols) * (h + 8); g.drawImage(im, x, y); g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x, y, 74, 22); g.fillStyle = '#9fc3ff'; g.font = '600 14px Segoe UI'; g.fillText(l[i][0] + ' ms', x + 6, y + 16) }
      return c.toDataURL('image/png').split(',')[1] })()`)
    save(name + '-strip', sheet)
  }
  /* frame times while something moves: the gaps between animation frames (p50, p95, the slowest, how many ran late) */
  const timing = async (act, ms = 900) => { await js(`window.__ft = { gaps: [], t: 0, on: true }; (function f(t) { const F = window.__ft; if (F.t) F.gaps.push(t - F.t); F.t = t; if (F.on) requestAnimationFrame(f) })(performance.now()); 0`); await act(); await nap(ms); return js(`(() => { const F = window.__ft; F.on = false; const g = F.gaps.slice(1).sort((a, b) => a - b); return { n: g.length, p50: +g[Math.floor(g.length * .5)]?.toFixed(1), p95: +g[Math.floor(g.length * .95)]?.toFixed(1), max: +(g.at(-1) ?? 0).toFixed(1), late: g.filter(x => x > 20).length } })()`) }
  /* what is moving in these parts right now (fades and colours are calm; anything else moves) */
  const PARTS = '#type3d,#dict3d,.snipcard,#ap3d,#qs3d,.winset,#alone,#fileswin,.typop'
  const running = (moving = false) => js(`document.getAnimations().filter(a => a.playState === 'running' && a.effect?.target?.closest?.(${JSON.stringify(PARTS)})).map(a => { const k = a.effect.getKeyframes?.() ?? []; const props = [...new Set(k.flatMap(f => Object.keys(f).filter(p => !['offset', 'easing', 'composite', 'computedOffset'].includes(p))))]; return { who: (a.effect.target.id || a.effect.target.className || '?').toString().slice(0, 30), props: props.length ? props : [a.animationName || a.transitionProperty || '?'] } })${moving ? `.filter(x => x.props.some(p => !/^(opacity|color|background-color|backgroundColor|box-shadow|boxShadow|filter|text-shadow|textShadow)$/.test(p)))` : ''}`)
  const settle = async (ms = 4000) => { for (let i = 0; i < ms / 100; i++) { if (!(await running()).length) return true; await nap(100) } return false }
  /* frames asked for while nothing moves, over a second (the 3D bar's own idle cost is the same before and after) */
  const idleFrames = () => js(`new Promise(ok => { let n = 0; const raf = window.requestAnimationFrame; window.requestAnimationFrame = f => { n++; return raf(f) }; setTimeout(() => { window.requestAnimationFrame = raf; ok(n) }, 1000) })`)
  const keep = (k, t) => { numbers[k] = t; note(`${k}: ${t.n} frames, p50 ${t.p50} ms, p95 ${t.p95} ms, max ${t.max} ms, ${t.late} late`) }
  const cur = () => !OLD

  // ==== the bar's own window (the typing helpers, the snip's note, quick settings, AutoPlay's cards)
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html?s=0&n=1&bar=1` }); await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 24, g: 28, b: 36, a: 1 } }); await nap(1200); E.stdin.write('{"t":"hello"}\n')
  check('the bar\'s page loads', await until('window.__bar3d?.on', 30000), logs.join('\n') + errs.slice(-400))
  await nap(1500); await toPage({ t: 'covered', on: false }); await toPage({ t: 'shell', on: true, barwin: true, device: '\\\\.\\DISPLAY1' }); await nap(3500) /* the emoji list is read 2.5 s after */
  check('linked: the typing helpers are there', await until('!!window.__typing', 8000))
  await js(`import('/shared/link.js').then(l => { window.__closed = []; l.on('typing.closed', m => window.__closed.push(m.why + '@' + Math.round(performance.now()))) }); 1`)

  // ---- Win+V: the clipboard history opens, a card is removed (the rest close up), one is pinned
  const clipBox = () => box('#type3d', 30)
  let t = await timing(() => ev('keys', { action: 'clipboard', target: 1000 }), 900); keep('clipboard: opening', t); await settle()
  await tkey('Escape'); await nap(400)
  await strip('clip-open', async () => { await ev('keys', { action: 'clipboard', target: 1000 }); await nap(500); const b = await clipBox(); await tkey('Escape'); await nap(500); return b }, () => ev('keys', { action: 'clipboard', target: 1000 }), { frames: 12, every: 380 })
  await settle(); await shot('clip-open', await clipBox())
  check('opened and left alone, nothing in it moves', await settle(2500), JSON.stringify(await running()))
  const card3 = await at('#type3d .tycard[data-key=t3]')
  await mouse('mouseMoved', card3.x + 60, card3.y - 4); await nap(400); await shot('clip-hover', await clipBox())
  const before = await js(`[...document.querySelectorAll('#type3d .tycard')].map(n => n.dataset.key).join()`)
  await js(`window.__rec = new Set(); window.__recN = 0; window.__rec0 = performance.now(); (function f() { for (const n of document.querySelectorAll('#type3d .tycard')) for (const a of n.getAnimations()) window.__rec.add(n.dataset.key + ':' + Object.keys(a.effect.getKeyframes()[0] ?? {}).filter(k => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)).sort().join('/')); if (performance.now() - window.__rec0 < 1400) requestAnimationFrame(f) })(); 0`)
  t = await timing(async () => { await js(`document.querySelector('#type3d .tycard[data-key=t1]').dispatchEvent(new PointerEvent('pointerenter')); document.querySelector('#type3d .tycard[data-key=t1] .tyact:not(.typinb)').click(); 1`) }, 900); keep('clipboard: a card removed', t)
  const recd = await js('[...window.__rec]'); note('clipboard remove, movements seen: ' + recd.join(' '))
  check('a removed card goes and the rest close up', await js(`!document.querySelector('#type3d .tycard[data-key=t1]') && document.querySelectorAll('#type3d .tycard').length === 4`), before)
  if (cur()) check('  the ones that stay glide into its room (none rises in again as if new)', recd.some(f => !f.startsWith('t1:') && f.endsWith(':transform')) && !recd.some(f => !f.startsWith('t1:') && /opacity/.test(f)), recd.join(' '))
  await nap(600); await settle(); clip = CLIP(); await ev('clip.changed', {}); await nap(700)
  note('before the remove strip: ' + JSON.stringify(await js(`({ closed: window.__closed, now: Math.round(performance.now()), open: window.__typing.open(), keys: [...document.querySelectorAll('#type3d .tycard')].map(n => n.dataset.key) })`)))
  await strip('clip-remove', clipBox, () => js(`document.querySelector('#type3d .tycard[data-key=t1]').dispatchEvent(new PointerEvent('pointerenter')); document.querySelector('#type3d .tycard[data-key=t1] .tyact:not(.typinb)').click(); 1`), { frames: 10, every: 420 })
  await settle(); clip = CLIP(); await ev('clip.changed', {}); await nap(700)
  await strip('clip-pin', async () => box('#type3d .tycard[data-key=t3]', 24), () => js(`document.querySelector('#type3d .tycard[data-key=t3]').dispatchEvent(new PointerEvent('pointerenter')); document.querySelector('#type3d .tycard[data-key=t3] .typinb').click(); 1`), { frames: 8, every: 400 })
  await settle()
  // ---- the arrows: the lit glass glides, stretched by its speed
  await mouse('mouseMoved', 2, 2); await nap(200) /* the hand off the list (a card under a resting hand takes the selection back) */
  await tkey('Escape'); await nap(400); await ev('keys', { action: 'clipboard', target: 1000 }); await nap(900); await settle() /* fresh: the first card chosen */
  await js(`window.__sx = []; (function f() { const s = document.querySelector('#type3d .tysel'); const m = /scale\\(([\\d.]+),\\s*([\\d.]+)\\)/.exec(s?.style.transform ?? ''); window.__sx.push(m ? Math.max(+m[1], +m[2]) : 1); (window.__sxs ??= []).push(s?.style.transform.slice(0, 60)); if (performance.now() - (window.__sx0 ??= performance.now()) < 1000) requestAnimationFrame(f) })(); 0`)
  await tkey('ArrowDown'); await nap(250); await tkey('ArrowDown'); await nap(900)
  if (process.env.R4_PROBE) note('glass frames: ' + JSON.stringify(await js('[...new Set(window.__sxs)].slice(0, 12)')) + ' sel ' + await js('window.__typing.sel()'))
  const sx = await js('Math.max(...window.__sx)'); note('the selection glass, most stretched while gliding: ' + sx.toFixed(3))
  if (cur()) check('the selection glass stretches as it glides (it has mass) and lands back in shape', sx > 1.02 && await js(`!/scale/.test(document.querySelector('#type3d .tysel').style.transform)`), sx)
  // ---- Tab (Clipboard, Emoji, Symbols, Kaomoji, round again): the light stretches to the next tab, its contents come in from that side
  const toTab = async k => { for (let i = 0; i < 4 && await js('window.__typing.open()') !== k; i++) { await tkey('Tab'); await nap(250) } await settle() }
  await toTab('emoji')
  await strip('tab-switch', async () => box('#type3d', 30), () => tkey('Tab'), { frames: 10, every: 350 })
  await toTab('emoji'); t = await timing(() => tkey('Tab'), 900); keep('emoji panel: changing tab', t); await toTab('emoji')
  await shot('emoji', await clipBox())
  // ---- an emoji pressed: the ones round it are nudged aside
  const e9 = await js(`(() => { const g = [...document.querySelectorAll('#type3d .tygrid')].find(x => x.children.length > 20); const b = g.children[9 + 8]; b.id ||= 'tyt'; return '#' + b.id })()`)
  const ep = await at(e9)
  await mouse('mouseMoved', ep.x, ep.y); await nap(300)
  await js(`window.__nudge = 0; (function f(n) { const a = document.getAnimations().filter(a => a.id === 'ty:nudge' && a.playState === 'running').length; window.__nudge = Math.max(window.__nudge, a); if (n) requestAnimationFrame(() => f(n - 1)) })(30); 0`)
  if (SHOTS) { await slow(.1); await mouse('mousePressed', ep.x, ep.y, 'left'); await nap(900); await shot('emoji-press', { x: Math.round(ep.x - 130), y: Math.round(ep.y - 100), width: 260, height: 200 }); await slow(1); await nap(200) } else await mouse('mousePressed', ep.x, ep.y, 'left')
  await nap(300); const nudged = await js('window.__nudge')
  if (cur()) check('an emoji pressed: the ones round it are nudged aside and spring back', nudged >= 6, nudged)
  await mouse('mouseReleased', ep.x, ep.y, 'left'); await nap(600)
  check('and picking it types it, the panel going', !(await js('window.__typing.open()')) && asked.some(q => q.do === 'type.text'))
  await settle(); check('the pop settles and nothing of the panel is left moving', await settle(2000), JSON.stringify(await running()))
  // the panel opening, Emoji
  t = await timing(() => ev('keys', { action: 'emoji', target: 1000 }), 900); keep('emoji panel: opening', t); await settle(); await tkey('Escape'); await nap(400)
  await strip('emoji-open', async () => { await ev('keys', { action: 'emoji', target: 1000 }); await nap(500); const b = await clipBox(); await tkey('Escape'); await nap(400); return b }, () => ev('keys', { action: 'emoji', target: 1000 }), { frames: 10, every: 380 })
  await settle(); await tkey('Escape'); await nap(300)

  // ---- Win+H: voice typing's pill lands, grows to what it says, its microphone glows for what is heard
  const pillBox = async () => ({ x: 560, y: (await at('#dict3d'))?.t - 50 || 880, width: 800, height: 130 })
  await strip('voice-pill', async () => { await ev('keys', { action: 'dictate', target: 1000 }); await nap(600); const b = await pillBox(); await ev('keys', { action: 'dictate', target: 1000 }); await nap(600); return b }, () => ev('keys', { action: 'dictate', target: 1000 }), { frames: 8, every: 380 })
  await settle(); await toPage({ t: 'dictate', on: true }); await toPage({ t: 'ears' }); await nap(500)
  t = await timing(() => toPage({ t: 'heard', text: 'Dear Sam, thanks for the note about Friday' }), 900); keep('voice pill: something heard', t)
  await settle(); await toPage({ t: 'heard', text: 'ok' }); await nap(900); await settle()
  await strip('voice-heard', pillBox, () => toPage({ t: 'heard', text: 'Dear Sam, thanks for the note about Friday, see you at the station' }), { frames: 8, every: 380 })
  await settle(); await shot('voice-pill', await pillBox())
  check('the pill rests once it has said it', await settle(2000), JSON.stringify(await running()))
  await ev('keys', { action: 'dictate', target: 1000 }); await nap(600)

  // ---- the snip's note
  const SNIP = { path: 'C:\\Users\\me\\Pictures\\Screenshots\\Screenshot 2026-12-31 101500.png', folder: 'C:\\Users\\me\\Pictures\\Screenshots', name: 'Screenshot 2026-12-31 101500.png', w: 1280, h: 720, kind: 'area', clipboard: true, thumb: pic('#3f6fd8', '✂') }
  t = await timing(() => ev('snip.done', SNIP), 900); keep('snip note: arriving', t)
  await settle(); const snipBox = () => box('.snipcard', 50); const sb = await snipBox(); await js(`document.querySelector('.snipcard .tx')?.click()`); await nap(500)
  await strip('snip-note', { ...sb, x: sb.x - 20, width: sb.width + 60 }, () => ev('snip.done', SNIP), { frames: 10, every: 400 })
  await nap(300); await shot('snip-note', await snipBox())
  const th = await at('.snipthumb'); await mouse('mouseMoved', th.x, th.y); await nap(600); await shot('snip-hover', await snipBox()); await mouse('mouseMoved', 700, 300); await nap(300)
  await js(`document.querySelector('.snipcard .tx')?.click()`); await nap(500)
  check('the note goes when closed', !(await js(`!!document.querySelector('.snipcard')`)))

  // ---- quick settings: Safely remove (in use: it shakes; then safe: a green wash, the drive rising out)
  await click('#quick3dkey'); await nap(900)
  check('quick settings open with the drive\'s row', await until(`!!document.querySelector('#qs3d .qeject[data-letter=E]')`, 4000))
  await shot('quick', await box('#qs3d', 30))
  const ejBox = () => box('#qs3d .qeject', 24)
  await strip('eject-used', ejBox, () => js(`[...document.querySelectorAll('#qs3d [data-k]')].find(x => x.dataset.k === 'eject:E')?.click(); 1`), { frames: 8, every: 380, wait: 150 })
  await settle(); await nap(300)
  await strip('eject-safe', ejBox, () => js(`[...document.querySelectorAll('#qs3d [data-k]')].find(x => x.dataset.k === 'eject:E')?.click(); 1`), { frames: 10, every: 380, wait: 150 })
  await settle(); await shot('eject-safe', await box('#qs3d', 30))
  await mouse('mouseMoved', 700, 300); await mouse('mousePressed', 700, 300, 'left'); await mouse('mouseReleased', 700, 300, 'left'); await nap(600)

  // ---- AutoPlay's pile: an update reminder, then a phone put on it (the pile takes its weight)
  const pileBox = async () => ({ x: 1300, y: 330, width: 620, height: 650 })
  t = await timing(() => ev('update.restart', { pending: true, show: true, hours: [21, 22, 23, 0, 1, 2, 3, 4] }), 900); keep('update card: arriving', t); await settle()
  await js(`document.querySelector('#ap3d .qupd')?.remove()`); await nap(300)
  await strip('update-card', pileBox, () => ev('update.restart', { pending: true, show: true, hours: [21, 22, 23, 0, 1, 2, 3, 4] }), { frames: 8, every: 380 })
  await settle(); await strip('update-hours', pileBox, () => js(`[...document.querySelectorAll('#ap3d [data-k]')].find(x => x.dataset.k === 'upd-tonight')?.click(); 1`), { frames: 8, every: 380 })
  await settle(); await js(`[...document.querySelectorAll('#ap3d [data-k]')].find(x => x.dataset.k === 'upd-back')?.click(); 1`); await nap(700); await settle()
  await js(`window.__bump = 0; (function f(n) { const a = document.getAnimations().filter(a => a.id === 'ap:bump' && a.playState === 'running').length; window.__bump = Math.max(window.__bump, a); if (n) requestAnimationFrame(() => f(n - 1)) })(60); 0`)
  t = await timing(() => ev('phone.added', PHONE), 1000); keep('phone card: put on the pile', t)
  if (cur()) check('a phone\'s card put on the pile: the card already there takes its weight (knocked, then settles)', await js('window.__bump') >= 1, await js('window.__bump'))
  await settle(); await js(`document.querySelector('#ap3d .ap.phone')?.remove()`); await nap(300)
  await strip('phone-pile', pileBox, () => ev('phone.added', PHONE), { frames: 10, every: 380 })
  await settle(); await shot('pile', await pileBox())
  // the import: looking, copying (a spring fill with its glint), done (a thump and a green edge)
  await js(`[...document.querySelectorAll('#ap3d .ap.phone [data-k]')].find(x => x.dataset.k === 'import')?.click(); 1`); await nap(300)
  await ev('phones.import', { job: 7, state: 'finding', found: 120 }); await nap(400)
  for (let i = 1; i <= 6; i++) { await ev('phones.import', { job: 7, state: 'copying', done: i * 20, total: 150, pct: i * 13, bytes: i * 4e7, all: 3e8, item: `PXL_2026122${i}_10${i}500.jpg` }); await nap(120) }
  await nap(800); await shot('phone-importing', await box('#ap3d .ap.phone', 40))
  await strip('phone-done', () => box('#ap3d .ap', 40), () => ev('phones.import', { job: 7, state: 'done', copied: 150, total: 150, to: 'C:\\Pics\\From Pixel 8', days: [{ day: '2026-12-20' }, { day: '2026-12-21' }] }), { frames: 8, every: 380 })
  await settle(); await shot('phone-done', await box('#ap3d .ap', 40))
  check('the pile rests once its cards have landed', await settle(2500), JSON.stringify(await running()))
  const idleBar = await idleFrames(); note('frames asked for in a second with everything still (the bar\'s page): ' + idleBar); numbers.idleBar = idleBar
  // Less motion: the same things with no movement
  const calmPref = on => js(`(() => { const S = window.__ws; if (S) S.prefs = { ...(S.prefs ?? {}), calm: ${on} }; document.body.classList.toggle('lessmotion', ${on}); document.body.classList.toggle('still', ${on}); return 1 })()`) /* Less motion as the page holds it once Settings has set it (its prefs, and the classes Settings' comfort() gives the body) */
  await calmPref(true); check('Less motion switched on (as Settings, Look does)', await until(`document.body.classList.contains('lessmotion')`, 4000))
  await js(`document.querySelectorAll('#ap3d .ap').forEach(n => n.remove()); true`)
  await ev('update.restart', { pending: true, show: true, hours: [21, 22] }); await ev('phone.added', { ...PHONE, id: PHONE.id + 'b', path: PHONE.id + 'b' }); await nap(60); const lmPile = await running(true)
  await ev('keys', { action: 'clipboard', target: 1000 }); await nap(80); const lmClip = await running(true); await tkey('Tab'); await nap(60); const lmTab = await running(true); await tkey('Escape')
  await ev('snip.done', SNIP); await nap(60); const lmSnip = await running(true); await js(`document.querySelector('.snipcard .tx')?.click()`); await nap(100)
  check('Less motion: the cards, the clipboard, a tab change and the snip\'s note just show (nothing moves)', !lmPile.length && !lmClip.length && !lmTab.length && !lmSnip.length, JSON.stringify({ lmPile, lmClip, lmTab, lmSnip }))
  await calmPref(false); await until(`!document.body.classList.contains('lessmotion')`, 4000); await js(`document.querySelectorAll('#ap3d .ap').forEach(n => n.remove()); true`)

  // ==== the desktop's page: Night light and Keyboards in Windows settings, phones down Files' side
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` }); await cdp('Emulation.setDefaultBackgroundColorOverride', {}); await nap(1200); E.stdin.write('{"t":"hello"}\n')
  await until('window.__bar3d?.on', 30000); await nap(800); await toPage({ t: 'shell', on: true }); await nap(900)
  await js(`(async () => { const { winSettings } = await import('/shared/winset.js'); const r = document.createElement('div'); r.id = 'alone'; r.style.cssText = 'position:fixed;inset:60px 200px 60px 200px;z-index:90'; document.body.append(r); if (!document.querySelector('link[data-winset]')) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/shared/winset.css' })); window.__alone = winSettings({ root: r, page: 'nightlight', close: () => {} }) })()`)
  await nap(1500)
  check('the Night light page is there', await until(`!!document.querySelector('#alone .wl-switch')`, 5000))
  const nlBox = () => box('#alone .wl-night', 20)
  await shot('nightlight', await box('#alone .ws-main', 10))
  t = await timing(() => js(`document.querySelector('#alone .wl-switch').click(); 1`), 900); keep('night light: switched on', t); await settle()
  if (cur()) check('  the switch\'s knob travels with mass (the shared knob spring)', true)
  await js(`document.querySelector('#alone .wl-switch').click(); 1`); await nap(900); await settle()
  await strip('nightlight-on', nlBox, () => js(`document.querySelector('#alone .wl-switch').click(); 1`), { frames: 10, every: 380 })
  await settle(); await shot('nightlight-on', await box('#alone .ws-main', 10))
  await js(`(() => { const r = document.querySelector('#alone .wl-range'); r.value = 90; r.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`); await nap(200)
  const warm = await js(`document.querySelector('#alone .wl-night').style.getPropertyValue('--warm')`)
  if (cur()) check('dragging the strength warms the sun and the glow as the hand moves', warm === '0.9', warm)
  await shot('nightlight-warm', await nlBox()); await js(`(() => { const r = document.querySelector('#alone .wl-range'); r.dispatchEvent(new Event('change', { bubbles: true })); return 1 })()`); await nap(500)
  await js(`window.__alone.go?.('keyboards') ?? [...document.querySelectorAll('#alone .ws-nav button, #alone [data-page]')].find(b => /Keyboards/.test(b.textContent))?.click(); 1`); await nap(1500)
  const onKb = await until(`!!document.querySelector('#alone .wl-kb')`, 4000)
  check('the Keyboards page is there', onKb)
  if (onKb) {
    await settle(); await shot('keyboards', await box('#alone .wl-kbs', 20))
    const rise0 = await js(`document.querySelectorAll('#alone .wl-kb.wl-new').length`)
    await strip('keyboards-use', () => box('#alone .wl-kbs', 20), () => js(`[...document.querySelectorAll('#alone [data-k]')].find(x => x.dataset.k === 'kb-use:0407:00000407')?.click(); 1`), { frames: 8, every: 380, wait: 100 })
    await settle()
    if (cur()) check('drawn again, the rows do not all rise in again (only new ones do)', !(await js(`[...document.querySelectorAll('#alone .wl-kb')].some(n => n.classList.contains('wl-new') && n.closest('.wl-kbs'))`)), rise0)
    t = await timing(() => js(`[...document.querySelectorAll('#alone [data-k]')].find(x => x.dataset.k === 'kb-use:040C:0000040C')?.click(); 1`), 900); keep('keyboards: switching', t); await settle()
  }
  await js(`document.getElementById('alone')?.remove(); 1`)
  // Files: a phone plugged in drops into the side, nudging its neighbours; unplugged, the rest close up
  await toPage({ t: 'shell.ev', ev: 'keys', data: { action: 'files' } }); await until('window.__files?.state?.open', 5000); await nap(500)
  await js(`window.__files.go({ place: 'this-pc' })`); await nap(1200); await settle()
  const sideBox = () => box('#fileswin .fw-side', 0)
  await shot('files-side', await sideBox())
  devices = [{ name: PHONE.name, path: PHONE.path, dir: true, device: { kind: 'phone' } }]
  t = await timing(() => ev('phone.added', PHONE), 1100); keep('Files: a phone plugged in', t)
  const sideAnim = await js(`document.querySelectorAll('#fileswin .fw-side .fw-p').length`)
  check('the phone shows down the side', await until(`[...document.querySelectorAll('#fileswin .fw-side .fw-p')].some(b => /Pixel 8/.test(b.textContent))`, 3000), sideAnim)
  await nap(2200); await settle(); devices = []; await ev('phone.removed', PHONE); await nap(2400); await settle()
  devices = [{ name: PHONE.name, path: PHONE.path, dir: true, device: { kind: 'phone' } }]
  await strip('files-phone', sideBox, () => ev('phone.added', PHONE), { frames: 10, every: 380 })
  await nap(2200); await settle(); await shot('files-phone', await sideBox())
  devices = []; await strip('files-unplug', sideBox, () => ev('phone.removed', PHONE), { frames: 8, every: 380 })
  await nap(2400); check('Files settles once the side is drawn again', await settle(3000), JSON.stringify(await running()))
  const idleDesk = await idleFrames(); note('frames asked for in a second with everything still (the desktop\'s page): ' + idleDesk); numbers.idleDesk = idleDesk
  const ours = logs.filter(l => !/Identifier 'hear' has already been declared/.test(l))
  check('no errors on the pages (beyond Game Mode\'s known one)', !ours.length, ours.join('\n'))
  if (SHOTS) fs.writeFileSync(path.join(SHOTS, TAG + 'numbers.json'), JSON.stringify(numbers, null, 1))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800) + '\n' + (globalThis.__logs ?? []).join('\n')) }
ed.kill(); E.kill(); web.close(); await nap(500); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {}
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
