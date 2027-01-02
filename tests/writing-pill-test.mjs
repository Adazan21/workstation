// The writing pill in a busy chat counts tokens read and written. Real engine, temp data, stand-in Grok. Uses no tokens of its own.
//   node tests/writing-pill-test.mjs  (needs Microsoft Edge)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
if (!EDGE) { console.log('skip  Microsoft Edge is not installed'); process.exit(0) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'writing-pill-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data'), grokHome = path.join(tmp, 'grok'), session = 'grok-1'
fs.mkdirSync(work); fs.mkdirSync(data); fs.mkdirSync(path.join(grokHome, 'agent-host', 'sessions', session), { recursive: true }); fs.writeFileSync(path.join(work, 'a.txt'), 'apple\n')
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true }))
const usage = (inn, cached, out) => fs.writeFileSync(path.join(grokHome, 'agent-host', 'sessions', session, 'usage.json'), JSON.stringify({
  sessionId: session, updatedAt: new Date().toISOString(),
  session: { inputTokens: inn, outputTokens: out, cachedReadTokens: cached, cacheCreationTokens: 0, primaryModelId: 'grok-4.7' },
  turns: [{ turnNumber: 1, endedAt: new Date().toISOString(), turnId: 'turn-' + Date.now(), inputTokens: inn, outputTokens: out, cachedReadTokens: cached, cacheCreationTokens: 0, primaryModelId: 'grok-4.7' }],
}))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_GROK: path.join(HERE, 'stand-ins/grok.js'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), GROK_HOME: grokHome, APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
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
  function onEvent(m) { if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n') } if (m.method === 'Runtime.exceptionThrown') logs.push((m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) + ' @ ' + (m.params.exceptionDetails.url ?? '') + ':' + (m.params.exceptionDetails.lineNumber ?? '')) }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` })
  for (let i = 0; i < 80 && !await js('!!(window.__wvL && window.__wvL.length)').catch(() => false); i++) await nap(100)
  live = true; for (const m of held.splice(0)) await toPage(m)
  E.stdin.write('{"t":"hello"}\n{"t":"team.look"}\n')
  const until = async (f, ms = 20000) => { for (let i = 0; i < ms / 200; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(200) } return null }
  const up = await until('!!(window.__ws && __ws.up && __ws.team && __ws.team.models.some(m => m.id === "grok" && m.ready) && __ws.tok)', 25000)
  check('the page starts with Grok ready', !!up, JSON.stringify(await js('({ up: !!window.__ws?.up, team: window.__ws?.team?.models?.map(m => [m.id, m.ready]), tok: !!window.__ws?.tok })').catch(e => e.message)) + logs.join('\n') + errs.slice(-400))
  await js('__go("chat")'); await nap(400)
  await js('[...document.querySelectorAll(".cvtab")].find(b => b.textContent.trim() === "Grok")?.click()'); await nap(250)
  await js('document.querySelector(".cvnew")?.click()'); await nap(200)
  const typeSend = async text => { await js(`(() => { const s = document.querySelector('#say'); s.value = ${JSON.stringify(text)}; s.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#ask').requestSubmit() })()`) }
  await typeSend('hello first')
  const named = await until(`[...__ws.chats.values()].some(c => c.grok === ${JSON.stringify(session)} && !c.busy)`, 15000)
  check('the first Grok answer leaves the chat with its session', !!named, await js('[...__ws.chats.values()].map(c => [c.grok, c.busy, c.lead])'))
  await typeSend('slow long')
  const pill = await until('document.querySelector(".now .odo") && [...__ws.chats.values()].some(c => c.busy)', 15000)
  check('the writing pill is on the busy chat', !!pill, await js('document.querySelector(".livebox")?.innerText || ""'))
  const chat = await until(`(() => { const c = [...__ws.chats.values()].find(c => c.busy && c.grok); return c && { id: c.id, grok: c.grok, turns: c.turns } })()`, 10000)
  check('the busy chat is the Grok stand-in session', chat?.grok === session, JSON.stringify(chat ?? await js('[...__ws.chats.values()].map(c => [c.id, c.grok, c.busy, c.lead])')))
  const before = await js(`(() => { const c = [...__ws.chats.values()].find(c => c.busy), l = __ws.tok?.life?.[c.grok] || { in: 0, kept: 0, again: 0, out: 0, usd: 0, n: 0 }; return { id: c.id, key: c.grok, life: l, tok: __ws.tok } })()`)
  const old = { ...before.tok, turn: { [before.key]: 40 }, life: { ...(before.tok.life || {}), [before.key]: { ...before.life, in: (before.life.in ?? 0) + 15000, out: (before.life.out ?? 0) + 40 } } }
  delete old.turnOut
  let oldShown = 0
  for (let i = 0; i < 10 && !(oldShown > 10000); i++) { await toPage({ t: 'tok', s: old }); await nap(120); oldShown = await js(`Number(String(document.querySelector('.now .odo')?.getAttribute('aria-label') || '').replace(/[^\\d]/g, ''))`) || 0 }
  check('an older collector that still sends written-only turn counts still moves the pill by what was read', oldShown > 10000, JSON.stringify({ oldShown, before: { key: before.key, life: before.life }, turn: old.turn }))
  usage(50000, 40000, 80)
  const counted = await until(`(() => { const c = [...__ws.chats.values()].find(c => c.busy); if (!c) return null; const turn = __ws.tok?.turn?.[c.grok] ?? 0, out = __ws.tok?.turnOut?.[c.grok] ?? 0; const shown = Number(String(document.querySelector('.now .odo')?.getAttribute('aria-label') || '').replace(/[^\\d]/g, '')); return turn > out && out > 0 && shown > out && shown >= turn ? { turn, out, shown } : null })()`, 20000)
  check('the writing pill counts this answer read and written, not written alone', !!counted && counted.shown > counted.out && counted.turn > counted.out, JSON.stringify(counted ?? await js(`({ turn: __ws.tok?.turn, turnOut: __ws.tok?.turnOut, pill: document.querySelector('.now .odo')?.getAttribute('aria-label'), busy: [...__ws.chats.values()].map(c => [c.grok, c.busy]) })`)))
  check('the page wrote no errors', !logs.filter(x => !/games\/look\.js/.test(x)).length, logs.join('\n'))
} catch (e) { check(e.message, false, errs.slice(-400)) }
try { ed?.kill() } catch {}; E.stdin.end(); web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) } catch {}
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
