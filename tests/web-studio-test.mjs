// The web studio (app/studio/web.mjs), in two parts. First the module with a stand-in screen: every tool, the steps a change plays as (each with a
// target and a caption), the person's inline edit seen by web_state, undo and redo, the preview server refusing what it must, a preview shot that is
// not blank, and an export that opens as a working site offline (headless Edge, fresh profile, muted, signed out, network off). Then the real engine
// with the stand-in Claude (fake-claude.mjs) calling the web_* tools through the real bridge from the Web studio's own Tiffany chat.
//   node tests/web-studio-test.mjs   (needs Microsoft Edge)
import { webStudio, TOOLS, zipOf } from '../app/studio/web.mjs'
import { findEdge } from '../app/webs.mjs'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import zlib from 'node:zlib'; import readline from 'node:readline'; import { spawn, execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'web-studio-'))), DATA = path.join(tmp, 'data')
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const TAR = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') /* Windows' own tar reads zips; another tar on the PATH may not */
const nap = ms => new Promise(r => setTimeout(r, ms)), J = r => { try { return JSON.parse(r.text) } catch { return { raw: r.text } } }
/* a PNG read back to pixels (8-bit, not interlaced, as Edge writes them), to tell a real picture from a blank one */
function pixels(buf) {
  let p = 8, w = 0, h = 0, ct = 6; const idat = []; while (p < buf.length) { const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len); if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9] } else if (type === 'IDAT') idat.push(d); else if (type === 'IEND') break; p += 12 + len }
  const raw = zlib.inflateSync(Buffer.concat(idat)), bpp = ct === 6 ? 4 : ct === 2 ? 3 : ct === 4 ? 2 : 1, st = w * bpp, out = Buffer.alloc(h * st)
  for (let y = 0; y < h; y++) { const f = raw[y * (st + 1)], o = y * (st + 1) + 1; for (let x = 0; x < st; x++) { const a = x >= bpp ? out[y * st + x - bpp] : 0, b = y ? out[(y - 1) * st + x] : 0, c = x >= bpp && y ? out[(y - 1) * st + x - bpp] : 0; let v = raw[o + x]; if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c } out[y * st + x] = v & 255 } }
  return { w, h, bpp, px: out }
}
function busyness(file) { const { w, h, bpp, px } = pixels(fs.readFileSync(file)), seen = new Set(); let n = 0, sum = 0, sq = 0; for (let y = 0; y < h; y += 7) for (let x = 0; x < w; x += 7) { const i = (y * w + x) * bpp, l = bpp >= 3 ? (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000 : px[i]; seen.add(bpp >= 3 ? (px[i] >> 3) << 10 | (px[i + 1] >> 3) << 5 | px[i + 2] >> 3 : px[i]); n++; sum += l; sq += l * l } return { w, h, colours: seen.size, sd: Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)) } }
const get = (port, p, host = `127.0.0.1:${port}`, method = 'GET') => new Promise(ok => { const q = http.request({ host: '127.0.0.1', port, path: p, method, headers: { host } }, r => { let b = ''; r.on('data', d => { b += d }); r.on('end', () => ok({ code: r.statusCode, body: b, type: r.headers['content-type'], csp: r.headers['content-security-policy'] })) }); q.on('error', e => ok({ code: 0, body: e.message })); q.end() })
/* headless Edge over its pipe, as the engine does: fresh profile, muted, signed out, never a window */
async function edgeOpen() {
  const prof = path.join(tmp, 'edge-' + Date.now()); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
  const p = spawn(findEdge(), ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--allow-file-access-from-files', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
  let parts = [], n = 0; const waits = new Map(), ears = new Set(); p.stdio[4].on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const m = JSON.parse(Buffer.concat(parts).toString()); parts = []; if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } else for (const f of ears) f(m) } if (d.length) parts.push(d) })
  const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++n; waits.set(id, r); p.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' }), { result: { sessionId: s } } = await send('Target.attachToTarget', { targetId, flatten: true })
  const S = (m, q) => send(m, q, s), js = async x => { const r = await S('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); return r.result?.result?.value }
  return { p, S, js, ears, s, close: () => { try { p.kill() } catch {} } }
}

const steps = [], said = [], kids = new Set()
const ws = webStudio({ data: DATA, say: m => said.push(m), toast: t => said.push({ t: 'toast', text: t }), track: p => { kids.add(p); return p }, pace: 0.02, onStep: m => steps.push(m) })
const call = async (n, q = {}) => ws.call(n, q)
let edge = null
try {
  // ---- the tools
  check('seven web_ tools, named as asked', TOOLS.map(t => t.function.name).join() === 'web_state,web_new,web_section,web_style,web_file,web_preview_shot,web_export', TOOLS.map(t => t.function.name))
  check('every tool has a description and an object schema', TOOLS.every(t => t.function.description.length > 60 && t.function.parameters.type === 'object'))
  let r = J(await call('web_state')); check('web_state on a new studio: a site with no sections, and the screen is asked to open', Array.isArray(r.sections) && r.sections.length === 0 && said.some(m => m.t === 'studio.web.show'), JSON.stringify(r).slice(0, 300))

  // web_new: a template, built in front of you
  steps.length = 0; r = J(await call('web_new', { template: 'landing', name: 'Test landing' }))
  check('web_new from the landing template makes its folder and all its sections', r.folder === 'test-landing' && r.sections.length === 7 && fs.existsSync(path.join(DATA, 'studio', 'web', 'test-landing', 'index.html')), JSON.stringify(r))
  check('it played: a new page, then each section as box, heading, words, pictures and style', steps[0]?.k === 'new' && ['box', 'heading', 'text', 'media', 'style'].every(k => steps.some(s => s.k === k)) && steps.filter(s => s.k === 'box').length === 7, steps.map(s => s.k).join(' '))
  check('every step has a target and a caption', steps.length > 20 && steps.every(s => s.target && typeof s.target === 'object' && (s.target.section || s.target.page || s.target.panel) && typeof s.caption === 'string' && s.caption.length > 3), JSON.stringify(steps.find(s => !s.target || !s.caption)))
  check('steps come in order, numbered, one play', steps.every((s, i) => s.i === i && s.n === steps.length && s.play === steps[0].play))
  const hero = steps.filter(s => s.target.section === 'hero'), heroHtml = hero.filter(s => s.code?.tab === 'html').map(s => s.code.text).join('')
  check('the code panel streams the section’s html, piece by piece, as it appears', heroHtml.startsWith('<section id="hero" data-section="hero">') && heroHtml.includes('Plan your week in five calm minutes') && heroHtml.trim().endsWith('</section>') && hero.filter(s => s.code?.tab === 'html').length >= 4, heroHtml.slice(0, 200))
  check('a heading step names the heading and points at it', hero.some(s => s.k === 'heading' && /Plan your week/.test(s.caption) && s.target.kind === 'H' && s.target.sel.includes('[data-section="hero"]')), JSON.stringify(hero.find(s => s.k === 'heading')))
  check('the box step brings the section and the CSS without its own styles; the style step brings them', hero[0].k === 'box' && !hero[0].css.includes('#hero .split') && hero.at(-1).k === 'style' && hero.at(-1).css.includes('#hero .split'))
  check('the screen was told a play started and ended, and the state followed', said.some(m => m.t === 'studio.web.state' && m.playing) && said.some(m => m.t === 'studio.web.played') && said.some(m => m.t === 'studio.web.state' && m.played))

  // web_style
  steps.length = 0; r = J(await call('web_style', { colours: { accent: '#ff5a5f', bg: '#0b1020' }, fonts: { head: 'geometric' }, spacing: { radius: '18px' }, vars: { '--glow': '0 0 30px #ff5a5f55' }, caption: 'Warming the colours…' }))
  const css0 = fs.readFileSync(path.join(DATA, 'studio', 'web', 'test-landing', 'style.css'), 'utf8')
  check('web_style sets theme variables, presets for fonts, and writes style.css', r.theme['--accent'] === '#ff5a5f' && /Bahnschrift/.test(r.theme['--font-head']) && css0.includes('--accent: #ff5a5f;') && css0.includes('--glow: 0 0 30px #ff5a5f55;'), JSON.stringify(r).slice(0, 300))
  check('it played as one theme step with its caption, the page as target', steps.length === 1 && steps[0].k === 'theme' && steps[0].caption === 'Warming the colours…' && steps[0].target.page && steps[0].code.tab === 'theme')
  r = await call('web_style', { colours: { accent: 'red; } body { display: none' } }); check('a value that would break out of the CSS is refused', r.bad && /ignored/.test(r.text) && !fs.readFileSync(path.join(DATA, 'studio', 'web', 'test-landing', 'style.css'), 'utf8').includes('body { display: none'), r.text)

  // web_section: add, edit, move, remove
  steps.length = 0; r = J(await call('web_section', { op: 'add', name: 'Testimonials', html: '<div class="wrap">\n  <h2>People say</h2>\n  <blockquote class="card">“It changed my Mondays.”<cite>Sam</cite></blockquote>\n  <img src="images/hero.svg" alt="" width="10" height="10">\n</div>', css: '#testimonials blockquote { font-size: 1.3rem; }', caption: 'Adding a testimonials band with one quote…' }))
  const html1 = fs.readFileSync(path.join(DATA, 'studio', 'web', 'test-landing', 'index.html'), 'utf8')
  check('web_section add: a new section, placed before the footer, in index.html', r.id === 'testimonials' && r.sections.at(-2) === 'testimonials' && html1.includes('<section id="testimonials" data-section="testimonials">') && html1.indexOf('id="testimonials"') < html1.indexOf('id="footer"'), JSON.stringify(r))
  check('its play: box (with her caption), heading, words, picture, style', steps.map(s => s.k).join() === 'box,heading,text,media,style' && steps[0].caption === 'Adding a testimonials band with one quote…' && steps[0].before === 'footer', steps.map(s => s.k + ':' + s.caption).join(' | '))
  steps.length = 0; r = J(await call('web_section', { op: 'edit', id: 'testimonials', css: '#testimonials blockquote { font-size: 1.5rem; color: var(--accent); }' }))
  check('web_section edit (CSS only) restyles it in one step', /changed/.test(r.done) && steps.length === 1 && steps[0].k === 'style' && steps[0].css.includes('font-size: 1.5rem'), steps.map(s => s.k))
  steps.length = 0; r = J(await call('web_section', { op: 'move', id: 'testimonials', after: 'hero' }))
  check('web_section move: after the hero, played as a move with the new order', r.sections[2] === 'testimonials' && steps[0]?.k === 'move' && steps[0].order[2] === 'testimonials' && /Moving/.test(steps[0].caption), JSON.stringify(r.sections))
  r = J(await call('web_section', { op: 'add', name: 'Spare', html: '<p>Spare</p>' })); steps.length = 0; r = J(await call('web_section', { op: 'remove', id: 'spare' }))
  check('web_section remove takes it out, played as a remove', !r.sections.includes('spare') && steps[0]?.k === 'remove')
  r = await call('web_section', { op: 'edit', id: 'nope', html: '<p>x</p>' }); check('an unknown section id is refused and the ids are listed', r.bad && /hero/.test(r.text), r.text)
  r = J(await call('web_section', { op: 'add', name: 'Remote', html: '<img src="https://cdn.example.com/x.png" alt="">' })); check('an outside picture is allowed but warned about', /internet/.test(JSON.stringify(r.warning)), JSON.stringify(r)); await call('web_section', { op: 'remove', id: 'remote' })

  // web_file
  steps.length = 0; r = J(await call('web_file', { path: 'script.js', text: 'document.documentElement.dataset.js = "on"\n' }))
  check('web_file writes script.js, and the page loads it', r.files.includes('script.js') && fs.readFileSync(path.join(DATA, 'studio', 'web', 'test-landing', 'index.html'), 'utf8').includes('<script src="script.js" defer></script>') && steps[0]?.k === 'file' && steps[0].target.panel === 'files' && steps[0].code.text.includes('dataset.js'))
  const pic = path.join(tmp, 'photo.png'); fs.writeFileSync(pic, Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8ffff3f0005fe02fea7d6a4a40000000049454e44ae426082', 'hex'))
  r = J(await call('web_file', { path: 'images/photo.png', from: pic })); check('web_file copies a picture in from the PC', r.files.includes('images/photo.png') && fs.statSync(path.join(DATA, 'studio', 'web', 'test-landing', 'images', 'photo.png')).size === fs.statSync(pic).size, JSON.stringify(r))
  const refuse = [['../escape.js', { text: 'x' }], ['.hidden.js', { text: 'x' }], ['index.html', { text: 'x' }], ['images/../../x.png', { text: 'x' }], ['notes.exe', { text: 'x' }], ['copied.json', { from: path.join(DATA, 'studio', 'web', 'current.json') }]]
  const out = []; for (const [p, q] of refuse) out.push((await call('web_file', { path: p, ...q })).bad); check('web_file refuses ../, dotfiles, index.html, odd file types and files from the data folder', out.every(Boolean), out.join())
  check('nothing was written outside the site', !fs.existsSync(path.join(DATA, 'studio', 'web', 'escape.js')) && !fs.existsSync(path.join(DATA, 'studio', 'web', 'test-landing', '.hidden.js')))

  // ---- the person's inline edit, seen by web_state; then undo and redo
  J(await call('web_state')) /* she has looked */
  const heroNow = ws.state().sections.find(s => s.id === 'hero').html, typed = heroNow.replace('Plan your week in five calm minutes', 'Plan your week in two calm minutes')
  await ws.act['studio.web.edit']({ op: 'text', id: 'hero', html: typed })
  r = J(await call('web_state')); const eds = r.edits_by_the_person_since_you_last_looked
  check('an inline edit from the page is saved and web_state shows it, with who did it', r.sections.find(s => s.id === 'hero').html.includes('two calm minutes') && eds.length === 1 && eds[0].section === 'hero' && /words/.test(eds[0].what), JSON.stringify(eds))
  check('the files on disk have the edit', fs.readFileSync(path.join(DATA, 'studio', 'web', 'test-landing', 'index.html'), 'utf8').includes('two calm minutes'))
  r = J(await call('web_state')); check('web_state shows only edits since she last looked', r.edits_by_the_person_since_you_last_looked.length === 0)
  await ws.act['studio.web.view']({ open: true, device: 'phone', sel: 'hero', top: 'pricing', code: true, tab: 'css' }); r = J(await call('web_state'))
  check('web_state says what is on their screen', r.on_screen.device === 'phone' && r.on_screen.chosen_section === 'hero' && r.on_screen.in_view === 'pricing' && r.on_screen.code_panel.open, JSON.stringify(r.on_screen))
  await ws.act['studio.web.undo'](); check('undo puts the words back', ws.state().sections.find(s => s.id === 'hero').html.includes('five calm minutes') && !fs.readFileSync(path.join(DATA, 'studio', 'web', 'test-landing', 'index.html'), 'utf8').includes('two calm minutes'))
  await ws.act['studio.web.redo'](); check('redo brings the edit back', ws.state().sections.find(s => s.id === 'hero').html.includes('two calm minutes'))
  await ws.act['studio.web.edit']({ op: 'remove', id: 'faq' }); check('the person removes a section', !ws.state().sections.some(s => s.id === 'faq'))
  await ws.act['studio.web.undo'](); check('undo brings the removed section back in its place', ws.state().sections.map(s => s.id).join() === 'top,hero,testimonials,features,pricing,faq,start,footer', ws.state().sections.map(s => s.id).join())
  await ws.act['studio.web.edit']({ op: 'theme', vars: { '--accent': '#00aa88' }, css: 'body { letter-spacing: 0.01em; }' }); check('a theme edit from the code panel', ws.state().theme['--accent'] === '#00aa88' && ws.state().css.includes('letter-spacing'))
  await ws.act['studio.web.undo'](); check('and its undo', ws.state().theme['--accent'] === '#ff5a5f' && !ws.state().css.includes('letter-spacing'))
  const hist = JSON.parse(fs.readFileSync(path.join(DATA, 'studio', 'web', 'test-landing', '.web-history.json'), 'utf8')); check('the history is kept with the project', hist.undo.length > 5 && hist.redo.length === 1, hist.undo.length + ' / ' + hist.redo.length)

  // ---- the preview server
  const port = ws.port(), T = ws.token(), id = ws.state().id, B = `/${T}/${id}/`
  r = await get(port, B + '?live=1'); check('the preview serves the page with the player when asked (?live=1)', r.code === 200 && r.body.includes('__wsLive') && r.body.includes('data-section="hero"') && /default-src 'self'/.test(r.csp), r.code)
  r = await get(port, B); check('and without it otherwise, as the files are', r.code === 200 && !r.body.includes('__wsLive'))
  r = await get(port, B + 'images/hero.svg'); check('it serves the site’s own files', r.code === 200 && /svg/.test(r.type))
  const no = { tokenless: await get(port, '/' + id + '/index.html'), tokenlessRoot: await get(port, '/index.html'), wrongToken: await get(port, `/${'0'.repeat(T.length)}/${id}/index.html`), dotdot: await get(port, B + '../../current.json'), dotdotTop: await get(port, `/${T}/../${id}/index.html`), encoded: await get(port, B + '%2e%2e/%2e%2e/current.json'), backslash: await get(port, B + '..%5c..%5ccurrent.json'), slashInName: await get(port, B + 'images%2f..%2f..%2fcurrent.json'), dotfile: await get(port, B + '.web-studio.json'), history: await get(port, B + '.web-history.json'), otherHost: await get(port, B, 'evil.example:' + port), post: await get(port, B, undefined, 'POST'), otherProject: await get(port, `/${T}/deadbeef/index.html`), drive: await get(port, B + 'C:%5cWindows%5cwin.ini') }
  check('the preview refuses requests without the secret, with a wrong one, and from another host name', no.tokenless.code === 403 && no.tokenlessRoot.code === 403 && no.wrongToken.code === 403 && no.otherHost.code === 403, JSON.stringify(Object.fromEntries(Object.entries(no).map(([k, v]) => [k, v.code]))))
  check('the preview refuses ../ paths in every spelling, dotfiles, drive paths, writes and other projects', [no.dotdot, no.dotdotTop, no.encoded, no.backslash, no.slashInName, no.dotfile, no.history, no.drive].every(x => x.code === 403) && no.post.code === 405 && no.otherProject.code === 404, JSON.stringify(Object.fromEntries(Object.entries(no).map(([k, v]) => [k, v.code]))))
  const junction = path.join(DATA, 'studio', 'web', 'test-landing', 'out'); let jok = false; try { fs.symlinkSync(path.join(DATA, 'studio'), junction, 'junction'); jok = true } catch {}
  if (jok) { r = await get(port, B + 'out/ai.json'); const r2 = await get(port, B + 'out/web/current.json'); check('a link inside the folder that points out of it serves nothing', r.code !== 200 && r2.code !== 200, r.code + ' ' + r2.code); check('and the file list skips it', !ws.brief().files.some(f => f.path.startsWith('out/'))); fs.rmSync(junction, { recursive: false, force: true }) } else check('a junction could be made for the escape test', false)
  const addr = ws.url(); check('the preview listens on 127.0.0.1 only, on a random port, with the secret in the address', addr.startsWith(`http://127.0.0.1:${port}/${T}/`) && T.length >= 32 && port > 1024)

  // ---- a preview shot
  let t0 = Date.now(); r = await call('web_preview_shot', { device: 'desktop' }); const png = /is (.+\.png)/.exec(r.text)?.[1]; console.log('  shot', Date.now() - t0, 'ms', r.text)
  const b1 = png && busyness(png); check('web_preview_shot desktop: a PNG of the whole page, returned as a picture too', png && fs.existsSync(png) && r.image?.type === 'image/png' && b1.w === 1440 && b1.h > 1500, JSON.stringify(b1))
  check('the shot is not blank (many colours, real contrast)', b1 && b1.colours > 40 && b1.sd > 12, JSON.stringify(b1))
  r = await call('web_preview_shot', { device: 'phone', full: false }); const png2 = /is (.+\.png)/.exec(r.text)?.[1], b2 = png2 && busyness(png2); check('the phone shot is phone-sized (390 at 2x) and not blank', b2 && b2.w === 780 && b2.h === 844 * 2 && b2.colours > 20 && b2.sd > 10, JSON.stringify(b2))
  check('shots are kept out of the site’s folder', !fs.readdirSync(path.join(DATA, 'studio', 'web', 'test-landing')).some(f => f.endsWith('.png')) && png.includes(path.join('studio', 'web', '.shots')))

  // ---- export: a folder and a zip that work offline
  const dest = path.join(tmp, 'out', 'my site'); r = J(await call('web_export', { path: dest }))
  const exported = fs.readdirSync(dest, { recursive: true }).map(f => f.replace(/\\/g, '/')).filter(f => fs.statSync(path.join(dest, f)).isFile()).sort()
  check('web_export writes the site: index.html, style.css, script.js and the pictures', r.folder === dest && ['index.html', 'style.css', 'script.js', 'images/hero.svg', 'images/photo.png'].every(f => exported.includes(f)) && r.files === exported.length, JSON.stringify(r) + ' ' + exported.join())
  check('nothing else from the data folder goes out: no project file, history, shots or player', !exported.some(f => f.startsWith('.') || f.endsWith('.png') && !f.startsWith('images/')) && !fs.readFileSync(path.join(dest, 'index.html'), 'utf8').includes('__wsLive') && !fs.readFileSync(path.join(dest, 'index.html'), 'utf8').includes(T), exported.join())
  const zl = execFileSync(TAR, ['-tf', r.zip], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean); check('a zip beside it, with the same files in a folder of the site’s name', r.zip === dest + '.zip' && zl.includes('my site/index.html') && zl.filter(f => !f.endsWith('/')).length === exported.length, zl.join())
  const unz = path.join(tmp, 'unzipped'); fs.mkdirSync(unz); execFileSync(TAR, ['-xf', r.zip, '-C', unz]); check('the zip unpacks to the same bytes', fs.readFileSync(path.join(unz, 'my site', 'style.css'), 'utf8') === fs.readFileSync(path.join(dest, 'style.css'), 'utf8') && fs.readFileSync(path.join(unz, 'my site', 'images', 'photo.png')).equals(fs.readFileSync(pic)))
  r = await call('web_export', { path: path.join(DATA, 'leak') }); check('export refuses a folder inside the data folder', r.bad && /data folder/.test(r.text), r.text)
  const busyDir = path.join(tmp, 'busy'); fs.mkdirSync(busyDir); fs.writeFileSync(path.join(busyDir, 'mine.txt'), 'keep'); r = await call('web_export', { path: busyDir }); check('export refuses a folder that already has other things in it', r.bad && /other files/.test(r.text) && fs.readFileSync(path.join(busyDir, 'mine.txt'), 'utf8') === 'keep', r.text)
  await call('web_file', { path: 'images/photo.png', remove: true }); r = J(await call('web_export', { path: dest })); check('exporting again to the same folder updates it and takes away what the site no longer has', !fs.existsSync(path.join(dest, 'images', 'photo.png')) && fs.existsSync(path.join(dest, 'images', 'hero.svg')), JSON.stringify(r))
  // offline, from the folder itself
  edge = await edgeOpen(); const reqs = []; edge.ears.add(m => { if (m.sessionId === edge.s && m.method === 'Network.requestWillBeSent') reqs.push(m.params.request.url); if (m.sessionId === edge.s && m.method === 'Network.loadingFailed') reqs.push('FAILED ' + m.params.errorText) })
  await edge.S('Network.enable'); await edge.S('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await edge.S('Page.enable')
  await edge.S('Page.navigate', { url: 'file:///' + path.join(dest, 'index.html').replace(/\\/g, '/').replace(/ /g, '%20') }); await nap(1500)
  const site = await edge.js(`(async () => { await document.fonts.ready; const imgs = [...document.images]; return { title: document.title, sections: document.querySelectorAll('[data-section]').length, bg: getComputedStyle(document.body).backgroundColor, accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), btn: getComputedStyle(document.querySelector('.btn')).backgroundColor, imgs: imgs.length, loaded: imgs.filter(i => i.complete && i.naturalWidth > 0).length, js: document.documentElement.dataset.js ?? null, h1: document.querySelector('h1')?.textContent, grid: getComputedStyle(document.querySelector('#hero .split')).display } })()`)
  check('the exported folder opens offline as a working site: styled, scripted, every picture loaded', site?.sections === 8 && site.accent === '#ff5a5f' && site.bg === 'rgb(11, 16, 32)' && site.btn === 'rgb(255, 90, 95)' && site.imgs >= 2 && site.loaded === site.imgs && site.js === 'on' && site.grid === 'grid' && /two calm minutes/.test(site.h1), JSON.stringify(site))
  check('and it asked nothing of the network: every request was a local file', reqs.length > 3 && reqs.every(u => u.startsWith('file:')), reqs.join(' '))
  edge.close(); edge = null
  check('zipOf makes a zip tar can read', (() => { const z = path.join(tmp, 't.zip'); fs.writeFileSync(z, zipOf([{ name: 'a/b.txt', data: Buffer.from('hello') }, { name: 'c.txt', data: Buffer.alloc(5000, 65) }])); return execFileSync(TAR, ['-tf', z], { encoding: 'utf8' }).includes('a/b.txt') })())

  // ---- other templates and opening a site again
  for (const t of ['portfolio', 'business', 'event', 'links']) { steps.length = 0; r = J(await call('web_new', { template: t })); check(`the ${t} template builds and plays`, r.sections?.length >= 3 && steps.filter(s => s.k === 'box').length === r.sections.length && steps.every(s => s.target && s.caption), JSON.stringify(r)) }
  r = J(await call('web_state', { open: 'test-landing' })); check('web_state open: goes back to an earlier site, edits and all', r.site === 'Test landing' && r.sections.find(s => s.id === 'hero').html.includes('two calm minutes') && r.projects.length === 5, JSON.stringify(r.projects))
  const all = fs.readdirSync(path.join(DATA, 'studio', 'web')); check('the empty page the studio opened with gave way to the first real site', !all.includes('my-site'), all.join()); check('each site is a folder of its own in data\\studio\\web, with its project file', ['test-landing', 'mara-ellison', 'hearth-and-crumb', 'render-north-2027', 'ada-okafor'].every(d => all.includes(d) && fs.existsSync(path.join(DATA, 'studio', 'web', d, '.web-studio.json'))), all.join())
  check('no external CDN or web font in any template', ['test-landing', 'mara-ellison', 'hearth-and-crumb', 'render-north-2027', 'ada-okafor'].every(d => !/https?:\/\/(?!www\.w3\.org)/.test(fs.readFileSync(path.join(DATA, 'studio', 'web', d, 'index.html'), 'utf8').replace(/href="mailto:[^"]*"/g, '') + fs.readFileSync(path.join(DATA, 'studio', 'web', d, 'style.css'), 'utf8'))))
  check('British spelling on screen: colours, not colors', !/\bcolor\b(?![-:(])/i.test(JSON.stringify(TOOLS.map(t => t.function.description)).replace(/background-color|color-mix/g, '')) && JSON.stringify(TOOLS).includes('colours'))
  ws.close()

  // ---- the real engine, with the stand-in Claude calling the web_* tools through the bridge from the Web studio's own chat
  const edata = path.join(tmp, 'engine-data'); for (const d of [edata, path.join(tmp, 'home', 'Desktop'), path.join(tmp, 'home', 'AppData', 'Local') /* Edge (the preview shots) needs a home with AppData in it */, path.join(tmp, 'home', '.claude', 'projects'), path.join(tmp, 'pf'), path.join(tmp, 'pd')]) fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(path.join(edata, 'prefs.json'), JSON.stringify({ v: 2, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))
  const script = path.join(tmp, 'script.json'); fs.writeFileSync(script, JSON.stringify([
    { tool: 'web_state', args: {} },
    { tool: 'web_new', args: { name: 'Door test', title: 'Door test', caption: 'Starting a little test page…' } },
    { tool: 'web_style', args: { colours: { bg: '#101418', text: '#f2f4f8', accent: '#ffcc33' }, fonts: { head: 'serif' } } },
    { tool: 'web_section', args: { op: 'add', name: 'Hello', html: '<div class="wrap"><h1>Hello from the door</h1><p>Built through the bridge.</p><a class="btn" href="#hello">Press</a></div>', css: '#hello { text-align: center; }', caption: 'Adding a hello with one button…' } },
    { tool: 'web_file', args: { path: 'favicon.svg', text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#ffcc33"/></svg>' } },
    { tool: 'web_preview_shot', args: { device: 'phone', full: false } },
    { tool: 'web_export', args: { path: path.join(tmp, 'door-export') } },
  ]))
  const env = { ...process.env, WORKSTATION_DATA: edata, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: path.join(tmp, 'home'), ProgramFiles: path.join(tmp, 'pf'), ProgramW6432: path.join(tmp, 'pf'), 'ProgramFiles(x86)': path.join(tmp, 'pf'), ProgramData: path.join(tmp, 'pd') }
  const E = spawn(process.execPath, [path.join(HERE, '..', 'app', 'engine.mjs')], { env, stdio: ['pipe', 'pipe', 'pipe'] }), log = [], ears = new Set(); let errs = ''; E.stderr.on('data', d => { errs += d })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t !== 'snap' && m.t !== 'tok') log.push(m); for (const f of ears) f(m) })
  const tell = o => E.stdin.write(JSON.stringify(o) + '\n'), wait = (f, what, ms = 60000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
  try {
    const hello = wait(m => m.t === 'engine', 'hello'); tell({ t: 'hello' }); await hello
    const done = wait(m => m.t === 'studio.reply' && m.app === 'web' && m.done, 'the web chat to finish', 120000); tell({ t: 'studio.ask', app: 'web', text: `web script "${script}"` }); const last = await done
    check('the Web studio has its own Tiffany chat, and the stand-in ran every tool through the door', /Web script: 7 done$/.test(last.text), last.text + ' ' + errs.slice(-400))
    const labels = last.steps.map(s => s.label + ':' + s.state).join(' | ')
    check('her steps are named, with her captions where she gave them', /Looking at the site:ok/.test(labels) && /Starting a little test page…:ok/.test(labels) && /Adding a hello with one button…:ok/.test(labels) && /Checking how it looks:ok/.test(labels) && /Exporting the site:ok/.test(labels), labels)
    const st = log.filter(m => m.t === 'studio.web.step'); check('the engine played her section onto the screen, step by step, each with a target and a caption', st.some(m => m.k === 'box' && m.caption === 'Adding a hello with one button…') && st.some(m => m.k === 'heading' && /Hello from the door/.test(m.caption)) && st.every(m => m.target && m.caption), st.map(m => m.k).join(' '))
    const meta = [...log].reverse().find(m => m.t === 'chat.meta' && m.chat?.title === 'Tiffany in Web')?.chat
    check('the chat works in the site’s own folder', meta && path.resolve(meta.cwd).toLowerCase().includes(path.join('studio', 'web').toLowerCase()), JSON.stringify(meta?.cwd))
    check('the brief rides along', !!log.find(m => m.t === 'chat.meta' && m.chat?.title === 'Tiffany in Web'))
    check('the export from the door is there', fs.existsSync(path.join(tmp, 'door-export', 'index.html')) && fs.readFileSync(path.join(tmp, 'door-export', 'index.html'), 'utf8').includes('<link rel="icon" href="favicon.svg">'))
    const lst = wait(m => m.t === 'studio.web.state', 'state'); tell({ t: 'studio.web.hello' }); const sm = await lst
    check('the screen gets the site with a preview address on 127.0.0.1', /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{36}\/[0-9a-f]{8}\/\?live=1$/.test(sm.p.url) && sm.p.sections.length === 1, sm.p.url)
  } finally { E.stdin.end(); await new Promise(r => { E.once('exit', r); setTimeout(r, 4000) }) }
} catch (e) { check('ran without an error', false, e.stack) }
finally { edge?.close(); for (const p of kids) try { if (p.exitCode === null) p.kill() } catch {} ws.close() }
console.log(`\n${good} passed, ${bad} failed`); setTimeout(() => process.exit(bad ? 1 : 0), 300)
