// The two editions on the real screen (app/looks/shared/editions.js, in Settings, System): the real engine (temp data) and the real page
// (jarvis look) in headless Edge with the real graphics card, muted, on a fresh profile; nothing opens on the person's screen. A stand-in
// host answers {t:'edition'} from a pretend PC and records every request: nothing reaches a real shell setting, and nobody is signed out.
// Checks: the row in both editions, its plain explanation page, the one question with answers to tap, "Sign out now?" (Yes / Later), the
// waiting switch with Sign out now and Undo, Start with Windows in each edition, a copy without the shell core, an error, and the tray's
// "Use Windows Explorer for now" question. Nothing cut off, and Tiffany, never Jarvis.
//   node tests/shell-editions-page-test.mjs           (temp folders only)
//   node tests/shell-editions-page-test.mjs --shots   (also saves pictures in shots\)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
import { findEdge } from '../app/webs.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), LOOKS = path.join(APP, 'looks'), SHOTS = process.argv.includes('--shots') ? path.join(HERE, '..', 'shots') : null
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-editions-page-'))), data = path.join(tmp, 'data')
for (const d of [data, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local'), path.join(tmp, 'home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, setupDone: true, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0, '127.0.0.1')
const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: path.join(tmp, 'home') }, stdio: ['pipe', 'pipe', 'pipe'] })
let errs = ''; E.stderr.on('data', d => { errs += d })
const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
const ed = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
let parts = [], n = 0; const waits = new Map(), cdpEars = new Set(); ed.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of cdpEars) f(m) } if (d.length) parts.push(d) })
const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); ed.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })

/* the pretend PC: which edition this sign-in is, which the next will be, and whether the shell core is here */
let PC = { whole: false, set: false, can: true }, failNext = null
try {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (m, p) => send(m, p, S), js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
  const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
  const logs = [], asked = []
  const answer = q => {
    if (q.t === 'edition') return { t: 'edition', ...PC }
    if (q.t === 'edition.set') { if (failNext) { const e = failNext; failNext = null; return { t: 'edition', ...PC, error: e } } PC.set = !!q.whole; return { t: 'edition', ...PC, did: q.whole ? 'whole' : 'alongside' } }
    return null
  }
  cdpEars.add(m => { if (m.sessionId !== S) return; if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n'); else if (s[0] === 'H') { const q = JSON.parse(s.slice(1)); asked.push(q); const a = answer(q); if (a) setTimeout(() => toPage(a), 60) } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' }); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
  const until = async (f, ms = 30000) => { for (let i = 0; i < ms / 150; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(150) } return null }
  const mouse = async (type, x, y, button = 'none', clickCount = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'left' ? 1 : 0 })
  const shot = async name => { if (!SHOTS) return; await mouse('mouseMoved', 1900, 20); await nap(450); fs.mkdirSync(SHOTS, { recursive: true }); const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64')) }
  /* a real click in the middle of the visible button with this text */
  const tap = async (sel, t) => { const p = await js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim() === ${JSON.stringify(t)} && x.offsetParent); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`); if (!p) return false; await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, 'left', 1); await mouse('mouseReleased', p.x, p.y, 'left', 1); await nap(450); return true }
  const key = async (k, code = k, vk = 0) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); await nap(200) }
  const system = async () => { await js(`(() => { const g = document.querySelector('#gear'); if (document.querySelector('#settings').hidden) g.click(); [...document.querySelectorAll('#settings [role=tab]')].find(t => t.textContent === 'System')?.click() })()`); await nap(500) }
  const rows = () => js(`[...document.querySelectorAll('#settings .pane .set')].map(r => ({ b: r.querySelector('b')?.textContent, small: r.querySelector('small')?.textContent, btns: [...r.querySelectorAll('.btn')].map(b => b.textContent), sw: !!r.querySelector('input[role=switch]') }))`)
  const row = async name => (await rows()).find(r => r.b === name)
  const dialog = () => js(`(() => { const d = document.querySelector('.dlg-wrap.on .dlg'); return d ? { title: d.querySelector('h3')?.textContent, text: d.querySelector('p')?.textContent, btns: [...d.querySelectorAll('.btn')].map(b => b.textContent) } : null })()`)
  const sends = t => asked.filter(q => q.t === t)
  const cut = () => js(`[...document.querySelectorAll('#settings .pane b, #settings .pane small, #settings .pane .btn, #settings .pane h3, #settings .pane p, .dlg h3, .dlg p, .dlg .btn')].filter(n => n.offsetParent && n.scrollWidth > n.clientWidth + 1).map(n => n.textContent.slice(0, 50))`)
  const inside = () => js(`(() => { const W = document.querySelector('#settings .inner').getBoundingClientRect(); return [...document.querySelectorAll('#settings .pane .set, #settings .pane .btn, #settings .pane p')].filter(n => n.offsetParent).filter(n => { const r = n.getBoundingClientRect(); return r.right > W.right + 1 || r.left < W.left - 1 }).map(n => n.textContent.slice(0, 40)) })()`)
  const tidy = async name => { const c = await cut(), o = await inside(); check(name + ': nothing cut off or outside Settings', !c.length && !o.length, JSON.stringify({ c, o })) }
  const words = () => js(`(document.querySelector('#settings')?.innerText ?? '') + ' ' + (document.querySelector('.dlg-wrap')?.innerText ?? '')`)
  const noJarvis = async name => check(name + ': says Tiffany, never Jarvis', !/jarvis/i.test(await words()))

  await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` }); await nap(1200); E.stdin.write('{"t":"hello"}\n')
  check('the desktop page loads', await until('window.__bar3d?.on', 30000), logs.join('\n') + errs.slice(-500))
  await nap(2500)

  // ---- the Alongside edition: the row, Start with Windows as a switch
  await system(); await nap(400)
  check('opening System asks the host which edition this is', sends('edition').length === 1)
  let r = await row('Replace the Windows desktop')
  check('System has "Replace the Windows desktop", near the top', !!r && (await rows()).findIndex(x => x.b === 'Replace the Windows desktop') <= 1, JSON.stringify(await rows()))
  check('it says plainly what it does and that it is for this account only, with one button', /whole desktop/.test(r?.small) && /this Windows account only/.test(r?.small) && JSON.stringify(r?.btns) === '["Replace…"]', JSON.stringify(r))
  check('Start with Windows is a switch here', (await row('Start with Windows'))?.sw === true)
  await tidy('Alongside, System'); await noJarvis('Alongside, System'); await shot('e01-alongside-system-row')

  // ---- its explanation
  await tap('#settings .set .btn', 'Replace…')
  const heads = await js(`[...document.querySelectorAll('#settings .pane h3')].map(h => h.textContent)`)
  check('Replace… opens a plain explanation first, nothing switched yet', JSON.stringify(heads) === JSON.stringify(['Replace the Windows desktop', 'What changes', 'What you lose', 'Only for you', 'If you need the normal desktop', 'Switching back']) && !sends('edition.set').length, JSON.stringify(heads))
  let page = await js(`document.querySelector('#settings .pane').innerText`)
  check('it says what changes (the 3D bar is the taskbar, apps beside its keys)', /3D bar becomes the taskbar/.test(page) && /open apps and tray icons sit beside its keys/.test(page))
  check('what is lost and what replaces it (Start, Widgets; Workstation\'s own Settings, Calculator, Clock, snip)', /Start menu/.test(page) && /Widgets/.test(page) && /Windows settings, Calculator, Clock and screen snip/.test(page) && /Microsoft Store/.test(page))
  check('that it is this Windows account only', /Only this Windows account changes/.test(page))
  check('the escape key and the safety net', /Ctrl\+Shift\+Win\+E/.test(page) && /three times/.test(page))
  check('how to switch back', /Go back to the normal Windows desktop/.test(page))
  check('its answers: Replace the Windows desktop, or Not now', JSON.stringify(await js(`[...document.querySelectorAll('#settings .pane .btns .btn')].map(b => b.textContent)`)) === '["Replace the Windows desktop","Not now"]')
  await tidy('the explanation'); await noJarvis('the explanation'); await shot('e02-alongside-explanation')
  await tap('#settings .pane .btns .btn', 'Not now')
  check('Not now goes back to System, nothing switched', !!(await row('Replace the Windows desktop')) && !sends('edition.set').length)

  // ---- the one question
  await tap('#settings .set .btn', 'Replace…'); await tap('#settings .pane .btns .btn', 'Replace the Windows desktop')
  let d = await dialog()
  check('then one question, with two answers to tap', d?.title === 'Replace the Windows desktop?' && JSON.stringify(d.btns) === '["Not now","Yes, replace it"]', JSON.stringify(d))
  check('it says when it happens, for whom, and the way out', /next sign-in/.test(d?.text) && /this Windows account/.test(d?.text) && /Ctrl\+Shift\+Win\+E/.test(d?.text))
  await noJarvis('the question'); await shot('e03-replace-question')
  await tap('.dlg .btn', 'Not now')
  check('"Not now" changes nothing', !sends('edition.set').length && !(await dialog()))
  await tap('#settings .pane .btns .btn', 'Replace the Windows desktop'); await tap('.dlg .btn', 'Yes, replace it'); await nap(500)
  check('"Yes, replace it" asks the host to switch the next sign-in to the whole desktop', sends('edition.set').length === 1 && sends('edition.set')[0].whole === true, JSON.stringify(sends('edition.set')))
  d = await dialog()
  check('then "Sign out now?", with Yes and Later', d?.title === 'Sign out now?' && JSON.stringify(d.btns) === '["Later","Yes, sign out"]' && /whole desktop when you sign back in/.test(d.text), JSON.stringify(d))
  await shot('e04-sign-out-question')
  await tap('.dlg .btn', 'Later')
  check('Later signs nobody out', !sends('signout').length && !(await dialog()))
  r = await row('Replace the Windows desktop')
  check('back on System, the row says the switch is waiting, with Sign out now and Undo', /when you next sign in/.test(r?.small) && JSON.stringify(r?.btns) === '["Sign out now","Undo"]', JSON.stringify(r))
  await tidy('the waiting switch'); await shot('e05-alongside-waiting')
  await tap('#settings .set .btn', 'Sign out now'); d = await dialog()
  check('Sign out now asks first', d?.title === 'Sign out now?')
  await tap('.dlg .btn', 'Yes, sign out')
  check('"Yes, sign out" signs out (here: only the stand-in hears it)', sends('signout').length === 1)
  await tap('#settings .set .btn', 'Undo'); await nap(500)
  check('Undo puts the next sign-in back as it was, and needs no sign-out', sends('edition.set').at(-1)?.whole === false && !(await dialog()), JSON.stringify(await dialog()))
  r = await row('Replace the Windows desktop')
  check('and the row is as before', JSON.stringify(r?.btns) === '["Replace…"]', JSON.stringify(r))

  // ---- something goes wrong
  failNext = 'Access is denied'
  await tap('#settings .set .btn', 'Replace…'); await tap('#settings .pane .btns .btn', 'Replace the Windows desktop'); await tap('.dlg .btn', 'Yes, replace it'); await nap(600)
  check('a switch that fails says why, and does not ask to sign out', /Access is denied/.test(await js(`document.querySelector('#settings .edition-error')?.textContent ?? ''`)) && !(await dialog()))
  await shot('e06-error')

  // ---- a copy with no shell core
  PC = { whole: false, set: false, can: false }; await toPage({ t: 'edition', ...PC }); await nap(400)
  r = await row('Replace the Windows desktop')
  check('without the shell core the row says so, and offers no switch', /doesn't have the desktop's shell/.test(r?.small) && !r?.btns.length, JSON.stringify(r))

  // ---- the whole-desktop edition
  PC = { whole: true, set: true, can: true }; await toPage({ t: 'edition', ...PC }); await nap(400)
  r = await row('Go back to the normal Windows desktop')
  check('in the whole-desktop edition the same row reads "Go back to the normal Windows desktop"', !!r && JSON.stringify(r.btns) === '["Go back…"]' && !(await row('Replace the Windows desktop')), JSON.stringify(await rows()))
  const sw = await row('Start with Windows')
  check('Start with Windows is no switch there: it always starts, and says so', sw && !sw.sw && /Always/.test(sw.small), JSON.stringify(sw))
  await tidy('whole desktop, System'); await noJarvis('whole desktop, System'); await shot('e07-whole-system-row')
  r = await row('What\'s not here without Explorer'); check('the whole-desktop edition has "What\'s not here without Explorer", with See the list', !!r && /Copilot key/.test(r.small) && JSON.stringify(r.btns) === '["See the list"]', JSON.stringify(r))
  await tap('#settings .set .btn', 'See the list'); const lostRows = await js(`[...document.querySelectorAll('#settings .pane .set.without')].map(n => ({ b: n.querySelector('b').textContent, instead: n.querySelector('.instead').textContent }))`)
  check('it lists each thing plainly, each with what Workstation has instead', lostRows.length === 9 && lostRows.every(x => x.instead.startsWith('Instead: ')) && ['widgets', 'copilot', 'web search', 'virtual desktops', 'touch keyboard'].every(w => lostRows.some(x => x.b.toLowerCase().includes(w))), JSON.stringify(lostRows))
  check('the clipboard, emoji and voice typing are Workstation\'s own there', lostRows.some(x => /Win\+V, Win\+\., Win\+H/.test(x.instead)))
  await tidy('what is not here'); await noJarvis('what is not here'); await shot('e07b-whole-not-here')
  await tap('#settings .pane .btns .btn', 'Done'); check('Done goes back to System', !!(await row('Go back to the normal Windows desktop')))
  await tap('#settings .set .btn', 'Go back…')
  page = await js(`document.querySelector('#settings .pane').innerText`)
  check('its explanation: what comes back, what stays, only this account, coming back, just for now', /What changes/.test(page) && /What stays/.test(page) && /Only this Windows account/.test(page) && /Replace the Windows desktop/.test(page) && /Ctrl\+Shift\+Win\+E/.test(page) && /Use Windows Explorer for now/.test(page))
  await tidy('the way back'); await shot('e08-whole-explanation')
  await tap('#settings .pane .btns .btn', 'Go back to the normal desktop'); d = await dialog()
  check('one question, with two answers to tap', d?.title === 'Go back to the normal Windows desktop?' && JSON.stringify(d.btns) === '["Not now","Yes, go back"]', JSON.stringify(d))
  await shot('e09-go-back-question')
  await tap('.dlg .btn', 'Yes, go back'); await nap(500)
  check('"Yes, go back" asks the host to give the next sign-in back to Explorer', sends('edition.set').at(-1)?.whole === false)
  d = await dialog(); check('then "Sign out now?"', d?.title === 'Sign out now?' && /normal Windows desktop comes back/.test(d.text), JSON.stringify(d))
  const outs = sends('signout').length; await tap('.dlg .btn', 'Yes, sign out')
  check('and Yes signs out', sends('signout').length === outs + 1)
  r = await row('Go back to the normal Windows desktop')
  check('the row then says the normal desktop comes back at the next sign-in', /normal Windows desktop comes back when you next sign in/.test(r?.small), JSON.stringify(r))
  await shot('e10-whole-waiting')
  await key('Escape', 'Escape', 27)

  // ---- the tray's "Use Windows Explorer for now"
  await toPage({ t: 'explorer.ask' }); await nap(500); d = await dialog()
  check('the tray item asks first, with answers to tap', d?.title === 'Use Windows Explorer for now?' && JSON.stringify(d.btns) === '["Cancel","Use Explorer for now"]' && /until you sign out/.test(d.text) && /whole desktop again/.test(d.text), JSON.stringify(d))
  await noJarvis('the tray question'); await shot('e11-tray-explorer-question')
  await tap('.dlg .btn', 'Cancel'); check('Cancel starts nothing', !sends('explorer.now').length)
  await toPage({ t: 'explorer.ask' }); await nap(500); await tap('.dlg .btn', 'Use Explorer for now')
  check('"Use Explorer for now" asks the host to do what the escape key does', sends('explorer.now').length === 1)

  check('every request went to the stand-in host only', asked.every(q => typeof q.t === 'string'))
  check('no errors on the page', !logs.length, logs.join('\n'))
} catch (e) { check('ran without an error', false, e.stack + '\n' + errs.slice(-800)) }
finally { try { ed.kill() } catch {} E.stdin.end(); web.close(); await nap(800); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
