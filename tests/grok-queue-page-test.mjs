// Sending while Grok works, on the real page in headless Edge. Real engine, temp data, stand-ins.
//   node tests/grok-queue-page-test.mjs  (needs Microsoft Edge)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
if (!EDGE) { console.log('skip  Microsoft Edge is not installed'); process.exit(0) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-queue-page-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data'); fs.mkdirSync(work); fs.mkdirSync(data); fs.writeFileSync(path.join(work, 'a.txt'), 'apple\n')
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true }))
fs.mkdirSync(path.join(tmp, 'npm/node_modules/@openai/codex/bin'), { recursive: true }); fs.copyFileSync(path.join(HERE, 'stand-ins/codex.js'), path.join(tmp, 'npm/node_modules/@openai/codex/bin/codex.js'))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_GROK: path.join(HERE, 'stand-ins/grok.js'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = '', ed = null; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
ed = spawn(EDGE, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin', '--window-size=1920,1080', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' })
try {
  let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  let n = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id) } else onEvent(m) }
  const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const logs = [], held = []; let live = false
  const toPage = m => live ? cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` }) : held.push(m)
  function onEvent(m) { if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n') } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` })
  for (let i = 0; i < 80 && !await js('!!(window.__wvL && window.__wvL.length)').catch(() => false); i++) await nap(100)
  live = true; for (const m of held.splice(0)) await toPage(m)
  E.stdin.write('{"t":"hello"}\n{"t":"team.look"}\n')
  let up = false; for (let i = 0; i < 150 && !up; i++) { await nap(200); up = await js('!!(window.__ws && __ws.up && __ws.team && __ws.team.models.some(m => m.id === "grok" && m.ready))').catch(() => false) }
  check('the page starts with Grok ready', up, JSON.stringify(await js('({ up: !!window.__ws?.up, team: window.__ws?.team?.models?.map(m => [m.id, m.ready]) })').catch(e => e.message)) + logs.join('\n') + errs.slice(-500))
  const until = async (f, ms = 20000) => { for (let i = 0; i < ms / 200; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(200) } return null }
  const typeSend = async text => { await js(`(() => { const s = document.querySelector('#say'); s.value = ${JSON.stringify(text)}; s.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#ask').requestSubmit() })()`) }

  await js('__go("chat")'); await nap(400)
  await js('[...document.querySelectorAll(".cvtab")].find(b => b.textContent.trim() === "Grok")?.click()'); await nap(250)
  await js('document.querySelector(".cvnew")?.click()'); await nap(200)
  await typeSend('slow page one')
  const busy = await until('[...__ws.chats.values()].some(c => c.busy && (c.chosen ?? c.lead) === "grok")')
  check('a Grok chat can start and stay busy long enough to type again', !!busy, JSON.stringify(await js('[...__ws.chats.values()].map(c => [c.title, c.busy, c.chosen, c.lead])')))
  await js('document.querySelector("#say").focus()')
  await js(`(() => { const s = document.querySelector('#say'); s.value = 'also page two'; s.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await nap(200)
  const hint = await js('[...document.querySelectorAll("#hints .hint small")].map(s => s.textContent).join(" | ")')
  check('the box offers to send while Grok works', /Send to Grok/.test(hint) && /while it works/.test(hint), hint)
  const ph = await js('document.querySelector("#say").placeholder')
  check('the box says Grok will read the next message', /Grok/.test(ph) && /reads this next/.test(ph), ph)
  await typeSend('also page two')
  const queued = await until('!!document.querySelector(".you.queued") && /also page two/.test(document.querySelector(".you.queued")?.textContent || "")')
  const qtext = await js('document.querySelector(".you.queued")?.textContent || ""')
  check('the waiting message sits at the foot of the chat', !!queued && /also page two/.test(qtext) && /reads this next/.test(qtext) && /Take back/.test(qtext), qtext)
  check('and it is not in the conversation yet', !(await js('[...document.querySelectorAll(".thread > .you:not(.queued)")].some(n => /also page two/.test(n.textContent))')), await js('[...document.querySelectorAll(".thread > .you")].map(n => n.textContent)'))
  const done = await until('![...__ws.chats.values()].some(c => c.busy) && [...document.querySelectorAll(".thread")].some(t => /heard: slow page one/.test(t.textContent) && /heard: also page two/.test(t.textContent))', 25000)
  check('after the first turn, Grok answers the waiting message too', !!done, await js('document.querySelector(".thread")?.innerText?.slice(0, 800)'))
  check('nothing is left waiting on the page', !(await js('!!document.querySelector(".you.queued")')), await js('document.querySelector(".qbox")?.innerText'))
  check('the page wrote no errors', !logs.length, logs.join('\n'))
} catch (e) { check(e.message, false, errs.slice(-400)) }
try { ed?.kill() } catch {}; E.stdin.end(); web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) } catch {}
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
