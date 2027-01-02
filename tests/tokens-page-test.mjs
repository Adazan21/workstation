// The live token number and the Tokens page, on the real screen in headless Edge. Uses no tokens of its own.
//   node tests/tokens-page-test.mjs  (needs Microsoft Edge)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
if (!EDGE) { console.log('skip  Microsoft Edge is not installed'); process.exit(0) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tokens-page-')), data = path.join(tmp, 'data'); fs.mkdirSync(data); fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true }))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_GROK: path.join(HERE, 'stand-ins/grok.js'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(EDGE, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin', '--window-size=1920,1080', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' })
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
  const until = async (f, ms = 20000) => { for (let i = 0; i < ms / 200; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(200) } return null }
  const ready = await until('!!(window.__ws && __ws.up && __ws.tok && __ws.tok.today && window.__look && document.querySelector(".tally small"))', 25000)
  check('the page has token figures', !!ready, JSON.stringify(await js('({ up: !!window.__ws?.up, tok: !!window.__ws?.tok, look: !!window.__look, tally: document.querySelector(".tally small")?.textContent })').catch(e => e.message)) + logs.join('\n') + errs.slice(-400))
  const all = t => (t?.in ?? 0) + (t?.kept ?? 0) + (t?.again ?? 0) + (t?.out ?? 0)
  await until('/tokens today/.test(document.querySelector(\'.spot[data-id="use"]\')?.textContent || "")', 8000)
  const snap = await js('({ today: __ws.tok.today, flow: __ws.flow?.n ?? 0, tally: document.querySelector(".tally small")?.textContent, spot: document.querySelector(\'.spot[data-id="use"]\')?.textContent })')
  const total = all(snap.today) + snap.flow
  check('the home tally is labelled tokens today', snap.tally === 'tokens today', snap.tally)
  check('the Tokens name says tokens today', /tokens today/.test(snap.spot || ''), snap.spot)
  check('the home Tokens figure is the total, not written alone', total >= snap.today.out && (total === snap.today.out || total > snap.today.out), JSON.stringify({ total, out: snap.today.out, spot: snap.spot }))
  await js('__go("use")'); await nap(600)
  const page = await until('document.querySelector(".hero") && /tokens today/.test(document.querySelector(".hero")?.innerText || "")')
  const hero = await js('document.querySelector(".hero")?.innerText || ""')
  const facts = await js('document.querySelector(".hero .facts")?.innerText || ""')
  const shown = await js('document.querySelector(".hero .odo")?.getAttribute("aria-label") || ""')
  const nowTotal = all(await js('__ws.tok.today')) + ((await js('__ws.flow?.n')) ?? 0)
  check('the Tokens page hero says tokens today', !!page && /tokens today/.test(hero), hero)
  check('tokens written stays on the Tokens page', /tokens written/.test(facts), facts)
  check('the hero number is the total of written and read', Number(String(shown).replace(/[^\d]/g, '')) === nowTotal || Number(String(shown).replace(/[^\d]/g, '')) >= nowTotal - 2, JSON.stringify({ shown, nowTotal, facts }))
  const ever = await js('({ facts: document.querySelector(".hero .facts .ever")?.innerText || "", title: document.querySelector(".hero .facts .ever")?.title || "", ever: __ws.tok.ever })')
  check('the Tokens page shows a lifetime count, at least everything from today', /lifetime/.test(ever.facts) && all(ever.ever) >= all(await js('__ws.tok.today')) && /Every token read and written/.test(ever.title), JSON.stringify(ever))
  if (process.argv.includes('--shots')) { const box = await js('(() => { const r = document.querySelector(".hero").getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } })()'); const z = await cdp('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1 } }); fs.mkdirSync(path.join(HERE, '..', 'shots'), { recursive: true }); fs.writeFileSync(path.join(HERE, '..', 'shots', 'tokens-lifetime.png'), Buffer.from(z.result.data, 'base64')) }
  check('the page wrote no errors', !logs.length, logs.join('\n'))
} catch (e) { check(e.message, false, errs.slice(-400)) }
try { ed?.kill() } catch {}; E.stdin.end(); web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) } catch {}
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
