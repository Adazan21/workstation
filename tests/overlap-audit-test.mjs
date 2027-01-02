// Overlap audit for the whole-desktop edition's bar window (app/looks/shared/barwin.js): nothing the user can see and click may be
// covered by something else (an invisible box, a parked twin, an afterimage, a faded panel still taking the pointer) or cut off by a
// clipping parent, and everything drawn must be inside the window's zone (else clicks go through it to the app below). The real engine
// (temp data) and both real pages in headless Edge with the real graphics card, muted, on a fresh profile, as shell-barwin-page-test.mjs;
// nothing opens on the person's screen. In each state, every visible interactive element is sampled on a grid with elementsFromPoint:
// the topmost hit must be the element itself or inside it, and no near-invisible element may be the topmost hit anywhere in the zone.
//   node tests/overlap-audit-test.mjs            (1920 x 1080; or give a size: node tests/overlap-audit-test.mjs 2560x1440)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots', 'island') : null
const SIZE = (process.argv.find(a => /^\d+x\d+$/.test(a)) || '1920x1080').split('x').map(Number), [W, H] = SIZE /* node tests/overlap-audit-test.mjs 2560x1440: another screen size */
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'overlap-audit-'))), data = path.join(tmp, 'data')
for (const d of [data, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local'), path.join(tmp, 'home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: path.join(tmp, 'home') }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const toEngine = []; const engine = m => { toEngine.push(m); E.stdin.write(JSON.stringify(m) + '\n') }
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=' + W + ',' + H, '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), cdpEars = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of cdpEars) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })
const BASE = () => `http://127.0.0.1:${web.address().port}`

// ---- the stand-in host: Workstation.cs's rules for the main page and its bar's page
const SHARED = l => !/^\{"t":"(shell\.re|bar\.|prefs\.sync|bgfile|folder)/.test(l) /* Workstation.cs Shared() */
const pages = {}, deskAsked = [], barAsked = [], zones = [], logs = []; let raised = 0, linked = true, fakeSpot = false; const spotAsked = []
async function page(name) {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank', newWindow: true }) /* a window each, so every page draws (a tab behind another would not run its animation frames) */, { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const own = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const P = pages[name] = { S, cdp, js, own, targetId }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false })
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
  if (s[0] === 'E') { const q = JSON.parse(s.slice(1)); if (fakeSpot && /^spotify\./.test(q.t)) { toEngine.push(q); spotAsked.push(q); return } /* Spotify's answers are the test's own */ engine(q); const p = prefsSync(s.slice(1)); if (p) (who === 'bar' ? toDesk : toBar)(p); return }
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

  // ---- the audit, run in the bar's page: every visible interactive element, a 5 x 5 grid of points inside what of it is not clipped away
  // by a scrolling parent; the topmost hit must be it or inside it. Then a screen grid inside the zone: no near-invisible topmost hit.
  const AUDIT = `(() => {
    const SEL = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=slider], [role=tab], [tabindex]:not([tabindex="-1"]), .k3, .pcard, .ttab, .ichip, .quotaPill, #discordpill'
    const MENU = '.devm.on, [role=menu], [role=listbox]'
    const op = n => { let v = 1; for (let e = n; e && e.nodeType === 1; e = e.parentElement) { const c = getComputedStyle(e); v *= +c.opacity; if (c.display === 'none') return 0 } return v }
    const name = n => n ? (n.id ? '#' + n.id : n.tagName.toLowerCase()) + (n.classList.length ? '.' + [...n.classList].slice(0, 3).join('.') : '') + (n.parentElement && !n.id ? ' < ' + (n.parentElement.id ? '#' + n.parentElement.id : n.parentElement.className.toString().split(' ')[0] || n.parentElement.tagName.toLowerCase()) : '') : 'none'
    const z = window.__barwin?.sent?.()?.rects || [], inZone = (x, y) => z.some(r => x >= r[0] && x < r[2] && y >= r[1] && y < r[3])
    const out = { checked: 0, covered: [], ghosts: [], outside: [], clipped: [], list: [] }, seenKey = new Set(), note = (l, k, v) => { if (seenKey.has(k)) return; seenKey.add(k); l.push(v) }
    for (const n of document.querySelectorAll(SEL)) {
      if (n.closest('[hidden],[inert],[aria-hidden=true]')) continue
      const cs = getComputedStyle(n); if (cs.visibility !== 'visible' || cs.pointerEvents === 'none') continue
      let r = n.getBoundingClientRect(); if (r.width < 6 || r.height < 6 || op(n) < .3) continue
      let L = r.left, T = r.top, R = r.right, B = r.bottom, scrollCut = false
      for (let e = n.parentElement; e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e); if (c.overflow === 'visible' && c.clipPath === 'none') continue; const q = e.getBoundingClientRect(); if (/auto|scroll/.test(c.overflow)) scrollCut = true; L = Math.max(L, q.left); T = Math.max(T, q.top); R = Math.min(R, q.right); B = Math.min(B, q.bottom) }
      L = Math.max(L, 0); T = Math.max(T, 0); R = Math.min(R, innerWidth); B = Math.min(B, innerHeight)
      if (R - L < 6 || B - T < 6) continue
      if (!scrollCut && (R - L) * (B - T) < r.width * r.height * .7) note(out.clipped, name(n), name(n) + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round) + ' shows ' + [L, T, R, B].map(Math.round))
      out.checked++; out.list.push({ el: n, box: [L, T, R, B] })
      for (const fx of [.2, .35, .5, .65, .8]) for (const fy of [.25, .5, .75]) {
        const x = L + (R - L) * fx, y = T + (B - T) * fy, top = document.elementFromPoint(x, y)
        if (!inZone(x, y)) note(out.outside, name(n), name(n) + ' at ' + Math.round(x) + ',' + Math.round(y))
        if (!top || top === n || n.contains(top)) continue
        if (top.contains(n)) { const s = getComputedStyle(n); if (parseFloat(s.borderRadius) > 0) continue }
        if (top.closest(MENU)) continue /* an open menu over its own panel: opened last, it is meant to be on top */
        note(out.covered, name(n) + '|' + name(top), name(n) + ' under ' + name(top) + (op(top) < .05 ? ' (invisible)' : '') + ' at ' + Math.round(x) + ',' + Math.round(y))
      }
    }
    /* painted over: with every element taking the pointer for a moment, the topmost thing drawn at each point of a visible element must be
       it, inside it, or something that draws nothing there (no background, no blur, no picture, no border) */
    const paints = e => { const c = getComputedStyle(e); if (op(e) < .05 || c.visibility !== 'visible') return false; const a = c.backgroundColor.match(/[\\d.]+/g); return (a && (a.length < 4 || +a[3] > .02)) || c.backgroundImage !== 'none' || c.backdropFilter !== 'none' || parseFloat(c.borderTopWidth) > 0 || /^(IMG|CANVAS|SVG|svg|VIDEO)$/.test(e.tagName) || [...e.childNodes].some(t => t.nodeType === 3 && t.textContent.trim()) }
    const all = document.createElement('style'); all.textContent = '* { pointer-events: auto !important }'; document.head.append(all)
    for (const n of out.list) { const [L, T, R, B] = n.box; for (const fx of [.2, .5, .8]) for (const fy of [.25, .5, .75]) { const x = L + (R - L) * fx, y = T + (B - T) * fy
      for (const top of document.elementsFromPoint(x, y)) { if (top.closest(MENU)) break; if (top === n.el || n.el.contains(top) || top.contains(n.el)) break; if (paints(top)) { note(out.covered, name(n.el) + '|p' + name(top), name(n.el) + ' painted over by ' + name(top) + ' (pointer-events: none) at ' + Math.round(x) + ',' + Math.round(y)); break } } } }
    all.remove(); delete out.list
    /* cut off by the screen's edge: every card drawn (the pills, the island, panels, notifications) whole on the screen, or wholly off it (slid away) */
    for (const n of document.querySelectorAll('#pill .pcard, #discordpill, #island .ibg, #note3d > *, .quotaPill:not([hidden]) .quotaCard, #launcher, #qs3d, #cal3d, #ap3d > *, #tip3d')) { const r = n.getBoundingClientRect(); if (n.closest('[hidden]') || r.width < 4 || r.height < 4 || op(n) < .05 || getComputedStyle(n).visibility !== 'visible' || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue
      if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) note(out.clipped, 'scr' + name(n), name(n) + ' cut off by the screen edge: ' + [r.left, r.top, r.right, r.bottom].map(Math.round)) }
    out.pill = [...(document.querySelector('#pill .pcard')?.getBoundingClientRect() ? ['l','t','r','b'].map(k => Math.round(document.querySelector('#pill .pcard').getBoundingClientRect()[{l:'left',t:'top',r:'right',b:'bottom'}[k]])) : [])]; out.z = z; out.parks = (window.__barwin?.parkedAll?.() || []).map(p => p.key + ':' + p.state + ':' + p.rect)
    for (const p of window.__barwin?.parkedAll?.() || []) for (const n of document.querySelectorAll('#pill .pcard, #discordpill, #island, #tip3d, #note3d > *, .quotaPill .quotaCard')) { const r = n.getBoundingClientRect(); if (r.width > 4 && op(n) > .05 && r.left < p.rect[2] && r.right > p.rect[0] && r.top < p.rect[3] && r.bottom > p.rect[1]) note(out.outside, 'pk' + name(n), name(n) + ' cut by the parked ' + p.key + ' ' + p.rect) }
    for (const r of z) for (let y = r[1] + 4; y < r[3]; y += 16) for (let x = r[0] + 4; x < r[2]; x += 16) {
      const top = document.elementFromPoint(x, y); if (!top || top === document.body || top === document.documentElement) continue
      const v = op(top), c = getComputedStyle(top); if (v < .05 || c.visibility !== 'visible') note(out.ghosts, name(top), name(top) + ' (opacity ' + v.toFixed(2) + ') at ' + x + ',' + y)
    }
    return out
  })()`
  const rows = [], audit = async (label, wait = 700) => { await nap(wait); const a = await bar.js(AUDIT); rows.push([label, a.checked, a.covered.length, a.ghosts.length, a.outside.length, a.clipped.length]); for (const k of ['covered', 'ghosts', 'outside', 'clipped']) for (const v of a[k]) console.log('  ' + label + ' ' + k + ': ' + v); return a }
  const js = x => bar.js(x).catch(e => console.log('  (' + e.message.split('\n')[0] + ')'))
  const click = async sel => { const p = await center(sel); await mouse('mouseMoved', p[0], p[1]); await mouse('mousePressed', p[0], p[1], 'left', 1); await mouse('mouseReleased', p[0], p[1], 'left', 1) }
  const park = async () => { await mouse('mouseMoved', W / 2, H / 2.2); await nap(300) }
  answer('windows', [{ hwnd: 1008, title: 'notes - Visual Studio Code', exe: 'Code', path: 'C:\\\\Code.exe', pid: 8 }, { hwnd: 1009, title: 'Spotify', exe: 'Spotify', path: 'C:\\\\Spotify.exe', pid: 9 }]); answer('tray', [])
  answer('quick.state', { wifi: { on: true, state: 'connected', ssid: 'Home-5G' }, sound: { output: { volume: 42, muted: false } } })
  fakeSpot = true; say({ t: 'media', on: true, playing: true, title: 'Slow Bloom', artist: 'Mochi & the Rain', pos: 42, dur: 180, app: 'spotify', vol: .5, linked: true, full: true }) /* signed in: the sheet has its lists (Spotify's answers are the test's own) */
  const tk = (n, i) => ({ uri: 'spotify:track:t' + n + i, name: n + ' ' + (i + 1), sub: 'Mochi & the Rain', dur: 150 + i * 7 })
  const LISTS = { queue: { now: tk('Now', 0), items: Array.from({ length: 12 }, (_, i) => tk('Next', i)) }, library: { liked: { total: 42 }, items: Array.from({ length: 8 }, (_, i) => ({ uri: 'spotify:playlist:p' + i, name: 'Playlist ' + i, sub: 'Playlist · you' })) }, search: { items: [] }, recent: { items: Array.from({ length: 10 }, (_, i) => tk('Recent', i)) } }
  const fill = async () => { await nap(250); for (const [what, v] of Object.entries(LISTS)) toBar({ t: 'spotify.list', what, ...v }); await nap(250) }
  toBar({ t: 'limits', at: Date.now(), plan: 'max', list: [{ key: 'five_hour', name: 'Five hours', pct: 38, resets: Date.now() + 7.2e6, span: 1.8e7 }, { key: 'seven_day', name: 'This week', pct: 61, resets: Date.now() + 2.6e8, span: 6.048e8 }] })
  await nap(1500); await park()

  // ---- the island off: the pill docked beside the bar
  await audit('bar, pill small')
  await js(`window.__pill.hover(true); 1`); await audit('pill medium', 500)
  await js(`window.__pill.sheet(true); 1`); await fill(); await audit('pill large + sheet', 300)
  for (const t of ['queue', 'library', 'search', 'recent']) { await js(`window.__pill.tab(${JSON.stringify(t)}); 1`); await fill(); await audit('pill sheet: ' + t, 200) }
  await js(`document.querySelector('#pill .pcard [aria-expanded]')?.click(); 1`); toBar({ t: 'spotify.list', what: 'devices', items: [{ id: 'pc1', name: 'DESKTOP-1', type: 'Computer', here: true, on: true }, { id: 'ph1', name: 'Pixel 8', type: 'Smartphone' }] }); await audit('pill sheet: devices', 500)
  await js(`window.__pill.sheet(false); window.__pill.hover(false); 1`); await park()
  await js(`document.querySelector('.quotaPill')?.dispatchEvent(new PointerEvent('pointerenter')); 1`); await audit('limits card open', 1200)
  await js(`document.querySelector('.quotaPill')?.dispatchEvent(new PointerEvent('pointerleave')); 1`); await nap(900)
  { const k = await bar.js(`(() => { const b = document.querySelector('#shelf3d .k3.app'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.bottom - 22] })()`); if (k) { await mouse('mouseMoved', k[0], k[1]); await audit('tooltip over a key', 800) } await park() }
  await js(`window.__launcher.show('launcher'); 1`); await audit('launcher', 600); await js(`window.__launcher.close ? window.__launcher.close() : dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); 1`); await nap(500)
  await js(`window.__quick.show('quick'); 1`); await audit('quick settings', 700); await js(`window.__quick.close(); 1`); await nap(500)
  await js(`window.__quick.show('cal'); 1`); await audit('calendar', 700); await js(`window.__quick.close(); 1`); await nap(500)
  ev('note.added', { note: { id: 91, app: 'Mail', title: 'Hello', body: 'A new message', time: Date.now() }, pop: true, unread: 1 }); await audit('notification', 900)
  ev('note.removed', { note: 91, unread: 0 }); await nap(600)
  await desk.js(`window.__go('chat')`); await audit('typing bar open', 1400)
  await js(`window.__pill.sheet(true); 1`); await fill(); await audit('typing bar + pill sheet', 700); await js(`window.__pill.sheet(false); 1`)
  await desk.js(`window.__go('core')`); await nap(1200)
  await js(`window.__bar3d.hide(true); 1`); await audit('bar hidden', 1300); await js(`window.__bar3d.hide(false); 1`); await nap(1200)

  // ---- the reported case: a panel kept parked (quick settings, then the launcher once it was put away last) while the pill opens beside it
  for (const k of ['quick', 'launcher']) {
    if (k === 'launcher') { await js(`window.__launcher.show('launcher'); 1`); await nap(500); await js(`window.__launcher.close(); 1`) }
    await park(); await until(bar, `(window.__barwin.parkedAll() || []).some(p => p.key === ${JSON.stringify(k)} && p.state === 'on')`, 9000)
    await audit('parked ' + k + ', pill small', 300); await js(`window.__pill.sheet(true); 1`); await fill(); await audit('parked ' + k + ', pill sheet', 700); await js(`window.__pill.sheet(false); 1`); await park(); await nap(600) }

  // ---- free pills: Spotify and Discord dragged onto the screen
  { const fr = { t: 'prefs.sync', prefs: { pillFree: { spotify: { x: .3, y: .45 }, discord: { x: .7, y: .45 } } } }; toBar(fr); toDesk(fr); await nap(900); await js(`window.__pill.place?.(); 1`)
    await audit('free pills'); await js(`window.__pill.sheet(true); 1`); await fill(); await audit('free pill sheet', 700); await js(`window.__pill.sheet(false); 1`)
    for (const [nm, x, y] of [['top-left', .06, .06], ['top-right', .94, .05], ['bottom-left', .05, .95], ['bottom-right', .95, .95]]) { const m = { t: 'prefs.sync', prefs: { pillFree: { spotify: { x, y }, discord: { x: .5, y: .5 } } } }; toBar(m); toDesk(m); await nap(900); await js(`window.__pill.place?.(); 1`)
      await js(`window.__pill.hover(true); 1`); await audit('free pill ' + nm + ', medium', 500); await js(`window.__pill.sheet(true); 1`); await fill(); await audit('free pill ' + nm + ', sheet', 500); await js(`window.__pill.sheet(false); window.__pill.hover(false); 1`); await nap(400) }
    const bk = { t: 'prefs.sync', prefs: { pillFree: {} } }; toBar(bk); toDesk(bk); await nap(900) }

  // ---- the island on: shut, then open on each tab
  { const on = { t: 'prefs.sync', prefs: { island: true } }; toBar(on); toDesk(on); await until(bar, `!document.querySelector('#island').hidden`, 5000); await nap(1200); await park()
    await audit('island shut')
    const nowAt = await center('#island .inow'); await mouse('mouseMoved', nowAt[0], nowAt[1]); await nap(1100)
    const tabs = await bar.js(`[...document.querySelectorAll('#island .ttabs .ttab')].map(b => b.dataset.tab)`) || []
    for (const t of tabs) { await click(`#island .ttab[data-tab=${t}]`); await audit('island tab: ' + t, 700) }
    await park(); await nap(1200)
    await js(`window.__pill.sheet(true); 1`); await fill(); await audit('island + pill sheet', 700); await js(`window.__pill.sheet(false); 1`); await park() }

  console.log('\nstate                           checked  covered  ghosts  outside  clipped')
  for (const r of rows) console.log(r[0].padEnd(32) + String(r[1]).padStart(7) + String(r[2]).padStart(9) + String(r[3]).padStart(8) + String(r[4]).padStart(9) + String(r[5]).padStart(9))
  check('the audit ran through ' + rows.length + ' states', rows.length >= 20, rows.length)
  check('nothing visible is covered by something else in any state', rows.every(r => !r[2]), rows.filter(r => r[2]).map(r => r[0]).join(', '))
  check('nothing invisible catches the pointer in any state', rows.every(r => !r[3]), rows.filter(r => r[3]).map(r => r[0]).join(', '))
  check('everything visible and clickable is inside the window\'s zone', rows.every(r => !r[4]), rows.filter(r => r[4]).map(r => r[0]).join(', '))
  check('nothing visible is cut off (by a clipping parent or the screen\'s edge)', rows.every(r => !r[5]), rows.filter(r => r[5]).map(r => r[0]).join(', '))
  check('no page errors', !logs.length, logs.join('\n'))
} catch (e) { check('the checks ran without an error', false, e.stack) }
finally { try { ed.kill() } catch {} try { E.kill() } catch {} web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
