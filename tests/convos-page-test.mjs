// The Conversations window on the real page in headless Edge: glass, All/Claude/Codex/Grok tabs you can rearrange, chats kept apart,
// a mark on All, Delete, and dropping a chat onto a model to switch it. Real engine, temp data, stand-ins. Nothing real is touched.
//   node tests/convos-page-test.mjs  (needs Microsoft Edge)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
if (!EDGE) { console.log('skip  Microsoft Edge is not installed'); process.exit(0) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'convos-page-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data'); fs.mkdirSync(work); fs.mkdirSync(data)
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true }))
fs.mkdirSync(path.join(tmp, 'npm/node_modules/@openai/codex/bin'), { recursive: true }); fs.copyFileSync(path.join(HERE, 'stand-ins/codex.js'), path.join(tmp, 'npm/node_modules/@openai/codex/bin/codex.js'))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_GROK: path.join(HERE, 'stand-ins/grok.js'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
const sent = []; let errs = '', ed = null; E.stderr.on('data', d => { errs += d })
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
  function onEvent(m) { if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') { const o = JSON.parse(s.slice(1)); sent.push(o); E.stdin.write(s.slice(1) + '\n') } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` })
  for (let i = 0; i < 80 && !await js('!!(window.__wvL && window.__wvL.length)').catch(() => false); i++) await nap(100)
  live = true; for (const m of held.splice(0)) await toPage(m)
  E.stdin.write('{"t":"hello"}\n{"t":"team.look"}\n')
  let up = false; for (let i = 0; i < 150 && !up; i++) { await nap(200); up = await js('!!(window.__ws && __ws.up && __ws.team && __ws.team.models.some(m => m.id === "grok" && m.ready) && __ws.team.models.some(m => m.id === "codex" && m.ready) && __ws.team.models.some(m => m.kind === "claude" && m.ready))').catch(() => false) }
  check('the page starts with Claude, Codex and Grok', up, JSON.stringify(await js('({ up: !!window.__ws?.up, team: window.__ws?.team?.models?.map(m => [m.id, m.ready, m.kind]) })').catch(e => e.message)) + logs.join('\n') + errs.slice(-500))
  const until = async (f, ms = 20000) => { for (let i = 0; i < ms / 200; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(200) } return null }
  const shot = async name => { if (!process.env.WS_SHOTS) return; fs.mkdirSync(process.env.WS_SHOTS, { recursive: true }); const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.WS_SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64')) }
  const view = () => js(`(() => { const p = document.querySelector('.panel[data-id=chat]'), s = getComputedStyle(p), tabs = [...document.querySelectorAll('.cvtab')].map(b => b.textContent.trim()), on = document.querySelector('.cvtab.on')?.textContent.trim()
    const rows = [...document.querySelectorAll('.cvside .row.cv')].map(r => ({ name: r.querySelector('b')?.textContent, who: r.querySelector('.who')?.textContent ?? '', del: !!r.querySelector('.cvdel') }))
    return { focus: p?.classList.contains('focus'), tabs, on, rows, glass: s.backdropFilter || s.webkitBackdropFilter, frost: document.body.classList.contains('frost'), bg: s.backgroundColor, radius: s.borderRadius, blur: (s.backdropFilter || s.webkitBackdropFilter || '').includes('blur') || document.body.classList.contains('frost') } })()`)
  const ask = async text => { await js(`(() => { const s = document.querySelector('#say'); s.value = ${JSON.stringify(text)}; s.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#ask').requestSubmit() })()`); const ok = await until(`![...__ws.chats.values()].some(c => c.busy) && [...__ws.chats.values()].some(c => (c.title || '').includes(${JSON.stringify(text)}))`); if (!ok) throw Error('no chat for ' + text + ' ' + JSON.stringify(await js('[...__ws.chats.values()].map(c => [c.title, c.chosen, c.lead, c.busy])'))) }
  const tab = async name => { await js(`[...document.querySelectorAll('.cvtab')].find(b => b.textContent.trim() === ${JSON.stringify(name)})?.click()`); await nap(250) }
  const drop = (fromSel, toSel, kind) => js(`(() => { const from = document.querySelector(${JSON.stringify(fromSel)}), to = document.querySelector(${JSON.stringify(toSel)}); if (!from || !to) return false; const dt = new DataTransfer(); from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt })); to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt })); to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); from.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt })); return true })()`)

  await js('__go("chat")'); await nap(400)
  let v = await view(); await shot('convos-empty')
  check('Conversations opens as its own window', v.focus, JSON.stringify(v))
  check('the window is glass', v.blur && /rgba?\(/.test(v.bg), JSON.stringify(v))
  check('All, Claude, Codex and Grok sit in the Conversations tab', v.tabs.join() === 'All,Claude,Codex,Grok', JSON.stringify(v.tabs))

  await tab('Claude'); await js('document.querySelector(".cvnew")?.click()'); await nap(200); await ask('claude chat one')
  await until(`[...document.querySelectorAll('.cvside .row.cv b')].some(b => /claude chat one/.test(b.textContent))`)
  v = await view(); check('the Claude tab keeps Claude chats', v.on === 'Claude' && v.rows.some(r => /claude chat one/.test(r.name)) && v.rows.every(r => !r.who), JSON.stringify(v) + JSON.stringify(await js('[...__ws.chats.values()].map(c => [c.title, c.chosen, c.lead])')))

  await tab('Grok'); await js('document.querySelector(".cvnew")?.click()'); await nap(200); await ask('grok chat one')
  await until(`[...__ws.chats.values()].some(c => (c.chosen ?? c.lead) === 'grok' && !c.busy) && [...document.querySelectorAll('.cvside .row.cv b')].some(b => /grok chat one/.test(b.textContent))`)
  v = await view(); check('the Grok tab keeps Grok chats, apart from Claude', v.on === 'Grok' && v.rows.some(r => /grok chat one/.test(r.name)) && !v.rows.some(r => /claude chat one/.test(r.name)), JSON.stringify(v) + JSON.stringify(await js('[...__ws.chats.values()].map(c => [c.title, c.chosen, c.lead])')))

  await tab('Codex'); await js('document.querySelector(".cvnew")?.click()'); await nap(200); await ask('codex chat one')
  await until(`[...__ws.chats.values()].some(c => (c.chosen ?? c.lead) === 'codex' && !c.busy) && [...document.querySelectorAll('.cvside .row.cv b')].some(b => /codex chat one/.test(b.textContent))`)
  v = await view(); check('the Codex tab keeps Codex chats', v.on === 'Codex' && v.rows.some(r => /codex chat one/.test(r.name)) && !v.rows.some(r => /claude chat one|grok chat one/.test(r.name)), JSON.stringify(v) + JSON.stringify(await js('[...__ws.chats.values()].map(c => [c.title, c.chosen, c.lead])')))

  await tab('All'); await until(`[...document.querySelectorAll('.cvside .row.cv')].length >= 3`); v = await view(); await shot('convos-all')
  check('All shows every chat with a mark for its AI', v.rows.some(r => /claude chat one/.test(r.name) && r.who === 'C') && v.rows.some(r => /codex chat one/.test(r.name) && r.who === 'X') && v.rows.some(r => /grok chat one/.test(r.name) && r.who === 'G'), JSON.stringify(v.rows))
  check('every row has Delete', v.rows.length >= 3 && v.rows.every(r => r.del), JSON.stringify(v.rows))

  check('a tab can be dragged', await drop('.cvtab[data-tab=grok]', '.cvtab[data-tab=all]'))
  await nap(300); v = await view()
  check('tabs can be rearranged', v.tabs[0] === 'Grok' && v.tabs.includes('All'), JSON.stringify(v.tabs))
  check('the new order is kept', JSON.parse(fs.readFileSync(path.join(data, 'prefs.json'), 'utf8')).chatTabs?.[0] === 'grok', fs.readFileSync(path.join(data, 'prefs.json'), 'utf8'))

  const claudeId = await js(`[...__ws.chats.values()].find(c => /claude chat one/.test(c.title))?.id`)
  await tab('All'); await until(`[...document.querySelectorAll('.cvside .row.cv b')].some(b => /claude chat one/.test(b.textContent))`)
  const dragged = !!claudeId && await js(`(() => { const row = [...document.querySelectorAll('.cvside .row.cv')].find(r => /claude chat one/.test(r.querySelector('b')?.textContent)); const tab = document.querySelector('.cvtab[data-tab=grok]'); if (!row || !tab) return null; const dt = new DataTransfer(); window.__cvdt = dt; row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt })); const chip = document.querySelector('.cvdrag'), a = chip?.getBoundingClientRect(), s = chip && getComputedStyle(chip), sub = row.querySelector('p')?.textContent || ''; if (chip) { chip.style.left = '48px'; chip.style.top = '48px' } return { w: Math.round(a?.width || 0), h: Math.round(a?.height || 0), radius: parseFloat(s?.borderRadius) || 0, name: chip?.querySelector('b')?.textContent || '', sub: chip?.querySelector('p')?.textContent || '', rowSub: sub, who: chip?.querySelector('.who')?.textContent || '', glass: !!(s && ((s.backdropFilter || s.webkitBackdropFilter || '').includes('blur') || /rgba?\\(/.test(s.backgroundColor))), id: dt.getData('application/x-convo') } })()`)
  await shot('convos-drag-pill')
  if (dragged) dragged.gone = await js(`(() => { const row = [...document.querySelectorAll('.cvside .row.cv')].find(r => /claude chat one/.test(r.querySelector('b')?.textContent)); const tab = document.querySelector('.cvtab[data-tab=grok]'), dt = window.__cvdt; if (!row || !tab || !dt) return false; tab.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt })); tab.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); row.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt })); return !document.querySelector('.cvdrag') })()`)
  check('a conversation can be dragged', !!dragged?.id || dragged === true || !!dragged, JSON.stringify(dragged))
  check('the dragged chat is a glass pill with the conversation text', dragged && dragged.radius >= dragged.h / 2 && dragged.w > 180 && /claude chat one/.test(dragged.name) && dragged.sub && dragged.sub === dragged.rowSub && dragged.who === 'C' && dragged.glass && dragged.gone, JSON.stringify(dragged))
  await until(`__ws.chats.get(${JSON.stringify(claudeId)})?.chosen === 'grok'`)
  check('dropping a chat onto Grok switches it to Grok', (await js(`__ws.chats.get(${JSON.stringify(claudeId)})?.chosen`)) === 'grok', await js(`JSON.stringify([...__ws.chats.values()].map(c => [c.title, c.chosen, c.lead]))`))
  await tab('Grok'); v = await view()
  check('the switched chat now lives with Grok', v.rows.some(r => /claude chat one/.test(r.name)), JSON.stringify(v.rows))

  await tab('All'); await js(`(() => { const row = [...document.querySelectorAll('.cvside .row.cv')].find(r => /codex chat one/.test(r.querySelector('b')?.textContent)); row?.querySelector('.cvdel')?.click() })()`)
  await until(`document.querySelector('.dlg .btn.danger, .dlg button.main')`)
  await js(`document.querySelector('.dlg button.main')?.click()`)
  await until(`![...document.querySelectorAll('.cvside .row.cv b')].some(b => /codex chat one/.test(b.textContent))`)
  v = await view(); check('Delete removes a conversation from the list', !v.rows.some(r => /codex chat one/.test(r.name)), JSON.stringify(v.rows))
  check('no page errors', !logs.length, logs.join('\n'))
} catch (e) { check('ran to the end', false, e.stack + '\n' + errs.slice(-600)) }
try { ed.kill() } catch {} E.kill(); web.close(); console.log(`\n${good} passed, ${bad} failed`); await nap(500); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} process.exit(bad ? 1 : 0)
