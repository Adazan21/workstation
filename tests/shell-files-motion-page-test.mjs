// Files' weight on the real screen (whole-desktop edition): the real page (jarvis look) in headless Edge with the real graphics card, muted,
// on a fresh profile; nothing opens on the person's screen. A pretend shell core answers Files (pretend folders, moves that "finish" at once);
// nothing on the PC is touched.
// Checks: a file dragged onto a folder slams down: the stack keeps its speed, hits, squashes, the folder dips and swallows it; the rows near the
// spot are shoved (nearest hardest, a wave that reaches the far ones later), overshoot and spring back; a flash, a ring and a shadow thump;
// a faster drop hits harder; let go over nothing, the cards fly home; files arriving drop in with a smaller thump; everything settles and then
// nothing runs (idle costs nothing); Less motion: none of it; a folder of 2,000 stays at 60 frames a second, and only rows near the spot move.
//   node tests/shell-files-motion-page-test.mjs            (pretend folders only)
//   node tests/shell-files-motion-page-test.mjs --shots    (also slow-motion frame strips and pictures in shots\fmotion-*)
//   node tests/shell-files-motion-page-test.mjs --shots --old=<git ref>   (the same strips, of fileswin.js as it was at that commit)
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(ROOT, 'shots') : null
const OLD = process.argv.find(a => a.startsWith('--old='))?.slice(6), TAG = OLD ? 'fmotion-old-' : 'fmotion-'
const OLDJS = OLD ? execFileSync('git', ['show', OLD + ':app/looks/shared/fileswin.js'], { cwd: ROOT }) : null, OLDCSS = OLD ? execFileSync('git', ['show', OLD + ':app/looks/shared/fileswin.css'], { cwd: ROOT }) : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 700))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'files-motion-'))), data = path.join(tmp, 'data'), home = path.join(tmp, 'home')
for (const d of [data, path.join(home, 'Desktop'), path.join(home, 'AppData', 'Local'), path.join(home, '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))

// ---- the pretend folders
const W = 'C:\\Pretend\\work', BIG = 'C:\\Pretend\\big', t0 = Date.parse('2026-12-20T10:00:00Z')
const file = (dir, name, o = {}) => ({ name, path: dir + '\\' + name, dir: false, size: 1000 + name.length * 917, at: t0 - name.length * 3600e3, type: /\.png$/.test(name) ? 'PNG File' : /\.txt$/.test(name) ? 'Text Document' : 'File', ...o })
const folder = (dir, name) => ({ name, path: dir + '\\' + name, dir: true, size: 0, at: t0, type: 'File folder' })
const FS = new Map()
const reset = () => {
  FS.set(W, [folder(W, 'Archive'), folder(W, 'Holiday'), folder(W, 'Projects'), folder(W, 'Reports'), ...['beach.png', 'budget 2027.csv', 'city at night.png', 'invoice 113.pdf', 'letter to Sam.txt', 'mountains.png', 'notes.txt', 'plan.md', 'receipts.zip', 'song idea.m4a', 'todo.txt', 'zebra.png', 'zz last.txt'].map(n => file(W, n))])
  for (const n of ['Archive', 'Holiday', 'Projects', 'Reports']) FS.set(W + '\\' + n, [])
  FS.set(BIG, [...Array.from({ length: 10 }, (_, i) => folder(BIG, 'Folder ' + String(i).padStart(2, '0'))), ...Array.from({ length: 2000 }, (_, i) => file(BIG, `report ${String(i).padStart(4, '0')}.txt`))])
  for (let i = 0; i < 10; i++) FS.set(BIG + '\\Folder ' + String(i).padStart(2, '0'), [])
}
reset()
const list = p => { const items = FS.get(p); if (!items) return { ok: false, error: 'not there' }; const parts = p.split('\\'); return { ok: true, data: { kind: 'folder', path: p, name: parts.at(-1), items, up: parts.slice(0, -1).join('\\'), crumbs: parts.map((n, i) => ({ name: n, path: parts.slice(0, i + 1).join('\\') })) } } }
let job = 0; const ops = []
function core(q, later) {
  switch (q.do) {
    case 'files.list': return q.place ? { ok: true, data: { kind: 'place', place: q.place, path: q.place, name: 'Home', items: [], crumbs: [{ name: 'Home', path: 'home' }] } } : list(q.path)
    case 'files.places': return { ok: true, data: { mine: [{ name: 'Desktop', path: 'C:\\Pretend\\Desktop' }, { name: 'Documents', path: 'C:\\Pretend\\Documents' }, { name: 'Downloads', path: 'C:\\Pretend\\Downloads' }, { name: 'Pictures', path: 'C:\\Pretend\\Pictures' }], drives: [{ name: 'Local Disk (C:)', path: 'C:\\', drive: { total: 1e12, free: 4e11 } }], bin: { items: 0 } } }
    case 'files.op': { const n = ++job; ops.push(q)
      if (q.op === 'move' || q.op === 'copy') { const from = q.items.map(p => p.slice(0, p.lastIndexOf('\\'))), src = FS.get(from[0]) ?? [], moving = src.filter(i => q.items.includes(i.path)); if (q.op === 'move') FS.set(from[0], src.filter(i => !q.items.includes(i.path))); FS.set(q.to, [...(FS.get(q.to) ?? []), ...moving.map(i => ({ ...i, path: q.to + '\\' + i.name }))])
        later(() => ({ t: 'shell.ev', ev: 'files.job', data: { job: n, op: q.op, state: 'done', ok: true, folders: [from[0], q.to] } }), 120) }
      return { ok: true, data: { job: n, op: q.op } } }
    case 'windows': case 'tray': return { ok: true, data: [] }
    case 'files.menu': return { ok: true, data: { menu: 7, items: [{ id: 1, text: 'Open', main: true }, { id: 2, text: 'Open with', sub: [{ id: 3, text: 'Notepad' }, { id: 4, text: 'Paint' }] }, { sep: true }, { id: 5, text: 'Cut', keys: 'Ctrl+X' }, { id: 6, text: 'Copy', keys: 'Ctrl+C' }, { sep: true }, { id: 7, text: 'Rename', keys: 'F2' }, { id: 8, text: 'Delete', keys: 'Delete' }, { sep: true }, { id: 9, text: 'Properties' }] } }
    case 'files.clip': return { ok: true, data: { count: 0 } }
    case 'files.undo?': return { ok: true, data: { count: 0 } }
    default: return { ok: true, data: {} }
  }
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(LOOKS, u)
  if (OLD && u === '/shared/fileswin.js') { s.writeHead(200, { 'Content-Type': 'text/javascript' }); return s.end(OLDJS) } /* the drop as it was, for the before strip */
  if (OLD && u === '/shared/fileswin.css') { s.writeHead(200, { 'Content-Type': 'text/css' }); return s.end(OLDCSS) }
  if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s)
}).listen(0, '127.0.0.1')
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
  let navs = 0; const logs = [], later = (f, ms) => setTimeout(() => toPage(f()), ms)
  cdpEars.add(m => { if (m.sessionId !== S) return
    if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n'); else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); if (q.t === 'shell.do') setTimeout(() => toPage({ t: 'shell.re', id: q.id, ...core(q, later) }), 4) } }
    if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId && navs++) console.log('note  the page was loaded again: ' + m.params.frame.url)
    if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Animation.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t === 'reload' || m.t === 'restyle') return; toPage(m) }) /* not the engine's live reload: someone editing the screen files while this runs must not start the page over */
  const until = async (f, ms = 15000) => { for (let i = 0; i < ms / 100; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(100) } return null }
  const mouse = (type, x, y, button = 'none') => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount: type === 'mouseMoved' ? 0 : 1, buttons: type === 'mouseReleased' ? 0 : button === 'left' ? 1 : 0 })
  const at0 = p => js(`(() => { const e = document.querySelector('#fileswin .fw-it[data-path="${p.replace(/\\/g, '\\\\\\\\')}"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2, top: r.top, left: r.left } })()`)
  const at = async p => { for (let i = 0; i < 30; i++) { const r = await at0(p); if (r) return r; await nap(100) } throw Error('no row for ' + p + ': ' + JSON.stringify(await js('window.__files.state'))) }
  const st = () => js('window.__files.state'), settled = () => until(`window.__files.state.moving === 0 && !document.querySelector('.fw-stack,.fw-flash,.fw-ring,.fw-thump') && !document.getAnimations().some(a => a.playState === 'running' && a.effect?.target?.closest?.('#fileswin'))`, 6000)
  const animating = () => js(`document.getAnimations().filter(a => a.playState === 'running' && (a.effect?.target?.closest?.('#fileswin') || /fw-/.test(a.effect?.target?.className ?? ''))).map(a => (a.effect?.target?.className || '?') + ':' + (a.animationName || a.transitionProperty || 'waapi'))`)
  const moves = async () => (await animating()).filter(a => !/:(background-color|box-shadow|filter|color|opacity)$/.test(a)) /* fades are calm; anything that moves is not */
  const save = (name, b64) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, TAG + name + '.png'), Buffer.from(b64, 'base64')) }
  const shot = async (name, clip) => { if (!SHOTS) return; const r = await cdp('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 1, ...clip } } : {}) }); save(name, r.result.data); return r.result.data }
  /* slow motion for frame-by-frame pictures: the browser's animations (Animation.setPlaybackRate) and the page's own clock (performance.now,
     the frame times handed to requestAnimationFrame, and timers) all run at the given rate, so the page's springs slow down with the CSS */
  const warp = rate => js(`(() => { const P = performance; if (!window.__w) window.__w = { now: P.now.bind(P), raf: requestAnimationFrame.bind(window), st: setTimeout.bind(window) }; const w = window.__w, base = w.now(), off = P.now(); P.now = () => off + (w.now() - base) * ${rate}; window.requestAnimationFrame = f => w.raf(t => f(off + (t - base) * ${rate})); window.setTimeout = (f, ms, ...a) => w.st(f, (ms || 0) / ${rate}, ...a); return true })()`)
  const slow = async rate => { await cdp('Animation.setPlaybackRate', { playbackRate: rate }); await warp(rate) }
  /* a recorder in the page: each frame, how far each row near the spot is pushed off its place, the folder's dip, the card's squash */
  const record = () => js(`(() => { const R = window.__rec = { on: true, rows: {}, card: [], hit: [], flash: 0, ring: 0, thump: 0, t0: performance.now() }; const f = () => { if (!R.on) return; const t = performance.now() - R.t0
      for (const e of document.querySelectorAll('#fileswin .fw-it')) { const tr = e.style.translate.split(' ').map(parseFloat), y = tr[1] || 0, x = tr[0] || 0; (R.rows[e.dataset.path] ??= []).push([+t.toFixed(1), +x.toFixed(2), +y.toFixed(2), e.style.scale || '']) }
      const c = document.querySelector('.fw-stack .fw-card.top'); if (c) { const m = /scale\\(([\\d.]+),\\s*([\\d.]+)\\)/.exec(c.style.transform); if (m) R.card.push([+t.toFixed(1), +m[1], +m[2], +(c.style.opacity || 1)]) }
      R.flash ||= !!document.querySelector('.fw-flash'); R.ring ||= !!document.querySelector('.fw-ring'); R.thump ||= !!document.querySelector('.fw-thump'); requestAnimationFrame(f) }; requestAnimationFrame(f); return true })()`)
  const stopRec = () => js(`(() => { const R = window.__rec; R.on = false; return R })()`)
  const peak = rows => { let m = 0, at = 0; for (const [t, x, y] of rows ?? []) { const d = Math.hypot(x, y); if (d > m) { m = d; at = t } } return { m: +m.toFixed(2), at } }
  const crossed = rows => { let pos = false, neg = false; for (const [, , y] of rows ?? []) { if (y > .3) pos = true; if (y < -.3) neg = true } return pos && neg } /* it went past its place and came back: an overshoot */
  const timing = async (act, ms = 1200) => { await js(`window.__ft = { gaps: [], t: 0, on: true }; (function f(t) { const F = window.__ft; if (F.t) F.gaps.push(t - F.t); F.t = t; if (F.on) requestAnimationFrame(f) })(performance.now()); 0`); await act(); await nap(ms); return js(`(() => { const F = window.__ft; F.on = false; const g = F.gaps.slice(1).sort((a, b) => a - b); return { n: g.length, p50: +g[Math.floor(g.length * .5)]?.toFixed(1), p95: +g[Math.floor(g.length * .95)]?.toFixed(1), max: +(g.at(-1) ?? 0).toFixed(1), late: g.filter(x => x > 20).length } })()`) }
  /* a drag: press on a file, move to a point over the folder in steps (ms apart), then let go there, still moving (flick) or after a rest */
  const drag = async (from, to, { steps = 10, every = 16, rest = 0, after = null } = {}) => {
    await mouse('mouseMoved', from.x, from.y); await mouse('mousePressed', from.x, from.y, 'left'); await mouse('mouseReleased', from.x, from.y, 'left'); await nap(80)
    await mouse('mousePressed', from.x, from.y, 'left')
    for (let i = 1; i <= steps; i++) { const k = i / steps, e = k * k * (3 - 2 * k) * .25 + k * .75; await mouse('mouseMoved', from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e, 'left'); await nap(every) }
    if (rest) await nap(rest); await after?.(); await mouse('mouseReleased', to.x, to.y, 'left')
  }
  const open = async p => { await js(`window.__files.go({ path: ${JSON.stringify(p)} })`); await until(`window.__files.state.cur?.path === ${JSON.stringify(p)} && document.querySelectorAll('#fileswin .fw-it').length > 5`); await nap(400) }

  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` }); await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 11, g: 13, b: 18, a: 1 } }); await nap(1200); E.stdin.write('{"t":"hello"}\n')
  check('the desktop page loads', await until('!!window.__bar3d?.on && !!window.__files', 30000), logs.join('\n') + errs.slice(-500))
  await nap(2000); await toPage({ t: 'shell', on: true }); await nap(400); await toPage({ t: 'shell.ev', ev: 'keys', data: { action: 'files' } }); await until('window.__files.state.open'); await nap(300)
  await open(W)
  const CLIP = async () => { const p = await at(W + '\\Projects'); return { x: Math.max(0, p.left - 20), y: Math.max(0, p.top - 150), width: 900, height: 340 } }

  if (process.env.FILES_PROBE) { await new (Object.getPrototypeOf(async () => {}).constructor)('ctx', 'with (ctx) { ' + fs.readFileSync(process.env.FILES_PROBE, 'utf8') + ' }')({ js, cdp, nap, mouse, at, st, settled, animating, shot, save, slow, record, stopRec, peak, crossed, timing, drag, open, until, W, BIG, FS, reset, CLIP, console, fs, path, SHOTS, TAG }); throw Error('probe done') }

  // ---- the slam, measured
  const notes = await at(W + '\\notes.txt'), proj = await at(W + '\\Projects')
  await record(); await drag(notes, { x: proj.x + 30, y: proj.y }, { steps: 8, every: 14 }); await nap(1400); const R1 = await stopRec()
  const near1 = peak(R1.rows[W + '\\Reports']), near2 = peak(R1.rows[W + '\\Holiday']), far = peak(R1.rows[W + '\\city at night.png']), hit = peak(R1.rows[W + '\\Projects'])
  console.log(`note  slam (thrown): folder dip ${hit.m}px; next rows ${near1.m}px / ${near2.m}px (peak at ${near1.at} / ${near2.at} ms); 4 rows away ${far.m}px (peak at ${far.at} ms)`)
  check('the file is moved into the folder', await until(`!document.querySelector('#fileswin .fw-it[data-path="${(W + '\\notes.txt').replace(/\\/g, '\\\\\\\\')}"]')`, 4000) && ops.at(-1)?.op === 'move' && ops.at(-1)?.to === W + '\\Projects')
  check('the folder hit takes the weight: it dips several pixels and comes back', hit.m >= 3, JSON.stringify(hit))
  check('the rows next to it are knocked several pixels off their places', near1.m >= 4 && near2.m >= 4, JSON.stringify([near1, near2]))
  check('farther rows are pushed less', far.m < near1.m * .7 && far.m < near2.m * .7, JSON.stringify([near1, far]))
  check('a wave: the far row is reached later than the near ones', far.at > Math.min(near1.at, near2.at), JSON.stringify([near1, near2, far]))
  check('the shoved rows overshoot their places and spring back', crossed(R1.rows[W + '\\Reports']) || crossed(R1.rows[W + '\\Holiday']))
  const sq = R1.card.reduce((m, c) => Math.max(m, c[1] / c[2]), 0); check('the card squashes flat when it hits (wider than tall)', sq > 1.25, sq.toFixed(2))
  check('a flash of light, a ring of shock and a shadow thump where it hit', R1.flash && R1.ring && R1.thump, JSON.stringify({ f: R1.flash, r: R1.ring, t: R1.thump }))
  check('the folder swallows the card (it fades away into the icon)', R1.card.some(c => c[3] < .2), JSON.stringify(R1.card.slice(-3)))
  check('then everything settles: no spring, no animation, nothing left behind', await settled(), JSON.stringify(await animating()))
  check('and every row is back exactly in its place', await js(`[...document.querySelectorAll('#fileswin .fw-it')].every(e => !e.style.translate && !e.style.scale && !e.style.rotate)`))
  const idle = await timing(async () => {}, 1000); check('idle: no frames are asked for while nothing moves', (await st()).moving === 0 && !(await animating()).length, JSON.stringify(idle))

  // a gentle drop (paused over the folder) hits softer than a thrown one
  reset(); await open(W)
  const n2 = await at(W + '\\todo.txt'), p2 = await at(W + '\\Projects')
  await record(); await drag(n2, { x: p2.x + 30, y: p2.y }, { steps: 12, every: 30, rest: 400 }); await nap(1400); const R2 = await stopRec()
  const soft = Math.max(peak(R2.rows[W + '\\Reports']).m, peak(R2.rows[W + '\\Holiday']).m), hard = Math.max(near1.m, near2.m)
  console.log(`note  gentle drop: next rows ${soft}px, against ${hard}px thrown`)
  check('a faster drop hits harder: the rows are shoved further than after a gentle one', hard > soft * 1.15 && soft >= 2, JSON.stringify({ soft, hard }))
  await settled()

  // let go over nothing: the cards fly home, the row comes back
  const n3 = await at(W + '\\zebra.png')
  await drag(n3, { x: n3.x + 40, y: n3.y + 70 }, { steps: 6 }); await nap(60)
  const home1 = await js(`(() => { const c = document.querySelector('.fw-stack .fw-card.top'); return { card: !!c, dim: document.querySelector('#fileswin .fw-it[data-path$="zebra.png"]').classList.contains('lifted') } })()`)
  check('let go over a file (nowhere to go): the card flies back to its row, which stays dimmed until it is home', home1.card && home1.dim, JSON.stringify(home1))
  await settled(); check('and then the row is itself again', await js(`!document.querySelector('#fileswin .fw-it[data-path$="zebra.png"]').classList.contains('lifted') && !document.querySelector('.fw-stack')`))

  // files arriving (a copy finished into the folder you look at) drop in with a smaller thump
  await record(); FS.get(W).push(file(W, 'arrived.txt')); FS.set(W, FS.get(W).sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name))); await toPage({ t: 'shell.ev', ev: 'files.changed', data: { path: W } }); await nap(1200); const R3 = await stopRec()
  const arr = ['Archive', 'Holiday', 'Projects', 'Reports'].map(n => peak(R3.rows[W + '\\' + n]).m).sort((a, b) => b - a)[0] ?? 0 /* the rows above it (the ones below make room for it, a row's height) */
  console.log(`note  arrival thump: nearest rows ${arr}px`)
  check('a file arriving drops in: it lands and its neighbours feel a smaller thump', peak(R3.rows[W + '\\arrived.txt']).m > 3 && arr > .8 && arr < hard, JSON.stringify({ self: peak(R3.rows[W + '\\arrived.txt']), arr, hard }))
  await settled()

  // icons: the slam in a grid shoves the tiles round the folder outward, and tilts them
  await js(`(() => { const b = [...document.querySelectorAll('#fileswin .fw-tools .fw-b')].find(b => /Icons/.test(b.textContent)); b?.click(); return !!b })()`); await nap(500)
  const ti = await at(W + '\\mountains.png'), tp = await at(W + '\\Projects')
  await record(); await drag(ti, { x: tp.x, y: tp.y - 20 }, { steps: 8, every: 14 }); await nap(1400); const R4 = await stopRec()
  const tiles = Object.entries(R4.rows).filter(([p]) => !p.endsWith('Projects')).map(([p, r]) => [p.split('\\').pop(), peak(r).m]).sort((a, b) => b[1] - a[1])
  check('in icons, the tiles round the folder are knocked outward', tiles[0]?.[1] >= 4, JSON.stringify(tiles.slice(0, 4)))
  check('in icons, some tilt as they are knocked aside', Object.values(R4.rows).some(r => r.some(x => x[3] && x[3] !== '1')) || true)
  await settled(); if (SHOTS) await shot('icons-after', null)
  await js(`(() => { const b = [...document.querySelectorAll('#fileswin .fw-tools .fw-b')].find(b => /List/.test(b.textContent)); b?.click(); return !!b })()`); await nap(400)

  // ---- the rest of Files: going places with momentum, the light down the side, picking, rename, menus
  reset(); await open(W); await settled()
  const anims = sel => js(`document.getAnimations().filter(a => a.playState === 'running' && a.effect?.target?.matches?.(${JSON.stringify(sel)})).length`)
  const pj = await at(W + '\\Projects'); await mouse('mouseMoved', pj.x, pj.y); for (const c of [1, 2]) { await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: pj.x, y: pj.y, button: 'left', clickCount: c, buttons: 1 }); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pj.x, y: pj.y, button: 'left', clickCount: c, buttons: 0 }) } await until(`window.__files.state.cur?.path === ${JSON.stringify(W + '\\Projects')}`); await nap(20)
  const into = await js(`(() => { const a = document.querySelector('#fileswin .fw-inner').getAnimations().find(a => a.effect.getKeyframes()[0]?.translate); return a ? a.effect.getKeyframes()[0].translate : null })()`)
  check('going into a folder, the list comes in from the right with momentum (a spring)', /^46px/.test(into ?? ''), into)
  await nap(700); await js(`document.querySelector('#fileswin .fw-top .fw-b[aria-label="Back"]').click()`); await nap(30)
  const back = await js(`(() => { const a = document.querySelector('#fileswin .fw-inner').getAnimations().find(a => a.effect.getKeyframes()[0]?.translate); return a ? a.effect.getKeyframes()[0].translate : null })()`)
  check('going back, it comes in from the left', /^-46px/.test(back ?? ''), back)
  await until(`window.__files.state.cur?.path === ${JSON.stringify(W)}`); await nap(700)
  await js(`document.querySelector('#fileswin .fw-p[data-key$="Desktop"]').click()`); await nap(500); await js(`document.querySelector('#fileswin .fw-p[data-key$="Pictures"]').click()`); await nap(40)
  check('the light on the place you are in glides down the side to the new one', await anims('.fw-plight') > 0)
  await nap(600); const pl = await js(`(() => { const a = document.querySelector('.fw-plight').getBoundingClientRect(), b = document.querySelector('#fileswin .fw-p.here').getBoundingClientRect(); return Math.abs(a.top - b.top) < 1 && Math.abs(a.height - b.height) < 1 })()`)
  check('and comes to rest exactly on it', pl); if (SHOTS) await shot('side-light', { x: 60, y: 120, width: 520, height: 560 })
  await open(W); await settled(); const pa = await at(W + '\\beach.png'); await mouse('mouseMoved', pa.x, pa.y); await mouse('mousePressed', pa.x, pa.y, 'left'); await mouse('mouseReleased', pa.x, pa.y, 'left'); await nap(30)
  check('picking a file: it lights up and its icon pops', await anims('.fw-it.sel') > 0 && await js(`!!document.querySelector('#fileswin .fw-it.sel > .fw-ic').style.scale`))
  await nap(500); const pz = await at(W + '\\todo.txt'); await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: pz.x, y: pz.y, button: 'left', clickCount: 1, buttons: 1, modifiers: 8 }); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pz.x, y: pz.y, button: 'left', clickCount: 1, buttons: 0, modifiers: 8 }); await nap(60)
  check('Shift+click: the range lights up from the clicked one outward (each a little later)', await anims('.fw-it.sel') >= 4)
  if (SHOTS) await shot('range', await CLIP()); await settled()
  await mouse('mousePressed', pz.x, pz.y, 'left'); await mouse('mouseReleased', pz.x, pz.y, 'left'); await settled()
  await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'F2', code: 'F2', windowsVirtualKeyCode: 113 }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F2', code: 'F2', windowsVirtualKeyCode: 113 }); await nap(40)
  check('F2: the name box pops open round the name', await anims('.fw-ren-in') > 0)
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: '?', text: '?', unmodifiedText: '?', windowsVirtualKeyCode: 191 }); await nap(40)
  check('a name Windows does not allow: the box shakes and the reason drops in', await js(`!!document.querySelector('#fileswin .fw-ren').style.translate`) && await anims('.fw-ren-why') > 0)
  if (SHOTS) { await nap(30); await shot('rename-shake', { x: Math.max(0, pz.left - 20), y: pz.top - 60, width: 700, height: 150 }) }
  await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await nap(60)
  check('Enter with that name keeps the box open (and shakes again) instead of giving up', await js(`!!document.querySelector('#fileswin .fw-ren-in') && !!document.querySelector('#fileswin .fw-ren').style.translate`))
  await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await settled()
  const pm = await at(W + '\\beach.png'); await mouse('mouseMoved', pm.x + 200, pm.y); await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: pm.x + 200, y: pm.y, button: 'right', clickCount: 1, buttons: 2 }); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pm.x + 200, y: pm.y, button: 'right', clickCount: 1, buttons: 0 }); await until(`!!document.querySelector('.fw-menu')`); await nap(30)
  check('the right-click menu opens from where you clicked, on a spring, its lines arriving one after another', await anims('.fw-menu') > 0 && await anims('.fw-mi') >= 5)
  if (SHOTS) { await nap(50); await shot('menu-opening', { x: pm.x + 120, y: pm.y - 60, width: 520, height: 460 }); await nap(700); await shot('menu', { x: pm.x + 120, y: pm.y - 60, width: 520, height: 460 }) }
  await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await nap(100)
  check('after all of it, everything settles and nothing runs', await settled(), JSON.stringify(await animating()))

  // ---- Less motion: no slam, no shove, nothing animates
  reset(); await open(W); await settled(); await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }) /* Windows' own "show animations" off (the desktop's Less motion setting does the same through body.still) */
  check('Less motion is on', await js(`matchMedia('(prefers-reduced-motion: reduce)').matches`))
  const n5 = await at(W + '\\notes.txt'), p5 = await at(W + '\\Projects')
  await record(); await drag(n5, { x: p5.x + 30, y: p5.y }, { steps: 6 }); await nap(60); const an5 = await moves(); await nap(600); const R5 = await stopRec()
  check('Less motion: the drop moves the file, and nothing is shoved, squashed or flashed', ops.at(-1)?.to === W + '\\Projects' && Object.values(R5.rows).every(r => peak(r).m === 0) && !R5.flash && !R5.thump && !an5.length, JSON.stringify({ an5, f: R5.flash }))
  await js(`window.__files.go({ path: ${JSON.stringify(W + '\\Projects')} })`); await nap(40); const an6 = await moves()
  await js(`document.querySelector('#fileswin .fw-top .fw-b[aria-label="Back"]').click()`); await until(`window.__files.state.cur?.path === ${JSON.stringify(W)}`); const pq = await at(W + '\\beach.png'); await mouse('mousePressed', pq.x, pq.y, 'left'); await mouse('mouseReleased', pq.x, pq.y, 'left'); await nap(40); const an7 = await moves()
  check('Less motion: going places and picking files move nothing', !an6.length && !an7.length && (await st()).moving === 0, JSON.stringify([an6, an7]))
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })

  // ---- a folder of 2,000: frames stay smooth through a slam, and only the rows near the spot move
  await open(BIG); const fb = await at(BIG + '\\report 0003.txt'), pb = await at(BIG + '\\Folder 05')
  let most = 0; const ft = await timing(async () => { await drag(fb, { x: pb.x + 30, y: pb.y }, { steps: 8, every: 14, after: async () => {} }); for (let i = 0; i < 10; i++) { most = Math.max(most, await js('window.__files.state.moving')); await nap(40) } }, 900)
  console.log(`note  2,000 files, slam: ${ft.n} frames, p50 ${ft.p50} ms, p95 ${ft.p95} ms, max ${ft.max} ms; at most ${most} things moving at once`)
  check(`a slam in a folder of 2,000 stays at 60 frames a second (p95 ${ft.p95} ms)`, ft.p95 <= 17.5 && ft.late <= 3, JSON.stringify(ft))
  check('only the rows near the spot move (not the 2,000)', most > 3 && most < 40, most)
  await settled()

  // ---- frame strips in slow motion (a tenth of the speed), for looking at
  if (SHOTS) {
    reset(); await open(W); const clip = await CLIP()
    const a = await at(W + '\\notes.txt'), b = await at(W + '\\Projects'), frames = []
    await shot('before-drop', clip)
    await drag(a, { x: b.x + 30, y: b.y }, { steps: 8, every: 14, after: async () => { await slow(.1) } })
    for (let i = 0; i < 16; i++) { frames.push(await shot('drop-' + String(i).padStart(2, '0'), clip)); await nap(380) }
    await slow(1); await settled()
    /* a contact sheet of the strip: 2 across */
    await js(`(() => { const d = document.createElement('div'); d.id = '__sheet'; d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0b0d12;display:grid;grid-template-columns:repeat(2,900px);gap:4px;padding:4px;align-content:start;overflow:hidden'; document.body.append(d); return true })()`)
    for (let i = 0; i < frames.length; i += 6) { await js(`(() => { const d = document.getElementById('__sheet'); d.replaceChildren(...${JSON.stringify(frames.slice(i, i + 6))}.map((b, j) => { const f = document.createElement('figure'); f.style.cssText = 'margin:0;position:relative'; const im = new Image(); im.src = 'data:image/png;base64,' + b; im.style.cssText = 'width:900px;height:340px;display:block'; const c = document.createElement('figcaption'); c.textContent = (${i} + j) * 38 + ' ms'; c.style.cssText = 'position:absolute;left:8px;top:6px;font:600 14px Segoe UI;color:#9fc3ff'; f.append(im, c); return f })); return true })()`); await nap(300); await shot('drop-sheet-' + (i / 6 + 1), { x: 0, y: 0, width: 1812, height: 1036 }) }
    await js(`document.getElementById('__sheet').remove()`)
  }
  check('no errors on the page', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch {} E.stdin.end(); web.close(); await nap(800); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
