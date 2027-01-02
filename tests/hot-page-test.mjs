// Look changes land without reloading the desktop window (hot.js). The real screen in headless Edge, the real engine on temp data.
// Checks: the window never navigates; the fresh copy cannot be clicked or take the keyboard while it starts; what you type meanwhile, the
// part you were in and the keyboard come across; every frame shows a whole page (never nothing); no frames or listeners pile up; a copy
// that breaks while starting is dropped and the page you see stays, still working; a style change stays on the page; the bar's own window
// keeps its shape through a swap and shows one bar, not two.
//   node tests/hot-page-test.mjs           (needs Microsoft Edge)
//   node tests/hot-page-test.mjs --shots   (also saves pictures in shots\: before, during and after a swap, and the bar's window after one)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(ROOT, 'shots') : null
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 1500))) }
if (!EDGE) { console.log('skip  Microsoft Edge is not installed'); process.exit(0) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hot-page-')), data = path.join(tmp, 'data'); fs.mkdirSync(data); fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true }))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
let broken = false /* the next copy's app.js fails as it starts */
/* an old window: its first page started with the hot.js before this one (Grok's, ca2dbbd), as the live screen's pages will have when this lands */
const OLD_HOT = (() => { const r = spawnSync('git', ['-C', ROOT, 'show', 'ca2dbbd:app/looks/shared/hot.js'], { encoding: 'utf8' }); return r.status === 0 ? r.stdout : null })(); let oldHot = 0
const web = http.createServer((q, s) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (oldHot > 0 && p === '/shared/hot.js' && OLD_HOT) { oldHot--; s.writeHead(200, { 'Content-Type': 'text/javascript' }); return s.end(OLD_HOT) } if (broken && p === '/shared/app.js') { s.writeHead(200, { 'Content-Type': 'text/javascript' }); return s.end('throw new Error("a broken copy")') } const f = path.join(LOOKS, p); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_GROK: path.join(HERE, 'stand-ins/grok.js'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(EDGE, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' })
const shots = []
try {
  let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  let n = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id) } else onEvent(m) }
  const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  let logs = [], live = false, navs = 0, bar = false, zones = []
  let held = []
  const toPage = m => live ? cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` }) : held.push(m) /* kept until the page listens */
  const goLive = async () => { live = true; for (const m of held.splice(0)) await toPage(m) }
  function onEvent(m) {
    if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') {
      const s = m.params.payload; if (s[0] === 'E') return void E.stdin.write(s.slice(1) + '\n')
      let q; try { q = JSON.parse(s.slice(1)) } catch { return }
      if (q.t === 'bar.zone') zones.push({ at: Date.now(), rects: q.rects })
      if (q.t === 'ready') E.stdin.write('{"t":"hello"}\n') /* as Workstation.cs does for every page */
      if (q.t === 'ready' && bar) { toPage({ t: 'covered', on: false }); toPage({ t: 'shell', on: true, device: '\\\\.\\DISPLAY1', barwin: true }) } /* as Workstation.cs answers the bar's page */
    }
    if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) navs++
    if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
  }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setFocusEmulationEnabled', { enabled: true }) /* the window has the keyboard, as the desktop does */
  /* the window's webview, as WebView2 gives it: on the window's own page only (a frame reaches it through its parent, as link.js does) */
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `if (window === window.top) { window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) }, removeEventListener: (t, f) => { if (t === 'message') window.__wvL = (window.__wvL ?? []).filter(x => x !== f) } } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  const until = async (f, ms = 20000) => { for (let i = 0; i < ms / 100; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(100) } return null }
  const shot = async name => { if (!SHOTS) return; const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'hot-' + name + '.png'), Buffer.from(r.result.data, 'base64')); shots.push('hot-' + name + '.png') }
  const base = `http://127.0.0.1:${web.address().port}`
  /* who listens on the webview: every listener's own page (its realm), and whether that page is gone (a leak) or awake (it hears) */
  const EARS = `(() => { const wins = [], walk = w => { wins.push(w); for (let i = 0; i < w.frames.length; i++) try { walk(w.frames[i]) } catch {} }; walk(window); const asleep = w => { for (let i = 0; i < 8; i++) { if (w.__asleep) return true; if (w === w.parent || w.frameElement?.hasAttribute('data-hot')) return false; w = w.parent } return false }; const l = window.__wvL ?? []; let leaked = 0, awake = 0; for (const f of l) { const g = wins.find(w => { try { return Object.getPrototypeOf(f) === w.Function.prototype } catch { return false } }); if (!g) { leaked++; continue } if (!asleep(g)) awake++ } return { all: l.length, leaked, awake } })()`
  const W = `document.getElementById('hot')?.contentWindow`, WW = `document.getElementById('hot').contentWindow`, settled = `!!(window.__hot && !__hot.busy && !__hot.pending && !document.querySelector('iframe[data-hot-old]'))`
  /* every frame, is a whole page showing? The window's own page, or a copy that is up, fully faded in (or the old one under a copy fading in) */
  const watch = `(() => { window.__blank = 0; window.__frames = 0; const f = () => { window.__frames++; const top = getComputedStyle(document.body).display !== 'none', l = [...document.querySelectorAll('iframe')].filter(x => x.id === 'hot' || x.dataset.hotOld); const ok = top || l.some(x => +getComputedStyle(x).opacity > .99 && x.contentWindow?.__ws?.up) || l.length > 1 && l.some(x => x.dataset.hotOld && x.contentWindow?.__ws?.up); if (!ok) window.__blank++; if (!window.__stopWatch) requestAnimationFrame(f) }; window.__stopWatch = false; requestAnimationFrame(f); return true })()`

  await cdp('Page.navigate', { url: base + '/jarvis/index.html' })
  for (let i = 0; i < 80 && !await js('!!(window.__wvL && window.__wvL.length)').catch(() => false); i++) await nap(100)
  await goLive(); E.stdin.write('{"t":"hello"}\n{"t":"team.look"}\n')
  const ready = await until('!!(window.__ws && __ws.up && __ws.snap && window.__look && document.querySelector("#say"))', 25000)
  check('the desktop is up', !!ready, logs.join('\n') + errs.slice(-400))
  await nap(2500); await shot('1-before')
  const heap = async () => { await cdp('HeapProfiler.enable'); for (let i = 0; i < 3; i++) { await cdp('HeapProfiler.collectGarbage'); await nap(250) } return (await cdp('Runtime.getHeapUsage')).result?.usedSize ?? 0 }
  const h0 = await heap() /* one whole page */
  const href = await js('location.href'), ears0 = await js(EARS), loads = navs
  await js(`window.__stay = 1; const s = document.querySelector('#say'); s.value = 'keep this draft'; s.oninput?.(); true`)
  await js(`window.__askOpen?.(true); true`); await nap(900) /* the typing bar open, as you would have it to type */
  const typing0 = await until(`(() => { const s = document.querySelector('#say'); s.focus(); return !document.body.classList.contains('askshut') && document.activeElement === s })()`, 5000)
  await js(watch)
  const focus0 = await js(`({ active: document.activeElement?.id, typing: !document.body.classList.contains('askshut'), key: !!document.getElementById('tiffany3d'), cls: document.body.className })`)

  // ---- a swap
  await toPage({ t: 'reload' })
  const started = await until(`!!(window.__hot?.pending)`, 3000)
  const meanwhile = await js(`(() => { const f = [...document.querySelectorAll('iframe')].at(-1); return { inert: !!f?.inert, pe: f && getComputedStyle(f).pointerEvents, under: document.elementFromPoint(960, 1000)?.tagName, active: document.activeElement?.id } })()`)
  await until(`!!(document.querySelectorAll('iframe').length && [...document.querySelectorAll('iframe')].at(-1).contentWindow?.__hotRan)`, 20000) /* its start has run (and focused its own box) */
  const still = await js(`({ active: document.activeElement?.id, focusedFrame: document.activeElement?.tagName })`)
  await cdp('Input.insertText', { text: ', and more typed while it started' }) /* real typing: it goes where the keyboard is */
  check('while the fresh copy starts it cannot be clicked or take the keyboard', !!started && meanwhile.inert && meanwhile.pe === 'none' && meanwhile.under !== 'IFRAME' && still.active === 'say' && !!typing0, JSON.stringify({ typing0, focus0, started, meanwhile, still }))
  if (SHOTS) { await until(`+getComputedStyle(document.getElementById('hot') ?? document.body).opacity < .9 && !!document.getElementById('hot')`, 20000); await shot('2-fading-in') }
  const swapped = await until(`${settled} && !!${W}?.__ws?.up`, 25000)
  const after = await js(`(() => { const w = ${W}, d = w?.document; return { stay: window.__stay, href: location.href, frames: document.querySelectorAll('iframe#hot').length, all: [...document.querySelectorAll('iframe')].filter(f => f.id === 'hot' || f.dataset.hotOld).length, draft: d?.querySelector('#say')?.value ?? '', keys: d?.hasFocus() && d.activeElement?.id, typing: !!d && !d.body.classList.contains('askshut') /* the typing bar is there, not put away (the Alongside edition never puts it away) */, asleep: !!window.__asleep, topShown: getComputedStyle(document.body).display !== 'none', ears: 0 } })()`)
  check('a look change does not navigate the desktop window', !!swapped && navs === loads && after.href === href && after.stay === 1, JSON.stringify({ swapped, navs, loads, after }))
  check('the fresh copy takes over with the typing bar open, what was typed (even while it started) and the keyboard', after.frames === 1 && after.all === 1 && after.asleep && !after.topShown && after.draft === 'keep this draft, and more typed while it started' && after.keys === 'say' && after.typing, JSON.stringify(after))
  await nap(600); await shot('3-after')
  await nap(2500); const ears1 = await js(EARS) /* its game mode frame has come up by now */

  // ---- the part you were in comes back; again and again, nothing piles up
  await js(`${WW}.__stay = 2; ${WW}.__go('pc'); true`); await nap(1500)
  await toPage({ t: 'reload' })
  await until(`!!window.__hot?.pending`, 3000)
  const again = await until(`${settled} && ${W}?.__stay !== 2 && !!${W}?.__ws?.up`, 25000)
  const second = await js(`(() => { const w = ${W}; return { stay: window.__stay, part: w?.__ws?.focus, frames: document.querySelectorAll('iframe').length, href: location.href, ears: window.__wvL.length } })()`)
  check('a later look change comes back to the part you were in', !!again && second.part === 'pc' && second.stay === 1 && second.href === href, JSON.stringify({ again, second }))
  await shot('4-part-kept')
  await js(`${WW}.__go('core'); true`); await nap(800)
  for (let i = 0; i < 3; i++) { await toPage({ t: 'reload' }); await until(`!!window.__hot?.pending`, 3000); await until(`${settled} && !!${W}?.__ws?.up`, 25000) }
  await nap(2500); const many = await js(`({ frames: document.querySelectorAll('iframe#hot').length, old: document.querySelectorAll('iframe[data-hot-old]').length, ears: ${EARS} })`)
  check('five swaps later: one copy, no listener left behind, and only the page you see hears', many.frames === 1 && many.old === 0 && many.ears.leaked === 0 && many.ears.all === ears1.all && many.ears.awake >= 1 && many.ears.awake <= 2 && navs === loads, JSON.stringify({ many, ears0, ears1, navs, loads }))
  const h1 = await heap()
  for (let i = 0; i < 3; i++) { await toPage({ t: 'reload' }); await until(`!!window.__hot?.pending`, 3000); await until(`${settled} && !!${W}?.__ws?.up`, 25000) }
  await nap(2500); const h2 = await heap(), MB = x => Math.round(x / 1048576)
  check('three more swaps and the memory does not grow by pages', h2 - h1 < h0 * .35, JSON.stringify({ onePage: MB(h0) + ' MB', afterFive: MB(h1) + ' MB', afterEight: MB(h2) + ' MB' }))
  console.log(`      memory: one page ${MB(h0)} MB, after five swaps ${MB(h1)} MB, after eight ${MB(h2)} MB`)
  /* two look changes at once (the engine and a broken screen's restart, say): one swap after the other, never two copies at once */
  await toPage({ t: 'reload' }); await nap(80); await toPage({ t: 'reload' })
  let most = 0; for (let i = 0; i < 300; i++) { const k = await js(`[...document.querySelectorAll('iframe')].filter(f => f.parentElement === document.documentElement).length`).catch(() => 0); most = Math.max(most, k); if (i > 20 && await js(settled).catch(() => false)) break; await nap(100) }
  await nap(2500); const twice = await js(`({ frames: [...document.querySelectorAll('iframe')].filter(f => f.parentElement === document.documentElement).length, ears: ${EARS} })`)
  check('two look changes at once: one copy at a time, and it settles', most <= 2 && twice.frames === 1 && twice.ears.leaked === 0 && twice.ears.awake <= 2, JSON.stringify({ most, twice, ears1 }))
  await js(`window.__stopWatch = true; true`)
  const blank = await js(`({ blank: window.__blank, frames: window.__frames })`)
  check('every frame through all of it showed a whole page, never nothing', blank.frames > 60 && blank.blank === 0, JSON.stringify(blank))
  check('the swaps wrote no errors', !logs.length, logs.map(x => x.split('\n').slice(0, 3).join(' ')).join(' || '))

  // ---- a style change stays on the same page
  const beforeRestyle = await js(`${W}.document.querySelector('link[rel=stylesheet]')?.href || ''`)
  await toPage({ t: 'restyle' }); await nap(400)
  const restyled = await js(`(() => { const d = ${W}.document; return { href: d.querySelector('link[rel=stylesheet]')?.href || '', frames: document.querySelectorAll('iframe#hot').length, stay: window.__stay, nav: location.href } })()`)
  check('a style change stays on the same page', restyled.frames === 1 && restyled.stay === 1 && restyled.nav === href && restyled.href !== beforeRestyle && /[?&]v=/.test(restyled.href), JSON.stringify({ beforeRestyle, restyled }))

  // ---- a copy that breaks while starting: dropped, and the page you see stays and still works
  await js(`${WW}.__stay = 7; ${WW}.document.querySelector('#say').value = 'still here'; true`)
  broken = true; logs = []
  await toPage({ t: 'reload' })
  const tried = await until(`!!window.__hot?.pending`, 3000)
  const dropped = await until(`!window.__hot.pending && !window.__hot.busy`, 22000); broken = false
  const kept = await js(`(() => { const w = ${W}; return { stay: w?.__stay, frames: [...document.querySelectorAll('iframe')].filter(f => f.parentElement === document.documentElement).length, say: w?.document.querySelector('#say')?.value, shown: getComputedStyle(document.getElementById('hot')).opacity, ears: ${EARS} } })()`)
  await toPage({ t: 'toast', text: 'heard after a broken copy' }); await nap(300)
  const hears = await js(`${W}.document.getElementById('toast')?.textContent ?? ''`)
  check('a copy that breaks while starting is dropped: the page you see stays, hears, and nothing is left', !!tried && !!dropped && kept.stay === 7 && kept.frames === 1 && kept.say === 'still here' && kept.shown === '1' && kept.ears.leaked === 0 && kept.ears.awake <= 2 && /heard after a broken copy/.test(hears), JSON.stringify({ tried, dropped, kept, hears, logs }))
  logs = []

  // ---- the bar's own window: its shape comes from the fresh copy with no gap, and only one bar shows
  bar = true; live = false; zones = []; held = []
  await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }) /* as WebView2's see-through background */
  await cdp('Page.navigate', { url: base + '/jarvis/index.html?s=0&n=1&bar=1' })
  for (let i = 0; i < 80 && !await js('!!(window.__wvL && window.__wvL.length)').catch(() => false); i++) await nap(100)
  await goLive(); E.stdin.write('{"t":"hello"}\n')
  const barUp = await until('!!(window.__ws?.up && window.__bar3d?.on && window.__barwin)', 30000)
  await nap(2500); const z0 = zones.at(-1)?.rects ?? []
  await toPage({ t: 'reload' }); const t1 = Date.now()
  await until(`!!window.__hot?.pending`, 3000)
  const barSwapped = await until(`${settled} && !!${W}?.__bar3d?.on`, 25000)
  await nap(1500)
  const emptied = zones.filter(z => z.at > t1 && !z.rects.length).length, z1 = zones.at(-1)?.rects ?? []
  const barAfter = await js(`(() => { const d = ${W}?.document; return { topShown: getComputedStyle(document.body).display !== 'none', bars: [document, d].filter(x => x && x.defaultView.getComputedStyle(x.body).display !== 'none' && x.querySelector('#shelf3d')).length } })()`)
  check('the bar\'s window keeps its shape through a swap and shows one bar', !!barUp && !!barSwapped && z0.length > 0 && z1.length > 0 && !emptied && barAfter.bars === 1 && !barAfter.topShown, JSON.stringify({ barUp, barSwapped, z0, z1, emptied, barAfter }))
  await shot('5-bar-window-after')
  check('the bar\'s window wrote no errors', !logs.length, logs.join('\n'))
  // ---- an old window (its first page runs the hot.js before this one, as the live screen's do until Workstation starts again): the copy does
  //      the rest itself. Nothing can be clicked while it starts, it shows only when ready, typing comes across, and no ghost of the old page stays
  if (!OLD_HOT) console.log('skip  an old window: ca2dbbd is not in this repository')
  else for (const barPage of [false, true]) {
    const what = barPage ? 'the bar\'s window' : 'the desktop'
    bar = barPage; live = false; zones = []; held = []; logs = []; oldHot = 1
    await cdp('Emulation.setDefaultBackgroundColorOverride', barPage ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {})
    await cdp('Page.navigate', { url: base + '/jarvis/index.html' + (barPage ? '?s=0&n=1&bar=1' : '') })
    for (let i = 0; i < 80 && !await js('!!(window.__wvL && window.__wvL.length)').catch(() => false); i++) await nap(100)
    await goLive(); E.stdin.write('{"t":"hello"}\n')
    const up = await until(barPage ? '!!(window.__ws?.up && window.__bar3d?.on && window.__barwin)' : '!!(window.__ws?.up && window.__look)', 30000)
    const isOld = await js('!window.__hot && typeof window.__softReload === "function"')
    await nap(2500)
    if (!barPage) { await js(`window.__askOpen?.(true); true`); await nap(900); await until(`(() => { const s = document.querySelector('#say'); s.value = 'old window draft'; s.oninput?.(); s.focus(); return document.activeElement === s })()`, 5000) }
    const t1 = Date.now(); await toPage({ t: 'reload' })
    const copy = await until(`(() => { const f = [...document.querySelectorAll('iframe')].find(x => x.parentElement === document.documentElement); return !!f?.contentWindow?.__hotRan && f })()`, 20000)
    const starting = await js(`(() => { const f = [...document.querySelectorAll('iframe')].find(x => x.parentElement === document.documentElement); return { pe: f && getComputedStyle(f).pointerEvents, pending: !!f?.hasAttribute('data-hot-pending'), active: document.activeElement?.id, shown: f?.id === 'hot' } })()`)
    if (!barPage) await cdp('Input.insertText', { text: ', typed while it started' })
    const done = await until(`(() => { const f = document.getElementById('hot'), w = f?.contentWindow; return !!(w?.__ws?.up && getComputedStyle(f).opacity === '1' && getComputedStyle(document.body).display === 'none' && !f.hasAttribute('data-hot-pending')) })()`, 30000)
    await nap(1500)
    const after = await js(`(() => { const f = document.getElementById('hot'), w = f?.contentWindow, d = w?.document; return { frames: [...document.querySelectorAll('iframe')].filter(x => x.parentElement === document.documentElement).length, pe: f && getComputedStyle(f).pointerEvents, draft: d?.querySelector('#say')?.value, keys: d?.hasFocus() && d.activeElement?.id, bars: [document, d].filter(x => x && x.defaultView.getComputedStyle(x.body).display !== 'none' && x.querySelector('#shelf3d')).length, ears: ${EARS} } })()`)
    const emptied = zones.filter(z => z.at > t1 && !z.rects.length).length, z1 = zones.at(-1)?.rects ?? []
    check(`an old window (${what}): the copy cannot be clicked while it starts, shows when ready, and the old page is hidden whole`, !!up && isOld && !!copy && starting.pe === 'none' && starting.pending && !starting.shown && !!done && after.frames === 1 && after.pe !== 'none' && after.bars === 1 && after.ears.leaked === 0 && after.ears.awake >= 1 && after.ears.awake <= 2, JSON.stringify({ up, isOld, starting, done, after }))
    if (barPage) check('an old window (the bar\'s window): its shape never empties and comes from the copy', !emptied && z1.length > 0, JSON.stringify({ emptied, z1 }))
    else check('an old window (the desktop): what was typed, even while it started, and the keyboard come across', starting.active === 'say' && after.draft === 'old window draft, typed while it started' && after.keys === 'say', JSON.stringify({ starting, after }))
    if (barPage) await shot('6-old-window-bar-after'); else await shot('6-old-window-desktop-after')
    /* and the old page drives the next swap too: still clean */
    if (!barPage) { await js(`document.getElementById('hot').contentWindow.__stay = 9; true`); await toPage({ t: 'reload' }); await nap(1000); const again2 = await until(`(() => { const f = document.getElementById('hot'), w = f?.contentWindow; return !!(w?.__ws?.up && w.__stay !== 9 && [...document.querySelectorAll('iframe')].filter(x => x.parentElement === document.documentElement).length === 1 && getComputedStyle(f).opacity === '1' && !f.hasAttribute('data-hot-pending') && w.document.querySelector('#say')?.value === 'old window draft, typed while it started') })()`, 30000); await nap(1500)
      const next = await js(`({ frames: [...document.querySelectorAll('iframe')].filter(x => x.parentElement === document.documentElement).length, ears: ${EARS} })`)
      check('an old window: its next swap is clean too (one copy, nothing left listening)', !!again2 && next.frames === 1 && next.ears.leaked === 0 && next.ears.awake <= 2, JSON.stringify({ again2, next })) }
    check(`an old window (${what}): no errors`, !logs.length, logs.map(x => x.split('\n')[0]).join(' || '))
  }
} catch (e) { check(e.message, false, errs.slice(-400)) }
if (shots.length) console.log('pictures in shots\\: ' + shots.join(', '))
try { ed?.kill() } catch {}; E.stdin.end(); web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) } catch {}
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
