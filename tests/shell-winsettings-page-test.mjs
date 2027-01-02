// Windows settings (app/looks/shared/winset.js) on the real screen: the real engine (temp data) and the real page (jarvis look) in
// headless Edge with the real graphics card, muted, on a fresh profile; nothing opens on the person's screen and nothing on this PC
// is changed. A stand-in host plays the shell core's side: it answers every win.* request from a pretend PC (two screens, three
// screens, 200 installed apps with long names, updates waiting...), records each request (none ever reaches a real shell), and sends
// the core's events (keep these changes?, sizes measured, an app removed, update progress).
// Checks: the row in Settings (whole-desktop edition only), every page, each control sending the right request, "keep these display
// settings?" with its countdown and both answers, going back by itself, the uninstall and restart questions, quick settings' Display
// and Night light buttons, Less motion, a window of its own, and nothing overlapping or cut off.
//   node tests/shell-winsettings-page-test.mjs           (temp folders only)
//   node tests/shell-winsettings-page-test.mjs --shots   (also saves pictures of each page in shots\)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-winset-'))), data = path.join(tmp, 'data')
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
const PIC = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="192" height="108"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#1f4f99"/><stop offset="1" stop-color="#d97757"/></linearGradient></defs><rect width="192" height="108" fill="url(#g)"/></svg>')
const sizes = [[3840, 2160], [2560, 1440], [1920, 1080], [1680, 1050], [1280, 720]]
const screen = (i, o) => ({ id: '\\\\.\\DISPLAY' + i + '|mon' + i, number: i, name: 'Monitor ' + i, main: i === 1, builtin: false, device: '\\\\.\\DISPLAY' + i, x: 0, y: 0, width: 2560, height: 1440, hz: 144, orientation: 0, scale: 100, recommendedScale: 100, scales: [100, 125, 150, 175, 200], nativeWidth: 2560, nativeHeight: 1440, hdr: { supported: false, on: false },
  sizes: sizes.map(([w, h]) => ({ width: w, height: h, hz: w > 2560 ? [60] : [240, 144, 60], native: w === 2560 })), ...o })
const two = () => ({ test: false, topology: 'extend', nightLight: { on: false }, keep: null, screens: [screen(1, { name: 'LG ULTRAGEAR+ 27GR95QE OLED Gaming Monitor', hdr: { supported: true, on: false } }), screen(2, { name: 'Dell U2720Q', x: 2560, y: 0, width: 3840, height: 2160, hz: 60, scale: 150, recommendedScale: 150, scales: [100, 125, 150, 175, 200, 225, 250, 300], nativeWidth: 3840, nativeHeight: 2160 })] })
const three = () => ({ ...two(), screens: [...two().screens, screen(3, { name: 'Built-in screen', builtin: true, x: -1920, y: 360, width: 1920, height: 1080, hz: 60, orientation: 0 })], nightLight: { on: true } })
const LONG = 'Microsoft Visual C++ 2015-2022 Redistributable (x64) - 14.38.33135 with a very long name that goes on and on'
const appList = () => Array.from({ length: 200 }, (_, i) => ({ id: (i % 3 ? 'reg:pc64:app' : 'pkg:app') + i, name: i === 7 ? LONG : ['Steam', 'Discord', 'Blender', 'Brave', 'OBS Studio', 'Visual Studio Code', 'Spotify', 'GIMP', 'Zoom', 'Notepad++'][i % 10] + (i >= 10 ? ' ' + i : ''), publisher: i === 7 ? 'Microsoft Corporation and a very long publisher name too' : 'Publisher ' + (i % 13), version: '1.' + i + '.0', kind: i % 3 ? 'desktop' : 'store', where: i % 2 ? 'pc' : 'you', size: i % 5 ? (i + 1) * 13e6 : null, installed: i % 4 ? '2026-1' + (i % 3) + '-0' + (1 + i % 9) : null, canRemove: i !== 11 }))
const startup = () => ({ apps: [{ id: 'Run|you|Steam', name: 'Steam', entry: 'Steam', publisher: 'Valve Corporation', where: 'you', kind: 'Run', on: true, once: false, ours: false, canSwitch: true }, { id: 'Run|pc|SecurityHealth', name: 'Windows Security notification icon', publisher: 'Microsoft Corporation', where: 'pc', kind: 'Run', on: false, once: false, ours: false, canSwitch: true }, { id: 'Startup folder|you|Workstation.lnk', name: 'Workstation', where: 'you', kind: 'Startup folder', on: true, once: false, ours: true, canSwitch: false }] })
const defaults = () => ({ kinds: [{ id: 'browser', label: 'Web browser', types: [{ type: 'http', app: 'Brave', link: true }, { type: '.html', app: 'Brave', link: false }] }, { id: 'pdf', label: 'PDF files', types: [{ type: '.pdf', app: 'Microsoft Edge', link: false }] }, { id: 'zip', label: 'Zip files', types: [{ type: '.zip', app: null, link: false }] }] })
const UPD = [{ id: '11111111-1111-1111-1111-111111111111', title: '2026-12 Cumulative Update for Windows 11 Version 25H2 for x64-based Systems (KB5049999)', size: 912e6, kb: ['KB5049999'], optional: false, downloaded: false, restart: true }, { id: '22222222-2222-2222-2222-222222222222', title: 'Windows Malicious Software Removal Tool x64 - v5.131 (KB890830)', size: 71e6, optional: false, downloaded: true, restart: false }, { id: '33333333-3333-3333-3333-333333333333', title: 'NVIDIA - Display - 32.0.15.6614', size: 640e6, optional: true, downloaded: false, restart: false, driver: true }]
const upd = o => ({ test: false, status: 'available', lastCheck: new Date(Date.now() - 3600e3).toISOString(), lastInstall: new Date(Date.now() - 86400e3 * 3).toISOString(), restart: false, paused: null, updates: UPD, history: [{ title: '2026-11 Cumulative Update (KB5048888)', date: new Date(Date.now() - 86400e3 * 20).toISOString(), ok: true, result: 'installed' }], ...o })
const look = () => ({ test: false, appsDark: true, windowsDark: true, transparency: true, accent: '#0078D4', accentAuto: false, accentOnBars: false, accents: ['#FFB900', '#FF8C00', '#F7630C', '#CA5010', '#DA3B01', '#EF6950', '#D13438', '#FF4343', '#E74856', '#E81123', '#EA005E', '#C30052', '#E3008C', '#BF0077', '#C239B3', '#9A0089', '#0078D4', '#0063B1', '#8E8CD8', '#6B69D6', '#8764B8', '#744DA9', '#B146C2', '#881798'],
  wallpaper: { how: 'own', fit: 'fill', fits: ['fill', 'fit', 'stretch', 'tile', 'center', 'span'], color: '#000000', screens: [{ id: 'mon1', name: 'Monitor 1', main: true, picture: 'C:\\Windows\\Web\\Wallpaper\\Windows\\img0.jpg', exists: true }, { id: 'mon2', name: 'Monitor 2', main: false, picture: 'C:\\Pics\\a.jpg', exists: true }] } })
const pictures = () => ({ pictures: ['C:\\Windows\\Web\\Wallpaper\\Windows\\img0.jpg', 'C:\\Pics\\a.jpg', 'C:\\Pics\\b.jpg', 'C:\\Pics\\c.jpg', 'C:\\Pics\\d.jpg', 'C:\\Pics\\e.jpg'].map(p => ({ path: p, name: p.split('\\').pop(), thumb: PIC })) })
/* Network & internet, Wi-Fi, Bluetooth & devices, Power & battery (winset-net.js) */
const SSID = 'SercommAP-9781-5G'
const adapter = o => ({ id: '{A}', index: 12, name: 'Wi-Fi 2', desc: 'MediaTek Wi-Fi 7 MT7925 Wireless LAN Card', kind: 'wifi', up: true, speed: 1201e6, mac: 'DC:56:7B:2E:0A:BB', ipv4: [{ ip: '192.168.1.23', mask: '255.255.255.0' }], ipv6: ['2a00:23c7:1234:5678::1a2b'], gateway: ['192.168.1.1'], dns: ['192.168.1.1', '1.1.1.1'], dhcp: true, sent: 2.1e9, received: 38.4e9, ...o })
const netStatus = o => { const w = adapter({ ssid: SSID }); return { kind: 'wifi', internet: true, main: w, over: null, adapters: [w, adapter({ id: '{B}', index: 7, name: 'Ethernet 3', desc: 'Realtek PCIe 5GbE Family Controller', kind: 'ethernet', up: false, speed: null, mac: '04:7C:16:AA:BB:CC', ipv4: [], ipv6: [], gateway: [], dns: [], sent: 0, received: 0 }),
  adapter({ id: '{C}', index: 20, name: 'Ethernet', desc: 'LogMeIn Hamachi Virtual Ethernet Adapter', kind: 'vpn', speed: 10e9, ipv4: [{ ip: '25.1.2.3', mask: '255.0.0.0' }], ipv6: [], gateway: [], dns: [], sent: 3e6, received: 9e6 }), adapter({ id: '{D}', index: 30, name: 'vEthernet (WSL)', desc: 'Hyper-V Virtual Ethernet Adapter', kind: 'virtual', speed: 10e9, ipv4: [{ ip: '172.20.0.1', mask: '255.255.240.0' }], gateway: [], sent: 0, received: 0 })],
  airplane: false, vpn: [{ name: 'Work VPN', server: 'vpn.example.com', kind: 'windows', connected: false, canSwitch: true, forAll: false }, { name: 'LogMeIn Hamachi Virtual Ethernet Adapter', server: null, kind: 'app', connected: true, canSwitch: false, forAll: false }],
  proxy: { autoDetect: true, script: '', manual: false, server: '', bypass: '', local: false }, pc: 'DESKTOP-ALEX', ...o } }
const NETQ = o => ({ test: false, sound: null, wifi: { present: true, on: true, switchOff: false, state: 'connected', ssid: SSID, profile: SSID, signal: 88, secured: true, why: null }, net: { kind: 'wifi', internet: true }, radios: { airplane: false, airplaneFrom: 'radio-manager', wifi: 'on', bluetooth: 'on', mobile: 'none', access: 'Allowed' },
  bluetooth: { present: true, on: true, devices: [], why: null }, battery: { present: true, percent: 64, plugged: false, charging: false, minutesLeft: 212, saver: false }, power: { plan: 'Balanced', canChange: true, mode: 'balanced', effective: 'balanced' }, brightness: { screens: [] }, nightLight: { on: false }, ...o })
const NETS = () => ({ present: true, on: true, scanned: false, why: null, networks: [{ ssid: SSID, signal: 88, secured: true, security: 'personal', connected: true, known: true, profile: SSID, canJoin: true }, { ssid: 'BT-Hub-7F2A', signal: 62, secured: true, security: 'personal', connected: false, known: false, profile: null, canJoin: true },
  { ssid: 'Cafe Free WiFi', signal: 35, secured: false, security: 'open', connected: false, known: false, profile: null, canJoin: true }, { ssid: 'CorpNet', signal: 51, secured: true, security: 'enterprise', connected: false, known: false, profile: null, canJoin: false }, { ssid: 'A very long network name that goes on and on for the whole row 5G', signal: 20, secured: true, security: 'personal', connected: false, known: true, profile: 'Long one', canJoin: true }] })
const SAVED = () => ({ present: true, profiles: [{ name: SSID, ssid: SSID, auto: true, security: 'WPA2-Personal', inRange: true, connected: true, forAll: true, policy: false, canChange: true }, { name: 'Home Old', ssid: 'Home Old', auto: false, security: 'WPA2-Personal', inRange: false, connected: false, forAll: false, policy: false, canChange: true }, { name: 'Office', ssid: 'Office', auto: true, security: 'WPA2-Enterprise', inRange: false, connected: false, forAll: true, policy: true, canChange: false }] })
const PROPS = () => ({ present: true, connected: true, ssid: SSID, profile: SSID, bssid: '76:37:5f:02:a8:ed', band: '5 GHz', channel: 36, frequency: 5180, phy: 'Wi-Fi 6', standard: '802.11ax', security: 'WPA2-Personal', cipher: 'AES (CCMP)', signal: 88, rssi: -52, rx: 1201, tx: 1201, auto: true, adapter: adapter() })
const BTD = () => ({ pc: 'DESKTOP-ALEX', devices: [{ id: 'AABBCCDDEEFF', name: 'WH-1000XM5', kind: 'audio', connected: true, battery: 72, canConnect: true, le: false }, { id: 'A1B2C3D4E5F6', name: 'MX Master 3S', kind: 'input', connected: true, battery: null, canConnect: false, le: true },
  { id: '112233445566', name: 'DualSense Wireless Controller', kind: 'controller', connected: false, battery: 15, canConnect: false, le: false }, { id: '0A0B0C0D0E0F', name: 'Galaxy Buds2 Pro with a much longer name than fits', kind: 'audio', connected: false, battery: null, canConnect: true, le: false }] })
const DAY = (() => { const now = Math.floor(Date.now() / 1000), l = []; let p = 96; for (let i = 1440; i >= 0; i -= 2) { const c = i > 700 && i < 820; p = Math.max(8, Math.min(100, p + (c ? 0.9 : -0.09))); l.push([now - i * 60, Math.round(p), c ? 1 : 0]) } return l })()
const POW = o => ({ test: false, plan: 'Balanced', planId: '381b4222-f694-41f0-9685-ff5bb260df2e', balanced: true, battery: { present: true, percent: 64, plugged: false, charging: false, minutesLeft: 212, saver: false }, lid: true, screen: { ac: 600, dc: 300 }, sleep: { ac: 1800, dc: 900 }, hibernate: { ac: 0, dc: 0 },
  button: { ac: 'sleep', dc: 'sleep' }, lidAction: { ac: 'sleep', dc: 'sleep' }, saver: { at: 20, dim: true, on: false }, health: { design: 57000, full: 52440, cycles: 312 }, history: DAY, ...o })
let PC = { display: two(), look: look(), apps: { count: 200, apps: appList() }, update: upd(), quick: null, net: netStatus(), nets: NETS(), saved: SAVED(), props: PROPS(), bt: BTD(), pow: POW(), usage: { days: 30, networks: [{ name: SSID, kind: 'wifi', sent: 12e9, received: 310e9 }, { name: 'Network 2', kind: 'wired', sent: 1e9, received: 20e9 }] } }

if (true) try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = [], asked = []
  let keepN = 0
  const reply = q => {
    const d = (() => { switch (q.do) {
      case 'windows': return []
      case 'tray': return []
      case 'win.display': return PC.display
      case 'win.display.set': return q.scale !== undefined || q.hdr !== undefined ? { done: true, would: q, keep: null } : { done: true, would: q, keep: { token: 'k' + ++keepN, seconds: 15 } }
      case 'win.display.keep': return q.keep ? { kept: true } : { undone: true }
      case 'win.look': return PC.look
      case 'win.look.pictures': return pictures()
      case 'win.look.set': return { done: true, would: q }
      case 'win.look.browse': return { path: 'C:\\Users\\me\\Pictures\\Holiday by the sea.jpg', thumb: PIC }
      case 'win.apps.list': return PC.apps
      case 'win.apps.uninstall': return { started: true, would: { app: q.app } }
      case 'win.startup.list': return startup()
      case 'win.startup.set': return { done: true, where: 'you' }
      case 'win.defaults': return defaults()
      case 'win.defaults.change': return { chosen: true }
      case 'win.update': return PC.update
      case 'win.update.check': case 'win.update.install': return { started: true }
      case 'win.update.pause': return { done: true, until: new Date(Date.now() + q.days * 864e5).toISOString() }
      case 'power.do': return { dry: true, would: q.action }
      case 'win.storage': return { test: false, sense: 'on', kinds: null, drives: [{ root: 'C:\\', label: '', kind: 'fixed', total: 239e9, free: 20e9, system: true }, { root: 'D:\\', label: 'Games and a very long drive label', kind: 'fixed', total: 1e12, free: 731e9, system: false }, { root: 'E:\\', label: 'KINGSTON', kind: 'removable', total: 64e9, free: 60e9, system: false }] }
      case 'win.time': return { test: false, zone: { id: 'GMT Standard Time', name: '(UTC+00:00) Dublin, Edinburgh, Lisbon, London' }, zones: [{ id: 'GMT Standard Time', name: '(UTC+00:00) Dublin, Edinburgh, Lisbon, London' }, { id: 'Pacific Standard Time', name: '(UTC-08:00) Pacific Time (US & Canada)' }], auto: { time: true, zone: false }, hours24: false, keyboards: [{ name: 'English (United Kingdom)', layout: 'United Kingdom', default: true }, { name: 'Ukrainian (Ukraine)', layout: 'Ukrainian (Enhanced)', default: false }] }
      case 'switcher.get': return { altTab: 'ours', calm: false, watching: true }
      case 'switcher.set': return { altTab: q.altTab ?? 'ours', calm: !!q.calm }
      case 'win.input': return { test: false, pointerSpeed: 10, precision: true, swap: false, scrollLines: 3, doubleClick: 500, repeatDelay: 1, repeatRate: 31 }
      case 'win.account': return { test: false, user: 'alex', fullName: 'Alexandra Very-Long-Surname-Hyphenated', email: 'alexandra.very.long.address@outlook.com', kind: 'microsoft', admin: true, picture: null, howToChange: 'Press Ctrl + Alt + Delete and choose Change a password, or change it at account.microsoft.com.' }
      case 'win.privacy': return { test: false, kinds: [{ id: 'webcam', label: 'Camera', device: 'on', you: 'on', apps: [{ id: 'Discord', ids: ['C:#Users#a#Discord#app-1#Discord.exe', 'C:#Users#a#Discord#app-2#Discord.exe'], name: 'Discord', packaged: false, on: true, lastUsed: new Date(Date.now() - 7200e3).toISOString(), inUse: false }, { id: 'Microsoft.WindowsCamera_8wekyb3d8bbwe', name: 'Camera', packaged: true, on: true, lastUsed: null, inUse: true }] }, { id: 'microphone', label: 'Microphone', device: 'on', you: 'on', apps: [{ id: 'Zoom', name: 'Zoom Workplace with a long name for the meeting app', packaged: false, on: false, lastUsed: new Date(Date.now() - 86400e3 * 4).toISOString(), inUse: false }] }, { id: 'location', label: 'Location', device: 'off', you: 'on', apps: [{ id: 'Maps', name: 'Maps', packaged: true, on: true, lastUsed: null, inUse: false }] }] }
      case 'win.storage.set': case 'win.storage.clean': case 'win.time.set': case 'win.input.set': case 'win.privacy.set': case 'win.privacy.device': return { done: true, freed: 1e9 }
      case 'quick.state': return PC.quick ?? { test: false, sound: null, wifi: { present: false, on: false, state: 'none', why: 'no-service' }, net: { kind: 'wired', internet: true }, radios: {}, bluetooth: { present: false }, battery: { present: false }, power: {}, brightness: { screens: [] }, nightLight: { on: false } }
      case 'netset.status': return PC.net
      case 'netset.usage': return PC.usage
      case 'netset.proxy': return { done: true, proxy: { ...PC.net.proxy, ...q } }
      case 'netset.vpn': return { done: true }
      case 'netset.vpn.add': return { opened: 'rasphone.exe' }
      case 'wifi.list': return { ...PC.nets, scanned: !!q.scan }
      case 'wifi.connect': return q.profile ? { started: true, profile: q.profile } : { started: true, profile: q.ssid, isNew: true }
      case 'wifi.disconnect': return { done: true }
      case 'wifiset.saved': return PC.saved
      case 'wifiset.props': return PC.props
      case 'wifiset.auto': case 'wifiset.forget': return { done: true }
      case 'radio.set': return { started: true }
      case 'btset.devices': return PC.bt
      case 'btset.connect': case 'btset.remove': case 'btset.pair.answer': return { done: true }
      case 'btset.find': return { looking: !!q.on }
      case 'btset.pair': return { started: true }
      case 'powerset.state': return PC.pow
      case 'powerset.set': return { done: true, state: PC.pow }
      case 'powerset.plan': case 'power.mode': return { done: true }
      case 'nightlight.state': return { on: true, strength: 48, kelvin: 3956, schedule: 'off', from: '21:00', to: '07:00', how: 'gamma', level: 1, fading: false, windows: { on: true }, screens: [] }
      case 'keyboard.list': return { layouts: [{ id: '0409:00000409', tag: 'ENG', name: 'English (United States)', layout: 'US', kind: 'layout', default: true, current: true }], current: '0409:00000409', own: true, many: false }
      default: return q.do.startsWith('win.') ? { dry: true } : true
    } })()
    return { t: 'shell.re', id: q.id, ok: true, data: d }
  }
  cdpEars.add(m => { if (m.sessionId !== S) return; if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n'); else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); asked.push(q); if (q.t === 'shell.do') setTimeout(() => toPage(reply(q)), 15) } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  const until = async (f, ms = 30000) => { for (let i = 0; i < ms / 150; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  const mouse = async (type, x, y, button = 'none', clickCount = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'left' ? 1 : 0 })
  const shot = async name => { if (!SHOTS) return; await mouse('mouseMoved', 1900, 20); await nap(350); fs.mkdirSync(SHOTS, { recursive: true }); const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64')) }
  const asks = what => asked.filter(q => q.t === 'shell.do' && q.do === what), last = what => asks(what).at(-1)
  const ev = (e, data) => toPage({ t: 'shell.ev', ev: e, data })
  /* a real click in the middle of the element with this data-k (scrolled into view first) */
  const tap = async (k, root = '#winset') => { const p = await js(`(() => { const b = [...document.querySelectorAll('${root} [data-k]')].find(x => x.dataset.k === ${JSON.stringify(k)}); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`); if (!p) return false; await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, 'left', 1); await mouse('mouseReleased', p.x, p.y, 'left', 1); await nap(250); return true }
  const tapText = async (sel, t) => { const p = await js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim() === ${JSON.stringify(t)}); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`); if (!p) return false; await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, 'left', 1); await mouse('mouseReleased', p.x, p.y, 'left', 1); await nap(250); return true }
  const choose = (label, v) => js(`(() => { const s = [...document.querySelectorAll('#winset select')].find(x => x.getAttribute('aria-label') === ${JSON.stringify(label)}); if (!s) return false; s.value = ${JSON.stringify(String(v))}; s.dispatchEvent(new Event('change', { bubbles: true })); return true })()`)
  const key = async (k, code = k, vk = 0) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); await nap(150) }
  const type = async t => { for (const c of t) await cdp('Input.dispatchKeyEvent', { type: 'char', text: c }); await nap(200) }
  const text = sel => js(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? ''`)
  const page = () => js(`window.__winset?.made?.page ?? null`)
  const go = async id => { await js(`document.querySelector('#winset .ws-tab[data-page=${id}]')?.click()`); await nap(500) }
  /* layout: nothing of the page sticks out of its row or the window, and no two of these overlap */
  const cutIn = sel => js(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter(n => n.offsetParent && getComputedStyle(n).textOverflow !== 'ellipsis' && n.scrollWidth > n.clientWidth + 1).map(n => n.textContent.slice(0, 60))`)
  const overlapIn = sel => js(`(() => { const l = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(n => n.offsetParent).map(n => n.getBoundingClientRect()); for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const a = l[i], b = l[j]; if (a.width && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) return i + '/' + j } return null })()`)
  const outside = () => js(`(() => { const W = document.querySelector('#winset .ws-main').getBoundingClientRect(); return [...document.querySelectorAll('#winset .ws-main .set, #winset .ws-main .ws-app, #winset .ws-main .btn, #winset .ws-main select')].filter(n => n.offsetParent).filter(n => { const r = n.getBoundingClientRect(); return r.right > W.right + 1 || r.left < W.left - 1 }).map(n => n.textContent.slice(0, 40)) })()`)
  const tidy = async name => { const c = await cutIn('#winset .set b, #winset .set small, #winset .btn, #winset .ws-tab b, #winset h3, #winset h4'), o = await outside(); check(name + ': nothing cut off or outside the page', !c.length && !o.length, JSON.stringify({ c, o })) }
  const rows = () => js(`[...document.querySelectorAll('#winset .ws-main .set>span>b')].map(b => b.textContent)`)

  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` }); await nap(1200); E.stdin.write('{"t":"hello"}\n')
  check('the desktop page loads', await until('window.__bar3d?.on', 30000), logs.join('\n') + errs.slice(-500))
  await nap(2500)

  // ---- the Alongside edition: nothing new
  const sheetRows = () => js(`(() => { const g = document.querySelector('#gear'); if (document.querySelector('#settings').hidden) g.click(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'System')?.click(); const r = [...document.querySelectorAll('#settings .set b')].map(b => b.textContent); return r })()`)
  check('without the whole-desktop edition, Settings has no Windows settings row', !(await sheetRows()).includes('Windows settings'))
  check('and Windows settings can\'t be opened', await js(`window.__winset?.open('display')`) === false && !(await js(`!!document.querySelector('#winset')`)))
  check('and nothing asked the shell for Windows settings', !asked.some(q => q.t === 'shell.do' && /^win\./.test(q.do)))
  await key('Escape', 'Escape', 27)

  // ---- the whole-desktop edition: the row in Settings, System
  await toPage({ t: 'shell', on: true }); await nap(800)
  check('linked: Settings, System starts with Windows settings', (await sheetRows())[0] === 'Windows settings', JSON.stringify((await sheetRows()).slice(0, 3)))
  await shot('w00-settings-system-row')
  await tapText('#settings .set .btn', 'Open'); await nap(700)
  check('Open closes the sheet and opens Windows settings on Display', await js(`document.querySelector('#settings').hidden && !document.querySelector('#winset').hidden`) && await page() === 'display')
  check('its stylesheet loads only now', await js(`!!document.querySelector('link[data-winset]')`))
  check('it lists every page on the left', JSON.stringify(await js(`[...document.querySelectorAll('#winset .ws-tab b')].map(b => b.textContent)`)) === JSON.stringify(['Display', 'Night light', 'Network & internet', 'Wi-Fi', 'Bluetooth & devices', 'Power & battery', 'Personalisation', 'Apps', 'Startup apps', 'Default apps', 'Windows Update', 'Storage', 'Time and language', 'Keyboards', 'Mouse and keyboard', 'Accounts', 'Privacy', 'Get apps', 'Windows Security', 'Backup', 'Workstation']))
  check('it fills the desktop above the bar, on the screen', await js(`(() => { const r = document.querySelector('#winset').getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width > 1500 && r.height > 800 })()`))
  check('the Display page asked the shell for the screens', asks('win.display').length >= 1)

  // ---- Display, two screens
  check('two screens are drawn as they stand, side by side, not on top of each other', await js(`document.querySelectorAll('#winset .ws-screen').length`) === 2 && !(await overlapIn('#winset .ws-screen')))
  check('the main one is chosen first and says Main', await js(`document.querySelector('#winset .ws-screen[aria-pressed=true] small')?.textContent`) === 'Main')
  check('its rows: size, refresh rate, scale, which way up, HDR', JSON.stringify((await rows()).slice(0, 5)) === JSON.stringify(['Size', 'Refresh rate', 'Scale', 'Which way up', 'HDR']), JSON.stringify(await rows()))
  check('the size list marks the recommended size', /2560 × 1440 \(recommended\)/.test(await js(`[...document.querySelector('#winset select[aria-label="Size of screen 1"]').options].map(o => o.textContent).join('|')`)))
  check('the long monitor name fits (it wraps, nothing cut)', /LG ULTRAGEAR\+ 27GR95QE OLED Gaming Monitor/.test(await text('#winset .ws-main h4:nth-of-type(2)')))
  await tidy('Display, two screens'); await shot('w01-display-two-screens')
  check('picking a size asks for it', await choose('Size of screen 1', '1920x1080') && (await nap(300), last('win.display.set')?.width === 1920 && last('win.display.set').height === 1080 && last('win.display.set').screen === PC.display.screens[0].id), JSON.stringify(last('win.display.set')))
  await nap(400)
  check('then "Keep these display settings?" asks, with two answers to tap', await js(`!!document.querySelector('.ws-keep.on .dlg')`) && JSON.stringify(await js(`[...document.querySelectorAll('.ws-keep .btn')].map(b => b.textContent)`)) === '["Go back","Keep changes"]')
  check('it says it goes back by itself in 15 seconds', /in 1[45] seconds/.test(await text('.ws-keep p')), await text('.ws-keep p'))
  await nap(2100); check('and counts down', /in 1[23] seconds/.test(await text('.ws-keep p')), await text('.ws-keep p'))
  await shot('w02-keep-question')
  await tap('keep', '.ws-keep'); await nap(400)
  check('Keep changes answers keep and closes the question', last('win.display.keep')?.keep === true && last('win.display.keep').token === 'k1' && !(await js(`!!document.querySelector('.ws-keep')`)))
  await choose('Refresh rate of screen 1', 60); await nap(700)
  check('a refresh rate asks too', last('win.display.set')?.hz === 60 && await js(`!!document.querySelector('.ws-keep')`))
  await tap('undo', '.ws-keep'); await nap(400)
  check('Go back answers keep: false', last('win.display.keep')?.keep === false && last('win.display.keep').token === 'k2' && !(await js(`!!document.querySelector('.ws-keep')`)))
  await choose('Which way up is screen 1', 90); await nap(700); check('turning it asks for 90 degrees and asks to keep it', last('win.display.set')?.orientation === 90 && await js(`!!document.querySelector('.ws-keep')`))
  await ev('win.display.undone', { token: 'k3', why: 'no-answer' }); await nap(500)
  check('no answer: the shell puts it back by itself, the question closes and it says so', !(await js(`!!document.querySelector('.ws-keep')`)) && /went back/.test(await text('#toast')), await text('#toast'))
  const k0 = asks('win.display.keep').length; await ev('win.display.keep', { token: 'k9', seconds: 15 }); await nap(400)
  check('a question the shell starts by itself (another window asked) shows too', await js(`!!document.querySelector('.ws-keep')`)); await ev('win.display.kept', { token: 'k9' }); await nap(400)
  check('and closes when the shell says it was kept, sending nothing more', !(await js(`!!document.querySelector('.ws-keep')`)) && asks('win.display.keep').length === k0)
  await choose('Scale of screen 1', 125); await nap(500); check('scale is set without the question (Windows doesn\'t ask either)', last('win.display.set')?.scale === 125 && !(await js(`!!document.querySelector('.ws-keep')`)))
  await tap('screen:2'); await nap(300)
  check('tapping screen 2 shows its own settings', /Screen 2: Dell U2720Q/.test(await js(`[...document.querySelectorAll('#winset h4')].map(h => h.textContent).join('|')`)) && (await rows()).includes('Main screen'))
  check('screen 2 has no HDR row (it can\'t)', !(await rows()).includes('HDR'))
  await tap('main'); await nap(500); check('Make this the main screen asks for it (with the question)', last('win.display.set')?.main === true && last('win.display.set').screen === PC.display.screens[1].id && await js(`!!document.querySelector('.ws-keep')`)); await tap('keep', '.ws-keep')
  await tap('place:left:1'); await nap(500); check('Left of it puts screen 2 left of screen 1', last('win.display.set')?.place === 'left' && last('win.display.set').beside === PC.display.screens[0].id); await tap('keep', '.ws-keep')
  await tapText('#winset .ws-choose button b', 'Duplicate'); await nap(500); check('Duplicate asks for the screens to be used that way', last('win.display.set')?.topology === 'clone'); await tap('keep', '.ws-keep')
  await tap('screen:1'); await nap(200); await js(`[...document.querySelectorAll('#winset label.set')].find(l => l.querySelector('b').textContent === 'HDR').querySelector('input').click()`); await nap(400)
  check('the HDR switch asks for HDR on', last('win.display.set')?.hdr === true)

  // ---- three screens
  PC.display = three(); await ev('screens.changed', { why: 'added' }); await nap(800)
  check('a screen plugged in: the page reads them again and draws three, none on another', await js(`document.querySelectorAll('#winset .ws-screen').length`) === 3 && !(await overlapIn('#winset .ws-screen')))
  check('night light shows as on', /^On/.test(await js(`[...document.querySelectorAll('#winset .set')].find(s => s.querySelector('b').textContent === 'Night light')?.querySelector('small').textContent`)))
  await tidy('Display, three screens'); await shot('w03-display-three-screens')
  await tap('night'); await nap(600)
  check('Night light\'s button opens its own page (strength and when: winset-left.js)', await page() === 'nightlight' && !(await js(`document.querySelector('#winset').hidden`)))
  await js(`window.__winset.made.go('display')`); await nap(400)

  // ---- quick settings' Display button comes here
  check('quick settings\' Display link opens Display here', await js(`window.__winset.quick('display')`) === true && await page() === 'display' && !(await js(`document.querySelector('#winset').hidden`)))
  check('a page that isn\'t here (Sound) still goes to Windows', await js(`window.__winset.quick('sound')`) === false)

  // ---- Personalisation
  await go('look'); await nap(400)
  check('Personalisation asks for the colours and the pictures', asks('win.look').length >= 1 && asks('win.look.pictures').length === 1)
  check('it shows the pictures to pick, and Browse', await js(`document.querySelectorAll('#winset .ws-thumb').length`) === 7)
  check('two screens: one picture for all, or one each', JSON.stringify(await js(`[...document.querySelectorAll('#winset [data-k^="for:"]')].map(b => b.textContent)`)) === '["All screens","Screen 1","Screen 2"]')
  await tidy('Personalisation'); await shot('w04-personalisation')
  await tap('pic:b.jpg'); check('a picture is set for all screens', last('win.look.set')?.picture === 'C:\\Pics\\b.jpg' && last('win.look.set').screen === 'all', JSON.stringify(last('win.look.set')))
  await tap('for:mon2'); await tap('pic:c.jpg'); check('or for screen 2 only', last('win.look.set')?.picture === 'C:\\Pics\\c.jpg' && last('win.look.set').screen === 'mon2')
  await tap('browse'); await nap(400); check('Browse asks Windows\' picture box, then uses that picture', asks('win.look.browse').length === 1 && last('win.look.set')?.picture === 'C:\\Users\\me\\Pictures\\Holiday by the sea.jpg')
  await choose('How the picture fits', 'span'); await nap(300); check('how it fits', last('win.look.set')?.fit === 'span')
  await tap('apps:Light'); check('apps light', last('win.look.set')?.appsDark === false)
  await tap('windows:Light'); check('Windows light', last('win.look.set')?.windowsDark === false)
  await tap('transparency'); check('see-through effects off', last('win.look.set')?.transparency === false)
  await tap('accent:#E81123'); check('an accent colour', last('win.look.set')?.accent === '#E81123')
  await tap('auto'); check('accent from the picture', last('win.look.set')?.accentAuto === true)
  await tap('bars'); check('accent on title bars', last('win.look.set')?.accentOnBars === true)
  check('the chosen accent is marked', await js(`document.querySelector('#winset [data-k="accent:#0078D4"]').getAttribute('aria-pressed')`) === 'true')
  await ev('theme.changed', { what: 'colors' }); await nap(300); check('a theme change reads the colours again', asks('win.look').length >= 2)

  // ---- Apps, 200 of them
  await go('apps'); await nap(500)
  check('Apps lists all 200, with how much they use', await js(`document.querySelectorAll('#winset .ws-app').length`) === 200 && /^200 apps installed, using/.test(await text('#winset .ws-main .ws-say')))
  check('a long name and publisher are cut neatly with "…", whole in the tip', await js(`(() => { const b = [...document.querySelectorAll('#winset .ws-app b')].find(b => b.textContent.startsWith('Microsoft Visual C++')); return !!b && getComputedStyle(b).textOverflow === 'ellipsis' && b.title.length > 60 })()`))
  check('no two apps\' rows overlap, and each row\'s parts stand apart', !(await overlapIn('#winset .ws-app')) && !(await js(`[...document.querySelectorAll('#winset .ws-app')].slice(0, 30).some(r => { const [a, b, c] = [...r.children].map(n => n.getBoundingClientRect()); return a.right > b.left + 1 || b.right > c.left + 1 })`)))
  check('one that can\'t be removed says so instead of a button', await js(`document.querySelector('#winset .ws-app[data-app="reg:pc64:app11"]').textContent.includes('Can\\'t be removed')`))
  await tidy('Apps'); await shot('w05-apps-200')
  await tap('find'); await type('blender'); await nap(400)
  check('finding: typing shows only the matching apps', await js(`[...document.querySelectorAll('#winset .ws-app b')].every(b => /blender/i.test(b.textContent))`) && await js(`document.querySelectorAll('#winset .ws-app').length`) === 20)
  check('and the box keeps the keyboard while you type', await js(`document.activeElement?.dataset.k === 'find'`))
  await js(`(() => { const i = document.querySelector('#winset [data-k=find]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })) })()`); await nap(300)
  await choose('Sort apps', 'size'); await nap(300)
  check('biggest first', await js(`(() => { const s = [...document.querySelectorAll('#winset .ws-app')].slice(0, 3).map(r => r.dataset.app); return s[0] === 'reg:pc64:app199' })()`))
  await ev('win.apps.sizes', { sizes: { 'pkg:app0': 9e12 } }); await nap(300)
  check('sizes measured later fill in (and move it to the top)', await js(`document.querySelector('#winset .ws-app').dataset.app`) === 'pkg:app0')
  await choose('Sort apps', 'name'); await nap(300)
  await tap('un:reg:pc64:app1'); await nap(400)
  check('Uninstall asks first, with its two answers', await js(`!!document.querySelector('.dlg-wrap.on .dlg')`) && /^Uninstall Discord\?/.test(await text('.dlg h3')) && JSON.stringify(await js(`[...document.querySelectorAll('.dlg .btn')].map(b => b.textContent)`)) === '["Keep it","Uninstall"]')
  check('and the safe answer has the keyboard', await js(`document.activeElement?.textContent`) === 'Keep it')
  await shot('w06-uninstall-question')
  await tapText('.dlg .btn', 'Keep it'); await nap(400); check('Keep it does nothing', !asks('win.apps.uninstall').length)
  await tap('un:reg:pc64:app1'); await nap(400); await tapText('.dlg .btn', 'Uninstall'); await nap(400)
  check('Uninstall asks the shell to run its uninstaller', last('win.apps.uninstall')?.app === 'reg:pc64:app1' && /uninstaller is open/.test(await text('#toast')))
  const listed = asks('win.apps.list').length; await ev('win.apps.removed', { app: 'reg:pc64:app1', name: 'Discord', ok: true }); await nap(400)
  check('when it is gone the page says so and reads the list again', /Discord was uninstalled/.test(await text('#toast')) && asks('win.apps.list').length === listed + 1)

  // ---- Startup apps, Default apps
  await go('startup'); await nap(400)
  check('Startup apps: a switch for each, Workstation itself without one', await js(`document.querySelectorAll('#winset .ws-main input[role=switch]').length`) === 2 && (await rows()).includes('Workstation'))
  await tidy('Startup apps'); await shot('w07-startup-apps')
  await tap('st:Run|you|Steam'); check('switching Steam off asks for exactly that', last('win.startup.set')?.app === 'Run|you|Steam' && last('win.startup.set').on === false, JSON.stringify(last('win.startup.set')))
  await go('defaults'); await nap(400)
  check('Default apps: each kind with its app', JSON.stringify(await rows()) === '["Web browser","PDF files","Zip files"]' && /Nothing yet/.test(await text('#winset .ws-main')))
  await tidy('Default apps'); await shot('w08-default-apps')
  await tap('def:browser'); await nap(300); check('Change opens Windows\' own chooser for a file of that kind', last('win.defaults.change')?.type === '.html')

  // ---- Windows Update
  await go('update'); await nap(400)
  check('updates waiting: it says how many, with the big button', /2 updates are waiting/.test(await text('#winset .ws-status b')) && await js(`!!document.querySelector('#winset [data-k=install].main')`))
  check('the optional driver is listed apart, with its own button', (await rows()).includes('NVIDIA - Display - 32.0.15.6614') && await js(`!!document.querySelector('#winset [data-k="opt:33333333-3333-3333-3333-333333333333"]')`))
  await tidy('Windows Update'); await shot('w09-update-waiting')
  await tap('install'); check('Download and install asks for every update that isn\'t optional', !!last('win.update.install') && !last('win.update.install').ids)
  await ev('win.update.progress', { step: 'download', i: 1, n: 2, title: UPD[0].title }); await nap(300)
  check('progress shows what it is doing', /Downloading 1 of 2: 2026-12 Cumulative/.test(await text('#winset .ws-status')), await text('#winset .ws-status'))
  await tidy('Windows Update installing'); await shot('w10-update-installing')
  PC.update = upd({ status: 'restart', restart: true, updates: [UPD[2]] }); await ev('win.update.progress', { step: 'done', installed: 2, failed: 0, restart: true }); await ev('win.update.changed', PC.update); await nap(400)
  check('done: it says so, and asks for a restart', /Restart to finish/.test(await text('#toast')) && /Restart to finish installing/.test(await text('#winset .ws-status b')) && await js(`!!document.querySelector('#winset [data-k=restart]')`))
  await shot('w11-update-restart')
  await tap('restart'); await nap(400); check('Restart now asks first', /Restart now to finish the updates/.test(await text('.dlg h3'))); await shot('w12-restart-question')
  await tapText('.dlg .btn', 'Restart'); await nap(400); check('and then uses the power menu\'s Update and restart', last('power.do')?.action === 'update-restart')
  await choose('Pause updates for', 14); await nap(300); check('pausing for 2 weeks', last('win.update.pause')?.days === 14)
  PC.update = upd({ status: 'paused', paused: { until: new Date(Date.now() + 14 * 864e5).toISOString() }, updates: [] }); await ev('win.update.changed', PC.update); await nap(300)
  check('paused: it says until when, and offers to start again', /Updates are paused/.test(await text('#winset .ws-status b')) && await js(`!!document.querySelector('#winset [data-k=resume]')`))
  await tap('resume'); check('Start updates again', last('win.update.pause')?.days === 0)
  PC.update = upd({ status: 'up-to-date', updates: [] }); await ev('win.update.changed', PC.update); await nap(300)
  check('up to date says so', /You're up to date/.test(await text('#winset .ws-status b'))); await tap('check'); check('and Look for updates asks', !!last('win.update.check'))
  await shot('w13-update-up-to-date')

  // ---- Storage, Time and language, Mouse and keyboard, Accounts, Privacy
  await go('storage'); await nap(400)
  check('Storage: each drive with a meter, and how full', await js(`document.querySelectorAll('#winset .ws-drive .ws-bar').length`) === 3 && /nearly full/.test(await text('#winset .ws-main')))
  check('while the folders are measured it says so', /Measuring your folders/.test(await text('#winset .ws-main')))
  await ev('win.storage.kinds', { kinds: { documents: 12e9, pictures: 40e9, videos: 120e9, music: 3e9, downloads: 25e9, desktop: 1e9, temp: 2e9, bin: 6e9 } }); await nap(300)
  check('then each kind with its own meter', await js(`document.querySelectorAll('#winset .ws-main .ws-bar').length`) === 11 && /Videos · 112 GB/.test(await text('#winset .ws-main')), await text('#winset .ws-main'))
  await tidy('Storage'); await shot('w16-storage')
  await tap('sense'); check('Storage Sense off', last('win.storage.set')?.sense === false)
  await tap('bin'); await nap(300); check('Empty it asks first', /Empty the Recycle Bin/.test(await text('.dlg h3'))); await tapText('.dlg .btn', 'Keep them'); await nap(300); check('Keep them does nothing', !last('win.storage.clean'))
  await tap('bin'); await nap(300); await tapText('.dlg .btn', 'Empty it'); await nap(300); check('Empty it empties the bin', last('win.storage.clean')?.what === 'bin')
  await tap('temp'); check('temporary files', last('win.storage.clean')?.what === 'temp'); await tap('cleanup'); check('Disk Cleanup opens', last('win.storage.clean')?.what === 'cleanup')
  await go('time'); await nap(400)
  check('Time: the zone, the two "by itself" switches, 24 hours, keyboards', JSON.stringify(await rows()) === JSON.stringify(['Time zone', 'Set the time by itself', 'Set the time zone by itself', '24-hour clock', 'English (United Kingdom)', 'Ukrainian (Ukraine)']), JSON.stringify(await rows()))
  await tidy('Time and language'); await shot('w17-time')
  await choose('Time zone', 'Pacific Standard Time'); await nap(300); check('a time zone', last('win.time.set')?.zone === 'Pacific Standard Time')
  await tap('h24'); check('24 hours', last('win.time.set')?.hours24 === true); await tap('autotime'); check('the time by itself (off)', last('win.time.set')?.autoTime === false)
  await go('input'); await nap(400)
  check('Mouse and keyboard: every setting, and Alt+Tab\'s switcher last', (await rows()).length === 8 && (await rows())[7] === 'Alt+Tab', JSON.stringify(await rows()))
  await tidy('Mouse and keyboard'); await shot('w18-mouse-keyboard')
  await choose('Pointer speed', 14); await nap(300); check('pointer speed', last('win.input.set')?.pointerSpeed === 14)
  await tap('swap'); check('swap the buttons', last('win.input.set')?.swap === true); await choose('Lines to scroll', -1); await nap(300); check('a screen at a time', last('win.input.set')?.scrollLines === -1)
  await choose('Wait before a key repeats', 3); await nap(300); check('key repeat wait', last('win.input.set')?.repeatDelay === 3)
  await choose('Alt+Tab', 'windows'); await nap(300); check('Alt+Tab can be Windows\' own (the shell core keeps the choice)', last('switcher.set')?.altTab === 'windows')
  await go('account'); await nap(400)
  check('Accounts: name, kind, and how to change the password plainly', /Alexandra Very-Long-Surname-Hyphenated/.test(await text('#winset .ws-who')) && /Microsoft account · Administrator/.test(await text('#winset .ws-who small')) && /Ctrl \+ Alt \+ Delete/.test(await text('#winset .ws-main')))
  await tidy('Accounts'); await shot('w19-account')
  await go('privacy'); await nap(400)
  check('Privacy: camera, microphone, location, each app with its switch', JSON.stringify(await js(`[...document.querySelectorAll('#winset .ws-main h4')].map(h => h.textContent)`)) === '["Camera","Microphone","Location"]' && await js(`document.querySelectorAll('#winset .ws-main input[role=switch]').length`) === 7)
  check('an app using it now says so', /Using it now/.test(await text('#winset .ws-main')))
  check('location off for the whole PC: its apps can\'t be switched, and it offers to allow again', await js(`!!document.querySelector('#winset [data-k="dev:location"]') && document.querySelector('#winset [data-k="app:location:Maps"]').disabled`))
  await tidy('Privacy'); await shot('w20-privacy')
  await tap('app:webcam:Discord'); await nap(400); check('switching Discord\'s camera off switches every Discord entry', asks('win.privacy.set').filter(q => q.app?.includes('Discord')).length === 2 && asks('win.privacy.set').every(q => q.on === false))
  await tap('you:microphone'); check('the microphone for every app', last('win.privacy.set')?.kind === 'microphone' && last('win.privacy.set').app === undefined && last('win.privacy.set').on === false)
  await tap('dev:location'); check('allowing location for the whole PC again', last('win.privacy.device')?.kind === 'location' && last('win.privacy.device').on === true)
  // ---- weight (refinement pass 3): a switch's knob on a spring, the page light gliding, pages arriving, the countdown ring, and
  // nothing still moving once it has all settled
  const wsRunning = () => js(`document.querySelector('#winset').getAnimations({ subtree: true }).filter(a => a.playState === 'running').map(a => a.id || a.animationName || a.transitionProperty || '?')`)
  await nap(1500)
  { const k = await js(`(() => { const i = document.querySelector('#winset [data-k="app:microphone:Zoom"]'); if (!i) return null; const was = i.checked; i.click(); const a = i.getAnimations({ subtree: true }).find(a => a.id === 'w:knob'); if (!a) return { was, none: true }; const f = a.effect.getKeyframes(), xs = f.map(x => +/translateX\\(([-\\d.]+)px/.exec(x.transform)[1]), sx = f.map(x => +/scale\\(([\\d.]+)/.exec(x.transform)[1]); return { was, ms: a.effect.getTiming().duration, end: xs.at(-1), max: Math.max(...xs), stretch: Math.max(...sx), squash: Math.min(...sx), pseudo: a.effect.pseudoElement } })()`)
    check('weight: a switch\'s knob travels on a spring: it overshoots its end a little and settles there', k && !k.none && k.was === false && k.end === 20 && k.max > 20.5 && k.max < 24 && k.ms > 250 && k.ms < 1200 && k.pseudo === '::after', JSON.stringify(k))
    check('weight: the knob stretches as it travels and squashes as it brakes', k && k.stretch > 1.15 && k.squash < .97, JSON.stringify(k))
    await nap(1600); const r = await wsRunning(); check('weight: once it has settled nothing in Windows settings is moving', !r.length, JSON.stringify(r)) }
  { const t = await js(`(() => { const want = document.querySelector('#winset .ws-tab[data-page=time]'); want.click(); const g = document.querySelector('#winset .ws-glide'), a = document.querySelector('#winset .ws-main').getAnimations().find(a => a.id === 'w:page'); const now = document.querySelector('#winset .ws-tab[aria-current=page]'); return { from: a ? a.effect.getKeyframes()[0].transform : null, ms: a?.effect.getTiming().duration, h: now.offsetHeight, top: now.offsetTop, page: now.dataset.page } })()`)
    await nap(90); const mid = await js(`(() => { const g = document.querySelector('#winset .ws-glide'); return { y: +/translate\\([^,]+,\\s*([-\\d.]+)px/.exec(g.style.transform)[1], h: parseFloat(g.style.height) } })()`)
    await nap(1100); const end = await js(`(() => { const g = document.querySelector('#winset .ws-glide'); return { y: +/translate\\([^,]+,\\s*([-\\d.]+)px/.exec(g.style.transform)[1], h: parseFloat(g.style.height), s: g.style.cssText } })()`)
    await nap(300); const later = await js(`document.querySelector('#winset .ws-glide').style.cssText`)
    check('weight: a page further up the list comes in from the left, on a spring', t.from === 'translateX(-46px)' && t.ms > 300, JSON.stringify(t))
    check('weight: the page light glides there, stretching on the way (its far edge leads)', mid.y > t.top + 2 && mid.h > t.h + 4, JSON.stringify({ t, mid }))
    check('weight: and lands exactly on the page, then stops (nothing redrawn while it rests)', Math.abs(end.y - t.top) < .5 && Math.abs(end.h - t.h) < .5 && later === end.s, JSON.stringify({ t, end, later }))
    await go('privacy'); await nap(200); const back = await js(`document.querySelector('#winset .ws-main').getAnimations().find(a => a.id === 'w:page')?.effect.getKeyframes()[0].transform ?? null`)
    check('weight: one further down comes in from the right', back === null || back === 'translateX(46px)', back) }
  { await ev('win.display.keep', { token: 'k88', seconds: 7 }); await nap(350)
    const a = await js(`(() => { const c = document.querySelector('.ws-keep .ws-k1'), a = c?.getAnimations().find(a => a.id === 'w:drain'); return a ? { ms: a.effect.getTiming().duration, off: parseFloat(getComputedStyle(c).strokeDashoffset) } : null })()`)
    await nap(700); const b = await js(`parseFloat(getComputedStyle(document.querySelector('.ws-keep .ws-k1')).strokeDashoffset)`)
    check('weight: the countdown ring drains smoothly over the whole time (one animation)', a && a.ms === 7000 && b > a.off + 10 && b < 132, JSON.stringify({ a, b }))
    const popped = await until(`document.querySelector('.ws-keep .ws-kn')?.getAnimations().some(a => a.id === 'w:pop')`, 1500)
    check('weight: its number pops as each second goes', !!popped && /^\d$/.test(await text('.ws-keep .ws-kn')))
    await until(`document.querySelector('.ws-keep.late')`, 3000); check('weight: the last five seconds turn the ring amber', await js(`!!document.querySelector('.ws-keep.late') && +document.querySelector('.ws-keep .ws-kn').textContent <= 5`))
    await shot('w02b-keep-last-seconds'); await ev('win.display.kept', { token: 'k88' }); await nap(400) }
  { const ms = await js(`(async () => { const ids = ['display', 'look', 'startup', 'defaults', 'time', 'input', 'account', 'privacy'], t = []; for (let r = 0; r < 3; r++) for (const id of ids) { const t0 = performance.now(); document.querySelector('#winset .ws-tab[data-page=' + id + ']').click(); await new Promise(ok => { const w = () => document.querySelector('#winset .ws-main .set, #winset .ws-main .ws-who, #winset .ws-main .ws-preview, #winset .ws-main .ws-map') ? requestAnimationFrame(() => ok()) : requestAnimationFrame(w); w() }); t.push(performance.now() - t0) } t.sort((a, b) => a - b); return { med: +t[t.length >> 1].toFixed(1), worst: +t.at(-1).toFixed(1) } })()`)
    console.log('note  Windows settings: a page change shows the new page\'s rows on screen in ' + ms.med + ' ms (median, worst ' + ms.worst + ' ms; Windows answering from a stand-in in 15 ms)')
    check('weight: a page change is on screen within 60 ms even with its motion', ms.med < 60, JSON.stringify(ms)); await go('privacy'); await nap(600) }
  // ---- Network & internet, Wi-Fi, Bluetooth & devices, Power & battery (winset-net.js), on a laptop with Wi-Fi, Bluetooth and a battery
  PC.quick = NETQ()
  const running = () => js(`document.querySelector('#winset').getAnimations({ subtree: true }).filter(a => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).map(a => a.id || a.animationName || '?')`)
  const looping = () => js(`document.querySelector('#winset').getAnimations({ subtree: true }).filter(a => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity).map(a => a.animationName || a.id || '?')`)
  const swIn = k => js(`document.querySelector('#winset [data-k="${k}"]')?.checked ?? null`)
  const heroB = () => text('#winset .wn-hero .wn-words>b'), heroS = () => text('#winset .wn-hero .wn-words>small')
  /* Network & internet */
  const n0 = asks('netset.usage').length; await go('network'); await nap(500)
  check('Network & internet: it asks for the connection, quick settings\' live state and the data used', asks('netset.status').length >= 1 && asks('netset.usage').length === n0 + 1 && !!last('quick.state'))
  check('the card says how things stand: connected to the internet, over Wi-Fi, which network, how fast', await heroB() === 'Connected to the internet' && /Wi-Fi · SercommAP-9781-5G · 1\.2 Gbit\/s/.test(await heroS()), await heroS())
  check('the line from this PC to the internet is lit all the way', await js(`document.querySelectorAll('#winset .wn-path .lit').length`) === 5)
  check('with the IP address, the router and DNS', /192\.168\.1\.23/.test(await text('#winset .wn-hero .wn-facts')) && /192\.168\.1\.1/.test(await text('#winset .wn-hero .wn-facts')) && /1\.1\.1\.1/.test(await text('#winset .wn-hero .wn-facts')))
  check('airplane mode, Wi-Fi and Bluetooth each have a switch', await swIn('air') === false && await swIn('air-wifi') === true && await swIn('air-bt') === true)
  check('adapters: Wi-Fi, Ethernet and the VPN app\'s, the virtual one folded away', JSON.stringify(await js(`[...document.querySelectorAll('#winset .wn-adname b')].map(b => b.textContent)`)) === '["Wi-Fi 2","Ethernet 3","Ethernet"]' && /Show 1 virtual adapter/.test(await text('#winset [data-k=virt]')))
  check('the one in use says so; the unplugged one says not connected', /In use/.test(await text('#winset .wn-ad[data-row="ad:Wi-Fi 2"]')) && /Not connected/.test(await text('#winset .wn-ad[data-row="ad:Ethernet 3"]')))
  check('data used: the last 30 days from Windows, a bar each', await js(`document.querySelectorAll('#winset .wn-usage .wn-use').length`) === 2 && /300 GB/.test(await text('#winset .wn-usage')), await text('#winset .wn-usage'))
  check('VPN: Windows\' own one with Connect, the app\'s one says its app switches it', await js(`document.querySelector('#winset [data-k="vpn:Work VPN"]')?.textContent === 'Connect'`) && /Its app switches it/.test(await text('#winset .ws-main')))
  await tidy('Network & internet'); await shot('n01-network')
  await nap(1500); { const a = await running(), b = await looping(); check('weight: once the page has arrived nothing on it moves', !a.length && !b.length, JSON.stringify([a, b])) }
  await tap('ad:Wi-Fi 2'); await nap(30)
  check('an adapter opens on a spring', await js(`!!document.querySelector('#winset .wn-ad.open .wn-more')?.getAnimations().some(a => a.id === 'w:unfold')`))
  await nap(500); check('with every detail', /DC:56:7B:2E:0A:BB/.test(await text('#winset .wn-ad.open')) && /The router \(DHCP\)/.test(await text('#winset .wn-ad.open')) && /GB/.test(await text('#winset .wn-ad.open')), await text('#winset .wn-ad.open'))
  await tap('virt'); check('the virtual ones show when asked', await js(`document.querySelectorAll('#winset .wn-ad').length`) === 4)
  await tap('air'); check('airplane mode on asks quick settings\' radio switch', last('radio.set')?.kind === 'airplane' && last('radio.set').on === true)
  await tap('air-wifi'); check('and Wi-Fi off', last('radio.set')?.kind === 'wifi' && last('radio.set').on === false)
  await ev('quick.changed', { what: 'radios', radios: { ...PC.quick.radios, airplane: true, wifi: 'off', bluetooth: 'off' } }); await nap(300)
  check('the switches follow what Windows says after', await swIn('air') === true && await swIn('air-wifi') === false && await swIn('air-bt') === false)
  PC.quick = NETQ(); await ev('quick.changed', { what: 'radios', radios: NETQ().radios }); await nap(200)
  await tap('px-auto'); check('proxy: finding settings by itself can be switched off', last('netset.proxy')?.autoDetect === false)
  await nap(300); await tap('px-use-manual'); await nap(250)
  check('"Use a proxy server" opens its form, with the address box ready', await js(`document.activeElement?.dataset.k === 'px-server'`))
  const np = asks('netset.proxy').length; await tap('px-save'); check('saving with no address asks nothing (the box shakes)', asks('netset.proxy').length === np)
  await tap('px-server'); await type('proxy.example:8080'); await tap('px-bypass'); await type('*.local'); await tap('px-local'); await tap('px-save'); await nap(200)
  check('and with one, it sets exactly that', last('netset.proxy')?.manual === true && last('netset.proxy').server === 'proxy.example:8080' && last('netset.proxy').bypass === '*.local' && last('netset.proxy').local === true, JSON.stringify(last('netset.proxy')))
  await shot('n02-network-details-proxy')
  await tap('vpn:Work VPN'); await nap(300); check('Connect joins the VPN', last('netset.vpn')?.name === 'Work VPN' && last('netset.vpn').on === true)
  await tap('vpn-add'); check('Add a VPN opens Windows\' own dialog', asks('netset.vpn.add').length === 1)
  PC.net = netStatus({ internet: false }); await js(`window.__winset.made.load('network')`); await nap(400)
  check('no internet: it says so plainly, in amber, with what to try', await heroB() === 'Connected, with no internet' && await js(`document.querySelector('#winset .wn-hero').classList.contains('need')`) && /Unplugging the router/.test(await text('#winset .ws-main')) && await js(`document.querySelectorAll('#winset .wn-path .lit').length`) === 3)
  await js(`document.querySelector('#winset .ws-main').scrollTop = 0`); await shot('n03-network-no-internet')
  PC.net = netStatus({ kind: 'none', internet: false, main: null, adapters: netStatus().adapters.map(a => ({ ...a, up: false })) }); await js(`window.__winset.made.load('network')`); await nap(400)
  check('nothing connected: "Not connected", only this PC lit', await heroB() === 'Not connected' && await js(`document.querySelectorAll('#winset .wn-path .lit').length`) === 1)
  await js(`document.querySelector('#winset .ws-main').scrollTop = 0`); await tidy('Network & internet, offline'); await shot('n04-network-offline'); PC.net = netStatus()

  /* Wi-Fi */
  const w0 = asks('wifi.list').length; await go('wifi'); await nap(500)
  check('arriving, the list shows at once and a new look starts by itself', asks('wifi.list').slice(w0).some(q => q.scan === true) && /Looking…/.test(await text('#winset [data-k=scan]')), JSON.stringify(asks('wifi.list').slice(w0)))
  await ev('quick.changed', { what: 'wifi', wifi: PC.quick.wifi, event: 'scanned' }); await nap(300)
  check('Wi-Fi: it asks for the networks, the saved ones and the connection\'s details', asks('wifi.list').length >= 1 && asks('wifiset.saved').length >= 1 && asks('wifiset.props').length >= 1)
  check('the card names the network you are on, its band, standard, speed and signal', await heroB() === SSID && /5 GHz · Wi-Fi 6 · 1201 Mbit\/s · 88% signal/.test(await heroS()), await heroS())
  check('networks around you, the one you are on first, each with its security', JSON.stringify(await js(`[...document.querySelectorAll('#winset .wn-netname b')].map(b => b.textContent)`)) === JSON.stringify(NETS().networks.map(n => n.ssid)) && /Connected/.test(await text('#winset .wn-net.on')) && /Work or school sign-in/.test(await text('#winset .wn-net[data-row="net:CorpNet"]')))
  check('a long network name is cut neatly with "…", whole in its tip', await js(`(() => { const b = [...document.querySelectorAll('#winset .wn-netname b')].find(b => b.textContent.startsWith('A very long')); return !!b && getComputedStyle(b).textOverflow === 'ellipsis' && getComputedStyle(b).whiteSpace === 'nowrap' && b.title === b.textContent })()`))
  check('this connection\'s details: band, channel, standard, speed, signal in dBm', /5 GHz/.test(await text('#winset .wn-propgrid')) && /Wi-Fi 6 \(802\.11ax\)/.test(await text('#winset .wn-propgrid')) && /-52 dBm/.test(await text('#winset .wn-propgrid')) && /↓ 1201/.test(await text('#winset .wn-propgrid')))
  check('saved networks, each with its own "automatically" switch; one set by an organisation can\'t be forgotten', await js(`document.querySelectorAll('#winset .wn-save').length`) === 3 && await swIn('auto:Home Old') === false && !(await js(`!!document.querySelector('#winset [data-k="forget:Office"]')`)))
  await tidy('Wi-Fi'); await shot('n05-wifi')
  await tap('net:BT-Hub-7F2A'); await nap(40)
  check('a new network opens on a spring', await js(`!!document.querySelector('#winset .wn-net.open .wn-more')?.getAnimations().some(a => a.id === 'w:unfold')`))
  await nap(300); check('with its password box ready to type', await js(`document.activeElement?.dataset.k === 'pw' && document.activeElement.type === 'password'`))
  const nc = asks('wifi.connect').length; await tap('join'); await nap(200)
  check('Connect with no password asks nothing, and says what is missing', asks('wifi.connect').length === nc && /Type the network's password first/.test(await text('#winset .wn-net.open')))
  await tap('pw'); await type('short'); await tap('join'); check('a password under 8 characters is caught before Windows is asked', asks('wifi.connect').length === nc && /at least 8 characters/.test(await text('#winset .wn-net.open')))
  await js(`(() => { const i = document.querySelector('#winset [data-k=pw]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await tap('pw'); await type('hunter2222'); await tap('eye'); check('the eye shows what was typed', await js(`document.querySelector('#winset [data-k=pw]').type === 'text' && document.querySelector('#winset [data-k=pw]').value === 'hunter2222'`))
  await tap('join'); await nap(200)
  check('Connect joins with the password', last('wifi.connect')?.ssid === 'BT-Hub-7F2A' && last('wifi.connect').password === 'hunter2222' && /Connecting…/.test(await text('#winset .wn-net.open')), JSON.stringify(last('wifi.connect')))
  await shot('n06-wifi-joining')
  await ev('quick.changed', { what: 'wifi', wifi: PC.quick.wifi, event: 'failed', profile: 'BT-Hub-7F2A', reason: 'The network key is wrong', wrongPassword: true, forgot: true }); await nap(300)
  check('a wrong password: it says so and stays open to try again', /That password isn't right/.test(await text('#winset .wn-net.open')) && await js(`document.querySelector('#winset .wn-net.open [data-k=join]')?.disabled === false`))
  await shot('n07-wifi-wrong-password')
  await tap('join-auto'); await tap('join'); await nap(200); const nl = asks('wifi.list').length
  await ev('quick.changed', { what: 'wifi', wifi: PC.quick.wifi, event: 'connected', profile: 'BT-Hub-7F2A' }); await nap(400)
  check('joined: it says so, reads the networks again, and (asked) keeps it from joining by itself', /Connected to BT-Hub-7F2A/.test(await text('#toast')) && asks('wifi.list').length > nl && last('wifiset.auto')?.profile === 'BT-Hub-7F2A' && last('wifiset.auto').on === false)
  await tap('net:Cafe Free WiFi'); await nap(350)
  check('an open network: no password box, a plain note that others may see', !(await js(`!!document.querySelector('#winset [data-k=pw]')`)) && /others on it may see/.test(await text('#winset .wn-net.open')))
  await tap('join'); check('and Connect joins it with no password', last('wifi.connect')?.ssid === 'Cafe Free WiFi' && !('password' in last('wifi.connect')))
  await ev('quick.changed', { what: 'wifi', wifi: PC.quick.wifi, event: 'connected', profile: 'Cafe Free WiFi' }); await nap(300)
  await tap('net:CorpNet'); await nap(350)
  check('a work or school network says plainly it can\'t be joined here yet, with no Connect', /can't be joined from here yet/.test(await text('#winset .wn-net.open')) && !(await js(`!!document.querySelector('#winset .wn-net.open [data-k=join]')`)))
  await tap('net:A very long network name that goes on and on for the whole row 5G'); await nap(300); await tap('join'); check('a saved network joins by its profile, with no password', last('wifi.connect')?.profile === 'Long one')
  await ev('quick.changed', { what: 'wifi', wifi: PC.quick.wifi, event: 'connected', profile: 'Long one' }); await nap(300)
  await tap('net:' + SSID); await nap(300); await tap('disconnect'); await nap(200); check('the one you are on can be disconnected', asks('wifi.disconnect').length === 1)
  await nap(300); await tap('auto-now'); check('"connect automatically" for this network', last('wifiset.auto')?.profile === SSID && last('wifiset.auto').on === false)
  await nap(300); await tap('auto:Home Old'); check('and for a saved one', last('wifiset.auto')?.profile === 'Home Old' && last('wifiset.auto').on === true)
  await nap(300); await tap('forget:Home Old'); await nap(300); check('Forget asks first', /Forget Home Old\?/.test(await text('.dlg h3'))); await tapText('.dlg .btn', 'Keep it'); await nap(300); check('Keep it does nothing', !asks('wifiset.forget').length)
  await tap('forget:Home Old'); await nap(300); await tapText('.dlg .btn', 'Forget'); await nap(400); check('Forget forgets it', last('wifiset.forget')?.profile === 'Home Old' && /Home Old was forgotten/.test(await text('#toast')))
  await shot('n08-wifi-details-saved')
  /* looking again: the list is asked for with scan, and read again when Windows says it has looked */
  const sc = asks('wifi.list').length; await tap('scan'); await nap(100)
  check('Look again asks Windows to look, and shows it is looking', last('wifi.list')?.scan === true && /Looking…/.test(await text('#winset [data-k=scan]')) && await js(`document.querySelector('#winset [data-k=scan]').disabled`))
  PC.nets = { ...NETS(), networks: [...NETS().networks, { ssid: 'Neighbour 2.4', signal: 12, secured: true, security: 'personal', connected: false, known: false, profile: null, canJoin: true }] }
  await nap(900)
  check('while it looks, a network Windows has found already shows (before Windows says it is done)', /Neighbour 2\.4/.test(await text('#winset .wn-nets')) && /Looking…/.test(await text('#winset [data-k=scan]')) && asks('wifi.list').length >= sc + 2)
  { const ms = await js(`window.__wnFirstNew`); console.log('note  Wi-Fi: a network found mid-look shows ' + (ms == null ? '?' : ms.toFixed(0)) + ' ms after Look again (the list is read every 500 ms while Windows looks)') }
  await ev('quick.changed', { what: 'wifi', wifi: PC.quick.wifi, event: 'scanned' }); await nap(300)
  check('when Windows has looked, it reads the list once more and stops looking', /Neighbour 2\.4/.test(await text('#winset .wn-nets')) && /Look again/.test(await text('#winset [data-k=scan]')))
  { const n = asks('wifi.list').length; await nap(1200); check('and then reads nothing more', asks('wifi.list').length === n) }
  PC.nets = NETS()
  PC.quick = NETQ({ wifi: { ...NETQ().wifi, on: false, state: 'disconnected', ssid: null, signal: null } }); PC.props = { present: true, connected: false }; await js(`window.__winset.made.load('wifi')`); await nap(400)
  check('Wi-Fi off: it says so, with its switch, and no list', await heroB() === 'Wi-Fi is off' && await swIn('wifi-on') === false && !(await js(`!!document.querySelector('#winset .wn-nets')`)))
  await tidy('Wi-Fi off'); await shot('n09-wifi-off')
  await tap('wifi-on'); check('its switch turns Wi-Fi on', last('radio.set')?.kind === 'wifi' && last('radio.set').on === true)
  PC.quick = NETQ({ wifi: { present: false, on: false, state: 'none', why: 'no-service' }, net: { kind: 'wired', internet: true } }); PC.nets = { present: false, on: false, networks: [], why: 'no-service' }; await js(`window.__winset.made.load('wifi')`); await nap(400)
  check('no Wi-Fi in this PC: it says so, and offers the network page', await heroB() === 'This PC has no Wi-Fi' && /wired network/.test(await heroS()) && await js(`!!document.querySelector('#winset [data-k=to-net]')`))
  await shot('n10-wifi-none')
  PC.quick = NETQ(); PC.nets = { ...NETS(), networks: [], why: 'location' }; await js(`window.__winset.made.load('wifi')`); await nap(400)
  check('Windows needs location to name networks: it says so, with the way to Privacy', /needs location/.test(await text('#winset .wn-warn')))
  await tap('to-privacy'); await nap(400); check('which goes to the Privacy page', await page() === 'privacy')
  PC.nets = NETS(); PC.props = PROPS()

  /* Bluetooth & devices */
  await go('bluetooth'); await nap(100)
  check('the battery rings fill round as the page arrives', await js(`[...document.querySelectorAll('#winset .wn-r1')].some(c => c.getAnimations().some(a => a.id === 'w:ring'))`))
  await nap(600)
  check('Bluetooth: on, how many are connected', await heroB() === 'Bluetooth is on' && /2 devices are connected/.test(await heroS()) && await swIn('bt-on') === true)
  check('every paired device as a tile: connected ones first', JSON.stringify(await js(`[...document.querySelectorAll('#winset .wn-devname')].map(b => b.textContent)`)) === JSON.stringify(BTD().devices.map(d => d.name)))
  check('battery where Windows knows it, as a ring; a low one in amber', JSON.stringify(await js(`[...document.querySelectorAll('#winset .wn-batt-ring b')].map(b => b.textContent)`)) === '["72","15"]' && await js(`document.querySelectorAll('#winset .wn-batt-ring.low').length`) === 1)
  check('Connect and Disconnect only for headphones and speakers; Remove for all', await js(`!!document.querySelector('#winset [data-k="dis:AABBCCDDEEFF"]') && !!document.querySelector('#winset [data-k="con:0A0B0C0D0E0F"]') && !document.querySelector('#winset [data-k="con:112233445566"]') && document.querySelectorAll('#winset [data-k^="rm:"]').length === 4`))
  await tidy('Bluetooth & devices'); await shot('n11-bluetooth')
  check('the nav list scrolls instead of squeezing its pages (every page\'s line shows whole)', await js(`[...document.querySelectorAll('#winset .ws-tab')].every(t => t.scrollHeight <= t.clientHeight + 1 && t.offsetHeight > 44)`))
  await tap('dis:AABBCCDDEEFF'); await nap(200); check('Disconnect the headphones', last('btset.connect')?.device === 'AABBCCDDEEFF' && last('btset.connect').on === false)
  await nap(1600); await tap('con:0A0B0C0D0E0F'); await nap(200); check('Connect the buds', last('btset.connect')?.device === '0A0B0C0D0E0F' && last('btset.connect').on === true)
  await nap(1600); await tap('rm:112233445566'); await nap(300); check('Remove asks first', /Remove DualSense Wireless Controller\?/.test(await text('.dlg h3'))); await tapText('.dlg .btn', 'Remove'); await nap(400)
  check('and removes it', last('btset.remove')?.device === '112233445566' && /was removed/.test(await text('#toast')), JSON.stringify([last('btset.remove'), await text('#toast')]))
  await tap('add'); await nap(300)
  check('Add device starts looking, with the radar sweeping', last('btset.find')?.on === true && await js(`!!document.querySelector('#winset .wn-radar.on')`) && /Looking for devices/.test(await text('#winset .wn-add')))
  await ev('btset.found', { id: 'BT#dev1', address: 'C0FFEE123456', name: 'JBL Flip 6', kind: 'audio', le: false, canPair: true }); await ev('btset.found', { id: 'BT#dev2', address: 'C0FFEE654321', name: 'Old Keyboard', kind: 'input', le: false, canPair: true }); await nap(300)
  check('devices found drop into the list', JSON.stringify(await js(`[...document.querySelectorAll('#winset .wn-find b')].map(b => b.textContent)`)) === '["JBL Flip 6","Old Keyboard"]')
  await tap('pair:BT#dev1'); await nap(200); check('Pair asks for that one', last('btset.pair')?.device === 'BT#dev1' && /Pairing…/.test(await text('#winset .wn-find[data-row="f:BT#dev1"]')))
  await ev('btset.pair', { id: 'BT#dev1', name: 'JBL Flip 6', step: 'pin-match', pin: '482913' }); await nap(300)
  check('a PIN to compare shows big, with Yes and No', /482913/.test(await text('#winset .wn-pin')) && await js(`!!document.querySelector('#winset [data-k="yes:BT#dev1"]')`))
  await shot('n12-bluetooth-pin')
  await tap('yes:BT#dev1'); check('Yes says it matches', last('btset.pair.answer')?.device === 'BT#dev1' && last('btset.pair.answer').accept === true)
  await ev('btset.pair', { id: 'BT#dev1', name: 'JBL Flip 6', step: 'done' }); await nap(300); check('paired: it says so', /JBL Flip 6 is paired/.test(await text('#toast')) && /Paired/.test(await text('#winset .wn-find[data-row="f:BT#dev1"]')))
  await tap('pair:BT#dev2'); await ev('btset.pair', { id: 'BT#dev2', name: 'Old Keyboard', step: 'pin-enter' }); await nap(300)
  check('a PIN to type: the box is ready', await js(`document.activeElement?.dataset.k === 'pin:BT#dev2'`))
  await type('0000'); await tap('pin-ok:BT#dev2'); check('and Pair sends it', last('btset.pair.answer')?.device === 'BT#dev2' && last('btset.pair.answer').pin === '0000')
  await ev('btset.pair', { id: 'BT#dev2', name: 'Old Keyboard', step: 'failed', why: 'The PIN didn\'t match.' }); await nap(300)
  check('it didn\'t pair: it says why, with Try again', /The PIN didn't match/.test(await text('#winset .wn-find[data-row="f:BT#dev2"]')) && await js(`!!document.querySelector('#winset [data-k="again:BT#dev2"]')`))
  await tap('add'); check('Stop looking stops', last('btset.find')?.on === false)
  await tap('add'); await nap(200); await go('power'); await nap(700); check('leaving the page stops the looking (it makes headphones stutter)', last('btset.find')?.on === false)
  await go('bluetooth'); await nap(300)
  PC.quick = NETQ({ bluetooth: { present: true, on: false, devices: null } }); await js(`window.__winset.made.load('bluetooth')`); await nap(400)
  check('Bluetooth off: it says so, with its switch', await heroB() === 'Bluetooth is off' && await swIn('bt-on') === false && !(await js(`!!document.querySelector('#winset .wn-devs')`)))
  await tap('bt-on'); check('which turns it on', last('radio.set')?.kind === 'bluetooth' && last('radio.set').on === true); await shot('n13-bluetooth-off')
  PC.quick = NETQ({ bluetooth: { present: false, on: false } }); await js(`window.__winset.made.load('bluetooth')`); await nap(400)
  check('no Bluetooth in this PC: it says so', await heroB() === 'This PC has no Bluetooth')
  PC.quick = NETQ()

  /* Power & battery */
  await go('power'); await nap(60)
  check('the battery fills as the page arrives', await js(`!!document.querySelector('#winset .wn-fill')?.getAnimations().some(a => a.id === 'w:fill')`))
  await nap(700)
  check('Power & battery: the battery, how long is left, and its health', await js(`document.querySelector('#winset .wn-pct')?.textContent`) === '64%' && /About 3 h 32 min left/.test(await heroS()) && /holds 92% of the charge/.test(await text('#winset .wn-hero')) && /312 charge cycles/.test(await text('#winset .wn-hero')), await text('#winset .wn-hero'))
  check('the last 24 hours as a graph, with its charging time marked', await js(`!!document.querySelector('#winset .wn-graph path.wn-gline') && document.querySelectorAll('#winset .wn-graph .wn-gc').length > 10`))
  check('power mode: three to tap, Balanced chosen', await js(`document.querySelectorAll('#winset .wn-modes button').length`) === 3 && await js(`document.querySelector('#winset [data-k="mode:balanced"]').getAttribute('aria-pressed')`) === 'true')
  check('screen, sleep, hibernate, the power button and the lid, plugged in and on battery each', (await rows()).filter(r => /^(Turn the screen off after|Put the PC to sleep after|Hibernate after|When I press the power button|When I close the lid)$/.test(r)).length === 5 && await js(`document.querySelectorAll('#winset .wn-pair select').length`) === 10, JSON.stringify(await rows()))
  check('battery saver: when it turns on, and dimming', await js(`!!document.querySelector('#winset select[aria-label="Turn battery saver on at"]')`) && await swIn('dim') === true)
  await tidy('Power & battery'); await shot('n14-power-battery')
  await tap('mode:performance'); await nap(300); check('a power mode is set through quick settings\' own request', last('power.mode')?.mode === 'performance')
  await choose('Turn the screen off after, plugged in', 900); await nap(300); check('the screen goes off after 15 minutes plugged in', last('powerset.set')?.screenAc === 900)
  await choose('Put the PC to sleep after, on battery', 0); await nap(300); check('never sleep on battery', last('powerset.set')?.sleepDc === 0)
  await choose('When I press the power button, plugged in', 'shutdown'); await nap(300); check('the power button shuts down', last('powerset.set')?.buttonAc === 'shutdown')
  check('"turn off the screen" isn\'t offered for the power button (Windows doesn\'t either)', !(await js(`[...document.querySelector('#winset select[aria-label="When I press the power button, plugged in"]').options].some(o => o.value === 'display')`)))
  await choose('Turn battery saver on at', 30); await nap(300); check('battery saver at 30%', last('powerset.set')?.saverAt === 30)
  await tap('dim'); check('and not dimming the screen', last('powerset.set')?.saverDim === false)
  PC.quick = NETQ({ battery: { present: false }, power: { plan: 'High performance', canChange: false, mode: 'other' } }); PC.pow = POW({ battery: { present: false }, lid: false, lidAction: null, hibernate: null, saver: { at: 20, dim: false }, health: null, history: [], plan: 'High performance', balanced: false })
  await js(`window.__winset.made.load('power')`); await nap(500)
  check('a desktop PC: "Plugged in", no battery section, one choice per row', await heroB() === 'Plugged in' && !(await js(`!!document.querySelector('#winset .wn-graph, #winset select[aria-label="Turn battery saver on at"]')`)) && await js(`document.querySelectorAll('#winset .wn-pair').length`) === 0 && await js(`!!document.querySelector('#winset select[aria-label="Turn the screen off after"]')`))
  check('another power plan: power modes can\'t be picked, and it offers the Balanced plan', await js(`[...document.querySelectorAll('#winset .wn-modes button')].every(b => b.disabled)`) && await js(`!!document.querySelector('#winset [data-k=balanced]')`))
  await tap('balanced'); await nap(200); check('which switches to it', last('powerset.plan')?.plan === 'balanced')
  await tidy('Power & battery, a desktop'); await shot('n15-power-desktop')
  PC.quick = NETQ(); PC.pow = POW()

  /* quick settings' buttons come here now, instead of "no page yet" */
  for (const [q, pg] of [['wifi', 'wifi'], ['network', 'network'], ['airplane', 'network'], ['bluetooth', 'bluetooth'], ['battery', 'power'], ['power', 'power']])
    check(`quick settings' ${q} button opens ${pg} here`, await js(`window.__winset.quick('${q}')`) === true && await page() === pg)
  /* a page change to these is on screen quickly, with its motion */
  { const ms = await js(`(async () => { const ids = ['network', 'wifi', 'bluetooth', 'power'], t = {}; for (const id of ids) t[id] = []; for (let r = 0; r < 4; r++) for (const id of ids) { document.querySelector('#winset .ws-tab[data-page=display]').click(); await new Promise(ok => setTimeout(ok, 120)); const t0 = performance.now(); document.querySelector('#winset .ws-tab[data-page=' + id + ']').click(); await new Promise(ok => { const w = () => document.querySelector('#winset .ws-main .wn-hero') ? requestAnimationFrame(() => ok()) : requestAnimationFrame(w); w() }); t[id].push(performance.now() - t0) } const med = a => { a.sort((x, y) => x - y); return +a[a.length >> 1].toFixed(1) }; return Object.fromEntries(ids.map(id => [id, med(t[id])])) })()`)
    console.log('note  page open, tap to its card on screen (stand-in answering in 15 ms): ' + JSON.stringify(ms))
    check('these pages are on screen within 80 ms of the tap', Object.values(ms).every(v => v < 80), JSON.stringify(ms)); await go('network'); await nap(600) }
  check('the new pages drew without an error', !logs.length, logs.join('\n'))
  await go('desk'); await nap(400)
  check('Workstation: its own settings open from here, with the island switch, and no button that cannot work here', await js(`(() => { const m = document.querySelector('#winset .ws-main'), b = [...m.querySelectorAll('.btn')].map(x => x.textContent); return /Workstation’s own settings/.test(m.textContent) && b.includes('Open Workstation settings') && !!m.querySelector('input[role=switch][aria-label=Island]') })()`))
  await tidy('Workstation'); await shot('w21-workstation')
  check('every page draws without an error', !logs.length, logs.join('\n'))
  await key('Escape', 'Escape', 27); check('Escape closes Windows settings', await js(`document.querySelector('#winset').hidden`))

  // ---- Less motion
  const flipCalm = () => js(`(() => { const g = document.querySelector('#gear'); if (document.querySelector('#settings').hidden) g.click(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'Look')?.click(); const l = [...document.querySelectorAll('#settings label.set')].find(x => x.querySelector('b')?.textContent === 'Less motion'); if (!l) return null; l.querySelector('input').click(); const on = l.querySelector('input').checked; g.click(); return on })()`)
  check('Less motion switched on', await flipCalm() === true && await until(`document.body.classList.contains('still')`, 3000))
  await js(`window.__winset.open('display')`); await nap(300)
  check('Less motion: Windows settings simply appears', await js(`getComputedStyle(document.querySelector('#winset')).animationName`) === 'none')
  await choose('Size of screen 1', '1280x720'); await nap(500)
  check('and the keep question has no movement', await js(`getComputedStyle(document.querySelector('.ws-keep .dlg')).transitionDuration`) === '0s')
  check('Less motion: the countdown ring does not drain smoothly, it steps once a second', await js(`(() => { const c = document.querySelector('.ws-keep .ws-k1'); return !!c && !c.getAnimations().length && /^\\d+\\.\\d\\d$/.test(c.getAttribute('stroke-dashoffset')) })()`))
  { const n = await js(`(() => { const i = document.querySelector('#winset [data-k="hdr"]') ?? document.querySelector('#winset input[role=switch]'); if (!i) return 'no switch'; i.click(); return document.querySelector('#winset').getAnimations({ subtree: true }).filter(a => a.playState === 'running').map(a => a.id || a.transitionProperty || '?') })()`)
    check('Less motion: a switch simply changes, no knob travelling, nothing moving', Array.isArray(n) && !n.length, JSON.stringify(n))
    const t = await js(`(() => { document.querySelector('#winset .ws-tab[data-page=storage]').click(); return [...document.querySelector('#winset').getAnimations({ subtree: true })].filter(a => a.playState === 'running').map(a => a.id || '?') })()`)
    check('Less motion: a new page simply appears, the page light is just there', Array.isArray(t) && !t.length, JSON.stringify(t)) }
  await shot('w14-less-motion-keep'); await tap('keep', '.ws-keep')
  { PC.quick = NETQ(); const r = []; for (const id of ['network', 'wifi', 'bluetooth', 'power']) { await js(`document.querySelector('#winset .ws-tab[data-page=${id}]').click()`); await nap(350); r.push(...(await js(`[...document.querySelector('#winset').getAnimations({ subtree: true })].filter(a => a.playState === 'running').map(a => '${id}:' + (a.id || a.animationName || '?'))`))) }
    await js(`document.querySelector('#winset .ws-tab[data-page=wifi]').click()`); await nap(350); await tap('net:BT-Hub-7F2A'); await nap(60); r.push(...(await js(`[...document.querySelector('#winset').getAnimations({ subtree: true })].filter(a => a.playState === 'running').map(a => 'open:' + (a.id || a.animationName || '?'))`)))
    check('Less motion: Network, Wi-Fi, Bluetooth and Power simply appear; a network opens with nothing moving', !r.length, JSON.stringify(r)); await shot('n16-less-motion-wifi') }
  await key('Escape', 'Escape', 27); await flipCalm()

  // ---- a window of its own (the look loaded for an app window): the same pages, filling it
  await js(`(async () => { const { winSettings } = await import('/shared/winset.js'); document.querySelector('#winset')?.remove(); const r = document.createElement('div'); r.id = 'alone'; document.body.append(r); if (!document.querySelector('link[data-winset]')) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/shared/winset.css' })); window.__alone = winSettings({ root: r, page: 'update' }) })()`); await nap(800)
  check('on its own it fills the whole window, with its own list of pages', await js(`(() => { const r = document.querySelector('#alone').getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight && document.querySelectorAll('#alone .ws-tab').length === 21 && window.__alone.page === 'update' })()`))
  await shot('w15-own-window')
  check('no request ever went anywhere but the stand-in shell (no real change on this PC)', asked.every(q => q.t !== 'shell.do' || typeof q.id === 'number' || /^(q|w|n|launcher:|f|tools:)\d+$/.test(q.id)), JSON.stringify(asked.filter(q => !(q.t !== 'shell.do' || typeof q.id === 'number' || /^(q|w|n|launcher:|f|tools:)\d+$/.test(q.id))).slice(0, 5))) /* n: notifications (notes.js) */
  check('no errors on the page', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800) + '\npage errors: ' + [...new Set(logs)].slice(0, 6).join('\n')) }
finally { try { ed.kill() } catch {} E.stdin.end(); web.close(); await nap(800); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
