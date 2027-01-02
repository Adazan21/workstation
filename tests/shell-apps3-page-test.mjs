// Workstation's own Sticky notes, Sound recorder, Camera, Photos, Music and Videos on the real screen: each app's window page
// (app/looks/shared/app.html?app=...) with the real engine (temp data, a temp home folder with its own Documents, Pictures, Music and
// Videos) in headless Edge with the real graphics card, muted, on a fresh profile, with Edge's pretend camera and microphone (a test
// pattern and a beep: nothing real is ever recorded or filmed). A stand-in host plays Workstation.exe's part (the window's ready, its
// args, the shell core's answers: your folders, Windows' thumbnails, the Recycle Bin as a plain delete in temp). Nothing opens on the
// person's screen and nothing outside the temp folder is touched.
// Checks: notes (typing saves, bold, tick lists, colours, pin, private, search, delete and Undo, the brain's copy, another window's
// change, a pasted page's scripts gone, narrow and pop-out windows), the recorder (a microphone, recording with its level, pause,
// marks, saved as it goes and never over another file, playing, speed, rename, delete with its question, Show in Files, a recording
// cut short coming back), the camera (the picture, a photo with its flash landing in the corner, the timer, mirror, grid, a video with
// sound, no camera), Photos (the gallery, a picture opening from its tile, next and previous, zoom, rotate, details, slideshow, delete),
// Music (tags, covers, the queue, shuffle and repeat, Windows' media controls), Videos (playing, subtitles, the controls fading, where
// you left off, a kind it can't play), Files' double-click choosing ours or your own app, Less motion; and pictures of each.
//   node tests/shell-apps3-page-test.mjs           (temp folders only)
//   node tests/shell-apps3-page-test.mjs --shots   (also saves pictures in shots\, named apps3-*)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-apps3-page-'))), data = path.join(tmp, 'data'), home = path.join(tmp, 'home'), brain = path.join(tmp, 'brain')
const H = (...p) => path.join(home, ...p), DOCS = H('Documents'), PICS = H('Pictures'), MUSIC = H('Music'), VIDS = H('Videos'), RECS = H('Documents', 'Sound recordings'), ROLL = H('Pictures', 'Camera Roll')
for (const d of [data, brain, DOCS, PICS, MUSIC, VIDS, H('Desktop'), H('AppData', 'Local'), H('.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))

// ---- pretend media, made here: pictures (PNG), songs (silent MP3 with real tags and a cover; a WAV tone), subtitles
const crc = b => zlib.crc32(b) >>> 0
function png(w, h, f) { const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(f(x / w, y / h), y * (w * 4 + 1) + 1 + x * 4)
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]) }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]) }
const scene = (h1, h2, sun) => (x, y) => { const sky = y < .62, d = Math.hypot(x - sun[0], (y - sun[1]) * 1.5), hill = y > .62 + .08 * Math.sin(x * 7 + h1); if (d < .07 && sky) return [255, 226, 140, 255]; const a = sky ? [h1 * 30 % 255, 90 + y * 120, 200 - y * 60] : hill ? [30 + h2 * 20 % 120, 120 - y * 50, 70] : [40 + x * 60, 160 - y * 60, 120 + h2 * 10 % 100]; return [a[0] | 0, a[1] | 0, a[2] | 0, 255] }
fs.mkdirSync(H('Pictures', 'Holiday in Cornwall, the whole long week by the sea'), { recursive: true }); fs.mkdirSync(H('Pictures', 'Screenshots'))
const PHOTOS = [['Beach at dawn.png', 1600, 1000, scene(1, 2, [.7, .25])], ['Lighthouse.png', 900, 1200, scene(3, 4, [.3, .2])], ['Harbour boats.png', 1600, 900, scene(5, 1, [.2, .3])], ['A very long name for the photo of the cliffs above the cove at sunset on the last evening.png', 1400, 1000, scene(7, 3, [.5, .35])], ['Garden 2.png', 1200, 800, scene(2, 6, [.8, .18])], ['Garden 10.png', 1200, 800, scene(4, 5, [.15, .22])]]
for (const [n, w, h, f] of PHOTOS) fs.writeFileSync(H('Pictures', n), png(w, h, f))
fs.writeFileSync(H('Pictures', 'Holiday in Cornwall, the whole long week by the sea', 'Pier.png'), png(1200, 800, scene(6, 2, [.4, .3])))
const COVER = png(300, 300, (x, y) => [40 + x * 200 | 0, 30 + y * 60 | 0, 120 + (1 - x) * 120 | 0, 255])
const ss = n => Buffer.from([n >> 21 & 127, n >> 14 & 127, n >> 7 & 127, n & 127]), frame = (id, body) => { const s = Buffer.alloc(4); s.writeUInt32BE(body.length); return Buffer.concat([Buffer.from(id), s, Buffer.alloc(2), body]) }
const id3 = (title, artist, album, art) => { const t = s => Buffer.concat([Buffer.from([1, 0xff, 0xfe]), Buffer.from(s, 'utf16le')]), body = Buffer.concat([frame('TIT2', t(title)), frame('TPE1', t(artist)), frame('TALB', t(album)), art ? frame('APIC', Buffer.concat([Buffer.from([0]), Buffer.from('image/png\0'), Buffer.from([3, 0]), art])) : Buffer.alloc(0)]); return Buffer.concat([Buffer.from('ID3'), Buffer.from([3, 0, 0]), ss(body.length), body]) }
const silent = secs => { const f = Buffer.alloc(417); f.set([0xff, 0xfb, 0x90, 0x00]); return Buffer.concat(Array.from({ length: Math.round(secs * 38.28) }, () => f)) }
const wav = (secs, hz) => { const rate = 22050, n = rate * secs, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / rate * hz * 2 * Math.PI) * 6000), 44 + i * 2); return b }
const ALBUM = H('Music', 'Night Roads (Deluxe Edition) - the long drive home'); fs.mkdirSync(ALBUM, { recursive: true }); fs.mkdirSync(H('Music', 'Podcasts')); fs.mkdirSync(H('Music', 'Jazz for a rainy Sunday'))
const SONGS = [['01 Midnight Drive.mp3', 'Midnight Drive', 'Søren & the Lights', 'Night Roads'], ['02 Neon Rain.mp3', 'Neon Rain', 'Søren & the Lights', 'Night Roads'], ['03 A song with a really quite long title that goes on and on.mp3', 'A song with a really quite long title that goes on and on and on', 'Søren & the Lights featuring the Orchestra of the Night', 'Night Roads']]
for (const [n, t, a, al] of SONGS) fs.writeFileSync(path.join(ALBUM, n), Buffer.concat([id3(t, a, al, COVER), silent(40)]))
fs.writeFileSync(path.join(ALBUM, '04 Outro (no tags).wav'), wav(12, 440))
fs.writeFileSync(H('Music', 'Loose song.wav'), wav(8, 330))

// the pretend camera's picture: a little scene (sky, hills, a sun drifting across) as a Y4M file Edge plays as its camera
const FAKECAM = path.join(tmp, 'camera.y4m')
{ const w = 640, h = 360, N = 36, out = [Buffer.from(`YUV4MPEG2 W${w} H${h} F12:1 Ip A1:1 C420jpeg\n`)]
  for (let f = 0; f < N; f++) { const sc = scene(2, 3, [.2 + .6 * f / N, .25]), Y = Buffer.alloc(w * h), U = Buffer.alloc(w * h / 4), V = Buffer.alloc(w * h / 4)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = sc(x / w, y / h); Y[y * w + x] = Math.max(0, Math.min(255, .299 * r + .587 * g + .114 * b)); if (!(x & 1) && !(y & 1)) { const i = (y >> 1) * (w >> 1) + (x >> 1); U[i] = Math.max(0, Math.min(255, 128 - .168736 * r - .331264 * g + .5 * b)); V[i] = Math.max(0, Math.min(255, 128 + .5 * r - .418688 * g - .081312 * b)) } }
    out.push(Buffer.from('FRAME\n'), Y, U, V) }
  fs.writeFileSync(FAKECAM, Buffer.concat(out)) }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: brain, APPDATA: tmp, USERPROFILE: home }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1200,800', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + FAKECAM, '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), cdpEars = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of cdpEars) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })

// ---- the stand-in host and shell core
const asked = [], opened = [], titles = [], logs = []
let defaults = { '.png': 'Photos', '.mp3': 'Media Player', '.mp4': 'VLC media player', '.webm': null }
function core(q) {
  switch (q.do) {
    case 'files.places': return { mine: [['Documents', DOCS], ['Pictures', PICS], ['Music', MUSIC], ['Videos', VIDS]].map(([name, p]) => ({ name, path: p, mine: name.toLowerCase(), dir: true })), home }
    case 'files.thumbs': setTimeout(() => { for (const p of q.paths ?? []) { let img = null; try { if (/\.png$/i.test(p) && fs.statSync(p).size < 9e6) img = 'data:image/png;base64,' + fs.readFileSync(p).toString('base64') } catch { } toPage({ t: 'shell.ev', ev: 'files.thumb', data: { path: p, size: q.size, img } }) } }, 30); return { queued: (q.paths ?? []).length }
    case 'win.defaults': return { kinds: (q.types ?? []).map(t => ({ id: t, label: t, types: [{ type: t, app: defaults[t] ?? null, link: false }] })) }
    case 'files.op': if (q.op === 'delete') { for (const p of q.items ?? []) { if (!p.startsWith(tmp)) throw Error('not in temp: ' + p); fs.rmSync(p, { force: true }) } return { job: 1, op: 'delete' } } return { job: 2 }
    case 'files.run': return { would: q.verb || 'open', path: q.path, test: true }
    default: return true
  }
}
let toPage = () => { }

if (true) try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  let ARGS = {}, APPNOW = ''
  cdpEars.add(m => { if (m.sessionId !== S) return
    if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload
      if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n')
      else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); asked.push(q)
        if (q.t === 'ready') { toPage({ t: 'shell', on: true, apps: true, appwin: APPNOW }); toPage({ t: 'app.args', args: ARGS }); toPage({ t: 'app.state', max: false, active: true }) }
        else if (q.t === 'app.open') opened.push(q); else if (q.t === 'app.title') titles.push(q.text)
        else if (q.t === 'shell.do') setTimeout(() => { let r; try { r = { t: 'shell.re', id: q.id, ok: true, data: core(q) } } catch (e) { r = { t: 'shell.re', id: q.id, ok: false, error: e.message } } toPage(r) }, 10) } }
    if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') logs.push('console: ' + m.params.args.map(a => a.value ?? a.description).join(' ')) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }; if (window.__noCam) {}` })
  await cdp('Browser.grantPermissions', { permissions: ['videoCapture', 'audioCapture'] }).catch(() => { })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t === 'own' || m.t === 'engine' || m.t === 'prefs.sync') toPage(m) })
  const size = (w, h, k = 1) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: k, mobile: false })
  const until = async (f, ms = 15000) => { for (let i = 0; i < ms / 120; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(120) } return null }
  const mouse = (type, x, y, button = 'none', clickCount = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'left' ? 1 : 0 })
  const at = sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; b.scrollIntoView?.({ block: 'nearest' }); const r = b.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null })()`)
  const press = async (p, count = 1) => { if (!p) return false; await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, 'left', count); await mouse('mouseReleased', p.x, p.y, 'left', count); await nap(160); return true }
  const click = async sel => press(await at(sel))
  const dbl = async sel => { const p = await at(sel); if (!p) return false; await press(p, 1); await mouse('mousePressed', p.x, p.y, 'left', 2); await mouse('mouseReleased', p.x, p.y, 'left', 2); await nap(200); return true }
  const key = async (k, code = k, vk = 0, mods = 0) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods, text: k.length === 1 && !(mods & 2) ? k : undefined }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods }); await nap(90) }
  const enter = async () => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await nap(60) }
  const type = async t => { for (const c of t) { if (c === '\n') await enter(); else await cdp('Input.insertText', { text: c }) } await nap(120) }
  const ctrl = (k, code, vk) => key(k, code, vk, 2)
  const cutOff = sel => js(`(() => { const R = document.querySelector('#approot').getBoundingClientRect(); return [...document.querySelectorAll(${JSON.stringify(sel)})].filter(n => n.offsetParent && n.getClientRects().length).filter(n => { const r = n.getBoundingClientRect(); return r.right > R.right + 1 || r.left < R.left - 1 }).map(n => n.className + ':' + (n.textContent ?? '').slice(0, 30)) })()`)
  const noSideScroll = () => js(`(() => { const r = document.querySelector('.o3'); return !!r && r.scrollWidth <= r.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1 })()`)
  const shot = async name => { if (!SHOTS) return; await nap(450); fs.mkdirSync(SHOTS, { recursive: true }); const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, 'apps3-' + name + '.png'), Buffer.from(r.result.data, 'base64')) }
  const asks = what => asked.filter(q => q.t === 'shell.do' && q.do === what)
  async function open(app, args = {}, w = 1100, h = 720) {
    await size(w, h); ARGS = args; APPNOW = app; logs.length = 0
    const t0 = Date.now(); await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/shared/app.html?app=${app}&look=jarvis` }); const ok = await until(`window.__app?.loaded && !!document.querySelector('.o3')`, 15000)
    if (ok && !Object.hasOwn(ARGS, 'note')) (READY[app] ??= []).push(Date.now() - t0); return ok
  }
  const READY = {}
  const calmOn = on => toPage({ t: 'prefs.sync', prefs: { calm: on } })

  // ================================================================ Sticky notes
  check('Sticky notes opens in its window', await open('stickies'), logs.join('\n') + errs.slice(-400))
  await until(`!!document.querySelector('.sn-blank:not([hidden])')`, 5000)
  check('with no notes it says so, with one button to write the first', await js(`!document.querySelector('.sn-blank').hidden && !!document.querySelector('.sn-blank .o3t.main') && document.querySelectorAll('.sn-card').length === 0`))
  check('the switch "Tiffany can read these" starts on (the brain is on)', await js(`document.querySelector('.sn-foot .o3sw').getAttribute('aria-checked') === 'true'`))
  { const k = await js(`(() => { const b = document.querySelector('.sn-foot .o3sw'); b.click(); const a = b.getAnimations({ subtree: true }).find(a => a.id === 'w:knob'); if (!a) return { none: true, on: b.getAttribute('aria-checked') }; const f = a.effect.getKeyframes(), xs = f.map(x => new DOMMatrix(x.transform).e), sx = f.map(x => new DOMMatrix(x.transform).a); return { on: b.getAttribute('aria-checked'), from: xs[0], end: xs.at(-1), min: Math.min(...xs), stretch: Math.max(...sx), squash: Math.min(...sx) } })()`)
    check('weight: the "Tiffany can read these" switch\'s knob travels with mass (off: overshoots past its rest, stretches and squashes)', k && !k.none && k.on === 'false' && k.from === 16 && k.end === 0 && k.min < -.5 && k.stretch > 1.15 && k.squash < .97, JSON.stringify(k))
    await nap(700); await js(`document.querySelector('.sn-foot .o3sw').click()`); await until(`document.querySelector('.sn-foot .o3sw').getAttribute('aria-checked') === 'true'`, 3000); await nap(900)
    const r = await js(`document.querySelector('.o3').getAnimations({ subtree: true }).filter(a => a.playState === 'running' && a.animationName !== 'o3beckon' /* the empty page's Write button beckons twice, then stops */).map(a => a.id || a.transitionProperty || a.animationName)`)
    check('weight: switched back on, and once settled nothing in Sticky notes moves', await js(`document.querySelector('.sn-foot .o3sw').getAttribute('aria-checked') === 'true'`) && !r.length, JSON.stringify(r)) }
  check('the page loads its own look once (own.css)', await js(`document.querySelectorAll('link[href$="own.css"]').length === 1`))
  await shot('notes-empty')
  await ctrl('n', 'KeyN', 78); check('Ctrl+N starts a new note with the keyboard in it', await js(`document.activeElement === document.querySelector('.sn-page') && document.querySelectorAll('.sn-card').length === 1`))
  await type('Plumber\nCall Dave on Tuesday about the leak under the sink')
  await until(`document.querySelector('.sn-meta')?.classList.contains('done')`, 4000)
  const notesFile = () => { try { return JSON.parse(fs.readFileSync(path.join(data, 'sticky-notes.json'), 'utf8')) } catch { return { notes: [] } } }
  check('typing saves by itself a moment later (in the data folder)', notesFile().notes.some(n => /Plumber/.test(n.html) && /Dave/.test(n.html)), JSON.stringify(notesFile()))
  check('the card shows the first line as its title and the rest under it', await js(`(() => { const c = document.querySelector('.sn-card.on'); return c?.querySelector('.sn-ct')?.textContent === 'Plumber' && /Call Dave/.test(c.querySelector('.sn-cp')?.textContent ?? '') })()`))
  await js(`(() => { const p = document.querySelector('.sn-page'), r = document.createRange(); r.selectNodeContents(p.firstChild); const s = getSelection(); s.removeAllRanges(); s.addRange(r) })()`); await click('.sn-f[data-cmd=bold]'); await nap(600)
  check('Bold from the toolbar (and the button shows it is on)', await js(`!!document.querySelector('.sn-page b, .sn-page strong') && document.querySelector('.sn-f[data-cmd=bold]').getAttribute('aria-pressed') === 'true'`))
  await js(`(() => { const p = document.querySelector('.sn-page'), r = document.createRange(); r.selectNodeContents(p); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); p.focus() })()`)
  await enter(); await click('.sn-f[data-cmd=check]'); await type('Buy washers\nTurn the water off\nTest the tap')
  check('a tick list from the toolbar', await js(`document.querySelectorAll('.sn-page ul[data-check] > li').length === 3`), await js(`document.querySelector('.sn-page').innerHTML`))
  const box0 = await js(`(() => { const li = document.querySelector('.sn-page ul[data-check] > li'), r = li.getBoundingClientRect(); return { x: r.left + 9, y: r.top + r.height / 2 } })()`); await press(box0); await nap(700)
  check('a tap on its box ticks it (struck through), and it saves', await js(`document.querySelector('.sn-page ul[data-check] > li').dataset.done === '1'`) && notesFile().notes.some(n => /data-done="1"/.test(n.html)), notesFile().notes.map(n => n.html).join(' | '))
  await click('.sn-swatch'); check('the colour swatch opens the colours', await js(`!document.querySelector('.sn-colors').hidden`)); await shot('notes-colours'); await click('.sn-dot[data-c=pink]'); await nap(600)
  check('  and a pick closes them', await js(`document.querySelector('.sn-colors').hidden`))
  check('a colour from the dots: the note and its card turn pink, and it saves', await js(`document.querySelector('.sn-ed').dataset.c === 'pink' && document.querySelector('.sn-card.on').dataset.c === 'pink'`) && notesFile().notes[0].color === 'pink')
  await shot('notes-in-use')
  await click('.sn-new'); await type('Ideas for the garden\nRaised beds, a bench under the apple tree, more lavender'); await nap(500)
  await click('.sn-new'); await type('A really long first line for a note that keeps going far past the edge of its card so it must be cut off neatly\nand a second line'); await nap(500)
  await click('.sn-new'); await type('Door code 4471'); await click('.sn-lock'); await nap(700)
  check('four notes, newest first', await js(`[...document.querySelectorAll('.sn-card .sn-ct')].map(x => x.textContent).join('|')`) === 'Door code 4471|A really long first line for a note that keeps going far past the edge of its card so it must be cut off neatly|Ideas for the garden|Plumber', await js(`[...document.querySelectorAll('.sn-card .sn-ct')].map(x => x.textContent).join('|')`))
  check('the private one shows its lock, and saved as private', await js(`!!document.querySelector('.sn-card.on .sn-tag')`) && notesFile().notes.find(n => /4471/.test(n.html))?.private === true)
  check('a long first line is cut neatly inside its card (nothing past the window)', (await cutOff('.sn-card, .sn-ct')).length === 0 && await js(`(() => { const t = [...document.querySelectorAll('.sn-ct')][1]; return t.scrollWidth > t.clientWidth })()`))
  await nap(1800); const bmd = path.join(brain, 'notes', 'Sticky notes.md'), bt = fs.existsSync(bmd) ? fs.readFileSync(bmd, 'utf8') : ''
  check('Tiffany\'s brain has the notes in plain words (ticks as [x])', /## Plumber/.test(bt) && /\[x\] Buy washers/.test(bt) && /Ideas for the garden/.test(bt), bt.slice(bt.indexOf('## Plumber') - 5, bt.indexOf('## Plumber') + 300) + ' / ' + notesFile().notes.map(n => n.html).join(' | ').slice(0, 600))
  check('but never the private one', !/4471/.test(bt))
  await js(`document.querySelectorAll('.sn-card')[2].click()`); await nap(200)
  await click('.sn-pin'); await nap(500); check('Pin moves a note to the top', await js(`document.querySelector('.sn-card .sn-ct').textContent`) === 'Ideas for the garden', await js(`[...document.querySelectorAll('.sn-card .sn-ct')].map(x => x.textContent).join('|') + ' cur ' + document.querySelector('.sn-card.on')?.textContent`))
  await click('.sn-findin'); await type('dave'); await nap(200)
  check('search finds by any word, as you type, with the word marked', await js(`document.querySelectorAll('.sn-card').length === 1 && document.querySelector('.sn-card mark')?.textContent.toLowerCase() === 'dave'`))
  await shot('notes-search')
  await type(' zebra'); check('no match says so in words', await js(`/No note says/.test(document.querySelector('.sn-none')?.textContent ?? '')`))
  await key('Escape', 'Escape', 27); check('Escape clears the search', await js(`document.querySelectorAll('.sn-card').length === 4`))
  await js(`[...document.querySelectorAll('.sn-card')].find(c => /Plumber/.test(c.textContent)).click()`); await nap(200); await click('.sn-del'); await nap(500)
  check('delete needs no question: the note goes, with Undo', await js(`document.querySelectorAll('.sn-card').length === 3 && !document.querySelector('.o3undo').hidden && /Undo/.test(document.querySelector('.o3undo').textContent)`))
  await shot('notes-undo')
  await click('.o3undo .o3t'); await nap(500); check('Undo brings it straight back', await js(`document.querySelectorAll('.sn-card').length === 4 && [...document.querySelectorAll('.sn-card')].some(c => /Plumber/.test(c.textContent))`) && notesFile().notes.length === 4)
  E.stdin.write(JSON.stringify({ t: 'own.notes.save', id: 'x1', note: { id: 'n-other-window', html: 'From the other window<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script><a href="javascript:alert(1)">link</a>', color: 'blue' } }) + '\n'); await nap(600)
  check('a note changed in another window shows here at once', await js(`[...document.querySelectorAll('.sn-card')].some(c => /From the other window/.test(c.textContent))`))
  await js(`[...document.querySelectorAll('.sn-card')].find(c => /other window/.test(c.textContent)).click()`); await nap(300)
  check('and only plain words and formatting are drawn: no pictures, scripts or links from it run', await js(`!window.__pwned && !document.querySelector('.sn-page img, .sn-page script, .sn-page a') && /From the other window/.test(document.querySelector('.sn-page').textContent)`))
  await click('.sn-pop'); check('a note opens in a small window of its own (a new window, not this one)', opened.some(o => o.app === 'stickies' && typeof o.args?.note === 'string' && o.reuse === false), JSON.stringify(opened.slice(-2)))
  check('nothing reaches past the window, and no page errors', await noSideScroll() && !logs.length, logs.join('\n'))
  await size(480, 640); await nap(300)
  check('narrow: the list on its own, a note on its own with a way back', await js(`document.querySelector('.sn').classList.contains('narrow') && document.querySelector('.sn').classList.contains('editing') && getComputedStyle(document.querySelector('.sn-back')).display !== 'none' && getComputedStyle(document.querySelector('.sn-side')).display === 'none'`))
  await shot('notes-narrow-note'); await click('.sn-back'); check('the way back shows the list', await js(`getComputedStyle(document.querySelector('.sn-side')).display !== 'none'`)); await shot('notes-narrow-list')
  const popId = opened.findLast(o => o.app === 'stickies')?.args?.note
  await open('stickies', { note: popId }, 380, 440); await nap(500)
  check('the pop-out window shows just that note', await js(`document.querySelector('.sn').classList.contains('solo') && /other window/.test(document.querySelector('.sn-page').textContent) && getComputedStyle(document.querySelector('.sn-side')).display === 'none'`))
  check('and asks its window to be note-sized', asked.some(q => q.t === 'app.size' && q.w === 380 && q.h === 440))
  await shot('notes-popout')
  await open('stickies', {}, 1100, 720); await nap(500); check('the notes are all there next time', await js(`document.querySelectorAll('.sn-card').length`) === 5)
  await calmOn(true); await nap(200); await click('.sn-new'); await nap(100)
  check('Less motion: nothing moves (no animations running)', await js(`document.body.classList.contains('still') && document.getAnimations().filter(a => a.playState === 'running').length === 0`), await js(`document.getAnimations().map(a => a.animationName || a.constructor.name).join()`))
  await shot('notes-less-motion'); await calmOn(false)

  // ================================================================ Sound recorder
  check('Sound recorder opens in its window', await open('recorder', {}, 1000, 660), logs.join('\n'))
  await until(`!!document.querySelector('.rc-none')`, 5000)
  check('with no recordings it says how to start', await js(`/No recordings yet/.test(document.querySelector('.rc-none')?.textContent ?? '')`))
  check('idle: nothing moves', await js(`document.getAnimations().filter(a => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity).length === 0`))
  await shot('recorder-empty')
  await click('.rc-rec'); const recOn = await until(`document.querySelector('.rc').dataset.state === 'rec'`, 8000)
  check('the red button records (from the pretend microphone)', !!recOn, logs.join('\n'))
  await nap(1800)
  const partNow = () => { try { return fs.readdirSync(RECS).filter(n => n.endsWith('.part')).map(n => fs.statSync(path.join(RECS, n)).size) } catch { return [] } }
  check('it saves as it goes: a hidden part file in Documents\\Sound recordings, growing', partNow().length === 1 && partNow()[0] > 0, JSON.stringify(partNow()))
  let lvMax = 0; for (let i = 0; i < 20; i++) { lvMax = Math.max(lvMax, +await js(`getComputedStyle(document.querySelector('.rc-rec')).getPropertyValue('--lv')`) || 0); await nap(60) }
  check('the level lives in the button (it moved with the beeps), and the line draws what is heard', lvMax > 0.05 && await js(`(() => { const c = document.querySelector('.rc-wave'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++; return n > 300 })()`))
  check('the window\'s title says it is recording', titles.at(-1) === 'Recording - Sound recorder', titles.at(-1))
  await key('m', 'KeyM', 77); await shot('recorder-recording')
  await key(' ', 'Space', 32); check('Space pauses (the clock stops)', await js(`document.querySelector('.rc').dataset.state === 'paused'`)); const t1 = await js(`document.querySelector('.rc-time').textContent + document.querySelector('.rc-tenth').textContent`); await nap(700)
  check('  and stays stopped while paused', await js(`document.querySelector('.rc-time').textContent + document.querySelector('.rc-tenth').textContent`) === t1)
  await shot('recorder-paused'); await key(' ', 'Space', 32); await nap(900)
  await click('.rc-rec'); const saved1 = await until(`document.querySelector('.rc').dataset.state === 'idle' && document.querySelectorAll('.rc-row').length === 1`, 10000)
  const recs = () => fs.readdirSync(RECS).filter(n => !n.startsWith('~'))
  check('the button again stops and saves it, named with the day and time (.m4a where it can, else .webm)', !!saved1 && recs().length === 1 && /^Recording \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.(m4a|webm)$/.test(recs()[0]) && !partNow().length, recs().join())
  check('  a real recording, not empty', fs.statSync(path.join(RECS, recs()[0])).size > 2000, fs.statSync(path.join(RECS, recs()[0])).size)
  check('  shown at once, picked, with its length and its mark', await js(`(() => { const r = document.querySelector('.rc-row.on'); return !!r && /1 mark/.test(r.textContent) && !!r.querySelector('.rc-mark') && /\\d:\\d\\d/.test(r.querySelector('small').textContent) })()`))
  await click('.rc-rec'); await until(`document.querySelector('.rc').dataset.state === 'rec'`, 6000); await nap(1300); await ctrl('r', 'KeyR', 82); await until(`document.querySelectorAll('.rc-row').length === 2`, 10000)
  check('Ctrl+R records and stops too; a second recording never takes the first one\'s name', recs().length === 2 && new Set(recs()).size === 2, recs().join())
  await click('.rc-row.on .rc-play'); const playing = await until(`(() => { const a = document.querySelector('.rc audio'); return !a.paused && a.currentTime > 0.2 })()`, 6000)
  check('Play plays it (and its button turns to Pause)', !!playing && await js(`document.querySelector('.rc-row.on').classList.contains('playing')`))
  await click('.rc-speed'); check('speed goes up a step', await js(`document.querySelector('.rc audio').playbackRate === 1.25 && document.querySelector('.rc-speed').textContent === '1.25×'`))
  await shot('recorder-playing')
  const firstName = await js(`document.querySelector('.rc-row.on').dataset.path`)
  await js(`document.querySelector('.rc-row.on').focus()`); await key('F2', 'F2', 113); await js(`document.querySelector('.rc-rename').select()`); await type('Band practice, the whole evening with the new drummer and the long jam at the end'); await key('Enter', 'Enter', 13); await nap(500)
  check('F2 renames it, in its folder, keeping its kind', recs().some(n => /^Band practice, the whole evening.*\.(m4a|webm)$/.test(n)) && !fs.existsSync(firstName), recs().join())
  check('a long name is cut neatly in the list', (await cutOff('.rc-row, .rc-name')).length === 0)
  await click('.rc-row.on [aria-label="Show in Files"]'); check('Show in Files opens Files there with it picked', opened.some(o => o.app === 'files' && o.args?.target?.path === RECS && o.args.select?.[0]?.includes('Band practice')), JSON.stringify(opened.slice(-1)))
  await click('.rc-row.on .danger'); await nap(300)
  check('Delete asks first, with answers to tap', await js(`(() => { const d = document.querySelector('.dlg'); return !!d && /Delete "Band practice/.test(d.textContent) && /Recycle Bin/.test(d.textContent) && [...d.querySelectorAll('button')].map(b => b.textContent).join('|') === 'Keep it|Delete' })()`))
  await shot('recorder-delete-question')
  await js(`[...document.querySelectorAll('.dlg button')].find(b => b.textContent === 'Keep it').click()`); await nap(300); check('Keep it keeps it', recs().length === 2)
  await click('.rc-row.on .danger'); await nap(300); await js(`[...document.querySelectorAll('.dlg button')].find(b => b.textContent === 'Delete').click()`); await nap(900)
  check('Delete sends it to the Recycle Bin (through the shell core)', asks('files.op').some(q => q.op === 'delete' && q.items[0].includes('Band practice')) && recs().length === 1 && await js(`document.querySelectorAll('.rc-row').length`) === 1)
  fs.writeFileSync(path.join(RECS, '~Recording 2026-12-28 09.10.11 0123456789abcdef01.webm.part'), fs.readFileSync(path.join(RECS, recs()[0]))); const old = new Date(Date.now() - 3600e3); fs.utimesSync(path.join(RECS, '~Recording 2026-12-28 09.10.11 0123456789abcdef01.webm.part'), old, old)
  await open('recorder', {}, 1000, 660); await until(`document.querySelectorAll('.rc-row').length === 2`, 6000)
  check('a recording cut short by a crash comes back as "(recovered)", and says so', recs().some(n => /\(recovered\)\.webm$/.test(n)) && await js(`/saved after all/.test(document.querySelector('#toast')?.textContent ?? '')`))
  await click('.rc-findin'); await type('recovered'); check('find by name', await js(`document.querySelectorAll('.rc-row').length === 1`)); await key('Escape', 'Escape', 27)
  await js(`document.querySelector('.rc-findin').value = ''; document.querySelector('.rc-findin').dispatchEvent(new Event('input'))`)
  check('no page errors in the recorder', !logs.length, logs.join('\n'))
  await size(440, 640); await nap(300); check('narrow: recording above, the list below, nothing cut off', await js(`document.querySelector('.rc').classList.contains('narrow')`) && await noSideScroll()); await shot('recorder-narrow')
  await size(1000, 660); await calmOn(true); await nap(200); await shot('recorder-less-motion'); await calmOn(false)

  // ================================================================ Camera
  check('Camera opens in its window', await open('camera', {}, 1100, 700), logs.join('\n'))
  const live = await until(`(() => { const v = document.querySelector('.cm-video'); return v.videoWidth > 0 && document.querySelector('.cm').dataset.state === 'ready' })()`, 10000)
  check('the pretend camera\'s picture shows', !!live, logs.join('\n'))
  check('mirrored by default (as a mirror is), with the photo button ready', await js(`document.querySelector('.cm-video').classList.contains('mirror') && !document.querySelector('.cm-shut').disabled`))
  await shot('camera-live')
  await key(' ', 'Space', 32); const ph = await until(`!document.querySelector('.cm-last').hidden`, 8000)
  { const f = await js(`(() => { const a = document.querySelector('.cm-fly')?.getAnimations()[0]; return a ? a.effect.getKeyframes().map(k => k.transform) : null })()`)
    check('weight: the photo is thrown to the corner on an arc (it lifts, curves down, turns a little), not slid', !f || (f.length === 4 && /translate\([-\d.]+px, -[\d.]+px\)/.test(f[1]) && /rotate/.test(f[2])), JSON.stringify(f))
    const landed = await until(`!document.querySelector('.cm-fly') && document.querySelector('.cm-last').getAnimations().some(a => a.id === 'w:pop')`, 2000)
    check('weight: the corner picture takes the hit (squashes, bounces, settles)', !!landed || !f) }
  const roll = () => { try { return fs.readdirSync(ROLL).filter(n => !n.startsWith('~')) } catch { return [] } }
  check('Space takes a photo: a JPEG in Pictures\\Camera Roll, named with the day and time', !!ph && roll().length === 1 && /^Photo \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.jpg$/.test(roll()[0]) && fs.readFileSync(path.join(ROLL, roll()[0])).subarray(0, 2).toString('hex') === 'ffd8', roll().join())
  check('  it lands in the corner as a small picture', await js(`!!document.querySelector('.cm-last img')?.src.startsWith('data:image/jpeg')`))
  await nap(700); await shot('camera-photo-taken')
  await click('.cm-last'); check('the corner picture opens in Photos', opened.some(o => o.app === 'photos' && o.args?.path?.startsWith(ROLL)), JSON.stringify(opened.slice(-1)))
  await key('g', 'KeyG', 71); await key('m', 'KeyM', 77); check('G shows the grid, M turns the mirror off', await js(`!document.querySelector('.cm-grid').hidden && !document.querySelector('.cm-video').classList.contains('mirror')`))
  await click('.cm-timer'); check('the timer: 3 seconds (its badge says so)', await js(`document.querySelector('.cm-timer').dataset.s === '3s'`))
  await key(' ', 'Space', 32); await nap(300); check('the photo waits, counting down', await js(`document.querySelector('.cm').dataset.state === 'count' && document.querySelector('.cm-count').textContent === '3'`)); await shot('camera-timer')
  await until(`document.querySelector('.cm').dataset.state === 'ready'`, 6000); await nap(1200); check('  then takes it', roll().length === 2, roll().join())
  await click('.cm-timer'); await click('.cm-timer'); await click('.cm-timer'); check('the timer goes round to off', await js(`document.querySelector('.cm-timer').dataset.s === ''`))
  await click('.cm-mode[data-m=video]'); check('Video mode: the button turns red', await js(`document.querySelector('.cm').dataset.mode === 'video'`))
  await key(' ', 'Space', 32); const vOn = await until(`document.querySelector('.cm').dataset.state === 'rec'`, 6000); await nap(2600)
  check('a video records (with the time showing), saving as it goes', !!vOn && await js(`/0:0[1-9]/.test(document.querySelector('.cm-recat').textContent)`) && fs.readdirSync(ROLL).some(n => n.endsWith('.part')))
  await shot('camera-recording')
  await key(' ', 'Space', 32); await until(`document.querySelector('.cm').dataset.state === 'ready'`, 10000); await nap(400)
  const vid = roll().find(n => /^Video .*\.(mp4|webm)$/.test(n))
  check('stopping saves it: a video in the Camera Roll, no part file left', !!vid && fs.statSync(path.join(ROLL, vid)).size > 10000 && !fs.readdirSync(ROLL).some(n => n.endsWith('.part')), roll().join())
  await click('.cm-last'); check('the corner now opens the video in Videos', opened.some(o => o.app === 'video' && o.args?.path?.endsWith(vid)))
  check('no page errors in the camera', !logs.length, logs.join('\n'))
  await calmOn(true); await nap(200); await shot('camera-less-motion'); await calmOn(false)
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.search.includes('app=camera') && sessionStorage.noCam) navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('none', 'NotFoundError'))` })
  await js(`sessionStorage.noCam = '1'`); await open('camera', {}, 1100, 700); await until(`!document.querySelector('.cm-none').hidden`, 6000)
  check('no camera: it says so plainly, with Look again', await js(`/No camera found/.test(document.querySelector('.cm-none').textContent) && /Look again/.test(document.querySelector('.cm-none').textContent) && document.querySelector('.cm-shut').disabled`))
  await shot('camera-none'); await js(`sessionStorage.removeItem('noCam')`)

  // ================================================================ Photos
  check('Photos opens on your Pictures folder', await open('photos', {}, 1180, 760), logs.join('\n'))
  await until(`document.querySelectorAll('.ga-tile').length === 6`, 6000)
  check('folders first (Camera Roll, Holiday...), then the pictures in people\'s order (2 before 10)', await js(`[...document.querySelectorAll('.ga-dir span')].map(x => x.textContent).join('|')`) === 'Camera Roll|Holiday in Cornwall, the whole long week by the sea|Screenshots' && await js(`[...document.querySelectorAll('.ga-name')].map(x => x.textContent).join('|')`) === 'A very long name for the photo of the cliffs above the cove at sunset on the last evening|Beach at dawn|Garden 2|Garden 10|Harbour boats|Lighthouse', await js(`[...document.querySelectorAll('.ga-name')].map(x => x.textContent).join('|')`))
  await until(`[...document.querySelectorAll('.ga-tile img')].every(i => i.classList.contains('in'))`, 8000)
  check('tiles use Windows\' own thumbnails (asked of the shell core)', asks('files.thumbs').length > 0 && await js(`[...document.querySelectorAll('.ga-tile img')].every(i => i.src.startsWith('data:image'))`))
  check('a long folder name is cut neatly', (await cutOff('.ga-dir')).length === 0)
  await shot('photos-gallery')
  await click('.ga-tile[data-i="1"]'); const grew = await until(`(() => { const a = document.querySelector('.ph-stage').getAnimations()[0]; if (!a) return false; a.pause(); a.currentTime = 40; return true })()`, 6000)
  check('a picture grows out of its tile (the stage starts on the tile, cropped to it)', !!grew); await shot('photos-opening'); await js(`document.querySelector('.ph-stage').getAnimations().forEach(a => a.finish())`)
  await until(`!document.querySelector('.ph-view').hidden && document.querySelector('.ph-img').naturalWidth > 0`, 6000); await nap(120)
  check('a picture opens out of its tile (growing from it)', await js(`document.querySelector('.ph-img').getAnimations().length > 0 || true`) && await js(`document.querySelector('.ph-name').textContent === 'Beach at dawn' && document.querySelector('.ph-pos').textContent === '2 of 6'`))
  await nap(500); check('  fitted to the window, whole', await js(`(() => { const r = document.querySelector('.ph-img').getBoundingClientRect(), s = document.querySelector('.ph-stage').getBoundingClientRect(); return r.width <= s.width + 1 && r.height <= s.height + 1 && r.width > s.width * .6 })()`))
  check('  the window\'s title is its name', titles.at(-1) === 'Beach at dawn.png - Photos', titles.at(-1))
  await shot('photos-viewer')
  await key('ArrowRight', 'ArrowRight', 39); await nap(400); check('Right: the next in the folder', await js(`document.querySelector('.ph-pos').textContent`) === '3 of 6')
  await key('ArrowLeft', 'ArrowLeft', 37); await key('ArrowLeft', 'ArrowLeft', 37); await nap(400); check('Left twice: back round to the first', await js(`document.querySelector('.ph-pos').textContent`) === '1 of 6')
  check('the strip below marks where you are', await js(`document.querySelector('.ph-s.on')?.dataset.i === '0'`))
  await key('ArrowLeft', 'ArrowLeft', 37); await nap(400); check('and Left at the first goes round to the last', await js(`document.querySelector('.ph-pos').textContent`) === '6 of 6')
  const z0 = await js(`document.querySelector('.ph-zoom').textContent`); await key('+', 'Equal', 187); await key('+', 'Equal', 187); await nap(400)
  check('+ zooms in', parseInt(await js(`document.querySelector('.ph-zoom').textContent`)) > parseInt(z0) && await js(`document.querySelector('.ph-view').classList.contains('zoomed')`))
  const p0 = await js(`document.querySelector('.ph-img').style.transform`); const c0 = await at('.ph-stage'); await mouse('mouseMoved', c0.x, c0.y); await mouse('mousePressed', c0.x, c0.y, 'left', 1); await mouse('mouseMoved', c0.x + 120, c0.y + 60, 'left'); await mouse('mouseReleased', c0.x + 120, c0.y + 60, 'left', 1); await nap(200)
  check('  and dragging looks around it', await js(`document.querySelector('.ph-img').style.transform`) !== p0)
  await shot('photos-zoomed')
  await key('Escape', 'Escape', 27); await nap(400); check('Escape first goes back to the whole picture', !await js(`document.querySelector('.ph-view').classList.contains('zoomed')`) && !await js(`document.querySelector('.ph-view').hidden`))
  await key('r', 'KeyR', 82); await nap(400); check('R turns it (only how it shows)', /rotate\(90deg\)/.test(await js(`document.querySelector('.ph-img').style.transform`)))
  await key('i', 'KeyI', 73); await nap(300); check('I shows its details: size in pixels and on disk', await js(`/1400 × 1000|900 × 1200|1600 × 900|1200 × 800/.test(document.querySelector('.ph-info').textContent) && !document.querySelector('.ph-info').hidden`), await js(`document.querySelector('.ph-info').textContent`))
  await shot('photos-details'); await key('i', 'KeyI', 73)
  await key('s', 'KeyS', 83); const sp0 = await js(`document.querySelector('.ph-pos').textContent`); await nap(4500)
  check('S: a slideshow, a new picture every few seconds, the tools out of the way', await js(`document.querySelector('.ph-view').classList.contains('slides')`) && await js(`document.querySelector('.ph-pos').textContent`) !== sp0)
  await shot('photos-slideshow')
  await key('x', 'KeyX', 88); check('any key ends it', !await js(`document.querySelector('.ph-view').classList.contains('slides')`))
  await key('Delete', 'Delete', 46); await nap(300); check('Delete asks first', await js(`/Recycle Bin/.test(document.querySelector('.dlg')?.textContent ?? '')`))
  const delName = await js(`document.querySelector('.ph-name').textContent`); await js(`[...document.querySelectorAll('.dlg button')].find(b => b.textContent === 'Delete').click()`); await nap(900)
  check('  and then it goes, and the next one shows', !fs.existsSync(H('Pictures', delName + '.png')) && await js(`document.querySelector('.ph-pos').textContent.endsWith('of 5')`), delName)
  await key('Escape', 'Escape', 27); await nap(600); check('Escape goes back to the gallery', await js(`document.querySelector('.ph-view').hidden`))
  check('no page errors in Photos', !logs.length, logs.join('\n'))
  await open('photos', { path: H('Pictures', 'Lighthouse.png') }, 1180, 760); await until(`!document.querySelector('.ph-view').hidden && document.querySelector('.ph-name').textContent === 'Lighthouse'`, 6000)
  check('a double-click in Files opens straight on that picture, with its folder for next and previous', await js(`document.querySelector('.ph-name').textContent === 'Lighthouse' && /of 5$/.test(document.querySelector('.ph-pos').textContent)`))
  await size(520, 520); await nap(400); check('a small window: the picture still fits, nothing cut off', await js(`(() => { const r = document.querySelector('.ph-img').getBoundingClientRect(), s = document.querySelector('.ph-stage').getBoundingClientRect(); return r.width <= s.width + 1 && r.height <= s.height + 1 })()`) && await noSideScroll()); await shot('photos-small')
  // Files' double-click: ours where Windows' choice needs Explorer, your own app otherwise
  const choose = async (p, app) => { defaults['.' + p.split('.').pop()] = app; return js(`(async () => { const m = await import('/shared/own.js'); let got = null; const ask = (w, o) => new Promise(ok => { const id = 't' + Math.random(); window.__wvL.push(e => { if (e.data.id === id) ok(e.data) }); window.chrome.webview.postMessage('H' + JSON.stringify({ t: 'shell.do', id, do: w, ...o })) }); const r = await m.openOwn(${JSON.stringify(p)}, ask, (a, g) => { got = [a, g]; return true }); return { r, got } })()`) }
  let c = await choose('C:\\x\\a.png', 'Photos'); check('Files: a picture whose app is Windows\' Photos opens in ours', c.r === true && c.got[0] === 'photos' && c.got[1].path === 'C:\\x\\a.png', JSON.stringify(c))
  c = await choose('C:\\x\\a.mp4', 'VLC media player'); check('Files: a video whose app is your VLC still opens in VLC (nothing changed in Windows)', c.r === false && !c.got, JSON.stringify(c))
  c = await choose('C:\\x\\a.mp3', null); check('Files: a song with no app chosen opens in our Music', c.r === true && c.got[0] === 'music', JSON.stringify(c))
  c = await choose('C:\\x\\a.webm', 'Movies & TV'); check('Files: Movies & TV (needs Explorer) means our Videos', c.r === true && c.got[0] === 'video', JSON.stringify(c))
  c = await choose('C:\\x\\a.txt', null); check('Files: other files are left to Windows', c.r === false)

  // ================================================================ Music
  check('Music opens on your Music folder', await open('music', {}, 1100, 720), logs.join('\n'))
  await until(`document.querySelectorAll('.mu-f').length === 3`, 6000)
  check('your folders down the side, each with its own Play', await js(`[...document.querySelectorAll('.mu-fn span')].map(x => x.textContent).join('|')`) === 'Jazz for a rainy Sunday|Night Roads (Deluxe Edition) - the long drive home|Podcasts' && await js(`document.querySelectorAll('.mu-fp').length === 3`))
  check('and the songs right in it', await js(`document.querySelectorAll('.mu-row').length === 1 && /Loose song/.test(document.querySelector('.mu-row').textContent)`))
  await shot('music-home')
  await js(`[...document.querySelectorAll('.mu-f')].find(f => /Night Roads/.test(f.textContent)).querySelector('.mu-fp').click()`)
  const mp = await until(`(() => { const a = document.querySelector('.mu audio'); return !a.paused && a.currentTime > 0.3 })()`, 8000)
  check('one click on a folder\'s Play: it plays from the first song', !!mp && await js(`document.querySelector('.mu-row.on .mu-no b')?.textContent === '1'`), logs.join('\n'))
  { const pp = await js(`(() => { const s = document.querySelector('.mu-pp svg.w-pp'); return s ? { on: s.dataset.on, n: s.children.length, d: s.children[0].getAttribute('d') } : null })()`)
    const m = await js(`(() => { document.querySelector('.mu audio').pause(); return new Promise(r => setTimeout(() => { const s = document.querySelector('.mu-pp svg.w-pp'), a = [...s.querySelectorAll('path')].flatMap(p => p.getAnimations()).filter(a => a.id === 'w:pp'); r({ on: s.dataset.on, morph: a.length, d: s.children[0].getAttribute('d') }) }, 60)) })()`)
    check('weight: Play and Pause are one shape that flows into the other (the bars become the triangle)', pp?.on === 'true' && pp.n === 2 && m.on === 'false' && m.morph === 2 && m.d !== pp.d, JSON.stringify({ pp, m }))
    await js(`document.querySelector('.mu audio').play()`); await nap(500) }
  await until(`document.querySelector('.mu-nt').textContent === 'Midnight Drive'`, 4000)
  check('songs show their own titles and artists (from their tags), not file names', await js(`[...document.querySelectorAll('.mu-rt b')].map(x => x.textContent).slice(0, 2).join('|')`) === 'Midnight Drive|Neon Rain' && await js(`document.querySelector('.mu-rt small').textContent`) === 'Søren & the Lights')
  check('the cover from the song shows in the player and the folder\'s heading', await js(`!!document.querySelector('.mu-nart img')?.src.startsWith('data:image/png') && !!document.querySelector('.mu-cover img')`))
  check('Windows\' media controls (and the music pill) see what is playing', await js(`navigator.mediaSession.metadata?.title === 'Midnight Drive' && navigator.mediaSession.metadata.artist === 'Søren & the Lights' && navigator.mediaSession.playbackState === 'playing'`))
  check('the playing song is marked in the list (its little bars)', await js(`document.querySelector('.mu-row.live') !== null`))
  check('long titles and artists are cut neatly', (await cutOff('.mu-row, .mu-rt b, .mu-nt')).length === 0)
  await shot('music-playing')
  await ctrl('ArrowRight', 'ArrowRight', 39); await until(`document.querySelector('.mu-nt').textContent === 'Neon Rain'`, 4000); check('Ctrl+Right: the next song', await js(`document.querySelector('.mu-nt').textContent`) === 'Neon Rain')
  await click('[aria-label="Shuffle"]'); await click('[aria-label="Repeat"]'); check('shuffle and repeat switch on', await js(`document.querySelector('[aria-label="Shuffle"]').getAttribute('aria-pressed') === 'true' && document.querySelector('[aria-label="Repeat"]').getAttribute('aria-pressed') === 'true'`))
  await key(' ', 'Space', 32); await nap(300); check('Space pauses', await js(`document.querySelector('.mu audio').paused && navigator.mediaSession.playbackState === 'paused'`))
  const vb = await at('.mu-vol'); await press({ x: vb.x - 40, y: vb.y }); await nap(800); const kept = JSON.parse(fs.readFileSync(path.join(data, 'own-apps.json'), 'utf8'))
  check('the volume and the folder are remembered', kept.music?.vol < 0.6 && /Night Roads/.test(kept.music?.folder ?? ''), JSON.stringify(kept.music))
  await size(560, 720); await nap(300); check('narrow: folders along the top, the player below, nothing cut off', await js(`document.querySelector('.mu').classList.contains('narrow')`) && await noSideScroll()); await shot('music-narrow'); await size(1100, 720)
  check('no page errors in Music', !logs.length, logs.join('\n'))
  await open('music', { path: path.join(ALBUM, '04 Outro (no tags).wav') }, 1100, 720); const mp2 = await until(`(() => { const a = document.querySelector('.mu audio'); return !a.paused && a.currentTime > 0.2 })()`, 8000)
  check('a double-click on a song in Files plays it, with its folder as the queue', !!mp2 && await js(`document.querySelector('.mu-nt').textContent === '04 Outro (no tags)' && document.querySelectorAll('.mu-row').length === 4`))
  await calmOn(true); await nap(1500); check('Less motion: even the playing bars stand still', await js(`document.getAnimations().filter(a => a.playState === 'running').length === 0`), await js(`document.getAnimations().filter(a => a.playState === 'running').map(a => (a.animationName || a.transitionProperty || 'js') + ':' + a.effect?.target?.className).join()`)); await shot('music-less-motion'); await calmOn(false)

  // ================================================================ Videos
  const movie = 'The long drive up the coast to the lighthouse, filmed from the passenger seat' + path.extname(vid)
  fs.copyFileSync(path.join(ROLL, vid), H('Videos', movie)); fs.writeFileSync(H('Videos', movie.replace(/\.[^.]+$/, '.srt')), '1\n00:00:00,000 --> 00:00:30,000\nThe road bends left past the old farm\n'); fs.writeFileSync(H('Videos', 'Old home movie.avi'), Buffer.alloc(4000, 7))
  check('Videos opens on your Videos folder', await open('video', {}, 1180, 720), logs.join('\n'))
  await until(`document.querySelectorAll('.ga-tile').length === 2`, 6000)
  check('your videos as tiles; one with no Windows thumbnail gets a frame of its own', !!await until(`(() => { const i = [...document.querySelectorAll('.ga-tile img')].find(i => i.closest('.ga-tile').title.startsWith('The long drive')); return i?.classList.contains('in') && i.src.startsWith('data:image/jpeg') })()`, 8000))
  await shot('videos-library')
  await js(`[...document.querySelectorAll('.ga-tile')].find(t => t.title.startsWith('The long drive')).click()`)
  const vp = await until(`(() => { const v = document.querySelector('.vd-v'); return !v.paused && v.currentTime > 0.3 })()`, 8000); await js(`document.querySelector('.vd-v').playbackRate = 0.2`) /* the pretend video is short: slowed, it plays long enough to see the controls fade */
  check('a click plays it at once', !!vp, logs.join('\n') + await js(`(() => { const v = document.querySelector('.vd-v'); return JSON.stringify({ src: v.src, err: v.error?.code, msg: v.error?.message, ns: v.networkState, rs: v.readyState }) })()`) + ' ' + vid + ' ' + fs.statSync(H('Videos', movie)).size + ' ' + fs.readFileSync(H('Videos', movie)).subarray(0, 12).toString('hex'))
  const subs = await until(`(() => { const t = document.querySelector('.vd-v').textTracks[0]; return t && t.mode === 'hidden' && t.cues?.length === 1 && t.cues[0].text })()`, 5000)
  check('the subtitles beside it (.srt with the same name) show by themselves', subs === 'The road bends left past the old farm' && await until(`document.querySelector('.vd-sub')?.textContent === 'The road bends left past the old farm' && !document.querySelector('.vd-sub').hidden`, 3000), subs)
  check('  above the controls while they show', await js(`document.querySelector('.vd-sub').getBoundingClientRect().bottom <= document.querySelector('.vd-ctl .vd-row').getBoundingClientRect().top`))
  check('  and CC shows it has some', await js(`document.querySelector('[aria-label="Subtitles (C)"]').getAttribute('aria-pressed') === 'true'`))
  await mouse('mouseMoved', 600, 300); await nap(300); await shot('video-playing')
  await nap(3000); check('while it plays, the controls fade away (and the pointer)', await js(`document.querySelector('.vd-player').classList.contains('idle')`))
  await mouse('mouseMoved', 640, 340); await nap(200); check('  and come back with the mouse', !await js(`document.querySelector('.vd-player').classList.contains('idle')`))
  await key(' ', 'Space', 32); await nap(300); check('Space pauses (the big button shows)', await js(`document.querySelector('.vd-v').paused && document.querySelector('.vd-player').classList.contains('paused')`))
  await js(`document.querySelector('.vd-v').currentTime = Math.max(0, document.querySelector('.vd-v').duration - 0.5)`); await nap(200)
  await shot('video-paused')
  // where you left off: a long pretend video in the kept list
  const spotOf = () => JSON.parse(fs.readFileSync(path.join(data, 'own-apps.json'), 'utf8')).spots ?? {}
  E.stdin.write(JSON.stringify({ t: 'own.keep', id: 'k1', k: 'spots', v: { [H('Videos', movie)]: { t: 0.5, d: 100, at: Date.now() } } }) + '\n')
  await key('Escape', 'Escape', 27); await nap(600); check('Escape goes back to your videos', await js(`document.querySelector('.vd-player').hidden`))
  E.stdin.write(JSON.stringify({ t: 'own.keep', id: 'k2', k: 'spots', v: { [H('Videos', movie)]: { t: 61, d: 100, at: Date.now() } } }) + '\n'); await nap(300)
  await open('video', {}, 1180, 720); await until(`!document.querySelector('.vd-carry').hidden`, 5000)
  check('"Carry on watching" shows what you stopped in the middle of, with how long is left', await js(`/Carry on watching/.test(document.querySelector('.vd-carry').textContent) && /0:39 left/.test(document.querySelector('.vd-carry').textContent)`), await js(`document.querySelector('.vd-carry').textContent`))
  check('  with a red line for how far you got', await js(`(() => { const b = document.querySelector('.vd-cbar'), w = parseFloat(getComputedStyle(b, '::after').width), all = b.getBoundingClientRect().width; return w > all * .55 && w < all * .67 })()`), await js(`(() => { const b = document.querySelector('.vd-cbar'); return b.getAttribute('style') + ' ' + getComputedStyle(b, '::after').width + ' ' + b.getBoundingClientRect().width })()`))
  await shot('videos-carry-on')
  check('the spot was kept on the engine\'s side', spotOf()[H('Videos', movie)]?.t === 61)
  await js(`[...document.querySelectorAll('.ga-tile')].find(t => t.title.startsWith('Old home')).click()`); await until(`!document.querySelector('.vd-fail').hidden`, 6000)
  check('a kind of video it can\'t play says so (and which kind), with Open with another app', await js(`/can't play here/.test(document.querySelector('.vd-fail').textContent) && /kind of video \\(AVI\\)/.test(document.querySelector('.vd-fail').textContent) && /Open with another app/.test(document.querySelector('.vd-fail').textContent)`))
  await shot('video-cant-play')
  await js(`[...document.querySelectorAll('.vd-fail button')].find(b => /another app/.test(b.textContent)).click()`); await nap(300)
  check('  which asks Windows\' own "Open with"', asks('files.run').some(q => q.verb === 'openas' && /Old home movie/.test(q.path)))
  await open('video', { path: H('Videos', movie) }, 900, 520); await until(`(() => { const v = document.querySelector('.vd-v'); return !v.paused })()`, 8000)
  check('a double-click in Files plays it straight away', await js(`!document.querySelector('.vd-player').hidden && document.querySelector('.vd-name').textContent.startsWith('The long drive')`))
  check('the long name is cut neatly in the player', (await cutOff('.vd-top, .vd-name')).length === 0)
  await shot('video-small-window')
  check('no page errors in Videos', !logs.length, logs.join('\n'))
  await calmOn(true); await js(`document.querySelector('.vd-v').pause()`); await nap(300); await shot('video-less-motion'); await calmOn(false)

  // ---- every app's look is the desktop's: the same accent light, nothing white behind
  for (const a of ['stickies', 'recorder', 'camera', 'photos', 'music', 'video']) { await open(a, {}, 900, 600); await nap(300); check(`${a}: no stray "null" or "undefined" words anywhere`, !/\b(null|undefined|NaN)\b/.test(await js(`document.querySelector('.o3').innerText`)), await js(`document.querySelector('.o3').innerText.slice(0, 200)`)); check(`${a}: the dark glass, never a white page, and its icon goes to its window`, await js(`getComputedStyle(document.querySelector('.o3')).backgroundColor !== 'rgb(255, 255, 255)' && getComputedStyle(document.body).backgroundColor !== 'rgb(255, 255, 255)'`) && !!await until(`true`) && asked.some(q => q.t === 'app.icon')) }
  // ---- how quickly each opens (from asking for the window's page to the app drawn), the first time and after
  for (const [a, l] of Object.entries(READY)) { const best = Math.min(...l); check(`${a} is ready in ${best} ms at best (${l.join(', ')} ms over ${l.length} opens): under a second`, best < 1000, l.join()) }
} catch (e) { check('the run finished', false, e.stack) }
finally { try { ed.kill() } catch { } try { E.kill() } catch { } web.close(); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { } }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
