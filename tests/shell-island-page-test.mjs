// The island (app/looks/shared/island.js, island-face.js, island-glance.js) on the bar's own window, as the whole-desktop edition shows it: the
// real engine (temp data) and both real pages in headless Edge with the real graphics card, muted, on a fresh profile; nothing opens on the
// person's screen. The same stand-in host as shell-barwin-page-test.mjs. Checks: the notch hangs from the top edge, a song, a message, the
// volume and the Wi-Fi each stretch it into a card (and it settles back), the card's place is inside the window's zone before it grows, the
// pills under it never move, the chips stay clickable, the player opens under a resting pointer, Less motion only fades.
//   node tests/shell-island-page-test.mjs           (temp folders only)
//   node tests/shell-island-page-test.mjs --shots   (also saves pictures in shots\island\: each state, a strip of the notch opening, and the
//                                                    message card beside the reference frame when it is there)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots', 'island') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-island-'))), data = path.join(tmp, 'data')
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
const pages = {}, deskAsked = [], barAsked = [], zones = [], logs = []; let raised = 0, linked = true, fakeSpot = false; const spotAsked = []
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

  // ---- pictures made here: a cover (pink into amber) and a sender's picture (warm), as PNGs
  const art = await comp.js(`(() => { const c = document.createElement('canvas'); c.width = c.height = 160; const g = c.getContext('2d'); const l = g.createLinearGradient(0, 0, 160, 160); l.addColorStop(0, '#f06a9a'); l.addColorStop(1, '#7a2d52'); g.fillStyle = l; g.fillRect(0, 0, 160, 160); g.fillStyle = '#ffd1a8'; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(30 + i * 18, 110 - (i % 3) * 22, 14, 0, 7); g.fill() } g.fillStyle = 'rgba(40,10,30,.5)'; g.fillRect(0, 120, 160, 40); return c.toDataURL('image/png') })()`)
  const face = await comp.js(`(() => { const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d'); const l = g.createRadialGradient(40, 30, 6, 48, 48, 60); l.addColorStop(0, '#ffcf8a'); l.addColorStop(1, '#b8621e'); g.fillStyle = l; g.fillRect(0, 0, 96, 96); g.fillStyle = '#f3dcc6'; g.beginPath(); g.arc(48, 52, 24, 0, 7); g.fill(); g.fillStyle = '#e9e2da'; g.beginPath(); g.ellipse(48, 30, 30, 18, 0, 0, 7); g.fill(); return c.toDataURL('image/png') })()`)

  // ---- the island on, with Wi-Fi, volume and the clock, Spotify and Discord under it
  const on = { t: 'prefs.sync', prefs: { island: true } }; toBar(on); toDesk(on)
  await until(bar, `!document.querySelector('#island').hidden`, 5000); await nap(300)
  answer('quick.state', { wifi: { on: true, state: 'connected', ssid: 'Home-5G' }, sound: { output: { volume: 42, muted: false } } }); await nap(300)
  say({ t: 'media', on: true, playing: true, title: 'Slow Bloom', artist: 'Mochi & the Rain', pos: 42, dur: 180, art, app: 'spotify' }); await nap(1200)
  const compact = await bgBox()
  check('the notch hangs from the top edge of the screen (flat top at 0, rounded below)', compact[1] === 0 && await bar.js(`parseFloat(getComputedStyle(document.querySelector('#island .ibg')).borderBottomLeftRadius) >= 14 && parseFloat(getComputedStyle(document.querySelector('#island .ibg')).borderTopLeftRadius) === 0`), JSON.stringify(compact))
  check('the notch shows only logos: Spotify\'s (the song said on hover), Discord\'s, Wi-Fi, volume, the clock; no words drawn', await bar.js(`(() => { const r = document.querySelector('#island .irow'); const seen = n => { const b = n.getBoundingClientRect(); return b.width > 1 && b.height > 1 }; return !!r.querySelector('.inow .inlogo svg') && /Slow Bloom/.test(r.querySelector('.inow').title) && !!r.querySelector('.idisc .idbadge svg') && ['wifi', 'vol', 'time'].every(i => r.querySelector('.ichip[data-id=' + i + ']')) && /Home-5G/.test(r.textContent) && /42%/.test(r.textContent) && ![...r.querySelectorAll('.inline, small, b')].some(seen) })()`), await bar.js(`[...document.querySelectorAll('#island .irow .inline, #island .irow small, #island .irow b')].filter(n => n.getBoundingClientRect().width > 1).map(n => n.className + ':' + n.textContent).join()`))
  check('Spotify and Discord docked to the island live inside the notch: no pills hanging under it', await bar.js(`document.querySelector('#discordpill').hidden && (document.querySelector('#pill').classList.contains('gone') || document.querySelector('#pill').hidden)`))
  check('the notch is small: one slim row of logos', compact[3] - compact[1] <= 34 && compact[3] - compact[1] >= 26 && compact[2] - compact[0] <= 260, JSON.stringify(compact))
  await picture('1-compact')

  // ---- a new song: the notch stretches into its card, then settles back
  const trackMsg = { t: 'media', on: true, playing: true, title: 'Window Light', artist: 'Mochi & the Rain', pos: 0, dur: 196, art, app: 'spotify' }
  await strip('2-strip-track', trackMsg)
  await nap(900)
  check('a new song opens the card: its cover, song and artist, "Spotify" at the right', await view() === 'track' && await bar.js(`(() => { const c = document.querySelector('#island .gtrack'); return !!c && /Window Light/.test(c.textContent) && /Mochi/.test(c.textContent) && /Spotify/.test(c.textContent) && !!c.querySelector('.gart img') })()`))
  const tb = await bgBox(); check('the card is wide and rounded, still hanging from the top', tb[2] - tb[0] >= 430 && tb[3] - tb[1] >= 70 && tb[1] === 0 && await bar.js(`parseFloat(getComputedStyle(document.querySelector('#island .ibg')).borderBottomLeftRadius) >= 26`), JSON.stringify(tb))
  check('lit by the cover\'s colour, washing in from the left', await bar.js(`(() => { const g = document.querySelector('#island .iglow.on'); return !!g && /^\\d+,\\d+,\\d+$/.test(g.style.getPropertyValue('--c')) && +getComputedStyle(g).opacity > .9 })()`))
  { const z = await zone(); check('the card\'s whole place is in the bar window\'s zone (so it is seen and clickable)', covers(z, tb), JSON.stringify(z.rects)) }
  await picture('3-track'); await bar.js(`window.__island.glance.hold(false); 1`)
  await nap(2400)
  check('it settles back into the notch by itself', await view() === '' && (await bgBox())[3] <= compact[3] + 2)

  // ---- a message lands
  const note = { id: 71, app: 'Discord', aumid: 'com.squirrel.Discord.Discord', title: 'mia', lines: ['wait what is that desktop??'], avatar: face, round: true, time: Date.now() }
  await strip('4-strip-message', { t: 'shell.ev', ev: 'note.added', data: { note, pop: true, unread: 1 } })
  await nap(900)
  check('a Discord message drops down: the picture with the app\'s badge, the name, the words, "Discord" at the right', await view() === 'message' && await bar.js(`(() => { const c = document.querySelector('#island .gmsg'); return !!c && !!c.querySelector('.gav img') && !!c.querySelector('.gbadge svg') && c.querySelector('.gtx b').textContent === 'mia' && /wait what is that desktop/.test(c.textContent) && c.querySelector('.gend').textContent === 'Discord' })()`))
  await picture('5-message')
  const mb = await bgBox(); check('the message card is as wide as the reference\'s (about 470)', mb[2] - mb[0] >= 460, JSON.stringify(mb))
  check('and it does not also pop up at the bottom right', await bar.js(`!document.querySelector('#note3d .nt[data-id="71"]')`))
  await bar.js(`document.querySelector('#island .gmsg').click(); 1`); await nap(500)
  check('clicking it opens the message (as the pop-up does) and the card goes', barAsked.some(q => q.do === 'notes.open' && q.note === 71) && await view() === '')
  await bar.js(`window.__island.glance.hold(false); 1`)
  await nap(600)

  // ---- volume and Wi-Fi
  ev('quick.changed', { what: 'sound', sound: { output: { volume: 64, muted: false } } }); await nap(700)
  check('the volume changing opens a slim card with its level', await view() === 'vol' && /64%/.test(await bar.js(`document.querySelector('#island .gvol').textContent`)))
  await picture('6-volume'); await nap(2200)
  ev('quick.changed', { what: 'wifi', wifi: { on: true, state: 'connected', ssid: 'Cafe Guest' } }); await nap(800)
  check('joining another Wi-Fi network shows it', await view() === 'wifi' && /Cafe Guest/.test(await bar.js(`document.querySelector('#island .gwifi').textContent`)))
  await picture('7-wifi'); await nap(3600)

  // ---- the panel: the pointer comes to the notch, and it opens with its tabs
  const nowAt = await center('#island .inow')
  await mouse('mouseMoved', nowAt[0], nowAt[1]); await nap(1000)
  check('the pointer coming to the notch opens the panel on the music: cover, song, previous / play / next, progress', await view() === 'panel' && await bar.js(`(() => { const c = document.querySelector('#island .tmusic'); return !!c && c.querySelectorAll('.gbtn').length === 3 && !!c.querySelector('.gmtrack i') && /Window Light/.test(c.textContent) })()`))
  check('with a row of tabs at its top: music, volume, tasks, clipboard, shelf, apps, quick settings (no timer)', await bar.js(`[...document.querySelectorAll('#island .ttabs .ttab')].map(b => b.dataset.tab).join() === 'music,volume,tasks,clip,shelf,apps,quick' && document.querySelector('#island .ttab.on').dataset.tab === 'music'`))
  { const z = await zone(), b = await bgBox(); check('the panel\'s place is in the zone too', covers(z, b), JSON.stringify(b)) }
  await picture('8-music', [560, 0, 1360, 280])
  const m0 = toEngine.length; await bar.js(`document.querySelector('#island .tmusic .gbtn.main').click(); 1`); await nap(200)
  check('its play button pauses Spotify', toEngine.slice(m0).some(m => m.t === 'media.do' && m.what === 'toggle'))
  await bar.js(`document.querySelector('#island .tmusic .gbtn.main').click(); 1`)
  // ---- the Music tab has the pill's whole sheet: devices, DJ, Like, volume, Up next, Library, Search, Recent (Spotify's answers simulated)
  { fakeSpot = true; const t0 = toEngine.length
    const S0 = { t: 'media', on: true, playing: true, title: 'Window Light', artist: 'Mochi & the Rain', pos: 20, dur: 196, art, app: 'spotify', vol: .5 }
    const SH = [560, 0, 1360, 560], q = x => bar.js(x), A = what => spotAsked.filter(m => m.t === 'spotify.list' && m.what === what)
    const spot = m => toBar({ t: 'spotify.list', ...m }), rowsN = () => q(`document.querySelectorAll('#island .ssrows .srow:not(.ghost)').length`)
    const tk = (n, i) => ({ uri: 'spotify:track:t' + n + i, name: n + ' ' + (i + 1), sub: 'Mochi & the Rain', dur: 150 + i * 7 })
    say({ ...S0, linked: false, full: false }); await nap(600)
    check('Spotify not signed in: the Music tab shows Connect Spotify (with its mark) in place of the lists', await q(`(() => { const c = document.querySelector('#island .tmusic .ssconn'); return !!c && !c.hidden && c.getClientRects().length > 0 && !!c.querySelector('svg.mark') && document.querySelector('#island .sstabs').hidden })()`))
    if (SHOTS) await picture('9a-music-connect', SH)
    { const k0 = spotAsked.length; await q(`(() => { document.querySelector('#island .ssdj').click(); document.querySelector('#island .ssgo').click(); return 1 })()`); await nap(150)
      check('its button starts the Connect flow; DJ before signing in only points at it (no call that would fail)', spotAsked.slice(k0).some(m => m.t === 'spotify.login') && !spotAsked.slice(k0).some(m => m.t === 'spotify.dj')) }
    const h1 = (await bgBox())[3]
    say({ ...S0, linked: true, full: true }); await nap(600)
    check('signed in: the lists come, Up next is asked for, the panel grows to hold them (a sensible height, inside the screen)', A('queue').length > 0 && await q(`!document.querySelector('#island .sstabs').hidden && document.querySelector('#island .sstabs [data-k=queue]').classList.contains('on')`) && (await bgBox())[3] > h1 + 60 && (await bgBox())[3] < 620, h1 + ' ' + (await bgBox())[3])
    spot({ what: 'queue', now: tk('Now', 0), items: Array.from({ length: 9 }, (_, i) => tk('Next', i)) }); await nap(500)
    check('Up next: now playing and every queued song, in a list that scrolls inside', await rowsN() === 10 && await q(`(() => { const l = document.querySelector('#island .sslist'); return l.scrollHeight > l.clientHeight + 40 && /Next 9/.test(l.textContent) })()`), await rowsN())
    check('Spotify\'s mark beside its data', await q(`!!document.querySelector('#island .ssbrand svg.mark') && !document.querySelector('#island .ssbrand').hidden`))
    if (SHOTS) await picture('9b-music-queue', SH)
    { const p0 = spotAsked.length; await q(`document.querySelectorAll('#island .ssrows .srow')[2].click(); 1`); await nap(150)
      check('tapping an Up next row skips to it', spotAsked.slice(p0).some(m => m.t === 'spotify.play' && m.skip === 2)) }
    await q(`document.querySelector('#island .sstabs [data-k=library]').click(); 1`); await nap(200)
    spot({ what: 'library', liked: { total: 42 }, items: [{ uri: 'spotify:playlist:p1', name: 'Rainy mornings', sub: 'Playlist · you' }, { uri: 'spotify:playlist:p2', name: 'Night drive', sub: 'Playlist · you' }] }); await nap(500)
    check('Library: Liked Songs and the playlists', A('library').length > 0 && await rowsN() === 3 && /Liked Songs/.test(await q(`document.querySelector('#island .ssrows').textContent`)) && /42 songs/.test(await q(`document.querySelector('#island .ssrows').textContent`)))
    if (SHOTS) await picture('9c-music-library', SH)
    await q(`document.querySelector('#island .ssrows .srow').click(); 1`); await nap(200)
    spot({ what: 'liked', items: Array.from({ length: 6 }, (_, i) => tk('Liked', i)) }); await nap(500)
    check('Liked Songs opens from the library, with a way back', A('liked').length > 0 && await rowsN() === 6 && await q(`!!document.querySelector('#island .ssrows .rback')`))
    { const u0 = spotAsked.length; await q(`(() => { const r = document.querySelectorAll('#island .ssrows .srow.canq')[1]; r.querySelector('.qadd').click(); return 1 })()`); await nap(150)
      const s = spotAsked.slice(u0).find(m => m.t === 'spotify.queue')
      check('add to queue sends the song to the end of Up next', s?.uri === 'spotify:track:tLiked1' && await q(`document.querySelectorAll('#island .ssrows .srow.canq')[1].classList.contains('qing')`), JSON.stringify(s))
      toBar({ t: 'spotify.queued', uri: 'spotify:track:tLiked1' }); await nap(200)
      check('and its row is marked queued when Spotify takes it', await q(`(() => { const r = document.querySelectorAll('#island .ssrows .srow.canq')[1]; return r.classList.contains('qd') && !r.classList.contains('qing') })()`))
      if (SHOTS) await picture('9d-music-queued', SH) }
    await q(`document.querySelector('#island .sstabs [data-k=search]').click(); 1`); await nap(300)
    await q(`(() => { const i = document.querySelector('#island .ssfind'); i.value = 'mochi'; i.dispatchEvent(new Event('input')); return 1 })()`); await nap(600)
    check('Search: typing asks Spotify (once the typing pauses)', A('search').some(m => m.q === 'mochi'))
    spot({ what: 'search', q: 'mochi', items: Array.from({ length: 4 }, (_, i) => tk('Found', i)), artists: [{ uri: 'spotify:artist:a1', name: 'Mochi & the Rain', sub: 'Artist', round: true }], albums: [{ uri: 'spotify:album:b1', name: 'Slow Bloom', sub: 'Album' }] }); await nap(500)
    check('and lists songs, then artists, albums and playlists', await rowsN() === 6 && /Artists, albums and playlists/i.test(await q(`document.querySelector('#island .ssrows').textContent`)) && await q(`!document.querySelector('#island .ssfindbox').hidden`))
    if (SHOTS) await picture('9e-music-search', SH)
    await q(`document.querySelector('#island .sstabs [data-k=recent]').click(); 1`); await nap(200)
    spot({ what: 'recent', items: Array.from({ length: 5 }, (_, i) => ({ ...tk('Recent', i), from: 'spotify:playlist:p1' })) }); await nap(500)
    check('Recent: what played lately, a tap plays it from where it was', A('recent').length > 0 && await rowsN() === 5)
    { const p0 = spotAsked.length; await q(`document.querySelector('#island .ssrows .srow').click(); 1`); await nap(150); check('tapping a Recent row plays it', spotAsked.slice(p0).some(m => m.t === 'spotify.play' && m.uri === 'spotify:track:tRecent0' && m.from === 'spotify:playlist:p1')) }
    { const d0 = spotAsked.length; await q(`document.querySelector('#island .ssdj').click(); 1`); await nap(150)
      const lit = await q(`document.querySelector('#island .ssdj').classList.contains('on') && document.querySelector('#island .ssdj').getAttribute('aria-pressed') === 'true'`)
      await q(`document.querySelector('#island .ssdj').click(); 1`); await nap(150)
      check('DJ toggles: on starts Spotify\'s DJ and lights, tapped again it goes out', spotAsked.slice(d0).filter(m => m.t === 'spotify.dj').length === 1 && lit && await q(`!document.querySelector('#island .ssdj').classList.contains('on')`)) }
    { const v0 = spotAsked.length; await q(`document.querySelector('#island .ssdev').click(); 1`); await nap(200)
      check('the device button asks which devices are awake', spotAsked.slice(v0).some(m => m.t === 'spotify.list' && m.what === 'devices'))
      spot({ what: 'devices', items: [{ id: 'pc1', name: 'DESKTOP-1', type: 'Computer', here: true, on: true }, { id: 'ph1', name: 'Pixel 8', type: 'Smartphone' }, { id: 'sp1', name: 'Kitchen', type: 'Speaker' }] }); await nap(400)
      check('and lists them, the one playing marked', await q(`document.querySelectorAll('#island .ssrows .srow.dv').length === 3 && document.querySelector('#island .ssrows .srow.dv.on')?.dataset.id === 'pc1'`))
      if (SHOTS) await picture('9f-music-devices', SH)
      await q(`document.querySelector('#island .ssrows .srow.dv[data-id=ph1]').click(); 1`); await nap(300)
      check('a device switch sends Spotify Connect there and the button names it', spotAsked.slice(v0).some(m => m.t === 'spotify.transfer' && m.id === 'ph1') && /Pixel 8/.test(await q(`document.querySelector('#island .ssdev').textContent`))) }
    { const l0 = spotAsked.length; await q(`document.querySelector('#island .sslike').click(); 1`); await nap(150); check('Like sends Like for the song', spotAsked.slice(l0).some(m => m.t === 'spotify.like') && await q(`document.querySelector('#island .sslike').classList.contains('on')`)) }
    { const e0 = toEngine.length; await q(`(() => { const r = document.querySelector('#island .ssvol'); r.value = 30; r.dispatchEvent(new Event('input')); return 1 })()`); await nap(200)
      check('the volume slider sets Spotify\'s volume', toEngine.slice(e0).some(m => m.t === 'media.do' && m.what === 'vol' && Math.abs(m.v - .3) < .001)) }
    check('none of it goes to Tiffany or any AI', !toEngine.slice(t0).some(m => /^(ask|chat|say|tiffany|jarvis|voice)/.test(m.t ?? '')), JSON.stringify(toEngine.slice(t0).map(m => m.t)))
    toBar({ t: 'prefs.sync', prefs: { calm: true } }); await nap(150); await q(`document.body.classList.add('lessmotion'); document.querySelector('#island .sstabs [data-k=queue]').click(); 1`); await nap(80)
    spot({ what: 'queue', now: tk('Now', 0), items: [tk('Next', 0), tk('Next', 1)] }); await nap(120)
    check('Less motion: the rows are just there (no rise)', await q(`document.querySelector('#island .ssheet').getAnimations({ subtree: true }).length === 0`), await q(`document.querySelector('#island .ssheet').getAnimations({ subtree: true }).map(a => (a.animationName || a.transitionProperty || 'js') + '@' + a.effect?.target?.className).join()`))
    toBar({ t: 'prefs.sync', prefs: { calm: false } }); await q(`document.body.classList.remove('lessmotion'); 1`); await nap(150)
    say({ ...S0, app: 'apple', linked: false, full: false }); await nap(600)
    check('Apple Music: Search only, and Open / Hide in place of devices and DJ (no Connect)', await q(`(() => { const v = n => !!n && !n.hidden && n.getClientRects().length > 0; const t = [...document.querySelectorAll('#island .sstabs [role=tab]')].filter(v).map(b => b.dataset.k).join(); return t === 'search' && !v(document.querySelector('#island .ssdev')) && !v(document.querySelector('#island .ssdj')) && v(document.querySelector('#island .ssopn')) && !v(document.querySelector('#island .ssconn')) })()`))
    if (SHOTS) await picture('9g-music-apple', SH)
    say({ ...S0, linked: true, full: true }); await nap(500); fakeSpot = false }
  const tab = async id => { const p = await center(`#island .ttab[data-tab=${id}]`); await mouse('mouseMoved', p[0], p[1]); await mouse('mousePressed', p[0], p[1], 'left', 1); await mouse('mouseReleased', p[0], p[1], 'left', 1); await nap(700) }
  { const h0 = (await bgBox())[3]; await tab('volume')
    answer('gamebar.sound', { master: .42, muted: false, apps: [{ pid: 11, name: 'Spotify', level: .8, muted: false, active: true }, { pid: 12, name: 'Discord', level: .5, muted: true }, { pid: 13, name: 'Google Chrome', level: 1, muted: false }] }); await nap(800)
    check('volume: the speakers and every app playing sound, each with its own level and mute', await bar.js(`document.querySelectorAll('#island .tmix .tmrow').length === 4 && /Discord/.test(document.querySelector('#island .tmix').textContent)`))
    check('switching tabs stretches the panel to the new height', Math.abs((await bgBox())[3] - h0) > 20, h0 + ' ' + (await bgBox())[3])
    await picture('11-tab-volume', [560, 0, 1360, 300])
    const v0 = barAsked.length; await bar.js(`(() => { const r = document.querySelectorAll('#island .tmix input[type=range]')[2]; r.value = 30; r.dispatchEvent(new Event('input')); return 1 })()`); await nap(200)
    check('moving an app\'s level sets that app\'s volume (the shell core\'s sessions)', barAsked.slice(v0).some(q => q.do === 'gamebar.volume' && q.pid === 12 && Math.abs(q.level - .3) < .01)) }
  await tab('tasks')
  { const p = await center('#island .tadd'); await mouse('mouseMoved', p[0], p[1]); await mouse('mousePressed', p[0], p[1], 'left', 1); await mouse('mouseReleased', p[0], p[1], 'left', 1); await nap(200)
    await bar.cdp('Input.insertText', { text: 'Send the photos to mia' }); await bar.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await bar.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await nap(500) }
  check('tasks: typed and Enter, it is on today\'s list and kept', await bar.js(`/Send the photos to mia/.test(document.querySelector('#island .tlist').textContent)`) && toEngine.some(m => m.t === 'prefs' && m.prefs?.islandTasks?.some(x => x.text === 'Send the photos to mia')))
  check('and the window took the keyboard while typing there', !!zones.at(-1)?.keys)
  await picture('13-tab-tasks', [560, 0, 1360, 300])
  await tab('clip'); answer('clip.list', { on: true, items: [{ key: 'c1', kind: 'text', text: 'wait what is that desktop??', at: Date.now() }, { key: 'c2', kind: 'text', text: 'https://example.com/island', at: Date.now() }, { key: 'c3', kind: 'files', text: 'report.pdf', files: ['C:\\x\\report.pdf'], at: Date.now() }] }); await nap(700)
  check('clipboard: what was copied, newest first', await bar.js(`document.querySelectorAll('#island .tclip .tcl').length === 3`))
  { const c0 = barAsked.length; await bar.js(`document.querySelector('#island .tclip .tcl').click(); 1`); await nap(200); check('a click puts it back on the clipboard', barAsked.slice(c0).some(q => q.do === 'clip.copy' && q.key === 'c1')) }
  await picture('14-tab-clip', [560, 0, 1360, 340])
  { const sh = { t: 'prefs.sync', prefs: { islandShelf: [{ path: 'C:\\Users\\you\\Desktop\\report.pdf', name: 'report.pdf', at: Date.now() }, { path: 'C:\\Users\\you\\Pictures\\island.png', name: 'island.png', at: Date.now() }] } }; toBar(sh) }
  await tab('shelf')
  check('shelf: the files held there, to drag out into any app', await bar.js(`document.querySelectorAll('#island .tshelf .tfile').length === 2 && /report\.pdf/.test(document.querySelector('#island .tshelf').textContent)`))
  await picture('15-tab-shelf', [560, 0, 1360, 300])
  await tab('apps')
  check('apps: the pinned apps (or what to do when there are none)', await bar.js(`!!document.querySelector('#island .tapps')`))
  await picture('16-tab-apps', [560, 0, 1360, 300])
  // a message while it is open: it drops in, then the panel comes back (the pointer is still there)
  ev('note.added', { note: { id: 72, app: 'Telegram', title: 'leo', lines: ['get in the call, we\'re all here'], avatar: face, time: Date.now() }, pop: true, unread: 2 }); await nap(700)
  check('a message while the panel is open drops in over it', await view() === 'message' && /leo/.test(await bar.js(`document.querySelector('#island .gmsg').textContent`)))
  await picture('17-message-telegram')
  await bar.js(`document.querySelector('#island .gmsg').click(); 1`); await nap(900)
  check('and once it goes, the panel is back on the tab it was on', await view() === 'panel' && await bar.js(`document.querySelector('#island .ttab.on').dataset.tab === 'apps'`))
  await mouse('mouseMoved', 960, 600); await nap(1200)
  check('moving away closes it', await view() === '')
  check('no timer anywhere: not in the notch, not as a tab', await bar.js(`!document.querySelector('#island .itimer, #island .ttimer, #island .ttab[data-tab=timer]')`))

  // ---- opened again and again: it draws in full every time, not the glow alone
  { const drawn = `(() => { const p = document.querySelector('#island .gpanel'); if (!p || !p.isConnected || p.classList.contains('gone') || +getComputedStyle(p).opacity < .95 || p.getAnimations().some(a => a.playState === 'finished')) return false; const b = p.querySelector('.tbody').firstElementChild?.getBoundingClientRect(), t = p.querySelector('.ttab.on').getBoundingClientRect(), hit = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2); return !!b && b.height > 20 && !!hit?.closest('.gpanel') })()`
    const tabs = ['volume', 'tasks', 'clip'], ok = []
    for (let k = 0; k < 3; k++) {
      const p = await center('#island .irow'); await mouse('mouseMoved', p[0], p[1]); await nap(1000)
      ok.push(await view() === 'panel' && await bar.js(drawn))
      if (await view() !== 'panel') { console.log('  (reopen ' + k + ': ' + JSON.stringify(await bar.js(`({ why: window.__island.why(), view: document.querySelector('#island').dataset.view, at: ${JSON.stringify(p)}, hit: document.elementFromPoint(${p[0]}, ${p[1]})?.className?.baseVal ?? document.elementFromPoint(${p[0]}, ${p[1]})?.className, ixp: document.querySelector('#island .ixp').innerHTML.slice(0, 160) })`)) + ')'); continue }
      await tab(tabs[k]); ok.push(await bar.js(drawn))
      if (k === 2) await picture('18-reopened', [560, 0, 1360, 300])
      await mouse('mouseMoved', 960, 600); await nap(1200)
      ok.push(await view() === '')
      ev('quick.changed', { what: 'sound', sound: { output: { volume: 50 + k, muted: false } } }); await nap(700)
      ok.push(await view() === 'vol' && await bar.js(`(() => { const c = document.querySelector('#island .gvol'); return !!c && !c.classList.contains('gone') && +getComputedStyle(c).opacity > .95 && c.getBoundingClientRect().height > 10 && new RegExp('${50 + k}%').test(c.textContent) })()`))
      await nap(2800); ok.push(await view() === '')
    }
    check('opened, shut and opened again 3 times (other tabs, the volume card between): every time the panel and its tab are drawn in full', ok.every(Boolean), JSON.stringify(ok)) }

  // ---- the chips still do what they did
  const p0 = toEngine.length
  const tAt = await bar.js(`(() => { const r = document.querySelector('#island .ichip[data-id=time]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  await mouse('mouseMoved', tAt[0], tAt[1]); await mouse('mousePressed', tAt[0], tAt[1], 'left', 1); await mouse('mouseReleased', tAt[0], tAt[1], 'left', 1); await nap(300)
  check('a click on a chip still keeps it open on the island (islandPin)', toEngine.slice(p0).some(m => m.t === 'prefs' && m.prefs?.islandPin?.includes('time')))
  await mouse('mouseMoved', 960, 600); await nap(900)
  await bar.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await bar.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await nap(400)

  // ---- quick settings: their own tab on the island, and the Wi-Fi and volume chips open it
  { const chip = async id => { const p = await center(`#island .ichip[data-id=${id}]`); await mouse('mouseMoved', p[0], p[1]); await mouse('mousePressed', p[0], p[1], 'left', 1); await mouse('mouseReleased', p[0], p[1], 'left', 1); await nap(800) }
    const onTab = () => bar.js(`document.querySelector('#island').dataset.view === 'panel' && document.querySelector('#island .ttab.on')?.dataset.tab === 'quick' && !!document.querySelector('#island .tqs')`)
    await chip('wifi')
    check('a tap on the Wi-Fi chip opens the island on its Quick settings tab (not the bar\'s panel)', await onTab() && await bar.js(`document.querySelector('#qs3d')?.hidden !== false`), await bar.js(`[document.querySelector('#island').dataset.view, document.querySelector('#island .ttab.on')?.dataset.tab].join()`))
    answer('quick.state', { wifi: { present: true, on: true, state: 'connected', ssid: 'Home-5G', signal: 80 }, bluetooth: { present: true, on: false, devices: [] }, radios: { airplane: false }, nightLight: { on: false }, sound: { output: { volume: 42, muted: false, name: 'Speakers (Realtek)' }, input: { muted: false, name: 'Headset mic' } }, brightness: { screens: [{ id: 'S1', name: 'Built-in screen', supported: true, value: 70 }] }, power: { canChange: true, mode: 'balanced' } }); await nap(900)
    check('it holds the quick settings: Wi-Fi, Bluetooth, airplane mode, night light, the microphone, the power mode; volume and brightness sliders; the speakers', await bar.js(`(() => { const q = document.querySelector('#island .tqs'); const k = [...q.querySelectorAll('.tqt')].map(t => t.dataset.k); return ['wifi', 'bt', 'air', 'night', 'mic', 'power'].every(x => k.includes(x)) && [...q.querySelectorAll('input[type=range]')].map(r => r.dataset.k + '=' + r.value).join() === 'vol=42,br:S1=70' && /Realtek/.test(q.querySelector('.tqout').textContent) && /Home-5G/.test(q.textContent) })()`), await bar.js(`document.querySelector('#island .tqs')?.textContent`))
    check('and the panel is tall enough for all of it (nothing cut off)', await bar.js(`(() => { const b = document.querySelector('#island .ibg').getBoundingClientRect(), f = document.querySelector('#island .tqfoot').getBoundingClientRect(); return f.bottom <= b.bottom + 1 && f.height > 10 })()`))
    await picture('24-tab-quick', [560, 0, 1360, 400])
    const q0 = barAsked.length; await bar.js(`document.querySelector('#island .tqt[data-k=bt] .tqb').click(); 1`); await nap(250)
    check('a tile switches: Bluetooth on (the same request quick settings sends)', barAsked.slice(q0).some(q => q.do === 'radio.set' && q.kind === 'bluetooth' && q.on === true) && await bar.js(`document.querySelector('#island .tqt[data-k=bt]').classList.contains('on')`))
    const s0 = barAsked.length; await bar.js(`(() => { const r = document.querySelector('#island .tqs input[data-k=vol]'); r.value = 30; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); return 1 })()`); await nap(250)
    check('the volume slider sets the volume', barAsked.slice(s0).some(q => q.do === 'sound.set' && q.volume === 30))
    const b0 = barAsked.length; await bar.js(`(() => { const r = document.querySelector('#island .tqs input[data-k="br:S1"]'); r.value = 55; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); return 1 })()`); await nap(250)
    check('and the brightness slider the screen\'s brightness', barAsked.slice(b0).some(q => q.do === 'brightness.set' && q.screen === 'S1' && q.value === 55))
    await bar.js(`document.querySelector('#island .tqt[data-k=wifi] .tqm').click(); 1`); await nap(700)
    check('the Wi-Fi tile\'s arrow opens the full quick settings on the networks in range (the island steps back)', await bar.js(`window.__quick.shown === 'quick' && window.__quick.view === 'wifi' && !document.querySelector('#qs3d').hidden`) && await view() !== 'panel')
    await bar.js(`window.__quick.close(); 1`); await mouse('mouseMoved', 960, 600); await nap(900)
    await chip('vol')
    check('a tap on the volume chip opens the same tab', await onTab())
    check('every item of the shut notch has its spot in the opened island: the song its tab, Discord and the clock in the tab row, Wi-Fi and the volume the Quick settings tab (no second copy)', await bar.js(`(() => { const seen = n => !!n && !n.hidden && n.getClientRects().length > 0; const r = document.querySelector('#island .irow'); const need = { inow: '.ttab[data-tab=music]', idisc: '.tsb[data-k=discord]', wifi: '.ttab[data-tab=quick]', vol: '.ttab[data-tab=quick]', time: '.tsb[data-k=time]' }; return Object.entries(need).every(([k, sel]) => !r.querySelector(k === 'inow' || k === 'idisc' ? '.' + k : '.ichip[data-id=' + k + ']') || seen(document.querySelector('#island .ttabs ' + sel))) && !document.querySelector('#island .tsb[data-k=wifi],#island .tsb[data-k=vol]') && /[0-9]:[0-9][0-9]/.test(document.querySelector('#island .tsb[data-k=time]').textContent) })()`), await bar.js(`[...document.querySelectorAll('#island .tsb')].map(b => b.dataset.k + (b.hidden ? '-' : '+') + b.textContent).join()`))
    await picture('25-tab-row', [560, 0, 1360, 80])
    await tab('music'); await bar.js(`document.querySelector('#island .ttab[data-tab=quick]').click(); 1`); await nap(500)
    check('its Wi-Fi spot opens the Quick settings tab', await onTab())
    await bar.js(`document.querySelector('#island .tsb[data-k=time]').click(); 1`); await nap(700)
    check('its clock opens the calendar', await bar.js(`window.__quick.shown === 'cal'`) && await view() !== 'panel')
    await bar.js(`window.__quick.close(); 1`); await nap(300)
    { const d0 = barAsked.length; await chip('vol'); await bar.js(`document.querySelector('#island .tsb[data-k=discord]').click(); 1`); await nap(300)
      check('its Discord spot brings the Discord app forward', barAsked.slice(d0).some(q => q.t === 'discord' && q.on === true)) }
    await mouse('mouseMoved', 960, 600); await nap(300)
    await bar.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await bar.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await nap(700)
    check('and it shuts as the other tabs do', await view() === '') }

  // ---- Discord in the notch: the Discord app forward (not a web panel)
  { const a0 = barAsked.length, p = await center('#island .idisc'); await mouse('mouseMoved', p[0], p[1]); await mouse('mousePressed', p[0], p[1], 'left', 1); await mouse('mouseReleased', p[0], p[1], 'left', 1); await nap(300)
    check('a click on Discord in the notch brings the Discord app forward (or starts it)', barAsked.slice(a0).some(q => q.t === 'discord' && q.on === true)) }
  await mouse('mouseMoved', 960, 600); await nap(900)

  // ---- pulling items out of the notch, with weight
  await mouse('mouseMoved', 960, 600); await nap(900)
  { const p = await center('#island .ichip[data-id=time]'); const s0 = toEngine.length
    await mouse('mouseMoved', p[0], p[1]); await mouse('mousePressed', p[0], p[1], 'left', 1)
    for (let i = 1; i <= 6; i++) { await mouse('mouseMoved', p[0] + i * 2, p[1] + i * 5, 'left'); await nap(16) }
    const bulge = (await bgBox())[3]
    check('pulling an item first stretches the notch after it (the surface bulges down)', bulge > compact[3] + 4, bulge + ' vs ' + compact[3])
    await mouse('mouseReleased', p[0] + 12, p[1] + 30, 'left', 1); await nap(900)
    check('let go before it tears: it springs home and nothing changes', (await bgBox())[3] <= compact[3] + 1 && !toEngine.slice(s0).some(m => m.t === 'prefs' && m.prefs?.islandShow), JSON.stringify(await bgBox())) }
  { const p = await center('#island .idisc')
    await mouse('mouseMoved', p[0], p[1]); await mouse('mousePressed', p[0], p[1], 'left', 1)
    for (let i = 1; i <= 24; i++) { await mouse('mouseMoved', p[0] + i * 6, p[1] + i * 14, 'left'); await nap(16) }
    await nap(120)
    check('pulled further it tears away: a lifted copy follows the hand and its gap in the notch closes', await bar.js(`!!document.querySelector('#island .ighost') && document.querySelector('#island .idisc').getBoundingClientRect().width < 12`))
    { const z = await zone(), g = await bar.js(`(() => { const r = document.querySelector('#island .ighost').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round) })()`); check('and the window keeps it in its zone wherever the hand takes it', covers(z, g), JSON.stringify(g)) }
    await picture('10-drag-tear', [560, 0, 1400, 520])
    const s1 = toEngine.length
    await mouse('mouseReleased', p[0] + 144, p[1] + 336, 'left', 1); await nap(1000)
    check('dropped away from the island, Discord is its own pill again (and no longer in the notch)', toEngine.slice(s1).some(m => m.t === 'prefs' && Array.isArray(m.prefs?.islandShow) && !m.prefs.islandShow.includes('discord')) && await bar.js(`!document.querySelector('#island .idisc') && !document.querySelector('#island .ighost')`)) }
  { const d = await bar.js(`(() => { const d = document.querySelector('#discordpill'); if (d.hidden) return null; const r = d.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
    check('its pill shows at the bar', !!d)
    if (d) { const t = await center('#island .irow'); await mouse('mouseMoved', d[0], d[1]); await mouse('mousePressed', d[0], d[1], 'left', 1); for (let i = 1; i <= 20; i++) { await mouse('mouseMoved', d[0] + (t[0] - d[0]) * i / 20, d[1] + (t[1] - d[1]) * i / 20, 'left'); await nap(16) } await mouse('mouseReleased', t[0], t[1], 'left', 1); await nap(900)
      check('dragged back onto the island, it docks into the notch again', await bar.js(`!!document.querySelector('#island .irow .idisc') && document.querySelector('#discordpill').hidden && document.querySelector('#island .idisc').getBoundingClientRect().width > 20`)) } }
  await mouse('mouseMoved', 960, 600); await nap(1800)

  // ---- the opened island: its Music tab and its Discord button are the handles to take Spotify and Discord off (the notch opens under the pointer)
  { const all = ['spotify', 'discord', 'wifi', 'vol', 'time'], redock = async () => { engine({ t: 'prefs', prefs: { islandShow: all, pillDock: [], islandDiscordOff: false } }); toBar({ t: 'prefs.sync', prefs: { islandShow: all, pillDock: [], islandDiscordOff: false } }); await mouse('mouseMoved', 960, 600); await nap(1200) }
    const openPanel = async () => { const c = await center('#island .irow'); await mouse('mouseMoved', c[0], c[1]); await nap(1000); return await view() === 'panel' }
    const pullOut = async (sel, to) => { const p = await center(sel); await mouse('mouseMoved', p[0], p[1]); await mouse('mousePressed', p[0], p[1], 'left', 1); for (let i = 1; i <= 24; i++) { await mouse('mouseMoved', p[0] + (to[0] - p[0]) * i / 24, p[1] + (to[1] - p[1]) * i / 24, 'left'); await nap(16) } await nap(150)
      const torn = await bar.js(`!!document.querySelector('#island .ighost') && document.querySelector('#island').dataset.view === 'panel'`); if (SHOTS) await picture(sel.includes('music') ? '26-pull-music-tab' : '27-pull-discord-button', [460, 0, 1460, 640])
      const s0 = toEngine.length; await mouse('mouseReleased', to[0], to[1], 'left', 1); await nap(1100); return { torn, sent: toEngine.slice(s0) } }
    const shows = (l, id) => l.some(m => m.t === 'prefs' && Array.isArray(m.prefs?.islandShow) && !m.prefs.islandShow.includes(id))
    check('the opened island opens by itself under the pointer, as before', await openPanel())
    await tab('volume'); await tab('music')
    check('a plain click on the Music tab still opens the music', await view() === 'panel' && await bar.js(`document.querySelector('#island .ttab.on')?.dataset.tab === 'music' && !!document.querySelector('#island .tmusic')`))
    { const r = await pullOut('#island .ttab[data-tab=music]', [1240, 560])
      check('the Music tab pressed and dragged tears Spotify off, the panel held open while it is pulled', r.torn)
      check('dropped away from the island, Spotify is its own floating pill (out of the notch) and the panel shuts', shows(r.sent, 'spotify') && await view() === '' && await bar.js(`!document.querySelector('#island .ighost') && !document.querySelector('#island .inow:not([hidden])')?.getClientRects().length`), JSON.stringify(r.sent.filter(m => m.t === 'prefs')) + ' ' + await view())
      if (SHOTS) await picture('28-spotify-pill', [0, 0, 1920, 1080]) }
    await redock()
    check('back on the island, the Music tab is a plain tab again', await openPanel() && await bar.js(`!!document.querySelector('#island .ttab[data-tab=music]') && document.querySelector('#island .ttab[data-tab=music]').getBoundingClientRect().width > 20`))
    { const r = await pullOut('#island .tsb[data-k=discord]', [1240, 560])
      check('the Discord button in the opened row, pressed and dragged, tears Discord off', r.torn)
      check('dropped away, Discord is its own pill at the bar (out of the notch)', shows(r.sent, 'discord') && await view() === '' && await bar.js(`!document.querySelector('#island .irow .idisc')`), JSON.stringify(r.sent.filter(m => m.t === 'prefs'))) }
    await redock()
    check('and both are back in the notch', await bar.js(`!!document.querySelector('#island .irow .idisc') && !!document.querySelector('#island .inow')`)) }
  // ---- undocked, it lands exactly where it is let go: a free pill there (kept after a reload), moved again, docked on the bar, back into the notch
  { const all = ['spotify', 'discord', 'wifi', 'vol', 'time'], reset = { islandShow: all, pillDock: [], islandDiscordOff: false, pillFree: {} }
    const redock = async () => { engine({ t: 'prefs', prefs: reset }); toBar({ t: 'prefs.sync', prefs: reset }); await mouse('mouseMoved', 960, 600); await nap(1200) }
    const mid = sel => bar.js(`(() => { const n = document.querySelector(${JSON.stringify(sel)}); if (!n || n.hidden || n.closest('.gone')) return null; const r = n.getBoundingClientRect(); return !r.width ? null : n.matches('.pcard') ? [r.right - 134, r.bottom - 25, r.left, r.top, r.right, r.bottom, r.left + r.width / 2, r.top + r.height / 2] : [r.left + r.width / 2, r.top + r.height / 2, r.left, r.top, r.right, r.bottom] })()`) /* Spotify: the centre of its resting shape (268 by 50, grown from its bottom-right corner) */
    const off = (a, b) => a && b ? Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) * 10) / 10 : 999
    const drag = async (p, to, steps = 24, shot) => { await mouse('mouseMoved', p[0], p[1]); await mouse('mousePressed', p[0], p[1], 'left', 1); for (let i = 1; i <= steps; i++) { await mouse('mouseMoved', p[0] + (to[0] - p[0]) * i / steps, p[1] + (to[1] - p[1]) * i / steps, 'left'); await nap(16) } await nap(120)
      const s0 = toEngine.length; await mouse('mouseReleased', to[0], to[1], 'left', 1); if (shot) { await nap(90); await picture(shot + '-landing', [to[0] - 260, to[1] - 140, to[0] + 260, to[1] + 140]) } await nap(900); await mouse('mouseMoved', 120, 140); await nap(700); return toEngine.slice(s0) }
    const freeOf = (l, id) => l.filter(m => m.t === 'prefs' && m.prefs?.pillFree).map(m => m.prefs.pillFree[id]).at(-1)
    await redock()
    /* Spotify: from the opened island's Music tab */
    { const c = await center('#island .irow'); await mouse('mouseMoved', c[0], c[1]); await nap(1000) }
    const A = [1300, 430], sent = await drag(await center('#island .ttab[data-tab=music]'), A, 24, '30-free-spotify')
    const sp = await mid('#pill .pcard'), fs1 = freeOf(sent, 'spotify')
    check('the Music tab dragged out and let go on empty screen: Spotify is a free pill centred where it was let go (within 2px)', off(sp, A) <= 2, JSON.stringify(sp) + ' off ' + off(sp, A))
    check('and its place is kept as a share of the screen', !!fs1 && Math.abs(fs1.x * 1920 - A[0]) < 2 && Math.abs(fs1.y * 1080 - A[1]) < 2, JSON.stringify(fs1))
    await picture('31-free-spotify', [A[0] - 260, A[1] - 140, A[0] + 260, A[1] + 140])
    /* Discord: straight from the notch */
    const B = [640, 520], sent2 = await drag(await center('#island .idisc'), B, 24, '32-free-discord')
    const dp = await mid('#discordpill')
    check('Discord pulled from the notch and let go: a free pill centred where it was let go (within 2px)', off(dp, B) <= 2 && !!freeOf(sent2, 'discord'), JSON.stringify(dp) + ' off ' + off(dp, B))
    { const z = await zone(), s = await mid('#pill .pcard'), d = await mid('#discordpill'); check('the window takes clicks on both free pills', covers(z, s?.slice(2)) && covers(z, d?.slice(2)), JSON.stringify(z.rects)) }
    /* moved again: the same pill, carried and let go somewhere else */
    const s0 = await mid('#pill .pcard'), G0 = [s0[6], s0[7]], T = [420, 330], C = [s0[0] + T[0] - G0[0], s0[1] + T[1] - G0[1]]; await drag(G0, T)
    const sp2 = await mid('#pill .pcard')
    check('a free pill dragged again moves exactly with the hand: it stays where it is let go (within 2px)', off(sp2, C) <= 2, JSON.stringify(sp2) + ' off ' + off(sp2, C))
    /* the bar hidden: the free pills are not part of it, so they stay seen and clickable */
    { await bar.js(`document.body.classList.add('barhide', 'barhid'); window.__barwin?.now?.(); 1`); await nap(300); const z = await zone(), s = await mid('#pill .pcard'), d = await mid('#discordpill')
      check('with the bar hidden, the free pills stay where they are and keep taking clicks', off(s, C) <= 2 && off(d, B) <= 2 && covers(z, s?.slice(2)) && covers(z, d?.slice(2)) && await bar.js(`getComputedStyle(document.querySelector('#discordpill')).opacity === '1'`), JSON.stringify([s, d]))
      await bar.js(`document.body.classList.remove('barhide', 'barhid'); window.__barwin?.now?.(); 1`); await nap(400) }
    /* the bar's page loaded again: both are where they were let go */
    await bar.cdp('Page.reload', {}); await until(bar, 'window.__island && window.__pill && window.__barwin && window.__ws?.up', 40000); await nap(2500)
    toBar(on); answer('quick.state', { wifi: { on: true, state: 'connected', ssid: 'Home-5G' }, sound: { output: { volume: 42, muted: false } } }); say({ t: 'media', on: true, playing: true, title: 'Slow Bloom', artist: 'Mochi & the Rain', pos: 42, dur: 180, art, app: 'spotify' }); await nap(1500)
    { const s = await mid('#pill .pcard'), d = await mid('#discordpill'); check('after a reload both free pills are back where they were let go (within 2px)', off(s, C) <= 2 && off(d, B) <= 2, JSON.stringify([s, d])) }
    /* Discord onto the bar: it docks there; Spotify onto the island: back into the notch */
    { const k = await center('#shelf3d'); const l = await drag((await mid('#discordpill')).slice(0, 2), k)
      check('a free pill dropped on the bar docks on it (no longer free)', l.some(m => m.t === 'prefs' && m.prefs?.pillDock?.includes('discord') && m.prefs.pillFree && !m.prefs.pillFree.discord), JSON.stringify(l.filter(m => m.t === 'prefs'))) }
    { const t = await center('#island .irow'); const l = await drag((await mid('#pill .pcard')).slice(0, 2), t)
      check('a free pill dropped on the island goes back into the notch', l.some(m => m.t === 'prefs' && m.prefs?.islandShow?.includes('spotify') && m.prefs.pillFree && !m.prefs.pillFree.spotify) && await bar.js(`!!document.querySelector('#island .inow') && !document.querySelector('#pill.free')`), JSON.stringify(l.filter(m => m.t === 'prefs'))) }
    await redock() }

  // ---- the island on: every notification (chat or not) shows in the island only, one after another, none at the bottom right
  { ev('notes.changed', { source: 'none', unread: 0 }); await nap(300) /* the list is there (this page's shell answers nothing else) */
    const N = [{ id: 81, app: 'Outlook', title: 'Dana Ortiz', lines: ['Lunch moved to 1:30'] }, { id: 82, app: 'Windows Security', title: 'Scan finished', lines: ['No threats found'] }, { id: 83, app: 'WhatsApp', title: 'sam', lines: ['on my way'] }].map(n => ({ ...n, time: Date.now() }))
    N.forEach((n, i) => ev('note.added', { note: n, pop: true, unread: 10 + i })); await nap(900)
    const title = () => bar.js(`document.querySelector('#island .gmsg .gtx b')?.textContent || ''`)
    const none = () => bar.js(`!document.querySelector('#note3d .nt:not(.gone)')`)
    check('three notifications from three apps: the first shows in the island, the other two wait their turn', await view() === 'message' && await title() === 'Dana Ortiz' && await bar.js(`window.__island.glance.waiting()`) === 2, await view() + ' ' + await title())
    check('and none pops up at the bottom right', await none())
    await picture('29-note-queue-1')
    await bar.js(`document.querySelector('#island .gmsg').click(); 1`); await nap(800)
    check('the next takes its place (a system notification, not a chat)', await view() === 'message' && await title() === 'Scan finished' && await none(), await title())
    await mouse('mouseMoved', 960, 600); await nap(6600)
    check('and by itself, the one after', await view() === 'message' && await title() === 'sam' && await none(), await view() + ' ' + await title())
    await picture('29-note-queue-3')
    await nap(6600)
    check('the last goes: the notch is back, nothing stuck, nothing waiting', await view() === '' && await bar.js(`window.__island.glance.waiting()`) === 0)
    check('the notification list still records all three', await bar.js(`(() => { const l = (window.__notes?.list() || []).map(n => n.id); return [81, 82, 83].every(i => l.includes(i)) })()`), await bar.js(`JSON.stringify((window.__notes?.list() || []).map(n => n.id))`)) }

  // ---- a Discord call (the Discord app's own connection tells who is in it): faces in the notch, the call card
  const pfp = c => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${c}"/><circle cx="32" cy="27" r="13" fill="#fff" opacity=".85"/><rect x="14" y="44" width="36" height="20" rx="10" fill="#fff" opacity=".85"/></svg>`)
  const people = [['100', 'you', '#e58a3a'], ['101', 'mia', '#9aa4b8'], ['102', 'leo', '#8f6cd8'], ['103', 'sam', '#2f2f36']].map(([id, name, c]) => ({ id, name, avatar: pfp(c), mute: false, deaf: false, speaking: false, me: id === '100' }))
  const callMsg = p => ({ t: 'discord.call', on: true, channel: { id: '900', name: 'late night' }, me: '100', people: p })
  toBar(callMsg(people)); await nap(500)
  check('in a call, Discord in the notch becomes the faces of the people in it', await bar.js(`document.querySelector('#island .idisc').classList.contains('incall') && document.querySelectorAll('#island .idisc .idfaces .cface').length === 4`))
  toBar(callMsg(people.map(p => p.id === '102' ? { ...p, speaking: true } : p.id === '103' ? { ...p, mute: true } : p))); await nap(300)
  check('a green ring on whoever talks, a red dot on anyone muted', await bar.js(`document.querySelector('#island .idfaces .cface[data-id="102"]').classList.contains('talk') && document.querySelector('#island .idfaces .cface[data-id="103"]').classList.contains('muted') && !document.querySelector('#island .idfaces .cface[data-id="101"]').classList.contains('talk')`))
  await picture('19-notch-call')
  { const p = await center('#island .idisc'); await mouse('mouseMoved', p[0], p[1]); await mouse('mousePressed', p[0], p[1], 'left', 1); await mouse('mouseReleased', p[0], p[1], 'left', 1); await nap(900) }
  check('its click opens the call card: the faces large, the clock at the right, your own mute, deafen and leave', await view() === 'call' && await bar.js(`(() => { const c = document.querySelector('#island .gcall'); return !!c && c.querySelectorAll('.cfaces .cface.big').length === 4 && !!c.querySelector('.ctime') && c.querySelectorAll('.cbtn').length === 4 && c.querySelector('.cface.big[data-id="102"]').classList.contains('talk') })()`))
  await picture('20-call-card')
  { const e0 = toEngine.length; await bar.js(`document.querySelectorAll('#island .gcall .cbtn')[0].click(); 1`); await nap(150)
    check('mute is one command to Discord, pressed by you', toEngine.slice(e0).filter(m => m.t === 'discord.rpc.mute').length === 1 && toEngine.slice(e0).find(m => m.t === 'discord.rpc.mute').on === true)
    await bar.js(`document.querySelector('#island .gcall .cbtn.leave').click(); 1`); await nap(150)
    check('leave: one command to leave the call', toEngine.slice(e0).filter(m => m.t === 'discord.rpc.leave').length === 1) }
  toBar({ t: 'discord.call', on: false, people: [] }); await nap(600)
  check('the call over: the card goes and Discord is its badge again', await view() === '' && !/incall/.test(await bar.js(`document.querySelector('#island .idisc').className`)))

  // ---- Discord present: its logo is in the notch whenever the Discord app is open (even if it was never put there), the call's faces too
  toBar({ t: 'prefs.sync', prefs: { islandShow: ['spotify', 'wifi', 'vol', 'time'] } }); await nap(500)
  check('with Discord closed and not chosen for the island, it is not in the notch', await bar.js(`!document.querySelector('#island .irow .idisc')`))
  toBar({ t: 'discord', on: true, count: 2 }); await nap(600)
  check('the Discord app open: its logo docks in the notch, lit, with the unread dot; no pill beside it', await bar.js(`(() => { const d = document.querySelector('#island .irow .idisc'); return !!d && d.classList.contains('on') && d.classList.contains('new') && !!d.querySelector('.idbadge svg') && d.getBoundingClientRect().width > 16 && document.querySelector('#discordpill').hidden })()`))
  await picture('19b-notch-discord')
  toBar(callMsg(people)); await nap(500)
  check('and in a call its faces show there', await bar.js(`document.querySelectorAll('#island .irow .idisc.incall .idfaces .cface').length === 4`))
  toBar({ t: 'discord.call', on: false, people: [] }); toBar({ t: 'discord', on: false, count: 0 }); await nap(500)
  toBar({ t: 'prefs.sync', prefs: { islandShow: ['spotify', 'discord', 'wifi', 'vol', 'time'] } }); await nap(500)
  await mouse('mouseMoved', 960, 600); await nap(900)

  // ---- the hidden line
  toBar({ t: 'prefs.sync', prefs: { islandHidden: true } }); await nap(900)
  { const b = await bgBox(); check('hidden: the notch shrinks to a thin line at the top edge', b[1] === 0 && b[3] - b[1] <= 8 && b[2] - b[0] < 200, JSON.stringify(b) + JSON.stringify(await bar.js(`window.__island.why()`))) }
  await picture('21-hidden-line', [760, 0, 1160, 60])
  { const c = await bar.js(`(() => { const r = document.querySelector('#island .ibg').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 3] })()`); await mouse('mouseMoved', c[0], c[1]); await nap(900)
    check('the pointer coming opens it again', !(await bar.js(`document.querySelector('#island').classList.contains('thin')`)) && (await bgBox())[3] > 30) }
  await mouse('mouseMoved', 960, 600); await nap(1500)
  check('and away, it is a line again', await bar.js(`document.querySelector('#island').classList.contains('thin')`))
  toBar({ t: 'prefs.sync', prefs: { islandHidden: false } }); await nap(700)

  // ---- over a full-screen game
  ev('fullscreen', { device: '\\\\.\\DISPLAY1', on: true, hwnd: 777, app: 'game' }); await nap(900)
  check('over a full-screen game the island stays: the song, Discord and the clock, not Wi-Fi, volume or its close control', await bar.js(`(() => { const v = s => { const n = document.querySelector(s); return !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' }; return JSON.stringify([document.body.classList.contains('full3d'), v('#island'), v('#island .inow'), v('#island .ichip[data-id=time]'), !v('#island .ichip[data-id=wifi]'), !v('#island .isw')]) })()`) === '[true,true,true,true,true,true]', await bar.js(`document.body.className + ' | ' + document.querySelector('#island').className + ' | ' + [...document.querySelectorAll('#island .irow>*')].map(n => n.className + ':' + getComputedStyle(n).display).join(',')`))
  { const z = await zone(), b = await bar.js(`(() => { const r = document.querySelector('#island').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round) })()`), r = z.rects.find(r => r[0] <= b[0] + 1 && r[2] >= b[2] - 1 && r[1] <= b[1] + 1)
    check('and only its own outline takes clicks: beside it, the game gets them', !!r && r[0] >= b[0] - 12 && r[2] <= b[2] + 12 && r[3] <= b[3] + 12, JSON.stringify(r) + ' ' + JSON.stringify(b)) }
  ev('note.added', { note: { id: 73, app: 'Discord', title: 'mia', lines: ['gg'], time: Date.now() }, pop: true, unread: 3 }); await nap(600)
  check('quiet in games: a message does not drop down over it', await view() === '')
  await picture('22-over-game')
  ev('fullscreen', { device: '\\\\.\\DISPLAY1', on: false }); await nap(600)

  // ---- its settings page
  await bar.js(`window.__winset?.open('desk'); 1`); await nap(1200)
  check('Windows settings > Workstation has the island\'s own choices, each said in one line', await bar.js(`(() => { const m = document.querySelector('#winset .isl-set'); if (!m) return false; const t = [...m.querySelectorAll('label.set b, .ws-row b')].map(b => b.textContent); return ['Island', 'Open when the pointer comes', 'Hidden line', 'Stay over full-screen games', 'Quiet in games', 'Screen', 'Show Discord calls', 'Client secret'].every(x => t.includes(x)) })()`))
  if (SHOTS) { const r = await bar.js(`(() => { const w = document.querySelector('#winset'); const r = (w.querySelector('.ws-frame') || w).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round) })()`); await bar.js(`document.querySelector('#winset .isl-set')?.scrollIntoView({ block: 'start' }); 1`); await nap(300); save('23-settings', await crop(r, 1)) }
  await bar.js(`window.__winset?.close?.(); 1`); await nap(500)

  // ---- Less motion: only fades
  await bar.js(`document.body.classList.add('lessmotion'); 1`)
  ev('quick.changed', { what: 'sound', sound: { output: { volume: 20, muted: false } } }); await nap(60)
  check('Less motion: the card comes with no stretch (the surface is put straight in place)', await view() === 'vol' && await bar.js(`document.querySelector('#island .ibg').getAnimations().length === 0`))
  await nap(2400); await bar.js(`document.body.classList.remove('lessmotion'); 1`)

  // ---- idle is idle
  await nap(800)
  check('at rest nothing animates on the island but the little song bars', await bar.js(`document.querySelector('#island').getAnimations({ subtree: true }).every(a => a.animationName === 'ibar')`))
  await bar.js(`(window.__wvL || []).forEach(f => f({ data: ${JSON.stringify({ t: 'media', on: true, playing: false, title: 'Window Light', artist: 'Mochi & the Rain', pos: 20, dur: 196, app: 'spotify' })} })); 1`); await nap(300) /* straight to the bar's page, so an error on the way shows */
  { const l = await bar.js(`document.querySelector('#island').getAnimations({ subtree: true }).map(a => (a.animationName || a.transitionProperty || 'js') + '@' + (a.effect?.target?.className?.baseVal ?? a.effect?.target?.className) + '<' + a.effect?.target?.parentElement?.parentElement?.className + ':' + a.playState + ':' + getComputedStyle(a.effect.target).animationName).join()`); check('paused: nothing at all', !l, l + ' ' + await bar.js(`document.querySelector('#island').className + ' cards:' + document.querySelectorAll('#island .gcard').length + ' ' + document.querySelector('#island .ixp').innerHTML.slice(0, 200)`)) }
  // ---- an urgent note with its own buttons (an alarm): both on the island's card, it stays until one is pressed, which sends its action
  { toBar({ t: 'prefs.sync', prefs: { island: true } }); await nap(300)
    ev('note.added', { note: { id: 85, app: 'Clock', title: 'Alarm', lines: ['7:00 AM  Wake up'], scenario: 'alarm', buttons: [{ id: 'snooze', content: 'Snooze', how: 'system', args: 'snooze' }, { id: 'dismiss', content: 'Dismiss', how: 'system', args: 'dismiss' }], time: Date.now() }, pop: true, unread: 30 }); await nap(900)
    const btns = () => bar.js(`[...document.querySelectorAll('#island .gmsg .gacts .btn')].map(b => b.textContent).join()`)
    check('an alarm with two buttons shows both on the island card (and not at the bottom right)', await view() === 'message' && /^Snooze,Dismiss(,Open)?$/.test(await btns()) && await bar.js(`!document.querySelector('#note3d .nt:not(.gone)')`), await view() + ' ' + await btns())
    { const b = await bgBox(), z = await zone(); check('the card grows to fit them, and its whole place takes clicks', b[3] - b[1] >= 120 && covers(z, b), JSON.stringify(b)) }
    await picture('30-alarm', [560, 0, 1360, 260])
    await mouse('mouseMoved', 960, 600); await nap(8000)
    check('it stays until a button is pressed (no time-out, as the pop-up)', await view() === 'message' && /^Snooze,Dismiss(,Open)?$/.test(await btns()))
    const a0 = barAsked.length, p = await center('#island .gacts .btn'); await mouse('mouseMoved', p[0], p[1]); await mouse('mousePressed', p[0], p[1], 'left', 1); await mouse('mouseReleased', p[0], p[1], 'left', 1); await nap(200)
    answer('notes.open', { way: 'snooze', minutes: 10 }); await mouse('mouseMoved', 960, 600); await nap(900)
    check('pressing Snooze sends its action and the card goes', barAsked.slice(a0).some(q => q.do === 'notes.open' && q.note === 85 && q.button === 'snooze') && await view() === '', JSON.stringify(barAsked.slice(a0).filter(q => q.t === 'shell.do'))) }

  // ---- the island off: notifications pop up at the bottom right, as before
  { const off = { t: 'prefs.sync', prefs: { island: false } }; toBar(off); toDesk(off); await nap(700)
    ev('note.added', { note: { id: 91, app: 'Outlook', title: 'Dana Ortiz', lines: ['See you there'], time: Date.now() }, pop: true, unread: 20 }); await nap(900)
    check('with the island off a notification pops up at the bottom right, as before (and not in the island)', await bar.js(`!!document.querySelector('#note3d .nt[data-id="91"]') && document.querySelector('#island').hidden`)) }
  check('the bar\'s page threw no error', !logs.length, logs.join('\n').slice(0, 800))

  // ---- pictures side by side with the reference
  if (SHOTS) await beside()

  // a strip of the notch opening: the message sent, every animation on the island held at each moment in turn and drawn
  async function strip(name, msg) {
    await bar.js(`(() => { window.__island.glance.hold(true); (window.__wvL || []).forEach(f => f({ data: ${JSON.stringify(msg)} })); const l = document.querySelector('#island').getAnimations({ subtree: true }).filter(a => a.animationName !== 'ibar'); window.__held = l; l.forEach(a => a.pause()); return l.length })()`)
    const T = [0, 40, 80, 130, 190, 260, 360, 520, 800], shots = []
    for (const t of T) { await bar.js(`(window.__held || []).forEach(a => { try { a.currentTime = ${t} } catch {} }); 1`); await nap(60); if (SHOTS) shots.push(await crop([600, 0, 1320, 200], 1)) }
    await bar.js(`(window.__held || []).forEach(a => { try { a.finish() } catch {} }); window.__held = null; 1`)
    if (!SHOTS) return
    const out = await comp.js(`(async () => { const ld = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s }); const l = await Promise.all(${JSON.stringify(shots)}.map(ld)); const c = document.createElement('canvas'); c.width = 720; c.height = 200 * l.length + 4 * l.length; const g = c.getContext('2d'); g.fillStyle = '#333'; g.fillRect(0, 0, c.width, c.height); l.forEach((i, k) => { g.drawImage(i, 0, k * 204); g.fillStyle = '#ff2bd6'; g.font = '600 14px Segoe UI'; g.fillText(${JSON.stringify(T)}[k] + ' ms', 8, k * 204 + 190) }); return c.toDataURL('image/png').split(',')[1] })()`)
    save(name, out)
  }
  // the bar's see-through page over the desktop's page, cut to [l, t, r, b] and scaled
  async function crop(r, k = 2) {
    const top = (await bar.cdp('Page.captureScreenshot', { format: 'png' })).result.data, back = (await desk.cdp('Page.captureScreenshot', { format: 'png' })).result.data
    return comp.js(`(async () => { const ld = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s }); const [a, b] = await Promise.all([ld('${back}'), ld('${top}')]); const c = document.createElement('canvas'), w = ${r[2] - r[0]}, h = ${r[3] - r[1]}; c.width = w * ${k}; c.height = h * ${k}; const g = c.getContext('2d'); g.drawImage(a, ${r[0]}, ${r[1]}, w, h, 0, 0, c.width, c.height); g.drawImage(b, ${r[0]}, ${r[1]}, w, h, 0, 0, c.width, c.height); return c.toDataURL('image/png').split(',')[1] })()`)
  }
  function save(name, b64) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'island-' + name + '.png'), Buffer.from(b64, 'base64')) }
  async function picture(name, r = [600, 0, 1320, 240]) { if (!SHOTS) return; save(name, await crop(r)) }
  async function beside() {
    const T = process.env.TEMP || os.tmpdir(), ref = f => { const p = path.join(T, f); return fs.existsSync(p) ? 'data:image/jpeg;base64,' + fs.readFileSync(p).toString('base64') : null }
    const ours = n => { const p = path.join(SHOTS, 'island-' + n + '.png'); return fs.existsSync(p) ? 'data:image/png;base64,' + fs.readFileSync(p).toString('base64') : null }
    const rows = [[ref('island-ref-1.jpg'), [300, 270, 650, 385], ours('5-message'), 'message (reel)'], [ref('island-ref-music-message.jpg'), [700, 55, 1185, 140], ours('5-message'), 'message (site)'], [ref('island-ref-music-message.jpg'), [60, 55, 590, 265], ours('8-music'), 'music (site)'], [ref('island-ref-compact.jpg'), [500, 150, 765, 190], ours('1-compact'), 'compact notch (site)'], [ref('island-ref-call.jpg'), [370, 180, 895, 290], ours('20-call-card'), 'call (site)']].filter(r => r[0] && r[2])
    if (!rows.length) return
    const out = await comp.js(`(async () => { const ld = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = s }); const R = ${JSON.stringify(rows)}; const H = 300, W = 1500; const c = document.createElement('canvas'); c.width = W; c.height = R.length * (H + 30); const g = c.getContext('2d'); g.fillStyle = '#1a1a1d'; g.fillRect(0, 0, c.width, c.height); for (let k = 0; k < R.length; k++) { const [a, r, b, label] = R[k]; const A = await ld(a), B = await ld(b); const y = k * (H + 30) + 26; const sw = r[2] - r[0], sh = r[3] - r[1], s = Math.min(720 / sw, H / sh); g.drawImage(A, r[0], r[1], sw, sh, 0, y, sw * s, sh * s); const t = Math.min(740 / B.width, H / B.height); g.drawImage(B, 0, 0, B.width, B.height, 760, y, B.width * t, B.height * t); g.fillStyle = '#ddd'; g.font = '600 15px Segoe UI'; g.fillText('reference: ' + label, 4, y - 8); g.fillText('ours', 764, y - 8) } return c.toDataURL('image/png').split(',')[1] })()`)
    save('0-beside-reference', out)
  }
} catch (e) { check('the checks ran without an error', false, e.stack) }
finally { try { ed.kill() } catch {} try { E.kill() } catch {} web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
