// AI browsers (app/webs.mjs) against local pages only: a stand-in dev server in its own process, and a server in this process standing in for
// one of the desktop's own. Checks open/read/click/type, new tabs, the refusals (passwords, cards, bank details, one-time codes, card numbers,
// the clipboard), the download block, human checks (needs you, take over, give back), blocked addresses, the pool cap, ownership, idle freeze and
// close, live pictures, helpers through bridge.mjs, the activity log, no implicit sign-in, and that no Edge is left behind.   node tests/webs-test.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import { spawn, execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'
const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app'), url = f => 'file:///' + path.join(APP, f).replace(/\\/g, '/')
const { webs, checkUrl, cardIn, findEdge } = await import(url('webs.mjs'))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 400))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), alive = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-webs-')), data = path.join(tmp, 'data'); fs.mkdirSync(data)
const edges = () => { try { return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `@(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${tmp.replace(/'/g, "''")}*' }).Count`], { encoding: 'utf8', windowsHide: true }).trim() } catch { return '?' } }

// ---- pure checks
check('Edge is found', !!findEdge())
for (const u of ['file:///C:/Windows/win.ini', 'edge://settings', 'chrome://version', 'javascript:alert(1)', 'view-source:https://example.com', 'data:text/html,hi', 'ms-settings:display', 'C:\\Windows\\win.ini']) check('refuses ' + u, !checkUrl(u).ok)
check('example.com becomes https', checkUrl('example.com').url === 'https://example.com/'); check('localhost:5173 becomes http and is marked local', checkUrl('localhost:5173').url === 'http://localhost:5173/' && checkUrl('localhost:5173').port === 5173)
check('a public address is not local', checkUrl('https://example.com').port === 0); check('127.1.2.3 is local', checkUrl('http://127.1.2.3:99/').port === 99)
check('a card number is seen', cardIn('pay with 4111 1111 1111 1111 today')); check('an ordinary number is not', !cardIn('order 1234567890123 shipped') && !cardIn('call 020 7946 0958'))

// ---- the stand-in dev server, in its own process (like a real one)
const OWN = http.createServer((q, s) => s.writeHead(200, { 'content-type': 'text/html' }).end('<title>Desktop own</title><p>private</p>')).listen(0, '127.0.0.1'); await new Promise(r => OWN.once('listening', r)); const ownPort = OWN.address().port
const SITE = path.join(tmp, 'site.mjs'); fs.writeFileSync(SITE, `import http from 'node:http'
const P = {
  '/': '<title>Tea shop</title><nav><a href="/">Home</a> <a href="/about">About us</a></nav><main><h1>Welcome</h1><p>Fine teas, sent fast.</p><form action="/search"><label>Search <input name=q></label><button>Go</button></form>'
    + '<label><input type=checkbox> Keep me posted</label><p><input type=password aria-label="Password"></p><select aria-label="Country"><option>France</option><option>United Kingdom</option></select>'
    + '<table><tr><th>Tea</th><th>Price</th></tr><tr><td>Green</td><td>£2</td></tr></table><a href="/about" target="_blank">About in a new tab</a> <a href="/dl">Get the app</a> <a href="mailto:x@example.com">Mail us</a>'
    + '<p><label>Card number <input></label> <input autocomplete="cc-csc" placeholder="CVC"> <input name="otp" placeholder="Code from SMS"> <input aria-label="IBAN"> <input aria-label="Note"></p><button onclick="alert(\\'hello\\')">Say hello</button></main>',
  '/about': '<title>About</title><h1>About</h1><p>We sell tea.</p>',
  '/cap': '<title>Sign up</title><h1>Sign up</h1><button id=done style="position:fixed;left:0;top:0;width:200px;height:100px" onclick="document.querySelector(\\'iframe\\').remove();this.remove()">I did it</button><iframe title="reCAPTCHA" src="/recaptcha/api2/anchor?k=x" width=304 height=78></iframe><p><button>Join</button></p>',
  '/quiet-cap': '<title>Fine</title><h1>Fine page</h1><iframe title="reCAPTCHA" src="/recaptcha/api2/anchor?k=x&size=invisible" width=256 height=60 style="position:fixed;right:0;bottom:0"></iframe><p>Nothing to see.</p>',
  '/moment': '<title>Just a moment...</title><h1>shop.test</h1><p>Verify you are human by completing the action below.</p>',
  '/recaptcha/api2/anchor': '<p>I am not a robot</p>',
  '/long': '<title>Long</title>' + Array.from({ length: 400 }, (_, i) => '<p>Paragraph ' + i + ' with some words in it to fill the page.</p>').join(''),
}
http.createServer((q, s) => { const u = new URL(q.url, 'http://x')
  if (u.pathname === '/dl') return s.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="setup.exe"' }).end('MZ not a program')
  if (u.pathname === '/sneak') return s.writeHead(302, { location: 'http://127.0.0.1:${ownPort}/' }).end()
  if (u.pathname === '/search') return s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<title>Results</title><h1>Results for ' + u.searchParams.get('q') + '</h1>')
  s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(P[u.pathname] ?? '<title>Not here</title>') }).listen(0, '127.0.0.1', function () { console.log(this.address().port) })
`)
const dev = spawn(process.execPath, [SITE], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true }), port = await new Promise(r => dev.stdout.once('data', d => r(+String(d).trim()))), base = 'http://127.0.0.1:' + port

const said = [], toasts = [], w = webs({ data, here: APP, root: path.join(APP, '..'), say: m => said.push(m), toast: t => toasts.push(t), max: 3, rest: 1500 })
const A = { id: 'chatA', title: 'Tea research' }, B = { id: 'chatB', title: 'Other chat' }
const call = (c, q) => w.call(c, q), idOf = r => /Browser (w[0-9a-f]+)/.exec(r.text)?.[1]
const lastList = () => said.filter(m => m.t === 'webs').at(-1)?.list ?? []

try {
  // ---- open, read, click, type
  let r = await call(A, { call: 'web_open', url: base + '/' }); const id = idOf(r), b = w.pool.get(id)
  check('opens a page and gives an id', !!id && /Page: Tea shop/.test(r.text), r.text)
  check('the snapshot has refs for links, buttons, fields, lists and tick boxes', /\[l1\] Home/.test(r.text) && /\[b1\] Go/.test(r.text) && /\[i1\] field "Search"/.test(r.text) && /\[s1\] list "Country" = "France"/.test(r.text) && /\[c1\] \[ \] Keep me posted/.test(r.text), r.text)
  check('a table row reads as one line', /Green \| £2/.test(r.text), r.text)
  check('the snapshot is small', r.text.length < 2500, r.text.length)
  check('it runs headless on the pipe, with its own empty profile in the data folder', /--remote-debugging-pipe/.test(b.proc.spawnargs.join(' ')) && /--headless=new/.test(b.proc.spawnargs.join(' ')) && b.dir.startsWith(path.join(data, 'webs')) && !b.proc.spawnargs.some(a => /remote-debugging-port/.test(a)))
  r = await call(A, { call: 'web_click', id, ref: 'c1' }); check('clicking a tick box ticks it', /\[c1\] \[x\] Keep me posted/.test(r.text), r.text)
  r = await call(A, { call: 'web_type', id, ref: 's1', text: 'united' }); check('typing into a list picks the option', /Picked "United Kingdom"/.test(r.text) && /= "United Kingdom"/.test(r.text), r.text)
  r = await call(A, { call: 'web_type', id, ref: 'i1', text: 'green tea', enter: true }); check('typing with Enter searches', /Results for green tea/.test(r.text), r.text)
  r = await call(A, { call: 'web_back', id }); check('back goes back', /Page: Tea shop/.test(r.text), r.text)
  r = await call(A, { call: 'web_click', id, ref: 'l2' }); check('a link opens its page', /Page: About/.test(r.text), r.text); await call(A, { call: 'web_back', id })
  r = await call(A, { call: 'web_read', id }); const newTab = /\[(l\d+)\] About in a new tab/.exec(r.text)?.[1], dl = /\[(l\d+)\] Get the app/.exec(r.text)?.[1], mail = /\[(l\d+)\] Mail us/.exec(r.text)?.[1]
  r = await call(A, { call: 'web_click', id, ref: newTab }); check('a link to a new tab follows it there', /new tab/.test(r.text) && /Page: About/.test(r.text) && b.tabs.length === 2, r.text)
  r = await call(A, { call: 'web_back', id }); check('back from a new tab returns to the first', /Page: Tea shop/.test(r.text) && b.tabs.length === 1, r.text)
  r = await call(A, { call: 'web_click', id, ref: mail }); check('a mailto link opens nothing', /Page: Tea shop/.test(r.text), r.text)
  r = await call(A, { call: 'web_click', id, ref: /\[(b\d+)\] Say hello/.exec(r.text)?.[1] }); check('a page alert is answered and told', /The page said: "hello"/.test(r.text), r.text)

  // ---- refusals
  r = await call(A, { call: 'web_read', id }); const ref = n => new RegExp('\\[(i\\d+)\\][^[]*' + n).exec(r.text)?.[1]
  check('secret fields are marked for the person', /password field "Password" \(only the person may type here\)/.test(r.text) && /card field "Card number"/.test(r.text) && /card field "CVC"/.test(r.text) && /one-time code field/.test(r.text) && /bank field "IBAN"/.test(r.text), r.text)
  for (const [n, k] of [['Password', 'password'], ['Card number', 'card'], ['CVC', 'card'], ['Code from SMS', 'one-time code'], ['IBAN', 'bank']]) { const x = await call(A, { call: 'web_type', id, ref: ref(n), text: 'abc' }); check(`refuses typing into the ${n} field`, x.bad && x.text.includes(`a ${k} field`) && /must do that themselves/.test(x.text), x.text) }
  const nf = await call(A, { call: 'web_type', id, ref: ref('Note'), text: 'card 4111 1111 1111 1111' }); check('refuses typing a card number even into a plain field', nf.bad && /card number/.test(nf.text), nf.text)
  for (const k of ['Ctrl+V', 'Ctrl+C', 'Alt+F4', 'x']) { const x = await call(A, { call: 'web_key', id, key: k }); check('refuses the key ' + k, x.bad, x.text) }
  const tab = await call(A, { call: 'web_key', id, key: 'Tab' }); check('allows a named key', !tab.bad && /Pressed Tab/.test(tab.text), tab.text)

  // ---- downloads
  const before = new Set(fs.readdirSync(path.join(os.homedir(), 'Downloads')))
  r = await call(A, { call: 'web_click', id, ref: dl }); check('a download is blocked and said', /download was blocked \(setup\.exe\)/.test(r.text), r.text)
  r = await call(A, { call: 'web_open', id, url: base + '/dl' }); check('opening a download address is refused', /never download/.test(r.text), r.text)
  await nap(500); check('nothing was saved, in the profile or in Downloads', !fs.readdirSync(b.dir, { recursive: true }).some(f => /setup|crdownload/i.test(f)) && ![...fs.readdirSync(path.join(os.homedir(), 'Downloads'))].some(f => !before.has(f) && /setup/i.test(f)))

  // ---- addresses
  for (const u of ['file:///C:/Windows/win.ini', 'edge://settings', 'chrome://version', 'javascript:alert(1)']) { const x = await call(A, { call: 'web_open', id, url: u }); check('web_open refuses ' + u, x.bad && /not allowed/.test(x.text), x.text) }
  r = await call(A, { call: 'web_open', url: 'http://127.0.0.1:' + ownPort + '/' }); check("refuses the desktop's own local server", r.bad && /desktop's own/.test(r.text), r.text)
  r = await call(A, { call: 'web_open', id, url: base + '/sneak' }); check("a dev server's redirect to the desktop's own server is blocked", !/private/.test(r.text) && /desktop's own/.test(r.text), r.text)
  check('a dev server on localhost is allowed', /Page: Tea shop|Address: http:\/\/127/.test((await call(A, { call: 'web_open', id, url: base + '/' })).text))

  // ---- human checks
  r = await call(A, { call: 'web_open', id, url: base + '/quiet-cap' }); check('an invisible reCAPTCHA badge does not stop it', /Fine page/.test(r.text) && !/NEEDS YOU/.test(r.text), r.text)
  r = await call(A, { call: 'web_open', id, url: base + '/moment' }); check('a "verify you are human" page needs the person', /^Browser \w+\n\nNEEDS YOU/.test(r.text), r.text)
  r = await call(A, { call: 'web_open', id, url: base + '/cap' }); check('a CAPTCHA frame needs the person', /NEEDS YOU/.test(r.text) && /Take over/.test(r.text), r.text)
  await nap(300); check('the screen is told it needs you, with a toast', lastList().find(x => x.id === id)?.state === 'needs' && toasts.some(t => /needs you/i.test(t)))
  r = await call(A, { call: 'web_click', id, ref: 'b1' }); check('it will not click while the check is up', r.bad && /NEEDS YOU/.test(r.text), r.text)
  r = await call(A, { call: 'web_type', id, ref: 'i1', text: 'x' }); check('nor type', r.bad && /NEEDS YOU/.test(r.text), r.text)
  await w.act['webs.take']({ id, on: true }); await nap(200); check('taking over shows you in control', lastList().find(x => x.id === id)?.state === 'you')
  r = await call(A, { call: 'web_read', id }); check('the AI waits while you have it', r.bad && /using this browser/.test(r.text), r.text)
  for (const kind of ['mouseMoved', 'mousePressed', 'mouseReleased']) await w.act['webs.input']({ id, e: { type: 'mouse', kind, x: 100 / 1280, y: 50 / 800, button: kind === 'mouseMoved' ? 'none' : 'left', buttons: kind === 'mousePressed' ? 1 : 0, clicks: 1 } })
  await nap(400); await w.act['webs.take']({ id, on: false }); await nap(1500)
  r = await call(A, { call: 'web_read', id }); check('your click went through; given back, the AI carries on', !r.bad && /Join/.test(r.text) && !/NEEDS/.test(r.text), r.text)

  // ---- scrolling a long page
  r = await call(A, { call: 'web_open', id, url: base + '/long' }); check('a long page is cut short with a way on', /More below/.test(r.text) && r.text.length < 6000, r.text.length)
  r = await call(A, { call: 'web_scroll', id, dir: 'down' }); check('scrolling down reads from there', /Scrolled \d+% down/.test(r.text) && !/Paragraph 0 /.test(r.text), r.text.slice(0, 200))
  r = await call(A, { call: 'web_shot', id }); check('a picture comes back as an image', r.image?.type === 'image/jpeg' && r.image.data.length > 1000)

  // ---- whose it is, and the cap
  r = await call(B, { call: 'web_read', id }); check("another chat cannot use it", r.bad && /no browser/.test(r.text), r.text)
  r = await call(B, { call: 'web_list' }); check('another chat lists none', /no AI browsers/.test(r.text), r.text)
  const two = idOf(await call(A, { call: 'web_open', url: base + '/about' })), three = idOf(await call(B, { call: 'web_open', url: base + '/about' }))
  check('three can be open at once', !!two && !!three && w.pool.size === 3)
  r = await call(B, { call: 'web_open', url: base + '/about' }); check('a fourth is refused, pointing at its own', r.bad && /3 AI browsers are open/.test(r.text) && r.text.includes(three), r.text)
  r = await call({ id: 'chatC', title: 'Third' }, { call: 'web_open', url: base + '/' }); check('a chat with none is told they belong to others', r.bad && /other chats/.test(r.text), r.text)
  r = await call(A, { call: 'web_list' }); check('web_list shows its own two', r.text.includes(id) && r.text.includes(two) && !r.text.includes(three), r.text)

  // ---- live pictures: only while watched
  said.length = 0; w.act['webs.watching']({ thumbs: [id], big: null }); await call(A, { call: 'web_scroll', id, dir: 'top' }); await nap(1500)
  const thumbs = said.filter(m => m.t === 'webs.frame' && m.id === id && !m.big).length; check('the strip gets small live pictures', thumbs > 0, thumbs)
  w.act['webs.watching']({ thumbs: [], big: id }); await call(A, { call: 'web_scroll', id, dir: 'down' }); await nap(800); check('watching big streams big pictures', said.some(m => m.t === 'webs.frame' && m.big))
  w.act['webs.watching']({ thumbs: [], big: null }); await nap(900); said.length = 0; await call(A, { call: 'web_scroll', id, dir: 'top' }); await nap(800); check('nothing streams when nobody watches', !said.some(m => m.t === 'webs.frame'))

  // ---- idle: frozen while unused, then unfrozen for the next action
  await nap(2000); check('an unused browser is frozen (no timers, no drawing)', b.frozen === true)
  r = await call(A, { call: 'web_read', id }); check('and wakes for the next action', !r.bad && b.frozen === false, r.text)

  // ---- the log
  const shown = lastList().find(x => x.id === id)?.steps.length ?? 0; said.length = 0; w.act['webs.log']({ id }); const full = said.find(m => m.t === 'webs.log')?.steps ?? [], steps = full.map(s => s.text).join('\n'), file = fs.readFileSync(path.join(data, 'web-activity', new Date().toISOString().slice(0, 10) + '.log'), 'utf8')
  check('the screen gets the newest steps with each change, numbered', shown > 0 && shown <= 40 && full.length > shown && full.every((s, i) => s.n === full[0].n + i))
  check('every kind of step is in the whole log the screen can show', ['Opened', 'Clicked', 'Typed "green tea"', 'Refused to type into a password field', 'Blocked a download', 'Needs you', 'You took over', 'You handed it back', 'Scrolled', 'Took a picture'].every(k => steps.includes(k)), steps)
  check('and in the log file in the data folder', file.includes(id) && /Refused to type into a card field/.test(file) && /Tea research/.test(file))

  // ---- helpers: the same tools through bridge.mjs and the module's own pipe
  const args = w.mcp(A, 'Sonnet'), cfg = JSON.parse(args[args.indexOf('--mcp-config') + 1]).mcpServers.team, br = spawn(cfg.command, cfg.args, { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true })
  let out = ''; br.stdout.on('data', d => out += d); const mcp = async (m, id2) => { br.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: id2, ...m }) + '\n'); for (let i = 0; i < 100 && !out.split('\n').some(l => l.includes(`"id":${id2},`)); i++) await nap(100); return JSON.parse(out.split('\n').find(l => l.includes(`"id":${id2},`))) }
  await mcp({ method: 'initialize', params: {} }, 1); const tl = await mcp({ method: 'tools/list' }, 2)
  check('a helper sees the web tools', tl.result.tools.some(t => t.name === 'web_open') && args.includes('mcp__team'))
  const hl = await mcp({ method: 'tools/call', params: { name: 'web_list', arguments: {} } }, 3); check("a helper shares its chat's browsers", hl.result.content[0].text.includes(id), JSON.stringify(hl))
  const hs = await mcp({ method: 'tools/call', params: { name: 'web_shot', arguments: { id } } }, 4); check('a helper gets pictures through the bridge', hs.result.content.some(c => c.type === 'image' && c.mimeType === 'image/jpeg'))
  br.stdin.end()

  // ---- never signed in to the person's account (Edge does that to new profiles unless told not to)
  await nap(Math.max(0, 13000 - (Date.now() - b.at))); let prefs = {}; try { prefs = JSON.parse(fs.readFileSync(path.join(b.dir, 'Default', 'Preferences'), 'utf8')) } catch {}
  check('the profile has no account signed in', !(prefs.account_info?.length) && !prefs.google?.services?.consented_to_sync, JSON.stringify(prefs.account_info ?? '').slice(0, 80))

  // ---- closing
  const pids = w.pids(); r = await call(A, { call: 'web_close', id: two }); check('web_close closes and wipes it', /Closed and wiped/.test(r.text) && !w.pool.has(two))
  w.act['webs.stop']({ id: three }); await nap(1500); check('Stop from the screen closes it', !w.pool.has(three))
  r = await call(A, { call: 'web_read', id: two }); check('a closed one is gone', r.bad, r.text)
  await w.close(); await nap(1500); check('closing all ends every Edge', pids.every(p => !alive(p)), pids.filter(alive))
  check('and wipes every profile', !fs.existsSync(path.join(data, 'webs')) || fs.readdirSync(path.join(data, 'webs')).length === 0, fs.existsSync(path.join(data, 'webs')) && fs.readdirSync(path.join(data, 'webs')))

  // ---- idle close and the cap of a small pool
  const w2 = webs({ data: path.join(tmp, 'd2'), here: APP, say: () => {}, idle: 1500, rest: 400, max: 1 })
  const id2 = idOf(await w2.call(A, { call: 'web_open', url: base + '/about' })), p2 = w2.pids()[0]
  r = await w2.call(B, { call: 'web_open', url: base + '/' }); check('max: 1 means one', r.bad && /1 AI browsers are open/.test(r.text), r.text)
  await nap(4000); check('an unused browser closes by itself', !w2.pool.has(id2) && !alive(p2), w2.list().map(x => x.steps.at(-1)?.text))

  // ---- the engine stopping: every Edge goes with it, even when it is killed hard
  const KID = path.join(tmp, 'kid.mjs'); fs.writeFileSync(KID, `const { webs } = await import(${JSON.stringify(url('webs.mjs'))}); const w = webs({ data: process.argv[2], here: '.' }); const r = await w.call({ id: 'k' }, { call: 'web_open', url: process.argv[3] }); console.log(JSON.stringify({ pids: w.pids(), dir: [...w.pool.values()][0]?.dir, ok: !r.bad })); if (process.argv[4] === 'exit') setTimeout(() => process.exit(0), 300); else setInterval(() => {}, 1e3)`)
  for (const how of ['exit', 'kill']) {
    const k = spawn(process.execPath, [KID, path.join(tmp, 'k-' + how), base + '/about', how], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true }), info = JSON.parse(await new Promise(r => k.stdout.once('data', d => r(String(d)))))
    if (how === 'kill') { await nap(300); execFileSync('taskkill', ['/PID', String(k.pid), '/F'], { windowsHide: true }) }
    await new Promise(r => k.exitCode !== null ? r() : k.once('exit', r)); await nap(1500)
    check(`when the engine ${how === 'exit' ? 'exits' : 'is killed'}, its Edge ends too`, info.ok && info.pids.length === 1 && !alive(info.pids[0]), JSON.stringify(info))
    if (how === 'exit') check('and its profile is wiped', !fs.existsSync(info.dir), info.dir)
  }
  const k3 = webs({ data: path.join(tmp, 'k-kill'), here: '.' }); await nap(100); check('a killed engine\'s profile is wiped at the next start', !fs.existsSync(path.join(tmp, 'k-kill', 'webs')) || !fs.readdirSync(path.join(tmp, 'k-kill', 'webs')).length); await k3.close()
  await w2.close()
} catch (e) { check('no crash', false, e.stack) }
finally {
  await w.close().catch(() => {}); dev.kill(); OWN.close(); await nap(1500)
  const left = edges(); check('no Edge is left behind', left === '0', left)
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) } catch {}
  console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
}
