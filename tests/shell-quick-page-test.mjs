// The whole-desktop edition's tray corner (app/looks/shared/quick.js) on the real screen: the real engine (temp data) and the real page
// (jarvis look) in headless Edge with the real graphics card, muted, on a fresh profile; nothing opens on the person's screen and nothing
// on this PC is changed. A stand-in host plays the shell core's side: it answers quick.state and every request from a pretend PC (a desktop,
// a laptop, no Wi-Fi, Bluetooth off...), records each request (none ever reaches a real shell), and sends quick.changed and drive events
// as the core would. Checks: the quick settings and clock keys at the end of the 3D bar (whole-desktop edition only), the panel opening and
// closing (key, Win+A, Escape, a click elsewhere), each control sending the right request, events updating it, joining Wi-Fi with a
// password, the volume pop-up, Wi-Fi notes, the calendar, AutoPlay's answers, and "Import photos" copying a pretend drive into Pictures.
//   node tests/shell-quick-page-test.mjs           (temp folders only)
//   node tests/shell-quick-page-test.mjs --shots   (also saves pictures of each case in shots\)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const SPLIT = !process.argv.includes('--desk') /* the whole-desktop edition's bar has a window of its own (BarWindow.cs): checked on its page (&bar=1), as the host tells it ({t:'shell', barwin:true}). --desk: the bar drawn on the desktop's page, as with --bar-on-desk */, BARQ = SPLIT ? '?s=0&n=1&bar=1' : ''
import { importer } from '../app/import.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-quick-'))), data = path.join(tmp, 'data')
for (const d of [data, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local'), path.join(tmp, 'home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))

// ---- "Import photos" on its own first (app/import.mjs): a pretend drive in a temp folder, copied into a temp Pictures
{
  const drive = path.join(tmp, 'drive'), home = path.join(tmp, 'home'), was = process.env.USERPROFILE
  for (const d of ['DCIM/100CANON', 'DCIM/101CANON', 'System Volume Information', 'Docs']) fs.mkdirSync(path.join(drive, d), { recursive: true })
  for (const [f, s] of [['DCIM/100CANON/IMG_0001.JPG', 'a'], ['DCIM/100CANON/IMG_0002.JPG', 'bb'], ['DCIM/101CANON/IMG_0001.JPG', 'ccc'], ['DCIM/101CANON/MVI_0003.MP4', 'dddd'], ['System Volume Information/IndexerVolumeGuid.jpg', 'x'], ['Docs/notes.txt', 'n']]) fs.writeFileSync(path.join(drive, f), s)
  process.env.USERPROFILE = home
  const told = [], imp = importer({ say: m => told.push(m) }), done = () => told.find(m => m.state !== 'copying')
  imp.act['drive.import']({ root: drive, name: 'CANON' }); for (let i = 0; i < 60 && !done(); i++) await nap(50)
  let d = done(), to = d?.to, got = to && fs.existsSync(to) ? fs.readdirSync(to).sort() : []
  check('Import photos copies the pictures and videos into a folder of their own in Pictures', d?.state === 'done' && d.copied === 4 && to.startsWith(path.join(home, 'Pictures', 'From CANON ')), JSON.stringify(d))
  check('a second file of the same name gets " (2)", nothing is written over, and Windows\' own folders and other files are left out', JSON.stringify(got) === JSON.stringify(['IMG_0001 (2).JPG', 'IMG_0001.JPG', 'IMG_0002.JPG', 'MVI_0003.MP4']), JSON.stringify(got))
  check('the drive itself is not changed', fs.readdirSync(path.join(drive, 'DCIM', '100CANON')).length === 2 && fs.readFileSync(path.join(drive, 'DCIM/100CANON/IMG_0001.JPG'), 'utf8') === 'a')
  told.length = 0; imp.act['drive.import']({ root: drive, name: 'CANON' }); for (let i = 0; i < 60 && !done(); i++) await nap(50); d = done()
  check('importing again leaves out what is already there', d?.state === 'done' && d.copied === 0 && d.skipped === 4, JSON.stringify(d))
  told.length = 0; imp.act['drive.import']({ root: path.join(tmp, 'no-such-drive') }); for (let i = 0; i < 20 && !done(); i++) await nap(50)
  check('a drive that was taken out is said plainly', done()?.state === 'failed' && /not there/.test(done().why), JSON.stringify(done()))
  process.env.USERPROFILE = was
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: path.join(tmp, 'home') }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), cdpEars = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of cdpEars) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })

// ---- the pretend PCs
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
  nightLight: { on: false, open: 'ms-settings:nightlight' },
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
  check('linked, the page asks the shell for quick settings', asks('quick.state').length === 1, JSON.stringify(asked.slice(-5)))
  const keys = await js(`(() => { const A = document.querySelector('#ask').getBoundingClientRect(); return [...document.querySelectorAll('#shelf3d>button')].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return { id: b.id || b.dataset.hwnd, l: Math.round(r.left), r: Math.round(r.right), inAsk: r.left >= A.left - 1 && r.right <= A.right + 1 } }) })()`)
  const ids = keys.map(k => k.id)
  check('the quick settings and clock keys stand at the end of the bar, after the tray key (then only the key that hides the bar)', ids.at(-3) === 'quick3dkey' && ids.at(-2) === 'clock3dkey' && ids.at(-1) === 'hide3dkey' && ids.indexOf('tray3dkey') === ids.length - 4, JSON.stringify(ids))
  check('every key stands inside the bar, none on another', keys.every(k => k.inAsk) && keys.every((k, i) => !i || k.l >= keys[i - 1].r - 1), JSON.stringify(keys))
  check('the quick key\'s label says the network and the volume (no battery on a desktop)', await js(`document.querySelector('#quick3dkey').dataset.name`) === 'Wi-Fi: Home Fibre 5G · Volume 42%', await js(`document.querySelector('#quick3dkey').dataset.name`))
  const face = await js(`[...document.querySelectorAll('#clock3dkey .face3d *')].map(n => n.textContent)`), nowTime = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  check('the clock key shows the time and the date', face.length === 2 && /\d:\d\d/.test(face[0]) && face[1].length > 4 && !(await cut('#clock3dkey .face3d b')), JSON.stringify(face) + ' ' + nowTime)
  await keyAt('#quick3dkey').then(p => mouse('mouseMoved', p.x, p.y)); await nap(700); let sp = await js('window.__bar3d.springs()')
  check('under the hand the quick key lifts and shows its name, like the bar\'s own keys', (sp.find(x => x[0] === 'quick3dkey')?.[1] ?? 0) > .8 && await text('#tip3d') === 'Wi-Fi: Home Fibre 5G · Volume 42%', JSON.stringify(sp))
  check('its neighbour, the clock, lifts a little', (sp.find(x => x[0] === 'clock3dkey')?.[1] ?? 0) > .2)
  await shot('q00-keys-hover', '#quick3dkey'); await away()

  // ---- opening and closing
  await clickKey('#quick3dkey'); await nap(400); let q = await quickNow()
  check('a click on the quick key opens quick settings', q.open && q.shown === 'quick' && await js(`document.querySelector('#quick3dkey').getAttribute('aria-expanded')`) === 'true', JSON.stringify(q))
  check('it stands above the bar, on the screen', await inScreen('#qs3d') && await js(`document.querySelector('#qs3d').getBoundingClientRect().bottom < document.querySelector('#shelf3d').getBoundingClientRect().top`))
  check('every choice in it is a button or slider to tap; nothing overlaps', await js(`[...document.querySelectorAll('#qs3d .qtile')].length === 5`) && !(await overlapIn('#qs3d .qtile, #qs3d .qrow, #qs3d .qfoot')), await overlapIn('#qs3d .qtile, #qs3d .qrow, #qs3d .qfoot'))
  check('it shows the volume, the output device, the microphone and the screen\'s brightness', await js(`(() => { const r = [...document.querySelectorAll('#qs3d input[type=range]')].map(x => x.dataset.k + '=' + x.value); return r.join() })()`) === 'vol=42,br:\\\\.\\DISPLAY1=70' && /Speakers \(Realtek/.test(await text('#qs3d .qsub')) && /Microphone on/.test(await text('#qs3d .qrow.mic')))
  check('no battery on a desktop', !(await js(`!!document.querySelector('#qs3d .qbat')`)))
  await shot('q01-desktop')
  await clickKey('#quick3dkey'); await nap(200); check('a second click closes it', !(await quickNow()).open)
  await ev('keys', { action: 'quick' }); await nap(300); check('Win+A opens it', (await quickNow()).open)
  check('opened from the keyboard, the keyboard is in it', await js(`document.querySelector('#qs3d').contains(document.activeElement)`))
  await key('Escape', 'Escape', 27); check('Escape closes it', !(await quickNow()).open)
  await ev('keys', { action: 'quick' }); await nap(300); await press({ x: 700, y: 300 }); await nap(200); check('a click elsewhere closes it', !(await quickNow()).open)

  // ---- parked: closed, it waits drawn ready in its place, out of sight (the bar's window leaves that place out of its shape), so Win+A only
  // has to show it (BarWindow.Pregrow); the page swaps in the real panel, drawn the same, in that moment
  if (SPLIT) {
    const parked = () => js(`(() => { const p = window.__barwin.parked(), t = document.querySelector('#qs3dpk'), r = t?.getBoundingClientRect(); return { p, twin: !!t && getComputedStyle(t).visibility === 'visible' && t.inert, hidden: document.querySelector('#qs3d').hidden, box: r && [r.left, r.top, r.right, r.bottom].map(Math.round), calm: t?.dataset.calm } })()`)
    const meet = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], zoneNow = () => asked.filter(q => q.t === 'bar.zone').at(-1), toldPark = () => asked.filter(q => q.t === 'bar.park').at(-1)
    await until(`window.__barwin.parked()?.state === 'on'`, 4000); let pk = await parked()
    check('closed, quick settings waits parked: drawn in its place, no buttons to press, the real panel closed', pk.p?.state === 'on' && pk.twin && pk.hidden, JSON.stringify(pk))
    check('its place is left out of the bar window\'s shape, and the host is told where it is', !!pk.p && !zoneNow().rects.some(r => meet(r, pk.p.rect)) && toldPark()?.key === 'quick' && JSON.stringify(toldPark().rect) === JSON.stringify(pk.p.rect), JSON.stringify({ zone: zoneNow().rects, told: toldPark(), pk }))
    check('with motion, it waits in the first pose of its rise (small at the key, faint, its rows not in yet)', pk.calm === 'false' && await js(`(() => { const t = document.querySelector('#qs3dpk'); return /scale/.test(t.style.transform) && +t.style.opacity < .3 && t.classList.contains('qs3drise') })()`))
    const asked0 = asked.length; await ev('keys', { action: 'quick' }); await nap(40)
    const op = await js(`({ open: !document.querySelector('#qs3d').hidden, twin: !!document.querySelector('#qs3dpk'), rise: document.querySelector('#qs3d').getAnimations().some(a => a.id === 'arrive'), keys: document.querySelector('#qs3d').contains(document.activeElement), asked: 0 })`)
    check('Win+A: the real panel takes the twin\'s place at once and rises on from that same first pose, keyboard in it', op.open && !op.twin && op.rise && op.keys, JSON.stringify(op))
    check('  the host hears it is no longer parked, and no state was waited for (the twin showed the last told)', asked.slice(asked0).some(q => q.t === 'bar.park' && q.rect === null), JSON.stringify(asked.slice(asked0).map(q => q.t + ':' + (q.do ?? ''))))
    await nap(900); const real = await js(`(() => { const r = document.querySelector('#qs3d').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round) })()`)
    check('  landed exactly where it waited', Math.abs(real[0] - (pk.p.rect[0] + 64)) <= 1 && Math.abs(real[1] - (pk.p.rect[1] + 56)) <= 1 && Math.abs(real[3] - pk.p.rect[3]) <= 1, JSON.stringify({ real, parked: pk.p.rect }))
    // Less motion: it waits as it will stand, and the twin is pixel for pixel the panel
    const calmTo = on => js(`(() => { const S = window.__ws; if (S) S.prefs = { ...(S.prefs ?? {}), calm: ${on} }; document.body.classList.toggle('lessmotion', ${on}); return 1 })()`) /* as Settings, Look does */
    const gone = () => js(`document.activeElement?.blur?.(); 1`) /* Escape gives the keyboard back to the app it came from (BarWindow.GiveBack): the bar's page loses it, and the key it went back to lets go */
    await key('Escape', 'Escape', 27); await gone(); await calmTo(true); await js(`window.__quick.park(false); window.__quick.park(true)`); await until(`window.__barwin.parked()?.state === 'on'`, 4000); pk = await parked()
    const grab = async b => (await cdp('Page.captureScreenshot', { format: 'png', clip: { x: b[0], y: b[1], width: b[2] - b[0], height: b[3] - b[1], scale: 1 } })).result.data
    const before = pk.box && await grab(pk.box); await ev('keys', { action: 'quick' }); await nap(300); const after = pk.box && await grab(pk.box)
    const diff = before && after && await js(`(async () => { const ld = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s }); const [a, b] = await Promise.all([ld(${JSON.stringify(before)}), ld(${JSON.stringify(after)})]); const c = document.createElement('canvas'); c.width = a.width; c.height = a.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(a, 0, 0); const A = g.getImageData(0, 0, c.width, c.height).data; g.clearRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0); const B = g.getImageData(0, 0, c.width, c.height).data; let n = 0, big = 0; for (let i = 0; i < A.length; i += 4) { const d = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); n++; if (d > 48) big++ } return { share: +(big / n).toFixed(4) } })()`)
    check('Less motion: it waits exactly as it will stand, and opening changes almost nothing inside it (only the focus ring)', pk.calm === 'true' && diff && diff.share < .02, JSON.stringify({ calm: pk.calm, diff, pk, why: await js(`window.__barwin.parked()`) }))
    if (SHOTS && before) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'q-parked-twin.png'), Buffer.from(before, 'base64')); fs.writeFileSync(path.join(SHOTS, 'q-parked-opened.png'), Buffer.from(after, 'base64')) }
    await key('Escape', 'Escape', 27); await gone(); await calmTo(false); await js(`window.__quick.park(false); window.__quick.park(true)`); await until(`window.__barwin.parked()?.state === 'on'`, 4000)
    // it steps aside for anything else that needs its place
    const k = await keyAt('#quick3dkey'); await mouse('mouseMoved', k.x, k.y); await nap(120); pk = await parked()
    check('the pointer on the keys under it sends it away at once (the keys lift with their glow), and the host hears so', !pk.p && !pk.twin && toldPark()?.rect === null, JSON.stringify({ pk, told: toldPark() }))
    await away(); await until(`window.__barwin.parked()?.state === 'on'`, 6000)
    check('  and it comes back once the pointer has gone', (await parked()).p?.state === 'on')
    await ev('keys', { action: 'notifications' }); await nap(120); pk = await parked()
    check('Win+N: the calendar opens where it waits, so it steps aside first', !pk.p && !pk.twin && !(await js(`document.querySelector('#cal3d').hidden`)), JSON.stringify(pk))
    await key('Escape', 'Escape', 27); await gone(); await until(`window.__barwin.parked()?.state === 'on'`, 6000)
    check('  and is back once the calendar has closed', (await parked()).p?.state === 'on')
  }

  // ---- each control sends the right request (to the stand-in; nothing real changes)
  await clickKey('#quick3dkey'); await nap(400)
  await tap('mute'); check('the speaker button mutes', last('sound.set')?.mute === true, JSON.stringify(last('sound.set')))
  await slide('vol', 63); await nap(150); check('the volume slider sets the volume', last('sound.set')?.volume === 63, JSON.stringify(last('sound.set')))
  await tap('mic'); check('the microphone button turns it off (mic: true is its mute)', last('sound.set')?.mic === true, JSON.stringify(last('sound.set')))
  await slide('br:\\\\.\\DISPLAY1', 35); await nap(150); check('the brightness slider sets that screen', last('brightness.set')?.screen === '\\\\.\\DISPLAY1' && last('brightness.set').value === 35, JSON.stringify(last('brightness.set')))
  await tap('wifi'); check('the Wi-Fi tile switches Wi-Fi off', last('radio.set')?.kind === 'wifi' && last('radio.set').on === false, JSON.stringify(last('radio.set')))
  await tap('bt'); check('the Bluetooth tile switches Bluetooth off', last('radio.set')?.kind === 'bluetooth' && last('radio.set').on === false)
  await tap('air'); check('the airplane tile switches airplane mode on', last('radio.set')?.kind === 'airplane' && last('radio.set').on === true)
  check('a request that is only answered "started" changes nothing on the screen until the shell says so', await js(`document.querySelector('#qs3d [data-k=wifi]').getAttribute('aria-pressed')`) === 'true')
  // what the shell tells back
  PC.sound.output = { ...PC.sound.output, volume: 80, muted: true }; await changed('sound'); await nap(200)
  check('a sound change from the shell moves the slider and shows mute', await js(`[...document.querySelectorAll('#qs3d input[type=range]')][0].value`) === '80' && await js(`document.querySelector('#qs3d [data-k=mute]').getAttribute('aria-pressed')`) === 'true')
  check('and the quick key\'s label follows', await js(`document.querySelector('#quick3dkey').dataset.name`) === 'Wi-Fi: Home Fibre 5G · Sound muted')
  await slide('vol', 50); await nap(150); check('turning the volume up while muted also unmutes', last('sound.set')?.volume === 50 && last('sound.set').mute === false, JSON.stringify(last('sound.set')))
  PC.sound.output = { ...PC.sound.output, volume: 50, muted: false }; await changed('sound')
  PC.wifi = { ...PC.wifi, on: false, state: 'disconnected', ssid: null }; PC.net = { kind: 'none', internet: false }; await changed('wifi'); await changed('net'); await nap(200)
  check('Wi-Fi switched off by the shell: the tile goes dark and says Off', await js(`document.querySelector('#qs3d [data-k=wifi]').getAttribute('aria-pressed')`) === 'false' && /Off/.test(await text('#qs3d [data-k=wifi] small')) && /No network/.test(await js(`document.querySelector('#quick3dkey').dataset.name`)))
  PC.radios = { ...PC.radios, airplane: true }; await changed('radios'); await nap(150); check('airplane mode on lights its tile', await js(`document.querySelector('#qs3d [data-k=air]').getAttribute('aria-pressed')`) === 'true')
  await ev('quick.changed', { what: 'radios', radios: PC.radios, error: 'The radio is turned off by a switch.' }); await nap(200)
  check('a radio that could not be switched says so plainly', /could not be switched: The radio is turned off by a switch/.test(await text('#toast')))
  PC = desk(); await changed('wifi'); await changed('net'); await changed('radios'); await changed('sound'); await nap(200)
  await tap('night>'); check('night light\'s arrow opens Workstation\'s own Night light page (Windows settings: Windows\' Settings can\'t open without Explorer), and the panel steps aside', await js(`window.__winset?.shown && window.__winset.made.page === 'nightlight'`) && last('quick.open')?.page !== 'nightlight' && !(await quickNow()).open); await js('window.__winset.close()')
  await clickKey('#quick3dkey'); await nap(300); await shot('quick-restart'); await js(`window.__rs = 0; window.__restartWas = window.__restart; window.__restart = () => { window.__rs++ }`); await tap('restart'); await nap(700); check('Restart Workstation in quick settings asks to restart (busy chats are asked about first), and the panel closes', await js(`window.__rs === 1 && document.getElementById('qs3d').hidden`), await js(`[window.__rs, document.getElementById('qs3d').hidden]`)); await js(`window.__restart = window.__restartWas`)
  await clickKey('#quick3dkey'); await nap(300); await tap('open:sound'); check('the Settings buttons open the right Settings page', last('quick.open')?.page === 'sound')
  // the output device
  await clickKey('#quick3dkey'); await nap(300); await tap('out'); check('the arrow beside the volume lists the speakers and headphones', (await quickNow()).view === 'out' && await js(`document.querySelectorAll('#qs3d .qnet').length`) === 3)
  await shot('q02-output')
  await tap('dev:{hp}'); check('tapping one makes it play the sound', last('sound.set')?.device === '{hp}', JSON.stringify(last('sound.set')))
  await key('Escape', 'Escape', 27); check('Escape in a list goes back to the panel first', (await quickNow()).view === 'main' && (await quickNow()).open)
  // power mode
  await tap('power'); check('the power tile lists the three modes', (await quickNow()).view === 'power' && await js(`document.querySelectorAll('#qs3d .qnet').length`) === 3)
  await tap('mode:performance'); check('tapping one asks for it', last('power.mode')?.mode === 'performance')
  await tap('back'); await nap(100)
  // Bluetooth
  await tap('bt>'); await nap(300); check('the Bluetooth arrow lists the paired devices (read again now)', (await quickNow()).view === 'bt' && asks('bluetooth.list').length >= 1 && await js(`document.querySelectorAll('#qs3d .qnet').length`) === 3 && /Connected/.test(await text('#qs3d .qnets')))
  await tap('bt-sw'); check('its switch turns Bluetooth off', last('radio.set')?.kind === 'bluetooth' && last('radio.set').on === false)
  await tap('back')

  // ---- Wi-Fi: the list, a password, Settings
  const n0 = asks('wifi.list').length; await tap('wifi>'); await nap(500)
  check('the Wi-Fi arrow lists the networks, and looks again for new ones', (await quickNow()).view === 'wifi' && asks('wifi.list').length >= n0 + 2 && asks('wifi.list').some(x => x.scan) && await js(`document.querySelectorAll('#qs3d .qnet').length`) === 15, asks('wifi.list').length - n0)
  check('the connected one is first', /Home Fibre 5G.*Connected/.test(await text('#qs3d .qnet:first-child')))
  check('long network names are cut short with "…", and the panel stays on the screen', await cut('#qs3d .qnet b') && await inScreen('#qs3d') && await js(`document.querySelector('#qs3d').scrollWidth <= document.querySelector('#qs3d').clientWidth + 1`))
  check('a hidden network has a name to read', /Hidden network/.test(await text('#qs3d .qnets')))
  await shot('q03-wifi-15-long')
  const n1 = asks('wifi.list').length; await ev('quick.changed', { what: 'wifi', wifi: PC.wifi, event: 'scanned' }); await nap(300); check('when the shell has looked again, the list is read again', asks('wifi.list').length === n1 + 1)
  const NG = 'net:NETGEAR-Extender-Upstairs-Bedroom-Second-Floor-5GHz-Band'
  await tap(NG); check('tapping a network shows Connect and Cancel', /Connect/.test(await text('#qs3d .qnet.open .qjoin')) && /Cancel/.test(await text('#qs3d .qnet.open .qjoin')))
  await tap('join'); await nap(200)
  check('Connect asks the shell to join it by name', last('wifi.connect')?.ssid === 'NETGEAR-Extender-Upstairs-Bedroom-Second-Floor-5GHz-Band' && !last('wifi.connect').password, JSON.stringify(last('wifi.connect')))
  check('it needs a password: a password box shows, with the keyboard in it', await js(`!!document.querySelector('#qs3d .qpw') && document.activeElement === document.querySelector('#qs3d .qpw') && document.querySelector('#qs3d .qpw').type === 'password'`))
  await type('hunter22'); await shot('q04-password')
  await tap('show'); check('Show password shows what you typed', await js(`document.querySelector('#qs3d .qpw').type === 'text' && document.querySelector('#qs3d .qpw').value === 'hunter22'`))
  await js(`document.querySelector('#qs3d .qpw').focus()`); await key('Enter', 'Enter', 13); await nap(200)
  check('Enter sends the password with it', last('wifi.connect')?.password === 'hunter22' && last('wifi.connect').ssid.startsWith('NETGEAR'), JSON.stringify(last('wifi.connect')))
  check('and it says it is joining', /Joining/.test(await text('#qs3d .qnet.open')))
  await ev('quick.changed', { what: 'wifi', wifi: { ...PC.wifi, state: 'disconnected' }, event: 'failed', profile: 'NETGEAR-Extender-Upstairs-Bedroom-Second-Floor-5GHz-Band', reason: 'The network key is wrong.', wrongPassword: true }); await nap(300)
  check('a wrong password asks again, saying so', await js(`!!document.querySelector('#qs3d .qpw')`) && /password did not work/.test(await text('#qs3d .qjoin')) && /could not join NETGEAR.*password was not right/.test(await text('#toast')), await text('#qs3d .qjoin'))
  await js(`(() => { const f = document.querySelector('#qs3d .qpw'); f.value = 'correct horse'; f.dispatchEvent(new Event('input')) })()`); await tap('join'); await nap(200)
  check('the new password goes', last('wifi.connect')?.password === 'correct horse')
  PC.wifi = { ...PC.wifi, state: 'connected', ssid: 'NETGEAR-Extender-Upstairs-Bedroom-Second-Floor-5GHz-Band', signal: 58 }; await ev('quick.changed', { what: 'wifi', wifi: PC.wifi, event: 'connected', profile: PC.wifi.ssid }); await nap(300)
  check('joined: the question goes, and a short note says so', !(await js(`!!document.querySelector('#qs3d .qpw')`)) && /Wi-Fi: connected to NETGEAR/.test(await text('#toast')) && (await js('window.__quick.join()')) === null)
  await tap('net:Old Router WEP'); await tap('join'); await nap(200)
  check('a network only Windows can join: a plain word and a Settings button', /very old security/.test(await text('#qs3d .qjoin')) && /Open Wi-Fi settings/.test(await text('#qs3d .qjoin')))
  await tap('open:wifi'); check('the button opens Wi-Fi settings (our own page now, winset-net.js)', last('quick.open')?.page === 'wifi' || await js('!!window.__winset?.shown')); await js('window.__winset?.close?.()'); await nap(300)
  await clickKey('#quick3dkey'); await nap(300); await tap('wifi>'); await nap(400)
  await tap('net:Acme Corp Enterprise (work sign-in)'); check('a work network says so before asking anything', /work or school/.test(await text('#qs3d .qjoin')) && !asks('wifi.connect').some(x => /Acme/.test(x.ssid ?? '')))
  await tap('cancel'); await tap('net:Home Fibre 2.4G'); await tap('join'); await nap(200)
  check('a saved network is joined by its profile, with no password', last('wifi.connect')?.profile === 'Home Fibre 2.4G' && !last('wifi.connect').ssid)
  await tap('cancel'); await tap('net:Home Fibre 5G'); check('the connected one offers Disconnect', /Disconnect/.test(await text('#qs3d .qnet.open')))
  await tap('disc'); check('which asks the shell to disconnect', asks('wifi.disconnect').length === 1)
  await tap('wifi-sw'); check('the switch at the top switches Wi-Fi', last('radio.set')?.kind === 'wifi')
  await key('Escape', 'Escape', 27); await key('Escape', 'Escape', 27)

  // ---- Wi-Fi notes when the panel is closed
  await ev('quick.changed', { what: 'wifi', wifi: { ...PC.wifi, state: 'disconnected' }, event: 'disconnected' }); await nap(200); check('Wi-Fi dropping shows a short note', /Wi-Fi: disconnected/.test(await text('#toast')))
  await ev('quick.changed', { what: 'wifi', wifi: PC.wifi, event: 'connected' }); await nap(200); check('and joining again', /Wi-Fi: connected to NETGEAR/.test(await text('#toast')))
  await ev('quick.changed', { what: 'wifi', wifi: PC.wifi, event: 'signal' }); await nap(100)

  // ---- the volume pop-up
  PC.sound.output = { ...PC.sound.output, volume: 44, muted: false }; await changed('sound', { key: 'up' }); await nap(250)
  check('a volume key shows a small volume pop-up over the bar', await js(`!document.querySelector('#vol3d').hidden`) && await text('#vol3d .qnum') === '44' && await inScreen('#vol3d') && await js(`document.querySelector('#vol3d').getBoundingClientRect().bottom < document.querySelector('#shelf3d').getBoundingClientRect().top`))
  await shot('q05-volume-popup', '#vol3d')
  PC.sound.output = { ...PC.sound.output, muted: true }; await changed('sound', { key: 'mute' }); await nap(150); check('the mute key shows Muted', await text('#vol3d .qnum') === 'Muted')
  await nap(2100); check('and it goes by itself a moment later', await js(`document.querySelector('#vol3d').hidden`))
  PC.sound.input = { ...PC.sound.input, muted: true }; await changed('sound', { key: 'mic' }); await nap(200); check('the microphone key shows the microphone is off', await text('#vol3d') === 'Microphone off', await text('#vol3d'))
  await shot('q06-mic-popup', '#vol3d')
  PC = desk(); await changed('sound'); await nap(2200)

  // ---- the clock and calendar
  const today = new Date(), soon = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 2, 9, 30).getTime()
  await js(`(() => { const jobs = [{ name: 'Nightly backup of the brain', at: ${Date.now() + 3 * 36e5}, project: 'Workstation' }, { name: 'Write the weekly film notes and send them to the team', at: ${soon}, project: 'Film' }, { name: 'Every morning', every: true, project: 'X' }]; let v = { ...(window.__ws.snap ?? {}), jobs }; Object.defineProperty(window.__ws, 'snap', { configurable: true, get: () => v, set: x => { v = x && { ...x, jobs } } }) })()`) /* the engine's own snapshots (no jobs in a fresh data folder) keep these */
  await clickKey('#clock3dkey'); await nap(400)
  check('a click on the clock opens the calendar above it', await js(`!document.querySelector('#cal3d').hidden && window.__quick.shown === 'cal'`) && await inScreen('#cal3d') && await js(`document.querySelector('#cal3d').getBoundingClientRect().bottom < document.querySelector('#shelf3d').getBoundingClientRect().top`))
  check('a month of days with today marked', await js(`document.querySelectorAll('#cal3d .cday').length === 42 && document.querySelector('#cal3d .cday.today')?.textContent === String(new Date().getDate())`))
  check('the days with something planned have a dot', await js(`document.querySelectorAll('#cal3d .cday.has').length >= 1`))
  check('Coming up lists what the home screen\'s Coming up has, soonest first', /Nightly backup.*Write the weekly film/.test(await text('#cal3d .cup')), await text('#cal3d .cup'))
  check('long names are cut short, nothing overlaps', !(await overlapIn('#cal3d .chead, #cal3d .cnav, #cal3d .cgrid, #cal3d .cup')) && await js(`document.querySelector('#cal3d').scrollWidth <= document.querySelector('#cal3d').clientWidth + 1`))
  await shot('q07-clock-calendar')
  const m0 = await text('#cal3d .cnav b'); await tap('next', '#cal3d'); const m1 = await text('#cal3d .cnav b')
  check('the arrows go to the next month, and Today comes back', m1 !== m0 && (await tap('today', '#cal3d')) && await text('#cal3d .cnav b') === m0, m0 + ' ' + m1)
  const dk = (d => d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate())(new Date(soon))
  if ((await js(`!!document.querySelector('#cal3d [data-k="d:${dk}"]')`))) { await tap('d:' + dk, '#cal3d'); check('tapping a day shows what is planned that day', /Write the weekly film/.test(await text('#cal3d .cup')) && !/Nightly backup/.test(await text('#cal3d .cup')), await js(`window.__quick.shown + ' | ' + document.querySelector('#cal3d').innerText.slice(-300)`)) }
  await ev('keys', { action: 'notifications' }); await nap(200); check('Win+N opens and closes it too', await js(`window.__quick.shown === null`))
  await ev('keys', { action: 'notifications' }); await nap(300); check('(and opens)', await js(`window.__quick.shown === 'cal'`)); await key('Escape', 'Escape', 27)

  // ---- AutoPlay
  await ev('drive.added', { letter: 'Q', media: false, kind: 'removable', ready: true, label: 'KINGSTON', format: 'FAT32', size: 32e9, free: 1e9, has: ['pictures', 'videos'] }); await nap(400)
  const card = await js(`window.__quick.cards()`)
  check('a drive plugged in asks what should happen with it', card.length === 1 && /What should happen with KINGSTON \(Q:\)\?/.test(card[0].text) && /has photos, videos/.test(card[0].text), JSON.stringify(card))
  check('with answers to tap: Open in Files, Import photos, Nothing, Safely remove', await js(`[...document.querySelectorAll('#ap3d .ap .btn')].map(b => b.textContent).join()`) === 'Open in Files,Import photos,Nothing,Safely remove' && await inScreen('#ap3d .ap'))
  check('it does not cover the bar or its keys', await js(`(() => { const c = document.querySelector('#ap3d .ap').getBoundingClientRect(), hit = r => c.left < r.right && r.left < c.right && c.top < r.bottom && r.top < c.bottom; return ![document.querySelector('#ask'), ...document.querySelectorAll('#shelf3d>button')].some(n => n.offsetParent && hit(n.getBoundingClientRect())) })()`))
  await shot('q08-autoplay', '#ap3d .ap')
  const e0 = toEngine.length; await tap('files', '#ap3d'); await nap(200)
  check('Open in Files opens the drive in Files', (toEngine.slice(e0).some(m => m.t === 'files.list' && m.path === 'Q:\\') || asks('files.list').some(q => q.path === 'Q:\\') || asked.some(q => q.t === 'bar.relay' && q.fn === 'emit' && q.args?.[0]?.path === 'Q:\\')) /* the old Files screen, or Files' own window (fileswin.js) */ && !(await js(`window.__quick.cards()`)).length, JSON.stringify(toEngine.slice(e0)))
  await js(`window.__files?.close()`); await nap(300)
  await ev('drive.added', { letter: 'R', kind: 'removable', ready: true, label: '', size: 16e9, has: ['music'] }); await nap(300)
  check('a drive with no photos has no Import photos, and a drive with no name is called by its kind', !/Import photos/.test(await text('#ap3d')) && /USB drive \(R:\)/.test(await text('#ap3d')))
  await tap('nothing', '#ap3d'); await nap(350); check('Nothing puts the question away', !(await js(`window.__quick.cards()`)).length)
  await ev('drive.added', { letter: 'S', kind: 'removable', ready: true, label: 'SANDISK', has: ['pictures'] }); await nap(300); await ev('drive.removed', { letter: 'S', media: false }); await nap(350)
  check('a drive taken out takes its question with it', !(await js(`window.__quick.cards()`)).length)
  await ev('drive.added', { letter: 'T', kind: 'cdrom', ready: false }); await nap(300); check('a drive with nothing in it asks nothing', !(await js(`window.__quick.cards()`)).length)
  await ev('drive.added', { letter: 'Q', kind: 'removable', ready: true, label: 'KINGSTON', has: ['pictures'] }); await nap(300); const e1 = toEngine.length; await tap('import', '#ap3d'); await nap(1200)
  check('Import photos asks the engine to copy them, and says how it went', toEngine.slice(e1).some(m => m.t === 'drive.import' && m.root === 'Q:\\' && m.name === 'KINGSTON') && /could not all be copied|not there any more/.test(await text('#ap3d')), await text('#ap3d'))
  await tap('ok', '#ap3d'); await nap(300)

  // ---- other pretend PCs: a laptop, no Wi-Fi adapter, Bluetooth off, brightness unsupported
  const fresh = async pc => { PC = pc; await toPage({ t: 'shell', on: true, barwin: SPLIT }); await nap(500) }
  await fresh(laptop()); await clickKey('#quick3dkey'); await nap(400)
  check('a laptop: the battery shows, with time left', /64%/.test(await text('#qs3d .qbat')) && /3 h 12 min left/.test(await text('#qs3d .qbat')) && /Battery 64%/.test(await js(`document.querySelector('#quick3dkey').dataset.name`)))
  check('the built-in screen has a brightness slider; the monitor that cannot says so', await js(`[...document.querySelectorAll('#qs3d input[type=range]')].map(x => x.dataset.k).join()`) === 'vol,br:builtin' && /Dell U2720Q: on its own buttons/.test(await text('#qs3d')))
  check('night light on is lit, and is a switch now (the shell warms the screens itself)', await js(`document.querySelector('#qs3d [data-k=night]').closest('.qtile').classList.contains('on') && document.querySelector('#qs3d [data-k=night]').getAttribute('aria-pressed') === 'true'`))
  check('the quick key is wider for the battery, and still inside the bar', await js(`(() => { const k = document.querySelector('#quick3dkey').getBoundingClientRect(), A = document.querySelector('#ask').getBoundingClientRect(); return k.width > 90 && k.right <= A.right })()`))
  await tap('bat'); check('the battery opens its Settings page (our own Power & battery page now)', last('quick.open')?.page === 'battery' || await js('!!window.__winset?.shown')); await js('window.__winset?.close?.()'); await nap(300)
  await clickKey('#quick3dkey'); await nap(400); await shot('q09-laptop-battery')
  await key('Escape', 'Escape', 27)
  const noWifi = desk(); noWifi.wifi = { present: false, on: false, state: 'none', why: 'no-service' }; noWifi.net = { kind: 'wired', internet: true }; noWifi.radios = { ...noWifi.radios, wifi: 'none' }
  await fresh(noWifi); await clickKey('#quick3dkey'); await nap(400)
  check('no Wi-Fi adapter: the tile says so and cannot be switched', /No Wi-Fi here|Wired network/.test(await text('#qs3d [data-k=wifi]')) && await js(`document.querySelector('#qs3d [data-k=wifi]').disabled`) && /Wired network/.test(await js(`document.querySelector('#quick3dkey').dataset.name`)))
  await shot('q10-no-wifi-adapter'); await tap('wifi>'); await nap(300)
  check('its list says the PC has no Wi-Fi, with Network settings', /This PC has no Wi-Fi/.test(await text('#qs3d')) && /wired network/.test(await text('#qs3d')) && await js(`!!document.querySelector('#qs3d [data-k="open:network"]')`))
  await shot('q11-no-wifi-list'); await key('Escape', 'Escape', 27); await key('Escape', 'Escape', 27)
  const btOff = desk(); btOff.bluetooth = { present: true, on: false, devices: [], why: null, open: 'ms-settings:bluetooth' }; btOff.radios = { ...btOff.radios, bluetooth: 'off' }
  await fresh(btOff); await clickKey('#quick3dkey'); await nap(400)
  check('Bluetooth off: its tile is dark and says Off', await js(`document.querySelector('#qs3d [data-k=bt]').getAttribute('aria-pressed')`) === 'false' && /Off/.test(await text('#qs3d [data-k=bt] small')))
  await tap('bt>'); await nap(300); check('its list offers to turn it on', /Bluetooth is off/.test(await text('#qs3d')) && await js(`!!document.querySelector('#qs3d [data-k=bt-on]')`))
  await shot('q12-bluetooth-off'); await tap('bt-on'); check('which asks for it', last('radio.set')?.kind === 'bluetooth' && last('radio.set').on === true)
  await key('Escape', 'Escape', 27); await key('Escape', 'Escape', 27)
  const noBr = desk(); noBr.brightness = { screens: [{ id: '\\\\.\\DISPLAY1', name: 'Dell U2720Q', kind: 'external', supported: false, value: null }], open: 'ms-settings:display' }; noBr.power = { ...noBr.power, canChange: false, plan: 'High performance' }; noBr.radios = { ...noBr.radios, airplane: null }
  await fresh(noBr); await clickKey('#quick3dkey'); await nap(400)
  check('brightness the PC cannot set: no slider, a plain word and Display settings', await js(`[...document.querySelectorAll('#qs3d input[type=range]')].length`) === 1 && /sets brightness on their own buttons/.test(await text('#qs3d')) && await js(`!!document.querySelector('#qs3d [data-k=disp]')`))
  check('a power plan that does not allow modes: no power tile; no airplane radio: no airplane tile', !(await js(`!!document.querySelector('#qs3d [data-k=power], #qs3d [data-k=air]')`)))
  await shot('q13-brightness-unsupported'); await tap('disp'); check('Display settings opens Workstation\'s own Display page', await js(`window.__winset?.shown && window.__winset.made.page === 'display'`)); await js('window.__winset.close()')
  const noSound = desk(); noSound.sound = { output: null, input: null, outputs: [], inputs: [] }
  await fresh(noSound); await clickKey('#quick3dkey'); await nap(400)
  check('no speakers at all: a plain word and Sound settings, no slider to drag', /No speakers or headphones/.test(await text('#qs3d')) && !(await js(`[...document.querySelectorAll('#qs3d input[type=range]')].some(x => x.dataset.k === 'vol')`)))
  await key('Escape', 'Escape', 27); await fresh(desk())

  // ---- the link drops and comes back; Less motion; the home screen
  const s0 = asks('quick.state').length; await toPage({ t: 'shell', on: false, barwin: SPLIT }); await nap(200); await toPage({ t: 'shell', on: true, barwin: SPLIT }); await nap(400)
  check('when the shell comes back the page asks for quick settings again', asks('quick.state').length === s0 + 1)
  const flipCalm = () => js(`(() => { const g = document.querySelector('#gear'); if (document.querySelector('#settings').hidden) g.click(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'Look')?.click(); const l = [...document.querySelectorAll('#settings label.set')].find(x => x.querySelector('b')?.textContent === 'Less motion'); if (!l) return null; l.querySelector('input').click(); const on = l.querySelector('input').checked; g.click(); return on })()`)
  check('Less motion switched on in Settings', await flipCalm() === true && await until(`document.body.classList.contains('still')`, 3000)); await away()
  await clickKey('#quick3dkey'); await nap(300)
  check('Less motion: the panel simply appears, nothing slides in', await js(`getComputedStyle(document.querySelector('#qs3d')).animationName`) === 'none' && (await quickNow()).open)
  await shot('q14-less-motion'); await key('Escape', 'Escape', 27)
  await keyAt('#clock3dkey').then(p => mouse('mouseMoved', p.x, p.y)); await nap(500); sp = await js('window.__bar3d.springs()')
  check('and the clock key only lights under the hand, it does not lift', (sp.find(x => x[0] === 'clock3dkey')?.[1] ?? 1) === 0 && await js(`document.querySelector('#clock3dkey').hasAttribute('data-hot')`))
  await away(); check('Less motion switched off again', await flipCalm() === false); await js(`window.__go('core')`); await away(); await nap(1500)
  await shot('q15-jarvis-home', '#shelf3d')
  // a light look (day): the glass stays dark with light words, as the bar's own rows do
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/day/index.html${BARQ}` }); if (SPLIT) await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 11, g: 13, b: 18, a: 1 } }) /* the bar's page is see-through: pictured over the desktop's own dark */; await nap(1500); E.stdin.write('{"t":"hello"}\n')
  if (await until('window.__bar3d?.on', 20000)) { await nap(1500); await toPage({ t: 'shell', on: true, barwin: SPLIT }); await nap(800); await clickKey('#quick3dkey'); await nap(500)
    check('in a light look the panel is the same clear glass with light words', await js(`getComputedStyle(document.querySelector('#qs3d')).color`) === 'rgb(255, 255, 255)' /* the clear glass's bright ink (glassart.css) */ && (await quickNow()).open)
    check('with the bar at the top of the screen (Day), the panel opens below it, on the screen', await inScreen('#qs3d') && await js(`document.querySelector('#qs3d').getBoundingClientRect().top > document.querySelector('#ask').getBoundingClientRect().bottom`))
    await shot('q16-day-look'); await key('Escape', 'Escape', 27); await clickKey('#clock3dkey'); await nap(400)
    check('and the calendar too', await inScreen('#cal3d')); await shot('q17-day-look-calendar'); await key('Escape', 'Escape', 27)
    await ev('drive.added', { letter: 'Q', kind: 'removable', ready: true, label: 'KINGSTON', has: ['pictures'] }); PC.sound.output = { ...PC.sound.output, volume: 30 }; await changed('sound', { key: 'down' }); await nap(400)
    check('the volume pop-up and AutoPlay\'s question stay on the screen there too', await inScreen('#vol3d') && await inScreen('#ap3d .ap')); await shot('q18-day-look-autoplay-volume', '#ap3d .ap,#vol3d:not([hidden])'); await tap('nothing', '#ap3d') }
  else check('the day look loads', false)
  check('the game mode look has no bar, so nothing of this shows there', !fs.readFileSync(path.join(LOOKS, 'games', 'index.html'), 'utf8').includes('app.js'))
  check('no request ever went anywhere but the stand-in shell (no real change on this PC)', asked.every(q => q.t !== 'shell.do' || typeof q.id === 'number' || /^(q|w|n|launcher:|f|tools:)\d+$/.test(q.id))) /* w: Windows settings (winset.js), n: notifications (notes.js) */
  check('no errors on the page', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch {} E.stdin.end(); web.close(); await nap(800); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
