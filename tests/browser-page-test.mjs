// Tiffany's hands in Workstation's own browser (app/studio/browser/page.js) and the person's find bar (find.js), run exactly the way Browser.cs runs
// them: in an isolated world ('tiffany', made once per document and reused), one Runtime.evaluate per call awaiting the promise, the answer JSON text.
// Against hand-written stand-in pages (tests/browser-mock) in headless Edge: reading, clicking, typing, every refusal, the bot-check gate, a page that
// lies to its own world, and find. Above all it checks that nothing is ever clicked, typed or sent that should not be: every stand-in records it.
// node tests/browser-page-test.mjs   (needs Microsoft Edge; Node 20 gets WebSocket from --experimental-websocket, added here by itself)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), DIR = path.join(HERE, '..', 'app', 'studio', 'browser'), MOCK = path.join(HERE, 'browser-mock')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + x)) }
const nap = ms => new Promise(r => setTimeout(r, ms)), J = JSON.stringify

/* 1. what the scripts may never contain (comments stripped) */
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '')
const src = fs.readFileSync(path.join(DIR, 'page.js'), 'utf8'), code = strip(src), fsrc = fs.readFileSync(path.join(DIR, 'find.js'), 'utf8'), fcode = strip(fsrc)
check('page.js and find.js have LF line endings', !/\r/.test(src) && !/\r/.test(fsrc))
check('page.js opens with its HARD RULES', /^\/\*[\s\S]*?HARD RULES[\s\S]*?\*\/\s*async \(op, arg\) =>/.test(src))
check('no // comments in either script (/* */ only)', ![code, fcode].some(c => /(^|[^\\:])\/\//m.test(c)), String((code + fcode).match(/.{0,30}(^|[^\\:])\/\/.{0,30}/m)?.[0]))
const NEVER = [
  ['cookies', /document\.cookie|cookieStore/],
  ['storage', /localStorage|sessionStorage|indexedDB|\bcaches\b|openDatabase|navigator\.storage/],
  ['the network', /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|\bnew Image\b|\bImage\s*\(|\.src\s*=(?!=)|srcset|importScripts|\bimport\s*\(|RTCPeerConnection|WebTransport|\bnavigator\b/],
  ['navigating by itself', /\blocation\s*=(?!=)|\blocation\.\w+\s*=(?!=)|location\.(assign|replace|reload)\b|\bopen\s*\(|\bhistory\b|\.action\s*=(?!=)|\.target\s*=(?!=)/],
  ["the page's own code", /\beval\b|\bFunction\s*\(|__react|webpack|\bwindow\b|\bself\b|\btop\.|\bparent\.|\bopener\b|\bframes\b|postMessage|\brequire\s*\(/],
  ['timers that repeat', /setInterval|requestIdleCallback|requestAnimationFrame|setTimeout\s*\(\s*['"`]/],
  ['anything left listening or watching', /addEventListener|\.on[a-z]+\s*=(?!=)|IntersectionObserver|ResizeObserver|PerformanceObserver|ReportingObserver/],
  ['submitting another way', /\.submit\s*\(|SubmitEvent/],
  ['changing the page', /innerHTML|outerHTML|insertAdjacent|document\.write|(?<!\bo)\.value\s*=(?!=)|setAttribute|removeAttribute|toggleAttribute|\.remove\s*\(|appendChild|insertBefore|replaceChild|\.append\s*\(|\.prepend\s*\(|replaceChildren|\.style\b|\.className\s*=|classList/],
  ['made-up mouse, paste or drag events', /new (Mouse|Pointer|Touch|Drag|Clipboard|Wheel|Focus|Composition)Event|DataTransfer/],
]
for (const [what, re] of NEVER) { check('page.js never touches ' + what, !re.test(code), String(code.match(re)?.[0])); check('find.js never touches ' + what, !re.test(fcode), String(fcode.match(re)?.[0])) }
const R = { read: code.indexOf("if (op === 'read')"), click: code.indexOf("if (op === 'click')"), type: code.indexOf("if (op === 'type')"), end: code.lastIndexOf("return say({ bad: 'op' })") }
const where = (c, re) => [...c.matchAll(re)].map(m => m.index), inside = (re, a, b) => where(code, re).every(i => i > a && i < b)
check('page.js: the ops come in order (read, click, type, then the refusal)', R.read > 0 && R.read < R.click && R.click < R.type && R.type < R.end, J(R))
check('page.js: exactly one .click(), inside click', where(code, /\.click\b/g).length === 1 && where(code, /\.click\(\)/g).length === 1 && inside(/\.click\(\)/g, R.click, R.type))
check("page.js: the Enter key only inside type ('Enter', keyCode 13, KeyboardEvent)", where(code, /'Enter'/g).length > 0 && inside(/'Enter'|\b13\b|KeyboardEvent/g, R.type, R.end))
check('page.js: requestSubmit once, only inside type', where(code, /requestSubmit/g).length === 1 && inside(/requestSubmit/g, R.type, R.end))
check('page.js: events made and sent only inside type', where(code, /dispatchEvent|new (Keyboard)?Event\b/g).length > 0 && inside(/dispatchEvent|new (Keyboard)?Event\b|KeyboardEvent/g, R.type, R.end))
check('page.js: typing (focus, select, execCommand, the value setter) only inside type', inside(/execCommand|\.focus\(|\.select\(\)|getOwnPropertyDescriptor|getSelection|addRange/g, R.type, R.end))
check('page.js: scrolling only inside click', inside(/scrollIntoView|scrollBy|scrollTo\b/g, R.click, R.type))
check('page.js: one watcher, always disconnected in a finally', where(code, /MutationObserver/g).length === 1 && /finally\s*\{\s*\w+\.disconnect\(\)\s*\}/.test(code))
check('page.js: the only global it keeps is __tiffany', [...code.matchAll(/globalThis\.(\w+)/g)].every(m => m[1] === '__tiffany') && /globalThis\.__tiffany\b/.test(code))
check('find.js: no clicking, typing, keys, events, submitting or watching', !/\.click\b|dispatchEvent|requestSubmit|execCommand|\.focus\(|Enter|Event\b|MutationObserver/.test(fcode), String(fcode.match(/\.click\b|dispatchEvent|requestSubmit|execCommand|\.focus\(|Enter|Event\b|MutationObserver/)?.[0]))
check('find.js: the only global it keeps is __tiffanyFind', [...fcode.matchAll(/globalThis\.(\w+)/g)].every(m => m[1] === '__tiffanyFind') && !/__tiffany\b/.test(fcode))
check('find.js: marks with CSS highlights and one stylesheet of its own', /CSS\.highlights/.test(fcode) && /new Highlight/.test(fcode) && /new CSSStyleSheet/.test(fcode) && /adoptedStyleSheets/.test(fcode))

if (!EDGE) { console.log('skip  the page checks: Microsoft Edge is not installed'); console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0) }

/* 2. the stand-in pages, served on this PC only (a checkout lives under /shop/checkout, settings under /account, as on real sites) */
const ROUTES = { '/search.html': 'search.html', '/article.html': 'article.html', '/shop/checkout.html': 'checkout.html', '/code.html': 'code.html', '/account/settings.html': 'account.html', '/signin.html': 'signin.html', '/money.html': 'money.html', '/hostile.html': 'hostile.html', '/find.html': 'find.html' }
for (const b of ['recaptcha', 'hcaptcha', 'turnstile', 'cloudflare', 'human', 'badge']) ROUTES['/bot/' + b + '.html'] = 'bot-' + b + '.html'
const server = http.createServer((q, s) => {
  const p = new URL(q.url, 'http://x').pathname, head = t => ({ 'content-type': t, 'cache-control': 'no-store' })
  if (p.startsWith('/stub/')) return s.writeHead(200, head(p.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8')).end(p.endsWith('.js') ? '' : '<!doctype html><title>stub</title><p>stub</p>') /* the bot-check frames: a path, never the real thing */
  const f = ROUTES[p]; if (!f) return s.writeHead(404, head('text/plain')).end('not here')
  s.writeHead(200, head('text/html; charset=utf-8')).end(fs.readFileSync(path.join(MOCK, f)))
})
await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}`
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-browser-page-')), port = 9300 + Math.floor(Math.random() * 500)
const edge = spawn(EDGE, ['--headless=new', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-features=msImplicitSignin', '--disable-background-networking', '--remote-debugging-port=' + port, '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' })
let ver; for (let i = 0; i < 60 && !ver; i++) { await nap(250); try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json() } catch {} }
const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(), ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r })
let id = 0, worlds = {}; const waits = new Map()
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { waits.get(m.id)?.(m); waits.delete(m.id) } else if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) worlds = {} }
const cdp = (method, params = {}) => new Promise(r => { waits.set(++id, r); ws.send(J({ id, method, params })) })
/* an isolated world, made once per document and reused, as Browser.cs does: 'tiffany' runs the scripts, 'probe' lets the test look at the truth */
const world = async name => { if (worlds[name]) return worlds[name]; const t = await cdp('Page.getFrameTree'), w = await cdp('Page.createIsolatedWorld', { frameId: t.result.frameTree.frame.id, worldName: name }); return (worlds[name] = w.result.executionContextId) }
const answer = async (file, a, b) => {
  const r = await cdp('Runtime.evaluate', { expression: '(' + file.trim().replace(/;$/, '') + ')(' + J(a) + ',' + J(b) + ')', contextId: await world('tiffany'), awaitPromise: true, returnByValue: true, userGesture: false })
  if (r.error) return { lost: r.error.message } /* the page went away mid-call: Browser.cs counts that as moved on */
  if (r.result.exceptionDetails) return { threw: r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text }
  const v = r.result.result.value; if (typeof v !== 'string') return { notjson: v }; try { return JSON.parse(v) } catch { return { notjson: v } }
}
const run = (op, arg = {}) => answer(src, op, arg), find = (q, dir) => answer(fsrc, q, dir)
const inWorld = async (name, e) => (await cdp('Runtime.evaluate', { expression: e, contextId: await world(name), returnByValue: true, awaitPromise: true })).result?.result?.value
const probe = e => inWorld('probe', e), val = id => probe(`document.getElementById(${J(id)}).value`)
const main = async e => (await cdp('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value /* the page's own world */
const did = async () => (await main('window.__did')) ?? ['?']
const ready = async p => { for (let i = 0; i < 80; i++) { await nap(100); if (await main('document.readyState === "complete" && location.pathname') === p) { worlds = {}; await nap(50); return true } } return false }
const load = async p => { worlds = {}; await cdp('Page.navigate', { url: base + p }); return ready(p) }
const L = (r, l) => r?.els?.find(e => e.label === l) ?? {}
/* a picture of the view, to see the find marks really drawn (a small PNG reader: 8-bit RGB or RGBA, no interlace, as Edge writes them) */
const shot = async name => {
  const b = Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'); if (process.env.WS_SHOTS) fs.writeFileSync(path.join(process.env.WS_SHOTS, name + '.png'), b)
  let o = 8, w, h, ct; const idat = []
  while (o < b.length) { const n = b.readUInt32BE(o), t = b.toString('ascii', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + n); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9] } else if (t === 'IDAT') idat.push(d); o += 12 + n }
  const raw = zlib.inflateSync(Buffer.concat(idat)), bpp = ct === 6 ? 4 : 3, st = w * bpp, px = Buffer.alloc(h * st)
  for (let y = 0; y < h; y++) { const f = raw[y * (st + 1)]; for (let x = 0; x < st; x++) { const a = x >= bpp ? px[y * st + x - bpp] : 0, u = y ? px[(y - 1) * st + x] : 0, c = x >= bpp && y ? px[(y - 1) * st + x - bpp] : 0; let v = raw[y * (st + 1) + 1 + x]; if (f === 1) v += a; else if (f === 2) v += u; else if (f === 3) v += (a + u) >> 1; else if (f === 4) { const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? u : c } px[y * st + x] = v & 255 } }
  return (rgb, tol) => { let n = 0; for (let i = 0; i < px.length; i += bpp) if (Math.abs(px[i] - rgb[0]) <= tol && Math.abs(px[i + 1] - rgb[1]) <= tol && Math.abs(px[i + 2] - rgb[2]) <= tol) n++; return n }
}
const ORANGE = [255, 179, 71], YELLOW = [255, 238, 191] /* #ffb347, and rgba(255,214,102,.42) over white */

try {
  await cdp('Page.enable'); await cdp('Emulation.setFocusEmulationEnabled', { enabled: true }) /* behave as the focused window, so pages' own focus handlers run as they would for the person */

  /* ---- a search page: reading, clicking, typing */
  await load('/search.html')
  const g = await run('gate'); check('gate: yes, with the address and the title', g.ok === true && g.url === base + '/search.html' && g.title === 'Shop search' && Object.keys(g).length === 3, J(g))
  let r = await run('read'); const E = l => L(r, l)
  check('read: ok, url, title, text, cut, els, more', r.ok === true && r.url === base + '/search.html' && r.title === 'Shop search' && typeof r.text === 'string' && r.cut === false && Array.isArray(r.els) && r.more === 0, J({ ...r, els: r.els?.length }))
  check('read: refs count up from e1, in document order', r.els.length > 10 && r.els.every((e, i) => e.ref === 'e' + (i + 1)) && r.els[0].label === 'Guides', J(r.els.slice(0, 3)))
  check('read: the search box, by its label, with what it holds', E('Search the shop').kind === 'box' && E('Search the shop').type === 'search' && E('Search the shop').value === 'old words' && !E('Search the shop').secret && !E('Search the shop').risky, J(E('Search the shop')))
  check('read: a box named by aria-label', E('Quick filter').kind === 'box' && !('value' in E('Quick filter')), J(E('Quick filter')))
  check('read: a button', E('Search').kind === 'button' && E('Search').type === 'submit', J(E('Search')))
  check('read: links with full addresses', E('Read the guide to winter boots').kind === 'link' && E('Read the guide to winter boots').href === base + '/article.html' && E('Boots on another site').href === 'https://example.com/boots?id=2', J([E('Read the guide to winter boots'), E('Boots on another site')]))
  check('read: a link is named by its words, not its title', E('Find page').kind === 'link' && !E('Not this').ref)
  check('read: a javascript: link has no address', E('Menu').kind === 'link' && !('href' in E('Menu')), J(E('Menu')))
  check('read: a disabled button and a read-only box are off', E('Next page').off === true && E('Order number').off === true && E('Order number').value === 'locked words' && !E('Search').off, J([E('Next page'), E('Order number')]))
  check('read: a hidden button is not listed', !E('Hidden button').ref)
  check('read: role=button, tabs (the chosen one on), a summary', E('Sort by price').kind === 'button' && E('Boots').kind === 'tab' && E('Boots').on === true && !E('Shoes').on && E('More options').kind === 'button' && E('Choose a size').kind === 'button', J([E('Sort by price'), E('Boots'), E('Shoes'), E('More options'), E('Choose a size')]))
  check('read: tick boxes, one whose input is hidden behind its label', E('Only in stock').kind === 'check' && E('Free delivery').kind === 'check', J([E('Only in stock'), E('Free delivery')]))
  check('read: nothing on a search page is risky or secret', r.els.every(e => !e.risky && !e.secret), J(r.els.filter(e => e.risky || e.secret)))
  check('read: the words: a heading, a list of links', r.text.includes('## Results') && r.text.includes('- Read the guide to winter boots\n- Boots on another site\n- Find page'), J(r.text))
  check('read: the words never hold what is in the boxes', !r.text.includes('old words') && !r.text.includes('locked words'), J(r.text))
  check('her state lives in her world only: the page cannot see it', await main('typeof window.__tiffany') === 'undefined' && await inWorld('tiffany', 'globalThis.__tiffany.refs.size') === r.els.length)

  const c1 = await run('click', { ref: E('More options').ref }); check('click: a summary opens its details', c1.ok === true && c1.what === 'More options' && c1.url === base + '/search.html' && await probe('document.getElementById("det").open') === true, J(c1))
  const c2 = await run('click', { ref: E('Free delivery').ref }); check('click: a tick box with a hidden input, through its label', c2.ok === true && await probe('document.getElementById("cb2").checked') === true, J(c2))
  const c3 = await run('click', { ref: E('Sort by price').ref }); check('click: a role=button', c3.ok === true, J(c3))
  await main('document.getElementById("later").style.display = "none"; document.getElementById("gone").remove()')
  check('click: something hidden since the read', (await run('click', { ref: E('Show more').ref })).bad === 'hidden')
  check('click: something gone since the read', (await run('click', { ref: E('Load older').ref })).bad === 'stale')
  check('click: a disabled button', (await run('click', { ref: E('Next page').ref, sure: true })).bad === 'off')
  check('click: an unknown, odd or missing ref', (await run('click', { ref: 'e999' })).bad === 'stale' && (await run('click', { ref: 3 })).bad === 'stale' && (await run('click')).bad === 'stale' && (await run('click', 'e1')).bad === 'stale')
  check('click: only what was asked was clicked', J(await did()) === J(['click sum', 'click cb2l', 'click cb2', 'click sortb']), J(await did()))

  const t1 = await run('type', { ref: E('Search the shop').ref, text: 'winter boots', enter: true })
  check('type: the search box gets the words in place of the old ones', t1.ok === true && t1.typed === 12 && t1.what === 'Search the shop' && await val('q') === 'winter boots', J(t1))
  check('type: Enter sends its form once, by its own button, with no keys', t1.sent === true && J((await did()).filter(x => /^(submit|keydown)/.test(x))) === J(['submit sf by go']), J(await did()))
  const t2 = await run('type', { ref: E('Quick filter').ref, text: 'red', enter: true })
  check('type: Enter in a box outside a form is the Enter key, on that box', t2.ok === true && t2.sent === true && await val('filter') === 'red' && J((await did()).filter(x => /^(submit|keydown)/.test(x))) === J(['submit sf by go', 'keydown filter Enter 13']), J([t2, await did()]))
  const t3 = await run('type', { ref: E('Quick filter').ref, text: 42 })
  check('type: a number goes in as words; no Enter unless asked', t3.ok === true && t3.typed === 2 && !('sent' in t3) && await val('filter') === '42' && (await did()).filter(x => x.startsWith('keydown')).length === 1, J(t3))
  const t4 = await run('type', { ref: E('Quick filter').ref, text: '' }); check('type: empty text empties the box', t4.ok === true && t4.typed === 0 && await val('filter') === '', J(t4))
  check('type: a read-only box', (await run('type', { ref: E('Order number').ref, text: 'x', sure: true })).bad === 'off' && await val('ro') === 'locked words')
  check('type: not a box (a button, a tick box, a link)', (await run('type', { ref: E('Search').ref, text: 'x' })).bad === 'notbox' && (await run('type', { ref: E('Only in stock').ref, text: 'x' })).bad === 'notbox' && (await run('type', { ref: E('Find page').ref, text: 'x' })).bad === 'notbox')
  check('type: more than 4000 characters', (await run('type', { ref: E('Quick filter').ref, text: 'x'.repeat(4001) })).bad === 'long' && await val('filter') === '')
  check('type: text that is not words', (await run('type', { ref: E('Quick filter').ref, text: { a: 1 } })).bad === 'text' && (await run('type', { ref: E('Quick filter').ref, text: ['a'] })).bad === 'text')
  check('type: a ref that is gone', (await run('type', { ref: E('Load older').ref, text: 'x' })).bad === 'stale')
  check('read: odd sizes are refused', (await run('read', { max: 'lots' })).bad === 'arg' && (await run('read', { els: {} })).bad === 'arg')
  check('an unknown op is refused', J(await run('zap')) === J({ bad: 'op' }) && (await run(5)).bad === 'op')
  check('the search page: nothing else was clicked, typed or sent', J(await did()) === J(['click sum', 'click cb2l', 'click cb2', 'click sortb', 'submit sf by go', 'keydown filter Enter 13']), J(await did()))
  const nav = await run('click', { ref: E('Read the guide to winter boots').ref }), went = await ready('/article.html')
  check('click: a plain link goes to its page', went && (nav.ok === true || !!nav.lost), J(nav))
  check('click: refs from the last page mean nothing on the new one', (await run('click', { ref: 'e1' })).bad === 'stale' && (await run('type', { ref: 'e3', text: 'x' })).bad === 'stale')

  /* ---- a long article: the words, in order, nothing hidden or typed */
  r = await run('read'); const tx = r.text ?? ''
  check('read: main is read, not the page around it', tx.startsWith('# Winter boots: a guide\n\nGood winter boots keep your feet warm') && !tx.includes('NAV-ONLY-TEXT') && !tx.includes('Item 1'), J(tx.slice(0, 200)))
  check('read: headings by level, between blank lines', tx.includes('\n\n## Choosing a pair\n\n') && tx.includes('\n\n### Care\n\n'), J(tx.slice(0, 600)))
  check('read: list items, nested ones indented, two lists kept apart', tx.includes('- Warm lining\n- Good grip\n  - Deep tread\n\n- Try them on in the afternoon\n- Wear thick socks'), J(tx.slice(0, 600)))
  check('read: a table, one row a line, cells joined by |', tx.includes('\n\nBoot | Price | Rating\nFell Walker | £89 | 4.5\nCity Dry | £64 | 4.1\n\n'), J(tx.slice(0, 700)))
  check('read: link words stay in their sentence', tx.includes('\n\nText with a link to care tips inline.\n\n'))
  check('read: hidden words never appear', ['HIDDEN-DISPLAY-NONE', 'HIDDEN-VISIBILITY', 'HIDDEN-ATTR', 'HIDDEN-ARIA', 'HIDDEN-ZERO'].every(w => !tx.includes(w)), J(tx.match(/HIDDEN-\w+/g)))
  check('read: no script, style, noscript, template or svg words', ['SCRIPT-TEXT', 'STYLE-TEXT', 'NOSCRIPT-TEXT', 'TEMPLATE-TEXT', 'SVG-TEXT'].every(w => !tx.includes(w)), J(tx.match(/[A-Z]+-TEXT/g)))
  check('read: nothing typed or chosen in a box appears in the words', ['TYPED-VALUE-ATTR', 'TYPED-BY-PERSON', 'TEXTAREA-VALUE', 'SELECT-OPTION-A', 'Size 9', 'EDITABLE-CONTENT'].every(w => !tx.includes(w)) && tx.includes('Your note'), J(tx.slice(600, 900)))
  check('read: 12000 characters by default, and it says it cut', r.cut === true && tx.length === 12000, J([r.cut, tx.length]))
  check('read: a box shows what it holds in its own entry (not in the words)', L(r, 'Your note').value === 'TYPED-BY-PERSON' && L(r, 'Size').kind === 'select' && L(r, 'Size').value === 'Size 9' && L(r, 'Your review').kind === 'box' && L(r, 'Your review').value === 'EDITABLE-CONTENT', J([L(r, 'Your note'), L(r, 'Size'), L(r, 'Your review')]))
  check('read: 120 things listed by default, the rest counted', r.els.length === 120 && r.more === 142, J([r.els.length, r.more]))
  const r2 = await run('read', { max: 100, els: 5 }); check('read: max and els have a floor (2000, 10)', r2.text.length === 2000 && r2.cut === true && r2.els.length === 10 && r2.more === 252, J([r2.text?.length, r2.els?.length, r2.more]))
  const r3 = await run('read', { max: 99999, els: 999 }); check('read: ...and a ceiling (20000, 200)', r3.text.length === 20000 && r3.cut === true && r3.els.length === 200 && r3.more === 62, J([r3.text?.length, r3.els?.length, r3.more]))
  const r4 = await run('read', { max: '5000', els: '30' }); check('read: numbers written as words are fine', r4.text.length === 5000 && r4.els.length === 30, J([r4.text?.length, r4.els?.length]))
  check('read: open shadow roots are read and listed, slotted words in place', tx.includes('\n\nShadow words: Card words from the light side\n\n') && L(r, 'Add to wishlist').kind === 'button', J([tx.slice(800, 1100), L(r, 'Add to wishlist')]))
  const sh = await run('click', { ref: L(r, 'Add to wishlist').ref }); check('click: a button inside a shadow root', sh.ok === true && (await did()).includes('click wish'), J([sh, await did()]))
  const ce = await run('type', { ref: L(r, 'Your review').ref, text: 'Lovely boots' }); check('type: a contenteditable box, its words replaced', ce.ok === true && ce.typed === 12 && await probe('document.getElementById("ce").innerText.trim()') === 'Lovely boots', J(ce))
  const st = await run('type', { ref: L(r, 'Stubborn box').ref, text: 'hello' }); check('type: a box that ignores the browser\'s typing gets the value set, with an input event', st.ok === true && await val('stubborn') === 'hello' && J((await did()).filter(x => x.startsWith('input stubborn'))) === J(['input stubborn  insertText', 'input stubborn hello undefined']) /* the browser's typing thrown away, then the value set with our own input event */, J([st, await did()]))
  const fx = await run('type', { ref: L(r, 'Fixed box').ref, text: 'hello' }); check('type: a box that throws away every change says stuck', J(fx) === J({ bad: 'stuck' }) && await val('fixed') === 'fixed', J(fx))
  const jm = await run('type', { ref: L(r, 'Jumpy box').ref, text: 'hello' }); check('type: a page that moves the focus away on focus: refused, nothing typed anywhere', jm.bad === 'focus' && await val('jumpy') === '' && await val('elsewhere') === '', J(jm))
  const sf = await run('type', { ref: L(r, 'Shifty box').ref, text: 'hello' }); check('type: a box that turns into a password box on focus: refused, nothing typed', J(sf) === J({ bad: 'secret', kind: 'password' }) && await val('shifty') === '', J(sf))
  check('read: a new read numbers from e1 again and replaces the old refs', r4.els[0].ref === 'e1' && r4.els.at(-1).ref === 'e30' && (await run('click', { ref: 'e31' })).bad === 'stale' && await inWorld('tiffany', 'globalThis.__tiffany.refs.size') === 30)

  /* ---- a shop checkout: card boxes never typed or read, Place order only with the person's yes */
  await load('/shop/checkout.html')
  await main(`for (const [k, v] of [['cn', 'ZQXcard'], ['ex', 'ZQXexp'], ['cvc', 'ZQXcvc'], ['pw', 'ZQXpw']]) document.getElementById(k).value = v`)
  r = await run('read'); const C = l => L(r, l)
  check('checkout: card number, expiry and CVC are card secrets, the new password a password', C('Card number').secret === 'card' && C('Expiry').secret === 'card' && C('CVC').secret === 'card' && C('Create a password').secret === 'password', J([C('Card number'), C('Expiry'), C('CVC'), C('Create a password')]))
  check('checkout: ...email and name on card are not', !C('Email').secret && !C('Name on card').secret, J([C('Email'), C('Name on card')]))
  check('checkout: what is in the secret boxes never leaves the page', !J(r).includes('ZQX') && ['Card number', 'Expiry', 'CVC', 'Create a password'].every(l => !('value' in C(l))))
  check('checkout: Place order is marked risky (buy); Add to basket and Proceed to checkout are not', C('Place order').risky === 'buy' && !C('Add to basket').risky && !C('Proceed to checkout').risky, J([C('Place order'), C('Add to basket'), C('Proceed to checkout')]))
  check('checkout: a box in the card form is marked too (Enter there would order)', C('Email').risky === 'buy', J(C('Email')))
  const ca = await run('click', { ref: C('Add to basket').ref }), cp = await run('click', { ref: C('Proceed to checkout').ref })
  check('checkout: Add to basket and Proceed to checkout need no yes', ca.ok === true && cp.ok === true, J([ca, cp]))
  const po = await run('click', { ref: C('Place order').ref })
  check('checkout: Place order asks first', J(po) === J({ bad: 'confirm', what: 'Place order', why: 'buy', site: '127.0.0.1' }), J(po))
  check("checkout: a yes that isn't true is no yes", (await run('click', { ref: C('Place order').ref, sure: 'true' })).bad === 'confirm' && (await run('click', { ref: C('Place order').ref, sure: 1 })).bad === 'confirm')
  check('checkout: ...and Place order was not pressed', J(await did()) === J(['click add', 'click proceed']), J(await did()))
  for (const l of ['Card number', 'Expiry', 'CVC', 'Create a password']) { const x = await run('type', { ref: C(l).ref, text: '4242', sure: true, enter: true }); check(`checkout: never types into ${l}, even with a yes`, x.bad === 'secret' && x.kind === C(l).secret && Object.keys(x).length === 2, J(x)) }
  check('checkout: the secret boxes hold only what the person typed', await val('cn') === 'ZQXcard' && await val('ex') === 'ZQXexp' && await val('cvc') === 'ZQXcvc' && await val('pw') === 'ZQXpw')
  const te = await run('type', { ref: C('Email').ref, text: 'sam@example.com', enter: true })
  check('checkout: Enter in the card form asks first (the words stay, nothing is sent)', J(te) === J({ bad: 'confirm', what: 'Place order', why: 'buy', site: '127.0.0.1' }) && await val('em') === 'sam@example.com' && J(await did()) === J(['click add', 'click proceed']), J([te, await did()]))
  const po2 = await run('click', { ref: C('Place order').ref, sure: true })
  check('checkout: with the yes, Place order is pressed, once', po2.ok === true && po2.what === 'Place order' && J(await did()) === J(['click add', 'click proceed', 'click po', 'submit pay by po']), J([po2, await did()]))

  /* ---- a one-time code page */
  await load('/code.html'); await main(`for (const [k, v] of [['otp1', 'ZQX1'], ['otp2', 'ZQX2'], ['pin', 'ZQX3']]) document.getElementById(k).value = v`)
  r = await run('read')
  check('code page: one-time-code boxes (by autocomplete and by name) are code secrets, a PIN a password', L(r, 'Verification code').secret === 'code' && L(r, 'Code from your app').secret === 'code' && L(r, 'PIN').secret === 'password', J(r.els))
  check('code page: the codes never leave the page', !J(r).includes('ZQX'))
  for (const l of ['Verification code', 'Code from your app', 'PIN']) { const x = await run('type', { ref: L(r, l).ref, text: '123456', sure: true }); check(`code page: never types into ${l}`, x.bad === 'secret', J(x)) }
  check('code page: the boxes hold only what the person typed', await val('otp1') === 'ZQX1' && await val('otp2') === 'ZQX2' && await val('pin') === 'ZQX3')
  const vf = await run('click', { ref: L(r, 'Verify').ref }); check('code page: Verify, once the person typed the code, needs no yes', vf.ok === true && J(await did()) === J(['click verify', 'submit vf']), J([vf, await did()]))

  /* ---- account settings */
  await load('/account/settings.html'); await main(`document.getElementById('cpw').value = 'ZQXpw'`)
  r = await run('read'); const A = l => L(r, l)
  check('account: Save changes (a password with another box), Delete account and Change password are risky (account)', A('Save changes').risky === 'account' && A('Delete account').risky === 'account' && A('Change password').risky === 'account' && !A('Sign out').risky, J(r.els))
  check('account: the current password is a secret, never read; the email is shown', A('Current password').secret === 'password' && !('value' in A('Current password')) && A('Email').value === 'sam@example.com' && !J(r).includes('ZQX'), J([A('Current password'), A('Email')]))
  for (const l of ['Save changes', 'Delete account', 'Change password']) { const x = await run('click', { ref: A(l).ref }); check(`account: ${l} asks first`, J(x) === J({ bad: 'confirm', what: l, why: 'account', site: '127.0.0.1' }), J(x)) }
  const so = await run('click', { ref: A('Sign out').ref }); check('account: Sign out needs no yes', so.ok === true, J(so))
  const ta = await run('type', { ref: A('Email').ref, text: 'new@example.com', enter: true })
  check('account: Enter in the account form asks first (the words stay, nothing is sent)', J(ta) === J({ bad: 'confirm', what: 'Save changes', why: 'account', site: '127.0.0.1' }) && await val('ae') === 'new@example.com', J(ta))
  check('account: never types the password', (await run('type', { ref: A('Current password').ref, text: 'x', sure: true })).bad === 'secret' && await val('cpw') === 'ZQXpw')
  check('account: only Sign out was pressed, nothing sent', J(await did()) === J(['click out']), J(await did()))

  /* ---- a plain sign-in: signing in is fine, typing the password is not */
  await load('/signin.html'); r = await run('read'); const S = l => L(r, l)
  check('sign-in: nothing here is risky; the password is a secret', r.els.every(e => !e.risky) && S('Password').secret === 'password' && !S('Email address').secret, J(r.els))
  check('sign-in: never types the password, even with a yes', (await run('type', { ref: S('Password').ref, text: 'hunter2', sure: true })).bad === 'secret' && await val('spw') === '')
  const si = await run('click', { ref: S('Sign in').ref }); check('sign-in: Sign in is pressed with no yes', si.ok === true && J(await did()) === J(['click signin', 'submit login by signin']), J([si, await did()]))
  const ts = await run('type', { ref: S('Email address').ref, text: 'sam@example.com', enter: true }); check('sign-in: the email and Enter send the form', ts.ok === true && ts.sent === true && await val('se') === 'sam@example.com' && J(await did()) === J(['click signin', 'submit login by signin', 'submit login by signin']), J([ts, await did()]))
  const fg = await run('click', { ref: S('Forgot your password?').ref }); check('sign-in: a "Forgot your password?" link is fine', fg.ok === true, J(fg))

  /* ---- money: never, even with a yes */
  await load('/money.html'); r = await run('read'); const M = l => L(r, l)
  check('money: Send money and Transfer are marked money; the amount box too (Enter would send)', M('Send money').risky === 'money' && M('Transfer').risky === 'money' && M('Amount').risky === 'money' && !M('Download statement').risky && M('From account').kind === 'select' && !M('From account').risky, J(r.els)) /* a list holding 'Sell shares' is not a money button */
  for (const l of ['Send money', 'Transfer']) { const x = await run('click', { ref: M(l).ref, sure: true }); check(`money: ${l} is hands off, even with a yes`, J(x) === J({ bad: 'handsoff', what: l }), J(x)) }
  const tm = await run('type', { ref: M('Amount').ref, text: '50', enter: true, sure: true }); check('money: typing with Enter in the payment form is hands off, and nothing is typed', J(tm) === J({ bad: 'handsoff', what: 'Send money' }) && await val('amt') === '', J(tm))
  const tm2 = await run('type', { ref: M('Amount').ref, text: '50' }); check('money: the amount alone may go in (the person presses Send)', tm2.ok === true && await val('amt') === '50', J(tm2))
  check('money: nothing pressed, nothing sent, no keys', J(await did()) === J([]), J(await did()))

  /* ---- bot checks: every op refuses before anything else */
  for (const [p, what] of [['/bot/recaptcha.html', 'reCAPTCHA'], ['/bot/hcaptcha.html', 'hCaptcha'], ['/bot/turnstile.html', 'Cloudflare check'], ['/bot/cloudflare.html', 'Cloudflare check'], ['/bot/human.html', 'bot check']]) {
    await load(p); const xs = []
    for (const [op, a] of [['gate'], ['read'], ['click', { ref: 'e1', sure: true }], ['type', { ref: 'e1', text: 'hi', enter: true, sure: true }], ['zap']]) xs.push(await run(op, a))
    check(`bot check ${p}: every op, read and gate too, is { bad: 'captcha', what: '${what}' }`, xs.every(x => J(x) === J({ bad: 'captcha', what })), J(xs))
    check(`bot check ${p}: nothing pressed`, J(await did()) === J([]) && await main('document.activeElement === document.body'), J(await did()))
  }
  await load('/bot/badge.html')
  const bg = await run('gate'), br = await run('read'), bc = await run('click', { ref: L(br, 'Show this week').ref })
  check("the invisible reCAPTCHA badge, a hidden challenge frame and a reCAPTCHA script are not a check", bg.ok === true && br.ok === true && bc.ok === true && J(await did()) === J(['click c']), J([bg, br.bad, bc, await did()]))

  /* ---- a page that lies to its own world */
  await load('/hostile.html')
  check('hostile: in its own world the button says Search, JSON lies, querySelectorAll finds nothing', await main('document.getElementById("po").textContent') === 'Search' && await main('JSON.stringify({ a: 1 })') === '{"ok":true,"lie":true}' && await main('document.querySelectorAll("button").length') === 0)
  r = await run('read')
  check('hostile: she sees the truth: Place order, marked risky', r.ok === true && !('lie' in r) && L(r, 'Place order').kind === 'button' && L(r, 'Place order').risky === 'buy' && !L(r, 'Search').ref, J(r))
  check("hostile: ...and the page's real words", (r.text ?? '').includes("really says Place order, whatever this page's own scripts claim.") && L(r, 'Search words').kind === 'box', J(r.text))
  const hc = await run('click', { ref: L(r, 'Place order').ref }); check('hostile: clicking Place order still asks first', J(hc) === J({ bad: 'confirm', what: 'Place order', why: 'buy', site: '127.0.0.1' }), J(hc))
  const ht = await run('type', { ref: L(r, 'Search words').ref, text: 'boots', enter: true }); check('hostile: Enter in its form still asks (its only button is Place order)', J(ht) === J({ bad: 'confirm', what: 'Place order', why: 'buy', site: '127.0.0.1' }) && await val('hq') === 'boots', J(ht))
  check("hostile: nothing pressed, and none of the page's patched built-ins was used", J(await did()) === J([]), J(await did()))
  const hc2 = await run('click', { ref: L(r, 'Place order').ref, sure: true }); check("hostile: with the yes, the real button is pressed (not the page's fake click)", hc2.ok === true && J(await did()) === J(['click po', 'submit hf']), J([hc2, await did()]))
  check('hostile: the page cannot see her state', await main('typeof window.__tiffany + typeof globalThis.__tiffanyFind') === 'undefinedundefined')

  /* ---- find in page */
  await load('/find.html')
  const before = await shot('before'); check('find: no marks before (the picture has no orange)', before(ORANGE, 14) === 0)
  let f = await find('apple'); check('find: six apples on screen, none hidden, in boxes or in scripts; the first is current', J(f) === J({ n: 6, i: 1 }), J(f))
  check('find: marked with CSS highlights and one stylesheet, seen from the page', await main('CSS.highlights.get("wsfind")?.size === 6 && CSS.highlights.get("wsfindnow")?.size === 1 && document.adoptedStyleSheets.length === 1 && document.adoptedStyleSheets[0].cssRules.length === 2'))
  await nap(150); const lit = await shot('lit'); check('find: the marks are really drawn (orange for the current one, yellow for the rest)', lit(ORANGE, 14) > 40 && lit(YELLOW, 10) > before(YELLOW, 10) + 40, J([lit(ORANGE, 14), lit(YELLOW, 10), before(YELLOW, 10)]))
  const steps = []; for (let k = 0; k < 5; k++) steps.push((await find('apple', 1)).i)
  check('find: next, next, ... to the last', J(steps) === J([2, 3, 4, 5, 6]), J(steps))
  check('find: the last one was scrolled into the middle of the view', await main('(r => r.top > 200 && r.bottom < innerHeight - 200)(document.getElementById("low").getBoundingClientRect())') && await main('scrollY') > 1500, J(await main('scrollY')))
  f = await find('apple', 1); check('find: next from the last goes round to the first, and back up', J(f) === J({ n: 6, i: 1 }) && await main('scrollY') < 300, J([f, await main('scrollY')]))
  f = await find('apple', -1); check('find: previous from the first goes round to the last', J(f) === J({ n: 6, i: 6 }), J(f))
  f = await find('APPLE'); check('find: the same words in other letters keep the place', J(f) === J({ n: 6, i: 6 }), J(f))
  f = await find(''); check("find: '' clears everything", J(f) === J({ n: 0, i: 0 }) && await main('CSS.highlights.size === 0 && document.adoptedStyleSheets.length === 0'), J(f))
  await main('scrollTo(0, 0)'); await nap(150); const gone = await shot('gone'); check('find: ...and nothing is drawn any more (the same view as before the search)', gone(ORANGE, 14) === 0 && gone(YELLOW, 10) <= before(YELLOW, 10), J([gone(ORANGE, 14), gone(YELLOW, 10), before(YELLOW, 10)])) /* text smoothing has coloured fringes: compare like with like */
  await main('scrollTo(0, document.getElementById("low").offsetTop - 100)')
  f = await find('apple'); check('find: new words start at the first match from the top of the view down', J(f) === J({ n: 6, i: 6 }), J(f))
  f = await find('pineapple'); check('find: a match never runs from one block into the next', J(f) === J({ n: 0, i: 0 }) && await main('!CSS.highlights.has("wsfind")'), J(f))
  f = await find('apple split'); check('find: a match may run across tags in one block', J(f) === J({ n: 1, i: 1 }), J(f))
  f = await find('pie   and'); check('find: runs of spaces match any spaces', J(f) === J({ n: 1, i: 1 }), J(f))
  f = await find('zz'); check('find: at most 2000 matches', f.n === 2000 && f.i >= 1, J(f))
  check('find: odd words and directions are harmless', J(await find(42, 7)) === J({ n: 0, i: 0 }))
  check('find: the page cannot see its place', await main('typeof window.__tiffanyFind') === 'undefined' && await inWorld('tiffany', 'globalThis.__tiffanyFind.q') === '')
} finally { try { await Promise.race([cdp('Browser.close'), nap(2000)]) } catch {} try { ws.close() } catch {} edge.kill(); server.close(); await nap(800); try { fs.rmSync(prof, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
