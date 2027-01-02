// The checklist and stacked steps on the real page in headless Edge. Real engine, temp data, stand-in Grok.
//   node tests/grok-plan-page-test.mjs [--shots]  (needs Microsoft Edge; --shots saves a picture of the chat's header in shots\)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
if (!EDGE) { console.log('skip  Microsoft Edge is not installed'); process.exit(0) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-plan-page-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data'); fs.mkdirSync(work); fs.mkdirSync(data); fs.writeFileSync(path.join(work, 'a.txt'), 'apple\n')
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true }))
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
  await typeSend('slow plan')
  const plan = await until('document.querySelector("details.plan.todo") && /Read the notes/.test(document.querySelector("details.plan.todo")?.textContent || "") && /a\\.txt/.test(document.querySelector("details.plan.todo")?.textContent || "")')
  const planText = await js('document.querySelector("details.plan.todo")?.innerText || ""')
  check('the checklist shows the task being worked on', !!plan && /Read the notes/.test(planText), planText)
  check('and the one still to come', /Fix the file/.test(planText), planText)
  check('and the steps from this turn, as the chat listed them before', /a\.txt/.test(planText) && /apple/.test(planText), planText)
  if (process.argv.includes('--shots')) { await js('document.querySelector("details.plan.todo").open = true'); await nap(400); const r = await js('(() => { const b = document.querySelector("details.plan.todo").getBoundingClientRect(); return { x: Math.max(0, b.left - 20), y: Math.max(0, b.top - 20), width: Math.min(innerWidth, b.width + 40), height: Math.min(innerHeight, b.height + 40), scale: 1 } })()'); const shot = await cdp('Page.captureScreenshot', { format: 'png', clip: r }); const dir = path.join(HERE, '..', 'shots'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'grok-plan-checklist.png'), Buffer.from(shot.result.data, 'base64')); console.log('picture in shots\\grok-plan-checklist.png') } /* --shots: the plan with this turn's steps under it */
  const stacked = await until('document.querySelector(".thread > .tool.stack")')
  const visible = await js('[...document.querySelectorAll(".thread > .tool")].filter(n => n.offsetParent && !n.hidden && getComputedStyle(n).display !== "none").map(n => n.className + " | " + (n.querySelector("summary")?.innerText || n.innerText))')
  check('the chat shows one current step, not every file', !!stacked && visible.length === 1, JSON.stringify(visible))
  check('that step is the latest one', /Searched|apple|Read|a\.txt/.test(visible[0] || ''), JSON.stringify(visible))
  await js('document.querySelector(".thread > .tool.stack > summary")?.click()')
  await nap(200)
  const opened = await js('document.querySelector(".thread > .tool.stack")?.open && [...document.querySelectorAll(".thread > .tool.stack .earlier .tool")].map(n => n.querySelector("summary")?.innerText || n.innerText)')
  check('a click opens the stack and shows the earlier steps', Array.isArray(opened) && opened.length >= 2 && opened.some(t => /a\.txt|Read/.test(t)) && opened.some(t => /apple|Searched/.test(t)), JSON.stringify(opened))
  const finished = await until('![...__ws.chats.values()].some(c => c.busy) && /heard: slow plan/.test(document.querySelector(".thread")?.innerText || "")', 25000)
  check('the turn still finishes', !!finished, await js('document.querySelector(".thread")?.innerText?.slice(0, 800)'))
  const head = await js(`(() => { const c = document.querySelector('.ctl'), sel = c ? [...c.querySelectorAll('select')] : []; return c && { mode: sel.find(x => /may do/.test(x.getAttribute('aria-label') || ''))?.value, model: sel.find(x => x.classList.contains('model'))?.selectedOptions[0]?.textContent, r: (l => l.length && ({ x: Math.min(...l.map(r => r.left)), y: Math.min(...l.map(r => r.top)), width: Math.max(...l.map(r => r.right)) - Math.min(...l.map(r => r.left)), height: Math.max(...l.map(r => r.bottom)) - Math.min(...l.map(r => r.top)) }))([...document.querySelectorAll('body *')].filter(n => !n.children.length && sel.some(x => x.selectedOptions[0]?.textContent === n.textContent.trim())).map(n => n.getBoundingClientRect()).filter(r => r.width > 0)) /* what shows the two menus on screen (the menus themselves are drawn over) */, cut: sel.filter(x => x.scrollWidth > x.clientWidth + 1).length } })()`)
  check('a file Grok only read is not offered for Review changes', !(await js('[...document.querySelectorAll("details.changed")].some(n => n.offsetParent)')), await js('document.querySelector("details.changed")?.innerText || ""'))
  check('the chat header names Grok, and keeps the permission menu Grok follows', head?.model === 'Grok 4.7' && !!head.mode && !head.cut, JSON.stringify(head))
    if (process.argv.includes('--shots') && head?.r?.width) { const r = await cdp('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, head.r.x - 30), y: Math.max(0, head.r.y - 16), width: head.r.width + 60, height: head.r.height + 32, scale: 2 } }), dir = path.join(HERE, '..', 'shots'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'grok-chat-header.png'), Buffer.from(r.result.data, 'base64')) }
  check('the page wrote no errors', !logs.length, logs.join('\n'))
} catch (e) { check(e.message, false, errs.slice(-400)) }
try { ed?.kill() } catch {}; E.stdin.end(); web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) } catch {}
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
