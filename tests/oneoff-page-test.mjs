// One-off tasks on the home screen, end to end: the real engine (stand-in Claude, temp data) wired to the real page in headless Edge, the way the desktop wires them.
// Typing on the home screen gives Tiffany a task with no chat opening; her permission question is answered on the home screen; the answer shows above the box;
// the chat never shows in the list and is gone after; with Conversations in front the box talks to chats as before.   node tests/oneoff-page-test.mjs  (needs Microsoft Edge)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oneoff-page-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data'); fs.mkdirSync(work); fs.mkdirSync(data)
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true })) /* a person already set up: the first-run setup (setup.js) would cover the home screen */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude-ctl.mjs'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
const sent = [], hostSaid = []; let errs = '', ed = null, page = null; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } })); const ed_ = spawn(EDGE, ['--headless=new', '--mute-audio' /* tests never make a sound on the person\'s speakers */, '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin' /* never signs in with your Microsoft account, as the AI browsers (webs.mjs) */, '--window-size=1920,1080', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' }); ed = ed_
try {
  let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  let n = 0; const wait = new Map(), events = []; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id) } else events.push(m), onEvent(m) }
  const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = []; function onEvent(m) { if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') { const o = JSON.parse(s.slice(1)); sent.push(o); E.stdin.write(s.slice(1) + '\n') } else hostSaid.push(JSON.parse(s.slice(1))) } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` })
  let up = false; for (let i = 0; i < 150 && !up; i++) { await nap(200); up = await js('!!(window.__ws && __ws.up && __ws.snap)').catch(() => false) }
  console.log('info  renderer: ' + await js("(() => { try { const g = document.createElement('canvas').getContext('webgl2'), d = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(d.UNMASKED_RENDERER_WEBGL) } catch (e) { return 'none' } })()").catch(() => 'unknown'))
  check('the page starts against the real engine', up, logs.join('\n') + errs.slice(-500))
  await js(`__ws.focus === 'chat' ? null : null`); const focus = await js('__ws.focus'); check('it opens on the home screen', focus !== 'chat', focus)
  check('the home box says it gives Tiffany a task', /Give Tiffany a task/.test(await js(`document.querySelector('#say').placeholder`)))
  check('the pill on the left of the box says Tiffany on the home screen', !(await js(`document.querySelector('#where').hidden`)) && (await js(`document.querySelector('#where .cname').textContent`)) === 'Tiffany', await js(`document.querySelector('#where .cname')?.textContent`))
  const type = async v => js(`(() => { const s = document.querySelector('#say'); s.value = ${JSON.stringify(v)}; s.oninput(); document.querySelector('#ask').onsubmit(new Event('submit')) })()`)
  await type('run cmd'); await nap(400)
  const q = sent.find(o => o.t === 'chat.send' && o.text === 'run cmd'); check('typing on home sends a one-off task', q?.quick === true && /^quick-/.test(q.id), JSON.stringify(q))
  check('no chat opens', (await js('__ws.focus')) !== 'chat')
  let card = null; for (let i = 0; i < 50 && !card; i++) { await nap(150); card = await js(`(() => { const s = document.querySelector('.sky'); return s && /Tiffany wants/.test(s.innerText) ? s.innerText : null })()`) }
  check('her permission question shows on the home screen', !!card, await js(`document.querySelector('.sky')?.innerText`))
  check('with the command it wants to run', /mkdir x/.test(card ?? ''), card)
  check('the task is not in the chat list', !(await js(`[...__ws.chats.values()].some(c => c.quick && document.body.innerText.includes(c.title) && false)`)) && !(await js(`(() => { const ids = [...__ws.chats.values()].filter(c => c.quick).map(c => c.id); return [...document.querySelectorAll('[data-id]')].some(n => ids.includes(n.dataset.id)) })()`)))
  await nap(800); await js(`[...document.querySelectorAll('.sky .qr button')].find(b => b.textContent === 'Allow')?.click()`)
  let out = null; for (let i = 0; i < 60 && !out; i++) { await nap(150); out = await js(`(() => { const o = document.querySelector('#quickout'); return o && !o.hidden ? o.innerText : null })()`) }
  check('the answer shows above the box', !!out, out); check('it is the answer after Allow', /answer/.test(out ?? '') && /allow|true|behavior/i.test(out ?? ''), out)
  const a = sent.find(o => o.t === 'chat.answer'); check('Allow answered it', a?.ok === true, JSON.stringify(a))
  await nap(500); check('the task is gone from the screen afterwards', !(await js(`[...__ws.chats.values()].some(c => c.quick)`)))
  check('still no chat opened', (await js('__ws.focus')) !== 'chat')
  await cdp('Page.captureScreenshot', { format: 'png' }).then(r => r.result?.data && fs.writeFileSync(path.join(os.tmpdir(), 'oneoff-page.png'), Buffer.from(r.result.data, 'base64')))
  await js(`document.querySelector('#quickout .x').click()`); check('the answer can be closed', await js(`document.querySelector('#quickout').hidden`))
  // Stop from the home screen
  await type('take your time'); let busy = null; for (let i = 0; i < 40 && !busy; i++) { await nap(150); busy = await js(`(() => { const s = document.querySelector('.sky'); return s && /Tiffany is on it/.test(s.innerText) ? s.innerText : null })()`) }
  check('home says Tiffany is on it while she works', !!busy, await js(`document.querySelector('.sky')?.innerText`))
  await js(`[...document.querySelectorAll('.sky .qr button')].find(b => b.textContent === 'Stop')?.click()`)
  let st = null; for (let i = 0; i < 60 && !st; i++) { await nap(150); st = await js(`(() => { const o = document.querySelector('#quickout'); return o && !o.hidden ? o.innerText : null })()`) }
  check('Stop on home stops it', /Stopped/.test(st ?? ''), st)
  // with Conversations in front, the box talks to chats as before
  await js(`document.querySelector('#quickout').hidden = true`); await js(`(() => { const b = [...document.querySelectorAll('button')].find(b => /^Conversations$/.test(b.textContent.trim())); __ws.focus === 'chat' || (b ? b.click() : null) })()`); await nap(300)
  if ((await js('__ws.focus')) !== 'chat') await js(`(() => { const s = document.querySelector('#say'); s.value = 'chats'; s.oninput(); })()`), await js(`document.querySelector('#ask').onsubmit(new Event('submit'))`), await nap(400)
  const inChat = (await js('__ws.focus')) === 'chat'; check('Conversations can be brought to the front', inChat, await js('__ws.focus'))
  if (inChat) { const before = sent.length; await type('hello there'); await nap(500); const s = sent.slice(before).find(o => o.t === 'chat.send'); check('there the box starts or replies to a real chat', s && !s.quick && !/^quick-/.test(s.id), JSON.stringify(s)); await nap(1500)
    const real = s?.id, home = () => js("__go('core')"), name = () => js("document.querySelector('#where .cname').textContent")
    await home(); await nap(500); check('back home the pill says Tiffany again', (await js('__ws.focus')) !== 'chat' && (await name()) === 'Tiffany', (await js('__ws.focus')) + ' ' + (await name()))
    await js("document.querySelector('#where').click()"); await nap(400); const rows = await js("[...document.querySelectorAll('#convs .conv b')].map(b => b.textContent)")
    check('the pill lists Tiffany first, then your conversations', rows[0] === 'Tiffany' && rows.length > 1, JSON.stringify(rows))
    await js("[...document.querySelectorAll('#convs .conv')][1].click()"); await nap(600)
    check('picking a conversation from the pill on home opens it', (await js('__ws.focus')) === 'chat' && (await js('__ws.chat')) === real, (await js('__ws.focus')) + ' ' + (await js('__ws.chat')) + ' vs ' + real)
    await home(); await nap(400); await js("document.querySelector('#where').click()"); await nap(300); await js("[...document.querySelectorAll('#convs .cfoot button')][0].click()"); await nap(500)
    check('New conversation from the pill on home goes to Conversations, ready for a new one', (await js('__ws.focus')) === 'chat' && !(await js('__ws.to')), (await js('__ws.focus')) + ' ' + (await js('__ws.to'))) }
  check('no page errors', !logs.length, logs.join('\n'))
} catch (e) { check('ran to the end', false, e.stack + '\n' + errs.slice(-600)) }
try { ed.kill() } catch {} E.kill(); web.close(); console.log(`\n${good} passed, ${bad} failed`); await nap(500); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} process.exit(bad ? 1 : 0)
