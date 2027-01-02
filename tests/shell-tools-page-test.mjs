// Workstation's own Calculator, Clock and screen-snip note (looks/shared/tools.js, calc.js, clock.js) on the real screen: the real engine
// (temp data) and the real page (the jarvis and day looks) in headless Edge with the real graphics card, muted, on a fresh profile; nothing
// opens on the person's screen and nothing on this PC is changed. A stand-in shell core answers every request: it keeps a pretend clock
// (alarms, timers, stopwatch, world clocks, ringing) the way src/shell/Clock.cs does and sends its events, lists the launcher's apps, and
// hands over pretend snips; it only writes down what it was asked.
// Checks: nothing in the Alongside edition; opening Calculator and Clock from the launcher like apps; the Clock's alarms (adding one with
// its buttons, long names, switching off), an alarm ringing with Snooze and Stop, timers running, the stopwatch and its keys, world clocks;
// the clock key's next alarm and glow; the snip's note with Open, Show in Files and Mark up (drawing on it and saving a copy); the
// calculator's keys, history and long numbers; Less motion; and pictures of each for looking at.
//   node tests/shell-tools-page-test.mjs           (temp folders only)
//   node tests/shell-tools-page-test.mjs --shots   (also saves pictures of each case in shots\, named tools-page-*)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-tools-page-'))), data = path.join(tmp, 'data')
for (const d of [data, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local'), path.join(tmp, 'home', '.claude', 'projects'), path.join(tmp, 'home', 'Pictures', 'Screenshots')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))
const SNIPS = path.join(tmp, 'home', 'Pictures', 'Screenshots')

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
// a page with one app filling a window of its own (tools.js mountTool), as the page loaded with &app=calc or &app=clock will be
const SOLO = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/shared/app.css"></head><body style="margin:0;background:#0b0f17;font-family:'Segoe UI Variable Text','Segoe UI',sans-serif"><div id="root"></div><script type="module">
import { host, on } from '/shared/link.js'; import { mountTool } from '/shared/tools.js'
let n = 0; const w = new Map(); on('shell.re', m => { const f = w.get(m.id); if (f) { w.delete(m.id); f(m) } })
const ask = (what, o = {}) => new Promise(ok => { const id = 'tools:' + ++n; w.set(id, ok); host({ t: 'shell.do', id, do: what, ...o }) })
const ears = new Set(); on('shell.ev', m => { for (const f of ears) f(m.ev, m.data) })
window.__mod = await mountTool(new URLSearchParams(location.search).get('app'), document.getElementById('root'), { S: { prefs: {} }, engine: () => {}, ask, hear: f => ears.add(f), toast: () => {} })
</script></body></html>`
const web = http.createServer((q, s) => { if (q.url.startsWith('/__solo.html')) { s.writeHead(200, { 'Content-Type': 'text/html' }); return s.end(SOLO) } const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: path.join(tmp, 'home') }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), cdpEars = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of cdpEars) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })

// ---- the pretend clock, kept the way the shell core keeps it (src/shell/Clock.cs)
const MIN = 60e3, H = 36e5
let skewMs = 0; const now = () => Date.now() + skewMs
const C = { alarms: [], timers: [], watch: { running: false, since: 0, banked: 0, laps: [] }, zones: [], ringing: [] }
const nextOf = a => { const [h, m] = a.time.split(':').map(Number), d = new Date(now()); for (let i = 0; i <= 8; i++) { const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, h, m).getTime(); if (a.days.length && !a.days.includes(new Date(t).getDay())) continue; if (t > now()) return t } return 0 }
const pub = () => ({ now: now(), test: false, alarms: C.alarms.map(a => ({ ...a, next: a.on ? nextOf(a) : 0 })), timers: C.timers.map(t => ({ ...t, left: t.running ? Math.max(0, t.endsAt - now()) : t.left })), watch: { ...C.watch, elapsed: C.watch.banked + (C.watch.running ? now() - C.watch.since : 0) }, zones: C.zones, ringing: C.ringing, sounds: Array.from({ length: 10 }, (_, i) => ({ id: 'Alarm' + String(i + 1).padStart(2, '0'), name: 'Alarm ' + (i + 1) })) })
let ids = 0
function clockDo(q) {
  switch (q.do) {
    case 'clock.state': return pub()
    case 'clock.alarm.save': { const a = q.alarm; let x = C.alarms.find(y => y.id === a.id); if (!/^\d{1,2}:\d\d$/.test(a.time)) throw Error('That isn\'t a time of day: ' + a.time); if (!x) { x = { id: 'a' + ++ids }; C.alarms.push(x) } Object.assign(x, { time: a.time.padStart(5, '0'), label: (a.label ?? '').slice(0, 80), days: [...new Set(a.days ?? [])].sort(), on: a.on !== false, sound: a.sound ?? 'Alarm01', snooze: a.snooze ?? 10 }); return { ...pub(), alarm: { ...x, next: nextOf(x) } } }
    case 'clock.alarm.on': { const x = C.alarms.find(y => y.id === q.alarm); x.on = q.on; return pub() }
    case 'clock.alarm.delete': C.alarms = C.alarms.filter(y => y.id !== q.alarm); return pub()
    case 'clock.timer.save': { const x = { id: 't' + ++ids, label: q.timer.label ?? '', ms: q.timer.ms, left: q.timer.ms, endsAt: 0, running: false, sound: 'Alarm02' }; C.timers.push(x); return { ...pub(), timer: x } }
    case 'clock.timer.start': { const t = C.timers.find(y => y.id === q.timer); t.running = true; t.endsAt = now() + t.left; return pub() }
    case 'clock.timer.pause': { const t = C.timers.find(y => y.id === q.timer); t.left = Math.max(0, t.endsAt - now()); t.running = false; t.endsAt = 0; return pub() }
    case 'clock.timer.reset': { const t = C.timers.find(y => y.id === q.timer); t.running = false; t.endsAt = 0; t.left = t.ms; return pub() }
    case 'clock.timer.delete': C.timers = C.timers.filter(y => y.id !== q.timer); return pub()
    case 'clock.watch': { const w = C.watch, t = now(); if (q.action === 'start') { w.running = true; w.since = t } else if (q.action === 'pause') { w.banked += t - w.since; w.running = false } else if (q.action === 'lap') w.laps.push(w.banked + t - w.since); else if (q.action === 'reset') Object.assign(w, { running: false, since: 0, banked: 0, laps: [] }); return pub() }
    case 'clock.zones': C.zones = q.zones.map(z => ({ id: z.id ?? 'z' + ++ids, tz: z.tz, name: z.name })); return pub()
    case 'clock.snooze': { const r = C.ringing.find(x => x.id === q.ring); r.until = now() + (r.snooze ?? 10) * MIN; return pub() }
    case 'clock.stop': C.ringing = C.ringing.filter(x => x.id !== q.ring); return pub()
    case 'clock.preview': return { played: true }
  }
}
const APPS = [{ id: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', name: 'Calculator', kind: 'store', folder: '', special: 'calc' }, { id: 'Microsoft.WindowsAlarms_8wekyb3d8bbwe!App', name: 'Clock', kind: 'store', folder: '', special: 'clock' }, { id: 'Workstation.Snip', name: 'Screen snip', kind: 'workstation', folder: '', special: 'snip' },
  { id: 'Chrome', name: 'Google Chrome', kind: 'desktop', folder: '' }, { id: 'calcpro', name: 'Calculus Tutor Pro', kind: 'desktop', folder: 'Edu' }, { id: 'Microsoft.ScreenSketch_8wekyb3d8bbwe!App', name: 'Snipping Tool', kind: 'store', folder: '' }]
let BIG = null /* a pretend snip, made by the page itself */

if (true) try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  var logs = [], asked = [], toEngine = []; globalThis.__logs = logs
  const reply = q => {
    try {
      let d
      if (/^clock\./.test(q.do)) { d = clockDo(q); if (q.do !== 'clock.state' && q.do !== 'clock.preview') setTimeout(() => toPage({ t: 'shell.ev', ev: 'clock.changed', data: pub() }), 30) }
      else switch (q.do) {
        case 'windows': d = [{ hwnd: 1000, title: 'Google Chrome', app: 'chrome', exe: 'C:\\Apps\\chrome.exe', active: true }]; break
        case 'tray': d = []; break
        case 'quick.state': d = { test: false, sound: { output: null, input: null, outputs: [], inputs: [] }, wifi: { present: false }, net: { kind: 'wired', internet: true }, radios: {}, bluetooth: { present: false }, battery: { present: false }, power: {}, brightness: { screens: [] }, nightLight: { on: false } }; break
        case 'apps.list': d = { apps: APPS, ready: true, source: 'appsfolder' }; break
        case 'apps.icon': d = { id: q.app, png: null }; break
        case 'apps.launch': d = { id: q.app, ...(APPS.find(a => a.id === q.app)?.special ? { handled: APPS.find(a => a.id === q.app).special, pid: 0 } : { how: 'activate', pid: 4242 }) }; break
        case 'snip.start': d = { started: true }; break
        case 'snip.picture': d = { png: BIG, w: 1600, h: 900, path: q.path }; break
        case 'snip.save': d = { path: q.near.replace(/\.png$/, ' (marked up).png'), clipboard: true }; break
        default: d = true
      }
      return { t: 'shell.re', id: q.id, ok: true, data: d }
    } catch (e) { return { t: 'shell.re', id: q.id, ok: false, error: e.message } }
  }
  cdpEars.add(m => { if (m.sessionId !== S) return; if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') { E.stdin.write(s.slice(1) + '\n'); toEngine.push(JSON.parse(s.slice(1))) } else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); asked.push(q); if (q.t === 'shell.do') setTimeout(() => toPage(reply(q)), 15) } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  const until = async (f, ms = 30000) => { for (let i = 0; i < ms / 150; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  const mouse = async (type, x, y, button = 'none', clickCount = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'left' ? 1 : 0 })
  const at = sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; b.scrollIntoView?.({ block: 'nearest' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
  const press = async p => { if (!p) return false; await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, 'left', 1); await mouse('mouseReleased', p.x, p.y, 'left', 1); await nap(150); return true }
  const click = async sel => press(await at(sel))
  const tapK = async (k, root = '#clock3d') => { const ok = await js(`(() => { const b = [...document.querySelectorAll('${root} [data-k]')].find(x => x.dataset.k === ${JSON.stringify(k)}); if (!b) return false; b.scrollIntoView({ block: 'center' }); b.setAttribute('data-tap', ''); return true })()`) /* scrolled into view first, as a person would: the editor's buttons stay pinned at its bottom */; if (!ok) return false; const r = await click(`${root} [data-tap]`); await js(`document.querySelector('${root} [data-tap]')?.removeAttribute('data-tap')`); await nap(120); return r }
  const key = async (k, code = k, vk = 0, mods = 0) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods, text: k.length === 1 ? k : undefined }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods }); await nap(80) }
  const type = async t => { for (const c of t) await cdp('Input.dispatchKeyEvent', { type: 'char', text: c }); await nap(100) }
  const text = sel => js(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? ''`)
  const cut = sel => js(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter(n => n.offsetParent).some(n => n.scrollWidth > n.clientWidth + 1)`)
  const overlapIn = sel => js(`(() => { const l = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(n => n.offsetParent).map(n => n.getBoundingClientRect()); for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const a = l[i], b = l[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) return i + '/' + j } return null })()`)
  const onScreen = sel => js(`(() => { const n = document.querySelector(${JSON.stringify(sel)}); if (!n || n.hidden) return false; const r = n.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width > 100 })()`)
  const within = (sel, box) => js(`(() => { const B = document.querySelector(${JSON.stringify(box)}).getBoundingClientRect(); return [...document.querySelectorAll(${JSON.stringify(sel)})].filter(n => n.offsetParent).every(n => { const r = n.getBoundingClientRect(); return r.left >= B.left - 1 && r.right <= B.right + 1 && r.top >= B.top - 1 }) })()`)
  const asks = what => asked.filter(q => q.t === 'shell.do' && q.do === what), last = what => asks(what).at(-1)
  const ev = (e, data) => toPage({ t: 'shell.ev', ev: e, data })
  const shot = async (name, sel) => { if (!SHOTS) return; await mouse('mouseMoved', 5, 5); await nap(400); fs.mkdirSync(SHOTS, { recursive: true }); const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, 'tools-page-' + name + '.png'), Buffer.from(r.result.data, 'base64'))
    if (sel) { const b = await js(`(() => { const n = document.querySelector(${JSON.stringify(sel)}); if (!n || n.hidden) return null; const r = n.getBoundingClientRect(); return { x: Math.max(0, r.left - 30), y: Math.max(0, r.top - 30), width: Math.min(innerWidth, r.right + 30) - Math.max(0, r.left - 30), height: Math.min(innerHeight, r.bottom + 30) - Math.max(0, r.top - 30) } })()`); if (b) { const z = await cdp('Page.captureScreenshot', { format: 'png', clip: { ...b, scale: 1.25 } }); fs.writeFileSync(path.join(SHOTS, 'tools-page-' + name + '-close.png'), Buffer.from(z.result.data, 'base64')) } } }
  const open = async tool => { await js(`(async () => { const { emit } = await import('/shared/link.js'); emit({ t: 'tool.open', tool: ${JSON.stringify(tool)} }) })()`); await nap(500) }
  const shown = () => js(`window.__tools?.wins() ?? []`)

  async function load(look) {
    await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/${look}/index.html` }); await nap(1200); E.stdin.write('{"t":"hello"}\n')
    return until('window.__bar3d?.on && window.__launcher', 30000)
  }
  check('the desktop page loads with the 3D bar on', await load('jarvis'), logs.join('\n') + errs.slice(-500)); await nap(2500)

  // ---- the Alongside edition: nothing at all
  await open('clock'); await open('calc')
  check('without the whole-desktop edition no app window opens and there is no sheet of its own', (await shown()).length === 0 && !(await js(`[...document.querySelectorAll('link')].some(l => /tools\\.css/.test(l.href))`)))
  await ev('snip.done', { path: 'C:\\x.png', name: 'x.png', w: 10, h: 10, kind: 'area', clipboard: true }); await nap(200)
  check('and a snip there shows nothing (Windows\' own tools work alongside Explorer)', !(await js(`!!document.querySelector('.snipcard')`)))
  check('the page asks the shell for nothing', !asked.some(q => q.t === 'shell.do'))

  // ---- the whole-desktop edition
  await toPage({ t: 'shell', on: true }); await nap(1200)
  check('linked, the page asks the core for the clock once (for the clock key)', asks('clock.state').length === 1, JSON.stringify(asked.filter(q => q.t === 'shell.do').map(q => q.do)))
  check('the sheet is added', await js(`[...document.querySelectorAll('link')].some(l => /tools\\.css/.test(l.href))`), logs.join('\n') + ' | ' + await js(`[...document.querySelectorAll('link')].map(l => l.href).join(' ')`) + ' | ' + await js('location.href'))

  // ---- the launcher: searching "calculator" opens ours
  await js(`window.__launcher.show('launcher')`); await nap(600); await type('calculator'); await nap(300)
  const items = await js(`window.__launcher.items()`)
  check('the launcher finds Calculator first for "calculator"', items[0]?.name === 'Calculator', JSON.stringify(items))
  await key('Enter', 'Enter', 13); await nap(900)
  check('Enter asks the core to start it, which answers "handled: calc"', last('apps.launch')?.app === 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App')
  const calcOk = (await shown()).includes('calc') && await js(`!!window.__calc`)
  check('and our Calculator opens in its glass window', calcOk, JSON.stringify(await shown()) + logs.join('\n'))
  if (calcOk) {
    check('it stands on the screen, above the bar', await onScreen('#calc3d') && await js(`document.querySelector('#calc3d').getBoundingClientRect().bottom <= (document.querySelector('#shelf3d')?.getBoundingClientRect().top ?? innerHeight)`))
    check('the keyboard is in it', await js(`document.querySelector('#calc3d').contains(document.activeElement)`))
    await shot('calc-standard', '#calc3d')
    // the keyboard, exact decimals, history, long numbers
    for (const c of '0.1+0.2') await key(c, '', c.charCodeAt(0)); await key('Enter', 'Enter', 13); await nap(150)
    const d1 = await js(`window.__calc.display()`)
    check('typing 0.1+0.2 and Enter shows exactly 0.3', /^0[.,]3$/.test(String(d1).trim()), d1)
    for (const c of '12345678901234567890*98765432109876543210') await key(c, '', c.charCodeAt(0)); await key('Enter', 'Enter', 13); await nap(200)
    const d2 = await js(`window.__calc.display()`); check('a very long answer is shown in full digits or as 1.2…e+39, never cut off', !!d2 && !(await cut('#calc3d .tbody *')), d2)
    await shot('calc-long', '#calc3d')
    for (const c of '1/0') await key(c, '', c.charCodeAt(0)); await key('Enter', 'Enter', 13); await nap(150)
    check('dividing by zero says so plainly', /divide by zero/i.test(await text('#calc3d')), await text('#calc3d'))
    await shot('calc-error', '#calc3d'); await key('Escape', 'Escape', 27); await nap(100)
    check('the history keeps what was worked out', (await js(`window.__calc.history()`)).length >= 2, JSON.stringify(await js(`window.__calc.history()`)))
    // weight (refinement pass 3): a digit rolls into place, a key squashes under the finger and pops back, an answer lands, a mistake
    // shakes, the history's sums arrive one after another, and nothing is left moving; the time from a key to the number on screen
    { const r = await js(`(() => { window.__calc.press('C'); window.__calc.press('7'); const s = document.querySelector('#calc3d .croll'); return { t: s?.textContent, a: s?.getAnimations().map(a => a.id) } })()`)
      check('weight: a digit typed rolls up into its place', r.t === '7' && r.a?.includes('w:roll'), JSON.stringify(r))
      const p = await at('#calc3d .ck[data-k="8"]'); await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, 'left', 1); await nap(140)
      const down = await js(`(() => { const b = document.querySelector('#calc3d .ck[data-k="8"]'), m = new DOMMatrix(getComputedStyle(b).transform), l = getComputedStyle(b, '::after').opacity; return { sx: m.a, sy: m.d, ty: m.f, light: +l, lx: b.style.getPropertyValue('--lx') } })()`)
      check('weight: a pressed key sinks and squashes (flatter than it is narrow), lit where the finger is', down.sx < .97 && down.sy < down.sx && down.ty > 0 && down.light > .8 && /px$/.test(down.lx), JSON.stringify(down))
      await mouse('mouseReleased', p.x, p.y, 'left', 1); let peak = 0; for (let i = 0; i < 12; i++) { await nap(25); peak = Math.max(peak, await js(`new DOMMatrix(getComputedStyle(document.querySelector('#calc3d .ck[data-k="8"]')).transform).a`)) }
      check('weight: let go, it pops back up past its size a little before settling', peak > 1.003, peak)
      const land = await js(`(() => { window.__calc.press('+'); window.__calc.press('2'); window.__calc.press('='); return document.querySelector('#calc3d .cbigt').getAnimations().map(a => a.id) })()`)
      check('weight: an answer lands with a small settle', land.includes('w:land') && /^80$/.test(await js(`window.__calc.display()`)), JSON.stringify(land))
      const sh = await js(`(() => { for (const k of ['1', '/', '0', '=']) window.__calc.press(k); const a = document.querySelector('#calc3d .cbig').getAnimations().find(a => a.id === 'w:shake'); if (!a) return null; const xs = a.effect.getKeyframes().map(f => Math.abs(new DOMMatrix(f.transform).e)); return { first: Math.max(...xs.slice(0, 8)), last: Math.max(...xs.slice(-8)), end: xs.at(-1) } })()`)
      check('weight: a mistake shakes, and the shake dies away', sh && sh.first > 5 && sh.last < 1.5 && sh.end === 0, JSON.stringify(sh))
      const ms = await js(`(async () => { window.__calc.press('C'); const b = document.querySelector('#calc3d .ck[data-k="5"]'), s = [], f = []; for (let i = 0; i < 30; i++) { const t0 = performance.now(); b.click(); s.push(performance.now() - t0); await new Promise(r => requestAnimationFrame(() => { f.push(performance.now() - t0); r() })); if (i % 10 === 9) window.__calc.press('C') } s.sort((a, b) => a - b); f.sort((a, b) => a - b); return { work: +s[15].toFixed(2), worst: +s[29].toFixed(2), frame: +f[15].toFixed(1) } })()`)
      console.log('note  Calculator: key to number drawn ' + ms.work + ' ms (worst ' + ms.worst + ' ms), on screen with the next frame, ' + ms.frame + ' ms after the press (median of 30)')
      check('weight: a key\'s number is worked out and drawn in well under a frame (median under 4 ms)', ms.work < 4, JSON.stringify(ms))
      await nap(1300); const left = await js(`document.querySelector('#calc3d').getAnimations({ subtree: true }).filter(a => a.playState === 'running').map(a => a.id || a.transitionProperty || a.animationName)`)
      check('weight: once it has settled nothing in the Calculator moves', !left.length, JSON.stringify(left))
      await js(`window.__calc.press('C')`) }
    await js(`window.__calc.mode('scientific')`); await nap(400); check('scientific mode fits on the screen, nothing overlapping or cut', await onScreen('#calc3d') && !(await cut('#calc3d button')), await js(`document.querySelector('#calc3d').getBoundingClientRect().width`)); await shot('calc-scientific', '#calc3d')
    await js(`window.__calc.mode('programmer')`); await nap(400); check('programmer mode fits too', await onScreen('#calc3d') && !(await cut('#calc3d button'))); await shot('calc-programmer', '#calc3d')
    await js(`window.__calc.mode('standard')`); await nap(300)
    const hb = await js(`(() => { const b = [...document.querySelectorAll('#calc3d .tslot button, #calc3d button')].find(x => /history/i.test(x.getAttribute('aria-label') ?? x.textContent)); if (!b) return false; b.click(); return true })()`); await nap(400)
    check('the history can be opened', hb); await shot('calc-history', '#calc3d')
    await key('Escape', 'Escape', 27); await key('Escape', 'Escape', 27); await key('Escape', 'Escape', 27); await nap(200)
    check('Escape closes the window when there is nothing left to clear', !(await shown()).includes('calc'), JSON.stringify(await shown()))
    const saved = JSON.parse(fs.readFileSync(path.join(data, 'prefs.json'), 'utf8'))
    check('the history and mode are kept with the settings', Array.isArray(saved.calc?.history) && saved.calc.history.length >= 2, JSON.stringify(saved.calc ?? null).slice(0, 300))
  }

  // ---- Screen snip from the launcher asks the core for the overlay
  await js(`window.__launcher.show('launcher')`); await nap(500); await type('screen snip'); await nap(250); await key('Enter', 'Enter', 13); await nap(900)
  check('Screen snip in the launcher asks the core for its overlay, once the launcher has gone', last('snip.start')?.from === 'apps' && await js(`window.__launcher.open`) == null)

  // ---- the Clock
  C.alarms = []; await open('clock')
  check('the Clock opens from the launcher\'s answer (or by asking Tiffany)', (await shown()).includes('clock') && await onScreen('#clock3d'))
  check('it has its four pages: Alarms, Timers, Stopwatch, World', await js(`[...document.querySelectorAll('#clock3d .cktab')].map(t => t.textContent).join()`) === 'Alarms,Timers,Stopwatch,World')
  check('with no alarms it says so, with a button to add one', /No alarms yet/.test(await text('#clock3d')) && !!(await js(`document.querySelector('#clock3d [data-k="add-alarm"]')`)))
  await shot('clock-empty', '#clock3d')
  await tapK('add-alarm'); await nap(200)
  check('Add opens the alarm\'s editor: hour and minute, name, days, sound, snooze', await js(`!!document.querySelector('#clock3d .ckedit [data-k=h]') && !!document.querySelector('#clock3d [data-k=label]') && document.querySelectorAll('#clock3d .ckchip.day').length === 7 && !!document.querySelector('#clock3d select[data-k=sound]')`))
  await js(`(() => { const h = document.querySelector('#clock3d [data-k=h]'); h.value = '6'; h.dispatchEvent(new Event('change')) })()`); await nap(150)
  await js(`(() => { const m = document.querySelector('#clock3d [data-k=m]'); m.value = '45'; m.dispatchEvent(new Event('change')) })()`); await nap(150)
  await tapK('ampm:AM') /* a 12-hour clock: morning */; await tapK('m+'); await tapK('day:1'); await tapK('day:3'); await tapK('day:5'); await tapK('snz:15')
  await js(`(() => { const l = document.querySelector('#clock3d [data-k=label]'); l.value = 'Gym'; l.dispatchEvent(new Event('input')) })()`)
  await shot('clock-editor', '#clock3d')
  check('the editor fits in the window with nothing cut short', !(await cut('#clock3d .ckedit button, #clock3d .ckedit .cklab > span')) && await within('#clock3d .ckedit *', '#clock3d'))
  await tapK('save'); await nap(400)
  const sv = last('clock.alarm.save')?.alarm
  check('Save sends the alarm to the core: 6:46 (the ▲ added a minute), Mon/Wed/Fri, snooze 15, named Gym', sv && /^0?6:46$/.test(sv.time) && JSON.stringify(sv.days.sort()) === '[1,3,5]' && sv.snooze === 15 && sv.label === 'Gym', JSON.stringify(sv))
  check('the list shows it with its days in words and when it rings next', /Gym/.test(await text('#clock3d .ckalarm')) && /Rings in/.test(await text('#clock3d .ckalarm')), await text('#clock3d .ckalarm'))
  check('and a note says it is set', /Alarm set for/.test(await text('#toast')), await text('#toast'))
  // many alarms with long names
  const LONG = 'Take the bins out and bring the washing in before it rains, then call Mum back about Sunday lunch'
  C.alarms.push({ id: 'a90', time: '07:00', label: LONG, days: [1, 2, 3, 4, 5], on: true, sound: 'Alarm01', snooze: 10 }, { id: 'a91', time: '22:30', label: '', days: [], on: false, sound: 'Alarm01', snooze: 10 }, { id: 'a92', time: '09:15', label: 'Weekend lie-in', days: [0, 6], on: true, sound: 'Alarm04', snooze: 10 }, { id: 'a93', time: '12:00', label: 'Lunch', days: [0, 1, 2, 3, 4, 5, 6], on: true, sound: 'Alarm04', snooze: 10 })
  await ev('clock.changed', pub()); await nap(300)
  check('every alarm is listed, earliest first', await js(`[...document.querySelectorAll('#clock3d .ckalarm .cktime')].length`) === 5)
  check('days read in words: Weekdays, Weekends, Every day, Once', /Weekdays/.test(await text('#clock3d')) && /Weekends/.test(await text('#clock3d')) && /Every day/.test(await text('#clock3d')) && /Once/.test(await text('#clock3d')))
  check('a long name is cut short with "…" and nothing spills out of the window', await cut('#clock3d .cksub') && await within('#clock3d .ckalarm *', '#clock3d'))
  check('an alarm that is off says Off', /Off/.test(await js(`[...document.querySelectorAll('#clock3d .ckalarm.off')].map(n => n.textContent).join()`)))
  await shot('clock-alarms', '#clock3d')
  await tapK('on:a92'); check('its switch switches it off', last('clock.alarm.on')?.alarm === 'a92' && last('clock.alarm.on').on === false)
  { const k = await js(`(() => { const b = document.querySelector('#clock3d [data-k="on:a92"]'); const a = b?.firstChild?.getAnimations().find(a => a.id === 'w:knob'); return b ? { on: b.getAttribute('aria-checked'), knob: !!a, t: a?.currentTime ?? null } : null })()`)
    check('weight: the alarm\'s switch knob travels with weight, and carries on through the redraw when the core answers', k?.on === 'false' && k.knob && k.t > 100, JSON.stringify(k)) }
  await nap(200); await tapK('alarm:a90'); check('a click on an alarm opens it to change it, with Delete', !!(await js(`document.querySelector('#clock3d [data-k=delete]')`)))
  await key('Escape', 'Escape', 27); check('Escape leaves the editor first, not the window', (await shown()).includes('clock') && !(await js(`document.querySelector('#clock3d .ckedit')`)))
  // ringing
  C.ringing = [{ id: 'a90', kind: 'alarm', label: LONG, time: '07:00', since: now(), until: 0, snooze: 10 }]
  await ev('clock.ringing', C.ringing[0]); await ev('clock.changed', pub()); await nap(400)
  check('a ringing alarm shows at the top with Snooze and Stop', /Alarm/.test(await text('#clock3d .ckring')) && !!(await js(`document.querySelector('#clock3d [data-k="snooze:a90"]') && document.querySelector('#clock3d [data-k="stop:a90"]')`)))
  check('the clock key on the bar glows while it rings', await js(`document.querySelector('#clock3dkey')?.hasAttribute('data-ring')`))
  check('the ringing note stays inside the window, its long name cut short', await within('#clock3d .ckring *', '#clock3d') && !(await overlapIn('#clock3d .ckring > *')))
  await shot('clock-ringing', '#clock3d')
  await tapK('snooze:a90'); check('Snooze asks the core to snooze that alarm', last('clock.snooze')?.ring === 'a90'); await nap(300)
  check('snoozed, the note goes', !(await js(`document.querySelector('#clock3d .ckring')`)))
  C.ringing[0].until = 0; await ev('clock.changed', pub()); await nap(300); await tapK('stop:a90'); check('Stop asks the core to stop it', last('clock.stop')?.ring === 'a90'); await nap(300)
  check('and the glow goes', !(await js(`document.querySelector('#clock3dkey')?.hasAttribute('data-ring')`)))
  // timers
  await click('#clock3d .cktab[data-tab=timers]'); await nap(200)
  check('with no timers the Timers page offers quick ones and your own length', await js(`document.querySelectorAll('#clock3d .ckmake .ckchip').length`) === 7)
  await tapK('pre:' + 3 * MIN); await nap(400)
  check('a quick timer is made and started', last('clock.timer.save')?.timer.ms === 3 * MIN && last('clock.timer.start')?.timer === C.timers.at(-1)?.id)
  C.timers.push({ id: 't80', label: 'Pasta — the long fusilli that takes forever to cook properly', ms: 11 * MIN, left: 11 * MIN, endsAt: now() + 7 * MIN + 13e3, running: true, sound: 'Alarm02' }, { id: 't81', label: '', ms: 2 * H + 5 * MIN, left: 45 * MIN, endsAt: 0, running: false, sound: 'Alarm02' })
  await ev('clock.changed', pub()); await nap(1200)
  const l1 = await text('#clock3d [data-left=t80]'); await nap(1200); const l2 = await text('#clock3d [data-left=t80]')
  check('a running timer counts down', l1 && l2 && l1 !== l2 && /^0?7:\d\d$/.test(l1), l1 + ' ' + l2)
  check('a paused one shows what is left (45:00)', await text('#clock3d [data-left=t81]') === '45:00', await text('#clock3d [data-left=t81]'))
  check('timer cards don\'t overlap, and long names are cut short', !(await overlapIn('#clock3d .cktimer')) && await within('#clock3d .cktimer *', '#clock3d'))
  await shot('clock-timers', '#clock3d')
  await tapK('go:t80'); check('Pause pauses it', last('clock.timer.pause')?.timer === 't80')
  // stopwatch
  await click('#clock3d .cktab[data-tab=watch]'); await nap(200)
  C.watch = { running: true, since: now() - 83456, banked: 0, laps: [21e3, 39500, 61200, 77800] }; await ev('clock.changed', pub()); await nap(500)
  const w1 = await text('#clock3d [data-watch]'); await nap(400); const w2 = await text('#clock3d [data-watch]')
  check('the running stopwatch shows hundredths and moves', /^01:2\d\.\d\d$/.test(w1) && w1 !== w2, w1 + ' ' + w2)
  check('laps show each lap and the total, fastest and slowest marked', await js(`document.querySelectorAll('#clock3d .cklaps li').length`) === 4 && /Fastest/.test(await text('#clock3d .cklaps')) && /Slowest/.test(await text('#clock3d .cklaps')))
  await shot('clock-stopwatch', '#clock3d')
  await js(`document.querySelector('#clock3d .ckbody').focus?.(); document.querySelector('#clock3d').focus()`); await key('l', 'KeyL', 76); check('L marks a lap', last('clock.watch')?.action === 'lap')
  { const l = await js(`document.querySelector('#clock3d .cklaps li')?.getAnimations().map(a => a.id) ?? []`)
    check('weight: a new lap drops in at the top of the list', l.includes('w:rise'), JSON.stringify(l)) }
  await key(' ', 'Space', 32); check('Space pauses it', last('clock.watch')?.action === 'pause')
  { const g = await js(`(() => { document.querySelector('#clock3d .cktab[data-tab=world]').click(); const b = document.querySelector('#clock3d .ckbody').getAnimations().find(a => a.id === 'w:tab'); return { from: b?.effect.getKeyframes()[0].transform ?? null } })()`)
    await nap(70); const mid = await js(`(() => { const g = document.querySelector('#clock3d .cktglide'), t = document.querySelector('#clock3d .cktab[aria-selected=true]'); return { x: new DOMMatrix(getComputedStyle(g).transform).e, w: parseFloat(g.style.width), L: t.offsetLeft, W: t.offsetWidth } })()`)
    await nap(1000); const end = await js(`(() => { const g = document.querySelector('#clock3d .cktglide'), t = document.querySelector('#clock3d .cktab[aria-selected=true]'); return { x: new DOMMatrix(getComputedStyle(g).transform).e, w: parseFloat(g.style.width), L: t.offsetLeft, W: t.offsetWidth } })()`)
    check('weight: the next tab\'s page comes in from its side', g.from === 'translateX(28px)', JSON.stringify(g))
    check('weight: the tab light glides there, stretching on the way, and lands on the tab', mid.w > mid.W + 4 && Math.abs(end.x - end.L) < .5 && Math.abs(end.w - end.W) < .5, JSON.stringify({ mid, end }))
    const left = await js(`document.querySelector('#clock3d').getAnimations({ subtree: true }).filter(a => a.playState === 'running').map(a => a.id || a.transitionProperty || a.animationName)`)
    check('weight: once settled nothing in the Clock moves', !left.length, JSON.stringify(left)) }
  // world clocks
  await click('#clock3d .cktab[data-tab=world]'); await nap(200)
  C.zones = [{ id: 'z1', tz: 'Asia/Tokyo', name: 'Tokyo' }, { id: 'z2', tz: 'America/Los_Angeles', name: 'Los Angeles' }, { id: 'z3', tz: 'Asia/Kathmandu', name: 'Kathmandu' }]; await ev('clock.changed', pub()); await nap(300)
  check('world clocks show each city\'s time, its day and how far ahead or behind', await js(`document.querySelectorAll('#clock3d .ckzone').length`) === 3 && /(Today|Tomorrow|Yesterday)/.test(await text('#clock3d .ckzone')) && /(\+|−|same time)/.test(await text('#clock3d .ckzone')))
  check('Kathmandu\'s odd 45 minutes are said', /45 min/.test(await text('#clock3d .ckzone:nth-child(3)')), await text('#clock3d .ckzone:nth-child(3)'))
  await js(`(() => { const i = document.querySelector('#clock3d [data-k=find]'); i.focus(); i.value = 'syd'; i.dispatchEvent(new Event('input')) })()`); await nap(200)
  check('typing finds cities', /Sydney/.test(await text('#clock3d .ckhits')))
  await shot('clock-world', '#clock3d')
  await tapK('city:Sydney'); check('picking one adds it', last('clock.zones')?.zones.some(z => z.name === 'Sydney' && z.tz === 'Australia/Sydney'))
  // the clock key's calendar: the next alarm and a way to the Clock
  await js(`window.__tools.close('clock')`); await nap(200)
  await js(`(async () => { const { emit } = await import('/shared/link.js'); emit({ t: 'shell.key', action: 'notifications' }) })()`); await nap(500)
  check('the clock key\'s calendar says the next alarm', /Next alarm/.test(await text('#cal3d .cclock')), await text('#cal3d .cclock'))
  await shot('calendar-next-alarm', '#cal3d')
  await click('#cal3d [data-k=clock-app]'); await nap(500); check('its button opens the Clock', (await shown()).includes('clock') && await js(`document.querySelector('#cal3d').hidden`))
  // Less motion
  await js(`document.body.classList.add('still')`); await click('#clock3d .cktab[data-tab=watch]'); C.watch = { running: true, since: now() - 5000, banked: 0, laps: [] }; await ev('clock.changed', pub()); await nap(600)
  { const a1 = await text('#clock3d [data-watch]'); await nap(450); const a2 = await text('#clock3d [data-watch]'); check('with Less motion the stopwatch still counts, at a calm pace', a1 !== a2 && /^00:0\d\.\d\d$/.test(a2), a1 + ' ' + a2) }
  { const n = await js(`(() => { document.body.classList.add('still'); document.querySelector('#clock3d .cktab[data-tab=alarms]').click(); return document.querySelector('#clock3d').getAnimations({ subtree: true }).filter(a => a.playState === 'running').map(a => a.id || a.transitionProperty || a.animationName) })()`)
    check('Less motion: a new tab simply appears, its light just there, nothing moving', Array.isArray(n) && !n.length, JSON.stringify(n) + ' ' + await js(`document.querySelector('#clock3d').getAnimations({ subtree: true }).filter(a => a.playState === 'running').map(a => (a.transitionProperty || a.id) + '@' + a.effect.target.className + (a.effect.pseudoElement ?? '')).join(' ')`))
    await click('#clock3d .cktab[data-tab=watch]'); await nap(300) }
  await shot('clock-still', '#clock3d'); await js(`document.body.classList.remove('still')`)
  await js(`window.__tools.close('clock')`)

  // ---- the snip's note, the picture big, and mark-up
  BIG = await js(`(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 1600, 900); gr.addColorStop(0, '#24406e'); gr.addColorStop(1, '#5a2a52'); g.fillStyle = gr; g.fillRect(0, 0, 1600, 900); g.fillStyle = '#f3f4f7'; g.fillRect(160, 120, 1000, 640); g.fillStyle = '#d4d9e2'; for (let i = 0; i < 12; i++) g.fillRect(200, 200 + i * 40, 400 + (i * 97) % 500, 16); g.fillStyle = '#222'; g.font = '600 34px Segoe UI'; g.fillText('Budget 2027 — summary', 200, 170); return c.toDataURL('image/png') })()`)
  const thumb = await js(`(() => { const c = document.createElement('canvas'); c.width = 360; c.height = 202; const i = new Image(); i.src = ${JSON.stringify(BIG)}; return new Promise(ok => { i.onload = () => { c.getContext('2d').drawImage(i, 0, 0, 360, 202); ok(c.toDataURL()) } }) })()`)
  const snipPath = path.join(SNIPS, 'Screenshot 2026-12-29 103015.png')
  await ev('snip.done', { path: snipPath, folder: SNIPS, name: path.basename(snipPath), w: 1600, h: 900, kind: 'area', from: 'keys', clipboard: true, test: false, thumb }); await nap(500)
  check('after a snip a note shows the picture: "Copied and saved", its name, Open, Show in Files, Mark up', /Copied and saved/.test(await text('.snipcard')) && /Screenshot 2026-12-29 103015\.png/.test(await text('.snipcard')) && await js(`['open','files','markup'].every(k => document.querySelector('.snipcard [data-k=' + k + ']'))`))
  check('the note stands on the screen, nothing in it overlapping or cut', await onScreen('.snipcard') && !(await overlapIn('.snipcard .sniprow .btn')) && !(await cut('.snipcard .btn')))
  await shot('snip-note', '.snipcard')
  await click('.snipcard [data-k=open]'); await nap(700)
  check('Open shows the snip big (asked of the core: snip.picture)', last('snip.picture')?.path === snipPath && await js(`!!document.querySelector('.snipview .snipimg')?.naturalWidth`))
  check('it fits on the screen', await onScreen('.snippane'))
  await shot('snip-view', '.snippane')
  await click('.snipview [data-k=markup]'); await nap(300)
  check('Mark up gives a pen, a highlighter, colours, Undo, Clear, Cancel and Save a copy', await js(`['pen','hi','undo','clear','cancel','save'].every(k => document.querySelector('.snipview [data-k=' + k + ']')) && document.querySelectorAll('.snipview .snipcolor').length === 5`))
  const cb = await js(`(() => { const r = document.querySelector('.snipdraw').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height } })()`)
  await mouse('mouseMoved', cb.l + cb.w * .2, cb.t + cb.h * .3); await mouse('mousePressed', cb.l + cb.w * .2, cb.t + cb.h * .3, 'left', 1)
  for (let i = 1; i <= 20; i++) await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cb.l + cb.w * (.2 + i * .02), y: cb.t + cb.h * (.3 + Math.sin(i / 3) * .05), button: 'left', buttons: 1 })
  await mouse('mouseReleased', cb.l + cb.w * .6, cb.t + cb.h * .3, 'left', 1); await nap(150)
  await click('.snipview [data-k=hi]'); await click('.snipview .snipcolor[aria-label=Yellow]')
  await mouse('mouseMoved', cb.l + cb.w * .15, cb.t + cb.h * .5); await mouse('mousePressed', cb.l + cb.w * .15, cb.t + cb.h * .5, 'left', 1)
  for (let i = 1; i <= 10; i++) await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cb.l + cb.w * (.15 + i * .03), y: cb.t + cb.h * .5, button: 'left', buttons: 1 })
  await mouse('mouseReleased', cb.l + cb.w * .45, cb.t + cb.h * .5, 'left', 1); await nap(150)
  check('drawing marks the picture (pen, then the highlighter)', await js(`(() => { const c = document.querySelector('.snipdraw'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 400) if (d[i]) n++; return n > 20 })()`))
  check('the mark-up bar fits, nothing overlapping', !(await overlapIn('.snipbar > *')) && await onScreen('.snippane'))
  await shot('snip-markup', '.snippane')
  await click('.snipview [data-k=save]'); await nap(500)
  const sq = last('snip.save')
  check('Save a copy sends the marked-up picture to the core, beside the snip', sq && sq.near === snipPath && /^data:image\/png;base64,/.test(sq.png) && sq.png.length > 10000)
  check('and the viewer closes', !(await js(`!!document.querySelector('.snipview')`)))
  await ev('snip.done', { path: snipPath.replace('.png', ' (marked up).png'), name: 'Screenshot 2026-12-29 103015 (marked up).png', w: 1600, h: 900, kind: 'markup', clipboard: true }); await nap(250)
  check('the copy being saved is said in a short note', /marked-up copy/.test(await text('#toast')), await text('#toast'))
  await ev('snip.done', { path: snipPath, folder: SNIPS, name: path.basename(snipPath), w: 1600, h: 900, kind: 'all', clipboard: true, thumb }); await nap(400)
  const filesBefore = toEngine.filter(m => m.t === 'files.list').length, askedBefore = asked.length; await click('.snipcard [data-k=files]'); await nap(600)
  const viaFiles = asked.slice(askedBefore).filter(q => q.t === 'shell.do' && q.do === 'files.list') /* Files' own window (fileswin.js) asks the shell core for the folder */
  check('Show in Files opens the Screenshots folder in Files', viaFiles.some(q => q.path === SNIPS) || toEngine.filter(m => m.t === 'files.list').slice(filesBefore).some(m => m.path === SNIPS), JSON.stringify([...viaFiles, ...toEngine.filter(m => m.t === 'files.list').slice(filesBefore)]))
  await ev('snip.failed', { from: 'keys', error: 'The screens could not be read.' }); await nap(200)
  check('a snip that failed says why', /snip did not work: The screens could not be read/.test(await text('#toast')))

  // ---- the other look
  check('another look (day) loads', await load('day')); await nap(2000); await toPage({ t: 'shell', on: true }); await nap(800)
  await open('clock'); await click('#clock3d .cktab[data-tab=alarms]'); await nap(300)
  check('in the day look the Clock opens on the screen too', (await shown()).includes('clock') && await onScreen('#clock3d'))
  await shot('day-clock', '#clock3d')
  await open('calc'); await nap(300)
  if (calcOk) { check('and the Calculator', await onScreen('#calc3d')); check('the two windows don\'t stand on each other', !(await overlapIn('#calc3d, #clock3d'))); await shot('day-both') }

  // ---- each app filling a small window of its own (Calculator about 360 by 560, Clock 480 by 640)
  for (const [app, w, h, tabs] of [['clock', 480, 640, ['alarms', 'timers', 'watch', 'world']], ['calc', 360, 560, []]]) {
    if (app === 'calc' && !calcOk) continue
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/__solo.html?app=${app}` })
    const up = await until('!!window.__mod', 15000); await nap(800)
    check(`${app} fills a ${w} by ${h} window of its own`, up && await js(`(() => { const r = document.querySelector('.twin.solo').getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight })()`))
    check(`  nothing spills out of it or overlaps`, await js(`[...document.querySelectorAll('.twin.solo .tbody *')].filter(n => n.offsetParent && !n.closest('.ckbody,.cklist')).every(n => { const r = n.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1 })`) && !(await cut('.twin.solo button')))
    if (SHOTS) for (const t of tabs.length ? tabs : ['standard', 'scientific', 'programmer']) {
      if (app === 'clock') await js(`window.__clock.go(${JSON.stringify(t)})`); else await js(`window.__calc.mode(${JSON.stringify(t)})`)
      await nap(500); const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, `tools-page-solo-${app}-${t}.png`), Buffer.from(r.result.data, 'base64'))
      check(`  its ${t} page fits the small window`, !(await cut('.twin.solo button')) && await js(`[...document.querySelectorAll('.twin.solo button')].filter(n => n.offsetParent).every(n => n.getBoundingClientRect().right <= innerWidth + 1)`))
    }
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })

  check('no request ever went anywhere but the stand-in shell (no real change on this PC)', asked.every(q => q.t !== 'shell.do' || typeof q.id === 'number' || /^(q|n|launcher:|tools:|f)\d+$|^app\.open$/.test(q.id))) /* n: notifications (notes.js) */
  check('no errors on the page', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + (globalThis.__logs ?? []).join('\n') + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch {} E.stdin.end(); web.close(); await nap(800); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
