// Refinement pass 5 on the real screen: the weight and motion of what was built after passes 1-4 (Network & internet, Wi-Fi, Bluetooth &
// devices and Power & battery: winset-net.js, in winset.js's pages; several windows of one app on one bar key: bar3d.js; game mode's Xbox and
// Game Pass parts: games/look.js; Files' clear glass: fileswin.css; quick settings' parked copy handing over to the real panel: quick.js).
// The real pages in headless Edge with the real graphics card, muted, on a fresh profile; a stand-in shell core answers from a pretend PC, so
// nothing on this PC is touched and nothing shows on the person's screen.
// Checks: the new motion is there (rows glide when a network is found, a choice's ring travels, the card answers a change, the stacked
// edges fan under the hand and riffle as the windows cycle, the Game Pass tab's light glides, a case's Xbox band catches the light, Files'
// selection and focus read over bright and dark, the parked copy and the real panel draw the same first frame), frames stay smooth, it all
// settles and then nothing runs, and Less motion moves nothing.
//   node tests/shell-refine5-page-test.mjs                      (checks and frame times only)
//   node tests/shell-refine5-page-test.mjs --shots              (also slow-motion frame strips and pictures in shots\r5-*)
//   node tests/shell-refine5-page-test.mjs --shots --old=<ref>  (the same, of those files as they were at that commit: shots\r5-old-*)
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(ROOT, 'shots') : null
const OLD = process.argv.find(a => a.startsWith('--old='))?.slice(6), TAG = OLD ? 'r5-old-' : 'r5-', ONLY = process.argv.find(a => a.startsWith('--only='))?.slice(7)?.split(',')
const MINE = ['shared/winset.js', 'shared/winset.css', 'shared/winset-net.js', 'shared/winset-net.css', 'shared/bar3d.js', 'shared/bar3d.css', 'games/look.js', 'games/look.css', 'shared/fileswin.css', 'shared/fileswin.js', 'shared/quick.js', 'shared/quick.css']
const OLDF = new Map(OLD ? MINE.map(f => [`/${f}`, execFileSync('git', ['show', `${OLD}:app/looks/${f}`], { cwd: ROOT })]) : [])
const part = p => !ONLY || ONLY.includes(p)
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 700))) }
const note = s => console.log('note  ' + s), numbers = {}
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-refine5-'))), data = path.join(tmp, 'data')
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
const pic = (c, l) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="14" fill="${c}"/><text x="32" y="43" font-family="Segoe UI,Arial" font-weight="700" font-size="30" text-anchor="middle" fill="#fff">${l}</text></svg>`)
const SSID = 'SercommAP-9781-5G'
const adapter = o => ({ id: '{A}', index: 12, name: 'Wi-Fi 2', desc: 'MediaTek Wi-Fi 7 MT7925 Wireless LAN Card', kind: 'wifi', up: true, speed: 1201e6, mac: 'DC:56:7B:2E:0A:BB', ipv4: [{ ip: '192.168.1.23', mask: '255.255.255.0' }], ipv6: ['2a00:23c7:1234:5678::1a2b'], gateway: ['192.168.1.1'], dns: ['192.168.1.1', '1.1.1.1'], dhcp: true, sent: 2.1e9, received: 38.4e9, ...o })
const netStatus = o => { const w = adapter({ ssid: SSID }); return { kind: 'wifi', internet: true, main: w, over: null, adapters: [w, adapter({ id: '{B}', index: 7, name: 'Ethernet 3', desc: 'Realtek PCIe 5GbE Family Controller', kind: 'ethernet', up: false, speed: null, mac: '04:7C:16:AA:BB:CC', ipv4: [], ipv6: [], gateway: [], dns: [], sent: 0, received: 0 })], airplane: false, vpn: [], proxy: { autoDetect: true, script: '', manual: false, server: '', bypass: '', local: false }, pc: 'DESKTOP-ALEX', ...o } }
const NETQ = o => ({ test: false, sound: null, wifi: { present: true, on: true, switchOff: false, state: 'connected', ssid: SSID, profile: SSID, signal: 88, secured: true, why: null }, net: { kind: 'wifi', internet: true }, radios: { airplane: false, airplaneFrom: 'radio-manager', wifi: 'on', bluetooth: 'on', mobile: 'none', access: 'Allowed' },
  bluetooth: { present: true, on: true, devices: [], why: null }, battery: { present: true, percent: 64, plugged: false, charging: false, minutesLeft: 212, saver: false }, power: { plan: 'Balanced', canChange: true, mode: 'balanced', effective: 'balanced' }, brightness: { screens: [] }, nightLight: { on: false }, keyboard: { many: false }, ...o })
const NET = (ssid, signal, o = {}) => ({ ssid, signal, secured: true, security: 'personal', connected: false, known: false, profile: null, canJoin: true, ...o })
const NETS = () => ({ present: true, on: true, scanned: false, why: null, networks: [NET(SSID, 88, { connected: true, known: true, profile: SSID }), NET('BT-Hub-7F2A', 62), NET('Cafe Free WiFi', 35, { secured: false, security: 'open' }), NET('Neighbour 5G', 30)] })
const SAVED = () => ({ present: true, profiles: [{ name: SSID, ssid: SSID, auto: true, security: 'WPA2-Personal', inRange: true, connected: true, forAll: true, policy: false, canChange: true }, { name: 'Home Old', ssid: 'Home Old', auto: false, security: 'WPA2-Personal', inRange: false, connected: false, forAll: false, policy: false, canChange: true }] })
const PROPS = () => ({ present: true, connected: true, ssid: SSID, profile: SSID, bssid: '76:37:5f:02:a8:ed', band: '5 GHz', channel: 36, frequency: 5180, phy: 'Wi-Fi 6', standard: '802.11ax', security: 'WPA2-Personal', cipher: 'AES (CCMP)', signal: 88, rssi: -52, rx: 1201, tx: 1201, auto: true, adapter: adapter() })
const BTD = () => ({ pc: 'DESKTOP-ALEX', devices: [{ id: 'AABBCCDDEEFF', name: 'WH-1000XM5', kind: 'audio', connected: true, battery: 72, canConnect: true, le: false }, { id: 'A1B2C3D4E5F6', name: 'MX Master 3S', kind: 'input', connected: true, battery: null, canConnect: false, le: true }, { id: '112233445566', name: 'DualSense Wireless Controller', kind: 'controller', connected: false, battery: 15, canConnect: false, le: false }, { id: '0A0B0C0D0E0F', name: 'Galaxy Buds2 Pro', kind: 'audio', connected: false, battery: null, canConnect: true, le: false }] })
const DAY = (() => { const now = Math.floor(Date.now() / 1000), l = []; let p = 96; for (let i = 1440; i >= 0; i -= 2) { const c = i > 700 && i < 820; p = Math.max(8, Math.min(100, p + (c ? 0.9 : -0.09))); l.push([now - i * 60, Math.round(p), c ? 1 : 0]) } return l })()
const POW = o => ({ test: false, plan: 'Balanced', balanced: true, battery: { present: true, percent: 64, plugged: false, charging: false, minutesLeft: 212, saver: false }, lid: true, screen: { ac: 600, dc: 300 }, sleep: { ac: 1800, dc: 900 }, hibernate: { ac: 0, dc: 0 }, button: { ac: 'sleep', dc: 'sleep' }, lidAction: { ac: 'sleep', dc: 'sleep' }, saver: { at: 20, dim: true, on: false }, health: { design: 57000, full: 52440, cycles: 312 }, history: DAY, ...o })
let PC = { quick: NETQ(), net: netStatus(), nets: NETS(), saved: SAVED(), props: PROPS(), bt: BTD(), pow: POW(), usage: { days: 30, networks: [{ name: SSID, kind: 'wifi', sent: 12e9, received: 310e9 }] } }
let WINS = [{ hwnd: 1000, title: 'Notepad', app: 'notepad', exe: 'C:\\Apps\\notepad.exe', active: true, icon: pic('#3a7bd5', 'N') }]
const reply = q => { switch (q.do) {
  case 'windows': return WINS
  case 'tray': return []
  case 'quick.state': return PC.quick
  case 'netset.status': return PC.net
  case 'netset.usage': return PC.usage
  case 'wifi.list': return { ...PC.nets, scanned: !!q.scan }
  case 'wifi.scan': return { started: true }
  case 'wifiset.saved': return PC.saved
  case 'wifiset.props': return PC.props
  case 'wifiset.auto': case 'wifiset.forget': return { done: true }
  case 'radio.set': return { started: true }
  case 'btset.devices': return PC.bt
  case 'btset.connect': case 'btset.remove': return { done: true }
  case 'btset.find': return { looking: !!q.on }
  case 'powerset.state': return PC.pow
  case 'powerset.set': return { done: true, state: PC.pow }
  case 'powerset.plan': case 'power.mode': PC.quick.power.mode = q.mode ?? PC.quick.power.mode; return { done: true }
  case 'previews.hover': case 'previews.select': case 'previews.leave': case 'previews.hide': return { mode: 'idle' }
  case 'files.places': return { mine: [{ name: 'Documents', path: 'C:\\Pretend\\Documents' }, { name: 'Pictures', path: 'C:\\Pretend\\Pictures' }, { name: 'Music', path: 'C:\\Pretend\\Music' }], drives: [{ name: 'Local Disk (C:)', path: 'C:\\', drive: { total: 1e12, free: 4e11 } }], devices: [], bin: { items: 0 } }
  case 'files.list': return FOLDER(q.path)
  case 'files.clip': case 'files.undo?': return { count: 0 }
  default: return true
} }
const FOLDER = p => ({ kind: 'folder', path: p ?? 'C:\\Pretend\\Documents', name: 'Documents', crumbs: [{ name: 'This PC', path: 'this-pc' }, { name: 'Documents', path: 'C:\\Pretend\\Documents' }],
  items: [['Projects', true], ['Receipts 2026', true], ['Travel', true], ['Quarterly report.docx', false, 'Word Document', 48e3], ['Budget 2027.xlsx', false, 'Excel Worksheet', 21e3], ['Holiday list.txt', false, 'Text Document', 1.2e3], ['Notes from the meeting.md', false, 'Markdown', 3e3], ['Photo of the bridge.jpg', false, 'JPEG image', 2.4e6]].map(([name, dir, type, size], i) => ({ name, path: 'C:\\Pretend\\Documents\\' + name, dir, type: type ?? 'File folder', size: size ?? 0, at: Date.now() - i * 86400e3 })) })

if (true) try {
  const mk = async () => { const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank', newWindow: true }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true }); const cdp = (m, p) => send(m, p, S); const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }; return { S, cdp, js } }
  const P = await mk(), C = await mk(), { cdp, js } = P
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = globalThis.__logs = [], asked = []
  cdpEars.add(m => { if (m.sessionId !== P.S) return; if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n'); else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); asked.push(q); if (q.t === 'shell.do') setTimeout(() => toPage({ t: 'shell.re', id: q.id, ok: true, data: reply(q) }), 15) } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Animation.enable'); await cdp('Emulation.setFocusEmulationEnabled', { enabled: true }); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t === 'reload' || m.t === 'restyle') return; if (pretendGames && /^games/.test(m.t ?? '')) return /* game mode shows only the pretend library, never this PC's */; toPage(m) })
  let pretendGames = false
  const until = async (f, ms = 20000) => { for (let i = 0; i < ms / 100; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(100) } return null }
  const mouse = (type, x, y, button = 'none') => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount: type === 'mouseMoved' ? 0 : 1, buttons: type === 'mouseReleased' || button === 'none' ? 0 : 1 })
  const at = sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom } })()`)
  const click = async sel => { const p = await at(sel); if (!p) return false; await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, 'left'); await mouse('mouseReleased', p.x, p.y, 'left'); return true }
  const ev = (e, d) => toPage({ t: 'shell.ev', ev: e, data: d })
  const box = async (sels, pad = 40) => js(`(() => { const l = ${JSON.stringify([].concat(sels))}.flatMap(s => [...document.querySelectorAll(s)]).filter(n => n.getClientRects().length).map(n => n.getBoundingClientRect()); if (!l.length) return null; const L = Math.max(0, Math.min(...l.map(r => r.left)) - ${pad}), T = Math.max(0, Math.min(...l.map(r => r.top)) - ${pad}), R = Math.min(innerWidth, Math.max(...l.map(r => r.right)) + ${pad}), B = Math.min(innerHeight, Math.max(...l.map(r => r.bottom)) + ${pad}); return { x: Math.round(L), y: Math.round(T), width: Math.round(R - L), height: Math.round(B - T) } })()`)
  const save = (name, b64) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, TAG + name + '.png'), Buffer.from(b64, 'base64')) }
  const shot = async (name, clip) => { if (!SHOTS || !clip) return null; const r = await cdp('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 1, ...clip } } : {}) }); save(name, r.result.data); return r.result.data }
  /* slow motion: the browser's animations and the page's own clock (performance.now, animation frames, timers) at the given rate */
  const slow = async rate => { await cdp('Animation.setPlaybackRate', { playbackRate: rate }); await js(`(() => { const P = performance; if (!window.__w) window.__w = { now: P.now.bind(P), raf: requestAnimationFrame.bind(window), st: setTimeout.bind(window) }; const w = window.__w, base = w.now(), off = P.now(); P.now = () => off + (w.now() - base) * ${rate}; window.requestAnimationFrame = f => w.raf(t => f(off + (t - base) * ${rate})); window.setTimeout = (f, ms, ...a) => w.st(f, (ms || 0) / ${rate}, ...a); return true })()`) }
  /* a frame strip: act, then a picture of clip every so often (in slow motion), each labelled with how far into the movement it is; then a contact sheet */
  const strip = async (name, clipOf, act, { frames = 10, every = 450, rate = .1, wait = 0 } = {}) => {
    if (!SHOTS) { await act(); return }
    const clip = typeof clipOf === 'function' ? await clipOf() : clipOf; if (!clip) { await act(); return } await slow(rate); const t0 = await js('performance.now()'); await act(); if (wait) await nap(wait)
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
  let PARTS = '.winset,#alone'
  const running = (moving = false) => js(`document.getAnimations().filter(a => a.playState === 'running' && a.effect?.target?.closest?.(${JSON.stringify(PARTS)})).map(a => { const k = a.effect.getKeyframes?.() ?? []; const props = [...new Set(k.flatMap(f => Object.keys(f).filter(p => !['offset', 'easing', 'composite', 'computedOffset'].includes(p))))]; return { who: (a.effect.target.id || a.effect.target.className || '?').toString().slice(0, 30), props: props.length ? props : [a.animationName || a.transitionProperty || '?'], inf: a.effect.getTiming?.().iterations === Infinity } })${moving ? `.filter(x => x.props.some(p => !/^(opacity|color|background-color|backgroundColor|box-shadow|boxShadow|filter|text-shadow|textShadow|outline-color|border-color)$/.test(p)))` : ''}`)
  const settle = async (ms = 4000) => { for (let i = 0; i < ms / 100; i++) { if (!(await running()).filter(a => !a.inf).length) return true; await nap(100) } return false }
  /* frames asked for while nothing moves, over a second */
  const idleFrames = () => js(`new Promise(ok => { let n = 0; const raf = window.requestAnimationFrame; window.requestAnimationFrame = f => { n++; return raf(f) }; setTimeout(() => { window.requestAnimationFrame = raf; ok(n) }, 1000) })`)
  const keep = (k, t) => { numbers[k] = t; note(`${k}: ${t.n} frames, p50 ${t.p50} ms, p95 ${t.p95} ms, max ${t.max} ms, ${t.late} late`) }
  const cur = () => !OLD
  const calmPref = on => js(`(() => { const S = window.__ws; if (S) S.prefs = { ...(S.prefs ?? {}), calm: ${on} }; document.body.classList.toggle('lessmotion', ${on}); document.body.classList.toggle('still', ${on}); return 1 })()`) /* Less motion as the page holds it once Settings has set it */
  /* every animation seen on these nodes over a while (what moved, by property), to say what the motion was */
  const record = (sel, ms = 1200) => js(`window.__rec = new Set(); window.__rec0 = performance.now(); (function f() { for (const a of document.getAnimations()) { const t = a.effect?.target; if (!t?.closest?.(${JSON.stringify(sel)})) continue; const k = (a.effect.getKeyframes?.() ?? [])[0] ?? {}; window.__rec.add((a.id || a.animationName || '') + ':' + (t.dataset?.row ?? (t.className?.baseVal ?? t.className ?? '').toString().split(' ')[0]) + ':' + Object.keys(k).filter(p => !['offset', 'easing', 'composite', 'computedOffset'].includes(p)).sort().join('/')) } if (performance.now() - window.__rec0 < ${ms}) requestAnimationFrame(f) })(); 0`)
  const recorded = () => js('[...window.__rec]')

  // ==== 1. Windows settings: Network & internet, Wi-Fi, Bluetooth & devices, Power & battery (winset-net.js in winset.js's pages)
  if (part('settings')) {
    await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` }); await nap(1200); E.stdin.write('{"t":"hello"}\n')
    await until('window.__bar3d?.on', 30000); await nap(800); await toPage({ t: 'covered', on: false }); await toPage({ t: 'shell', on: true }); await nap(900)
    note('the page\'s body: ' + await js('document.body.className'))
    await js(`(async () => { const { winSettings } = await import('/shared/winset.js'); const r = document.createElement('div'); r.id = 'alone'; r.className = 'winset'; r.style.cssText = 'position:fixed;inset:40px 180px 40px 180px;z-index:90;border-radius:18px;overflow:hidden'; document.body.append(r); if (!document.querySelector('link[data-winset]')) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/shared/winset.css' })); window.__alone = winSettings({ root: r, page: 'wifi', close: () => {} }) })()`)
    check('the Wi-Fi page is there', await until(`document.querySelectorAll('#alone .wn-net').length >= 4`, 8000))
    await nap(1500)
    const mainBox = () => box('#alone .ws-main', 0), netsBox = () => box(['#alone .wn-hero', '#alone .wn-nets'], 16)
    await settle(); await shot('wifi', await mainBox())
    // a network found while Windows looks: the rows below glide down to make room, the new one rises in
    const found = () => { PC.nets = { ...NETS(), networks: [...NETS().networks.slice(0, 1), NET('Pixel hotspot', 74), ...NETS().networks.slice(1)] } }
    await record('#alone .wn-nets'); found(); let t = await timing(() => js(`window.__alone.load('wifi'); 1`), 1100); keep('Wi-Fi: a network found above the others', t)
    let rec = await recorded(); note('Wi-Fi rows, movements seen: ' + rec.join(' '))
    if (cur()) check('a network found above others: the ones below glide down into their new places (not re-drawn in place), the new one rises in', rec.some(r => /^:net:(BT-Hub|Cafe|Neighbour)[^:]*:transform$/.test(r)) && rec.some(r => /^:net:Pixel hotspot:opacity\/transform$/.test(r)), rec.join(' '))
    await settle(); PC.nets = NETS(); await js(`window.__alone.load('wifi'); 1`); await nap(900); await settle()
    await strip('wifi-found', netsBox, async () => { found(); await js(`window.__alone.load('wifi'); 1`) }, { frames: 10, every: 380 })
    await settle(); PC.nets = NETS(); await js(`window.__alone.load('wifi'); 1`); await nap(900); await settle()
    // a network opened, then closed: it unfolds on a spring; closed, the rows under it glide back up
    await js(`document.querySelector('#alone [data-k="net:BT-Hub-7F2A"]').click(); 1`); await nap(900); await settle()
    await shot('wifi-open', await netsBox())
    await record('#alone .wn-nets'); await js(`document.querySelector('#alone [data-k="net:BT-Hub-7F2A"]').click(); 1`); await nap(900); rec = await recorded()
    if (cur()) check('a network closed: the rows under it glide back up (the list closes with weight, nothing jumps)', rec.some(r => /^:net:(Cafe|Neighbour)[^:]*:transform$/.test(r)), rec.join(' '))
    await settle(); await js(`document.querySelector('#alone [data-k="net:BT-Hub-7F2A"]').click(); 1`); await nap(900); await settle()
    await strip('wifi-close', netsBox, () => js(`document.querySelector('#alone [data-k="net:BT-Hub-7F2A"]').click(); 1`), { frames: 8, every: 380 })
    await settle()
    // the card answers a change: Wi-Fi switched off by someone else, then on again and joined
    PC.quick = NETQ({ wifi: { ...NETQ().wifi, on: false, state: 'disconnected', ssid: null, signal: null } }); await js(`window.__alone.load('wifi'); 1`); await nap(900); await settle()
    PC.quick = NETQ(); await record('#alone .wn-hero'); t = await timing(() => js(`window.__alone.load('wifi'); 1`), 1200); keep('Wi-Fi: the card answers Wi-Fi coming on', t); rec = await recorded()
    if (cur()) check('Wi-Fi coming on and joining: the card answers (its picture pops, a bloom of green spreads from it)', rec.some(r => /^w:answer:/.test(r)) && rec.some(r => /^w:bloom:/.test(r)), rec.join(' '))
    check('  and settles: nothing of the page left moving', await settle(3000), JSON.stringify(await running()))
    PC.quick = NETQ({ wifi: { ...NETQ().wifi, on: false, state: 'disconnected', ssid: null, signal: null } }); await js(`window.__alone.load('wifi'); 1`); await nap(900); await settle(); PC.quick = NETQ()
    await strip('wifi-on', () => box('#alone .wn-hero', 20), () => js(`window.__alone.load('wifi'); 1`), { frames: 8, every: 380 })
    await settle(); await shot('wifi-hero', await box('#alone .wn-hero', 20))
    // Power & battery: the power mode's ring travels to the one tapped; the battery's number counts up as the cell fills
    await js(`window.__alone.go('power'); 1`); check('the Power & battery page is there', await until(`!!document.querySelector('#alone .wn-modes button[aria-pressed=true]')`, 6000))
    await js(`window.__pct = []; (function f(n) { const p = document.querySelector('#alone .wn-pct'); if (p) window.__pct.push(p.textContent); if (n) requestAnimationFrame(() => f(n - 1)) })(100); 0`); await nap(1800)
    const pcts = await js('[...new Set(window.__pct)]'); note('the battery\'s number while the page came: ' + pcts.join(' '))
    if (cur()) check('arriving, the battery\'s number counts up as its cell fills (and lands on the real one)', pcts.length > 4 && pcts.at(-1) === '64%', pcts.join(' '))
    await settle(); await shot('power', await mainBox())
    const modesBox = () => box('#alone .wn-modes', 18)
    await js(`window.__trav = []; (function f(n) { const r = document.querySelector('#alone .ws-travel'); if (r && !r.classList.contains('off')) window.__trav.push(Math.round(r.getBoundingClientRect().left) + ':' + Math.round(r.getBoundingClientRect().width)); if (n) requestAnimationFrame(() => f(n - 1)) })(90); 0`)
    t = await timing(() => js(`document.querySelector('#alone [data-k="mode:performance"]').click(); 1`), 1000); keep('Power mode: the ring travels to the one tapped', t)
    const trav = await js('window.__trav'); note('mode buttons: ' + JSON.stringify(await js(`[...document.querySelectorAll('#alone .wn-modes button')].map(b => Math.round(b.getBoundingClientRect().left) + ':' + Math.round(b.getBoundingClientRect().width))`))); note('the power mode ring, left:width over the move: ' + trav.join(' '))
    if (cur()) check('a power mode tapped: its ring glides over from the one picked before, stretching on the way (its width grows past a button\'s and gathers again)', trav.length > 6 && new Set(trav.map(x => x.split(':')[0])).size > 4 && Math.max(...trav.map(x => +x.split(':')[1])) > +trav[0].split(':')[1] + 8, trav.join(' '))
    await nap(500); check('  and it lands: the ring goes, the one tapped is picked', !(await js(`!!document.querySelector('#alone .ws-travel')`)) && await js(`document.querySelector('#alone [data-k="mode:performance"]').getAttribute('aria-pressed') === 'true'`))
    check('  nothing left moving', await settle(3000), JSON.stringify(await running()))
    await strip('power-mode', modesBox, () => js(`document.querySelector('#alone [data-k="mode:efficiency"]').click(); 1`), { frames: 10, every: 300 })
    await settle(); await shot('power-modes', await modesBox())
    // Bluetooth: a device removed, the others glide into its room
    await js(`window.__alone.go('bluetooth'); 1`); check('the Bluetooth page is there', await until(`document.querySelectorAll('#alone .wn-dev').length === 4`, 6000)); await nap(1200); await settle()
    await shot('bluetooth', await mainBox())
    const devsBox = () => box('#alone .wn-devs', 16)
    const drop1 = () => { PC.bt = { ...BTD(), devices: BTD().devices.filter(d => d.id !== 'A1B2C3D4E5F6') } }
    await record('#alone .wn-devs'); drop1(); t = await timing(() => js(`window.__alone.load('bluetooth'); 1`), 1000); keep('Bluetooth: a device gone, the others close up', t); rec = await recorded()
    if (cur()) check('a device gone: the tiles after it glide into its room', rec.some(r => /^:dev:(112233445566|0A0B0C0D0E0F):transform$/.test(r)), rec.join(' '))
    await settle(); PC.bt = BTD(); await js(`window.__alone.load('bluetooth'); 1`); await nap(900); await settle()
    await strip('bt-remove', devsBox, async () => { drop1(); await js(`window.__alone.load('bluetooth'); 1`) }, { frames: 8, every: 380 })
    await settle(); PC.bt = BTD(); await js(`window.__alone.load('bluetooth'); 1`); await nap(900); await settle()
    // focus rings: a network row and a power mode from the keyboard
    await js(`window.__alone.go('wifi'); 1`); await until(`document.querySelectorAll('#alone .wn-net').length >= 4`, 6000); await nap(1200); await settle()
    await js(`document.querySelector('#alone [data-k="net:Cafe Free WiFi"]').focus(); 1`); await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 }); await nap(300)
    await shot('wifi-focus', await netsBox())
    const idle = await idleFrames(); note('frames asked for in a second with the settings page still: ' + idle); numbers.idleSettings = idle
    // Less motion: the same changes, nothing moves
    await calmPref(true); await nap(200)
    found(); await js(`window.__alone.load('wifi'); 1`); await nap(80); const lmRows = await running(true); PC.nets = NETS()
    PC.quick = NETQ({ wifi: { ...NETQ().wifi, on: false, state: 'disconnected' } }); await js(`window.__alone.load('wifi'); 1`); await nap(300); PC.quick = NETQ(); await js(`window.__alone.load('wifi'); 1`); await nap(80); const lmHero = await running(true)
    await js(`window.__alone.go('power'); 1`); await until(`!!document.querySelector('#alone .wn-modes')`, 6000); await nap(400); await js(`document.querySelector('#alone [data-k="mode:balanced"]').click(); 1`); await nap(60); const lmMode = await running(true); const lmRing = await js(`!!document.querySelector('#alone .ws-travel:not(.off)')`)
    check('Less motion: a network found, the card\'s answer and a power mode tapped just change (nothing moves, no ring travels)', !lmRows.length && !lmHero.length && !lmMode.length && !lmRing, JSON.stringify({ lmRows, lmHero, lmMode, lmRing }))
    await calmPref(false); await js(`document.getElementById('alone')?.remove(); 1`)
  }

  // ==== 2. several windows of one app on one bar key (bar3d.js): the stacked edges fan under the hand, riffle as the windows cycle
  if (part('bar')) {
    PARTS = '#shelf3d'
    const NP = (h, t, o = {}) => ({ hwnd: h, title: t + ' - Notepad', app: 'notepad', exe: 'C:\\Apps\\notepad.exe', icon: pic('#3a7bd5', 'N'), ...o })
    WINS = [NP(1000, 'Shopping list', { active: true }), NP(1001, 'Untitled'), { hwnd: 2000, title: 'Inbox - Mail', app: 'mail', exe: 'C:\\Apps\\mail.exe', icon: pic('#d5603a', 'M') }]
    await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html?s=0&n=1&bar=1` }); await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 24, g: 28, b: 36, a: 1 } }); await nap(1200); E.stdin.write('{"t":"hello"}\n')
    check('the bar\'s page loads', await until('window.__bar3d?.on', 30000), logs.join('\n') + errs.slice(-400))
    await nap(1500); await toPage({ t: 'covered', on: false }); await toPage({ t: 'shell', on: true, barwin: true, device: '\\\\.\\DISPLAY1' }); await nap(2500)
    const GK = '#shelf3d .k3.app[data-group="exe:c:\\\\apps\\\\notepad.exe"]'
    check('two Notepad windows share one key, with a badge and a stacked edge', await until(`document.querySelector(${JSON.stringify(GK)})?.dataset.stack === '1'`, 8000), await js(`[...document.querySelectorAll('#shelf3d .k3.app')].map(b => b.dataset.group + '/' + b.dataset.stack).join()`))
    const keyBox = async () => { const p = await at(GK); return p && { x: Math.round(p.x - 90), y: Math.round(p.t - 70), width: 180, height: Math.round(p.b - p.t + 90) } }
    await mouse('mouseMoved', 960, 300); await nap(600); await settle(); const kb0 = await keyBox(); await shot('group-key', kb0)
    const edgeY = () => js(`[...document.querySelectorAll(${JSON.stringify(GK + ' .stk3d i')})].map(i => { const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(i).transform); return m ? +(+m[1].split(',')[5]).toFixed(2) : 0 })`)
    const k = await at(GK); let t = await timing(async () => { await mouse('mouseMoved', k.x, k.y + 4) }, 900); keep('grouped key: the hand over it', t)
    const fan = await edgeY(); note('the stacked edges under the hand (px up): ' + fan.join(' '))
    if (cur()) check('under the hand, the window behind fans up off the key a little', fan[0] <= -0.9, fan.join(' '))
    await shot('group-key-hover', await keyBox())
    /* a click shows its windows (the previews); with them showing, the next click brings the next one forward: the edges riffle */
    await click(GK); await nap(200); await ev('previews.shown', {}); await nap(300)
    await record(GK); t = await timing(() => click(GK), 900); keep('grouped key: the next window forward', t); let rec = await recorded(); note('the grouped key, movements seen: ' + rec.join(' '))
    check('clicked again with its windows showing, it asks for the next one forward', asked.some(q => q.do === 'window.focus' && q.hwnd === 1001), JSON.stringify(asked.filter(q => /window|previews/.test(q.do)).slice(-4)))
    if (cur()) check('  and the edges behind riffle, the badge ticks (the windows going round felt on the key)', rec.some(r => /^riffle::transform$/.test(r)) && rec.some(r => /^riffle:n3:scale$/.test(r)), rec.join(' '))
    await settle(); check('  then it all settles', await settle(2500), JSON.stringify(await running()))
    await strip('group-riffle', keyBox, () => click(GK), { frames: 8, every: 350 })
    await settle(); await ev('previews.closed', {}); await mouse('mouseMoved', 960, 300); await nap(800); await settle()
    /* a third window joins: its edge falls onto the stack with weight (the grouping's own landing, kept) */
    await strip('group-join', keyBox, () => ev('win.add', NP(1002, 'notes.txt')), { frames: 8, every: 350 })
    await nap(700); await settle(); check('a third window: two stacked edges and a badge of 3', await js(`(() => { const b = document.querySelector(${JSON.stringify(GK)}); return b.dataset.stack === '2' && b.querySelector('.n3').textContent === '3' })()`))
    await mouse('mouseMoved', k.x, k.y + 4); await nap(700); const fan3 = await edgeY(); note('three windows, under the hand: ' + fan3.join(' '))
    if (cur()) check('  under the hand the back edge fans further than the front one', fan3[1] < fan3[0] - .5, fan3.join(' '))
    await shot('group-key3-hover', await keyBox()); await mouse('mouseMoved', 960, 300); await nap(800); await settle()
    const idle = await idleFrames(); note('frames asked for in a second with the bar still: ' + idle); numbers.idleBar = idle
    await calmPref(true); await nap(200); await mouse('mouseMoved', k.x, k.y + 4); await nap(500); const lmFan = await edgeY()
    await click(GK); await nap(150); await ev('previews.shown', {}); await nap(100); await record(GK, 500); await click(GK); await nap(500); const lmRec = await recorded()
    check('Less motion: the edges stay put under the hand, and the next window forward riffles nothing', lmFan.every(y => y === 0) && !lmRec.some(r => /^riffle/.test(r)), JSON.stringify({ lmFan, lmRec }))
    await calmPref(false); await ev('previews.closed', {}); await mouse('mouseMoved', 960, 300); await nap(400)
  }

  // ==== 3. game mode's Xbox parts (games/look.js): the Game Pass tab's light, the XBOX band, where to play, what an Xbox game can be
  if (part('games')) {
    PARTS = '#tabs,#shelf,#now'; pretendGames = true
    const poster = (name, a, b) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="600" height="900" fill="url(#g)"/><circle cx="300" cy="360" r="170" fill="#ffffff22"/><text x="300" y="720" font-size="58" font-family="Segoe UI" font-weight="700" text-anchor="middle" fill="#fff">${name}</text></svg>`)
    const DAYMS = 864e5, now = Date.now(), game = (id, name, from, more = {}) => ({ id, name, from, froms: [from], via: [{ id, from, installed: more.installed ?? true, ...more.pass ? { pass: true } : {}, ...more.away ? { away: true } : {} }], installed: true, update: false, who: [], last: 0, min: 0, two: 0, ...more })
    const XB = (id, name, c, more) => game('xbox:' + id, name, 'Xbox', { art: { cover: poster(name, c[0], c[1]) }, ...more })
    const GAMES = [game('steam:1', 'Lamp', 'Steam', { last: now - 2 * DAYMS, min: 600, art: { cover: poster('Lamp', '#2a475e', '#0f1a26') } }), XB('Maker.LampQuest_abc', 'Lamp Quest', ['#1f9e1f', '#0b3a0b'], { last: now - DAYMS, min: 321 }), XB('Maker.Sky_abc', 'Sky Garden', ['#3a7bd5', '#102040'], { installed: false, away: true }),
      XB('Maker.Rain_abc', 'Rain Town', ['#6a3ad5', '#1c0f40'], { installed: false, pass: true }), XB('Maker.Moss_abc', 'Moss Keep', ['#2f8f6a', '#0c2a20'], { installed: false, pass: true }),
      { ...game('steam:2', 'Star Bay', 'Steam', { last: now - 5 * DAYMS, min: 80, art: { cover: poster('Star Bay', '#8a4ee0', '#2a1050') } }), froms: ['Steam', 'Xbox'], via: [{ id: 'steam:2', from: 'Steam', installed: true }, { id: 'xbox:Maker.Star_abc', from: 'Xbox', installed: true }] }]
    await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/games/index.html` }); await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 8, g: 10, b: 14, a: 1 } })
    check('game mode loads', await until('!!(window.__g && window.__wvL?.length)', 15000)); await nap(500)
    await toPage({ t: 'games', games: GAMES, accounts: [], states: {}, last: {}, smart: [{ id: 'xbox:Maker.LampQuest_abc', why: 'Played yesterday' }] }); await nap(900)
    const tabAt = name => js(`(() => { const b = [...document.querySelectorAll('#tabs button')].find(b => b.textContent.startsWith(${JSON.stringify(name)})); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
    const tapTab = async name => { const p = await tabAt(name); if (p) { await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, 'left'); await mouse('mouseReleased', p.x, p.y, 'left') } return !!p }
    const tabsBox = () => box('#tabs', 14)
    await tapTab('Installed'); await nap(900); await settle()
    await js(`window.__gl = []; (function f(n) { const g = document.querySelector('#tabs .tabglide'); if (g) window.__gl.push(Math.round(g.offsetLeft) + ':' + Math.round(g.offsetWidth)); if (n) requestAnimationFrame(() => f(n - 1)) })(80); 0`)
    let t = await timing(() => tapTab('Game Pass'), 900); keep('game mode: the Game Pass tab chosen', t)
    const gl = await js('window.__gl'); note('the tab light, left:width as it went: ' + gl.slice(0, 12).join(' '))
    if (cur()) check('the Game Pass tab chosen: the lit pill glides over from the tab before, stretching on the way, and lands', gl.length > 5 && new Set(gl.map(x => x.split(':')[0])).size > 3 && Math.max(...gl.map(x => +x.split(':')[1])) > +gl.at(-1).split(':')[1] + 10, gl.join(' '))
    await nap(300); check('  then it is gone and the tab itself is lit', !(await js(`!!document.querySelector('#tabs .tabglide')`)) && await js(`[...document.querySelectorAll('#tabs button')].find(b => b.textContent.startsWith('Game Pass'))?.getAttribute('aria-pressed') === 'true'`))
    await tapTab('Installed'); await nap(900)
    await strip('games-tab', tabsBox, () => tapTab('Game Pass'), { frames: 8, every: 300 })
    await settle(); await shot('games-tabs', await tabsBox())
    // what only an Xbox game can be, in its own tone
    await js(`[...document.querySelectorAll('.card')].find(c => c.g.name === 'Rain Town')?.click(); 1`); await nap(900)
    check('a Game Pass game says so, and that it installs from the Xbox app' + (cur() ? ', that part in its own tone with why on hover' : ''), /^PC Game Pass, installs from the Xbox app/.test(await js(`document.querySelector('#now p').textContent`)) && (!cur() || await js(`!!document.querySelector('#now .xnote.pass[title]')`)), await js(`document.querySelector('#now p').innerHTML`))
    await shot('games-gamepass', { x: 0, y: 200, width: 1920, height: 880 })
    // the XBOX band catches the light as the case comes out toward you
    await tapTab('Installed'); await nap(900); await settle()
    const bandOf = name => js(`(() => { const c = [...document.querySelectorAll('.card')].find(c => c.g.name === ${JSON.stringify(name)}); return c ? getComputedStyle(c.querySelector('.front'), '::before').backgroundImage.slice(0, 60) + '|' + (c.style.getPropertyValue('--k') || '0') : null })()`)
    const caseBox = name => js(`(() => { const c = [...document.querySelectorAll('.card')].find(c => c.g.name === ${JSON.stringify(name)}); const r = c.getBoundingClientRect(); return { x: Math.round(r.left - 30), y: Math.round(r.top - 60), width: Math.round(r.width + 60), height: Math.round(r.height + 90) } })()`)
    await js(`[...document.querySelectorAll('.card')].find(c => c.g.name === 'Lamp')?.click(); 1`); await nap(1200)
    const b0 = await bandOf('Lamp Quest'); await js(`[...document.querySelectorAll('.card')].find(c => c.g.name === 'Lamp Quest')?.click(); 1`)
    const cb = await caseBox('Lamp Quest'); await nap(120); const b1 = await bandOf('Lamp Quest'); note('the XBOX band resting / as the case comes out: ' + b0 + '  //  ' + b1)
    if (cur()) check('the XBOX band is Xbox green, and its line of light travels with the case as it comes out', /16, 124, 16|107c10/i.test(await js(`getComputedStyle([...document.querySelectorAll('.card')].find(c => c.g.name === 'Lamp Quest').querySelector('.front'), '::before').backgroundImage`)) && b0 !== b1, b0 + ' / ' + b1)
    await js(`[...document.querySelectorAll('.card')].find(c => c.g.name === 'Lamp Quest')?.click(); 1`) /* a second click would play it: aim elsewhere */; await js(`[...document.querySelectorAll('.card')].find(c => c.g.name === 'Lamp')?.click(); 1`); await nap(900); await settle()
    await strip('games-band', cb, () => js(`[...document.querySelectorAll('.card')].find(c => c.g.name === 'Lamp Quest')?.click(); 1`), { frames: 8, every: 300 })
    await nap(900); await shot('games-band', cb)
    // where to play: Star Bay is on Steam and Xbox
    await js(`[...document.querySelectorAll('.card')].find(c => c.g.name === 'Star Bay')?.click(); 1`); await nap(1000)
    check('a game on Steam and Xbox asks where to play', /Choose where to play/.test(await js(`document.querySelector('#now .as')?.textContent ?? ''`)))
    const ob = await at('#now .own button'); await record('#now'); await mouse('mouseMoved', ob.x, ob.y); await nap(500); const rec = await recorded()
    if (cur()) check('  under the hand, the words say where, rising into place', rec.some(r => /^g:say:as:/.test(r)) && /Play on Xbox/.test(await js(`document.querySelector('#now .as').textContent`)), rec.join(' '))
    await shot('games-where', { x: 0, y: 500, width: 1100, height: 420 })
    await mouse('mouseMoved', 1500, 200); await nap(400)
    const idle = await idleFrames(); note('frames asked for in a second with game mode still: ' + idle); numbers.idleGames = idle
    await js(`document.body.classList.add('still'); 1`); await tapTab('Installed'); await nap(60); const lmGlide = await js(`!!document.querySelector('#tabs .tabglide')`)
    await mouse('mouseMoved', ob.x, ob.y); await nap(60); const lmSay = await js(`document.getAnimations().filter(a => a.id === 'g:say').length`)
    check('Less motion: the tab light and the words just change', !lmGlide && !lmSay, JSON.stringify({ lmGlide, lmSay })); await js(`document.body.classList.remove('still'); 1`)
  }

  // ==== 4. Files' clear glass (fileswin.css): the window as Files shows it in its own window (app.html, true glass), over a bright desktop and
  // a dark one; the words, the rim, hover, the selection and the keyboard's ring must read over both, with nothing frosted or tinted white
  if (part('files')) {
    PARTS = '.fw'
    const BRIGHT = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe0ff"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#s)"/><rect x="180" y="140" width="900" height="760" rx="10" fill="#ffffff" stroke="#d0d6e0"/>${Array.from({ length: 24 }, (_, i) => `<rect x="220" y="${200 + i * 28}" width="${300 + (i * 137) % 480}" height="9" rx="3" fill="#5a6270"/>`).join('')}<circle cx="1500" cy="300" r="180" fill="#ffd54a"/><rect x="1150" y="600" width="600" height="300" rx="20" fill="#f4f6fa" stroke="#c8cfdb"/></svg>`)
    const DARK = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><defs><radialGradient id="d" cx=".7" cy=".3" r="1"><stop offset="0" stop-color="#2a3b66"/><stop offset="1" stop-color="#05070d"/></radialGradient></defs><rect width="1920" height="1080" fill="url(#d)"/><circle cx="1400" cy="260" r="120" fill="#e8743b" opacity=".6"/><rect x="200" y="700" width="700" height="220" rx="16" fill="#0c1220"/></svg>`)
    await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
    await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/shared/app.html?app=files&look=jarvis` }); await nap(1500)
    const bg = src => js(`(() => { let st = document.getElementById('r5bg'); if (!st) { st = document.createElement('style'); st.id = 'r5bg'; document.head.append(st) } st.textContent = 'html{background:url("${src}") center/cover no-repeat!important}body{background:transparent!important}'; return 1 })()`)
    await bg(BRIGHT); await toPage({ t: 'app.state', glass: true, active: true, max: false }); await toPage({ t: 'app.args', args: { target: { path: 'C:\\Pretend\\Documents' } } })
    check('Files opens in its own window, as clear glass', await until(`document.querySelectorAll('.fw-it').length >= 8 && document.body.classList.contains('glass')`, 10000), await js(`document.body.className + ' / ' + document.querySelectorAll('.fw-it').length`))
    await nap(1500); await settle()
    const whole = { x: 0, y: 0, width: 1920, height: 1080 }
    /* nothing frosted, nothing tinted white: the panes' own backgrounds stay clear */
    const panes = await js(`[...document.querySelectorAll('.fw-view,.fw-side,.fw-head')].map(n => { const c = getComputedStyle(n); return n.className.split(' ')[0] + ':' + c.backgroundColor + ':' + c.backgroundImage.slice(0, 20) + ':' + c.backdropFilter })`)
    check('the window stays clear and its panes carry only a slight dark tint: no blur, no white', panes.every(p => { const m = p.match(/rgba\((\d+), (\d+), (\d+), ([\d.]+)\):none:none$/); return m && +m[1] < 40 && +m[2] < 40 && +m[3] < 50 && +m[4] > 0.1 && +m[4] < 0.6 }), panes.join(' | '))
    const items = () => js(`[...document.querySelectorAll('.fw-it')].slice(0, 6).map(n => n.querySelector('.fw-n')?.textContent)`)
    const hoverIt = async i => { const p = await js(`(() => { const r = document.querySelectorAll('.fw-it')[${i}].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`); await mouse('mouseMoved', p.x, p.y) }
    const pick = async i => { await hoverIt(i); const p = await js(`(() => { const r = document.querySelectorAll('.fw-it')[${i}].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`); await mouse('mousePressed', p.x, p.y, 'left'); await mouse('mouseReleased', p.x, p.y, 'left') }
    note('Files shows: ' + (await items()).join(', '))
    for (const [name, src] of [['bright', BRIGHT], ['dark', DARK]]) {
      await bg(src); await nap(300)
      await pick(3); await nap(200); await hoverIt(5); await nap(500); await shot('files-' + name, whole)
      await js(`document.querySelectorAll('.fw-it')[6].focus(); 1`); await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 }); await nap(400)
      await shot('files-' + name + '-keys', whole)
    }
    const halo = await js(`getComputedStyle(document.querySelector('.fw-it .fw-n')).textShadow`), blurs = [...halo.matchAll(/(-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px/g)].map(m => +m[3])
    if (cur()) check('the words\' halo is a tight dark contour with a short shadow (nothing wider than 8 px to grey the glass round them)', blurs.length >= 3 && Math.min(...blurs) <= 1 && Math.max(...blurs) <= 8, halo)
    await hoverIt(5); await nap(400); const hov = await js(`getComputedStyle(document.querySelectorAll('.fw-it')[5]).boxShadow`)
    if (cur()) check('the row under the hand: a line of light inside and a dark hairline outside, so it shows over white as over dark', /inset/.test(hov) && /rgba\(0, 0, 0, 0\.3\d*\) 0px 0px 0px 1px(?!.*inset)/.test(hov.split('),').map(x => x.trim()).join('),')), hov)
    const mark = await js(`getComputedStyle(document.querySelector('.fw-it.sel'), '::before').content`)
    if (cur()) check('the picked row carries a small accent bar at its start', mark !== 'none' && mark !== 'normal', mark)
    let t = await timing(async () => { for (let i = 0; i < 6; i++) { await hoverIt(i % 6); await nap(60) } }, 700); keep('Files (clear glass): the hand over the list', t)
    t = await timing(async () => { await js(`document.querySelector('.fw-view .fw-inner')?.parentElement?.scrollBy?.({ top: 120, behavior: 'smooth' }); 1`) }, 700); keep('Files (clear glass): scrolling the list', t)
    const idle = await idleFrames(); note('frames asked for in a second with Files still: ' + idle); numbers.idleFiles = idle
  }

  // ==== 5. quick settings' parked copy handing over to the real panel (quick.js): Win+A shows the copy at once (the host takes its place into
  // the bar window's shape), and in that same moment the page swaps in the real panel. The real panel's first frame must be the copy's frame:
  // the same pose, light, shadow, blur and no focus ring popping in; then it rises on
  if (part('quick')) {
    PARTS = '#qs3d,#qs3dpk'; pretendGames = false
    WINS = [{ hwnd: 1000, title: 'Notepad', app: 'notepad', exe: 'C:\\Apps\\notepad.exe', active: true, icon: pic('#3a7bd5', 'N') }]
    await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html?s=0&n=1&bar=1` }); await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 58, g: 74, b: 104, a: 1 } }); await nap(1200); E.stdin.write('{"t":"hello"}\n')
    check('the bar\'s page loads', await until('window.__bar3d?.on', 30000))
    await nap(1500); await toPage({ t: 'covered', on: false }); await toPage({ t: 'shell', on: true, barwin: true, device: '\\\\.\\DISPLAY1' }); await nap(2500); await mouse('mouseMoved', 700, 200)
    const grab = async b => (await cdp('Page.captureScreenshot', { format: 'png', clip: { x: b[0], y: b[1], width: b[2] - b[0], height: b[3] - b[1], scale: 1 } })).result.data
    const differ = (a, b) => js(`(async () => { const ld = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s }); const [a, b] = await Promise.all([ld(${JSON.stringify(a)}), ld(${JSON.stringify(b)})]); const c = document.createElement('canvas'); c.width = a.width; c.height = a.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(a, 0, 0); const A = g.getImageData(0, 0, c.width, c.height).data; g.clearRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0); const B = g.getImageData(0, 0, c.width, c.height).data; let n = 0, big = 0, sum = 0, mx = 0; for (let i = 0; i < A.length; i += 4) { const d = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); n++; sum += d; mx = Math.max(mx, d); if (d > 24) big++ } return { share: +(big / n).toFixed(4), mean: +(sum / n / 3).toFixed(2), max: mx } })()`)
    const handover = async calmOn => {
      await calmPref(calmOn); await js(`window.__quick.park(false); window.__quick.park(true); 1`); const ok = await until(`window.__barwin.parked()?.state === 'on'`, 6000); if (!ok) return { ok: false }
      const rect = await js(`window.__barwin.parked().rect`), wide = [rect[0], rect[1], rect[2], Math.min(1080, rect[3] + 96)] /* with the bar's side below it, where its shadow falls once open */, st = t => js(`(() => { const n = document.querySelector('${t}'); if (!n) return null; const c = getComputedStyle(n); return { shadow: c.boxShadow.slice(0, 80), blur: c.backdropFilter, clip: c.clipPath, op: c.opacity } })()`)
      const twin = await grab(rect), twinW = await grab(wide), tw = await st('#qs3dpk')
      await cdp('Animation.setPlaybackRate', { playbackRate: 0 }); await ev('keys', { action: 'quick' }); await nap(120)
      const first = await grab(rect), firstW = await grab(wide), fr = await st('#qs3d'), focus = await js(`(() => { const a = document.activeElement; return a ? (a.className || a.tagName) + ':' + a.matches(':focus-visible') + ':' + getComputedStyle(a).outlineColor : '' })()`)
      await cdp('Animation.setPlaybackRate', { playbackRate: 1 }); await nap(900); const landed = await grab(wide)
      const d = await differ(twin, first), dw = await differ(twinW, firstW); await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await js(`document.activeElement?.blur?.(); 1`); await nap(700)
      return { ok: true, d, dw, tw, fr, focus, twin: twinW, first: firstW, landed, rect }
    }
    for (const calmOn of [false, true]) {
      const h = await handover(calmOn), tag = calmOn ? 'calm' : 'motion'
      if (!h.ok) { check(`quick settings parks (${tag})`, false); continue }
      note(`the hand-over (${tag}): panel ${JSON.stringify(h.d)}, with the bar below ${JSON.stringify(h.dw)}; copy ${JSON.stringify(h.tw)}; first frame ${JSON.stringify(h.fr)}; focus ${h.focus}`); numbers['handover-' + tag] = h.d
      if (SHOTS) { save(`quick-handover-${tag}-copy`, h.twin); save(`quick-handover-${tag}-first`, h.first); save(`quick-handover-${tag}-landed`, h.landed) }
      if (cur()) check(`Win+A (${tag}): the real panel's first frame is the parked copy's frame (no jump in shadow, blur or focus ring: under 0.1% of its pixels differ)`, h.d.share < .001, JSON.stringify(h.d))
    }
    await calmPref(false); await js(`window.__quick.park(false); window.__quick.park(true); 1`)
    if (await until(`window.__barwin.parked()?.state === 'on'`, 6000)) { const r = await js(`window.__barwin.parked().rect`); await strip('quick-handover', { x: r[0], y: r[1], width: r[2] - r[0], height: Math.min(1080, r[3] + 96) - r[1] }, () => ev('keys', { action: 'quick' }), { frames: 8, every: 350 }) }
  }

  const ours = logs.filter(l => !/Identifier 'hear' has already been declared/.test(l))
  check('no errors on the pages (beyond Game Mode\'s known one)', !ours.length, ours.join('\n'))
  if (SHOTS) fs.writeFileSync(path.join(SHOTS, TAG + 'numbers.json'), JSON.stringify(numbers, null, 1))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800) + '\n' + (globalThis.__logs ?? []).join('\n')) }
ed.kill(); E.kill(); web.close(); await nap(500); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {}
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
