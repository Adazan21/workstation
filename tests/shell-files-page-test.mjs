// Files on the real screen (whole-desktop edition): the real engine (temp data) and the real page (jarvis look) in headless Edge with the real
// graphics card, muted, on a fresh profile; nothing opens on the person's screen. A stand-in host plays Workstation.exe's part: it passes the
// page's Files requests to a test copy of the shell core (real folders in a temp folder, real thumbnails, Windows' real right-click menus) and
// the core's news back, the way src/Shell.cs does; the Recycle Bin and a copy in progress are pretend, so the real bin is never shown or touched.
// Checks: Files only exists in the whole-desktop edition; Win+E and files.open open it; browsing, the address, back/forward/up, sorting,
// filtering, hidden files, list and icons, picking with mouse and keys, rename in place, new folder, delete (and Shift+Delete asking first),
// copy and paste, undo, the glass right-click menu, the not-found and empty messages; nothing overlaps or hides under the bar.
//   node tests/shell-files-page-test.mjs           (temp folders only)
//   node tests/shell-files-page-test.mjs --shots   (also saves pictures of each case in shots\, to be looked at)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import net from 'node:net'; import readline from 'node:readline'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(ROOT, 'shots') : null
const TID = process.env.WS_SHELL_TEST_ID || 'filespage'
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 700))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wsfiles-page-'))), data = path.join(tmp, 'data')
for (const d of [data, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local'), path.join(tmp, 'home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))

// ---- the folders Files is shown: 2,000 files, long names, pictures, an empty folder, a hidden file
const T = (...p) => path.join(tmp, 'files', ...p); fs.mkdirSync(T('big'), { recursive: true }); fs.mkdirSync(T('work', 'Projects'), { recursive: true }); fs.mkdirSync(T('empty')); fs.mkdirSync(T('to'))
for (let i = 0; i < 2000; i++) fs.writeFileSync(T('big', `report ${String(i).padStart(4, '0')}.txt`), 'x'.repeat(i * 37 % 4000))
function png(w, h, hue) {
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 4 + 1) + 1 + x * 4, a = (x / w + y / h) / 2; raw[o] = 40 + 200 * a * (hue & 1); raw[o + 1] = 60 + 180 * (1 - a) * (hue & 2 ? 1 : .4); raw[o + 2] = 120 + 120 * a; raw[o + 3] = 255 }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([l, td, c]) }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
const LONG = 'Holiday photos from the long summer trip along the coast, every single day, sorted and renamed by hand.png'
for (const [n, w, h, c] of [['beach.png', 320, 200, 1], ['mountains.png', 300, 300, 2], ['city at night.png', 200, 320, 3], [LONG, 260, 180, 0]]) fs.writeFileSync(T('work', n), png(w, h, c))
fs.writeFileSync(T('work', 'notes.txt'), 'hello'); fs.writeFileSync(T('work', 'budget 2027.csv'), 'a,b'); fs.writeFileSync(T('work', 'Projects', 'plan.md'), '# plan')
const LONG2 = 'An extremely long document name that keeps going well past where any column could ever hope to show it all, and then keeps going some more just to be sure.txt'; fs.writeFileSync(T('work', LONG2), 'long')
fs.mkdirSync(T('dropsrc')); fs.writeFileSync(T('dropsrc', 'dropped.txt'), 'from another app'); fs.writeFileSync(T('work', 'secret.txt'), 's'); spawnSync('attrib', ['+h', T('work', 'secret.txt')], { windowsHide: true })
/* for pictures of the design: a folder of every kind of file and a gallery, outside the indexed test folders (so no search check sees them) */
const MIX = path.join(tmp, 'mixed'), GAL = path.join(tmp, 'gallery'); fs.mkdirSync(path.join(MIX, 'Designs'), { recursive: true }); fs.mkdirSync(path.join(MIX, 'Music')); fs.mkdirSync(GAL)
for (const n of ['Quarterly report.docx', 'Budget 2027.xlsx', 'Pitch deck.pptx', 'Manual.pdf', 'Release notes.md', 'app.js', 'style.css', 'Photos backup.zip', 'Song demo.mp3', 'Trailer.mp4', 'Setup.exe', 'Linux distro.torrent', 'Windows.iso', 'Inter.ttf', 'settings.json', 'readme.txt', 'server.log', 'data.csv']) fs.writeFileSync(path.join(MIX, n), 'x'.repeat(200 + n.length * 97))
fs.writeFileSync(path.join(MIX, 'cover.png'), png(240, 160, 2)); for (let i = 0; i < 14; i++) fs.writeFileSync(path.join(GAL, `IMG_${2040 + i}.png`), png([320, 200, 280, 240][i % 4], [200, 320, 280, 180][i % 4], i % 4))

// ---- the test copy of the shell core, and its pipe (what Shell.cs does for the real page)
const exe = path.join(APP, 'WorkstationShell.exe'); check('the shell core is built', fs.existsSync(exe))
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: TID } })
await new Promise(r => { const t = setTimeout(r, 8000); readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); r() } }) })
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + TID); await new Promise((r, j) => { sock.once('connect', r); sock.once('error', j) })
const pend = new Map(), coreEvs = [], coreWaits = new Map(); let pid = 0, toPage = () => {}
readline.createInterface({ input: sock }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.ev) { if (m.ev.startsWith('files.')) { coreEvs.push(m); toPage({ t: 'shell.ev', ev: m.ev, data: m.data }) } return } const p = pend.get(m.id); if (p !== undefined) { pend.delete(m.id); if (typeof p === 'string' && p.startsWith('__t')) { coreWaits.get(p)?.(m); coreWaits.delete(p) } else toPage({ t: 'shell.re', id: p, ok: m.ok, data: m.data, error: m.error }) } })
const fake = {} /* requests answered by the stand-in instead of the core: the Recycle Bin, here */

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: path.join(tmp, 'home') }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), cdpEars = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of cdpEars) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })
const shots = []
try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = [], asked = []
  const relay = q => {
    if (q.t !== 'shell.do') return
    if (q.__files) { q.items = q.__files.map(n => T('dropsrc', n)); delete q.__files } /* what Workstation.exe does with dropped files: their real paths become the items */
    if (q.do === 'windows' || q.do === 'tray') return toPage({ t: 'shell.re', id: q.id, ok: true, data: [] }) /* no real open apps on the bar here */
    if (q.do === 'bar.set' || q.do === 'tray.rects') return toPage({ t: 'shell.re', id: q.id, ok: true, data: true })
    const f = fake[q.do]?.(q); if (f !== undefined) return toPage({ t: 'shell.re', id: q.id, ...f })
    const m = ++pid; pend.set(m, q.id); const s = { ...q }; delete s.t; s.id = m; if (s.at) { s.x = s.at[0]; s.y = s.at[1]; delete s.at } sock.write(JSON.stringify(s) + '\n')
  }
  cdpEars.add(m => { if (m.sessionId !== S) return; if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n'); else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); asked.push(q); relay(q) } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), postMessageWithAdditionalObjects: (m, o) => { const j = JSON.parse(String(m).slice(1)); j.__files = [...o].map(f => f.name); wsOut('H' + JSON.stringify(j)) }, addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  const until = async (f, ms = 15000) => { for (let i = 0; i < ms / 120; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(120) } return null }
  const shot = async (name, what) => { if (!SHOTS) return; await nap(350); const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'files-' + name + '.png'), Buffer.from(r.result.data, 'base64')); shots.push('files-' + name + '.png  ' + what) }
  const mouse = (type, x, y, button = 'none', clickCount = 0, mods = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, modifiers: mods, buttons: button === 'left' ? 1 : button === 'right' ? 2 : 0 })
  const at = sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2 } })()`)
  const addr = async () => { const r = await js(`(() => { const r = document.querySelector('#fileswin .fw-where').getBoundingClientRect(); return { x: r.right - 24, y: r.top + r.height / 2 } })()`); await mouse('mouseMoved', r.x, r.y); await mouse('mousePressed', r.x, r.y, 'left', 1); await mouse('mouseReleased', r.x, r.y, 'left', 1); await nap(150) } /* the empty end of the address, not a step in it */
  const click = async (sel, button = 'left', count = 1, mods = 0) => { const p = await at(sel); if (!p) return false; await mouse('mouseMoved', p.x, p.y); for (let c = 1; c <= count; c++) { await mouse('mousePressed', p.x, p.y, button, c, mods); await mouse('mouseReleased', p.x, p.y, button, c, mods) } await nap(120); return true }
  const KEYS = { Enter: 13, Escape: 27, Delete: 46, F2: 113, F5: 116, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, Backspace: 8, End: 35, Home: 36, a: 65, c: 67, v: 86, x: 88, z: 90, w: 87, l: 76, n: 78 }
  const key = async (k, mods = 0) => { const code = KEYS[k] ?? k.toUpperCase().charCodeAt(0); await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, windowsVirtualKeyCode: code, modifiers: mods }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, windowsVirtualKeyCode: code, modifiers: mods }); await nap(90) }
  const type = async t => { for (const ch of t) { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch, unmodifiedText: ch, windowsVirtualKeyCode: ch.toUpperCase().charCodeAt(0) }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: ch, windowsVirtualKeyCode: ch.toUpperCase().charCodeAt(0) }) } await nap(150) }
  const CTRL = 2, SHIFT = 8, ALT = 1
  const st = () => js('window.__files.state'), filesAsked = what => asked.filter(q => q.t === 'shell.do' && q.do === what)
  const shown = () => js(`[...document.querySelectorAll('#fileswin .fw-it')].map(e => e.querySelector('.fw-n,.fw-ren-in')?.textContent ?? e.querySelector('.fw-ren-in')?.value)`)
  const at2 = path => `#fileswin .fw-it[data-path="${path.replace(/\\/g, '\\\\')}"]`
  const waitPath = p => until(`window.__files.state.cur?.path === ${JSON.stringify(p)} && !document.querySelector('#fileswin .fw-say.wait:not([hidden])') && window.__files.state.moving === 0`) /* and rows that glide to new places (one came or went) have landed */
  const layoutOk = () => js(`(() => { const w = document.querySelector('#fileswin').getBoundingClientRect(), bar = document.querySelector('#bar').getBoundingClientRect(), bad = []
    if (w.bottom > bar.top - 4) bad.push('window under the bar ' + w.bottom + ' > ' + bar.top)
    for (const b of document.querySelectorAll('#fileswin .fw-tools > *')) { const r = b.getBoundingClientRect(); if (r.width && r.right > w.right - 8) bad.push('tool cut off: ' + b.textContent) }
    for (const b of document.querySelectorAll('#fileswin .fw-top > *')) { const r = b.getBoundingClientRect(); if (r.right > w.right - 6 || r.left < w.left) bad.push('top cut off: ' + (b.className)) }
    const rows = [...document.querySelectorAll('#fileswin .fw-it')].filter(e => e.offsetParent); for (const e of rows) { const kids = [...e.children].filter(k => k.offsetWidth).map(k => k.getBoundingClientRect()); for (let i = 1; i < kids.length; i++) if (!document.querySelector('#fileswin').classList.contains('fw-icons') && !e.closest('.groups') && kids[i].left < kids[i - 1].right - 1) bad.push('overlap in ' + e.dataset.path) }
    return bad.length ? bad.slice(0, 5).join('; ') : true })()`)

  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` }); await nap(1200); E.stdin.write('{"t":"hello"}\n')
  check('the desktop page loads', await until('!!window.__bar3d?.on && !!window.__files', 30000), logs.join('\n') + errs.slice(-500))
  await nap(2500)

  // ---- the Alongside edition: Files' window never starts
  check('in the Alongside edition there is no Files window, and nothing is asked of a shell', !(await st()).open && !asked.some(q => q.t === 'shell.do' && /^files\./.test(q.do)))
  await toPage({ t: 'shell.ev', ev: 'files.open', data: { path: T('work'), kind: 'folder' } }); await nap(300)
  check('a stray files.open does nothing there either (the bar only passes them on in the whole-desktop edition)', !(await st()).open)

  // ---- the whole-desktop edition: Win+E opens Home
  await toPage({ t: 'shell', on: true }); await nap(500)
  await toPage({ t: 'shell.ev', ev: 'keys', data: { action: 'files' } })
  check('Win+E opens Files at Home', await until(`window.__files.state.open && window.__files.state.cur?.place === 'home'`), JSON.stringify(await st()))
  await until(`document.querySelectorAll('#fileswin .fw-side .fw-p').length > 6`)
  let s = await st(); check('Home shows your folders, Quick access and recent files in groups', await js(`document.querySelectorAll('#fileswin .fw-group').length >= 1 && document.querySelector('#fileswin .fw-group h3').textContent === 'Your folders'`))
  check('the side lists Home, This PC, your folders, drives, the Recycle Bin and Network', await js(`(() => { const t = [...document.querySelectorAll('#fileswin .fw-p .fw-pn')].map(x => x.textContent); return ['Home', 'This PC', 'Downloads', 'Recycle Bin', 'Network'].every(n => t.includes(n)) && t.some(n => /\\(C:\\)/.test(n)) })()`))
  check('the window stands above the bar, nothing cut off or overlapping', await layoutOk(), await layoutOk())
  await until(`[...document.querySelectorAll('#fileswin .fw-ic')].filter(i => i.classList.contains('pic')).length >= 4`, 8000)
  await shot('home', 'Home: your folders, Quick access, recent files (real, read only)')

  // ---- This PC
  await click('#fileswin .fw-p[data-key="this-pc"]'); await until(`window.__files.state.cur?.place === 'this-pc'`)
  check('This PC lists the drives with a bar of how full each is', await until(`document.querySelectorAll('#fileswin .fw-group.drives .fw-it .fw-space i').length >= 1 && /free of/.test(document.querySelector('#fileswin .fw-free')?.textContent)`))
  check('and the address says This PC', await js(`document.querySelector('#fileswin .fw-crumb.here').textContent === 'This PC'`))
  await until(`[...document.querySelectorAll('#fileswin .fw-group.drives .fw-ic')].every(i => i.classList.contains('pic'))`, 8000)
  check('a drive\'s picture is not the folder picture', await js(`(() => { const d = document.querySelector('#fileswin .fw-group.drives .fw-ic')?.style.backgroundImage, f = document.querySelector('#fileswin .fw-group:not(.drives) .fw-ic')?.style.backgroundImage; return !!d && d !== f })()`))
  check('drives have Windows\' own drive pictures', await js(`[...document.querySelectorAll('#fileswin .fw-group.drives .fw-ic')].every(i => i.classList.contains('pic'))`))
  check('This PC: nothing overlaps', await layoutOk(), await layoutOk()); await shot('this-pc', 'This PC: drives with space bars and your folders')

  // ---- files.open: a folder of 2,000 files
  await toPage({ t: 'shell.ev', ev: 'files.open', data: { path: T('big'), kind: 'folder', from: 'open' } }); await waitPath(T('big'))
  s = await st(); check('a folder opened from elsewhere (files.open) lands in Files', s.cur.path === T('big') && s.cur.n === 2000, JSON.stringify(s))
  check('all 2,000 are there, but only the rows on screen are drawn', s.shown === 2000 && s.drawn > 10 && s.drawn < 90, s.drawn)
  check('the status line counts them', /2,000 items/.test(await js(`document.querySelector('#fileswin .fw-count').textContent`)))
  check('the address steps end at the folder, with This PC first', await js(`(() => { const c = [...document.querySelectorAll('#fileswin .fw-crumb')].map(x => x.textContent); return c[0] === 'This PC' && /C:/.test(c[1]) && c.at(-1) === 'big' })()`))
  check('the list has its column heads (Name, Changed, Kind, Size)', await js(`[...document.querySelectorAll('#fileswin .fw-h')].map(h => h.textContent.replace(/[▴▾]/g, '')).join() === 'Name,Changed,Kind,Size'`))
  check('2,000 files: nothing overlaps', await layoutOk(), await layoutOk())
  await until(`[...document.querySelectorAll('#fileswin .fw-ic')].filter(i => i.classList.contains('pic')).length >= 10`, 8000)
  await shot('2000-files', 'A folder of 2,000 files (list view, only visible rows drawn)')
  await js(`document.querySelector('#fileswin .fw-list').scrollTop = 1e9`); await nap(300)
  check('scrolled to the end, the last file is drawn', (await shown()).includes('report 1999.txt'), (await shown()).slice(-3))
  s = await st(); check('and still only a screenful of rows exists', s.drawn < 90, s.drawn)
  await js(`document.querySelector('#fileswin .fw-list').scrollTop = 0`); await nap(200)
  // sorting and filtering
  await click('#fileswin .fw-h:nth-child(4)'); await nap(300); s = await st()
  check('a click on Size sorts by size, biggest first', s.by === 'size' && s.down === true && (await shown())[0] !== 'report 0000.txt', JSON.stringify({ by: s.by, d: s.down, f: (await shown())[0] }))
  await click('#fileswin .fw-h:nth-child(4)'); await nap(300); s = await st(); check('a second click turns it round', s.down === false && (await shown())[0] === 'report 0000.txt', (await shown())[0])
  await click('#fileswin .fw-h:nth-child(1)'); await nap(200)
  await js(`document.querySelector('#fileswin .fw-list').focus()`); await type('0019'); await nap(300); s = await st()
  check('typing in the folder filters it as you type', s.filter === '0019' && s.shown === 1 && (await shown())[0] === 'report 0019.txt', JSON.stringify({ f: s.filter, n: s.shown }))
  await key('Escape'); s = await st(); check('Escape clears the filter', s.filter === '' && s.shown === 2000)
  // picking with keys
  await js(`document.querySelector('#fileswin .fw-list').focus()`); await key('ArrowDown'); await key('ArrowDown'); s = await st()
  check('arrow keys pick the next file', s.sel.length === 1 && s.sel[0] === T('big', 'report 0001.txt'), s.sel)
  await key('ArrowDown', SHIFT); await key('ArrowDown', SHIFT); s = await st(); check('Shift+arrows pick a run of them', s.sel.length === 3, s.sel.length)
  check('the status line says how many are picked and their size', /3 picked/.test(await js(`document.querySelector('#fileswin .fw-count').textContent`)))
  await key('a', CTRL); s = await st(); check('Ctrl+A picks all 2,000', s.sel.length === 2000)
  await key('Escape'); s = await st(); check('Escape lets go of them', s.sel.length === 0 && s.open)
  await key('End'); await nap(200); s = await st(); check('End goes to the last one (and it comes into view)', s.sel[0] === T('big', 'report 1999.txt') && (await shown()).includes('report 1999.txt'))

  // ---- a folder with pictures, long names and a hidden file
  await js(`window.__files.go({ path: ${JSON.stringify(T('work'))} })`); await waitPath(T('work'))
  let names = await shown(); check('hidden files are left out at first', !names.includes('secret.txt') && names.includes('notes.txt'), names)
  check('folders come first', names[0] === 'Projects', names)
  const trunc = await js(`(() => { const n = [...document.querySelectorAll('#fileswin .fw-n')].find(b => b.textContent.startsWith('An extremely long')); return n && n.scrollWidth > n.clientWidth && n.title === n.textContent && getComputedStyle(n).textOverflow === 'ellipsis' })()`)
  check('a long name is cut short with "…" in its column, and shown whole when you point at it', trunc)
  check('long names: nothing overlaps', await layoutOk(), await layoutOk())
  await until(`[...document.querySelectorAll('#fileswin .fw-ic')].filter(i => i.classList.contains('pic')).length >= 7`, 8000)
  await shot('long-names', 'Long names cut with an ellipsis in the list, picture thumbnails small')
  await click('#fileswin .fw-tools [aria-label="Show hidden"]'); names = await shown(); s = await st()
  check('Show hidden shows them, dimmed', s.hidden && names.includes('secret.txt') && await js(`document.querySelector(${JSON.stringify(at2(T('work', 'secret.txt')))}).classList.contains('ghost')`))
  await click('#fileswin .fw-tools [aria-label="Hide hidden"]'); s = await st(); check('and Hide hidden hides them again', !s.hidden && !(await shown()).includes('secret.txt'))
  await click('#fileswin .fw-tools [aria-label="Icons"]'); s = await st()
  check('Icons view', s.view === 'icons' && await js(`document.querySelector('#fileswin').classList.contains('fw-icons')`))
  check('pictures get their own thumbnails in icons view', await until(`(() => { const e = document.querySelector(${JSON.stringify(at2(T('work', 'beach.png')))} + ' .fw-ic'); return e?.classList.contains('pic') && /^url\\("data:image\\/png/.test(e.style.backgroundImage) })()`, 10000))
  await until(`[...document.querySelectorAll('#fileswin .fw-ic')].filter(i => i.classList.contains('pic')).length >= 8`, 8000)
  check('tiles sit in a grid without touching', await js(`(() => { const r = [...document.querySelectorAll('#fileswin .fw-it')].map(e => e.getBoundingClientRect()); for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i].left < r[j].right - 1 && r[j].left < r[i].right - 1 && r[i].top < r[j].bottom - 1 && r[j].top < r[i].bottom - 1) return false; return true })()`))
  check('on a tile the name never runs into the size under it', await js(`[...document.querySelectorAll('#fileswin .fw-it')].every(e => { const n = e.querySelector('.fw-n')?.getBoundingClientRect(), u = e.querySelector('.fw-sub')?.getBoundingClientRect(), b = e.getBoundingClientRect(); return !n || !u || (n.bottom <= u.top + 1 && u.bottom <= b.bottom + 1) })`))
  check('icons view has no column heads', await js(`document.querySelector('#fileswin .fw-head').offsetHeight === 0`))
  check('a long name takes two lines on a tile, then "…"', await js(`(() => { const n = [...document.querySelectorAll('#fileswin .fw-n')].find(b => b.textContent.startsWith('Holiday')); return n && n.offsetHeight < 40 && n.scrollHeight > n.offsetHeight })()`))
  await shot('thumbnails', 'Icons view with real thumbnails (made by Windows for the test pictures)')
  await click('#fileswin .fw-tools [aria-label="List"]')

  // ---- empty, not found
  await js(`window.__files.go({ path: ${JSON.stringify(T('empty'))} })`); await waitPath(T('empty'))
  check('an empty folder says so plainly', await js(`!document.querySelector('#fileswin .fw-say').hidden && document.querySelector('#fileswin .fw-say b').textContent === 'This folder is empty'`))
  await shot('empty', 'An empty folder')
  await toPage({ t: 'shell.ev', ev: 'files.open', data: { path: T('gone', 'away'), kind: 'missing', name: 'away', from: 'open' } }); await nap(400)
  check('a missing folder from files.open: a plain "not there" message', await js(`document.querySelector('#fileswin .fw-say b')?.textContent === 'That folder is not there' && document.querySelector('#fileswin .fw-say p').textContent.includes(${JSON.stringify(T('gone', 'away'))})`))
    await addr()
  check('a click on the address turns it into a box to type in', await js(`!document.querySelector('#fileswin .fw-typed').hidden && document.activeElement.classList.contains('fw-typed')`))
  await js(`document.querySelector('#fileswin .fw-typed').value = ''`); await type(T('nope', 'deeper')); await key('Enter'); await nap(500)
  check('a typed path that is not there offers the nearest folder that is', await until(`document.querySelector('#fileswin .fw-say b')?.textContent === 'That folder is not there' && [...document.querySelectorAll('#fileswin .fw-say .btn')].some(b => b.textContent === ${JSON.stringify('Go to ' + T())})`))
  check('the address shows the whole missing path, and no column heads', await js(`document.querySelector('#fileswin .fw-crumb.here').textContent === ${JSON.stringify(T('nope', 'deeper'))} && document.querySelector('#fileswin .fw-head').offsetHeight === 0`))
  check('not found: nothing overlaps', await js(`(() => { const s = document.querySelector('#fileswin .fw-say').getBoundingClientRect(), w = document.querySelector('#fileswin .fw-view').getBoundingClientRect(); return s.left >= w.left && s.right <= w.right + 1 })()`))
  await shot('not-found', 'A folder that is not there: plain words, a way to the nearest folder')
  await click('#fileswin .fw-say .btn.main'); s = await st(); await until(`window.__files.state.cur?.path === ${JSON.stringify(T())}`)
  check('"Go to" opens the nearest folder', (await st()).cur.path === T())
  await key('l', CTRL); await js(`document.querySelector('#fileswin .fw-typed').value = ''`); await type('shell:Downloads'); await key('Enter')
  check('the address takes shell: names (shell:Downloads)', await until(`/Downloads$/i.test(window.__files.state.cur?.path ?? '')`))
  check('Ctrl+L opens the address to type in', await js(`!document.querySelector('#fileswin .fw-typed').hidden`) || (await key('l', CTRL), await js(`!document.querySelector('#fileswin .fw-typed').hidden`)))
  await js(`document.querySelector('#fileswin .fw-typed').value = ''`); await type('this pc'); await key('Enter')
  check('and place names ("This PC")', await until(`window.__files.state.cur?.place === 'this-pc'`))
  // back, forward, up
  await click('#fileswin [aria-label="Back"]'); check('Back goes to where you were', await until(`/Downloads$/i.test(window.__files.state.cur?.path ?? '')`))
  await click('#fileswin [aria-label="Forward"]'); check('Forward comes back', await until(`window.__files.state.cur?.place === 'this-pc'`))
  await js(`window.__files.go({ path: ${JSON.stringify(T('work', 'Projects'))} })`); await waitPath(T('work', 'Projects'))
  await click('#fileswin [aria-label="Up"]'); check('Up goes to the parent, with the folder you came from picked', await until(`window.__files.state.cur?.path === ${JSON.stringify(T('work'))} && window.__files.state.sel[0] === ${JSON.stringify(T('work', 'Projects'))}`))
  await key('ArrowUp', ALT); check('Alt+Up does the same', await until(`window.__files.state.cur?.path === ${JSON.stringify(T())}`))
  await click(`#fileswin .fw-crumb:last-child`); await nap(100)
  await js(`window.__files.go({ path: ${JSON.stringify(T('work'))} })`); await waitPath(T('work'))
  await click(at2(T('work', 'Projects')), 'left', 2); check('a double-click on a folder opens it in Files', await until(`window.__files.state.cur?.path === ${JSON.stringify(T('work', 'Projects'))}`))
  await key('Backspace'); await waitPath(T('work'))
  let n0 = filesAsked('files.run').length; await click(at2(T('work', 'notes.txt')), 'left', 2); await nap(400)
  check('a double-click on a file asks Windows to open it with its app', filesAsked('files.run').length === n0 + 1 && filesAsked('files.run').at(-1).path === T('work', 'notes.txt'))
  check('(the test copy only says what it would run)', await until(`/would open notes\\.txt/.test(document.querySelector('#toast')?.textContent ?? '')`))

  // ---- rename in place, new folder, undo
  await click(at2(T('work', 'notes.txt'))); await key('F2'); await nap(200)
  const ren = await js(`(() => { const i = document.querySelector('#fileswin .fw-ren-in'); return i && { v: i.value, a: i.selectionStart, b: i.selectionEnd, f: document.activeElement === i } })()`)
  check('F2: the name becomes a box, with the name picked and not its extension', ren && ren.v === 'notes.txt' && ren.a === 0 && ren.b === 5 && ren.f, JSON.stringify(ren))
  await type('ideas?'); await nap(150)
  check('a name Windows does not allow is said at once', await js(`!document.querySelector('#fileswin .fw-ren-why').hidden && /does not allow/.test(document.querySelector('#fileswin .fw-ren-why').textContent)`))
  check('rename: nothing overlaps', await layoutOk(), await layoutOk())
  await shot('rename', 'Rename in place (F2), with a warning for a name Windows does not allow')
  await key('Backspace'); await key('Enter')
  check('Enter renames it with Windows\' engine', await until(`(${JSON.stringify(T('work'))} && window.__files.state.cur?.n) && [...document.querySelectorAll('#fileswin .fw-n')].some(b => b.textContent === 'ideas.txt')`, 8000) && fs.existsSync(T('work', 'ideas.txt')))
  check('Undo becomes possible', await until(`window.__files.state.undo > 0 && !document.querySelector('#fileswin .fw-tools [aria-label="Undo rename"]').disabled`))
  await key('z', CTRL); check('Ctrl+Z undoes the rename', await until(`[...document.querySelectorAll('#fileswin .fw-n')].some(b => b.textContent === 'notes.txt')`, 8000) && fs.existsSync(T('work', 'notes.txt')))
  await click('#fileswin .fw-tools [aria-label="New folder"]')
  check('New folder makes "New folder" and opens its name to type', await until(`document.querySelector('#fileswin .fw-ren-in')?.value === 'New folder'`, 8000) && fs.existsSync(T('work', 'New folder')))
  await js(`document.querySelector('#fileswin .fw-ren-in').select()`); await type('Holiday'); await key('Enter')
  check('and typing a name there names it', await until(`[...document.querySelectorAll('#fileswin .fw-n')].some(b => b.textContent === 'Holiday')`, 8000) && fs.existsSync(T('work', 'Holiday')))

  // ---- copy and paste, delete, Shift+Delete
  await click(at2(T('work', 'beach.png'))); await click(at2(T('work', 'mountains.png')), 'left', 1, CTRL); s = await st()
  check('Ctrl+click picks a second one', s.sel.length === 2)
  await key('c', CTRL); await nap(300); check('Ctrl+C copies them (Explorer\'s clipboard formats, in the core)', filesAsked('files.clip').some(q => q.how === 'copy' && q.items.length === 2))
  await js(`window.__files.go({ path: ${JSON.stringify(T('to'))} })`); await waitPath(T('to')); await js(`document.querySelector('#fileswin .fw-list').focus()`)
  check('Paste is ready in another folder', await until(`!document.querySelector('#fileswin .fw-tools [aria-label="Paste"]').disabled`))
  await key('v', CTRL); check('Ctrl+V pastes them with Windows\' engine', await until(`[...document.querySelectorAll('#fileswin .fw-n')].map(b => b.textContent).sort().join() === 'beach.png,mountains.png'`, 10000) && fs.existsSync(T('to', 'beach.png')))
  await click(at2(T('to', 'beach.png'))); n0 = filesAsked('files.op').length; await key('Delete', SHIFT); await nap(300)
  const dlg = await js(`(() => { const d = document.querySelector('.dlg'); return d && { t: d.querySelector('h3').textContent, b: [...d.querySelectorAll('button')].map(b => b.textContent) } })()`)
  check('Shift+Delete asks first, with answers to tap', dlg?.t === 'Delete for good?' && JSON.stringify(dlg.b) === JSON.stringify(['Keep it', 'Delete for good']), JSON.stringify(dlg))
  await shot('delete-ask', 'Shift+Delete asks first, in the desktop\'s glass, with answers to tap')
  await js(`[...document.querySelectorAll('.dlg button')].find(b => b.textContent === 'Keep it').click()`); await nap(300)
  check('"Keep it" keeps it', filesAsked('files.op').length === n0 && fs.existsSync(T('to', 'beach.png')))
  await key('Delete', SHIFT); await nap(300); await js(`[...document.querySelectorAll('.dlg button')].find(b => b.textContent === 'Delete for good').click()`)
  check('"Delete for good" deletes it, not to the Recycle Bin', await until(`![...document.querySelectorAll('#fileswin .fw-n')].some(b => b.textContent === 'beach.png')`, 8000) && filesAsked('files.op').at(-1).forever === true && !fs.existsSync(T('to', 'beach.png')))
  await nap(350) /* the question's glass fades out first */; await click(at2(T('to', 'mountains.png'))); await key('Delete'); await nap(200)
  check('Delete sends it to the Recycle Bin without asking (as in Windows)', !(await js(`!!document.querySelector('.dlg')`)) && filesAsked('files.op').at(-1).op === 'delete' && !filesAsked('files.op').at(-1).forever)
  check('the job shows at the bottom, then says Done', await until(`/Done|Deleted/.test(document.querySelector('#fileswin .fw-jobs').textContent) || !fs.existsSync(${JSON.stringify(T('to', 'mountains.png'))})`, 8000))

  // ---- a copy in progress (pretend events, so it can be seen half way)
  await js(`window.__files.go({ path: ${JSON.stringify(T('big'))} })`); await waitPath(T('big'))
  await toPage({ t: 'shell.ev', ev: 'files.job', data: { job: 900, op: 'copy', state: 'start' } }); await toPage({ t: 'shell.ev', ev: 'files.job', data: { job: 900, op: 'copy', state: 'run', pct: 46, item: 'report 0921.txt' } })
  check('a copy in progress shows what it is doing and how far along', await until(`/Copying report 0921\\.txt/.test(document.querySelector('#fileswin .fw-jobs').textContent) && document.querySelector('#fileswin .fw-job .fw-jbar i').style.width === '46%'`))
  check('with a Stop button', await js(`[...document.querySelectorAll('#fileswin .fw-jstop')].some(b => b.textContent === 'Stop')`))
  check('copy in progress: nothing overlaps', await layoutOk(), await layoutOk())
  await shot('copying', 'A copy in progress: the line at the bottom, with Stop (Windows\' own progress window shows too in real use)')
  await click('#fileswin .fw-jstop'); check('Stop asks the core to stop that job', filesAsked('files.stop').at(-1)?.job === 900)
  await toPage({ t: 'shell.ev', ev: 'files.job', data: { job: 900, op: 'copy', state: 'done', ok: false, stopped: true, folders: [] } })
  check('a stopped job says so', await until(`/Stopped/.test(document.querySelector('#fileswin .fw-jobs').textContent)`))

  // ---- Windows' own right-click menu, in glass
  await js(`window.__files.go({ path: ${JSON.stringify(T('work'))} })`); await waitPath(T('work'))
  const r0 = await js(`(() => { const r = document.querySelector(${JSON.stringify(at2(T('work', 'budget 2027.csv')))}).getBoundingClientRect(); return { x: r.left + 120, y: r.top + 14 } })()`)
  await mouse('mouseMoved', r0.x, r0.y); await mouse('mousePressed', r0.x, r0.y, 'right', 1); await mouse('mouseReleased', r0.x, r0.y, 'right', 1)
  check('right-click picks the file and opens Windows\' own menu for it, in glass', await until(`!!document.querySelector('.fw-menu .fw-mi')`, 10000) && (await st()).sel[0] === T('work', 'budget 2027.csv'))
  const menu = await js(`[...document.querySelectorAll('.fw-menu .fw-mt')].map(t => t.textContent)`)
  check('it has Windows\' entries: Open, Open with, Send to, Cut, Copy, Delete, Rename, Properties', ['Open', 'Cut', 'Copy', 'Delete', 'Rename', 'Properties'].every(t => menu.includes(t)) && menu.some(t => /^Open with/.test(t)) && menu.includes('Send to'), menu)
  check('Open is the main entry (in bold)', await js(`[...document.querySelectorAll('.fw-menu .fw-mi.main .fw-mt')].map(t => t.textContent).includes('Open')`))
  check('the menu fits on the screen', await js(`(() => { const r = document.querySelector('.fw-menu').getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight })()`))
  await js(`(() => { const b = [...document.querySelectorAll('.fw-menu .fw-mi')].find(b => b.querySelector('.fw-mt').textContent === 'Send to'); b.dispatchEvent(new PointerEvent('pointerenter')) })()`); await nap(250)
  check('pointing at Send to opens its own list beside it', await until(`document.querySelectorAll('.fw-menu').length === 2 && document.querySelectorAll('.fw-menu')[1].querySelectorAll('.fw-mi').length >= 2`, 3000))
  check('the second list does not cover the first', await js(`(() => { const [a, b] = [...document.querySelectorAll('.fw-menu')].map(m => m.getBoundingClientRect()); return b.left >= a.right - 8 || b.right <= a.left + 8 })()`))
  await shot('menu', 'Windows\' own right-click menu for a file, in the desktop\'s glass, with Send to open')
  await key('Escape'); check('Escape closes the open list first', await js(`document.querySelectorAll('.fw-menu').length === 1`)); await key('Escape'); check('Escape closes the menu, a step at a time', !(await js(`!!document.querySelector('.fw-menu')`)) && (await st()).open)
  await mouse('mousePressed', r0.x, r0.y, 'right', 1); await mouse('mouseReleased', r0.x, r0.y, 'right', 1); await until(`!!document.querySelector('.fw-menu .fw-mi')`, 10000)
  await js(`[...document.querySelectorAll('.fw-menu .fw-mi')].find(b => b.querySelector('.fw-mt').textContent === 'Rename').click()`)
  check('Rename from Windows\' menu renames in place in Files', await until(`document.querySelector('#fileswin .fw-ren-in')?.value === 'budget 2027.csv'`))
  await key('Escape'); check('Escape leaves the name as it was', !(await js(`!!document.querySelector('#fileswin .fw-ren-in')`)) && fs.existsSync(T('work', 'budget 2027.csv')))
  await mouse('mousePressed', r0.x, r0.y, 'right', 1); await mouse('mouseReleased', r0.x, r0.y, 'right', 1); await until(`!!document.querySelector('.fw-menu .fw-mi')`, 10000)
  await js(`[...document.querySelectorAll('.fw-menu .fw-mi')].find(b => b.querySelector('.fw-mt').textContent === 'Properties').click()`); await nap(400)
  check('Properties goes to Windows (the test copy only says it would)', filesAsked('files.menu.do').length >= 1 && filesAsked('files.menu.do').at(-1).at?.length === 2)
  const blank = await js(`(() => { const r = document.querySelector('#fileswin .fw-list').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 30 } })()`)
  await mouse('mouseMoved', blank.x, blank.y); await mouse('mousePressed', blank.x, blank.y, 'right', 1); await mouse('mouseReleased', blank.x, blank.y, 'right', 1)
  check('right-click on empty space: the folder\'s own menu (New, Properties...) with Files\' Refresh, View and New folder first', await until(`(() => { const t = [...document.querySelectorAll('.fw-menu .fw-mt')].map(t => t.textContent); return t[0] === 'Refresh' && t.includes('New folder') && t.includes('New') && t.includes('Properties') })()`, 10000), await js(`[...document.querySelectorAll('.fw-menu .fw-mt')].map(t => t.textContent)`))
  check('and nothing stays picked', (await st()).sel.length === 0)
  await shot('menu-folder', 'Right-click on empty space: Files\' own entries, then Windows\' folder menu (terminal, Git... as installed)')
  await key('Escape')

  // ---- the Recycle Bin (pretend: the real one is never shown or touched here)
  const now = Date.now(); const BIN = [['Old report.docx', 'C:\\Users\\Someone\\Documents', 48213, 2], ['Holiday photo 0042.jpg', 'D:\\Photos\\2026\\Summer', 3_904_221, 30], ['Unused project folder', 'C:\\Users\\Someone\\Projects', 0, 400, true], ['notes (copy).txt', 'C:\\Users\\Someone\\Desktop', 912, 2000]].map(([name, from, size, min, dir]) => ({ name, from, size, at: now - min * 6e4, dir: !!dir, path: 'D:\\$RECYCLE.BIN\\S-1-5-21\\$R' + name.slice(0, 4).toUpperCase(), type: dir ? 'File folder' : 'File', ext: '', binned: true }))
  fake['files.list'] = q => q.place === 'recycle-bin' ? { ok: true, data: { kind: 'place', place: 'recycle-bin', path: 'recycle-bin', name: 'Recycle Bin', items: BIN, total: 3_953_346, crumbs: [{ name: 'Recycle Bin', path: 'recycle-bin' }] } } : undefined
  let fj = 950; fake['files.op'] = q => { if (!(['restore', 'empty-bin'].includes(q.op) || q.op === 'delete' && q.items?.some(p => p.includes('$RECYCLE')))) return undefined; const j = ++fj; setTimeout(() => toPage({ t: 'shell.ev', ev: 'files.job', data: { job: j, op: q.op, state: 'done', ok: true, folders: ['recycle-bin'] } }), 400); return { ok: true, data: { job: j, op: q.op } } } /* pretend jobs end as real ones do */
  await click('#fileswin .fw-p[data-key="recycle-bin"]'); await until(`window.__files.state.cur?.place === 'recycle-bin'`)
  check('the Recycle Bin lists what was deleted, where it was and when', await js(`[...document.querySelectorAll('#fileswin .fw-h')].map(h => h.textContent.replace(/[▴▾]/g, '')).join() === 'Name,Where it was,Deleted,Size' && document.querySelectorAll('#fileswin .fw-it').length === 4`))
  check('its tools are Restore, Restore all, Delete for good and Empty Recycle Bin', await js(`['Restore', 'Restore all', 'Delete for good', 'Empty Recycle Bin'].every(n => !!document.querySelector('#fileswin .fw-tools [aria-label="' + n + '"]'))`))
  check('the Recycle Bin: nothing overlaps', await layoutOk(), await layoutOk())
  await click(`#fileswin .fw-it[data-path="${BIN[1].path.replace(/\\/g, '\\\\').replace(/\$/g, '\\$')}"]`); await nap(100)
  await shot('recycle-bin', 'The Recycle Bin (pretend items): where each was, when it was deleted, Restore and Empty')
  n0 = filesAsked('files.op').length; await click('#fileswin .fw-tools [aria-label="Restore"]'); await nap(200)
  check('Restore asks for that item to go back', filesAsked('files.op').at(-1)?.op === 'restore' && filesAsked('files.op').at(-1).items[0] === BIN[1].path)
  await click('#fileswin .fw-tools [aria-label="Empty Recycle Bin"]'); await nap(300)
  check('Empty Recycle Bin asks first, with answers to tap', await js(`document.querySelector('.dlg h3')?.textContent === 'Empty the Recycle Bin?' && [...document.querySelectorAll('.dlg button')].map(b => b.textContent).join() === 'Keep them,Empty it'`))
  await js(`[...document.querySelectorAll('.dlg button')].find(b => b.textContent === 'Keep them').click()`); await nap(300)
  check('and "Keep them" empties nothing', !filesAsked('files.op').some(q => q.op === 'empty-bin'))
  await click('#fileswin .fw-tools [aria-label="Empty Recycle Bin"]'); await nap(300); await js(`[...document.querySelectorAll('.dlg button')].find(b => b.textContent === 'Empty it').click()`); await nap(300)
  check('"Empty it" asks the core to empty it (pretend here)', filesAsked('files.op').some(q => q.op === 'empty-bin'))
  await click(`#fileswin .fw-it[data-path="${BIN[0].path.replace(/\\/g, '\\\\').replace(/\$/g, '\\$')}"]`); await key('Delete'); await nap(300)
  check('Delete in the Recycle Bin is for good, so it asks first', await js(`document.querySelector('.dlg h3')?.textContent === 'Delete for good?'`))
  await key('Escape'); delete fake['files.list']; delete fake['files.op']

  // ---- dragging inside Files, and files dropped in from another app
  await js(`window.__files.go({ path: ${JSON.stringify(T('work'))} })`); await waitPath(T('work')); await nap(300)
  await click(at2(T('work', 'notes.txt'))); const d0 = await at(at2(T('work', 'notes.txt'))), d1 = await at(at2(T('work', 'Projects')))
  await mouse('mousePressed', d0.x, d0.y, 'left', 1); await mouse('mouseMoved', d0.x + 20, d0.y - 10, 'left'); await mouse('mouseMoved', d1.x + 30, d1.y, 'left'); await nap(150)
  check('dragging a file shows what will happen, and lights the folder under it', await js(`document.querySelector('.fw-ghost')?.textContent === 'Move to Projects' && document.querySelector(${JSON.stringify(at2(T('work', 'Projects')))}).classList.contains('fw-drop')`), await js(`document.querySelector('.fw-ghost')?.textContent`))
  await shot('drag', 'Dragging a file onto a folder: "Move 1 item to Projects", the folder lit')
  await mouse('mouseReleased', d1.x + 30, d1.y, 'left', 1)
  check('letting go there moves it, with Windows\' engine', await until(`![...document.querySelectorAll('#fileswin .fw-n')].some(b => b.textContent === 'notes.txt')`, 8000) && fs.existsSync(T('work', 'Projects', 'notes.txt')))
  await key('z', CTRL); check('and Ctrl+Z moves it back', await until(`[...document.querySelectorAll('#fileswin .fw-n')].some(b => b.textContent === 'notes.txt')`, 8000) && fs.existsSync(T('work', 'notes.txt')))
  await click(at2(T('work', 'notes.txt'))); const d2 = await at(at2(T('work', 'notes.txt')))
  await mouse('mousePressed', d2.x, d2.y, 'left', 1); await mouse('mouseMoved', d2.x + 3, d2.y + 40, 'left'); await mouse('mouseMoved', d2.x + 3, d2.y + 80, 'left'); await nap(100)
  check('dragging onto a file (not a folder) offers nothing', await js(`document.querySelector('.fw-ghost')?.classList.contains('no')`))
  await mouse('mouseReleased', d2.x + 3, d2.y + 80, 'left', 1); await nap(300); check('and letting go there does nothing', fs.existsSync(T('work', 'notes.txt')))
  await js(`window.__files.go({ path: ${JSON.stringify(T('to'))} })`); await waitPath(T('to'))
  n0 = filesAsked('files.op').length
  await js(`(() => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'dropped.txt')); const r = document.querySelector('#fileswin .fw-list').getBoundingClientRect(), o = { dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.bottom - 40, bubbles: true, cancelable: true }; document.querySelector('#fileswin .fw-list').dispatchEvent(new DragEvent('dragover', o)); document.querySelector('#fileswin .fw-list').dispatchEvent(new DragEvent('drop', o)) })()`)
  check('a file dropped in from another app is copied into the open folder', await until(`[...document.querySelectorAll('#fileswin .fw-n')].some(b => b.textContent === 'dropped.txt')`, 8000) && fs.readFileSync(T('to', 'dropped.txt'), 'utf8') === 'from another app' && fs.existsSync(T('dropsrc', 'dropped.txt')))
  check('(through the window, which knows where it came from)', filesAsked('files.op').length === n0 + 1 && filesAsked('files.op').at(-1).op === 'copy' && filesAsked('files.op').at(-1).to === T('to'))
  check('the page\'s own "only pictures can be dropped here" message did not show', !/Only pictures/.test(await js(`document.querySelector('#toast')?.textContent ?? ''`)))

  // ---- search: as you type, from the core's own index (a test index of the temp folder only, kept in the temp folder)
  const coreAsk = q => new Promise(r => { const m = ++pid; pend.set(m, '__t' + m); const off = coreWaits.set('__t' + m, r); sock.write(JSON.stringify({ ...q, id: m }) + '\n') })
  await coreAsk({ do: 'files.index', roots: [T()], store: path.join(tmp, 'index') })
  check('a test index of the temp folder is built (in the temp folder)', !!(await (async () => { for (let i = 0; i < 60; i++) { const s = (await coreAsk({ do: 'files.index.status' })).data; if (s?.ready && !s.building) return s; await nap(150) } })()))
  fs.writeFileSync(T('work', 'Projects', 'Project Report 2027.docx'), 'doc'); fs.writeFileSync(T('work', 'receipt march.pdf'), '%PDF-1.4\n%%EOF\n'); fs.writeFileSync(T('work', 'Projects', 'main.js'), 'const hello = "world"\nexport function greet(name) {\n  return `Hello ${name}`\n}\n')
  await nap(900) /* the index hears of new files from Windows */
  await js(`window.__files.go({ path: ${JSON.stringify(T('work'))} })`); await waitPath(T('work'))
  await click('#fileswin .fw-findw'); await type('plan')
  check('typing searches this folder and everything in it (Projects\\plan.md is found)', await until(`window.__files.state.search?.n >= 1 && window.__files.state.search.top.includes('plan.md')`, 8000), JSON.stringify((await st()).search))
  check('the search was answered by the index in a few milliseconds', ((await st()).search?.ms ?? 99) < 50, (await st()).search?.ms)
  check('a result says where it is ("Projects"), with Name, Where, Changed and Size heads', await js(`[...document.querySelectorAll('#fileswin .fw-h')].map(h => h.textContent.replace(/[▴▾]/g, '')).join() === 'Name,Where,Changed,Size' && [...document.querySelectorAll('#fileswin .fw-wh')].some(w => w.textContent === 'Projects')`))
  check('the words typed are lit in the names', await js(`[...document.querySelectorAll('#fileswin .fw-n mark')].some(m => m.textContent.toLowerCase() === 'plan')`))
  check('the chips to narrow it show: In work, kinds, dates, Look inside files', await js(`(() => { const t = [...document.querySelectorAll('#fileswin .fw-filters .fw-chip')].map(c => c.textContent); return t[0] === 'In work' && ['Pictures', 'Documents', 'Music', 'Videos', 'Folders', 'Today', 'This week', 'Look inside files'].every(x => t.includes(x)) })()`))
  check('the status line says how many and how fast', /found in .*ms · in work/.test(await js(`document.querySelector('#fileswin .fw-count').textContent`)), await js(`document.querySelector('#fileswin .fw-count').textContent`))
  check('search: nothing overlaps', await layoutOk(), await layoutOk())
  await shot('search', 'Search as you type: "plan" found in Projects, the word lit, chips to narrow it')
  await js(`(() => { const i = document.querySelector('#fileswin .fw-find'); i.value = ''; i.dispatchEvent(new Event('input')) })()`); await type('prj rep')
  check('short forms find it ("prj rep" is Project Report 2027)', await until(`window.__files.state.search?.top?.[0] === 'Project Report 2027.docx'`, 8000), JSON.stringify((await st()).search?.top))
  await js(`(() => { const i = document.querySelector('#fileswin .fw-find'); i.value = ''; i.dispatchEvent(new Event('input')) })()`); await type('reciept')
  check('a misspelling still finds it ("reciept" is receipt march.pdf)', await until(`window.__files.state.search?.top?.includes('receipt march.pdf')`, 8000), JSON.stringify((await st()).search?.top))
  await js(`(() => { const i = document.querySelector('#fileswin .fw-find'); i.value = ''; i.dispatchEvent(new Event('input')) })()`); await type('pictures from this week')
  check('a plain sentence becomes filters: pictures, this week (shown as chips Files understood)', await until(`(() => { const s = window.__files.state.search; return s?.parsed?.smart && s.parsed.chips.map(c => c.label).join() === 'Pictures,This week' && s.n >= 3 && s.top.every(n => /\\.png$/.test(n)) })()`, 8000), JSON.stringify((await st()).search))
  check('each understood part is a chip with ×', await js(`document.querySelectorAll('#fileswin .fw-chip.smart .fw-cx').length === 2`))
  await shot('search-smart', 'A sentence read as filters: "pictures from this week", the understood chips in green')
  await click('#fileswin .fw-chip.smart'); check('tapping one takes it away (the search again without it)', await until(`window.__files.state.search?.parsed?.chips?.length === 1 && /kind:pictures|date:(this)?week/.test(document.querySelector('#fileswin .fw-find').value)`, 8000), await js(`document.querySelector('#fileswin .fw-find').value`))
  await js(`(() => { const i = document.querySelector('#fileswin .fw-find'); i.value = ''; i.dispatchEvent(new Event('input')) })()`); await type('e')
  await until(`window.__files.state.search?.q === 'e'`, 5000); await click(`#fileswin .fw-filters .fw-chip:nth-of-type(3)`) /* Documents */
  check('a kind chip narrows the results (Documents)', await until(`window.__files.state.kind === 'docs' && window.__files.state.search?.n >= 1 && window.__files.state.search.top.every(n => /\\.(txt|csv|md|docx|pdf)$/.test(n))`, 8000), JSON.stringify((await st()).search?.top))
  await click(`#fileswin .fw-filters .fw-chip:nth-of-type(3)`); await nap(300)
  await js(`(() => { const i = document.querySelector('#fileswin .fw-find'); i.value = ''; i.dispatchEvent(new Event('input')) })()`); await type('zzqxw')
  check('nothing found says so plainly, with ways on to tap', await until(`/Nothing found for/.test(document.querySelector('#fileswin .fw-say b')?.textContent ?? '') && [...document.querySelectorAll('#fileswin .fw-say .btn')].map(b => b.textContent).join() === 'Search everywhere,Look inside files,Clear the search'`, 8000), await js(`document.querySelector('#fileswin .fw-say')?.textContent`))
  check('no results: nothing overlaps', await layoutOk(), await layoutOk()); await shot('search-none', 'No results: plain words and answers to tap')
  await js(`(() => { const i = document.querySelector('#fileswin .fw-find'); i.value = ''; i.dispatchEvent(new Event('input')) })()`); await type('greet')
  await until(`window.__files.state.search?.q === 'greet'`, 5000); await click(`#fileswin .fw-filters .fw-chip[title^="Find the words"]`)
  check('Look inside files finds the words in a file\'s text, with the line they are on', await until(`window.__files.state.search?.inside && window.__files.state.search.done && window.__files.state.search.top.includes('main.js') && /greet\\(name\\)/.test(document.querySelector('#fileswin .fw-wh q')?.textContent ?? '')`, 10000), JSON.stringify((await st()).search))
  await shot('search-inside', 'Look inside files: main.js, with the line "export function greet(name)"')
  await key('Escape'); await nap(200); check('Escape ends the search and the folder is back', !(await st()).search && (await st()).shown >= 5 && !(await js(`document.querySelector('#fileswin').classList.contains('fw-searching')`)))
  // the launcher shows files under the apps
  await toPage({ t: 'shell.ev', ev: 'keys', data: { action: 'launcher' } }); await nap(400)
  if (await js(`!!document.querySelector('#launcher:not([hidden])')`)) {
    await js(`(() => { const i = document.querySelector('#lfind'); i.value = 'mountains'; i.dispatchEvent(new Event('input')) })()`)
    check('the launcher (Win key) shows your files under the apps as you type', await until(`[...document.querySelectorAll('#launcher .lfile b')].some(b => b.textContent === 'mountains.png') && [...document.querySelectorAll('#launcher .lfile b')].some(b => b.textContent === 'See all in Files')`, 8000))
    await shot('launcher-files', 'The launcher: files under the apps, with "See all in Files"')
    await js(`[...document.querySelectorAll('#launcher .lfile')].find(r => r.textContent.includes('See all in Files')).click()`)
    check('"See all in Files" opens Files with the search ready', await until(`window.__files.state.search?.q === 'mountains' && window.__files.state.search.top.includes('mountains.png')`, 8000), JSON.stringify((await st()).search))
    await key('Escape')
  } else check('the launcher opens (Win key)', false)
  await toPage({ t: 'files.find', text: 'the png from this week' }); check('Tiffany\'s "find the png from this week" opens Files with that search, read as filters', await until(`window.__files.state.search?.parsed?.chips?.some(c => c.key === 'ext') && window.__files.state.search.n >= 1`, 8000), JSON.stringify((await st()).search))
  await key('Escape')

  // ---- the preview pane
  await js(`window.__files.go({ path: ${JSON.stringify(T('work'))} })`); await waitPath(T('work')); await js(`document.querySelector('#fileswin .fw-list').focus()`)
  await key('p', ALT); check('Alt+P opens the preview pane, sliding in', await until(`window.__files.state.pv && document.querySelector('#fileswin').classList.contains('fw-pvon') && document.querySelector('#fileswin .fw-pv').getBoundingClientRect().width > 250`, 3000))
  await click(at2(T('work', 'beach.png')))
  check('a picture shows big, with its dimensions', await until(`!!document.querySelector('#fileswin .fw-pvc:not(.out) .fw-pvm img.in') && [...document.querySelectorAll('#fileswin .fw-pvc:not(.out) .fw-pvd dd')].some(d => d.textContent === '320 × 200')`, 8000), await js(`document.querySelector('#fileswin .fw-pv')?.textContent`))
  check('preview: nothing overlaps', await layoutOk(), await layoutOk()); await shot('preview-picture', 'The preview pane: a picture big, with Kind, Size, Dimensions, dates')
  await click(at2(T('work', 'notes.txt')))
  check('a text file shows its start, with line numbers', await until(`document.querySelector('#fileswin .fw-pvc:not(.out) .fw-pvt span')?.textContent === 'hello'`, 8000))
  await js(`window.__files.go({ path: ${JSON.stringify(T('work', 'Projects'))} })`); await waitPath(T('work', 'Projects')); await click(at2(T('work', 'Projects', 'main.js')))
  check('code shows with its lines', await until(`[4, 5].includes(document.querySelectorAll('#fileswin .fw-pvc:not(.out) .fw-pvt span').length) && /greet/.test(document.querySelector('#fileswin .fw-pvc:not(.out) .fw-pvt').textContent)`, 8000)); await shot('preview-text', 'The preview pane: code, with line numbers')
  await js(`window.__files.go({ path: ${JSON.stringify(T('work'))} })`); await waitPath(T('work')); await click(at2(T('work', 'receipt march.pdf')))
  check('a PDF shows its page (or its icon where Windows has no picture of it) and its details', await until(`!!document.querySelector('#fileswin .fw-pvc:not(.out) .fw-pvm :is(img,.fw-ic)') && /PDF|pdf/.test(document.querySelector('#fileswin .fw-pvc:not(.out) .fw-pvd')?.textContent ?? '')`, 8000), await js(`document.querySelector('#fileswin .fw-pv')?.textContent`))
  await shot('preview-pdf', 'The preview pane: a PDF')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 700, height: 900, deviceScaleFactor: 1, mobile: false }); await nap(700); await click(at2(T('work', 'mountains.png')))
  check('in a narrow window the preview floats over the list\'s right side, nothing cut off', await until(`(() => { const p = document.querySelector('#fileswin .fw-pvin').getBoundingClientRect(), w = document.querySelector('#fileswin').getBoundingClientRect(); return p.width > 200 && p.right <= w.right + 1 && p.left >= w.left && !!document.querySelector('#fileswin .fw-pvc:not(.out) img.in') })()`, 8000))
  await shot('preview-narrow', 'A narrow window: the preview floats over the list')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }); await nap(500)
  await key('p', ALT); check('Alt+P puts it away again', await until(`!window.__files.state.pv`, 2000))

  // ---- phones and cameras under This PC (pretend: no phone is plugged in here)
  const realPC = (await coreAsk({ do: 'files.list', place: 'this-pc' })).data
  fake['files.list'] = q => q.place === 'this-pc' ? { ok: true, data: { ...realPC, items: [...realPC.items, { name: 'Pixel 8', path: '::{20D04FE0-3AEA-1069-A2D8-08002B30309D}\\\\?\\usb#vid_18d1&pid_4ee1#pretend', dir: true, device: { kind: 'phone' }, type: 'Phone', virtual: true, size: 0, at: 0 }, { name: 'Canon EOS R6', path: '::{20D04FE0-3AEA-1069-A2D8-08002B30309D}\\\\?\\usb#vid_04a9#pretend2', dir: true, device: { kind: 'camera' }, type: 'Camera', virtual: true, size: 0, at: 0 }] } } : undefined
  await click('#fileswin .fw-p[data-key="this-pc"]'); await until(`window.__files.state.cur?.place === 'this-pc'`)
  check('a phone and a camera show under This PC, with Drives and devices', await until(`[...document.querySelectorAll('#fileswin .fw-group.drives .fw-it .fw-n')].map(n => n.textContent).join().includes('Pixel 8') && !!document.querySelector('#fileswin .fw-ic.dev.phone') && !!document.querySelector('#fileswin .fw-ic.dev.camera')`, 8000))
  check('This PC with devices: nothing overlaps', await layoutOk(), await layoutOk()); await shot('phone', 'A phone and a camera under This PC (pretend devices)')
  delete fake['files.list']

  // ---- weight: a drop is caught by the folder, a drag leaves the window as Windows' own drag
  await js(`window.__files.go({ path: ${JSON.stringify(T('work'))} })`); await waitPath(T('work')); await nap(300)
  await click(at2(T('work', 'notes.txt'))); const g0 = await at(at2(T('work', 'notes.txt'))), g1 = await at(at2(T('work', 'Projects')))
  await js(`(() => { const fa = document.querySelector('#fileswin .fw-list').getBoundingClientRect(); window.__wideBefore = new Set([...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().width > fa.width + 4)); return true })()`) /* what is that wide already (the window, its panes, the scrim) */
  await mouse('mousePressed', g0.x, g0.y, 'left', 1); for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', g0.x + (g1.x + 30 - g0.x) * i / 8, g0.y + (g1.y - g0.y) * i / 8, 'left'); await nap(16) }
  await nap(120); check('the dragged file is a card held right under the pointer, and the folder under it makes room', await js(`!!document.querySelector('.fw-stack .fw-card.top') && document.querySelector('.fw-ghost')?.textContent === 'Move to Projects' && window.__files.state.dragging && document.querySelector(${JSON.stringify(at2(T('work', 'Projects')))}).style.scale !== ''`))
  const wideNow = await js(`(() => { const fa = document.querySelector('#fileswin .fw-list').getBoundingClientRect(), before = window.__wideBefore ?? new Set(); const wide = [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); if (r.width <= fa.width + 4 || before.has(e)) return false; const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; return s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.backgroundImage !== 'none' || s.boxShadow !== 'none' || parseFloat(s.borderTopWidth) > 0 }); return wide.map(e => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().width)) })()`)
  const rowLit = await js(`(() => { const t = document.querySelector(${JSON.stringify(at2(T('work', 'Projects')))}), s = getComputedStyle(t), n = t.querySelector('.fw-n'), ns = getComputedStyle(n); return { row: s.backgroundImage === 'none' && s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.boxShadow === 'none', name: ns.backgroundColor !== 'rgba(0, 0, 0, 0)' && n.getBoundingClientRect().width < t.getBoundingClientRect().width / 2, w: Math.round(t.getBoundingClientRect().width), nw: Math.round(n.getBoundingClientRect().width) } })()`)
  check('during a drag nothing wider than the file area is drawn (no long box across the screen): only the card, the folder and its neighbours', wideNow?.length === 0, JSON.stringify(wideNow))
  check('and the folder row under it lights only the folder (its icon opens, its name takes the light), never the whole width of the row', rowLit?.row && rowLit.name, JSON.stringify(rowLit))
  await shot('drag-stack', 'Dragging: the file as a card with weight, the folder swelling, its neighbours sliding aside')
  const frames = []; await mouse('mouseReleased', g1.x + 30, g1.y, 'left', 1)
  for (let i = 0; i < 10; i++) { const r = await cdp('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, g1.x - 300), y: Math.max(0, g1.y - 160), width: 760, height: 320, scale: 1 } }); frames.push(r.result.data) }
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); frames.forEach((f, i) => fs.writeFileSync(path.join(SHOTS, `files-drop-${String(i + 1).padStart(2, '0')}.png`), Buffer.from(f, 'base64'))); shots.push('files-drop-01..10.png  The drop, frame by frame: the card dives into Projects, the folder dips and settles, the rows round it are pushed and spring back') }
  check('the move happens', await until(`![...document.querySelectorAll('#fileswin .fw-n')].some(b => b.textContent === 'notes.txt')`, 8000) && fs.existsSync(T('work', 'Projects', 'notes.txt')))
  check('and when it has all settled nothing moves (no animation while idle)', await until(`window.__files.state.moving === 0 && !document.querySelector('.fw-stack')`, 4000))
  await key('z', CTRL); await until(`[...document.querySelectorAll('#fileswin .fw-n')].some(b => b.textContent === 'notes.txt')`, 8000)
  check('the file coming back drops in (it lands and glows once)', await until(`!!document.querySelector(${JSON.stringify(at2(T('work', 'notes.txt')))} + '.landed')`, 3000))
  n0 = filesAsked('files.dragout').length; await click(at2(T('work', 'mountains.png'))); const o0 = await at(at2(T('work', 'mountains.png')))
  await mouse('mousePressed', o0.x, o0.y, 'left', 1); await mouse('mouseMoved', o0.x + 30, o0.y, 'left'); await mouse('mouseMoved', 1919.5, o0.y, 'left'); await nap(300)
  check('dragged out of the window, it becomes Windows\' own drag (the core is asked; the test copy only says it would)', filesAsked('files.dragout').length === n0 + 1 && filesAsked('files.dragout').at(-1).items[0] === T('work', 'mountains.png') && await until(`/would carry 1 item/.test(document.querySelector('#toast')?.textContent ?? '')`, 4000))
  await mouse('mouseReleased', 1919.5, o0.y, 'left', 1); await nap(200)
  check('and the drag in the window is over', !(await st()).dragging && !(await js(`!!document.querySelector('.fw-stack')`)))
  // ---- drag to pick: a rectangle swept over the files picks what it touches, live
  await js(`window.__files.go({ path: ${JSON.stringify(T('work'))} })`); await waitPath(T('work')); await nap(300)
  const geo = () => js(`(() => { const l = document.querySelector('#fileswin .fw-list'), r = l.getBoundingClientRect(), its = [...l.querySelectorAll('.fw-it')].map(e => e.getBoundingClientRect()); return { l: r.left, t: r.top, r: r.right, b: r.bottom, first: Math.min(...its.map(x => x.top)), last: Math.max(...its.map(x => x.bottom)), rh: its[0]?.height ?? 34, n: its.length } })()`)
  if ((await st()).view !== 'list') { await click('#fileswin .fw-tools [aria-label="List"]'); await nap(400) }
  let G0 = await geo(); await click(at2(T('work', 'notes.txt'))); G0 = await geo()
  const mx = G0.l + 260, below = Math.min(G0.b - 6, G0.last + 20)
  await mouse('mouseMoved', mx, below); await mouse('mousePressed', mx, below, 'left', 1)
  for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', mx + i * 6, below - (below - (G0.first + G0.rh * 2.5)) * i / 10, 'left'); await nap(20) }
  await nap(120); const mid = await st(), box = await js(`(() => { const b = document.querySelector('#fileswin .fw-marq'); if (!b || b.hidden) return null; const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] })()`)
  check('pressed on the empty part of the files and dragged, a rectangle follows the hand and picks every file it touches, live (the one picked before is let go)', mid.marquee && box?.[0] > 20 && box[1] > 60 && mid.sel.length >= G0.n - 3 && !mid.sel.includes(T('work', 'Projects')), JSON.stringify({ marquee: mid.marquee, box, sel: mid.sel.length, n: G0.n }))
  await shot('marquee', 'Drag to pick: the rectangle of glass over the list, the rows it touches picked')
  await mouse('mouseReleased', mx + 60, G0.first + G0.rh * 2.5, 'left', 1); await nap(200)
  const after = await st(), cnt = await js(`document.querySelector('#fileswin .fw-count')?.textContent ?? ''`)
  check('let go: the rectangle goes, the files stay picked and the picked count shows', !after.marquee && !(await js(`!!document.querySelector('#fileswin .fw-marq')`)) && after.sel.length === mid.sel.length && cnt.includes(after.sel.length + ' picked'), cnt + ' ' + JSON.stringify(after.sel))
  await click(at2(T('work', 'notes.txt'))); G0 = await geo()
  await mouse('mouseMoved', mx, below); await mouse('mousePressed', mx, below, 'left', 1, CTRL)
  for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', mx + i * 4, below - (below - (G0.first + 4)) * i / 10, 'left', 0, CTRL); await nap(20) }
  await nap(120); await mouse('mouseReleased', mx + 40, G0.first + 4, 'left', 1, CTRL); await nap(200)
  const ctl = await st(); check('with Ctrl, the sweep turns the files it touches on or off, keeping what was picked (notes.txt, under it, goes off; the rest come on)', ctl.sel.includes(T('work', 'Projects')) && !ctl.sel.includes(T('work', 'notes.txt')) && ctl.sel.length >= G0.n - 2, JSON.stringify(ctl.sel))
  await click(at2(T('work', 'beach.png'))); const p0 = await at(at2(T('work', 'beach.png')))
  await mouse('mousePressed', p0.x, p0.y, 'left', 1); await mouse('mouseMoved', p0.x + 12, p0.y + 30, 'left'); await mouse('mouseMoved', p0.x + 14, p0.y + 60, 'left'); await nap(120)
  const onItem = await st(); check('pressed on a file it is a file drag as before, never a rectangle', !onItem.marquee && !(await js(`!!document.querySelector('#fileswin .fw-marq')`)) && onItem.dragging, JSON.stringify({ marquee: onItem.marquee, dragging: onItem.dragging }))
  await mouse('mouseMoved', p0.x, p0.y, 'left'); await mouse('mouseReleased', p0.x, p0.y, 'left', 1); await until(`!window.__files.state.dragging && !document.querySelector('.fw-stack')`, 4000)
  await click(at2(T('work', 'notes.txt'))); G0 = await geo(); await mouse('mouseMoved', mx, below); await mouse('mousePressed', mx, below, 'left', 1); await mouse('mouseReleased', mx, below, 'left', 1); await nap(150)
  check('a plain click on the empty part (no drag) lets go of what was picked, as before', (await st()).sel.length === 0)
  // 2,000 rows scroll smoothly with all of this on
  await js(`window.__files.go({ path: ${JSON.stringify(T('big'))} })`); await waitPath(T('big'))
  { /* drag to pick in 2,000 files: held past the list's foot, it scrolls by itself and keeps picking, smoothly */
    const B = await geo(), x = B.l + 3, y = B.t + 30 /* the strip beside the rows is the empty part of a full list */
    await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 'left', 1); await mouse('mouseMoved', x + 40, y + 60, 'left'); await mouse('mouseMoved', x + 60, B.b + 40, 'left')
    const ft = await js(`new Promise(ok => { const t = []; let last = performance.now(); const f = now => { t.push(now - last); last = now; if (t.length < 60) requestAnimationFrame(f); else { t.shift(); t.sort((a, b) => a - b); ok({ med: t[t.length >> 1], worst: t[t.length - 1], top: document.querySelector('#fileswin .fw-list').scrollTop, sel: window.__files.state.sel.length }) } }; requestAnimationFrame(f) })`)
    await mouse('mouseReleased', x + 60, B.b + 40, 'left', 1); await nap(150)
    console.log('note  drag to pick in 2,000 files, held past the foot: ' + JSON.stringify(ft))
    check('held past the foot of the list, the rectangle scrolls it by itself and keeps picking as it goes (2,000 files, smooth)', ft.top > 300 && ft.sel > Math.floor(ft.top / 36) && ft.med < 20, JSON.stringify(ft))
    await js(`document.querySelector('#fileswin .fw-list').scrollTop = 0; true`); await nap(100)
  }
  const fps = await js(`new Promise(ok => { const l = document.querySelector('#fileswin .fw-list'); let n = 0, t0 = performance.now(), worst = 0, last = t0; const f = t => { n++; worst = Math.max(worst, t - last); last = t; l.scrollTop += 60; if (t - t0 < 1500) requestAnimationFrame(f); else ok({ fps: n / ((t - t0) / 1000), worst }) }; requestAnimationFrame(f) })`)
  check('2,000 files scroll at 60 frames a second or more', fps.fps >= 55, JSON.stringify(fps)); console.log('note  scrolling 2,000 rows: ' + fps.fps.toFixed(0) + ' fps, worst frame ' + fps.worst.toFixed(1) + ' ms')
  { /* speed, before and after a redesign: opening the 2,000 (the list asked for, drawn, on screen), the frames while it slides in, and the icons view scrolling */
    const runs = []; for (let i = 0; i < 6; i++) {
      await js(`window.__files.go({ path: ${JSON.stringify(T('work'))} })`); await waitPath(T('work')); await nap(250)
      runs.push(await js(`(async () => { const f = window.__files, t0 = performance.now(); let worst = 0, last = 0, frames = 0, draw = 0; const p = f.go({ path: ${JSON.stringify(T('big'))} }); await p; const t1 = performance.now(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); draw = performance.now() - t0; await new Promise(ok => { const s = performance.now(); last = s; const tick = t => { frames++; worst = Math.max(worst, t - last); last = t; if (t - s < 700) requestAnimationFrame(tick); else ok() }; requestAnimationFrame(tick) }); return { list: t1 - t0, draw, worst, frames } })()`))
    }
    const med = k => runs.map(r => r[k]).sort((a, b) => a - b)[runs.length >> 1]
    console.log('note  opening 2,000 files (median of ' + runs.length + '): answered and drawn ' + med('list').toFixed(1) + ' ms, on screen ' + med('draw').toFixed(1) + ' ms; worst frame while it slides in ' + med('worst').toFixed(1) + ' ms')
    check('opening 2,000 files is on screen in under 250 ms', med('draw') < 250, JSON.stringify(runs))
    await click('#fileswin .fw-tools [aria-label="Icons"]'); await nap(500)
    const ifps = await js(`new Promise(ok => { const l = document.querySelector('#fileswin .fw-list'); let n = 0, t0 = performance.now(), worst = 0, last = t0; const f = t => { n++; worst = Math.max(worst, t - last); last = t; l.scrollTop += 80; if (t - t0 < 1500) requestAnimationFrame(f); else ok({ fps: n / ((t - t0) / 1000), worst }) }; requestAnimationFrame(f) })`)
    console.log('note  scrolling 2,000 as icons: ' + ifps.fps.toFixed(0) + ' fps, worst frame ' + ifps.worst.toFixed(1) + ' ms'); check('2,000 files scroll as icons at 55 frames a second or more', ifps.fps >= 55, JSON.stringify(ifps))
    await click('#fileswin .fw-tools [aria-label="List"]'); await nap(300)
  }
  await coreAsk({ do: 'files.index.stop' })

  check('the file icons in fileswin.css are the ones filesart.js draws (remake: node tests/make-files-icons.mjs)', await js(`(async () => { const { iconCss } = await import('/shared/filesart.js'); const t = await (await fetch('/shared/fileswin.css')).text(); return t.includes(iconCss()) })()`))
  check('and no style sheet is added or changed while Files is used (that would make the whole page work its styles out again)', await js(`!document.getElementById('filesart')`))
  // ---- the design, in pictures and numbers: a folder of every kind, a gallery, the three views, going deeper and back, the marble turned by the hand
  await js(`window.__files.go({ path: ${JSON.stringify(MIX)} })`); await waitPath(MIX)
  check('a folder of every kind: each file has our own drawing for its kind (no Windows icon for common kinds)', await until(`(() => { const l = [...document.querySelectorAll('#fileswin .fw-it')].filter(e => !e.it?.dir && !/\\.(exe|png)$/i.test(e.dataset.path)); return l.length >= 15 && l.every(e => /\\bk-[a-z]+/.test(e.querySelector('.fw-ic').className) && !e.querySelector('.fw-ic').classList.contains('pic')) })()`, 6000))
  check('and each kind has its colour (the kind column\'s dot)', await js(`new Set([...document.querySelectorAll('#fileswin .fw-kind')].map(k => getComputedStyle(k, '::before').backgroundColor)).size >= 10`))
  await nap(600); await shot('mixed-list', 'A folder of every kind of file, as a list: our own icons, each kind its colour')
  for (const [v, n] of [['Icons', 'mixed-icons'], ['Details', 'mixed-details']]) { await click(`#fileswin .fw-tools [aria-label="${v}"]`); await nap(900); await shot(n, 'The same folder as ' + v.toLowerCase()) }
  check('the details view: taller rows, the kind under each name', await js(`document.querySelector('#fileswin').dataset.view === 'details' && document.querySelector('#fileswin .fw-it').getBoundingClientRect().height >= 50`))
  await click(`#fileswin .fw-tools [aria-label="List"]`)
  await js(`window.__files.go({ path: ${JSON.stringify(GAL)} })`); await waitPath(GAL); await click(`#fileswin .fw-tools [aria-label="Icons"]`)
  await until(`[...document.querySelectorAll('#fileswin .fw-ic')].filter(i => i.classList.contains('pic')).length >= 10`, 8000); await nap(500); await shot('gallery', 'A folder of pictures as icons: real thumbnails')
  await click(at2(path.join(GAL, 'IMG_2042.png'))); await click(at2(path.join(GAL, 'IMG_2045.png')), 'left', 1, CTRL); await nap(700)
  check('two picked: the picked ones\' tools are there, with how many', await js(`/2/.test(document.querySelector('#fileswin .fw-selc')?.textContent ?? '') && !!document.querySelector('#fileswin .fw-tools [aria-label="Copy"]')`))
  await shot('gallery-picked', 'Two picked: their tools spring in beside "2 picked", the tiles lit with the accent')
  await key('Escape'); check('nothing picked: the picked ones\' tools go away', await until(`!document.querySelector('#fileswin .fw-selg') && !document.querySelector('#fileswin .fw-tools [aria-label="Copy"]')`, 2000))
  await click(`#fileswin .fw-tools [aria-label="List"]`)
  { /* frame strips: into a folder (it slides in from the right) and back (from the left), with the browser's clock slowed ten times */
    await js(`window.__files.go({ path: ${JSON.stringify(T('work'))} })`); await waitPath(T('work')); await nap(500)
    const v = await js(`(() => { const r = document.querySelector('#fileswin .fw-view').getBoundingClientRect(), w = document.querySelector('#fileswin').getBoundingClientRect(); return { x: Math.round(w.left), y: Math.round(w.top), width: Math.round(Math.min(1100, r.right - w.left)), height: 420, scale: 1 } })()`)
    for (const [name, act] of [['in', () => click(at2(T('work', 'Projects')), 'left', 2)], ['back', () => click('#fileswin .fw-top [aria-label="Back"]')]]) {
      await cdp('Animation.setPlaybackRate', { playbackRate: .04 }); await act()
      for (let i = 0; i < 8 && SHOTS; i++) { const r = await cdp('Page.captureScreenshot', { format: 'png', clip: v }); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `files-nav-${name}-${i}.png`), Buffer.from(r.result.data, 'base64')); await nap(260) }
      await cdp('Animation.setPlaybackRate', { playbackRate: 1 }); await nap(600)
    }
    if (SHOTS) shots.push('files-nav-in-0..7.png, files-nav-back-0..7.png  Going into Projects (slides in from the right) and back (from the left), the clock slowed 25 times')
  }
  { /* the marble, turned by the hand: what it costs while the pointer sweeps over 2,000 files, against it standing still */
    await js(`window.__files.go({ path: ${JSON.stringify(T('big'))} })`); await waitPath(T('big')); await nap(300)
    const sweep = async () => { const r = await js(`(() => { const r = document.querySelector('#fileswin').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height } })()`); await js(`(() => { const F = window.__ft = { gaps: [], t: 0, on: true }; (function f(t) { if (F.t) F.gaps.push(t - F.t); F.t = t; if (F.on) requestAnimationFrame(f) })(performance.now()) })(); 0`); for (let i = 0; i <= 60; i++) { await mouse('mouseMoved', r.l + r.w * (.15 + .7 * i / 60), r.t + r.h * (.3 + .35 * Math.sin(i / 9))); await nap(16) } await nap(300); return js(`(() => { const F = window.__ft; F.on = false; const g = F.gaps.sort((a, b) => a - b); return { n: g.length, p50: +g[g.length >> 1].toFixed(1), p95: +g[Math.floor(g.length * .95)].toFixed(1), max: +g.at(-1).toFixed(1) } })()`) }
    const off = [], on = []; for (let k = 0; k < 3; k++) { await js(`document.querySelector('#fileswin').classList.add('fw-nomarble')`); off.push(await sweep()); await js(`document.querySelector('#fileswin').classList.remove('fw-nomarble')`); on.push(await sweep()) }
    const md = (l, k) => l.map(x => x[k]).sort((a, b) => a - b)[1]
    const mms = (await st()).marbleMs; console.log(`note  the marble painted onto its canvas in ${mms?.toFixed(1)} ms (once per window size)`); check('the marble is painted in well under a frame or two (under 40 ms)', mms > 0 && mms < 40, mms)
    console.log(`note  pointer sweeping over 2,000 files: marble still p50 ${md(off, 'p50')} / p95 ${md(off, 'p95')} ms, marble turning p50 ${md(on, 'p50')} / p95 ${md(on, 'p95')} ms`)
    check('the marble turning under the hand costs at most a little (p95 within 4 ms of it standing still)', md(on, 'p95') <= md(off, 'p95') + 4, JSON.stringify({ off, on }))
    await mouse('mouseMoved', 1700, 200); await nap(120); await shot('marble-turned', 'The marble turned under the hand (pointer at the top right): its ribbons shifted and turned')
    await nap(1500); const t1 = await js(`document.querySelector('#fileswin .fw-swirl').style.transform`); await nap(400); const t2 = await js(`document.querySelector('#fileswin .fw-swirl').style.transform`)
    check('the marble comes to rest when the hand stops (nothing moves while idle)', t1 === t2, t1 + ' / ' + t2)
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }) /* Windows' own "show animations" off, the same as Less motion (body.still can be put back by the engine's settings mid-check) */
    await mouse('mouseMoved', 300, 300); await nap(100); await mouse('mouseMoved', 1600, 700); await nap(300); const t3 = await js(`document.querySelector('#fileswin .fw-swirl').style.transform`); await nap(300)
    check('with Less motion the marble stays still under the hand', t3 === t2, t2 + ' / ' + t3); await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  }

  // ---- Less motion, the home look, closing
  await js(`window.__files.go({ path: ${JSON.stringify(T('work'))} })`); await waitPath(T('work'))
  check('Less motion: the window and the menus have no slide or fade', await js(`(() => { document.body.classList.add('still'); const w = getComputedStyle(document.querySelector('#fileswin')), c = getComputedStyle(document.querySelector('.fw-scrim')); return [w, c].every(x => x.transitionDuration.split(',').every(d => parseFloat(d) === 0)) })()`))
  await js(`document.body.classList.add('still')`); await shot('less-motion', 'Less motion on (no slides or fades); same layout')
  await js(`document.body.classList.remove('still')`)
  check('page errors: none', !logs.length, logs.join('\n'))
  await key('w', CTRL); check('Ctrl+W closes Files', await until(`!window.__files.state.open`))
  await nap(500); await shot('home-look', 'Files closed: the Tiffany home look and the 3D bar, as before')
  await toPage({ t: 'shell.ev', ev: 'files.open', data: { path: T('work'), select: T('work', 'notes.txt'), kind: 'folder', from: 'select' } })
  check('"Open file location" (files.open with a file to pick) opens its folder with the file picked', await until(`window.__files.state.open && window.__files.state.cur?.path === ${JSON.stringify(T('work'))} && window.__files.state.sel[0] === ${JSON.stringify(T('work', 'notes.txt'))}`))
  await toPage({ t: 'shell.ev', ev: 'files.open', data: { path: '::{20D04FE0-3AEA-1069-A2D8-08002B30309D}', place: 'this-pc', kind: 'place', name: 'This PC' } })
  check('a named place from files.open (This PC)', await until(`window.__files.state.cur?.place === 'this-pc'`))
  fake['files.list'] = q => q.place === 'recycle-bin' ? { ok: true, data: { kind: 'place', place: 'recycle-bin', path: 'recycle-bin', name: 'Recycle Bin', items: [], total: 0, crumbs: [{ name: 'Recycle Bin', path: 'recycle-bin' }] } } : undefined /* still pretend: the real bin is not shown */
  await js(`(async () => { const { emit } = await import('/shared/link.js'); emit({ t: 'files.open', path: '::{645FF040-5081-101B-9F08-00AA002F954E}', kind: 'shell', name: 'Recycle Bin', from: 'run' }) })()`)
  check('the launcher\'s shell place (kind "shell", by its ::{CLSID} name) opens in Files: the Recycle Bin', await until(`window.__files.state.cur?.place === 'recycle-bin'`))
  await js(`(async () => { const { emit } = await import('/shared/link.js'); emit({ t: 'files.open', path: 'This PC', kind: 'shell', name: 'This PC', from: 'run' }) })()`)
  check('and one told only by its name ("This PC")', await until(`window.__files.state.cur?.place === 'this-pc'`))
  await js(`(async () => { const { emit } = await import('/shared/link.js'); emit({ t: 'files.open', path: 'shell:ControlPanelFolder', kind: 'shell', name: 'Control Panel', from: 'run' }) })()`)
  check('a place only Windows can show (Control Panel) says so plainly instead of an empty folder', await until(`window.__files.state.cur?.place === 'control-panel' && /Windows' own/.test(document.querySelector('#fileswin .fw-say p')?.textContent ?? '')`))
  delete fake['files.list']
  await toPage({ t: 'shell.ev', ev: 'keys', data: { action: 'files' } }); await nap(200); check('Win+E while it is open keeps it open', (await st()).open)
  await click('#fileswin .fw-x'); check('the close button closes it', await until(`!window.__files.state.open`))
  check('and it stops following the folder', filesAsked('files.watch').at(-1)?.path === '')
  if (SHOTS) { /* Files in a window of its own (the usual way, app.html under its title bar), drawn here in a frame of that size over the desktop */
    await js(`(async () => { window.__keepFiles = window.__files; const { filesApp } = await import('/shared/fileswin.js'); const box = document.createElement('div'); box.id = 'alonebox'; box.style.cssText = 'position:fixed;left:370px;top:130px;width:1180px;height:772px;z-index:100;border-radius:8px;overflow:hidden;box-shadow:0 0 0 1px #2a3040,0 30px 80px #000;background:#0a0e16;font:12.5px Segoe UI;color:#cfd6e4'; const bar = document.createElement('div'); bar.textContent = 'Files'; bar.style.cssText = 'height:32px;line-height:32px;padding-left:14px'; const root = document.createElement('div'); root.style.cssText = 'position:absolute;left:0;right:0;top:32px;bottom:0;transform:translateZ(0)'; box.append(bar, root); document.body.append(box); window.__alone = filesApp({ root, args: {}, S: {}, title: t => { bar.textContent = (t ? t + ' - ' : '') + 'Files' }, close: () => {} }); window.__files = window.__keepFiles; return true })()`)
    await nap(2500); await shot('alone-home', 'Files in a window of its own (as app.html shows it): Home')
    await js(`window.__alone.again({ target: { path: ${JSON.stringify(MIX)} } })`); await nap(1800); await shot('alone-folder', 'Files in a window of its own: a folder of every kind')
    await js(`document.querySelector('#alonebox').style.width = '660px'`); await nap(900); await shot('alone-narrow', 'Files in a narrow window of its own: the tools keep their icons, sorting goes to the column heads')
    await js(`document.querySelector('#alonebox').remove()`)
  }
  check('page errors at the end: none', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch { } try { core.kill() } catch { } E.stdin.end(); web.close(); await nap(900); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { } }
if (shots.length) console.log('\nshots (in shots\\):\n  ' + shots.join('\n  '))
check('the temp folder is gone at the end', !fs.existsSync(tmp))
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
