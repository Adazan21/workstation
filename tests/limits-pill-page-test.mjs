// The plan limits on the real screen, in headless Edge with the real GPU: the 3D bar's limits pill follows your lead (Claude, Codex or Grok), opens on hover
// with a spring, says each window plainly, and the Tokens page lists Codex's and Grok's limits only for an AI you have signed in to. Uses no tokens.
//   node tests/limits-pill-page-test.mjs [--shots]   (needs Microsoft Edge; --shots saves pictures in shots\)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots') : null
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
if (!EDGE) { console.log('skip  Microsoft Edge is not installed'); process.exit(0) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'limits-pill-')), data = path.join(tmp, 'data'), now = Date.now(), H = 36e5, D = 864e5
fs.mkdirSync(data); fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true, updateCheck: false }))
fs.writeFileSync(path.join(data, 'limits.json'), JSON.stringify({ at: now, plan: 'max', list: [{ key: 'five_hour', name: 'Five hours', pct: 38.4, resets: now + 2 * H + 14 * 6e4, span: 5 * H }, { key: 'seven_day', name: 'This week', pct: 61, resets: now + 3 * D, span: 7 * D }, { key: 'week_Fable', name: 'Fable this week', pct: 7.5, resets: now + 3 * D, span: 7 * D }], hist: [] }))
const CODEX = { t: 'codexLimits', at: now - 20 * 6e4, list: [{ key: 'codex_primary', name: 'Codex five hours', pct: 12, span: 5 * H, resets: now + 3 * H }, { key: 'codex_secondary', name: 'Codex this week', pct: 32, span: 7 * D, resets: now + 5 * D }] }
const GROK = { t: 'grokLimits', at: now, list: [{ key: 'grok_week', name: 'Grok this week', pct: 33.8, span: 7 * D, resets: now + 6 * D }] }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
fs.mkdirSync(path.join(tmp, 'npm/node_modules/@openai/codex/bin'), { recursive: true }); fs.copyFileSync(path.join(HERE, 'stand-ins/codex.js'), path.join(tmp, 'npm/node_modules/@openai/codex/bin/codex.js'))
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_GROK: path.join(HERE, 'stand-ins/grok.js'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(EDGE, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' })
try {
  let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  let n = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id) } else onEvent(m) }
  const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const logs = [], held = []; let live = false
  const toPage = m => live ? cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` }) : held.push(m)
  function onEvent(m) { if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n') } if (m.method === 'Runtime.exceptionThrown') logs.push((m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) + ' @ ' + m.params.exceptionDetails.url) }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` })
  for (let i = 0; i < 80 && !await js('!!(window.__wvL && window.__wvL.length)').catch(() => false); i++) await nap(100)
  live = true; for (const m of held.splice(0)) await toPage(m)
  E.stdin.write('{"t":"hello"}\n')
  const until = async (f, ms = 20000) => { for (let i = 0; i < ms / 150; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  const shot = async (name, clip) => { if (!SHOTS) return; const r = await cdp('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 2 } } : {}) }); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64')) }
  const box = () => js(`(() => { const p = document.querySelector('.quotaPill'), c = p?.querySelector('.quotaCard'), r = c?.getBoundingClientRect(); return p && !p.hidden && r ? { x: r.left, y: r.top, w: r.width, h: r.height, open: p.getAttribute('aria-expanded') === 'true', names: [...p.querySelectorAll('strong')].map(s => s.textContent), nums: [...p.querySelectorAll('.gg b')].map(b => b.textContent), times: [...p.querySelectorAll('small:not(.gg small)')].map(s => s.textContent).filter(Boolean),
    cut: [...p.querySelectorAll('strong, .quotaPill > div small')].filter(s => s.scrollWidth > s.clientWidth + 1 && getComputedStyle(s).display !== 'inline').map(s => s.textContent) } : null })()`)
  const near = async () => { const b = await box(); return b && { x: Math.max(0, b.x - 24), y: Math.max(0, b.y - 180), width: b.w + 48, height: b.h + 210 } }
  const hover = async on => { const b = await box(); if (!b) return; await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: on ? b.x + b.w / 2 : 30, y: on ? b.y + b.h / 2 : 30 }); await nap(900) }
  const ready = await until('!!(window.__ws && __ws.up && __ws.team?.models?.some(m => m.id === "grok" && m.ready) && __ws.plan && document.querySelector(".quotaPill"))', 30000)
  check('the page has the team and Claude\'s limits', !!ready, logs.join('\n') + errs.slice(-400))
  await js('document.body.classList.remove("askshut")') /* the ask bar open, as when you go to it */
  const claude = await until(`(() => { const p = document.querySelector('.quotaPill'); return p && !p.hidden && p.getBoundingClientRect().width > 0 })()`, 8000); let b = await box()
  check('with Claude leading, the 3D bar shows its five hours in the limits pill', !!claude && b?.names[0] === '5h session' && /^38/.test(b.nums[0]), JSON.stringify(b))
  await shot('limits-pill-claude', await near())
  await hover(true); b = await box(); check('hovering opens it, with every window named plainly', b?.open && b.h > 100 && b.names.includes('Week') && b.names.includes('Fable week') && !b.cut.length, JSON.stringify(b)); await shot('limits-pill-claude-open', await near())
  await hover(false); await nap(400)
  for (const m of [CODEX, GROK]) await toPage(m)
  E.stdin.write('{"t":"team.lead","id":"grok"}\n'); await until('__ws.team?.lead === "grok"', 8000); await nap(600); b = await box()
  check('with Grok leading, the pill shows Grok\'s week, and says plainly when it starts over', b?.names[0] === 'Week' && /^34/.test(b.nums[0]) && /^Resets [A-Z][a-z]{2}$/.test(b.times[0] ?? ''), JSON.stringify(b)); await shot('limits-pill-grok', await near())
  await hover(true); b = await box(); check('and opened, it names Grok', b?.open && b.names.includes('Grok 4.7') && !b.cut.length, JSON.stringify(b)); await shot('limits-pill-grok-open', await near()); await hover(false)
  E.stdin.write('{"t":"team.lead","id":"codex"}\n'); await until('__ws.team?.lead === "codex"', 8000); await nap(300)
  const moving = await js(`(() => { const g = document.querySelector('.quotaPill .gg'); return !!g })()`); await nap(1400); b = await box()
  check('with Codex leading, its five hours and its week, the needle resting on the figure', moving && b?.names[0] === '5h session' && b.nums[0] === '12%' && b.names.includes('Week'), JSON.stringify(b)); await shot('limits-pill-codex', await near())
  await hover(true); await shot('limits-pill-codex-open', await near()); await hover(false)
  await js('__go("use")'); await nap(900)
  const page = await until('document.querySelector(".use .lims")?.innerText', 10000)
  check('the Tokens page lists Codex\'s and Grok\'s limits, each said plainly with when it was reported', /Codex five hours/.test(page || '') && /Codex this week/.test(page || '') && /Grok this week/.test(page || '') && /Codex, as of/.test(page || '') && /Grok, as of/.test(page || ''), page)
  check('the button to check again comes after every AI\'s limits', await js(`(() => { const l = document.querySelector('.use .lims'); return l.lastElementChild.matches('.btns') && l.querySelectorAll(':scope > .limgrp').length === 3 })()`))
  if (SHOTS) { const r = await js(`(() => { const r = document.querySelector('.use .lims').getBoundingClientRect(); return { x: r.left - 20, y: r.top - 20, width: r.width + 40, height: Math.min(900, r.height + 40) } })()`); await shot('limits-tokens-page', r) }
  E.stdin.write('{"t":"team.lead","id":"claude-opus"}\n'); await until('__ws.team?.lead === "claude-opus"', 8000)
  await toPage({ t: 'team', ...(await js('__ws.team')), models: (await js('__ws.team.models')).map(m => m.kind === 'codex' ? { ...m, ready: false, fix: 'install', why: 'Codex is not installed' } : m) })
  await toPage({ t: 'codexLimits', at: 0, list: [] }); await nap(2800)
  const page2 = await js('document.querySelector(".use .lims")?.innerText || ""')
  check('an AI that is not there gets no empty rows on the Tokens page', !/Codex/.test(page2) && /Grok this week/.test(page2), page2)
  const mine = logs.filter(l => !/games\/look\.js/.test(l)) /* the games look is loaded twice on this page (app.js), a separate known problem */
  check('the page wrote no errors', !mine.length, mine.join('\n'))
} catch (e) { check(e.message, false, errs.slice(-400)) }
try { ed?.kill() } catch {}; E.stdin.end(); web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) } catch {}
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
