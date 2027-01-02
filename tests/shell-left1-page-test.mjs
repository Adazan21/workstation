// Night light's switch, the keyboard layout on the quick settings key, Safely remove (quick settings, AutoPlay's card), Windows Update's
// restart reminder (quickmore.js), and the Night light and Keyboards pages of Windows settings (winset-left.js), on the real screen: the
// real engine (temp data) and the real page (jarvis look, the bar's own window) in headless Edge with the real graphics card, muted, on a
// fresh profile; nothing opens on the person's screen and nothing on this PC is changed. A stand-in host plays the shell core's side from
// a pretend PC (two keyboard layouts, a USB stick a program is using, updates waiting) and records every request.
//   node tests/shell-left1-page-test.mjs           (temp folders only)
//   node tests/shell-left1-page-test.mjs --shots   (also saves pictures of each case in shots\, named l1-*)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const SPLIT = !process.argv.includes('--desk') /* the whole-desktop edition's bar has a window of its own (BarWindow.cs): checked on its page (&bar=1), as the host tells it ({t:'shell', barwin:true}). --desk: the bar drawn on the desktop's page, as with --bar-on-desk */, BARQ = SPLIT ? '?s=0&n=1&bar=1' : ''
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-left1-'))), data = path.join(tmp, 'data')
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

// ---- the pretend PCs
const today = h => { const d = new Date(); d.setHours(Math.floor(h), Math.round(h % 1 * 60), 0, 0); return d.toISOString() }
const NIGHT = () => ({ on: false, strength: 48, kelvin: 3956, schedule: 'sun', from: '21:00', to: '07:00', sunset: '17:03', sunrise: '08:59', sunFrom: 'time zone', next: { at: today(17.05), on: true }, how: 'gamma', level: 0, fading: false, limit: null, why: null, hdr: false, windows: { on: false }, test: false, open: 'ms-settings:nightlight' })
let KBS = [{ id: '0409:00000409', lang: 'en-US', tag: 'ENG', sub: 'US', name: 'English (United States)', layout: 'US', kind: 'layout', default: true, current: true }, { id: '0407:00000407', lang: 'de-DE', tag: 'DEU', sub: 'German', name: 'German (Germany)', layout: 'German', kind: 'layout', default: false, current: false }]
const AVAIL = [['0409:00010409', 'ENG', 'English (United States)', 'United States-Dvorak'], ['0409:00030409', 'ENG', 'English (United States)', 'United States-Dvorak for left hand'], ['0407:00000407', 'DEU', 'German (Germany)', 'German'], ['040C:0000040C', 'FRA', 'French (France)', 'French (Legacy, AZERTY)'], ['0C0C:00011009', 'FRA', 'French (Canada)', 'Canadian Multilingual Standard'], ['0411:{03B5835F-F03C-411B-9CE2-AA23E1171E36}{A76C93D9-5523-4E90-AAFA-4DB112F9AC76}', 'JPN', 'Japanese (Japan)', 'Microsoft IME']].map(([id, tag, name, layout]) => ({ id, tag, name, layout, kind: id.includes('{') ? 'ime' : 'layout', lang: '' }))
let DRIVES = [{ letter: 'E', label: 'KINGSTON', name: 'Kingston DataTraveler 3.0 USB Device', kind: 'removable', size: 31e9, ready: true }], EJECT_BUSY = true
const OPEN = { open: 'ms-settings:x' }
const OUTS = [{ id: '{spk}', name: 'Speakers (Realtek(R) Audio)', default: true }, { id: '{hp}', name: 'Headphones (WH-1000XM4 Stereo)', default: false }, { id: '{lg}', name: 'LG ULTRAGEAR (NVIDIA High Definition Audio)', default: false }]
const desk = () => ({
  test: false,
  sound: { output: { id: '{spk}', name: 'Speakers (Realtek(R) Audio)', volume: 42, muted: false }, input: { id: '{mic}', name: 'Microphone (Yeti Stereo Microphone)', volume: 70, muted: false }, outputs: OUTS.map(o => ({ ...o })), inputs: [{ id: '{mic}', name: 'Microphone (Yeti Stereo Microphone)', default: true }] },
  wifi: { present: true, on: true, switchOff: false, state: 'connected', ssid: 'Home Fibre 5G', profile: 'Home Fibre 5G', signal: 88, secured: true, why: null },
  net: { kind: 'wifi', internet: true },
  radios: { airplane: false, wifi: 'on', bluetooth: 'on', mobile: 'none', access: 'Allowed' },
  bluetooth: { present: true, on: true, devices: [{ name: 'WH-1000XM4', connected: true, kind: 'classic' }, { name: 'Xbox Wireless Controller', connected: false, kind: 'le' }, { name: 'MX Master 3S', connected: true, kind: 'le' }], why: null, open: 'ms-settings:bluetooth' },
  battery: { present: false, open: 'ms-settings:batterysaver' },
  power: { plan: 'Balanced', planId: 'x', canChange: true, mode: 'balanced', modeId: 'y', effective: 'balanced', open: 'ms-settings:powersleep' },
  brightness: { screens: [{ id: '\\\\.\\DISPLAY1', name: 'LG ULTRAGEAR', kind: 'external', supported: true, value: 70 }], open: 'ms-settings:display' },
  nightLight: NIGHT(),
  keyboard: { many: true, current: { id: '0409:00000409', tag: 'ENG', sub: 'US', name: 'English (United States) · US' } },
})
const laptop = () => ({ ...desk(), battery: { present: true, percent: 64, plugged: false, charging: false, minutesLeft: 192, saver: false, open: 'ms-settings:batterysaver' },
  brightness: { screens: [{ id: 'builtin', name: 'Built-in screen', kind: 'builtin', supported: true, value: 55 }, { id: '\\\\.\\DISPLAY2', name: 'Dell U2720Q', kind: 'external', supported: false, value: null }], open: 'ms-settings:display' }, nightLight: { on: true, open: 'ms-settings:nightlight' } })
const NETS = [['Home Fibre 5G', 88, true, true, true], ['Home Fibre 2.4G', 71, true, false, true], ['The Coffee House Free Public WiFi - Guests Welcome (please be nice)', 64, false, false, false], ['NETGEAR-Extender-Upstairs-Bedroom-Second-Floor-5GHz-Band', 58, true, false, false], ['Old Router WEP', 52, true, false, false], ['Acme Corp Enterprise (work sign-in)', 49, true, false, false], ['DIRECT-7F-HP OfficeJet Pro 9010 series', 45, true, false, false], ['Virgin Media 8B2C', 41, true, false, false], ['BT-Hub6-ZK9P', 38, true, false, false], ['Pretty Fly for a WiFi', 33, true, false, false], ['FBI Surveillance Van #4 (definitely not)', 30, true, false, false], ['SKY3F9A2', 26, true, false, false], ['Galaxy S24 Ultra 7781', 22, true, false, false], ['', 18, true, false, false], ['TALKTALK-5G-AB12CD-Extremely-Long-Network-Name-That-Goes-On', 12, true, false, false]]
const nets = () => NETS.map(([ssid, signal, secured, connected, known]) => ({ ssid, signal, secured, security: !secured ? 'open' : /Enterprise/.test(ssid) ? 'enterprise' : /WEP/.test(ssid) ? 'wep' : 'personal', connected, known, profile: known ? ssid : null, canJoin: !/Enterprise/.test(ssid) }))
let PC = desk()

if (true) try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = [], asked = [], toEngine = []
  // the stand-in shell core: every request recorded, and answered from the pretend PC
  const reply = q => {
    const d = (() => { switch (q.do) {
      case 'windows': return [{ hwnd: 1000, title: 'Google Chrome', app: 'chrome', exe: 'C:\\Apps\\chrome.exe', active: true }, { hwnd: 1008, title: 'Visual Studio Code', app: 'Code', exe: 'C:\\Apps\\Code.exe' }, { hwnd: 1016, title: 'Spotify', app: 'Spotify', exe: 'C:\\Apps\\Spotify.exe' }]
      case 'tray': return [{ key: 'w:77:1', tip: 'Steam', app: 'steam' }, { key: 'w:78:1', tip: 'Discord', app: 'Discord' }]
      case 'quick.state': return PC
      case 'wifi.list': return PC.wifi.present ? { present: true, on: PC.wifi.on, scanned: !!q.scan, why: null, networks: PC.wifi.on ? nets() : [] } : { present: false, on: false, scanned: false, why: 'no-service', networks: [] }
      case 'wifi.connect': return q.profile ? { started: true, profile: q.profile } : /WEP/.test(q.ssid) ? { needs: 'settings', ssid: q.ssid, security: 'wep', open: 'ms-settings:network-wifi', why: 'This network uses very old security (WEP); join it from Windows\' Wi-Fi settings.' } : q.password ? { started: true, profile: q.ssid, isNew: true } : /Free Public/.test(q.ssid) ? { started: true, profile: q.ssid, isNew: true } : { needs: 'password', ssid: q.ssid }
      case 'wifi.disconnect': return { done: true }
      case 'bluetooth.list': return PC.bluetooth
      case 'quick.open': return { opened: 'ms-settings:' + q.page }
      case 'sound.set': return { done: Object.keys(q).filter(k => !['t', 'id', 'do'].includes(k)) }
      case 'files.places': return { mine: [], drives: [{ name: 'Local Disk (C:)', path: 'C:\\', dir: true, drive: { kind: 'fixed', free: 2e11, total: 1e12, ready: true } }, { name: 'KINGSTON (E:)', path: 'E:\\', dir: true, drive: { kind: 'removable', free: 2.1e10, total: 3.1e10, ready: true } }], bin: { items: 0 } }
      case 'files.list': return q.place === 'this-pc' ? { kind: 'place', place: 'this-pc', path: '::{20D04FE0-3AEA-1069-A2D8-08002B30309D}', name: 'This PC', items: [{ name: 'Local Disk (C:)', path: 'C:\\', dir: true, drive: { kind: 'fixed', free: 2e11, total: 1e12, ready: true }, type: 'Local Disk', size: 0, at: 0 }, { name: 'KINGSTON (E:)', path: 'E:\\', dir: true, drive: { kind: 'removable', free: 2.1e10, total: 3.1e10, ready: true }, type: 'Removable Disk', size: 0, at: 0 }] } : { kind: 'folder', path: q.path ?? 'C:\\', name: 'Folder', items: [] }
      case 'files.menu': return { menu: 7, items: [{ id: 1, text: 'Open', verb: 'open', main: true }, { id: 2, text: 'Open in new window', verb: 'opennewwindow' }, { sep: true }, { id: 3, text: 'Eject', verb: 'eject' }, { id: 4, text: 'Format…', verb: 'format' }, { sep: true }, { id: 5, text: 'Properties', verb: 'properties' }] }
      case 'files.watch': case 'files.used': return true
      case 'nightlight.state': return { ...PC.nightLight, screens: [{ device: '\\\\.\\DISPLAY1', name: 'LG ULTRAGEAR', hdr: false, gamma: 'ok' }] }
      case 'nightlight.set': { const done = []; for (const k of ['on', 'strength', 'schedule', 'from', 'to']) if (k in q && q[k] !== PC.nightLight[k]) { PC.nightLight[k] = q[k]; done.push(k) } if ('strength' in q) PC.nightLight.kelvin = 6500 - q.strength * 53; return { done, nightLight: PC.nightLight } }
      case 'keyboard.list': return { layouts: KBS, current: KBS.find(k => k.current)?.id, own: PC.kbOwn !== false, many: KBS.length > 1, test: false }
      case 'keyboard.available': { const w = String(q.q ?? '').toLowerCase().split(' ').filter(Boolean); return { layouts: AVAIL.filter(x => w.every(y => (x.name + ' ' + x.layout + ' ' + x.tag).toLowerCase().includes(y))).map(x => ({ ...x, added: KBS.some(k => k.id === x.id) })) } }
      case 'keyboard.switch': KBS = KBS.map(k => ({ ...k, current: k.id === q.layout })); return { done: true, id: q.layout }
      case 'keyboard.remove': KBS = KBS.filter(k => k.id !== q.layout); return { done: true }
      case 'keyboard.add': { const x = AVAIL.find(a => a.id === q.layout); KBS = [...KBS, { ...x, sub: x.layout, default: false, current: false }]; return { done: true } }
      case 'keyboard.default': KBS = KBS.map(k => ({ ...k, default: k.id === q.layout })); return { done: true }
      case 'keyboard.own': PC.kbOwn = q.own; return { own: q.own }
      case 'drive.removable': return DRIVES
      case 'drive.eject': if (EJECT_BUSY) { EJECT_BUSY = false; return { done: false, inUse: true, by: 'Notepad', pid: 4242, veto: 5, why: 'In use by Notepad. Close it (or what it has open from the drive), then try again.', name: 'Kingston DataTraveler 3.0 USB Device', letter: q.letter } } DRIVES = DRIVES.filter(d => d.letter !== q.letter); return { done: true, safe: true, name: 'Kingston DataTraveler 3.0 USB Device', letter: q.letter }
      case 'update.nag.answer': return q.answer === 'now' ? { action: 'update-restart', call: 'InitiateShutdown', dry: false, done: true } : q.answer === 'tonight' ? { tonight: today(24 + q.hour) } : q.answer === 'later' ? { snoozed: today(39) } : { cancelled: true }
      default: return q.do === 'radio.set' || q.do === 'brightness.set' ? { started: true } : q.do === 'power.mode' ? { done: true } : true
    } })()
    return { t: 'shell.re', id: q.id, ok: true, data: d }
  }
  cdpEars.add(m => { if (m.sessionId !== S) return; if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') { E.stdin.write(s.slice(1) + '\n'); toEngine.push(JSON.parse(s.slice(1))) } else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); asked.push(q); /* on the bar's window, Files opens on the desktop's page: the bar asks it ({t:'bar.relay', fn:'browse'}) and it lists the folder there; the stand-in host plays that page's part */ if (q.t === 'bar.relay' && q.fn === 'browse') toEngine.push({ t: 'files.list', path: q.args[0] }); if (q.t === 'shell.do' && !hold) setTimeout(() => toPage(reply(q)), 15) } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  let hold = false
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  const until = async (f, ms = 30000) => { for (let i = 0; i < ms / 150; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  // a picture: the whole screen, and a close one round what is open (or the bar's right end)
  const shot = async (name, sel = '#qs3d:not([hidden]),#cal3d:not([hidden]),#vol3d:not([hidden]),#ap3d .ap') => { if (!SHOTS) return; if (!/hover/.test(name)) await mouse('mouseMoved', 700, 300); await nap(350); fs.mkdirSync(SHOTS, { recursive: true }); const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64'))
    const box = await js(`(() => { const l = [...document.querySelectorAll(${JSON.stringify(sel)}), document.querySelector('#quick3dkey'), document.querySelector('#clock3dkey')].filter(n => n?.offsetParent || n?.getClientRects().length).map(n => n.getBoundingClientRect()); if (!l.length) return null; const L = Math.max(0, Math.min(...l.map(r => r.left)) - 60), T = Math.max(0, Math.min(...l.map(r => r.top)) - 60), R = Math.min(innerWidth, Math.max(...l.map(r => r.right)) + 60), B = Math.min(innerHeight, Math.max(...l.map(r => r.bottom)) + 60); return { x: L, y: T, width: R - L, height: B - T } })()`)
    if (box) { const z = await cdp('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1.25 } }); fs.writeFileSync(path.join(SHOTS, name + '-close.png'), Buffer.from(z.result.data, 'base64')) } }
  const asks = what => asked.filter(q => q.t === 'shell.do' && q.do === what), last = what => asks(what).at(-1)
  const ev = (e, data) => toPage({ t: 'shell.ev', ev: e, data })
  const changed = (what, extra = {}) => ev('quick.changed', { what, [what]: PC[what], ...extra })
  const mouse = async (type, x, y, button = 'none', clickCount = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'left' ? 1 : 0 })
  const at = sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
  const keyAt = sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height - 22 } })()`)
  const press = async p => { if (!p) return false; await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, 'left', 1); await mouse('mouseReleased', p.x, p.y, 'left', 1); return true }
  const click = async sel => press(await at(sel)), clickKey = async sel => press(await keyAt(sel))
  const tap = async (k, root = '#qs3d') => { const ok = await js(`(() => { const b = [...document.querySelectorAll('${root} [data-k]')].find(x => x.dataset.k === ${JSON.stringify(k)}); if (!b) return false; b.scrollIntoView({ block: 'nearest' }); b.setAttribute('data-tap', ''); return true })()`); if (!ok) return false; const r = await click(`${root} [data-tap]`); await js(`document.querySelector('${root} [data-tap]')?.removeAttribute('data-tap')`); await nap(150); return r }
  const key = async (k, code = k, vk = 0) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); await nap(150) }
  const type = async t => { for (const c of t) await cdp('Input.dispatchKeyEvent', { type: 'char', text: c }); await nap(100) }
  const away = async () => { await mouse('mouseMoved', 700, 300); await nap(400) }
  const quickNow = () => js(`({ shown: window.__quick.shown, view: window.__quick.view, open: !document.querySelector('#qs3d').hidden })`)
  const inScreen = sel => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width > 50 })()`)
  const slide = (k, v) => js(`(() => { const r = [...document.querySelectorAll('#qs3d input[type=range]')].find(x => x.dataset.k === ${JSON.stringify(k)}); if (!r) return false; r.value = ${v}; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); return true })()`)
  const text = sel => js(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? ''`)
  const cut = sel => js(`[...document.querySelectorAll(${JSON.stringify(sel)})].some(n => n.scrollWidth > n.clientWidth + 1)`)
  const overlapIn = sel => js(`(() => { const l = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(n => n.offsetParent).map(n => n.getBoundingClientRect()); for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const a = l[i], b = l[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) return i + '/' + j } return null })()`)

  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html${BARQ}` }); if (SPLIT) await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 11, g: 13, b: 18, a: 1 } }) /* the bar's page is see-through: pictured over the desktop's own dark */; await nap(1200); E.stdin.write('{"t":"hello"}\n')
  check('the desktop page loads with the 3D bar on', await until('window.__bar3d?.on', 30000), logs.join('\n') + errs.slice(-500))
  await nap(2500)

  // ---- the Alongside edition: nothing new at all
  check('without the whole-desktop edition there is no quick settings or clock key, and no sheet of its own', await js(`!document.querySelector('#quick3dkey,#clock3dkey,#qs3d') && ![...document.querySelectorAll('link')].some(l => /quick\\.css/.test(l.href))`))
  check('and the page asks the shell for nothing', !asked.some(q => q.t === 'shell.do'))
  await js(`(async () => { const { emit } = await import('/shared/link.js'); emit({ t: 'shell.key', action: 'quick' }) })()`); await nap(200)
  check('Win+A does nothing there (Explorer has its own)', !(await js(`!!document.querySelector('#qs3d:not([hidden])')`)))

  // ---- the whole-desktop edition: the two keys
  await toPage({ t: 'shell', on: true, barwin: SPLIT }); await nap(1200)
  check('linked, the page asks the shell for quick settings', asks('quick.state').length >= 1, JSON.stringify(asked.slice(-5)))
  const kname = () => js(`document.querySelector('#quick3dkey').dataset.name`), kico = () => js(`decodeURIComponent(document.querySelector('#quick3dkey').dataset.ico || '')`)

  // ---- the keyboard layout on the quick settings key
  check('with two layouts, the quick key shows the one in use (ENG) beside the network and sound', /<text[^>]*>ENG<\/text>/.test(await kico()), await kico())
  check('and its name says it', /Keyboard: ENG \(US\)/.test(await kname()), await kname())
  await shot('l1-01-key-eng', '#quick3dkey')
  PC.keyboard = { many: true, current: { id: '0407:00000407', tag: 'DEU', sub: 'German', name: 'German (Germany) · German' } }; await changed('keyboard'); await nap(300)
  check('switching layout (Windows + Space) changes the key at once: DEU', /<text[^>]*>DEU<\/text>/.test(await kico()) && /Keyboard: DEU \(German\)/.test(await kname()))
  await shot('l1-02-key-deu', '#quick3dkey')
  PC.keyboard = { many: false, current: { id: '0409:00000409', tag: 'ENG', sub: 'US', name: 'English (United States) · US' } }; await changed('keyboard'); await nap(300)
  check('with only one layout, the key shows none', !/<text/.test(await kico()) && !/Keyboard/.test(await kname()))
  PC.keyboard = { many: true, current: { id: '0409:00000409', tag: 'ENG', sub: 'US', name: 'English (United States) · US' } }; await changed('keyboard'); await nap(200)
  const keys = await js(`(() => { const A = document.querySelector('#ask').getBoundingClientRect(); return [...document.querySelectorAll('#shelf3d>button')].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return { id: b.id, l: Math.round(r.left), r: Math.round(r.right), inAsk: r.left >= A.left - 1 && r.right <= A.right + 1 } }) })()`)
  check('the wider key still fits the bar, none on another', keys.every(k => k.inAsk) && keys.every((k, i) => !i || k.l >= keys[i - 1].r - 1), JSON.stringify(keys))

  // ---- night light in quick settings: a real switch now
  await clickKey('#quick3dkey'); await nap(600)
  const tileNow = () => js(`(() => { const t = [...document.querySelectorAll('#qs3d .qtile')].find(x => /Night light/.test(x.textContent)); if (!t) return null; const b = t.querySelector('.qt'); return { on: t.classList.contains('on'), pressed: b.getAttribute('aria-pressed'), sub: t.querySelector('small').textContent, more: !!t.querySelector('.qmore') } })()`)
  let tl = await tileNow()
  check('the night light tile is a switch (pressed or not), with an arrow to its settings', tl && tl.pressed === 'false' && tl.more, JSON.stringify(tl))
  check('it says it is off and when it comes on by itself (sunset)', tl && /^Off · on at /.test(tl.sub) && !/Settings/.test(tl.sub), JSON.stringify(tl))
  await shot('l1-03-quick-night-off')
  await tap('night'); await nap(400); tl = await tileNow()
  check('tapping it asks the shell to switch it on', last('nightlight.set')?.on === true, JSON.stringify(last('nightlight.set')))
  check('and the tile lights at once', tl?.on === true && tl.pressed === 'true' && /^On/.test(tl.sub), JSON.stringify(tl))
  await shot('l1-04-quick-night-on')
  PC.nightLight = { ...PC.nightLight, fading: true }; await changed('nightLight'); await nap(250); tl = await tileNow()
  check('while it fades in, the tile says it is warming', /warming/.test(tl?.sub), JSON.stringify(tl))
  PC.nightLight = { ...PC.nightLight, fading: false }; await changed('nightLight'); await nap(200)
  await tap('night'); await nap(300); check('tapping again switches it off', last('nightlight.set')?.on === false && (await tileNow())?.on === false)

  // ---- Safely remove, in quick settings
  check('the panel asked which drives can come out', asks('drive.removable').length >= 1)
  const ejRow = () => js(`(() => { const r = document.querySelector('#qs3d .qeject[data-letter=E]'); return r ? { text: r.textContent, cls: r.className, btn: r.querySelector('button')?.textContent ?? null, tick: !!r.querySelector('.qok') } : null })()`)
  let er = await ejRow()
  check('a row for the USB stick: its name and "Safely remove"', er && /KINGSTON \(E:\)/.test(er.text) && /Kingston DataTraveler/.test(er.text) && er.btn === 'Safely remove', JSON.stringify(er))
  check('nothing in the panel overlaps or is cut short', !(await overlapIn('#qs3d .qtile,#qs3d .qrow,#qs3d .qfoot')), '')
  await shot('l1-05-quick-eject-row')
  await tap('eject:E'); await nap(500); er = await ejRow()
  check('Safely remove asks the shell for that drive', last('drive.eject')?.letter === 'E')
  check('in use: the row says plainly which program, and offers to try again', er && /In use by Notepad/.test(er.text) && er.btn === 'Try again' && /used/.test(er.cls), JSON.stringify(er))
  await shot('l1-06-quick-eject-in-use')
  await tap('eject:E'); await nap(500); er = await ejRow()
  check('once closed: "Safe to remove", with a tick', er && /Safe to remove KINGSTON \(E:\)/.test(er.text) && er.tick, JSON.stringify(er))
  await shot('l1-07-quick-eject-safe')
  await key('Escape', 'Escape', 27); await nap(300)

  // ---- AutoPlay's card: one more answer
  DRIVES = [{ letter: 'F', label: 'SANDISK', name: 'SanDisk Ultra USB Device', kind: 'removable', size: 64e9, ready: true }]; EJECT_BUSY = false
  await ev('drive.added', { letter: 'F', kind: 'removable', ready: true, label: 'SANDISK', size: 64e9, has: ['pictures'] }); await nap(500)
  const card = () => js(`(() => { const c = document.querySelector('#ap3d .ap[data-letter=F]'); return c ? [...c.querySelectorAll('button')].map(b => b.textContent) : null })()`)
  check('AutoPlay\'s card offers Safely remove too', JSON.stringify(await card()) === JSON.stringify(['Open in Files', 'Import photos', 'Nothing', 'Safely remove']), JSON.stringify(await card()))
  check('its four answers sit two by two, none cut short', !(await cut('#ap3d .ap[data-letter=F] .btn')) && !(await overlapIn('#ap3d .ap[data-letter=F] .btn')))
  await shot('l1-08-autoplay-eject', '#ap3d .ap')
  await tap('eject', '#ap3d'); await nap(600)
  check('tapping it takes the drive out and the card goes', last('drive.eject')?.letter === 'F' && !(await card()))

  // ---- Windows Update's restart reminder
  await ev('update.restart', { pending: true, show: true, hours: [21, 22, 23, 0, 1, 2, 3, 4] }); await nap(500)
  const upd = () => js(`(() => { const c = document.querySelector('#ap3d .qupd'); return c ? { text: c.querySelector('.aphead').textContent, btns: [...c.querySelectorAll('button')].map(b => b.textContent) } : null })()`)
  let u = await upd()
  check('updates waiting: a calm card says so, with three answers to tap', u && /Updates are ready/.test(u.text) && JSON.stringify(u.btns) === JSON.stringify(['Restart now', 'Tonight', 'Later']), JSON.stringify(u))
  check('it stands on the screen, the answers not cut short', await inScreen('#ap3d .qupd') && !(await cut('#ap3d .qupd .btn')))
  await shot('l1-09-update-card', '#ap3d .ap')
  await tap('upd-tonight', '#ap3d'); await nap(500); u = await upd()
  check('Tonight: the hours to tap, 9 PM to 4 AM, with 3 AM suggested', u && u.btns.length === 9 && /3:00/.test(await js(`document.querySelector('#ap3d .qupd .qhours .btn.main')?.textContent`)), JSON.stringify(u))
  await shot('l1-10-update-hours', '#ap3d .ap')
  await tap('upd-h3', '#ap3d'); await nap(400); u = await upd()
  check('picking 3 AM asks the shell for tonight at 3', last('update.nag.answer')?.answer === 'tonight' && last('update.nag.answer')?.hour === 3)
  check('and the card says when, with "Not tonight"', u && /Restarting tonight at 3:00/.test(u.text) && u.btns.includes('Not tonight'), JSON.stringify(u))
  await shot('l1-11-update-tonight', '#ap3d .ap')
  await tap('upd-cancel', '#ap3d'); await nap(500)
  check('"Not tonight" cancels it and the card goes', last('update.nag.answer')?.answer === 'cancel' && !(await upd()))
  await ev('update.restart', { pending: true, show: true, hours: [21, 22, 23, 0, 1, 2, 3, 4] }); await nap(400); await tap('upd-later', '#ap3d'); await nap(500)
  check('"Later" is told to the shell and the card goes', last('update.nag.answer')?.answer === 'later' && !(await upd()))
  await ev('update.restart.soon', { at: today(27) }); await nap(400); u = await upd()
  check('ten minutes before: "Restarting for updates at 3:00", with Not tonight', u && /Restarting for updates at 3:00/.test(u.text) && u.btns.includes('Not tonight'), JSON.stringify(u))
  await shot('l1-12-update-soon', '#ap3d .ap')
  await ev('update.restart', { pending: false, show: false }); await nap(500)
  check('once no restart waits, the card goes by itself', !(await upd()))
  await ev('update.restart', { pending: true, show: true, hours: [21, 22, 23, 0, 1, 2, 3, 4] }); await nap(300); await tap('upd-now', '#ap3d'); await nap(300)
  check('"Restart now" asks the shell to update and restart', last('update.nag.answer')?.answer === 'now')
  await js(`document.querySelector('#ap3d .qupd')?.remove()`)
  // Less motion: the hours drop in with no movement at all
  const flipCalm = () => js(`(() => { const g = document.querySelector('#gear'); if (document.querySelector('#settings').hidden) g.click(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'Look')?.click(); const l = [...document.querySelectorAll('#settings label.set')].find(x => x.querySelector('b')?.textContent === 'Less motion'); if (!l) return null; l.querySelector('input').click(); const on = l.querySelector('input').checked; g.click(); return on })()`)
  check('Less motion switched on in Settings', await flipCalm() === true && await until(`document.body.classList.contains('still')`, 3000)); await away()
  await ev('update.restart', { pending: true, show: true, hours: [21, 22, 23, 0, 1, 2, 3, 4] }); await nap(300); await tap('upd-tonight', '#ap3d'); await nap(200)
  check('Less motion: the hours come with no movement', await js(`[...document.querySelectorAll('#ap3d .qupd .qhours .btn')].every(b => getComputedStyle(b).animationName === 'none')`), await js(`document.body.className + ' / ' + [...document.querySelectorAll('#ap3d .qupd .qhours .btn')].map(b => getComputedStyle(b).animationName).join()`))
  await js(`document.querySelector('#ap3d .qupd')?.remove()`); check('Less motion switched off again', await flipCalm() === false); await away()

  // ---- the night light tile's arrow: Windows settings' Night light page
  await clickKey('#quick3dkey'); await nap(500); const before = asked.length
  await tap('night>'); await nap(500)
  const opened = asked.slice(before).find(q => q.t !== 'shell.do' && JSON.stringify(q).includes('nightlight'))
  check('the tile\'s arrow opens the Night light page of Windows settings', !!opened || await js(`window.__winset?.made?.page === 'nightlight'`), JSON.stringify(asked.slice(before)))
  await key('Escape', 'Escape', 27)

  // ---- the pages, in a window of their own (as Settings opens them), on the desktop's page (the bar's own window shows only the bar)
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` }); await cdp('Emulation.setDefaultBackgroundColorOverride', {}); await nap(1200); E.stdin.write('{"t":"hello"}\n')
  await until('window.__bar3d?.on', 30000); await nap(800); await toPage({ t: 'shell', on: true }); await nap(600)
  await js(`(async () => { const { winSettings } = await import('/shared/winset.js'); const r = document.createElement('div'); r.id = 'alone'; document.body.append(r); if (!document.querySelector('link[data-winset]')) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/shared/winset.css' })); window.__alone = winSettings({ root: r, page: 'nightlight', close: () => {} }) })()`)
  await nap(1200)
  const press1 = k => js(`(() => { const b = [...document.querySelectorAll('#alone [data-k]')].find(x => x.dataset.k === ${JSON.stringify(k)}); if (!b) return false; b.click(); return true })()`) /* the bar's own window lets clicks through outside its bar, so the page's own click */
  const pg = () => js(`window.__alone?.page`), main = () => js(`document.querySelector('#alone .ws-main')?.textContent ?? ''`)
  check('Night light is a page of its own, next to Display', await pg() === 'nightlight' && await js(`[...document.querySelectorAll('#alone .ws-tab')].map(t => t.dataset.page).join() .includes('display,nightlight,look')`))
  check('it says night light is off, and when it comes on', /Night light is off/.test(await main()) && /comes on by itself/.test(await main()), (await main()).slice(0, 300))
  check('with tonight\'s sunset and sunrise', /Tonight 5:03\s?PM to 8:59\s?AM/.test(await main()), (await main()).slice(0, 600))
  await shot('l1-13-page-night-off', '#alone')
  await press1('nl-on'); await nap(400)
  check('its switch asks the shell to switch it on', last('nightlight.set')?.on === true)
  check('and the page warms: on, the little sun amber', /Night light is on/.test(await main()) && await js(`document.querySelector('#alone .wl-night').classList.contains('on')`))
  await nap(800); await shot('l1-14-page-night-on', '#alone')
  const n0 = asks('nightlight.set').length
  await js(`(() => { const r = document.querySelector('#alone .wl-range'); for (const v of [55, 62, 70, 80]) { r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })) } })()`); await nap(300)
  check('dragging the strength tells the shell as you go (a few times, not every pixel)', asks('nightlight.set').length - n0 >= 1 && asks('nightlight.set').length - n0 <= 3, asks('nightlight.set').length - n0)
  check('and shows the warmth in Kelvin', /2260 K/.test(await text('#alone .wl-k')), await text('#alone .wl-k'))
  await js(`document.querySelector('#alone .wl-range').dispatchEvent(new Event('change', { bubbles: true }))`); await nap(400)
  check('letting go sends the last one', last('nightlight.set')?.strength === 80)
  await press1('nl-sched:hours'); await nap(400)
  check('Set hours asks for the hours schedule', last('nightlight.set')?.schedule === 'hours')
  check('and shows when it turns on and off, as times to pick', await js(`document.querySelectorAll('#alone select.ws-sel').length`) === 2, await js(`[...document.querySelectorAll('#alone select.ws-sel')].map(x => x.outerHTML.slice(0, 80)).join(' | ')`))
  await js(`(() => { const s = document.querySelectorAll('#alone select.ws-sel')[0]; s.value = '22:30'; s.dispatchEvent(new Event('change', { bubbles: true })) })()`); await nap(400)
  check('picking 10:30 PM asks for it', last('nightlight.set')?.from === '22:30')
  check('nothing on the page overlaps or is cut short', !(await overlapIn('#alone .ws-main > *')) && !(await cut('#alone .ws-status b')))
  await shot('l1-15-page-night-hours', '#alone')
  PC.nightLight = { ...PC.nightLight, how: 'filter', hdr: true, why: 'HDR is on, and Windows ignores colour tables in HDR, so night light uses Windows\' colour filter instead (the whole desktop).' }; await js(`window.__alone.load('nightlight')`); await nap(400)
  check('in HDR the page says plainly how night light works there', /HDR is on/.test(await main()))
  await shot('l1-16-page-night-hdr', '#alone')

  await js(`window.__alone.go('keyboards')`); await nap(800)
  check('Keyboards is a page of its own', await pg() === 'keyboards' && asks('keyboard.list').length >= 1)
  check('your layouts, the three letters the key shows, which is in use and used first', /ENG/.test(await main()) && /DEU/.test(await main()) && /in use/.test(await main()) && /used first/.test(await main()), (await main()).slice(0, 400))
  check('and how Windows + Space works', /Windows \+ Space/.test(await main()))
  await shot('l1-17-page-keyboards', '#alone')
  await press1('kb-use:0407:00000407'); await nap(500)
  check('"Use now" switches to German', last('keyboard.switch')?.layout === '0407:00000407')
  await press1('kb-rm:0409:00000409'); await nap(500)
  check('"Remove" asks first, with answers to tap', await js(`!!document.querySelector('.dlg-wrap')`) && /Remove US\?/.test(await js(`document.querySelector('.dlg-wrap')?.textContent ?? ''`)))
  await shot('l1-18-page-keyboards-remove', '.dlg-wrap')
  await js(`[...document.querySelectorAll('.dlg-wrap button')].find(b => b.textContent === 'Keep it')?.click()`); await nap(400)
  check('"Keep it" keeps it', !asks('keyboard.remove').length)
  await js(`(() => { const b = document.querySelector('#alone .wl-find'); b.value = 'dvorak'; b.dispatchEvent(new Event('input', { bubbles: true })) })()`); await nap(700)
  check('finding "dvorak" asks the shell and lists the Dvorak layouts', last('keyboard.available')?.q === 'dvorak' && /United States-Dvorak/.test(await main()))
  await shot('l1-19-page-keyboards-find', '#alone')
  await press1('kb-add:0409:00010409'); await nap(600)
  check('"Add" adds it', last('keyboard.add')?.layout === '0409:00010409' && /United States-Dvorak/.test(await js(`document.querySelector('#alone .wl-kbs')?.textContent ?? ''`)))
  await js(`document.querySelector('#alone [data-k=kb-own]').click()`); await nap(400)
  check('the Windows + Space switch tells the shell', last('keyboard.own')?.own === false)
  check('the keyboards page: nothing overlaps or is cut short', !(await overlapIn('#alone .wl-kb')))
  await shot('l1-20-page-keyboards-added', '#alone')
  await js(`document.querySelector('#alone')?.remove()`)

  // ---- Files: Safely remove on a USB drive's right-click
  DRIVES = [{ letter: 'E', label: 'KINGSTON', name: 'Kingston DataTraveler 3.0 USB Device', kind: 'removable', size: 31e9, ready: true }]; EJECT_BUSY = true
  await js(`window.__files.open('this-pc')`); await until(`window.__files.state.cur?.place === 'this-pc' && !!document.querySelector('#fileswin .fw-it')`, 8000); await nap(600)
  const stick = await js(`(() => { const e = [...document.querySelectorAll('#fileswin .fw-it')].find(x => /KINGSTON/.test(x.textContent)); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
  if (stick) { await mouse('mouseMoved', stick.x, stick.y); await mouse('mousePressed', stick.x, stick.y, 'left', 1); await mouse('mouseReleased', stick.x, stick.y, 'left', 1); await nap(150); await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: stick.x, y: stick.y, button: 'right', clickCount: 1, buttons: 2 }); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: stick.x, y: stick.y, button: 'right', clickCount: 1 }); await nap(700) }
  const menu = await js(`[...document.querySelectorAll('.fw-menu .fw-mi .fw-mt')].map(x => x.textContent)`)
  check('Files: a USB drive\'s right-click starts with Safely remove, before Windows\' own entries', stick && menu?.[0] === 'Safely remove' && menu.includes('Eject') && menu.includes('Properties'), JSON.stringify(menu))
  if (SHOTS) { await nap(250); const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, 'l1-21-files-menu.png'), Buffer.from(r.result.data, 'base64')) }
  const lc = await js(`[...document.querySelectorAll('.fw-menu .fw-mi')].find(b => b.textContent.includes('Safely remove'))?.getBoundingClientRect().toJSON()`)
  if (lc) await press({ x: lc.x + lc.width / 2, y: lc.y + lc.height / 2 }); await nap(600)
  check('choosing it asks the shell to take E: out, and says plainly who is using it', last('drive.eject')?.letter === 'E' && toEngine.concat(asked).some(m => m.t === 'toast' && /In use by Notepad/.test(m.text)) || (await js(`document.body.textContent.includes('In use by Notepad')`)), JSON.stringify(asked.filter(m => m.t === 'toast').slice(-3)))
  check('a fixed drive (C:) has no Safely remove', await (async () => { const c = await js(`(() => { const e = [...document.querySelectorAll('#fileswin .fw-it')].find(x => /Local Disk/.test(x.textContent)); const r = e?.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`); if (!c) return false; await mouse('mousePressed', c.x, c.y, 'left', 1); await mouse('mouseReleased', c.x, c.y, 'left', 1); await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'right', clickCount: 1, buttons: 2 }); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'right', clickCount: 1 }); await nap(600); const m = await js(`[...document.querySelectorAll('.fw-menu .fw-mi .fw-mt')].map(x => x.textContent)`); await key('Escape', 'Escape', 27); return m.length > 0 && !m.includes('Safely remove') })())

  check('no request ever went anywhere but the stand-in shell (no real change on this PC)', asked.every(q => q.t !== 'shell.do' || typeof q.id === 'number' || /^(q|w|n|launcher:|f|tools:)\d+$/.test(q.id)))
  check('no errors on the page', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch {} E.stdin.end(); web.close(); await nap(800); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
