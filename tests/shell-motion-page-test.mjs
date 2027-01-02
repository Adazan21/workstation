// Motion and speed of the whole-desktop edition's parts (the 3D bar, the launcher, quick settings, notifications), on the real screen: the real
// engine (temp data) and the real page (jarvis look, the bar's own window) in headless Edge with the real graphics card, muted, on a fresh
// profile; nothing opens on the person's screen. A pretend shell core answers everything and starts nothing.
// Checks: springs settle and then nothing runs (idle costs nothing); a press squashes a key and it pops back; a sweep leans the keys and
// they swing back upright; new keys drop in and the others make room; the "wants you" glow breathes a few times then holds; the launcher
// opens on a spring, its rows rise in one after another, results re-order with motion, the selection glides; quick settings rises out of
// its key, tiles press and pop back and flood with light when they come on, sliders' thumbs glide, stretch and swell, lists slide in and the
// panel's height follows, closing leaves an afterimage; the calendar's today pulses once and months slide; the volume pop-up lands and its
// level has mass; notifications fly from the clock key, push the others and are swiped away; with Less motion none of that runs; frames
// stay inside 16.7 ms. And the numbers: Win key to the launcher's results on screen, to typing, a search over 376 apps to its first result
// on screen, and Win+A to quick settings taking the keyboard, drawn, and landed.
//   node tests/shell-motion-page-test.mjs            (temp folders only)
//   node tests/shell-motion-page-test.mjs --shots    (also pictures and slow-motion frame strips in shots\motion-*)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(ROOT, 'shots') : null
const SCALE = +(process.argv.find(a => a.startsWith('--scale='))?.slice(8) ?? 1) /* Windows' display scaling: 1, 1.25, 1.5 */
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-motion-'))), data = path.join(tmp, 'data'), home = path.join(tmp, 'home')
for (const d of [data, path.join(home, 'Desktop'), path.join(home, 'AppData', 'Local'), path.join(home, '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
const PINS = ['Chrome', 'Code', 'Spotify', 'Steam', 'Discord'].map(id => 'shell:AppsFolder\\' + id)
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high', pins: PINS, barPins: [] }))

// ---- the pretend PC: 376 apps (as many as Start lists on the person's PC), a few open windows and tray icons
const A1 = ['Alpha', 'Beacon', 'Cobalt', 'Delta', 'Ember', 'Falcon', 'Granite', 'Harbor', 'Indigo', 'Juniper', 'Kestrel', 'Lumen', 'Meridian', 'Nimbus', 'Onyx', 'Prism', 'Quartz', 'Raven', 'Sierra', 'Tundra', 'Umber', 'Vortex', 'Willow', 'Xenon', 'Yarrow'], A2 = ['Mail', 'Notes', 'Maps', 'Player', 'Reader', 'Sync', 'Backup', 'Camera', 'Clock', 'Weather', 'Tasks', 'Wallet', 'Photos', 'Chat', 'Drive']
const NAMED = [['Chrome', 'Google Chrome'], ['Code', 'Visual Studio Code'], ['Spotify', 'Spotify'], ['Steam', 'Steam'], ['Discord', 'Discord'], ['notepad', 'Notepad'], ['mspaint', 'Paint'], ['Blender', 'Blender 4.2'], ['calc', 'Calculator'], ['obs', 'OBS Studio'], ['term', 'Terminal']]
const APPS = [...NAMED.map(([id, name]) => ({ id, name, kind: 'desktop', folder: '' })), ...A1.flatMap(a => A2.map(b => ({ id: `${a}.${b}`, name: `${a} ${b}`, kind: 'desktop', folder: a + ' Software' })))].slice(0, 376)
const COLORS = ['#1a73e8', '#0078d4', '#1db954', '#e87d0d', '#5865f2', '#d83b01', '#6b69d6', '#217346', '#478cbf', '#ff7139', '#a259ff', '#2b579a']
const pic = (c, l) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="14" fill="${c}"/><text x="32" y="43" font-family="Segoe UI,Arial" font-weight="700" font-size="28" text-anchor="middle" fill="#fff">${l}</text></svg>`)
const iconOf = id => { const a = APPS.find(x => x.id === id); if (!a) return null; const n = [...id].reduce((s, c) => s + c.charCodeAt(0), 0); return pic(COLORS[n % COLORS.length], a.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()) }
const WINS = [['Google Chrome', 'chrome', '#1a73e8', 'C'], ['Visual Studio Code', 'Code', '#0078d4', '{}'], ['Spotify Premium', 'Spotify', '#1db954', 'S'], ['Steam', 'steam', '#1b2838', 'St'], ['Blender', 'blender', '#e87d0d', 'B'], ['Notepad', 'notepad', '#3a7bd5', 'N']]
const win = (i, o = {}) => ({ hwnd: 1000 + i * 8, title: WINS[i][0], app: WINS[i][1], exe: `C:\\Apps\\${WINS[i][1]}.exe`, cls: 'Window', pid: 500 + i, minimized: false, active: i === 0, flashing: false, icon: pic(WINS[i][2], WINS[i][3]), ...o })
const QS = { test: false, sound: { output: { id: '{spk}', name: 'Speakers', volume: 42, muted: false }, input: { id: '{mic}', name: 'Microphone', volume: 70, muted: false }, outputs: [{ id: '{spk}', name: 'Speakers', default: true }], inputs: [{ id: '{mic}', name: 'Microphone', default: true }] },
  wifi: { present: true, on: true, switchOff: false, state: 'connected', ssid: 'Home Fibre 5G', profile: 'Home Fibre 5G', signal: 88, secured: true, why: null }, net: { kind: 'wifi', internet: true }, radios: { airplane: false, wifi: 'on', bluetooth: 'on', mobile: 'none', access: 'Allowed' },
  bluetooth: { present: true, on: true, devices: [], why: null, open: 'ms-settings:bluetooth' }, battery: { present: false, open: 'ms-settings:batterysaver' }, power: { plan: 'Balanced', planId: 'x', canChange: true, mode: 'balanced', modeId: 'y', effective: 'balanced', open: 'ms-settings:powersleep' },
  brightness: { screens: [{ id: '\\\\.\\DISPLAY1', name: 'LG ULTRAGEAR', kind: 'external', supported: true, value: 70 }], open: 'ms-settings:display' }, nightLight: { on: false, open: 'ms-settings:nightlight' } }
let nid = 100
const note = o => ({ id: ++nid, time: Date.now(), aumid: 'Chrome', app: 'Google Chrome', icon: pic('#1a73e8', 'C'), title: 'A notification', lines: ['Something happened that you may want to see.'], buttons: [], inputs: [], attribution: null, image: null, heroImage: null, avatar: null, round: false, launch: '', how: 'foreground', scenario: null, progress: null, progressValue: 0, silent: false, old: false, unread: true, source: 'listener', ...o })
const NOTES = [], SUM = { quiet: { on: false, until: 0 }, source: 'listener', access: 'Allowed', windowsOff: false, test: false, why: null }, summary = () => ({ ...SUM, unread: NOTES.filter(x => x.unread).length, count: NOTES.length })
function core(q) {
  switch (q.do) {
    case 'windows': return { ok: true, data: [win(0), win(1), win(2)] }
    case 'tray': return { ok: true, data: [{ key: 'w:77:1', tip: 'Steam', app: 'steam', png: pic('#1b2838', 'St') }, { key: 'w:78:1', tip: 'Discord', app: 'Discord', png: pic('#5865f2', 'D') }] }
    case 'apps.list': return { ok: true, data: { source: 'appsfolder', ready: true, ms: 650, count: APPS.length, apps: APPS } }
    case 'apps.icon': return { ok: true, data: { id: q.app, png: iconOf(q.app) } }
    case 'apps.launch': return { ok: true, data: { id: q.app, how: 'shortcut', pid: 4242 } }
    case 'quick.state': return { ok: true, data: QS }
    case 'wifi.list': return { ok: true, data: { on: true, scanned: false, networks: [{ ssid: 'Home Fibre 5G', signal: 88, secured: true, known: true, connected: true, profile: 'Home Fibre 5G' }, { ssid: 'Neighbours Wi-Fi', signal: 61, secured: true }, { ssid: 'Cafe Free', signal: 40, secured: false }, { ssid: 'Printer-7F', signal: 22, secured: true }] } }
    case 'notes.list': return { ok: true, data: { ...summary(), notes: NOTES } }
    case 'notes.seen': case 'notes.dismiss': return { ok: true, data: summary() }
    case 'pins.windows': return { ok: true, data: { pins: [] } }
    default: return { ok: true, data: {} }
  }
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: home }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), cdpEars = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of cdpEars) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })
const W = Math.round(1920 / SCALE), H = Math.round(1080 / SCALE)
try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = [], asked = []
  cdpEars.add(m => { if (m.sessionId !== S) return
    if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n'); else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); asked.push(q); if (q.t === 'shell.do') setTimeout(() => toPage({ t: 'shell.re', id: q.id, ...core(q) }), 5) } }
    if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: SCALE, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  const until = async (f, ms = 30000) => { for (let i = 0; i < ms / 150; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  const mouse = (type, x, y, button = 'none', clickCount = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: type === 'mouseReleased' ? 0 : button === 'left' ? 1 : 0 })
  const keyAt = sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height - 22 } })()`)
  const key = async (key, code, vk) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk }) }
  const ev = (e, d) => toPage({ t: 'shell.ev', ev: e, data: d })
  const save = (name, b64) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(b64, 'base64')) }
  const box = sel => js(`(() => { const n = document.querySelector(${JSON.stringify(sel)}); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height } })()`)
  const shot = async (name, clip) => { if (!SHOTS) return; const r = await cdp('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 1, ...clip } } : {}) }); save('motion-' + name, r.result.data) }
  /* frames in slow motion: the browser's animations and the page's own springs (their frame times come from the same clock) run at a tenth of their speed, so a strip
     of quick pictures shows each step of a movement that really takes a few hundred ms */
  const strip = async (name, clip, act, count = 10, every = 90) => { if (!SHOTS) { await act(); return } await cdp('Animation.enable'); await cdp('Animation.setPlaybackRate', { playbackRate: .1 }); const done = act(); for (let i = 0; i < count; i++) { await shot(`${name}-${String(i).padStart(2, '0')}`, clip); await nap(every) } await done; await cdp('Animation.setPlaybackRate', { playbackRate: 1 }); await nap(600) }
  /* frame timing: every frame's gap while something moves (rAF), and how long the page's own work took in each (long tasks) */
  const timing = async (act, ms = 900) => { await js(`window.__ft = { gaps: [], t: 0, on: true }; (function f(t) { const F = window.__ft; if (F.t) F.gaps.push(t - F.t); F.t = t; if (F.on) requestAnimationFrame(f) })(performance.now()); 0`); await act(); await nap(ms); return js(`(() => { const F = window.__ft; F.on = false; const g = F.gaps.slice(1).sort((a, b) => a - b); return { n: g.length, p50: +g[Math.floor(g.length * .5)]?.toFixed(1), p95: +g[Math.floor(g.length * .95)]?.toFixed(1), max: +(g.at(-1) ?? 0).toFixed(1), late: g.filter(x => x > 20).length } })()`) }
  const animating = () => js(`document.getAnimations().filter(a => a.playState === 'running' && !(a.transitionProperty === 'translate' && a.effect?.target?.id === 'bar' && document.body.classList.contains('oled')) /* OLED screens: the bar's slow drift against burn-in, a step every few minutes */).map(a => (a.effect?.target?.id || a.effect?.target?.className || '?') + ':' + (a.animationName || a.transitionProperty || a.id || 'waapi') + (Number.isFinite(a.effect?.getComputedTiming().endTime) ? '' : ' (for ever)'))`)
  const springs = () => js('window.__bar3d.springs()'), sp = (l, id) => l.find(x => x[0] === id)
  const vars = sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); const s = b.style; return { m: +s.getPropertyValue('--m'), q: +s.getPropertyValue('--q'), r: +s.getPropertyValue('--r') } })()`)

  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html?s=0&n=1&bar=1` }); await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 11, g: 13, b: 18, a: 1 } }); await nap(1200); E.stdin.write('{"t":"hello"}\n')
  check('the bar\'s page loads with the 3D bar on', await until('window.__bar3d?.on && window.__launcher', 30000), logs.join('\n') + errs.slice(-500))
  await nap(2500); await toPage({ t: 'shell', on: true, barwin: true }); await until('window.__bar3d.apps().apps.length === 3 && window.__launcher.apps() === 376', 20000); await nap(1200)
  const BAR = await js(`(() => { const r = document.querySelector('#shelf3d').getBoundingClientRect(), a = document.querySelector('#ask').getBoundingClientRect(); return { x: Math.max(0, r.left - 60), y: Math.max(0, r.top - 120), width: Math.min(innerWidth - Math.max(0, r.left - 60), r.width + 120), height: a.bottom - r.top + 150 } })()`)

  if (process.env.MOTION_PROBE) { /* a quick look while working on it: runs the given script's body here, with everything above in reach */ await new (Object.getPrototypeOf(async () => {}).constructor)('ctx', 'with (ctx) { ' + fs.readFileSync(process.env.MOTION_PROBE, 'utf8') + ' }')({ js, cdp, nap, mouse, keyAt, key, ev, shot, strip, timing, animating, springs, vars, box, toPage, win, BAR, W, H, console }); throw Error('probe done') }
  // ---- the 3D bar
  await mouse('mouseMoved', 960, 200); await nap(1200)
  check('idle: no spring runs and no animation plays', !(await js('window.__bar3d.running()')) && !(await animating()).length, JSON.stringify(await animating()))
  await shot('bar-rest', BAR)
  const app1 = '#shelf3d .k3.app[data-hwnd="1008"]', p1 = await keyAt(app1)
  // a press: the key sinks and squashes, neighbours dip; let go and it pops past its place, stretched, then settles
  await mouse('mouseMoved', p1.x, p1.y); await nap(700)
  await mouse('mousePressed', p1.x, p1.y, 'left', 1); await nap(140); const down = await vars(app1)
  check('pressed, the key sinks into the glass and squashes', down.m < 0 && down.q > .6, JSON.stringify(down))
  await mouse('mouseReleased', p1.x, p1.y, 'left', 1); let peak = { m: 0, q: 0 }; for (let i = 0; i < 12; i++) { const v = await vars(app1); peak = { m: Math.max(peak.m, v.m), q: Math.min(peak.q, v.q) }; await nap(16) }
  check('let go, it pops up past its lifted place and stretches for a moment', peak.m > 1.02 && peak.q < -.05, JSON.stringify(peak))
  await nap(900); const settled = await vars(app1); check('then settles exactly at its lift, unsquashed, and the springs stop', Math.abs(settled.m - 1) < .01 && Math.abs(settled.q) < .01 && !(await js('window.__bar3d.running()')), JSON.stringify(settled))
  const NEAR = { x: p1.x - 110, y: p1.y - 120, width: 220, height: 175, scale: 2 }
  await strip('bar-press', NEAR, async () => { await mouse('mousePressed', p1.x, p1.y, 'left', 1); await nap(700); await mouse('mouseReleased', p1.x, p1.y, 'left', 1) }, 12, 110)
  // a sweep across the keys: each leans the way the hand goes and swings back upright
  const g0 = await keyAt('#brain'), tk = await keyAt('#tray3dkey') /* from the bar's first key (the gear is off the bar) */
  await mouse('mouseMoved', g0.x - 200, g0.y); await nap(400)
  let lean = 0; const sweep = async () => { for (let i = 0; i <= 14; i++) { await mouse('mouseMoved', g0.x - 200 + (tk.x - g0.x + 200) * i / 14, g0.y); const r = await js(`Math.max(...[...document.querySelectorAll('#shelf3d button')].map(b => +b.style.getPropertyValue('--r') || 0))`); lean = Math.max(lean, r); await nap(16) } }
  const ft = await timing(sweep, 1400)
  check('sweeping across, the keys lean the way the hand goes', lean > 1.5, lean)
  check(`frames while the keys move stay smooth (${ft.n} frames, p50 ${ft.p50} ms, p95 ${ft.p95} ms, max ${ft.max} ms)`, ft.p95 <= 17.5 && ft.late <= 2, JSON.stringify(ft))
  await mouse('mouseMoved', 960, 200); await nap(1500); const rest1 = await springs()
  check('away from the bar every key stands upright again, at rest, and nothing runs', rest1.every(x => Math.abs(x[1]) < .01) && !(await js('window.__bar3d.running()')) && await js(`[...document.querySelectorAll('#shelf3d button')].every(b => Math.abs(+b.style.getPropertyValue('--r') || 0) < .05)`), JSON.stringify(rest1))
  const ROW = { x: g0.x - 90, y: g0.y - 110, width: tk.x - g0.x + 180, height: 160, scale: 1.5 }
  await strip('bar-sweep', ROW, async () => { for (let i = 0; i <= 10; i++) { await mouse('mouseMoved', g0.x - 200 + (tk.x - g0.x + 200) * i / 10, g0.y); await nap(4) } }, 12, 90)
  await mouse('mouseMoved', 960, 200); await nap(1500)
  // a new app: drops in, the others make room
  await strip('bar-newapp', ROW, () => ev('win.add', win(3)), 12, 70)
  await nap(800); await ev('win.add', win(4)); await nap(60); const an = await animating()
  check('a new app\'s key drops in and its neighbours slide over to make room, as browser animations (they end by themselves)', an.some(a => /app/.test(a)) && an.length >= 2, JSON.stringify(an))
  await nap(1200); check('and then nothing is left playing', !(await animating()).length, JSON.stringify(await animating()))
  // the "wants you" glow: a few breaths, then steady; no box drawn round it
  await ev('win.flash', { ...win(2), flashing: true }); await nap(300)
  const fl = await js(`(() => { const g = document.querySelector('#shelf3d .k3.app[data-hwnd="1016"] .glow3d'), a = g.getAnimations()[0]; return { shown: getComputedStyle(g).display !== 'none', iter: a?.effect.getComputedTiming().iterations, dur: a?.effect.getComputedTiming().activeDuration } })()`)
  check('a flashing app glows, breathing a few times (not for ever)', fl.shown && Number.isFinite(fl.iter) && fl.iter <= 9 && fl.dur < 12000, JSON.stringify(fl))
  check('and no box round it: the key\'s button itself draws nothing (the page\'s own .flash ring is not used on keys)', await js(`(() => { const b = document.querySelector('#shelf3d .k3.app[data-hwnd="1016"]'), c = getComputedStyle(b); return c.animationName === 'none' && c.boxShadow === 'none' })()`))
  await shot('bar-flash', BAR)
  await ev('win.active', { hwnd: 1016, desk: false, owner: 1016 }); await nap(300)
  // Less motion: nothing lifts, leans or animates
  await js(`document.body.classList.add('still')`)
  const pS = await keyAt(app1); await mouse('mouseMoved', pS.x, pS.y); await nap(200); await mouse('mousePressed', pS.x, pS.y, 'left', 1); await nap(60)
  const calmNow = await vars(app1); const runCalm = await js('window.__bar3d.running()'); await mouse('mouseReleased', pS.x, pS.y, 'left', 1)
  check('Less motion: a key under the hand and pressed stays still (only lights), no spring runs', calmNow.m === 0 && calmNow.q === 0 && !runCalm, JSON.stringify(calmNow))
  await mouse('mouseMoved', 960, 200); await nap(300); await js(`document.body.classList.remove('still')`); await nap(400)

  // ---- the launcher
  // Win key to results on screen: the key's message arrives, and the first frame after it with app rows painted
  const winToResults = async () => js(`new Promise(ok => { const t0 = performance.now(); (window.__wvL || []).forEach(f => f({ data: { t: 'shell.ev', ev: 'keys', data: { action: 'launcher' } } })); const t1 = performance.now(); const typing = document.activeElement?.id === 'lfind' ? t1 - t0 : -1; requestAnimationFrame(() => setTimeout(() => ok({ js: +(t1 - t0).toFixed(1), typing: +typing.toFixed(1), frame: +(performance.now() - t0).toFixed(1), rows: document.querySelectorAll('#lbody .lrow, #lbody .ltile').length }))) }) /* the frame after: drawn, and handed to the screen */`)
  const runs = []; for (let i = 0; i < 6; i++) { const r = await winToResults(); runs.push(r); await nap(500); await key('Escape', 'Escape', 27); await nap(400) }
  const med = k => runs.map(r => r[k]).sort((a, b) => a - b)[Math.floor(runs.length / 2)]
  console.log(`      Win key → launcher: ready to type ${med('typing')} ms, results on screen ${med('frame')} ms (median of ${runs.length}; ${runs[0].rows} rows)`)
  check('Win key: the launcher takes typing at once (under 50 ms)', med('typing') >= 0 && med('typing') < 50, JSON.stringify(runs))
  check('Win key: results are on screen in the very next frame (under 33 ms)', med('frame') < 33 && runs.every(r => r.rows > 20), JSON.stringify(runs))
  await strip('launcher-open', null, () => ev('keys', { action: 'launcher' }), 10, 60)
  await nap(500); const lp = await box('#launcher'); const LP = lp && { x: Math.max(0, lp.x - 30), y: Math.max(0, lp.y - 30), width: lp.width + 60, height: Math.min(H - Math.max(0, lp.y - 30), lp.height + 60) }
  await shot('launcher-open', LP)
  await nap(900); check('the launcher open and settled: nothing plays', !(await animating()).length && !(await js('window.__launcher.moving?.() ?? false')), JSON.stringify(await animating()))
  // search over 376 apps: each typed letter to its results on screen
  const searchT = async q => js(`new Promise(ok => { const f = document.getElementById('lfind'), t0 = performance.now(); f.value = ${JSON.stringify(q)}; f.dispatchEvent(new Event('input')); const t1 = performance.now(); requestAnimationFrame(() => setTimeout(() => ok({ js: +(t1 - t0).toFixed(2), frame: +(performance.now() - t0).toFixed(1), first: document.querySelector('#lbody .lrow.on > b')?.textContent ?? null }))) })`)
  const sr = []; for (const q of ['s', 'sp', 'spo', 'n', 'no', 'not', 'v', 'vi', 'vis', 'b', 'bl', 'ble']) sr.push(await searchT(q))
  const smed = k => sr.map(r => r[k]).sort((a, b) => a - b)[Math.floor(sr.length / 2)]
  console.log(`      Search, 376 apps: work ${smed('js')} ms, first result on screen ${smed('frame')} ms (median of ${sr.length} keystrokes; max ${Math.max(...sr.map(r => r.frame))} ms)`)
  check('search over 376 apps: first result on screen in the next frame (under 25 ms)', smed('frame') < 25 && sr.at(-1).first === 'Blender 4.2', JSON.stringify(sr))
  await searchT(''); await nap(500)
  await strip('launcher-search', LP, async () => { await searchT('s') }, 8, 70)
  await nap(500); await strip('launcher-refine', LP, async () => { await searchT('sp') }, 8, 70)
  await nap(500); check('results re-order with motion: rows that stay glide to their new places', await js(`(() => { const f = document.getElementById('lfind'); f.value = 'n'; f.dispatchEvent(new Event('input')); f.value = 'no'; f.dispatchEvent(new Event('input')); return document.getAnimations().filter(a => a.effect?.target?.classList?.contains('lrow')).length > 0 })()`))
  await nap(900)
  // the selection glides between rows
  await strip('launcher-select', LP, async () => { await key('ArrowDown', 'ArrowDown', 40); await key('ArrowDown', 'ArrowDown', 40); await key('ArrowDown', 'ArrowDown', 40) }, 8, 70)
  const gl = await js(`(() => { const g = document.querySelector('#lbody .lsel'), on = document.querySelector('#lbody .on'); if (!g || !on) return null; const a = g.getBoundingClientRect(), b = on.getBoundingClientRect(); return { dy: Math.round(a.top - b.top), dh: Math.round(a.height - b.height), shown: getComputedStyle(g).opacity } })()`)
  check('the selection is one lit glass that glides to the chosen row and rests exactly on it', gl && Math.abs(gl.dy) <= 1 && Math.abs(gl.dh) <= 1 && +gl.shown > .9, JSON.stringify(gl))
  await nap(600); check('and then nothing runs', !(await animating()).length && !(await js('window.__launcher.moving?.() ?? false')))
  await shot('launcher-selected', LP)
  // launching: the chosen app's picture flies down to the bar
  await strip('launcher-launch', null, () => key('Enter', 'Enter', 13), 10, 60)
  await nap(900); await ev('keys', { action: 'launcher' }); await nap(500); await searchT('spo'); await key('Enter', 'Enter', 13); await nap(120)
  const fly = await js(`(() => { const n = document.querySelector('.lfly'); if (!n) return null; const r = n.getBoundingClientRect(); return { w: Math.round(r.width), y: Math.round(r.top) } })()`)
  check('launching: the app\'s picture is thrown down toward the bar (shown on the bar\'s own window too)', fly && fly.w > 10, JSON.stringify(fly))
  await nap(1200); check('after a launch nothing is left behind or playing', !(await js(`!!document.querySelector('.lfly')`)) && !(await animating()).length, JSON.stringify(await animating()))
  // Less motion: the launcher appears without moving
  await js(`document.body.classList.add('still')`); await ev('keys', { action: 'launcher' }); await nap(30)
  check('Less motion: the launcher opens with nothing moving', !(await animating()).length, JSON.stringify(await animating()))
  await key('ArrowDown', 'ArrowDown', 40); await nap(30); check('and the selection moves at once', !(await js('window.__launcher.moving?.() ?? false')))
  await key('Escape', 'Escape', 27); await js(`document.body.classList.remove('still')`); await nap(400)

  // ---- the tray corner (refinement pass 2): quick settings, the calendar, the volume pop-up, notifications
  {
  const Q0 = await js('window.__quick.state()'), qchanged = (what, val, extra = {}) => ev('quick.changed', { what, [what]: val, ...extra })
  const settled = async (ms = 1400) => { for (let i = 0; i < ms / 100; i++) { if (!(await animating()).length && !(await js('window.__quick.moving()'))) return true; await nap(100) } return false }
  const scaleOf = sel => js(`(() => { const n = document.querySelector(${JSON.stringify(sel)}); const s = n && getComputedStyle(n).scale; return !s || s === 'none' ? 1 : +s.split(' ')[0] })()`)
  // Win+A: the panel takes the keyboard at once, is drawn the next frame, and has landed a moment later
  const openOnce = () => js(`new Promise(ok => { const t0 = performance.now(); (window.__wvL || []).forEach(f => f({ data: { t: 'shell.key', action: 'quick' } })); const keys = document.querySelector('#qs3d').contains(document.activeElement) ? performance.now() - t0 : -1; let seen = 0; const f = () => { const o = +getComputedStyle(document.querySelector('#qs3d')).opacity; if (!seen && o > .05) seen = performance.now() - t0; if (o >= .99 && !document.querySelector('#qs3d').getAnimations().length) return ok({ keys: +keys.toFixed(1), drawn: +seen.toFixed(1), landed: +(performance.now() - t0).toFixed(0) }); requestAnimationFrame(f) }; requestAnimationFrame(f) })`)
  const oruns = []; for (let i = 0; i < 5; i++) { oruns.push(await openOnce()); await nap(150); await js(`window.__quick.close(true)`); await nap(450) }
  const omed = k => oruns.map(r => r[k]).sort((a, b) => a - b)[2], openT = { keys: omed('keys'), drawn: omed('drawn'), landed: omed('landed') }
  await toPage({ t: 'shell.key', action: 'quick' }); await nap(700)
  console.log(`      Win+A → quick settings: takes the keyboard ${openT.keys} ms, drawn ${openT.drawn} ms, landed ${openT.landed} ms`)
  check('Win+A: quick settings takes the keyboard at once and is drawn within three frames (under 50 ms; median of 5)', openT.keys >= 0 && openT.keys < 30 && openT.drawn > 0 && openT.drawn < 50, JSON.stringify(oruns))
  await nap(200); await js(`window.__quick.close(true)`); await nap(400)
  const ftq = await timing(async () => { await toPage({ t: 'shell.key', action: 'quick' }); await nap(50); const a = await js(`(() => { const p = document.querySelector('#qs3d'); return { rise: p.getAnimations().some(a => a.id === 'arrive'), rows: [...p.querySelectorAll('.qtile,.qrow')].filter(n => n.getAnimations().length).length, origin: p.style.transformOrigin } })()`); check('quick settings rises out of its key on a spring, its rows one after another', a.rise && a.rows >= 4 && /100%/.test(a.origin), JSON.stringify(a)) }, 900)
  check(`frames while quick settings opens stay smooth (${ftq.n} frames, p95 ${ftq.p95} ms, max ${ftq.max} ms)`, ftq.p95 <= 17.5 && ftq.late <= 2, JSON.stringify(ftq))
  check('then it rests: nothing plays, no spring runs', await settled(), JSON.stringify(await animating()))
  await shot('quick-open', await box('#qs3d').then(b => b && { x: b.x - 40, y: b.y - 40, width: b.width + 80, height: b.height + 80 }))
  // a tile pressed sinks, and let go pops back past its place
  const tb = await js(`(() => { const r = document.querySelector('#qs3d [data-k=air]').getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 } })()`)
  await mouse('mouseMoved', tb.x, tb.y); await mouse('mousePressed', tb.x, tb.y, 'left', 1); await nap(140); const sunk = await scaleOf('#qs3d .qtile:has([data-k=air])')
  await mouse('mouseReleased', tb.x, tb.y, 'left', 1); let over = 0; for (let i = 0; i < 14; i++) { over = Math.max(over, await scaleOf('#qs3d .qtile:has([data-k=air])')); await nap(14) }
  check('a tile pressed sinks into the glass, and let go springs back a little past its place', sunk < .97 && over > 1.002, sunk + ' / ' + over)
  check('and settles exactly in place', await settled() && await scaleOf('#qs3d .qtile:has([data-k=air])') === 1)
  // the shell says airplane mode came on: the tile floods with light from where it was pressed, and the light settles
  await qchanged('radios', { ...Q0.radios, airplane: true }); await nap(40)
  const lit = await js(`(() => { const t = document.querySelector('#qs3d .qtile:has([data-k=air])'); return { on: t.classList.contains('on'), light: t.getAnimations({ subtree: true }).some(a => a.effect.pseudoElement === '::before'), px: t.style.getPropertyValue('--px') } })()`)
  check('a tile that comes on floods with light from under the finger', lit.on && lit.light && parseFloat(lit.px) < 60, JSON.stringify(lit))
  check('and the light settles: nothing plays', await settled())
  await qchanged('radios', { ...Q0.radios, airplane: false }); await settled()
  // the volume changes by itself (a volume key): the slider's thumb glides there and its number counts
  await qchanged('sound', { ...Q0.sound, output: { ...Q0.sound.output, volume: 90 } }); await nap(60)
  const mid = await js(`({ vs: parseFloat(document.querySelector('#qs3d .qslide').style.getPropertyValue('--vs')), n: +document.querySelector('#qs3d .qrow .qnum').textContent, v: +document.querySelector('#qs3d [data-k=vol]').value })`)
  check('a volume change from the shell: the slider\'s value is set at once, its thumb glides there and the number counts', mid.v === 90 && mid.vs > 42.5 && mid.vs < 89.5 && mid.n > 42 && mid.n < 90, JSON.stringify(mid))
  await settled(); const end = await js(`({ vs: parseFloat(document.querySelector('#qs3d .qslide').style.getPropertyValue('--vs')), n: document.querySelector('#qs3d .qrow .qnum').textContent, st: +document.querySelector('#qs3d .qslide').style.getPropertyValue('--st') })`)
  check('and lands exactly on it, unstretched, and its spring stops', end.vs === 90 && end.n === '90' && end.st === 0 && !(await js('window.__quick.moving()')), JSON.stringify(end))
  // dragged fast, the thumb trails the hand and stretches along the track; held, it swells
  const rr = await js(`(() => { const r = document.querySelector('#qs3d [data-k=vol]').getBoundingClientRect(); return { l: r.left, r: r.right, y: r.top + r.height / 2 } })()`)
  await mouse('mouseMoved', rr.l + 10, rr.y); await mouse('mousePressed', rr.l + 10, rr.y, 'left', 1); await nap(200); const held = await js(`+document.querySelector('#qs3d .qslide').style.getPropertyValue('--pr')`)
  let st = 0; for (let i = 1; i <= 10; i++) { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rr.l + 10 + (rr.r - rr.l - 20) * i / 10, y: rr.y, button: 'left', buttons: 1 }); st = Math.max(st, await js(`+document.querySelector('#qs3d .qslide').style.getPropertyValue('--st')`)); await nap(16) }
  await mouse('mouseReleased', rr.r - 10, rr.y, 'left', 1)
  check('held, the slider\'s thumb swells; dragged fast it stretches with its speed', held > .8 && st > .05, held + ' / ' + st)
  check('let go, it settles at the hand\'s value and stops', await settled() && await js(`+document.querySelector('#qs3d .qslide').style.getPropertyValue('--pr') === 0 && +document.querySelector('#qs3d .qslide').style.getPropertyValue('--st') === 0`))
  // a list: slides in from the side it was opened toward; the panel's height follows on a spring
  const h0 = await js(`document.querySelector('#qs3d').offsetHeight`); await js(`document.querySelector('#qs3d [data-k="wifi>"]').click()`); await nap(60)
  const sl = await js(`(() => { const p = document.querySelector('#qs3d'); return { slide: [...p.children].some(n => n.getAnimations().length), grow: p.getAnimations().some(a => a.id === 'grow'), view: window.__quick.view } })()`)
  check('the Wi-Fi list slides in and the panel\'s height follows on a spring', sl.view === 'wifi' && sl.slide && sl.grow, JSON.stringify(sl) + ' ' + h0)
  await settled(); await js(`document.querySelector('#qs3d [data-k="net:Neighbours Wi-Fi"]').click()`); await nap(40)
  check('a network tapped opens its box downward on a spring', await js(`(() => { const j = document.querySelector('#qs3d .qnet.open .qjoin'); return !!j && j.getAnimations().length > 0 })()`))
  check('and it all rests again', await settled())
  // closing: put away at once, its afterimage sinks back and is gone
  await key('Escape', 'Escape', 27); await key('Escape', 'Escape', 27); await nap(30)
  const gone = await js(`({ shown: window.__quick.shown, ghost: !!document.querySelector('#ap3d .qs3dx'), hidden: document.querySelector('#qs3d').hidden })`)
  check('closing: the panel is put away at once and what is seen is its afterimage sinking, inside a part the bar\'s window shows', gone.shown === null && gone.hidden && gone.ghost, JSON.stringify(gone))
  await nap(400); check('and the afterimage is gone a moment later', !(await js(`!!document.querySelector('.qs3dx')`)) && await settled())
  // the calendar: today lands and pulses once, a month turning slides with its direction, turning quickly carries on
  await toPage({ t: 'shell.key', action: 'notifications' }); await nap(80)
  check('the calendar opens: today\'s circle lands and sends out one ring of light (once, it ends)', await js(`(() => { const t = document.querySelector('#cal3d .cday.today'); const l = t ? t.getAnimations({ subtree: true }) : []; return l.some(a => a.effect.pseudoElement === '::before') && l.every(a => Number.isFinite(a.effect.getComputedTiming().endTime)) })()`))
  await settled(1800)
  const ftm = await timing(async () => { await js(`document.querySelector('#cal3d [data-k=next]').click()`); await nap(30); const m = await js(`(() => { const g = document.querySelector('#cal3d .cghost'), n = document.querySelector('#cal3d .cmonth:not(.cghost)'); return { ghost: !!g, ghostDays: g ? g.querySelectorAll('.cday').length : -1, days: document.querySelectorAll('#cal3d .cday').length, moving: !!n && n.getAnimations().length > 0 } })()`); check('a month turning: the old month slides out as a copy (no buttons in it) while the new one slides in', m.ghost && m.ghostDays === 0 && m.days === 42 && m.moving, JSON.stringify(m)); await nap(100); await js(`document.querySelector('#cal3d [data-k=next]').click()`); await nap(100); await js(`document.querySelector('#cal3d [data-k=prev]').click()`) }, 900)
  check(`frames while months turn stay smooth (${ftm.n} frames, p95 ${ftm.p95} ms, max ${ftm.max} ms)`, ftm.p95 <= 17.5 && ftm.late <= 2, JSON.stringify(ftm))
  check('then no copy is left and nothing plays', await settled() && !(await js(`!!document.querySelector('#cal3d .cghost')`)))
  await js(`document.querySelector('#cal3d [data-k=today]').click()`); await settled(1600); await toPage({ t: 'shell.key', action: 'notifications' }); await nap(400)
  // the volume pop-up: rises with weight; its level has mass and the number counts
  const vol = (v, k) => qchanged('sound', { ...Q0.sound, output: { ...Q0.sound.output, volume: v } }, { key: k })
  await vol(40, 'up'); await nap(60); check('a volume key: the pop-up rises with a bounce', await js(`document.querySelector('#vol3d').getAnimations().some(a => a.id === 'vin')`))
  await nap(400); await vol(80, 'up'); await nap(70)
  const lv = await js(`({ w: parseFloat(document.querySelector('#vol3d .vbar i').style.width), n: +document.querySelector('#vol3d .qnum').textContent })`)
  check('another press: the level slides there with mass and the number counts', lv.w > 40.5 && lv.w < 79.5 && lv.n > 40 && lv.n < 80, JSON.stringify(lv))
  await nap(900); check('and lands exactly', await js(`document.querySelector('#vol3d .qnum').textContent === '80' && parseFloat(document.querySelector('#vol3d .vbar i').style.width) === 80 && !window.__quick.moving()`))
  await nap(1500); check('then the pop-up sinks away by itself and nothing is left playing', await js(`document.querySelector('#vol3d').hidden`) && await settled())
  // notifications: out of the clock key with momentum, pushing the others; swiped, thrown away with the hand's speed
  const nn = (i, o = {}) => note({ id: 700 + i, app: 'App ' + i, aumid: 'App' + i, title: 'Note ' + i, ...o })
  await ev('note.added', { note: nn(1), pop: true, unread: 1 }); await settled(1600)
  const ftn = await timing(async () => { await ev('note.added', { note: nn(2), pop: true, unread: 2 }); await nap(60); const a = await js(`(() => { const c = [...document.querySelectorAll('#note3d .nt')]; return { arrive: c[0]?.getAnimations().some(a => a.id === 'arrive'), pushed: c[1]?.getAnimations().length > 0, front: c[0]?.classList.contains('flying') } })()`); check('a notification flies in from the clock key, in front, and pushes the one already there', a.arrive && a.pushed && a.front, JSON.stringify(a)) }, 900)
  check(`frames while it lands stay smooth (${ftn.n} frames, p95 ${ftn.p95} ms, max ${ftn.max} ms)`, ftn.p95 <= 17.5 && ftn.late <= 2, JSON.stringify(ftn))
  check('and they rest', await settled(1600))
  const cb = await js(`(() => { const r = document.querySelector('#note3d .nt[data-id="702"] .ntwords').getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 } })()`)
  await mouse('mouseMoved', cb.x, cb.y); await mouse('mousePressed', cb.x, cb.y, 'left', 1); for (let i = 1; i <= 3; i++) { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cb.x + i * 12, y: cb.y, button: 'left', buttons: 1 }); await nap(30) } await nap(200); await mouse('mouseReleased', cb.x + 36, cb.y, 'left', 1); await nap(60)
  check('a short slow swipe springs the card back; it stays', await js(`window.__notes.pops().includes(702)`) && await js(`document.querySelector('#note3d .nt[data-id="702"]').getAnimations().some(a => a.id === 'swipe')`))
  await settled(); await mouse('mousePressed', cb.x, cb.y, 'left', 1); for (let i = 1; i <= 6; i++) { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cb.x + i * 22, y: cb.y, button: 'left', buttons: 1 }); await nap(8) } await mouse('mouseReleased', cb.x + 132, cb.y, 'left', 1); await nap(40)
  check('a quick swipe throws it off with the hand\'s speed (it goes into the list, not away for good)', !(await js(`window.__notes.pops().includes(702)`)) && !(await asked.some(q => q.do === 'notes.dismiss' && q.note === 702)))
  await nap(500); check('and the other closes up; then nothing plays', await settled() && !(await js(`!!document.querySelector('#note3d .nt[data-id="702"]')`)))
  await js(`window.__notes.leave(701)`); await settled()
  // the list: a dismissed one flies off as a copy over the calendar, clipped to its glass
  await toPage({ t: 'shell.key', action: 'notifications' }); await settled(1800)
  const lx = await js(`(() => { const b = document.querySelector('#cal3d .nitem .ntx'); if (!b) return null; b.click(); const f = document.querySelector('#note3d>#nfx3d'); return { fx: !!f && f.children.length, moving: !!f && f.firstElementChild.getAnimations().length > 0 } })()`)
  check('dismissed from the list: it flies off to the side, drawn inside a part the bar\'s window shows', lx && lx.fx === 1 && lx.moving, JSON.stringify(lx))
  await nap(700); check('and its copy is gone after', !(await js(`!!document.querySelector('#nfx3d')`)) && await settled())
  await toPage({ t: 'shell.key', action: 'notifications' }); await nap(400)
  // Less motion (as Settings sets it: calm, so the bar does not wake its motion even with a window over the scene): the same things just happen
  const flipCalm = () => js(`(() => { const done = () => document.querySelector('#settings .btn')?.click(); if (document.querySelector('#settings').hidden) window.__ws.showSettings(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'Look')?.click(); const l = [...document.querySelectorAll('#settings label.set')].find(x => x.querySelector('b')?.textContent === 'Less motion'); if (!l) return null; l.querySelector('input').click(); const on = l.querySelector('input').checked; done(); return on })()`)
  check('Less motion switched on in Settings', await flipCalm() === true && await js(`document.body.classList.contains('lessmotion') && document.body.classList.contains('still')`)); await mouse('mouseMoved', 960, 200); await nap(300)
  await toPage({ t: 'covered', on: false }); await nap(100) /* a window over the desktop went away: that used to take 'still' off, and Less motion with it */
  check('the desktop uncovered: Less motion still holds (its own class, and calm() for everyone)', await js(`document.body.classList.contains('still') && document.body.classList.contains('lessmotion')`) && await js(`import('/shared/motion.js').then(m => m.calm())`))
  await toPage({ t: 'shell.key', action: 'quick' }); await nap(30); check('Less motion: quick settings opens with nothing moving', !(await animating()).length && (await js('window.__quick.shown')) === 'quick', JSON.stringify(await animating()))
  await qchanged('sound', { ...Q0.sound, output: { ...Q0.sound.output, volume: 15 } }); await nap(30)
  check('and a volume change puts the thumb straight there, no spring', await js(`parseFloat(document.querySelector('#qs3d .qslide').style.getPropertyValue('--vs')) === 15 && !window.__quick.moving()`))
  await key('Escape', 'Escape', 27); await nap(30); check('closing leaves no afterimage', !(await js(`!!document.querySelector('.qs3dx')`)))
  await toPage({ t: 'shell.key', action: 'notifications' }); await nap(30); await js(`document.querySelector('#cal3d [data-k=next]').click()`); await nap(30)
  check('a month turns at once, no copy slides', !(await js(`!!document.querySelector('#cal3d .cghost')`)) && !(await animating()).length, JSON.stringify(await animating()))
  await toPage({ t: 'shell.key', action: 'notifications' }); await vol(50, 'up'); await nap(30); check('the volume pop-up just shows', !(await animating()).length && !(await js('window.__quick.moving()')))
  await ev('note.added', { note: nn(3), pop: true, unread: 3 }); await nap(30); check('a notification just shows', !(await animating()).length, JSON.stringify(await animating()))
  await js(`window.__notes.leave(703)`); await nap(50); check('Less motion switched off again', await flipCalm() === false && await js(`!document.body.classList.contains('lessmotion')`)); await mouse('mouseMoved', 960, 200); await nap(2400)
  check('the tray corner idle: nothing plays and no spring runs', !(await animating()).length && !(await js('window.__quick.moving()')), JSON.stringify(await animating()))
  }

  check('no errors on the page', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch {} E.stdin.end(); web.close(); await nap(800); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
