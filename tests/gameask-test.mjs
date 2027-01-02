// GameAsk's settings: the real GameAsk.exe under gameask.mjs, then the real Settings page in headless Edge over the engine (temp data, stand-in Claude).
// node tests/gameask-test.mjs [picture.png] (needs Microsoft Edge)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { gameask, goodKey } from '../app/gameask.mjs'
const page = async f => { const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path'), { pathToFileURL, fileURLToPath } = await import('node:url'); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pagejs-')), t = path.join(d, path.basename(f, '.js') + '.mjs'); fs.copyFileSync(fileURLToPath(new URL(f, import.meta.url)), t); try { return await import(pathToFileURL(t)) } finally { fs.rmSync(d, { recursive: true, force: true }) } } /* the page's modules are plain .js: a .mjs copy loads on any Node (20 needs a flag otherwise) */
const { keyOf } = await page('../app/looks/shared/gameask.js')
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gameask-')), dir = n => { const d = path.join(tmp, n); fs.mkdirSync(d); return d }
const until = async (f, ms = 8000) => { for (let i = 0; i < ms / 100; i++) { const v = await f(); if (v) return v; await nap(100) } return null }

check('keys: function keys and Ctrl or Alt with a letter', ['F7', 'Shift+F8', 'Ctrl+Alt+G', 'Ctrl+Shift+Space', 'Pause'].every(goodKey))
check('keys: nothing you type with, and nothing odd', !['G', 'Shift+A', 'Space', 'F25', 'F7\nmodel=x', '', null].some(goodKey))
const ev = (code, m = {}) => ({ code, ...m }); check('key presses are named the way GameAsk reads them', keyOf(ev('F9')) === 'F9' && keyOf(ev('KeyG', { ctrlKey: true, altKey: true })) === 'Ctrl+Alt+G' && keyOf(ev('KeyG')) === null && keyOf(ev('ControlLeft', { ctrlKey: true })) === '')
check('every key the page offers is one the engine takes', ['F1', 'F24', 'Pause', 'ScrollLock', 'Insert'].map(c => keyOf(ev(c))).every(goodKey) && ['KeyA', 'Digit4', 'Numpad4', 'Space', 'Backquote', 'Backslash', 'PageUp', 'Home', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Semicolon', 'Quote', 'Comma', 'Period', 'Slash', 'ArrowUp', 'ArrowLeft'].map(c => keyOf(ev(c, { ctrlKey: true }))).every(goodKey))

const make = (name, prefs) => { const data = dir(name), seen = []; const g = gameask({ here: APP, data, env: () => ({ ...process.env, GAMEASK_TEST: tmp.replace(/\W/g, '') + name }), say: m => seen.push(m), prefs: () => prefs }); return { g, seen, last: () => seen.at(-1), ini: () => fs.readFileSync(path.join(data, 'gameask.ini'), 'utf8'), set: p => { Object.assign(prefs, p); g.changed(p) } } }
const a = make('a', { gameaskKey: 'Ctrl+Alt+F9' }), b = make('b', { gameaskKey: 'Ctrl+Alt+F10' })
try {
  a.g.start(); b.g.start()
  check('it starts and its key works', await until(() => a.last()?.state === 'ok') && await until(() => b.last()?.state === 'ok'), JSON.stringify(a.last()))
  b.set({ gameaskKey: 'Ctrl+Alt+F9' }); check('a key in use elsewhere is reported', await until(() => b.last()?.state === 'taken'), JSON.stringify(b.last()))
  a.set({ gameaskKey: 'Ctrl+Alt+F11' }); await until(() => a.seen.filter(m => m.state === 'ok').length > 1 && a.last().key === 'Ctrl+Alt+F11'); await nap(300)
  b.set({ gameaskKey: 'Ctrl+Alt+F8' }); await until(() => b.last()?.state === 'ok'); b.set({ gameaskKey: 'Ctrl+Alt+F9' }); await nap(400); check('a changed key lets go of the old one, with no restart', b.last()?.state === 'ok', JSON.stringify(b.last()))
  b.g.wait(true); await nap(300); a.set({ gameaskKey: 'Ctrl+Alt+F9' }); check('while Settings waits, it lets go of its key', !!(await until(() => a.last()?.key === 'Ctrl+Alt+F9' && a.last().state === 'ok', 1500)), JSON.stringify(a.last())); a.set({ gameaskKey: 'Ctrl+Alt+F11' }); await nap(400); b.seen.length = 0; b.g.wait(false); check('and takes it back after', !!(await until(() => b.last()?.state === 'ok')), JSON.stringify(b.last()))
  a.set({ gameaskModel: 'haiku', gameaskSearch: false, gameaskDim: 30 }); check('the rest is written for it', /model=haiku\nsearch=off\ndim=30\n/.test(a.ini()), a.ini())
  for (const k of ['Oemtilde', 'Oem1', 'Oem5', 'Oem6', 'Oem7', 'OemMinus', 'Oemplus', 'OemOpenBrackets', 'Oemcomma', 'OemPeriod', 'OemQuestion', 'Up', 'D4', 'NumPad4']) { a.seen.length = 0; a.set({ gameaskKey: 'Ctrl+Alt+Shift+' + k }); const r = await until(() => a.seen.slice(1).find(m => m.state), 2000); await nap(120); if (a.last().state === 'bad') check('GameAsk.exe knows ' + k, false, JSON.stringify(a.last())) }
  for (let i = 0; i < 40; i++) a.set({ gameaskDim: i }); await nap(400); check('many changes at once: the last one is kept', /dim=39\n/.test(a.ini()), a.ini())
  a.set({ gameask: false }); check('off: it closes', a.last().running === false && a.last().on === false); a.set({ gameask: true }); a.seen.length = 0; check('and back on', await until(() => a.last()?.state === 'ok'), JSON.stringify(a.last()))
} finally { a.g.close(); b.g.close() }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
const data = dir('data'); fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ setupDone: true, updateCheck: false }))
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude-ctl.mjs'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d }); const prof = dir('edge'); fs.mkdirSync(path.join(prof, 'Default')); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const edge = spawn(EDGE, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin', '--window-size=1920,1080', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' })
try {
  const port = await until(() => { try { return fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }, 15000)
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  let n = 0; const wait = new Map(), sent = [], logs = []; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id) } else if (m.method === 'Runtime.bindingCalled') { const s = m.params.payload; if (s[0] === 'E') { sent.push(JSON.parse(s.slice(1))); E.stdin.write(s.slice(1) + '\n') } } else if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) }
  const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async x => (await cdp('Runtime.evaluate', { expression: x, returnByValue: true })).result?.result?.value
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { try { toPage(JSON.parse(l)) } catch {} })
  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` }); await until(() => js(`!!document.querySelector('#settings')`), 20000)
  check('its state reaches the page', await until(async () => { if (await js(`!!window.__ws?.gameask`)) return true; E.stdin.write('{"t":"hello"}\n'); await nap(900) }, 6000))
  const pane = () => js(`document.querySelector('#settings .pane')?.innerText ?? ''`), press = (code, more = '') => js(`document.querySelector('#settings [aria-label="Change the key"]').dispatchEvent(new KeyboardEvent('keydown', { code: '${code}', bubbles: true, cancelable: true${more} }))`)
  await until(() => js(`(window.__ws?.showSettings?.('GameAsk'), /Key: F7/.test(document.querySelector('#settings .pane')?.innerText ?? ''))`), 15000)
  const text = await pane(); check('the tab shows its settings', ['Key: F7', 'Search the web', 'Darken the game: 60%', 'Sonnet', 'Not running'].every(x => text.includes(x)), text + errs)
  const fit = await js(`(() => { const t = document.querySelector('#settings .tabs'), i = document.querySelector('#settings .inner'); return [t.scrollWidth, t.clientWidth, i.scrollWidth, i.clientWidth, Math.max(...[...t.children].map(b => b.getBoundingClientRect().right)) - t.getBoundingClientRect().right].join() })()`), f = fit.split(',').map(Number)
  check('nine tabs still fit', f[0] <= f[1] && f[2] <= f[3] && f[4] <= 0, fit)
  await toPage({ ...(await js('window.__ws.gameask')), running: true, state: 'ok' }); await nap(300)
  if (process.argv[2]) fs.writeFileSync(process.argv[2], Buffer.from((await cdp('Page.captureScreenshot', { format: 'png', clip: await js(`(() => { const r = document.querySelector('#settings').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 760), scale: 1 } })()`) })).result.data, 'base64'))
  // a real mouse and real keys, as a person has them: the browser decides what they reach
  const click = async sel => { const [x, y] = await js(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`); for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }) }
  const key = async (code, vk, modifiers = 0) => { for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, code, key: code.replace(/^Key/, '').toLowerCase().replace(/^f(\d)/, 'F$1'), windowsVirtualKeyCode: vk, modifiers }) }
  const CHANGE = '#settings [aria-label="Change the key"]', label = pane
  await click(CHANGE); check('Change waits for a key', /Press the new key/.test(await label()) && sent.some(m => m.t === 'gameask.wait' && m.on), await label())
  await key('KeyG', 71); check('a plain letter is refused, and says why', /needed for typing/.test(await pane()) && !sent.some(m => m.prefs?.gameaskKey), await pane())
  await js('__ws.showSettings()'); await nap(200); check('it still waits after the page draws itself again', /Press the new key/.test(await label()), await label())
  await key('Escape', 27); check('Esc cancels, and Settings stays open', /Key: F7/.test(await pane()) && !(await js(`document.querySelector('#settings').hidden`)), await pane())
  await click(CHANGE); await js('__ws.showSettings()'); await key('KeyG', 71, 3); check('Ctrl + Alt + a letter works', !!(await until(async () => /Key: Ctrl \+ Alt \+ G/.test(await pane()), 3000)), await pane())
  // each part of a press on its own, as fingers make them: Ctrl goes down (and repeats), then the letter
  const part = (type, code, keyName, vk, modifiers = 0, autoRepeat = false) => cdp('Input.dispatchKeyEvent', { type, code, key: keyName, windowsVirtualKeyCode: vk, modifiers, autoRepeat })
  await click(CHANGE); await key('KeyG', 71); await part('rawKeyDown', 'ControlLeft', 'Control', 17, 2); await part('rawKeyDown', 'ControlLeft', 'Control', 17, 2, true); check('Ctrl held shows at once, and the warning goes', /Ctrl \+ …/.test(await pane()) && !/needed for typing/.test(await pane()), await pane())
  await js('__ws.showSettings()'); await part('rawKeyDown', 'KeyJ', 'j', 74, 2); await part('keyUp', 'KeyJ', 'j', 74, 2); await part('keyUp', 'ControlLeft', 'Control', 17); check('Ctrl held, then a letter', !!(await until(async () => /Key: Ctrl \+ J/.test(await pane()), 3000)), await pane())
  await click(CHANGE); await part('rawKeyDown', 'AltLeft', 'Alt', 18, 1); await part('keyUp', 'AltLeft', 'Alt', 18); check('Alt tapped and let go is remembered', /Alt \+ …/.test(await pane()), await pane()); await key('KeyK', 75); check('then a letter', !!(await until(async () => /Key: Alt \+ K/.test(await pane()), 3000)), await pane())
  await click(CHANGE); await js('__ws.showSettings()'); await key('F8', 119); check('a new key is saved and shown', !!(await until(async () => /Key: F8/.test(await pane()), 3000)) && sent.some(m => m.prefs?.gameaskKey === 'F8') && sent.filter(m => m.t === 'gameask.wait').at(-1).on === false, await pane())
  await js(`[...document.querySelectorAll('#settings .choose button')].find(b => /Haiku/.test(b.textContent)).click()`); check('a new model is saved and shown', !!(await until(() => js(`/Haiku/.test(document.querySelector('#settings .choose [aria-pressed=true]')?.textContent)`))))
  await js(`document.querySelector('#settings .pane input[role=switch]').click()`); check('switched off, the rest folds away', !!(await until(async () => !/Key:/.test(await pane()))), await pane())
  const saved = JSON.parse(fs.readFileSync(path.join(data, 'prefs.json'), 'utf8')); check('and it is all kept', saved.gameask === false && saved.gameaskKey === 'F8' && saved.gameaskModel === 'haiku', JSON.stringify(saved))
  check('the engine ran throughout (it closes itself when one of its files was just edited: run this again)', E.exitCode === null)
  check('no page errors', !logs.length, logs.join('\n'))
} finally { edge.kill(); E.stdin.end(); web.close(); await nap(1200); E.kill(); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)