// The whole-desktop edition's launcher, Run box and power menu (looks/shared/launcher.js) on the real screen: the real engine (temp data) and
// the real page (jarvis look) in headless Edge with the real graphics card, muted, on a fresh profile; nothing opens on the person's screen.
// A pretend shell core answers every request the page makes (320+ apps with long names and missing pictures, run.resolve and run.go for each
// kind of answer, the power choices) and only writes down what it was asked: no app is started and nothing is powered off, ever.
// Checks: nothing at all in the Alongside edition; the Win key, the bar's Apps key and Escape open and close it; search ranking; Enter starts
// the right app with the right request; File Explorer and Run go to Files and the Run box; pins and recent apps; the Run box says what will
// happen and does it; every power choice asks first, with buttons, and only then sends power.do; Tiffany and the home screen's apps go to the
// core too; Less motion.
//   node tests/shell-launcher-page-test.mjs           (temp folders only)
//   node tests/shell-launcher-page-test.mjs --shots   (also saves pictures of each case in shots\, named launcher-*)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const SPLIT = !process.argv.includes('--desk') /* the whole-desktop edition's bar has a window of its own (BarWindow.cs): checked on its page (&bar=1), as the host tells it ({t:'shell', barwin:true}). --desk: the bar drawn on the desktop's page, as with --bar-on-desk */, BARQ = SPLIT ? '?s=0&n=1&bar=1' : ''
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(ROOT, 'shots') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-launcher-'))), data = path.join(tmp, 'data'), home = path.join(tmp, 'home')
for (const d of [data, path.join(home, 'Desktop'), path.join(home, 'AppData', 'Local'), path.join(home, '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
const PINS = ['Chrome', 'Microsoft.VisualStudioCode', 'Spotify.Spotify_zpdnekdrzrea0!Spotify', 'Microsoft.Windows.Explorer', 'Steam', 'Discord', 'longname'].map(id => 'shell:AppsFolder\\' + id)
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high', pins: PINS }))

// ---- the pretend shell core's apps: real-looking ones the checks search for, and 300 more
const LONG = 'Contoso Enterprise Resource Planning Suite Professional Edition 2026 (x64) – Administrative Configuration Console'
const NAMED = [['Chrome', 'Google Chrome', 'desktop', ''], ['Chrome.Remote', 'Chrome Remote Desktop', 'desktop', 'Chrome Apps'], ['Microsoft.VisualStudioCode', 'Visual Studio Code', 'desktop', 'Visual Studio Code'], ['VisualStudio.17', 'Visual Studio 2022', 'desktop', ''],
  ['Google.AndroidStudio', 'Android Studio', 'desktop', 'Android Studio'], ['notepad', 'Notepad', 'store', ''], ['notepadpp', 'Notepad++', 'desktop', ''], ['mspaint', 'Paint', 'store', ''], ['Paint3D', 'Paint 3D', 'store', ''], ['Blender', 'Blender 4.2', 'desktop', 'Blender'],
  ['Blender.Uninstall', 'Uninstall Blender', 'desktop', 'Blender', { minor: true }], ['Spotify.Spotify_zpdnekdrzrea0!Spotify', 'Spotify', 'store', ''], ['Microsoft.Windows.Explorer', 'File Explorer', 'desktop', '', { special: 'files' }],
  ['Microsoft.Windows.Shell.RunDialog', 'Run', 'desktop', 'Windows Tools', { special: 'run' }], ['Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', 'Calculator', 'store', ''], ['snip', 'Snipping Tool', 'store', 'Windows Accessories'], ['charmap', 'Character Map', 'desktop', 'Windows Accessories'],
  ['Steam', 'Steam', 'desktop', 'Steam'], ['Discord', 'Discord', 'desktop', 'Discord Inc'], ['longname', LONG, 'desktop', 'Contoso Enterprise Applications and Utilities Collection Folder'], ['windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel', 'Settings', 'store', '']]
const A1 = ['Alpha', 'Beacon', 'Cobalt', 'Delta', 'Ember', 'Falcon', 'Granite', 'Harbor', 'Indigo', 'Juniper', 'Kestrel', 'Lumen', 'Meridian', 'Nimbus', 'Onyx', 'Prism', 'Quartz', 'Raven', 'Sierra', 'Tundra'], A2 = ['Mail', 'Notes', 'Maps', 'Player', 'Reader', 'Sync', 'Backup', 'Camera', 'Clock', 'Weather', 'Tasks', 'Wallet', 'Photos', 'Chat', 'Drive']
const MORE = A1.flatMap((a, i) => A2.map((b, j) => [`${a}.${b}`, `${a} ${b}`, (i + j) % 3 ? 'desktop' : 'store', j % 4 ? a + ' Software' : '']))
const APPS = [...NAMED, ...MORE].map(([id, name, kind, folder, o = {}]) => ({ id, name, kind, folder, ...o }))
const NOPIC = new Set(['Discord', 'Steam', 'charmap', ...MORE.filter((_, i) => i % 7 === 3).map(x => x[0])]) /* apps whose picture can't be made */
const COLORS = ['#1a73e8', '#0078d4', '#1db954', '#e87d0d', '#5865f2', '#d83b01', '#6b69d6', '#217346', '#478cbf', '#ff7139', '#a259ff', '#2b579a']
const pic = (c, l) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="14" fill="${c}"/><text x="32" y="43" font-family="Segoe UI,Arial" font-weight="700" font-size="28" text-anchor="middle" fill="#fff">${l}</text></svg>`)
const iconOf = id => { const a = APPS.find(x => x.id === id); if (!a || NOPIC.has(id)) return null; const n = [...id].reduce((s, c) => s + c.charCodeAt(0), 0); return pic(COLORS[n % COLORS.length], a.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()) }
// quick settings' state (as shell-motion-page-test): quick settings parks too, and its place overlaps the launcher's
const QS = { test: false, sound: { output: { id: '{spk}', name: 'Speakers', volume: 42, muted: false }, input: { id: '{mic}', name: 'Microphone', volume: 70, muted: false }, outputs: [{ id: '{spk}', name: 'Speakers', default: true }], inputs: [{ id: '{mic}', name: 'Microphone', default: true }] },
  wifi: { present: true, on: true, switchOff: false, state: 'connected', ssid: 'Home Fibre 5G', profile: 'Home Fibre 5G', signal: 88, secured: true, why: null }, net: { kind: 'wifi', internet: true }, radios: { airplane: false, wifi: 'on', bluetooth: 'on', mobile: 'none', access: 'Allowed' },
  bluetooth: { present: true, on: true, devices: [], why: null, open: 'ms-settings:bluetooth' }, battery: { present: false, open: 'ms-settings:batterysaver' }, power: { plan: 'Balanced', planId: 'x', canChange: true, mode: 'balanced', modeId: 'y', effective: 'balanced', open: 'ms-settings:powersleep' },
  brightness: { screens: [{ id: '\\\\.\\DISPLAY1', name: 'LG ULTRAGEAR', kind: 'external', supported: true, value: 70 }], open: 'ms-settings:display' }, nightLight: { on: false, open: 'ms-settings:nightlight' } }
// what run.resolve says for each kind of text
const RUN = {
  notepad: { kind: 'program', exe: 'C:\\Windows\\system32\\notepad.exe', args: '', found: 'search' },
  'C:\\Users': { kind: 'folder', path: 'C:\\Users' },
  'shell:RecycleBinFolder': { kind: 'shell', name: 'shell:RecycleBinFolder', parsing: '::{645FF040-5081-101B-9F08-00AA002F954E}', label: 'Recycle Bin' },
  'https://example.com': { kind: 'url', url: 'https://example.com' },
  'ms-settings:display': { kind: 'protocol', url: 'ms-settings:display', scheme: 'ms-settings', opensWith: 'Settings' },
  'ms-settings:privacy-webcam': { kind: 'protocol', url: 'ms-settings:privacy-webcam', scheme: 'ms-settings', opensWith: 'Privacy', own: 'Privacy', handled: 'winsettings', page: 'privacy' },
  'ms-windows-store:home': { kind: 'protocol', url: 'ms-windows-store:home', scheme: 'ms-windows-store', opensWith: 'Get apps', own: 'Get apps', handled: 'store' },
  'ms-settings:bluetooth': { kind: 'protocol', url: 'ms-settings:bluetooth', scheme: 'ms-settings', opensWith: 'Quick settings', own: 'Quick settings', handled: 'quick' },
  'D:\\Notes\\shopping list.txt': { kind: 'file', path: 'D:\\Notes\\shopping list.txt', opensWith: 'Notepad', found: 'path' },
  'shell:AppsFolder\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App': { kind: 'app', id: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' },
  'cmd /k echo a very long line of arguments that goes on and on and on to see that the words wrap inside the box instead of running out of it': { kind: 'program', exe: 'C:\\Windows\\system32\\cmd.exe', args: '/k echo a very long line of arguments that goes on and on and on to see that the words wrap inside the box instead of running out of it', found: 'search' },
}
const resolve = t => t.trim() === '' ? { kind: 'empty' } : RUN[t.trim()] ?? { kind: 'unknown', error: `Windows can't find '${t.trim()}'. Check the spelling and try again.` }
let UPDATES = true
const powerOptions = () => ({ menu: [{ action: 'sleep', label: 'Sleep' }, { action: 'hibernate', label: 'Hibernate' }, ...(UPDATES ? [{ action: 'update-shutdown', label: 'Update and shut down' }] : []), { action: 'shutdown', label: 'Shut down' }, ...(UPDATES ? [{ action: 'update-restart', label: 'Update and restart' }] : []), { action: 'restart', label: 'Restart' }],
  account: [{ action: 'lock', label: 'Lock' }, { action: 'signout', label: 'Sign out' }, { action: 'switchuser', label: 'Switch user' }], update: { pending: UPDATES } })
// the pretend core's answer to one request: never does anything, only answers
function core(q) {
  switch (q.do) {
    case 'windows': case 'tray': return { ok: true, data: [] }
    case 'bar.set': case 'tray.rects': return { ok: true, data: true }
    case 'apps.list': return { ok: true, data: { source: 'appsfolder', ready: true, ms: 650, count: APPS.length, apps: APPS.map(({ id, name, kind, folder, special, minor }) => ({ id, name, kind, ...(folder !== undefined ? { folder } : {}), ...(special ? { special } : {}), ...(minor ? { minor } : {}), icon: 'C:\\data\\shell\\icons\\' + id.length + '.png' })) } }
    case 'apps.icon': return { ok: true, data: { id: q.app, png: iconOf(q.app) } }
    case 'apps.launch': { const a = APPS.find(x => x.id === q.app); if (!a) return { ok: false, error: 'no app ' + q.app }; return { ok: true, data: a.special ? { id: a.id, handled: a.special, pid: 0 } : { id: a.id, how: a.kind === 'store' ? 'activate' : 'shortcut', pid: 4242 } } }
    case 'run.resolve': return { ok: true, data: resolve(q.text ?? '') }
    case 'run.go': { const d = { ...resolve(q.text ?? '') }; if (d.kind === 'unknown' || d.kind === 'empty') return { ok: true, data: { ...d, done: false, pid: 0, error: d.error ?? 'Type the name of a program, folder, document or website.' } }; if (d.kind === 'folder' || d.kind === 'shell') d.open = 'files'; if (d.kind === 'app') d.launch = { id: d.id, how: 'activate', pid: 77 }; return { ok: true, data: { ...d, done: true, pid: 99 } } }
    case 'power.options': return { ok: true, data: powerOptions() }
    case 'quick.state': return { ok: true, data: QS }
    case 'power.do': return { ok: true, data: { action: q.action, dry: true, would: q.action } } /* written down only: this pretend core never powers anything */
    default: return { ok: false, error: 'the pretend core does not know ' + q.do }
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
try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = [], asked = [], told = []; let answering = true
  cdpEars.add(m => { if (m.sessionId !== S) return
    if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') { E.stdin.write(s.slice(1) + '\n'); try { told.push(JSON.parse(s.slice(1))) } catch {} } else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); asked.push(q); /* on the bar's window, Files opens on the desktop's page: the bar asks it ({t:'bar.relay', fn:'browse'}) and it lists the folder there; the stand-in host plays that page's part */ if (q.t === 'bar.relay' && q.fn === 'browse') told.push({ t: 'files.list', path: q.args[0] }); if (q.t === 'shell.do' && answering) setTimeout(() => toPage({ t: 'shell.re', id: q.id, ...core(q) }), 5) } }
    if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  const until = async (f, ms = 30000) => { for (let i = 0; i < ms / 150; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  const shot = async (name, clip) => { if (!SHOTS) return; await nap(350); fs.mkdirSync(SHOTS, { recursive: true }); const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, 'launcher-' + name + '.png'), Buffer.from(r.result.data, 'base64'))
    const box = clip ?? await js(`(() => { const p = document.querySelector('.lpane:not([hidden]), .dlg-wrap .dlg'); if (!p) return null; const r = p.getBoundingClientRect(); return { x: Math.max(0, r.left - 40), y: Math.max(0, r.top - 40), width: Math.min(innerWidth, r.width + 80), height: Math.min(innerHeight - Math.max(0, r.top - 40), r.height + 260) } })()`)
    if (box) { const z = await cdp('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1 } }); fs.writeFileSync(path.join(SHOTS, 'launcher-' + name + '-near.png'), Buffer.from(z.result.data, 'base64')) } } /* the whole screen, and the panel up close */
  const key = async (key, code, vk, modifiers = 0, text) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, modifiers, ...(text ? { text, unmodifiedText: text } : {}) }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers }) }
  const enter = (mods = 0) => key('Enter', 'Enter', 13, mods, mods ? undefined : '\r'), esc = () => key('Escape', 'Escape', 27), down = () => key('ArrowDown', 'ArrowDown', 40), up = () => key('ArrowUp', 'ArrowUp', 38)
  const clear = () => js(`(() => { const f = document.activeElement; if (f?.tagName !== 'INPUT') return false; f.value = ''; f.dispatchEvent(new Event('input')); return true })()`)
  const type = async t => { await clear(); await cdp('Input.insertText', { text: t }); await nap(250) }
  const asks = what => asked.filter(q => q.t === 'shell.do' && q.do === what), last = what => asks(what).at(-1)
  /* where Files was opened: the old Files screen (the engine's files.list) or, in this edition, Files' own window (fileswin.js, shell.do files.list) */
  const relayed = () => asked.filter(q => q.t === 'bar.relay' && q.to === 'desk' && q.fn === 'emit').map(q => q.args?.[0]).filter(d => d?.t === 'files.open' || d?.t === 'shell.key').map(d => d.t === 'shell.key' ? 'home' : d.path ?? d.place) /* the bar's own page passes Files on to the desktop's page (fileswin.js), as it never draws Files itself */
  const opened = () => [...told.filter(m => m.t === 'files.list').map(m => m.path), ...asks('files.list').map(q => q.path ?? q.place), ...relayed()]
  const shutFiles = () => js(`window.__files?.close()`).then(() => nap(300))
  const ev = (e, data) => toPage({ t: 'shell.ev', ev: e, data }), winKey = action => ev('keys', { action })
  const L = () => js('window.__launcher.open'), names = () => js(`[...document.querySelectorAll('#lbody .lrow > b')].map(b => b.textContent)`)
  const top = async () => (await js(`document.querySelector('#lbody .lrow.on > b, #lbody .ltile.on > span')?.textContent ?? null`))
  const mouse = async (type, x, y, button = 'none', clickCount = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'left' ? 1 : button === 'right' ? 2 : 0 })
  const clickAt = async (sel, button = 'left') => { const p = await js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`); if (!p) return false; await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, button, 1); await mouse('mouseReleased', p.x, p.y, button, 1); await nap(200); return true }
  const clickText = (sel, t) => js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find(b => b.textContent.trim().startsWith(${JSON.stringify(t)})); if (!b) return false; b.click(); return true })()`)
  const inside = sel => js(`(() => { const p = document.querySelector(${JSON.stringify(sel)}); if (!p || p.hidden) return null; const r = p.getBoundingClientRect(), k = document.querySelector('#shelf3d')?.getBoundingClientRect() ?? document.querySelector('#ask').getBoundingClientRect(); const a = document.querySelector('#ask').getBoundingClientRect(), hi = Math.min(k.top, a.top), lo = Math.max(k.bottom, a.bottom); return { l: r.left >= 0, r: r.right <= innerWidth, t: r.top >= 0, b: r.bottom <= innerHeight, clear: r.bottom <= hi || r.top >= lo, gap: Math.round(r.bottom <= hi ? hi - r.bottom : r.top - lo), w: Math.round(r.width), h: Math.round(r.height) } })()`)
  const ok = b => b && b.l && b.r && b.t && b.b && b.clear && b.h > 80

  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html${BARQ}` }); if (SPLIT) await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 11, g: 13, b: 18, a: 1 } }) /* the bar's page is see-through: pictured over the desktop's own dark */; await nap(1200); E.stdin.write('{"t":"hello"}\n')
  check('the desktop page loads with the 3D bar on', await until('window.__bar3d?.on && window.__launcher', 30000), logs.join('\n') + errs.slice(-500))
  await until(`document.querySelector('#say') && !document.querySelector('#say').disabled`, 5000); await nap(2500)
  await js(`window.__heard = []; (async () => { const { on } = await import('/shared/link.js'); on('files.open', m => window.__heard.push(m)) })()`)

  // ---- the Alongside edition: nothing at all
  await toPage({ t: 'shell.key', action: 'launcher' }); await toPage({ t: 'shell.key', action: 'run' }); await toPage({ t: 'shell.key', action: 'power' }); await nap(300)
  check('without the whole-desktop edition the Win key, Win+R and Win+X open nothing', await L() === null && await js(`[...document.querySelectorAll('.lpane')].every(p => p.hidden) && !document.querySelector('#start3dkey')`))
  check('and the page asks the shell for nothing', !asked.some(q => q.t === 'shell.do'), JSON.stringify(asked.filter(q => q.t === 'shell.do')).slice(0, 300))

  // ---- the whole-desktop edition
  await toPage({ t: 'shell', on: true, barwin: SPLIT }); await nap(600); await until('window.__launcher.pins() === 7', 20000) /* the saved pins arrive with the engine's settings */
  check('linked, the page reads the list of apps once, ahead of time (so the launcher opens at once)', asks('apps.list').length === 1 && await js('window.__launcher.apps()') === APPS.length, asks('apps.list').length)
  check('requests carry ids of the launcher\'s own, so the bar\'s answers never mix with them', asks('apps.list').every(q => /^launcher:\d+$/.test(q.id)) && asks('windows').every(q => typeof q.id === 'number'))
  check('the 3D bar has an Apps key, first after the line, before the open apps', await js(`(() => { const c = [...document.querySelector('#shelf3d').children], k = document.querySelector('#start3dkey'); return !!k && !k.hidden && !!k.offsetParent && c.indexOf(k) === c.findIndex(n => n.classList?.contains('sep3d')) + 1 })()`))
  { const p = await js(`(() => { const r = document.querySelector('#start3dkey').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height - 22 } })()`); await mouse('mouseMoved', p.x, p.y); await nap(700) }
  check('under the hand the Apps key lifts and names itself, like the bar\'s other keys', await js(`document.querySelector('#tip3d').textContent`) === 'Apps · search, pinned, power' && (await js('window.__bar3d.springs()')).find(x => x[0] === 'start3dkey')?.[1] > .8)
  await shot('00-bar-apps-key', { x: 340, y: 760, width: 1240, height: 320 }); await mouse('mouseMoved', 960, 300); await nap(500)
  await winKey('launcher'); await nap(500)
  check('the Win key opens the launcher, with the typing in its search line', await L() === 'launcher' && await js(`document.activeElement?.id === 'lfind'`))
  let box = await inside('#launcher'); check('it stands on the screen, just above the 3D bar and its keys', ok(box) && box.gap < 60 && box.w >= 600, JSON.stringify(box))
  check('the Apps key is lit while it is open', await js(`document.querySelector('#start3dkey').getAttribute('aria-expanded') === 'true'`))
  check('pinned apps show first: your pins, the same as the home screen\'s Desktop and apps', JSON.stringify(await js(`[...document.querySelectorAll('#lbody .lgrid')[0].querySelectorAll('.ltile span')].map(s => s.textContent)`)) === JSON.stringify(['Google Chrome', 'Visual Studio Code', 'Spotify', 'File Explorer', 'Steam', 'Discord', LONG]))
  const allN = APPS.filter(a => !a.minor).length
  check('then every app, A to Z, with letters between, leaving out uninstallers and the like', await js(`document.querySelectorAll('#lbody .lrow').length`) === allN && (await js(`[...document.querySelectorAll('#lbody .lhead')].map(h => h.textContent)`)).includes('All apps · ' + allN) && !(await names()).includes('Uninstall Blender') && await js(`document.querySelectorAll('#lbody .lletter').length`) > 10)
  await nap(700); const icons1 = asks('apps.icon').length
  check('pictures are asked for only for the apps in view, not all 300', icons1 > 6 && icons1 < 90, icons1)
  check('each app asks with the field "app", as the core wants', asks('apps.icon').every(q => typeof q.app === 'string' && q.app.length))
  check('the pictures come in and show', await js(`[...document.querySelectorAll('#lbody .lico:not(.noimg)')].filter(i => getComputedStyle(i).backgroundImage.startsWith('url(')).length`) > 5)
  check('an app with no picture shows its first letter instead', await js(`(() => { const t = [...document.querySelectorAll('.ltile')].find(t => t.textContent.endsWith('Discord')); const i = t?.querySelector('.lico'); return i?.classList.contains('noimg') && i.textContent === 'D' })()`))
  check('a very long name is cut short on its tile (two lines) and stays inside it', await js(`(() => { const t = [...document.querySelectorAll('.ltile')].find(t => t.title.startsWith('Contoso')); const s = t.querySelector('span'), a = t.getBoundingClientRect(), b = s.getBoundingClientRect(); return s.scrollHeight > s.clientHeight + 2 && b.right <= a.right + 1 && b.bottom <= a.bottom + 1 })()`))
  await shot('01-empty')
  await js(`document.querySelector('#lbody').scrollTop = 1e6`); await nap(600)
  check('scrolling down asks for the pictures that come into view', asks('apps.icon').length > icons1 && asks('apps.icon').length < APPS.length, asks('apps.icon').length)
  await shot('02-all-apps-end'); await js(`document.querySelector('#lbody').scrollTop = 0`)

  // ---- search
  await type('vsc'); check('typing searches: "vsc" finds Visual Studio Code by its first letters', (await names())[0] === 'Visual Studio Code' && await top() === 'Visual Studio Code')
  await type('notepad'); let r = await names(); check('the exact name comes first: Notepad, then Notepad++', r[0] === 'Notepad' && r[1] === 'Notepad++', r.slice(0, 4))
  await type('chrome'); r = await names(); check('a name that starts with it comes before one with it as a later word', r[0] === 'Chrome Remote Desktop' && r[1] === 'Google Chrome', r.slice(0, 3))
  await type('paint'); r = await names(); check('"paint": Paint, then Paint 3D', r[0] === 'Paint' && r[1] === 'Paint 3D', r.slice(0, 3))
  await type('blender'); r = await names(); check('uninstallers and the like come last, after the app itself', r[0] === 'Blender 4.2' && r.at(-1) === 'Uninstall Blender', r)
  await type('accessories'); r = await names(); check('the Start folder an app sits in finds it too', r.includes('Snipping Tool') && r.includes('Character Map') && r.length === 2, r)
  await type('visual studio'); r = await names(); check('several words: both apps with both words', r[0] === 'Visual Studio Code' && r[1] === 'Visual Studio 2022', r.slice(0, 3))
  await type('studio'); r = await names(); check('equally good matches: a pinned app first, then the shorter name', r[0] === 'Visual Studio Code' && r[1] === 'Android Studio' && r[2] === 'Visual Studio 2022', r.slice(0, 4))
  await type('mail'); r = await names(); check('300 more apps are searched as quickly (20 "Mail" apps)', r.length === 20 && r.every(x => x.endsWith('Mail')), r.length)
  await type('code'); await shot('03-searching')
  check('the rows show the Start folder or the kind of app', await js(`[...document.querySelectorAll('#lbody .lrow')].find(x => x.querySelector('b').textContent === 'Visual Studio Code')?.querySelector('small').textContent`) === 'Visual Studio Code')
  await type('contoso'); check('a very long name in a row ends in "…" and stays inside the launcher', await js(`(() => { const b = document.querySelector('#lbody .lrow > b'), p = document.querySelector('#launcher').getBoundingClientRect(), r = b.getBoundingClientRect(); return b.scrollWidth > b.clientWidth && r.right <= p.right })()`)); await shot('04-long-name')

  // ---- the keyboard
  await type('studio'); r = await names(); await down(); check('Down moves to the next result', await top() === r[1], await top()); await down(); await up(); check('and Up back', await top() === r[1]); await down()
  let n0 = asks('apps.launch').length; await enter(); await nap(300)
  check('Enter starts the one picked, with apps.launch {app}', asks('apps.launch').length === n0 + 1 && last('apps.launch').app === 'VisualStudio.17' && !('path' in last('apps.launch')), JSON.stringify(last('apps.launch')))
  check('and the launcher closes, and says so', await L() === null && /Opening Visual Studio 2022/.test(await js(`document.querySelector('#toast').textContent`)))
  await winKey('launcher'); await nap(300); await type('studio'); r = await names()
  check('the app you started comes first among equally good matches next time, even before a pinned one', r[0] === 'Visual Studio 2022' && r[1] === 'Visual Studio Code', r.slice(0, 3))
  await type('vsc'); await enter(); await nap(300); check('Enter with nothing picked starts the top result', last('apps.launch').app === 'Microsoft.VisualStudioCode')
  await winKey('launcher'); await nap(400)
  check('recent apps show, newest first, under the pins (apps already pinned are left out)', JSON.stringify(await js(`(() => { const h = [...document.querySelectorAll('#lbody .lhead')].find(h => h.textContent === 'Recent'); return h ? [...h.nextElementSibling.querySelectorAll('.ltile span')].map(s => s.textContent) : null })()`)) === JSON.stringify(['Visual Studio 2022']))
  check('and are kept with the settings', told.filter(m => m.t === 'prefs' && m.prefs?.recentApps).at(-1)?.prefs.recentApps.slice(0, 2).join() === 'Microsoft.VisualStudioCode,VisualStudio.17')
  await shot('05-recent')

  // ---- the special ones: File Explorer opens Files, Run opens the Run box
  await type('file explorer'); n0 = opened().length; await enter(); await nap(600)
  check('File Explorer: the core says "handled: files", and Workstation\'s Files opens instead', last('apps.launch').app === 'Microsoft.Windows.Explorer' && opened().length > n0 && [home, 'home'].includes(opened().at(-1)) && await L() === null, JSON.stringify(opened().slice(n0))); await shutFiles()
  await winKey('launcher'); await nap(300); await type('run'); check('"run" finds the Run box', await top() === 'Run'); await enter(); await nap(500)
  check('Run: the core says "handled: run", and the Run box opens', last('apps.launch').app === 'Microsoft.Windows.Shell.RunDialog' && await L() === 'run' && await js(`document.activeElement?.id === 'runin'`))
  await esc(); await nap(200)

  // ---- nothing found
  await winKey('launcher'); await nap(300); await type('zzqxj')
  check('nothing found: it says so, with what you could do as buttons', await js(`(() => { const n = document.querySelector('.lnone'); return n && /No app called “zzqxj”/.test(n.textContent) && [...n.querySelectorAll('button')].map(b => b.textContent).join('|') === 'Try it in the Run box|Ask Tiffany' })()`))
  await shot('06-no-results')
  await enter(); await nap(400); check('Enter takes the first: the Run box, with the words already in it', await L() === 'run' && await js(`document.querySelector('#runin').value`) === 'zzqxj')
  await esc(); await winKey('launcher'); await nap(300); await type('what is the weather'); await clickText('.lnone button', 'Ask Tiffany'); await nap(300)
  check('Ask Tiffany puts the words in the ask bar for her', await L() === null && await js(`document.querySelector('#say').value`) === 'what is the weather' && await js(`document.activeElement?.id === 'say'`))
  await js(`(() => { const s = document.querySelector('#say'); s.value = ''; s.dispatchEvent(new Event('input')); s.blur() })()`)
  await winKey('launcher'); await nap(300); await type('C:\\Users'); check('a folder typed in the launcher is offered as the Run box would open it', await js(`document.querySelector('#lbody .lrunrow.on > b')?.textContent`) === 'C:\\Users')
  n0 = opened().length; await enter(); await nap(500)
  check('and opens in Files, never Explorer', last('run.go')?.text === 'C:\\Users' && opened().at(-1) === 'C:\\Users' && await L() === null); await shutFiles()

  // ---- pins
  await winKey('launcher'); await nap(300); await type('android')
  await mouse('mouseMoved', 900, 500); await js(`document.querySelector('#lbody .lrow').dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))`); await clickAt('#lbody .lrow.on .lpin')
  check('Pin on a row pins it, kept with the settings (the same pins as the home screen)', told.filter(m => m.t === 'prefs' && m.prefs?.pins).at(-1)?.prefs.pins.at(-1) === 'shell:AppsFolder\\Google.AndroidStudio')
  await clear(); await nap(200); check('and it shows with the pins', (await js(`[...document.querySelectorAll('#lbody .lgrid')[0].querySelectorAll('.ltile span')].map(s => s.textContent)`)).at(-1) === 'Android Studio')
  await shot('07-pinned')
  await clickAt('.ltile[title="Android Studio"]', 'right'); await nap(200)
  const m1 = await js(`[...document.querySelectorAll('.lmenu .pick1 b')].map(b => b.textContent)`); check('right-click on an app: Open, Unpin, Pin to bar (the 3D bar\'s pins: tests/shell-pins-page-test.mjs), Cancel, as buttons', JSON.stringify(m1) === JSON.stringify(['Open', 'Unpin', 'Pin to bar', 'Cancel']), JSON.stringify(m1))
  await shot('08-app-menu', { x: 520, y: 80, width: 880, height: 1000 })
  await clickText('.lmenu .pick1', 'Unpin'); await nap(200)
  check('Unpin takes it off again', !told.filter(m => m.t === 'prefs' && m.prefs?.pins).at(-1)?.prefs.pins.includes('shell:AppsFolder\\Google.AndroidStudio') && await L() === 'launcher')

  // ---- closing
  await esc(); await nap(200); check('Escape closes it', await L() === null && await js(`document.querySelector('#launcher').hidden && document.querySelector('#start3dkey').getAttribute('aria-expanded') === 'false'`))
  await clickAt('#start3dkey'); await nap(300); check('the bar\'s Apps key opens it', await L() === 'launcher')
  await clickAt('#start3dkey'); await nap(300); check('and again closes it, as Start did', await L() === null)
  await winKey('launcher'); await nap(200); await winKey('launcher'); await nap(200); check('the Win key again closes it too', await L() === null)
  await winKey('launcher'); await nap(200); await mouse('mouseMoved', 200, 300); await mouse('mousePressed', 200, 300, 'left', 1); await mouse('mouseReleased', 200, 300, 'left', 1); await nap(200)
  check('a click anywhere else closes it', await L() === null)
  await winKey('search'); await nap(200); check('Win+S opens it too, for searching', await L() === 'launcher'); await esc()

  // ---- the Run box
  await winKey('run'); await nap(400)
  check('Win+R opens the Run box, typing in its line', await L() === 'run' && await js(`document.activeElement?.id === 'runin'`))
  box = await inside('#runbox'); check('it stands on the screen above the bar', ok(box), JSON.stringify(box))
  const says = async t => { await type(t); await nap(250); return js(`(() => { const s = document.querySelector('#runsays'); return [s.textContent, s.className] })()`) }
  const KINDS = [['notepad', /^Starts notepad\.exe \(C:\\Windows\\system32\\notepad\.exe\)\.$/, 'go', 'program'], ['C:\\Users', /^Opens the folder C:\\Users in Files\.$/, 'go', 'folder'], ['shell:RecycleBinFolder', /^Opens Recycle Bin in Files\.$/, 'go', 'shell-place'],
    ['https://example.com', /^Opens https:\/\/example\.com in your web browser\.$/, 'go', 'web'], ['ms-settings:display', /^Opens Windows Settings\.$/, 'go', 'settings-link'],
    ['ms-settings:privacy-webcam', /^Opens Privacy in Workstation's Windows settings\.$/, 'go', 'settings-ours'], ['ms-windows-store:home', /^Opens Workstation's Get apps\.$/, 'go', 'store-ours'], ['ms-settings:bluetooth', /^Opens quick settings\.$/, 'go', 'quick-ours'], ['D:\\Notes\\shopping list.txt', /^Opens shopping list\.txt with Notepad\.$/, 'go', 'file'],
    ['shell:AppsFolder\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', /^Starts Calculator\.$/, 'go', 'store-app'], ['asdfgh', /^Windows can't find 'asdfgh'\. Check the spelling and try again\.$/, 'bad', 'not-found'], [Object.keys(RUN).at(-1), /^Starts cmd\.exe with “\/k echo a very long/, 'go', 'long']]
  for (const [t, want, tone, shotName] of KINDS) {
    const [w, c] = await says(t); check(`the Run box says what will happen: ${shotName}`, want.test(w) && c.includes(tone) && last('run.resolve')?.text === t, w + ' / ' + c)
    if (['program', 'folder', 'not-found', 'long', 'store-app', 'settings-link'].includes(shotName)) await shot('09-run-' + shotName)
  }
  check('long words wrap inside the box', await js(`(() => { const s = document.querySelector('#runsays').getBoundingClientRect(), b = document.querySelector('#runbox').getBoundingClientRect(); return s.right <= b.right && s.height > 30 })()`))
  await says(''); check('an empty line says what to type', /Type the name of a program/.test(await js(`document.querySelector('#runsays').textContent`)))
  check('every resolve asked with the field "text"', asks('run.resolve').every(q => typeof q.text === 'string'))
  await type('asdfgh'); n0 = asks('run.go').length; await enter(); await nap(400)
  check('Enter runs it (run.go {text}); when Windows can\'t find it the box stays, saying why', asks('run.go').length === n0 + 1 && last('run.go').text === 'asdfgh' && last('run.go').admin === false && await L() === 'run' && await js(`document.querySelector('#runsays').classList.contains('bad')`))
  await type('notepad'); await enter(10); await nap(400); check('Ctrl+Shift+Enter runs it as administrator', last('run.go').admin === true && last('run.go').text === 'notepad' && await L() === null)
  await winKey('run'); await nap(300); check('next time the Run box offers the last thing you ran', await js(`document.querySelector('#runin').value`) === 'notepad' && told.filter(m => m.t === 'prefs' && 'runLast' in (m.prefs ?? {})).at(-1)?.prefs.runLast === 'notepad')
  await type('C:\\Users'); n0 = opened().length; await enter(); await nap(400)
  check('a folder opens in Files (never Explorer)', opened().length === n0 + 1 && opened().at(-1) === 'C:\\Users' && await L() === null); await shutFiles()
  await winKey('run'); await nap(300); await type('shell:RecycleBinFolder'); await enter(); await nap(400)
  check('a place with no folder (Recycle Bin) is passed to Files as files.open', (await js('window.__heard')).some(m => m.t === 'files.open' && m.kind === 'shell' && m.name === 'Recycle Bin' && m.path.startsWith('::{645FF040')))
  await winKey('run'); await nap(300); await type('shell:AppsFolder\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App'); await enter(); await nap(400)
  check('an app\'s address runs it through the core', last('run.go').text.endsWith('Calculator_8wekyb3d8bbwe!App') && await L() === null && /Opening Calculator/.test(await js(`document.querySelector('#toast').textContent`)))
  const g0 = asks('run.go').length; await winKey('run'); await nap(200); await clickText('#runbox button', 'Cancel'); await nap(200); check('Cancel closes the Run box without running anything', await L() === null && asks('run.go').length === g0)

  // ---- the power menu
  n0 = asks('power.do').length
  await winKey('power'); await nap(500)
  const pw = await js(`[...document.querySelectorAll('#power .lpick')].map(b => [b.dataset.action, b.querySelector('b').textContent, b.querySelector('small').textContent])`)
  check('Win+X opens the power menu, as Windows allows it here', await L() === 'power' && asks('power.options').length === 1 && pw.map(x => x[1]).join('|') === 'Sleep|Hibernate|Update and shut down|Shut down|Update and restart|Restart|Lock|Sign out|Switch user', JSON.stringify(pw.map(x => x[1])))
  check('each choice says in plain words what it does', pw.every(x => x[2].length > 10))
  check('updates waiting: it says so, and offers Update and restart', await js(`!!document.querySelector('#power .lupd')`) && pw.some(x => x[0] === 'update-restart'))
  box = await inside('#power'); check('it stands on the screen above the bar', ok(box), JSON.stringify(box))
  await shot('10-power')
  await clickText('#power .lpick', 'Restart'); await nap(400)
  const q1 = await js(`(() => { const d = document.querySelector('.dlg-wrap .dlg'); return d && { title: d.querySelector('h3').textContent, text: d.querySelector('p')?.textContent, buttons: [...d.querySelectorAll('button')].map(b => b.textContent), focus: document.activeElement?.textContent } })()`)
  check('a choice asks once, with buttons to tap: Not now, Restart', q1?.title === 'Restart the PC?' && JSON.stringify(q1.buttons) === JSON.stringify(['Not now', 'Restart']), JSON.stringify(q1))
  check('the question starts on "Not now", so a stray Enter does nothing', q1?.focus === 'Not now')
  check('nothing is done before you answer', asks('power.do').length === n0)
  await shot('11-power-confirm')
  await clickText('.dlg button', 'Not now'); await nap(400); check('"Not now" does nothing', asks('power.do').length === n0 && !(await js(`!!document.querySelector('.dlg-wrap')`)))
  await winKey('power'); await nap(400); await clickText('#power .lpick', 'Restart'); await nap(300); await esc(); await nap(400)
  check('Escape on the question does nothing either', asks('power.do').length === n0 && !(await js(`!!document.querySelector('.dlg-wrap')`)))
  await winKey('power'); await nap(400); await clickText('#power .lpick', 'Update and restart'); await nap(300)
  check('Update and restart asks too, saying the updates install first', /installs the waiting updates/.test(await js(`document.querySelector('.dlg p').textContent`)))
  await clickText('.dlg button', 'Update and restart'); await nap(400)
  check('only after "Update and restart" is tapped: power.do {action:"update-restart"}, once (to the pretend core: written down, never done)', asks('power.do').length === n0 + 1 && last('power.do').action === 'update-restart' && !('dry' in last('power.do')))
  await winKey('power'); await nap(400); await clickText('#power .lpick', 'Sleep'); await nap(300)
  check('Sleep asks with Sleep ready to tap (it ends nothing)', JSON.stringify(await js(`[...document.querySelectorAll('.dlg button')].map(b => b.textContent)`)) === JSON.stringify(['Not now', 'Sleep']) && await js(`document.activeElement?.textContent`) === 'Sleep')
  await enter(); await nap(400); check('and Enter answers it: power.do {action:"sleep"}', asks('power.do').length === n0 + 2 && last('power.do').action === 'sleep')
  UPDATES = false; await winKey('launcher'); await nap(300); await clickAt('#lpower'); await nap(400)
  check('Power in the launcher opens the power menu; with no updates waiting, no update choices', await L() === 'power' && !(await js(`[...document.querySelectorAll('#power .lpick')].some(b => b.dataset.action.startsWith('update'))`)) && !(await js(`!!document.querySelector('#power .lupd')`)))
  check('and no stray words in it ("null", "undefined")', !/\b(null|undefined)\b/.test(await js(`document.querySelector('#power').textContent`)), await js(`document.querySelector('#power').textContent`))
  await shot('12-power-no-updates'); await esc(); await nap(200)
  check('power.do was never sent without a "yes"', asks('power.do').length === n0 + 2)

  // ---- Tiffany, and apps opened from the home screen
  n0 = asks('apps.launch').length; await toPage({ t: 'shell.launch', app: 'Spotify.Spotify_zpdnekdrzrea0!Spotify' }); await nap(300)
  check('Tiffany opening an app by voice goes to the core: apps.launch {app}', asks('apps.launch').length === n0 + 1 && last('apps.launch').app === 'Spotify.Spotify_zpdnekdrzrea0!Spotify')
  n0 = opened().length; await toPage({ t: 'shell.re', id: 'app.open', ok: true, data: { id: 'Microsoft.Windows.Explorer', handled: 'files', pid: 0 } }); await nap(300)
  check('File Explorer opened from the home screen (the host\'s "app.open") goes to Files too', opened().length === n0 + 1); await shutFiles()
  await toPage({ t: 'shell.re', id: 'app.open', ok: false, error: 'could not start Foo' }); await nap(200)
  check('and if an app would not start, it says so', /would not open: could not start Foo/.test(await js(`document.querySelector('#toast').textContent`)))
  await toPage({ t: 'shell.ev', ev: 'apps.launched', data: { app: 'Spotify.Spotify_zpdnekdrzrea0!Spotify', from: 'apps', how: 'activate', ok: false, pid: 0, error: 'Windows did not start it in time.', late: true } }); await nap(200)
  check('a start answered "under way" that fails later (apps.launched, late) says so by name', /Spotify would not open: Windows did not start it in time/.test(await js(`document.querySelector('#toast').textContent`)), await js(`document.querySelector('#toast').textContent`))
  await toPage({ t: 'shell.ev', ev: 'apps.launched', data: { app: 'ms-settings:', from: 'keys', how: 'protocol', ok: false, pid: 0, error: 'Bar', late: true } }); await nap(200)
  check('one from a key (Win+I) is named Settings', /Settings would not open: Bar/.test(await js(`document.querySelector('#toast').textContent`)))
  await toPage({ t: 'shell.ev', ev: 'apps.launched', data: { app: 'Spotify.Spotify_zpdnekdrzrea0!Spotify', from: 'apps', how: 'activate', ok: false, pid: 0, error: 'Twice', late: false } }); await nap(200)
  check('one whose answer already said it failed is not told twice', !/Twice/.test(await js(`document.querySelector('#toast').textContent`)))
  /* links Windows can't show without Explorer (ms-settings:..., the Store): the core says apps.handled and ours opens (Activate.cs) */
  await js(`(() => { window.__wsOwn = []; const w = window.__winset; window.__winsetWas = w; window.__winset = { ...(w ?? {}), open: p => (window.__wsOwn.push(p ?? null), true) } })()`)
  for (const [h, pg, want] of [['winsettings', 'privacy', 'privacy'], ['winsettings', null, 'display'], ['store', null, 'getapps'], ['security', null, 'security']]) {
    await toPage({ t: 'shell.ev', ev: 'apps.handled', data: { app: 'ms-settings:x', from: 'run', handled: h, page: pg, name: 'X' } }); await nap(150)
    check(`apps.handled ${h}${pg ? ' ' + pg : ''} opens our own Windows settings at ${want}`, (await js(`window.__wsOwn.at(-1)`)) === want, await js(`JSON.stringify(window.__wsOwn)`))
  }
  n0 = await js(`window.__wsOwn.length`); await toPage({ t: 'shell.ev', ev: 'apps.handled', data: { app: 'x', from: 'run' } }); await nap(150)
  check('an apps.handled that names nothing does nothing', (await js(`window.__wsOwn.length`)) === n0)
  n0 = asks('apps.launch').length; await toPage({ t: 'shell.re', id: 'app.open', ok: true, data: { id: 'windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel', handled: 'winsettings', pid: 0 } }); await nap(200)
  check('Windows\' Settings opened from the home screen opens ours', (await js(`window.__wsOwn.at(-1)`)) === 'display' && asks('apps.launch').length === n0)
  await js(`window.__winset = window.__winsetWas`)
  const voiceSrc = fs.readFileSync(path.join(APP, 'voice.mjs'), 'utf8'), hostSrc = fs.readFileSync(path.join(ROOT, 'src', 'Workstation.cs'), 'utf8')
  check('voice.mjs sends Tiffany\'s apps to the screen only in the whole-desktop edition', voiceSrc.includes("const WHOLE = process.env.WS_DESKTOP === 'whole'") && voiceSrc.includes("if (WHOLE && /^shell:AppsFolder\\\\/i.test(to)) return void say({ t: 'shell.launch', app: to.slice(17) })"))
  check('Workstation.exe sets WS_DESKTOP and passes apps to the core only with --shell', hostSrc.includes('if (shell) i.EnvironmentVariables["WS_DESKTOP"] = "whole";') && hostSrc.includes('if (shell && main.link != null && op != null && op.StartsWith("shell:AppsFolder\\\\")) { var d = new Dictionary<string, object> { { "id", "app.open" }, { "do", "apps.launch" }, { "app", op.Substring(17) } }; if (main.bar != null) main.ShellDo(d, main.bar.ToScreen, main.BarDevice, main.bar.Own); else main.ShellDo(d, main); }')) /* the answer goes where the launcher is: the bar's own window, or the main screen */

  // ---- apps installed or removed
  APPS.push({ id: 'New.App', name: 'Zephyr Paint Pro', kind: 'desktop', folder: '' }); const l0 = asks('apps.list').length; ev('apps.changed', { why: 'installed', added: ['New.App'], removed: [], count: APPS.length }); await nap(800)
  await winKey('launcher'); await nap(300); await type('zephyr'); check('a newly installed app shows (the list is read again when the core says it changed)', asks('apps.list').length === l0 + 1 && (await names())[0] === 'Zephyr Paint Pro')
  await esc()

  // ---- Less motion and the look
  const flipCalm = () => js(`(() => { const g = document.querySelector('#gear'); if (document.querySelector('#settings').hidden) g.click(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'Look')?.click(); const l = [...document.querySelectorAll('#settings label.set')].find(x => x.querySelector('b')?.textContent === 'Less motion'); if (!l) return null; l.querySelector('input').click(); const on = l.querySelector('input').checked; g.click(); return on })()`) /* Settings, Look, Comfort: Less motion, pressed as a person would (as in shell-bar-page-test) */
  if (SPLIT) { /* ---- parked: drawn ready where it opens, out of the bar window's shape (launcher.js twinOf, barwin.js park), as quick settings is */
    const meet = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], zoneNow = () => asked.filter(q => q.t === 'bar.zone').at(-1), toldPark = () => asked.filter(q => q.t === 'bar.park' && q.key === 'launcher').at(-1)
    const parked = () => js(`(() => { const p = window.__barwin.parked('launcher'), t = document.querySelector('#launcherpk'), r = t?.getBoundingClientRect(); return { p, all: window.__barwin.parkedAll(), twin: !!t && getComputedStyle(t).visibility === 'visible' && t.inert && !t.querySelector('[id]'), hidden: document.querySelector('#launcher').hidden, box: r && [r.left, r.top, r.right, r.bottom].map(Math.round), rise: !!t?.classList.contains('lrise'), rows: t?.querySelectorAll('.lrow').length } })()`)
    const grab = async b => (await cdp('Page.captureScreenshot', { format: 'png', clip: { x: b[0], y: b[1], width: b[2] - b[0], height: b[3] - b[1], scale: 1 } })).result.data
    const differ = (x, y) => js(`(async () => { const ld = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s }); const [a, b] = await Promise.all([ld(${JSON.stringify(x)}), ld(${JSON.stringify(y)})]); const c = document.createElement('canvas'); c.width = a.width; c.height = a.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(a, 0, 0); const A = g.getImageData(0, 0, c.width, c.height).data; g.clearRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0); const B = g.getImageData(0, 0, c.width, c.height).data; let n = 0, big = 0; for (let i = 0; i < A.length; i += 4) { const d = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); n++; if (d > 48) big++ } return { share: +(big / n).toFixed(4) } })()`)
    await mouse('mouseMoved', 960, 150); await winKey('launcher'); await nap(400); await esc(); await nap(200)
    let got1 = await until(`window.__barwin.parked('launcher')?.state === 'on'`, 9000), pk = await parked()
    check('closed, the launcher waits parked: drawn where it opens, nothing in it to press, the real one closed (put away last, so the place is its)', !!got1 && pk.twin && pk.hidden && pk.rows > 10 && await js(`window.__barwin.last()`) === 'launcher', JSON.stringify(pk))
    check('  its place is left out of the bar window\'s shape, the host is told where it is, and nothing else stays parked over it', !!pk.p && !zoneNow().rects.some(r => meet(r, pk.p.rect)) && JSON.stringify(toldPark()?.rect) === JSON.stringify(pk.p.rect) && pk.all.filter(x => x.key !== 'launcher' && x.state !== 'leaving').every(x => !meet(x.rect, pk.p.rect)), JSON.stringify({ zone: zoneNow()?.rects, told: toldPark(), pk }))
    check('  with motion, it waits in the first pose of its rise (small at the Apps key, faint, its rows not in yet)', pk.rise && await js(`(() => { const t = document.querySelector('#launcherpk'); return /scale/.test(t.style.transform) && +t.style.opacity < .3 })()`))
    await mouse('mouseMoved', 960, 400); await nap(200); check('  the pointer over the app where it waits does not send it away', (await parked()).p?.state === 'on')
    let a0 = asked.length; await winKey('launcher'); await nap(40)
    const op = await js(`({ open: window.__launcher.open, twin: [...document.querySelectorAll('#launcherpk')].some(t => getComputedStyle(t).visibility !== 'hidden') /* sent away: out of sight at once, removed a moment later */, rise: document.querySelector('#launcher').getAnimations().length > 0, keys: document.activeElement?.id === 'lfind', how: window.__lnTrace.at(-1)?.how, n: window.__lnTrace.length, last: window.__lnTrace.at(-1) })`)
    check('the Win key: the real launcher takes the copy\'s place at once and rises on from that pose, typing in its search line', op.open === 'launcher' && !op.twin && op.rise && op.keys && op.how === 'twin on', JSON.stringify(op))
    check('  the host hears it is no longer parked', asked.slice(a0).some(q => q.t === 'bar.park' && q.key === 'launcher' && q.rect === null))
    await nap(900); const real = await js(`(() => { const r = document.querySelector('#launcher').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round) })()`)
    check('  landed exactly where it waited', Math.abs(real[0] - (pk.p.rect[0] + 64)) <= 1 && Math.abs(real[1] - (pk.p.rect[1] + 56)) <= 1 && Math.abs(real[3] - pk.p.rect[3]) <= 1, JSON.stringify({ real, parked: pk.p.rect }))
    await esc(); await nap(200); await flipCalm(); await until(`document.body.classList.contains('still')`, 3000); await js(`window.__launcher.park(false); window.__launcher.park(true)`)
    got1 = await until(`window.__barwin.parked('launcher')?.state === 'on'`, 9000); pk = await parked()
    const before = pk.box && await grab(pk.box); await winKey('launcher'); await nap(300); const after = pk.box && await grab(pk.box), diff = before && after && await differ(before, after)
    check('Less motion: it waits exactly as it will stand, and opening changes almost nothing inside it (the typing caret)', !!got1 && !pk.rise && diff && diff.share < .02, JSON.stringify({ diff, pk }))
    if (SHOTS && before) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'launcher-parked-twin.png'), Buffer.from(before, 'base64')); fs.writeFileSync(path.join(SHOTS, 'launcher-parked-opened.png'), Buffer.from(after, 'base64')) }
    await esc(); await nap(200); await flipCalm(); await until(`!document.body.classList.contains('still')`, 3000)
    /* two parked places that overlap (quick settings' and the launcher's do): the one put away last gets it, the other steps aside and waits */
    await until(`window.__barwin.parked('launcher')?.state === 'on'`, 9000); const lrect = (await parked()).p?.rect
    const other = () => js(`(() => { const B = window.__barwin, r = ${JSON.stringify(lrect)}, n = document.createElement('i'); n.id = 'otherpk'; n.style.cssText = 'position:fixed;visibility:hidden'; document.body.append(n); B.used('other'); return B.park('other', [r[0] + 40, r[1] + 40, r[2] - 40, r[3]], () => { n.style.visibility = '' }, () => n.remove()) })()`)
    const first = await other(); await nap(250); const second = await other()
    const sw = await until(`window.__barwin.parked('other')?.state === 'on' && !window.__barwin.parked('launcher')`, 4000)
    check('two parked places overlap: the one put away last sends the other away, then takes the place (only one is drawn there)', first === false && second === true && !!sw, JSON.stringify({ first, second, all: await js(`window.__barwin.parkedAll()`) }))
    await nap(3500); check('  and the launcher waits while the place is taken (it does not draw a copy for nothing)', !(await js(`window.__barwin.parked('launcher')`)) && !(await js(`[...document.querySelectorAll('#launcherpk')].some(t => getComputedStyle(t).visibility !== 'hidden')`)))
    a0 = asked.length; await winKey('launcher'); await nap(350); const lr = await js(`(() => { const r = document.querySelector('#launcher').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round) })()`), z = zoneNow()
    check('  the launcher then opens drawn: the other copy goes, and the whole launcher is in the window\'s shape a few frames later', await L() === 'launcher' && !(await js(`window.__barwin.parked('other')`)) && z.rects.some(r => r[0] <= lr[0] && r[1] <= lr[1] && r[2] >= lr[2] && r[3] >= lr[3]), JSON.stringify({ lr, z: z?.rects, all: await js(`window.__barwin.parkedAll()`) }))
    await esc(); await nap(300)
  }
  check('Less motion switched on in Settings', await flipCalm() === true && await until(`document.body.classList.contains('still')`, 3000)); await winKey('launcher'); await nap(200)
  check('Less motion: the launcher appears without sliding in', await js(`getComputedStyle(document.querySelector('#launcher')).animationName === 'none' && !document.querySelector('#launcher').getAnimations({ subtree: true }).length`), await js(`document.body.className + ' ' + document.querySelector('#launcher').getAnimations({ subtree: true }).map(a => (a.effect.target.className || a.effect.target.id) + ':' + (a.animationName || a.transitionProperty || 'waapi')).join()`))
  await shot('13-less-motion'); await esc(); await winKey('power'); await nap(300); check('nor the power menu', await js(`getComputedStyle(document.querySelector('#power')).animationName === 'none' && !document.querySelector('#power').getAnimations().length`)); await esc(); check('and switched off again', await flipCalm() === false && await until(`!document.body.classList.contains('still')`, 3000))
  check('with motion it rises in on a spring (motion.js), its rows one after another', await js(`(async () => { window.__launcher.show('launcher'); const p = document.querySelector('#launcher'), a = p.getAnimations().length > 0 && p.querySelectorAll('.lrow, .ltile').length > 0 && [...p.querySelectorAll('.lrow, .ltile')].some(n => n.getAnimations().length); window.__launcher.close(); return a })()`))
  await js(`[...document.querySelectorAll('#nav button, #nav a')].find(b => /Overview/.test(b.textContent))?.click()`); await nap(1500) /* back to the home screen */
  await shot('14-jarvis-home', { x: 0, y: 0, width: 1920, height: 1080 })
  await winKey('launcher'); await nap(300); await shot('15-jarvis-home-open', { x: 0, y: 0, width: 1920, height: 1080 }); await esc()

  // ---- another look: the same launcher
  answering = true; await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/day/index.html${BARQ}` }); if (SPLIT) await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 11, g: 13, b: 18, a: 1 } }) /* the bar's page is see-through: pictured over the desktop's own dark */; await nap(1500); E.stdin.write('{"t":"hello"}\n')
  await until('window.__launcher && window.__bar3d', 30000); await nap(2500); await toPage({ t: 'shell', on: true, barwin: SPLIT }); await nap(600); await winKey('launcher'); await nap(800)
  box = await inside('#launcher'); check('in another look (day, with the bar at the top) it opens below the bar instead, clear of it', await L() === 'launcher' && ok(box) && box.h > 500, JSON.stringify(box)); await shot('16-day-look')
  await esc(); await winKey('power'); await nap(500); box = await inside('#power'); check('and the power menu too', ok(box), JSON.stringify(box)); await shot('17-day-power'); await esc()
  check('no stray "null" or "undefined" shown anywhere in the launcher, Run box or power menu', !/\b(null|undefined)\b/.test(await js(`[...document.querySelectorAll('.lpane')].map(p => p.textContent).join(' ')`)))
  check('no errors on the page', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch {} E.stdin.end(); web.close(); await nap(800); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
