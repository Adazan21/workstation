// The setup's connections, opened and closed (openfor.js): the real engine (temp data, stand-in Claude) and the real page in headless Edge, muted and
// signed out, as in ear-page-test.mjs. Nothing real opens: the window's side is played here (its messages answered by hand), and the engine never
// gets a sign-in to start (signin, spotify.login are held back). Each connection's opener has its close; Discord already signed in counts without
// opening; what opened for a sign-in closes by itself once it worked, on the band's Close, on Esc (in the page or inside the window), and when the
// setup moves on; Discord's own panel takes clicks under the setup.   node tests/connect-page-test.mjs  (needs Microsoft Edge)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'connect-page-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data'); fs.mkdirSync(work); fs.mkdirSync(data)
/* a new person: no prefs, so the setup opens by itself */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude-ctl.mjs'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
const HELD = new Set(['signin', 'signin.close', 'spotify.login']) /* never started for real here: no sign-in window opens on this PC */
const sent = [], hostSaid = [], held = []; let errs = '', ed = null; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } })); const ed_ = spawn(EDGE, ['--headless=new', '--mute-audio' /* tests never make a sound on the person's speakers */, '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin', '--window-size=1920,1080', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' }); ed = ed_
try {
  /* ---- first, by the text: every connection the setup can open has its opener and its close */
  const conn = fs.readFileSync(path.join(LOOKS, 'shared/connect.js'), 'utf8'), su = fs.readFileSync(path.join(LOOKS, 'shared/setup.js'), 'utf8'), of = fs.readFileSync(path.join(LOOKS, 'shared/openfor.js'), 'utf8')
  check('setup.js routes its choices through the openers, and closes what is open on a step change, on Esc, on Close and when it closes', /apply = O\.apply/.test(su) && /O\.closeAll\('step'\)/.test(su) && /O\.closeAll\('esc'\)/.test(su) && /O\.closeAll\('button'\)/.test(su) && /O\.closeAll\('setup'\)/.test(su))
  check('connect.js opens through the openers (no apply of its own for a sign-in)', /O\.openFor\(s\.id, s\.act\)/.test(conn))
  check('one-line JavaScript: no // comment mid-line in openfor.js', !of.split('\n').some(l => /\S.*[^:]\/\/ /.test(l.replace(/'[^']*'|"[^"]*"|`[^`]*`/g, ''))))

  let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  let n = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id) } else onEvent(m) }
  const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = []; function onEvent(m) { if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') { const o = JSON.parse(s.slice(1)); sent.push(o); if (HELD.has(o.t)) held.push(o); else E.stdin.write(s.slice(1) + '\n') } else hostSaid.push(JSON.parse(s.slice(1))) } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  const APPS = [{ name: 'Discord', path: 'C:\\Stand-in\\Discord.exe' }, { name: 'Spotify', path: 'C:\\Stand-in\\Spotify.exe' }]
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t === 'apps') m = { ...m, apps: [...(m.apps ?? []).filter(a => !/^(Discord|Spotify)/.test(a.name)), ...APPS] } /* this PC's apps, as far as the setup knows: Discord and Spotify are here */; toPage(m) })
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` })
  await nap(1500); E.stdin.write('{"t":"hello"}\n'); let up = false; for (let i = 0; i < 150 && !up; i++) { await nap(200); up = await js('!!document.querySelector("#setup")').catch(() => false) }
  check('the setup opens', up, logs.join('\n') + errs.slice(-400)); await toPage({ t: 'apps', apps: APPS })
  const until = async (f, ms = 30000) => { for (let i = 0; i < ms / 200; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(200) } return null }
  const saidHost = (f, from = 0) => hostSaid.slice(from).some(f)

  /* ---- the openers on their own, with stand-in host and engine: each opens and closes, and a step change closes what is left */
  const unit = await js(`(async () => { const { KINDS, openers } = await import('/shared/openfor.js'); const out = [], L = {}, on = (t, f) => { (L[t] ??= []).push(f) }, S = {}
    const O = openers({ S, on, host: m => out.push(['host', m]), engine: m => out.push(['engine', m]), apply: () => out.push(['apply']) })
    const r = { kinds: Object.keys(KINDS), each: {} }
    for (const id in KINDS) { const k = KINDS[id]; out.length = 0; const h = O.openFor(id, { t: id === 'settings' ? 'Browser' : 'x' }, null); const opened = out.length + (id === 'settings' ? 1 : 0); out.length = 0; h.close('test'); r.each[id] = { open: typeof k.open === 'function', close: typeof k.close === 'function', done: typeof k.done === 'function', quiet: !!k.quiet, opened, closed: out.length + (id === 'settings' ? 1 : 0), live: O.live().length } }
    const st = { id: 'connect-claude' }; O.apply(st, { action: { t: 'signin' } }); O.openFor('discord', {}); r.held = O.held(st); r.twoOpen = O.live().length; let why = ''; O.settle().then(w => { why = w }); out.length = 0; O.closeAll('step'); await new Promise(r => setTimeout(r, 0))
    r.afterStep = O.live().length; r.why = why; r.closes = out.map(([to, m]) => to + ':' + m.t + (m.on === false ? ':off' : '')).join(); out.length = 0
    O.apply(st, { action: { to: 'host', t: 'discord', on: true, then: true } }); r.thenOpensNothing = O.live().length === 0 && out.length === 1 && out[0][0] === 'apply'
    out.length = 0; S.discord = { on: false, count: 0, signed: true }; const pk = await O.peek('discord'), h2 = O.openFor('discord', {}); r.silent = pk === true && h2.ok === true && O.live().length === 0 && out.length === 0
    return r })()`).catch(e => ({ err: String(e.message) }))
  check('every connection has an opener, a close, a real success check and a word on how it is found silently', unit?.kinds?.length >= 4 && Object.values(unit.each).every(e => e.open && e.close && e.done && e.quiet), JSON.stringify(unit))
  check('opening each sends something, closing each sends something, and nothing is left open', unit?.each && Object.values(unit.each).every(e => e.opened > 0 && e.closed > 0 && e.live === 0), JSON.stringify(unit?.each))
  check('a step\'s sign-in holds its own advance; a step change closes everything left open', unit?.held === true && unit?.twoOpen === 2 && unit?.afterStep === 0 && unit?.why === 'step' && /signin\.close/.test(unit?.closes) && /host:discord:off/.test(unit?.closes), JSON.stringify(unit))
  check('a choice kept for after the setup opens nothing now', unit?.thenOpensNothing === true, JSON.stringify(unit))
  check('Discord already signed in here: connected silently, nothing opened, nothing sent', unit?.silent === true, JSON.stringify(unit))
  const covered = await js(`(async () => { const { SERVICES } = await import('/shared/connect.js'); const { KINDS } = await import('/shared/openfor.js'); return SERVICES.filter(s => s.act && !s.later).map(s => [s.id, Object.keys(KINDS).find(k => KINDS[k].match(s.act)) ?? null]) })()`).catch(e => [[String(e.message), null]])
  check('each found app that opens something now has its opener (and so its close)', covered.length >= 3 && covered.every(([id, k]) => k === id), JSON.stringify(covered))
  const script = JSON.parse(fs.readFileSync(path.join(LOOKS, 'setup/script.json'), 'utf8')), opensNow = []
  for (const c of script.chapters) for (const s of c.steps) for (const ch of s.choices ?? []) { const x = ch.action; if (x && !x.then && (['signin', 'spotify.login'].includes(x.t) || (x.to === 'host' && x.t === 'discord') || x.to === 'settings')) opensNow.push([s.id, x]) }
  const routedNow = await js(`(async () => { const { KINDS } = await import('/shared/openfor.js'); return ${JSON.stringify(opensNow)}.every(([, x]) => Object.values(KINDS).some(k => k.match(x))) })()`)
  check('every script step that opens a window now goes through an opener', routedNow === true, JSON.stringify(opensNow))

  /* ---- the real setup: skip along to the Connecting chapter */
  await js(`document.querySelector('#setup .su-go')?.click()`); await nap(800)
  const pane0 = await js(`document.querySelector('#discordpane')?.inert === true`)
  check('under the setup, the desktop (Discord\'s panel too) is held inert: why its × did nothing', pane0 === true)
  let scene = false; for (let i = 0; i < 140 && !scene; i++) { await js(`document.querySelector('#setup .su-nav .su-ghost:nth-child(2)')?.click()`); await nap(180); scene = await js(`!!document.querySelector('#setup .su-found .su-app')`) }
  check('the Connecting chapter opens on the apps found', scene)
  const peeked = await until(`1`, 400) && hostSaid.some(m => m.t === 'discord' && m.peek === true); check('Discord is asked about silently first (made out of sight), nothing opened', peeked && !saidHost(m => m.t === 'discord' && m.on === true), JSON.stringify(hostSaid.filter(m => m.t === 'discord')))
  await toPage({ t: 'discord', on: false, count: 0, signed: false }); await nap(300)
  const tile = name => `[...document.querySelectorAll('#setup .su-app')].find(b => b.querySelector('.su-name')?.textContent === '${name}')`

  /* Discord, not signed in: it opens, its panel takes clicks, the band has Close; Esc closes it and nothing else */
  let h0 = hostSaid.length; await js(`${tile('Discord')}?.click()`); await until(`${tile('Discord')}?.classList.contains('wait') && !document.querySelector('#setup .su-shut')?.hidden ? 1 : 0`, 8000)
  check('Connect Discord opens its panel, with Esc handed to the setup', saidHost(m => m.t === 'discord' && m.on === true, h0) && saidHost(m => m.t === 'discord' && m.esc === true, h0), JSON.stringify(hostSaid.slice(h0)))
  check('while it shows: its own panel takes clicks again', await js(`document.querySelector('#discordpane')?.inert === false`))
  check('while it shows: the band says Close Discord', await js(`(b => !!b && !b.hidden && /Close Discord/.test(b.textContent))(document.querySelector('#setup .su-shut'))`), await js(`document.querySelector('#setup .su-shut')?.outerHTML`))
  await toPage({ t: 'discord', on: true, count: 0, signed: false }); await nap(200); h0 = hostSaid.length
  await js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await nap(400)
  check('Esc closes it (and does not start leaving the setup)', saidHost(m => m.t === 'discord' && m.on === false, h0) && saidHost(m => m.t === 'discord' && m.esc === false, h0) && await js(`!!document.querySelector('#setup') && !document.querySelector('#setup .su-out.sure')`), JSON.stringify(hostSaid.slice(h0)))
  check('closed: the band\'s Close goes, the panel is inert again, and Connect is back', await js(`document.querySelector('#setup .su-shut').hidden && document.querySelector('#discordpane').inert === true && !${tile('Discord')}.classList.contains('wait')`))
  await toPage({ t: 'discord', on: false, count: 0, signed: false })

  /* again, and this time the sign-in works: it closes by itself and counts */
  h0 = hostSaid.length; await js(`${tile('Discord')}?.click()`); await until(`!document.querySelector('#setup .su-shut')?.hidden ? 1 : 0`, 8000)
  await toPage({ t: 'discord', on: true, count: 0, signed: false }); await nap(300); const still = !saidHost(m => m.t === 'discord' && m.on === false, h0)
  check('the sign-in page (count 0, not signed in) is not counted as connected', still && !(await js(`${tile('Discord')}.classList.contains('won')`)))
  await toPage({ t: 'discord', on: true, count: 0, signed: true }); const won = await until(`${tile('Discord')}?.classList.contains('won') ? 1 : 0`, 8000)
  check('signed in: Discord closes by itself, and it counts', !!won && saidHost(m => m.t === 'discord' && m.on === false, h0) && await js(`document.querySelector('#setup .su-shut').hidden`), JSON.stringify(hostSaid.slice(h0)))

  /* Spotify: its page opens beside; Esc pressed inside it (the window tells) closes it */
  h0 = hostSaid.length; const e0 = held.length; await js(`${tile('Spotify')}?.click()`); await until(`!document.querySelector('#setup .su-shut')?.hidden ? 1 : 0`, 8000)
  check('Connect Spotify asks for its sign-in (held back here) with Esc handed to the setup', held.slice(e0).some(m => m.t === 'spotify.login') && saidHost(m => m.t === 'site' && m.esc === true, h0), JSON.stringify(held))
  await toPage({ t: 'site', on: true, full: false, url: 'https://accounts.spotify.com/authorize', title: 'Spotify' }); await nap(200); h0 = hostSaid.length
  await toPage({ t: 'site.esc' }); await nap(400)
  check('Esc inside Spotify\'s page closes it', saidHost(m => m.t === 'site' && m.on === false, h0) && await js(`document.querySelector('#setup .su-shut').hidden`), JSON.stringify(hostSaid.slice(h0)))
  await toPage({ t: 'site', on: false })

  /* Spotify again, closed by its own × (the rail): Connect comes back */
  h0 = hostSaid.length; await js(`${tile('Spotify')}?.click()`); await until(`!document.querySelector('#setup .su-shut')?.hidden ? 1 : 0`, 8000); await toPage({ t: 'site', on: true, url: 'https://accounts.spotify.com/' }); await nap(200)
  check('the page\'s own rail takes clicks under the setup', await js(`document.querySelector('#siterail')?.inert === false`))
  await toPage({ t: 'site', on: false }); await nap(400)
  check('closed by its own ×: the band\'s Close goes and Connect is back', await js(`document.querySelector('#setup .su-shut').hidden && !${tile('Spotify')}.classList.contains('wait')`))

  /* the band's Close */
  h0 = hostSaid.length; await js(`${tile('Spotify')}?.click()`); await until(`!document.querySelector('#setup .su-shut')?.hidden ? 1 : 0`, 8000); await js(`document.querySelector('#setup .su-shut').click()`); await nap(400)
  check('the band\'s Close closes it', saidHost(m => m.t === 'site' && m.on === false, h0) && await js(`document.querySelector('#setup .su-shut').hidden`))

  /* left open, and the setup moves on: it closes */
  const c0 = held.length; h0 = hostSaid.length; const claudeWon = await js(`${tile('Claude')}?.classList.contains('won')`)
  await js(`${tile(claudeWon ? 'Spotify' : 'Claude')}?.click()`); await until(`!document.querySelector('#setup .su-shut')?.hidden ? 1 : 0`, 8000)
  await js(`[...document.querySelectorAll('#setup .su-choices .su-pick')].find(b => b.textContent === 'Later')?.click()`); await nap(600)
  check('a step change closes what was left open', claudeWon ? saidHost(m => m.t === 'site' && m.on === false, h0) : held.slice(c0).some(m => m.t === 'signin') && held.slice(c0).some(m => m.t === 'signin.close'), JSON.stringify([...held.slice(c0), ...hostSaid.slice(h0)]))
  check('and nothing is left showing: no Close, no live opener', await js(`!document.querySelector('#setup .su-found .su-app') && document.querySelector('#setup .su-shut').hidden`))
  check('no page errors', !logs.length, logs.join('\n'))
} finally { try { ed?.close?.() } catch {} ed_.kill(); E.kill(); web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
