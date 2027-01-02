// The free Spotify pill dragged hard (island.js dragPill, island-drag.js grab/carry/follow/docks, pill.js place): 30+ drags in a row on the
// bar's own page, headless Edge with the real engine (temp data), the same stand-in host as shell-island-page-test.mjs. Fast and slow, flicks
// just past the threshold, grabbed again mid-landing, while it is open or growing, near the edges and corners, a long hold, a song change
// mid-drag, pointercancel, a lost release, into the notch and out, onto the bar and off, let go near its place beside the bar (it glides in).
// After each: one pill, no ghosts, upright, where it was let go, on the screen and clickable, the zone back, no classes, lights or window
// listeners left over, no errors, no click from a drag; a click still clicks, its buttons still work; where it can go lights up while carried.
//   node tests/pill-drag-stress-test.mjs
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots', 'island') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pill-drag-'))), data = path.join(tmp, 'data')
for (const d of [data, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local'), path.join(tmp, 'home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: path.join(tmp, 'home') }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const toEngine = []; const engine = m => { toEngine.push(m); E.stdin.write(JSON.stringify(m) + '\n') }
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), cdpEars = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of cdpEars) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })
const BASE = () => `http://127.0.0.1:${web.address().port}`

// ---- the stand-in host: Workstation.cs's rules for the main page and its bar's page
const SHARED = l => !/^\{"t":"(shell\.re|bar\.|prefs\.sync|bgfile|folder)/.test(l) /* Workstation.cs Shared() */
const pages = {}, deskAsked = [], barAsked = [], zones = [], logs = []; let raised = 0, linked = true
async function page(name) {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank', newWindow: true }) /* a window each, so every page draws (a tab behind another would not run its animation frames) */, { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const own = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const P = pages[name] = { S, cdp, js, own, targetId }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  return P
}
const toDesk = m => pages.desk?.own(m), toBar = m => pages.bar?.own(m)
const say = m => { const l = JSON.stringify(m); toDesk(m); if (SHARED(l)) toBar(m) } /* the host (or the engine) to the main page: its bar's page hears it too */
const prefsSync = s => { const m = JSON.parse(s); return m.t === 'prefs' ? { t: 'prefs.sync', prefs: m.prefs } : null }
cdpEars.add(m => {
  const who = Object.keys(pages).find(k => pages[k].S === m.sessionId); if (!who) return
  if (m.method === 'Runtime.exceptionThrown') logs.push(who + ': ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text))
  if (m.method !== 'Runtime.bindingCalled' || m.params.name !== 'wsOut') return
  const s = m.params.payload
  if (s[0] === 'E') { const q = JSON.parse(s.slice(1)); engine(q); const p = prefsSync(s.slice(1)); if (p) (who === 'bar' ? toDesk : toBar)(p); return }
  const q = JSON.parse(s.slice(1))
  if (who === 'desk') {
    deskAsked.push(q)
    if (q.t === 'ready') { say({ t: 'covered', on: false }); say({ t: 'shell', on: linked, device: '\\\\.\\DISPLAY1', barwin: true }); engine({ t: 'hello' }) }
    else if (q.t === 'bar.relay') toBar(q); else if (q.t === 'bar.type') { toBar(q); raised++ } else if (q.t === 'show') { say({ t: 'show', part: q.part }) }
  } else if (who === 'bar') {
    if (q.t === 'ready') { toBar({ t: 'covered', on: false }); toBar({ t: 'shell', on: linked, device: '\\\\.\\DISPLAY1', barwin: true }); engine({ t: 'hello' }); return }
    if (q.t === 'bar.zone') { zones.push(q); return }
    barAsked.push(q)
    if (q.t === 'bar.relay') toDesk(q); else if (q.t === 'show') say({ t: 'show', part: q.part })
  }
})
readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } say(m) })

try {
  const desk = await page('desk'), bar = await page('bar'), comp = await page('comp')
  const until = async (P, f, ms = 30000) => { for (let i = 0; i < ms / 150; i++) { const v = await P.js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  await desk.cdp('Page.navigate', { url: BASE() + '/jarvis/index.html' }); await bar.cdp('Page.navigate', { url: BASE() + '/jarvis/index.html?s=0&n=1&bar=1' })
  await bar.cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
  check('the bar\'s page loads, with the 3D bar on', await until(bar, 'window.__bar3d?.on && window.__ws?.up && window.__barwin && window.__island', 40000), logs.join('\n') + errs.slice(-500))
  await until(desk, 'window.__bar3d?.on && window.__ws?.up', 40000); await nap(2000)
  const asks = what => barAsked.filter(q => q.t === 'shell.do' && q.do === what)
  const answer = (what, data) => { for (const q of asks(what).filter(q => !q.answered)) { q.answered = true; toBar({ t: 'shell.re', id: q.id, ok: true, data }) } }
  const ev = (e, d) => say({ t: 'shell.ev', ev: e, data: d })
  answer('windows', []); answer('tray', [])
  const mouse = (type, x, y, button = 'none', clickCount = 0) => bar.cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'left' ? 1 : 0 })
  const zone = async () => { await nap(120); return zones.at(-1) ?? { rects: [] } }
  const covers = (z, b) => !!b && z.rects.some(r => r[0] <= b[0] + 1 && r[1] <= b[1] + 1 && r[2] >= b[2] - 1 && r[3] >= b[3] - 1)
  const view = () => bar.js(`document.querySelector('#island').dataset.view || ''`)
  const bgBox = () => bar.js(`(() => { const b = document.querySelector('#island .ibg').getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) })()`)
  const center = sel => bar.js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  const discTop = () => bar.js(`(() => { const d = document.querySelector('#discordpill'); return d.hidden ? null : Math.round(parseFloat(d.style.top)) })()`)
  const SHOTS = null
  const on = { t: 'prefs.sync', prefs: { island: true } }; toBar(on); toDesk(on)
  await until(bar, `!document.querySelector('#island').hidden`, 5000); await nap(300)
  say({ t: 'media', on: true, playing: true, title: 'Slow Bloom', artist: 'Mochi & the Rain', pos: 42, dur: 180, app: 'spotify' }); await nap(800)
  const all = ['spotify', 'discord', 'wifi', 'vol', 'time'], setP = async p => { engine({ t: 'prefs', prefs: p }); toBar({ t: 'prefs.sync', prefs: p }); await nap(700) }
  await setP({ islandShow: all.filter(x => x !== 'spotify'), pillDock: [], islandDiscordOff: true, pillFree: { spotify: { x: .5, y: .5 } } })
  check('the Spotify pill is free on the screen', await until(bar, `!!document.querySelector('#pill.free:not(.gone)')`, 5000))
  /* the page watched: window listeners for the hand (added minus removed), clicks reaching the card */
  await bar.js(`(() => { const T = new Set(['pointermove', 'pointerup', 'pointercancel']), L = window.__L = { n: 0, clicks: 0 }, a = EventTarget.prototype.addEventListener, r = EventTarget.prototype.removeEventListener
    const key = (t, o) => t + '|' + !!(o === true || o?.capture)
    EventTarget.prototype.addEventListener = function (t, f, o) { if (this === window && T.has(t) && f) { const s = f.__k ??= new Set(), k = key(t, o); if (!s.has(k)) { s.add(k); L.n++ } } return a.call(this, t, f, o) }
    EventTarget.prototype.removeEventListener = function (t, f, o) { if (this === window && T.has(t) && f?.__k?.delete(key(t, o))) L.n--; return r.call(this, t, f, o) }
    document.querySelector('#pill .pcard').addEventListener('click', () => L.clicks++); return 1 })()`)
  const base = await bar.js('window.__L.n')
  const W = 1920, H = 1080
  const st = () => bar.js(`(() => { const p = document.querySelector('#pill'), c = p?.querySelector('.pcard'), r = c?.getBoundingClientRect(), m = p ? new DOMMatrix(getComputedStyle(p).transform) : null
    const hit = r && document.elementFromPoint(Math.min(${W - 2}, Math.max(1, r.right - 30)), Math.min(${H - 2}, Math.max(1, r.top + r.height / 2)))
    return { pills: document.querySelectorAll('#pill').length + document.querySelectorAll('.pcard').length, ghosts: document.querySelectorAll('.ighost').length, cls: p?.className || '', tear: document.querySelector('#island').classList.contains('tearing'),
      rest: m ? [m.m41 - 134, m.m42] : null, card: r ? [r.left, r.top, r.right, r.bottom] : null, clickable: !!hit && p.contains(hit), L: window.__L.n, clicks: window.__L.clicks, size: window.__pill.state.size, rot: c.style.rotate,
      lights: document.querySelectorAll('.idock').length, lit: document.querySelectorAll('.idock.on').length } })()`)
  const clampR = ([x, y]) => [Math.max(142, Math.min(W - 142, x)), Math.max(33, Math.min(H - 33, y))]
  /* a point on the card to take it by (not one of its buttons) */
  const grip = () => bar.js(`(() => { const p = document.querySelector('#pill'), r = p.querySelector('.pcard').getBoundingClientRect(); for (const fy of [.5, .3, .7]) for (const fx of [.5, .4, .6, .3, .7, .2, .8]) { const x = r.left + r.width * fx, y = r.top + r.height * fy, n = document.elementFromPoint(x, y); if (n && p.contains(n) && !n.closest('input,button,[role=slider],.seek,.sseek')) return [Math.round(x), Math.round(y)] } return null })()`)
  const probs = []; let drags = 0, clicks0 = 0
  const after = async (name, want, o = {}) => { await nap(o.wait ?? 700); const s = await st(), z = zones.at(-1) ?? { rects: [] }, p = []
    if (s.pills !== 2) p.push('pills ' + s.pills); if (s.ghosts) p.push('ghosts ' + s.ghosts); if (/dragging|landing/.test(s.cls)) p.push('classes ' + s.cls); if (s.tear) p.push('tearing')
    if (s.L !== base) p.push('listeners ' + (s.L - base)); if (z.rects.some(r => r[0] <= 0 && r[1] <= 0 && r[2] >= W && r[3] >= H)) p.push('zone full screen'); if (s.rot) p.push('tilted ' + s.rot); if (s.lights) p.push('lights left ' + s.lights)
    if (!o.gone) { if (!/free/.test(s.cls) && !o.docked) p.push('not free'); if (!s.card || s.card[0] < -1 || s.card[1] < -1 || s.card[2] > W + 1 || s.card[3] > H + 1) p.push('off screen ' + JSON.stringify(s.card)); if (!s.clickable) p.push('not clickable')
      if (want) { const w = clampR(want); if (Math.hypot(s.rest[0] - w[0], s.rest[1] - w[1]) > 3) p.push('at ' + s.rest.map(Math.round) + ' not ' + w.map(Math.round)) } }
    if (s.clicks !== clicks0) p.push('clicks ' + s.clicks + ' not ' + clicks0)
    if (logs.length) p.push('errors ' + logs.splice(0).join(' | ').slice(0, 300))
    if (p.length) probs.push(name + ': ' + p.join(', ')); return s }
  /* one drag: from the grip to `to`, in `steps` moves `gap` ms apart; returns where its resting centre should be */
  const drag = async (to, { steps = 14, gap = 16, release = true, mid, from } = {}) => { const s0 = await st(), g = from || await grip(); if (!g) { probs.push('no grip point'); return null } drags++
    await mouse('mouseMoved', g[0], g[1]); await mouse('mousePressed', g[0], g[1], 'left', 1)
    for (let i = 1; i <= steps; i++) { await mouse('mouseMoved', g[0] + (to[0] - g[0]) * i / steps, g[1] + (to[1] - g[1]) * i / steps, 'left'); if (mid && i === Math.ceil(steps / 2)) await mid(); if (gap) await nap(gap) }
    if (release) await mouse('mouseReleased', to[0], to[1], 'left', 1)
    return [s0.rest[0] + to[0] - g[0], s0.rest[1] + to[1] - g[1]] }
  const away = () => mouse('mouseMoved', 60, 700)
  const P = [[500, 400], [1400, 300], [900, 650], [300, 750], [1600, 700], [700, 250], [1200, 800], [400, 500], [1500, 500], [1000, 420]]
  /* 1: ten ordinary drags; the first one looks at the lights while carried */
  for (const [i, t] of P.entries()) { let lit = null; const w = await drag(t, i ? {} : { mid: async () => { await nap(300); lit = await bar.js(`[...document.querySelectorAll('.idock.on')].map(n => n.className.split(' ')[1]).sort().join(',')`) } })
    if (!i) check('carried, every place it can go lights up: the notch, its place beside the bar, the bar', lit === 'idock-bar,idock-island,idock-spot', lit)
    const s = await after('plain ' + i, w); if (!i) check('let go, the lights go out', !s.lights, s.lights) }
  /* 2: five fast ones (three moves, no wait) */
  for (const [i, t] of P.slice(0, 5).entries()) { const w = await drag([t[0] + 40, t[1] + 30], { steps: 3, gap: 0 }); await after('fast ' + i, w) }
  /* 3: five flicks, just past the threshold, let go at once */
  for (let i = 0; i < 5; i++) { const g = await grip(), t = [g[0] + (i % 2 ? 8 : -8), g[1] + 3]; const w = await drag(t, { steps: 1, gap: 0, from: g }); await after('flick ' + i, w, { wait: 500 }) }
  /* 4: let go and taken again at once, mid-landing (squash still running), four times in a row */
  { let w; for (const t of P.slice(5, 9)) { w = await drag(t, { steps: 6, gap: 8 }); await nap(30) } await after('mid-landing x4', w) }
  /* 5: while open (medium) and while growing into it */
  for (let i = 0; i < 3; i++) { await bar.js(`window.__pill.hover(true); 1`); await nap(i === 0 ? 700 : i === 1 ? 60 : 0); const w = await drag(P[i + 2]); await after('open/growing ' + i, w); await bar.js(`window.__pill.hover(false); 1`); await away(); await nap(500) }
  /* 6: edges and corners (kept whole on the screen) */
  for (const [i, t] of [[4, 700], [1916, 800], [2, 300], [1917, 560], [1915, 4], [5, 6]].entries()) { const w = await drag(t); await after('edge ' + i, w) }
  /* 7: a slow drag held still for a second mid-way: it stays under the hand */
  { let held = null; const w = await drag([800, 450], { steps: 10, gap: 30, mid: async () => { const a = await st(); await nap(1100); const b = await st(); held = [a.rest, b.rest] } })
    if (held && Math.hypot(held[0][0] - held[1][0], held[0][1] - held[1][1]) > 2) probs.push('held still: it moved from ' + held[0].map(Math.round) + ' to ' + held[1].map(Math.round))
    await after('slow hold', w) }
  /* 8: a song change mid-drag (the pill repainted) */
  { const w = await drag([1300, 600], { mid: async () => { say({ t: 'media', on: true, playing: true, title: 'Paper Moon', artist: 'Someone Else', pos: 3, dur: 200, app: 'spotify' }); await nap(120) } }); await after('song change', w) }
  /* 9: pointercancel mid-drag (at 0,0, as the system sends it): it stays where the hand last had it, free */
  { const w = await drag([700, 700], { release: false }); await bar.js(`window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, clientX: 0, clientY: 0 })); window.__eat = e => e.stopImmediatePropagation(); window.addEventListener('click', window.__eat, true); 1`); await mouse('mouseReleased', 700, 700, 'left', 1); await bar.js(`window.removeEventListener('click', window.__eat, true); 1`) /* after a cancel the browser sends no click */; await after('pointercancel', w) }
  /* 10: the release lost (let go where this window could not hear it): the next move with no button lands it, upright, where the hand was */
  { await bar.js(`window.__eat = e => e.stopImmediatePropagation(); window.addEventListener('pointerup', window.__eat, true); window.addEventListener('click', window.__eat, true); 1`)
    const w = await drag([1100, 350]); await bar.js(`window.removeEventListener('pointerup', window.__eat, true); setTimeout(() => window.removeEventListener('click', window.__eat, true), 50); 1`); await mouse('mouseMoved', 1300, 900); await after('lost release, then a move', w)
    /* and lost with no move after: the next press ends it first */
    await bar.js(`window.addEventListener('pointerup', window.__eat, true); window.addEventListener('click', window.__eat, true); 1`); const w2 = await drag([600, 600]); await bar.js(`window.removeEventListener('pointerup', window.__eat, true); setTimeout(() => window.removeEventListener('click', window.__eat, true), 50); 1`)
    const w3 = await drag([900, 300], { from: [600 + (await grip())[0] - 600, (await grip())[1]] }); await after('lost release, then a new drag', w3) }
  /* 11: a click is still a click (it opens), and no drag ever gave one */
  { await away(); await bar.js(`window.__pill.hover(false); 1`); await nap(600); const g = await grip(); await mouse('mouseMoved', g[0], g[1]); await mouse('mousePressed', g[0], g[1], 'left', 1); await mouse('mouseReleased', g[0], g[1], 'left', 1); await nap(400)
    const s = await st(); check('a plain click on the pill still clicks (it opens)', s.clicks === clicks0 + 1 && s.size === 'medium', JSON.stringify(s)); clicks0 = s.clicks }
  /* 12: its controls still work */
  { const n0 = toEngine.length, nb = await bar.js(`(() => { const b = [...document.querySelectorAll('#pill .pb.next')].find(b => b.getBoundingClientRect().width); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
    if (nb) { await mouse('mouseMoved', nb[0], nb[1]); await mouse('mousePressed', nb[0], nb[1], 'left', 1); await mouse('mouseReleased', nb[0], nb[1], 'left', 1); await nap(300) }
    check('after all that its buttons still work (Next asked)', toEngine.slice(n0).some(m => m.t === 'media.do' && m.what === 'next'), JSON.stringify(toEngine.slice(n0))); await away(); await bar.js(`window.__pill.hover(false); 1`); await nap(3500) }
  /* 13: let go near its place beside the bar: it glides in (not free), with a spring */
  { const sp = await bar.js(`window.__pill.spot()`), s0 = await st(), g = await grip(), to = [g[0] + sp.x - s0.rest[0] + 50, g[1] + sp.y - s0.rest[1] - 40]
    await drag(to); await nap(60); const mid = await bar.js(`document.querySelector('#pill .pcard').getAnimations().length`); const s = await after('near its place', null, { docked: true })
    check('let go near its place beside the bar, it glides into it (a spring and squash), no longer free', mid > 0 && !/free/.test(s.cls) && Math.hypot(s.rest[0] - sp.x, s.rest[1] - sp.y) < 3, JSON.stringify([sp, s.rest, mid, s.cls])) }
  /* 14: into the notch, out of it onto the screen (and once with its release lost), onto the bar, off the bar again */
  { await drag(await center('#island .irow')); await after('into the notch', null, { gone: true, wait: 900 })
    check('dropped on the island it goes into the notch', await bar.js(`!!document.querySelector('#island .inow') && !document.querySelector('#pill.free')`))
    const pull = async (to, lose) => { await away(); await nap(400); const sel = await bar.js(`(() => { const t = document.querySelector('#island .ttab[data-tab=music]'); return t && t.getBoundingClientRect().width ? '#island .ttab[data-tab=music]' : '#island .inow' })()`) /* the island opened: the Music tab is Spotify's handle */, c = await center(sel); const at = await bar.js(`(() => { const n = document.elementFromPoint(${c[0]}, ${c[1]}); return (n?.className || n?.tagName) + ': ' + !!n?.closest(${JSON.stringify(sel.split(' ')[1])}) })()`); if (!/true/.test(at)) probs.push('the notch song is not under the hand: ' + at); drags++; if (lose) await bar.js(`window.addEventListener('pointerup', window.__eat, true); window.addEventListener('click', window.__eat, true); 1`)
      await mouse('mouseMoved', c[0], c[1]); await mouse('mousePressed', c[0], c[1], 'left', 1); for (let i = 1; i <= 20; i++) { await mouse('mouseMoved', c[0] + (to[0] - c[0]) * i / 20, c[1] + (to[1] - c[1]) * i / 20, 'left'); await nap(16) } await mouse('mouseReleased', to[0], to[1], 'left', 1)
      if (lose) { await bar.js(`window.removeEventListener('pointerup', window.__eat, true); setTimeout(() => window.removeEventListener('click', window.__eat, true), 50); 1`); await mouse('mouseMoved', 300, 900) } }
    await pull([1100, 720]); await after('out of the notch', null, { wait: 1000 })
    await drag(await center('#island .irow')); await after('into the notch again', null, { gone: true, wait: 900 })
    await pull([700, 760], true); await after('out of the notch, release lost', null, { wait: 1000 })
    const sh = await center('#shelf3d'); await drag(sh); await after('onto the bar', null, { gone: true, wait: 900 })
    check('dropped on the bar it docks there', await bar.js(`(window.__ws?.prefs?.pillDock || []).includes('spotify') && !document.querySelector('#pill.free')`))
    await away(); await nap(400); await drag([900, 380]); await after('off the bar', null, { wait: 900 }) }
  /* 15: Less motion: it just moves with the hand and goes there, no lean, pull or squash */
  { await setP({ calm: true }); let anim = 0, rot = ''
    for (const t of [[600, 400], [1300, 650], [800, 300]]) { const w = await drag(t, { mid: async () => { rot += await bar.js(`document.querySelector('#pill .pcard').style.rotate`) } }); await nap(40); anim += await bar.js(`document.querySelector('#pill .pcard').getAnimations().filter(a => !(a instanceof CSSTransition)).length`); await after('less motion', w) }
    check('with Less motion a carried pill never leans and lands with no squash', !rot && !anim, rot + ' ' + anim); await setP({ calm: false }) }
  if (probs.length) console.log(probs.join("\n"))
  check(`${drags} drags in a row: each left one pill, upright, where it was let go, on screen, clickable, the zone back, no ghosts, classes, lights, listeners, errors or clicks`, drags >= 30 && !probs.length, probs.join('\n'))
} catch (e) { check('the checks ran without an error', false, e.stack) }
finally { try { ed.kill() } catch {} try { E.kill() } catch {} web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
