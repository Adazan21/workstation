// Phones and cameras on the real screen (whole-desktop edition): the real engine (temp data) and the real page (jarvis look) in headless
// Edge with the real graphics card, muted, on a fresh profile; nothing opens on the person's screen. A stand-in host plays Workstation.exe's
// part, passing the page's requests to a test copy of the shell core and its news back (as src/Shell.cs does). No phone is plugged in here,
// so: plug-ins and unplugs are Windows' own messages sent to the test core's window (Phones.cs phones.pretend), and the phone's storage is
// a stand-in folder in a temp folder laid out like an Android phone's, which the stand-in host puts in place of the phone's own path
// when the page asks for it (so the real listing, the real import by day and Windows' real copy engine all run on it).
// Checks: the card when a phone is plugged in (Import photos, Open in Files, Nothing), a locked phone's hint, the phone under This PC and
// down the side at once, browsing it, Import picked / Import photos with progress and where they went, Copy then Paste with Windows'
// copy, unplugging while you look at it, unplugged cards falling away, Less motion calm, no overlaps, no page errors.
//   node tests/shell-phones-page-test.mjs [--shots]     (pictures of each case in shots\, to be looked at)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import net from 'node:net'; import readline from 'node:readline'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(ROOT, 'shots') : null
const TID = process.env.WS_SHELL_TEST_ID || 'phonespage'
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 700))) }
const note = s => console.log('note  ' + s), nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wsphones-page-'))), data = path.join(tmp, 'data')
for (const d of [data, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local'), path.join(tmp, 'home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))
function png(w, h, hue) {
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 4 + 1) + 1 + x * 4, a = (x / w + y / h) / 2; raw[o] = 40 + 200 * a * (hue & 1); raw[o + 1] = 60 + 180 * (1 - a) * (hue & 2 ? 1 : .4); raw[o + 2] = 120 + 120 * a; raw[o + 3] = 255 }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([l, td, c]) }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

// ---- the stand-in phones: a Pixel's storage, and a camera's card with many photos (so its import takes long enough to watch)
const T = (...p) => path.join(tmp, ...p), WPD = '{6ac27878-a6fa-4155-ba85-f98f491d4f33}', PC = '::{20D04FE0-3AEA-1069-A2D8-08002B30309D}'
const PIXEL = { id: `\\\\?\\usb#vid_18d1&pid_4ee1#pretendpixel#${WPD}`, name: 'Pixel 8', dir: T('Pixel 8') }, CANON = { id: `\\\\?\\usb#vid_04a9&pid_32d4#pretendcanon#${WPD}`, name: 'Canon EOS R6', dir: T('Canon EOS R6') }
for (const p of [PIXEL, CANON]) p.path = PC + '\\' + p.id
const mk = (...p) => { fs.mkdirSync(path.dirname(path.join(...p)), { recursive: true }); return path.join(...p) }
const S1 = path.join(PIXEL.dir, 'Internal shared storage')
for (let i = 0; i < 24; i++) fs.writeFileSync(mk(S1, 'DCIM', 'Camera', `PXL_202612${String(20 + (i % 6)).padStart(2, '0')}_${String(80000 + i * 1379).padStart(6, '0')}123.jpg`), png(160, 120, i))
fs.writeFileSync(mk(S1, 'DCIM', 'Camera', 'PXL_20261224_190000000.mp4'), Buffer.alloc(400000, 9))
fs.writeFileSync(mk(S1, 'Pictures', 'Screenshots', 'Screenshot_2026-12-28-10-15-00.png'), png(90, 180, 2)); fs.writeFileSync(mk(S1, 'Download', 'boarding pass.pdf'), '%PDF-1.4')
fs.mkdirSync(path.join(S1, 'Music'), { recursive: true }); fs.mkdirSync(path.join(S1, 'Android', 'data'), { recursive: true })
for (let i = 0; i < 260; i++) fs.writeFileSync(mk(CANON.dir, 'DCIM', '100CANON', `IMG_20261${i < 130 ? 1 : 2}${String(1 + (i % 28)).padStart(2, '0')}_${String(i).padStart(4, '0')}.jpg`), Buffer.alloc(900000, i & 255))
const PICS = T('Pictures'); fs.mkdirSync(PICS); fs.mkdirSync(T('to'))
const phones = [PIXEL, CANON], toReal = p => { for (const x of phones) if (typeof p === 'string' && p.toLowerCase().startsWith(x.path.toLowerCase())) return x.dir + p.slice(x.path.length); return p }
const toPhone = p => { for (const x of phones) if (typeof p === 'string' && p.toLowerCase().startsWith(x.dir.toLowerCase())) return x.path + p.slice(x.dir.length); return p }

// ---- the test copy of the shell core, and its pipe
const exe = path.join(APP, 'WorkstationShell.exe'); check('the shell core is built', fs.existsSync(exe))
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: TID } })
await new Promise(r => { const t = setTimeout(r, 8000); readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); r() } }) })
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + TID); await new Promise((r, j) => { sock.once('connect', r); sock.once('error', j) })
const pend = new Map(), coreEvs = [], coreWaits = new Map(); let pid = 0, toPage = () => {}
const FWD = /^(files\.|phone\.|phones\.)/, plugged = new Map() /* the pretend phones plugged in now: the stand-in host adds them where Windows' own lists would have them */
const devRow = d => ({ name: d.name, path: d.path, dir: true, device: { kind: d.kind }, type: d.kind === 'camera' ? 'Camera' : 'Phone', virtual: true, size: 0, at: 0 })
readline.createInterface({ input: sock }).on('line', l => {
  let m; try { m = JSON.parse(l) } catch { return }
  if (m.ev) { if (m.ev === 'files.thumb' && m.data) m.data.path = toPhone(m.data.path); if (m.ev === 'phone.added') plugged.set(m.data.id, m.data); if (m.ev === 'phone.removed') plugged.delete(m.data.id); if (FWD.test(m.ev)) { m.seen = performance.now(); coreEvs.push(m); toPage({ t: 'shell.ev', ev: m.ev, data: m.data }) } return }
  const p = pend.get(m.id); if (p === undefined) return; pend.delete(m.id)
  if (typeof p === 'string' && p.startsWith('__t')) { coreWaits.get(p)?.(m); coreWaits.delete(p); return }
  toPage({ t: 'shell.re', id: p.id, ok: m.ok, data: p.fix && m.ok ? p.fix(m.data) : m.data, error: m.error })
})
const coreAsk = q => new Promise(r => { const m = ++pid; pend.set(m, '__t' + m); coreWaits.set('__t' + m, r); sock.write(JSON.stringify({ ...q, id: m }) + '\n') })
/* a listing of a stand-in phone's folder, shown as the phone's own: its paths, kind "device", its steps from This PC through the phone */
function asPhone(d) {
  const x = phones.find(p => String(d.path).toLowerCase().startsWith(p.dir.toLowerCase())); if (!x) return d
  const rel = d.path.slice(x.dir.length).split('\\').filter(Boolean), crumbs = [{ name: 'This PC', path: 'this-pc' }, { name: x.name, path: x.path }]; let at = x.path
  for (const s of rel) { at += '\\' + s; crumbs.push({ name: s, path: at }) }
  return { ...d, kind: 'device', path: toPhone(d.path), name: rel.at(-1) ?? x.name, crumbs, up: rel.length ? crumbs.at(-2).path : 'this-pc', items: (d.items ?? []).map(i => ({ ...i, path: toPhone(i.path), virtual: true })) }
}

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
    if (q.do === 'windows' || q.do === 'tray') return toPage({ t: 'shell.re', id: q.id, ok: true, data: [] })
    if (q.do === 'bar.set' || q.do === 'tray.rects') return toPage({ t: 'shell.re', id: q.id, ok: true, data: true })
    const s = { ...q }; delete s.t; let fix = null
    /* the phone's own paths become the stand-in's, and what comes back the phone's again */
    if (s.path) s.path = toReal(s.path); if (Array.isArray(s.items)) s.items = s.items.map(toReal); if (Array.isArray(s.paths)) s.paths = s.paths.map(p => phones.some(x => x.path === p) ? p : toReal(p)) /* a phone's own picture is Windows' (none for a pretend one): not the stand-in folder's */
    if (s.do === 'files.list' && s.path !== q.path) fix = asPhone
    if (s.do === 'files.list' && s.place === 'this-pc') fix = d => ({ ...d, items: [...(d.items ?? []), ...[...plugged.values()].map(devRow)] })
    if (s.do === 'files.places') fix = d => ({ ...d, devices: [...(d.devices ?? []), ...[...plugged.values()].map(devRow)] })
    if (s.do === 'phones.import') s.to = path.join(PICS, 'From ' + (s.name || 'a phone')) /* what the real core picks: Pictures\From <name> (here the test's own Pictures) */
    const m = ++pid; pend.set(m, { id: q.id, fix }); s.id = m; sock.write(JSON.stringify(s) + '\n')
  }
  cdpEars.add(m => { if (m.sessionId !== S) return; if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n'); else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); asked.push(q); relay(q) } } if (m.method === 'Runtime.exceptionThrown') { const x = m.params.exceptionDetails; logs.push((x.exception?.description ?? x.text) + ' at ' + (x.url ?? x.scriptId) + ':' + x.lineNumber) } })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  const until = async (f, ms = 15000) => { for (let i = 0; i < ms / 60; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(60) } return null }
  const shot = async (name, what, wait = 350) => { if (!SHOTS) return; await nap(wait); const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'phones-' + name + '.png'), Buffer.from(r.result.data, 'base64')); shots.push('phones-' + name + '.png  ' + what) }
  const mouse = (type, x, y, button = 'none', clickCount = 0, mods = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, modifiers: mods, buttons: button === 'left' ? 1 : 0 })
  const at = sel => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2 } })()`)
  const click = async (sel, count = 1, mods = 0) => { const p = await at(sel); if (!p) return false; await mouse('mouseMoved', p.x, p.y); for (let c = 1; c <= count; c++) { await mouse('mousePressed', p.x, p.y, 'left', c, mods); await mouse('mouseReleased', p.x, p.y, 'left', c, mods) } await nap(120); return true }
  const st = () => js('window.__files.state'), row = p => `#fileswin .fw-it[data-path="${p.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`
  const card = id => `#ap3d .ap.phone[data-device="${id.replace(/\\/g, '\\\\')}"]`
  const cardBtn = (id, k) => card(id) + ` .btn[data-k="${k}"]`
  const settled = () => until(`window.__files.state.moving === 0 && !document.querySelector('#fileswin .fw-say.wait:not([hidden])')`)
  const plug = (p, ev = 'added') => coreAsk({ do: 'phones.pretend', ev, device: p.id, name: p.name })
  const cardsOk = () => js(`(() => { const bad = [], bar = document.querySelector('#bar')?.getBoundingClientRect(); for (const c of document.querySelectorAll('#ap3d .ap')) { const r = c.getBoundingClientRect(); if (r.right > innerWidth - 4 || r.left < 4 || r.bottom > innerHeight - 4) bad.push('card off screen'); for (const b of c.querySelectorAll('.btn')) { const q = b.getBoundingClientRect(); if (b.scrollWidth > b.clientWidth + 1) bad.push('button text cut: ' + b.textContent); if (q.right > r.right || q.left < r.left) bad.push('button outside the card') } for (const t of c.querySelectorAll('b,small')) if (t.getBoundingClientRect().right > r.right + 1) bad.push('text outside: ' + t.textContent) } return bad.length ? bad.join('; ') : true })()`)
  const layoutOk = () => js(`(() => { const w = document.querySelector('#fileswin').getBoundingClientRect(), bad = []
    for (const b of document.querySelectorAll('#fileswin .fw-tools > *')) { const r = b.getBoundingClientRect(); if (r.width && r.right > w.right - 8) bad.push('tool cut off: ' + b.textContent) }
    for (const b of document.querySelectorAll('#fileswin .fw-side .fw-p')) { const r = b.getBoundingClientRect(); if (r.width && r.right > document.querySelector('#fileswin .fw-side').getBoundingClientRect().right + 1) bad.push('side cut off: ' + b.textContent) }
    for (const j of document.querySelectorAll('#fileswin .fw-job')) { const r = j.getBoundingClientRect(); if (r.right > w.right - 4) bad.push('job line cut off') }
    return bad.length ? bad.join('; ') : true })()`)

  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` }); await nap(1200); E.stdin.write('{"t":"hello"}\n')
  check('the desktop page loads', await until('!!window.__bar3d?.on && !!window.__files && !!window.__quick', 30000), logs.join('\n') + errs.slice(-500))
  await nap(2000)

  // ---- the Alongside edition: a phone plugged in says nothing (Explorer's AutoPlay is still there)
  await plug(PIXEL); await nap(500)
  check('in the Alongside edition a phone plugged in shows no card of ours', !(await js(`!!document.querySelector('#ap3d .ap.phone')`)))
  await plug(PIXEL, 'removed'); await nap(200)

  // ---- the whole-desktop edition: Files open at This PC, then the phone is plugged in
  await toPage({ t: 'shell', on: true }); await nap(600)
  await js(`document.body.classList.add('awake3d')`) /* the desktop is in use (not resting), so motion is on */
  await js(`window.__files.open('this-pc')`); await until(`window.__files.state.cur?.place === 'this-pc'`); await settled(); await nap(400)
  check('This PC has no phone yet', !(await js(`!!document.querySelector('#fileswin .fw-ic.dev')`)))
  /* when the card and the phone's row first exist on the page, and when they are first painted, on the same wall clock as this test */
  await js(`(() => { const W = window.__phT = {}; const now = () => performance.timeOrigin + performance.now(); new MutationObserver((l, o) => { if (!W.card && document.querySelector(${JSON.stringify(card(PIXEL.id))})) { W.card = now(); requestAnimationFrame(() => requestAnimationFrame(() => { W.cardPaint = now() })) } if (!W.row && document.querySelector(${JSON.stringify(row(PIXEL.path))})) { W.row = now(); requestAnimationFrame(() => requestAnimationFrame(() => { W.rowPaint = now() })) } if (W.card && W.row) o.disconnect() }).observe(document.body, { childList: true, subtree: true }) })()`)
  const t0 = performance.timeOrigin + performance.now(); await plug(PIXEL)
  await until(`!!(window.__phT.cardPaint && window.__phT.rowPaint)`, 5000); const W = await js('window.__phT')
  const tCard = W.card ? W.card - t0 : null, tRow = W.row ? W.row - t0 : null
  note(`plug-in (Windows' message, to the test core) to the card on the page: ${tCard?.toFixed(1)} ms (painted by ${(W.cardPaint - t0).toFixed(1)} ms); to the phone in This PC and down the side: ${tRow?.toFixed(1)} ms (painted by ${(W.rowPaint - t0).toFixed(1)} ms). The way there here: core -> test host -> DevTools -> page`)
  check('a card asks what should happen with it, at once (under 300 ms)', tCard != null && tCard < 300, tCard)
  check('the card: its name, Import photos, Open in Files, Nothing', await js(`(() => { const c = document.querySelector(${JSON.stringify(card(PIXEL.id))}); return /Pixel 8 is plugged in/.test(c.textContent) && ['import', 'files', 'nothing'].every(k => c.querySelector('.btn[data-k="' + k + '"]')) && c.querySelector('.btn.main').dataset.k === 'import' })()`))
  check('it slides in with weight and the phone in it is set down (springs running)', await js(`(() => { const c = document.querySelector(${JSON.stringify(card(PIXEL.id))}); return c.getAnimations().length > 0 || c.querySelector('.qi').getAnimations().length > 0 })()`))
  check('the phone shows in This PC at once, with Drives and devices, a phone\'s picture, no wait for Windows', tRow != null && tRow < 400 && await js(`!!document.querySelector(${JSON.stringify(row(PIXEL.path))} + ' .fw-ic.dev.phone') && !!document.querySelector(${JSON.stringify(row(PIXEL.path))}).closest('.fw-group.drives')`), tRow)
  check('and down the side, under Phones and cameras, at once', await until(`[...document.querySelectorAll('#fileswin .fw-side h4')].some(h => h.textContent === 'Phones and cameras') && [...document.querySelectorAll('#fileswin .fw-side .fw-p')].some(b => b.dataset.key === ${JSON.stringify(PIXEL.path)})`, 400))
  check('the card sits clear of the screen\'s edges, nothing cut off', await cardsOk(), await cardsOk())
  await settled(); await shot('plugged-in', 'A phone plugged in: its card (Import photos, Open in Files, Nothing) and the phone under This PC at once', 700)
  await toPage({ t: 'shell.ev', ev: 'phone.ready', data: { id: PIXEL.id, storages: [], locked: true } })
  check('a locked phone (no storage yet): the card says how to let the PC in', await until(`/Unlock it and pick File transfer/.test(document.querySelector(${JSON.stringify(card(PIXEL.id))}).textContent)`, 2000))
  check('still nothing cut off', await cardsOk(), await cardsOk()); await shot('locked', 'A locked phone: "Unlock it and pick File transfer on its screen"')
  await toPage({ t: 'shell.ev', ev: 'phone.ready', data: { id: PIXEL.id, storages: ['Internal shared storage'], locked: false } })
  check('unlocked: the words go back', await until(`/by the day they were taken/.test(document.querySelector(${JSON.stringify(card(PIXEL.id))}).textContent)`, 2000))

  // ---- Open in Files: browsing the phone
  await click(cardBtn(PIXEL.id, 'files'))
  check('Open in Files opens the phone in Files', await until(`window.__files.state.cur?.path === ${JSON.stringify(PIXEL.path)} && window.__files.state.cur?.kind === 'device'`), JSON.stringify(await st()))
  check('and the card goes', await until(`!document.querySelector(${JSON.stringify(card(PIXEL.id))})`, 2000))
  await settled(); check('the phone shows its storage', await until(`[...document.querySelectorAll('#fileswin .fw-it .fw-n')].map(n => n.textContent).includes('Internal shared storage')`))
  check('its address goes This PC › Pixel 8', await js(`[...document.querySelectorAll('#fileswin .fw-crumb')].map(x => x.textContent).join(' › ') === 'This PC › Pixel 8'`), await js(`[...document.querySelectorAll('#fileswin .fw-crumb')].map(x => x.textContent).join(' › ')`))
  await click(row(PIXEL.path + '\\Internal shared storage'), 2); await until(`window.__files.state.cur?.path === ${JSON.stringify(PIXEL.path + '\\Internal shared storage')}`); await settled()
  check('into its storage: DCIM, Pictures, Download, Music, Android', await until(`['DCIM', 'Pictures', 'Download', 'Music', 'Android'].every(n => [...document.querySelectorAll('#fileswin .fw-it .fw-n')].map(x => x.textContent).includes(n))`))
  const CAM = PIXEL.path + '\\Internal shared storage\\DCIM\\Camera'
  await js(`window.__files.go({ path: ${JSON.stringify(CAM)} })`); await until(`window.__files.state.cur?.path === ${JSON.stringify(CAM)}`); await settled()
  check('its Camera folder: the 25 photos and videos, with their pictures', (await st()).cur.n === 25 && await until(`[...document.querySelectorAll('#fileswin .fw-ic')].filter(i => i.classList.contains('pic')).length >= 8`, 8000), (await st()).cur.n)
  check('the address: This PC › Pixel 8 › Internal shared storage › DCIM › Camera', await js(`[...document.querySelectorAll('#fileswin .fw-crumb')].map(x => x.textContent).join(' › ') === 'This PC › Pixel 8 › Internal shared storage › DCIM › Camera'`))
  check('the tools on a phone: Open, Copy, Import photos', await js(`(() => { const t = [...document.querySelectorAll('#fileswin .fw-tools button')].map(b => b.textContent); return t.includes('Open') && t.includes('Copy') && t.includes('Import photos') && !t.includes('Delete') })()`), await js(`[...document.querySelectorAll('#fileswin .fw-tools button')].map(b => b.textContent).join()`))
  check('a phone\'s folder: nothing cut off', await layoutOk(), await layoutOk()); await shot('browse', 'A phone\'s Camera folder in Files: its photos with their pictures, Import photos in the tools')

  // ---- pick two and import them
  const names = await js(`window.__files.state.cur && [...document.querySelectorAll('#fileswin .fw-it')].slice(0, 2).map(e => e.dataset.path)`)
  await click(row(names[0])); await click(row(names[1]), 1, 2 /* Ctrl */)
  check('with two picked the tool says Import picked', await until(`[...document.querySelectorAll('#fileswin .fw-tools button')].some(b => b.textContent === 'Import picked')`, 2000))
  await click('#fileswin .fw-tools button[aria-label="Import picked"]')
  check('an import line shows at the bottom and ends saying where they went', await until(`/Imported 2 into Pictures › From Pixel 8/.test(document.querySelector('#fileswin .fw-jobs')?.textContent ?? '')`, 10000), await js(`document.querySelector('#fileswin .fw-jobs')?.textContent`))
  const got2 = fs.existsSync(path.join(PICS, 'From Pixel 8')) ? fs.readdirSync(path.join(PICS, 'From Pixel 8'), { recursive: true }).filter(f => f.endsWith('.jpg')) : []
  check('the two picked are in Pictures › From Pixel 8, in the folder of the day each was taken', got2.length === 2 && got2.every(f => /^2026-12-2\d\\PXL_/.test(f)), got2)
  await shot('import-picked', 'Import picked: the line at the bottom says how many came and where', 100)
  // ---- then the whole phone from the tool
  await js(`window.__files.go({ path: ${JSON.stringify(PIXEL.path)} })`); await until(`window.__files.state.cur?.path === ${JSON.stringify(PIXEL.path)}`); await settled()
  await click('#fileswin .fw-tools button[aria-label="Import photos"]')
  check('Import photos on the phone brings the other 24: only what is new (the 2 already there are left out)', await until(`/Imported 24 into Pictures › From Pixel 8 \\(\\d+ days\\), 2 there already/.test(document.querySelector('#fileswin .fw-jobs')?.textContent ?? '')`, 15000), await js(`document.querySelector('#fileswin .fw-jobs')?.textContent`))
  const days = fs.readdirSync(path.join(PICS, 'From Pixel 8')); check('by day: a folder for each day the photos were taken (Dec 20-25 and the screenshot on the 28th)', ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-28'].every(d => days.includes(d)) && !days.some(d => d.startsWith('2027')), days)
  check('the PDF in Download is not a photo: left on the phone', !fs.readdirSync(path.join(PICS, 'From Pixel 8'), { recursive: true }).some(f => f.endsWith('.pdf')))
  check('Files: nothing cut off with the import line', await layoutOk(), await layoutOk()); await shot('import-all', 'Import photos on the whole phone: 25 more, by day, the 2 there already left out', 100)

  // ---- copy off: Copy on the phone, Paste in a folder on the PC (Windows' own copy, with its progress)
  await js(`window.__files.go({ path: ${JSON.stringify(CAM)} })`); await until(`window.__files.state.cur?.path === ${JSON.stringify(CAM)}`); await settled()
  await click(row(names[0])); await click(row(names[1]), 1, 2); await click('#fileswin .fw-tools button[aria-label="Copy"]')
  await js(`window.__files.go({ path: ${JSON.stringify(T('to'))} })`); await until(`window.__files.state.cur?.path === ${JSON.stringify(T('to'))}`); await settled()
  await click('#fileswin .fw-tools button[aria-label="Paste"]')
  check('Copy on the phone, Paste on the PC: the two arrive, by Windows\' own copy', await until(`document.querySelectorAll('#fileswin .fw-it').length === 2`, 10000) && fs.readdirSync(T('to')).length === 2, fs.readdirSync(T('to')))
  check('and the bytes are the phone\'s', fs.readFileSync(path.join(T('to'), path.basename(names[0]))).equals(fs.readFileSync(toReal(names[0]))))

  // ---- unplugged while you look through it
  await js(`window.__files.go({ path: ${JSON.stringify(CAM)} })`); await until(`window.__files.state.cur?.path === ${JSON.stringify(CAM)}`); await settled()
  await plug(PIXEL, 'removed')
  check('unplugged while you look through it: Files goes back to This PC and says so', await until(`window.__files.state.cur?.place === 'this-pc' && /Pixel 8 was unplugged/.test(document.querySelector('#toast')?.textContent ?? '')`, 4000), JSON.stringify(await st()))
  check('and the phone is gone from This PC and the side', await until(`!document.querySelector(${JSON.stringify(row(PIXEL.path))}) && ![...document.querySelectorAll('#fileswin .fw-side .fw-p')].some(b => b.dataset.key === ${JSON.stringify(PIXEL.path)})`, 4000))

  // ---- a camera: its card imports everything, with progress that has weight
  await plug(CANON); await until(`!!document.querySelector(${JSON.stringify(card(CANON.id))})`, 3000)
  check('a camera gets a camera\'s card', await js(`/Canon EOS R6 is plugged in/.test(document.querySelector(${JSON.stringify(card(CANON.id))}).textContent) && /Camera ·/.test(document.querySelector(${JSON.stringify(card(CANON.id))}).textContent)`))
  check('and it shows in This PC as a camera', await until(`!!document.querySelector(${JSON.stringify(row(CANON.path))} + ' .fw-ic.dev.camera')`, 3000))
  await nap(700); await shot('camera-card', 'A camera plugged in: its card and its place in This PC')
  await click(cardBtn(CANON.id, 'import'))
  check('Import photos on the card: it looks, then copies, counting', await until(`/ of 260/.test(document.querySelector(${JSON.stringify(card(CANON.id))})?.textContent ?? '')`, 15000), await js(`document.querySelector(${JSON.stringify(card(CANON.id))})?.textContent`))
  const fills = [], gaps = []; for (let i = 0; i < 12; i++) { const [f, said] = await js(`[parseFloat(document.querySelector(${JSON.stringify(card(CANON.id))} + ' .apbar i')?.style.width) || 0, document.querySelector(${JSON.stringify(card(CANON.id))} + ' .apnow')?.textContent ?? '']`); fills.push(f); const m = said.match(/([\d.]+) MB of ([\d.]+) MB/); if (m) gaps.push(+m[1] / +m[2] * 100 - f); await nap(40) }
  if (process.env.DEBUG) note('fill behind the real amount by: ' + gaps.map(g => g.toFixed(1)).join(', '))
  check('the bar keeps up with the real amount (never more than a few percent behind once moving)', gaps.length > 4 && gaps.slice(3).every(g => g < 8), gaps.map(g => g.toFixed(1)).join())
  check('its bar is there to see (a real height and width on the card)', await js(`(() => { const b = document.querySelector(${JSON.stringify(card(CANON.id))} + ' .apbar')?.getBoundingClientRect(); return !!b && b.height >= 4 && b.width > 200 })()`))
  check('its bar fills smoothly and only forward (a spring chasing the real amount)', fills.some(x => x > 0) && fills.every((x, i) => !i || x >= fills[i - 1] - .5), fills.join())
  check('the card while it imports: nothing cut off', await cardsOk(), await cardsOk())
  if (SHOTS) { const frames = []; const c = await js(`(() => { const r = document.querySelector(${JSON.stringify(card(CANON.id))}).getBoundingClientRect(); return { x: r.left - 10, y: r.top - 10, width: r.width + 20, height: r.height + 20 } })()`); for (let i = 0; i < 6; i++) { const r = await cdp('Page.captureScreenshot', { format: 'png', clip: { ...c, scale: 1 } }); frames.push(r.result.data); await nap(90) } frames.forEach((f, i) => fs.writeFileSync(path.join(SHOTS, `phones-importing-${i + 1}.png`), Buffer.from(f, 'base64'))); shots.push('phones-importing-1..6.png  The camera\'s card importing, frame by frame: the count, the size, the file, the bar filling') }
  check('done: how many came, into which folder, over how many days', await until(`/Imported 260 photos and videos from Canon EOS R6/.test(document.querySelector(${JSON.stringify(card(CANON.id))})?.textContent ?? '') && /Into Pictures › From Canon EOS R6, in 56 days/.test(document.querySelector(${JSON.stringify(card(CANON.id))})?.textContent ?? '')`, 60000), await js(`document.querySelector(${JSON.stringify(card(CANON.id))})?.textContent`))
  check('with Open in Files and OK', await js(`!!document.querySelector(${JSON.stringify(cardBtn(CANON.id, 'see'))}) && !!document.querySelector(${JSON.stringify(cardBtn(CANON.id, 'ok'))})`))
  check('the finished card: nothing cut off', await cardsOk(), await cardsOk()); await shot('camera-done', 'The camera\'s import finished: 260 into Pictures › From Canon EOS R6, in 56 days')
  await click(cardBtn(CANON.id, 'see'))
  check('Open in Files there opens the new folder', await until(`window.__files.state.cur?.path === ${JSON.stringify(path.join(PICS, 'From Canon EOS R6'))}`, 4000))
  check('with a folder for each day', await until(`window.__files.state.cur?.n === 56`, 4000), (await st()).cur?.n)

  // ---- a card for a phone that is unplugged before anyone answers falls away
  await plug(PIXEL); await until(`!!document.querySelector(${JSON.stringify(card(PIXEL.id))})`, 3000); await nap(700)
  await plug(PIXEL, 'removed'); await nap(60)
  check('unplugged before it is answered: its card falls away (it is leaving, with motion)', await js(`(() => { const c = document.querySelector(${JSON.stringify(card(PIXEL.id))}); return !c || c.getAnimations().length > 0 })()`))
  check('and is gone', await until(`!document.querySelector(${JSON.stringify(card(PIXEL.id))})`, 2000))
  await js(`window.__files.open('this-pc')`); await until(`window.__files.state.cur?.place === 'this-pc' && !!document.querySelector(${JSON.stringify(row(CANON.path))})`, 4000); await settled()
  await plug(CANON, 'removed'); await nap(60)
  check('a camera unplugged from This PC sinks and fades where it stood, then the rest close up', await js(`(() => { const r = document.querySelector(${JSON.stringify(row(CANON.path))}); return !!r && r.getAnimations().length > 0 })()`))
  check('and is gone', await until(`!document.querySelector(${JSON.stringify(row(CANON.path))})`, 3000))

  // ---- Less motion: cards simply show and go
  await js(`(() => { if (window.__ws?.prefs) window.__ws.prefs.calm = true; document.body.classList.add('lessmotion') })()`) /* the setting itself, as Settings sets it (so the page's own refresh of its classes keeps it) */
  await plug(PIXEL); await until(`!!document.querySelector(${JSON.stringify(card(PIXEL.id))})`, 3000); await nap(80)
  check('Less motion: the card simply shows (nothing slides, springs or nods)', await js(`(() => { const c = document.querySelector(${JSON.stringify(card(PIXEL.id))}); return c.getAnimations({ subtree: true }).length === 0 && getComputedStyle(c).opacity === '1' })()`), await js(`JSON.stringify(document.querySelector(${JSON.stringify(card(PIXEL.id))}).getAnimations({ subtree: true }).map(a => (a.animationName || a.transitionProperty || a.id || 'anim') + '@' + a.effect?.target?.className + ' ' + a.playState)) + ' calm=' + document.body.className`))
  await shot('less-motion', 'Less motion: the same card, shown without movement', 100)
  await click(cardBtn(PIXEL.id, 'import')); await nap(40)
  check('Less motion: even while it looks for photos the bar is still (no running light)', await js(`(() => { const i = document.querySelector(${JSON.stringify(card(PIXEL.id))} + ' .apbar i'); return !i || i.getAnimations().length === 0 })()`), await js(`JSON.stringify(document.querySelector(${JSON.stringify(card(PIXEL.id))} + ' .apbar i')?.getAnimations().map(a => a.animationName || a.transitionProperty || 'anim'))`))
  await until(`/already in Pictures/.test(document.querySelector(${JSON.stringify(card(PIXEL.id))})?.textContent ?? '')`, 10000)
  check('importing a phone whose photos are all in already says so plainly', /Everything on Pixel 8 was already in Pictures/.test(await js(`document.querySelector(${JSON.stringify(card(PIXEL.id))})?.textContent`)), await js(`document.querySelector(${JSON.stringify(card(PIXEL.id))})?.textContent`))
  await plug(PIXEL, 'removed'); await nap(100)
  await js(`(() => { if (window.__ws?.prefs) window.__ws.prefs.calm = false; document.body.classList.remove('lessmotion') })()`)
  const other = logs.filter(l => /\/games\/look\.js/.test(l)), ours = logs.filter(l => !other.includes(l)) /* the game screen's own page (not part of this) has a mistake of its own, from the Grok restore: told, not counted */
  if (other.length) note('not ours, seen on the page: ' + [...new Set(other)].join(' | '))
  check('page errors: none', !ours.length, ours.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch { } try { core.kill() } catch { } E.stdin.end(); web.close(); await nap(900); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { } }
if (shots.length) console.log('\nshots (in shots\\):\n  ' + shots.join('\n  '))
check('the temp folder is gone at the end', !fs.existsSync(tmp))
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
