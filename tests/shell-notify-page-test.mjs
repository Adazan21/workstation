// The whole-desktop edition's notifications (app/looks/shared/notes.js) on the real screen: the real engine (temp data) and the real page
// (jarvis look, the bar's own window: &bar=1) in headless Edge with the real graphics card, muted, on a fresh profile; nothing opens on
// the person's screen and nothing on this PC is changed. A stand-in host plays the shell core: it keeps a pretend list of notifications,
// answers notes.* as src/shell/Notify.cs does, records every request (none reaches a real shell) and sends note.added, note.removed and
// notes.changed. Checks: the pop-up (app, words, pictures, its own buttons and boxes, Open and Dismiss), several stacked, long words,
// going by itself (not under the pointer; alarms stay), none in a full-screen game, the clock key's count and glow, the list in the
// calendar (Win+N) grouped by app with Clear and Clear all, quiet hours with their answers, Windows saying no, Less motion, the Day look.
//   node tests/shell-notify-page-test.mjs           (temp folders only)
//   node tests/shell-notify-page-test.mjs --shots   (also saves pictures of each case in shots\, named n01-...)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots') : null, BARQ = '?s=0&n=1&bar=1'
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-notify-page-'))), data = path.join(tmp, 'data')
for (const d of [data, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local'), path.join(tmp, 'home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))

// ---- pictures for the pretend notifications (PNG data addresses made here)
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]) }
function png(w, h, f) { const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(f(x, y), y * (w * 4 + 1) + 1 + x * 4); const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6; return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64') }
const logo = (r, g, b, shape = 0) => png(32, 32, (x, y) => { const dx = x - 15.5, dy = y - 15.5, d = Math.hypot(dx, dy), inside = shape === 0 ? d < 14 : shape === 1 ? Math.abs(dx) < 13 && Math.abs(dy) < 13 : Math.abs(dx) + Math.abs(dy) < 16; const ring = shape === 0 && d < 7; return inside ? (ring ? [255, 255, 255, 255] : [r, g, b, 255]) : [0, 0, 0, 0] })
const ICON = { chrome: logo(66, 133, 244), discord: logo(88, 101, 242, 1), outlook: logo(0, 120, 212, 1), spotify: logo(30, 215, 96), teams: logo(98, 100, 167, 2) }
const HERO = png(364, 180, (x, y) => { const t = x / 364, s = y / 180; return [Math.round(20 + 200 * t), Math.round(60 + 80 * s), Math.round(160 - 80 * t), 255] })
const FACE = png(64, 64, (x, y) => { const d = Math.hypot(x - 31.5, y - 31.5); return d < 31 ? (Math.hypot(x - 31.5, y - 25) < 12 ? [250, 214, 180, 255] : y > 40 && d < 30 ? [70, 110, 190, 255] : [180, 200, 230, 255]) : [0, 0, 0, 0] })
const PHOTO = png(300, 170, (x, y) => [Math.round(240 - y * .6), Math.round(150 + x * .2), Math.round(60 + y * .5), 255])

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: path.join(tmp, 'home') }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), cdpEars = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of cdpEars) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })

// ---- the pretend notifications, as Notify.cs would tell them
let nid = 100
const mk = o => ({ id: ++nid, time: Date.now(), aumid: 'Chrome', app: 'Google Chrome', icon: ICON.chrome, title: 'A notification', lines: [], buttons: [], inputs: [], attribution: null, image: null, heroImage: null, avatar: null, round: false, launch: '', how: 'foreground', scenario: null, progress: null, progressValue: 0, silent: false, old: false, unread: true, source: 'listener', ...o })
let NOTES = [], SUM = { quiet: { on: false, until: 0 }, source: 'listener', access: 'Allowed', windowsOff: false, test: false, why: null }
const summary = () => ({ ...SUM, unread: NOTES.filter(x => x.unread).length, count: NOTES.length })

if (true) try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = [], asked = [], ev = (e, d) => toPage({ t: 'shell.ev', ev: e, data: d })
  const gone = (id, why) => { NOTES = NOTES.filter(x => x.id !== id); return ev('note.removed', { note: id, why, unread: summary().unread }) }
  const reply = async q => {
    const d = await (async () => { switch (q.do) {
      case 'quick.state': return { sound: { output: { id: '{spk}', name: 'Speakers', volume: 40, muted: false }, outputs: [], inputs: [] }, wifi: { present: false, on: false }, net: { kind: 'wired', internet: true }, radios: {}, bluetooth: { present: false }, battery: { present: false }, power: {}, brightness: { screens: [] }, nightLight: { on: false } }
      case 'windows': return [{ hwnd: 1000, title: 'Google Chrome', app: 'chrome', exe: 'C:\\Apps\\chrome.exe', active: true }]
      case 'tray': return []
      case 'notes.list': return { ...summary(), notes: NOTES }
      case 'notes.dismiss': await gone(q.note, 'dismissed'); return summary()
      case 'notes.clear': for (const x of NOTES.filter(x => !q.app || x.aumid === q.app)) await gone(x.id, 'cleared'); return summary()
      case 'notes.open': { const x = NOTES.find(y => y.id === q.note), b = x?.buttons.find(y => y.id === q.button); if (b?.how === 'system' && b.args === 'snooze') { await gone(q.note, 'snoozed'); return { way: 'snooze', minutes: +(q.inputs?.[b.input] ?? 5) } } await gone(q.note, 'opened'); return { way: 'app' } }
      case 'notes.quiet': SUM.quiet = { on: !!q.on, until: q.on && q.minutes ? Date.now() + q.minutes * 6e4 : 0 }; await ev('notes.changed', summary()); return summary()
      case 'notes.seen': for (const x of NOTES) x.unread = false; await ev('notes.changed', summary()); return summary()
      case 'notes.access': SUM.source = 'listener'; return { access: 'Allowed' }
      default: return true
    } })()
    return { t: 'shell.re', id: q.id, ok: true, data: d }
  }
  cdpEars.add(m => { if (m.sessionId !== S) return; if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n'); else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); asked.push(q); if (q.t === 'shell.do') setTimeout(async () => toPage(await reply(q)), 15) } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  const until = async (f, ms = 10000) => { for (let i = 0; i < ms / 150; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  const mouse = async (type, x, y, button = 'none', clickCount = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'left' ? 1 : 0 })
  const away = async () => { await mouse('mouseMoved', 700, 300); await nap(300) }
  // a picture: the whole screen, and a close one round the pop-ups (or the calendar) and the clock key
  const shot = async (name, sel = '#note3d .nt,#cal3d:not([hidden])') => { if (!SHOTS) return; if (!/alarm/.test(name)) await mouse('mouseMoved', 700, 300) /* no hover marks, except where the pointer is the point */; await nap(450); fs.mkdirSync(SHOTS, { recursive: true }); const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64'))
    const box = await js(`(() => { const l = [...document.querySelectorAll(${JSON.stringify(sel)}), document.querySelector('#clock3dkey')].filter(n => n?.getClientRects().length).map(n => n.getBoundingClientRect()); if (!l.length) return null; const L = Math.max(0, Math.min(...l.map(r => r.left)) - 50), T = Math.max(0, Math.min(...l.map(r => r.top)) - 50), R = Math.min(innerWidth, Math.max(...l.map(r => r.right)) + 50), B = Math.min(innerHeight, Math.max(...l.map(r => r.bottom)) + 50); return { x: L, y: T, width: R - L, height: B - T } })()`)
    if (box) { const z = await cdp('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1.25 } }); fs.writeFileSync(path.join(SHOTS, name + '-close.png'), Buffer.from(z.result.data, 'base64')) } }
  const at = sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
  const keyAt = sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height - 22 } })()`)
  const press = async p => { if (!p) return false; await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, 'left', 1); await mouse('mouseReleased', p.x, p.y, 'left', 1); return true }
  const click = async sel => press(await at(sel))
  const tap = async (k, root = '#note3d') => { const ok = await js(`(() => { const b = [...document.querySelectorAll('${root} [data-k]')].find(x => x.dataset.k === ${JSON.stringify(k)}); if (!b) return false; b.scrollIntoView({ block: 'nearest' }); b.setAttribute('data-tap', ''); return true })()`); if (!ok) return false; const r = await click(`${root} [data-tap]`); await js(`document.querySelector('${root} [data-tap]')?.removeAttribute('data-tap')`); await nap(200); return r }
  const key = async (k, code = k, vk = 0) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); await nap(150) }
  const type = async t => { for (const c of t) await cdp('Input.dispatchKeyEvent', { type: 'char', text: c }); await nap(100) }
  const text = sel => js(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? ''`)
  const cards = () => js(`[...document.querySelectorAll('#note3d .nt:not(.gone)')].map(c => +c.dataset.id)`)
  const asks = what => asked.filter(q => q.t === 'shell.do' && q.do === what), last = what => asks(what).at(-1)
  const inScreen = sel => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width > 50 })()`)
  const cut = sel => js(`[...document.querySelectorAll(${JSON.stringify(sel)})].some(n => n.scrollWidth > n.clientWidth + 1)`)
  const overlapIn = sel => js(`(() => { const l = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(n => n.getClientRects().length).map(n => n.getBoundingClientRect()); for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const a = l[i], b = l[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) return i + '/' + j } return null })()`)
  const inZone = sel => js(`(() => { const z = window.__barwin?.zone?.() ?? [], r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return !!r && z.some(a => a[0] <= r.left + 1 && a[1] <= r.top + 1 && a[2] >= r.right - 1 && a[3] >= r.bottom - 1) })()`)
  const add = async (o, pop = true) => { const x = mk(o); NOTES = [x, ...NOTES]; await ev('note.added', { note: x, pop, unread: summary().unread }); await nap(350); return x }
  const winN = async () => { await toPage({ t: 'shell.key', action: 'notifications' }); await nap(500) }
  const calOpen = () => js(`window.__quick?.shown === 'cal' && !document.querySelector('#cal3d').hidden`)

  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html${BARQ}` }); await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 11, g: 13, b: 18, a: 1 } }) /* the bar's page is see-through: pictured over the desktop's own dark */; await nap(1200); E.stdin.write('{"t":"hello"}\n')
  check('the bar\'s page loads with the 3D bar on', await until('window.__bar3d?.on', 30000), logs.join('\n') + errs.slice(-500))
  await nap(2500)

  // ---- the Alongside edition: nothing at all
  check('without the whole-desktop edition there is no pop-up stack and no sheet of its own', await js(`!document.querySelector('#note3d') && ![...document.querySelectorAll('link')].some(l => /notes\\.css/.test(l.href))`))
  check('and nothing is asked', !asks('notes.list').length)

  // ---- linked: the list, and the clock key's count
  NOTES = [mk({ title: 'Earlier one', time: Date.now() - 50 * 60e3, unread: false, old: true }), mk({ aumid: 'Discord', app: 'Discord', icon: ICON.discord, title: 'Ana', lines: ['are you on tonight?'], time: Date.now() - 6 * 60e3 }), mk({ aumid: 'Microsoft.OutlookForWindows_8wekyb3d8bbwe!App', app: 'Outlook', icon: ICON.outlook, title: 'Invoice #4471', lines: ['Your invoice for December is ready.'], time: Date.now() - 2 * 60e3 })].sort((a, b) => b.time - a.time)
  await toPage({ t: 'shell', on: true, barwin: true }); await nap(1400)
  check('linked, the page asks for the list once', asks('notes.list').length === 1, JSON.stringify(asked.slice(-6).map(q => q.do)))
  check('the clock key counts what is new, and glows', await js(`document.querySelector('#clock3dkey')?.getAttribute('data-notes') === '2' && document.querySelector('#clock3dkey .nbadge')?.textContent === '2' && getComputedStyle(document.querySelector('#clock3dkey .face3d b')).textShadow !== 'none'`), await js(`document.querySelector('#clock3dkey')?.outerHTML.slice(0, 300)`))
  check('its name says so too (shown over the key and read out)', /2 new notifications/.test(await js(`document.querySelector('#clock3dkey').dataset.name`)) && /notifications/.test(await js(`document.querySelector('#clock3dkey').getAttribute('aria-label')`)))
  check('the count stands on the key\'s top corner, inside the bar', await js(`(() => { const b = document.querySelector('#clock3dkey .nbadge').getBoundingClientRect(), k = document.querySelector('#clock3dkey .face3d').getBoundingClientRect(), a = document.querySelector('#ask').getBoundingClientRect(); return b.width >= 16 && b.right <= k.right + 8 && b.left > k.left && b.bottom > k.top - 2 && b.top < k.top + 4 && b.right <= a.right })()`), await js(`JSON.stringify([document.querySelector('#clock3dkey .nbadge').getBoundingClientRect(), document.querySelector('#clock3dkey .face3d').getBoundingClientRect()])`))
  await shot('n00-clock-key-count', '#clock3dkey')

  // ---- a pop-up
  const p1 = await add({ title: 'New message from Sam', lines: ['Are you coming to dinner tonight? We\'re at the usual place.'] })
  check('a new notification pops up', JSON.stringify(await cards()) === JSON.stringify([p1.id]), JSON.stringify(await cards()))
  check('with the app\'s picture and name, when, the words, and Open and Dismiss', await js(`(() => { const c = document.querySelector('#note3d .nt'); return !!c.querySelector('.ntapp img[src^="data:image/png"]') && c.querySelector('.ntapp b').textContent === 'Google Chrome' && c.querySelector('.ntapp small').textContent === 'now' && c.querySelector('.ntwords b').textContent === 'New message from Sam' && /usual place/.test(c.querySelector('.ntline').textContent) && [...c.querySelectorAll('.ntbtns .btn')].map(b => b.textContent).join() === 'Open,Dismiss' })()`), await js(`document.querySelector('#note3d .nt')?.innerText`))
  check('it is on the screen at the bottom right, above the bar', await inScreen('#note3d .nt') && await js(`(() => { const c = document.querySelector('#note3d .nt').getBoundingClientRect(), k = document.querySelector('#shelf3d').getBoundingClientRect(); return c.bottom < k.top && c.right > innerWidth - 60 })()`))
  check('the bar\'s window takes clicks there (its zone has the pop-up), and it doesn\'t take the keyboard', await inZone('#note3d .nt') && await js(`!window.__barwin.sent().keys`))
  check('it is the desktop\'s dark glass', await js(`(() => { const s = getComputedStyle(document.querySelector('#note3d .nt')); return /blur/.test(s.backdropFilter) && s.color === 'rgb(238, 241, 247)' })()`))
  await shot('n01-popup')
  await tap('n:go:' + p1.id); await nap(400)
  check('Open asks the shell to open it, and the pop-up goes', last('notes.open')?.note === p1.id && !last('notes.open').button && !(await cards()).length, JSON.stringify(last('notes.open')))

  // ---- several, stacked
  const s1 = await add({ aumid: 'Discord', app: 'Discord', icon: ICON.discord, title: 'Ana', lines: ['lol yes'] }), s2 = await add({ aumid: 'Spotify', app: 'Spotify', icon: ICON.spotify, title: 'Now playing', lines: ['Midnight City · M83'] }), s3 = await add({ aumid: 'MSTeams_8wekyb3d8bbwe!MSTeams', app: 'Microsoft Teams', icon: ICON.teams, title: 'Jordan mentioned you', lines: ['@you can you look at the slides before 3?'] })
  check('several stack one above another, newest nearest the bar, none on another', JSON.stringify(await cards()) === JSON.stringify([s3.id, s2.id, s1.id]) && !(await overlapIn('#note3d .nt')) && await js(`(() => { const l = [...document.querySelectorAll('#note3d .nt')].map(c => c.getBoundingClientRect()); return l[0].top > l[1].top && l[1].top > l[2].top })()`), JSON.stringify(await cards()))
  await shot('n02-stacked')
  const s4 = await add({ aumid: 'Discord', app: 'Discord', icon: ICON.discord, title: 'Ana', lines: ['also bring snacks'] })
  check('at most three at once: the oldest leaves the screen (it stays in the list)', JSON.stringify(await cards()) === JSON.stringify([s4.id, s3.id, s2.id]) && NOTES.some(x => x.id === s1.id))
  await tap('n:x:' + s4.id); await nap(300)
  check('the cross dismisses it', last('notes.dismiss')?.note === s4.id && !(await cards()).includes(s4.id))
  for (const id of await cards()) await js(`window.__notes.leave(${id})`); await nap(300)

  // ---- long words
  const lng = await add({ aumid: 'Microsoft.OutlookForWindows_8wekyb3d8bbwe!App', app: 'Outlook - Work account (jordan.mcallister-henderson@contoso-international.example.com)', icon: ICON.outlook, title: 'Re: Re: Fwd: Quarterly planning review for the international expansion workstream (please read before Thursday\'s all-hands)', lines: ['Hi all — '.repeat(3) + 'Following up on last week\'s thread, I have attached the revised forecast spreadsheet with the updated headcount assumptions, the marketing budget split by region, and a draft of the hiring plan. Please add comments directly in the document by end of day Wednesday so we can consolidate. ' + 'x'.repeat(90), 'Second line with a very long unbroken address https://contoso.sharepoint.example.com/sites/planning/Shared%20Documents/2027/Q1/forecast-v7-final-FINAL.xlsx'], attribution: 'via Outlook' })
  check('long words wrap and stop after a few lines, nothing spills out of the pop-up', !(await cut('#note3d .nt, #note3d .ntwords, #note3d .ntline, #note3d .ntbody')) && await js(`(() => { const c = document.querySelector('#note3d .nt').getBoundingClientRect(); return c.height < 360 && c.width <= 400 })()`) && await inScreen('#note3d .nt'), await js(`document.querySelector('#note3d .nt').getBoundingClientRect().height`))
  check('a long app name is cut short with an ellipsis', await js(`getComputedStyle(document.querySelector('#note3d .ntapp b')).textOverflow === 'ellipsis'`))
  await shot('n03-long-text'); await js(`window.__notes.leave(${lng.id})`); await nap(300)

  // ---- with pictures
  const img = await add({ aumid: 'WhatsApp_cv1g1gvanyjgm!App', app: 'WhatsApp', icon: logo(37, 211, 102), title: 'Mum', lines: ['Look what we found in the attic!'], heroImage: HERO, image: PHOTO, avatar: FACE, round: true })
  check('its big picture across the top, the sender\'s round picture, and a picture in the words', await js(`(() => { const c = document.querySelector('#note3d .nt'); const h = c.querySelector('.nthero'), a = c.querySelector('.ntav.round'), i = c.querySelector('.ntimg'); return h?.naturalWidth === 364 && h.getBoundingClientRect().width > 300 && getComputedStyle(a).borderRadius === '50%' && i?.naturalWidth === 300 })()`))
  check('the pop-up with pictures is still on the screen', await inScreen('#note3d .nt'))
  await shot('n04-with-image'); await js(`window.__notes.leave(${img.id})`); await nap(300)

  // ---- with its own buttons and boxes
  const btn = await add({ aumid: 'MSTeams_8wekyb3d8bbwe!MSTeams', app: 'Microsoft Teams', icon: ICON.teams, title: 'Jordan', lines: ['Can you join the call in 5?'], avatar: FACE, round: true, scenario: null,
    inputs: [{ id: 'reply', type: 'text', placeholder: 'Type a reply', choices: [] }, { id: 'snoozeTime', type: 'selection', title: 'Remind me in', value: '15', choices: [{ id: '5', content: '5 minutes' }, { id: '15', content: '15 minutes' }, { id: '60', content: '1 hour' }] }],
    buttons: [{ id: 'b0', content: 'Send', args: 'reply', how: 'background', input: 'reply' }, { id: 'b1', content: 'Like', args: 'like', how: 'background' }, { id: 'b2', content: 'Snooze', args: 'snooze', how: 'system', input: 'snoozeTime' }, { id: 'b3', content: 'Dismiss', args: 'dismiss', how: 'system' }, { id: 'b4', content: 'Copy link', args: 'copy', how: 'foreground', context: true }] })
  check('its own buttons, in order (no extra Open or Dismiss when it has its own), not the right-click ones', JSON.stringify(await js(`[...document.querySelectorAll('#note3d .nt .ntbtns .btn')].map(b => b.textContent)`)) === JSON.stringify(['Send', 'Like', 'Snooze', 'Dismiss']), JSON.stringify(await js(`[...document.querySelectorAll('#note3d .nt .ntbtns .btn')].map(b => b.textContent)`)))
  check('a reply box, and its snooze times as answers to tap (its own pick already marked)', await js(`(() => { const c = document.querySelector('#note3d .nt'); return c.querySelector('.ntin input')?.placeholder === 'Type a reply' && [...c.querySelectorAll('.ntpick .btn')].map(b => b.textContent + ':' + b.getAttribute('aria-pressed')).join() === '5 minutes:false,15 minutes:true,1 hour:false' })()`))
  check('no two controls on top of each other', !(await overlapIn('#note3d .nt .ntbtns .btn, #note3d .nt .ntin input, #note3d .nt .ntpick .btn, #note3d .nt .ntx')))
  await shot('n05-with-buttons')
  await tap('n:b:' + btn.id + ':b0'); await nap(250)
  check('Send with nothing typed goes to the box instead (nothing sent)', !asks('notes.open').some(q => q.button === 'b0') && await js(`document.activeElement?.dataset.k === 'n:in:${btn.id}:reply'`))
  check('typing in it, the bar\'s window keeps the keyboard', await until(`window.__barwin.sent().keys === true`, 3000))
  await mouse('mouseMoved', 1700, 1000); await nap(4000)
  check('and the pop-up doesn\'t go away while you type', (await cards()).includes(btn.id))
  await type('On my way'); await key('Enter', 'Enter', 13); await nap(400)
  check('Enter sends it with its button and what was typed (and its other box\'s pick)', last('notes.open')?.note === btn.id && last('notes.open').button === 'b0' && last('notes.open').inputs?.reply === 'On my way' && last('notes.open').inputs?.snoozeTime === '15' && Object.keys(last('notes.open').inputs).length === 2, JSON.stringify(last('notes.open')))
  check('then it goes, and the keyboard goes back to the app', !(await cards()).includes(btn.id) && await until(`window.__barwin.sent().keys === false`, 3000))
  const { id: _was, ...again } = btn, sn = await add({ ...again, title: 'Jordan (again)' })
  await tap('n:pick:' + sn.id + ':60'); await tap('n:b:' + sn.id + ':b2'); await nap(400)
  check('Snooze sends the time tapped', last('notes.open')?.button === 'b2' && last('notes.open').inputs?.snoozeTime === '60', JSON.stringify(last('notes.open')))

  // ---- going by itself; not under the pointer; alarms stay
  const t1 = await add({ title: 'This one goes by itself' }), al = await add({ aumid: 'Microsoft.WindowsAlarms_8wekyb3d8bbwe!App', app: 'Clock', icon: logo(0, 120, 212, 2), title: 'Alarm', lines: ['Take the bread out'], scenario: 'alarm', buttons: [{ id: 'b0', content: 'Snooze', args: 'snooze', how: 'system' }, { id: 'b1', content: 'Dismiss', args: 'dismiss', how: 'system' }] }), t2 = await add({ title: 'This one is under the pointer' })
  const hp = await js(`(() => { const r = document.querySelector('#note3d .nt[data-id="${t2.id}"]').getBoundingClientRect(); return { x: r.left + 40, y: r.top + 30 } })()`); await mouse('mouseMoved', hp.x, hp.y)
  await nap(8000); const after = await cards()
  check('after a few seconds a pop-up leaves the screen by itself', !after.includes(t1.id) && NOTES.some(x => x.id === t1.id), JSON.stringify(after))
  check('but not while the pointer is on it', after.includes(t2.id))
  check('an alarm (or a call, or a reminder) stays until answered', after.includes(al.id) && await js(`document.querySelector('#note3d .nt[data-id="${al.id}"]').getAttribute('role') === 'alertdialog'`))
  await shot('n06-alarm-stays')
  await away(); await nap(3600); check('once the pointer leaves, it goes too', !(await cards()).includes(t2.id))
  await js(`window.__notes.leave(${al.id})`)

  // ---- not popped up: the core says so, or a game fills the screen
  let c0 = await js(`document.querySelector('#clock3dkey').getAttribute('data-notes')`)
  await add({ title: 'Quietly listed' }, false)
  check('one the core says not to pop up only goes in the list, and is counted', !(await cards()).length && +(await js(`document.querySelector('#clock3dkey').getAttribute('data-notes')`)) === +c0 + 1)
  await js(`document.body.classList.add('full3d')`); await add({ title: 'During a game' }); await nap(200)
  check('while a game fills the screen nothing pops up', !(await cards()).length); await js(`document.body.classList.remove('full3d')`)

  // ---- the list: Win+N
  for (const [o, ago] of [[{ aumid: 'Discord', app: 'Discord', icon: ICON.discord, title: 'Ben', lines: ['gg'] }, 9], [{ aumid: 'Discord', app: 'Discord', icon: ICON.discord, title: 'Cara', lines: ['who is on?'] }, 11], [{ aumid: 'Spotify', app: 'Spotify', icon: ICON.spotify, title: 'New album from Phoebe Bridgers', lines: ['Listen now'], image: PHOTO }, 13]]) { const x = mk({ ...o, time: Date.now() - ago * 60e3 }); NOTES.push(x) }
  NOTES.sort((a, b) => b.time - a.time); await toPage({ t: 'shell', on: true, barwin: true }); await nap(900)
  await winN()
  check('Win+N opens the calendar with the notifications at the top', await calOpen() && await js(`document.querySelector('#cal3d').firstElementChild?.classList.contains('nlist') && !!document.querySelector('#cal3d .nlist .ngroup')`))
  const gs = await js(`[...document.querySelectorAll('#cal3d .ngroup')].map(g => [g.querySelector('.nghead b').textContent, g.querySelectorAll('.nitem').length, g.querySelector('.nghead small').textContent])`)
  const want = []; for (const x of NOTES) if (!want.some(w => w[0] === x.aumid.toLowerCase())) want.push([x.aumid.toLowerCase(), x.app])
  check('grouped by app, newest app first, each with how many', JSON.stringify(gs.map(g => g[0])) === JSON.stringify(want.map(w => w[1])) && gs.every(g => g[1] >= 1 && g[1] <= 3), JSON.stringify(gs) + ' want ' + JSON.stringify(want))
  const dg = gs.find(g => g[0] === 'Discord')
  check('an app with more than three shows three and "Show more"', dg && dg[1] === 3 && +dg[2] > 3 && /Show \d+ more/.test(await text('#cal3d .ngroup:has(.nmore) .nmore')), JSON.stringify(dg))
  check('the calendar is still all there below it, nothing overlapping, nothing cut off', await js(`document.querySelectorAll('#cal3d .cday').length === 42`) && !(await overlapIn('#cal3d .nlist, #cal3d .chead, #cal3d .cnav, #cal3d .cgrid')) && await inScreen('#cal3d') && await js(`document.querySelector('#cal3d').scrollWidth <= document.querySelector('#cal3d').clientWidth + 1`))
  check('each new one is marked', await js(`document.querySelectorAll('#cal3d .nitem.new').length >= 3`))
  await shot('n07-list-grouped', '#cal3d:not([hidden])')
  check('looked at for a moment, nothing is new any more: the count and glow go', await until(`!document.querySelector('#clock3dkey').hasAttribute('data-notes') && !document.querySelector('#clock3dkey .nbadge')`, 4000) && asks('notes.seen').length === 1)
  await tap('n:more:discord', '#cal3d'); check('"Show more" shows them all', await js(`[...document.querySelectorAll('#cal3d .ngroup')].find(g => g.querySelector('.nghead b').textContent === 'Discord')?.querySelectorAll('.nitem').length`) === NOTES.filter(x => x.aumid === 'Discord').length)
  const first = await js(`+document.querySelector('#cal3d .nitem').dataset.id`)
  await tap('n:open:' + first, '#cal3d'); await nap(400)
  check('a click on one in the list opens it, and the calendar closes', last('notes.open')?.note === first && !(await calOpen()))
  await winN(); await tap('n:gclear:spotify', '#cal3d'); await nap(400)
  check('Clear on an app\'s group clears that app\'s', last('notes.clear')?.app === 'Spotify' && !NOTES.some(x => x.aumid === 'Spotify') && !(await js(`[...document.querySelectorAll('#cal3d .nghead b')].some(b => b.textContent === 'Spotify')`)))
  const li = await js(`+document.querySelector('#cal3d .nitem').dataset.id`), hit = await js(`(() => { const b = document.querySelector('#cal3d [data-k="n:lx:' + document.querySelector('#cal3d .nitem').dataset.id + '"]'); if (!b) return 'no cross'; const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e === b ? 'ok' : (e?.className + ' ' + e?.tagName + ' ' + JSON.stringify(r)) })()`); await tap('n:lx:' + li, '#cal3d')
  check('the cross in the list dismisses one', last('notes.dismiss')?.note === li && !NOTES.some(x => x.id === li), JSON.stringify([li, last('notes.dismiss'), await calOpen(), hit]))
  await tap('n:clear', '#cal3d'); await nap(400)
  check('Clear all clears every one', last('notes.clear') && !last('notes.clear').app && NOTES.length === 0)
  check('then the list says there are none', /No notifications/.test(await text('#cal3d .nlist')) && await calOpen())
  await shot('n08-empty-list', '#cal3d:not([hidden])')

  // ---- quiet hours
  await tap('n:quiet', '#cal3d')
  const qa = await js(`[...document.querySelectorAll('#cal3d .nask .btn')].map(b => b.textContent)`)
  check('Quiet hours asks for how long, with answers to tap', JSON.stringify(qa) === JSON.stringify(['For 1 hour', 'Until 8 in the morning', 'Until I turn it off', 'Not now']), JSON.stringify(qa))
  await shot('n09-quiet-question', '#cal3d:not([hidden])')
  await tap('n:q:60', '#cal3d'); await nap(300)
  check('For 1 hour switches them on for an hour', last('notes.quiet')?.on === true && last('notes.quiet').minutes === 60)
  check('the list says until when, with Turn off, and the key shows a small moon', /Quiet until \d/.test(await text('#cal3d .nline')) && await js(`document.querySelector('#clock3dkey').hasAttribute('data-quiet') && getComputedStyle(document.querySelector('#clock3dkey .face3d'), '::before').content !== 'none'`) && await js(`document.querySelector('#cal3d [data-k="n:quiet"]').getAttribute('aria-pressed') === 'true'`))
  await add({ aumid: 'Discord', app: 'Discord', icon: ICON.discord, title: 'In quiet hours', lines: ['listed, counted, not popped up'] }, false)
  await shot('n10-quiet-on', '#cal3d:not([hidden])')
  await tap('n:q:end', '#cal3d'); await nap(300); check('Turn off ends them', last('notes.quiet')?.on === false && !(await js(`document.querySelector('#clock3dkey').hasAttribute('data-quiet')`)))
  await tap('n:quiet', '#cal3d'); await tap('n:q:morning', '#cal3d'); await nap(300)
  const mins = last('notes.quiet')?.minutes, d8 = new Date(); const to8 = (new Date(d8.getFullYear(), d8.getMonth(), d8.getDate() + (d8.getHours() >= 8 ? 1 : 0), 8) - d8) / 6e4
  check('Until 8 in the morning asks for just that long', last('notes.quiet')?.on === true && Math.abs(mins - to8) <= 2, mins + ' vs ' + to8)
  await tap('n:quiet', '#cal3d'); await tap('n:quiet', '#cal3d'); await tap('n:q:off', '#cal3d'); await nap(300)
  check('Until I turn it off has no end', last('notes.quiet')?.on === true && !last('notes.quiet').minutes && /turn it off/.test(await text('#cal3d .nline')))
  await tap('n:q:end', '#cal3d'); await key('Escape', 'Escape', 27)

  // ---- Windows says no; Windows has them switched off
  SUM.source = 'none'; SUM.windowsOff = true; await ev('notes.changed', summary()); await nap(300); await winN()
  check('when Windows won\'t let Workstation read them, it asks, with answers to tap', JSON.stringify(await js(`[...document.querySelectorAll('#cal3d .nask .btn')].map(b => b.textContent)`)) === JSON.stringify(['Ask Windows', 'Not now']))
  check('and says plainly when Windows has notifications switched off', /switched off in Windows/.test(await text('#cal3d .nwarn')))
  await shot('n11-windows-says-no', '#cal3d:not([hidden])')
  await tap('n:access', '#cal3d'); await nap(500); check('Ask Windows asks the shell to ask Windows', asks('notes.access').length === 1)
  SUM.windowsOff = false; await ev('notes.changed', summary()); await key('Escape', 'Escape', 27)

  // ---- Less motion
  const flipCalm = () => js(`(() => { const g = document.querySelector('#gear'); if (document.querySelector('#settings').hidden) g.click(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'Look')?.click(); const l = [...document.querySelectorAll('#settings label.set')].find(x => x.querySelector('b')?.textContent === 'Less motion'); if (!l) return null; l.querySelector('input').click(); const on = l.querySelector('input').checked; g.click(); return on })()`)
  check('Less motion switched on in Settings', await flipCalm() === true && await until(`document.body.classList.contains('still')`, 3000)); await away()
  const lm = await add({ aumid: 'Discord', app: 'Discord', icon: ICON.discord, title: 'With Less motion', lines: ['it simply appears'], progress: 'Uploading 3 of 8', progressValue: -1 })
  check('Less motion: the pop-up simply appears, nothing slides or sweeps', await js(`getComputedStyle(document.querySelector('#note3d .nt')).animationName === 'none' && getComputedStyle(document.querySelector('#note3d .ntprog .vbar i')).animationName === 'none'`))
  await shot('n12-less-motion'); await js(`window.__notes.leave(${lm.id})`)
  check('Less motion switched off again', await flipCalm() === false); await away()

  // ---- a light look with the bar at the top (Day)
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/day/index.html${BARQ}` }); await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 11, g: 13, b: 18, a: 1 } }); await nap(1500); E.stdin.write('{"t":"hello"}\n')
  if (await until('window.__bar3d?.on', 20000)) {
    await nap(1500); await toPage({ t: 'shell', on: true, barwin: true }); await nap(900)
    await add({ title: 'In the Day look', lines: ['the bar is at the top here'] }); await add({ aumid: 'Spotify', app: 'Spotify', icon: ICON.spotify, title: 'Now playing', lines: ['Strobe · deadmau5'], heroImage: HERO })
    check('with the bar at the top, pop-ups come below it, on the screen, in the same dark glass', await inScreen('#note3d .nt') && await js(`(() => { const c = [...document.querySelectorAll('#note3d .nt')].map(x => x.getBoundingClientRect()), a = document.querySelector('#ask').getBoundingClientRect(); return c.every(r => r.top > a.bottom) && getComputedStyle(document.querySelector('#note3d .nt')).color === 'rgb(238, 241, 247)' })()`))
    await shot('n13-day-look')
  } else check('the day look loads', false)

  // ---- the desktop's own page (behind the bar's window) shows none of this
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` }); await nap(1500); E.stdin.write('{"t":"hello"}\n')
  if (await until('window.__bar3d?.on', 20000)) { await nap(800); const n0 = asks('notes.list').length; await toPage({ t: 'shell', on: true, barwin: true }); await nap(800); check('the desktop\'s own page (the bar has its window) shows no pop-ups and asks for nothing', await js(`!document.querySelector('#note3d')`) && asks('notes.list').length === n0) }
  check('no request ever went anywhere but the stand-in shell', asked.every(q => q.t !== 'shell.do' || /^(q|w|n|launcher:|f|tools:)\d+$/.test(q.id) || typeof q.id === 'number'))
  check('no errors on the page', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch {} E.stdin.end(); web.close(); await nap(800); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
