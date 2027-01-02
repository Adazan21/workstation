// Get apps, Windows Security and Backup (app/looks/shared/winset-sys.js) on the real screen: the real engine (temp data) and the
// real page (jarvis look) in headless Edge with the real graphics card, muted, on a fresh profile; nothing opens on the person's
// screen and nothing on this PC is changed. A stand-in host plays the shell core's side: it answers every store., security. and
// backup. request from a pretend PC (30 search results with long names, 12 updates, no winget, Defender protected or not, a
// threat, OneDrive backing up or not), records each request (none ever reaches a real shell), and sends the core's events
// (install progress, scan progress, done).
// Checks: the three pages in Windows settings' list, searching, details, every install and update asking first with answers to
// tap, progress, stopping, no winget, the verdicts and what to fix, scans, the firewall switches (off warns first), restore
// points, the launcher opening these pages instead of Windows' apps, Less motion, and nothing overlapping or cut off.
//   node tests/shell-sysapps-page-test.mjs           (temp folders only)
//   node tests/shell-sysapps-page-test.mjs --shots   (also saves pictures of each page in shots\)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-sysapps-'))), data = path.join(tmp, 'data')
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

// ---- the pretend PC
const LONGN = 'Microsoft Visual Studio Code Insiders Edition with an extremely long name that keeps going and going, and then goes on a good while longer than any row could hold'
const NAMES = ['Steam', 'Discord', 'Blender', 'Brave Browser', 'OBS Studio', 'Visual Studio Code', 'Spotify - Music and Podcasts', 'GIMP', 'Zoom Workplace', 'Notepad++']
const results = () => Array.from({ length: 30 }, (_, i) => ({ name: i === 3 ? LONGN : NAMES[i % 10] + (i >= 10 ? ' ' + i : ''), id: i === 3 ? 'Microsoft.VisualStudioCode.Insiders.With.A.Long.Id' : i % 7 === 6 ? '9NCBCSZSJR' + String(i).padStart(2, '0') : 'Pub' + (i % 5) + '.' + NAMES[i % 10].replace(/\W/g, '') + i, version: i % 7 === 6 ? null : (i % 4 + 1) + '.' + i + '.0', source: i % 7 === 6 ? 'msstore' : 'winget', cut: i === 29, ...(i === 2 ? { match: 'Tag: 3d' } : {}) }))
const ups = () => ({ unknown: 2, updates: [...Array.from({ length: 11 }, (_, i) => ({ name: i === 4 ? 'Microsoft Visual C++ v14 Redistributable (x64) - 14.52.37025 and more words' : ['7-Zip 16.04 (x64)', 'GitHub CLI', 'Node.js', 'OBS Studio', 'x', 'Zoom', 'Notepad++ (64-bit x64)', 'Epic Games Launcher', 'Unity Hub 3.10.0', 'Vortex', 'WinRAR 5.50 (32-bit)'][i], id: 'App.Number' + i, version: i === 5 ? '5.14.7 (15877)' : i === 8 ? '< 3.21.0.65535' : '1.' + i, available: '2.' + i, source: 'winget', explicit: false, cut: false })), { name: 'Discord', id: 'Discord.Discord', version: '1.0.9', available: '1.0.9200', source: 'winget', explicit: true, cut: false }] })
const details = o => ({ id: 'Microsoft.VisualStudioCode', name: 'Microsoft Visual Studio Code', source: 'winget', version: '1.151.1', publisher: 'Microsoft Corporation', description: 'Microsoft Visual Studio Code is a code editor redefined and optimized for building and debugging modern web and cloud applications.\n\nIt is free and available on your favourite platform: Linux, macOS and Windows.', homepage: 'https://code.visualstudio.com/', license: 'Microsoft Software License', tags: ['developer-tools', 'editor', 'ide', 'typescript'], installerType: 'inno', released: '2026-12-19', pricing: null, category: null, notes: null, installed: null, update: null, ...o })
const storeOn = o => ({ test: false, winget: { present: true, path: 'C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps\\winget.exe', version: 'v1.30.320' }, busy: null, ...o })
const storeOff = () => ({ test: false, busy: null, winget: { present: false, why: 'Windows\' package manager (winget) isn\'t on this PC, so apps can\'t be found or installed here yet.', how: 'It comes with Microsoft\'s App Installer. "Get winget" asks Windows to set it up (it needs the internet), or download it yourself from aka.ms/getwinget and open the file.' } })
const fwp = (off = [], active = 'private') => ['domain', 'private', 'public'].map(id => ({ id, name: { domain: 'Work or school network', private: 'Private network (home)', public: 'Public network (cafés, airports)' }[id], plural: { domain: 'work or school networks', private: 'networks at home', public: 'public networks' }[id], on: !off.includes(id), active: id === active }))
const def = o => ({ present: true, running: true, mode: 'Normal', antivirus: true, realtime: true, tamper: true, cfa: 'off', version: '4.18.25080.5', signatures: { version: '1.443.512.0', updated: new Date(Date.now() - 5 * 3600e3).toISOString(), age: 0, outOfDate: false }, quickScan: { age: 1, end: new Date(Date.now() - 86400e3).toISOString() }, fullScan: { age: 20, end: new Date(Date.now() - 20 * 86400e3).toISOString() }, ...o })
const secOk = () => ({ test: false, defender: def(), threats: [{ id: '1', name: 'PUA:Win32/Presenoker', severity: 'low', status: 3, action: 'Locked away (quarantined)', active: false, when: new Date(Date.now() - 9 * 86400e3).toISOString(), files: ['C:\\Users\\me\\Downloads\\free-thing-setup.exe'] }], threatsWhy: null, others: [], firewall: { profiles: fwp(), others: [], why: null }, scanning: null, verdict: { ok: true, level: 'ok', title: 'Your PC is protected', by: 'Microsoft Defender', fix: [] } })
const secOff = () => ({ ...secOk(), defender: def({ realtime: false, tamper: false, signatures: { version: '1.441.0.0', updated: new Date(Date.now() - 10 * 86400e3).toISOString(), age: 10, outOfDate: true } }), firewall: { profiles: fwp(['private', 'public']), others: [], why: null },
  verdict: { ok: false, level: 'bad', title: '3 things to fix', by: null, fix: [{ level: 'bad', title: 'Real-time protection is off', text: 'Nothing is checking files as they arrive. Turn it back on.', action: { do: 'security.realtime', on: true, label: 'Turn on' } }, { level: 'fix', title: 'Virus definitions are 10 days old', text: 'Defender recognises new threats from these. Update them now.', action: { do: 'security.update', label: 'Update now' } }, { level: 'fix', title: 'The firewall is off for networks at home', text: 'You\'re on this kind of network now, and nothing is blocking unwanted connections.', action: { do: 'security.firewall', profile: 'private', on: true, label: 'Turn on' } }, { level: 'warn', title: 'The firewall is off for public networks', text: 'You\'re not on this kind of network now, but you\'d have no firewall if you were.', action: { do: 'security.firewall', profile: 'public', on: true, label: 'Turn on' } }, { level: 'warn', title: 'Tamper protection is off', text: 'Other apps could switch Defender\'s settings off. Windows only lets its own Security app turn this on.', action: null }] } })
const secThreat = () => ({ ...secOk(), threats: [{ id: '2', name: 'Trojan:Win32/Wacatac.B!ml with a long threat name', severity: 'severe', status: 1, action: 'Found, not dealt with yet', active: true, when: new Date(Date.now() - 600e3).toISOString(), files: ['C:\\Users\\me\\Downloads\\totally-real-game-crack\\setup.exe', 'C:\\Users\\me\\AppData\\Local\\Temp\\x.dll'] }, ...secOk().threats],
  verdict: { ok: false, level: 'bad', title: 'Your PC needs you now', by: 'Microsoft Defender', fix: [{ level: 'bad', title: 'A threat needs you', text: 'Microsoft Defender found something it hasn\'t dealt with: Trojan:Win32/Wacatac.B!ml with a long threat name.', action: { do: 'security.remove', label: 'Remove threats' } }] } })
const fold = (...yes) => ['Desktop', 'Documents', 'Pictures'].map(n => ({ id: n.toLowerCase(), name: n, path: (yes.length ? 'C:\\Users\\me\\OneDrive\\' : 'C:\\Users\\me\\') + n, backedUp: yes.includes(n) }))
const bakOn = () => ({ test: false, onedrive: { installed: true, running: true, signedIn: true, accounts: [{ kind: 'personal', folder: 'C:\\Users\\me\\OneDrive', email: 'alexandra.very.long.address@outlook.com' }], folders: fold('Desktop', 'Documents', 'Pictures'), on: 'all' }, fileHistory: { state: 'off', target: null, last: null, problem: null }, restore: { last: { when: new Date(Date.now() - 2 * 86400e3).toISOString(), name: 'Windows Update' }, recent: [{ when: new Date(Date.now() - 2 * 86400e3).toISOString(), name: 'Windows Update' }, { when: new Date(Date.now() - 5 * 86400e3).toISOString(), name: 'Scheduled Checkpoint' }] }, verdict: { ok: true, level: 'ok', title: 'Your files are backed up to OneDrive', fix: [] } })
const bakOff = () => ({ test: false, onedrive: { installed: true, running: false, signedIn: false, accounts: [], folders: fold(), on: 'none' }, fileHistory: { state: 'not-set-up', target: null, last: null, problem: null }, restore: { last: null, recent: [] },
  verdict: { ok: false, level: 'fix', title: 'Your files aren\'t backed up', fix: [{ level: 'fix', title: 'Back up your Desktop, Documents and Pictures', text: 'Sign in to OneDrive, then choose Manage backup in its settings.', action: { do: 'backup.open', what: 'onedrive', label: 'Open OneDrive' } }, { level: 'warn', title: 'No restore point lately', text: 'A restore point lets Windows go back to how it was if an update or a driver goes wrong.', action: { do: 'backup.restorepoint', label: 'Create one' } }] } })
let PC = { store: storeOn(), details: details(), sec: secOk(), backup: bakOn(), real: false }

if (true) try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = [], asked = []
  const reply = q => {
    const d = (() => { switch (q.do) {
      case 'windows': case 'tray': return []
      case 'quick.state': return { test: false, sound: null, wifi: { present: false, on: false, state: 'none', why: 'no-service' }, net: { kind: 'wired', internet: true }, radios: {}, bluetooth: { present: false }, battery: { present: false }, power: {}, brightness: { screens: [] }, nightLight: { on: false } }
      case 'store.state': return PC.store
      case 'store.search': return { query: q.query, results: results().map(r => q.source ? { ...r, source: q.source } : r), more: true, note: null }
      case 'store.details': return PC.details
      case 'store.updates': return ups()
      case 'store.install': case 'store.update': return PC.real ? { started: true, job: 'j1', n: q.all ? 11 : 1 } : { dry: true, would: { run: 'winget ' + q.do } }
      case 'store.cancel': return { stopped: true }
      case 'store.getwinget': return PC.real ? { started: true, job: 'j9' } : { dry: true, would: {} }
      case 'security.state': return PC.sec
      case 'security.scan': return PC.real ? { started: true, kind: q.kind, expected: 180 } : { dry: true, would: {} }
      case 'security.update': return PC.real ? { started: true } : { dry: true, would: {} }
      case 'security.scan.stop': return { stopped: true }
      case 'security.firewall': case 'security.realtime': case 'security.remove': return { done: true, asked: true }
      case 'backup.state': return PC.backup
      case 'backup.restorepoint': return { done: true, asked: true, made: true, last: { when: new Date().toISOString(), name: 'Made in Workstation' } }
      case 'backup.open': return { dry: true, would: 'open ' + q.what }
      case 'win.apps.list': return { count: 2, apps: [{ id: 'reg:pc64:code', name: 'Microsoft Visual Studio Code', publisher: 'Microsoft Corporation', version: '1.150', kind: 'desktop', where: 'pc', size: 400e6, installed: '2026-11-01', canRemove: true }, { id: 'reg:pc64:steam', name: 'Steam', publisher: 'Valve', version: '2.10', kind: 'desktop', where: 'pc', size: 1e9, installed: '2026-01-01', canRemove: true }] }
      case 'win.display': return { test: false, topology: 'extend', nightLight: { on: false }, keep: null, screens: [{ id: 'm1', number: 1, name: 'Monitor', main: true, builtin: false, device: '\\\\.\\DISPLAY1', x: 0, y: 0, width: 2560, height: 1440, hz: 144, orientation: 0, scale: 100, recommendedScale: 100, scales: [100, 125], nativeWidth: 2560, nativeHeight: 1440, hdr: { supported: false, on: false }, sizes: [{ width: 2560, height: 1440, hz: [144, 60], native: true }] }] }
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
  await toPage({ t: 'shell', on: true }); await nap(800)
  const W = id => js(`window.__winset.open(${JSON.stringify(id)})`)
  const load = id => js(`window.__winset.made.load(${JSON.stringify(id)})`).then(() => nap(300))
  const dlg = () => js(`(() => { const d = document.querySelector('.dlg-wrap.on .dlg'); return d ? { title: d.querySelector('h3')?.textContent, text: d.querySelector('p')?.textContent, btns: [...d.querySelectorAll('.btn')].map(b => b.textContent) } : null })()`)
  const answer = async yes => { await tapText('.dlg-wrap.on .btn', yes); await nap(350) }
  const toastText = () => js(`document.querySelector('#toast')?.textContent ?? ''`)
  const cls = sel => js(`document.querySelector(${JSON.stringify(sel)})?.className ?? ''`)
  const n0 = () => asked.length

  // ---- Get apps
  check('the whole-desktop edition: Windows settings opens', await W('display') === true && !(await js(`document.querySelector('#winset').hidden`)))
  check('its Windows pages end with Get apps, Windows Security and Backup (Workstation\'s own page follows them)', JSON.stringify((await js(`[...document.querySelectorAll('#winset .ws-tab b')].map(b => b.textContent)`)).filter(t => t !== 'Workstation').slice(-3)) === '["Get apps","Windows Security","Backup"]')
  check('and its stylesheet loads with them', await until(`!!document.querySelector('link[data-winset-sys]') && [...document.styleSheets].some(s => /winset-sys/.test(s.href ?? ''))`, 5000))
  await go('getapps'); await nap(600)
  check('Get apps asks the shell for winget, then the updates', asks('store.state').length >= 1 && asks('store.updates').length === 1)
  check('a search box and a Search button', await js(`!!document.querySelector('#winset input[data-k=find]') && !!document.querySelector('#winset [data-k=search]')`))
  check('the updates waiting: 12, each with its versions, and Update all', await js(`document.querySelectorAll('#winset [data-app^="up:"]').length`) === 12 && /Updates \(12\)/.test(await text('#winset .ws-h4row h4')) && /5\.14\.7 \(15877\) → 2\.5/.test(await text('#winset .ws-main')) && await js(`!!document.querySelector('#winset [data-k=all]')`))
  check('it says 2 more apps don\'t say their version', /2 more apps don't say which version/.test(await text('#winset .ws-main')))
  check('an update that must be asked for by name says so', /update it on its own/.test(await text('#winset [data-app="up:Discord.Discord"]')))
  await tidy('Get apps, updates waiting'); await shot('s01-getapps-updates-waiting')
  await js(`(() => { const i = document.querySelector('#winset input[data-k=find]'); i.focus(); i.value = ''; })()`); await type('steam'); await key('Enter', 'Enter', 13); await nap(600)
  check('typing and Enter searches for it', last('store.search')?.query === 'steam' && last('store.search').source === undefined, last('store.search'))
  check('30 results, each with Details and Install', await js(`document.querySelectorAll('#winset .ws-find[data-app^="winget:"], #winset .ws-find[data-app^="msstore:"]').length`) === 30 && await js(`document.querySelectorAll('#winset [data-k^="more:"]').length`) === 30)
  check('each says its id, version and where it\'s from', /Pub1\.Discord1 · version 2\.1\.0 · winget/.test(await text('#winset .ws-main')) && /9NCBCSZSJR06 · Microsoft Store/.test(await text('#winset .ws-main')))
  check('the long name stays on one line, cut with … (not over the buttons)', await js(`(() => { const b = [...document.querySelectorAll('#winset .ws-find .ws-name b')].find(x => x.textContent.startsWith('Microsoft Visual Studio Code Insiders')); return !!b && getComputedStyle(b).textOverflow === 'ellipsis' && b.scrollWidth > b.clientWidth && b.getBoundingClientRect().height < 30 })()`))
  check('a name winget cut short can\'t be installed', /Name cut short/.test(await text('#winset .ws-main')) && !(await js(`!!document.querySelector('#winset [data-k="get:${results()[29].id}"]')`)))
  check('it says more were found than shown', /add a word to narrow it down/.test(await text('#winset .ws-main')))
  check('the rows don\'t overlap', !(await overlapIn('#winset .ws-find')))
  await tidy('Get apps, 30 results'); await shot('s02-getapps-search-results')
  await choose('Where to look', 'msstore'); await nap(500); check('choosing the Microsoft Store searches it again', last('store.search')?.source === 'msstore')
  await choose('Where to look', ''); await nap(500)
  const first = results()[0]
  let k = n0(); await tap('get:' + first.id); await nap(300); let D0 = await dlg()
  check('Install asks first, with two answers to tap', D0?.title === 'Install Steam?' && JSON.stringify(D0.btns) === '["Not now","Install"]' && /winget downloads it/.test(D0.text), D0)
  await answer('Not now'); check('Not now: nothing is installed', !asked.slice(k).some(q => q.do === 'store.install'))
  await tap('get:' + first.id); await nap(300); await answer('Install')
  check('Install: the shell is asked to install it, from its source', last('store.install')?.app === first.id && last('store.install').source === 'winget' && last('store.install').name === 'Steam', last('store.install'))
  await nap(300); check('the test copy says nothing was installed', /Test copy: nothing was installed/.test(await toastText()))
  PC.real = true
  await tap('get:' + first.id); await nap(300); await answer('Install'); await nap(300)
  check('a real install: a progress card at once', /Installing Steam/.test(await text('#winset .ws-prog b')) && /Getting ready/.test(await text('#winset .ws-prog small')))
  await ev('store.progress', { job: 'j1', kind: 'install', app: first.id, name: 'Steam', source: 'winget', i: 1, n: 1, step: 'download', percent: 45, got: 45e6, total: 100e6 }); await nap(400)
  check('downloading: the bar shows 45%, with how much', await js(`Math.round(parseFloat(document.querySelector('#winset .ws-prog .ws-bar i').style.width))`) === 45 && /of .*· 45%/.test(await text('#winset .ws-prog .ws-amount')) && /Downloading/.test(await text('#winset .ws-prog')))
  check('and a Stop button', await js(`!!document.querySelector('#winset .ws-prog [data-k=stop]')`))
  await tidy('Get apps, installing'); await shot('s04-getapps-installing-progress')
  await ev('store.progress', { job: 'j1', kind: 'install', app: first.id, name: 'Steam', source: 'winget', i: 1, n: 1, step: 'install', percent: null }); await nap(300)
  check('installing: the bar keeps moving (nobody knows how far), and it warns about Windows\' question', await js(`document.querySelector('#winset .ws-prog .ws-bar').classList.contains('busy')`) && /may ask Windows for permission/.test(await text('#winset .ws-prog')))
  await tap('stop'); check('Stop asks the shell to stop winget', !!last('store.cancel'))
  const upN = asks('store.updates').length
  await ev('store.done', { job: 'j1', kind: 'install', ok: [first.id], failed: [] }); await nap(500)
  check('done: "Installed.", the card goes, and the updates are read again', /Installed\./.test(await toastText()) && !(await js(`!!document.querySelector('#winset .ws-prog')`)) && asks('store.updates').length > upN)
  await ev('store.progress', { job: 'j2', kind: 'install', app: 'x', name: 'Discord', i: 1, n: 1, step: 'failed', error: 'The app\'s own installer stopped with an error (1603).' }); await nap(300)
  check('a failed install says why, in plain words', /stopped with an error \(1603\)/.test(await text('#winset .ws-prog')))
  await ev('store.done', { job: 'j2', kind: 'install', ok: [], failed: [{ id: 'x', name: 'Discord', error: 'The app\'s own installer stopped with an error (1603).' }] }); await nap(400)
  check('and the note says which app and why', /Discord: The app's own installer stopped/.test(await toastText()))
  /* details */
  await tap('more:' + results()[5].id); await nap(600)
  check('Details asks winget about that app', last('store.details')?.app === results()[5].id && last('store.details').source === 'winget')
  check('the details: name, publisher, version, where from, Install', /Microsoft Visual Studio Code/.test(await text('#winset .ws-dhead b')) && /Microsoft Corporation · version 1\.151\.1 · from winget/.test(await text('#winset .ws-dhead small')) && await js(`!!document.querySelector('#winset [data-k=install]')`))
  check('its description in two paragraphs, its facts and tags', await js(`document.querySelectorAll('#winset .ws-desc').length`) === 2 && JSON.stringify((await rows()).slice(0, 4)) === '["Licence","Home page","Installer","Released"]' && await js(`document.querySelectorAll('#winset .ws-tags span').length`) === 4, await rows())
  check('no search results or updates behind it', !(await js(`!!document.querySelector('#winset [data-k^="more:"], #winset [data-app^="up:"]')`)))
  await tidy('Get apps, details'); await shot('s03-getapps-app-details')
  PC.details = details({ installed: '1.150', update: '1.151.1' }); await tap('back'); await nap(300); await tap('more:' + results()[5].id); await nap(600)
  check('installed with an update: "Update to 1.151.1" and "Uninstall in Apps"', /Update to 1\.151\.1/.test(await text('#winset [data-k=update]')) && await js(`!!document.querySelector('#winset [data-k=uninstall]')`))
  await tap('update'); await nap(300); D0 = await dlg(); check('Update asks first', /^Update /.test(D0?.title ?? ''), D0); await answer('Update')
  check('then asks the shell to update it', last('store.update')?.app === results()[5].id)
  await ev('store.done', { job: 'j3', kind: 'update', ok: ['x'], failed: [] }); await nap(500)
  await tap('uninstall'); await nap(700)
  check('Uninstall in Apps: the Apps page, finding that app (uninstalling stays there, asking first)', await page() === 'apps' && await js(`document.querySelector('#winset input[data-k=find]')?.value`) === 'Microsoft Visual Studio Code' && await js(`document.querySelectorAll('#winset .ws-app').length`) === 1)
  await go('getapps'); await nap(400); await tap('back'); await nap(300)
  await tap('all'); await nap(300); D0 = await dlg(); check('Update all asks first: 11 apps (not the one winget wants by name)', D0?.title === 'Update 11 apps?', D0); await answer('Update all')
  check('then asks the shell to update them all', last('store.update')?.all === true)
  await ev('store.progress', { job: 'j4', kind: 'update', app: 'App.Number2', name: 'Node.js', source: 'winget', i: 3, n: 11, step: 'download', percent: 80, got: 24e6, total: 30e6 }); await nap(300)
  check('updating all: which one, and how many', /Updating Node\.js \(3 of 11\)/.test(await text('#winset .ws-prog b')))
  check('and Update all is gone while it works', !(await js(`!!document.querySelector('#winset [data-k=all]')`)))
  await ev('store.done', { job: 'j4', kind: 'update', ok: Array(11).fill('x'), failed: [] }); await nap(400); check('done: "11 apps updated."', /11 apps updated/.test(await toastText()))
  /* no winget */
  PC.store = storeOff(); await load('getapps')
  check('no winget: it says so plainly, and how to get it', /winget isn't on this PC/.test(await text('#winset .ws-status b')) && /aka\.ms\/getwinget/.test(await text('#winset .ws-status')))
  check('no search box, and "Get winget"', !(await js(`!!document.querySelector('#winset input[data-k=find]')`)) && await js(`!!document.querySelector('#winset [data-k=getwinget]')`))
  await tidy('Get apps, no winget'); await shot('s05-getapps-no-winget')
  await tap('getwinget'); await nap(300); D0 = await dlg(); check('Get winget asks first', D0?.title === 'Set up winget?' && JSON.stringify(D0.btns) === '["Not now","Set it up"]'); await answer('Set it up')
  check('then asks the shell', !!last('store.getwinget')); PC.store = storeOn(); await load('getapps')

  // ---- Windows Security
  PC.real = false
  await go('security'); await nap(500)
  check('Windows Security asks the shell', asks('security.state').length >= 1)
  check('protected: "Your PC is protected", green, by Microsoft Defender', await text('#winset .ws-status b') === 'Your PC is protected' && (await cls('#winset .ws-status')).includes(' on') && /Protected by Microsoft Defender/.test(await text('#winset .ws-status')))
  check('nothing to fix is listed', !(await js(`!!document.querySelector('#winset .ws-fix')`)))
  check('quick and full scan buttons', await js(`!!document.querySelector('#winset [data-k=quick]') && !!document.querySelector('#winset [data-k=full]')`))
  check('the protection rows', JSON.stringify((await rows()).slice(0, 7)) === '["Quick scan","Full scan","Microsoft Defender","Real-time protection","Virus definitions","Controlled folder access","Tamper protection"]', await rows())
  check('an old threat, locked away', /Presenoker/.test(await text('#winset .ws-threat')) && /Locked away/.test(await text('#winset .ws-threat .ws-act')) && !(await cls('#winset .ws-threat')).includes('live'))
  check('three firewall switches, all on, the network you\'re on marked', await js(`[...document.querySelectorAll('#winset [data-k^="fw:"]')].map(i => i.checked).join()`) === 'true,true,true' && /Private network \(home\) · you're on one now/.test(await text('#winset .ws-main')))
  await tidy('Security, protected'); await shot('s06-security-protected')
  PC.sec = secOff(); await load('security')
  check('something off: "3 things to fix", red (the worst needs you now)', await text('#winset .ws-status b') === '3 things to fix' && (await cls('#winset .ws-status')).includes('bad'))
  check('the list: most important first, each with its level', await js(`[...document.querySelectorAll('#winset .ws-fix')].map(f => f.dataset.level).join()`) === 'bad,fix,fix,warn,warn')
  check('real-time protection off has "Turn on" there and in its row', await js(`!!document.querySelector('#winset [data-k="fix:0"]') && !!document.querySelector('#winset [data-k=realtime]')`))
  check('the definitions\' age is said', /10 days ago/.test(await text('#winset .ws-main')))
  check('the two firewalls that are off show off', await js(`[...document.querySelectorAll('#winset [data-k^="fw:"]')].map(i => i.checked).join()`) === 'true,false,false')
  await tidy('Security, something off'); await shot('s07-security-something-off')
  await tap('fix:0'); await nap(300); D0 = await dlg(); check('Turn on asks first, saying Windows will ask too', D0?.title === 'Turn real-time protection on?' && /permission/.test(D0.text)); await answer('Turn on')
  check('then asks the shell to turn it on', last('security.realtime')?.on === true, last('security.realtime'))
  await tap('fix:1'); await nap(300); check('Update now (from the list) asks the shell to update the definitions, without a question', !!last('security.update'))
  k = n0(); await tap('fw:private'); await nap(400); check('switching a firewall on asks the shell at once', last('security.firewall')?.profile === 'private' && last('security.firewall').on === true)
  PC.sec = secOk(); await load('security')
  k = n0(); await tap('fw:public'); await nap(300); D0 = await dlg()
  check('switching a firewall off warns first, with "Keep it on"', D0?.title === 'Turn the firewall off for public networks?' && JSON.stringify(D0.btns) === '["Keep it on","Turn off"]', D0)
  await answer('Keep it on'); await nap(300); check('Keep it on: nothing asked, and the switch is back on', !asked.slice(k).some(q => q.do === 'security.firewall') && await js(`document.querySelector('#winset [data-k="fw:public"]').checked`))
  PC.sec = secThreat(); await load('security')
  check('a threat: "Your PC needs you now", red', await text('#winset .ws-status b') === 'Your PC needs you now' && (await cls('#winset .ws-status')).includes('bad'))
  check('the threat is listed in red, with what happened and its file', (await cls('#winset .ws-threat')).includes('live') && /Found, not dealt with yet/.test(await text('#winset .ws-threat.live')) && /totally-real-game-crack/.test(await text('#winset .ws-threat.live')))
  await tidy('Security, a threat'); await js(`document.querySelector('#winset .ws-main').scrollTop = 0`); await shot('s08-security-threat-found')
  await tap('fix:0'); await nap(300); D0 = await dlg(); check('Remove threats asks first', D0?.title === 'Remove the threats?'); await answer('Remove threats'); check('then asks the shell', !!last('security.remove'))
  PC.sec = secOk(); await load('security'); PC.real = true
  await tap('quick'); await nap(300); D0 = await dlg(); check('Quick scan asks first', D0?.title === 'Run a quick scan?' && JSON.stringify(D0.btns) === '["Not now","Scan"]'); await answer('Scan')
  check('then asks the shell for a quick scan', last('security.scan')?.kind === 'quick')
  await ev('security.scan', { step: 'scanning', kind: 'quick', seconds: 75, percent: 40, estimated: true, asked: false }); await nap(400)
  check('scanning: about 40%, how long so far, the bar at 40%', /Quick scan running… about 40%/.test(await text('#winset .ws-prog b')) && /1 min 15 s so far/.test(await text('#winset .ws-prog')) && await js(`Math.round(parseFloat(document.querySelector('#winset .ws-prog .ws-bar i').style.width))`) === 40)
  check('it says the percent is worked out from the last scan (honest)', /from how long the last scan took/.test(await text('#winset .ws-prog')))
  await tidy('Security, scanning'); await shot('s09-security-scanning')
  await tap('stopscan'); check('Stop scan asks the shell', !!last('security.scan.stop'))
  const sN = asks('security.state').length
  await ev('security.scan', { step: 'done', kind: 'quick', seconds: 160, percent: 100, threats: 0 }); await nap(500)
  check('done: "no threats found", and it reads again', /no threats found/.test(await toastText()) && asks('security.state').length > sN && !(await js(`!!document.querySelector('#winset .ws-prog')`)))
  PC.real = false

  // ---- Backup
  await go('backup'); await nap(500)
  check('Backup asks the shell', asks('backup.state').length >= 1)
  check('on: "Your files are backed up to OneDrive", green', await text('#winset .ws-status b') === 'Your files are backed up to OneDrive' && (await cls('#winset .ws-status')).includes(' on'))
  check('Desktop, Documents and Pictures backed up', JSON.stringify((await rows()).slice(0, 3)) === '["Desktop","Documents","Pictures"]' && await js(`[...document.querySelectorAll('#winset .ws-on')].filter(x => x.textContent === 'Backed up').length`) === 3)
  check('signed in as, and the last restore point', /Signed in as alexandra/.test(await text('#winset .ws-main')) && /Windows Update/.test(await text('#winset .ws-main')))
  check('it says plainly what only Windows\' own Settings can do', /can't open without Explorer/.test(await text('#winset .ws-main')))
  await tidy('Backup, on'); await shot('s10-backup-on')
  PC.backup = bakOff(); await load('backup')
  check('off: "Your files aren\'t backed up", amber, with what to do', await text('#winset .ws-status b') === 'Your files aren\'t backed up' && (await cls('#winset .ws-status')).includes('need') && /Sign in to OneDrive/.test(await text('#winset .ws-fixes')))
  check('each folder: only on this PC', await js(`[...document.querySelectorAll('#winset .ws-size')].filter(x => x.textContent === 'Not backed up').length`) === 3)
  await tidy('Backup, off'); await shot('s11-backup-off')
  await tap('fix:0'); await nap(300); check('Open OneDrive asks the shell to open it', last('backup.open')?.what === 'onedrive')
  await tap('restore'); await nap(300); D0 = await dlg(); check('Create a restore point asks first', D0?.title === 'Create a restore point?' && /permission/.test(D0.text)); await answer('Create')
  check('then asks the shell, and says it was made', !!last('backup.restorepoint') && (await nap(300), /Restore point made/.test(await toastText())))
  await tap('protection'); await nap(300); check('System Protection asks the shell to open Windows\' own box', last('backup.open')?.what === 'protection')

  // ---- from the launcher: Windows' Store, Security and Backup open these pages
  for (const [h, p] of [['store', 'getapps'], ['security', 'security'], ['backup', 'backup']]) {
    await js(`window.__winset.close()`); await toPage({ t: 'shell.re', id: 'app.open', ok: true, data: { id: 'x', handled: h, pid: 0 } }); await nap(500)
    check(`the launcher's "${h}" opens our ${p} page`, !(await js(`document.querySelector('#winset').hidden`)) && await page() === p)
  }
  /* Less motion: the moving bar stands still */
  const flipCalm = () => js(`(() => { const g = document.querySelector('#gear'); if (document.querySelector('#settings').hidden) g.click(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'Look')?.click(); const l = [...document.querySelectorAll('#settings label.set')].find(x => x.querySelector('b')?.textContent === 'Less motion'); if (!l) return null; l.querySelector('input').click(); const on = l.querySelector('input').checked; g.click(); return on })()`)
  check('Less motion switched on', await flipCalm() === true && await until(`document.body.classList.contains('still')`, 3000))
  await key('Escape', 'Escape', 27); await W('getapps'); await nap(400); await ev('store.progress', { job: 'j5', kind: 'install', app: 'a', name: 'A', i: 1, n: 1, step: 'install' }); await nap(300)
  check('Less motion: the working bar doesn\'t move', await until(`document.querySelector('#winset .ws-pbar.busy i') && getComputedStyle(document.querySelector('#winset .ws-pbar.busy i')).animationName === 'none'`, 4000))
  await ev('store.done', { job: 'j5', kind: 'install', ok: ['a'], failed: [] }); await key('Escape', 'Escape', 27); await flipCalm()
  check('no request ever went anywhere but the stand-in shell', asked.every(q => q.t !== 'shell.do' || typeof q.id === 'number' || /^(q|w|n|launcher:|f|tools:)\d+$/.test(q.id)))
  check('no errors on the page', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch {} E.stdin.end(); web.close(); await nap(800); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
